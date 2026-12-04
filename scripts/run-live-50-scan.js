const fs = require("node:fs");
const http = require("node:http");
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
const { normalUrls, positiveFiles } = require("./build-dataset");

const silentLogger = { info() {}, warn() {}, error() {} };

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function createLocalSiteServer() {
  const root = path.join(__dirname, "..", "local-test-site");
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    let filePath = reqUrl.pathname;
    if (filePath.endsWith("/")) filePath += "index.html";
    const fullPath = path.join(root, filePath);
    fs.readFile(fullPath, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      const type = MIME[path.extname(fullPath)] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": type });
      res.end(data);
    });
  });
}

async function listen(server, preferredPort = 0) {
  try {
    server.listen(preferredPort, "127.0.0.1");
    await once(server, "listening");
  } catch {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
  }
  return `http://127.0.0.1:${server.address().port}`;
}

async function closeServer(server) {
  if (!server?.listening) return;
  server.closeAllConnections?.();
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function runLive50Scan() {
  const dbPath = resolveDatabasePath();
  const dataAccess = createDataAccess(dbPath);
  const servers = [];

  try {
    const localSiteServer = createLocalSiteServer();
    const localSiteUrl = await listen(localSiteServer, 8080);
    servers.push(localSiteServer);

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
      ADMIN_PASSWORD_HASH: hashPassword("live-scan-cli"),
    });

    const aggregatorServer = createAggregatorApp({
      config: aggConfig,
      dataAccess,
      enableScheduler: false,
      logger: silentLogger,
      auth: { authenticate: () => ({ username: "live-evaluator" }) },
      notificationService: {
        async notifyScanResults() {
          return { notified: false, reason: "CLI_EVAL_NO_EMAIL" };
        },
      },
    });
    const aggregatorUrl = await listen(aggregatorServer);
    servers.push(aggregatorServer);

    const targets = [
      ...normalUrls.map((u) => ({
        sampleId: u.id,
        sourceType: "public",
        name: u.source,
        pageTitle: u.name,
        url: u.url,
        groundTruth: "Negative",
        expectedCategory: "normal",
      })),
      ...positiveFiles.map((p) => ({
        sampleId: p.id,
        sourceType: "local",
        name: "Local Test Site",
        pageTitle: p.title,
        url: `${localSiteUrl}/${p.file}`,
        groundTruth: "Positive",
        expectedCategory: p.cat,
        targetKeyword: p.keyword,
      })),
    ];

    console.log(`Local test server: ${localSiteUrl}`);
    console.log(`Running live end-to-end POST /api/v1/scan across ${targets.length} targets...\n`);

    const results = [];
    let TP = 0;
    let TN = 0;
    let FP = 0;
    let FN = 0;
    let crawlErrors = 0;

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const host = new URL(t.url).hostname;
      const startMs = Date.now();
      const response = await fetch(`${aggregatorUrl}/api/v1/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crawler: {
            startUrl: t.url,
            allowedHosts: [host],
            maxDepth: 0,
            maxPages: 1,
            requestDelayMs: 50,
            requestTimeoutMs: 12000,
          },
          officerEmail: "evaluator@sumbawakab.go.id",
        }),
      });
      const elapsedMs = Date.now() - startMs;
      const body = await response.json();
      const page = body?.data?.pages?.[0] || null;
      const crawl = page?.crawl || {};
      const td = page?.textDetection?.data || null;
      const ld = page?.linkDetection?.data || null;

      const crawlSuccess = Boolean(crawl.success);
      if (!crawlSuccess) crawlErrors += 1;

      const textDetected = Boolean(td?.detected);
      const detectedCategories = (td?.categories || []).map((c) => c.category);
      const matchedPatterns = Array.from(
        new Set(
          (td?.categories || []).flatMap((c) =>
            (c.matches || []).map((m) => m.pattern),
          ),
        ),
      );
      const linkDetected = Boolean(ld?.detected);
      const flaggedLinksCount = (ld?.links || []).filter((l) => l.detected).length;

      // Page-level text content classification (matching Ground Truth)
      const predicted = textDetected ? "Positive" : "Negative";
      let classification = "ERROR";
      if (crawlSuccess) {
        if (t.groundTruth === "Positive" && predicted === "Positive") {
          classification = "TP";
          TP += 1;
        } else if (t.groundTruth === "Negative" && predicted === "Negative") {
          classification = "TN";
          TN += 1;
        } else if (t.groundTruth === "Negative" && predicted === "Positive") {
          classification = "FP";
          FP += 1;
        } else {
          classification = "FN";
          FN += 1;
        }
      }

      const row = {
        no: i + 1,
        sampleId: t.sampleId,
        sourceType: t.sourceType,
        name: t.name,
        url: t.url,
        httpStatus: crawl.status ?? null,
        crawlSuccess,
        errorCode: crawl.error?.code || null,
        groundTruth: t.groundTruth,
        expectedCategory: t.expectedCategory,
        predicted,
        textDetected,
        detectedCategories,
        matchedPatterns,
        linkDetected,
        flaggedLinksCount,
        classification,
        scanId: page?.id || null,
        scannedAt: page?.scannedAt || new Date().toISOString(),
        elapsedMs,
      };
      results.push(row);

      console.log(
        `[${String(i + 1).padStart(2, "0")}/50] ${t.sampleId.padEnd(16)} | HTTP=${String(row.httpStatus ?? "ERR").padEnd(4)} | textDet=${String(textDetected).padEnd(5)} | linkDet=${String(linkDetected).padEnd(5)} | ${classification} | ${elapsedMs}ms`,
      );
    }

    const totalEvaluated = TP + TN + FP + FN;
    const accuracy = totalEvaluated > 0 ? (TP + TN) / totalEvaluated : 0;
    const precision = TP + FP > 0 ? TP / (TP + FP) : 0;
    const recall = TP + FN > 0 ? TP / (TP + FN) : 0;
    const f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    const fpr = FP + TN > 0 ? FP / (FP + TN) : 0;

    const publicRows = results.filter((r) => r.sourceType === "public");
    const localRows = results.filter((r) => r.sourceType === "local");

    const summary = {
      executedAt: new Date().toISOString(),
      databasePath: dbPath,
      totalTargets: results.length,
      crawlSuccessCount: results.filter((r) => r.crawlSuccess).length,
      crawlErrorCount: crawlErrors,
      metrics: {
        TP,
        TN,
        FP,
        FN,
        accuracy: Number((accuracy * 100).toFixed(2)),
        precision: Number((precision * 100).toFixed(2)),
        recall: Number((recall * 100).toFixed(2)),
        f1Score: Number((f1Score * 100).toFixed(2)),
        fpr: Number((fpr * 100).toFixed(2)),
      },
      avgPublicElapsedMs: Math.round(
        publicRows.reduce((s, r) => s + r.elapsedMs, 0) / Math.max(1, publicRows.length),
      ),
      avgLocalElapsedMs: Math.round(
        localRows.reduce((s, r) => s + r.elapsedMs, 0) / Math.max(1, localRows.length),
      ),
      publicLinkFalseFlags: publicRows.filter((r) => r.linkDetected).length,
      localLinkDetectedCount: localRows.filter((r) => r.linkDetected).length,
      results,
    };

    const outPath = path.join(
      __dirname,
      "..",
      "evaluation",
      "reports",
      "live-50-scan-results.json",
    );
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), "utf8");

    console.log("\n======================================================================");
    console.log(" LIVE END-TO-END 50-PAGE SYSTEM SCAN SUMMARY");
    console.log("======================================================================");
    console.log(` Crawl Success: ${summary.crawlSuccessCount}/50 | Crawl Errors: ${crawlErrors}`);
    console.log(` TP=${TP}, TN=${TN}, FP=${FP}, FN=${FN}`);
    console.log(` Accuracy=${summary.metrics.accuracy}% | Precision=${summary.metrics.precision}% | Recall=${summary.metrics.recall}% | F1=${summary.metrics.f1Score}% | FPR=${summary.metrics.fpr}%`);
    console.log(` Avg latency: Public=${summary.avgPublicElapsedMs}ms | Local=${summary.avgLocalElapsedMs}ms`);
    console.log(` Saved report JSON to: ${outPath}`);
    return summary;
  } finally {
    await Promise.all(servers.map(closeServer));
    dataAccess.close();
  }
}

if (require.main === module) {
  runLive50Scan().catch((err) => {
    console.error("Live 50-page scan failed:", err);
    process.exit(1);
  });
}

module.exports = { runLive50Scan };
