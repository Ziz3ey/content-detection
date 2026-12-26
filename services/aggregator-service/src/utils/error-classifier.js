const HTTP_STATUS_MAP = {
  400: {
    code: "HTTP_400",
    category: "http_error",
    title: "Permintaan Tidak Valid (HTTP 400 Bad Request)",
    message:
      "Server target menolak permintaan karena format URL atau parameter permintaan tidak valid (HTTP 400 Bad Request).",
    recommendation:
      "Periksa format URL target dan pastikan tidak ada karakter atau parameter rusak.",
    severity: "medium",
  },
  401: {
    code: "ACCESS_DENIED",
    category: "http_error",
    title: "Akses Memerlukan Autentikasi (HTTP 401 Unauthorized)",
    message:
      "Halaman dilindungi autentikasi/login sehingga crawler tidak dapat mengakses konten tanpa kredensial (HTTP 401 Unauthorized).",
    recommendation:
      "Pastikan apakah halaman memang bersifat privat atau perlu dibuka untuk akses publik.",
    severity: "high",
  },
  403: {
    code: "ACCESS_DENIED",
    category: "waf_blocked",
    title: "Akses Ditolak / Diblokir Server (HTTP 403 Forbidden)",
    message:
      "Akses ke URL ditolak atau diblokir oleh server target, firewall aplikasi web (WAF), atau aturan izin server (HTTP 403 Forbidden).",
    recommendation:
      "Minta administrator server/OPD memeriksa firewall/WAF dan menambahkan whitelist untuk IP atau User-Agent crawler.",
    severity: "high",
  },
  404: {
    code: "HTTP_404",
    category: "http_error",
    title: "Halaman Tidak Ditemukan (HTTP 404 Not Found)",
    message:
      "Halaman tidak ditemukan pada server target (HTTP 404 Not Found). Kemungkinan halaman telah dihapus, dipindahkan tanpa pengalihan, atau alamat URL yang dimasukkan salah.",
    recommendation:
      "Periksa kembali penulisan URL, cek apakah halaman dihapus dari CMS, atau perbaiki tautan rusak pada situs.",
    severity: "high",
  },
  405: {
    code: "HTTP_405",
    category: "http_error",
    title: "Metode Permintaan Ditolak (HTTP 405 Method Not Allowed)",
    message:
      "Server target menolak metode permintaan HTTP GET pada URL ini (HTTP 405 Method Not Allowed).",
    recommendation:
      "Pastikan URL mengarah ke halaman web publik yang valid.",
    severity: "medium",
  },
  406: {
    code: "HTTP_406",
    category: "waf_blocked",
    title: "Permintaan Ditolak WAF / ModSecurity (HTTP 406)",
    message:
      "Server target menolak header atau karakteristik permintaan HTTP dari crawler (HTTP 406 Not Acceptable).",
    recommendation:
      "Periksa aturan ModSecurity atau firewall hosting pada server target.",
    severity: "high",
  },
  408: {
    code: "HTTP_408",
    category: "timeout",
    title: "Waktu Permintaan Habis di Server (HTTP 408 Request Timeout)",
    message:
      "Server memutus koneksi karena waktu tunggu permintaan habis (HTTP 408 Request Timeout).",
    recommendation: "Periksa kestabilan jaringan dan beban server target.",
    severity: "high",
  },
  410: {
    code: "HTTP_410",
    category: "http_error",
    title: "Halaman Dihapus Permanen (HTTP 410 Gone)",
    message:
      "Halaman pada URL ini telah dihapus secara permanen oleh pengelola server (HTTP 410 Gone).",
    recommendation:
      "Hapus atau perbarui URL ini dari daftar pemantauan atau tautan situs.",
    severity: "high",
  },
  429: {
    code: "RATE_LIMITED",
    category: "waf_blocked",
    title: "Batas Laju Permintaan Terlampaui (HTTP 429 Too Many Requests)",
    message:
      "Server target membatasi permintaan crawler karena terlalu banyak akses dalam waktu singkat (HTTP 429 Too Many Requests).",
    recommendation:
      "Tingkatkan jeda antar permintaan atau kurangi frekuensi pemindaian.",
    severity: "high",
  },
  451: {
    code: "HTTP_451",
    category: "http_error",
    title: "Konten Diblokir Karena Kebijakan/Hukum (HTTP 451)",
    message:
      "Konten halaman diblokir atau tidak tersedia karena pembatasan hukum/kebijakan jaringan (HTTP 451).",
    recommendation: "Konfirmasikan status domain kepada pengelola jaringan.",
    severity: "high",
  },
  500: {
    code: "HTTP_500",
    category: "http_error",
    title: "Kesalahan Internal Server (HTTP 500 Internal Server Error)",
    message:
      "Terjadi kesalahan internal pada server target (HTTP 500 Internal Server Error). Kemungkinan kegagalan skrip backend (PHP/aplikasi), kesalahan konfigurasi .htaccess/Nginx, atau error fatal database.",
    recommendation:
      "Hubungi pengelola website/OPD untuk memeriksa error log aplikasi web dan server.",
    severity: "critical",
  },
  502: {
    code: "HTTP_502",
    category: "http_error",
    title: "Kesalahan Gateway Server (HTTP 502 Bad Gateway)",
    message:
      "Server proxy/gateway menerima respons tidak valid atau terputus dari server aplikasi di belakangnya (HTTP 502 Bad Gateway).",
    recommendation:
      "Periksa apakah layanan backend (PHP-FPM, Apache, Node.js) pada server target sedang mati atau crash.",
    severity: "critical",
  },
  503: {
    code: "HTTP_503",
    category: "http_error",
    title: "Layanan Website Tidak Tersedia (HTTP 503 Service Unavailable)",
    message:
      "Server website tidak dapat melayani permintaan sementara (HTTP 503 Service Unavailable). Kemungkinan kelebihan beban, mode pemeliharaan (maintenance), atau tantangan proteksi DDoS.",
    recommendation:
      "Periksa apakah website sedang dalam perbaikan atau mengalami lonjakan beban/serangan.",
    severity: "critical",
  },
  504: {
    code: "HTTP_504",
    category: "timeout",
    title: "Gateway Timeout dari Server (HTTP 504 Gateway Timeout)",
    message:
      "Server gateway tidak menerima respons tepat waktu dari server aplikasi utama di belakangnya (HTTP 504 Gateway Timeout).",
    recommendation:
      "Periksa kinerja database, proses yang macet, atau kapasitas CPU/RAM server target.",
    severity: "critical",
  },
  520: {
    code: "HTTP_520",
    category: "http_error",
    title: "Respons Server Asal Tidak Dikenali Cloudflare (HTTP 520)",
    message:
      "Cloudflare menerima respons kosong atau tidak valid dari server asal (HTTP 520).",
    recommendation: "Periksa error log server asal di balik Cloudflare.",
    severity: "critical",
  },
  521: {
    code: "HTTP_521",
    category: "network_error",
    title: "Server Web Asal Mati / Menolak Koneksi (HTTP 521)",
    message:
      "Cloudflare aktif, tetapi server web asal menolak koneksi atau sedang mati (HTTP 521 Web Server Is Down).",
    recommendation:
      "Pastikan web server pada server asal berjalan dan tidak memblokir IP Cloudflare.",
    severity: "critical",
  },
  522: {
    code: "HTTP_522",
    category: "timeout",
    title: "Koneksi Cloudflare ke Server Asal Timeout (HTTP 522)",
    message:
      "Koneksi antara Cloudflare dan server web asal mengalami timeout (HTTP 522).",
    recommendation:
      "Periksa ketersediaan server asal dan aturan firewall terhadap IP Cloudflare.",
    severity: "critical",
  },
  523: {
    code: "HTTP_523",
    category: "network_error",
    title: "Server Asal Tidak Dapat Dijangkau Cloudflare (HTTP 523)",
    message:
      "Cloudflare tidak dapat menemukan rute jaringan menuju server asal target (HTTP 523).",
    recommendation: "Periksa konfigurasi DNS record pada Cloudflare.",
    severity: "critical",
  },
  524: {
    code: "HTTP_524",
    category: "timeout",
    title: "Server Asal Terlalu Lambat Merespons Cloudflare (HTTP 524)",
    message:
      "Server asal gagal mengirimkan respons HTTP sebelum batas waktu Cloudflare berakhir (HTTP 524).",
    recommendation:
      "Optimalkan proses backend atau kueri database pada server asal.",
    severity: "critical",
  },
  525: {
    code: "HTTP_525",
    category: "ssl_error",
    title: "Handshake SSL Cloudflare ke Server Asal Gagal (HTTP 525)",
    message:
      "Negosiasi SSL/TLS antara Cloudflare dan server asal gagal (HTTP 525).",
    recommendation: "Periksa konfigurasi sertifikat SSL pada server asal.",
    severity: "high",
  },
  526: {
    code: "HTTP_526",
    category: "ssl_error",
    title: "Sertifikat SSL Server Asal Tidak Valid (HTTP 526)",
    message:
      "Sertifikat SSL server asal kedaluwarsa, self-signed, atau tidak valid di Cloudflare (HTTP 526).",
    recommendation: "Perbarui sertifikat SSL server asal dengan CA tepercaya.",
    severity: "high",
  },
};

