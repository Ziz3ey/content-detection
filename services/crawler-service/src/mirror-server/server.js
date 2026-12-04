const http = require("node:http");
const path = require("node:path");
const { PAGES, buildOpdSitePages } = require("./pages");
const { OPD_SITES } = require("./opd-catalog");
const {
  DEFAULT_MIRROR_HTML_DIR,
  ensureMirrorDirectories,
  tryServeSavedSiteRequest,
} = require("./mirror-fs");

function createMirrorServer(port = 8080, pagesMap = PAGES, options = {}) {
  const { siteDir = null, officialUrl = null } = options;

  const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);

    // Prioritaskan halaman asli hasil Save Page (Ctrl+S) dari browser jika tersedia di mirror-html
    if (siteDir) {
      const activePort = server.address()?.port || port;
      const savedResult = tryServeSavedSiteRequest(
        siteDir,
        parsedUrl.pathname,
        activePort,
        officialUrl,
      );
      if (savedResult) {
        if (savedResult.notSavedFallbackTemplate) {
          const templateHtml = pagesMap[savedResult.notSavedFallbackTemplate];
          if (templateHtml !== undefined) {
            const safeReqPath = savedResult.requestedPath
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;");
            const liveHint = officialUrl
              ? `${officialUrl.replace(/\/$/, "")}${safeReqPath}`
              : safeReqPath;
            const noticeBanner = `<div class="card" style="background:#fefce8;border-color:#fde047;color:#713f12;">
      <strong>Mode Cadangan (Halaman Belum Disimpan):</strong> Sub-halaman <code>${safeReqPath}</code> belum disimpan ke folder mirror. Untuk tampilan 100% asli, buka <code>${liveHint}</code> di Chrome lalu tekan <strong>Ctrl + S</strong> (<em>Webpage, Complete</em>) ke folder OPD yang sama.
    </div>`;
            const bodyWithNotice = templateHtml.replace(
              '<main class="container">',
              `<main class="container">\n    ${noticeBanner}`,
            );
            res.writeHead(200, {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-cache",
            });
            res.end(bodyWithNotice);
            return;
          }
        }

        const headers = {
          "Content-Type": savedResult.contentType,
          "Cache-Control": "no-cache",
        };
        if (savedResult.location) {
          headers.Location = savedResult.location;
        }
        res.writeHead(savedResult.status, headers);
        res.end(savedResult.body);
        return;
      }
    }

    let pathname = parsedUrl.pathname;

    // Normalisasi trailing slash (kecuali untuk root '/')
    if (pathname.length > 1 && pathname.endsWith("/")) {
      pathname = pathname.slice(0, -1);
    }

    const content = pagesMap[pathname];

    if (content !== undefined) {
      if (pathname === "/robots.txt") {
        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-cache",
        });
        res.end(content);
        return;
      }

      if (pathname === "/sitemap.xml") {
        res.writeHead(200, {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "no-cache",
        });
        res.end(content);
        return;
      }

      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache",
      });
      res.end(content);
      return;
    }

    // 404 Not Found
    res.writeHead(404, {
      "Content-Type": "text/html; charset=utf-8",
    });
    res.end(`<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"><title>404 Halaman Tidak Ditemukan</title></head>
<body style="font-family: sans-serif; text-align: center; padding: 50px;">
  <h1>404 - Halaman Tidak Ditemukan</h1>
  <p>Halaman yang Anda cari tidak tersedia di Portal Mirror Pemkab Sumbawa.</p>
  <p><a href="/">Kembali ke Beranda</a></p>
</body>
</html>`);
  });

  return {
    server,
    start: () =>
      new Promise((resolve, reject) => {
        server.listen(port, "127.0.0.1", () => {
          resolve(server.address());
        });
        server.on("error", reject);
      }),
    stop: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  };
}

function createAllOpdMirrorServers({
  includePortal = true,
  mirrorHtmlDir = DEFAULT_MIRROR_HTML_DIR,
  ephemeral = false,
} = {}) {
  ensureMirrorDirectories(OPD_SITES, mirrorHtmlDir);
  const instances = [];

  if (includePortal) {
    const portalPort = ephemeral ? 0 : parseInt(process.env.PORT, 10) || 8080;
    instances.push({
      label: "Portal Utama",
      port: portalPort,
      instance: createMirrorServer(portalPort, PAGES, {
        siteDir: path.join(mirrorHtmlDir, "portal"),
        officialUrl: "https://sumbawakab.go.id/",
      }),
    });
  }

  for (const opd of OPD_SITES) {
    const opdPages = buildOpdSitePages(opd);
    const listenPort = ephemeral ? 0 : opd.port;
    instances.push({
      label: opd.name,
      opd,
      port: listenPort,
      instance: createMirrorServer(listenPort, opdPages, {
        siteDir: path.join(mirrorHtmlDir, opd.slug),
        officialUrl: opd.liveUrl,
      }),
    });
  }

  const mirrorUrlsBySlug = new Map();

  return {
    sites: OPD_SITES,
    mirrorHtmlDir,
    mirrorUrlsBySlug,
    startAll: async () => {
      await Promise.all(
        instances.map(async (entry) => {
          const addr = await entry.instance.start();
          if (entry.opd) {
            mirrorUrlsBySlug.set(entry.opd.slug, `http://127.0.0.1:${addr.port}/`);
          }
        }),
      );
    },
    stopAll: async () => {
      await Promise.all(instances.map((entry) => entry.instance.stop()));
    },
  };
}

// Jalankan mandiri jika dipanggil lewat terminal (Menyalakan Portal 8080 + seluruh 33 OPD Mirror)
if (require.main === module) {
  const PORT = parseInt(process.env.PORT, 10) || 8080;
  const cluster = createAllOpdMirrorServers({ includePortal: true });
  const totalOpd = OPD_SITES.length;
  const firstPort = OPD_SITES[0].port;
  const lastPort = OPD_SITES[totalOpd - 1].port;
  cluster
    .startAll()
    .then(() => {
      console.log("===============================================================");
      console.log(`   LOCAL MIRROR SERVER - PORTAL & ${totalOpd} OPD PEMKAB SUMBAWA`);
      console.log("===============================================================");
      console.log(`Status          : AKTIF (${totalOpd + 1} Server: 1 Portal + ${totalOpd} OPD)`);
      console.log(`Portal Utama    : http://127.0.0.1:${PORT}/`);
      console.log(`Direktori OPD   : http://127.0.0.1:${PORT}/direktori`);
      console.log(`Mirror ${totalOpd} OPD   : http://127.0.0.1:${firstPort}/ s.d. http://127.0.0.1:${lastPort}/`);
      console.log(`Folder Save Page: ${cluster.mirrorHtmlDir}`);
      console.log(`Robots.txt      : http://127.0.0.1:${PORT}/robots.txt`);
      console.log(`Bisa dibuka     : Silakan buka URL di atas di browser Chrome/Edge`);
      console.log("Tekan Ctrl + C untuk menghentikan semua server.");
      console.log("===============================================================");
    })
    .catch((err) => {
      console.error("Gagal menyalakan Mirror Server:", err.message);
      process.exit(1);
    });
}

module.exports = { createMirrorServer, createAllOpdMirrorServers };
