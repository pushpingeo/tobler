// The briefing's voice, page side: text to phonemes here (js/g2p.js), phonemes to audio in a worker
// (js/voiceworker.js, Kokoro through the vendored onnxruntime). Clips are kept in the browser (IndexedDB) by voice and
// phonemes, so a briefing voiced once, on the report page or an earlier visit, plays at once the next time.
//
// Everything degrades to silence with captions: no voice folder set, a browser without workers or WebAssembly, a
// network that blocks the voice's files, a checksum that doesn't match. `state` and `reason` say which.
import { CONFIG } from "./config.js";
import { VOICE } from "./voicefiles.js";
import { createG2P } from "./g2p.js";

const DB = "tobler-voice", STORE = "clips";
const WORKER = import.meta.resolve("./voiceworker.js");
const KOKORO = import.meta.resolve("./kokoro.js");
const ORT = new URL("./vendor/ort-1.31.1/ort.wasm.min.mjs", import.meta.url).href;
const WASM = new URL("./vendor/ort-1.31.1/", import.meta.url).href;

export const VOICES = CONFIG.voices;
export const voiceOn = () => !!CONFIG.voiceBase;
// The host the voice's files come from, named when they can't be reached (Tobler's own site on tobler-web, since 16 Dec).
const voiceHost = () => { try { return new URL(CONFIG.voiceBase).host; } catch { return "Tobler's site"; } };
// Whether this browser can run the voice at all (not whether the model can be reached).
export const voiceSupported = () => typeof Worker !== "undefined" && typeof WebAssembly !== "undefined" && !!globalThis.crypto?.subtle && typeof indexedDB !== "undefined";
// A phone or tablet asks before a 93 MB download; a desktop fetches it in the background (Rob, 2 Dec night).
const coarse = () => !!globalThis.matchMedia?.("(pointer: coarse)").matches;
const autoVoice = () => { try { return localStorage.getItem("tobler.voice-auto") === "1"; } catch { return false; } };
// The voice waits to be asked (Rob, 4 Dec: everywhere, CONFIG.voiceByChoice; before, on a phone only).
export const byChoice = () => CONFIG.voiceByChoice !== false && !autoVoice();
export const asksFirst = () => byChoice() || coarse();
export { modelCachedHere as modelCached };
export const MODEL_MB = 93;
// Threads for the voice: up to four, only on a cross-origin-isolated page (one otherwise, as on GitHub Pages).
// Safari (and every iOS browser, which is Safari underneath) gets one thread: on Rob's Mac (3 Dec night) the threaded
// start hung there without an error. Threads stay where they've been seen to work.
export const isWebKit = (ua = globalThis.navigator?.userAgent || "") => /iPad|iPhone|iPod/.test(ua) || (/Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|Android/.test(ua));
export const threadsWanted = () => (globalThis.crossOriginIsolated && !isWebKit() ? Math.max(1, Math.min(4, globalThis.navigator?.hardwareConcurrency || 1)) : 1);
// How long the voice may take before it's taken as stuck (3 Dec night). A WebAssembly runtime whose threads can't
// start waits for them forever rather than failing, so a hang is caught by time: the model's start after its files are
// in hand, and the first sentence after that. A stuck threaded start tries once more on one thread; a stuck single
// thread gives up, and the briefing plays silent with captions and says so.
export const START_SECONDS = () => CONFIG.voiceStartSeconds ?? 60;
export const FIRST_CLIP_SECONDS = () => CONFIG.voiceFirstClipSeconds ?? 120;
const STUCK = "The voice stopped responding in this browser";
const timeout = (sec, what) => { let t; const p = new Promise((_, no) => { t = setTimeout(() => no(new Error(`${STUCK} (${what} took over ${sec} s).`)), sec * 1000); }); p.cancel = () => clearTimeout(t); return p; };

// ---- How long is left ----
// The voice speaks about 2.36 words a second (measured in the voice-samples Action, 2 Dec). `speed` is seconds of work
// per second of speech on this device (from the clips made so far). Seconds of work left, or null before there's a
// measure.
export const WORDS_PER_SECOND = 2.36;
export function secondsLeft(sentences, { speed } = {}) {
  if (!speed || !Number.isFinite(speed)) return null;
  const words = sentences.reduce((a, x) => a + String(x).split(/\s+/).filter(Boolean).length, 0);
  return (words / WORDS_PER_SECOND) * speed;
}
// Words for it, rounded the way a person would say them; never more precise than a measure from a few clips.
export function leftWords(sec) {
  if (sec == null) return "";
  if (sec < 45) return "under a minute left";
  const min = Math.round(sec / 60);
  return min <= 1 ? "about a minute left" : `about ${min} min left`;
}

