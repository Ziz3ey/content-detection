/*
 * ALUR KERJA PERAYAPAN (Crawler Service):
 * 1. Validasi konfigurasi crawl (startUrl, allowedHosts, maxDepth, maxPages, delay, timeout).
 * 2. Periksa aturan robots.txt dan proteksi SSRF agar hanya domain yang diizinkan yang diakses.
 * 3. Ambil halaman: cek Save Page lokal (mirror-html) terlebih dahulu jika aktif, atau lakukan HTTP fetch langsung dengan retry & rate limit.
 * 4. Deteksi blokir WAF/Cloudflare, status HTTP error, dan masalah sertifikat SSL.
 * 5. Parse HTML untuk mengekstrak judul, teks bersih, dan daftar tautan internal/eksternal.
 * 6. Masukkan tautan internal yang belum dikunjungi ke antrean sesuai batas maxDepth & maxPages.
 */
const path = require("node:path");
const {
  CRAWLER_USER_AGENT,
  MAX_CRAWL_DELAY_MS,
  MAX_RETRIES,
  NON_HTML_EXTENSIONS,
  RETRY_BASE_DELAY_MS,
  RETRY_MAX_DELAY_MS,
  validateCrawlerConfig,
} = require("../config/crawler-config");
const { loadTextDetectionConfig } = require("../config/text-detection-config");
const { TextDetectionClient } = require("../client/text-detection-client");
const { CookieJar } = require("../fetcher/cookie-jar");
const { fetchResource } = require("../fetcher/http-fetcher");
const { createRateLimitedFetch } = require("../fetcher/rate-limited-fetch");
const { parseHtml, validateAndParseHtml } = require("../parser/html-parser");
const { CrawlerError } = require("../utils/crawler-error");
const { classifyHttpStatusError } = require("../utils/crawl-error-catalog");
const {
  isAllowedUrl,
  normalizeUrl,
  sanitizeUrlForLog,
} = require("../utils/url");
const {
  getRobotsUrl,
  inspectRobotsForUrl,
  isAllowedByRobots,
  parseRobotsPolicy,
} = require("./robots-txt");
const { detectWaf, isChallengeContent } = require("./waf-detector");
const {
  isSslErrorCode,
  mapSslAuthError,
} = require("../fetcher/ssl-inspector");
const { DEFAULT_MIRROR_HTML_DIR } = require("../mirror-server/mirror-fs");
const {
  hasSavedMirrorRoute,
  isSumbawaKabHostname,
  readLocalSavedMirrorResponse,
} = require("../mirror-server/saved-mirror-fetcher");

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function errorDetails(error) {
  if (error.sslWarning) {
    return {
      code: error.sslWarning.code,
      category: "ssl_error",
      title: error.sslWarning.title || "Sertifikat SSL/TLS Tidak Valid",
      message: `${error.sslWarning.title}: ${error.sslWarning.message}`,
      recommendation:
        "Perbarui atau pasang sertifikat SSL yang sah dari Otoritas Sertifikat (CA) tepercaya pada server target.",
      severity: error.sslWarning.severity || "high",
      sslWarning: error.sslWarning,
    };
  }

  const causeCode = error.cause?.code || error.code;

  if (
    error.name === "TimeoutError" ||
    error.name === "AbortError" ||
    causeCode === "ETIMEDOUT" ||
    causeCode === "ESOCKETTIMEDOUT" ||
    causeCode === "UND_ERR_CONNECT_TIMEOUT" ||
    causeCode === "UND_ERR_HEADERS_TIMEOUT" ||
    causeCode === "UND_ERR_BODY_TIMEOUT"
  ) {
    return {
      code: "REQUEST_TIMEOUT",
      category: "timeout",
      title: "Waktu Permintaan Habis (Timeout)",
      message:
        "Waktu permintaan habis (timeout). Server target tidak memberikan respons dalam batas waktu karena beban tinggi, skrip lambat, atau server mati.",
      recommendation:
        "Periksa ketersediaan dan kinerja server target atau tingkatkan batas waktu permintaan.",
      severity: "high",
    };
  }

  if (error instanceof CrawlerError) {
    if (error.code === "HOST_NOT_ALLOWED") {
      return {
        code: "HOST_NOT_ALLOWED",
        category: "security_policy",
        title: "Host URL Di Luar Daftar Izin",
        message:
          "Host URL berada di luar daftar domain yang diizinkan (allowed hosts).",
        recommendation:
          "Pastikan domain target terdaftar pada allowedHosts konfigurasi pemindaian.",
        severity: "medium",
      };
    }
    if (error.code === "SSRF_BLOCKED") {
      return {
        code: "SSRF_BLOCKED",
        category: "security_policy",
        title: "Akses Diblokir Perlindungan SSRF",
        message:
          "Akses ke host diblokir oleh perlindungan SSRF karena mengarah ke alamat IP jaringan lokal/privat.",
        recommendation:
          "Gunakan domain publik yang mengarah ke alamat IP internet yang sah.",
        severity: "high",
      };
    }
    if (error.code === "RESPONSE_TOO_LARGE") {
      return {
        code: "RESPONSE_TOO_LARGE",
        category: "content_error",
        title: "Ukuran Halaman Melebihi Batas Maksimum",
        message:
          "Ukuran respons halaman melebihi batas maksimum yang diizinkan (2 MB) sehingga unduhan dihentikan.",
        recommendation:
          "Periksa apakah URL mengarah ke berkas berukuran sangat besar atau HTML tidak wajar.",
        severity: "medium",
      };
    }
    return {
      code: error.code,
      category: "security_policy",
      title: `Kendala Konfigurasi/Keamanan (${error.code})`,
      message: error.message,
      recommendation: "Periksa kembali URL dan konfigurasi pemindaian.",
      severity: "medium",
    };
  }

  if (isSslErrorCode(causeCode)) {
    const sslDetails = mapSslAuthError(causeCode, null, null, "target");
    return {
      code: causeCode,
      category: "ssl_error",
      title: sslDetails.title,
      message: `${sslDetails.title}: ${sslDetails.message}`,
      recommendation:
        "Perbaiki konfigurasi sertifikat SSL/TLS pada server target.",
      severity: sslDetails.severity || "high",
      sslWarning: sslDetails,
    };
  }
  if (causeCode === "ECONNREFUSED") {
    return {
      code: "CONNECTION_REFUSED",
      category: "network_error",
      title: "Koneksi Ditolak Server (Connection Refused)",
      message:
        "Koneksi ke host ditolak (connection refused). Layanan web server pada host/port tujuan sedang tidak aktif atau diblokir firewall.",
      recommendation:
        "Pastikan layanan web server (Nginx/Apache) aktif dan port HTTP/HTTPS terbuka.",
      severity: "critical",
    };
  }
  if (causeCode === "ENOTFOUND") {
    return {
      code: "HOST_UNREACHABLE",
      subCode: "ENOTFOUND",
      category: "network_error",
      title: "Nama Domain Tidak Ditemukan (DNS Error)",
      message:
        "Nama domain host tidak ditemukan pada DNS (ENOTFOUND). Kemungkinan alamat URL salah ketik, domain belum diarahkan, atau domain telah kedaluwarsa.",
      recommendation:
        "Verifikasi kembali penulisan domain dan status record DNS (A/CNAME) situs target.",
      severity: "critical",
    };
  }
  if (causeCode === "EAI_AGAIN") {
    return {
      code: "HOST_UNREACHABLE",
      subCode: "EAI_AGAIN",
      category: "network_error",
      title: "Resolusi DNS Gagal Sementara",
      message:
        "Server DNS mengalami kegagalan sementara saat mencari alamat IP host tujuan (EAI_AGAIN).",
      recommendation:
        "Periksa konektivitas DNS dan ulangi pemindaian beberapa saat lagi.",
      severity: "high",
    };
  }
  if (
    causeCode === "ECONNRESET" ||
    causeCode === "EPIPE" ||
    causeCode === "UND_ERR_SOCKET" ||
    causeCode === "ECONNABORTED"
  ) {
    return {
      code: "CONNECTION_RESET",
      category: "network_error",
      title: "Koneksi Terputus Tiba-Tiba oleh Server",
      message:
        "Koneksi terputus secara mendadak oleh server target sebelum respons halaman selesai diterima (connection reset).",
      recommendation:
        "Periksa kestabilan server, firewall/rate-limiter, atau error fatal proses web server target.",
      severity: "high",
    };
  }
  if (
    causeCode === "EHOSTUNREACH" ||
    causeCode === "ENETUNREACH" ||
    causeCode === "EHOSTDOWN" ||
    causeCode === "ENETDOWN"
  ) {
    return {
      code: "HOST_UNREACHABLE",
      subCode: causeCode,
      category: "network_error",
      title: "Host atau Jaringan Tidak Dapat Dijangkau",
      message:
        "Jaringan atau server host tujuan tidak dapat dijangkau (host/network unreachable).",
      recommendation:
        "Periksa konektivitas jaringan, routing, dan status aktif server tujuan.",
      severity: "critical",
    };
  }
  if (
    causeCode === "HPE_INVALID_CONSTANT" ||
    causeCode === "HPE_INVALID_HEADER_TOKEN" ||
    causeCode === "HPE_INVALID_STATUS" ||
    causeCode === "Z_DATA_ERROR" ||
    causeCode === "Z_BUF_ERROR"
  ) {
    return {
      code: "INVALID_HTTP_RESPONSE",
      subCode: causeCode,
      category: "network_error",
      title: "Respons Protokol HTTP / Kompresi Rusak",
      message:
        "Server target mengirimkan respons HTTP atau data terkompresi yang rusak/cacat sehingga tidak dapat diurai.",
      recommendation:
        "Periksa konfigurasi web server dan modul kompresi (gzip/deflate) pada server target.",
      severity: "high",
    };
  }

  return {
    code: "REQUEST_FAILED",
    category: "network_error",
    title: "Website Gagal Diakses",
    message:
      error.message && error.message !== "fetch failed"
        ? error.message
        : "Gagal melakukan permintaan HTTP ke server target (koneksi gagal atau layanan tidak merespons).",
    recommendation:
      "Periksa apakah URL target aktif dan dapat diakses melalui peramban.",
    severity: "high",
  };
}

