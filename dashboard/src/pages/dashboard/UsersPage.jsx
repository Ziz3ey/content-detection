import React, { useEffect, useState } from "react";
import {
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  adminResetUserPassword,
  createUser,
  deleteUser,
  fetchUsers,
  updateUser,
} from "../../api.js";
import { formatTime } from "../../formatters.js";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Table,
  TableCell,
  TableEmpty,
  TableRow,
  TableSkeleton,
} from "../../components/index.js";
import "./admin-pages.css";

function generateStrongPassword() {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*?";
  const all = upper + lower + digits + symbols;
  let pwd =
    upper[Math.floor(Math.random() * upper.length)] +
    lower[Math.floor(Math.random() * lower.length)] +
    digits[Math.floor(Math.random() * digits.length)] +
    symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 0; i < 8; i++) {
    pwd += all[Math.floor(Math.random() * all.length)];
  }
  return pwd;
}

export function UsersPage({ currentUsername = "", currentRole = "superadmin" }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    username: "",
    fullName: "",
    email: "",
    role: "petugas",
    status: "active",
    password: "",
  });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetNotifyEmail, setResetNotifyEmail] = useState(true);
  const [resetError, setResetError] = useState("");
  const [resetting, setResetting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const isSuperadmin = currentRole === "superadmin";

  const loadUsers = async () => {
    if (!isSuperadmin) return;
    setLoading(true);
    setError("");
    try {
      const list = await fetchUsers();
      setUsers(list);
    } catch (err) {
      setError(err.message || "Gagal memuat daftar pengguna.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [isSuperadmin]);

  if (!isSuperadmin) {
    return (
      <div className="adm-page">
        <PageHeader
          title="Manajemen Akun & Petugas"
          description="Halaman ini hanya dapat diakses oleh akun Superadmin."
        />
        <Alert tone="warning" title="Akses Dibatasi">
          Anda masuk sebagai <strong>Petugas</strong>. Untuk membuat akun baru, menonaktifkan akun, atau mereset kata sandi yang lupa, silakan hubungi <strong>Superadmin Diskominfotik</strong>.
        </Alert>
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setForm({
      username: "",
      fullName: "",
      email: "",
      role: "petugas",
      status: "active",
      password: generateStrongPassword(),
    });
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      username: u.username,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      status: u.status,
      password: "",
    });
    setFormError("");
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      if (editing) {
        await updateUser(editing.id, {
          fullName: form.fullName,
          email: form.email,
          role: form.role,
          status: form.status,
        });
        setFeedback({
          tone: "success",
          message: `Data akun "${editing.username}" berhasil diperbarui.`,
        });
      } else {
        await createUser(form);
        setFeedback({
          tone: "success",
          message: `Akun "${form.username}" berhasil dibuat dengan peran ${form.role === "superadmin" ? "Superadmin" : "Petugas"}.`,
        });
      }
      setFormOpen(false);
      await loadUsers();
    } catch (err) {
      setFormError(err.message || "Gagal menyimpan data akun.");
    } finally {
      setSaving(false);
    }
  };

  const openResetModal = (u) => {
    setResetTarget(u);
    setResetPassword(generateStrongPassword());
    setResetNotifyEmail(true);
    setResetError("");
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    setResetError("");
    try {
      const res = await adminResetUserPassword(resetTarget.id, {
        newPassword: resetPassword,
        notifyEmail: resetNotifyEmail,
      });
      setFeedback({
        tone: "success",
        message:
          res?.data?.message ||
          res?.message ||
          `Kata sandi akun "${resetTarget.username}" berhasil direset.`,
      });
      setResetTarget(null);
      await loadUsers();
    } catch (err) {
      setResetError(err.message || "Gagal mereset kata sandi.");
    } finally {
      setResetting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteUser(deleteTarget.id);
      setFeedback({
        tone: "info",
        message: `Akun "${deleteTarget.username}" berhasil dihapus.`,
      });
      setDeleteTarget(null);
      await loadUsers();
    } catch (err) {
      setError(err.message || "Gagal menghapus akun.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="adm-page">
      <PageHeader
        title="Manajemen Akun & Petugas"
        description="Panel khusus Superadmin untuk mengelola akun petugas, peran akses, status aktif, serta reset kata sandi jika petugas lupa sandi."
        action={
          <div className="adm-actions">
            <Button variant="secondary" icon={RefreshCw} onClick={loadUsers} loading={loading}>
              Muat ulang
            </Button>
            <Button variant="primary" icon={Plus} onClick={openCreate}>
              Tambah Akun
            </Button>
          </div>
        }
      />

      {feedback && (
        <Alert tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.message}
        </Alert>
      )}
      {error && <Alert tone="danger">{error}</Alert>}

      <Alert tone="info" title="Akuntabilitas Petugas (Akun Terpisah)">
        Setiap petugas memiliki akun dan email terdaftar sendiri. Ketika petugas melakukan pemindaian (crawling), sistem mencatat <strong>akun yang login</strong> dan <strong>email penerima laporan</strong> secara terpisah di Log Aktivitas untuk mencegah penyalahgunaan akun.
      </Alert>

      <Card padding="none">
        <CardHeader
          title="Daftar Akun Terdaftar"
          description={`${users.length} akun terdaftar (${users.filter((u) => u.role === "superadmin").length} Superadmin, ${users.filter((u) => u.role === "petugas").length} Petugas)`}
        />
        <Table caption="Daftar akun pengguna sistem">
          <thead>
            <tr>
              <th>Pengguna</th>
              <th>Email Terdaftar</th>
              <th>Peran</th>
              <th>Status</th>
              <th>Login Terakhir</th>
              <th style={{ textAlign: "right" }}>Aksi</th>
            </tr>
          </thead>
          {loading ? (
            <TableSkeleton rows={3} cols={6} />
          ) : (
            <tbody>
              {users.length === 0 ? (
                <TableEmpty
                  colSpan={6}
                  title="Belum ada akun terdaftar"
                  description="Tambahkan akun petugas baru untuk memisahkan log aktivitas masing-masing petugas."
                />
              ) : (
                users.map((u) => {
                  const isSelf = u.username.toLowerCase() === String(currentUsername).toLowerCase();
                  return (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="adm-cell-main">
                          <span className="adm-cell-title">
                            {u.fullName}{" "}
                            {isSelf && <Badge tone="info">Anda</Badge>}
                          </span>
                          <code className="adm-cell-sub">@{u.username}</code>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="adm-cell-sub">{u.email}</span>
                      </TableCell>
                      <TableCell>
                        <Badge tone={u.role === "superadmin" ? "danger" : "info"}>
                          {u.role === "superadmin" ? "Superadmin" : "Petugas"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={u.status === "active" ? "active" : "inactive"}>
                          {u.status === "active" ? "Aktif" : "Nonaktif"}
                        </StatusBadge>
                      </TableCell>
                      <TableCell>
                        <span className="adm-cell-sub">
                          {u.lastLoginAt ? formatTime(u.lastLoginAt) : "Belum pernah login"}
                        </span>
                      </TableCell>
                      <TableCell style={{ textAlign: "right" }}>
                        <div className="adm-row-actions">
                          <Button variant="secondary" size="sm" icon={KeyRound} onClick={() => openResetModal(u)}>
                            Reset Sandi
                          </Button>
                          <Button variant="ghost" size="sm" icon={Pencil} onClick={() => openEdit(u)}>
                            Ubah
                          </Button>
                          {!isSelf && (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Trash2}
                              onClick={() => setDeleteTarget(u)}
                            >
                              Hapus
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </tbody>
          )}
        </Table>
      </Card>

      {/* Modal Tambah / Ubah Akun */}
      <Modal
        open={formOpen}
        onClose={() => !saving && setFormOpen(false)}
        title={editing ? `Ubah Akun @${editing.username}` : "Tambah Akun Petugas / Superadmin"}
      >
        <form className="adm-form" onSubmit={handleSave}>
          {formError && <Alert tone="danger">{formError}</Alert>}
          {!editing && (
            <Field label="Username" htmlFor="usr-username" required>
              <Input
                id="usr-username"
                value={form.username}
                onChange={(e) => setForm((p) => ({ ...p, username: e.target.value.toLowerCase() }))}
                placeholder="Contoh: petugas_a"
                required
              />
            </Field>
          )}
          <Field label="Nama Lengkap" htmlFor="usr-fullname" required>
            <Input
              id="usr-fullname"
              value={form.fullName}
              onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
              placeholder="Nama lengkap petugas"
              required
            />
          </Field>
          <Field label="Email Resmi Petugas" htmlFor="usr-email" required>
            <Input
              id="usr-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="petugas@sumbawakab.go.id"
              required
            />
          </Field>
          <div className="adm-form-grid">
            <Field label="Peran Akses" htmlFor="usr-role">
              <Select
                id="usr-role"
                value={form.role}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
              >
                <option value="petugas">Petugas</option>
                <option value="superadmin">Superadmin</option>
              </Select>
            </Field>
            <Field label="Status Akun" htmlFor="usr-status">
              <Select
                id="usr-status"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </Select>
            </Field>
          </div>
          {!editing && (
            <Field
              label="Kata Sandi Awal"
              htmlFor="usr-password"
              description="Minimal 12 karakter kombinasi huruf besar, kecil, angka, dan simbol."
              required
            >
              <div className="adm-input-with-btn">
                <Input
                  id="usr-password"
                  type="text"
                  value={form.password}
                  onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                  required
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setForm((p) => ({ ...p, password: generateStrongPassword() }))}
                >
                  Acak
                </Button>
              </div>
            </Field>
          )}
          <div className="adm-form-actions">
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={saving} icon={UserCheck}>
              Simpan Akun
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Reset Sandi oleh Superadmin */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => !resetting && setResetTarget(null)}
        title={`Reset Kata Sandi — @${resetTarget?.username || ""}`}
      >
        <form className="adm-form" onSubmit={handleResetPassword}>
          {resetError && <Alert tone="danger">{resetError}</Alert>}
          <p className="adm-cell-sub">
            Fitur ini digunakan apabila petugas <strong>{resetTarget?.fullName}</strong> ({resetTarget?.email}) lupa kata sandi. Seluruh sesi login aktif milik akun ini akan langsung dikeluarkan setelah reset.
          </p>
          <Field
            label="Kata Sandi Baru"
            htmlFor="rst-password"
            description="Salin kata sandi baru ini dan serahkan secara aman kepada petugas terkait."
            required
          >
            <div className="adm-input-with-btn">
              <Input
                id="rst-password"
                type="text"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                required
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setResetPassword(generateStrongPassword())}
              >
                Buat Baru
              </Button>
            </div>
          </Field>
          <label className="adm-checkbox-row">
            <input
              type="checkbox"
              checked={resetNotifyEmail}
              onChange={(e) => setResetNotifyEmail(e.target.checked)}
            />
            Kirim email pemberitahuan perubahan sandi ke {resetTarget?.email}
          </label>
          <div className="adm-form-actions">
            <Button type="button" variant="secondary" disabled={resetting} onClick={() => setResetTarget(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={resetting} icon={ShieldAlert}>
              Reset Kata Sandi
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Akun Pengguna?"
        description={`Akun "${deleteTarget?.username}" (${deleteTarget?.fullName}) akan dihapus permanen. Log aktivitas sebelumnya tetap tersimpan untuk keperluan audit.`}
        confirmLabel="Hapus Akun"
        tone="danger"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default UsersPage;
