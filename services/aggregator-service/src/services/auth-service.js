const { createHash, randomBytes, scryptSync, timingSafeEqual } = require("node:crypto");
const {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  validatePasswordPolicy,
} = require("../utils/password-policy");

const SESSION_COOKIE = "content_detection_session";
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;
const SESSION_DURATION_SECONDS = SESSION_DURATION_MS / 1000;
const DEFAULT_PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const TOKEN_HEX_REGEX = /^[a-f0-9]{64}$/i;

// Format lama: scrypt$<saltHex>$<hashHex> (N=16384, r=8, p=1)
// Format baru: scrypt$N=<n>,r=<r>,p=<p>$<saltHex>$<hashHex>
const LEGACY_SCRYPT_REGEX = /^scrypt\$([a-f0-9]{32,128})\$([a-f0-9]{128})$/i;
const PARAM_SCRYPT_REGEX =
  /^scrypt\$N=(\d+),r=(\d+),p=(\d+)\$([a-f0-9]{32,128})\$([a-f0-9]{128})$/i;
const SCRYPT_HASH_REGEX =
  /^scrypt\$(?:N=\d+,r=\d+,p=\d+\$)?[a-f0-9]{32,128}\$[a-f0-9]{128}$/i;

const DEFAULT_SCRYPT_PARAMS = Object.freeze({
  N: 32768,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
});

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function hashResetToken(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}

function parseScryptHash(passwordHash) {
  if (typeof passwordHash !== "string") {
    throw new TypeError("Invalid scrypt password hash format.");
  }
  const paramMatch = passwordHash.match(PARAM_SCRYPT_REGEX);
  if (paramMatch) {
    const N = Number(paramMatch[1]);
    const r = Number(paramMatch[2]);
    const p = Number(paramMatch[3]);
    if (!Number.isSafeInteger(N) || N < 1024 || !Number.isSafeInteger(r) || r < 1 || !Number.isSafeInteger(p) || p < 1) {
      throw new TypeError("Invalid scrypt cost parameters.");
    }
    const maxmem = Math.max(64 * 1024 * 1024, 256 * N * r);
    return {
      params: { N, r, p, maxmem },
      salt: Buffer.from(paramMatch[4], "hex"),
      expectedHash: Buffer.from(paramMatch[5], "hex"),
    };
  }

  const legacyMatch = passwordHash.match(LEGACY_SCRYPT_REGEX);
  if (legacyMatch) {
    return {
      params: { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 },
      salt: Buffer.from(legacyMatch[1], "hex"),
      expectedHash: Buffer.from(legacyMatch[2], "hex"),
    };
  }

  throw new TypeError("Invalid scrypt password hash format.");
}

function deriveScrypt(password, salt, keylen, params) {
  return scryptSync(password, salt, keylen, params);
}

