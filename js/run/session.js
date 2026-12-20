// The page's screening service (createScreening): runs, previews, re-runs and re-assessing on one host (moved from js/ntrrun.js, H14, 14 Dec 2026; no logic changed).
import { ASSET_TYPES, MAX_KM, chooseAsset, distancesFromInputs, readDistances, resolveReaches, runDistancesLine } from "../reach.js";
import * as CC from "../countryconfig.js";
import * as K from "../checks.js";
import { OUTSIDE_PROFILE, configFor, gatherChecks, isArea, openRun, positionsWords, runScreening } from "../ntrrun.js";
import * as R from "../reference.js";
import * as U from "../units.js";
import { areasNear } from "../ukareas.js";
import { assetTableOf, catalogueOf } from "../screenconfig.js";
import { evidenceOf } from "./reassess.js";
import { WORKFLOWS, workflowOf } from "../workflows/index.js";
import { elevationLine } from "../elevation.js";
import { gapWords } from "../gaps.js";
import { headlineFor, isRelevanceRun, relevanceLine, riskLine, sourceNote } from "../relevance.js";
import { nearestOfEach } from "../nearestofeach.js";
import { offerFor } from "../bringin.js";
import { layersForRun } from "../placelayers.js";
import { placeRole } from "../siterole.js";
import { presentationLine } from "../presentation.js";
import { runDiff } from "../rundiff.js";
import { runJoins } from "../joins.js";
import { seaLines } from "../seavalues.js";
import { siteChange } from "../outofdate.js";
import { skillReady } from "../skillref.js";
import { topicOf } from "../findings.js";
import * as turf from "../vendor/turf.js";
import { runKey, resolveRun } from "../runkey.js";

