// Checks (plan item 1): which checks apply to a site, how far each looks, and how each answer is read, all from
// catalogue/config/checks.json. A check is a measurement, not a judgement: it comes back as found, none found, or not checked
// with the reason, and the analyst judges what it means. Pure (no DOM, no fetching), so the run, the card, the report
// and the tests share it. The run (js/ntrrun.js) does the fetching with the existing tools and hands the outputs here.

import { sampledAnswers, sampledOf, completeWithinKm, completenessOf, positionsOf } from "./query.js";
import { LADDER, bandLabel, ladderFor, mustAt, withinReach } from "./reach.js";
import { localise } from "./units.js";
import { isOnSite, isOnEdge, relationPart as relOf, entityRelation, zonesAtSite, partDistancesKm, ADJACENT_KM, meetsSite } from "./relation.js";
import { filterKeeps } from "./layerfilter.js";
import { REASONS, statementOf, line as statementLine, sampledWords, sameAnswer } from "./statement.js";
import { groupEntities, labelGroups, normCode, strandsOf, multiLineOf } from "./identity.js";
import * as M from "./measure.js";
import { clipWords } from "./clipwords.js";

export const STATES = { found: "found", none: "none found", not_checked: "not checked" };
// Why a check wasn't checked: the statement's (js/statement.js), kept here for callers.
export { REASONS };

const overlaps = (a, b) => !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);

// The bands inside a reach: the ladder's edges up to the reach, closed at the reach itself (js/reach.js LADDER).
export function bandsFor(edges = LADDER, reachKm) {
  if (!(reachKm > 0)) return [];
  const out = (edges || LADDER).filter((e) => e < reachKm - 1e-9);
  out.push(reachKm);
  return out;
}
export { bandLabel };

// The site as the checks see it. bbox: the footprint's box; countries: from js/reference.js describe (empty
// offshore); offshore; sea: offshore or the coast within reach (today's rule in js/ntrrun.js).
const COAST_SLACK_KM = 1;
function settingFits(setting, site, reach = 0) {
  if (setting === "land") return !site.offshore;
  // On land, or at sea with the coast within the check's reach (designated landscapes and heritage seen from offshore).
  if (setting === "land_or_coast") return !site.offshore || (site.coast_km != null && site.coast_km <= (reach || 0));
  if (setting === "offshore") return !!site.offshore;
  // At sea, or on land with the sea within the check's own reach: a subsea pipeline 2 km out can't be within 2 km of a
  // site 5 km inland (26 Nov: coastal land sites listed sea checks as not checked). The coastline is Natural Earth's,
  // good to about a kilometre, so 1 km of slack (more checks, never fewer). A value check has no reach: the run's rule.
  if (setting === "sea") return !!site.offshore || (reach == null ? !!site.sea : site.coast_km != null && site.coast_km <= reach + COAST_SLACK_KM);
  return true;
}
// A box grown by km on every side: what a check's reach can touch.
export function growBox([w, so, e, n], km = 0) {
  return M.boxKm([w, so, e, n], km); // on the ellipsoid, never short (js/measure.js)
}
// where_any: several boxes, any of which will do (Native Land's two mapped continents).
const inAny = (boxes, box) => !boxes || boxes.some((b) => overlaps(b, box));

// UK nations and councils (in: [areas]) are matched on their real outlines, not boxes (invariant 2): site.areas holds
// the distance in km from the site's footprint to each area near it (js/ukareas.js areasNear). The outlines are
// simplified to within 100 m, so a site within that of an area counts as touching it. site.areas null: the outlines
// couldn't be loaded, and every area counts (more layers asked, never fewer).
export const SLACK_KM = 0.1;
export function touches(names = [], areas, reachKm = 0) {
  if (!areas) return true;
  return names.some((n) => areas[n] != null && areas[n] <= (reachKm || 0) + SLACK_KM);
}
// A source for UK areas: on land, it covers the site when the site grown by the reach touches one of its areas. At sea,
// also when the box of its own data (extent) overlaps the site grown by the reach (inshore marine layers).
function areasFit(src, site, reach, box) {
  if (touches(src.in, site.areas, reach)) return true;
  return !!site.offshore && !!src.extent && overlaps(src.extent, box);
}
function sourceFits(src, site, box, reach = 0) {
  if (src.setting && !settingFits(src.setting, site, reach)) return false;
  if (!inAny(src.where_any, box)) return false;
  if (src.in && !areasFit(src, site, reach || 0, box)) return false;
  const countries = site.countries || [];
  if (src.not_countries?.some((c) => countries.includes(c))) return false;
  if (!site.offshore && src.countries?.length && countries.length) return src.countries.some((c) => countries.includes(c));
  if (src.countries?.length && !src.where) return false;
  return !src.where || overlaps(src.where, box);
}
const appliesHere = (a = {}, site, reach = 0) => {
  if (!settingFits(a.setting || "any", site, reach)) return false;
  if (a.where && !overlaps(a.where, site.bbox)) return false;
  if (!inAny(a.where_any, site.bbox)) return false;
  // On land, a check for some countries only (the UK pack) applies only there; at sea the box decides.
  if (a.countries?.length && !site.offshore && site.countries?.length && !a.countries.some((c) => site.countries.includes(c))) return false;
  // For some UK areas only (England's Impact Risk Zones, the councils that publish records): the site itself must touch
  // one. in_for (7 Dec): the limit holds only for sites in those countries, so a check widened to another country (the
  // Netherlands' soil decisions under ground.council-records) isn't switched off there by UK council names.
  if (a.in && (!a.in_for || a.in_for.some((c) => (site.countries || []).includes(c))) && !touches(a.in, site.areas, 0)) return false;
  return true;
};

// The checks that apply to a site at a scale, each with every source that covers what its reach can touch (a site
// near a border needs both nations' layers; Dogger Bank needs JNCC's and the EU's). Checks that don't apply (the
// wrong setting or place, or no reach at this scale) are left out: they aren't gaps.
// inside: the person asked to screen inside the area only, so every count looks inside (reach 0).
// skill: the skill the run is for; a check for named skills only (used_by) is left out of every other run.
// reaches: each check's reach for this run (js/reach.js resolveReaches: the check's default, the asset's extension,
// the person's distances, a skill's own reach), so sources are chosen for that reach. Without it, the scale's default.
// reachOf: a skill's own reach for a check, by id (the developable area's buffers), when reaches isn't given.
// practice: the site's practice rows by check (js/reach.js practiceIndex), which set a check's must where a country
// records one (step 1b, 6 Dec); without it, the check's own.
export function planChecks(catalogue, site, scale, { inside = false, skill = "screen", reachOf = null, reaches = null, practice = null } = {}) {
  const out = [];
  for (const c of catalogue?.checks || []) {
    if (c.used_by && !c.used_by.includes(skill)) continue;
    let reach = null, info = null;
    if (c.answer !== "value_at_site") {
      if (reaches) {
        info = reaches.get(c.id);
        if (!info) continue;
        reach = info.km;
      } else {
        const r = c.reach_km?.[scale];
        if (r == null) continue;
        reach = inside ? 0 : (reachOf?.(c.id) ?? r);
      }
    }
    if (!appliesHere(c.applies, site, reach)) continue;
    const box = growBox(site.bbox, reach || 0);
    const sources = (c.sources || []).filter((s) => sourceFits(s, site, box, reach));
    // A tool check (boundaries, values) has one source; the first that covers the site, as before.
    const tool = sources.find((s) => s.tool);
    out.push({ check: c, sources: tool ? [tool] : sources, source: tool || sources.find((s) => !s.pending) || sources[0] || null, reach_km: reach, scale,
      ...(info?.steps ? { reach_steps: info.steps } : {}),
      // Practice's why is the check's own why_reach where it set the number, so it isn't repeated as a note.
      ...(info && info.from !== "check" ? { reach_from: info.from, reach_default_km: info.default_km, ...(info.from !== "practice" ? { reach_note: info.why } : {}) } : {}),
      ...(practice?.has(c.id) ? { must: mustAt(practice, c, site.areas) } : {}) });
  }
  return out;
}

