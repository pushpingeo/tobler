// Reference layers (Natural Earth) and the questions the workspace asks of any shape:
// how big is it, where is it, how far from the coast, what towns are near, and what scale of work is it.
// No DOM here, so it runs in the page and in the tests.
import * as turf from "./vendor/turf.js";
import { nearestKm } from "./nearness.js";
import { REGION_FILES } from "./regionfiles.js";
import * as M from "./measure.js";

export const REF_LAYERS = ["countries", "coastline", "places", "rivers", "lakes"]; // and towns/, loaded by cell

// Loads layers on first use. fetchJson(name) returns the parsed file; the page passes a fetch-based one.
// get(layer): the whole file. near(layer, box): for a packed layer (scripts/build-ref-packs.mjs: countries, coastline
// and the region files; H16, 15 Dec), the features whose box meets `box`, in the whole file's order, with the file's
// own top-level fields: what every box-narrowed question here reads, loading only the packs that could hold them
// (a phone's first place loaded the whole world's countries and coastline). packs(layer) and pack(layer, p) are for
// a search that widens pack by pack (coastDistance).
export function createReference(fetchJson) {
  const cache = {};
  const get = (name) => (cache[name] ||= fetchJson(name).then((j) => prepare(name, j)));
  const packs = (layer) => get(`packs/${layer}/index`);
  const pack = (layer, p) => get(`packs/${layer}/${p.f}`);
  const near = async (layer, box) => {
    const ix = await packs(layer);
    const parts = await Promise.all(ix.packs.filter((p) => boxesMeet(p.bbox, box)).map((p) => pack(layer, p)));
    return gather(ix, parts, (f) => boxesMeet(f.bbox, box));
  };
  // The world's places that could have this exact name (H22, 15 Dec): only the pack for its first letter
  // (scripts/build-ref-packs.mjs packNames), so a name search doesn't load the whole of places.json. The rows come in
  // the file's order. If the packs can't be read, the whole file, as before.
  const placesNamed = async (term) => {
    const k = Array.from(String(term ?? "").toLowerCase().trim())[0];
    if (k === undefined) return [];
    try {
      const ix = await get("packs/places-names/index");
      const p = ix.packs.find((x) => x.key === k);
      return p ? await get(`packs/places-names/${p.f}`) : [];
    } catch { return get("places"); }
  };
  return { get, near, packs, pack, placesNamed, loaded: () => Object.keys(cache) };
}
// Features from packs, back in the whole file's order (a question that stops at its first match, like countryAt,
// then answers as it did on the whole file).
function gather(ix, parts, keep = () => true) {
  const rows = [];
  for (const part of parts) part.features.forEach((f, k) => { if (keep(f)) rows.push([part.i[k], f]); });
  rows.sort((a, b) => a[0] - b[0]);
  return { ...ix.head, features: rows.map(([, f]) => f) };
}

function prepare(name, j) {
  if (name === "towns/index" || /^packs\/[^/]+\/index$/.test(name)) return j;
  if (name === "places" || name.startsWith("towns/") || name.startsWith("packs/places-names/")) {
    const ix = Object.fromEntries(j.fields.map((f, i) => [f, i]));
    const country = j.countries ? (r) => j.countries[r[ix.country]] : (r) => r[ix.country];
    return j.rows.map((r) => ({ lon: r[ix.lon], lat: r[ix.lat], name: r[ix.name], country: country(r), region: r[ix.region], pop: r[ix.pop], rank: r[ix.rank] }));
  }
  for (const f of j.features) f.bbox = turf.bbox(f);
  return j;
}

// ---- scale ----------------------------------------------------------------------
// Local: a site (up to ~50 km across). Regional: a block, basin or province (up to ~1,000 km). Global: bigger.
export const SCALES = {
  local: { label: "Local", hint: "a site, up to about 50 km across" },
  regional: { label: "Regional", hint: "a block, basin or province, up to about 1,000 km across" },
  global: { label: "Global", hint: "a country or more" },
};

