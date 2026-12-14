// The docs under help/ (8 Dec 2026): every page in help/nav.js exists, is kept out of search engines, loads only the
// site's own files, and is linked from the docs' front page; a docs page shows the side list; and the few figures the
// pages type still match the files that hold them.
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { SECTIONS, PAGES, navHtml } from "../help/nav.js";

const read = (f) => readFileSync(new URL(`../help/${f}`, import.meta.url), "utf8");
const json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok - ${name}`); };

await test("every page in the list exists once, and every help page is in the list", () => {
  const files = PAGES.map((p) => p.file);
  assert.equal(new Set(files).size, files.length, "a page is listed twice");
  for (const f of files) assert.ok(existsSync(new URL(`../help/${f}`, import.meta.url)), `help/${f} is listed but missing`);
  for (const f of readdirSync(new URL("../help/", import.meta.url)).filter((x) => x.endsWith(".html"))) assert.ok(files.includes(f), `help/${f} isn't in help/nav.js`);
});

await test("every page is kept out of search engines and loads nothing from another site", () => {
  for (const p of PAGES) {
    const s = read(p.file);
    assert.match(s, /<meta name="robots" content="noindex, nofollow">/, `${p.file}: no noindex`);
    const outside = [...s.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]).filter((u) => /\.(js|css|woff2?|png|webp|svg)(\?|$)/.test(u));
    assert.deepEqual(outside, [], `${p.file} loads from another site`);
  }
});

await test("the front page links every page, and a docs page shows the side list", () => {
  const index = read("index.html");
  for (const p of PAGES) if (p.file !== "index.html") assert.ok(index.includes(`href="${p.file}"`), `help/index.html doesn't link ${p.file}`);
  for (const p of PAGES) {
    const s = read(p.file);
    assert.ok(s.includes('id="docs-nav"') && s.includes('src="nav.js"') && s.includes("../css/help.css"), `${p.file}: no side list`);
    assert.ok(/<nav id="docs-nav"[^>]*><a href="index\.html">/.test(s), `${p.file}: no way to the front page without script`);
  }
});

await test("links between docs pages, and their anchors, lead somewhere", () => {
  for (const p of PAGES) {
    const s = read(p.file);
    for (const [, file, hash] of s.matchAll(/href="([a-z-]+\.html)(?:#([\w-]+))?"/g)) {
      assert.ok(PAGES.some((x) => x.file === file), `${p.file} links ${file}, which isn't a docs page`);
      if (hash) assert.ok(read(file).includes(`id="${hash}"`), `${p.file} links ${file}#${hash}, which isn't there`);
    }
  }
});

await test("the side list marks the page you're on and the pages to come", () => {
  const html = navHtml("concepts.html");
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.equal((html.match(/to come/g) || []).length, PAGES.filter((p) => p.status === "stub").length);
  for (const s of SECTIONS) assert.ok(html.includes(`<h2>${s.title}</h2>`));
  for (const p of PAGES.filter((x) => x.status === "stub")) assert.ok(read(p.file).includes("This page isn't written yet"), `${p.file} is marked to come but doesn't say so`);
});

