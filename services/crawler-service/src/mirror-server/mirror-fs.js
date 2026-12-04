const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_MIRROR_HTML_DIR = path.resolve(__dirname, "../../mirror-html");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".eot": "application/vnd.ms-fontobject",
};

function getMimeType(filePath) {
  const lower = filePath.toLowerCase();
  const base = path.basename(lower);
  if (lower.endsWith(".js.download")) {
    return "application/javascript; charset=utf-8";
  }
  if (lower.endsWith(".css.download") || base === "css2" || base === "css") {
    return "text/css; charset=utf-8";
  }
  const ext = path.extname(lower);
  return MIME_TYPES[ext] || "application/octet-stream";
}

function normalizeRoutePath(pathname) {
  if (!pathname || pathname === "/") return "/";
  const cleaned = pathname.replace(/\/+$/, "");
  return cleaned || "/";
}

function resolveSafePath(rootDir, requestPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(requestPathname);
  } catch {
    return null;
  }

  // Tolak null byte atau upaya traversal eksplisit
  if (decoded.includes("\0")) return null;

  const relative = decoded.replace(/^\/+/, "");
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, relative);

  if (
    resolvedTarget !== resolvedRoot &&
    !resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)
  ) {
    return null;
  }

  return resolvedTarget;
}

function extractSavedFromPathname(htmlContent) {
  const headSlice = htmlContent.slice(0, 2048);
  const match = headSlice.match(
    /<!--\s*saved from url=\(\d+\)\s*([^\s>]+)\s*-->/i,
  );
  if (!match) return null;

  try {
    const parsed = new URL(match[1]);
    return normalizeRoutePath(parsed.pathname);
  } catch {
    return null;
  }
}

function collectSavedHtmlFiles(siteDir, maxDepth = 2) {
  const found = [];

  function walk(currentDir, depth) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        // Lewati folder aset '_files' buatan Chrome Save Page Complete
        if (entry.name.toLowerCase().endsWith("_files")) {
          continue;
        }
        if (depth < maxDepth) {
          walk(path.join(currentDir, entry.name), depth + 1);
        }
        continue;
      }

      if (entry.isFile() && /\.(html?|HTM?)$/i.test(entry.name)) {
        found.push(path.join(currentDir, entry.name));
      }
    }
  }

  walk(siteDir, 0);
  found.sort();
  return found;
}

