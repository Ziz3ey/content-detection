const { randomUUID } = require("node:crypto");
const {
  DEFAULT_RECENT_LIMIT,
  MAX_CONTENT_TYPE_LENGTH,
  MAX_RECENT_LIMIT,
  MAX_TITLE_LENGTH,
  MAX_URL_LENGTH,
} = require("../config/database-config");

const SCAN_STATUSES = new Set(["success", "failed"]);
const DETECTION_STATUSES = new Set(["success", "failed", "skipped"]);
const SCAN_SOURCES = new Set(["MANUAL", "SCHEDULED"]);

class DataValidationError extends TypeError {
  constructor(message) {
    super(message);
    this.name = "DataValidationError";
  }
}

class DataAccessError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = "DataAccessError";
  }
}

function normalizeUrl(value) {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > MAX_URL_LENGTH
  ) {
    throw new DataValidationError(
      "url must be a non-empty string within the configured length limit.",
    );
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(value);
  } catch {
    throw new DataValidationError("url must be a valid absolute URL.");
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new DataValidationError("url must use HTTP or HTTPS.");
  }

  return parsedUrl.href;
}

function validateJsonValue(value, field, ancestors = new Set()) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new DataValidationError(`${field} contains a non-finite number.`);
    }
    return;
  }

  if (typeof value !== "object") {
    throw new DataValidationError(
      `${field} must contain JSON-compatible values.`,
    );
  }

  if (ancestors.has(value)) {
    throw new DataValidationError(
      `${field} must not contain circular references.`,
    );
  }

  if (
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  ) {
    throw new DataValidationError(`${field} must be a plain JSON object.`);
  }

  ancestors.add(value);
  const values = Array.isArray(value) ? value : Object.values(value);
  for (const entry of values) {
    if (entry === undefined) {
      throw new DataValidationError(
        `${field} must not contain undefined values.`,
      );
    }
    validateJsonValue(entry, field, ancestors);
  }
  ancestors.delete(value);
}

function normalizeResult(result, status, resultField, statusField) {
  if (result === undefined || result === null) {
    if (status !== undefined && !DETECTION_STATUSES.has(status)) {
      throw new DataValidationError(
        `${statusField} is not a supported status.`,
      );
    }
    return { status: status || "skipped", json: null };
  }

  if (typeof result !== "object" || Array.isArray(result)) {
    throw new DataValidationError(`${resultField} must be an object or null.`);
  }
  validateJsonValue(result, resultField);

  const inferredStatus = result.success === false ? "failed" : "success";
  const normalizedStatus = status === undefined ? inferredStatus : status;
  if (!DETECTION_STATUSES.has(normalizedStatus)) {
    throw new DataValidationError(`${statusField} is not a supported status.`);
  }
  if (
    typeof result.success === "boolean" &&
    ((result.success && normalizedStatus !== "success") ||
      (!result.success && normalizedStatus !== "failed"))
  ) {
    throw new DataValidationError(
      `${statusField} conflicts with ${resultField}.success.`,
    );
  }

  return { status: normalizedStatus, json: JSON.stringify(result) };
}

function normalizeOptionalString(value, field, maxLength) {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string" || value.length > maxLength) {
    throw new DataValidationError(
      `${field} must be a string within the configured length limit.`,
    );
  }
  return value;
}

function normalizeCrawlMetadata(value) {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new DataValidationError(
      "crawlMetadata must be a plain JSON object or null.",
    );
  }
  validateJsonValue(value, "crawlMetadata");
  return JSON.stringify(value);
}

