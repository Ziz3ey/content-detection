import React, { Suspense, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { fetchAuthSession, loginAdmin, logoutAdmin } from "./api.js";
import LandingPage from "./pages/LandingPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";

const DashboardView = React.lazy(() => import("./pages/dashboard/DashboardView.jsx"));

export default function App() {
  const [authStatus, setAuthStatus] = useState("checking");
  const [username, setUsername] = useState("");
  const [currentUser, setCurrentUser] = useState(null);
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [currentHash, setCurrentHash] = useState(() => window.location.hash);

  useEffect(() => {
    const handleHashChange = () => setCurrentHash(window.location.hash);
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  const [routePathRaw, routeQuery = ""] = currentHash.replace(/^#\/?/, "").split("?");
  const cleanRoute = routePathRaw.trim();
  const routeParams = new URLSearchParams(routeQuery);
  const resetToken = routeParams.get("token") || "";
  const isLandingRoute =
    cleanRoute === "" ||
    cleanRoute === "landing" ||
    cleanRoute === "beranda" ||
    cleanRoute === "fitur" ||
    cleanRoute === "alur-kerja" ||
    cleanRoute === "tentang";
  const isLoginRoute = cleanRoute === "login";
  const isForgotPasswordRoute = cleanRoute === "lupa-kata-sandi";
  const isResetPasswordRoute = cleanRoute === "reset-kata-sandi";

  useEffect(() => {
    let active = true;
    fetchAuthSession()
      .then((session) => {
        if (!active) return;
        if (session.authenticated) {
          setUsername(session.username);
          setCurrentUser({
            username: session.username,
            fullName: session.fullName || session.username,
            email: session.email || "",
            role: session.role || "superadmin",
          });
          setAuthStatus("authenticated");
        } else {
          setAuthStatus("unauthenticated");
        }
      })
      .catch((error) => {
        if (!active) return;
        setAuthError(error.message);
        setAuthStatus("unauthenticated");
      });
    return () => {
      active = false;
    };
  }, []);

  // Jika pengguna sudah login dan membuka route awal (landing) atau login, arahkan ke dashboard
  useEffect(() => {
    if (authStatus === "authenticated" && (isLandingRoute || isLoginRoute)) {
      window.location.hash = "ringkasan";
    }
  }, [authStatus, isLandingRoute, isLoginRoute]);

  async function handleLogin(adminUsername, password) {
    setAuthBusy(true);
    setAuthError("");
    try {
      const session = await loginAdmin(adminUsername, password);
      setUsername(session.username);
      setCurrentUser({
        username: session.username,
        fullName: session.fullName || session.username,
        email: session.email || "",
        role: session.role || "superadmin",
      });
      setAuthStatus("authenticated");
      if (isLandingRoute || isLoginRoute || !cleanRoute) {
        window.location.hash = "ringkasan";
      }
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    setAuthError("");
    try {
      await logoutAdmin();
      setUsername("");
      setCurrentUser(null);
      setAuthStatus("unauthenticated");
      window.location.hash = "login";
    } catch (error) {
      setAuthError(error.message);
    }
  }

  if (authStatus === "checking") {
    return (
      <main className="login-shell" aria-live="polite">
        <div className="login-bg" />
        <div className="login-loading">
          <LoaderCircle className="spin" size={20} />
          Memeriksa sesi Admin...
        </div>
      </main>
    );
  }

  if (isResetPasswordRoute) {
    return (
      <ResetPasswordPage
        token={resetToken}
        onBackToLogin={() => {
          setAuthError("");
          setAuthStatus("unauthenticated");
          window.location.hash = "login";
        }}
        onRequestNewLink={() => {
          setAuthError("");
          window.location.hash = "lupa-kata-sandi";
        }}
      />
    );
  }

  if (authStatus !== "authenticated") {
    if (isForgotPasswordRoute) {
      return (
        <ForgotPasswordPage
          onBackToLogin={() => {
            setAuthError("");
            window.location.hash = "login";
          }}
        />
      );
    }

    if (isLandingRoute) {
      return (
        <LandingPage
          onEnterDashboard={() => {
            window.location.hash = "login";
          }}
        />
      );
    }

    return (
      <LoginPage
        onLogin={handleLogin}
        error={authError}
        busy={authBusy}
        onBackToLanding={() => {
          window.location.hash = "landing";
        }}
        onForgotPassword={() => {
          setAuthError("");
          window.location.hash = "lupa-kata-sandi";
        }}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <main className="login-shell" aria-live="polite">
          <div className="login-bg" />
          <div className="login-loading">
            <LoaderCircle className="spin" size={20} />
            Memuat panel pemantauan...
          </div>
        </main>
      }
    >
      <DashboardView
        username={username}
        currentUser={currentUser}
        onLogout={handleLogout}
        logoutError={authError}
      />
    </Suspense>
  );
}
