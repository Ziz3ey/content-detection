import React, { useState, useEffect, useMemo } from "react";
import { ArrowLeft, CheckCircle2, Circle, KeyRound } from "lucide-react";
import {
  Button,
  Field,
  Input,
  Card,
  Alert,
  BrandMark,
  Spinner,
} from "../components/index.js";
import { resetPassword, verifyPasswordResetToken } from "../api.js";
import {
  MIN_PASSWORD_LENGTH,
  evaluatePasswordPolicy,
} from "../utils/passwordPolicy.js";

export function ResetPasswordPage({ token, onBackToLogin, onRequestNewLink }) {
  const [tokenState, setTokenState] = useState("checking"); // checking | valid | invalid
  const [tokenError, setTokenError] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const policy = useMemo(() => evaluatePasswordPolicy(password), [password]);

  useEffect(() => {
    document.title = "Atur Ulang Kata Sandi - Pemantauan Web Pemkab Sumbawa";
  }, []);

  useEffect(() => {
    let active = true;
    const trimmed = String(token || "").trim();
    if (!trimmed) {
      setTokenState("invalid");
      setTokenError("Tautan reset kata sandi tidak ditemukan atau tidak lengkap.");
      return undefined;
    }

    setTokenState("checking");
    setTokenError("");
    verifyPasswordResetToken(trimmed)
      .then(() => {
        if (!active) return;
        setTokenState("valid");
      })
      .catch((err) => {
        if (!active) return;
        setTokenState("invalid");
        setTokenError(
          err.message || "Tautan reset kata sandi tidak valid atau telah kedaluwarsa.",
        );
      });

    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!password || !confirmPassword) {
      setError("Kata sandi baru dan konfirmasi kata sandi wajib diisi.");
      return;
    }
    if (!policy.valid) {
      setError(policy.errorMessage);
      return;
    }
    if (password !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setBusy(true);
    try {
      const result = await resetPassword({
        token: String(token || "").trim(),
        password,
        confirmPassword,
      });
      setSuccessMessage(
        result?.message ||
          "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.",
      );
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err.message || "Gagal memperbarui kata sandi.");
    } finally {
      setBusy(false);
    }
  }

  function handleBack(event) {
    if (onBackToLogin) {
      event.preventDefault();
      onBackToLogin();
    }
  }

  function handleRequestNew(event) {
    if (onRequestNewLink) {
      event.preventDefault();
      onRequestNewLink();
    }
  }

  return (
    <div className="pub-login-shell">
      <header className="pub-login-header">
        <div className="pub-login-header__inner">
          <BrandMark variant="full" />
        </div>
      </header>

      <main className="pub-login-main" id="main-content">
        <Card className="pub-login-card">
          <div className="pub-login-card__header">
            <h1 id="reset-title" className="pub-login-title">
              Atur ulang kata sandi
            </h1>
            <p className="pub-login-desc">
              Buat kata sandi baru yang kuat untuk akun petugas CSIRT Anda.
            </p>
          </div>

          {tokenState === "checking" && (
            <div className="pub-login-status-wrap">
              <Spinner size="md" label="Memeriksa validitas tautan..." />
            </div>
          )}

          {tokenState === "invalid" && (
            <div className="pub-login-status-wrap">
              <Alert tone="danger" className="pub-login-alert">
                {tokenError}
              </Alert>
              <Button
                type="button"
                variant="primary"
                size="md"
                className="pub-btn-full"
                onClick={handleRequestNew}
              >
                Ajukan tautan reset baru
              </Button>
            </div>
          )}

          {tokenState === "valid" && successMessage && (
            <div className="pub-login-status-wrap">
              <Alert tone="success" className="pub-login-alert">
                {successMessage}
              </Alert>
              <Button
                type="button"
                variant="primary"
                size="md"
                className="pub-btn-full"
                onClick={handleBack}
              >
                Masuk sekarang
              </Button>
            </div>
          )}

          {tokenState === "valid" && !successMessage && (
            <>
              {error && (
                <Alert tone="danger" className="pub-login-alert">
                  {error}
                </Alert>
              )}

              <form
                onSubmit={handleSubmit}
                noValidate
                aria-labelledby="reset-title"
                className="pub-login-form"
              >
                <Field
                  id="new-password"
                  label="Kata sandi baru"
                  hint={`Minimal ${MIN_PASSWORD_LENGTH} karakter dengan kombinasi huruf, angka, atau simbol.`}
                  required
                >
                  <Input
                    id="new-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    showPasswordToggle
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                    autoFocus
                  />
                </Field>

                <div
                  className="pub-pw-policy"
                  aria-live="polite"
                  aria-label="Indikator kekuatan kata sandi"
                >
                  <div className="pub-pw-strength-head">
                    <span className="pub-pw-strength-label">Kekuatan kata sandi:</span>
                    <span
                      className={`pub-pw-strength-value pub-pw-strength-value--${policy.strengthTone}`}
                    >
                      {policy.strengthLabel}
                    </span>
                  </div>
                  <div className="pub-pw-strength-bars" aria-hidden="true">
                    {[1, 2, 3, 4].map((level) => (
                      <span
                        key={level}
                        className={[
                          "pub-pw-strength-bar",
                          policy.score >= level
                            ? `pub-pw-strength-bar--${policy.strengthTone}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      />
                    ))}
                  </div>
                  <ul className="pub-pw-checklist">
                    {policy.checks.map((item) => (
                      <li
                        key={item.id}
                        className={`pub-pw-checklist__item ${item.passed ? "is-passed" : ""}`}
                      >
                        {item.passed ? (
                          <CheckCircle2 size={14} aria-hidden="true" />
                        ) : (
                          <Circle size={14} aria-hidden="true" />
                        )}
                        <span>{item.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Field
                  id="confirm-password"
                  label="Konfirmasi kata sandi baru"
                  required
                >
                  <Input
                    id="confirm-password"
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    showPasswordToggle
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={busy}
                  />
                </Field>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  icon={KeyRound}
                  loading={busy}
                  className="pub-btn-full"
                >
                  <span aria-live="polite">
                    {busy ? "Menyimpan..." : "Simpan kata sandi baru"}
                  </span>
                </Button>
              </form>
            </>
          )}
        </Card>

        <div className="pub-login-back-wrap">
          <a
            href="#login"
            onClick={handleBack}
            className="pub-login-back-link"
            aria-label="Kembali ke halaman masuk"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Kembali ke halaman masuk</span>
          </a>
        </div>
      </main>

      <footer className="pub-login-footer">
        <p className="pub-login-footer__text">
          &copy; {new Date().getFullYear()} Pemerintah Kabupaten Sumbawa &bull; Dinas Komunikasi, Informatika, Statistik dan Persandian
        </p>
      </footer>
    </div>
  );
}

export default ResetPasswordPage;
