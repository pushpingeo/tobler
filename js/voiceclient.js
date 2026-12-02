// The briefing's voice, page side: text to phonemes here (js/g2p.js), phonemes to audio in a worker
// (js/voiceworker.js, Kokoro through the vendored onnxruntime). Clips are kept in the browser (IndexedDB) by voice and
// phonemes, so a briefing voiced once, on the report page or an earlier visit, plays at once the next time.
//
// Everything degrades to silence with captions: no voice folder set, a browser without workers or WebAssembly, a
// network that blocks data.asktobler.com, a checksum that doesn't match. `state` and `reason` say which.
import { CONFIG } from "./config.js";
import { createG2P } from "./g2p.js";

const DB = "tobler-voice", STORE = "clips";
const WORKER = import.meta.resolve("./voiceworker.js");
const KOKORO = import.meta.resolve("./kokoro.js");
const ORT = new URL("./vendor/ort-1.31.1/ort.wasm.min.mjs", import.meta.url).href;
const WASM = new URL("./vendor/ort-1.31.1/", import.meta.url).href;

export const VOICES = CONFIG.voices;
export const voiceOn = () => !!CONFIG.voiceBase;
// Whether this browser can run the voice at all (not whether the model can be reached).
export const voiceSupported = () => typeof Worker !== "undefined" && typeof WebAssembly !== "undefined" && !!globalThis.crypto?.subtle && typeof indexedDB !== "undefined";
// A phone or tablet asks before a 93 MB download; a desktop fetches it in the background (Rob, 2 Dec night).
export const asksFirst = () => !!globalThis.matchMedia?.("(pointer: coarse)").matches;
export const MODEL_MB = 93;

// ---- The clip store ----
let dbp = null;
const db = () => (dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}));
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(STORE, mode), req = fn(t.objectStore(STORE)); t.oncomplete = () => ok(req?.result); t.onerror = () => no(t.error); }); };
const clipKey = (voice, phonemes) => `${CONFIG.voiceBase}|${voice}|${phonemes}`;
const getClip = (voice, phonemes) => tx("readonly", (s) => s.get(clipKey(voice, phonemes))).catch(() => null);
const putClip = (voice, phonemes, clip) => tx("readwrite", (s) => s.put(clip, clipKey(voice, phonemes))).catch(() => {});

// ---- The voice ----
// get(path) fetches one of Tobler's own files through the page's version stamps. onState is told of every change:
// { state: "off" | "loading" | "ready" | "failed", loaded, total, reason, speed }.
export function createVoice({ get, onState = () => {} } = {}) {
  let worker = null, g2p = null, ready = null, n = 0;
  const waiting = new Map();
  const st = { state: "off", loaded: 0, total: 0, reason: "", speed: null, timed: [0, 0] };
  const set = (x) => { Object.assign(st, x); onState({ ...st }); };

  async function words() {
    if (g2p) return g2p;
    const [dict, lex] = await Promise.all([get("data/voice/en-gb.json").then((r) => r.json()), get("catalogue/lexicon.json").then((r) => r.json())]);
    return (g2p = createG2P(dict, lex));
  }
  // Start the voice: words, then the model (from the cache, or downloaded with progress). Safe to call twice.
  function load() {
    if (ready) return ready;
    if (!voiceOn()) { set({ state: "failed", reason: "The voice is switched off." }); return (ready = Promise.reject(new Error(st.reason))); }
    if (!voiceSupported()) { set({ state: "failed", reason: "This browser can't run the voice." }); return (ready = Promise.reject(new Error(st.reason))); }
    set({ state: "loading" });
    ready = (async () => {
      await words();
      worker = new Worker(WORKER, { type: "module" });
      await new Promise((ok, no) => {
        worker.onmessage = (e) => {
          const m = e.data;
          if (m.type === "progress") set({ loaded: m.loaded, total: m.total });
          else if (m.type === "ready") { set({ state: "ready", threads: m.threads, cached: m.cached }); ok(); }
          else if (m.type === "clip") { const w = waiting.get(m.id); waiting.delete(m.id); w?.ok(m); }
          else if (m.type === "error") { if (m.id != null) { const w = waiting.get(m.id); waiting.delete(m.id); w?.no(new Error(m.message)); } else no(new Error(m.message)); }
        };
        worker.onerror = (e) => no(new Error(e.message || "the voice worker didn't start"));
        worker.postMessage({ type: "init", kokoro: KOKORO, ort: ORT, wasm: WASM, base: CONFIG.voiceBase, voices: Object.values(VOICES).map((v) => v.id) });
      });
    })().catch((e) => {
      const msg = String(e.message || e);
      // A blocked or offline host shows as a failed fetch; say it the way a person would meet it.
      const reason = /fetch|network|load failed|NetworkError|CORS/i.test(msg) ? "The voice couldn't be downloaded from data.asktobler.com (offline, or blocked on this network)." : `The voice didn't start: ${msg}`;
      set({ state: "failed", reason });
      worker?.terminate(); worker = null;
      throw new Error(reason);
    });
    return ready;
  }
  // Whether the voice's folder answers at all: its small manifest, within a few seconds. A blocked or offline host is
  // known before anything plays, so the briefing starts silent rather than changing its timing mid-way.
  async function reachable(ms = 6000) {
    if (!voiceOn() || !voiceSupported()) return false;
    try {
      const r = await Promise.race([fetch(new URL("manifest.json", CONFIG.voiceBase), { mode: "cors" }), new Promise((_, no) => setTimeout(() => no(new Error("timed out")), ms))]);
      if (!r.ok) throw new Error(`${r.status}`);
      return true;
    } catch {
      set({ state: "failed", reason: "The voice couldn't be downloaded from data.asktobler.com (offline, or blocked on this network)." });
      return false;
    }
  }
  // Phonemes for a sentence, without loading the model (tests and the speed line use it too).
  const phonemes = async (text) => (await words()).g2p(text);
  // A sentence in a voice ("lily" or "daniel"): from the store if it's been said before, else voiced now.
  async function say(text, voiceKey = "lily") {
    const voice = VOICES[voiceKey]?.id || voiceKey;
    const { phonemes: ps, unknown } = await phonemes(text);
    const hit = await getClip(voice, ps);
    if (hit?.audio) return { ...hit, phonemes: ps, unknown, cached: true };
    await load();
    const id = ++n;
    const m = await new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ type: "say", id, phonemes: ps, voice }); });
    st.timed[0] += m.took; st.timed[1] += m.seconds;
    set({ speed: st.timed[0] / st.timed[1] });
    const clip = { audio: m.audio, seconds: m.seconds };
    await putClip(voice, ps, clip);
    return { ...clip, phonemes: ps, unknown, took: m.took, cached: false };
  }
  // A sentence's clip if it's already in the store, else null (no voicing, no model).
  async function peek(text, voiceKey = "lily") { const { phonemes: ps } = await phonemes(text); const c = await getClip(VOICES[voiceKey]?.id || voiceKey, ps); return c?.audio ? c : null; }
  const stop = () => { worker?.terminate(); worker = null; ready = null; for (const w of waiting.values()) w.no(new Error("stopped")); waiting.clear(); };
  return { load, say, peek, reachable, phonemes, stop, status: () => ({ ...st }) };
}