// Topics with nothing checking them on this run: shown as one summary line ("7 themes have no standard check yet"),
// opening into the list (Rob, 23 Nov). A topic for one scale only (Indigenous Peoples: global) counts only there.
export function uncheckedTopics(catalogue, results, scale) {
  const have = new Set(results.map((r) => r.topic));
  return (catalogue?.topics || []).filter((t) => !have.has(t.id) && (!t.only_scale || t.only_scale === scale)).map((t) => t.id);
}

export const topicLabel = (catalogue, id) => (catalogue?.topics || []).find((t) => t.id === id)?.label || id;

const base = (plan) => {
  const c = plan.check;
  return { id: c.id, topic: c.topic, label: c.label, must: plan.must ?? !!c.must, answer: c.answer, scale: plan.scale,
    ...(c.answer !== "value_at_site" ? { reach_km: plan.reach_km } : {}), ...(c.reach_why ? { why_reach: c.reach_why } : {}), ...(c.caveat ? { caveat: c.caveat } : {}),
    // How the check's receptor is reached (water, sight, flight, ground, road), for the relevance class (js/relevance.js).
    ...(c.reached_by?.length ? { reached_by: c.reached_by } : {}),
    // The land itself (radon, farmland grade, peat): answered on the card, not drawn on the map around the site.
    ...(c.map === "site" ? { map: "site" } : {}),
    // Where the reach came from when it isn't the check's own default: the asset (with its reason) or the person.
    ...(plan.reach_from ? { reach_from: plan.reach_from, reach_default_km: plan.reach_default_km, ...(plan.reach_note ? { reach_note: plan.reach_note } : {}) } : {}),
    ...(plan.reach_steps ? { reach_steps: plan.reach_steps } : {}) };
};
const srcOf = (plan, extra = {}, s = plan.source || {}) => {
  return { region: s.region || null, ...(s.atlas_id ? { atlas_id: s.atlas_id } : {}), ...(s.service ? { service: s.service } : {}), ...(s.tool ? { tool: s.tool } : {}),
    dataset: extra.dataset || s.record?.title || null, publisher: extra.publisher || s.record?.publisher || null,
    licence: extra.licence || s.record?.licence || null, ...(extra.checked_at ? { checked_at: extra.checked_at } : {}), ...(extra.query ? { query: extra.query } : {}) };
};

// Why a pending source can't be used, with who to ask where the catalogue names them (a source that isn't published
// as GIS data at all: aerodrome safeguarding, the Low Flying System, private water supplies; tidy A1, 6 Dec).
export const pendingWhy = (s = {}) => (s.ask ? `${s.pending}; ask ${s.ask}` : s.pending);

// A check that couldn't be run before any fetching: no source for the region, or only pending ones.
export function unsourced(plan) {
  const list = plan.sources || (plan.source ? [plan.source] : []);
  if (!list.length) return { ...base(plan), state: "not_checked", reason: "no_source", why: REASONS.no_source };
  if (list.every((x) => x.pending)) return { ...base(plan), state: "not_checked", reason: list.every((x) => x.not_published) ? "not_published" : "pending", why: [...new Set(list.map(pendingWhy))].join("; "), source: srcOf(plan, {}, list[0]) };
  return null;
}

// Which of two features is nearer the site, as one key per feature compared in order, so the answer never depends on
// the order features arrive in (the entity, step 6: R5's on-site stream flipped between a 3.1 km and a 0.4 km one as
// the OpenStreetMap copy's element order changed). On the site first; then distance; then, among those on the site,
// the one with most on it (length, then share of the site; Fable: a 20 m stream wholly within mustn't beat one with
// 3.1 km on site), then within before covers before crossing; a proper name over a stand-in; then the name; last the
// lowest part key, or the shape's box where there is none.
const REL_RANK = { within: 0, covers: 1, crosses: 2, adjacent: 3 };
const lowestKey = (f) => (f.part_keys?.length ? [...f.part_keys].sort()[0] : f.part || "");
const boxKey = (f) => (f.bbox ? f.bbox.map((v) => (+v).toFixed(7)).join(",") : JSON.stringify(f.geometry?.coordinates ?? null).slice(0, 80));
export function nearerKey(f) {
  const on = !f.around_site && isOnSite(f);
  return [on ? 0 : 1, f.distance_km ?? 1e9, on ? -(+f.length_inside_km || 0) : 0, on ? -(+f.site_share || +f.coverage || 0) : 0, on ? REL_RANK[f.relation] ?? 4 : 0,
    f.unnamed ? 1 : 0, String(f.name || ""), lowestKey(f) || boxKey(f)];
}
export function nearer(a, b) {
  const x = nearerKey(a), y = nearerKey(b);
  for (let i = 0; i < x.length; i++) {
    if (x[i] === y[i]) continue;
    return typeof x[i] === "number" ? x[i] - y[i] : x[i] < y[i] ? -1 : 1;
  }
  return 0;
}

// Not checked, from a tool's own words: a licence that's switched off, or a service that didn't answer.
export function notChecked(plan, why, extra = {}) {
  const reason = /licen[cs]e|non-commercial|Master License/i.test(why || "") ? "licence" : "failed";
  return { ...base(plan), state: "not_checked", reason, why: firstSentence(why) || REASONS[reason], source: srcOf(plan, extra) };
}

// Features on the edge within positional accuracy (js/relation.js): not on the site and not cleared (Rob, 12 Dec 2026).
// { count, within_m, basis } for the check's record, or null.
// How many on-site names a count line gives before "and N more" (the report's page one stays short).
export const ON_NAMES = 8;

export function edgeOf(fs) {
  const e = fs.filter((f) => !f.around_site && isOnEdge(f));
  if (!e.length) return null;
  const w = Math.max(...e.map((f) => f.on_edge.within_m));
  const names = [...new Set(e.filter((f) => f.name && !f.unnamed).map((f) => f.name))].slice(0, 2);
  return { count: e.length, within_m: w, basis: e.find((f) => f.on_edge.within_m === w).on_edge.basis, ...(names.length ? { names } : {}) };
}

