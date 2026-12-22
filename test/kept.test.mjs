// The kept record (invariant 15, phase 1): what's kept from the atlas, what a refresh logs, and that the catalogue's
// file covers every bound layer.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { keepOf, diffKept, refreshKept, boundIds } from "../js/kept.js";
import { BOUNDARY_SOURCES } from "../js/boundaries.js";

const t = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (e) { console.log(`not ok ${name}`); throw e; } };

const wkpb = { id: "231d99a8a7586e28", title: "Soil Protection Act decisions", publisher: "Kadaster", licence: "CC BY 4.0", open_licence: true,
  attribution: " Kadaster ", catalogue_page: "https://api.pdok.nl/x?f=html",
  endpoints: [
    { protocol: "ogc-api-features", url: "https://api.pdok.nl/x/collections/pb_multipolygon", layer: "nl-wkpb:0",
      details: { name_field: "grondslag_omschrijving", code_field: "identificatie", class_field: "grondslag_code", query: "grondslag_code=WBA", class_values: ["WBA"], completeness: "partial" } },
    { protocol: "landing", url: "https://api.pdok.nl/x?f=html", layer: "nl-wkpb:1", details: {} }] };

await t("a kept record holds the service a reader opens, with the record's filter (F102)", () => {
  const k = keepOf(wkpb, "2026-12-15");
  assert.equal(k.service.protocol, "ogc-api-features");
  assert.equal(k.service.url, "https://api.pdok.nl/x/collections/pb_multipolygon");
  assert.equal(k.service.query, "grondslag_code=WBA");
  assert.equal(k.service.layer, "", "the atlas's own endpoint name isn't kept");
  assert.equal(keepOf({ id: "w", endpoints: [{ protocol: "wfs", url: "https://x/wfs", details: { type_name: "ns:layer", output_formats: ["application/json"] } }] }, "2026-12-15").service.layer, "ns:layer");
  assert.equal(keepOf({ id: "h", endpoints: [{ protocol: "geojson", url: "https://data.asktobler.com/osm/x.json" }] }, "2026-12-15").service.atlas_copy, true);
  assert.deepEqual(k.fields, { name: "grondslag_omschrijving", code: "identificatie", class: "grondslag_code", class_values: ["WBA"] });
  assert.equal(k.attribution, "Kadaster");
  assert.equal(k.completeness, "partial");
  assert.equal(k.taken, "2026-12-15");
  assert.equal(keepOf({ id: "x", endpoints: [] }, "2026-12-15").service, null);
});

await t("a refresh never drops a layer the atlas lost, and logs what changed", () => {
  const before = { a: keepOf(wkpb, "2026-12-01"), b: keepOf({ ...wkpb, id: "b" }, "2026-12-01") };
  const answers = new Map([["a", { ...wkpb, licence: "CC BY 4.0 NL" }], ["b", { error: "atlas: dataset not found", not_found: true }]]);
  const after = refreshKept(before, ["a", "b"], answers, "2026-12-15");
  assert.equal(after.b.service.url, before.b.service.url, "kept");
  assert.match(after.b.atlas, /^not found on 2026-12-15/);
  const d = diffKept(before, after);
  assert.ok(d.find((x) => x.id === "a").changes.some((c) => /^licence: CC BY 4.0 → CC BY 4.0 NL$/.test(c)));
  assert.ok(d.find((x) => x.id === "b").changes.some((c) => /^atlas: none → not found/.test(c)));
});

await t("a refresh keeps an http address as https (F114)", () => {
  const d = { id: "m", endpoints: [{ protocol: "arcgis-mapserver", url: "http://x.example/arcgis/rest/services/A/MapServer/0" }] };
  assert.equal(refreshKept({}, ["m"], new Map([["m", d]]), "2026-12-22").m.service.url, "https://x.example/arcgis/rest/services/A/MapServer/0");
  assert.match(keepOf(d, "2026-12-22").service.url, /^http:/, "a layer only found keeps the atlas's address");
});