export function extentKm(feature) {
  const [w, s, e, n] = turf.bbox(feature);
  const midLat = (s + n) / 2;
  const across = M.distanceKm([w, midLat], [e, midLat]);
  const down = M.distanceKm([w, s], [w, n]);
  return Math.max(across, down);
}

export const scaleForKm = (km) => (km <= 50 ? "local" : km <= 1000 ? "regional" : "global");

// From the geometry's size. A point has no size, so it's local unless the zoom or the request says otherwise.
export function deduceScale(feature) {
  if (feature.geometry.type === "Point") return "local";
  return scaleForKm(extentKm(feature));
}

// From the map view: how wide the visible map is, [west, south, east, north] in degrees.
export function viewKm([w, s, e, n]) {
  const midLat = Math.max(-85, Math.min(85, (s + n) / 2));
  const across = Math.min(e - w, 360) * M.degreeKm(midLat).lon;
  const down = M.distanceKm([0, Math.max(-85, s)], [0, Math.min(85, n)]);
  return Math.min(across, down) || Math.max(across, down);
}

// Where a place's scale came from, in the order it's decided: the request, the size, the zoom; or set by the person.
export const SCALE_FROM = {
  request: "Worked out from what you asked",
  size: "Worked out from the size",
  zoom: "Worked out from the zoom level when the point was dropped",
  you: "Set by you",
};

// ---- measuring ----------------------------------------------------------------------
export function measure(feature) {
  const g = feature.geometry;
  const out = { type: g.type, centroid: turf.centroid(feature).geometry.coordinates.map((v) => round(v, 5)) };
  if (g.type === "Polygon" || g.type === "MultiPolygon") {
    out.area_km2 = round(M.areaKm2(feature), 3);
    out.perimeter_km = round(M.lengthKm(outline(feature)), 2);
  }
  if (g.type === "LineString" || g.type === "MultiLineString") out.length_km = round(M.lengthKm(feature), 2);
  if (g.type !== "Point") out.extent_km = round(extentKm(feature), 2);
  return out;
}

function outline(feature) {
  const rings = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  return { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: rings.flat() } };
}

// ---- where is it --------------------------------------------------------------------
const inBox = ([x, y], [w, s, e, n]) => x >= w && x <= e && y >= s && y <= n;
const boxesMeet = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

export function countryAt(countries, lonlat) {
  for (const f of countries.features) {
    if (inBox(lonlat, f.bbox) && turf.booleanPointInPolygon(lonlat, f)) return f.properties;
  }
  return null;
}

// Countries a shape touches, largest overlap not computed (bbox + intersect test only).
export function countriesTouched(countries, feature) {
  if (feature.geometry.type === "Point") {
    const c = countryAt(countries, feature.geometry.coordinates);
    return c ? [c] : [];
  }
  return touching(countries, feature).map((f) => f.properties);
}
// Country features a shape meets: box test, then the shape's edges against the country's (js/nearness.js, the shape
// prepared once), which is far quicker than turf's intersect on a detailed site; turf if that can't measure it.
function touching(countries, feature) {
  const b = turf.bbox(feature);
  return countries.features.filter((f) => {
    if (!boxesMeet(b, f.bbox)) return false;
    const d = nearestKm(feature.geometry, f.geometry);
    return d != null ? d === 0 : turf.booleanIntersects(f, feature);
  });
}

// Each touched country's share of an area, from a grid of sample points (Rob's Miri log, 18 Nov: Miri Division
// came out "across Indonesia, Malaysia and Brunei" because 1:10m borders clip its edge). Countries holding less
// than `minShare` are only touched at the edge, which at this resolution (about a kilometre) may not be real.
export function countrySplit(countries, feature, { minShare = 0.02, grid = 30 } = {}) {
  if (feature.geometry.type === "Point") return { main: countriesTouched(countries, feature).map((c) => c.name), edge: [] };
  const touched = touching(countries, feature);
  if (!/Polygon/.test(feature.geometry.type) || touched.length < 2) return { main: touched.map((f) => f.properties.name), edge: [] };
  const [w, s, e, n] = turf.bbox(feature);
  const count = new Map(touched.map((f) => [f.properties.name, 0]));
  let inside = 0;
  for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
    const pt = [w + (e - w) * (i + 0.5) / grid, s + (n - s) * (j + 0.5) / grid];
    if (!turf.booleanPointInPolygon(pt, feature)) continue;
    inside++;
    const c = touched.find((f) => inBox(pt, f.bbox) && turf.booleanPointInPolygon(pt, f));
    if (c) count.set(c.properties.name, count.get(c.properties.name) + 1);
  }
  if (inside < 20) return { main: touched.map((f) => f.properties.name), edge: [] }; // too thin to sample: say all
  const main = [...count].filter(([, k]) => k / inside >= minShare).sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const edge = [...count].filter(([, k]) => k / inside < minShare).map(([name]) => name);
  return main.length ? { main, edge } : { main: touched.map((f) => f.properties.name), edge: [] };
}

