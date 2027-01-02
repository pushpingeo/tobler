// Arriving from the landing page (about.html, 2 Jan): the words typed there are sent here as if typed here, once; and its
// Sign in link (app#signin) opens the sign-in box. The words come in a note in this browser, never in the address: a link
// could otherwise make someone's Tobler act on words they never typed, and sessionStorage doesn't survive the move into
// an isolated page.
import { store, $ } from "./state.js";
import { projectSettled } from "./projects.js";
import { drawReady } from "./places.js";
import { accountKnown, openSignIn } from "./account.js";
import { send } from "./chat.js";

const FRESH_MS = 2 * 60e3, WAIT_MS = 30e3;

/** The words left by the landing page, taken once: null if there are none, they're old, or they can't be read. */
export function takeWords(now = Date.now(), kept = store) {
  const raw = kept.get("ask");
  if (!raw) return null;
  kept.set("ask", null);
  try {
    const { at, words } = JSON.parse(raw);
    return typeof words === "string" && words.trim() && now - at >= 0 && now - at < FRESH_MS ? words.trim().slice(0, 2000) : null;
  } catch { return null; }
}

export function initArrive() {
  if (location.hash === "#signin") { history.replaceState(history.state, "", location.pathname + location.search); openSignIn(); }
  const words = takeWords();
  if (!words) return;
  const t0 = Date.now();
  const go = () => {
    if (drawReady() && accountKnown() && projectSettled()) { send(words); return; }
    if (Date.now() - t0 > WAIT_MS) { // the map never came: the words wait in the box instead
      const say = $("say");
      if (!say.value) { say.value = words; say.dispatchEvent(new Event("input")); }
      return;
    }
    setTimeout(go, 100);
  };
  go();
}
