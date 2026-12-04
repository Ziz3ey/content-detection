import React, { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import {
  Download,
  RefreshCw,
  Search,
  Eye,
  Mail,
  FileDown,
  Trash2,
  SlidersHorizontal,
} from "lucide-react";
import { formatTime } from "../../formatters.js";
import {
  PageHeader,
  Button,
  IconButton,
  Input,
  Select,
  SegmentedControl,
  Card,
  Table,
  TableRow,
  TableCell,
  TableEmpty,
  TableSkeleton,
  Badge,
  StatusBadge,
  Alert,
  ConfirmDialog,
  Menu,
  MenuItem,
  MenuDivider,
} from "../../components/index.js";
import { describeCrawlError, extractFindingLocations, extractPageIssues, safeUrlPath } from "./scanHelpers.js";

function isHistoryScanFailed(scan) {
  if (!scan) return false;
  return (
    scan.crawlStatus === "failed" ||
    scan.status === "failed" ||
    scan.crawl?.success === false ||
    (typeof scan.httpStatus === "number" && scan.httpStatus >= 400) ||
    (typeof scan.crawl?.status === "number" && scan.crawl.status >= 400)
  );
}

function extractObstaclesMeta(scan, historyToPage, items = []) {
  const targetPage = historyToPage ? historyToPage(scan) : scan;
  const issues = extractPageIssues(targetPage);
  const summaryHasSsl = items.some((it) => it.label?.includes("SSL"));
  const sslExtra = issues.sslWarning && !summaryHasSsl ? 1 : 0;
  const obstacleCount =
    (issues.crawlWarnings?.length || 0) +
    (issues.detectorFailures?.length || 0) +
    sslExtra;
  const obstacleMessage =
    issues.crawlWarnings?.[0]?.message ||
    issues.detectorFailures?.[0]?.message ||
    (issues.sslWarning ? "Peringatan sertifikat SSL pada situs target." : "");
  return {
    hasObstacles: obstacleCount > 0,
    obstacleCount,
    obstacleMessage,
  };
}

function formatLocalTime(value) {
  if (!value) return "—";
  const formatted = formatTime(value);
  if (!formatted || formatted === "Data tidak tersedia") return "—";
  return formatted;
}

function getSiteInfo(urlOrScan, sites = []) {
  const url = typeof urlOrScan === "string" ? urlOrScan : urlOrScan?.url;
  const scanTitle = typeof urlOrScan === "object" ? urlOrScan?.title : "";
  if (!url) return { name: scanTitle || "—", host: "—" };
  let host = "—";
  try {
    host = new URL(url).hostname;
  } catch {
    host = url;
  }

  const matched = sites.find(
    (s) => s.url === url || (s.url && url.startsWith(s.url))
  );
  const name = matched?.name || scanTitle || host || "—";
  return { name, host };
}

function getFindingsSummary(scan, historyToPage, summarizeIndications) {
  if (isHistoryScanFailed(scan)) {
    const rawError = scan.crawlMetadata?.error || scan.crawl?.error || scan.error || null;
    const httpStatus =
      typeof scan.httpStatus === "number"
        ? scan.httpStatus
        : typeof scan.crawl?.status === "number"
          ? scan.crawl.status
          : null;
    if (rawError || httpStatus !== null) {
      const info = describeCrawlError(rawError, httpStatus);
      return {
        isFailed: true,
        items: [],
        total: 0,
        errorBadge: info.httpStatus ? `HTTP ${info.httpStatus}` : info.code,
        errorTitle: info.title,
        errorMessage: info.message,
      };
    }
    return { isFailed: true, items: [], total: 0 };
  }

  // 1. Direct findings if available
  if (scan.findings && typeof scan.findings === "object") {
    const items = [];
    if (scan.findings.gambling > 0)
      items.push({ category: "gambling", label: "Judi online", count: scan.findings.gambling });
    if (scan.findings.pornography > 0)
      items.push({ category: "pornography", label: "Pornografi", count: scan.findings.pornography });
    if (scan.findings.fraud > 0)
      items.push({ category: "fraud", label: "Penipuan", count: scan.findings.fraud });
    if (scan.findings.link > 0)
      items.push({ category: "link", label: "Tautan", count: scan.findings.link });
    if (scan.findings.defacement > 0)
      items.push({ category: "defacement", label: "Perubahan halaman", count: scan.findings.defacement });
    const total = items.reduce((acc, it) => acc + it.count, 0);
    const page = total > 0 && historyToPage ? historyToPage(scan) : null;
    const locations = page ? extractFindingLocations(page).slice(0, 2) : [];
    if (total > 0 && locations.length === 0 && scan.url) {
      locations.push({
        path: safeUrlPath(scan.url),
        locationText: `Halaman ${safeUrlPath(scan.url)}`,
      });
    }
    return {
      isFailed: false,
      items,
      total,
      locations,
      ...extractObstaclesMeta(scan, historyToPage, items),
    };
  }

  // 2. Via historyToPage & summarizeIndications
  if (historyToPage && summarizeIndications) {
    const page = historyToPage(scan);
    const summary = summarizeIndications(page);
    const items = (summary.categories || []).map((cat) => {
      let shortLabel = cat.label;
      let categoryKey = cat.category || "gambling";
      if (cat.label.includes("Judi online") || cat.label.includes("Gambling")) {
        shortLabel = "Judi online";
        categoryKey = "gambling";
      } else if (cat.label.includes("Pornografi") || cat.label.includes("Pornography")) {
        shortLabel = "Pornografi";
        categoryKey = "pornography";
      } else if (cat.label.includes("Penipuan") || cat.label.includes("Fraud")) {
        shortLabel = "Penipuan";
        categoryKey = "fraud";
      } else if (cat.label.includes("Tautan") || cat.label.includes("Link")) {
        shortLabel = "Tautan";
        categoryKey = "link";
      } else if (cat.label.includes("Perubahan") || cat.label.includes("Defacement")) {
        shortLabel = "Perubahan halaman";
        categoryKey = "defacement";
      } else if (cat.label.includes("SSL") || categoryKey === "ssl") {
        shortLabel = "Peringatan SSL";
        categoryKey = "link";
      }
      return { category: categoryKey, label: shortLabel, count: cat.count };
    });
    const total = summary.total || 0;
    const locations = total > 0 ? extractFindingLocations(page).slice(0, 2) : [];
    return {
      isFailed: false,
      items,
      total,
      locations,
      ...extractObstaclesMeta(scan, historyToPage, items),
    };
  }

  return {
    isFailed: false,
    items: [],
    total: 0,
    locations: [],
    ...extractObstaclesMeta(scan, historyToPage, []),
  };
}

function getWidthMode(width) {
  if (!width || Number.isNaN(width)) return "desktop";
  if (width < 600) return "mobile";
  if (width < 900) return "tablet";
  return "desktop";
}

function useContainerMode(containerRef, overrideWidth) {
  const [measuredMode, setMeasuredMode] = useState(() =>
    overrideWidth !== undefined ? getWidthMode(overrideWidth) : "desktop"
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
          const width = entry.contentRect?.width;
          if (width > 0) {
            setMeasuredMode(getWidthMode(width));
          }
        }
      });
      observer.observe(el);
    }

    return () => {
      if (observer) observer.disconnect();
    };
  }, [containerRef, overrideWidth]);

  return measuredMode;
}

