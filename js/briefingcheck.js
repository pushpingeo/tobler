// Reads a briefing back against its record (skills/video-briefing/SKILL.md, "What it never says"). js/briefing.js
// builds the script; this file proves it, with its own reading of numbers from words, so a slip in the writer isn't
// repeated by the checker. It runs in the tests on every real-run fixture, and in the page before anything plays: a
// briefing that fails isn't shown. It's also the check any other narration would have to pass (a model's, or one
// that arrived in a link), which is why it trusts nothing but the record.
import { placeParts } from "./relevance.js";
import { ON_WORDS, EDGE_WORDS, AROUND_WORDS, NEAR_WORDS } from "./placewords.js";
import * as U from "./units.js";
import { MAX_WORDS, FAILED_HINT } from "./briefing.js";
import { ladderFor } from "./reach.js";

// ---- Numbers, read from words (independent of js/units.js sayNumber) --------------------------------------------
const SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const UNIT = { metre: "m", metres: "m", kilometre: "km", kilometres: "km", foot: "ft", feet: "ft", mile: "mi", miles: "mi", hectare: "ha", hectares: "ha", acre: "acres", acres: "acres" };
const SQUARE = { m: "m²", km: "km²", mi: "sq mi", nm: "sq nm" };
const COUNTED = new Set(["flag", "flags", "check", "checks"]);
const isNum = (w) => w in SMALL || w in TENS;

// [{ num, unit }] for every number said in the text. A bare "one" that counts nothing ("One concern", "at least one
// on the site", "every one") is a word, not a figure.
export function spokenNumbers(text) {
  const w = String(text).toLowerCase().replace(/[^a-z0-9.\s-]/g, " ").replace(/\.(?!\d)/g, " ").replace(/-/g, " ").split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < w.length; i++) {
    if (!isNum(w[i])) continue;
    let j = i, total = 0, cur = 0;
    for (; j < w.length; j++) {
      const x = w[j];
      if (x in SMALL) cur += SMALL[x];
      else if (x in TENS) cur += TENS[x];
      else if (x === "hundred") cur = (cur || 1) * 100;
      else if (x === "thousand") { total += (cur || 1) * 1000; cur = 0; }
      else if (x === "million") { total += (cur || 1) * 1e6; cur = 0; }
      else if (x === "and" && /^(hundred|thousand|million)$/.test(w[j - 1]) && isNum(w[j + 1])) continue;
      else break;
    }
    let num = total + cur, frac = "";
    if (w[j] === "point") { let k = j + 1; while (w[k] in SMALL && SMALL[w[k]] < 10) frac += SMALL[w[k++]]; if (frac) { num = +`${num}.${frac}`; j = k; } }
    if (w[i - 1] === "minus") num = -num;
    let k = j, square = false, nautical = false;
    if (w[k] === "square") { square = true; k++; }
    if (w[k] === "nautical") { nautical = true; k++; }
    let unit = UNIT[w[k]] || "";
    if (nautical && unit === "mi") unit = "nm";
    if (square && unit) unit = SQUARE[unit] || unit;
    const counts = !unit && COUNTED.has(w[j]);
    if (!unit && !counts && j - i === 1 && w[i] === "one" && !frac) { i = j - 1; continue; }
    out.push({ num, unit, about: w[i - 1] === "about" || (w[i - 1] === "minus" && w[i - 2] === "about"), text: frac ? `${Math.trunc(Math.abs(num))}.${frac}` : String(Math.abs(num)) });
    i = (unit ? k : j) - (unit ? 0 : 1);
  }
  return out;
}
// The figures a card shows: "83 m to 528 m above sea level" → [{ text: "83", unit: "m" }, { text: "528", unit: "m" }].
const SHOWN = /(-?\d[\d,]*(?:\.\d+)?)(?:\s(km²|m²|sq mi|sq nm|km|ha|acres?|mi|nm|ft|m)(?![\w²]))?/g;
export const shownNumbers = (text) => [...String(text).matchAll(SHOWN)].map((m) => ({ text: m[1].replace(/,/g, "").replace(/^-/, ""), unit: (m[2] || "").replace(/^acre$/, "acres") }));