function createAuthService({
  username,
  passwordHash,
  secureCookie = false,
  adminEmail = "",
  passwordResetTtlMs = DEFAULT_PASSWORD_RESET_TTL_MS,
  dashboardOrigin = "http://localhost:5173",
  authRepository = null,
  userRepository = null,
  notificationService = null,
  logger = console,
  now = () => Date.now(),
}) {
  let activeHash = passwordHash;
  if (authRepository && typeof authRepository.getCredential === "function") {
    try {
      const persisted = authRepository.getCredential(username);
      if (persisted?.passwordHash) {
        activeHash = persisted.passwordHash;
      }
    } catch (error) {
      logger.warn?.("[Auth] Gagal memuat kredensial dari database, menggunakan konfigurasi env:", error.message);
    }
  }

  let { params: scryptParams, salt, expectedHash } = parseScryptHash(activeHash);
  const sessions = new Map();
  const normalizedAdminEmail =
    typeof adminEmail === "string" ? adminEmail.trim().toLowerCase() : "";
  const normalizedOrigin = String(dashboardOrigin || "http://localhost:5173").replace(/\/+$/, "");

  // Pastikan admin utama terdaftar sebagai superadmin pada tabel users bila tersedia
  if (userRepository && typeof userRepository.findByUsername === "function") {
    try {
      const existingAdmin = userRepository.findByUsername(username, { includeSecret: true });
      if (!existingAdmin) {
        userRepository.create({
          username: username.trim().toLowerCase(),
          fullName: "Superadmin Diskominfotik",
          email: normalizedAdminEmail || "admin@sumbawakab.go.id",
          role: "superadmin",
          status: "active",
          passwordHash: activeHash,
        });
      }
    } catch (error) {
      logger.warn?.("[Auth] Gagal menyinkronkan akun superadmin utama:", error.message);
    }
  }

  function applyPasswordHash(newHash) {
    const parsed = parseScryptHash(newHash);
    activeHash = newHash;
    scryptParams = parsed.params;
    salt = parsed.salt;
    expectedHash = parsed.expectedHash;
  }

  function matchesCurrentPassword(password) {
    if (typeof password !== "string") return false;
    const candidateHash = deriveScrypt(password, salt, expectedHash.length, scryptParams);
    return timingSafeEqual(candidateHash, expectedHash);
  }

  function pruneExpiredSessions(currentTime = now()) {
    for (const [token, session] of sessions) {
      if (session.expiresAt <= currentTime) sessions.delete(token);
    }
  }

  function parseSessionToken(request) {
    const cookieHeader = request.headers.cookie || "";
    for (const part of cookieHeader.split(";")) {
      const separator = part.indexOf("=");
      if (separator < 0) continue;
      if (part.slice(0, separator).trim() !== SESSION_COOKIE) continue;
      const value = part.slice(separator + 1).trim();
      return TOKEN_HEX_REGEX.test(value) ? value : null;
    }
    return null;
  }

  function createCookie(token, maxAge = SESSION_DURATION_SECONDS) {
    return [
      `${SESSION_COOKIE}=${token}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      `Max-Age=${maxAge}`,
      ...(secureCookie ? ["Secure"] : []),
    ].join("; ");
  }

  function verifyPasswordAgainstHash(password, targetHash) {
    if (typeof password !== "string" || typeof targetHash !== "string") return false;
    try {
      const parsed = parseScryptHash(targetHash);
      const candidateHash = deriveScrypt(password, parsed.salt, parsed.expectedHash.length, parsed.params);
      return timingSafeEqual(candidateHash, parsed.expectedHash);
    } catch {
      return false;
    }
  }

  function verifyCredentials(candidateUsername, password) {
    if (typeof candidateUsername !== "string" || typeof password !== "string") {
      return { valid: false, reason: "INVALID_CREDENTIALS" };
    }
    const cleanInput = candidateUsername.trim();

    if (userRepository && typeof userRepository.findByUsername === "function") {
      let user = userRepository.findByUsername(cleanInput, { includeSecret: true });
      if (!user && cleanInput.includes("@") && typeof userRepository.findByEmail === "function") {
        user = userRepository.findByEmail(cleanInput, { includeSecret: true });
      }
      if (user) {
        if (user.status !== "active") {
          return { valid: false, reason: "ACCOUNT_INACTIVE", user };
        }
        if (verifyPasswordAgainstHash(password, user.passwordHash)) {
          try {
            userRepository.recordLogin(user.id, new Date(now()).toISOString());
          } catch {}
          return {
            valid: true,
            user: {
              id: user.id,
              username: user.username,
              fullName: user.fullName,
              email: user.email,
              role: user.role,
              status: user.status,
            },
          };
        }
        return { valid: false, reason: "INVALID_CREDENTIALS" };
      }
    }

    // Fallback ke kredensial env admin utama (backward compatibility)
    const candidateHash = deriveScrypt(password, salt, expectedHash.length, scryptParams);
    if (safeEqual(cleanInput, username) && timingSafeEqual(candidateHash, expectedHash)) {
      return {
        valid: true,
        user: {
          id: null,
          username,
          fullName: "Superadmin Diskominfotik",
          email: normalizedAdminEmail || null,
          role: "superadmin",
          status: "active",
        },
      };
    }

    return { valid: false, reason: "INVALID_CREDENTIALS" };
  }

  function authenticateCredentials(candidateUsername, password) {
    return verifyCredentials(candidateUsername, password).valid;
  }

  function createSession(userInfo = null) {
    pruneExpiredSessions();
    const token = randomBytes(32).toString("hex");
    const sessionData = {
      userId: userInfo?.id || null,
      username: userInfo?.username || username,
      fullName: userInfo?.fullName || (userInfo?.username ? userInfo.username : "Superadmin Diskominfotik"),
      email: userInfo?.email || normalizedAdminEmail || null,
      role: userInfo?.role || "superadmin",
      expiresAt: now() + SESSION_DURATION_MS,
    };
    sessions.set(token, sessionData);
    return { token, cookie: createCookie(token), session: sessionData };
  }

  function authenticate(request) {
    pruneExpiredSessions();
    const token = parseSessionToken(request);
    const session = token ? sessions.get(token) : null;
    if (!session) return null;
    return {
      userId: session.userId || null,
      username: session.username,
      fullName: session.fullName || session.username,
      email: session.email || null,
      role: session.role || "superadmin",
    };
  }

  function revokeSession(request) {
    const token = parseSessionToken(request);
    if (token) sessions.delete(token);
  }

  function revokeSessionsForUsername(targetUsername) {
    if (!targetUsername) return;
    const lowered = String(targetUsername).toLowerCase();
    for (const [token, session] of sessions) {
      if (String(session.username || "").toLowerCase() === lowered) {
        sessions.delete(token);
      }
    }
  }

  function syncUserPasswordHash(targetUsername, newHash) {
    if (String(targetUsername || "").toLowerCase() === String(username || "").toLowerCase()) {
      applyPasswordHash(newHash);
    }
  }

  function revokeAllSessions() {
    sessions.clear();
  }

  async function requestPasswordReset(candidateEmail) {
    if (!authRepository) {
      throw new Error("Auth repository tidak tersedia untuk reset kata sandi.");
    }
    const normalizedCandidate =
      typeof candidateEmail === "string" ? candidateEmail.trim().toLowerCase() : "";

    if (!normalizedCandidate) {
      return { matched: false, sent: false };
    }

    let targetUsername = null;
    let targetEmail = null;

    if (userRepository && typeof userRepository.findByEmail === "function") {
      const matchedUser = userRepository.findByEmail(normalizedCandidate, { includeSecret: false });
      if (matchedUser && matchedUser.status === "active") {
        targetUsername = matchedUser.username;
        targetEmail = matchedUser.email;
      }
    }

    if (!targetUsername && normalizedAdminEmail && safeEqual(normalizedCandidate, normalizedAdminEmail)) {
      targetUsername = username;
      targetEmail = normalizedAdminEmail;
    }

    if (!targetUsername || !targetEmail) {
      return { matched: false, sent: false };
    }

    const currentTimeMs = now();
    const requestedAt = new Date(currentTimeMs).toISOString();
    const expiresAt = new Date(currentTimeMs + passwordResetTtlMs).toISOString();

    authRepository.pruneExpiredTokens(requestedAt);
    authRepository.invalidateUserTokens(targetUsername, requestedAt);

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashResetToken(rawToken);
    authRepository.createResetToken({
      tokenHash,
      username: targetUsername,
      email: targetEmail,
      expiresAt,
      createdAt: requestedAt,
    });

    const resetUrl = `${normalizedOrigin}/#reset-kata-sandi?token=${rawToken}`;
    const expiresInMinutes = Math.max(1, Math.round(passwordResetTtlMs / 60000));

    if (!notificationService || typeof notificationService.sendPasswordResetEmail !== "function") {
      authRepository.deleteResetToken(tokenHash);
      return { matched: true, sent: false, reason: "SMTP_NOT_CONFIGURED" };
    }

    const mailResult = await notificationService.sendPasswordResetEmail({
      to: targetEmail,
      username: targetUsername,
      resetUrl,
      expiresInMinutes,
      requestedAt,
    });

    if (!mailResult || !mailResult.sent) {
      authRepository.deleteResetToken(tokenHash);
      return {
        matched: true,
        sent: false,
        reason: mailResult?.reason || "EMAIL_SEND_FAILED",
        error: mailResult?.error,
      };
    }

    return {
      matched: true,
      sent: true,
      expiresAt,
    };
  }

  function verifyPasswordResetToken(rawToken) {
    if (!authRepository) {
      return { valid: false, reason: "INVALID_TOKEN" };
    }
    if (typeof rawToken !== "string" || !TOKEN_HEX_REGEX.test(rawToken.trim())) {
      return { valid: false, reason: "INVALID_TOKEN" };
    }
    const tokenHash = hashResetToken(rawToken.trim());
    const record = authRepository.findResetToken(tokenHash);
    if (!record) {
      return { valid: false, reason: "INVALID_TOKEN" };
    }
    if (record.usedAt) {
      return { valid: false, reason: "TOKEN_USED" };
    }
    if (Date.parse(record.expiresAt) <= now()) {
      return { valid: false, reason: "TOKEN_EXPIRED" };
    }
    return {
      valid: true,
      username: record.username,
      expiresAt: record.expiresAt,
    };
  }

  async function resetPasswordWithToken(rawToken, newPassword) {
    const tokenCheck = verifyPasswordResetToken(rawToken);
    if (!tokenCheck.valid) {
      return { reset: false, reason: tokenCheck.reason };
    }

    const policyCheck = validatePasswordPolicy(newPassword, {
      username: tokenCheck.username || username,
      email: normalizedAdminEmail,
    });
    if (!policyCheck.valid) {
      return {
        reset: false,
        reason: policyCheck.code,
        message: policyCheck.message,
      };
    }

    if (
      String(tokenCheck.username || "").toLowerCase() === String(username || "").toLowerCase() &&
      matchesCurrentPassword(newPassword)
    ) {
      return {
        reset: false,
        reason: "PASSWORD_REUSED",
        message: "Kata sandi baru tidak boleh sama dengan kata sandi sebelumnya.",
      };
    }

    const tokenHash = hashResetToken(rawToken.trim());
    const nowIso = new Date(now()).toISOString();
    const newHash = hashPassword(newPassword);

    const result = authRepository.consumeResetTokenAndSavePassword({
      tokenHash,
      passwordHash: newHash,
      nowIso,
    });

    if (!result.consumed) {
      return { reset: false, reason: result.reason };
    }

    if (userRepository && typeof userRepository.findByUsername === "function") {
      try {
        const userRecord = userRepository.findByUsername(result.username);
        if (userRecord) {
          userRepository.updatePassword(userRecord.id, newHash);
        }
      } catch {}
    }

    if (String(result.username || "").toLowerCase() === String(username || "").toLowerCase()) {
      applyPasswordHash(newHash);
    }
    revokeSessionsForUsername(result.username);

    if (
      notificationService &&
      typeof notificationService.sendPasswordChangedEmail === "function" &&
      result.email
    ) {
      try {
        await notificationService.sendPasswordChangedEmail({
          to: result.email,
          username: result.username,
          changedAt: nowIso,
        });
      } catch (error) {
        logger.warn?.("[Auth] Gagal mengirim email konfirmasi ubah kata sandi:", error.message);
      }
    }

    return {
      reset: true,
      username: result.username,
      email: result.email,
    };
  }

  return {
    authenticate,
    authenticateCredentials,
    verifyCredentials,
    createSession,
    revokeSession,
    revokeSessionsForUsername,
    revokeAllSessions,
    syncUserPasswordHash,
    requestPasswordReset,
    verifyPasswordResetToken,
    resetPasswordWithToken,
    clearCookie: createCookie("", 0),
  };
}

function hashPassword(password, salt = randomBytes(16), options = {}) {
  const saltBuffer = Buffer.isBuffer(salt) ? salt : Buffer.from(salt, "hex");
  const N = options.N || DEFAULT_SCRYPT_PARAMS.N;
  const r = options.r || DEFAULT_SCRYPT_PARAMS.r;
  const p = options.p || DEFAULT_SCRYPT_PARAMS.p;
  const maxmem = Math.max(DEFAULT_SCRYPT_PARAMS.maxmem, 256 * N * r);
  const hash = deriveScrypt(password, saltBuffer, 64, { N, r, p, maxmem });
  return `scrypt$N=${N},r=${r},p=${p}$${saltBuffer.toString("hex")}$${hash.toString("hex")}`;
}

module.exports = {
  SESSION_COOKIE,
  SESSION_DURATION_SECONDS,
  DEFAULT_PASSWORD_RESET_TTL_MS,
  DEFAULT_SCRYPT_PARAMS,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  SCRYPT_HASH_REGEX,
  createAuthService,
  hashPassword,
  hashResetToken,
  parseScryptHash,
};
