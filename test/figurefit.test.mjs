// Placing a map figure (V1, 24 Dec 2026): the arithmetic against OpenCV, numpy, SciPy and PROJ, and the whole fit on a
// made-up figure whose place is known. Real figures are third parties' and private: they're scored in tobler-skills
// (eval/figures), never here.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blur, boxMean, lab, shrink } from "../js/pixels.js";
import { nelderMead, numpyRandom, toPlane } from "../js/figurematch.js";
import { gridLines, toGrid } from "../js/figureread.js";
import { decide, judged, LEFT_OUT, LIMITS, passMark, positionFrom, RULE_VERSION } from "../js/figurerule.js";
import { lonLatOf, movement, overFrame, placeFigure } from "../js/figurefit.js";
import { kindsFor, metresAbout, readGround } from "../js/figureground.js";
import { gridFromFit, gridToWgs84, settle, startFigure } from "../js/figureplace.js";
import { createEpsgTools } from "../js/epsgtools.js";
import { distanceKm } from "../js/measure.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const near = (a, b, tol, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not ${b} ± ${tol}`);
const how = { grids: JSON.parse(readFileSync(new URL("../catalogue/grids.json", import.meta.url))), geodesy: createEpsgTools({ epsg: null, transformationChoice: () => "choose" }, () => null).fileGeodesy };

await test("blur, box average and Lab give what OpenCV gives", () => {
  const F = JSON.parse(readFileSync(new URL("fixtures/figure-opencv.json", import.meta.url))), src = Float32Array.from(F.src.flat()), b = blur(src, 12, 9, 1.3), m = boxMean(src, 12, 9, 5);
  for (const [i, y] of [0, 4, 8].entries()) F.gauss13[i].forEach((v, x) => near(b[y * 12 + x], v, 0.002, `blur ${x},${y}`));
  for (const [i, y] of [0, 8].entries()) F.box5[i].forEach((v, x) => near(m[y * 12 + x], v, 0.002, `box ${x},${y}`));
  for (const [rgb, want] of F.lab) lab({ w: 1, d: [...rgb, 255] }, [0, 0, 1, 1]).forEach((c, i) => near(c[0], want[i], 1, `Lab of ${rgb}`));
});

await test("random halves are numpy's, and the downhill simplex is SciPy's, so the trial's limits carry over", () => {
  const r = numpyRandom(1);
  assert.deepEqual(r.permutation(5), [4, 0, 1, 2, 3]);
  assert.deepEqual(r.permutation(17), [1, 10, 6, 16, 7, 11, 12, 13, 15, 2, 3, 4, 5, 8, 0, 9, 14]);
  const m = nelderMead(([a, b, c, d]) => (a - 1) ** 2 + 3 * (b + a) ** 2 + (c - d) ** 2 + (d - 0.3) ** 4, [[0, 0, 0, 0], [2, 0, 0, 0], [0, 2, 0, 0], [0, 0, 2, 0], [0, 0, 0, 2]].map((v) => v.map((x) => x - 0.4)));
  [1.00026715, -1.00021475, 0.33628659, 0.33641748].forEach((v, i) => near(m.x[i], v, 1e-7));
});

await test("the refusal rule is version 1, with the limits Rob fixed on 24 Dec 2026", () => {
  // These don't move to suit a figure. A change here needs Rob's yes, a new version, and a new held-back set.
  assert.equal(RULE_VERSION, "1 (24 Dec 2026)");
  assert.deepEqual({ ...LIMITS }, { rough: 1.2, fine: 1.45, steady: 3, halves: 0.3 });
  assert.deepEqual([1250, 10000, 24000].map(passMark), [5, 5, 12]);
  const good = { coarse: [0.3, 0.1], fine: [1, 0.4], spread_m: 2, halves: { left: [1, 90], right: [0.6, 90], top: [0.8, 90], bottom: null } };
  const d = decide(good, 10000);
  assert.ok(d.accept); near(d.claimed_m, 9, 1e-9);
  assert.match(decide({ ...good, coarse: [0.3, 0.26] }, 10000).why.join(), /another place/);
  assert.match(decide({ ...good, spread_m: 16 }, 10000).why.join(), /moves too much/);
  assert.match(decide({ ...good, halves: { left: [1, 90], right: [0.2, 90] } }, 10000).why.join(), /two maps/);
  assert.match(decide({ ...good, halves: { left: [1, 90], right: null } }, 10000).why.join(), /too little/);
  for (const k of ["coarse", "fine", "spread_m", "halves"]) assert.ok(!decide({ ...good, [k]: null }, 10000).accept, `accepted with no ${k}`);
  assert.ok(!decide(good, null).accept, "accepted with no scale to judge it by");
  assert.deepEqual(d.failed, []); const two = decide({ ...good, coarse: [0.3, 0.26], fine: [1, 0.9] }, 10000);
  assert.deepEqual([two.failed, two.why.length], [["rough", "fine"], 1], "two tests share one reason: the count is of tests");
  assert.match(decide({ ...good, spread_m: null }, 10000).why.join(), /too little to match to check how good/, "it never moved: it couldn't be fitted again");
  assert.deepEqual([positionFrom(4.9, 10000).from, positionFrom(5.1, 10000).from, positionFrom(null, 10000).from], ["grid", "match", "match"]);
});

