// Fault 46 (4 Dec night): the new covers() in js/osmsnapshot.js against the old one (turf.difference of the box and
// the whole outline), on the copy's real outlines. Prints any box where they disagree, and the time each takes.
//   COUNT=40 node scripts/covers-compare.mjs /path/uk.json /path/nl.json   (the manifests from data.asktobler.com/osm/)
// The old test takes about a second a box on the UK outline, so keep COUNT small.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import { covers } from "../js/osmsnapshot.js";
import { PRIVATE_DIR } from "./private-skills.mjs";

const old = (outline, box) => { try { return turf.difference(turf.featureCollection([turf.bboxPolygon(box), { type: "Feature", properties: {}, geometry: outline }])) === null; } catch { return false; } };
const COUNT = Number(process.env.COUNT || 40); // random centres anywhere, and as many near the edge
const KM = [0.5, 1, 2, 5, 10, 15, 30, 50]; // the reaches checks ask for, as half-widths
const boxAt = ([x, y], km) => { const dy = km / 111.32, dx = km / (111.32 * Math.cos((y * Math.PI) / 180)); return [x - dx, y - dy, x + dx, y + dy]; };
let seed = 46; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// The gate's eight sites (their site.geojson only; never expected.json), plus every outline vertex sampled for edge cases.
// (The replay set is in the private repo since 5 Dec: worker/private/eval/replay, or TOBLER_SKILLS_DIR.)
const SET = `${PRIVATE_DIR}/eval/replay/`;
const sites = (existsSync(SET) ? readdirSync(SET) : []).filter((d) => existsSync(`${SET}${d}/site.geojson`))
  .map((d) => turf.centroid(JSON.parse(readFileSync(`${SET}${d}/site.geojson`, "utf8"))).geometry.coordinates);

let n = 0, bad = 0, tOld = 0, tNew = 0, inside = 0;
for (const file of process.argv.slice(2)) {
  const outline = JSON.parse(readFileSync(file, "utf8")).outline;
  const ring = outline.type === "Polygon" ? outline.coordinates[0] : outline.coordinates.flatMap((p) => p[0]);
  const [W, S, E, N] = turf.bbox({ type: "Feature", properties: {}, geometry: outline });
  const centres = [...sites];
  for (let i = 0; i < COUNT; i++) centres.push([W + rnd() * (E - W), S + rnd() * (N - S)]); // anywhere
  for (let i = 0; i < COUNT; i++) { const v = ring[Math.floor(rnd() * ring.length)]; centres.push([v[0] + (rnd() - 0.5) * 0.4, v[1] + (rnd() - 0.5) * 0.4]); } // near the edge
  for (const c of centres) for (const km of KM) {
    const b = boxAt(c, km);
    let t = performance.now(); const a = old(outline, b); tOld += performance.now() - t;
    t = performance.now(); const z = covers(outline, b); tNew += performance.now() - t;
    n++; if (a) inside++;
    if (a !== z) { bad++; if (bad <= 20) console.log(`DISAGREE ${file.split("/").pop()} centre ${c.map((v) => v.toFixed(4))} ${km} km: old ${a}, new ${z}`); }
  }
  console.log(`${file.split("/").pop()}: ${ring.length} outline vertices`);
}
console.log(`${n} boxes (${inside} inside by the old test), ${bad} disagree; old ${(tOld / n).toFixed(2)} ms a box, new ${(tNew / n).toFixed(3)} ms a box`);
process.exit(bad ? 1 : 0);
