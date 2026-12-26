// Units (package C, 27 Nov). The record is metric: every stored value, tool and run stays in km and km², and the
// analyst works in km. Units are for display and for reading what the person typed. This file is the only place in
// Tobler that holds a conversion factor (test/units.test.mjs checks that), and code does every conversion: the
// model never does. No DOM, so the tests can use it.
//
// Not here: the US survey foot. It belongs to coordinates (a state plane file's own unit), so it stays with the one
// geodesy path (js/fileimport.js and its EPSG definitions, invariant 1), never with display units.
import { fmtNum, fmtArea } from "./reference.js";

// Exact factors, by definition (international yard and pound agreement, 1959; the nautical mile, 1929).
export const M_PER = Object.freeze({ m: 1, km: 1000, ft: 0.3048, yd: 0.9144, mi: 1609.344, nmi: 1852 });
export const M2_PER = Object.freeze({
  m2: 1, ha: 10000, km2: 1e6,
  ft2: 0.09290304, // 0.3048²
  acre: 4046.8564224, // 43,560 ft²
  mi2: 2589988.110336, // 1,609.344²
  nmi2: 3429904, // 1,852²
});

// Round off floating-point noise (0.3048 × 150 is 45.720000000000006 in a double): 12 significant figures, finer
// than a micrometre on 50 km, so never a real digit.
const clean = (v) => +v.toPrecision(12);

export const UNIT_SETS = {
  metric: { label: "Metric (km)", dist: "km", area: "km²", scale: "metric", main: "km", areaMain: "km2" },
  imperial: { label: "Imperial (miles)", dist: "mi", area: "sq mi", scale: "imperial", main: "mi", areaMain: "mi2" },
  nautical: { label: "Nautical (nautical miles)", dist: "nm", area: "sq nm", scale: "nautical", main: "nmi", areaMain: "nmi2" },
};


let current = "metric";
export const setUnits = (u) => { current = UNIT_SETS[u] ? u : "metric"; return current; };
export const getUnits = () => current;
export const distUnit = () => UNIT_SETS[current].dist;
export const areaUnit = () => UNIT_SETS[current].area;

// Numbers both ways in the set's main unit, for inputs (the resize box) and the slider.
const kmPer = () => M_PER[UNIT_SETS[current].main] / 1000;
const km2Per = () => M2_PER[UNIT_SETS[current].areaMain] / 1e6;
export const toDist = (km) => km / kmPer();
export const fromDist = (v) => clean(v * kmPer());
export const toArea = (km2) => km2 / km2Per();
export const fromArea = (v) => clean(v * km2Per());

// Short distances. Metric and nautical: metres under 1 km (sea practice gives safety zones and passing distances in
// metres). Imperial: feet up to 1,000 ft (about 305 m, the imperial ladder's second edge), miles beyond. The switch is Rob's to confirm.
export const FEET_BELOW_FT = 1000;
const nearest = (v) => (v < 100 ? Math.round(v) : Math.round(v / 10) * 10);
const group = (v) => v.toLocaleString("en-GB");

export function dist(km, units = current) {
  if (km == null || !Number.isFinite(+km)) return "";
  const m = +km * 1000;
  if (units === "imperial") {
    const ft = m / M_PER.ft;
    if (nearest(ft) <= FEET_BELOW_FT) return `${group(nearest(ft))} ft`;
    return `${fmtNum(m / M_PER.mi)} mi`;
  }
  if (nearest(m) < 1000) return `${group(nearest(m))} m`; // 996 m is "1 km", never "1,000 m"
  return units === "nautical" ? `${fmtNum(m / M_PER.nmi)} nm` : `${fmtNum(+km)} km`;
}

// A distance in the record's metric words, for metric readers and words stored in the record: "700 m", "2.1 km". The card's
// rule (F157, Rob, 25 Dec): one distance reads the same everywhere, so no other file rounds one (test/units.test.mjs).
export const kmMetric = (v) => dist(v, "metric");

// A distance someone set, or how far a check looked: a setting, not a measurement, so it's never rounded to the nearest ten
// ("none found within 130 m" when 125 m was looked at claims more than was checked; F157, Rob, 26 Dec). The record keeps whole
// metres, so a round number of feet that fell on one is given back (0.046 km is 150 ft, not 151). Past 1,000 ft or 1 nm, as dist.
export function setDist(km, units = current) {
  if (km == null || !Number.isFinite(+km)) return "";
  const m = +km * 1000;
  if (units === "imperial") {
    const ft = m / M_PER.ft, five = Math.round(ft / 5) * 5, v = Math.abs(ft - five) * M_PER.ft <= 0.5 ? five : Math.round(ft);
    return v <= FEET_BELOW_FT ? `${group(v)} ft` : dist(km, units);
  }
  if (Math.round(m) < 1000) return `${group(Math.round(m))} m`;
  return units === "nautical" ? dist(km, units) : `${+(+km).toFixed(3)} km`;
}
export const setMetric = (v) => setDist(v, "metric");
// The same, with the metric value beside it, for anything the model reads (as distBoth).
export const setBoth = (km, units = current) => (units === "metric" ? setDist(km, units) : `${setDist(km, units)} (${setDist(km, "metric")})`);

