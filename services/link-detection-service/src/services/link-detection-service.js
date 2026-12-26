/*
 * ALUR KERJA DETEKSI TAUTAN (Link Detection Service):
 * 1. Terima URL yang sudah divalidasi & dipecah (parsedUrl) oleh controller.
 * 2. Jalankan 7 detektor heuristik secara statis (tanpa membuka tautan eksternal).
 * 3. Kumpulkan seluruh indikator yang aktif (buang hasil null).
 * 4. Kembalikan { detected: true/false, indicators } untuk ditinjau admin.
 */
const { analyzeCredentials } = require("../detectors/credentials-detector");
const {
  analyzeEncodedStructure,
} = require("../detectors/encoded-structure-detector");
const { analyzeIpHostname } = require("../detectors/ip-hostname-detector");
const { analyzeSubdomainCount } = require("../detectors/subdomain-detector");
const {
  analyzeSuspiciousHostname,
} = require("../detectors/suspicious-hostname-detector");
const {
  analyzeSuspiciousPath,
} = require("../detectors/suspicious-path-detector");
const { analyzeUrlLength } = require("../detectors/url-length-detector");

// Menganalisis struktur URL secara statis (tanpa membuka tautan) memakai 7 detektor heuristik.
function analyzeUrl(inputUrl, parsedUrl) {
  // Jalankan seluruh aturan deteksi lalu buang hasil null (aturan yang tidak terpenuhi).
  const indicators = [
    analyzeUrlLength(inputUrl), // 1. Panjang URL melebihi ambang 1536 karakter
    analyzeSubdomainCount(parsedUrl), // 2. Terlalu banyak subdomain (> 2)
    analyzeIpHostname(parsedUrl), // 3. Hostname memakai alamat IP langsung
    analyzeSuspiciousHostname(parsedUrl), // 4. Hostname punycode (xn--) atau banyak tanda hubung
    analyzeEncodedStructure(parsedUrl), // 5. Karakter struktural URL di-encode (obfuscation)
    analyzeCredentials(parsedUrl), // 6. Username/password disisipkan di dalam URL
    ...analyzeSuspiciousPath(parsedUrl), // 7. Path sensitif (.env/.git/wp-config.php) & redirect eksternal
  ].filter(Boolean);

  // URL ditandai terindikasi jika ditemukan minimal 1 indikator untuk ditinjau admin.
  return {
    detected: indicators.length > 0,
    indicators,
  };
}

module.exports = { analyzeUrl };
