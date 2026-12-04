/**
 * siteStatus.js
 * Logika murni untuk menghitung status pemantauan situs terdaftar berdasarkan
 * pemindaian terbaru pada riwayat yang dimuat.
 */

/**
 * Normalisasi URL atau host string untuk perbandingan yang tahan huruf besar/kecil,
 * awalan www., protokol, port, dan trailing slash.
 */
export function normalizeHost(input) {
  if (!input || typeof input !== "string") return "";
  let str = input.trim().toLowerCase();

  try {
    if (!str.startsWith("http://") && !str.startsWith("https://")) {
      str = "http://" + str;
    }
    const parsed = new URL(str);
    const hostname = parsed.hostname || "";
    return hostname.replace(/^www\./, "");
  } catch {
    // Fallback ekstraksi regex bila string URL tidak standar
    return str
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split(/[\/:]/)[0]
      .trim();
  }
}

/**
 * Memeriksa apakah sebuah record scan memiliki indikasi temuan konten negatif
 * dari detektor teks, deteksi tautan, deteksi perubahan halaman (defacement),
 * atau field agregasi findings.
 */
export function scanHasIndications(scan) {
  if (!scan) return false;

  // Bila crawl gagal, scan tidak dihitung terindikasi konten melainkan gagal
  if (isCrawlFailed(scan)) return false;

  // Cek findings langsung bila ada (format mock / agregat)
  if (scan.findings && typeof scan.findings === "object") {
    const { gambling = 0, pornography = 0, fraud = 0, link = 0, defacement = 0 } = scan.findings;
    if (gambling > 0 || pornography > 0 || fraud > 0 || link > 0 || defacement > 0) {
      return true;
    }
  }

  // Cek textDetection
  const text = scan.textDetection;
  if (text?.data?.detected === true) return true;
  if (Array.isArray(text?.data?.categories)) {
    const hasCategoryMatches = text.data.categories.some(
      (c) => Array.isArray(c.matches) && c.matches.length > 0
    );
    if (hasCategoryMatches) return true;
  }

  // Cek linkDetection
  const links = scan.linkDetection;
  if (links?.data?.detected === true) return true;
  if (Array.isArray(links?.data?.links) && links.data.links.length > 0) {
    const hasLinkIndicators = links.data.links.some(
      (l) => Array.isArray(l.indicators) && l.indicators.length > 0
    );
    if (hasLinkIndicators) return true;
  }
  if (Array.isArray(links?.data?.indicators) && links.data.indicators.length > 0) {
    return true;
  }

  // Cek defacementDetection
  const defacement = scan.defacementDetection;
  if (defacement?.data?.detected === true) return true;
  if (Array.isArray(defacement?.data?.indicators) && defacement.data.indicators.length > 0) {
    return true;
  }

  // Fallback status field
  if (scan.hasIndication === true || scan.status === "indicated" || scan.lastStatus === "indicated") {
    return true;
  }

  return false;
}

/**
 * Memeriksa apakah perayapan scan gagal.
 */
export function isCrawlFailed(scan) {
  if (!scan) return false;
  if (scan.crawlStatus === "failed" || scan.status === "failed") return true;
  if (scan.crawl && scan.crawl.success === false) return true;
  if (typeof scan.httpStatus === "number" && scan.httpStatus >= 400) return true;
  if (typeof scan.crawl?.status === "number" && scan.crawl.status >= 400) return true;
  return false;
}

/**
 * Memeriksa apakah pemindaian mengalami kendala teknis (peringatan perayapan,
 * kegagalan detektor, atau peringatan SSL) meskipun HTTP status tidak >= 400.
 */
