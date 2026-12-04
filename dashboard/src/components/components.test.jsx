import React, { useState, useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  Button,
  IconButton,
  Field,
  Input,
  Modal,
  ConfirmDialog,
  StatusBadge,
  SegmentedControl,
  Table,
  TableRow,
  TableCell,
  BrandMark,
  Menu,
  MenuItem,
  MenuDivider,
  PageHeader,
} from "./index.js";
import { Shield, Trash2 } from "lucide-react";

afterEach(() => {
  cleanup();
});

describe("Pustaka Komponen Dasar (Base Components)", () => {
  describe("Button & IconButton", () => {
    it("klik tombol biasa memanggil handler onClick", () => {
      const handleClick = vi.fn();
      render(<Button onClick={handleClick}>Simpan</Button>);

      const btn = screen.getByRole("button", { name: "Simpan" });
      fireEvent.click(btn);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it("tombol dengan prop loading memblokir klik dan memasang atribut aria-busy", () => {
      const handleClick = vi.fn();
      render(
        <Button loading onClick={handleClick}>
          Proses
        </Button>,
      );

      const btn = screen.getByRole("button", { name: "Proses" });
      expect(btn).toHaveAttribute("aria-busy", "true");
      expect(btn).toBeDisabled();

      fireEvent.click(btn);
      expect(handleClick).not.toHaveBeenCalled();
    });

    it("IconButton tanpa prop label memunculkan peringatan/error konsol pengembangan", () => {
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      render(<IconButton icon={Trash2} />);

      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it("IconButton dengan label yang valid memasang aria-label dan title", () => {
      render(<IconButton icon={Trash2} label="Hapus data" />);
      const btn = screen.getByRole("button", { name: "Hapus data" });
      expect(btn).toHaveAttribute("aria-label", "Hapus data");
      expect(btn).toHaveAttribute("title", "Hapus data");
    });
  });

  describe("Field & Input", () => {
    it("label terhubung otomatis ke input lewat id dan htmlFor", () => {
      render(
        <Field label="Alamat Website" hint="Masukkan domain resmi">
          <Input placeholder="https://..." />
        </Field>,
      );

      const input = screen.getByLabelText(/Alamat Website/i);
      expect(input).toBeInTheDocument();
      expect(input.id).toBeTruthy();

      const label = screen.getByText("Alamat Website").closest("label");
      expect(label).toHaveAttribute("for", input.id);
    });

    it("pesan galat terhubung lewat aria-describedby dan aria-invalid terpasang", () => {
      render(
        <Field label="Email Petugas" error="Format email tidak valid">
          <Input defaultValue="bukan-email" />
        </Field>,
      );

      const input = screen.getByLabelText(/Email Petugas/i);
      expect(input).toHaveAttribute("aria-invalid", "true");

      const describedBy = input.getAttribute("aria-describedby");
      expect(describedBy).toBeTruthy();

      const errorElement = screen.getByRole("alert");
      expect(errorElement.id).toBe(describedBy);
      expect(errorElement).toHaveTextContent("Format email tidak valid");
    });
  });

  describe("StatusBadge", () => {
    it("selalu merender teks deskriptif dan ikon, bukan hanya mengandalkan warna", () => {
      const { container } = render(<StatusBadge status="clean" />);
      const badge = screen.getByText("Bebas indikasi");
      expect(badge).toBeInTheDocument();

      // Memastikan ada elemen SVG ikon di dalam badge
      const svg = container.querySelector("svg");
      expect(svg).toBeInTheDocument();
    });

    it("mendukung penimpaan teks custom lewat children", () => {
      render(<StatusBadge status="indicated">Ditemukan 3 Temuan</StatusBadge>);
      expect(screen.getByText("Ditemukan 3 Temuan")).toBeInTheDocument();
    });

    it("menggunakan pemetaan nada tunggal yang akurat dan tidak pernah menganggap status tidak dikenal sebagai hijau (clean)", () => {
      const { container, rerender } = render(<StatusBadge status="indicated" />);
      expect(container.querySelector(".ui-badge")).toHaveClass("ui-badge--danger");
      expect(container.querySelector(".ui-badge")).not.toHaveClass("ui-badge--success");

      rerender(<StatusBadge status="clean" />);
      expect(container.querySelector(".ui-badge")).toHaveClass("ui-badge--success");

      rerender(<StatusBadge status="failed" />);
      expect(container.querySelector(".ui-badge")).toHaveClass("ui-badge--warning");

      rerender(<StatusBadge status="running" />);
      expect(container.querySelector(".ui-badge")).toHaveClass("ui-badge--info");

      rerender(<StatusBadge status="pending" />);
      expect(container.querySelector(".ui-badge")).toHaveClass("ui-badge--neutral");

      rerender(<StatusBadge status="bad" />);
      expect(container.querySelector(".ui-badge")).toHaveClass("ui-badge--neutral");
      expect(container.querySelector(".ui-badge")).not.toHaveClass("ui-badge--success");
    });
  });

  describe("Table & TableRow", () => {
    it("menekan tombol Enter pada TableRow yang memiliki onRowClick memicu handler", () => {
      const handleRowClick = vi.fn();
      render(
        <Table caption="Tabel Uji">
          <tbody>
            <TableRow onRowClick={handleRowClick} data-testid="test-row">
              <TableCell>Konten Sel</TableCell>
            </TableRow>
          </tbody>
        </Table>,
      );

      const row = screen.getByTestId("test-row");
      expect(row).toHaveAttribute("tabindex", "0");
      expect(row).toHaveAttribute("role", "button");

      fireEvent.keyDown(row, { key: "Enter" });
      expect(handleRowClick).toHaveBeenCalledTimes(1);

      fireEvent.keyDown(row, { key: " " });
      expect(handleRowClick).toHaveBeenCalledTimes(2);
    });
  });

  describe("Modal & ConfirmDialog", () => {
    function ModalTester() {
      const [isOpen, setIsOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setIsOpen(true)}>
            Buka Modal
          </button>
          <Modal open={isOpen} onClose={() => setIsOpen(false)} title="Judul Modal Uji">
            <p>Konten Modal Uji</p>
            <button type="button" onClick={() => setIsOpen(false)}>
              Tutup Dalam
            </button>
          </Modal>
        </div>
      );
    }

    it("modal: terbuka memindahkan fokus ke dalam, Esc menutup, dan fokus kembali ke pemicu", async () => {
      render(<ModalTester />);
      const triggerBtn = screen.getByRole("button", { name: "Buka Modal" });

      triggerBtn.focus();
      expect(document.activeElement).toBe(triggerBtn);

      fireEvent.click(triggerBtn);

      // Modal muncul
      const dialog = screen.getByRole("dialog");
      expect(dialog).toBeInTheDocument();

      // Tunggu fokus masuk ke dialog atau elemen di dalamnya
      await waitFor(() => {
        expect(dialog.contains(document.activeElement)).toBe(true);
      });

      // Tekan tombol Escape untuk menutup
      fireEvent.keyDown(document, { key: "Escape" });

      // Modal harus tertutup
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      // Fokus kembali ke elemen pemicu
      await waitFor(() => {
        expect(document.activeElement).toBe(triggerBtn);
      });
    });

    it("ConfirmDialog: memanggil onConfirm dan onCancel yang tepat", () => {
      const handleConfirm = vi.fn();
      const handleCancel = vi.fn();

      const { rerender } = render(
        <ConfirmDialog
          open={true}
          title="Hapus Situs?"
          description="Apakah Anda yakin?"
          confirmLabel="Ya, Hapus"
          cancelLabel="Batal"
          tone="danger"
          onConfirm={handleConfirm}
          onCancel={handleCancel}
        />,
      );

      const cancelBtn = screen.getByRole("button", { name: "Batal" });
      fireEvent.click(cancelBtn);
      expect(handleCancel).toHaveBeenCalledTimes(1);

      const confirmBtn = screen.getByRole("button", { name: "Ya, Hapus" });
      fireEvent.click(confirmBtn);
      expect(handleConfirm).toHaveBeenCalledTimes(1);
    });
  });

  describe("SegmentedControl", () => {
    function SegmentedTester() {
      const [val, setVal] = useState("a");
      return (
        <SegmentedControl
          value={val}
          onChange={setVal}
          items={[
            { value: "a", label: "Opsi A" },
            { value: "b", label: "Opsi B" },
            { value: "c", label: "Opsi C" },
          ]}
        />
      );
    }

    it("panah kanan dan kiri memindahkan pilihan dan memanggil onChange", () => {
      render(<SegmentedTester />);
      const btnA = screen.getByRole("radio", { name: "Opsi A" });
      expect(btnA).toHaveAttribute("aria-checked", "true");

      const container = btnA.closest(".ui-segmented-control");

      // Tekan panah kanan -> pindah ke Opsi B
      fireEvent.keyDown(container, { key: "ArrowRight" });
      const btnB = screen.getByRole("radio", { name: "Opsi B" });
      expect(btnB).toHaveAttribute("aria-checked", "true");

      // Tekan panah kanan lagi -> pindah ke Opsi C
      fireEvent.keyDown(container, { key: "ArrowRight" });
      const btnC = screen.getByRole("radio", { name: "Opsi C" });
      expect(btnC).toHaveAttribute("aria-checked", "true");

      // Tekan panah kiri -> kembali ke Opsi B
      fireEvent.keyDown(container, { key: "ArrowLeft" });
      expect(screen.getByRole("radio", { name: "Opsi B" })).toHaveAttribute("aria-checked", "true");
    });
  });

  describe("BrandMark", () => {
    it("merender teks identitas resmi Pemkab dan Kominfosandi", () => {
      render(<BrandMark variant="full" />);
      expect(screen.getByText("Pemerintah Kabupaten Sumbawa")).toBeInTheDocument();
      expect(
        screen.getByText("Dinas Komunikasi, Informatika, Statistik dan Persandian"),
      ).toBeInTheDocument();
    });

    it("merender varian compact dengan teks Content Detection dan Diskominfotiksandi · Kab. Sumbawa", () => {
      render(<BrandMark variant="compact" />);
      expect(screen.getByText("Content Detection")).toBeInTheDocument();
      expect(screen.getByText("Diskominfotiksandi")).toBeInTheDocument();
      expect(screen.getByText("Kab. Sumbawa")).toBeInTheDocument();
    });

    it("merender lambang resmi Pemerintah Kabupaten Sumbawa saat aset tersedia", () => {
      render(<BrandMark variant="full" />);
      expect(screen.getByAltText("Lambang Pemerintah Kabupaten Sumbawa")).toBeInTheDocument();
    });

    it("merender monogram fallback 'CD' bila file logo resmi tidak ada", () => {
      render(<BrandMark variant="full" logoSrc={null} />);
      expect(screen.getByText("CD")).toBeInTheDocument();
    });
  });

  describe("Menu & MenuItem (Menu Tindakan)", () => {
    it("pembukaan menu dengan klik atau tombol keyboard Enter", async () => {
      render(
        <Menu label="Tindakan">
          <MenuItem label="Kirim email" />
          <MenuItem label="Ekspor PDF" />
        </Menu>
      );

      const triggerBtn = screen.getByRole("button", { name: "Tindakan" });
      expect(triggerBtn).toHaveAttribute("aria-haspopup", "menu");
      expect(triggerBtn).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();

      // Buka dengan Enter
      fireEvent.keyDown(triggerBtn, { key: "Enter" });
      expect(triggerBtn).toHaveAttribute("aria-expanded", "true");

      const menu = await screen.findByRole("menu");
      expect(menu).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Kirim email" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Ekspor PDF" })).toBeInTheDocument();
    });

    it("navigasi panah berpindah item dan Esc menutup menu serta mengembalikan fokus", async () => {
      render(
        <Menu label="Opsi">
          <MenuItem label="Item 1" />
          <MenuItem label="Item 2" />
          <MenuItem label="Item 3" />
        </Menu>
      );

      const triggerBtn = screen.getByRole("button", { name: "Opsi" });
      fireEvent.keyDown(triggerBtn, { key: "ArrowDown" });

      const menu = await screen.findByRole("menu");
      const items = screen.getAllByRole("menuitem");

      // Item pertama harus aktif/fokus setelah timeout
      await waitFor(() => {
        expect(document.activeElement).toBe(items[0]);
      });

      // Panah bawah ke item 2
      fireEvent.keyDown(menu, { key: "ArrowDown" });
      expect(document.activeElement).toBe(items[1]);

      // Panah bawah ke item 3
      fireEvent.keyDown(menu, { key: "ArrowDown" });
      expect(document.activeElement).toBe(items[2]);

      // Panah bawah wrap-around kembali ke item 1
      fireEvent.keyDown(menu, { key: "ArrowDown" });
      expect(document.activeElement).toBe(items[0]);

      // Tekan Esc untuk menutup
      fireEvent.keyDown(menu, { key: "Escape" });
      await waitFor(() => {
        expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      });
      expect(document.activeElement).toBe(triggerBtn);
    });

    it("memilih item memanggil handler onSelect dan menutup menu", async () => {
      const handleSelect = vi.fn();
      render(
        <Menu label="Aksi">
          <MenuItem label="Unduh berkas" onSelect={handleSelect} />
        </Menu>
      );

      fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
      const item = await screen.findByRole("menuitem", { name: "Unduh berkas" });

      fireEvent.click(item);
      expect(handleSelect).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("item danger memiliki kelas khusus dan item disabled tidak dapat dipilih", async () => {
      const handleDanger = vi.fn();
      const handleDisabled = vi.fn();
      render(
        <Menu label="Aksi Khusus">
          <MenuItem label="Hapus data" danger onSelect={handleDanger} />
          <MenuItem label="Fitur nonaktif" disabled onSelect={handleDisabled} />
        </Menu>
      );

      fireEvent.click(screen.getByRole("button", { name: "Aksi Khusus" }));

      const dangerItem = await screen.findByRole("menuitem", { name: "Hapus data" });
      expect(dangerItem).toHaveClass("ui-menu__item--danger");

      const disabledItem = screen.getByRole("menuitem", { name: "Fitur nonaktif" });
      expect(disabledItem).toHaveClass("ui-menu__item--disabled");
      expect(disabledItem).toBeDisabled();

      fireEvent.click(disabledItem);
      expect(handleDisabled).not.toHaveBeenCalled();
      expect(screen.getByRole("menu")).toBeInTheDocument(); // Menu tetap terbuka karena klik diabaikan
    });
  });

  describe("PageHeader", () => {
    it("menempatkan kontainer judul di atas dan slot aksi setelahnya dalam struktur flex responsif", () => {
      const { container } = render(
        <PageHeader
          title="Riwayat pemindaian"
          description="Seluruh pemindaian manual dan terjadwal."
          action={
            <div className="hs-header-actions">
              <Button variant="secondary">Ekspor CSV</Button>
              <Button variant="secondary">Perbarui</Button>
            </div>
          }
        />
      );

      const header = container.querySelector("header.ui-page-header");
      const main = header.querySelector(".ui-page-header__main");
      const titleWrap = main.children[0];
      const actionWrap = main.children[1];

      expect(titleWrap).toHaveClass("ui-page-header__title-wrap");
      expect(actionWrap).toHaveClass("ui-page-header__action");
      expect(titleWrap.querySelector(".ui-page-header__title")).toHaveTextContent("Riwayat pemindaian");
      expect(actionWrap.querySelectorAll("button")).toHaveLength(2);
    });
  });
});
