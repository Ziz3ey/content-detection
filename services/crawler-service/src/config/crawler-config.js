const { CrawlerError } = require("../utils/crawler-error");
const {
  isAllowedUrl,
  normalizeAllowedHost,
  normalizeUrl,
} = require("../utils/url");

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const CRAWLER_USER_AGENT = "AcademicResearchCrawler/1.0";
const HTTP_PORT = process.env.PORT ? Number(process.env.PORT) : 3001;
const MAX_CRAWL_REQUEST_BYTES = 64 * 1024;
const MAX_CRAWL_DELAY_MS = 60000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 2000;
const RETRY_MAX_DELAY_MS = 60000;
const NON_HTML_EXTENSIONS = new Set([
  "pdf", "jpg", "jpeg", "png", "gif", "webp", "svg", "ico",
  "zip", "rar", "7z", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  "mp3", "mp4", "avi",
]);

function requireInteger(value, name, minimum) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new TypeError(
      `${name} must be an integer greater than or equal to ${minimum}.`,
    );
  }
}

function validateCrawlerConfig(config) {
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    throw new TypeError("Crawler config must be an object.");
  }

  const startUrl = normalizeUrl(config.startUrl);
  if (!Array.isArray(config.allowedHosts) || config.allowedHosts.length === 0) {
    throw new TypeError("allowedHosts must contain at least one hostname.");
  }

  const allowedHosts = new Set(config.allowedHosts.map(normalizeAllowedHost));
  if (!isAllowedUrl(startUrl, allowedHosts)) {
    throw new CrawlerError(
      "START_HOST_NOT_ALLOWED",
      "startUrl host is not in allowedHosts.",
    );
  }

  requireInteger(config.maxDepth, "maxDepth", 0);
  requireInteger(config.maxPages, "maxPages", 1);
  requireInteger(config.requestDelayMs, "requestDelayMs", 0);
  if (config.requestDelayMaxMs !== undefined && config.requestDelayMaxMs !== null) {
    requireInteger(config.requestDelayMaxMs, "requestDelayMaxMs", config.requestDelayMs);
  }
  requireInteger(config.requestTimeoutMs, "requestTimeoutMs", 1);
  if (config.sessionWarmup !== undefined && typeof config.sessionWarmup !== "boolean") {
    throw new TypeError("sessionWarmup must be a boolean.");
  }

  return {
    startUrl,
    allowedHosts,
    maxDepth: config.maxDepth,
    maxPages: config.maxPages,
    requestDelayMs: config.requestDelayMs,
    requestDelayMaxMs:
      config.requestDelayMaxMs !== undefined && config.requestDelayMaxMs !== null
        ? config.requestDelayMaxMs
        : null,
    requestTimeoutMs: config.requestTimeoutMs,
    sessionWarmup: Boolean(config.sessionWarmup),
  };
}

module.exports = {
  CRAWLER_USER_AGENT,
  HTTP_PORT,
  MAX_CRAWL_DELAY_MS,
  MAX_CRAWL_REQUEST_BYTES,
  MAX_RESPONSE_BYTES,
  MAX_RETRIES,
  NON_HTML_EXTENSIONS,
  RETRY_BASE_DELAY_MS,
  RETRY_MAX_DELAY_MS,
  validateCrawlerConfig,
};
