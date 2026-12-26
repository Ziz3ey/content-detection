import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  FileDown,
  FileSearch,
  GitCompare,
  Globe2,
  Lightbulb,
  MoreHorizontal,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { formatTime } from "../../formatters.js";
import { markScanAsException } from "../../api.js";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Menu,
  MenuItem,
  Modal,
  PageHeader,
  SegmentedControl,
  Select,
  Spinner,
  StatusBadge,
  Textarea,
} from "../../components/index.js";
import {
  batchStatusLabel,
  detectorFindings,
  extractPageIssues,
  formatCrawlErrorMessage,
  formatFindingLocation,
  getBatchOutcome,
  getSiteOutcome,
  hostLabel,
  resolveDetectorBadge,
  siteStatusLabel,
  siteStatusTone,
  summarizeIndications,
} from "./scanHelpers.js";
import {
  getDefacementRemediationGuide,
  getLinkRemediationGuide,
  getOfficialExceptionGuide,
  getTextRemediationGuide,
} from "./remediationGuides.js";
import CodeLineViewerModal from "./CodeLineViewerModal.jsx";

const LINK_ANOMALY_LABELS = {
  url_credentials: "Kredensial tertanam di URL",
  encoded_url_structure: "Struktur URL terenkode",
  ip_hostname: "Hostname berupa alamat IP",
  many_subdomains: "Subdomain berlebih",
  unusual_hostname: "Hostname tidak lazim / punycode",
  suspicious_path: "Path URL mencurigakan",
  external_redirect_parameter: "Parameter pengalihan eksternal",
  long_url: "Panjang URL melebihi ambang batas",
  blacklisted: "Tautan berada pada daftar pantau",
  suspicious_link: "Tautan mencurigakan",
};

const LINK_RISK_MAP = {
  url_credentials: { label: "Tinggi", tone: "danger" },
  external_redirect_parameter: { label: "Tinggi", tone: "danger" },
  ip_hostname: { label: "Sedang", tone: "warning" },
  suspicious_path: { label: "Tinggi", tone: "danger" },
  encoded_url_structure: { label: "Sedang", tone: "warning" },
  unusual_hostname: { label: "Sedang", tone: "warning" },
  many_subdomains: { label: "Rendah", tone: "neutral" },
  long_url: { label: "Rendah", tone: "neutral" },
  blacklisted: { label: "Tinggi", tone: "danger" },
};

const DEFACEMENT_TYPE_LABELS = {
  title_mismatch: "Perbedaan judul halaman",
  content_change: "Perbedaan hash/struktur konten",
  defacement_pattern: "Pola kata kunci peretasan",
};

function formatLinkAnomaly(type = "") {
  return LINK_ANOMALY_LABELS[type] || type.replace(/_/g, " ") || "Anomali tautan";
}

function getLinkRisk(type = "", explicitRisk = null) {
  if (explicitRisk) {
    const low = String(explicitRisk).toLowerCase();
    const tone = low === "tinggi" || low === "high"
      ? "danger"
      : low === "sedang" || low === "medium"
        ? "warning"
        : "neutral";
    return { label: explicitRisk, tone };
  }
  return LINK_RISK_MAP[type] || { label: "Sedang", tone: "warning" };
}

function formatCategoryBadge(categoryKey = "", fallbackLabel = "") {
  const lower = String(categoryKey).toLowerCase();
  if (lower.includes("gambling") || lower.includes("judi")) {
    return { category: "gambling", label: "Judi online" };
  }
  if (lower.includes("porn") || lower.includes("porno")) {
    return { category: "pornography", label: "Pornografi" };
  }
  if (lower.includes("fraud") || lower.includes("tipu") || lower.includes("phish")) {
    return { category: "fraud", label: "Penipuan" };
  }
  return { category: "gambling", label: fallbackLabel || categoryKey || "Temuan" };
}

function renderHighlightedSnippet(snippet, keyword) {
  if (!snippet) return null;
  if (!keyword) return snippet;
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = String(snippet).split(regex);
  if (parts.length <= 1) return snippet;

  return parts.map((part, idx) =>
    part.toLowerCase() === String(keyword).toLowerCase() ? (
      <mark key={`hl-${idx}`} className="sd-highlight">
        {part}
      </mark>
    ) : (
      <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>
    ),
  );
}

function LocationMetaCell({ finding, pageUrl, onInspectCode }) {
  const loc = formatFindingLocation(finding, pageUrl);
  return (
    <div className="sd-location-box">
      <div className="sd-location-section">{loc.section || "Konten Halaman"}</div>
      {(loc.selector || loc.line !== null) && (
        <div className="sd-location-meta">
          {loc.selector && <code className="sd-location-selector">{loc.selector}</code>}
          {loc.line !== null && <span>Baris HTML {loc.line}</span>}
        </div>
      )}
      <div className="sd-location-path">
        Path: {loc.path}
        {loc.charRange ? ` · Karakter ${loc.charRange}` : ""}
      </div>
      <div className="sd-location-links">
        {loc.textFragmentUrl && (
          <a
            href={loc.textFragmentUrl}
            target="_blank"
            rel="noreferrer"
            className="sd-jump-link sd-jump-link--web"
            title="Buka halaman web langsung ke bagian teks yang terindikasi"
          >
            <ExternalLink size={12} aria-hidden="true" />
            Buka &amp; Sorot
          </a>
        )}
        {onInspectCode && (
          <button
            type="button"
            className="sd-jump-link sd-jump-link--code"
            onClick={() => onInspectCode(finding)}
            title={loc.line ? `Buka blok kode HTML tepat pada baris ${loc.line}` : "Inspeksi blok kode sumber HTML"}
          >
            <Code2 size={12} aria-hidden="true" />
            {loc.line ? `Blok Kode (Baris ${loc.line})` : "Lihat Kode"}
          </button>
        )}
      </div>
    </div>
  );
}