// A share as words, for every reader (the statement step: four formatters became one): "all", "18%", "under 1%".
// A share of the site as a percentage, for the area budget's rows (H17, 14 Dec: one copy, from three): whole
// percentages, "100%" from 99.5%, and under half a percent as "under 1%" in a sentence or "<1%" in a table's column.
export const percentWords = (v, { short = false } = {}) => (v >= 0.995 ? "100%" : v > 0 && v < 0.005 ? (short ? "<1%" : "under 1%") : `${Math.round(v * 100)}%`);
export const shareWords = (v) => (v >= 0.995 ? "all" : v >= 0.01 ? `${Math.round(v * 100)}%` : "under 1%");

// The same distance in the person's units with the metric value after it, for anything the model reads: it can
// quote both and never has to convert ("1.2 mi (1.9 km)"). Metric shows the metric value alone.
export function distBoth(km, units = current) {
  if (km == null || !Number.isFinite(+km)) return "";
  const shown = dist(km, units);
  return units === "metric" ? shown : `${shown} (${dist(km, "metric")})`;
}

const acres = (n) => `${n} ${n === "1" || n === "1.0" ? "acre" : "acres"}`;

export function area(km2, units = current) {
  if (km2 == null || !Number.isFinite(+km2)) return "";
  if (units === "metric") return fmtArea(+km2);
  const m2 = +km2 * 1e6;
  // Small areas in acres for imperial (a site, a field); square miles or square nautical miles above that.
  if (units === "imperial" && m2 < M2_PER.mi2) return acres(fmtNum(clean(m2 / M2_PER.acre)));
  return units === "imperial" ? `${fmtNum(m2 / M2_PER.mi2)} sq mi` : `${fmtNum(m2 / M2_PER.nmi2)} sq nm`;
}

// An area in the record's metric words, as kmMetric is for a distance: square metres under a hectare, hectares to one decimal
// under 1 km², then square kilometres. One area reads the same everywhere (Rob, 26 Dec). The developable area is the one
// place that keeps to hectares whatever the size (hectares, below), so its rows can be added up.
export const areaMetric = (v) => area(v, "metric");

export function areaBoth(km2, units = current) {
  if (km2 == null || !Number.isFinite(+km2)) return "";
  const shown = area(km2, units);
  return units === "metric" ? shown : `${shown} (${area(km2, "metric")})`;
}

// Formatters to hand to code that writes a line (reference.summaryLine): for the page, the person's units; for
// anything the model reads, both, so it quotes and never converts.
export const forPage = () => ({ dist: (km) => dist(km), area: (km2) => area(km2) });
export const forModel = () => ({ dist: (km) => distBoth(km), area: (km2) => areaBoth(km2) });

// Site-sized areas (the area budget, 25 Nov): hectares, or acres for imperial. Always one decimal under 100.
export function hectares(ha, units = current) {
  if (ha == null || !Number.isFinite(+ha)) return "";
  const v = units === "imperial" ? clean((+ha * M2_PER.ha) / M2_PER.acre) : +ha;
  const n = v >= 100 ? Math.round(v).toLocaleString("en-GB") : v.toFixed(1);
  return units === "imperial" ? acres(n) : `${n} ha`;
}

