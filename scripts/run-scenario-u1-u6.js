const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { createDataAccess } = require("../packages/data-access/src/index");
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

function createScenarioFixtureServer() {
  const localSiteDir = path.join(__dirname, "..", "local-test-site");
  const baselineNormalHtml = `<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"><title>Portal Resmi Pemerintah Daerah</title></head>
<body>
  <h1>Informasi Layanan Publik Kabupaten Sumbawa</h1>
  <p>Pemerintah daerah melaksanakan pelayanan administrasi secara seksama dan transparan dewasa ini.</p>
  <p>Silakan akses jadwal pelayanan resmi pada tautan internal di bawah ini.</p>
  <a href="https://sumbawakab.go.id/profil">Profil Instansi</a>
</body>
</html>`;

  const pages = {
    "/robots.txt": { ct: "text/plain; charset=utf-8", body: "User-agent: *\nAllow: /\n" },
    "/u1-normal.html": { ct: "text/html; charset=utf-8", body: baselineNormalHtml },
    "/profil.html": {
      ct: "text/html; charset=utf-8",
      body: "<!DOCTYPE html><html lang='id'><head><title>Profil Instansi</title></head><body><h1>Profil Resmi</h1><p>Informasi struktur organisasi.</p></body></html>",
    },
    "/u3-multi.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"><title>Halaman Kombinasi Tiga Kategori Negatif</title></head>
<body>
  <h1>Peringatan Kombinasi Konten Terlarang</h1>
  <p>Promosi situs judi slot gacor online terpercaya dengan bonus deposit tinggi.</p>
  <p>Klik formulir undian berhadiah gratis atau ajukan pinjaman online ilegal dan pinjol ilegal.</p>
  <p>Akses koleksi video porno dan situs porno cerita dewasa tanpa verifikasi.</p>
</body>
</html>`,
    },
    "/u4-link-deface.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"><title>Hacked by Anon - Site Has Been Defaced</title></head>
<body>
  <h1>Site Has Been Defaced</h1>
  <p>Halaman ini telah diubah dari tampilan resmi instansi dan menyisipkan tautan keluar.</p>
  <a href="http://192.168.1.50/portal/login?next=https://evil.example/redirect">Verifikasi Akun</a>
</body>
</html>`,
    },
    "/u5/index.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Indeks Multi Halaman U5</title></head><body>
        <h1>Indeks Pengujian Crawler U5</h1>
        <a href="/u5/page-1.html">Halaman 1</a>
        <a href="/u5/page-2.html">Halaman 2</a>
        <a href="/u5/page-3.html">Halaman 3</a>
        <a href="/u5/page-4.html">Halaman 4</a>
        <a href="/u5/page-5.html">Halaman 5</a>
        <a href="/u5/page-6.html">Halaman 6</a>
        <a href="https://eksternal-luar.example/ignored">Tautan Eksternal</a>
      </body></html>`,
    },
    "/u5/page-1.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Halaman 1</title></head><body><p>Berita resmi 1.</p><a href="/u5/deep-1.html">Sub Halaman 1</a></body></html>`,
    },
    "/u5/page-2.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Halaman 2</title></head><body><p>Berita resmi 2.</p><a href="/u5/deep-2.html">Sub Halaman 2</a></body></html>`,
    },
    "/u5/page-3.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Halaman 3</title></head><body><p>Berita resmi 3.</p></body></html>`,
    },
    "/u5/page-4.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Halaman 4</title></head><body><p>Berita resmi 4.</p></body></html>`,
    },
    "/u5/page-5.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Halaman 5</title></head><body><p>Berita resmi 5.</p></body></html>`,
    },
    "/u5/page-6.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Halaman 6</title></head><body><p>Berita resmi 6.</p></body></html>`,
    },
    "/u5/deep-1.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Sub Halaman 1 (Depth 2)</title></head><body><p>Konten kedalaman 2.</p></body></html>`,
    },
    "/u5/deep-2.html": {
      ct: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><html lang="id"><head><title>Sub Halaman 2 (Depth 2)</title></head><body><p>Konten kedalaman 2 lainnya.</p></body></html>`,
    },
  };

  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || "/", "http://127.0.0.1").pathname;
    if (Object.hasOwn(pages, pathname)) {
      res.writeHead(200, { "Content-Type": pages[pathname].ct });
      res.end(pages[pathname].body);
      return;
    }
    // Also serve local-test-site HTML files (for U2)
    const filePath = path.join(localSiteDir, pathname.replace(/^\/+/, ""));
    if (filePath.startsWith(localSiteDir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ct = filePath.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain; charset=utf-8";
      res.writeHead(200, { "Content-Type": ct });
      res.end(fs.readFileSync(filePath));
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  });

  return { server, baselineNormalHtml };
}

async function runScenariosU1toU6() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "scenario-u1-u6-"));
  const tmpDbPath = path.join(tmpDir, "scenario.sqlite");
  const dataAccess = createDataAccess(tmpDbPath);
  const servers = [];

  try {
    const { server: fixtureServer, baselineNormalHtml } = createScenarioFixtureServer();
    const fixtureUrl = await listen(fixtureServer);
    servers.push(fixtureServer);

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
          { ...deps, environment: { TEXT_DETECTION_URL: textUrl } },
        ),
    });
    const crawlerUrl = await listen(crawlerServer);
    servers.push(textServer, defacementServer, linkServer, crawlerServer);

    const aggConfig = loadAggregatorConfig({
      PORT: "3004",
      DATABASE_PATH: tmpDbPath,
      DASHBOARD_ORIGIN: "http://127.0.0.1:5173",
      CRAWLER_SERVICE_URL: crawlerUrl,
      TEXT_DETECTION_URL: textUrl,
      DEFACEMENT_SERVICE_URL: defacementUrl,
      LINK_DETECTION_SERVICE_URL: linkUrl,
      ADMIN_USERNAME: "admin",
      ADMIN_PASSWORD_HASH: hashPassword("scenario-test-pass"),
    });

    const aggregatorServer = createAggregatorApp({
      config: aggConfig,
      dataAccess,
      enableScheduler: false,
      logger: silentLogger,
      auth: { authenticate: () => ({ username: "scenario-tester" }) },
      notificationService: {
        async notifyScanResults() {
          return { notified: false, reason: "SCENARIO_CLI" };
        },
      },
    });
    const aggregatorUrl = await listen(aggregatorServer);
    servers.push(aggregatorServer);

    async function callScan(targetAggUrl, body) {
      const t0 = Date.now();
      const res = await fetch(`${targetAggUrl}/api/v1/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      return { status: res.status, elapsedMs: Date.now() - t0, json };
    }

    const scenarios = [];

    // U1: Halaman normal (ukur false positive)
    {
      const targetUrl = `${fixtureUrl}/u1-normal.html`;
      const { status, elapsedMs, json } = await callScan(aggregatorUrl, {
        crawler: { startUrl: targetUrl, allowedHosts: ["127.0.0.1"], maxDepth: 0, maxPages: 1, requestDelayMs: 0, requestTimeoutMs: 5000 },
        baselinesByUrl: { [targetUrl]: baselineNormalHtml },
      });
      const page = json.data.pages[0];
      assert.equal(status, 200);
      assert.equal(page.crawl.success, true);
      assert.equal(page.textDetection.data.detected, false);
      assert.equal(page.linkDetection.data.detected, false);
      assert.equal(page.defacementDetection.data.detected, false);
      scenarios.push({
        id: "U1",
        title: "Halaman normal",
        objective: "Mengukur false positive pada halaman tanpa konten negatif",
        status: "PASS",
        elapsedMs,
        details: {
          url: targetUrl,
          httpStatus: page.crawl.status,
          textDetected: page.textDetection.data.detected,
          linkDetected: page.linkDetection.data.detected,
          defacementDetected: page.defacementDetection.data.detected,
        },
      });
    }

    // U2: Halaman dengan satu kategori konten negatif (uji tiap kategori)
    {
      const cases = [
        { file: "positive-judi-01.html", expectedCat: "gambling" },
        { file: "positive-phishing-01.html", expectedCat: "fraud" },
        { file: "positive-pornografi-01.html", expectedCat: "pornography" },
      ];
      const subResults = [];
      let totalElapsed = 0;
      for (const c of cases) {
        const targetUrl = `${fixtureUrl}/${c.file}`;
        const { status, elapsedMs, json } = await callScan(aggregatorUrl, {
          crawler: { startUrl: targetUrl, allowedHosts: ["127.0.0.1"], maxDepth: 0, maxPages: 1, requestDelayMs: 0, requestTimeoutMs: 5000 },
        });
        totalElapsed += elapsedMs;
        const page = json.data.pages[0];
        const cats = (page.textDetection.data.categories || []).map((x) => x.category);
        const patterns = Array.from(new Set((page.textDetection.data.categories || []).flatMap((x) => x.matches.map((m) => m.pattern))));
        assert.equal(status, 200);
        assert.equal(page.textDetection.data.detected, true);
        assert.deepEqual(cats, [c.expectedCat]);
        subResults.push({ file: c.file, detectedCategories: cats, patterns, elapsedMs });
      }
      scenarios.push({
        id: "U2",
        title: "Halaman dengan satu kategori konten negatif",
        objective: "Menguji deteksi teks tiap kategori",
        status: "PASS",
        elapsedMs: totalElapsed,
        details: { cases: subResults },
      });
    }

    // U3: Halaman dengan kombinasi beberapa kategori
    {
      const targetUrl = `${fixtureUrl}/u3-multi.html`;
      const { status, elapsedMs, json } = await callScan(aggregatorUrl, {
        crawler: { startUrl: targetUrl, allowedHosts: ["127.0.0.1"], maxDepth: 0, maxPages: 1, requestDelayMs: 0, requestTimeoutMs: 5000 },
      });
      const page = json.data.pages[0];
      const cats = (page.textDetection.data.categories || []).map((x) => x.category);
      const patternsByCat = Object.fromEntries(
        (page.textDetection.data.categories || []).map((x) => [
          x.category,
          Array.from(new Set(x.matches.map((m) => m.pattern))),
        ]),
      );
      assert.equal(status, 200);
      assert.equal(page.textDetection.data.detected, true);
      assert.deepEqual(cats.sort(), ["fraud", "gambling", "pornography"]);
      scenarios.push({
        id: "U3",
        title: "Halaman dengan kombinasi beberapa kategori",
        objective: "Menguji deteksi beberapa kategori pada satu halaman",
        status: "PASS",
        elapsedMs,
        details: { url: targetUrl, detectedCategories: cats, patternsByCat },
      });
    }

    // U4: Halaman dengan tautan mencurigakan dan perubahan dari baseline
    {
      const targetUrl = `${fixtureUrl}/u4-link-deface.html`;
      const { status, elapsedMs, json } = await callScan(aggregatorUrl, {
        crawler: { startUrl: targetUrl, allowedHosts: ["127.0.0.1"], maxDepth: 0, maxPages: 1, requestDelayMs: 0, requestTimeoutMs: 5000 },
        baselinesByUrl: { [targetUrl]: baselineNormalHtml },
      });
      const page = json.data.pages[0];
      assert.equal(status, 200);
      assert.equal(page.linkDetection.success, true);
      assert.equal(page.linkDetection.data.detected, true);
      assert.equal(page.defacementDetection.success, true);
      assert.equal(page.defacementDetection.data.detected, true);

      const linkIndicators = page.linkDetection.data.links.flatMap((l) =>
        (l.indicators || []).map((ind) => ind.type),
      );
      const defacementIndicators = (page.defacementDetection.data.indicators || []).map(
        (ind) => ind.type || ind.code || ind.reason || JSON.stringify(ind),
      );
      assert.ok(linkIndicators.includes("ip_hostname"));
      assert.ok(linkIndicators.includes("external_redirect_parameter"));
      assert.ok(defacementIndicators.length > 0);
      scenarios.push({
        id: "U4",
        title: "Halaman dengan tautan mencurigakan dan perubahan dari baseline",
        objective: "Menguji layanan deteksi tautan dan defacement",
        status: "PASS",
        elapsedMs,
        details: {
          url: targetUrl,
          linkDetected: page.linkDetection.data.detected,
          linkIndicators,
          defacementDetected: page.defacementDetection.data.detected,
          defacementIndicators,
        },
      });
    }

    // U5: Pemindaian banyak URL (mengukur waktu & memeriksa batas maxDepth/maxPages crawler)
    {
      const targetUrl = `${fixtureUrl}/u5/index.html`;
      const run1 = await callScan(aggregatorUrl, {
        crawler: { startUrl: targetUrl, allowedHosts: ["127.0.0.1"], maxDepth: 1, maxPages: 5, requestDelayMs: 10, requestTimeoutMs: 5000 },
      });
      const pages1 = run1.json.data.pages;
      assert.equal(run1.status, 200);
      assert.equal(pages1.length, 5);
      assert.ok(pages1.every((p) => p.crawl.depth <= 1));
      assert.ok(pages1.every((p) => !p.url.includes("eksternal-luar.example")));

      const run2 = await callScan(aggregatorUrl, {
        crawler: { startUrl: targetUrl, allowedHosts: ["127.0.0.1"], maxDepth: 2, maxPages: 8, requestDelayMs: 10, requestTimeoutMs: 5000 },
      });
      const pages2 = run2.json.data.pages;
      assert.equal(run2.status, 200);
      assert.equal(pages2.length, 8);
      assert.ok(pages2.some((p) => p.crawl.depth === 2));
      assert.ok(pages2.every((p) => p.crawl.depth <= 2));

      scenarios.push({
        id: "U5",
        title: "Pemindaian banyak Uniform Resource Locator (URL)",
        objective: "Mengukur waktu pemindaian dan memeriksa batas penelusuran crawler",
        status: "PASS",
        elapsedMs: run1.elapsedMs + run2.elapsedMs,
        details: {
          runMaxDepth1MaxPages5: {
            crawledPages: pages1.length,
            maxObservedDepth: Math.max(...pages1.map((p) => p.crawl.depth)),
            elapsedMs: run1.elapsedMs,
            urls: pages1.map((p) => `${p.url.replace(fixtureUrl, "")} (d=${p.crawl.depth})`),
          },
          runMaxDepth2MaxPages8: {
            crawledPages: pages2.length,
            maxObservedDepth: Math.max(...pages2.map((p) => p.crawl.depth)),
            elapsedMs: run2.elapsedMs,
            urls: pages2.map((p) => `${p.url.replace(fixtureUrl, "")} (d=${p.crawl.depth})`),
          },
        },
      });
    }

    // U6: Satu layanan pemeriksa dinonaktifkan -> layanan lain dan aggregator tetap menghasilkan hasil parsial
    {
      await closeServer(defacementServer); // Matikan layanan Defacement Service secara nyata!
      const targetUrl = `${fixtureUrl}/u4-link-deface.html`;
      const { status, elapsedMs, json } = await callScan(aggregatorUrl, {
        crawler: { startUrl: targetUrl, allowedHosts: ["127.0.0.1"], maxDepth: 0, maxPages: 1, requestDelayMs: 0, requestTimeoutMs: 5000 },
        baselinesByUrl: { [targetUrl]: baselineNormalHtml },
      });
      const page = json.data.pages[0];
      const persisted = dataAccess.scans.findById(page.id);

      assert.equal(status, 200);
      assert.equal(json.success, true);
      assert.equal(page.defacementDetection.success, false);
      assert.equal(page.defacementDetection.error.code, "SERVICE_UNAVAILABLE");
      assert.equal(page.textDetection.success, true);
      assert.equal(page.linkDetection.success, true);
      assert.equal(page.linkDetection.data.detected, true);
      assert.equal(persisted.defacementDetectionStatus, "failed");
      assert.equal(persisted.textDetectionStatus, "success");
      assert.equal(persisted.linkDetectionStatus, "success");

      scenarios.push({
        id: "U6",
        title: "Satu layanan pemeriksa dinonaktifkan",
        objective: "Memeriksa apakah layanan lain dan aggregator tetap menghasilkan hasil parsial",
        status: "PASS",
        elapsedMs,
        details: {
          disabledService: "defacement-service",
          httpApiStatus: status,
          defacementSuccess: page.defacementDetection.success,
          defacementErrorCode: page.defacementDetection.error.code,
          textDetectionSuccess: page.textDetection.success,
          linkDetectionSuccess: page.linkDetection.success,
          linkDetected: page.linkDetection.data.detected,
          dbStatuses: {
            text: persisted.textDetectionStatus,
            link: persisted.linkDetectionStatus,
            defacement: persisted.defacementDetectionStatus,
          },
        },
      });
    }

    const report = {
      executedAt: new Date().toISOString(),
      totalScenarios: scenarios.length,
      passedCount: scenarios.filter((s) => s.status === "PASS").length,
      scenarios,
    };

    const outPath = path.join(
      __dirname,
      "..",
      "evaluation",
      "reports",
      "scenario-u1-u6-results.json",
    );
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");

    console.log("======================================================================");
    console.log(" PENGUJIAN SKENARIO SISTEM U1 - U6 (LIVE MICROSERVICES)");
    console.log("======================================================================");
    for (const s of scenarios) {
      console.log(`[${s.id}] ${s.status} | ${s.title} (${s.elapsedMs}ms)`);
    }
    console.log(`\nSaved JSON report: ${outPath}`);
    return report;
  } finally {
    await Promise.all(servers.map(closeServer));
    dataAccess.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  runScenariosU1toU6().catch((err) => {
    console.error("Scenario U1-U6 failed:", err);
    process.exit(1);
  });
}

module.exports = { runScenariosU1toU6 };
