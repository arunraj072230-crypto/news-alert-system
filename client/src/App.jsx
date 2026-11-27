import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { io } from "socket.io-client";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Dashboard from "./components/Dashboard";
import Login from "./pages/Login";
import Register from "./pages/Register";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL;

const CATEGORIES = [
  "technology",
  "sports",
  "business",
  "politics",
  "science",
  "health",
  "entertainment",
];

const DEFAULT_NOTIFICATION_TYPES = { email: true, push: false };
const NEWS_PLACEHOLDER =
  "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='400' viewBox='0 0 600 400'%3E%3Crect width='600' height='400' fill='%23eaf0f8'/%3E%3Ctext x='300' y='190' text-anchor='middle' font-size='70' fill='%233b82f6'%3E%26%239784%3B%3C/text%3E%3Ctext x='300' y='250' text-anchor='middle' font-size='24' fill='%2364748b'%3ENews Image%3C/text%3E%3C/svg%3E";

function readStoredUser() {
  try {
    const value = sessionStorage.getItem("user");
    return value ? JSON.parse(value) : null;
  } catch {
    sessionStorage.removeItem("user");
    return null;
  }
}

function App() {
  const navigate = useNavigate();
  const [user, setUser] = useState(readStoredUser);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const selectedCategoriesRef = useRef([]);
  const [news, setNews] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [frequency, setFrequency] = useState("immediate");
  const [email, setEmail] = useState(user?.email || "");
  const [notificationTypes, setNotificationTypes] = useState(DEFAULT_NOTIFICATION_TYPES);
  const [isEditing, setIsEditing] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [search, setSearch] = useState("");
  const [activePage, setActivePage] = useState("dashboard");
  const [pageError, setPageError] = useState("");

  useEffect(() => {
    selectedCategoriesRef.current = selectedCategories;
  }, [selectedCategories]);

  const authHeaders = useCallback(() => {
    const token = sessionStorage.getItem("token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const fetchNewsForCategories = useCallback(async (categoryList) => {
    if (!API_URL || categoryList.length === 0) {
      setNews([]);
      return;
    }

    try {
      const responses = await Promise.all(
        categoryList.map((category) =>
          axios.get(`${API_URL}/api/news`, {
            params: { category, skipAlerts: "true" },
          })
        )
      );

      const articles = responses.flatMap(
        (response) => response.data.articles || []
      );

      const uniqueArticles = Array.from(
        new Map(
          articles
            .filter((article) => article.url)
            .map((article) => [article.url, article])
        ).values()
      );

      setNews(uniqueArticles);
      setPageError("");
    } catch (error) {
      console.error("News fetch error:", error);
      setPageError(
        error.response?.data?.message || "Unable to load news. Please try again."
      );
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const response = await axios.get(`${API_URL}/api/notifications`, {
        headers: authHeaders(),
      });

      setNotifications(
        Array.isArray(response.data) ? response.data : []
      );
    } catch (error) {
      console.error(
        "Load notifications error:",
        error.response?.data || error.message
      );
    }
  }, [authHeaders]);

  useEffect(() => {
    let cancelled = false;

    async function loadUserData() {
      const token = sessionStorage.getItem("token");
      if (!token) return;

      try {
        const response = await axios.get(`${API_URL}/api/preferences`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (cancelled) return;

        const savedCategories = Array.isArray(response.data.categories)
          ? response.data.categories
          : [];

        setEmail(response.data.email || user?.email || "");
        setSelectedCategories(savedCategories);
        setFrequency(response.data.frequency || "immediate");

        setNotificationTypes({
          ...DEFAULT_NOTIFICATION_TYPES,
          ...(response.data.notificationTypes || {}),
        });

        if (savedCategories.length) {
          fetchNewsForCategories(savedCategories);
        }

        await loadNotifications();
      } catch (error) {
        console.error(
          "Load user data error:",
          error.response?.data || error.message
        );

        if (error.response?.status === 401) {
          sessionStorage.removeItem("token");
          sessionStorage.removeItem("user");
          setUser(null);
          navigate("/login", { replace: true });
        }
      }
    }

    loadUserData();

    return () => {
      cancelled = true;
    };
  }, [fetchNewsForCategories, loadNotifications, navigate, user?.email]);

  useEffect(() => {
    if (!API_URL || !sessionStorage.getItem("token")) return undefined;

    const socket = io(API_URL, {
      reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
    });

    const handleNewsUpdate = ({ category, articles }) => {
      if (!category || !Array.isArray(articles) || articles.length === 0) return;
      if (!selectedCategoriesRef.current.includes(category)) return;

      setNews((current) => {
        const byUrl = new Map(
          current.filter((item) => item.url).map((item) => [item.url, item])
        );

        articles.forEach((article) => {
          if (article?.url) byUrl.set(article.url, article);
        });

        return Array.from(byUrl.values()).sort(
          (a, b) =>
            new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0)
        );
      });
    };

    socket.on("newsUpdate", handleNewsUpdate);
    socket.on("notificationUpdate", loadNotifications);

    socket.on("connect_error", (error) => {
      console.error("Socket connection error:", error.message);
    });

    return () => {
      socket.off("newsUpdate", handleNewsUpdate);
      socket.off("notificationUpdate", loadNotifications);
      socket.disconnect();
    };
  }, [loadNotifications]);

  useEffect(() => {
    const query = search.trim();
    if (!query) return undefined;

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const response = await axios.get(`${API_URL}/api/news`, {
          params: { category: query, skipAlerts: "true" },
        });

        if (!cancelled) {
          setNews(response.data.articles || []);
          setPageError("");
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Search news error:", error);
          setPageError(
            error.response?.data?.message || "News search failed."
          );
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search, selectedCategories]);

  const handleCategoryChange = (category) => {
    setSelectedCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category]
    );
  };

  const savePreferences = async () => {
    const token = sessionStorage.getItem("token");

    if (!token) {
      navigate("/login");
      return;
    }

    if (!email.trim()) {
      alert("Please enter an email address.");
      return;
    }

    setSavingPreferences(true);

    try {
      await axios.post(
        `${API_URL}/api/preferences`,
        {
          email: email.trim(),
          categories: selectedCategories,
          frequency,
          notificationTypes,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      setIsEditing(false);
      await fetchNewsForCategories(selectedCategories);
      alert("Preferences saved successfully!");
    } catch (error) {
      console.error(
        "Save preferences error:",
        error.response?.data || error.message
      );

      alert(
        error.response?.data?.message || "Failed to save preferences."
      );
    } finally {
      setSavingPreferences(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem("token");
    sessionStorage.removeItem("user");
    setUser(null);
    navigate("/login", { replace: true });
  };

  const notificationTypeLabel = [
    notificationTypes.email ? "Email" : null,
    notificationTypes.push ? "Push" : null,
  ]
    .filter(Boolean)
    .join(" + ") || "Disabled";

  const cardClass =
    "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm";

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:opacity-70";

  return (
    <div className="flex min-h-screen bg-[#f5f7fb] text-slate-800">
      <Dashboard setActivePage={setActivePage} activePage={activePage}
        handleLogout={handleLogout} user={user}/>

  <main className="ml-64 min-w-0 flex-1 px-5 py-6 md:px-8 lg:px-10">
    {activePage === "notifications" ? (
       <section className="mx-auto max-w-6xl">
      <div className="mb-7">
       <p className="text-sm font-medium text-blue-600">Activity</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">
                Recent Notifications
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Your latest news alerts in one place.
              </p>
            </div>

            <div className={cardClass}>
              <div className="mb-6 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    All Notifications
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {notifications.length} notifications
                  </p>
                </div>

                <button
                  type="button"
                  onClick={loadNotifications}
                  className="rounded-xl bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-600 transition hover:bg-blue-100"
                >
                  Refresh
                </button>
              </div>

              <div className="space-y-4">
                {notifications.length === 0 ? (
                  <div className="py-16 text-center">
                    <div className="mb-4 text-5xl">📰</div>
                    <h3 className="font-semibold text-slate-800">
                      No notifications yet
                    </h3>
                    <p className="mt-2 text-sm text-slate-500">
                      Your latest news alerts will appear here.
                    </p>
                  </div>
                ) : (
                  notifications.map((notification) => (
                    <article
                      key={notification._id}
                      className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4 transition hover:border-blue-100"
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-xl">
                        📰
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold capitalize text-blue-600">
                            {notification.category || "News"}
                          </span>
                          <small className="text-xs text-slate-400">
                            {notification.createdAt
                              ? new Date(notification.createdAt).toLocaleString()
                              : "Date unavailable"}
                          </small>
                        </div>

                        <h3 className="font-semibold text-slate-900">
                          {notification.title || "Untitled news"}
                        </h3>

                        <p className="mt-1 text-sm leading-6 text-slate-600">
                          {notification.message || "No description available."}
                        </p>

                        {notification.articleId && (
                          <a
                            href={notification.articleId}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-3 inline-block text-sm font-semibold text-blue-600 hover:underline"
                          >
                            Read Full News →
                          </a>
                        )}

                        <p className="mt-2 text-xs text-slate-400">
                          {notification.notificationType || "Alert"} ·{" "}
                          {notification.status || "sent"}
                        </p>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </div>
          </section>
        ) : activePage === "preferences" ? (
          <section className="mx-auto max-w-4xl">
            <div className="mb-7">
              <p className="text-sm font-medium text-blue-600">Configuration</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">
                My Preferences
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Choose what news you receive and how often.
              </p>
            </div>

            <div className={cardClass}>
              <div className="mb-7 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Alert Preferences
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Manage your news alert settings.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsEditing((value) => !value)}
                  className="rounded-xl bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-600 transition hover:bg-blue-100"
                >
                  {isEditing ? "Cancel" : "✎ Edit"}
                </button>
              </div>

              <div className="space-y-7">
                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    placeholder="Enter your email"
                    disabled={!isEditing}
                    onChange={(event) => setEmail(event.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <h3 className="mb-3 text-sm font-semibold text-slate-700">
                    News Categories
                  </h3>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {CATEGORIES.map((category) => (
                      <label
                        key={category}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-medium capitalize transition ${
                          selectedCategories.includes(category)
                            ? "border-blue-300 bg-blue-50 text-blue-700"
                            : "border-slate-200 bg-white text-slate-600"
                        } ${!isEditing ? "cursor-not-allowed opacity-70" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedCategories.includes(category)}
                          disabled={!isEditing}
                          onChange={() => handleCategoryChange(category)}
                          className="h-4 w-4 accent-blue-600"
                        />
                        {category}
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="mb-3 text-sm font-semibold text-slate-700">
                    Alert Frequency
                  </h3>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {["immediate", "hourly", "daily"].map((value) => (
                      <label
                        key={value}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-sm font-medium transition ${
                          frequency === value
                            ? "border-blue-300 bg-blue-50 text-blue-700"
                            : "border-slate-200 text-slate-600"
                        } ${!isEditing ? "cursor-not-allowed opacity-70" : ""}`}
                      >
                        <input
                          type="radio"
                          name="preference-frequency"
                          value={value}
                          checked={frequency === value}
                          disabled={!isEditing}
                          onChange={(event) => setFrequency(event.target.value)}
                          className="accent-blue-600"
                        />
                        <span className="capitalize">{value}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="mb-3 text-sm font-semibold text-slate-700">
                    Notification Type
                  </h3>

                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 text-sm text-slate-600">
                      <input
                        type="checkbox"
                        checked={notificationTypes.email}
                        disabled={!isEditing}
                        onChange={(event) =>
                          setNotificationTypes((current) => ({
                            ...current,
                            email: event.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-blue-600"
                      />
                      Email
                    </label>

                    <label className="flex items-center gap-2 text-sm text-slate-600">
                      <input
                        type="checkbox"
                        checked={notificationTypes.push}
                        disabled={!isEditing}
                        onChange={(event) =>
                          setNotificationTypes((current) => ({
                            ...current,
                            push: event.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-blue-600"
                      />
                      Push
                    </label>
                  </div>
                </div>

                {isEditing && (
                  <button
                    type="button"
                    onClick={savePreferences}
                    disabled={savingPreferences}
                    className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    {savingPreferences ? "Saving..." : "Save Preferences"}
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : (
          <>
            <header className="mb-9 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-medium text-blue-600">
                  News Overview
                </p>
                <h1 className="mt-1 text-2xl font-bold text-slate-900">
                  Dashboard
                </h1>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:w-72">
                  <span className="text-slate-400">⌕</span>
                  <input
                    type="search"
                    placeholder="Search news..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setActivePage("notifications")}
                  className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-lg shadow-sm transition hover:bg-blue-50"
                  aria-label="View notifications"
                >
                  🔔
                  {notifications.length > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-bold text-white">
                      {notifications.length > 9 ? "9+" : notifications.length}
                    </span>
                  )}
                </button>

                <span className="text-sm font-medium text-slate-500">
                  {new Date().toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>
            </header>

            <section className="mb-8">
              <h2 className="text-2xl font-bold text-slate-900">
                Welcome back, {user?.name || "User"}!
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                Here is your news alert summary and latest updates.
              </p>
            </section>

            {pageError && (
              <div
                className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600"
                role="alert"
              >
                {pageError}
              </div>
            )}

            <section className="mb-8 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
              <div className={cardClass}>
                <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-xl text-blue-600">
                  ✉
                </div>
                <p className="text-sm text-slate-500">Email Address</p>
                <h3 className="mt-2 break-all text-base font-bold text-slate-900">
                  {email || "Not set"}
                </h3>
              </div>

              <div className={cardClass}>
                <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-xl text-emerald-600">
                  ▦
                </div>
                <p className="text-sm text-slate-500">Selected Categories</p>
                <h3 className="mt-2 text-2xl font-bold text-slate-900">
                  {selectedCategories.length}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {selectedCategories.length
                    ? selectedCategories.join(", ")
                    : "No categories selected"}
                </p>
              </div>

              <div className={cardClass}>
                <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-purple-50 text-xl text-purple-600">
                  ◷
                </div>
                <p className="text-sm text-slate-500">Alert Frequency</p>
                <h3 className="mt-2 text-xl font-bold capitalize text-slate-900">
                  {frequency}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {frequency === "daily"
                    ? "Daily at 8:00 AM IST"
                    : frequency === "hourly"
                    ? "Once every hour"
                    : "Checked every 2 minutes"}
                </p>
              </div>

              <div className={cardClass}>
                <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-xl text-orange-600">
                  🔔
                </div>
                <p className="text-sm text-slate-500">Notification Type</p>
                <h3 className="mt-2 text-xl font-bold text-slate-900">
                  {notificationTypeLabel}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Configured delivery methods
                </p>
              </div>
            </section>

            <section className={cardClass}>
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Latest News
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Latest articles from your selected categories.
                  </p>
                </div>

                <span className="rounded-full bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-600">
                  {news.length} Articles
                </span>
              </div>

              <div className="space-y-5">
                {news.length === 0 ? (
                  <div className="py-16 text-center">
                    <div className="mb-4 text-5xl">📰</div>
                    <h3 className="font-semibold text-slate-800">
                      No news available
                    </h3>
                    <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">
                      Select news categories in Preferences to see the latest news.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActivePage("preferences")}
                      className="mt-5 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700"
                    >
                      Choose Categories
                    </button>
                  </div>
                ) : (
                  news.filter((article) => article.urlToImage).map((article) => (
                    <article
                      className="flex flex-col gap-4 border-b border-slate-100 pb-5 last:border-0 last:pb-0 sm:flex-row"
                      key={article.url || article.title}
                    >
   
         <div className="h-48 w-full overflow-hidden rounded-xl bg-slate-100 sm:h-32 sm:w-44 sm:shrink-0">
           <img src={article.urlToImage || NEWS_PLACEHOLDER}
             alt={article.title || "News image"} loading="lazy"
             onError={(e) => {
              e.currentTarget.onerror = null;
               e.currentTarget.src = NEWS_PLACEHOLDER;}}
              className="h-full w-full object-cover"/>
         </div>


     <div className="min-w-0 flex-1">
       <div className="mb-2 flex flex-wrap items-center gap-2">
       <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-600">
           {article.source?.name || "News"}
              </span>
           {article.publishedAt && (
              <span className="text-xs text-slate-400">
                {new Date(article.publishedAt).toLocaleString()}
                   </span>     
                  )}
        </div>

   <h3 className="text-base font-bold leading-6 text-slate-900">
     {article.title || "Untitled article"}
       </h3>

   <p className="mt-2 text-sm leading-6 text-slate-500">
     {article.description || "No description available."}
     </p>

   {article.url && (
    <a href={article.url} target="_blank" rel="noopener noreferrer"
      className="mt-3 inline-block text-sm font-semibold text-blue-600 hover:text-blue-800">
         Read Full News → </a>
                        )}
       </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </main>

      
    </div>
  );
}

function AppRoutes() {
  useLocation();

  const isAuthenticated = Boolean(sessionStorage.getItem("token"));

  return (
    <Routes>
      <Route  path="/login"
        element={isAuthenticated ? <Navigate to="/" replace /> : <Login />}/>
      <Route path="/register"
        element={isAuthenticated ? <Navigate to="/" replace /> : <Register />}/>
      <Route path="/*"
        element={isAuthenticated ? <App /> : <Navigate to="/login" replace />}/>
    </Routes>
  );
}

export default AppRoutes;
