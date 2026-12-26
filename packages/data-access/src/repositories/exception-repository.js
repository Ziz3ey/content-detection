const { randomUUID } = require("node:crypto");

const MATCH_TYPES = new Set(["exact", "prefix"]);
const EXCEPTION_STATUSES = new Set(["active", "inactive"]);

class ExceptionDataValidationError extends TypeError {
  constructor(message) {
    super(message);
    this.name = "ExceptionDataValidationError";
  }
}

class ExceptionDataAccessError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = "ExceptionDataAccessError";
  }
}

function normalizeExceptionUrl(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new ExceptionDataValidationError("URL pengecualian wajib diisi.");
  }
  const trimmed = value.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ExceptionDataValidationError("Format URL pengecualian tidak valid.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ExceptionDataValidationError("URL hanya boleh menggunakan protokol HTTP atau HTTPS.");
  }
  parsed.hash = "";
  return parsed.href;
}

function normalizeCategories(value) {
  if (!value) return ["all"];
  if (Array.isArray(value)) {
    const cleaned = value.map((v) => String(v).trim().toLowerCase()).filter(Boolean);
    return cleaned.length > 0 ? Array.from(new Set(cleaned)) : ["all"];
  }
  if (typeof value === "string") {
    const parts = value
      .split(",")
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean);
    return parts.length > 0 ? Array.from(new Set(parts)) : ["all"];
  }
  return ["all"];
}

function mapExceptionRow(row) {
  if (!row) return null;
  let categories = ["all"];
  try {
    const parsed = JSON.parse(row.categories || '["all"]');
    if (Array.isArray(parsed) && parsed.length > 0) categories = parsed;
  } catch {
    categories = ["all"];
  }
  return {
    id: row.id,
    url: row.url,
    matchType: row.match_type || "exact",
    title: row.title,
    reason: row.reason,
    uploaderUnit: row.uploader_unit || "Diskominfotik",
    uploaderName: row.uploader_name || null,
    categories,
    status: row.status || "active",
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function urlForComparison(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = "";
    const pathname = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, "") : parsed.pathname;
    return `${parsed.origin.toLowerCase()}${pathname}${parsed.search}`;
  } catch {
    return String(rawUrl || "").trim().toLowerCase().replace(/\/+$/, "");
  }
}

class ExceptionRepository {
  constructor(database) {
    this.database = database;
    this.findAllStatement = database.prepare(
      "SELECT * FROM content_exceptions ORDER BY updated_at DESC, created_at DESC",
    );
    this.findActiveStatement = database.prepare(
      "SELECT * FROM content_exceptions WHERE status = 'active' ORDER BY CASE WHEN match_type = 'exact' THEN 0 ELSE 1 END, length(url) DESC",
    );
    this.findByIdStatement = database.prepare(
      "SELECT * FROM content_exceptions WHERE id = ?",
    );
    this.insertStatement = database.prepare(`
      INSERT INTO content_exceptions (
        id, url, match_type, title, reason, uploader_unit, uploader_name,
        categories, status, created_by, created_at, updated_at
      ) VALUES (
        @id, @url, @matchType, @title, @reason, @uploaderUnit, @uploaderName,
        @categories, @status, @createdBy, @createdAt, @updatedAt
      )
    `);
    this.updateStatement = database.prepare(`
      UPDATE content_exceptions SET
        url = @url,
        match_type = @matchType,
        title = @title,
        reason = @reason,
        uploader_unit = @uploaderUnit,
        uploader_name = @uploaderName,
        categories = @categories,
        status = @status,
        updated_at = @updatedAt
      WHERE id = @id
    `);
    this.deleteStatement = database.prepare(
      "DELETE FROM content_exceptions WHERE id = ?",
    );
  }

  findAll() {
    try {
      return this.findAllStatement.all().map(mapExceptionRow);
    } catch (error) {
      throw new ExceptionDataAccessError("Gagal membaca daftar pengecualian konten.", error);
    }
  }

  findActive() {
    try {
      return this.findActiveStatement.all().map(mapExceptionRow);
    } catch (error) {
      throw new ExceptionDataAccessError("Gagal membaca pengecualian konten aktif.", error);
    }
  }

  findById(id) {
    if (typeof id !== "string" || !id.trim()) return null;
    try {
      return mapExceptionRow(this.findByIdStatement.get(id.trim()));
    } catch (error) {
      throw new ExceptionDataAccessError("Gagal membaca data pengecualian.", error);
    }
  }

