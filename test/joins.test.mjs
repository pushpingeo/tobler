// js/joins.js: the one owner of joins between evidence rows, checks, flags and sources (the entity, step 4).
import assert from "node:assert/strict";
import { lineKeys } from "../js/lines.js";
import { readFileSync, readdirSync } from "node:fs";
import { runJoins, legacyTitleJoin, hasQueryIds, layerKey, entityGroups, siteOnlyFids, landItselfTopics } from "../js/joins.js";
import { topicPages } from "../js/report.js";
import { topicOf } from "../js/findings.js";
import { sheetInputs, seriesSheets } from "../js/mapsheet.js";
import { slimRun, encodeRun, decodeRun } from "../js/share.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok", name); };

// Two layers with one title (England's and Wales's "Listed Buildings"), each read by its own check: the shape no id-less
// join can tell apart. E1, E2 are England's; E3 Wales's; E4 England's beyond the check's reach (read, not listed).
const row = (fid, name, d, q) => ({ type: "Feature", geometry: null, properties: { role: "evidence", fid, name, distance_km: d, dataset: "Listed Buildings", publisher: q ? (q.includes("eng") ? "Historic England" : "Cadw") : "", licence: "OGL", ...(q ? { queries: [q] } : {}) } });
const src = (id, q, publisher) => ({ atlas_id: id, dataset: "Listed Buildings", publisher, licence: "OGL", state: "answered", ...(q ? { query: q } : {}) });
const record = (withIds = true) => ({
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: null, properties: { role: "site", name: "Site" } },
    row("E1", "Old Mill", 0.4, withIds && "q:eng|"), row("E2", "Kirk", 0.9, withIds && "q:eng|"), row("E3", "Tower", 1.2, withIds && "q:wal|"), row("E4", "Barn", 4, withIds && "q:eng|"),
    // Brought in after an earlier run, no check names it.
    { type: "Feature", geometry: null, properties: { role: "evidence", fid: "E5", name: "Pipe", distance_km: 2, dataset: "UKCS pipelines", publisher: "NSTA", licence: "NSTA OUL", ...(withIds ? { queries: ["q:in:pipe"] } : {}) } },
  ],
  tobler_run: {
    checks: [
      { id: "heritage.england", label: "Listed buildings (England)", sources: [src("eng", withIds && "q:eng|", "Historic England")], features: [{ fid: "E1", name: "Old Mill" }, { fid: "E2", name: "Kirk" }] },
      { id: "heritage.wales", label: "Listed buildings (Wales)", sources: [src("wal", withIds && "q:wal|", "Cadw")], features: [{ fid: "E3", name: "Tower" }] },
    ],
    checked: [],
    flags: [
      { id: "F-01", fids: ["E3"], evidence: [{ fid: "E3", traced: true }] },
      { id: "F-02", fids: [], evidence: [{ check: "heritage.england", dataset: "Listed Buildings", traced: true }] },
    ],
  },
});
const P = (rec, fid) => rec.features.find((f) => f.properties.fid === fid).properties;

test("a record with query ids joins by id; one without (tobler-run/2) by title", () => {
  assert.equal(hasQueryIds(record(true)), true);
  assert.equal(hasQueryIds(record(false)), false);
  assert.equal(runJoins(record(true)).legacy, false);
  assert.equal(runJoins(record(false)).legacy, true);
});

test("checks: two same-title layers never share a check, listed or only read", () => {
  const rec = record(true), J = runJoins(rec);
  assert.deepEqual(J.checksOf(P(rec, "E1")), ["heritage.england"]);
  assert.deepEqual(J.checksOf(P(rec, "E3")), ["heritage.wales"]);
  assert.equal(J.checkOf(P(rec, "E4")), "heritage.england", "read beyond reach: its check by query, not by title");
  assert.equal(J.checkOf(P(rec, "E5")), null, "a brought-in layer belongs to no check");
  assert.deepEqual(J.rowsOf("heritage.england").map((p) => p.fid), ["E1", "E2", "E4"]);
  assert.deepEqual(J.rowsOf("heritage.wales").map((p) => p.fid), ["E3"]);
  assert.deepEqual(J.rowsOf("no.such"), []);
});

