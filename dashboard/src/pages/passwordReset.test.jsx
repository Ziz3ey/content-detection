import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../App.jsx";

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

const VALID_TOKEN = "a".repeat(64);

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Forgot and Reset Password Flow", () => {
  it("navigates from login page to forgot password page and submits email", async () => {
    window.history.replaceState(null, "", "#login");
    const fetchMock = vi.fn((url, options = {}) => {
      const path = String(url);
      if (path.includes("/auth/session")) {
        return Promise.resolve(
          jsonResponse({ success: true, data: { authenticated: false } }),
        );
      }
      if (path.includes("/auth/forgot-password")) {
        expect(JSON.parse(options.body)).toEqual({
          email: "admin@sumbawakab.go.id",
        });
        return Promise.resolve(
          jsonResponse({
            success: true,
            data: {
              sent: true,
              message:
                "Jika alamat email terdaftar, tautan untuk mengatur ulang kata sandi telah dikirim.",
            },
          }),
        );
      }
      return Promise.resolve(jsonResponse({ success: true, data: { scans: [] } }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Masuk" });

    fireEvent.click(screen.getByRole("link", { name: /lupa kata sandi/i }));
    expect(
      await screen.findByRole("heading", { name: /lupa kata sandi/i }),
    ).toBeInTheDocument();

    // Validasi kosong
    fireEvent.click(screen.getByRole("button", { name: /kirim tautan reset/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Alamat email wajib diisi.",
    );

    // Validasi format email salah
    fireEvent.change(screen.getByLabelText(/alamat email/i), {
      target: { value: "bukan-email" },
    });
    fireEvent.click(screen.getByRole("button", { name: /kirim tautan reset/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "format alamat email yang valid",
    );

    // Email valid
    fireEvent.change(screen.getByLabelText(/alamat email/i), {
      target: { value: "ADMIN@sumbawakab.go.id" },
    });
    fireEvent.click(screen.getByRole("button", { name: /kirim tautan reset/i }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "tautan untuk mengatur ulang kata sandi telah dikirim",
    );
  });

  it("verifies reset token, validates password fields, and resets password", async () => {
    window.history.replaceState(null, "", `#reset-kata-sandi?token=${VALID_TOKEN}`);
    const fetchMock = vi.fn((url, options = {}) => {
      const path = String(url);
      if (path.includes("/auth/session")) {
        return Promise.resolve(
          jsonResponse({ success: true, data: { authenticated: false } }),
        );
      }
      if (path.includes("/auth/reset-password/verify")) {
        expect(path).toContain(VALID_TOKEN);
        return Promise.resolve(
          jsonResponse({ success: true, data: { valid: true } }),
        );
      }
      if (path.includes("/auth/reset-password")) {
        expect(JSON.parse(options.body)).toEqual({
          token: VALID_TOKEN,
          password: "B3nteng!Lestari#2026",
          confirmPassword: "B3nteng!Lestari#2026",
        });
        return Promise.resolve(
          jsonResponse({
            success: true,
            data: {
              reset: true,
              message:
                "Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.",
            },
          }),
        );
      }
      return Promise.resolve(jsonResponse({ success: true, data: { scans: [] } }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    expect(
      await screen.findByLabelText(/^kata sandi baru/i),
    ).toBeInTheDocument();

    // Validasi minimal 12 karakter
    fireEvent.change(screen.getByLabelText(/^kata sandi baru/i), {
      target: { value: "pendek" },
    });
    fireEvent.change(screen.getByLabelText(/^konfirmasi kata sandi baru/i), {
      target: { value: "pendek" },
    });
    fireEvent.click(screen.getByRole("button", { name: /simpan kata sandi baru/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("12 sampai 1024 karakter");

    // Validasi kata sandi lemah & indikator kekuatan
    fireEvent.change(screen.getByLabelText(/^kata sandi baru/i), {
      target: { value: "password1234" },
    });
    fireEvent.change(screen.getByLabelText(/^konfirmasi kata sandi baru/i), {
      target: { value: "password1234" },
    });
    expect(screen.getByText("Lemah")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /simpan kata sandi baru/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("terlalu umum");

    // Validasi konfirmasi tidak cocok
    fireEvent.change(screen.getByLabelText(/^kata sandi baru/i), {
      target: { value: "B3nteng!Lestari#2026" },
    });
    expect(screen.getByText("Sangat kuat")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^konfirmasi kata sandi baru/i), {
      target: { value: "beda-password-12345" },
    });
    fireEvent.click(screen.getByRole("button", { name: /simpan kata sandi baru/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("tidak cocok");

    // Submit valid
    fireEvent.change(screen.getByLabelText(/^konfirmasi kata sandi baru/i), {
      target: { value: "B3nteng!Lestari#2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: /simpan kata sandi baru/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Kata sandi berhasil diperbarui",
    );

    fireEvent.click(screen.getByRole("button", { name: /masuk sekarang/i }));
    expect(await screen.findByRole("heading", { name: "Masuk" })).toBeInTheDocument();
  });

  it("shows invalid token alert when verification fails", async () => {
    window.history.replaceState(null, "", `#reset-kata-sandi?token=${VALID_TOKEN}`);
    vi.stubGlobal(
      "fetch",
      vi.fn((url) => {
        if (String(url).includes("/auth/session")) {
          return Promise.resolve(
            jsonResponse({ success: true, data: { authenticated: false } }),
          );
        }
        return Promise.resolve(
          jsonResponse(
            {
              success: false,
              error: {
                code: "TOKEN_EXPIRED",
                message: "Tautan reset kata sandi telah kedaluwarsa.",
              },
            },
            400,
          ),
        );
      }),
    );

    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Tautan reset kata sandi telah kedaluwarsa.",
    );
    expect(
      screen.getByRole("button", { name: /ajukan tautan reset baru/i }),
    ).toBeInTheDocument();
  });
});