// A count or inside check from the features the tool returned (each { name, distance_km, around_site }).
// meta: { dataset, publisher, licence, checked_at, capped, fetched_km }.
export function fromFeatures(plan, features, edges = LADDER, meta = {}) {
  // The tools fetch at most 50 km from the edge: a longer reach is cut to what was fetched, and says so.
  const capped = meta.fetched_km != null && meta.fetched_km < plan.reach_km;
  const reach = capped ? meta.fetched_km : plan.reach_km;
  const within = features.filter((f) => withinReach(f.distance_km, reach));
  const out = { ...base(plan), reach_km: reach, source: srcOf(plan, meta) };
  if (meta.capped) out.capped = true;
  if (capped) out.reach_wanted_km = plan.reach_km;
  if (plan.check.answer === "inside") {
    // Inside means on the site: a zone that only touches its edge from outside isn't (js/relation.js).
    const hit = within.filter(isOnSite);
    out.inside = hit.length > 0;
    // A zone on the edge within positional accuracy, none clearly on the site: found, and not clear (never a none).
    const edge = hit.length ? null : edgeOf(within);
    if (edge) out.on_edge = { ...edge, name: within.find(isOnEdge).name };
    out.state = hit.length || edge ? "found" : "none";
    if (hit.length) out.nearest = { name: hit[0].name, distance_km: 0, ...(hit[0].around_site ? { around: true } : {}), ...relOf(hit[0]) };
    return out;
  }
  const around = within.filter((f) => f.around_site);
  // On site: within, crossing the edge, or covering it. A feature that only touches the edge from outside is next to
  // the site, at 0 m, and is counted in the first band (Rob, 26 Nov).
  const onSite = within.filter((f) => !f.around_site && isOnSite(f));
  const rest = within.filter((f) => !f.around_site && !isOnSite(f));
  const tops = bandsFor(edges, reach);
  out.count = within.length;
  out.bands = [
    ...(onSite.length || reach === 0 ? [{ label: "on site", count: onSite.length }] : []),
    ...tops.map((to, i) => {
      const from = i ? tops[i - 1] : 0;
      return { from_km: from, to_km: to, label: bandLabel(from, to), count: rest.filter((f) => (i ? f.distance_km > from : f.distance_km >= 0) && f.distance_km <= to + 1e-9).length };
    }),
  ];
  // The same features on the imperial ladder (Rob, 26 Nov: "B everywhere in imperial"): counts, with edges in km, so
  // a reader in feet and miles gets round bands without re-measuring. The metric bands stay the record's own.
  if (edges === LADDER) {
    const imp = bandsFor(ladderFor("imperial"), reach);
    out.bands_imperial = [
      ...(onSite.length || reach === 0 ? [{ label: "on site", count: onSite.length }] : []),
      ...imp.map((to, i) => {
        const from = i ? imp[i - 1] : 0;
        return { from_km: from, to_km: to, label: bandLabel(from, to, "imperial"), count: rest.filter((f) => (i ? f.distance_km > from : f.distance_km >= 0) && f.distance_km <= to + 1e-9).length };
      }),
    ];
  }
  if (around.length) out.around = around.length;
  // Every feature an on-site count holds, by name (the consultant, 12 Dec): a proper name once each, in nearest-first
  // order, at most ON_NAMES of them; the rest (and the unnamed) are counted, not dropped. Names only: identity
  // (js/identity.js) has already made one feature of a thing's parts.
  if (onSite.length) {
    const named = [...new Set([...onSite].sort(nearer).filter((f) => f.name && !f.unnamed).map((f) => f.name))];
    out.on_names = { names: named.slice(0, ON_NAMES), more: Math.max(0, named.length - ON_NAMES), unnamed: onSite.filter((f) => !f.name || f.unnamed).length };
  }
  const edge = edgeOf(rest);
  if (edge) out.on_edge = edge;
  // "Next to the site" only where the layer's positions support it: a historic map label (precision 150 m, 9 Dec) 30 m
  // off isn't said to be next to the site; its distance reads "within 150 m" instead.
  const adjacent = rest.filter((f) => f.relation === "adjacent" && !f.on_edge && !(f.precision_m > ADJACENT_KM * 1000)).length;
  if (adjacent) out.adjacent = adjacent;
  // Nearest: something on the site first, then the closest off it.
  const near = [...onSite].sort(nearer)[0] || [...rest].sort(nearer)[0] || [...around].sort(nearer)[0];
  if (near) out.nearest = { name: near.name, distance_km: near.around_site ? 0 : near.distance_km, ...(near.around_site ? { around: true } : relOf(near)), ...(near.precision_m ? { precision_m: near.precision_m } : {}) };
  out.state = within.length ? "found" : "none";
  return out;
}

// The layer a source reads, as identity sees it (js/identity.js): two bindings of one atlas record are one layer.
export const layerOf = (src = {}) => (src.atlas_id ? `atlas:${src.atlas_id}` : src.service ? `svc:${src.service}` : src.osm ? `osm:${src.osm}` : `src:${src.region || src.label || "?"}`);
// What a check reports for a source's layer: items are counted; lines are counted by name or strand; a network layer
// (present, nearest, share of the site) is written in the config and waits for the statement step. A binding's own kind
// wins over the check's default; items when neither says.
export const kindOf = (plan, src = {}) => src.kind || plan?.check?.kind || "items";

// Short reason for one source, for the partly-checked note: "Natural England: didn't answer".
// A licence reason in the words that fit any dataset (the tool's own wording names WDPA as its example).
const plainWhy = (t) => (/non-commercial/i.test(t || "") ? "non-commercial licence: off unless switched on in Settings" : /share-alike/i.test(t || "") ? "share-alike licence: switched off in Settings" : /Master License/i.test(t || "") ? "Esri licence: off unless you hold one (Settings)" : t);
const firstSentence = (t) => clipWords(String(plainWhy(t) || "").split(/(?<=(?:\w{2}|\))\.)\s+(?=[A-Z])/)[0]);
const whoOf = (x) => String(x.source?.label || x.source?.record?.publisher || x.source?.region || "a source").replace(/\s*\([^)]*\)\s*$/, "");
// What happened to a source that didn't answer, in a few words; the full reason is in the gaps list.
const shortWhy = (a) => (a.source.restricted ? "is a restricted register" : a.source.not_published ? "isn't published as GIS data" : a.source.pending || a.not_in_copy ? "isn't in Tobler's data yet" : /licen[cs]e|non-commercial|Master License|share-alike/i.test(a.not_checked || "") ? "is left out (licence)" : "didn't answer");

