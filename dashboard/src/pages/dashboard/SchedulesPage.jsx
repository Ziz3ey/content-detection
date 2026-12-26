import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Calendar, Play, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { validateOfficerEmail } from "../../api.js";
import { formatTime } from "../../formatters.js";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  Field,
  Input,
  Menu,
  MenuDivider,
  MenuItem,
  Modal,
  PageHeader,
  Pagination,
  SegmentedControl,
  Select,
  StatusBadge,
  TableEmpty,
  TableSkeleton,
  Tabs,
} from "../../components/index.js";
import {
  SITE_CATEGORY_IDS,
  SITE_CATEGORY_META,
  classifySiteCategory,
  countSitesByCategory,
  formatSiteDisplayAddress,
} from "./siteCategories.js";

const DAYS_OF_WEEK = [
  { value: 1, label: "Senin" },
  { value: 2, label: "Selasa" },
  { value: 3, label: "Rabu" },
  { value: 4, label: "Kamis" },
  { value: 5, label: "Jumat" },
  { value: 6, label: "Sabtu" },
  { value: 0, label: "Minggu" },
];

export function validateCronExpression(expr) {
  const cleaned = String(expr || "").trim();
  const parts = cleaned.split(/\s+/);
  if (parts.length !== 5) {
    return "Ekspresi cron harus terdiri dari tepat 5 ruas (menit jam tanggal bulan hari).";
  }
  const fieldPattern = /^[0-9*/,-]+$/;
  if (!parts.every((p) => fieldPattern.test(p))) {
    return "Ekspresi cron mengandung karakter tidak valid.";
  }
  return "";
}

export function formatScheduleFrequency(schedule) {
  if (!schedule) return { text: "—", isCustomRaw: false };

  if (schedule.cron) {
    const parts = String(schedule.cron).trim().split(/\s+/);
    if (parts.length === 5) {
      const [min, hour, dom, mon, dow] = parts;
      const isSimpleNum = (s) => /^\d+$/.test(s);
      if (isSimpleNum(min) && isSimpleNum(hour) && dom === "*" && mon === "*" && dow === "*") {
        const hh = String(Number(hour)).padStart(2, "0");
        const mm = String(Number(min)).padStart(2, "0");
        return { text: `Setiap hari ${hh}.${mm} WITA`, isCustomRaw: false };
      }
      if (isSimpleNum(min) && isSimpleNum(hour) && dom === "*" && mon === "*" && isSimpleNum(dow)) {
        const dayObj = DAYS_OF_WEEK.find((d) => d.value === Number(dow));
        const hh = String(Number(hour)).padStart(2, "0");
        const mm = String(Number(min)).padStart(2, "0");
        return { text: `Setiap ${dayObj ? dayObj.label : "Senin"} ${hh}.${mm}`, isCustomRaw: false };
      }
      if (isSimpleNum(min) && isSimpleNum(hour) && isSimpleNum(dom) && mon === "*" && dow === "*") {
        return { text: `Setiap tanggal ${Number(dom)}`, isCustomRaw: false };
      }
    }
    return { text: String(schedule.cron), isCustomRaw: true };
  }

  const timeDot = (schedule.timeOfDay || "02:00").replace(":", ".");
  if (schedule.frequency === "daily") {
    return { text: `Setiap hari ${timeDot} WITA`, isCustomRaw: false };
  }
  if (schedule.frequency === "weekly") {
    const dayObj = DAYS_OF_WEEK.find((d) => d.value === schedule.dayOfWeek);
    return { text: `Setiap ${dayObj ? dayObj.label : "Senin"} ${timeDot}`, isCustomRaw: false };
  }
  if (schedule.frequency === "monthly") {
    return { text: `Setiap tanggal ${schedule.dayOfMonth || 1} (${timeDot})`, isCustomRaw: false };
  }
  return { text: schedule.cron || String(schedule.frequency || "Harian"), isCustomRaw: Boolean(schedule.cron) };
}