export function scanHasTechnicalObstacles(scan) {
  if (!scan || isCrawlFailed(scan)) return false;
  if (scan.sslWarning || scan.crawl?.sslWarning || scan.crawlMetadata?.sslWarning) {
    return true;
  }
  const warnings = Array.isArray(scan.crawlWarnings)
    ? scan.crawlWarnings
    : Array.isArray(scan.crawlMetadata?.warnings)
      ? scan.crawlMetadata.warnings
      : [];
  if (warnings.length > 0) return true;

  if (scan.textDetectionStatus === "failed" || scan.textDetection?.success === false) {
    return true;
  }
  if (scan.linkDetectionStatus === "failed" || scan.linkDetection?.success === false) {
    return true;
  }
  const defaceCode = scan.defacementDetection?.error?.code;
  if (
    (scan.defacementDetectionStatus === "failed" ||
      scan.defacementDetection?.success === false) &&
    defaceCode !== "BASELINE_NOT_PROVIDED" &&
    defaceCode !== "CRAWL_FAILED"
  ) {
    return true;
  }
  return false;
}

/**
 * Menghitung status operasional setiap situs terdaftar dari pemindaian terbarunya.
 *
 * @param {Array} sites - Daftar situs terdaftar
 * @param {Array} scans - Riwayat pemindaian yang dimuat
 * @returns {Object} {
 *   siteStatuses: Array<{ site, latestScan, status: 'terindikasi'|'bebas'|'gagal'|'belum' }>,
 *   counts: {
 *     total: number,
 *     active: number,
 *     hasActiveField: boolean,
 *     terindikasi: number,
 *     bebas: number,
 *     gagal: number,
 *     belum: number,
 *     belumDiperiksa: number, // gabungan belum + gagal
 *   }
 * }
 */
export function deriveSiteStatuses(sites = [], scans = []) {
  const safeSites = Array.isArray(sites) ? sites : [];
  const safeScans = Array.isArray(scans) ? scans : [];

  const siteStatuses = safeSites.map((site) => {
    const siteId = site.id;
    const siteAllowedHost = normalizeHost(site.allowedHost);
    const siteUrlHost = normalizeHost(site.url);

    // Cari pemindaian yang cocok untuk situs ini
    const matchingScans = safeScans.filter((scan) => {
      // 1. Cocokkan berdasarkan ID bila tersedia
      if (siteId && scan.siteId && scan.siteId === siteId) {
        return true;
      }
      // 2. Cocokkan berdasarkan host URL terhadap allowedHost atau host URL situs
      const scanHost = normalizeHost(scan.url);
      if (!scanHost) return false;
      if (siteAllowedHost && scanHost === siteAllowedHost) return true;
      if (siteUrlHost && scanHost === siteUrlHost) return true;
      return false;
    });

    if (matchingScans.length === 0) {
      return {
        site,
        latestScan: null,
        status: "belum",
      };
    }

    // Ambil pemindaian terbaru berdasarkan timestamp (scannedAt atau createdAt)
    const sorted = [...matchingScans].sort((a, b) => {
      const timeA = new Date(a.scannedAt || a.createdAt || 0).getTime();
      const timeB = new Date(b.scannedAt || b.createdAt || 0).getTime();
      return timeB - timeA;
    });

    const latestScan = sorted[0];

    let status = "bebas";
    if (isCrawlFailed(latestScan)) {
      status = "gagal";
    } else if (scanHasIndications(latestScan)) {
      status = "terindikasi";
    } else {
      status = "bebas";
    }

    return {
      site,
      latestScan,
      status,
    };
  });

  // Hitung agregat metrik
  let terindikasi = 0;
  let bebas = 0;
  let gagal = 0;
  let belum = 0;

  for (const item of siteStatuses) {
    if (item.status === "terindikasi") terindikasi++;
    else if (item.status === "bebas") bebas++;
    else if (item.status === "gagal") gagal++;
    else if (item.status === "belum") belum++;
  }

  // Hitung situs aktif bila ada indikator status pada data situs
  let active = 0;
  let hasActiveField = false;

  for (const site of safeSites) {
    if (site.status !== undefined || site.isActive !== undefined) {
      hasActiveField = true;
      const isActive =
        site.status === "active" ||
        site.status === "ACTIVE" ||
        site.isActive === true;
      if (isActive) active++;
    }
  }

  return {
    siteStatuses,
    counts: {
      total: safeSites.length,
      active,
      hasActiveField,
      terindikasi,
      bebas,
      gagal,
      belum,
      belumDiperiksa: belum + gagal,
    },
  };
}
