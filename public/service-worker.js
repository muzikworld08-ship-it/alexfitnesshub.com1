// ALEX FITNESS HUB Service Worker
// Version: afh-sw-v7.0.0

const CACHE_VERSION = "v7";
const SHELL_CACHE = `afh-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `afh-static-${CACHE_VERSION}`;
const MEDIA_CACHE = `afh-media-${CACHE_VERSION}`;
const VALID_CACHES = [SHELL_CACHE, STATIC_CACHE, MEDIA_CACHE];
const MAX_MEDIA_ENTRIES = 200;

const SHELL_ASSETS = [
  "/offline.html",
  "/manifest.json",
  "/favicon.png",
  "/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

function shouldBypassCache(request, url) {
  if (request.method !== "GET") return true;
  if (request.headers.has("range")) return true;
  if (url.protocol !== "http:" && url.protocol !== "https:") return true;

  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();
  const search = url.search.toLowerCase();

  // Never cache API routes
  if (path.startsWith("/api/")) return true;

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
    host.includes("tawk.to")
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

  // Never cache service worker or manifest
  if (
    path.endsWith("/service-worker.js") ||
    path.endsWith("/sw.js") ||
    path.endsWith("/firebase-messaging-sw.js") ||
    path.endsWith("/manifest.json")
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

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.allSettled(
        SHELL_ASSETS.map((asset) =>
          fetch(asset, { cache: "no-cache" }).then((res) => {
            if (res && res.ok) return cache.put(asset, res);
          })
        )
      )
    )
  );
});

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

self.addEventListener("fetch", (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Navigation & index.html requests: always network-first, fallback to offline.html
  if (request.mode === "navigate" || url.pathname === "/" || url.pathname === "/index.html") {
    event.respondWith(
      fetch(request, { cache: "no-store" })
        .catch(async () => {
          const cachedOffline = await caches.match("/offline.html");
          return (
            cachedOffline ||
            new Response("Offline — please reconnect and retry.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" }
            })
          );
        })
    );
    return;
  }

  if (shouldBypassCache(request, url)) return;

  // Cache-first for hashed JS/CSS/font assets
  if (isHashedStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const networkRes = await fetch(request);
        if (networkRes && networkRes.ok && networkRes.status === 200) {
          cache.put(request, networkRes.clone()).catch(() => {});
        }
        return networkRes;
      })
    );
    return;
  }

  // Stale-while-revalidate for images and GIFs (capped at 200 entries)
  if (isImageOrGif(url)) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((networkRes) => {
            if (networkRes && networkRes.ok && (networkRes.type === "basic" || networkRes.type === "cors")) {
              cache
                .put(request, networkRes.clone())
                .then(() => trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES))
                .catch(() => {});
            }
            return networkRes;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});

// Push Notification Event Listener for background alerts
self.addEventListener("push", (event) => {
  let data = {
    title: "AlexFitnessHub Workout Reminder",
    body: "Time for your scheduled workout session! Let's crush today's training.",
    icon: "/icons/icon-192.png",
    badge: "/favicon.png",
    tag: "alexfit-workout-reminder",
    data: { url: "/?view=challenges&source=push" }
  };

  if (event.data) {
    try {
      data = Object.assign(data, event.data.json());
    } catch {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || "/icons/icon-192.png",
    badge: data.badge || "/favicon.png",
    tag: data.tag || "alexfit-workout-reminder",
    data: data.data || { url: "/?view=challenges&source=push" },
    vibrate: [200, 100, 200],
    requireInteraction: false,
    actions: [
      { action: "start", title: "Start Workout" },
      { action: "dismiss", title: "Dismiss" }
    ]
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

// Notification Click Event Listener
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  if (event.action === "dismiss") {
    return;
  }

  const targetUrl = (event.notification.data && event.notification.data.url) || "/?source=pwa";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.postMessage({
            type: "ALEXFIT_NOTIFICATION_CLICKED",
            url: targetUrl
          });
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
