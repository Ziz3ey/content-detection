const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { afterEach, beforeEach, test } = require("node:test");
const { once } = require("node:events");
const { createDataAccess } = require("content-detection-data-access");
const { createApp } = require("../src/app");
const { loadAggregatorConfig } = require("../src/config/aggregator-config");
const {
  SCRYPT_HASH_REGEX,
  createAuthService,
  hashPassword,
  hashResetToken,
} = require("../src/services/auth-service");
const { scryptSync, randomBytes } = require("node:crypto");
const { createNotificationService } = require("../src/services/notification-service");
const { createLoginRateLimiter } = require("../src/services/login-rate-limiter");
const {
  FORGOT_PASSWORD_SUCCESS_MESSAGE,
} = require("../src/controllers/auth-controller");

let tempDir;
let dataAccess;
let server;
let baseUrl;
let sentMails;
let nowMs;

async function startTestApp({ smtpConfigured = true, maxResetAttempts = 5 } = {}) {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "aggregator-reset-test-"));
  const dbPath = path.join(tempDir, "test.sqlite");
  dataAccess = createDataAccess(dbPath);
  sentMails = [];
  nowMs = 1_750_000_000_000;

  const initialHash = hashPassword("K0m!nfo-Smbw#2025");
  const config = loadAggregatorConfig({
    ADMIN_USERNAME: "admin",
    ADMIN_PASSWORD_HASH: initialHash,
    ADMIN_EMAIL: "admin@sumbawakab.go.id",
    AUTH_COOKIE_SECURE: "false",
    DASHBOARD_ORIGIN: "http://localhost:5173",
    PASSWORD_RESET_TTL_MS: String(15 * 60 * 1000),
    ...(smtpConfigured
      ? {
          SMTP_HOST: "smtp.example.local",
          SMTP_PORT: "587",
          SMTP_SECURE: "false",
          SMTP_USER: "noreply@sumbawakab.go.id",
          SMTP_PASS: "smtp-secret",
          EMAIL_FROM: "Pemkab Sumbawa <noreply@sumbawakab.go.id>",
          EMAIL_TO: "admin@sumbawakab.go.id",
        }
      : {}),
  });

  const transporter = smtpConfigured
    ? {
        async sendMail(options) {
          sentMails.push(options);
          return { messageId: `msg-${sentMails.length}` };
        },
      }
    : undefined;

  const notificationService = createNotificationService({
    config: config.smtp,
    notifications: dataAccess.notifications,
    sites: dataAccess.sites,
    scans: dataAccess.scans,
    transporter,
    logger: { info() {}, warn() {}, error() {} },
  });

  const auth = createAuthService({
    ...config.auth,
    dashboardOrigin: config.dashboardOrigin,
    authRepository: dataAccess.auth,
    notificationService,
    logger: { info() {}, warn() {}, error() {} },
    now: () => nowMs,
  });

  const passwordResetRateLimiter = createLoginRateLimiter({
    maxAttempts: maxResetAttempts,
    windowMs: 15 * 60 * 1000,
    now: () => nowMs,
  });

  server = createApp({
    config,
    auth,
    dataAccess,
    notificationService,
    passwordResetRateLimiter,
    enableScheduler: false,
    logger: { info() {}, warn() {}, error() {} },
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  return { config, auth, notificationService, dbPath, initialHash };
}

beforeEach(() => {
  tempDir = null;
  dataAccess = null;
  server = null;
  baseUrl = null;
  sentMails = [];
});

afterEach(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (dataAccess) {
    dataAccess.close();
  }
  if (tempDir) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

function extractTokenFromEmail(mail) {
  const match = String(mail.text || "").match(/#reset-kata-sandi\?token=([a-f0-9]{64})/i);
  assert.ok(match, "Reset URL with 64-hex token should be present in email");
  return match[1];
}

test("alur lengkap lupa kata sandi via email hingga login dengan sandi baru dan persistensi restart", async () => {
  const { config } = await startTestApp({ smtpConfigured: true });

  // 1. Login awal membuat sesi aktif
  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "K0m!nfo-Smbw#2025" }),
  });
  assert.equal(loginRes.status, 200);
  const cookieHeader = loginRes.headers.get("set-cookie").split(";")[0];

  // 2. Email tidak terdaftar -> tetap 200 generik, tidak mengirim email
  const unknownRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "orang-lain@example.com" }),
  });
  const unknownPayload = await unknownRes.json();
  assert.equal(unknownRes.status, 200);
  assert.equal(unknownPayload.data.message, FORGOT_PASSWORD_SUCCESS_MESSAGE);
  assert.equal(sentMails.length, 0);

  // 3. Email admin terdaftar -> 200 generik & email dikirim dengan token hash tersimpan
  const forgotRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "ADMIN@sumbawakab.go.id" }),
  });
  const forgotPayload = await forgotRes.json();
  assert.equal(forgotRes.status, 200);
  assert.equal(forgotPayload.data.message, FORGOT_PASSWORD_SUCCESS_MESSAGE);
  assert.equal(sentMails.length, 1);
  assert.equal(sentMails[0].to, "admin@sumbawakab.go.id");

  const rawToken = extractTokenFromEmail(sentMails[0]);
  // Pastikan token mentah TIDAK disimpan di SQLite, melainkan SHA-256 hash
  assert.equal(dataAccess.auth.findResetToken(rawToken), null);
  assert.ok(dataAccess.auth.findResetToken(hashResetToken(rawToken)));

  // 4. Verifikasi token valid
  const verifyRes = await fetch(
    `${baseUrl}/api/v1/auth/reset-password/verify?token=${rawToken}`,
  );
  assert.equal(verifyRes.status, 200);
  const verifyPayload = await verifyRes.json();
  assert.equal(verifyPayload.data.valid, true);

  // 5. Validasi kata sandi terlalu pendek & tidak cocok
  const shortRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: rawToken, password: "pendek", confirmPassword: "pendek" }),
  });
  assert.equal(shortRes.status, 400);
  assert.equal((await shortRes.json()).error.code, "INVALID_PASSWORD");

  const mismatchRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: rawToken,
      password: "B3nteng!Lestari#2026",
      confirmPassword: "different-password-789",
    }),
  });
  assert.equal(mismatchRes.status, 400);
  assert.equal((await mismatchRes.json()).error.code, "PASSWORD_MISMATCH");

  // 5b. Tolak kata sandi lemah / mengandung username / sama dengan kata sandi lama (token tidak hangus!)
  for (const weakPw of [
    "123456789012",
    "password1234",
    "Sangat!Admin2026",
    "hurufkecilsemuanya",
  ]) {
    const weakRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: rawToken,
        password: weakPw,
        confirmPassword: weakPw,
      }),
    });
    assert.equal(weakRes.status, 400, `Should reject weak password: ${weakPw}`);
    assert.equal((await weakRes.json()).error.code, "WEAK_PASSWORD");
  }

  const reuseOldRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: rawToken,
      password: "K0m!nfo-Smbw#2025",
      confirmPassword: "K0m!nfo-Smbw#2025",
    }),
  });
  assert.equal(reuseOldRes.status, 400);
  assert.equal((await reuseOldRes.json()).error.code, "PASSWORD_REUSED");

  // 6. Reset kata sandi berhasil dengan kata sandi kuat
  const resetRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: rawToken,
      password: "B3nteng!Lestari#2026",
      confirmPassword: "B3nteng!Lestari#2026",
    }),
  });
  assert.equal(resetRes.status, 200);
  assert.equal((await resetRes.json()).data.reset, true);
  // Pastikan hash baru menggunakan parameter scrypt eksplisit yang lebih kuat
  const storedCred = dataAccess.auth.getCredential("admin");
  assert.ok(storedCred.passwordHash.startsWith("scrypt$N=32768,r=8,p=1$"));
  assert.ok(SCRYPT_HASH_REGEX.test(storedCred.passwordHash));
  // Email konfirmasi perubahan kata sandi terkirim
  assert.equal(sentMails.length, 2);

  // 7. Sesi lama harus sudah dibatalkan
  const oldSessionRes = await fetch(`${baseUrl}/api/v1/auth/session`, {
    headers: { Cookie: cookieHeader },
  });
  assert.equal((await oldSessionRes.json()).data.authenticated, false);

  // 8. Token tidak dapat digunakan ulang
  const reuseRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: rawToken,
      password: "L@in!KuatBanget#2027",
      confirmPassword: "L@in!KuatBanget#2027",
    }),
  });
  assert.equal(reuseRes.status, 400);
  assert.equal((await reuseRes.json()).error.code, "TOKEN_USED");

  // 9. Kata sandi lama ditolak, kata sandi baru diterima
  const oldLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "K0m!nfo-Smbw#2025" }),
  });
  assert.equal(oldLoginRes.status, 401);

  const newLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "B3nteng!Lestari#2026" }),
  });
  assert.equal(newLoginRes.status, 200);

  // 10. Simulasi restart server -> instance auth baru tetap memakai hash terbaru dari SQLite
  const restartedAuth = createAuthService({
    ...config.auth,
    authRepository: dataAccess.auth,
    logger: { info() {}, warn() {}, error() {} },
  });
  assert.equal(restartedAuth.authenticateCredentials("admin", "K0m!nfo-Smbw#2025"), false);
  assert.equal(restartedAuth.authenticateCredentials("admin", "B3nteng!Lestari#2026"), true);
});

