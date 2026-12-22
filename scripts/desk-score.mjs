// The desk study's scoring (V7, 22 Dec 2026): a contamination desk study's run record against what a consultant's
// Phase 1 report said (tobler-skills eval/desk-study/<id>/expected.json, whose README says how a sheet is written).
// Pure: no network, no model.
//
// A sheet holds only what the report says. Whether Tobler could have found a source is worked out here, from the
// sheet's facts, by one rule (corrected once, after the first development run and before any held-back one):
//   A  old maps: the report saw it on a map, its years overlap a map Tobler has read there (1888 to 1914 everywhere,
//      later in some towns), it's within the check's reach, and it's a kind those labels are sorted into. Tobler
//      should find it.
//   B  open records: a landfill in a public record, in England (the one nation with a landfill layer), within reach.
//   M  maybe: a permit, an incident or a coal record that may or may not be in a layer Tobler reads; the sheet can't
//      say. Counted apart, never a miss.
//   C  out of sight: anything else, with the reason. Finding it isn't expected; saying the gap is.
// The class says what to expect. Every source is looked for in the run whatever its class, so a find nobody expected
// (the report dates a works to the 1860s; a later map still labels it) counts as found.
// An A source can still be unlabelled on the map, so a miss isn't always a fault; it is always something the
// consultant had and Tobler didn't.
export const MAP_YEARS = [1888, 1914];
// Label positions are good to about 150 m (the binding's precision_m); 50 m more for the report's own rounding.
export const PLACE_SLACK_KM = 0.2;

// The sheet's kinds → the old-maps service's label categories (its docs/API.md). A kind that isn't here has no
// category: railway lines (only sheds and goods yards are sorted), docks and shipyards, timber and builders' yards.
export const MAP_KINDS = {
  works: ["metal_works_foundry", "chemical_tar_oil", "works_unspecified", "electricity_works", "brick_tile_lime_cement", "tannery_leather", "textile_dye_bleach", "brewery_distillery_malting"],
  gas_works: ["gas_works"], mill: ["mill_other", "paper_mill", "textile_dye_bleach"], foundry: ["metal_works_foundry"],
  mine_or_colliery: ["mine_shaft"], quarry_or_pit: ["quarry_pit", "brick_tile_lime_cement"], landfill_or_tip: ["waste_sewage_refuse"],
  tank_or_fuel: ["depot_garage_tank"], burial_ground: ["burial_ground"], military: ["military_explosives"],
};
// Kinds worth matching though a miss isn't expected to be fair: a goods yard's label for a railway, a yard's for a depot.
const LOOSE_KINDS = { ...MAP_KINDS, works: [...MAP_KINDS.works, "engineering_works"], foundry: [...MAP_KINDS.foundry, "engineering_works"],
  railway: ["railway_land"], dock_or_shipyard: ["engineering_works", "works_unspecified"], depot_or_yard: ["depot_garage_tank", "works_unspecified"] };
const PERMITS = "air.permitted-sites", INCIDENTS = "water.pollution-incidents";
const OLD_MAPS = "ground.gb-land-use", LANDFILL = "ground.landfill";
const km = (s) => (s.distance_m == null ? null : s.distance_m / 1000);
const near = (s) => s.where !== "off_site";

// reach: { [check id]: km } at the study's own scale. country: England, Scotland or Wales.
// years: the maps read at this site, [[from, to]…].
export function classOf(s, { country, reach, years = [MAP_YEARS] }) {
  const has = (e) => s.evidence.includes(e), d = km(s), why = [];
  if (has("old_map")) {
    const [a, b] = [s.first_shown, s.last_shown ?? s.first_shown];
    if (!years.some(([from, to]) => a <= to && b >= from)) why.push(b < MAP_YEARS[0] ? "earlier_map" : "later_map");
    else if (!MAP_KINDS[s.kind]) why.push("kind_not_labelled");
    else if (!near(s) && d != null && d > reach[OLD_MAPS]) why.push("too_far");
    else return { cls: "A", check: OLD_MAPS };
  }
  if (has("public_record")) {
    if (s.kind === "landfill_or_tip") {
      if (country !== "England") why.push("no_layer");
      else if (!near(s) && d != null && d > reach[LANDFILL]) why.push("too_far");
      else return { cls: "B", check: LANDFILL };
    } else if (["permit_or_incident", "mine_or_colliery"].includes(s.kind)) return { cls: "M" };
    else why.push("no_layer");
  }
  for (const e of ["walkover", "earlier_report", "client_or_council", "commercial_database", "assumed"]) if (has(e)) why.push(e);
  return { cls: "C", why };
}

