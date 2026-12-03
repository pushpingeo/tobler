// Cross-origin isolation for the report and briefing pages (3 Dec), so the voice can run on several threads.
// Imported first by js/reportpage.js and js/videopage.js. On the first visit it registers coi-sw.js and reloads once;
// after that the service worker serves those two pages with the headers and nothing reloads. If the browser still
// isn't isolated after the reload (or has no service workers), the page carries on with one thread, as before.
// ?isolate=0 skips it for one visit; CONFIG.isolate = false removes the service worker everywhere.
import { CONFIG } from "./config.js";

const TRIED = "tobler-isolate-tried";

// What to do, from the facts. Kept pure so the tests can walk every case.
export function isolationPlan({ isolateOn, voiceOn, sw, secure, isolated, skip, tried }) {
  if (!sw || !secure) return "none";
  if (!isolateOn) return "unregister";
  if (isolated) return "keep";
  if (!voiceOn || skip || tried) return "none";
  return "register-reload";
}

async function run() {
  const nav = globalThis.navigator, sess = globalThis.sessionStorage;
  let tried = false;
  try { tried = sess?.getItem(TRIED) === location.pathname; } catch { /* no storage */ }
  const plan = isolationPlan({
    isolateOn: CONFIG.isolate !== false,
    voiceOn: !!CONFIG.voiceBase && (() => { try { return localStorage.getItem("tobler.voice") !== "off"; } catch { return true; } })(),
    sw: !!nav?.serviceWorker, secure: !!globalThis.isSecureContext, isolated: !!globalThis.crossOriginIsolated,
    skip: new URLSearchParams(location.search).get("isolate") === "0", tried,
  });
  const url = new URL("../coi-sw.js", import.meta.url).href.replace(/\?.*$/, "");
  const scope = new URL("../", import.meta.url).href;
  if (plan === "unregister") {
    for (const r of await nav.serviceWorker.getRegistrations().catch(() => [])) if (r.active?.scriptURL?.startsWith(url)) await r.unregister().catch(() => {});
    return { isolated: !!globalThis.crossOriginIsolated, plan };
  }
  if (plan === "keep") { nav.serviceWorker.register(url, { scope }).catch(() => {}); return { isolated: true, plan }; }
  if (plan !== "register-reload") return { isolated: false, plan };
  try {
    await nav.serviceWorker.register(url, { scope });
    // Wait (briefly) for it to take charge of this page; then reload so this page comes through it with the headers.
    const ok = await Promise.race([
      new Promise((res) => { if (nav.serviceWorker.controller) res(true); else nav.serviceWorker.addEventListener("controllerchange", () => res(true), { once: true }); }),
      new Promise((res) => setTimeout(() => res(false), 4000)),
    ]);
    if (!ok) return { isolated: false, plan: "no-controller" };
    try { sess?.setItem(TRIED, location.pathname); } catch { /* no storage: the controller check still stops a loop */ }
    location.reload();
    return new Promise(() => {}); // the page is going; nothing else should start
  } catch (e) {
    return { isolated: false, plan: "failed", reason: String(e.message || e) };
  }
}

export const isolation = await run().catch((e) => ({ isolated: false, plan: "failed", reason: String(e.message || e) }));
