const { HttpError } = require("../utils/http-error");
const { readJsonBody } = require("../utils/read-json-body");
const { sendJson } = require("../utils/send-json");
const { recordAudit } = require("../utils/audit-helper");
const { RATE_LIMITED_MESSAGE } = require("../services/login-rate-limiter");
const {
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
} = require("../services/auth-service");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORGOT_PASSWORD_SUCCESS_MESSAGE =
  "Jika alamat email terdaftar, tautan untuk mengatur ulang kata sandi telah dikirim. Silakan periksa kotak masuk atau folder spam Anda.";
const FORGOT_PASSWORD_RATE_LIMITED_MESSAGE =
  "Terlalu banyak permintaan reset kata sandi. Silakan coba lagi beberapa menit lagi.";

function mapTokenError(reason) {
  if (reason === "TOKEN_EXPIRED") {
    return {
      code: "TOKEN_EXPIRED",
      message: "Tautan reset kata sandi telah kedaluwarsa. Silakan ajukan permintaan baru.",
    };
  }
  if (reason === "TOKEN_USED") {
    return {
      code: "TOKEN_USED",
      message: "Tautan reset kata sandi sudah pernah digunakan. Silakan ajukan permintaan baru.",
    };
  }
  return {
    code: "INVALID_TOKEN",
    message: "Tautan reset kata sandi tidak valid.",
  };
}

async function loginController(request, response, auth, loginRateLimiter = null, activityLogs = null) {
  const body = await readJsonBody(request, 8192);
  if (
    !body ||
    typeof body.username !== "string" ||
    typeof body.password !== "string" ||
    body.username.trim().length === 0 ||
    body.password.length === 0 ||
    body.username.length > 128 ||
    body.password.length > 1024
  ) {
    throw new HttpError(
      400,
      "INVALID_INPUT",
      "Nama pengguna dan kata sandi wajib diisi.",
    );
  }

  if (loginRateLimiter) {
    const status = loginRateLimiter.check(request, body.username);
    if (!status.allowed) {
      throw new HttpError(
        429,
        "RATE_LIMITED",
        RATE_LIMITED_MESSAGE,
        { "Retry-After": String(status.retryAfterSeconds) },
      );
    }
  }

  const verification =
    typeof auth.verifyCredentials === "function"
      ? auth.verifyCredentials(body.username, body.password)
      : {
          valid: auth.authenticateCredentials(body.username, body.password),
          user: { username: body.username, role: "superadmin", fullName: body.username, email: null },
        };

  if (!verification.valid) {
    if (loginRateLimiter) {
      loginRateLimiter.recordFailure(request, body.username);
    }
    recordAudit(activityLogs, {
      request,
      actor: { username: body.username.trim(), role: null, email: null },
      action: "LOGIN_FAILED",
      targetType: "auth",
      targetId: body.username.trim(),
      description:
        verification.reason === "ACCOUNT_INACTIVE"
          ? `Percobaan login ditolak: akun "${body.username.trim()}" sedang dinonaktifkan.`
          : `Percobaan login gagal untuk username "${body.username.trim()}".`,
      metadata: { reason: verification.reason || "INVALID_CREDENTIALS" },
    });
    if (verification.reason === "ACCOUNT_INACTIVE") {
      throw new HttpError(
        403,
        "ACCOUNT_INACTIVE",
        "Akun Anda sedang dinonaktifkan. Hubungi Superadmin Diskominfotik.",
      );
    }
    throw new HttpError(
      401,
      "INVALID_CREDENTIALS",
      "Nama pengguna atau kata sandi tidak sesuai.",
    );
  }

  if (loginRateLimiter) {
    loginRateLimiter.reset(request, body.username);
  }

  const userInfo = verification.user || { username: body.username, role: "superadmin", fullName: body.username, email: null };
  const session = auth.createSession(userInfo);
  recordAudit(activityLogs, {
    request,
    actor: userInfo,
    action: "LOGIN_SUCCESS",
    targetType: "auth",
    targetId: userInfo.username,
    description: `Akun "${userInfo.username}" (${userInfo.role === "superadmin" ? "Superadmin" : "Petugas"}) berhasil masuk ke sistem.`,
    metadata: { role: userInfo.role, email: userInfo.email, fullName: userInfo.fullName },
  });

  response.setHeader("Set-Cookie", session.cookie);
  sendJson(response, 200, {
    success: true,
    data: {
      authenticated: true,
      username: userInfo.username,
      fullName: userInfo.fullName,
      email: userInfo.email,
      role: userInfo.role,
      userId: userInfo.id || null,
    },
  });
}

