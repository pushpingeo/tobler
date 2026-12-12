// Australia's two datums through Tobler (practice rows gda2020-as-wgs84 and gda94-via-gda2020; Rob, 12 Dec 2026).
// GDA2020 is taken as WGS 84 (EPSG:8450, null) and GDA94 reaches WGS 84 through GDA2020 (EPSG:9688, which carries
// 8048's parameters), so the same ground point given in either datum lands in the same place. Without the rows the
// registry's ranking picks 9690 for GDA2020, which also carries 8048's parameters and puts GDA2020 data at GDA94
// positions, about 1.5 m off. Independent answers: PROJ's own EPSG:8048 (scripts/gda-proj-fixtures.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEpsgTools } from "../js/epsgtools.js";
import { presentationCrs, projectorFor } from "../js/presentation.js";
import { pinnedEpsg } from "../js/epsgsnapshot.js";
import * as R from "../js/reference.js";
import * as M from "../js/measure.js";
import { offline } from "./epsg-offline.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const rows = readFileSync(ROOT + "test/fixtures/gda/proj-8048.csv", "utf8").trim().split("\n").slice(1).map((l) => {
  const [name, lon20, lat20, lon94, lat94, zone, e, n] = l.split(",");
  return { name, p20: [+lon20, +lat20], p94: [+lon94, +lat94], zone: +zone, mga: [+e, +n] };
});
const practice = json("catalogue/geodesy-practice.json");
const withoutAu = { ...practice, rows: practice.rows.filter((r) => !r.id.startsWith("gda")) };
const geo = (rowsOf = practice) => createEpsgTools({ epsg: offline(), transformationChoice: () => "choose", geodesyPractice: async () => rowsOf }, () => null).fileGeodesy;
const toWgs = async (g, source, p) => {
  const pl = await g.plan({ source, lonlat: p, vertices: [p] });
  assert.equal(pl.kind, "apply", `${source}: ${pl.why}`);
  const [[la, lo]] = pl.apply([[p[1], p[0]]]);
  return { at: [lo, la], op: pl.operation };
};
const cm = (a, b) => M.distanceKm(a, b) * 1e5;

await test("the same point in GDA94 and in GDA2020 lands within 2 cm, at the GDA2020 (= WGS 84) position", async () => {
  const g = geo();
  for (const r of rows) {
    const a = await toWgs(g, 4283, r.p94), b = await toWgs(g, 7844, r.p20);
    assert.equal(a.op.code, 9688, r.name); assert.equal(a.op.rule, "practice", r.name);
    assert.equal(b.op.code, 8450, r.name); assert.equal(b.op.rule, "practice", r.name);
    assert.ok(cm(a.at, b.at) < 2, `${r.name}: ${cm(a.at, b.at).toFixed(2)} cm apart`);
    assert.ok(cm(b.at, r.p20) < 0.1, `${r.name}: GDA2020 by a null moves ${cm(b.at, r.p20).toFixed(3)} cm`);
  }
});

await test("without the rows (the registry's ranking alone) the two land about 1.5 m apart, swapped: the fault the rows fix", async () => {
  const g = geo(withoutAu);
  for (const r of rows) {
    const a = await toWgs(g, 4283, r.p94), b = await toWgs(g, 7844, r.p20);
    assert.equal(b.op.code, 9690, r.name); assert.equal(b.op.rule, "ranked", r.name);
    const apart = cm(a.at, b.at) / 100;
    assert.ok(apart > 1.2 && apart < 2.2, `${r.name}: ${apart.toFixed(2)} m`);
  }
});

await test("the MGA presentation CRS is reached by the null and projects a WGS 84 point to PROJ's MGA2020 within 1 cm", async () => {
  const grids = json("catalogue/grids.json");
  const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
  const epsg = pinnedEpsg(null);
  for (const r of rows) {
    const pc = await presentationCrs({ feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: r.p20 } }, ref, grids, epsg });
    assert.equal(pc.code, 7800 + r.zone, r.name);
    assert.deepEqual([pc.operation.code, pc.operation.rule, pc.accuracy_m], [8450, "practice", 3], r.name);
    const P = await projectorFor(pc, { grids, epsg });
    const [e, n] = P.forward(r.p20);
    assert.ok(Math.hypot(e - r.mga[0], n - r.mga[1]) < 0.01, `${r.name}: ${e.toFixed(3)}, ${n.toFixed(3)} against ${r.mga.join(", ")}`);
    const back = P.inverse([e, n]);
    assert.ok(cm(back, r.p20) < 0.1, `${r.name}: round trip ${cm(back, r.p20).toFixed(3)} cm`);
  }
});

console.log(`gda: ${passed} passed`);
