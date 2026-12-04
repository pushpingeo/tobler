// Runs a browser check in WebKit (Safari's engine) instead of Chrome, without touching the check:
//   node --import ./scripts/as-webkit.mjs --import ./scripts/route-local.mjs scripts/browser-x.mjs
// Import it before route-local.mjs, so route-local wraps WebKit's launch. Chrome's executable path and command-line
// flags are dropped (WebKit has neither). Playwright's WebKit is close to Safari, not Safari: it has no Safari
// extensions, Intelligent Tracking Prevention or iOS memory limits, so a pass here is not a pass on an iPhone (4 Dec).
// Playwright's WebKit doesn't route requests from a page a service worker controls (report.html and video.html,
// coi-sw.js): they go to the real network, so a check that fakes tobler-api by routing sees the real Worker refuse a
// localhost origin (enhancements 21, 4 Dec). browser-voice-speed points the page at a local stand-in instead.
// The workspace can't download WebKit (Playwright's hosts are blocked), so this runs in .github/workflows/browser-webkit.yml.
import { chromium, webkit } from "playwright-core";

chromium.launch = async (opts = {}) => {
  const { executablePath, args, ...rest } = opts; // Chrome's own
  return webkit.launch(rest);
};
chromium.name = () => "webkit";