  findMatchForUrl(targetUrl) {
    if (!targetUrl || typeof targetUrl !== "string") return null;
    const normalizedTarget = urlForComparison(targetUrl);
    const active = this.findActive();
    for (const rule of active) {
      const normalizedRule = urlForComparison(rule.url);
      if (rule.matchType === "exact" && normalizedTarget === normalizedRule) {
        return rule;
      }
      if (rule.matchType === "prefix" && normalizedTarget.startsWith(normalizedRule)) {
        return rule;
      }
    }
    return null;
  }

  create(input) {
    if (!input || typeof input !== "object") {
      throw new ExceptionDataValidationError("Data pengecualian harus berupa objek.");
    }
    const url = normalizeExceptionUrl(input.url);
    const matchType = MATCH_TYPES.has(input.matchType) ? input.matchType : "exact";
    const title = typeof input.title === "string" ? input.title.trim() : "";
    if (!title || title.length > 255) {
      throw new ExceptionDataValidationError("Judul konten resmi wajib diisi (maks 255 karakter).");
    }
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (!reason || reason.length > 1000) {
      throw new ExceptionDataValidationError("Alasan/keterangan pengecualian wajib diisi.");
    }
    const uploaderUnit =
      typeof input.uploaderUnit === "string" && input.uploaderUnit.trim()
        ? input.uploaderUnit.trim().slice(0, 128)
        : "Diskominfotik";
    const uploaderName =
      typeof input.uploaderName === "string" && input.uploaderName.trim()
        ? input.uploaderName.trim().slice(0, 128)
        : null;
    const categories = normalizeCategories(input.categories);
    const status = EXCEPTION_STATUSES.has(input.status) ? input.status : "active";
    const createdBy =
      typeof input.createdBy === "string" && input.createdBy.trim()
        ? input.createdBy.trim().slice(0, 128)
        : null;
    const now = new Date().toISOString();
    const record = {
      id: typeof input.id === "string" && input.id.trim() ? input.id.trim() : randomUUID(),
      url,
      matchType,
      title,
      reason,
      uploaderUnit,
      uploaderName,
      categories: JSON.stringify(categories),
      status,
      createdBy,
      createdAt: input.createdAt || now,
      updatedAt: input.updatedAt || now,
    };
    try {
      this.insertStatement.run(record);
      return this.findById(record.id);
    } catch (error) {
      throw new ExceptionDataAccessError("Gagal menyimpan pengecualian konten.", error);
    }
  }

  update(id, updates = {}) {
    const existing = this.findById(id);
    if (!existing) return null;
    const url = updates.url !== undefined ? normalizeExceptionUrl(updates.url) : existing.url;
    const matchType =
      updates.matchType !== undefined
        ? MATCH_TYPES.has(updates.matchType)
          ? updates.matchType
          : existing.matchType
        : existing.matchType;
    const title = updates.title !== undefined ? String(updates.title).trim() : existing.title;
    if (!title || title.length > 255) {
      throw new ExceptionDataValidationError("Judul konten resmi wajib diisi.");
    }
    const reason = updates.reason !== undefined ? String(updates.reason).trim() : existing.reason;
    if (!reason || reason.length > 1000) {
      throw new ExceptionDataValidationError("Alasan/keterangan pengecualian wajib diisi.");
    }
    const uploaderUnit =
      updates.uploaderUnit !== undefined
        ? String(updates.uploaderUnit).trim() || "Diskominfotik"
        : existing.uploaderUnit;
    const uploaderName =
      updates.uploaderName !== undefined
        ? String(updates.uploaderName || "").trim() || null
        : existing.uploaderName;
    const categories =
      updates.categories !== undefined ? normalizeCategories(updates.categories) : existing.categories;
    const status =
      updates.status !== undefined
        ? EXCEPTION_STATUSES.has(updates.status)
          ? updates.status
          : existing.status
        : existing.status;

    try {
      this.updateStatement.run({
        id: existing.id,
        url,
        matchType,
        title,
        reason,
        uploaderUnit,
        uploaderName,
        categories: JSON.stringify(categories),
        status,
        updatedAt: new Date().toISOString(),
      });
      return this.findById(existing.id);
    } catch (error) {
      throw new ExceptionDataAccessError("Gagal memperbarui pengecualian konten.", error);
    }
  }

  deleteById(id) {
    try {
      return this.deleteStatement.run(id).changes > 0;
    } catch (error) {
      throw new ExceptionDataAccessError("Gagal menghapus pengecualian konten.", error);
    }
  }
}

module.exports = {
  ExceptionRepository,
  ExceptionDataValidationError,
  ExceptionDataAccessError,
  MATCH_TYPES,
  EXCEPTION_STATUSES,
  urlForComparison,
};
