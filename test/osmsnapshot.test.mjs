// Tobler's own copy of OpenStreetMap (js/osmsnapshot.js, catalogue/osm-snapshot.json): the copy keeps the same tags
// the Overpass query asks for; a lookup reads only the parts of the files near the site; outside the copy, or when it
// can't be read, the checks go to Overpass; and the answer says which source gave it and how old it is.
// Fixtures in test/fixtures/osm-copy were made by scripts/osm-extract/build.py and publish.py from a small test file.
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, statSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import { OSM_KINDS, osmAnswers } from "../js/osmchecks.js";
import { osmSnapshot, covers, hasFiles, freeTimeLimit, forgetManifests, fetchWhy, retryable } from "../js/osmsnapshot.js";
import { findFeaturesNear, overpassQuery, overpassLatched, resetOverpass, OVERPASS_SPEEDS, ServiceDown } from "../js/gazetteer.js";
import { osmQuery } from "../js/osmchecks.js";
import * as M from "../js/measure.js";

console.debug = () => {}; // the FlatGeobuf reader logs every range request
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const spec = JSON.parse(readFileSync(new URL("../catalogue/osm-snapshot.json", import.meta.url)));

// A static server that answers range requests, as R2 does; it counts requests and bytes.
const root = new URL("./fixtures/osm-copy/", import.meta.url);
const served = { requests: 0, bytes: 0, refuse: false, drop: 0, slowMs: 0 };
const server = http.createServer(async (req, res) => {
  served.requests++;
  // slowMs: every file read answers this late, as a far or busy server does.
  if (served.slowMs && /\.fgb/.test(req.url)) await new Promise((r) => setTimeout(r, served.slowMs));
  if (served.refuse) { res.writeHead(503); return res.end(); }
  // drop: close the connection on the next n file reads with no answer, as a dropped connection does (9 Dec gate).
  if (served.drop > 0 && /\.fgb/.test(req.url)) { served.drop--; return req.socket.destroy(); }
  const path = new URL(req.url.replace(/^\//, ""), root);
  let size;
  try { size = statSync(path).size; } catch { res.writeHead(404); return res.end(); }
  const buf = readFileSync(path);
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
  if (m) {
    const a = +m[1], b = Math.min(size - 1, m[2] ? +m[2] : size - 1);
    served.bytes += b - a + 1;
    res.writeHead(206, { "Content-Range": `bytes ${a}-${b}/${size}`, "Content-Length": b - a + 1, "Accept-Ranges": "bytes" });
    return res.end(buf.subarray(a, b + 1));
  }
  served.bytes += size;
  res.writeHead(200, { "Content-Length": size, "Content-Type": path.pathname.endsWith(".json") ? "application/json" : "application/octet-stream" });
  res.end(buf);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}/`;

// A site 30-odd metres east of the test railway (lon -3.10), with the building and the school close by.
const site = turf.bboxPolygon([-3.0995, 53.302, -3.096, 53.305]);
const overpassNever = async () => { throw new Error("Overpass should not have been asked"); };

// The selectors in js/osmchecks.js, read back into tag sets, to compare with the copy's spec.
function parseSel(sel) {
  const type = sel.match(/^(\w+)/)[1];
  const alt = {};
  for (const [, k, op, v] of sel.matchAll(/\["([^"]+)"(?:(=|~)"([^"]+)")?\]/g)) {
    alt[k] = !op ? true : op === "=" ? v : v.replace(/^\^\(|\)\$$/g, "").split("|");
  }
  return { type, alt };
}
const norm = (alt) => JSON.stringify(Object.keys(alt).sort().map((k) => [k, Array.isArray(alt[k]) ? [...alt[k]].sort() : alt[k]]));

await test("the copy keeps every kind the checks ask Overpass for, with the same tags", () => {
  assert.deepEqual(Object.keys(spec.kinds).sort(), Object.keys(OSM_KINDS).sort());
  for (const [name, k] of Object.entries(OSM_KINDS)) {
    const s = spec.kinds[name];
    const parsed = k.sel.map(parseSel);
    assert.deepEqual(parsed.map((p) => norm(p.alt)).sort(), s.match.map(norm).sort(), `${name}: tags differ`);
    for (const p of parsed) {
      const need = p.type === "node" ? "n" : p.type === "way" ? (k.line ? "w" : "wa") : "nwa";
      for (const t of need) if (!(t === "a" && p.type === "way")) assert.ok(s.types.includes(t), `${name}: the copy leaves out ${t}`);
      if (p.type === "way" && !k.line) assert.ok(/[wa]/.test(s.types), `${name}: ways`);
    }
    assert.equal(!!s.line, !!k.line, `${name}: line or area`);
    assert.ok(spec.groups.includes(s.group), `${name}: group ${s.group}`);
    // Each tag set, written out, is matched by the check's own rule too, and every tag it reads is kept.
    for (const alt of s.match) {
      const tags = Object.fromEntries(Object.entries(alt).map(([key, v]) => [key, v === true ? "yes" : Array.isArray(v) ? v[0] : v]));
      assert.ok(k.match(tags), `${name}: ${JSON.stringify(tags)}`);
      for (const key of Object.keys(alt)) assert.ok(spec.keep_tags.includes(key), `${name}: ${key} not kept`);
    }
  }
});

await test("the outline test uses the real outline: a box over its edge isn't covered", () => {
  const outline = turf.bboxPolygon([0, 0, 1, 1]).geometry;
  assert.equal(covers(outline, [0.2, 0.2, 0.4, 0.4]), true);
  assert.equal(covers(outline, [0.9, 0.2, 1.1, 0.4]), false);
  const ell = turf.polygon([[[0, 0], [1, 0], [1, 0.5], [0.5, 0.5], [0.5, 1], [0, 1], [0, 0]]]).geometry;
  assert.equal(covers(ell, [0.6, 0.6, 0.8, 0.8]), false, "inside the outline's box but not the outline");
  assert.equal(covers(null, [0, 0, 1, 1]), false);
});

await test("the outline test: holes and islands count, and a busy outline is quick (fault 46, 4 Dec night)", () => {
  const holed = turf.polygon([[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6], [0.4, 0.4]]]).geometry;
  assert.equal(covers(holed, [0.3, 0.3, 0.7, 0.7]), false, "a hole inside the box");
  assert.equal(covers(holed, [0.45, 0.45, 0.55, 0.55]), false, "the box in the hole");
  assert.equal(covers(holed, [0.1, 0.1, 0.3, 0.3]), true, "beside the hole");
  const islands = { type: "MultiPolygon", coordinates: [turf.bboxPolygon([0, 0, 1, 1]).geometry.coordinates, turf.bboxPolygon([2, 0, 3, 1]).geometry.coordinates] };
  assert.equal(covers(islands, [2.2, 0.2, 2.4, 0.4]), true, "inside the second island");
  assert.equal(covers(islands, [0.8, 0.2, 2.2, 0.4]), false, "across the sea between them");
  // A 40,000-vertex outline and 100 boxes: about 2 s a box with turf.difference, so the old code fails this.
  const ring = Array.from({ length: 40000 }, (_, i) => { const a = (2 * Math.PI * i) / 40000, r = 5 + 0.05 * Math.sin(a * 997); return [r * Math.cos(a), r * Math.sin(a)]; });
  ring.push(ring[0]);
  const busy = { type: "Polygon", coordinates: [ring] };
  const t = performance.now();
  for (let i = 0; i < 100; i++) assert.equal(covers(busy, [-1 + i * 0.01, -1, i * 0.01, 0]), true);
  assert.equal(covers(busy, [4, -0.1, 6, 0.1]), false);
  const ms = performance.now() - t;
  assert.ok(ms < 3000, `101 boxes on a 40,000-vertex outline took ${ms.toFixed(0)} ms`);
});

await test("inside the copy: answers come from it, measured as before, with the railway once and the lake whole", async () => {
  forgetManifests(); served.requests = 0; served.bytes = 0;
  const wants = new Map([["railway", 0.5], ["building", 0.5], ["school", 1], ["water body", 3], ["aerodrome", 5], ["wind turbine", 1]]);
  const got = await osmAnswers({ wants, site, snapshot: osmSnapshot({ base, markets: ["uk"] }), query: overpassNever, now: () => "2026-11-25T08:00:00Z" });
  const rail = got.get("railway");
  assert.deepEqual(rail.features.map((f) => f.name), ["Borderlands Line"], "once, though both extracts hold it");
  assert.ok(!rail.features[0].parts, "no duplicate pieces");
  assert.ok(rail.features[0].distance_km > 0.02 && rail.features[0].distance_km < 0.05, `${rail.features[0].distance_km}`);
  assert.equal(rail.meta.via, "copy");
  assert.equal(rail.meta.data_as_of, "2026-11-24T20:21:02Z");
  assert.equal(rail.meta.release, "2026-11-25");
  assert.match(rail.meta.dataset, /^OpenStreetMap: railways \(completeness varies; Tobler's copy, data as of 2026-11-24\)$/);
  assert.match(rail.meta.licence, /ODbL/);
  assert.equal(got.get("building").features.length, 1, "the building 400 m east");
  assert.equal(got.get("building").features[0].geometry.type, "Polygon");
  const lake = got.get("water body").features[0];
  assert.equal(lake.name, "Big Lake");
  assert.equal(lake.geometry.type, "Polygon", "a multipolygon relation as its area, not a centre point");
  assert.deepEqual(got.get("school").features.map((f) => f.name), ["Barnston Primary"]);
  assert.equal(got.get("wind turbine").features.length, 1, "the wind generator, not the solar one");
  assert.equal(got.get("aerodrome").features.length, 0, "none found, from the copy");
  assert.ok(served.requests < 40, `${served.requests} requests`);
});

// The gate lost the copy at its first site about one run in seven (9 Dec): a bare "fetch failed", one dropped
// connection losing every kind. Now a group's read is tried once more, and the cause is said.
await test("a dropped connection: the group is read once more, with the same answer and nothing twice", async () => {
  const wants = new Map([["railway", 0.5], ["building", 0.5], ["school", 1], ["water body", 3], ["wind turbine", 1]]);
  const names = (got) => JSON.stringify([...got].map(([k, a]) => [k, (a.features || []).map((f) => f.name).sort()]));
  forgetManifests();
  const clean = await osmAnswers({ wants, site, snapshot: osmSnapshot({ base, markets: ["uk"] }), query: overpassNever });
  forgetManifests(); served.drop = 1;
  try {
    const raw = await osmSnapshot({ base, markets: ["uk"] })([...wants.keys()], () => turf.bbox(M.buffer(site, 3)));
    assert.equal(raw.retried, 1, "one group read again");
    assert.equal(new Set(raw.elements.map((e) => `${e.type}/${e.id}`)).size, raw.elements.length, "nothing twice");
    forgetManifests(); served.drop = 1;
    const again = await osmAnswers({ wants, site, snapshot: osmSnapshot({ base, markets: ["uk"] }), query: overpassNever });
    assert.equal(names(again), names(clean), "the same answer as with no drop");
    assert.ok([...again.values()].every((a) => a.meta?.via === "copy"));
  } finally { served.drop = 0; }
});
await test("a connection that keeps dropping: not checked, saying why (the cause Node keeps apart), after one more try", async () => {
  forgetManifests(); served.drop = 1000;
  try {
    await assert.rejects(osmSnapshot({ base, markets: ["uk"] })(["railway"], () => turf.bbox(site)),
      (e) => /couldn't be read \(fetch failed: .*(other side closed|socket|ECONNRESET).*after one more try\)/i.test(e.message) || assert.fail(e.message));
  } finally { served.drop = 0; }
  // A refusal or our own time limit isn't retried.
  assert.ok(!retryable(new Error("403")) && !retryable(new Error("timed out after 45 s")) && retryable(new TypeError("Failed to fetch")));
  assert.equal(fetchWhy(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET", message: "read ECONNRESET" } })), "fetch failed: ECONNRESET read ECONNRESET");
});

await test("outside the copy's outline: straight to Overpass", async () => {
  forgetManifests();
  let asked = 0;
  const far = turf.bboxPolygon([-1.0, 52.0, -0.99, 52.01]);
  const got = await osmAnswers({ wants: new Map([["railway", 1]]), site: far, snapshot: osmSnapshot({ base, markets: ["uk"] }),
    query: async () => { asked++; return { elements: [] }; } });
  assert.equal(asked, 1);
  assert.equal(got.get("railway").meta.via, "overpass");
  assert.match(got.get("railway").meta.dataset, /^OpenStreetMap: railways \(completeness varies\)$/);
});

await test("a box over the outline's edge goes to Overpass too (the copy doesn't hold all of it)", async () => {
  forgetManifests();
  let asked = 0;
  const edge = turf.bboxPolygon([-3.205, 53.30, -3.19, 53.31]);
  await osmAnswers({ wants: new Map([["railway", 0.1]]), site: edge, snapshot: osmSnapshot({ base, markets: ["uk"] }),
    query: async () => { asked++; return { elements: [] }; } });
  assert.equal(asked, 1);
});

// F107 (22 Dec): a region carried from an older release can lack a group added since. Its ground isn't in the copy
// for that group, so the kind is Overpass's, and "not checked" if that fails: never a complete "none".
const carried = async (url, o) => {
  const r = await fetch(url, o);
  if (!/uk\.json$/.test(String(url))) return r;
  const j = await r.json();
  const { water, ...rest } = j.regions[0].files;
  j.regions.push({ id: "carried", name: "Carried from an older release", bbox: j.regions[0].bbox, files: rest });
  return new Response(JSON.stringify(j), { status: 200 });
};
await test("a region without a group's file: that kind goes to Overpass, the others stay with the copy", async () => {
  forgetManifests();
  const asked = [];
  const got = await osmAnswers({ wants: new Map([["railway", 1], ["watercourse", 1]]), site, snapshot: osmSnapshot({ base, markets: ["uk"], fetchFn: carried }),
    query: async (q) => { asked.push(q); return { elements: [] }; } });
  assert.equal(asked.length, 1);
  assert.match(asked[0], /waterway/);
  assert.doesNotMatch(asked[0], /railway/);
  assert.equal(got.get("railway").meta.via, "copy");
  assert.equal(got.get("watercourse").meta.via, "overpass");
  forgetManifests();
});
await test("a region without a group's file, and Overpass down: not checked, never none", async () => {
  forgetManifests();
  const got = await osmAnswers({ wants: new Map([["watercourse", 1]]), site, snapshot: osmSnapshot({ base, markets: ["uk"], fetchFn: carried }),
    query: async () => { throw new Error("OpenStreetMap's Overpass service isn't answering right now"); } });
  assert.ok(got.get("watercourse").not_checked, "not checked");
  assert.equal(got.get("watercourse").features, undefined);
  forgetManifests();
});
await test("hasFiles: an empty file is an answer; a missing one isn't; a region the box doesn't touch doesn't count", () => {
  const m = { regions: [{ bbox: [0, 0, 1, 1], files: { water: { features: 0 } } }, { bbox: [5, 5, 6, 6], files: {} }] };
  assert.equal(hasFiles(m, "water", [0.2, 0.2, 0.3, 0.3]), true);
  assert.equal(hasFiles(m, "water", [0.2, 0.2, 5.5, 5.5]), false);
  assert.equal(hasFiles(m, "minor-roads", [0.2, 0.2, 0.3, 0.3]), false);
});

// 22 Dec (H19): a run measures shapes on the thread the read comes back on, and on a big site holds it for tens of
// seconds. The read's limit counts the time the thread was free, so an answer that arrived meanwhile is taken.
const holdThread = (ms) => { const end = Date.now() + ms; while (Date.now() < end) { /* busy, as a long overlay is */ } };
await test("the thread held past the read's limit: the answer that arrived meanwhile is still taken", async () => {
  forgetManifests(); served.slowMs = 40;
  try {
    const snap = osmSnapshot({ base, markets: ["uk"], timeoutMs: 400 });
    const reading = snap(["railway"], () => turf.bbox(turf.buffer(site, 1, { units: "kilometers" })));
    setTimeout(() => holdThread(900), 20); // held from just after the read starts until long past its 400 ms
    const j = await reading;
    assert.ok(j.elements.length > 0, "the railway came back");
  } finally { served.slowMs = 0; }
});
await test("a read that really is stuck still runs out of time", async () => {
  forgetManifests(); served.slowMs = 1500;
  try {
    const t0 = Date.now();
    await assert.rejects(osmSnapshot({ base, markets: ["uk"], timeoutMs: 300 })(["railway"], () => turf.bbox(turf.buffer(site, 1, { units: "kilometers" }))), /couldn't be read \(timed out after 0\.3 s\)/);
    assert.ok(Date.now() - t0 < 1200, `gave up in about its limit (${Date.now() - t0} ms)`);
  } finally { served.slowMs = 0; await new Promise((r) => setTimeout(r, 1600)); }
});
await test("freeTimeLimit: a late tick counts as one tick, so time the thread was held isn't spent", async () => {
  const w = freeTimeLimit(200);
  let out = false; w.out.catch(() => { out = true; });
  holdThread(600);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(out, false, "600 ms held, 60 ms free: not out of time");
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(out, true, "out once it has had its 200 ms free");
  w.stop();
});

await test("the copy can't be read: Overpass answers, and the record says the copy failed", async () => {
  forgetManifests(); served.refuse = true;
  try {
    let asked = 0;
    const got = await osmAnswers({ wants: new Map([["railway", 1]]), site, snapshot: osmSnapshot({ base, markets: ["uk"] }),
      query: async () => { asked++; return { elements: [] }; } });
    assert.equal(asked, 1);
    assert.equal(got.get("railway").meta.via, "overpass");
    assert.match(got.get("railway").meta.copy_failed, /couldn't be read \(503\)/);
  } finally { served.refuse = false; }
});

await test("both fail: not checked, saying why for each", async () => {
  forgetManifests(); served.refuse = true;
  try {
    const got = await osmAnswers({ wants: new Map([["railway", 1]]), site, snapshot: osmSnapshot({ base, markets: ["uk"] }),
      query: async () => { throw new Error("OpenStreetMap's Overpass service isn't answering right now"); } });
    assert.match(got.get("railway").not_checked, /copy of OpenStreetMap couldn't be read.*then OpenStreetMap's Overpass service isn't answering/);
  } finally { served.refuse = false; }
});

await test("several markets: one that can't be read doesn't stop another that covers the site (Zuid-Beijerland, 30 Nov)", async () => {
  forgetManifests();
  // "gone" answers 404, as a manifest refused by the bucket would; uk still answers for a site inside it.
  const got = await osmAnswers({ wants: new Map([["railway", 1]]), site, snapshot: osmSnapshot({ base, markets: ["gone", "uk"] }), query: overpassNever });
  assert.equal(got.get("railway").meta.via, "copy");
  // And the configured list names every market the atlas publishes that Tobler reads.
  const { CONFIG } = await import("../js/config.js");
  assert.deepEqual(CONFIG.osmSnapshotMarkets, ["uk", "nl", "au", "us"]); // au: Rob, 7 Dec; us: H2, 14 Dec
});

await test("switched off (no base URL): no request, straight to Overpass", async () => {
  served.requests = 0;
  const s = osmSnapshot({ base: "", markets: ["uk"] });
  assert.equal(await s(["railway"], () => [0, 0, 1, 1]), null);
  assert.equal(served.requests, 0);
});

await test("a kind the copy doesn't hold: the copy answers the rest and says which (Heswall, 26 Nov)", async () => {
  forgetManifests();
  const s = osmSnapshot({ base, markets: ["uk"] });
  assert.deepEqual((await s(["railway", "ferry terminal"], () => turf.bbox(site))).kinds, ["railway"]);
});

await test("Heswall (26 Nov): one kind's box past the outline sends only that kind to Overpass; the rest come from the copy", async () => {
  forgetManifests();
  const asked = [];
  // The aerodrome check looks out far enough to leave the copy's outline; the railway's 0.5 km stays inside.
  const got = await osmAnswers({ wants: new Map([["railway", 0.5], ["aerodrome", 400]]), site, snapshot: osmSnapshot({ base, markets: ["uk"] }),
    query: async (q) => { asked.push(q); throw new Error("OpenStreetMap's Overpass service isn't answering right now"); } });
  assert.equal(got.get("railway").meta.via, "copy");
  assert.deepEqual(got.get("railway").features.map((f) => f.name), ["Borderlands Line"]);
  assert.match(got.get("aerodrome").not_checked, /Overpass service isn't answering/);
  assert.equal(asked.length, 1);
  assert.doesNotMatch(asked[0], /railway/, "only the aerodromes were asked of Overpass");
  assert.deepEqual([...got.keys()], ["railway", "aerodrome"], "in the order asked");
});

// ---- The place search through the copy (js/gazetteer.js findFeaturesNear, 25 Nov) ----
const overpassFetchNever = async () => { throw new Error("Overpass should not have been asked"); };
await test("place search: a railway near a point comes from the copy, with its real line, not Overpass", async () => {
  forgetManifests(); resetOverpass();
  const r = await findFeaturesNear([-3.098, 53.303], "railway", 2, { fetchFn: overpassFetchNever, osmCopy: osmSnapshot({ base, markets: ["uk"] }) });
  assert.deepEqual(r.candidates.map((c) => c.name), ["Borderlands Line"]);
  const c = r.candidates[0];
  assert.equal(c.source.id, "osm-copy");
  assert.match(c.source.title, /Tobler's copy, data as of 2026-11-24/);
  assert.equal(c.geometry.type, "LineString", "the real line, so no outline fetch later");
  assert.ok(!c.approx);
  assert.ok(c.distance_km < 0.2, `${c.distance_km}`);
  assert.equal(r.sources[0].source, "OpenStreetMap (Tobler's copy)");
  assert.equal(r.sources[0].data_as_of, "2026-11-24");
});

await test("place search: a name that doesn't match finds nothing in the copy (none, not an Overpass call)", async () => {
  forgetManifests(); resetOverpass();
  const r = await findFeaturesNear([-3.098, 53.303], "railway", 2, { name: "Settle", fetchFn: overpassFetchNever, osmCopy: osmSnapshot({ base, markets: ["uk"] }) });
  assert.equal(r.total, 0);
  assert.equal(r.sources[0].source, "OpenStreetMap (Tobler's copy)");
});

await test("place search: a type the copy doesn't hold (solar farm) still goes to Overpass", async () => {
  forgetManifests(); resetOverpass();
  let asked = 0;
  const fetchFn = async () => { asked++; return new Response(JSON.stringify({ elements: [] }), { status: 200 }); };
  const r = await findFeaturesNear([-3.098, 53.303], "solar farm", 2, { fetchFn, osmCopy: osmSnapshot({ base, markets: ["uk"] }) });
  assert.equal(asked, 1);
  assert.equal(r.sources[0].source, "OpenStreetMap");
});

await test("place search: the copy can't be read, so Overpass answers and the source line says the copy failed", async () => {
  forgetManifests(); resetOverpass(); served.refuse = true;
  try {
    const fetchFn = async () => new Response(JSON.stringify({ elements: [] }), { status: 200 });
    const r = await findFeaturesNear([-3.098, 53.303], "railway", 2, { fetchFn, osmCopy: osmSnapshot({ base, markets: ["uk"] }) });
    assert.equal(r.sources[0].source, "OpenStreetMap");
    assert.match(r.sources[0].copy_failed, /couldn't be read \(503\)/);
  } finally { served.refuse = false; }
});

// ---- Overpass's two speeds (js/gazetteer.js OVERPASS_SPEEDS, 25 Nov) ----
await test("Overpass: a quick lookup is stopped by the down latch; a patient one makes a real attempt and retries once", async () => {
  resetOverpass();
  const saved = JSON.parse(JSON.stringify(OVERPASS_SPEEDS));
  Object.assign(OVERPASS_SPEEDS.quick, { budgetMs: 3000, staggerMs: 10 });
  Object.assign(OVERPASS_SPEEDS.patient, { budgetMs: 4000, staggerMs: 10, pauseMs: 20, minRetryMs: 100 });
  try {
    let calls = 0;
    const down = async () => { calls++; return new Response("busy", { status: 504 }); };
    await assert.rejects(overpassQuery("[out:json];node(1);out;", down), ServiceDown);
    assert.equal(calls, 3, "each server once");
    assert.ok(overpassLatched());
    calls = 0;
    await assert.rejects(overpassQuery("[out:json];node(2);out;", down), /failed a moment ago/);
    assert.equal(calls, 0, "quick: refused at once while latched");
    // Patient: the first round fails fast, the retry is answered.
    let n = 0;
    const flaky = async () => (++n <= 3 ? new Response("busy", { status: 429 }) : new Response(JSON.stringify({ elements: [{ type: "node", id: 1 }] }), { status: 200 }));
    const j = await overpassQuery("[out:json];node(3);out;", flaky, {}, { patient: true });
    assert.equal(j.elements.length, 1);
    assert.ok(n >= 4, `retried (${n} requests)`);
    assert.ok(!overpassLatched(), "an answer clears the latch");
  } finally { Object.assign(OVERPASS_SPEEDS.quick, saved.quick); Object.assign(OVERPASS_SPEEDS.patient, saved.patient); resetOverpass(); }
});

await test("Overpass: servers that fail fast don't wait out the stagger; a server that's working isn't joined early", async () => {
  resetOverpass();
  const saved = JSON.parse(JSON.stringify(OVERPASS_SPEEDS));
  Object.assign(OVERPASS_SPEEDS.quick, { budgetMs: 8000, staggerMs: 3000 });
  try {
    let calls = 0; const t0 = Date.now();
    await assert.rejects(overpassQuery("[out:json];node(4);out;", async () => { calls++; return new Response("busy", { status: 429 }); }), ServiceDown);
    assert.equal(calls, 3);
    assert.ok(Date.now() - t0 < 1000, `all three asked at once when each failed (${Date.now() - t0} ms)`);
    resetOverpass(); calls = 0;
    const slowOk = async () => { calls++; await new Promise((r) => setTimeout(r, 300)); return new Response(JSON.stringify({ elements: [] }), { status: 200 }); };
    await overpassQuery("[out:json];node(5);out;", slowOk);
    assert.equal(calls, 1, "a server still working gets its stagger to answer alone");
  } finally { Object.assign(OVERPASS_SPEEDS.quick, saved.quick); resetOverpass(); }
});

await test("Overpass: the server's own limit is 50 s for a study run's query, 25 s otherwise", () => {
  assert.match(osmQuery(["railway"], [0, 0, 1, 1]), /\[timeout:25\]/);
  assert.match(osmQuery(["railway"], [0, 0, 1, 1], { timeoutS: 50 }), /\[timeout:50\]/);
});

await test("osmAnswers says just before it asks Overpass, so a run can show it's waiting", async () => {
  forgetManifests();
  const said = [];
  await osmAnswers({ wants: new Map([["railway", 1]]), site: turf.bboxPolygon([-1.0, 52.0, -0.99, 52.01]), snapshot: osmSnapshot({ base, markets: ["uk"] }),
    timeoutS: 50, onOverpass: () => said.push("overpass"), query: async (q) => { said.push(q.match(/timeout:(\d+)/)[1]); return { elements: [] }; } });
  assert.deepEqual(said, ["overpass", "50"]);
});

await test("placing a figure: a box over the outline's edge takes what the copy holds, and says so; a place outside it doesn't (24 Dec, Riverside)", async () => {
  forgetManifests();
  const over = [-5, 52, 0, 55], inside = [-3.0995, 53.302];
  assert.equal(await osmSnapshot({ base, markets: ["uk"] })(["railway"], () => over), null, "a check still doesn't");
  const got = await osmSnapshot({ base, markets: ["uk"], around: inside })(["railway"], () => over);
  assert.deepEqual([got.kinds, got.past_outline], [["railway"], ["railway"]]);
  assert.ok(got.elements.length, "the railway the copy holds");
  const whole = await osmSnapshot({ base, markets: ["uk"], around: inside })(["railway"], () => [-3.0995, 53.302, -3.096, 53.305]);
  assert.deepEqual(whole.past_outline, []);
  assert.equal(await osmSnapshot({ base, markets: ["uk"], around: [40, 10] })(["railway"], () => over), null, "started outside the copy");
});

server.close();
console.log(`${passed} osmsnapshot tests passed`);
