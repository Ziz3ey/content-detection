import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";

const { pdfState, autoTableCalls } = vi.hoisted(() => ({
  pdfState: { texts: [], savedFiles: [] },
  autoTableCalls: [],
}));

vi.mock("jspdf", () => ({
  jsPDF: function MockJsPdf() {
    return {
      internal: {
        pageSize: { getWidth: () => 595, getHeight: () => 842 },
        getNumberOfPages: () => 1,
      },
      lastAutoTable: { finalY: 220 },
      setFillColor: vi.fn(),
      setDrawColor: vi.fn(),
      setTextColor: vi.fn(),
      setFont: vi.fn(),
      setFontSize: vi.fn(),
      rect: vi.fn(),
      roundedRect: vi.fn(),
      line: vi.fn(),
      addPage: vi.fn(),
      setPage: vi.fn(),
      splitTextToSize: (text) => [String(text)],
      text: (val) => {
        pdfState.texts.push(Array.isArray(val) ? val.join(" ") : String(val));
      },
      save: (filename) => {
        pdfState.savedFiles.push(filename);
      },
    };
  },
}));

vi.mock("jspdf-autotable", () => ({
  default: (_doc, opts) => {
    autoTableCalls.push(opts);
  },
}));

import {
  describeCrawlError,
  extractPageIssues,
  notificationsFromScan,
  notificationsFromHistory,
  historyToPage,
  summarizeIndications,
} from "./scanHelpers.js";
import { NotificationMenu } from "../../layout/NotificationMenu.jsx";
import { ScanDetail } from "./ScanDetail.jsx";
import { ScanWorkbenchPage } from "./ScanWorkbenchPage.jsx";
import { HistoryPage } from "./HistoryPage.jsx";
import { OverviewPage } from "./OverviewPage.jsx";
import {
  exportScanReportPDF,
  exportScanDetailToCSV,
  exportHistoryListToCSV,
} from "../../reportExporter.js";

afterEach(() => {
  cleanup();
  pdfState.texts = [];
  pdfState.savedFiles = [];
  autoTableCalls.length = 0;
  vi.restoreAllMocks();
});

