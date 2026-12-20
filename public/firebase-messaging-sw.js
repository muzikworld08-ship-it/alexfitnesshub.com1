/* eslint-disable no-undef */
// AlexFitnessHub — Firebase Cloud Messaging Background Service Worker
// Scope: /firebase-cloud-messaging-push-scope (kept isolated from /service-worker.js)

importScripts("https://www.gstatic.com/firebasejs/11.0.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.0.2/firebase-messaging-compat.js");

try {
  firebase.initializeApp({
    apiKey: "AIzaSyCN-LfNHvWpZK9d8wDqKhlPGjgsJa0MscQ",
    authDomain: "alex-project-777.firebaseapp.com",
    projectId: "alex-project-777",
    storageBucket: "alex-project-777.firebasestorage.app",
    messagingSenderId: "990644348112",
    appId: "1:990644348112:web:e1987e4b4b889d5b85ead5"
  });

  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const title =
      (payload && payload.notification && payload.notification.title) ||
      (payload && payload.data && payload.data.title) ||
      "AlexFitnessHub";
    const body =
      (payload && payload.notification && payload.notification.body) ||
      (payload && payload.data && payload.data.body) ||
      "You have a new update ready.";
    const url = (payload && payload.data && payload.data.url) || "/";

    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: (payload && payload.data && payload.data.tag) || "afh-daily",
      data: { url }
    });
  });
} catch (err) {
  // Messaging init skipped safely on unsupported contexts
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || "/";

  let resolvedUrl = "/";
  try {
    resolvedUrl = new URL(targetUrl, self.location.origin).href;
  } catch (_) {
    resolvedUrl = self.location.origin + "/";
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.focus();
          if ("navigate" in client && client.url !== resolvedUrl) {
            return client.navigate(resolvedUrl);
          }
          return undefined;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(resolvedUrl);
      }
      return undefined;
    })
  );
});
