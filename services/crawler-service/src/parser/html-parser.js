const cheerio = require("cheerio");

const BLOCK_ELEMENTS = [
  "address",
  "article",
  "blockquote",
  "dd",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "td",
  "th",
  "tr",
  "ul",
].join(", ");

function extractParsedDom($) {
  const title = $("title").first().text().replace(/\s+/g, " ").trim();
  const h1Text = $("h1").first().text().replace(/\s+/g, " ").trim();
  const noscriptText = $("noscript").text().replace(/\s+/g, " ").trim();
  const links = [];
  const metaRefreshTargets = [];

  $("a[href]").each((_index, element) => {
    links.push($(element).attr("href"));
  });

  $("meta[http-equiv]").each((_index, element) => {
    const equiv = String($(element).attr("http-equiv") || "").trim().toLowerCase();
    if (equiv === "refresh") {
      const content = String($(element).attr("content") || "");
      const urlMatch = content.match(/url\s*=\s*['"]?([^'";\s]+)['"]?/i);
      if (urlMatch && urlMatch[1]) {
        metaRefreshTargets.push(urlMatch[1].trim());
      }
    }
  });

  const mediaOrFormCount = $(
    "img, svg, canvas, video, audio, iframe, form, input, button, object, embed",
  ).length;
  const scriptCount = $("script").length;
  const hasSpaRoot = $("#root, #app, #__next, #__nuxt").length > 0;

  // Ekstraksi atribut alt dan title gambar agar teks pada foto dapat dianalisis Aho-Corasick
  $("img[alt], img[title]").each((_index, element) => {
    const alt = $(element).attr("alt");
    const imgTitle = $(element).attr("title");
    if (alt && alt.trim()) $(element).after(` ${alt.trim()} `);
    if (imgTitle && imgTitle.trim()) $(element).after(` ${imgTitle.trim()} `);
  });

  $("script, style, noscript, template").remove();
  $.root().find("br").replaceWith(" ");
  const body = $("body");
  body.find(BLOCK_ELEMENTS).each((_index, element) => {
    $(element).before(" ").after(" ");
  });
  const text = body.text().replace(/\s+/g, " ").trim();
  const rootText = $.root().text().replace(/\s+/g, " ").trim();
  const fullText = rootText.length > text.length ? rootText : text;

  return {
    title,
    h1Text,
    noscriptText,
    text,
    fullText,
    links,
    metaRefreshTargets,
    mediaOrFormCount,
    scriptCount,
    hasSpaRoot,
  };
}

function parseHtml(html) {
  const $ = cheerio.load(html);
  const { title, text, links } = extractParsedDom($);
  return { title, text, links };
}

function hasUnclosedBlockTag(rawHtml, tagName) {
  const openRegex = new RegExp(`<${tagName}\\b(?![^>]*\\/>)[^>]*>`, "gi");
  const closeRegex = new RegExp(`<\\/${tagName}\\s*>`, "gi");
  let lastOpenIdx = -1;
  let match;
  let openCount = 0;
  let closeCount = 0;

  while ((match = openRegex.exec(rawHtml)) !== null) {
    openCount += 1;
    lastOpenIdx = match.index;
  }
  while (closeRegex.exec(rawHtml) !== null) {
    closeCount += 1;
  }

  return openCount > closeCount && lastOpenIdx !== -1;
}

function hasUnclosedComment(rawHtml) {
  const lastOpen = rawHtml.lastIndexOf("<!--");
  if (lastOpen === -1) return false;
  const lastClose = rawHtml.lastIndexOf("-->");
  return lastClose < lastOpen;
}

const PHP_LINE_ERROR_RE =
  /\b(Deprecated|Fatal error|Parse error|Recoverable fatal error|Warning|Notice|Strict Standards)\s*:\s*[^<\n]{4,240}\s+in\s+(?:\/|[A-Za-z]:\\)\S+\s+on\s+line\s+\d+/i;
const CI_PHP_ERROR_RE = /\b(?:A PHP Error was encountered|An Error Was Encountered)\b/i;