function buildSavedRouteMap(siteDir) {
  if (!fs.existsSync(siteDir)) {
    return null;
  }

  const htmlFiles = collectSavedHtmlFiles(siteDir);
  if (htmlFiles.length === 0) {
    return null;
  }

  const routeMap = new Map();
  const homeAliases = new Set(["index.html", "index.htm", "beranda.html", "home.html"]);

  // Prioritas 1: Pemetaan dari header komentar Chrome '<!-- saved from url=(...) -->'
  for (const filePath of htmlFiles) {
    try {
      const fd = fs.openSync(filePath, "r");
      const buffer = Buffer.alloc(2048);
      const bytesRead = fs.readSync(fd, buffer, 0, 2048, 0);
      fs.closeSync(fd);
      const savedPath = extractSavedFromPathname(buffer.toString("utf8", 0, bytesRead));
      if (savedPath && !routeMap.has(savedPath)) {
        routeMap.set(savedPath, filePath);
      }
    } catch {
      // Abaikan berkas yang gagal dibaca headernya
    }
  }

  // Prioritas 2: Pemetaan berdasarkan nama berkas dan struktur folder
  for (const filePath of htmlFiles) {
    const rel = path.relative(siteDir, filePath).split(path.sep).join("/");
    const lowerBase = path.basename(filePath).toLowerCase();

    // Akses langsung pakai nama file aslinya (berguna jika Save Page Complete memakai nama relatif)
    const directPath = normalizeRoutePath(`/${rel}`);
    if (!routeMap.has(directPath)) {
      routeMap.set(directPath, filePath);
    }

    if (homeAliases.has(lowerBase)) {
      const dirPart = path.dirname(rel);
      const dirRoute = dirPart === "." ? "/" : normalizeRoutePath(`/${dirPart}`);
      if (!routeMap.has(dirRoute)) {
        routeMap.set(dirRoute, filePath);
      }
    } else {
      const withoutExt = normalizeRoutePath(`/${rel.replace(/\.(html?|HTM?)$/i, "")}`);
      if (!routeMap.has(withoutExt)) {
        routeMap.set(withoutExt, filePath);
      }
    }
  }

  // Pastikan route '/' selalu terisi bila ada minimal 1 HTML tersimpan
  if (!routeMap.has("/")) {
    routeMap.set("/", htmlFiles[0]);
  }

  return routeMap;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function rewriteMirrorHtmlLinks(html, officialUrl) {
  if (!officialUrl) return html;

  let host;
  try {
    host = new URL(officialUrl).hostname.replace(/^www\./i, "");
  } catch {
    return html;
  }

  const hostPattern = escapeRegExp(host);
  // Hanya ubah tautan navigasi (a, area, form) yang mengarah ke domain OPD bersangkutan
  // agar tetap merayap di localhost tanpa merusak URL CDN aset eksternal (img/link/script).
  const attrRegex = new RegExp(
    `(<(?:a|area|form)\\b[^>]*?\\b(?:href|action)\\s*=\\s*)(["'])https?:\\/\\/(?:www\\.)?${hostPattern}([/?#][^"']*)?\\2`,
    "gi",
  );

  return html.replace(attrRegex, (_full, prefix, quote, rawSuffix) => {
    const localPath = !rawSuffix
      ? "/"
      : rawSuffix.startsWith("/")
        ? rawSuffix
        : `/${rawSuffix}`;
    return `${prefix}${quote}${localPath}${quote}`;
  });
}

function findStaticAssetInSavedDir(siteDir, requestPathname) {
  const directTarget = resolveSafePath(siteDir, requestPathname);
  if (directTarget && fs.existsSync(directTarget)) {
    const stat = fs.statSync(directTarget);
    if (stat.isFile()) {
      return directTarget;
    }
  }

  // Jika browser mengakses sub-route (misal /berita/artikel) lalu meminta ./Nama_files/style.css,
  // browser mengirim /berita/Nama_files/style.css; cek juga /Nama_files/style.css di root OPD.
  const filesMarker = "_files/";
  const markerIndex = requestPathname.toLowerCase().indexOf(filesMarker);
  if (markerIndex !== -1) {
    const lastSlashBefore = requestPathname.lastIndexOf("/", markerIndex);
    if (lastSlashBefore > 0) {
      const rootAssetPath = requestPathname.slice(lastSlashBefore);
      const fallbackTarget = resolveSafePath(siteDir, rootAssetPath);
      if (fallbackTarget && fs.existsSync(fallbackTarget)) {
        const stat = fs.statSync(fallbackTarget);
        if (stat.isFile()) {
          return fallbackTarget;
        }
      }
    }
  }

  return null;
}

function tryServeSavedSiteRequest(siteDir, requestPathname, port, officialUrl) {
  if (!fs.existsSync(siteDir)) {
    return null;
  }

  const routeMap = buildSavedRouteMap(siteDir);
  if (!routeMap) {
    return null;
  }

  let decodedPathname = requestPathname;
  try {
    decodedPathname = decodeURIComponent(requestPathname);
  } catch {
    decodedPathname = requestPathname;
  }
  const normalizedPath = normalizeRoutePath(decodedPathname);

  function serveHtmlFile(filePath) {
    const rawHtml = fs.readFileSync(filePath, "utf8");
    return {
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: rewriteMirrorHtmlLinks(rawHtml, officialUrl),
    };
  }

  // Khusus robots.txt: gunakan file lokal jika ada, selainnya generate otomatis
  if (normalizedPath === "/robots.txt") {
    const customRobots = resolveSafePath(siteDir, "/robots.txt");
    if (customRobots && fs.existsSync(customRobots) && fs.statSync(customRobots).isFile()) {
      return {
        status: 200,
        contentType: "text/plain; charset=utf-8",
        body: fs.readFileSync(customRobots),
      };
    }
    return {
      status: 200,
      contentType: "text/plain; charset=utf-8",
      body: `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /private\nSitemap: http://127.0.0.1:${port}/sitemap.xml\n`,
    };
  }

  // Khusus sitemap.xml: gunakan file lokal jika ada, selainnya generate dari halaman tersimpan
  if (normalizedPath === "/sitemap.xml") {
    const customSitemap = resolveSafePath(siteDir, "/sitemap.xml");
    if (customSitemap && fs.existsSync(customSitemap) && fs.statSync(customSitemap).isFile()) {
      return {
        status: 200,
        contentType: "application/xml; charset=utf-8",
        body: fs.readFileSync(customSitemap),
      };
    }
    const urls = [...routeMap.keys()]
      .filter((r) => !/\.(html?|HTM?)$/i.test(r))
      .map((r) => `  <url><loc>http://127.0.0.1:${port}${r}</loc></url>`)
      .join("\n");
    return {
      status: 200,
      contentType: "application/xml; charset=utf-8",
      body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    };
  }

  // 1. Cek apakah request merujuk aset statis (CSS, JS, gambar, font) atau berkas HTML langsung
  const assetPath = findStaticAssetInSavedDir(siteDir, requestPathname);
  if (assetPath) {
    const ext = path.extname(assetPath).toLowerCase();
    if (ext === ".html" || ext === ".htm") {
      return serveHtmlFile(assetPath);
    }
    return {
      status: 200,
      contentType: getMimeType(assetPath),
      body: fs.readFileSync(assetPath),
    };
  }

  // 1b. Arahkan berkas font FontAwesome ke CDN bila tidak tersimpan lokal oleh Save Page Complete
  const fontMatch = requestPathname.match(/^\/webfonts\/(fa-[a-z0-9-]+\.(?:woff2?|ttf))$/i);
  if (fontMatch) {
    return {
      status: 302,
      location: `https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/webfonts/${fontMatch[1]}`,
      contentType: "text/plain; charset=utf-8",
      body: "",
    };
  }

  // 2. Cek apakah route HTML dipetakan (dari filename atau header 'saved from url')
  const matchedHtmlFile = routeMap.get(normalizedPath);
  if (matchedHtmlFile && fs.existsSync(matchedHtmlFile)) {
    return serveHtmlFile(matchedHtmlFile);
  }

  // 3. Fallback ramah untuk menu standar OPD jika sub-halaman belum disimpan manual
  const fallbackTemplate = getFallbackTemplatePath(normalizedPath);
  if (fallbackTemplate) {
    return {
      notSavedFallbackTemplate: fallbackTemplate,
      requestedPath: normalizedPath,
    };
  }

  const safePathText = normalizedPath
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Folder mirror-html memiliki halaman asli, namun URL ini tidak dikenal/tidak ada -> 404
  return {
    status: 404,
    contentType: "text/html; charset=utf-8",
    body: `<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"><title>404 Halaman Belum Disimpan di Mirror</title></head>
<body style="font-family: sans-serif; text-align: center; padding: 50px;">
  <h1>404 - Halaman Belum Disimpan</h1>
  <p>Jalur <code>${safePathText}</code> belum disimpan di folder <code>mirror-html</code> untuk situs ini.</p>
  <p><a href="/">Kembali ke Beranda Mirror</a></p>
</body>
</html>`,
  };
}

function getFallbackTemplatePath(normalizedPath) {
  const lower = normalizedPath.toLowerCase();
  if (
    lower === "/profil" ||
    lower === "/tentang-kami" ||
    lower === "/visi-misi" ||
    lower === "/struktur-organisasi" ||
    lower === "/tugas-fungsi" ||
    lower === "/bidang"
  ) {
    return "/profil";
  }
  if (lower === "/layanan" || lower.startsWith("/dokumen/")) {
    return "/layanan";
  }
  if (
    lower === "/berita" ||
    lower === "/agenda" ||
    lower === "/galeri" ||
    lower.startsWith("/berita/")
  ) {
    return "/berita";
  }
  if (lower === "/kontak") {
    return "/kontak";
  }
  return null;
}

function ensureMirrorDirectories(opdSites, baseDir = DEFAULT_MIRROR_HTML_DIR) {
  fs.mkdirSync(baseDir, { recursive: true });
  fs.mkdirSync(path.join(baseDir, "portal"), { recursive: true });
  for (const opd of opdSites) {
    fs.mkdirSync(path.join(baseDir, opd.slug), { recursive: true });
  }
}

module.exports = {
  DEFAULT_MIRROR_HTML_DIR,
  buildSavedRouteMap,
  ensureMirrorDirectories,
  extractSavedFromPathname,
  getFallbackTemplatePath,
  resolveSafePath,
  rewriteMirrorHtmlLinks,
  tryServeSavedSiteRequest,
};
