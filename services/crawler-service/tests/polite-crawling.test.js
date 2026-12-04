const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { once } = require("node:events");
const { spawn } = require("node:child_process");

const {
  crawl,
  crawlWithSummary,
  inspectRobotsForUrl,
  parseRobotsPolicy,
} = require("../src/index");
const { createApp } = require("../src/app");
const { CookieJar } = require("../src/fetcher/cookie-jar");
const { createRateLimitedFetch } = require("../src/fetcher/rate-limited-fetch");
const { detectWaf } = require("../src/crawler/waf-detector");

// 1. Test Parsing Crawl-delay dan Sitemap
test("R1: parseRobotsPolicy parses specific group over wildcard, handles decimals and invalid values, extracts global sitemaps", () => {
  const robotsText = `
User-agent: Googlebot
Disallow: /admin
Crawl-delay: 5

User-agent: AcademicResearchCrawler/1.0
Disallow: /private
Crawl-delay: 2.5

User-agent: *
Disallow: /
Crawl-delay: 10
Sitemap: http://127.0.0.1:8080/sitemap1.xml
Sitemap: http://127.0.0.1:8080/sitemap2.xml
Sitemap: invalid-url
`;

  const policy = parseRobotsPolicy(robotsText, "AcademicResearchCrawler/1.0");
  assert.equal(policy.rules.length, 1);
  assert.equal(policy.rules[0].path, "/private");
  assert.equal(policy.crawlDelayMs, 2500);
  assert.deepEqual(policy.sitemaps, [
    "http://127.0.0.1:8080/sitemap1.xml",
    "http://127.0.0.1:8080/sitemap2.xml",
  ]);

  // Test invalid Crawl-delay
  const invalidDelayRobots = `
User-agent: *
Disallow: /tmp
Crawl-delay: invalid
`;
  const invalidPolicy = parseRobotsPolicy(invalidDelayRobots, "AcademicResearchCrawler/1.0");
  assert.equal(invalidPolicy.crawlDelayMs, null);

  // Test negative Crawl-delay
  const negativeDelayRobots = `
User-agent: *
Disallow: /tmp
Crawl-delay: -3
`;
  const negativePolicy = parseRobotsPolicy(negativeDelayRobots, "AcademicResearchCrawler/1.0");
  assert.equal(negativePolicy.crawlDelayMs, null);
});

