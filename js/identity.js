// When are two features the same thing? One answer for every place in Tobler that matches, merges or de-duplicates
// (identity review, 7 Dec 2026: claude/identity-and-counting-review-2026-12-07.md, section 4; Rob's call 1). Before
// this, six places each decided their own way and three used a name, including a layer's title standing in for a
// missing one: five unnamed parcels counted as 2, two different "Mill Farm"s as 1, two registers' place 12345 as 1, and
// one designation in two parts as 2 (fault 64, Garvary).
//
// The four rules:
//   1. Within one layer, a publisher's id (the binding's code field) groups the pieces of one thing, whatever their
//      distances from the site.
//   2. Across layers, a code counts only between layers that declare the same id_scheme on their bindings (England's
//      and JNCC's Natura 2000 site codes; the Australian Heritage Database's PLACE_ID). Otherwise two features from
//      different layers are one thing only by the same shape (js/siterole.js sameShape, when the person's "merge
//      shapes" switch is on), or a proper name and the features themselves touching (within TOUCH_KM).
//   3. Only a proper name from the layer's name field is a name. A layer's title, OpenStreetMap's stock names
//      ("Reservoir", "Power line (132 kV)"), pickName's fallbacks (a description, a type) and class labels are marked
//      unnamed where the feature is made, and never make two features one.
//   4. No identity, no merge. Two unnamed, uncoded features are two, unless rule 1 or the shape says otherwise. A
//      proper name with the pieces touching joins the parts of one designation that has no code (rule 2's test, used
//      within a layer too).
// "Similar distance from the site" is never a test: it's a ring, not a place.
//
// Lines (roads, rivers, power lines) come in pieces: unnamed pieces that share a point are one line (strandsOf),
// everywhere in reach (osmchecks), and named pieces of one line are joined by rule 4's name and touching.
import { nearestKm } from "./nearness.js";

// "A few tens of metres" (review, rule 2): two parts of one site drawn as separate shapes meet, or nearly; two things
// that merely share a name are rarely this close. 50 m, the same as "adjacent" (js/relation.js).
export const TOUCH_KM = 0.05;

// A name as compared: case and punctuation dropped.
export const normName = (v) => String(v ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// The code as compared: trimmed, upper case; null when there isn't one.
export const normCode = (v) => (v == null || String(v).trim() === "" ? null : String(v).trim().toUpperCase());

// Where a feature's name came from, as the feature-maker records it (name_from), and whether that is a proper name.
// field: the binding's name field. key: a field called just "name" (or naam, nom, site_name…: pickName's first tier).
// fallback: pickName's later tiers (a field that looks name-ish, a description or type). title: the layer's title.
// stock: a name Tobler made from a feature's kind (OpenStreetMap's "Reservoir"). class: a class label.
export const NAME_FROM = ["field", "key", "fallback", "title", "stock", "class"];
export const isProperFrom = (from) => from === "field" || from === "key";

// Whether a feature has a proper name to match on.
export const named = (f) => !f.unnamed && !!normName(f.name);

const boxNear = (a, b, km) => {
  if (!a || !b) return true; // no box: let the real measure decide
  const pad = km / 111 + 1e-9; // degrees of latitude; longitude is looser, which only lets more pairs through
  const padX = pad / Math.max(0.2, Math.cos((((a[1] + a[3]) / 2) * Math.PI) / 180));
  return a[0] - padX <= b[2] && b[0] - padX <= a[2] && a[1] - pad <= b[3] && b[1] - pad <= a[3];
};

// Whether two features' own shapes touch or come within km of each other. distance(a, b) may be given (tests); else
// the planar-nearest measure (js/nearness.js). A geometry that can't be measured doesn't touch.
export function touching(a, b, { km = TOUCH_KM, distance = null } = {}) {
  if (!a?.geometry || !b?.geometry) return false;
  if (!boxNear(a.bbox, b.bbox, km)) return false;
  let d = null;
  try { d = distance ? distance(a.geometry, b.geometry) : nearestKm(a.geometry, b.geometry); } catch { d = null; }
  return d != null && d <= km + 1e-9;
}

// Two features' own extents describe the same thing: boxes overlapping almost completely (IoU 0.9 or more), or two
// points within about 50 m. Only a cheap first test before sameShape.
export function sameExtent(a, b, { iou = 0.9, pointDeg = 0.0005 } = {}) {
  if (!a || !b) return false;
  const pt = (x) => x[2] - x[0] < 1e-9 && x[3] - x[1] < 1e-9;
  if (pt(a) || pt(b)) return pt(a) && pt(b) && Math.abs(a[0] - b[0]) <= pointDeg && Math.abs(a[1] - b[1]) <= pointDeg;
  const iw = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), ih = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (iw <= 0 || ih <= 0) return false;
  const inter = iw * ih, area = (x) => (x[2] - x[0]) * (x[3] - x[1]);
  return inter / (area(a) + area(b) - inter) >= iou;
}

