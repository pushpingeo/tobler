// Tobler's own reader for a publisher's service (invariant 15, phase 2): the requests it makes and the answers it
// gives, against recorded answers. The atlas's fetch_features is the reference: same request, same answer shape.
import assert from "node:assert/strict";
import { createPublisherReader, esriToGeoJSON, looksNorthEast, swapAxes, crsCode, epsgOf } from "../js/publisherread.js";

const t = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (e) { console.log(`not ok ${name}`); throw e; } };
const res = (body, { status = 200, headers = {} } = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null },
  text: async () => (typeof body === "string" ? body : JSON.stringify(body)), json: async () => (typeof body === "string" ? JSON.parse(body) : body) });
// A fake network: the first route whose test matches the URL answers; every URL asked is kept.
function net(routes) {
  const asked = [];
  const fetchFn = async (url) => { asked.push(url); for (const [re, f] of routes) if (re.test(url)) return typeof f === "function" ? f(url) : f; throw new Error(`no route for ${url}`); };
  return { fetchFn, asked };
}
const BOX = [-1.5, 52.94, -1.47, 52.96];
const CW = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]], HOLE = [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]];
const area = (r) => r.slice(0, -1).reduce((a, p, i) => a + p[0] * r[i + 1][1] - r[i + 1][0] * p[1], 0) / 2;

await t("Esri JSON: the atlas's cases (holes, a hole touching its outer, a stray hole, lines and points)", () => {
  const g = esriToGeoJSON({ rings: [CW, HOLE] });
  assert.equal(g.type, "Polygon"); assert.ok(area(g.coordinates[0]) > 0 && area(g.coordinates[1]) < 0);
  let touch = [[0, 5], [3, 6], [3, 4], [0, 5]]; if (area(touch) < 0) touch = touch.reverse();
  assert.equal(esriToGeoJSON({ rings: [CW, touch] }).coordinates.length, 2, "Purbeck Coast: still a hole");
  const stray = [[30, 30], [32, 30], [32, 32], [30, 32], [30, 30]];
  const m = esriToGeoJSON({ rings: [CW, stray] });
  assert.equal(m.type, "MultiPolygon"); assert.ok(m.coordinates.every((p) => area(p[0]) > 0));
  assert.deepEqual(esriToGeoJSON({ paths: [[[1, 2, 99], [3, 4, 99]]] }), { type: "LineString", coordinates: [[1, 2], [3, 4]] });
  assert.deepEqual(esriToGeoJSON({ x: 325802.9928, y: 92314.0641 }), { type: "Point", coordinates: [325802.9928, 92314.0641] });
  assert.equal(esriToGeoJSON(null), null);
});
await t("a shape of many rings: each hole in the smallest ring that holds it, the shape's order kept, and quickly (F126)", () => {
  // Clockwise, n corners a side; reversed it's a hole.
  const box = (x, y, d, n = 1) => { const r = []; for (let i = 0; i < n; i++) r.push([x, y + (d * i) / n]); for (let i = 0; i < n; i++) r.push([x + (d * i) / n, y + d]); for (let i = 0; i < n; i++) r.push([x + d, y + d - (d * i) / n]); for (let i = 0; i < n; i++) r.push([x + d - (d * i) / n, y]); return [...r, r[0]]; };
  // An island in a lake in an island, the big one first and last: the lake is the big one's, the pond the small one's.
  for (const order of [[0, 1], [1, 0]]) {
    const outers = [box(0, 0, 100), box(40, 40, 20)], lake = box(30, 30, 40).reverse(), pond = box(45, 45, 5).reverse();
    const g = esriToGeoJSON({ rings: [...order.map((i) => outers[i]), pond, lake] });
    assert.deepEqual(g.coordinates.map((p) => [p.length, Math.min(...p[0].map((c) => c[0]))]), order.map((i) => [2, [0, 40][i]]));
    assert.equal(Math.min(...g.coordinates[order.indexOf(1)][1].map((c) => c[0])), 45);
  }
  // A thousand islands with a lake each. Every hole against every corner of every ring was 24 thousand million steps.
  const rings = []; for (let i = 0; i < 1000; i++) { const x = (i % 40) * 10, y = Math.floor(i / 40) * 10; rings.push(box(x, y, 8, 100), box(x + 2, y + 2, 4, 15).reverse()); }
  const at = Date.now(), g = esriToGeoJSON({ rings }), ms = Date.now() - at;
  assert.ok(g.coordinates.length === 1000 && g.coordinates.every((p) => p.length === 2));
  assert.ok(ms < 3000, `took ${ms} ms`);
});

