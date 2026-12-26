function getClientIp(request) {
  if (!request) return null;
  const forwarded = request.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return request.socket?.remoteAddress || null;
}

function getUserAgent(request) {
  const ua = request?.headers?.["user-agent"];
  return typeof ua === "string" && ua.trim() ? ua.trim().slice(0, 512) : null;
}

function recordAudit(activityLogs, { request = null, session = null, actor = null, action, targetType = null, targetId = null, description, metadata = null }) {
  if (!activityLogs || typeof activityLogs.record !== "function") return null;
  try {
    const actorUsername = actor?.username ?? session?.username ?? null;
    const actorRole = actor?.role ?? session?.role ?? null;
    const actorEmail = actor?.email ?? session?.email ?? null;
    return activityLogs.record({
      actorUsername,
      actorRole,
      actorEmail,
      action,
      targetType,
      targetId,
      description,
      metadata,
      ipAddress: getClientIp(request),
      userAgent: getUserAgent(request),
    });
  } catch {
    return null;
  }
}

module.exports = {
  getClientIp,
  getUserAgent,
  recordAudit,
};
