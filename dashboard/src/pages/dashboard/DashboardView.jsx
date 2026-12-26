import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  createSchedule,
  createSite,
  deleteScanById,
  deleteSchedule,
  deleteSite,
  fetchRecentScans,
  fetchScanById,
  fetchScanJob,
  fetchScanJobs,
  fetchScanStats,
  fetchSchedules,
  fetchSites,
  requestApi,
  resendScanEmail,
  runScheduleNow,
  submitScan,
  submitSiteScan,
  updateSchedule,
  updateSite,
  validateOfficerEmail,
  validateTargetUrl,
} from "../../api.js";
import OverviewPage from "./OverviewPage.jsx";
import AppShell from "../../layout/AppShell.jsx";
import { Alert, Spinner } from "../../components/index.js";
import { tokens } from "../../styles/tokens.js";
import {
  NOTIFICATION_STORAGE_KEY,
  SYNCED_HISTORY_NOTIF_KEY,
  describeCrawlError,
  historyToPage,
  hostLabel,
  notificationsFromHistory,
  notificationsFromScan,
  readNotifications,
  summarizeIndications,
} from "./scanHelpers.js";

const HistoryPage = React.lazy(() => import("./HistoryPage.jsx"));
const ScanDetail = React.lazy(() => import("./ScanDetail.jsx"));
const ScanWorkbenchPage = React.lazy(() => import("./ScanWorkbenchPage.jsx"));
const SitesPage = React.lazy(() => import("./SitesPage.jsx"));
const SchedulesPage = React.lazy(() => import("./SchedulesPage.jsx"));
const ExceptionsPage = React.lazy(() => import("./ExceptionsPage.jsx"));
const UsersPage = React.lazy(() => import("./UsersPage.jsx"));
const ActivityLogsPage = React.lazy(() => import("./ActivityLogsPage.jsx"));

const DASHBOARD_TABS = [
  { id: "ringkasan", label: "Ringkasan", title: "Ringkasan - Pemantauan Web Pemkab Sumbawa" },
  { id: "situs", label: "Manajemen situs", title: "Manajemen Situs - Pemantauan Web Pemkab Sumbawa" },
  { id: "jadwal", label: "Jadwal pemeriksaan", title: "Jadwal Pemeriksaan - Pemantauan Web Pemkab Sumbawa" },
  { id: "pemeriksaan", label: "Pemindaian", title: "Pemindaian - Pemantauan Web Pemkab Sumbawa" },
  { id: "hasil", label: "Hasil terbaru", title: "Hasil Terbaru - Pemantauan Web Pemkab Sumbawa" },
  { id: "riwayat", label: "Riwayat", title: "Riwayat Pemeriksaan - Pemantauan Web Pemkab Sumbawa" },
  { id: "pengecualian", label: "Pengecualian resmi", title: "Pengecualian Konten Resmi - Pemantauan Web Pemkab Sumbawa" },
  { id: "pengguna", label: "Akun & Petugas", title: "Manajemen Akun & Petugas - Pemantauan Web Pemkab Sumbawa" },
  { id: "log-aktivitas", label: "Log aktivitas", title: "Log Aktivitas - Pemantauan Web Pemkab Sumbawa" },
];

