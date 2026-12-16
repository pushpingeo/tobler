// Tobler's reader for a pinned snapshot of the atlas's hosted copy (invariant 15, phase 3;
// claude/hosted-copies-pin-design-2026-12-16.md), against a recorded snapshot: scot-green-belt as the atlas published it
// on 16 Dec (files/scot-green-belt/2026-12-09/, 6 tiles, 113 features). The atlas's fetch_features (its fileFeatures)
// is the reference: same tiles read, same features kept, same answer shape. And the pin's promise: a hash that doesn't
// match is a failed read, never another version.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createPublisherReader, TILES_MAX } from "../js/publisherread.js";
import { routeFor } from "../js/nativefeatures.js";
import { pinnedCopy, pinnedOsm, pinMode, pinsForConfig } from "../js/pins.js";

const t = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (e) { console.log(`not ok ${name}`); throw e; } };
const DIR = new URL("./fixtures/tiles/scot-green-belt/2026-12-09/", import.meta.url);
const INDEX_SHA = "19cbd8d72c293f40642552ed6a31a38ce6b658d04d43d2aabc57bb2e0ccf04ba";
const BASE = "https://data.example/files/scot-green-belt/2026-12-09/";
const bytes = (name) => readFileSync(new URL(name, DIR));
const index = JSON.parse(bytes("index.json"));
const svc = { protocol: "tiles", url: `${BASE}index.json`, sha256: INDEX_SHA, snapshot: "2026-12-09" };
const kept = { service: svc, licence: "Open Government Licence v3.0", title: "Green Belt, Scotland" };

// A fake network serving the recorded files; tamper: name → bytes to serve instead.
function net(tamper = {}) {
  const asked = [];
  const fetchFn = async (url) => {
    asked.push(url);
    const name = url.slice(BASE.length);
    if (!url.startsWith(BASE)) throw new Error(`no route for ${url}`);
    let b;
    try { b = tamper[name] || bytes(name); } catch { return new Response("not found", { status: 404 }); }
    return new Response(b, { status: 200, headers: { "content-type": "application/gzip" } });
  };
  return { fetchFn, asked };
}

// The atlas's fileFeatures, as written in its Worker (worker/src/index.js, 16 Dec), over the same files: the reference.
function atlasReference(v, limit, text = "") {
  const featBbox = (g) => { let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity; const walk = (c) => { if (typeof c[0] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); }; if (g?.coordinates) walk(g.coordinates); return [w, s, e, n]; };
  const t = text.toLowerCase();
  const keep = (f) => { const b = featBbox(f.geometry); if (b[0] > v[2] || b[2] < v[0] || b[1] > v[3] || b[3] < v[1]) return false; return !t || Object.values(f.properties || {}).some((x) => typeof x === "string" && x.toLowerCase().includes(t)); };
  const near = index.tiles.filter((x) => !(x.bbox[0] > v[2] || x.bbox[2] < v[0] || x.bbox[1] > v[3] || x.bbox[3] < v[1]));
  const cap = t ? 300 : 40;
  let partial = near.length > cap; const hits = [];
  const todo = near.slice(0, cap);
  for (let i = 0; i < todo.length; i += 12) {
    for (const tile of todo.slice(i, i + 12)) for (const f of JSON.parse(gunzipSync(bytes(`${tile.key}.json.gz`))).features) if (keep(f)) hits.push(f);
    if (hits.length >= limit * 4 && !t) { partial = partial || i + 12 < near.length; break; }
  }
  return { hits, partial, feats: hits.slice(0, limit) };
}
const ids = (fs) => fs.map((f) => JSON.stringify([f.properties, f.geometry?.coordinates?.flat(3).slice(0, 4)]));

const EDINBURGH = [-3.45, 55.85, -3.0, 56.0];
const SCOTLAND = [-6, 55, -1.5, 58];

