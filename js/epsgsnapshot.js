// Tobler's pinned copy of the EPSG registry (data/ref/epsg/), read before the live registry.
// The copy holds the registry's own records for the CRSs and operations Tobler's markets use, under the paths
// js/epsgtools.js asks for, so the tools can't tell a pinned answer from a live one except by asking servedFrom().
// A path the copy doesn't hold goes to the live registry (host.epsg) when one is connected; the answer is marked
// "live" so the record can say so. The copy is fetched once, on the first question, never at page load.
// Built by scripts/build-epsg-snapshot.mjs; .github/workflows/epsg-drift.yml checks it monthly.

// What each kind of record keeps: the fields the tools read, plus what the drift check compares (supersessions,
// deprecations, revision dates). A nested spec keeps only its own fields; true keeps a value as given.
const REF = { Code: true, Name: true };
const USAGE = [{ Extent: REF, Scope: { Name: true } }];
const LIFE = { Deprecated: true, Deprecations: [{ Reason: true, ReplacedBy: REF, Replacement: REF, Date: true }], Supersessions: [{ SupersededBy: REF, Year: true }], RevisionDate: true };
const KEEP = {
  CoordRefSystem: { Code: true, Name: true, Kind: true, CoordSys: REF, Usage: USAGE, ...LIFE },
  ProjectedCoordRefSystem: { Code: true, BaseCoordRefSystem: REF, Projection: REF },
  GeodeticCoordRefSystem: { Code: true, Name: true, Kind: true, Datum: REF, DatumEnsemble: REF, ...LIFE },
  Datum: { Code: true, Name: true, Type: true, Ellipsoid: REF, PrimeMeridian: REF, ...LIFE },
  Ellipsoid: { Code: true, Name: true, SemiMajorAxis: true, SemiMinorAxis: true, InverseFlattening: true, Unit: REF, ...LIFE },
  PrimeMeridian: { Code: true, Name: true, GreenwichLongitude: true, Unit: REF },
  Unit: { Code: true, Name: true, Type: true, FactorB: true, FactorC: true },
  Extent: { Code: true, Name: true, Description: true, BoundingBoxSouthBoundLatitude: true, BoundingBoxWestBoundLongitude: true, BoundingBoxEastBoundLongitude: true, BoundingBoxNorthBoundLatitude: true, RevisionDate: true },
  Transformation: { Code: true, Name: true, Accuracy: true, CoordTfmVersion: true, Method: REF, SourceCrs: REF, TargetCrs: REF, Usage: USAGE,
    ParameterValues: [{ ParameterCode: true, Name: true, ParameterValue: true, ParamValueFileRef: true, Unit: REF, SignReversible: true }], Remark: true, ...LIFE },
  "Transformation/crs": { Results: [{ Code: true, Name: true, Deprecated: true, Superseded: true }], TotalResults: true },
};
function pick(x, spec) {
  if (x == null || spec === true) return x;
  if (Array.isArray(spec)) return Array.isArray(x) ? x.map((y) => pick(y, spec[0])) : x;
  if (typeof x !== "object") return x;
  const out = {};
  for (const [k, sub] of Object.entries(spec)) if (x[k] !== undefined) out[k] = pick(x[k], sub);
  return out;
}

// The key a record is stored under: the path, then the query sorted, with values as strings.
export function keyOf(path, query = {}) {
  const p = String(path).replace(/^\/+|\/+$/g, "");
  const q = Object.entries(query || {}).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return q.length ? `${p}?${new URLSearchParams(q)}` : p;
}

// The registry's record without what no tool reads. A transformation's remark is cut where the tools cut it.
export function trimRecord(path, rec) {
  const p = String(path).replace(/^\/+|\/+$/g, "");
  const kind = p === "Transformation/crs" ? p : p.split("/")[0];
  const spec = KEEP[kind];
  if (!spec) return rec;
  const out = pick(rec, spec);
  if (typeof out.Remark === "string") out.Remark = out.Remark.slice(0, 240);
  return out;
}

// Outlines to seven decimals (about a centimetre): the registry's own vertices, no simplification.
export function roundOutline(g) {
  const r = (c) => (typeof c[0] === "number" ? c.map((v) => Math.round(v * 1e7) / 1e7) : c.map(r));
  return { type: g.type, coordinates: r(g.coordinates) };
}

