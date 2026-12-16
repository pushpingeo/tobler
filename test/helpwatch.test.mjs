// The docs stay true to the code (Rob, 8 Dec 2026): every docs page says what it was written from (help/watch.json),
// and this fails when one of those has changed since the page was last read against it. The fix is to read the page,
// correct it, and record that: node scripts/docs-watch.mjs reviewed <page>. The checker is proved on broken input below.
import assert from "node:assert/strict";
import { PAGES } from "../help/nav.js";
import { readWatch, status, stale, staleMessage, declarationOf, readSource, markReviewed, privateDir } from "../scripts/docs-watch.mjs";

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok - ${name}`); };
const watch = readWatch();

test("every docs page says what it was written from, and nothing else is listed", () => {
  const files = PAGES.map((p) => p.file);
  for (const f of files) {
    const e = watch.pages[f];
    assert.ok(e, `help/${f} has no entry in help/watch.json: list what it was written from (scripts/docs-watch.mjs)`);
    assert.ok(Object.keys(e.sources || {}).length, `help/${f} lists no sources`);
    assert.match(e.reviewed || "", /^\d{4}-\d\d-\d\d$/, `help/${f} has no date it was last read`);
  }
  for (const f of Object.keys(watch.pages)) assert.ok(files.includes(f), `help/watch.json lists ${f}, which isn't a docs page`);
});

test("one declaration is read without its comments, and to the next top-level statement", () => {
  const src = "// about\nexport const A = 1; // why\n\n// B's comment\nexport function b(x) {\n  // inside\n  return x + A;\n}\nconst C = {\n  k: 2,\n};\n";
  assert.equal(declarationOf(src, "A"), "export const A = 1;");
  assert.equal(declarationOf(src, "b"), "export function b(x) {\n  return x + A;\n}");
  assert.equal(declarationOf(src, "C"), "const C = {\n  k: 2,\n};");
  assert.equal(declarationOf(src, "D"), null);
  assert.equal(declarationOf(src.replace("// B's comment", "// reworded"), "b"), declarationOf(src, "b"), "a reworded comment isn't a change");
  assert.notEqual(declarationOf(src.replace("x + A", "x - A"), "b"), declarationOf(src, "b"));
});

test("the kinds of source: a file, a declaration, a JSON value, a skill's version, and what's missing", () => {
  assert.ok(readSource("js/ntrrun.js#FLAG_LIMIT").text.startsWith("export const FLAG_LIMIT"));
  assert.equal(readSource("catalogue/config/uk.json#status").text, '"evaluated"');
  assert.match(readSource("skills/developable-area/SKILL.md#version").text, /^\d/);
  assert.ok(readSource("skills/developable-area/SKILL.md").text.includes("## Rules"));
  assert.match(readSource("js/ntrrun.js#NO_SUCH_THING").missing, /no top-level/);
  assert.match(readSource("catalogue/config/uk.json#no.such").missing, /has no/);
  assert.match(readSource("js/gone.js").missing, /isn't there/);
});

test("CLAUDE.md is watched too: it exists, lists sources and a date, and a folder or a pattern reads as its names", () => {
  const repo = watch.repo || {};
  assert.ok(repo["CLAUDE.md"], "CLAUDE.md has no entry under repo in help/watch.json");
  for (const [path, e] of Object.entries(repo)) {
    assert.ok(!readSource(path).missing, `${path} is watched but isn't there`);
    assert.ok(Object.keys(e.sources || {}).length, `${path} lists no sources`);
    assert.match(e.reviewed || "", /^\d{4}-\d\d-\d\d$/, `${path} has no date it was last read`);
  }
  const run = readSource("js/run/").text.split("\n");
  assert.ok(run.includes("ids.js") && run.length > 1, "a folder reads as its file names");
  const browser = readSource("scripts/browser-*.mjs").text.split("\n");
  assert.ok(browser.length > 1 && browser.every((n) => n.startsWith("browser-") && n.endsWith(".mjs")), "a pattern keeps only matching names");
  assert.match(readSource("js/no-such-folder/").missing, /isn't there/);
  const by = stale(status({ repo: { "CLAUDE.md": { reviewed: "2026-01-01", sources: { "js/run/": "000000000000" } } } }));
  const msg = staleMessage(by);
  assert.ok(msg.includes("  CLAUDE.md (last read 2026-01-01)") && !msg.includes("help/CLAUDE.md"), "a repo doc is named by its path");
  assert.ok(msg.includes("node scripts/docs-watch.mjs reviewed CLAUDE.md"));
});

test("the checker is proved on broken input: a changed, a missing and an unrecorded source are each raised, by page", () => {
  const broken = { pages: {
    "a.html": { reviewed: "2026-01-01", sources: { "js/ntrrun.js#FLAG_LIMIT": "000000000000", "catalogue/config/uk.json#status": "" } },
    "b.html": { reviewed: "2026-01-01", sources: { "js/ntrrun.js#NO_SUCH_THING": "abc" } },
    "c.html": { reviewed: "2026-01-01", sources: {} },
  } };
  const by = stale(status(broken));
  assert.deepEqual([...by.keys()], ["a.html", "b.html"]);
  assert.deepEqual(by.get("a.html").map((r) => r.state), ["changed", "new"]);
  assert.equal(by.get("b.html")[0].state, "missing");
  const msg = staleMessage(by);
  assert.ok(msg.includes("help/a.html (last read 2026-01-01)") && msg.includes("node scripts/docs-watch.mjs reviewed a.html b.html"));
  // Recording a page as read clears it; a source that's gone can't be recorded.
  markReviewed(broken, ["a.html"], "2026-02-02");
  assert.ok(!stale(status(broken)).has("a.html"));
  assert.equal(broken.pages["a.html"].reviewed, "2026-02-02");
  assert.throws(() => markReviewed(broken, ["b.html"], "2026-02-02"), /no top-level/);
});

test("no docs page's source has changed since the page was last read against it", () => {
  const rows = status(watch);
  const by = stale(rows);
  assert.equal(by.size, 0, `\n\n${staleMessage(by)}\n`);
  const skipped = rows.filter((r) => r.state === "skipped").length;
  if (skipped) console.log(`   (${skipped} private sources not looked at: tobler-skills isn't here${privateDir() ? "" : "; set TOBLER_SKILLS_DIR to check them"})`);
});

console.log(`helpwatch: ${n} tests`);
