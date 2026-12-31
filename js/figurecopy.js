// What's printed on a map figure, copied once by the model and checked here (V1, 31 Dec 2026; claude/figure-copy-design-2026-12-29.md; the
// method is the figure-copying skill in pushpingeo/tobler-skills). With the person's yes one picture of the page goes, once, through
// tobler-api's /v1/figure. The model gives strings; everything that's worked out from them is worked out here (invariant 3): a bar's length
// with any piece left of zero, where a printed grid reference is, which names lie together. How sure the model says it is counts only
// against a value, never for it: what makes a copy "checked" is a second thing on the page that says the same.
// No page code: js/ws/figurepanel.js asks, fills the form and shows the lines. Nothing here keeps or logs the picture (invariant 7).
import { askClaude } from "./askclaude.js";
import { parseCoordinates } from "./coords.js";
import { onPage } from "./docread.js";
import { distanceKm } from "./measure.js";
import { SHEETS_MM } from "./figuresite.js";
import { M_PER, unitOf } from "./units.js";

export const COPY_TIMEOUT_MS = 30000;

// ---- the picture
// The biggest size the model sees whole, by Anthropic's own rule: anything bigger is shrunk before it looks, so it's shrunk here, and what's
// tested is what's seen. see: CONFIG.modelSees, beside the model's name. Returns [w, h].
export function sizeFor(w, h, { side, tokens, patch }) {
  let f = Math.min(1, side / Math.max(w, h));
  const at = (v) => Math.max(1, Math.floor(v * f)), cost = () => Math.ceil(at(w) / patch) * Math.ceil(at(h) / patch);
  while (cost() > tokens) f *= 0.998;
  return [at(w), at(h)];
}
const MOST_BYTES = 1_450_000; // of JPEG: with base64's third more, under the Worker's 2 MB
// canvas: the page as drawn, already the right way up. → { data (base64), w, h, bytes, quality }. The copy's canvas is emptied straight after, for phones.
export async function pictureOf(canvas, see) {
  const [w, h] = sizeFor(canvas.width, canvas.height, see), small = document.createElement("canvas"), g = small.getContext("2d");
  small.width = w; small.height = h;
  g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = "high"; g.drawImage(canvas, 0, 0, w, h);
  try {
    for (const quality of [0.9, 0.8, 0.65, 0.5]) {
      const blob = await new Promise((ok) => small.toBlob(ok, "image/jpeg", quality));
      if (blob?.type === "image/jpeg" && blob.size <= MOST_BYTES) return { data: base64(new Uint8Array(await blob.arrayBuffer())), w, h, bytes: blob.size, quality };
    }
  } finally { small.width = small.height = 0; }
  throw new Error("the picture couldn't be made small enough to send");
}
function base64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }

// One picture, one reply: { copy, usage, skill, model }. One yes sends it once: a dropped connection isn't tried again by itself.
export const askForCopy = (picture, { proxyUrl, ownKey = null, fetchFn } = {}) => askClaude({
  proxyUrl, path: "/v1/figure", body: { picture: picture.data }, ownKey, timeoutMs: COPY_TIMEOUT_MS, retry: false, ...(fetchFn ? { fetchFn } : {}),
  words: { failed: (status) => `the reading failed (${status})` },
}).then((j) => { if (!j?.copy) throw new Error("the reading came back without its copy"); return j; });

// ---- reading what came back
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
// "1:25,000", "1:25.000", "1:1250 @ A1" → 25000, 25000, 1250. Null for anything a map figure's scale wouldn't be,
// and where two different ones were copied together.
export function ratioOf(s) {
  const all = new Set([...clean(s).matchAll(/(?:^|[^\d.,])1\s*(?:[:/]|\bin\b)\s*(\d{1,3}(?:[., ]\d{3})+(?!\d)|\d+)/gi)].map((m) => +m[1].replace(/\D/g, ""))), [n] = all;
  return all.size === 1 && n >= 50 && n <= 10_000_000 ? n : null;
}
export const PAPER = { ...SHEETS_MM, A5: 210, "11x17": 431.8 }; // the long side, mm: the form's own list, and two that are read but aren't in it
export function paperOf(s) {
  const t = clean(s).toUpperCase(), a = t.match(/\bA[0-5]\b/);
  return a ? a[0] : /\b11\s*(?:IN\.?|"|”)?\s*[X×]\s*17\b|\b17\s*(?:IN\.?|"|”)?\s*[X×]\s*11\b/.test(t) ? "11x17" : null;
}
// The paper a PDF's page is, from its long side in millimetres. A crop or an odd size is null.
export const paperAt = (mm) => Object.keys(PAPER).find((k) => Math.abs(PAPER[k] / mm - 1) < 0.01) || null;

