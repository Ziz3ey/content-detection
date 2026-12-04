const { crawl, crawlWithSummary } = require("./crawler/crawler");
const { parseHtml, validateAndParseHtml } = require("./parser/html-parser");
const {
  inspectRobotsForUrl,
  isAllowedByRobots,
  parseRobotsPolicy,
  parseRobotsTxt,
} = require("./crawler/robots-txt");
const {
  isAllowedUrl,
  normalizeAllowedHost,
  normalizeUrl,
} = require("./utils/url");
const { validateCrawlerConfig } = require("./config/crawler-config");
const { loadTextDetectionConfig } = require("./config/text-detection-config");
const { TextDetectionClient } = require("./client/text-detection-client");

module.exports = {
  crawl,
  crawlWithSummary,
  inspectRobotsForUrl,
  isAllowedByRobots,
  isAllowedUrl,
  loadTextDetectionConfig,
  normalizeAllowedHost,
  normalizeUrl,
  parseHtml,
  validateAndParseHtml,
  parseRobotsPolicy,
  parseRobotsTxt,
  validateCrawlerConfig,
  TextDetectionClient,
};
