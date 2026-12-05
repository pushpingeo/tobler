// Copy a run's link (B5, 5 Dec 2026): the run card's Copy link and the report bar's. On tobler-web (asktobler.com and
// workers.dev) the run's code is stored (js/storedruns.js, kept 90 days) and the short link is copied; anywhere else,
// if the store fails, or if the run holds anything from a secured service, the long link is copied as before.
//
// Browsers refuse the clipboard once a click has turned into a wait (Rob, 20 Nov), and storing is a wait. So the
// clipboard is written inside the click with a ClipboardItem whose text is a promise (Chrome, Edge, Safari, recent
// Firefox), and the older ways are tried after, with the caller showing the link to copy by hand as the last resort.
import { decodeRun } from "./share.js";
import { storesRuns, holdsSecured, storeCode, shortLink } from "./storedruns.js";

// Copy text: the clipboard API, then the older copy command; "shown" means the caller must show it to copy by hand.
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return "copied"; } catch { /* refused: try the older way */ }
  const box = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
  box.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  document.body.append(box); box.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  box.remove();
  return ok ? "copied" : "shown";
}

// The link to copy: short if the run could be stored, else the long one and why. record: the run if the caller has it
// whole (the run card); otherwise the code is read back to check it.
export async function linkFor(longLink, code, { record = null, store = storeCode, loc = globalThis.location } = {}) {
  if (!storesRuns(loc)) return { link: longLink, stored: false, why: "elsewhere" };
  try {
    if (holdsSecured(record || await decodeRun(code))) return { link: longLink, stored: false, why: "secured" };
    const id = await store(code);
    return { link: shortLink(longLink, id), stored: true, id };
  } catch (e) { return { link: longLink, stored: false, why: "failed", error: e.message }; }
}

// Call straight from the click. Resolves to { how: "copied" | "shown", link, stored, why? }.
export async function copyRunLink(longLink, code, opts = {}) {
  const settled = linkFor(longLink, code, opts);
  if (storesRuns(opts.loc || globalThis.location) && navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    try {
      const item = new ClipboardItem({ "text/plain": settled.then((r) => new Blob([r.link], { type: "text/plain" })) });
      await navigator.clipboard.write([item]);
      return { how: "copied", ...(await settled) };
    } catch { /* refused or not supported with a promise: the older ways below */ }
  }
  const r = await settled;
  return { how: await copyText(r.link), ...r };
}
