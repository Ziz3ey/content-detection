/**
 * scanHelpers.js
 * Fungsi bantu murni untuk normalisasi, agregasi indikasi, deteksi eror crawling,
 * status perayapan, dan pemetaan detektor pada hasil pemindaian serta riwayat.
 */

export const NOTIFICATION_STORAGE_KEY = "content-detection:notifications:v1";
export const SYNCED_HISTORY_NOTIF_KEY = "content-detection:synced-history-notifs:v1";

export const CATEGORY_LABELS = {
  gambling: "Judi online",
  fraud: "Penipuan",
  pornography: "Pornografi",
};

const HTTP_ERROR_CATALOG = {
  400: {
    code: "HTTP_400",
    category: "http_error",
    title: "Permintaan Tidak Valid (HTTP 400)",
    message:
      "Server target menolak permintaan karena format URL atau parameter permintaan tidak valid (HTTP 400 Bad Request).",
    recommendation: "Periksa format URL target dan pastikan tidak ada karakter rusak.",
    severity: "medium",
  },
  401: {
    code: "ACCESS_DENIED",
    category: "http_error",
    title: "Memerlukan Autentikasi (HTTP 401)",
    message:
      "Halaman dilindungi autentikasi/login sehingga crawler tidak diizinkan membaca konten tanpa kredensial (HTTP 401 Unauthorized).",
    recommendation: "Pastikan apakah halaman memang bersifat privat atau perlu dibuka publik.",
    severity: "high",
  },
  403: {
    code: "ACCESS_DENIED",
    category: "waf_blocked",
    title: "Akses Ditolak / Diblokir Server (HTTP 403)",
    message:
      "Akses ke URL ditolak atau diblokir oleh server target, firewall aplikasi web (WAF), atau aturan izin server (HTTP 403 Forbidden).",
    recommendation:
      "Minta administrator server/OPD memeriksa log firewall/WAF dan menambahkan whitelist IP atau User-Agent crawler.",
    severity: "high",
  },
  404: {
    code: "HTTP_404",
    category: "http_error",
    title: "Halaman Tidak Ditemukan (HTTP 404)",
    message:
      "Halaman tidak ditemukan pada server target (HTTP 404 Not Found). Kemungkinan halaman telah dihapus, dipindahkan tanpa pengalihan, atau alamat URL yang dimasukkan salah.",
    recommendation:
      "Periksa penulisan URL, cek apakah halaman dihapus dari CMS, atau perbaiki tautan rusak pada situs.",
    severity: "high",
  },
  405: {
    code: "HTTP_405",
    category: "http_error",
    title: "Metode Permintaan Ditolak (HTTP 405)",
    message:
      "Server target menolak metode permintaan HTTP GET pada URL ini (HTTP 405 Method Not Allowed).",
    recommendation: "Pastikan URL mengarah ke halaman web publik yang valid.",
    severity: "medium",
  },
  406: {
    code: "HTTP_406",
    category: "waf_blocked",
    title: "Permintaan Ditolak WAF/ModSecurity (HTTP 406)",
    message:
      "Server target (sering kali ModSecurity/WAF) menolak header atau karakteristik permintaan HTTP dari crawler (HTTP 406 Not Acceptable).",
    recommendation: "Periksa aturan ModSecurity atau firewall hosting pada server target.",
    severity: "high",
  },
  408: {
    code: "HTTP_408",
    category: "timeout",
    title: "Waktu Permintaan Habis di Server (HTTP 408)",
    message:
      "Server menutup koneksi karena permintaan melebihi batas waktu tunggu sisi server (HTTP 408 Request Timeout).",
    recommendation: "Periksa kestabilan jaringan dan beban koneksi pada server target.",
    severity: "high",
  },
  410: {
    code: "HTTP_410",
    category: "http_error",
    title: "Halaman Dihapus Permanen (HTTP 410)",
    message:
      "Sumber daya pada URL ini telah dihapus secara permanen dari server target (HTTP 410 Gone).",
    recommendation: "Hapus atau perbarui URL ini dari daftar pemantauan atau menu tautan.",
    severity: "high",
  },
  429: {
    code: "RATE_LIMITED",
    category: "waf_blocked",
    title: "Batas Laju Permintaan Terlampaui (HTTP 429)",
    message:
      "Server target membatasi jumlah permintaan crawler karena trafik dinilai terlalu cepat (HTTP 429 Too Many Requests).",
    recommendation: "Tingkatkan jeda antar permintaan atau kurangi frekuensi pemindaian.",
    severity: "high",
  },
  451: {
    code: "HTTP_451",
    category: "http_error",
    title: "Konten Diblokir Karena Kebijakan/Hukum (HTTP 451)",
    message:
      "Konten halaman diblokir atau tidak tersedia karena pembatasan hukum/kebijakan jaringan (HTTP 451).",
    recommendation: "Konfirmasikan status domain kepada pengelola jaringan/instansi.",
    severity: "high",
  },
  500: {
    code: "HTTP_500",
    category: "http_error",
    title: "Kesalahan Internal Server (HTTP 500)",
    message:
      "Terjadi kesalahan internal pada server target (HTTP 500 Internal Server Error). Kemungkinan kegagalan skrip aplikasi web (PHP/backend), kesalahan .htaccess/Nginx, atau error fatal database.",
    recommendation:
      "Hubungi pengelola website/OPD untuk memeriksa error log aplikasi web dan log server segera.",
    severity: "critical",
  },
  502: {
    code: "HTTP_502",
    category: "http_error",
    title: "Kesalahan Gateway Server (HTTP 502)",
    message:
      "Server proxy/gateway menerima respons tidak valid atau terputus dari server aplikasi di belakangnya (HTTP 502 Bad Gateway).",
    recommendation:
      "Periksa apakah layanan backend (PHP-FPM, Apache, Node.js) pada server target sedang mati atau crash.",
    severity: "critical",
  },
  503: {
    code: "HTTP_503",
    category: "http_error",
    title: "Layanan Website Tidak Tersedia (HTTP 503)",
    message:
      "Layanan website sedang tidak tersedia sementara (HTTP 503 Service Unavailable). Kemungkinan kelebihan beban, mode pemeliharaan, atau halaman proteksi DDoS.",
    recommendation:
      "Periksa apakah website sedang dalam perbaikan atau mengalami lonjakan beban/serangan.",
    severity: "critical",
  },
  504: {
    code: "HTTP_504",
    category: "timeout",
    title: "Gateway Timeout dari Server (HTTP 504)",
    message:
      "Server gateway tidak menerima respons tepat waktu dari server aplikasi utama (HTTP 504 Gateway Timeout).",
    recommendation:
      "Periksa kinerja database, skrip yang macet, atau kapasitas sumber daya server target.",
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
    title: "Server Asal Mati / Menolak Cloudflare (HTTP 521)",
    message:
      "Cloudflare aktif, tetapi server web asal menolak koneksi atau sedang mati (HTTP 521 Web Server Is Down).",
    recommendation: "Pastikan web server asal berjalan dan tidak memblokir IP Cloudflare.",
    severity: "critical",
  },
  522: {
    code: "HTTP_522",
    category: "timeout",
    title: "Koneksi Cloudflare ke Server Asal Timeout (HTTP 522)",
    message:
      "Cloudflare gagal terhubung ke server asal karena batas waktu habis (HTTP 522 Connection Timed Out).",
    recommendation: "Periksa ketersediaan server asal dan firewall terhadap IP Cloudflare.",
    severity: "critical",
  },
  523: {
    code: "HTTP_523",
    category: "network_error",
    title: "Server Asal Tidak Dapat Dijangkau Cloudflare (HTTP 523)",
    message:
      "Cloudflare tidak dapat menemukan rute jaringan menuju server asal target (HTTP 523).",
    recommendation: "Periksa pengaturan DNS record pada Cloudflare.",
    severity: "critical",
  },
  524: {
    code: "HTTP_524",
    category: "timeout",
    title: "Server Asal Terlalu Lambat Merespons Cloudflare (HTTP 524)",
    message:
      "Server asal tidak mengirimkan respons HTTP sebelum batas waktu Cloudflare berakhir (HTTP 524).",
    recommendation: "Optimalkan proses backend atau kueri database pada server asal.",
    severity: "critical",
  },
  525: {
    code: "HTTP_525",
    category: "ssl_error",
    title: "Handshake SSL Cloudflare ke Server Asal Gagal (HTTP 525)",
    message: "Negosiasi SSL/TLS antara Cloudflare dan server asal gagal (HTTP 525).",
    recommendation: "Periksa konfigurasi sertifikat SSL pada server asal.",
    severity: "high",
  },
  526: {
    code: "HTTP_526",
    category: "ssl_error",
    title: "Sertifikat SSL Server Asal Tidak Valid (HTTP 526)",
    message:
      "Sertifikat SSL server asal kedaluwarsa, self-signed, atau tidak cocok di Cloudflare (HTTP 526).",
    recommendation: "Perbarui sertifikat SSL server asal dengan CA tepercaya.",
    severity: "high",
  },
};

