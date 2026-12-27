// An analysis with its shapes away (js/shapesaway.js; H36, 26 Dec): everything else stays readable, the shapes come back
// exactly, a change made meanwhile is noticed, and it can never be kept as an analysis while they're away.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { takeShapes, putShapesBack, restText, restId, shapesAway } from "../js/shapesaway.js";
import { createTracker } from "../js/accountplaces.js";
import { putPlace, putRun } from "../web/accounts/places.mjs";
import { realSizeRecord } from "./fixtures/realsize-record.mjs";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const made = () => realSizeRecord({ placeId: "p", mb: 5, corners: 100 });

await test("away and back, the text is the same to the last character, and it's the same record", () => {
  const r = made(), before = JSON.stringify(r), first = r.features[5];
  takeShapes(r);
  assert.ok(shapesAway(r) && JSON.stringify(r).length < before.length / 2);
  assert.ok(putShapesBack(r, JSON.parse(before)));
  assert.equal(JSON.stringify(r), before);
  assert.equal(r.features[5], first);
});
await test("the site's outline and an area budget's shapes stay; every count, distance and word does", () => {
  const r = made();
  r.features.push({ type: "Feature", properties: { role: "budget", part: "net" }, geometry: { type: "Point", coordinates: [0, 0] } });
  const props = JSON.stringify(r.features.map((f) => f.properties)), run = JSON.stringify(r.tobler_run);
  takeShapes(r);
  assert.ok(r.features.filter((f) => f.geometry).every((f) => ["site", "budget"].includes(f.properties.role)));
  assert.equal(r.features.filter((f) => f.geometry).length, 2);
  assert.equal(JSON.stringify(r.features.map((f) => f.properties)), props);
  assert.equal(JSON.stringify({ ...r.tobler_run, shapes_away: undefined }), run);
});
await test("what's remembered of it is the same whole or away, and any change shows in it", async () => {
  const r = made(), whole = restText(r), id = await restId(r);
  takeShapes(r);
  assert.equal(restText(r), whole);
  assert.equal(await restId(r), id);
  r.tobler_run.out_of_date = { change: "edited" };
  assert.notEqual(restText(r), whole);
  assert.notEqual(await restId(r), id);
});
await test("a change made while they're away is still there once they're back", () => {
  const r = made(), account = structuredClone(r);
  takeShapes(r);
  r.tobler_run.replaced_by = "R2";
  assert.ok(putShapesBack(r, account));
  assert.equal(JSON.stringify(r), JSON.stringify({ ...account, tobler_run: { ...account.tobler_run, replaced_by: "R2" } }));
});
await test("a copy that lists other features changes nothing", () => {
  const r = made(), account = structuredClone(r);
  takeShapes(r);
  const as = JSON.stringify(r);
  assert.equal(putShapesBack(r, { features: account.features.slice(1) }), false);
  const other = structuredClone(account); other.features[9].properties.fid = "E9999";
  assert.equal(putShapesBack(r, other), false);
  assert.equal(putShapesBack(r, null), false);
  assert.equal(JSON.stringify(r), as);
});
await test("without its shapes it's never kept: the page doesn't send it, and the account refuses it", async () => {
  const r = made();
  takeShapes(r);
  let sent = 0;
  assert.equal(await createTracker().saveRun({ putRun: async () => { sent++; return { status: 200, body: { hash: "h" } }; } }, "p", r), null);
  assert.equal(sent, 0);
  const sql = new DatabaseSync(":memory:"); sql.exec(readFileSync(new URL("../web/accounts/schema.sql", import.meta.url), "utf8"));
  const db = { all: async (q, ...p) => sql.prepare(q).all(...p), run: async (q, ...p) => ({ changes: Number(sql.prepare(q).run(...p).changes) }) };
  const kept = new Map(), bucket = { get: async (k) => (kept.has(k) ? { text: async () => kept.get(k), json: async () => JSON.parse(kept.get(k)) } : null), head: async (k) => (kept.has(k) ? {} : null), put: async (k, v) => { kept.set(k, v); }, delete: async () => {} };
  const id = "00000000-0000-4000-8000-000000000001";
  sql.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run("u_away", "a@example.com", new Date().toISOString());
  const put = await putPlace({ db, bucket }, "user:u_away", id, { version: 0, body: { id, name: "A", alias: "Area 1", kind: "Area", feature: r.features.find((f) => f.properties.role === "site"), status: "accepted", origin: { method: "drawn" }, edits: [], runs: [] } });
  assert.ok(!put.error, put.error);
  const out = await putRun({ db, bucket }, "user:u_away", id, JSON.stringify(r));
  assert.ok(!out.ok && out.status === 400 && /without its shapes/.test(out.error), JSON.stringify(out));
  assert.ok(![...kept.keys()].some((k) => /\/runs\//.test(k)));
});
await test("a data pack is refused rather than made with no findings in it", async () => {
  const { buildPack } = await import("../js/datapack.js");
  const r = made();
  takeShapes(r);
  assert.throws(() => buildPack(r, {}), /shapes aren't loaded/);
});
console.log(`${n} shapes-away tests passed`);
