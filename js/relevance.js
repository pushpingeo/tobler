// Relevance classes: how a flag's evidence sits against the site, set in code from the run record. They replace the
// analyst's severity and confidence on a constraints screen (package E; samples approved by Rob, 27 Nov). Nothing
// here is a judgement of how much a feature matters: it says where the feature is, against the distance the check
// looks out to, and whether its effect needs a pathway (water, the ground, flight) that distance alone doesn't settle.
// The record keeps values; the words are built at display time, so a units switch is a redraw (lesson 9).
import { statementOf, line as statementLine, nearestOf, pageOneOf } from "./statement.js";
import { whereWords, distanceWords, heldToPrecision, isOnSite } from "./relation.js";
import { placePhraseIn } from "./placewords.js";
import { dist as unitDist, shareWords } from "./units.js";
import { runJoins } from "./joins.js";
import { classifyLicence, licenceName } from "./licence.js";

const SEARCH_BAND = "in the search area"; // js/siterole.js SEARCH_BAND; repeated so this file stays free of the page

// In the order a card lists them. on_site, at_edge and in_search_area are all "direct interaction" and rank together.
export const CLASSES = {
  on_site: { rank: 0, badge: "On site", words: "on the site" },
  at_edge: { rank: 0, badge: "At edge", words: "at the site's edge (within 50 m)" },
  in_search_area: { rank: 0, badge: "Search area", words: "in the search area (the site's outline wasn't found)" },
  in_range: { rank: 1, badge: "In range", words: "within the check's range" },
  pathway: { rank: 2, badge: "Pathway", words: "within range, if a pathway links it to the site" },
  extended: { rank: 3, badge: "Extended", words: "within a distance you widened" },
  beyond_range: { rank: 4, badge: "Beyond range", words: "further than the check usually looks" },
};
export const CLASS_IDS = Object.keys(CLASSES);
const DIRECT = new Set(["on_site", "at_edge", "in_search_area"]);
export const isDirect = (cls) => DIRECT.has(cls);
// Receptors reached only this way need a pathway to the site; sight and road don't (distance mostly settles them).
const PATHWAYS = new Set(["water", "ground", "flight"]);
const PATHWAY_WORDS = { water: "by water", ground: "through the ground", flight: "by flight" };
// The fields whereWords reads, so the card can say "crosses the site's edge, 2% of the site" from the record.
const pickRel = (o = {}) => Object.fromEntries(["site_share", "length_inside_km", "parts", "parts_on_site", "precision_m", "on_edge"].filter((k) => o[k] != null).map((k) => [k, o[k]]));
const cut = (t, n = 80) => (t.length > n ? `${t.slice(0, n - 1).replace(/[\s,;]+\S*$/, "")}…` : t);
// A check's label without its bracketed detail: "Nationally designated sites (SSSI and equivalents)" → "Nationally
// designated sites". An old run's "Nearest homes" reads as "Homes" in a list (the label is "Residential land
// (OpenStreetMap)" since 8 Dec, so its short form is "Residential land").
// Lower-case a label inside a sentence, unless it's a proper name ("Special Areas of Conservation", "SSSI").
export const inSentence = (l = "") => (/\s[A-Z]/.test(l) || /^[A-Z]{2}/.test(l) ? l : l.charAt(0).toLowerCase() + l.slice(1));
export const shortLabel = (l = "") => String(l).replace(/\s*\([^)]*\)\s*/g, " ").replace(/^Nearest homes$/i, "Homes").replace(/\s+/g, " ").trim();