const CODE_ERROR_CATALOG = {
  ROBOTS_UNAVAILABLE: {
    category: "robots_blocked",
    title: "Pemeriksaan robots.txt Gagal / Host Tidak Terjangkau",
    message:
      "Pemeriksaan robots.txt gagal karena host target tidak dapat dijangkau atau mengembalikan kesalahan server.",
    recommendation:
      "Pastikan situs target aktif, DNS terhubung, dan /robots.txt dapat diakses.",
    severity: "high",
  },
  ROBOTS_DISALLOWED: {
    category: "robots_blocked",
    title: "Akses Dilarang oleh Aturan robots.txt",
    message: "Akses ke URL ini dilarang oleh aturan robots.txt situs target.",
    recommendation:
      "Tinjau kebijakan file robots.txt situs target apabila URL ini perlu dipantau.",
    severity: "medium",
  },
  CONNECTION_REFUSED: {
    category: "network_error",
    title: "Koneksi Ditolak Server (Connection Refused)",
    message:
      "Koneksi ke host ditolak (connection refused). Layanan web pada server target sedang tidak aktif atau port tertutup firewall.",
    recommendation: "Pastikan layanan web server aktif dan port HTTP/HTTPS terbuka.",
    severity: "critical",
  },
  CONNECTION_RESET: {
    category: "network_error",
    title: "Koneksi Diputus Tiba-Tiba oleh Server",
    message:
      "Server target memutus koneksi secara mendadak sebelum respons halaman selesai dikirim (connection reset).",
    recommendation: "Periksa kestabilan server, firewall, dan error log server target.",
    severity: "high",
  },
  HOST_UNREACHABLE: {
    category: "network_error",
    title: "Domain / Host Tidak Dapat Dijangkau",
    message:
      "Host target tidak dapat dijangkau atau nama domain tidak ditemukan pada DNS.",
    recommendation:
      "Periksa ejaan URL, record DNS (A/CNAME), dan status aktif hosting/server.",
    severity: "critical",
  },
  REQUEST_TIMEOUT: {
    category: "timeout",
    title: "Waktu Permintaan Habis (Timeout)",
    message:
      "Waktu permintaan habis (timeout). Server target tidak merespons dalam batas waktu.",
    recommendation:
      "Periksa ketersediaan serta beban server target dan coba akses URL secara manual.",
    severity: "high",
  },
  SERVICE_TIMEOUT: {
    category: "timeout",
    title: "Batas Waktu Layanan Pemindaian Habis",
    message:
      "Proses crawling melebihi batas waktu layanan karena situs target terlalu lambat atau tidak merespons.",
    recommendation: "Periksa kinerja website target atau kurangi batas halaman.",
    severity: "high",
  },
  EMPTY_HTML: {
    category: "html_error",
    title: "Struktur Halaman HTML Kosong",
    message:
      "Dokumen HTML berhasil diambil, tetapi isinya kosong atau tidak memuat konten teks, judul, maupun tautan yang dapat dianalisis.",
    recommendation:
      "Periksa apakah website mengalami blank white screen atau error PHP senyap tanpa output.",
    severity: "high",
  },
  MALFORMED_HTML: {
    category: "html_error",
    title: "Struktur HTML Rusak / Tidak Valid",
    message:
      "Struktur dokumen HTML rusak, terpotong, mengandung data biner, atau memiliki tag penting yang tidak tertutup.",
    recommendation:
      "Periksa output HTML mentah halaman, encoding UTF-8, serta template web target.",
    severity: "high",
  },
  HTML_PARSE_FAILED: {
    category: "html_error",
    title: "Struktur HTML Tidak Valid / Gagal Diurai",
    message: "Struktur dokumen HTML tidak valid atau tidak dapat diproses.",
    recommendation: "Periksa validitas markup HTML dari URL target.",
    severity: "high",
  },
  ACCESS_DENIED: {
    category: "waf_blocked",
    title: "Akses Ditolak Server / Firewall (HTTP 401/403)",
    message: "Akses ke halaman ditolak atau diblokir oleh server target (HTTP 401/403).",
    recommendation:
      "Periksa log firewall/WAF server target dan ajukan whitelist bila perlu.",
    severity: "high",
  },
  RATE_LIMITED: {
    category: "waf_blocked",
    title: "Batas Laju Permintaan Terlampaui (HTTP 429)",
    message:
      "Permintaan dibatasi oleh server target karena terlalu banyak akses dalam waktu singkat (HTTP 429).",
    recommendation: "Tingkatkan jeda antar permintaan crawler.",
    severity: "high",
  },
  HOST_NOT_ALLOWED: {
    category: "security_policy",
    title: "Host URL Di Luar Daftar Izin",
    message:
      "Host URL berada di luar daftar domain yang diizinkan untuk pemantauan.",
    recommendation: "Pastikan domain target termasuk dalam allowedHosts.",
    severity: "medium",
  },
  SSRF_BLOCKED: {
    category: "security_policy",
    title: "Akses Diblokir Perlindungan SSRF",
    message:
      "Akses ke host diblokir oleh perlindungan SSRF (mengarah ke alamat IP privat/terbatas).",
    recommendation: "Gunakan alamat domain publik yang valid.",
    severity: "high",
  },
  UNSUPPORTED_CONTENT_TYPE: {
    category: "content_error",
    title: "Tipe Konten Bukan Halaman HTML",
    message: "Tipe konten tidak didukung (hanya mendukung format dokumen HTML).",
    recommendation: "Pastikan URL mengarah ke halaman HTML, bukan file PDF/JSON/biner.",
    severity: "medium",
  },
  RESPONSE_TOO_LARGE: {
    category: "content_error",
    title: "Ukuran Respons Melebihi Batas Maksimum",
    message: "Ukuran respons halaman melebihi batas maksimum crawler (2 MB).",
    recommendation: "Periksa ukuran halaman target.",
    severity: "medium",
  },
  SAVED_PAGE_NOT_FOUND: {
    category: "content_error",
    title: "Halaman Save Page Lokal Belum Tersedia",
    message:
      "Berkas Save Page (.html) lokal untuk situs ini belum disimpan pada folder mirror-html.",
    recommendation:
      "Buka situs di browser lalu simpan halaman (Ctrl+S -> Webpage, Complete) ke folder mirror-html OPD terkait.",
    severity: "medium",
  },
  REDIRECT_HOST_NOT_ALLOWED: {
    category: "redirect_error",
    title: "Pengalihan ke Domain Eksternal Diblokir",
    message: "Website mengalihkan (redirect) ke domain di luar daftar izin.",
    recommendation: "Periksa secara manual tujuan pengalihan eksternal tersebut.",
    severity: "high",
  },
  REDIRECT_LIMIT: {
    category: "redirect_error",
    title: "Pengalihan Berulang / Terlalu Banyak (Redirect Loop)",
    message: "Terdeteksi redirect loop atau jumlah pengalihan melebihi batas maksimal.",
    recommendation: "Periksa aturan redirect pada konfigurasi server/CMS situs.",
    severity: "high",
  },
  REDIRECT_WITHOUT_LOCATION: {
    category: "redirect_error",
    title: "Respons Redirect Tanpa Header Location",
    message: "Server mengembalikan status redirect tanpa header Location tujuan.",
    recommendation: "Periksa konfigurasi redirect web server.",
    severity: "high",
  },
  SOFT_404: {
    category: "soft_error",
    title: "Halaman Tidak Ditemukan (Soft 404)",
    message:
      "Server mengembalikan HTTP 200 OK, tetapi isi halaman menyatakan halaman tidak ditemukan (404).",
    recommendation: "Periksa URL tujuan dan pastikan halaman masih tersedia di CMS.",
    severity: "high",
  },
  DATABASE_ERROR: {
    category: "soft_error",
    title: "Kegagalan Koneksi Database Website",
    message:
      "Website menampilkan pesan kegagalan koneksi/kueri database sehingga konten portal gagal dimuat.",
    recommendation: "Periksa layanan database dan konfigurasi koneksi pada server target.",
    severity: "critical",
  },
  SERVER_FATAL_ERROR: {
    category: "soft_error",
    title: "Kesalahan Fatal Aplikasi Backend / Server",
    message:
      "Website menampilkan pesan error fatal aplikasi/PHP atau halaman eror server meskipun HTTP 200.",
    recommendation: "Periksa error log aplikasi web dan konfigurasi server target.",
    severity: "critical",
  },
  SITE_MAINTENANCE: {
    category: "soft_error",
    title: "Website Dalam Mode Pemeliharaan (Maintenance)",
    message:
      "Website sedang dalam masa pemeliharaan atau perbaikan sehingga konten belum tersedia.",
    recommendation: "Pindai ulang setelah masa pemeliharaan situs selesai.",
    severity: "medium",
  },
  ACCOUNT_SUSPENDED: {
    category: "soft_error",
    title: "Layanan Hosting Ditangguhkan / Domain Kedaluwarsa",
    message:
      "Website menampilkan status akun hosting ditangguhkan (suspended) atau domain kedaluwarsa.",
    recommendation: "Koordinasikan segera dengan pengelola hosting/domain instansi.",
    severity: "critical",
  },
  DEFAULT_SERVER_PAGE: {
    category: "soft_error",
    title: "Halaman Default Web Server",
    message:
      "Website hanya menampilkan halaman bawaan web server (Nginx/Apache/IIS) dan bukan portal resmi.",
    recommendation: "Periksa konfigurasi virtual host dan direktori root portal.",
    severity: "high",
  },
  DIRECTORY_LISTING: {
    category: "soft_error",
    title: "Direktori Server Terbuka (Index of /)",
    message:
      "Halaman menampilkan daftar indeks direktori server terbuka karena tidak ada file index.",
    recommendation: "Nonaktifkan directory listing dan pasang halaman indeks yang benar.",
    severity: "high",
  },
  INVALID_HTTP_RESPONSE: {
    category: "network_error",
    title: "Respons Protokol HTTP / Kompresi Rusak",
    message:
      "Server target mengirimkan respons HTTP atau data terkompresi yang rusak.",
    recommendation: "Periksa konfigurasi header HTTP dan modul kompresi server target.",
    severity: "high",
  },
  CERT_HAS_EXPIRED: {
    category: "ssl_error",
    title: "Sertifikat SSL Kedaluwarsa",
    message:
      "Sertifikat SSL situs web telah habis masa berlakunya ('Your connection is not private').",
    recommendation: "Perbarui sertifikat SSL pada server target.",
    severity: "high",
  },
  DEPTH_ZERO_SELF_SIGNED_CERT: {
    category: "ssl_error",
    title: "Sertifikat SSL Self-Signed",
    message: "Sertifikat SSL ditandatangani sendiri (self-signed) dan tidak tepercaya.",
    recommendation: "Gunakan sertifikat SSL dari CA tepercaya (mis. Let's Encrypt).",
    severity: "high",
  },
  SELF_SIGNED_CERT_IN_CHAIN: {
    category: "ssl_error",
    title: "Sertifikat SSL Self-Signed",
    message: "Sertifikat SSL ditandatangani sendiri (self-signed) dan tidak tepercaya.",
    recommendation: "Gunakan sertifikat SSL dari CA tepercaya.",
    severity: "high",
  },
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: {
    category: "ssl_error",
    title: "Otoritas Sertifikat SSL Tidak Dikenal",
    message: "Otoritas penerbit sertifikat SSL tidak dikenal atau tidak tepercaya.",
    recommendation: "Pasang rantai sertifikat intermediate CA secara lengkap.",
    severity: "high",
  },
  CERT_HOSTNAME_MISMATCH: {
    category: "ssl_error",
    title: "Domain Tidak Sesuai Sertifikat SSL",
    message: "Nama domain sertifikat SSL tidak cocok dengan URL target.",
    recommendation: "Terbitkan sertifikat SSL yang mencakup domain/subdomain target.",
    severity: "medium",
  },
  ERR_TLS_CERT_ALTNAME_INVALID: {
    category: "ssl_error",
    title: "Domain Tidak Sesuai Sertifikat SSL",
    message: "Nama domain sertifikat SSL tidak cocok dengan URL target.",
    recommendation: "Terbitkan sertifikat SSL yang mencakup domain/subdomain target.",
    severity: "medium",
  },
  CERT_COMMON_NAME_INVALID: {
    category: "ssl_error",
    title: "Domain Tidak Sesuai Sertifikat SSL",
    message: "Nama domain sertifikat SSL tidak cocok dengan URL target.",
    recommendation: "Terbitkan sertifikat SSL yang mencakup domain/subdomain target.",
    severity: "medium",
  },
  CERT_NOT_YET_VALID: {
    category: "ssl_error",
    title: "Sertifikat SSL Belum Berlaku",
    message: "Sertifikat SSL belum memasuki masa berlaku.",
    recommendation: "Periksa tanggal sistem dan tanggal validitas sertifikat SSL.",
    severity: "medium",
  },
  CERT_REVOKED: {
    category: "ssl_error",
    title: "Sertifikat SSL Dicabut",
    message: "Sertifikat SSL telah dicabut oleh otoritas penerbit.",
    recommendation: "Segera terbitkan ulang sertifikat SSL baru.",
    severity: "high",
  },
  ERR_SSL_PROTOCOL_ERROR: {
    category: "ssl_error",
    title: "Kesalahan Protokol SSL/TLS",
    message: "Terjadi kesalahan protokol SSL/TLS pada server target.",
    recommendation: "Periksa konfigurasi HTTPS/TLS (TLS 1.2/1.3) pada server target.",
    severity: "high",
  },
};

