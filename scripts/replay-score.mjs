// The replay gate's scoring (plan, next step 1): a screen's run record against a site's expected.json, worked out in
// code. No network, no model. Pure functions, so test/replayscore.test.mjs can check them on made-up records.
//
// expected.json (Rob's replay set, eval/replay/<id>/): facts the planning documents state about a real site, each
// { feature, kind, topic, relation, distance_km, direction, weight, note, source }. weight is "must" (on the site,
// next to it, or within 5 km), "should" (further, or position not stated) or "none_expected" (the document says
// there are none within distance_km). They record what's there, not what mattered.
//
// Each fact gets one outcome:
//   found            the check that covers its kind surfaced a feature by that name (or, for a class such as homes or
//                    peat, found something of that class) at about the stated position
//                    (or, failing that, a feature from the same check named differently, where the document puts it:
//                    found, with named_differently set, and listed apart in the report; or, on the site or next to
//                    it, an unnamed feature of the same check: found, with by_position set, also listed apart)
//   found_elsewhere  surfaced, but not where the document puts it (a different distance, or not on site)
//   missed           the check ran and answered, and didn't surface it: the outcome the gate exists to catch
//   beyond_reach     the check ran, but not out as far as the document's distance
//   not_checked      the check's sources didn't answer, so Tobler said "not checked" (honest, but a gap)
//   check_not_run    Tobler has a check for this kind, but the run didn't include it (scale, setting, asset)
//   no_check         Tobler has no check for this kind of feature (a core path, a landscape character type)
// and a none_expected fact: agrees, contradicted (the run found one within the distance), not_checked or no_check.
//
// The headline is recall of must facts that Tobler has a check for: found and found_elsewhere over those plus missed
// and beyond_reach. not_checked, check_not_run and no_check are counted apart, so a gap is never scored as a pass
// or hidden as a miss.

// Expected kind → the checks that should find it (catalogue/config/checks.json ids), and how a match is made: by name, or
// by class (any feature the check returns, for kinds that are a class rather than a named feature).
export const KIND_CHECKS = [
  [/^(potential )?SPA$/i, ["bio.spa"], "name"],
  [/^SAC$/i, ["bio.sac"], "name"],
  [/^Ramsar/i, ["bio.ramsar"], "name"],
  [/^SSSI$/i, ["bio.national-sites"], "name"],
  [/^world heritage site$/i, ["heritage.world-heritage"], "name"],
  [/^scheduled monument/i, ["heritage.scheduled-monuments"], "name"],
  [/^listed building/i, ["heritage.listed-buildings"], "name"],
  [/^(garden and designed landscape|registered park and garden)$/i, ["heritage.parks-gardens"], "name"],
  [/^battlefield/i, ["heritage.battlefields"], "name"],
  [/^wild land area$/i, ["landscape.wild-land"], "name"],
  [/^national park$/i, ["landscape.national-parks"], "name"],
  [/^(national scenic area|AONB|national landscape)$/i, ["landscape.national-landscapes"], "name"],
  [/^(special landscape area|local landscape designation)$/i, ["landscape.local-designations"], "name"],
  [/^ancient woodland$/i, ["bio.ancient-woodland"], "name"],
  [/^(A road|B road|trunk road|road|motorway)$/i, ["material.main-roads"], "name"],
  [/^railway$/i, ["material.railways"], "class"],
  [/^overhead line$/i, ["material.power-lines"], "class"],
  [/^substation$/i, ["material.substations"], "class"],
  [/^(airport|airfield|aerodromes?)$/i, ["material.aerodromes"], "name"],
  [/^wind farm$/i, ["material.wind-turbines"], "class"],
  [/^(loch|reservoir|lake)$/i, ["water.water-bodies"], "name"],
  [/^(river|main river|watercourse)$/i, ["water.watercourses"], "name"],
  [/^homes$/i, ["community.homes"], "class"],
  [/^(peat|peat habitat)$/i, ["ground.peat"], "class"],
  [/^agricultural land (class|grade)$/i, ["land.farmland-grade"], "class"],
  [/^flood zone/i, ["water.flood-zones"], "class"],
  // Kinds with no published GIS data, checked as "not checked: ...; ask <body>" (tidy A1, 6 Dec): scored as gaps.
  [/^(aerodrome |technical |military )?safeguarding( zone| area)?s?$/i, ["material.aerodrome-safeguarding"], "class", "zone"],
  [/^(military )?low flying( area| zone)?s?$/i, ["material.military-low-flying"], "class"],
  [/^private water suppl(y|ies)$/i, ["water.private-water-supplies"], "class"],
  [/^public rights? of way$/i, ["community.rights-of-way"], "class"],
  // Scotland's water authorisations (tidy 1a, 7 Dec): SEPA's register, split three ways by activity; any of them is a find.
  [/^(water|CAR) authori[sz]ations?$/i, ["water.abstractions", "water.private-sewage", "water.other-authorisations"], "class"],
];