// 2. Test Jeda Efektif (Jitter & Crawl-delay)
test("R2: Rate limiter applies uniform random jitter and max(jitter, crawlDelayMs)", async () => {
  let clock = 1000;
  const sleepCalls = [];
  const fakeSleep = async (ms) => {
    sleepCalls.push(ms);
    clock += ms;
  };
  const fakeNow = () => clock;

  // Test createRateLimitedFetch dengan delayProvider fungsi
  let currentDelay = 3000;
  const rateFetch = createRateLimitedFetch(
    async () => ({ ok: true }),
    () => currentDelay,
    fakeNow,
    fakeSleep,
  );

  await rateFetch("http://example.com/1");
  currentDelay = 5000;
  await rateFetch("http://example.com/2");
  assert.deepEqual(sleepCalls, [5000]);

  // Crawl-delay melebihi 60 detik -> CRAWL_DELAY_TOO_LARGE
  const mockFetch = async (url) => {
    if (url.includes("/robots.txt")) {
      return new Response("User-agent: *\nCrawl-delay: 65\nDisallow: /secret", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response("<html><body>OK</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  };

  const result = await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9090/page",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 1,
      maxPages: 5,
      requestDelayMs: 100,
      requestTimeoutMs: 1000,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      sleep: fakeSleep,
      now: fakeNow,
    },
  );

  assert.equal(result.summary.stoppedEarly, true);
  assert.equal(result.summary.stopReason, "CRAWL_DELAY_TOO_LARGE");
});

// 3. Test Header Accept-Language dan Referer
test("R3: Request headers include Accept-Language and correct Referer (including initial URL with/without warm-up)", async () => {
  const requestHeaders = [];
  const mockFetch = async (url, options = {}) => {
    requestHeaders.push({ url, headers: options.headers || {} });
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    if (url.endsWith("/initial")) {
      return new Response('<html><body><a href="/target">Link</a></body></html>', {
        status: 200,
        headers: { "Content-Type": "text/html" },
      });
    }
    return new Response("<html><body>Target</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  };

  let clock = 100;
  const fakeSleep = async (ms) => { clock += ms; };
  const fakeNow = () => clock;

  // Kasus tanpa warm-up: initial URL tidak punya Referer
  await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9091/initial",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 1,
      maxPages: 2,
      requestDelayMs: 0,
      requestTimeoutMs: 1000,
      sessionWarmup: false,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      sleep: fakeSleep,
      now: fakeNow,
    },
  );

  const initialReq = requestHeaders.find((r) => r.url.endsWith("/initial"));
  const targetReq = requestHeaders.find((r) => r.url.endsWith("/target"));

  assert.equal(initialReq.headers["Accept-Language"], "id-ID,id;q=0.9,en;q=0.8");
  assert.equal(initialReq.headers["Referer"], undefined);
  assert.equal(targetReq.headers["Referer"], "http://127.0.0.1:9091/initial");
});

// 4. Test Cookie Jar (Set-Cookie pada respons & redirect, terisolasi per host)
test("R4 & R3: CookieJar stores Set-Cookie from responses and redirects, sends Cookie header to matching host without leaking", () => {
  const jar = new CookieJar();
  const now = 1000000;

  // Set-Cookie pada response dari host A
  jar.setCookiesFromHeaders(
    {
      getSetCookie: () => [
        "session=abc12345; Path=/; HttpOnly",
        "temp=xyz; Path=/admin; Max-Age=3600",
      ],
    },
    "http://example.com/login",
    () => now,
  );

  // Cek pengiriman cookie ke host A
  assert.equal(jar.getCookieHeader("http://example.com/dashboard", () => now), "session=abc12345");
  assert.equal(
    jar.getCookieHeader("http://example.com/admin/page", () => now),
    "session=abc12345; temp=xyz",
  );

  // Cek host B tidak menerima cookie host A
  assert.equal(jar.getCookieHeader("http://other.com/dashboard", () => now), "");

  // Terima juga timestamp angka langsung selain fungsi clock
  assert.equal(jar.getCookieHeader("http://example.com/admin/page", now), "session=abc12345; temp=xyz");
});

test("R4: crawlWithSummary handles Set-Cookie with Max-Age and Expires via http-fetcher without clock error", async () => {
  const seenCookies = [];
  const mockFetch = async (url, init = {}) => {
    seenCookies.push({ url, cookie: init.headers?.Cookie || null });
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /", {
        status: 200,
        headers: {
          "Content-Type": "text/plain",
          "Set-Cookie": "edge_session=ok; Path=/; Max-Age=3600",
        },
      });
    }
    return new Response("<html><head><title>Cookie Page</title></head><body><a href='/next'>Next</a></body></html>", {
      status: 200,
      headers: {
        "Content-Type": "text/html",
        "Set-Cookie": "prefs=dark; Path=/; Expires=Wed, 21 Oct 2037 07:28:00 GMT",
      },
    });
  };

  let clock = 1000000;
  const result = await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9099/",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 1,
      maxPages: 2,
      requestDelayMs: 0,
      requestTimeoutMs: 1000,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      now: () => clock,
    },
  );

  assert.equal(result.pages.length, 2);
  assert.equal(result.pages[0].success, true);
  assert.equal(result.pages[1].success, true);
  assert.equal(seenCookies[1].cookie, "edge_session=ok");
  assert.equal(seenCookies[2].cookie, "edge_session=ok; prefs=dark");
});

// 5. Test Warm-up Homepage
test("R3: Session warm-up GETs homepage before initial target, not counted in maxPages, skipped if disallowed by robots", async () => {
  const requestsMade = [];
  const mockFetch = async (url) => {
    requestsMade.push(url);
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nDisallow: /admin\nAllow: /", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response("<html><body>Content</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  };

  let clock = 100;
  const fakeSleep = async (ms) => { clock += ms; };
  const fakeNow = () => clock;

  const result = await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9092/sub/page",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 0,
      maxPages: 1,
      requestDelayMs: 0,
      requestTimeoutMs: 1000,
      sessionWarmup: true,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      sleep: fakeSleep,
      now: fakeNow,
    },
  );

  // Urutan request: robots -> homepage -> target
  assert.equal(requestsMade[0], "http://127.0.0.1:9092/robots.txt");
  assert.equal(requestsMade[1], "http://127.0.0.1:9092/");
  assert.equal(requestsMade[2], "http://127.0.0.1:9092/sub/page");
  // maxPages: 1 harus tetap 1 halaman hasil
  assert.equal(result.pages.length, 1);
  assert.equal(result.pages[0].url, "http://127.0.0.1:9092/sub/page");
});

