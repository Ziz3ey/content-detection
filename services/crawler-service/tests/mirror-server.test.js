const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");

const { crawlWithSummary } = require("../src/index");
const { createMirrorServer } = require("../src/mirror-server/server");
const { buildOpdSitePages } = require("../src/mirror-server/pages");
const { OPD_SITES } = require("../src/mirror-server/opd-catalog");
const { rewriteMirrorHtmlLinks } = require("../src/mirror-server/mirror-fs");

test("Mirror Server: uses built-in OPD template when mirror-html folder is empty", async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "mirror-empty-"));
  const bpbd = OPD_SITES.find((s) => s.slug === "bpbd");
  assert.ok(bpbd);

  const mirror = createMirrorServer(0, buildOpdSitePages(bpbd), {
    siteDir: tempRoot,
    officialUrl: bpbd.liveUrl,
  });
  const addr = await mirror.start();

  try {
    const res = await fetch(`http://127.0.0.1:${addr.port}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /BPBD/);
  } finally {
    await mirror.stop();
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("Mirror Server: serves Chrome Webpage Complete HTML, rewrites domain links, serves static assets, and supports crawling", async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "mirror-saved-"));
  const bpbd = OPD_SITES.find((s) => s.slug === "bpbd");

  const homeHtml = `<!DOCTYPE html>
<!-- saved from url=(0031)https://bpbd.sumbawakab.go.id/ -->
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Badan Penanggulangan Bencana Daerah Kabupaten Sumbawa</title>
  <link rel="stylesheet" href="./Badan%20Penanggulangan_files/style.css">
</head>
<body>
  <nav>
    <a href="https://bpbd.sumbawakab.go.id/layanan">Layanan Darurat</a>
  </nav>
  <main>
    <h1>SAMOTA</h1>
    <img src="./Badan%20Penanggulangan_files/samota.png" alt="Jembatan Samota">
    <p>Portal Asli BPBD Kabupaten Sumbawa.</p>
  </main>
</body>
</html>`;

  const layananHtml = `<!DOCTYPE html>
<!-- saved from url=(0038)https://bpbd.sumbawakab.go.id/layanan -->
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Layanan - BPBD Sumbawa</title>
</head>
<body>
  <h1>Layanan Kesiapsiagaan Bencana</h1>
  <p>Pusdalops BPBD siaga 24 jam melayani laporan masyarakat.</p>
  <a href="https://bpbd.sumbawakab.go.id/">Kembali ke Beranda</a>
</body>
</html>`;

  await fs.mkdir(path.join(tempRoot, "Badan Penanggulangan_files"), { recursive: true });
  await fs.writeFile(
    path.join(tempRoot, "Badan Penanggulangan Bencana Daerah.html"),
    homeHtml,
    "utf8",
  );
  await fs.writeFile(
    path.join(tempRoot, "Layanan - BPBD.html"),
    layananHtml,
    "utf8",
  );
  await fs.writeFile(
    path.join(tempRoot, "Badan Penanggulangan_files", "style.css"),
    "body { background: #1e40af; }",
    "utf8",
  );
  await fs.writeFile(
    path.join(tempRoot, "Badan Penanggulangan_files", "bootstrap.bundle.min.js.download"),
    "window.bootstrapReady = true;",
    "utf8",
  );
  await fs.writeFile(
    path.join(tempRoot, "Badan Penanggulangan_files", "css2"),
    "body { font-family: 'Plus Jakarta Sans', sans-serif; }",
    "utf8",
  );

  const mirror = createMirrorServer(0, buildOpdSitePages(bpbd), {
    siteDir: tempRoot,
    officialUrl: bpbd.liveUrl,
  });
  const addr = await mirror.start();

  try {
    // 1. Cek beranda memakai file asli dan link internal ditulis ulang ke path relatif lokal
    const homeRes = await fetch(`http://127.0.0.1:${addr.port}/`);
    assert.equal(homeRes.status, 200);
    const servedHome = await homeRes.text();
    assert.match(servedHome, /<h1>SAMOTA<\/h1>/);
    assert.match(servedHome, /href="\/layanan"/);

    // 2. Cek aset CSS dari folder '_files' dengan spasi %20 terlayani dengan MIME type benar
    const cssRes = await fetch(
      `http://127.0.0.1:${addr.port}/Badan%20Penanggulangan_files/style.css`,
    );
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers.get("content-type"), /text\/css/);
    assert.match(await cssRes.text(), /#1e40af/);

    // 2b. Cek berkas .js.download dan Google Fonts 'css2' disajikan dengan MIME type yang benar
    const jsRes = await fetch(
      `http://127.0.0.1:${addr.port}/Badan%20Penanggulangan_files/bootstrap.bundle.min.js.download`,
    );
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get("content-type"), /application\/javascript/);

    const fontCssRes = await fetch(
      `http://127.0.0.1:${addr.port}/Badan%20Penanggulangan_files/css2`,
    );
    assert.equal(fontCssRes.status, 200);
    assert.match(fontCssRes.headers.get("content-type"), /text\/css/);

    // 2c. Cek font FontAwesome redirect ke CDN jika tidak tersimpan lokal
    const fontRes = await fetch(
      `http://127.0.0.1:${addr.port}/webfonts/fa-solid-900.woff2`,
      { redirect: "manual" },
    );
    assert.equal(fontRes.status, 302);
    assert.match(fontRes.headers.get("location"), /fa-solid-900\.woff2/);

    // 2d. Cek menu standar yang belum disimpan jatuh ke halaman cadangan 200 OK dengan banner panduan
    const fallbackRes = await fetch(`http://127.0.0.1:${addr.port}/tentang-kami`);
    assert.equal(fallbackRes.status, 200);
    const fallbackHtml = await fallbackRes.text();
    assert.match(fallbackHtml, /Mode Cadangan \(Halaman Belum Disimpan\)/);

    // 3. Cek proteksi path traversal agar file di luar folder mirror tidak bocor
    const traversalRes = await fetch(
      `http://127.0.0.1:${addr.port}/../../package.json`,
    );
    assert.equal(traversalRes.status, 404);

    // 4. Jalankan crawler penuh terhadap saved mirror agar membuktikan HTTP crawl + traversal bekerja
    const crawlResult = await crawlWithSummary(
      {
        startUrl: `http://127.0.0.1:${addr.port}/`,
        allowedHosts: ["127.0.0.1"],
        maxDepth: 2,
        maxPages: 5,
        requestDelayMs: 10,
        requestDelayMaxMs: 20,
        requestTimeoutMs: 5000,
      },
      { skipTextDetection: true },
    );

    assert.equal(crawlResult.summary.stoppedEarly, false);
    assert.equal(crawlResult.pages.length, 2);
    const urls = crawlResult.pages.map((p) => new URL(p.url).pathname);
    assert.deepEqual(urls, ["/", "/layanan"]);
    assert.match(crawlResult.pages[0].text, /Portal Asli BPBD Kabupaten Sumbawa/);
    assert.match(crawlResult.pages[1].text, /Pusdalops BPBD siaga 24 jam/);
  } finally {
    await mirror.stop();
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("Mirror FS: rewriteMirrorHtmlLinks only rewrites navigation attributes of the target domain", () => {
  const sample = `
    <a href="https://bpbd.sumbawakab.go.id/layanan?id=1">Layanan</a>
    <a href="https://www.bpbd.sumbawakab.go.id">Home</a>
    <a href="https://bpbd.sumbawakab.go.id.evil.com/phish">External</a>
    <img src="https://bpbd.sumbawakab.go.id/logo.png">
  `;
  const out = rewriteMirrorHtmlLinks(sample, "https://bpbd.sumbawakab.go.id/");
  assert.match(out, /href="\/layanan\?id=1"/);
  assert.match(out, /href="\/"/);
  assert.match(out, /href="https:\/\/bpbd\.sumbawakab\.go\.id\.evil\.com\/phish"/);
  assert.match(out, /src="https:\/\/bpbd\.sumbawakab\.go\.id\/logo\.png"/);
});

test("OPD Catalog: includes all 33 official Sumbawa OPD domains without duplicates and preserves test 25 slice", () => {
  assert.equal(OPD_SITES.length, 33);
  const slugs = new Set(OPD_SITES.map((s) => s.slug));
  const ports = new Set(OPD_SITES.map((s) => s.port));
  const liveUrls = new Set(OPD_SITES.map((s) => s.liveUrl));
  assert.equal(slugs.size, 33);
  assert.equal(ports.size, 33);
  assert.equal(liveUrls.size, 33);

  assert.ok(liveUrls.has("https://bkad.sumbawakab.go.id/"));
  assert.ok(liveUrls.has("https://dispussip.sumbawakab.go.id/"));
  assert.ok(liveUrls.has("https://dukcapil.sumbawakab.go.id/"));
  assert.ok(liveUrls.has("https://web.disdikbud.sumbawakab.go.id/"));
  assert.ok(liveUrls.has("https://disketapang.sumbawakab.go.id/"));
  assert.ok(liveUrls.has("https://dinaslh.sumbawakab.go.id/"));

  const first25Slugs = new Set(OPD_SITES.slice(0, 25).map((s) => s.slug));
  assert.ok(first25Slugs.has("bapenda"));
  assert.ok(first25Slugs.has("bkpsdm"));
  assert.ok(first25Slugs.has("bpbd"));
  assert.ok(first25Slugs.has("pupr"));
});
