// Keeps Jugnu opening without a connection. Pages and files: network first, the saved copy when offline.
const CACHE = "jugnu-v1";
const FILES = ["./", "index.html", "styles.css", "config.js", "data.js", "logic.js", "app.js", "vendor/supabase.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/favicon.png",
  "fonts/InstrumentSerif-Italic.ttf", "fonts/InstrumentSerif-Regular.ttf", "fonts/InstrumentSans-Regular.ttf",
  "fonts/InstrumentSans-Medium.ttf", "fonts/InstrumentSans-SemiBold.ttf", "fonts/IndieFlower-Regular.ttf"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // sign-in and saving go straight to Supabase
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || caches.match("index.html")))
  );
});