function normalizeScan(scan) {
  if (scan === null || typeof scan !== "object" || Array.isArray(scan)) {
    throw new DataValidationError("scan must be an object.");
  }

  const url = normalizeUrl(scan.url);
  if (!SCAN_STATUSES.has(scan.crawlStatus)) {
    throw new DataValidationError("crawlStatus must be 'success' or 'failed'.");
  }

  let scannedAt;
  if (scan.scannedAt === undefined) {
    scannedAt = new Date().toISOString();
  } else if (
    typeof scan.scannedAt === "string" &&
    !Number.isNaN(Date.parse(scan.scannedAt))
  ) {
    scannedAt = new Date(scan.scannedAt).toISOString();
  } else {
    throw new DataValidationError("scannedAt must be a valid date string.");
  }

  const httpStatus = scan.httpStatus ?? null;
  if (
    httpStatus !== null &&
    (!Number.isInteger(httpStatus) || httpStatus < 100 || httpStatus > 599)
  ) {
    throw new DataValidationError(
      "httpStatus must be an HTTP status code or null.",
    );
  }

  const textDetection = normalizeResult(
    scan.textDetection,
    scan.textDetectionStatus,
    "textDetection",
    "textDetectionStatus",
  );
  const defacementDetection = normalizeResult(
    scan.defacementDetection,
    scan.defacementDetectionStatus,
    "defacementDetection",
    "defacementDetectionStatus",
  );
  const linkDetection = normalizeResult(
    scan.linkDetection,
    scan.linkDetectionStatus,
    "linkDetection",
    "linkDetectionStatus",
  );

  if (
    scan.id !== undefined &&
    (typeof scan.id !== "string" ||
      scan.id.length === 0 ||
      scan.id.length > 128)
  ) {
    throw new DataValidationError(
      "id must be a non-empty string no longer than 128 characters.",
    );
  }

  const scanSource = scan.scanSource === "SCHEDULED" ? "SCHEDULED" : "MANUAL";

  const officerEmail =
    typeof scan.officerEmail === "string" && scan.officerEmail.trim().length > 0
      ? scan.officerEmail.trim().toLowerCase()
      : null;

  const initiatedBy =
    typeof scan.initiatedBy === "string" && scan.initiatedBy.trim().length > 0
      ? scan.initiatedBy.trim().slice(0, 128)
      : null;

  const sourceHtml =
    typeof scan.sourceHtml === "string" && scan.sourceHtml.length > 0
      ? scan.sourceHtml.slice(0, 512 * 1024)
      : null;

  const exceptionId =
    typeof scan.exceptionId === "string" && scan.exceptionId.trim().length > 0
      ? scan.exceptionId.trim().slice(0, 128)
      : null;

  let exceptionInfo = null;
  if (scan.exceptionInfo && typeof scan.exceptionInfo === "object" && !Array.isArray(scan.exceptionInfo)) {
    validateJsonValue(scan.exceptionInfo, "exceptionInfo");
    exceptionInfo = JSON.stringify(scan.exceptionInfo);
  }

  return {
    id: scan.id || randomUUID(),
    url,
    scannedAt,
    crawlStatus: scan.crawlStatus,
    httpStatus,
    contentType: normalizeOptionalString(
      scan.contentType,
      "contentType",
      MAX_CONTENT_TYPE_LENGTH,
    ),
    title: normalizeOptionalString(scan.title, "title", MAX_TITLE_LENGTH),
    crawlMetadata: normalizeCrawlMetadata(scan.crawlMetadata),
    scanSource,
    officerEmail,
    initiatedBy,
    sourceHtml,
    exceptionId,
    exceptionInfo,
    textDetectionStatus: textDetection.status,
    textDetectionResult: textDetection.json,
    defacementDetectionStatus: defacementDetection.status,
    defacementDetectionResult: defacementDetection.json,
    linkDetectionStatus: linkDetection.status,
    linkDetectionResult: linkDetection.json,
  };
}

function mapRow(row, options = {}) {
  if (!row) {
    return null;
  }

  const mapped = {
    id: row.id,
    url: row.url,
    scannedAt: row.scanned_at,
    crawlStatus: row.crawl_status,
    httpStatus: row.http_status,
    contentType: row.content_type,
    title: row.title,
    crawlMetadata:
      row.crawl_metadata === null ? null : JSON.parse(row.crawl_metadata),
    scanSource: row.scan_source || "MANUAL",
    officerEmail: row.officer_email || null,
    initiatedBy: row.initiated_by || null,
    hasSourceHtml: Boolean(row.has_source_html || row.source_html),
    exceptionId: row.exception_id || null,
    exceptionInfo:
      row.exception_info ? JSON.parse(row.exception_info) : null,
    textDetectionStatus: row.text_detection_status,
    textDetection:
      row.text_detection_result === null
        ? null
        : JSON.parse(row.text_detection_result),
    defacementDetectionStatus: row.defacement_detection_status,
    defacementDetection:
      row.defacement_detection_result === null
        ? null
        : JSON.parse(row.defacement_detection_result),
    linkDetectionStatus: row.link_detection_status,
    linkDetection:
      row.link_detection_result === null
        ? null
        : JSON.parse(row.link_detection_result),
  };

  if (options.includeSourceHtml) {
    mapped.sourceHtml = row.source_html || null;
  }

  return mapped;
}

