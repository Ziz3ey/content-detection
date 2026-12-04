import { describe, it, expect } from "vitest";
import {
  normalizeHost,
  scanHasIndications,
  isCrawlFailed,
  deriveSiteStatuses,
} from "./siteStatus.js";

describe("siteStatus - deriveSiteStatuses & helper", () => {
  describe("normalizeHost", () => {
    it("menghapus protokol http/https dan awalan www.", () => {
      expect(normalizeHost("https://www.sumbawakab.go.id")).toBe("sumbawakab.go.id");
      expect(normalizeHost("http://sumbawakab.go.id/subpath")).toBe("sumbawakab.go.id");
    });

    it("menangani huruf besar/kecil (case insensitive)", () => {
      expect(normalizeHost("HTTP://WWW.SumbawaKab.GO.ID/")).toBe("sumbawakab.go.id");
      expect(normalizeHost("Dinkes.SumbawaKab.go.id")).toBe("dinkes.sumbawakab.go.id");
    });

    it("menghapus port dan query parameter", () => {
      expect(normalizeHost("https://disdik.sumbawakab.go.id:8443/portal?q=1")).toBe(
        "disdik.sumbawakab.go.id"
      );
    });

    it("mengembalikan string kosong untuk input tidak valid", () => {
      expect(normalizeHost("")).toBe("");
      expect(normalizeHost(null)).toBe("");
      expect(normalizeHost(undefined)).toBe("");
    });
  });

  describe("deriveSiteStatuses", () => {
    const mockSites = [
      {
        id: "site-1",
        name: "Portal Resmi",
        url: "https://sumbawakab.go.id",
        allowedHost: "sumbawakab.go.id",
        status: "active",
      },
      {
        id: "site-2",
        name: "Diskominfo",
        url: "https://diskominfo.sumbawakab.go.id",
        allowedHost: "diskominfo.sumbawakab.go.id",
        status: "active",
      },
      {
        id: "site-3",
        name: "Dinas Kesehatan",
        url: "https://dinkes.sumbawakab.go.id",
        allowedHost: "dinkes.sumbawakab.go.id",
        status: "active",
      },
      {
        id: "site-4",
        name: "Bappeda (Belum Dipindai)",
        url: "https://bappeda.sumbawakab.go.id",
        allowedHost: "bappeda.sumbawakab.go.id",
        status: "active",
      },
    ];

    it("menghitung cabang bersih (bebas indikasi) dengan benar", () => {
      const scans = [
        {
          id: "scan-1",
          url: "https://sumbawakab.go.id/",
          scannedAt: "2026-11-10T01:00:00.000Z",
          crawlStatus: "success",
          textDetection: { data: { detected: false, categories: [] } },
          linkDetection: { data: { detected: false, links: [] } },
          defacementDetection: { data: { detected: false, indicators: [] } },
        },
      ];

      const res = deriveSiteStatuses([mockSites[0]], scans);
      expect(res.counts.total).toBe(1);
      expect(res.counts.bebas).toBe(1);
      expect(res.counts.terindikasi).toBe(0);
      expect(res.counts.gagal).toBe(0);
      expect(res.counts.belum).toBe(0);
      expect(res.counts.belumDiperiksa).toBe(0);
      expect(res.siteStatuses[0].status).toBe("bebas");
    });

    it("menghitung cabang terindikasi bila ada temuan pada salah satu detektor", () => {
      const scans = [
        {
          id: "scan-2",
          url: "https://diskominfo.sumbawakab.go.id/",
          scannedAt: "2026-11-10T02:00:00.000Z",
          crawlStatus: "success",
          findings: { gambling: 2, link: 0 },
        },
      ];

      const res = deriveSiteStatuses([mockSites[1]], scans);
      expect(res.counts.terindikasi).toBe(1);
      expect(res.counts.bebas).toBe(0);
      expect(res.siteStatuses[0].status).toBe("terindikasi");
    });

    it("menghitung cabang gagal bila perayapan gagal, dan TIDAK dihitung bebas indikasi", () => {
      const scans = [
        {
          id: "scan-3",
          url: "https://dinkes.sumbawakab.go.id/",
          scannedAt: "2026-11-10T03:00:00.000Z",
          crawlStatus: "failed",
          httpStatus: 502,
        },
      ];

      const res = deriveSiteStatuses([mockSites[2]], scans);
      expect(res.counts.gagal).toBe(1);
      expect(res.counts.bebas).toBe(0);
      expect(res.counts.terindikasi).toBe(0);
      expect(res.counts.belumDiperiksa).toBe(1); // gagal termasuk belumDiperiksa
      expect(res.siteStatuses[0].status).toBe("gagal");
    });

    it("menghitung cabang belum dipindai bila situs tidak ada dalam riwayat yang dimuat", () => {
      const res = deriveSiteStatuses([mockSites[3]], []);
      expect(res.counts.belum).toBe(1);
      expect(res.counts.bebas).toBe(0);
      expect(res.counts.terindikasi).toBe(0);
      expect(res.counts.belumDiperiksa).toBe(1);
      expect(res.siteStatuses[0].status).toBe("belum");
    });

    it("mengambil pemindaian terbaru untuk situs dengan beberapa riwayat pemindaian", () => {
      const scans = [
        {
          id: "scan-old",
          url: "https://sumbawakab.go.id/",
          scannedAt: "2026-11-08T01:00:00.000Z",
          crawlStatus: "failed", // Dulu gagal
        },
        {
          id: "scan-newest",
          url: "https://sumbawakab.go.id/",
          scannedAt: "2026-11-10T04:00:00.000Z",
          crawlStatus: "success", // Terbaru sukses bersih
          findings: { gambling: 0 },
        },
      ];

      const res = deriveSiteStatuses([mockSites[0]], scans);
      expect(res.siteStatuses[0].status).toBe("bebas");
      expect(res.siteStatuses[0].latestScan.id).toBe("scan-newest");
      expect(res.counts.bebas).toBe(1);
      expect(res.counts.gagal).toBe(0);
    });

    it("mencocokkan host dengan huruf besar/kecil dan www yang berbeda", () => {
      const site = {
        id: "site-case",
        name: "Portal Berbeda Format",
        url: "http://WWW.SumbawaKab.GO.ID/portal",
        allowedHost: "sumbawakab.go.id",
      };
      const scans = [
        {
          id: "scan-match",
          url: "https://sumbawakab.go.id/artikel",
          scannedAt: "2026-11-10T05:00:00.000Z",
          crawlStatus: "success",
        },
      ];

      const res = deriveSiteStatuses([site], scans);
      expect(res.siteStatuses[0].status).toBe("bebas");
      expect(res.siteStatuses[0].latestScan.id).toBe("scan-match");
    });

    it("menghitung metrik gabungan empat kartu dengan akurat", () => {
      const scans = [
        {
          id: "s1",
          url: "https://sumbawakab.go.id",
          scannedAt: "2026-11-10T01:00:00.000Z",
          crawlStatus: "success", // BEBAS
        },
        {
          id: "s2",
          url: "https://diskominfo.sumbawakab.go.id",
          scannedAt: "2026-11-10T02:00:00.000Z",
          crawlStatus: "success",
          findings: { gambling: 1 }, // TERINDIKASI
        },
        {
          id: "s3",
          url: "https://dinkes.sumbawakab.go.id",
          scannedAt: "2026-11-10T03:00:00.000Z",
          crawlStatus: "failed", // GAGAL
        },
        // mockSites[3] (Bappeda) tidak ada scan -> BELUM
      ];

      const res = deriveSiteStatuses(mockSites, scans);
      expect(res.counts.total).toBe(4);
      expect(res.counts.active).toBe(4);
      expect(res.counts.hasActiveField).toBe(true);
      expect(res.counts.terindikasi).toBe(1);
      expect(res.counts.bebas).toBe(1);
      expect(res.counts.gagal).toBe(1);
      expect(res.counts.belum).toBe(1);
      expect(res.counts.belumDiperiksa).toBe(2); // 1 gagal + 1 belum
      // Total harus sama dengan jumlah seluruh kategori
      expect(
        res.counts.terindikasi + res.counts.bebas + res.counts.belumDiperiksa
      ).toBe(res.counts.total);
    });
  });
});