await t("reads the tiles touching the box and keeps what the atlas keeps, feature for feature", async () => {
  const { fetchFn, asked } = net();
  const r = createPublisherReader({ fetchFn });
  const a = await r.read(kept, { id: "f7e8eea9a381b07e", bbox: EDINBURGH, limit: 100 });
  const ref = atlasReference(EDINBURGH, 100);
  assert.ok(ref.feats.length > 0, "the box holds green belt");
  assert.deepEqual(ids(a.features), ids(ref.feats));
  assert.equal(a.returned, ref.feats.length);
  assert.equal(a.matched, ref.hits.length);
  assert.equal(a.may_be_more, ref.partial || ref.hits.length > 100);
  assert.equal(a.read_by, "Tobler's pinned copy (2026-12-09)");
  assert.deepEqual(a.endpoint, { protocol: "tiles", url: svc.url });
  assert.equal(a.licence, "Open Government Licence v3.0");
  assert.equal(a.source.conversion.operation.includes("OSGB36 to WGS 84"), true, "the snapshot says how it was converted");
  // Only the index and the tiles touching the box.
  const touching = index.tiles.filter((x) => !(x.bbox[0] > EDINBURGH[2] || x.bbox[2] < EDINBURGH[0] || x.bbox[1] > EDINBURGH[3] || x.bbox[3] < EDINBURGH[1])).map((x) => `${BASE}${x.key}.json.gz`);
  assert.deepEqual(asked.slice(1).sort(), touching.sort());
});

await t("a small limit: stops at four times the limit, as the atlas does, and says there may be more", async () => {
  const { fetchFn } = net();
  const a = await createPublisherReader({ fetchFn }).read(kept, { id: "x", bbox: SCOTLAND, limit: 5 });
  const ref = atlasReference(SCOTLAND, 5);
  assert.deepEqual(ids(a.features), ids(ref.feats));
  assert.equal(a.returned, 5);
  assert.equal(a.may_be_more, true);
});

await t("a name search reads every tile in the area and filters on text properties", async () => {
  const { fetchFn } = net();
  const word = String(Object.values(JSON.parse(gunzipSync(bytes("-3_57.json.gz"))).features[0].properties).find((x) => typeof x === "string" && x.length > 3)).slice(0, 6);
  const a = await createPublisherReader({ fetchFn }).read(kept, { id: "x", bbox: SCOTLAND, limit: 100, text: word });
  const ref = atlasReference(SCOTLAND, 100, word);
  assert.ok(ref.feats.length > 0, word);
  assert.deepEqual(ids(a.features), ids(ref.feats));
});

await t("a box with no tiles: none, read whole (no tile fetched)", async () => {
  const { fetchFn, asked } = net();
  const a = await createPublisherReader({ fetchFn }).read(kept, { id: "x", bbox: [10, 50, 11, 51], limit: 100 });
  assert.equal(a.returned, 0); assert.equal(a.may_be_more, false); assert.equal(asked.length, 1);
});

await t("native mode: WGS 84 by declaration, with the snapshot's conversion record, as the atlas answers", async () => {
  const { fetchFn } = net();
  const a = await createPublisherReader({ fetchFn }).read(kept, { id: "x", bbox: EDINBURGH, limit: 100 }, { native: { accept: [27700, 4326], tol: 5 } });
  assert.equal(a.native, true); assert.equal(a.native_crs, "EPSG:4326"); assert.equal(a.crs_basis, "stored"); assert.equal(a.axis_order, "east-north");
  assert.deepEqual(a.conversion, index.atlas_source.conversion);
  assert.deepEqual(ids(a.features), ids(atlasReference(EDINBURGH, 100).feats), "no tolerance applied: a copy isn't simplified on read");
});

await t("an index that doesn't match the pin is a failed read, never another version", async () => {
  const other = Buffer.from(JSON.stringify({ ...index, count: 1 }));
  const { fetchFn } = net({ "index.json": other });
  await assert.rejects(createPublisherReader({ fetchFn }).read(kept, { id: "x", bbox: EDINBURGH, limit: 100 }), /Couldn't read Tobler's pinned copy: the snapshot's index doesn't match the pin/);
  await assert.rejects(createPublisherReader({ fetchFn: net().fetchFn }).read({ ...kept, service: { ...svc, sha256: null } }, { id: "x", bbox: EDINBURGH }), /the pin has no index hash/);
});

await t("a tile that doesn't match the index is a failed read, named", async () => {
  const { fetchFn } = net({ "-4_55.json.gz": bytes("-3_56.json.gz") });
  await assert.rejects(createPublisherReader({ fetchFn }).read(kept, { id: "x", bbox: EDINBURGH, limit: 100 }), /tile -4_55 doesn't match the snapshot's index/);
});

await t("a missing tile is a failed read", async () => {
  const fetchFn = async (url) => (url.endsWith("-4_56.json.gz") ? new Response("gone", { status: 404 }) : net().fetchFn(url));
  await assert.rejects(createPublisherReader({ fetchFn }).read(kept, { id: "x", bbox: EDINBURGH, limit: 100 }), /-4_56\.json\.gz: HTTP 404/);
});