function RemediationGuideBox({ guide }) {
  if (!guide) return null;
  const toneClass =
    guide.urgency === "Tinggi"
      ? "sd-guide-box--danger"
      : guide.urgency === "Info"
        ? "sd-guide-box--info"
        : "sd-guide-box--warning";
  return (
    <div className={`sd-guide-box ${toneClass}`} role="region" aria-label={guide.title}>
      <div className="sd-guide-box__head">
        <div className="sd-guide-box__title-wrap">
          <Lightbulb size={15} aria-hidden="true" />
          <span className="sd-guide-box__title">{guide.title}</span>
        </div>
        <Badge tone={guide.urgency === "Tinggi" ? "danger" : guide.urgency === "Info" ? "info" : "warning"}>
          {guide.urgency === "Info" ? "Konten Resmi" : `Prioritas ${guide.urgency}`}
        </Badge>
      </div>
      {guide.summary && <p className="sd-guide-box__summary">{guide.summary}</p>}
      {guide.quickCheck && (
        <div className="sd-guide-box__quick">
          <strong>Cara Cepat Menemukan:</strong> {guide.quickCheck}
        </div>
      )}
      {Array.isArray(guide.steps) && guide.steps.length > 0 && (
        <ol className="sd-guide-box__steps">
          {guide.steps.map((step, idx) => (
            <li key={`step-${idx}`}>{step}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

function SnippetCell({ snippet, keyword, start, end }) {
  const [expanded, setExpanded] = useState(false);

  if (!snippet) {
    if (typeof start === "number" && typeof end === "number") {
      return (
        <span className="sd-snippet-text">
          Cuplikan tidak terekam (posisi karakter {start}–{end})
        </span>
      );
    }
    return <span className="sd-snippet-text">Cuplikan tidak tersedia</span>;
  }

  const needsClamp = String(snippet).length > 130;

  return (
    <div className="sd-snippet-wrap">
      <p className={`sd-snippet-text ${needsClamp && !expanded ? "is-clamped" : ""}`}>
        {renderHighlightedSnippet(snippet, keyword)}
      </p>
      {needsClamp && (
        <button
          type="button"
          className="sd-snippet-toggle"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
        >
          {expanded ? "Tampilkan ringkas" : "Tampilkan selengkapnya"}
        </button>
      )}
    </div>
  );
}

function evaluatePageState(page) {
  const issues = extractPageIssues(page);
  const crawlSucceeded = !issues.isCrawlFailed && (page?.crawl?.success === true || page?.crawlStatus === "success");
  const summary = summarizeIndications(page);
  if (!crawlSucceeded || issues.isCrawlFailed) {
    return {
      status: "failed",
      label: "Gagal",
      totalFindings: 0,
      crawlSucceeded: false,
      issues,
    };
  }
  if (summary.total > 0) {
    if (page?.exceptionInfo) {
      return {
        status: "clean",
        label: `Dikecualikan (Resmi) · ${summary.total}`,
        totalFindings: summary.total,
        isExcluded: true,
        crawlSucceeded: true,
        issues,
      };
    }
    return {
      status: "indicated",
      label: `Terindikasi · ${summary.total}`,
      totalFindings: summary.total,
      isExcluded: false,
      crawlSucceeded: true,
      issues,
    };
  }
  if (issues.hasTechnicalObstacles) {
    return {
      status: "failed",
      label: "Terkendala",
      totalFindings: 0,
      crawlSucceeded: true,
      issues,
    };
  }
  return {
    status: "clean",
    label: "Bebas indikasi",
    totalFindings: 0,
    crawlSucceeded: true,
    issues,
  };
}

function summarizeDetectorAcrossPages(title, pages) {
  let indicatedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let totalFindings = 0;
  let errorMessage = "";
  let skipReason = "";

  for (const page of pages) {
    const crawlSucceeded = page?.crawl?.success === true || page?.crawlStatus === "success";
    const obj =
      title === "Teks"
        ? page.textDetection
        : title === "Tautan"
          ? page.linkDetection
          : page.defacementDetection;
    const st =
      title === "Teks"
        ? page.textDetectionStatus
        : title === "Tautan"
          ? page.linkDetectionStatus
          : page.defacementDetectionStatus;

    const badge = resolveDetectorBadge(crawlSucceeded, obj, st);
    if (badge.status === "indicated") {
      indicatedCount++;
      totalFindings += detectorFindings(title, obj?.data).length;
    } else if (badge.status === "failed") {
      failedCount++;
      if (!errorMessage && obj?.error?.message) {
        errorMessage = obj.error.message;
      }
    } else if (badge.status === "pending") {
      skippedCount++;
      if (!skipReason) {
        skipReason = !crawlSucceeded
          ? "Pemeriksaan dilewati karena perayapan tidak berhasil."
          : obj?.error?.code === "BASELINE_NOT_PROVIDED"
            ? "Baseline halaman belum dikonfigurasi."
            : "Pemeriksaan dilewati.";
      }
    }
  }

  if (indicatedCount > 0) {
    return {
      status: "indicated",
      label: "Terindikasi",
      count: totalFindings,
      sentence:
        title === "Teks"
          ? "Ditemukan indikasi pencocokan kata kunci pada halaman."
          : title === "Tautan"
            ? "Ditemukan indikasi tautan keluar mencurigakan."
            : "Ditemukan indikasi perubahan konten dari baseline.",
    };
  }
  if (failedCount > 0) {
    return {
      status: "failed",
      label: "Gagal",
      count: 0,
      sentence: errorMessage || "Detektor gagal menyelesaikan analisis.",
    };
  }
  if (skippedCount === pages.length && pages.length > 0) {
    return {
      status: "pending",
      label: "Dilewati",
      count: 0,
      sentence: skipReason || "Pemeriksaan dilewati.",
    };
  }
  if (skippedCount > 0) {
    return {
      status: "clean",
      label: "Sebagian diperiksa",
      count: 0,
      sentence: `${pages.length - skippedCount} halaman bersih; ${skippedCount} halaman tidak diperiksa (${skipReason || "dilewati"}).`,
    };
  }
  return {
    status: "clean",
    label: "Bebas indikasi",
    count: 0,
    sentence:
      title === "Teks"
        ? "Tidak ditemukan kata kunci indikasi konten negatif."
        : title === "Tautan"
          ? "Tidak ditemukan tautan keluar dengan pola mencurigakan."
          : "Konten halaman sesuai dengan baseline acuan.",
  };
}

function PageFindingsContent({ page, onInspectCode, onOpenExceptionModal }) {
  const crawl = page.crawl || {};
  const issues = extractPageIssues(page);
  const crawlSucceeded = !issues.isCrawlFailed && (crawl.success === true || crawl.status === "success");
  const hasAnyFindings = summarizeIndications(page).total > 0;
  const exceptionInfo = page.exceptionInfo || null;

  const textBadge = resolveDetectorBadge(crawlSucceeded, page.textDetection, page.textDetectionStatus);
  const linkBadge = resolveDetectorBadge(crawlSucceeded, page.linkDetection, page.linkDetectionStatus);
  const defaceBadge = resolveDetectorBadge(
    crawlSucceeded,
    page.defacementDetection,
    page.defacementDetectionStatus,
  );

  const textFindings =
    page.textDetection?.success === true ? detectorFindings("Teks", page.textDetection.data) : [];
  const linkFindings =
    page.linkDetection?.success === true ? detectorFindings("Tautan", page.linkDetection.data) : [];
  const defaceFindings =
    page.defacementDetection?.success === true
      ? detectorFindings("Perubahan halaman", page.defacementDetection.data)
      : [];

  return (
    <div className="sd-page-body">
      <div className="sd-page-body__meta">
        <span>
          Judul halaman: <strong>{crawl.title || "Tidak tersedia"}</strong> &bull; Tipe:{" "}
          <code>{crawl.contentType || "text/html"}</code>
          {typeof page.responseTimeMs === "number" ? (
            <>
              {" "}
              &bull; Waktu respons: <code>{page.responseTimeMs} ms</code>
            </>
          ) : null}
        </span>
        {page.url && (
          <a
            href={page.url}
            target="_blank"
            rel="noreferrer"
            className="sd-external-link"
          >
            Buka halaman <ExternalLink size={13} aria-hidden="true" />
          </a>
        )}
      </div>

      {/* Pemberitahuan Konten Resmi Diskominfotik (Pengecualian / Whitelist) */}
      {exceptionInfo ? (
        <div className="sd-official-banner" role="status" aria-label="Pemberitahuan Konten Resmi Diskominfotik">
          <div className="sd-official-banner__head">
            <div className="sd-official-banner__title-wrap">
              <ShieldCheck size={18} aria-hidden="true" />
              <div>
                <h4 className="sd-official-banner__title">
                  Pengecualian: Konten Resmi {exceptionInfo.uploaderUnit || "Diskominfotik"}
                </h4>
                <p className="sd-official-banner__sub">
                  {exceptionInfo.title}
                </p>
              </div>
            </div>
            <Badge tone="info">Konten Resmi Diskominfotik</Badge>
          </div>
          <p className="sd-official-banner__reason">
            <strong>Keterangan:</strong> {exceptionInfo.reason}
          </p>
          <div className="sd-official-banner__meta">
            <span>Unit Pengunggah: <strong>{exceptionInfo.uploaderUnit || "Diskominfotik"}</strong></span>
            {exceptionInfo.uploaderName && (
              <span>Petugas/Pengunggah: <strong>{exceptionInfo.uploaderName}</strong></span>
            )}
            <span>Tipe Pencocokan: <strong>{exceptionInfo.matchType === "prefix" ? "Awalan URL (Prefix)" : "URL Spesifik (Exact)"}</strong></span>
          </div>
          <RemediationGuideBox guide={getOfficialExceptionGuide(exceptionInfo)} />
        </div>
      ) : hasAnyFindings && page.id && onOpenExceptionModal ? (
        <div className="sd-exception-cta">
          <div className="sd-exception-cta__text">
            <strong>Apakah konten ini unggahan resmi Diskominfotik?</strong>{" "}
            Jika artikel/berita edukasi resmi mengandung kata kunci (seperti judi online/pornografi), tandai sebagai pengecualian agar sistem menampilkan pemberitahuan konten resmi.
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={ShieldCheck}
            onClick={() => onOpenExceptionModal(page)}
          >
            Tandai Konten Resmi Diskominfotik
          </Button>
        </div>
      ) : null}

      {/* Peringatan Keamanan SSL/TLS jika ditemukan kendala koneksi/sertifikat */}
      {(() => {
        const sslWarning = issues.sslWarning;
        if (!sslWarning) return null;
        return (
          <div className="sd-ssl-alert-card" role="region" aria-label="Peringatan Keamanan SSL/TLS">
            <div className="sd-ssl-alert-head">
              <div className="sd-ssl-alert-title-wrap">
                <ShieldAlert size={18} className="sd-ssl-alert-icon" aria-hidden="true" />
                <h4 className="sd-ssl-alert-title">
                  {sslWarning.title || "Peringatan Keamanan SSL/TLS (Koneksi Tidak Privat)"}
                </h4>
              </div>
              <Badge tone="danger">Koneksi Tidak Aman</Badge>
            </div>
            <p className="sd-ssl-alert-message">{sslWarning.message}</p>
            {(sslWarning.subject || sslWarning.issuer || sslWarning.validTo) && (
              <div className="sd-ssl-meta-grid">
                {sslWarning.subject && (
                  <div>
                    <span className="sd-ssl-label">Subjek:</span> <code>{sslWarning.subject}</code>
                  </div>
                )}
                {sslWarning.issuer && (
                  <div>
                    <span className="sd-ssl-label">Penerbit:</span> <span>{sslWarning.issuer}</span>
                  </div>
                )}
                {sslWarning.validTo && (
                  <div>
                    <span className="sd-ssl-label">Masa Berlaku:</span> <span>{sslWarning.validTo}</span>
                  </div>
                )}
                {typeof sslWarning.daysRemaining === "number" && (
                  <div>
                    <span className="sd-ssl-label">Status:</span>{" "}
                    <span
                      className={
                        sslWarning.daysRemaining < 0
                          ? "sd-ssl-status-expired"
                          : "sd-ssl-status-warning"
                      }
                    >
                      {sslWarning.daysRemaining < 0
                        ? `Kedaluwarsa (${Math.abs(sslWarning.daysRemaining)} hari lalu)`
                        : `Sisa ${sslWarning.daysRemaining} hari`}
                    </span>
                  </div>
                )}
              </div>
            )}
            <div className="sd-ssl-note">
              <strong>Catatan Pengawasan:</strong> Halaman ini memicu peringatan peramban <em>&quot;Your connection is not private&quot;</em>. Sistem tetap memindai isi halaman dan menganalisis konten (judi online, defacement, tautan keluar) sebagai fitur pengawasan tambahan.
            </div>
          </div>
        );
      })()}

      {(!crawlSucceeded || crawl.error || issues.crawlError) && (
        <Alert
          tone="warning"
          title={
            issues.crawlError?.title || "Kendala perayapan halaman"
          }
        >
          <div>
            <strong>Penyebab:</strong>{" "}
            {issues.crawlError?.message || formatCrawlErrorMessage(crawl.error, crawl.status)}
          </div>
          {issues.crawlError?.redirectTarget && (
            <div style={{ marginTop: "4px" }}>
              <strong>Tujuan Pengalihan:</strong>{" "}
              <code>{issues.crawlError.redirectTarget}</code>
            </div>
          )}
          {issues.crawlError?.recommendation && (
            <div style={{ marginTop: "4px" }}>
              <strong>Rekomendasi:</strong> {issues.crawlError.recommendation}
            </div>
          )}
        </Alert>
      )}

      {issues.crawlWarnings.length > 0 && (
        <Alert tone="warning" title="Peringatan teknis halaman">
          <ul style={{ margin: 0, paddingLeft: "18px" }}>
            {issues.crawlWarnings.map((w, idx) => (
              <li key={`${w.code}-${idx}`}>
                <strong>{w.title || w.code}:</strong> {w.message}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {/* 1. Detektor Teks */}
      <section className="sd-detector-section" aria-label="Temuan detektor teks">
        <div className="sd-detector-section__head">
          <h3 className="sd-detector-section__title">Teks</h3>
          <StatusBadge status={textBadge.status}>{textBadge.label}</StatusBadge>
        </div>
        {textBadge.status === "failed" ? (
          <p className="sd-detector-section__empty">
            {page.textDetection?.error?.message || "Detektor teks gagal memproses halaman."}
          </p>
        ) : textFindings.length === 0 ? (
          <p className="sd-detector-section__empty">
            {textBadge.status === "pending"
              ? "Pemeriksaan teks dilewati."
              : "Tidak ada temuan kata kunci."}
          </p>
        ) : (
          <div className="sd-findings-table-wrap">
            <table className="sd-findings-table">
              <thead>
                <tr>
                  <th className="sd-col-category">Kategori</th>
                  <th className="sd-col-keyword">Kata kunci / pola</th>
                  <th className="sd-col-location">Lokasi temuan</th>
                  <th>Cuplikan konteks</th>
                </tr>
              </thead>
              <tbody>
                {textFindings.map((finding, idx) => {
                  const catInfo = formatCategoryBadge(finding.category, finding.label);
                  return (
                    <tr key={`txt-${idx}`}>
                      <td data-label="Kategori">
                        <Badge tone="category" category={catInfo.category}>
                          {catInfo.label}
                        </Badge>
                      </td>
                      <td data-label="Kata kunci / pola">
                        <code className="sd-mono-code">{finding.detail || "—"}</code>
                      </td>
                      <td data-label="Lokasi temuan">
                        <LocationMetaCell
                          finding={finding}
                          pageUrl={page.url}
                          onInspectCode={onInspectCode ? (f) => onInspectCode(page, f) : null}
                        />
                      </td>
                      <td data-label="Cuplikan konteks">
                        <SnippetCell
                          snippet={finding.snippet}
                          keyword={finding.detail}
                          start={finding.start}
                          end={finding.end}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!exceptionInfo && textFindings.length > 0 && (
              <div className="sd-guide-list">
                {Array.from(
                  new Map(textFindings.map((f) => [f.category || f.label, f])).values(),
                ).map((sample, sIdx) => (
                  <RemediationGuideBox
                    key={`tguide-${sample.category || sIdx}`}
                    guide={getTextRemediationGuide(
                      sample.category || sample.label,
                      sample.detail,
                      formatFindingLocation(sample, page.url),
                    )}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Detektor Tautan */}
      <section className="sd-detector-section" aria-label="Temuan detektor tautan">
        <div className="sd-detector-section__head">
          <h3 className="sd-detector-section__title">Tautan</h3>
          <StatusBadge status={linkBadge.status}>{linkBadge.label}</StatusBadge>
        </div>
        {linkBadge.status === "failed" ? (
          <p className="sd-detector-section__empty">
            {page.linkDetection?.error?.message || "Detektor tautan gagal memproses halaman."}
          </p>
        ) : linkFindings.length === 0 ? (
          <p className="sd-detector-section__empty">
            {linkBadge.status === "pending"
              ? "Pemeriksaan tautan dilewati."
              : "Tidak ada tautan keluar mencurigakan."}
          </p>
        ) : (
          <div className="sd-findings-table-wrap">
            <table className="sd-findings-table">
              <thead>
                <tr>
                  <th className="sd-col-link-url">URL tujuan</th>
                  <th className="sd-col-anchor">Teks jangkar</th>
                  <th className="sd-col-location">Lokasi temuan</th>
                  <th>Jenis anomali</th>
                  <th className="sd-col-risk">Tingkat risiko</th>
                </tr>
              </thead>
              <tbody>
                {linkFindings.map((finding, idx) => {
                  const riskInfo = getLinkRisk(finding.label, finding.risk);
                  return (
                    <tr key={`lnk-${idx}`}>
                      <td data-label="URL tujuan">
                        <span className="sd-link-url" title={finding.url || finding.detail}>
                          {finding.url || "—"}
                        </span>
                      </td>
                      <td data-label="Teks jangkar">{finding.anchorText || "—"}</td>
                      <td data-label="Lokasi temuan">
                        <LocationMetaCell
                          finding={finding}
                          pageUrl={page.url}
                          onInspectCode={onInspectCode ? (f) => onInspectCode(page, f) : null}
                        />
                      </td>
                      <td data-label="Jenis anomali">
                        <div>{formatLinkAnomaly(finding.label)}</div>
                      </td>
                      <td data-label="Tingkat risiko">
                        <Badge tone={riskInfo.tone}>{riskInfo.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!exceptionInfo && linkFindings.length > 0 && (
              <div className="sd-guide-list">
                {Array.from(
                  new Map(linkFindings.map((f) => [f.label, f])).values(),
                )
                  .slice(0, 2)
                  .map((sample, sIdx) => (
                    <RemediationGuideBox
                      key={`lguide-${sample.label || sIdx}`}
                      guide={getLinkRemediationGuide(
                        sample.label,
                        sample.url,
                        formatFindingLocation(sample, page.url),
                      )}
                    />
                  ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Detektor Perubahan Halaman */}
      <section className="sd-detector-section" aria-label="Temuan perubahan halaman">
        <div className="sd-detector-section__head">
          <h3 className="sd-detector-section__title">Perubahan halaman</h3>
          <StatusBadge status={defaceBadge.status}>{defaceBadge.label}</StatusBadge>
        </div>
        {defaceBadge.status === "failed" ? (
          <p className="sd-detector-section__empty">
            {page.defacementDetection?.error?.message || "Detektor perubahan halaman gagal memproses."}
          </p>
        ) : defaceFindings.length === 0 ? (
          <p className="sd-detector-section__empty">
            {defaceBadge.status === "pending"
              ? page.defacementDetection?.error?.code === "BASELINE_NOT_PROVIDED"
                ? "Pemeriksaan dilewati karena baseline belum tersedia."
                : "Pemeriksaan perubahan halaman dilewati."
              : "Tidak ada perbedaan judul, hash, atau pola peretasan."}
          </p>
        ) : (
          <dl className="sd-defacement-dl">
            {defaceFindings.map((finding, idx) => (
              <div key={`def-${idx}`} className="sd-defacement-item">
                <dt>{DEFACEMENT_TYPE_LABELS[finding.label] || finding.label}</dt>
                <dd>
                  <div>{finding.detail}</div>
                  <div style={{ marginTop: "6px" }}>
                    <LocationMetaCell
                      finding={finding}
                      pageUrl={page.url}
                      onInspectCode={onInspectCode ? (f) => onInspectCode(page, f) : null}
                    />
                  </div>
                  {finding.snippet && (
                    <div style={{ marginTop: "6px" }}>
                      <SnippetCell snippet={finding.snippet} keyword={finding.pattern} />
                    </div>
                  )}
                  {(finding.baselineValue || finding.currentValue || finding.pattern) && (
                    <div className="sd-defacement-diff">
                      {finding.baselineValue && <span>Baseline: {finding.baselineValue}</span>}
                      {finding.currentValue && <span>Saat ini: {finding.currentValue}</span>}
                      {finding.pattern && <span>Pola: {finding.pattern}</span>}
                    </div>
                  )}
                  {!exceptionInfo && (
                    <RemediationGuideBox
                      guide={getDefacementRemediationGuide(
                        finding.label,
                        formatFindingLocation(finding, page.url),
                      )}
                    />
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </div>
  );
}

export function ScanDetail({
  mode = "results",
  pages = [],
  batchResults = null,
  crawlSummary = null,
  sites = [],
  emailNotification = null,
  loading = false,
  error = "",
  onRetry,
  onNavigate,
  onBack,
  onExportPDF,
  onExportCSV,
  onResendEmail,
  exportingPdf = false,
  resendingEmail = false,
  feedback = null,
  onClearFeedback,
  onExceptionUpdated,
}) {
  const [pageFilter, setPageFilter] = useState("all");
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());
  const [codeViewerTarget, setCodeViewerTarget] = useState(null);
  const [exceptionTarget, setExceptionTarget] = useState(null);
  const [excForm, setExcForm] = useState({
    title: "",
    reason: "",
    uploaderUnit: "Diskominfotik",
    uploaderName: "",
    matchType: "exact",
  });
  const [excSaving, setExcSaving] = useState(false);
  const [excError, setExcError] = useState("");
  const [excSuccess, setExcSuccess] = useState("");
  const [localExceptions, setLocalExceptions] = useState({});

  const openExceptionModal = (page) => {
    setExcError("");
    setExcForm({
      title: page?.crawl?.title || "Konten Resmi Diskominfotik",
      reason: "Artikel/publikasi edukasi resmi yang diunggah oleh pihak Diskominfotik.",
      uploaderUnit: "Diskominfotik",
      uploaderName: "",
      matchType: "exact",
    });
    setExceptionTarget(page);
  };

  const handleSaveException = async (e) => {
    e.preventDefault();
    if (!exceptionTarget?.id) return;
    setExcSaving(true);
    setExcError("");
    try {
      const res = await markScanAsException(exceptionTarget.id, excForm);
      const info = res?.exceptionInfo || null;
      if (info) {
        setLocalExceptions((prev) => ({ ...prev, [exceptionTarget.id]: info }));
      }
      setExcSuccess(
        `Halaman ${exceptionTarget.url} berhasil ditandai sebagai Konten Resmi Diskominfotik (Pengecualian).`,
      );
      setExceptionTarget(null);
      if (onExceptionUpdated) onExceptionUpdated(res?.scan || null);
    } catch (err) {
      setExcError(err.message || "Gagal menyimpan pengecualian konten resmi.");
    } finally {
      setExcSaving(false);
    }
  };

  const hasBatch = Array.isArray(batchResults) && batchResults.length > 0;
  const allPages = useMemo(
    () =>
      (Array.isArray(pages) ? pages.filter(Boolean) : []).map((p) =>
        p.id && localExceptions[p.id] ? { ...p, exceptionInfo: localExceptions[p.id] } : p,
      ),
    [pages, localExceptions],
  );
  const primaryPage = allPages[0] || null;
  const primaryUrl = primaryPage?.url || batchResults?.[0]?.url || "";

  const matchedSite = useMemo(
    () => sites.find((s) => s.url === primaryUrl || (s.url && primaryUrl.startsWith(s.url))),
    [sites, primaryUrl],
  );

  const pageEvaluations = useMemo(
    () => allPages.map((p) => ({ page: p, evalResult: evaluatePageState(p) })),
    [allPages],
  );

  const failedEntries = useMemo(
    () => pageEvaluations.filter((e) => !e.evalResult.crawlSucceeded),
    [pageEvaluations],
  );

  const errorTypeCounts = useMemo(() => {
    const counts = {};
    for (const { evalResult } of failedEntries) {
      const label = evalResult.issues?.crawlError?.title || "Kendala Akses";
      counts[label] = (counts[label] || 0) + 1;
    }
    return Object.entries(counts);
  }, [failedEntries]);

  const pageTitle = hasBatch
    ? "Hasil pemindaian massal"
    : primaryPage
      ? matchedSite?.name || primaryPage?.crawl?.title || hostLabel(primaryUrl)
      : mode === "history"
        ? "Detail riwayat"
        : "Hasil terbaru";

  const pageDesc = primaryUrl ? (
    <span className="sd-header-url" title={primaryUrl}>
      {primaryUrl}
    </span>
  ) : mode === "history" ? (
    "Rincian hasil pemeriksaan historis."
  ) : (
    "Ringkasan indikasi dan bukti temuan pada pemindaian terbaru."
  );

  const backButton = onBack ? (
    <div className="sd-back-row">
      <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={onBack}>
        Kembali ke Riwayat
      </Button>
    </div>
  ) : null;

  if (loading) {
    return (
      <section className="sd-page" aria-label={pageTitle}>
        {backButton}
        <PageHeader title={pageTitle} description={pageDesc} />
        <Card padding="md">
          <Spinner label="Memuat detail pemindaian..." />
        </Card>
      </section>
    );
  }

  if (error) {
    return (
      <section className="sd-page" aria-label={pageTitle}>
        {backButton}
        <PageHeader title={pageTitle} description={pageDesc} />
        <Alert
          tone="danger"
          title="Gagal memuat detail hasil"
          action={
            onRetry && (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Coba lagi
              </Button>
            )
          }
        >
          {error}
        </Alert>
      </section>
    );
  }

  if (!hasBatch && allPages.length === 0) {
    return (
      <section className="sd-page" aria-label="Hasil terbaru">
        {backButton}
        <PageHeader
          title="Hasil terbaru"
          description="Ringkasan indikasi dan bukti temuan pada pemindaian terbaru."
        />
        <Card padding="md">
          <EmptyState
            icon={FileSearch}
            title="Belum ada hasil pemeriksaan terbaru."
            description="Jalankan pemindaian situs untuk melihat hasil analisis teks, tautan, dan perubahan halaman."
            action={
              onNavigate && (
                <Button variant="primary" onClick={() => onNavigate("pemeriksaan")}>
                  Mulai pemindaian
                </Button>
              )
            }
          />
        </Card>
      </section>
    );
  }

  // Hitung ringkasan keseluruhan halaman
  const indicatedPagesCount = pageEvaluations.filter((e) => e.evalResult.status === "indicated").length;
  const excludedPagesCount = pageEvaluations.filter((e) => e.evalResult.isExcluded).length;
  const cleanPagesCount = pageEvaluations.filter((e) => e.evalResult.status === "clean").length;
  const failedPagesCount = failedEntries.length;
  const warningPagesCount = pageEvaluations.filter(
    (e) => e.evalResult.crawlSucceeded && e.evalResult.issues?.hasTechnicalObstacles,
  ).length;
  const problemPages = pageEvaluations.filter(
    (e) => !e.evalResult.crawlSucceeded || e.evalResult.issues?.hasTechnicalObstacles,
  );

  let overallStatus = "clean";
  let overallLabel = "Bebas indikasi";
  if (indicatedPagesCount > 0 && failedPagesCount > 0) {
    overallStatus = "indicated";
    overallLabel = "Terindikasi & Terkendala";
  } else if (indicatedPagesCount > 0) {
    overallStatus = "indicated";
    overallLabel = "Terindikasi";
  } else if (excludedPagesCount > 0 && failedPagesCount === 0) {
    overallStatus = "clean";
    overallLabel = "Dikecualikan (Resmi Diskominfotik)";
  } else if (allPages.length > 0 && failedPagesCount === allPages.length) {
    overallStatus = "failed";
    overallLabel = "Gagal";
  } else if (failedPagesCount > 0) {
    overallStatus = "failed";
    overallLabel = `Sebagian gagal (${failedPagesCount} URL)`;
  } else if (warningPagesCount > 0) {
    overallStatus = "failed";
    overallLabel = "Terkendala";
  } else if (hasBatch && getBatchOutcome(batchResults) === "failed") {
    overallStatus = "failed";
    overallLabel = "Gagal";
  }

  const primaryScanId = primaryPage?.id || null;
  const resolvedEmailNotif = emailNotification || primaryPage?.emailNotification || null;
  const officerEmail = primaryPage?.officerEmail || resolvedEmailNotif?.recipient || "";
  const scanSource = primaryPage?.scanSource || "MANUAL";
  const httpText =
    primaryPage?.crawl?.success === false
      ? primaryPage?.crawl?.status
        ? `HTTP ${primaryPage.crawl.status} (Gagal)`
        : "Gagal terhubung"
      : `HTTP ${primaryPage?.crawl?.status ?? 200}`;

  // Evaluasi 3 detektor
  const textSummary = summarizeDetectorAcrossPages("Teks", allPages);
  const linkSummary = summarizeDetectorAcrossPages("Tautan", allPages);
  const defaceSummary = summarizeDetectorAcrossPages("Perubahan halaman", allPages);

  // Filter daftar halaman
  const filteredPages = pageEvaluations.filter(({ evalResult }) => {
    if (pageFilter === "indicated") return evalResult.status === "indicated";
    if (pageFilter === "clean") return evalResult.status === "clean";
    if (pageFilter === "issues") {
      return !evalResult.crawlSucceeded || evalResult.issues?.hasTechnicalObstacles;
    }
    return true;
  });

  const toggleExpanded = (key) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderEmailAlert = () => {
    if (!resolvedEmailNotif && !officerEmail) return null;
    const isSent =
      resolvedEmailNotif?.status === "sent" || resolvedEmailNotif?.notified === true;
    const isFailed =
      resolvedEmailNotif?.status === "failed" ||
      (resolvedEmailNotif &&
        resolvedEmailNotif.notified === false &&
        resolvedEmailNotif.reason !== "NO_INDICATIONS");
    const isNotConfigured = resolvedEmailNotif?.status === "not_configured";
    const errMsg = resolvedEmailNotif?.errorMessage || resolvedEmailNotif?.error;

    if (isSent) {
      return (
        <Alert tone="success" title="Notifikasi email terkirim">
          Laporan dikirim ke <strong>{resolvedEmailNotif.recipient || officerEmail}</strong>
          {resolvedEmailNotif.messageId ? ` · ID: ${resolvedEmailNotif.messageId}` : ""}
        </Alert>
      );
    }

    if (isFailed || isNotConfigured) {
      return (
        <Alert
          tone={isNotConfigured ? "warning" : "danger"}
          title={
            isNotConfigured
              ? "SMTP belum dikonfigurasi"
              : "Pengiriman notifikasi email gagal"
          }
          action={
            primaryScanId &&
            onResendEmail && (
              <Button
                variant="secondary"
                size="sm"
                loading={resendingEmail}
                onClick={() => onResendEmail(primaryScanId)}
              >
                Kirim ulang
              </Button>
            )
          }
        >
          {errMsg ||
            `Notifikasi ke ${resolvedEmailNotif?.recipient || officerEmail || "petugas"} belum dapat dikirim.`}
        </Alert>
      );
    }

    return (
      <Alert tone="info" title="Status notifikasi email">
        {officerEmail
          ? `Penerima notifikasi: ${officerEmail}`
          : "Tidak dikirim karena tidak ditemukan indikasi."}
      </Alert>
    );
  };

  const headerActions = (
    <div className="sd-header-actions">
      <Button
        variant="secondary"
        size="sm"
        icon={FileDown}
        loading={exportingPdf}
        onClick={onExportPDF}
      >
        Ekspor PDF
      </Button>
      <Menu
        label="Lainnya"
        trigger={
          <Button variant="secondary" size="sm" icon={MoreHorizontal}>
            Lainnya
          </Button>
        }
      >
        <MenuItem icon={Download} onSelect={onExportCSV}>
          Ekspor CSV
        </MenuItem>
        {onResendEmail && (
          <MenuItem
            icon={RotateCw}
            disabled={!primaryScanId || resendingEmail}
            onSelect={() => primaryScanId && onResendEmail(primaryScanId)}
          >
            Kirim ulang email
          </MenuItem>
        )}
      </Menu>
    </div>
  );

  return (
    <section
      className="sd-page"
      id={mode === "results" ? "hasil" : undefined}
      aria-label={mode === "history" ? "Detail riwayat pemindaian" : "Hasil pemeriksaan"}
    >
      {backButton}

      <PageHeader title={pageTitle} description={pageDesc} action={headerActions} />

      {feedback?.message && (
        <Alert tone={feedback.tone || "info"} onClose={onClearFeedback}>
          {feedback.message}
        </Alert>
      )}

      {excSuccess && (
        <Alert tone="info" title="Pengecualian Konten Resmi Tersimpan" onClose={() => setExcSuccess("")}>
          {excSuccess}
        </Alert>
      )}

      {excludedPagesCount > 0 && (
        <Alert
          tone="info"
          title={`${excludedPagesCount} halaman terdeteksi sebagai Konten Resmi Diskominfotik (Dikecualikan)`}
        >
          Meskipun sistem mendeteksi kata kunci indikator, halaman ini telah diverifikasi sebagai unggahan resmi instansi (bukan peretasan/susupan). Detail alasan dan unit pengunggah ditampilkan di dalam masing-masing halaman.
        </Alert>
      )}

      {/* 2. Baris Meta */}
      <Card padding="md" className="sd-meta-card">
        <dl className="sd-meta-grid">
          <div className="sd-meta-item">
            <dt className="sd-meta-label">Kesimpulan</dt>
            <dd className="sd-meta-value">
              <StatusBadge status={overallStatus}>{overallLabel}</StatusBadge>
            </dd>
          </div>
          <div className="sd-meta-item">
            <dt className="sd-meta-label">Waktu pemindaian</dt>
            <dd className="sd-meta-value">{formatTime(primaryPage?.scannedAt)}</dd>
          </div>
          <div className="sd-meta-item">
            <dt className="sd-meta-label">Sumber</dt>
            <dd className="sd-meta-value">
              <Badge tone={scanSource === "SCHEDULED" ? "info" : "neutral"}>
                {scanSource === "SCHEDULED" ? "Terjadwal" : "Manual"}
              </Badge>
            </dd>
          </div>
          <div className="sd-meta-item sd-meta-item--wide">
            <dt className="sd-meta-label">Petugas (Email Laporan)</dt>
            <dd className="sd-meta-value">
              {officerEmail || "—"}
              {primaryPage?.initiatedBy && (
                <div className="sd-meta-sub">
                  Akun pemicu: <code>{primaryPage.initiatedBy}</code>
                </div>
              )}
            </dd>
          </div>
          <div className="sd-meta-item">
            <dt className="sd-meta-label">Status HTTP</dt>
            <dd className="sd-meta-value sd-meta-value--mono">{httpText}</dd>
          </div>
          <div className="sd-meta-item">
            <dt className="sd-meta-label">Kedalaman</dt>
            <dd className="sd-meta-value sd-meta-value--mono">
              {primaryPage?.depth ?? 0}
            </dd>
          </div>
          <div className="sd-meta-item">
            <dt className="sd-meta-label">Jumlah halaman</dt>
            <dd className="sd-meta-value sd-meta-value--mono">
              {allPages.length} halaman
            </dd>
          </div>
        </dl>
      </Card>

      {/* 3. Umpan balik email & pemberitahuan lengkap kendala / eror website */}
      {renderEmailAlert()}

      {(problemPages.length > 0 || crawlSummary?.stoppedEarly) && (
        <div
          className="sd-error-report-card"
          role="alert"
          aria-label="Pemberitahuan Kendala dan Eror Website"
        >
          <div className="sd-error-report-head">
            <div className="sd-error-report-title-wrap">
              <ShieldAlert size={18} className="sd-error-report-icon" aria-hidden="true" />
              <div>
                <h2 className="sd-error-report-title">
                  Pemberitahuan Kendala &amp; Eror Website
                </h2>
                <p className="sd-error-report-subtitle">
                  {failedPagesCount > 0
                    ? `Ditemukan ${failedPagesCount} URL gagal diakses atau memiliki struktur bermasalah.`
                    : "Ditemukan kendala teknis/peringatan keamanan selama pemindaian."}
                  {warningPagesCount > 0 && failedPagesCount > 0
                    ? ` Selain itu terdapat ${warningPagesCount} URL dengan peringatan teknis/SSL.`
                    : ""}
                </p>
              </div>
            </div>
            <Badge tone={failedPagesCount > 0 ? "danger" : "warning"}>
              {problemPages.length} URL Bermasalah
            </Badge>
          </div>

          {crawlSummary?.stoppedEarly && (
            <div className="sd-error-stopped-note">
              <strong>Perayapan Dihentikan Dini:</strong>{" "}
              {crawlSummary.stopReason || "Pembatasan Server"}
              {crawlSummary.stopStatus ? ` (HTTP ${crawlSummary.stopStatus})` : ""}
              {crawlSummary.blockedBy ? ` · Diblokir oleh: ${crawlSummary.blockedBy}` : ""}
              {crawlSummary.retryAfter ? ` · Retry-After: ${crawlSummary.retryAfter}` : ""}
            </div>
          )}

          {errorTypeCounts.length > 0 && (
            <div className="sd-error-pills" aria-label="Ringkasan jenis kendala">
              {errorTypeCounts.map(([label, count]) => (
                <span key={label} className="sd-error-pill">
                  {label}: <strong>{count}</strong>
                </span>
              ))}
            </div>
          )}

          <ul className="sd-error-url-list">
            {problemPages.map(({ page, evalResult }, idx) => {
              const issues = evalResult.issues;
              const err = issues.crawlError;
              const statusTag = !evalResult.crawlSucceeded
                ? issues.httpStatus
                  ? `HTTP ${issues.httpStatus} · ${err?.code || "EROR"}`
                  : err?.code || "GAGAL"
                : issues.sslWarning
                  ? `SSL · ${issues.sslWarning.code || "PERINGATAN"}`
                  : issues.crawlWarnings[0]?.code || "KENDALA";

              return (
                <li key={page.id || `${page.url}-${idx}`} className="sd-error-url-item">
                  <div className="sd-error-url-item__top">
                    <span className="sd-error-url-code">{statusTag}</span>
                    <a
                      href={page.url}
                      target="_blank"
                      rel="noreferrer"
                      className="sd-error-url-link"
                      title={page.url}
                    >
                      {page.url}
                    </a>
                  </div>

                  {!evalResult.crawlSucceeded && err && (
                    <div className="sd-error-url-detail">
                      <div className="sd-error-url-heading">{err.title}</div>
                      <div className="sd-error-url-desc">
                        {`Penyebab: ${err.message}`}
                      </div>
                      {err.redirectTarget && (
                        <div className="sd-error-url-desc">
                          {`Tujuan pengalihan: ${err.redirectTarget}`}
                        </div>
                      )}
                      {err.recommendation && (
                        <div className="sd-error-url-rec">
                          {`Saran tindak lanjut: ${err.recommendation}`}
                        </div>
                      )}
                    </div>
                  )}

                  {evalResult.crawlSucceeded && issues.sslWarning && (
                    <div className="sd-error-url-detail">
                      <div className="sd-error-url-heading">
                        {issues.sslWarning.title || "Peringatan Keamanan SSL/TLS"}
                      </div>
                      <div className="sd-error-url-desc">
                        {`Peringatan SSL: ${issues.sslWarning.message}`}
                      </div>
                    </div>
                  )}

                  {issues.crawlWarnings.map((w, wIdx) => (
                    <div key={`${w.code}-${wIdx}`} className="sd-error-url-detail">
                      <div className="sd-error-url-heading">{w.title || w.code}</div>
                      <div className="sd-error-url-desc">
                        {`Keterangan: ${w.message}`}
                      </div>
                      {w.recommendation && (
                        <div className="sd-error-url-rec">
                          {`Saran tindak lanjut: ${w.recommendation}`}
                        </div>
                      )}
                    </div>
                  ))}

                  {issues.detectorFailures.map((df, dIdx) => (
                    <div key={`${df.code}-${dIdx}`} className="sd-error-url-detail">
                      <div className="sd-error-url-heading">
                        {df.detector} Gagal ({df.code})
                      </div>
                      <div className="sd-error-url-desc">
                        {`Kendala detektor: ${df.message}`}
                      </div>
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Ringkasan Batch Situs (bila pemindaian multi-situs) */}
      {hasBatch && (
        <Card padding="md">
          <div className="sd-batch-summary">
            <div>
              <strong>Ringkasan pemindaian massal</strong>
              <p className="sd-detector-card__desc">
                {batchResults.filter((r) => getSiteOutcome(r) === "success").length} dari{" "}
                {batchResults.length} situs selesai penuh.
              </p>
            </div>
            <StatusBadge
              status={
                getBatchOutcome(batchResults) === "success"
                  ? "clean"
                  : getBatchOutcome(batchResults) === "failed"
                    ? "failed"
                    : "pending"
              }
            >
              {batchStatusLabel(batchResults)}
            </StatusBadge>
          </div>
          <div className="sd-batch-list" style={{ marginTop: "var(--space-3)" }}>
            {batchResults.map((siteRes) => (
              <Card key={siteRes.siteId || siteRes.url} padding="md">
                <div className="sd-batch-summary">
                  <div>
                    <strong>{siteRes.siteName || siteRes.url}</strong>
                    <div className="sd-header-url" title={siteRes.url}>
                      {siteRes.url}
                    </div>
                  </div>
                  <StatusBadge status={siteStatusTone(siteRes)}>
                    {siteStatusLabel(siteRes)}
                  </StatusBadge>
                </div>
                {(siteRes.status === "failed" || !siteRes.result?.pages?.length) && (
                  <Alert tone="warning" style={{ marginTop: "var(--space-2)" }}>
                    {siteRes.error?.message || "Situs tidak dapat diakses atau perayapan gagal."}
                  </Alert>
                )}
              </Card>
            ))}
          </div>
        </Card>
      )}

      {/* 4. Ringkasan Tiga Detektor */}
      {allPages.length > 0 && (
        <div className="sd-detector-grid">
          {[
            { title: "Teks", Icon: FileSearch, summary: textSummary },
            { title: "Tautan", Icon: Globe2, summary: linkSummary },
            { title: "Perubahan halaman", Icon: GitCompare, summary: defaceSummary },
          ].map(({ title, Icon, summary }) => (
            <Card key={title} padding="md" className="sd-detector-card">
              <div>
                <div className="sd-detector-card__top">
                  <h2 className="sd-detector-card__title">
                    <Icon size={16} aria-hidden="true" />
                    {title}
                  </h2>
                  <StatusBadge status={summary.status}>{summary.label}</StatusBadge>
                </div>
                <p className="sd-detector-card__desc" style={{ marginTop: "var(--space-2)" }}>
                  {summary.sentence}
                </p>
              </div>
              <div className="sd-detector-card__count">{summary.count} temuan</div>
            </Card>
          ))}
        </div>
      )}

      {/* 5. Filter & Daftar Halaman (Disclosure per halaman) */}
      {allPages.length > 0 && (
        <div className="sd-pages-card">
          <div className="sd-pages-toolbar">
            <h2 className="sd-pages-toolbar__heading">Daftar halaman diperiksa</h2>
            <SegmentedControl
              size="sm"
              aria-label="Filter status halaman"
              value={pageFilter}
              onChange={setPageFilter}
              items={[
                {
                  value: "all",
                  label: (
                    <span className="sd-seg-label">
                      Semua <span className="sd-seg-count">({allPages.length})</span>
                    </span>
                  ),
                },
                ...(problemPages.length > 0
                  ? [
                      {
                        value: "issues",
                        label: (
                          <span className="sd-seg-label">
                            Bermasalah <span className="sd-seg-count">({problemPages.length})</span>
                          </span>
                        ),
                      },
                    ]
                  : []),
                {
                  value: "indicated",
                  label: (
                    <span className="sd-seg-label">
                      Terindikasi <span className="sd-seg-count">({indicatedPagesCount})</span>
                    </span>
                  ),
                },
                {
                  value: "clean",
                  label: (
                    <span className="sd-seg-label">
                      Bebas indikasi <span className="sd-seg-count">({cleanPagesCount})</span>
                    </span>
                  ),
                },
              ]}
            />
          </div>

          {filteredPages.length === 0 ? (
            <div style={{ padding: "var(--space-6)" }}>
              <EmptyState
                title="Tidak ada halaman pada filter ini"
                description="Pilih tab filter lain untuk melihat seluruh halaman yang diperiksa."
                action={
                  <Button variant="secondary" size="sm" onClick={() => setPageFilter("all")}>
                    Tampilkan semua
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="sd-pages-list">
              {filteredPages.map(({ page, evalResult }, idx) => {
                const pageKey = page.id || `${page.url}-${idx}`;
                const isExpanded = expandedKeys.has(pageKey);
                const httpCodeText = evalResult.crawlSucceeded
                  ? `HTTP ${page.crawl?.status ?? 200}`
                  : page.crawl?.status
                    ? `HTTP ${page.crawl.status} (Gagal)`
                    : "Gagal";

                return (
                  <div key={pageKey} className="sd-page-item">
                    <button
                      type="button"
                      className="sd-page-trigger"
                      aria-expanded={isExpanded}
                      onClick={() => toggleExpanded(pageKey)}
                    >
                      <span className="sd-page-trigger__left">
                        <span className="sd-page-trigger__chevron" aria-hidden="true">
                          {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </span>
                        <span className="sd-page-trigger__url" title={page.url}>
                          {page.url}
                        </span>
                      </span>
                      <span className="sd-page-trigger__meta">
                        <StatusBadge status={evalResult.status}>
                          {evalResult.label}
                        </StatusBadge>
                        <span className="sd-page-trigger__stat">{httpCodeText}</span>
                        <span className="sd-page-trigger__stat">
                          Kedalaman {page.depth ?? 0}
                        </span>
                        <span className="sd-page-trigger__stat">
                          {evalResult.totalFindings} temuan
                        </span>
                      </span>
                    </button>

                    {isExpanded && (
                      <PageFindingsContent
                        page={page}
                        onInspectCode={(p, f) => setCodeViewerTarget({ page: p, finding: f })}
                        onOpenExceptionModal={openExceptionModal}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 6. Catatan Kaki */}
      <p className="sd-footnote">
        Hasil merupakan indikasi berdasarkan aturan yang tersedia dan perlu ditinjau petugas.
      </p>

      {/* Modal Inspeksi Blok Kode & Baris HTML */}
      <CodeLineViewerModal
        open={Boolean(codeViewerTarget)}
        onClose={() => setCodeViewerTarget(null)}
        scanId={codeViewerTarget?.page?.id || null}
        pageUrl={codeViewerTarget?.page?.url || ""}
        finding={codeViewerTarget?.finding || null}
      />

      {/* Modal Tandai Konten Resmi Diskominfotik */}
      <Modal
        open={Boolean(exceptionTarget)}
        onClose={() => !excSaving && setExceptionTarget(null)}
        title="Tandai sebagai Konten Resmi Diskominfotik"
      >
        <form className="sd-exc-form" onSubmit={handleSaveException}>
          {excError && <Alert tone="danger">{excError}</Alert>}
          <p className="sd-exc-desc">
            Gunakan fitur ini jika halaman <strong>{exceptionTarget?.url}</strong> mengandung kata kunci terindikasi (seperti judi online, pornografi, atau penipuan) karena merupakan publikasi/edukasi resmi yang diunggah oleh Diskominfotik.
          </p>
          <Field label="Judul / Keterangan Konten Resmi" htmlFor="exc-title" required>
            <Input
              id="exc-title"
              value={excForm.title}
              onChange={(e) => setExcForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Contoh: Siaran Pers Edukasi Bahaya Judi Online"
              required
            />
          </Field>
          <Field label="Alasan Pengecualian" htmlFor="exc-reason" required>
            <Textarea
              id="exc-reason"
              rows={3}
              value={excForm.reason}
              onChange={(e) => setExcForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Jelaskan mengapa konten ini merupakan unggahan resmi yang aman..."
              required
            />
          </Field>
          <Field label="Unit Pengunggah" htmlFor="exc-unit">
            <Input
              id="exc-unit"
              value={excForm.uploaderUnit}
              onChange={(e) => setExcForm((p) => ({ ...p, uploaderUnit: e.target.value }))}
              placeholder="Diskominfotik / Bidang IKP"
            />
          </Field>
          <Field label="Nama Petugas Pengunggah (Opsional)" htmlFor="exc-uploader">
            <Input
              id="exc-uploader"
              value={excForm.uploaderName}
              onChange={(e) => setExcForm((p) => ({ ...p, uploaderName: e.target.value }))}
              placeholder="Nama pengunggah konten resmi"
            />
          </Field>
          <Field label="Cakupan URL" htmlFor="exc-match">
            <Select
              id="exc-match"
              value={excForm.matchType}
              onChange={(e) => setExcForm((p) => ({ ...p, matchType: e.target.value }))}
            >
              <option value="exact">Hanya URL ini (Exact Match)</option>
              <option value="prefix">Semua halaman di bawah URL ini (Prefix)</option>
            </Select>
          </Field>
          <div className="sd-exc-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={excSaving}
              onClick={() => setExceptionTarget(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" loading={excSaving} icon={ShieldCheck}>
              Simpan Pengecualian Resmi
            </Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}

export default ScanDetail;