// The screening service the conversation's screen_site and get_run tools call. table: catalogue/assets.json;
// skill: the parsed NTR skill. onRun(record, place) shows the card; onEvent reports progress.
// skillFor(name): another parsed skill, for studies (the profile's skills_offered names each study's skill).
export function createScreening({ host, table, skill, skillFor = () => null, callClaude, model = "", onRun = () => {}, onEvent = () => {}, now }) {
  // Screens held, by key (js/runkey.js: site and number; the working set, 19 Dec): two open sites can each have an R1.
  const runs = new Map();
  const hold = (record) => runs.set(runKey(record), record);
  // A screen named by the model or the person: one resolver for get_run, bring_in_layers and replaces (js/runkey.js).
  const siteName = (id) => host.places?.().find((p) => p.id === id)?.name || "that site";
  const placeIdOf = (site) => (site == null || site === "" ? null : (host.findPlace?.(site)?.id ?? `?${site}`));
  const resolve = (name, { site = null, placeId = null, write = false } = {}) => {
    const pid = placeId ?? placeIdOf(site);
    if (typeof pid === "string" && pid.startsWith("?")) return { error: `No site called "${site}" is open.`, candidates: [] };
    return resolveRun(runs.values(), name, { site: pid, focus: host.focusedPlaceId?.() ?? null, write, siteName });
  };
  let n = 0;
  // The screen config (js/screenconfig.js) and the two older shapes code still reads from it.
  const config = () => configFor(host, table);
  const catalogue = () => catalogueOf(config());
  const tableNow = () => assetTableOf(config());
  // Every new run of a skill on a place is linked to the last one, edited or not, and compared with it in code, so
  // the card and the reply can say what changed and why (plan item 1, 25 Nov: reruns changed with no explanation).
  // The layers a later screen or study reads as brought in: the place's own (js/placelayers.js; step 2 part 2, Rob 19
  // Dec), whatever kind of run brought them in, with any the place hasn't picked up yet from the runs held here. Was
  // only the latest run of the same kind (before 19 Dec). Area budgets never read them (their workflow's broughtIn).
  const carried = (place) => layersForRun(place, [...runs.values()].filter((o) => place.id != null && o.tobler_run.place_id === place.id));
  const linkPrevious = (record, place, i, kind) => {
    const old = (i.replaces && place.id != null ? resolveRun(runs.values(), i.replaces, { site: place.id }).record : null)
      || [...runs.values()].reverse().find((o) => (o.tobler_run.kind || "ntr-screen") === kind && place.id != null && o.tobler_run.place_id === place.id && !o.tobler_run.replaced_by);
    if (!old || old === record) return;
    const ch = siteChange(old, place);
    const r = record.tobler_run;
    // A screen asked as something else (a wind farm, then housing) answers a different question (tidy C17, 8 Dec): it
    // follows the earlier run, doesn't replace it, and isn't compared with it (a diff would read every difference as
    // a change). Both stay current.
    const was = old.tobler_run.site?.asset_label, now = r.site?.asset_label;
    if (!i.replaces && was && now && was !== now) {
      r.follows = { run: old.tobler_run.id, why: `a different question from ${old.tobler_run.id}: asked as ${was} then, ${now} now` };
      return;
    }
    r.replaces = { run: old.tobler_run.id, why: ch ? `the site was edited after it ran (${ch.text})` : "run again on the same site" };
    // Which checks moved, line by line, for the card.
    if (r.checks) r.replaces.checks_changed = K.checksChanged(old.tobler_run.checks || [], r.checks);
    r.replaces.diff = runDiff(old, record, { siteChanged: ch?.text || null });
    old.tobler_run.replaced_by = r.id;
  };
  // After a screen or a study, the atlas is searched for what wasn't checked, and what it has is offered (plan item 1,
  // 26 Nov; js/bringin.js). A failed search is said, never hidden; it doesn't fail the run.
  const offerOpts = (atlas) => { const pats = host.trusted?.publishers?.patterns || []; return { atlas: atlas || null, host, catalogue: catalogue(),
    allow: { esri: !!host.esriLicence?.(), nonCommercial: !!host.nonCommercial?.(), shareAlike: host.shareAlike?.() !== false }, trusted: pats.length ? new RegExp(pats.join("|"), "i") : null, ...(now ? { now } : {}) }; };
  const offer = async (record, atlas = host.atlas) => {
    onEvent({ type: "offer_start", run: record.tobler_run.id });
    try {
      record.tobler_run.offer = await offerFor(record, offerOpts(atlas));
    } catch (e) {
      record.tobler_run.offer = { at: (now || (() => new Date().toISOString()))(), searched: [], items: [], nothing: [], failed: [], state: "none", error: String(e.message || e).slice(0, 160) };
    }
    onEvent({ type: "offer", run: record.tobler_run.id, offered: record.tobler_run.offer.items.length });
  };
  // The gap search starts while the model judges (9 Dec, Rob: a screen seemed to hang at the end, searching for what
  // wasn't checked). Most gaps are the checks' own, known before the judgement; only the few kinds the analyst names
  // (look_for) wait for it. So the same search is run early on the interim record, through an atlas that remembers
  // its answers for this run, and thrown away; the search after the judgement is the one that counts, unchanged, and
  // finds most of its answers already in. A failed call isn't remembered, so it is asked again.
  const rememberingAtlas = () => {
    const base = host.atlas;
    if (!base) return null;
    const seen = new Map();
    return (tool, args) => {
      const k = `${tool}|${JSON.stringify(args)}`;
      if (!seen.has(k)) { const p = Promise.resolve().then(() => base(tool, args)); p.catch(() => seen.delete(k)); seen.set(k, p); }
      return seen.get(k);
    };
  };
  // The early record drawn while the model judges carries its site from the start (js/runkey.js keys screens by site
  // and number; the place id was only set once the run finished, so the early card's key didn't match the finished one).
  const ofPlace = (place, fn) => (ev) => {
    if (ev?.type === "checks_done" && typeof ev.record === "function") {
      const get = ev.record;
      ev = { ...ev, record: async () => { const r = await get(); if (r?.tobler_run && r.tobler_run.place_id == null) r.tobler_run.place_id = place.id ?? null; return r; } };
    }
    return fn(ev);
  };
  const searchEarly = (atlas) => (ev) => {
    if (ev.type === "checks_done" && atlas) Promise.resolve().then(() => ev.record()).then((interim) => offerFor(interim, offerOpts(atlas))).catch(() => {});
    onEvent(ev);
  };
  // What a screen is for and how far the person said to look, from what was asked: used by the run and by its
  // preview, so the plan shown before a run is the plan the run follows.
  // What a run of each kind is for (js/workflows/: its asset, the person's distances read for it, its entry), used by
  // the run and by its preview, so the plan shown before a run is the plan the run follows.
  const ctx = (table = tableNow()) => ({ host, catalogue: catalogue(), table, ukAreasNear });
  const screenSetup = async (i, place, tb) => {
    const d0 = await R.describe(host.ref, place.feature);
    return { d0, ...WORKFLOWS.screen.setup(ctx(tb), { i, d0 }) };
  };
  const studySetup = (entry, i) => WORKFLOWS.study.setup(ctx(), { entry, i });
  const budgetSetup = async (entry, sk, place, i, d0) => {
    const b = await WORKFLOWS.budget.setup(ctx(), { entry, sk, place, i, d0 });
    return { said: b.said, plan: b.plan, reachKm: b.reachKm, asset: b.asset, studyEntry: b.entry };
  };
  return {
    runs,
    offer,
    // What a run would do, before it runs (plan step 2, 1 Dec): the same setup and the run's own first two stages
    // (openRun, gatherChecks), which fetch nothing. entry: the study, or null for a screen. Never throws: a plan that
    // can't be worked out comes back as { unknown }, and the run itself will say why.
    async preview(i, place, entry = null) {
      try {
        const site = { name: place.name, feature: place.feature, origin: place.origin };
        const base = { host, site, callClaude: async () => { throw new Error("a preview asks no model"); }, runId: "preview" };
        let run, extra = {};
        if (!entry) {
          const sk = typeof skill === "function" ? skill() : skill;
          const tb = tableNow();
          if (!skillReady(sk) || !tb?.assets || !Object.keys(tb.assets).length) return { unknown: "the screening method hasn't loaded yet" };
          const { assetId, planned, asset, said } = await screenSetup(i, place, tb);
          run = openRun({ ...base, asset, said, skill: sk, inputs: { asset_type: assetId || "other", extent: i.extent === "inside" ? "inside" : "around" } });
          extra = { asset_label: assetId ? tb.assets[assetId].label : planned || null };
        } else {
          const sk = skillFor(entry.skill);
          if (!skillReady(sk) || !catalogue()?.checks?.length) return { unknown: `the ${entry.label.toLowerCase()} method hasn't loaded yet` };
          const d0 = await R.describe(host.ref, place.feature);
          if (entry.kind === "budget") {
            // The run itself refuses these with its own words; the plan only says it can't be worked out here.
            if (!isArea(place.feature) || placeRole(place.origin || {}, place.feature.geometry).role === "search_area" || d0.offshore) return { unknown: "needs_outline" };
            const b = await budgetSetup(entry, sk, place, i, d0);
            run = openRun({ ...base, asset: b.asset, said: b.said, skill: sk, study: b.studyEntry, inputs: { asset_type: b.plan.asset_type, extent: "around" } });
            extra = { asset_label: b.plan.asset_label, asset_assumed: !!b.plan.asset_assumed, deductions: b.plan.deductions.filter((d) => d.kind !== "soft").length, soft: b.plan.deductions.filter((d) => d.kind === "soft").length,
              // Their names, so the plan can say exactly what will be looked for (Rob, 1 Dec).
              names: b.plan.deductions.filter((d) => d.kind !== "soft").map((d) => d.label), soft_names: b.plan.deductions.filter((d) => d.kind === "soft").map((d) => d.label) };
          } else {
            if (entry.setting === "land" && d0.offshore) return { unknown: "offshore" };
            const st = studySetup(entry, i);
            run = openRun({ ...base, asset: st.asset, said: st.said, skill: sk, study: entry, inputs: { asset_type: "other", extent: "around" } });
          }
        }
        await gatherChecks(run, { preview: true });
        const noData = run.plans.filter((p) => K.unsourced(p)).length;
        // Each check by name, so a plan can be read and agreed, not only counted (9 Dec, a tester through MCP: "48
        // checks, 12 with no data" gave the person nothing to say yes to): its topic, how far it looks (null where it
        // reads the site itself), whether it's a must-check, and for one with no data here, why. And what the person
        // changed, in the run's own words.
        const list = run.plans.map((p) => {
          const u = K.unsourced(p);
          return { check: p.check.id, topic: K.topicLabel(run.catalogue, p.check.topic), label: p.check.label, reach_km: p.check.answer === "value_at_site" ? null : p.reach_km ?? null,
            ...((p.must ?? !!p.check.must) ? { must: true } : {}), ...(u ? { no_data: u.why } : {}) };
        });
        const changes = (run.reachRec.changes || []).map((c) => c.line).filter(Boolean);
        // The layers this run will read as brought in, by name, so the plan card can say "and 2 layers you brought in"
        // (part 2, Rob 19 Dec). Not for a budget, which never reads them.
        const brought = run.workflow.broughtIn ? carried(place).map((l) => ({ dataset: l.dataset, publisher: l.publisher || null })) : [];
        if (brought.length) extra = { ...extra, brought_in: brought };
        return { checks: run.plans.length, no_data: noData, range: run.reachRec.range, furthest_km: run.reachRec.furthest_km, inside: !!run.inside, offshore: !!run.offshore,
          ...(run.fp.note ? { footprint_note: run.fp.note } : {}), ...extra, list, ...(changes.length ? { changes } : {}) };
      } catch (e) {
        return { unknown: String(e.message || e).slice(0, 160) };
      }
    },
    // An asset type's label ("solar farm"), from the asset table.
    assetLabel(id) { return tableNow()?.assets?.[id]?.label || null; },
    // The asset table itself, for reading what's planned from the person's words (js/assetwords.js).
    assetTable() { return tableNow(); },
    // A run saved in this browser (js/projectstore.js), put back on reload: the analyst can read it again, and new
    // runs carry on numbering after it (R3 after R1 and R2), so ids never repeat in a project.
    // A run the page holds only in slim form (slim-first, 18 Dec): its id is taken, so a new run never reuses it, but
    // the session doesn't hold it, so nothing (the comparison with the last run) reads a slim record. Brought-in layers come
    // from the place itself (js/placelayers.js), so a slim screen's layers still reach the next run.
    reserve(id) {
      const k = +String(id || "").replace(/^R/, "");
      if (Number.isFinite(k) && k > n) n = k;
    },
    restore(record) {
      const id = record?.tobler_run?.id;
      if (!id) return;
      hold(record);
      const k = +String(id).replace(/^R/, "");
      if (Number.isFinite(k) && k > n) n = k;
    },
    async screen(i, place) {
      const sk = typeof skill === "function" ? skill() : skill;
      const tb = tableNow();
      if (!skillReady(sk) || !tb?.assets || !Object.keys(tb.assets).length) throw new Error("The screening method or the asset table hasn't loaded yet; try again in a moment.");
      const { d0, assetId, planned, site, asset, said } = await screenSetup(i, place, tb);
      const id = `R${++n}`;
      // For the page's progress line: what's being screened, so it can say roughly how long it takes.
      onEvent({ type: "screen_start", run: id, site: place.name, setting: site.offshore ? "offshore" : "onshore",
        inside: i.extent === "inside" && /Polygon/.test(place.feature.geometry.type), wider_km: furthestFor(catalogue(), asset, said, null, { practice: config().practice, countries: d0.countries || [] }) });
      const atlas = rememberingAtlas();
      const record = await runScreening({
        host, site: { name: place.name, feature: place.feature, origin: place.origin }, asset, said, skill: sk, callClaude, model, runId: id, onEvent: ofPlace(place, searchEarly(atlas)), ...(now ? { now } : {}), broughtIn: carried(place),
        inputs: { asset_type: assetId || "other", asset_label: assetId ? tb.assets[assetId].label : planned || "site of unknown type", asset_assumed: assetId ? !!i.assumed : !planned,
          ...(planned ? { outside_profile: host.profile?.()?.wording?.outside || OUTSIDE_PROFILE } : {}),
          stage: i.stage || "", capacity_mw: site.capacity_mw, tip_height_m: site.tip_height_m, focus: i.focus || "", extent: i.extent === "inside" ? "inside" : "around",
          ...(i.asset_from ? { asset_from: i.asset_from } : {}) },
      });
      if (i.extent === "inside" && !isArea(place.feature)) record.tobler_run.note_scope = "Inside only applies to areas, so this point or line was screened with its surroundings.";
      record.tobler_run.place_id = place.id ?? null;
      record.tobler_run.place_geometry_at_run = JSON.stringify(place.feature.geometry);
      // What was asked, so the run can be repeated as it was once the site is edited (js/outofdate.js).
      record.tobler_run.inputs = { asset_type: assetId || "other", assumed: assetId ? !!i.assumed : !planned, ...(planned ? { planned } : {}), ...(i.asset_from ? { asset_from: i.asset_from } : {}), stage: i.stage || "", focus: i.focus || "",
        ...(distancesFromInputs(i).length ? { distances: distancesFromInputs(i) } : {}) };
      // A re-run after the site was edited: which run it replaces, and why. From the card's re-run button (replaces),
      // or found here when the analyst screens a place again whose latest run is out of date.
      linkPrevious(record, place, i, "ntr-screen");
      await offer(record, atlas || host.atlas);
      hold(record);
      onRun(record, place);
      return WORKFLOWS.screen.headline(record);
    },
    // A study (the profile's skills_offered entry: the contamination desk study) on a place on land: only its checks,
    // at its own distances, then one judgement. It shares the run numbering, card, report and share link.
    async study(entry, place, i = {}) {
      const sk = skillFor(entry.skill);
      if (!skillReady(sk)) throw new Error(`The ${entry.label.toLowerCase()} method hasn't loaded yet; try again in a moment.`);
      // No checks to run means the catalogue or the asset table isn't in (still loading, or it failed): refuse, as a
      // screen does. A study that ran now would run nothing and still write a record (invariant 4; 1 Dec).
      if (!catalogue()?.checks?.length) throw new Error(`The checks for the ${entry.label.toLowerCase()} haven't loaded yet; try again in a moment, or reload the page if this keeps happening.`);
      if (entry.kind === "budget") return this.budget(entry, sk, place, i);
      const d0 = await R.describe(host.ref, place.feature);
      if (entry.setting === "land" && d0.offshore) return { not_available: `The ${entry.label.toLowerCase()} is for sites on land, and ${place.name} is offshore. A constraints screening works at sea.` };
      // A study has no asset: it runs at its own scale (site scale for the desk study: records on and close to the site
      // matter most), each check to its own reach, with the person's distances if they gave any.
      const { asset, said } = studySetup(entry, i);
      const id = `R${++n}`;
      onEvent({ type: "screen_start", run: id, site: place.name, setting: "onshore", inside: false, wider_km: furthestFor(catalogue(), asset, said, entry, { practice: config().practice, countries: d0.countries || [] }), study: entry.id });
      const record = await runScreening({
        host, site: { name: place.name, feature: place.feature, origin: place.origin }, asset, said, skill: sk, study: entry, callClaude, model, runId: id, onEvent: ofPlace(place, onEvent), ...(now ? { now } : {}), broughtIn: carried(place),
        inputs: { asset_type: "other", asset_label: entry.label.toLowerCase(), asset_assumed: false, stage: i.stage || "", focus: i.focus || "", extent: "around" },
      });
      record.tobler_run.place_id = place.id ?? null;
      record.tobler_run.place_geometry_at_run = JSON.stringify(place.feature.geometry);
      record.tobler_run.inputs = { study: entry.id, focus: i.focus || "", ...(distancesFromInputs(i).length ? { distances: distancesFromInputs(i) } : {}) };
      linkPrevious(record, place, i, entry.id);
      await offer(record);
      hold(record);
      onRun(record, place);
      return WORKFLOWS.study.headline(record);
    },
    // The developable area (25 Nov): an area budget on an outline, from the skill's rules for the asset type and the
    // person's own changes. Its checks run as a study's do; then the area_budget tool, and no model call.
    async budget(entry, sk, place, i = {}) {
      const label = entry.label.toLowerCase();
      const role = placeRole(place.origin || {}, place.feature.geometry);
      if (!isArea(place.feature)) return { not_available: `The ${label} needs an outline, and ${place.name} is a ${place.feature.geometry.type === "Point" ? "point" : "line"}. Draw the site or add its boundary file.` };
      if (role.role === "search_area") return { not_available: `${place.name} is a search area (${role.why}), not the site's outline, so an area budget on it would read as fact. Draw the site or add its boundary file, then ask again.` };
      const d0 = await R.describe(host.ref, place.feature);
      if (d0.offshore) return { not_available: `The ${label} is for sites on land, and ${place.name} is offshore.` };
      const { said, plan, reachKm, asset, studyEntry } = await budgetSetup(entry, sk, place, i, d0);
      const id = `R${++n}`;
      onEvent({ type: "screen_start", run: id, site: place.name, setting: "onshore", inside: false, wider_km: reachKm, study: entry.id });
      const record = await runScreening({
        host, site: { name: place.name, feature: place.feature, origin: place.origin }, asset, said, skill: sk, study: studyEntry, callClaude, model, runId: id, onEvent, ...(now ? { now } : {}),
        inputs: { asset_type: plan.asset_type, asset_label: plan.asset_label, asset_assumed: plan.asset_assumed, stage: "", extent: "around" },
      });
      record.tobler_run.place_id = place.id ?? null;
      record.tobler_run.place_geometry_at_run = JSON.stringify(place.feature.geometry);
      const keep = (v) => (Array.isArray(v) && v.length ? v : undefined);
      record.tobler_run.inputs = JSON.parse(JSON.stringify({ study: entry.id, asset_type: plan.asset_type, distances: keep(distancesFromInputs(i)), leave_out: keep(i.leave_out), as_soft: keep(i.as_soft) }));
      linkPrevious(record, place, i, entry.id);
      hold(record);
      onRun(record, place);
      return WORKFLOWS.budget.headline(record);
    },
    resolve,
    /** Take a put-away site's screens out (the working set): they're kept where they live, not held here. */
    forgetPlace(placeId) { for (const [k, r] of [...runs]) if (r.tobler_run.place_id === placeId) runs.delete(k); },
    // One screen archived from the library (19 Dec): the session lets it go; its number stays taken (n only grows).
    forgetRun(placeId, id) { for (const [k, r] of [...runs]) if (r.tobler_run.place_id === placeId && r.tobler_run.id === id) runs.delete(k); },
    // No fallback to the newest screen of any site (architect, 19 Dec): with two sites open it would answer about the
    // wrong one without saying so. Without a name: the site's latest, the focused site's, or a question.
    getRun(id, { site = null, placeId = null } = {}) {
      const found = resolve(id, { site, placeId });
      if (found.error) throw new Error(found.error);
      const rec = found.record;
      const r = rec.tobler_run;
      // Each kind's nearest per flag, grouped by the layer each piece of evidence came from (js/joins.js), for the MCP
      // reply (fault 58): a cited row by its query's layer; a cited check that read one layer, by that layer.
      const J = runJoins(rec);
      const rowOf = new Map(evidenceOf(rec).map((f) => [String(f.properties.fid).toUpperCase(), f.properties]));
      const byId = new Map((r.checks || []).map((c) => [c.id, c]));
      const groupOf = (e) => {
        const row = e.fid ? rowOf.get(String(e.fid).toUpperCase()) : null;
        if (row) { const src = J.sourceOf(row); return src ? J.layerKey(src) : null; }
        const read = (byId.get(e.check)?.sources || []).filter((x) => x.state !== "not_checked");
        return read.length === 1 ? J.layerKey(read[0]) : null;
      };
      if (r.budget) return { ...WORKFLOWS.budget.headline(rec), rows: [...r.budget.rows, ...r.budget.soft].map((x) => ({ label: x.label, kind: x.kind, state: x.state, ha: x.ha, buffer_m: x.buffer_m, reason: x.reason, ...(x.why ? { why: x.why } : {}) })),
        ...(r.replaced_by ? { replaced_by: `${r.replaced_by} (this analysis is out of date: the site was edited after it)` } : {}) };
      return {
        run: r.id, site: r.site.name, ...(CC.experimentalLine(r.config) ? { experimental: CC.experimentalLine(r.config) } : {}), scope: r.extent === "inside" ? "inside the area only" : "the site and its surroundings", asset: r.site.asset_label, stage: r.site.stage, distances: runDistancesLine(r), ...(r.reach?.changes?.length ? { your_changes: r.reach.changes.map((c) => c.line) } : {}), assessed_within_km: r.assessed_within_km,
        ...(r.replaces ? { replaces: r.replaces } : {}), ...(r.follows ? { follows: r.follows } : {}), ...(r.replaced_by ? { replaced_by: `${r.replaced_by} (this analysis is out of date: the site was edited after it)` } : {}),
        ...(r.decision ? { decision: r.decision } : {}), ...(isRelevanceRun(r) ? { headline: headlineFor(r) } : {}),
        // A screen's flags carry their class and its line, set in code (package E), in place of a rating.
        flags: r.flags.map((f) => ({ id: f.id, risk: riskLine(f, U.dist), theme: topicOf(f.theme), ...(f.relevance ? { relevance: f.relevance.class, where: relevanceLine(f.relevance, U.dist), source: sourceNote(f, { terms: true }) } : { ...(f.severity ? { severity: f.severity } : {}), confidence: f.confidence }), why: f.why, ...(f.next_step ? { next_step: f.next_step } : {}),
          evidence: f.evidence.map((e) => ({ name: e.name, distance_km: e.distance_km, band: e.band, dataset: e.dataset, publisher: e.publisher, traced: e.traced })),
          ...((each) => (each ? { nearest_of_each: each } : {}))(nearestOfEach(f, { groupOf })) })),
        checked: r.checked.map((c) => ({ dataset: c.dataset, publisher: c.publisher, result: c.result, ...(c.count ? { count: c.count } : {}), ...(c.why ? { why: c.why.slice(0, 160) } : {}), ...(c.positions?.status ? { positions: c.positions.status } : {}) })),
        data_gaps: r.data_gaps.map(gapWords),
        // In the reader's units with the metric value beside each distance: the agent quotes, never converts (package C).
        ...(r.checks ? { checks: r.checks.map((c) => `${c.label}${c.must ? " (must)" : ""}: ${K.checkLine(c, { units: U.getUnits(), both: true, caveat: true })}`) } : {}),
        ...(r.sea ? { sea: seaLines(r.sea) } : {}),
        ...(r.elevation ? { elevation: elevationLine(r.elevation, r.elevation.significance) } : {}),
        ...(r.offer?.items?.length ? { offered_after_run: r.offer.items.map((x) => ({ id: x.id, for: x.label, dataset: x.dataset.title, publisher: x.dataset.publisher, licence: x.dataset.licence_short, state: x.state })) } : {}),
        ...(r.offer?.nothing?.length ? { atlas_had_nothing_for: r.offer.nothing } : {}),
        ...(r.added?.length ? { brought_in_after_run: r.added } : {}),
        // How coordinates were reached: the presentation CRS, the operation, the rule that chose it and any weakness
        // (js/presentation.js presentationLine, the one writer; Rob, 12 Dec).
        ...(r.presentation_crs?.code ? { coordinate_system: presentationLine(r.presentation_crs) } : {}),
        // How the layers' positions were reached (phase B, 12 Dec): the same sentence as the method line.
        ...(positionsWords(r.positions) ? { layer_positions: positionsWords(r.positions) } : {}),
      };
    },
  };
}

