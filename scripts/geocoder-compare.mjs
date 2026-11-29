// Geocoder comparison: OpenCage against Nominatim on the place searches the analyst actually made.
// No model calls. The queries come from a finished place-finding run (every find_place call, with its country
// and "near" hint), so this tests the geocoders on real requests, not ones written to suit either of them.
//
// Three measures:
//   1. Found: did the geocoder return anything for the query?
//   2. Site error: for each site's first search (usually the asset itself), how far is the top result, and the
//      best of the top five, from the verified site location? Distances are geodesic (Turf, great circle).
//   3. Agreement: where both answered, how far apart are their top results? Big gaps are listed for a person to judge.
//
// Usage: OPENCAGE_KEY=... node scripts/geocoder-compare.mjs [--from=pf-v4-described] [--label=gc-v1] [--max=0]
import fs from "node:fs";
import path from "node:path";
import * as turf from "@turf/turf";

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || "").split("=").slice(1).join("=") || d;
const FROM = arg("from", "pf-v4-described");
const LABEL = arg("label", "gc-v1");
const MAX = +arg("max", "0");
const KEY = process.env.OPENCAGE_KEY;
if (!KEY) { console.error("OPENCAGE_KEY is not set"); process.exit(1); }

const UA = { "User-Agent": "tobler-eval/1.0 (+https://github.com/pushpingeo/tobler)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const km = (a, b) => Math.round(turf.distance(turf.point(a), turf.point(b), { units: "kilometers" }) * 100) / 100;

// Both services ask for at most one request a second on these tiers; 1.1 s keeps a margin.
async function paced(fn) { const t = Date.now(); try { return await fn(); } finally { await sleep(Math.max(0, 1100 - (Date.now() - t))); } }

// Same parameters as the workspace's own Nominatim search (js/gazetteer.js), so this is a like-for-like baseline.
async function nominatim({ query, country, near }) {
  const q = new URLSearchParams({ q: query, format: "jsonv2", limit: "5", addressdetails: "1" });
  if (country) q.set("countrycodes", country.toLowerCase());
  if (near) q.set("viewbox", [near[0] - 1, near[1] + 1, near[0] + 1, near[1] - 1].join(","));
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { headers: UA });
  if (!r.ok) throw new Error(`Nominatim ${r.status}`);
  return (await r.json()).map((x) => ({ lonlat: [+x.lon, +x.lat], name: x.display_name, type: `${x.category}:${x.type}` }));
}

// OpenCage: countrycode filters, proximity biases (it doesn't exclude). Its confidence (1-10) describes how
// small the result's bounding box is, i.e. precision, not whether it's the right place; it's recorded, not trusted.
async function opencage({ query, country, near }) {
  const q = new URLSearchParams({ q: query, key: KEY, limit: "5", no_annotations: "1" });
  if (country) q.set("countrycode", country.toLowerCase());
  if (near) q.set("proximity", `${near[1]},${near[0]}`);
  const r = await fetch(`https://api.opencagedata.com/geocode/v1/json?${q}`, { headers: UA });
  if (!r.ok) throw new Error(`OpenCage ${r.status}`);
  const j = await r.json();
  return (j.results || []).map((x) => ({ lonlat: [x.geometry.lng, x.geometry.lat], name: x.formatted, type: `${x.components?._category}:${x.components?._type}`, confidence: x.confidence }));
}

const runs = JSON.parse(fs.readFileSync(`eval/places/${FROM}/results.json`, "utf8"));
const sites = JSON.parse(fs.readFileSync("eval/places/sets/described-sites.json", "utf8"));
const truthOf = new Map(sites.map((s) => [s.project, [s.lon, s.lat]]));

// Distinct searches, remembering which site they came from and whether it was that site's first search.
const queries = new Map();
for (const run of runs) {
  const calls = (run.tools || []).filter((t) => t.name === "find_place").map((t) => t.input);
  calls.forEach((input, i) => {
    const near = Array.isArray(input.near) ? input.near : null;
    const k = JSON.stringify([input.query, input.country || null, near]);
    if (!queries.has(k)) queries.set(k, { query: input.query, country: input.country || null, near, sites: [], first_for: [] });
    const q = queries.get(k);
    q.sites.push(run.project);
    if (i === 0) q.first_for.push(run.project);
  });
}
let list = [...queries.values()];
if (MAX) list = list.slice(0, MAX);
console.log(`${list.length} distinct searches from ${FROM}`);

const out = [];
for (const [i, q] of list.entries()) {
  const row = { ...q };
  for (const [name, fn] of [["nominatim", nominatim], ["opencage", opencage]]) {
    try { row[name] = await paced(() => fn(q)); } catch (e) { row[name] = { error: String(e.message || e) }; }
  }
  const tops = ["nominatim", "opencage"].map((g) => (Array.isArray(row[g]) && row[g][0]) || null);
  if (tops[0] && tops[1]) row.apart_km = km(tops[0].lonlat, tops[1].lonlat);
  row.site_error = {};
  for (const p of q.first_for) {
    const t = truthOf.get(p);
    if (!t) continue;
    row.site_error[p] = {};
    for (const g of ["nominatim", "opencage"]) {
      const res = Array.isArray(row[g]) ? row[g] : [];
      row.site_error[p][g] = res.length ? { top_km: km(res[0].lonlat, t), best5_km: Math.min(...res.map((x) => km(x.lonlat, t))) } : null;
    }
  }
  out.push(row);
  if ((i + 1) % 20 === 0) console.log(`${i + 1}/${list.length}`);
}

// ---- Summary ----
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 100) / 100; };
const pct = (n, d) => (d ? Math.round((100 * n) / d) : null);
const summary = { label: LABEL, from: FROM, created: new Date().toISOString(), searches: out.length, geocoders: {} };
for (const g of ["nominatim", "opencage"]) {
  const errors = out.filter((r) => r[g]?.error).length;
  const found = out.filter((r) => Array.isArray(r[g]) && r[g].length).length;
  const siteRows = out.flatMap((r) => Object.values(r.site_error)).map((e) => e[g]);
  const answered = siteRows.filter(Boolean);
  const tops = answered.map((e) => e.top_km), best = answered.map((e) => e.best5_km);
  summary.geocoders[g] = {
    errors, found, found_pct: pct(found, out.length),
    sites: siteRows.length, sites_answered: answered.length,
    site_top_median_km: median(tops),
    site_top_within_5km: tops.filter((x) => x <= 5).length, site_top_within_25km: tops.filter((x) => x <= 25).length,
    site_best5_median_km: median(best), site_best5_within_5km: best.filter((x) => x <= 5).length,
  };
}
const apart = out.filter((r) => r.apart_km != null);
summary.both_answered = apart.length;
summary.agree_within_1km = apart.filter((r) => r.apart_km <= 1).length;
summary.disagree_over_10km = apart.filter((r) => r.apart_km > 10).map((r) => ({ query: r.query, country: r.country, apart_km: r.apart_km, nominatim: r.nominatim[0].name, opencage: r.opencage[0].name }));
summary.only_nominatim = out.filter((r) => r.nominatim?.length && Array.isArray(r.opencage) && !r.opencage.length).map((r) => r.query);
summary.only_opencage = out.filter((r) => r.opencage?.length && Array.isArray(r.nominatim) && !r.nominatim.length).map((r) => r.query);

const dir = path.join("eval/geocoders", LABEL);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "results.json"), JSON.stringify(out, null, 1));
fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary.geocoders, null, 1));
console.log(`both answered ${apart.length}; agree within 1 km ${summary.agree_within_1km}; apart over 10 km ${summary.disagree_over_10km.length}`);
