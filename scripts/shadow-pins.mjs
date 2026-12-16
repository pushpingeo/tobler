// The pins shadow (invariant 15, phase 3; claude/hosted-copies-pin-design-2026-12-16.md, "How we prove no answer
// changes"): what a run reads today against what it would read from Tobler's pins, compared. Read-only.
//   hosted: every pinned hosted copy, read through js/nativefeatures.js fetchLayer both ways with a run's arguments:
//     the atlas's fetch_features (as runs read it now) and Tobler's tile reader from the pinned snapshot. Expected:
//     identical features and vertices (same bytes, same filter). Needs ATLAS_MCP_KEY.
//   osm: each market's OpenStreetMap copy read for every kind round test points, from the market's current manifest
//     (as runs read it now) and from the pinned release's own manifest with its hash and file checks. Expected:
//     identical elements. Needs only the network.
//   refresh: the same comparison, old pin against new (pin-refresh.yml): --old and --new name two pins files.
//   node scripts/shadow-pins.mjs [--part hosted,osm] [--km 1,5,20] [--out folder] [--old pins.json --new pins.json]
// Test points: three features from each copy's own snapshot (its first, middle and last tile), so every box holds
// something; for OpenStreetMap, the probe's points in each market (eval/shadow-pins/points.json).
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { fetchLayer, routeFor } from "../js/nativefeatures.js";
import { osmSnapshot, forgetManifests } from "../js/osmsnapshot.js";
import { OSM_KINDS } from "../js/osmchecks.js";
import { coordsOf } from "../js/nativeread.js";
import * as M from "../js/measure.js";

console.debug = () => {}; // the FlatGeobuf reader logs every range request
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const day = new Date().toISOString().slice(0, 10);
const parts = new Set((arg("--part") || "hosted,osm").split(","));
const kms = (arg("--km") || "1,5,20").split(",").map(Number).filter((x) => x > 0);
const refresh = !!(arg("--old") && arg("--new"));
const out = arg("--out") || `eval/shadow-pins/${day}${refresh ? "-refresh" : ""}`;
const LIMIT = 500;
const FILES = "https://data.asktobler.com/files/";
const OSM = "https://data.asktobler.com/osm/";

const kept = json("catalogue/kept.json").layers;
const pinsNow = json(arg("--old") || "catalogue/pins.json");
const pinsNew = refresh ? json(arg("--new")) : pinsNow;
const base = { epsg: async ({ path }) => { throw new Error(`offline: ${path}`); }, grids: json("catalogue/grids.json"), readableCrs: json("catalogue/readable-crs.json"),
  keptLayers: async () => kept, readers: json("catalogue/readers.json") };
// A: as runs read today (or the old pin, in a refresh). B: the pins (or the new pin).
const hostA = refresh ? { ...base, pins: pinsNow, pinMode: "pinned" } : { ...base, pins: pinsNow, pinMode: "atlas" };
const hostB = { ...base, pins: pinsNew, pinMode: "pinned" };
const sideA = refresh ? "old pin" : "today";
const sideB = refresh ? "new pin" : "pinned";
let call = async () => { throw new Error("the atlas isn't needed for this part"); };
if (parts.has("hosted") && !refresh) { const { atlasCall } = await import("./atlas-client.mjs"); call = (tool, a) => atlasCall(tool, a, { timeoutMs: 60000 }); }

const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
function vertexGapM(a, b) {
  const pa = coordsOf(a), pb = coordsOf(b);
  if (pa.length !== pb.length) return Infinity;
  let worst = 0;
  for (let i = 0; i < pa.length; i++) worst = Math.max(worst, M.distanceKm(pa[i], pb[i]) * 1000);
  return worst;
}
// Same bytes, same filter: features in the same order with the same properties and vertices. Anything else is listed.
function compareFeatures(a, b) {
  const fa = a.features || [], fb = b.features || [];
  let props = 0, gap = 0;
  const n = Math.min(fa.length, fb.length);
  for (let i = 0; i < n; i++) {
    if (JSON.stringify(fa[i].properties) !== JSON.stringify(fb[i].properties)) props++;
    gap = Math.max(gap, vertexGapM(fa[i].geometry, fb[i].geometry));
  }
  const same = fa.length === fb.length && props === 0 && gap < 0.01 && !!a.may_be_more === !!b.may_be_more && a.geodesy?.status === b.geodesy?.status;
  return { same, count: [fa.length, fb.length], may_be_more: [!!a.may_be_more, !!b.may_be_more], properties_differ: props, max_vertex_gap_m: gap === Infinity ? "vertex counts differ" : r2(gap),
    status: [a.geodesy?.status || null, b.geodesy?.status || null], read_by: [a.read_by || null, b.read_by || null], conversion: [a.geodesy?.conversion ?? null, b.geodesy?.conversion ?? null] };
}
const timed = (p) => { const t = Date.now(); return p.then((x) => ({ ok: x, ms: Date.now() - t }), (e) => ({ err: String(e.message || e).slice(0, 300), ms: Date.now() - t })); };
const OK = new Set(["same", "both capped samples", "outside the copy (both)"]);
const verdictOf = (vs) => (vs.every((v) => v === "same") ? "same" : ["differs", `${sideB} fails`, `${sideA} fails`, "both fail"].find((v) => vs.includes(v)) || vs.find((v) => v !== "same"));

