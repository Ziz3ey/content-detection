import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileUp, Globe2, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { validateTargetUrl } from "../../api.js";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  Field,
  Input,
  Menu,
  MenuDivider,
  MenuItem,
  Modal,
  PageHeader,
  Pagination,
  SegmentedControl,
  Select,
  StatusBadge,
  TableEmpty,
  TableSkeleton,
  Textarea,
} from "../../components/index.js";
import { hostLabel } from "./scanHelpers.js";

const ONE_MB = 1024 * 1024;

function getWidthMode(width) {
  if (!width || Number.isNaN(width)) return "desktop";
  if (width < 600) return "mobile";
  if (width < 900) return "tablet";
  return "desktop";
}

function useContainerMode(containerRef, overrideWidth) {
  const [measuredMode, setMeasuredMode] = useState(() =>
    overrideWidth !== undefined ? getWidthMode(overrideWidth) : "desktop",
  );

  useLayoutEffect(() => {
    if (overrideWidth !== undefined) {
      setMeasuredMode(getWidthMode(overrideWidth));
      return;
    }
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      let w = el.getBoundingClientRect?.().width || el.clientWidth || 0;
      if (!w) {
        let curr = el;
        while (curr && !w) {
          const parsed = parseFloat(curr.style?.width);
          if (!Number.isNaN(parsed) && parsed > 0) {
            w = parsed;
            break;
          }
          curr = curr.parentElement;
        }
      }
      if (w > 0) {
        setMeasuredMode(getWidthMode(w));
      }
    };

    measure();
    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = entry.contentRect?.width;
          if (w > 0) setMeasuredMode(getWidthMode(w));
        }
      });
      observer.observe(el);
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [containerRef, overrideWidth]);

  return measuredMode;
}