await t("CRS names and axis order, as the atlas reads them", () => {
  assert.equal(crsCode("urn:ogc:def:crs:EPSG::28992"), "EPSG:28992");
  assert.equal(crsCode("http://www.opengis.net/def/crs/EPSG/0/28992"), "EPSG:28992");
  assert.equal(crsCode("http://www.opengis.net/def/crs/OGC/1.3/CRS84"), "EPSG:4326");
  assert.equal(epsgOf(102100), "EPSG:3857"); assert.equal(epsgOf(102700), null);
  const f = (x, y) => ({ geometry: { type: "Point", coordinates: [x, y] } });
  assert.equal(looksNorthEast([f(-35.3, 149.1)], [149.04, -35.34, 149.16, -35.25]), true);
  assert.equal(looksNorthEast([f(60493.5, 427518.9)], [4.25, 51.7, 4.4, 51.79]), false);
  assert.deepEqual(swapAxes({ type: "Point", coordinates: [51.7, 4.3] }).coordinates, [4.3, 51.7]);
});

const arcKept = { service: { protocol: "arcgis-featureserver", url: "https://services.arcgis.com/x/FeatureServer/0", layer: "" }, stored_crs: 27700 };
const describe27700 = { sourceSpatialReference: { wkid: 27700, latestWkid: 27700 }, spatialReference: { wkid: 27700, latestWkid: 27700 },
  fields: [{ name: "SITE_NAME", type: "esriFieldTypeString" }, { name: "AREA", type: "esriFieldTypeDouble" }] };

await t("ArcGIS, natively: the stored CRS out, Esri JSON in, tolerance sent, the answer's CRS checked", async () => {
  const { fetchFn, asked } = net([
    [/\/0\?f=json$/, res(describe27700)],
    [/\/query\?/, res({ spatialReference: { wkid: 27700, latestWkid: 27700 }, features: [{ attributes: { SITE_NAME: "A", long: "x".repeat(400) }, geometry: { rings: [CW] } }] })],
  ]);
  const a = await createPublisherReader({ fetchFn }).read(arcKept, { id: "k", bbox: BOX, limit: 500 }, { native: { accept: [27700, 4326], tol: 25 } });
  const q = asked.find((u) => u.includes("/query?"));
  assert.match(q, /outSR=27700&f=json&maxAllowableOffset=25$/);
  assert.match(q, /inSR=4326/); assert.match(q, /resultRecordCount=500/);
  assert.ok(!/geometryPrecision|quantization/.test(q), "natively nothing rounds or thins beyond the tolerance asked");
  assert.equal(a.native, true); assert.equal(a.native_crs, "EPSG:27700"); assert.equal(a.crs_basis, "stored");
  assert.deepEqual(a.simplified, { tolerance: 25, units: "stored CRS", by: "publisher's server (ArcGIS maxAllowableOffset)" });
  assert.equal(a.read_by, "publisher"); assert.equal(a.returned, 1); assert.equal(a.may_be_more, false);
  assert.equal(a.features[0].geometry.type, "Polygon");
  assert.equal(a.features[0].properties.long.length, 301, "strings cut at 300 characters, as the atlas does");
});

await t("ArcGIS: a small page is read in pages up to the limit; a layer that can't page is asked again without the count", async () => {
  let page = 0;
  const one = (i) => ({ attributes: { OBJECTID: i }, geometry: { x: i, y: i } });
  const { fetchFn, asked } = net([
    [/\/0\?f=json$/, res(describe27700)],
    [/resultOffset=/, (u) => { page++; const off = +u.match(/resultOffset=(\d+)/)[1]; return res({ spatialReference: { wkid: 27700 }, exceededTransferLimit: off < 6, features: [one(off), one(off + 1), one(off + 2)] }); }],
    [/\/query\?/, res({ spatialReference: { wkid: 27700 }, exceededTransferLimit: true, features: [one(0), one(1), one(2)] })],
  ]);
  const a = await createPublisherReader({ fetchFn }).read(arcKept, { id: "k", bbox: BOX, limit: 100 }, { native: { accept: [27700] } });
  assert.equal(a.returned, 9); assert.equal(a.pages_read, 3); assert.equal(a.may_be_more, false);
  assert.ok(page >= 2);
  const n2 = net([
    [/\/0\?f=json$/, res(describe27700)],
    [/resultRecordCount=/, res({ error: { code: 400, message: "Pagination is not supported." } })],
    [/\/query\?/, res({ spatialReference: { wkid: 27700 }, features: [one(1)] })],
  ]);
  const b = await createPublisherReader({ fetchFn: n2.fetchFn }).read(arcKept, { id: "k", bbox: BOX, limit: 100 }, { native: { accept: [27700] } });
  assert.equal(b.returned, 1);
  assert.ok(n2.asked.some((u) => u.includes("/query?") && !u.includes("resultRecordCount")));
});