export function describeCrawlError(error, explicitHttpStatus = null) {
  if (!error && (explicitHttpStatus === null || explicitHttpStatus === undefined)) {
    return {
      code: "REQUEST_FAILED",
      httpStatus: null,
      category: "network_error",
      title: "Website Gagal Diakses",
      message: "Situs web target tidak dapat diakses atau perayapan gagal.",
      recommendation: "Periksa ketersediaan URL dan kondisi web server target.",
      severity: "high",
    };
  }

  if (typeof error === "string") {
    const formatted = formatLegacyErrorString(error);
    return {
      code: "REQUEST_FAILED",
      httpStatus: explicitHttpStatus ?? null,
      category: "network_error",
      title: "Kendala Perayapan Website",
      message: formatted,
      recommendation: "Periksa ketersediaan situs target dan coba pindai ulang.",
      severity: "high",
    };
  }

  const errObj = error && typeof error === "object" ? error : {};
  const httpStatus =
    typeof explicitHttpStatus === "number"
      ? explicitHttpStatus
      : typeof errObj.httpStatus === "number"
        ? errObj.httpStatus
        : typeof errObj.status === "number"
          ? errObj.status
          : null;

  let code = errObj.code || "";
  if (!code && httpStatus !== null && httpStatus >= 400) {
    code =
      httpStatus === 403 || httpStatus === 401
        ? "ACCESS_DENIED"
        : httpStatus === 429
          ? "RATE_LIMITED"
          : `HTTP_${httpStatus}`;
  }
  if (!code) code = "REQUEST_FAILED";

  const httpInfo = httpStatus !== null ? HTTP_ERROR_CATALOG[httpStatus] : null;
  const codeInfo = CODE_ERROR_CATALOG[code] || null;
  const rawMsg = errObj.message || "";

  let resolvedMessage = "";
  if (rawMsg.includes("robots.txt could not be checked; the host was blocked")) {
    resolvedMessage =
      "Pemeriksaan robots.txt gagal: Host target tidak dapat dijangkau (koneksi ditolak saat memeriksa robots.txt).";
  } else if (rawMsg.includes("The requested path is disallowed by robots.txt")) {
    resolvedMessage =
      "Akses ke URL ini dilarang oleh kebijakan robots.txt situs target.";
  } else if (rawMsg.includes("Request timeout")) {
    resolvedMessage =
      "Waktu permintaan habis (timeout). Server target tidak merespons dalam batas waktu.";
  } else if (rawMsg.includes("Request failed")) {
    resolvedMessage = "Gagal melakukan koneksi HTTP ke server target.";
  } else if (rawMsg && !rawMsg.startsWith("Error:") && rawMsg !== "Request failed.") {
    resolvedMessage = rawMsg;
  } else if (codeInfo?.message) {
    resolvedMessage = codeInfo.message;
  } else if (httpInfo?.message) {
    resolvedMessage = httpInfo.message;
  } else if (httpStatus !== null && httpStatus >= 400) {
    resolvedMessage = `Server target mengembalikan kesalahan HTTP ${httpStatus}.`;
  } else {
    resolvedMessage = `Kendala perayapan: ${code || "Gagal mengambil halaman"}.`;
  }

  const title =
    errObj.title ||
    (code === "ROBOTS_UNAVAILABLE" && httpStatus && httpInfo
      ? `Gagal Memeriksa robots.txt (${httpInfo.title})`
      : null) ||
    httpInfo?.title ||
    codeInfo?.title ||
    (httpStatus !== null && httpStatus >= 400
      ? `Kesalahan Server / HTTP ${httpStatus}`
      : "Website Gagal Diakses");

  const recommendation =
    errObj.recommendation ||
    httpInfo?.recommendation ||
    codeInfo?.recommendation ||
    "Periksa status web server, URL target, dan jaringan situs.";

  const category =
    errObj.category ||
    httpInfo?.category ||
    codeInfo?.category ||
    (httpStatus >= 400 ? "http_error" : "network_error");

  const severity =
    errObj.severity ||
    httpInfo?.severity ||
    codeInfo?.severity ||
    (httpStatus >= 500 ? "critical" : "high");

  return {
    code,
    httpStatus,
    category,
    title,
    message: resolvedMessage,
    recommendation,
    severity,
    ...(errObj.blockedBy ? { blockedBy: errObj.blockedBy } : {}),
    ...(errObj.redirectTarget ? { redirectTarget: errObj.redirectTarget } : {}),
    ...(errObj.retryAfter ? { retryAfter: errObj.retryAfter } : {}),
  };
}

