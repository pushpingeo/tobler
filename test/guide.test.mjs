// The guide (js/guide.js; 3 Dec 2026): every control it names by its label is on the page under that label.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GUIDE, GUIDE_DOCS, HELP_BASE, guideText } from "../js/guide.js";
import { PAGES } from "../help/nav.js";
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

await test("the guide points to the documentation: every page it names is a docs page under that label, and the analyst's text carries them", () => {
  const label = (file) => PAGES.find((p) => p.file === file)?.label;
  assert.ok(label(GUIDE_DOCS.file));
  assert.ok(guideText().includes(HELP_BASE));
  for (const s of GUIDE.filter((x) => x.more)) {
    assert.equal(s.more.label, label(s.more.file), `${s.id}: ${s.more.file}`);
    assert.ok(guideText().includes(`${HELP_BASE}${s.more.file}`));
  }
  assert.ok(GUIDE.filter((x) => x.more).length >= 5);
  // The guide says where things are; the docs explain. Kept short on purpose.
  assert.ok(GUIDE.every((s) => s.lines.length <= 3));
});

console.log(`guide: ${passed} passed`);
