// What's planned, read from the person's words in code (js/assetwords.js, package E, 27 Nov).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readAsset, readMessage, settleAsset, focusAfterPick } from "../js/assetwords.js";
import { picksFor, pickMessage } from "../js/assetpicks.js";

const table = JSON.parse(readFileSync(new URL("../catalogue/assets.json", import.meta.url)));
const picks = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url))).asset_picks;
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const read = (t, o) => readAsset([t], table, o);

ok("names with a word that sets them up are read", () => {
  assert.equal(read("Screen my drawn site as a 200-home scheme").planned, "housing development");
  // Retail (Rob's Wirral log, 28 Nov: "build a supermarket" was asked again, then screened as an unknown site).
  assert.equal(read("id like to build a supermarket on the wood church high playing field, next to the school, adjacent to the m53").planned, "retail development");
  assert.equal(read("screen the site next to the supermarket"), null);
  assert.equal(read("a workshop extension"), null);
  assert.equal(read("Screen my drawn site as a 200-home scheme").words, "a 200-home scheme");
  assert.equal(read("Find Barnston and screen it for housing").planned, "housing development");
  assert.equal(read("screen Area 1 for a solar farm").asset_type, "solar");
  assert.equal(read("We're looking at a proposed distribution warehouse off the M8").planned, "warehouse or logistics site");
  assert.equal(read("a 49.9 MW battery storage site near Bathgate").planned, "battery energy storage site");
  assert.equal(read("it's a wind farm, 12 turbines").asset_type, "wind-onshore");
  assert.equal(read("screen this housing site").planned, "housing development");
  assert.equal(read("Screen Lethen for wind").asset_type, "wind-onshore");
  assert.equal(read("I would like to screen a warehouse location in Livingston").planned, "warehouse or logistics site");
  assert.equal(read("I would like to screen a warehouse location in Livingston").words, "a warehouse location");
  assert.equal(read("Screen the Reventazón hydropower dam").words, "the Reventazón hydropower");
  assert.equal(read("Screen Linlithgow Loch for floating solar").asset_type, "solar");
});

ok("the front page's starters are read, with a project's name in between", () => {
  assert.equal(read("Screen a 5 ha housing site on the edge of Linlithgow").planned, "housing development");
  const nh = read("Screen a 10 km² area 6 km south-east of Gifford, East Lothian, for the proposed Newlands Hill wind farm");
  assert.equal(nh.asset_type, "wind-onshore");
  assert.equal(nh.words, "the proposed Newlands Hill wind farm");
  assert.equal(read("Screen the Reventazón hydropower dam in Costa Rica against IFC standards").asset_type, "hydro");
  assert.equal(read("Screen Whitelee wind farm"), null, "a bare name: could be what's already there");
  assert.equal(read("Screen my site, it's near the Whitelee wind farm"), null);
  assert.equal(read("Screen Area 1 next to the proposed Newlands Hill wind farm"), null);
  assert.equal(read("my site is near a proposed wind farm"), null);
});

ok("names beside the site, or denied, are not", () => {
  assert.equal(read("Screen Area 1, it's near the wind farm"), null);
  assert.equal(read("keep 50 m from homes"), null);
  assert.equal(read("how far is it to the nearest homes?"), null);
  assert.equal(read("screen it, there's an existing substation next door"), null);
  assert.equal(read("it's not a wind farm"), null);
  assert.equal(read("Screen the site off the A9 road"), null);
  assert.equal(read("this site of mine in Fife"), null, "'mine' the word, not a mine");
  assert.equal(read("Screen Port Glasgow"), null);
  assert.equal(read("Screen Linlithgow"), null);
  assert.equal(read("A wind farm is next door. Screen my site"), null);
  assert.equal(read("There's a solar farm near the site, screen it"), null);
  assert.equal(read("screen the site near the wind farm"), null);
  assert.equal(read("screen Area 1, it's next to a warehouse"), null);
});

