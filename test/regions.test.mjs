// Region outlines (configuration step b2, 7 Dec): Dutch provinces and Australian states beside the UK's nations and
// councils. Which province's or state's layers a site gets is decided on these real outlines (invariant 2), as the
// UK's `in` has been since 26 Nov.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import * as K from "../js/checks.js";
import { nearestKm } from "../js/nearness.js";
import { areasNear, regionsNear, REGION_FILES } from "../js/ukareas.js";
import { readCatalogue } from "./catalogue.mjs";
import * as R from "../js/reference.js";
import * as G from "../js/geometry.js";
import * as M from "../js/measure.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const read = (p) => JSON.parse(readFileSync(new URL(`../data/ref/${p}.json`, import.meta.url), "utf8"));
const files = Object.fromEntries(REGION_FILES.map((r) => [r.layer, read(r.layer)]));
const load = async (n) => files[n];
const square = (lon, lat, ha = 20) => turf.bboxPolygon(turf.bbox(M.buffer(turf.point([lon, lat]), Math.sqrt(ha * 1e4) / 2 / 1000)));
const cat = readCatalogue();

await test("every region file has its source, licence and attribution, and a name is in one file only", () => {
  const seen = new Map();
  for (const r of REGION_FILES) {
    const fc = files[r.layer];
    if (r.layer !== "uk-areas") {
      assert.equal(fc.about.country, r.country);
      assert.match(fc.about.licence, /CC BY 4\.0|Public domain/);
      assert.ok(fc.about.attribution && fc.about.source && fc.about.editions?.length && fc.about.nearest_on_land, r.layer);
    }
    for (const f of fc.features) {
      const n = f.properties.name;
      assert.ok(n, `${r.layer}: an outline with no name`);
      assert.ok(!seen.has(n) || seen.get(n) === r.layer, `${n} is in ${seen.get(n)} and ${r.layer}`);
      seen.set(n, r.layer);
    }
  }
  assert.equal(files["nl-areas"].features.length, 12);
  assert.ok(files["au-areas"].features.length >= 8);
  assert.equal(files["us-areas"].features.length, 51, "the fifty states and DC");
});

await test("a site is in its own province or state, and its neighbours count only within the reach", async () => {
  const cases = [
    [[4.37, 51.79], ["Netherlands"], "Zuid-Holland"], // 1 km NE of Zuid-Beijerland
    [[5.62, 52.15], ["Netherlands"], "Gelderland"], // near Barneveld
    [[3.6, 51.5], ["Netherlands"], "Zeeland"],
    [[4.9, 52.55], ["Netherlands"], "Noord-Holland"],
    [[149.75, -34.73], ["Australia"], "New South Wales"], // near Goulburn
    [[143.85, -37.5], ["Australia"], "Victoria"], // near Ballarat
    [[116.0, -31.62], ["Australia"], "Western Australia"], // Bullsbrook
    [[149.13, -35.28], ["Australia"], "Australian Capital Territory"],
    [[147.33, -42.88], ["Australia"], "Tasmania"],
    [[-119.42, 36.78], ["United States of America"], "California"], // Fresno
    [[-122.33, 47.61], ["United States of America"], "Washington"], // Seattle
    [[-104.99, 39.74], ["United States of America"], "Colorado"], // Denver
    [[-69.78, 44.31], ["United States of America"], "Maine"], // Augusta
  ];
  for (const [[lon, lat], countries, want] of cases) {
    const at0 = await regionsNear(load, square(lon, lat), 0, { countries });
    assert.deepEqual(Object.entries(at0).filter(([, km]) => km === 0).map(([n]) => n), [want], `${want} at reach 0: ${JSON.stringify(at0)}`);
  }
  // Barneveld is about 10 km from Utrecht: within a 20 km reach, Utrecht's layers count; at 2 km they don't.
  const b20 = await regionsNear(load, square(5.62, 52.15), 20, { countries: ["Netherlands"] });
  assert.ok(b20.Utrecht > 0 && b20.Utrecht <= 20, JSON.stringify(b20));
  const b2 = await regionsNear(load, square(5.62, 52.15), 2, { countries: ["Netherlands"] });
  assert.equal(b2.Utrecht, undefined);
  // Far from the Netherlands and Australia their files aren't even loaded.
  const asked = [];
  await regionsNear(async (n) => { asked.push(n); return files[n]; }, square(-3.6, 55.98), 10, { countries: ["United Kingdom"] });
  assert.deepEqual(asked, ["uk-areas"]);
});

