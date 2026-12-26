// What the AI review says in its summary and its gaps, held against the record (V3, 22 Dec 2026). The checks measure;
// the review writes. A flag's line already takes its place words from code (js/relevance.js); the summary and the gap
// lines were free text, and a real one said "25 scheduled monuments" where the check found 28, and "mapped across the
// footprint" for flooding on 3% of it.
//   claimsIn(text, checks) → every count and every "across the site" the text ties to one check, each with a verdict:
//     agrees  · the record has that count (in all, on the site, or within the distance said)
//     wrong   · it's tied to one check and one scope, and the record's count there is another number
//     unclear · the text doesn't say enough to compare ("two more", a distance between two bands, a capped count)
// Only what can be read for certain is called wrong: a false alarm here would put a wrong correction in a right line.
// So a count is held to the record only where the sentence says where it counted, and a cover only where the thing named
// is the sentence's subject, or what the site is said to be in, and nothing else is ("three monuments are intervisible" counts some
// of them; "deep peat is mapped across the site" isn't about the SSSI before it; the cold read before v4, 22 Dec).
// What the record's count or share is, and whether it's whole, is js/statement.js's to say. No DOM, no model.
import { countOf, countWithin, shareOnSite } from "./statement.js";
import { kmMetric, shareWords } from "./units.js";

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
  "bio.ancient-woodland": "ancient woodlands|ancient woods|(?:areas?|blocks?|parcels?|pieces?|patches) of ancient woodland|ancient woodland (?:sites?|areas?|blocks?|parcels?)",
  "water.watercourses": "watercourses?",
  "water.water-bodies": "water ?bod(?:y|ies)",
  "community.schools": "schools?",
  "community.buildings": "buildings?",
  "material.wind-turbines": "(?:wind )?turbines?",
  "material.substations": "substations?",
  "material.pipelines": "pipelines?",
  "material.aerodromes": "aerodromes?",
};
// Words allowed between the number and the name. "more", "other" and the like make the count a part of the whole.
const BETWEEN = "((?:\\s+(?:existing|operational|mapped|recorded|nearby|large|small|more|other|further|additional|designated))*)";
// A count written the way the one it replaces was: "Three" becomes "Eight", "3" becomes "8", and past twelve always digits.
const wordOf = (n) => Object.keys(WORDS).find((w) => WORDS[w] === n);
const countLike = (was, n) => { const w = /^[a-z]/i.test(was) && wordOf(n); return w ? capLike(was, w) : n.toLocaleString("en-GB"); };
const num = (s) => WORDS[String(s).toLowerCase()] ?? +String(s).replace(/,/g, "");
const toKm = (v, u) => (/^k/i.test(u) ? v : v / 1000);

