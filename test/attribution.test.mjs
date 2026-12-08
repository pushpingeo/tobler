// Attribution statements (js/attribution.js; 3 Dec 2026).
import assert from "node:assert/strict";
import { attributionLines, mapCredits, lookUpAttributions, OGL_LINE, OSM_LINE } from "../js/attribution.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };

const NE = { dataset: "SSSI, England", publisher: "Natural England", licence: "Open Government Licence v3.0", atlas_id: "ne1" };
const HE = { dataset: "Listed buildings", publisher: "Historic England", licence: "Open Government Licence v3.0", atlas_id: "he1" };
const OSM = { dataset: "OpenStreetMap: main roads", publisher: "OpenStreetMap contributors", licence: "ODbL 1.0" };
const CC = { dataset: "Vessel density", publisher: "EMODnet", licence: "CC BY 4.0" };
const NONE = { dataset: "Some council layer", publisher: "Anytown Council", licence: "" };

await test("OGL without a publisher's statement gets the OGL's own wording once, naming the publishers", () => {
  const l = attributionLines([NE, HE, NE]);
  assert.equal(l.length, 1);
  assert.ok(l[0].text.startsWith(OGL_LINE));
  assert.match(l[0].text, /Natural England, Historic England/);
});

await test("a publisher's own statement is used verbatim and replaces the OGL fallback for that source", () => {
  const stmt = "© Natural England copyright. Contains Ordnance Survey data © Crown copyright and database right 2024.";
  const l = attributionLines([NE, HE], { attributions: new Map([[NE.atlas_id, stmt]]) });
  assert.equal(l[0].text, stmt);
  assert.equal(l[0].from, "publisher");
  assert.match(l[1].text, /Open Government Licence.*Source: Historic England\./);
});

await test("OpenStreetMap, CC BY and an unstated licence are each credited", () => {
  const l = attributionLines([OSM, CC, NONE]).map((x) => x.text);
  assert.ok(l.includes(OSM_LINE));
  assert.ok(l.includes("Vessel density: EMODnet (CC BY 4.0)."));
  assert.ok(l.includes("Some council layer: Anytown Council (licence not stated)."));
});

await test("Canada's OGL isn't read as the UK's", () => {
  const l = attributionLines([{ dataset: "x", publisher: "NRCan", licence: "Open Government Licence – Canada" }]);
  assert.ok(!l[0].text.startsWith(OGL_LINE));
});

await test("the map's credits are short, name the publishers and carry the OGL and OSM wording", () => {
  const t = mapCredits([NE, HE, OSM]);
  assert.match(t, /^Data: Historic England, Natural England;/);
  assert.match(t, /Open Government Licence v3\.0/);
  assert.match(t, /© OpenStreetMap contributors/);
  assert.equal(mapCredits([]), "");
  const many = mapCredits([1, 2, 3, 4, 5, 6].map((i) => ({ dataset: `d${i}`, publisher: `P${i}`, licence: "Open Government Licence v3.0" })));
  assert.match(many, /and 2 more/);
});

await test("statements are looked up by atlas id; a failure leaves the licence's wording", async () => {
  const atlas = async (tool, { id }) => { assert.equal(tool, "get_dataset"); if (id === "he1") throw new Error("down"); return { attribution: "  © NE.  " }; };
  const m = await lookUpAttributions([NE, HE, OSM], atlas);
  assert.equal(m.get(NE.atlas_id), "© NE.");
  assert.ok(!m.has(HE.atlas_id));
});

await test("the entity, step 4: a statement belongs to its layer, not to another layer with the same title", () => {
  const stmt = "© Natural England copyright.";
  const twin = { ...NE, atlas_id: "ne-other", publisher: "Natural England (marine)" };
  const l = attributionLines([NE, twin], { attributions: new Map([[NE.atlas_id, stmt]]) });
  assert.equal(l[0].text, stmt);
  assert.match(l[1].text, /Open Government Licence.*Natural England \(marine\)/, "the twin keeps its licence's wording");
});

console.log(`attribution: ${passed} passed`);
