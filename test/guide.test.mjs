// The guide (js/guide.js; 3 Dec 2026): every control it names by its label is on the page under that label.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GUIDE, guideText } from "../js/guide.js";
import { placeToolDefs } from "../js/placetools.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const page = readFileSync(new URL("../index.html", import.meta.url), "utf8") + readFileSync(new URL("../report.html", import.meta.url), "utf8") + readFileSync(new URL("../js/sitetree.js", import.meta.url), "utf8") + readFileSync(new URL("../js/runnav.js", import.meta.url), "utf8");

await test("the guide's quoted button labels and named controls are on the pages and the site list", () => {
  for (const label of ["Screen for environmental constraints", "Adjust", "Open report", "Save as PDF", "Map series", "Download data", "Briefing", "Sites and screens", "Settings", "Start a new project"]) {
    assert.ok(guideText().includes(label), `guide names ${label}`);
    assert.ok(page.includes(label), `page has ${label}`);
  }
});

await test("every section has an id, a title and lines; the text joins them all", () => {
  const ids = new Set();
  for (const s of GUIDE) { assert.ok(s.id && s.title && s.lines.length); assert.ok(!ids.has(s.id)); ids.add(s.id); }
  for (const s of GUIDE) assert.ok(guideText().includes(s.title));
});

await test("show_guide is offered to the analyst, with the sections as its topics", () => {
  const d = placeToolDefs([]).find((t) => t.name === "show_guide");
  assert.ok(d);
  assert.deepEqual(d.input_schema.properties.topic.enum, GUIDE.map((s) => s.id));
});

console.log(`guide: ${passed} passed`);
