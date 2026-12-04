const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const net = require("node:net");

const { crawlWithSummary, validateAndParseHtml } = require("../src/index");
const { classifyHttpStatusError } = require("../src/utils/crawl-error-catalog");

function startFixtureServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

function getUnusedLocalPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

function makeConfig(baseUrl, overrides = {}) {
  return {
    startUrl: baseUrl,
    allowedHosts: ["127.0.0.1"],
    maxDepth: 1,
    maxPages: 10,
    concurrency: 2,
    requestTimeoutMs: 250,
    respectRobotsTxt: false,
    requestDelayMs: 0,
    maxRetries: 0,
    ...overrides,
  };
}

describe("Crawler Error, Empty/Malformed HTML, & Soft-Obstacle Detection", () => {
  describe("validateAndParseHtml", () => {
    it("detects empty, whitespace-only, and blank HTML skeleton documents", () => {
      for (const emptyDoc of [
        "",
        "   \r\n\t  ",
        "<!doctype html><html><head></head><body>   </body></html>",
      ]) {
        const res = validateAndParseHtml(emptyDoc);
        assert.equal(res.ok, false);
        assert.equal(res.error.code, "EMPTY_HTML");
        assert.ok(res.error.message.length > 10);
        assert.ok(res.error.recommendation.length > 5);
      }
    });

    it("detects empty JS/SPA shell with no rendered content", () => {
      const spaShell =
        '<!doctype html><html><head></head><body><div id="root"></div><script src="/static/main.js"></script></body></html>';
      const res = validateAndParseHtml(spaShell);
      assert.equal(res.ok, false);
      assert.equal(res.error.code, "EMPTY_HTML");
      assert.equal(res.error.subCode, "EMPTY_JS_SHELL");
    });

    it("preserves validity for minimal titled HTML pages without breaking existing contracts", () => {
      const res = validateAndParseHtml("<html><head><title>Page title</title></head></html>");
      assert.equal(res.ok, true);
      assert.equal(res.title, "Page title");
    });

    it("detects binary corruption, non-HTML markup, unclosed <script>/<style>, unclosed comments, and truncated HTML", () => {
      const binaryRes = validateAndParseHtml("<html>\u0000\u0001\u0002corrupt</html>");
      assert.equal(binaryRes.ok, false);
      assert.equal(binaryRes.error.code, "MALFORMED_HTML");
      assert.equal(binaryRes.error.subCode, "CORRUPTED_ENCODING");

      const plainRes = validateAndParseHtml("plain text without any html tags whatsoever");
      assert.equal(plainRes.ok, false);
      assert.equal(plainRes.error.code, "MALFORMED_HTML");
      assert.equal(plainRes.error.subCode, "NO_HTML_TAGS");

      const unclosedScript = validateAndParseHtml(
        "<html><body><script>const broken = true;</body></html>",
      );
      assert.equal(unclosedScript.ok, false);
      assert.equal(unclosedScript.error.code, "MALFORMED_HTML");
      assert.equal(unclosedScript.error.subCode, "UNCLOSED_SCRIPT_TAG");

      const unclosedStyle = validateAndParseHtml(
        "<html><head><style>body { color: red; </head><body>Hi</body></html>",
      );
      assert.equal(unclosedStyle.ok, false);
      assert.equal(unclosedStyle.error.code, "MALFORMED_HTML");
      assert.equal(unclosedStyle.error.subCode, "UNCLOSED_STYLE_TAG");

      const unclosedComment = validateAndParseHtml(
        "<html><body><!-- comment swallows body <p>Hidden</p></body></html>",
      );
      assert.equal(unclosedComment.ok, false);
      assert.equal(unclosedComment.error.code, "MALFORMED_HTML");
      assert.equal(unclosedComment.error.subCode, "UNCLOSED_HTML_COMMENT");

      const truncatedHtml = validateAndParseHtml(
        '<!doctype html><html><head><title>Cut off</title></head><body><div class="half',
      );
      assert.equal(truncatedHtml.ok, false);
      assert.equal(truncatedHtml.error.code, "MALFORMED_HTML");
      assert.equal(truncatedHtml.error.subCode, "TRUNCATED_HTML");
    });

    it("detects soft obstacles returning HTTP 200 (Soft 404, DB Error, Fatal PHP, Maintenance, Suspended, Default Server Page, Directory Listing)", () => {
      const cases = [
        [
          "<html><head><title>Error</title></head><body><h1>Error establishing a database connection</h1></body></html>",
          "DATABASE_ERROR",
        ],
        [
          "<html><body><b>Fatal error</b>: Uncaught Error: Call to undefined function foo() on line 42</body></html>",
          "SERVER_FATAL_ERROR",
        ],
        [
          "<html><head><title>Welcome to nginx!</title></head><body><h1>Welcome to nginx!</h1></body></html>",
          "DEFAULT_SERVER_PAGE",
        ],
        [
          "<html><head><title>Index of /</title></head><body><h1>Index of /</h1><a href='secret/'>secret/</a></body></html>",
          "DIRECTORY_LISTING",
        ],
        [
          "<html><head><title>Account Suspended</title></head><body><p>This Account has been suspended. Contact billing.</p></body></html>",
          "ACCOUNT_SUSPENDED",
        ],
        [
          "<html><head><title>404 Not Found</title></head><body><h1>Halaman tidak ditemukan</h1><p>Maaf, halaman yang Anda cari tidak tersedia.</p></body></html>",
          "SOFT_404",
        ],
        [
          "<html><head><title>Site Under Maintenance</title></head><body><h1>Sedang Dalam Perbaikan</h1><p>Website sedang dalam pemeliharaan berkala.</p></body></html>",
          "SITE_MAINTENANCE",
        ],
      ];

      for (const [html, expectedCode] of cases) {
        const res = validateAndParseHtml(html);
        assert.equal(res.ok, false, `Expected failure for ${expectedCode}`);
        assert.equal(res.error.code, expectedCode);
        assert.ok(res.error.title);
        assert.ok(res.error.message);
        assert.ok(res.error.recommendation);
      }
    });

    it("detects long CodeIgniter / PHP Deprecated error dumps (like broken PHP upgrades) and framework crash pages", () => {
      const repeatedBoxes = Array.from({ length: 12 }, (_, idx) => `
        <div style="border:1px solid #990000;">
          <h4>A PHP Error was encountered</h4>
          <p>Severity: 8192</p>
          <p>Message: Creation of dynamic property CI_Router::$prop${idx} is deprecated</p>
          <p>Filename: core/Router.php</p>
          <p>Line Number: ${100 + idx}</p>
          <p>Backtrace:</p>
          <p>File: /var/www/vhosts/bappeda.dompukab.go.id/httpdocs/bappeda/index.php</p>
          <p>Line: 292</p>
          <p>Function: require_once</p>
        </div>
      `).join("\n");

      const codeIgniterDump = `<b>Deprecated</b>: Constant E_STRICT is deprecated in <b>/var/www/vhosts/bappeda.dompukab.go.id/httpdocs/bappeda/system/core/Exceptions.php</b> on line <b>75</b><br />
<!DOCTYPE html><html><head><title>Error</title></head><body>
        ${repeatedBoxes}
      </body></html>`;

      const ciRes = validateAndParseHtml(codeIgniterDump);
      assert.equal(ciRes.ok, false);
      assert.equal(ciRes.error.code, "SERVER_FATAL_ERROR");
      assert.equal(ciRes.error.subCode, "CODEIGNITER_PHP_ERROR");
      assert.match(ciRes.error.message, /CodeIgniter|A PHP Error was encountered|Deprecated/i);

      const wpFatal = validateAndParseHtml(
        "<html><head><title>WordPress Error</title></head><body><p>There has been a critical error on this website.</p></body></html>",
      );
      assert.equal(wpFatal.ok, false);
      assert.equal(wpFatal.error.code, "SERVER_FATAL_ERROR");

      const laravelErr = validateAndParseHtml(
        "<html><head><title>Whoops! There was an error.</title></head><body><h1>Whoops, looks like something went wrong.</h1></body></html>",
      );
      assert.equal(laravelErr.ok, false);
      assert.equal(laravelErr.error.code, "SERVER_FATAL_ERROR");

      const aspNetErr = validateAndParseHtml(
        "<html><head><title>Runtime Error</title></head><body><h1>Server Error in '/' Application.</h1><p>An unhandled exception occurred during the execution of the current web request.</p></body></html>",
      );
      assert.equal(aspNetErr.ok, false);
      assert.equal(aspNetErr.error.code, "SERVER_FATAL_ERROR");
    });

    it("records PHP_RUNTIME_WARNING when a full portal still renders alongside visible PHP warnings", () => {
      const navLinks = Array.from({ length: 25 }, (_, i) => `<a href="/artikel/${i}">Berita ${i}</a>`).join(" ");
      const partialPhp = `
        <html><head><title>Portal Resmi OPD</title></head><body>
          <b>Deprecated</b>: Function strftime() is deprecated in <b>/var/www/html/header.php</b> on line <b>19</b>
          <header>${navLinks}</header>
          <main><p>Selamat datang di portal resmi Pemerintah Daerah dengan konten layanan lengkap.</p></main>
        </body></html>
      `;
      const res = validateAndParseHtml(partialPhp);
      assert.equal(res.ok, true);
      assert.ok(res.warnings.some((w) => w.code === "PHP_RUNTIME_WARNING"));
    });

    it("records META_REFRESH_REDIRECT warnings without dropping valid content", () => {
      const res = validateAndParseHtml(
        '<html><head><title>Portal</title><meta http-equiv="refresh" content="0;url=https://evil.example/login"></head><body><p>Redirecting...</p></body></html>',
      );
      assert.equal(res.ok, true);
      assert.ok(Array.isArray(res.warnings));
      assert.ok(res.warnings.some((w) => w.code === "META_REFRESH_REDIRECT"));
    });
  });

  describe("classifyHttpStatusError", () => {
    it("explains 404, 403 WAF, 429 rate-limit, and 500 server errors in specific Indonesian", () => {
      const e404 = classifyHttpStatusError(404, {
        body: "<html><title>404</title><body>Page missing</body></html>",
      });
      assert.equal(e404.code, "HTTP_404");
      assert.equal(e404.httpStatus, 404);
      assert.match(e404.message, /dihapus|dipindahkan|salah/i);

      const e403 = classifyHttpStatusError(403, {
        waf: { blockedBy: "cloudflare", message: "Diblokir oleh Cloudflare" },
      });
      assert.equal(e403.code, "ACCESS_DENIED");
      assert.equal(e403.httpStatus, 403);
      assert.equal(e403.blockedBy, "cloudflare");
      assert.match(e403.message, /403|diblokir|izin|cloudflare/i);

      const e429 = classifyHttpStatusError(429, { retryAfter: "120" });
      assert.equal(e429.code, "RATE_LIMITED");
      assert.equal(e429.httpStatus, 429);
      assert.match(e429.message, /Retry-After: 120/);

      const e500 = classifyHttpStatusError(500, {
        body: "<html><body><h1>Internal Server Error: SQL failure</h1></body></html>",
      });
      assert.equal(e500.code, "HTTP_500");
      assert.match(e500.message, /SQL failure/);
    });
  });

  describe("crawlWithSummary HTTP, Timeout, Empty/Malformed HTML, & Redirect Integration", () => {
    it("captures 404, 500, timeout, empty HTML, malformed HTML, and summary counts during a multi-page crawl", async () => {
      const fixture = await startFixtureServer((req, res) => {
        if (req.url === "/") {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(`
            <html><head><title>Portal Utama</title></head><body>
              <h1>Portal Resmi</h1>
              <a href="/not-found">Link 404</a>
              <a href="/server-error">Link 500</a>
              <a href="/empty-body">Link Kosong</a>
              <a href="/broken-html">Link HTML Rusak</a>
              <a href="/slow-timeout">Link Timeout</a>
            </body></html>
          `);
          return;
        }
        if (req.url === "/not-found") {
          res.writeHead(404, { "Content-Type": "text/html" });
          res.end("<html><body><h1>Halaman Tidak Ditemukan</h1></body></html>");
          return;
        }
        if (req.url === "/server-error") {
          res.writeHead(500, { "Content-Type": "text/html" });
          res.end("<html><body><h1>Internal Server Error</h1></body></html>");
          return;
        }
        if (req.url === "/empty-body") {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end("");
          return;
        }
        if (req.url === "/broken-html") {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end("<html><body><script>broken()");
          return;
        }
        if (req.url === "/slow-timeout") {
          setTimeout(() => {
            if (!res.writableEnded) {
              res.writeHead(200, { "Content-Type": "text/html" });
              res.end("<html><body>Too slow</body></html>");
            }
          }, 500);
          return;
        }
        res.writeHead(404);
        res.end();
      });

      try {
        const result = await crawlWithSummary(makeConfig(fixture.baseUrl), {
          skipTextDetection: true,
        });

        assert.equal(result.pages.length, 6);
        assert.equal(result.summary.pagesProcessed, 6);
        assert.equal(result.pages.filter((p) => p.success).length, 1);
        assert.equal(result.summary.failedPagesCount, 5);

        const byPath = new Map(result.pages.map((p) => [new URL(p.url).pathname, p]));

        assert.equal(byPath.get("/").success, true);

        const p404 = byPath.get("/not-found");
        assert.equal(p404.success, false);
        assert.equal(p404.status, 404);
        assert.equal(p404.error.code, "HTTP_404");

        const p500 = byPath.get("/server-error");
        assert.equal(p500.success, false);
        assert.equal(p500.status, 500);
        assert.equal(p500.error.code, "HTTP_500");

        const pEmpty = byPath.get("/empty-body");
        assert.equal(pEmpty.success, false);
        assert.equal(pEmpty.error.code, "EMPTY_HTML");

        const pBroken = byPath.get("/broken-html");
        assert.equal(pBroken.success, false);
        assert.equal(pBroken.error.code, "MALFORMED_HTML");

        const pTimeout = byPath.get("/slow-timeout");
        assert.equal(pTimeout.success, false);
        assert.equal(pTimeout.error.code, "REQUEST_TIMEOUT");
      } finally {
        await fixture.close();
      }
    });

    it("detects HTTP 403 WAF blocks and stops early with clear explanation", async () => {
      const fixture = await startFixtureServer((req, res) => {
        if (req.url === "/robots.txt") {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(403, {
          "Content-Type": "text/html",
          Server: "cloudflare",
          "cf-ray": "abc123-SIN",
        });
        res.end("<html><title>Attention Required! | Cloudflare</title><body>Access denied</body></html>");
      });

      try {
        const result = await crawlWithSummary(
          makeConfig(`${fixture.baseUrl}/protected`, { maxDepth: 0, maxPages: 1 }),
          { skipTextDetection: true },
        );
        assert.equal(result.pages.length, 1);
        assert.equal(result.pages[0].success, false);
        assert.equal(result.pages[0].status, 403);
        assert.equal(result.pages[0].error.code, "ACCESS_DENIED");
        assert.equal(result.pages[0].error.blockedBy, "cloudflare");
        assert.equal(result.summary.stoppedEarly, true);
      } finally {
        await fixture.close();
      }
    });

    it("detects unreachable host and connection refused when target port cannot be reached", async () => {
      const closedPort = await getUnusedLocalPort();
      const closedResult = await crawlWithSummary(
        makeConfig(`http://127.0.0.1:${closedPort}/`, {
          maxDepth: 0,
          maxPages: 1,
          requestTimeoutMs: 1000,
        }),
        { skipTextDetection: true },
      );

      assert.equal(closedResult.pages.length, 1);
      assert.equal(closedResult.pages[0].success, false);
      assert.equal(closedResult.pages[0].error.code, "ROBOTS_UNAVAILABLE");
      assert.equal(closedResult.summary.failedPagesCount, 1);

      const directResult = await crawlWithSummary(
        makeConfig("http://127.0.0.1:9999/", {
          maxDepth: 0,
          maxPages: 1,
          requestTimeoutMs: 1000,
        }),
        {
          skipTextDetection: true,
          async fetchImpl(targetUrl) {
            if (String(targetUrl).endsWith("/robots.txt")) {
              return new Response("User-agent: *\nAllow: /\n", {
                status: 200,
                headers: { "content-type": "text/plain" },
              });
            }
            const err = new Error("fetch failed");
            err.cause = { code: "ECONNREFUSED" };
            throw err;
          },
        },
      );

      assert.equal(directResult.pages.length, 1);
      assert.equal(directResult.pages[0].success, false);
      assert.equal(directResult.pages[0].error.code, "CONNECTION_REFUSED");
    });

    it("detects disallowed external redirects with redirectTarget and redirect loops", async () => {
      const fixture = await startFixtureServer((req, res) => {
        if (req.url === "/robots.txt") {
          res.writeHead(404);
          res.end();
          return;
        }
        if (req.url === "/ext-redirect") {
          res.writeHead(302, { Location: "https://external-phish.example/trap" });
          res.end();
          return;
        }
        if (req.url === "/loop") {
          res.writeHead(302, { Location: "/loop" });
          res.end();
          return;
        }
        res.writeHead(200);
        res.end("<html><title>Ok</title><body><p>Home</p></body></html>");
      });

      try {
        const ext = await crawlWithSummary(
          makeConfig(`${fixture.baseUrl}/ext-redirect`, { maxDepth: 0, maxPages: 1 }),
          { skipTextDetection: true },
        );
        assert.equal(ext.pages[0].success, false);
        assert.equal(ext.pages[0].error.code, "REDIRECT_HOST_NOT_ALLOWED");
        assert.equal(ext.pages[0].error.redirectTarget, "https://external-phish.example/trap");

        const loop = await crawlWithSummary(
          makeConfig(`${fixture.baseUrl}/loop`, { maxDepth: 0, maxPages: 1, maxRedirects: 2 }),
          { skipTextDetection: true },
        );
        assert.equal(loop.pages[0].success, false);
        assert.equal(loop.pages[0].error.code, "REDIRECT_LIMIT");
      } finally {
        await fixture.close();
      }
    });

    it("streams NDJSON crawl progress events via POST /api/v1/crawl-stream", async () => {
      const { createApp } = require("../src/app");
      const fixture = await startFixtureServer((req, res) => {
        if (req.url === "/robots.txt") {
          res.writeHead(404);
          res.end();
          return;
        }
        if (req.url === "/") {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end('<html><title>Home</title><body><a href="/sub">Sub</a></body></html>');
          return;
        }
        if (req.url === "/sub") {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end("<html><title>Sub</title><body><p>Subpage content</p></body></html>");
          return;
        }
        res.writeHead(404);
        res.end();
      });

      const appServer = createApp({ logger: { info() {}, warn() {}, error() {} } });
      await new Promise((resolve) => appServer.listen(0, "127.0.0.1", resolve));

      try {
        const { port } = appServer.address();
        const res = await fetch(`http://127.0.0.1:${port}/api/v1/crawl-stream`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(makeConfig(fixture.baseUrl, { maxDepth: 1, maxPages: 5 })),
        });
        assert.equal(res.status, 200);
        const raw = await res.text();
        const events = raw
          .trim()
          .split(/\r?\n/)
          .map((line) => JSON.parse(line));

        assert.ok(events.some((e) => e.type === "started"));
        const progressEvents = events.filter((e) => e.type === "progress");
        assert.equal(progressEvents.length, 2);
        assert.equal(progressEvents[0].crawledCount, 1);
        assert.equal(progressEvents[1].crawledCount, 2);
        const completeEvent = events.find((e) => e.type === "complete");
        assert.ok(completeEvent);
        assert.equal(completeEvent.data.pages.length, 2);
      } finally {
        await new Promise((done) => appServer.close(done));
        await fixture.close();
      }
    });
  });
});