const SEVERITY = /\b(?:high|medium|moderate|low|major|minor|severe|significant)[- ]risk\b|\bseverity\b|\brisk (?:rating|level|score)\b/i;
const ABSENCE = /\b(?:none|nothing)\s+(?:was\s+|were\s+|is\s+)?(?:found|nearby|present|recorded)\b|\bno\s+(?:\w+\s+){1,3}(?:nearby|found|present|recorded|within|in range)\b|\bfree of\b|\bclear of\b/i;
const COORD = /-?\d{1,3}\.\d{3,}|\b\d{5,6}\s*,?\s*\d{5,7}\b|\b[A-Z]{2}\s?\d{3,5}\s?\d{3,5}\b|\b1\s?:\s?\d{3,}\b/;
const PLACE = { on: /\bon the site\b/, edge: /\bat the site's edge\b/, search: /\bin the search area\b/, away: /\bfrom the edge\b/ };
const words = (t) => String(t).split(/\s+/).filter(Boolean).length;
// Two significant figures, by its own arithmetic (the writer uses toPrecision): the only rounding a voice may do.
const twoFigures = (x) => { if (!x) return 0; const p = 10 ** (Math.floor(Math.log10(Math.abs(x))) - 1); return Math.round(x / p) * p; };
const close = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
// A figure said for one shown: the same figure with no "about", or, with "about", the shown figure to two significant
// figures where that differs from it.
const saysShown = (n, v) => n.unit === v.unit && (n.about ? close(n.num, twoFigures(+v.text)) && !close(+v.text, twoFigures(+v.text)) : n.text === v.text);

// { ok, problems: [..] }. Nothing is fixed here; a problem means the briefing isn't shown.
export function checkBriefing(briefing, record) {
  const r = record?.tobler_run, problems = [];
  const bad = (m) => problems.push(m);
  if (!r || !briefing?.scenes?.length) return { ok: false, problems: ["no briefing or no record"] };
  if (briefing.run !== r.id) bad(`the briefing is for run ${briefing.run}, the record is ${r.id}`);
  const units = briefing.units || "metric";
  const dist = (km) => U.dist(km, units);
  const scenes = briefing.scenes;
  const sentencesOf = (s) => s.sentences || [];

  // Every flag once: one scene, one card, at least one sentence.
  const flagById = new Map((r.flags || []).map((f) => [f.id, f]));
  const seen = new Map();
  for (const s of scenes) for (const id of s.flags || []) seen.set(id, (seen.get(id) || 0) + 1);
  for (const id of flagById.keys()) if (seen.get(id) !== 1) bad(`flag ${id} is in ${seen.get(id) || 0} scenes, not one`);
  for (const id of seen.keys()) if (!flagById.has(id)) bad(`flag ${id} isn't in the record`);
  for (const s of scenes) {
    if (s.kind !== "findings") continue;
    if ((s.cards || []).length > 4) bad(`scene ${s.id} has ${s.cards.length} cards`);
    for (const id of s.flags || []) {
      if (s.cards.filter((c) => c.flag === id).length !== 1) bad(`scene ${s.id}: flag ${id} hasn't exactly one card`);
      if (!sentencesOf(s).some((x) => x.flag === id && x.card != null)) bad(`scene ${s.id}: flag ${id} has no sentence`);
    }
  }

  // Not checked: its own scene, not last, counting every check the record couldn't answer.
  const unanswered = (r.checks || []).filter((c) => c.state === "not_checked");
  const gi = scenes.findIndex((s) => s.kind === "gaps");
  if (gi < 0) bad("no not-checked scene");
  else {
    const g = scenes[gi];
    if (gi === scenes.length - 1) bad("the not-checked scene is last");
    if ((g.cards || []).length + (g.more || 0) !== unanswered.length) bad(`the not-checked scene counts ${(g.cards || []).length + (g.more || 0)}, the record has ${unanswered.length}`);
    const ids = new Set(unanswered.map((c) => c.id));
    for (const c of g.cards || []) { if (!ids.has(c.gap)) bad(`the not-checked scene lists ${c.gap}, which the record answered`); if (!/^Not checked/.test(c.shown)) bad(`a not-checked card reads "${c.shown}"`); }
    // Outage words: only for checks whose own reason is that the source didn't answer, counted from the record.
    const failed = unanswered.filter((c) => c.reason === "failed").length;
    for (const x of sentencesOf(g).filter((x) => /didn't answer/.test(x.text))) {
      if (failed < FAILED_HINT) bad(`the not-checked scene blames a service for ${failed} failed checks`);
      else if (/^All of them/.test(x.text) ? failed !== unanswered.length : !spokenNumbers(x.text).some((n) => n.num === failed)) bad(`the not-checked scene's failed count isn't the record's ${failed}`);
    }
    if (unanswered.length && !spokenNumbers(g.text ?? sentencesOf(g).map((x) => x.text).join(" ")).some((n) => n.num === unanswered.length)) bad("the not-checked scene doesn't say how many");
  }
  const stats = scenes.find((s) => s.kind === "stats")?.stats;
  if (stats) {
    const direct = (r.flags || []).filter((f) => ["on_site", "at_edge", "in_search_area"].includes(f.relevance?.class)).length;
    const want = { checks: (r.checks || []).length, flags: (r.flags || []).length, direct, further: (r.flags || []).length - direct, not_checked: unanswered.length };
    for (const k of Object.keys(want)) if (stats[k] !== want[k]) bad(`at a glance: ${k} is ${stats[k]}, the record gives ${want[k]}`);
  } else bad("no at-a-glance scene");

  // Sentence by sentence.
  let total = 0;
  for (const s of scenes) {
    for (const x of sentencesOf(s)) {
      const where = `scene ${s.id} "${x.text.slice(0, 60)}"`;
      total += words(x.text);
      // The site's name is the person's own and may hold a figure ("Bloco 6"); nothing else may.
      if (/\d/.test(x.text.split(String(r.site?.name || "\u0000")).join(""))) bad(`${where}: a figure in digits`);
      if (SEVERITY.test(x.text)) bad(`${where}: a rating`);
      if (ABSENCE.test(x.text)) bad(`${where}: says something is absent`);
      // A nearest town only as the record holds it from GeoNames, by its own name (known fault 5).
      const town = r.site?.nearest_town;
      if (/nearest town/i.test(x.text) && !(town?.name && /GeoNames/.test(town.source || "") && x.text.includes(town.name))) bad(`${where}: names a nearest town the record doesn't hold from GeoNames`);
      // Numbers said: each is a figure this sentence's card shows, unit and all; a fact sentence says all of them.
      const said = spokenNumbers(x.text), shown = (x.shown || []).flatMap(shownNumbers), left = [...shown];
      for (const n of said) {
        const k = left.findIndex((v) => saysShown(n, v));
        if (k < 0) bad(`${where}: says ${n.text}${n.unit ? ` ${n.unit}` : ""}, which its card doesn't show`); else left.splice(k, 1);
      }
      if (x.exact && left.length) bad(`${where}: doesn't say ${left.map((v) => `${v.text} ${v.unit}`.trim()).join(", ")}`);
      // Where a flag is: the record's measurement, in the one set of words, and nowhere else.
      const flag = x.flag ? flagById.get(x.flag) : null;
      const placing = flag && x.card != null;
      if (placing) {
        const { kind, km } = placeParts(flag);
        for (const [k, re] of Object.entries(PLACE)) if (re.test(x.text) !== (k === kind)) bad(`${where}: ${re.test(x.text) ? "says" : "doesn't say"} "${k}", the record's closest evidence is "${kind || "not measured"}"`);
        const card = s.cards[x.card];
        if (card?.flag !== x.flag) bad(`${where}: brings in another flag's card`);
        if (kind === "away") {
          if (!(x.shown || []).includes(dist(km))) bad(`${where}: its figure isn't the record's ${dist(km)}`);
          if (!card?.shown.includes(dist(km))) bad(`${where}: its card doesn't show the record's ${dist(km)}`);
          // A rounded distance stays in the record's band of the distance ladder.
          const shownKm = shownNumbers(dist(km))[0], d = said.find((n) => n.about && shownKm && n.unit === shownKm.unit);
          if (d) { const band = (v) => ladderFor(units).findIndex((e) => v <= e + 1e-9); if (band(km * d.num / +shownKm.text) !== band(km)) bad(`${where}: rounding moves ${dist(km)} into another distance band`); }
        }
      } else if (s.kind === "findings") {
        // A name or a concern places nothing.
        for (const re of [ON_WORDS, EDGE_WORDS, AROUND_WORDS, NEAR_WORDS, PLACE.away, PLACE.search]) if (re.test(x.text)) bad(`${where}: places a thing outside the flag's own sentence`);
        if (said.length) bad(`${where}: a figure outside the flag's own sentence`);
      }
    }
    for (const c of s.cards || []) if (COORD.test(`${c.label} ${c.shown}`)) bad(`scene ${s.id}: a card shows a coordinate, a grid reference or a scale`);
  }
  if (total > MAX_WORDS) bad(`${total} words, over ${MAX_WORDS}`);

  // The site's own figures, worked out again from the record.
  const site = scenes.find((s) => s.kind === "site");
  const area = U.area(r.site?.area_km2, units);
  const areaCard = site?.cards.find((c) => c.label === "Area");
  if (areaCard && areaCard.shown !== area) bad(`the area card shows ${areaCard.shown}, the record gives ${area}`);
  const hCard = site?.cards.find((c) => c.label === "Height");
  if (hCard) for (const m of [r.elevation?.min_m, r.elevation?.max_m]) if (!hCard.shown.includes(U.height(Math.abs(m), units))) bad(`the height card doesn't show the record's ${U.height(Math.abs(m), units)}`);
  if (scenes.at(-1).kind !== "end") bad("the briefing doesn't end with the close");
  return { ok: !problems.length, problems };
}
