// The statement (the consolidation, step c; design: claude/statement-design.md). The words a person reads
// for a check's answer, with its qualifiers ("at least", partial, "not checked on the site", "present, nearest"), have one owner:
// this file. A statement is worked out from a check result at display time, in the reader's units (lesson 9: the
// record keeps values), so a units switch is a redraw and a run read from a link or through MCP reads the same way.
//
// statementOf(check) gives a value; the renderers below turn it into words for each kind of reader. Commit 1 moves
// checkLine here unchanged (`line`); the other readers move to it in later commits.

import { bandLabel } from "./reach.js";
import { andList } from "./words.js";
import { dist as uDist, distBoth, localise, shareWords, kmMetric, setMetric, setBoth, setDist } from "./units.js";
import { whereWords, distanceWords, isOnSite, meetsSite } from "./relation.js";
import { checkCompleteness, layerRead } from "./query.js";
import { readingOf } from "./oldmaps.js";
import { kindWords } from "./kindwords.js";

// Why a check wasn't checked, when the check itself doesn't say. "no_check" is for a topic, not a check.
export const REASONS = {
  no_source: "no source for this region",
  capped: "only a sample came back, with nothing in reach",
  partly: "only partly checked",
  pending: "source on its way",
  not_published: "not published as GIS data",
  licence: "licence",
  failed: "the source didn't answer",
  no_check: "no standard check yet",
};

// On the edge within positional accuracy (js/relation.js; Rob, 12 Dec 2026): not on the site and not cleared.
// Said in whole metres, rounded up ("about 3 m": the band rests on defaults; the record keeps 2.9). The consultant
// (12 Dec): "along the site boundary" is what a report says, and the thing at the edge is named.
export const edgeMetres = (e) => Math.ceil(e.within_m - 1e-9);
export const edgeWords = (e) => `along the site boundary, within about ${edgeMetres(e)} m, so not clear whether on the site`;
const edgeCount = (e) => `${e.count} along the site boundary${e.names?.length ? ` (${e.names.join(", ")}${e.count > e.names.length ? " and others" : ""})` : ""}, within about ${edgeMetres(e)} m, so not clear whether on the site`;

// What a check's answer says, as values. kind: not_checked, value, classes, irz, inside, count.
// Whether a check that answered read only part of what it asks for, for a sentence that names such checks (the desk
// study's opening): some sources missing, or records its publisher holds only in part.
export function partlyRead(r = {}) { const st = statementOf(r); return !!(st.partly || st.partial || st.only_partial || st.maps); }

// What the old maps weren't read for (F127, invariant 4): the service lists, for each edition, the kinds nobody looked for
// on it and how much of the area was read. Said beside the answer, found or none, so a none from the six-inch maps never
// reads as a none from the later ones. An edition the library has no sheet of here isn't a gap in the reading: left out.
/** What a contamination linkage's source is and where it lies, for its line on the card (U28, F185; the consultant reviewer, 1 Jan).
 *  name, where: its nearest source and that one's distance words; more: how many others it rests on; area: a mapped risk area the
 *  site lies in ({ label, share }), which is never called "not mapped". Null words never stand in for "none". */
