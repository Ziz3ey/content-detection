const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  buildHtmlContextIndex,
  buildTextSnippet,
  enrichDetectionsWithLocation,
} = require("../src/utils/finding-location");

test("buildHtmlContextIndex extracts section, selector, line number, and anchor text accurately", () => {
  const html = [
    "<!doctype html>",
    "<html>",
    "<head>",
    "  <title>Berita Resmi</title>",
    "</head>",
    "<body>",
    "  <main id=\"utama\">",
    "    <article>",
    "      <p>Pengumuman resmi tentang promosi <b>slot</b> gacor di halaman berita.</p>",
    "    </article>",
    "  </main>",
    "  <footer>",
    "    <a href=\"http://192.0.2.5/promo\">Klik Promo Hadiah</a>",
    "  </footer>",
    "</body>",
    "</html>",
  ].join("\n");

  const idx = buildHtmlContextIndex(html, "https://sumbawakab.go.id/berita/artikel-1");
  assert.equal(idx.titleEntry.text, "Berita Resmi");
  assert.equal(idx.titleEntry.line, 4);
  assert.equal(idx.anchors.length, 1);
  assert.equal(idx.anchors[0].anchorText, "Klik Promo Hadiah");
  assert.equal(idx.anchors[0].line, 13);
  assert.match(idx.anchors[0].selector, /footer > a/);
});

test("enrichDetectionsWithLocation enriches text matches, links, and defacement findings with snippet and location", () => {
  const html = [
    "<!doctype html>",
    "<html>",
    "<head><title>Portal Retas Hacked By Anonymous</title></head>",
    "<body>",
    "  <main>",
    "    <p class=\"lead\">Berita layanan publik disisipi promosi <strong>slot</strong> gacor setiap hari.</p>",
    "  </main>",
    "  <footer>",
    "    <a href=\"http://185.220.101.5/daftar\">Daftar Sekarang</a>",
    "  </footer>",
    "</body>",
    "</html>",
  ].join("\n");

  const text = "Berita layanan publik disisipi promosi slot gacor setiap hari. Daftar Sekarang";
  const slotStart = text.indexOf("slot gacor");
  const slotEnd = slotStart + "slot gacor".length - 1;

  const enriched = enrichDetectionsWithLocation({
    page: {
      url: "https://opd.sumbawakab.go.id/layanan/info",
      title: "Portal Retas Hacked By Anonymous",
      text,
      html,
    },
    detections: {
      textDetection: {
        success: true,
        data: {
          detected: true,
          categories: [
            {
              category: "gambling",
              matches: [{ pattern: "slot gacor", start: slotStart, end: slotEnd }],
            },
          ],
        },
      },
      linkDetection: {
        success: true,
        data: {
          detected: true,
          links: [
            {
              url: "http://185.220.101.5/daftar",
              detected: true,
              indicators: [{ type: "ip_hostname", description: "Menggunakan IP mentah" }],
            },
          ],
        },
      },
      defacementDetection: {
        success: true,
        data: {
          detected: true,
          indicators: [
            {
              type: "title_mismatch",
              description: "Judul halaman berbeda dari baseline",
            },
            {
              type: "defacement_pattern",
              pattern: "hacked by",
              description: "Pola peretasan terdeteksi",
            },
          ],
        },
      },
    },
  });

  const textMatch = enriched.textDetection.data.categories[0].matches[0];
  assert.ok(textMatch.snippet.includes("slot gacor"));
  assert.equal(textMatch.location.path, "/layanan/info");
  assert.equal(textMatch.location.line, 6);
  assert.match(textMatch.location.selector, /main > p\.lead/);
  assert.equal(textMatch.location.charRange, `${slotStart}-${slotEnd}`);

  const linkMatch = enriched.linkDetection.data.links[0];
  assert.equal(linkMatch.anchorText, "Daftar Sekarang");
  assert.equal(linkMatch.location.line, 9);
  assert.match(linkMatch.location.selector, /footer > a/);

  const titleDeface = enriched.defacementDetection.data.indicators[0];
  assert.equal(titleDeface.location.line, 3);
  assert.match(titleDeface.location.section, /<title>/);

  const patternDeface = enriched.defacementDetection.data.indicators[1];
  assert.equal(patternDeface.location.line, 3);
});

test("buildTextSnippet trims cleanly at word boundaries around match", () => {
  const snippet = buildTextSnippet(
    "Pemerintah Kabupaten Sumbawa mengumumkan informasi layanan publik slot gacor untuk pengujian.",
    "slot gacor",
    66,
    75,
    18,
  );
  assert.ok(snippet.includes("slot gacor"));
  assert.ok(snippet.startsWith("..."));
});
