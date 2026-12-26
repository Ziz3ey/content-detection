const { randomUUID } = require("node:crypto");
const { classifyCrawlIssue } = require("../utils/error-classifier");

function createScanWorkerService({
  scanJobs,
  scan,
  sites,
  scans = null,
  notificationService,
  logger = console,
}) {
  // Pulihkan job yang menggantung jika server sempat restart/mati
  if (scanJobs && typeof scanJobs.findRunning === "function") {
    try {
      const dangling = scanJobs.findRunning();
      for (const job of dangling) {
        logger.warn?.(`[ScanWorker] Menandai job menggantung ${job.id} sebagai failed (server restart).`);
        scanJobs.update(job.id, {
          status: "failed",
          errorMessage: "Proses pemindaian terhenti karena server/backend mengalami restart.",
          completedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      logger.error?.("[ScanWorker] Gagal memulihkan status job running:", err.message);
    }
  }

  async function recordAndNotifyFallbackFailure({
    url,
    title = null,
    error,
    scanSource = "MANUAL",
    officerEmail = null,
    startedAt = null,
  }) {
    const classified = classifyCrawlIssue({ error, url });
    let savedRecord = {
      url,
      scannedAt: new Date().toISOString(),
      crawlStatus: "failed",
      httpStatus: classified.httpStatus || null,
      contentType: null,
      title,
      crawlMetadata: { depth: 0, links: [], error: classified },
      scanSource,
      officerEmail: officerEmail || null,
      textDetection: null,
      defacementDetection: null,
      defacementDetectionStatus: "skipped",
      linkDetection: null,
    };

    if (scans && typeof scans.create === "function") {
      try {
        savedRecord = scans.create(savedRecord);
      } catch (saveErr) {
        logger.error?.("[ScanWorker] Gagal menyimpan catatan error pemindaian:", saveErr.message);
      }
    }

    let emailNotification = null;
    if (notificationService && typeof notificationService.notifyScanResults === "function") {
      try {
        emailNotification = await notificationService.notifyScanResults({
          startUrl: url,
          records: [savedRecord],
          officerEmail,
          notifyOnClean: true,
          startedAt: startedAt || savedRecord.scannedAt,
          completedAt: new Date().toISOString(),
        });
      } catch (notifyErr) {
        logger.error?.("[ScanWorker] Gagal mengirim notifikasi error pemindaian:", notifyErr.message);
      }
    }

    return { classified, savedRecord, emailNotification };
  }

  function createThrottledJobUpdater(jobId) {
    let lastUpdateAt = 0;
    let lastStage = "";
    let lastPct = -1;

    return (payload) => {
      if (!payload || typeof payload !== "object") return;
      const now = Date.now();
      const stageChanged = (payload.stageLabel || "") !== lastStage;
      const pctChanged = (payload.progressPercent ?? -1) !== lastPct;
      if (!stageChanged && !pctChanged && now - lastUpdateAt < 250) {
        return;
      }
      lastUpdateAt = now;
      lastStage = payload.stageLabel || "";
      lastPct = payload.progressPercent ?? -1;

      try {
        scanJobs.update(jobId, {
          ...(typeof payload.progressScanned === "number"
            ? { progressScanned: payload.progressScanned }
            : {}),
          ...(typeof payload.progressTotal === "number" && payload.progressTotal > 0
            ? { progressTotal: payload.progressTotal }
            : {}),
          resultSummary: {
            phase: payload.phase || "running",
            stageLabel: payload.stageLabel || "Memindai situs...",
            progressPercent:
              typeof payload.progressPercent === "number" ? payload.progressPercent : 0,
            crawledPages: Array.isArray(payload.crawledPages) ? payload.crawledPages : [],
          },
        });
      } catch {
        // Abaikan gangguan sementara pembaruan progres agar scan tidak berhenti
      }
    };
  }

  /**
   * Menjalankan pemindaian single URL secara asinkron di latar belakang.
   */
  async function dispatchSingleScan({ input, officerEmail, initiatedBy = null }) {
    const jobId = `job-${randomUUID().substring(0, 12)}`;
    const startUrl = input.crawler.startUrl;
    const startedAt = new Date().toISOString();

    const job = scanJobs.create({
      id: jobId,
      type: "single",
      targetUrl: startUrl,
      officerEmail,
      status: "running",
      progressScanned: 0,
      progressTotal: input.crawler.maxPages || 1,
      resultSummary: {
        phase: "crawling",
        stageLabel: `Mempersiapkan perayapan ${startUrl}...`,
        progressPercent: 2,
        crawledPages: [],
      },
      startedAt,
    });

    logger.info?.(`[ScanWorker] Background single scan job dibuat: ${jobId} untuk ${startUrl} [Petugas: ${officerEmail}]`);

    // Jalankan secara asinkron terlepas dari request HTTP
    setImmediate(async () => {
      const pushProgress = createThrottledJobUpdater(jobId);
      const onProgress = (update) => {
        pushProgress({
          phase: update.phase,
          stageLabel: update.stageLabel,
          progressScanned: update.progressScanned,
          progressTotal: update.progressTotal,
          progressPercent: update.progressPercent,
          crawledPages: update.recentPages,
        });
      };

      try {
        const scanResult = await scan(
          {
            ...input,
            officerEmail,
            initiatedBy: initiatedBy || input.initiatedBy || null,
            startedAt,
          },
          { onProgress },
        );

        const pages = scanResult?.pages || [];
        const indicationsCount = pages.filter((p) => {
          const textDet = p.textDetection?.data?.detected === true;
          const linkDet = p.linkDetection?.data?.detected === true;
          const defDet = p.defacementDetection?.data?.detected === true;
          const sslDet = Boolean(p.sslWarning || p.crawl?.sslWarning);
          return textDet || linkDet || defDet || sslDet;
        }).length;
        const failedPagesCount = pages.filter(
          (p) =>
            p.crawl?.success === false ||
            p.crawlStatus === "failed" ||
            (typeof p.crawl?.status === "number" && p.crawl.status >= 400),
        ).length;

        scanJobs.update(jobId, {
          status: "completed",
          progressScanned: pages.length,
          progressTotal: pages.length,
          resultSummary: {
            startUrl,
            totalPages: pages.length,
            indicationsCount,
            failedPagesCount,
            crawlSummary: scanResult?.crawlSummary || null,
            pages,
            emailNotification: scanResult?.emailNotification || null,
          },
          completedAt: new Date().toISOString(),
        });

        logger.info?.(`[ScanWorker] Job ${jobId} selesai. ${pages.length} halaman dipindai, ${indicationsCount} terindikasi, ${failedPagesCount} gagal/eror.`);
      } catch (error) {
        logger.error?.(`[ScanWorker] Job ${jobId} gagal:`, error.message);
        const { classified } = await recordAndNotifyFallbackFailure({
          url: startUrl,
          error,
          scanSource: input.scanSource || "MANUAL",
          officerEmail,
          startedAt,
        });

        scanJobs.update(jobId, {
          status: "failed",
          errorMessage: classified.message || error.message || "Pemindaian latar belakang gagal.",
          completedAt: new Date().toISOString(),
        });
      }
    });

    return job;
  }

  /**
   * Menjalankan pemindaian beberapa situs terdaftar secara asinkron di latar belakang.
   */
  async function dispatchBatchScan({ siteIds, maxDepth, maxPages, officerEmail, initiatedBy = null }) {
    const jobId = `job-batch-${randomUUID().substring(0, 12)}`;
    const startedAt = new Date().toISOString();

    const selectedSites = [];
    for (const siteId of siteIds) {
      const site = sites.findById(String(siteId));
      if (site && site.status === "active") {
        selectedSites.push(site);
      }
    }

    const job = scanJobs.create({
      id: jobId,
      type: "batch",
      targetUrl: selectedSites.map((s) => s.name).join(", ") || "Batch Sites",
      officerEmail,
      status: "running",
      progressScanned: 0,
      progressTotal: selectedSites.length,
      resultSummary: {
        phase: "crawling",
        stageLabel: `Memulai pemindaian ${selectedSites.length} situs terdaftar...`,
        progressPercent: 2,
        crawledPages: [],
      },
      startedAt,
    });

    logger.info?.(`[ScanWorker] Background batch scan job dibuat: ${jobId} untuk ${selectedSites.length} situs [Petugas: ${officerEmail}]`);

    setImmediate(async () => {
      const pushBatchProgress = createThrottledJobUpdater(jobId);
      const results = [];
      const allPages = [];
      let totalPagesAllSites = 0;
      let totalIndicationsAllSites = 0;
      let totalFailedPagesAllSites = 0;
      let batchEmailNotification = null;

      for (let i = 0; i < selectedSites.length; i++) {
        const site = selectedSites[i];
        const baselinesByUrl = site.baselineHtml ? { [site.url]: site.baselineHtml } : {};
        const effectiveMaxDepth = maxDepth !== undefined ? Number(maxDepth) : (site.maxDepth ?? 1);
        const effectiveMaxPages = maxPages !== undefined ? Number(maxPages) : (site.maxPages ?? 20);

        const crawlerInput = {
          crawler: {
            startUrl: site.url,
            allowedHosts: [site.allowedHost],
            maxDepth: effectiveMaxDepth,
            maxPages: effectiveMaxPages,
            requestDelayMs: 250,
            requestTimeoutMs: 10000,
          },
          baselinesByUrl,
          officerEmail,
          initiatedBy,
          startedAt,
        };

        try {
          const scanResult = await scan(crawlerInput, {
            onProgress: (update) => {
              const siteFraction =
                typeof update?.progressPercent === "number"
                  ? Math.min(1, Math.max(0, update.progressPercent / 100))
                  : 0.1;
              const overallPct = Math.min(
                99,
                Math.max(
                  1,
                  Math.round(
                    ((i + siteFraction) / Math.max(1, selectedSites.length)) * 100,
                  ),
                ),
              );
              pushBatchProgress({
                phase: update?.phase || "crawling",
                stageLabel: `[Situs ${i + 1}/${selectedSites.length}] ${site.name}: ${update?.stageLabel || "Memindai..."}`,
                progressScanned: i,
                progressTotal: selectedSites.length,
                progressPercent: overallPct,
                crawledPages: update?.recentPages || [],
              });
            },
          });
          const pages = scanResult?.pages || [];
          totalPagesAllSites += pages.length;
          allPages.push(...pages);
          if (scanResult?.emailNotification) {
            batchEmailNotification = scanResult.emailNotification;
          }

          const hasPages = pages.length > 0;
          const allSuccess = hasPages && pages.every((p) => p.crawl?.success === true);
          const allFailed = hasPages && pages.every((p) => p.crawl?.success === false);
          const scanOutcome = !hasPages || allFailed ? "failed" : allSuccess ? "success" : "partial";

          const siteIndications = pages.filter((p) => {
            const textDet = p.textDetection?.data?.detected === true;
            const linkDet = p.linkDetection?.data?.detected === true;
            const defDet = p.defacementDetection?.data?.detected === true;
            const sslDet = Boolean(p.sslWarning || p.crawl?.sslWarning);
            return textDet || linkDet || defDet || sslDet;
          }).length;
          const siteFailed = pages.filter(
            (p) =>
              p.crawl?.success === false ||
              p.crawlStatus === "failed" ||
              (typeof p.crawl?.status === "number" && p.crawl.status >= 400),
          ).length;
          totalIndicationsAllSites += siteIndications;
          totalFailedPagesAllSites += siteFailed;

          results.push({
            siteId: site.id,
            siteName: site.name,
            url: site.url,
            status: "completed",
            scanOutcome,
            result: scanResult,
          });
        } catch (err) {
          logger.error?.(`[ScanWorker] Batch scan error untuk site ${site.name}:`, err.message);
          const { classified, savedRecord, emailNotification } =
            await recordAndNotifyFallbackFailure({
              url: site.url,
              title: site.name,
              error: err,
              scanSource: "MANUAL",
              officerEmail,
              startedAt,
            });
          if (emailNotification) {
            batchEmailNotification = emailNotification;
          }
          totalFailedPagesAllSites += 1;
          totalPagesAllSites += 1;

          results.push({
            siteId: site.id,
            siteName: site.name,
            url: site.url,
            status: "failed",
            scanOutcome: "failed",
            error: classified,
          });
          allPages.push({
            id: savedRecord?.id || undefined,
            url: site.url,
            scannedAt: savedRecord?.scannedAt || new Date().toISOString(),
            officerEmail: officerEmail || null,
            crawl: {
              status: classified.httpStatus || null,
              title: site.name,
              depth: 0,
              success: false,
              error: classified,
            },
            textDetection: null,
            defacementDetection: null,
            linkDetection: null,
            emailNotification,
          });
        }

        scanJobs.update(jobId, {
          progressScanned: i + 1,
          progressTotal: selectedSites.length,
          resultSummary: {
            phase: i + 1 >= selectedSites.length ? "saving" : "crawling",
            stageLabel: `${i + 1} dari ${selectedSites.length} situs selesai diproses...`,
            progressPercent: Math.min(
              99,
              Math.round(((i + 1) / Math.max(1, selectedSites.length)) * 100),
            ),
            crawledPages: [],
          },
        });
      }

      scanJobs.update(jobId, {
        status: "completed",
        progressScanned: selectedSites.length,
        progressTotal: selectedSites.length,
        resultSummary: {
          results,
          scanned: results.length,
          totalPages: totalPagesAllSites,
          indicationsCount: totalIndicationsAllSites,
          failedPagesCount: totalFailedPagesAllSites,
          pages: allPages,
          emailNotification: batchEmailNotification,
        },
        completedAt: new Date().toISOString(),
      });

      logger.info?.(`[ScanWorker] Batch job ${jobId} selesai. ${results.length} situs diproses.`);
    });

    return job;
  }

  function getJob(jobId) {
    return scanJobs.findById(jobId);
  }

  function listJobs(limit = 20, options = {}) {
    return scanJobs.findRecent(limit, options);
  }

  function getActiveJobs() {
    return scanJobs.findRunning();
  }

  return {
    dispatchSingleScan,
    dispatchBatchScan,
    getJob,
    listJobs,
    getActiveJobs,
  };
}

module.exports = { createScanWorkerService };