function createFailedPage(
  url,
  depth,
  error,
  status = null,
  contentType = "",
  sslWarning = null,
  fetchedAt = new Date().toISOString(),
  extra = {},
) {
  const normalizedError =
    error && typeof error === "object"
      ? {
          ...error,
          ...(status !== null && status !== undefined && error.httpStatus === undefined
            ? { httpStatus: status }
            : {}),
        }
      : { code: "REQUEST_FAILED", message: String(error || "Gagal mengambil halaman.") };

  return {
    url,
    status,
    contentType,
    depth,
    success: false,
    error: normalizedError,
    fetchedAt,
    ...(sslWarning || normalizedError?.sslWarning
      ? { sslWarning: sslWarning || normalizedError?.sslWarning }
      : {}),
    ...(typeof extra.responseTimeMs === "number" ? { responseTimeMs: extra.responseTimeMs } : {}),
    ...(Array.isArray(extra.redirectTrail) && extra.redirectTrail.length > 1
      ? { redirectTrail: extra.redirectTrail }
      : {}),
  };
}

function logFailure(logger, url, error) {
  if (typeof logger.error === "function") {
    logger.error(
      `Crawler could not process ${sanitizeUrlForLog(url)}: ${error.code}`,
    );
  }
}

function detectionFailure(error) {
  const messages = {
    TEXT_DETECTION_TIMEOUT: "Text Detection Service request timed out.",
    TEXT_DETECTION_HTTP_ERROR: "Text Detection Service returned an HTTP error.",
    TEXT_DETECTION_INVALID_RESPONSE:
      "Text Detection Service returned an invalid response.",
    TEXT_DETECTION_UNAVAILABLE: "Text Detection Service is unavailable.",
  };
  const code = Object.hasOwn(messages, error.code)
    ? error.code
    : "TEXT_DETECTION_UNAVAILABLE";

  return {
    success: false,
    error: { code, message: messages[code] },
  };
}