await test("a site on land in Australia always gets a state, even on an island the outlines left out", () => {
  // A small square standing for an island the 5 km² filter dropped: far from any outline, but on land in Australia.
  const fc = { type: "FeatureCollection", about: { kind: "state", nearest_on_land: true }, features: [
    { type: "Feature", properties: { name: "Queensland", kind: "state" }, geometry: square(145, -20, 1e6).geometry },
  ] };
  const isle = square(147.5, -18.0, 5);
  assert.deepEqual(areasNear(fc, isle, 0, { onLand: true }), { Queensland: 0 });
  assert.deepEqual(areasNear(fc, isle, 0, { onLand: false }), {});
  // The UK keeps its 5 km limit.
  const uk = { type: "FeatureCollection", features: [{ type: "Feature", properties: { name: "Scotland", kind: "nation" }, geometry: square(-4, 57, 1e6).geometry }] };
  assert.deepEqual(areasNear(uk, square(-6.5, 57, 5), 0, { onLand: true }), {});
});

// The UK's answer, as js/ukareas.js gave it before 7 Dec (every nation measured when on land): the merged files must
// give the same names and distances for UK sites.
function before(fc, footprint, maxKm, { onLand = false } = {}) {
  const geom = footprint?.geometry || footprint;
  const clip = K.growBox(turf.bbox(geom), maxKm + 2);
  const out = {};
  let nearestNation = null;
  for (const f of fc.features) {
    const name = f.properties?.name;
    const fb = turf.bbox(f);
    const far = clip[2] < fb[0] || clip[0] > fb[2] || clip[3] < fb[1] || clip[1] > fb[3];
    if (far && !(onLand && f.properties.kind === "nation")) continue;
    const km = nearestKm(geom, f.geometry);
    if (km == null) continue;
    if (f.properties.kind === "nation" && (!nearestNation || km < nearestNation.km)) nearestNation = { name, km };
    if (km <= maxKm + K.SLACK_KM) out[name] = km <= K.SLACK_KM ? 0 : +km.toFixed(3);
  }
  if (onLand && nearestNation && nearestNation.km > K.SLACK_KM && nearestNation.km <= 5) out[nearestNation.name] = 0;
  return out;
}
await test("UK sites get exactly the areas they got before (nations, councils, border strips, islands, Kent near the Dutch file)", async () => {
  const sites = [[-3.08, 53.345], [-2.03, 55.77], [-3.0, 55.0], [-4.25, 55.86], [-1.47, 53.38], [-0.12, 51.47], [-3.79, 52.42],
    [-6.0, 54.6], [-3.37, 56.2], [-6.33, 58.2], [-2.45, 52.5], [1.4, 51.2], [1.75, 52.48], [-5.05, 50.1], [-1.3, 60.3]];
  for (const [lon, lat] of sites) for (const reach of [0, 2, 10, 50]) {
    const fp = square(lon, lat);
    const want = before(files["uk-areas"], fp, reach, { onLand: true });
    const got = await regionsNear(load, fp, reach, { countries: ["United Kingdom"] });
    assert.deepEqual(got, want, `${lon}, ${lat} at ${reach} km`);
  }
});