// Distance in km from a point to the nearest coastline. Searches lines whose boxes are close enough first.
export function coastDistanceKm(coastline, lonlat) {
  return round(nearestCoastKm(coastline.features, lonlat), 1);
}
// The same, reading the coastline's packs nearest first: a pack whose box is further than the best found so far
// can't hold a closer line (each line's box lies inside its pack's, so the line's lower bound is at least the pack's,
// and the whole-file search would have stopped before it). Same answer as coastDistanceKm on the whole file.
export async function coastDistance(ref, lonlat) {
  const ix = await ref.packs("coastline");
  const order = ix.packs.map((p) => ({ p, lower: lowerKm(p.bbox, lonlat) })).sort((a, b) => a.lower - b.lower);
  let best = Infinity;
  for (const { p, lower } of order) {
    if (lower > best) break;
    best = Math.min(best, nearestCoastKm((await ref.pack("coastline", p)).features, lonlat, best));
  }
  return round(best, 1);
}
// A lower bound on the distance from a point to anything inside a box (5% under, for the flattening).
function lowerKm([w, s, e, n], lonlat) {
  const k = M.degreeKm(lonlat[1]);
  const dx = Math.max(w - lonlat[0], 0, lonlat[0] - e) * k.lon;
  const dy = Math.max(s - lonlat[1], 0, lonlat[1] - n) * M.degreeKm(0).lat;
  return Math.hypot(dx, dy) * 0.95;
}
function nearestCoastKm(features, lonlat, best = Infinity) {
  const scored = features.map((f) => ({ f, lower: lowerKm(f.bbox, lonlat) })).sort((a, b) => a.lower - b.lower);
  for (const { f, lower } of scored) {
    if (lower > best) break;
    const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const c of lines) {
      if (c.length < 2) continue;
      const d = M.pointToLineKm(lonlat, turf.lineString(c));
      if (d < best) best = d;
    }
  }
  return best;
}

// Nearest towns and cities. minPop filters out small places for wide views.
export function nearestPlaces(places, lonlat, { n = 3, minPop = 0, maxKm = Infinity } = {}) {
  return places
    .filter((p) => p.pop >= minPop)
    .map((p) => ({ ...p, km: M.distanceKm(lonlat, [p.lon, p.lat]) }))
    .filter((p) => p.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, n)
    .map((p) => ({ name: p.name, region: p.region, country: p.country, pop: p.pop, km: round(p.km, 1) }));
}