// F106 (22 Dec): the words that describe what's planned sit between "a" and its name; what's already there is described
// with the same words, so each list is held against the other. None of these sentences comes from a gate site.
ok("described projects are read; described things already there are not", () => {
  const planned = [
    ["an opencast coal mine near Cumnock", "mine"],
    ["screen it for a hard rock quarry", "mine"],
    ["a granite quarry", "mine"],
    ["we're planning an underground copper mine", "mine"],
    ["screen Area 1 for a 132 kV grid substation", "substation"],
    ["a 400/132 kV substation", "substation"],
    ["a high-voltage substation", "substation"],
    ["for a buried water pipeline", "pipeline-cable"],
    ["screen this for a natural gas pipeline", "pipeline-cable"],
    ["a 33 kV underground cable", "pipeline-cable"],
    ["a 12 km overhead line", "pipeline-cable"],
    ["extending a limestone quarry", "mine"],
    ["repowering the wind farm", "wind-onshore"],
    ["a run-of-river hydro scheme", "hydro"],
    ["a 100 MW pumped storage hydro scheme", "hydro"],
    ["for a combined cycle gas power plant", "thermal"],
    ["as a deep-water container port", "port-terminal"],
    ["a community wind farm", "wind-onshore"],
    ["a hybrid solar farm", "solar"],
    ["screen it for a high-speed railway", "road-rail"],
    ["a proposed gas-fired power station", "thermal"],
    ["a sand and gravel quarry at Culham", "mine"],
    ["for affordable housing", "housing development"],
    ["a mixed-use housing scheme", "housing development"],
    ["Screen it as a new iron ore mine", "mine"],
    ["a 3-turbine wind farm", "wind-onshore"],
    ["We want to develop a deep potash mine under the moor", "mine"],
    ["Please screen a 275 kV converter station", "substation"],
    ["A 45 km subsea export cable", "pipeline-cable"],
    ["screening a CO2 pipeline from Grangemouth", "pipeline-cable"],
    ["This is for a small tidal and wind farm", "wind-onshore"],
    ["We plan to build a light rail line", "road-rail"],
    ["screen this parcel for a biomass power station", "thermal"],
    ["a 20 turbine onshore wind farm north of Lairg", "wind-onshore"],
    ["screen it for a new freight terminal", "port-terminal"],
  ];
  const there = [
    "there's a 132 kV overhead line across the site, screen it",
    "A coal mine closed here in 1980. Screen my site",
    "a 400 kV overhead line crosses the site",
    "screen it, it has an old coal mine under it",
    "near a high-voltage substation",
    "keep away from the gas pipeline",
    "a high-voltage substation is next door",
    "the site is next to an opencast coal mine",
    "an underground coal mine was worked here until 1965",
    "it's by a sand and gravel quarry",
    "my site is near a 33 kV substation",
    "not a coal mine",
    "Is there a high voltage cable nearby?",
    "how far is the nearest gas pipeline?",
    "a disused limestone quarry on the site",
    "find the public road",
    "screen the site, with an existing gas pipeline",
    "a former coal mine",
    "There is an underground cable on site",
    "what about the water pipeline?",
    "avoid the deep water port",
    "existing rail freight terminal",
    "a gas pipeline runs along the edge",
    "Screen my farm. A 275 kV overhead line runs over it",
    "an old sand quarry",
    "Our land has a high voltage substation on it",
    "We bought an old gold mine, now we want a screen",
    "A 132 kV overhead line follows the northern boundary",
    "Is it a flood zone? A coal mine used to be here",
    "the client is worried about a gas pipeline",
    "The plot backs onto a freight railway",
    "a big quarry is over the road",
    "Screen the site. A high pressure gas pipeline passes through",
    "A gas pipeline to the north limits building. Screen it",
    "a 33 kV overhead line feeds the farm",
    "what does a coal mine mean for my site?",
    "tell me about the sand and gravel quarry",
    "screen the field between the public road and the loch",
    "How close is a natural gas pipeline",
    "A coal mine spoil heap is on the west side",
  ];
  for (const [t, want] of planned) { const r = read(t); assert.equal(r?.asset_type || r?.planned, want, `${t} → ${JSON.stringify(r)}`); }
  for (const t of there) assert.equal(read(t), null, `${t} → ${JSON.stringify(read(t))}`);
});

