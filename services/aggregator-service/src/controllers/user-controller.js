const { HttpError } = require("../utils/http-error");
const { readJsonBody } = require("../utils/read-json-body");
const { sendJson } = require("../utils/send-json");
const { recordAudit } = require("../utils/audit-helper");
const {
  hashPassword,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
} = require("../services/auth-service");
const { validatePasswordPolicy } = require("../utils/password-policy");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requireSuperadmin(session) {
  if (!session || session.role !== "superadmin") {
    throw new HttpError(
      403,
      "FORBIDDEN",
      "Akses khusus Superadmin. Anda tidak memiliki izin untuk mengelola akun pengguna.",
    );
  }
}

async function listUsersController(_request, response, users, session) {
  requireSuperadmin(session);
  const list = users.findAll();
  sendJson(response, 200, { success: true, data: { users: list } });
}

async function createUserController(request, response, users, session, activityLogs) {
  requireSuperadmin(session);
  const body = await readJsonBody(request, 16384);
  const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
  const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = body?.role === "superadmin" ? "superadmin" : "petugas";
  const status = body?.status === "inactive" ? "inactive" : "active";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!username || !/^[a-z0-9._-]+$/.test(username)) {
    throw new HttpError(400, "INVALID_INPUT", "Username wajib diisi (huruf kecil, angka, titik, garis bawah, atau tanda hubung).");
  }
  if (!fullName) {
    throw new HttpError(400, "INVALID_INPUT", "Nama lengkap wajib diisi.");
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    throw new HttpError(400, "INVALID_INPUT", "Format alamat email tidak valid.");
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new HttpError(400, "INVALID_PASSWORD", `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  }
  const policy = validatePasswordPolicy(password, { username, email });
  if (!policy.valid) {
    throw new HttpError(400, policy.code || "WEAK_PASSWORD", policy.message);
  }

  let created;
  try {
    created = users.create({
      username,
      fullName,
      email,
      role,
      status,
      passwordHash: hashPassword(password),
    });
  } catch (error) {
    throw new HttpError(400, "INVALID_INPUT", error.message || "Gagal membuat akun pengguna.");
  }

  recordAudit(activityLogs, {
    request,
    session,
    action: "USER_CREATED",
    targetType: "user",
    targetId: created.id,
    description: `Superadmin "${session.username}" menambahkan akun ${role} baru: ${created.username} (${created.email}).`,
    metadata: { username: created.username, role: created.role, email: created.email },
  });

  sendJson(response, 201, { success: true, data: { user: created } });
}

async function updateUserController(request, response, users, auth, session, activityLogs, id) {
  requireSuperadmin(session);
  const decodedId = decodeURIComponent(id);
  const existing = users.findById(decodedId);
  if (!existing) {
    throw new HttpError(404, "NOT_FOUND", "Akun pengguna tidak ditemukan.");
  }

  const body = await readJsonBody(request, 16384);
  const nextRole = body?.role !== undefined ? (body.role === "superadmin" ? "superadmin" : "petugas") : existing.role;
  const nextStatus = body?.status !== undefined ? (body.status === "inactive" ? "inactive" : "active") : existing.status;

  if (existing.role === "superadmin" && (nextRole !== "superadmin" || nextStatus !== "active")) {
    const activeSuperadmins = users.findAll().filter((u) => u.role === "superadmin" && u.status === "active");
    if (activeSuperadmins.length <= 1) {
      throw new HttpError(400, "LAST_SUPERADMIN", "Minimal harus ada satu akun Superadmin yang aktif.");
    }
  }

  let updated;
  try {
    updated = users.update(decodedId, {
      fullName: body?.fullName,
      email: body?.email,
      role: nextRole,
      status: nextStatus,
    });
  } catch (error) {
    throw new HttpError(400, "INVALID_INPUT", error.message || "Gagal memperbarui akun pengguna.");
  }

  if (nextStatus === "inactive" && typeof auth?.revokeSessionsForUsername === "function") {
    auth.revokeSessionsForUsername(updated.username);
  }

  recordAudit(activityLogs, {
    request,
    session,
    action: "USER_UPDATED",
    targetType: "user",
    targetId: updated.id,
    description: `Superadmin "${session.username}" memperbarui akun "${updated.username}" (peran: ${updated.role}, status: ${updated.status}).`,
    metadata: { username: updated.username, role: updated.role, status: updated.status, email: updated.email },
  });

  sendJson(response, 200, { success: true, data: { user: updated } });
}

async function adminResetPasswordController(request, response, users, auth, notificationService, session, activityLogs, id) {
  requireSuperadmin(session);
  const decodedId = decodeURIComponent(id);
  const existing = users.findById(decodedId);
  if (!existing) {
    throw new HttpError(404, "NOT_FOUND", "Akun pengguna tidak ditemukan.");
  }

  const body = await readJsonBody(request, 8192);
  const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
  if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
    throw new HttpError(400, "INVALID_PASSWORD", `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  }
  const policy = validatePasswordPolicy(newPassword, { username: existing.username, email: existing.email });
  if (!policy.valid) {
    throw new HttpError(400, policy.code || "WEAK_PASSWORD", policy.message);
  }

  const newHash = hashPassword(newPassword);
  users.updatePassword(decodedId, newHash);

  if (typeof auth?.revokeSessionsForUsername === "function") {
    auth.revokeSessionsForUsername(existing.username);
  }
  // Jika mereset akun admin utama, sinkronkan juga ke hash memori auth-service
  if (typeof auth?.syncUserPasswordHash === "function") {
    auth.syncUserPasswordHash(existing.username, newHash);
  }

  recordAudit(activityLogs, {
    request,
    session,
    action: "USER_PASSWORD_RESET",
    targetType: "user",
    targetId: existing.id,
    description: `Superadmin "${session.username}" mereset kata sandi akun "${existing.username}" (${existing.email}).`,
    metadata: { targetUsername: existing.username, targetEmail: existing.email },
  });

  let emailSent = false;
  if (body?.notifyEmail !== false && notificationService && typeof notificationService.sendPasswordChangedEmail === "function") {
    try {
      const mailRes = await notificationService.sendPasswordChangedEmail({
        to: existing.email,
        username: existing.username,
        changedAt: new Date().toISOString(),
      });
      emailSent = Boolean(mailRes?.sent);
    } catch {
      emailSent = false;
    }
  }

  sendJson(response, 200, {
    success: true,
    data: {
      reset: true,
      emailSent,
      message: `Kata sandi akun "${existing.username}" berhasil direset oleh Superadmin. Seluruh sesi lama akun tersebut telah dikeluarkan.`,
    },
  });
}