// What can be said to cover a site, by the names a summary uses.
const COVERS = {
  "water.flood-zones": "(?:river |coastal |tidal )*flood zones?(?! 1\\b)(?: [23][ab]?(?: ?(?:and|or|,|/) ?[23][ab]?)*)?",
  "water.surface-water": "surface[- ]water flood(?:ing| zones?)?",
  "bio.sac": NAMES["bio.sac"], "bio.spa": NAMES["bio.spa"], "bio.ramsar": "Ramsar", "bio.national-sites": NAMES["bio.national-sites"],
  "bio.ancient-woodland": "ancient wood(?:s|land|lands)?",
  "heritage.world-heritage": "World Heritage(?: Sites?)?|WHS", "heritage.conservation-areas": NAMES["heritage.conservation-areas"], "heritage.parks-gardens": NAMES["heritage.parks-gardens"], "heritage.battlefields": NAMES["heritage.battlefields"],
  "landscape.national-parks": "National Parks?", "landscape.national-landscapes": "National (?:Landscapes?|Scenic Areas?)", "landscape.wild-land": "Wild Land Areas?", "landscape.local-designations": "local landscape (?:areas?|designations?)",
  "land.green-belt": "green belt", "hazards.coal-mining": "coal (?:mining )?(?:development )?high[- ]risk area",
};
const SITE = "(?:the|its|this) (?:(?:whole|entire) )?(?:site|footprint)";
// Where a phrase ends: the sentence, a comma, or a word that starts something else. "The site access" isn't the site.
const END = "(?=\\s*(?:$|[.,;:)!?])|\\s+(?:and|so|but|which|with|while|where)\\b)";
// "…covers the site", "…across the footprint": the thing is said of the whole site.
const OVER = new RegExp(`\\b(covers?|covering|across|throughout|over) (${SITE})\\b${END}`, "i");
// "The site sits inside…", "It also lies within…": the site is said to be in the thing. "It" could be anything, so only the site.
const INSIDE = new RegExp(`\\b(${SITE})( (?:also |itself |all |wholly |entirely )*(?:sits?|lies|is|falls) (?:also |wholly |entirely )?(?:inside|within|in)\\b)`, "i");
// "Most of the site lies in the green belt": said of more than half of it.
const MOST = new RegExp(`\\bmost of (${SITE})( (?:sits?|lies|is|falls) (?:inside|within|in)\\b)`, "i");
// "The designation covers the site", in one flag's reason: the thing is the flag's own, where it's about one check.
const ITS_OWN = /^\W*(?:the|this|both|these|a|an|its)(?: \w+){0,2} (?:designations?|zones?|areas?|layer)$/i;
// Words that make a named thing part of another ("the catchment of the River Tweed SAC", "within 2 km of", "near").
const APART = /\b(?:of|near|by|to|from|around|beside|adjacent|setting|buffer|catchment|km|m|metres|miles|distance|reach|range|sight|view|partly|partially)\b|\d/i;
// Words between a named thing and its verb, and those that may stand alone on one side of an "and" ("river and coastal…").
const VERB = /(?:\s+(?:sites?|areas?|is|are|also|both|all|mapped|recorded|shown|found|lies?|extends?|runs?|spread))*\s*$/i;
const KIND = /^(?:the |both )?(?:river|coastal|tidal|surface|high|medium|low)(?:[- ]likelihood)?$/i;
const NAMED = Object.entries(COVERS).map(([id, name]) => [id, new RegExp(`(?<![\\w-])(?:${name})(?![\\w-])(?! impact risk)`, "gi")]);
// The checks a phrase names, and the phrase with each name as "§" and its other brackets gone.
function named(phrase) {
  const ids = [];
  let t = phrase.replace(/\*/g, "");
  for (const [id, re] of NAMED) t = t.replace(re, () => { ids.push(id); return "§"; });
  return { ids, t: t.replace(/\(([^()]*)\)/g, (m, x) => (x.includes("§") ? ` ${x} ` : "")).replace(/\s+/g, " ") };
}
// "…flood zones | cover the site": every thing named as the subject, and nothing else in it. null: can't be read for certain.
function coverers(before, own = null) {
  const { ids, t } = named(before.split(/[;:](?=[^)]*$)/).at(-1));
  if (own && !ids.length && ITS_OWN.test(t.split(/, (?:so|and|but) /).at(-1).trim())) return [own];
  const subject = t.replace(VERB, "");
  if (!subject.endsWith("§")) return null;
  const parts = subject.split(/,|\band\b|\bor\b/i).map((x) => x.trim()).filter(Boolean);
  return parts.every((x) => (x.includes("§") ? !APART.test(x) : KIND.test(x))) ? ids : null;
}
// "The site lies within | the River Tweed SAC, SPA and Ramsar site, and it…": what it's in, named straight after. null as above.
function holders(after) {
  const { ids, t } = named(after.split(/,?\s+(?:with|that|so|but|while|where|close|and (?:it|the|is|are|lies|crosses))\b|;/i)[0]);
  const i = t.indexOf("§");
  return i >= 0 && !APART.test(t.slice(0, i)) && /^(?:\s+(?:sites?|areas?))?\s*(?:$|[.,;:)§]|(?:and|or|which)\b)/i.test(t.slice(i + 1)) ? ids : null;
}
// A count's own clause: it starts the clause or follows a comma ("there are 25…"), and its place comes next, then the clause ends.
const STARTS = /(?:^|[,(:]|\band|\bthere (?:are|is|were)|\bfound|\*)[\s*-]*$/i;
const PARTIAL = /\b(?:affect\w*|impacts?|harm\w*|intervisib\w*|visib\w*|views?|setting|sensitive|priority|proposed|would|could|may|might)\b/i;
const THERE = "^(?:\\s+(?:lie|lies|sit|sits|are|is|found|recorded|mapped|located|in total))*(?:\\s+and\\s+(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\d+)\\s+[\\w-]+(?:\\s[\\w-]+)?)?(?:\\s+(?:lie|lies|sit|sits|are|is))?\\s+";
const OFSITE = `(?:\\s+of (?:${SITE}|it))?${END}`;
const WITHIN = new RegExp(`${THERE}within\\s+(?:about\\s+)?(\\d+(?:\\.\\d+)?)\\s*(km|m)\\b${OFSITE}`, "i");
const ONSITE = new RegExp(`${THERE}(?:on|inside|within)\\s+(?:${SITE})\\b${END}`, "i");
const INRANGE = new RegExp(`${THERE}in range\\b${END}`, "i");
const NOT = /\b(?:if|whether|unless|no|not|none|doesn't|isn't|don't|never|without|outside)\b/i;
const HALF = 0.5, SMALL = 0.05, WHOLE = 0.995;
const partWords = (v) => (v < SMALL ? "a small part of" : v < HALF ? "part of" : "most of");
const plainSite = (x) => x.replace(/\b(?:whole|entire) /i, "");
const capLike = (was, now) => (/^[A-Z]/.test(was) ? now[0].toUpperCase() + now.slice(1) : now);

const sentencesOf = (text) => String(text || "").split(/(?<=[.;:!?])\s+|\n+/).filter(Boolean);

export function claimsIn(text, checks = [], own = null) {
  const out = [];
  for (const [nth, s] of sentencesOf(text).entries()) {
    const lead = s.length - s.trimStart().length;
    for (const [id, name] of Object.entries(NAMES)) {
      const c = checks.find((x) => x.id === id && x.state === "found");
      if (!c) continue;
      for (const m of s.matchAll(new RegExp(`(?<![\\w.,–-])${N}${BETWEEN}\\s+(?:${name})\\b`, "gi"))) {
        const after = s.slice(m.index + m[0].length), before = s.slice(0, m.index);
        const w = after.match(WITHIN), on = ONSITE.test(after), all = INRANGE.test(after);
        const base = { kind: "count", check: id, label: c.label, sentence: s.trim(), said: m[0].trim(), at: m[1], n: num(m[1]), nth, from: m.index + m[0].indexOf(m[1]) - lead };
        const part = /more|other|further|additional/i.test(m[2]) || /\b(?:about|around|roughly|over|at least|nearly|almost|some|up to|another|nearest|first)\s+$/i.test(before);
        const scope = w ? { km: toKm(+w[1], w[2]) } : on ? { on: true } : {};
        const k = countOf(c);
        const has = countWithin(c, scope);
        const scoped = !!(w || on);
        // Certain enough to call wrong: where it counted is said, it isn't some of them, and one-or-many still reads right.
        const certain = (scoped || all) && STARTS.test(before) && !PARTIAL.test(before) && (base.n === 1) === (has === 1);
        // A turbine that isn't said to be there already may be the scheme's own.
        if (id === "material.wind-turbines" && !/existing|operational/i.test(m[2])) { out.push({ ...base, ...scope, verdict: "unclear", record: has }); continue; }
        if (part || has == null || !k.whole) { out.push({ ...base, ...scope, verdict: "unclear", record: has }); continue; }
        // With no scope said, any of the check's own running totals may be what was meant.
        const any = new Set([k.count, ...(k.bands || []).map((b) => b.count), ...(k.bands || []).map((b) => (b.to_km == null ? countWithin(c, { on: true }) : countWithin(c, { km: b.to_km })))]);
        out.push({ ...base, ...scope, record: has, verdict: has === base.n || (w && has - (countWithin(c, { on: true }) || 0) === base.n) || (!scoped && any.has(base.n)) ? "agrees" : certain ? "wrong" : "unclear" });
      }
    }
    // Something said to cover the site, or the site to be inside it, that takes in less than half of it.
    const over = s.match(OVER), most = over ? null : s.match(MOST), inside = over || most ? null : s.match(INSIDE);
    const hit = over || most || inside;
    if (!hit || NOT.test(s) || /\bparts? of (?:the|its|this) (?:site|footprint)\b/i.test(s) || /\d\s*%/.test(s)) continue;
    // What it's said of: the names before "covers", after "inside". Every one the check found on the site.
    const ids = over ? coverers(s.slice(0, over.index), own) : holders(s.slice(hit.index + hit[0].length));
    const about = [...new Set(ids || [])].map((id) => checks.find((x) => x.id === id && x.state === "found")).filter(Boolean);
    if (ids && about.length < new Set(ids).size) continue; // one of them isn't in the record: it may be what covers the site
    if (!about.length) continue;
    const shares = about.map(shareOnSite);
    const share = shares.some((v) => v == null) ? null : Math.max(...shares);
    out.push({ kind: "cover", check: about.map((c) => c.id).join("+"), label: about.map((c) => c.label).join(", "), sentence: s.trim(), nth, said: hit[0], record: share,
      // "The whole site" is held to all of it; anything else said of the site, to most of it.
      verdict: share == null ? "unclear" : share >= (/\b(?:whole|entire|wholly|entirely)\b/i.test(hit[0]) ? WHOLE : HALF) ? "agrees" : "wrong" });
  }
  return out;
}

// The text with what's certainly wrong put right, from the record: a count takes the record's, and "covers the site"
// becomes "covers part of the site". Nothing else in the sentence moves. → { text, changes: [{ said, now, check, record }] }.
export function correctSaid(text, checks = [], own = null) {
  const changes = [], whole = String(text ?? ""), wrong = claimsIn(whole, checks, own).filter((c) => c.verdict === "wrong");
  let out = "", rest = whole; // rest: what comes after the last sentence put right, so a sentence said twice is matched in turn
  for (const nth of new Set(wrong.map((c) => c.nth))) {
    const here = wrong.filter((c) => c.nth === nth), was = here[0].sentence, at = rest.indexOf(was);
    if (at < 0) continue;
    // Each number is changed where it was read, last first so the places before it hold: "5" inside "25 listed buildings", or
    // the same number said twice, is never touched for another's sake (25 Dec 2026).
    let now = was;
    const done = [];
    for (const c of here.filter((x) => x.kind === "count").sort((a, b) => b.from - a.from)) {
      if (done.some((d) => d.from === c.from) || now.slice(c.from, c.from + c.at.length) !== c.at) continue;
      now = now.slice(0, c.from) + countLike(c.at, c.record) + now.slice(c.from + c.at.length);
      done.push(c);
    }
    for (const c of here.filter((x) => x.kind === "cover")) {
      const over = now.replace(OVER, (m, verb, site) => `${verb} ${partWords(c.record)} ${plainSite(site)}`);
      const part = (who) => `${partWords(c.record)} ${plainSite(`${who[0].toLowerCase()}${who.slice(1)}`)}`;
      const most = over !== now ? over : now.replace(MOST, (m, who, tail) => `${capLike(m, part(who))}${tail}`);
      const next = most !== now ? most : now.replace(INSIDE, (m, who, tail) => `${capLike(who, part(who))}${tail.replace(/ (?:wholly|entirely|all)\b/gi, "")}`);
      if (next !== now) { now = next; done.push(c); }
    }
    if (now === was) continue;
    changes.push(...here.filter((c) => done.includes(c)).map((c) => ({ said: was, now, check: c.check, record: c.record })));
    out += rest.slice(0, at) + now; rest = rest.slice(at + was.length);
  }
  return metresPut(out + rest, checks, changes);
}

// "0.19 m from the edge": a kilometre figure written as metres. Tobler never gives part of a metre, so one that is a distance in
// the record, read as kilometres, is put right; any other is left alone. Peat, floods and surveys are measured in part metres too
// ("peat deeper than 0.5 m", the cold read before v5), so one decimal, which any feature within 50 m would match, and any figure in a
// sentence about depth or height, needs the words of a distance after it.
const AWAY = /^\s*(?:away|from|off\b|outside|beyond|to the (?:north|south|east|west)|(?:north|south|east|west)\w*(?: of)?)\b/i, UPRIGHT = /\b(?:peat|depths?|deep(?:er)?|thick(?:ness)?|high(?:er)?|heights?|levels?|rise|flood(?:s|ed|ing)? (?:of|to)|lidar|resolution|contours?|survey)\b/i;
const PART_METRE = /(?<![\d.])0?(\.\d+)\s?m\b(?!\s*(?:high|tall|deep|wide|thick|long|above|below|AOD|contour|resolution|[/²]))/g;
function metresPut(text, checks, changes) {
  const all = checks.flatMap((c) => (c.features || []).map((f) => ({ id: c.id, km: f.distance_km }))).filter((x) => x.km > 0 && x.km < 1);
  const now = text.replace(PART_METRE, (m, d, at) => {
    const before = text.slice(0, at).split(/[.;:!?]\s|\n/).at(-1), after = text.slice(at + m.length), rest = after.split(/[.;:!?](?:\s|$)|\n/)[0];
    if (!AWAY.test(after) && (d.length < 3 || UPRIGHT.test(`${before} ${rest}`))) return m;
    const v = +`0${d}`, dp = d.length - 1, hit = all.find((x) => Math.abs(+x.km.toFixed(dp) - v) < 1e-9);
    if (!hit) return m;
    const said = kmMetric(v);
    changes.push({ said: m, now: said, check: hit.id, record: hit.km });
    return said;
  });
  return { text: now, changes };
}

// What the checks found on the site and the summary doesn't say is there: left out, or named only as something nearby
// (F140, 26 Dec: a park covering 44% of a site was "nearby"; monuments on another went unsaid). The line is the record's, so
// adding it where the summary did say so in words this can't read does no harm. Only what a summary names plainly.
const SAYS = { ...NAMES, ...COVERS, "bio.ancient-woodland": "ancient wood(?:s|land|lands)?", "landscape.local-designations": "local (?:landscape|designation|area)|landscape designation" };
const NAMED_AS = Object.fromEntries(["bio.sac", "bio.spa", "bio.ramsar", "bio.national-sites", "bio.ancient-woodland", "heritage.world-heritage", "heritage.scheduled-monuments", "heritage.listed-buildings", "heritage.conservation-areas",
  "heritage.parks-gardens", "heritage.battlefields", "landscape.national-parks", "landscape.national-landscapes", "landscape.wild-land", "landscape.local-designations", "land.green-belt", "water.flood-zones", "water.surface-water", "hazards.coal-mining",
].map((id) => [id, new RegExp(`(?<![\\w-])(?:${SAYS[id]})(?![\\w-])`, "i")]));
const THERE_WORDS = /\b(?:on|inside|within|in|across|over|under|cross(?:es|ing)?|covers?|covering|clips?|overlaps?|includes?|contains?|holds?|parts? of|at) (?:or (?:near|beside|crossing|next to) )?(?:a (?:small )?part of |parts of |most of |much of )?(?:the|its|this) (?:whole |entire )?(?:site|footprint)\b|\bon[- ]site\b|\bthe (?:site|footprint) (?:\w+ )?(?:is|lies|sits|falls|crosses|includes|contains|overlaps|holds|touches)\b|\b(?:is|are|lies?|recorded|mapped) on it\b|%/i;
export function leftOut(summary, checks = []) {
  // A bullet or a paragraph is read whole: its first words often say "on the site" for all that follows. A heading that says
  // it ("**On the site**") says it for the bullets under it.
  let under = "";
  const lines = String(summary || "").split(/\n+/).filter((l) => l.trim()).map((l) => {
    const bullet = /^\s*(?:[-*•]\s|\d+[.)]\s)/.test(l), heading = !bullet && /^\s*(?:#+\s|\*\*[^*]+\*\*[^.]{0,40}$)/.test(l);
    if (!bullet) under = heading ? l : "";
    return bullet ? `${under} ${l}` : l;
  });
  return checks.filter((c) => c.state === "found" && NAMED_AS[c.id]).map((c) => {
    const share = shareOnSite(c), n = c.classes ? null : countWithin(c, { on: true });
    if (!(n > 0) && !(share > 0)) return null;
    if (lines.some((l) => NAMED_AS[c.id].test(l) && THERE_WORDS.test(l))) return null;
    const bits = [n > 0 ? `${!countOf(c).whole ? "at least " : ""}${n}` : "", share > 0 ? `${shareWords(share)} of the site` : ""].filter(Boolean);
    return { check: c.id, words: `${c.label}${bits.length ? ` (${bits.join(", ")})` : ""}` };
  }).filter(Boolean);
}

// The review's words in a result, put right in place: its summary, its gap lines and each flag's why. → what changed,
// for the record (said_corrected), with where: "summary", "gap" or the flag's id. The words as written are in `said`.
// screen: a constraints screen, whose summary is held to saying what's on the site.
export function settleSaid({ summary, data_gaps = [], flags = [] }, checks = [], { screen = false } = {}) {
  const changed = [];
  const right = (t, where, own = null) => { const r = correctSaid(t, checks, own); changed.push(...r.changes.map((c) => ({ where, ...c }))); return r.text; };
  const ownOf = (f) => { const ids = [...new Set([f.relevance?.check, ...(f.evidence || []).map((e) => e.check)].filter(Boolean))]; return ids.length === 1 ? ids[0] : null; };
  let said = summary == null ? summary : right(summary, "summary");
  const out = screen && said ? leftOut(said, checks) : [];
  if (out.length) {
    const line = `**Also on the site, from the checks:** ${out.map((x) => x.words).join("; ")}.`;
    said = `${said.trimEnd()}\n\n${line}`;
    changed.push({ where: "summary", said: null, now: line, check: out.map((x) => x.check).join("+"), record: null });
  }
  return { summary: said, data_gaps: data_gaps.map((g) => right(g, "gap")),
    flags: flags.map((f) => (f.why ? { ...f, why: right(f.why, f.id, ownOf(f)) } : f)), changed };
}
