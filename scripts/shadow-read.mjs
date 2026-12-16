// The shadow (invariant 15, phase 2, step 4; claude/publisher-reader-design-2026-12-16.md): every kept layer read both
// ways with a run's own arguments, through js/nativefeatures.js fetchLayer (so both answers go through the same
// geodesy), and compared. Route A: the atlas's fetch_features. Route B: Tobler's own reader (js/publisherread.js) from
// the kept record, with no fallback, asking with Origin https://asktobler.com so each answer also says whether a browser
// would be let in (CORS). Read-only; changes nothing.
//   node scripts/shadow-read.mjs [--only id,id] [--km 1,5] [--out folder]      (needs ATLAS_MCP_KEY)
// Test points: the proxy probe's (a feature each layer gave directly, eval/direct-probe/2026-12-15/), else
// eval/shadow-read/points.json. Writes results.json and summary.md (default eval/shadow-read/<date>/).
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { atlasCall } from "./atlas-client.mjs";
import { fetchLayer, routeFor } from "../js/nativefeatures.js";
import { featureKey } from "../js/atlasfeatures.js";
import { coordsOf } from "../js/nativeread.js";
import * as M from "../js/measure.js";

const ORIGIN = "https://asktobler.com";
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const day = new Date().toISOString().slice(0, 10);
const out = arg("--out") || `eval/shadow-read/${day}${arg("--only") ? "-some" : ""}`;
const kms = (arg("--km") || "1,5").split(",").map(Number).filter((x) => x > 0);
const only = arg("--only") ? new Set(arg("--only").split(",")) : null;
const LIMIT = 500; // a run's check layers ask up to 500 (js/datatools.js)

const kept = json("catalogue/kept.json").layers;
const probe = existsSync("eval/direct-probe/2026-12-15/results.json") ? json("eval/direct-probe/2026-12-15/results.json") : [];
const extra = existsSync("eval/shadow-read/points.json") ? json("eval/shadow-read/points.json").points || {} : {};
const pointOf = (id) => extra[id]?.point || probe.find((r) => r.id === id)?.direct?.point || null;

const base = { epsg: async ({ path }) => { throw new Error(`offline: ${path}`); }, grids: json("catalogue/grids.json"), readableCrs: json("catalogue/readable-crs.json"),
  keptLayers: async () => kept, readers: json("catalogue/readers.json") };
// Each publisher answer's CORS header, by host.
const cors = new Map();
const publisherFetch = async (url, init = {}) => {
  const r = await fetch(url, { ...init, headers: { ...(init.headers || {}), origin: ORIGIN, "user-agent": "Tobler shadow read (github.com/pushpingeo/tobler; read-only)" } });
  const h = new URL(url).host;
  const a = r.headers.get("access-control-allow-origin");
  if (!cors.has(h) || a) cors.set(h, a ? a === "*" || a === ORIGIN : false);
  return r;
};
const atlasHost = { ...base, readerMode: "atlas" };
const pubHost = { ...base, readerMode: "publisher", readerFallback: null, publisherFetch };
const call = (tool, a) => atlasCall(tool, a, { timeoutMs: 60000 });

const keyOf = (f) => { const k = featureKey(f.properties); return k ? `${k.field}=${k.value}` : null; };
// The largest distance from a vertex of one geometry to the nearest vertex of the other, in metres (a vertex check: the
// same request to the same server should give the same vertices).
function vertexGapM(a, b) {
  const pa = coordsOf(a), pb = coordsOf(b);
  if (!pa.length || !pb.length) return null;
  let worst = 0;
  if (pa.length === pb.length) { for (let i = 0; i < pa.length; i++) worst = Math.max(worst, M.distanceKm(pa[i], pb[i]) * 1000); return worst; }
  const sample = (ps) => (ps.length > 300 ? ps.filter((_, i) => i % Math.ceil(ps.length / 300) === 0) : ps);
  const sb = sample(pb);
  for (const p of sample(pa)) { let best = Infinity; for (const q of sb) best = Math.min(best, M.distanceKm(p, q) * 1000); worst = Math.max(worst, best); }
  return worst;
}
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);

