// What an opened finding on the run card shows, put together from the record (U25; Rob's pick by card, 27 Dec: the
// features first, the sources one tap away). No DOM and no new answers: what each thing is called, how far off it is
// and what a check says are their owners' words (js/joins.js by way of checkMaps, js/checks.js checksView). The report,
// the data pack and MCP don't use this.
import { inSentence, shortLabel } from "./relevance.js";

const AROUND = "around the site";
const day = (at) => (at ? `, checked ${String(at).slice(0, 10)}` : "");
/** One source in full: its layer, publisher, licence and the day it was read. A licence nobody states says so. */
export const sourceLine = (s) => `${s.dataset}${s.publisher && !s.dataset.includes(s.publisher) ? ` (${s.publisher})` : ""}, ${s.licence || "licence not stated"}${day(s.checked_at || s.checked)}`;

// "E99 (not in this analysis)" → { id, why }, as js/run/trace.js writes what a flag cited and couldn't be traced.
const refParts = (t) => { const m = /^(.*?) \((.*)\)$/s.exec(String(t)); return m ? { id: m[1], why: m[2] } : { id: String(t), why: "" }; };

/**
 * f: a flag of the record. maps: checkMaps(run.checks, evidence rows). lines: check id → its line as the Checks list says it.
 * far: how far a check looked, in the reader's units (js/units.js setDist). searchArea: the outline wasn't found, so nothing says "on the site".
 * → rows     the features it cites, nearest first, each with its kind when the finding mixes kinds
 *   counts   the checks it cites whole: the check's own line and the features behind it (whole: one thing in many parts)
 *   untraced items of an old record that never traced to fetched data
 *   looked   how far the checks behind it looked, whether there's more than it cites, and OpenStreetMap's caveat
 *   gaps     cited, but the check came back not checked, or the reference isn't in this analysis
 *   none     cited, and the check found none: its own line
 *   sources  every source once, in full
 */
export function findingParts(f, { maps, lines = new Map(), far = (km) => `${km} km`, searchArea = false } = {}) {
  const evidence = f.evidence || [];
  const used = new Map(); // check id → the check, for the kinds
  const use = (c) => { if (c) used.set(c.id, c); return c; };
  const ranged = new Set(); // the checks whose range isn't said yet: a count's own line mostly says it ("9 within 500 m")
  const said = (c) => `${c.label}: ${lines.get(c.id)}`;
  const rows = [], counts = [], untraced = [];
  const sources = new Set();
  const cited = new Map(); // check id → how many of its features are cited one by one
  for (const e of evidence) {
    if (e.check) {
      const c = use(maps.byCheck.get(e.check));
      const features = c?.features || [];
      counts.push({ id: e.check, line: c && lines.has(c.id) ? said(c) : e.name, features, whole: c?.answer === "classes" || features.some((x) => x.network) });
      if (c && !/within/.test(counts.at(-1).line)) ranged.add(c);
      const read = (c?.sources || []).filter((s) => s.dataset && s.state !== "not_checked");
      for (const s of read.length ? read : e.dataset ? [e] : []) sources.add(sourceLine(s));
      continue;
    }
    if (e.dataset) sources.add(sourceLine(e));
    if (!e.traced || !e.fid) { untraced.push(e); continue; }
    const c = use(maps.byCheck.get(maps.checksFor(e)[0]));
    if (c) { cited.set(c.id, (cited.get(c.id) || 0) + 1); ranged.add(c); }
    const own = c?.features?.find((x) => x.fid === e.fid);
    rows.push({ ...e, around: e.band === AROUND, ...(own?.entity ? { entity: own.entity } : {}), kind: c ? shortLabel(c.label) : "" });
  }
  rows.sort((a, b) => (a.around ? 1e9 : a.distance_km ?? 1e9) - (b.around ? 1e9 : b.distance_km ?? 1e9));
  // Rows of one kind don't each say it: the line under them does.
  if (used.size < 2) for (const r of rows) r.kind = "";

  const gaps = [], none = [];
  for (const t of f.untraced_refs || []) {
    const { id, why } = refParts(t), c = maps.byCheck.get(id);
    if (c?.state === "not_checked") gaps.push({ id, text: `Not checked: ${inSentence(shortLabel(c.label))}.` });
    else if (c?.state === "none") {
      none.push({ id, text: lines.has(id) ? said(c) : `${c.label}: none found` });
      for (const s of (c.sources || []).filter((x) => x.dataset && x.state !== "not_checked")) sources.add(sourceLine(s));
    } else gaps.push({ id, text: `Not traced: ${c ? inSentence(shortLabel(c.label)) : id}${why ? `, ${why}` : ""}.` });
  }

  const ranges = new Map();
  for (const c of ranged) if (c.reach_km != null) ranges.set(c.reach_km, [...(ranges.get(c.reach_km) || []), inSentence(shortLabel(c.label))]);
  const more = [...cited].some(([id, n]) => (used.get(id).features || []).length > n && !counts.some((x) => x.id === id));
  const looked = [
    ranges.size ? `Looked ${[...ranges].sort((a, b) => b[0] - a[0]).map(([km, what]) => `${km === 0 ? (searchArea ? "in the search area itself" : "on the site itself") : `within ${far(km)}`} for ${what.join(", ")}`).join("; ")}.` : "",
    more ? "These are the ones AI review picked out; everything found is under Checks." : "",
    [...sources].some((s) => /completeness varies/.test(s)) ? "OpenStreetMap's completeness varies." : "",
  ].filter(Boolean).join(" ");
  return { rows, counts, untraced, looked, gaps, none, sources: [...sources] };
}

/** Every finding on the map that a flag rests on: the features it cites, and those behind a check it cites whole. */
export const fidsBehind = (f, parts) => [...new Set([...(f.fids || []), ...parts.counts.flatMap((c) => c.features.flatMap((x) => [x.fid, ...(x.part_fids || [])]))].filter(Boolean))];