function formatLegacyErrorString(error) {
  if (error.includes("robots.txt could not be checked; the host was blocked")) {
    return "Pemeriksaan robots.txt gagal: Host target tidak dapat dijangkau (koneksi ditolak saat memeriksa robots.txt).";
  }
  if (error.includes("The requested path is disallowed by robots.txt")) {
    return "Akses ke URL ini dilarang oleh kebijakan robots.txt situs target.";
  }
  return error;
}

export function formatCrawlErrorMessage(error, httpStatus = null) {
  return describeCrawlError(error, httpStatus).message;
}

export function extractPageIssues(page) {
  if (!page) {
    return {
      isCrawlFailed: false,
      httpStatus: null,
      crawlError: null,
      sslWarning: null,
      crawlWarnings: [],
      detectorFailures: [],
      hasErrors: false,
      hasTechnicalObstacles: false,
      hasAnyProblem: false,
    };
  }

  const httpStatus =
    typeof page.crawl?.status === "number"
      ? page.crawl.status
      : typeof page.httpStatus === "number"
        ? page.httpStatus
        : null;

  const isCrawlFailed =
    page.crawl?.success === false ||
    page.crawlStatus === "failed" ||
    page.status === "failed" ||
    (httpStatus !== null && httpStatus >= 400);

  const rawError =
    page.crawl?.error || page.crawlMetadata?.error || page.error || null;
  const crawlError = isCrawlFailed
    ? describeCrawlError(rawError, httpStatus)
    : null;

  const sslWarning =
    page.sslWarning ||
    page.crawl?.sslWarning ||
    page.crawlMetadata?.sslWarning ||
    null;

  const crawlWarnings = Array.isArray(page.crawlWarnings)
    ? page.crawlWarnings
    : Array.isArray(page.crawlMetadata?.warnings)
      ? page.crawlMetadata.warnings
      : [];

  const detectorFailures = [];
  if (!isCrawlFailed) {
    if (page.textDetectionStatus === "failed" || page.textDetection?.success === false) {
      detectorFailures.push({
        detector: "Deteksi Teks",
        code: page.textDetection?.error?.code || "TEXT_DETECTION_FAILED",
        message:
          page.textDetection?.error?.message ||
          "Detektor teks gagal menganalisis halaman.",
      });
    }
    if (page.linkDetectionStatus === "failed" || page.linkDetection?.success === false) {
      detectorFailures.push({
        detector: "Deteksi Tautan",
        code: page.linkDetection?.error?.code || "LINK_DETECTION_FAILED",
        message:
          page.linkDetection?.error?.message ||
          "Detektor tautan gagal menganalisis halaman.",
      });
    }
    const defaceCode = page.defacementDetection?.error?.code;
    if (
      (page.defacementDetectionStatus === "failed" ||
        page.defacementDetection?.success === false) &&
      defaceCode !== "BASELINE_NOT_PROVIDED" &&
      defaceCode !== "CRAWL_FAILED"
    ) {
      detectorFailures.push({
        detector: "Deteksi Perubahan Halaman",
        code: defaceCode || "DEFACEMENT_DETECTION_FAILED",
        message:
          page.defacementDetection?.error?.message ||
          "Detektor perubahan halaman gagal menganalisis halaman.",
      });
    }
  }

  const hasErrors = Boolean(crawlError);
  const hasTechnicalObstacles =
    Boolean(sslWarning) ||
    crawlWarnings.length > 0 ||
    detectorFailures.length > 0;

  return {
    isCrawlFailed,
    httpStatus,
    crawlError,
    sslWarning,
    crawlWarnings,
    detectorFailures,
    hasErrors,
    hasTechnicalObstacles,
    hasAnyProblem: hasErrors || hasTechnicalObstacles,
  };
}

