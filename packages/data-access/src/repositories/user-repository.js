const { randomUUID } = require("node:crypto");

const USER_ROLES = new Set(["superadmin", "petugas"]);
const USER_STATUSES = new Set(["active", "inactive"]);
const SCRYPT_HASH_REGEX =
  /^scrypt\$(?:N=\d+,r=\d+,p=\d+\$)?[a-f0-9]{32,128}\$[a-f0-9]{128}$/i;

class UserDataValidationError extends TypeError {
  constructor(message) {
    super(message);
    this.name = "UserDataValidationError";
  }
}

class UserDataAccessError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = "UserDataAccessError";
  }
}

function mapUserRow(row, includeSecret = false) {
  if (!row) return null;
  const user = {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    status: row.status,
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeSecret) {
    user.passwordHash = row.password_hash;
  }
  return user;
}

class UserRepository {
  constructor(database) {
    this.database = database;
    this.findAllStatement = database.prepare(
      "SELECT * FROM users ORDER BY CASE WHEN role = 'superadmin' THEN 0 ELSE 1 END, created_at ASC",
    );
    this.findByIdStatement = database.prepare("SELECT * FROM users WHERE id = ?");
    this.findByUsernameStatement = database.prepare(
      "SELECT * FROM users WHERE lower(username) = lower(?)",
    );
    this.findByEmailStatement = database.prepare(
      "SELECT * FROM users WHERE lower(email) = lower(?)",
    );
    this.countByRoleStatement = database.prepare(
      "SELECT COUNT(*) as count FROM users WHERE role = ?",
    );
    this.insertStatement = database.prepare(`
      INSERT INTO users (
        id, username, full_name, email, role, password_hash, status, last_login_at, created_at, updated_at
      ) VALUES (
        @id, @username, @fullName, @email, @role, @passwordHash, @status, @lastLoginAt, @createdAt, @updatedAt
      )
    `);
    this.updateStatement = database.prepare(`
      UPDATE users SET
        full_name = @fullName,
        email = @email,
        role = @role,
        status = @status,
        updated_at = @updatedAt
      WHERE id = @id
    `);
    this.updatePasswordStatement = database.prepare(`
      UPDATE users SET password_hash = @passwordHash, updated_at = @updatedAt WHERE id = @id
    `);
    this.updateLastLoginStatement = database.prepare(`
      UPDATE users SET last_login_at = @lastLoginAt, updated_at = @updatedAt WHERE id = @id
    `);
    this.deleteStatement = database.prepare("DELETE FROM users WHERE id = ?");
  }

  findAll() {
    try {
      return this.findAllStatement.all().map((row) => mapUserRow(row, false));
    } catch (error) {
      throw new UserDataAccessError("Gagal membaca daftar akun pengguna.", error);
    }
  }

  findById(id, { includeSecret = false } = {}) {
    if (typeof id !== "string" || !id.trim()) return null;
    try {
      return mapUserRow(this.findByIdStatement.get(id.trim()), includeSecret);
    } catch (error) {
      throw new UserDataAccessError("Gagal membaca data pengguna.", error);
    }
  }

  findByUsername(username, { includeSecret = false } = {}) {
    if (typeof username !== "string" || !username.trim()) return null;
    try {
      return mapUserRow(this.findByUsernameStatement.get(username.trim()), includeSecret);
    } catch (error) {
      throw new UserDataAccessError("Gagal mencari pengguna berdasarkan username.", error);
    }
  }

  findByEmail(email, { includeSecret = false } = {}) {
    if (typeof email !== "string" || !email.trim()) return null;
    try {
      return mapUserRow(this.findByEmailStatement.get(email.trim()), includeSecret);
    } catch (error) {
      throw new UserDataAccessError("Gagal mencari pengguna berdasarkan email.", error);
    }
  }

  countByRole(role) {
    try {
      const row = this.countByRoleStatement.get(role);
      return row ? row.count : 0;
    } catch (error) {
      throw new UserDataAccessError("Gagal menghitung pengguna berdasarkan peran.", error);
    }
  }