function sessionController(request, response, auth) {
  const session = auth.authenticate(request);
  sendJson(response, 200, {
    success: true,
    data: session
      ? {
          authenticated: true,
          username: session.username,
          fullName: session.fullName || session.username,
          email: session.email || null,
          role: session.role || "superadmin",
          userId: session.userId || null,
        }
      : { authenticated: false },
  });
}

function logoutController(request, response, auth, session = null, activityLogs = null) {
  if (session) {
    recordAudit(activityLogs, {
      request,
      session,
      action: "LOGOUT",
      targetType: "auth",
      targetId: session.username,
      description: `Akun "${session.username}" keluar dari sistem.`,
    });
  }
  auth.revokeSession(request);
  response.setHeader("Set-Cookie", auth.clearCookie);
  sendJson(response, 200, {
    success: true,
    data: { authenticated: false },
  });
}

async function forgotPasswordController(
  request,
  response,
  auth,
  notificationService = null,
  passwordResetRateLimiter = null,
) {
  const body = await readJsonBody(request, 8192);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    throw new HttpError(
      400,
      "INVALID_INPUT",
      "Masukkan alamat email yang valid.",
    );
  }

  if (passwordResetRateLimiter) {
    const status = passwordResetRateLimiter.check(request, email);
    if (!status.allowed) {
      throw new HttpError(
        429,
        "RATE_LIMITED",
        FORGOT_PASSWORD_RATE_LIMITED_MESSAGE,
        { "Retry-After": String(status.retryAfterSeconds) },
      );
    }
    passwordResetRateLimiter.recordFailure(request, email);
  }

  if (
    notificationService &&
    typeof notificationService.isConfigured === "function" &&
    !notificationService.isConfigured()
  ) {
    throw new HttpError(
      503,
      "SMTP_NOT_CONFIGURED",
      "Layanan email belum dikonfigurasi pada server. Hubungi administrator sistem.",
    );
  }

  await auth.requestPasswordReset(email);

  sendJson(response, 200, {
    success: true,
    data: {
      sent: true,
      message: FORGOT_PASSWORD_SUCCESS_MESSAGE,
    },
  });
}

function verifyResetTokenController(request, response, auth, searchParams) {
  const token = searchParams?.get("token") || "";
  const result = auth.verifyPasswordResetToken(token);
  if (!result.valid) {
    const err = mapTokenError(result.reason);
    throw new HttpError(400, err.code, err.message);
  }
  sendJson(response, 200, {
    success: true,
    data: {
      valid: true,
      expiresAt: result.expiresAt,
    },
  });
}

async function resetPasswordController(request, response, auth, loginRateLimiter = null) {
  const body = await readJsonBody(request, 8192);
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const confirmPassword = body?.confirmPassword;

  if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
    throw new HttpError(
      400,
      "INVALID_TOKEN",
      "Tautan reset kata sandi tidak valid.",
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new HttpError(
      400,
      "INVALID_PASSWORD",
      `Kata sandi baru harus berisi ${MIN_PASSWORD_LENGTH} sampai ${MAX_PASSWORD_LENGTH} karakter.`,
    );
  }
  if (confirmPassword !== undefined && confirmPassword !== password) {
    throw new HttpError(
      400,
      "PASSWORD_MISMATCH",
      "Konfirmasi kata sandi baru tidak cocok.",
    );
  }

  const result = await auth.resetPasswordWithToken(token, password);
  if (!result.reset) {
    if (result.reason === "WEAK_PASSWORD" || result.reason === "INVALID_PASSWORD" || result.reason === "PASSWORD_REUSED") {
      throw new HttpError(400, result.reason, result.message || "Kata sandi baru tidak memenuhi standar keamanan.");
    }
    const err = mapTokenError(result.reason);
    throw new HttpError(400, err.code, err.message);
  }

  if (loginRateLimiter && result.username) {
    loginRateLimiter.reset(request, result.username);
  }

  response.setHeader("Set-Cookie", auth.clearCookie);
  sendJson(response, 200, {
    success: true,
    data: {
      reset: true,
      message: "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.",
    },
  });
}

module.exports = {
  FORGOT_PASSWORD_RATE_LIMITED_MESSAGE,
  FORGOT_PASSWORD_SUCCESS_MESSAGE,
  loginController,
  logoutController,
  sessionController,
  forgotPasswordController,
  verifyResetTokenController,
  resetPasswordController,
};