// Why two features are one thing, or null. A feature: { layer, code, scheme, name, unnamed, geometry, bbox }.
// layer: the layer it came from (an atlas id, or osm:<kind>). opts.sameShape(geomA, geomB): the person's "merge shapes"
// switch (leave it out and shapes aren't compared). opts.distance: a geometry distance in km, for tests.
export function sameThing(a, b, opts = {}) {
  const ca = normCode(a.code), cb = normCode(b.code);
  if (a.layer === b.layer) {
    if (ca && cb) return ca === cb ? "code" : null; // two codes in one layer that differ are two things, however named
  } else {
    if (ca && cb && a.scheme && a.scheme === b.scheme) return ca === cb ? "scheme" : null;
    if (opts.sameShape && sameExtent(a.bbox, b.bbox) && opts.sameShape(a.geometry, b.geometry)) return "shape";
  }
  if (named(a) && named(b) && normName(a.name) === normName(b.name) && touching(a, b, opts)) return "name";
  return null;
}

// Groups features into things. items: as for sameThing. Returns [{ members: [index…], why: Set of reasons }], in the
// order of each group's first member. Transitive: parts A–B touching and B–C touching are one. Codes are grouped by
// key, names only among features sharing the name, shapes only between layers, so a long list stays cheap.
export function groupThings(items, opts = {}) {
  const n = items.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const why = Array.from({ length: n }, () => new Set());
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (i, j, reason) => { const a = find(i), b = find(j); if (a !== b) { parent[b] = a; why[a] = new Set([...why[a], ...why[b], reason]); } else why[a].add(reason); };
  // Rule 1: one layer, one code.
  const byCode = new Map();
  items.forEach((f, i) => { const c = normCode(f.code); if (!c) return; const k = `${f.layer}\u0000${c}`; if (byCode.has(k)) join(byCode.get(k), i, "code"); else byCode.set(k, i); });
  // A line's unnamed pieces that share a point (strand: set by the caller from strandsOf, per layer).
  const byStrand = new Map();
  items.forEach((f, i) => { if (f.strand == null) return; const k = `${f.layer}\u0000${f.strand}`; if (byStrand.has(k)) join(byStrand.get(k), i, "strand"); else byStrand.set(k, i); });
  // Rule 2: one scheme, one code, across layers.
  const byScheme = new Map();
  items.forEach((f, i) => { const c = normCode(f.code); if (!c || !f.scheme) return; const k = `${f.scheme}\u0000${c}`; if (byScheme.has(k)) { const j = byScheme.get(k); if (items[j].layer !== f.layer) join(j, i, "scheme"); } else byScheme.set(k, i); });
  // A proper name and touching (rules 2 and 4), within a layer only when the two have no differing codes.
  const byName = new Map();
  items.forEach((f, i) => { if (!named(f)) return; const k = normName(f.name); (byName.get(k) || byName.set(k, []).get(k)).push(i); });
  for (const list of byName.values()) {
    if (list.length < 2) continue;
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      const i = list[x], j = list[y];
      if (find(i) === find(j)) continue;
      const a = items[i], b = items[j], ca = normCode(a.code), cb = normCode(b.code);
      if (ca && cb && ca !== cb && (a.layer === b.layer || (a.scheme && a.scheme === b.scheme))) continue;
      if (touching(a, b, opts)) join(i, j, "name");
    }
  }
  // The same shape from two layers.
  if (opts.sameShape) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = items[i], b = items[j];
      if (a.layer === b.layer || find(i) === find(j)) continue;
      const ca = normCode(a.code), cb = normCode(b.code);
      if (ca && cb && a.scheme && a.scheme === b.scheme && ca !== cb) continue;
      if (sameExtent(a.bbox, b.bbox) && opts.sameShape(a.geometry, b.geometry)) join(i, j, "shape");
    }
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, { members: [], why: why[r] }); groups.get(r).members.push(i); }
  return [...groups.values()];
}

// Which unnamed line pieces are one line: pieces that share a point (OSM ways of one line share their end node; a
// spur or a substation's short spans meet a line at one of its nodes) are joined, transitively. Two lines on their
// own towers share none. list: [{ geometry, key }]. Returns Map(key → group number).
export function strandsOf(list) {
  const parent = list.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const ends = new Map();
  const endsOf = (g) => (g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : []).flat();
  list.forEach((f, i) => {
    for (const c of endsOf(f.geometry)) {
      const k = `${(+c[0]).toFixed(7)},${(+c[1]).toFixed(7)}`;
      if (ends.has(k)) parent[find(i)] = find(ends.get(k)); else ends.set(k, i);
    }
  });
  return new Map(list.map((f, i) => [f.key, find(i)]));
}
