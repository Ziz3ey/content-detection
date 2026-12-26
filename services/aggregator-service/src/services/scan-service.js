/*
 * ALUR KERJA PEMINDAIAN END-TO-END (Scan Service):
 * 1. Minta crawler-service merayapi URL target sesuai batas kedalaman dan jumlah halaman.
 * 2. Untuk setiap halaman yang berhasil dirayapi, pecah teks panjang menjadi chunk (dengan overlap 300 karakter) bila melewati batas API.
 * 3. Kirim setiap halaman ke aggregator-service untuk menjalankan deteksi teks, defacement, dan tautan.
 * 4. Perkaya lokasi temuan (bagian HTML, selector, baris), simpan seluruh hasil ke SQLite (scans).
 * 5. Kirim notifikasi email otomatis melalui notification-service jika ada indikasi/error atau pada scan terjadwal.
 */
const { MAX_TEXT_LENGTH } = require("../config/aggregator-config");
const { DownstreamError } = require("../clients/json-service-client");
const { classifyCrawlIssue } = require("../utils/error-classifier");
const { enrichDetectionsWithLocation } = require("../utils/finding-location");

const TEXT_CHUNK_SIZE = Math.min(9500, MAX_TEXT_LENGTH);
const TEXT_CHUNK_OVERLAP = 300;

function splitTextIntoChunks(text, chunkSize = TEXT_CHUNK_SIZE, overlap = TEXT_CHUNK_OVERLAP) {
  const step = Math.max(1, chunkSize - overlap);
  const chunks = [];
  for (let offset = 0; offset < text.length; offset += step) {
    const slice = text.slice(offset, offset + chunkSize);
    if (slice.trim().length > 0) {
      chunks.push({ text: slice, offset });
    }
    if (offset + chunkSize >= text.length) {
      break;
    }
  }
  return chunks;
}

function mergeTextChunkResults(chunkResults) {
  const successful = chunkResults.filter((item) => item.textDetection?.success === true);
  if (successful.length === 0) {
    return chunkResults[0]?.textDetection || detectorFailure("DETECTOR_ORCHESTRATION_FAILED", "Text detector failed.");
  }

  const matchesByCategory = new Map();
  const seenKeys = new Set();

  for (const { offset, textDetection } of successful) {
    const categories = Array.isArray(textDetection.data?.categories) ? textDetection.data.categories : [];
    for (const catEntry of categories) {
      const category = catEntry.category;
      if (!category) continue;
      if (!matchesByCategory.has(category)) {
        matchesByCategory.set(category, []);
      }
      const matches = Array.isArray(catEntry.matches) ? catEntry.matches : [];
      for (const match of matches) {
        const start = Number.isInteger(match.start) ? offset + match.start : match.start;
        const end = Number.isInteger(match.end) ? offset + match.end : match.end;
        const dedupeKey = `${category}:${match.pattern}:${start ?? ""}:${end ?? ""}`;
        if (seenKeys.has(dedupeKey)) {
          continue;
        }
        seenKeys.add(dedupeKey);
        matchesByCategory.get(category).push({
          ...match,
          ...(start !== undefined ? { start } : {}),
          ...(end !== undefined ? { end } : {}),
        });
      }
    }
  }

  const mergedCategories = Array.from(matchesByCategory.entries())
    .filter(([, matches]) => matches.length > 0)
    .map(([category, matches]) => ({ category, matches }));

  return {
    success: true,
    data: {
      detected: mergedCategories.length > 0,
      categories: mergedCategories,
    },
  };
}

function detectorFailure(code, message) {
  return { success: false, error: { code, message } };
}

function detectorStatus(result) {
  if (result === null) {
    return "skipped";
  }
  return result.success === true ? "success" : "failed";
}

function toLiveTraceEntry(page, phaseStatus = null, classifiedError = null) {
  let shortPath = page?.url || "/";
  try {
    const parsed = new URL(page.url);
    shortPath = `${parsed.pathname}${parsed.search}` || "/";
  } catch {
    // keep raw url
  }

  const ok = page?.success !== false;
  let status = ok ? "Ditelusuri" : "Gagal";
  let tone = ok ? "success" : "danger";
  if (phaseStatus) {
    status = phaseStatus.status;
    tone = phaseStatus.tone;
  } else if (!ok && typeof page?.status === "number" && page.status >= 400) {
    status = `HTTP ${page.status}`;
  }

  return {
    depth: `D${page?.depth ?? 0}`,
    path: shortPath,
    http: page?.status ? String(page.status) : "---",
    status,
    tone,
    ...(classifiedError?.title || page?.error?.title
      ? { reason: classifiedError?.title || page.error.title }
      : {}),
  };
}

