// The video briefing, built in code from one screening record (skills/video-briefing/SKILL.md; plan of 2 Dec).
// No model call: which scenes exist, which flags sit in which scene, what each card shows and every sentence of the
// narration come from the record and the skill's sentence patterns. Each sentence that states a fact is built round
// one value. The card shows the record's figure; the voice says it to two significant figures, with "about" when
// that changes it (js/units.js speechFigure; Rob, 2 Dec, evening), and never across a distance band. The same record always
// gives the same briefing and nothing can be said that the record doesn't hold (lesson 3). The lab demo had a model
// write the script and code check it afterwards; a check after the fact proves the numbers, not the sentence.
// No DOM, so the tests and the page share it. js/briefingcheck.js reads the result back, independently.
import { shortLabel, inSentence, isRelevanceRun, isDirect, placeParts, spokenPlace, placeWords } from "./relevance.js";
import { placePhraseIn } from "./placewords.js";
import { topicOf, topicInfo } from "./findings.js";
import * as U from "./units.js";
import { statementOf, whyOf } from "./statement.js";
import { ladderFor } from "./reach.js";

export const MAX_WORDS = 400;
export const MAX_SECONDS = 180; // "two to three minutes"
export const WORDS_PER_SECOND = 2.45; // about 150 words a minute, as the lab's voices measured
const MIXED_SCENE = 3, CARDS_PER_SCENE = 4, GAPS_SAID = 3, GAP_CARDS = 4;
export const FAILED_HINT = 3; // checks whose source didn't answer, before the briefing suggests running again

// The one service behind every failed check, when there is one: a publisher or dataset they share, or OpenStreetMap
// when each reason names it (its checks carry no dataset). Otherwise "" and the line says "a data service".
function failedSource(failed) {
  const names = new Set(failed.map((c) => c.source?.publisher || c.source?.dataset || (/OpenStreetMap/.test(c.why || "") ? "OpenStreetMap" : "")));
  return names.size === 1 ? [...names][0] : "";
}

// How long each scene and sentence lasts. With the voice, each sentence lasts as long as its clip (`secondsOf(text)`,
// seconds or null); without it, or before a clip is made, from the words at about 150 a minute. A short pause after
// each sentence and a breath before and after each scene; with the voice, the first scene waits for the opening sting
// and the last holds for the closing one (the lab's 2.2 s and 4.5 s).
const LEAD = 0.6, TAIL = 0.9, OPEN_LEAD = 1.2, CLOSE_TAIL = 3.5, PAUSE = 0.25, STING_LEAD = 2.2, STING_TAIL = 4.5;
export const estimateSeconds = (text) => words(text) / WORDS_PER_SECOND;
export function timeline(briefing, { secondsOf = null, voiced = false } = {}) {
  let at = 0;
  const last = briefing.scenes.length - 1;
  return briefing.scenes.map((s, i) => {
    const lead = i === 0 ? (voiced ? STING_LEAD : OPEN_LEAD) : LEAD, tail = i === last ? (voiced ? STING_TAIL : CLOSE_TAIL) : TAIL;
    let v = 0;
    const sentLen = s.sentences.map((x) => secondsOf?.(x.text) ?? estimateSeconds(x.text));
    const sentStart = sentLen.map((len) => { const st = v; v += len + PAUSE; return st; });
    const sc = { ...s, i, start: at, lead, tail, voice: v, dur: lead + v + tail, sentStart, sentLen };
    at += sc.dur;
    return sc;
  });
}
const lengthOf = (scenes, opts) => { const t = timeline({ scenes }, opts); return t.length ? t.at(-1).start + t.at(-1).dur : 0; };

