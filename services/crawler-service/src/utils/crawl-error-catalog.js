const HTTP_ERROR_DEFINITIONS = {
  400: {
    code: "HTTP_400",
    category: "http_error",
    title: "Permintaan Tidak Valid (HTTP 400 Bad Request)",
    message:
      "Server target menolak permintaan karena format URL, query, atau header dianggap tidak valid (HTTP 400 Bad Request).",
    recommendation:
      "Periksa format URL target dan pastikan tidak ada karakter atau parameter rusak.",
    severity: "medium",
  },
  401: {
    code: "ACCESS_DENIED",
    category: "http_error",
    title: "Akses Memerlukan Autentikasi (HTTP 401 Unauthorized)",
    message:
      "Halaman dilindungi oleh autentikasi HTTP (login/token wajib) sehingga crawler tidak diizinkan membaca konten tanpa kredensial (HTTP 401 Unauthorized).",
    recommendation:
      "Pastikan apakah halaman memang bersifat privat/terproteksi atau perlu dibuka untuk akses publik.",
    severity: "high",
  },
  403: {
    code: "ACCESS_DENIED",
    category: "waf_blocked",
    title: "Akses Ditolak / Diblokir Server (HTTP 403 Forbidden)",
    message:
      "Akses ke URL ditolak atau diblokir oleh server target, firewall aplikasi web (WAF), atau aturan izin direktori (HTTP 403 Forbidden). Kemungkinan IP/User-Agent crawler diblokir atau halaman dibatasi aksesnya.",
    recommendation:
      "Minta administrator server/OPD memeriksa log firewall/WAF dan menambahkan whitelist untuk IP atau User-Agent crawler jika situs memang aktif.",
    severity: "high",
  },
  404: {
    code: "HTTP_404",
    category: "http_error",
    title: "Halaman Tidak Ditemukan (HTTP 404 Not Found)",
    message:
      "Halaman tidak ditemukan pada server target (HTTP 404 Not Found). Kemungkinan halaman telah dihapus, dipindahkan tanpa pengalihan (redirect), atau alamat URL yang dimasukkan salah.",
    recommendation:
      "Periksa kembali penulisan URL, cek apakah halaman dihapus dari CMS, atau perbaiki tautan rusak (broken link) pada situs.",
    severity: "high",
  },
  405: {
    code: "HTTP_405",
    category: "http_error",
    title: "Metode Permintaan Ditolak (HTTP 405 Method Not Allowed)",
    message:
      "Server target menolak metode permintaan HTTP GET pada URL ini (HTTP 405 Method Not Allowed).",
    recommendation:
      "Pastikan URL mengarah ke halaman web publik (bukan endpoint API khusus POST).",
    severity: "medium",
  },
  406: {
    code: "HTTP_406",
    category: "waf_blocked",
    title: "Permintaan Tidak Diterima Server/WAF (HTTP 406 Not Acceptable)",
    message:
      "Server target (sering kali modul ModSecurity/WAF) menolak header atau karakteristik permintaan HTTP dari crawler (HTTP 406 Not Acceptable).",
    recommendation:
      "Periksa aturan ModSecurity atau firewall pada server hosting target.",
    severity: "high",
  },
  408: {
    code: "HTTP_408",
    category: "timeout",
    title: "Waktu Permintaan Habis di Server (HTTP 408 Request Timeout)",
    message:
      "Server menutup koneksi karena permintaan dinilai melebihi batas waktu tunggu sisi server (HTTP 408 Request Timeout).",
    recommendation:
      "Periksa kestabilan jaringan dan beban koneksi pada server target.",
    severity: "high",
  },
  410: {
    code: "HTTP_410",
    category: "http_error",
    title: "Halaman Dihapus Permanen (HTTP 410 Gone)",
    message:
      "Sumber daya pada URL ini telah dihapus secara permanen dari server dan tidak lagi tersedia (HTTP 410 Gone).",
    recommendation:
      "Hapus atau perbarui URL ini dari daftar pemantauan atau menu tautan situs.",
    severity: "high",
  },
  429: {
    code: "RATE_LIMITED",
    category: "waf_blocked",
    title: "Batas Laju Permintaan Terlampaui (HTTP 429 Too Many Requests)",
    message:
      "Server target membatasi jumlah permintaan dalam rentang waktu tertentu karena mendeteksi trafik terlalu cepat (HTTP 429 Too Many Requests).",
    recommendation:
      "Tingkatkan jeda antar permintaan (request delay) atau kurangi frekuensi pemindaian terhadap situs ini.",
    severity: "high",
  },
  451: {
    code: "HTTP_451",
    category: "http_error",
    title: "Konten Diblokir Karena Alasan Hukum/Kebijakan (HTTP 451)",
    message:
      "Server menyatakan halaman tidak dapat diakses karena pembatasan hukum, pemblokiran ISP/DNS, atau kebijakan regulasi (HTTP 451).",
    recommendation:
      "Konfirmasikan status domain dan regulasi akses kepada pengelola jaringan/diskominfo.",
    severity: "high",
  },
  500: {
    code: "HTTP_500",
    category: "http_error",
    title: "Kesalahan Internal Server (HTTP 500 Internal Server Error)",
    message:
      "Terjadi kesalahan internal pada server target (HTTP 500 Internal Server Error). Kemungkinan disebabkan kegagalan skrip backend (PHP/aplikasi), kesalahan konfigurasi .htaccess/Nginx, atau error fatal database.",
    recommendation:
      "Hubungi pengelola website/OPD untuk memeriksa error log aplikasi web dan log server segera.",
    severity: "critical",
  },
  502: {
    code: "HTTP_502",
    category: "http_error",
    title: "Kesalahan Gateway Server (HTTP 502 Bad Gateway)",
    message:
      "Server proxy/reverse-proxy (Nginx/Cloudflare/Load Balancer) menerima respons tidak valid atau terputus dari server aplikasi di belakangnya (HTTP 502 Bad Gateway).",
    recommendation:
      "Periksa apakah layanan backend (PHP-FPM, Node.js, Apache, atau container aplikasi) pada server target sedang mati atau crash.",
    severity: "critical",
  },
  503: {
    code: "HTTP_503",
    category: "http_error",
    title: "Layanan Website Tidak Tersedia (HTTP 503 Service Unavailable)",
    message:
      "Server website sedang tidak dapat melayani permintaan untuk sementara (HTTP 503 Service Unavailable). Kemungkinan server kelebihan beban, sedang dalam mode pemeliharaan (maintenance), atau menampilkan halaman tantangan proteksi DDoS.",
    recommendation:
      "Periksa apakah website sedang dalam perbaikan atau mengalami lonjakan beban/serangan DDoS.",
    severity: "critical",
  },
  504: {
    code: "HTTP_504",
    category: "timeout",
    title: "Gateway Timeout dari Server (HTTP 504 Gateway Timeout)",
    message:
      "Server proxy/gateway tidak menerima respons tepat waktu dari server aplikasi utama di belakangnya (HTTP 504 Gateway Timeout).",
    recommendation:
      "Periksa kinerja database, skrip yang macet (hang), atau kapasitas CPU/RAM pada server target.",
    severity: "critical",
  },
  520: {
    code: "HTTP_520",
    category: "http_error",
    title: "Respons Server Asal Tidak Dikenali Cloudflare (HTTP 520)",
    message:
      "Cloudflare menerima respons kosong atau tidak valid dari server web asal (HTTP 520).",
    recommendation:
      "Periksa error log server asal di balik Cloudflare (crash proses atau header korup).",
    severity: "critical",
  },
  521: {
    code: "HTTP_521",
    category: "network_error",
    title: "Server Web Asal Mati / Menolak Koneksi Cloudflare (HTTP 521)",
    message:
      "Cloudflare aktif, tetapi server web asal (origin server) menolak koneksi TCP atau sedang mati (HTTP 521 Web Server Is Down).",
    recommendation:
      "Pastikan layanan web server (Nginx/Apache) di server asal berjalan dan tidak memblokir IP Cloudflare.",
    severity: "critical",
  },
  522: {
    code: "HTTP_522",
    category: "timeout",
    title: "Koneksi Cloudflare ke Server Asal Timeout (HTTP 522)",
    message:
      "Cloudflare gagal menyelesaikan koneksi TCP dengan server asal karena batas waktu habis (HTTP 522 Connection Timed Out).",
    recommendation:
      "Periksa apakah server asal kelebihan beban, offline, atau memblokir rentang IP Cloudflare pada firewall.",
    severity: "critical",
  },
  523: {
    code: "HTTP_523",
    category: "network_error",
    title: "Server Asal Tidak Dapat Dijangkau Cloudflare (HTTP 523)",
    message:
      "Cloudflare tidak dapat menemukan rute jaringan menuju server asal target (HTTP 523 Origin Is Unreachable).",
    recommendation:
      "Periksa pengaturan DNS A/AAAA record pada Cloudflare dan konektivitas jaringan server asal.",
    severity: "critical",
  },
  524: {
    code: "HTTP_524",
    category: "timeout",
    title: "Server Asal Terlalu Lambat Merespons Cloudflare (HTTP 524)",
    message:
      "Cloudflare berhasil terhubung ke server asal, tetapi server asal tidak mengirimkan respons HTTP dalam batas waktu 100 detik (HTTP 524).",
    recommendation:
      "Optimalkan kueri database atau proses backend yang berjalan terlalu lama di server asal.",
    severity: "critical",
  },
  525: {
    code: "HTTP_525",
    category: "ssl_error",
    title: "Negosiasi SSL/TLS Cloudflare ke Server Asal Gagal (HTTP 525)",
    message:
      "Handshake SSL/TLS antara Cloudflare dan server asal gagal (HTTP 525 SSL Handshake Failed).",
    recommendation:
      "Periksa sertifikat SSL dan konfigurasi port 443 pada server asal.",
    severity: "high",
  },
  526: {
    code: "HTTP_526",
    category: "ssl_error",
    title: "Sertifikat SSL Server Asal Tidak Valid di Cloudflare (HTTP 526)",
    message:
      "Cloudflare mode Full (Strict) menolak sertifikat SSL pada server asal karena kedaluwarsa, self-signed, atau domain tidak cocok (HTTP 526).",
    recommendation:
      "Perbarui sertifikat SSL pada server asal dengan sertifikat valid dari CA tepercaya.",
    severity: "high",
  },
};

