// The entity, step 4, at the far end (lesson 8): two layers with one title ("Listed Buildings", one under the OGL, one
// with no licence stated), each read by its own check, never share a check, a legend row, a source row or a licence
// rule in the report, the map sheet or the data pack. Commit 5 runs the same through the share link.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as R from "../js/reference.js";
import { presentationCrs, projectorFor } from "../js/presentation.js";
import { buildPack } from "../js/datapack.js";
import { sourcesOf } from "../js/report.js";
import * as S from "../js/mapsheet.js";
import { offline } from "./epsg-offline.mjs";
import { slimRun, encodeRun, decodeRun } from "../js/share.js";
import { runJoins } from "../js/joins.js";
import { readdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const SQL = await require("sql.js")();
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const grids = json("catalogue/grids.json");
const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
const epsg = offline();

const sq = (w, s, e, n) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const site = { type: "Feature", properties: { role: "site", name: "Culham" }, geometry: sq(-1.235, 51.652, -1.229, 51.655) };
const pc = await presentationCrs({ feature: site, ref, grids, epsg });
const P = await projectorFor(pc, { grids, epsg });
const T = "Listed Buildings";
const OGL = "Open Government Licence v3.0";
const ev = (fid, lon, q, publisher, licence, name, d) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, 51.66] },
  properties: { role: "evidence", fid, name, distance_km: d, band: "250–500 m", theme: "heritage", dataset: T, publisher, licence, checked_at: "2026-12-08T11:00:00Z", queries: [q] } });
export const sameTitleRecord = () => ({ type: "FeatureCollection", features: [site,
  ev("E1", -1.20, "q:eng|", "Historic England", OGL, "Old Mill", 0.4),
  ev("E2", -1.21, "q:wal|", "Another body", "", "Tower", 0.45),
  ev("E3", -1.19, "q:eng|", "Historic England", OGL, "Barn", 1.6)],
  tobler_run: { id: "run-twins", schema: "tobler-run/2", started_at: "2026-12-08T11:59:00Z", finished_at: "2026-12-08T12:00:00Z", skill: { name: "ntr-screening", version: "1" },
    site: { name: "Culham", area_km2: 0.2 }, presentation_crs: pc, reach: { furthest_km: 2, ladder: [0.5, 1, 2] }, topic_labels: { heritage: "Heritage" },
    flags: [{ id: "F-01", theme: "heritage", risk: "A tower nearby", fids: ["E2"], relevance: { class: "in_range", ref: "E2" }, evidence: [{ fid: "E2", name: "Tower", distance_km: 0.45, dataset: T, traced: true }] },
      { id: "F-02", theme: "heritage", risk: "Listed buildings round the site", fids: [], relevance: { class: "in_range" }, evidence: [{ check: "heritage.england", name: "Listed buildings (England): 1 within 1 km", dataset: T, traced: true, distance_km: 0.4 }] }],
    checks: [
      { id: "heritage.england", topic: "heritage", label: "Listed buildings (England)", state: "found", answer: "count_by_band", count: 1, reach_km: 1, nearest: { name: "Old Mill", distance_km: 0.4 },
        sources: [{ atlas_id: "eng", dataset: T, publisher: "Historic England", licence: OGL, query: "q:eng|", state: "answered", checked_at: "2026-12-08T11:00:00Z" }], features: [{ fid: "E1", name: "Old Mill", distance_km: 0.4 }] },
      { id: "heritage.wales", topic: "heritage", label: "Listed buildings (Wales)", state: "found", answer: "count_by_band", count: 1, reach_km: 1, nearest: { name: "Tower", distance_km: 0.45 },
        sources: [{ atlas_id: "wal", dataset: T, publisher: "Another body", licence: "", query: "q:wal|", state: "answered", checked_at: "2026-12-08T11:00:00Z" }], features: [{ fid: "E2", name: "Tower", distance_km: 0.45 }] }],
    checked: [
      { dataset: T, publisher: "Historic England", licence: OGL, result: "features", count: 2, query: "q:eng|", checked_at: "2026-12-08T11:00:00Z" },
      { dataset: T, publisher: "Another body", licence: "", result: "features", count: 1, query: "q:wal|", checked_at: "2026-12-08T11:00:00Z" }],
  } });