await t("ArcGIS: an answer in another CRS than asked isn't read natively; WGS 84 as the server converts it, and said so", async () => {
  const { fetchFn, asked } = net([
    [/\/0\?f=json$/, res(describe27700)],
    [/f=json/, res({ spatialReference: { wkid: 4326 }, features: [{ attributes: {}, geometry: { x: 1, y: 1 } }] })],
    [/f=geojson/, res({ type: "FeatureCollection", features: [{ type: "Feature", properties: { a: 1 }, geometry: { type: "Point", coordinates: [-1.49, 52.95] } }] })],
  ]);
  const a = await createPublisherReader({ fetchFn }).read(arcKept, { id: "k", bbox: BOX, limit: 50 }, { native: { accept: [27700] } });
  assert.equal(a.native, false); assert.match(a.native_reason, /asked for its stored CRS \(27700\) but it answered in 4326/);
  assert.match(asked.at(-1), /outSR=4326&f=geojson&maxAllowableOffset=0\.000030&geometryPrecision=6$/);
  assert.equal(a.features.length, 1);
});

await t("ArcGIS: a name searched on the layer's name-like text fields, or filtered after where the server refuses", async () => {
  const { fetchFn, asked } = net([[/\/0\?f=json$/, res(describe27700)], [/\/query\?/, res({ type: "FeatureCollection", features: [] })]]);
  await createPublisherReader({ fetchFn }).read(arcKept, { id: "k", bbox: BOX, limit: 50, text: "o'brien" }, { native: false });
  assert.match(decodeURIComponent(asked.at(-1)), /\(1=1\) AND \(UPPER\(SITE_NAME\) LIKE '%O''BRIEN%'\)/);
});

await t("ArcGIS: a stored CRS not on the list Tobler reads is read in WGS 84, with the reason", async () => {
  const { fetchFn } = net([[/\/0\?f=json$/, res({ sourceSpatialReference: { wkid: 102700 } })], [/f=geojson/, res({ features: [] })]]);
  const a = await createPublisherReader({ fetchFn }).read(arcKept, { id: "k", bbox: BOX, limit: 50 }, { native: { accept: [27700] } });
  assert.equal(a.native, false); assert.match(a.native_reason, /no EPSG code \(Esri 102700\)/);
});

const wfsKept = { service: { protocol: "wfs", url: "https://maps.derby.gov.uk/wfs/wfs.exe", layer: "ns:Sites", format: "application/json" }, stored_crs: 27700 };
await t("WFS, natively: no srsName, the box in CRS84, the CRS from the answer or else the kept record", async () => {
  const pt = { type: "Feature", properties: { n: "a" }, geometry: { type: "Point", coordinates: [435000, 336000] } };
  const n1 = net([[/GetFeature/, res({ type: "FeatureCollection", crs: { type: "name", properties: { name: "urn:ogc:def:crs:EPSG::27700" } }, features: [pt] })]]);
  const a = await createPublisherReader({ fetchFn: n1.fetchFn }).read(wfsKept, { id: "w", bbox: BOX, limit: 100 }, { native: { accept: [27700], tol: 5 } });
  assert.match(n1.asked[0], /version=1\.1\.0&bbox=-1\.500000,52\.940000,-1\.470000,52\.960000,urn:ogc:def:crs:OGC:1\.3:CRS84$/);
  assert.ok(!/srsName/.test(n1.asked[0])); assert.match(n1.asked[0], /maxFeatures=100/); assert.match(n1.asked[0], /outputFormat=application%2Fjson/);
  assert.equal(a.native_crs, "EPSG:27700"); assert.equal(a.crs_basis, "service-default"); assert.equal(a.simplified, false); assert.match(a.simplify_note, /can't simplify/);
  const n2 = net([[/GetFeature/, res({ type: "FeatureCollection", features: [pt] })]]);
  const b = await createPublisherReader({ fetchFn: n2.fetchFn }).read(wfsKept, { id: "w", bbox: BOX, limit: 100 }, { native: { accept: [27700] } });
  assert.equal(b.native_crs, "EPSG:27700"); assert.match(b.crs_basis, /kept record/);
});

await t("WFS: a server that answers only 1.0.0 (Derby, Clackmannanshire; catalogue/readers.json) is asked in 1.0.0, the box in lon/lat", async () => {
  const body = { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [434360, 339650] } }], crs: { type: "name", properties: { name: "EPSG:27700", units: "m" } } };
  const { fetchFn, asked } = net([[/GetFeature/, res(body)]]);
  const a = await createPublisherReader({ fetchFn }).read(wfsKept, { id: "w", bbox: BOX, limit: 100 }, { native: { accept: [27700] }, wfsVersion: "1.0.0" });
  assert.match(asked[0], /version=1\.0\.0&bbox=-1\.500000,52\.940000,-1\.470000,52\.960000$/);
  assert.ok(!/srsName|1\.1\.0/.test(asked[0]));
  assert.equal(a.native_crs, "EPSG:27700"); assert.equal(a.crs_basis, "service-default"); assert.equal(a.wfs_version, "1.0.0");
});