// Nearest towns from GeoNames (data/ref/towns, every place of 1,000 people or more, built by
// scripts/build-towns.mjs), loading only the 5° cells that could hold them: the site's own cell first, then any
// cell whose edge is closer than the nth town found so far (or, with none yet, out to two cells). Natural Earth's
// populated places (57 in the UK) left Moffat and Livingston out, so a site 5 km from Moffat was "near Dumfries,
// 26.8 km" (known fault 5). Returns null if the towns layer can't be loaded, so the caller can fall back.
export async function nearestTowns(ref, lonlat, { n = 3, minPop = 0 } = {}) {
  let index;
  try { index = await ref.get("towns/index"); } catch { return null; }
  const deg = index.cell_deg, [lon, lat] = lonlat;
  const cx = Math.floor((Math.min(lon, 179.9999) + 180) / deg), cy = Math.floor((Math.min(lat, 89.9999) + 90) / deg);
  const loaded = new Set(), found = [];
  const load = async (x, y) => {
    const key = `${((x % (360 / deg)) + 360 / deg) % (360 / deg)}_${y}`;
    if (loaded.has(key) || y < 0 || y >= 180 / deg) return;
    loaded.add(key);
    if (!index.cells[key]) return;
    for (const t of await ref.get(`towns/${key}`)) {
      if (t.pop < minPop) continue;
      found.push({ name: t.name, country: t.country, pop: t.pop, km: M.distanceKm(lonlat, [t.lon, t.lat]) });
    }
  };
  // The least distance from the point to a cell, in km (a lower bound: a degree of longitude at the cell's
  // nearest latitude, never less than the point's own).
  const cellKm = (x, y) => {
    const w = x * deg - 180, s = y * deg - 90;
    const dLat = Math.max(s - lat, 0, lat - (s + deg)) * M.degreeKm(0).lat; // the shortest degree of latitude
    const nearLat = Math.max(s, Math.min(lat, s + deg));
    const dLon = Math.max(w - lon, 0, lon - (w + deg));
    return Math.hypot(dLat, Math.min(dLon, 360 - dLon) * M.degreeKm(nearLat).lon * 0.99);
  };
  await load(cx, cy);
  for (let ring = 1; ring <= 2; ring++) {
    found.sort((a, b) => a.km - b.km);
    const limit = found.length >= n ? found[n - 1].km : Infinity;
    const want = [];
    for (let x = cx - ring; x <= cx + ring; x++) for (let y = cy - ring; y <= cy + ring; y++) {
      if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) === ring && cellKm(x, y) < limit) want.push([x, y]);
    }
    if (!want.length) break;
    await Promise.all(want.map(([x, y]) => load(x, y)));
  }
  found.sort((a, b) => a.km - b.km);
  return found.slice(0, n).map((t) => ({ ...t, km: round(t.km, 1) }));
}

export const TOWNS_SOURCE = "GeoNames (geonames.org, CC BY 4.0), places of 1,000 people or more";

// The largest places inside a polygon, and how many there are.
export function placesInside(places, feature, n = 3) {
  const b = turf.bbox(feature);
  const inside = places.filter((p) => inBox([p.lon, p.lat], b) && turf.booleanPointInPolygon([p.lon, p.lat], feature));
  inside.sort((a, b2) => b2.pop - a.pop);
  return { count: inside.length, largest: inside.slice(0, n).map((p) => ({ name: p.name, country: p.country, pop: p.pop })) };
}

// Everything the workspace says about a shape. Loads only the layers it needs.
export async function describe(ref, feature) {
  const m = measure(feature);
  const scale = deduceScale(feature);
  const anchor = feature.geometry.type === "Point" ? feature.geometry.coordinates : m.centroid;
  // Only the countries whose box meets the shape's (and its anchor's): all that countryAt and countrySplit test.
  const [w, s, e, n] = turf.bbox(feature);
  const countries = await ref.near("countries", [Math.min(w, anchor[0]), Math.min(s, anchor[1]), Math.max(e, anchor[0]), Math.max(n, anchor[1])]);
  const split = countrySplit(countries, feature);
  const at = countryAt(countries, anchor);
  // For a wide area, distances from its middle mean little: list the biggest places inside it instead.
  const wide = scale !== "local" && /Polygon/.test(feature.geometry.type);
  const minPop = scale === "local" ? 0 : 100000;
  // The world map is good to about a kilometre, so a coastal site on it can fall in the sea (10 Dec: the Granton
  // gasworks in Edinburgh, 400 m inland, was screened as offshore, and Leith docks the same). Before calling a site
  // offshore, the finer national outlines Tobler holds (ONS, CBS, ABS; clipped to the coast) have their say: on land
  // where one of their top-level areas contains or touches the site.
  const land = !at && split.main.length === 0 ? await landFromRegions(ref, feature) : null;
  const towns = wide ? null : await nearestTowns(ref, anchor, { n: 3, minPop });
  // The world's places only when they're read: a wide area's biggest places, or when the towns cells failed.
  const places = wide || !towns ? await ref.get("places") : null;
  const near = wide ? [] : towns || nearestPlaces(places, anchor, { n: 3, minPop });
  return {
    ...m,
    scale,
    countries: land ? [land.country] : split.main,
    ...(split.edge.length ? { touches_at_edge: split.edge } : {}),
    offshore: !land && !at && split.main.length === 0,
    ...(land ? { land_from: land.label } : {}),
    coast_km: wide ? null : await coastDistance(ref, anchor),
    nearest_places: near,
    places_inside: wide ? placesInside(places, feature, 3) : undefined,
    ...(partsOf(feature) ? { parts: partsOf(feature) } : {}),
    ...(towns ? { towns_source: TOWNS_SOURCE } : {}),
    source: `Natural Earth (public domain), 1:10m. Good to about a kilometre; site-scale work uses OpenStreetMap.${land ? ` On land from the ${land.label}, which the world map puts in the sea here.` : ""}${towns ? ` Towns: ${TOWNS_SOURCE}.` : ""}`,
  };
}

