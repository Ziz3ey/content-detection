import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import SitesPage from "./SitesPage.jsx";

afterEach(() => {
  cleanup();
});

const sampleSites = [
  {
    id: "s-1",
    name: "Portal Sumbawa",
    url: "https://sumbawakab.go.id/",
    allowedHost: "sumbawakab.go.id",
    status: "active",
    maxDepth: 2,
    maxPages: 50,
    baselineHtml: "<html>ok</html>",
  },
  {
    id: "s-2",
    name: "Dishub Sumbawa",
    url: "https://dishub.sumbawakab.go.id/",
    allowedHost: "dishub.sumbawakab.go.id",
    status: "inactive",
    maxDepth: 1,
    maxPages: 10,
    baselineHtml: null,
  },
];

const mixedCategorySites = [
  ...sampleSites,
  {
    id: "ext-1",
    name: "Bappeda Kota Mataram",
    url: "https://bappeda.mataramkota.go.id/",
    allowedHost: "bappeda.mataramkota.go.id",
    status: "active",
    maxDepth: 1,
    maxPages: 20,
    baselineHtml: null,
  },
  {
    id: "ext-2",
    name: "KPP Pratama Sumbawa Besar",
    url: "https://www.pajak.go.id/id/kpp-pratama-sumbawa-besar",
    allowedHost: "www.pajak.go.id",
    status: "active",
    maxDepth: 1,
    maxPages: 20,
    baselineHtml: null,
  },
  {
    id: "loc-1",
    name: "Sampel Uji: Slot Gacor (Judi)",
    url: "http://127.0.0.1:8080/positive-judi-01.html",
    allowedHost: "127.0.0.1",
    status: "active",
    maxDepth: 0,
    maxPages: 1,
    baselineHtml: null,
  },
];

