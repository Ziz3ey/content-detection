const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { classifyCrawlIssue } = require("../src/utils/error-classifier");
const {
  summarizeScanFindings,
  buildScanCompletionEmail,
} = require("../src/services/email-template");
const { createNotificationService } = require("../src/services/notification-service");

function createMemoryNotificationRepo() {
  const rows = [];
  return {
    rows,
    findByScanId(scanId, channel = "email") {
      return rows.find((r) => r.scanId === scanId && r.channel === channel) || null;
    },
    updateByScanId(scanId, entry, channel = "email") {
      const idx = rows.findIndex(
        (r) => r.scanId === scanId && r.channel === channel,
      );
      const saved = { id: `notif-${rows.length + 1}`, scanId, channel, ...entry };
      if (idx >= 0) rows[idx] = saved;
      else rows.push(saved);
      return saved;
    },
  };
}

describe("Aggregator Crawl Error Classification & Automatic Notifications", () => {
  it("classifies HTTP 404, 403, 500, timeout, and empty/malformed HTML with clear explanations", () => {
    const e404 = classifyCrawlIssue({ httpStatus: 404, url: "https://opd.go.id/hilang" });
    assert.equal(e404.code, "HTTP_404");
    assert.match(e404.title, /404/);
    assert.match(e404.message, /dihapus|dipindahkan|salah/i);
    assert.ok(e404.recommendation.length > 5);

    const e403 = classifyCrawlIssue({
      httpStatus: 403,
      error: { blockedBy: "cloudflare" },
      url: "https://opd.go.id/admin",
    });
    assert.equal(e403.code, "ACCESS_DENIED");
    assert.equal(e403.httpStatus, 403);
    assert.match(e403.message, /diblokir|izin|cloudflare/i);

    const e500 = classifyCrawlIssue({ httpStatus: 500, url: "https://opd.go.id/api" });
    assert.equal(e500.code, "HTTP_500");
    assert.match(e500.message, /internal server|kesalahan/i);

    const eTimeout = classifyCrawlIssue({
      error: { code: "REQUEST_TIMEOUT", message: "Request timed out after 10000ms" },
    });
    assert.equal(eTimeout.code, "REQUEST_TIMEOUT");
    assert.match(eTimeout.title, /Timeout/i);

    const eEmpty = classifyCrawlIssue({ error: { code: "EMPTY_HTML" } });
    assert.equal(eEmpty.code, "EMPTY_HTML");
    assert.match(eEmpty.message, /kosong/i);

    const eMalformed = classifyCrawlIssue({ error: { code: "MALFORMED_HTML" } });
    assert.equal(eMalformed.code, "MALFORMED_HTML");
    assert.match(eMalformed.message, /rusak/i);
  });

  it("summarizes mixed errors and builds complete email without false 'Status Keamanan Bersih'", () => {
    const records = [
      {
        id: "scan-ok",
        url: "https://portal.sumbawakab.go.id/",
        crawlStatus: "success",
        httpStatus: 200,
        scannedAt: "2026-12-02T10:00:00Z",
        textDetectionStatus: "success",
        linkDetectionStatus: "success",
        defacementDetectionStatus: "skipped",
        textDetection: { success: true, data: { detected: false, categories: [] } },
        linkDetection: { success: true, data: { detected: false, links: [] } },
      },
      {
        id: "scan-404",
        url: "https://portal.sumbawakab.go.id/halaman-hilang",
        crawlStatus: "failed",
        httpStatus: 404,
        scannedAt: "2026-12-02T10:00:01Z",
        crawlMetadata: {
          error: {
            code: "HTTP_404",
            message: "Halaman tidak ditemukan pada URL tersebut.",
          },
        },
      },
      {
        id: "scan-403",
        url: "https://portal.sumbawakab.go.id/panel-rahasia",
        crawlStatus: "failed",
        httpStatus: 403,
        scannedAt: "2026-12-02T10:00:02Z",
        crawlMetadata: {
          error: {
            code: "HTTP_403",
            blockedBy: "cloudflare",
          },
        },
      },
      {
        id: "scan-500",
        url: "https://portal.sumbawakab.go.id/modul-rusak",
        crawlStatus: "failed",
        httpStatus: 500,
        scannedAt: "2026-12-02T10:00:03Z",
      },
      {
        id: "scan-empty",
        url: "https://portal.sumbawakab.go.id/kosong",
        crawlStatus: "failed",
        httpStatus: 200,
        scannedAt: "2026-12-02T10:00:04Z",
        crawlMetadata: {
          error: { code: "EMPTY_HTML", subCode: "SPA_EMPTY_SHELL" },
        },
      },
      {
        id: "scan-warn",
        url: "https://portal.sumbawakab.go.id/lama",
        crawlStatus: "success",
        httpStatus: 200,
        scannedAt: "2026-12-02T10:00:05Z",
        crawlMetadata: {
          warnings: [
            {
              code: "META_REFRESH_REDIRECT",
              title: "Meta Refresh Redirect",
              message: "Halaman mengarahkan otomatis lewat meta refresh.",
            },
          ],
        },
      },
    ];

    const summary = summarizeScanFindings(records);
    assert.equal(summary.hasIndication, false);
    assert.equal(summary.hasCrawlErrors, true);
    assert.equal(summary.hasIssues, true);
    assert.equal(summary.errorPages.length, 4);
    assert.equal(summary.warningPages.length, 1);

    const email = buildScanCompletionEmail({
      siteName: "Portal Sumbawa",
      startUrl: "https://portal.sumbawakab.go.id/",
      scannedAt: "2026-12-02T10:00:05Z",
      summary,
      crawlSummary: {
        stoppedEarly: true,
        stopReason: "Server membatasi permintaan beruntun",
        stopStatus: 429,
      },
    });

    assert.doesNotMatch(email.html, /Status Keamanan Bersih/i);
    assert.doesNotMatch(email.text, /Status Keamanan Bersih/i);
    assert.match(email.subject, /Kendala|Eror|Gagal/i);

    for (const problematic of [
      "https://portal.sumbawakab.go.id/halaman-hilang",
      "https://portal.sumbawakab.go.id/panel-rahasia",
      "https://portal.sumbawakab.go.id/modul-rusak",
      "https://portal.sumbawakab.go.id/kosong",
      "https://portal.sumbawakab.go.id/lama",
    ]) {
      assert.ok(email.html.includes(problematic), `HTML email missing ${problematic}`);
      assert.ok(email.text.includes(problematic), `Plain text email missing ${problematic}`);
    }

    assert.ok(email.html.includes("404"));
    assert.ok(email.html.includes("403"));
    assert.ok(email.html.includes("500"));
    assert.match(email.html, /Struktur Halaman HTML Kosong/i);
    assert.match(email.html, /Server membatasi permintaan beruntun/i);
  });

  it("automatically sends alert email when notifyOnClean is false if any URL fails or faces obstacles", async () => {
    const sentMessages = [];
    const notifications = createMemoryNotificationRepo();
    const service = createNotificationService({
      config: { isConfigured: true, from: "csirt@sumbawakab.go.id", to: "admin@sumbawakab.go.id" },
      notifications,
      sites: { findAll: () => [{ name: "Dinas Uji", url: "https://uji.sumbawakab.go.id" }] },
      transporter: {
        async sendMail(msg) {
          sentMessages.push(msg);
          return { messageId: "msg-err-001" };
        },
      },
      logger: { info() {}, warn() {}, error() {} },
    });

    const result = await service.notifyScanResults({
      startUrl: "https://uji.sumbawakab.go.id/",
      officerEmail: null,
      notifyOnClean: false,
      records: [
        {
          id: "err-rec-1",
          url: "https://uji.sumbawakab.go.id/broken",
          crawlStatus: "failed",
          httpStatus: 500,
          scannedAt: "2026-12-02T10:15:00Z",
          crawlMetadata: { error: { code: "HTTP_500" } },
        },
      ],
    });

    assert.equal(result.notified, true);
    assert.equal(result.status, "sent");
    assert.equal(sentMessages.length, 1);
    assert.ok(sentMessages[0].html.includes("https://uji.sumbawakab.go.id/broken"));
    assert.equal(notifications.rows.length, 1);
    assert.equal(notifications.rows[0].status, "sent");
  });

  it("does NOT send email when notifyOnClean is false, officerEmail is null, and all pages are genuinely clean", async () => {
    const sentMessages = [];
    const notifications = createMemoryNotificationRepo();
    const service = createNotificationService({
      config: { isConfigured: true, from: "csirt@sumbawakab.go.id", to: "admin@sumbawakab.go.id" },
      notifications,
      sites: { findAll: () => [] },
      transporter: {
        async sendMail(msg) {
          sentMessages.push(msg);
          return { messageId: "msg-clean" };
        },
      },
      logger: { info() {}, warn() {}, error() {} },
    });

    const result = await service.notifyScanResults({
      startUrl: "https://bersih.sumbawakab.go.id/",
      officerEmail: null,
      notifyOnClean: false,
      records: [
        {
          id: "ok-rec-1",
          url: "https://bersih.sumbawakab.go.id/",
          crawlStatus: "success",
          httpStatus: 200,
          scannedAt: "2026-12-02T10:20:00Z",
          textDetectionStatus: "success",
          linkDetectionStatus: "success",
          textDetection: { success: true, data: { detected: false, categories: [] } },
          linkDetection: { success: true, data: { detected: false, links: [] } },
        },
      ],
    });

    assert.equal(result.notified, false);
    assert.equal(result.reason, "NO_INDICATIONS");
    assert.equal(sentMessages.length, 0);
  });

  it("streams and persists incremental progress percentages and live pages during scan execution", async () => {
    const { CrawlerClient } = require("../src/clients/crawler-client");
    const { createScanService } = require("../src/services/scan-service");
    const { createScanWorkerService } = require("../src/services/scan-worker-service");

    const ndjson = [
      JSON.stringify({ type: "started", startUrl: "https://opd.go.id/", maxPages: 2 }),
      JSON.stringify({ type: "stage", stage: "fetching_page", crawledCount: 1, discoveredCount: 2, maxPages: 2 }),
      JSON.stringify({
        type: "progress",
        crawledCount: 1,
        discoveredCount: 2,
        maxPages: 2,
        page: { url: "https://opd.go.id/", status: 200, depth: 0, success: true },
      }),
      JSON.stringify({
        type: "progress",
        crawledCount: 2,
        discoveredCount: 2,
        maxPages: 2,
        page: { url: "https://opd.go.id/sub", status: 404, depth: 1, success: false, error: { code: "HTTP_404" } },
      }),
      JSON.stringify({
        type: "complete",
        success: true,
        data: {
          pages: [
            { url: "https://opd.go.id/", status: 200, depth: 0, success: true, text: "Beranda", links: [] },
            { url: "https://opd.go.id/sub", status: 404, depth: 1, success: false, error: { code: "HTTP_404" } },
          ],
          summary: { pagesProcessed: 2, failedPagesCount: 1 },
        },
      }),
    ].join("\n") + "\n";

    const encoder = new TextEncoder();
    const client = new CrawlerClient(
      { url: "http://crawler.local", timeoutMs: 5000 },
      {
        async fetchImpl() {
          return new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(encoder.encode(ndjson));
                controller.close();
              },
            }),
            { status: 200, headers: { "content-type": "application/x-ndjson" } },
          );
        },
      },
    );

    const jobUpdates = [];
    const jobStore = new Map();
    const scanJobs = {
      create(job) {
        jobStore.set(job.id, { ...job });
        return { ...job };
      },
      findById(id) {
        return jobStore.get(id) || null;
      },
      update(id, fields) {
        const next = { ...(jobStore.get(id) || {}), ...fields };
        jobStore.set(id, next);
        jobUpdates.push({
          status: next.status,
          progressScanned: next.progressScanned,
          progressTotal: next.progressTotal,
          percent: next.resultSummary?.progressPercent,
          crawledPages: next.resultSummary?.crawledPages,
        });
        return next;
      },
    };

    const scan = createScanService({
      crawlerClient: client,
      analyze: async () => ({
        textDetection: { success: true, data: { detected: false, categories: [] } },
        defacementDetection: null,
        linkDetection: { success: true, data: { detected: false, links: [] } },
      }),
      scans: {
        createMany(rows) {
          return rows.map((r, i) => ({ id: `rec-${i + 1}`, ...r }));
        },
      },
      logger: { info() {}, warn() {}, error() {} },
    });

    const worker = createScanWorkerService({
      scanJobs,
      scan,
      sites: { findAll: () => [] },
      logger: { info() {}, warn() {}, error() {} },
    });

    const job = await worker.dispatchSingleScan({
      input: { crawler: { startUrl: "https://opd.go.id/", maxPages: 2 } },
      officerEmail: "petugas@opd.go.id",
    });

    for (let i = 0; i < 40; i++) {
      if (jobStore.get(job.id)?.status === "completed") break;
      await new Promise((r) => setTimeout(r, 15));
    }

    const runningPcts = jobUpdates
      .filter((u) => u.status === "running" && typeof u.percent === "number")
      .map((u) => u.percent);
    assert.ok(runningPcts.length >= 2, "Expected multiple intermediate progress updates");
    assert.ok(runningPcts.some((p) => p > 0 && p < 65));
    assert.ok(runningPcts.some((p) => p >= 60 && p < 100));
    assert.equal(jobStore.get(job.id).status, "completed");
  });
});