// One evidence item (as traceResult resolves it). ctx: checkMaps(checks, evidence): byCheck (id → check result) and
// checksFor (the checks an item belongs to, from js/joins.js).
export function classifyEvidence(e, ctx = {}) {
  // A feature the check didn't list (beyond its reach, or one it took for another) still belongs to the check that read
  // it, so it's classed the same way: otherwise it fell to "in range" and beat a nearer "pathway" one of the same kind
  // (Shieldhill, 4 Dec: the card said 110 m, the map 90 m). By query id since the entity, step 4 (never by title).
  // One feature listed by several checks (one layer can feed several) takes the best class any of them gives it; before
  // step 4 it took whichever check came last.
  const cids = e.check ? [e.check] : ctx.checksFor ? ctx.checksFor(e) : [];
  if (cids.length > 1) return cids.map((cid) => classifyFor(e, cid, ctx)).sort((a, b) => CLASSES[a.class].rank - CLASSES[b.class].rank)[0];
  return classifyFor(e, cids[0] || null, ctx);
}
function classifyFor(e, cid, { byCheck = new Map() } = {}) {
  const c = cid ? byCheck.get(cid) : null;
  const d = e.distance_km ?? null;
  const cn = c ? nearestOf(c) : null;
  const near = e.check && cn?.name ? cn : null;
  const out = {
    ref: e.fid || e.ref || cid, check: cid, label: c?.label || null, distance_km: d, relation: e.relation || near?.relation || null, ...pickRel(e),
    ...(c?.reach_km != null ? { reach_km: c.reach_km } : {}), must: !!c?.must,
    ...(c?.reached_by?.length ? { reached_by: c.reached_by } : {}),
    // A check cited whole: a count names its nearest feature and how it sits (from the check, not the evidence line,
    // which is cut at 200 characters); a class or zone answer reads as the check's statement (js/statement.js), read by
    // id, so a flag's words and the check's line can't drift (the statement step). A link's record without the check
    // falls back to the evidence line.
    ...(e.check && cn?.name ? { nearest_name: cn.name, ...(c.count ? { count: c.count } : {}),
      ...pickRel(cn) } : e.check && (c?.answer || e.name) ? { said: c?.answer ? statementLine(statementOf(c)) : String(e.name).split(": ").slice(1).join(": ") } : !e.check && e.name ? { nearest_name: String(e.name) } : {}),
    ...(e.in_search_area && e.coverage != null ? { coverage: e.coverage } : {}),
    // A risk zone that asks for no consultation for this development (the cold-eyes review, 10 Dec): a trigger that
    // didn't fire, not a feature on the site. relevanceOf places the flag by its other evidence when it has any.
    ...(c?.irz && !c.irz.some((x) => x.consult) ? { quiet: true } : {}),
  };
  if (e.in_search_area || e.band === SEARCH_BAND) return { ...out, class: "in_search_area" };
  // On the edge within positional accuracy (Rob, 12 Dec 2026): at the edge, never on the site.
  if (e.on_edge || out.on_edge) return { ...out, class: "at_edge" };
  // On the site only as js/relation.js says (F93, 14 Dec). A check cited whole at 0 km is placed by its nearest
  // feature's relation, so a feature only touching the edge is at the edge, as when it's cited itself; a check with no
  // nearest feature (a class or zone answer) at 0 km is on the site.
  const rel = { relation: e.relation || (e.check && d === 0 ? near?.relation : null) || null, distance_km: d };
  if (isOnSite(rel)) return { ...out, class: "on_site" };
  if (rel.relation === "adjacent") return { ...out, class: "at_edge" };
  if (d == null || e.band === "around the site") return { ...out, class: "in_range" };
  if (c?.reach_km != null && d > c.reach_km + 1e-9) return { ...out, class: "beyond_range" };
  if (c?.reach_from === "person" && c.reach_default_km != null && d > c.reach_default_km + 1e-9) return { ...out, class: "extended", reach_default_km: c.reach_default_km };
  if (c?.reached_by?.length && c.reached_by.every((b) => PATHWAYS.has(b))) return { ...out, class: "pathway" };
  return { ...out, class: "in_range" };
}

