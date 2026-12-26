// Units (package C): exact factors in one place, short distances, units as said, the default from the country.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as U from "../js/units.js";

let n = 0;
import * as S from "../js/statement.js";
import * as Rl from "../js/relevance.js";
import * as R from "../js/reach.js";
const ok = (name, fn) => { fn(); n++; console.log(`ok ${name}`); };

ok("every factor is exact, by definition", () => {
  assert.equal(U.M_PER.ft, 0.3048);
  assert.equal(U.M_PER.yd, 0.9144);
  assert.equal(U.M_PER.mi, 1609.344);
  assert.equal(U.M_PER.nmi, 1852);
  assert.equal(U.M2_PER.acre, 4046.8564224);
  assert.equal(U.M2_PER.ha, 10000);
  // The derived ones agree with their parts.
  assert.equal(+(U.M_PER.ft ** 2).toPrecision(12), U.M2_PER.ft2);
  assert.equal(+(43560 * U.M2_PER.ft2).toPrecision(12), U.M2_PER.acre);
  assert.equal(+(U.M_PER.mi ** 2).toPrecision(15), U.M2_PER.mi2);
  assert.equal(U.M_PER.mi, 5280 * U.M_PER.ft);
});

ok("no other file holds a conversion factor", () => {
  const factors = /(?<![\d.])(0\.3048|1\.609344?|1\.852|0\.9144|247\.10?5|2\.4710?5|4046\.8|0\.621\d*|3\.2808\d*|1200\s*\/\s*3937)(?!\d)/;
  const hits = [];
  for (const dir of ["js", "js/ws", "scripts"]) {
    for (const f of readdirSync(dir)) {
      if (!/\.(m?js)$/.test(f) || f === "units.js") continue;
      readFileSync(`${dir}/${f}`, "utf8").split("\n").forEach((line, i) => { if (factors.test(line)) hits.push(`${dir}/${f}:${i + 1}`); });
    }
  }
  assert.deepEqual(hits, []);
});

ok("no other file rounds a distance to metres or kilometres its own way (F157)", () => {
  // km < 1 ? `${… * 1000} m`, or a short distance lifted before it's written (the desk report's page did: 3 m read "10 m")
  const own = /<\s*1\s*\?\s*`\$\{[^`]*\* ?1000[^`]*\}\s*m`/, lifts = /dist\([^)]*<\s*0?\.\d+[^)]*\?/, hits = [];
  for (const dir of ["js", "js/ws", "js/run", "js/workflows", "mcp"]) for (const f of readdirSync(dir)) {
    if (!/\.(m?js)$/.test(f) || f === "units.js" || /^app-/.test(f)) continue;
    readFileSync(`${dir}/${f}`, "utf8").split("\n").forEach((line, i) => { if (own.test(line) || lifts.test(line)) hits.push(`${dir}/${f}:${i + 1}`); });
  }
  assert.deepEqual(hits, []);
});