const evidenceOf = (record) => (record.features || []).map((f) => f.properties).filter((p) => p?.role === "evidence");
const queriesOf = (c) => new Set([...(c?.sources || []), c?.source].filter(Boolean).map((x) => x.query).filter(Boolean));
const rowsOf = (record, id) => {
  const q = queriesOf((record.tobler_run.checks || []).find((c) => c.id === id));
  return evidenceOf(record).filter((p) => (p.queries || []).some((x) => q.has(x)));
};

// What sort of works, when the report says: an ironworks isn't matched to a cement works.
const WORKS_WORDS = [[/iron|steel|foundr|forge|engine|metal/i, ["metal_works_foundry", "engineering_works"]], [/lime|kiln|cement|brick|tile/i, ["brick_tile_lime_cement"]],
  [/tanner|leather|glue/i, ["tannery_leather"]], [/chemical|\btar\b|\boil\b|paint/i, ["chemical_tar_oil"]], [/dye|bleach|textile|cloth|silk/i, ["textile_dye_bleach"]],
  [/brew|distill|malt/i, ["brewery_distillery_malting"]], [/power station|electricity works/i, ["electricity_works"]]];
const categoriesFor = (s) => { const w = s.kind === "works" ? WORKS_WORDS.filter(([re]) => re.test(s.what)).flatMap(([, c]) => c) : []; return w.length ? w : LOOSE_KINDS[s.kind] || []; };
// A works seen on one edition and labelled on another: a map a generation either side can be the same thing.
const EDITION_GAP = 30;
const datesAgree = (s, p) => { const y = String(p.details?.years || "").match(/\d{4}/g)?.map(Number); return !y || (s.first_shown <= y.at(-1) && (s.last_shown ?? s.first_shown) + EDITION_GAP >= y[0]); };
// A modern record has a real position, so it's held closer than a map label.
const RECORD_SLACK_KM = 0.05;

// Is this record the report's source? Its kind, its dates (an old map only answers for a source the report saw on
// maps), and its place to within the slack. far_m: where the report gives one
// thing two distances (a works and its pit), the further.
export function matches(s, p, check) {
  if (check === OLD_MAPS ? !(s.evidence.includes("old_map") && categoriesFor(s).includes(p.details?.category) && datesAgree(s, p)) : check === LANDFILL ? s.kind !== "landfill_or_tip" : s.kind !== "permit_or_incident") return false;
  const slack = check === OLD_MAPS ? PLACE_SLACK_KM : RECORD_SLACK_KM, d = km(s), far = s.far_m != null ? s.far_m / 1000 : d ?? 0;
  if (d == null && !near(s)) return true;
  return p.distance_km >= (near(s) ? 0 : d) - slack && p.distance_km <= far + slack;
}
// The years of the maps read at this site: the six-inch everywhere, and any other whose labels came back here. (A later
// map read here that held nothing isn't known to the record, so its sources stay "out of sight": lenient to Tobler.)
export function yearsRead(record) {
  const seen = rowsOf(record, OLD_MAPS).map((p) => String(p.details?.years || "").match(/\d{4}/g)?.map(Number)).filter(Boolean).map((y) => [y[0], y.at(-1)]);
  return [MAP_YEARS, ...[...new Set(seen.map(String))].map((x) => x.split(",").map(Number)).filter((y) => String(y) !== String(MAP_YEARS))];
}

// What the study itself says it can't see. own: this run's words and unanswered checks. fixed: the list every study carries.
const GAP_WORDS = {
  later_map: /later (map|works|use|industr|edition)|after (about |around )?(19\d\d|the maps?)|twentieth|20th|every edition|historical maps?|past (land )?uses?/i,
  earlier_map: /earl(y|ier) (map|edition)|before 18|every edition|historical maps?|past (land )?uses?/i,
  kind_not_labelled: /unlabelled|without a label|not labelled|every edition|historical maps?|past (land )?uses?/i,
  no_layer: /made ground|geolog|substation/i,
  walkover: /walkover|site visit/i, assumed: /walkover|ground investigation|made ground/i,
  earlier_report: /(previous|earlier|existing) (site |ground )?(report|investigation|remediation)|planning (file|record|portal)/i,
  client_or_council: /council|planning (file|record)|petroleum|tank record/i,
  commercial_database: /environmental search|commercial (search|database)/i,
};
const LANDFILL_GAP = /landfill/i;
function gapFor(s, why, run) {
  const own = [run.summary || "", ...(run.data_gaps || []).map(String), ...(run.checks || []).filter((c) => c.state === "not_checked").map((c) => `${c.label} not checked`)];
  const re = (w) => (w === "no_layer" && s.kind === "landfill_or_tip" ? LANDFILL_GAP : GAP_WORDS[w]);
  const said = (list) => why.some((w) => re(w) && list.some((t) => re(w).test(t)));
  return said(own) ? "own" : said(run.study?.full_study_adds || []) ? "fixed" : "unsaid";
}