// ---- hosted copies --------------------------------------------------------------------------------------------------
async function pointsOf(pin) {
  const idx = await (await fetch(`${FILES}${pin.atlas_folder}/${pin.snapshot}/index.json`)).json();
  const pick = [...new Set([0, Math.floor(idx.tiles.length / 2), idx.tiles.length - 1])].map((i) => idx.tiles[i]);
  const pts = [];
  for (const t of pick) {
    const gz = new Uint8Array(await (await fetch(`${FILES}${pin.atlas_folder}/${pin.snapshot}/${t.key}.json.gz`)).arrayBuffer());
    const fc = JSON.parse(gunzipSync(gz));
    const f = fc.features[Math.floor(fc.features.length / 2)];
    const c = coordsOf(f.geometry)[0];
    if (c) pts.push(c.map((v) => Math.round(v * 1e5) / 1e5));
  }
  return pts;
}
async function hosted() {
  const rows = [];
  for (const [id, pin] of Object.entries(pinsNew.hosted)) {
    const row = { id, title: pin.title, folder: pin.atlas_folder, snapshot: [refresh ? pinsNow.hosted[id]?.snapshot : "atlas (current)", pin.snapshot], boxes: [] };
    const route = await routeFor(hostB, id);
    if (!route.pinned) { rows.push({ ...row, verdict: `not pinned (${route.why || route.by})` }); continue; }
    let pts;
    try { pts = await pointsOf(pin); } catch (e) { rows.push({ ...row, verdict: "no test points", error: String(e.message || e).slice(0, 200) }); continue; }
    for (const pt of pts) for (const km of kms) {
      const bbox = M.boxKm([pt[0], pt[1], pt[0], pt[1]], km).map((v) => Math.round(v * 1e5) / 1e5);
      const args = { id, bbox, limit: LIMIT };
      const a = await timed(fetchLayer(hostA, call, args, { site: [pt] }));
      const b = await timed(fetchLayer(hostB, call, args, { site: [pt] }));
      const box = { point: pt, km, ms: [a.ms, b.ms] };
      if (a.err || b.err) Object.assign(box, { verdict: a.err && b.err ? "both fail" : a.err ? `${sideA} fails` : `${sideB} fails`, errors: [a.err || null, b.err || null] });
      else { const c = compareFeatures(a.ok, b.ok); Object.assign(box, { verdict: c.same ? "same" : "differs", ...c }); }
      row.boxes.push(box);
    }
    row.verdict = verdictOf(row.boxes.map((x) => x.verdict));
    rows.push(row);
    process.stdout.write(".");
  }
  return rows;
}

// ---- OpenStreetMap --------------------------------------------------------------------------------------------------
const elKey = (e) => `${e.type}/${e.id}`;
async function osm() {
  const points = json("eval/shadow-pins/points.json").osm;
  const kinds = Object.keys(OSM_KINDS);
  const byGroup = new Map();
  const rows = [];
  for (const [market, pts] of Object.entries(points)) {
    const pinA = refresh ? pinsNow.osm[market] : null, pinB = pinsNew.osm[market];
    for (const p of pts) for (const km of kms.filter((k) => k <= 5)) {
      const boxOf = () => M.boxKm([p.at[0], p.at[1], p.at[0], p.at[1]], km);
      forgetManifests();
      const a = await timed(osmSnapshot({ base: OSM, markets: [market], timeoutMs: 120000, ...(pinA ? { pins: { [market]: pinA } } : {}) })(kinds, boxOf));
      forgetManifests();
      const b = await timed(osmSnapshot({ base: OSM, markets: [market], timeoutMs: 120000, pins: { [market]: pinB } })(kinds, boxOf));
      const box = { market, point: p.name, at: p.at, km, ms: [a.ms, b.ms] };
      if (!a.err && !b.err && !a.ok && !b.ok) Object.assign(box, { verdict: "outside the copy (both)" });
      else if (a.err || b.err || !a.ok || !b.ok) Object.assign(box, { verdict: a.err && b.err ? "both fail" : a.err || !a.ok ? `${sideA} fails` : `${sideB} fails`, errors: [a.err || (!a.ok ? "outside the copy" : null), b.err || (!b.ok ? "outside the copy" : null)] });
      else {
        const ka = a.ok.elements.map(elKey).sort(), kb = b.ok.elements.map(elKey).sort();
        const ga = new Map(a.ok.elements.map((e) => [elKey(e), JSON.stringify([e.tags, e.geojson])]));
        const geomDiff = b.ok.elements.filter((e) => ga.has(elKey(e)) && ga.get(elKey(e)) !== JSON.stringify([e.tags, e.geojson])).length;
        const same = JSON.stringify(ka) === JSON.stringify(kb) && geomDiff === 0 && JSON.stringify(a.ok.kinds) === JSON.stringify(b.ok.kinds) && a.ok.capped === b.ok.capped;
        // Both capped at the same count with no tag or geometry differences: two samples. Which features fill a capped
        // group depends on the order groups finish in (a feature in two groups is kept once), so today's read differs
        // from itself the same way (checked 16 Dec: Cardiff 5 km, two reads of the current manifest). Lesson 4.
        const samples = !same && a.ok.capped && b.ok.capped && ka.length === kb.length && geomDiff === 0 && JSON.stringify(a.ok.capped_kinds) === JSON.stringify(b.ok.capped_kinds);
        Object.assign(box, { verdict: same ? "same" : samples ? "both capped samples" : "differs", elements: [ka.length, kb.length], only_a: ka.filter((k) => !kb.includes(k)).length, only_b: kb.filter((k) => !ka.includes(k)).length,
          tags_or_geometry_differ: geomDiff, release: [a.ok.release, b.ok.release], data_as_of: [a.ok.data_as_of, b.ok.data_as_of], capped: [a.ok.capped, b.ok.capped] });
        for (const e of b.ok.elements) { const g = Object.entries(OSM_KINDS).find(([, d]) => d.match(e.tags || {}))?.[0] || "other"; byGroup.set(g, (byGroup.get(g) || 0) + 1); }
      }
      rows.push(box);
      process.stdout.write("o");
    }
  }
  return rows;
}

