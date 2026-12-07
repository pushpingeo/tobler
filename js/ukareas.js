// How far a site is from each region with real outlines: the UK's nations and named councils (data/ref/uk-areas.json,
// ONS, built by scripts/build-uk-areas.mjs), the Netherlands' provinces (nl-areas.json, CBS) and Australia's states
// and territories (au-areas.json, ABS), the last two built by scripts/build-region-areas.mjs (7 Dec). The checks use
// it to choose which nation's, council's, province's or state's layers a site's reach touches (invariant 2: real
// outlines, never boxes; a box only narrows the search before the real measure).
// Pure (no DOM, no fetching): the run loads the files and passes them in, and the tests do the same.
import * as turf from "./vendor/turf.js";
import { nearestKm } from "./nearness.js";
import { growBox, SLACK_KM } from "./checks.js";

// The region files, each with the country it divides and a loose box that only says when it's worth loading. A name
// is in one file only (test/regions.test.mjs), because the checks' `in` lists name regions without saying the file.
export const REGION_FILES = [
  { layer: "uk-areas", country: "United Kingdom", window: [-14, 49, 3.5, 61.5], label: "UK nation and council outlines" },
  { layer: "nl-areas", country: "Netherlands", window: [2.5, 50.5, 7.5, 54], label: "Dutch province outlines" },
  { layer: "au-areas", country: "Australia", window: [108, -48, 160, -8], label: "Australian state and territory outlines" },
];

// { England: 0, Wales: 3.2, ... }: the distance in km from the site's footprint to each area within maxKm (0 when it
// touches or lies inside). onLand: the site is on land in the file's country (from the world outlines). A small island
// or a coastal sliver the simplified outlines lost falls in no top-level area (a UK nation, a province, a state): it
// gets its nearest one, at 0, and says so. Within 5 km in the UK; in a file whose `about.nearest_on_land` says every
// site on land there is in one of its areas (the Netherlands, Australia), however far.
export function areasNear(fc, footprint, maxKm, { onLand = false } = {}) {
  const geom = footprint?.geometry || footprint;
  if (!fc?.features?.length || !geom?.coordinates) return null;
  const top = fc.about?.kind || "nation";
  const nearestWithin = fc.about?.nearest_on_land ? Infinity : 5;
  const sb = turf.bbox(geom);
  // A box only narrows which outlines are measured; the measure itself is on the whole outline (js/nearness.js).
  const clip = growBox(sb, maxKm + 2);
  const out = {};
  let nearestTop = null;
  const far = [];
  const measure = (f) => {
    const km = nearestKm(geom, f.geometry);
    if (km == null) return;
    const name = f.properties.name;
    if (f.properties.kind === top && (!nearestTop || km < nearestTop.km)) nearestTop = { name, km };
    if (km <= maxKm + SLACK_KM) out[name] = km <= SLACK_KM ? 0 : +km.toFixed(3);
  };
  for (const f of fc.features) {
    if (!f.properties?.name) continue;
    const fb = f.bbox || (f.bbox = turf.bbox(f));
    if (clip[2] < fb[0] || clip[0] > fb[2] || clip[3] < fb[1] || clip[1] > fb[3]) { if (onLand && f.properties.kind === top) far.push(f); continue; }
    measure(f);
  }
  // On land but in no top-level area near by: an island or sliver the simplification lost. Only then are the far ones
  // measured, for the nearest (the answer is the same as measuring them all first).
  if (onLand && !(nearestTop && nearestTop.km <= SLACK_KM)) for (const f of far) measure(f);
  if (onLand && nearestTop && nearestTop.km > SLACK_KM && nearestTop.km <= nearestWithin) out[nearestTop.name] = 0;
  return out;
}

// Every region file near the site, merged: { name: km }. A file is loaded only when the site grown by maxKm meets its
// window. load(layer) gives the file. Null when a file that was needed couldn't be loaded: then every area counts
// (js/checks.js touches), so more layers are asked, never fewer. countries: the countries the site is in on land.
export async function regionsNear(load, footprint, maxKm, { countries = [], offshore = false } = {}) {
  const g = growBox(turf.bbox(footprint?.geometry || footprint), maxKm);
  const out = {};
  for (const r of REGION_FILES) {
    const w = r.window;
    if (g[2] < w[0] || g[0] > w[2] || g[3] < w[1] || g[1] > w[3]) continue;
    let fc;
    try { fc = await load(r.layer); } catch { return null; }
    Object.assign(out, areasNear(fc, footprint, maxKm, { onLand: !offshore && countries.includes(r.country) }) || {});
  }
  return out;
}
