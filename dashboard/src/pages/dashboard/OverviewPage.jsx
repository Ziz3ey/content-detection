import React, { useMemo } from "react";
import {
  RefreshCw,
  ArrowRight,
  Globe2,
  AlertTriangle,
  ShieldCheck,
  Clock,
  BarChart2,
  Folder,
  ChevronDown,
} from "lucide-react";
import Visualizations from "../../Visualizations.jsx";
import { formatTime } from "../../formatters.js";
import {
  deriveSiteStatuses,
  isCrawlFailed,
  scanHasIndications,
  scanHasTechnicalObstacles,
} from "./siteStatus.js";
import { describeCrawlError, extractPageIssues } from "./scanHelpers.js";
import {
  PageHeader,
  Button,
  Alert,
  Card,
  CardHeader,
  CardBody,
  StatCard,
  Table,
  TableRow,
  TableCell,
  TableEmpty,
  TableSkeleton,
  Badge,
  StatusBadge,
} from "../../components/index.js";

function formatLocalTime(value) {
  if (!value) return "—";
  const formatted = formatTime(value);
  if (!formatted || formatted === "Data tidak tersedia") return "—";
  return formatted;
}

function getSiteInfo(url, sites = []) {
  if (!url) return { name: "—", host: "—" };
  let host = "—";
  try {
    host = new URL(url).hostname;
  } catch {
    host = url;
  }

  // Find site name in site register if available
  const matched = sites.find(
    (s) => s.url === url || (s.url && url.startsWith(s.url))
  );
  const name = matched?.name || host || "—";
  return { name, host };
}

