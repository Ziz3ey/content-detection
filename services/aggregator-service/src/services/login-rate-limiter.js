const DEFAULT_MAX_FAILURES = 5;
const DEFAULT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMITED_MESSAGE =
  "Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.";

function normalizeIp(request) {
  const raw =
    request?.socket?.remoteAddress ||
    request?.connection?.remoteAddress ||
    "unknown";
  return String(raw).replace(/^::ffff:/i, "").trim() || "unknown";
}

function buildKey(request, username) {
  const ip = normalizeIp(request);
  const normalizedUser =
    typeof username === "string" ? username.trim().toLowerCase() : "";
  return `${ip}::${normalizedUser}`;
}

function createLoginRateLimiter({
  maxAttempts = DEFAULT_MAX_FAILURES,
  windowMs = DEFAULT_WINDOW_MS,
  now = () => Date.now(),
} = {}) {
  const entries = new Map();

  function pruneIfExpired(key, currentTime) {
    const entry = entries.get(key);
    if (!entry) return null;
    if (currentTime - entry.firstFailedAt >= windowMs) {
      entries.delete(key);
      return null;
    }
    return entry;
  }

  function pruneAll(currentTime) {
    for (const [k, entry] of entries) {
      if (currentTime - entry.firstFailedAt >= windowMs) {
        entries.delete(k);
      }
    }
  }

  function check(request, username) {
    const currentTime = now();
    const key = buildKey(request, username);
    const entry = pruneIfExpired(key, currentTime);

    if (!entry || entry.count < maxAttempts) {
      return {
        allowed: true,
        retryAfterSeconds: 0,
        remainingAttempts: Math.max(0, maxAttempts - (entry?.count || 0)),
      };
    }

    const remainingMs = Math.max(1000, entry.firstFailedAt + windowMs - currentTime);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
      remainingAttempts: 0,
    };
  }

  function recordFailure(request, username) {
    const currentTime = now();
    if (entries.size > 1000) {
      pruneAll(currentTime);
    }
    const key = buildKey(request, username);
    const existing = pruneIfExpired(key, currentTime);

    if (!existing) {
      const next = { count: 1, firstFailedAt: currentTime };
      entries.set(key, next);
      return next.count;
    }

    existing.count += 1;
    return existing.count;
  }

  function reset(request, username) {
    const key = buildKey(request, username);
    entries.delete(key);
  }

  return {
    maxAttempts,
    windowMs,
    check,
    recordFailure,
    reset,
    size: () => entries.size,
  };
}

module.exports = {
  DEFAULT_MAX_FAILURES,
  DEFAULT_WINDOW_MS,
  RATE_LIMITED_MESSAGE,
  createLoginRateLimiter,
};