await t("the index is read once per reader", async () => {
  const { fetchFn, asked } = net();
  const r = createPublisherReader({ fetchFn });
  await r.read(kept, { id: "x", bbox: EDINBURGH, limit: 100 });
  await r.read(kept, { id: "x", bbox: [-2.4, 57.0, -2.0, 57.3], limit: 100 });
  assert.equal(asked.filter((u) => u.endsWith("index.json")).length, 1);
});

assert.equal(TILES_MAX, 40, "the atlas's cap without a name search");

// ---- the pins and the route -------------------------------------------------------------------------------------
const PINS = {
  read: "atlas",
  osm: { uk: { release: "2026-12-09", manifest_sha256: "a".repeat(64) }, nl: { release: "2026-12-12", manifest_sha256: null } },
  hosted: {
    f7e8eea9a381b07e: { atlas_folder: "scot-green-belt", snapshot: "2026-12-09", index_sha256: INDEX_SHA, converted_now: "2026-12-09" },
    other: { atlas_folder: "x", snapshot: null, converted_now: "2026-12-01" },
  },
};
const atlasCopy = { service: { protocol: "geojson", url: "https://pushpingeo.github.io/ai-living-world-atlas/data/f/scot-green-belt/index.json", layer: "", atlas_copy: true }, licence: "OGL" };
const hostWith = (over = {}) => ({ pins: PINS, readers: { default: "publisher" }, keptLayers: async () => ({ f7e8eea9a381b07e: atlasCopy, other: atlasCopy }), ...over });

await t("pins switched off (read: atlas): a copy isn't read through the atlas (phase 4); OSM reads as before", async () => {
  const host = hostWith();
  assert.equal(pinMode(host), "atlas");
  assert.equal(pinnedCopy(host, "f7e8eea9a381b07e"), null);
  assert.equal(pinnedOsm(host), null);
  const r = await routeFor(host, "f7e8eea9a381b07e");
  assert.equal(r.by, "none"); assert.match(r.why, /hasn't pinned/);
});

await t("pins switched on: a copy reads its snapshot, with no fallback; OSM markets with a full pin only", async () => {
  for (const host of [hostWith({ pinMode: "pinned" }), hostWith({ pins: { ...PINS, read: "pinned" } }), hostWith({ pinMode: "pinned", readers: { default: "atlas" } })]) {
    const r = await routeFor(host, "f7e8eea9a381b07e");
    assert.equal(r.by, "publisher"); assert.equal(r.fallback, false); assert.equal(r.pinned, true);
    assert.equal(r.kept.service.protocol, "tiles");
    assert.match(r.kept.service.url, /files\/scot-green-belt\/2026-12-09\/index\.json$/);
    assert.equal(r.kept.service.sha256, INDEX_SHA);
    assert.equal(r.kept.licence, "OGL", "the rest of the kept record travels");
    // A copy with no snapshot pinned: "not checked" in publisher mode (phase 4); the atlas route only in the atlas mode.
    assert.equal((await routeFor(host, "other")).by, host.readers.default === "publisher" ? "none" : "atlas");
    assert.deepEqual(pinnedOsm(host), { uk: { release: "2026-12-09", manifest_sha256: "a".repeat(64) } });
  }
});

await t("the screen config names the mode and each pin's version and hash, not the notes", () => {
  const a = pinsForConfig(PINS), b = pinsForConfig({ ...PINS, about: "reworded", hosted: { ...PINS.hosted, other: { ...PINS.hosted.other, title: "x" } } });
  assert.deepEqual(a, b);
  assert.notDeepEqual(pinsForConfig({ ...PINS, read: "pinned" }), a);
  assert.deepEqual(a.hosted.f7e8eea9a381b07e, { snapshot: "2026-12-09", index_sha256: INDEX_SHA });
});

await t("the run's layers table names the snapshot a pinned copy was read from, and the copy it was found as", async () => {
  const { layersTable } = await import("../js/ntrrun.js");
  const on = await layersTable(hostWith({ pinMode: "pinned" }), ["f7e8eea9a381b07e"]);
  assert.deepEqual(on.f7e8eea9a381b07e.service, { protocol: "tiles", url: "https://data.asktobler.com/files/scot-green-belt/2026-12-09/index.json", sha256: INDEX_SHA, snapshot: "2026-12-09" });
  assert.equal(on.f7e8eea9a381b07e.found_as.atlas_copy, true);
  const off = await layersTable(hostWith(), ["f7e8eea9a381b07e"]);
  assert.equal(off.f7e8eea9a381b07e.service.protocol, "geojson"); assert.equal(off.f7e8eea9a381b07e.found_as, undefined);
});