async function crawlWithSummary(config, dependencies = {}) {
  const crawlerConfig = validateCrawlerConfig(config);
  const logger = dependencies.logger || console;
  const fetchImpl = dependencies.fetchImpl || globalThis.fetch;
  const envMirrorFlag =
    dependencies.environment?.USE_LOCAL_SAVED_MIRROR ??
    process.env.USE_LOCAL_SAVED_MIRROR;
  const useLocalSavedMirror =
    dependencies.useLocalSavedMirror === true
      ? true
      : dependencies.useLocalSavedMirror === false
        ? false
        : !dependencies.fetchImpl && envMirrorFlag !== "false";
  const mirrorHtmlDir = dependencies.mirrorHtmlDir || DEFAULT_MIRROR_HTML_DIR;
  const now = dependencies.now || Date.now;
  const sleep = dependencies.sleep || wait;
  const random = dependencies.random || Math.random;
  const rawOnPage =
    typeof dependencies.onPage === "function" ? dependencies.onPage : null;
  const onStage =
    typeof dependencies.onStage === "function" ? dependencies.onStage : null;
  const queue = [];
  const visitedUrls = new Set([crawlerConfig.startUrl]);
  const completedUrls = new Set();
  const robotsCache = new Map();
  const results = [];
  let processedPages = 0;

  const onPage = rawOnPage
    ? (pageObj, summarySnapshot) =>
        rawOnPage(pageObj, summarySnapshot, {
          discoveredCount: Math.max(visitedUrls.size, results.length),
          queuedCount: queue.length,
          maxPages: crawlerConfig.maxPages,
        })
    : null;
  const emitStage = (stage, url = null) => {
    if (onStage) {
      onStage({
        stage,
        url,
        crawledCount: processedPages,
        discoveredCount: Math.max(visitedUrls.size, results.length),
        queuedCount: queue.length,
        maxPages: crawlerConfig.maxPages,
      });
    }
  };

  const textDetectionClient = dependencies.skipTextDetection
    ? null
    : dependencies.textDetectionClient ||
      new TextDetectionClient(
        dependencies.textDetectionConfig ||
          loadTextDetectionConfig(dependencies.environment),
        { fetchImpl: dependencies.textDetectionFetchImpl, logger },
      );

  const cookieJar = dependencies.cookieJar || new CookieJar();
  const hostCrawlDelays = new Map();
  let currentHost = new URL(crawlerConfig.startUrl).hostname;

  function getEffectiveDelay() {
    let baseDelay = crawlerConfig.requestDelayMs;
    if (
      crawlerConfig.requestDelayMaxMs !== null &&
      crawlerConfig.requestDelayMaxMs >= crawlerConfig.requestDelayMs
    ) {
      const range =
        crawlerConfig.requestDelayMaxMs - crawlerConfig.requestDelayMs;
      baseDelay = Math.round(crawlerConfig.requestDelayMs + random() * range);
    }
    const hostDelay = hostCrawlDelays.get(currentHost) || 0;
    return Math.max(baseDelay, hostDelay);
  }

  const fetchWithDelay = createRateLimitedFetch(
    fetchImpl,
    getEffectiveDelay,
    now,
    sleep,
  );

  const startedAt = new Date(now()).toISOString();
  let stoppedEarly = false;
  let stopReason = null;
  let stopStatus = null;
  let retryAfter = null;
  let blockedBy = null;
  const allSitemaps = [];
  const sitemapsSet = new Set();

  function buildSummary() {
    const failedPagesCount = results.filter((p) => p && p.success === false).length;
    const warningPagesCount = results.filter(
      (p) =>
        p &&
        p.success === true &&
        (Boolean(p.sslWarning) ||
          (Array.isArray(p.crawlWarnings) && p.crawlWarnings.length > 0)),
    ).length;
    const errorBreakdown = {};
    for (const p of results) {
      if (p && p.success === false) {
        const key = p.error?.code || (p.status ? `HTTP_${p.status}` : "REQUEST_FAILED");
        errorBreakdown[key] = (errorBreakdown[key] || 0) + 1;
      }
    }

    return {
      stoppedEarly,
      stopReason,
      stopStatus,
      retryAfter,
      blockedBy,
      pagesProcessed: processedPages,
      failedPagesCount,
      warningPagesCount,
      errorBreakdown,
      startedAt,
      finishedAt: new Date(now()).toISOString(),
      userAgent: CRAWLER_USER_AGENT,
      delay: {
        minMs: crawlerConfig.requestDelayMs,
        maxMs: crawlerConfig.requestDelayMaxMs,
        crawlDelayMs: hostCrawlDelays.get(currentHost) || null,
      },
      sitemaps: [...allSitemaps],
    };
  }

  async function fetchWithRetry(requestUrl, fetchOptions = {}) {
    if (useLocalSavedMirror) {
      const normalizedReqUrl = normalizeUrl(requestUrl);
      if (!isAllowedUrl(normalizedReqUrl, crawlerConfig.allowedHosts)) {
        throw new CrawlerError(
          "HOST_NOT_ALLOWED",
          "Request host is not in allowedHosts.",
        );
      }
      const localResponse = readLocalSavedMirrorResponse(
        normalizedReqUrl,
        mirrorHtmlDir,
      );
      if (localResponse) {
        if (
          localResponse.ok &&
          localResponse.savedPageFile &&
          !normalizedReqUrl.endsWith("/robots.txt")
        ) {
          logger.info?.(
            `Membaca Save Page lokal (${localResponse.savedPageFile}) untuk ${sanitizeUrlForLog(normalizedReqUrl)}`,
          );
        }
        return localResponse;
      }
    }

    let lastError = null;
    let lastResponse = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      try {
        const response = await fetchResource(requestUrl, {
          ...fetchOptions,
          allowedHosts: crawlerConfig.allowedHosts,
          timeoutMs: crawlerConfig.requestTimeoutMs,
          fetchImpl: fetchWithDelay,
          cookieJar,
          now,
        });

        // 403 atau 429: JANGAN RETRY
        if (response.status === 403 || response.status === 429) {
          return response;
        }

        // 503: periksa tanda tantangan WAF
        if (response.status === 503) {
          if (isChallengeContent("", response.body)) {
            return response; // Challenge page: jangan retry
          }

          if (attempt < MAX_RETRIES) {
            const retryAfterHeader = response.headers?.get?.("retry-after");
            let backoffMs =
              RETRY_BASE_DELAY_MS * (2 ** attempt) + Math.round(random() * 500);

            if (retryAfterHeader) {
              const seconds = parseInt(retryAfterHeader, 10);
              if (!Number.isNaN(seconds) && seconds >= 0) {
                if (seconds * 1000 <= RETRY_MAX_DELAY_MS) {
                  backoffMs = seconds * 1000;
                } else {
                  // Melebihi 60 detik: jangan tunggu
                  return response;
                }
              }
            }

            await sleep(backoffMs);
            continue;
          }
          return response;
        }

        // 502 atau 504: boleh retry
        if (response.status === 502 || response.status === 504) {
          if (attempt < MAX_RETRIES) {
            const backoffMs =
              RETRY_BASE_DELAY_MS * (2 ** attempt) + Math.round(random() * 500);
            await sleep(backoffMs);
            continue;
          }
          return response;
        }

        return response;
      } catch (err) {
        lastError = err;
        const causeCode = err.cause?.code || err.code;
        const isTimeout =
          err.name === "TimeoutError" ||
          err.name === "AbortError" ||
          causeCode === "ETIMEDOUT";
        const isRetryableNetwork =
          causeCode === "ECONNRESET" || causeCode === "EAI_AGAIN";

        if ((isTimeout || isRetryableNetwork) && attempt < MAX_RETRIES) {
          const backoffMs =
            RETRY_BASE_DELAY_MS * (2 ** attempt) + Math.round(random() * 500);
          await sleep(backoffMs);
          continue;
        }

        throw err;
      }
    }

    if (lastResponse) return lastResponse;
    throw lastError;
  }

  async function robotsPolicyFor(pageUrl) {
    const hostname = new URL(pageUrl).hostname;
    currentHost = hostname;
    if (robotsCache.has(hostname)) {
      return robotsCache.get(hostname);
    }

    let policy;
    try {
      const robotsUrl = getRobotsUrl(pageUrl);
      emitStage("checking_robots", robotsUrl);
      const response = await fetchWithRetry(robotsUrl, {
        allowedHosts: crawlerConfig.allowedHosts,
        timeoutMs: crawlerConfig.requestTimeoutMs,
      });

      if (response.status === 404 || response.status === 410) {
        policy = {
          available: true,
          rules: [],
          crawlDelayMs: null,
          sitemaps: [],
          status: response.status,
        };
      } else if (response.status === 403 || response.status === 429) {
        const waf = detectWaf({
          status: response.status,
          headers: response.headers,
          body: response.body,
        });
        const isRateLimited = response.status === 429;
        const errorReason = isRateLimited ? "RATE_LIMITED" : "ACCESS_DENIED";
        const retryAfterVal = response.headers?.get?.("retry-after") || null;

        stoppedEarly = true;
        stopReason = errorReason;
        stopStatus = response.status;
        retryAfter = retryAfterVal;
        blockedBy = waf.blockedBy;

        logger.error?.(
          `Crawler stopped due to HTTP ${response.status} (${errorReason}) on ${sanitizeUrlForLog(robotsUrl)}.${retryAfterVal ? ` Retry-After: ${retryAfterVal}` : ""}${blockedBy ? ` Blocked by: ${blockedBy}` : ""}`,
        );

        policy = {
          available: false,
          stoppedEarly: true,
          rules: [],
          status: response.status,
          error: {
            code: errorReason,
            reason: errorReason,
            status: response.status,
            message:
              waf.message ||
              (isRateLimited
                ? `Batas laju permintaan terlampaui saat memeriksa robots.txt (HTTP 429).`
                : `Akses ke robots.txt ditolak (HTTP 403).`),
            ...(waf.blockedBy ? { blockedBy: waf.blockedBy } : {}),
          },
        };
      } else if (!response.ok) {
        const isAccessDenied =
          response.status === 403 || response.status === 401;
        const classifiedRobots = classifyHttpStatusError(response.status, {
          body: response.body,
        });
        policy = {
          available: false,
          rules: [],
          crawlDelayMs: null,
          sitemaps: [],
          status: response.status,
          error: {
            code: "ROBOTS_UNAVAILABLE",
            reason: isAccessDenied ? "ACCESS_DENIED" : "HTTP_ERROR",
            status: response.status,
            httpStatus: response.status,
            category: classifiedRobots.category,
            title: `Gagal Memeriksa robots.txt (${classifiedRobots.title})`,
            message: isAccessDenied
              ? `Akses ke robots.txt ditolak oleh server target (HTTP ${response.status}).`
              : `Pemeriksaan robots.txt gagal karena server mengembalikan HTTP ${response.status}. ${classifiedRobots.message}`,
            recommendation: classifiedRobots.recommendation,
            severity: classifiedRobots.severity,
          },
        };
      } else {
        const parsed = parseRobotsPolicy(response.body, CRAWLER_USER_AGENT);
        for (const sm of parsed.sitemaps) {
          if (!sitemapsSet.has(sm)) {
            sitemapsSet.add(sm);
            allSitemaps.push(sm);
          }
        }

        if (parsed.crawlDelayMs !== null) {
          if (parsed.crawlDelayMs > MAX_CRAWL_DELAY_MS) {
            stoppedEarly = true;
            stopReason = "CRAWL_DELAY_TOO_LARGE";
            stopStatus = null;
            logger.error?.(
              `Crawl-delay pada robots.txt (${parsed.crawlDelayMs} ms) melebihi batas 60 detik. Perayapan dihentikan.`,
            );
            policy = {
              available: false,
              stoppedEarly: true,
              rules: [],
              crawlDelayMs: parsed.crawlDelayMs,
              sitemaps: parsed.sitemaps,
              status: response.status,
              error: {
                code: "CRAWL_DELAY_TOO_LARGE",
                message:
                  "Crawl-delay pada robots.txt melebihi batas 60 detik. Perayapan dihentikan demi kepatuhan aturan situs.",
              },
            };
          } else {
            hostCrawlDelays.set(hostname, parsed.crawlDelayMs);
            policy = {
              available: true,
              rules: parsed.rules,
              crawlDelayMs: parsed.crawlDelayMs,
              sitemaps: parsed.sitemaps,
              status: response.status,
            };
          }
        } else {
          policy = {
            available: true,
            rules: parsed.rules,
            crawlDelayMs: null,
            sitemaps: parsed.sitemaps,
            status: response.status,
          };
        }
      }
    } catch (error) {
      const details = errorDetails(error);
      logFailure(logger, `${new URL(pageUrl).origin}/robots.txt`, details);
      let robotsMsg = `Pemeriksaan robots.txt gagal: ${details.message}`;
      if (details.code === "CONNECTION_REFUSED") {
        robotsMsg =
          "Host target tidak dapat dijangkau (koneksi ditolak saat memeriksa robots.txt). Server target mungkin tidak aktif.";
      } else if (details.code === "HOST_UNREACHABLE") {
        robotsMsg =
          "Host target tidak ditemukan pada DNS saat memeriksa robots.txt (host unreachable).";
      } else if (details.code === "REQUEST_TIMEOUT") {
        robotsMsg =
          "Waktu permintaan robots.txt habis (timeout). Server target tidak memberikan respons.";
      } else if (details.code === "SSRF_BLOCKED") {
        robotsMsg =
          "Pemeriksaan robots.txt diblokir oleh perlindungan SSRF (mengarah ke IP privat/terbatas).";
      } else if (details.code === "HOST_NOT_ALLOWED") {
        robotsMsg =
          "Host robots.txt berada di luar daftar domain yang diizinkan (allowed hosts).";
      } else if (details.sslWarning) {
        robotsMsg = `Pemeriksaan robots.txt mendeteksi ${details.sslWarning.title}: ${details.sslWarning.message}`;
      }
      policy = {
        available: false,
        rules: [],
        crawlDelayMs: null,
        sitemaps: [],
        error: {
          code: details.sslWarning
            ? details.sslWarning.code
            : "ROBOTS_UNAVAILABLE",
          reason: details.code,
          category: details.category || "network_error",
          title: details.title || "Pemeriksaan robots.txt Gagal",
          message: robotsMsg,
          recommendation:
            details.recommendation ||
            "Pastikan situs target aktif, DNS terhubung, dan /robots.txt dapat diakses.",
          severity: details.severity || "high",
          ...(details.sslWarning ? { sslWarning: details.sslWarning } : {}),
        },
      };
    }

    robotsCache.set(hostname, policy);
    return policy;
  }

  // Warm-up Homepage
  let warmUpDone = false;
  const startUrlObj = new URL(crawlerConfig.startUrl);
  const originHome = `${startUrlObj.origin}/`;

  if (crawlerConfig.sessionWarmup && crawlerConfig.startUrl !== originHome) {
    logger.info?.(`Melakukan session warm-up ke homepage: ${originHome}`);
    const homePolicy = await robotsPolicyFor(originHome);
    if (homePolicy.stoppedEarly) {
      // 403 atau 429 atau CRAWL_DELAY_TOO_LARGE pada warm-up robots
      const fetchTime = new Date(now()).toISOString();
      const failed = createFailedPage(
        crawlerConfig.startUrl,
        0,
        homePolicy.error,
        homePolicy.status || null,
        "",
        null,
        fetchTime,
      );
      results.push(failed);
      processedPages += 1;
      if (onPage) onPage(failed, buildSummary());
      return { pages: results, summary: buildSummary() };
    }

    if (!homePolicy.available || !isAllowedByRobots(originHome, homePolicy.rules)) {
      logger.warn?.("Homepage dilarang oleh robots.txt; warm-up dilewati.");
    } else {
      try {
        const warmUpRes = await fetchWithRetry(originHome, {
          expectedContentType: "text/html",
        });

        if (warmUpRes.status === 403 || warmUpRes.status === 429) {
          const waf = detectWaf({
            status: warmUpRes.status,
            headers: warmUpRes.headers,
            body: warmUpRes.body,
          });
          const errorReason =
            warmUpRes.status === 429 ? "RATE_LIMITED" : "ACCESS_DENIED";
          stoppedEarly = true;
          stopReason = errorReason;
          stopStatus = warmUpRes.status;
          retryAfter = warmUpRes.headers?.get?.("retry-after") || null;
          blockedBy = waf.blockedBy;

          const fetchTime = new Date(now()).toISOString();
          const classifiedWarmup = classifyHttpStatusError(warmUpRes.status, {
            body: warmUpRes.body,
            retryAfter,
            waf,
          });
          const triggerError = {
            ...classifiedWarmup,
            code: errorReason,
            ...(waf.blockedBy ? { blockedBy: waf.blockedBy } : {}),
          };

          logger.error?.(
            `Crawler stopped due to HTTP ${warmUpRes.status} (${errorReason}) during warm-up.${retryAfter ? ` Retry-After: ${retryAfter}` : ""}${blockedBy ? ` Blocked by: ${blockedBy}` : ""}`,
          );

          const failed = createFailedPage(
            crawlerConfig.startUrl,
            0,
            triggerError,
            warmUpRes.status,
            warmUpRes.contentType,
            null,
            fetchTime,
          );
          results.push(failed);
          processedPages += 1;
          if (onPage) onPage(failed, buildSummary());
          return { pages: results, summary: buildSummary() };
        }

        const wafCheck = detectWaf({
          status: warmUpRes.status,
          headers: warmUpRes.headers,
          body: warmUpRes.body,
        });
        if (wafCheck.isChallenge) {
          stoppedEarly = true;
          stopReason = "WAF_CHALLENGE";
          stopStatus = warmUpRes.status;
          blockedBy = wafCheck.blockedBy;

          const fetchTime = new Date(now()).toISOString();
          const triggerError = {
            code: "ACCESS_DENIED",
            category: "waf_blocked",
            httpStatus: warmUpRes.status,
            title: "Halaman Tantangan Keamanan / CAPTCHA (WAF)",
            message: wafCheck.message,
            recommendation:
              "Tambahkan whitelist IP atau User-Agent crawler pada konfigurasi Cloudflare/WAF situs target.",
            severity: "high",
            blockedBy: wafCheck.blockedBy,
          };

          logger.error?.(
            `Crawler stopped due to WAF challenge during warm-up.${blockedBy ? ` Blocked by: ${blockedBy}` : ""}`,
          );

          const failed = createFailedPage(
            crawlerConfig.startUrl,
            0,
            triggerError,
            warmUpRes.status,
            warmUpRes.contentType,
            null,
            fetchTime,
          );
          results.push(failed);
          processedPages += 1;
          if (onPage) onPage(failed, buildSummary());
          return { pages: results, summary: buildSummary() };
        }

        if (warmUpRes.ok) {
          warmUpDone = true;
          logger.info?.("Session warm-up homepage berhasil.");
        } else {
          logger.warn?.(
            `Session warm-up homepage menghasilkan HTTP ${warmUpRes.status}; perayapan tetap dilanjutkan.`,
          );
        }
      } catch (err) {
        logger.warn?.(
          `Session warm-up homepage gagal: ${err.message}; perayapan tetap dilanjutkan.`,
        );
      }
    }
  }

  const initialReferrer = warmUpDone ? originHome : null;
  queue.push({
    url: crawlerConfig.startUrl,
    depth: 0,
    referrer: initialReferrer,
  });

  while (queue.length > 0 && processedPages < crawlerConfig.maxPages) {
    const current = queue.shift();
    if (completedUrls.has(current.url)) {
      continue;
    }
    processedPages += 1;
    logger.info?.(`Crawling URL: ${sanitizeUrlForLog(current.url)}`);
    emitStage("fetching_page", current.url);
    const pageFetchedAt = new Date(now()).toISOString();

    const robotsPolicy = await robotsPolicyFor(current.url);
    if (robotsPolicy.stoppedEarly) {
      // Pemicu stop 403/429/CRAWL_DELAY_TOO_LARGE pada robots.txt
      const failed = createFailedPage(
        current.url,
        current.depth,
        robotsPolicy.error,
        robotsPolicy.status || null,
        "",
        null,
        pageFetchedAt,
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      break;
    }

    if (!robotsPolicy.available) {
      const error = robotsPolicy.error || {
        code: "ROBOTS_UNAVAILABLE",
        message:
          "Pemeriksaan robots.txt gagal; perayapan dihentikan demi kepatuhan aturan situs.",
      };
      logFailure(logger, current.url, error);
      const failed = createFailedPage(
        current.url,
        current.depth,
        error,
        robotsPolicy.status || null,
        "",
        null,
        pageFetchedAt,
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      continue;
    }

    if (!isAllowedByRobots(current.url, robotsPolicy.rules)) {
      const error = {
        code: "ROBOTS_DISALLOWED",
        reason: "ACCESS_DENIED",
        category: "robots_blocked",
        title: "Akses Dilarang oleh Aturan robots.txt",
        message: "Akses ke URL ini dilarang oleh aturan Disallow pada file robots.txt situs target.",
        recommendation:
          "Tinjau kebijakan file robots.txt situs target apabila URL tersebut seharusnya dapat dipantau.",
        severity: "medium",
      };
      const failed = createFailedPage(
        current.url,
        current.depth,
        error,
        null,
        "",
        null,
        pageFetchedAt,
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      continue;
    }

    let response;
    try {
      response = await fetchWithRetry(current.url, {
        referrer: current.referrer,
        expectedContentType: "text/html",
      });
    } catch (error) {
      const details = errorDetails(error);
      logFailure(logger, current.url, details);
      const failed = createFailedPage(
        current.url,
        current.depth,
        details,
        null,
        "",
        details.sslWarning,
        pageFetchedAt,
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      continue;
    }

    // Periksa status 403 atau 429
    if (response.status === 403 || response.status === 429) {
      const waf = detectWaf({
        status: response.status,
        headers: response.headers,
        body: response.body,
      });
      const errorReason =
        response.status === 429 ? "RATE_LIMITED" : "ACCESS_DENIED";
      const retryAfterVal = response.headers?.get?.("retry-after") || null;

      stoppedEarly = true;
      stopReason = errorReason;
      stopStatus = response.status;
      retryAfter = retryAfterVal;
      blockedBy = waf.blockedBy;

      const classifiedBlock = classifyHttpStatusError(response.status, {
        body: response.body,
        retryAfter: retryAfterVal,
        waf,
      });

      const triggerError = {
        ...classifiedBlock,
        code: errorReason,
        ...(waf.blockedBy ? { blockedBy: waf.blockedBy } : {}),
      };

      logger.error?.(
        `Crawler stopped due to HTTP ${response.status} (${errorReason}) on ${sanitizeUrlForLog(current.url)}.${retryAfterVal ? ` Retry-After: ${retryAfterVal}` : ""}${blockedBy ? ` Blocked by: ${blockedBy}` : ""}`,
      );

      const failed = createFailedPage(
        current.url,
        current.depth,
        triggerError,
        response.status,
        response.contentType,
        response.sslWarning,
        pageFetchedAt,
        {
          responseTimeMs: response.responseTimeMs,
          redirectTrail: response.redirectTrail,
        },
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      break;
    }

    // Periksa halaman tantangan WAF pada 200 atau 503
    const earlyWafCheck = detectWaf({
      status: response.status,
      headers: response.headers,
      body: response.body,
    });
    if (earlyWafCheck.isChallenge) {
      stoppedEarly = true;
      stopReason = "WAF_CHALLENGE";
      stopStatus = response.status;
      blockedBy = earlyWafCheck.blockedBy;

      const triggerError = {
        code: "ACCESS_DENIED",
        category: "waf_blocked",
        httpStatus: response.status,
        title: "Halaman Tantangan Keamanan / CAPTCHA (WAF)",
        message: earlyWafCheck.message,
        recommendation:
          "Tambahkan whitelist IP atau User-Agent crawler pada konfigurasi Cloudflare/WAF situs target.",
        severity: "high",
        blockedBy: earlyWafCheck.blockedBy,
      };

      logger.error?.(
        `Crawler stopped due to WAF challenge on ${sanitizeUrlForLog(current.url)}.${blockedBy ? ` Blocked by: ${blockedBy}` : ""}`,
      );

      const failed = createFailedPage(
        current.url,
        current.depth,
        triggerError,
        response.status,
        response.contentType,
        response.sslWarning,
        pageFetchedAt,
        {
          responseTimeMs: response.responseTimeMs,
          redirectTrail: response.redirectTrail,
        },
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      break;
    }

    if (!response.ok) {
      logFailure(logger, current.url, response.error);
      const failed = createFailedPage(
        current.url,
        current.depth,
        response.error,
        response.status,
        response.contentType,
        response.sslWarning,
        pageFetchedAt,
        {
          responseTimeMs: response.responseTimeMs,
          redirectTrail: response.redirectTrail,
        },
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      continue;
    }

    const parsedValidation = validateAndParseHtml(response.body);
    if (!parsedValidation.ok) {
      const details = parsedValidation.error || {
        code: "HTML_PARSE_FAILED",
        category: "html_error",
        title: "Struktur HTML Tidak Valid",
        message: "HTML gagal diurai karena struktur rusak atau kosong.",
        recommendation:
          "Periksa respons HTML halaman target secara langsung.",
        severity: "high",
      };
      logFailure(logger, current.url, details);
      const failed = createFailedPage(
        current.url,
        current.depth,
        details,
        response.status,
        response.contentType,
        response.sslWarning,
        pageFetchedAt,
        {
          responseTimeMs: response.responseTimeMs,
          redirectTrail: response.redirectTrail,
        },
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      continue;
    }

    const page = {
      title: parsedValidation.title,
      text: parsedValidation.text,
      links: [
        ...parsedValidation.links,
        ...(parsedValidation.metaRefreshTargets || []),
      ],
    };

    // Periksa kembali jika title halaman memuat penanda tantangan
    if (isChallengeContent(page.title, page.text)) {
      const waf = detectWaf({
        status: response.status,
        headers: response.headers,
        body: page.text,
        title: page.title,
      });
      stoppedEarly = true;
      stopReason = "WAF_CHALLENGE";
      stopStatus = response.status;
      blockedBy = waf.blockedBy;

      const triggerError = {
        code: "ACCESS_DENIED",
        category: "waf_blocked",
        httpStatus: response.status,
        title: "Halaman Tantangan Keamanan / CAPTCHA (WAF)",
        message: waf.message,
        recommendation:
          "Tambahkan whitelist IP atau User-Agent crawler pada konfigurasi Cloudflare/WAF situs target.",
        severity: "high",
        blockedBy: waf.blockedBy,
      };

      logger.error?.(
        `Crawler stopped due to WAF challenge page on ${sanitizeUrlForLog(current.url)}.${blockedBy ? ` Blocked by: ${blockedBy}` : ""}`,
      );

      const failed = createFailedPage(
        current.url,
        current.depth,
        triggerError,
        response.status,
        response.contentType,
        response.sslWarning,
        pageFetchedAt,
        {
          responseTimeMs: response.responseTimeMs,
          redirectTrail: response.redirectTrail,
        },
      );
      results.push(failed);
      completedUrls.add(current.url);
      if (onPage) onPage(failed, buildSummary());
      break;
    }

    const crawlWarnings = [...(parsedValidation.warnings || [])];
    if (response.downgradedFromHttps) {
      crawlWarnings.push({
        code: "HTTPS_TO_HTTP_DOWNGRADE",
        title: "Penurunan Keamanan Protokol (HTTPS ke HTTP)",
        message:
          "Halaman melakukan pengalihan (redirect) dari koneksi HTTPS terenkripsi menuju protokol HTTP biasa tanpa enkripsi.",
        severity: "medium",
      });
    }
    if (
      typeof response.responseTimeMs === "number" &&
      response.responseTimeMs >= Math.max(5000, Math.round(crawlerConfig.requestTimeoutMs * 0.7))
    ) {
      crawlWarnings.push({
        code: "SLOW_RESPONSE",
        title: "Waktu Respons Server Lambat",
        message: `Server membutuhkan waktu ${response.responseTimeMs} ms untuk merespons halaman ini (mendekati batas timeout ${crawlerConfig.requestTimeoutMs} ms).`,
        severity: "low",
      });
    }

    const pageLinks = [];
    const pageLinkSet = new Set();
    for (const rawLink of page.links) {
      let link;
      try {
        link = normalizeUrl(rawLink, response.finalUrl);
      } catch {
        continue;
      }

      if (pageLinkSet.has(link)) {
        continue;
      }

      pageLinkSet.add(link);
      pageLinks.push(link);

      if (!isAllowedUrl(link, crawlerConfig.allowedHosts)) {
        continue;
      }

      // Filter ekstensi non-HTML umum
      let parsedLink;
      try {
        parsedLink = new URL(link);
      } catch {
        continue;
      }
      const ext = path
        .extname(parsedLink.pathname)
        .replace(/^\./, "")
        .toLowerCase();
      if (NON_HTML_EXTENSIONS.has(ext)) {
        continue;
      }

      // Pada mode Save Page lokal, hanya antrekan sub-halaman yang benar-benar tersimpan
      // di mirror-html agar tidak memunculkan error 404 palsu untuk tautan yang belum disimpan.
      // Seluruh tautan tetap dipertahankan di pageLinks untuk dianalisis Link Detection Service.
      if (
        response.crawlSource === "local_saved_page" &&
        isSumbawaKabHostname(parsedLink.hostname) &&
        !hasSavedMirrorRoute(link, mirrorHtmlDir)
      ) {
        continue;
      }

      const nextDepth = current.depth + 1;
      if (
        current.depth < crawlerConfig.maxDepth &&
        !visitedUrls.has(link) &&
        !completedUrls.has(link)
      ) {
        visitedUrls.add(link);
        queue.push({
          url: link,
          depth: nextDepth,
          referrer: response.finalUrl,
        });
      }
    }

    completedUrls.add(current.url);
    completedUrls.add(response.finalUrl);
    visitedUrls.add(response.finalUrl);

    let detection;
    if (textDetectionClient) {
      logger.info?.(
        `Sending extracted text for ${sanitizeUrlForLog(response.finalUrl)} to Text Detection Service.`,
      );
      try {
        detection = await textDetectionClient.detect(page.text);
      } catch (error) {
        detection = detectionFailure(error);
        logFailure(logger, response.finalUrl, detection.error);
      }
    }

    if (
      !results.some(
        (result) => result.success && result.url === response.finalUrl,
      )
    ) {
      const pageResult = {
        url: response.finalUrl,
        status: response.status,
        contentType: response.contentType,
        title: page.title,
        text: page.text,
        html: response.body,
        links: pageLinks,
        depth: current.depth,
        fetchedAt: pageFetchedAt,
        success: true,
        crawl: {
          status: response.status,
          contentType: response.contentType,
          title: page.title,
        },
        ...(crawlWarnings.length > 0 ? { crawlWarnings } : {}),
        ...(typeof response.responseTimeMs === "number"
          ? { responseTimeMs: response.responseTimeMs }
          : {}),
        ...(Array.isArray(response.redirectTrail) && response.redirectTrail.length > 1
          ? { redirectTrail: response.redirectTrail }
          : {}),
        ...(response.sslWarning ? { sslWarning: response.sslWarning } : {}),
        ...(response.crawlSource ? { crawlSource: response.crawlSource } : {}),
        ...(response.savedPageFile ? { savedPageFile: response.savedPageFile } : {}),
        ...(detection ? { detection } : {}),
      };
      results.push(pageResult);
      if (onPage) onPage(pageResult, buildSummary());
    }
  }

  return {
    pages: results,
    summary: buildSummary(),
  };
}

async function crawl(config, dependencies = {}) {
  const result = await crawlWithSummary(config, dependencies);
  return result.pages;
}

module.exports = {
  crawl,
  crawlWithSummary,
  inspectRobotsForUrl,
};
