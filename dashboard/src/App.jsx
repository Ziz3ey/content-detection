import React, { Suspense, useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { fetchAuthSession, loginAdmin, logoutAdmin } from "./api.js";
import LandingPage from "./pages/LandingPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";

const DashboardView = React.lazy(() => import("./pages/dashboard/DashboardView.jsx"));

export default function App() {
  const [authStatus, setAuthStatus] = useState("checking");
  const [username, setUsername] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [currentHash, setCurrentHash] = useState(() => window.location.hash);

  useEffect(() => {
    const handleHashChange = () => setCurrentHash(window.location.hash);
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  const cleanRoute = currentHash.replace(/^#\/?/, "").trim();
  const isLandingRoute =
    cleanRoute === "" ||
    cleanRoute === "landing" ||
    cleanRoute === "beranda" ||
    cleanRoute === "fitur" ||
    cleanRoute === "alur-kerja" ||
    cleanRoute === "tentang";
  const isLoginRoute = cleanRoute === "login";

  useEffect(() => {
    let active = true;
    fetchAuthSession()
      .then((session) => {
        if (!active) return;
        if (session.authenticated) {
          setUsername(session.username);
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

  if (authStatus !== "authenticated") {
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
      <DashboardView username={username} onLogout={handleLogout} logoutError={authError} />
    </Suspense>
  );
}