const CODE_FALLBACKS = {
  REQUEST_TIMEOUT: {
    category: "timeout",
    title: "Waktu Permintaan Habis (Timeout)",
    message:
      "Waktu permintaan habis (timeout). Server target tidak memberikan respons dalam batas waktu karena server lambat, mati, atau jaringan terputus.",
    recommendation:
      "Periksa kondisi layanan dan beban server target serta coba akses secara manual.",
    severity: "high",
  },
  SERVICE_TIMEOUT: {
    category: "timeout",
    title: "Batas Waktu Layanan Crawler / Pemindaian Habis",
    message:
      "Proses crawling melebihi batas waktu layanan sehingga permintaan ke website target dihentikan (Service Timeout).",
    recommendation:
      "Kurangi jumlah halaman maksimal atau periksa kecepatan respons website target.",
    severity: "high",
  },
  CONNECTION_REFUSED: {
    category: "network_error",
    title: "Koneksi Ditolak Server (Connection Refused)",
    message:
      "Koneksi ke server target ditolak. Layanan web pada host/port tujuan sedang mati atau diblokir firewall.",
    recommendation:
      "Pastikan web server (Nginx/Apache) berjalan dan port 80/443 terbuka.",
    severity: "critical",
  },
  CONNECTION_RESET: {
    category: "network_error",
    title: "Koneksi Terputus Tiba-Tiba oleh Server",
    message:
      "Koneksi diputus secara mendadak oleh server target sebelum respons halaman selesai diterima.",
    recommendation: "Periksa kestabilan server dan firewall target.",
    severity: "high",
  },
  HOST_UNREACHABLE: {
    category: "network_error",
    title: "Domain / Host Tidak Dapat Dijangkau",
    message:
      "Nama domain tidak ditemukan pada DNS atau server tujuan tidak dapat dijangkau melalui jaringan.",
    recommendation:
      "Periksa ejaan URL, record DNS (A/CNAME), dan status aktif hosting/server.",
    severity: "critical",
  },
  EMPTY_HTML: {
    category: "html_error",
    title: "Struktur Halaman HTML Kosong",
    message:
      "Halaman berhasil dihubungi, tetapi isi dokumen HTML kosong atau tidak memuat konten teks maupun tautan yang dapat dibaca.",
    recommendation:
      "Periksa apakah terjadi blank white screen (PHP error senyap) atau kegagalan render SPA JavaScript.",
    severity: "high",
  },
  MALFORMED_HTML: {
    category: "html_error",
    title: "Struktur HTML Rusak / Tidak Valid",
    message:
      "Dokumen HTML yang diterima memiliki struktur rusak, terpotong, mengandung karakter biner, atau tag penting tidak tertutup.",
    recommendation:
      "Periksa output HTML mentah halaman, encoding UTF-8, serta error pada template website.",
    severity: "high",
  },
  HTML_PARSE_FAILED: {
    category: "html_error",
    title: "Struktur HTML Gagal Diurai",
    message: "Dokumen HTML tidak dapat diurai karena struktur markup rusak.",
    recommendation: "Periksa validitas markup HTML situs target.",
    severity: "high",
  },
  UNSUPPORTED_CONTENT_TYPE: {
    category: "content_error",
    title: "Tipe Konten Bukan Halaman HTML",
    message:
      "URL tidak mengembalikan dokumen HTML (melainkan tipe berkas lain seperti JSON, PDF, atau biner).",
    recommendation: "Pastikan URL mengarah ke halaman web HTML.",
    severity: "medium",
  },
  RESPONSE_TOO_LARGE: {
    category: "content_error",
    title: "Ukuran Halaman Melebihi Batas Maksimum",
    message:
      "Ukuran respons halaman melebihi batas maksimal crawler sehingga unduhan dihentikan.",
    recommendation: "Periksa apakah URL mengarah ke berkas berukuran sangat besar.",
    severity: "medium",
  },
  REDIRECT_HOST_NOT_ALLOWED: {
    category: "redirect_error",
    title: "Pengalihan ke Domain Eksternal Diblokir",
    message:
      "Website mengalihkan (redirect) ke domain di luar daftar izin pemantauan.",
    recommendation:
      "Verifikasi secara manual apakah redirect eksternal tersebut sah atau indikasi penyusupan.",
    severity: "high",
  },
  REDIRECT_LIMIT: {
    category: "redirect_error",
    title: "Pengalihan Berulang / Terlalu Banyak (Redirect Loop)",
    message:
      "Terjadi pengalihan berulang tanpa henti (redirect loop) atau rantai redirect terlalu panjang.",
    recommendation: "Periksa aturan redirect/rewrite pada server web target.",
    severity: "high",
  },
  REDIRECT_WITHOUT_LOCATION: {
    category: "redirect_error",
    title: "Respons Redirect Tanpa Header Location",
    message:
      "Server mengembalikan kode status pengalihan (3xx) tetapi tidak menyertakan header Location tujuan.",
    recommendation: "Periksa konfigurasi redirect pada web server target.",
    severity: "high",
  },
  ROBOTS_DISALLOWED: {
    category: "robots_blocked",
    title: "Akses Dilarang oleh Aturan robots.txt",
    message:
      "Akses ke URL dilarang oleh kebijakan Disallow pada file robots.txt situs target.",
    recommendation:
      "Tinjau aturan robots.txt situs target apabila URL ini perlu dipantau.",
    severity: "medium",
  },
  ROBOTS_UNAVAILABLE: {
    category: "robots_blocked",
    title: "Pemeriksaan robots.txt Gagal / Host Tidak Terjangkau",
    message:
      "Crawler gagal menghubungi server atau memeriksa /robots.txt sebelum memulai perayapan.",
    recommendation:
      "Pastikan situs target aktif, dapat dijangkau jaringan, dan merespons permintaan HTTP.",
    severity: "high",
  },
  SOFT_404: {
    category: "soft_error",
    title: "Halaman Tidak Ditemukan (Soft 404 pada HTTP 200)",
    message:
      "Server mengembalikan status HTTP 200 OK, tetapi isi halaman menyatakan halaman tidak ditemukan (404 Not Found).",
    recommendation:
      "Periksa URL tujuan dan pastikan halaman masih tersedia di CMS.",
    severity: "high",
  },
  DATABASE_ERROR: {
    category: "soft_error",
    title: "Kegagalan Koneksi Database Website",
    message:
      "Website menampilkan pesan error koneksi/kueri database sehingga portal tidak dapat beroperasi normal.",
    recommendation:
      "Periksa layanan database dan konfigurasi koneksi pada server target.",
    severity: "critical",
  },
  SERVER_FATAL_ERROR: {
    category: "soft_error",
    title: "Kesalahan Fatal Aplikasi Backend / Server",
    message:
      "Halaman menampilkan pesan error fatal backend/PHP atau halaman eror server meskipun status HTTP 200.",
    recommendation:
      "Periksa error log aplikasi web dan konfigurasi server target.",
    severity: "critical",
  },
  SITE_MAINTENANCE: {
    category: "soft_error",
    title: "Website Dalam Mode Pemeliharaan (Maintenance)",
    message:
      "Website sedang dalam masa pemeliharaan atau perbaikan sehingga konten utama tidak tersedia.",
    recommendation: "Pindai ulang setelah pemeliharaan selesai.",
    severity: "medium",
  },
  ACCOUNT_SUSPENDED: {
    category: "soft_error",
    title: "Layanan Hosting Ditangguhkan / Domain Kedaluwarsa",
    message:
      "Website menampilkan status akun hosting ditangguhkan (suspended) atau masa berlaku domain habis.",
    recommendation:
      "Koordinasikan segera dengan pengelola hosting/domain instansi.",
    severity: "critical",
  },
  DEFAULT_SERVER_PAGE: {
    category: "soft_error",
    title: "Halaman Default Web Server",
    message:
      "Website hanya menampilkan halaman bawaan instalasi web server (Apache/Nginx/IIS).",
    recommendation: "Periksa konfigurasi virtual host dan direktori portal.",
    severity: "high",
  },
  DIRECTORY_LISTING: {
    category: "soft_error",
    title: "Direktori Server Terbuka (Index of /)",
    message:
      "Halaman menampilkan daftar file direktori mentah server karena tidak ada file indeks.",
    recommendation:
      "Nonaktifkan directory listing dan pasang halaman indeks yang semestinya.",
    severity: "high",
  },
  INVALID_HTTP_RESPONSE: {
    category: "network_error",
    title: "Respons Protokol HTTP / Kompresi Rusak",
    message:
      "Server target mengirimkan respons HTTP atau data kompresi yang rusak.",
    recommendation: "Periksa konfigurasi header HTTP dan kompresi server target.",
    severity: "high",
  },
  HOST_NOT_ALLOWED: {
    category: "security_policy",
    title: "Host URL Di Luar Daftar Izin",
    message: "Host URL tidak termasuk dalam daftar domain yang diizinkan.",
    recommendation: "Periksa konfigurasi allowedHosts.",
    severity: "medium",
  },
  SSRF_BLOCKED: {
    category: "security_policy",
    title: "Akses Diblokir Perlindungan SSRF",
    message:
      "Host URL mengarah ke alamat IP jaringan lokal/privat yang diblokir demi keamanan.",
    recommendation: "Gunakan alamat domain publik yang valid.",
    severity: "high",
  },
  SERVICE_UNAVAILABLE: {
    category: "network_error",
    title: "Layanan Pemindaian / Target Tidak Tersedia",
    message:
      "Layanan pemindaian atau server target gagal dihubungi atau mengembalikan error.",
    recommendation:
      "Periksa status layanan backend crawler dan ketersediaan situs target.",
    severity: "critical",
  },
  SAVED_PAGE_NOT_FOUND: {
    category: "content_error",
    title: "Halaman Save Page Lokal Belum Tersedia",
    message:
      "Berkas Save Page (.html) lokal untuk situs ini belum disimpan pada folder mirror-html.",
    recommendation:
      "Simpan halaman situs melalui browser (Ctrl+S -> Webpage, Complete) ke folder mirror-html OPD terkait.",
    severity: "medium",
  },
};