// The flag takes the class of its closest traced evidence: the best class, then the nearest. Returns the relevance
// record kept on the flag, or null when nothing traced. Quiet evidence (a risk zone needing no consultation) places
// the flag only when nothing else does: "SSSI, at least one on the site" from a zone was the review's first complaint.
export function relevanceOf(evidence, ctx) {
  const all = (evidence || []).filter((e) => e.traced !== false).map((e) => classifyEvidence(e, ctx));
  if (!all.length) return null;
  const ev = all.some((x) => !x.quiet) ? all.filter((x) => !x.quiet) : all;
  const best = [...ev].sort((a, b) => CLASSES[a.class].rank - CLASSES[b.class].rank || (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9))[0];
  const { quiet, ...kept } = best;
  return { ...kept, must: all.some((x) => x.must) };
}

// The checks and the joins relevance reads. evidence: the run's evidence features (their query ids say which check read
// a row the checks didn't list); without them, or for a record from before step 4, js/joins.js joins by title.
export function checkMaps(checks = [], evidence = []) {
  const byCheck = new Map(checks.map((c) => [c.id, c]));
  const J = runJoins({ features: evidence, tobler_run: { checks } });
  const rowOf = new Map(evidence.map((f) => [String(f.properties?.fid || "").toUpperCase(), f.properties]));
  // A cited row: every check that lists it; else the one check whose query held it (two can't be told apart).
  const checksFor = (e) => {
    const row = rowOf.get(String(e.fid || e.ref || "").toUpperCase()) || e;
    const listed = J.checksOf(row).filter((id) => (byCheck.get(id)?.features || []).some((f) => String(f?.fid || "").toUpperCase() === String(row.fid || "").toUpperCase()));
    if (listed.length) return listed;
    const one = J.checkOf(row);
    return one ? [one] : [];
  };
  return { byCheck, checksFor };
}

// The order a card lists flags in (Rob, 27 Nov): class, then nearest first, then must-checks, then the fixed topic
// order, then the analyst's order. Severity and confidence play no part.
export function compareFlags(topicOrder = []) {
  const t = (f) => { const k = topicOrder.indexOf(f.theme); return k < 0 ? 999 : k; };
  return (a, b) => (CLASSES[a.relevance?.class]?.rank ?? 9) - (CLASSES[b.relevance?.class]?.rank ?? 9)
    || (a.nearest_km ?? 1e9) - (b.nearest_km ?? 1e9)
    || Number(!!b.relevance?.must) - Number(!!a.relevance?.must)
    || t(a) - t(b) || (a._i ?? 0) - (b._i ?? 0);
}

const kmText = (km, dist) => (km === 0 ? "the site itself" : dist(km));

// The line under a flag: why it is in its class, from the check, never the model. dist formats a distance in km.
export function relevanceLine(rel, dist = (km) => `${Math.round(km * 1000)} m`) {
  if (!rel) return "Not classed: none of its evidence traced to this run.";
  const label = shortLabel(rel.label) || "This feature";
  const lower = inSentence(label);
  // Never "on the site": the outline wasn't found, so nothing is known to be there (browser-search-area checks it).
  // The card and report already lead with the search-area line, and the source note repeats the caveat.
  if (rel.class === "in_search_area") return `${label}: in the search area${rel.coverage != null ? `, covering ${shareWords(rel.coverage)} of it` : ""}.`;
  if (rel.class === "on_site" || rel.class === "at_edge") {
    const ww = (whereWords(rel, dist) || "on the site").replace(/^on site$/, "on the site");
    // The feature's own name, unless it only repeats the check's ("Residential land" under Residential land).
    const named = rel.nearest_name && !shortLabel(rel.nearest_name).toLowerCase().startsWith(label.toLowerCase()) && !/^unnamed/i.test(rel.nearest_name);
    if (rel.nearest_name && !named) return `${label}: ${ww}${rel.count > 1 && rel.reach_km ? `; ${rel.count} in all within ${dist(rel.reach_km)}` : ""}.`;
    if (named) return `${label}: ${cut(rel.nearest_name)} (${ww})${rel.count > 1 && rel.reach_km ? `; ${rel.count} in all within ${dist(rel.reach_km)}` : ""}.`;
    const where = rel.said ? rel.said.replace(/[.;\s]+$/, "") : ww;
    return `${label}: ${where}.`;
  }
  // Under the layer's precision (every OpenStreetMap layer, 50 m; Rob, 8 Dec) a distance reads "within 50 m".
  const at = rel.distance_km == null ? "within the run's distances" : heldToPrecision(rel) ? distanceWords(rel, dist) : `${dist(rel.distance_km)} away`;
  if (rel.class === "beyond_range") return `${label}: ${at}, beyond the ${kmText(rel.reach_km, dist)} this check usually looks.`;
  if (rel.class === "extended") return `${label}: ${at}, within the ${dist(rel.reach_km)} you asked for (the check's own range is ${dist(rel.reach_default_km)}).`;
  const range = rel.reach_km != null ? `, within the ${kmText(rel.reach_km, dist)} range for ${lower}` : "";
  const pw = rel.class === "pathway" ? ` Pathway-dependent: ${rel.reached_by.map((b) => PATHWAY_WORDS[b]).join(" or ")}.` : "";
  return `${label}: ${at}${range}.${pw}`;
}