// Country gates (13 Dec 2026, Rob): the held-back EIAs for the US, Australia and the Netherlands. Their answer sheets
// name a `country` and use the kinds in this list, which was written from the answer-sheet brief's vocabulary before
// any sheet existed, so it can't be fitted to one. It applies only to sheets with a country: the UK set's kinds score
// exactly as before. A kind with no check here (wetland, threatened ecological community, archaeological site, mine,
// solar farm, state priority habitat…) scores no_check: a gap, never a miss.
export const COUNTRY_KIND_CHECKS = [
  [/^natura 2000( site)?$/i, ["bio.sac", "bio.spa"], "name"],
  [/^(protected area|nature reserve)$/i, ["bio.national-sites"], "name"],
  [/^(natuurnetwerk nederland|nnn)$/i, ["bio.nature-network"], "class"],
  [/^critical habitat$/i, ["bio.us-critical-habitat"], "name"],
  [/^(national register property|heritage register place)$/i, ["heritage.listed-buildings"], "name"],
  [/^townscape$/i, ["heritage.conservation-areas"], "name"],
  [/^aboriginal heritage place$/i, ["indigenous.aboriginal-heritage"], "name"],
  [/^native title$/i, ["indigenous.native-title"], "name"],
  [/^indigenous land$/i, ["indigenous.territories"], "class"],
  [/^landscape designation$/i, ["landscape.national-landscapes", "landscape.local-designations"], "name"],
  [/^(groundwater protection area|drinking water catchment)$/i, ["water.source-protection"], "class"],
  [/^flood defen[cs]e$/i, ["water.flood-defences"], "class"],
  [/^bushfire prone area$/i, ["hazards.bushfire-prone"], "class"],
  [/^contaminated site$/i, ["ground.council-records", "ground.us-cleanup"], "class"],
  [/^superfund site$/i, ["ground.us-superfund"], "name"],
  [/^landfill$/i, ["ground.landfill"], "class"],
  [/^school$/i, ["community.schools"], "class"],
  [/^hospital$/i, ["community.health-care"], "class"],
  [/^pipeline$/i, ["material.pipelines"], "class"],
  [/^nonattainment area$/i, ["air.us-nonattainment"], "class"],
];

// A zone kind ("safeguarding zone") says what sort of area it is, not what it guards. Unless the kind names an
// aerodrome, the fact's own name decides: a zone round a pipeline is the pipelines check's, not the aerodrome and
// technical safeguarding check's (F80, 14 Dec: R19's major hazard pipeline zone was scored against the aerodrome
// check and its gap line). Read from the name, so it holds for any sheet; nothing here is fitted to one fact.
const ZONE_OF = [
  [/\bpipelines?\b/i, ["material.pipelines"], "class"],
];

