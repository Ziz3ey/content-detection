import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ScanWorkbenchPage from "./ScanWorkbenchPage.jsx";

afterEach(() => {
  cleanup();
});

describe("ScanWorkbenchPage (Pemindaian)", () => {
  it("merender PageHeader, validasi galat via Field error, progres job berjalan, dan unggah baseline .html > 1 MB dengan peringatan", async () => {
    const onSubmit = vi.fn((e) => e.preventDefault());
    const onBaselineHtmlChange = vi.fn();
    const onNavigate = vi.fn();

    render(
      <ScanWorkbenchPage
        mode="single"
        url="invalid-url"
        urlError="Masukkan URL absolut yang valid."
        officerEmail=""
        emailError="Email petugas wajib diisi untuk menerima notifikasi hasil pemindaian."
        activeJob={{
          id: "job-1",
          targetUrl: "https://sumbawakab.go.id",
          officerEmail: "petugas@sumbawakab.go.id",
          progressScanned: 3,
          progressTotal: 10,
        }}
        scanStatus="completed"
        resultPagesCount={10}
        onBaselineHtmlChange={onBaselineHtmlChange}
        onSubmit={onSubmit}
        onNavigate={onNavigate}
      />,
    );

    expect(screen.getByRole("heading", { name: "Pemindaian", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("Masukkan URL absolut yang valid.")).toBeInTheDocument();
    expect(screen.getByText(/Email petugas wajib diisi/i)).toBeInTheDocument();

    const progress = screen.getByRole("progressbar", { name: "Progres pemindaian" });
    expect(progress).toHaveAttribute("aria-valuenow", "3");
    expect(progress).toHaveAttribute("aria-valuemax", "10");
    expect(screen.getByText("3 dari 10 halaman")).toBeInTheDocument();

    // Buka disclosure Baseline HTML (opsional) dan uji muat berkas > 1 MB
    const disclosureBtn = screen.getByRole("button", { name: /Baseline HTML \(opsional\)/i });
    fireEvent.click(disclosureBtn);
    expect(disclosureBtn).toHaveAttribute("aria-expanded", "true");

    const fileInput = screen.getByLabelText("Pilih berkas HTML baseline");
    const largeContent = "<html>" + "a".repeat(1024 * 1024 + 50) + "</html>";
    const largeFile = new File([largeContent], "large-baseline.html", { type: "text/html" });
    fireEvent.change(fileInput, { target: { files: [largeFile] } });

    await waitFor(() => {
      expect(screen.getByText(/melebihi 1 MB/i)).toBeInTheDocument();
      expect(onBaselineHtmlChange).toHaveBeenCalledWith(largeContent);
    });
  });
});