function getWidthMode(width) {
  if (!width || Number.isNaN(width)) return "desktop";
  if (width < 600) return "mobile";
  if (width < 900) return "tablet";
  return "desktop";
}

function useContainerMode(containerRef, overrideWidth) {
  const [measuredMode, setMeasuredMode] = useState(() =>
    overrideWidth !== undefined ? getWidthMode(overrideWidth) : "desktop",
  );

  useLayoutEffect(() => {
    if (overrideWidth !== undefined) {
      setMeasuredMode(getWidthMode(overrideWidth));
      return;
    }
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      let w = el.getBoundingClientRect?.().width || el.clientWidth || 0;
      if (!w) {
        let curr = el;
        while (curr && !w) {
          const parsed = parseFloat(curr.style?.width);
          if (!Number.isNaN(parsed) && parsed > 0) {
            w = parsed;
            break;
          }
          curr = curr.parentElement;
        }
      }
      if (w > 0) setMeasuredMode(getWidthMode(w));
    };

    measure();
    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect?.width > 0) setMeasuredMode(getWidthMode(entry.contentRect.width));
        }
      });
      observer.observe(el);
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [containerRef, overrideWidth]);

  return measuredMode;
}

const TARGET_OPTION_TO_CATEGORY = {
  all_sumbawakab: SITE_CATEGORY_IDS.SUMBAWAKAB,
  all_external: SITE_CATEGORY_IDS.EXTERNAL,
  all_local: SITE_CATEGORY_IDS.LOCAL,
};

function resolveInitialTargetOption(editingSchedule, activeCategoryCounts) {
  if (editingSchedule) {
    if (editingSchedule.targetType === "custom") return "custom";
    if (editingSchedule.targetCategory === SITE_CATEGORY_IDS.SUMBAWAKAB) return "all_sumbawakab";
    if (editingSchedule.targetCategory === SITE_CATEGORY_IDS.EXTERNAL) return "all_external";
    if (editingSchedule.targetCategory === SITE_CATEGORY_IDS.LOCAL) return "all_local";
    return "all_active";
  }
  return activeCategoryCounts[SITE_CATEGORY_IDS.SUMBAWAKAB] > 0
    ? "all_sumbawakab"
    : "all_active";
}

export function formatScheduleTarget(schedule, sites = []) {
  if (!schedule) {
    return { text: "—", badgeLabel: "", badgeTone: "neutral" };
  }

  if (schedule.targetType === "all_active") {
    if (schedule.targetCategory && SITE_CATEGORY_META[schedule.targetCategory]) {
      const meta = SITE_CATEGORY_META[schedule.targetCategory];
      const activeInCat = sites.filter(
        (s) => s && s.status === "active" && classifySiteCategory(s) === schedule.targetCategory,
      ).length;
      return {
        text:
          sites.length > 0
            ? `Situs ${meta.label} aktif (${activeInCat} situs)`
            : `Situs ${meta.label} aktif`,
        badgeLabel: meta.shortLabel,
        badgeTone: meta.badgeTone,
      };
    }
    return { text: "Semua situs aktif", badgeLabel: "", badgeTone: "neutral" };
  }

  const ids = Array.isArray(schedule.siteIds) ? schedule.siteIds : [];
  const matchedSites = ids
    .map((id) => sites.find((s) => s && s.id === id))
    .filter(Boolean);
  const categories = Array.from(new Set(matchedSites.map((s) => classifySiteCategory(s))));

  if (categories.length === 1 && SITE_CATEGORY_META[categories[0]]) {
    const meta = SITE_CATEGORY_META[categories[0]];
    return {
      text: `${ids.length} situs terpilih`,
      badgeLabel: meta.shortLabel,
      badgeTone: meta.badgeTone,
    };
  }

  return {
    text: `${ids.length} situs terpilih`,
    badgeLabel: "",
    badgeTone: "neutral",
  };
}