await test("the report's sources: one row per layer, so two layers with one title are two sources", () => {
  const s = sourcesOf(sameTitleRecord());
  assert.equal(s.length, 2);
  assert.deepEqual(s.map((x) => x.publisher).sort(), ["Another body", "Historic England"]);
  assert.deepEqual(s.map((x) => x.atlas_id).sort(), ["eng", "wal"]);
});

await test("the map sheet: each layer under its own check's name; a finding citing England's check takes England's shapes only", () => {
  const inputs = S.sheetInputs(sameTitleRecord(), { kind: "around", printed: "2026-12-08T13:00:00Z" });
  const by = Object.fromEntries(inputs.evidence.map((f) => [f.properties.fid, f.properties]));
  assert.equal(by.E1.legend_name, "Listed buildings (England)");
  assert.equal(by.E2.legend_name, "Listed buildings (Wales)");
  assert.equal(by.E3.flag, "F-02", "read by England's check beyond its reach: the whole-check finding takes it");
  assert.equal(by.E2.flag, "F-01", "Wales's tower: its own finding, never England's check's");
  assert.notEqual(by.E1.layer, by.E2.layer);
  const plan = S.planSheet(inputs, P);
  const legend = plan.legend.find((l) => l.kind === "topic");
  assert.match(legend.label, /Listed buildings \(England\)/);
  assert.match(legend.label, /Listed buildings \(Wales\)/);
  assert.equal(plan.sources.filter((x) => x.dataset === T).length, 2, "two layers, two source rows");
});

await test("the data pack: each layer keeps its own licence rule (Rob, 8 Dec), its own check and its own source row", () => {
  const pack = buildPack(sameTitleRecord(), { full: true, SQL, projector: P, grids, services: new Map(), now: "2026-12-08T13:00:00.000Z" });
  const db = new SQL.Database(pack.files[`${pack.name}/culham.gpkg`]);
  const one = (q) => db.exec(q)[0]?.values || [];
  // By title, both layers took the first one's rule (OGL): Wales's tower, with no licence stated, was copied.
  assert.deepEqual(one("SELECT tobler_id, check_id FROM found_heritage_points ORDER BY tobler_id"), [["E1", "heritage.england"], ["E3", "heritage.england"]]);
  assert.deepEqual(pack.summary.copied, 2); assert.deepEqual(pack.summary.notCopied, 1);
  const src = one("SELECT layer, publisher, features_copied, used_by_checks FROM sources ORDER BY publisher");
  assert.deepEqual(src, [[T, "Another body", "no", "heritage.wales"], [T, "Historic England", "yes", "heritage.england"]]);
  assert.match(one("SELECT findings FROM found_heritage_points WHERE tobler_id = 'E3'")[0][0], /F-02/);
  db.close();
  const readme = Object.entries(pack.files).find(([k]) => /README/i.test(k))?.[1];
  if (readme) assert.match(String(typeof readme === "string" ? readme : new TextDecoder().decode(readme)), /Listed Buildings: 1 feature \(not stated\)/);
});

await test("Fable's review: a check citing the boundaries tool's joined source adds no \"A; B\" row to the report", () => {
  const rec = { features: [{ type: "Feature", geometry: null, properties: { role: "evidence", fid: "E1", name: "France", distance_km: 3, dataset: "Countries", queries: ["q:boundaries:countries"] } }],
    tobler_run: { checks: [{ id: "context.boundaries", state: "found", source: { tool: "boundaries", dataset: "Countries; Maritime" }, features: [{ fid: "E1" }],
      sources: [{ tool: "boundaries", dataset: "Countries", query: "q:boundaries:countries", state: "answered" }, { tool: "boundaries", dataset: "Maritime", query: "q:boundaries:maritime", state: "answered" }] }],
      flags: [{ id: "F-01", fids: [], evidence: [{ check: "context.boundaries", dataset: "Countries; Maritime", traced: true }] }],
      checked: [{ dataset: "Countries", result: "features", query: "q:boundaries:countries" }, { dataset: "Maritime", result: "features", query: "q:boundaries:maritime" }] } };
  assert.deepEqual(sourcesOf(rec).map((x) => x.dataset), ["Countries", "Maritime"]);
  // A record from before (the joined source alone, no query ids) is split by title, as it always was.
  const old = { ...rec, features: [], tobler_run: { ...rec.tobler_run, checks: [{ ...rec.tobler_run.checks[0], sources: undefined }], checked: rec.tobler_run.checked.map(({ query, ...c }) => c) } };
  assert.deepEqual(sourcesOf(old).map((x) => x.dataset), ["Countries", "Maritime"]);
});

