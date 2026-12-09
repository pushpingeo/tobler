// Which findings get a name on a screen map, and where it sits (9 Dec 2026; the rule is the cartography skill's
// section 8, "Labels on the interactive map", and this file is its one owner in code: the page and the MCP map both
// ask here). No DOM.
//
// Why (Rob, 9 Dec, a solar site in Norfolk): the old rule named everything within 1 km and the nearest three of each
// topic. A farmland-grade polygon or a radon cell has no name, so it was labelled with its dataset's title, many
// times over, and the things worth naming were lost among them.
//
// The rule:
//   1. Only a thing with a name of its own is named on the map: a designated site, a monument, a river, a road.
//      A class or a zone (farmland grade, radon, flood zones, impact risk zones, a network such as residential land)
//      is never named there: the key, a tap and the checks list say what it is.
//   2. A real thing is named once, however many pieces it came in, and a name appears once.
//   3. What a flag cites comes first (up to four per flag, in the flags' order), then the nearest named things, a few
//      per topic, to a fixed number in all. Before the judgement there are no flags, so it is the nearest alone.
//   4. A wide area the site lies within isn't named.
// Labels help a reader find their place; they never carry a finding the panel doesn't.
import * as turf from "./vendor/turf.js";
import { runJoins, entityGroups } from "./joins.js";
import { statementOf } from "./statement.js";

export const LABEL_MAX = 20; // names on the map at once
export const PER_FLAG = 4; // as the printed sheet (cartography skill, section 6)
export const PER_TOPIC = 3; // of the things no flag cites

const same = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// Does this row have a name of its own? Not when it's blank or "Unnamed feature", or only repeats what kind of thing
// it is ("Water body") or the dataset it came from.
export function ownName(p = {}) {
  const n = String(p.name ?? p.label ?? "").trim();
  if (!n || /^unnamed\b/i.test(n)) return false;
  return !(same(n, p.type) || same(n, p.dataset));
}

// For each evidence row of a run, what the label rule needs: fid → { named, flag_rank, entity }.
// named: the run didn't mark its name as a stock word or a class (`unnamed`, set where the feature is made by the
// identity rules; a run from before 9 Dec has no such mark and is judged by ownName alone), it has a name of its own
// and a check that read it counts things (a class, zone or value check's rows,
// and a network's, are never named). flag_rank: the first flag citing it (0 is F-01), or null. entity: the real thing
// it's a piece of (js/joins.js entityGroups).
export function labelFacts(record) {
  const out = new Map();
  if (!record?.tobler_run) return out;
  const J = runJoins(record);
  const groups = entityGroups(record);
  const checks = new Map((record.tobler_run.checks || []).map((c) => [c.id, c]));
  const kinds = new Map([...checks].map(([id, c]) => [id, statementOf(c).kind]));
  const network = new Set();
  for (const c of checks.values()) for (const f of c.features || []) if (f?.network && f.fid) network.add(String(f.fid).toUpperCase());
  for (const f of record.features || []) {
    const p = f.properties || {};
    if (p.role !== "evidence" && p.role !== "added") continue;
    const ids = p.role === "evidence" ? J.checksOf(p) : [];
    const counted = !ids.length || ids.some((id) => kinds.get(id) === "count");
    const named = !p.unnamed && ownName(p) && counted && !p.surrounds && !network.has(String(p.fid).toUpperCase());
    const fl = p.role === "evidence" ? J.flagOf(p) : null;
    out.set(p.fid, { named, flag_rank: fl ? fl.flag_rank : null, entity: groups.get(p.fid)?.id || `row:${p.fid}` });
  }
  return out;
}

// Sets properties.label_on on each feature. features: [{ properties: { label, theme, distance_km, named?, flag_rank?,
// entity?, surrounds? } }]. A feature with no `named` (a search's finding, not a run's) is judged by its own name.
export function chooseLabels(features, { max = LABEL_MAX, perFlag = PER_FLAG, perTopic = PER_TOPIC } = {}) {
  for (const f of features) f.properties.label_on = false;
  const km = (f) => f.properties.distance_km ?? 1e9;
  const eligible = features.filter((f) => {
    const p = f.properties;
    return !p.surrounds && String(p.label || "").trim() && (p.named ?? ownName({ name: p.label, type: p.type, dataset: p.dataset }));
  }).sort((a, b) => km(a) - km(b));
  // One per real thing, and one per name: the nearest piece, but a piece a flag cites before one it doesn't.
  const best = (list) => list.reduce((a, b) => ((b.properties.flag_rank ?? 1e9) < (a.properties.flag_rank ?? 1e9) ? b : a));
  const onePer = (list, keyOf) => { const m = new Map(); for (const f of list) { const k = keyOf(f); if (!m.has(k)) m.set(k, []); m.get(k).push(f); } return [...m.values()].map(best); };
  let cands = onePer(eligible, (f) => f.properties.entity || `id:${f.properties.id ?? features.indexOf(f)}`);
  cands = onePer(cands, (f) => String(f.properties.label).trim().toLowerCase()).sort((a, b) => km(a) - km(b));
  let n = 0;
  const flagged = cands.filter((f) => f.properties.flag_rank != null).sort((a, b) => a.properties.flag_rank - b.properties.flag_rank || km(a) - km(b));
  const perFlagN = new Map();
  for (const f of flagged) {
    if (n >= max) break;
    const k = f.properties.flag_rank, used = perFlagN.get(k) || 0;
    if (used >= perFlag) continue;
    perFlagN.set(k, used + 1); f.properties.label_on = true; n++;
  }
  const perTopicN = new Map();
  for (const f of cands) {
    if (n >= max) break;
    if (f.properties.label_on || f.properties.flag_rank != null) continue;
    const t = f.properties.theme, used = perTopicN.get(t) || 0;
    if (used >= perTopic) continue;
    perTopicN.set(t, used + 1); f.properties.label_on = true; n++;
  }
  return features;
}

// Where a label sits: one point per named feature, so a map library that labels a polygon once per tile can't repeat
// it. A point: itself, with the name below. A line: the point on it nearest `near` (the site's centre) when given,
// else its middle. An area: a point inside it. Returns Point features { id, label, at: "point" | "shape" }.
export function labelPoints(features, { near = null } = {}) {
  const out = [];
  for (const f of features) {
    const p = f.properties || {}, g = f.geometry;
    if (!p.label_on || !g) continue;
    let at = null, kind = "shape";
    try {
      if (g.type === "Point") { at = g.coordinates; kind = "point"; }
      else if (g.type === "MultiPoint") { at = g.coordinates[0]; kind = "point"; }
      else if (/LineString/.test(g.type)) {
        const lines = g.type === "LineString" ? [g.coordinates] : g.coordinates;
        if (near) {
          let bestD = Infinity;
          for (const c of lines) { if (c.length < 2) continue; const q = turf.nearestPointOnLine(turf.lineString(c), turf.point(near)); if (q.properties.dist < bestD) { bestD = q.properties.dist; at = q.geometry.coordinates; } }
        } else {
          const longest = lines.map((c) => turf.lineString(c)).sort((a, b) => turf.length(b) - turf.length(a))[0];
          at = turf.along(longest, turf.length(longest) / 2).geometry.coordinates;
        }
      } else if (/Polygon/.test(g.type)) at = turf.pointOnFeature(f).geometry.coordinates;
    } catch { at = null; }
    if (at) out.push({ type: "Feature", geometry: { type: "Point", coordinates: at }, properties: { id: p.id ?? null, label: p.label, at: kind } });
  }
  return out;
}