function createScanService({
  crawlerClient,
  analyze,
  scans,
  exceptions = null,
  notificationService,
  logger = console,
}) {
  return async function scan(input, options = {}) {
    const onProgress = typeof options?.onProgress === "function" ? options.onProgress : null;
    const maxPagesBudget = Number(input?.crawler?.maxPages) || 1;
    const liveEntries = new Map();

    const emitProgress = (payload) => {
      if (!onProgress) return;
      try {
        onProgress({
          ...payload,
          recentPages: Array.from(liveEntries.values()).slice(-8),
        });
      } catch {
        // Jangan gagalkan proses scan bila callback progress bermasalah
      }
    };

    logger.info?.("Scan started.");
    emitProgress({
      phase: "crawling",
      stageLabel: `Menghubungi ${input.crawler.startUrl}...`,
      progressScanned: 0,
      progressTotal: maxPagesBudget,
      progressPercent: 4,
    });

    const crawlResponse =
      onProgress && typeof crawlerClient.crawlStream === "function"
        ? await crawlerClient.crawlStream(input.crawler, (evt) => {
            if (!evt || typeof evt !== "object") return;
            if (evt.type === "stage") {
              const discovered = Math.min(
                maxPagesBudget,
                Math.max(1, evt.discoveredCount || evt.crawledCount || 1),
              );
              const basePct = Math.min(
                58,
                Math.max(
                  6,
                  Math.round(6 + ((evt.crawledCount || 0) / Math.max(1, discovered)) * 50),
                ),
              );
              const label =
                evt.stage === "checking_robots"
                  ? "Memeriksa aturan robots.txt situs target..."
                  : `Mengunduh halaman (${Math.max(1, evt.crawledCount || 1)}/${discovered})...`;
              emitProgress({
                phase: "crawling",
                stageLabel: label,
                progressScanned: Math.max(0, (evt.crawledCount || 1) - 1),
                progressTotal: discovered,
                progressPercent: basePct,
              });
            } else if (evt.type === "progress") {
              if (evt.page?.url) {
                const errInfo =
                  evt.page.success === false
                    ? classifyCrawlIssue({
                        error: evt.page.error,
                        httpStatus: evt.page.status,
                        url: evt.page.url,
                      })
                    : null;
                liveEntries.set(
                  evt.page.url,
                  toLiveTraceEntry(evt.page, null, errInfo),
                );
              }
              const crawledCount = evt.crawledCount || liveEntries.size;
              const discovered = Math.min(
                maxPagesBudget,
                Math.max(crawledCount, evt.discoveredCount || crawledCount, 1),
              );
              const crawlPercent = Math.min(
                60,
                Math.max(10, Math.round(8 + (crawledCount / discovered) * 52)),
              );
              emitProgress({
                phase: "crawling",
                stageLabel: `Merayapi situs (${crawledCount} dari ${discovered} halaman)...`,
                progressScanned: crawledCount,
                progressTotal: discovered,
                progressPercent: crawlPercent,
              });
            }
          })
        : await crawlerClient.crawl(input.crawler);

    const pages = crawlResponse.data.pages;
    const crawlSummary = crawlResponse.data.summary || null;
    logger.info?.(`Crawler returned ${pages.length} page result(s).`);

    for (const page of pages) {
      if (page?.url && !liveEntries.has(page.url)) {
        const errInfo =
          page.success === false
            ? classifyCrawlIssue({ error: page.error, httpStatus: page.status, url: page.url })
            : null;
        liveEntries.set(page.url, toLiveTraceEntry(page, null, errInfo));
      }
    }

    const totalPagesCount = pages.length;
    if (totalPagesCount > 0) {
      emitProgress({
        phase: "analyzing",
        stageLabel: `Perayapan selesai (${totalPagesCount} halaman). Memulai analisis detektor...`,
        progressScanned: 0,
        progressTotal: totalPagesCount,
        progressPercent: 60,
      });
    }

    const responsePages = [];
    const records = [];
    const scanSource = input.scanSource === "SCHEDULED" ? "SCHEDULED" : "MANUAL";

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const page = pages[pageIdx];
      let detections;
      const baselineHtml = input.baselinesByUrl?.[page.url];
      const enrichedCrawlError = !page.success
        ? classifyCrawlIssue({
            error: page.error,
            httpStatus: page.status,
            url: page.url,
          })
        : null;

      if (page.success && page.url) {
        liveEntries.set(
          page.url,
          toLiveTraceEntry(page, { status: "Menganalisis...", tone: "neutral" }),
        );
        emitProgress({
          phase: "analyzing",
          stageLabel: `Menganalisis konten halaman ${pageIdx + 1} dari ${totalPagesCount}...`,
          progressScanned: pageIdx,
          progressTotal: totalPagesCount,
          progressPercent: Math.min(95, Math.round(60 + (pageIdx / Math.max(1, totalPagesCount)) * 35)),
        });
      }

      if (!page.success) {
        const failure = detectorFailure(
          "CRAWL_FAILED",
          "Detectors were not run because crawling failed.",
        );
        detections = {
          textDetection: failure,
          defacementDetection: failure,
          linkDetection: failure,
        };
      } else {
        try {
          const rawText = typeof page.text === "string" ? page.text : "";
          const links = Array.isArray(page.links) ? page.links : [];
          const baselinePayload = baselineHtml === undefined
            ? { skipDefacement: true }
            : { baseline: { html: baselineHtml } };

          if (rawText.trim().length === 0) {
            detections = await analyze({
              url: page.url,
              text: ".",
              html: page.html,
              links,
              ...baselinePayload,
            });
          } else if (rawText.length <= MAX_TEXT_LENGTH) {
            detections = await analyze({
              url: page.url,
              text: rawText,
              html: page.html,
              links,
              ...baselinePayload,
            });
          } else {
            const chunks = splitTextIntoChunks(rawText);
            detections = await analyze({
              url: page.url,
              text: chunks[0].text,
              html: page.html,
              links,
              ...baselinePayload,
            });

            if (chunks.length > 1) {
              const chunkResults = [{ offset: chunks[0].offset, textDetection: detections.textDetection }];
              for (let i = 1; i < chunks.length; i += 1) {
                const extraResult = await analyze({
                  url: page.url,
                  text: chunks[i].text,
                  html: "",
                  links: [],
                  skipDefacement: true,
                });
                chunkResults.push({ offset: chunks[i].offset, textDetection: extraResult.textDetection });
              }
              detections = {
                ...detections,
                textDetection: mergeTextChunkResults(chunkResults),
              };
            }
          }
          detections = enrichDetectionsWithLocation({ page, detections });
        } catch (error) {
          const message =
            error instanceof DownstreamError
              ? error.message
              : "Detector orchestration failed.";
          const failure = detectorFailure(
            error.code || "DETECTOR_ORCHESTRATION_FAILED",
            message,
          );
          detections = {
            textDetection: failure,
            defacementDetection: failure,
            linkDetection: failure,
          };
        }
      }

      if (baselineHtml === undefined && page.success) {
        detections.defacementDetection = detectorFailure(
          "BASELINE_NOT_PROVIDED",
          "Defacement indication was skipped because no baseline was supplied for this URL.",
        );
      }

      const crawlStatus = page.success ? "success" : "failed";
      const textResult = page.success ? detections.textDetection : null;
      const defacementResult =
        page.success && baselineHtml !== undefined
          ? detections.defacementDetection
          : null;
      const linkResult = page.success ? detections.linkDetection : null;
      const pageWarnings = Array.isArray(page.crawlWarnings) ? page.crawlWarnings : [];

      const crawlMetadata = {
        depth: page.depth,
        links: page.links || [],
        error: enrichedCrawlError,
        sslWarning: page.sslWarning || null,
        ...(pageWarnings.length > 0 ? { warnings: pageWarnings } : {}),
        ...(typeof page.responseTimeMs === "number"
          ? { responseTimeMs: page.responseTimeMs }
          : {}),
        ...(Array.isArray(page.redirectTrail) && page.redirectTrail.length > 1
          ? { redirectTrail: page.redirectTrail }
          : {}),
        ...(page.crawlSource ? { crawlSource: page.crawlSource } : {}),
        ...(page.savedPageFile ? { savedPageFile: page.savedPageFile } : {}),
      };

      const hasIndicatedFinding =
        page.success &&
        (detections.textDetection?.data?.detected === true ||
          detections.linkDetection?.data?.detected === true ||
          detections.defacementDetection?.data?.detected === true);

      let matchedException = null;
      let exceptionInfo = null;
      if (exceptions && typeof exceptions.findMatchForUrl === "function" && page.url) {
        try {
          matchedException = exceptions.findMatchForUrl(page.url);
          if (matchedException) {
            exceptionInfo = {
              id: matchedException.id,
              title: matchedException.title,
              reason: matchedException.reason,
              uploaderUnit: matchedException.uploaderUnit || "Diskominfotik",
              uploaderName: matchedException.uploaderName || null,
              categories: matchedException.categories || ["all"],
              matchType: matchedException.matchType || "exact",
              url: matchedException.url,
              verifiedAt: new Date().toISOString(),
            };
          }
        } catch {}
      }

      const shouldStoreSourceHtml =
        page.success &&
        typeof page.html === "string" &&
        page.html.length > 0 &&
        (hasIndicatedFinding || Boolean(matchedException) || baselineHtml !== undefined);

      const initiatedBy =
        input.initiatedBy || (scanSource === "SCHEDULED" ? "SYSTEM_SCHEDULER" : null);

      const record = {
        url: page.url,
        scannedAt: new Date().toISOString(),
        crawlStatus,
        httpStatus: page.status,
        contentType: page.contentType,
        title: page.title,
        crawlMetadata,
        scanSource,
        officerEmail: input.officerEmail || null,
        initiatedBy,
        sourceHtml: shouldStoreSourceHtml ? page.html.slice(0, 512 * 1024) : null,
        exceptionId: matchedException ? matchedException.id : null,
        exceptionInfo,
        textDetection: textResult,
        defacementDetection: defacementResult,
        defacementDetectionStatus:
          baselineHtml === undefined
            ? "skipped"
            : detectorStatus(defacementResult),
        linkDetection: linkResult,
      };
      records.push(record);
      responsePages.push({
        url: page.url,
        crawl: {
          status: page.status,
          contentType: page.contentType,
          title: page.title,
          depth: page.depth,
          success: page.success,
          ...(enrichedCrawlError ? { error: enrichedCrawlError } : {}),
          ...(page.sslWarning ? { sslWarning: page.sslWarning } : {}),
        },
        sslWarning: page.sslWarning || null,
        ...(pageWarnings.length > 0 ? { crawlWarnings: pageWarnings } : {}),
        ...(typeof page.responseTimeMs === "number"
          ? { responseTimeMs: page.responseTimeMs }
          : {}),
        ...(Array.isArray(page.redirectTrail) && page.redirectTrail.length > 1
          ? { redirectTrail: page.redirectTrail }
          : {}),
        initiatedBy,
        hasSourceHtml: shouldStoreSourceHtml,
        exceptionId: matchedException ? matchedException.id : null,
        exceptionInfo,
        textDetection: detections.textDetection,
        defacementDetection: detections.defacementDetection,
        linkDetection: detections.linkDetection,
      });

      if (page?.url) {
        const hasIndicated =
          detections.textDetection?.data?.detected === true ||
          detections.linkDetection?.data?.detected === true ||
          detections.defacementDetection?.data?.detected === true;
        const pageWarnCount = Array.isArray(page.crawlWarnings) ? page.crawlWarnings.length : 0;
        const liveOutcome = !page.success
          ? {
              status: typeof page.status === "number" && page.status >= 400 ? `HTTP ${page.status}` : "Gagal",
              tone: "danger",
            }
          : hasIndicated
            ? { status: "Terindikasi", tone: "danger" }
            : page.sslWarning || pageWarnCount > 0
              ? { status: "Kendala", tone: "warning" }
              : { status: "Selesai", tone: "success" };
        liveEntries.set(page.url, toLiveTraceEntry(page, liveOutcome, enrichedCrawlError));
      }

      const analyzedDone = pageIdx + 1;
      emitProgress({
        phase: "analyzing",
        stageLabel: `Halaman ${analyzedDone} dari ${totalPagesCount} selesai dianalisis...`,
        progressScanned: analyzedDone,
        progressTotal: totalPagesCount,
        progressPercent: Math.min(96, Math.round(60 + (analyzedDone / Math.max(1, totalPagesCount)) * 36)),
      });
    }

    emitProgress({
      phase: "saving",
      stageLabel: "Menyimpan hasil ke database & menyiapkan notifikasi...",
      progressScanned: totalPagesCount,
      progressTotal: totalPagesCount,
      progressPercent: 98,
    });

    logger.info?.(`Persisting ${records.length} scan record(s) [Source: ${scanSource}].`);
    const savedRecords = scans.createMany(records);
    logger.info?.(`Scan completed: ${savedRecords.length} record(s) saved.`);

    // Integrasi Notifikasi Email:
    // Dikirim setelah pemindaian selesai dan tersimpan ke database (non-blocking terhadap kegagalan)
    let emailNotification = null;
    if (notificationService && typeof notificationService.notifyScanResults === "function") {
      try {
        emailNotification = await notificationService.notifyScanResults({
          startUrl: input.crawler.startUrl,
          records: savedRecords,
          officerEmail: input.officerEmail || null,
          // Pemindaian terjadwal juga selalu mengirim email, termasuk saat hasil nihil.
          notifyOnClean: Boolean(input.officerEmail) || scanSource === "SCHEDULED",
          startedAt: input.startedAt || savedRecords[0]?.scannedAt,
          completedAt: new Date().toISOString(),
          crawlSummary,
        });
      } catch (error) {
        logger.error?.("[Notification] Gagal mengirim notifikasi hasil pemindaian:", error?.message || error);
        emailNotification = { notified: false, error: error?.message || String(error) };
      }
    }

    return {
      startUrl: input.crawler.startUrl,
      crawlSummary,
      emailNotification,
      pages: responsePages.map((page, index) => ({
        ...page,
        id: savedRecords[index].id,
        scannedAt: savedRecords[index].scannedAt,
        scanSource,
        officerEmail: input.officerEmail || null,
        emailNotification,
      })),
    };
  };
}

module.exports = { createScanService };