await test("a province's or state's layers answer only there; the rest of the country gets the gap line", async () => {
  const plan = async (lon, lat, countries, scale = "regional") => {
    const fp = square(lon, lat);
    const areas = await regionsNear(load, fp, 50, { countries });
    return K.planChecks(cat, { bbox: turf.bbox(fp), countries, offshore: false, sea: false, coast_km: 30, areas }, scale);
  };
  const ids = (plans, check) => (plans.find((p) => p.check.id === check)?.sources || []).map((s) => s.id || s.pending || s.record?.title);
  const zh = await plan(4.37, 51.79, ["Netherlands"]);
  // Since 9 Dec the national NNN (hosted by the atlas) answers in every province, alone: Zuid-Holland's own NNN layer
  // is no longer bound, because a site near the provincial border got both and stated the network twice.
  const nnn = zh.find((p) => p.check.id === "bio.national-sites").sources;
  assert.deepEqual(nnn.map((s) => s.atlas_id), ["fc9f45c1e7d37e4e"], "one NNN layer in Zuid-Holland, the national one");
  // A province's own layer still answers only there: Zuid-Holland's quiet areas.
  const quiet = (plans) => plans.find((p) => p.check.id === "landscape.local-designations").sources;
  assert.ok(quiet(zh).some((s) => s.atlas_id && /Zuid-Holland/.test(s.record?.title)), "Zuid-Holland's quiet areas answer there");
  const gld = await plan(5.62, 52.15, ["Netherlands"]);
  assert.ok(!quiet(gld).some((s) => s.atlas_id && /Zuid-Holland/.test(s.record?.title || "")), "not in Gelderland");
  const nnnG = gld.find((p) => p.check.id === "bio.national-sites").sources;
  assert.deepEqual(nnnG.map((s) => s.atlas_id), ["fc9f45c1e7d37e4e"], "Gelderland gets the national NNN, and no gap line");
  // Peat anywhere in the Netherlands: the national soil map, its two peat classes only (7 Dec).
  const peat = gld.find((p) => p.check.id === "ground.peat")?.sources || [];
  assert.deepEqual(peat.find((s) => s.atlas_id === "1974a617115df3b0")?.filter, { field: "soil_class", values: ["Veengronden", "Moerige gronden"] });
  // Adelaide: South Australia's places, State and Local, not Contributory (7 Dec); the gap line is gone.
  const sa = await plan(138.6, -34.92, ["Australia"], "local");
  const herSA = sa.find((p) => p.check.id === "heritage.listed-buildings").sources;
  assert.deepEqual(herSA.find((s) => s.atlas_id === "d2a9190e12581225")?.filter, { field: "heritage_1", values: ["State", "Local"] });
  assert.ok(!herSA.some((s) => /download only/.test(s.pending || "")), JSON.stringify(ids(sa, "heritage.listed-buildings")));
  // Perth: WA's register (its parts left out), never NSW's or Victoria's.
  const wa = await plan(116.0, -31.62, ["Australia"]);
  const her = wa.find((p) => p.check.id === "heritage.listed-buildings").sources;
  const titles = her.map((s) => s.record?.title || s.pending);
  assert.ok(titles.some((t) => /Western Australia/.test(t)), titles.join(" | "));
  assert.ok(!titles.some((t) => /New South Wales|Victoria|Queensland|Tasmania/.test(t)), titles.join(" | "));
  assert.deepEqual(her.find((s) => /Western Australia/.test(s.record?.title || "")).filter, { field: "her_record", values: ["State Register Place"] });
  // Tasmania's EPA sites are held (licence not confirmed): a gap line, never a layer.
  const tas = await plan(147.33, -42.88, ["Australia"], "local");
  const air = tas.find((p) => p.check.id === "air.permitted-sites").sources;
  assert.ok(air.some((s) => /Land Tasmania/.test(s.pending || "")) && !air.some((s) => /Tasmania/.test(s.record?.title || "")), JSON.stringify(ids(tas, "air.permitted-sites")));
});

await test("land or sea near a coast: the finer outlines have their say before a site is called offshore (10 Dec)", async () => {
  // The Granton gasworks, 400 m inland in Edinburgh, was planned as a sea screen: the world map (good to about a
  // kilometre) puts it in the Firth of Forth. The ONS outlines, clipped to the coast, put it in Scotland.
  const ref = R.createReference(async (n) => read(n));
  const at = async (lonlat, km2) => R.describe(ref, G.squareAround(lonlat, km2, 0));
  for (const [name, c, a] of [["Granton gasworks", [-3.2414, 55.9783], 0.04], ["Leith docks", [-3.17, 55.98], 0.09]]) {
    const d = await at(c, a);
    assert.equal(d.offshore, false, `${name} is on land`);
    assert.deepEqual(d.countries, ["United Kingdom"], name);
    assert.equal(d.land_from, "UK nation and council outlines", name);
    assert.match(d.source, /On land from the UK nation and council outlines/);
  }
  // At sea stays at sea: the middle of the Firth, the Dogger Bank, the channel off Rottnest.
  for (const [name, c, a] of [["Firth of Forth", [-3.10, 56.04], 0.09], ["Dogger Bank", [2.0, 54.8], 25], ["Rottnest channel", [115.62, -32.03], 0.09]]) {
    const d = await at(c, a);
    assert.equal(d.offshore, true, `${name} is at sea`);
    assert.equal(d.land_from, undefined, name);
  }
  // Inland, the world map answers and the finer outlines aren't asked.
  const inland = await at([-3.9615, 55.7903], 0.09);
  assert.equal(inland.offshore, false);
  assert.equal(inland.land_from, undefined);
});

console.log(`regions tests passed (${passed})`);