const res = { at: new Date().toISOString(), refresh, kms, limit: LIMIT, sides: [sideA, sideB] };
if (parts.has("hosted")) res.hosted = await hosted();
if (parts.has("osm")) res.osm = await osm();
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "results.json"), `${JSON.stringify(res, null, 1)}\n`);

const count = (rows, f) => rows.reduce((m, r) => ((m[f(r)] = (m[f(r)] || 0) + 1), m), {});
const tbl = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`).join("\n");
const md = [`# The pins shadow: ${sideA} against ${sideB} (${res.at.slice(0, 16)}Z)`, ""];
if (res.hosted) {
  const boxes = res.hosted.flatMap((r) => r.boxes || []);
  md.push(`## Hosted copies`, "", `${res.hosted.length} copies; three points from each copy's own snapshot, boxes of ${kms.join(", ")} km, up to ${LIMIT} features, read natively as a run reads them. "Same": the same features in the same order, the same properties, vertices within 1 cm, the same "may be more" and geodesy status.`, "",
    "| Verdict (copies) | Copies |", "|---|---|", tbl(count(res.hosted, (r) => r.verdict)), "", `Boxes: ${boxes.length}, ${boxes.filter((b) => b.verdict === "same").length} the same; ${boxes.reduce((n, b) => n + (b.count?.[1] || 0), 0)} features read on the pinned side.`, "",
    "| Copy | Snapshot | Verdict | Boxes the same | Features (pinned side) | Slowest read, today / pinned (s) |", "|---|---|---|---|---|---|",
    ...res.hosted.map((r) => `| ${r.folder} | ${r.snapshot?.[1] || ""} | ${r.verdict} | ${(r.boxes || []).filter((b) => b.verdict === "same").length} of ${(r.boxes || []).length} | ${(r.boxes || []).reduce((n, b) => n + (b.count?.[1] || 0), 0)} | ${Math.max(0, ...(r.boxes || []).map((b) => b.ms[0])) / 1000} / ${Math.max(0, ...(r.boxes || []).map((b) => b.ms[1])) / 1000} |`), "");
  const bad = boxes.filter((b) => b.verdict !== "same");
  if (bad.length) md.push("### Boxes that aren't the same", "", ...bad.slice(0, 40).map((b) => `- ${b.point} ${b.km} km: ${b.verdict}: ${JSON.stringify(b.errors || { count: b.count, more: b.may_be_more, props: b.properties_differ, gap: b.max_vertex_gap_m, status: b.status })}`), "");
}
if (res.osm) {
  md.push(`## OpenStreetMap`, "", `Every kind (${Object.keys(OSM_KINDS).length}) round each point, boxes of ${kms.filter((k) => k <= 5).join(" and ")} km, from ${sideA === "today" ? "the market's current manifest" : "the old pin"} and from ${sideB === "pinned" ? "the pinned release's own manifest (hash checked, each file's ETag and size checked)" : "the new pin"}.`, "",
    "| Verdict | Boxes |", "|---|---|", tbl(count(res.osm, (r) => r.verdict)), "",
    "| Market | Point | km | Verdict | Elements | Release | Read (s) |", "|---|---|---|---|---|---|---|",
    ...res.osm.map((b) => `| ${b.market} | ${b.point} | ${b.km} | ${b.verdict} | ${b.elements ? b.elements.join(" / ") : (b.errors || []).join(" / ").slice(0, 120)} | ${(b.release || []).join(" / ")} | ${b.ms.map((x) => x / 1000).join(" / ")} |`), "");
}
writeFileSync(join(out, "summary.md"), md.join("\n"));
const all = [...(res.hosted || []).map((r) => r.verdict), ...(res.osm || []).map((r) => r.verdict)];
console.log(`\n${JSON.stringify(count(all.map((v) => ({ v })), (x) => x.v))}`);
process.exitCode = all.every((v) => OK.has(v)) ? 0 : 1;
