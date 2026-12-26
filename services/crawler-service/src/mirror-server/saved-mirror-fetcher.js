const fs = require("node:fs");
const path = require("node:path");
const {
  DEFAULT_MIRROR_HTML_DIR,
  buildSavedRouteMap,
} = require("./mirror-fs");

/**
 * Pemetaan alias subdomain *.sumbawakab.go.id terhadap nama folder di mirror-html/.
 * Urutan array menentukan prioritas apabila lebih dari satu folder tersedia
 * (mis. bpkad memprioritaskan folder 'bkad' yang berisi beranda resmi BKAD).
 */
const SUBDOMAIN_MIRROR_ALIASES = Object.freeze({
  "": ["portal"],
  www: ["portal"],
  setda: ["setda"],
  diskominfotik: ["diskominfotik"],
  kominfo: ["diskominfotik"],
  kominfosandi: ["diskominfotik"],
  bappeda: ["bappeda"],
  dikes: ["dikes"],
  dinkes: ["dikes"],
  dikbud: ["dikbud", "disdikbud"],
  disdikbud: ["disdikbud", "dikbud"],
  "web.disdikbud": ["disdikbud", "dikbud"],
  dinsos: ["dinsos", "disos"],
  disos: ["disos", "dinsos"],
  pupr: ["pupr"],
  dprkp: ["dprkp", "prkp"],
  prkp: ["prkp", "dprkp"],
  dishub: ["dishub"],
  dlh: ["dlh", "dinaslh"],
  dinaslh: ["dinaslh", "dlh"],
  disdukcapil: ["disdukcapil", "dukcapil"],
  dukcapil: ["dukcapil", "disdukcapil"],
  dpmd: ["dpmd"],
  dp2kbp3a: ["dp2kbp3a"],
  dkp: ["dkp", "disketapang"],
  disketapang: ["disketapang", "dkp"],
  pertanian: ["pertanian", "distani"],
  distani: ["distani", "pertanian"],
  dkp2: ["dkp2", "dislutkan"],
  dislutkan: ["dislutkan", "dkp2"],
  disnakertrans: ["disnakertrans"],
  diskoperindag: ["diskoperindag", "dkukmindag"],
  dkukmindag: ["dkukmindag", "diskoperindag"],
  dpmptsp: ["dpmptsp", "pmptsp"],
  pmptsp: ["pmptsp", "dpmptsp"],
  dispopar: ["dispopar", "disporapar"],
  disporapar: ["disporapar", "dispopar"],
  disperpusip: ["disperpusip", "dispussip"],
  dispussip: ["dispussip", "disperpusip"],
  bkpsdm: ["bkpsdm"],
  bpkad: ["bkad", "bpkad"],
  bkad: ["bkad", "bpkad"],
  bapenda: ["bapenda"],
  bpbd: ["bpbd"],
  kesbangpol: ["kesbangpol"],
  satpolpp: ["satpolpp"],
  inspektorat: ["inspektorat"],
  setwan: ["setwan"],
  rsud: ["rsud"],
  kecsumbawa: ["kecsumbawa", "kec-sumbawa"],
  "kec-sumbawa": ["kec-sumbawa", "kecsumbawa"],
  ukpbj: ["ukpbj"],
  damkar: ["damkar"],
  disnakkeswan: ["disnakkeswan"],
  "upt-lablh": ["upt-lablh"],
  ppid: ["ppid"],
  satudata: ["satudata"],
  ildis: ["ildis"],
  jdih: ["jdih", "ildis"],
  "web-pd": ["web-pd"],
  devapp: ["devapp"],
});

function normalizeRoutePath(pathname) {
  if (!pathname || pathname === "/") return "/";
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    decoded = pathname;
  }
  const cleaned = decoded.replace(/\/+$/, "");
  return cleaned || "/";
}

function isSumbawaKabHostname(hostname) {
  if (!hostname) return false;
  const host = String(hostname).trim().toLowerCase().replace(/\.$/, "");
  return host === "sumbawakab.go.id" || host.endsWith(".sumbawakab.go.id");
}

