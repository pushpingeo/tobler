// Cross-origin isolation for the report and briefing pages, so the briefing's voice can use several threads.
//
// Threads in WebAssembly need SharedArrayBuffer, which a browser only gives a "cross-origin isolated" page: one served
// with Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp. GitHub Pages can't set
// headers, so this service worker adds them on the way in. It touches only:
//   - navigations to report.html and video.html (COOP + COEP), and
//   - the voice's own worker scripts (COEP, which Firefox needs on a worker inside an isolated page).
// Every other request is left alone: the service worker doesn't answer it, so it goes to the network as before.
// js/isolate.js registers this, and unregisters it when CONFIG.isolate is false.
const PAGES = /\/(report|video)(\.html)?$/; // asktobler.com drops ".html" from the address (Rob's Chrome, 3 Dec night)
const WORKERS = /\/js\/(voiceworker\.js|vendor\/ort-[\d.]+\/ort-wasm-simd-threaded\.mjs)$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function withHeaders(request, headers) {
  const res = await fetch(request);
  // Opaque, redirected or error responses go through as they are.
  if (res.type !== "basic" || res.status === 0) return res;
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(headers)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  if (r.mode === "navigate" && PAGES.test(u.pathname)) {
    e.respondWith(withHeaders(r, { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" }));
  } else if (r.destination === "worker" && WORKERS.test(u.pathname)) {
    e.respondWith(withHeaders(r, { "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin" }));
  }
});
