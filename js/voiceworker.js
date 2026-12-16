// The briefing's voice, in a background thread (a Web Worker), so voicing never stalls the page or the map.
// The page sends phonemes (js/g2p.js runs in the page) and gets audio back. Nothing here reaches anywhere but the
// voice folder (Tobler's own copy, served by tobler-web at /hosted/voice/) and the browser's own cache.
//
// Messages in:  { type: "init", kokoro, ort, wasm, base, files, voices, threads }   URLs: js/kokoro.js and the vendored runtime,
//                 stamped by the page; threads: how many the page wants (1 unless it's cross-origin isolated)
//               { type: "fetch", kokoro, base, files, voices } download and check the files into the cache only (the
//                 workspace's prefetch, 3 Dec); no model is started
//               { type: "say", id, phonemes, voice }
// Messages out: { type: "progress", loaded, total } while the model downloads (only the first time)
//               { type: "downloaded" } once the files are in hand (the page starts its watchdog)
//               { type: "ready", threads, cached }  { type: "fetched", cached }
//               { type: "clip", id, audio, seconds, took }  { type: "error", id?, message }
//
// The model is fetched once per version and kept in the Cache Storage named below; each file is checked against the
// SHA-256 in js/voicefiles.js before it's kept, so a broken download is thrown away rather than played.
const CACHE = "tobler-voice";
let K, ort, session, vocab, voices = {}, base;

let cacheError = null; // the first reason a file couldn't be kept in the cache, if any
const storageNote = async () => { try { const e = await navigator.storage?.estimate?.(); return e ? { usage: e.usage, quota: e.quota } : null; } catch { return null; } };
async function cachedFile(file, onBytes) {
  const url = new URL(file.path, base).href;
  const cache = await caches.open(CACHE).catch(() => null);
  const hit = cache && (await cache.match(url));
  if (hit) { const buf = await hit.arrayBuffer(); onBytes(file.bytes); return { buf, cached: true }; }
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error(`${file.path}: ${res.status}`);
  const reader = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onBytes(got); }
  const buf = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { buf.set(p, at); at += p.length; }
  if (file.sha256 && (await K.sha256(buf)) !== file.sha256) throw new Error(`${file.path} didn't match its checksum, so it wasn't used`);
  // A refused put used to be silent; WebKit downloads the model again on every page (enhancements 20, 4 Dec), so what
  // went wrong is kept and reported with the result, with the storage the browser says it allows.
  if (!cache) cacheError ??= "no Cache Storage here";
  else await cache.put(url, new Response(buf, { headers: { "content-type": "application/octet-stream" } })).catch((e) => { cacheError ??= `${file.path}: ${e.name || ""} ${e.message || e}`.trim(); });
  return { buf: buf.buffer, cached: false };
}

// The files, from the cache or downloaded with progress and checked. Returns [model, tokenizer, ...voices] and
// whether every one was already cached.
async function files(m) {
  base = m.base;
  K ??= await import(m.kokoro);
  // The files and their hashes are Tobler's own (js/voicefiles.js, sent by the page; 16 Dec), never a manifest fetched
  // from the host: a file Tobler holds no hash for isn't downloaded at all.
  const want = (p) => {
    const f = (m.files || []).find((x) => x.path === p);
    if (!f?.sha256) throw new Error(`${p} isn't one of the voice files Tobler checks, so it wasn't downloaded`);
    return f;
  };
  const list = [want("onnx/model_quantized.onnx"), want("tokenizer.json"), ...m.voices.map((v) => want(`voices/${v}.bin`))];
  const total = list.reduce((a, f) => a + (f.bytes || 0), 0), done = new Map();
  const tick = () => postMessage({ type: "progress", loaded: [...done.values()].reduce((a, b) => a + b, 0), total });
  let allCached = true;
  const got = [];
  for (const f of list) { const r = await cachedFile(f, (n) => { done.set(f.path, n); tick(); }); allCached &&= r.cached; got.push(r.buf); }
  return { got, allCached };
}

async function init(m) {
  const { got, allCached } = await files(m);
  postMessage({ type: "downloaded" }); // the page times the model's start from here
  ort = await import(m.ort);
  ort.env.wasm.wasmPaths = m.wasm;
  // Threads need a cross-origin-isolated page (tobler-web's headers, web/_headers); the page says how many, and one is always safe.
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, m.threads || 1)) : 1;
  const [model, tokenizer, ...vs] = got;
  // The phoneme vocabulary is the tokenizer's (onnx-community's config.json is only the model type).
  vocab = K.vocabOf(JSON.parse(new TextDecoder().decode(tokenizer)));
  m.voices.forEach((v, i) => { voices[v] = new Float32Array(vs[i]); });
  session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"] });
  postMessage({ type: "ready", threads: ort.env.wasm.numThreads, cached: allCached, cacheError, storage: await storageNote() });
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") { queue = queue.then(() => init(m)).catch((err) => postMessage({ type: "error", message: err.message || String(err) })); return; }
  if (m.type === "fetch") { queue = queue.then(() => files(m)).then(async (r) => postMessage({ type: "fetched", cached: r.allCached, cacheError, storage: await storageNote() })).catch((err) => postMessage({ type: "error", message: err.message || String(err) })); return; }
  if (m.type === "say") {
    queue = queue.then(async () => {
      if (!session) throw new Error("the voice isn't loaded");
      const t0 = performance.now();
      const audio = await K.speak(ort, session, m.phonemes, { vocab, voice: voices[m.voice] });
      postMessage({ type: "clip", id: m.id, audio, seconds: audio.length / K.SAMPLE_RATE, took: (performance.now() - t0) / 1000 }, [audio.buffer]);
    }).catch((err) => postMessage({ type: "error", id: m.id, message: err.message || String(err) }));
  }
};