export function detectorFindings(title, data) {
  if (title === "Deteksi teks" || title === "Teks") {
    return (data?.categories || []).flatMap((category) =>
      (category.matches || []).map((match) => {
        if (typeof match === "string") {
          return {
            category: category.category,
            label: CATEGORY_LABELS[category.category] || category.category,
            detail: match,
            snippet: null,
            start: null,
            end: null,
            location: null,
          };
        }
        return {
          category: category.category,
          label: CATEGORY_LABELS[category.category] || category.category,
          detail: match?.pattern || match?.keyword || "",
          snippet: match?.snippet || match?.context || null,
          start: typeof match?.start === "number" ? match.start : null,
          end: typeof match?.end === "number" ? match.end : null,
          location: match?.location || null,
        };
      }),
    );
  }

  if (title === "Deteksi tautan" || title === "Tautan") {
    if (Array.isArray(data?.links)) {
      return data.links.flatMap((link) =>
        (link.indicators || []).map((indicator) => {
          const ind = typeof indicator === "string"
            ? { type: indicator, description: indicator }
            : indicator || {};
          return {
            label: ind.type || "suspicious_link",
            url: link.url || "",
            anchorText: link.anchorText || link.text || null,
            risk: ind.risk || null,
            detail: ind.description || ind.type || link.url,
            location: link.location || ind.location || null,
          };
        }),
      );
    }
    return (data?.indicators || []).map((indicator) => {
      const ind = typeof indicator === "string"
        ? { type: indicator, description: indicator }
        : indicator || {};
      return {
        label: ind.type || "suspicious_link",
        url: ind.url || "",
        anchorText: ind.anchorText || null,
        risk: ind.risk || null,
        detail: ind.description || ind.type || "",
        location: ind.location || null,
      };
    });
  }

  return (data?.indicators || []).map((indicator) => {
    const ind = typeof indicator === "string"
      ? { type: "defacement_pattern", description: indicator }
      : indicator || {};
    return {
      label: ind.type || "defacement_pattern",
      detail: ind.description || ind.pattern || "",
      baselineValue: ind.baselineValue ?? ind.baselineHash ?? null,
      currentValue: ind.currentValue ?? ind.currentHash ?? null,
      pattern: ind.pattern || null,
      snippet: ind.snippet || null,
      location: ind.location || null,
    };
  });
}

