import React, { useEffect, useState } from "react";
import {
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  createException,
  deleteException,
  fetchExceptions,
  updateException,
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
  Textarea,
} from "../../components/index.js";
import "./admin-pages.css";

const EMPTY_FORM = {
  url: "",
  matchType: "exact",
  title: "",
  reason: "",
  uploaderUnit: "Diskominfotik",
  uploaderName: "",
  status: "active",
  applyToExisting: true,
};

export function ExceptionsPage({ onChanged }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const list = await fetchExceptions();
      setItems(list);
    } catch (err) {
      setError(err.message || "Gagal memuat daftar pengecualian konten resmi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditing(item);
    setForm({
      url: item.url || "",
      matchType: item.matchType || "exact",
      title: item.title || "",
      reason: item.reason || "",
      uploaderUnit: item.uploaderUnit || "Diskominfotik",
      uploaderName: item.uploaderName || "",
      status: item.status || "active",
      applyToExisting: true,
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      if (editing) {
        await updateException(editing.id, form);
        setFeedback({
          tone: "success",
          message: `Pengecualian "${form.title}" berhasil diperbarui.`,
        });
      } else {
        const res = await createException(form);
        const count = res?.data?.appliedCount ?? res?.appliedCount ?? 0;
        setFeedback({
          tone: "success",
          message: `Konten resmi "${form.title}" berhasil ditambahkan ke daftar pengecualian${count > 0 ? ` dan diterapkan ke ${count} hasil pemindaian sebelumnya` : ""}.`,
        });
      }
      setModalOpen(false);
      await loadData();
      if (onChanged) onChanged();
    } catch (err) {
      setFormError(err.message || "Gagal menyimpan data pengecualian.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteException(deleteTarget.id);
      setFeedback({
        tone: "info",
        message: `Pengecualian "${deleteTarget.title}" berhasil dihapus.`,
      });
      setDeleteTarget(null);
      await loadData();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message || "Gagal menghapus data pengecualian.");
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = items.filter((i) => i.status === "active").length;

  return (
    <div className="adm-page">
      <PageHeader
        title="Pengecualian Konten Resmi"
        description="Daftar whitelist konten edukasi/publikasi resmi yang diunggah oleh Diskominfotik agar tidak dianggap peretasan meskipun mengandung kata kunci indikator (judi online, pornografi, dll.)."
        action={
          <div className="adm-actions">
            <Button variant="secondary" icon={RefreshCw} onClick={loadData} loading={loading}>
              Muat ulang
            </Button>
            <Button variant="primary" icon={Plus} onClick={openCreate}>
              Tambah Pengecualian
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

      <Alert tone="info" title="Cara Kerja Pengecualian Konten Resmi Diskominfotik">
        Ketika halaman yang dipindai cocok dengan daftar di bawah, sistem tetap mencatat kata kunci yang terdeteksi untuk transparansi, namun <strong>mengubah statusnya menjadi &quot;Dikecualikan (Konten Resmi Diskominfotik)&quot;</strong> dan menampilkan pemberitahuan resmi beserta unit pengunggah serta alasannya.
      </Alert>

      <Card padding="none">
        <CardHeader
          title="Daftar Pengecualian Aktif & Riwayat"
          description={`${activeCount} aturan aktif dari total ${items.length} pengecualian`}
        />
        <Table caption="Daftar pengecualian konten resmi Diskominfotik">
          <thead>
            <tr>
              <th>Judul &amp; Alasan</th>
              <th>URL / Cakupan</th>
              <th>Unit Pengunggah</th>
              <th>Status</th>
              <th>Diperbarui</th>
              <th style={{ textAlign: "right" }}>Aksi</th>
            </tr>
          </thead>
          {loading ? (
            <TableSkeleton rows={4} cols={6} />
          ) : (
            <tbody>
              {items.length === 0 ? (
                <TableEmpty
                  colSpan={6}
                  title="Belum ada pengecualian konten resmi"
                  description="Tambahkan URL artikel/siaran pers resmi Diskominfotik yang membahas topik judi online, pornografi, atau penipuan agar tidak memicu alarm palsu."
                  action={
                    <Button variant="primary" size="sm" icon={Plus} onClick={openCreate}>
                      Tambah Pengecualian
                    </Button>
                  }
                />
              ) : (
                items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="adm-cell-main">
                        <span className="adm-cell-title">{item.title}</span>
                        <span className="adm-cell-sub">{item.reason}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="adm-cell-main">
                        <code className="adm-code-url" title={item.url}>
                          {item.url}
                        </code>
                        <Badge tone={item.matchType === "prefix" ? "warning" : "info"}>
                          {item.matchType === "prefix" ? "Awalan URL (Prefix)" : "URL Spesifik"}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="adm-cell-main">
                        <span>{item.uploaderUnit || "Diskominfotik"}</span>
                        {item.uploaderName && (
                          <span className="adm-cell-sub">Oleh: {item.uploaderName}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={item.status === "active" ? "active" : "inactive"}>
                        {item.status === "active" ? "Aktif" : "Nonaktif"}
                      </StatusBadge>
                    </TableCell>
                    <TableCell>
                      <span className="adm-cell-sub">{formatTime(item.updatedAt)}</span>
                    </TableCell>
                    <TableCell style={{ textAlign: "right" }}>
                      <div className="adm-row-actions">
                        <Button variant="ghost" size="sm" icon={Pencil} onClick={() => openEdit(item)}>
                          Ubah
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          onClick={() => setDeleteTarget(item)}
                        >
                          Hapus
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </tbody>
          )}
        </Table>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? "Ubah Pengecualian Konten Resmi" : "Tambah Pengecualian Konten Resmi"}
      >
        <form className="adm-form" onSubmit={handleSubmit}>
          {formError && <Alert tone="danger">{formError}</Alert>}
          <Field label="URL Halaman / Direktori" htmlFor="exc-page-url" required>
            <Input
              id="exc-page-url"
              type="url"
              value={form.url}
              onChange={(e) => setForm((p) => ({ ...p, url: e.target.value }))}
              placeholder="https://diskominfotik.sumbawakab.go.id/berita/edukasi-judi-online"
              required
            />
          </Field>
          <Field label="Tipe Pencocokan URL" htmlFor="exc-page-match">
            <Select
              id="exc-page-match"
              value={form.matchType}
              onChange={(e) => setForm((p) => ({ ...p, matchType: e.target.value }))}
            >
              <option value="exact">Hanya URL ini (Exact Match)</option>
              <option value="prefix">Semua halaman di bawah URL ini (Prefix)</option>
            </Select>
          </Field>
          <Field label="Judul Konten Resmi" htmlFor="exc-page-title" required>
            <Input
              id="exc-page-title"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Contoh: Sosialisasi Pencegahan Judi Online & Pornografi"
              required
            />
          </Field>
          <Field label="Alasan / Keterangan Pengecualian" htmlFor="exc-page-reason" required>
            <Textarea
              id="exc-page-reason"
              rows={3}
              value={form.reason}
              onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Konten ini diunggah resmi oleh pihak Diskominfotik sebagai edukasi/berita publik."
              required
            />
          </Field>
          <div className="adm-form-grid">
            <Field label="Unit Pengunggah" htmlFor="exc-page-unit">
              <Input
                id="exc-page-unit"
                value={form.uploaderUnit}
                onChange={(e) => setForm((p) => ({ ...p, uploaderUnit: e.target.value }))}
                placeholder="Diskominfotik / Bidang IKP"
              />
            </Field>
            <Field label="Nama Pengunggah (Opsional)" htmlFor="exc-page-uploader">
              <Input
                id="exc-page-uploader"
                value={form.uploaderName}
                onChange={(e) => setForm((p) => ({ ...p, uploaderName: e.target.value }))}
                placeholder="Nama petugas"
              />
            </Field>
          </div>
          <Field label="Status Aturan" htmlFor="exc-page-status">
            <Select
              id="exc-page-status"
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
            >
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
            </Select>
          </Field>
          <div className="adm-form-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={saving} icon={ShieldCheck}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Pengecualian Konten Resmi?"
        description={`Aturan "${deleteTarget?.title || ""}" akan dihapus dan hasil pemindaian terkait akan kembali berstatus indikasi normal.`}
        confirmLabel="Hapus"
        tone="danger"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default ExceptionsPage;
