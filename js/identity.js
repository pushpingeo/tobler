// When are two features the same thing? One answer for every place in Tobler that matches, merges or de-duplicates
// (identity review, 7 Dec 2026: claude/entity-design.md, "The rules"; Rob's call 1). Before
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
//   5. Labels read off maps (a layer with an edition field; F87, Rob's choice 23 Dec 2026) are the one case where a name
//      that isn't proper joins features: the same printed words on two editions, near enough, are one works
//      (labelGroups). Never two labels of one edition, unless they're on one spot.
// "Similar distance from the site" is never a test: it's a ring, not a place.
//
// Lines (roads, rivers, power lines) come in pieces: unnamed pieces that share a point are one line (strandsOf). Streams
// are told apart everywhere in reach and a named one joins only where its pieces touch (lineGroups); other OpenStreetMap
// lines are told apart where they reach the site and one row per name off it (js/osmchecks.js, fault 56; Rob, 8 Dec).
import { nearestKm } from "./nearness.js";
import * as M from "./measure.js";

// "A few tens of metres" (review, rule 2): two parts of one site drawn as separate shapes meet, or nearly; two things
// that merely share a name are rarely this close. 50 m, the same as "adjacent" (js/relation.js).
export const TOUCH_KM = 0.05;

// A name as compared: case and punctuation dropped.
export const normName = (v) => String(v ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// The code as compared: trimmed, upper case; null when there isn't one.
export const normCode = (v) => (v == null || String(v).trim() === "" ? null : String(v).trim().toUpperCase());

// Where a feature's name came from, as the feature-maker decides it (js/datatools.js get_data), and whether that is a
// proper name: only "field" and "key" are; the rest set unnamed.
// field: the binding's name field. key: a field called just "name" (or naam, nom, site_name…: pickName's first tier).
// fallback: pickName's later tiers (a field that looks name-ish, a description or type). title: the layer's title.
// stock: a name Tobler made from a feature's kind (OpenStreetMap's "Reservoir"). class: a class label.
export const NAME_FROM = ["field", "key", "fallback", "title", "stock", "class"];
export const isProperFrom = (from) => from === "field" || from === "key";

// Whether a feature has a proper name to match on.
export const named = (f) => !f.unnamed && !!normName(f.name);

const boxNear = (a, b, km) => {
  if (!a || !b) return true; // no box: let the real measure decide
  const g = M.boxKm(a, km); // a's box grown by km on the ellipsoid, never short
  return g[0] - 1e-9 <= b[2] && b[0] <= g[2] + 1e-9 && g[1] - 1e-9 <= b[3] && b[1] <= g[3] + 1e-9;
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

// ---- one works on several map editions (rule 5) ----
// How far apart one works' labels are printed on two editions: measured on the lab's Scottish data, same words, nearest
// match: 91% within 200 m between the 25-inch and the six-inch (2,711 pairs with a name of their own), 87% between the
// 25-inch and the post-war map (703). Plain words ("Quarry", "Goods Shed") match neighbours as often as themselves
// beyond about 100 m, so they're held closer: counting one twice is a smaller fault than hiding a source.
export const LABEL_KM = 0.2;
export const PLAIN_LABEL_KM = 0.1;
// Two labels of one edition this close are one label read twice, or filed under two categories.
export const SAME_SPOT_KM = 0.03;
// The words a map uses for a kind of thing. A label made only of these (and of its own category's words) isn't a name of
// its own. A word that isn't here makes the label a name, so a new kind of land use needs no change to be read.
const PLAIN = new Set(`old new disused site of the and no works work wks mill mills factory foundry forge smithy smy kiln kilns pit pits quarry quarries shaft
  shafts mine mines colliery collieries level levels adit air trial coal iron ironstone lead tin copper lime stone slate chalk clay sand gravel marl brick tile
  cement pottery china glass gas gasworks gasometer gasometers gasholder holder oil petrol tar chemical dye bleach print printing cotton woollen wool paper flour corn saw
  sawmill timber wood rope bone manure salt steel engineering engine shed sheds goods station sta stations railway tramway tram siding sidings yard yards depot dep
  garage tank tanks reservoir filter filtering beds bed sewage refuse tip tips slag heap heaps scrap water pumping electricity electric power sub substation transformer
  cemetery burial ground graveyard grave churchyard brewery distillery malthouse malthouses maltings tannery tan leather slaughter house slaughterhouse limekiln limekilns
  ship shipbuilding boat building dock wharf rifle range magazine laundry bakery corporation council county burgh manufactory workings dismantled covered fire
  lower upper north south east west little great main`.split(/\s+/));
const plainLabel = (f) => { const own = new Set(normName(String(f.label_class ?? "").replace(/_/g, " ")).split(" ")); return normName(f.name).split(" ").every((w) => w.length < 2 || /^\d+$/.test(w) || PLAIN.has(w) || own.has(w)); };
// items: { name, edition, label_class, geometry (a point) }. Returns Map index → group number, only for labels that share a
// group. Nearest pairs first; a group holds one label (or one spot) of each edition, so two works of one name on one map
// stay two whatever an older map shows between them. opts.distance: a distance in km, for tests.
export function labelGroups(items, { distance = null } = {}) {
  const at = (f) => (f.geometry?.type === "Point" ? f.geometry.coordinates : null);
  const far = distance || ((a, b) => M.distanceKm(at(a), at(b)));
  const byName = new Map();
  items.forEach((f, i) => { const k = normName(f.name); if (!f.edition || !k || k === "no label" || k.startsWith("unlabelled ") || !at(f)) return; (byName.get(k) || byName.set(k, []).get(k)).push(i); });
  const parent = items.map((_, i) => i), editions = items.map((f) => new Set(f.edition ? [f.edition] : []));
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const list of byName.values()) {
    const pairs = [];
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      const a = items[list[x]], b = items[list[y]], km = far(a, b), same = a.edition === b.edition;
      const limit = same ? SAME_SPOT_KM : plainLabel(a) || plainLabel(b) ? PLAIN_LABEL_KM : LABEL_KM;
      if (km <= limit) pairs.push({ i: list[x], j: list[y], km, same });
    }
    // One spot first, then across editions, nearest first.
    pairs.sort((p, q) => (q.same - p.same) || p.km - q.km || p.i - q.i || p.j - q.j);
    for (const p of pairs) {
      const a = find(p.i), b = find(p.j);
      if (a === b || (!p.same && [...editions[b]].some((e) => editions[a].has(e)))) continue;
      parent[b] = a; for (const e of editions[b]) editions[a].add(e);
    }
  }
  const size = new Map(); items.forEach((_, i) => size.set(find(i), (size.get(find(i)) || 0) + 1));
  return new Map(items.map((_, i) => [i, find(i)]).filter(([, g]) => size.get(g) > 1));
}

