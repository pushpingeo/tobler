// The proxy probe's pure parts (scripts/probe-direct.mjs, loose-ends H23).
import assert from "node:assert/strict";
import { arcgisLayerUrl, boxAround, firstPoint, verdict, summarise } from "../scripts/probe-direct.mjs";

assert.equal(arcgisLayerUrl("https://x/arcgis/rest/services/A/FeatureServer/3", "3"), "https://x/arcgis/rest/services/A/FeatureServer/3");
assert.equal(arcgisLayerUrl("https://x/arcgis/rest/services/A/MapServer/", "2"), "https://x/arcgis/rest/services/A/MapServer/2");
assert.equal(arcgisLayerUrl("https://x/arcgis/rest/services/A/MapServer", ""), "https://x/arcgis/rest/services/A/MapServer");
const b = boxAround([-3.6, 55.97], 1);
assert.ok(b[0] < -3.6 && b[2] > -3.6 && b[1] < 55.97 && b[3] > 55.97 && b[3] - b[1] > 0.017 && b[3] - b[1] < 0.019, String(b));
assert.deepEqual(firstPoint({ x: 1, y: 2 }), [1, 2]);
assert.deepEqual(firstPoint({ rings: [[[3, 4], [5, 6]]] }), [3, 4]);
assert.deepEqual(firstPoint({ type: "MultiPolygon", coordinates: [[[[7, 8]]]] }), [7, 8]);
assert.equal(firstPoint(null), null);
assert.equal(verdict({ ok: true, cors: true }, { ok: true }), "browser ok");
assert.equal(verdict({ ok: true, cors: false }, { ok: true }), "server only");
assert.equal(verdict({ ok: false }, { ok: true }), "atlas only");
assert.equal(verdict({ ok: false }, { ok: false }), "both fail");
assert.equal(verdict({ hosted: true }, { ok: true }), "atlas-hosted");
const md = summarise([{ id: "a", files: ["catalogue/config/uk.json"], verdict: "atlas only", direct: { ok: false, host: "h", error: "HTTP 403" }, atlas: { ok: true, returned: 3 } }]);
assert.match(md, /atlas only \| 1/);
assert.match(md, /HTTP 403/);
console.log("probe-direct: 15 passed");