// UK nations and councils near the site, on their real outlines (js/ukareas.js), out to reachMax. Only the developable
// area's protection distances use it now (by UK nation); the screen reads every region file (regionsNear, 7 Dec).
// Only near the UK (a loose box narrows it; the outlines decide). {} far from the UK; null if the outlines couldn't
// be loaded, and then every nation's layers are asked (js/checks.js touches).
export const UK_WINDOW = [-14, 49, 3.5, 61.5];
export async function ukAreasNear(ref, feature, describe, reachMax) {
  const sb = turf.bbox(feature);
  const g = K.growBox(sb, reachMax);
  const near = !(g[2] < UK_WINDOW[0] || g[0] > UK_WINDOW[2] || g[3] < UK_WINDOW[1] || g[1] > UK_WINDOW[3]);
  if (!near) return {};
  try {
    const fc = await ref.get("uk-areas");
    return areasNear(fc, feature, reachMax, { onLand: !describe.offshore && (describe.countries || []).includes("United Kingdom") });
  } catch { return null; }
}

// The furthest any check could look in a run, before it's planned: for the page's progress line.
export function furthestFor(catalogue, asset, said, study = null, { practice = null, countries = [] } = {}) {
  const only = workflowOf(study).checksFor(study);
  const m = resolveReaches(catalogue || {}, { scale: asset.scale, asset, search: said?.search || [], practice, countries });
  return Math.min(MAX_KM, Math.max(0, ...[...m].filter(([id]) => !only || only.has(id)).map(([, r]) => r.km)));
}

