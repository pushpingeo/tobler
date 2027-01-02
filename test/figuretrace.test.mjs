// Reading a site's line off a figure (V1, 25 Dec 2026): the picture arithmetic against OpenCV, pixel for pixel; made-up pages
// whose answer is known because they're drawn here (tracer_selftest.py's, in tobler-skills eval/figures/runner); a made-up PDF;
// and the clicks that must end with no site. Real figures are private and scored there, against the Python.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { enlarge, labBytes } from "../js/pixels.js";
import { close, disc, drawLine, fillRings, gapDistance, open, outlines, parts, spread, thin, wear } from "../js/strokes.js";
import { areaOf, evenOdd, network, simpler } from "../js/planeshapes.js";
import { fromPicture, LIMITS, middleOfLine, traceOutline } from "../js/figuretrace.js";
import { fromVectors, strokesOf } from "../js/figurevectors.js";
import { bareLength, detailLines, dpiOf, drawnOver, figureOnGround, figurePlace, offerOf, outlineDoubts, pixelAt, pixelSize, saidOf, scalesDiffer, siteOnGround, whatToCheck, whyNoOffer, verdict } from "../js/figuresite.js";
import { lonLatOf, turned } from "../js/figurefit.js";
import { mapped } from "../js/figurepicture.js";
import { figureTrial, FIGURES } from "../js/config.js";
import { siteAccuracy } from "../js/relation.js";
import { fileOriginText } from "../js/fileimport.js";
import { areaKm2 } from "../js/measure.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const near = (a, b, tol, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not ${b} ± ${tol}`);

await test("opening, spreading, distance, parts and outlines are OpenCV's, pixel for pixel; so are the colours", () => {
  const F = JSON.parse(readFileSync(new URL("fixtures/figure-strokes.json", import.meta.url))), { w, h } = F, un = (r) => Uint8Array.from(r.join(""), Number), same = (a, b, what) => assert.deepEqual(Buffer.from(a), Buffer.from(un(b)), what);
  for (const p of F.pictures) {
    const m = un(p.m);
    for (const [k, v] of Object.entries(p.spread)) same(spread(m, w, h, disc(+k)), v, `spread ${k}`);
    for (const [k, v] of Object.entries(p.wear)) same(wear(m, w, h, disc(+k)), v, `wear ${k}`);
    same(open(m, w, h, disc(4)), p.open4, "open"); same(close(m, w, h, disc(3)), p.close3, "close");
    p.distance.flat().forEach((v, i) => near(gapDistance.last?.[i] ?? (gapDistance.last = gapDistance(m, w, h))[i], v, 0.002, "distance")); delete gapDistance.last;
    const order = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
    assert.deepEqual(parts(m, w, h).box.slice(1).sort(order), p.parts);
    const key = (hole, pts) => JSON.stringify([hole, pts]);
    assert.deepEqual(outlines(m, w, h).map((c) => key(c.hole, c.pts)).sort(), p.outlines.map((c) => key(...c)).sort());
  }
  const d = Uint8ClampedArray.from(F.lab.flatMap(([c]) => [...c, 255])), P = labBytes({ w: F.lab.length, h: 1, d });
  assert.ok(F.lab.filter(([, v], i) => v.some((x, c) => x !== P[c][i])).length <= 1, "colours differ from OpenCV's");
});

await test("crossing lines make the right areas: rings, parcels side by side, loose ends, a ring in a ring", () => {
  const sq = (a, b) => [[a, a], [b, a], [b, b], [a, b], [a, a]], n = network([sq(0, 10), sq(5, 15), sq(20, 40), sq(25, 30), [[40, 30], [50, 30]]]);
  assert.deepEqual(n.faces.map((f) => areaOf([f.poly])).sort((a, b) => a - b), [25, 25, 75, 75, 375]);
  assert.equal(n.edges.filter((e) => !e.bounds).length, 1);
  near(areaOf(evenOdd(network([sq(0, 30), sq(5, 25), sq(10, 20)]).faces.map((f) => f.poly))), 900 - 400 + 100, 1e-6);
  near(areaOf(evenOdd([[sq(0, 10)], [[[10, 0], [20, 0], [20, 10], [10, 10], [10, 0]]]])), 200, 1e-6);
});

