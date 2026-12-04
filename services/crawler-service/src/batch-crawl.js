const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { crawlWithSummary } = require("./crawler/crawler");
const { OPD_SITES } = require("./mirror-server/opd-catalog");
const { createAllOpdMirrorServers } = require("./mirror-server/server");

const SERVICE_ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  let mirror = false;
  let pagesPerSite = 5;
  let delayMinMs = null;
  let delayMaxMs = null;
  let timeoutMs = 15000;
  let skipDetection = true;
  let maxSites = 25;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mirror") {
      mirror = true;
    } else if (arg === "--pages" || arg === "-p") {
      i += 1;
      pagesPerSite = parseInt(argv[i], 10) || 5;
    } else if (arg === "--delay-min") {
      i += 1;
      const val = parseInt(argv[i], 10);
      delayMinMs = Number.isNaN(val) ? null : val;
    } else if (arg === "--delay-max") {
      i += 1;
      const val = parseInt(argv[i], 10);
      delayMaxMs = Number.isNaN(val) ? null : val;
    } else if (arg === "--timeout") {
      i += 1;
      timeoutMs = parseInt(argv[i], 10) || 15000;
    } else if (arg === "--with-detection") {
      skipDetection = false;
    } else if (arg === "--no-detection") {
      skipDetection = true;
    } else if (arg === "--max-sites") {
      i += 1;
      maxSites = parseInt(argv[i], 10) || null;
    } else if (arg === "--help" || arg === "-h") {
      console.log(`
Penggunaan Batch Crawler 25 Situs Pemkab Sumbawa:
  node src/batch-crawl.js [opsi]

Opsi:
  --mirror              Menjalankan perayapan terhadap Local Mirror Server (${OPD_SITES.length} OPD, default uji ${maxSites})
  --pages, -p <n>       Jumlah halaman per situs (default: 5)
  --delay-min <ms>      Jeda minimum antar permintaan (default: 3000 live, 150 mirror)
  --delay-max <ms>      Jeda maksimum acak antar permintaan (default: 6000 live, 300 mirror)
  --timeout <ms>        Batas waktu HTTP per request (default: 15000)
  --no-detection        Lewati text-detection service saat merayap (default: aktif)
  --with-detection      Aktifkan text-detection service bersamaan
  --max-sites <n>       Jumlah situs yang diuji dari katalog ${OPD_SITES.length} OPD (default: 25)
  --help, -h            Tampilkan bantuan ini
`);
      process.exit(0);
    }
  }

  const resolvedDelayMin = delayMinMs !== null ? delayMinMs : mirror ? 150 : 3000;
  const resolvedDelayMax =
    delayMaxMs !== null ? Math.max(delayMaxMs, resolvedDelayMin) : mirror ? Math.max(300, resolvedDelayMin) : Math.max(6000, resolvedDelayMin);

  return {
    mirror,
    pagesPerSite,
    delayMinMs: resolvedDelayMin,
    delayMaxMs: resolvedDelayMax,
    timeoutMs,
    skipDetection,
    outputDir: path.resolve(
      SERVICE_ROOT,
      mirror ? "hasil_crawling_mirror_25_situs" : "hasil_crawling_sumbawa",
    ),
    masterOutput: path.resolve(
      SERVICE_ROOT,
      mirror ? "hasil_laporan_pengujian_25_situs.json" : "hasil_crawling_sumbawa_lengkap.json",
    ),
    maxSites,
  };
}

function sanitizePageForExport(page) {
  return {
    url: page.url,
    status: page.status,
    depth: page.depth,
    title: page.title || null,
    text: page.text || null,
    linksCount: Array.isArray(page.links) ? page.links.length : 0,
    fetchedAt: page.fetchedAt,
    success: page.success,
    ...(page.error ? { error: page.error } : {}),
    ...(page.detection ? { detection: page.detection } : {}),
  };
}

async function writeAtomicJson(filePath, data) {
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  const jsonContent = JSON.stringify(data, null, 2);
  await fs.writeFile(tmpPath, jsonContent, "utf8");
  try {
    await fs.rename(tmpPath, filePath);
  } catch (renameErr) {
    if (
      renameErr.code === "EPERM" ||
      renameErr.code === "EBUSY" ||
      renameErr.code === "EEXIST"
    ) {
      try {
        await fs.unlink(filePath);
        await fs.rename(tmpPath, filePath);
      } catch {
        await fs.copyFile(tmpPath, filePath);
        await fs.unlink(tmpPath).catch(() => {});
      }
    } else {
      throw renameErr;
    }
  }
}