// A combined kind ("SAC / SSSI", "substation / river") takes every part's checks. `country` (a country gate's sheet)
// adds the country kinds. `feature` is the fact's name, read only for zone kinds.
export function checksFor(kind, country = null, feature = null) {
  const parts = String(kind || "").split(/\s*\/\s*/).map((p) => p.trim()).filter(Boolean);
  const ids = new Set(), modes = new Set();
  const table = country ? [...KIND_CHECKS, ...COUNTRY_KIND_CHECKS] : KIND_CHECKS;
  for (const part of parts) {
    let hit = table.find(([re]) => re.test(part));
    if (hit?.[3] === "zone" && !/aerodrome/i.test(part)) hit = ZONE_OF.find(([re]) => re.test(String(feature || ""))) || hit;
    if (hit) { hit[1].forEach((x) => ids.add(x)); modes.add(hit[2]); }
  }
  return { ids: [...ids], mode: modes.has("name") ? "name" : modes.size ? "class" : null };
}

// Words that say what kind of thing a feature is, not which one. Left out before names are compared.
const KIND_WORDS = new Set(("sac spa sssi ssi ramsar site sites special area areas of conservation protection scientific " +
  "interest the and wild land wla national scenic nsa world heritage whs scheduled monument monuments listed building " +
  "buildings category garden gardens designed landscape gdl park parks registered sla local nature reserve nnr " +
  "proposed potential nearest house home river burn water loch reservoir airport aerodrome airfield wind farm farms " +
  "complex cluster to near").split(" "));
export function nameTokens(s) {
  return String(s || "").toLowerCase()
    .replace(/\((?:sm|lb|ref)?\s*\d+\)/g, " ")      // record numbers in brackets: (SM3304), (LB7160)
    .replace(/[^a-z0-9]+/g, " ").split(" ")
    .filter((w) => w && !KIND_WORDS.has(w) && !/^(sm|lb)\d+$/.test(w));
}
// Same feature by name: the distinctive words of the shorter name are in the longer one ("Caithness and Sutherland
// Peatlands SAC" and "Caithness & Sutherland Peatlands"). Two allowances, both seen in the baseline (27 Nov): a long
// word may differ by one letter (the document's "Lochgoin" is the register's "Lochgoyn"), and a shorter name of three
// or more words may have one word the other lacks ("Thame Lane railway bridge" and "Thame Lane Bridge"). Road
// numbers and short words must match exactly (A836 is not A83).
const oneEdit = (a, b) => {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
};
export function sameName(a, b) {
  const x = nameTokens(a), y = nameTokens(b);
  if (!x.length || !y.length) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const hit = short.filter((w) => long.some((v) => oneEdit(w, v))).length;
  return hit === short.length || (short.length >= 3 && hit >= short.length - 1);
}

// Same feature, named differently (Rob, 29 Nov): spelling drift between a document and a source, mostly volunteer
// mapping of Gaelic and Scots names, where vowels change and words split or join ("Loch Achadail" and "Loch
// Achadale"; "Lochbrae Reservoir" and "Loch Brae"). A general rule by kind and position, never an alias list: the
// fact's own kind words ("reservoir", "loch") are dropped from both names, spaces and vowels are ignored, and what's
// left must be the same consonants, at least four of them. No numbers (road numbers match exactly). Used only after
// sameName fails, only on features from the fact's own check, and only where the document puts the fact; the report
// says so. A feature with only a generic name ("Stream", "Water body") never stands in: that would be position alone.
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function consonantKey(name, kind = "") {
  const drop = new Set(fold(kind).split(/[^a-z]+/).filter((w) => w.length > 2));
  const words = fold(name).replace(/\([^)]*\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w && !drop.has(w));
  if (words.some((w) => /\d/.test(w))) return null;
  const key = words.join("").replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1");
  return key.length >= 4 ? key : null;
}
// Names that say only what a thing is, as OpenStreetMap features without a name are labelled.
const GENERIC = new Set("stream ditch drain canal body pond pool lake lagoon spring dam weir unnamed unknown feature".split(" "));
const isGeneric = (name) => !nameTokens(name).filter((w) => !GENERIC.has(w)).length; // "Stream", "Water body": a kind, not a name
export function namedDifferently(fact, name) {
  if (isGeneric(name)) return false;
  const a = consonantKey(fact.feature, fact.kind), b = consonantKey(name, fact.kind);
  return !!a && a === b;
}

