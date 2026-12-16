// Pinned OpenStreetMap releases (invariant 15, phase 3; claude/hosted-copies-pin-design-2026-12-16.md): with a pin, the
// copy reads that release's own manifest (osm/<market>/<release>.json, never overwritten), checked against the pinned
// SHA-256, and checks each file's ETag and size once before any range read. Same answers as the market manifest gives;
// anything that doesn't match the pin isn't read (the checks then go to Overpass, as when the copy can't be read).
// Fixtures: test/fixtures/osm-copy (release 2026-11-25), with a release manifest built here as the atlas builds one.
import assert from "node:assert/strict";
import http from "node:http";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import { osmAnswers } from "../js/osmchecks.js";
import { osmSnapshot, forgetManifests } from "../js/osmsnapshot.js";

console.debug = () => {};
const test = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (e) { console.log(`not ok ${name}`); throw e; } };
const root = new URL("./fixtures/osm-copy/", import.meta.url);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const md5 = (b) => createHash("md5").update(b).digest("hex");

// The release manifest, as osm-pin.yml writes it: the market manifest with each file's sha256, etag and size.
const live = JSON.parse(readFileSync(new URL("uk.json", root)));
const rel = JSON.parse(JSON.stringify(live));
for (const r of rel.regions) for (const f of Object.values(r.files)) {
  const b = readFileSync(new URL(f.path, root));
  Object.assign(f, { sha256: sha(b), etag: md5(b), size: b.length });
}
rel.pinned = { about: "test", hash: "sha256" };
const relBytes = Buffer.from(JSON.stringify(rel));
const PIN = { uk: { release: "2026-11-25", manifest_sha256: sha(relBytes) } };

const S = { heads: 0, ranges: 0, liveAsked: 0, etag: null, size: null, manifest: relBytes };
const server = http.createServer((req, res) => {
  const p = req.url.replace(/^\//, "").split("?")[0];
  if (p === "uk/2026-11-25.json") { res.writeHead(200, { "content-type": "application/json" }); return res.end(S.manifest); }
  if (p === "uk.json") S.liveAsked++;
  const path = new URL(p, root);
  let size;
  try { size = statSync(path).size; } catch { res.writeHead(404); return res.end(); }
  const buf = readFileSync(path);
  const etag = `"${S.etag || md5(buf)}"`;
  if (req.method === "HEAD") { S.heads++; res.writeHead(200, { "content-length": S.size ?? size, etag }); return res.end(); }
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
  if (m) {
    S.ranges++;
    const a = +m[1], b = Math.min(size - 1, m[2] ? +m[2] : size - 1);
    res.writeHead(206, { "Content-Range": `bytes ${a}-${b}/${size}`, "Content-Length": b - a + 1, etag });
    return res.end(buf.subarray(a, b + 1));
  }
  res.writeHead(200, { "Content-Length": size, etag });
  res.end(buf);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}/`;
const site = turf.bboxPolygon([-3.0995, 53.302, -3.096, 53.305]);
const overpassNever = async () => { throw new Error("Overpass should not have been asked"); };
const wants = () => new Map([["railway", 0.5], ["building", 0.5], ["school", 1], ["water body", 3], ["wind turbine", 1]]);
const summary = (got) => [...got].map(([k, a]) => [k, a.not_checked || a.features.map((f) => `${f.name}|${f.distance_km}`).sort()]);
const reset = () => { forgetManifests(); Object.assign(S, { heads: 0, ranges: 0, liveAsked: 0, etag: null, size: null, manifest: relBytes }); };

try {
  await test("a pinned release answers exactly as the market manifest does, and never reads the market manifest", async () => {
    reset();
    const before = await osmAnswers({ wants: wants(), site, snapshot: osmSnapshot({ base, markets: ["uk"] }), query: overpassNever, now: () => "2026-11-25T08:00:00Z" });
    reset();
    const pinned = await osmAnswers({ wants: wants(), site, snapshot: osmSnapshot({ base, markets: ["uk"], pins: PIN }), query: overpassNever, now: () => "2026-11-25T08:00:00Z" });
    assert.deepEqual(summary(pinned), summary(before));
    assert.equal(S.liveAsked, 0, "the market manifest isn't read");
    assert.ok(S.heads > 0, "each file used is checked once");
    assert.equal(pinned.get("railway").meta.release, "2026-11-25");
    assert.equal(pinned.get("railway").meta.via, "copy");
  });

  await test("each file is checked once a session, however many reads", async () => {
    reset();
    const snap = osmSnapshot({ base, markets: ["uk"], pins: PIN });
    await osmAnswers({ wants: wants(), site, snapshot: snap, query: overpassNever, now: () => "x" });
    const first = S.heads;
    await osmAnswers({ wants: wants(), site, snapshot: snap, query: overpassNever, now: () => "x" });
    assert.equal(S.heads, first);
  });

  await test("a manifest that doesn't match the pin: the copy isn't read; Overpass answers and the record says why", async () => {
    reset();
    S.manifest = Buffer.from(JSON.stringify({ ...rel, about: "changed" }));
    let asked = 0;
    const got = await osmAnswers({ wants: new Map([["railway", 0.5]]), site, snapshot: osmSnapshot({ base, markets: ["uk"], pins: PIN }),
      query: async () => { asked++; return { elements: [] }; }, now: () => "x" });
    assert.equal(asked, 1);
    assert.equal(got.get("railway").meta.via, "overpass");
    assert.match(got.get("railway").meta.copy_failed || "", /pinned release's manifest doesn't match its hash/);
    assert.equal(S.ranges, 0, "no file read");
  });

  await test("a file whose ETag or size isn't the pinned one isn't read", async () => {
    for (const [k, v, re] of [["etag", "0".repeat(32), /isn't the pinned file \(ETag/], ["size", 7, /isn't the pinned file \(7 bytes/]]) {
      reset(); S[k] = v;
      const got = await osmAnswers({ wants: new Map([["railway", 0.5]]), site, snapshot: osmSnapshot({ base, markets: ["uk"], pins: PIN }),
        query: async () => ({ elements: [] }), now: () => "x" });
      assert.equal(got.get("railway").meta.via, "overpass", k);
      assert.match(got.get("railway").meta.copy_failed || "", re, k);
      assert.equal(S.ranges, 0, `${k}: no range read`);
    }
  });

  await test("a market without a pin reads its current manifest, as before", async () => {
    reset();
    await osmAnswers({ wants: wants(), site, snapshot: osmSnapshot({ base, markets: ["uk"], pins: { nl: PIN.uk } }), query: overpassNever, now: () => "x" });
    assert.equal(S.liveAsked, 1); assert.equal(S.heads, 0);
  });
} finally { server.close(); }