function createSiteLogger(logFilePath) {
  function append(level, msg) {
    const time = new Date().toISOString();
    try {
      fsSync.appendFileSync(logFilePath, `[${time}] [${level}] ${msg}\n`, "utf8");
    } catch {
      // Abaikan error log disk
    }
  }
  return {
    info: (...vals) => append("INFO", vals.join(" ")),
    warn: (...vals) => append("WARN", vals.join(" ")),
    error: (...vals) => append("ERROR", vals.join(" ")),
  };
}

function formatDuration(ms) {
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes} menit ${seconds} detik (${totalSeconds} detik)`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const sites = options.maxSites
    ? OPD_SITES.slice(0, options.maxSites)
    : OPD_SITES;

  await fs.mkdir(options.outputDir, { recursive: true });

  const batchLogFile = path.resolve(SERVICE_ROOT, "batch-crawler.log");
  const logger = createSiteLogger(batchLogFile);

  let mirrorCluster = null;
  if (options.mirror) {
    console.log(
      `Menyalakan ${OPD_SITES.length} Local Mirror Server OPD Pemkab Sumbawa (diuji ${sites.length} OPD)...`,
    );
    mirrorCluster = createAllOpdMirrorServers({ includePortal: false, ephemeral: true });
    await mirrorCluster.startAll();
    console.log(`${OPD_SITES.length} Local Mirror Server AKTIF.\n`);
  }

  const startTime = Date.now();
  console.log("===============================================================");
  console.log(
    options.mirror
      ? "  BATCH CRAWLER ETIS - PENGUJIAN 25 SITUS OPD (LOCAL MIRROR)"
      : "    BATCH CRAWLER ETIS - 25 SITUS RESMI PEMKAB SUMBAWA",
  );
  console.log("===============================================================");
  console.log(`Mode Target          : ${options.mirror ? "Local Mirror Server (Controlled Staging)" : "Server Publik Live"}`);
  console.log(`Target Situs         : ${sites.length} situs web OPD`);
  console.log(`Target per Situs     : ${options.pagesPerSite} halaman`);
  console.log(`Total Estimasi Target: ${sites.length * options.pagesPerSite} halaman`);
  console.log(`Jeda Sopan Acak      : ${options.delayMinMs / 1000}s - ${options.delayMaxMs / 1000}s`);
  console.log(`Mode Deteksi Teks    : ${options.skipDetection ? "Dilewati (fokus ekstraksi data mentah)" : "Aktif"}`);
  console.log(`Direktori Output     : ${options.outputDir}`);
  console.log(`Berkas Master        : ${options.masterOutput}`);
  console.log(`Berkas Log           : ${batchLogFile}`);
  console.log("===============================================================\n");

  const results = {
    meta: {
      mode: options.mirror ? "LOCAL_MIRROR_STAGING" : "LIVE_PRODUCTION",
      suratIzinDasar: "Persetujuan Pelaksanaan Penelitian DKISS Sumbawa No. 500.12.11/441/DKISS/2026",
      totalSitesConfigured: sites.length,
      pagesTargetPerSite: options.pagesPerSite,
      delayMs: {
        min: options.delayMinMs,
        max: options.delayMaxMs,
      },
      startedAt: new Date(startTime).toISOString(),
      finishedAt: null,
      totalDuration: null,
      successfulSites: 0,
      failedSites: 0,
      totalPagesProcessed: 0,
    },
    sites: [],
  };

  let isInterrupted = false;
  const sigintHandler = async () => {
    if (isInterrupted) process.exit(2);
    isInterrupted = true;
    console.log("\n[PERINGATAN] SIGINT diterima. Menyimpan data yang sudah terkumpul...");
    results.meta.finishedAt = new Date().toISOString();
    results.meta.totalDuration = formatDuration(Date.now() - startTime);
    await writeAtomicJson(options.masterOutput, results);
    if (mirrorCluster) {
      await mirrorCluster.stopAll();
    }
    console.log(`Data tersimpan di: ${options.masterOutput}`);
    process.exit(2);
  };
  process.on("SIGINT", sigintHandler);

  try {
    for (let idx = 0; idx < sites.length; idx += 1) {
      if (isInterrupted) break;
      const site = sites[idx];
      const siteNum = idx + 1;
      const targetUrl = options.mirror
        ? mirrorCluster.mirrorUrlsBySlug.get(site.slug) || site.mirrorUrl
        : site.liveUrl;
      const parsedUrl = new URL(targetUrl);
      const host = parsedUrl.hostname;
      const allowedHosts = options.mirror ? [host] : [host, `www.${host}`];
      const siteOutputFile = path.join(options.outputDir, `${site.slug}_sumbawakab_go_id.json`);

      console.log(
        `[${siteNum}/${sites.length}] Memulai: ${site.name} (${targetUrl}${options.mirror ? ` -> mirror dari ${site.liveUrl}` : ""})`,
      );

      const crawlerConfig = {
        startUrl: targetUrl,
        allowedHosts,
        maxPages: options.pagesPerSite,
        maxDepth: 2,
        requestDelayMs: options.delayMinMs,
        requestDelayMaxMs: options.delayMaxMs,
        requestTimeoutMs: options.timeoutMs,
        sessionWarmup: true,
      };

      const siteRecord = {
        index: siteNum,
        slug: site.slug,
        name: site.name,
        officialUrl: site.liveUrl,
        crawledUrl: targetUrl,
        host,
        status: "RUNNING",
        pagesProcessed: 0,
        stoppedEarly: false,
        stopReason: null,
        blockedBy: null,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        duration: null,
        pages: [],
        error: null,
      };

      const siteStartTime = Date.now();

      try {
        const crawlResult = await crawlWithSummary(crawlerConfig, {
          logger,
          skipTextDetection: options.skipDetection,
          onPage: (page) => {
            process.stdout.write(`  -> [${page.status || "ERR"}] ${page.url.slice(0, 75)}\n`);
          },
        });

        const sanitizedPages = crawlResult.pages.map(sanitizePageForExport);
        const siteSummary = crawlResult.summary;

        siteRecord.status = siteSummary.stoppedEarly ? "STOPPED_EARLY" : "SUCCESS";
        siteRecord.pagesProcessed = siteSummary.pagesProcessed;
        siteRecord.stoppedEarly = siteSummary.stoppedEarly;
        siteRecord.stopReason = siteSummary.stopReason;
        siteRecord.blockedBy = siteSummary.blockedBy;
        siteRecord.finishedAt = new Date().toISOString();
        siteRecord.duration = formatDuration(Date.now() - siteStartTime);
        siteRecord.pages = sanitizedPages;

        if (siteSummary.stoppedEarly) {
          results.meta.failedSites += 1;
          console.log(`  [!] Berhenti Dini: ${siteSummary.stopReason || "Terblokir/Error"}`);
        } else {
          results.meta.successfulSites += 1;
          console.log(`  [OK] Selesai: ${siteSummary.pagesProcessed} halaman diambil (${formatDuration(Date.now() - siteStartTime)})`);
        }

        results.meta.totalPagesProcessed += siteSummary.pagesProcessed;

        // Simpan file per situs (jaminan data tidak hilang)
        await writeAtomicJson(siteOutputFile, {
          site: {
            index: siteNum,
            slug: site.slug,
            name: site.name,
            officialUrl: site.liveUrl,
            crawledUrl: targetUrl,
            host,
          },
          meta: siteSummary,
          pages: sanitizedPages,
        });
      } catch (err) {
        siteRecord.status = "FAILED";
        siteRecord.error = err.message;
        siteRecord.finishedAt = new Date().toISOString();
        siteRecord.duration = formatDuration(Date.now() - siteStartTime);
        results.meta.failedSites += 1;
        console.error(`  [X] Gagal merayap situs ini: ${err.message}`);
      }

      results.sites.push(siteRecord);

      // Update berkas master secara progresif setiap kali 1 situs selesai
      results.meta.finishedAt = new Date().toISOString();
      results.meta.totalDuration = formatDuration(Date.now() - startTime);
      await writeAtomicJson(options.masterOutput, results);
      console.log("");
    }
  } finally {
    process.removeListener("SIGINT", sigintHandler);
    if (mirrorCluster) {
      await mirrorCluster.stopAll();
      console.log("25 Local Mirror Server dihentikan dengan aman.\n");
    }
  }

  const totalElapsed = Date.now() - startTime;
  results.meta.finishedAt = new Date().toISOString();
  results.meta.totalDuration = formatDuration(totalElapsed);
  await writeAtomicJson(options.masterOutput, results);

  console.log("===============================================================");
  console.log("                RINGKASAN BATCH CRAWLING SELESAI");
  console.log("===============================================================");
  console.log(`Total Situs Dirayap  : ${results.sites.length} dari ${sites.length}`);
  console.log(`Situs Sukses Penuh   : ${results.meta.successfulSites}`);
  console.log(`Situs Terkendala/Stop: ${results.meta.failedSites}`);
  console.log(`Total Halaman Sukses : ${results.meta.totalPagesProcessed} halaman`);
  console.log(`Total Waktu Proses   : ${formatDuration(totalElapsed)}`);
  console.log(`Berkas Master        : ${options.masterOutput}`);
  console.log(`Folder Data Per-Situs: ${options.outputDir}`);
  console.log("===============================================================");
}

main().catch((err) => {
  console.error("Batch runner fatal error:", err);
  process.exit(1);
});
