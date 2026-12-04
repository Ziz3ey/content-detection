import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ScanDetail from "./ScanDetail.jsx";

afterEach(() => {
  cleanup();
});

const richPage = {
  id: "scan-detail-1",
  url: "https://bappeda.sumbawakab.go.id/berita/halaman-2",
  scannedAt: "2026-11-09T07:00:00.000Z",
  scanSource: "SCHEDULED",
  officerEmail: "petugas.sandi@sumbawakab.go.id",
  depth: 1,
  crawl: {
    success: true,
    status: 200,
    contentType: "text/html",
    title: "Badan Perencanaan Pembangunan Daerah",
  },
  textDetectionStatus: "success",
  textDetection: {
    success: true,
    data: {
      detected: true,
      categories: [
        {
          category: "gambling",
          matches: [
            {
              pattern: "slot deposit pulsa gacor",
              snippet:
                "Lorem ipsum dolor sit amet, consectetur adipiscing elit, disisipkan kata kunci slot deposit pulsa gacor pada bagian pengumuman panjang agar pengujian tombol tampilkan selengkapnya aktif secara otomatis pada kartu ini.",
              start: 80,
              end: 104,
            },
          ],
        },
      ],
    },
  },
  linkDetectionStatus: "success",
  linkDetection: {
    success: true,
    data: {
      detected: true,
      links: [
        {
          url: "https://promo-hadiah.xyz/?redirect=http://192.0.2.5/login",
          anchorText: "Klaim Bantuan",
          indicators: [
            { type: "external_redirect_parameter", risk: "Tinggi", description: "Redirect eksternal" },
          ],
        },
      ],
    },
  },
  defacementDetectionStatus: "success",
  defacementDetection: {
    success: true,
    data: {
      detected: true,
      indicators: [
        {
          type: "title_mismatch",
          description: "Judul halaman berbeda dari baseline.",
          baselineValue: "Bappeda Resmi",
          currentValue: "Defaced Page",
        },
      ],
    },
  },
  emailNotification: {
    status: "failed",
    recipient: "petugas.sandi@sumbawakab.go.id",
    errorMessage: "Koneksi SMTP terputus",
  },
};

const cleanPage = {
  id: "scan-clean-2",
  url: "https://bappeda.sumbawakab.go.id/",
  scannedAt: "2026-11-09T07:01:00.000Z",
  depth: 0,
  crawl: { success: true, status: 200, contentType: "text/html", title: "Beranda Bappeda" },
  textDetection: { success: true, data: { detected: false, categories: [] } },
  linkDetection: { success: true, data: { detected: false, links: [] } },
  defacementDetection: { success: false, error: { code: "BASELINE_NOT_PROVIDED" } },
  defacementDetectionStatus: "skipped",
};

