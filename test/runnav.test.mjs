// The views of one run (js/runnav.js; Rob, 4 Dec): Map · Report · Briefing keep the run, units and project, and Map
// goes back to the workspace on the same site, with or without .html.
import assert from "node:assert/strict";
import { viewLinks } from "../js/runnav.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok", name); };

test("from the report: the briefing keeps the code, units and project; Map is the workspace", () => {
  const L = viewLinks("https://asktobler.com/report.html?u=metric&p=abc#CODE");
  assert.equal(L.briefing, "https://asktobler.com/video.html?u=metric&p=abc#CODE");
  assert.equal(L.report, "https://asktobler.com/report.html?u=metric&p=abc#CODE");
  assert.equal(L.map, "https://asktobler.com/");
  assert.equal(L.project, "abc");
});

test("without .html (as asktobler.com serves pages) and under a folder (github.io)", () => {
  const L = viewLinks("https://asktobler.com/video?u=imperial&voice=lily#X");
  assert.equal(L.report, "https://asktobler.com/report.html?u=imperial#X");
  const G = viewLinks("https://pushpingeo.github.io/tobler/video.html?p=q#X");
  assert.equal(G.map, "https://pushpingeo.github.io/tobler/");
  assert.equal(G.report, "https://pushpingeo.github.io/tobler/report.html?p=q#X");
});

test("a shared link has no project and no place", () => {
  const L = viewLinks("https://asktobler.com/report.html#X");
  assert.equal(L.project, null);
  assert.equal(L.place, null);
});

test("since the tabs (18 Dec): a run's pages carry its place; the embedded report's links leave embed behind", () => {
  const L = viewLinks("https://beta.asktobler.com/report.html?embed=1&u=metric&place=pl_abc#CODE");
  assert.equal(L.place, "pl_abc");
  assert.equal(L.briefing, "https://beta.asktobler.com/video.html?u=metric&place=pl_abc#CODE");
  assert.equal(L.report, "https://beta.asktobler.com/report.html?u=metric&place=pl_abc#CODE");
});

console.log(`${passed} passed`);
