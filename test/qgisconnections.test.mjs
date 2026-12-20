// QGIS connection files (js/qgisconnections.js): read back the way QGIS's Load Connections reads them
// (src/gui/qgsmanageconnectionsdialog.cpp, 3.34/3.40/master): the root tag must match the connection type, then each
// child's name and url. One connection per service; no credentials; public atlas services and OSM only.
import assert from "node:assert/strict";
import { connectionOf, qgisConnections, connectionsReadme, OSM_TILES } from "../js/qgisconnections.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok", name); };

// What QGIS does on load: the root tag, then every child element's attributes (entities decoded).
const unxml = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function load(text) {
  assert.match(text, /^<!DOCTYPE connections>\n/);
  const body = text.replace(/^<!DOCTYPE[^>]*>\s*/, "");
  const root = body.match(/^<([A-Za-z]+)[^>]*>/)[1];
  assert.ok(body.trim().endsWith(`</${root}>`), "closed root");
  const kids = [...body.matchAll(/<([a-z]+) ((?:[a-zA-Z]+="[^"]*" ?)+)\/>/g)].map((m) => Object.fromEntries([...m[2].matchAll(/([a-zA-Z]+)="([^"]*)"/g)].map((a) => [a[1], unxml(a[2])])));
  return { root, kids };
}

const row = (p) => ({ layer: "L", publisher: "P", atlas_id: "id1", service_url: "", service_type: "", service_lookup: "", ...p });
const rows = [
  row({ layer: "Listed buildings", publisher: "Historic England", atlas_id: "a1", service_url: "https://services.arcgis.com/x/arcgis/rest/services/Listed_Buildings/FeatureServer/0", service_type: "ArcGIS feature service" }),
  row({ layer: "Scheduled monuments", publisher: "Historic England", atlas_id: "a2", service_url: "https://services.arcgis.com/x/arcgis/rest/services/Listed_Buildings/FeatureServer/3", service_type: "ArcGIS feature service" }),
  row({ layer: "Flood zones", publisher: "A & B \"Agency\"", atlas_id: "a3", service_url: "https://maps.example.gov.uk/arcgis/rest/services/Flood/MapServer/2/", service_type: "ArcGIS map service" }),
  row({ layer: "Conservation areas", publisher: "A council", atlas_id: "a4", service_url: "https://gis.example.gov.uk/geoserver/ows?service=WFS&request=GetCapabilities&map=planning", service_type: "WFS" }),
  row({ layer: "Peat", publisher: "PDOK", atlas_id: "a5", service_url: "https://api.pdok.nl/x/ogc/v1/collections/peat/", service_type: "OGC API Features" }),
  row({ layer: "OpenStreetMap: schools (completeness varies; Tobler's copy, data as of 2026-11-24)", publisher: "OpenStreetMap contributors", atlas_id: "", service_url: "https://www.openstreetmap.org", service_type: "Tobler's copy of OpenStreetMap (no live service)" }),
  row({ layer: "OpenStreetMap: roads (Tobler's copy, data as of 2026-11-24)", publisher: "OpenStreetMap contributors", atlas_id: "", service_url: "https://www.openstreetmap.org" }),
  row({ layer: "Elevation", atlas_id: "", service_lookup: "Tobler's own tool (elevation)" }),
  row({ layer: "Local wildlife sites", atlas_id: "a6", service_lookup: "the atlas couldn't be asked (timed out)" }),
  row({ layer: "A GeoJSON file", atlas_id: "a7", service_url: "https://example.org/x.geojson", service_type: "GeoJSON file" }),
];

test("addresses: an ArcGIS layer becomes its service; WFS loses the OGC parameters only; OGC API is its landing page", () => {
  assert.equal(connectionOf(rows[0]).url, "https://services.arcgis.com/x/arcgis/rest/services/Listed_Buildings/FeatureServer");
  assert.equal(connectionOf(rows[2]).url, "https://maps.example.gov.uk/arcgis/rest/services/Flood/MapServer");
  assert.equal(connectionOf(rows[3]).url, "https://gis.example.gov.uk/geoserver/ows?map=planning");
  assert.deepEqual(connectionOf(rows[4]), { kind: "wfs", url: "https://api.pdok.nl/x/ogc/v1", version: "OGC_API_FEATURES" });
  assert.equal(connectionOf(rows[5]).url, OSM_TILES.url);
  assert.equal(connectionOf(rows[7]), null, "Tobler's own tool");
  assert.equal(connectionOf(rows[8]), null, "lookup failed");
  assert.equal(connectionOf(rows[9]), null, "a file, not a server");
  assert.equal(connectionOf(row({ service_url: "https://h/arcgis/rest/services/X/FeatureServer/0", service_type: "ArcGIS feature service", atlas_id: "" })), null, "not from the atlas: not public as far as Tobler knows");
  assert.equal(connectionOf(row({ service_url: "javascript:alert(1)", service_type: "WFS" })), null);
});

test("files load as QGIS reads them: one root tag per type, one connection per service, unique names", () => {
  const out = qgisConnections(rows);
  assert.deepEqual(Object.keys(out.files).sort(), ["qgis-connections-arcgis.xml", "qgis-connections-osm.xml", "qgis-connections-wfs.xml"]);
  const a = load(out.files["qgis-connections-arcgis.xml"]);
  assert.equal(a.root, "qgsARCGISFEATURESERVERConnections", "the tag 3.34 and 3.40 accept (master accepts it too)");
  assert.equal(a.kids.length, 2, "two layers of one FeatureServer are one connection");
  assert.deepEqual(a.kids.map((k) => k.url), ["https://services.arcgis.com/x/arcgis/rest/services/Listed_Buildings/FeatureServer", "https://maps.example.gov.uk/arcgis/rest/services/Flood/MapServer"]);
  assert.equal(a.kids[0].name, "Tobler · Historic England · Listed Buildings");
  assert.equal(a.kids[1].name, 'Tobler · A & B "Agency" · Flood', "escaped and read back");
  const w = load(out.files["qgis-connections-wfs.xml"]);
  assert.equal(w.root, "qgsWFSConnections");
  assert.deepEqual(w.kids.map((k) => [k.url, k.version]), [["https://gis.example.gov.uk/geoserver/ows?map=planning", "auto"], ["https://api.pdok.nl/x/ogc/v1", "OGC_API_FEATURES"]]);
  const o = load(out.files["qgis-connections-osm.xml"]);
  assert.equal(o.root, "qgsXYZTilesConnections");
  assert.equal(o.kids.length, 1, "OSM once, however many OSM layers the run read");
  assert.deepEqual([o.kids[0].url, o.kids[0].zmin, o.kids[0].zmax], ["https://tile.openstreetmap.org/{z}/{x}/{y}.png", "0", "19"]);
  for (const f of Object.values(out.files)) {
    assert.doesNotMatch(f, /username=|password=|authcfg=|token/i, "no credentials, ever");
    for (const k of load(f).kids) assert.ok(k.name.startsWith("Tobler · ") && k.url.startsWith("https://"));
  }
  assert.deepEqual(out.skipped.map((s) => s.layer), ["Elevation", "Local wildlife sites", "A GeoJSON file"]);
  assert.match(out.skipped[2].why, /no QGIS connection for GeoJSON file/);
});

test("names stay unique within a type; nothing to connect to gives no files", () => {
  const two = qgisConnections([
    row({ layer: "A", atlas_id: "x1", service_url: "https://h1/arcgis/rest/services/Same/FeatureServer/0", service_type: "ArcGIS feature service" }),
    row({ layer: "B", atlas_id: "x2", service_url: "https://h2/arcgis/rest/services/Same/FeatureServer/0", service_type: "ArcGIS feature service" })]);
  assert.deepEqual(load(two.files["qgis-connections-arcgis.xml"]).kids.map((k) => k.name), ["Tobler · P · Same", "Tobler · P · Same (2)"]);
  const none = qgisConnections([rows[7], rows[8]]);
  assert.deepEqual(none.files, {});
  assert.match(connectionsReadme(none).join("\n"), /None: no service the analysis read/);
});

test("README lines: how to load, the counts per file, OSM as today's public map against the snapshot's date, what's left out", () => {
  const t = connectionsReadme(qgisConnections(rows), { osmAsOf: "2026-11-24" }).join("\n");
  assert.match(t, /5 connections to the services the analysis read/);
  assert.match(t, /Load Connections…/);
  assert.match(t, /qgis-connections-arcgis\.xml: under ArcGIS REST Servers \(2\)/);
  assert.match(t, /qgis-connections-wfs\.xml: under WFS \/ OGC API - Features \(2\)/);
  assert.match(t, /qgis-connections-osm\.xml: under XYZ Tiles \(1\)/);
  assert.match(t, /its own copy \(data as of 2026-11-24\); the connection is OpenStreetMap's public standard map, as it is today/);
  assert.match(t, /Not included: Elevation \(Tobler's own tool \(elevation\)\); Local wildlife sites \(the atlas couldn't be asked/);
});

console.log(`qgisconnections: ${passed} passed`);
