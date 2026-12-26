import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, ShieldCheck } from "lucide-react";
import { fetchActivityLogs } from "../../api.js";
import { formatTime } from "../../formatters.js";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  PageHeader,
  Select,
  Table,
  TableCell,
  TableEmpty,
  TableRow,
  TableSkeleton,
} from "../../components/index.js";
import "./admin-pages.css";

const ACTION_META = {
  LOGIN_SUCCESS: { label: "Login Berhasil", tone: "success" },
  LOGIN_FAILED: { label: "Login Gagal", tone: "danger" },
  LOGOUT: { label: "Logout", tone: "neutral" },
  SCAN_STARTED: { label: "Mulai Pemindaian", tone: "info" },
  SCAN_COMPLETED: { label: "Pemindaian Selesai", tone: "info" },
  SCAN_DELETED: { label: "Hapus Riwayat Scan", tone: "warning" },
  USER_CREATED: { label: "Tambah Akun", tone: "success" },
  USER_UPDATED: { label: "Ubah Akun", tone: "info" },
  USER_PASSWORD_RESET: { label: "Reset Kata Sandi", tone: "warning" },
  USER_DELETED: { label: "Hapus Akun", tone: "danger" },
  EXCEPTION_CREATED: { label: "Tambah Pengecualian", tone: "info" },
  EXCEPTION_UPDATED: { label: "Ubah Pengecualian", tone: "info" },
  EXCEPTION_DELETED: { label: "Hapus Pengecualian", tone: "warning" },
};

export function ActivityLogsPage({ currentRole = "superadmin" }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [actorFilter, setActorFilter] = useState("");

  const isSuperadmin = currentRole === "superadmin";

  const loadLogs = async () => {
    if (!isSuperadmin) return;
    setLoading(true);
    setError("");
    try {
      const list = await fetchActivityLogs({
        limit: 200,
        action: actionFilter || undefined,
        actor: actorFilter || undefined,
      });
      setLogs(list);
    } catch (err) {
      setError(err.message || "Gagal memuat log aktivitas.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, [isSuperadmin, actionFilter, actorFilter]);

  if (!isSuperadmin) {
    return (
      <div className="adm-page">
        <PageHeader
          title="Log Aktivitas & Audit Trail"
          description="Halaman ini hanya dapat diakses oleh akun Superadmin."
        />
        <Alert tone="warning" title="Akses Dibatasi">
          Anda masuk sebagai <strong>Petugas</strong>. Log aktivitas dan rekam jejak audit sistem hanya dapat dilihat oleh <strong>Superadmin Diskominfotik</strong>.
        </Alert>
      </div>
    );
  }

  const mismatchCount = useMemo(
    () => logs.filter((l) => l.metadata?.emailMismatch === true).length,
    [logs],
  );

  const uniqueActors = useMemo(() => {
    const set = new Set();
    for (const l of logs) {
      if (l.actorUsername) set.add(l.actorUsername);
    }
    return Array.from(set).sort();
  }, [logs]);

  return (
    <div className="adm-page">
      <PageHeader
        title="Log Aktivitas & Audit Trail"
        description="Rekam jejak lengkap siapa yang masuk, melakukan crawling, mengubah pengecualian konten resmi, serta mengelola akun petugas."
        action={
          <Button variant="secondary" icon={RefreshCw} onClick={loadLogs} loading={loading}>
            Muat ulang
          </Button>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}

      {mismatchCount > 0 && (
        <Alert
          tone="warning"
          title={`Terdeteksi ${mismatchCount} aktivitas pemindaian dengan email berbeda dari akun yang login`}
        >
          Sistem secara otomatis mendeteksi apabila misalnya <strong>Petugas A</strong> sedang login, tetapi email penerima laporan yang dimasukkan adalah milik <strong>Petugas B</strong>. Seluruh detail IP address, browser (User-Agent), dan akun pemicu dicatat di bawah untuk keperluan audit.
        </Alert>
      )}

      <Card padding="none">
        <CardHeader
          title="Riwayat Audit Sistem"
          description={`${logs.length} entri log tercatat`}
          action={
            <div className="adm-filters">
              <Select
                aria-label="Filter jenis aktivitas"
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
              >
                <option value="">Semua Aktivitas</option>
                <option value="LOGIN_SUCCESS">Login Berhasil</option>
                <option value="LOGIN_FAILED">Login Gagal</option>
                <option value="LOGOUT">Logout</option>
                <option value="SCAN_STARTED">Mulai Pemindaian</option>
                <option value="SCAN_COMPLETED">Pemindaian Selesai</option>
                <option value="USER_PASSWORD_RESET">Reset Kata Sandi</option>
                <option value="EXCEPTION_CREATED">Tambah Pengecualian</option>
              </Select>
              {isSuperadmin && (
                <Select
                  aria-label="Filter pengguna"
                  value={actorFilter}
                  onChange={(e) => setActorFilter(e.target.value)}
                >
                  <option value="">Semua Pengguna</option>
                  {uniqueActors.map((actor) => (
                    <option key={actor} value={actor}>
                      @{actor}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          }
        />

        <Table caption="Log aktivitas dan audit trail sistem">
          <thead>
            <tr>
              <th>Waktu</th>
              <th>Akun Pelaku</th>
              <th>Aktivitas</th>
              <th>Rincian &amp; Verifikasi Email</th>
              <th>IP / Perangkat</th>
            </tr>
          </thead>
          {loading ? (
            <TableSkeleton rows={5} cols={5} />
          ) : (
            <tbody>
              {logs.length === 0 ? (
                <TableEmpty
                  colSpan={5}
                  title="Belum ada log aktivitas"
                  description="Setiap login, pemindaian, dan perubahan data akan otomatis tercatat di sini."
                />
              ) : (
                logs.map((log) => {
                  const meta = ACTION_META[log.action] || { label: log.action, tone: "neutral" };
                  const isMismatch = log.metadata?.emailMismatch === true;
                  return (
                    <TableRow key={log.id}>
                      <TableCell>
                        <span className="adm-cell-sub">{formatTime(log.createdAt)}</span>
                      </TableCell>
                      <TableCell>
                        <div className="adm-cell-main">
                          <span className="adm-cell-title">
                            {log.actorUsername ? `@${log.actorUsername}` : "Anonim"}
                          </span>
                          {log.actorRole && (
                            <Badge tone={log.actorRole === "superadmin" ? "danger" : "info"}>
                              {log.actorRole === "superadmin" ? "Superadmin" : "Petugas"}
                            </Badge>
                          )}
                          {log.actorEmail && (
                            <span className="adm-cell-sub">{log.actorEmail}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="adm-cell-main">
                          <span className="adm-log-desc">{log.description}</span>
                          {isMismatch && (
                            <div className="adm-mismatch-flag">
                              <AlertTriangle size={12} aria-hidden="true" />
                              Email laporan ({log.metadata?.officerEmail}) berbeda dari email akun login ({log.metadata?.accountEmail})
                            </div>
                          )}
                          {!isMismatch && log.metadata?.officerEmail && (
                            <div className="adm-match-flag">
                              <ShieldCheck size={12} aria-hidden="true" />
                              Email sesuai akun login ({log.metadata?.officerEmail})
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="adm-cell-main">
                          <code className="adm-cell-sub">{log.ipAddress || "-"}</code>
                          <span className="adm-ua-text" title={log.userAgent || ""}>
                            {log.userAgent ? log.userAgent.slice(0, 48) : "-"}
                          </span>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </tbody>
          )}
        </Table>
      </Card>
    </div>
  );
}

export default ActivityLogsPage;