// A label's number and its unit, if it carries one. dots: read "1.000" as a thousand, as Dutch and German figures print it.
function numberIn(label, dots = false) {
  const m = clean(label).match(/^([\d][\d.,\s]*?)\s*([a-zA-Z]+)?\.?$/);
  if (!m) return null;
  const t = m[1].replace(/\s/g, ""), [group, point] = dots ? [".", ","] : [",", "."], grouped = new RegExp(`^\\d{1,3}(\\${group}\\d{3})+(\\${point}\\d+)?$`);
  const n = Number(grouped.test(t) ? t.replaceAll(group, "").replace(point, ".") : t.replace(",", ".")), unit = m[2] ? unitOf(m[2]) : null;
  return Number.isFinite(n) && (!m[2] || unit in M_PER) ? { n, unit } : null;
}
const FURTHEST_STEP = 5; // a label more than this many times the one before it isn't the same bar's: a misread
const rises = (v) => v.every((x, i) => x > (v[i - 1] || 0) && (i === 0 || x <= FURTHEST_STEP * v[i - 1]));
// The bar's length from its labels, left to right: { m, left_m, text }, or { why }. Labels fall to zero, then rise from it; any piece left of
// zero is added here. A lone label is the whole length. Several with no zero among them don't say where the bar starts, so they aren't used.
export function barOf({ labels = [], unit = null } = {}) {
  const word = labels.find((l) => /^[a-z]+\.?$/i.test(clean(l)) && unitOf(clean(l)) in M_PER), rest = labels.filter((l) => l !== word && clean(l)), said = [...new Set([unit, word].map((u) => unitOf(clean(u))).filter((u) => u in M_PER))];
  const read = (dots) => {
    const got = rest.map((l) => numberIn(l, dots));
    if (!got.length || got.some((g) => !g)) return { why: "its labels couldn't be read" };
    const units = [...new Set([...got.map((g) => g.unit).filter(Boolean), ...said])], v = got.map((g) => g.n), zero = v.indexOf(0);
    // one length said in two units, one above the other ("300 m", "1000 ft"): the same bar where they agree
    if (units.length > 1) { const m = got.map((g) => g.n * M_PER[g.unit]); return zero < 0 && got.every((g) => g.unit) && Math.max(...m) / Math.min(...m) < 1.05 ? length(v[0], 0, got[0].unit) : { why: "its labels are in different units" }; }
    const [u] = units;
    if (!u) return { why: "no unit is printed with it" };
    if (v.length === 1 && v[0] > 0) return length(v[0], 0, u);
    if (zero < 0) return { why: "no zero was read on it, so where it starts isn't known" };
    const left = v.slice(0, zero).reverse(), right = v.slice(zero + 1);
    return right.length && rises(left) && rises(right) ? length(right.at(-1), left.at(-1) || 0, u) : { why: "its labels don't rise as a scale bar's do" };
  };
  const plain = read(false), dotted = rest.some((l) => /\d\.\d{3}(?!\d)/.test(l)) ? read(true) : plain;
  if (plain.m && dotted.m && plain.m !== dotted.m) return { why: "a dot in its labels could mean a thousand or a decimal" };
  return plain.m ? plain : dotted.m ? dotted : plain;
}
const length = (right, left, unit) => { const n = +(right + left).toPrecision(9); return { m: +(n * M_PER[unit]).toPrecision(9), left_m: +(left * M_PER[unit]).toPrecision(9), text: `${n} ${unit}` }; };