// A count or inside check from every source that covers it. answers: one per source,
// { source, features?: [{ name, distance_km, around_site, extra }], meta?: { dataset, publisher, licence, checked_at,
// capped, fetched_km }, not_checked?: why }. Each source's filter keeps only its matching features (JNCC's offshore
// set holds SACs, SPAs and MCZs in one layer), and features with the same site code are counted once (sites in two
// nations' layers, or straddling 12 nm). Found if any source found something; none found only if every source that
// matters answered; otherwise not checked. A supplementary source (WDPA beside the UK's own layers) never stops a
// "none found" when another source answered.
// opts.sameShape(geometryA, geometryB): whether two features are the same feature (js/siterole.js sameShape), checked
// only after their boxes nearly match; leave it out (the Settings switch) and shapes aren't compared at all.
export function fromSources(plan, answers = [], edges = LADDER, opts = {}) {
  const ok = answers.filter((a) => !a.not_checked && !a.source.pending);
  const missing = answers.filter((a) => a.not_checked || a.source.pending);
  const sources = answers.map((a) => ({ ...srcOf(plan, a.meta || {}, a.source), ...(a.query ? { query: a.query } : {}), state: a.not_checked || a.source.pending ? "not_checked" : "answered",
    ...(!a.not_checked && ["capped", "partial"].includes(a.meta?.completeness) ? { completeness: a.meta.completeness } : {}),
    // The query's own words for the data pack's columns (8 Dec): every answer's completeness, reason and limit.
    ...(!a.source.pending ? ((q) => ({ query_completeness: q.completeness, ...(q.reason ? { query_reason: firstSentence(q.reason) } : {}), ...(q.limit ? { service_limit: q.limit } : {}) }))(completenessOf(a)) : {}),
    ...(a.source.supplementary ? { supplementary: true } : {}), ...(a.source.policy ? { policy: a.source.policy } : {}),
    // How its positions were reached (phase B, 12 Dec): status, accuracy, operation (js/query.js positionsOf).
    ...(positionsOf(a) ? { positions: positionsOf(a) } : {}),
    ...(a.meta?.no_data?.length ? { no_data: [...new Set(a.meta.no_data.map((x) => x.authority || "part of the area"))] } : {}),
    ...(a.not_checked || a.source.pending ? { why: firstSentence(a.not_checked || pendingWhy(a.source)) } : {}) }));
  if (!ok.length) {
    const licence = missing.every((a) => /licen[cs]e|non-commercial|Master License/i.test(a.not_checked || ""));
    const pending = missing.every((a) => a.source.pending || a.not_in_copy);
    const unpublished = missing.every((a) => a.source.not_published && !a.not_checked);
    const reason = !missing.length ? "no_source" : licence ? "licence" : unpublished ? "not_published" : pending ? "pending" : "failed";
    const why = missing.length ? [...new Set(missing.map((a) => firstSentence(a.not_checked || pendingWhy(a.source))))].join("; ") : REASONS.no_source;
    return { ...base(plan), state: "not_checked", reason, why, sources, source: sources[0] || null };
  }
  if (plan.check.answer === "classes") return classesFrom(plan, ok, missing, sources, edges);
  // Which features are one thing: the entity (js/identity.js groupEntities). Rule 0, one feature read twice; rule 1, a
  // code within a layer; rule 2, a code across layers of one id scheme, the same shape when the switch is on, or a
  // proper name with the features touching; rule 3, a title, label or stock name never matches; rule 4, no identity, no
  // merge. A group never holds two codes of one layer or scheme. One row per entity, at its part nearest the site.
  const items = [];
  for (const [si, a] of ok.entries()) {
    for (const x of a.features || []) {
      if (!passes(a.source, x)) continue;
      const code = a.source.code_field && x.extra?.[a.source.code_field] != null ? normCode(x.extra[a.source.code_field]) : null;
      // part_keys: the features this one stands for (the entity, step 4). Not "parts", which js/relation.js uses for how
      // many pieces a feature has. A layer whose publisher ids weren't unique this run has none (idsSetAside).
      const trusted = !(a.source.atlas_id && opts.setAside?.has(a.source.atlas_id));
      // An OpenStreetMap line arrives as one row with its other ways as pieces (js/identity.js osmRows), each a part of
      // the entity with its own key (the entity, step 6). For "same thing?" across layers it's the whole line, so a
      // name-and-touching join can't depend on which way heads the row (Fable); the head keeps its own shape after.
      const pieces = (x.pieces || []).filter((p) => p.part);
      const whole = pieces.length ? multiLineOf([x.geometry, ...pieces.map((p) => p.geometry)]) : null;
      items.push({ ...x, code, src: si, layer: layerOf(a.source), kind: kindOf(plan, a.source), scheme: a.source.id_scheme || null, part: trusted ? x.part || null : null,
        dataset: a.meta?.dataset || "", publisher: whoOf(a), detail: detailOf(a.source, x), part_keys: [x.part, ...pieces.map((p) => p.part)].filter(Boolean),
        ...(whole ? { geometry: whole.geometry, bbox: whole.bbox, own_geometry: x.geometry, own_bbox: x.bbox } : {}),
        ...(a.source.edition_field ? { edition: x.extra?.[a.source.edition_field] ?? null, label_class: a.source.class_field ? x.extra?.[a.source.class_field] ?? null : null } : {}),
        piece_refs: pieces.map((p) => ({ osm_key: p.osm_key })), ...(a.query ? { query: a.query } : {}), ...(a.source.precision_m ? { precision_m: a.source.precision_m } : {}) });
    }
  }
  // A line layer's unnamed pieces are one line where they share a point (as OpenStreetMap's are, in js/osmchecks.js),
  // so a stream in ten pieces is one stream and two streams are two (Rob, 8 Dec). Only the pieces this answer holds,
  // so a stream joined only beyond the fetch counts as two (an approximation, in the plan).
  // OpenStreetMap rows arrive grouped already (js/identity.js osmRows, from every way fetched): never re-stranded here.
  for (const layer of new Set(items.filter((x) => x.kind === "lines" && x.unnamed && x.geometry && !x.layer.startsWith("osm:")).map((x) => x.layer))) {
    const pieces = items.map((x, i) => ({ x, i })).filter(({ x }) => x.layer === layer && x.kind === "lines" && x.unnamed && /LineString/.test(x.geometry?.type || ""));
    const st = strandsOf(pieces.map(({ x, i }) => ({ geometry: x.geometry, key: i })));
    for (const { x, i } of pieces) x.strand = st.get(i);
  }
  // Labels read off several map editions: one works is one (js/identity.js rule 5; F87).
  for (const layer of new Set(items.filter((x) => x.edition).map((x) => x.layer))) {
    const labels = items.filter((x) => x.layer === layer && x.edition), g = labelGroups(labels);
    labels.forEach((x, i) => { if (g.has(i)) x.label_group = g.get(i); });
  }
  // A network layer (Natuurnetwerk Nederland, residential land: a patchwork of parcels, not separate sites) isn't counted
  // (the statement step, Rob's wording of 7 Dec): its parts come out of the count, and the layer is present or not,
  // below. Items and lines are counted as before.
  const net = items.filter((x) => x.kind === "network");
  const countedItems = items.filter((x) => x.kind !== "network");
  const groups = groupEntities(countedItems, { sameShape: opts.sameShape });
  // The head: on the site first, then nearest; between copies of one feature at one distance, a real name over a
  // stand-in, then by name (capture's order in js/ntrrun.js), so the card and the evidence row agree.
  const ahead = nearer;
  const kept = groups.map((g) => {
    const parts = g.members.map((i) => countedItems[i]).sort(ahead);
    const head = parts[0];
    // The entity is named by its first properly named part (a title or stock name only when none has a name), and
    // sits at its nearest part (Fable: "Wyville Ridge SAC" lost to the layer's title 3 m nearer).
    const named = head.unnamed ? parts.find((x) => !x.unnamed && x.name) : null;
    const out = { ...head, ...(named ? { name: named.name, unnamed: false } : {}), code: head.code || parts.find((x) => x.code)?.code || null, part_keys: [...new Set(parts.flatMap((x) => x.part_keys))],
      // Every member's candidate or OSM id, so the run can find each part's evidence row (fault 64: the analyst and a
      // flag see the entity once, the map keeps every part).
      part_refs: parts.flatMap((x) => [x.cid ? { cid: x.cid } : x.osm_key ? { osm_key: x.osm_key } : null, ...(x.piece_refs || [])]).filter(Boolean) };
    // How the entity sits against the site is its parts' together (js/relation.js entityRelation): a river in three
    // atlas pieces says how much of the whole river is on the site, as an OpenStreetMap line does.
    if (parts.length > 1 && opts.site) {
      for (const k of ["relation", "length_inside_km", "site_share", "parts", "parts_on_site"]) delete out[k];
      Object.assign(out, entityRelation(opts.site, parts));
    }
    if (head.own_geometry) { out.geometry = head.own_geometry; out.bbox = head.own_bbox; }
    delete out.own_geometry; delete out.own_bbox; delete out.piece_refs; delete out.pieces;
    delete out.part; delete out.layer; delete out.scheme; delete out.kind; delete out.touch_km; delete out.strand; delete out.edition; delete out.label_class; delete out.label_group;
    out.same_by = parts.length > 1 ? [...g.why] : undefined;
    if (parts.length > 1) {
      // Every part's source travels with the entity (invariant 5): a cross-layer entity has more than one.
      out.other_parts = parts.slice(1).map((x) => ({ dataset: x.dataset, publisher: x.publisher, name: x.name, distance_km: x.distance_km, ...(x.layer === head.layer ? { same_layer: true } : {}) }));
    }
    return out;
  });
  const fetched = ok.map((a) => a.meta?.fetched_km).filter((v) => v != null);
  const r = fromFeatures(plan, kept, edges, { capped: ok.some((a) => a.meta?.capped), ...(fetched.length ? { fetched_km: Math.min(...fetched) } : {}) });
  r.sources = sources;
  r.source = sources.find((x) => x.state === "answered");
  // The features the check counted, nearest first, for the card's list (the run turns them into map ids).
  r.members = kept.filter((x) => x.around_site || withinReach(x.distance_km, r.reach_km))
    .sort((a, b) => (a.around_site ? 1e9 : a.distance_km) - (b.around_site ? 1e9 : b.distance_km) || nearer(a, b));
  // Each network layer in reach: present on the site (its share, the parts unioned: zonesAtSite, never summed) or not,
  // and its nearest part. One member per layer, every part a part of it, so the map, a flag and the evidence keep them.
  const presence = presenceOf(net, ok, r.reach_km, opts.site, edges);
  if (presence.length) {
    r.presence = presence.map(({ member, ...p }) => p);
    r.members.push(...presence.map((p) => p.member));
    if (r.state === "none") {
      // Nothing counted, but a network is present: the check is found, as it was when parcels were counted. If the
      // counted layers sent only a sample, that travels with it (Fable, finished step: a sample is never a none, and a
      // network beside it mustn't hide that; invariant 12): the statement says the counted part isn't checked.
      const counted = sampledAnswers(ok.filter((a) => kindOf(plan, a.source) !== "network"));
      if (counted.length) {
        const k = completeWithinKm(counted);
        if (k == null || k < r.reach_km) { r.sampled = sampledOf(counted); if (k != null) r.none_within_km = k; }
      }
      r.state = "found";
    }
  }
  const matters = missing.filter((a) => !a.source.supplementary);
  // Where a layer marks "no data here" within reach and no other layer fills it, that part isn't checked (9 Dec).
  const holes = noDataHoles(plan, ok, r.reach_km);
  if (matters.length || holes.length) r.partly = [...matters.map((a) => `${whoOf(a)} ${shortWhy(a)}`), ...holes].join("; ");
  if (r.state === "none" && (matters.length || holes.length)) return { ...r, state: "not_checked", reason: "partly", why: `${r.partly} (none in the others)` };
  // A policy line said there's nothing to find here (Green Belt in Wales and Northern Ireland): its words go with the none.
  const policy = [...new Set(ok.filter((a) => a.source.policy).map((a) => a.source.policy))];
  if (r.state === "none" && policy.length) r.policy = policy;
  // A sample is never a none (the query, fault 77): a capped or partly read primary answer with nothing kept means
  // the thing on the site may be one the server didn't send.
  // Asked again close in (Rob, 8 Dec): whole out to the check's own reach is a real none; whole only nearer than
  // that stays not checked, its words saying how far Tobler could see (a none cut short is for the statement step).
  if (r.state === "none") {
    const sampled = sampledAnswers(ok);
    if (sampled.length) {
      const k = completeWithinKm(sampled);
      if (k == null || k < r.reach_km) { const sv = sampledOf(sampled); return { ...r, state: "not_checked", reason: "capped", why: sampledWords(sv, k, r.reach_km), sampled: sv, ...(k != null ? { none_within_km: k } : {}) }; }
    }
  }
  return withPartial(r, ok);
}
// Where a layer marks "no data here" (Historic England's placeholder for each council that sent no conservation areas;
// js/datatools.js no_data) within reach, and no other answered layer fills that council (the atlas's gap-filler from
// planning.data.gov.uk: a source's fills_no_data, in the placeholder's own spelling of the council). A council another
// layer maps only in part (fills_no_data_partly) is said as such. Returns the words for each hole, for the check's
// "partly" line; a hole with nothing found elsewhere is not checked, never a none (invariant 4).
const normCouncil = (v) => String(v || "").trim().toLowerCase();
const listWords = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);
export function noDataHoles(plan, ok, reachKm) {
  const filled = new Set(), part = new Set();
  for (const a of ok) {
    for (const n of a.source.fills_no_data || []) filled.add(normCouncil(n));
    for (const n of a.source.fills_no_data_partly || []) part.add(normCouncil(n));
  }
  const what = String(plan?.check?.label || "these").toLowerCase();
  const out = [];
  for (const a of ok) {
    const names = [...new Set((a.meta?.no_data || []).filter((x) => x.distance_km == null || withinReach(x.distance_km, reachKm ?? 0)).map((x) => x.authority || "part of the area"))];
    const none = names.filter((n) => !filled.has(normCouncil(n)) && !part.has(normCouncil(n)));
    const partly = names.filter((n) => part.has(normCouncil(n)));
    if (none.length) out.push(`${whoOf(a)} has no data for ${listWords(none)}`);
    if (partly.length) out.push(`${listWords(partly)} ${partly.length > 1 ? "map" : "maps"} only some of ${partly.length > 1 ? "their" : "its"} ${what}`);
  }
  return out;
}

