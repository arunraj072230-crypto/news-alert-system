import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  disablePushNotifications,
  enablePushNotifications,
} from "../pushNotifications";

function Dashboard({ setActivePage, activePage, handleLogout, user }) {
  const navigate = useNavigate();

  const [showSettings, setShowSettings] = useState(
    ["preferences", "notifications"].includes(activePage)
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    if (["preferences", "notifications"].includes(activePage)) {
      setShowSettings(true);
    }
  }, [activePage]);

  useEffect(() => {
    let active = true;

    async function checkSubscription() {
      try {
        if (
          !("serviceWorker" in navigator) ||
          !("PushManager" in window)
        ) return;

        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = registration
          ? await registration.pushManager.getSubscription()
          : null;

        if (active) setNotificationsEnabled(Boolean(subscription));
      } catch (error) {
        console.error("Push subscription status error:", error);
      }
    }

    checkSubscription();

    return () => {
      active = false;
    };
  }, []);

  const handleToggleNotifications = async () => {
    setPushBusy(true);

    try {
      if (notificationsEnabled) {
        await disablePushNotifications();
        setNotificationsEnabled(false);
        alert("Push notifications disabled successfully.");
      } else {
        const message = await enablePushNotifications();
        setNotificationsEnabled(true);
        alert(message);
      }
    } catch (error) {
      alert(error.message || "Failed to update notifications.");
    } finally {
      setPushBusy(false);
    }
  };

  const navClass = (page) =>
    `flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-all duration-200 ${
      activePage === page
        ? "bg-blue-600 text-white shadow-lg shadow-blue-900/20"
        : "text-slate-300 hover:bg-slate-800 hover:text-white"
    }`;

  return (
   <aside className="fixed left-0 top-0 z-40 flex h-screen w-64 shrink-0 flex-col overflow-y-auto bg-[#14213d] px-4 py-6 text-white">

      <div className="mb-10 flex items-center gap-3 px-2">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-2xl">
          🔔
        </div>
        <div>
          <h2 className="text-xl font-bold tracking-wide">News Alert</h2>
          <p className="text-xs text-slate-400">Management System</p>
        </div>
      </div>

      <nav className="flex-1 space-y-2" aria-label="Main navigation">
        <p className="mb-3 px-4 text-xs font-semibold uppercase tracking-widest text-slate-500">
          Main Menu
        </p>

        <button
          type="button"
          className={navClass("dashboard")}
          onClick={() => setActivePage("dashboard")}
        >
          <span className="text-lg">▦</span>
          Dashboard
        </button>

        {user ? (
          <>
            <div className="pt-5">
              <p className="mb-3 px-4 text-xs font-semibold uppercase tracking-widest text-slate-500">
                Management
              </p>

              <button
                type="button"
                onClick={() => setShowSettings((value) => !value)}
                aria-expanded={showSettings}
                className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                <span className="flex items-center gap-3">
                  <span className="text-lg">⚙</span>
                  Settings
                </span>
                <span className={`transition-transform ${showSettings ? "rotate-180" : ""}`}>
                  ⌄
                </span>
              </button>

              {showSettings && (
                <div className="ml-4 mt-2 space-y-2 border-l border-slate-700 pl-3">
                  <button
                    type="button"
                    className={navClass("preferences")}
                    onClick={() => setActivePage("preferences")}
                  >
                    <span>◈</span>
                    Preferences
                  </button>

                  <button
                    type="button"
                    className={navClass("notifications")}
                    onClick={() => setActivePage("notifications")}
                  >
                    <span>♧</span>
                    Notifications
                  </button>
                </div>
              )}
            </div>

            <div className="pt-5">
              <p className="mb-3 px-4 text-xs font-semibold uppercase tracking-widest text-slate-500">
                Alert Settings
              </p>

              <button
                type="button"
                onClick={handleToggleNotifications}
                disabled={pushBusy}
                className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
                  notificationsEnabled
                    ? "bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <span>🔔</span>
                {pushBusy
                  ? "Please wait..."
                  : notificationsEnabled
                  ? "Disable Push"
                  : "Enable Push"}
              </button>
            </div>

            <div className="pt-5">
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-300 transition hover:bg-red-500/10 hover:text-red-400"
              >
                <span>↪</span>
                Logout
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => navigate("/login")}
              className={navClass("login")}
            >
              🔑 Login
            </button>
            <button
              type="button"
              onClick={() => navigate("/register")}
              className={navClass("register")}
            >
              👤 Register
            </button>
          </>
        )}
      </nav>

     {user && (
  <div className="sticky bottom-0 mt-auto border-t border-slate-700 bg-[#14213d] pt-5">
    <div className="flex items-center gap-3 rounded-xl bg-slate-800/70 p-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600 text-lg font-bold">
        {(user.name || user.email || "U").charAt(0).toUpperCase()}
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">
          {user.name || "User"}
        </p>
        <p className="truncate text-xs text-slate-400">
          {user.email || ""}
        </p>
      </div>
    </div>

    <p className="mt-4 text-center text-xs text-slate-500">
      © 2026 News Alert System
    </p>
  </div>
)}
    </aside>
  );
}

export default Dashboard;