function renderFindingsBadges(findings, isFailed, { includeEmptyDash = false } = {}) {
  if (isFailed) {
    return (
      <>
        <span className="hs-findings-failed">Perayapan gagal</span>
        {findings?.errorBadge && (
          <Badge tone="danger" title={findings.errorMessage || findings.errorTitle}>
            {findings.errorBadge}
          </Badge>
        )}
        {findings?.errorTitle && (
          <span className="hs-findings-reason" title={findings.errorMessage}>
            {findings.errorTitle}
          </span>
        )}
      </>
    );
  }
  if (findings.items.length === 0 && !findings.hasObstacles) {
    return includeEmptyDash ? <span className="hs-findings-dash">—</span> : null;
  }
  const locations = Array.isArray(findings.locations) ? findings.locations : [];

  return (
    <div className="hs-findings-stack">
      <div className="hs-findings-cell">
        {findings.items.slice(0, 2).map((item, idx) => (
          <Badge key={idx} tone="category" category={item.category}>
            {item.label} {item.count}
          </Badge>
        ))}
        {findings.items.length > 2 && (
          <Badge
            tone="neutral"
            title={findings.items
              .slice(2)
              .map((i) => `${i.label} ${i.count}`)
              .join(", ")}
          >
            +{findings.items.length - 2}
          </Badge>
        )}
        {findings.hasObstacles && findings.obstacleCount > 0 && (
          <Badge tone="warning" title={findings.obstacleMessage}>
            Kendala teknis ({findings.obstacleCount})
          </Badge>
        )}
      </div>
      {locations.length > 0 && (
        <div className="hs-findings-location">
          {locations.map((loc, idx) => {
            const locSummary = loc.locationText || `Halaman ${loc.path || "/"}`;
            const targetHint = loc.keywordOrUrl ? `"${loc.keywordOrUrl}" · ` : "";
            const fullTitle = `${targetHint}${loc.path || "/"} (${locSummary})`;
            return (
              <span key={idx} className="hs-findings-location-item" title={fullTitle}>
                Lokasi:{" "}
                {loc.keywordOrUrl && (
                  <>
                    <code className="hs-findings-location-code">{loc.keywordOrUrl}</code>
                    {" @ "}
                  </>
                )}
                <span>{loc.path || "/"}</span>
                {loc.selector ? ` (${loc.selector}${loc.line ? `:${loc.line}` : ""})` : loc.charRange ? ` (kar. ${loc.charRange})` : ""}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function HistoryPage({
  history = [],
  historyLoading = false,
  historyError = "",
  historyDeleteError = "",
  sites = [],
  onRefreshHistory,
  onDeleteHistory,
  onViewHistory,
  onExportListCSV,
  onExportSinglePDF,
  onResendEmail,
  onNavigate,
  historyToPage,
  summarizeIndications,
  deletingHistoryId = "",
  exportSuccessMsg = "",
  onClearExportSuccessMsg,
  containerWidth,
}) {
  const mainCardRef = useRef(null);
  const containerMode = useContainerMode(mainCardRef, containerWidth);

  // State Filter & Pencarian
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all"); // 'all' | 'MANUAL' | 'SCHEDULED'
  const [outcomeFilter, setOutcomeFilter] = useState("all"); // 'all' | 'indicated' | 'clean' | 'failed'
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'success' | 'failed'
  const [sortOrder, setSortOrder] = useState("newest"); // 'newest' | 'oldest'
  const [filtersExpanded, setFiltersExpanded] = useState(false);

  // State Paginasi
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // State Dialog Konfirmasi Hapus
  const [scanToDelete, setScanToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Reset ke halaman 1 saat filter atau pencarian berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, sourceFilter, outcomeFilter, statusFilter, sortOrder, pageSize]);

  // Hitung ringkasan ringkas (4 angka)
  const stats = useMemo(() => {
    let total = history.length;
    let success = 0;
    let failed = 0;
    let indicated = 0;

    for (const scan of history) {
      if (isHistoryScanFailed(scan)) {
        failed++;
      } else {
        success++;
        const findings = getFindingsSummary(scan, historyToPage, summarizeIndications);
        if (findings.total > 0) {
          indicated++;
        }
      }
    }

    return { total, success, failed, indicated };
  }, [history, historyToPage, summarizeIndications]);

  // Hitung jumlah per sumber untuk SegmentedControl
  const sourceCounts = useMemo(() => {
    let manual = 0;
    let scheduled = 0;
    for (const scan of history) {
      if (scan.scanSource === "SCHEDULED") scheduled++;
      else manual++;
    }
    return { all: history.length, manual, scheduled };
  }, [history]);

  // Handle perubahan filter sumber
  const handleSourceChange = (newSource) => {
    setSourceFilter(newSource);
    if (onRefreshHistory) {
      onRefreshHistory(newSource);
    }
  };

  // Filter & Urutkan data riwayat
  const filteredHistory = useMemo(() => {
    let list = [...history];

    // Filter Pencarian Teks (situs atau URL)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((scan) => {
        const site = getSiteInfo(scan, sites);
        const nameMatch = site.name.toLowerCase().includes(q);
        const hostMatch = site.host.toLowerCase().includes(q);
        const urlMatch = (scan.url || "").toLowerCase().includes(q);
        return nameMatch || hostMatch || urlMatch;
      });
    }

    // Filter Sumber Pemindaian
    if (sourceFilter !== "all") {
      list = list.filter((s) => s.scanSource === sourceFilter);
    }

    // Filter Status Perayapan
    if (statusFilter === "success") {
      list = list.filter((s) => !isHistoryScanFailed(s));
    } else if (statusFilter === "failed") {
      list = list.filter((s) => isHistoryScanFailed(s));
    }

    // Filter Hasil Indikasi
    if (outcomeFilter === "indicated") {
      list = list.filter((s) => {
        const findings = getFindingsSummary(s, historyToPage, summarizeIndications);
        return !findings.isFailed && findings.total > 0;
      });
    } else if (outcomeFilter === "clean") {
      list = list.filter((s) => {
        const findings = getFindingsSummary(s, historyToPage, summarizeIndications);
        return !findings.isFailed && findings.total === 0 && !findings.hasObstacles;
      });
    } else if (outcomeFilter === "failed") {
      list = list.filter((s) => {
        const findings = getFindingsSummary(s, historyToPage, summarizeIndications);
        return findings.isFailed || Boolean(findings.hasObstacles);
      });
    }

    // Pengurutan (default mempertahankan urutan data API terbaru; balik jika oldest)
    if (sortOrder === "oldest") {
      list.sort((a, b) => {
        const timeA = new Date(a.scannedAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.scannedAt || b.createdAt || 0).getTime();
        return timeA - timeB;
      });
    }

    return list;
  }, [
    history,
    sites,
    searchQuery,
    sourceFilter,
    statusFilter,
    outcomeFilter,
    sortOrder,
    historyToPage,
    summarizeIndications,
  ]);

  // Cek apakah ada filter aktif
  const activeSelectFilterCount =
    (outcomeFilter !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0) +
    (sortOrder !== "newest" ? 1 : 0);

  const hasActiveFilter =
    searchQuery.trim() !== "" ||
    sourceFilter !== "all" ||
    activeSelectFilterCount > 0;

  const isMobileMode = containerMode === "mobile";
  const isTabletMode = containerMode === "tablet";

  // Reset semua filter
  const handleResetFilters = () => {
    setSearchQuery("");
    setOutcomeFilter("all");
    setStatusFilter("all");
    setSortOrder("newest");
    if (sourceFilter !== "all") {
      setSourceFilter("all");
      if (onRefreshHistory) {
        onRefreshHistory("all");
      }
    }
  };

  // Paginasi
  const totalFiltered = filteredHistory.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const validCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (validCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalFiltered);
  const paginatedScans = filteredHistory.slice(startIndex, endIndex);

  // Eksekusi Hapus Catatan setelah Konfirmasi
  const handleConfirmDelete = async () => {
    if (!scanToDelete || !onDeleteHistory) return;
    setIsDeleting(true);
    try {
      await onDeleteHistory(scanToDelete.id);
      setScanToDelete(null);
    } catch (err) {
      console.error(err);
    } finally {
      setIsDeleting(false);
    }
  };

  // Handler klik baris tabel
  const handleRowClick = (scanId) => {
    if (onViewHistory) {
      onViewHistory(scanId);
    }
  };

  return (
    <div className="hs-page">
      {/* 1. Page Header */}
      <PageHeader
        title="Riwayat pemindaian"
        description="Seluruh pemindaian manual dan terjadwal beserta hasilnya."
        action={
          <div className="hs-header-actions">
            <Button
              variant="secondary"
              icon={Download}
              onClick={() => onExportListCSV && onExportListCSV(filteredHistory)}
              disabled={filteredHistory.length === 0 || historyLoading}
              title="Ekspor rekap riwayat pemindaian ke format CSV"
            >
              Ekspor CSV
            </Button>
            <Button
              variant="secondary"
              icon={RefreshCw}
              loading={historyLoading}
              onClick={() => onRefreshHistory && onRefreshHistory(sourceFilter)}
              aria-label="Perbarui data riwayat"
            >
              Perbarui
            </Button>
          </div>
        }
      />

      {/* 2. Umpan Balik Aksi (Toast/Alert) */}
      {exportSuccessMsg && (
        <Alert
          tone="info"
          className="hs-feedback-banner"
          dismissible
          onDismiss={onClearExportSuccessMsg}
        >
          {exportSuccessMsg}
        </Alert>
      )}

      {historyDeleteError && (
        <Alert
          tone="danger"
          role="alert"
          className="hs-feedback-banner"
        >
          {historyDeleteError}
        </Alert>
      )}

      {historyError && (
        <Alert
          tone="danger"
          role="alert"
          action={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onRefreshHistory && onRefreshHistory(sourceFilter)}
            >
              Coba lagi
            </Button>
          }
          className="hs-feedback-banner"
        >
          Gagal memuat riwayat: {historyError}
        </Alert>
      )}

      {/* 3. Ringkasan Ringkas (Card dengan 4 Angka Sejajar) */}
      <Card className="hs-summary-card">
        <div className="hs-summary-grid">
          <div className="hs-summary-item">
            <span className="hs-summary-label">Total pemindaian</span>
            <span className="hs-summary-value">
              {historyLoading ? "—" : stats.total}
            </span>
          </div>
          <div className="hs-summary-item">
            <span className="hs-summary-label">Berhasil</span>
            <span className="hs-summary-value">
              {historyLoading ? "—" : stats.success}
            </span>
          </div>
          <div className="hs-summary-item">
            <span className="hs-summary-label">Dengan indikasi</span>
            <span
              className={`hs-summary-value ${
                stats.indicated > 0 ? "hs-summary-value--danger" : ""
              }`}
            >
              {historyLoading ? "—" : stats.indicated}
            </span>
          </div>
          <div className="hs-summary-item">
            <span className="hs-summary-label">Gagal</span>
            <span
              className={`hs-summary-value ${
                stats.failed > 0 ? "hs-summary-value--warning" : ""
              }`}
            >
              {historyLoading ? "—" : stats.failed}
            </span>
          </div>
        </div>
      </Card>

      {/* 4. Main Card: Toolbar Filter & Tabel (Container Queries Host) */}
      <div
        ref={mainCardRef}
        className="hs-main-card-wrap"
        data-container-mode={containerMode}
      >
        <Card padding="none" className="hs-main-card">
          {/* Bilah Toolbar Filter */}
          <div className="hs-toolbar">
            <div className="hs-toolbar-top">
              <div className="hs-search-box">
                <Input
                  icon={Search}
                  placeholder="Cari situs atau URL"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Cari situs atau URL"
                />
              </div>

              <SegmentedControl
                options={[
                  { value: "all", label: "Semua", ariaLabel: "Semua", count: sourceCounts.all },
                  { value: "MANUAL", label: "Manual", ariaLabel: "Manual", count: sourceCounts.manual },
                  { value: "SCHEDULED", label: "Terjadwal", ariaLabel: "Terjadwal", count: sourceCounts.scheduled },
                ].map((opt) => ({
                  value: opt.value,
                  ariaLabel: opt.ariaLabel,
                  label: (
                    <span className="hs-seg-label">
                      {opt.label}{" "}
                      <span aria-hidden="true" className="hs-seg-count">
                        ({opt.count})
                      </span>
                    </span>
                  ),
                }))}
                value={sourceFilter}
                onChange={handleSourceChange}
                size="sm"
              />
            </div>

            {/* Tombol Pengungkap (Disclosure) Khusus Mobile (< 640px) */}
            <div className="hs-filter-disclosure-bar">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={SlidersHorizontal}
                aria-expanded={filtersExpanded}
                aria-controls="hs-filter-panel"
                className="hs-filter-disclosure-btn"
                onClick={() => setFiltersExpanded((prev) => !prev)}
              >
                {activeSelectFilterCount > 0
                  ? `Filter (${activeSelectFilterCount})`
                  : "Filter"}
              </Button>
            </div>

            <div
              id="hs-filter-panel"
              className={`hs-toolbar-filters ${
                filtersExpanded ? "is-expanded" : "is-collapsed-mobile"
              }`}
            >
              <div className="hs-filter-select-wrap">
                <Select
                  aria-label="Filter hasil"
                  value={outcomeFilter}
                  onChange={(e) => setOutcomeFilter(e.target.value)}
                  size="sm"
                  options={[
                    { value: "all", label: "Semua hasil" },
                    { value: "indicated", label: "Terindikasi" },
                    { value: "clean", label: "Bebas indikasi" },
                    { value: "failed", label: "Gagal" },
                  ]}
                />
              </div>

              <div className="hs-filter-select-wrap">
                <Select
                  aria-label="Filter status perayapan"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  size="sm"
                  options={[
                    { value: "all", label: "Semua status" },
                    { value: "success", label: "Berhasil" },
                    { value: "failed", label: "Gagal" },
                  ]}
                />
              </div>

              <div className="hs-filter-select-wrap">
                <Select
                  aria-label="Urutan waktu"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  size="sm"
                  options={[
                    { value: "newest", label: "Terbaru" },
                    { value: "oldest", label: "Terlama" },
                  ]}
                />
              </div>

              {hasActiveFilter && filteredHistory.length > 0 && (
                <div className="hs-filter-reset-wrap">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetFilters}
                  >
                    Atur ulang
                  </Button>
                </div>
              )}
            </div>

            <div className="hs-toolbar-footer">
              <span className="hs-live-count" aria-live="polite">
                {totalFiltered === 0
                  ? "Menampilkan 0 dari 0 pemindaian"
                  : `Menampilkan ${startIndex + 1}–${endIndex} dari ${totalFiltered} pemindaian`}
              </span>
            </div>
          </div>

          {/* Tabel Data Riwayat (Container Queries 6 col -> 3 col -> Kartu) */}
          {historyLoading ? (
            <div className="hs-table-wrap">
              <table className="hs-table" aria-label="Memuat riwayat pemindaian">
                <TableSkeleton rows={5} cols={isTabletMode ? 3 : 6} />
              </table>
            </div>
          ) : history.length === 0 ? (
            <div className="hs-table-wrap">
              <table className="hs-table" aria-label="Tabel riwayat kosong">
                <tbody>
                  <TableEmpty
                    colSpan={6}
                    title="Belum ada riwayat pemindaian"
                    description="Lakukan pemindaian situs pertama untuk memulai inspeksi keamanan."
                    action={
                      <Button
                        variant="primary"
                        onClick={() => onNavigate && onNavigate("pemeriksaan")}
                      >
                        Mulai pemindaian
                      </Button>
                    }
                  />
                </tbody>
              </table>
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="hs-table-wrap">
              <table className="hs-table" aria-label="Tabel riwayat kosong karena filter">
                <tbody>
                  <TableEmpty
                    colSpan={6}
                    title="Tidak ada pemindaian yang cocok dengan filter"
                    description="Coba ubah kata kunci pencarian atau sesuaikan opsi filter yang dipilih."
                    action={
                      <Button variant="secondary" onClick={handleResetFilters}>
                        Atur ulang
                      </Button>
                    }
                  />
                </tbody>
              </table>
            </div>
          ) : (
            <div className="hs-table-wrap">
              <table className="hs-table" aria-label="Tabel riwayat pemindaian">
                <caption className="sr-only">Daftar riwayat inspeksi keamanan dan deteksi konten</caption>
                {!isMobileMode && (
                  <thead>
                    <tr>
                      <th className="hs-col-site" scope="col">Situs</th>
                      {!isTabletMode && (
                        <>
                          <th className="hs-col-time" scope="col">Waktu</th>
                          <th className="hs-col-source" scope="col">Sumber</th>
                          <th className="hs-col-findings" scope="col">Temuan</th>
                        </>
                      )}
                      <th className="hs-col-result" scope="col">Hasil</th>
                      <th className="hs-col-actions" scope="col">Aksi</th>
                    </tr>
                  </thead>
                )}
                <tbody>
                  {paginatedScans.map((scan) => {
                    const siteInfo = getSiteInfo(scan, sites);
                    const isScheduled = scan.scanSource === "SCHEDULED";
                    const formattedTime = formatLocalTime(scan.scannedAt || scan.createdAt);
                    const sourceLabel = isScheduled ? "Terjadwal" : "Manual";
                    const findings = getFindingsSummary(
                      scan,
                      historyToPage,
                      summarizeIndications
                    );
                    const isFailed = findings.isFailed;
                    const hasIndication = !isFailed && findings.total > 0;
                    const hasObstacles = !isFailed && Boolean(findings.hasObstacles);
                    const hasFindingsOrFailed = isFailed || findings.items.length > 0 || hasObstacles;

                    return (
                      <tr
                        key={scan.id}
                        className="hs-table-row"
                        onClick={() => handleRowClick(scan.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleRowClick(scan.id);
                          }
                        }}
                      >
                        {/* 1. Situs */}
                        <td className="hs-col-site" title={scan.url}>
                          <div className="hs-site-cell">
                            <span className="hs-site-name" title={siteInfo.name}>{siteInfo.name}</span>
                            {siteInfo.name.trim().toLowerCase() !== siteInfo.host.trim().toLowerCase() && (
                              <span className="hs-site-host" title={siteInfo.host}>
                                {siteInfo.host}
                              </span>
                            )}
                            {(isTabletMode || isMobileMode) && (
                              <span className="hs-inline-meta">
                                {sourceLabel} &middot; {formattedTime}
                              </span>
                            )}
                            {isTabletMode && hasFindingsOrFailed && (
                              <div className="hs-findings-cell hs-findings-inline">
                                {renderFindingsBadges(findings, isFailed)}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 2-4: Kolom khusus Desktop (>= 900px) */}
                        {!isTabletMode && !isMobileMode && (
                          <>
                            <td className="hs-col-time">
                              <span className="hs-time-cell">{formattedTime}</span>
                            </td>

                            <td className="hs-col-source">
                              <div className="hs-source-cell">
                                <Badge tone={isScheduled ? "info" : "neutral"}>
                                  {isScheduled ? "Terjadwal" : "Manual"}
                                </Badge>
                                {scan.officerEmail && (
                                  <span className="hs-officer-email" title={scan.officerEmail}>
                                    {scan.officerEmail}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td
                              className={`hs-col-findings ${
                                !hasFindingsOrFailed ? "hs-col-findings--empty" : ""
                              }`}
                            >
                              <div className="hs-findings-cell">
                                {renderFindingsBadges(findings, isFailed, {
                                  includeEmptyDash: true,
                                })}
                              </div>
                            </td>
                          </>
                        )}

                        {/* Baris 4 khusus Mobile (< 600px): hanya jika ada temuan / gagal */}
                        {isMobileMode && hasFindingsOrFailed && (
                          <td className="hs-col-findings hs-col-findings--mobile">
                            <div className="hs-findings-cell">
                              {renderFindingsBadges(findings, isFailed)}
                            </div>
                          </td>
                        )}

                        {/* 5. Hasil (StatusBadge tunggal resmi) */}
                        <td className="hs-col-result">
                          <StatusBadge
                            status={
                              isFailed || hasObstacles
                                ? "failed"
                                : hasIndication
                                ? "indicated"
                                : "clean"
                            }
                          >
                            {isFailed
                              ? "Gagal"
                              : hasIndication
                              ? `Terindikasi · ${findings.total}`
                              : hasObstacles
                              ? "Terkendala"
                              : "Bebas indikasi"}
                          </StatusBadge>
                        </td>

                        {/* 6. Aksi */}
                        <td
                          className="hs-col-actions"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <div className="hs-actions-cell">
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Eye}
                              onClick={() => handleRowClick(scan.id)}
                              title="Buka rincian lengkap pemindaian ini"
                            >
                              Detail
                            </Button>

                            <Menu label={`Menu tindakan untuk ${siteInfo.name}`}>
                              <MenuItem
                                icon={Mail}
                                label="Kirim ulang email"
                                onSelect={() => onResendEmail && onResendEmail(scan.id)}
                              />
                              <MenuItem
                                icon={FileDown}
                                label="Ekspor PDF"
                                onSelect={() =>
                                  onExportSinglePDF && onExportSinglePDF(scan)
                                }
                              />
                              <MenuDivider />
                              <MenuItem
                                icon={Trash2}
                                label="Hapus catatan"
                                danger
                                onSelect={() => setScanToDelete(scan)}
                              />
                            </Menu>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Bilah Paginasi */}
          {!historyLoading && filteredHistory.length > 0 && (
            <div className="hs-pagination">
              <div className="hs-pagination__page-size">
                <label htmlFor="hs-page-size-select">Baris per halaman:</label>
                <Select
                  id="hs-page-size-select"
                  value={String(pageSize)}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  size="sm"
                  options={[
                    { value: "10", label: "10" },
                    { value: "25", label: "25" },
                    { value: "50", label: "50" },
                  ]}
                />
              </div>

              <div className="hs-pagination__controls">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={validCurrentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  Sebelumnya
                </Button>
                <span className="hs-pagination__info">
                  Halaman {validCurrentPage} dari {totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={validCurrentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* 5. Confirm Dialog Hapus Catatan */}
      <ConfirmDialog
        open={Boolean(scanToDelete)}
        tone="danger"
        title="Hapus catatan pemindaian?"
        description={
          scanToDelete
            ? `Apakah Anda yakin ingin menghapus catatan pemindaian untuk ${
                getSiteInfo(scanToDelete.url, sites).host
              } pada ${formatLocalTime(
                scanToDelete.scannedAt || scanToDelete.createdAt
              )}? Catatan yang dihapus tidak dapat dikembalikan.`
            : ""
        }
        confirmLabel="Hapus"
        cancelLabel="Batal"
        busy={isDeleting || deletingHistoryId === scanToDelete?.id}
        onConfirm={handleConfirmDelete}
        onCancel={() => setScanToDelete(null)}
      />
    </div>
  );
}

export default HistoryPage;