// Two bare numbers are a position only once it's known which grid they're in, and that depends on the country (Rob, 31 Dec: the person is asked for it when
// the figure is added). code: the one grid a printed pair there is read in, from catalogue/grids.json; none where a country has several zones. in:
// its real outlines, which a reading has to land in (invariant 2). Northern Ireland isn't in Great Britain's grid, so it isn't in its outline here.
export const COUNTRIES = {
  gb: { name: "Great Britain", in: ["uk-areas", ["England", "Scotland", "Wales"]], code: 27700, grid: "British National Grid" }, nl: { name: "Netherlands", in: ["countries", ["Netherlands"]], code: 28992, grid: "the Dutch RD grid" },
  us: { name: "United States", in: ["countries", ["United States of America"]] }, au: { name: "Australia", in: ["countries", ["Australia"]] }, other: { name: "Somewhere else" },
};
// at: a copied position marked bare. toWgs84(pair, code) → lonlat, through the registry; inside(lonlat, key) → is it in that country? → the same with a lonlat, or a why.
export async function readIn(country, at, { toWgs84, inside }) {
  const c = COUNTRIES[country], [a, b] = at.pair;
  if (Math.abs(a) <= 180 && Math.abs(b) <= 180) { // degrees, in one order or the other: the one that's in the country
    const fits = []; for (const [lon, lat] of [[b, a], [a, b]]) if (Math.abs(lat) <= 90 && c.in && (await inside([lon, lat], country))) fits.push([lon, lat]);
    return fits.length === 1 ? { ...at, lonlat: fits[0], system: "degrees", as: "latitude and longitude" } : { ...at, why: "which number is the latitude isn't clear" };
  }
  if (!c.code) return { ...at, why: `the country alone doesn't say which grid they're in` };
  try { const lonlat = await toWgs84([a, b], c.code); return (await inside(lonlat, country)) ? { ...at, lonlat, system: `EPSG:${c.code}`, as: c.grid } : { ...at, why: `read as ${c.grid} they aren't in ${c.name}` }; }
  catch (e) { return { ...at, why: /No transformation/i.test(e.message) ? `read as ${c.grid} they aren't in ${c.name}` : `they couldn't be read as ${c.grid} (${e.message})` }; } // the registry has nothing for there: outside the grid's own area
}
// The two numbers of a printed pair, easting first as printed: "233042, 736002", "E 121000 N 487000", "1.234.567 7.654.321" is left alone.
function pairIn(said) { const n = said.replace(/(\d)[, ](?=\d{3}(?:\D|$))(?!\s*\d{4,})/g, "$1").match(/-?\d+(?:\.\d+)?/g); return n?.length === 2 ? n.map(Number) : null; }