function SiteFormModal({ open, editingSite, onClose, onSave, busy, error }) {
  const [name, setName] = useState(editingSite?.name || "");
  const [url, setUrl] = useState(editingSite?.url || "");
  const [status, setStatus] = useState(editingSite?.status || "active");
  const [maxDepth, setMaxDepth] = useState(
    editingSite?.maxDepth !== undefined ? String(editingSite.maxDepth) : "1",
  );
  const [maxPages, setMaxPages] = useState(
    editingSite?.maxPages !== undefined ? String(editingSite.maxPages) : "20",
  );
  const [baselineHtml, setBaselineHtml] = useState(editingSite?.baselineHtml || "");
  const [nameError, setNameError] = useState("");
  const [urlError, setUrlError] = useState("");
  const [fileWarning, setFileWarning] = useState("");
  const [fileName, setFileName] = useState("");
  const fileRef = useRef(null);

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    if (file.size > ONE_MB) {
      setFileWarning(
        `Ukuran berkas "${file.name}" melebihi 1 MB dan mungkin ditolak oleh batas permintaan server.`,
      );
    } else {
      setFileWarning("");
    }
    try {
      const text = typeof file.text === "function"
        ? await file.text()
        : await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("Gagal membaca berkas HTML."));
            reader.readAsText(file);
          });
      setBaselineHtml(text);
    } catch (err) {
      setFileWarning(err.message || "Berkas HTML tidak dapat dibaca.");
    }
    event.target.value = "";
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setNameError("");
    setUrlError("");

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Nama instansi wajib diisi.");
      return;
    }

    let normalizedUrl;
    try {
      normalizedUrl = validateTargetUrl(url);
    } catch (err) {
      setUrlError(err.message || "URL situs tidak valid.");
      return;
    }

    await onSave({
      name: trimmedName,
      url: normalizedUrl,
      status,
      maxDepth: Number(maxDepth),
      maxPages: Number(maxPages),
      baselineHtml: baselineHtml.trim() ? baselineHtml.trim() : null,
    });
  }

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={editingSite ? "Ubah situs" : "Tambah situs baru"}
      size="md"
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Batal
          </Button>
          <Button
            type="submit"
            form="site-modal-form"
            variant="primary"
            loading={busy}
          >
            Simpan situs
          </Button>
        </>
      }
    >
      <form id="site-modal-form" className="st-modal-form" onSubmit={handleSubmit} noValidate>
        {error && <Alert tone="danger">{error}</Alert>}

        <Field id="site-name-input" label="Nama instansi" required error={nameError}>
          <Input
            id="site-name-input"
            placeholder="Contoh: Dinas Kominfo Kabupaten Sumbawa"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError("");
            }}
            disabled={busy}
          />
        </Field>

        <Field id="site-url-input" label="URL situs" required error={urlError}>
          <Input
            id="site-url-input"
            type="url"
            placeholder="https://contoh.sumbawakab.go.id/"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (urlError) setUrlError("");
            }}
            disabled={busy}
          />
        </Field>

        <div className="st-modal-grid-2">
          <Field id="site-status-select" label="Status situs">
            <Select
              id="site-status-select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              disabled={busy}
              options={[
                { value: "active", label: "Aktif" },
                { value: "inactive", label: "Nonaktif" },
              ]}
            />
          </Field>

          <Field id="site-depth-select" label="Kedalaman">
            <Select
              id="site-depth-select"
              value={maxDepth}
              onChange={(e) => setMaxDepth(e.target.value)}
              disabled={busy}
              options={[
                { value: "0", label: "0 (Halaman awal)" },
                { value: "1", label: "1 (Tautan langsung)" },
                { value: "2", label: "2 (Dua tingkat)" },
                { value: "3", label: "3 (Tiga tingkat)" },
              ]}
            />
          </Field>
        </div>

        <Field id="site-pages-select" label="Batas halaman">
          <Select
            id="site-pages-select"
            value={maxPages}
            onChange={(e) => setMaxPages(e.target.value)}
            disabled={busy}
            options={[
              { value: "5", label: "5 halaman" },
              { value: "10", label: "10 halaman" },
              { value: "20", label: "20 halaman" },
              { value: "50", label: "50 halaman" },
              { value: "100", label: "100 halaman" },
            ]}
          />
        </Field>

        <div className="st-file-row">
          <input
            ref={fileRef}
            type="file"
            accept=".html,.htm,text/html"
            className="st-file-input-hidden"
            onChange={handleFileChange}
            aria-label="Muat berkas HTML baseline situs"
          />
          <Button
            variant="secondary"
            size="sm"
            icon={FileUp}
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            Muat dari berkas .html
          </Button>
          {fileName && <span className="st-file-meta">{fileName}</span>}
        </div>

        {fileWarning && <Alert tone="warning">{fileWarning}</Alert>}

        <Field id="site-baseline-html" label="Baseline HTML" optional>
          <Textarea
            id="site-baseline-html"
            mono
            rows={4}
            placeholder="Tempel markup HTML acuan halaman..."
            value={baselineHtml}
            onChange={(e) => setBaselineHtml(e.target.value)}
            disabled={busy}
          />
        </Field>
      </form>
    </Modal>
  );
}