export function safeUrlPath(value) {
  if (!value || typeof value !== "string") return "/";
  try {
    const parsed = new URL(value);
    return `${parsed.pathname || "/"}${parsed.search || ""}`;
  } catch {
    return value;
  }
}

export function formatFindingLocation(finding, pageUrl = "") {
  const loc = finding?.location || null;
  const path = loc?.path || safeUrlPath(loc?.url || pageUrl);
  const section = loc?.section || null;
  const selector = loc?.selector || null;
  const line = Number.isInteger(loc?.line) && loc.line > 0 ? loc.line : null;
  const charRange =
    loc?.charRange ||
    (typeof finding?.start === "number" && typeof finding?.end === "number"
      ? `${finding.start}-${finding.end}`
      : null);

  // Fallback client-side text fragment URL jika hasil scan lama belum punya field textFragmentUrl
  let textFragmentUrl = loc?.textFragmentUrl || null;
  if (!textFragmentUrl && pageUrl && (finding?.detail || finding?.pattern || finding?.snippet)) {
    try {
      const parsed = new URL(pageUrl);
      parsed.hash = "";
      const frag = String(finding?.detail || finding?.pattern || finding?.snippet || "")
        .replace(/^\.\.\.|\.\.\.$/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60);
      if (frag) {
        textFragmentUrl = `${parsed.href}#:~:text=${encodeURIComponent(frag)}`;
      }
    } catch {}
  }

  const viewSourceUrl = loc?.viewSourceUrl || (pageUrl ? `view-source:${pageUrl}` : null);
  const codeBlock = loc?.codeBlock || null;

  const parts = [];
  if (section) parts.push(section);
  if (selector) parts.push(selector);
  if (line !== null) parts.push(`Baris HTML ${line}`);
  if (charRange) parts.push(`Karakter ${charRange}`);
  if (parts.length === 0 && path) parts.push(`Path ${path}`);

  return {
    path,
    section,
    selector,
    line,
    charRange,
    textFragmentUrl,
    viewSourceUrl,
    codeBlock,
    summaryText: parts.join(" · "),
  };
}

export function extractFindingLocations(page) {
  if (!page || typeof page !== "object") return [];
  const pageUrl = page.url || "";
  const items = [];

  if (page.textDetection?.success === true && page.textDetection.data?.detected === true) {
    for (const f of detectorFindings("Teks", page.textDetection.data)) {
      const loc = formatFindingLocation(f, pageUrl);
      items.push({
        detector: "text",
        categoryLabel: f.label,
        keywordOrUrl: f.detail,
        path: loc.path,
        section: loc.section,
        selector: loc.selector,
        line: loc.line,
        charRange: loc.charRange,
        locationText: loc.summaryText,
        snippet: f.snippet || null,
      });
    }
  }

  if (page.linkDetection?.success === true && page.linkDetection.data?.detected === true) {
    for (const f of detectorFindings("Tautan", page.linkDetection.data)) {
      const loc = formatFindingLocation(f, pageUrl);
      items.push({
        detector: "link",
        categoryLabel: "Tautan",
        keywordOrUrl: f.url || f.detail,
        anchorText: f.anchorText || null,
        path: loc.path,
        section: loc.section,
        selector: loc.selector,
        line: loc.line,
        locationText: loc.summaryText,
        snippet: f.anchorText ? `Teks jangkar: "${f.anchorText}"` : f.detail,
      });
    }
  }

  if (page.defacementDetection?.success === true && page.defacementDetection.data?.detected === true) {
    for (const f of detectorFindings("Perubahan halaman", page.defacementDetection.data)) {
      const loc = formatFindingLocation(f, pageUrl);
      items.push({
        detector: "defacement",
        categoryLabel: "Perubahan halaman",
        keywordOrUrl: f.pattern || f.label,
        path: loc.path,
        section: loc.section,
        selector: loc.selector,
        line: loc.line,
        locationText: loc.summaryText,
        snippet: f.snippet || f.detail || null,
      });
    }
  }

  const sslWarning = page.sslWarning || page.crawl?.sslWarning;
  if (sslWarning) {
    items.push({
      detector: "ssl",
      categoryLabel: "Peringatan SSL",
      keywordOrUrl: sslWarning.code || "SSL_WARNING",
      path: safeUrlPath(pageUrl),
      section: "Sertifikat HTTPS / TLS",
      selector: null,
      line: null,
      locationText: `Koneksi HTTPS (${safeUrlPath(pageUrl)})`,
      snippet: sslWarning.message || sslWarning.title || null,
    });
  }

  return items;
}