// The sentence patterns: the JSON block under "## Lines" in the skill (data, as the developable area keeps its rules).
export function briefingLines(skill) {
  const m = String(skill?.body ?? skill ?? "").match(/## Lines[\s\S]*?```json\s*\n([\s\S]*?)\n```/);
  if (!m) throw new Error("the video briefing skill has no Lines block");
  return JSON.parse(m[1]);
}
export const skillVersion = (skill) => String(skill?.body ?? skill ?? "").match(/^version:\s*(\S+)/m)?.[1] || null;

// A briefing is for a constraints screen ordered by relevance. Not an area budget, a study or a run from before 27 Nov.
export const canBrief = (record) => { const r = record?.tobler_run; return !!r && isRelevanceRun(r) && !r.budget && r.kind !== "budget" && Array.isArray(r.flags) && !!r.site; };

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
// Wordings (Rob, 2 Dec, evening: "a bit of warmth"). A line in the skill may be a list of wordings with the same
// slots. Which one is said comes from the run's id and how many times that line has been used so far, so the same
// record always gives the same script, two runs rarely sound alike, and a line said twice in a row changes wording.
// The facts are the slots, filled by code; a wording holds none (test: "the skill's lines hold no fact").
const SEQUENCES = new Set(["close"]);
const hash = (t) => { let h = 2166136261; for (const ch of String(t)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
function wordings(L, seed) {
  const used = new Map();
  return (key) => {
    const v = L[key];
    if (!Array.isArray(v) || SEQUENCES.has(key)) return v;
    const k = used.get(key) || 0; used.set(key, k + 1);
    return v[(hash(`${seed}|${key}`) + k) % v.length];
  };
}
const fill = (pattern, slots) => cap(String(pattern).replace(/\{(\w+)\}/g, (_, k) => { if (slots[k] == null) throw new Error(`briefing: no value for {${k}}`); return slots[k]; }));
const words = (t) => String(t).split(/\s+/).filter(Boolean).length;
const listOf = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const hasDigit = (t) => /\d/.test(String(t));
const THE = /^(United Kingdom|United States|United States of America|Netherlands|Philippines|Bahamas|Gambia|United Arab Emirates|Czech Republic|Dominican Republic|Central African Republic|Democratic Republic of the Congo|Republic of the Congo|Maldives|Seychelles|Solomon Islands|Marshall Islands|Comoros)$/;
const article = (noun) => (/^[aeiou]/i.test(noun) ? "an" : "a");

// A record's name for a thing, as a person would say it. Scheduled monuments read "Laverhay Cottage, enclosure 480m
// NNE of"; wild land areas "02. Talla- Hart fell".
export const plainName = (n) => String(n || "").trim().replace(/^\d+\.\s*/, "").replace(/\s*-\s+/g, "–").replace(/\s+–\s*/g, "–")
  .replace(/^(.+?), (.+?) \d+\s?m [NSEW]+ of.*$/, (_, place, what) => `${cap(what)} near ${place}`);
// Is it a real name? Not a dataset's title ("Ancient Woodland Inventory, Scotland (NatureScot)"), not the kind of
// thing it is ("Water body", "Gas pipeline", "Substation": one capital, then lower case), not a repeat of the flag's
// own words.
function realName(name, flag) {
  const n = plainName(name);
  if (!n || /[():]/.test(n) || /^unnamed/i.test(n) || /\b(Inventory|dataset|layer)\b/i.test(n)) return "";
  if (/^[A-Z]?[a-z'’]+( [a-z'’]+)*$/.test(n)) return "";
  const low = n.toLowerCase();
  for (const own of [flag?.what, flag?.relevance?.label]) { const o = shortLabel(own || "").toLowerCase(); if (o && (o.startsWith(low) || low.startsWith(o))) return ""; }
  return n;
}
// A name worth saying aloud: a real one, short, with no figure left in it (a road number, a voltage) and no word
// that places a thing ("Enclosure near Laverhay Cottage" is near the cottage, not the site; the card shows it).
export function saidName(name, flag) {
  const n = realName(name, flag);
  return n && !hasDigit(n) && !placePhraseIn(n) && words(n) <= 7 ? n : "";
}
// Rating words a briefing never says as its own (the model's severity rating is gone; invariant of the plan, step 2).
export const RATING = /\b(?:high|medium|moderate|low|major|minor|severe|significant)[- ]risk\b|\bseverity\b|\brisk (?:rating|level|score)\b/i;
// Names that come from the catalogue and the data, not the model: check labels (and the part after "Topic: "), dataset
// titles (and the part before ", Region"), and each flag's label and nearest feature's name. A designation's published
// name can hold rating words ("Coal Development High Risk Area", the Mining Remediation Authority's own), and saying
// it isn't a rating (4 Dec: such a briefing failed its own check).
export function publishedNames(r = {}) {
  const out = new Set();
  const add = (t) => { const s = shortLabel(String(t || "")).trim(); if (s.length < 4) return; out.add(s); const a = s.split(/:\s+/).slice(1).join(": "); if (a.length >= 4) out.add(a); const b = s.split(/,\s+/)[0]; if (b.length >= 4) out.add(b); };
  for (const c of r.checks || []) { add(c.label); add(c.source?.dataset); for (const x of c.sources || []) add(x.dataset); }
  for (const f of r.flags || []) { add(f.relevance?.label); add(f.relevance?.nearest_name); }
  return [...out].sort((a, b) => b.length - a.length);
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whether text gives a rating of its own once published names are taken out.
export function saysRating(text, names = []) {
  let t = String(text || "");
  for (const n of names) t = t.replace(new RegExp(escapeRe(n), "gi"), " ");
  return RATING.test(t);
}
// What the flag is, for a sentence: the analyst's "what" without its brackets; the check's own label when the
// analyst's words carry a figure, place a thing, run long or give a rating of their own.
function whatOf(flag, names = []) {
  const own = shortLabel(flag.what || String(flag.risk || "").split(": ")[0] || "");
  const ok = (t) => t && !hasDigit(t) && !placePhraseIn(t) && words(t) <= 10 && !saysRating(t, names);
  if (ok(own)) return own;
  const label = shortLabel(flag.relevance?.label || "");
  if (ok(label)) return label;
  return topicInfo(flag.theme).label;
}
// The concern, for a sentence: said whole or not at all. Its first clause when the analyst gave several (the line
// then says "One concern"); nothing when that clause carries a figure, places a thing or runs long. Never cut short:
// half a list reads as the whole of it.
function concernOf(flag) {
  const clauses = String(flag.concern || "").split(";").map((x) => x.replace(/[.\s]+$/, "").trim()).filter(Boolean);
  const c = clauses[0] || "";
  if (words(c) < 2 || words(c) > 16 || hasDigit(c) || placePhraseIn(c)) return null;
  return { text: inSentence(c), first: clauses.length > 1 };
}
// The name a card shows: a real name, or a reference with a figure in it (a road number), never the kind of thing.
const cardName = (name, flag) => { const n = realName(name, flag) || (hasDigit(plainName(name)) && !/[():]/.test(plainName(name)) ? plainName(name) : ""); return n.length > 60 ? `${n.slice(0, 59).replace(/[\s,;]+\S*$/, "")}…` : n; };
// The card's words for where the flag is: placeWords, as the run card and the report show it.
const shownPlace = (flag, units) => cap(placeWords(flag, (km) => U.dist(km, units)).replace(/^,\s*/, ""));

// Which flags share a scene: a topic with two or more flags gets its own (split past four cards); single-flag topics
// share one, three at most. Topics and flags keep the record's order.
export function findingScenes(flags) {
  const byTopic = new Map();
  for (const f of flags) { const t = topicOf(f.theme); if (!byTopic.has(t)) byTopic.set(t, []); byTopic.get(t).push(f); }
  const out = [];
  let mixed = [];
  const flush = () => { if (mixed.length) { out.push({ topics: [...new Set(mixed.map((f) => topicOf(f.theme)))], flags: mixed }); mixed = []; } };
  for (const [topic, fs] of byTopic) {
    if (fs.length === 1) { mixed.push(fs[0]); if (mixed.length === MIXED_SCENE) flush(); continue; }
    for (let i = 0; i < fs.length; i += CARDS_PER_SCENE) out.push({ topics: [topic], flags: fs.slice(i, i + CARDS_PER_SCENE) });
  }
  flush();
  return out;
}

// { run, skill_version, units, scenes: [{ id, kind, title, chip, topics, flags, sentences: [{ text, card, flag, shown }], cards: [...] }], words, seconds, trimmed }
// A sentence's `shown` lists the card figures it may say; `card` is the card it brings in.
export const TOWN_MAX_KM = 30; // further than this, "the nearest town" tells a listener little

// `secondsOf` and `voiced`: when the voice has made every clip, the three-minute cap is checked on their real seconds.
export function buildBriefing(record, { lines, units = "metric", country = null, version = null, secondsOf = null, voiced = false } = {}) {
  if (!canBrief(record)) throw new Error("this run has no briefing: it isn't a constraints screen ordered by where its findings are");
  if (!lines) throw new Error("briefing: the skill's lines are missing");
  const r = record.tobler_run, L = lines, pick = wordings(L, `${r.id}|${r.site?.name || ""}`);
  const names = publishedNames(r);
  const dist = (km) => U.dist(km, units);
  // A distance is rounded for speech only when the rounded figure stays in the same band of the distance ladder
  // ("within 1 km" never becomes "about one kilometre" said of 1.04 km); otherwise it's said as shown.
  const band = (km) => ladderFor(units).findIndex((e) => km <= e + 1e-9);
  const sayDist = (km) => { const f = U.speechFigure(dist(km)); return f.about && band(km * f.ratio) === band(km) ? U.sayRounded(dist(km)) : U.sayDist(km, units); };
  const scenes = [];
  const scene = (kind, title, extra = {}) => { const s = { id: String(scenes.length + 1).padStart(2, "0"), kind, title, chip: title, topics: [], flags: [], sentences: [], cards: [], ...extra }; scenes.push(s); return s; };
  const say = (s, text, more = {}) => { s.sentences.push({ text, card: null, flag: null, shown: [], ...more }); };

  // 1. Title.
  const asset = String(r.site.asset_label || "").trim();
  const general = !asset || r.site.asset_type === "general";
  const where = country ? ` in ${THE.test(country) ? "the " : ""}${country}` : "";
  const t = scene("title", r.site.name, { chip: "Screening briefing" });
  say(t, fill(general ? pick("title_general") : pick("title"), { site: r.site.name, asset: `${article(asset)} ${asset}`, where }));
  say(t, pick("source"));

  // 2. The site: size, height and the nearest town. The town only from a record that holds it as data from GeoNames
  // (known fault 5's fix; older records named theirs from Natural Earth's thin list), in the site's own country,
  // and within TOWN_MAX_KM; measured from the middle of the site, and said so.
  const s2 = scene("site", "The site", { focus: "site" });
  const area = U.area(r.site.area_km2, units), areaSaid = U.sayRounded(area);
  if (area && areaSaid) { s2.cards.push({ label: "Area", shown: area, topic: null }); say(s2, fill(pick("area"), { area: areaSaid }), { card: 0, shown: [area], exact: true }); }
  const lo = r.elevation?.min_m, hi = r.elevation?.max_m;
  if (Number.isFinite(lo) && Number.isFinite(hi)) {
    // Each end rounded for speech, unless rounding would make the two ends the same figure.
    const h = (m) => U.height(Math.abs(m), units);
    const same = U.speechFigure(h(lo)).text === U.speechFigure(h(hi)).text;
    const sh = (m) => (same ? U.sayHeight(Math.abs(m), units) : U.sayRounded(h(m)));
    const card = s2.cards.length;
    if (lo < 0 && hi >= 0) {
      s2.cards.push({ label: "Height", shown: `${h(lo)} below sea level to ${h(hi)} above`, topic: null });
      say(s2, fill(pick("height_below"), { low: sh(lo), high: sh(hi) }), { card, shown: [h(lo), h(hi)], exact: true });
    } else if (lo >= 0 && h(lo) === h(hi)) {
      s2.cards.push({ label: "Height", shown: `${h(lo)} above sea level`, topic: null });
      say(s2, fill(pick("height_flat"), { low: sh(lo) }), { card, shown: [h(lo)], exact: true });
    } else if (lo >= 0) {
      s2.cards.push({ label: "Height", shown: `${h(lo)} to ${h(hi)} above sea level`, topic: null });
      say(s2, fill(pick("height_range"), { low: sh(lo), high: sh(hi) }), { card, shown: [h(lo), h(hi)], exact: true });
    }
  }
  const town = r.site.nearest_town;
  if (town?.name && /GeoNames/.test(town.source || "") && country && town.country === country && town.distance_km <= TOWN_MAX_KM) {
    const shown = dist(town.distance_km);
    s2.cards.push({ label: "Nearest town", shown: `${town.name}, ${shown}`, topic: null });
    say(s2, fill(pick("town"), { town: town.name, dist: sayDist(town.distance_km) }), { card: s2.cards.length - 1, shown: [shown], exact: true, town: town.name });
  }
  if (!s2.sentences.length) scenes.pop();

  // 3. At a glance. Counted here from the record's own lists, so the figures can't drift from the scenes below.
  const flags = r.flags || [];
  const direct = flags.filter((f) => isDirect(f.relevance?.class)).length, further = flags.length - direct;
  const checks = r.checks || [];
  const unanswered = checks.filter((c) => c.state === "not_checked").sort((a, b) => (b.must === true) - (a.must === true));
  const n = (count, one, many) => `${U.sayCount(count)} ${count === 1 ? one : many}`;
  const g = scene("stats", "At a glance", { stats: { checks: checks.length, flags: flags.length, direct, further, not_checked: unanswered.length } });
  const dw = L.direct_where[flags.some((f) => f.relevance?.class === "in_search_area") ? "search" : "site"];
  if (checks.length) say(g, fill(pick("checks"), { checks: n(checks.length, "check", "checks") }), { shown: [String(checks.length)] });
  const fl = { flags: n(flags.length, "flag", "flags"), direct: U.sayCount(direct), further: U.sayCount(further), direct_where: dw };
  const flagLine = !flags.length ? pick("flags_none") : flags.length === 1 ? (direct ? pick("flags_one_direct") : pick("flags_one_further")) : direct && further ? pick("flags_both") : direct ? pick("flags_direct") : pick("flags_further");
  say(g, fill(flagLine, fl), { shown: [flags.length, direct, further].map(String) });
  if (checks.length) say(g, unanswered.length ? fill(pick("unanswered"), { unanswered: n(unanswered.length, "check", "checks") }) : pick("unanswered_none"), { shown: [String(unanswered.length)] });
  if (r.decision?.value === "insufficient evidence") say(g, pick("thin"));

  // 4. Findings.
  let firstFindings = true;
  for (const group of findingScenes(flags)) {
    const names = group.topics.map((x) => topicInfo(x).label);
    const title = names.length === 1 ? names[0] : cap(listOf(group.topics.map((x, i) => (i ? inSentence(topicInfo(x).short) : topicInfo(x).short))));
    const s = scene("findings", title, { chip: names.length === 1 ? names[0] : "Findings", topics: group.topics, flags: group.flags.map((f) => f.id) });
    // A link into each topic scene: no fact but the topics, which the scene's title already shows.
    const topics = listOf(group.topics.map((x) => inSentence(names.length === 1 ? topicInfo(x).label : topicInfo(x).short)));
    say(s, fill(pick(firstFindings ? "link_first" : "link_next"), { topic: topics }), { part: "link" });
    firstFindings = false;
    for (const f of group.flags) {
      const what = whatOf(f, names), parts = placeParts(f), place = spokenPlace(f, sayDist);
      const name = saidName(f.relevance?.nearest_name, f);
      const card = s.cards.length;
      s.cards.push({ flag: f.id, label: what, shown: [cardName(f.relevance?.nearest_name, f), shownPlace(f, units)].filter(Boolean).join(" · ") || "In the record", topic: topicOf(f.theme), place: parts.kind });
      if (parts.kind === "within" && place) {
        // Under the layer's precision (8 Dec): "within 50 m of the edge", its figure shown on the card.
        say(s, fill(pick("flag"), { what, place }), { card, flag: f.id, shown: [dist(parts.km)] });
        if (name) say(s, fill(pick("nearest"), { name }), { flag: f.id, part: "name" });
      } else if (parts.kind === "away" && place) {
        // One sentence carries the name and the distance, so "nearest" is said once.
        say(s, fill(pick(`away${parts.many ? "_many" : ""}${name ? "_named" : ""}`), { what, name, dist: sayDist(parts.km) }), { card, flag: f.id, shown: [dist(parts.km)], exact: true });
      } else {
        say(s, place ? fill(pick("flag"), { what, place }) : fill(pick("flag_unplaced"), { what }), { card, flag: f.id });
        if (name) say(s, fill(pick("nearest"), { name }), { flag: f.id, part: "name" });
      }
      const concern = concernOf(f);
      if (concern) say(s, fill(concern.first ? pick("concern_first") : pick("concern"), { concern: concern.text }), { flag: f.id, part: "concern" });
    }
  }

  // 5. Not checked: always its own scene, never last, never softened.
  const gs = scene("gaps", "Not checked", { not_checked: unanswered.length });
  if (!unanswered.length) say(gs, pick("gaps_none"));
  else {
    say(gs, fill(pick("gaps_open"), { unanswered: n(unanswered.length, "check", "checks") }), { shown: [String(unanswered.length)] });
    // A service that didn't answer is usually a passing outage, not a gap in Tobler's data: when it's behind three or
    // more of them, say so and suggest running again (Rob, 2 Dec, evening). The reason is the check's own, set in code.
    const failed = unanswered.filter((c) => c.reason === "failed");
    if (failed.length >= FAILED_HINT) {
      const src = failedSource(failed);
      const line = failed.length === unanswered.length ? (src ? pick("gaps_failed_all_named") : pick("gaps_failed_all")) : src ? pick("gaps_failed_named") : pick("gaps_failed");
      say(gs, fill(line, { failed: cap(U.sayCount(failed.length)), source: src }), { shown: [String(failed.length)], part: "failed" });
      say(gs, pick("gaps_again"));
    }
    say(gs, pick("gaps_rule"));
    const label = (c) => shortLabel(c.label || c.id || "");
    unanswered.slice(0, GAP_CARDS).forEach((c) => {
      const why = String(whyOf(statementOf(c), { units }) || "").split(/(?<=\w{2}\.)\s+(?=[A-Z])/)[0].replace(/\s*\([^)]*\)\s*/g, " ").split(";")[0].replace(/[.\s]+$/, "").trim();
      gs.cards.push({ gap: c.id, label: label(c), shown: `Not checked${c.must ? " (a must-check)" : ""}${why ? `: ${why.length > 90 ? `${why.slice(0, 89).replace(/[\s,;]+\S*$/, "")}…` : why}` : ""}`, topic: null });
    });
    const said = unanswered.map(label).filter((x) => x && !hasDigit(x)).slice(0, GAPS_SAID).map(inSentence);
    if (said.length) say(gs, fill(pick("gaps_list"), { list: listOf(said) }), { card: 0, cards: gs.cards.map((_, i) => i) });
    if (unanswered.length > gs.cards.length) gs.more = unanswered.length - gs.cards.length;
    say(gs, pick("gaps_report"));
  }

  // 6. Close.
  const e = scene("end", "Where the rest is", { chip: "Close" });
  for (const line of L.close) say(e, line);

  // Too long? Concerns come off from the last flag in the record's order backwards; what a thing is and where stay.
  const count = () => scenes.reduce((a, s) => a + s.sentences.reduce((b, x) => b + words(x.text), 0), 0);
  const order = new Map(flags.map((f, i) => [f.id, i]));
  const concerns = scenes.flatMap((s) => s.sentences.filter((x) => x.part === "concern").map((x) => ({ s, x }))).sort((a, b) => order.get(b.x.flag) - order.get(a.x.flag));
  let trimmed = 0;
  for (const { s, x } of concerns) { if (lengthOf(scenes, { secondsOf, voiced }) <= MAX_SECONDS && count() <= MAX_WORDS) break; s.sentences.splice(s.sentences.indexOf(x), 1); trimmed++; }
  for (const s of scenes) s.text = s.sentences.map((x) => x.text).join(" ");
  const total = count();
  return { run: r.id, site: r.site.name, skill_version: version, lines_version: L.version || null, units, scenes, words: total, seconds: Math.round(lengthOf(scenes, { secondsOf, voiced })), timed: secondsOf ? "voice" : "words", trimmed };
}
