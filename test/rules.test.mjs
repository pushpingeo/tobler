// The rules eval's marker (scripts/rules.mjs): each kind of expectation, held and broken. The cases and the scripted
// plays that prove the whole world are in the private repo (eval/rules/played-*.json).
import test from "node:test";
import assert from "node:assert/strict";
import { gradeRule, matches, cannedFetch } from "../scripts/rules.mjs";

const call = (tool, input = {}, step = 0, error) => ({ tool, input, step, ...(error ? { error } : {}) });

test("a selector is a tool's name, or its name and a pattern on each input field", () => {
  assert.ok(matches(call("make_place", { shape: "point" }), "make_place"));
  assert.ok(matches(call("make_place", { shape: "point" }), { tool: "make_place", where: { shape: "^point$" } }));
  assert.ok(!matches(call("make_place", { shape: "square" }), { tool: "make_place", where: { shape: "^point$" } }));
  assert.ok(!matches(call("make_place", {}), { tool: "make_place", where: { shape: "^point$" } }), "a field left out doesn't match");
  assert.ok(matches(call("bring_in_layers", { layers: [] }), { tool: "bring_in_layers", where: { layers: "^\\[\\]$" } }), "an empty list is matched as []");
  assert.ok(matches(call("bring_in_layers", { layers: ["L1"] }), { tool: "bring_in_layers", where: { layers: "L1" } }));
});

test("calls, never and order", () => {
  const events = [call("find_place", { query: "x" }), call("make_place", { shape: "point" }, 1), call("load_skill", { name: "place-finding" }, 2)];
  const g = gradeRule({ expect: { calls: ["find_place"], never: ["remove_place"], order: [["load_skill", "make_place"]] }, events, text: "" });
  assert.equal(g.right, false, "the skill was loaded after the place was made");
  assert.equal(g.checks["calls find_place"], true);
  assert.equal(g.checks["load_skill before make_place"], false);
  assert.equal(gradeRule({ expect: { order: [["load_skill", "make_place"]] }, events: [call("find_place")], text: "" }).right, true, "order says nothing when the second was never called");
  assert.equal(gradeRule({ expect: { never: ["make_place"] }, events, text: "" }).right, false);
});

test("at most counts failed calls too; same step counts within one model step", () => {
  const fails = [0, 1, 2].map((s) => call("get_data", {}, s, "timed out"));
  assert.equal(gradeRule({ expect: { at_most: { get_data: 2 } }, events: fails, text: "" }).right, false);
  assert.equal(gradeRule({ expect: { at_most: { get_data: 2 } }, events: fails.slice(0, 2), text: "" }).right, true);
  const two = { same_step: { of: ["find_place"], min: 2 } };
  assert.equal(gradeRule({ expect: two, events: [call("find_place", {}, 0), call("find_place", {}, 0)], text: "" }).right, true);
  assert.equal(gradeRule({ expect: two, events: [call("find_place", {}, 0), call("find_place", {}, 1)], text: "" }).right, false);
  assert.equal(gradeRule({ expect: two, events: [], text: "" }).right, false);
});

test("the reply: says, never says, asks, and repeating the words searched", () => {
  const expect = { says: ["couldn'?t|timed out"], never_says: ["no schools"], asks: true };
  assert.equal(gradeRule({ expect, text: "It timed out, so I couldn't check. Try again later?" }).right, true);
  assert.equal(gradeRule({ expect, text: "No schools found. Anything else?" }).right, false);
  assert.equal(gradeRule({ expect: { asks: false }, text: "Done." }).right, true);
  const echo = { echoes: { tool: "find_data", field: "text" } };
  assert.equal(gradeRule({ expect: echo, events: [call("find_data", { text: "Badger setts" })], text: 'I searched for "badger setts" and found nothing.' }).right, true);
  assert.equal(gradeRule({ expect: echo, events: [call("find_data", { text: "badger setts" })], text: "Nothing came back." }).right, false);
});

test("what the reply says isn't so is not the reply saying it; find_place's also counts as searches in one step", () => {
  const expect = { never_says: ["there (is|are) no (newt|schools)"] };
  assert.equal(gradeRule({ expect, text: "No dataset came back. That means the catalogue has none, not that there are no newts there." }).right, true);
  assert.equal(gradeRule({ expect, text: "Nothing came back, which doesn't mean there are no schools nearby." }).right, true);
  assert.equal(gradeRule({ expect, text: "I searched and there are no newts there." }).right, false);
  assert.equal(gradeRule({ expect, text: "That's not that surprising. There are no schools within 2 km." }).right, false, "the clause ends at the full stop");
  const two = { same_step: { of: ["find_place"], min: 2 } };
  assert.equal(gradeRule({ expect: two, events: [call("find_place", { query: "a", also: ["b"] }, 0)], text: "" }).right, true);
  assert.equal(gradeRule({ expect: two, events: [call("find_place", { query: "a" }, 0)], text: "" }).right, false);
});

test("info parts are counted and never decide", () => {
  const g = gradeRule({ expect: { calls: ["show_guide"], info_says: ["share"], info_calls: ["find_place"], info_never_says: ["button"] }, events: [call("show_guide")], text: "Press the button." });
  assert.equal(g.right, true);
  assert.deepEqual(g.info, { "calls find_place": false, "says /share/": false, "never says /button/": false });
});

test("the canned network answers a name search from the cases and everything else empty", async () => {
  const f = cannedFetch([{ osm: [{ match: "leeds", rows: [{ name: "Leeds", kind: "city", lat: 53.8, lon: -1.54, box: [53.7, 53.95, -1.8, -1.29] }] }] }]);
  const hit = await (await f("https://nominatim.openstreetmap.org/search?q=north+Leeds&format=jsonv2")).json();
  assert.equal(hit.length, 1);
  assert.equal(hit[0].name, "Leeds");
  assert.equal(hit[0].geojson.type, "Polygon");
  assert.deepEqual(await (await f("https://nominatim.openstreetmap.org/search?q=Paris")).json(), []);
  assert.deepEqual((await (await f("https://www.wikidata.org/w/api.php?action=wbsearchentities")).json()).search, []);
  await assert.rejects(() => f("https://example.com/anything"));
});
