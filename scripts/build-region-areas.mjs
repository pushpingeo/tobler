// Builds data/ref/nl-areas.json and data/ref/au-areas.json: the real outlines of the Netherlands' twelve provinces and
// Australia's states and territories. The checks use them, as they use data/ref/uk-areas.json, to decide which
// province's or state's layers a site's reach touches (invariant 2: real outlines, never boxes; js/ukareas.js).
// Usage: node scripts/build-region-areas.mjs [nl|au ...]   (both when none named)
// Build chats can't reach PDOK or the ABS, so this runs in the build-region-areas Action, which commits the files.
//
// Sources, both CC BY 4.0:
//  - nl: CBS Gebiedsindelingen, "Provincie gegeneraliseerd", the latest year (PDOK's OGC API). CBS keeps them in RD
//    New; PDOK serves them in CRS84 with its own RD to ETRS89 step (well under a metre).
//  - au: ABS ASGS Edition 3 (2021), State and Territory, STE_GEN (generalised). Kept in GDA2020; served in WGS 84 by
//    the ABS's own server (under 2 m between them).
// Both shifts are well under the 100 m simplification below, so nothing here picks or applies a datum transformation
// (invariant 1), as scripts/build-uk-areas.mjs does for the ONS's outlines.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const tmp = "/tmp/region-areas";
mkdirSync(tmp, { recursive: true });
const getJson = async (url) => {
  const r = await fetch(url, { headers: { Accept: "application/geo+json, application/json" }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};

export const REGION_FILES = {
  nl: {
    country: "Netherlands", kind: "province", islands_km2: 0.5,
    source: "CBS (Statistics Netherlands), CBS Gebiedsindelingen, via PDOK",
    licence: "CC BY 4.0",
    attribution: "Source: CBS Gebiedsindelingen (Statistics Netherlands, via PDOK), CC BY 4.0",
    async features() {
      const all = [];
      let url = "https://api.pdok.nl/cbs/gebiedsindelingen/ogc/v1/collections/provincie_gegeneraliseerd/items?f=json&limit=1000";
      while (url) {
        const fc = await getJson(url);
        all.push(...fc.features);
        url = (fc.links || []).find((l) => l.rel === "next")?.href || null;
      }
      const year = Math.max(...all.map((f) => +f.properties.jaarcode));
      const latest = all.filter((f) => +f.properties.jaarcode === year);
      if (latest.length !== 12) throw new Error(`nl: ${latest.length} provinces for ${year}, expected 12`);
      this.edition = `Provincie gegeneraliseerd, ${year}`;
      return latest.map((f) => ({ geometry: f.geometry, name: f.properties.statnaam, code: f.properties.statcode }));
    },
  },
  au: {
    country: "Australia", kind: "state",
    // Australia's coast has thousands of small islands; under 5 km² they go, which halves the file. A site on land in
    // Australia always takes its nearest state, however far (js/ukareas.js), so a lost island still has one.
    islands_km2: 5,
    source: "Australian Bureau of Statistics, Australian Statistical Geography Standard (ASGS) Edition 3",
    licence: "CC BY 4.0",
    attribution: "Source: Australian Bureau of Statistics, ASGS Edition 3 (2021) State and Territory boundaries, CC BY 4.0",
    edition: "ASGS Edition 3 (2021), State and Territory (STE_GEN, generalised)",
    async features() {
      const url = "https://geo.abs.gov.au/arcgis/rest/services/ASGS2021/STE/MapServer/1/query?where=1%3D1"
        + "&outFields=STATE_CODE_2021,STATE_NAME_2021&outSR=4326&f=geojson&geometryPrecision=6&maxAllowableOffset=0.0005";
      const fc = await getJson(url);
      // STE_GEN answers with lower-case field names (STE answers upper-case): read either.
      const prop = (f, k) => f.properties[k] ?? f.properties[k.toLowerCase()];
      const out = fc.features.filter((f) => f.geometry).map((f) => ({ geometry: f.geometry, name: prop(f, "STATE_NAME_2021"), code: String(prop(f, "STATE_CODE_2021")) }));
      if (out.some((g) => !g.name)) throw new Error("au: a state without a name");
      if (out.length < 8) throw new Error(`au: ${out.length} states and territories, expected at least 8`);
      return out;
    },
  },
};

const wanted = process.argv.slice(2).filter((a) => REGION_FILES[a]);
for (const part of wanted.length ? wanted : Object.keys(REGION_FILES)) {
  const spec = REGION_FILES[part];
  const got = await spec.features();
  const raw = join(tmp, `${part}-raw.json`);
  writeFileSync(raw, JSON.stringify({ type: "FeatureCollection", features: got.map((g) => ({ type: "Feature", geometry: g.geometry,
    properties: { name: g.name, code: g.code, kind: spec.kind, country: spec.country } })) }));
  const out = `data/ref/${part}-areas.json`;
  // As uk-areas.json: within 100 m (the checks allow 100 m of slack for it); keep every part; islands under 0.5 km² go
  // (a site on land in the country gets its nearest region: js/ukareas.js).
  execFileSync("npx", ["mapshaper", raw, "-simplify", "interval=100", "keep-shapes", "-filter-islands", `min-area=${spec.islands_km2 * 1e6}`, "remove-empty",
    "-o", out, "format=geojson", "geojson-type=FeatureCollection", "precision=0.0001"], { stdio: "inherit" });
  const fc = JSON.parse(readFileSync(out, "utf8"));
  fc.about = {
    country: spec.country, kind: spec.kind, source: spec.source, editions: [spec.edition], licence: spec.licence,
    attribution: spec.attribution,
    simplified: `to within 100 m (from the publisher's generalised outlines); islands under ${spec.islands_km2} km² left out`,
    // Every site on land in this country is in one of these (the nearest, if simplification lost its island or sliver).
    nearest_on_land: true,
    built: new Date().toISOString().slice(0, 10),
  };
  writeFileSync(out, JSON.stringify(fc));
  console.log(`${out}: ${fc.features.length} ${spec.kind} outlines (${fc.features.map((f) => f.properties.name).join(", ")}), ${(statSync(out).size / 1e6).toFixed(2)} MB`);
}