// A numbered road (22 Dec, H19 and F95): a document writes "Interstate 10" or "New York State Route 12E" where the
// source's number is "I 10" or "NY 12E", and no word of the two matches. For a road fact only: every number in the
// fact's name is a number in the feature's, with the feature where the document puts it. Counted as found and
// flagged "named differently", like the spelling rule above. A general rule by kind and position, never an alias
// list: it can take "County Road 125" for "NY 125" at the same spot, which is why the report says so.
const numbersIn = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => /\d/.test(w)); // "a9" stays whole: the A9 is not the M9
export function sameRoadNumber(fact, name) {
  if (!/^(road|highway|motorway|street)$/i.test(String(fact.kind || "").trim())) return false;
  const want = numbersIn(fact.feature), have = new Set(numbersIn(name));
  return want.length > 0 && want.every((n) => have.has(n));
}

// Named by its council (Rob, 9 Dec): documents often name a local designation by the council that made it ("East
// Ayrshire Local Landscape Area") where the layer names the area itself ("Uplands and Moorlands") and holds the council
// in a field. The fact's name, less its designation words, must be the council in a council or authority field of the
// feature, with the feature where the document puts it. A general rule by field and position, never an alias list.
const DESIGNATION_WORDS = new Set("local regional special landscape landscapes area areas designation designations scenic value great high quality importance of the lla slla sla aglv ahlv rsa".split(" "));
export function namedByCouncil(fact, e) {
  const rest = nameTokens(fact.feature).filter((w) => !DESIGNATION_WORDS.has(w));
  if (!rest.length) return false;
  const councils = Object.entries(e.details || {}).filter(([k, v]) => /authority|council/i.test(k) && typeof v === "string").map(([, v]) => v);
  return councils.some((c) => { const t = nameTokens(c); return t.length === rest.length && t.every((w, i) => w === rest[i]); });
}

// By position alone (Rob, 30 Nov): a named fact on the site or next to it, where the source has a feature of the same
// check there with no name of its own ("Stream", "River"). Only for those two positions: further out, "something of
// this kind within 3 km" says too little. A feature with a different real name never stands in this way; it's
// another place, unless namedDifferently says it's the same one.
export const byPosition = (fact, e) => (fact.relation === "on_site" || fact.relation === "adjacent") && e.distance_km != null && inPlace(fact, e.distance_km) && isGeneric(e.name);

// Where the document puts a fact, against the nearest matching feature's distance (km from the site's edge, 0 on
// site). Documents often measure from the nearest turbine, which is further than from the boundary, so a found
// feature closer than stated is in place; one further than stated by more than the tolerance isn't.
export function inPlace(fact, km) {
  const r = fact.relation, d = fact.distance_km;
  if (r === "on_site") return km <= 0.05;
  if (r === "adjacent") return km <= 0.5;
  if (r === "distance") return km <= d + Math.max(0.5, 0.3 * d);
  if (r === "within") return km <= d + 0.5;
  return true; // position not stated
}

const evidenceOf = (record) => (record.features || []).filter((f) => f.properties?.role === "evidence").map((f) => f.properties);