// Reporting ladders. One metric ladder to 50 km (Rob, 26 Nov evening); in imperial a second ladder in round values
// that fall on US practice's search distances, ½ and 1 mile (Rob, 26 Nov: "B everywhere in imperial"; 40 CFR
// 312.26). Nautical uses the metric ladder. Bands are for reporting only: each finding keeps its own distance in
// metres, so changing units regroups the same findings. Edges are exact metres (300 ft is 91.44 m).
// Used by js/reach.js (rings, slider, a finding's band) and js/checks.js (each check's bands, counted on both).
const LADDER_SAID = {
  metric: [[100, "m"], [250, "m"], [500, "m"], [1, "km"], [2, "km"], [5, "km"], [10, "km"], [20, "km"], [30, "km"], [50, "km"]],
  imperial: [[300, "ft"], [1000, "ft"], [0.25, "mi"], [0.5, "mi"], [1, "mi"], [2, "mi"], [5, "mi"], [10, "mi"], [20, "mi"], [30, "mi"]],
};
const FRACTION = { 0.25: "¼", 0.5: "½", 0.75: "¾" };
const said = (v, u) => `${u === "mi" && FRACTION[v] ? FRACTION[v] : v.toLocaleString("en-GB")}`;
export function ladder(units = current) {
  return (LADDER_SAID[units] || LADDER_SAID.metric).map(([v, u]) => ({ km: clean((v * M_PER[u]) / 1000), value: said(v, u), unit: u }));
}
// An edge as the ladder says it ({ value, unit }): the ladder's own words where the edge is a step ("¼", "mi"),
// otherwise the distance in those units ("1.24", "mi").
export function edgeText(km, units = current) {
  const step = ladder(units === "imperial" ? "imperial" : "metric").find((e) => Math.abs(e.km - km) < 1e-9);
  if (step && (units === "imperial" || units === "metric")) return { value: step.value, unit: step.unit };
  const [value, unit] = dist(km, units).split(" ");
  return { value, unit };
}
// A ring's label: the ladder's own words for a step ("1,000 ft", "¼ mi"), the distance otherwise.
export const ringText = (km, units = current) => { const e = edgeText(km, units); return `${e.value} ${e.unit}`; };
// A band's words: "0–300 ft", "1,000 ft–¼ mi", "500 m–1 km", "2–5 km".
export function bandText(fromKm, toKm, units = current) {
  const b = edgeText(toKm, units);
  if (!(fromKm > 0)) return `0–${b.value} ${b.unit}`;
  const a = edgeText(fromKm, units);
  return a.unit === b.unit ? `${a.value}–${b.value} ${b.unit}` : `${a.value} ${a.unit}–${b.value} ${b.unit}`;
}
// The bands inside a reach, closed at the reach itself: [{ from_km, to_km, label }], e.g. "1,000 ft–¼ mi", "1–1.24 mi".
export function ladderBands(reachKm, units = current) {
  const steps = ladder(units).filter((e) => e.km < reachKm - 1e-9).map((e) => e.km);
  const edges = [0, ...steps, reachKm];
  return edges.slice(1).map((to, i) => ({ from_km: edges[i], to_km: to, label: bandText(edges[i], to, units) }));
}

// A length as the person said it ("150", "feet") → km, with what was said kept beside it for the record. Accepts the
// usual spellings and abbreviations, singular or plural; anything else returns null (never a guess).
const SPELLINGS = {
  m: ["m", "metre", "metres", "meter", "meters", "mtr", "mtrs"],
  km: ["km", "kms", "kilometre", "kilometres", "kilometer", "kilometers", "k", "klick", "klicks"],
  ft: ["ft", "foot", "feet", "'", "′"],
  yd: ["yd", "yds", "yard", "yards"],
  mi: ["mi", "mile", "miles", "statute mile", "statute miles"],
  nmi: ["nm", "nmi", "nautical mile", "nautical miles", "nautical", "nm.", "n mile", "n miles"],
};
const UNIT_OF = new Map(Object.entries(SPELLINGS).flatMap(([u, ws]) => ws.map((w) => [w, u])));
export const ACCEPTED_UNITS = Object.freeze(Object.fromEntries(Object.entries(SPELLINGS).map(([u, ws]) => [u, [...ws]])));

export function unitOf(said) {
  const w = String(said ?? "").trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
  return UNIT_OF.get(w) || UNIT_OF.get(w.replace(/s$/, "")) || null;
}

export function parseLength(value, unit) {
  const v = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(/,/g, ""));
  const u = unitOf(unit);
  if (!Number.isFinite(v) || v < 0 || !u) return null;
  return { km: clean((v * M_PER[u]) / 1000), said: { value: v, unit: String(unit).trim() }, unit: u };
}

