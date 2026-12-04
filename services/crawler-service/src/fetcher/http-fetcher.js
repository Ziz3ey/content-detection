const dns = require("node:dns/promises");
const net = require("node:net");
const {
  CRAWLER_USER_AGENT,
  MAX_RESPONSE_BYTES,
} = require("../config/crawler-config");
const { CrawlerError } = require("../utils/crawler-error");
const { classifyHttpStatusError } = require("../utils/crawl-error-catalog");
const { detectWaf } = require("../crawler/waf-detector");
const { isAllowedUrl, normalizeUrl } = require("../utils/url");
const {
  inspectSslCertificate,
  isSslErrorCode,
} = require("./ssl-inspector");

let cachedInsecureAgent = null;
function getInsecureAgent() {
  if (!cachedInsecureAgent) {
    try {
      const { Agent } = require("undici");
      cachedInsecureAgent = new Agent({ connect: { rejectUnauthorized: false } });
    } catch {
      cachedInsecureAgent = null;
    }
  }
  return cachedInsecureAgent;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 5;
const MAX_ERROR_BODY_BYTES = 64 * 1024;

function sanitizeReferrer(urlStr) {
  if (!urlStr) return null;
  try {
    const u = new URL(urlStr);
    u.hash = "";
    u.username = "";
    u.password = "";
    return u.href;
  } catch {
    return null;
  }
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts[0] === 10) return true; // 10.0.0.0/8
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true; // 172.16.0.0/12
    if (parts[0] === 192 && parts[1] === 168) return true; // 192.168.0.0/16
    if (parts[0] === 127) return true; // 127.0.0.0/8 loopback
    if (parts[0] === 169 && parts[1] === 254) return true; // 169.254.0.0/16 link-local
    if (parts[0] === 0) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "0:0:0:0:0:0:0:1") return true;
    if (lower.startsWith("fe80:")) return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    return false;
  }
  return false;
}

async function validateDnsResolution(hostname, blockPrivateIps = false) {
  if (!blockPrivateIps) return;
  try {
    const lookup = await dns.lookup(hostname, { all: true });
    for (const record of lookup) {
      if (isPrivateIp(record.address)) {
        throw new CrawlerError(
          "SSRF_BLOCKED",
          `Resolving host ${hostname} points to private/restricted IP ${record.address}.`,
        );
      }
    }
  } catch (err) {
    if (err instanceof CrawlerError) throw err;
    // Let network errors be handled naturally by fetchImpl
  }
}

async function discardBody(response) {
  try {
    await response.body?.cancel();
  } catch {
    // The response body may already be closed.
  }
}

async function readResponseBody(response, maxBytes = MAX_RESPONSE_BYTES, throwOnLimit = true) {
  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const chunks = [];
  let bytesRead = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      bytesRead += value.byteLength;
      if (bytesRead > maxBytes) {
        await reader.cancel();
        if (throwOnLimit) {
          throw new CrawlerError(
            "RESPONSE_TOO_LARGE",
            "Response exceeds the configured size limit.",
          );
        }
        const remaining = maxBytes - (bytesRead - value.byteLength);
        if (remaining > 0) {
          chunks.push(Buffer.from(value.subarray(0, remaining)));
        }
        break;
      }
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancellation errors while preserving the original error.
    }
    throw error;
  }

  return Buffer.concat(chunks).toString("utf8");
}