function extractSumbawaSubdomain(hostname) {
  const host = String(hostname || "").trim().toLowerCase().replace(/\.$/, "");
  if (host === "sumbawakab.go.id") return "";
  if (host.endsWith(".sumbawakab.go.id")) {
    return host.slice(0, -".sumbawakab.go.id".length);
  }
  return null;
}

function getCandidateMirrorSlugs(hostname) {
  const sub = extractSumbawaSubdomain(hostname);
  if (sub === null) return [];

  if (Object.hasOwn(SUBDOMAIN_MIRROR_ALIASES, sub)) {
    return [...SUBDOMAIN_MIRROR_ALIASES[sub]];
  }

  const strippedWww = sub.replace(/^www\./, "");
  if (Object.hasOwn(SUBDOMAIN_MIRROR_ALIASES, strippedWww)) {
    return [...SUBDOMAIN_MIRROR_ALIASES[strippedWww]];
  }

  const firstLabel = strippedWww.split(".")[0];
  const candidates = [];
  if (strippedWww) candidates.push(strippedWww);
  if (firstLabel && !candidates.includes(firstLabel)) {
    candidates.push(firstLabel);
  }
  return candidates;
}

/**
 * Mencari folder mirror-html yang cocok untuk sebuah host *.sumbawakab.go.id.
 */
function resolveSavedMirrorForHost(hostname, mirrorHtmlDir = DEFAULT_MIRROR_HTML_DIR) {
  if (!isSumbawaKabHostname(hostname)) {
    return { matched: false };
  }

  const candidates = getCandidateMirrorSlugs(hostname);
  const primarySlug = candidates[0] || "portal";

  for (const slug of candidates) {
    const siteDir = path.join(mirrorHtmlDir, slug);
    const routeMap = buildSavedRouteMap(siteDir);
    if (routeMap && routeMap.size > 0) {
      return {
        matched: true,
        hasSavedPages: true,
        slug,
        primarySlug,
        siteDir,
        routeMap,
      };
    }
  }

  return {
    matched: true,
    hasSavedPages: false,
    slug: primarySlug,
    primarySlug,
    siteDir: path.join(mirrorHtmlDir, primarySlug),
    routeMap: null,
  };
}

/**
 * Memeriksa apakah suatu URL *.sumbawakab.go.id memiliki berkas HTML tersimpan
 * pada folder mirror-html untuk jalur (pathname) tersebut.
 */
function hasSavedMirrorRoute(urlString, mirrorHtmlDir = DEFAULT_MIRROR_HTML_DIR) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return false;
  }

  const resolved = resolveSavedMirrorForHost(parsed.hostname, mirrorHtmlDir);
  if (!resolved.matched || !resolved.hasSavedPages || !resolved.routeMap) {
    return false;
  }

  const normalizedPath = normalizeRoutePath(parsed.pathname);
  return resolved.routeMap.has(normalizedPath);
}

/**
 * Membuat error terstruktur ketika halaman Save Page lokal belum tersedia.
 */
function createSavedPageNotFoundError(urlString, resolved, normalizedPath = "/") {
  const folderHint = `mirror-html/${resolved.slug}/`;
  const isRoot = normalizedPath === "/";
  return {
    code: "SAVED_PAGE_NOT_FOUND",
    httpStatus: 404,
    category: "content_error",
    title: "Halaman Save Page Lokal Belum Tersedia",
    message: isRoot
      ? `Berkas Save Page (.html) untuk ${urlString} belum disimpan di folder ${folderHint}.`
      : `Sub-halaman "${normalizedPath}" pada ${urlString} belum disimpan di folder ${folderHint}.`,
    recommendation: `Buka ${urlString} di browser lalu simpan halaman (Ctrl+S -> Webpage, Complete) ke folder services/crawler-service/${folderHint}.`,
    severity: "medium",
    mirrorFolder: folderHint,
  };
}