test("flags: by fid first, then by a whole check it cites; Wales's tower isn't cited by England's check", () => {
  const rec = record(true), J = runJoins(rec);
  assert.deepEqual(J.flagsOf(P(rec, "E3")), ["F-01"]);
  assert.deepEqual(J.flagsOf(P(rec, "E1")), ["F-02"]);
  assert.deepEqual(J.flagsOf(P(rec, "E4")), ["F-02"], "a finding citing a check takes everything it read");
  assert.deepEqual(J.flagOf(P(rec, "E3")), { flag_rank: 0, flag: "F-01" });
  assert.deepEqual(J.flagOf(P(rec, "E2")), { flag_rank: 1, flag: "F-02" });
  assert.equal(J.flagOf(P(rec, "E5")), null);
});

test("sources: each row's own layer, by query; a brought-in layer by its atlas id; layers keyed by atlas id", () => {
  const rec = record(true), J = runJoins(rec);
  assert.equal(J.sourceOf(P(rec, "E1")).atlas_id, "eng");
  assert.equal(J.sourceOf(P(rec, "E3")).atlas_id, "wal");
  assert.equal(J.sourceOf(P(rec, "E5")).atlas_id, "pipe");
  assert.notEqual(layerKey(J.sourceOf(P(rec, "E1"))), layerKey(J.sourceOf(P(rec, "E3"))), "two layers, two keys, whatever they're called");
  assert.equal(layerKey({ tool: "boundaries", dataset: "Countries" }), "boundaries|Countries");
  assert.equal(J.sourceOf({ fid: "E9", dataset: "x" }), null, "nothing says where a row with no query came from");
});

test("legacy (tobler-run/2): by title, as before; same-title layers share, and that is kept, not guessed past", () => {
  const rec = record(false), J = legacyTitleJoin(rec);
  assert.deepEqual(J.checksOf(P(rec, "E1")), ["heritage.england"], "listed: its own check");
  assert.deepEqual(J.checksOf(P(rec, "E4")), ["heritage.england", "heritage.wales"], "read only: every check of that title");
  assert.equal(J.checkOf(P(rec, "E4")), null, "two checks read that title: neither is picked (today's dsCheck)");
  assert.deepEqual(J.rowsOf("heritage.wales").map((p) => p.fid), ["E1", "E2", "E3", "E4"]);
  assert.deepEqual(J.flagsOf(P(rec, "E3")), ["F-01", "F-02"], "England's whole-check flag reaches Wales's tower by title");
  assert.equal(J.sourceOf(P(rec, "E3")).atlas_id, "eng", "the first layer of that title");
  assert.equal(J.sourceOf(P(rec, "E5")).dataset, "UKCS pipelines");
  assert.equal(J.layerKey(J.sourceOf(P(rec, "E3"))), J.layerKey({ atlas_id: "wal", dataset: "Listed Buildings" }), "one key per title, every reader alike");
});

test("a checked row's query names its source; a brought-in one its atlas id", () => {
  const J = runJoins(record(true));
  assert.equal(J.sourceOfQuery("q:wal|").atlas_id, "wal");
  assert.equal(J.sourceOfQuery("q:in:pipe").atlas_id, "pipe");
  assert.deepEqual(J.sourceOfQuery("q:an:B3"), { query: "q:an:B3" }, "a layer no check names is its query, never its title");
  assert.equal(J.sourceOfQuery(undefined), null);
});

test("Fable's review: one feature in parts by entity, else any answer in common, else name and layer as before", async () => {
  const { sameFeatureInParts } = await import("../js/joins.js");
  const a = { name: "Castledike Wood", queries: ["q:aw|NAME"] }, b = { name: "Castledike Wood", queries: ["q:aw|NAME", "q:an:B1"] };
  assert.ok(sameFeatureInParts(a, b), "the analyst asked the layer again: still one wood in parts");
  assert.ok(!sameFeatureInParts(a, { name: "Castledike Wood", queries: ["q:other|"] }), "another layer's wood of that name is another wood");
  assert.ok(!sameFeatureInParts({ name: "Sewage", entity: "e:atlas:S|N=1" }, { name: "Sewage", entity: "e:atlas:S|N=2" }), "two tanks with one name are two");
  assert.ok(sameFeatureInParts({ name: "Flood Zone 3", publisher: "EA" }, { name: "flood zone 3", publisher: "EA" }), "no ids: name and layer, as before");
});

