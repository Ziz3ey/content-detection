const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { crawlWithSummary } = require("../src/crawler/crawler");
const {
  readLocalSavedMirrorResponse,
  resolveSavedMirrorForHost,
} = require("../src/mirror-server/saved-mirror-fetcher");

const silentLogger = { info() {}, warn() {}, error() {} };

test("reads saved OPD HTML directly from mirror-html including subdomain aliases and skips unsaved sub-links", async () => {
  const result = await crawlWithSummary(
    {
      startUrl: "https://dlh.sumbawakab.go.id/",
      allowedHosts: ["dlh.sumbawakab.go.id"],
      maxDepth: 1,
      maxPages: 20,
      requestDelayMs: 0,
      requestTimeoutMs: 5000,
    },
    {
      useLocalSavedMirror: true,
      skipTextDetection: true,
      logger: silentLogger,
    },
  );

  assert.equal(result.pages.length, 1);
  assert.equal(result.pages[0].success, true);
  assert.equal(result.pages[0].status, 200);
  assert.equal(result.pages[0].url, "https://dlh.sumbawakab.go.id/");
  assert.equal(result.pages[0].crawlSource, "local_saved_page");
  assert.match(result.pages[0].savedPageFile, /^dinaslh\//);
  assert.match(result.pages[0].title, /Lingkungan Hidup/i);
  assert.ok(result.pages[0].links.length > 0, "Extracted links must remain intact for Link Detection");
  assert.equal(result.summary.failedPagesCount, 0);
});

test("bpkad.sumbawakab.go.id prefers real BKAD saved homepage in mirror-html/bkad", () => {
  const resolved = resolveSavedMirrorForHost("bpkad.sumbawakab.go.id");
  assert.equal(resolved.matched, true);
  assert.equal(resolved.hasSavedPages, true);
  assert.equal(resolved.slug, "bkad");

  const res = readLocalSavedMirrorResponse("https://bpkad.sumbawakab.go.id/");
  assert.equal(res.ok, true);
  assert.equal(res.status, 200);
  assert.match(res.savedPageFile, /^bkad\//);
});

test("kecsumbawa and dikbud resolve to newly saved kec-sumbawa and disdikbud pages", () => {
  const kecRes = readLocalSavedMirrorResponse("https://kecsumbawa.sumbawakab.go.id/");
  assert.equal(kecRes.ok, true);
  assert.equal(kecRes.status, 200);
  assert.match(kecRes.savedPageFile, /^kec-sumbawa\//);

  const dikbudRes = readLocalSavedMirrorResponse("https://dikbud.sumbawakab.go.id/");
  assert.equal(dikbudRes.ok, true);
  assert.equal(dikbudRes.status, 200);
  assert.match(dikbudRes.savedPageFile, /^disdikbud\//);

  const portalRes = readLocalSavedMirrorResponse("https://sumbawakab.go.id/");
  assert.equal(portalRes.ok, true);
  assert.equal(portalRes.status, 200);
  assert.match(portalRes.savedPageFile, /^portal\//);
});

test("crawls saved sub-pages when present in mirror-html and does not enqueue unsaved links", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "saved-mirror-test-"));
  try {
    const opdDir = path.join(tmpDir, "ujiopd");
    fs.mkdirSync(opdDir, { recursive: true });
    fs.writeFileSync(
      path.join(opdDir, "index.html"),
      `<!doctype html>
      <!-- saved from url=(0031)https://ujiopd.sumbawakab.go.id/ -->
      <html><head><title>Beranda Uji OPD</title></head>
      <body>
        <p>Konten resmi beranda uji OPD Kabupaten Sumbawa.</p>
        <a href="https://ujiopd.sumbawakab.go.id/profil">Profil</a>
        <a href="https://ujiopd.sumbawakab.go.id/belum-disimpan">Belum Disimpan</a>
      </body></html>`,
      "utf8",
    );
    fs.writeFileSync(
      path.join(opdDir, "profil.html"),
      `<!doctype html>
      <!-- saved from url=(0037)https://ujiopd.sumbawakab.go.id/profil -->
      <html><head><title>Profil Uji OPD</title></head>
      <body><p>Halaman profil resmi yang ikut disimpan di mirror-html.</p></body></html>`,
      "utf8",
    );

    const result = await crawlWithSummary(
      {
        startUrl: "https://ujiopd.sumbawakab.go.id/",
        allowedHosts: ["ujiopd.sumbawakab.go.id"],
        maxDepth: 1,
        maxPages: 10,
        requestDelayMs: 0,
        requestTimeoutMs: 5000,
      },
      {
        useLocalSavedMirror: true,
        mirrorHtmlDir: tmpDir,
        skipTextDetection: true,
        logger: silentLogger,
      },
    );

    assert.equal(result.pages.length, 2);
    assert.equal(result.summary.failedPagesCount, 0);
    assert.deepEqual(
      result.pages.map((p) => p.url),
      [
        "https://ujiopd.sumbawakab.go.id/",
        "https://ujiopd.sumbawakab.go.id/profil",
      ],
    );
    assert.ok(
      result.pages[0].links.includes("https://ujiopd.sumbawakab.go.id/belum-disimpan"),
      "Unsaved link must remain in links array for Link Detection analysis",
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("reports SAVED_PAGE_NOT_FOUND cleanly when an OPD folder has no saved HTML file", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "saved-mirror-empty-"));
  try {
    fs.mkdirSync(path.join(tmpDir, "rsud"), { recursive: true });
    const result = await crawlWithSummary(
      {
        startUrl: "https://rsud.sumbawakab.go.id/",
        allowedHosts: ["rsud.sumbawakab.go.id"],
        maxDepth: 1,
        maxPages: 10,
        requestDelayMs: 0,
        requestTimeoutMs: 5000,
      },
      {
        useLocalSavedMirror: true,
        mirrorHtmlDir: tmpDir,
        skipTextDetection: true,
        logger: silentLogger,
      },
    );

    assert.equal(result.pages.length, 1);
    assert.equal(result.pages[0].success, false);
    assert.equal(result.pages[0].status, 404);
    assert.equal(result.pages[0].error.code, "SAVED_PAGE_NOT_FOUND");
    assert.match(result.pages[0].error.message, /mirror-html\/rsud\//);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("does not intercept external non-sumbawakab hosts or local test sites", () => {
  assert.equal(readLocalSavedMirrorResponse("https://bappeda.mataramkota.go.id/"), null);
  assert.equal(readLocalSavedMirrorResponse("https://uts.ac.id/"), null);
  assert.equal(readLocalSavedMirrorResponse("http://127.0.0.1:8080/positive-judi-01.html"), null);
});