/**
 * Membaca halaman HTML atau robots.txt dari folder mirror-html untuk URL *.sumbawakab.go.id.
 * Mengembalikan null apabila URL bukan target sumbawakab.go.id (lanjutkan fetch HTTP normal).
 */
function readLocalSavedMirrorResponse(urlString, mirrorHtmlDir = DEFAULT_MIRROR_HTML_DIR) {
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return null;
  }

  const resolved = resolveSavedMirrorForHost(parsed.hostname, mirrorHtmlDir);
  if (!resolved.matched) {
    return null;
  }

  const normalizedPath = normalizeRoutePath(parsed.pathname);

  // Permintaan /robots.txt pada mode Save Page lokal:
  // izinkan perayapan agar halaman utama bisa langsung dibaca (atau melaporkan SAVED_PAGE_NOT_FOUND secara jelas).
  if (normalizedPath === "/robots.txt") {
    const customRobotsPath = path.join(resolved.siteDir, "robots.txt");
    let body = "User-agent: *\nAllow: /\n";
    if (fs.existsSync(customRobotsPath) && fs.statSync(customRobotsPath).isFile()) {
      body = fs.readFileSync(customRobotsPath, "utf8");
    }
    return {
      ok: true,
      status: 200,
      contentType: "text/plain; charset=utf-8",
      body,
      finalUrl: parsed.href,
      headers: new Headers({
        "content-type": "text/plain; charset=utf-8",
        "x-mirror-source": "local-saved-page",
      }),
      redirectTrail: [parsed.href],
      downgradedFromHttps: false,
      sslWarning: null,
      responseTimeMs: 1,
      crawlSource: "local_saved_page",
      savedPageFile: `${resolved.slug}/robots.txt`,
    };
  }

  if (!resolved.hasSavedPages || !resolved.routeMap) {
    return {
      ok: false,
      status: 404,
      contentType: "text/html; charset=utf-8",
      body: "",
      finalUrl: parsed.href,
      headers: new Headers({ "x-mirror-source": "local-saved-page-missing" }),
      redirectTrail: [parsed.href],
      downgradedFromHttps: false,
      sslWarning: null,
      responseTimeMs: 1,
      crawlSource: "local_saved_page",
      error: createSavedPageNotFoundError(parsed.href, resolved, normalizedPath),
    };
  }

  const matchedFile = resolved.routeMap.get(normalizedPath);
  if (!matchedFile || !fs.existsSync(matchedFile)) {
    return {
      ok: false,
      status: 404,
      contentType: "text/html; charset=utf-8",
      body: "",
      finalUrl: parsed.href,
      headers: new Headers({ "x-mirror-source": "local-saved-page-missing" }),
      redirectTrail: [parsed.href],
      downgradedFromHttps: false,
      sslWarning: null,
      responseTimeMs: 1,
      crawlSource: "local_saved_page",
      error: createSavedPageNotFoundError(parsed.href, resolved, normalizedPath),
    };
  }

  const html = fs.readFileSync(matchedFile, "utf8");
  const relativeFile = path
    .relative(mirrorHtmlDir, matchedFile)
    .split(path.sep)
    .join("/");

  return {
    ok: true,
    status: 200,
    contentType: "text/html; charset=utf-8",
    body: html,
    finalUrl: parsed.href,
    headers: new Headers({
      "content-type": "text/html; charset=utf-8",
      "x-mirror-source": "local-saved-page",
      "x-mirror-file": relativeFile,
    }),
    redirectTrail: [parsed.href],
    downgradedFromHttps: false,
    sslWarning: null,
    responseTimeMs: 1,
    crawlSource: "local_saved_page",
    savedPageFile: relativeFile,
  };
}

module.exports = {
  SUBDOMAIN_MIRROR_ALIASES,
  createSavedPageNotFoundError,
  extractSumbawaSubdomain,
  getCandidateMirrorSlugs,
  hasSavedMirrorRoute,
  isSumbawaKabHostname,
  readLocalSavedMirrorResponse,
  resolveSavedMirrorForHost,
};
