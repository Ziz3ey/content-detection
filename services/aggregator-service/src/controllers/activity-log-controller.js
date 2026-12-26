const { HttpError } = require("../utils/http-error");
const { sendJson } = require("../utils/send-json");

function listActivityLogsController(request, response, activityLogs, session) {
  if (!session || session.role !== "superadmin") {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Akses khusus Superadmin. Petugas tidak memiliki izin untuk melihat log aktivitas.",
    );
  }

  if (!activityLogs || typeof activityLogs.findRecent !== "function") {
    sendJson(response, 200, { success: true, data: { logs: [] } });
    return;
  }

  const { searchParams } = new URL(request.url, "http://localhost");
  const limitRaw = searchParams.get("limit");
  const limit = limitRaw ? Number(limitRaw) : 150;
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new HttpError(400, "INVALID_INPUT", "Parameter 'limit' harus antara 1 sampai 500.");
  }

  const action = searchParams.get("action") || undefined;
  const targetType = searchParams.get("targetType") || undefined;
  const actorUsername = searchParams.get("actor") || undefined;

  const logs = activityLogs.findRecent({ limit, actorUsername, action, targetType });
  sendJson(response, 200, { success: true, data: { logs } });
}

module.exports = { listActivityLogsController };