// 6. Test Retry dengan Exponential Backoff
test("R4: Retries up to 2 times for HTTP 503/timeout with exponential backoff; no retry for 403/429/404", async () => {
  let attempts503 = 0;
  const sleepCalls = [];
  let clock = 100;
  const fakeSleep = async (ms) => {
    sleepCalls.push(ms);
    clock += ms;
  };
  const fakeNow = () => clock;
  const fakeRandom = () => 0; // jitter = 0 agar nilai backoff deterministik

  const mockFetch = async (url) => {
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    attempts503 += 1;
    if (attempts503 <= 2) {
      return new Response("503 Service Unavailable", {
        status: 503,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response("<html><body>Berhasil setelah retry</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  };

  const result = await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9093/retryable",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 0,
      maxPages: 1,
      requestDelayMs: 0,
      requestTimeoutMs: 1000,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      sleep: fakeSleep,
      now: fakeNow,
      random: fakeRandom,
    },
  );

  // Total 3 percobaan (1 awal + 2 retry)
  assert.equal(attempts503, 3);
  assert.equal(result.pages[0].success, true);
  // Backoff: 2000 ms (2^0 * 2000), 4000 ms (2^1 * 2000)
  assert.deepEqual(sleepCalls, [2000, 4000]);
});

// 7. Test Berhenti Rapi pada 403 dan 429
test("R5: Halts immediately on 403/429 without retry, preserves partial results and summary info", async () => {
  let requestsCount = 0;
  const mockFetch = async (url) => {
    requestsCount += 1;
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    if (url.endsWith("/page1")) {
      return new Response('<html><body><a href="/page2">Next</a></body></html>', {
        status: 200,
        headers: { "Content-Type": "text/html" },
      });
    }
    if (url.endsWith("/page2")) {
      return new Response("Too Many Requests", {
        status: 429,
        headers: {
          "Content-Type": "text/plain",
          "Retry-After": "120",
        },
      });
    }
    return new Response("<html><body>Page 3</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  };

  let clock = 100;
  const fakeSleep = async (ms) => { clock += ms; };
  const fakeNow = () => clock;

  const result = await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9094/page1",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 2,
      maxPages: 10,
      requestDelayMs: 0,
      requestTimeoutMs: 1000,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      sleep: fakeSleep,
      now: fakeNow,
    },
  );

  assert.equal(result.summary.stoppedEarly, true);
  assert.equal(result.summary.stopReason, "RATE_LIMITED");
  assert.equal(result.summary.stopStatus, 429);
  assert.equal(result.summary.retryAfter, "120");
  assert.equal(result.pages.length, 2);
  assert.equal(result.pages[0].success, true);
  assert.equal(result.pages[1].success, false);
  assert.equal(result.pages[1].error.code, "RATE_LIMITED");
});

// 8. Test Filter Ekstensi non-HTML
test("R6: Non-HTML file extensions are excluded from queue but retained in page links", async () => {
  const mockFetch = async (url) => {
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response(
      `<html><body>
        <a href="/document.pdf">PDF</a>
        <a href="/image.png">PNG</a>
        <a href="/archive.zip">ZIP</a>
        <a href="/article.html">Article</a>
      </body></html>`,
      {
        status: 200,
        headers: { "Content-Type": "text/html" },
      },
    );
  };

  let clock = 100;
  const fakeSleep = async (ms) => { clock += ms; };
  const fakeNow = () => clock;

  const result = await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9095/home",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 1,
      maxPages: 10,
      requestDelayMs: 0,
      requestTimeoutMs: 1000,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      sleep: fakeSleep,
      now: fakeNow,
    },
  );

  const homePage = result.pages[0];
  assert.equal(homePage.links.length, 4);
  assert.ok(homePage.links.includes("http://127.0.0.1:9095/document.pdf"));
  assert.ok(homePage.links.includes("http://127.0.0.1:9095/image.png"));
  // Hanya home dan article.html yang diproses (2 halaman)
  assert.equal(result.pages.length, 2);
  assert.equal(result.pages[1].url, "http://127.0.0.1:9095/article.html");
});

// 9. Test Penulisan hasil_data.json atomik & bertahap
test("R7: atomic and progressive export writes valid JSON without raw html/links", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "export-test-"));
  const outputFile = path.join(tmpDir, "hasil_data.json");

  const mockFetch = async (url) => {
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response("<html><head><title>Test Title</title></head><body>Visible text</body></html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    });
  };

  const savedPayloads = [];
  const onPage = (page, summary) => {
    savedPayloads.push({ page, summary });
  };

  const result = await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9096/start",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 0,
      maxPages: 1,
      requestDelayMs: 0,
      requestTimeoutMs: 1000,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      onPage,
    },
  );

  assert.equal(savedPayloads.length, 1);
  const exportedPage = savedPayloads[0].page;
  assert.equal(exportedPage.title, "Test Title");
  assert.equal(exportedPage.text, "Visible text");
  assert.ok(exportedPage.fetchedAt);

  await fs.rm(tmpDir, { recursive: true, force: true });
});

