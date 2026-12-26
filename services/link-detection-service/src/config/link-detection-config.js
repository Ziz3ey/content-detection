// Ambang batas maksimum panjang URL dan ukuran body request JSON.
const MAX_URL_LENGTH = 2048;
const MAX_REQUEST_BYTES = 8192;
// Batas maksimal label subdomain sebelum dianggap terlalu banyak (lebih dari 2).
const MAX_SUBDOMAIN_COUNT = 2;
// Jumlah label domain utama yang dikecualikan saat menghitung subdomain (misal: contoh.com = 2 label).
const DOMAIN_LABEL_COUNT = 2;
// Rasio ambang URL panjang: 75% dari 2048 = 1536 karakter.
const LONG_URL_INDICATOR_RATIO = 0.75;
// Jumlah minimal tanda hubung (-) dalam satu label hostname untuk ditandai tidak lazim.
const MIN_SUSPICIOUS_HYPHENS = 3;
// Pola path file/direktori sensitif yang rawan disalahgunakan atau bocor.
const SUSPICIOUS_PATH_PATTERNS = Object.freeze([
  Object.freeze({ id: "dot_env_path", pattern: /(?:^|\/)\.env(?:\/|$)/i }),
  Object.freeze({ id: "git_metadata_path", pattern: /(?:^|\/)\.git(?:\/|$)/i }),
  Object.freeze({
    id: "wp_config_path",
    pattern: /(?:^|\/)wp-config\.php(?:\/|$)/i,
  }),
]);
// Daftar nama parameter query yang umum dipakai untuk pengalihan halaman (redirect).
const REDIRECT_QUERY_PARAMETERS = Object.freeze([
  "continue",
  "next",
  "redirect",
  "redirect_uri",
  "return",
  "return_url",
  "url",
]);
const PORT = process.env.PORT ? Number(process.env.PORT) : 3003;

module.exports = {
  MAX_REQUEST_BYTES,
  MAX_SUBDOMAIN_COUNT,
  MAX_URL_LENGTH,
  DOMAIN_LABEL_COUNT,
  LONG_URL_INDICATOR_RATIO,
  MIN_SUSPICIOUS_HYPHENS,
  PORT,
  REDIRECT_QUERY_PARAMETERS,
  SUSPICIOUS_PATH_PATTERNS,
};
