const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { crawlWithSummary, inspectRobotsForUrl } = require("./crawler/crawler");

function printHelp() {
  console.error(`Penggunaan:
  node src/cli.js <crawler-config.json> [options]

Opsi:
  --max-pages <n>    Menimpa maxPages dari file config
  --output <path>    Menentukan path file output (default: hasil_data.json)
  --no-detection     Melewati Text Detection Service
  --stdout           Mencetak array hasil lengkap (JSON) ke stdout
  --check-robots     Hanya memeriksa robots.txt tanpa merayap halaman
  --help, -h         Menampilkan bantuan ini
`);
}

function parseCliArgs(argv) {
  const options = {
    configPath: null,
    maxPages: null,
    outputPath: path.resolve(process.cwd(), "hasil_data.json"),
    skipDetection: false,
    forceStdout: false,
    checkRobots: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else if (arg === "--check-robots") {
      options.checkRobots = true;
    } else if (arg === "--no-detection") {
      options.skipDetection = true;
    } else if (arg === "--stdout") {
      options.forceStdout = true;
    } else if (arg === "--max-pages") {
      i += 1;
      const val = argv[i];
      if (!val || Number.isNaN(parseInt(val, 10))) {
        throw new Error("Opsi --max-pages membutuhkan nilai integer.");
      }
      options.maxPages = parseInt(val, 10);
    } else if (arg === "--output") {
      i += 1;
      const val = argv[i];
      if (!val) {
        throw new Error("Opsi --output membutuhkan path file.");
      }
      options.outputPath = path.resolve(process.cwd(), val);
    } else if (!arg.startsWith("--") && !options.configPath) {
      options.configPath = arg;
    }
  }

  if (!options.configPath) {
    throw new Error("Usage: npm run start -- <crawler-config.json>");
  }

  return options;
}