await t("every atlas id the catalogue binds has a kept record, and each has a service or says why not", () => {
  const files = [...readdirSync("catalogue/config").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`catalogue/config/${f}`, "utf8"))), JSON.parse(readFileSync("catalogue/anchors.json", "utf8"))];
  const ids = [...new Set([...boundIds(files), ...BOUNDARY_SOURCES.map((x) => x.id).filter((x) => /^[0-9a-f]{16}$/.test(x))])];
  assert.ok(ids.length > 150, `${ids.length} bound`);
  if (!existsSync("catalogue/kept.json")) { console.log("  (catalogue/kept.json not made yet: run keep-records.yml)"); return; }
  const kept = JSON.parse(readFileSync("catalogue/kept.json", "utf8")).layers;
  const missing = ids.filter((id) => !kept[id]);
  assert.deepEqual(missing, [], `bound with no kept record (run keep-records.yml with only=${missing.join(",")})`);
  for (const id of ids) {
    const k = kept[id];
    assert.match(k.taken, /^\d{4}-\d{2}-\d{2}$/, id);
    assert.ok(k.service ? k.service.url && k.service.protocol : k.atlas || k.title, `${id}: no service and no reason`);
    // A browser blocks an http address from an https page, and Node doesn't, so only this test would see it (F114).
    if (k.service) assert.match(k.service.url, /^https:\/\//, `${id}: kept with an address a browser won't read (${k.service.url})`);
    // The atlas's own endpoint names aren't the publisher's layer.
    if (k.service) assert.ok(!/^[a-z0-9-]+:\d+$/.test(k.service.layer), `${id}: atlas layer name kept as the publisher's`);
    // What Tobler's own reader needs (phase 2): a WFS's JSON format, GetFeatureInfo's settings.
    if (k.service?.protocol === "wfs") assert.ok(typeof k.service.format === "string" && /json/i.test(k.service.format), `${id}: a WFS kept with no JSON format`);
    if (k.service?.protocol === "wms-feature-info") assert.ok(k.service.layer && k.service.feature_info?.deg_per_px, `${id}: GetFeatureInfo kept without its settings`);
  }
});

await t("the data pack and the report read a run's kept layers, and ask the atlas only for a run from before them", async () => {
  const { lookUpServices } = await import("../js/datapack.js");
  const { lookUpAttributions } = await import("../js/attribution.js");
  const asked = [];
  const atlas = async (tool, a) => { asked.push(a.id); return wkpb; };
  const layers = { k1: { service: { protocol: "arcgis-featureserver", url: "https://x/FeatureServer/0", layer: "" }, stored_crs: 27700, attribution: "Contains EA data", taken: "2026-12-15" } };
  const sources = [{ atlas_id: "k1" }, { atlas_id: "old" }];
  const svc = await lookUpServices(sources, atlas, { layers, now: () => "2026-12-20T10:00:00Z" });
  assert.deepEqual(asked, ["old"]);
  assert.equal(svc.get("k1").url, "https://x/FeatureServer/0");
  assert.equal(svc.get("k1").native_crs, 27700);
  assert.equal(svc.get("k1").kept, "2026-12-15");
  assert.equal(svc.get("old").looked_up, "2026-12-20");
  asked.length = 0;
  const at = await lookUpAttributions(sources, atlas, { layers });
  assert.deepEqual(asked, ["old"]);
  assert.equal(at.get("k1"), "Contains EA data");
});

await t("a refresh names a licence that differs from the binding's when it's new, and counts the standing ones (Rob, 16 Dec)", async () => {
  const { bindingLicences, licenceDifferences } = await import("../js/kept.js");
  const files = [{ x: [{ id: "uk.a.england", atlas_id: "a", record: { licence: "OGL v3.0" } }, { id: "uk.b.wales", atlas_id: "b", record: { licence: "unknown" } }, { id: "uk.c.scotland", atlas_id: "c", record: { licence: "CC BY 4.0" } }] }];
  const b = bindingLicences(files);
  assert.deepEqual(b.get("a"), [{ binding: "uk.a.england", licence: "OGL v3.0" }]);
  const before = { a: { title: "A", licence: "OGL v3.0" }, b: { title: "B", licence: "CC BY 3.0" }, c: { title: "C", licence: "CC BY 4.0" } };
  const after = { a: { title: "A", licence: "Open Government Licence v3.0" }, b: { title: "B", licence: "CC BY 3.0" }, c: { title: "C", licence: "CC  BY 4.0 " } };
  const d = licenceDifferences(before, after, b);
  assert.equal(d.standing, 1, "b differed before and the atlas's text hasn't changed");
  assert.deepEqual(d.fresh.map((x) => [x.id, x.binding_licence, x.atlas_licence, x.was]), [["a", "OGL v3.0", "Open Government Licence v3.0", "OGL v3.0"]]);
  // a layer the atlas didn't answer for this time is never compared
  assert.equal(licenceDifferences(before, { ...after, a: { ...after.a, atlas: "not read on 2026-12-16" } }, b).fresh.length, 0);
});

await t("the catalogue's bindings and kept records: Commonwealth Heritage List and Crown Estate Round 5 as Rob ruled (16 Dec)", async () => {
  const { bindingLicences } = await import("../js/kept.js");
  const files = readdirSync("catalogue/config").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`catalogue/config/${f}`, "utf8")));
  const b = bindingLicences(files);
  assert.equal(b.get("aed8fd81aeede592")[0].licence, "CC BY 3.0");
  assert.equal(b.get("b19662f3493ef9a3")[0].licence, "The Crown Estate Public Data Licence (GIS) v1.1");
});