test("Fable's review: two checks sharing a query name the listing one, in the run and in a link alike", () => {
  const shared = { query: "q:L|N", dataset: "L" };
  const row = { fid: "E11", dataset: "L", queries: ["q:L|N"] };
  const run = { features: [{ properties: { role: "evidence", ...row } }], tobler_run: { checks: [{ id: "A", sources: [shared], features: [] }, { id: "B", sources: [shared], features: [{ fid: "E11" }] }], flags: [] } };
  const link = { ...run, tobler_run: { ...run.tobler_run, checks: [{ id: "A", sources: [shared], features: [] }, { id: "B", sources: [shared], features: [], fids_also: ["E11"] }] } };
  assert.deepEqual(runJoins(run).checksOf(row), ["B"]);
  assert.deepEqual(runJoins(link).checksOf(row), ["B"]);
});

test("a map series' worth of joins (2,500 rows, 60 checks, 15 flags) stays well inside a frame budget", () => {
  const checks = Array.from({ length: 60 }, (_, i) => ({ id: `c${i}`, sources: [{ query: `q:L${i}|`, dataset: `L${i}` }], features: Array.from({ length: 20 }, (_, k) => ({ fid: `E${i * 40 + k + 1}` })) }));
  const features = Array.from({ length: 2500 }, (_, i) => ({ properties: { role: "evidence", fid: `E${i + 1}`, dataset: `L${i % 60}`, queries: [`q:L${i % 60}|`] } }));
  const flags = Array.from({ length: 15 }, (_, i) => ({ id: `F-${i}`, fids: [`E${i * 7 + 1}`], evidence: [{ check: `c${i}` }] }));
  const rec = { features, tobler_run: { checks, flags } };
  const t = performance.now();
  for (let sheet = 0; sheet < 14; sheet++) { const J = runJoins(rec); for (const f of features) { J.flagOf(f.properties); J.flagsOf(f.properties); J.checksOf(f.properties); J.sourceOf(f.properties); } }
  const ms = performance.now() - t;
  assert.ok(ms < 1500, `14 sheets took ${Math.round(ms)} ms (before Fable's review: about 190 ms for one)`);
});

// Invariant 13, joins (the entity, step 4): outside js/joins.js no code joins records by dataset title, as a map key
// (get, has, set, [ ], or a key template "${x.dataset}|…") or an equality between two titles. A name compared with a
// title isn't a join. Each line allowed here says why; a new one is Rob's call (CLAUDE.md, invariants).
test("invariant 13: no join by dataset title outside js/joins.js", () => {
  const ALLOWED = [
    ["js/ntrrun.js", "lastOut.set(i.dataset, out)", "i.dataset is get_data's dataset id (B1), not a title"],
    ["js/bringin.js", "used.add(`${s.dataset}|${s.publisher", "the offer matches other catalogue records (another title for the same data), not the run's own records"],
    ["js/bringin.js", "used.add(`${c.dataset}|${c.publisher", "as above"],
    ["js/mapsheet.js", "l.layer || `${l.dataset}|${l.publisher}`", "planSheet's fallback for evidence given without a layer key (sheetInputs always sets one)"],
    ["js/ntrrun.js", ": norm(dataset)}|${norm(c.name)}", "capture's old key for a row with no layer id (the analyst's finds, boundaries); atlas rows key by layer"],
  ];
  const KEY = /\.(get|has|set)\(\s*[A-Za-z_$][\w$.?]*\.dataset\s*[,)]|\[\s*[A-Za-z_$][\w$.?]*\.dataset\s*\]|\$\{\s*[A-Za-z_$][\w$.?]*\.dataset\s*\}\||\$\{[^}]*norm\([\w$.?]*dataset\)\}\|/;
  const EQ = /[\w$.?]*\.(dataset|title)\s*[!=]==\s*[A-Za-z_$][\w$.?]*\.(dataset|title)\b/;
  const files = [...readdirSync(new URL("../js", import.meta.url), { recursive: true })].filter((f) => /\.m?js$/.test(f) && !f.startsWith("vendor") && f !== "joins.js").map((f) => `js/${f}`)
    .concat(readdirSync(new URL("../mcp", import.meta.url)).filter((f) => /\.m?js$/.test(f)).map((f) => `mcp/${f}`));
  const hits = [];
  for (const f of files) readFileSync(new URL(`../${f}`, import.meta.url), "utf8").split("\n").forEach((line, i) => {
    if (/^\s*\/\//.test(line) || !(KEY.test(line) || (EQ.test(line) && /dataset/.test(line.match(EQ)[0])))) return;
    if (ALLOWED.some(([af, snip]) => af === f && line.includes(snip))) return;
    hits.push(`${f}:${i + 1}: ${line.trim().slice(0, 140)}`);
  });
  assert.deepEqual(hits, [], `joined by dataset title (ask js/joins.js):\n${hits.join("\n")}`);
  // The pattern still sees the joins step 4 removed.
  for (const old of ["rule.get(p.dataset)", "names[src.dataset]", "dsCheck.get(e.dataset)", "rankByDataset.get(p.dataset)", "known.has(p.dataset)"]) assert.ok(KEY.test(old), old);
  assert.ok(EQ.test("f.properties.dataset === b.dataset"));
  assert.ok(!EQ.test("n.name !== x.dataset.title"), "a name against a title isn't a join");
});