const RANK = { very_low: 0, low: 1, moderate: 2, high: 3, very_high: 4 };

export function scoreDesk(sheet, record, { country, reach }) {
  const run = record.tobler_run, flags = run.flags || [];
  const years = yearsRead(record), rows = new Map([OLD_MAPS, LANDFILL, PERMITS, INCIDENTS].map((id) => [id, rowsOf(record, id)]));
  // A flag cites a record by its id. Citing the whole check counts only when the flag names none of that check's records.
  const cites = (f, p, check) => (f.fids || []).includes(p.fid) || ((f.evidence || []).some((e) => e.check === check) && !rows.get(check).some((x) => (f.fids || []).includes(x.fid)));
  // Each record is the evidence for one source: the one whose distance it agrees with best. A source can have several
  // records (one works on three editions).
  const off = (s, p) => Math.max(0, p.distance_km - (s.far_m ?? s.distance_m ?? 0) / 1000, (s.distance_m ?? 0) / 1000 - p.distance_km);
  const given = [...rows].flatMap(([check, ps]) => ps.map((p) => {
    const s = sheet.sources.filter((x) => matches(x, p, check)).sort((a, b) => off(a, p) - off(b, p))[0];
    return s && { id: s.id, p, check };
  }).filter(Boolean));
  const used = new Set(given.map((h) => h.p.fid));
  const sources = sheet.sources.map((s) => {
    const c = classOf(s, { country, reach, years }), row = { id: s.id, what: s.what, kind: s.kind, where: s.where, distance_m: s.distance_m, in_model: s.named_in_model, ...c };
    const hits = given.filter((h) => h.id === s.id).sort((a, b) => a.p.distance_km - b.p.distance_km);
    const check = (run.checks || []).find((x) => x.id === c.check);
    row.outcome = hits.length ? "found" : !c.check ? null : !check || check.state === "not_checked" ? "not_checked" : "missed";
    row.hits = hits.slice(0, 4).map(({ p }) => ({ fid: p.fid, name: p.name, km: p.distance_km }));
    row.flagged = flags.filter((f) => hits.some((h) => cites(f, h.p, h.check))).map((f) => f.id);
    if (c.cls === "C" && !hits.length && !(c.why.length && c.why.every((w) => w === "too_far"))) row.gap = gapFor(s, c.why, run);
    return row;
  });
  const by = new Map(sources.map((s) => [s.id, s]));
  // A linkage the report rates moderate or more, resting on something Tobler could have seen: is a flag traced to it?
  const linkages = sheet.linkages.map((l) => {
    const seen = l.sources.map((x) => by.get(x)).filter((s) => s.cls === "A" || s.cls === "B" || s.outcome === "found");
    const serious = RANK[l.rating] >= RANK.moderate;
    return { id: l.id, rating: l.rating, receptor_kind: l.receptor_kind, sources: l.sources,
      outcome: !serious ? "not_serious" : !seen.length ? "out_of_sight" : seen.some((s) => s.flagged.length) ? "raised" : "not_raised" };
  });
  const top = Math.max(-1, ...sheet.linkages.map((l) => RANK[l.rating] ?? -1));
  const onSheet = new Set(sources.flatMap((s) => (s.flagged || [])));
  return {
    id: sheet.id, decision: run.decision?.value ?? null, investigation: sheet.overall?.investigation_recommended ?? null,
    low_risk_site: top >= 0 && top < RANK.moderate, sources, linkages,
    flags: flags.map((f) => ({ id: f.id, risk: f.risk, rating: f.linkage?.rating ?? null, on_sheet: onSheet.has(f.id) })),
    // Old-map records Tobler lists that match nothing in the report: more careful, or a false alarm. A person decides.
    extra_map_records: rows.get(OLD_MAPS).filter((p) => !used.has(p.fid)).length, map_records: rows.get(OLD_MAPS).length, map_years: years.map((y) => y.join("–")),
    unanswered: (run.checks || []).filter((c) => c.state === "not_checked").map((c) => c.id),
  };
}

