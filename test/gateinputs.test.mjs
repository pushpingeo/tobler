// The gate's inputs are settled as a session settles them (loose-ends H26): from the person's words by Tobler's own
// reading, and where Tobler would ask, by the button a person would press. Own fixtures; no gate site is named here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gateInputs } from "../scripts/gate-inputs.mjs";

const table = JSON.parse(readFileSync(new URL("../catalogue/assets.json", import.meta.url), "utf8"));
const picks = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url), "utf8")).asset_picks;
const site = (o) => ({ id: "t-1", name: "Test Hill", ...o });

test("words Tobler reads settle the asset, and a drafted asset type is ignored", () => {
  const r = gateInputs(site({ said: "Screen this site for a 50 MW wind farm", inputs: { asset_type: "other", planned: "something else", tip_height_m: 180 } }), table, picks);
  assert.equal(r.by, "words");
  assert.equal(r.inputs.asset_type, "wind-onshore");
  assert.equal(r.inputs.planned, undefined);
  assert.equal(r.inputs.capacity_mw, 50);
  assert.equal(r.inputs.tip_height_m, 180);
  assert.equal(r.inputs.assumed, false);
  assert.deepEqual(r.inputs.asset_from, { by: "words", words: "a 50 MW wind farm" });
});

test("something with no row keeps the table's label for it", () => {
  const r = gateInputs(site({ said: "Screen this site for 200 new homes" }), table, picks);
  assert.equal(r.inputs.asset_type, "other");
  assert.equal(r.inputs.planned, "housing development");
});

test("where Tobler would ask, the pick is pressed and read as the page reads it", () => {
  const r = gateInputs(site({ said: "Screen this site for an open cut coal operation", pick: "Mine" }), table, picks);
  assert.equal(r.by, "pick");
  assert.equal(r.inputs.asset_type, "mine");
  assert.deepEqual(r.messages, ["Screen this site for an open cut coal operation", "Screen Test Hill as a mine site."]);
});

test("a general screen can be picked", () => {
  const r = gateInputs(site({ said: "Screen this area", pick: "general" }), table, picks);
  assert.equal(r.inputs.asset_type, "other");
  assert.equal(r.inputs.planned, undefined);
});

test("it refuses to guess: no pick, an unknown pick, two things named", () => {
  assert.throws(() => gateInputs(site({ said: "Screen this area" }), table, picks), /would ask/);
  assert.throws(() => gateInputs(site({ said: "Screen this area", pick: "Spaceport" }), table, picks), /no button/);
  assert.throws(() => gateInputs(site({ said: "Screen this site for a solar farm or for a wind farm" }), table, picks), /more than one/);
  assert.throws(() => gateInputs(site({ said: "Screen this area", pick: "Offshore wind" }), table, picks), /no button/);
});

test("a set without words runs on its drafted inputs and says so", () => {
  const r = gateInputs(site({ inputs: { asset_type: "solar", capacity_mw: 10 } }), table, picks);
  assert.equal(r.by, "drafted");
  assert.deepEqual(r.inputs, { asset_type: "solar", capacity_mw: 10 });
});
