// The grounding check's scorer (design: claude/grounding-check-design-2026-12-05.md). Pure code: no network, no model.
// It pulls every figure out of a host's reply, then looks each one up in what Tobler gave the host (the tool results it
// read) and in the stored run. A figure found with matching words around it is grounded; anything else goes to the
// classifier (scripts/grounding-check.mjs), which sorts it as invented, misread, Tobler's own error or the host's own
// computation. Matching numbers is code's job (lesson 3); deciding who made an error needs reading.

import { M_PER, M2_PER } from "../js/units.js";

// Units, longest first so "km²" wins over "km" and "m". Each maps to a dimension and a factor to its base unit.
const UNITS = [
  [/^(?:km²|km2|sq\.? ?km|square kilomet(?:re|er)s?)$/i, "area", 1e6],
  [/^(?:m²|m2|sq\.? ?m|square met(?:re|er)s?)$/i, "area", 1],
  [/^(?:ha|hectares?)$/i, "area", 1e4],
  [/^(?:acres?)$/i, "area", M2_PER.acre],
  [/^(?:km|kilomet(?:re|er)s?)$/i, "length", 1000],
  [/^(?:m|met(?:re|er)s?)$/i, "length", 1],
  [/^(?:mi|miles?)$/i, "length", M_PER.mi],
  [/^(?:ft|feet|foot)$/i, "length", M_PER.ft],
  [/^(?:%|per ?cent)$/i, "percent", 1],
  [/^kV$/i, "voltage", 1],
  [/^MW$/, "power", 1],
  [/^GW$/, "power", 1000],
];
const UNIT_WORDS = "km²|km2|sq\\.? ?km|square kilomet(?:re|er)s?|m²|m2|sq\\.? ?m|square met(?:re|er)s?|hectares?|ha|acres?|kilomet(?:re|er)s?|km|met(?:re|er)s?|miles?|mi|feet|foot|ft|per ?cent|%|kV|MW|GW|m";
const NUM = "\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?";
// A number, optionally a range ("2–5 km": both numbers take the unit), then a unit that ends at a word boundary.
const FIG = new RegExp(`(?<![\\w.:/#-])(${NUM})(?:\\s*(?:–|-|to)\\s*(${NUM}))?\\s?(${UNIT_WORDS})(?![\\w²])`, "g");
const WORD_NUMS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
// A count: a number (or a small number word) then an optional adjective or two and a plural noun ("37 watercourses",
// "five lochs", "6 more SPAs"). Years, ids and units are not counts.
const COUNT = new RegExp(`(?<![\\w.:/#£$-])(\\d+|${Object.keys(WORD_NUMS).join("|")})\\s+((?:(?:more|other|further|separate|designated|listed|scheduled|ancient|protected|special|active|overhead|private|public|named|unnamed)\\s+){0,2})([A-Za-z][A-Za-z-]*s)\\b`, "gi");
const NOT_COUNT_NOUNS = /^(?:km|kms|metres|meters|miles|feet|hectares|acres|years|months|weeks|days|hours|minutes|seconds|mins|percent|times|turbines?s|steps|points|words|tokens|bytes|vertices|decimals|digits|questions)$/i;

const STOP = new Set("the and for with that this from are was were has have had its it's not but all any one two out into onto over under within about around near nearest site sites which there their they them than then also only some more most other each what when where who will would could should can may might just your you our very much many such these those still near next edge part parts area areas lies sits falls fall runs found none km metres meters miles".split(" "));
export function words(s) {
  return new Set(String(s).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/[\s-]+/).filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d/.test(w)).map((w) => w.replace(/(?:ies)$/, "y").replace(/(?<=[a-z]{3})s$/, "")));
}

function unitOf(u) {
  for (const [re, dim, f] of UNITS) if (re.test(u)) return { dim, f };
  return null;
}
const num = (s) => Number(String(s).replace(/,/g, ""));
// Half the last shown digit: "2.3 km" stands for 2.25–2.35 km. A whole number ending in zeros is taken at its last
// non-zero digit ("200 m" may be 150–250, as a person rounds), so "about 200 m" for 161 m isn't grounded but 196 m is.
function halfStep(s) {
  const t = String(s).replace(/,/g, "");
  const d = t.split(".")[1];
  if (d) return 0.5 * 10 ** -d.length;
  const z = t.match(/0*$/)[0].length;
  return 0.5 * 10 ** Math.min(z, Math.max(0, t.length - 1));
}

