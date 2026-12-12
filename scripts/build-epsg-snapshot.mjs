// Builds Tobler's pinned copy of the EPSG registry (data/ref/epsg/): index.json and one outline file per extent kept.
// Reads apps.epsg.org/api/v1 live, starting from data/ref/epsg/seeds.json. Records are stored under the path
// js/epsgtools.js asks for ("CoordRefSystem/27700", "Transformation/crs?sourceCRSCode=4277&targetCRSCode=4326"),
// trimmed of links, change lists and aliases, so the tools read the copy exactly as they read the registry.
//   node scripts/build-epsg-snapshot.mjs            write the copy
//   node scripts/build-epsg-snapshot.mjs --check    build into memory, compare with the committed copy, write
//                                                   data/ref/epsg/drift.md and exit 3 if anything differs
// Run by .github/workflows/epsg-drift.yml monthly. Needs network (NODE_USE_ENV_PROXY=1 behind a proxy).
import { readFile, writeFile, mkdir, readdir, unlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { keyOf, trimRecord, roundOutline } from "../js/epsgsnapshot.js";
import { canApply } from "../js/transform.js";

const DIR = fileURLToPath(new URL("../data/ref/epsg/", import.meta.url));
const API = "https://apps.epsg.org/api/v1";
const check = process.argv.includes("--check");
const seeds = JSON.parse(await readFile(DIR + "seeds.json", "utf8"));

let calls = 0;
async function get(path, query = {}) {
  const q = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
  const url = `${API}/${path}/${q.size ? `?${q}` : ""}`;
  for (let attempt = 0; ; attempt++) {
    calls++;
    try {
      const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "Tobler EPSG snapshot (asktobler.com)" }, signal: AbortSignal.timeout(30000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${r.status} for ${path}`);
      return await r.json();
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise((res) => setTimeout(res, 1000 * (attempt + 1)));
    }
  }
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

const records = {};
const put = (path, query, rec) => { if (rec != null) records[keyOf(path, query)] = trimRecord(path, rec); return rec; };
const fetchPut = async (path, query) => (keyOf(path, query) in records ? null : put(path, query, await get(path, query)));

// 1. CRSs and their bases.
const crsCodes = [...new Set([...seeds.crs, ...seeds.crs_ranges.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i))])];
const bases = new Set();
const crsRecs = await pool(crsCodes, 6, async (c) => [c, await get(`CoordRefSystem/${c}`)]);
for (const [c, r] of crsRecs) {
  if (!r) { console.warn(`EPSG:${c} isn't in the registry; left out.`); continue; }
  put(`CoordRefSystem/${c}`, {}, r);
  if (r.Kind === "projected") {
    const p = await get(`ProjectedCoordRefSystem/${c}`);
    put(`ProjectedCoordRefSystem/${c}`, {}, p);
    if (p?.BaseCoordRefSystem?.Code) bases.add(p.BaseCoordRefSystem.Code);
  } else if (/^geo/.test(r.Kind || "")) bases.add(c);
}
for (const t of seeds.targets) bases.add(t);

// 2. Each geographic base: its geodetic record, datum (or ensemble), ellipsoid, prime meridian, units.
const units = new Set([9001, 9104, 9202, 9102, 9110, 9122]);
async function geodetic(code) {
  if (keyOf(`GeodeticCoordRefSystem/${code}`) in records) return;
  const crs = (records[keyOf(`CoordRefSystem/${code}`)]) || put(`CoordRefSystem/${code}`, {}, await get(`CoordRefSystem/${code}`));
  const g = put(`GeodeticCoordRefSystem/${code}`, {}, await get(`GeodeticCoordRefSystem/${code}`));
  const d = g?.Datum || g?.DatumEnsemble;
  if (!d) return;
  const datum = put(`Datum/${d.Code}`, {}, await get(`Datum/${d.Code}`));
  if (datum?.Ellipsoid) { const e = put(`Ellipsoid/${datum.Ellipsoid.Code}`, {}, await get(`Ellipsoid/${datum.Ellipsoid.Code}`)); if (e?.Unit?.Code) units.add(e.Unit.Code); }
  if (datum?.PrimeMeridian) await fetchPut(`PrimeMeridian/${datum.PrimeMeridian.Code}`);
  return crs;
}
await pool([...bases], 4, geodetic);

// 3. Transformations from each base to each target, whichever way the registry stores them.
const pairs = [];
for (const b of bases) for (const t of seeds.targets) if (b !== t && !pairs.some(([x, y]) => (x === t && y === b))) pairs.push([b, t]);
const opCodes = new Set();
await pool(pairs, 4, async ([s, t]) => {
  const q = { sourceCRSCode: s, targetCRSCode: t };
  const r = await get("Transformation/crs", q);
  if (!r) return;
  put("Transformation/crs", q, r);
  // The tools also ask with the codes the other way round; the registry answers the same list.
  put("Transformation/crs", { sourceCRSCode: t, targetCRSCode: s }, r);
  for (const x of r.Results || []) if (!x.Deprecated) opCodes.add(x.Code);
});
const extents = new Set();
await pool([...opCodes], 6, async (c) => {
  const r = put(`Transformation/${c}`, {}, await get(`Transformation/${c}`));
  for (const u of r?.Usage || []) if (u.Extent?.Code) extents.add(u.Extent.Code);
  for (const p of r?.ParameterValues || []) if (p.Unit?.Code) units.add(p.Unit.Code);
  // A pivot CRS an operation runs through must be readable too.
  for (const side of [r?.SourceCrs?.Code, r?.TargetCrs?.Code]) if (side && !bases.has(side)) { bases.add(side); await geodetic(side); }
});
for (const k of Object.keys(records)) { const r = records[k]; for (const u of r.Usage || []) if (u.Extent?.Code) extents.add(u.Extent.Code); }
await pool([...units], 6, (c) => fetchPut(`Unit/${c}`));
await pool([...extents], 6, (c) => fetchPut(`Extent/${c}`));

// 4. Outlines: only for operations Tobler applies (the methods js/transform.js knows, and grid files it holds),
// whose area of use touches a market region. Others are read live, or tested by box, and the record says which.
const regions = Object.entries(seeds.regions).filter(([k]) => k !== "about").map(([, b]) => b);
const touches = (e) => {
  const w = e.BoundingBoxWestBoundLongitude, s = e.BoundingBoxSouthBoundLatitude, ea = e.BoundingBoxEastBoundLongitude, n = e.BoundingBoxNorthBoundLatitude;
  const spans = w <= ea ? [[w, ea]] : [[w, 180], [-180, ea]];
  return regions.some(([rw, rs, re, rn]) => s <= rn && n >= rs && spans.some(([a, b]) => a <= re && b >= rw));
};
const opExtents = new Set();
const applied = (r) => (r.ParameterValues || []).some((p) => p.ParamValueFileRef) ? seeds.grids_held.includes(r.Code) : canApply(r.Method?.Code);
for (const c of opCodes) for (const u of (applied(records[keyOf(`Transformation/${c}`)] || {}) ? records[keyOf(`Transformation/${c}`)].Usage : []) || []) {
  const e = records[keyOf(`Extent/${u.Extent?.Code}`)];
  if (e && touches(e)) opExtents.add(u.Extent.Code);
}
// Practice areas are decided on their outlines (catalogue/geodesy-practice.json), so those are always kept.
const practiceRows = JSON.parse(await readFile(new URL("../catalogue/geodesy-practice.json", import.meta.url), "utf8")).rows;
for (const r of practiceRows) { opExtents.add(r.extent); await fetchPut(`Extent/${r.extent}`); }
const outlines = {};
await pool([...opExtents].sort((a, b) => a - b), 4, async (c) => {
  const g = await get(`Extent/${c}/polygon`);
  if (g) outlines[c] = roundOutline(typeof g === "string" ? JSON.parse(g) : g);
});

// 5. The version in force.
const vh = await get("VersionHistory", { pageSize: 1 });
const last = await get("VersionHistory", { pageSize: 1, page: vh.TotalResults - 1 });
const v = last.Results[0];
const index = {
  about: "Tobler's pinned copy of the EPSG Geodetic Parameter Dataset (IOGP), read by js/epsgsnapshot.js before the live registry. Built by scripts/build-epsg-snapshot.mjs from data/ref/epsg/seeds.json; checked monthly by .github/workflows/epsg-drift.yml. Records are the registry's own, trimmed of links, aliases and change lists. EPSG Dataset terms of use: https://epsg.org/terms-of-use.html.",
  version: { name: v.Name, date: (v.RevisionDate || "").slice(0, 10) },
  built: new Date().toISOString().slice(0, 10),
  outlines: Object.keys(outlines).map(Number).sort((a, b) => a - b),
  records: Object.fromEntries(Object.keys(records).sort().map((k) => [k, records[k]])),
};

// Compare or write.
if (check) {
  const old = JSON.parse(await readFile(DIR + "index.json", "utf8"));
  const lines = [];
  if (old.version.name !== index.version.name) lines.push(`- Registry version ${old.version.name} → ${index.version.name} (${index.version.date}).`);
  const keys = new Set([...Object.keys(old.records), ...Object.keys(index.records)]);
  for (const k of [...keys].sort()) {
    const a = old.records[k], b = index.records[k];
    if (!a) lines.push(`- New: ${k}${b.Name ? ` (${b.Name})` : ""}.`);
    else if (!b) lines.push(`- Gone: ${k}${a.Name ? ` (${a.Name})` : ""}.`);
    else if (JSON.stringify(a) !== JSON.stringify(b)) {
      const what = ["Deprecated", "Deprecations", "Supersessions", "Accuracy", "ParameterValues", "Usage", "Name", "Results"].filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]));
      lines.push(`- Changed: ${k}${b.Name ? ` (${b.Name})` : ""}: ${what.join(", ") || "other fields"}.`);
    }
  }
  for (const c of new Set([...old.outlines, ...index.outlines])) {
    if (!old.outlines.includes(c)) lines.push(`- New outline: Extent ${c}.`);
    else if (!index.outlines.includes(c)) lines.push(`- Outline no longer kept: Extent ${c}.`);
    else {
      const was = await readFile(`${DIR}extent-${c}.json`, "utf8").catch(() => "");
      if (was.trim() !== JSON.stringify(outlines[c])) lines.push(`- Outline changed: Extent ${c}.`);
    }
  }
  console.log(`${calls} registry calls; ${lines.length} difference${lines.length === 1 ? "" : "s"}.`);
  if (!lines.length) process.exit(0);
  await writeFile(DIR + "drift.md", `# EPSG drift, ${index.built}\n\nThe live registry (${index.version.name}, ${index.version.date}) differs from Tobler's pinned copy (${old.version.name}). Rebuild with \`node scripts/build-epsg-snapshot.mjs\` once the changes are read; a superseded or deprecated operation Tobler uses is a decision, not a refresh.\n\n${lines.join("\n")}\n`);
  console.log(lines.join("\n"));
  process.exit(3);
}
await mkdir(DIR, { recursive: true });
for (const f of await readdir(DIR)) if (/^extent-\d+\.json$/.test(f)) await unlink(DIR + f);
for (const [c, g] of Object.entries(outlines)) await writeFile(`${DIR}extent-${c}.json`, JSON.stringify(g) + "\n");
await writeFile(DIR + "index.json", JSON.stringify(index) + "\n");
console.log(`EPSG ${index.version.name}: ${Object.keys(index.records).length} records, ${index.outlines.length} outlines, ${calls} registry calls.`);