export function summarizeIndications(page) {
  if (!page) return { categories: [], total: 0 };
  const categories = [];
  const addCount = (label, count) => {
    if (count > 0) categories.push({ label, count });
  };

  const text = page.textDetection;
  if (text?.success === true && text.data?.detected === true) {
    for (const category of text.data.categories || []) {
      addCount(
        CATEGORY_LABELS[category.category] || category.category,
        (category.matches || []).length,
      );
    }
  }

  const links = page.linkDetection;
  if (links?.success === true && links.data?.detected === true) {
    const linkCount = Array.isArray(links.data.links)
      ? links.data.links.reduce(
          (total, link) => total + (link.indicators || []).length,
          0,
        )
      : (links.data.indicators || []).length;
    addCount("Tautan mencurigakan (Suspicious Link)", linkCount);
  }

  const defacement = page.defacementDetection;
  if (defacement?.success === true && defacement.data?.detected === true) {
    addCount(
      "Perubahan halaman (Defacement)",
      (defacement.data.indicators || []).length,
    );
  }

  const sslWarning = page.sslWarning || page.crawl?.sslWarning;
  if (sslWarning) {
    addCount("Peringatan SSL (Koneksi Tidak Privat)", 1);
  }

  return {
    categories,
    total: categories.reduce((total, category) => total + category.count, 0),
  };
}

export function notificationsFromScan(scanResult) {
  const pages = Array.isArray(scanResult?.pages) ? scanResult.pages : [];
  if (pages.length === 0) return [];
  const scannedAt = pages[0]?.scannedAt || new Date().toISOString();
  const rootUrl = scanResult?.startUrl || pages[0]?.url || "";
  const notifications = [];

  const failedEntries = [];
  const warningEntries = [];

  for (const page of pages) {
    if (!page) continue;
    const summary = summarizeIndications(page);
    const issues = extractPageIssues(page);
    const emailMeta = page.emailNotification || scanResult?.emailNotification;
    const emailSent = emailMeta ? emailMeta.status === "sent" : false;

    if (summary.total > 0) {
      const findingLocations = extractFindingLocations(page).slice(0, 8);
      notifications.push({
        id: `${page.id || page.url}:${page.scannedAt || scannedAt}`,
        scanId: page.id,
        url: page.url,
        scannedAt: page.scannedAt || scannedAt,
        status: "indicated",
        categories: summary.categories,
        total: summary.total,
        findingLocations,
        emailSent,
        read: false,
      });
    }

    if (issues.isCrawlFailed && issues.crawlError) {
      failedEntries.push({
        scanId: page.id,
        url: page.url,
        scannedAt: page.scannedAt || scannedAt,
        httpStatus: issues.httpStatus,
        code: issues.crawlError.code,
        title: issues.crawlError.title,
        message: issues.crawlError.message,
        recommendation: issues.crawlError.recommendation,
        emailSent,
      });
    } else if (issues.crawlWarnings.length > 0 || issues.detectorFailures.length > 0) {
      warningEntries.push({
        scanId: page.id,
        url: page.url,
        scannedAt: page.scannedAt || scannedAt,
        warnings: issues.crawlWarnings,
        detectorFailures: issues.detectorFailures,
        emailSent,
      });
    }
  }

  if (failedEntries.length > 0) {
    const first = failedEntries[0];
    const primaryUrl = rootUrl || first.url;
    const errorTitle =
      failedEntries.length === 1
        ? first.title
        : `${failedEntries.length} URL Gagal Diakses / Bermasalah`;
    const errorSummary =
      failedEntries.length === 1
        ? first.message
        : failedEntries
            .slice(0, 3)
            .map((e) => {
              const tag = e.httpStatus ? `HTTP ${e.httpStatus}` : e.code;
              return `${tag}: ${e.url}`;
            })
            .join(" · ") +
          (failedEntries.length > 3 ? ` (+${failedEntries.length - 3} lainnya)` : "");

    notifications.push({
      id: `err:${first.scanId || primaryUrl}:${first.scannedAt}`,
      scanId: first.scanId || pages[0]?.id,
      url: primaryUrl,
      scannedAt: first.scannedAt,
      status: "failed",
      httpStatus: first.httpStatus,
      errorCode: first.code,
      errorTitle,
      errorSummary,
      problematicUrls: failedEntries.map((e) => ({
        url: e.url,
        httpStatus: e.httpStatus,
        code: e.code,
        title: e.title,
        message: e.message,
        recommendation: e.recommendation,
      })),
      categories: [
        {
          category: "crawl_error",
          label: errorTitle,
          count: failedEntries.length,
        },
      ],
      total: failedEntries.length,
      emailSent: failedEntries[0].emailSent,
      read: false,
    });
  } else if (warningEntries.length > 0) {
    const firstW = warningEntries[0];
    const firstItem =
      firstW.warnings[0] ||
      (firstW.detectorFailures[0]
        ? {
            code: firstW.detectorFailures[0].code,
            title: `Gagal ${firstW.detectorFailures[0].detector}`,
            message: firstW.detectorFailures[0].message,
          }
        : null);

    if (firstItem) {
      notifications.push({
        id: `warn:${firstW.scanId || firstW.url}:${firstW.scannedAt}`,
        scanId: firstW.scanId || pages[0]?.id,
        url: rootUrl || firstW.url,
        scannedAt: firstW.scannedAt,
        status: "failed",
        errorCode: firstItem.code,
        errorTitle: firstItem.title || "Kendala Teknis Pemindaian",
        errorSummary: firstItem.message,
        problematicUrls: warningEntries.map((w) => ({
          url: w.url,
          httpStatus: null,
          code: (w.warnings[0] || w.detectorFailures[0])?.code || "WARNING",
          title: (w.warnings[0] || w.detectorFailures[0])?.title || "Kendala Teknis",
          message: (w.warnings[0] || w.detectorFailures[0])?.message || "",
        })),
        categories: [
          {
            category: "crawl_warning",
            label: firstItem.title || "Kendala Teknis",
            count: warningEntries.length,
          },
        ],
        total: warningEntries.length,
        emailSent: firstW.emailSent,
        read: false,
      });
    }
  }

  return notifications;
}