export const MOST_LOOKED_UP = 6, HITS = 20; // names, and what the place search may give for each: a common name needs room for its other places
// The reply, field by field: what can be used, and what was copied but can't be, with why. A bad field never costs a good one.
//   { scale: { n, said, sure }, paper: { size, said, sure }, bar: { m, left_m, text, labels, sure }, at: [{ what, said, lonlat, precision_m, sure }],
//     names: [text], unused: [{ field, said, why }], empty }
export function readCopy(c) {
  const out = { scale: null, paper: null, bar: null, at: [], names: [], unused: [], empty: false }, no = (field, said, why) => out.unused.push({ field, said, why });
  const s = clean(c?.scale?.text), p = clean(c?.sheet?.text);
  if (s) { const n = ratioOf(s); if (n) out.scale = { n, said: s, sure: c.scale.sure === true }; else no("scale", s, "it isn't a scale Tobler can read"); }
  if (p) { const size = paperOf(p); if (size) out.paper = { size, said: p, sure: c.sheet.sure === true }; else no("paper", p, "it isn't a paper size Tobler knows"); }
  const bars = (c?.bars || []).map((b) => ({ ...barOf(b), labels: b.labels || [], sure: b.sure === true })), good = bars.filter((b) => b.m);
  for (const b of bars) if (!b.m) no("bar", b.labels.join(", "), b.why);
  // Two bars of different lengths (kilometres and miles): the page's own finder measures one, and nothing says which.
  if (good.length && good.every((b) => Math.abs(b.m / good[0].m - 1) < 1e-6)) out.bar = good[0]; else for (const b of good) no("bar", b.labels.join(", "), "there's more than one, and they aren't the same length");
  for (const [what, f] of [["grid reference", c?.grid_ref], ["map centre", c?.centre]]) {
    const said = clean(f?.text), at = said && parseCoordinates(said);
    // A lettered reference, or degrees that say which is which, stands alone. Anything else waits for the country.
    const clear = at && !at.alternative && !/eastings/.test(at.system), pair = said && !clear && pairIn(said);
    if (pair) out.at.push({ what, said, bare: true, pair, sure: f.sure === true }); else if (at && clear) out.at.push({ what, said, lonlat: [at.lon, at.lat], system: at.system, sure: f.sure === true }); else if (said) no(what, said, "Tobler couldn't read it as a position");
  }
  const post = clean(c?.postcode?.text), names = (c?.places || []).map((x) => clean(x?.text)).filter((t, i, a) => t.length > 1 && a.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
  out.names = post ? [...names.slice(0, MOST_LOOKED_UP - 1), post] : names.slice(0, MOST_LOOKED_UP);
  out.empty = !out.scale && !out.paper && !out.bar && !out.at.length && !out.names.length;
  return out;
}

// ---- against the page's own text (a PDF's). It can show a copy was copied right. It never fills a gap: a page can hold words nobody can see.
const RATIOS = /(?:^|[^\d.,:])1\s*[:/]\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?: \d{3})*)/g, INCHES = /\b(?:1|one)\s*(?:"|”|in\b\.?|inch(?:es)?)\s*(?:=|:|to|equals)\s*\d/gi;
// Every scale in the text, each once. A space may be a thousands mark or the gap to the next number, so both readings are kept.
function scalesIn(text) {
  const out = [...text.matchAll(RATIOS)].map(([, t]) => new Set([+t.replace(/\D/g, ""), +t.split(" ")[0].replace(/\D/g, "")]));
  const each = new Map(out.map((s) => [[...s].join("|"), s]));
  [...text.matchAll(INCHES)].forEach(([t]) => each.set(t.toLowerCase().replace(/\s/g, ""), new Set()));
  return [...each.values()];
}
// "only": the text's one scale (however often it's printed) is this, with one paper size, which is the page's own. "missing": the text has scales and this isn't one. null: it can't say.
// Two scales (a key plan, an inset) don't say which map each belongs to. A page smaller than the paper it says it is has been reduced, and its scale with it.
// paper: what the copy says it is, which counts the same.
export function scaleInText(n, text, { page_mm = null, paper = null } = {}) {
  const t = clean(text), all = scalesIn(t), papers = new Set([...t.toUpperCase().matchAll(/\bA[0-5]\b/g)].map((m) => m[0])); if (paperOf(t.replace(/\bA[0-5]\b/gi, "")) === "11x17") papers.add("11x17");
  if (paper) papers.add(paper);
  if (!all.length) return null;
  if (!all.some((s) => s.has(n))) return "missing";
  return all.every((s) => s.has(n)) && papers.size === 1 && page_mm && paperAt(page_mm) === [...papers][0] ? "only" : null;
}
// Were the bar's labels copied right? "missing" where the text has some of them and not the last; null where it can't say.
export function barInText(labels, text) {
  const own = labels.filter((l) => clean(l).replace(/\D/g, "").length > 1);
  return own.length > 1 && own.slice(0, -1).some((l) => onPage(l, text)) && !onPage(own.at(-1), text) ? "missing" : null;
}

// ---- the line under a field. agrees: the bar and the scale, measured on this page, say the same (true), don't (false), or one is missing (null).
export const NOT_CHECKED = "Copied, not checked: compare it with the figure", NOT_IN_TEXT = "Copied, not checked. The page's text doesn't have this: compare it with the figure";
export function saidOfScale({ sure }, { agrees = null, text = null } = {}) {
  if (text === "missing") return { checked: null, line: NOT_IN_TEXT };
  if (!sure || agrees === false) return { checked: null, line: NOT_CHECKED };
  return agrees ? { checked: "the scale bar", line: "Copied, and it agrees with the scale bar" } : text === "only" ? { checked: "the page's text", line: "Copied, and it's the only scale in the page's text" } : { checked: null, line: NOT_CHECKED };
}
export function saidOfBar({ sure }, { agrees = null, text = null } = {}) {
  if (text === "missing") return { checked: null, line: NOT_IN_TEXT };
  return sure && agrees ? { checked: "the printed scale", line: "Copied, and it agrees with the printed scale" } : { checked: null, line: NOT_CHECKED };
}

// ---- where it is
// How far apart two names on one figure can lie: its own width, or 2 km on a small plan. Where nothing says how wide it is, only 2 km: a guess at the width
// let two common names 34 km apart agree in the wrong valley (31 Dec 2026).
export const NEAR_M = 2000;
export const widthOf = (m_per_px, longSidePx) => Math.max(NEAR_M, (m_per_px || 0) * longSidePx);
const apart = (a, b) => distanceKm(a, b) * 1000, middle = (v) => { const s = [...v].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
// finds: [{ text, hits: [{ name, where, lonlat }] }], one for each copied name. The spot where the most names lie together, within wide_m.
// → { best: { hit, lonlat, names }, next } where two or more agree and no other spot has as many, else null. Two copied names that found the
// same thing ("Tayinloan" and "Tayinloan, Argyll") are one witness, not two.
export function whereNamesAgree(finds, wide_m) {
  const spots = finds.flatMap((f) => f.hits.map((hit) => {
    const near = finds.map((g) => ({ text: g.text, hit: g === f ? hit : g.hits.filter((x) => apart(x.lonlat, hit.lonlat) <= wide_m).sort((a, b) => apart(a.lonlat, hit.lonlat) - apart(b.lonlat, hit.lonlat))[0] })).filter((x) => x.hit);
    const own = near.filter((x, i) => !near.slice(0, i).some((y) => y.hit.name === x.hit.name && apart(y.hit.lonlat, x.hit.lonlat) < 1000));
    return { hit, near: own, n: own.length };
  })).sort((a, b) => b.n - a.n);
  const top = spots[0];
  if (!top || top.n < 2) return null;
  const next = Math.max(0, ...spots.filter((s) => apart(s.hit.lonlat, top.hit.lonlat) > 2 * wide_m).map((s) => s.n));
  if (next >= top.n) return null;
  return { hit: top.hit, names: top.near.map((x) => x.text), n: top.n, next, lonlat: [middle(top.near.map((x) => x.hit.lonlat[0])), middle(top.near.map((x) => x.hit.lonlat[1]))] };
}
// Looks the names up one at a time. search: (name) → hits, with no pull towards the map in view, or common names would agree wherever it is.
export async function lookUp(names, search) {
  const finds = [];
  let failed = 0;
  for (const text of names) try { finds.push({ text, hits: await search(text) }); } catch { failed++; }
  return { finds, down: !!failed && failed === names.length, failed };
}
// Where to start from. → { fill: { lonlat, value, line, checked, from } } or { list: [hits to pick from], why }.
//   Two printed positions back each other only where they're written differently (a lettered reference, and eastings and northings): the same print
//   copied into both fields is one witness, not two.
//   A printed position comes first, but not where a second one, or the names, lie somewhere else: then nothing is filled.
export function placeFrom({ at = [], finds = [] }, wide_m) {
  const agree = whereNamesAgree(finds, wide_m), far = (a, b) => apart(a, b) > wide_m, known = at.filter((a) => a.lonlat), unread = at.find((a) => !a.lonlat), [first, second] = known, as = (a) => (a.as ? `, read as ${a.as}` : "");
  const list = [...known.map((a) => ({ name: a.said, where: `the ${a.what} printed on it`, lonlat: a.lonlat, printed: true })), ...finds.flatMap((f) => f.hits.slice(0, 3))].slice(0, 8);
  if (first) {
    if ((second && far(first.lonlat, second.lonlat)) || (agree && far(first.lonlat, agree.lonlat))) return { list, why: "What's printed on it points to different places. Which is it near?" };
    const by = agree ? `${agree.n} names on the figure agree` : second && second.system !== first.system ? "the map centre printed on it agrees" : null;
    return { fill: { lonlat: first.lonlat, value: first.said, from: first.what, checked: first.sure ? by : null, line: `The ${first.what} printed on it${as(first)}. ${by ? `${by.replace(/^./, (x) => x.toUpperCase())}.` : "Not checked: compare it with the figure."}` } };
  }
  if (agree) return { fill: { lonlat: agree.lonlat, value: [agree.hit.name, agree.hit.where].filter(Boolean).join(", "), from: "names", checked: `${agree.n} names agree`, line: `Near ${agree.hit.name}: ${agree.n} names on the figure agree.` } };
  // A pair of numbers with nothing else to go on: say what's missing, not a guess.
  if (unread) return { list, needs: unread.why ? null : "country", why: `The ${unread.what} printed on it is two numbers (${unread.said}), and ${unread.why || "what they mean depends on the country. Choose it above"}.${unread.why ? " Type a place near it." : ""}` };
  return { list, why: !list.length ? "" : finds.filter((f) => f.hits.length).length === 1 ? "Only one of its names was found, so nothing backs it up. Is it near here?" : "These names are on the figure, but they don't lie together. Which is it near?" };
}

// ---- what's kept with the site (invariant 7: what was copied is kept with the site made from it; the picture never is)
// used: { scale, paper, bar, place } as the form had them when the figure was placed; kept: which of those are still the copy's own.
export function recordOf(copy, used, kept, checked = {}, country = null) {
  const r = copy.read, said = { scale: r.scale?.said, paper: r.paper?.said, bar: r.bar && `${r.bar.labels.join(", ")} (${r.bar.text})`, place: r.at.length ? r.at.map((a) => a.said).join("; ") : r.names.join("; ") || null };
  const fields = Object.fromEntries(Object.entries(said).filter(([, v]) => v).map(([k, v]) => [k, { copied: v, used: used[k] ?? null, ...(kept[k] ? { checked: checked[k] || null } : { changed_by_the_person: true }) }]));
  return { with: copy.skill, model: copy.model, at: copy.at, page: copy.page, picture: [copy.picture.w, copy.picture.h], ...(country ? { country_given: COUNTRIES[country].name } : {}), fields, ...(r.unused.length ? { not_used: r.unused.map((u) => ({ field: u.field, copied: u.said, why: u.why })) } : {}) };
}