await t("a kept record holds what Tobler's own reader needs: a WFS's JSON format, GetFeatureInfo's settings (phase 2)", () => {
  const wfs = keepOf({ id: "w", title: "Derby", endpoints: [{ protocol: "wfs", url: "https://maps.derby.gov.uk/wfs/wfs.exe", layer: "uk-derby:0",
    details: { type_name: "ns:Sites", output_formats: ["text/xml; subtype=gml/3.1.1", "application/json"], native_crs: "EPSG:27700" } }] }, "2026-12-16");
  assert.deepEqual(wfs.service, { protocol: "wfs", url: "https://maps.derby.gov.uk/wfs/wfs.exe", layer: "ns:Sites", format: "application/json" });
  // A WFS that offers GML only is skipped for the next endpoint that answers queries, as the atlas skips it (WA's bush
  // fire prone areas); one that only draws isn't a reader's.
  const gml = keepOf({ id: "g", endpoints: [{ protocol: "wfs", url: "https://x/MapServer/WFSServer", capabilities: ["query"], details: { type_name: "a:b", output_formats: ["GML32"] } },
    { protocol: "arcgis-mapserver", url: "https://x/rest/MapServer/23", layer: "wa:0", capabilities: ["render", "query"], details: { native_crs: "EPSG:7844" } },
    { protocol: "arcgis-mapserver", url: "https://x/rest/Other/MapServer/0", capabilities: ["render"], details: {} }] }, "2026-12-16");
  assert.deepEqual(gml.service, { protocol: "arcgis-mapserver", url: "https://x/rest/MapServer/23", layer: "" });
  assert.equal(gml.stored_crs, 7844);
  assert.equal(keepOf({ id: "g2", endpoints: [{ protocol: "wfs", url: "https://x/wfs", details: { output_formats: ["GML2"] } }] }, "2026-12-16").service, null);
  const sw = keepOf({ id: "s", title: "Surface water", endpoints: [
    { protocol: "api", url: "https://environment.data.gov.uk/spatialdata/rofsw/wms", layer: "uk-ea-sw:0", details: { class_field: "risk_band", class_values: ["High"], completeness: "complete", feature_info: { layer: "rofsw", deg_per_px: 0.0001, max_px: 1500, properties: "risk_band" } } },
    { protocol: "landing", url: "https://environment.data.gov.uk/dataset/x", details: {} }] }, "2026-12-16");
  assert.deepEqual(sw.service, { protocol: "wms-feature-info", url: "https://environment.data.gov.uk/spatialdata/rofsw/wms", layer: "rofsw", feature_info: { deg_per_px: 0.0001, max_px: 1500, properties: "risk_band" } });
  assert.equal(sw.fields.class, "risk_band");
  assert.equal(sw.completeness, "complete");
});

await t("a refresh finds each layer by what Tobler kept (lookup_layer), falling back to the atlas id (16 Dec)", async () => {
  const { resolveLayer, refreshKept } = await import("../js/kept.js");
  const m = (id, key = id) => ({ dataset_id: id, dataset_key: key });
  assert.deepEqual(resolveLayer({ status: "current", matches: [m("a"), m("b")] }, "a"), { id: "a", how: "lookup: current", key: "a" });
  assert.equal(resolveLayer({ status: "current", matches: [m("z")] }, "a").id, "z", "one record, another id: that record");
  assert.equal(resolveLayer({ status: "current", matches: [m("y"), m("z")] }, "a").id, "a", "several, none ours: the id");
  const mv = resolveLayer({ status: "moved", moved: { to: { url: "https://s/FeatureServer", layer: 1 }, since: "2026-12-13" }, matches: [m("n")] }, "a");
  assert.equal(mv.id, "n"); assert.match(mv.note, /moved to https:\/\/s\/FeatureServer layer 1 since 2026-12-13; now n/);
  const gone = resolveLayer({ status: "gone", gone: { since: "2026-12-13", reason: "layer no longer listed" } }, "a");
  assert.equal(gone.id, "a"); assert.match(gone.note, /gone since 2026-12-13 \(layer no longer listed\)/);
  assert.equal(resolveLayer({ status: "not_in_atlas" }, "a").how, "atlas id");
  assert.equal(resolveLayer({ error: "atlas 500" }, "a").how, "atlas id");
  // what a refresh keeps: the record read, how it was found, and the id it's under now when that differs
  const ds = { id: "n", title: "SAC", dataset_key: "k1", first_seen: "2026-11-16", first_seen_basis: "crawl", endpoints: [{ protocol: "arcgis-featureserver", url: "https://s/FeatureServer/1", capabilities: ["query"], details: {} }] };
  const after = refreshKept({}, ["a"], new Map([["a", { ...ds, resolved: mv }]]), "2026-12-16");
  assert.equal(after.a.atlas_record, "n");
  assert.equal(after.a.resolved, "lookup: moved");
  assert.equal(after.a.dataset_key, "k1");
  assert.equal(after.a.first_seen, "2026-11-16");
});