// In place of the analyst's confidence (Rob, 27 Nov): where the closest evidence comes from, with the caveat the
// dataset itself carries, and the other sources that back the flag, named (Rob's phone session, 6 Dec: "and 1 other
// source" told the reader nothing). Built from the evidence, never the model.
// A count row joins its sources with "; " (outside brackets: a title's own caveat can hold "; ").
export function splitSources(s) {
  const out = []; let depth = 0, cur = "";
  for (let i = 0; i < String(s).length; i++) {
    const ch = s[i];
    if (ch === "(") depth++; else if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && ch === ";" && s[i + 1] === " ") { out.push(cur.trim()); cur = ""; i++; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const tailOf = (s) => (/\s(\([^()]*\))$/.exec(s) || [])[1] || "";
const MAX_NAMED = 3;
// terms: also the lead source's licence and the date Tobler read it (the cold-eyes review, 10 Dec: "I couldn't defend
// any line without going back to the source"), for the report and MCP. The card shows both in its sources already.
const readOn = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toUTCString().slice(5, 16).replace(/^0/, "") : ""; };
export function sourceNote(flag, { terms = false } = {}) {
  const ev = (flag?.evidence || []).filter((e) => e.traced !== false && e.dataset);
  if (!ev.length) return "";
  const first = ev.find((e) => (e.fid || e.ref || e.check) === flag.relevance?.ref) || ev[0];
  const lead = splitSources(first.dataset)[0] || first.dataset;
  const others = [...new Set(ev.flatMap((e) => splitSources(e.dataset)))].filter((d) => d !== lead);
  // The lead's publisher (a count row joins its publishers too), unless the title already names it.
  const publisher = splitSources(first.publisher || "")[0] || "";
  const named = (p) => { const t = String(lead).toLowerCase(), q = p.toLowerCase(); const abbr = (/\(([^()]+)\)$/.exec(p) || [])[1]; return t.startsWith(q.split(" ")[0]) || t.includes(q) || (abbr && t.includes(`(${abbr.toLowerCase()})`)); };
  const pub = publisher && !named(publisher) ? ` (${publisher})` : "";
  const area = flag.relevance?.class === "in_search_area" ? " Found in a search area that stands in for the site's outline, which wasn't found." : "";
  // The lead source's own caveat (a bracket with a ";" or ",", e.g. OpenStreetMap's) isn't said again for each other
  // source that carries the same one; a bracket naming a publisher is kept. Titles hold commas, so the list uses ";".
  const tail = tailOf(lead);
  const short = (d) => (tail && /[;,]/.test(tail) && tailOf(d) === tail ? d.slice(0, -tail.length).trim() : d);
  const also = !others.length ? "" : others.length > MAX_NAMED ? `; also ${others.length} other sources` : `; also ${others.map(short).join("; ")}`;
  const lic = terms ? splitSources(first.licence || "")[0] || "" : "";
  const read = terms ? readOn(first.checked) : "";
  const cls = lic ? classifyLicence(lic).class : "unknown";
  const licWords = cls === "unknown" ? "not stated" : `${licenceName(lic)}${cls === "open" ? "" : cls === "share-alike" ? " (share-alike)" : cls === "non-commercial" ? " (non-commercial only)" : " (not confirmed for commercial use)"}`;
  const termsLine = !terms ? "" : ` Licence: ${licWords}${read ? `; read ${read}` : ""}.`;
  return `Source: ${lead}${pub}${also}.${termsLine}${area}`;
}

// The screen's headline, as values (kept on the run) and as words. flags carry relevance; checks are the run's.
export function headlineOf(flags = [], checks = []) {
  const direct = flags.filter((f) => isDirect(f.relevance?.class));
  const names = [...new Set(direct.map((f) => shortLabel(f.relevance.label)).filter(Boolean))];
  const ranged = flags.filter((f) => f.relevance && !isDirect(f.relevance.class) && f.relevance.class !== "beyond_range");
  const nc = checks.filter((c) => c.state === "not_checked");
  return { flags: flags.length, direct: direct.length, direct_names: names, in_range: ranged.length,
    beyond_range: flags.filter((f) => f.relevance?.class === "beyond_range").length,
    checks: checks.length, not_checked: nc.length, not_checked_must: nc.filter((c) => c.must).length,
    search_area: direct.some((f) => f.relevance.class === "in_search_area") };
}
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
export function headlineText(h) {
  if (!h) return "";
  const parts = [];
  if (h.direct) {
    const names = h.direct_names.map((n, i) => (i ? inSentence(n) : n));
    parts.push(`${h.search_area ? "In the search area or at the site's edge" : "On the site or at its edge"}: ${names.length ? list(names) : `${h.direct} flag${h.direct > 1 ? "s" : ""}`}`);
  }
  if (h.in_range) parts.push(`${h.in_range} ${h.direct ? "more " : ""}flag${h.in_range > 1 ? "s" : ""} within range`);
  if (h.beyond_range) parts.push(`${h.beyond_range} beyond the usual range`);
  if (h.analyst_off) parts.push(h.analyst_capped ? (h.analyst_capped === "timeout" ? "Checks only: the analyst didn't answer in time, so no flags were judged" : "Checks only: a usage limit stopped the analyst, so no flags were judged") : "Checks only: the analyst is off, so no flags were judged");
  else if (!h.flags) parts.push("No flags raised");
  if (h.checks) parts.push(h.not_checked
    ? `${h.not_checked} of ${h.checks} checks couldn't be answered${h.not_checked_must ? `, ${h.not_checked_must} of them must-checks` : ""}`
    : `All ${h.checks} checks answered`);
  return `${parts.join(". ")}.`;
}

// The run card's headline, one plain sentence (U14; Rob 19 Dec, after the consultant reviewer): how many flags, how
// many on the site or at its edge (named when one or two, else their kinds) and how many further out; everything else
// the checks found on the site, named, "not raised as flags" (never "nothing else" while things sit on the site, and
// never "not flagged", which read as cleared); then the checks not checked, in the product's one word for it. When more
// than half the checks weren't done, the gap leads. Built at display time from the run, so older runs read the same
// way (lesson 9). What's on the site is the statement's (js/statement.js pageOneOf); where a flag sits, placeWords.
// The words carry no counts of features: those are the Data tab's and the map key's.
const NAMEISH = /^(?:[A-Z][^(]*\(.*\)|.*,\s*(?:England|Scotland|Wales|Great Britain))/;
export function headlineFor(run, { dist = unitDist } = {}) {
  if (!run) return "";
  const h = run.headline || {};
  const flags = run.flags || [];
  const checks = Array.isArray(run.checks) ? run.checks : [];
  const nc = checks.filter((c) => c.state === "not_checked");
  const ncMust = nc.filter((c) => c.must).length;
  const notChecked = !checks.length ? "" : nc.length
    ? `${nc.length} of ${checks.length} checks not checked${ncMust ? `, ${ncMust} of them ${ncMust === 1 ? "a must-check" : "must-checks"}` : ""}`
    : `All ${checks.length} checks answered`;
  const gapFirst = checks.length && nc.length * 2 > checks.length;
  const direct = flags.filter((f) => isDirect(f.relevance?.class));
  const further = flags.length - direct.length;
  const where = direct.some((f) => f.relevance.class === "in_search_area") ? "in the search area or at its edge" : "on the site or at its edge";
  const one = (f) => {
    const r = f.relevance, what = inSentence(shortLabel(r.label)), w = placeWords(f, dist);
    const many = /^, (at least|nearest)/.test(w);
    if (r.nearest_name && r.nearest_name !== r.label && !NAMEISH.test(r.nearest_name) && !many) return `${r.nearest_name} (${what}) ${w.replace(/^, /, "")}`.trim();
    return `${what}${w.startsWith(", ") ? w : w ? ` ${w}` : ""}`;
  };
  const n = `${flags.length} flag${flags.length === 1 ? "" : "s"}`;
  const flagPart = h.analyst_off
    ? (h.analyst_capped ? (h.analyst_capped === "timeout" ? "Checks only: the analyst didn't answer in time, so no flags were judged" : "Checks only: a usage limit stopped the analyst, so no flags were judged") : "Checks only: the analyst is off, so no flags were judged")
    : !flags.length ? "No flags"
    // A flag with no class (none in a screen since 27 Nov) isn't placed: the count alone, never "none on the site".
    : flags.some((f) => !f.relevance) ? n
    : !direct.length ? `${n}, none ${where}: ${flags.length === 1 ? "it is" : "all are"} further out`
    : direct.length <= 2 ? `${n}: ${list(direct.map(one))}${further ? `; ${further} further out` : ""}`
    : `${n}: ${direct.length} ${where} (${list([...new Set(direct.map((f) => inSentence(shortLabel(f.relevance.label))))])})${further ? ` and ${further} further out` : ""}`;
  // What the checks found on the site that no flag drew on: every one named, so nothing on the site hides behind a count.
  const flagged = new Set(flags.flatMap((f) => [f.relevance?.check, ...(f.evidence || []).map((e) => e.check)]).filter(Boolean));
  const idOf = new Map(checks.map((c) => [c.label, c]));
  const also = [...new Set(pageOneOf(run, { km: dist }).onSite
    .filter((x) => !/^not (clear|checked)/.test(x.line) && idOf.get(x.label)?.answer !== "value_at_site" && !flagged.has(idOf.get(x.label)?.id))
    .map((x) => inSentence(shortLabel(x.label))))];
  const parts = [];
  if (gapFirst) parts.push(`Little could be checked here: ${notChecked}`);
  parts.push(flagPart);
  if (also.length) parts.push(`Also found ${run.site?.role === "search_area" ? "in the search area" : "on the site"}, not raised as flags: ${list(also)}`);
  if (!gapFirst && notChecked) parts.push(notChecked);
  return `${parts.join(". ")}.`;
}

// A run ordered and badged by relevance (screens from 27 Nov). Older runs, and studies, keep their severity.
export const isRelevanceRun = (r) => r?.order === "relevance";

// The flag's line (Rob, 29 Nov, step 2): the analyst writes what the thing is ("Homes") and what it could mean for
// this project ("noise and fire safety during construction"); code writes where it is, from the flag's closest traced
// evidence, at display time so a units switch is a redraw (lesson 9). Before this the analyst wrote the whole line and
// said "at the site's edge" for things 80 m to 690 m away (the judgement score, 29 Nov). A flag from before, or from a
// study, has only "risk", which is shown as it was.
const onish = isOnSite; // touching the edge, or along it within accuracy, is not on it (js/relation.js)
// Does the flag cite things in more than one place, or a count? Then the words say "nearest" or "at least one".
function several(flag) {
  const rel = flag.relevance || {};
  if (rel.count > 1) return true;
  const ev = (flag.evidence || []).filter((e) => e.traced !== false && (e.distance_km != null || e.relation));
  const relOn = rel.class === "on_site" || rel.class === "in_search_area";
  return ev.some((e) => ((onish(e) || !!e.in_search_area) !== relOn) || (!onish(e) && rel.distance_km != null && Math.abs((e.distance_km ?? 1e9) - rel.distance_km) > 0.001));
}
// Where the flag's closest evidence is, in words: "on the site", "crosses the site's edge, 4% of the site",
// "at the site's edge", "80 m from the edge", "in the search area", or "" when nothing was measured.
export function placeWords(flag, dist = unitDist) {
  const rel = flag?.relevance;
  if (!rel) return "";
  const many = several(flag);
  if (rel.class === "in_search_area") return many ? ", at least one in the search area" : "in the search area";
  if (rel.class === "on_site") {
    if (many) return ", at least one on the site";
    const w = whereWords(rel, dist);
    if (!w || w === "on site") return "on the site";
    // A participle, so it reads after any noun: "Flood zones crossing the site's edge, 4% of the site".
    return w === "the site lies within it" ? "covering the site" : w.replace(/^crosses /, "crossing ").replace(/^partly on site/, "partly on the site");
  }
  const d = rel.distance_km;
  if (d == null) return "";
  if (rel.on_edge) return many ? `, at least one along the site boundary (within about ${Math.ceil(rel.on_edge.within_m - 1e-9)} m)` : `along the site boundary, within about ${Math.ceil(rel.on_edge.within_m - 1e-9)} m`;
  if (d === 0 || (rel.class === "at_edge" && d < 0.0005)) return many ? ", at least one at the site's edge" : "at the site's edge";
  if (heldToPrecision(rel)) return `, ${many ? "nearest " : ""}${distanceWords(rel, dist)} of the edge`;
  return `, ${many ? "nearest " : ""}${dist(d)} from the edge`;
}
// The same answer as placeWords, in parts, for anything that says it aloud (the video briefing, 2 Dec). placeWords
// writes a card's words, with a figure inside them; a voice needs the figure apart so it can be said in words. One
// decision, two wordings: a test holds the two in step on every real-run fixture (lesson 7).
//   { kind: "search" | "on" | "edge" | "away" | "", many, km }
export function placeParts(flag) {
  const rel = flag?.relevance;
  if (!rel) return { kind: "", many: false, km: null };
  const many = several(flag);
  if (rel.class === "in_search_area") return { kind: "search", many, km: null };
  if (rel.class === "on_site") return { kind: "on", many, km: null };
  const d = rel.distance_km;
  if (d == null) return { kind: "", many, km: null };
  if (d === 0 || (rel.class === "at_edge" && d < 0.0005)) return { kind: "edge", many, km: null };
  // Under the layer's precision the figure is the precision, said as "within" (8 Dec).
  if (heldToPrecision(rel)) return { kind: "within", many, km: rel.precision_m / 1000 };
  return { kind: "away", many, km: d };
}
// say: a distance in words (js/units.js sayDist). "" when nothing was measured.
export function spokenPlace(flag, say) {
  const { kind, many, km } = placeParts(flag);
  if (kind === "search") return many ? "at least one in the search area" : "in the search area";
  if (kind === "on") return many ? "at least one on the site" : "on the site";
  if (kind === "edge") return many ? "at least one at the site's edge" : "at the site's edge";
  if (kind === "away") { const d = say(km); return d ? `${many ? "nearest " : ""}${d} from the edge` : ""; }
  if (kind === "within") { const d = say(km); return d ? `${many ? "nearest " : ""}within ${d} of the edge` : ""; }
  return "";
}
export function riskLine(flag, dist = unitDist) {
  if (!flag) return "";
  if (!flag.what) return String(flag.risk || "");
  const where = placeWords(flag, dist);
  const sep = !where || where.startsWith(",") ? "" : " ";
  return `${flag.what}${sep}${where}${flag.concern ? `: ${flag.concern}` : ""}`;
}

// The analyst's two parts, checked. Code doesn't rewrite the analyst's sentence: a "what" that places the thing is
// replaced by the check's own name for it, and a "concern" that places it is left off the line; both are kept as the
// analyst wrote them (analyst_words) and the change is recorded (overruled), so the judgement score can count it.
// A flag sent in the old shape ("risk" alone) is read as "what: concern" first.
// checks (optional, the run's check results): a "what" named after a check that found nothing (not checked, or none)
// when the evidence traced to another check is replaced the same way, and its concern left off (F98, 16 Dec: at
// Silverdale an "Aboriginal cultural heritage: registered places" flag stood on the site with only Native Land Digital's
// indicative territories behind it, while AHIMS, the register it named, was never searched; invariant 4).
// The name a check goes by at the start of a flag: its label before any colon, without brackets ("Aboriginal cultural
// heritage", "Indigenous territories"). Under 6 letters it's too general to say a flag was named after it.
const headOf = (label) => shortLabel(String(label || "").split(":")[0]).toLowerCase();
const startsWithHead = (what, head) => head.length >= 6 && (what === head || (what.startsWith(head) && /^[\s:,;(—–-]/.test(what.slice(head.length))));
// The check a flag's "what" is named after, when that check found nothing (state none or not_checked) and isn't the
// check its evidence traced to; null when no such check, or when a check that did find something, or the evidence's
// own, goes by the same name (two checks sharing a head can't be told apart, so the analyst's name stands).
export function namedUnfound(what, checks, evidenceCheck = null) {
  if (!what || !Array.isArray(checks) || !checks.length) return null;
  const w = shortLabel(what).toLowerCase();
  const hits = checks.filter((c) => c?.label && startsWithHead(w, headOf(c.label)));
  if (!hits.length || hits.some((c) => !["none", "not_checked"].includes(c.state) || c.id === evidenceCheck)) return null;
  const c = hits.find((x) => x.state === "not_checked") || hits[0];
  return { id: c.id, state: c.state, said: what };
}
export function flagWords(flag, rel, traced = null, checks = null) {
  let what = String(flag?.what ?? "").replace(/\s+/g, " ").trim(), concern = String(flag?.concern ?? "").replace(/\s+/g, " ").trim();
  if (!what && flag?.risk) {
    const r = String(flag.risk).replace(/\s+/g, " ").trim(), k = r.indexOf(": ");
    [what, concern] = k > 0 ? [r.slice(0, k), r.slice(k + 2)] : [r, ""];
  }
  const analyst = [what, concern].filter(Boolean).join(": ");
  const overruled = [];
  const wp = placePhraseIn(what);
  const named = !wp && what ? namedUnfound(what, checks, rel?.check) : null;
  if (named) {
    overruled.push({ part: "what", said: named.said, check: named.id, state: named.state });
    if (concern) { overruled.push({ part: "concern", said: concern }); concern = ""; }
  }
  if (wp || !what || named) {
    // The check's own name for the thing; a brought-in layer has no check, so its dataset's.
    const ds = (traced?.evidence || []).find((e) => (e.fid || e.ref) === rel?.ref)?.dataset || "";
    const label = shortLabel(rel?.label || ds.split(";")[0] || "");
    const name = rel?.nearest_name && !/^unnamed/i.test(rel.nearest_name) && !shortLabel(rel.nearest_name).toLowerCase().startsWith(label.toLowerCase()) ? cut(rel.nearest_name, 60) : "";
    const code = label ? `${label}${name ? ` (${name})` : ""}` : name || "Finding";
    if (wp) overruled.push({ part: "what", said: wp });
    what = code;
  }
  const cp = placePhraseIn(concern);
  if (cp) { overruled.push({ part: "concern", said: cp }); concern = ""; }
  concern = concern.replace(/[.\s]+$/, "");
  return { what, ...(concern ? { concern } : {}), analyst_words: analyst, ...(overruled.length ? { overruled } : {}) };
}