ok("no other file rounds an area its own way (Rob, 26 Dec)", () => {
  // a rounded figure, or a record's value as it stands, written straight in front of an area's unit
  const own = /(Math\.round\([^`]*|toFixed\(\d\)|toLocaleString\([^`]*\)|\bround\([^`]*|_km2|_ha|\.ha)\}\s*(km²|ha\b|m²)/, hits = [];
  const FINE = [/seavalues\.js.*h\/km²/, /square of \$\{round\(area\)\} km² centred there/]; // a size someone set stays as it was set
  for (const dir of ["js", "js/ws", "js/run", "js/workflows", "mcp"]) for (const f of readdirSync(dir)) {
    if (!/\.(m?js)$/.test(f) || ["units.js", "reference.js", "client-check.mjs"].includes(f) || /^app-/.test(f)) continue;
    readFileSync(`${dir}/${f}`, "utf8").split("\n").forEach((line, i) => { if (own.test(line) && !FINE.some((x) => x.test(`${f} ${line}`))) hits.push(`${dir}/${f}:${i + 1}`); });
  }
  assert.deepEqual(hits, []);
});

ok("areas: the card's rule, and no \"10,000 m²\" or \"100 ha\" for what rounds up to the next unit", () => {
  for (const [km2, said] of [[0.00004, "40 m²"], [0.009999, "9,999 m²"], [0.0099999, "1 ha"], [0.0024, "2,400 m²"], [0.0312, "3.1 ha"], [0.4, "40 ha"], [0.9994, "99.9 ha"], [0.9996, "1 km²"], [1.25, "1.25 km²"], [19.63, "19.6 km²"], [268021, "268,021 km²"]]) assert.equal(U.areaMetric(km2), said);
  assert.equal(U.hectares(1234.5, "metric"), "1,235 ha", "the developable area keeps to hectares"); assert.equal(U.hectares(7.4, "metric"), "7.4 ha");
});

ok("a distance someone set is written as it was set, never to the nearest ten (Rob, 26 Dec)", () => {
  for (const [km, said] of [[0.125, "125 m"], [0.333, "333 m"], [0.05, "50 m"], [1, "1 km"], [1.25, "1.25 km"], [1.609, "1.609 km"], [0.9996, "1 km"], [50, "50 km"]]) assert.equal(U.setDist(km, "metric"), said);
  assert.equal(U.setDist(0.125, "nautical"), "125 m"); assert.equal(U.setDist(null, "metric"), "");
  // The record keeps whole metres: feet that fell on one come back round.
  for (const [km, said] of [[0.038, "125 ft"], [0.046, "150 ft"], [0.305, "1,000 ft"], [1.609, "1 mi"]]) assert.equal(U.setDist(km, "imperial"), said);
  assert.equal(U.setBoth(0.038, "imperial"), "125 ft (38 m)");
  // At the far end: what a check line, a flag's line and the change line say for 125 m, with a find measured at 124 m.
  const none = { id: "w", label: "Rivers", answer: "count_by_band", state: "none", count: 0, reach_km: 0.125, bands: [] };
  assert.equal(S.line(S.statementOf(none)), "none found within 125 m");
  assert.equal(S.sampledWords({ dataset: "A layer" }, 0.125, 0.5), "none within 125 m (complete data); from 125 m to 500 m A layer sent only part of what it holds, so that band isn't a clear none");
  U.setUnits("metric");
  assert.equal(Rl.relevanceLine({ class: "in_range", label: "Rivers", distance_km: 0.124, reach_km: 0.125 }, U.dist), "Rivers: 120 m away, within the 125 m range for rivers.");
  assert.equal(R.kmText(0.125), "125 m"); assert.equal(R.bandLabel(0.1, 0.125), "100–125 m");
});

ok("there and back without drift (to 12 significant figures, under a micrometre on 50 km)", () => {
  for (const u of ["metric", "imperial", "nautical"]) {
    U.setUnits(u);
    for (const km of [0, 0.01, 0.04572, 0.25, 1, 1.609344, 5, 12.4, 50]) {
      assert.equal(U.fromDist(U.toDist(km)), km, `${u} ${km} km`);
    }
    for (const km2 of [0.0001, 0.1, 2.58998811034, 30]) assert.equal(U.fromArea(U.toArea(km2)), km2, `${u} ${km2} km²`);
  }
  U.setUnits("imperial");
  assert.equal(U.toDist(1.609344), 1);
  assert.equal(U.fromDist(3), 4.828032);
  U.setUnits("metric");
});

ok("\"150 feet\" becomes 0.04572 km and the record keeps both", () => {
  const p = U.parseLength("150", "feet");
  assert.equal(p.km, 0.04572);
  assert.deepEqual(p.said, { value: 150, unit: "feet" });
  assert.equal(p.unit, "ft");
  assert.equal(U.parseLength(5, "km").km, 5);
  assert.equal(U.parseLength("50", "metres").km, 0.05);
  assert.equal(U.parseLength("1", "mile").km, 1.609344);
  assert.equal(U.parseLength("0.25", "miles").km, 0.402336);
  assert.equal(U.parseLength("2", "nautical miles").km, 3.704);
  assert.equal(U.parseLength("1,000", "ft").km, 0.3048);
  assert.equal(U.parseLength("100", "yards").km, 0.09144);
});

ok("accepted spellings, and anything else is refused, never guessed", () => {
  for (const [u, ws] of Object.entries(U.ACCEPTED_UNITS)) for (const w of ws) assert.equal(U.unitOf(w), u, w);
  for (const w of ["Feet", " MILES ", "Kilometers", "nautical  miles", "Metres."]) assert.ok(U.unitOf(w), w);
  for (const w of ["", "furlongs", "chains", "us survey feet", "cm", "inches", "parsecs"]) assert.equal(U.unitOf(w), null, w);
  assert.equal(U.parseLength("abc", "m"), null);
  assert.equal(U.parseLength(-5, "m"), null);
  assert.equal(U.parseLength(5, "furlongs"), null);
});

ok("short distances: metres under 1 km, feet up to 1,000 ft", () => {
  assert.equal(U.dist(0.25, "metric"), "250 m");
  assert.equal(U.dist(0.04572, "metric"), "46 m");
  assert.equal(U.dist(0.994, "metric"), "990 m");
  assert.equal(U.dist(0.996, "metric"), "1 km");
  assert.equal(U.dist(0.457, "metric"), "460 m"); assert.equal(U.kmMetric(0.457), "460 m"); assert.equal(U.kmMetric(1.25), "1.25 km");
  assert.equal(U.dist(0.996, "nautical"), "0.54 nm");
  assert.equal(U.dist(1, "metric"), "1 km");
  assert.equal(U.dist(12.4, "metric"), "12.4 km");
  assert.equal(U.dist(0.04572, "imperial"), "150 ft");
  assert.equal(U.dist(0.05, "imperial"), "160 ft");
  assert.equal(U.dist(0.3, "imperial"), "980 ft");
  assert.equal(U.dist(0.3048, "imperial"), "1,000 ft");
  assert.equal(U.dist(0.31, "imperial"), "0.19 mi");
  assert.equal(U.ringText(0.402336, "imperial"), "¼ mi");
  assert.equal(U.ringText(0.3048, "imperial"), "1,000 ft");
  assert.equal(U.ringText(31.0686, "imperial"), "19.31 mi".replace("19.31", U.dist(31.0686, "imperial").split(" ")[0]));
  assert.equal(U.dist(1.609344, "imperial"), "1 mi");
  assert.equal(U.dist(0.5, "nautical"), "500 m");
  assert.equal(U.dist(1.852, "nautical"), "1 nm");
  assert.equal(U.dist(null), "");
});

ok("figures for the model carry both, so it never converts", () => {
  assert.equal(U.distBoth(1.609344, "imperial"), "1 mi (1.61 km)");
  assert.equal(U.distBoth(0.05, "imperial"), "160 ft (50 m)");
  assert.equal(U.distBoth(5, "metric"), "5 km");
  U.setUnits("imperial");
  assert.match(U.unitsNote(), /never convert/);
  assert.doesNotMatch(U.unitsNote(), /km in brackets/);
  U.setUnits("metric");
  assert.equal(U.unitsNote(), "");
});

ok("areas: acres under a square mile, exact", () => {
  assert.equal(U.area(U.M2_PER.acre / 1e6, "imperial"), "1 acre");
  assert.equal(U.area(U.M2_PER.mi2 / 1e6, "imperial"), "1 sq mi");
  assert.equal(U.hectares(1, "imperial"), "2.5 acres");
  assert.equal(U.hectares(40.468564224, "imperial"), "100 acres");
  assert.equal(U.hectares(12.34, "metric"), "12.3 ha");
});

ok("a US site defaults to imperial and a Scottish one to metric; the person's choice wins", () => {
  assert.equal(U.unitsFor({ country: "United States of America" }).units, "imperial");
  assert.equal(U.unitsFor({ country: "US" }).units, "imperial");
  assert.equal(U.unitsFor({ country: "United Kingdom" }).units, "metric");
  for (const c of ["Australia", "Netherlands", "GB", "NL", "AU"]) assert.equal(U.unitsFor({ country: c }).units, "metric", c);
  assert.equal(U.unitsFor({}).units, "metric");
  assert.equal(U.unitsFor({ offshore: true }).offer_nautical, true);
  assert.equal(U.unitsFor({ country: "United States of America", chosen: "metric" }).units, "metric");
  assert.equal(U.unitsFor({ country: "United Kingdom", chosen: "imperial" }).units, "imperial");
  assert.equal(U.unitsFor({ country: "United Kingdom", chosen: "nonsense" }).units, "metric");
});

ok("the report says which units it shows", () => {
  assert.match(U.unitsLine("imperial"), /feet and miles/);
  assert.match(U.unitsLine("metric"), /metres and kilometres/);
});

ok("two ladders: metric, and round imperial values (Rob: B everywhere in imperial)", () => {
  for (const u of ["metric", "imperial", "nautical"]) {
    const l = U.ladder(u);
    assert.equal(l.length, 10);
    l.forEach((e, i) => i && assert.ok(e.km > l[i - 1].km, `${u} ordered`));
    assert.ok(l.at(-1).km <= 50, `${u} stops by 50 km`);
  }
  assert.deepEqual(U.ladder("imperial").map((e) => e.km).slice(0, 5), [0.09144, 0.3048, 0.402336, 0.804672, 1.609344]);
  assert.deepEqual(U.ladder("nautical").map((e) => e.km), U.ladder("metric").map((e) => e.km));
  assert.deepEqual(U.ladderBands(5, "imperial").map((b) => b.label), ["0–300 ft", "300–1,000 ft", "1,000 ft–¼ mi", "¼–½ mi", "½–1 mi", "1–2 mi", "2–3.11 mi"]);
  assert.deepEqual(U.ladderBands(1.609344, "imperial").map((b) => b.label), ["0–300 ft", "300–1,000 ft", "1,000 ft–¼ mi", "¼–½ mi", "½–1 mi"]);
  assert.deepEqual(U.ladderBands(2, "metric").map((b) => b.label), ["0–100 m", "100–250 m", "250–500 m", "500 m–1 km", "1–2 km"]);
  assert.deepEqual(U.ladderBands(0.05, "metric").map((b) => b.label), ["0–50 m"]);
  const b = U.ladderBands(2, "imperial");
  assert.equal(b.at(-1).label, "1–1.24 mi");
  assert.equal(b.at(-1).to_km, 2);
});

ok("band words and the last-resort rewrite take metres and ranges", () => {
  assert.equal(U.bandText(0, 0.09144, "imperial"), "0–300 ft");
  assert.equal(U.bandText(0.5, 1, "metric"), "500 m–1 km");
  U.setUnits("imperial");
  assert.equal(U.localise("250 m to 5 km, by check"), "820 ft to 3.11 mi, by check");
  assert.equal(U.localise("1 at 1–2 km"), "1 at 0.62–1.24 mi");
  assert.equal(U.localise("an area of 3 km²"), "an area of 1.16 sq mi");
  assert.equal(U.localise("Natura 2000 and 5 mins"), "Natura 2000 and 5 mins", "not a unit");
  U.setUnits("metric");
});

console.log(`${n} units tests passed`);