// The areas and lengths a piece of text states, with exact factors: for code that has to know which figure a written
// reply gave (js/currentsite.js; the follow-ups eval's marker). Never for building anything: a figure read from words
// is only ever compared with one that code measured.
const AREA_WORDS = [["ha", /ha|hectares?/], ["km2", /km²|km2|sq\.? ?km|square kilomet(?:re|er)s?/], ["acre", /acres?/], ["mi2", /sq\.? ?mi(?:les?)?|mi²|mi2|square miles?/], ["nmi2", /sq\.? ?nmi?|nmi?²|nmi?2|square nautical miles?/], ["m2", /m²|m2|sq\.? ?m|square met(?:re|er)s?/]];
const LENGTH_WORDS = [["km", /km|kilomet(?:re|er)s?/], ["mi", /mi|miles?/], ["nmi", /nmi?|nautical miles?/], ["m", /m|met(?:re|er)s?/], ["ft", /ft|feet|foot/]];
const figures = (text, words, per) => {
  const out = [], re = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${words.map(([, w]) => w.source).join("|")})(?![\\p{L}\\p{N}²])`, "giu");
  for (const m of String(text ?? "").matchAll(re)) {
    const unit = words.find(([, w]) => new RegExp(`^(?:${w.source})$`, "i").test(m[2]))[0];
    out.push({ value: clean((+m[1].replace(/,/g, "") * per[unit]) / per.kilo), unit, said: m[0], at: m.index });
  }
  return out;
};
/** Areas stated in a text: [{ km2, unit, said, at }]. */
export const areasIn = (text) => figures(text, AREA_WORDS, { ...M2_PER, kilo: 1e6 }).map(({ value, ...x }) => ({ km2: value, ...x }));
/** Lengths stated in a text, areas left out ("2 km²" isn't 2 km): [{ km, unit, said, at }]. */
export const lengthsIn = (text) => { const areas = areasIn(text); return figures(text, LENGTH_WORDS, { ...M_PER, kilo: 1000 }).filter((l) => !areas.some((a) => a.at === l.at)).map(({ value, ...x }) => ({ km: value, ...x })); };

// Package A's input: a distance as the person said it, in km, or null. A unit left out means km. Same rules and
// factors as parseLength.
export function toKm(value, unit = "km") {
  if (value == null || value === "") return null;
  return parseLength(value, String(unit ?? "").trim() || "km")?.km ?? null;
}

// The default units for a place, from its country: imperial in the United States, metric elsewhere (the UK,
// Australia and the Netherlands among them), nautical offered at sea. The person's own choice in Settings always
// wins. `country` may be an ISO code or a Natural Earth name.
const IMPERIAL = new Set(["US", "USA", "UNITED STATES", "UNITED STATES OF AMERICA"]);
export function unitsFor({ country, offshore = false, chosen } = {}) {
  if (chosen && UNIT_SETS[chosen]) return { units: chosen, why: "your choice in Settings", offer_nautical: false };
  const c = String(country ?? "").trim().toUpperCase();
  if (IMPERIAL.has(c)) return { units: "imperial", why: "the usual units in the United States", offer_nautical: offshore };
  return { units: "metric", why: c ? "the usual units where the site is" : "metric, the default", offer_nautical: offshore };
}

// A line for the report and the share link: which units the page shows.
export function unitsLine(units = current) {
  return units === "metric" ? "Distances in metres and kilometres; areas in hectares and km²."
    : units === "imperial" ? "Distances in feet and miles; areas in acres and square miles. Tobler's record is metric; these are converted from it."
    : "Distances in metres and nautical miles; areas in hectares and square nautical miles. Tobler's record is metric; these are converted from it.";
}

// Text written in km shown in the person's units: "12.4 km" → "7.7 mi". The last resort only, for text that code
// didn't build from a value (catalogue prose, older runs); anything with a value to hand uses dist() or area().
export function localise(text) {
  if (current === "metric") return String(text ?? "");
  const num = (n) => +String(n).replace(/,/g, "");
  return String(text ?? "")
    // Ranges first, so both ends convert: "1–2 km", "100–250 m".
    .replace(/(\d[\d,]*(?:\.\d+)?)\s?[–-]\s?(\d[\d,]*(?:\.\d+)?)\s?(km|m)(?![²2a-zA-Z])/g, (_, a, b, u) => {
      const k = u === "km" ? 1 : 0.001;
      return bandText(num(a) * k, num(b) * k);
    })
    .replace(/(\d[\d,]*(?:\.\d+)?)\s?(km²|km2|km|m)(?![²2a-zA-Z])/g, (_, n, u) => (u === "km" ? dist(num(n)) : u === "m" ? dist(num(n) / 1000) : area(num(n))));
}

// One line for the conversation agent. It never converts: the summary it reads carries distances in the person's
// units with the metric value beside them (distBoth), and it quotes those as written.
export function unitsNote() {
  if (current === "metric") return "";
  const name = current === "imperial" ? "feet and miles" : "nautical miles";
  return `The person reads distances in ${name}. Where this summary gives a distance in their units, quote it as written; never convert a number yourself. A figure given only in km stays in km.`;
}

// ---- Said aloud (the video briefing, 2 Dec) --------------------------------------------------------------------
// What a voice or a caption says is the figure the card shows, in words: sayDist(1.59) is "one point five nine
// kilometres" beside a card reading "1.59 km". Both come from dist() or area() above, so the spoken number can never
// differ from the shown one. The briefing's voice rounds on top of this by one fixed rule (speechFigure, below), and
// the check works that rule out again; nothing else rounds, and "nearly" or "just under" are never said.
const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
function wholeWords(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${wholeWords(n % 100)}` : ""}`;
  if (n < 1e6) { const r = n % 1000; return `${wholeWords(Math.floor(n / 1000))} thousand${r ? (r < 100 ? ` and ${wholeWords(r)}` : ` ${wholeWords(r)}`) : ""}`; }
  const r = n % 1e6;
  return `${wholeWords(Math.floor(n / 1e6))} million${r ? (r < 100 ? ` and ${wholeWords(r)}` : ` ${wholeWords(r)}`) : ""}`;
}
// A number as it is written on a card ("1,000", "12.6", "0.05", "-426") in words. Decimals are read digit by digit.
// Anything that isn't a plain number returns "", never a guess.
export function sayNumber(written) {
  const s = String(written ?? "").replace(/,/g, "").replace(/−/g, "-").trim();
  if (!/^-?\d+(\.\d+)?$/.test(s) || s.replace(/\D/g, "").length > 12) return "";
  const [whole, frac] = s.replace(/^-/, "").split(".");
  if (+whole >= 1e9) return "";
  const words = wholeWords(+whole) + (frac ? ` point ${[...frac].map((d) => ONES[+d]).join(" ")}` : "");
  return s.startsWith("-") && +s !== 0 ? `minus ${words}` : words;
}
export const sayCount = (n) => (Number.isInteger(n) && n >= 0 ? sayNumber(String(n)) : "");

const UNIT_WORDS = {
  m: ["metre", "metres"], km: ["kilometre", "kilometres"], ft: ["foot", "feet"], mi: ["mile", "miles"], nm: ["nautical mile", "nautical miles"],
  "m²": ["square metre", "square metres"], ha: ["hectare", "hectares"], "km²": ["square kilometre", "square kilometres"],
  acre: ["acre", "acres"], acres: ["acre", "acres"], "sq mi": ["square mile", "square miles"], "sq nm": ["square nautical mile", "square nautical miles"],
};
// "1.59 km" → "one point five nine kilometres"; "1 mi" → "one mile". "" if the text isn't a number and a known unit.
export function sayQuantity(shown) {
  const m = String(shown ?? "").match(/^(-?[\d,]+(?:\.\d+)?)\s(.+)$/);
  const unit = m && UNIT_WORDS[m[2]];
  const n = m ? sayNumber(m[1]) : "";
  return unit && n ? `${n} ${unit[m[1] === "1" ? 0 : 1]}` : "";
}
export const sayDist = (km, units = current) => sayQuantity(dist(km, units));
// Speech only (Rob, 2 Dec, evening): a figure the way a person says it. Two significant figures, and "about" when
// that changes it: "3.86 km" is said "about three point nine kilometres", "482 m" "about four hundred and eighty
// metres". The card keeps the true figure. Metres that would round to a thousand or more stay as they are (a
// distance changes unit at 1 km). js/briefingcheck.js works the rounding out again with its own arithmetic.
export function speechFigure(shown) {
  const m = String(shown ?? "").match(/^(-?[\d,]+(?:\.\d+)?)\s(.+)$/);
  const v = m ? +m[1].replace(/,/g, "") : NaN;
  if (!Number.isFinite(v) || v === 0) return { text: String(shown ?? ""), about: false, ratio: 1 };
  const r = +v.toPrecision(2);
  if (r === v || (m[2] === "m" && Math.abs(r) >= 1000)) return { text: String(shown), about: false, ratio: 1 };
  return { text: `${Number.isInteger(r) ? group(r) : String(r)} ${m[2]}`, about: true, ratio: r / v };
}
export const sayRounded = (shown) => { const f = speechFigure(shown); const q = sayQuantity(f.text); return q && f.about ? `about ${q}` : q; };

export const sayArea = (km2, units = current) => sayQuantity(area(km2, units));

// A height above or below sea level, from metres: whole metres, or whole feet for imperial (a height is never given
// in miles, so dist() doesn't fit). Shown and said from the same rounded figure.
export function height(m, units = current) {
  if (m == null || !Number.isFinite(+m)) return "";
  return units === "imperial" ? `${group(Math.round(+m / M_PER.ft))} ft` : `${group(Math.round(+m))} m`;
}
export const sayHeight = (m, units = current) => sayQuantity(height(m, units));