// ---- made-up pages
const RED = [225, 30, 40], BLUE = [20, 90, 220], BLACK = [40, 40, 40], W = 1000, H = 720, LW = 5;
const SITE = [[150, 150], [550, 130], [650, 350], [500, 550], [210, 500], [125, 320]], HOLE = [[300, 300], [380, 280], [400, 360], [320, 380]], CLICK = [350, 140];
const shoelace = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
function page() { const d = new Uint8ClampedArray(W * H * 4).fill(255); let s = 1; for (let i = 0; i < W * H; i++) { s = (s * 16807) % 2147483647; const v = 230 + (s % 10); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; } const im = { w: W, h: H, d }; line(im, [[30, 30], [960, 30], [960, 690], [30, 690]], [60, 60, 60], 2); return im; }
const paint = (im, m, c) => { for (let i = 0; i < m.length; i++) if (m[i]) for (let k = 0; k < 3; k++) im.d[i * 4 + k] = c[k]; return im; };
function line(im, pts, c, t = LW, shut = true) { const m = new Uint8Array(W * H); pts.forEach((p, i) => { const q = pts[i + 1] || (shut && pts[0]); if (q) drawLine(m, W, H, ...p, ...q, t); }); return paint(im, m, c); }
const fill = (im, pts, c) => paint(im, fillRings(new Uint8Array(W * H), W, H, [pts]), c), box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const site = () => line(line(page(), SITE, RED), HOLE, RED), is = (r, area, what) => { assert.equal(r.outcome, "site", `${what}: ${r.why}`); near(areaOf(r.polygon) / area, 1, 0.01, what); return r; };

await test("a site with a ring inside it: cut out, and the legend's sample and a hairline ignored", () => {
  const im = line(line(site(), box(800, 600, 40, 22), RED), [[250, 100], [260, 200]], BLACK, 1, false), r = is(fromPicture(im, CLICK), shoelace(SITE) - shoelace(HOLE), "site less its hole");
  assert.deepEqual([r.said.pieces, r.said.cut_out], [1, 1]);
  assert.deepEqual(r.polygon.length, 1);
});
await test("a symbol over the line is joined across, and said", () => {
  const m = new Uint8Array(W * H); drawLine(m, W, H, 600, 240, 600, 240, 34);
  const r = is(fromPicture(paint(site(), m, [0, 160, 0]), CLICK), shoelace(SITE) - shoelace(HOLE), "joined"); assert.ok(r.said.joined_hidden_px > 20);
  assert.match(saidOf(r).join("; "), /hidden under other drawing and joined across/);
});
await test("two boundaries that cross: the click chooses, never the code", () => {
  const other = [[100, 250], [450, 75], [750, 250], [450, 625]], im = line(line(page(), SITE, RED), other, BLUE);
  is(fromPicture(im, CLICK), shoelace(SITE), "red"); is(fromPicture(im, [275, 163]), shoelace(other), "blue");
});
await test("a second parcel in the same line is included, and said", () => assert.equal(is(fromPicture(line(line(page(), SITE, RED), [[750, 200], [875, 235], [850, 380], [740, 325]], RED), CLICK), shoelace(SITE) + shoelace([[750, 200], [875, 235], [850, 380], [740, 325]]), "two").said.pieces, 2));
await test("a boundary that runs in and round a loch leaves the loch out", () => {
  const loch = [[350, 280], [430, 260], [450, 320], [380, 350]];
  is(fromPicture(line(line(line(page(), SITE, RED), loch, RED), [[134, 270], [350, 280]], RED, LW, false), CLICK), shoelace(SITE) - shoelace(loch), "loch");
});

