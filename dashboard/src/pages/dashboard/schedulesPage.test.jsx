import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import SchedulesPage, { formatScheduleFrequency } from "./SchedulesPage.jsx";

afterEach(() => {
  cleanup();
});

const sites = [
  { id: "st-1", name: "Portal Daerah", url: "https://sumbawakab.go.id/", status: "active" },
  { id: "st-2", name: "Diskominfo", url: "https://kominfosandi.sumbawakab.go.id/", status: "active" },
];

const schedules = [
  {
    id: "sch-1",
    name: "Rutin Harian",
    targetType: "all_active",
    frequency: "daily",
    timeOfDay: "02:00",
    status: "active",
    lastRunAt: "2026-11-09T02:00:00.000Z",
    nextRunAt: "2026-11-10T02:00:00.000Z",
  },
  {
    id: "sch-2",
    name: "Kustom Interval",
    targetType: "custom",
    siteIds: ["st-1"],
    cron: "0 */6 * * *",
    status: "inactive",
  },
];

describe("SchedulesPage (Jadwal Pemeriksaan)", () => {
  it("memformat frekuensi manusiawi dan ekspresi cron mentah di Mono bila tidak sederhana", () => {
    expect(formatScheduleFrequency({ frequency: "daily", timeOfDay: "02:00" })).toEqual({
      text: "Setiap hari 02.00 WITA",
      isCustomRaw: false,
    });
    expect(formatScheduleFrequency({ frequency: "weekly", dayOfWeek: 1, timeOfDay: "04:00" }).text).toContain("Setiap Senin");
    expect(formatScheduleFrequency({ frequency: "monthly", dayOfMonth: 1, timeOfDay: "02:00" }).text).toContain("Setiap tanggal 1");
    expect(formatScheduleFrequency({ cron: "0 */6 * * *", frequency: "custom" })).toEqual({
      text: "0 */6 * * *",
      isCustomRaw: true,
    });
    expect(formatScheduleFrequency({ cron: "0 */6 * * *", frequency: "daily" })).toEqual({
      text: "0 */6 * * *",
      isCustomRaw: true,
    });
  });

  it("mendukung modal preset Kustom dengan validasi cron, pemilihan situs, dan hapus ConfirmDialog", async () => {
    const onCreateSchedule = vi.fn().mockResolvedValue({});
    const onDeleteSchedule = vi.fn().mockResolvedValue({});
    const onRunNow = vi.fn().mockResolvedValue({ summary: "Selesai uji" });

    render(
      <SchedulesPage
        schedules={schedules}
        sites={sites}
        onCreateSchedule={onCreateSchedule}
        onDeleteSchedule={onDeleteSchedule}
        onRunNow={onRunNow}
      />,
    );

    expect(screen.getByText("Setiap hari 02.00 WITA")).toBeInTheDocument();
    expect(screen.getByText("0 */6 * * *")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /tambah jadwal/i }));
    fireEvent.change(screen.getByLabelText(/Nama jadwal/i), {
      target: { value: "Jadwal Uji Kustom" },
    });

    // Preset Kustom + validasi cron salah -> lalu benar
    fireEvent.click(screen.getByRole("radio", { name: "Kustom" }));
    fireEvent.change(screen.getByLabelText(/Ekspresi cron/i), {
      target: { value: "invalid cron" },
    });
    fireEvent.click(screen.getByRole("button", { name: /simpan jadwal/i }));
    expect(await screen.findByText(/tepat 5 ruas/i)).toBeInTheDocument();

    // Uji target pilih situs tertentu + pencarian + Pilih semua + Kosongkan
    fireEvent.change(screen.getByLabelText(/Cakupan target/i), {
      target: { value: "custom" },
    });
    expect(screen.getByText("0 dipilih")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pilih semua" }));
    expect(screen.getByText("2 dipilih")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Kosongkan" }));
    expect(screen.getByText("0 dipilih")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Ekspresi cron/i), {
      target: { value: "*/15 * * * *" },
    });
    fireEvent.change(screen.getByLabelText(/Cakupan target/i), {
      target: { value: "all_active" },
    });
    fireEvent.click(screen.getByRole("button", { name: /simpan jadwal/i }));
    await waitFor(() =>
      expect(onCreateSchedule).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Jadwal Uji Kustom", cron: "*/15 * * * *" }),
      ),
    );

    // Hapus jadwal kedua via ConfirmDialog
    fireEvent.click(screen.getByRole("button", { name: "Menu tindakan untuk Kustom Interval" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hapus" }));
    expect(screen.getByRole("heading", { name: "Hapus jadwal pemeriksaan?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    await waitFor(() => expect(onDeleteSchedule).toHaveBeenCalledWith("sch-2"));
  });
});
