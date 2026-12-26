const { HttpError } = require("../utils/http-error");
const { readJsonBody } = require("../utils/read-json-body");
const { sendJson } = require("../utils/send-json");
const { recordAudit } = require("../utils/audit-helper");
const { urlForComparison } = require("content-detection-data-access");

function buildExceptionSnapshot(rule) {
  return {
    id: rule.id,
    title: rule.title,
    reason: rule.reason,
    uploaderUnit: rule.uploaderUnit,
    uploaderName: rule.uploaderName || null,
    categories: rule.categories,
    matchType: rule.matchType,
    url: rule.url,
    verifiedAt: new Date().toISOString(),
  };
}

function applyRuleToMatchingScans(scans, rule) {
  if (!scans || !rule || rule.status !== "active") return 0;
  let updatedCount = 0;
  const recent = scans.findRecent(100);
  const normalizedRule = urlForComparison(rule.url);
  const snapshot = buildExceptionSnapshot(rule);
  for (const s of recent) {
    const normalizedScan = urlForComparison(s.url);
    const matched =
      rule.matchType === "exact"
        ? normalizedScan === normalizedRule
        : normalizedScan.startsWith(normalizedRule);
    if (matched) {
      scans.updateException(s.id, rule.id, snapshot);
      updatedCount += 1;
    }
  }
  return updatedCount;
}

async function listExceptionsController(_request, response, exceptions) {
  const list = exceptions ? exceptions.findAll() : [];
  sendJson(response, 200, { success: true, data: { exceptions: list } });
}

async function createExceptionController(request, response, exceptions, scans, session, activityLogs) {
  const body = await readJsonBody(request, 16384);
  let created;
  try {
    created = exceptions.create({
      url: body?.url,
      matchType: body?.matchType === "prefix" ? "prefix" : "exact",
      title: body?.title,
      reason: body?.reason,
      uploaderUnit: body?.uploaderUnit || "Diskominfotik",
      uploaderName: body?.uploaderName || session?.fullName || session?.username,
      categories: body?.categories || ["all"],
      status: body?.status === "inactive" ? "inactive" : "active",
      createdBy: session?.username || "admin",
    });
  } catch (error) {
    throw new HttpError(400, "INVALID_INPUT", error.message || "Data pengecualian tidak valid.");
  }

  let appliedCount = 0;
  if (body?.applyToExisting !== false && created.status === "active") {
    appliedCount = applyRuleToMatchingScans(scans, created);
  }

  recordAudit(activityLogs, {
    request,
    session,
    action: "EXCEPTION_CREATED",
    targetType: "exception",
    targetId: created.id,
    description: `${session.username} menambahkan pengecualian konten resmi (${created.uploaderUnit}): "${created.title}" pada ${created.url}.`,
    metadata: { url: created.url, title: created.title, matchType: created.matchType, uploaderUnit: created.uploaderUnit, appliedCount },
  });

  sendJson(response, 201, {
    success: true,
    data: { exception: created, appliedCount },
  });
}

async function updateExceptionController(request, response, exceptions, scans, session, activityLogs, id) {
  const decodedId = decodeURIComponent(id);
  const existing = exceptions.findById(decodedId);
  if (!existing) {
    throw new HttpError(404, "NOT_FOUND", "Data pengecualian tidak ditemukan.");
  }

  const body = await readJsonBody(request, 16384);
  let updated;
  try {
    updated = exceptions.update(decodedId, {
      url: body?.url,
      matchType: body?.matchType,
      title: body?.title,
      reason: body?.reason,
      uploaderUnit: body?.uploaderUnit,
      uploaderName: body?.uploaderName,
      categories: body?.categories,
      status: body?.status,
    });
  } catch (error) {
    throw new HttpError(400, "INVALID_INPUT", error.message || "Data pengecualian tidak valid.");
  }

  let appliedCount = 0;
  if (updated.status === "active") {
    appliedCount = applyRuleToMatchingScans(scans, updated);
  } else if (scans && typeof scans.clearExceptionByExceptionId === "function") {
    scans.clearExceptionByExceptionId(updated.id);
  }

  recordAudit(activityLogs, {
    request,
    session,
    action: "EXCEPTION_UPDATED",
    targetType: "exception",
    targetId: updated.id,
    description: `${session.username} memperbarui pengecualian konten resmi "${updated.title}" (status: ${updated.status}).`,
    metadata: { url: updated.url, status: updated.status, appliedCount },
  });

  sendJson(response, 200, { success: true, data: { exception: updated, appliedCount } });
}

async function deleteExceptionController(request, response, exceptions, scans, session, activityLogs, id) {
  const decodedId = decodeURIComponent(id);
  const existing = exceptions.findById(decodedId);
  if (!existing) {
    throw new HttpError(404, "NOT_FOUND", "Data pengecualian tidak ditemukan.");
  }

  exceptions.deleteById(decodedId);
  if (scans && typeof scans.clearExceptionByExceptionId === "function") {
    scans.clearExceptionByExceptionId(decodedId);
  }

  recordAudit(activityLogs, {
    request,
    session,
    action: "EXCEPTION_DELETED",
    targetType: "exception",
    targetId: existing.id,
    description: `${session.username} menghapus pengecualian konten resmi "${existing.title}" (${existing.url}).`,
    metadata: { url: existing.url, title: existing.title },
  });

  sendJson(response, 200, { success: true, data: { deleted: true } });
}

module.exports = {
  buildExceptionSnapshot,
  listExceptionsController,
  createExceptionController,
  updateExceptionController,
  deleteExceptionController,
};
