// Runs a browser check in WebKit (Safari's engine) instead of Chrome, without touching the check:
//   node --import ./scripts/as-webkit.mjs --import ./scripts/route-local.mjs scripts/browser-x.mjs
// Import it before route-local.mjs, so route-local wraps WebKit's launch. Chrome's executable path and command-line
// flags are dropped (WebKit has neither). Playwright's WebKit is close to Safari, not Safari: it has no Safari
// extensions, Intelligent Tracking Prevention or iOS memory limits, so a pass here is not a pass on an iPhone (4 Dec).
// Playwright's WebKit doesn't route requests from a page a service worker controls: they go to the real network
// (enhancements 21, 4 Dec, when coi-sw.js controlled report.html and video.html; retired 5 Dec, so those pages are
// routed again). browser-voice-speed still points the page at a local stand-in for tobler-api.
// The workspace can't download WebKit (Playwright's hosts are blocked), so this runs in .github/workflows/browser-webkit.yml.
import { chromium, webkit } from "playwright-core";

chromium.launch = async (opts = {}) => {
  const { executablePath, args, ...rest } = opts; // Chrome's own
  return webkit.launch(rest);
};
chromium.name = () => "webkit";