ok("what's planned wins over what's beside it, in one message", () => {
  const r = read("Screen it for a solar farm, next to the existing wind farm");
  assert.equal(r.asset_type, "solar");
});

ok("two things planned in one message: several, to ask", () => {
  const r = read("Screen it for a solar farm with battery storage");
  assert.ok(r.several, "solar and battery storage are both planned: ask, don't pick one");
  assert.deepEqual(r.several.map((x) => x.label).sort(), ["battery energy storage site", "solar farm"]);
});

ok("capacity comes with a row's reading", () => {
  assert.equal(read("screen it as a 50 MW solar farm").capacity_mw, 50);
  assert.equal(read("a 1.2 GW offshore wind farm", { offshore: true }).capacity_mw, 1200);
  assert.equal(read("for a 200-home scheme").capacity_mw, undefined);
});

ok("wind farm words for a site at sea read as offshore wind; oil and gas by setting", () => {
  assert.equal(read("screen it for a wind farm", { offshore: true }).asset_type, "wind-offshore");
  assert.equal(read("screen it as an offshore wind farm", { offshore: false }).asset_type, "wind-onshore");
  assert.equal(read("screen it for oil and gas", { offshore: true }).asset_type, "oil-gas-field");
  assert.equal(read("screen it for oil and gas").asset_type, "oil-gas-onshore");
});

ok("a general screen is the person's say", () => {
  assert.equal(read("Screen Area 1: a general screen, nothing particular planned.").general, true);
  assert.equal(read("I don't know what's planned yet, just screen it").general, true);
});

ok("newest message wins; earlier context counts when the latest says nothing", () => {
  assert.equal(readAsset(["I'm planning a solar farm near Perth", "I've drawn it. Screen it please"], table).asset_type, "solar");
  assert.equal(readAsset(["screen it for a solar farm", "now screen it as a wind farm"], table).asset_type, "wind-onshore");
  assert.equal(readAsset([], table), null);
});

ok("every quick pick reads back as its own asset (no loop of picks)", () => {
  for (const offshore of [false, true]) {
    const { shown, more } = picksFor(picks, offshore);
    for (const p of [...shown, ...more]) {
      const r = read(pickMessage("Area 1", p).text, { offshore });
      // A pick with no row of its own (housing) reads back as what's planned, which runs as "other".
      if (p.planned) { assert.equal(r?.planned, p.planned, `${p.label} reads as ${p.planned}, got ${JSON.stringify(r)}`); continue; }
      assert.equal(r?.asset_type, p.type, `${p.label} (${offshore ? "offshore" : "onshore"}) reads as ${p.type}, got ${JSON.stringify(r)}`);
    }
    assert.equal(read(pickMessage("Area 1", null).text, { offshore }).general, true);
  }
});

ok("each name in the table is read in a plain sentence that sets it up", () => {
  for (const [id, row] of Object.entries(table.assets)) for (const nm of row.names) {
    const r = readMessage(`Screen Area 1 for a ${nm}`, table, { offshore: !row.onshore });
    assert.ok(r.some((x) => x.asset_type === id), `"${nm}" → ${id}: got ${JSON.stringify(r)}`);
  }
  for (const g of table.general.planned) for (const nm of g.names) {
    const r = readMessage(`Screen Area 1 for ${nm}`, table);
    assert.ok(r.some((x) => x.planned === g.label), `"${nm}" → ${g.label}`);
  }
});

ok("settle: the person's words win over the analyst's choice, which is kept", () => {
  const s = settleAsset({ place: "Area 1", asset_type: "solar", assumed: true }, read("screen it for a 200-home scheme"), { table });
  assert.equal(s.input.asset_type, "other");
  assert.equal(s.input.planned, "housing development");
  assert.equal(s.input.assumed, false);
  assert.deepEqual(s.from, { by: "words", words: "a 200-home scheme", model: { asset_type: "solar", assumed: true } });
  const same = settleAsset({ asset_type: "solar" }, read("for a solar farm"), { table });
  assert.equal(same.from.model, undefined, "no disagreement, nothing extra kept");
  const mw = settleAsset({ asset_type: "solar" }, read("a 50 MW solar farm"), { table });
  assert.equal(mw.input.capacity_mw, 50);
  assert.equal(settleAsset({ asset_type: "solar", capacity_mw: 20 }, read("a 50 MW solar farm"), { table }).input.capacity_mw, 20, "the analyst's own figure stands");
});

