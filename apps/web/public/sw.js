// Kismet service worker (F10). Does two things only: shows a web push, and opens the right page when it is tapped.
// It caches nothing and never intercepts a request, so pages and data are always the live ones.
// The push body is { title, body, url } from lib/alerts-server.ts: plain text, no prices in cents.
// Only same-origin pages: "//host", "/\t/host" and absolute URLs on another origin all
// resolve off-site, so anything that doesn't resolve to our own origin opens "/".
function safePath(u) {
  if (typeof u !== "string") return "/";
  try {
    const r = new URL(u, self.location.origin);
    return r.origin === self.location.origin ? r.pathname + r.search + r.hash : "/";
  } catch {
    return "/";
  }
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* not JSON: show the generic text below */ }
  const title = typeof data.title === "string" && data.title ? data.title : "Kismet alert";
  const url = data.url === undefined ? "/alerts?tab=inbox" : safePath(data.url);
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof data.body === "string" ? data.body : "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safePath((event.notification.data && event.notification.data.url) || "/alerts?tab=inbox");
  event.waitUntil((async () => {
    // Only a page this worker controls can be sent to another address: navigate() refuses any other. With those counted in, a tap brought
    // an old Kismet page to the front and stayed on it, and the alert's own bet never opened (Dec 28).
    const w = (await self.clients.matchAll({ type: "window" })).find((c) => "focus" in c && "navigate" in c);
    if (!w) return void (await self.clients.openWindow(url));
    await w.focus();
    await w.navigate(url);
  })());
});