describe("SitesPage (Manajemen Situs)", () => {
  it("merender mode kontainer 900/600/<600, validasi URL pada Modal, dan ConfirmDialog penghapusan", async () => {
    const onCreateSite = vi.fn();
    const onUpdateSite = vi.fn();
    const onDeleteSite = vi.fn();

    const { rerender } = render(
      <SitesPage
        sites={sampleSites}
        containerWidth={1100}
        onCreateSite={onCreateSite}
        onUpdateSite={onUpdateSite}
        onDeleteSite={onDeleteSite}
      />,
    );

    expect(document.querySelector('[data-container-mode="desktop"]')).toBeInTheDocument();
    expect(screen.getByText("Tersedia")).toBeInTheDocument();
    expect(screen.getByText("Belum ada")).toBeInTheDocument();
    expect(screen.getByText("Kedalaman 2 · Maks. 50 halaman")).toBeInTheDocument();

    rerender(<SitesPage sites={sampleSites} containerWidth={700} />);
    expect(document.querySelector('[data-container-mode="tablet"]')).toBeInTheDocument();

    rerender(<SitesPage sites={sampleSites} containerWidth={360} />);
    expect(document.querySelector('[data-container-mode="mobile"]')).toBeInTheDocument();

    // Validasi URL tidak valid lewat Modal
    fireEvent.click(screen.getByRole("button", { name: /tambah situs/i }));
    fireEvent.change(screen.getByLabelText(/Nama instansi/i), {
      target: { value: "Situs Uji" },
    });
    fireEvent.change(screen.getByLabelText(/URL situs/i), {
      target: { value: "bukan-url" },
    });
    fireEvent.click(screen.getByRole("button", { name: /simpan situs/i }));
    expect(await screen.findByText(/Masukkan URL absolut yang valid/i)).toBeInTheDocument();
    expect(onCreateSite).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("heading", { name: "Tambah situs baru" })).not.toBeInTheDocument();
  });

  it("memisahkan situs Pemkab Sumbawa, Situs di Luar, dan Web Uji Lokal ke dalam tab masing-masing", () => {
    render(<SitesPage sites={mixedCategorySites} containerWidth={1100} />);

    // Default aktif: tab Pemkab Sumbawa (hanya 2 situs sumbawakab.go.id)
    const sumbawaTab = screen.getByRole("tab", { name: /Pemkab Sumbawa/i });
    const externalTab = screen.getByRole("tab", { name: /Situs di Luar/i });
    const localTab = screen.getByRole("tab", { name: /Web Uji Lokal/i });
    const allTab = screen.getByRole("tab", { name: /Semua/i });

    expect(sumbawaTab).toHaveAttribute("aria-selected", "true");
    expect(sumbawaTab).toHaveTextContent("2");
    expect(externalTab).toHaveTextContent("2");
    expect(localTab).toHaveTextContent("1");
    expect(allTab).toHaveTextContent("5");

    expect(screen.getByText("Portal Sumbawa")).toBeInTheDocument();
    expect(screen.getByText("Dishub Sumbawa")).toBeInTheDocument();
    expect(screen.queryByText("Bappeda Kota Mataram")).not.toBeInTheDocument();
    expect(screen.queryByText("Sampel Uji: Slot Gacor (Judi)")).not.toBeInTheDocument();

    // Pindah ke tab Situs di Luar
    fireEvent.click(externalTab);
    expect(externalTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Bappeda Kota Mataram")).toBeInTheDocument();
    expect(screen.getByText("KPP Pratama Sumbawa Besar")).toBeInTheDocument();
    expect(screen.getByText("www.pajak.go.id/id/kpp-pratama-sumbawa-besar")).toBeInTheDocument();
    expect(screen.queryByText("Portal Sumbawa")).not.toBeInTheDocument();
    expect(screen.queryByText("Sampel Uji: Slot Gacor (Judi)")).not.toBeInTheDocument();

    // Pindah ke tab Web Uji Lokal
    fireEvent.click(localTab);
    expect(localTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Sampel Uji: Slot Gacor (Judi)")).toBeInTheDocument();
    expect(screen.getByText("127.0.0.1:8080/positive-judi-01.html")).toBeInTheDocument();
    expect(screen.queryByText("Portal Sumbawa")).not.toBeInTheDocument();
    expect(screen.queryByText("Bappeda Kota Mataram")).not.toBeInTheDocument();

    // Pindah ke tab Semua: seluruh situs tampil beserta badge kategorinya
    fireEvent.click(allTab);
    expect(allTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Portal Sumbawa")).toBeInTheDocument();
    expect(screen.getByText("Bappeda Kota Mataram")).toBeInTheDocument();
    expect(screen.getByText("Sampel Uji: Slot Gacor (Judi)")).toBeInTheDocument();
  });

  it("menawarkan perpindahan ke tab Semua saat pencarian cocok di kategori lain dan otomatis berpindah kategori saat menambah situs", async () => {
    const onCreateSite = vi.fn().mockResolvedValue({});
    render(
      <SitesPage
        sites={mixedCategorySites}
        containerWidth={1100}
        onCreateSite={onCreateSite}
      />,
    );

    // Cari situs uji lokal dari tab default (Pemkab Sumbawa)
    const searchInput = screen.getByLabelText("Cari situs");
    fireEvent.change(searchInput, { target: { value: "Slot Gacor" } });

    expect(screen.getByText(/Ditemukan 1 situs yang cocok pada kategori lain/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Lihat di Semua \(1\)/i }));

    expect(screen.getByRole("tab", { name: /Semua/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Sampel Uji: Slot Gacor (Judi)")).toBeInTheDocument();

    // Kembali ke tab Pemkab Sumbawa lalu tambah situs web uji lokal baru
    fireEvent.click(screen.getByRole("tab", { name: /Pemkab Sumbawa/i }));
    fireEvent.change(searchInput, { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: /tambah situs/i }));
    fireEvent.change(screen.getByLabelText(/Nama instansi/i), {
      target: { value: "Sampel Uji Baru" },
    });
    fireEvent.change(screen.getByLabelText(/URL situs/i), {
      target: { value: "http://127.0.0.1:8080/test-baru.html" },
    });

    expect(screen.getByText("Kategori otomatis:")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /simpan situs/i }));

    await waitFor(() => {
      expect(onCreateSite).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Sampel Uji Baru",
          url: "http://127.0.0.1:8080/test-baru.html",
        }),
      );
    });
    expect(screen.getByRole("tab", { name: /Web Uji Lokal/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
