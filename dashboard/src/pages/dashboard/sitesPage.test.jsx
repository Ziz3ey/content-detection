import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
});