export function sourceWords({ name = "", where = "", more = 0, area = null } = {}) {
  const low = (t) => (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
  if (name) return `${name}${where ? ` ${where}` : ""}${more ? `, and ${more} more` : ""}`;
  if (area) return `${low(area.label)}, ${areaShare(area)}`;
  return "no source located";
}
export const areaShare = (a) => (a.share == null ? "on the site" : a.share >= 0.995 ? "all of the site" : `${shareWords(a.share)} of the site`);
export const kindList = (ks) => ks.map(kindWords).join("; ");
export function mapGapsOf(maps = []) {
  const rs = maps.map(readingOf).filter((x) => !x.no_sheet && (x.read !== "all" || x.not_for.length));
  return rs.length ? rs.sort((a, b) => (a.years < b.years ? -1 : a.years > b.years ? 1 : 0)) : null;
}
export function mapGapWords(gaps) {
  if (!gaps?.length) return "";
  const of = (xs) => `the ${xs.length === 1 ? "map" : "maps"} of ${andList([...new Set(xs.map((x) => x.years))])}`;
  const by = new Map(), out = [];
  for (const x of gaps) if (x.not_for.length) { const k = x.not_for.join("|"); by.set(k, [...(by.get(k) || []), x]); }
  for (const xs of by.values()) out.push(`On ${of(xs)} these kinds weren't looked for, so finding none there means not checked: ${kindList(xs[0].not_for)}`);
  const part = gaps.filter((x) => x.read === "part"), none = gaps.filter((x) => x.read === "none");
  if (part.length) out.push(`Only part of this area was read on ${of(part)}`);
  if (none.length) out.push(`Not read here: ${of(none)}`);
  return out.join(". ");
}

export function statementOf(r = {}) {
  const query = checkCompleteness(r.sources || []);
  const common = { id: r.id, label: r.label, must: !!r.must, topic: r.topic, state: r.state, ...(r.caveat ? { caveat: r.caveat } : {}), ...(query ? { query } : {}), ...(r.partly ? { partly: r.partly } : {}), ...(r.state !== "not_checked" && r.maps_read && mapGapsOf(r.maps_read) ? { maps: mapGapsOf(r.maps_read) } : {}) };
  if (r.state === "not_checked") {
    return { ...common, kind: "not_checked", reason: r.reason || null, why: r.why || REASONS[r.reason] || "no reason given", reach_km: r.reach_km ?? null,
      ...(r.sampled ? { sampled: r.sampled } : {}), ...(r.none_within_km != null ? { none_within_km: r.none_within_km } : {}), ...(r.partly ? { partly: r.partly } : {}) };
  }
  if (r.answer === "value_at_site") return { ...common, kind: "value", text: r.text || "read" };
  if (r.answer === "classes") {
    // A nearby class's distance from a sample is the sample's (8 Dec), unless a close-in answer came back whole that
    // far; a run before 8 Dec marks only a site it couldn't settle.
    // Per class (Fable: a class from a whole source isn't the sample's because another source was capped).
    const sampled = (c) => (r.near_sampled ? !!c.sampled && !(r.whole_within_km != null && c.nearest_km != null && c.nearest_km <= r.whole_within_km + 1e-9) : !!r.on_site_unclear);
    return { ...common, kind: "classes", search_area: !!r.search_area, reach_km: r.reach_km, none: r.state === "none", unclear: !!r.on_site_unclear, ...(r.on_edge ? { on_edge: r.on_edge } : {}), ...(r.whole_within_km != null ? { whole_within_km: r.whole_within_km } : {}),
      on: (r.classes || []).filter((c) => c.on_site).map((c) => ({ label: c.label, coverage: c.coverage || null })),
      near: (r.classes || []).filter((c) => !c.on_site).map((c) => ({ label: c.label, nearest_km: c.nearest_km, ...(sampled(c) ? { sampled: true } : {}) })) };
  }
  if (r.irz) return { ...common, kind: "irz", inside: !!r.inside, consult: r.inside ? r.irz.filter((x) => x.consult).map((x) => x.category.toLowerCase()) : [] };
  const reach = { reach_km: r.reach_km, reach_wanted_km: r.reach_wanted_km || null, search_area: !!r.search_area };
  if (r.answer === "inside") {
    return { ...common, ...reach, kind: "inside", inside: !!r.inside, ...(r.on_edge ? { on_edge: r.on_edge } : {}), next_to: r.next_to || null, zones: r.zones || 0, name: r.nearest?.name || null,
      around: !!r.nearest?.around, share: r.site_share == null || r.nearest?.around ? null : r.site_share, ...(r.policy?.length ? { policy: r.policy } : {}) };
  }
  return { ...common, ...reach, kind: "count", none: r.state === "none", ...(r.policy?.length ? { policy: r.policy } : {}), only_partial: !!r.only_partial, partial: r.partial || null,
    count: r.count, at_least: !!r.capped, ...(r.on_names ? { on_names: r.on_names } : {}), bands: r.bands || [], bands_imperial: r.bands_imperial || null, adjacent: r.adjacent || 0, ...(r.on_edge ? { on_edge: r.on_edge } : {}),
    around: r.around || 0, nearest: r.nearest || null, presence: r.presence || [],
    // A found check whose counted layers sent only a sample (a network beside it is present): the counted part isn't
    // checked, and says so (Fable, finished step; invariant 12).
    ...(r.sampled ? { sampled: r.sampled, reason: "capped", why: r.why || null } : {}), ...(r.none_within_km != null ? { none_within_km: r.none_within_km } : {}),
    ...(r.partly ? { partly: r.partly } : {}) };
}

// A network layer present (the statement step, Rob's wording of 7 Dec): "on the site (18% of it), and present out to
// 5 km. Natuurnetwerk Nederland is a network of parcels, so it isn't counted." / "none on the site; present within
// 5 km, nearest 1.2 km. …". short: the clause after a count ("also Natuurnetwerk Nederland present, nearest 0.4 km").
// km writes a measured distance, far how far something was looked for (a setting, so exact: js/units.js setDist).
function presenceWords(p, st, km, { short = false, units = "metric", far = setMetric } = {}) {
  const share = p.site_share != null ? ` (${p.at_least ? "at least " : ""}${p.site_share >= 0.995 ? "all" : shareWords(p.site_share)} of it)` : "";
  // From a sample, the nearest is the nearest that came back, not a backed nearest (invariant 12). A patch's distance
  // under its layer's precision reads "within 50 m" (Rob, 8 Dec).
  const nearKm = p.nearest_km > 0 ? distanceWords({ distance_km: p.nearest_km, precision_m: p.precision_m }, km) : "at the edge";
  const near = p.nearest_km != null ? `nearest${nearFromSample(p) ? " in the sample" : ""} ${nearKm}${p.nearest_name ? ` (${p.nearest_name})` : ""}` : "";
  // The bands it's present in (Rob, 8 Dec: present or absent per band, never "out to"); a run before 8 Dec has none.
  const bands = presentBands(p, units, st.reach_km, far);
  const sample = !p.at_least ? "" : p.whole_within_km != null ? `; beyond ${far(p.whole_within_km)} only a sample came back` : " in the sample that came back";
  // A counted network (building footprints, 22 Dec): how many on the site and in each band off it. The footprints are
  // of any use, so the sentence says what the count isn't.
  if (p.counted) {
    const least = p.at_least ? "at least " : "";
    const list = units === "imperial" && p.bands_imperial ? p.bands_imperial : p.bands || [];
    const off = list.filter((b) => b.count > 0).map((b) => `${least}${b.count.toLocaleString("en-GB")} at ${b.label}`);
    const offWords = andList(off);
    const where = st.search_area ? "in the search area" : "on the site";
    const on = p.on_site_count ? `${least}${p.on_site_count.toLocaleString("en-GB")} ${where}${share}` : `none ${where}${p.at_least && !p.site_clear ? " in the sample that came back" : ""}`;
    if (short) return `${p.name}: ${on}${offWords ? `; ${offWords}` : ""}`;
    const tail = `${p.name} ${p.why}, so this isn't a count of homes.`;
    const beyond = p.at_least ? "" : st.reach_km > 0 ? `none elsewhere within ${far(st.reach_km)}` : "";
    return `${on}; ${offWords || beyond}${!p.on_site_count && near ? `; ${near}` : ""}${sample}. ${tail}`.replace("; .", ".");
  }
  if (short) {
    if (p.on_site) return `${p.name} on the site${share}`;
    if (p.on_edge && !st.search_area) return `${p.name} ${edgeWords(p.on_edge)}`;
    if (bands) return `${p.name} present ${bands}${sample}${near ? `, ${near}` : ""}`;
    return `${p.name} present${p.at_least ? " (only a sample came back)" : ""}${near ? `, ${near}` : ""}`;
  }
  const are = /^[^(,]*\b(areas|zones|sites|parcels|patches)\b/i.test(p.name) ? "are" : "is";
  const why = `${p.name} ${p.why.replace(/^is /, `${are} `)}, so ${are === "are" ? "they aren't" : "it isn't"} counted.`;
  const reach = st.reach_km > 0 ? far(st.reach_km) : null;
  const onSite = st.search_area ? "in the search area" : "on the site";
  if (Array.isArray(p.bands) && !p.bands.length && p.on_site) {
    // On the site and nowhere else in reach: an absence only where the answer was whole that far.
    return `${onSite}${share}; ${p.at_least && !(p.whole_within_km >= st.reach_km - 1e-9) ? "elsewhere, none in the sample that came back" : `not present elsewhere within ${reach}`}. ${why}`;
  }
  const edge = p.on_edge && !st.search_area ? `${edgeWords(p.on_edge)}; ` : "";
  if (edge && !p.on_site) return `${edge}present ${bands || (reach ? `within ${reach}` : "")}${sample}${near ? `; ${near}` : ""}. ${why}`;
  if (bands) {
    if (p.on_site) return `${onSite}${share}; also present ${bands}${sample}. ${why}`;
    return `none ${onSite}${p.at_least && !p.site_clear ? " in the sample that came back" : ""}; present ${bands}${sample}${near ? `; ${near}` : ""}. ${why}`;
  }
  if (p.on_site) return `${onSite}${share}${reach && p.off_site ? `, and present out to ${reach}` : ""}. ${why}`;
  return `none ${onSite}${p.at_least && !p.site_clear ? " in the sample that came back" : ""}; present${reach ? ` within ${reach}` : ""}${near ? `, ${near}` : ""}. ${why}`;
}

// The bands a network is present in, in the reader's units: "at 0–100 m, 250–500 m and 1–2 km", or "in every band out
// to 2 km" when there's no gap (the consultant, 8 Dec). Null for a run before 8 Dec (no bands recorded) or none.
function presentBands(p, units = "metric", reachKm = null, km = setMetric) {
  const list = units === "imperial" && p.bands_imperial ? p.bands_imperial : p.bands;
  if (!list?.length) return null;
  if (p.bands_of && p.bands.length === p.bands_of && p.bands.length > 2 && reachKm) return `in every band out to ${km(reachKm)}`;
  const words = list.map((b) => (units === "metric" || list === p.bands_imperial ? b.label : bandLabel(b.from_km, b.to_km, units)));
  return `at ${andList(words)}`;
}
// Whether a network's nearest is the sample's: not when a close-in answer came back whole out past it (invariant 12).
const nearFromSample = (p) => !!p.at_least && !(p.whole_within_km != null && p.nearest_km != null && p.nearest_km <= p.whole_within_km + 1e-9);

// The nearest a check stands for: its counted nearest, or a network layer's when that's nearer (on the site, 0). For
// the readers that class a flag by distance (js/ntrrun.js checkKm, js/relevance.js).
export function nearestOf(c = {}) {
  const n = c.nearest || null;
  const ps = (c.presence || []).map((p) => ({ name: p.name, distance_km: p.on_site ? 0 : p.nearest_km, ...(p.precision_m ? { precision_m: p.precision_m } : {}), ...(p.on_site ? { relation: "crosses", ...(p.site_share != null ? { site_share: p.site_share } : {}) } : {}) }))
    .filter((p) => p.distance_km != null).sort((a, b) => a.distance_km - b.distance_km);
  if (!ps.length) return n;
  if (!n || n.around) return n?.around ? n : ps[0];
  return ps[0].distance_km < n.distance_km ? ps[0] : n;
}

// Why a sample isn't a none, from the check's values (sampled, none_within_km, reach_km), in the reader's units.
// The record also keeps these words in metric (why), for readers of old runs.
export function sampledWords(sampled, closeKm = null, reachKm = null, km = setMetric) {
  const first = sampled.more ? `${sampled.dataset} and ${sampled.more} more` : sampled.dataset;
  const lim = sampled.limit ? ` (its first ${sampled.limit})` : "";
  // Asked again close in and whole there (Rob, 8 Dec): say how far Tobler could see, then why it isn't a none.
  // Worded as a consultant would (review, 8 Dec): what's confirmed, then the band that isn't.
  // The wide question failed and only the close-in one answered (Rob, 10 Dec ~07:22: "the wording is reasonable").
  if (sampled.failed_beyond) return closeKm != null
    ? `none within ${km(closeKm)} (complete data); beyond that${reachKm != null ? `, out to ${km(reachKm)},` : ""} ${first} didn't answer`
    : `${first} didn't answer for the full reach, and asked closer in it sent only part, with nothing within reach, so this isn't a clear none`;
  if (closeKm != null) return `none within ${km(closeKm)} (complete data); ${reachKm != null ? `from ${km(closeKm)} to ${km(reachKm)}` : `beyond ${km(closeKm)}`} ${first} sent only part of what it holds${lim}, so that band isn't a clear none`;
  return sampled.partial
    ? `${first} was only partly read, and nothing within reach was in the part that was, so this isn't a clear none`
    : `${first} sent back only part of what it holds here${lim}, and none of that part is within reach, so this isn't a clear none`;
}

// Why a check wasn't checked, in the reader's units: a sample's words from its values; any other reason as stored,
// its distances put in the reader's units (old runs keep metric words in why).
export function whyOf(st, { units = "metric", both = false } = {}) {
  const far = units === "metric" ? setMetric : both ? (v) => setBoth(v, units) : (v) => setDist(v, units);
  if (st.sampled) return sampledWords(st.sampled, st.none_within_km ?? null, st.reach_km ?? null, far);
  return units === "metric" ? st.why : localise(st.why);
}

// One line per check: the card, the checks view, the report body, the data pack's result, the analyst and MCP.
// units: the reader's ("metric" by default, as the record and the sealed judge read it); both: each distance in the
// reader's units with the metric value beside it, for the conversation agent (it quotes, never converts); nearest:
// false leaves the nearest out (the analyst's baseline line lists its own).
// How much of the site a class covers: "all of it", "18%", "under 1%".
const coverWords = (v) => (v >= 0.995 ? "all of it" : shareWords(v));
export { kmMetric };
// caveat: true adds the check's caveat to the line, for readers that don't show the card's caveats block (the data
// pack's result, the analyst's checks block, MCP); the card and report show it once, in that block.
export function line(st, { caveat = false, ...opts } = {}) {
  const said = lineOnly(st, opts), text = st.maps ? `${said.replace(/\.$/, "")}. ${mapGapWords(st.maps)}` : said;
  if (!caveat || !st.caveat || st.kind === "not_checked") return text;
  return `${text.replace(/\.$/, "")}. ${st.caveat}`;
}
function lineOnly(st, { nearest: withNearest = true, units = "metric", both = false } = {}) {
  const km = units === "metric" ? kmMetric : both ? (v) => distBoth(v, units) : (v) => uDist(v, units);
  const far = units === "metric" ? setMetric : both ? (v) => setBoth(v, units) : (v) => setDist(v, units);
  // A sample asked again close in and whole there (Rob, 8 Dec ~17:50: no new state): "not checked beyond 100 m: none
  // within 100 m (complete data); …". Still not checked: a must topic can't be called clear on it.
  if (st.kind === "not_checked") return `not checked${st.sampled && st.none_within_km != null ? ` beyond ${far(st.none_within_km)}` : ""}: ${whyOf(st, { units, both })}`;
  if (st.kind === "value") return st.text;
  if (st.kind === "classes") {
    const where = st.search_area ? "in the search area" : "on the site";
    if (st.none) return `none ${st.reach_km > 0 ? `within ${far(st.reach_km)}` : where}`;
    const on = st.on.map((c) => `${c.label}${c.coverage ? ` (${coverWords(c.coverage)})` : ""}`);
    // A sampled class on the site (the consultant, 8 Dec): "not checked", not "not clear"; nearby distances from the
    // sample say so. The check's state is unchanged: it found classes nearby.
    const allSampled = st.near.length && st.near.every((c) => c.sampled);
    const near = st.near.map((c) => `${c.label} ${c.nearest_km > 0 ? `at ${km(c.nearest_km)}` : "at the edge"}${c.sampled && !allSampled ? " (in the sample)" : ""}`);
    return [on.length ? `${where}: ${on.join(", ")}` : st.on_edge ? `${where}: not clear (${(st.on_edge.labels || []).join(", ") || "a class"} ${edgeWords(st.on_edge)})` : st.unclear ? `${where}: not checked (only a sample came back)` : `none ${where}`, near.length ? `nearby${allSampled ? " in the sample" : ""}: ${near.join(", ")}` : null].filter(Boolean).join("; ");
  }
  if (st.kind === "irz") {
    if (!st.inside) return "the site isn't in a risk zone";
    return st.consult.length ? `inside a risk zone; consult Natural England for: ${st.consult.join(", ")}` : "inside a risk zone; no consultation needed for this kind of development";
  }
  const where = st.reach_km === 0 ? `inside or touching the ${st.search_area ? "search area" : "site"}` : `within ${far(st.reach_km)}${st.reach_wanted_km ? ` (of ${far(st.reach_wanted_km)}: the tools fetch to ${far(st.reach_km)})` : ""}`;
  if (st.kind === "inside") {
    // A none from policy, not from a layer (Green Belt in Wales and Northern Ireland): the policy's own words.
    if (!st.inside && st.policy?.length) return st.policy.join("; ");
    if (!st.inside && st.on_edge) return `not clear: ${st.on_edge.name || "a zone"} runs along the site boundary, within about ${edgeMetres(st.on_edge)} m, so not clear whether the ${st.search_area ? "search area" : "site"} is inside it`;
    if (!st.inside) return `the site isn't inside one${st.next_to ? ` (${st.next_to.name} is next to it, ${st.next_to.distance_km > 0 ? km(st.next_to.distance_km) : "touching its edge"})` : ""}`;
    const share = st.share == null ? "" : st.share >= 0.995 ? ", all of it" : st.share >= 0.01 ? `, about ${shareWords(st.share)} of it` : ", under 1% of it";
    return `the ${st.search_area ? "search area" : "site"} is inside ${st.zones > 1 ? `${st.zones} zones, among them ${st.name || "one"}` : st.name || "one"}${st.around ? " (a wide area it lies within)" : ""}${share}`;
  }
  // Network layers present: alone, Rob's sentence; beside a count, a clause after it.
  if (st.presence?.length && !st.count) {
    // The counted layers' own answer, after the network's: a sample or partial records are never a quiet none.
    const rest = st.sampled ? ` Other sites: not checked${st.none_within_km != null ? ` beyond ${far(st.none_within_km)}` : ""}: ${whyOf(st, { units, both })}.`
      : st.partly ? ` Other sites: not checked (${st.partly}).`
      : st.partial ? ` Other sites: none found in the records read (partial records: ${st.partial}).` : "";
    return `${st.presence.map((p) => presenceWords(p, st, km, { units, far })).join(" ")}${rest}`;
  }
  const also = st.presence?.length ? `; also ${st.presence.map((p) => presenceWords(p, st, km, { short: true, units, far })).join("; also ")}` : "";
  // A none from policy (14 Dec: national sites in the Netherlands): nothing of the kind is designated here, said in the
  // policy's own words rather than as a search that came back empty.
  if (st.none && st.policy?.length) return `none: ${st.policy.join("; ")}`;
  if (st.none) return st.only_partial ? `none found ${where} in the records read (${st.partial}); the records are partial, so this isn't a clear answer` : `none found ${where}${st.partial ? ` (partial records: ${st.partial})` : ""}`;
  const onSite = st.search_area ? "in the search area" : "on site";
  // Bands in the reader's units: the imperial ladder's own where the run counted it; an older run's metric bands
  // with their words converted otherwise.
  const bands = units === "imperial" && st.bands_imperial ? st.bands_imperial : st.bands;
  const bandWords = (b) => (units === "metric" || bands === st.bands_imperial ? b.label : bandLabel(b.from_km, b.to_km, units));
  // The first band says what's next to the site, and what's at its edge within positional accuracy (not clear).
  const edgeNote = st.on_edge && !st.search_area ? edgeCount(st.on_edge) : "";
  const firstNote = [st.adjacent ? `${st.adjacent} next to the site` : "", edgeNote].filter(Boolean).join("; ");
  const bits = bands.filter((b) => b.count).map((b) => `${b.count} ${b.from_km == null ? onSite : `at ${bandWords(b)}`}${b.from_km === 0 && firstNote ? ` (${firstNote})` : ""}`);
  const n = st.nearest;
  const words = !st.search_area && n && whereWords(n, km);
  const nearest = withNearest && n ? `; nearest ${n.name}${n.around ? " (around the site)" : words ? ` (${words})` : n.distance_km > 0 ? `, ${distanceWords(n, km)}` : ` (${onSite})`}` : "";
  if (st.around) bits.push(`${st.around} around the site`);
  return `${st.count}${st.at_least ? "+" : ""} ${where}${bits.length ? ` (${bits.join(", ")})` : ""}${nearest}${also}`;
}

// Report page one: on the site, around the site by band, not checked. Every line from the run's checks, never the
// analyst; km: the page's distance formatter (units are for display); units: for band words. Page one carries the
// card's qualifiers (the statement step: it dropped "at least", partial records and "not clear").
// The features an on-site count holds, by name (the consultant, 12 Dec): ": A, B and 2 unnamed". Runs from before
// 12 Dec have no on_names and keep "among them" their nearest.
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
function onNames(st) {
  const o = st.on_names;
  if (!o || !(o.names?.length)) return "";
  const parts = [...o.names, ...(o.more ? [`${NUM[o.more] || o.more} more named`] : []), ...(o.unnamed ? [`${NUM[o.unnamed] || o.unnamed} unnamed`] : [])];
  return `: ${andList(parts)}`;
}

export function pageOneOf(run, { km = (v) => `${v} km`, units = "metric" } = {}) {
  const far = (v) => setDist(v, units);
  const checks = Array.isArray(run?.checks) ? run.checks : [];
  const onSite = [], bands = new Map(), notChecked = [];
  let nothing = 0;
  const into = (from, to, item) => {
    const k = `${from}|${to}`;
    if (!bands.has(k)) bands.set(k, { band: bandLabel(from, to, units), from_km: from, to_km: to, items: [] });
    // One line per check per band: two classes of one check in the same band share it (page 1 is short).
    const same = bands.get(k).items.find((x) => x.label === item.label);
    if (same) { same.line += `; ${item.line}`; same.nearest_km = Math.min(same.nearest_km, item.nearest_km); }
    else bands.get(k).items.push(item);
  };
  // The ladder band a distance falls in, from a check's own bands where it has them, else the run's ladder.
  const ladder = run?.reach?.ladder?.length ? run.reach.ladder : [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 50];
  const bandOf = (d) => { let from = 0; for (const to of ladder) { if (d <= to + 1e-9) return [from, to]; from = to; } return [from, ladder.at(-1)]; };
  const pageWhy = (st) => whyOf(st, { units });
  for (const c of checks) {
    const st = statementOf(c);
    const base = { topic: c.topic, label: c.label };
    if (st.kind === "not_checked") { notChecked.push({ ...base, why: `${st.sampled && st.none_within_km != null ? `beyond ${far(st.none_within_km)}: ` : ""}${pageWhy(st)}`, must: st.must }); continue; }
    if (st.state === "none") { nothing++; continue; }
    if (st.kind === "value") { if (c.text) onSite.push({ ...base, line: st.text }); continue; }
    if (st.kind === "irz") { if (st.inside) onSite.push({ ...base, line: line(st, { units }) }); continue; }
    if (st.kind === "classes") {
      if (st.on.length) onSite.push({ ...base, line: st.on.map((x) => `${x.label}${x.coverage ? ` (${coverWords(x.coverage)})` : ""}`).join(", ") });
      // Rob (8 Dec): it reads "not checked" on the site, and is listed under not checked for the site, though its state
      // stays found (the gap summary counts states, so it can say one fewer).
      else if (st.on_edge) onSite.push({ ...base, line: `not clear: ${(st.on_edge.labels || []).join(", ") || "a class"} ${edgeWords(st.on_edge)}` });
      else if (st.unclear) { onSite.push({ ...base, line: "not checked (only a sample came back)" }); notChecked.push({ ...base, why: "on the site: only a sample came back", must: st.must }); }
      for (const x of st.near.filter((y) => y.nearest_km != null)) into(...bandOf(x.nearest_km), { ...base, line: `${x.label}, ${x.nearest_km > 0 ? km(x.nearest_km) : "at the edge"}${x.sampled ? " (in the sample)" : ""}`, nearest_km: x.nearest_km });
      continue;
    }
    if (st.kind === "inside") {
      if (st.inside) onSite.push({ ...base, line: `inside ${st.zones > 1 ? `${st.zones} zones, among them ${st.name || "one"}` : st.name || "one"}${st.share == null ? "" : ` (${st.share >= 0.995 ? "all of it" : st.share >= 0.01 ? `about ${shareWords(st.share)}` : "under 1%"} of the site)`}` });
      else if (st.on_edge) onSite.push({ ...base, line: lineOnly(st, { units, nearest: false }) });
      else if (st.next_to?.distance_km > 0) into(...bandOf(st.next_to.distance_km), { ...base, line: `${st.next_to.name}, ${km(st.next_to.distance_km)}`, nearest_km: st.next_to.distance_km });
      continue;
    }
    // Counts by band: the on-site band goes on the site; each other band with something in it, under that band. A
    // capped count is a floor ("at least"); partial records say so once, on the check's first line.
    const n = st.nearest;
    const floor = st.at_least ? "at least " : "";
    let tail = st.partial ? ` (partial records: ${st.partial})` : "";
    const take = () => { const t = tail; tail = ""; return t; };
    const onBand = st.bands.find((b) => b.from_km == null);
    if (onBand?.count) onSite.push({ ...base, line: `${floor}${onBand.count} on or crossing the site${onNames(st) || (n && isOnSite(n) && !n.around ? `, among them ${n.name}` : "")}${take()}` });
    for (const b of st.bands.filter((x) => x.from_km != null && x.count)) {
      const has = n && n.distance_km > 0 && n.distance_km > b.from_km - 1e-9 && n.distance_km <= b.to_km + 1e-9;
      into(b.from_km, b.to_km, { ...base, line: `${floor}${b.count}${has ? `, nearest ${n.name} ${n.precision_m && n.distance_km * 1000 < n.precision_m ? distanceWords(n, km) : `at ${km(n.distance_km)}`}` : ""}${b.from_km === 0 && st.adjacent ? ` (${st.adjacent} next to the site)` : ""}${take()}`, nearest_km: has ? n.distance_km : b.to_km });
    }
    if (st.around) onSite.push({ ...base, line: `${st.around} around the site (a wide area it lies within)` });
    if (st.on_edge && !st.search_area) onSite.push({ ...base, line: `not clear: ${edgeCount(st.on_edge)}` });
    // A network layer present: on the site with its share, or "present" in its nearest's band (Rob, 7 Dec).
    for (const p of st.presence) {
      if (p.on_site || (p.on_edge && !st.search_area)) onSite.push({ ...base, line: presenceWords(p, st, km, { short: true, units, far }) });
      const nearW = p.nearest_km > 0 ? distanceWords({ distance_km: p.nearest_km, precision_m: p.precision_m }, km) : "at the edge";
      const beyondClose = (b) => p.at_least && (p.whole_within_km == null || b.from_km >= p.whole_within_km - 1e-9);
      // Present in every band it's in (Rob, 8 Dec), its nearest in the nearest's band; a run before 8 Dec, the nearest's.
      if (p.bands?.length) {
        for (const b of p.bands) {
          const has = p.nearest_km != null && p.nearest_km > b.from_km - 1e-9 && p.nearest_km <= b.to_km + 1e-9;
          into(b.from_km, b.to_km, { ...base, line: `present${beyondClose(b) ? " (only a sample came back)" : ""}: ${p.name}${has ? `, nearest${nearFromSample(p) ? " in the sample" : ""} ${nearW}` : ""}`, nearest_km: has ? p.nearest_km : b.to_km });
        }
      } else if (!p.on_site && p.nearest_km != null) into(...bandOf(p.nearest_km), { ...base, line: `present${p.at_least ? " (only a sample came back)" : ""}: ${p.name}, nearest${p.at_least ? " in the sample" : ""} ${nearW}`, nearest_km: p.nearest_km });
    }
    // The counted layers sent only a sample (a network beside them is present): they're in the not-checked list too.
    if (st.sampled) notChecked.push({ ...base, why: `${st.none_within_km != null ? `beyond ${far(st.none_within_km)}: ` : ""}${pageWhy(st)}`, must: st.must });
    else if (st.partly && !st.count && st.presence.length) notChecked.push({ ...base, why: st.partly, must: st.must });
  }
  const around = [...bands.values()].sort((a, b) => a.from_km - b.from_km || a.to_km - b.to_km)
    .map((b) => ({ ...b, items: b.items.sort((x, y) => x.nearest_km - y.nearest_km || x.label.localeCompare(y.label)) }));
  return { onSite, around, notChecked, nothing };
}

// The data pack's columns for a check (js/datapack.js): the count and whether it's exact or a floor, the nearest, and
// the qualifiers a reader of the table needs beside the number.
export function cellsOf(st) {
  const q = [];
  if (st.at_least) q.push("at least: only a sample came back");
  if (st.partial) q.push(`partial records: ${st.partial}`);
  if (st.unclear) q.push("on the site: not checked (only a sample came back)");
  if (st.kind === "classes" && st.near?.some((c) => c.sampled)) q.push("nearby distances from the sample");
  if (st.partly) q.push(`partly checked: ${st.partly}`);
  if (st.maps) q.push(mapGapWords(st.maps));
  if (st.kind === "count" && st.sampled) q.push(`counted layers not checked: ${whyOf(st)}`);
  for (const p of st.presence || []) {
    const where = p.on_site ? `on the site${p.site_share != null ? `, ${p.at_least ? "at least " : ""}${shareWords(p.site_share)} of it` : ""}`
      : p.nearest_km != null ? `nearest${nearFromSample(p) ? " in the sample" : ""} ${distanceWords({ distance_km: p.nearest_km, precision_m: p.precision_m }, kmMetric)}` : "around the site";
    const bw = presentBands(p, "metric", st.reach_km);
    q.push(`${p.name} present (not counted: ${p.why.replace(/^is /, "")})${p.at_least ? " (only a sample came back)" : ""}: ${where}${bw ? `; present ${bw}` : ""}`);
  }
  // Which bands each network is present in, as its own column (Rob, 8 Dec: a text column, filterable in QGIS).
  const presentIn = (st.presence || []).map((p) => (p.bands?.length ? `${st.presence.length > 1 ? `${p.name}: ` : ""}${p.bands.map((b) => b.label).join("; ")}` : "")).filter(Boolean).join(" | ");
  // A check answered by a network alone has no count: blank, not "0, exact". Its nearest is the network's.
  const counted = st.kind === "count" && st.count != null && !(st.count === 0 && st.presence?.length);
  const n = st.kind === "count" ? nearestOf({ nearest: st.nearest, presence: st.presence }) : st.nearest;
  return { count: counted ? st.count : st.kind === "classes" ? (st.on.length + st.near.length) || null : null,
    count_is: counted ? (st.at_least ? "at least" : "exact") : "",
    nearest: n?.name || "", nearest_km: n?.distance_km ?? null, qualifiers: q.join("; "), present_in_bands: presentIn,
    // The query's qualifiers as columns (8 Dec), so they filter in QGIS; blank for a run before them.
    query_completeness: st.query?.completeness || "", query_reason: st.query?.reason || "", service_limit: st.query?.limit ?? null,
    whole_within_m: ((km) => (km != null ? Math.round(km * 1000) : null))(st.none_within_km ?? st.whole_within_km ?? st.presence?.find((p) => p.whole_within_km != null)?.whole_within_km ?? null) };
}

// Whether two runs' checks give the same answer, as values (the words can change between versions: a re-run's diff
// must not show a rewording as a change). The reason's words are left out; what it rests on (sampled, how far whole)
// is kept.
export function sameAnswer(a, b) {
  const val = (c) => { const { why, label, id, topic, must, caveat, query, maps, ...v } = statementOf(c); return v; };
  const x = val(a), y = val(b);
  // A network's bands (8 Dec) and its precision: a run before them isn't changed by not having them.
  const strip = (v, w) => {
    if (v.presence?.length) v.presence = v.presence.map((p, i) => { const o = w.presence?.[i] || {}; const q = { ...p }; for (const k of ["bands", "bands_imperial", "bands_of", "precision_m", "whole_within_km"]) if (!(k in o)) delete q[k]; return q; });
    if (v.nearest?.precision_m && !w.nearest?.precision_m) { const { precision_m, ...n } = v.nearest; v.nearest = n; }
    if (v.near && w.near && !w.near.some((c) => c.sampled) !== !v.near.some((c) => c.sampled)) { v.near = v.near.map(({ sampled, ...c }) => c); w.near = w.near.map(({ sampled, ...c }) => c); }
  };
  strip(x, y); strip(y, x);
  // A field only one record has (an older run before sampled or presence) isn't a change.
  const keys = Object.keys(x).filter((k) => k in y && (x[k] != null) === (y[k] != null));
  if (keys.some((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]))) return line(statementOf(a)) === line(statementOf(b));
  return true;
}

// The sources list's line for one layer read: the query's word (js/query.js layerRead) with the sentence a person reads
// (H7, 14 Dec 2026: these words were written in js/query.js). Words unchanged by the move.
export function readWhy(r = {}) {
  const k = r.none_within_km;
  if (r.because === "no_data") return `No data from ${r.authorities.join(", ")} in this layer.`;
  if (r.because === "wide_failed") return k != null ? `None within ${setMetric(k)} (complete data); beyond that the service didn't answer.` : "The service didn't answer for the full reach, and asked closer in it sent only part, so this isn't a clear none.";
  if (r.because === "capped") return k != null ? `None within ${setMetric(k)} (complete data); beyond that only a sample came back.` : `${r.capped} None of what came back is within reach, so this isn't a clear none.`;
  return r.why;
}
export function layerReadResult(out = {}) {
  const { because, authorities, capped, none_within_km, ...r } = layerRead(out);
  const why = readWhy({ because, authorities, capped, none_within_km, ...r });
  return { ...r, ...(why ? { why } : {}) };
}

// The analyst's line for one check (the sealed judge's brief; H7, 15 Dec 2026: written in js/ntrrun.js until now). The
// card's line without its nearest, then the entities the check counted by name (nearest first, three at most), what
// was only partly checked, and every source the check read. counted: [{ name, more_parts, parts_are }, …] from the
// run's entities; nameOf: the run's way of naming one for the analyst (evidence id, name, distance). Words unchanged by
// the move.
export function analystLine(r = {}, { counted = [], nameOf = (f) => f.name } = {}) {
  const st = statementOf(r);
  const parts = (f) => (f.more_parts && f.parts_are === "labels" ? ` (one place, labelled ${f.more_parts + 1} times on these maps; this is the nearest)` : f.more_parts ? ` (${f.parts_are === "pieces" ? "one line" : "one site"} in ${f.more_parts + 1}${st.at_least ? " or more" : ""} ${f.parts_are === "pieces" ? "pieces" : "parts"}; this is the nearest)` : "");
  const near = r.state === "found" && r.answer === "count_by_band" ? counted.map((f) => `${nameOf(f)}${parts(f)}`).slice(0, 3) : [];
  // Every source the check used (a UK check may read four nations' layers and JNCC's), titles only.
  const srcs = (r.sources?.length ? r.sources : r.source ? [r.source] : []).filter((x) => x.dataset);
  const src = r.answer === "value_at_site" && r.state === "found" ? "" : srcs.length ? ` [${srcs.map((x) => `${x.dataset}${x.state === "not_checked" ? ": not checked" : ""}`).join("; ")}]` : "";
  return `- [${r.id}] ${r.label}${r.must ? " (must)" : ""}: ${line(st, { nearest: !near.length, caveat: true })}${near.length ? `; nearest ${near.join("; ")}` : ""}${st.partly ? ` (partly: ${st.partly})` : ""}${src}`;
}

// What a layer the person brought in held, as values (js/ntrrun.js fetchBroughtIn keeps these on the record's
// brought_in; H7, 15 Dec 2026). From the get_data reply's own word (js/query.js layerRead), so a sample with nothing in
// reach is "not checked", never "none", and a sample with something is "at least" (invariant 12).
// wholeKm: how far a capped reply was asked again close in and came back whole, if it was.
export function broughtRead(out = {}, wholeKm = null) {
  if (out.not_checked) return { not_checked: String(out.not_checked).split(/(?<=\.)\s/)[0].slice(0, 160) };
  const count = out.within_distance ?? 0;
  const rd = layerRead(out);
  if (rd.result === "not checked") {
    // The close-in distance is read by readWhy as none_within_km, the statement's name for it.
    const { result, why, ...because } = rd;
    return { count, unread: because };
  }
  return { count, ...(count && out.capped ? { at_least: true, ...(wholeKm != null ? { whole_within_km: wholeKm } : {}) } : {}) };
}

// The analyst's line for a layer the person brought in (H7: through the statement, so "at least" and "not checked"
// read as they do for checks). near: [{ label, distance_km }] nearest first, from the run's evidence. Unchanged words
// for a whole answer: "N within R km; nearest …" and "none within R km".
export function broughtLine(b = {}, near = []) {
  const head = `- ${b.dataset} (${b.publisher || "publisher not stated"}), for ${String(b.for || "").toLowerCase()}: `;
  const reach = b.within_km;
  if (b.not_checked) return `${head}not checked (${b.not_checked})`;
  if (b.unread) return `${head}not checked: ${readWhy(b.unread).replace(/\.$/, "")}`;
  if (!b.count) return `${head}none within ${reach} km`;
  if (!b.at_least) return `${head}${b.count} within ${reach} km; nearest ${near.map((n) => n.label).join("; ")}`;
  // A sample: its nearest is the nearest that came back, unless the close-in answer was whole out past it.
  const w = b.whole_within_km;
  const backed = w != null && near.length && near[0].distance_km <= w + 1e-9;
  return `${head}${b.count}+ within ${reach} km (only a sample came back${w != null ? `; whole within ${setMetric(w)}` : ""}); nearest${backed ? "" : " in the sample"} ${near.map((n) => n.label).join("; ")}`;
}

// ---- a check's count and share as numbers, for holding the AI review's words against (js/saidcheck.js, V3, 22 Dec) ----
// A check read as a network (buildings: one row for them all) keeps its counts beside that row, in presence; its own
// count and bands are of other rows, and read 0. One that isn't counted (residential land, in patches) has no count.
export function countOf(c) {
  const whole = !c.capped;
  if (!c.presence?.length) return { count: c.count, bands: c.bands, reach_km: c.reach_km, whole };
  const p = c.presence.length === 1 && !(c.count > 0) ? c.presence[0] : null;
  if (!p?.counted || !Number.isFinite(p.on_site_count) || !Number.isFinite(p.off_site_count)) return { count: null, bands: null, reach_km: c.reach_km, whole: false };
  return { count: p.on_site_count + p.off_site_count, bands: [{ count: p.on_site_count }, ...(p.bands || [])], reach_km: c.reach_km, whole: whole && !p.at_least };
}

// The record's count for a check: in all, on the site, or out to a distance that is one of its bands' ends (or past
// its reach). null: the record can't say.
export function countWithin(check, { on = false, km = null } = {}) {
  const c = countOf(check);
  const bands = Array.isArray(c.bands) ? c.bands : null;
  if (!on && km == null) return Number.isFinite(c.count) ? c.count : null;
  if (!bands) return null;
  const onSite = bands.filter((b) => b.to_km == null).reduce((n, b) => n + b.count, 0);
  if (on) return onSite;
  const far = bands.filter((b) => b.to_km != null);
  if (km >= (c.reach_km ?? Infinity) - 1e-9) return Math.abs(km - c.reach_km) < 1e-9 ? Number.isFinite(c.count) ? c.count : null : null;
  if (!far.some((b) => Math.abs(b.to_km - km) < 1e-9)) return null;
  return onSite + far.filter((b) => b.to_km <= km + 1e-9).reduce((n, b) => n + b.count, 0);
}


// The share of the site a check's finds cover, 0 to 1: a zone's or a class's own where the check has it, else the sum of
// what lies on the site (at most all of it). null where any part of it isn't known.
export function shareOnSite(c) {
  if (Number.isFinite(c.site_share)) return c.site_share;
  if (Array.isArray(c.classes)) {
    const on = c.classes.filter((k) => k.on_site);
    if (!on.length || on.some((k) => !Number.isFinite(k.coverage))) return null;
    return Math.min(1, on.reduce((n, k) => n + k.coverage, 0));
  }
  if (c.capped || c.on_site_unclear) return null;
  const on = (c.features || []).filter((f) => f.around || meetsSite(f));
  if (!on.length) return null;
  // A wide area round the site carries no share. Since F111 (26 Dec) it holds all of the site; in an older record it may not.
  if (on.some((f) => f.around)) return null;
  if (on.some((f) => !Number.isFinite(f.site_share))) return null;
  return Math.min(1, on.reduce((n, f) => n + f.site_share, 0));
}