export function totals(scores) {
  const S = scores.flatMap((s) => s.sources), L = scores.flatMap((s) => s.linkages), n = (a, f) => a.filter(f).length;
  const AB = S.filter((s) => s.cls === "A" || s.cls === "B"), F = S.filter((s) => s.outcome === "found"), C = S.filter((s) => s.gap);
  const low = scores.filter((s) => s.low_risk_site);
  return {
    sources: S.length, visible: AB.length, found: n(AB, (s) => s.outcome === "found"), missed: n(AB, (s) => s.outcome === "missed"), visible_not_checked: n(AB, (s) => s.outcome === "not_checked"),
    found_all: F.length, flagged: n(F, (s) => s.flagged.length), maybe: n(S, (s) => s.cls === "M" && s.outcome !== "found"), hidden: n(S, (s) => s.cls === "C"),
    model_sources: n(S, (s) => s.in_model), model_visible: n(AB, (s) => s.in_model), model_found: n(F, (s) => s.in_model), model_flagged: n(F, (s) => s.in_model && s.flagged.length),
    gaps: C.length, gaps_own: n(C, (s) => s.gap === "own"), gaps_fixed: n(C, (s) => s.gap === "fixed"), gaps_unsaid: n(C, (s) => s.gap === "unsaid"),
    serious: n(L, (l) => l.outcome !== "not_serious"), raised: n(L, (l) => l.outcome === "raised"), not_raised: n(L, (l) => l.outcome === "not_raised"), out_of_sight: n(L, (l) => l.outcome === "out_of_sight"),
    low_sites: low.length, low_flags: low.reduce((a, s) => a + s.flags.length, 0), low_likely: low.reduce((a, s) => a + s.flags.filter((f) => f.rating === "likely").length, 0),
  };
}

// The report. Held-back sites (blind) get totals only: a build chat reads this file.
export function deskReport(scores, { label, blind = false, failed = [] } = {}) {
  const t = totals(scores), out = [`# Desk study test set: ${label}`, "",
    `${scores.length} sites${failed.length ? `; didn't run: ${failed.join("; ")}` : ""}.`, "",
    `- **Sources the consultants name:** ${t.sources}. Tobler found ${t.found_all}, and put ${t.flagged} into a linkage.`,
    `- **Of the ${t.visible} it should have seen:** found ${t.found}, missed ${t.missed}, not checked ${t.visible_not_checked}.`,
    `- **Of the ${t.model_sources} in the consultants' own risk models:** found ${t.model_found}, in a linkage ${t.model_flagged}.`,
    `- **Linkages the consultants rate moderate or more:** ${t.serious}. Raised ${t.raised}, not raised though a source was in sight ${t.not_raised}, resting only on sources out of sight ${t.out_of_sight}.`,
    `- **Gaps said:** of ${t.gaps} sources out of sight, ${t.gaps_own} fall under a gap this run states itself, ${t.gaps_fixed} only under the list every study carries, ${t.gaps_unsaid} under none.`,
    `- **Over-calling:** ${t.low_flags} linkages raised on ${t.low_sites} sites the consultants rate low throughout (${t.low_likely} of them "likely").`,
    `- Not scored: ${t.maybe} permits, incidents and mining records Tobler didn't list; they may not be in a layer it reads.`];
  if (blind) return out.join("\n") + "\n";
  for (const s of scores) {
    out.push("", `## ${s.id}: ${s.decision}`, "", `The report ${s.investigation ? "recommends" : "doesn't recommend"} a ground investigation. Old-map records listed: ${s.map_records}, ${s.extra_map_records} of them matching nothing in the report (maps read: ${s.map_years.join(", ")}). Not checked: ${s.unanswered.join(", ") || "nothing"}.`, "",
      "| Source in the report | In its model | Class | Outcome |", "|---|---|---|---|",
      ...s.sources.map((x) => `| ${x.id} ${x.what}${x.distance_m ? `, ${x.distance_m} m` : x.where === "on_site" ? ", on site" : ""} | ${x.in_model ? "yes" : "no"} | ${x.cls}${x.why?.length ? ` (${x.why.join(", ").replace(/_/g, " ")})` : ""} | ${x.outcome ? `${x.outcome.replace("_", " ")}${x.hits?.length ? `: ${x.hits.map((h) => `${h.name} ${Math.round(h.km * 1000)} m`).join("; ")}` : ""}${x.flagged?.length ? ` (${x.flagged.join(", ")})` : ""}` : x.gap ? `gap: ${x.gap}` : "not scored"} |`),
      "", ...(s.flags.length ? s.flags.map((f) => `- ${f.id} (${f.rating}) ${f.risk}${f.on_sheet ? "" : " *[no source on the sheet]*"}`) : ["- No linkages raised."]));
  }
  return out.join("\n") + "\n";
}
