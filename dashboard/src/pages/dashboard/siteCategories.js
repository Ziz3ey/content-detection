/**
 * siteCategories.js
 * Logika murni untuk mengelompokkan situs pemantauan ke dalam 3 kategori utama:
 * - sumbawakab : Situs resmi Pemkab Sumbawa (*.sumbawakab.go.id)
 * - external   : Situs publik di luar domain sumbawakab.go.id
 * - local      : Web uji lokal (127.0.0.1, localhost, *.local, IP jaringan lokal)
 */

export const SITE_CATEGORY_IDS = {
  SUMBAWAKAB: "sumbawakab",
  EXTERNAL: "external",
  LOCAL: "local",
  ALL: "all",
};

export const SITE_CATEGORY_ORDER = [
  SITE_CATEGORY_IDS.SUMBAWAKAB,
  SITE_CATEGORY_IDS.EXTERNAL,
  SITE_CATEGORY_IDS.LOCAL,
  SITE_CATEGORY_IDS.ALL,
];

export const SITE_CATEGORY_META = {
  [SITE_CATEGORY_IDS.SUMBAWAKAB]: {
    id: SITE_CATEGORY_IDS.SUMBAWAKAB,
    label: "Pemkab Sumbawa",
    shortLabel: "Pemkab Sumbawa",
    description:
      "Situs resmi OPD dan instansi Pemerintah Kabupaten Sumbawa (*.sumbawakab.go.id).",
    badgeTone: "success",
  },
  [SITE_CATEGORY_IDS.EXTERNAL]: {
    id: SITE_CATEGORY_IDS.EXTERNAL,
    label: "Situs di Luar",
    shortLabel: "Situs di Luar",
    description:
      "Situs publik instansi dan portal lain di luar domain sumbawakab.go.id.",
    badgeTone: "info",
  },
  [SITE_CATEGORY_IDS.LOCAL]: {
    id: SITE_CATEGORY_IDS.LOCAL,
    label: "Web Uji Lokal",
    shortLabel: "Web Uji Lokal",
    description:
      "Halaman sampel dan server web uji lokal (127.0.0.1, localhost, atau jaringan lokal).",
    badgeTone: "warning",
  },
  [SITE_CATEGORY_IDS.ALL]: {
    id: SITE_CATEGORY_IDS.ALL,
    label: "Semua",
    shortLabel: "Semua",
    description:
      "Menampilkan seluruh situs terdaftar dari semua kategori pemantauan.",
    badgeTone: "neutral",
  },
};

const IPV4_LOOPBACK_RE = /^127(?:\.\d{1,3}){3}$/;
const IPV4_PRIVATE_10_RE = /^10(?:\.\d{1,3}){3}$/;
const IPV4_PRIVATE_192_RE = /^192\.168(?:\.\d{1,3}){2}$/;
const IPV4_PRIVATE_172_RE = /^172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2}$/;

/**
 * Mengekstrak hostname ternormalisasi (lowercase, tanpa bracket IPv6)
 * dari objek situs atau string URL.
 */
export function extractSiteHostname(siteOrUrl) {
  const rawUrl =
    typeof siteOrUrl === "string"
      ? siteOrUrl
      : siteOrUrl?.url || siteOrUrl?.allowedHost || "";
  const fallbackHost =
    typeof siteOrUrl === "object" && siteOrUrl?.allowedHost
      ? String(siteOrUrl.allowedHost).trim().toLowerCase()
      : "";

  const candidate = String(rawUrl || "").trim();
  if (candidate) {
    try {
      const normalized = /^https?:\/\//i.test(candidate)
        ? candidate
        : `http://${candidate}`;
      const parsed = new URL(normalized);
      if (parsed.hostname) {
        return parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
      }
    } catch {
      // Lanjut ke fallback allowedHost
    }
  }

  return fallbackHost.replace(/^\[|\]$/g, "");
}

/**
 * Memeriksa apakah hostname termasuk lingkungan web uji lokal.
 */
export function isLocalTestHost(hostname) {
  if (!hostname) return false;
  const host = String(hostname).trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return false;

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::1" ||
    host === "0.0.0.0"
  ) {
    return true;
  }

  return (
    IPV4_LOOPBACK_RE.test(host) ||
    IPV4_PRIVATE_10_RE.test(host) ||
    IPV4_PRIVATE_192_RE.test(host) ||
    IPV4_PRIVATE_172_RE.test(host)
  );
}

/**
 * Memeriksa apakah hostname berada di bawah domain resmi sumbawakab.go.id.
 */
export function isSumbawaKabHost(hostname) {
  if (!hostname) return false;
  const host = String(hostname).trim().toLowerCase().replace(/\.$/, "");
  return host === "sumbawakab.go.id" || host.endsWith(".sumbawakab.go.id");
}

/**
 * Mengklasifikasikan sebuah situs (atau URL) ke dalam:
 * "sumbawakab" | "local" | "external"
 */
export function classifySiteCategory(siteOrUrl) {
  const host = extractSiteHostname(siteOrUrl);
  if (isLocalTestHost(host)) {
    return SITE_CATEGORY_IDS.LOCAL;
  }
  if (isSumbawaKabHost(host)) {
    return SITE_CATEGORY_IDS.SUMBAWAKAB;
  }
  return SITE_CATEGORY_IDS.EXTERNAL;
}

/**
 * Menghitung jumlah situs pada setiap kategori.
 */
export function countSitesByCategory(sites = []) {
  const counts = {
    [SITE_CATEGORY_IDS.SUMBAWAKAB]: 0,
    [SITE_CATEGORY_IDS.EXTERNAL]: 0,
    [SITE_CATEGORY_IDS.LOCAL]: 0,
    [SITE_CATEGORY_IDS.ALL]: 0,
  };

  for (const site of sites) {
    if (!site) continue;
    const category = classifySiteCategory(site);
    counts[category] = (counts[category] || 0) + 1;
    counts[SITE_CATEGORY_IDS.ALL] += 1;
  }

  return counts;
}

/**
 * Memformat alamat tampilan situs pada tabel agar URL uji lokal (dengan port/path)
 * maupun situs ber-path tetap mudah dibedakan satu sama lain.
 */
export function formatSiteDisplayAddress(site) {
  if (!site) return "—";
  const category = classifySiteCategory(site);

  if (site.url) {
    try {
      const parsed = new URL(site.url);
      const hasNonDefaultPath = Boolean(parsed.pathname && parsed.pathname !== "/");
      const hasSearch = Boolean(parsed.search);

      if (category === SITE_CATEGORY_IDS.LOCAL) {
        return `${parsed.host}${hasNonDefaultPath ? parsed.pathname : ""}${parsed.search}`;
      }
      if (hasNonDefaultPath || hasSearch) {
        return `${parsed.host}${parsed.pathname}${parsed.search}`;
      }
      return site.allowedHost || parsed.hostname;
    } catch {
      // Fallback ke allowedHost / url mentah
    }
  }

  return site.allowedHost || site.url || "—";
}