function extractObstacleExcerpt(text, regex) {
  const source = String(text || "");
  if (!source) return "";
  const match = regex ? source.match(regex) : null;
  if (match && typeof match.index === "number") {
    return source
      .slice(match.index, Math.min(source.length, match.index + 220))
      .replace(/\s+/g, " ")
      .trim();
  }
  return source.slice(0, 220).replace(/\s+/g, " ").trim();
}

function appendExcerpt(baseMessage, excerpt) {
  if (!excerpt) return baseMessage;
  return `${baseMessage} Pesan di halaman: "${excerpt}".`;
}

function collectBackendWarnings({ text: bodyText, fullText }) {
  const text = fullText || bodyText || "";
  const warnings = [];
  const ciCount = (text.match(/a\s+php\s+error\s+was\s+encountered/gi) || []).length;
  const phpMatch = text.match(PHP_LINE_ERROR_RE);

  if (ciCount > 0 || phpMatch) {
    const excerpt = extractObstacleExcerpt(
      text,
      phpMatch ? PHP_LINE_ERROR_RE : CI_PHP_ERROR_RE,
    );
    warnings.push({
      code: "PHP_RUNTIME_WARNING",
      title: "Peringatan / Error Kode PHP Terlihat di Halaman",
      message: appendExcerpt(
        "Halaman tetap dapat dimuat, tetapi menampilkan pesan error/deprecation PHP di layar (display_errors aktif) yang menunjukkan masalah kode atau kebocoran path server.",
        excerpt,
      ),
      snippet: excerpt,
      recommendation:
        "Perbaiki skrip/kompatibilitas versi PHP situs target dan nonaktifkan display_errors pada server produksi.",
      severity: "medium",
    });
  }

  return warnings;
}