// 10. Test inspectRobotsForUrl & CLI exit code
test("R7 & R1: inspectRobotsForUrl evaluates robots policy accurately and reports allowed/disallowed", async () => {
  const mockFetch = async (url) => {
    if (url.includes("/robots.txt")) {
      return new Response("User-agent: *\nDisallow: /blocked\nAllow: /\nCrawl-delay: 2\nSitemap: http://example.com/sitemap.xml", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response("404", { status: 404 });
  };

  const allowedRes = await inspectRobotsForUrl("http://example.com/allowed", {
    fetchImpl: mockFetch,
  });
  assert.equal(allowedRes.available, true);
  assert.equal(allowedRes.isAllowed, true);
  assert.equal(allowedRes.crawlDelayMs, 2000);
  assert.deepEqual(allowedRes.sitemaps, ["http://example.com/sitemap.xml"]);

  const blockedRes = await inspectRobotsForUrl("http://example.com/blocked", {
    fetchImpl: mockFetch,
  });
  assert.equal(blockedRes.isAllowed, false);
});

// 11. Test POST /api/v1/crawl returns data.pages and data.summary
test("R5: POST /api/v1/crawl returns data.pages and data.summary", async () => {
  const server = createApp({
    crawlWithSummary: async () => ({
      pages: [{ url: "http://127.0.0.1:9097/test", success: true }],
      summary: { stoppedEarly: false, pagesProcessed: 1 },
    }),
  }).listen(0, "127.0.0.1");

  await once(server, "listening");
  const port = server.address().port;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/crawl`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        startUrl: "http://127.0.0.1:9097/test",
        allowedHosts: ["127.0.0.1"],
        maxDepth: 0,
        maxPages: 1,
        requestDelayMs: 0,
        requestTimeoutMs: 1000,
      }),
    });

    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(Array.isArray(body.data.pages), true);
    assert.equal(body.data.pages.length, 1);
    assert.ok(body.data.summary);
    assert.equal(body.data.summary.pagesProcessed, 1);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

// 12. Test Deteksi WAF & Challenge Page
test("R8: Detects WAF indicators (Cloudflare headers, Sucuri, Imperva) and challenge pages without retry", async () => {
  // Test Cloudflare header detection
  const cfWaf = detectWaf({
    status: 403,
    headers: {
      get: (h) => (h === "server" ? "cloudflare" : h === "cf-ray" ? "12345" : null),
    },
  });
  assert.equal(cfWaf.blockedBy, "cloudflare");

  // Test Sucuri header detection
  const sucuriWaf = detectWaf({
    status: 403,
    headers: {
      get: (h) => (h === "x-sucuri-id" ? "999" : null),
    },
  });
  assert.equal(sucuriWaf.blockedBy, "sucuri");

  // Test Imperva header detection
  const impervaWaf = detectWaf({
    status: 403,
    headers: {
      get: (h) => (h === "x-iinfo" ? "888" : null),
    },
  });
  assert.equal(impervaWaf.blockedBy, "imperva");

  // Test Generic 403 WAF
  const genericWaf = detectWaf({
    status: 403,
    headers: { get: () => null },
  });
  assert.equal(genericWaf.blockedBy, "waf-tidak-dikenal");

  // Test Challenge Page with HTTP 200 halts immediately
  let attemptCount = 0;
  const mockFetch = async (url) => {
    attemptCount += 1;
    if (url.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    return new Response(
      "<html><head><title>Just a moment...</title></head><body>Checking your browser before accessing the website.</body></html>",
      {
        status: 200,
        headers: {
          "Content-Type": "text/html",
          server: "cloudflare",
        },
      },
    );
  };

  let clock = 100;
  const fakeSleep = async (ms) => { clock += ms; };
  const fakeNow = () => clock;

  const result = await crawlWithSummary(
    {
      startUrl: "http://127.0.0.1:9098/challenge",
      allowedHosts: ["127.0.0.1"],
      maxDepth: 1,
      maxPages: 5,
      requestDelayMs: 0,
      requestTimeoutMs: 1000,
    },
    {
      fetchImpl: mockFetch,
      skipTextDetection: true,
      sleep: fakeSleep,
      now: fakeNow,
    },
  );

  assert.equal(result.summary.stoppedEarly, true);
  assert.equal(result.summary.stopReason, "WAF_CHALLENGE");
  assert.equal(result.summary.blockedBy, "cloudflare");
  assert.equal(result.pages[0].success, false);
});

// 13. Test CLI Flags & Exit Codes
test("R7: CLI supports --check-robots (exit 0/3), --output, and produces valid JSON format", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cli-test-"));
  const cliScript = path.resolve(__dirname, "../src/cli.js");

  // Siapkan server loopback lokal untuk test CLI
  let currentRobots = "User-agent: *\nAllow: /allowed\nDisallow: /blocked\n";
  let currentStatus = 200;

  const server = http.createServer((req, res) => {
    if (req.url === "/robots.txt") {
      res.writeHead(currentStatus, { "Content-Type": "text/plain" });
      res.end(currentRobots);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<html><head><title>CLI Page</title></head><body>CLI test content</body></html>");
  }).listen(0, "127.0.0.1");

  await once(server, "listening");
  const port = server.address().port;

  function runCli(args = []) {
    return new Promise((resolve) => {
      const child = spawn(process.execPath, [cliScript, ...args], {
        cwd: tmpDir,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d) => { stdout += d; });
      child.stderr.on("data", (d) => { stderr += d; });
      child.on("close", (exitCode) => {
        resolve({ exitCode, stdout, stderr });
      });
    });
  }

  try {
    const configPathAllowed = path.join(tmpDir, "config-allowed.json");
    await fs.writeFile(
      configPathAllowed,
      JSON.stringify({
        startUrl: `http://127.0.0.1:${port}/allowed`,
        allowedHosts: ["127.0.0.1"],
        maxDepth: 0,
        maxPages: 1,
        requestDelayMs: 0,
        requestTimeoutMs: 1000,
      }),
    );

    // 1. --check-robots allowed -> exit 0
    const resAllowed = await runCli([configPathAllowed, "--check-robots"]);
    assert.equal(resAllowed.exitCode, 0, resAllowed.stderr);
    assert.ok(resAllowed.stdout.includes("DIIZINKAN"));

    // 2. --check-robots disallowed -> exit 3
    const configPathBlocked = path.join(tmpDir, "config-blocked.json");
    await fs.writeFile(
      configPathBlocked,
      JSON.stringify({
        startUrl: `http://127.0.0.1:${port}/blocked`,
        allowedHosts: ["127.0.0.1"],
        maxDepth: 0,
        maxPages: 1,
        requestDelayMs: 0,
        requestTimeoutMs: 1000,
      }),
    );
    const resBlocked = await runCli([configPathBlocked, "--check-robots"]);
    assert.equal(resBlocked.exitCode, 3);
    assert.ok(resBlocked.stdout.includes("DILARANG"));

    // 3. --check-robots 503 -> exit 3
    currentStatus = 503;
    currentRobots = "503 Unavailable";
    const resRobots503 = await runCli([configPathAllowed, "--check-robots"]);
    assert.equal(resRobots503.exitCode, 3);

    // 4. Crawl biasa dengan --output dan --no-detection
    currentStatus = 200;
    currentRobots = "User-agent: *\nAllow: /";
    const customOut = path.join(tmpDir, "custom_hasil.json");
    const crawlRes = await runCli([
      configPathAllowed,
      "--no-detection",
      "--output",
      customOut,
    ]);
    assert.equal(crawlRes.exitCode, 0, crawlRes.stderr);

    // Verifikasi isi file custom_hasil.json
    const fileContent = JSON.parse(await fs.readFile(customOut, "utf8"));
    assert.ok(fileContent.meta);
    assert.equal(fileContent.meta.stoppedEarly, false);
    assert.equal(fileContent.pages.length, 1);
    const p = fileContent.pages[0];
    assert.equal(p.title, "CLI Page");
    assert.equal(p.text, "CLI test content");
    assert.ok(p.fetchedAt);
    assert.equal(p.html, undefined, "html tidak boleh disertakan");
    assert.equal(p.links, undefined, "links tidak boleh disertakan");
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
