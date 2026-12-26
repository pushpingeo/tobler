// The reply after a run, written in code (plan item 1, 25 Nov): every name and number from the record, short, and
// the turn ends without asking the model to write it.
import assert from "node:assert/strict";
import { runReply, screenReply, studyReply, budgetReply, finishTurn, heldReply, planLines } from "../js/runreply.js";
import { runTurn } from "../js/converse.js";
import * as F from "./fixtures/runreply-records.mjs";
import { headline, budgetHeadline } from "../js/run/reassess.js";
import { runDiff } from "../js/rundiff.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const clean = (t) => assert.ok(!/undefined|null|NaN|\[object/.test(t), `no holes in: ${t}`);

// Short, for a phone (Rob, 27 Nov): the headline and a pointer to the card above. The flags, distances and gaps are
// the card's; the reply repeats none of them.
const short = (t) => { assert.ok(t.split(/\s+/).length < 90, `short: ${t}`); assert.ok(!/card below|\n- F-\d|Not checked:|each check looks out/.test(t), `nothing the card says: ${t}`); };

await test("screen: decision and why, the count, and the card above", () => {
  const t = screenReply(F.oracleSolar);
  clean(t); short(t);
  assert.match(t, /^\*\*Constraints screening of Oracle campus, Linlithgow \(R1\)\*\*: \*\*progress with targeted investigation\*\*\./);
  assert.match(t, /Heritage assets sit at the site's edge/);
  assert.match(t, /\n\n4 flags\.\n\n/);
  assert.match(t, /The card above has the flags, their evidence and what wasn't checked\. Ask me about any flag\.$/);
});

await test("screen ordered by relevance: the headline is the summary of what's on site", () => {
  const rec = structuredClone(F.oracleSolar);
  Object.assign(rec.tobler_run, { order: "relevance", decision: null,
    headline: { flags: 4, direct: 2, direct_names: ["Listed buildings", "Flood zones"], in_range: 2, beyond_range: 0, checks: 40, not_checked: 7, not_checked_must: 0 } });
  const t = screenReply(rec);
  clean(t); short(t);
  assert.match(t, /^\*\*Constraints screening of Oracle campus, Linlithgow \(R1\)\.\*\* 4 flags\. 2 of 5 checks not checked, 1 of them a required check\.\n\nThe card above/);
  // These stub flags carry no class, so the headline counts them and says nothing of where they sit (U14, 19 Dec).
  assert.ok(!/none on the site|further out/.test(t), t);
});

await test("screen on a search area, with a decision changed in code", () => {
  const t = runReply(F.kelsoSearchArea);
  clean(t); short(t);
  assert.match(t, /Tobler changed the decision from progress, because none of the must-checks for biodiversity could be checked\./);
  assert.match(t, /This was a search area, not the site's outline, so nothing on the card is known to be on the site itself\./);
});

await test("screen with no flags", () => {
  const t = runReply(F.housingOutside);
  clean(t); short(t);
  assert.match(t, /No flags raised\./);
  assert.match(t, /The card above has what was checked\.$/);
});

await test("desk study: decision, the count, what a full study adds is on the card", () => {
  const t = studyReply(F.stanlowStudy);
  clean(t); short(t);
  assert.match(t, /^\*\*Contamination desk study of Stanlow Refinery \(R4\)\*\*: \*\*possible linkages: investigate\*\*\./);
  assert.match(t, /2 possible linkages in the open records checked\./);
  assert.match(t, /The card above sets out the sources, pathways and receptors checked, and what a full desk study would add\./);
  assert.equal(runReply(F.stanlowStudy), t);
});

await test("developable area: the budget's own summary", () => {
  const t = budgetReply(F.barnstonBudget);
  clean(t);
  // Flood Zone 3 wasn't checked in this record, so the net is a ceiling and says so (cautious net wording, 1 Dec).
  assert.match(t, /Net developable area for a solar farm: at most 7\.4 ha of 10\.2 ha gross\. 1 of 4 deductions wasn't checked \(flood zone 3\), so the real figure could be lower\./);
  assert.ok(!/73%/.test(t), "no bare percentage beside an at-most figure");
  assert.match(t, /The biggest deduction is railway with a 30 m buffer \(1\.9 ha\)\./);
  assert.equal(t.match(/flood zone 3/g).length, 1, "the unchecked row is named once");
  // The same record with everything checked reads as a plain figure.
  const full = structuredClone(F.barnstonBudget);
  for (const x of full.tobler_run.budget.rows) if (x.state === "not_checked") { x.state = "none"; delete x.why; }
  assert.match(budgetReply(full), /Net developable area for a solar farm: 7\.4 ha of 10\.2 ha gross \(73%\)\./);
  assert.match(t, /The card above has each deduction/);
  assert.equal(runReply(F.barnstonBudget), t);
});

await test("a result that couldn't be read says so", () => {
  const t = runReply(F.brokenResult);
  clean(t);
  assert.match(t, /couldn't be read, so there are no structured flags/);
});

await test("finishTurn: a run or a refusal ends the turn; anything else carries on", () => {
  const screening = { runs: new Map([["R1", F.oracleSolar]]) };
  const fin = finishTurn(screening);
  assert.match(fin("screen_site", {}, { run: "R1" }), /Constraints screening of Oracle campus/);
  assert.equal(fin("run_study", {}, { not_available: "The developable area needs an outline, and Point 1 is a point" }), "The developable area needs an outline, and Point 1 is a point.");
  assert.equal(fin("find_place", {}, { candidates: [] }), null);
  assert.equal(fin("screen_site", {}, { run: "R9" }), null, "no record: let the model answer");
});

await test("runTurn: after screen_site the turn ends with the code's reply; the model isn't asked again", async () => {
  let calls = 0;
  const callClaude = async () => {
    calls++;
    return { stop_reason: "tool_use", usage: {}, content: [{ type: "text", text: "Screening it now." }, { type: "tool_use", id: "t1", name: "screen_site", input: { place: "Oracle campus, Linlithgow", asset_type: "solar" } }] };
  };
  const screening = { runs: new Map([["R1", F.oracleSolar]]) };
  const res = await runTurn({ system: "s", messages: [{ role: "user", content: "screen it" }], tools: [], callClaude,
    exec: async () => ({ run: "R1", flags: 4 }), finish: finishTurn(screening) });
  assert.equal(calls, 1);
  assert.equal(res.stopReason, "finished_in_code");
  assert.match(res.text, /^\*\*Constraints screening of Oracle campus/);
  assert.ok(!/Screening it now/.test(res.text), "the model's own line before the call isn't the reply");
  // A failed run is an error, not an ending: the model is asked again and can say what failed.
  let n = 0;
  const res2 = await runTurn({ system: "s", messages: [{ role: "user", content: "screen it" }], tools: [],
    callClaude: async () => (n++ ? { stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: "The screen failed: no place." }] }
      : { stop_reason: "tool_use", usage: {}, content: [{ type: "tool_use", id: "t1", name: "screen_site", input: {} }] }),
    exec: async () => { throw new Error("No place called x"); }, finish: finishTurn(screening) });
  assert.equal(n, 2);
  assert.equal(res2.text, "The screen failed: no place.");
});

await test("buttons end the turn in code: the model's own line is kept, code's line is the fallback", async () => {
  const fin = finishTurn({ runs: new Map() });
  assert.deepEqual(fin("offer_skills", { place: "Area 1" }, { place: "Area 1", offered: ["screen"], buttons_shown: true }), { text: "Pick one above, or tell me in words what you'd like.", soft: true });
  assert.equal(fin("offer_choices", {}, { recommended_name: "Linlithgow Palace", reason: "Historic Environment Scotland's record, the one people mean", buttons_shown: true }).text,
    "I'd go with **Linlithgow Palace**. Historic Environment Scotland's record, the one people mean. Flick through them on the map and pick one.");
  assert.equal(fin("ask_asset_type", {}, { not_available: "Ask in words" }), null, "no buttons, no ending");
  const step = (said) => async () => ({ stop_reason: "tool_use", usage: {}, content: [...(said ? [{ type: "text", text: said }] : []), { type: "tool_use", id: "t1", name: "ask_asset_type", input: { place: "Area 1" } }] });
  for (const [said, want] of [["Found it: a 12 ha field.", "Found it: a 12 ha field."], [null, "Pick one above, or tell me in words what's planned."]]) {
    let calls = 0;
    const cc = step(said);
    const res = await runTurn({ system: "s", messages: [{ role: "user", content: "x" }], tools: [], callClaude: async () => { calls++; return cc(); },
      exec: async () => ({ place: "Area 1", buttons_shown: true }), finish: fin });
    assert.equal(calls, 1, "the model isn't asked again after the buttons");
    assert.equal(res.stopReason, "finished_in_code");
    assert.equal(res.text, want);
  }
  // A run in the same step wins over buttons.
  const both = await runTurn({ system: "s", messages: [{ role: "user", content: "x" }], tools: [],
    callClaude: async () => ({ stop_reason: "tool_use", usage: {}, content: [{ type: "text", text: "On it." }, { type: "tool_use", id: "a", name: "offer_skills", input: {} }, { type: "tool_use", id: "b", name: "screen_site", input: {} }] }),
    exec: async (n) => (n === "screen_site" ? { not_available: "Nothing to screen offshore here" } : { buttons_shown: true }), finish: fin });
  assert.equal(both.text, "Nothing to screen offshore here.");
});

await test("the run tools' results are data: no instructions to the model", () => {
  const STEER = /\b(reply|say|tell the person|don't repeat|end your turn|mention)\b/i;
  for (const rec of [F.oracleSolar, F.kelsoSearchArea, F.stanlowStudy]) {
    const h = headline(rec);
    assert.equal(h.note, undefined);
    const strings = JSON.stringify(h).match(/"[^"]*"/g) || [];
    assert.ok(!strings.some((x) => STEER.test(x)), JSON.stringify(h));
  }
  const b = budgetHeadline(F.barnstonBudget);
  assert.equal(b.note, undefined);
  assert.ok(!(JSON.stringify(b).match(/"[^"]*"/g) || []).some((x) => STEER.test(x)));
});

await test("held runs: code asks, with what was found and what will run on a yes", () => {
  // The plan before a run (1 Dec): the place, what's planned and what will be checked, in code. With no card to
  // show it on (a replay), the reply carries the lines; on the page the card does and the reply points to it.
  const plan = { held: "plan", tool: "screen_site", place: "Oracle campus, Linlithgow", made: "built from your description", proposed: true, anchor: "Oracle", source: "OpenStreetMap contributors", confidence: "medium",
    role: "footprint", geometry: "Polygon", area_km2: 0.121, planned: { label: "solar farm", words: "solar" }, will: { checks: 31, no_data: 6, range: "250 m to 5 km", furthest_km: 5 }, queued: "a constraints screening for a solar farm" };
  const c = heldReply(plan);
  clean(c);
  assert.equal(c, ["**Ready to screen Oracle campus, Linlithgow.**",
    "Site: Oracle campus, Linlithgow, found from Oracle (OpenStreetMap contributors), medium confidence, 12.1 ha.",
    "Planned: a solar farm (your words: “solar”).",
    "What happens: A constraints screening: 31 checks against public data. Each looks out its own distance from the site's edge: 250 m to 5 km. 6 of them have no data for this place yet and will be listed as not checked.",
    "Say yes and I'll run it, or tell me what to change."].join("\n\n"));
  assert.equal(heldReply(plan, { cards: true }), "The plan for **Oracle campus, Linlithgow** is on the card above. Run it from there, or tell me what to change.");
  const lines = planLines(plan);
  assert.equal(lines.title, "Ready to screen Oracle campus, Linlithgow");
  assert.equal(lines.go, "Screen it");
  assert.equal(lines.asks, false);
  // Not said: the card asks, and its main button is a general screen; a guess is offered as the button.
  const unsaid = planLines({ ...plan, proposed: false, made: "drawn on the map", planned: { ask: "unsaid" } });
  assert.deepEqual(unsaid.lines[0], ["Site", "Oracle campus, Linlithgow, drawn on the map, 12.1 ha."]);
  assert.deepEqual(unsaid.lines[1], ["Planned", "not said."]);
  assert.equal(unsaid.go, "Run a general screening");
  assert.equal(unsaid.asks, true);
  assert.match(heldReply({ ...plan, planned: { ask: "unsaid" } }, { cards: true }), /Pick what's planned there and the screening runs, or tell me in words\.$/);
  const guess = planLines({ ...plan, planned: { ask: "guess", guess: "office" } });
  assert.deepEqual(guess.lines[1], ["Planned", "not said. My guess is an office."]);
  assert.equal(guess.go, "Screen as an office");
  assert.deepEqual(planLines({ ...plan, planned: { ask: "several", named: ["solar farm", "battery energy storage site"] } }).lines[1], ["Planned", "not settled: you mentioned a solar farm and a battery energy storage site."]);
  assert.deepEqual(planLines({ ...plan, planned: { label: "housing development", earlier_run: true } }).lines[1], ["Planned", "a housing development, as before."]);
  // A search area says so; inside-only says so; one gap is singular.
  const sa = planLines({ ...plan, place: "Linlithgow housing 5 ha", anchor: "Linlithgow", source: null, confidence: "low", role: "search_area", role_why: "built from clues round Linlithgow", area_km2: 0.05 });
  assert.match(sa.lines[0][1], /found from Linlithgow, low confidence, 5 ha\. It's a search area \(built from clues round Linlithgow\), not the site's own outline: findings in it may or may not be on the site\.$/);
  assert.match(planLines({ ...plan, will: { checks: 12, no_data: 1, inside: true } }).lines.at(-1)[1], /^A constraints screening: 12 checks against public data, inside the area only\. 1 of them has no data/);
  // The developable area and a study: no "planned" line of their own; the budget names its asset and its rules.
  const bud = planLines({ held: "plan", tool: "run_study", study: "developable-area", study_label: "Developable area", study_kind: "budget", place: "Area 1", made: "drawn on the map", role: "footprint", geometry: "Polygon", area_km2: 0.437,
    will: { checks: 16, no_data: 2, deductions: 13, asset_label: "solar farm", range: "0 m to 50 m" }, queued: "a developable area" });
  assert.equal(bud.title, "Ready to run the developable area on Area 1");
  assert.equal(bud.lines.length, 2);
  assert.match(bud.lines[1][1], /^Tobler looks for 13 things on the site that reduce the land you can build on\. Each one found is measured and taken off the site's area\. Set-back distances are those for a solar farm\. Tobler has no data here yet for 2 of these, so they'll be shown as not checked\.$/);
  // With the names (the page's preview gives them): exactly what is looked for, and no "general site" or "judgement".
  const named = planLines({ held: "plan", tool: "run_study", study_label: "Developable area", study_kind: "budget", place: "Area 1", made: "drawn on the map", geometry: "Polygon", area_km2: 0.4,
    will: { checks: 16, no_data: 0, deductions: 2, soft: 1, asset_label: "general (no asset type)", asset_assumed: true, names: ["Existing buildings", "World Heritage Sites"], soft_names: ["Flood Zone 2"] }, queued: "x" }).lines[1][1];
  assert.equal(named, "Tobler looks for 2 things on the site that reduce the land you can build on: existing buildings and World Heritage Sites. Each one found is measured and taken off the site's area. Then it measures 1 thing that makes the land that's left harder to build on: Flood Zone 2. You haven't said what's being built, so set-backs that depend on it aren't applied.");
  assert.equal(bud.go, "Run the developable area");
  const st = planLines({ held: "plan", tool: "run_study", study: "contamination-desk-study", study_label: "Contamination desk study", place: "Area 1", made: "from your file", role: "footprint", geometry: "Polygon", area_km2: 0.437, will: { checks: 9, no_data: 0, range: "250 m to 1 km" }, queued: "x" });
  assert.match(st.lines[1][1], /^A contamination desk study: 9 checks of open records, each looking out its own distance from the site's edge \(250 m to 1 km\)\.$/);
  assert.equal(st.go, "Run the study");
  // A building is a few hundred square metres, not "0 ha" (Shell House, Perth, replay 26 Nov).
  assert.match(planLines({ ...plan, place: "Shell House", anchor: "Shell House", source: null, area_km2: 0.000437 }).lines[0][1], /found from Shell House, medium confidence, 437 m²\./);
  const w = heldReply({ held: "which_part", place: "Lake Tekapo", kind: "water", what: "a lake or other water body", area_km2: 83, geometry: "Polygon", queued: "a constraints screening for an onshore oil or gas field" });
  clean(w);
  assert.match(w, /^\*\*Lake Tekapo\*\* is a lake or other water body \(83 km²\), so it isn't a site yet\. Which part of it is the site\?/);
  assert.match(w, /use the whole of Lake Tekapo as a rough first look\. Then I'll run a constraints screening for an onshore oil or gas field\.$/);
  const nz = heldReply({ held: "which_part", place: "New Zealand", kind: "region", what: "a whole country", area_km2: 268021, geometry: "Polygon", queued: "a constraints screening" });
  assert.match(nz, /is a whole country \(268,021 km²\)/);
  const town = heldReply({ held: "which_part", place: "Kelso", kind: "settlement", geometry: "Point", queued: "a constraints screening for an onshore wind farm" });
  assert.match(town, /^\*\*Kelso\*\* is a town or village, so it isn't a site yet\. What's on the map is its centre point\. Where in or around it is the site\?/);
  const road = heldReply({ held: "which_part", place: "Linlithgow Road", kind: "line", what: "a road", geometry: "Point", queued: "a constraints screening" });
  assert.match(road, /is a road, so it isn't a site yet\. Where along it is the site\?/);
  assert.match(heldReply({ held: "skills", place: "Area 1" }), /Which analysis would you like/);
  assert.equal(finishTurn({ runs: new Map() })("screen_site", {}, { held: "skills", place: "Area 1" }), heldReply({ held: "skills", place: "Area 1" }));
});

await test("a rerun says what changed, and when nothing underneath did, that it's the analyst's judgement", () => {
  const same = runDiff(F.oracleSolar, F.oracleSolarAgain);
  assert.equal(same.same_checks, true);
  assert.deepEqual(same.lines, [
    "Decision: was progress with targeted investigation, now major issue.",
    "Flags: was 4, now 2; none now on biodiversity or community and health.",
    "The checks came back the same, so the difference is in AI review's reading of them, not in the data.",
  ]);
  const ev = runDiff(F.evoraFirst, F.evoraSecond);
  assert.deepEqual(ev.lines, [
    "Reached this time but not before: Homes.",
    "Decision: was insufficient evidence, now progress with targeted investigation.",
    "Flags: was 1, now 2; new on community and health.",
  ]);
  const back = runDiff(F.evoraSecond, F.evoraFirst);
  assert.match(back.lines[0], /^Not reached this time: Homes\.$/);
  assert.deepEqual(runDiff(F.evoraFirst, F.evoraFirst).lines, ["Nothing changed: same request, same checks, same result."]);
  // Coordinates reached by another operation (OSTN15 replacing the Helmert, say): said, and no answer depends on it.
  const op = (code, name) => ({ kind: "transformation", code, epsg: `EPSG:${code}`, name, epsg_version: "13.111" });
  const withOp = (rec, o) => { const r = JSON.parse(JSON.stringify(rec)); r.tobler_run.presentation_crs = { code: 27700, operation: o }; return r; };
  const moved = runDiff(withOp(F.evoraFirst, op(1314, "OSGB36 to WGS 84 (6)")), withOp(F.evoraFirst, op(7710, "OSGB36 to WGS 84 (9)")));
  assert.match(moved.lines[0], /^Coordinates on the maps and tables were reached differently: by OSGB36 to WGS 84 \(6\) \(EPSG:1314, EPSG 13\.111\) then, OSGB36 to WGS 84 \(9\) \(EPSG:7710, EPSG 13\.111\) now\..*no answer depends on it\.$/);
  const edited = runDiff(F.evoraFirst, F.evoraFirst, { siteChanged: "moved 2 km north" });
  assert.deepEqual(edited.lines, ["The site changed: moved 2 km north."]);
  // In the reply, right after the distances.
  const rec = JSON.parse(JSON.stringify(F.oracleSolarAgain));
  rec.tobler_run.replaces = { run: "R1", why: "run again on the same site", diff: same };
  const t = runReply(rec);
  clean(t);
  assert.match(t, /\n\nCompared with R1: Decision: was progress with targeted investigation, now major issue\. .* not in the data\.\n\n/);
});


await test("show_area: a move ends the turn with code's line; a held view or a place leaves or trims it (9 Dec)", async () => {
  const fin = finishTurn(null);
  const moved = fin("show_area", { area: "C14" }, { map_moved: true, showing: "City of Edinburgh", about_km_across: 23, view_sized_by: "its published outline" });
  assert.equal(moved.soft, true);
  assert.match(moved.text, /^The map is on City of Edinburgh, about 23 km across\. Draw the site there/);
  assert.doesNotMatch(moved.text, /waiting|go-ahead/);
  assert.equal(fin("show_area", {}, { map_moved: false, area: "Edinburgh", map_shows: ["Site 1"] }), null, "held: the analyst offers to move it");
  assert.equal(fin("show_area", {}, { map_moved: true, showing: "Area 1", about_km_across: 2.1, view_sized_by: "the place itself" }).text, "The map is on Area 1, about 2.1 km across.");
  // F96 (14 Dec): the map's read-back says it didn't get there; code says so, never "The map is on…".
  const stuck = fin("show_area", {}, { map_moved: false, move_failed: true, area: "Sydney" });
  assert.match(stuck.text, /didn't get there/);
  assert.doesNotMatch(stuck.text, /The map is on/);
  // Through runTurn: the analyst's own line in the same step is kept; with none, code's line is the reply.
  const calls = [{ stop_reason: "tool_use", content: [{ type: "tool_use", id: "a", name: "show_area", input: { area: "C14" } }], usage: {} }];
  const r = await runTurn({ prompt: "", messages: [], tools: [], callClaude: async () => calls.shift(), exec: async () => ({ map_moved: true, showing: "Leeds", about_km_across: 12, view_sized_by: "its published outline" }), finish: fin });
  assert.equal(r.stopReason, "finished_in_code");
  assert.match(r.text, /^The map is on Leeds, about 12 km across\./);
});

console.log(`${passed} run reply tests passed`);
