// Retired (5 Dec 2026). This service worker used to make the report and briefing pages cross-origin isolated on GitHub
// Pages, so the voice could use threads. tobler-web now sends real headers (web/_headers), and the pages no longer
// register it. Browsers that still hold the old one fetch this file at their next visit, install it, and it removes
// itself: it answers no requests, unregisters, and reloads nothing. Keep it served until old registrations have had
// time to go (decisions, 5 Dec); then it can be deleted, with Rob's go.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.registration.unregister()));