test("entityGroups: every row in exactly one group, rows sharing any entity together (the entity, step 6)", () => {
  const rec = record();
  const p = (fid) => rec.features.find((f) => f.properties.fid === fid).properties;
  // Check 1 groups E1 and E2; check 2 groups E2 and E3 (different filters on one layer): one group of three, not two.
  p("E1").entities = ["e:a"]; p("E2").entities = ["e:a", "e:b"]; p("E3").entities = ["e:b"];
  const g = entityGroups(rec);
  const rows = rec.features.filter((f) => f.properties.role === "evidence").map((f) => f.properties.fid);
  assert.deepEqual([...g.keys()].sort(), rows.sort(), "every row once");
  assert.equal(g.get("E1"), g.get("E3"));
  assert.deepEqual(g.get("E1").fids, ["E1", "E2", "E3"]);
  assert.equal(g.get("E1").head, "E1", "the row a check lists, nearest first");
  assert.equal(g.get("E4").fids.length, 1, "a row in no entity is its own");
});

test("a line's key reads its group: a row in two checks' entities is one line with both (the statement step)", () => {
  const a = { fid: "E1", entities: ["e:b", "e:c"] }, b = { fid: "E2", entities: ["e:a", "e:b"] }, c = { fid: "E3", entities: ["e:z"] };
  const k = lineKeys([a, b, c]);
  assert.equal(k.get(a), k.get(b));
  assert.notEqual(k.get(a), k.get(c));
  const r1 = { name: "Radon 1 km", dataset: "R", band: "0–100 m", queries: ["q:r"] }, r2 = { ...r1 };
  const k2 = lineKeys([r1, r2]);
  assert.equal(k2.get(r1), k2.get(r2), "rows in no entity still fold by question, name and band");
});
// The land itself (Rob, 9 Dec): rows only radon, farmland grade or peat read are off the sheet around the site (and so
// the report's page 1 and the MCP map), on their own topic's sheet and the site sheet; a run from before has none.
test("the land itself: off the sheet around the site, on its topic's sheet; an older run unchanged", () => {
  const old = JSON.parse(readFileSync(new URL("./fixtures/runs/hackney-warehouse.json", import.meta.url), "utf8"));
  assert.equal(siteOnlyFids(old).size, 0, "a run from before 9 Dec has no land-itself checks");
  const rec = { ...old, tobler_run: { ...old.tobler_run, checks: old.tobler_run.checks.map((c) => ["community.radon", "land.farmland-grade", "ground.peat"].includes(c.id) ? { ...c, map: "site" } : c) } };
  const only = siteOnlyFids(rec);
  assert.deepEqual([...only].sort(), ["E1", "E5"], "the farmland grade and radon rows");
  const fids = (s) => new Set(s.evidence.map((f) => f.properties.fid));
  const around = fids(sheetInputs(rec, { kind: "around" })), was = fids(sheetInputs(old, { kind: "around" }));
  assert.ok(!around.has("E1") && !around.has("E5") && was.has("E5"), "not around the site");
  assert.equal(around.size, was.size - [...only].filter((x) => was.has(x)).length, "nothing else left off");
  assert.ok(fids(sheetInputs(rec, { kind: "topic", topic: "community-health" })).has("E5"), "radon on its own topic's sheet");
  assert.ok(fids(sheetInputs(rec, { kind: "site" })).has("E5"), "and on the site sheet");
  // The setting travels in a share link.
  assert.equal(slimRun(rec).tobler_run.checks.find((c) => c.id === "community.radon").map, "site");
});
// The land itself on its theme's map even without a flag (Rob, 9 Dec 20:13): Hackney has no land-use flag, so before
// this the farmland grade (E1, covering the site) was on no report map or series sheet.
test("the land itself: its theme gets a report page and a series sheet without a flag", () => {
  const old = JSON.parse(readFileSync(new URL("./fixtures/runs/hackney-warehouse.json", import.meta.url), "utf8"));
  const rec = { ...old, tobler_run: { ...old.tobler_run, checks: old.tobler_run.checks.map((c) => ["community.radon", "land.farmland-grade", "ground.peat"].includes(c.id) ? { ...c, map: "site" } : c) } };
  const flagged = [...new Set(old.tobler_run.flags.map((f) => topicOf(f.theme || f.topic)))];
  assert.ok(!flagged.includes("land-use"), "the fixture has no land-use flag");
  assert.deepEqual(landItselfTopics(old, topicOf), [], "a run from before: no extra theme");
  assert.deepEqual(landItselfTopics(rec, topicOf), ["community-health", "land-use"], "radon and farmland grade, in the checks' order");
  // The report: flagged themes first, in the card's order, then land use, marked; its checks on its page, not in the rest.
  const tp = topicPages(rec.tobler_run, "metric", rec), was = topicPages(old.tobler_run, "metric", old);
  assert.deepEqual(tp.pages.map((p) => p.topic), [...flagged, "land-use"]);
  assert.deepEqual(was.pages.map((p) => p.topic), flagged, "an older run unchanged");
  const lu = tp.pages.at(-1);
  assert.ok(lu.land_only && !lu.findings.length && lu.checks.some((c) => c.id === "land.farmland-grade"));
  assert.ok(!tp.rest.some((g) => g.topic === "land-use") && was.rest.some((g) => g.topic === "land-use"), "out of Other themes");
  assert.deepEqual(topicPages(rec.tobler_run).pages.map((p) => p.topic), flagged, "without the record, flagged themes only");
  // The series: the same extra sheet, framed on the site (the land itself is at 0 km), with the farmland grade drawn.
  const ss = seriesSheets(rec);
  assert.deepEqual(ss.filter((x) => x.kind === "topic").map((x) => x.topic), [...flagged, "land-use"]);
  assert.deepEqual(seriesSheets(old).filter((x) => x.kind === "topic").map((x) => x.topic), flagged);
  const sh = sheetInputs(rec, { kind: "topic", topic: "land-use" });
  assert.ok(sh.evidence.some((f) => f.properties.fid === "E1"), "the farmland grade is on it");
  assert.equal(sh.extent_km, 0.5, "framed on the site, not the furthest land-use feature");
  // A land-itself row off the site doesn't make a page: radon moved out to 3 km and community health unflagged.
  const off = { ...rec, tobler_run: { ...rec.tobler_run, flags: [] }, features: rec.features.map((f) => (["E1", "E5"].includes(f.properties.fid) ? { ...f, properties: { ...f.properties, relation: "outside", distance_km: 3 } } : f)) };
  assert.deepEqual(landItselfTopics(off, topicOf), [], "not on the site: no page");
});
console.log(`${passed} joins tests passed`);