await test("Fable's review: two of the analyst's layers with one title keep two source rows and two licence rules", () => {
  const row = (fid, q, licence, lon) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, 51.66] }, properties: { role: "evidence", fid, name: fid, distance_km: 0.5, theme: "heritage", dataset: T, publisher: "P", licence, queries: [q] } });
  const rec = { ...sameTitleRecord(), features: [site, row("E1", "q:an:B1", OGL, -1.2), row("E2", "q:an:B2", "All rights reserved", -1.21)],
    tobler_run: { ...sameTitleRecord().tobler_run, checks: [], flags: [], checked: [] } };
  const pack = buildPack(rec, { full: true, SQL, projector: P, grids, services: new Map(), now: "2026-12-08T13:00:00.000Z" });
  assert.deepEqual([pack.summary.copied, pack.summary.notCopied], [1, 1], "the rights-reserved layer isn't copied under the other's OGL");
  assert.equal(sourcesOf({ ...rec, tobler_run: { ...rec.tobler_run, flags: [{ id: "F-01", fids: ["E1", "E2"], evidence: [{ fid: "E1", dataset: T, traced: true }, { fid: "E2", dataset: T, traced: true }] }] } }).length, 2);
});

await test("Fable's review: no query or entity id in re-assess's message or the MCP reply", async () => {
  const { reassess } = await import("../js/run/reassess.js");
  const { screenText } = await import("../mcp/replies.mjs");
  const rec = JSON.parse(JSON.stringify({ ...sameTitleRecord(), tobler_run: { ...sameTitleRecord().tobler_run, checks: sameTitleRecord().tobler_run.checks.map((c) => ({ ...c, features: c.features.map((f) => ({ ...f, entity: `e:atlas:${c.id}|ID=1` })) })),
    site: { name: "Culham", summary: "s", footprint: "f", setting: "land", asset_label: "x", stage: "early" }, reach: { ladder: [0.5, 1, 2] }, data_gaps: [], assessments: [] } }));
  let sent = "";
  const call = async (req) => { sent = JSON.stringify(req); return { content: [{ type: "text", text: "ok\n```json\n{\"flags\":[],\"data_gaps\":[]}\n```" }], usage: {} }; };
  await reassess({ record: rec, km: 2, skill: { name: "ntr-screening", version: "1" }, callClaude: call });
  assert.ok(sent.length > 100);
  assert.ok(!/\bq:(eng|wal|an|in|sea|osm|boundaries)|\be:atlas/.test(sent), "re-assess's message holds no ids");
  const text = screenText({ site: "Culham", scope: "s", distances: "d", flags: [{ risk: "r", nearest_of_each: "Old Mill, 400 m (Listed Buildings); Tower, 450 m (Listed Buildings)", evidence: [] }], checked: rec.tobler_run.checked });
  assert.ok(!/\bq:|\be:atlas/.test(text));
  assert.match(text, /Nearest of each: Old Mill, 400 m/);
});

// The share link (tobler-run/3): what travels keeps its query ids, and only the map ids whose shapes travel too.
const viaLink = async (rec) => decodeRun(await encodeRun(slimRun(rec, { now: () => "2026-12-08T13:00:00Z" })));

