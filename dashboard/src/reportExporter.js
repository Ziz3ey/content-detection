import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { pdfColors } from "./styles/tokens.js";
import { describeCrawlError, extractPageIssues } from "./pages/dashboard/scanHelpers.js";

function sanitizeFilename(name) {
  if (!name) return "situs";
  return name
    .replace(/^https?:\/\//i, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 50);
}

function formatDateIndo(dateStr) {
  if (!dateStr) return "-";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "full",
    timeStyle: "medium",
  }).format(date);
}

function formatDateShort(dateStr) {
  if (!dateStr) return new Date().toISOString().slice(0, 10);
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 10);
  return date.toISOString().slice(0, 10);
}

function parseCrawlMetadata(scan) {
  if (!scan?.crawlMetadata) return null;
  if (typeof scan.crawlMetadata === "object") return scan.crawlMetadata;
  try {
    return JSON.parse(scan.crawlMetadata);
  } catch {
    return null;
  }
}

function collectProblemEntries(page) {
  const entries = [];
  const issues = extractPageIssues(page);

  if (issues.isCrawlFailed && issues.crawlError) {
    entries.push({
      url: page?.url || "-",
      code:
        issues.httpStatus && issues.httpStatus >= 400
          ? `HTTP ${issues.httpStatus}`
          : issues.crawlError.code || (issues.httpStatus ? `HTTP ${issues.httpStatus}` : "EROR"),
      title: issues.crawlError.title,
      message: issues.crawlError.message,
      recommendation: issues.crawlError.recommendation,
      severity: issues.crawlError.severity || "high",
    });
  } else if (issues.hasTechnicalObstacles) {
    for (const warn of issues.crawlWarnings || []) {
      entries.push({
        url: warn.redirectTarget ? `${page?.url || "-"} -> ${warn.redirectTarget}` : page?.url || "-",
        code: warn.code || "WARNING",
        title: warn.title || "Peringatan Teknis",
        message: warn.message || "Kendala teknis terdeteksi saat perayapan.",
        recommendation: warn.recommendation || "Periksa konfigurasi server atau URL tujuan.",
        severity: warn.severity || "medium",
      });
    }
    if (issues.sslWarning) {
      entries.push({
        url: page?.url || "-",
        code: issues.sslWarning.code || "SSL_WARNING",
        title: issues.sslWarning.title || "Peringatan Sertifikat SSL",
        message: issues.sslWarning.message || "Sertifikat SSL bermasalah.",
        recommendation: "Periksa dan perbarui sertifikat SSL/TLS situs target.",
        severity: "high",
      });
    }
    for (const df of issues.detectorFailures || []) {
      entries.push({
        url: page?.url || "-",
        code: df.code || "DETECTOR_FAILED",
        title: `${df.detector} Gagal`,
        message: df.message || "Detektor gagal memproses halaman.",
        recommendation: "Periksa ulang layanan deteksi atau format halaman target.",
        severity: "medium",
      });
    }
  }

  return { issues, entries };
}

/**
 * Ekspor Laporan PDF Resmi Pemindaian Situs Web
 */
