// H18 (loose-ends): how long the page's geometry holds the main thread on a big site, measured before acting.
// Reads a real run fixture (test/fixtures/runs/<slug>.json: the site and every feature it kept, with shapes), and
// times, call by call, what the page does with each fetched feature on the main thread (js/datatools.js):
// geometryDistanceKm, aroundSiteKm2 and relationFields (js/relation.js), then the developable area's overlays
// (js/areabudget.js areaBudget) with every area layer as a hard deduction and every point or line buffered 50 m.
// The site is run as recorded, then densified (each edge cut into pieces of at most `--edge-m`, default 20 m) to stand
// in for an outline from a surveyed file, which is where real sites carry thousands of vertices.
// Reports the total, the longest single call and how many calls exceed 50 ms (a browser "long task") per stage.
// Node on this machine is not a phone: a phone is roughly 4x slower (Lighthouse's mobile CPU setting).
//   node scripts/measure-geometry.mjs [slug] [--edge-m 20]
import { readFileSync } from "node:fs";
import { geometryDistanceKm, aroundSiteKm2 } from "../js/datatools.js";
import { relationFields, combinedAccuracy } from "../js/relation.js";
import { areaBudget } from "../js/areabudget.js";
import * as M from "../js/measure.js";

const args = process.argv.slice(2);
const slug = args.find((a) => !a.startsWith("--") && !/^\d/.test(a)) || "granary-wind-farm";
const edgeM = +(args[args.indexOf("--edge-m") + 1] || 0) || 20;
const run = JSON.parse(readFileSync(new URL(`../test/fixtures/runs/${slug}.json`, import.meta.url)));
const site = run.features.find((f) => f.properties?.role === "site");
const found = run.features.filter((f) => f.properties?.role !== "site" && f.geometry?.coordinates);

const vertices = (g) => { const c = (x) => (typeof x[0] === "number" ? 1 : x.reduce((s, y) => s + c(y), 0)); return c(g.coordinates); };
// Each edge cut into pieces no longer than edgeM, along the geodesic (js/measure.js), so the shape is unchanged.
function densify(g, m) {
  const ring = (r) => {
    const out = [];
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i], b = r[i + 1], km = M.distanceKm(a, b), n = Math.max(1, Math.ceil((km * 1000) / m)), brg = M.bearing(a, b);
      out.push(a);
      for (let k = 1; k < n; k++) out.push(M.destination(a, (km * k) / n, brg));
    }
    out.push(r.at(-1));
    return out;
  };
  if (g.type === "Polygon") return { type: "Polygon", coordinates: g.coordinates.map(ring) };
  return { type: "MultiPolygon", coordinates: g.coordinates.map((p) => p.map(ring)) };
}

function timeAll(label, items, fn) {
  let total = 0, max = 0, maxAt = null, long = 0;
  for (const it of items) {
    const t0 = performance.now();
    fn(it);
    const dt = performance.now() - t0;
    total += dt; if (dt > 50) long++;
    if (dt > max) { max = dt; maxAt = it; }
  }
  return { label, calls: items.length, total_ms: Math.round(total), max_ms: Math.round(max), long_tasks: long, maxAt };
}

const acc = combinedAccuracy();
function measure(siteGeom, tag) {
  const siteKm2 = M.areaKm2({ type: "Feature", geometry: siteGeom, properties: {} });
  const dists = new Map();
  const rows = [
    timeAll("distance to the site", found, (f) => dists.set(f, geometryDistanceKm(siteGeom, f.geometry))),
    timeAll("area around the site", found, (f) => aroundSiteKm2(siteKm2, f.geometry, dists.get(f))),
    timeAll("relation (on, crosses, adjacent)", found, (f) => relationFields(siteGeom, f.geometry, dists.get(f), { accuracy: acc })),
  ];
  // The developable area: one deduction per dataset, as the budget's setup groups them.
  const byDs = new Map();
  for (const f of found) {
    const k = f.properties?.dataset || f.properties?.name || "?";
    if (!byDs.has(k)) byDs.set(k, []);
    byDs.get(k).push(f.geometry);
  }
  const deductions = [...byDs].map(([k, gs], i) => ({ id: `d${i}`, label: k, kind: "hard", state: "found", geometries: gs,
    buffer_m: gs.every((g) => /Polygon/.test(g.type)) ? 0 : 50 }));
  const t0 = performance.now();
  let budget = null, err = null;
  try { budget = areaBudget({ type: "Feature", geometry: siteGeom, properties: {} }, deductions); } catch (e) { err = e.message; }
  const budgetMs = Math.round(performance.now() - t0);
  console.log(`\n## ${tag}: site ${vertices(siteGeom)} vertices, ${siteKm2.toFixed(2)} km²; ${found.length} features (${found.reduce((s, f) => s + vertices(f.geometry), 0)} vertices)`);
  for (const r of rows) {
    const w = r.maxAt ? `${r.maxAt.geometry.type}, ${vertices(r.maxAt.geometry)} vertices, ${r.maxAt.properties?.dataset || r.maxAt.properties?.name || ""}` : "";
    console.log(`- ${r.label}: ${r.calls} calls, ${r.total_ms} ms in all, longest ${r.max_ms} ms (${w}), ${r.long_tasks} over 50 ms`);
  }
  console.log(`- developable area (${deductions.length} deductions, one synchronous call): ${budgetMs} ms${err ? ` (failed: ${err})` : budget ? `, net ${budget.net_ha ?? budget.netHa ?? "?"} ha` : ""}`);
}

// Warm up the code paths once so the first figures aren't the JIT's.
measure(site.geometry, "warm-up (ignore)");
measure(site.geometry, `${slug}, the site as recorded`);
measure(densify(site.geometry, edgeM), `${slug}, the site densified to ${edgeM} m edges (a surveyed file)`);