function detectSoftObstaclePage({ title, h1Text, text: bodyText, fullText, links }) {
  const text = fullText || bodyText || "";
  const titleLower = (title || "").trim().toLowerCase();
  const h1Lower = (h1Text || "").trim().toLowerCase();
  const bodyLower = text.toLowerCase();
  const combinedHead = `${titleLower} ${h1Lower}`.trim();
  const isShortPage = text.length < 2500;
  const isLowLinkPage = (links || []).length < 20;

  // 1. Kegagalan Koneksi / Kueri Database (WordPress, CodeIgniter, OJS, PDO/MySQLi, SQLSTATE)
  const hasDbErrorSignature =
    /error\s+establishing\s+a\s+database\s+connection|galat\s+saat\s+membuat\s+koneksi\s+basis\s+data/i.test(
      bodyLower,
    ) ||
    /a\s+database\s+error\s+occurred|unable\s+to\s+(?:connect\s+to\s+your\s+database\s+server|select\s+the\s+specified\s+database)/i.test(
      bodyLower,
    ) ||
    /db\s+error:\s*could\s+not\s+connect\s+to\s+database/i.test(bodyLower) ||
    /sqlstate\[[a-z0-9]+\]|mysqli_connect\(|mysql_connect\(|pdoexception|access\s+denied\s+for\s+user\s+'/i.test(
      bodyLower,
    ) ||
    /database\s+connection\s+(?:error|failed)/i.test(combinedHead);

  if (hasDbErrorSignature && (isShortPage || isLowLinkPage || titleLower === "database error")) {
    const excerpt = extractObstacleExcerpt(
      text,
      /error\s+establishing|a\s+database\s+error|sqlstate|unable\s+to\s+connect|db\s+error/i,
    );
    return {
      code: "DATABASE_ERROR",
      category: "soft_error",
      title: "Kegagalan Koneksi Database Website (HTTP 200)",
      message: appendExcerpt(
        "Halaman dapat dibuka (HTTP 200), tetapi menampilkan pesan kegagalan koneksi/kueri database sehingga konten portal gagal dimuat.",
        excerpt,
      ),
      recommendation:
        "Periksa layanan database (MySQL/MariaDB/PostgreSQL) dan konfigurasi kredensial database pada server target.",
      severity: "critical",
    };
  }

  // 2. Error Aplikasi PHP / CodeIgniter / Laravel / WordPress / ASP.NET / Django / Spring (HTTP 200)
  const ciPhpCount = (text.match(/a\s+php\s+error\s+was\s+encountered/gi) || []).length;
  const hasCiStack =
    ciPhpCount >= 1 &&
    /severity\s*:\s*(?:\d+|warning|notice|deprecated|error)/i.test(text) &&
    /(?:filename\s*:|line\s+number\s*:|backtrace\s*:)/i.test(text);
  const hasCiGeneralError =
    /an\s+error\s+was\s+encountered/i.test(text) &&
    /(?:uri\s+you\s+submitted|unable\s+to\s+load|disallowed\s+characters|does\s+not\s+exist)/i.test(
      text,
    );
  const hasPhpFatal =
    /\b(?:fatal\s+error|parse\s+error|recoverable\s+fatal\s+error)\s*:/i.test(text) ||
    /\buncaught\s+(?:type|argumentcount|value)?(?:error|exception)\s*:/i.test(text) ||
    /allowed\s+memory\s+size\s+of\s+\d+\s+bytes\s+exhausted/i.test(text) ||
    /maximum\s+execution\s+time\s+of\s+\d+\s+seconds\s+exceeded/i.test(text);
  const hasPhpLineNoise = PHP_LINE_ERROR_RE.test(text);

  if (
    hasCiStack ||
    hasCiGeneralError ||
    (hasPhpFatal && (text.length < 20000 || isLowLinkPage || titleLower === "error")) ||
    (hasPhpLineNoise && (titleLower === "error" || (isLowLinkPage && text.length < 10000)))
  ) {
    const excerpt = extractObstacleExcerpt(
      text,
      hasCiStack ? CI_PHP_ERROR_RE : hasPhpLineNoise ? PHP_LINE_ERROR_RE : /fatal|parse|uncaught/i,
    );
    return {
      code: "SERVER_FATAL_ERROR",
      subCode: hasCiStack ? "CODEIGNITER_PHP_ERROR" : "PHP_APPLICATION_ERROR",
      category: "soft_error",
      title: hasCiStack
        ? "Kesalahan Aplikasi PHP / CodeIgniter (HTTP 200)"
        : "Kesalahan Fatal Aplikasi Backend / PHP (HTTP 200)",
      message: appendExcerpt(
        "Website tidak menampilkan halaman portal normal melainkan halaman eror PHP / framework (seperti 'A PHP Error was encountered', Deprecated/Fatal Error, atau stack trace server).",
        excerpt,
      ),
      recommendation:
        "Perbaiki skrip/kompatibilitas versi PHP pada server target, periksa error log backend, dan matikan display_errors di server produksi.",
      severity: "critical",
    };
  }

  // CMS & Framework Error / Installer Screens (WordPress, Laravel Whoops, ASP.NET YSOD, Spring, Django)
  const hasFrameworkCrash =
    /there\s+has\s+been\s+a\s+critical\s+error\s+on\s+(?:this|your)\s+website|ada\s+galat\s+serius\s+pada\s+situs\s+web\s+anda/i.test(
      bodyLower,
    ) ||
    /whoops,\s+looks\s+like\s+something\s+went\s+wrong|symfony\\component\\|illuminate\\database\\/i.test(
      bodyLower,
    ) ||
    /server\s+error\s+in\s+'\/'\s+application|an\s+unhandled\s+exception\s+occurred\s+during\s+the\s+execution\s+of\s+the\s+current\s+web\s+request/i.test(
      bodyLower,
    ) ||
    (/whitelabel\s+error\s+page/i.test(bodyLower) && isLowLinkPage) ||
    (/traceback\s+\(most\s+recent\s+call\s+last\):/i.test(bodyLower) && isLowLinkPage) ||
    (/welcome\s+to\s+the\s+famous\s+five-minute\s+wordpress\s+installation/i.test(bodyLower) &&
      isShortPage);

  if (hasFrameworkCrash && (text.length < 20000 || isLowLinkPage)) {
    const excerpt = extractObstacleExcerpt(
      text,
      /critical\s+error|whoops|server\s+error|whitelabel|traceback|wordpress\s+installation/i,
    );
    return {
      code: "SERVER_FATAL_ERROR",
      category: "soft_error",
      title: "Halaman Eror Aplikasi / CMS Server (HTTP 200)",
      message: appendExcerpt(
        "Website menampilkan layar error kritis aplikasi/CMS (WordPress/Laravel/ASP.NET/Spring/Django) atau layar instalasi yang belum selesai.",
        excerpt,
      ),
      recommendation:
        "Periksa log kesalahan aplikasi/CMS dan konfigurasi server pada situs target.",
      severity: "critical",
    };
  }

  // Judul eksplisit "Error" dengan jumlah tautan minimal yang berisi petunjuk galat
  if (
    (titleLower === "error" || titleLower === "runtime error" || titleLower === "application error") &&
    isLowLinkPage &&
    /\b(?:error|exception|fatal|failed|deprecated|warning|stack\s*trace|backtrace|line\s*\d+)\b/i.test(
      text,
    )
  ) {
    const excerpt = extractObstacleExcerpt(text, /\b(?:error|deprecated|fatal|exception)\b/i);
    return {
      code: "SERVER_FATAL_ERROR",
      category: "soft_error",
      title: "Halaman Menampilkan Status Error (HTTP 200)",
      message: appendExcerpt(
        "Halaman merespons HTTP 200, tetapi berjudul 'Error' dan hanya menampilkan pesan kesalahan sistem/aplikasi.",
        excerpt,
      ),
      recommendation:
        "Periksa layanan aplikasi web dan log kesalahan server target secara langsung.",
      severity: "critical",
    };
  }

  // 3. Halaman Default Web Server / Control Panel (Nginx, Apache, IIS, cPanel, Plesk, LiteSpeed)
  if (
    /^(?:welcome\s+to\s+nginx!?|apache2?\s+(?:ubuntu|debian)\s+default\s+page|iis\s+windows\s+server|test\s+page\s+for\s+the\s+http\s+server|default\s+web\s+site\s+page|web\s+server'?s\s+default\s+page|great\s+success\s*!\s*apache\s+is\s+working)/i.test(
      title.trim(),
    ) ||
    ((/welcome\s+to\s+nginx!|plesk.*default\s+page|cpanel.*default\s+page|litespeed\s+web\s+server/i.test(
      `${h1Lower} ${bodyLower}`,
    ) ||
      bodyLower.includes("cgi-sys/defaultwebpage.cgi")) &&
      text.length < 1500 &&
      isLowLinkPage)
  ) {
    return {
      code: "DEFAULT_SERVER_PAGE",
      category: "soft_error",
      title: "Halaman Default Web Server (Situs Belum Terkonfigurasi)",
      message:
        "Website hanya menampilkan halaman bawaan web server / panel hosting (Nginx/Apache/IIS/cPanel/Plesk) dan bukan konten portal resmi.",
      recommendation:
        "Periksa konfigurasi virtual host web server atau pastikan file aplikasi portal terpasang di direktori root yang benar.",
      severity: "high",
    };
  }

  if (/^index\s+of\s+\//i.test(title.trim()) || /^index\s+of\s+\//i.test(h1Text.trim())) {
    return {
      code: "DIRECTORY_LISTING",
      category: "soft_error",
      title: "Direktori Server Terbuka (Directory Listing / Index of)",
      message:
        "Halaman menampilkan daftar direktori file mentah server (Index of /) karena tidak ada file indeks atau fitur autoindex aktif.",
      recommendation:
        "Nonaktifkan directory listing (Options -Indexes / autoindex off) dan pastikan file index website tersedia.",
      severity: "high",
    };
  }

  if (
    text.length < 1800 &&
    (/account\s+suspended|this\s+account\s+has\s+been\s+suspended|website\s+suspended|domain\s+(?:has\s+)?expired|this\s+domain\s+name\s+has\s+expired|akun\s+ditangguhkan|bandwidth\s+limit\s+exceeded|resource\s+limit\s+is\s+reached/i.test(
      `${combinedHead} ${bodyLower}`,
    ) ||
      bodyLower.includes("cgi-sys/suspendedpage.cgi"))
  ) {
    return {
      code: "ACCOUNT_SUSPENDED",
      category: "soft_error",
      title: "Layanan Hosting Ditangguhkan / Domain Kedaluwarsa",
      message:
        "Website tidak dapat melayani konten karena akun hosting berstatus ditangguhkan (suspended), melewati batas kuota, atau masa berlaku domain habis.",
      recommendation:
        "Segera koordinasikan perpanjangan layanan hosting/domain atau konfirmasi dengan penyedia infrastruktur.",
      severity: "critical",
    };
  }

  if (
    text.length < 1500 &&
    (/^(?:500|502|503|504)\b|internal\s+server\s+error|bad\s+gateway|service\s+unavailable|gateway\s+time-?out/i.test(
      combinedHead,
    ))
  ) {
    return {
      code: "SERVER_FATAL_ERROR",
      category: "soft_error",
      title: "Halaman Eror Server (Soft 5xx pada HTTP 200)",
      message:
        "Server mengembalikan kode status HTTP 200 OK, tetapi judul/isi halaman menyatakan terjadinya error server (500/502/503/504).",
      recommendation:
        "Periksa status layanan aplikasi dan log error pada server target.",
      severity: "critical",
    };
  }

  if (
    text.length < 1500 &&
    links.length < 25 &&
    (/^(?:error\s*)?404(?:\s*[-–|:]|\s+not\s+found|\s+page\s+not\s+found|$)|^page\s+not\s+found$|^halaman\s+tidak\s+ditemukan$/i.test(
      title.trim(),
    ) ||
      /^(?:error\s*)?404\b|halaman\s+tidak\s+ditemukan|page\s+not\s+found/i.test(
        h1Text.trim(),
      ))
  ) {
    return {
      code: "SOFT_404",
      category: "soft_error",
      title: "Halaman Tidak Ditemukan (Soft 404 pada HTTP 200)",
      message:
        "Server mengembalikan status HTTP 200 OK, tetapi isi halaman menyatakan halaman tidak ditemukan (404 Not Found / Halaman Tidak Ditemukan).",
      recommendation:
        "Periksa URL tujuan dan konfigurasi penanganan halaman 404 pada CMS/web server agar mengembalikan status HTTP 404 yang semestinya.",
      severity: "high",
    };
  }

  if (
    text.length < 1200 &&
    (/(?:under|scheduled)\s+maintenance|site\s+is\s+under\s+construction|briefly\s+unavailable\s+for\s+scheduled\s+maintenance|sedang\s+dalam\s+(?:perbaikan|pemeliharaan|maintenance)|situs\s+dalam\s+perbaikan/i.test(
      `${combinedHead} ${bodyLower}`,
    ))
  ) {
    return {
      code: "SITE_MAINTENANCE",
      category: "soft_error",
      title: "Website Dalam Mode Pemeliharaan (Maintenance)",
      message:
        "Website sedang dalam masa pemeliharaan atau perbaikan sehingga konten utama belum dapat diakses.",
      recommendation:
        "Lakukan pemindaian ulang setelah masa pemeliharaan situs selesai.",
      severity: "medium",
    };
  }

  return null;
}

function validateAndParseHtml(html) {
  if (typeof html !== "string" || html.trim().length === 0) {
    return {
      ok: false,
      error: {
        code: "EMPTY_HTML",
        category: "html_error",
        title: "Halaman HTML Kosong (0 Karakter)",
        message:
          "Server mengembalikan respons sukses, tetapi isi dokumen HTML benar-benar kosong (tidak ada kode HTML maupun teks).",
        recommendation:
          "Periksa apakah skrip backend/CMS mengalami error senyap (blank white screen / PHP fatal error tanpa output) pada server target.",
        severity: "high",
      },
      warnings: [],
    };
  }

  const trimmed = html.trim();

  // Deteksi konten biner atau kerusakan encoding parah
  const nullBytes = (html.match(/\u0000/g) || []).length;
  const replacementChars = (html.match(/\uFFFD/g) || []).length;
  const controlChars = (html.match(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g) || []).length;
  if (
    nullBytes > 0 ||
    controlChars > 5 ||
    (replacementChars >= 3 && replacementChars / Math.max(1, trimmed.length) > 0.02)
  ) {
    return {
      ok: false,
      error: {
        code: "MALFORMED_HTML",
        subCode: "CORRUPTED_ENCODING",
        category: "html_error",
        title: "Struktur HTML Rusak / Data Biner Tidak Valid",
        message:
          "Respons halaman mengandung byte biner, null-byte, atau kerusakan encoding parah sehingga tidak dapat dibaca sebagai dokumen HTML yang valid.",
        recommendation:
          "Periksa header Content-Type, kompresi gzip/brotli, dan encoding karakter (UTF-8) pada server target.",
        severity: "high",
      },
      warnings: [],
    };
  }

  // Pastikan terdapat struktur tag HTML yang valid
  if (!/<[a-zA-Z!?][a-zA-Z0-9:-]*[\s>/]/.test(trimmed)) {
    return {
      ok: false,
      error: {
        code: "MALFORMED_HTML",
        subCode: "NO_HTML_TAGS",
        category: "html_error",
        title: "Dokumen Tidak Memiliki Struktur Tag HTML",
        message:
          "Server mengembalikan tipe konten HTML, tetapi isi respons tidak memuat elemen/tag HTML yang valid (kemungkinan teks mentah, JSON, atau pesan error tidak terformat).",
        recommendation:
          "Periksa output endpoint atau file index pada server web target.",
        severity: "high",
      },
      warnings: [],
    };
  }

  // Deteksi tag pembuka krusial yang tidak ditutup sehingga memakan seluruh DOM
  if (hasUnclosedBlockTag(trimmed, "script")) {
    return {
      ok: false,
      error: {
        code: "MALFORMED_HTML",
        subCode: "UNCLOSED_SCRIPT_TAG",
        category: "html_error",
        title: "Struktur HTML Rusak (Tag <script> Tidak Tertutup)",
        message:
          "Ditemukan tag <script> tanpa penutup </script>, sehingga seluruh sisa struktur HTML halaman rusak dan tidak dapat diurai.",
        recommendation:
          "Perbaiki markup HTML atau periksa indikasi injeksi skrip yang terpotong pada template situs.",
        severity: "high",
      },
      warnings: [],
    };
  }

  if (hasUnclosedBlockTag(trimmed, "style")) {
    return {
      ok: false,
      error: {
        code: "MALFORMED_HTML",
        subCode: "UNCLOSED_STYLE_TAG",
        category: "html_error",
        title: "Struktur HTML Rusak (Tag <style> Tidak Tertutup)",
        message:
          "Ditemukan tag <style> tanpa penutup </style>, sehingga seluruh elemen konten HTML berikutnya terabaikan dan struktur DOM rusak.",
        recommendation:
          "Perbaiki penutupan tag <style> pada kode HTML/template situs target.",
        severity: "high",
      },
      warnings: [],
    };
  }

  let $;
  let dom;
  try {
    $ = cheerio.load(html);
    dom = extractParsedDom($);
  } catch {
    return {
      ok: false,
      error: {
        code: "MALFORMED_HTML",
        subCode: "PARSER_EXCEPTION",
        category: "html_error",
        title: "Struktur HTML Gagal Diurai (Parse Error)",
        message:
          "Parser HTML gagal memproses struktur dokumen karena markup rusak parah.",
        recommendation:
          "Periksa validitas markup HTML dari URL target.",
        severity: "high",
      },
      warnings: [],
    };
  }

  // Cek komentar HTML tidak tertutup yang menelan konten body
  if (hasUnclosedComment(trimmed) && dom.text.length === 0 && dom.links.length === 0) {
    return {
      ok: false,
      error: {
        code: "MALFORMED_HTML",
        subCode: "UNCLOSED_HTML_COMMENT",
        category: "html_error",
        title: "Struktur HTML Rusak (Komentar HTML Tidak Tertutup)",
        message:
          "Ditemukan pembuka komentar <!-- tanpa penutup --> sehingga seluruh isi halaman tersembunyi/rusak.",
        recommendation:
          "Perbaiki tag komentar HTML pada template atau kode halaman situs target.",
        severity: "high",
      },
      warnings: [],
    };
  }

  // Cek dokumen HTML yang terpotong di tengah transmisi / tag tak tertutup di akhir dokumen
  const hasHtmlOpen = /<html\b/i.test(trimmed);
  const hasBodyOpen = /<body\b/i.test(trimmed);
  const hasHtmlClose = /<\/html\s*>/i.test(trimmed);
  const hasBodyClose = /<\/body\s*>/i.test(trimmed);
  const endsMidTag = /<[a-zA-Z][^>]*$/.test(trimmed);

  if (
    endsMidTag ||
    (hasHtmlOpen && hasBodyOpen && !hasHtmlClose && !hasBodyClose && dom.text.length === 0)
  ) {
    return {
      ok: false,
      error: {
        code: "MALFORMED_HTML",
        subCode: "TRUNCATED_HTML",
        category: "html_error",
        title: "Struktur HTML Terpotong / Tidak Lengkap",
        message:
          "Dokumen HTML terputus sebelum tag penutup selesai dikirim server, menyebabkan struktur halaman rusak/tidak utuh.",
        recommendation:
          "Periksa apakah terjadi PHP/backend timeout, batas memori server habis, atau gangguan koneksi saat mengirim halaman.",
        severity: "high",
      },
      warnings: [],
    };
  }

  // Cek struktur HTML kosong (tidak ada title, tidak ada teks, tidak ada link, tidak ada media/form/meta-refresh)
  const isCompletelyEmptyDom =
    dom.title.length === 0 &&
    dom.text.length === 0 &&
    dom.links.length === 0 &&
    dom.mediaOrFormCount === 0 &&
    dom.metaRefreshTargets.length === 0;

  if (isCompletelyEmptyDom) {
    const isSpaOrJsOnly = dom.hasSpaRoot || dom.scriptCount > 0 || dom.noscriptText.length > 0;
    return {
      ok: false,
      error: {
        code: "EMPTY_HTML",
        subCode: isSpaOrJsOnly ? "EMPTY_JS_SHELL" : "EMPTY_BODY",
        category: "html_error",
        title: isSpaOrJsOnly
          ? "Halaman HTML Kosong / Memerlukan Render JavaScript"
          : "Struktur Halaman HTML Kosong",
        message: isSpaOrJsOnly
          ? "Dokumen HTML tidak memuat konten teks maupun tautan statis (hanya kerangka JavaScript/SPA kosong atau pesan aktifkan JavaScript), sehingga konten halaman tidak dapat terbaca."
          : "Dokumen HTML berhasil dimuat (HTTP 200), tetapi tidak memiliki judul (<title>), teks konten, maupun tautan sama sekali.",
        recommendation:
          "Periksa apakah website mengalami blank page (white screen) atau membutuhkan eksekusi JavaScript penuh untuk menampilkan isi.",
        severity: "high",
      },
      warnings: [],
    };
  }

  // Deteksi halaman kendala lunak (Soft 404, Database Error, PHP Fatal Error, Maintenance, Suspended, Default Page, Directory Listing)
  const softObstacle = detectSoftObstaclePage(dom);
  if (softObstacle) {
    return {
      ok: false,
      title: dom.title,
      text: dom.text,
      links: dom.links,
      metaRefreshTargets: dom.metaRefreshTargets,
      error: softObstacle,
      warnings: [],
    };
  }

  const warnings = [...collectBackendWarnings(dom)];
  if (dom.metaRefreshTargets.length > 0) {
    warnings.push({
      code: "META_REFRESH_REDIRECT",
      title: "Pengalihan Otomatis Meta Refresh Terdeteksi",
      message: `Halaman memiliki tag <meta http-equiv="refresh"> yang mengarahkan pengunjung secara otomatis ke: ${dom.metaRefreshTargets.join(", ")}.`,
      targets: dom.metaRefreshTargets,
      severity: "medium",
    });
  }

  return {
    ok: true,
    title: dom.title,
    text: dom.text,
    links: dom.links,
    metaRefreshTargets: dom.metaRefreshTargets,
    error: null,
    warnings,
  };
}

module.exports = {
  parseHtml,
  validateAndParseHtml,
};