// One fact against one run record.
export function scoreFact(fact, record, country = null) {
  const run = record.tobler_run || {};
  const { ids, mode } = checksFor(fact.kind, country, fact.feature);
  if (!ids.length) return { outcome: "no_check" };
  const results = (run.checks || []).filter((c) => ids.includes(c.id));
  if (!results.length) return { outcome: "check_not_run", checks: ids };
  const answered = results.filter((c) => c.state !== "not_checked");
  const datasets = new Set(results.flatMap((c) => (c.sources || [c.source]).filter(Boolean).map((s) => s.dataset)).filter(Boolean));
  const ev = evidenceOf(record).filter((e) => datasets.has(e.dataset));
  // A class fact whose name says nothing beyond its kind ("Residential properties") is matched by class.
  const byName = mode === "name" && nameTokens(fact.feature).length > 0;
  const hits = byName ? ev.filter((e) => sameName(fact.feature, e.name)) : ev;
  const reach = Math.max(0, ...results.map((c) => c.reach_km ?? 0));

  if (fact.weight === "none_expected") {
    if (!answered.length) return { outcome: "not_checked", why: results.map((c) => c.why).filter(Boolean)[0] || null };
    const within = hits.filter((e) => e.distance_km != null && e.distance_km <= (fact.distance_km ?? 0) + 1e-9);
    // A class check that found something on site but has no evidence features (peat, farmland grade) still counts.
    const onSiteClass = !byName && (fact.distance_km ?? 0) === 0 && answered.some((c) => (c.classes || []).some((k) => k.on_site));
    return within.length || onSiteClass ? { outcome: "contradicted", found: within.slice(0, 3).map((e) => `${e.name} ${e.distance_km} km`) } : { outcome: "agrees" };
  }

  if (hits.length) {
    const near = hits.reduce((a, b) => ((b.distance_km ?? 1e9) < (a.distance_km ?? 1e9) ? b : a));
    const km = near.distance_km ?? null;
    return { outcome: km != null && inPlace(fact, km) ? "found" : "found_elsewhere", name: near.name, distance_km: km };
  }
  // Named differently: counts as found, flagged, only where the document puts it (never "found elsewhere").
  if (byName) {
    const alike = ev.filter((e) => e.distance_km != null && inPlace(fact, e.distance_km) && (namedDifferently(fact, e.name) || namedByCouncil(fact, e) || sameRoadNumber(fact, e.name)));
    if (alike.length) {
      const near = alike.reduce((a, b) => (b.distance_km < a.distance_km ? b : a));
      return { outcome: "found", named_differently: true, name: near.name, distance_km: near.distance_km };
    }
    const unnamed = ev.filter((e) => byPosition(fact, e));
    if (unnamed.length) {
      const near = unnamed.reduce((a, b) => (b.distance_km < a.distance_km ? b : a));
      return { outcome: "found", by_position: true, name: near.name, distance_km: near.distance_km };
    }
  }
  // Class checks such as peat or farmland grade answer with classes, not features.
  // Their position is the nearest class: 0 if any is on the site.
  const classHits = byName ? [] : answered.filter((c) => c.state === "found").flatMap((c) => (c.classes || []).map((k) => ({ name: k.label, km: k.on_site ? 0 : k.nearest_km })));
  if (classHits.length) {
    const near = classHits.reduce((a, b) => ((b.km ?? 1e9) < (a.km ?? 1e9) ? b : a));
    return { outcome: near.km != null && inPlace(fact, near.km) ? "found" : "found_elsewhere", name: near.name, distance_km: near.km };
  }
  if (!answered.length) return { outcome: "not_checked", why: results.map((c) => c.why).filter(Boolean)[0] || null };
  if (fact.distance_km != null && reach && reach < fact.distance_km) return { outcome: "beyond_reach", reach_km: reach };
  return { outcome: "missed", checked: answered.map((c) => `${c.id}: ${c.state}${c.count ? ` ${c.count}` : ""}`) };
}