await t("WFS: in WGS 84 a projected answer is refused, as the atlas refuses it; GML only isn't read", async () => {
  const { fetchFn, asked } = net([[/GetFeature/, res({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [435000, 336000] } }] })]]);
  await assert.rejects(createPublisherReader({ fetchFn }).read(wfsKept, { id: "w", bbox: BOX, limit: 100 }), /ignored the requested CRS/);
  assert.equal(asked.length, 2, "1.1.0 with CRS84, then 1.0.0 with EPSG:4326");
  await assert.rejects(createPublisherReader({ fetchFn }).read({ ...wfsKept, service: { ...wfsKept.service, format: null } }, { id: "w", bbox: BOX }), /GML only/);
});

const ogcKept = { service: { protocol: "ogc-api-features", url: "https://api.pdok.nl/x/ogc/v1/collections/pb_multipolygon", layer: "", query: "grondslag_code=WBA" } };
await t("OGC API Features: the kept filter, the storageCrs asked for and checked, north-east answers swapped back", async () => {
  const { fetchFn, asked } = net([
    [/collections\/pb_multipolygon\?f=json$/, res({ storageCrs: "http://www.opengis.net/def/crs/EPSG/0/28992" })],
    [/\/items\?/, res({ type: "FeatureCollection", features: [{ type: "Feature", properties: { id: 1 }, geometry: { type: "Point", coordinates: [155000, 463000] } }] }, { headers: { "content-crs": "<http://www.opengis.net/def/crs/EPSG/0/28992>" } })],
  ]);
  const a = await createPublisherReader({ fetchFn }).read(ogcKept, { id: "o", bbox: [5.2, 52.08, 5.26, 52.1], limit: 100 }, { native: { accept: [28992] } });
  const q = asked.find((u) => u.includes("/items?"));
  assert.match(q, /&grondslag_code=WBA&crs=http%3A%2F%2Fwww\.opengis\.net%2Fdef%2Fcrs%2FEPSG%2F0%2F28992$/);
  assert.equal(a.native_crs, "EPSG:28992"); assert.equal(a.crs_basis, "stored");
  const n2 = net([
    [/\?f=json$/, res({ storageCrs: "http://www.opengis.net/def/crs/EPSG/0/28992" })],
    [/\/items\?/, res({ features: [] }, { headers: { "content-crs": "<http://www.opengis.net/def/crs/OGC/1.3/CRS84>" } })],
    [/./, res({ features: [] })],
  ]);
  const b = await createPublisherReader({ fetchFn: n2.fetchFn }).read(ogcKept, { id: "o", bbox: [5.2, 52.08, 5.26, 52.1] }, { native: { accept: [28992] } });
  assert.equal(b.native, false); assert.match(b.native_reason, /answered in/);
  const n3 = net([
    [/\?f=json$/, res({ storageCrs: "http://www.opengis.net/def/crs/EPSG/0/4258" })],
    [/\/items\?/, res({ features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [52.09, 5.23] } }] })],
  ]);
  const c = await createPublisherReader({ fetchFn: n3.fetchFn }).read(ogcKept, { id: "o", bbox: [5.2, 52.08, 5.26, 52.1] }, { native: { accept: [4258] } });
  assert.equal(c.axis_swapped, true); assert.deepEqual(c.features[0].geometry.coordinates, [5.23, 52.09]);
});

