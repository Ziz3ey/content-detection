/**
 * Template dan formatter email notifikasi indikasi konten negatif & deteksi eror crawling.
 * Sesuai format standar surat peringatan keamanan sistem informasi pemerintah
 * Kabupaten Sumbawa.
 */
const { classifyCrawlIssue } = require("../utils/error-classifier");

const CATEGORY_NAMES = {
  gambling: "Judi Online (Gambling)",
  pornography: "Pornografi",
  fraud: "Penipuan / Phishing (Fraud)",
  suspicious_link: "Tautan Mencurigakan (Suspicious Link)",
  defacement: "Perubahan Halaman Tidak Sah (Defacement)",
  ssl_warning: "Peringatan Keamanan SSL/TLS (Koneksi Tidak Privat)",
};

function escapeHtml(str) {
  if (typeof str !== "string") return String(str ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function extractPagePath(urlStr) {
  if (!urlStr || typeof urlStr !== "string") return "/";
  try {
    const parsed = new URL(urlStr);
    return `${parsed.pathname || "/"}${parsed.search || ""}`;
  } catch {
    return urlStr;
  }
}

function buildLocationDisplay(location, pageUrl, charRange = null) {
  const path = location?.path || extractPagePath(location?.url || pageUrl);
  const parts = [];
  if (location?.section) parts.push(location.section);
  if (location?.selector) parts.push(`Elemen: ${location.selector}`);
  if (Number.isInteger(location?.line) && location.line > 0) {
    parts.push(`Baris HTML ${location.line}`);
  }
  if (charRange || location?.charRange) {
    parts.push(`Posisi karakter ${charRange || location.charRange}`);
  }
  const locationText = parts.length > 0 ? parts.join(" · ") : `Halaman ${path}`;
  return { path, locationText };
}

function highlightKeywordInHtml(snippet, keyword) {
  if (!snippet) return "";
  const safeSnippet = escapeHtml(snippet);
  if (!keyword) return safeSnippet;
  const safeKeyword = escapeHtml(String(keyword));
  const escapedRegex = safeKeyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    return safeSnippet.replace(
      new RegExp(`(${escapedRegex})`, "gi"),
      '<mark style="background-color: #fde68a; color: #78350f; font-weight: 700; padding: 0 3px; border-radius: 3px;">$1</mark>',
    );
  } catch {
    return safeSnippet;
  }
}

function formatWitaTime(dateString) {
  try {
    const d = dateString ? new Date(dateString) : new Date();
    if (Number.isNaN(d.getTime())) return String(dateString || "-");
    const formatted = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Makassar",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(d);
    return `${formatted} WITA`;
  } catch {
    return String(dateString || "-");
  }
}

function parseCrawlMetadata(page) {
  if (!page) return {};
  if (typeof page.crawlMetadata === "string") {
    try {
      return JSON.parse(page.crawlMetadata) || {};
    } catch {
      return {};
    }
  }
  return page.crawlMetadata && typeof page.crawlMetadata === "object"
    ? page.crawlMetadata
    : {};
}

/**
 * Menganalisis dan merangkum seluruh temuan indikasi konten negatif,
 * kendala crawling (404, 403, 500, timeout, HTML kosong/rusak, koneksi gagal),
 * serta peringatan teknis dari record pemindaian.
 */
function summarizeScanFindings(records = []) {
  const list = Array.isArray(records) ? records : [records];
  const indicatedPages = [];
  const errorPages = [];
  const warningPages = [];
  const detectorFailurePages = [];
  const categoryCounts = {};
  const errorCountsByType = {};
  let totalFindings = 0;

  for (const page of list) {
    if (!page) continue;
    const meta = parseCrawlMetadata(page);
    const httpStatus =
      typeof page.httpStatus === "number"
        ? page.httpStatus
        : typeof page.crawl?.status === "number"
          ? page.crawl.status
          : null;

    const isCrawlFailed =
      page.crawlStatus === "failed" ||
      page.status === "failed" ||
      page.crawl?.success === false ||
      (httpStatus !== null && httpStatus >= 400);

    // A. Deteksi kegagalan akses / crawling / struktur HTML rusak/kosong / HTTP 4xx-5xx
    if (isCrawlFailed) {
      const rawError = page.crawl?.error || meta.error || page.error || null;
      const classified = classifyCrawlIssue({
        error: rawError,
        httpStatus,
        url: page.url,
      });

      const typeLabel = classified.title;
      errorCountsByType[typeLabel] = (errorCountsByType[typeLabel] || 0) + 1;

      errorPages.push({
        id: page.id,
        url: page.url,
        title: page.title || null,
        scannedAt: page.scannedAt,
        scanSource: page.scanSource || "MANUAL",
        httpStatus: classified.httpStatus,
        errorCode: classified.code,
        category: classified.category,
        errorTitle: classified.title,
        explanation: classified.message,
        recommendation: classified.recommendation,
        severity: classified.severity,
        blockedBy: classified.blockedBy || null,
        redirectTarget: classified.redirectTarget || null,
      });
    }

    // B. Peringatan teknis non-fatal (Meta Refresh, Slow Response, Downgrade HTTPS->HTTP)
    const warnings = Array.isArray(page.crawlWarnings)
      ? page.crawlWarnings
      : Array.isArray(meta.warnings)
        ? meta.warnings
        : [];
    if (warnings.length > 0) {
      warningPages.push({
        id: page.id,
        url: page.url,
        scannedAt: page.scannedAt,
        warnings,
      });
    }

    // C. Kegagalan layanan detektor saat crawl berhasil
    if (!isCrawlFailed) {
      const failedDetectors = [];
      if (
        page.textDetectionStatus === "failed" ||
        page.textDetection?.success === false
      ) {
        failedDetectors.push({
          detector: "Deteksi Teks",
          code: page.textDetection?.error?.code || "TEXT_DETECTION_FAILED",
          message:
            page.textDetection?.error?.message ||
            "Detektor teks gagal menganalisis halaman.",
        });
      }
      if (
        page.linkDetectionStatus === "failed" ||
        page.linkDetection?.success === false
      ) {
        failedDetectors.push({
          detector: "Deteksi Tautan",
          code: page.linkDetection?.error?.code || "LINK_DETECTION_FAILED",
          message:
            page.linkDetection?.error?.message ||
            "Detektor tautan gagal menganalisis halaman.",
        });
      }
      const defaceErrCode = page.defacementDetection?.error?.code;
      if (
        (page.defacementDetectionStatus === "failed" ||
          page.defacementDetection?.success === false) &&
        defaceErrCode !== "BASELINE_NOT_PROVIDED" &&
        defaceErrCode !== "CRAWL_FAILED"
      ) {
        failedDetectors.push({
          detector: "Deteksi Defacement",
          code: defaceErrCode || "DEFACEMENT_DETECTION_FAILED",
          message:
            page.defacementDetection?.error?.message ||
            "Detektor perubahan halaman gagal menganalisis halaman.",
        });
      }

      if (failedDetectors.length > 0) {
        detectorFailurePages.push({
          id: page.id,
          url: page.url,
          scannedAt: page.scannedAt,
          failures: failedDetectors,
        });
      }
    }

    // D. Temuan Indikasi Konten Negatif & SSL
    const pageFindings = [];

    // 1. Text detection (Aho-Corasick matches)
    const textData = page.textDetection?.data;
    if (page.textDetection?.success === true && textData?.detected === true) {
      for (const cat of textData.categories || []) {
        const catLabel = CATEGORY_NAMES[cat.category] || cat.category;
        const matches = Array.isArray(cat.matches) ? cat.matches : [];
        if (matches.length > 0) {
          categoryCounts[catLabel] = (categoryCounts[catLabel] || 0) + matches.length;
          totalFindings += matches.length;
          for (const match of matches) {
            const charRange =
              typeof match?.start === "number" && typeof match?.end === "number"
                ? `${match.start}-${match.end}`
                : null;
            const locInfo = buildLocationDisplay(match?.location, page.url, charRange);
            pageFindings.push({
              category: catLabel,
              type: "Pencocokan Pola Teks (Aho-Corasick)",
              detail: match.pattern,
              keyword: match.pattern,
              snippet: match.snippet || match.context || null,
              pagePath: locInfo.path,
              locationText: locInfo.locationText,
            });
          }
        }
      }
    }

    // 2. Link detection
    const linkData = page.linkDetection?.data;
    if (page.linkDetection?.success === true && linkData?.detected === true) {
      const catLabel = CATEGORY_NAMES.suspicious_link;
      const links = Array.isArray(linkData.links) ? linkData.links : [];
      if (links.length > 0) {
        for (const link of links) {
          const indicators = Array.isArray(link.indicators) ? link.indicators : [];
          const locInfo = buildLocationDisplay(link.location, page.url);
          for (const ind of indicators) {
            categoryCounts[catLabel] = (categoryCounts[catLabel] || 0) + 1;
            totalFindings += 1;
            pageFindings.push({
              category: catLabel,
              type: ind.type || "Tautan Mencurigakan",
              detail: `${link.url} - ${ind.description || "Indikasi tautan mencurigakan"}`,
              anchorText: link.anchorText || null,
              pagePath: locInfo.path,
              locationText: locInfo.locationText,
            });
          }
        }
      } else if (Array.isArray(linkData.indicators)) {
        const locInfo = buildLocationDisplay(null, page.url);
        for (const ind of linkData.indicators) {
          categoryCounts[catLabel] = (categoryCounts[catLabel] || 0) + 1;
          totalFindings += 1;
          pageFindings.push({
            category: catLabel,
            type: ind.type || "Tautan Mencurigakan",
            detail: ind.description || "Indikasi tautan mencurigakan",
            pagePath: locInfo.path,
            locationText: locInfo.locationText,
          });
        }
      }
    }

    // 3. Defacement detection
    const defacementData = page.defacementDetection?.data;
    if (page.defacementDetection?.success === true && defacementData?.detected === true) {
      const catLabel = CATEGORY_NAMES.defacement;
      const indicators = Array.isArray(defacementData.indicators) ? defacementData.indicators : [];
      if (indicators.length > 0) {
        for (const ind of indicators) {
          categoryCounts[catLabel] = (categoryCounts[catLabel] || 0) + 1;
          totalFindings += 1;
          const locInfo = buildLocationDisplay(ind.location, page.url);
          pageFindings.push({
            category: catLabel,
            type: ind.type || "Perubahan Halaman",
            detail: ind.description || "Perubahan konten terdeteksi dibandingkan baseline",
            keyword: ind.pattern || null,
            snippet: ind.snippet || null,
            pagePath: locInfo.path,
            locationText: locInfo.locationText,
          });
        }
      }
    }

    // 4. SSL / TLS Security Warning
    const sslWarning =
      page.sslWarning ||
      page.crawl?.sslWarning ||
      meta.sslWarning ||
      null;

    if (sslWarning) {
      const catLabel = CATEGORY_NAMES.ssl_warning;
      categoryCounts[catLabel] = (categoryCounts[catLabel] || 0) + 1;
      totalFindings += 1;
      const locInfo = buildLocationDisplay(null, page.url);
      pageFindings.push({
        category: catLabel,
        type: sslWarning.title || "Peringatan Keamanan SSL/TLS",
        detail: `${sslWarning.message || sslWarning.code}${
          sslWarning.validTo ? ` (Masa berlaku: ${sslWarning.validTo})` : ""
        }`,
        pagePath: locInfo.path,
        locationText: `Koneksi HTTPS (${locInfo.path})`,
      });
    }

    if (pageFindings.length > 0) {
      indicatedPages.push({
        id: page.id,
        url: page.url,
        path: extractPagePath(page.url),
        title: page.title || "Tanpa Judul",
        scannedAt: page.scannedAt,
        scanSource: page.scanSource || "MANUAL",
        findings: pageFindings,
      });
    }
  }

  const hasIndication = indicatedPages.length > 0;
  const hasCrawlErrors = errorPages.length > 0;
  const hasWarnings = warningPages.length > 0;
  const hasDetectorFailures = detectorFailurePages.length > 0;
  const hasIssues =
    hasIndication || hasCrawlErrors || hasWarnings || hasDetectorFailures;

  return {
    hasIndication,
    totalFindings,
    categoryCounts,
    indicatedPages,
    hasCrawlErrors,
    totalCrawlErrors: errorPages.length,
    errorPages,
    errorCountsByType,
    hasWarnings,
    warningPages,
    hasDetectorFailures,
    detectorFailurePages,
    hasIssues,
  };
}

/**
 * Menghasilkan konten email profesional (HTML dan Plain Text).
 * Mendukung hasil terindikasi konten negatif, hasil eror/kendala crawling
 * (404, 403, 500, timeout, HTML kosong/rusak, koneksi gagal), peringatan teknis,
 * maupun hasil pemindaian benar-benar bersih.
 */
function buildScanCompletionEmail({
  siteName,
  startUrl,
  scannedAt,
  startedAt,
  completedAt,
  scanSource = "MANUAL",
  officerEmail = null,
  summary,
  totalPages = 0,
  crawlSummary = null,
}) {
  const targetHost = (() => {
    try {
      return new URL(startUrl).hostname;
    } catch {
      return startUrl || "Website Pemerintah";
    }
  })();

  const displayName = siteName || targetHost;
  const startTime = startedAt || scannedAt;
  const finishTime = completedAt || scannedAt || new Date().toISOString();
  const startFormatted = formatWitaTime(startTime);
  const finishFormatted = formatWitaTime(finishTime);
  const sourceLabel =
    scanSource === "SCHEDULED"
      ? "Pemeriksaan Terjadwal Otomatis"
      : "Pemeriksaan Mandiri Petugas";

  const hasIndication = Boolean(summary?.hasIndication);
  const hasCrawlErrors = Boolean(summary?.hasCrawlErrors);
  const hasWarnings = Boolean(summary?.hasWarnings);
  const hasDetectorFailures = Boolean(summary?.hasDetectorFailures);
  const errorPages = summary?.errorPages || [];
  const warningPages = summary?.warningPages || [];
  const detectorFailurePages = summary?.detectorFailurePages || [];
  const effectiveTotalPages = totalPages || summary?.indicatedPages?.length || errorPages.length || 1;
  const allPagesFailed = hasCrawlErrors && errorPages.length >= effectiveTotalPages;

  // Subjek, warna, & judul sesuai kondisi aktual
  let subject;
  let headerBgColor;
  let headerSubtitleColor;
  let bannerBgColor;
  let bannerBorderColor;
  let bannerTextColor;
  let bannerTitle;
  let bannerSubtitle;
  let statusBadgeText;
  let statusBadgeColor;

  if (hasIndication && hasCrawlErrors) {
    subject = `[PERINGATAN] Indikasi Konten & Kendala Akses/Eror Ditemukan: ${displayName}`;
    headerBgColor = "#991b1b";
    headerSubtitleColor = "#fecaca";
    bannerBgColor = "#fef2f2";
    bannerBorderColor = "#ef4444";
    bannerTextColor = "#991b1b";
    bannerTitle = "PERINGATAN: INDIKASI KONTEN & EROR CRAWLING TERDETEKSI";
    bannerSubtitle = `Ditemukan ${summary.totalFindings} indikasi pada ${summary.indicatedPages.length} halaman serta ${errorPages.length} URL gagal diakses/bermasalah.`;
    statusBadgeText = `TERINDIKASI & BERMASALAH (${errorPages.length} URL EROR)`;
    statusBadgeColor = "#b91c1c";
  } else if (hasIndication) {
    subject = `[PERINGATAN] Indikasi Konten Negatif Terdeteksi pada Website Pemerintah: ${displayName}`;
    headerBgColor = "#991b1b";
    headerSubtitleColor = "#fecaca";
    bannerBgColor = "#fef2f2";
    bannerBorderColor = "#ef4444";
    bannerTextColor = "#991b1b";
    bannerTitle = "PERINGATAN: INDIKASI KONTEN NEGATIF TERDETEKSI";
    bannerSubtitle = `Ditemukan ${summary.totalFindings} indikasi pada ${summary.indicatedPages.length} halaman yang diperiksa.`;
    statusBadgeText = "SELESAI (TERINDIKASI KONTEN NEGATIF)";
    statusBadgeColor = "#b91c1c";
  } else if (hasCrawlErrors) {
    subject = `[EROR CRAWLING] Website Bermasalah / Gagal Diakses: ${displayName}`;
    headerBgColor = allPagesFailed ? "#991b1b" : "#9a3412";
    headerSubtitleColor = allPagesFailed ? "#fecaca" : "#fed7aa";
    bannerBgColor = allPagesFailed ? "#fef2f2" : "#fff7ed";
    bannerBorderColor = allPagesFailed ? "#ef4444" : "#f97316";
    bannerTextColor = allPagesFailed ? "#991b1b" : "#9a3412";
    bannerTitle = allPagesFailed
      ? "PERINGATAN EROR: WEBSITE GAGAL DIAKSES SAAT CRAWLING"
      : "PERINGATAN: SEBAGIAN URL BERMASALAH / GAGAL DIAKSES";
    bannerSubtitle = `Ditemukan ${errorPages.length} dari ${effectiveTotalPages} URL mengalami eror atau kendala akses. Pemeriksaan konten tidak lengkap pada URL bermasalah.`;
    statusBadgeText = allPagesFailed
      ? "GAGAL DIAKSES (EROR CRAWLING)"
      : `SEBAGIAN BERMASALAH (${errorPages.length} URL EROR)`;
    statusBadgeColor = "#c2410c";
  } else if (hasWarnings || hasDetectorFailures) {
    subject = `[PERINGATAN TEKNIS] Kendala Teknis Terdeteksi pada Website: ${displayName}`;
    headerBgColor = "#92400e";
    headerSubtitleColor = "#fde68a";
    bannerBgColor = "#fffbeb";
    bannerBorderColor = "#f59e0b";
    bannerTextColor = "#92400e";
    bannerTitle = "PERINGATAN TEKNIS: KENDALA PADA PEMINDAIAN WEBSITE";
    bannerSubtitle = "Website dapat diakses, namun ditemukan peringatan teknis atau kegagalan layanan detektor yang perlu ditinjau.";
    statusBadgeText = "SELESAI DENGAN CATATAN KENDALA TEKNIS";
    statusBadgeColor = "#b45309";
  } else {
    subject = `Pemindaian Website Pemerintah Kabupaten Sumbawa Telah Selesai: ${displayName}`;
    headerBgColor = "#065f46";
    headerSubtitleColor = "#a7f3d0";
    bannerBgColor = "#f0fdf4";
    bannerBorderColor = "#10b981";
    bannerTextColor = "#065f46";
    bannerTitle = "PEMINDAIAN WEBSITE PEMERINTAH KABUPATEN SUMBAWA TELAH SELESAI";
    bannerSubtitle = `Pemeriksaan selesai. Tidak ditemukan indikasi konten negatif maupun eror pada ${effectiveTotalPages} halaman yang diperiksa.`;
    statusBadgeText = "SELESAI (BERSIH / TIDAK DITEMUKAN INDIKASI)";
    statusBadgeColor = "#047857";
  }

  // Kategori & breakdown baris (jika ada indikasi)
  const categoryRows = Object.entries(summary?.categoryCounts || {})
    .map(
      ([cat, count]) => `
      <tr>
        <td style="padding: 8px 12px; border-bottom: 1px solid #e5e7eb; font-weight: 500; color: #1f2937;">${escapeHtml(cat)}</td>
        <td style="padding: 8px 12px; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: 700; color: #b91c1c;">${count} temuan</td>
      </tr>`,
    )
    .join("");

  // Ringkasan jenis eror crawling
  const errorCategoryRows = Object.entries(summary?.errorCountsByType || {})
    .map(
      ([errType, count]) => `
      <tr>
        <td style="padding: 8px 12px; border-bottom: 1px solid #e5e7eb; font-weight: 500; color: #1f2937;">${escapeHtml(errType)}</td>
        <td style="padding: 8px 12px; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: 700; color: #c2410c;">${count} URL</td>
      </tr>`,
    )
    .join("");

  // Daftar halaman terindikasi beserta rincian lokasi & cuplikan temuan
  const pagesDetailHtml = (summary?.indicatedPages || [])
    .map(
      (p, idx) => `
      <div style="margin-top: 16px; padding: 14px; background: #ffffff; border: 1px solid #fecaca; border-left: 4px solid #dc2626; border-radius: 6px;">
        <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px;">
          <span style="font-size: 12px; font-weight: 700; color: #991b1b; text-transform: uppercase; letter-spacing: 0.5px;">
            Halaman Terindikasi #${idx + 1}
          </span>
          <span style="display: inline-block; padding: 2px 8px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 4px; font-size: 11px; font-family: monospace, Consolas, sans-serif; color: #991b1b;">
            Path: ${escapeHtml(p.path || extractPagePath(p.url))}
          </span>
        </div>
        <div style="font-size: 14px; font-weight: 600; color: #111827; word-break: break-all;">
          <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" style="color: #1d4ed8; text-decoration: none;">${escapeHtml(p.url)}</a>
        </div>
        ${p.title ? `<div style="font-size: 12px; color: #6b7280; margin-top: 2px;">Judul Halaman: ${escapeHtml(p.title)}</div>` : ""}

        <table style="width: 100%; margin-top: 12px; border-collapse: collapse; font-size: 13px; border: 1px solid #e5e7eb;">
          <thead>
            <tr style="background: #f9fafb; text-align: left; color: #374151;">
              <th style="padding: 8px 10px; border-bottom: 1px solid #e5e7eb; width: 28%;">Kategori &amp; Jenis</th>
              <th style="padding: 8px 10px; border-bottom: 1px solid #e5e7eb;">Detail, Lokasi Temuan &amp; Cuplikan</th>
            </tr>
          </thead>
          <tbody>
            ${p.findings
              .map(
                (f) => `
              <tr>
                <td style="padding: 10px; border-bottom: 1px solid #e5e7eb; vertical-align: top;">
                  <div style="display: inline-block; padding: 2px 7px; border-radius: 4px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; font-weight: 700; font-size: 11px;">
                    ${escapeHtml(f.category)}
                  </div>
                  <div style="margin-top: 4px; font-size: 11px; color: #4b5563;">
                    ${escapeHtml(f.type)}
                  </div>
                </td>
                <td style="padding: 10px; border-bottom: 1px solid #e5e7eb; vertical-align: top; color: #1f2937;">
                  <div style="font-family: monospace, Consolas, sans-serif; font-weight: 600; color: #111827; word-break: break-all;">
                    ${escapeHtml(f.detail)}
                  </div>
                  ${
                    f.anchorText
                      ? `<div style="margin-top: 4px; font-size: 12px; color: #374151;"><strong>Teks Tautan (Anchor):</strong> &ldquo;${escapeHtml(f.anchorText)}&rdquo;</div>`
                      : ""
                  }
                  <div style="margin-top: 6px; padding: 6px 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-left: 3px solid #dc2626; border-radius: 4px; font-size: 12px; color: #334155;">
                    <strong>Lokasi Temuan:</strong> ${escapeHtml(f.locationText || `Halaman ${p.path || p.url}`)}
                    ${f.pagePath ? `<div style="margin-top: 2px; font-family: monospace, Consolas, sans-serif; font-size: 11px; color: #64748b;">URL Path: ${escapeHtml(f.pagePath)}</div>` : ""}
                  </div>
                  ${
                    f.snippet
                      ? `<div style="margin-top: 6px; padding: 6px 8px; background: #fffbeb; border: 1px solid #fde68a; border-left: 3px solid #f59e0b; border-radius: 4px; font-size: 12px; color: #78350f; font-family: monospace, Consolas, sans-serif; word-break: break-word;">
                          <strong style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;">Cuplikan Konteks:</strong> ${highlightKeywordInHtml(f.snippet, f.keyword || f.detail)}
                        </div>`
                      : ""
                  }
                </td>
              </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>`,
    )
    .join("");

  // Daftar lengkap URL bermasalah beserta penjelasan spesifik penyebab eror
  const errorPagesHtml = errorPages
    .map((ep, idx) => {
      const statusBadge = ep.httpStatus
        ? `HTTP ${ep.httpStatus} · ${ep.errorCode}`
        : ep.errorCode;
      return `
      <div style="margin-top: 14px; padding: 14px; background: #fffaf5; border: 1px solid #fed7aa; border-left: 4px solid #ea580c; border-radius: 6px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <span style="font-size: 12px; font-weight: 700; color: #9a3412; text-transform: uppercase;">
            URL Bermasalah #${idx + 1} (${escapeHtml(statusBadge)})
          </span>
        </div>
        <div style="font-size: 13px; font-weight: 600; color: #111827; word-break: break-all; font-family: monospace, Consolas, sans-serif;">
          <a href="${escapeHtml(ep.url)}" target="_blank" rel="noopener noreferrer" style="color: #1d4ed8; text-decoration: none;">${escapeHtml(ep.url)}</a>
        </div>
        <div style="margin-top: 8px; font-size: 13px; font-weight: 700; color: #9a3412;">
          ${escapeHtml(ep.errorTitle)}
        </div>
        <div style="margin-top: 4px; font-size: 13px; color: #374151; line-height: 1.5;">
          <strong>Penyebab:</strong> ${escapeHtml(ep.explanation)}
        </div>
        ${
          ep.redirectTarget
            ? `<div style="margin-top: 4px; font-size: 12px; color: #4b5563; word-break: break-all;"><strong>Tujuan Redirect:</strong> <code>${escapeHtml(ep.redirectTarget)}</code></div>`
            : ""
        }
        ${
          ep.recommendation
            ? `<div style="margin-top: 6px; padding: 8px 10px; background: #ffffff; border: 1px solid #ffedd5; border-radius: 4px; font-size: 12px; color: #7c2d12;"><strong>Rekomendasi:</strong> ${escapeHtml(ep.recommendation)}</div>`
            : ""
        }
      </div>`;
    })
    .join("");

  // Kendala teknis non-fatal (warnings & detector failures)
  const technicalWarningsHtml =
    hasWarnings || hasDetectorFailures || crawlSummary?.stoppedEarly
      ? `
      <div style="margin-top: 22px; padding: 14px; background: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #f59e0b; border-radius: 6px;">
        <div style="font-size: 14px; font-weight: 700; color: #92400e; margin-bottom: 8px;">
          Kendala Teknis &amp; Peringatan Tambahan
        </div>
        ${
          crawlSummary?.stoppedEarly
            ? `<div style="font-size: 13px; color: #78350f; margin-bottom: 8px;">
                <strong>Perayapan Berhenti Dini:</strong> ${escapeHtml(crawlSummary.stopReason || "Dibatasi server")}${crawlSummary.stopStatus ? ` (HTTP ${crawlSummary.stopStatus})` : ""}${crawlSummary.blockedBy ? ` · Diblokir oleh: ${escapeHtml(crawlSummary.blockedBy)}` : ""}
              </div>`
            : ""
        }
        ${warningPages
          .map(
            (wp) => `
          <div style="margin-top: 8px; font-size: 13px; color: #78350f;">
            <div style="font-family: monospace, Consolas, sans-serif; word-break: break-all; font-weight: 600;">${escapeHtml(wp.url)}</div>
            <ul style="margin: 4px 0 0; padding-left: 18px;">
              ${wp.warnings
                .map(
                  (w) => `<li><strong>${escapeHtml(w.title || w.code)}:</strong> ${escapeHtml(w.message)}</li>`,
                )
                .join("")}
            </ul>
          </div>`,
          )
          .join("")}
        ${detectorFailurePages
          .map(
            (dfp) => `
          <div style="margin-top: 8px; font-size: 13px; color: #78350f;">
            <div style="font-family: monospace, Consolas, sans-serif; word-break: break-all; font-weight: 600;">${escapeHtml(dfp.url)}</div>
            <ul style="margin: 4px 0 0; padding-left: 18px;">
              ${dfp.failures
                .map(
                  (f) => `<li><strong>${escapeHtml(f.detector)} (${escapeHtml(f.code)}):</strong> ${escapeHtml(f.message)}</li>`,
                )
                .join("")}
            </ul>
          </div>`,
          )
          .join("")}
      </div>`
      : "";

  const isTrulyClean = !hasIndication && !hasCrawlErrors && !hasWarnings && !hasDetectorFailures;

  // Template HTML Email yang bersih, formal, dan responsif
  const html = `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937; line-height: 1.5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f3f4f6; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 660px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); border: 1px solid #e5e7eb;">
          
          <!-- Header Lembaga -->
          <tr>
            <td style="background-color: ${headerBgColor}; padding: 20px 24px; color: #ffffff;">
              <div style="font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; font-weight: 700; color: ${headerSubtitleColor};">
                PEMERINTAH KABUPATEN SUMBAWA
              </div>
              <h1 style="margin: 6px 0 0; font-size: 18px; font-weight: 700; line-height: 1.3;">
                Sistem Pemantauan, Deteksi Eror &amp; Indikasi Konten Negatif
              </h1>
              <div style="margin-top: 4px; font-size: 12px; color: ${headerSubtitleColor};">
                Algoritma Aho-Corasick &bull; Pemantauan Web Terintegrasi
              </div>
            </td>
          </tr>

          <!-- Banner Status -->
          <tr>
            <td style="background-color: ${bannerBgColor}; border-bottom: 2px solid ${bannerBorderColor}; padding: 14px 24px;">
              <table role="presentation" width="100%">
                <tr>
                  <td style="vertical-align: middle;">
                    <div style="font-size: 14px; font-weight: 700; color: ${bannerTextColor};">
                      ${escapeHtml(bannerTitle)}
                    </div>
                    <div style="font-size: 12px; color: #374151; margin-top: 2px;">
                      ${escapeHtml(bannerSubtitle)}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Konten -->
          <tr>
            <td style="padding: 24px;">
              <p style="margin-top: 0; font-size: 14px; color: #374151;">
                Yth. Petugas / Administrator Sistem Informasi Pemerintah Kabupaten Sumbawa,
              </p>
              <p style="font-size: 14px; color: #374151;">
                Melalui surat elektronik otomatis ini diberitahukan hasil pemindaian dan pemantauan website dengan rincian berikut:
              </p>

              <!-- Informasi Ringkasan Website & Petugas -->
              <table role="presentation" width="100%" style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 12px; font-size: 13px; margin: 16px 0;">
                <tr>
                  <td style="padding: 6px 10px; width: 38%; color: #6b7280; font-weight: 500;">Nama Website:</td>
                  <td style="padding: 6px 10px; color: #111827; font-weight: 600;">${escapeHtml(displayName)}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">URL Website:</td>
                  <td style="padding: 6px 10px; color: #1d4ed8; word-break: break-all;">
                    <a href="${escapeHtml(startUrl)}" target="_blank" rel="noopener noreferrer" style="color: #1d4ed8;">${escapeHtml(startUrl)}</a>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">Email Petugas:</td>
                  <td style="padding: 6px 10px; color: #111827; font-weight: 600;">${escapeHtml(officerEmail || "-")}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">Waktu Mulai:</td>
                  <td style="padding: 6px 10px; color: #111827;">${escapeHtml(startFormatted)}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">Waktu Selesai:</td>
                  <td style="padding: 6px 10px; color: #111827;">${escapeHtml(finishFormatted)}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">Metode Pemeriksaan:</td>
                  <td style="padding: 6px 10px; color: #111827;">${escapeHtml(sourceLabel)}</td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">Halaman Diperiksa:</td>
                  <td style="padding: 6px 10px; color: #111827; font-weight: 600;">${effectiveTotalPages} halaman</td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">URL Gagal / Eror:</td>
                  <td style="padding: 6px 10px; font-weight: 700; color: ${hasCrawlErrors ? "#c2410c" : "#111827"};">${errorPages.length} URL</td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">Jumlah Indikasi:</td>
                  <td style="padding: 6px 10px; font-weight: 700; color: ${hasIndication ? "#b91c1c" : statusBadgeColor};">${summary?.totalFindings || 0} indikasi</td>
                </tr>
                <tr>
                  <td style="padding: 6px 10px; color: #6b7280; font-weight: 500;">Status Pemindaian:</td>
                  <td style="padding: 6px 10px; font-weight: 700; color: ${statusBadgeColor};">${statusBadgeText}</td>
                </tr>
              </table>

              ${
                hasCrawlErrors
                  ? `
              <!-- Ringkasan & Daftar URL Bermasalah (Eror Crawling / HTTP / HTML / Timeout) -->
              <div style="margin-top: 20px;">
                <div style="font-size: 14px; font-weight: 700; color: #9a3412; margin-bottom: 8px;">
                  Ringkasan Jenis Eror &amp; Kendala Website
                </div>
                <table role="presentation" width="100%" style="border-collapse: collapse; font-size: 13px; border: 1px solid #fed7aa; border-radius: 6px;">
                  <thead>
                    <tr style="background-color: #fff7ed; color: #9a3412; font-weight: 600;">
                      <th style="padding: 8px 12px; text-align: left; border-bottom: 1px solid #fed7aa;">Jenis Kendala / Eror</th>
                      <th style="padding: 8px 12px; text-align: right; border-bottom: 1px solid #fed7aa;">Jumlah URL</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${errorCategoryRows}
                  </tbody>
                </table>
              </div>

              <div style="margin-top: 20px;">
                <div style="font-size: 14px; font-weight: 700; color: #111827;">
                  Daftar URL Bermasalah &amp; Penjelasan Penyebab Eror
                </div>
                ${errorPagesHtml}
              </div>
              `
                  : ""
              }

              ${technicalWarningsHtml}

              ${
                hasIndication
                  ? `
              <!-- Tabel Rekapitulasi Kategori -->
              <div style="margin-top: 20px;">
                <div style="font-size: 14px; font-weight: 700; color: #111827; margin-bottom: 8px;">
                  Ringkasan Kategori Indikasi yang Ditemukan
                </div>
                <table role="presentation" width="100%" style="border-collapse: collapse; font-size: 13px; border: 1px solid #e5e7eb; border-radius: 6px;">
                  <thead>
                    <tr style="background-color: #f3f4f6; color: #374151; font-weight: 600;">
                      <th style="padding: 8px 12px; text-align: left; border-bottom: 1px solid #e5e7eb;">Kategori Konten</th>
                      <th style="padding: 8px 12px; text-align: right; border-bottom: 1px solid #e5e7eb;">Jumlah Temuan</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${categoryRows}
                  </tbody>
                </table>
              </div>

              <!-- Rincian Tiap Halaman -->
              <div style="margin-top: 24px;">
                <div style="font-size: 14px; font-weight: 700; color: #111827;">
                  Rincian Halaman dan Hasil Deteksi
                </div>
                ${pagesDetailHtml}
              </div>

              <!-- Disclaimer Verifikasi Petugas -->
              <div style="margin-top: 24px; padding: 14px; background-color: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #f59e0b; border-radius: 6px; font-size: 12px; color: #92400e; line-height: 1.5;">
                <strong>Pemberitahuan Penting:</strong>
                <p style="margin: 4px 0 0;">
                  Informasi di atas merupakan hasil <strong>indikasi awal</strong> dari pencocokan pola algoritma Aho-Corasick dan inspeksi otomatis. Hasil ini memerlukan <strong>pemeriksaan manual serta konfirmasi langsung oleh petugas/administrator</strong> sebelum tindakan teknis lebih lanjut diambil.
                </p>
              </div>
              `
                  : isTrulyClean
                    ? `
              <!-- Hasil Bersih -->
              <div style="margin-top: 20px; padding: 16px; background-color: #f0fdf4; border: 1px solid #bbf7d0; border-left: 4px solid #10b981; border-radius: 6px; font-size: 13px; color: #166534; line-height: 1.5;">
                <strong>Status Keamanan Bersih:</strong>
                <p style="margin: 4px 0 0;">
                  Seluruh halaman yang berhasil diperiksa telah melalui verifikasi pencocokan pola teks algoritma Aho-Corasick (Judi Online, Pornografi, Penipuan/Phishing), deteksi tautan mencurigakan, dan analisis baseline defacement. <strong>Tidak ditemukan indikasi konten negatif maupun kendala akses pada situs ini.</strong>
                </p>
              </div>
              `
                    : ""
              }

              <!-- Petunjuk Dashboard -->
              <div style="margin-top: 20px; padding: 12px 14px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 12px; color: #475569;">
                <strong>Akses Informasi Lengkap:</strong>
                <p style="margin: 4px 0 0;">
                  Hasil lengkap pemindaian, daftar kendala situs, statistik riwayat, serta detail respons halaman tersedia pada <strong>Dashboard Sistem Pemantauan Web Pemerintah Kabupaten Sumbawa</strong>.
                </p>
              </div>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f9fafb; padding: 16px 24px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #6b7280; text-align: center;">
              <div>Sistem Pemantauan, Deteksi Eror &amp; Indikasi Konten Negatif &bull; Kabupaten Sumbawa</div>
              <div style="margin-top: 4px;">Pesan ini dikirimkan secara otomatis ke email petugas pemindaian. Harap tidak membalas email ini secara langsung.</div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  // Versi Text (Plain Text fallback)
  const plainCategoryText = hasIndication
    ? Object.entries(summary?.categoryCounts || {})
        .map(([cat, count]) => `  - ${cat}: ${count} temuan`)
        .join("\n")
    : "  - Tidak ada indikasi konten negatif";

  const plainErrorSummaryText = hasCrawlErrors
    ? Object.entries(summary?.errorCountsByType || {})
        .map(([errType, count]) => `  - ${errType}: ${count} URL`)
        .join("\n")
    : "  - Tidak ada eror crawling";

  const plainErrorPagesText = hasCrawlErrors
    ? errorPages
        .map((ep, idx) => {
          const statusStr = ep.httpStatus
            ? `HTTP ${ep.httpStatus} (${ep.errorCode})`
            : ep.errorCode;
          return [
            `URL Bermasalah #${idx + 1}: ${ep.url}`,
            `  * Status / Kode : ${statusStr}`,
            `  * Masalah       : ${ep.errorTitle}`,
            `  * Penyebab      : ${ep.explanation}`,
            ep.redirectTarget ? `  * Redirect ke   : ${ep.redirectTarget}` : null,
            ep.recommendation ? `  * Rekomendasi   : ${ep.recommendation}` : null,
          ]
            .filter(Boolean)
            .join("\n");
        })
        .join("\n\n")
    : "Tidak ada URL yang gagal diakses.";

  const plainWarningsText = [
    ...(crawlSummary?.stoppedEarly
      ? [
          `Perayapan Berhenti Dini: ${crawlSummary.stopReason || "-"}${
            crawlSummary.stopStatus ? ` (HTTP ${crawlSummary.stopStatus})` : ""
          }${crawlSummary.blockedBy ? ` [Diblokir oleh: ${crawlSummary.blockedBy}]` : ""}`,
        ]
      : []),
    ...warningPages.map(
      (wp) =>
        `${wp.url}:\n` +
        wp.warnings.map((w) => `  * [${w.code}] ${w.title}: ${w.message}`).join("\n"),
    ),
    ...detectorFailurePages.map(
      (dfp) =>
        `${dfp.url}:\n` +
        dfp.failures.map((f) => `  * [${f.detector} / ${f.code}] ${f.message}`).join("\n"),
    ),
  ].join("\n\n");

  const plainPagesText = hasIndication
    ? (summary?.indicatedPages || [])
        .map((p, idx) => {
          const findingsList = p.findings
            .map((f) => {
              const lines = [`    * [${f.category}] ${f.type}: ${f.detail}`];
              if (f.anchorText) {
                lines.push(`      Teks Link : "${f.anchorText}"`);
              }
              lines.push(`      Lokasi    : ${f.locationText || `Halaman ${p.path || p.url}`} (Path: ${f.pagePath || extractPagePath(p.url)})`);
              if (f.snippet) {
                lines.push(`      Cuplikan  : "${f.snippet}"`);
              }
              return lines.join("\n");
            })
            .join("\n");
          return `Halaman #${idx + 1}: ${p.url} (Path: ${p.path || extractPagePath(p.url)})\n${findingsList}`;
        })
        .join("\n\n")
    : isTrulyClean
      ? "Seluruh halaman bersih dari indikasi konten negatif."
      : "Tidak ada indikasi konten negatif pada halaman yang berhasil diakses.";

  const text = `
${bannerTitle}
Pemerintah Kabupaten Sumbawa - Sistem Pemantauan Web

Nama Website     : ${displayName}
URL Website      : ${startUrl}
Email Petugas    : ${officerEmail || "-"}
Waktu Mulai      : ${startFormatted}
Waktu Selesai    : ${finishFormatted}
Metode           : ${sourceLabel}
Halaman Diperiksa: ${effectiveTotalPages} halaman
URL Bermasalah   : ${errorPages.length} URL
Jumlah Indikasi  : ${summary?.totalFindings || 0} temuan
Status           : ${statusBadgeText}

${
  hasCrawlErrors
    ? `RINGKASAN JENIS EROR / KENDALA WEBSITE:
${plainErrorSummaryText}

DAFTAR URL BERMASALAH & PENJELASAN PENYEBAB EROR:
${plainErrorPagesText}

`
    : ""
}${
  plainWarningsText
    ? `KENDALA TEKNIS & PERINGATAN TAMBAHAN:
${plainWarningsText}

`
    : ""
}RINGKASAN KATEGORI INDIKASI:
${plainCategoryText}

RINCIAN TEMUAN PER HALAMAN:
${plainPagesText}

${
  hasIndication
    ? `PEMBERITAHUAN PENTING:
Hasil ini merupakan indikasi awal yang diperoleh dari pencocokan pola algoritma Aho-Corasick dan inspeksi otomatis. Hasil ini memerlukan pemeriksaan manual serta verifikasi langsung oleh petugas sebelum tindakan lebih lanjut dilakukan.`
    : isTrulyClean
      ? `STATUS KEAMANAN:
Seluruh halaman yang diperiksa telah lulus evaluasi deteksi teks Aho-Corasick, tautan mencurigakan, dan defacement.`
      : `TINDAK LANJUT KENDALA WEBSITE:
Harap segera periksa URL yang gagal diakses atau mengalami kendala teknis pada daftar di atas agar pemantauan keamanan situs dapat berjalan menyeluruh.`
}

INFORMASI LENGKAP:
Hasil lengkap pemindaian, daftar kendala situs, dan riwayat dapat diakses pada Dashboard Sistem Pemantauan Web Kabupaten Sumbawa.

---
Sistem Pemantauan, Deteksi Eror & Indikasi Konten Negatif Kabupaten Sumbawa
Email otomatis untuk petugas pemindaian, mohon tidak membalas langsung ke alamat ini.
`.trim();

  return {
    subject,
    html,
    text,
  };
}

function buildPasswordResetEmail({
  username,
  resetUrl,
  expiresInMinutes = 15,
  requestedAt = new Date().toISOString(),
}) {
  const formattedTime = formatWitaTime(requestedAt);
  const subject = "Permintaan Reset Kata Sandi - Sistem Pemantauan Web Pemkab Sumbawa";

  const html = `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937; line-height: 1.5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f3f4f6; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); border: 1px solid #e5e7eb;">
          <tr>
            <td style="background-color: #1e3a8a; padding: 20px 24px; color: #ffffff;">
              <div style="font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; font-weight: 700; color: #bfdbfe;">
                PEMERINTAH KABUPATEN SUMBAWA
              </div>
              <h1 style="margin: 6px 0 0; font-size: 18px; font-weight: 700; line-height: 1.3;">
                Reset Kata Sandi Akun Petugas
              </h1>
              <div style="margin-top: 4px; font-size: 12px; color: #bfdbfe;">
                Sistem Pemantauan &amp; Deteksi Konten Negatif &bull; CSIRT Dinas Kominfosandi
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding: 24px;">
              <p style="margin-top: 0; font-size: 14px; color: #374151;">
                Yth. <strong>${escapeHtml(username)}</strong>,
              </p>
              <p style="font-size: 14px; color: #374151;">
                Kami menerima permintaan untuk mengatur ulang kata sandi akun Anda pada Dashboard Sistem Pemantauan Web Pemerintah Kabupaten Sumbawa pada <strong>${escapeHtml(formattedTime)}</strong>.
              </p>
              <p style="font-size: 14px; color: #374151;">
                Silakan klik tombol di bawah ini untuk membuat kata sandi baru. Tautan ini hanya berlaku selama <strong>${escapeHtml(String(expiresInMinutes))} menit</strong> dan hanya dapat digunakan satu kali.
              </p>
              <div style="margin: 24px 0; text-align: center;">
                <a href="${escapeHtml(resetUrl)}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #1d4ed8; color: #ffffff; font-size: 14px; font-weight: 600; text-decoration: none; padding: 12px 24px; border-radius: 6px;">
                  Atur Ulang Kata Sandi
                </a>
              </div>
              <div style="padding: 12px 14px; background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; font-size: 12px; color: #4b5563; word-break: break-all;">
                <div style="font-weight: 600; margin-bottom: 4px; color: #374151;">Jika tombol tidak dapat diklik, salin tautan berikut ke peramban Anda:</div>
                <a href="${escapeHtml(resetUrl)}" style="color: #1d4ed8;">${escapeHtml(resetUrl)}</a>
              </div>
              <div style="margin-top: 20px; padding: 12px 14px; background-color: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #f59e0b; border-radius: 6px; font-size: 12px; color: #78350f;">
                <strong>Peringatan Keamanan:</strong> Jika Anda tidak merasa meminta pengaturan ulang kata sandi ini, abaikan email ini. Kata sandi akun Anda tidak akan berubah selama tautan di atas tidak digunakan.
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color: #f9fafb; border-top: 1px solid #e5e7eb; padding: 14px 24px; text-align: center; font-size: 11px; color: #6b7280;">
              Sistem Pemantauan &amp; Deteksi Konten Negatif Pemerintah Kabupaten Sumbawa<br>
              Email otomatis keamanan akun, mohon tidak membalas langsung ke alamat ini.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  const text = `
PEMERINTAH KABUPATEN SUMBAWA
Reset Kata Sandi Akun Petugas

Yth. ${username},

Kami menerima permintaan untuk mengatur ulang kata sandi akun Anda pada Dashboard Sistem Pemantauan Web Pemerintah Kabupaten Sumbawa (${formattedTime}).

Buka tautan berikut untuk membuat kata sandi baru (berlaku selama ${expiresInMinutes} menit dan hanya dapat digunakan satu kali):
${resetUrl}

PERINGATAN KEAMANAN:
Jika Anda tidak merasa meminta reset kata sandi, abaikan email ini. Kata sandi Anda tidak akan berubah.

---
Sistem Pemantauan Web Pemerintah Kabupaten Sumbawa
Email otomatis, mohon tidak membalas langsung ke alamat ini.
`.trim();

  return { subject, html, text };
}

function buildPasswordChangedEmail({
  username,
  changedAt = new Date().toISOString(),
}) {
  const formattedTime = formatWitaTime(changedAt);
  const subject = "Konfirmasi Perubahan Kata Sandi - Sistem Pemantauan Web Pemkab Sumbawa";

  const html = `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937; line-height: 1.5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f3f4f6; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); border: 1px solid #e5e7eb;">
          <tr>
            <td style="background-color: #065f46; padding: 20px 24px; color: #ffffff;">
              <div style="font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; font-weight: 700; color: #a7f3d0;">
                PEMERINTAH KABUPATEN SUMBAWA
              </div>
              <h1 style="margin: 6px 0 0; font-size: 18px; font-weight: 700; line-height: 1.3;">
                Kata Sandi Berhasil Diperbarui
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 24px;">
              <p style="margin-top: 0; font-size: 14px; color: #374151;">
                Yth. <strong>${escapeHtml(username)}</strong>,
              </p>
              <p style="font-size: 14px; color: #374151;">
                Kata sandi akun Anda pada Sistem Pemantauan Web Pemerintah Kabupaten Sumbawa telah berhasil diperbarui pada <strong>${escapeHtml(formattedTime)}</strong>. Seluruh sesi masuk sebelumnya telah diakhiri demi keamanan.
              </p>
              <div style="margin-top: 16px; padding: 12px 14px; background-color: #fef2f2; border: 1px solid #fecaca; border-left: 4px solid #dc2626; border-radius: 6px; font-size: 12px; color: #991b1b;">
                Jika Anda tidak melakukan perubahan ini, segera hubungi administrator sistem Dinas Kominfosandi Kabupaten Sumbawa.
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color: #f9fafb; border-top: 1px solid #e5e7eb; padding: 14px 24px; text-align: center; font-size: 11px; color: #6b7280;">
              Sistem Pemantauan &amp; Deteksi Konten Negatif Pemerintah Kabupaten Sumbawa
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

  const text = `
PEMERINTAH KABUPATEN SUMBAWA
Konfirmasi Perubahan Kata Sandi

Yth. ${username},

Kata sandi akun Anda pada Sistem Pemantauan Web Pemerintah Kabupaten Sumbawa telah berhasil diperbarui pada ${formattedTime}. Seluruh sesi masuk sebelumnya telah diakhiri demi keamanan.

Jika Anda tidak melakukan perubahan ini, segera hubungi administrator sistem Dinas Kominfosandi Kabupaten Sumbawa.
`.trim();

  return { subject, html, text };
}

module.exports = {
  buildScanCompletionEmail,
  buildScanAlertEmail: buildScanCompletionEmail,
  buildPasswordResetEmail,
  buildPasswordChangedEmail,
  formatWitaTime,
  summarizeScanFindings,
  CATEGORY_NAMES,
};