async function fetchResource(url, options) {
  const {
    allowedHosts,
    timeoutMs,
    fetchImpl = globalThis.fetch,
    expectedContentType,
    blockPrivateIps = process.env.BLOCK_PRIVATE_IPS === "true",
    cookieJar = null,
    referrer = null,
    now = Date.now,
  } = options;
  let currentUrl = normalizeUrl(url);
  let currentReferrer = sanitizeReferrer(referrer);
  const redirectChain = new Set([currentUrl]);
  const redirectTrail = [currentUrl];
  let downgradedFromHttps = false;
  let accumulatedSslWarning = null;
  const startedAtMs = now();

  for (let redirectCount = 0; ; redirectCount += 1) {
    if (!isAllowedUrl(currentUrl, allowedHosts)) {
      throw new CrawlerError(
        "HOST_NOT_ALLOWED",
        "Request host is not in allowedHosts.",
      );
    }

    if (blockPrivateIps) {
      const parsed = new URL(currentUrl);
      await validateDnsResolution(parsed.hostname, true);
    }

    let response;
    let requestError = null;

    const requestHeaders = {
      "User-Agent": CRAWLER_USER_AGENT,
      Accept: "text/html, text/plain;q=0.9, */*;q=0.1",
      "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
    };
    if (currentReferrer) {
      requestHeaders["Referer"] = currentReferrer;
    }
    if (cookieJar) {
      const cookieStr = cookieJar.getCookieHeader(currentUrl, now);
      if (cookieStr) {
        requestHeaders["Cookie"] = cookieStr;
      }
    }

    try {
      response = await fetchImpl(currentUrl, {
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: requestHeaders,
      });
    } catch (err) {
      requestError = err;
    }

    if (requestError) {
      const causeCode = requestError.cause?.code || requestError.code;
      const isSslErr =
        isSslErrorCode(causeCode) ||
        (requestError.message && /certificate|ssl|tls|self.signed/i.test(requestError.message));

      if (isSslErr && currentUrl.startsWith("https://")) {
        const sslInspection = await inspectSslCertificate(currentUrl, Math.min(timeoutMs, 5000));
        accumulatedSslWarning = sslInspection.warning || {
          code: causeCode || "SSL_CERTIFICATE_INVALID",
          title: "Koneksi Tidak Aman / Sertifikat SSL Tidak Valid",
          message: `Sertifikat SSL bermasalah (${causeCode || "tidak terverifikasi"}). Memunculkan peringatan browser 'Your connection is not private'.`,
          severity: "high",
        };

        const agent = getInsecureAgent();
        if (agent) {
          try {
            response = await fetchImpl(currentUrl, {
              redirect: "manual",
              signal: AbortSignal.timeout(timeoutMs),
              headers: requestHeaders,
              dispatcher: agent,
            });
            requestError = null;
          } catch (retryErr) {
            requestError = retryErr;
          }
        }
      }

      if (requestError) {
        if (accumulatedSslWarning) {
          requestError.sslWarning = accumulatedSslWarning;
        }
        throw requestError;
      }
    }

    if (cookieJar && response.headers) {
      cookieJar.setCookiesFromHeaders(response.headers, currentUrl, now);
    }

    const status = response.status;
    const contentType = (response.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const responseTimeMs = Math.max(0, now() - startedAtMs);

    if (REDIRECT_STATUSES.has(status)) {
      const location = response.headers.get("location");
      await discardBody(response);

      if (!location) {
        return {
          ok: false,
          status,
          contentType,
          finalUrl: currentUrl,
          redirectTrail,
          downgradedFromHttps,
          responseTimeMs,
          sslWarning: accumulatedSslWarning,
          headers: response.headers,
          error: {
            code: "REDIRECT_WITHOUT_LOCATION",
            category: "redirect_error",
            httpStatus: status,
            title: `Pengalihan Tanpa Tujuan (HTTP ${status})`,
            message: `Server mengembalikan status pengalihan HTTP ${status}, tetapi tidak menyertakan header 'Location' sehingga URL tujuan tidak diketahui.`,
            recommendation:
              "Periksa aturan redirect pada konfigurasi web server atau .htaccess situs target.",
            severity: "high",
          },
        };
      }

      let nextUrl;
      try {
        const parsedRedirect = new URL(location, currentUrl);
        parsedRedirect.hash = "";
        nextUrl = parsedRedirect.href;
      } catch {
        nextUrl = normalizeUrl(location, currentUrl);
      }

      if (currentUrl.startsWith("https://") && nextUrl.startsWith("http://")) {
        downgradedFromHttps = true;
      }

      if (!isAllowedUrl(nextUrl, allowedHosts)) {
        return {
          ok: false,
          status,
          contentType,
          finalUrl: currentUrl,
          redirectTrail: [...redirectTrail, nextUrl],
          downgradedFromHttps,
          responseTimeMs,
          sslWarning: accumulatedSslWarning,
          headers: response.headers,
          error: {
            code: "REDIRECT_HOST_NOT_ALLOWED",
            category: "redirect_error",
            httpStatus: status,
            redirectTarget: nextUrl,
            title: "Pengalihan ke Domain Eksternal Diblokir",
            message: `Halaman mengalihkan (redirect HTTP ${status}) ke domain di luar daftar izin: ${nextUrl}. Periksa kemungkinan pengalihan tidak sah ke domain eksternal.`,
            recommendation:
              "Verifikasi secara manual apakah pengalihan ke domain eksternal tersebut sah atau merupakan indikasi penyusupan.",
            severity: "high",
          },
        };
      }

      const isLoop = redirectChain.has(nextUrl);
      if (redirectCount >= MAX_REDIRECTS || isLoop) {
        return {
          ok: false,
          status,
          contentType,
          finalUrl: currentUrl,
          redirectTrail: [...redirectTrail, nextUrl],
          downgradedFromHttps,
          responseTimeMs,
          sslWarning: accumulatedSslWarning,
          headers: response.headers,
          error: {
            code: "REDIRECT_LIMIT",
            category: "redirect_error",
            httpStatus: status,
            redirectTarget: nextUrl,
            title: isLoop
              ? "Pengalihan Berulang Tanpa Henti (Redirect Loop)"
              : "Rantai Pengalihan Terlalu Panjang",
            message: isLoop
              ? `Terdeteksi siklus pengalihan berulang (redirect loop) pada URL ${nextUrl}.`
              : `Jumlah pengalihan halaman melebihi batas maksimal ${MAX_REDIRECTS} kali (${redirectTrail.join(" -> ")}).`,
            recommendation:
              "Periksa aturan rewrite/redirect HTTPS/www pada web server atau CMS agar tidak saling mengalihkan.",
            severity: "high",
          },
        };
      }

      redirectChain.add(nextUrl);
      redirectTrail.push(nextUrl);
      currentReferrer = sanitizeReferrer(currentUrl);
      currentUrl = nextUrl;
      continue;
    }

    if (!response.ok) {
      let errorBody = "";
      try {
        errorBody = await readResponseBody(response, MAX_ERROR_BODY_BYTES, false);
      } catch {
        errorBody = "";
      }

      const waf =
        status === 401 || status === 403 || status === 406 || status === 429 || status === 503
          ? detectWaf({
              status,
              headers: response.headers,
              body: errorBody,
            })
          : null;

      const classified = classifyHttpStatusError(status, {
        body: errorBody,
        retryAfter: response.headers?.get?.("retry-after") || null,
        waf,
      });

      return {
        ok: false,
        status,
        contentType,
        finalUrl: currentUrl,
        redirectTrail,
        downgradedFromHttps,
        responseTimeMs,
        sslWarning: accumulatedSslWarning,
        headers: response.headers,
        body: errorBody,
        error: classified,
      };
    }

    const isHtmlLike =
      !expectedContentType ||
      contentType === expectedContentType ||
      (expectedContentType === "text/html" && contentType === "application/xhtml+xml");

    if (!isHtmlLike) {
      await discardBody(response);
      return {
        ok: false,
        status,
        contentType,
        finalUrl: currentUrl,
        redirectTrail,
        downgradedFromHttps,
        responseTimeMs,
        sslWarning: accumulatedSslWarning,
        headers: response.headers,
        error: {
          code: "UNSUPPORTED_CONTENT_TYPE",
          category: "content_error",
          httpStatus: status,
          title: `Tipe Konten Bukan Halaman HTML (${contentType || "tidak dikenal"})`,
          message: `Server mengembalikan tipe konten '${contentType || "tidak dikenal"}' yang bukan dokumen HTML (diharapkan ${expectedContentType}), sehingga halaman tidak dapat dianalisis.`,
          recommendation:
            "Pastikan URL mengarah ke halaman web HTML, bukan file biner, JSON API, atau unduhan langsung.",
          severity: "medium",
        },
      };
    }

    const body = await readResponseBody(response);
    return {
      ok: true,
      status,
      contentType,
      finalUrl: currentUrl,
      redirectTrail,
      downgradedFromHttps,
      responseTimeMs: Math.max(0, now() - startedAtMs),
      body,
      sslWarning: accumulatedSslWarning,
      headers: response.headers,
    };
  }
}

module.exports = {
  fetchResource,
  isPrivateIp,
  validateDnsResolution,
};
