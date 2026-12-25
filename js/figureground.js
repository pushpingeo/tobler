// OpenStreetMap's lines round a place, for matching a figure to (V1, 24 Dec 2026): read from Tobler's own pinned copy by
// js/osmsnapshot.js, and laid on a flat plane in metres made by js/measure.js. Never Overpass: outside the copy, or where
// a read failed or stopped at its limit, it says so, and the figure isn't placed. Where the copy covers the place but lacks
// one kind's file (Victoria's minor roads, 24 Dec), the match goes on without it and the record names it: fewer lines make
// a weaker match, never a false one, and the refusal rule judges how strong it is. The same where the search reaches past
// the copy's edge, at a coast or a border (Riverside, by Lake Ontario). No DOM.
import { osmSnapshot } from "./osmsnapshot.js";
import { boxKm, plane } from "./measure.js";

export const LICENCE = "ODbL 1.0, © OpenStreetMap contributors";
const MOST = 400000; // features a kind; over it the read is a sample, and a sample can't place a figure
const WAIT_MS = 120000;

// Each kind of line: the copy's kinds that hold it, and which of their features count.
const KINDS = {
  roads: { ask: ["main road", "minor road"], keep: (t, g) => (t.highway || t.railway) && /LineString$/.test(g.type) },
  water: { ask: ["watercourse"], keep: (t) => t.waterway || t.natural || t.water || t.landuse },
  buildings: { ask: ["building"], keep: () => true },
};
// Buildings are drawn to shape on a site plan (1:5,000 or larger) and as symbols or not at all on smaller maps.
export const kindsFor = (scale) => (scale && scale <= 5000 ? ["roads", "water", "buildings"] : ["roads", "water"]);

const partsOf = (g) => ({ LineString: () => [[0, g.coordinates]], MultiLineString: () => g.coordinates.map((c) => [0, c]), Polygon: () => g.coordinates.map((c) => [1, c]), MultiPolygon: () => g.coordinates.flat().map((c) => [1, c]) }[g.type]?.() || []);

// The plane a figure is fitted in: metres east and north of the start, on Tobler's equal-area plane (js/measure.js). Over
// a figure's width a similarity on it is right to centimetres.
export function metresAbout(start) {
  const p = plane(start, "area");
  return { fwd: (ll) => { const [x, y] = p.fwd(ll); return [x * 1000, y * 1000]; }, inv: ([x, y]) => p.inv([x / 1000, y / 1000]) };
}

// readGround({ start: [lon, lat], half_m, kinds, market, pins }) → { lines: [{ kind, edge, xy }], counts, missing, past, source } or
// { why: words }. half_m: how far out from the start to read. market: one, or several to try in turn (the page doesn't say which
// country a figure is of). read: js/osmsnapshot.js's reader (tests pass their own).
export async function readGround({ start, half_m, kinds, market, pins, read = null }) {
  const ask = read || osmSnapshot({ markets: [market].flat(), pins, timeoutMs: WAIT_MS, maxPerGroup: MOST, around: start });
  const box = boxKm([start[0], start[1], start[0], start[1]], half_m / 1000), { fwd } = metresAbout(start), lines = [], counts = {}, missing = [], past = [];
  let source = null;
  for (const kind of kinds) {
    const k = KINDS[kind];
    let got;
    try { got = await ask(k.ask, () => box); } catch (e) { return { why: `${String(e.message || e)}, so the figure wasn't matched` }; }
    missing.push(...k.ask.filter((a) => !got?.kinds.includes(a)));
    past.push(...(got?.past_outline || []));
    if (!got) { counts[kind] = null; continue; }
    if (got.capped) return { why: `there's too much ${kind} here to read it all, so the figure wasn't matched` };
    source ||= { name: "OpenStreetMap, Tobler's copy", market: got.market || market, release: got.release, data_as_of: got.data_as_of, licence: LICENCE, pinned: got.pinned || null };
    const before = lines.length;
    // the reader hands features over in network order; by id, the same ground always gives the same fit
    for (const f of got.elements.map((e) => [`${e.type}/${e.id}`, e]).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((x) => x[1])) {
      const t = f.tags;
      if (!f.geojson || (t.tunnel && t.tunnel !== "no") || !k.keep(t, f.geojson)) continue;
      for (const [edge, c] of partsOf(f.geojson)) {
        if (c.length < 2) continue;
        const xy = new Float64Array(c.length * 2);
        c.forEach((p, i) => { const q = fwd(p); xy[2 * i] = q[0]; xy[2 * i + 1] = q[1]; });
        lines.push({ kind, edge, xy });
      }
    }
    counts[kind] = lines.length - before;
  }
  if (!source) return { why: "this place is outside Tobler's copy of OpenStreetMap, so the figure wasn't matched" };
  return { lines, counts, missing, past, source };
}