async function deleteUserController(request, response, users, auth, session, activityLogs, id) {
  requireSuperadmin(session);
  const decodedId = decodeURIComponent(id);
  const existing = users.findById(decodedId);
  if (!existing) {
    throw new HttpError(404, "NOT_FOUND", "Akun pengguna tidak ditemukan.");
  }
  if (existing.username.toLowerCase() === session.username.toLowerCase()) {
    throw new HttpError(400, "CANNOT_DELETE_SELF", "Anda tidak dapat menghapus akun Superadmin yang sedang digunakan.");
  }
  if (existing.role === "superadmin" && users.countByRole("superadmin") <= 1) {
    throw new HttpError(400, "LAST_SUPERADMIN", "Tidak dapat menghapus satu-satunya akun Superadmin.");
  }

  users.deleteById(decodedId);
  if (typeof auth?.revokeSessionsForUsername === "function") {
    auth.revokeSessionsForUsername(existing.username);
  }

  recordAudit(activityLogs, {
    request,
    session,
    action: "USER_DELETED",
    targetType: "user",
    targetId: existing.id,
    description: `Superadmin "${session.username}" menghapus akun "${existing.username}" (${existing.email}).`,
    metadata: { username: existing.username, role: existing.role, email: existing.email },
  });

  sendJson(response, 200, { success: true, data: { deleted: true } });
}

module.exports = {
  listUsersController,
  createUserController,
  updateUserController,
  adminResetPasswordController,
  deleteUserController,
};
