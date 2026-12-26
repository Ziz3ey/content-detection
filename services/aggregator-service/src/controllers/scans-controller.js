const { HttpError } = require("../utils/http-error");
const { sendJson } = require("../utils/send-json");
const { readJsonBody } = require("../utils/read-json-body");
const { recordAudit } = require("../utils/audit-helper");
const { buildExceptionSnapshot } = require("./exception-controller");

function recentScansController(request, response, scans) {
  const parsedUrl = new URL(request.url, "http://localhost");
  const limitValue = parsedUrl.searchParams.get("limit");
  const sourceValue = parsedUrl.searchParams.get("source")?.toUpperCase();
  const limit = limitValue === null ? undefined : Number(limitValue);
  if (
    limit !== undefined &&
    (!Number.isInteger(limit) || limit < 1 || limit > 100)
  ) {
    throw new HttpError(
      400,
      "INVALID_INPUT",
      "Query 'limit' harus berupa bilangan bulat 1 sampai 100.",
    );
  }

  const options = {};
  if (sourceValue === "MANUAL" || sourceValue === "SCHEDULED") {
    options.scanSource = sourceValue;
  }

  sendJson(response, 200, {
    success: true,
    data: { scans: scans.findRecent(limit, options) },
  });
}

function scanByIdController(_request, response, scans, id, notifications) {
  let decodedId;
  try {
    decodedId = decodeURIComponent(id);
  } catch {
    throw new HttpError(400, "INVALID_INPUT", "Scan ID tidak valid.");
  }

  const scan = scans.findById(decodedId);
  if (!scan) {
    throw new HttpError(404, "NOT_FOUND", "Scan tidak ditemukan.");
  }

  const emailNotification =
    notifications && typeof notifications.findByScanId === "function"
      ? notifications.findByScanId(decodedId, "email")
      : null;

  sendJson(response, 200, {
    success: true,
    data: {
      scan,
      emailNotification,
    },
  });
}

function deleteScanController(_request, response, scans, id) {
  let decodedId;
  try {
    decodedId = decodeURIComponent(id);
  } catch {
    throw new HttpError(400, "INVALID_INPUT", "Scan ID tidak valid.");
  }

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(decodedId)) {
    throw new HttpError(400, "INVALID_INPUT", "Scan ID tidak valid.");
  }

  const deleted = scans.deleteById(decodedId);
  if (!deleted) {
    throw new HttpError(404, "NOT_FOUND", "Scan tidak ditemukan.");
  }

  sendJson(response, 200, { success: true, data: { deleted: true } });
}

async function resendEmailController(_request, response, notificationService, id) {
  if (!notificationService || typeof notificationService.retryScanNotification !== "function") {
    throw new HttpError(503, "SERVICE_UNAVAILABLE", "Layanan notifikasi email tidak aktif.");
  }

  let decodedId;
  try {
    decodedId = decodeURIComponent(id);
  } catch {
    throw new HttpError(400, "INVALID_INPUT", "Scan ID tidak valid.");
  }

  try {
    const result = await notificationService.retryScanNotification(decodedId);
    sendJson(response, 200, { success: true, data: result });
  } catch (error) {
    if (error.code === "SCAN_NOT_FOUND") {
      throw new HttpError(404, "NOT_FOUND", "Scan tidak ditemukan.");
    }
    throw new HttpError(500, "NOTIFICATION_FAILED", error.message);
  }
}

function listScanJobsController(request, response, scanWorker) {
  if (!scanWorker || typeof scanWorker.listJobs !== "function") {
    sendJson(response, 200, { success: true, data: { jobs: [] } });
    return;
  }

  const parsedUrl = new URL(request.url, "http://localhost");
  const limitValue = parsedUrl.searchParams.get("limit");
  const status = parsedUrl.searchParams.get("status") || undefined;
  const officerEmail = parsedUrl.searchParams.get("officerEmail") || undefined;
  const limit = limitValue ? Number(limitValue) : 20;

  const jobs = scanWorker.listJobs(limit, { status, officerEmail });
  sendJson(response, 200, { success: true, data: { jobs } });
}