export function SitesPage({
  sites = [],
  loading = false,
  error = "",
  onRefresh,
  onCreateSite,
  onUpdateSite,
  onDeleteSite,
  containerWidth,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionInProgressId, setActionInProgressId] = useState("");
  const [siteToDelete, setSiteToDelete] = useState(null);

  const mainCardRef = useRef(null);
  const containerMode = useContainerMode(mainCardRef, containerWidth);

  const activeCount = useMemo(
    () => sites.filter((s) => s?.status === "active").length,
    [sites],
  );
  const inactiveCount = useMemo(
    () => sites.filter((s) => s?.status === "inactive").length,
    [sites],
  );

  const filteredSites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sites.filter((site) => {
      if (!site) return false;
      const matchesSearch =
        !q ||
        (site.name && site.name.toLowerCase().includes(q)) ||
        (site.url && site.url.toLowerCase().includes(q));
      const matchesStatus = statusFilter === "all" || site.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [sites, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSites.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedSites = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredSites.slice(start, start + pageSize);
  }, [filteredSites, currentPage, pageSize]);

  const handleOpenAdd = () => {
    setEditingSite(null);
    setModalError("");
    setModalOpen(true);
  };

  const handleOpenEdit = (site) => {
    setEditingSite(site);
    setModalError("");
    setModalOpen(true);
  };

  const handleSaveSite = async (payload) => {
    setModalBusy(true);
    setModalError("");
    try {
      if (editingSite) {
        await onUpdateSite(editingSite.id, payload);
      } else {
        await onCreateSite(payload);
      }
      setModalOpen(false);
      setEditingSite(null);
    } catch (err) {
      setModalError(err.message || "Gagal menyimpan data situs.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleToggleStatus = async (site) => {
    const nextStatus = site.status === "active" ? "inactive" : "active";
    setActionError("");
    setActionInProgressId(site.id);
    try {
      await onUpdateSite(site.id, { ...site, status: nextStatus });
    } catch (err) {
      setActionError(err.message || "Gagal mengubah status situs.");
    } finally {
      setActionInProgressId("");
    }
  };

  const handleConfirmDelete = async () => {
    if (!siteToDelete) return;
    setActionError("");
    setActionInProgressId(siteToDelete.id);
    try {
      await onDeleteSite(siteToDelete.id);
      setSiteToDelete(null);
    } catch (err) {
      setActionError(err.message || "Gagal menghapus situs.");
    } finally {
      setActionInProgressId("");
    }
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
    setPage(1);
  };

  return (
    <section className="st-page" id="situs" aria-label="Manajemen situs">
      <PageHeader
        title="Manajemen situs"
        description="Kelola daftar situs web Pemerintah Kabupaten Sumbawa beserta parameter perayapan dan baseline."
        action={
          <div className="st-header-actions">
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              loading={loading}
              onClick={onRefresh}
            >
              Perbarui
            </Button>
            <Button variant="primary" size="sm" icon={Plus} onClick={handleOpenAdd}>
              Tambah situs
            </Button>
          </div>
        }
      />

      {actionError && (
        <Alert tone="danger" onClose={() => setActionError("")}>
          {actionError}
        </Alert>
      )}

      {error && (
        <Alert
          tone="danger"
          title="Gagal memuat daftar situs"
          action={
            onRefresh && (
              <Button variant="secondary" size="sm" onClick={onRefresh}>
                Coba lagi
              </Button>
            )
          }
        >
          {error}
        </Alert>
      )}

      <div ref={mainCardRef} className="st-main-card-wrap" data-container-mode={containerMode}>
        <div className="st-main-card">
          <div className="st-toolbar">
            <div className="st-search-box">
              <Input
                type="search"
                icon={Search}
                placeholder="Cari nama instansi atau URL..."
                aria-label="Cari situs"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <SegmentedControl
              size="sm"
              aria-label="Filter status situs"
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              items={[
                {
                  value: "all",
                  label: (
                    <span className="st-seg-label">
                      Semua <span className="st-seg-count">({sites.length})</span>
                    </span>
                  ),
                },
                {
                  value: "active",
                  label: (
                    <span className="st-seg-label">
                      Aktif <span className="st-seg-count">({activeCount})</span>
                    </span>
                  ),
                },
                {
                  value: "inactive",
                  label: (
                    <span className="st-seg-label">
                      Nonaktif <span className="st-seg-count">({inactiveCount})</span>
                    </span>
                  ),
                },
              ]}
            />
          </div>

          <div className="st-table-wrap">
            <table className="st-table" aria-label="Tabel daftar situs pemantauan">
              <thead>
                <tr>
                  <th className="st-col-site">Situs</th>
                  <th className="st-col-params">Parameter</th>
                  <th className="st-col-baseline">Baseline</th>
                  <th className="st-col-status">Status</th>
                  <th className="st-col-actions">Aksi</th>
                </tr>
              </thead>

              {loading && sites.length === 0 ? (
                <TableSkeleton rows={5} cols={5} />
              ) : (
                <tbody>
                  {filteredSites.length === 0 ? (
                    <TableEmpty
                      icon={Globe2}
                      colSpan={5}
                      title={
                        sites.length === 0
                          ? "Belum ada situs terdaftar"
                          : "Tidak ada situs yang cocok dengan filter"
                      }
                      description={
                        sites.length === 0
                          ? "Tambahkan situs instansi untuk mulai dipantau secara berkala."
                          : "Ubah kata kunci pencarian atau filter status."
                      }
                      action={
                        sites.length === 0 ? (
                          <Button variant="primary" size="sm" onClick={handleOpenAdd}>
                            Tambah situs
                          </Button>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={handleResetFilters}>
                            Atur ulang
                          </Button>
                        )
                      }
                    />
                  ) : (
                    paginatedSites.map((site) => {
                      const hasBaseline = Boolean(site.baselineHtml);
                      const isActive = site.status === "active";
                      const host = site.allowedHost || hostLabel(site.url);
                      const paramText = `Kedalaman ${site.maxDepth ?? 1} · Maks. ${site.maxPages ?? 20} halaman`;
                      const isBusy = actionInProgressId === site.id;

                      return (
                        <tr key={site.id} className="st-table-row">
                          <td className="st-col-site">
                            <div className="st-site-cell">
                              <span className="st-site-name" title={site.name}>
                                {site.name}
                              </span>
                              <span className="st-site-host" title={site.url}>
                                {host}
                              </span>
                              {containerMode !== "desktop" && (
                                <span className="st-inline-meta">
                                  {paramText} &bull; Baseline: {hasBaseline ? "Tersedia" : "Belum ada"}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="st-col-params">
                            <span className="st-params-text">{paramText}</span>
                          </td>

                          <td className="st-col-baseline">
                            <Badge tone={hasBaseline ? "success" : "neutral"}>
                              {hasBaseline ? "Tersedia" : "Belum ada"}
                            </Badge>
                          </td>

                          <td className="st-col-status">
                            <StatusBadge status={isActive ? "active" : "inactive"} />
                          </td>

                          <td className="st-col-actions">
                            <div className="st-actions-cell">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => handleOpenEdit(site)}
                              >
                                Ubah
                              </Button>
                              <Menu label={`Menu tindakan untuk ${site.name}`}>
                                <MenuItem
                                  disabled={isBusy}
                                  onSelect={() => handleToggleStatus(site)}
                                >
                                  {isActive ? "Nonaktifkan" : "Aktifkan"}
                                </MenuItem>
                                <MenuDivider />
                                <MenuItem
                                  danger
                                  icon={Trash2}
                                  disabled={isBusy}
                                  onSelect={() => setSiteToDelete(site)}
                                >
                                  Hapus situs
                                </MenuItem>
                              </Menu>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              )}
            </table>
          </div>

          {filteredSites.length > 0 && (
            <Pagination
              page={currentPage}
              pageSize={pageSize}
              total={filteredSites.length}
              pageSizeOptions={[10, 25, 50]}
              onChange={({ page: nextPage, pageSize: nextSize }) => {
                setPage(nextPage);
                setPageSize(nextSize);
              }}
            />
          )}
        </div>
      </div>

      {modalOpen && (
        <SiteFormModal
          open={modalOpen}
          editingSite={editingSite}
          onClose={() => {
            if (!modalBusy) {
              setModalOpen(false);
              setEditingSite(null);
            }
          }}
          onSave={handleSaveSite}
          busy={modalBusy}
          error={modalError}
        />
      )}

      <ConfirmDialog
        open={Boolean(siteToDelete)}
        title="Hapus situs terdaftar?"
        description={
          siteToDelete
            ? `Situs "${siteToDelete.name}" (${siteToDelete.url}) akan dihapus dari daftar pemantauan.`
            : ""
        }
        confirmLabel="Hapus"
        cancelLabel="Batal"
        tone="danger"
        busy={Boolean(actionInProgressId)}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!actionInProgressId) setSiteToDelete(null);
        }}
      />
    </section>
  );
}

export default SitesPage;
