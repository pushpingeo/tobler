// The developable area (25 Nov): an area budget on an outline, from the skill's rules for the asset type and the
// person's own changes. Its checks run as a study's do (its groups are the deductions' kinds), each looking out only
// as far as its largest buffer; then the area_budget tool, and no model call.
// The hooks are described in js/workflows/index.js.
import { distancesFromInputs, readDistances } from "../reach.js";
import { areaBudget } from "../areabudget.js";
import { budgetRules, resolveDeductions, reachByCheck, classMatches, budgetSummary, netWords } from "../developable.js";
import { budgetHeadline } from "../run/reassess.js";
import { keyOf } from "../run/ids.js";
import { topicOf } from "../findings.js";
import * as K from "../checks.js";
import { groupChecks, studyPart } from "./study.js";

const KIND_LABEL = { hard: "Can't build", buffer: "Keep clear", avoid: "Avoided by default", soft: "Soft constraints" };

export default {
  kind: "budget",
  byRelevance: false, interim: false, patient: true, topicGaps: false, broughtIn: false,

  // The person's distances here are protection distances: a deduction's buffer, never how far anything looks.
  // Protection distances from the asset table where a source gives one for this place (package D), by country and, in
  // the UK, nation on real outlines; otherwise the skill's first cuts. The person's own beat both.
  async setup({ host, catalogue, table, ukAreasNear }, { entry, sk, place, i, d0 }) {
    const rules = budgetRules(sk);
    const said = readDistances(distancesFromInputs(i), { catalogue, deductions: rules.deductions, budget: true });
    const where = { countries: d0.countries || [], areas: (d0.countries || []).includes("United Kingdom") ? await ukAreasNear(host.ref, place.feature, d0, 0) : {} };
    const plan = resolveDeductions(rules, { ...i, buffers: said.protection.map((p) => ({ id: p.id, buffer_m: p.buffer_m })) }, { protection: table?.protection, where });
    for (const p of said.protection) { const d = plan.deductions.find((x) => x.id === p.id); p.line = d?.changed ? `${p.label}: ${d.changed}` : `${p.label}: ${p.buffer_m} m (doesn't apply to a ${plan.asset_label})`; }
    const reachKm = Math.max(0.05, ...[...reachByCheck(plan.deductions).values()]);
    const asset = { id: plan.asset_type, label: plan.asset_label, row: true, setting: "onshore", scale: "local", footprint_km: 0.1, extends: [],
      scale_why: `each check looks only as far as its largest buffer for ${/^general/.test(plan.asset_label) ? "a general site" : `a ${plan.asset_label}`}: a feature further out can't touch the site` };
    const groups = Object.entries(KIND_LABEL).map(([k, l]) => ({ id: k, label: l, checks: [...new Set(plan.deductions.filter((d) => d.kind === k).flatMap((d) => d.checks))] })).filter((g) => g.checks.length);
    return { entry: { ...entry, groups, budget: plan, full_study_adds: [] }, asset, said, plan, reachKm };
  },

  checksFor: groupChecks,
  // The developable area's buffers win: each check looks out only as far as its largest buffer.
  reachFor: (run) => { const m = reachByCheck(run.study.budget.deductions); return (id) => m.get(id); },

  // No model: the rules are the skill's, the geometry is the area_budget tool's.
  judge(run) {
    const { budget, plans, results, layerAnswers, catalogue, fp } = run;
    const budgetOut = budgetFrom({ budget, plans, results, layerAnswers, keyOf, catalogue, site: fp.feature });
    return { budgetOut, parsed: { json: { flags: [], data_gaps: [], checked: [] }, summary: budgetSummary(budgetOut.budget) } };
  },

  settle(run, { checkResults, budgetOut }) {
    const { study, inputs } = run;
    return { kind: study.id, parts: { ...studyPart(study, checkResults), ...(budgetOut ? { budget: budgetOut.budget } : {}) }, decision: null, order: {}, stage: inputs.stage || "", lookFor: false };
  },

  headline: budgetHeadline,
};