const SUMMARY_COLUMNS = `
  id, url, scanned_at, crawl_status, http_status, content_type, title, crawl_metadata,
  scan_source, officer_email, initiated_by,
  (CASE WHEN source_html IS NOT NULL AND length(source_html) > 0 THEN 1 ELSE 0 END) AS has_source_html,
  exception_id, exception_info,
  text_detection_status, text_detection_result,
  defacement_detection_status, defacement_detection_result,
  link_detection_status, link_detection_result
`;

class ScanRepository {
  constructor(database) {
    this.database = database;
    this.insertStatement = database.prepare(`
      INSERT INTO scans (
        id, url, scanned_at, crawl_status, http_status, content_type, title, crawl_metadata,
        scan_source, officer_email, initiated_by, source_html, exception_id, exception_info,
        text_detection_status, text_detection_result,
        defacement_detection_status, defacement_detection_result,
        link_detection_status, link_detection_result
      ) VALUES (
        @id, @url, @scannedAt, @crawlStatus, @httpStatus, @contentType, @title, @crawlMetadata,
        @scanSource, @officerEmail, @initiatedBy, @sourceHtml, @exceptionId, @exceptionInfo,
        @textDetectionStatus, @textDetectionResult,
        @defacementDetectionStatus, @defacementDetectionResult,
        @linkDetectionStatus, @linkDetectionResult
      )
    `);
    this.findByIdStatement = database.prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM scans WHERE id = ?`,
    );
    this.findSourceHtmlByIdStatement = database.prepare(
      "SELECT id, url, title, source_html, scanned_at FROM scans WHERE id = ?",
    );
    this.updateExceptionStatement = database.prepare(
      "UPDATE scans SET exception_id = @exceptionId, exception_info = @exceptionInfo WHERE id = @id",
    );
    this.clearExceptionByExceptionIdStatement = database.prepare(
      "UPDATE scans SET exception_id = NULL, exception_info = NULL WHERE exception_id = ?",
    );
    this.deleteByIdStatement = database.prepare(
      "DELETE FROM scans WHERE id = ?",
    );
    this.findByUrlStatement = database.prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM scans WHERE url = ? ORDER BY scanned_at DESC, id DESC`,
    );
    this.findRecentStatement = database.prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM scans ORDER BY scanned_at DESC, id DESC LIMIT ?`,
    );
    this.findRecentFilteredStatement = database.prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM scans WHERE scan_source = ? ORDER BY scanned_at DESC, id DESC LIMIT ?`,
    );
  }

  create(scan) {
    return this.createMany([scan])[0];
  }

  createMany(scans) {
    if (!Array.isArray(scans)) {
      throw new DataValidationError("scans must be an array.");
    }
    const records = scans.map(normalizeScan);
    if (records.length === 0) {
      return [];
    }

    try {
      return this.database.transaction(() => {
        for (const record of records) {
          this.insertStatement.run(record);
        }
        return records.map((record) =>
          mapRow(this.findByIdStatement.get(record.id)),
        );
      })();
    } catch (error) {
      if (error instanceof DataAccessError) {
        throw error;
      }
      const message =
        records.length === 1
          ? "Could not create scan record."
          : "Could not create scan records.";
      throw new DataAccessError(message, error);
    }
  }

  findById(id) {
    if (typeof id !== "string" || id.length === 0) {
      throw new DataValidationError("id must be a non-empty string.");
    }
    try {
      return mapRow(this.findByIdStatement.get(id));
    } catch (error) {
      throw new DataAccessError("Could not read scan record.", error);
    }
  }

  deleteById(id) {
    if (typeof id !== "string" || id.length === 0 || id.length > 128) {
      throw new DataValidationError(
        "id must be a non-empty string no longer than 128 characters.",
      );
    }
    try {
      return this.deleteByIdStatement.run(id).changes > 0;
    } catch (error) {
      throw new DataAccessError("Could not delete scan record.", error);
    }
  }

  findRecent(limit = DEFAULT_RECENT_LIMIT, options = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RECENT_LIMIT) {
      throw new DataValidationError(
        `limit must be between 1 and ${MAX_RECENT_LIMIT}.`,
      );
    }
    const filterSource =
      options?.scanSource === "MANUAL" || options?.scanSource === "SCHEDULED"
        ? options.scanSource
        : null;
    try {
      if (filterSource) {
        return this.findRecentFilteredStatement
          .all(filterSource, limit)
          .map(mapRow);
      }
      return this.findRecentStatement.all(limit).map(mapRow);
    } catch (error) {
      throw new DataAccessError("Could not read recent scan records.", error);
    }
  }

  findByUrl(url) {
    const normalizedUrl = normalizeUrl(url);
    try {
      return this.findByUrlStatement.all(normalizedUrl).map((row) => mapRow(row));
    } catch (error) {
      throw new DataAccessError("Could not find scans for URL.", error);
    }
  }

  findSourceHtml(id) {
    if (typeof id !== "string" || id.length === 0) {
      throw new DataValidationError("id must be a non-empty string.");
    }
    try {
      const row = this.findSourceHtmlByIdStatement.get(id);
      if (!row) return null;
      return {
        id: row.id,
        url: row.url,
        title: row.title,
        scannedAt: row.scanned_at,
        sourceHtml: row.source_html || null,
      };
    } catch (error) {
      throw new DataAccessError("Could not read scan source HTML.", error);
    }
  }

  updateException(id, exceptionId, exceptionInfo) {
    try {
      const result = this.updateExceptionStatement.run({
        id,
        exceptionId: exceptionId || null,
        exceptionInfo: exceptionInfo ? JSON.stringify(exceptionInfo) : null,
      });
      return result.changes > 0;
    } catch (error) {
      throw new DataAccessError("Could not update scan exception.", error);
    }
  }

  clearExceptionByExceptionId(exceptionId) {
    if (!exceptionId) return 0;
    try {
      return this.clearExceptionByExceptionIdStatement.run(exceptionId).changes;
    } catch (error) {
      throw new DataAccessError("Could not clear scan exception.", error);
    }
  }

  getDailyStats(days = 7) {
    const safeDays = Math.max(1, Math.min(90, Number(days) || 7));
    const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
    const fullDayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (safeDays - 1));

    try {
      const rows = this.database
        .prepare(
          `SELECT scanned_at, crawl_status, http_status, text_detection_result, link_detection_result, defacement_detection_result, exception_id
           FROM scans
           WHERE scanned_at >= ?
           ORDER BY scanned_at ASC`,
        )
        .all(new Date(start.getTime() - 24 * 60 * 60 * 1000).toISOString());

      const byDate = new Map();
      for (let i = safeDays - 1; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const dateNum = d.getDate();
        const monthShort = d.toLocaleDateString("id-ID", { month: "short" });
        byDate.set(key, {
          date: key,
          label: dayNames[d.getDay()],
          fullDay: fullDayNames[d.getDay()],
          shortDate: `${dateNum} ${monthShort}`,
          value: 0,
          clean: 0,
          indicated: 0,
          excluded: 0,
          failed: 0,
          isToday: i === 0,
        });
      }

      for (const row of rows) {
        if (!row.scanned_at) continue;
        const d = new Date(row.scanned_at);
        if (Number.isNaN(d.getTime())) continue;
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const bucket = byDate.get(key);
        if (!bucket) continue;
        bucket.value += 1;

        const isFailed = row.crawl_status === "failed" || (typeof row.http_status === "number" && row.http_status >= 400);
        if (isFailed) {
          bucket.failed += 1;
          continue;
        }
        let hasInd = false;
        try {
          if (row.text_detection_result && JSON.parse(row.text_detection_result)?.data?.detected) hasInd = true;
          if (!hasInd && row.link_detection_result && JSON.parse(row.link_detection_result)?.data?.detected) hasInd = true;
          if (!hasInd && row.defacement_detection_result && JSON.parse(row.defacement_detection_result)?.data?.detected) hasInd = true;
        } catch {}

        if (hasInd && row.exception_id) {
          bucket.excluded += 1;
        } else if (hasInd) {
          bucket.indicated += 1;
        } else {
          bucket.clean += 1;
        }
      }

      return Array.from(byDate.values());
    } catch (error) {
      throw new DataAccessError("Could not compute daily scan stats.", error);
    }
  }
}

module.exports = {
  DataAccessError,
  DataValidationError,
  ScanRepository,
  normalizeScan,
};