test("kompatibilitas mundur dengan format hash scrypt lama", () => {
  const salt = randomBytes(16);
  const derived = scryptSync("L3gacy!Smbw#2024", salt, 64);
  const legacyHash = `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
  const auth = createAuthService({
    username: "admin",
    passwordHash: legacyHash,
    logger: { info() {}, warn() {}, error() {} },
  });
  assert.equal(auth.authenticateCredentials("admin", "L3gacy!Smbw#2024"), true);
  assert.equal(auth.authenticateCredentials("admin", "SalahBanget!2024"), false);
});

test("menolak token kedaluwarsa, email tidak valid, SMTP belum siap, dan rate limit", async () => {
  await startTestApp({ smtpConfigured: true, maxResetAttempts: 2 });

  // Email format salah -> 400
  const invalidEmailRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "bukan-email" }),
  });
  assert.equal(invalidEmailRes.status, 400);

  // Request ke-1 & ke-2 berhasil
  const req1 = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@sumbawakab.go.id" }),
  });
  assert.equal(req1.status, 200);
  const token = extractTokenFromEmail(sentMails[0]);

  const req2 = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@sumbawakab.go.id" }),
  });
  assert.equal(req2.status, 200);
  const latestToken = extractTokenFromEmail(sentMails[1]);

  // Token pertama sudah di-invalidate oleh permintaan kedua
  const oldTokenVerify = await fetch(
    `${baseUrl}/api/v1/auth/reset-password/verify?token=${token}`,
  );
  assert.equal(oldTokenVerify.status, 400);
  assert.equal((await oldTokenVerify.json()).error.code, "TOKEN_USED");

  // Request ke-3 -> 429 rate limited
  const req3 = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@sumbawakab.go.id" }),
  });
  assert.equal(req3.status, 429);

  // Lewati masa berlaku 15 menit -> token kedaluwarsa
  nowMs += 15 * 60 * 1000 + 1;
  const expiredRes = await fetch(
    `${baseUrl}/api/v1/auth/reset-password/verify?token=${latestToken}`,
  );
  assert.equal(expiredRes.status, 400);
  assert.equal((await expiredRes.json()).error.code, "TOKEN_EXPIRED");
});

test("mengembalikan 503 ketika SMTP belum dikonfigurasi", async () => {
  await startTestApp({ smtpConfigured: false });
  const res = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@sumbawakab.go.id" }),
  });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.code, "SMTP_NOT_CONFIGURED");
});
