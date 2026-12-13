// The page's route to the AI Living World Atlas: through the Worker, which holds the atlas key
// (the key never reaches the browser). If the Worker doesn't offer the route yet, the atlas is
// switched off for this tab after one try, and searches say "not checked" for it.
import { CONFIG } from "./config.js";

let unavailable = null;
// Answers are remembered for the session, so a follow-up ("make it 5 km") doesn't ask the same servers again.
// Failures aren't remembered. The atlas is rebuilt now and then, but not within a session that matters.
const memory = new Map();
const MEMORY_MAX = 400;

export async function atlasViaWorker(tool, args) {
  const key = `${tool}|${JSON.stringify(args)}`;
  if (memory.has(key)) return memory.get(key);
  const p = callWorker(tool, args);
  memory.set(key, p);
  p.catch(() => memory.delete(key));
  if (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value);
  return p;
}

async function callWorker(tool, args) {
  if (unavailable) throw new Error(unavailable);
  let r;
  // One retry after a short random pause: when ten layers are asked at once, a few calls can fail at the Worker.
  for (let attempt = 0; ; attempt++) try {
    r = await fetch(CONFIG.proxyUrl.replace(/\/$/, "") + "/atlas", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
      signal: AbortSignal.timeout(30000),
    });
    if (r.status >= 500 && attempt === 0) { await new Promise((ok) => setTimeout(ok, 500 + Math.random() * 1500)); continue; }
    break;
  } catch (e) {
    if (attempt === 0 && e.name !== "TimeoutError") { await new Promise((ok) => setTimeout(ok, 500 + Math.random() * 1500)); continue; }
    throw new Error(`the atlas didn't answer (${e.name === "TimeoutError" ? "timed out" : e.message})`);
  }
  if (r.status === 404 || r.status === 405) { unavailable = "the atlas isn't connected to this site yet"; throw new Error(unavailable); }
  if (!r.ok) throw new Error(`the atlas answered ${r.status}`);
  // An empty or broken body is the atlas's fault, said as such (13 Dec: "Unexpected end of JSON input" read as the
  // publisher's).
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { throw new Error(`the atlas sent ${text ? "an unreadable" : "an empty"} answer`); }
  if (j.error) throw new Error(`the atlas couldn't answer: ${j.error.message}`);
  if (j.result?.isError) throw new Error(atlasError(j.result.content?.[0]?.text || "atlas error"));
  return j.result.structuredContent;
}

// The atlas reports a publisher's failure as "Couldn't fetch features: <protocol>: …"; any other error is its own (13 Dec:
// an empty catalogue file made every layer whose record was in it fail with a bare "Unexpected end of JSON input").
export function atlasError(text) {
  const t = String(text || "atlas error");
  if (/^Couldn't fetch features: /.test(t)) return t;
  return `the atlas couldn't answer: ${t}`;
}

// Past land uses from old Ordnance Survey maps (the lab's historic maps API, 9 Dec) through the Worker, which holds its
// key: { bbox } → the API's answer (js/historicmaps.js). Remembered for the session like atlas answers.
export async function historicMapsViaWorker(args) {
  const key = `historic|${JSON.stringify(args)}`;
  if (memory.has(key)) return memory.get(key);
  const p = (async () => {
    const r = await fetch(CONFIG.proxyUrl.replace(/\/$/, "") + "/historic-maps", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args), signal: AbortSignal.timeout(30000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || `The historic maps service answered ${r.status}`);
    return j;
  })();
  memory.set(key, p);
  p.catch(() => memory.delete(key));
  return p;
}

// NASA FIRMS detections through the Worker, which holds the FIRMS key. Remembered for the session like atlas answers.
export async function firmsViaWorker(args) {
  const key = `firms|${JSON.stringify(args)}`;
  if (memory.has(key)) return memory.get(key);
  const p = (async () => {
    const r = await fetch(CONFIG.proxyUrl.replace(/\/$/, "") + "/firms", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args), signal: AbortSignal.timeout(30000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.message || `FIRMS answered ${r.status}`);
    return j;
  })();
  memory.set(key, p);
  p.catch(() => memory.delete(key));
  return p;
}

// EPSG registry lookups through the Worker (read-only; the Worker caches a week). Remembered for the session.
// Also kept in this browser for a week (9 Dec), the Worker's own time: the run made these lookups when it chose its
// grid, so the report and the series opened from it draw their maps without waiting on four rounds of them again.
const EPSG_KEEP_MS = 7 * 24 * 3600 * 1000;
const kept = (key) => { try { const x = JSON.parse(globalThis.localStorage?.getItem(key) || "null"); return x && Date.now() - x.t < EPSG_KEEP_MS ? x : null; } catch { return null; } };
const keep = (key, v) => { try { globalThis.localStorage?.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch { /* full or private: the session's memory still holds it */ } };
export async function epsgViaWorker({ path, query }) {
  const key = `epsg|${path}|${JSON.stringify(query || {})}`;
  if (memory.has(key)) return memory.get(key);
  const was = kept(`tobler-${key}`);
  if (was) { const p = Promise.resolve(was.v); memory.set(key, p); return p; }
  const p = (async () => {
    const r = await fetch(CONFIG.proxyUrl.replace(/\/$/, "") + "/epsg", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, query }), signal: AbortSignal.timeout(30000),
    });
    const text = await r.text();
    let j; try { j = JSON.parse(text); } catch { j = null; }
    if (!r.ok) throw new Error(j?.message || `EPSG answered ${r.status}`);
    keep(`tobler-${key}`, j ?? text);
    return j ?? text;
  })();
  memory.set(key, p);
  p.catch(() => memory.delete(key));
  return p;
}