export function OverviewPage({
  totalSites = 0,
  totalScans = 0,
  sitesWithIndications = 0,
  activityData = [],
  activityDays = 7,
  onActivityDaysChange,
  distributionData = [],
  history = [],
  historyLoading = false,
  historyError = "",
  onRefreshHistory,
  onNavigate,
  onViewHistory,
  historyToPage,
  summarizeIndications,
  sites = [],
}) {
  const handleRowClick = async (scanId) => {
    if (onViewHistory) {
      await onViewHistory(scanId);
    }
    if (onNavigate) {
      onNavigate("riwayat");
    }
  };

  // Hitung status operasional terkini dari pemindaian terbaru setiap situs
  const derivedMetrics = useMemo(() => {
    return deriveSiteStatuses(sites, history);
  }, [sites, history]);

  // Gunakan derived metrics dari sites & history; bila 0 atau tidak cocok (mis. mock/prop eksplisit), fallback ke prop
  const effectiveTotal =
    sites.length > 0
      ? derivedMetrics.counts.total
      : (totalSites || 0);

  const effectiveIndicated =
    derivedMetrics.counts.terindikasi > 0
      ? derivedMetrics.counts.terindikasi
      : (sitesWithIndications || 0);

  const effectiveClean =
    sites.length > 0 && !(sitesWithIndications > 0 && derivedMetrics.counts.terindikasi === 0)
      ? derivedMetrics.counts.bebas
      : Math.max(0, effectiveTotal - effectiveIndicated);

  const effectiveUnchecked =
    sites.length > 0
      ? derivedMetrics.counts.belumDiperiksa
      : 0;

  // Kumpulkan semua pemindaian yang gagal atau mengalami kendala teknis beserta penyebabnya
  const problematicScans = useMemo(() => {
    const list = [];
    for (const scan of history || []) {
      if (!scan) continue;
      if (isCrawlFailed(scan)) {
        const rawErr = scan.crawlMetadata?.error || scan.crawl?.error || scan.error || null;
        const httpStatus =
          typeof scan.httpStatus === "number"
            ? scan.httpStatus
            : typeof scan.crawl?.status === "number"
              ? scan.crawl.status
              : null;
        const info = describeCrawlError(rawErr, httpStatus);
        list.push({
          id: scan.id,
          url: scan.url || "",
          tag: info.httpStatus ? `HTTP ${info.httpStatus}` : info.code,
          title: info.title,
          message: info.message,
          isFailed: true,
        });
      } else if (scanHasTechnicalObstacles(scan)) {
        const issues = extractPageIssues(historyToPage ? historyToPage(scan) : scan);
        const firstWarn = issues.crawlWarnings?.[0];
        const firstFail = issues.detectorFailures?.[0];
        list.push({
          id: scan.id,
          url: scan.url || "",
          tag: firstWarn?.code || firstFail?.code || "KENDALA",
          title:
            firstWarn?.title ||
            (firstFail ? `${firstFail.detector} Gagal` : "Peringatan SSL / Koneksi"),
          message:
            firstWarn?.message ||
            firstFail?.message ||
            "Ditemukan peringatan sertifikat SSL atau akses tidak standar pada situs.",
          isFailed: false,
        });
      }
    }
    return list;
  }, [history, historyToPage]);

  const failedScansCount = useMemo(
    () => problematicScans.filter((item) => item.isFailed).length,
    [problematicScans],
  );
  const obstructedScansCount = problematicScans.length - failedScansCount;

  // Condition banner: tampilkan alert terindikasi & peringatan situs gagal/terkendala beserta URL bermasalah
  const conditionBanner = useMemo(() => {
    const failedCount =
      derivedMetrics.counts.gagal > 0 ? derivedMetrics.counts.gagal : failedScansCount;
    const itemsWithUrl = problematicScans.filter((item) => Boolean(item.url));

    const warningAlert =
      failedCount > 0 || obstructedScansCount > 0 ? (
        <Alert
          tone="warning"
          title={
            failedCount > 0
              ? `${failedCount} ${derivedMetrics.counts.gagal > 0 ? "situs gagal diperiksa" : "pemindaian gagal dijalankan"}`
              : `${obstructedScansCount} situs mengalami kendala teknis`
          }
          action={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onNavigate && onNavigate("riwayat")}
            >
              Lihat riwayat &rarr;
            </Button>
          }
          className="ov-condition-banner"
        >
          <div>
            {failedCount > 0
              ? "Beberapa pemeriksaan tidak dapat menyelesaikan perayapan situs target."
              : "Beberapa situs mengembalikan peringatan SSL, redirect, atau kegagalan analisis detektor."}
          </div>
          {itemsWithUrl.length > 0 && (
            <ul className="ov-banner-error-list">
              {itemsWithUrl.slice(0, 4).map((item, idx) => (
                <li key={item.id || idx} className="ov-banner-error-item">
                  <strong>[{item.tag}]</strong> <code>{item.url}</code> &mdash; {item.title}:{" "}
                  {item.message}
                </li>
              ))}
              {itemsWithUrl.length > 4 && (
                <li className="ov-banner-error-item">
                  +{itemsWithUrl.length - 4} situs bermasalah lainnya di halaman Riwayat.
                </li>
              )}
            </ul>
          )}
        </Alert>
      ) : null;

    if (effectiveIndicated > 0) {
      const dangerAlert = (
        <Alert
          tone="danger"
          title={`${effectiveIndicated} situs terindikasi pada pemindaian terbaru`}
          action={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onNavigate && onNavigate("hasil")}
            >
              Lihat hasil &rarr;
            </Button>
          }
          className="ov-condition-banner"
        >
          Ditemukan potensi konten negatif yang membutuhkan verifikasi dan tindakan lebih lanjut.
        </Alert>
      );
      if (warningAlert) {
        return (
          <div className="ov-condition-stack">
            {dangerAlert}
            {warningAlert}
          </div>
        );
      }
      return dangerAlert;
    }

    return warningAlert;
  }, [
    effectiveIndicated,
    derivedMetrics.counts.gagal,
    failedScansCount,
    obstructedScansCount,
    problematicScans,
    onNavigate,
  ]);

  const recentScansCount = history.length > 0 ? history.length : totalScans;

  return (
    <div className="ov-page">
      {/* 1. Page Header */}
      <PageHeader
        title="Ringkasan"
        description="Kondisi pemantauan situs web OPD berdasarkan pemindaian terbaru."
        action={
          <div className="ov-header-actions">
            <Button
              variant="secondary"
              icon={RefreshCw}
              loading={historyLoading}
              onClick={onRefreshHistory}
            >
              Perbarui data
            </Button>
            <Button
              variant="primary"
              icon={BarChart2}
              onClick={() => onNavigate && onNavigate("pemeriksaan")}
            >
              Mulai pemindaian
            </Button>
          </div>
        }
      />

      {/* 2. Condition Banner (only when relevant) */}
      {conditionBanner}

      {/* 3. Metrics Grid */}
      <section className="ov-metrics-grid" aria-label="Metrik Ringkasan">
        <StatCard
          label="Situs terdaftar"
          value={historyLoading ? "—" : effectiveTotal}
          description={
            derivedMetrics.counts.hasActiveField && derivedMetrics.counts.active > 0
              ? `${derivedMetrics.counts.active} aktif dipantau`
              : "Situs OPD terdaftar"
          }
          tone="default"
          icon={Globe2}
          className="ov-stat-card ov-stat-card--sites"
        />
        <StatCard
          label="Situs terindikasi"
          value={historyLoading ? "—" : effectiveIndicated}
          description={
            effectiveIndicated > 0
              ? "Perlu tindakan verifikasi"
              : "Tidak ada indikasi terdeteksi"
          }
          tone={effectiveIndicated > 0 ? "danger" : "default"}
          icon={AlertTriangle}
          className="ov-stat-card ov-stat-card--indicated"
        />
        <StatCard
          label="Situs bebas indikasi"
          value={historyLoading ? "—" : effectiveClean}
          description="Berdasarkan pemindaian terakhir"
          tone="default"
          icon={ShieldCheck}
          className="ov-stat-card ov-stat-card--clean"
        />
        <StatCard
          label="Belum diperiksa"
          value={historyLoading ? "—" : effectiveUnchecked}
          description="Belum dipindai atau pemindaian terakhir gagal"
          tone="default"
          icon={Clock}
          className="ov-stat-card ov-stat-card--unchecked"
        />
      </section>

      {/* 4. Charts Grid */}
      <section className="ov-charts-grid" aria-label="Grafik Analitik">
        <Card className="ov-chart-card">
          <CardHeader
            title={`Aktivitas pemindaian, ${activityDays} hari terakhir`}
            id="ov-chart-activity-title"
            icon={BarChart2}
            action={
              onActivityDaysChange ? (
                <select
                  className="ov-chart-filter-select"
                  aria-label="Filter rentang waktu grafik"
                  value={activityDays}
                  onChange={(e) => onActivityDaysChange(Number(e.target.value))}
                >
                  <option value={7}>7 Hari</option>
                  <option value={14}>14 Hari</option>
                  <option value={30}>30 Hari</option>
                </select>
              ) : (
                <div className="ov-chart-filter-select" aria-label="Filter rentang waktu">
                  <span>{activityDays} Hari</span>
                  <ChevronDown size={14} aria-hidden="true" />
                </div>
              )
            }
          />
          <CardBody>
            <Visualizations
              type="activity"
              data={activityData}
              cardTitleId="ov-chart-activity-title"
            />
          </CardBody>
        </Card>

        <Card className="ov-chart-card">
          <CardHeader
            title="Sebaran kategori temuan"
            id="ov-chart-distribution-title"
            icon={Folder}
          />
          <CardBody>
            <Visualizations
              type="distribution"
              data={distributionData}
              cardTitleId="ov-chart-distribution-title"
            />
          </CardBody>
        </Card>
      </section>

      {/* 5. Recent Scans Table */}
      <section className="ov-recent-scans-section" aria-label="Pemindaian Terbaru">
        <Card padding="none" className="ov-scans-card">
          <CardHeader
            title="Pemindaian terbaru"
            description={`${recentScansCount} pemindaian pada riwayat terbaru`}
            action={
              history.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigate && onNavigate("riwayat")}
                >
                  Lihat semua riwayat &rarr;
                </Button>
              ) : null
            }
          />
          {historyError ? (
            <div className="ov-scans-alert-wrap">
              <Alert
                tone="danger"
                title="Gagal memuat data riwayat pemindaian"
                action={
                  onRefreshHistory ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={onRefreshHistory}
                    >
                      Coba lagi
                    </Button>
                  ) : null
                }
              >
                {historyError}
              </Alert>
            </div>
          ) : historyLoading ? (
            <Table caption="Pemindaian terbaru" className="ov-scans-table">
              <thead>
                <tr>
                  <th scope="col" className="ov-col-site">Situs</th>
                  <th scope="col" className="ov-col-time">Waktu</th>
                  <th scope="col" className="ov-col-source">Sumber</th>
                  <th scope="col" className="ov-col-result">Hasil</th>
                  <th scope="col" className="ov-col-actions">Aksi</th>
                </tr>
              </thead>
              <TableSkeleton rows={5} cols={5} />
            </Table>
          ) : history.length === 0 ? (
            <Table caption="Pemindaian terbaru" className="ov-scans-table">
              <thead>
                <tr>
                  <th scope="col" className="ov-col-site">Situs</th>
                  <th scope="col" className="ov-col-time">Waktu</th>
                  <th scope="col" className="ov-col-source">Sumber</th>
                  <th scope="col" className="ov-col-result">Hasil</th>
                  <th scope="col" className="ov-col-actions">Aksi</th>
                </tr>
              </thead>
              <tbody>
                <TableEmpty
                  colSpan={5}
                  title="Belum ada pemindaian"
                  description="Belum ada catatan pemindaian yang tersimpan di sistem."
                  action={
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onNavigate && onNavigate("pemeriksaan")}
                    >
                      Mulai pemindaian
                    </Button>
                  }
                />
              </tbody>
            </Table>
          ) : (
            <Table caption="Pemindaian terbaru" className="ov-scans-table">
              <thead>
                <tr>
                  <th scope="col" className="ov-col-site">Situs</th>
                  <th scope="col" className="ov-col-time">Waktu</th>
                  <th scope="col" className="ov-col-source">Sumber</th>
                  <th scope="col" className="ov-col-result">Hasil</th>
                  <th scope="col" className="ov-col-actions">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 5).map((scan) => {
                  const { name, host } = getSiteInfo(scan.url, sites);
                  const isFailed = isCrawlFailed(scan);
                  const hasObstacle = !isFailed && scanHasTechnicalObstacles(scan);
                  const page = historyToPage ? historyToPage(scan) : scan;
                  const summary = summarizeIndications
                    ? summarizeIndications(page)
                    : { total: 0 };
                  const isExcluded = Boolean(scan.exceptionInfo || scan.exceptionId);
                  const hasIndication =
                    !isFailed &&
                    !isExcluded &&
                    ((summarizeIndications && summary.total > 0) ||
                      scanHasIndications(scan));
                  const statusKey = isFailed
                    ? "failed"
                    : hasIndication
                      ? "indicated"
                      : hasObstacle
                        ? "failed"
                        : "clean";

                  let errorSummary = null;
                  let errorFull = null;
                  if (isFailed) {
                    const rawErr =
                      scan.crawlMetadata?.error || scan.crawl?.error || scan.error || null;
                    const httpStatus =
                      typeof scan.httpStatus === "number"
                        ? scan.httpStatus
                        : typeof scan.crawl?.status === "number"
                          ? scan.crawl.status
                          : null;
                    if (rawErr || httpStatus !== null) {
                      const info = describeCrawlError(rawErr, httpStatus);
                      const tag = info.httpStatus ? `HTTP ${info.httpStatus}` : info.code;
                      errorSummary = `${tag} - ${info.title}`;
                      errorFull = info.message;
                    }
                  } else if (hasObstacle) {
                    const issues = extractPageIssues(page);
                    const firstWarn = issues.crawlWarnings?.[0];
                    const firstFail = issues.detectorFailures?.[0];
                    errorSummary =
                      firstWarn?.title ||
                      (firstFail ? `${firstFail.detector} Gagal` : "Peringatan SSL");
                    errorFull = firstWarn?.message || firstFail?.message || "";
                  }

                  const formattedTime = formatLocalTime(scan.scannedAt);
                  const sourceLabel =
                    scan.scanSource === "SCHEDULED" ? "Terjadwal" : "Manual";

                  return (
                    <TableRow
                      key={scan.id}
                      onRowClick={() => handleRowClick(scan.id)}
                      rowInteractive={false}
                      className="ov-scans-row"
                    >
                      <TableCell className="ov-col-site">
                        <div className="ov-site-info">
                          <span className="ov-site-name">{name || "—"}</span>
                          <span className="ov-site-host" title={host || scan.url}>
                            {host || "—"}
                          </span>
                          {errorSummary && (
                            <span className="ov-site-error" title={errorFull || errorSummary}>
                              {errorSummary}
                            </span>
                          )}
                          <span className="ov-site-meta-inline">
                            {sourceLabel} &middot; {formattedTime}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="ov-col-time">
                        <span className="ov-time-text">{formattedTime}</span>
                      </TableCell>
                      <TableCell className="ov-col-source">
                        <Badge tone={scan.scanSource === "SCHEDULED" ? "info" : "neutral"}>
                          {sourceLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="ov-col-result">
                        <StatusBadge status={statusKey}>
                          {isExcluded
                            ? "Resmi (Dikecualikan)"
                            : !isFailed && !hasIndication && hasObstacle
                              ? "Terkendala"
                              : undefined}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="ov-col-actions">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="ov-btn-detail"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRowClick(scan.id);
                          }}
                        >
                          Detail <ArrowRight size={13} aria-hidden="true" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      </section>
    </div>
  );
}

export default OverviewPage;