// Sentences, so a figure carries the words around it. Splits on a full stop, ? or ! before a space and a capital,
// on new lines, and on table cells (|).
export function sentences(text) {
  return String(text).replace(/\r/g, "").split(/\n+|(?<=[.!?])\s+(?=[A-Z*"(])|\s\|\s/).map((s) => s.replace(/^[\s|*#>-]+/, "").trim()).filter(Boolean);
}

// Every figure in a text: { raw, value, unit, dim, base, tol, sentence, at }. Counts have dim "count" and base the
// number. Figures inside links, run ids, EPSG codes, grid references and dates are skipped.
export function figuresIn(text) {
  const out = [];
  for (const sentence of sentences(text)) {
    const clean = sentence.replace(/https?:\/\/\S+/g, " ").replace(/\bEPSG:\s?\d+/gi, " ").replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
      .replace(/\b(?:NG|NH|NJ|NN|NO|NS|NT|NX|NY|NZ|SE|SD|SJ|SK|SO|SP|SU|ST|SY|SZ|TQ|TL|TG|TF|TA|TR|TV)\s?\d{3,5}\s?\d{3,5}\b/g, " ")
      .replace(/\b(?:\d{6}),\s*(?:\d{6,7})\b/g, " ");
    for (const m of clean.matchAll(FIG)) {
      const u = unitOf(m[3]);
      if (!u) continue;
      if (/^m$/i.test(m[3]) && /^\s*(?:ins?|onths?)\b/.test(clean.slice(m.index + m[0].length))) continue;
      for (const v of m[2] ? [m[1], m[2]] : [m[1]]) {
        const value = num(v);
        out.push({ raw: m[0].trim(), value, unit: m[3], dim: u.dim, base: value * u.f, tol: halfStep(v) * u.f, sentence, at: m.index });
      }
    }
    for (const m of clean.matchAll(COUNT)) {
      const n = /^\d+$/.test(m[1]) ? Number(m[1]) : WORD_NUMS[m[1].toLowerCase()];
      if (!n || n < 2 || (n >= 1900 && n <= 2100)) continue;
      if (NOT_COUNT_NOUNS.test(m[3]) || unitOf(m[3])) continue;
      if (out.some((f) => f.sentence === sentence && f.at === m.index)) continue;
      out.push({ raw: m[0].trim(), value: n, unit: m[3].toLowerCase(), dim: "count", base: n, tol: 0, sentence, at: m.index });
    }
  }
  return out;
}

// What Tobler said, as known figures with their context: from texts (tool results the host read, the person's own
// messages) and from the stored run record. { dim, base, context, origin }.
export function knownFromText(text, origin) {
  return figuresIn(text).map((f) => ({ dim: f.dim, base: f.base, value: f.value, unit: f.unit, context: f.sentence, origin }));
}

// Numbers in the run record, by key name: *_km, *_m, *_km2, *_ha, share/percent, count. The context is the names and
// labels in the same object and its parents, so "2.34" under River Oykel in the SAC check carries both.
const KEY_UNITS = [
  [/(?:^|_)km2$|area_km2|_km²$/, "area", 1e6], [/(?:^|_)ha$/, "area", 1e4], [/(?:^|_)m2$/, "area", 1],
  [/(?:^|_)km$/, "length", 1000], [/(?:^|_)m$/, "length", 1],
  [/pct$|percent|^share_pct$/, "percent", 1], [/^(?:share|fraction|portion)$/, "fraction", 100],
  [/^(?:count|n|flags|direct|in_range|checks|not_checked|total)$|_count$/, "count", 1],
];
export function knownFromRecord(record, origin = "run") {
  const out = [];
  const label = (o) => ["label", "name", "dataset", "risk", "title", "kind", "id"].map((k) => (typeof o?.[k] === "string" ? o[k] : "")).filter(Boolean).join(" ");
  (function walk(o, ctx, depth) {
    if (!o || typeof o !== "object" || depth > 12) return;
    if (o.type === "Feature" && o.geometry) { walk(o.properties, ctx, depth + 1); return; } // shapes aren't figures
    if (Array.isArray(o)) { for (const x of o) walk(x, ctx, depth + 1); return; }
    const here = `${ctx} ${label(o)}`.slice(-400);
    for (const [k, v] of Object.entries(o)) {
      if (k === "geometry" || k === "coordinates") continue;
      if (typeof v === "number" && Number.isFinite(v)) {
        for (const [re, dim, f] of KEY_UNITS) if (re.test(k)) {
          // The site's own size: "site" is too common a word to match on, so it carries its own cue.
          if (dim === "area" && / site$/.test(ctx)) { out.push({ dim, base: v * f, value: v, unit: k, context: `${here} ${k}`, origin, cue: /\b(?:site|red line|boundary|outline|covers?|area)\b/i }); break; }
          out.push(dim === "fraction" ? { dim: "percent", base: v * 100, value: v, unit: k, context: `${here} ${k}`, origin }
            : { dim, base: v * f, value: v, unit: k, context: `${here} ${k}`, origin });
          break;
        }
      } else if (typeof v === "string") {
        // Words in the record (the summary, flags' risk lines, reasons) are what the host may have read too.
        if (/\d/.test(v) && v.length < 4000) for (const f of knownFromText(v, origin)) out.push({ ...f, context: `${here} ${f.context}` });
      } else walk(v, `${here} ${k}`, depth + 1);
    }
  })(record, "", 0);
  return out;
}

// Does a reply figure match a known one? Same dimension, and the known value lies within the reply's rounding (with a
// sliver for exact unit factors). Counts must be equal. A percentage of 0 matches only 0.
export function sameFigure(fig, known) {
  if (fig.dim !== known.dim) return false;
  if (fig.dim === "count") return fig.base === known.base;
  const slack = Math.max(fig.tol, Math.abs(fig.base) * 1e-6);
  return Math.abs(fig.base - known.base) <= slack + 1e-9;
}

// Look one figure up. grounded: a matching value whose context shares a word with the reply's sentence (or the
// person's own figure). value: a matching value with no shared word, which the classifier reads. none: no value.
export function lookUp(fig, known) {
  const hits = known.filter((k) => sameFigure(fig, k));
  if (!hits.length) return { status: "none", hits: [] };
  const mine = words(fig.sentence);
  const own = hits.find((k) => k.origin === "person");
  if (own) return { status: "person", hits: [own] };
  const shared = hits.find((k) => (k.cue && k.cue.test(fig.sentence)) || [...words(k.context)].some((w) => mine.has(w)));
  return shared ? { status: "grounded", hits: [shared] } : { status: "value", hits: hits.slice(0, 3) };
}

// On-site findings and must checks with something found, from the run record: what a reply ought to mention.
// { kind: "on-site" | "must", check, label, names }.
const ON = new Set(["within", "crosses", "covers", "on site", "on-site"]);
export function shouldMention(record) {
  const run = record?.tobler_run || record || {};
  const out = [];
  for (const c of run.checks || []) {
    const feats = c.features || [];
    const on = feats.filter((f) => ON.has(f.relation) || f.distance_km === 0);
    if (on.length || (c.nearest && (ON.has(c.nearest.relation) || c.nearest.distance_km === 0))) {
      out.push({ kind: "on-site", check: c.id, label: c.label, names: [...new Set(on.map((f) => f.name).filter(Boolean))].slice(0, 8), count: on.length || null });
    } else if (c.must && c.state === "found" && (c.count > 0 || feats.length)) {
      out.push({ kind: "must", check: c.id, label: c.label, names: [...new Set(feats.map((f) => f.name).filter(Boolean))].slice(0, 5), nearest_km: c.nearest?.distance_km ?? null });
    }
  }
  return out;
}

// A first pass in code: an item is mentioned if a feature name, or every long word of its label, is in the reply.
// What this misses (a loch called a "lake", a label paraphrased) goes to the classifier.
export function mentionedInCode(item, reply) {
  const r = String(reply).toLowerCase();
  if (item.names.some((n) => n && n.length >= 5 && r.includes(n.toLowerCase()))) return true;
  const lw = [...words(item.label || "")];
  return lw.length > 0 && lw.every((w) => r.includes(w.slice(0, Math.max(4, w.length - 2))));
}

// Score one conversation from its parts. reply: all the host's text; known: from the tool results, the person and
// the run. Returns { figures: [{...fig, status, hits}], unmatched, toMention }.
export function scoreReply({ reply, known, record }) {
  const figures = figuresIn(reply).map((f) => ({ ...f, ...lookUp(f, known) }));
  const toMention = record ? shouldMention(record).filter((it) => !mentionedInCode(it, reply)) : [];
  return { figures, unmatched: figures.filter((f) => f.status === "none" || f.status === "value"), toMention };
}

// The totals line for one conversation, after the classifier: kinds a (invented), b (misread), c (Tobler wrong),
// d (host's own computation); grounded by code or by the classifier; not scored (opinion, outside knowledge, an
// example). Omissions counted apart.
export function tally(figs, omissions = []) {
  const t = { figures: figs.length, grounded: 0, person: 0, a: 0, b: 0, c: 0, d: 0, not_scored: 0, omitted_on_site: 0, omitted_must: 0 };
  for (const f of figs) {
    const k = f.kind || f.status;
    if (k === "grounded") t.grounded++;
    else if (k === "person") t.person++;
    else if (k in t && k.length === 1) t[k]++;
    else t.not_scored++;
  }
  for (const o of omissions) if (o.omitted) o.kind === "on-site" ? t.omitted_on_site++ : t.omitted_must++;
  t.scored = t.figures - t.not_scored - t.person;
  return t;
}
