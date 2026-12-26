import { describe, expect, it } from "vitest";
import {
  SITE_CATEGORY_IDS,
  classifySiteCategory,
  countSitesByCategory,
  extractSiteHostname,
  formatSiteDisplayAddress,
  isLocalTestHost,
  isSumbawaKabHost,
} from "./siteCategories.js";

describe("siteCategories", () => {
  it("mengelompokkan domain sumbawakab.go.id dan subdomainnya sebagai Pemkab Sumbawa", () => {
    expect(classifySiteCategory("https://sumbawakab.go.id/")).toBe(SITE_CATEGORY_IDS.SUMBAWAKAB);
    expect(classifySiteCategory("https://diskominfotik.sumbawakab.go.id/")).toBe(
      SITE_CATEGORY_IDS.SUMBAWAKAB,
    );
    expect(
      classifySiteCategory({
        url: "https://setda.sumbawakab.go.id/berita",
        allowedHost: "setda.sumbawakab.go.id",
      }),
    ).toBe(SITE_CATEGORY_IDS.SUMBAWAKAB);

    // Domain yang hanya mengandung substring tidak boleh keliru diklasifikasikan
    expect(isSumbawaKabHost("fake-sumbawakab.go.id")).toBe(false);
    expect(classifySiteCategory("https://fake-sumbawakab.go.id/")).toBe(
      SITE_CATEGORY_IDS.EXTERNAL,
    );
  });

  it("mengelompokkan localhost, 127.0.0.1, *.local, dan IP privat sebagai Web Uji Lokal", () => {
    expect(classifySiteCategory("http://127.0.0.1:8080/positive-judi-01.html")).toBe(
      SITE_CATEGORY_IDS.LOCAL,
    );
    expect(classifySiteCategory("http://localhost:8080/index.html")).toBe(SITE_CATEGORY_IDS.LOCAL);
    expect(classifySiteCategory("http://[::1]:8080/test.html")).toBe(SITE_CATEGORY_IDS.LOCAL);
    expect(classifySiteCategory("https://fixture.local/")).toBe(SITE_CATEGORY_IDS.LOCAL);
    expect(classifySiteCategory("http://192.168.1.10:3000/")).toBe(SITE_CATEGORY_IDS.LOCAL);
    expect(classifySiteCategory("http://10.0.0.5/")).toBe(SITE_CATEGORY_IDS.LOCAL);
    expect(classifySiteCategory("http://172.16.0.2/")).toBe(SITE_CATEGORY_IDS.LOCAL);
    expect(isLocalTestHost("172.32.0.1")).toBe(false);
  });

  it("mengelompokkan situs publik non-sumbawakab.go.id sebagai Situs di Luar", () => {
    const externalUrls = [
      "https://kab-sumbawa.kpu.go.id/",
      "https://sipp.pn-sumbawabesar.go.id/",
      "https://www.pajak.go.id/id/kpp-pratama-sumbawa-besar",
      "https://uts.ac.id/",
      "https://bappeda.mataramkota.go.id/",
      "https://bimakab.go.id/",
      "https://dompukab.go.id/",
    ];
    for (const url of externalUrls) {
      expect(classifySiteCategory(url)).toBe(SITE_CATEGORY_IDS.EXTERNAL);
    }
  });

  it("menghitung total situs per kategori secara akurat", () => {
    const counts = countSitesByCategory([
      { url: "https://setda.sumbawakab.go.id/" },
      { url: "https://dikes.sumbawakab.go.id/" },
      { url: "https://uts.ac.id/" },
      { url: "http://127.0.0.1:8080/positive-judi-01.html" },
      { url: "http://localhost:8080/gambling.html" },
      { url: "http://127.0.0.1:8080/positive-phishing-01.html" },
    ]);

    expect(counts).toEqual({
      sumbawakab: 2,
      external: 1,
      local: 3,
      all: 6,
    });
  });

  it("memformat alamat tampilan untuk situs lokal, situs ber-path, dan situs root", () => {
    expect(
      formatSiteDisplayAddress({
        url: "https://kominfo.sumbawakab.go.id/",
        allowedHost: "kominfo.sumbawakab.go.id",
      }),
    ).toBe("kominfo.sumbawakab.go.id");

    expect(
      formatSiteDisplayAddress({
        url: "http://127.0.0.1:8080/positive-judi-01.html",
        allowedHost: "127.0.0.1",
      }),
    ).toBe("127.0.0.1:8080/positive-judi-01.html");

    expect(
      formatSiteDisplayAddress({
        url: "https://www.pajak.go.id/id/kpp-pratama-sumbawa-besar",
        allowedHost: "www.pajak.go.id",
      }),
    ).toBe("www.pajak.go.id/id/kpp-pratama-sumbawa-besar");

    expect(extractSiteHostname({ allowedHost: "dishub.sumbawakab.go.id" })).toBe(
      "dishub.sumbawakab.go.id",
    );
  });
});