describe("ScanDetail (Hasil & Detail Riwayat)", () => {
  it("merender header, baris meta, 3 kartu detektor, tanpa label kapital semua, dan tanpa ikon centang pada Terindikasi", () => {
    const onExportPDF = vi.fn();
    const onExportCSV = vi.fn();
    const onResendEmail = vi.fn();
    const onBack = vi.fn();

    render(
      <ScanDetail
        mode="history"
        pages={[richPage, cleanPage]}
        sites={[{ name: "Bappeda Sumbawa", url: "https://bappeda.sumbawakab.go.id" }]}
        onBack={onBack}
        onExportPDF={onExportPDF}
        onExportCSV={onExportCSV}
        onResendEmail={onResendEmail}
      />,
    );

    expect(screen.getByRole("heading", { name: "Bappeda Sumbawa", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /kembali ke riwayat/i })).toBeInTheDocument();
    expect(screen.queryByText("DETAIL RIWAYAT")).not.toBeInTheDocument();

    // Pastikan badge Terindikasi memakai tone danger (bukan clean/centang)
    const indicatedBadges = document.querySelectorAll(".ui-status-badge--indicated");
    expect(indicatedBadges.length).toBeGreaterThanOrEqual(4);
    for (const badge of indicatedBadges) {
      expect(badge).toHaveClass("ui-status-badge--tone-danger");
      // Pastikan tidak ada ikon Check (Lucide Check memiliki class lucide-check bila ada, dan StatusBadge indicated memakai lucide-triangle-alert)
      const svg = badge.querySelector("svg");
      expect(svg?.classList.contains("lucide-check")).toBe(false);
    }

    // Filter SegmentedControl halaman berfungsi
    fireEvent.click(screen.getByRole("radio", { name: /bebas indikasi/i }));
    expect(
      screen.queryByRole("button", { name: /halaman-2/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: new RegExp(cleanPage.url) })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /semua/i }));
    const trigger = screen.getByRole("button", { name: /halaman-2/i });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    // Cuplikan disorot dengan <mark> dan mendukung tampilkan selengkapnya
    const marks = document.querySelectorAll("mark.sd-highlight");
    expect(marks.length).toBe(1);
    expect(marks[0]).toHaveTextContent("slot deposit pulsa gacor");
    const clampBtn = screen.getByRole("button", { name: /tampilkan selengkapnya/i });
    fireEvent.click(clampBtn);
    expect(screen.getByRole("button", { name: /tampilkan ringkas/i })).toBeInTheDocument();

    // Tautan & Defacement terisi bersih
    expect(screen.getByText("Parameter pengalihan eksternal")).toBeInTheDocument();
    expect(screen.getByText("Perbedaan judul halaman")).toBeInTheDocument();
    expect(screen.queryByText("Data tidak tersedia")).not.toBeInTheDocument();

    // Tombol Kirim ulang pada Alert email gagal
    fireEvent.click(screen.getByRole("button", { name: "Kirim ulang" }));
    expect(onResendEmail).toHaveBeenCalledWith("scan-detail-1");

    // Aksi header PDF & Menu Lainnya
    fireEvent.click(screen.getByRole("button", { name: /ekspor pdf/i }));
    expect(onExportPDF).toHaveBeenCalled();
  });

  it("bila pemindaian gagal total, kesimpulan adalah Gagal dan bukan Bebas indikasi", () => {
    const failedOnly = {
      id: "scan-fail",
      url: "https://fail.sumbawakab.go.id/",
      scannedAt: "2026-11-09T07:00:00.000Z",
      depth: 0,
      crawl: { success: false, status: 504, error: { code: "REQUEST_TIMEOUT" } },
      textDetection: null,
      linkDetection: null,
      defacementDetection: null,
      textDetectionStatus: "skipped",
      linkDetectionStatus: "skipped",
      defacementDetectionStatus: "skipped",
    };

    render(<ScanDetail mode="results" pages={[failedOnly]} />);
    expect(screen.getAllByText("Gagal").length).toBeGreaterThanOrEqual(1);
    expect(document.querySelector(".ui-status-badge--clean")).toBeNull();
    expect(screen.getByText(/Waktu permintaan habis/i)).toBeInTheDocument();
  });

  it("menampilkan EmptyState dengan tombol Mulai pemindaian saat kosong", () => {
    const onNavigate = vi.fn();
    render(<ScanDetail mode="results" pages={[]} onNavigate={onNavigate} />);
    expect(screen.getByText("Belum ada hasil pemeriksaan terbaru.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /mulai pemindaian/i }));
    expect(onNavigate).toHaveBeenCalledWith("pemeriksaan");
  });

  it("menampilkan lokasi temuan detail (bagian HTML, selector, baris HTML, dan path URL) pada detail riwayat", () => {
    const locatedPage = {
      ...richPage,
      textDetection: {
        success: true,
        data: {
          detected: true,
          categories: [
            {
              category: "gambling",
              matches: [
                {
                  pattern: "slot gacor",
                  start: 15,
                  end: 24,
                  snippet: "Berita daerah memuat slot gacor di konten utama.",
                  location: {
                    url: "https://bappeda.sumbawakab.go.id/berita/halaman-2",
                    path: "/berita/halaman-2",
                    section: "Paragraf (<p>)",
                    selector: "main > article > p",
                    line: 42,
                    charRange: "15-24",
                  },
                },
              ],
            },
          ],
        },
      },
    };

    render(<ScanDetail mode="history" pages={[locatedPage]} />);
    const trigger = screen.getByRole("button", { name: /halaman-2/i });
    fireEvent.click(trigger);

    expect(screen.getAllByText("Lokasi temuan").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Paragraf (<p>)")).toBeInTheDocument();
    expect(screen.getByText("main > article > p")).toBeInTheDocument();
    expect(screen.getByText(/Baris HTML 42/)).toBeInTheDocument();
    expect(screen.getByText(/Karakter 15-24/)).toBeInTheDocument();
  });
});
