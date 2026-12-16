// What a run still asks of the atlas (invariant 15, phase 4's measure; 16 Dec). Wraps a host's atlas call and its
// fetches, and the process's own fetch, and records every request that reaches the atlas: its MCP tools (through
// host.atlas) and its Pages and bucket addresses fetched directly (its MCP Worker is counted through host.atlas only). Pinned files (data.asktobler.com/files/, OSM release
// folders and release manifests, Tobler's door /hosted/files/) are Tobler's pins, not the atlas's live catalogue, and are counted apart.
// Each entry names the route (the first few js/ and mcp/ frames that asked) and, where the call names a dataset, the
// bindings that hold it. Measuring only by default: nothing is refused and no answer changes.
// With { off: true } (the gate's --atlas=off, invariant 15 phase 4): the atlas answers finding only (FINDING: search,
// lookup and a layer's record) and refuses every other tool, and every atlas address but a pinned one is refused too.
// Each refusal is logged with its route, and the gate fails on any.
import { readFileSync, readdirSync } from "node:fs";

const ATLAS_PAGES = /^https:\/\/(pushpingeo\.github\.io\/ai-living-world-atlas|data\.asktobler\.com)\//i;
const PINNED = /^https:\/\/(data\.asktobler\.com\/(files\/|osm\/\d{4}-\d\d-\d\d\/|osm\/[a-z]+\/\d{4}-\d\d-\d\d\.json)|[^/]+\/hosted\/files\/)/i;

// atlas id → binding ids, from catalogue/config/*.json (and anchors.json).
export function bindingIndex(root = ".") {
  const by = new Map();
  const walk = (o, file) => {
    if (Array.isArray(o)) return o.forEach((x) => walk(x, file));
    if (!o || typeof o !== "object") return;
    if (o.atlas_id) { const k = String(o.atlas_id); by.set(k, [...(by.get(k) || []), o.id || `${file}:?`]); }
    for (const v of Object.values(o)) walk(v, file);
  };
  for (const f of readdirSync(`${root}/catalogue/config`)) if (f.endsWith(".json")) walk(JSON.parse(readFileSync(`${root}/catalogue/config/${f}`, "utf8")), f);
  try { walk(JSON.parse(readFileSync(`${root}/catalogue/anchors.json`, "utf8")), "anchors.json"); } catch {}
  return by;
}

function route() {
  const lines = String(new Error().stack).split("\n").slice(1);
  const frames = lines
    .map((l) => l.match(/at (?:async )?(\S+)? ?\(?[^()]*\/((?:js|mcp)\/[^:)]+):(\d+)/))
    .filter(Boolean).filter((m) => !/atlas-log/.test(m[2]))
    .map((m) => `${m[2]}:${m[3]}${m[1] && !/^file:/.test(m[1]) ? ` ${m[1]}` : ""}`);
  return frames.length ? frames.slice(0, 4) : lines.filter((l) => !/atlas-log|node:internal/.test(l)).slice(0, 3).map((l) => l.trim().replace(/^at /, "").slice(-90));
}

export const FINDING = ["find_datasets", "lookup_layer", "get_dataset"];
export const REFUSED = "refused: the atlas is off except finding (invariant 15 phase 4)";

Error.stackTraceLimit = Math.max(Error.stackTraceLimit, 40);

export function atlasLog({ root = ".", off = false } = {}) {
  const entries = [];
  const bindings = bindingIndex(root);
  const note = (e, r) => { entries.push({ at: Date.now(), ...e, route: r }); };
  const ids = (args) => [args?.id, args?.dataset, ...(args?.ids || [])].filter(Boolean).map(String);
  return {
    entries,
    wrapAtlas(call) {
      if (!call) return call;
      return async (tool, args) => {
        const r0 = route();
        const e = { kind: "mcp", tool, ids: ids(args), bindings: ids(args).flatMap((i) => bindings.get(i) || []), args: summary(args) };
        if (off && !FINDING.includes(tool)) { note({ ...e, ok: false, refused: true, error: REFUSED }, r0); throw new Error(REFUSED); }
        try { const r = await call(tool, args); note({ ...e, ok: true }, r0); return r; }
        catch (err) { note({ ...e, ok: false, error: String(err.message || err).slice(0, 160) }, r0); throw err; }
      };
    },
    wrapFetch(fetchFn) {
      return async (url, opts) => {
        const u = String(url?.url || url);
        if (ATLAS_PAGES.test(u) || PINNED.test(u)) {
          const pinned = PINNED.test(u), refuse = off && !pinned;
          note({ kind: pinned ? "pinned" : "pages", url: u.slice(0, 200), method: opts?.method || "GET", ...(refuse ? { ok: false, refused: true, error: REFUSED } : {}) }, route());
          if (refuse) throw new Error(REFUSED);
        }
        return fetchFn(url, opts);
      };
    },
    summarise() { return summarise(entries); },
  };
}

const summary = (a) => {
  if (!a || typeof a !== "object") return a;
  const o = {};
  for (const [k, v] of Object.entries(a)) o[k] = typeof v === "string" ? v.slice(0, 80) : Array.isArray(v) ? `[${v.length}]` : typeof v === "object" ? "{…}" : v;
  return o;
};

// By kind and tool, then by route (the first js/ frame and the function that asked), then the bindings each reached.
export function summarise(entries) {
  const out = { total: entries.length, refused: entries.filter((e) => e.refused).length, by_kind: {}, by_route: {} };
  for (const e of entries) {
    const k = e.kind === "mcp" ? `mcp ${e.tool}` : `${e.kind} ${e.url.replace(/^https:\/\/([^/]+)\/(?:ai-living-world-atlas\/)?([^/]+(?:\/[^/]+)?).*/, "$1/$2")}`;
    out.by_kind[k] = (out.by_kind[k] || 0) + 1;
    const r = `${k} ← ${e.route.slice(0, 2).join(" ← ") || "(outside js/)"}`;
    const s = (out.by_route[r] ||= { calls: 0, failed: 0, bindings: [] });
    s.calls++; if (e.ok === false) s.failed++; if (e.refused) s.refused = (s.refused || 0) + 1;
    for (const b of e.bindings || []) if (!s.bindings.includes(b)) s.bindings.push(b);
  }
  return out;
}
