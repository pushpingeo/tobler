// A flag can cite several kinds of thing (main roads and a railway; schools and a hospital), and its line gives the
// nearest of them all. Said alone, that figure reads as true of each (fault 58, Rob's first MCP session: "the railway
// at 1.09 km" was the A836; the railway was 1.3 km). So each kind's own nearest is listed too, from the evidence: a
// name and a distance per layer, nearest first. Count lines ("Main roads: 2 within 2 km…") are left out.
// Moved here from mcp/replies.mjs (the entity, step 4) so the engine can group by layer through js/joins.js: groupOf(e)
// gives the layer an evidence item came from (getRun passes it). Without one (a detail from an older engine) each kind
// is its title, as before. What the host reads is the kind's name, from the title, either way.
import { distanceWords, meetsSite } from "./relation.js";
import { runJoins } from "./joins.js";
export const kindOf = (ds) => String(ds || "").split(";")[0].replace(/^OpenStreetMap:\s*/, "").replace(/\s*\(.*$/, "").replace(/,.*$/, "").trim();
const COUNT_LINE = /:\s*(\d+ within|on the site:|none )/;
// A flag cites only some features, so a kind's nearest cited feature isn't always its nearest: a count line from one
// source names the nearest the check found, and wins when it's closer (grounding rerun, 6 Dec, R6: the check said
// "nearest Laverhay Cottage, enclosure … (on site)", the flag's list said Poldean at 10 m, and the host flagged the
// disagreement). A count line that joins sources ("main roads; B roads") can't say which kind its nearest is, so it
// isn't used.
const nearestNamed = (name) => {
  const m = /;\s*nearest\s+(.+)$/.exec(String(name || ""));
  return m ? m[1].replace(/\s*\([^()]*\)\s*$/, "").replace(/,\s*[\d.,]+\s*(?:m|km)\s*$/, "").trim() : "";
};
const oneSource = (ds) => !/;\s/.test(String(ds || "").replace(/\([^()]*\)/g, ""));
export function nearestOfEach(flag, { groupOf = null, dist = null } = {}) {
  // A group's key and the kind's name it shows: by layer where the caller knows it, else by title.
  const keyOf = (e) => (groupOf ? groupOf(e) : null) || (kindOf(e.dataset) ? `|${kindOf(e.dataset)}` : null);
  const best = new Map();
  for (const e of flag?.evidence || []) {
    if (e.traced === false || e.distance_km == null || !e.dataset || COUNT_LINE.test(e.name || "")) continue;
    const k = keyOf(e);
    if (!k || !kindOf(e.dataset)) continue;
    if (!best.has(k) || e.distance_km < best.get(k).distance_km) best.set(k, e);
  }
  for (const e of flag?.evidence || []) {
    if (e.traced === false || e.distance_km == null || !COUNT_LINE.test(e.name || "") || !oneSource(e.dataset)) continue;
    const k = keyOf(e), name = nearestNamed(e.name);
    if (k && name && best.has(k) && e.distance_km < best.get(k).distance_km) best.set(k, { ...e, name });
  }
  if (best.size < 2) return "";
  // dist: the reader's units (the page's card); without it, metric as MCP says it.
  const fmt = dist || ((d) => (d < 1 ? `${Math.round(d * 1000)} m` : `${Math.round(d * 100) / 100} km`));
  // A layer whose positions are only good to precision_m (old maps' labels, 150 m) reads "within 150 m" when nearer
  // than that, as its check line and the flag's own line do (F82, 14 Dec): the words are js/relation.js's.
  const km = (e) => (meetsSite(e) ? "on or touching the site" : distanceWords(e, fmt));
  return [...best.values()].sort((a, b) => a.distance_km - b.distance_km).map((e) => `${e.name}, ${km(e)} (${kindOf(e.dataset)})`).join("; ");
}

// Which layer each piece of a flag's evidence came from, for groupOf (js/joins.js): a cited row by its query's layer; a
// cited check that read one layer, by that layer. record: the whole run record. The page's card and MCP both use it.
export function layerGroups(rec) {
  const J = runJoins(rec);
  const rowOf = new Map((rec.features || []).filter((f) => f.properties?.role === "evidence").map((f) => [String(f.properties.fid).toUpperCase(), f.properties]));
  const byId = new Map((rec.tobler_run.checks || []).map((c) => [c.id, c]));
  return (e) => {
    const row = e.fid ? rowOf.get(String(e.fid).toUpperCase()) : null;
    if (row) { const src = J.sourceOf(row); return src ? J.layerKey(src) : null; }
    const read = (byId.get(e.check)?.sources || []).filter((x) => x.state !== "not_checked");
    return read.length === 1 ? J.layerKey(read[0]) : null;
  };
}