describe("Comprehensive Crawl Error Detection & Automatic Notifications (Frontend)", () => {
  it("classifies HTTP 404, 403, 500, timeout, empty HTML, malformed HTML, and soft errors with causes & recommendations", () => {
    const e404 = describeCrawlError(null, 404);
    expect(e404.code).toBe("HTTP_404");
    expect(e404.title).toMatch(/404/i);
    expect(e404.message).toMatch(/dihapus|dipindahkan|salah/i);
    expect(e404.recommendation.length).toBeGreaterThan(10);

    const e403 = describeCrawlError({ blockedBy: "cloudflare" }, 403);
    expect(e403.code).toBe("ACCESS_DENIED");
    expect(e403.message).toMatch(/403|diblokir|cloudflare/i);

    const e500 = describeCrawlError(null, 500);
    expect(e500.code).toBe("HTTP_500");
    expect(e500.message).toMatch(/500|server/i);

    const eTimeout = describeCrawlError({ code: "REQUEST_TIMEOUT" });
    expect(eTimeout.code).toBe("REQUEST_TIMEOUT");
    expect(eTimeout.message).toMatch(/waktu permintaan habis|timeout/i);

    const eEmpty = describeCrawlError({ code: "EMPTY_HTML" });
    expect(eEmpty.code).toBe("EMPTY_HTML");
    expect(eEmpty.message).toMatch(/kosong/i);

    const eBroken = describeCrawlError({ code: "MALFORMED_HTML" });
    expect(eBroken.code).toBe("MALFORMED_HTML");
    expect(eBroken.message).toMatch(/rusak|tidak valid/i);
  });

  it("emits automatic error notifications with problematic URLs for failed crawls and renders them in NotificationMenu", () => {
    const failedScanResult = {
      startUrl: "https://portal.sumbawakab.go.id/",
      pages: [
        {
          id: "pg-1",
          url: "https://portal.sumbawakab.go.id/",
          crawl: { success: true, status: 200, title: "Beranda" },
          textDetection: { success: true, data: { detected: false, categories: [] } },
          linkDetection: { success: true, data: { detected: false, links: [] } },
          defacementDetectionStatus: "skipped",
          scannedAt: "2026-12-02T10:00:00Z",
        },
        {
          id: "pg-2",
          url: "https://portal.sumbawakab.go.id/hilang",
          crawl: {
            success: false,
            status: 404,
            error: { code: "HTTP_404" },
          },
          scannedAt: "2026-12-02T10:00:01Z",
        },
        {
          id: "pg-3",
          url: "https://portal.sumbawakab.go.id/rusak",
          crawl: {
            success: false,
            status: 200,
            error: { code: "MALFORMED_HTML" },
          },
          scannedAt: "2026-12-02T10:00:02Z",
        },
      ],
    };

    const notifs = notificationsFromScan(failedScanResult);
    expect(notifs.length).toBe(1);
    expect(notifs[0].status).toBe("failed");
    expect(notifs[0].problematicUrls).toHaveLength(2);
    expect(notifs[0].problematicUrls[0].httpStatus).toBe(404);
    expect(notifs[0].problematicUrls[1].code).toBe("MALFORMED_HTML");

    render(
      <NotificationMenu
        open={true}
        notifications={notifs}
        unreadCount={1}
        onToggle={vi.fn()}
        onMarkAllRead={vi.fn()}
        onMarkRead={vi.fn()}
        onView={vi.fn()}
      />,
    );

    expect(screen.getByText("Gagal / Eror")).toBeInTheDocument();
    expect(screen.getByText(/2 URL Gagal Diakses/i)).toBeInTheDocument();
    expect(screen.getByText("HTTP 404")).toBeInTheDocument();
    expect(screen.getByText("MALFORMED_HTML")).toBeInTheDocument();
    expect(
      screen.getAllByText(/https:\/\/portal\.sumbawakab\.go\.id\/hilang/).length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByText(/https:\/\/portal\.sumbawakab\.go\.id\/rusak/).length,
    ).toBeGreaterThanOrEqual(1);

    const histNotifs = notificationsFromHistory([
      {
        id: "hist-500",
        url: "https://dinkes.sumbawakab.go.id/error",
        crawlStatus: "failed",
        httpStatus: 500,
        crawlMetadata: { error: { code: "HTTP_500" } },
        scannedAt: "2026-12-02T11:00:00Z",
      },
    ]);
    expect(histNotifs).toHaveLength(1);
    expect(histNotifs[0].status).toBe("failed");
    expect(histNotifs[0].httpStatus).toBe(500);
  });

  it("ScanDetail displays Pemberitahuan Kendala & Eror Website and never marks partial failure as 'Bebas indikasi'", () => {
    const partialFailPages = [
      {
        id: "p-clean",
        url: "https://opd.sumbawakab.go.id/",
        crawl: { success: true, status: 200, title: "Beranda OPD", depth: 0 },
        textDetection: { success: true, data: { detected: false, categories: [] } },
        linkDetection: { success: true, data: { detected: false, links: [] } },
        defacementDetectionStatus: "skipped",
        scannedAt: "2026-12-02T10:00:00Z",
      },
      {
        id: "p-403",
        url: "https://opd.sumbawakab.go.id/rahasia",
        crawl: {
          success: false,
          status: 403,
          depth: 1,
          error: { code: "ACCESS_DENIED", blockedBy: "cloudflare" },
        },
        scannedAt: "2026-12-02T10:00:01Z",
      },
      {
        id: "p-empty",
        url: "https://opd.sumbawakab.go.id/kosong",
        crawl: {
          success: false,
          status: 200,
          depth: 1,
          error: { code: "EMPTY_HTML" },
        },
        scannedAt: "2026-12-02T10:00:02Z",
      },
    ];

    render(
      <ScanDetail
        mode="results"
        pages={partialFailPages}
        crawlSummary={{ stoppedEarly: true, stopReason: "Diblokir WAF", stopStatus: 403 }}
      />,
    );

    const metaConclusion = screen
      .getByText("Kesimpulan")
      .closest(".sd-meta-item");
    expect(within(metaConclusion).getByText("Sebagian gagal (2 URL)")).toBeInTheDocument();
    expect(within(metaConclusion).queryByText("Bebas indikasi")).not.toBeInTheDocument();

    const errorAlert = screen.getByRole("alert", {
      name: /Pemberitahuan Kendala dan Eror Website/i,
    });
    expect(within(errorAlert).getByText(/2 URL Bermasalah/i)).toBeInTheDocument();
    expect(within(errorAlert).getByText("HTTP 403 · ACCESS_DENIED")).toBeInTheDocument();
    expect(within(errorAlert).getByText("HTTP 200 · EMPTY_HTML")).toBeInTheDocument();
    expect(within(errorAlert).getByText(/Diblokir WAF/i)).toBeInTheDocument();
  });

  it("ScanWorkbenchPage renders error alert with problematic URLs and HTTP status rows", () => {
    const pages = [
      {
        url: "https://opd.sumbawakab.go.id/broken-404",
        crawl: { success: false, status: 404, depth: 0, error: { code: "HTTP_404" } },
      },
    ];

    render(
      <ScanWorkbenchPage
        scanStatus="completed"
        scanResultPages={pages}
        resultPagesCount={1}
        onNavigate={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(
      screen.getByText("Pemindaian selesai dengan kendala akses / eror"),
    ).toBeInTheDocument();
    expect(screen.getByText("HTTP 404")).toBeInTheDocument();
    expect(
      screen.getAllByText(/Halaman Tidak Ditemukan \(HTTP 404\)/).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("HistoryPage preserves 'Perayapan gagal' alongside specific HTTP badge and error reason", () => {
    const failedScan = {
      id: "hist-404",
      url: "https://opd.sumbawakab.go.id/missing-page",
      title: "Portal OPD",
      scannedAt: "2026-12-02T10:00:00Z",
      scanSource: "MANUAL",
      crawlStatus: "failed",
      httpStatus: 404,
      crawlMetadata: { error: { code: "HTTP_404" } },
    };

    render(
      <HistoryPage
        history={[failedScan]}
        sites={[{ id: "s1", name: "Portal OPD", url: "https://opd.sumbawakab.go.id" }]}
        historyToPage={historyToPage}
        summarizeIndications={summarizeIndications}
      />,
    );

    expect(screen.getByText("Perayapan gagal")).toBeInTheDocument();
    expect(screen.getByText("HTTP 404")).toBeInTheDocument();
    expect(screen.getByText(/Halaman Tidak Ditemukan/i)).toBeInTheDocument();
  });

  it("OverviewPage does NOT count failed registered sites as 'Situs bebas indikasi' and lists errors in banner", () => {
    const sites = [
      { id: "s1", name: "OPD Satu", url: "https://satu.sumbawakab.go.id", status: "active" },
      { id: "s2", name: "OPD Dua", url: "https://dua.sumbawakab.go.id", status: "active" },
    ];
    const history = [
      {
        id: "sc-1",
        siteId: "s1",
        url: "https://satu.sumbawakab.go.id",
        crawlStatus: "failed",
        httpStatus: 500,
        crawlMetadata: { error: { code: "HTTP_500" } },
        scannedAt: "2026-12-02T09:00:00Z",
      },
      {
        id: "sc-2",
        siteId: "s2",
        url: "https://dua.sumbawakab.go.id",
        crawlStatus: "failed",
        httpStatus: 403,
        crawlMetadata: { error: { code: "ACCESS_DENIED" } },
        scannedAt: "2026-12-02T08:00:00Z",
      },
    ];

    render(
      <OverviewPage
        sites={sites}
        history={history}
        sitesWithIndications={0}
        historyToPage={historyToPage}
        summarizeIndications={summarizeIndications}
      />,
    );

    const cleanCard = screen
      .getByText(/^Situs bebas indikasi$/i)
      .closest(".ui-stat-card");
    expect(within(cleanCard).getByText("0")).toBeInTheDocument();

    const alert = screen.getByRole("alert");
    expect(within(alert).getByText(/2 situs gagal diperiksa/i)).toBeInTheDocument();
    expect(within(alert).getByText(/\[HTTP 500\]/)).toBeInTheDocument();
    expect(within(alert).getByText(/\[HTTP 403\]/)).toBeInTheDocument();
  });

  it("reportExporter exports PDF & CSV with specific error causes instead of false 'AMAN' / 'BEBAS'", async () => {
    const blobs = [];
    const OriginalBlob = globalThis.Blob;
    vi.spyOn(globalThis, "Blob").mockImplementation(function MockBlob(parts, opts) {
      blobs.push(parts.join(""));
      return new OriginalBlob(parts, opts);
    });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-csv");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag) => {
      const el = origCreate(tag);
      if (tag === "a") el.click = vi.fn();
      return el;
    });

    const pages = [
      {
        url: "https://opd.go.id/",
        crawl: { success: true, status: 200, depth: 0, title: "Home" },
        textDetection: { success: true, data: { detected: false, categories: [] } },
        linkDetection: { success: true, data: { detected: false, links: [] } },
        defacementDetectionStatus: "skipped",
      },
      {
        url: "https://opd.go.id/rusak",
        crawl: { success: false, status: 404, depth: 1, error: { code: "HTTP_404" } },
      },
    ];

    exportScanReportPDF({
      siteName: "OPD Test",
      url: "https://opd.go.id/",
      scanId: "scan-pdf-1",
      scannedAt: "2026-12-02T10:00:00Z",
      pages,
    });

    expect(autoTableCalls.length).toBe(3);
    expect(autoTableCalls[0].body[4][2]).toMatch(/TERKENDALA \(1 HALAMAN GAGAL DIAKSES\)/i);
    expect(autoTableCalls[0].body[4][2]).not.toMatch(/AMAN \(TIDAK/i);
    expect(autoTableCalls[2].body[0][1]).toBe("https://opd.go.id/rusak");
    expect(autoTableCalls[2].body[0][2]).toBe("HTTP 404");

    exportScanDetailToCSV({
      siteName: "OPD Test",
      url: "https://opd.go.id/",
      scannedAt: "2026-12-02T10:00:00Z",
      pages,
    });
    expect(blobs[0]).toContain("GAGAL (HTTP 404)");
    expect(blobs[0]).toContain("HTTP 404");

    exportHistoryListToCSV([
      {
        id: "h1",
        url: "https://opd.go.id/empty",
        crawlStatus: "failed",
        httpStatus: 200,
        crawlMetadata: { error: { code: "EMPTY_HTML" } },
        scannedAt: "2026-12-02T10:00:00Z",
      },
    ]);
    expect(blobs[1]).toContain("GAGAL PERAYAPAN");
    expect(blobs[1]).toContain("EMPTY_HTML");
    expect(blobs[1]).toContain("Struktur Halaman HTML Kosong");
  });

  it("ScanWorkbenchPage renders animated percentage progress, stage label, and live crawled URLs while running", () => {
    render(
      <ScanWorkbenchPage
        activeJob={{
          id: "job-live-1",
          type: "single",
          targetUrl: "https://frs.uts.ac.id/",
          officerEmail: "saputrabudiman77@gmail.com",
          progressScanned: 7,
          progressTotal: 20,
          progressPercent: 45,
          stageLabel: "Merayapi situs (7 dari 20 halaman)...",
          crawledPages: [
            { depth: "D0", path: "/", http: "200", status: "Ditelusuri", tone: "success" },
            { depth: "D1", path: "/login", http: "404", status: "HTTP 404", tone: "danger", reason: "Halaman Tidak Ditemukan (HTTP 404)" },
          ],
        }}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByText("(45%)")).toBeInTheDocument();
    expect(screen.getByText(/Merayapi situs \(7 dari 20 halaman\)/i)).toBeInTheDocument();
    expect(screen.getByText("/login")).toBeInTheDocument();
    expect(screen.getByText("HTTP 404")).toBeInTheDocument();
  });
});