function compare(a, b) {
  const fa = (a.features || []).filter((f) => f.geometry), fb = (b.features || []).filter((f) => f.geometry);
  // A publisher's id where every feature has one; else the whole property set (so a count that differs says which).
  const uniq = (ks) => ks.every(Boolean) && new Set(ks).size === ks.length;
  const ids = uniq(fa.map(keyOf)) && uniq(fb.map(keyOf)); // an "id" field that repeats (a class code) isn't one
  const kf = (f) => (ids ? keyOf(f) : JSON.stringify(f.properties));
  const ka = fa.map(kf), kb = fb.map(kf);
  const keyed = ids || (new Set(ka).size === ka.length && new Set(kb).size === kb.length);
  const pairs = [];
  if (keyed) { const m = new Map(fb.map((f, i) => [kb[i], f])); fa.forEach((f, i) => { if (m.has(ka[i])) pairs.push([f, m.get(ka[i])]); }); }
  else if (fa.length === fb.length) fa.forEach((f, i) => pairs.push([f, fb[i]]));
  const gaps = pairs.map(([x, y]) => vertexGapM(x.geometry, y.geometry)).filter((g) => g != null);
  const maxGap = gaps.reduce((m, g) => Math.max(m, g), 0);
  const props = pairs.filter(([x, y]) => JSON.stringify(x.properties) !== JSON.stringify(y.properties)).length;
  const onlyA = keyed ? ka.filter((k) => !kb.includes(k)).length : null, onlyB = keyed ? kb.filter((k) => !ka.includes(k)).length : null;
  const same = fa.length === fb.length && !!a.may_be_more === !!b.may_be_more && (onlyA ?? 0) === 0 && (onlyB ?? 0) === 0 && props === 0
    && maxGap < 0.01 && a.geodesy?.status === b.geodesy?.status && (a.geodesy?.operation?.code ?? null) === (b.geodesy?.operation?.code ?? null);
  const show = (ks, other) => ks.filter((k) => !other.includes(k)).slice(0, 3).map((k) => String(k).slice(0, 160));
  return { same, count: [fa.length, fb.length], ...(keyed && (onlyA || onlyB) ? { examples: { atlas: show(ka, kb), publisher: show(kb, ka) } } : {}), may_be_more: [!!a.may_be_more, !!b.may_be_more], keyed, matched: pairs.length, only_atlas: onlyA, only_publisher: onlyB,
    max_vertex_gap_m: gaps.length ? r2(maxGap) : null, properties_differ: props,
    status: [a.geodesy?.status || null, b.geodesy?.status || null], operation: [a.geodesy?.operation?.code ?? null, b.geodesy?.operation?.code ?? null],
    native: [a.native ?? null, b.native ?? null], native_reason: [a.native_reason || null, b.native_reason || null] };
}