// A page lists its data files' versioned addresses in <script id="asset-versions"> (scripts/stamp.mjs).
export function stampedUrl(u) {
  if (typeof document === "undefined") return null;
  let map = null;
  try { map = JSON.parse(document.getElementById("asset-versions")?.textContent || "null"); } catch { map = null; }
  if (!map) return null;
  const rel = u.pathname.slice(new URL("../", import.meta.url).pathname.length);
  return map[rel] ? new URL(map[rel], document.baseURI) : null;
}
async function fetchJson(u) {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u.pathname} couldn't be read (${r.status}).`);
  return r.json();
}

const served = new WeakMap();
// "pinned" or "live" for a record the pinned registry returned (undefined for anything else).
export const servedFrom = (rec) => (rec && typeof rec === "object" ? served.get(rec) : undefined);

// Load the copy once. In a page, from the site; in Node (tests, MCP, the gate), from disk.
let loaded = null;
export function loadSnapshot(base = new URL("../data/ref/epsg/", import.meta.url)) {
  if (loaded) return loaded;
  loaded = (async () => {
    const read = async (name, v) => {
      const u = new URL(name, base);
      // A page's stamped address (its asset-versions map), else the copy's version on the outline files.
      if (u.protocol !== "file:") { const s = stampedUrl(u); if (s) return fetchJson(s); if (v) u.searchParams.set("v", v); }
      if (u.protocol === "file:") { const { readFile } = await import("node:fs/promises"); return JSON.parse(await readFile(u, "utf8")); }
      const r = await fetch(u);
      if (!r.ok) throw new Error(`The pinned EPSG copy couldn't be read (${r.status}).`);
      return r.json();
    };
    const index = await read("index.json");
    const outlines = new Map();
    return {
      version: index.version, records: index.records, outlineCodes: new Set(index.outlines),
      outline: (c) => { if (!outlines.has(c)) outlines.set(c, read(`extent-${c}.json`, index.version.name)); return outlines.get(c); },
    };
  })();
  loaded.catch(() => { loaded = null; });
  return loaded;
}

// Tobler's practice rows (catalogue/geodesy-practice.json): which operation is approved for a source CRS in an area.
let practice = null;
export function loadPractice(url = new URL("../catalogue/geodesy-practice.json", import.meta.url)) {
  if (practice) return practice;
  practice = (async () => {
    if (url.protocol === "file:") { const { readFile } = await import("node:fs/promises"); return JSON.parse(await readFile(url, "utf8")); }
    const r = await fetch(stampedUrl(url) || url);
    if (!r.ok) throw new Error(`Tobler's geodesy practice couldn't be read (${r.status}).`);
    return r.json();
  })();
  practice.catch(() => { practice = null; });
  return practice;
}

// host.epsg's shape ({ path, query } → record), answered from the copy first. live may be null (offline): then a
// path the copy doesn't hold throws, which the tools treat as "not checked". opts.load replaces the loader (tests).
export function pinnedEpsg(live, { load = loadSnapshot } = {}) {
  const ask = async ({ path, query = {} }) => {
    let s = null;
    try { s = await load(); } catch { s = null; }
    if (s) {
      const p = String(path).replace(/^\/+|\/+$/g, "");
      const m = p.match(/^Extent\/(\d+)\/polygon$/);
      if (m && s.outlineCodes.has(+m[1])) return mark(structuredClone(await s.outline(+m[1])), "pinned");
      if (p === "VersionHistory") return mark({ TotalResults: 1, Results: [{ Name: s.version.name, RevisionDate: s.version.date }] }, "pinned");
      const k = keyOf(p, query);
      if (k in s.records) return mark(structuredClone(s.records[k]), "pinned");
    }
    if (!live) throw new Error(`EPSG: ${path} isn't in Tobler's pinned copy of the registry, and the live registry isn't connected here.`);
    const r = await live({ path, query });
    return mark(r, "live");
  };
  ask.pinned = true;
  ask.live = !!live;
  ask.version = async () => { try { return (await load()).version; } catch { return null; } };
  return ask;
}
function mark(r, how) { if (r && typeof r === "object") served.set(r, how); return r; }
