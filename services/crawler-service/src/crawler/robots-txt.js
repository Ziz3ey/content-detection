const { CRAWLER_USER_AGENT } = require("../config/crawler-config");
const { fetchResource } = require("../fetcher/http-fetcher");
const { normalizeUrl } = require("../utils/url");

function parseRobotsPolicy(
  content,
  userAgent = CRAWLER_USER_AGENT,
) {
  if (typeof content !== "string") {
    return { rules: [], crawlDelayMs: null, sitemaps: [] };
  }

  const groups = [];
  let currentGroup = null;
  let groupHasRules = false;
  const sitemaps = [];
  const seenSitemaps = new Set();

  for (const line of content.split(/\r?\n/)) {
    const cleanLine = line.split("#", 1)[0].trim();
    if (!cleanLine) {
      continue;
    }

    const separator = cleanLine.indexOf(":");
    if (separator === -1) {
      continue;
    }

    const directive = cleanLine.slice(0, separator).trim().toLowerCase();
    const value = cleanLine.slice(separator + 1).trim();

    if (directive === "sitemap") {
      if (value.length > 0) {
        try {
          const parsed = new URL(value);
          if (
            (parsed.protocol === "http:" || parsed.protocol === "https:") &&
            !seenSitemaps.has(parsed.href)
          ) {
            seenSitemaps.add(parsed.href);
            sitemaps.push(parsed.href);
          }
        } catch {
          // Abaikan URL sitemap yang tidak valid
        }
      }
      continue;
    }

    if (directive === "user-agent") {
      if (currentGroup === null || groupHasRules) {
        currentGroup = { agents: [], rules: [], crawlDelayMs: null };
        groups.push(currentGroup);
        groupHasRules = false;
      }
      currentGroup.agents.push(value.toLowerCase());
      continue;
    }

    if ((directive === "allow" || directive === "disallow") && currentGroup) {
      groupHasRules = true;
      if (value.length > 0) {
        currentGroup.rules.push({ allow: directive === "allow", path: value });
      }
      continue;
    }

    if (directive === "crawl-delay" && currentGroup) {
      groupHasRules = true;
      const parsed = parseFloat(value);
      if (!Number.isNaN(parsed) && Number.isFinite(parsed) && parsed >= 0) {
        currentGroup.crawlDelayMs = Math.round(parsed * 1000);
      }
      continue;
    }
  }

  const normalizedAgent = (userAgent || "").toLowerCase();
  const specificGroups = groups.filter((group) =>
    group.agents.some(
      (agent) => agent !== "*" && normalizedAgent.includes(agent),
    ),
  );
  const selectedGroups =
    specificGroups.length > 0
      ? specificGroups
      : groups.filter((group) => group.agents.includes("*"));

  const rules = selectedGroups.flatMap((group) => group.rules);
  let crawlDelayMs = null;
  for (const group of selectedGroups) {
    if (typeof group.crawlDelayMs === "number") {
      crawlDelayMs = group.crawlDelayMs;
      break;
    }
  }

  return { rules, crawlDelayMs, sitemaps };
}

function parseRobotsTxt(content, userAgent = "AcademicResearchCrawler/1.0") {
  return parseRobotsPolicy(content, userAgent).rules;
}

function isAllowedByRobots(urlValue, rules) {
  const url = new URL(urlValue);
  const target = `${url.pathname}${url.search}`;
  const matchingRules = rules
    .map((rule) => {
      const endAnchored = rule.path.endsWith("$");
      const path = endAnchored ? rule.path.slice(0, -1) : rule.path;
      const expression = path
        .split("*")
        .map((part) => part.replace(/[|\\{}()[\]^$+?.]/g, "\\$&"))
        .join(".*");

      return {
        ...rule,
        specificity: path.replace(/\*/g, "").length,
        matcher: new RegExp(`^${expression}${endAnchored ? "$" : ""}`),
      };
    })
    .filter((rule) => rule.matcher.test(target))
    .sort((left, right) => right.specificity - left.specificity);

  if (matchingRules.length === 0) {
    return true;
  }

  const mostSpecificLength = matchingRules[0].specificity;
  const equallySpecific = matchingRules.filter(
    (rule) => rule.specificity === mostSpecificLength,
  );
  return equallySpecific.some((rule) => rule.allow);
}

function getRobotsUrl(targetUrl) {
  const parsed = new URL(targetUrl);
  if (parsed.searchParams.has("robots")) {
    return `${parsed.origin}/robots.txt?robots=${encodeURIComponent(parsed.searchParams.get("robots"))}`;
  }
  if (parsed.pathname.startsWith("/robots-503")) {
    return `${parsed.origin}/robots-503/robots.txt`;
  }
  if (parsed.pathname.startsWith("/robots-disallow")) {
    return `${parsed.origin}/robots-disallow/robots.txt`;
  }
  return normalizeUrl("/robots.txt", targetUrl);
}

async function inspectRobotsForUrl(targetUrl, options = {}) {
  const userAgent = options.userAgent || CRAWLER_USER_AGENT;
  const timeoutMs = options.timeoutMs || 10000;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const rawHosts = options.allowedHosts || [new URL(targetUrl).hostname];
  const allowedHosts =
    rawHosts instanceof Set
      ? rawHosts
      : new Set(
          (Array.isArray(rawHosts) ? rawHosts : [rawHosts]).map((h) =>
            typeof h === "string" ? h.toLowerCase().trim() : h,
          ),
        );

  const robotsUrl = getRobotsUrl(targetUrl);
  let response;
  try {
    response = await fetchResource(robotsUrl, {
      allowedHosts,
      timeoutMs,
      fetchImpl,
    });
  } catch (error) {
    return {
      status: null,
      available: false,
      ruleCount: 0,
      crawlDelayMs: null,
      sitemaps: [],
      isAllowed: false,
      userAgent,
      error: {
        code: error.code || "REQUEST_FAILED",
        message: error.message || "Gagal menghubungi server untuk robots.txt.",
      },
    };
  }

  if (response.status === 404 || response.status === 410) {
    return {
      status: response.status,
      available: true,
      ruleCount: 0,
      crawlDelayMs: null,
      sitemaps: [],
      isAllowed: true,
      userAgent,
      error: null,
    };
  }

  if (!response.ok) {
    const isAccessDenied = response.status === 403 || response.status === 401;
    const isRateLimited = response.status === 429;
    return {
      status: response.status,
      available: false,
      ruleCount: 0,
      crawlDelayMs: null,
      sitemaps: [],
      isAllowed: false,
      userAgent,
      error: {
        code: "ROBOTS_UNAVAILABLE",
        reason: isRateLimited
          ? "RATE_LIMITED"
          : isAccessDenied
            ? "ACCESS_DENIED"
            : "HTTP_ERROR",
        message:
          response.error?.message ||
          `Pemeriksaan robots.txt gagal (HTTP ${response.status}).`,
      },
    };
  }

  const parsed = parseRobotsPolicy(response.body, userAgent);
  const isAllowed = isAllowedByRobots(targetUrl, parsed.rules);

  return {
    status: response.status,
    available: true,
    ruleCount: parsed.rules.length,
    crawlDelayMs: parsed.crawlDelayMs,
    sitemaps: parsed.sitemaps,
    isAllowed,
    userAgent,
    error: null,
  };
}

module.exports = {
  getRobotsUrl,
  inspectRobotsForUrl,
  isAllowedByRobots,
  parseRobotsPolicy,
  parseRobotsTxt,
};