await test("figures typed on the pages match the files that hold them", async () => {
  const checks = json("catalogue/config/checks.json");
  assert.equal(checks.topics.length, 13, "concepts.html says thirteen topics");
  const must = checks.checks.filter((c) => c.default?.must).map((c) => c.id).sort();
  assert.deepEqual(must, ["bio.marine-protected", "bio.national-sites", "bio.nature-network", "bio.ramsar", "bio.sac", "bio.spa", "heritage.listed-buildings", "heritage.scheduled-monuments", "heritage.world-heritage",
    "landscape.national-landscapes", "landscape.national-parks", "water.flood-zones"].sort(), "constraints-screen.html lists the must-checks by name");
  const kinds = [...new Set(checks.checks.map((c) => c.answer))].sort();
  assert.deepEqual(kinds, ["classes", "count_by_band", "inside", "value_at_site"], "constraints-screen.html describes four kinds of query");
  const { FLAG_LIMIT } = await import("../js/ntrrun.js");
  assert.ok(read("constraints-screen.html").includes(`Up to ${FLAG_LIMIT},`), "constraints-screen.html states the flag limit");
  // countries.html's status table follows each country file's own status.
  const status = (f) => json(`catalogue/config/${f}.json`).status;
  assert.deepEqual([status("uk"), status("nl"), status("au"), status("us")], ["evaluated", "draft", "draft", "draft"], "countries.html says which countries are evaluated and which are drafts");
  assert.ok(!/\b6\d in all\b/.test(read("flags.html")), "flags.html types a count of checks");
  // geodesy.html and gis.html type the accuracy defaults and the band they make (Rob, 12 Dec 2026).
  const R = await import("../js/relation.js");
  assert.deepEqual([R.DEFAULT_ACCURACY_M, R.LAYER_DEFAULT_ACCURACY_M], [2, 5], "geodesy.html and gis.html say 2 m for a site, 5 m for a layer");
  assert.equal(Math.ceil(R.combinedAccuracy().within_m), 6, "the pages say about 6 m");
  for (const f of ["geodesy.html", "gis.html", "concepts.html", "flags.html"]) assert.ok(read(f).includes("about 6 m"), `${f} states the band`);
  const { KEPT_DAYS } = await import("../js/storedruns.js");
  for (const f of ["method.html", "outputs.html"]) assert.ok(read(f).includes(`${KEPT_DAYS} days`), `${f} states how long a stored run is kept`);
});

await test("the developable area page reads its tables from the files a run reads, and types no buffer", async () => {
  const s = read("developable-area.html");
  assert.ok(s.includes("../skills/developable-area/SKILL.md") && s.includes("../catalogue/assets.json") && s.includes('from "../js/developable.js"'));
  const { budgetRules } = await import("../js/developable.js");
  const rules = budgetRules({ body: readFileSync(new URL("../skills/developable-area/SKILL.md", import.meta.url), "utf8") });
  for (const k of new Set(rules.deductions.map((d) => d.kind))) assert.ok(s.includes(`k-${k}`), `the page has no words for the kind "${k}"`);
  const max = +readFileSync(new URL("../js/developable.js", import.meta.url), "utf8").match(/^const BUFFER_MAX_M = (\d+);/m)[1];
  assert.ok(s.includes(`The most a buffer can be is ${max / 1000} km`), "the page states the largest buffer a person can set");
});

await test("no page carries a person's name; every page gets the line on how the documentation is made", async () => {
  const { FOOT } = await import("../help/nav.js");
  assert.ok(FOOT.includes('href="index.html#about"') && /Written with AI/.test(FOOT));
  assert.ok(read("index.html").includes('id="about"'), "the front page has no \"About this documentation\"");
  assert.ok(read("index.html").includes("<h1>Tobler documentation</h1>"));
  for (const p of PAGES) assert.ok(!/Rob Dunfey/.test(read(p.file)), `${p.file} is signed`);
});

await test("the contamination page reads its lists from the profile, and typed limits on the other pages match the code", async () => {
  const s = read("contamination.html");
  assert.ok(s.includes("../catalogue/industries/energy.json") && s.includes("../catalogue/config/checks.json"));
  const study = json("catalogue/industries/energy.json").skills_offered.find((x) => x.id === "contamination-desk-study");
  assert.ok(study?.groups?.length === 3 && study.decisions?.length && study.full_study_adds?.length, "the study's entry lost a part the page shows");
  const { MAX_VERTICES, ACCEPT } = await import("../js/fileimport.js");
  assert.ok(read("places.html").includes(`over ${MAX_VERTICES.toLocaleString("en-GB")} corners`), "places.html states when an outline is simplified");
  for (const ext of ["geojson", "kml", "kmz", "shp", "zip"]) assert.ok(ACCEPT.includes(`.${ext}`), `places.html says ${ext} files are read`);
  const { seriesSheets } = await import("../js/mapsheet.js");
  assert.deepEqual(seriesSheets({ tobler_run: { flags: [] } }).map((x) => x.kind), ["site", "around"], "outputs.html: one sheet for the site, one for its surroundings, then one per theme with flags");
  assert.ok(read("outputs.html").includes("with radon, farmland grade or peat on the site"), "outputs.html: and one per theme with the land itself on the site (9 Dec)");
});

console.log(`help: ${n} tests`);