// Past this many parcels on the site, a network's share is summed, not unioned (a phone's main thread).
const UNION_MAX = 150;
// A network layer's presence (the statement step). net: the network layers' features; ok: the answers (for the
// layer's dataset and whether it was a sample). Returns [{ name, why, dataset, layer, on_site, site_share, at_least,
// nearest_km, nearest_name, member }], one per layer with something in reach.
const PARTS_MAX = 2000;
function presenceOf(net, ok, reachKm, site, edges = LADDER) {
  const byLayer = new Map();
  for (const x of net) (byLayer.get(x.layer) || byLayer.set(x.layer, []).get(x.layer)).push(x);
  const out = [];
  for (const [layer, xs] of byLayer) {
    const inReach = xs.filter((x) => x.around_site || withinReach(x.distance_km, reachKm)).sort(nearer);
    if (!inReach.length) continue;
    const a = ok[inReach[0].src];
    // A sample: only where the close-in re-ask didn't come back whole out to the reach (the query, 8 Dec).
    const closeKm = completeWithinKm([a]);
    const sampled = sampledAnswers([a]).length > 0 && !(closeKm != null && closeKm >= reachKm - 1e-9);
    // Whole close in (any rung covers the site): "none on the site" is a real none even where farther out was a sample.
    const siteClear = !sampled || closeKm != null;
    const on = inReach.filter((x) => !x.around_site && isOnSite(x));
    const edge = on.length ? null : edgeOf(inReach);
    const geoms = on.flatMap((x) => [x.geometry, ...(x.pieces || []).filter(meetsSite).map((pc) => pc.geometry)]).filter((g) => /Polygon/.test(g?.type || ""));
    let share = null;
    // The parcels on the site, unioned. Many parcels (a big site in a dense network) would freeze a phone (Fable: 3,000
    // took 23 s), so past UNION_MAX the parcels' own shares are summed (they don't overlap within one layer), capped at 1.
    if (on.length && site && geoms.length && geoms.length <= UNION_MAX) { try { share = zonesAtSite(site, geoms.map((g) => ({ geometry: g }))).site_share; } catch { share = null; } }
    if (on.length && share == null && geoms.length > UNION_MAX) share = Math.min(1, on.reduce((t, x) => t + (x.site_share || 0), 0)) || null;
    if (on.length && share == null) share = Math.max(0, ...on.map((x) => x.site_share || 0)) || null;
    const off = inReach.filter((x) => !x.around_site && !isOnSite(x)).sort((p, q) => p.distance_km - q.distance_km)[0] || null;
    // The bands it's present in off the site (Rob, 8 Dec: present or absent per band, not "out to"): every parcel, every
    // piece of a merged row and every part of a parcel in several parts, each at its own distance (js/relation.js).
    // Cheap first (Fable, finished step: 3,000 parcels of 4 parts cost seconds): every shape's own distance, then parts
    // of multipart shapes only while some band is still empty, nearest shapes first, at most PARTS_MAX parts measured.
    const tops = bandsFor(edges, reachKm);
    const inBand = (d) => tops.findIndex((to, i) => (i === 0 || d > tops[i - 1]) && d <= to + 1e-9);
    const offKm = [], filled = new Set();
    const add = (d) => { if (d > 0 && withinReach(d, reachKm)) { offKm.push(d); filled.add(inBand(d)); } };
    const shapes = inReach.filter((y) => !y.around_site).flatMap((x) => [{ geometry: x.own_geometry || x.geometry, distance_km: x.distance_km }, ...(x.pieces || [])]);
    for (const sh of shapes) add(sh.distance_km);
    let measured = 0;
    for (const sh of shapes.filter((y) => site && /^Multi/.test(y.geometry?.type || "")).sort((p, q) => (p.distance_km ?? 0) - (q.distance_km ?? 0))) {
      if (filled.size >= tops.length || measured >= PARTS_MAX) break;
      const ds = partDistancesKm(site, sh.geometry) || [];
      measured += ds.length;
      for (const d of ds) add(d);
    }
    // A counted network (building footprints, 22 Dec, H19): how many features in each band, each feature once at its
    // own distance (never its parts'), beside the bands it's present in. The layer says so (the answer's meta).
    const counted = !!a?.meta?.counted;
    const offOwn = counted ? inReach.filter((x) => !x.around_site && !isOnSite(x)).map((x) => x.distance_km).filter((d) => withinReach(d, reachKm)) : [];
    const inside = (b, d) => (b.from_km === 0 || d > b.from_km) && d <= b.to_km + 1e-9;
    const present = (ts) => ts.map((to, i) => ({ from_km: i ? ts[i - 1] : 0, to_km: to })).filter((b) => offKm.some((d) => inside(b, d)))
      .map((b) => (counted ? { ...b, count: offOwn.filter((d) => inside(b, d)).length } : b));
    const bands = present(tops).map((b) => ({ ...b, label: bandLabel(b.from_km, b.to_km) }));
    const bandsImp = edges === LADDER ? present(bandsFor(ladderFor("imperial"), reachKm)).map((b) => ({ ...b, label: bandLabel(b.from_km, b.to_km, "imperial") })) : null;
    const title = String(a?.source?.record?.title || a?.meta?.dataset || "").trim();
    const osm = layer.startsWith("osm:");
    const name = osm ? `${(title.match(/^OpenStreetMap:\s*([^(]+)/)?.[1] || "features").trim().replace(/^./, (c) => c.toUpperCase())} in OpenStreetMap`
      : title.replace(/\s*\([^)]*\)\s*$/, "").replace(new RegExp(`,\\s*${(a?.source?.region || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "").trim() || "This layer";
    const head = inReach[0];
    const member = { ...head, name, network: true, same_by: ["network"], part_keys: [...new Set(inReach.flatMap((x) => x.part_keys || []))],
      part_refs: inReach.map((x) => (x.cid ? { cid: x.cid } : x.osm_key ? { osm_key: x.osm_key } : null)).filter(Boolean),
      // How the network sits against the site is all its parcels' (Fable: the head parcel's "within" read as "on site").
      ...(on.length ? { distance_km: 0, relation: share != null && share >= 0.995 ? "covers" : "crosses", ...(share != null ? { site_share: share } : {}) } : {}) };
    delete member.other_parts; delete member.pieces; delete member.layer; delete member.kind; delete member.scheme; delete member.part; delete member.piece_refs;
    out.push({ name, why: counted ? "are footprints of any use" : osm ? "is mapped as patches" : "is a network of parcels", dataset: title, layer, on_site: on.length > 0, ...(edge ? { on_edge: edge } : {}),
      ...(counted ? { counted: true, on_site_count: on.length, off_site_count: offOwn.length } : {}),
      ...(share != null ? { site_share: share } : {}), ...(sampled ? { at_least: true } : {}), ...(sampled && siteClear ? { site_clear: true } : {}), ...(off ? { off_site: true } : {}),
      ...(off ? { nearest_km: off.distance_km, ...(off.unnamed || !off.name ? {} : { nearest_name: off.name }) } : {}),
      // Always written on a new run, empty when it's on the site alone, so an empty list isn't read as an old record.
      bands, ...(bandsImp ? { bands_imperial: bandsImp } : {}), bands_of: tops.length,
      ...(closeKm != null ? { whole_within_km: closeKm } : {}), ...(inReach[0].precision_m ? { precision_m: inReach[0].precision_m } : {}), member });
  }
  return out;
}

// A source that covers only part of what it's about (a few councils' registers, EPA-funded brownfields: the atlas's
// completeness "partial", 24 Nov): its silence never reads as "none". The line says which records were read.
// A layer whose wide query failed and was read close in only (Rob, 10 Dec) is partial the same way: its words say how far.
function withPartial(r, ok) {
  const partOf = (a) => a.source.partial || (a.meta?.wide_failed ? a.meta.partial : null);
  const part = ok.map(partOf).filter(Boolean);
  if (!part.length) return r;
  return { ...r, partial: [...new Set(part)].join("; "), ...(ok.every(partOf) ? { only_partial: true } : {}) };
}

// Whether a source keeps a feature: its field filter (JNCC's designations, NI's listed grades) and its name filter
// (World Heritage Site buffer zones apart from the sites themselves), case-insensitive.
export function passes(source, x) {
  const f = source.filter;
  if (f && !filterKeeps(f, x.extra?.[f.field] ?? x.details?.[f.field])) return false;
  const n = source.name_filter;
  if (n?.include && !new RegExp(n.include, "i").test(x.name || "")) return false;
  if (n?.exclude && new RegExp(n.exclude, "i").test(x.name || "")) return false;
  return true;
}
// What a row in a check's list says beside the name: the grade, designation or class.
export function detailOf(source, x) {
  if (source.class || source.class_field) return classOf(source, x);
  const f = source.keep_fields?.[0] || source.filter?.field;
  const v = f ? x.extra?.[f] : null;
  return v != null && String(v).trim() ? `${source.detail_prefix || ""}${String(v).trim()}` : null;
}

// A class answer (flood zones, farmland grade, peat): which classes are on the site, and the nearest of each within
// reach. Each source gives the class from a field (class_field, mapped through classes; values not mapped are left
// out), or is one class itself (class: SEPA publishes one layer per likelihood). Features carry coverage, the share of
// the site they cover (worked out by the run in an equal-area projection); a polygon that only touches the edge isn't
// on the site. The check's class_order puts the most significant first.
export const ON_SITE_MIN = 0.005;
export function classOf(source, x) {
  if (source.class) return source.class;
  const v = String(x.extra?.[source.class_field] ?? "").trim();
  if (!v) return null;
  // Codes the publisher's own legend names, ahead of a prefix (known fault 66: Scotland's land capability marks inland
  // water 999 and built-up land 888, which read as "Class 999"). A number may come as 999 or 999.0.
  const named = source.class_names?.[v] ?? (isFinite(+v) ? source.class_names?.[String(+v)] : undefined);
  if (named) return named;
  if (source.classes) return source.classes[v] ?? null;
  return `${source.class_prefix || ""}${v}`;
}
function classesFrom(plan, ok, missing, sources, edges) {
  const reach = plan.reach_km ?? 0;
  const by = new Map();
  const members = [], edgeFeats = [];
  for (const a of ok) for (const x of a.features || []) {
    if (!passes(a.source, x)) continue;
    const label = classOf(a.source, x);
    if (!label || !withinReach(x.distance_km, reach)) continue;
    members.push({ ...x, dataset: a.meta?.dataset || "", publisher: whoOf(a), detail: label, ...(a.query ? { query: a.query } : {}) });
    // On the site by how the feature sits against it (js/relation.js: any overlap over 1 m²), the same as every other
    // check (Heswall, 26 Nov: flood zones crossing 2 ha of an 8 km² site read "none on the site" beside evidence that
    // said they crossed it). Only a coarse source ("coarse": a 1 km grid, a 1:250,000 map) keeps the share cut-off,
    // where a sliver at the edge may just be the map's resolution.
    const onSite = a.source.coarse
      ? meetsSite(x) && (x.coverage == null || x.coverage >= ON_SITE_MIN)
      : x.relation ? isOnSite(x) : meetsSite(x) && (x.coverage == null || x.coverage > 0);
    const c = by.get(label) || { label, on_site: false, coverage: 0, nearest_km: null };
    if (!a.source.coarse && isOnEdge(x)) { c.on_edge = true; edgeFeats.push(x); }
    if (onSite) { c.on_site = true; if (x.coverage != null) c.coverage = Math.min(1, c.coverage + x.coverage); }
    else { const d = x.distance_km > 0 ? x.distance_km : 0; if (c.nearest_km == null || d < c.nearest_km) { c.nearest_km = d; c.nearest_sampled = sampledAnswers([a]).length > 0; } }
    by.set(label, c);
  }
  const order = plan.check.class_order || [];
  const rank = (l) => { const i = order.findIndex((o) => l.startsWith(o)); return i < 0 ? 99 : i; };
  const classes = [...by.values()].map(({ nearest_sampled, on_edge, ...c }) => ({ ...c, coverage: c.coverage ? Math.round(c.coverage * 1000) / 1000 : null, ...(nearest_sampled && !c.on_site ? { sampled: true } : {}), ...(on_edge && !c.on_site ? { on_edge: true } : {}) }))
    .sort((a, b) => rank(a.label) - rank(b.label) || a.label.localeCompare(b.label));
  const fetched = ok.map((a) => a.meta?.fetched_km).filter((v) => v != null);
  const r = { ...base(plan), reach_km: fetched.length ? Math.min(reach, ...fetched) : reach, classes, count: classes.length,
    state: classes.length ? "found" : "none", sources, source: sources.find((x) => x.state === "answered"), ...(ok.some((a) => a.meta?.capped) ? { capped: true } : {}),
    members: members.sort((a, b) => (b.coverage || 0) - (a.coverage || 0) || a.distance_km - b.distance_km) };
  // Classes found nearby but none on the site, from a sample: whether one is on the site isn't known (the query).
  // A close-in answer that came back whole (any rung covers the site: Rob, 8 Dec) makes the site part clear.
  const sampledHere = sampledAnswers(ok), closeKm = completeWithinKm(sampledHere);
  if (classes.length && !classes.some((c) => c.on_site) && sampledHere.length && closeKm == null) r.on_site_unclear = true;
  // A class on the edge within positional accuracy, none clearly on the site: not clear, for that reason.
  const edge = edgeOf(edgeFeats);
  if (edge && !classes.some((c) => c.on_site)) { r.on_site_unclear = true; r.on_edge = { ...edge, labels: classes.filter((c) => c.on_edge).map((c) => c.label) }; }
  // Classes found nearby from a sample: their distances are the sample's, except within a close-in answer that came
  // back whole (the statement's words, 8 Dec: "nearby in the sample").
  if (classes.some((c) => !c.on_site) && sampledHere.length) Object.assign(r, { near_sampled: true, ...(closeKm != null ? { whole_within_km: closeKm } : {}) });
  const matters = missing.filter((a) => !a.source.supplementary);
  if (matters.length) r.partly = matters.map((a) => `${whoOf(a)} ${shortWhy(a)}`).join("; ");
  if (r.state === "none" && matters.length) return { ...r, state: "not_checked", reason: "partly", why: `${r.partly} (none in the others)` };
  // A sample is never a none (the query, fault 77): a capped or partly read primary answer with nothing kept means
  // the thing on the site may be one the server didn't send.
  if (r.state === "none" && sampledHere.length && (closeKm == null || closeKm < r.reach_km)) { const sv = sampledOf(sampledHere); return { ...r, state: "not_checked", reason: "capped", why: sampledWords(sv, closeKm, r.reach_km), sampled: sv, ...(closeKm != null ? { none_within_km: closeKm } : {}) }; }
  return withPartial(r, ok);
}


// The SSSI Impact Risk Zones: the 13-digit irzcode (the IRZURL field's query parameter) read for the categories that
// fit the development (the profile's irz_categories by asset type, plus "all consultations"). table: the atlas's
// vocab/sssi_irz_codes.json, copied into catalogue/. Natural England's own wording, verbatim. Pure lookup, no judgement.
export function irzCodeOf(v) {
  const m = String(v || "").match(/irzcode=(\d{13})/) || String(v || "").match(/^(\d{13})$/);
  return m ? m[1] : null;
}
export function decodeIrz(codes = [], table, keys = []) {
  const want = ["ac", ...keys.filter((k) => k !== "ac")];
  const out = [];
  for (const key of want) {
    const p = (table?.positions || []).find((x) => x.key === key);
    if (!p) continue;
    const texts = [...new Set(codes.map((c) => c[p.position - 1]).filter((d) => d && d !== "0").map((d) => p.levels[d]).filter(Boolean))];
    out.push({ key, category: p.category, consult: texts.length > 0, texts });
  }
  return out;
}

// A value read over the site (elevation, depth, traffic). text: the line for the card; value: the numbers.
export function fromValue(plan, { text, value = null, meta = {} }) {
  return { ...base(plan), state: "found", text, ...(value ? { value } : {}), source: srcOf(plan, meta) };
}

// One line per check, for the card, the report, the analyst and the share link: the statement's (js/statement.js).
export function checkLine(r, opts = {}) {
  return statementLine(statementOf(r), opts);
}

// The decision rule, in terms of checks (replaces "no biodiversity source was checked"): a topic can't be called
// clear when every must-check for it came back not checked. Returns the topics short of evidence.
export function topicsShort(results = []) {
  const byTopic = new Map();
  for (const r of results.filter((x) => x.must)) {
    if (!byTopic.has(r.topic)) byTopic.set(r.topic, []);
    byTopic.get(r.topic).push(r);
  }
  return [...byTopic.entries()].filter(([, rs]) => rs.every((r) => r.state === "not_checked")).map(([t]) => t);
}

// What changed between two runs' checks: for a re-run's card and the analyst's reply ("SAC: none → 1 at 2–5 km").
export function checksChanged(before = [], after = []) {
  const old = new Map(before.map((r) => [r.id, r]));
  const out = [];
  for (const r of after) {
    const o = old.get(r.id);
    const now = checkLine(r);
    if (!o) { out.push(`${r.label}: new check, ${now}`); continue; }
    const was = checkLine(o);
    if (!sameAnswer(o, r)) out.push(`${r.label}: ${was} → ${now}`);
    old.delete(r.id);
  }
  for (const o of old.values()) out.push(`${o.label}: not run this time (was ${checkLine(o)})`);
  return out;
}

// Grouped by topic in the catalogue's order, for the card and the report.
export function byTopic(catalogue, results = []) {
  const order = (catalogue?.topics || []).map((t) => t.id);
  const groups = new Map();
  for (const r of results) { if (!groups.has(r.topic)) groups.set(r.topic, []); groups.get(r.topic).push(r); }
  return [...groups.entries()].sort((a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99))
    .map(([topic, rs]) => ({ topic, label: topicLabel(catalogue, topic), results: rs }));
}

// "12 checks: 3 found, 6 none found, 3 not checked"
export function checksSummary(results = []) {
  const n = (s) => results.filter((r) => r.state === s).length;
  // A found check with a source that didn't answer (England's half of local landscape near the border, 10 Dec) also
  // puts that part in the gap list, so the gap list's "not checked" runs higher than this one. Say it here, so the
  // two counts can be read against each other.
  const partly = results.filter((r) => r.state === "found" && r.partly).length;
  const found = n("found") && `${n("found")} found${partly ? `, ${partly} of them only partly checked` : ""}`;
  const bits = [found, n("none") && `${n("none")} none found`, n("not_checked") && `${n("not_checked")} not checked`].filter(Boolean);
  return `Checks: ${results.length}${bits.length ? ` (${bits.join(", ")})` : ""}`;
}

// The line for topics nothing checks yet.
export function noCheckLine(catalogue, topics = []) {
  if (!topics.length) return null;
  const names = topics.map((t) => topicLabel(catalogue, t).toLowerCase());
  // "theme" is the word people read (Rob); the ids stay topics in code.
  return `${topics.length} theme${topics.length === 1 ? " has" : "s have"} no standard check yet: ${names.join(", ")}`;
}

// What the card and the report show, from a run record alone (a share link has no catalogue): the checks by topic,
// each with its line and source, and the topics nothing checks yet. null for runs from before checks.
export function checksView(run, units = "metric") {
  if (!Array.isArray(run?.checks)) return null;
  const labels = run.topic_labels || {};
  const cat = { topics: Object.entries(labels).map(([id, label]) => ({ id, label })) };
  // A study (the desk study) groups its checks its own way (sources, pathways, receptors); a screen by topic.
  const grouped = run.study?.groups?.length
    ? run.study.groups.map((g) => ({ topic: g.id, label: g.label, results: g.checks.map((id) => run.checks.find((c) => c.id === id)).filter(Boolean) })).filter((g) => g.results.length)
    : byTopic(cat, run.checks);
  const groups = grouped.map((g) => ({
    topic: g.topic, label: g.label,
    items: g.results.map((r) => ({ id: r.id, label: r.label, must: !!r.must, state: r.state, line: checkLine(r, { units }),
      source: (r.sources?.length ? r.sources.filter((x) => x.dataset) : r.source ? [r.source] : [])
        .map((x) => [x.dataset, x.publisher && !x.dataset.includes(x.publisher) ? `(${x.publisher})` : null].filter(Boolean).join(" ")).join("; "),
      ...(r.partly ? { partly: units === "metric" ? r.partly : localise(r.partly) } : {}) })),
  }));
  const noCheck = run.no_check_topics || [];
  // A check's caveat (the contamination checks: "an early screen of open records…") travels with the run and is
  // shown once, whenever any check that carries it ran. A check that wasn't checked didn't run: SEPA's caveat on an
  // English site's not-checked water lines would describe data that was never read (tidy 1a, 7 Dec).
  const caveats = [...new Set(run.checks.filter((r) => r.state !== "not_checked").map((r) => r.caveat).filter(Boolean))];
  return { summary: checksSummary(run.checks), scale: run.checks_scale || null, groups, ...(caveats.length ? { caveats } : {}),
    noCheck: noCheck.length ? { line: noCheckLine(cat, noCheck), topics: noCheck.map((t) => topicLabel(cat, t)) } : null };
}

// The line for "what still needs checking": topics with no standard check, as work left to do.
export const noCheckGap = (run) => (run?.no_check_topics?.length
  ? `No standard check yet for ${run.no_check_topics.map((t) => (run.topic_labels?.[t] || t).toLowerCase()).join(", ")}: search for these where they matter`
  : null);
