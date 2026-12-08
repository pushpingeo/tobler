// js/joins.js: the one owner of joins between evidence rows, checks, flags and sources (the entity, step 4).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runJoins, legacyTitleJoin, hasQueryIds, layerKey } from "../js/joins.js";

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
  assert.equal(J.sourceOfQuery("q:an:B3"), null);
  assert.equal(J.sourceOfQuery(undefined), null);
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
  ];
  const KEY = /\.(get|has|set)\(\s*[A-Za-z_$][\w$.?]*\.dataset\s*[,)]|\[\s*[A-Za-z_$][\w$.?]*\.dataset\s*\]|\$\{\s*[A-Za-z_$][\w$.?]*\.dataset\s*\}\|/;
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

console.log(`${passed} joins tests passed`);