// Groups features into entities (the entity, step 5). items: { layer, part, code, scheme, name, unnamed, geometry,
// bbox, strand, touch_km }. layer: the layer it came from (atlas:<id>, osm:<kind>). part: the feature's own key
// (js/ntrrun.js evidenceKey); leave it out where the layer's ids were set aside for the run (idsSetAside). touch_km:
// how near two named features must come to touch, at least TOUCH_KM; the caller widens it by the fetch's
// simplification (fault 63), since two parts sharing a boundary drift apart when each is simplified on its own.
// opts.sameShape(geomA, geomB): the person's "merge shapes" switch (leave it out and shapes aren't compared).
// opts.distance: a geometry distance in km, for tests. Returns [{ members: [index…], why: Set of reasons }], in the
// order of each group's first member.
// A connected-components clustering (union-find), with one constraint on the cluster, not just the pair: a group never
// holds two different codes from one layer, or from one id scheme. Otherwise a chain of three (code 1, no code, code 2,
// touching in a row) would make two coded things one (Fable, step 5 review).
export function groupEntities(items, opts = {}) {
  const n = items.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const why = Array.from({ length: n }, () => new Set());
  // Each group's codes, by layer and by scheme: "layer\u0000L" or "scheme\u0000S" → code.
  const codes = items.map((f) => {
    const c = normCode(f.code), m = new Map();
    if (c) { m.set(`layer\u0000${f.layer}`, c); if (f.scheme) m.set(`scheme\u0000${f.scheme}`, c); }
    return m;
  });
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const clash = (a, b) => { for (const [k, c] of codes[b]) if (codes[a].has(k) && codes[a].get(k) !== c) return true; return false; };
  const join = (i, j, reason) => {
    const a = find(i), b = find(j);
    if (a === b) { why[a].add(reason); return true; }
    if (clash(a, b)) return false;
    parent[b] = a;
    why[a] = new Set([...why[a], ...why[b], reason]);
    for (const [k, c] of codes[b]) codes[a].set(k, c);
    return true;
  };
  const byKey = (keyOf, reason) => {
    const first = new Map();
    items.forEach((f, i) => { const k = keyOf(f); if (k == null) return; if (first.has(k)) join(first.get(k), i, reason); else first.set(k, i); });
  };
  // Rule 0: the same feature (one layer's feature read twice, by two name fields) is one.
  byKey((f) => (f.part ? `${f.layer}\u0000${f.part}` : null), "same feature");
  // Rule 1: one layer, one code.
  byKey((f) => { const c = normCode(f.code); return c ? `${f.layer}\u0000${c}` : null; }, "code");
  // A line's unnamed pieces that share a point (strand: set by the caller from strandsOf, per layer).
  byKey((f) => (f.strand == null ? null : `${f.layer}\u0000${f.strand}`), "strand");
  // Rule 5: one works' labels on several map editions (label_group: set by the caller from labelGroups, per layer).
  byKey((f) => (f.label_group == null ? null : `${f.layer}\u0000${f.label_group}`), "editions");
  // Rule 2: one scheme, one code, across layers.
  byKey((f) => { const c = normCode(f.code); return c && f.scheme ? `${f.scheme}\u0000${c}` : null; }, "scheme");
  // A proper name and touching (rules 2 and 4). Among features sharing a name only, swept by their boxes' west edge so
  // two far apart are never measured (the clash test keeps differing codes apart).
  const byName = new Map();
  items.forEach((f, i) => { if (!named(f)) return; const k = normName(f.name); (byName.get(k) || byName.set(k, []).get(k)).push(i); });
  const tolOf = (f) => Math.max(TOUCH_KM, +f.touch_km || 0);
  for (const list of byName.values()) {
    if (list.length < 2) continue;
    const west = (i) => items[i].bbox?.[0] ?? -Infinity;
    list.sort((x, y) => west(x) - west(y));
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
      const i = list[x], j = list[y], a = items[i], b = items[j];
      const km = Math.max(tolOf(a), tolOf(b));
      // Sorted by west edge: once j starts east of i's box grown by km, no later j can be near i.
      if (a.bbox && west(j) > M.boxKm(a.bbox, km)[2] + 1e-9) break;
      if (find(i) === find(j)) continue;
      if (touching(a, b, { ...opts, km })) join(i, j, "name");
    }
  }
  // The same shape from two layers.
  if (opts.sameShape) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = items[i], b = items[j];
      if (a.layer === b.layer || find(i) === find(j)) continue;
      if (sameExtent(a.bbox, b.bbox) && opts.sameShape(a.geometry, b.geometry)) join(i, j, "shape");
    }
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, { members: [], why: why[r] }); groups.get(r).members.push(i); }
  return [...groups.values()];
}