// The area budget from a run's checks: each deduction's features (every piece, after each source's filter and the
// deduction's classes, within its buffer), then the area_budget tool. A deduction whose checks weren't checked is
// "not checked", never zero; one with no data here says so. OpenStreetMap relations come only as a centre point, so
// they're counted apart and left out of the area. Returns the budget for the record and its shapes for the map.
export function budgetFrom({ budget, plans, results, layerAnswers, keyOf, catalogue, site }) {
  const topicOfCheck = (id) => catalogue.checks?.find((c) => c.id === id)?.topic || null;
  const ded = budget.deductions.map((d) => {
    const base = { id: d.id, label: d.label, kind: d.kind, buffer_m: d.buffer_m, reason: d.reason, topic: topicOfCheck(d.checks[0]), ...(d.distance ? { distance: d.distance } : {}), ...(d.changed ? { changed: d.changed } : {}) };
    const ps = plans.filter((p) => d.checks.includes(p.check.id));
    if (!ps.length) return { ...base, state: "not_checked", why: "no data for this place in Tobler yet" };
    const rs = ps.map((p) => results.get(p.check.id)).filter(Boolean);
    const answered = rs.filter((r) => r.state !== "not_checked");
    if (!answered.length) return { ...base, state: "not_checked", why: rs.map((r) => r.why).find(Boolean) || "not checked" };
    const geometries = [];
    const sources = [];
    let count = 0, centreOnly = 0;
    const km = (d.buffer_m || 0) / 1000;
    for (const p of ps) {
      if (results.get(p.check.id)?.state === "not_checked") continue;
      for (const s of p.sources) {
        const a = layerAnswers.get(keyOf(s));
        if (!a || a.not_checked || !a.features) continue;
        let used = 0;
        for (const f of a.features) {
          if (!K.passes(s, f)) continue;
          if (d.classes && !classMatches(K.classOf(s, f), d.classes)) continue;
          if (!f.around_site && !(f.distance_km != null && f.distance_km <= km + 1e-6)) continue;
          for (const piece of [f, ...(Array.isArray(f.pieces) ? f.pieces : [])]) {
            if (!piece.geometry) continue;
            // Overpass gives a relation only its centre; Tobler's copy has its whole shape (30 Nov: copy relations
            // were skipped too, so a loch mapped as a multipolygon took nothing off).
            if (String(piece.osm || "").startsWith("relation/") && piece.geometry.type === "Point") { centreOnly++; continue; }
            geometries.push(piece.geometry);
          }
          count++; used++;
        }
        if (used && a.meta) sources.push({ dataset: a.meta.dataset, publisher: a.meta.publisher, licence: a.meta.licence, checked_at: a.meta.checked_at });
      }
    }
    // A deduction built from several checks, one of which wasn't checked at all, is partly checked (Rob, 21 Dec): it
    // keeps what the others found, names the check that failed, and the net reads "at most" (netBound). Before, it
    // read "checked, nothing to take off" and the net as exact.
    // A check that read some of its sources and found nothing in them is "not checked" with its own partly text
    // (js/checks.js), kept as given; one that failed outright is named with its reason.
    const partly = ps.map((p) => { const r = results.get(p.check.id); if (!r) return "";
      return r.partly || (r.state === "not_checked" ? `${p.check.label || p.check.id} not checked${r.why ? ` (${String(r.why).replace(/\.$/, "")})` : ""}` : ""); }).filter(Boolean).join("; ");
    return { ...base, state: count ? "found" : "none", geometries, count, ...(centreOnly ? { centre_only: centreOnly } : {}), ...(partly ? { partly } : {}), source: sources };
  });
  for (const n of budget.not_checked || []) ded.push({ id: n.id, label: n.label, kind: n.kind || "soft", state: "not_checked", why: n.why, reason: "" });
  const b = areaBudget(site, ded);
  // Carry the extras the tool doesn't know about onto its rows.
  const extra = new Map(ded.map((d) => [d.id, d]));
  for (const row of [...b.rows, ...b.soft]) {
    const d = extra.get(row.id);
    if (d?.centre_only) row.centre_only = d.centre_only;
    if (d?.partly) row.partly = d.partly;
    if (d?.distance) row.distance = d.distance;
  }
  const feats = [];
  const rowOf = new Map([...b.rows, ...b.soft].map((r) => [r.id, r]));
  for (const [id, g] of Object.entries(b.shapes.taken)) {
    const r = rowOf.get(id);
    if (g) feats.push({ type: "Feature", geometry: g, properties: { role: "budget", part: r.kind === "soft" ? "soft" : "taken", deduction: id, label: r.label, kind: r.kind, theme: topicOf(r.topic), ha: r.ha } });
  }
  // The net figure's bound (exact, at_most, unknown) is settled here, once, and kept on the record beside net_ha.
  // When it's unknown nothing is drawn as "net": the shape would be the whole site dressed as an answer.
  const nw = netWords(b);
  if (b.shapes.net && nw.map_label) feats.push({ type: "Feature", geometry: b.shapes.net, properties: { role: "budget", part: "net", label: nw.map_label, ha: b.net_ha, net_bound: nw.bound } });
  const { shapes, ...rest } = b;
  rest.net_bound = nw.bound;
  if (nw.open.length) rest.net_open = nw.open;
  return {
    budget: { asset_type: budget.asset_type, asset_label: budget.asset_label, asset_assumed: !!budget.asset_assumed, changes: budget.changes || [], ...(budget.notes?.length ? { notes: budget.notes } : {}), ...(budget.unknown?.length ? { unknown: budget.unknown } : {}), ...rest },
    features: feats,
  };
}