export function exportScanReportPDF({
  siteName,
  url,
  scanId,
  scannedAt,
  scanSource = "MANUAL",
  pages = [],
  crawlError = null,
}) {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = pageWidth - margin * 2;

  // Analisis statistik halaman dan kumpulkan seluruh URL bermasalah / kendala
  const totalPages = pages.length;
  let failedPages = 0;
  let warningPages = 0;
  let indicatedPages = 0;
  let cleanPages = 0;
  const problematicEntries = [];

  pages.forEach((page) => {
    const { issues, entries } = collectProblemEntries(page);
    if (entries.length > 0) {
      problematicEntries.push(...entries);
    }

    if (issues.isCrawlFailed) {
      failedPages++;
      return;
    }

    const hasText =
      page.textDetection?.success === true &&
      page.textDetection?.data?.detected === true;
    const hasDefacement =
      page.defacementDetection?.success === true &&
      page.defacementDetection?.data?.detected === true;
    const hasLink =
      page.linkDetection?.success === true &&
      page.linkDetection?.data?.detected === true;
    const hasSsl = Boolean(issues.sslWarning);

    if (hasText || hasDefacement || hasLink || hasSsl) {
      indicatedPages++;
    } else if (issues.hasTechnicalObstacles) {
      warningPages++;
    } else {
      cleanPages++;
    }
  });

  if (crawlError && problematicEntries.length === 0) {
    const info = describeCrawlError(crawlError, null);
    problematicEntries.push({
      url: url || "-",
      code: info.httpStatus ? `HTTP ${info.httpStatus}` : info.code,
      title: info.title,
      message: info.message,
      recommendation: info.recommendation,
      severity: info.severity,
    });
  }

  // Overall status label (pastikan kendala parsial atau peringatan TIDAK dilabeli AMAN)
  let overallStatus = "AMAN (TIDAK DITEMUKAN INDIKASI)";
  let overallColor = pdfColors.success;
  if (indicatedPages > 0 && failedPages > 0) {
    overallStatus = `TERINDIKASI (${indicatedPages} HAL.) & ${failedPages} HAL. GAGAL`;
    overallColor = pdfColors.danger;
  } else if (indicatedPages > 0) {
    overallStatus = `TERINDIKASI ANOMALI (${indicatedPages} HALAMAN)`;
    overallColor = pdfColors.danger;
  } else if (failedPages > 0) {
    overallStatus =
      totalPages === failedPages
        ? "TERKENDALA (PERAYAPAN GAGAL TOTAL)"
        : `TERKENDALA (${failedPages} HALAMAN GAGAL DIAKSES)`;
    overallColor = pdfColors.warning;
  } else if (warningPages > 0) {
    overallStatus = `TERKENDALA (${warningPages} HALAMAN PERINGATAN TEKNIS)`;
    overallColor = pdfColors.warning;
  }

  // HEADER KOP CSIRT
  // Top Banner
  doc.setFillColor(...pdfColors.headerBg);
  doc.rect(0, 0, pageWidth, 75, "F");

  // Accent Line
  doc.setFillColor(...pdfColors.accentLine);
  doc.rect(0, 75, pageWidth, 4, "F");

  // Kop Text
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("PEMERINTAH KABUPATEN SUMBAWA", margin, 28);

  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...pdfColors.headerSubtext);
  doc.text("TIM TANGGAP INSIDEN SIBER (CSIRT) • SISTEM CONTENT DETECTION", margin, 42);
  doc.text("Pemantauan Integritas Web, Deteksi Defacement & Konten Negatif", margin, 55);

  let curY = 105;

  // Title Document
  doc.setTextColor(...pdfColors.textMain);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("LAPORAN HASIL PEMINDAIAN SITUS WEB", margin, curY);

  curY += 16;
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...pdfColors.textMuted);
  doc.text(
    `Nomor Dokumen: CD-REP-${scanId ? scanId.slice(0, 16) : Date.now()} | Dibuat: ${formatDateIndo(new Date().toISOString())}`,
    margin,
    curY,
  );

  curY += 18;

  // SEKSI 1: IDENTITAS LAPORAN
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin },
    theme: "plain",
    styles: { fontSize: 9, cellPadding: 4, textColor: pdfColors.textSecondary },
    columnStyles: {
      0: { fontStyle: "bold", width: 140, textColor: pdfColors.textMuted },
      1: { width: 10 },
      2: { textColor: pdfColors.textMain },
    },
    body: [
      ["Nama Sasaran / Instansi", ":", siteName || "Pemeriksaan Sasaran Langsung"],
      ["URL Situs Sasaran", ":", url || "-"],
      ["Waktu Pemindaian", ":", formatDateIndo(scannedAt)],
      ["Jenis Pemeriksaan", ":", scanSource === "SCHEDULED" ? "Terjadwal Otomatis (Rutin)" : "Manual (Analisis Langsung)"],
      ["Status Keseluruhan", ":", overallStatus],
    ],
  });

  curY = doc.lastAutoTable.finalY + 14;

  // SEKSI 2: KARTU RINGKASAN STATISTIK
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...pdfColors.textMain);
  doc.text("Ringkasan Hasil Pemeriksaan", margin, curY);
  curY += 10;

  const cardWidth = (contentWidth - 30) / 4;
  const cardHeight = 44;

  const summaryCards = [
    { label: "Total Halaman", value: String(totalPages), color: pdfColors.primary },
    { label: "Terindikasi", value: String(indicatedPages), color: pdfColors.danger },
    { label: "Bebas Indikasi", value: String(cleanPages), color: pdfColors.success },
    { label: "Gagal / Kendala", value: String(failedPages + warningPages), color: pdfColors.warning },
  ];

  summaryCards.forEach((c, idx) => {
    const cardX = margin + idx * (cardWidth + 10);
    doc.setFillColor(...pdfColors.cardBg);
    doc.setDrawColor(...pdfColors.border);
    doc.roundedRect(cardX, curY, cardWidth, cardHeight, 4, 4, "FD");

    // Top color strip
    doc.setFillColor(...c.color);
    doc.rect(cardX, curY, cardWidth, 3, "F");

    // Value
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(...c.color);
    doc.text(c.value, cardX + 10, curY + 22);

    // Label
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...pdfColors.textMuted);
    doc.text(c.label, cardX + 10, curY + 36);
  });

  curY += cardHeight + 18;

  // SEKSI 3: TABEL DETAIL HASIL PER HALAMAN
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...pdfColors.textMain);
  doc.text("Rincian Hasil Pemeriksaan Per Halaman", margin, curY);
  curY += 8;

  const tableRows = pages.map((page, index) => {
    const issues = extractPageIssues(page);
    const isCrawlFailed = issues.isCrawlFailed;

    const httpCode = issues.httpStatus || (isCrawlFailed ? "ERR" : "200");
    const depth = page.depth ?? page.crawl?.depth ?? 0;

    // Deteksi Teks
    let textStatus = "—";
    if (page.textDetection?.success === true) {
      if (page.textDetection?.data?.detected) {
        const cats = (page.textDetection.data.categories || [])
          .map((c) => c.category)
          .join(", ");
        textStatus = `Indikasi: ${cats || "Terdeteksi"}`;
      } else {
        textStatus = "Bebas";
      }
    } else if (page.textDetectionStatus === "skipped") {
      textStatus = "Dilewati";
    } else if (page.textDetection?.success === false) {
      textStatus = "Gagal";
    }

    // Deteksi Defacement
    let defaceStatus = "—";
    if (page.defacementDetection?.success === true) {
      defaceStatus = page.defacementDetection?.data?.detected
        ? "Perubahan Terdeteksi"
        : "Cocok Baseline";
    } else if (page.defacementDetectionStatus === "skipped") {
      defaceStatus = "Dilewati (No Baseline)";
    } else if (page.defacementDetection?.success === false) {
      defaceStatus = "Gagal";
    }

    // Deteksi Tautan
    let linkStatus = "—";
    if (page.linkDetection?.success === true) {
      linkStatus = page.linkDetection?.data?.detected
        ? "Tautan Mencurigakan"
        : "Bebas";
    } else if (page.linkDetectionStatus === "skipped") {
      linkStatus = "Dilewati";
    } else if (page.linkDetection?.success === false) {
      linkStatus = "Gagal";
    }

    // Kesimpulan status
    const sslWarn = issues.sslWarning;
    let outcome = "BEBAS";
    if (isCrawlFailed) {
      const codePrefix = issues.httpStatus
        ? `HTTP ${issues.httpStatus} - `
        : issues.crawlError?.code
          ? `${issues.crawlError.code} - `
          : "";
      const errTitle = issues.crawlError?.title || issues.crawlError?.message || "Gagal Crawl";
      outcome = `KENDALA CRAWL: ${codePrefix}${errTitle}`.slice(0, 68);
    } else if (
      textStatus.startsWith("Indikasi") ||
      defaceStatus.includes("Perubahan") ||
      linkStatus.includes("Mencurigakan")
    ) {
      outcome = sslWarn ? "TERINDIKASI & SSL" : "TERINDIKASI";
    } else if (sslWarn) {
      outcome = "PERINGATAN SSL";
    } else if (issues.hasTechnicalObstacles) {
      outcome = `KENDALA TEKNIS: ${(
        issues.crawlWarnings[0]?.title ||
        issues.detectorFailures[0]?.detector ||
        "Peringatan"
      ).slice(0, 42)}`;
    }

    return [
      String(index + 1),
      page.url,
      `HTTP ${httpCode}\nDepth ${depth}`,
      textStatus,
      defaceStatus,
      linkStatus,
      outcome,
    ];
  });

  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin },
    head: [
      ["No", "URL Halaman", "Crawl", "Teks", "Defacement", "Tautan", "Kesimpulan"],
    ],
    body: tableRows,
    theme: "striped",
    headStyles: {
      fillColor: pdfColors.headerBg,
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: "bold",
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 4,
      textColor: pdfColors.textSecondary,
      overflow: "linebreak",
    },
    columnStyles: {
      0: { width: 22, halign: "center" },
      1: { width: 140 },
      2: { width: 55, halign: "center" },
      3: { width: 68 },
      4: { width: 68 },
      5: { width: 68 },
      6: { width: 85 },
    },
    didParseCell: (data) => {
      if (data.section === "body" && data.column.index === 6) {
        if (data.cell.raw.startsWith("TERINDIKASI") || data.cell.raw.startsWith("PERINGATAN SSL")) {
          data.cell.styles.textColor = pdfColors.danger;
          data.cell.styles.fontStyle = "bold";
        } else if (data.cell.raw.startsWith("KENDALA")) {
          data.cell.styles.textColor = pdfColors.warning;
          data.cell.styles.fontStyle = "bold";
        } else if (data.cell.raw === "BEBAS") {
          data.cell.styles.textColor = pdfColors.success;
        }
      }
    },
  });

  curY = doc.lastAutoTable.finalY + 16;

  // Jika posisi terlalu dekat dengan batas bawah, tambahkan halaman baru untuk kesimpulan
  if (curY > pageHeight - 160) {
    doc.addPage();
    curY = 50;
  }

  // SEKSI 4: DAFTAR URL BERMASALAH, KENDALA, DAN KESIMPULAN
  if (problematicEntries.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...pdfColors.danger);
    doc.text(
      `Daftar URL Bermasalah & Penjelasan Penyebab Eror (${problematicEntries.length})`,
      margin,
      curY,
    );
    curY += 8;

    const errorRows = problematicEntries.map((entry, idx) => [
      String(idx + 1),
      entry.url,
      entry.code,
      `${entry.title}\n${entry.message}`,
      entry.recommendation || "-",
    ]);

    autoTable(doc, {
      startY: curY,
      margin: { left: margin, right: margin },
      head: [
        ["No", "URL Bermasalah", "Kode / HTTP", "Penyebab Spesifik", "Saran Penanganan"],
      ],
      body: errorRows,
      theme: "grid",
      headStyles: {
        fillColor: pdfColors.danger,
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: "bold",
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 4,
        textColor: pdfColors.textSecondary,
        overflow: "linebreak",
      },
      columnStyles: {
        0: { width: 22, halign: "center" },
        1: { width: 135 },
        2: { width: 62, halign: "center" },
        3: { width: 175 },
        4: { width: 120 },
      },
    });

    curY = doc.lastAutoTable.finalY + 16;
    if (curY > pageHeight - 130) {
      doc.addPage();
      curY = 50;
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...pdfColors.textMain);
  doc.text("Kesimpulan & Catatan Verifikasi Analis", margin, curY);
  curY += 12;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...pdfColors.textSecondary);
  const noteLines = doc.splitTextToSize(
    "1. Pemindaian dilakukan secara otomatis menggunakan algoritma pencocokan pola Aho-Corasick untuk deteksi kata kunci negatif, analisis tautan berbasis heuristik, serta perbandingan struktur DOM baseline.\n" +
      "2. Temuan berstatus 'TERINDIKASI' merupakan indikasi awal yang memerlukan tinjauan faktual dan verifikasi kontekstual oleh Administrator/CSIRT sebelum langkah tindak lanjut diambil.\n" +
      "3. Laporan ini sah dan dihasilkan langsung dari database monitoring Content Detection Pemerintah Kabupaten Sumbawa.",
    contentWidth,
  );
  doc.text(noteLines, margin, curY);

  curY += noteLines.length * 11 + 20;

  // Tanda Tangan / Verifikasi
  const sigX = pageWidth - margin - 180;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...pdfColors.textSecondary);
  doc.text("Sumbawa Besar, " + formatDateShort(scannedAt), sigX, curY);
  doc.text("Tim Tanggap Insiden Siber (CSIRT)", sigX, curY + 12);
  doc.setFont("helvetica", "bold");
  doc.text("Pemerintah Kabupaten Sumbawa", sigX, curY + 24);

  // FOOTER PADA SETIAP HALAMAN
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...pdfColors.textMuted);
    doc.text(
      "Dokumen Resmi • Content Detection CSIRT Kabupaten Sumbawa | Rahasia & Terbatas",
      margin,
      pageHeight - 20,
    );
    doc.text(
      `Halaman ${i} dari ${pageCount}`,
      pageWidth - margin - 60,
      pageHeight - 20,
    );
  }

  // Unduh dokumen
  const cleanSite = sanitizeFilename(siteName || url);
  const dateStr = formatDateShort(scannedAt);
  doc.save(`Laporan_Scan_${cleanSite}_${dateStr}.pdf`);
}

