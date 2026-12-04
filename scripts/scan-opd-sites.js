const fs = require("node:fs");
const path = require("node:path");
const { once } = require("node:events");
const {
  createDataAccess,
  resolveDatabasePath,
} = require("../packages/data-access/src/index");
const {
  createApp: createCrawlerApp,
} = require("../services/crawler-service/src/app");
const {
  createApp: createDefacementApp,
} = require("../services/defacement-service/src/app");
const {
  createApp: createLinkApp,
} = require("../services/link-detection-service/src/app");
const {
  createApp: createTextApp,
} = require("../services/text-detection-service/src/app");
const {
  createApp: createAggregatorApp,
} = require("../services/aggregator-service/src/app");
const {
  loadAggregatorConfig,
} = require("../services/aggregator-service/src/config/aggregator-config");
const {
  hashPassword,
} = require("../services/aggregator-service/src/services/auth-service");

const silentLogger = { info() {}, warn() {}, error() {} };

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

async function closeServer(server) {
  if (!server?.listening) return;
  server.closeAllConnections?.();
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function scanAllOpdSites() {
  const dbPath = resolveDatabasePath();
  const dataAccess = createDataAccess(dbPath);
  const servers = [];

  try {
    const textServer = createTextApp({ logger: silentLogger });
    const defacementServer = createDefacementApp({ logger: silentLogger });
    const linkServer = createLinkApp({ logger: silentLogger });
    const textUrl = await listen(textServer);
    const defacementUrl = await listen(defacementServer);
    const linkUrl = await listen(linkServer);

    const crawlerServer = createCrawlerApp({
      logger: silentLogger,
      crawl: (config, deps) =>
        require("../services/crawler-service/src/crawler/crawler").crawl(
          config,
          {
            ...deps,
            environment: { TEXT_DETECTION_URL: textUrl },
          },
        ),
    });
    const crawlerUrl = await listen(crawlerServer);
    servers.push(textServer, defacementServer, linkServer, crawlerServer);

    const aggConfig = loadAggregatorConfig({
      PORT: "3004",
      DATABASE_PATH: dbPath,
      DASHBOARD_ORIGIN: "http://127.0.0.1:5173",
      CRAWLER_SERVICE_URL: crawlerUrl,
      TEXT_DETECTION_URL: textUrl,
      DEFACEMENT_SERVICE_URL: defacementUrl,
      LINK_DETECTION_SERVICE_URL: linkUrl,
      ADMIN_USERNAME: "admin",
      ADMIN_PASSWORD_HASH: hashPassword("cli-scan-secret"),
    });

    const aggregatorServer = createAggregatorApp({
      config: aggConfig,
      dataAccess,
      enableScheduler: false,
      logger: silentLogger,
      auth: { authenticate: () => ({ username: "opd-evaluator" }) },
      notificationService: {
        async notifyScanResults() {
          return { notified: false, reason: "CLI_SCAN_NO_EMAIL" };
        },
      },
    });
    const aggregatorUrl = await listen(aggregatorServer);
    servers.push(aggregatorServer);

    const sites = dataAccess.sites.findAll("active").reverse();
    console.log(`Loaded ${sites.length} active site(s) from ${dbPath}`);
    console.log("Running real system scans via POST /api/v1/scan-sites ...\n");

    const results = [];
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i];
      const t0 = Date.now();
      const response = await fetch(`${aggregatorUrl}/api/v1/scan-sites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteIds: [site.id],
          maxDepth: site.maxDepth,
          maxPages: site.maxPages,
        }),
      });
      const elapsedMs = Date.now() - t0;
      const body = await response.json();
      const item = body?.data?.results?.[0] || {};
      const firstPage = item?.result?.pages?.[0] || null;
      const crawl = firstPage?.crawl || {};
      const entry = {
        no: i + 1,
        siteId: site.id,
        name: site.name,
        url: site.url,
        allowedHost: site.allowedHost,
        httpApiStatus: response.status,
        scanOutcome: item.scanOutcome || "failed",
        pageHttpStatus: crawl.status ?? null,
        crawlSuccess: Boolean(crawl.success),
        errorCode: crawl.error?.code || item.error?.code || null,
        errorMessage: crawl.error?.message || item.error?.message || null,
        scanId: firstPage?.id || null,
        scannedAt: firstPage?.scannedAt || new Date().toISOString(),
        elapsedMs,
      };
      results.push(entry);
      console.log(
        `[${String(i + 1).padStart(2, "0")}/${sites.length}] ${site.allowedHost.padEnd(32)} | HTTP=${String(entry.pageHttpStatus ?? "ERR").padEnd(4)} | outcome=${entry.scanOutcome.padEnd(7)} | code=${entry.errorCode || "NONE"} | ${elapsedMs}ms`,
      );
    }

    const summary = {
      executedAt: new Date().toISOString(),
      databasePath: dbPath,
      totalSites: results.length,
      successCount: results.filter((r) => r.scanOutcome === "success").length,
      partialCount: results.filter((r) => r.scanOutcome === "partial").length,
      failedCount: results.filter((r) => r.scanOutcome === "failed").length,
      http403Count: results.filter((r) => r.pageHttpStatus === 403).length,
      avgElapsedMs: Math.round(
        results.reduce((acc, r) => acc + r.elapsedMs, 0) / Math.max(1, results.length),
      ),
      results,
    };

    const reportDir = path.join(__dirname, "..", "evaluation", "reports");
    fs.mkdirSync(reportDir, { recursive: true });
    const outPath = path.join(reportDir, "opd-scan-results.json");
    fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), "utf8");
    console.log(`\nSummary: ${summary.totalSites} sites scanned -> ${summary.successCount} success, ${summary.failedCount} failed (${summary.http403Count} HTTP 403).`);
    console.log(`Saved report JSON to: ${outPath}`);
    return summary;
  } finally {
    await Promise.all(servers.map(closeServer));
    dataAccess.close();
  }
}

if (require.main === module) {
  scanAllOpdSites().catch((err) => {
    console.error("OPD scan failed:", err);
    process.exit(1);
  });
}

module.exports = { scanAllOpdSites };