// ---- a made-up place near Linlithgow: crooked roads and streams, and a figure drawn of part of it.
// As many as a real map has: on a nearly blank page (six lines) the fit, here and in the Python, drifts by 1 to 2% in scale
const START = [-3.602, 55.977], { fwd, inv } = metresAbout(START);
const wobble = numpyRandom(7), rnd = () => wobble.permutation(1000)[0] / 1000;
const ROADS = Array.from({ length: 70 }, () => { let x = -2600 + 5200 * rnd(), y = -2600 + 5200 * rnd(), a = rnd() * 6.3; return Array.from({ length: 14 }, () => { a += (rnd() - 0.5) * 1.1; x += 330 * Math.cos(a); y += 330 * Math.sin(a); return [x, y]; }); });
const elements = ROADS.map((r, i) => ({ type: "way", id: i, tags: i % 5 ? { highway: "tertiary" } : { waterway: "stream" }, geojson: { type: "LineString", coordinates: r.map(inv) } }));
const answer = (over = {}) => async (kinds) => ({ elements: elements.filter((e) => (kinds[0] === "watercourse") === !!e.tags.waterway), kinds, release: "2026-12-01", data_as_of: "2026-11-30", capped: false, ...over });
const TRUE = [2.45, 0.02, 160, -210]; // metres a pixel, turn, and where the middle of the map is
const W = 900, H = 640, FR = [30, 30, 870, 610], MID = [450, 320];
function draw(lines, { fit = TRUE, colour = [90, 90, 90] } = {}, im = { w: W, h: H, d: new Uint8ClampedArray(W * H * 4).fill(255) }) {
  const [m, th, e, n] = fit, at = ([x, y]) => { const u = x - e, v = y - n; return [MID[0] + (u * Math.cos(th) + v * Math.sin(th)) / m, MID[1] - (-u * Math.sin(th) + v * Math.cos(th)) / m]; };
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const [x0, y0] = at(l[i - 1]), [x1, y1] = at(l[i]), k = Math.ceil(2 * Math.hypot(x1 - x0, y1 - y0));
    for (let t = 0; t <= k; t++) { const x = Math.round(x0 + ((x1 - x0) * t) / k), y = Math.round(y0 + ((y1 - y0) * t) / k); for (const [i, j] of [[0, 0], [1, 0], [0, 1]]) if (x + i > FR[0] && x + i < FR[2] && y + j > FR[1] && y + j < FR[3]) im.d.set(colour, ((y + j) * W + x + i) * 4); }
  }
  return im;
}
const job = { printed: { scale: 25000, dpi: 254 }, start: START, near: true, market: "uk", frame: FR };
let good = null;

await test("a made-up figure lands within a pixel of where it was drawn, though its printed scale is 2% out, and is accepted", async () => {
  const steps = [];
  good = await placeFigure({ ...job, im: draw(ROADS), read: answer(), onProgress: (p) => steps.push(p.share) });
  assert.ok(good.fit, good.refused);
  const pts = overFrame(good), got = lonLatOf(good, pts), off = pts.map((p, i) => distanceKm(got[i], inv(toPlane(TRUE, p, MID))) * 1000);
  assert.ok(Math.max(...off) < 2.45, `up to ${Math.max(...off).toFixed(1)} m out; a pixel is 2.45 m`);
  const s = await settle(good, { scale: 24500, ...how });
  assert.ok(s.accept, s.why.join("; "));
  assert.ok(Math.max(...off) < s.claimed_m && s.position_from === "match" && s.grid_says === "none found");
  near(s.spread_m, movement(good, pts), 1e-9);
  assert.equal(good.evidence.osm.release, "2026-12-01"); assert.match(good.evidence.osm.licence, /ODbL/);
  assert.ok(steps.every((v, i) => !i || v >= steps[i - 1]) && steps.at(-1) === 1, "progress goes one way");
});

await test("the same roads mirrored are refused", async () => {
  const r = await placeFigure({ ...job, im: draw(ROADS.map((l) => l.map(([x, y]) => [320 - x, y]))), read: answer() });
  if (r.fit) assert.ok(!(await settle(r, { scale: 24500, ...how })).accept, "a mirror image was accepted");
});