// Which unnamed line pieces are one line: pieces that share a point (OSM ways of one line share their end node; a
// spur or a substation's short spans meet a line at one of its nodes) are joined, transitively. Two lines on their
// own towers share none. Any shared vertex, not ends only (kept in step 6, Fable agreeing): a count shouldn't depend on
// where a mapper split a way. So a strand is a connected network: a burn and the tributaries meeting it are one stream,
// and two lines crossing at a shared node are one (call 3, "pieces that share a point"). Telling tributaries apart
// would need a continuation rule (angle or name); Rob's call, not made. list: [{ geometry, key }]. Returns Map(key → group number).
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

// Line pieces as one multi-line with its box (a strand in lineGroups; an OpenStreetMap row's ways in js/checks.js
// fromSources), or null when there's no line among them.
export function multiLineOf(geoms) {
  const lines = (geoms || []).flatMap((g) => (g?.type === "LineString" ? [g.coordinates] : g?.type === "MultiLineString" ? g.coordinates : []));
  if (!lines.length) return null;
  const bbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of lines) for (const [x, y] of l) { if (x < bbox[0]) bbox[0] = x; if (y < bbox[1]) bbox[1] = y; if (x > bbox[2]) bbox[2] = x; if (y > bbox[3]) bbox[3] = y; }
  return { geometry: { type: "MultiLineString", coordinates: lines }, bbox };
}