// A whole site: every fact scored, and the counts.
export function scoreSite(expected, record) {
  const rows = (expected.expected || []).map((f) => ({ fact: f, ...scoreFact(f, record, expected.country || null) }));
  const of = (w) => rows.filter((r) => r.fact.weight === w);
  const count = (list) => list.reduce((m, r) => ((m[r.outcome] = (m[r.outcome] || 0) + 1), m), {});
  const must = of("must");
  const hit = must.filter((r) => r.outcome === "found" || r.outcome === "found_elsewhere").length;
  const scored = hit + must.filter((r) => r.outcome === "missed" || r.outcome === "beyond_reach").length;
  const renamed = must.filter((r) => r.named_differently).length, unnamed = must.filter((r) => r.by_position).length;
  return {
    id: expected.id, name: expected.name, rows,
    must: { total: must.length, scored, surfaced: hit, recall: scored ? hit / scored : null, ...count(must), ...(renamed ? { named_differently: renamed } : {}), ...(unnamed ? { by_position: unnamed } : {}) },
    should: count(of("should")), none_expected: count(of("none_expected")),
  };
}

// Regressions against an earlier gate run: a must fact surfaced then and not now, or a none_expected fact that agreed
// then and is contradicted now. A first run has nothing to regress from; it sets the baseline.
export function regressions(now, before) {
  if (!before) return [];
  const key = (r) => `${r.fact.feature}|${r.fact.relation}|${r.fact.distance_km}`;
  const out = [];
  for (const site of now) {
    const old = before.find((b) => b.id === site.id);
    if (!old) continue;
    const was = new Map(old.rows.map((r) => [key(r), r.outcome]));
    for (const r of site.rows) {
      const w = was.get(key(r));
      const wasHit = w === "found" || w === "found_elsewhere";
      const isHit = r.outcome === "found" || r.outcome === "found_elsewhere";
      if (r.fact.weight === "must" && wasHit && !isHit) out.push(`${site.id}: ${r.fact.feature} was ${w}, now ${r.outcome}`);
      if (r.fact.weight === "none_expected" && w === "agrees" && r.outcome === "contradicted") out.push(`${site.id}: ${r.fact.feature} now contradicted`);
    }
  }
  return out;
}

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const where = (f) => f.relation === "on_site" ? "on site" : f.relation === "adjacent" ? "next to" : f.relation === "distance" ? `${f.distance_km} km` : f.relation === "within" ? `within ${f.distance_km} km` : f.relation === "absent" ? `none within ${f.distance_km} km` : "not stated";

// The threshold (Rob, 27 Nov): every must fact Tobler has a check for is surfaced. A miss or a fact beyond the check's
// reach fails the gate; gaps (not checked, check not run, no check) are reported apart and never fail it.
export function belowThreshold(scores) {
  return scores.flatMap((s) => s.rows.filter((r) => r.fact.weight === "must" && (r.outcome === "missed" || r.outcome === "beyond_reach")).map((r) => `${s.id}: ${r.fact.feature} ${r.outcome}`));
}