/**
 * Ekspor Detail Hasil Scan ke CSV (kompatibel Microsoft Excel)
 */
export function exportScanDetailToCSV({
  siteName,
  url,
  scannedAt,
  pages = [],
}) {
  const headers = [
    "No",
    "URL Halaman",
    "Judul Halaman",
    "Waktu Periksa",
    "Status Crawl",
    "HTTP Status",
    "Kedalaman",
    "Deteksi Teks",
    "Pola Teks Terdeteksi",
    "Lokasi Temuan",
    "Deteksi Defacement",
    "Deteksi Tautan",
    "Status Akhir",
    "Kendala / Error",
  ];

  const rows = pages.map((page, index) => {
    const { issues, entries } = collectProblemEntries(page);
    const isCrawlFailed = issues.isCrawlFailed;
    const httpCode = issues.httpStatus || (isCrawlFailed ? "ERR" : "200");
    const depth = page.depth ?? page.crawl?.depth ?? 0;
    const title = page.crawl?.title || page.title || "-";

    // Text patterns & locations
    let textStatus = "BEBAS";
    let textPatterns = "-";
    const locationNotes = [];
    if (page.textDetection?.success === true) {
      if (page.textDetection?.data?.detected) {
        textStatus = "TERINDIKASI";
        const matches = (page.textDetection.data.categories || []).flatMap((c) => c.matches || []);
        const pats = matches.map((m) => m.pattern).filter(Boolean);
        textPatterns = pats.join(" | ") || "Pola cocok";
        for (const m of matches) {
          if (m.location?.label) {
            locationNotes.push(`[Teks: ${m.pattern}] ${m.location.label}`);
          } else if (typeof m.start === "number" && typeof m.end === "number") {
            locationNotes.push(`[Teks: ${m.pattern}] Karakter ${m.start}-${m.end}`);
          }
        }
      }
    } else if (page.textDetectionStatus === "skipped") {
      textStatus = "DILEWATI";
    } else if (page.textDetection?.success === false) {
      textStatus = "GAGAL";
    }

    // Defacement
    let defaceStatus = "BEBAS";
    if (page.defacementDetection?.success === true) {
      defaceStatus = page.defacementDetection?.data?.detected
        ? "PERUBAHAN TERDETEKSI"
        : "COCOK BASELINE";
      if (page.defacementDetection?.data?.detected) {
        for (const ind of page.defacementDetection.data.indicators || []) {
          if (ind.location?.label) {
            locationNotes.push(`[Defacement: ${ind.type}] ${ind.location.label}`);
          }
        }
      }
    } else if (page.defacementDetectionStatus === "skipped") {
      defaceStatus = "DILEWATI (TANPA BASELINE)";
    } else if (page.defacementDetection?.success === false) {
      defaceStatus = "GAGAL";
    }

    // Link
    let linkStatus = "BEBAS";
    if (page.linkDetection?.success === true) {
      linkStatus = page.linkDetection?.data?.detected
        ? "TAUTAN MENCURIGAKAN"
        : "BEBAS";
      if (page.linkDetection?.data?.detected) {
        for (const lnk of page.linkDetection.data.links || []) {
          if (lnk.location?.label) {
            locationNotes.push(`[Tautan: ${lnk.url}] ${lnk.location.label}`);
          }
        }
      }
    } else if (page.linkDetectionStatus === "skipped") {
      linkStatus = "DILEWATI";
    } else if (page.linkDetection?.success === false) {
      linkStatus = "GAGAL";
    }

    const locationDetail = locationNotes.join(" | ") || "-";

    const sslWarn = issues.sslWarning;
    const detailSummary = entries
      .map((e) => `[${e.code}] ${e.title}: ${e.message} (Saran: ${e.recommendation})`)
      .join(" | ");
    let finalOutcome = "BEBAS";
    let errorDetail = detailSummary || "-";
    if (isCrawlFailed) {
      const failTag =
        issues.httpStatus && issues.httpStatus >= 400
          ? `HTTP ${issues.httpStatus}`
          : issues.crawlError?.code;
      finalOutcome = failTag ? `GAGAL (${failTag})` : "GAGAL CRAWL";
      if (!detailSummary) {
        errorDetail =
          typeof page.crawl?.error === "string"
            ? page.crawl.error
            : page.crawl?.error?.message || "Perayapan gagal.";
      }
    } else if (
      textStatus === "TERINDIKASI" ||
      defaceStatus === "PERUBAHAN TERDETEKSI" ||
      linkStatus === "TAUTAN MENCURIGAKAN"
    ) {
      finalOutcome = sslWarn
        ? "TERINDIKASI & PERINGATAN SSL"
        : "TERINDIKASI KONTEN NEGATIF";
    } else if (sslWarn) {
      finalOutcome = "PERINGATAN KEAMANAN SSL";
    } else if (issues.hasTechnicalObstacles) {
      finalOutcome = "TERKENDALA (PERINGATAN / DETEKTOR GAGAL)";
    }

    return [
      String(index + 1),
      page.url,
      title,
      scannedAt || new Date().toISOString(),
      isCrawlFailed ? "GAGAL" : "BERHASIL",
      String(httpCode),
      String(depth),
      textStatus,
      textPatterns,
      locationDetail,
      defaceStatus,
      linkStatus,
      finalOutcome,
      errorDetail,
    ];
  });

  const csvContent = [headers, ...rows]
    .map((row) =>
      row
        .map((cell) => `"${String(cell).replace(/"/g, '""').replace(/\r?\n/g, " ")}"`)
        .join(","),
    )
    .join("\r\n");

  // UTF-8 BOM untuk Microsoft Excel
  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const urlObj = URL.createObjectURL(blob);
  const cleanSite = sanitizeFilename(siteName || url);
  const link = document.createElement("a");
  link.href = urlObj;
  link.download = `Data_Scan_${cleanSite}_${formatDateShort(scannedAt)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(urlObj);
}

/**
 * Ekspor Rekap Riwayat Pemindaian ke CSV (kompatibel Microsoft Excel)
 */
export function exportHistoryListToCSV(historyList = [], sites = []) {
  const headers = [
    "No",
    "ID Scan",
    "Nama Situs / Instansi",
    "URL Situs",
    "Sumber",
    "Waktu Pemindaian",
    "Status Perayapan",
    "HTTP Code",
    "Deteksi Teks",
    "Perubahan Halaman",
    "Deteksi Tautan",
    "Status Akhir",
    "Catatan Kendala",
  ];

  const rows = historyList.map((scan, index) => {
    const matchedSite = sites.find((s) => s.url === scan.url);
    const displayName = matchedSite?.name || scan.title || scan.url;
    const isScheduled = scan.scanSource === "SCHEDULED";
    const meta = parseCrawlMetadata(scan);
    const normalizedScan = meta ? { ...scan, crawlMetadata: meta } : scan;
    const { issues, entries } = collectProblemEntries(normalizedScan);
    const sslWarn = issues.sslWarning;

    const hasContentIndication =
      !issues.isCrawlFailed &&
      (scan.textDetection?.data?.detected === true ||
        scan.defacementDetection?.data?.detected === true ||
        scan.linkDetection?.data?.detected === true);

    let finalOutcome = "BEBAS INDIKASI";
    if (issues.isCrawlFailed) {
      const failTag =
        issues.httpStatus && issues.httpStatus >= 400
          ? `HTTP ${issues.httpStatus}`
          : issues.crawlError?.code;
      finalOutcome = failTag ? `GAGAL PERAYAPAN (${failTag})` : "GAGAL PERAYAPAN";
    } else if (hasContentIndication) {
      finalOutcome = sslWarn ? "TERINDIKASI & PERINGATAN SSL" : "TERINDIKASI ANOMALI";
    } else if (sslWarn) {
      finalOutcome = "PERINGATAN KEAMANAN SSL";
    } else if (issues.hasTechnicalObstacles) {
      finalOutcome = "TERKENDALA (PERINGATAN / DETEKTOR GAGAL)";
    }

    const detailMsg = entries
      .map((e) => `[${e.code}] ${e.title}: ${e.message} (Saran: ${e.recommendation})`)
      .join(" | ");
    const errorMsg = detailMsg || "-";

    return [
      String(index + 1),
      scan.id || "-",
      displayName,
      scan.url,
      isScheduled ? "TERJADWAL" : "MANUAL",
      scan.scannedAt || "-",
      issues.isCrawlFailed ? "GAGAL" : "BERHASIL",
      String(issues.httpStatus || scan.httpStatus || "-"),
      scan.textDetectionStatus || "-",
      scan.defacementDetectionStatus || "-",
      scan.linkDetectionStatus || "-",
      finalOutcome,
      errorMsg,
    ];
  });

  const csvContent = [headers, ...rows]
    .map((row) =>
      row
        .map((cell) => `"${String(cell).replace(/"/g, '""').replace(/\r?\n/g, " ")}"`)
        .join(","),
    )
    .join("\r\n");

  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const urlObj = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = urlObj;
  link.download = `Rekap_Riwayat_Pemindaian_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(urlObj);
}
