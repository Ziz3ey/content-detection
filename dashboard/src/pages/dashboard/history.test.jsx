import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import HistoryPage from "./HistoryPage.jsx";
import { historyToPage, summarizeIndications } from "./scanHelpers.js";

describe("HistoryPage (Riwayat Pemindaian)", () => {
  afterEach(() => {
    cleanup();
  });

  const mockSites = [
    {
      id: "site-1",
      name: "Portal Resmi Kabupaten Sumbawa",
      url: "https://sumbawakab.go.id",
      allowedHost: "sumbawakab.go.id",
    },
    {
      id: "site-2",
      name: "Dinas Kesehatan",
      url: "https://dinkes.sumbawakab.go.id",
      allowedHost: "dinkes.sumbawakab.go.id",
    },
    {
      id: "site-3",
      name: "Diskominfo Sumbawa",
      url: "https://diskominfo.sumbawakab.go.id",
      allowedHost: "diskominfo.sumbawakab.go.id",
    },
  ];

  const mockScans = [
    {
      id: "scan-1",
      url: "https://sumbawakab.go.id/portal",
      scannedAt: "2026-11-10T08:00:00.000Z",
      scanSource: "SCHEDULED",
      crawlStatus: "success",
      findings: { gambling: 0, pornography: 0 },
      officerEmail: "admin@sumbawakab.go.id",
    },
    {
      id: "scan-2",
      url: "https://dinkes.sumbawakab.go.id/layanan",
      scannedAt: "2026-11-10T07:30:00.000Z",
      scanSource: "MANUAL",
      crawlStatus: "success",
      findings: { gambling: 2, link: 1, defacement: 1 },
      officerEmail: "petugas.sandi@sumbawakab.go.id",
    },
    {
      id: "scan-3",
      url: "https://diskominfo.sumbawakab.go.id/konten",
      scannedAt: "2026-11-09T12:00:00.000Z",
      scanSource: "SCHEDULED",
      crawlStatus: "failed",
      httpStatus: 500,
      officerEmail: "petugas.sandi@sumbawakab.go.id",
    },
  ];

  const defaultProps = {
    history: mockScans,
    historyLoading: false,
    historyError: "",
    historyDeleteError: "",
    sites: mockSites,
    onRefreshHistory: vi.fn(),
    onDeleteHistory: vi.fn(),
    onViewHistory: vi.fn(),
    onExportListCSV: vi.fn(),
    onExportSinglePDF: vi.fn(),
    onResendEmail: vi.fn(),
    onNavigate: vi.fn(),
    historyToPage: (s) => s,
    summarizeIndications: () => ({ categories: [], total: 0 }),
    deletingHistoryId: "",
    exportSuccessMsg: "",
    onClearExportSuccessMsg: vi.fn(),
  };

  it("merender PageHeader dengan judul, deskripsi, tombol Ekspor CSV dan Perbarui", () => {
    render(<HistoryPage {...defaultProps} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Riwayat pemindaian" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Seluruh pemindaian manual dan terjadwal beserta hasilnya.")
    ).toBeInTheDocument();

    const exportBtn = screen.getByRole("button", { name: /ekspor csv/i });
    const refreshBtn = screen.getByRole("button", { name: /perbarui data riwayat/i });

    expect(exportBtn).toBeInTheDocument();
    expect(refreshBtn).toBeInTheDocument();

    fireEvent.click(exportBtn);
    expect(defaultProps.onExportListCSV).toHaveBeenCalledTimes(1);

    fireEvent.click(refreshBtn);
    expect(defaultProps.onRefreshHistory).toHaveBeenCalledTimes(1);
  });

  it("merender 4 angka ringkasan ringkas sejajar dengan nilai dan tone warna yang akurat", () => {
    const { container } = render(<HistoryPage {...defaultProps} />);

    expect(screen.getByText("Total pemindaian")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument(); // 3 scans

    expect(screen.getByText("Berhasil", { selector: ".hs-summary-label" })).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument(); // 2 successful crawls

    expect(screen.getByText("Dengan indikasi")).toBeInTheDocument();
    const indicatedValue = container.querySelector(".hs-summary-value--danger");
    expect(indicatedValue).toBeInTheDocument();
    expect(indicatedValue.textContent).toBe("1");

    expect(screen.getByText("Gagal", { selector: ".hs-summary-label" })).toBeInTheDocument();
    const failedValue = container.querySelector(".hs-summary-value--warning");
    expect(failedValue).toBeInTheDocument();
    expect(failedValue.textContent).toBe("1"); // 1 failed (scan-3)
  });

  it("filter pencarian menyaring nama situs dan URL dengan tombol hapus/reset", () => {
    render(<HistoryPage {...defaultProps} />);

    const searchInput = screen.getByLabelText("Cari situs atau URL");
    fireEvent.change(searchInput, { target: { value: "dinkes" } });

    expect(screen.getByText("Dinas Kesehatan")).toBeInTheDocument();
    expect(screen.queryByText("Portal Resmi Kabupaten Sumbawa")).not.toBeInTheDocument();
    expect(screen.queryByText("Diskominfo Sumbawa")).not.toBeInTheDocument();

    // Tombol Atur ulang muncul saat filter aktif
    const resetBtn = screen.getByRole("button", { name: "Atur ulang" });
    expect(resetBtn).toBeInTheDocument();

    fireEvent.click(resetBtn);
    expect(screen.getByText("Portal Resmi Kabupaten Sumbawa")).toBeInTheDocument();
    expect(screen.getByText("Dinas Kesehatan")).toBeInTheDocument();
  });

  it("SegmentedControl memfilter berdasarkan sumber dan memanggil onRefreshHistory", () => {
    const handleRefresh = vi.fn();
    render(<HistoryPage {...defaultProps} onRefreshHistory={handleRefresh} />);

    const manualBtn = screen.getByRole("radio", { name: "Manual" });
    fireEvent.click(manualBtn);

    expect(handleRefresh).toHaveBeenCalledWith("MANUAL");
    expect(screen.getByText("Dinas Kesehatan")).toBeInTheDocument(); // manual scan
    expect(screen.queryByText("Portal Resmi Kabupaten Sumbawa")).not.toBeInTheDocument();
  });

  it("perayapan gagal TIDAK PERNAH menghasilkan kesimpulan 'Bebas indikasi' melainkan 'Gagal'", () => {
    render(<HistoryPage {...defaultProps} />);

    // Baris scan-3 adalah crawlStatus failed
    // Hasilnya harus StatusBadge dengan teks 'Gagal' dan tone warning
    const failedLabel = screen.getByText("Gagal", { selector: ".ui-status-badge__label" });
    expect(failedLabel).toBeInTheDocument();
    expect(failedLabel.closest(".ui-badge")).toHaveClass("ui-badge--warning");

    // Temuan untuk perayapan gagal harus menampilkan teks peringatan
    expect(screen.getByText("Perayapan gagal")).toBeInTheDocument();

    // Bebas indikasi hanya untuk scan-1 (tone success)
    const cleanLabel = screen.getByText("Bebas indikasi", { selector: ".ui-status-badge__label" });
    expect(cleanLabel).toBeInTheDocument();
    expect(cleanLabel.closest(".ui-badge")).toHaveClass("ui-badge--success");

    // scan-2 dengan indikasi harus memakai label 'Terindikasi' dan tone danger (TIDAK PERNAH success/hijau)
    const indicatedLabel = screen.getByText("Terindikasi · 4", {
      selector: ".ui-status-badge__label",
    });
    expect(indicatedLabel).toBeInTheDocument();
    const indicatedBadge = indicatedLabel.closest(".ui-badge");
    expect(indicatedBadge).toHaveClass("ui-badge--danger");
    expect(indicatedBadge).toHaveClass("ui-status-badge--indicated");
    expect(indicatedBadge).not.toHaveClass("ui-badge--success");
    expect(indicatedBadge).not.toHaveClass("ui-status-badge--clean");
  });

  it("menampilkan maksimal 2 badge temuan dan sisanya sebagai +N badge", () => {
    render(<HistoryPage {...defaultProps} />);

    // scan-2 memiliki 3 kategori temuan (gambling: 2, link: 1, defacement: 1)
    expect(screen.getByText("Judi online 2")).toBeInTheDocument();
    expect(screen.getByText("Tautan 1")).toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
  });

  it("klik baris tabel dan tombol keyboard Enter memicu onViewHistory", () => {
    const handleView = vi.fn();
    const { container } = render(<HistoryPage {...defaultProps} onViewHistory={handleView} />);

    const rows = container.querySelectorAll(".hs-table-row");

    // Klik baris
    fireEvent.click(rows[0]);
    expect(handleView).toHaveBeenCalledWith("scan-1");

    // Enter keyboard pada baris kedua
    fireEvent.keyDown(rows[1], { key: "Enter" });
    expect(handleView).toHaveBeenCalledWith("scan-2");
  });

  it("tombol Detail dan Menu tindakan lain memanggil fungsi terkait", async () => {
    const handleResend = vi.fn();
    const handlePdf = vi.fn();
    render(
      <HistoryPage
        {...defaultProps}
        onResendEmail={handleResend}
        onExportSinglePDF={handlePdf}
      />
    );

    // Buka menu tindakan pada baris pertama
    const menuButtons = screen.getAllByRole("button", { name: /menu tindakan/i });
    fireEvent.click(menuButtons[0]);

    const resendItem = await screen.findByRole("menuitem", { name: "Kirim ulang email" });
    fireEvent.click(resendItem);
    expect(handleResend).toHaveBeenCalledWith("scan-1");

    // Buka menu lagi dan uji ekspor PDF
    fireEvent.click(screen.getAllByRole("button", { name: /menu tindakan/i })[0]);
    const pdfItem = await screen.findByRole("menuitem", { name: "Ekspor PDF" });
    fireEvent.click(pdfItem);
    expect(handlePdf).toHaveBeenCalledWith(mockScans[0]);
  });

  it("penghapusan catatan membuka ConfirmDialog tone='danger' dan hanya menghapus setelah konfirmasi", async () => {
    const handleDelete = vi.fn();
    render(<HistoryPage {...defaultProps} onDeleteHistory={handleDelete} />);

    // Klik menu tindakan baris pertama
    const menuButtons = screen.getAllByRole("button", { name: /menu tindakan/i });
    fireEvent.click(menuButtons[0]);

    const deleteMenuItem = await screen.findByRole("menuitem", { name: "Hapus catatan" });
    fireEvent.click(deleteMenuItem);

    // Dialog konfirmasi harus terbuka
    expect(
      screen.getByRole("heading", { name: "Hapus catatan pemindaian?" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Catatan yang dihapus tidak dapat dikembalikan/i)
    ).toBeInTheDocument();

    // Batal
    const cancelBtn = screen.getByRole("button", { name: "Batal" });
    fireEvent.click(cancelBtn);
    expect(handleDelete).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Hapus catatan pemindaian?" })).not.toBeInTheDocument();
    });

    // Buka dialog lagi dan konfirmasi Hapus
    fireEvent.click(screen.getAllByRole("button", { name: /menu tindakan/i })[0]);
    const deleteMenuItem2 = await screen.findByRole("menuitem", { name: "Hapus catatan" });
    fireEvent.click(deleteMenuItem2);

    const confirmBtn = screen.getByRole("button", { name: "Hapus" });
    fireEvent.click(confirmBtn);
    expect(handleDelete).toHaveBeenCalledWith("scan-1");
  });

  it("paginasi bekerja dengan benar saat membatasi jumlah data per halaman", () => {
    const manyScans = Array.from({ length: 25 }, (_, idx) => ({
      id: `scan-many-${idx}`,
      url: `https://sumbawakab.go.id/page-${idx}`,
      scannedAt: "2026-11-10T08:00:00.000Z",
      crawlStatus: "success",
    }));

    render(<HistoryPage {...defaultProps} history={manyScans} />);

    expect(screen.getByText("Menampilkan 1–10 dari 25 pemindaian")).toBeInTheDocument();
    expect(screen.getByText("Halaman 1 dari 3")).toBeInTheDocument();

    // Tombol berikutnya
    const nextBtn = screen.getByRole("button", { name: "Berikutnya" });
    fireEvent.click(nextBtn);
    expect(screen.getByText("Menampilkan 11–20 dari 25 pemindaian")).toBeInTheDocument();
    expect(screen.getByText("Halaman 2 dari 3")).toBeInTheDocument();

    // Tombol sebelumnya
    const prevBtn = screen.getByRole("button", { name: "Sebelumnya" });
    fireEvent.click(prevBtn);
    expect(screen.getByText("Menampilkan 1–10 dari 25 pemindaian")).toBeInTheDocument();
  });

  it("merender TableSkeleton saat historyLoading bernilai true", () => {
    render(<HistoryPage {...defaultProps} historyLoading={true} />);

    expect(screen.getByLabelText("Memuat riwayat pemindaian")).toBeInTheDocument();
    expect(screen.queryByText("Portal Resmi Kabupaten Sumbawa")).not.toBeInTheDocument();
  });

  it("merender TableEmpty saat data riwayat kosong total", () => {
    render(<HistoryPage {...defaultProps} history={[]} />);

    expect(screen.getByText("Belum ada riwayat pemindaian")).toBeInTheDocument();
    const startScanBtn = screen.getByRole("button", { name: "Mulai pemindaian" });
    expect(startScanBtn).toBeInTheDocument();

    fireEvent.click(startScanBtn);
    expect(defaultProps.onNavigate).toHaveBeenCalledWith("pemeriksaan");
  });

  it("merender TableEmpty saat tidak ada data yang cocok dengan filter", () => {
    render(<HistoryPage {...defaultProps} />);

    const searchInput = screen.getByLabelText("Cari situs atau URL");
    fireEvent.change(searchInput, { target: { value: "zzzz-tidak-ditemukan-xxxx" } });

    expect(
      screen.getByText("Tidak ada pemindaian yang cocok dengan filter")
    ).toBeInTheDocument();
  });

  it("merender Alert tone='danger' saat historyError ada dengan tombol coba lagi", () => {
    const handleRefresh = vi.fn();
    render(
      <HistoryPage
        {...defaultProps}
        historyError="Koneksi terputus ke server"
        onRefreshHistory={handleRefresh}
      />
    );

    expect(
      screen.getByText(/Gagal memuat riwayat: Koneksi terputus ke server/i)
    ).toBeInTheDocument();

    const retryBtn = screen.getByRole("button", { name: "Coba lagi" });
    fireEvent.click(retryBtn);
    expect(handleRefresh).toHaveBeenCalledTimes(1);
  });

  it("mengetik 'xyznotfound999' menampilkan TableEmpty dan tombol Atur ulang yang memulihkan data", () => {
    render(<HistoryPage {...defaultProps} />);

    const searchInput = screen.getByLabelText("Cari situs atau URL");
    fireEvent.change(searchInput, { target: { value: "xyznotfound999" } });

    expect(
      screen.getByText("Tidak ada pemindaian yang cocok dengan filter")
    ).toBeInTheDocument();

    const resetBtn = screen.getByRole("button", { name: "Atur ulang" });
    expect(resetBtn).toBeInTheDocument();

    fireEvent.click(resetBtn);
    expect(searchInput.value).toBe("");
    expect(screen.getByText("Portal Resmi Kabupaten Sumbawa")).toBeInTheDocument();
  });

  it("merender kolom tabel sesuai prioritas pada tiga lebar kontainer (>=900, 600-899, <600)", () => {
    const { container, rerender } = render(
      <HistoryPage {...defaultProps} containerWidth={1100} />
    );

    // 1. Desktop (>= 900px): 6 kolom header lengkap
    expect(container.querySelector(".hs-main-card-wrap")).toHaveAttribute(
      "data-container-mode",
      "desktop"
    );
    const desktopHeaders = Array.from(container.querySelectorAll(".hs-table thead th")).map(
      (th) => th.textContent
    );
    expect(desktopHeaders).toEqual(["Situs", "Waktu", "Sumber", "Temuan", "Hasil", "Aksi"]);

    // 2. Tablet / Menengah (600-899px): 3 kolom prioritas (Situs, Hasil, Aksi)
    rerender(<HistoryPage {...defaultProps} containerWidth={700} />);
    expect(container.querySelector(".hs-main-card-wrap")).toHaveAttribute(
      "data-container-mode",
      "tablet"
    );
    const tabletHeaders = Array.from(container.querySelectorAll(".hs-table thead th")).map(
      (th) => th.textContent
    );
    expect(tabletHeaders).toEqual(["Situs", "Hasil", "Aksi"]);
    expect(container.querySelectorAll(".hs-inline-meta").length).toBeGreaterThanOrEqual(3);

    // 3. Mobile (< 600px): tanpa thead, mode kartu bertumpuk
    rerender(<HistoryPage {...defaultProps} containerWidth={390} />);
    expect(container.querySelector(".hs-main-card-wrap")).toHaveAttribute(
      "data-container-mode",
      "mobile"
    );
    expect(container.querySelector(".hs-table thead")).not.toBeInTheDocument();
  });

  it("kartu mobile tidak menampilkan elemen duplikat, tidak menampilkan email petugas, dan tidak merender '—' saat Temuan kosong", () => {
    const cleanOnlyScans = [
      {
        id: "scan-clean-only",
        url: "https://sumbawakab.go.id/portal",
        scannedAt: "2026-11-10T08:00:00.000Z",
        scanSource: "SCHEDULED",
        crawlStatus: "success",
        findings: { gambling: 0, pornography: 0 },
        officerEmail: "rahasia.petugas@sumbawakab.go.id",
      },
    ];

    const { container } = render(
      <HistoryPage
        {...defaultProps}
        history={cleanOnlyScans}
        containerWidth={390}
      />
    );

    // 1. Email petugas tidak tampil di kartu mobile
    expect(
      screen.queryByText(/rahasia\.petugas@sumbawakab\.go\.id/i)
    ).not.toBeInTheDocument();

    // 2. Host muncul satu kali saja (tanpa duplikasi)
    expect(screen.getAllByText("sumbawakab.go.id")).toHaveLength(1);

    // 3. Tanda '—' tidak dirender untuk Temuan kosong di kartu mobile
    expect(container.querySelector(".hs-col-findings")).not.toBeInTheDocument();
    expect(screen.queryByText("—")).not.toBeInTheDocument();

    // 4. Baris bawah memiliki StatusBadge, Detail, dan Menu
    const cleanLabel = screen.getByText("Bebas indikasi", {
      selector: ".ui-status-badge__label",
    });
    expect(cleanLabel).toBeInTheDocument();
    expect(cleanLabel.closest(".ui-badge")).toHaveClass("ui-badge--success");
    expect(screen.getByRole("button", { name: "Detail" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /menu tindakan/i })).toBeInTheDocument();
  });

  it("tombol disclosure Filter mengubah aria-expanded dan menampilkan jumlah filter aktif", () => {
    render(<HistoryPage {...defaultProps} containerWidth={390} />);

    const disclosureBtn = screen.getByRole("button", { name: /^Filter/i });
    expect(disclosureBtn).toHaveAttribute("aria-expanded", "false");
    expect(disclosureBtn).toHaveTextContent("Filter");

    // Buka panel filter
    fireEvent.click(disclosureBtn);
    expect(disclosureBtn).toHaveAttribute("aria-expanded", "true");

    const filterPanel = document.getElementById("hs-filter-panel");
    expect(filterPanel).toHaveClass("is-expanded");

    // Ubah 2 filter select
    fireEvent.change(screen.getByLabelText("Filter hasil"), {
      target: { value: "indicated" },
    });
    fireEvent.change(screen.getByLabelText("Urutan waktu"), {
      target: { value: "oldest" },
    });

    expect(disclosureBtn).toHaveTextContent("Filter (2)");
    // Tombol Atur ulang di dalam panel filter aktif
    expect(screen.getByRole("button", { name: "Atur ulang" })).toBeInTheDocument();
  });

  it("menampilkan lokasi temuan ringkas pada kolom Temuan di daftar riwayat", () => {
    const locatedHistory = [
      {
        id: "scan-loc-row-1",
        url: "https://diskominfosandi.sumbawakab.go.id/berita/pengumuman",
        scannedAt: "2026-12-03T09:00:00.000Z",
        scanSource: "MANUAL",
        crawlStatus: "success",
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
                    pattern: "slot gacor",
                    start: 20,
                    end: 29,
                    snippet: "Isi pengumuman memuat slot gacor.",
                    location: {
                      url: "https://diskominfosandi.sumbawakab.go.id/berita/pengumuman",
                      path: "/berita/pengumuman",
                      section: "Paragraf (<p>)",
                      selector: "main > p",
                      line: 25,
                      charRange: "20-29",
                    },
                  },
                ],
              },
            ],
          },
        },
        linkDetectionStatus: "success",
        linkDetection: { success: true, data: { detected: false, links: [] } },
      },
    ];

    render(
      <HistoryPage
        {...defaultProps}
        history={locatedHistory}
        historyToPage={historyToPage}
        summarizeIndications={summarizeIndications}
        containerWidth={1100}
      />,
    );

    expect(screen.getByText("slot gacor")).toBeInTheDocument();
    expect(screen.getByText(/\/berita\/pengumuman/)).toBeInTheDocument();
    expect(screen.getByText(/main > p:25/)).toBeInTheDocument();
  });
});