function getScanJobController(_request, response, scanWorker, jobId) {
  if (!scanWorker || typeof scanWorker.getJob !== "function") {
    throw new HttpError(503, "SERVICE_UNAVAILABLE", "Worker scan tidak tersedia.");
  }

  let decodedId;
  try {
    decodedId = decodeURIComponent(jobId);
  } catch {
    throw new HttpError(400, "INVALID_INPUT", "Job ID tidak valid.");
  }

  const job = scanWorker.getJob(decodedId);
  if (!job) {
    throw new HttpError(404, "NOT_FOUND", "Pekerjaan pemindaian tidak ditemukan.");
  }

  sendJson(response, 200, { success: true, data: { job } });
}

function scanStatsController(request, response, scans) {
  const parsedUrl = new URL(request.url, "http://localhost");
  const daysRaw = parsedUrl.searchParams.get("days");
  const days = daysRaw ? Number(daysRaw) : 7;
  if (!Number.isInteger(days) || days < 1 || days > 90) {
    throw new HttpError(400, "INVALID_INPUT", "Parameter 'days' harus bilangan bulat 1 sampai 90.");
  }
  const activity = typeof scans.getDailyStats === "function" ? scans.getDailyStats(days) : [];
  sendJson(response, 200, { success: true, data: { days, activity } });
}

function scanSourceController(_request, response, scans, id) {
  let decodedId;
  try {
    decodedId = decodeURIComponent(id);
  } catch {
    throw new HttpError(400, "INVALID_INPUT", "Scan ID tidak valid.");
  }
  const source = typeof scans.findSourceHtml === "function" ? scans.findSourceHtml(decodedId) : null;
  if (!source) {
    throw new HttpError(404, "NOT_FOUND", "Data pemindaian tidak ditemukan.");
  }
  sendJson(response, 200, {
    success: true,
    data: {
      id: source.id,
      url: source.url,
      title: source.title,
      scannedAt: source.scannedAt,
      available: Boolean(source.sourceHtml),
      sourceHtml: source.sourceHtml || null,
    },
  });
}

async function markScanExceptionController(request, response, scans, exceptions, session, activityLogs, id) {
  let decodedId;
  try {
    decodedId = decodeURIComponent(id);
  } catch {
    throw new HttpError(400, "INVALID_INPUT", "Scan ID tidak valid.");
  }
  const scan = scans.findById(decodedId);
  if (!scan) {
    throw new HttpError(404, "NOT_FOUND", "Scan tidak ditemukan.");
  }
  if (!exceptions) {
    throw new HttpError(503, "SERVICE_UNAVAILABLE", "Fitur pengecualian tidak tersedia.");
  }

  const body = await readJsonBody(request, 16384);
  const title = typeof body?.title === "string" && body.title.trim() ? body.title.trim() : scan.title || "Konten Resmi Diskominfotik";
  const reason =
    typeof body?.reason === "string" && body.reason.trim()
      ? body.reason.trim()
      : "Konten resmi/edukasi yang diunggah oleh pihak Diskominfotik sehingga memuat kata kunci indikator.";
  const uploaderUnit =
    typeof body?.uploaderUnit === "string" && body.uploaderUnit.trim()
      ? body.uploaderUnit.trim()
      : "Diskominfotik";
  const uploaderName =
    typeof body?.uploaderName === "string" && body.uploaderName.trim()
      ? body.uploaderName.trim()
      : session?.fullName || session?.username || "Petugas Diskominfotik";
  const matchType = body?.matchType === "prefix" ? "prefix" : "exact";
  const categories = body?.categories || ["all"];

  const rule = exceptions.create({
    url: scan.url,
    matchType,
    title,
    reason,
    uploaderUnit,
    uploaderName,
    categories,
    status: "active",
    createdBy: session?.username || "admin",
  });

  const snapshot = buildExceptionSnapshot(rule);
  scans.updateException(scan.id, rule.id, snapshot);

  recordAudit(activityLogs, {
    request,
    session,
    action: "EXCEPTION_CREATED",
    targetType: "exception",
    targetId: rule.id,
    description: `${session?.username || "petugas"} menandai hasil scan ${scan.url} sebagai konten resmi Diskominfotik (${rule.title}).`,
    metadata: { scanId: scan.id, url: scan.url, uploaderUnit: rule.uploaderUnit, title: rule.title },
  });

  sendJson(response, 200, {
    success: true,
    data: {
      exception: rule,
      exceptionInfo: snapshot,
      scan: scans.findById(scan.id),
    },
  });
}

module.exports = {
  deleteScanController,
  getScanJobController,
  listScanJobsController,
  markScanExceptionController,
  recentScansController,
  resendEmailController,
  scanByIdController,
  scanSourceController,
  scanStatsController,
};
