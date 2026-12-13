// The site picker's layer logic (13 Dec 2026; js/filepick.js): which layers are offered, in what order, what's picked
// at the start, and the page furniture left out. Built from a file-shaped object, so no PDF is needed here; the
// development documents (Barachander, Lairg III) are third parties' and are tried by hand from tobler-skills' eval.
import assert from "node:assert/strict";
import { siteLayers, firstPick, countWords, isFurniture } from "../js/filepick.js";

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error(`fail: ${name}`); throw e; } };
const doc = (frame, accuracy_m) => ({ file: "x.pdf", page: 29, frame, accuracy_m });
let n = 0;
const file = (spec) => {
  const layers = [], features = [];
  for (const [name, kind, count, d, extra = {}] of spec) {
    layers.push({ name, crs: {}, ...(d ? { document: d } : {}) });
    for (let i = 0; i < count; i++) features.push({ fid: `F${++n}`, layer: name, kind, label: `${name} ${i + 1}`, size: kind === "polygon" ? { area_ha: 10 } : kind === "line" ? { length_km: 1 } : { points: 1 }, props: extra });
  }
  return { name: "x.pdf", layers, features };
};

test("a GeoPDF like Barachander: the main map's red line first and picked; the inset's copy next, marked; furniture out", () => {
  const f = file([
    ["Proposed Wind Farm Tracks", "polygon", 112, doc("Layers", 3.7)],
    ["Turbine Layout", "point", 9, doc("Layers", 29)],
    ["Red Line Boundary 20.10.26", "polygon", 2, doc("Site", 65.1)],
    ["Red Line Boundary", "polygon", 1, doc("Layers", 3.7), { framed: true }],
    ["Legend", "polygon", 2, doc("Layers", 3.7)],
    ["Existing FLS Track", "line", 1, doc("Layers", 3.7)],
  ]);
  const s = siteLayers(f);
  assert.deepEqual(s.cards.map((c) => c.name), ["Red Line Boundary", "Red Line Boundary 20.10.26", "Proposed Wind Farm Tracks", "Turbine Layout", "Existing FLS Track"]);
  assert.deepEqual(s.furniture, ["Legend"]);
  assert.equal(s.cards[1].inset, true, "the overview frame's boundary is an inset");
  assert.equal(s.cards[0].inset, false);
  assert.equal(s.cards[0].framed, true, "cut at the map frame, carried to the card");
  assert.equal(s.cards[2].area_ha, 1120, "areas added up for the layer");
  const p = firstPick(s);
  assert.equal(p.index, 0);
  assert.equal(p.fids.length, 1);
  assert.match(p.why, /Red Line Boundary, on the main map/);
});

test("no boundary by name: nothing picked, the first layer shown; very large layers come last", () => {
  const f = file([["Coastline", "polygon", 1500, doc("Layers", 880)], ["Offshore wind agreements", "polygon", 94, doc("Layers", 880)], ["Cable corridors", "line", 30, doc("Layers", 880)]]);
  const s = siteLayers(f);
  assert.deepEqual(s.cards.map((c) => c.name), ["Offshore wind agreements", "Cable corridors", "Coastline"]);
  const p = firstPick(s);
  assert.equal(p.fids.length, 0, "nothing is picked for the person without a reason");
  assert.equal(p.why, null);
});

test("annotation, layout and frame layers from a GIS layout are furniture; real layers aren't", () => {
  for (const nm of ["UK_OffshoreWindAgreements_WGS84_20210226Anno", "TCE_InterconnectorAgreements_20210318Anno (markers)", "Legend", "North Arrow", "Text 4", "Line 6", "Rectangle 1", "Layers Map Frame", "WGS84", "Alternating Scale Bar"]) assert.ok(isFurniture(nm), nm);
  for (const nm of ["Red Line Boundary", "Turbine Layout", "Offshore Wind Export Cable Corridors", "Annotated sites", "Transmission Line Corridor"]) assert.ok(!isFurniture(nm), nm);
});

test("a shapefile's furniture-like name isn't dropped: only a PDF's layers are layout", () => {
  const s = siteLayers(file([["Legend", "polygon", 2, null]]));
  assert.equal(s.cards.length, 1);
});

test("one shape in one layer is picked; counts read in words", () => {
  const s = siteLayers(file([["plot", "polygon", 1, null]]));
  assert.equal(firstPick(s).fids.length, 1);
  assert.equal(countWords({ count: 1, kind: "polygon" }), "1 area");
  assert.equal(countWords({ count: 16796, kind: "polygon" }), "16,796 areas");
  assert.equal(countWords({ count: 9, kind: "point" }), "9 points");
});

console.log(`filepick: ${passed} passed`);