// The pieces of one named line: pieces sharing a node first (cheap), then strands whose pieces touch, by the rules above
// (a name and touching). For atlas and OpenStreetMap lines alike, so two burns both called Allt Mòr are two and a dual
// carriageway's two ways are one. pieces: [{ geometry, key, touch_km? }]. Returns Map(key → group number).
export function lineGroups(pieces) {
  const strands = strandsOf(pieces);
  const byStrand = new Map();
  for (const p of pieces) { const s = strands.get(p.key); (byStrand.get(s) || byStrand.set(s, []).get(s)).push(p); }
  const groups = [...byStrand.values()];
  if (groups.length === 1) return new Map(pieces.map((p) => [p.key, 0]));
  // One item per strand: its pieces as one multi-line, so touching is measured between strands.
  const items = groups.map((ps) => ({ layer: "line", name: "one name", ...multiLineOf(ps.map((p) => p.geometry)), touch_km: Math.max(0, ...ps.map((p) => +p.touch_km || 0)) }));
  const out = new Map();
  groupEntities(items).forEach((g, gi) => { for (const m of g.members) for (const p of groups[m]) out.set(p.key, gi); });
  return out;
}

// OpenStreetMap rows (the entity, step 6): which of a kind's ways are one thing, by the rules above, so the rule lives
// here and js/osmchecks.js only fetches and measures. ways: the ways within reach, nearest first, each { name, unnamed,
// osm, on_site, ...}; on_site is decided by the caller (js/relation.js owns "on the site"). all: { unnamed: [{ geometry,
// key }], named: Map(name → [{ geometry, key }]) }, every way fetched, in reach or not, so a line joins through its far
// pieces. kind: { line, apart }. Returns the rows: each the first (nearest) way of its group, with the others in pieces.
//   - Streams (apart): every unnamed one in reach is told apart by strand; a named one is one only where its pieces
//     touch (lineGroups), so two burns called Allt Mor are two (Rob, 8 Dec).
//   - Other lines: an unnamed line that reaches the site is told apart by strand (fault 56); off the site, one row per
//     stock name, so a substation's short spans aren't many lines (Rob, 8 Dec ~15:41).
//   - Other kinds with byName (homes): one row per name; a network layer's rows aren't counted (js/checks.js presence).
export function osmRows(ways, all, { line = false, apart = false } = {}) {
  const strands = line ? strandsOf(all.unnamed || []) : new Map();
  const onSite = new Set(ways.filter((f) => f.unnamed && f.on_site && strands.has(f.osm)).map((f) => strands.get(f.osm)));
  const strand = new Map(ways.filter((f) => f.unnamed && strands.has(f.osm) && (apart || onSite.has(strands.get(f.osm)))).map((f) => [f, strands.get(f.osm)]));
  if (apart) for (const [nm, pieces] of all.named || []) {
    const g = lineGroups(pieces);
    for (const f of ways) if (!f.unnamed && f.name.toLowerCase() === nm && g.has(f.osm)) strand.set(f, `n${g.get(f.osm)}`);
  }
  const seen = new Map();
  const rows = [];
  for (const f of ways) {
    // A stream's unnamed strand is one row whatever each way's stock name ("Stream", "Drain", "Ditch"): the stock name
    // says what a piece is, not which watercourse (rule 3), and a drain feeding a burn is one connected network (call
    // 3). Step 5 got part of this by re-stranding rows in js/checks.js fromSources (only where two rows' nearest ways
    // touched); step 6's c1 gate split such strands. Other lines keep the stock name in the key: a 400 kV and a 132 kV
    // line meeting at a substation are two lines.
    const key = strand.has(f) ? (f.unnamed && apart ? `#${strand.get(f)}` : `${f.name.toLowerCase()}#${strand.get(f)}`) : f.name.toLowerCase();
    const k = seen.get(key);
    if (k) { (k.pieces ||= []).push(f); continue; }
    seen.set(key, f); rows.push(f);
  }
  return rows;
}