  create(input) {
    if (!input || typeof input !== "object") {
      throw new UserDataValidationError("Data pengguna harus berupa objek.");
    }
    const username = typeof input.username === "string" ? input.username.trim().toLowerCase() : "";
    if (!username || username.length > 64 || !/^[a-z0-9._-]+$/.test(username)) {
      throw new UserDataValidationError(
        "Username hanya boleh berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung (maks 64 karakter).",
      );
    }
    const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
    if (!fullName || fullName.length > 128) {
      throw new UserDataValidationError("Nama lengkap wajib diisi (maks 128 karakter).");
    }
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new UserDataValidationError("Format alamat email tidak valid.");
    }
    const role = USER_ROLES.has(input.role) ? input.role : "petugas";
    const status = USER_STATUSES.has(input.status) ? input.status : "active";
    if (typeof input.passwordHash !== "string" || !SCRYPT_HASH_REGEX.test(input.passwordHash)) {
      throw new UserDataValidationError("Hash kata sandi tidak valid.");
    }

    const now = new Date().toISOString();
    const record = {
      id: typeof input.id === "string" && input.id.trim() ? input.id.trim() : randomUUID(),
      username,
      fullName,
      email,
      role,
      passwordHash: input.passwordHash,
      status,
      lastLoginAt: input.lastLoginAt || null,
      createdAt: input.createdAt || now,
      updatedAt: input.updatedAt || now,
    };

    try {
      this.insertStatement.run(record);
      return this.findById(record.id, { includeSecret: false });
    } catch (error) {
      if (String(error.message || "").includes("UNIQUE constraint failed")) {
        throw new UserDataValidationError(`Username "${username}" sudah digunakan.`);
      }
      throw new UserDataAccessError("Gagal membuat akun pengguna.", error);
    }
  }

  update(id, updates = {}) {
    const existing = this.findById(id, { includeSecret: true });
    if (!existing) return null;

    const fullName =
      updates.fullName !== undefined ? String(updates.fullName).trim() : existing.fullName;
    if (!fullName || fullName.length > 128) {
      throw new UserDataValidationError("Nama lengkap wajib diisi (maks 128 karakter).");
    }
    const email =
      updates.email !== undefined ? String(updates.email).trim().toLowerCase() : existing.email;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new UserDataValidationError("Format alamat email tidak valid.");
    }
    const role = updates.role !== undefined ? updates.role : existing.role;
    if (!USER_ROLES.has(role)) {
      throw new UserDataValidationError("Peran pengguna tidak valid.");
    }
    const status = updates.status !== undefined ? updates.status : existing.status;
    if (!USER_STATUSES.has(status)) {
      throw new UserDataValidationError("Status pengguna tidak valid.");
    }

    try {
      this.updateStatement.run({
        id: existing.id,
        fullName,
        email,
        role,
        status,
        updatedAt: new Date().toISOString(),
      });
      return this.findById(existing.id, { includeSecret: false });
    } catch (error) {
      throw new UserDataAccessError("Gagal memperbarui data pengguna.", error);
    }
  }

  updatePassword(id, passwordHash) {
    if (typeof passwordHash !== "string" || !SCRYPT_HASH_REGEX.test(passwordHash)) {
      throw new UserDataValidationError("Hash kata sandi tidak valid.");
    }
    try {
      const result = this.updatePasswordStatement.run({
        id,
        passwordHash,
        updatedAt: new Date().toISOString(),
      });
      return result.changes > 0;
    } catch (error) {
      throw new UserDataAccessError("Gagal memperbarui kata sandi pengguna.", error);
    }
  }

  recordLogin(id, atIso = new Date().toISOString()) {
    try {
      this.updateLastLoginStatement.run({
        id,
        lastLoginAt: atIso,
        updatedAt: atIso,
      });
    } catch (error) {
      throw new UserDataAccessError("Gagal mencatat waktu login pengguna.", error);
    }
  }

  deleteById(id) {
    try {
      return this.deleteStatement.run(id).changes > 0;
    } catch (error) {
      throw new UserDataAccessError("Gagal menghapus akun pengguna.", error);
    }
  }
}

module.exports = {
  UserRepository,
  UserDataValidationError,
  UserDataAccessError,
  USER_ROLES,
  USER_STATUSES,
};
