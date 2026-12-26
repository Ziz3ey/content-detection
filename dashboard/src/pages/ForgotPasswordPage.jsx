import React, { useState, useEffect } from "react";
import { ArrowLeft, Mail, Send } from "lucide-react";
import {
  Button,
  Field,
  Input,
  Card,
  Alert,
  BrandMark,
} from "../components/index.js";
import { requestPasswordReset } from "../api.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordPage({ onBackToLogin }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    document.title = "Lupa Kata Sandi - Pemantauan Web Pemkab Sumbawa";
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccessMessage("");

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setError("Alamat email wajib diisi.");
      return;
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError("Masukkan format alamat email yang valid (contoh: nama@sumbawakab.go.id).");
      return;
    }

    setBusy(true);
    try {
      const result = await requestPasswordReset(trimmedEmail);
      setSuccessMessage(
        result?.message ||
          "Jika alamat email terdaftar, tautan untuk mengatur ulang kata sandi telah dikirim. Silakan periksa kotak masuk atau folder spam Anda.",
      );
    } catch (err) {
      setError(err.message || "Gagal mengirim permintaan reset kata sandi.");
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
            <h1 id="forgot-title" className="pub-login-title">
              Lupa kata sandi
            </h1>
            <p className="pub-login-desc">
              Masukkan alamat email admin yang terdaftar. Kami akan mengirimkan tautan untuk mengatur ulang kata sandi Anda.
            </p>
          </div>

          {error && (
            <Alert tone="danger" className="pub-login-alert">
              {error}
            </Alert>
          )}

          {successMessage ? (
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
                Kembali ke halaman masuk
              </Button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              noValidate
              aria-labelledby="forgot-title"
              className="pub-login-form"
            >
              <Field id="forgot-email" label="Alamat email" required>
                <Input
                  id="forgot-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="admin@sumbawakab.go.id"
                  icon={Mail}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  autoFocus
                />
              </Field>

              <Button
                type="submit"
                variant="primary"
                size="md"
                icon={Send}
                loading={busy}
                className="pub-btn-full"
              >
                <span aria-live="polite">
                  {busy ? "Mengirim..." : "Kirim tautan reset"}
                </span>
              </Button>

              <div className="pub-login-security-note">
                Tautan pengaturan ulang berlaku selama 15 menit dan hanya dapat digunakan satu kali.
              </div>
            </form>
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

export default ForgotPasswordPage;
