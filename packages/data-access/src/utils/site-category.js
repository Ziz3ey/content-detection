const SITE_CATEGORIES = Object.freeze({
  SUMBAWAKAB: "sumbawakab",
  EXTERNAL: "external",
  LOCAL: "local",
});

const TARGET_CATEGORIES = new Set(Object.values(SITE_CATEGORIES));

const IPV4_LOOPBACK_RE = /^127(?:\.\d{1,3}){3}$/;
const IPV4_PRIVATE_10_RE = /^10(?:\.\d{1,3}){3}$/;
const IPV4_PRIVATE_192_RE = /^192\.168(?:\.\d{1,3}){2}$/;
const IPV4_PRIVATE_172_RE = /^172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2}$/;

function extractSiteHostname(siteOrUrl) {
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
      // Fallback ke allowedHost
    }
  }

  return fallbackHost.replace(/^\[|\]$/g, "");
}

function isLocalTestHost(hostname) {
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

function isSumbawaKabHost(hostname) {
  if (!hostname) return false;
  const host = String(hostname).trim().toLowerCase().replace(/\.$/, "");
  return host === "sumbawakab.go.id" || host.endsWith(".sumbawakab.go.id");
}

function classifySiteCategory(siteOrUrl) {
  const host = extractSiteHostname(siteOrUrl);
  if (isLocalTestHost(host)) {
    return SITE_CATEGORIES.LOCAL;
  }
  if (isSumbawaKabHost(host)) {
    return SITE_CATEGORIES.SUMBAWAKAB;
  }
  return SITE_CATEGORIES.EXTERNAL;
}

module.exports = {
  SITE_CATEGORIES,
  TARGET_CATEGORIES,
  classifySiteCategory,
  extractSiteHostname,
  isLocalTestHost,
  isSumbawaKabHost,
};