// The gate's report, for the push note and the committed results.
export function gateReport(scores, { label = "", trust = null, regressed = [], failed = [] } = {}) {
  const tot = scores.reduce((a, s) => ({ scored: a.scored + s.must.scored, hit: a.hit + s.must.surfaced, total: a.total + s.must.total, renamed: a.renamed + (s.must.named_differently || 0), unnamed: a.unnamed + (s.must.by_position || 0) }), { scored: 0, hit: 0, total: 0, renamed: 0, unnamed: 0 });
  const below = belowThreshold(scores);
  const n = (s, k) => s.must[k] || 0;
  const L = [`# Replay gate${label ? `: ${label}` : ""}`, "",
    `**Must facts surfaced:** ${tot.hit} of ${tot.scored} that Tobler has a check for (${pct(tot.scored ? tot.hit / tot.scored : null)})${tot.renamed ? `, ${tot.renamed} named differently` : ""}${tot.unnamed ? `, ${tot.unnamed} by position alone` : ""}; ${tot.total} must facts in all.`,
    `**Threshold (every must fact with a check surfaced):** ${below.length ? `failed, ${below.length} not surfaced` : "met"}.`,
    `**Regressions against the last gate run:** ${regressed.length ? regressed.length : "none"}.`, ...(failed.length ? [`**Sites that didn't run:** ${failed.join("; ")}.`] : []), "",
    "| Site | Must surfaced | Recall | Found elsewhere | Missed | Beyond reach | Not checked | Check not run | No check | None-expected contradicted |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...scores.map((s) => `| ${s.id} ${s.name} | ${s.must.surfaced} of ${s.must.scored} | ${pct(s.must.recall)} | ${n(s, "found_elsewhere")} | ${n(s, "missed")} | ${n(s, "beyond_reach")} | ${n(s, "not_checked")} | ${n(s, "check_not_run")} | ${n(s, "no_check")} | ${s.none_expected.contradicted || 0} |`),
    ""];
  if (regressed.length) L.push("## Regressions", "", ...regressed.map((r) => `- ${r}`), "");
  const missed = scores.flatMap((s) => s.rows.filter((r) => r.fact.weight === "must" && (r.outcome === "missed" || r.outcome === "beyond_reach")).map((r) => `- ${s.id}: **${r.fact.feature}** (${r.fact.kind}, ${where(r.fact)}): ${r.outcome}${r.checked ? `; ${r.checked.join(", ")}` : ""}${r.reach_km ? `; reach ${r.reach_km} km` : ""}`));
  if (missed.length) L.push("## Must facts missed", "", ...missed, "");
  const off = scores.flatMap((s) => s.rows.filter((r) => r.outcome === "found_elsewhere").map((r) => `- ${s.id}: ${r.fact.feature}: document ${where(r.fact)}, run ${r.distance_km} km (${r.name})`));
  if (off.length) L.push("## Found, not where the document puts it", "", ...off, "");
  const renamed = scores.flatMap((s) => s.rows.filter((r) => r.named_differently).map((r) => `- ${s.id}: ${r.fact.feature} (${where(r.fact)}): run has ${r.name}, ${r.distance_km} km`));
  if (renamed.length) L.push("## Found, named differently (counted as found)", "", ...renamed, "");
  const unnamed = scores.flatMap((s) => s.rows.filter((r) => r.by_position).map((r) => `- ${s.id}: ${r.fact.feature} (${where(r.fact)}): the source has an unnamed ${r.name}, ${r.distance_km} km`));
  if (unnamed.length) L.push("## Found by position alone, unnamed in the source (counted as found)", "", ...unnamed, "");
  const contra = scores.flatMap((s) => s.rows.filter((r) => r.outcome === "contradicted").map((r) => `- ${s.id}: ${r.fact.feature} (${where(r.fact)}): run found ${r.found.join("; ")}`));
  if (contra.length) L.push("## Document says none; the run found some", "", ...contra, "");
  const gaps = scores.flatMap((s) => s.rows.filter((r) => r.fact.weight === "must" && r.outcome === "not_checked").map((r) => `- ${s.id}: ${r.fact.feature}${r.why ? `: ${r.why}` : ""}`));
  if (gaps.length) L.push("## Must facts not checked (a source didn't answer)", "", ...gaps, "");
  if (trust) {
    const t = trust.counts;
    L.push("## Trust checks (scripts/log-checks.mjs)", "",
      `- Evidence not traced: ${t.untraced_evidence} of ${t.evidence}`, `- Runs naming more than one UK nation: ${t.mixed_nations} of ${t.screens}`,
      `- Open publishers not classed open: ${t.licence_mismatch} of ${t.datasets}`, `- Screens over the slow limit: ${t.slow_runs} of ${t.screens}`,
      "- Reply checks (long replies, untraced numbers) don't apply: the gate screens without a conversation.", "",
      ...Object.entries(trust.examples).filter(([k, v]) => v.length && k !== "long_replies" && k !== "untraced_numbers").flatMap(([k, v]) => [`**${k}:**`, ...v.slice(0, 6).map((e) => `- ${e}`), ""]));
  }
  return L.join("\n") + "\n";
}