// ---- The workspace's prefetch (3 Dec) ----
// Download and check the model into the browser's cache, with no model started, so a later report or briefing finds it
// there. A desktop only (a phone asks first, as before), not when the browser asks to save data or the voice is off.
// Resolves to { fetched, cached } or { skipped: why }.
export function prefetchPlan({ on, supported, coarse, saveData, voice, connection, choice = false }) {
  if (!on) return "off";
  if (!supported) return "unsupported";
  if (voice === "off") return "voice off";
  if (choice) return "by choice";
  if (coarse) return "phone";
  if (saveData || /(^|-)2g$/.test(connection || "")) return "saving data";
  return "go";
}
export function prefetchVoice({ onState = () => {} } = {}) {
  const plan = prefetchPlan({ on: voiceOn() && CONFIG.prefetchVoice !== false, supported: voiceSupported(), coarse: coarse(), choice: byChoice(), saveData: !!globalThis.navigator?.connection?.saveData, voice: (() => { try { return localStorage.getItem("tobler.voice"); } catch { return null; } })(), connection: globalThis.navigator?.connection?.effectiveType });
  if (plan !== "go") return Promise.resolve({ skipped: plan });
  return modelCached().then((hit) => (hit ? { skipped: "already cached" } : fetchAll(onState)));
}
// Whether the model file is already in the worker's cache (the same Cache Storage, read from the page).
const modelCachedHere = () => modelCached();
const modelCached = () => (globalThis.caches ? caches.open("tobler-voice").then((c) => c.match(new URL("onnx/model_quantized.onnx", CONFIG.voiceBase).href)).then((r) => !!r).catch(() => false) : Promise.resolve(false));
function fetchAll(onState) {
  const w = new Worker(WORKER, { type: "module" });
  return new Promise((ok) => {
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") onState({ loaded: m.loaded, total: m.total });
      else if (m.type === "fetched") { w.terminate(); ok({ fetched: true, cached: m.cached, ...(m.cacheError ? { cacheError: m.cacheError } : {}), ...(m.storage ? { storage: m.storage } : {}) }); }
      else if (m.type === "error") { w.terminate(); ok({ skipped: "failed", reason: m.message }); }
    };
    w.onerror = (e) => { w.terminate(); ok({ skipped: "failed", reason: e.message || "the voice worker didn't start" }); };
    w.postMessage({ type: "fetch", kokoro: KOKORO, base: CONFIG.voiceBase, files: VOICE.files, voices: Object.values(VOICES).map((v) => v.id) });
  });
}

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
  // Several threads when the page is cross-origin isolated (tobler-web's headers, web/_headers); if the threaded start fails, once more
  // on one thread, which is how it ran before 3 Dec.
  let forced = null; // 1 once a threaded voice has hung: the rest of this page's life uses one thread
  function load() {
    if (ready) return ready;
    if (!voiceOn()) { set({ state: "failed", reason: "The voice is switched off." }); return (ready = Promise.reject(new Error(st.reason))); }
    if (!voiceSupported()) { set({ state: "failed", reason: "This browser can't run the voice." }); return (ready = Promise.reject(new Error(st.reason))); }
    set({ state: "loading" });
    ready = (async () => {
      await words();
      const want = forced ?? threadsWanted();
      try { await start(want); } catch (e) {
        if (want <= 1 || /checksum|fetch|network|load failed|NetworkError|CORS|\d{3}$/i.test(String(e.message || e))) throw e;
        worker?.terminate(); worker = null; forced = 1;
        await start(1);
      }
    })().catch((e) => {
      const msg = String(e.message || e);
      // A blocked or offline host shows as a failed fetch; say it the way a person would meet it.
      const reason = msg.startsWith(STUCK) ? msg : /fetch|network|load failed|NetworkError|CORS/i.test(msg) ? `The voice couldn't be downloaded from ${voiceHost()} (offline, or blocked on this network).` : `The voice didn't start: ${msg}`;
      set({ state: "failed", reason });
      worker?.terminate(); worker = null;
      throw new Error(reason);
    });
    return ready;
  }
  function start(threads) {
    worker = new Worker(WORKER, { type: "module" });
    let watch = null;
    return new Promise((ok, no) => {
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === "progress") set({ loaded: m.loaded, total: m.total });
        // The files are in hand; from here the model's start is timed.
        else if (m.type === "downloaded") { watch = timeout(START_SECONDS(), "starting the model"); watch.catch(no); }
        else if (m.type === "ready") { watch?.cancel(); set({ state: "ready", threads: m.threads, cached: m.cached, firstClip: false, ...(m.cacheError ? { cacheError: m.cacheError } : {}), ...(m.storage ? { storage: m.storage } : {}) }); ok(); }
        else if (m.type === "clip") { const w = waiting.get(m.id); waiting.delete(m.id); w?.ok(m); }
        else if (m.type === "error") { if (m.id != null) { const w = waiting.get(m.id); waiting.delete(m.id); w?.no(new Error(m.message)); } else { watch?.cancel(); no(new Error(m.message)); } }
      };
      worker.onerror = (e) => { watch?.cancel(); no(new Error(e.message || "the voice worker didn't start")); };
      worker.postMessage({ type: "init", kokoro: KOKORO, ort: ORT, wasm: WASM, base: CONFIG.voiceBase, files: VOICE.files, voices: Object.values(VOICES).map((v) => v.id), threads });
    });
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
      set({ state: "failed", reason: `The voice couldn't be downloaded from ${voiceHost()} (offline, or blocked on this network).` });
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
    const asked = new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ type: "say", id, phonemes: ps, voice }); });
    let m;
    if (st.firstClip) m = await asked;
    else {
      // The first sentence after a start is timed too: a threaded runtime can start and then never answer.
      const watch = timeout(FIRST_CLIP_SECONDS(), "the first sentence");
      try { m = await Promise.race([asked, watch]); } catch (e) {
        if (!String(e.message).startsWith(STUCK)) throw e;
        waiting.delete(id);
        worker?.terminate(); worker = null; ready = null;
        if ((st.threads || 1) > 1) { forced = 1; set({ state: "loading", threads: 1 }); return say(text, voiceKey); }
        set({ state: "failed", reason: e.message });
        throw e;
      } finally { watch.cancel(); }
      set({ firstClip: true });
    }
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