// Land from the finer national outlines (js/regionfiles.js): { country, label } when a top-level area (a UK nation, a
// Dutch province, an Australian state) contains or touches the site, else null: the rule the world map uses for one
// country (countrySplit counts any touch). A file outside the site's box isn't
// loaded; one that can't be loaded leaves the world map's answer (sea), as before.
export async function landFromRegions(ref, feature) {
  const g = feature?.geometry;
  if (!g?.coordinates) return null;
  const sb = turf.bbox(feature);
  for (const r of REGION_FILES) {
    const w = r.window;
    if (sb[2] < w[0] || sb[0] > w[2] || sb[3] < w[1] || sb[1] > w[3]) continue;
    let fc;
    try { fc = await ref.near(r.layer, sb); } catch { continue; } // the areas whose box meets the site's: all the loop tests
    const top = fc?.about?.kind || "nation";
    for (const f of fc?.features || []) {
      if (f.properties?.kind !== top || !f.geometry) continue;
      const fb = f.bbox || (f.bbox = turf.bbox(f));
      if (sb[2] < fb[0] || sb[0] > fb[2] || sb[3] < fb[1] || sb[1] > fb[3]) continue; // the box only narrows
      // The same test as the world map's (touching, above): a shape meets an area when its nearest distance is 0.
      const d = g.type === "Point" ? null : nearestKm(g, f.geometry);
      const hit = g.type === "Point" ? turf.booleanPointInPolygon(g.coordinates, f) : d != null ? d === 0 : turf.booleanIntersects(feature, f);
      if (hit) return { country: r.country, label: r.label };
    }
  }
  return null;
}

