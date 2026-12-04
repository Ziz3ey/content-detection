const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { once } = require("node:events");
const { createDataAccess } = require("content-detection-data-access");
const { createApp } = require("../src/app");
const {
  loadAggregatorConfig,
  readLoginRateLimitConfig,
} = require("../src/config/aggregator-config");
const { createAuthService, hashPassword } = require("../src/services/auth-service");
const {
  DEFAULT_MAX_FAILURES,
  DEFAULT_WINDOW_MS,
  RATE_LIMITED_MESSAGE,
  createLoginRateLimiter,
} = require("../src/services/login-rate-limiter");

let tempDir;
let dataAccess;
let server;
let baseUrl;
let nowMs = 1_700_000_000_000;

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "aggregator-rate-limit-test-"));
  const dbPath = path.join(tempDir, "test.sqlite");
  dataAccess = createDataAccess(dbPath);

  const passwordHash = hashPassword("admin-secret-123");
  const config = loadAggregatorConfig({
    ADMIN_USERNAME: "admin",
    ADMIN_PASSWORD_HASH: passwordHash,
    AUTH_COOKIE_SECURE: "false",
    LOGIN_RATE_LIMIT_MAX: "5",
    LOGIN_RATE_LIMIT_WINDOW_MS: "300000",
  });

  const auth = createAuthService(config.auth);
  const loginRateLimiter = createLoginRateLimiter({
    ...config.loginRateLimit,
    now: () => nowMs,
  });

  server = createApp({
    config,
    auth,
    dataAccess,
    loginRateLimiter,
    enableScheduler: false,
    logger: { info() {}, warn() {}, error() {} },
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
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

async function postLogin(username, password) {
  const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const payload = await response.json();
  return { response, payload };
}

test("readLoginRateLimitConfig memakai default 5/5menit dan mendukung env override", () => {
  const defaults = readLoginRateLimitConfig({});
  assert.deepEqual(defaults, {
    maxAttempts: DEFAULT_MAX_FAILURES,
    windowMs: DEFAULT_WINDOW_MS,
  });

  const custom = readLoginRateLimitConfig({
    LOGIN_RATE_LIMIT_MAX: "3",
    LOGIN_RATE_LIMIT_WINDOW_MS: "60000",
  });
  assert.deepEqual(custom, { maxAttempts: 3, windowMs: 60000 });

  assert.throws(
    () => readLoginRateLimitConfig({ LOGIN_RATE_LIMIT_MAX: "0" }),
    /LOGIN_RATE_LIMIT_MAX/,
  );
  assert.throws(
    () => readLoginRateLimitConfig({ LOGIN_RATE_LIMIT_WINDOW_MS: "abc" }),
    /LOGIN_RATE_LIMIT_WINDOW_MS/,
  );
});

test("mengembalikan HTTP 429 + Retry-After pada percobaan gagal ke-6 dan mereset setelah jendela berakhir", async () => {
  nowMs = 1_700_000_000_000;
  for (let i = 1; i <= 5; i += 1) {
    const { response, payload } = await postLogin("admin", `salah-${i}`);
    assert.equal(response.status, 401);
    assert.equal(payload.success, false);
    assert.equal(payload.error.code, "INVALID_CREDENTIALS");
  }

  // Percobaan ke-6 -> ditolak 429 dengan Retry-After & pesan Indonesia standar
  const blocked = await postLogin("admin", "admin-secret-123");
  assert.equal(blocked.response.status, 429);
  assert.equal(blocked.payload.success, false);
  assert.equal(blocked.payload.error.code, "RATE_LIMITED");
  assert.equal(blocked.payload.error.message, RATE_LIMITED_MESSAGE);
  const retryAfter = Number(blocked.response.headers.get("retry-after"));
  assert.ok(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 300);

  // Username berbeda di IP sama tidak ikut terblokir
  const otherUser = await postLogin("pengguna-lain", "salah");
  assert.equal(otherUser.response.status, 401);

  // Setelah jendela 5 menit lewat, percobaan kembali terbuka dan login sah berhasil
  nowMs += 300_001;
  const recovered = await postLogin("admin", "admin-secret-123");
  assert.equal(recovered.response.status, 200);
  assert.equal(recovered.payload.success, true);
  assert.equal(recovered.payload.data.authenticated, true);
});

test("login sah sebelum batas kegagalan tercapai berhasil dan mengosongkan hitungan", async () => {
  nowMs = 1_800_000_000_000;
  for (let i = 1; i <= 4; i += 1) {
    const { response } = await postLogin("admin", `gagal-${i}`);
    assert.equal(response.status, 401);
  }

  // Kegagalan ke-4 diikuti login sah -> harus berhasil 200 dan mereset hitungan
  const validLogin = await postLogin("admin", "admin-secret-123");
  assert.equal(validLogin.response.status, 200);
  assert.equal(validLogin.payload.success, true);

  // Kini harus memiliki kuota penuh 5 kegagalan lagi sebelum 429
  for (let i = 1; i <= 5; i += 1) {
    const { response } = await postLogin("admin", `ulang-${i}`);
    assert.equal(response.status, 401);
  }
  const blockedAgain = await postLogin("admin", "ulang-6");
  assert.equal(blockedAgain.response.status, 429);
});