const ids = Object.keys(kept).filter((id) => !only || only.has(id)).sort();
const results = [];
let next = 0;
async function one(id) {
  const k = kept[id];
  const route = await routeFor(pubHost, id);
  const pt = pointOf(id);
  const row = { id, title: k.title, protocol: k.service?.protocol || null, host: k.service?.url ? new URL(k.service.url).host : null, route: route.by, ...(route.why ? { why: route.why } : {}), boxes: [] };
  if (route.by !== "publisher") return { ...row, verdict: "atlas route (not shadowed)" };
  if (!pt) return { ...row, verdict: "no test point" };
  for (const km of kms) {
    const bbox = M.boxKm([pt[0], pt[1], pt[0], pt[1]], km).map((v) => Math.round(v * 1e5) / 1e5);
    const args = { id, bbox, limit: LIMIT };
    // One after the other, not together: two reads at once of the same publisher made both slower (first run, 16 Dec).
    const timed = (p) => { const t = Date.now(); return p.then((x) => ({ ok: x, ms: Date.now() - t }), (e) => ({ err: String(e.message || e).slice(0, 300), ms: Date.now() - t })); };
    const a = await timed(fetchLayer(atlasHost, call, args, { site: [pt] }));
    const b = await timed(fetchLayer(pubHost, call, args, { site: [pt] }));
    const box = { km, ms: [a.ms, b.ms] };
    if (a.err || b.err) Object.assign(box, { verdict: a.err && b.err ? "both fail" : a.err ? "atlas fails" : "publisher fails", atlas_error: a.err || null, publisher_error: b.err || null, ...(a.ok ? { atlas_count: a.ok.features?.length } : {}), ...(b.ok ? { publisher_count: b.ok.features?.length } : {}) });
    else {
      const c = compare(a.ok, b.ok);
      // Not the reader's doing: one side's native read timed out (the publisher was slow), or both came back as capped
      // samples (a sample is in the server's order, which needn't be the same twice: lesson 4).
      const slow = c.native[0] !== c.native[1] && c.native_reason.some((r) => /timed out/.test(r || ""));
      const samples = c.may_be_more[0] && c.may_be_more[1] && c.count[0] === c.count[1];
      Object.assign(box, { verdict: c.same ? "same" : slow ? "one side timed out natively" : samples ? "both capped samples" : "differs", ...c });
    }
    row.boxes.push(box);
  }
  const vs = row.boxes.map((x) => x.verdict);
  const order = ["differs", "publisher fails", "atlas fails", "both fail", "one side timed out natively", "both capped samples"];
  row.verdict = vs.every((v) => v === "same") ? "same" : order.find((v) => vs.includes(v)) || vs.find((v) => v !== "same");
  row.cors = row.host ? cors.get(row.host) ?? null : null;
  return row;
}
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < ids.length) {
    const id = ids[next++];
    try { results.push(await one(id)); } catch (e) { results.push({ id, title: kept[id]?.title, verdict: "shadow failed", error: String(e.message || e).slice(0, 200) }); }
    process.stdout.write(".");
  }
}));
results.sort((a, b) => a.id.localeCompare(b.id));
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "results.json"), `${JSON.stringify({ at: new Date().toISOString(), kms, limit: LIMIT, results }, null, 1)}\n`);

const count = (f) => results.reduce((m, r) => ((m[f(r)] = (m[f(r)] || 0) + 1), m), {});
const tbl = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`).join("\n");
const look = results.filter((r) => !["same", "atlas route (not shadowed)"].includes(r.verdict));
const md = [`# The shadow: the atlas's route against Tobler's own reader (${new Date().toISOString().slice(0, 16)}Z)`, "",
  `${results.length} kept layers; boxes of ${kms.join(" and ")} km round a feature each layer holds, up to ${LIMIT} features, read natively as a run reads them, through the same geodesy. "Same" means the same count, the same "may be more", the same features and properties, vertices within 1 cm, and the same transformation.`, "",
  "| Verdict | Layers |", "|---|---|", tbl(count((r) => r.verdict)), "",
  "| Publisher lets a browser in (CORS, Origin asktobler.com) | Layers |", "|---|---|", tbl(count((r) => (r.route !== "publisher" ? "not asked" : r.cors === true ? "yes" : r.cors === false ? "no" : "no answer"))), "",
  "## To look at", "", "| Layer | Verdict | Detail |", "|---|---|---|",
  ...look.map((r) => `| ${r.id} ${String(r.title || "").slice(0, 60)} | ${r.verdict} | ${r.why || r.error || r.boxes?.filter((b) => b.verdict !== "same").map((b) => `${b.km} km: ${b.verdict === "differs" ? `count ${b.count.join("/")}, more ${b.may_be_more.join("/")}, only atlas ${b.only_atlas ?? "?"}, only publisher ${b.only_publisher ?? "?"}, gap ${b.max_vertex_gap_m ?? "?"} m, props ${b.properties_differ}, status ${b.status.join("/")}, op ${b.operation.join("/")}` : `${b.atlas_error || ""} ${b.publisher_error || ""}`}`).join("; ").replace(/\|/g, "/").slice(0, 400)} |`), ""].join("\n");
writeFileSync(join(out, "summary.md"), md);
console.log(`\n${results.length} layers: ${JSON.stringify(count((r) => r.verdict))}`);
