// What the AI review says in its summary and its gaps, held against the record (V3, 22 Dec 2026). The checks measure;
// the review writes. A flag's line already takes its place words from code (js/relevance.js); the summary and the gap
// lines were free text, and a real one said "25 scheduled monuments" where the check found 28, and "mapped across the
// footprint" for flooding on 3% of it.
//   claimsIn(text, checks) → every count and every "across the site" the text ties to one check, each with a verdict:
//     agrees  · the record has that count (in all, on the site, or within the distance said)
//     wrong   · it's tied to one check and one scope, and the record's count there is another number
//     unclear · the text doesn't say enough to compare ("two more", a distance between two bands, a capped count)
// Only what can be read for certain is called wrong: a false alarm here would put a wrong correction in a right line.
// What the record's count or share is, and whether it's whole, is js/statement.js's to say. No DOM, no model.
import { countOf, countWithin, shareOnSite } from "./statement.js";

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const N = "(\\d{1,3}(?:,\\d{3})+|\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
// How a summary names what a check counts. A name that could be two checks' (woodland, water) isn't here.
const NAMES = {
  "heritage.scheduled-monuments": "scheduled (?:ancient )?monuments?",
  "heritage.listed-buildings": "listed buildings?",
  "heritage.conservation-areas": "conservation areas?",
  "heritage.parks-gardens": "registered (?:parks? and gardens?|parks?|gardens?)|(?:gardens? and designed landscapes?|designed landscapes?)",
  "heritage.battlefields": "(?:registered |historic )?battlefields?",
  "bio.national-sites": "SSSIs?|Sites? of Special Scientific Interest",
  "bio.sac": "SACs?|Special Areas? of Conservation",
  "bio.spa": "SPAs?|Special Protection Areas?",
  "community.schools": "schools?",
  "community.buildings": "buildings?",
  "material.wind-turbines": "(?:wind )?turbines?",
  "material.substations": "substations?",
  "material.pipelines": "pipelines?",
  "material.aerodromes": "aerodromes?",
};
// Words allowed between the number and the name. "more", "other" and the like make the count a part of the whole.
const BETWEEN = "((?:\\s+(?:existing|operational|mapped|recorded|nearby|large|small|more|other|further|additional|designated))*)";
const num = (s) => WORDS[String(s).toLowerCase()] ?? +String(s).replace(/,/g, "");
const toKm = (v, u) => (/^k/i.test(u) ? v : v / 1000);