await test("no site is offered: a side missing, a line off the page, a filled shape, the legend's sample, bare paper, a dividing line", () => {
  const no = (r, why, what) => { assert.notEqual(r.outcome, "site", what); assert.equal(r.polygon, null, what); assert.match(r.why, why, what); };
  no(fromPicture(fill(site(), box(540, 150, 130, 190), [235, 235, 235]), CLICK), /runs off|doesn't close|too much of the line is hidden/, "a side missing");
  no(fromPicture(line(page(), [[150, 0], [150, 350], [450, 450], [999, 440]], RED, LW, false), [150, 200]), /runs off the map/, "off the page");
  no(fromPicture(fill(page(), box(300, 300, 120, 120), RED), [350, 350]), /filled shape|no line/, "filled");
  no(fromPicture(line(site(), box(800, 600, 40, 22), RED), [820, 600]), /legend/, "legend");
  no(fromPicture(site(), [700, 600]), /./, "bare paper");
  no(fromPicture(site(), [-5, 20]), /off the page/, "off");
  no(fromPicture(site(), [340, 290]), /inside another ring/, "the ring round a cut-out");
  no(fromPicture(fill(site(), box(540, 150, 130, 190), [235, 235, 235]), [340, 290]), /inside another ring/, "the same with the outer line broken");
  is(fromPicture(line(site(), box(30, 30, 930, 660), RED), CLICK), shoelace(SITE) - shoelace(HOLE), "a site whose map's frame is drawn in the same line");
  // line between two areas that would both be called site: a side may have been read wrong (Great North Road, 25 Dec)
  no(fromPicture(line(line(page(), box(200, 200, 400, 250), RED), [[400, 200], [400, 450]], RED, LW, false), [300, 200]), /which side is the site/, "divided");
});

await test("a click that just misses is read from the line's own middle, and never from another line beside it", () => {
  const im = line(line(page(), SITE, RED, 3), [[140, 145], [560, 124]], BLACK, 3, false), missed = [350, 144];
  const at = middleOfLine(im, missed, 4);
  assert.ok(at && im.d[(at[1] * W + at[0]) * 4] > 180 && im.d[(at[1] * W + at[0]) * 4 + 1] < 90, `moved to ${at}, not the red line`);
  assert.equal(middleOfLine(page(), [500, 600], 4), null);
  const plain = line(page(), SITE, RED, 3), first = fromPicture(plain, [350, 144]);
  assert.notEqual(first.outcome, "site");
  const r = traceOutline(plain, [350, 144], { reach: 4 }); is(r, shoelace(SITE), "second try"); assert.ok(r.moved_px > 0);
});

await test("the limits are the Python's, as scored on 25 Dec 2026", () => {
  // Set and scored in tobler-skills eval/figures/runner/tracer.py. One changes there first, is scored, and is then brought here.
  assert.deepEqual({ ...LIMITS }, { colour: 30, thin: 0.55, thick: 1.9, stroke: 8, dash_gap: 8, dash_deg: 25, hidden_gap: 45, facing_deg: 65, facing_sum: 90, seen_gap: 150, seen_support: 0.6, jog_gap: 15, t_join: 8, dangle: 12, dangle_share: 0.2,
    hidden_share: 0.05, seen_share: 0.35, steady_area_pct: 1, steady_edge: 1, wide: 3, band: 3.5, band_long: 3, touch: 0.15, divides: 25, round: 0.33, frame_page: 0.6, ends: 1500, enlarge: 3, enlarged_side: 5200 });
});

// ---- a PDF's own lines
async function pdf(draw) {
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = await import("../js/vendor/pdf-lib.js"), doc = await PDFDocument.create(), p = doc.addPage([500, 360]), red = rgb(225 / 255, 30 / 255, 40 / 255), y = (v) => 360 - v;
  const ring = (pts, o = {}) => p.drawSvgPath(`M${pts.map(([a, b]) => `${a / 2} ${b / 2}`).join("L")}${o.open ? "" : "Z"}`, { x: 0, y: 360, borderColor: o.colour || red, borderWidth: o.width || 2.5, ...(o.dash ? { borderDashArray: o.dash } : {}) });
  draw({ ring, clipTo: (x0, y0, x1, y1) => p.pushOperators(pushGraphicsState(), rectangle(x0 / 2, y(y1 / 2), (x1 - x0) / 2, (y1 - y0) / 2), clip(), endPath()), unclip: () => p.pushOperators(popGraphicsState()), rgb });
  const pdfjs = await import("../js/vendor/pdf.js");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../js/vendor/pdf.worker.js", import.meta.url).href;
  const task = pdfjs.getDocument({ data: await doc.save(), isEvalSupported: false, verbosity: 0 });
  const got = await (await task.promise).getPage(1), S = strokesOf(await got.getOperatorList(), pdfjs.OPS, got.getViewport({ scale: 2 }).transform);
  await task.destroy(); return S;
}
await test("a PDF's own line is the outline, to a hundredth of a pixel, with its ring cut out", async () => {
  const S = await pdf(({ ring }) => { ring(SITE); ring(HOLE); ring([[100, 250], [450, 75], [750, 250]], { colour: { type: "RGB", red: 0, green: 0, blue: 1 } }); }), r = fromVectors(S, CLICK, site());
  assert.equal(r.route, "vectors"); is(r, shoelace(SITE) - shoelace(HOLE), "vectors"); near(areaOf(r.polygon), shoelace(SITE) - shoelace(HOLE), 60);
  near(r.polygon[0][0][0][0] % 1, 0.5, 0.26, "half a pixel off the page's own numbers");
  const inner = fromVectors(S, [340, 290], site()); assert.deepEqual([inner.outcome, inner.polygon], ["refused", null]); assert.match(inner.why, /inside another ring/);
  assert.equal(fromVectors(S, [700, 650], site()), null, "no line there: the picture is read");
  assert.equal(fromVectors(S, CLICK, page()), null, "a line nobody can see isn't used");
});
await test("a PDF's dashed line, a line cut by the map's edge and one that doesn't close give no site", async () => {
  assert.match(fromVectors(await pdf(({ ring }) => ring(SITE, { dash: [6, 4] })), CLICK, site()).why, /dashed/);
  const cut = fromVectors(await pdf(({ ring, clipTo, unclip }) => { clipTo(0, 0, 500, 720); ring(SITE); unclip(); }), CLICK, site());
  assert.deepEqual([cut.outcome, cut.why, cut.polygon], ["open", "the line runs off the map", null]);
  assert.equal(fromVectors(await pdf(({ ring }) => ring(SITE, { open: true })), CLICK, site()).why, "the line doesn't close");
});

// ---- to the ground, and to a place
const START = [-3.6, 55.97], fit = [2, 0, 0, 0], good = { coarse: [3, 1], fine: [3, 1], halves: { a: [1], b: [1] }, osm: { name: "OpenStreetMap, Tobler's copy", release: "2026-12-09", market: "uk", licence: "ODbL 1.0" }, scale_from: "ratio" };
const record = (o = {}) => ({ version: "t", start: START, turn: [[1, 0, 0], [0, 1, 0]], size: [W, H], evidence: good, fit, frame: [30, 30, 960, 690], centre: [495, 360], refits: [[2, 0, 1, 0], [2, 0, -1, 0]], took_ms: {}, ...o });
const trace = { outcome: "site", route: "picture", polygon: [[[...SITE, SITE[0]], [...HOLE, HOLE[0]]]], said: { pieces: 1, cut_out: 1, joined_hidden_px: 0, joined_seen_px: 0, same_line_left_out: 0 } };
await test("the outline reaches the ground with its true size, and becomes a site that says how it was made", async () => {
  const g = await siteOnGround({ record: record(), trace, scale: 10000 });
  assert.ok(g.ok, g.why.join()); near(g.area_km2 * 1e6 / ((shoelace(SITE) - shoelace(HOLE)) * 4), 1, 0.002); near(g.claimed_m, 5 + 2 * g.spread_m, 1);
  // A speck beside the site isn't a second part (F190); two real parcels still are.
  const spot = [[[10, 10], [11, 10], [11, 11], [10, 11], [10, 10]]], small = [[[10, 10], [22, 10], [22, 22], [10, 22], [10, 10]]], two = (extra) => siteOnGround({ record: record(), trace: { ...trace, polygon: [...trace.polygon, extra], said: { ...trace.said, pieces: 2 } }, scale: 10000 });
  const clean = await two(spot), both = await two(small);
  assert.deepEqual([clean.geometry.type, clean.specks, both.geometry.type, both.specks], ["Polygon", 1, "MultiPolygon", undefined]);
  assert.ok(!saidOf({ said: { ...trace.said, pieces: 2 }, polygon: trace.polygon }, clean).some((t) => /pieces/.test(t)));
  assert.match(figurePlace({ file: "a.pdf", page: 1, record: record(), trace, ground: clean }).origin.steps.join(), /left out a speck/);
  const p = figurePlace({ file: "Figure 1.pdf", page: 3, record: record(), trace, ground: g }), o = p.origin;
  assert.equal(p.name, "Figure 1"); assert.equal(o.method, "file"); near(areaKm2(p.feature.geometry), (shoelace(SITE) - shoelace(HOLE)) * 4 / 1e6, 0.002);
  assert.match(o.steps.join(), /1 area inside it cut out/); assert.match(fileOriginText(o), /page 3's map, good to about \d+ m, traced from the figure, not an official boundary/);
  assert.equal(siteAccuracy(o).m, g.claimed_m, "on-the-site tests are held to how good the position is");
  assert.equal(o.figure.matched_to.licence, "ODbL 1.0");
  assert.ok(JSON.stringify(o).length < 3000, "only words and figures are kept: never the picture");
  assert.match(fileOriginText(figurePlace({ file: null, record: record(), trace, ground: g }).origin), /a pasted picture.*the map in it/);
});
await test("no site where the match is weak, the page wasn't matched, or the line is on another map", async () => {
  const why = async (r, t = trace) => { const g = await siteOnGround({ record: r, trace: t, scale: 10000 }); assert.equal(g.ok, false); return g.why.join("; "); };
  assert.match(await why(record({ evidence: { ...good, fine: [1.1, 1] } })), /another place fits nearly as well/);
  assert.match(await why({ refused: "nothing on the figure matches the ground here", evidence: {} }), /nothing on the figure matches/);
  assert.match(await why(record({ frame: [700, 30, 960, 690] })), /isn't on the map that was matched/);
  assert.match(await why(record(), { outcome: "open", why: "the line runs off the map" }), /runs off the map/);
});
await test("a picture is enlarged as OpenCV enlarges it; a line a pixel and a half wide is read that way, and a wide one never is", () => {
  const F = JSON.parse(readFileSync(new URL("fixtures/figure-enlarge.json", import.meta.url))), d = new Uint8ClampedArray(F.w * F.h * 4).fill(255);
  for (let i = 0; i < F.w * F.h; i++) for (let c = 0; c < 3; c++) d[i * 4 + c] = F.rgb[i * 3 + c];
  for (const s of [2, 3]) assert.deepEqual([...enlarge({ w: F.w, h: F.h, d }, s).d].filter((_, i) => i % 4 !== 3), F[s], `times ${s}`);
  // a red line 1.5 pixels wide on a busy ground: each pixel's red is its share of the line
  const w = 420, h = 320, ring = [[60.3, 50.2], [350.7, 80.6], [330.4, 260.9], [110.8, 270.1]], px = new Uint8ClampedArray(w * h * 4).fill(255), dist = (x, y) => Math.min(...ring.map((a, i) => { const b = ring[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); }));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = Math.max(0, Math.min(1, 1.25 - dist(x, y))), g = (x * 7 + y * 13) % 23 < 3 ? 190 : 245; px.set([g + k * (210 - g), g + k * (30 - g), g + k * (40 - g)], (y * w + x) * 4); }
  const im = { w, h, d: px }, r = fromPicture(im, [205, 65]); assert.equal(r.outcome, "refused"); assert.equal(r.polygon, null, "never offered as certain"); assert.match(offerOf(r).doubts.join(), /very thin on this picture/); near(areaOf(r.would) / shoelace(ring), 1, 0.01); near(r.width, r.evidence.line_width_px, 0.01);
  const wide = fromPicture(site(), CLICK); assert.equal(wide.outcome, "site"); assert.equal(wide.evidence.enlarged, undefined);
});
await test("the figure goes on the map before any line is read, and a click on the map finds its pixel", async () => {
  const r = record({ fit: [2, 0.03, 40, -25], refits: [[2, 0.03, 41, -25], [2, 0.03, 39, -25]], turn: [[0.9998, -0.0175, 6], [0.0175, 0.9998, -4]] }), g = await figureOnGround({ record: r, scale: 10000, size: [W, H] });
  assert.ok(g.ok, g.why.join()); assert.equal(g.corners.length, 4);
  for (const [i, p] of [[-0.5, -0.5], [W - 0.5, -0.5], [W - 0.5, H - 0.5], [-0.5, H - 0.5]].entries()) pixelAt(r, g.corners[i]).forEach((v, k) => near(v, p[k], 0.01, "back to the pixel"));
  const doubtful = await figureOnGround({ record: record({ evidence: { ...good, fine: [1.1, 1] } }), scale: 10000, size: [W, H] });
  assert.equal(doubtful.ok, false); assert.equal(doubtful.corners.length, 4, "a doubtful placing can still be looked at"); assert.match(doubtful.why.join(), /another place/);
  assert.equal((await figureOnGround({ record: { refused: "nothing matches", evidence: {} }, size: [W, H] })).corners, null);
});
await test("a figure redrawn for the map puts every cell where its fit says; stretched from four corners the middle is metres out", async () => {
  const big = record({ fit: [12, 0.05, 0, 0], size: [2286, 1594], centre: [1143, 797] }), exact = (m, [px, py], cells) => { // where the drawn picture shows this pixel
    const n = cells + 1, fx = ((px + 0.5) / 2286) * cells, fy = ((py + 0.5) / 1594) * cells, i = Math.min(cells - 1, Math.floor(fx)), j = Math.min(cells - 1, Math.floor(fy)), a = m.nodes[j * n + i], b = m.nodes[j * n + i + 1], c = m.nodes[(j + 1) * n + i], u = fx - i, v = fy - j;
    return [a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]), a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])]; };
  const off = (cells) => { const m = mapped(big, [2286, 1594], cells), [x0, y1] = m.corners[0], [x1, y0] = m.corners[2], T = (l) => Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360)); let worst = 0;
    for (const p of [[1143, 797], [600, 400], [1900, 1300], [333, 1111]]) { const [lon, lat] = lonLatOf(big, turned(big, [p]))[0], q = exact(m, p, cells); worst = Math.max(worst, Math.hypot(q[0] - ((lon - x0) / (x1 - x0)) * m.size[0], q[1] - ((T(y1) - T(lat)) / (T(y1) - T(y0))) * m.size[1])); } return worst; };
  assert.ok(off(1) > 0.8, `one piece: ${off(1)} pixels`); assert.ok(off(12) < 0.1, `twelve: ${off(12)}`);
});
await test("a line on the page's other map is asked about, and the site says what was accepted (the cold read before v5)", async () => {
  const off = record(), [x0, y0, x1] = off.frame, far = { ...trace, polygon: trace.polygon.map((p) => p.map((r) => r.map(([x, y]) => [x + 2 * (x1 - x0), y]))) }, g = await siteOnGround({ record: off, trace: far, scale: 10000 });
  assert.equal(g.on_matched_map, 0); assert.deepEqual(offerOf(far).doubts, []);
  const doubts = outlineDoubts(offerOf(far), g, []); assert.match(doubts.join(), /isn't on the map that was matched/);
  assert.match(figurePlace({ file: "a.png", record: off, trace: far, ground: g, accepted: { placing: [], outline: doubts } }).origin.figure.accepted_by_the_person.outline.join(), /isn't on the map/);
  assert.ok(!outlineDoubts(offerOf(far), { why: ["another place fits nearly as well"] }, ["another place fits nearly as well"]).length, "said once, with the placing");
  const fine = await siteOnGround({ record: record(), trace, scale: 10000 }); assert.deepEqual(outlineDoubts(offerOf(trace), fine, []), []);
});
await test("what a refusal had in hand is offered with its reason, never as certain; line left out is said", async () => {
  assert.deepEqual(offerOf(trace), { polygon: trace.polygon, doubts: [] }); assert.equal(offerOf({ outcome: "open", why: "x", line: [] }), null);
  const unsure = { ...trace, outcome: "refused", polygon: null, would: trace.polygon, why: "which side is the site isn't clear" };
  assert.deepEqual(offerOf(unsure).doubts, ["which side is the site isn't clear"]);
  assert.match(offerOf({ ...trace, evidence: { leads_nowhere_share: 0.096 } }).doubts.join(), /^10% of the line you clicked/); assert.equal(offerOf({ ...trace, evidence: { leads_nowhere_share: 0.01 } }).doubts.length, 0);
  const g = await siteOnGround({ record: record(), trace: unsure, scale: 10000 }); assert.equal(g.ok, false); assert.ok(g.geometry);
  const o = figurePlace({ file: "a.png", record: record(), trace: unsure, ground: g, accepted: { placing: [], outline: g.doubts } }).origin;
  assert.deepEqual(o.figure.accepted_by_the_person, { outline: ["which side is the site isn't clear"] });
  assert.equal(figurePlace({ file: "a.png", record: record(), trace, ground: g }).origin.figure.accepted_by_the_person, undefined);
  const d = drawnOver({ file: "a.png", record: record(), ground: { claimed_m: 24 }, accepted: { placing: ["another place fits nearly as well"] } });
  assert.equal(d.method, "drawn"); assert.equal(siteAccuracy(d).m, 24, "a hand-drawn site is no better than the figure under it"); assert.equal(d.figure.accepted_by_the_person.placing.length, 1);
});
await test("no outline is offered when most of the clicked line isn't in it (F169)", async () => {
  const scrap = { ...trace, outcome: "open", polygon: null, would: trace.polygon, why: "the line runs off the map", evidence: { leads_nowhere_share: 0.85 } };
  assert.equal(offerOf(scrap), null); assert.ok(offerOf({ ...scrap, evidence: { leads_nowhere_share: 0.5 } }), "half of it in is still asked about");
  assert.deepEqual((await siteOnGround({ record: record(), trace: scrap, scale: 10000 })).why, ["the line runs off the map"]);
  assert.equal(offerOf({ ...trace, evidence: { leads_nowhere_share: 0.6 } }), null); assert.match(whyNoOffer({ outcome: "site", why: null }), /closed shape/, "never 'null'");
});
await test("a placing that fails three of the four tests, or that nothing says the accuracy of, isn't offered; two is asked about (F171)", async () => {
  const weak = (evidence, more = {}) => { const r = record(more); return { ...r, evidence: { ...r.evidence, reach_m: 1500, ...evidence } }; }, on = (r) => figureOnGround({ record: r, scale: 10000, size: [1000, 800] }), near2 = { coarse: [1, 0.99], fine: [1, 0.99] };
  const fine = await on(weak({})), two = await on(weak(near2)), three = await on(weak({ ...near2, halves: { left: [1, 90], right: [0.1, 90] } })), none = await on(weak({}, { refits: [] }));
  assert.ok(fine.ok && fine.corners); assert.ok(!two.ok && two.corners?.length === 4 && two.failed.length === 2 && two.claimed_m > 0, "shown, and asked about");
  assert.ok(!three.ok && three.corners === null && three.failed.length === 3); assert.ok(!none.ok && none.corners === null && none.claimed_m === null && none.failed.length === 1);
  assert.equal(whatToCheck(two).doubt, "Not in the right place? Check the scale, and that your place is within about 1.5 km of the middle of the plan's map. That's as far as Tobler looked.");
  assert.match(whatToCheck(three).refused, /nowhere near that place clearly fits\. Check:\n• the scale\. .*left of zero\.\n• the place\. .*within about 1\.5 km/);
  assert.match(whatToCheck(none).refused, /too little to match to check how good/); assert.doesNotMatch(JSON.stringify([whatToCheck(none), whatToCheck({ why: ["x"] })]), /null|undefined|about 0 m/);
});
await test("a figure that matched nothing says how far was looked, but only where the map was read (F180)", async () => {
  const none = (evidence, refused) => figureOnGround({ record: { refused, evidence }, size: [1000, 800] }), osm = { name: "OpenStreetMap, Tobler's copy" };
  assert.match(whatToCheck(await none({ reach_m: 1500, osm }, "nothing on the figure matches the ground here")).refused, /within about 1\.5 km of the middle of the plan's map: that's as far as Tobler looked\.$/);
  for (const r of [await none({ reach_m: 1500, osm: null }, "Tobler's copy of OpenStreetMap couldn't be read, so the figure wasn't matched"), await none({}, "no scale could be read off the figure"), { why: ["something went wrong (x)"] }]) assert.doesNotMatch(whatToCheck(r).refused, /looked|null|undefined/);
});
await test("a bar and a printed scale that can't both be right are told apart; a bare number takes its unit from the printed scale", () => {
  const peterhead = { scale: 20000, dpi: dpiOf({ size: [1191, 842], sheet: "A3" }), bar_m: 1000, barPx: 171 };
  near(scalesDiffer(peterhead).times, 0.83, 0.01); assert.equal(scalesDiffer({ ...peterhead, bar_m: 1200 }), null);
  assert.equal(scalesDiffer({ scale: 12000, dpi: 200, bar_m: 1000, barPx: 632 }), null, "4% is within what the search covers"); assert.equal(scalesDiffer({ bar_m: 500, barPx: 100 }), null);
  assert.deepEqual(bareLength(5, { scale: 100000, dpi: dpiOf({ size: [2128, 1508], sheet: "A3" }), barPx: 267 }), { m: 5000, unit: "km", sure: true });
  assert.deepEqual(bareLength(500), { m: 500, unit: "m", sure: true }); assert.equal(bareLength(10).sure, false);
});
await test("a screenshot with no printed scale is judged at the strictest reading and claims the loosest", () => {
  const settled = { accept: false, why: ["x"], spread_m: 14 }, v = verdict(record({ fit: [2, 0, 0, 0] }), settled, {}), loose = verdict(record({ fit: [2, 0, 0, 0] }), settled, { scale: 15748 });
  assert.equal(v.accept, true); near(v.claimed_m, 7.87 + 28, 0.1); assert.ok(v.claimed_m >= 5 + 28);
  assert.equal(verdict(record(), { accept: false, why: [], spread_m: 16 }, {}).accept, false, "16 m is over three times the 5 m mark"); assert.equal(loose.scale, 15748);
  near(pixelSize({ scale: 10000, dpi: 200 }), 1.27, 1e-9); near(pixelSize({ bar_m: 500, barPx: 250, scale: 1, dpi: 1 }), 2, 1e-9); assert.equal(pixelSize({ scale: 10000 }), null);
  near(dpiOf({ size: [3307, 2339], sheet: "A3" }), 200, 0.1); assert.equal(dpiOf({ size: [3307, 2339], dpi: 150 }), 150);
});
await test("the details to copy hold no coordinates and no picture; the trial is on everywhere from v5, and one switch takes it away", () => {
  const t = detailLines({ kind: "picture", size: [W, H], click: [120.46, 88], printed: { scale: 10000 }, trace, record: record(), ground: { ok: true, claimed_m: 9 }, ms: 1000, agent: "x" }).join("\n");
  assert.match(t, /accepted, good to about 9 m/); assert.match(t, /clicked at pixel 120\.5, 88$/m); assert.doesNotMatch(t, /55\.97|-3\.6\b/);
  assert.equal(FIGURES, "on"); const at = (s) => ["asktobler.com", "www.asktobler.com", "beta.asktobler.com", "localhost"].map((h) => figureTrial(h, s));
  assert.deepEqual(at(), [true, true, true, true]); assert.deepEqual(at("preview"), [false, false, true, true]); assert.deepEqual(at("off"), [false, false, false, false]);
  assert.ok(simpler([[[[0, 0], [5, 0.1], [10, 0], [10, 10], [0, 0]]]], 0.25)[0][0].length === 4);
  assert.ok(thin(fillRings(new Uint8Array(400), 20, 20, [[[2, 8], [17, 8], [17, 12], [2, 12]]]), 20, 20).reduce((a, b) => a + b) < 20);
});
console.log(`${passed} tests passed`);