function createDualLogger(logFilePath) {
  function appendToLog(level, values) {
    const timestamp = new Date().toISOString();
    const formatted = values
      .map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v)))
      .join(" ");
    const line = `[${timestamp}] [${level}] ${formatted}\n`;
    fsSync.appendFileSync(logFilePath, line, "utf8");
  }

  return {
    info: (...values) => {
      console.error(...values);
      try {
        appendToLog("INFO", values);
      } catch {
        // Abaikan kegagalan penulisan log berkas
      }
    },
    warn: (...values) => {
      console.error(...values);
      try {
        appendToLog("WARN", values);
      } catch {
        // Abaikan kegagalan penulisan log berkas
      }
    },
    error: (...values) => {
      console.error(...values);
      try {
        appendToLog("ERROR", values);
      } catch {
        // Abaikan kegagalan penulisan log berkas
      }
    },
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

function sanitizePageForExport(page) {
  return {
    url: page.url,
    status: page.status,
    depth: page.depth,
    title: page.title || null,
    text: page.text || null,
    fetchedAt: page.fetchedAt,
    success: page.success,
    ...(page.error ? { error: page.error } : {}),
    ...(page.detection ? { detection: page.detection } : {}),
  };
}

function buildExportPayload(summary, pages) {
  return {
    meta: summary || {},
    pages: pages.map(sanitizePageForExport),
  };
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));
  const configText = await fs.readFile(
    path.resolve(options.configPath),
    "utf8",
  );
  const config = JSON.parse(configText);

  if (options.maxPages !== null) {
    config.maxPages = options.maxPages;
  }

  const logFilePath = path.resolve(process.cwd(), "crawler.log");
  const logger = createDualLogger(logFilePath);

  if (options.checkRobots) {
    const inspection = await inspectRobotsForUrl(config.startUrl, {
      timeoutMs: config.requestTimeoutMs || 10000,
      allowedHosts: config.allowedHosts,
    });

    console.log("=== Pemeriksaan robots.txt ===");
    console.log(`URL Target       : ${config.startUrl}`);
    console.log(`User-Agent       : ${inspection.userAgent}`);
    console.log(`Status HTTP      : ${inspection.status !== null ? inspection.status : "Gagal/Tidak ada respons"}`);
    console.log(`Kebijakan Ada    : ${inspection.available ? "Ya" : "Tidak"}`);
    console.log(`Jumlah Aturan    : ${inspection.ruleCount}`);
    console.log(`Crawl-delay      : ${inspection.crawlDelayMs !== null ? `${inspection.crawlDelayMs / 1000} detik (${inspection.crawlDelayMs} ms)` : "Tidak ditentukan"}`);
    console.log(`Sitemap          : ${inspection.sitemaps.length > 0 ? inspection.sitemaps.join(", ") : "Tidak ditemukan"}`);
    console.log(`Hasil startUrl   : ${inspection.isAllowed ? "DIIZINKAN (Boleh di-crawl)" : "DILARANG (Tidak boleh di-crawl)"}`);
    if (inspection.error) {
      console.log(`Catatan / Error  : [${inspection.error.code}] ${inspection.error.message}`);
    }
    console.log("==============================");

    if (inspection.available && inspection.isAllowed) {
      process.exitCode = 0;
    } else {
      process.exitCode = 3;
    }
    return;
  }

  const collectedPages = [];
  let latestSummary = null;

  async function persistResults(currentSummary) {
    try {
      const payload = buildExportPayload(currentSummary, collectedPages);
      await writeAtomicJson(options.outputPath, payload);
    } catch (err) {
      logger.error(`Gagal menulis file ekspor: ${err.message}`);
    }
  }

  const sigintHandler = async () => {
    logger.warn("SIGINT diterima. Menyimpan data terkumpul sebelum keluar...");
    const interruptedSummary = latestSummary || {
      stoppedEarly: true,
      stopReason: "INTERRUPTED",
      stopStatus: null,
      retryAfter: null,
      blockedBy: null,
      pagesProcessed: collectedPages.length,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    };
    interruptedSummary.stoppedEarly = true;
    interruptedSummary.stopReason = "INTERRUPTED";
    await persistResults(interruptedSummary);
    process.exit(2);
  };

  process.on("SIGINT", sigintHandler);

  let crawlResult;
  try {
    crawlResult = await crawlWithSummary(config, {
      logger,
      skipTextDetection: options.skipDetection,
      onPage: (page, summary) => {
        collectedPages.push(page);
        latestSummary = summary;
        // Penulisan bertahap
        persistResults(summary);
      },
    });
  } finally {
    process.removeListener("SIGINT", sigintHandler);
  }

  const { pages, summary } = crawlResult;
  latestSummary = summary;
  await persistResults(summary);

  const shouldPrintRawStdout =
    options.forceStdout || !process.stdout.isTTY;

  if (shouldPrintRawStdout) {
    console.log(JSON.stringify(pages, null, 2));
  } else {
    console.log("=== Ringkasan Perayapan ===");
    console.log(`Halaman Diproses : ${summary.pagesProcessed}`);
    console.log(`Berhenti Dini    : ${summary.stoppedEarly ? "Ya" : "Tidak"}`);
    if (summary.stopReason) {
      console.log(`Alasan Berhenti  : ${summary.stopReason}${summary.stopStatus ? ` (HTTP ${summary.stopStatus})` : ""}`);
    }
    if (summary.blockedBy) {
      console.log(`Diblokir Oleh    : ${summary.blockedBy}`);
    }
    if (summary.retryAfter) {
      console.log(`Retry-After      : ${summary.retryAfter}`);
    }
    console.log(`Berkas Output    : ${options.outputPath}`);
    console.log(`Berkas Log       : ${logFilePath}`);
    console.log("===========================");
  }

  if (summary.stoppedEarly) {
    const earlyStopCodes = new Set([
      "ACCESS_DENIED",
      "RATE_LIMITED",
      "CRAWL_DELAY_TOO_LARGE",
      "WAF_CHALLENGE",
    ]);
    if (earlyStopCodes.has(summary.stopReason)) {
      process.exitCode = 2;
    } else {
      process.exitCode = 0;
    }
  } else {
    process.exitCode = 0;
  }
}

main().catch((error) => {
  console.error(`Crawler could not complete: ${error.message}`);
  process.exitCode = 1;
});
