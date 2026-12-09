// Which findings get a name on a screen map (js/maplabels.js; the cartography skill's section 8).
import assert from "node:assert/strict";
import { ownName, chooseLabels, labelFacts, labelPoints, LABEL_MAX, PER_FLAG, PER_TOPIC } from "../js/maplabels.js";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };
const feat = (label, km, extra = {}, geometry = { type: "Point", coordinates: [0, 0] }) => ({ type: "Feature", geometry, properties: { id: `${label}|${km}`, label, theme: "heritage", distance_km: km, ...extra } });
const on = (fs) => fs.filter((f) => f.properties.label_on).map((f) => f.properties.label);

test("a name of its own: not blank, not 'Unnamed feature', not the kind of thing, not the dataset's title", () => {
  assert.equal(ownName({ name: "River Nar SSSI", type: "protected area", dataset: "Sites of Special Scientific Interest, England" }), true);
  assert.equal(ownName({ name: "Water body", type: "water body" }), false);
  assert.equal(ownName({ name: "Provisional Agricultural Land Classification, England (Natural England)", dataset: "Provisional Agricultural Land Classification, England (Natural England)" }), false);
  assert.equal(ownName({ name: "Unnamed feature" }), false);
  assert.equal(ownName({ name: "  " }), false);
});

test("a class, a zone and a wide area round the site are never named; a named thing is", () => {
  const fs = [feat("Grade 2", 0, { named: false }), feat("SSSI Impact Risk Zones", 0, { named: false }), feat("The Wash", 0, { named: true, surrounds: true }), feat("Castle Acre Priory", 0.4, { named: true })];
  assert.deepEqual(on(chooseLabels(fs)), ["Castle Acre Priory"]);
});

test("a real thing is named once, on its nearest piece, and a name appears once", () => {
  const fs = [feat("River Nar", 2, { named: true, entity: "e:nar" }), feat("River Nar", 0.1, { named: true, entity: "e:nar" }), feat("River Nar", 5, { named: true, entity: "e:nar" }),
    feat("Swaffham Road", 1, { named: true, entity: "e:r1" }), feat("Swaffham Road", 3, { named: true, entity: "e:r2" })];
  chooseLabels(fs);
  assert.deepEqual(fs.map((f) => f.properties.label_on), [false, true, false, true, false]);
});

test("what a flag cites comes first, four per flag in the flags' order; then the nearest, three per topic; a fixed number in all", () => {
  const flagged = Array.from({ length: 6 }, (_, i) => feat(`F1 thing ${i}`, 10 + i, { named: true, flag_rank: 0 }));
  const second = feat("F2 thing", 30, { named: true, flag_rank: 1 });
  const near = Array.from({ length: 5 }, (_, i) => feat(`Near ${i}`, i / 10, { named: true }));
  const fs = [...near, ...flagged, second];
  chooseLabels(fs);
  assert.deepEqual(on(flagged), ["F1 thing 0", "F1 thing 1", "F1 thing 2", "F1 thing 3"].slice(0, PER_FLAG));
  assert.equal(second.properties.label_on, true);
  assert.deepEqual(on(near), ["Near 0", "Near 1", "Near 2"].slice(0, PER_TOPIC));
  // The cap holds however many topics there are, and the flagged are inside it.
  const many = Array.from({ length: 60 }, (_, i) => feat(`Thing ${i}`, i, { named: true, theme: `t${i % 30}` }));
  assert.equal(on(chooseLabels(many)).length, LABEL_MAX);
  // A piece a flag cites carries the name, even when another piece of the same thing is nearer.
  const pieces = [feat("Long Dyke", 0.2, { named: true, entity: "e:d" }), feat("Long Dyke", 4, { named: true, entity: "e:d", flag_rank: 0 })];
  chooseLabels(pieces);
  assert.deepEqual(pieces.map((f) => f.properties.label_on), [false, true]);
});

test("a search's findings (no run) are judged by their own names", () => {
  const fs = [feat("Loch Ness", 1), feat("water body", 2, { type: "water body" }), feat("", 0)];
  assert.deepEqual(on(chooseLabels(fs)), ["Loch Ness"]);
});

test("label points: one point per named feature, inside an area, on a line beside the site", () => {
  const square = { type: "Polygon", coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] };
  const river = { type: "MultiLineString", coordinates: [[[0, 5], [10, 5]], [[20, 5], [30, 5]]] };
  const fs = [feat("A wood", 0, { label_on: true }, square), feat("A river", 0, { label_on: true }, river), feat("A cross", 0, { label_on: true }), feat("Off", 0, { label_on: false })];
  const pts = labelPoints(fs, { near: [21, 4] });
  assert.equal(pts.length, 3);
  assert.deepEqual(pts.map((p) => p.properties.at), ["shape", "shape", "point"]);
  const [w, r] = pts.map((p) => p.geometry.coordinates);
  assert.ok(w[0] > 0 && w[0] < 2 && w[1] > 0 && w[1] < 2);
  assert.ok(Math.abs(r[0] - 21) < 0.01 && Math.abs(r[1] - 5) < 0.01, `the river is named where it passes the site (${r})`);
  // With no site, a line is named at the middle of its longest piece.
  const mid = labelPoints([fs[1]])[0].geometry.coordinates;
  assert.ok(mid[0] > 0 && mid[0] < 30 && Math.abs(mid[1] - 5) < 0.1);
});

test("a run's facts: a count check's named rows are named; a class check's, a zone's and a network's aren't; flags and entities come from the joins", () => {
  const ev = (fid, name, queries, extra = {}) => ({ type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { role: "evidence", fid, name, queries, distance_km: 1, ...extra } });
  const record = { tobler_run: {
    checks: [
      { id: "bio.sssi", state: "found", answer: "count", count: 1, sources: [{ query: "q1" }], features: [{ fid: "E1", name: "River Nar SSSI" }] },
      { id: "land.alc", state: "found", answer: "classes", classes: [], sources: [{ query: "q2" }], features: [{ fid: "E2" }] },
      { id: "bio.irz", state: "found", irz: [], inside: true, sources: [{ query: "q3" }], features: [{ fid: "E3" }] },
      { id: "com.res", state: "found", answer: "count", count: 0, sources: [{ query: "q4" }], features: [{ fid: "E4", network: true }] },
    ],
    flags: [{ id: "F-01", fids: ["E1"], evidence: [] }],
  }, features: [ev("E1", "River Nar SSSI", ["q1"]), ev("E2", "Grade 3", ["q2"]), ev("E3", "SSSI Impact Risk Zones, England (Natural England)", ["q3"]), ev("E4", "Wimpey estate", ["q4"]),
    ev("E5", "River Nar SSSI", ["q1"], { surrounds: true }), ev("E6", "Stream", ["q1"], { unnamed: true })] };
  const facts = labelFacts(record);
  // E6: the run marked its name as a stock word (js/identity.js rule 3), so it is never printed.
  assert.deepEqual(["E1", "E2", "E3", "E4", "E5", "E6"].map((k) => facts.get(k).named), [true, false, false, false, false, false]);
  assert.equal(facts.get("E1").flag_rank, 0);
  assert.equal(facts.get("E2").flag_rank, null);
  assert.ok(facts.get("E1").entity);
});

console.log(`maplabels: ${n} tests`);
