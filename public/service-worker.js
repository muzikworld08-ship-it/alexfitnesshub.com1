// ALEX FITNESS HUB Unified Service Worker
// Version: afh-sw-v12.0.0 (Offline Run Tracker SPA Shell + Fresh Chunk Safety)

const CACHE_VERSION = "v12";
const SHELL_CACHE = `afh-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `afh-static-${CACHE_VERSION}`;
const MEDIA_CACHE = `afh-media-${CACHE_VERSION}`;
const VALID_CACHES = [SHELL_CACHE, STATIC_CACHE, MEDIA_CACHE];
const MAX_MEDIA_ENTRIES = 200;

const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/manifest.json",
  "/favicon.png",
  "/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

let fcmCompatInitialized = false;
const recentPushDedup = new Map();

function isDuplicatePushKey(key) {
  if (!key) return false;
  const now = Date.now();
  for (const [k, ts] of recentPushDedup.entries()) {
    if (now - ts > 10000) recentPushDedup.delete(k);
  }
  if (recentPushDedup.has(key)) return true;
  recentPushDedup.set(key, now);
  return false;
}

function getCategoryDefaultCopy(category) {
  const norm = String(category || "").toLowerCase();
  if (norm === "hydration" || norm === "water") {
    return {
      title: "WATER REMINDER",
      body: "Time to hydrate. Keep up with your daily water goal.",
      url: "/progress-tracker?tab=hydration",
      actionTitle: "Log Water"
    };
  }
  if (norm === "nutrition" || norm === "meal") {
    return {
      title: "MEAL REMINDER",
      body: "It's time for your scheduled meal.",
      url: "/nutrition",
      actionTitle: "Open Meals"
    };
  }
  if (norm === "cardio") {
    return {
      title: "CARDIO REMINDER",
      body: "Your cardio session is waiting. Start tracking your activity.",
      url: "/cardio",
      actionTitle: "Open Cardio"
    };
  }
  if (norm === "dailyhabit" || norm === "daily_habit" || norm === "motivation") {
    return {
      title: "DAILY HABIT REMINDER",
      body: "Check your daily habits and update your progress.",
      url: "/daily-habit-tracker",
      actionTitle: "Check Habits"
    };
  }
  if (norm === "challenge") {
    return {
      title: "CHALLENGE REMINDER",
      body: "Your active challenge session is waiting. Open ALEXFITNESSHUB.",
      url: "/challenges",
      actionTitle: "Open Challenge"
    };
  }
  if (norm === "progress") {
    return {
      title: "PROGRESS REMINDER",
      body: "Log your progress check-in and review your weekly momentum.",
      url: "/progress-tracker",
      actionTitle: "View Progress"
    };
  }
  return {
    title: "WORKOUT REMINDER",
    body: "Your scheduled workout is ready. Open ALEXFITNESSHUB.",
    url: "/challenges",
    actionTitle: "Open App"
  };
}

function buildSafeNotificationOptions({ body, icon, badge, tag, url, category, actionTitle, silent }) {
  const opts = {
    body: body || "Open ALEXFITNESSHUB to continue.",
    icon: icon || "/icons/icon-192.png",
    badge: badge || "/favicon.png",
    tag: tag || `afh-${category || "general"}`,
    data: { url: url || "/?source=pwa", category: category || "workout", timestamp: Date.now() },
    requireInteraction: false,
    silent: Boolean(silent)
  };

  // Safari/iOS WebKit may omit or reject Notification.actions and navigator.vibrate
  if (typeof Notification !== "undefined" && Notification.prototype && "actions" in Notification.prototype) {
    opts.actions = [
      { action: "open", title: actionTitle || "Open App" },
      { action: "dismiss", title: "Dismiss" }
    ];
  }
  if (!silent && typeof navigator !== "undefined" && "vibrate" in navigator) {
    opts.vibrate = [200, 100, 200];
  }
  return opts;
}

async function safeShowNotification(title, options) {
  try {
    return await self.registration.showNotification(title, options);
  } catch {
    // Fallback for stricter iOS Safari builds that reject actions/vibrate
    const minimal = {
      body: options.body,
      icon: options.icon,
      badge: options.badge,
      tag: options.tag,
      data: options.data
    };
    return self.registration.showNotification(title, minimal);
  }
}

// Firebase Cloud Messaging background integration (guarded against offline or blocked CDN access)
try {
  importScripts("https://www.gstatic.com/firebasejs/11.0.2/firebase-app-compat.js");
  importScripts("https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging-compat.js");

  if (typeof firebase !== "undefined" && !firebase.apps.length) {
    firebase.initializeApp({
      apiKey: "AIzaSyCN-LfNHvWpZK9d8wDqKhlPGjgsJa0MscQ",
      authDomain: "alex-project-777.firebaseapp.com",
      projectId: "alex-project-777",
      storageBucket: "alex-project-777.firebasestorage.app",
      messagingSenderId: "990644348112",
      appId: "1:990644348112:web:e1987e4b4b889d5b85ead5"
    });
  }

  if (typeof firebase !== "undefined" && typeof firebase.messaging === "function") {
    const messaging = firebase.messaging();
    fcmCompatInitialized = true;
    messaging.onBackgroundMessage((payload) => {
      // If payload has a top-level notification, FCM SDK/browser displays it automatically
      if (payload && payload.notification && payload.notification.title) {
        return;
      }

      const data = (payload && payload.data) || {};
      const defaults = getCategoryDefaultCopy(data.category);
      const title = data.title || defaults.title;
      const body = data.body || defaults.body;
      const url = data.url || defaults.url;
      const tag = data.tag || `afh-${data.category || "daily"}`;
      if (isDuplicatePushKey(`${tag}:${title}:${body}`)) {
        return;
      }

      const opts = buildSafeNotificationOptions({
        body,
        icon: data.icon || "/icons/icon-192.png",
        badge: "/favicon.png",
        tag,
        url,
        category: data.category,
        actionTitle: data.actionTitle || defaults.actionTitle,
        silent: data.silent === "true"
      });
      return safeShowNotification(title, opts);
    });
  }
} catch {
  // Offline or gstatic CDN unavailable; service worker continues with native PushEvent handling
  fcmCompatInitialized = false;
}

function shouldBypassCache(request, url) {
  if (request.method !== "GET") return true;
  if (request.headers.has("range")) return true;
  if (url.protocol !== "http:" && url.protocol !== "https:") return true;

  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();
  const search = url.search.toLowerCase();

  // Never cache API routes
  if (path.startsWith("/api/")) return true;

  // Never cache Vite dev server modules, preview hosts, or hot-reload assets
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("ais-dev-") ||
    path.startsWith("/@") ||
    path.startsWith("/src/") ||
    path.includes("node_modules") ||
    search.includes("t=") ||
    search.includes("import")
  ) {
    return true;
  }

  // Never cache Firebase Auth / Firestore / Realtime / Identity endpoints
  if (
    host.includes("firestore.googleapis.com") ||
    host.includes("firebaseinstallations.googleapis.com") ||
    host.includes("identitytoolkit.googleapis.com") ||
    host.includes("securetoken.googleapis.com") ||
    host.includes("firebaseio.com") ||
    host.includes("cloudfunctions.net") ||
    host.includes("paystack.co") ||
    host.includes("paystack.com") ||
    host.includes("tawk.to") ||
    host.includes("maps.googleapis.com") ||
    host.includes("maps.gstatic.com")
  ) {
    return true;
  }

  // Never cache signed Storage URLs
  if (
    (host.includes("firebasestorage.googleapis.com") || host.includes("storage.googleapis.com")) &&
    (search.includes("token=") || search.includes("x-goog-signature=") || search.includes("signature="))
  ) {
    return true;
  }

  // Never cache video streams
  if (/\.(mp4|webm|mov|m4v|m3u8)(\?|$)/i.test(path)) return true;

  // Never cache service workers, build manifests, or precache lists in runtime cache
  if (
    path.endsWith("/service-worker.js") ||
    path.endsWith("/sw.js") ||
    path.endsWith("/firebase-messaging-sw.js") ||
    path.endsWith("/manifest.json") ||
    path.endsWith("/offline-precache.json") ||
    path.endsWith("/build-metadata.json")
  ) {
    return true;
  }

  return false;
}

function isHashedStaticAsset(url) {
  const path = url.pathname.toLowerCase();
  return (
    url.origin === self.location.origin &&
    (path.startsWith("/static/") ||
      path.startsWith("/assets/") ||
      /\.(js|mjs|css|woff2?|ttf)$/i.test(path))
  );
}

function isImageOrGif(url) {
  return /\.(png|jpg|jpeg|webp|gif|svg|ico)$/i.test(url.pathname.toLowerCase());
}

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const toDelete = keys.slice(0, keys.length - maxEntries);
    await Promise.all(toDelete.map((req) => cache.delete(req)));
  } catch {
    // Ignore quota trimming errors
  }
}

// Installation: Cache core SPA shell + all built Vite static chunks so app opens completely offline
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(SHELL_CACHE);
      const staticCache = await caches.open(STATIC_CACHE);

      await Promise.allSettled(
        SHELL_ASSETS.map(async (asset) => {
          try {
            const res = await fetch(asset, { cache: "no-cache" });
            if (res && res.ok) {
              await shellCache.put(asset, res.clone());
            }
          } catch {
            // Ignore transient individual asset failure
          }
        })
      );

      // Precache every JS/CSS/font chunk listed in offline-precache.json emitted by Vite
      try {
        const metaRes = await fetch("/offline-precache.json", { cache: "no-store" });
        if (metaRes && metaRes.ok) {
          const data = await metaRes.json();
          const urls = Array.isArray(data?.urls) ? data.urls : [];
          await Promise.allSettled(
            urls.map(async (u) => {
              if (typeof u !== "string" || !u.startsWith("/")) return;
              const isStatic = /\.(js|mjs|css|woff2?|ttf)$/i.test(u);
              const targetCache = isStatic ? staticCache : shellCache;
              const existing = await targetCache.match(u);
              if (existing) return;
              const assetRes = await fetch(u, { cache: "no-cache" });
              const ctype = (assetRes.headers.get("content-type") || "").toLowerCase();
              if (isStatic && ctype.includes("text/html")) return;
              if (assetRes && assetRes.ok && assetRes.status === 200) {
                await targetCache.put(u, assetRes.clone());
              }
            })
          );
        }
      } catch {
        // Dev mode or offline during SW update; core shell already cached
      }
    })()
  );
});

// Activation: Clean obsolete cache generations and claim all clients
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => !VALID_CACHES.includes(name))
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Message handling: SKIP_WAITING and CLEAR_CACHE commands
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING" || (event.data && event.data.type === "SKIP_WAITING")) {
    self.skipWaiting();
  }
  if (event.data === "CLEAR_CACHE" || (event.data && event.data.type === "CLEAR_CACHE")) {
    event.waitUntil(
      caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n))))
    );
  }
});

// Fetch handling: Network-first for HTML navigations, Cache-first for hashed static assets
self.addEventListener("fetch", (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Navigation & index.html requests: network-first, updating cached SPA shell, falling back offline to cached index.html
  if (request.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html") {
    event.respondWith(
      (async () => {
        try {
          const networkRes = await fetch(request, { cache: "no-store" });
          const contentType = (networkRes.headers.get("content-type") || "").toLowerCase();
          if (networkRes && networkRes.ok && contentType.includes("text/html")) {
            const shellCache = await caches.open(SHELL_CACHE);
            shellCache.put("/index.html", networkRes.clone()).catch(() => {});
            shellCache.put("/", networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch {
          const shellCache = await caches.open(SHELL_CACHE);
          const cachedShell =
            (await shellCache.match("/index.html")) ||
            (await shellCache.match("/")) ||
            (await caches.match("/index.html")) ||
            (await caches.match("/"));
          if (cachedShell) return cachedShell;

          const cachedOffline = await caches.match("/offline.html");
          return (
            cachedOffline ||
            new Response("Offline — please reconnect and retry.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" }
            })
          );
        }
      })()
    );
    return;
  }

  if (shouldBypassCache(request, url)) return;

  // Cache-first for hashed JS/CSS/font assets (never cache HTML fallback responses)
  if (isHashedStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          const cachedType = (cached.headers.get("content-type") || "").toLowerCase();
          if (!cachedType.includes("text/html")) return cached;
          cache.delete(request).catch(() => {});
        }
        const networkRes = await fetch(request);
        const contentType = (networkRes.headers.get("content-type") || "").toLowerCase();
        if (networkRes && networkRes.ok && networkRes.status === 200 && !contentType.includes("text/html")) {
          cache.put(request, networkRes.clone()).catch(() => {});
        }
        return networkRes;
      })
    );
    return;
  }

  // Stale-while-revalidate for images and GIFs (capped at MAX_MEDIA_ENTRIES, never cache HTML fallback)
  if (isImageOrGif(url)) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const validCached =
          cached && !(cached.headers.get("content-type") || "").toLowerCase().includes("text/html")
            ? cached
            : null;
        if (cached && !validCached) {
          cache.delete(request).catch(() => {});
        }
        const fetchPromise = fetch(request)
          .then((networkRes) => {
            const contentType = (networkRes.headers.get("content-type") || "").toLowerCase();
            if (
              networkRes &&
              networkRes.ok &&
              !contentType.includes("text/html") &&
              (networkRes.type === "basic" || networkRes.type === "cors")
            ) {
              cache
                .put(request, networkRes.clone())
                .then(() => trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES))
                .catch(() => {});
            }
            return networkRes;
          })
          .catch(() => validCached);
        return validCached || fetchPromise;
      })
    );
  }
});

// Push Notification Event Listener for background alerts & offline-FCM fallback
self.addEventListener("push", (event) => {
  let raw = null;
  if (event.data) {
    try {
      raw = event.data.json();
    } catch {
      raw = { body: event.data.text() };
    }
  }

  // If Firebase Messaging compat SDK initialized cleanly and this payload contains an FCM notification block
  // (or FCM data handled by onBackgroundMessage), avoid displaying a duplicate second system notification.
  if (fcmCompatInitialized && raw && (raw.notification?.title || raw.fcmMessageId || raw.from)) {
    if (raw.notification?.title) {
      return;
    }
    if (raw.data && !raw.notification) {
      // onBackgroundMessage handles FCM data-only payloads when fcmCompatInitialized === true
      return;
    }
  }

  const dataBlock = (raw && raw.data) || {};
  const notifBlock = (raw && raw.notification) || {};
  const category = dataBlock.category || (raw && raw.category) || "workout";
  const defaults = getCategoryDefaultCopy(category);

  const title = notifBlock.title || dataBlock.title || (raw && raw.title) || defaults.title;
  const body = notifBlock.body || dataBlock.body || (raw && raw.body) || defaults.body;
  const url = dataBlock.url || (raw && raw.url) || defaults.url;
  const tag = dataBlock.tag || (raw && raw.tag) || `afh-${category}`;

  if (isDuplicatePushKey(`${tag}:${title}:${body}`)) {
    return;
  }

  const notificationOptions = buildSafeNotificationOptions({
    body,
    icon: notifBlock.icon || dataBlock.icon || "/icons/icon-192.png",
    badge: "/favicon.png",
    tag,
    url,
    category,
    actionTitle: dataBlock.actionTitle || defaults.actionTitle,
    silent: dataBlock.silent === "true"
  });

  event.waitUntil(safeShowNotification(title, notificationOptions));
});

// Notification Click Event Listener: focus existing SPA window without destructive reload or open target URL
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  if (event.action === "dismiss") {
    return;
  }

  const rawData = event.notification.data || {};
  const fcmMsgData = (rawData.FCM_MSG && rawData.FCM_MSG.data) || {};
  const targetUrl =
    rawData.url || fcmMsgData.url || "/?source=pwa";
  const category = rawData.category || fcmMsgData.category || "";

  let resolvedUrl = "/";
  try {
    resolvedUrl = new URL(targetUrl, self.location.origin).href;
  } catch (_) {
    resolvedUrl = self.location.origin + "/";
  }

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // Check if an application window is already open; navigate via postMessage to preserve auth & in-memory state
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.postMessage({
            type: "ALEXFIT_NOTIFICATION_CLICKED",
            url: targetUrl,
            category
          });
          return client.focus();
        }
      }
      // Cold start: no window is open yet
      if (clients.openWindow) {
        return clients.openWindow(resolvedUrl);
      }
    })
  );
});