function extractSnippetHint(bodyText = "") {
  if (typeof bodyText !== "string" || !bodyText.trim()) return "";
  const titleMatch = bodyText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTitle = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";
  if (rawTitle && rawTitle.length <= 140) {
    return rawTitle;
  }
  const stripped = bodyText
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.slice(0, 140);
}

function classifyHttpStatusError(status, context = {}) {
  const { body = "", retryAfter = null, waf = null } = context;
  const known = HTTP_ERROR_DEFINITIONS[status];
  const hint = extractSnippetHint(body);

  let base;
  if (known) {
    base = { ...known };
  } else if (status >= 500) {
    base = {
      code: `HTTP_${status}`,
      category: "http_error",
      title: `Kesalahan Server (HTTP ${status})`,
      message: `Server target mengembalikan kode kesalahan server HTTP ${status}, menandakan adanya gangguan layanan atau kesalahan konfigurasi pada sisi server.`,
      recommendation:
        "Periksa kondisi layanan web server dan catatan log error pada server target.",
      severity: "critical",
    };
  } else if (status >= 400) {
    base = {
      code: `HTTP_${status}`,
      category: "http_error",
      title: `Kesalahan Permintaan Klien (HTTP ${status})`,
      message: `Server target menolak atau gagal memproses permintaan dengan kode status HTTP ${status}.`,
      recommendation:
        "Periksa alamat URL target dan kebijakan akses server.",
      severity: "high",
    };
  } else {
    base = {
      code: "HTTP_STATUS",
      category: "http_error",
      title: `Respons HTTP Tidak Normal (${status || "Tidak Diketahui"})`,
      message: `Gagal mengambil halaman karena server mengembalikan status HTTP ${status || "tidak valid"}.`,
      recommendation: "Periksa status respons server target secara manual.",
      severity: "medium",
    };
  }

  let message = base.message;
  if (waf?.message && (status === 403 || status === 429 || status === 503)) {
    message = `${base.message} Deteksi proteksi: ${waf.message}`;
  }
  if (retryAfter && status === 429) {
    message = `${message} Server meminta jeda Retry-After: ${retryAfter}.`;
  }
  if (hint && !message.includes(hint)) {
    message = `${message} Pesan server: "${hint}".`;
  }

  return {
    code: base.code,
    category: base.category,
    httpStatus: status ?? null,
    title: base.title,
    message,
    recommendation: base.recommendation,
    severity: base.severity,
    ...(waf?.blockedBy ? { blockedBy: waf.blockedBy } : {}),
    ...(retryAfter ? { retryAfter } : {}),
  };
}

module.exports = {
  HTTP_ERROR_DEFINITIONS,
  classifyHttpStatusError,
  extractSnippetHint,
};