export function tabFromHash() {
  const tabId = window.location.hash.replace(/^#\/?/, "").split("?")[0].trim();
  return DASHBOARD_TABS.some((tab) => tab.id === tabId) ? tabId : "ringkasan";
}

export default function DashboardView({ username, currentUser = null, onLogout, logoutError }) {
  const userObj = currentUser || { username, fullName: username, email: "", role: "superadmin" };
  const [activeTab, setActiveTab] = useState(tabFromHash);
  const [scanMode, setScanMode] = useState("single");
  const [url, setUrl] = useState("");
  const [officerEmail, setOfficerEmail] = useState(() => {
    if (currentUser?.email) return currentUser.email;
    try {
      return (
        window.localStorage.getItem("content-detection:officer-email") ||
        "admin@sumbawakab.go.id"
      );
    } catch {
      return "admin@sumbawakab.go.id";
    }
  });
  const [activityDays, setActivityDays] = useState(7);
  const [statsActivity, setStatsActivity] = useState(null);
  const [emailError, setEmailError] = useState("");
  const [activeJob, setActiveJob] = useState(null);
  const [maxDepth, setMaxDepth] = useState("1");
  const [maxPages, setMaxPages] = useState("20");
  const [baselineHtml, setBaselineHtml] = useState("");
  const [scanStatus, setScanStatus] = useState("ready");
  const [scanError, setScanError] = useState("");
  const [scanResult, setScanResult] = useState(null);
  const [batchResults, setBatchResults] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyDetail, setHistoryDetail] = useState(null);
  const [historyDetailLoading, setHistoryDetailLoading] = useState(false);
  const [historyDetailError, setHistoryDetailError] = useState("");
  const [lastDetailScanId, setLastDetailScanId] = useState("");
  const [detailFeedback, setDetailFeedback] = useState(null);
  const [historyDeleteError, setHistoryDeleteError] = useState("");
  const [deletingHistoryId, setDeletingHistoryId] = useState("");
  const [resendingEmail, setResendingEmail] = useState(false);
  const [urlError, setUrlError] = useState("");
  const [sites, setSites] = useState([]);
  const [sitesLoading, setSitesLoading] = useState(false);
  const [sitesError, setSitesError] = useState("");
  const [selectedSiteIds, setSelectedSiteIds] = useState([]);
  const [siteSelectionError, setSiteSelectionError] = useState("");
  const [schedules, setSchedules] = useState([]);
  const [schedulesLoading, setSchedulesLoading] = useState(false);
  const [schedulesError, setSchedulesError] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportSuccessMsg, setExportSuccessMsg] = useState("");
  const [apiHealth, setApiHealth] = useState("checking");
  const [notifications, setNotifications] = useState(readNotifications);
  const [notificationOpen, setNotificationOpen] = useState(false);

  const isInitialRouteRef = useRef(true);
  const unreadCount = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    const isHistoryDetail = activeTab === "riwayat" && Boolean(historyDetail);
    const meta = DASHBOARD_TABS.find((t) => t.id === activeTab);
    document.title = isHistoryDetail
      ? "Detail Pemeriksaan - Pemantauan Web Pemkab Sumbawa"
      : meta?.title || "Pemantauan Web Pemkab Sumbawa";

    if (isInitialRouteRef.current) {
      isInitialRouteRef.current = false;
      return;
    }

    const focusHeading = () => {
      const heading = document.querySelector("#main-content h1, main h1");
      if (heading && typeof heading.focus === "function") {
        if (!heading.hasAttribute("tabindex")) {
          heading.setAttribute("tabindex", "-1");
        }
        heading.focus({ preventScroll: true });
        return true;
      }
      return false;
    };

    let observer;
    let rafId;
    const scheduleFocus = () => {
      if (focusHeading()) return;
      const root = document.querySelector("#main-content, main") || document.body;
      if (typeof MutationObserver === "function" && root) {
        observer = new MutationObserver(() => {
          if (focusHeading()) {
            observer.disconnect();
            observer = null;
          }
        });
        observer.observe(root, { childList: true, subtree: true });
      }
    };

    if (typeof window.requestAnimationFrame === "function") {
      rafId = window.requestAnimationFrame(scheduleFocus);
    } else {
      scheduleFocus();
    }

    return () => {
      if (rafId && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
      if (observer) observer.disconnect();
    };
  }, [activeTab, historyDetail]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        NOTIFICATION_STORAGE_KEY,
        JSON.stringify(notifications.slice(0, 30)),
      );
    } catch (error) {
      console.error("Notifikasi tidak dapat disimpan pada perangkat ini.", error);
    }
  }, [notifications]);

  function recordSyncedScanIds(scanIds = []) {
    if (!Array.isArray(scanIds) || scanIds.length === 0) return;
    try {
      const existing = JSON.parse(
        window.localStorage.getItem(SYNCED_HISTORY_NOTIF_KEY) || "[]",
      );
      const merged = Array.from(
        new Set([...(Array.isArray(existing) ? existing : []), ...scanIds.filter(Boolean)]),
      ).slice(-150);
      window.localStorage.setItem(SYNCED_HISTORY_NOTIF_KEY, JSON.stringify(merged));
    } catch {}
  }

  function pushNotifications(newItems = []) {
    if (!Array.isArray(newItems) || newItems.length === 0) return;
    recordSyncedScanIds(newItems.map((n) => n.scanId).filter(Boolean));
    setNotifications((current) =>
      [...newItems, ...current]
        .filter(
          (notification, index, all) =>
            all.findIndex((item) => item.id === notification.id) === index,
        )
        .slice(0, 30),
    );
  }

  async function loadHistory(sourceFilter = "all") {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const options = {};
      if (sourceFilter && sourceFilter !== "all") {
        options.source = sourceFilter;
      }
      const data = await fetchRecentScans(100, options);
      const scans = data.scans || [];
      setHistory(scans);

      // Sinkronkan notifikasi otomatis untuk hasil scan terjadwal/latar belakang yang baru (terutama error crawling)
      if (!sourceFilter || sourceFilter === "all") {
        let syncedIds = new Set();
        try {
          const raw = JSON.parse(
            window.localStorage.getItem(SYNCED_HISTORY_NOTIF_KEY) || "[]",
          );
          if (Array.isArray(raw)) syncedIds = new Set(raw);
        } catch {}

        const historyNotifs = notificationsFromHistory(scans, syncedIds);
        if (historyNotifs.length > 0) {
          pushNotifications(historyNotifs);
        } else if (scans.length > 0) {
          recordSyncedScanIds(scans.slice(0, 15).map((s) => s?.id).filter(Boolean));
        }
      }
    } catch (error) {
      setHistoryError(error.message);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function loadSites() {
    setSitesLoading(true);
    setSitesError("");
    try {
      const siteList = await fetchSites();
      const validSites = siteList.filter((site) => site && typeof site === "object");
      setSites(validSites);
      setSelectedSiteIds((current) =>
        current.filter((siteId) =>
          validSites.some((site) => site?.id === siteId && site?.status === "active"),
        ),
      );
    } catch (error) {
      console.warn("Gagal memuat daftar situs.", error);
      setSitesError(error.message || "Gagal memuat daftar situs.");
      setSites([]);
    } finally {
      setSitesLoading(false);
    }
  }

  async function handleCreateSite(siteData) {
    const created = await createSite(siteData);
    await loadSites();
    return created;
  }

  async function handleUpdateSite(id, siteData) {
    const updated = await updateSite(id, siteData);
    await loadSites();
    return updated;
  }

  async function handleDeleteSite(id) {
    const res = await deleteSite(id);
    setSelectedSiteIds((current) => current.filter((siteId) => siteId !== id));
    await loadSites();
    return res;
  }

  async function loadSchedules() {
    setSchedulesLoading(true);
    setSchedulesError("");
    try {
      const scheduleList = await fetchSchedules();
      setSchedules(Array.isArray(scheduleList) ? scheduleList : []);
    } catch (error) {
      console.warn("Gagal memuat daftar jadwal.", error);
      setSchedulesError(error.message || "Gagal memuat daftar jadwal.");
      setSchedules([]);
    } finally {
      setSchedulesLoading(false);
    }
  }

  async function handleCreateSchedule(scheduleData) {
    const created = await createSchedule(scheduleData);
    await loadSchedules();
    return created;
  }

  async function handleUpdateSchedule(id, scheduleData) {
    const updated = await updateSchedule(id, scheduleData);
    await loadSchedules();
    return updated;
  }

  async function handleDeleteSchedule(id) {
    const res = await deleteSchedule(id);
    await loadSchedules();
    return res;
  }

  async function handleRunScheduleNow(id) {
    const res = await runScheduleNow(id);
    if (Array.isArray(res?.results)) {
      const scheduleNotifs = res.results.flatMap((siteRes) => {
        if (siteRes?.result?.pages?.length) {
          return notificationsFromScan(siteRes.result);
        }
        if (siteRes?.status === "failed" || siteRes?.scanOutcome === "failed") {
          const errInfo = describeCrawlError(siteRes.error);
          return notificationsFromScan({
            startUrl: siteRes.url,
            pages: [
              {
                url: siteRes.url,
                scannedAt: new Date().toISOString(),
                crawl: { success: false, status: errInfo.httpStatus, error: errInfo },
              },
            ],
          });
        }
        return [];
      });
      pushNotifications(scheduleNotifs);
    }
    await loadSchedules();
    await loadHistory();
    return res;
  }

  useEffect(() => {
    loadHistory();
    requestApi("/health")
      .then(() => setApiHealth("online"))
      .catch(() => setApiHealth("offline"));
  }, []);

  async function loadScanStats(days = activityDays) {
    try {
      const data = await fetchScanStats(days);
      if (Array.isArray(data?.activity)) {
        setStatsActivity(data.activity);
      }
    } catch {
      // Fallback ke perhitungan lokal dari history jika endpoint belum tersedia
      setStatsActivity(null);
    }
  }

  useEffect(() => {
    if (apiHealth === "online") {
      loadSites();
      loadSchedules();
      loadScanStats(activityDays);
    }
  }, [apiHealth, activityDays]);

  useEffect(() => {
    const syncTabWithHash = () => setActiveTab(tabFromHash());
    window.addEventListener("hashchange", syncTabWithHash);
    return () => window.removeEventListener("hashchange", syncTabWithHash);
  }, []);

  useEffect(() => {
    try {
      if (officerEmail) {
        window.localStorage.setItem("content-detection:officer-email", officerEmail);
      }
    } catch {}
  }, [officerEmail]);

  // Polling status background scan job (cepat setiap 800ms agar progres % dan URL live berjalan)
  useEffect(() => {
    if (!activeJob?.id) return;
    let isCancelled = false;
    let inFlight = false;

    const mergeRunningJob = (job, prev) => ({
      ...prev,
      ...job,
      progressScanned: job.progressScanned ?? 0,
      progressTotal: job.progressTotal ?? prev?.progressTotal ?? 1,
      progressPercent:
        typeof job.resultSummary?.progressPercent === "number"
          ? job.resultSummary.progressPercent
          : prev?.progressPercent ?? null,
      stageLabel: job.resultSummary?.stageLabel || prev?.stageLabel || "",
      crawledPages: Array.isArray(job.resultSummary?.crawledPages)
        ? job.resultSummary.crawledPages
        : prev?.crawledPages || [],
    });

    const pollOnce = async () => {
      if (isCancelled || inFlight) return;
      inFlight = true;
      try {
        const data = await fetchScanJob(activeJob.id);
        if (isCancelled) return;
        const job = data?.job;
        if (!job) return;

        if (job.status === "completed") {
          clearInterval(interval);
          setActiveJob(null);
          try {
            window.localStorage.removeItem("content-detection:active-job-id");
          } catch {}

          if (job.resultSummary) {
            const summary = job.resultSummary;
            const normalizedPages = Array.isArray(summary.pages)
              ? summary.pages
              : Array.isArray(summary.results)
                ? summary.results.flatMap((result) => result.result?.pages || [])
                : [];
            const normalizedResult = { ...summary, pages: normalizedPages };
            setScanResult(normalizedResult);
            if (summary.results) {
              setBatchResults(summary.results);
            }
            const newNotifications = notificationsFromScan(normalizedResult);
            pushNotifications(newNotifications);
            setActiveTab("hasil");
            window.location.hash = "hasil";
          }
          setScanStatus("completed");
          await loadHistory();
        } else if (job.status === "failed") {
          clearInterval(interval);
          setActiveJob(null);
          try {
            window.localStorage.removeItem("content-detection:active-job-id");
          } catch {}
          setScanStatus("failed");
          const errMsg = job.errorMessage || "Pemindaian latar belakang gagal.";
          setScanError(errMsg);
          if (job.targetUrl && /^https?:\/\//i.test(job.targetUrl)) {
            const errInfo = describeCrawlError({ message: errMsg });
            pushNotifications(
              notificationsFromScan({
                startUrl: job.targetUrl,
                pages: [
                  {
                    url: job.targetUrl,
                    scannedAt: new Date().toISOString(),
                    crawl: { success: false, status: errInfo.httpStatus, error: errInfo },
                  },
                ],
              }),
            );
          }
        } else {
          setActiveJob((prev) => mergeRunningJob(job, prev));
        }
      } catch (err) {
        console.warn("Polling scan job error:", err);
      } finally {
        inFlight = false;
      }
    };

    pollOnce();
    const interval = setInterval(pollOnce, 800);

    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [activeJob?.id]);

  // Periksa apakah ada background scan yang sedang berjalan saat dashboard dimuat
  useEffect(() => {
    let savedJobId = null;
    try {
      savedJobId = window.localStorage.getItem("content-detection:active-job-id");
    } catch {}

    if (savedJobId) {
      fetchScanJob(savedJobId)
        .then((data) => {
          if (data?.job && data.job.status === "running") {
            const job = data.job;
            setActiveJob({
              ...job,
              progressPercent:
                typeof job.resultSummary?.progressPercent === "number"
                  ? job.resultSummary.progressPercent
                  : null,
              stageLabel: job.resultSummary?.stageLabel || "",
              crawledPages: Array.isArray(job.resultSummary?.crawledPages)
                ? job.resultSummary.crawledPages
                : [],
            });
            setScanStatus("scanning");
          } else if (data?.job && data.job.status === "completed") {
            try {
              window.localStorage.removeItem("content-detection:active-job-id");
            } catch {}
          }
        })
        .catch(() => {});
    } else {
      fetchScanJobs({ status: "running" })
        .then((data) => {
          const running = data?.jobs || [];
          if (running.length > 0) {
            setActiveJob(running[0]);
            setScanStatus("scanning");
            try {
              window.localStorage.setItem("content-detection:active-job-id", running[0].id);
            } catch {}
          }
        })
        .catch(() => {});
    }
  }, []);

  function navigateToTab(tabId) {
    setActiveTab(tabId);
    if (window.location.hash !== `#${tabId}`) {
      window.location.hash = tabId;
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setUrlError("");
    setEmailError("");
    setScanError("");
    setHistoryDetail(null);
    setSiteSelectionError("");

    let validatedEmail;
    try {
      validatedEmail = validateOfficerEmail(officerEmail);
    } catch (err) {
      setEmailError(err.message);
      setScanStatus("failed");
      return;
    }

    if (scanMode === "batch" || selectedSiteIds.length > 0) {
      const activeSites = sites.filter((site) => site.status === "active");
      const activeIds = activeSites.map((site) => site.id);
      const validSelected = selectedSiteIds.filter((siteId) => activeIds.includes(siteId));
      if (validSelected.length === 0) {
        setSiteSelectionError("Pilih situs aktif yang valid untuk memulai pemeriksaan.");
        setScanStatus("failed");
        return;
      }

      setScanStatus("scanning");
      setScanResult(null);
      setBatchResults(null);
      try {
        const data = await submitSiteScan({
          siteIds: validSelected,
          maxDepth: Number(maxDepth),
          maxPages: Number(maxPages),
          officerEmail: validatedEmail,
          background: true,
        });

        if (data?.jobId) {
          const jobObj = {
            id: data.jobId,
            type: "batch",
            targetUrl: data.targetUrl,
            officerEmail: data.officerEmail,
            startedAt: data.startedAt,
            progressScanned: 0,
            progressTotal: selectedSiteIds.length,
            progressPercent: 2,
            stageLabel: `Mempersiapkan pemindaian ${selectedSiteIds.length} situs aktif...`,
            crawledPages: [],
            status: "running",
          };
          setActiveJob(jobObj);
          setScanStatus("ready");
          try {
            window.localStorage.setItem("content-detection:active-job-id", data.jobId);
          } catch {}
          return;
        }

        const rawResults = data?.results || [];
        setBatchResults(rawResults);

        const allPages = rawResults.flatMap((result) => {
          if (result.result?.pages?.length) {
            return result.result.pages;
          }
          if (result.status === "failed" || result.scanOutcome === "failed") {
            const errInfo = describeCrawlError(result.error);
            return [
              {
                url: result.url,
                scannedAt: new Date().toISOString(),
                depth: 0,
                crawl: {
                  success: false,
                  status: errInfo.httpStatus,
                  title: result.siteName || result.url,
                  error: errInfo,
                },
                textDetection: null,
                defacementDetection: null,
                linkDetection: null,
              },
            ];
          }
          return [];
        });
        setScanResult({ pages: allPages });
        setActiveTab("hasil");
        window.location.hash = "hasil";

        const newNotifications = rawResults.flatMap((result) => {
          if (result.result?.pages?.length) {
            return notificationsFromScan(result.result);
          }
          if (result.status === "failed" || result.scanOutcome === "failed") {
            const errInfo = describeCrawlError(result.error);
            return notificationsFromScan({
              startUrl: result.url,
              pages: [
                {
                  url: result.url,
                  scannedAt: new Date().toISOString(),
                  crawl: { success: false, status: errInfo.httpStatus, error: errInfo },
                },
              ],
            });
          }
          return [];
        });
        pushNotifications(newNotifications);
        setScanStatus("completed");
        await loadHistory();
      } catch (error) {
        setScanStatus("failed");
        setScanError(error.message);
      }
      return;
    }

    try {
      validateTargetUrl(url);
    } catch (error) {
      setUrlError(error.message);
      setScanStatus("failed");
      return;
    }

    setScanStatus("scanning");
    setScanResult(null);
    setBatchResults(null);
    try {
      const data = await submitScan({
        url,
        maxDepth: Number(maxDepth),
        maxPages: Number(maxPages),
        baselineHtml,
        officerEmail: validatedEmail,
        background: true,
      });

      if (data?.jobId) {
        const jobObj = {
          id: data.jobId,
          type: "single",
          targetUrl: data.targetUrl,
          officerEmail: data.officerEmail,
          startedAt: data.startedAt,
          progressScanned: 0,
          progressTotal: Number(maxPages) || 1,
          progressPercent: 2,
          stageLabel: `Mempersiapkan perayapan ${data.targetUrl || url}...`,
          crawledPages: [],
          status: "running",
        };
        setActiveJob(jobObj);
        setScanStatus("ready");
        try {
          window.localStorage.setItem("content-detection:active-job-id", data.jobId);
        } catch {}
        return;
      }

      setScanResult(data);
      setActiveTab("hasil");
      window.location.hash = "hasil";
      const newNotifications = notificationsFromScan(data);
      pushNotifications(newNotifications);
      setScanStatus("completed");
      await loadHistory();
    } catch (error) {
      setScanStatus("failed");
      setScanError(error.message);
    }
  }

  async function handleViewHistory(scanId) {
    setLastDetailScanId(scanId);
    setHistoryDetailLoading(true);
    setHistoryDetailError("");
    setDetailFeedback(null);
    try {
      const data = await fetchScanById(scanId);
      const pageObj = historyToPage(data.scan);
      pageObj.emailNotification = data.emailNotification || pageObj.emailNotification || null;
      setHistoryDetail(pageObj);
      setHistoryDetailError("");
    } catch (error) {
      setHistoryDetail(null);
      setHistoryDetailError(error.message);
    } finally {
      setHistoryDetailLoading(false);
    }
  }

  async function handleResendEmail(scanId) {
    setResendingEmail(true);
    setDetailFeedback(null);
    try {
      const result = await resendScanEmail(scanId);
      if (result?.notification) {
        setHistoryDetail((current) =>
          current ? { ...current, emailNotification: result.notification } : current,
        );
        setScanResult((current) =>
          current
            ? {
                ...current,
                emailNotification: result.notification,
                pages: (current.pages || []).map((p) =>
                  p.id === scanId ? { ...p, emailNotification: result.notification } : p,
                ),
              }
            : current,
        );
      }
      setDetailFeedback({
        tone: result?.success ? "success" : "warning",
        message:
          result?.message ||
          (result?.success
            ? "Email notifikasi berhasil dikirim."
            : "Status pengiriman email: " + (result?.status || "Gagal")),
      });
    } catch (error) {
      setDetailFeedback({
        tone: "danger",
        message: "Gagal memproses pengiriman ulang email: " + error.message,
      });
    } finally {
      setResendingEmail(false);
    }
  }

  async function handleDeleteHistory(scanId) {
    setHistoryDeleteError("");
    setDeletingHistoryId(scanId);
    try {
      await deleteScanById(scanId);
      if (historyDetail?.id === scanId) setHistoryDetail(null);
      await loadHistory();
    } catch (error) {
      setHistoryDeleteError(error.message);
    } finally {
      setDeletingHistoryId("");
    }
  }

  function markNotificationRead(notificationId) {
    setNotifications((current) =>
      current.map((item) =>
        item.id === notificationId ? { ...item, read: true } : item,
      ),
    );
  }

  async function viewNotification(notification) {
    markNotificationRead(notification.id);
    setNotificationOpen(false);
    if (scanResult?.pages?.some((page) => page.id === notification.scanId)) {
      navigateToTab("hasil");
      return;
    }
    if (notification.scanId) {
      await handleViewHistory(notification.scanId);
    } else {
      navigateToTab("hasil");
      return;
    }
    navigateToTab("riwayat");
  }

  const resultPages = scanResult?.pages || [];
  const displayedResultPages = scanResult
    ? resultPages
    : history[0]
      ? [historyToPage(history[0])]
      : [];

  async function handleExportResultPDF() {
    if (!displayedResultPages.length) return;
    setExportingPdf(true);
    setExportSuccessMsg("");
    setDetailFeedback(null);
    try {
      const { exportScanReportPDF } = await import("../../reportExporter.js");
      const firstPage = displayedResultPages[0];
      const matchedSite = sites.find((s) => s.url === firstPage?.url);
      const siteName =
        matchedSite?.name || firstPage?.crawl?.title || firstPage?.url || "Hasil Pemeriksaan";
      exportScanReportPDF({
        siteName,
        url: firstPage?.url,
        scanId: firstPage?.id,
        scannedAt: firstPage?.scannedAt || new Date().toISOString(),
        scanSource: firstPage?.scanSource || "MANUAL",
        pages: displayedResultPages,
        crawlError: firstPage?.crawl?.error,
      });
      setExportSuccessMsg("Laporan PDF berhasil diunduh.");
      setDetailFeedback({ tone: "success", message: "Laporan PDF berhasil diunduh." });
      setTimeout(() => setExportSuccessMsg(""), 4000);
    } catch (err) {
      console.error(err);
      setDetailFeedback({ tone: "danger", message: "Gagal membuat laporan PDF: " + err.message });
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportResultCSV() {
    if (!displayedResultPages.length) return;
    setDetailFeedback(null);
    try {
      const { exportScanDetailToCSV } = await import("../../reportExporter.js");
      const firstPage = displayedResultPages[0];
      const matchedSite = sites.find((s) => s.url === firstPage?.url);
      const siteName =
        matchedSite?.name || firstPage?.crawl?.title || firstPage?.url || "Hasil Pemeriksaan";
      exportScanDetailToCSV({
        siteName,
        url: firstPage?.url,
        scannedAt: firstPage?.scannedAt || new Date().toISOString(),
        pages: displayedResultPages,
        scanId: firstPage?.id,
      });
      setExportSuccessMsg("Data CSV berhasil diunduh.");
      setDetailFeedback({ tone: "success", message: "Data CSV berhasil diunduh." });
      setTimeout(() => setExportSuccessMsg(""), 4000);
    } catch (err) {
      console.error(err);
      setDetailFeedback({ tone: "danger", message: "Gagal membuat data CSV: " + err.message });
    }
  }

  async function handleExportSinglePDF(scan) {
    setExportingPdf(true);
    setDetailFeedback(null);
    try {
      const { exportScanReportPDF } = await import("../../reportExporter.js");
      const matchedSite = sites.find((s) => s.url === scan.url);
      const siteName = matchedSite?.name || scan.title || scan.url;
      const pageList = scan.pages ? scan.pages : [historyToPage(scan)];
      exportScanReportPDF({
        siteName,
        url: scan.url,
        scanId: scan.id,
        scannedAt: scan.scannedAt,
        scanSource: scan.scanSource || "MANUAL",
        pages: pageList,
        crawlError: scan.crawlMetadata?.error || scan.crawl?.error,
      });
      setExportSuccessMsg("Laporan PDF berhasil diunduh.");
      setDetailFeedback({ tone: "success", message: "Laporan PDF berhasil diunduh." });
      setTimeout(() => setExportSuccessMsg(""), 4000);
    } catch (err) {
      console.error(err);
      setDetailFeedback({ tone: "danger", message: "Gagal membuat laporan PDF: " + err.message });
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportSingleCSV(scan) {
    setDetailFeedback(null);
    try {
      const { exportScanDetailToCSV } = await import("../../reportExporter.js");
      const matchedSite = sites.find((s) => s.url === scan.url);
      const siteName = matchedSite?.name || scan.title || scan.url;
      const pageList = scan.pages ? scan.pages : [historyToPage(scan)];
      exportScanDetailToCSV({
        siteName,
        url: scan.url,
        scannedAt: scan.scannedAt,
        pages: pageList,
        scanId: scan.id,
      });
      setExportSuccessMsg("Data CSV berhasil diunduh.");
      setDetailFeedback({ tone: "success", message: "Data CSV berhasil diunduh." });
      setTimeout(() => setExportSuccessMsg(""), 4000);
    } catch (err) {
      console.error(err);
      setDetailFeedback({ tone: "danger", message: "Gagal membuat data CSV: " + err.message });
    }
  }

  async function handleExportHistoryListCSV(customHistory) {
    try {
      const { exportHistoryListToCSV } = await import("../../reportExporter.js");
      const listToExport = Array.isArray(customHistory) ? customHistory : history;
      exportHistoryListToCSV(listToExport, sites);
      setExportSuccessMsg("Rekap riwayat CSV berhasil diunduh.");
      setTimeout(() => setExportSuccessMsg(""), 4000);
    } catch (err) {
      console.error(err);
      setDetailFeedback({ tone: "danger", message: "Gagal membuat rekap CSV: " + err.message });
    }
  }

  const targetHost = hostLabel(url);
  const pagesWithIndications = history.filter(
    (scan) => summarizeIndications(historyToPage(scan)).total > 0,
  ).length;

  const totalSites = sites.length;
  const totalScans = history.length;
  const sitesWithIndications = pagesWithIndications;

  const activityData = useMemo(() => {
    if (Array.isArray(statsActivity) && statsActivity.length > 0) {
      return statsActivity;
    }
    const days = [];
    const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
    const fullDayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
    const now = new Date();

    const countsByDay = {};
    for (const scan of history) {
      if (!scan.scannedAt) continue;
      const d = new Date(scan.scannedAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      countsByDay[key] = (countsByDay[key] || 0) + 1;
    }

    for (let i = activityDays - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const monthShort = d.toLocaleDateString("id-ID", { month: "short" });
      days.push({
        date: key,
        label: dayNames[d.getDay()],
        fullDay: fullDayNames[d.getDay()],
        shortDate: `${d.getDate()} ${monthShort}`,
        value: countsByDay[key] || 0,
        isToday: i === 0,
      });
    }

    return days;
  }, [statsActivity, history, activityDays]);

  const distributionData = useMemo(() => {
    const categoryCounts = {};
    for (const scan of history) {
      const page = historyToPage(scan);
      const summary = summarizeIndications(page);
      for (const cat of summary.categories) {
        categoryCounts[cat.label] = (categoryCounts[cat.label] || 0) + cat.count;
      }
    }

    const palette = [
      tokens.categories.gambling,
      tokens.categories.fraud,
      tokens.categories.pornography,
      tokens.categories.link,
      tokens.categories.defacement,
      tokens.primary,
    ];

    const entries = Object.entries(categoryCounts);
    return entries.map(([label, value], idx) => ({
      label,
      value,
      color: palette[idx % palette.length],
    }));
  }, [history]);

  return (
    <AppShell
      activeRoute={activeTab}
      onNavigate={navigateToTab}
      user={userObj}
      onLogout={onLogout}
      connection={apiHealth}
      notifications={notifications}
      unreadCount={unreadCount}
      notificationOpen={notificationOpen}
      onToggleNotification={() => setNotificationOpen((open) => !open)}
      onMarkNotificationRead={markNotificationRead}
      onMarkAllNotificationsRead={() =>
        setNotifications((current) =>
          current.map((item) => ({ ...item, read: true })),
        )
      }
      onViewNotification={viewNotification}
    >
      {logoutError && <Alert tone="danger">{logoutError}</Alert>}

      <Suspense
        fallback={
          <div style={{ padding: "32px 0", display: "flex", justifyContent: "center" }}>
            <Spinner label="Memuat halaman..." />
          </div>
        }
      >
        {activeTab === "ringkasan" && (
        <OverviewPage
          totalSites={totalSites}
          totalScans={totalScans}
          sitesWithIndications={sitesWithIndications}
          activityData={activityData}
          activityDays={activityDays}
          onActivityDaysChange={setActivityDays}
          distributionData={distributionData}
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
          onRefreshHistory={() => {
            loadHistory();
            loadScanStats(activityDays);
          }}
          onNavigate={navigateToTab}
          onViewHistory={handleViewHistory}
          historyToPage={historyToPage}
          summarizeIndications={summarizeIndications}
          sites={sites}
        />
      )}

      {activeTab === "pemeriksaan" && (
        <ScanWorkbenchPage
          mode={scanMode}
          onModeChange={(nextMode) => {
            setScanMode(nextMode);
            setUrlError("");
            setSiteSelectionError("");
            setScanError("");
          }}
          url={url}
          onUrlChange={(value) => {
            setUrl(value);
            if (urlError) setUrlError("");
          }}
          urlError={urlError}
          targetHost={targetHost}
          officerEmail={officerEmail}
          onOfficerEmailChange={(value) => {
            setOfficerEmail(value);
            if (emailError) setEmailError("");
          }}
          emailError={emailError}
          maxDepth={maxDepth}
          onMaxDepthChange={setMaxDepth}
          maxPages={maxPages}
          onMaxPagesChange={setMaxPages}
          baselineHtml={baselineHtml}
          onBaselineHtmlChange={setBaselineHtml}
          sites={sites}
          selectedSiteIds={selectedSiteIds}
          onSelectedSiteIdsChange={(ids) => {
            setSelectedSiteIds(ids);
            if (siteSelectionError) setSiteSelectionError("");
          }}
          siteSelectionError={siteSelectionError}
          activeJob={activeJob}
          scanStatus={scanStatus}
          scanError={scanError}
          batchResults={batchResults}
          scanResultPages={resultPages}
          resultPagesCount={resultPages.length}
          onSubmit={handleSubmit}
          onNavigate={navigateToTab}
        />
      )}

      {activeTab === "situs" && (
        <SitesPage
          sites={sites}
          loading={sitesLoading}
          error={sitesError}
          onRefresh={loadSites}
          onCreateSite={handleCreateSite}
          onUpdateSite={handleUpdateSite}
          onDeleteSite={handleDeleteSite}
        />
      )}

      {activeTab === "jadwal" && (
        <SchedulesPage
          schedules={schedules}
          sites={sites}
          loading={schedulesLoading}
          error={schedulesError}
          onRefresh={loadSchedules}
          onCreateSchedule={handleCreateSchedule}
          onUpdateSchedule={handleUpdateSchedule}
          onDeleteSchedule={handleDeleteSchedule}
          onRunNow={handleRunScheduleNow}
        />
      )}

      {activeTab === "hasil" && (
        <ScanDetail
          mode="results"
          pages={displayedResultPages}
          batchResults={batchResults}
          crawlSummary={scanResult?.crawlSummary || null}
          sites={sites}
          emailNotification={scanResult?.emailNotification || displayedResultPages[0]?.emailNotification || null}
          onNavigate={navigateToTab}
          onExportPDF={handleExportResultPDF}
          onExportCSV={handleExportResultCSV}
          onResendEmail={handleResendEmail}
          exportingPdf={exportingPdf}
          resendingEmail={resendingEmail}
          feedback={detailFeedback}
          onClearFeedback={() => setDetailFeedback(null)}
          onExceptionUpdated={() => {
            loadHistory();
            loadScanStats(activityDays);
          }}
        />
      )}

      {activeTab === "pengecualian" && (
        <ExceptionsPage
          onChanged={() => {
            loadHistory();
            loadScanStats(activityDays);
          }}
        />
      )}

      {activeTab === "pengguna" && (
        <UsersPage currentUsername={userObj.username} currentRole={userObj.role} />
      )}

      {activeTab === "log-aktivitas" && (
        <ActivityLogsPage currentRole={userObj.role} />
      )}

      {activeTab === "riwayat" && (
        <div className="history-tab-wrap">
          {!historyDetail && !historyDetailLoading && !historyDetailError ? (
            <HistoryPage
              history={history}
              historyLoading={historyLoading}
              historyError={historyError}
              historyDeleteError={historyDeleteError}
              sites={sites}
              onRefreshHistory={loadHistory}
              onDeleteHistory={handleDeleteHistory}
              onViewHistory={handleViewHistory}
              onExportListCSV={handleExportHistoryListCSV}
              onExportSinglePDF={handleExportSinglePDF}
              onResendEmail={handleResendEmail}
              onNavigate={navigateToTab}
              historyToPage={historyToPage}
              summarizeIndications={summarizeIndications}
              deletingHistoryId={deletingHistoryId}
              exportSuccessMsg={exportSuccessMsg}
              onClearExportSuccessMsg={() => setExportSuccessMsg("")}
            />
          ) : (
            <ScanDetail
              mode="history"
              pages={historyDetail ? [historyDetail] : []}
              sites={sites}
              emailNotification={historyDetail?.emailNotification || null}
              loading={historyDetailLoading}
              error={historyDetailError}
              onRetry={() => lastDetailScanId && handleViewHistory(lastDetailScanId)}
              onBack={() => {
                setHistoryDetail(null);
                setHistoryDetailError("");
                setDetailFeedback(null);
              }}
              onNavigate={navigateToTab}
              onExportPDF={() => historyDetail && handleExportSinglePDF(historyDetail)}
              onExportCSV={() => historyDetail && handleExportSingleCSV(historyDetail)}
              onResendEmail={handleResendEmail}
              exportingPdf={exportingPdf}
              resendingEmail={resendingEmail}
              feedback={detailFeedback}
              onClearFeedback={() => setDetailFeedback(null)}
              onExceptionUpdated={() => {
                loadHistory();
                loadScanStats(activityDays);
                if (lastDetailScanId) handleViewHistory(lastDetailScanId);
              }}
            />
          )}
        </div>
      )}
      </Suspense>
    </AppShell>
  );
}