ok("settle: not said is asked; the analyst's guess is offered first", () => {
  assert.deepEqual(settleAsset({ asset_type: "oil-gas-field", assumed: true }, null, { table }), { ask: "guess", model: { asset_type: "oil-gas-field", assumed: true } });
  assert.equal(settleAsset({ asset_type: "other" }, null, { table }).ask, "unsaid");
  assert.equal(settleAsset({ asset_type: "solar" }, null, { table }).ask, "guess", "the analyst named it, but the person's words don't: asked");
  assert.equal(settleAsset({ asset_type: "other" }, read("for a solar farm and a wind farm"), { table }).ask, "several");
  assert.equal(settleAsset({ asset_type: "solar" }, read("just a general screen"), { table }).input.asset_type, "other");
});

ok("settle: something with no row, named in the person's own words, isn't asked again (30 Nov, Jubilee Gardens loop)", () => {
  const office = { place: "Jubilee Gardens", asset_type: "other", planned: "building an office" };
  const first = settleAsset(office, null, { table, messages: ["I'm interested in building an office, on jubilee gardens"] });
  assert.equal(first.ask, undefined, JSON.stringify(first));
  assert.equal(first.input.planned, "building an office");
  assert.equal(first.input.assumed, false);
  assert.deepEqual(first.from, { by: "words", words: "building an office" });
  // The guess button's own message, and a typed answer, settle it too.
  assert.equal(settleAsset(office, null, { table, messages: ["Screen Jubilee Gardens as a building an office site."] }).ask, undefined);
  assert.equal(settleAsset(office, null, { table, messages: ["Building an office"] }).ask, undefined);
  // Not said, or denied: still asked.
  assert.equal(settleAsset(office, null, { table, messages: ["Screen Jubilee Gardens for environmental constraints."] }).ask, "guess");
  assert.equal(settleAsset(office, null, { table, messages: ["not building an office, just looking"] }).ask, "guess");
  // A table row the analyst chose still needs the person's words read by the table.
  assert.equal(settleAsset({ asset_type: "solar" }, null, { table, messages: ["solar"] }).ask, "guess");
});

console.log(`${n} asset-words tests passed`);

ok("a denial before 'as a' or 'for a' isn't what's planned (30 Nov, Almondvale)", () => {
  const r = read("not as a hydro site, but a housing site");
  assert.equal(r.planned, "housing development", JSON.stringify(r));
  assert.equal(r.several, undefined);
  assert.equal(read("rather than for a solar farm, screen it for a warehouse").asset_type !== "solar", true);
  assert.equal(readAsset(["Screen Flats at Almond Vale as a hydro site.", "not as a hydro site, but a housing site"], table).planned, "housing development");
});

ok("flats and apartments are housing", () => {
  assert.equal(read("i'd like to screen a location for a housing development of 110 flats, just off almondvale parkway").planned, "housing development");
  assert.equal(read("a 110-flat scheme in Livingston").planned, "housing development");
  assert.equal(read("screen it for apartments").planned, "housing development");
  assert.equal(read("the site is next to the tidal flats"), null);
});

ok("a pick drops a focus that repeated the old 'what's planned', and keeps a real concern (F18)", () => {
  const office = { asset_type: "other", planned: "an office block" };
  assert.equal(focusAfterPick("office development", office), "");
  assert.equal(focusAfterPick("the offices' car parking", office), "");
  assert.equal(focusAfterPick("flooding", office), "flooding");
  // "building" says nothing about what's built: listed buildings stay a concern after an office building.
  assert.equal(focusAfterPick("listed buildings nearby", { asset_type: "other", planned: "office building" }), "listed buildings nearby");
  assert.equal(focusAfterPick("wind turbine noise", { asset_type: "wind-onshore" }), "");
  assert.equal(focusAfterPick("peat", { asset_type: "wind-onshore" }), "peat");
  assert.equal(focusAfterPick("", office), "");
  assert.equal(focusAfterPick(undefined, office), "");
});
