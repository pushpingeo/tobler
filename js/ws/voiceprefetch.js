// The briefing's voice, fetched ahead (3 Dec): once the workspace has settled, a desktop downloads the 93 MB voice
// model into the browser's cache in a background thread, so the first briefing doesn't start with the download.
// Nothing is voiced here and nothing on the page changes; js/voiceclient.js says when it's skipped (phone, data saver,
// voice off, already cached).
import { prefetchVoice } from "../voiceclient.js";

const SETTLE_MS = 15000; // after load: the map, the atlas and the first questions get the network first

export function initVoicePrefetch() {
  window.__voicePrefetch = { state: "waiting" };
  const go = () => {
    window.__voicePrefetch = { state: "running" };
    prefetchVoice({ onState: (p) => { window.__voicePrefetch = { state: "running", ...p }; } })
      .then((r) => { window.__voicePrefetch = { state: "done", ...r }; });
  };
  const idle = (fn) => (globalThis.requestIdleCallback ? requestIdleCallback(fn, { timeout: 10000 }) : setTimeout(fn, 0));
  const when = () => setTimeout(() => idle(go), Number(new URLSearchParams(location.search).get("prefetchAfter")) || SETTLE_MS);
  if (document.readyState === "complete") when(); else addEventListener("load", when, { once: true });
}