// A site in several pieces (known fault 67, 5 Dec: through MCP a two-part red line read only "MultiPolygon", and the
// host worked out "the small one 4–5 km east" from raw coordinates: geometry in a model's head). How many parts, their
// sizes (largest first, up to five, and the smallest) and how far apart, measured in code: the shortest edge-to-edge distance between any
// two parts (nearest), and the furthest any part sits from its nearest neighbour (furthest), both geodesic
// (js/nearness.js). Gaps only up to 12 parts, where pairs stay cheap. Kept by geometry so a summary per turn costs once.
const MAX_GAP_PARTS = 12;
const partsCache = new WeakMap();
export function partsOf(feature) {
  const g = feature?.geometry;
  if (g?.type !== "MultiPolygon" || g.coordinates.length < 2) return null;
  if (partsCache.has(g)) return partsCache.get(g);
  const polys = g.coordinates.map((c) => ({ type: "Polygon", coordinates: c }));
  const areas = polys.map((p) => M.areaKm2({ type: "Feature", properties: {}, geometry: p }));
  const out = { count: polys.length, areas_km2: [...areas].sort((a, b) => b - a).slice(0, 5).map((a) => round(a, 3)), smallest_km2: round(Math.min(...areas), 3) };
  if (polys.length <= MAX_GAP_PARTS) {
    const near = polys.map(() => Infinity);
    let ok = true;
    for (let i = 0; i < polys.length && ok; i++) for (let j = i + 1; j < polys.length; j++) {
      const d = nearestKm(polys[i], polys[j]);
      if (d == null) { ok = false; break; }
      near[i] = Math.min(near[i], d); near[j] = Math.min(near[j], d);
    }
    if (ok) out.gap_km = { nearest: round(Math.min(...near), 3), furthest: round(Math.max(...near), 3) };
  }
  partsCache.set(g, out);
  return out;
}
function partsWords(p, f) {
  const sizes = p.areas_km2.map((a) => f.area(a));
  const gap = (km) => (km === 0 ? "touching" : `${f.dist(km)} apart`);
  if (p.count === 2) return `in 2 parts (${sizes[0]} and ${sizes[1]}${p.gap_km ? `, ${gap(p.gap_km.nearest)}` : ""})`;
  const g = p.gap_km;
  const spread = !g ? "" : g.furthest === 0 ? ", all touching" : g.nearest === g.furthest ? `, each ${f.dist(g.furthest)} from the next`
    : `, ${g.nearest === 0 ? "some touching" : `the closest ${f.dist(g.nearest)} apart`}; the most outlying ${f.dist(g.furthest)} from any other`;
  return `in ${p.count} parts (largest ${sizes[0]}, smallest ${f.area(p.smallest_km2)}${spread})`;
}

// One line a person can read, e.g. "3.0 km² · offshore, 98 km from the coast · nearest town Peterhead (UK), 180 km".
// `f` formats distances (km) and areas (km²): metric by default; the page passes its display units (js/units.js), so
// code converts and no text is rewritten afterwards.
const METRIC = { dist: (km) => `${fmtNum(km)} km`, area: (km2) => fmtArea(km2) };
// withParts: say how a site in several pieces is split (partsOf). Off where the line goes into a screen's own prompt
// or record (js/ntrrun.js), so it can't change a run's answer; on for what the host and the page read about a place.
export function summaryLine(d, f = METRIC, { withParts = false } = {}) {
  const pieces = withParts && d.parts ? ` ${partsWords(d.parts, f)}` : "";
  const size = d.area_km2 != null ? `${f.area(d.area_km2)}${pieces}` : d.length_km != null ? `${f.dist(d.length_km)} long` : "A point";
  const coast = d.coast_km != null && d.coast_km < 50 ? `, ${f.dist(d.coast_km)} from the coast` : "";
  const where = d.offshore
    ? `offshore${d.coast_km != null ? `, ${f.dist(d.coast_km)} from the coast` : ""}`
    : d.countries.length > 3 ? `across ${d.countries.length} countries`
    : d.countries.length > 1 ? `across ${listOf(d.countries)}` : `in ${d.countries[0] || "an unnamed area"}${coast}`;
  const edge = d.touches_at_edge?.length ? `touching ${listOf(d.touches_at_edge)} at its edge` : "";
  const p = d.nearest_places[0];
  const big = d.places_inside?.largest[0];
  const near = p ? `nearest town ${p.name}${p.country && (d.offshore || d.countries.length !== 1 || p.country !== d.countries[0]) ? ` (${p.country})` : ""}, ${f.dist(p.km)}`
    : big ? `largest city ${big.name}` : "";
  return [size, where, edge, near].filter(Boolean).join(", ");
}

export function fmtArea(km2) {
  if (km2 < 0.01) return `${Math.round(km2 * 1e6).toLocaleString("en-GB")} m²`;
  if (km2 < 1) return `${round(km2 * 100, 1)} ha`;
  return `${fmtNum(km2)} km²`;
}
export function fmtNum(v) {
  if (!isFinite(v)) return "–";
  return v >= 100 ? Math.round(v).toLocaleString("en-GB") : v >= 10 ? round(v, 1).toString() : round(v, 2).toString();
}
const listOf = (a) => (a.length <= 2 ? a.join(" and ") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
function round(v, d) { const k = 10 ** d; return Math.round(v * k) / k; }