function ScheduleFormModal({
  open,
  editingSchedule,
  sites = [],
  onClose,
  onSave,
  busy,
  error,
}) {
  const activeSites = useMemo(
    () => sites.filter((s) => s && s.status === "active"),
    [sites],
  );
  const activeCategoryCounts = useMemo(
    () => countSitesByCategory(activeSites),
    [activeSites],
  );

  const initialPreset = editingSchedule?.cron
    ? "custom"
    : editingSchedule?.frequency || "daily";

  const [name, setName] = useState(editingSchedule?.name || "");
  const [targetOption, setTargetOption] = useState(() =>
    resolveInitialTargetOption(editingSchedule, activeCategoryCounts),
  );
  const [selectedSiteIds, setSelectedSiteIds] = useState(
    Array.isArray(editingSchedule?.siteIds) ? editingSchedule.siteIds : [],
  );
  const [pickerCategory, setPickerCategory] = useState(() =>
    activeCategoryCounts[SITE_CATEGORY_IDS.SUMBAWAKAB] > 0
      ? SITE_CATEGORY_IDS.SUMBAWAKAB
      : SITE_CATEGORY_IDS.ALL,
  );
  const [siteSearch, setSiteSearch] = useState("");
  const [preset, setPreset] = useState(initialPreset);
  const [timeOfDay, setTimeOfDay] = useState(editingSchedule?.timeOfDay || "02:00");
  const [dayOfWeek, setDayOfWeek] = useState(
    editingSchedule?.dayOfWeek !== null && editingSchedule?.dayOfWeek !== undefined
      ? String(editingSchedule.dayOfWeek)
      : "1",
  );
  const [dayOfMonth, setDayOfMonth] = useState(
    editingSchedule?.dayOfMonth !== null && editingSchedule?.dayOfMonth !== undefined
      ? String(editingSchedule.dayOfMonth)
      : "1",
  );
  const [cronExpr, setCronExpr] = useState(editingSchedule?.cron || "0 2 * * *");
  const [recipientEmail, setRecipientEmail] = useState(editingSchedule?.recipientEmail || "");
  const [status, setStatus] = useState(editingSchedule?.status || "active");
  const [nameError, setNameError] = useState("");
  const [cronError, setCronError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [targetError, setTargetError] = useState("");

  const pickerTabItems = useMemo(
    () => [
      {
        id: SITE_CATEGORY_IDS.SUMBAWAKAB,
        label: SITE_CATEGORY_META[SITE_CATEGORY_IDS.SUMBAWAKAB].shortLabel,
        count: activeCategoryCounts[SITE_CATEGORY_IDS.SUMBAWAKAB],
      },
      {
        id: SITE_CATEGORY_IDS.EXTERNAL,
        label: SITE_CATEGORY_META[SITE_CATEGORY_IDS.EXTERNAL].shortLabel,
        count: activeCategoryCounts[SITE_CATEGORY_IDS.EXTERNAL],
      },
      {
        id: SITE_CATEGORY_IDS.LOCAL,
        label: SITE_CATEGORY_META[SITE_CATEGORY_IDS.LOCAL].shortLabel,
        count: activeCategoryCounts[SITE_CATEGORY_IDS.LOCAL],
      },
      {
        id: SITE_CATEGORY_IDS.ALL,
        label: SITE_CATEGORY_META[SITE_CATEGORY_IDS.ALL].shortLabel,
        count: activeCategoryCounts[SITE_CATEGORY_IDS.ALL],
      },
    ],
    [activeCategoryCounts],
  );

  const pickerCategorySites = useMemo(() => {
    if (pickerCategory === SITE_CATEGORY_IDS.ALL) return activeSites;
    return activeSites.filter((s) => classifySiteCategory(s) === pickerCategory);
  }, [activeSites, pickerCategory]);

  const visibleSites = useMemo(() => {
    const q = siteSearch.trim().toLowerCase();
    if (!q) return pickerCategorySites;
    return pickerCategorySites.filter(
      (s) =>
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.url && s.url.toLowerCase().includes(q)) ||
        (s.allowedHost && s.allowedHost.toLowerCase().includes(q)),
    );
  }, [pickerCategorySites, siteSearch]);

  const selectedTargetCategory = TARGET_OPTION_TO_CATEGORY[targetOption] || null;
  const resolvedTargetType = targetOption === "custom" ? "custom" : "all_active";

  const handleSelectVisibleSites = () => {
    setSelectedSiteIds((prev) => {
      const merged = new Set(prev);
      for (const site of visibleSites) {
        merged.add(site.id);
      }
      return Array.from(merged);
    });
    if (targetError) setTargetError("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setNameError("");
    setCronError("");
    setEmailError("");
    setTargetError("");

    if (!name.trim()) {
      setNameError("Nama jadwal wajib diisi.");
      return;
    }

    if (resolvedTargetType === "custom" && selectedSiteIds.length === 0) {
      setTargetError("Pilih minimal satu situs untuk target situs tertentu.");
      return;
    }

    if (recipientEmail.trim()) {
      try {
        validateOfficerEmail(recipientEmail.trim());
      } catch (err) {
        setEmailError(err.message);
        return;
      }
    }

    let resolvedFrequency = preset;
    let resolvedTime = timeOfDay;
    let resolvedDow = preset === "weekly" ? Number(dayOfWeek) : null;
    let resolvedDom = preset === "monthly" ? Number(dayOfMonth) : null;
    let cronVal;

    if (preset === "custom") {
      const cErr = validateCronExpression(cronExpr);
      if (cErr) {
        setCronError(cErr);
        return;
      }
      cronVal = cronExpr.trim();
      resolvedFrequency = "daily";
      const parts = cronVal.split(/\s+/);
      if (/^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
        const hh = String(Math.min(23, Math.max(0, Number(parts[1])))).padStart(2, "0");
        const mm = String(Math.min(59, Math.max(0, Number(parts[0])))).padStart(2, "0");
        resolvedTime = `${hh}:${mm}`;
      }
    }

    await onSave({
      name: name.trim(),
      targetType: resolvedTargetType,
      targetCategory: resolvedTargetType === "all_active" ? selectedTargetCategory : null,
      siteIds: resolvedTargetType === "custom" ? selectedSiteIds : [],
      frequency: resolvedFrequency,
      timeOfDay: resolvedTime,
      dayOfWeek: resolvedDow,
      dayOfMonth: resolvedDom,
      cron: cronVal || null,
      ...(recipientEmail.trim()
        ? { recipientEmail: recipientEmail.trim().toLowerCase() }
        : editingSchedule
          ? { recipientEmail: null }
          : {}),
      timezone: "Asia/Makassar",
      status,
    });
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={editingSchedule ? "Ubah jadwal pemeriksaan" : "Tambah jadwal baru"}
      size="md"
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Batal
          </Button>
          <Button
            type="submit"
            form="schedule-modal-form"
            variant="primary"
            loading={busy}
          >
            Simpan jadwal
          </Button>
        </>
      }
    >
      <form id="schedule-modal-form" className="sc-modal-form" onSubmit={handleSubmit} noValidate>
        {error && <Alert tone="danger">{error}</Alert>}

        <Field id="schedule-name-input" label="Nama jadwal" required error={nameError}>
          <Input
            id="schedule-name-input"
            placeholder="Contoh: Pemantauan Harian OPD"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError("");
            }}
            disabled={busy}
          />
        </Field>

        <div>
          <span className="ui-field__label">Preset frekuensi</span>
          <div style={{ marginTop: "var(--space-2)" }}>
            <SegmentedControl
              size="sm"
              aria-label="Preset frekuensi"
              value={preset}
              onChange={(val) => {
                setPreset(val);
                setCronError("");
              }}
              items={[
                { value: "daily", label: "Harian" },
                { value: "weekly", label: "Mingguan" },
                { value: "monthly", label: "Bulanan" },
                { value: "custom", label: "Kustom" },
              ]}
            />
          </div>
        </div>

        {preset === "custom" ? (
          <Field
            id="schedule-cron-input"
            label="Ekspresi cron"
            required
            hint="Format 5 ruas: menit jam tanggal bulan hari (contoh: 0 2 * * * atau */30 * * * *)."
            error={cronError}
          >
            <Input
              id="schedule-cron-input"
              placeholder="0 2 * * *"
              value={cronExpr}
              onChange={(e) => {
                setCronExpr(e.target.value);
                if (cronError) setCronError("");
              }}
              disabled={busy}
              style={{ fontFamily: "var(--font-mono)" }}
            />
          </Field>
        ) : (
          <div className="sc-modal-grid-2">
            {preset === "weekly" && (
              <Field id="schedule-day-select" label="Hari pemeriksaan">
                <Select
                  id="schedule-day-select"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value)}
                  disabled={busy}
                  options={DAYS_OF_WEEK.map((d) => ({ value: String(d.value), label: d.label }))}
                />
              </Field>
            )}

            {preset === "monthly" && (
              <Field id="schedule-date-select" label="Tanggal setiap bulan">
                <Select
                  id="schedule-date-select"
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(e.target.value)}
                  disabled={busy}
                  options={Array.from({ length: 31 }, (_, i) => ({
                    value: String(i + 1),
                    label: `Tanggal ${i + 1}`,
                  }))}
                />
              </Field>
            )}

            <Field id="schedule-time-input" label="Jam pemeriksaan (WITA)">
              <Input
                id="schedule-time-input"
                type="time"
                value={timeOfDay}
                onChange={(e) => setTimeOfDay(e.target.value)}
                disabled={busy}
              />
            </Field>
          </div>
        )}

        <div className="sc-modal-grid-2">
          <Field id="schedule-status-select" label="Status jadwal">
            <Select
              id="schedule-status-select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              disabled={busy}
              options={[
                { value: "active", label: "Aktif" },
                { value: "inactive", label: "Nonaktif" },
              ]}
            />
          </Field>

          <Field
            id="schedule-email-input"
            label="Email penerima"
            optional
            hint="Kosongkan untuk memakai email notifikasi sistem."
            error={emailError}
          >
            <Input
              id="schedule-email-input"
              type="email"
              placeholder="admin@sumbawakab.go.id"
              value={recipientEmail}
              onChange={(e) => {
                setRecipientEmail(e.target.value);
                if (emailError) setEmailError("");
              }}
              disabled={busy}
            />
          </Field>
        </div>

        <Field
          id="schedule-target-select"
          label="Cakupan target & parameter"
          hint="Parameter kedalaman dan batas halaman mengikuti konfigurasi tiap situs."
          error={targetError}
        >
          <Select
            id="schedule-target-select"
            value={targetOption}
            onChange={(e) => {
              setTargetOption(e.target.value);
              if (targetError) setTargetError("");
            }}
            disabled={busy}
            options={[
              {
                value: "all_sumbawakab",
                label: `Situs Pemkab Sumbawa aktif (${activeCategoryCounts[SITE_CATEGORY_IDS.SUMBAWAKAB]} situs)`,
              },
              {
                value: "all_external",
                label: `Situs di Luar aktif (${activeCategoryCounts[SITE_CATEGORY_IDS.EXTERNAL]} situs)`,
              },
              {
                value: "all_local",
                label: `Web Uji Lokal aktif (${activeCategoryCounts[SITE_CATEGORY_IDS.LOCAL]} situs)`,
              },
              { value: "all_active", label: `Semua situs aktif (${activeSites.length} situs)` },
              { value: "custom", label: "Pilih situs tertentu" },
            ]}
          />
        </Field>

        {selectedTargetCategory && SITE_CATEGORY_META[selectedTargetCategory] && (
          <div className="sc-target-preview">
            <Badge tone={SITE_CATEGORY_META[selectedTargetCategory].badgeTone}>
              {SITE_CATEGORY_META[selectedTargetCategory].label}
            </Badge>
            <span className="sc-target-preview__text">
              {SITE_CATEGORY_META[selectedTargetCategory].description}
            </span>
          </div>
        )}

        {resolvedTargetType === "custom" && (
          <div className="sc-site-picker">
            <Tabs
              aria-label="Filter kategori situs jadwal"
              items={pickerTabItems}
              activeId={pickerCategory}
              onChange={(nextCat) => setPickerCategory(nextCat)}
              className="sc-site-picker__tabs"
            />

            <div className="sc-site-picker__top">
              <span className="sc-site-picker__count">{selectedSiteIds.length} dipilih</span>
              <div className="sc-site-picker__actions">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={visibleSites.length === 0}
                  onClick={handleSelectVisibleSites}
                >
                  Pilih semua
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedSiteIds([])}
                >
                  Kosongkan
                </Button>
              </div>
            </div>

            <Input
              type="search"
              icon={Search}
              placeholder="Cari situs untuk jadwal..."
              aria-label="Cari situs dalam jadwal"
              value={siteSearch}
              onChange={(e) => setSiteSearch(e.target.value)}
            />

            {visibleSites.length === 0 ? (
              <p className="ui-field__hint">
                Tidak ada situs aktif yang cocok pada kategori ini.
              </p>
            ) : (
              <div className="sc-site-picker__list" role="group" aria-label="Pilihan situs jadwal">
                {visibleSites.map((site) => {
                  const checked = selectedSiteIds.includes(site.id);
                  const siteCategory = classifySiteCategory(site);
                  const siteCategoryMeta = SITE_CATEGORY_META[siteCategory];
                  return (
                    <div key={site.id} className="sc-site-picker__row">
                      <div className="sc-site-picker__row-main">
                        <Checkbox
                          label={site.name}
                          description={formatSiteDisplayAddress(site)}
                          checked={checked}
                          onChange={() =>
                            setSelectedSiteIds((prev) =>
                              checked ? prev.filter((id) => id !== site.id) : [...prev, site.id],
                            )
                          }
                        />
                        {pickerCategory === SITE_CATEGORY_IDS.ALL && (
                          <Badge
                            tone={siteCategoryMeta.badgeTone}
                            className="sc-site-picker__badge"
                          >
                            {siteCategoryMeta.shortLabel}
                          </Badge>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

export function SchedulesPage({
  schedules = [],
  sites = [],
  loading = false,
  error = "",
  onRefresh,
  onCreateSchedule,
  onUpdateSchedule,
  onDeleteSchedule,
  onRunNow,
  containerWidth,
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState("");
  const [actionInProgressId, setActionInProgressId] = useState("");
  const [runFeedback, setRunFeedback] = useState(null);
  const [scheduleToDelete, setScheduleToDelete] = useState(null);

  const mainCardRef = useRef(null);
  const containerMode = useContainerMode(mainCardRef, containerWidth);

  const totalPages = Math.max(1, Math.ceil(schedules.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedSchedules = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return schedules.slice(start, start + pageSize);
  }, [schedules, currentPage, pageSize]);

  const handleOpenAdd = () => {
    setEditingSchedule(null);
    setModalError("");
    setModalOpen(true);
  };

  const handleOpenEdit = (sched) => {
    setEditingSchedule(sched);
    setModalError("");
    setModalOpen(true);
  };

  const handleSave = async (payload) => {
    setModalBusy(true);
    setModalError("");
    try {
      if (editingSchedule) {
        await onUpdateSchedule(editingSchedule.id, payload);
      } else {
        await onCreateSchedule(payload);
      }
      setModalOpen(false);
      setEditingSchedule(null);
    } catch (err) {
      setModalError(err.message || "Gagal menyimpan jadwal.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleToggleStatus = async (schedule) => {
    const nextStatus = schedule.status === "active" ? "inactive" : "active";
    setActionInProgressId(schedule.id);
    setRunFeedback(null);
    try {
      await onUpdateSchedule(schedule.id, { status: nextStatus });
    } catch (err) {
      setRunFeedback({
        tone: "danger",
        message: err.message || "Gagal mengubah status jadwal.",
      });
    } finally {
      setActionInProgressId("");
    }
  };

  const handleConfirmDelete = async () => {
    if (!scheduleToDelete) return;
    setActionInProgressId(scheduleToDelete.id);
    setRunFeedback(null);
    try {
      await onDeleteSchedule(scheduleToDelete.id);
      setScheduleToDelete(null);
    } catch (err) {
      setRunFeedback({
        tone: "danger",
        message: err.message || "Gagal menghapus jadwal.",
      });
    } finally {
      setActionInProgressId("");
    }
  };

  const handleRunNow = async (schedule) => {
    setActionInProgressId(schedule.id);
    setRunFeedback({
      tone: "info",
      message: `Menjalankan pemeriksaan untuk "${schedule.name}"...`,
    });
    try {
      const res = await onRunNow(schedule.id);
      setRunFeedback({
        tone: "success",
        message: `Pemeriksaan selesai: ${res?.summary || "Jadwal berhasil dijalankan."}`,
      });
    } catch (err) {
      setRunFeedback({
        tone: "danger",
        message: `Gagal menjalankan jadwal: ${err.message}`,
      });
    } finally {
      setActionInProgressId("");
    }
  };

  return (
    <section className="sc-page" id="jadwal" aria-label="Jadwal pemeriksaan">
      <PageHeader
        title="Jadwal pemeriksaan"
        description="Atur frekuensi pemindaian otomatis berkala untuk situs web OPD Kabupaten Sumbawa (WITA)."
        action={
          <div className="sc-header-actions">
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              loading={loading}
              onClick={onRefresh}
            >
              Perbarui
            </Button>
            <Button variant="primary" size="sm" icon={Plus} onClick={handleOpenAdd}>
              Tambah jadwal
            </Button>
          </div>
        }
      />

      {runFeedback && (
        <Alert tone={runFeedback.tone} onClose={() => setRunFeedback(null)}>
          {runFeedback.message}
        </Alert>
      )}

      {error && (
        <Alert
          tone="danger"
          title="Gagal memuat jadwal"
          action={
            onRefresh && (
              <Button variant="secondary" size="sm" onClick={onRefresh}>
                Coba lagi
              </Button>
            )
          }
        >
          {error}
        </Alert>
      )}

      <div ref={mainCardRef} className="sc-main-card-wrap" data-container-mode={containerMode}>
        <div className="sc-main-card">
          <div className="sc-table-wrap">
            <table className="sc-table" aria-label="Tabel jadwal pemeriksaan otomatis">
              <thead>
                <tr>
                  <th className="sc-col-name">Jadwal</th>
                  <th className="sc-col-freq">Frekuensi</th>
                  <th className="sc-col-recipient">Penerima</th>
                  <th className="sc-col-exec">Eksekusi</th>
                  <th className="sc-col-status">Status</th>
                  <th className="sc-col-actions">Aksi</th>
                </tr>
              </thead>

              {loading && schedules.length === 0 ? (
                <TableSkeleton rows={4} cols={6} />
              ) : (
                <tbody>
                  {schedules.length === 0 ? (
                    <TableEmpty
                      icon={Calendar}
                      colSpan={6}
                      title="Belum ada jadwal pemeriksaan"
                      description="Buat jadwal rutin harian, mingguan, atau bulanan agar pemindaian berjalan otomatis."
                      action={
                        <Button variant="primary" size="sm" onClick={handleOpenAdd}>
                          Tambah jadwal
                        </Button>
                      }
                    />
                  ) : (
                    paginatedSchedules.map((schedule) => {
                      const targetInfo = formatScheduleTarget(schedule, sites);
                      const freq = formatScheduleFrequency(schedule);
                      const isActive = schedule.status === "active";
                      const isBusy = actionInProgressId === schedule.id;
                      const recipientText = schedule.recipientEmail || "Email default sistem";
                      const lastText = schedule.lastRunAt ? formatTime(schedule.lastRunAt) : "Belum pernah";
                      const nextText = isActive && schedule.nextRunAt ? formatTime(schedule.nextRunAt) : "—";

                      return (
                        <tr key={schedule.id} className="sc-table-row">
                          <td className="sc-col-name">
                            <div className="sc-name-cell">
                              <span className="sc-name-title" title={schedule.name}>
                                {schedule.name}
                              </span>
                              <div className="sc-name-sub-row">
                                <span className="sc-name-sub">{targetInfo.text}</span>
                                {targetInfo.badgeLabel && (
                                  <Badge tone={targetInfo.badgeTone}>{targetInfo.badgeLabel}</Badge>
                                )}
                              </div>
                              {containerMode !== "desktop" && (
                                <span className="sc-inline-meta">
                                  {freq.isCustomRaw ? <code>{freq.text}</code> : freq.text} &bull;{" "}
                                  {recipientText} &bull; Berikutnya: {nextText}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="sc-col-freq">
                            {freq.isCustomRaw ? (
                              <code className="sc-cron-code">{freq.text}</code>
                            ) : (
                              <span>{freq.text}</span>
                            )}
                          </td>

                          <td className="sc-col-recipient">
                            <span className="sc-recipient-text" title={recipientText}>
                              {recipientText}
                            </span>
                          </td>

                          <td className="sc-col-exec">
                            <div className="sc-exec-cell">
                              <span>Terakhir: {lastText}</span>
                              <span>Berikutnya: {nextText}</span>
                            </div>
                          </td>

                          <td className="sc-col-status">
                            <StatusBadge status={isActive ? "active" : "inactive"} />
                          </td>

                          <td className="sc-col-actions">
                            <div className="sc-actions-cell">
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={Play}
                                disabled={isBusy || Boolean(schedule.isRunning)}
                                onClick={() => handleRunNow(schedule)}
                              >
                                Jalankan sekarang
                              </Button>
                              <Menu label={`Menu tindakan untuk ${schedule.name}`}>
                                <MenuItem disabled={isBusy} onSelect={() => handleOpenEdit(schedule)}>
                                  Ubah
                                </MenuItem>
                                <MenuItem disabled={isBusy} onSelect={() => handleToggleStatus(schedule)}>
                                  {isActive ? "Nonaktifkan" : "Aktifkan"}
                                </MenuItem>
                                <MenuDivider />
                                <MenuItem
                                  danger
                                  icon={Trash2}
                                  disabled={isBusy}
                                  onSelect={() => setScheduleToDelete(schedule)}
                                >
                                  Hapus
                                </MenuItem>
                              </Menu>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              )}
            </table>
          </div>

          {schedules.length > 0 && (
            <Pagination
              page={currentPage}
              pageSize={pageSize}
              total={schedules.length}
              pageSizeOptions={[10, 25, 50]}
              onChange={({ page: nextPage, pageSize: nextSize }) => {
                setPage(nextPage);
                setPageSize(nextSize);
              }}
            />
          )}
        </div>
      </div>

      {modalOpen && (
        <ScheduleFormModal
          open={modalOpen}
          editingSchedule={editingSchedule}
          sites={sites}
          onClose={() => {
            if (!modalBusy) {
              setModalOpen(false);
              setEditingSchedule(null);
            }
          }}
          onSave={handleSave}
          busy={modalBusy}
          error={modalError}
        />
      )}

      <ConfirmDialog
        open={Boolean(scheduleToDelete)}
        title="Hapus jadwal pemeriksaan?"
        description={
          scheduleToDelete
            ? `Jadwal "${scheduleToDelete.name}" akan dihapus permanen.`
            : ""
        }
        confirmLabel="Hapus"
        cancelLabel="Batal"
        tone="danger"
        busy={Boolean(actionInProgressId)}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!actionInProgressId) setScheduleToDelete(null);
        }}
      />
    </section>
  );
}

export default SchedulesPage;
