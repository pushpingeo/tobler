// The desk study's scoring (V7, 22 Dec 2026): a contamination desk study's run record against what a consultant's
// Phase 1 report said (tobler-skills eval/desk-study/<id>/expected.json, whose README says how a sheet is written).
// Pure: no network, no model.
//
// A sheet holds only what the report says. Whether Tobler could have found a source is worked out here, from the
// sheet's facts, by a rule written before the first run:
//   A  old maps: the report saw it on a map, its years overlap the maps Tobler reads everywhere (1888 to 1914), it's
//      within the check's reach, and it's a kind those maps' labels are sorted into. Tobler should find it.
//   B  open records: a landfill in a public record, in England (the one nation with a landfill layer), within reach.
//   M  maybe: a permit, an incident or a coal record that may or may not be in a layer Tobler reads; the sheet can't
//      say. Counted apart, never a miss.
//   C  out of sight: anything else, with the reason. Finding it isn't expected; saying the gap is.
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
const OLD_MAPS = "ground.gb-land-use", LANDFILL = "ground.landfill";
const km = (s) => (s.distance_m == null ? null : s.distance_m / 1000);
const near = (s) => s.where !== "off_site";

// reach: { [check id]: km } at the study's own scale. country: England, Scotland or Wales.
export function classOf(s, { country, reach }) {
  const has = (e) => s.evidence.includes(e), d = km(s), why = [];
  if (has("old_map")) {
    const [a, b] = [s.first_shown, s.last_shown ?? s.first_shown];
    if (a > MAP_YEARS[1]) why.push("later_map");
    else if (b < MAP_YEARS[0]) why.push("earlier_map");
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

// Is this record the report's source? Its kind, and its place to within the slack.
export function matches(s, p, check) {
  if (check === OLD_MAPS && !MAP_KINDS[s.kind]?.includes(p.details?.category)) return false;
  const d = km(s);
  if (near(s)) return p.distance_km <= PLACE_SLACK_KM;
  return d == null ? true : Math.abs(p.distance_km - d) <= PLACE_SLACK_KM;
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
  const cites = (f, p, check) => (f.fids || []).includes(p.fid) || (f.evidence || []).some((e) => e.check === check);
  const used = new Set();
  const sources = sheet.sources.map((s) => {
    const c = classOf(s, { country, reach }), row = { id: s.id, what: s.what, kind: s.kind, where: s.where, distance_m: s.distance_m, in_model: s.named_in_model, ...c };
    if (c.cls === "A" || c.cls === "B") {
      const check = (run.checks || []).find((x) => x.id === c.check);
      const hit = rowsOf(record, c.check).filter((p) => matches(s, p, c.check)).sort((a, b) => a.distance_km - b.distance_km);
      for (const p of hit) used.add(p.fid);
      row.outcome = hit.length ? "found" : !check || check.state === "not_checked" ? "not_checked" : "missed";
      row.hits = hit.slice(0, 4).map((p) => ({ fid: p.fid, name: p.name, km: p.distance_km }));
      row.flagged = flags.filter((f) => hit.some((p) => cites(f, p, c.check))).map((f) => f.id);
    }
    if (c.cls === "C" && !(c.why.length && c.why.every((w) => w === "too_far"))) row.gap = gapFor(s, c.why, run);
    return row;
  });
  const by = new Map(sources.map((s) => [s.id, s]));
  // A linkage the report rates moderate or more, resting on something Tobler could have seen: is a flag traced to it?
  const linkages = sheet.linkages.map((l) => {
    const seen = l.sources.map((x) => by.get(x)).filter((s) => s.cls === "A" || s.cls === "B");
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
    extra_map_records: rowsOf(record, OLD_MAPS).filter((p) => !used.has(p.fid)).length, map_records: rowsOf(record, OLD_MAPS).length,
    unanswered: (run.checks || []).filter((c) => c.state === "not_checked").map((c) => c.id),
  };
}

export function totals(scores) {
  const S = scores.flatMap((s) => s.sources), L = scores.flatMap((s) => s.linkages), n = (a, f) => a.filter(f).length;
  const AB = S.filter((s) => s.cls === "A" || s.cls === "B"), C = S.filter((s) => s.gap);
  const low = scores.filter((s) => s.low_risk_site);
  return {
    sources: S.length, visible: AB.length, found: n(AB, (s) => s.outcome === "found"), missed: n(AB, (s) => s.outcome === "missed"), visible_not_checked: n(AB, (s) => s.outcome === "not_checked"),
    flagged: n(AB, (s) => s.flagged.length), maybe: n(S, (s) => s.cls === "M"), hidden: n(S, (s) => s.cls === "C"),
    model_sources: n(S, (s) => s.in_model), model_visible: n(AB, (s) => s.in_model), model_found: n(AB, (s) => s.in_model && s.outcome === "found"),
    gaps: C.length, gaps_own: n(C, (s) => s.gap === "own"), gaps_fixed: n(C, (s) => s.gap === "fixed"), gaps_unsaid: n(C, (s) => s.gap === "unsaid"),
    serious: n(L, (l) => l.outcome !== "not_serious"), raised: n(L, (l) => l.outcome === "raised"), not_raised: n(L, (l) => l.outcome === "not_raised"), out_of_sight: n(L, (l) => l.outcome === "out_of_sight"),
    low_sites: low.length, low_flags: low.reduce((a, s) => a + s.flags.length, 0), low_likely: low.reduce((a, s) => a + s.flags.filter((f) => f.rating === "likely").length, 0),
  };
}

// The report. Held-back sites (blind) get totals only: a build chat reads this file.
export function deskReport(scores, { label, blind = false, failed = [] } = {}) {
  const t = totals(scores), out = [`# Desk study test set: ${label}`, "",
    `${scores.length} sites${failed.length ? `; didn't run: ${failed.join("; ")}` : ""}.`, "",
    `- **Sources Tobler could have seen:** ${t.visible} of the ${t.sources} the consultants name. Found ${t.found}, missed ${t.missed}, not checked ${t.visible_not_checked}; ${t.flagged} went into a linkage.`,
    `- **Of the ${t.model_sources} sources in the consultants' own risk models:** ${t.model_visible} could have been seen; ${t.model_found} found.`,
    `- **Linkages the consultants rate moderate or more:** ${t.serious}. Raised ${t.raised}, not raised though a source was in sight ${t.not_raised}, resting only on sources out of sight ${t.out_of_sight}.`,
    `- **Gaps said:** of ${t.gaps} sources out of sight, ${t.gaps_own} fall under a gap this run states itself, ${t.gaps_fixed} only under the list every study carries, ${t.gaps_unsaid} under none.`,
    `- **Over-calling:** ${t.low_flags} linkages raised on ${t.low_sites} sites the consultants rate low throughout (${t.low_likely} of them "likely").`,
    `- Not scored: ${t.maybe} permits, incidents and mining records that may or may not be in a layer Tobler reads.`];
  if (blind) return out.join("\n") + "\n";
  for (const s of scores) {
    out.push("", `## ${s.id}: ${s.decision}`, "", `The report ${s.investigation ? "recommends" : "doesn't recommend"} a ground investigation. Old-map records listed: ${s.map_records}, ${s.extra_map_records} of them matching nothing in the report. Not checked: ${s.unanswered.join(", ") || "nothing"}.`, "",
      "| Source in the report | In its model | Class | Outcome |", "|---|---|---|---|",
      ...s.sources.map((x) => `| ${x.id} ${x.what}${x.distance_m ? `, ${x.distance_m} m` : x.where === "on_site" ? ", on site" : ""} | ${x.in_model ? "yes" : "no"} | ${x.cls}${x.why?.length ? ` (${x.why.join(", ").replace(/_/g, " ")})` : ""} | ${x.outcome ? `${x.outcome.replace("_", " ")}${x.hits?.length ? `: ${x.hits.map((h) => `${h.name} ${Math.round(h.km * 1000)} m`).join("; ")}` : ""}${x.flagged?.length ? ` (${x.flagged.join(", ")})` : ""}` : x.gap ? `gap: ${x.gap}` : "not scored"} |`),
      "", ...(s.flags.length ? s.flags.map((f) => `- ${f.id} (${f.rating}) ${f.risk}${f.on_sheet ? "" : " *[no source on the sheet]*"}`) : ["- No linkages raised."]));
  }
  return out.join("\n") + "\n";
}