const swKept = { service: { protocol: "wms-feature-info", url: "https://environment.data.gov.uk/spatialdata/rofsw/wms", layer: "rofsw", feature_info: { deg_per_px: 0.0001, max_px: 1500, properties: "risk_band" } } };
await t("WMS GetFeatureInfo (surface water): one image of the area, its centre pixel, a buffer to the corners; a wide area is cut and said so", async () => {
  const { fetchFn, asked } = net([[/GetFeatureInfo/, res({ type: "FeatureCollection", features: [{ type: "Feature", properties: { risk_band: "High" }, geometry: { type: "Point", coordinates: [-1.49, 52.95] } }] })]]);
  const r = createPublisherReader({ fetchFn });
  const a = await r.read(swKept, { id: "s", bbox: [-1.5, 52.94, -1.48, 52.96], limit: 100 }, { native: { accept: [27700] } });
  assert.equal(a.native, false, "natively the box would have to be in the layer's CRS: WGS 84, as the atlas reads it");
  assert.match(asked[0], /crs=CRS:84&bbox=-1\.500000,52\.940000,-1\.480000,52\.960000&width=201&height=201&i=100&j=100&buffer=101&feature_count=101&info_format=application\/json$/);
  const wide = await r.read(swKept, { id: "s", bbox: [-1.7, 52.8, -1.3, 53.1], limit: 100 });
  assert.ok(wide.area_read && wide.may_be_more); assert.match(wide.note, /only its centre/);
  assert.match(asked.at(-1), /width=1501&height=1501/);
});

await t("a service the reader doesn't open, or no box, is refused with words, never a silent none", async () => {
  const r = createPublisherReader({ fetchFn: async () => { throw new Error("no network"); } });
  await assert.rejects(r.read({ service: { protocol: "geojson", url: "https://x" } }, { bbox: BOX }), /isn't one Tobler's reader opens/);
  await assert.rejects(r.read(arcKept, { lon: 1, lat: 2 }), /give a bbox/);
  await assert.rejects(r.read(arcKept, { id: "k", bbox: BOX }), /Couldn't read the publisher's service: arcgis-featureserver: no network/);
});


await t("ArcGIS: a page that doesn't come back leaves \"may be more\" set (never a whole answer with a page missing); a dropped connection is tried once more", async () => {
  const one = (i) => ({ attributes: { OBJECTID: i }, geometry: { x: i, y: i } });
  const { fetchFn } = net([
    [/\/0\?f=json$/, res(describe27700)],
    [/resultOffset=3&/, res("<html>502</html>", { status: 502 })],
    [/resultOffset=3$/, res("<html>502</html>", { status: 502 })],
    [/resultOffset=/, res({ spatialReference: { wkid: 27700 }, exceededTransferLimit: true, features: [one(9)] })],
    [/\/query\?/, res({ spatialReference: { wkid: 27700 }, exceededTransferLimit: true, features: [one(0), one(1), one(2)] })],
  ]);
  const a = await createPublisherReader({ fetchFn }).read(arcKept, { id: "k", bbox: BOX, limit: 100 }, { native: { accept: [27700] } });
  assert.equal(a.may_be_more, true); assert.match(a.pages_note, /didn't come back/);
  let n = 0;
  const flaky = async (url) => { if (n++ === 0) { const e = new TypeError("fetch failed"); throw e; } return res({ type: "FeatureCollection", features: [] }); };
  const b = await createPublisherReader({ fetchFn: flaky }).read(arcKept, { id: "k", bbox: BOX, limit: 10 });
  assert.equal(b.returned, 0); assert.equal(n, 2);
});

await t("an http address is asked over https from an https page, as given from Node; the record keeps the publisher's own (F114)", async () => {
  const svc = { protocol: "arcgis-featureserver", url: "http://maps.council.example/rest/services/A/FeatureServer/0" };
  const args = { id: "found", bbox: BOX, limit: 10 };
  const body = { type: "FeatureCollection", features: [] };
  const had = Object.getOwnPropertyDescriptor(globalThis, "location");
  const as = (protocol) => Object.defineProperty(globalThis, "location", { value: protocol ? { protocol } : undefined, configurable: true });
  try {
    for (const [protocol, start] of [[null, "http://"], ["http:", "http://"], ["https:", "https://"]]) {
      as(protocol);
      const n = net([[/council\.example/, res(body)]]);
      const out = await createPublisherReader({ fetchFn: n.fetchFn }).read({ service: svc }, args);
      assert.ok(n.asked.length && n.asked.every((u) => u.startsWith(`${start}maps.council.example/`)), `${protocol}: ${n.asked[0]}`);
      assert.equal(out.endpoint.url, svc.url);
    }
    // No https there either: said why, not a bare "Failed to fetch".
    for (const words of ["Failed to fetch", "NetworkError when attempting to fetch resource."]) {
      await assert.rejects(createPublisherReader({ fetchFn: async () => { throw new TypeError(words); } }).read({ service: svc }, args), /address is http, which a web page can't read, and it didn't answer over https/);
    }
  } finally { if (had) Object.defineProperty(globalThis, "location", had); else delete globalThis.location; }
});

console.log("publisherread tests passed");
