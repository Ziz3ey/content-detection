import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, FileUp, Globe2, Mail, Play } from "lucide-react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Field,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  Textarea,
} from "../../components/index.js";
import { describeCrawlError, extractPageIssues } from "./scanHelpers.js";

const ONE_MB = 1024 * 1024;

export function ScanWorkbenchPage({
  mode = "single",
  onModeChange,
  url = "",
  onUrlChange,
  urlError = "",
  targetHost = "Belum ada target",
  officerEmail = "",
  onOfficerEmailChange,
  emailError = "",
  maxDepth = "1",
  onMaxDepthChange,
  maxPages = "20",
  onMaxPagesChange,
  baselineHtml = "",
  onBaselineHtmlChange,
  sites = [],
  selectedSiteIds = [],
  onSelectedSiteIdsChange,
  siteSelectionError = "",
  activeJob = null,
  scanStatus = "ready",
  scanError = "",
  batchResults = null,
  scanResultPages = [],
  resultPagesCount = 0,
  onSubmit,
  onNavigate,
}) {
  const [baselineOpen, setBaselineOpen] = useState(() => Boolean(baselineHtml));
  const [sitePickerOpen, setSitePickerOpen] = useState(false);
  const [baselineFileName, setBaselineFileName] = useState(() =>
    baselineHtml ? "baseline-kominfo.html" : "",
  );
  const [baselineSizeWarning, setBaselineSizeWarning] = useState("");
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (baselineHtml && !baselineFileName) {
      setBaselineFileName("baseline-kominfo.html");
      setBaselineOpen(true);
    }
  }, [baselineHtml, baselineFileName]);

  const activeSites = sites.filter((site) => site && site.status === "active");
  const allActiveSelected =
    activeSites.length > 0 &&
    activeSites.every((site) => selectedSiteIds.includes(site.id));

  const handleModeSwitch = (nextMode) => {
    onModeChange?.(nextMode);
    if (nextMode === "batch") {
      onSelectedSiteIdsChange?.(activeSites.map((s) => s.id));
    } else {
      onSelectedSiteIdsChange?.([]);
    }
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBaselineFileName(file.name);
    if (file.size > ONE_MB) {
      setBaselineSizeWarning(
        `Ukuran berkas "${file.name}" (${(file.size / ONE_MB).toFixed(2)} MB) melebihi 1 MB dan mungkin ditolak oleh batas permintaan server.`,
      );
    } else {
      setBaselineSizeWarning("");
    }
    try {
      const content = typeof file.text === "function"
        ? await file.text()
        : await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("Gagal membaca berkas HTML."));
            reader.readAsText(file);
          });
      onBaselineHtmlChange?.(content);
    } catch (err) {
      setBaselineSizeWarning(err.message || "Berkas HTML tidak dapat dibaca.");
    }
    event.target.value = "";
  };

  const isScanning = scanStatus === "scanning";
  const progressScanned = activeJob?.progressScanned ?? 0;
  const progressTotal = activeJob?.progressTotal ?? 1;
  const fallbackPercent = Math.round((progressScanned / (progressTotal || 1)) * 100);
  const rawPercent =
    typeof activeJob?.progressPercent === "number"
      ? activeJob.progressPercent
      : fallbackPercent;
  const progressPercent = Math.max(0, Math.min(100, rawPercent));
  const visualPercent = activeJob ? Math.max(4, progressPercent) : progressPercent;
  const progressUnit = activeJob?.type === "batch" ? "situs" : "halaman";

  const displayHost = useMemo(() => {
    if (activeJob?.targetUrl) {
      try {
        return new URL(activeJob.targetUrl).hostname;
      } catch {
        // ignore
      }
    }
    if (url) {
      try {
        const u = url.startsWith("http") ? url : `https://${url}`;
        return new URL(u).hostname;
      } catch {
        // ignore
      }
    }
    if (targetHost && targetHost !== "Belum ada target" && targetHost !== "URL belum valid") {
      return targetHost;
    }
    return "sumbawakab.go.id";
  }, [activeJob, url, targetHost]);

  const crawlPages = useMemo(() => {
    if (activeJob?.crawledPages && activeJob.crawledPages.length > 0) {
      return activeJob.crawledPages;
    }
    if (Array.isArray(scanResultPages) && scanResultPages.length > 0) {
      return scanResultPages.slice(0, 8).map((page) => {
        let shortPath = page.url || "/";
        try {
          const parsed = new URL(page.url);
          shortPath = `${parsed.pathname}${parsed.search}` || "/";
        } catch {
          // keep original url string
        }
        const issues = extractPageIssues(page);
        const ok = !issues.isCrawlFailed;
        const httpLabel = issues.httpStatus ? String(issues.httpStatus) : "---";
        const statusLabel = !ok
          ? issues.httpStatus
            ? `HTTP ${issues.httpStatus}`
            : "Gagal"
          : issues.hasTechnicalObstacles
            ? "Kendala"
            : "Ditelusuri";
        const tone = !ok
          ? "danger"
          : issues.hasTechnicalObstacles
            ? "warning"
            : "success";
        const reason = !ok
          ? issues.crawlError?.title || issues.crawlError?.message || "Gagal diakses"
          : issues.crawlWarnings[0]?.message ||
            issues.detectorFailures[0]?.message ||
            (issues.sslWarning ? "Peringatan sertifikat SSL" : "");

        return {
          depth: `D${page.crawl?.depth ?? 0}`,
          path: shortPath,
          http: httpLabel,
          status: statusLabel,
          tone,
          reason,
        };
      });
    }
    return [];
  }, [activeJob, scanResultPages]);

  const completionIssues = useMemo(() => {
    const items = [];
    for (const page of scanResultPages || []) {
      const issues = extractPageIssues(page);
      if (issues.isCrawlFailed && issues.crawlError) {
        items.push({
          url: page.url,
          tag: issues.httpStatus ? `HTTP ${issues.httpStatus}` : issues.crawlError.code,
          title: issues.crawlError.title,
          message: issues.crawlError.message,
          isError: true,
        });
      } else if (issues.hasTechnicalObstacles) {
        const firstMsg =
          issues.crawlWarnings[0]?.message ||
          issues.detectorFailures[0]?.message ||
          (issues.sslWarning ? "Peringatan sertifikat SSL pada situs target." : "Kendala teknis terdeteksi.");
        items.push({
          url: page.url,
          tag: issues.crawlWarnings[0]?.code || issues.detectorFailures[0]?.code || "KENDALA",
          title:
            issues.crawlWarnings[0]?.title ||
            (issues.detectorFailures.length > 0 ? "Kegagalan Analisis Detektor" : "Peringatan SSL / Akses"),
          message: firstMsg,
          isError: false,
        });
      }
    }

    if (items.length === 0 && Array.isArray(batchResults)) {
      for (const entry of batchResults) {
        if (!entry) continue;
        const failedCount = entry.crawlSummary?.failedPagesCount || 0;
        if (entry.status === "failed" || entry.crawlStatus === "failed" || entry.error || failedCount > 0) {
          const info = describeCrawlError(entry.error || entry.crawlError, entry.httpStatus);
          items.push({
            url: entry.targetUrl || entry.url || entry.host || "-",
            tag: info.httpStatus ? `HTTP ${info.httpStatus}` : info.code,
            title: info.title,
            message: failedCount > 0 && !entry.error ? `${failedCount} halaman gagal diakses.` : info.message,
            isError: true,
          });
        }
      }
    }

    const errorCount = items.filter((item) => item.isError).length;
    const totalChecked = scanResultPages?.length || batchResults?.length || 0;
    const allFailed = errorCount > 0 && totalChecked > 0 && errorCount >= totalChecked;
    return { items, errorCount, allFailed };
  }, [scanResultPages, batchResults]);

  return (
    <section className="sw-page" id="pemeriksaan" aria-label="Pemindaian">
      <PageHeader
        title="Pemindaian"
        description="Periksa satu URL secara langsung atau jalankan pemindaian massal ke seluruh situs OPD aktif terdaftar."
      />

      {activeJob && (
        <Alert
          tone="info"
          title="Pemindaian latar belakang sedang berjalan"
        >
          <div>
            Target: <strong>{activeJob.targetUrl}</strong> &bull; Petugas:{" "}
            <strong>{activeJob.officerEmail}</strong>
          </div>
          <div className="sw-job-progress">
            <progress
              className="sw-progress-native-a11y"
              value={progressScanned}
              max={progressTotal}
              aria-valuenow={progressScanned}
              aria-valuemax={progressTotal}
              aria-label="Progres pemindaian"
            />
            <div className="sw-progress-track" aria-hidden="true">
              <div
                className="sw-progress-fill"
                style={{ width: `${visualPercent}%` }}
              />
            </div>
            <span className="sw-progress-text">
              <span>{progressScanned} dari {progressTotal} {progressUnit}</span>
              {progressTotal > 0 && <span className="sw-progress-pct"> ({progressPercent}%)</span>}
              {activeJob.stageLabel && (
                <span className="sw-progress-stage"> &bull; {activeJob.stageLabel}</span>
              )}
            </span>
          </div>
        </Alert>
      )}

      {scanError && (
        <Alert tone="danger" title="Pemindaian gagal">
          {scanError}
        </Alert>
      )}

      {scanStatus === "completed" && !activeJob && !scanError && (
        completionIssues.items.length > 0 ? (
          <Alert
            tone={completionIssues.allFailed ? "danger" : "warning"}
            title="Pemindaian selesai dengan kendala akses / eror"
            action={
              onNavigate && (
                <Button variant="ghost" size="sm" onClick={() => onNavigate("hasil")}>
                  Lihat rincian lengkap
                </Button>
              )
            }
          >
            <div>
              {completionIssues.errorCount > 0
                ? `${completionIssues.errorCount} URL gagal diakses atau mengalami eror saat perayapan:`
                : `${completionIssues.items.length} URL mengalami kendala teknis saat diperiksa:`}
            </div>
            <ul className="sw-error-alert-list">
              {completionIssues.items.slice(0, 5).map((item, idx) => (
                <li key={idx} className="sw-error-alert-item">
                  <strong>[{item.tag}]</strong> <code>{item.url}</code> &mdash;{" "}
                  <span>{item.title}: {item.message}</span>
                </li>
              ))}
            </ul>
            {completionIssues.items.length > 5 && (
              <p className="sw-error-alert-more">
                +{completionIssues.items.length - 5} URL bermasalah lainnya. Klik Lihat rincian lengkap untuk daftar penuh dan solusinya.
              </p>
            )}
          </Alert>
        ) : (
          <Alert
            tone="success"
            title="Pemindaian selesai"
            action={
              onNavigate && (
                <Button variant="ghost" size="sm" onClick={() => onNavigate("hasil")}>
                  Lihat hasil
                </Button>
              )
            }
          >
            {batchResults
              ? `${batchResults.length} situs diproses (${resultPagesCount} halaman).`
              : `${resultPagesCount} halaman selesai diperiksa.`}
          </Alert>
        )
      )}

      <div className="sw-workbench-grid">
        <Card padding="md" className="sw-form-card">
          <form className="sw-form" onSubmit={onSubmit} noValidate>
          <div className="sw-mode-row">
            <span className="sw-mode-label">Mode pemindaian</span>
            <SegmentedControl
              aria-label="Mode pemindaian"
              value={mode}
              onChange={handleModeSwitch}
              items={[
                { value: "single", label: "Satu situs" },
                { value: "batch", label: "Semua situs aktif" },
              ]}
            />
          </div>

          <Field
            id="officer-email"
            label="Email petugas"
            required
            hint="Notifikasi hasil pemindaian akan dikirimkan ke alamat email ini."
            error={emailError}
          >
            <Input
              id="officer-email"
              type="email"
              icon={Mail}
              placeholder="nama@sumbawakab.go.id"
              value={officerEmail}
              onChange={(event) => onOfficerEmailChange?.(event.target.value)}
              disabled={isScanning}
            />
          </Field>

          {mode === "single" ? (
            <Field
              id="target-url"
              label="URL situs"
              required
              hint={
                <span>
                  Host target (allowedHosts otomatis dari URL): <code>{targetHost}</code>
                </span>
              }
              error={urlError}
            >
              <Input
                id="target-url"
                type="url"
                icon={Globe2}
                placeholder="https://example.sumbawakab.go.id/"
                value={url}
                onChange={(event) => onUrlChange?.(event.target.value)}
                disabled={isScanning}
              />
            </Field>
          ) : (
            <div className="sw-batch-box">
              <div className="sw-batch-summary">
                <span>
                  <strong>
                    {selectedSiteIds.length || activeSites.length} situs aktif akan dipindai
                  </strong>{" "}
                  (dari {activeSites.length} situs aktif terdaftar)
                </span>
                {activeSites.length > 0 && (
                  <button
                    type="button"
                    className="sw-batch-disclosure__trigger"
                    aria-expanded={sitePickerOpen}
                    onClick={() => setSitePickerOpen((open) => !open)}
                  >
                    {sitePickerOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    Sesuaikan daftar situs ({selectedSiteIds.length} dipilih)
                  </button>
                )}
              </div>

              {activeSites.length === 0 && (
                <p className="sw-form-note">
                  Belum ada situs berstatus aktif. Tambahkan atau aktifkan situs pada halaman Manajemen situs.
                </p>
              )}

              {sitePickerOpen && activeSites.length > 0 && (
                <>
                  <div className="sw-batch-checklist-tools">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        onSelectedSiteIdsChange?.(
                          allActiveSelected ? [] : activeSites.map((s) => s.id),
                        )
                      }
                    >
                      {allActiveSelected ? "Kosongkan pilihan" : "Pilih semua"}
                    </Button>
                  </div>
                  <div className="sw-batch-checklist" role="group" aria-label="Pilihan situs aktif">
                    {activeSites.map((site) => {
                      const isSelected = selectedSiteIds.includes(site.id);
                      return (
                        <div
                          key={site.id}
                          className={`sw-site-item ${isSelected ? "is-selected" : ""}`}
                        >
                          <Checkbox
                            label={site.name}
                            description={site.url}
                            checked={isSelected}
                            onChange={() =>
                              onSelectedSiteIdsChange?.(
                                isSelected
                                  ? selectedSiteIds.filter((id) => id !== site.id)
                                  : [...selectedSiteIds, site.id],
                              )
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {siteSelectionError && (
                <Alert tone="danger">{siteSelectionError}</Alert>
              )}
            </div>
          )}

          <div className="sw-grid-2">
            <Field
              id="scan-max-depth"
              label="Kedalaman perayapan"
              hint="0: hanya halaman awal; 1: mengikuti tautan langsung; 2: dua tingkat tautan."
            >
              <Select
                id="scan-max-depth"
                value={maxDepth}
                onChange={(event) => onMaxDepthChange?.(event.target.value)}
                disabled={isScanning}
                options={[
                  { value: "0", label: "0 (Halaman awal saja)" },
                  { value: "1", label: "1 (Tautan langsung)" },
                  { value: "2", label: "2 (Dua tingkat)" },
                ]}
              />
            </Field>

            <Field
              id="scan-max-pages"
              label="Batas halaman"
              hint="Jumlah maksimal halaman yang diunduh crawler pada satu sesi pemindaian."
            >
              <Select
                id="scan-max-pages"
                value={maxPages}
                onChange={(event) => onMaxPagesChange?.(event.target.value)}
                disabled={isScanning}
                options={[
                  { value: "5", label: "5 halaman" },
                  { value: "10", label: "10 halaman" },
                  { value: "20", label: "20 halaman" },
                  { value: "50", label: "50 halaman" },
                  { value: "100", label: "100 halaman" },
                ]}
              />
            </Field>
          </div>

          {mode === "single" && (
            <div className="sw-disclosure">
              <button
                type="button"
                className="sw-disclosure__trigger"
                aria-expanded={baselineOpen}
                onClick={() => setBaselineOpen((open) => !open)}
              >
                <span>Baseline HTML (opsional)</span>
                {baselineOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>

              {baselineOpen && (
                <div className="sw-disclosure__body">
                  <div className="sw-file-row">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".html,.htm,text/html"
                      className="sw-file-input-hidden"
                      onChange={handleFileChange}
                      aria-label="Pilih berkas HTML baseline"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={FileUp}
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isScanning}
                    >
                      Muat dari berkas .html
                    </Button>
                    {baselineFileName && (
                      <span className="sw-file-meta">Berkas: {baselineFileName}</span>
                    )}
                  </div>

                  {baselineSizeWarning && (
                    <Alert tone="warning">{baselineSizeWarning}</Alert>
                  )}

                  <Field
                    id="baseline-html"
                    label="Markup HTML baseline"
                    optional
                    hint="Tempel atau muat berkas HTML acuan halaman untuk perbandingan perubahan konten."
                  >
                    <Textarea
                      id="baseline-html"
                      mono
                      rows={2}
                      placeholder="<html>...</html>"
                      value={baselineHtml}
                      onChange={(event) => onBaselineHtmlChange?.(event.target.value)}
                      disabled={isScanning}
                    />
                  </Field>
                </div>
              )}
            </div>
          )}

            <div className="sw-form-footer">
              <p className="sw-form-note">
                Pemindaian dijalankan di latar belakang server hingga selesai.
              </p>
              <Button
                type="submit"
                variant="primary"
                icon={Play}
                loading={isScanning}
                className="sw-submit-btn"
              >
                {isScanning ? "Memindai..." : "Mulai pemindaian"}
              </Button>
            </div>
          </form>
        </Card>

        <Card padding="md" className="sw-crawler-card" aria-label="Proses Web Crawling">
          <div className="sw-crawler-header">
            <h2 className="sw-crawler-title">Ringkasan Penelusuran Halaman</h2>
            <p className="sw-crawler-subtitle">
              Penelusuran mengikuti batas host dan konfigurasi aktif:
            </p>
          </div>

          <div className="sw-crawler-checklist" role="list">
            <div className="sw-crawler-check-item" role="listitem">
              <span className="sw-check-badge" aria-hidden="true">&#10003;</span>
              <span>Validasi host dan pemblokiran alamat jaringan lokal/privat</span>
            </div>
            <div className="sw-crawler-check-item" role="listitem">
              <span className="sw-check-badge" aria-hidden="true">&#10003;</span>
              <span>Pemeriksaan aturan akses <code>/robots.txt</code> sebelum mengunduh</span>
            </div>
            <div className="sw-crawler-check-item" role="listitem">
              <span className="sw-check-badge" aria-hidden="true">&#10003;</span>
              <span>Cakupan host aktif: <code>{displayHost}</code></span>
            </div>
            <div className="sw-crawler-check-item" role="listitem">
              <span className="sw-check-badge" aria-hidden="true">&#10003;</span>
              <span>Konfigurasi: kedalaman={maxDepth}, maks. halaman={maxPages}, jeda=250ms</span>
            </div>
          </div>

          <div className="sw-crawler-trace-section">
            <div className="sw-crawler-trace-header">
              <span className="sw-crawler-trace-title">
                Daftar Halaman Ditelusuri
                {activeJob
                  ? ` (${progressScanned} / ${progressTotal} ${progressUnit})`
                  : scanResultPages.length > 0
                    ? ` (${scanResultPages.length} halaman)`
                    : ""}
                :
              </span>
            </div>

            <div className="sw-crawler-table-wrapper">
              <table className="sw-crawler-table">
                <thead>
                  <tr>
                    <th scope="col" style={{ width: "42px" }}>D</th>
                    <th scope="col">Path URL Halaman</th>
                    <th scope="col" style={{ width: "56px" }}>HTTP</th>
                    <th scope="col" style={{ width: "115px" }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {crawlPages.length > 0 ? (
                    crawlPages.map((page, idx) => (
                      <tr key={idx}>
                        <td className="sw-mono">{page.depth}</td>
                        <td className="sw-mono sw-path-cell" title={page.reason ? `${page.path} - ${page.reason}` : page.path}>
                          <div>{page.path}</div>
                          {page.reason && (
                            <div className="sw-path-reason">{page.reason}</div>
                          )}
                        </td>
                        <td className="sw-mono">{page.http}</td>
                        <td>
                          <span className={`sw-status-tag sw-status-tag--${page.tone}`}>
                            {page.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} style={{ textAlign: "center", padding: "16px 12px", color: "var(--color-text-muted)" }}>
                        {activeJob
                          ? activeJob.stageLabel || `Sedang memindai ${activeJob.targetUrl}...`
                          : "Belum ada penelusuran aktif. Jalankan pemindaian untuk melihat daftar halaman."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="sw-crawler-flow-box">
            <div className="sw-flow-title">Alur Pemeriksaan:</div>
            <p className="sw-flow-desc">
              Setiap halaman yang berhasil ditelusuri diperiksa terhadap indikasi teks negatif, tautan mencurigakan, dan perubahan halaman, lalu hasilnya disimpan di riwayat.
            </p>
          </div>
        </Card>
      </div>
    </section>
  );
}

export default ScanWorkbenchPage;
