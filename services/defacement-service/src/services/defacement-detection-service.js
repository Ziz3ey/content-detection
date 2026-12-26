/*
 * ALUR KERJA DETEKSI DEFACEMENT (Defacement Service):
 * 1. Ekstrak judul dan teks bersih dari HTML saat ini serta HTML baseline pembanding.
 * 2. Bandingkan judul halaman (title-detector).
 * 3. Bandingkan hash teks halaman (content-hash-detector).
 * 4. Cari pola kata khas peretasan/defacement pada judul & isi halaman (pattern-detector).
 * 5. Kembalikan { detected: true/false, indicators } dari gabungan ketiga pemeriksaan.
 */
const { analyzeContentHash } = require("../detectors/content-hash-detector");
const { analyzeDefacementPatterns } = require("../detectors/pattern-detector");
const { analyzeTitle } = require("../detectors/title-detector");
const { extractPageContent } = require("../utils/extract-page-content");

function analyzePage(html, baselineHtml) {
  const currentPage = extractPageContent(html);
  const baselinePage = extractPageContent(baselineHtml);
  const indicators = [
    analyzeTitle(currentPage.title, baselinePage.title),
    analyzeContentHash(currentPage.text, baselinePage.text),
    ...analyzeDefacementPatterns(`${currentPage.title}\n${currentPage.text}`),
  ].filter(Boolean);

  return {
    detected: indicators.length > 0,
    indicators,
  };
}

module.exports = { analyzePage };
