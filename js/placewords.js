// Words that say where something is: "on the site", "at the site's edge", "next to", "near", "0.69 km from". Since
// 29 Nov (Rob, step 2) code writes these for a flag, from the measurement, and the analyst writes only what the thing
// is and what it means. One list, read by the run's guard (js/relevance.js flagWords) and the judgement score
// (scripts/judgement-score.mjs), so the two can't disagree about what counts. No DOM; units through js/units.js.
import { toKm } from "./units.js";

export const ON_WORDS = /\b(?:on|across|crossing|crosses|cross|covers?|covering|inside|within|through)\s+(?:(?:a\s+|small\s+)?(?:parts?|much|most|all)\s+of\s+)?(?:the|its)\s+site\b|\bon[- ]site\b|\bon\s+(?:or|and)\s+(?:next\s+to|beside|close\s+to|near|around)\b/i;
export const EDGE_WORDS = /\bat\s+(?:the|its)\s+(?:site(?:'s|’s)?\s+)?(?:edge|boundary)\b|\b(?:next\s+to|beside|adjoining|adjacent(?:\s+to)?|bordering|bounding|abutting)\b/i;
export const AROUND_WORDS = /\baround\s+the\s+site\b|\bsite\s+(?:(?:lies|sits|is)\s+)?(?:inside|within)\b/i;
// Any word that could place a thing on the site (the score's "understates" test, where a false alarm is worse).
export const LOOSE_ON = /\b(?:on|inside|across|cross(?:es|ing)?|covers?|covering|through|over|part\s+of)\b|\bsite\s+(?:is|lies|sits|falls|includes|contains|has)\b/i;
export const NEAR_WORDS = /\b(?:near|nearby|close|vicinity|surrounding|neighbouring)\b/i;
// Edge and distance words the score doesn't need but the guard does: "the site's edge", "from the site", "away".
const EDGE_ANY = /\b(?:site(?:'s|’s)?\s+(?:edge|boundary)|from\s+(?:the|its)\s+(?:site|edge|boundary)|(?:the|its)\s+(?:edge|boundary)\s+of\s+the\s+site)\b/i;

// A stated distance: "0.69 km from", "about 6 km away", "within 500 m", "2–5 km away". A bare "180 m turbines" isn't one.
const NUM = "(\\d+(?:[.,]\\d+)?)";
const UNIT = "(km|m|metres|meters|kilometres|kilometers|mi|miles|ft|feet)";
const BEFORE = "(within|under|inside|less than|up to)";
const AFTER = "(from|away|of the site|of the edge|of the boundary|off|north|south|east|west|out)";
const DIST_RE = new RegExp(`(?:\\b${BEFORE}\\s+(?:about\\s+|around\\s+|roughly\\s+)?)?${NUM}(?:\\s*(?:–|-|to)\\s*${NUM})?\\s*${UNIT}\\b(?:\\s+${AFTER}\\b)?`, "gi");
const num = (s) => +String(s).replace(",", "");

// The distances a line states: [{ text, kind: "within" | "at" | "range", km, to_km }].
export function statedDistances(text) {
  const out = [];
  for (const m of String(text || "").matchAll(DIST_RE)) {
    const [whole, before, a, b, unit, after] = m;
    if (!before && !after) continue; // "180 m turbines", "250 m tip height": a size, not a place
    const km = (v) => toKm(num(v), unit.toLowerCase());
    if (km(a) == null || !Number.isFinite(+km(a))) continue;
    if (b != null) out.push({ text: whole.trim(), kind: "range", km: +km(a), to_km: +km(b) });
    else out.push({ text: whole.trim(), kind: before ? "within" : "at", km: +km(a) });
  }
  return out;
}

// Wider than statedDistances, for the guard only: "at 1.35 km", "at 4–5 km", "within the 45 km study area", "about
// 500 m". Any number of kilometres or miles is a distance; metres or feet only after a place word, since "185 m
// turbines" is a size.
const GUARD_DIST = /\b(?:(?:at|about|around|roughly|some|within|under|up\s+to|less\s+than)\s+(?:the\s+|a\s+)?(?:\d+(?:[.,]\d+)?\s*(?:–|-|to)\s*)?\d+(?:[.,]\d+)?\s*(?:m|metres|meters|ft|feet)\b|(?:\d+(?:[.,]\d+)?\s*(?:–|-|to)\s*)?\d+(?:[.,]\d+)?\s*(?:km|kilometres|kilometers|mi|miles)\b)/i;

// The first place or distance phrase in a piece of the analyst's text, or null. Wide on purpose: a word it catches
// that wasn't a place costs the analyst's own phrase on the card; one it misses is a line that can disagree.
export function placePhraseIn(text) {
  const t = String(text || "");
  for (const re of [ON_WORDS, EDGE_WORDS, AROUND_WORDS, NEAR_WORDS, EDGE_ANY]) { const m = t.match(re); if (m) return m[0]; }
  const d = statedDistances(t)[0];
  if (d) return d.text;
  const g = t.match(GUARD_DIST);
  return g ? g[0] : null;
}