function classifyCrawlIssue({ error = null, httpStatus = null, url = "" } = {}) {
  const errObj =
    error && typeof error === "object"
      ? error
      : typeof error === "string"
        ? { message: error }
        : {};

  const status =
    typeof httpStatus === "number"
      ? httpStatus
      : typeof errObj.httpStatus === "number"
        ? errObj.httpStatus
        : typeof errObj.status === "number"
          ? errObj.status
          : null;

  let code = errObj.code || "";
  if (!code && status !== null && status >= 400) {
    code = status === 403 || status === 401
      ? "ACCESS_DENIED"
      : status === 429
        ? "RATE_LIMITED"
        : `HTTP_${status}`;
  }
  if (!code && errObj.reason) {
    code = errObj.reason;
  }
  if (!code) {
    code = "REQUEST_FAILED";
  }

  const httpInfo = status !== null ? HTTP_STATUS_MAP[status] : null;
  const codeInfo = CODE_FALLBACKS[code] || null;
  const isSslCode =
    code.startsWith("CERT_") ||
    code.includes("SELF_SIGNED") ||
    code.includes("TLS") ||
    code.includes("SSL");

  const defaultHttpTitle =
    status !== null && status >= 400
      ? `Kesalahan Server / HTTP ${status}`
      : "Website Gagal Diakses";
  const defaultHttpMsg =
    status !== null && status >= 400
      ? `Server mengembalikan kode status HTTP ${status} saat mengakses ${url || "URL target"}.`
      : "Proses crawling gagal mengakses atau memproses halaman website target.";

  const title =
    errObj.title ||
    (code === "ROBOTS_UNAVAILABLE" && status && httpInfo
      ? `Gagal Memeriksa robots.txt (${httpInfo.title})`
      : null) ||
    httpInfo?.title ||
    codeInfo?.title ||
    (isSslCode ? "Kendala Sertifikat Keamanan SSL/TLS" : defaultHttpTitle);

  const message =
    errObj.message ||
    httpInfo?.message ||
    codeInfo?.message ||
    defaultHttpMsg;

  const recommendation =
    errObj.recommendation ||
    httpInfo?.recommendation ||
    codeInfo?.recommendation ||
    "Periksa ketersediaan URL, status web server, serta log aplikasi pada situs target.";

  const category =
    errObj.category ||
    httpInfo?.category ||
    codeInfo?.category ||
    (isSslCode ? "ssl_error" : status >= 400 ? "http_error" : "network_error");

  const severity =
    errObj.severity ||
    httpInfo?.severity ||
    codeInfo?.severity ||
    (status >= 500 ? "critical" : "high");

  return {
    code,
    httpStatus: status,
    category,
    title,
    message,
    recommendation,
    severity,
    ...(errObj.blockedBy ? { blockedBy: errObj.blockedBy } : {}),
    ...(errObj.redirectTarget ? { redirectTarget: errObj.redirectTarget } : {}),
    ...(errObj.retryAfter ? { retryAfter: errObj.retryAfter } : {}),
    ...(errObj.subCode ? { subCode: errObj.subCode } : {}),
    ...(errObj.sslWarning ? { sslWarning: errObj.sslWarning } : {}),
  };
}

module.exports = {
  HTTP_STATUS_MAP,
  CODE_FALLBACKS,
  classifyCrawlIssue,
};