export function notificationsFromHistory(scans = [], syncedIds = new Set()) {
  if (!Array.isArray(scans) || scans.length === 0) return [];
  const generated = [];

  for (const scan of scans.slice(0, 15)) {
    if (!scan || !scan.id || syncedIds.has(scan.id)) continue;
    const page = historyToPage(scan);
    if (!page) continue;
    const issues = extractPageIssues(page);
    const indSummary = summarizeIndications(page);

    if (issues.isCrawlFailed || indSummary.total > 0 || issues.hasTechnicalObstacles) {
      const items = notificationsFromScan({ startUrl: scan.url, pages: [page] });
      for (const item of items) {
        generated.push(item);
      }
    }
  }

  return generated;
}

export function readNotifications() {
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(NOTIFICATION_STORAGE_KEY) || "[]",
    );
    if (!Array.isArray(saved)) {
      return [];
    }
    return saved
      .filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.url === "string" &&
          typeof item.scannedAt === "string" &&
          Array.isArray(item.categories) &&
          Number.isInteger(item.total) &&
          typeof item.read === "boolean",
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function hostLabel(value) {
  try {
    return new URL(value).hostname;
  } catch {
    return "Belum ada target";
  }
}

export function getSiteOutcome(siteResult) {
  if (siteResult.scanOutcome) return siteResult.scanOutcome;
  if (siteResult.status === "failed") return "failed";
  const pages = siteResult.result?.pages || [];
  if (pages.length === 0) return "failed";
  const successPages = pages.filter((p) => p.crawl?.success === true);
  if (successPages.length === pages.length) return "success";
  if (successPages.length === 0) return "failed";
  return "partial";
}

export function siteStatusLabel(siteResult) {
  const outcome = getSiteOutcome(siteResult);
  if (outcome === "success") return "Selesai";
  if (outcome === "failed") return "Gagal";
  return "Sebagian gagal";
}

export function siteStatusTone(siteResult) {
  const outcome = getSiteOutcome(siteResult);
  if (outcome === "success") return "clean";
  if (outcome === "failed") return "failed";
  return "pending";
}

export function getBatchOutcome(results) {
  if (!results || results.length === 0) return "ready";
  const outcomes = results.map(getSiteOutcome);
  if (outcomes.every((o) => o === "success")) return "success";
  if (outcomes.every((o) => o === "failed")) return "failed";
  return "partial";
}

export function batchStatusLabel(results) {
  const outcome = getBatchOutcome(results);
  if (outcome === "success") return "Selesai";
  if (outcome === "failed") return "Gagal";
  if (outcome === "partial") return "Sebagian gagal";
  return "Siap";
}

export function resolveDetectorBadge(crawlSucceeded, detectionObj, detectionStatus) {
  if (!crawlSucceeded || detectionStatus === "skipped") {
    return { label: "Dilewati", status: "pending" };
  }
  if (detectionObj?.error?.code === "BASELINE_NOT_PROVIDED") {
    return { label: "Dilewati", status: "pending" };
  }
  if (detectionObj?.success === false) {
    return { label: "Gagal", status: "failed" };
  }
  if (detectionObj?.data?.detected === true) {
    return { label: "Terindikasi", status: "indicated" };
  }
  return { label: "Bebas indikasi", status: "clean" };
}

export function historyToPage(scan) {
  if (!scan) return null;
  const isDefacementSkipped =
    scan.defacementDetectionStatus === "skipped" ||
    !scan.defacementDetection;

  const isFailedCrawl =
    scan.crawlStatus === "failed" ||
    scan.status === "failed" ||
    (typeof scan.httpStatus === "number" && scan.httpStatus >= 400);

  const rawError = scan.crawlMetadata?.error || scan.error || null;
  const normalizedError = isFailedCrawl
    ? describeCrawlError(rawError, scan.httpStatus ?? null)
    : rawError;

  return {
    id: scan.id,
    url: scan.url,
    scanSource: scan.scanSource || "MANUAL",
    officerEmail: scan.officerEmail || null,
    initiatedBy: scan.initiatedBy || null,
    hasSourceHtml: Boolean(scan.hasSourceHtml),
    exceptionId: scan.exceptionId || null,
    exceptionInfo: scan.exceptionInfo || null,
    scannedAt: scan.scannedAt,
    depth: scan.crawlMetadata?.depth ?? 0,
    crawl: {
      success: !isFailedCrawl && scan.crawlStatus === "success",
      status: scan.httpStatus,
      contentType: scan.contentType,
      title: scan.title,
      ...(normalizedError ? { error: normalizedError } : {}),
      ...(scan.crawlMetadata?.sslWarning
        ? { sslWarning: scan.crawlMetadata.sslWarning }
        : {}),
    },
    sslWarning: scan.crawlMetadata?.sslWarning || null,
    ...(Array.isArray(scan.crawlMetadata?.warnings) && scan.crawlMetadata.warnings.length > 0
      ? { crawlWarnings: scan.crawlMetadata.warnings }
      : {}),
    ...(typeof scan.crawlMetadata?.responseTimeMs === "number"
      ? { responseTimeMs: scan.crawlMetadata.responseTimeMs }
      : {}),
    ...(Array.isArray(scan.crawlMetadata?.redirectTrail) &&
    scan.crawlMetadata.redirectTrail.length > 1
      ? { redirectTrail: scan.crawlMetadata.redirectTrail }
      : {}),
    textDetection:
      scan.textDetectionStatus === "skipped"
        ? null
        : {
            success: scan.textDetectionStatus === "success",
            ...(scan.textDetection || {}),
          },
    defacementDetection: isDefacementSkipped
      ? {
          success: false,
          error: {
            code: "BASELINE_NOT_PROVIDED",
            message: "Baseline belum tersedia.",
          },
        }
      : {
          success: scan.defacementDetectionStatus === "success",
          ...(scan.defacementDetection || {}),
        },
    linkDetection:
      scan.linkDetectionStatus === "skipped"
        ? null
        : {
            success: scan.linkDetectionStatus === "success",
            ...(scan.linkDetection || {}),
          },
    textDetectionStatus: scan.textDetectionStatus,
    defacementDetectionStatus: isDefacementSkipped
      ? "skipped"
      : scan.defacementDetectionStatus,
    linkDetectionStatus: scan.linkDetectionStatus,
    emailNotification: scan.emailNotification || null,
  };
}