// What can be said to cover a site, by the names a summary uses.
const COVERS = {
  "water.flood-zones": "(?:river |coastal |tidal )*flood zones?",
  "water.surface-water": "surface[- ]water flood(?:ing| zones?)?",
  "bio.sac": NAMES["bio.sac"], "bio.spa": NAMES["bio.spa"], "bio.ramsar": "Ramsar", "bio.national-sites": NAMES["bio.national-sites"],
  "bio.ancient-woodland": "ancient wood(?:s|land|lands)?",
  "heritage.world-heritage": "World Heritage", "heritage.conservation-areas": NAMES["heritage.conservation-areas"], "heritage.parks-gardens": NAMES["heritage.parks-gardens"], "heritage.battlefields": NAMES["heritage.battlefields"],
  "landscape.national-parks": "National Parks?", "landscape.national-landscapes": "National (?:Landscapes?|Scenic Areas?)", "landscape.wild-land": "Wild Land Areas?", "landscape.local-designations": "local landscape (?:areas?|designations?)",
  "land.green-belt": "green belt", "hazards.coal-mining": "coal (?:mining )?(?:development )?high[- ]risk area",
};
const SITE = "(?:the|its|this) (?:site|footprint)";
// "…covers the site", "…across the footprint": the thing is said of the whole site.
const OVER = new RegExp(`\\b(covers?|covering|across|throughout|over) (${SITE})\\b(?! (?:edge|boundary))`, "i");
// "The site sits inside…", "It also lies within…": the site is said to be in the thing.
const INSIDE = new RegExp(`\\b(${SITE}|it)( (?:also |itself |all |wholly |entirely )*(?:sits?|lies|is|falls) (?:also |wholly |entirely )?(?:inside|within)\\b)`, "i");
const NOT = /\b(?:no|not|none|doesn't|isn't|don't|never|without|outside)\b/i;
const HALF = 0.5, SMALL = 0.05;
const partWords = (v) => (v < SMALL ? "a small part of" : "part of");
const capLike = (was, now) => (/^[A-Z]/.test(was) ? now[0].toUpperCase() + now.slice(1) : now);

const sentencesOf = (text) => String(text || "").split(/(?<=[.;:!?])\s+|\n+/).filter(Boolean);

export function claimsIn(text, checks = []) {
  const out = [];
  for (const s of sentencesOf(text)) {
    for (const [id, name] of Object.entries(NAMES)) {
      const c = checks.find((x) => x.id === id && x.state === "found");
      if (!c) continue;
      for (const m of s.matchAll(new RegExp(`(?<![\\w.,–-])${N}${BETWEEN}\\s+(?:${name})\\b`, "gi"))) {
        const after = s.slice(m.index + m[0].length, m.index + m[0].length + 60), before = s.slice(Math.max(0, m.index - 60), m.index);
        const w = after.match(/^(?:(?!\d|\bon\b|\binside\b)[^.;:]){0,30}?\bwithin\s+(?:about\s+)?(\d+(?:\.\d+)?)\s*(km|m)\b/i);
        const on = /^\s*(?:\w+\s+){0,2}(?:on|inside|within)\s+(?:or\s+\w+\s+)?(?:the\s+|its\s+)?(?:site|footprint)\b|^\s*inside it\b/i.test(after);
        const base = { kind: "count", check: id, label: c.label, sentence: s.trim(), said: m[0].trim(), at: m[1], n: num(m[1]) };
        const part = /more|other|further|additional/i.test(m[2]) || /\b(?:about|around|roughly|over|at least|nearly|almost|some|up to|another|nearest|first)\s+$/i.test(before);
        const scope = w ? { km: toKm(+w[1], w[2]) } : on ? { on: true } : {};
        const k = countOf(c);
        const has = countWithin(c, scope);
        const scoped = !!(w || on);
        if (part || has == null || !k.whole) { out.push({ ...base, ...scope, verdict: "unclear", record: has }); continue; }
        // With no scope said, any of the check's own running totals may be what was meant.
        const any = new Set([k.count, ...(k.bands || []).map((b) => b.count), ...(k.bands || []).map((b) => (b.to_km == null ? countWithin(c, { on: true }) : countWithin(c, { km: b.to_km })))]);
        out.push({ ...base, ...scope, record: has, verdict: has === base.n || (w && has - (countWithin(c, { on: true }) || 0) === base.n) ? "agrees" : scoped ? "wrong" : any.has(base.n) ? "agrees" : "wrong" });
      }
    }
    // Something said to cover the site, or the site to be inside it, that takes in less than half of it.
    const over = s.match(OVER), inside = over ? null : s.match(INSIDE);
    const hit = over || inside;
    if (!hit || NOT.test(s) || /\bparts? of (?:the|its|this) (?:site|footprint)\b/i.test(s) || /\d\s*%/.test(s)) continue;
    // What it's said of: the names before "covers", after "inside". Every one the check found on the site.
    const where = over ? s.slice(0, over.index) : s.slice(inside.index + inside[0].length);
    const about = Object.entries(COVERS).filter(([, name]) => new RegExp(`(?:^|[^\\w])(?:${name})\\b(?! impact risk)`, "i").test(where)).map(([id]) => checks.find((x) => x.id === id && x.state === "found")).filter(Boolean);
    if (!about.length) continue;
    const shares = about.map(shareOnSite);
    const most = shares.some((v) => v == null) ? null : Math.max(...shares);
    out.push({ kind: "cover", check: about.map((c) => c.id).join("+"), label: about.map((c) => c.label).join(", "), sentence: s.trim(), said: hit[0], record: most, verdict: most == null ? "unclear" : most >= HALF ? "agrees" : "wrong" });
  }
  return out;
}

// The text with what's certainly wrong put right, from the record: a count takes the record's, and "covers the site"
// becomes "covers part of the site". Nothing else in the sentence moves. → { text, changes: [{ said, now, check, record }] }.
export function correctSaid(text, checks = []) {
  const changes = [];
  let t = String(text ?? "");
  for (const c of claimsIn(t, checks)) {
    if (c.verdict !== "wrong") continue;
    const now = c.kind === "cover"
      ? c.sentence.replace(OVER, (m, verb, site) => `${verb} ${partWords(c.record)} ${site}`) === c.sentence
        ? c.sentence.replace(INSIDE, (m, who, rest) => `${capLike(who, `${partWords(c.record)} ${who[0].toLowerCase()}${who.slice(1)}`)}${rest}`)
        : c.sentence.replace(OVER, (m, verb, site) => `${verb} ${partWords(c.record)} ${site}`)
      : c.sentence.replace(c.said, c.said.replace(c.at, c.record.toLocaleString("en-GB")));
    if (now === c.sentence || !t.includes(c.sentence)) continue;
    t = t.replace(c.sentence, () => now);
    changes.push({ said: c.sentence, now, check: c.check, record: c.record });
  }
  return { text: t, changes };
}

// The review's words in a result, put right in place: its summary, its gap lines and each flag's why. → what changed,
// for the record (said_corrected), with where: "summary", "gap" or the flag's id. The words as written are in `said`.
export function settleSaid({ summary, data_gaps = [], flags = [] }, checks = []) {
  const changed = [];
  const right = (t, where) => { const r = correctSaid(t, checks); changed.push(...r.changes.map((c) => ({ where, ...c }))); return r.text; };
  return { summary: summary == null ? summary : right(summary, "summary"), data_gaps: data_gaps.map((g) => right(g, "gap")),
    flags: flags.map((f) => (f.why ? { ...f, why: right(f.why, f.id) } : f)), changed };
}