await test("where the ground can't be read, it says so, and never that nothing matches", async () => {
  const im = draw(ROADS.slice(0, 2)), why = async (read) => (await placeFigure({ ...job, im, read })).refused;
  assert.match(await why(async () => null), /outside Tobler's copy/);
  assert.match(await why(async () => { throw new Error("timed out after 20 s"); }), /timed out.*wasn't matched/);
  assert.match(await why(answer({ capped: true })), /too much roads|too much/);
  assert.match(await why(answer({ elements: [] })), /no roads, water or buildings here/);
  assert.match((await placeFigure({ ...job, printed: {}, im, read: answer() })).refused, /no scale/);
  // a kind whose file the copy lacks is named, and the rest is still used
  const g = await readGround({ start: START, half_m: 2000, kinds: kindsFor(25000), market: "au", read: async (k) => ({ ...(await answer()(k)), kinds: k.filter((x) => x !== "minor road") }) });
  assert.deepEqual(g.missing, ["minor road"]); assert.ok(g.lines.length);
  assert.deepEqual([kindsFor(1250).length, kindsFor(10000).length, kindsFor(null).length], [3, 2, 2]);
});

await test("National Grid positions reach WGS 84 as PROJ's OSTN15 takes them, through the registry, and back", async () => {
  const { lonlat, operation } = await gridToWgs84([[300000, 677000], [305000, 672000]], 27700, how);
  const want = JSON.parse(readFileSync(new URL("fixtures/figure-opencv.json", import.meta.url))).osgb;
  lonlat.forEach((p, i) => assert.ok(distanceKm(p, want[i]) * 1e6 < 5, `${p} is ${distanceKm(p, want[i]) * 1e6} mm from PROJ's`));
  assert.equal(operation.source_crs.code, 4277);
  const s0 = await gridFromFit(good, 27700, how), pts = overFrame(good, 3), back = (await gridToWgs84(pts.map((p) => toGrid(s0, p)), 27700, how)).lonlat;
  lonLatOf(good, pts).forEach((p, i) => assert.ok(distanceKm(p, back[i]) * 1000 < 0.05, "the match said in the grid is somewhere else"));
  await assert.rejects(gridToWgs84([[0, 0]], 999999, how), /isn't a grid Tobler reads/);
});

await test("a printed grid is found, sets the position where it agrees, and doesn't where it doesn't", async () => {
  const s0 = await gridFromFit(good, 27700, how), k = s0[0] ** 2 + s0[1] ** 2, blank = { w: W, h: H, d: new Uint8ClampedArray(W * H * 4).fill(255) };
  const page = (e, n) => { const u = e - s0[2], v = n - s0[3]; return [(s0[0] * u + s0[1] * v) / k, (s0[1] * u - s0[0] * v) / k]; };
  const grid = (dx) => { const im = { ...blank, d: blank.d.slice() }; for (let i = 0; i < 60; i++) for (const a of [0, 1]) for (let t = 0; t < 30000; t += 0.4) { const e = a ? 290000 + t : 290000 + i * 500, n = a ? 660000 + i * 500 : 660000 + t, [x, y] = page(e, n), X = Math.round(x + dx), Y = Math.round(y); if (X > FR[0] && X < FR[2] && Y > FR[1] && Y < FR[3]) im.d.set([60, 160, 230], (Y * W + X) * 4); } return gridLines(im, FR, s0, 500); };
  const on = grid(0), off = grid(8);
  assert.ok(on && on.lines >= 4 && on.rms_m < 2, JSON.stringify(on));
  const a = await settle(good, { grid: on, code: 27700, scale: 24500, ...how }), b = await settle(good, { grid: off, code: 27700, scale: 24500, ...how });
  assert.deepEqual([a.position_from, a.grid_says], ["grid", "agrees"]); assert.ok(a.grid.to_match_mean_m < 2 && a.grid.operation.source_crs.code === 4277);
  assert.deepEqual([b.position_from, b.grid_says], ["match", "disagrees"]); near(b.grid.to_match_mean_m, 8 * 2.45, 2.5);
  assert.equal(gridLines(blank, FR, s0), null);
});

// A plan of homes not built yet (F182, 31 Dec): its houses fit an estate that's built next door, its roads fit the ground.
const box = (x, y, a) => [[-15, -9], [15, -9], [15, 9], [-15, 9], [-15, -9]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]);
const ESTATE = Array.from({ length: 330 }, () => box(-900 + 1800 * rnd(), -600 + 1200 * rnd(), rnd() * 3)), AWAY = [310, 420];
const estate = (dx, dy) => ESTATE.map((b, i) => ({ type: "way", id: `b${i}`, tags: { building: "house" }, geojson: { type: "Polygon", coordinates: [b.map(([x, y]) => inv([x + dx, y + dy]))] } }));
const town = (homes) => async (kinds) => (kinds[0] === "building" ? { ...(await answer()(kinds)), elements: homes } : answer()(kinds));
const plan = { ...job, near: false, kinds: ["roads", "water", "buildings"] };
const offBy = (r) => { const pts = overFrame(r); return Math.max(...lonLatOf(r, pts).map((p, i) => distanceKm(p, inv(toPlane(TRUE, pts[i], MID))) * 1000)); };

await test("a plan whose new houses fit the estate next door is tried again without buildings, lands right, and is still asked about", async () => {
  const im = () => draw(ESTATE, {}, draw(ROADS, { colour: [205, 205, 205] })), shares = [];
  const r = await placeFigure({ ...plan, im: im(), read: town(estate(...AWAY)), onProgress: (p) => shares.push(p.share) }), e = r.evidence.second_try;
  assert.ok(e?.used, JSON.stringify(e)); assert.ok(e.first.failed.length > e.second.failed.length);
  assert.ok(offBy(r) < 6, `${offBy(r).toFixed(1)} m out`); assert.ok(shares.every((v, i) => !i || v >= shares[i - 1]) && shares.at(-1) === 1);
  const v = await settle(r, { scale: 5000, ...how });
  assert.ok(!v.accept && v.why.includes(LEFT_OUT), "a second try is never certain");
});
await test("a plan that fits with its buildings gets no second try, and nor does a map matched without them", async () => {
  const r = await placeFigure({ ...plan, im: draw(ESTATE, {}, draw(ROADS)), read: town(estate(0, 0)) });
  assert.equal(r.evidence.second_try, undefined); assert.ok(offBy(r) < 6); assert.ok((await settle(r, { scale: 5000, ...how })).accept);
  const m = await placeFigure({ ...job, im: draw(ROADS.map((l) => l.map(([x, y]) => [320 - x, y]))), read: answer() });
  assert.equal(m.evidence.second_try, undefined);
});
await test("a second try only ever adds a doubt: the rule's own verdict and count are unchanged", () => {
  const ev = { coarse: [0.3, 0.1], fine: [1, 0.4], spread_m: 2, halves: { left: [1, 90], right: [0.6, 90] } };
  assert.deepEqual(judged(ev, 1250), decide(ev, 1250)); assert.deepEqual(judged({ ...ev, second_try: { used: false } }, 1250), decide(ev, 1250));
  const v = judged({ ...ev, second_try: { used: true } }, 1250);
  assert.deepEqual([v.accept, v.failed, v.why], [false, [], [LEFT_OUT]]);
});

await test("a big picture is shrunk by averaging, and a small one left alone", () => {
  const im = { w: 4, h: 2, d: Uint8ClampedArray.from([0, 100, 200, 100, 0, 100, 200, 100].flatMap((v) => [v, v, v, 255])) };
  assert.deepEqual([...shrink(im, 0.5).d].filter((_, i) => i % 4 === 0), [50, 150]);
  assert.equal(shrink(im, 1), im);
});
await test("a figure's worker answers each question asked of it, two at once and out of order, and stopping it leaves nothing waiting", async () => {
  const was = globalThis.Worker;
  // Answers a place slowly and the rest at once, as js/figureworker.js can (a place waits on OpenStreetMap).
  globalThis.Worker = class {
    postMessage(m) {
      const say = (a, ms) => setTimeout(() => { if (!this.dead) this.onmessage({ data: { ...a, id: m.id } }); }, ms);
      if (m.type === "place") { say({ type: "progress", share: 0.5 }, 5); say({ type: "placed", record: { ok: 1 } }, 40); }
      else if (m.type === "bar") say(m.metres < 0 ? { type: "error", message: "no" } : { type: "bar", bar: m.metres }, 5);
      else say({ type: "traced", trace: "line" }, 1);
    }
    terminate() { this.dead = true; }
  };
  try {
    const w = startFigure(), heard = [];
    const got = await Promise.all([w.place({}, (p) => heard.push(p.share)), w.bar(500), w.bar(250), w.trace([1, 1]), w.bar(-1).catch((e) => e.message)]);
    assert.deepEqual(got, [{ ok: 1 }, 500, 250, "line", "no"]); assert.deepEqual(heard, [0.5]);
    const left = w.place({}); w.stop();
    await assert.rejects(left, /stopped/);
  } finally { globalThis.Worker = was; }
});

console.log(`${passed} tests passed`);