await test("the entity, step 5: two namesakes in one check stay two rows in a link; a /2 link is left as it was", async () => {
  const { sameFeatureInParts } = await import("../js/joins.js");
  const base = sameTitleRecord();
  const rec = { ...base, tobler_run: { ...base.tobler_run, schema: "tobler-run/3", checks: [{ ...base.tobler_run.checks[0],
    features: [{ name: "Mill Farm", distance_km: 1, entity: "e:atlas:eng|ID=1" }, { name: "Mill Farm", distance_km: 3, entity: "e:atlas:eng|ID=2" }] }] } };
  const [a, b] = (await viaLink(rec)).tobler_run.checks[0].features;
  assert.equal(sameFeatureInParts(a, b), false, "two entities live, two rows in the link (they were \"2 parts\" by name)");
  const old = { ...rec, tobler_run: { ...rec.tobler_run, schema: "tobler-run/2" } };
  const { oneRowEach } = await import("../js/share.js");
  assert.ok(oneRowEach(structuredClone(old)).tobler_run.checks[0].features.every((f) => f.entity === "e:atlas:eng|ID=1" || f.entity === "e:atlas:eng|ID=2"));
});

await test("through the share link, two same-title layers still never share a check, a source row or a licence rule", async () => {
  const rec = { ...sameTitleRecord(), tobler_run: { ...sameTitleRecord().tobler_run, schema: "tobler-run/3" } };
  const link = await viaLink(rec);
  const r = link.tobler_run;
  assert.equal(r.schema, "tobler-run/3");
  assert.deepEqual(r.checked.map((c) => c.query), ["q:eng|", "q:wal|"], "checked rows keep their query");
  assert.deepEqual(r.checks.map((c) => c.sources[0].query), ["q:eng|", "q:wal|"]);
  assert.deepEqual(link.features.filter((f) => f.properties.role === "evidence").map((f) => [f.properties.fid, f.properties.queries]), [["E2", ["q:wal|"]]], "only the flagged row's shape travels, with its queries");
  // A check's features keep a map id only where the shape travels: England's Old Mill (E1) isn't in the link.
  assert.deepEqual(r.checks.map((c) => c.features.map((f) => f.fid ?? null)), [[null], ["E2"]]);
  // A link carries no entity ids; reading it gives each check row a local one, so rows are never folded by name.
  assert.ok(!/"e:(atlas|osm)/.test(JSON.stringify(link.tobler_run.checks)), "no run entity ids on a link's checks");
  assert.ok(r.checks.every((c) => c.features.every((f) => /^link:/.test(f.entity))));
  assert.equal(r.evidence_total, 3); assert.equal(r.evidence_lines, 3);
  assert.equal(runJoins(link).legacy, false);
  assert.equal(sourcesOf(link).length, 2);
  const by = Object.fromEntries(S.sheetInputs(link, { kind: "around" }).evidence.map((f) => [f.properties.fid, f.properties]));
  assert.equal(by.E2.legend_name, "Listed buildings (Wales)"); assert.equal(by.E2.flag, "F-01");
  const pack = buildPack(link, { full: false, SQL, projector: P, grids, services: new Map(), now: "2026-12-08T13:00:00.000Z" });
  assert.deepEqual(pack.summary.copied, 0, "Wales's tower: no licence stated, a link only, whatever England's layer says");
  const db = new SQL.Database(pack.files[`${pack.name}/culham.gpkg`]);
  assert.deepEqual(db.exec("SELECT publisher, features_copied FROM sources ORDER BY publisher")[0].values, [["Another body", "no"], ["Historic England", "yes"]]);
  db.close();
});

await test("a link from before step 4 (tobler-run/2, real runs) opens the report, the sheets and the pack, joined by title as before", async () => {
  const dir = new URL("./fixtures/runs/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json");
  assert.ok(files.length >= 3);
  for (const f of files) {
    let rec = JSON.parse(readFileSync(new URL(f, dir), "utf8")); rec = rec.record || rec;
    assert.equal(rec.tobler_run.schema, "tobler-run/2", f);
    const link = await viaLink(rec);
    assert.equal(runJoins(link).legacy, true, `${f}: no query ids, so the title joins`);
    assert.ok(sourcesOf(link).length > 0, f);
    for (const kind of S.SHEET_KINDS.filter((k) => k !== "topic")) S.planSheet(S.sheetInputs(link, { kind }), P);
    const pack = buildPack(link, { full: false, SQL, projector: null, why_no_projector: "test", services: new Map(), now: "2026-12-08T13:00:00.000Z" });
    assert.ok(Object.keys(pack.files).some((k) => k.endsWith(".gpkg")), f);
  }
});

console.log(`${passed} joins-at-the-far-end tests passed`);
