// Builds test/fixtures/control-points/mcz-unshifted.json (phase B, 12 Dec 2026): Natural England's Marine
// Conservation Zones read twice from the publisher's own service, in EPSG:27700 and as outSR=4326, one sample vertex
// per feature, so a test can show which features the server sent with no datum shift (77–94 m out; the datum survey,
// branch geodesy-measure) and that Tobler's own reading moves them. Run by hand: node scripts/build-mcz-fixture.mjs
// (needs *.arcgis.com). The service's answers are kept as given; nothing here transforms anything.
import { writeFileSync } from "node:fs";

const URL_ = "https://services.arcgis.com/JJzESW51TqeY9uat/arcgis/rest/services/Marine_Conservation_Zones_England/FeatureServer/0/query";
const UA = { "User-Agent": "tobler-fixture/1.0 (+https://github.com/pushpingeo/tobler)" };
const get = async (sr, offset) => {
  const q = new URLSearchParams({ where: "1=1", outFields: "OBJECTID,MCZ_NAME", returnGeometry: "true", outSR: String(sr), geometryPrecision: "8", f: "json", resultOffset: String(offset), orderByFields: "OBJECTID" });
  const r = await fetch(`${URL_}?${q}`, { headers: UA });
  return r.json();
};
const points = [];
for (let off = 0; off < 200;) {
  const [a, b] = await Promise.all([get(27700, off), get(4326, off)]);
  const fa = a.features || [], fb = b.features || [];
  if (!fa.length) break;
  for (let i = 0; i < fa.length; i++) {
    const ra = fa[i].geometry?.rings, rb = fb[i]?.geometry?.rings;
    if (!ra || !rb || fa[i].attributes.OBJECTID !== fb[i].attributes.OBJECTID) continue;
    // Three vertices spread along the outer ring.
    const ring = ra[0], ringB = rb[0];
    if (ring.length !== ringB.length) continue;
    for (const k of [0, Math.floor(ring.length / 3), Math.floor((2 * ring.length) / 3)]) {
      points.push({ id: `${fa[i].attributes.OBJECTID}-${k}`, name: fa[i].attributes.MCZ_NAME, native: ring[k], server_wgs84: ringB[k] });
    }
  }
  off += fa.length;
}
writeFileSync(new URL("../test/fixtures/control-points/mcz-unshifted.json", import.meta.url), JSON.stringify({
  about: "Natural England's Marine Conservation Zones (England), read from the publisher's FeatureServer in EPSG:27700 and as outSR=4326 (the server's own shift), one sample of three vertices per feature. Built by scripts/build-mcz-fixture.mjs. Some features come back with no datum shift (the datum survey, 12 Dec 2026).",
  source: URL_, read: new Date().toISOString().slice(0, 10), licence: "Open Government Licence v3.0 (Natural England)", points,
}, null, 1));
console.log(`${points.length} points`);
