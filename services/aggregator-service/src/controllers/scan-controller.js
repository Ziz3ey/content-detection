const { readJsonBody } = require("../utils/read-json-body");
const { sendJson } = require("../utils/send-json");
const { validateScanInput } = require("../utils/validate-scan-input");
const { HttpError } = require("../utils/http-error");
const { recordAudit } = require("../utils/audit-helper");

async function scanController(request, response, scan, scanWorker, session = null, activityLogs = null) {
  const body = await readJsonBody(request);
  const input = validateScanInput(body);
  const initiatedBy = session?.username || null;
  const emailMismatch = Boolean(
    session?.email &&
      input.officerEmail &&
      session.email.toLowerCase() !== input.officerEmail.toLowerCase(),
  );

  if (input.background) {
    if (!scanWorker || typeof scanWorker.dispatchSingleScan !== "function") {
      throw new HttpError(503, "SERVICE_UNAVAILABLE", "Worker background scanning tidak aktif.");
    }
    if (!input.officerEmail) {
      throw new HttpError(400, "INVALID_INPUT", "Email petugas wajib diisi untuk pemindaian.");
    }
    const job = await scanWorker.dispatchSingleScan({
      input: { ...input, initiatedBy },
      officerEmail: input.officerEmail,
      initiatedBy,
    });

    recordAudit(activityLogs, {
      request,
      session,
      action: "SCAN_STARTED",
      targetType: "scan",
      targetId: job.id,
      description: `Akun "${initiatedBy || "petugas"}" memulai pemindaian ${input.crawler.startUrl} dengan email laporan ${input.officerEmail}${emailMismatch ? " (PERINGATAN: email berbeda dari akun login)" : ""}.`,
      metadata: {
        url: input.crawler.startUrl,
        officerEmail: input.officerEmail,
        accountEmail: session?.email || null,
        emailMismatch,
        scanType: "single",
        jobId: job.id,
      },
    });

    sendJson(response, 202, {
      success: true,
      data: {
        jobId: job.id,
        status: job.status,
        officerEmail: job.officerEmail,
        initiatedBy,
        targetUrl: job.targetUrl,
        startedAt: job.startedAt,
        emailMismatch,
        message: "Pemindaian telah dimulai di latar belakang. Anda dapat menutup browser atau meninggalkan dashboard.",
      },
    });
    return;
  }

  const data = await scan({ ...input, initiatedBy });
  recordAudit(activityLogs, {
    request,
    session,
    action: "SCAN_COMPLETED",
    targetType: "scan",
    targetId: data?.pages?.[0]?.id || null,
    description: `Akun "${initiatedBy || "petugas"}" menjalankan pemindaian langsung pada ${input.crawler.startUrl}${emailMismatch ? " (email laporan berbeda dari akun login)" : ""}.`,
    metadata: {
      url: input.crawler.startUrl,
      officerEmail: input.officerEmail || null,
      accountEmail: session?.email || null,
      emailMismatch,
      scanType: "single_sync",
    },
  });
  sendJson(response, 200, { success: true, data });
}

module.exports = { scanController };
