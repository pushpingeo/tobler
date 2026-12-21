// Tests for the workspace's reference lookups and shape operations. Run with: npm test
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";
import * as G from "../js/geometry.js";
import * as M from "../js/measure.js";
import * as R from "../js/reference.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url))));

// ---- geometry ----
await test("square of 3 km² is 3 km² and centred", () => {
  const sq = G.squareAround([1.97, 57.0], 3);
  near(M.areaKm2(sq), 3, 0.01, "area");
  const c = turf.centroid(sq).geometry.coordinates;
  near(M.distanceKm(c, [1.97, 57.0]), 0, 0.01, "centre");
});

await test("square is square on the ground at high latitude", () => {
  const sq = G.squareAround([20, 70], 4);
  const [a, b, c] = sq.geometry.coordinates[0];
  near(M.distanceKm(a, b), M.distanceKm(b, c), 0.01, "sides");
});

await test("rotate keeps area and centre", () => {
  const sq = G.squareAround([-3.6, 56], 2);
  const r = G.rotate(sq, 30);
  near(M.areaKm2(r) * 1e6, M.areaKm2(sq) * 1e6, 1, "area m²");
  assert.match(G.describeChange(sq, r), /reshaped/);
});

await test("resizeTo hits the target area and length", () => {
  const sq = G.squareAround([36.98, -16.84], 3);
  near(M.areaKm2(G.resizeTo(sq, 5)), 5, 0.01, "polygon");
  const ln = turf.lineString([[-2, 57], [0, 58]]);
  near(M.lengthKm(G.resizeTo(ln, 50)), 50, 0.2, "line");
  assert.throws(() => G.resizeTo(turf.point([0, 0]), 2));
});

await test("circleAround by area", () => {
  near(M.areaKm2(G.circleAround([0, 51.5], { areaKm2: 10 })), 10, 0.05, "area");
});

await test("describeChange reports moves, area and vertices", () => {
  const sq = G.squareAround([0, 51.5], 1);
  assert.match(G.describeChange(sq, G.move(sq, 2, 90)), /moved 2 km east/);
  assert.match(G.describeChange(sq, G.resizeTo(sq, 2)), /area 1 → 2 km²/);
  const five = turf.polygon([[...sq.geometry.coordinates[0].slice(0, 4), [0, 51.52], sq.geometry.coordinates[0][0]]]);
  assert.match(G.describeChange(sq, five), /1 vertex added/);
});

await test("local projection round-trips", () => {
  for (const [c, p] of [[[1.97, 57], [2.5, 57.3]], [[-70, -30], [-60, -25]], [[179.5, 10], [-179.5, 10.5]]]) {
    const back = G.fromLocal(G.toLocal(p, c), c);
    near(M.distanceKm(back, p), 0, 1e-6, "km");
    near(Math.hypot(...G.toLocal(p, c)), M.distanceKm(c, p), 1e-6, "distance from centre");
  }
});

await test("a big square keeps its size and shape when rotated", () => {
  const sq = G.squareAround([10, 60], 400 * 400);
  near(M.areaKm2(sq), 160000, 1600, "area within 1%");
  const r = G.rotate(sq, 45);
  near(M.areaKm2(r), M.areaKm2(sq), 1600, "rotated area within 1%");
  const [a, b, c] = r.geometry.coordinates[0];
  near(M.distanceKm(a, b), M.distanceKm(b, c), 2, "sides still equal (km)");
});

await test("resizeTo is exact on a regional shape", () => {
  const sq = G.squareAround([20, 65], 250000);
  near(M.areaKm2(G.resizeTo(sq, 100000)), 100000, 50, "km²");
});

await test("rectangleAround", () => {
  const r = G.rectangleAround([0, 51.5], 4, 1, 90);
  near(M.areaKm2(r), 4, 0.01, "area");
  const [w, s, e, n] = turf.bbox(r);
  assert.ok(M.distanceKm([w, 51.5], [e, 51.5]) < 1.2, "rotated 90°, now narrow east–west");
});

// ---- reference ----
await test("country lookup: on land, offshore", async () => {
  const countries = await ref.get("countries");
  assert.equal(R.countryAt(countries, [-3.6, 55.976])?.name, "United Kingdom");
  assert.equal(R.countryAt(countries, [36.98, -16.84])?.name, "Mozambique");
  assert.equal(R.countryAt(countries, [1.97, 57.0]), null);
});

await test("coast distance: Linlithgow is a few km from the Forth", async () => {
  const d = R.coastDistanceKm(await ref.get("coastline"), [-3.6, 55.976]);
  assert.ok(d > 1 && d < 8, String(d));
});

await test("Jackdaw area: offshore, local scale, far from the coast", async () => {
  const d = await R.describe(ref, G.squareAround([1.97, 57.0], 3));
  assert.equal(d.scale, "local");
  assert.equal(d.offshore, true);
  assert.ok(d.coast_km > 150, String(d.coast_km));
  assert.match(R.summaryLine(d), /^3 km², offshore/);
});

await test("scale from size", () => {
  assert.equal(R.deduceScale(turf.point([0, 0])), "local");
  assert.equal(R.deduceScale(G.squareAround([0, 10], 400 * 400)), "regional");
  assert.equal(R.deduceScale(turf.bboxPolygon([32, -26, 40, -11])), "global");
});

await test("a shape across a border names both countries", async () => {
  const d = await R.describe(ref, turf.lineString([[7.55, 47.45], [7.7, 47.7]])); // Basel to Lörrach
  assert.ok(d.countries.includes("Switzerland") && d.countries.includes("Germany"), d.countries.join());
});

await test("a country only clipped at an area's edge is 'touching', not 'across' (Miri Division, 18 Nov)", async () => {
  const countries = await ref.get("countries");
  const brunei = countries.features.find((f) => f.properties.name === "Brunei");
  const [w, s, e] = turf.bbox(brunei);
  const edge = turf.bboxPolygon([w - 0.3, s - 0.6, e - 0.2, s + 0.03]); // Sarawak, poking 3 km into Brunei's southern tip
  const d = await R.describe(ref, edge);
  assert.deepEqual(d.countries, ["Malaysia"], d.countries.join());
  assert.ok(d.touches_at_edge?.includes("Brunei"), JSON.stringify(d.touches_at_edge));
  assert.match(R.summaryLine(d), /in Malaysia, touching Brunei at its edge/);
  const across = turf.bboxPolygon([w - 0.3, s - 0.3, e + 0.3, s + 0.6]); // a real share of both
  const d2 = await R.describe(ref, across);
  assert.ok(d2.countries.includes("Brunei") && d2.countries.includes("Malaysia") && !d2.touches_at_edge?.includes("Brunei"), d2.countries.join());
});

await test("welcome examples: one described place and one by coordinates, never the place shown last, none about oil and gas", async () => {
  const { pickStarts } = await import("../js/examples.js");
  const EXAMPLES = JSON.parse(readFileSync(new URL("../catalogue/industries/energy.json", import.meta.url))).examples;
  const places = [...EXAMPLES.local, ...EXAMPLES.regional, ...(EXAMPLES.global || [])];
  const first = pickStarts(EXAMPLES, () => 0), last = pickStarts(EXAMPLES, () => 0.999);
  assert.deepEqual(first, { place: places[0], coordinates: EXAMPLES.coordinates[0] });
  assert.deepEqual(last, { place: places.at(-1), coordinates: EXAMPLES.coordinates.at(-1) });
  // A reload never shows the described place it showed last time, wherever the dice land.
  for (const p of places) for (const r of [0, 0.5, 0.999]) assert.notEqual(pickStarts(EXAMPLES, () => r, p).place, p);
  assert.equal(pickStarts({ local: ["only"] }, () => 0, "only").place, "only"); // unless it is the only one
  assert.deepEqual(pickStarts({}), { place: null, coordinates: null });
  // Each coordinates example holds coordinates that code reads (js/coords.js), so the analyst is handed a position.
  const { coordinateNote } = await import("../js/coords.js");
  for (const e of EXAMPLES.coordinates) assert.ok(coordinateNote(e), e);
  assert.ok(!Object.values(EXAMPLES).flat().some((e) => /oil|gas|platform|block \d|mine|pipeline/i.test(e)));
  // None leaves the analyst asking where (2 Dec: "on the edge of" a town did, five times in six in the logs).
  assert.ok(!places.some((e) => /on the edge of/i.test(e)));
});

// ---- the map rule (CLAUDE.md, "The map engine is behind ws/map.js"; fault 23) ----
await test("MapLibre and Terra Draw are reached only from ws/map.js and the drawing functions of ws/places.js", () => {
  const dir = new URL("../js/ws/", import.meta.url);
  const files = [...readdirSync(dir).filter((n) => n.endsWith(".js")).map((n) => `ws/${n}`), "workspace.js"];
  const src = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), "utf8");
  // The engines themselves: their globals and their vendored modules.
  const ENGINE = /\bmaplibregl\b|\bTerraDraw\w*\b|vendor\/(maplibre-gl|draw)\.js/;
  // The service panel's own small map is a second MapLibre map (decisions.md, "Step 5": left as is, listed there).
  const ENGINE_OK = { "ws/map.js": true, "ws/servicepanel.js": "the service panel's second map (Step 5 inventory)" };
  for (const f of files) if (!ENGINE_OK[f]) assert.ok(!ENGINE.test(src(f)), `${f} reaches MapLibre or Terra Draw; ask ws/map.js in Tobler's terms`);
  assert.ok(!/\bTerraDraw/.test(src("ws/servicepanel.js")), "the service panel may build its own MapLibre map, never reach Terra Draw");
  // Terra Draw through W.draw: ws/map.js (which makes it), ws/state.js (which holds it) and the drawing functions below.
  const DRAWING = new Set(["drawReady", "addShape", "featureOf", "inDraw", "park", "setShapeColour", "setMode", "showHint",
    "startAdjust", "endAdjust", "onSelect", "removePlace", "applyGeometry", "initPlaces"]);
  for (const f of files) {
    if (f === "ws/map.js" || f === "ws/state.js") continue;
    let fn = null;
    src(f).split("\n").forEach((line, i) => {
      const m = line.match(/^(?:export\s+)?(?:async\s+)?(?:function\s+([\w$]+)|const\s+([\w$]+)\s*=)/);
      if (m) fn = m[1] || m[2];
      if (/^\s*\/\//.test(line) || !/\bW\.draw\b/.test(line)) return;
      assert.ok(f === "ws/places.js" && DRAWING.has(fn), `${f}:${i + 1} reaches Terra Draw (W.draw) in ${fn || "top-level code"}; only ws/places.js's drawing functions may`);
    });
  }
});

// ---- the page's state (H30, 21 Dec; claude/state-review-2026-12-21.md; the rules at the head of the block in ws/state.js) ----
const wsFiles = () => [...readdirSync(new URL("../js/ws/", import.meta.url)).filter((n) => n.endsWith(".js")).map((n) => `ws/${n}`), "workspace.js"];
const wsSrc = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), "utf8");

await test("the site in focus and the run on the map are assigned only in ws/state.js", () => {
  // Any assignment (=, ??=, ||=, +=…), never a comparison: W.focusName = x, but not W.focusName === x or !== x.
  const ASSIGN = /\bW\s*\.\s*(focusName|shownRun)\s*(?:[-+*/%&|^]|\?\?|\|\||&&)?=(?!=)/;
  const BRACKET = /\bW\s*\[\s*["'`](focusName|shownRun)["'`]\s*\]/; // W["focusName"]: no reason to write it that way
  const SPREAD = /Object\.assign\(\s*W\b/;
  for (const f of wsFiles()) {
    if (f === "ws/state.js") continue;
    wsSrc(f).split("\n").forEach((line, i) => {
      if (/^\s*\/\//.test(line)) return;
      const m = line.match(ASSIGN) || line.match(BRACKET);
      assert.ok(!m, `${f}:${i + 1} writes W.${m?.[1]} itself; call ${m?.[1] === "shownRun" ? "setShownRun" : "setFocus"} in ws/state.js, which also asks for the repaint`);
      assert.ok(!SPREAD.test(line), `${f}:${i + 1} writes W's fields with Object.assign; set each by name`);
    });
  }
  // The checker is proved on broken lines (lessons: feed it broken outputs).
  for (const bad of ["W.focusName = p.name;", "  W.shownRun=null;", "W.focusName ??= x", "W . shownRun ||= k"]) assert.ok(ASSIGN.test(bad), bad);
  for (const fine of ["if (W.focusName === was) setFocus(p.name);", "W.shownRun !== key", "const a = W.shownRun == null"]) assert.ok(!ASSIGN.test(fine), fine);
  // In state.js itself: one assignment each, inside its setter.
  const state = wsSrc("ws/state.js");
  for (const [field, setter] of [["focusName", "setFocus"], ["shownRun", "setShownRun"]]) {
    const body = state.match(new RegExp(`export function ${setter}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`))?.[1] || "";
    const all = state.split("\n").filter((l) => !/^\s*\/\//.test(l) && new RegExp(`\\bW\\.${field}\\s*=(?!=)`).test(l));
    assert.equal(all.length, 1, `W.${field} is assigned ${all.length} times in ws/state.js`);
    assert.ok(body.includes(all[0].trim()), `W.${field} is assigned outside ${setter}`);
    assert.match(body, /changed\(/, `${setter} must announce the change`);
  }
});

// The block itself, run on a W of its own: ws/state.js can't be imported in Node (the page's modules import each other
// and some need a browser), so its "one way to say this changed" section is cut out by its headings and run as written.
function stateBlock(W) {
  const state = wsSrc("ws/state.js");
  const from = state.indexOf('// ---- one way to say "this changed"');
  const to = state.indexOf("\n// ---- ", from + 10);
  assert.ok(from > 0 && to > from, "the H30 block's headings in ws/state.js have moved; this test cuts the block out by them");
  const code = state.slice(from, to).replace(/^export /gm, "");
  assert.ok(!/\bimport\b|\bdocument\b|\bwindow\b/.test(code.replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, "")), "the block should need only W and queueMicrotask");
  return new Function("W", `${code}\nreturn { onRepaint, changed, repaint, setFocus, setShownRun };`)(W);
}
const tick = () => new Promise((r) => setTimeout(r, 0));

await test("two changes in one tick give one repaint, in the fixed order", async () => {
  const W = { focusName: null, shownRun: null };
  const S = stateBlock(W);
  const calls = [];
  // Registered out of order on purpose: the order is the block's, not the order parts start in.
  S.onRepaint("save", () => calls.push("save"));
  S.onRepaint("tree", (why) => calls.push(`tree:${[...why].sort()}`));
  S.onRepaint("chips", () => calls.push("chips"));
  S.onRepaint("set", () => calls.push("set"));
  S.onRepaint("tabs", () => calls.push("tabs"));
  S.changed("focus"); S.changed("run"); S.changed("focus");
  assert.deepEqual(calls, [], "a change repaints at the end of the task, not inside the call");
  await tick();
  // The working set's order first, then the paints, and the save last (H30's second step): what's drawn is what's kept.
  const ONCE = ["set", "chips", "tabs", "tree:focus,run", "save"];
  assert.deepEqual(calls, ONCE);
  // The setters: a real change asks once; the same value again asks for nothing.
  calls.length = 0;
  assert.equal(S.setFocus("Site A"), true); assert.equal(S.setShownRun("7:1"), true); assert.equal(S.setFocus("Site A"), false);
  assert.deepEqual([W.focusName, W.shownRun], ["Site A", "7:1"]);
  await tick();
  assert.deepEqual(calls, ONCE);
  calls.length = 0;
  assert.equal(S.setFocus("Site A"), false); assert.equal(S.setShownRun("7:1"), false);
  await tick();
  assert.deepEqual(calls, [], "nothing changed, nothing repainted");
  assert.equal(S.setShownRun(undefined), true); assert.equal(W.shownRun, null, "no run is null, never undefined");
  await tick();
  // A change made after a repaint has run gets a repaint of its own.
  calls.length = 0;
  S.changed("focus"); await tick(); S.changed("focus"); await tick();
  assert.equal(calls.filter((c) => c === "chips").length, 2);
  // A paint that throws doesn't stop the ones after it, and the error isn't swallowed.
  const W2 = { focusName: null, shownRun: null }, S2 = stateBlock(W2), ran = [];
  S2.onRepaint("chips", () => { throw new Error("chips broke"); });
  S2.onRepaint("tree", () => ran.push("tree"));
  S2.onRepaint("save", () => ran.push("save"));
  assert.throws(() => S2.repaint(), /chips broke/);
  assert.deepEqual(ran, ["tree", "save"], "a paint that broke doesn't cost the save");
  assert.throws(() => S2.onRepaint("map", () => {}), /No "map" in the repaint/);
});

await test("a paint joins the repaint in an init function, and nothing on a pointer move asks for one", () => {
  const seen = [];
  for (const f of wsFiles()) {
    let fn = null;
    wsSrc(f).split("\n").forEach((line, i) => {
      const m = line.match(/^(?:export\s+)?(?:async\s+)?(?:function\s+([\w$]+)|const\s+([\w$]+)\s*=)/);
      if (m) fn = m[1] || m[2];
      if (/^\s*\/\//.test(line)) return;
      if (/\bonRepaint\(/.test(line) && !(f === "ws/state.js" && fn === "onRepaint")) {
        assert.match(fn || "", /^init[A-Z]/, `${f}:${i + 1} registers a paint in ${fn || "top-level code"}; it belongs in an init… function (invariant 16)`);
        seen.push(line.match(/onRepaint\("(\w+)"/)?.[1]);
      }
      // A tripwire, not a proof: a move, drag or scroll listener written on one line with changed( or setShownRun(.
      // (setFocus isn't matched: ws/map.js has its own, for findings.) The rule itself is in ws/state.js and CLAUDE.md.
      if (/(pointermove|mousemove|touchmove|drag|wheel|scroll)["'`]/.test(line)) assert.ok(!/\b(changed|setShownRun)\(/.test(line), `${f}:${i + 1} asks for a repaint on a pointer move`);
    });
  }
  assert.deepEqual(seen.sort(), ["chips", "save", "set", "tabs", "tree"], "each step of the repaint is registered once");
});

// ---- a paint only paints (H30's second step, 21 Dec) ------------------------------------------------------------------
// The site header's paint used to put the working set in order and ask for the save, so both depended on someone
// repainting, and every new caller of a paint was a new way to save. Now the repaint does both itself, first and last
// (ws/state.js PAINT_ORDER), and a paint that saves or reorders is a fault.
const fnBody = (src, name) => src.match(new RegExp(`(?:^|\\n)(?:export )?(?:async )?function ${name}\\([^)]*\\) \\{\\n([\\s\\S]*?)\\n\\}`))?.[1] ?? null;
const code = (body) => body.split("\n").filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/ .*$/, "")).join("\n");
// What a paint must never call: the save in any form, the working set's order, a setter, or a new repaint.
const NOT_IN_A_PAINT = /\b(saveSoon|saveAfterRepaint|flushSave|saveBrowser|syncAccount|flushAccount|keepWorkingSet|reconcile|startSet|setFocus|setShownRun|changed)\(/;
const paintFault = (body) => code(body).match(NOT_IN_A_PAINT)?.[1] ?? null;

await test("a paint never saves, reorders the working set or changes state", () => {
  // The paints, as registered: part → the function its init gives to onRepaint.
  const registered = new Map();
  for (const f of wsFiles()) for (const m of wsSrc(f).matchAll(/onRepaint\("(\w+)",\s*([\w$]+)\)/g)) registered.set(m[1], { f, fn: m[2] });
  assert.deepEqual([...registered.keys()].sort(), ["chips", "save", "set", "tabs", "tree"]);
  for (const part of ["chips", "tabs", "tree"]) {
    const { f, fn } = registered.get(part);
    const body = fnBody(wsSrc(f), fn);
    assert.ok(body, `${fn} isn't a plain function in ${f}; this test reads its body`);
    // ws/map.js has its own setFocus (picked-out findings), which a paint may not need either; none calls it today.
    assert.equal(paintFault(body), null, `${fn} (${f}) calls ${paintFault(body)}(): a paint reads and draws. The working set's order and the save are the repaint's own first and last steps (ws/state.js)`);
  }
  // The two steps that aren't paints are where they should be: the order in the working set's file, the save in the
  // projects' file, and the save's conditions in that one function.
  assert.deepEqual(registered.get("set"), { f: "ws/workingset.js", fn: "reconcile" });
  assert.deepEqual(registered.get("save"), { f: "ws/projects.js", fn: "saveAfterRepaint" });
  assert.match(code(fnBody(wsSrc("ws/projects.js"), "saveAfterRepaint")), /if \(signedIn\(\) \|\| places\.size \|\| runs\.size\) saveSoon\(\);/, "signed out, an empty page saves nothing (the resume offer must stay offered); signed in, an emptied page still saves");
  // The checker is proved on broken lines (lessons: feed it broken outputs): the header's paint as it was, and others.
  const was = `  const slot = $("sitetree");
  if (!slot) return;
  reconcile(); // the working set follows the page (js/ws/workingset.js)
  const model = treeModel();
  if (model.length || signedIn()) saveSoon();`;
  assert.equal(paintFault(was), "reconcile");
  assert.equal(paintFault(was.replace("  reconcile(); // the working set follows the page (js/ws/workingset.js)\n", "")), "saveSoon");
  for (const bad of ["  if (signedIn()) saveSoon();", "  await flushSave();", "  setShownRun(null);", "  if (x) changed(\"runs\");", "  syncAccount();"]) assert.ok(paintFault(bad), bad);
  for (const fine of ["  // saveSoon() used to be called here", "  slot.hidden = !model.length; // the save follows: saveSoon() in ws/projects.js", "  const unchanged = same(a, b);", "  el.dataset.changed = \"1\";", "  paintView(entry);"]) assert.equal(paintFault(fine), null, fine);
});

await test("a paint is called by hand only where nothing the repaint follows has changed", () => {
  // Everywhere else says what changed with changed(topic) and the repaint paints (and saves). The places listed
  // each say why beside the call. A new hand call fails here: use changed(), or add it with its reason.
  const BY_HAND = {
    paintChips: [],
    paintTree: [],
    paintTabs: ["ws/tabs.js choose", "ws/tabs.js initTabs", "ws/map.js clearFindings", "ws/map.js chooseRun"],
  };
  const found = { paintChips: [], paintTree: [], paintTabs: [] };
  for (const f of wsFiles()) {
    let fn = null;
    wsSrc(f).split("\n").forEach((line) => {
      const m = line.match(/^(?:export\s+)?(?:async\s+)?function\s+([\w$]+)/);
      if (m) { fn = m[1]; return; }
      if (/^\s*\/\//.test(line)) return;
      for (const p of Object.keys(found)) if (new RegExp(`\\b${p}\\(`).test(line.replace(/\s\/\/ .*$/, ""))) found[p].push(`${f} ${fn}`);
    });
  }
  for (const p of Object.keys(found)) assert.deepEqual(found[p].sort(), [...BY_HAND[p]].sort(), `${p}() by hand`);
  // And the save: by hand only where it must not wait for a repaint's conditions (a deletion, signed out).
  const saves = [];
  for (const f of wsFiles()) {
    let fn = null;
    wsSrc(f).split("\n").forEach((line) => {
      const m = line.match(/^(?:export\s+)?(?:async\s+)?function\s+([\w$]+)/);
      if (m) { fn = m[1]; return; }
      if (!/^\s*\/\//.test(line) && /\bsaveSoon\(/.test(line.replace(/\s\/\/ .*$/, ""))) saves.push(`${f} ${fn}`);
    });
  }
  assert.deepEqual(saves.sort(), ["ws/places.js onDeleted", "ws/projects.js saveAfterRepaint"], "saveSoon() by hand");
});

await test("the page's parts start in a fixed order (invariant 16)", () => {
  // The order workspace.js calls the init functions in. Parts lean on it (the settings before anything reads an
  // asset's address; the map before the places; the run cards' paint registered before a project is restored), and
  // 22 of the page's 26 files import each other in one cycle, so nothing else holds it. Changing it is a decision:
  // change this list with it, and say why in docs/decisions.md.
  const ORDER = ["initSettings", "initRunCards", "initReference", "initMap", "initProjects", "initWorkingSet", "initKey", "initPlaces", "initHost",
    "initSiteFile", "initServicePanel", "initChat", "initTypeahead", "initFind", "initSheet", "initGuide", "initVoicePrefetch",
    "initAccount", "initAccountDelete", "initTabs", "initLibrary"];
  const src = wsSrc("workspace.js");
  const called = [...src.matchAll(/^(init[A-Z]\w*)\(\);/gm)].map((m) => m[1]);
  assert.deepEqual(called, ORDER);
  const imported = [...src.matchAll(/import \{([^}]+)\}/g)].flatMap((m) => m[1].split(",").map((x) => x.trim())).filter((x) => /^init[A-Z]/.test(x));
  assert.deepEqual([...imported].sort(), [...ORDER].sort(), "every init imported is called once, and none is called that isn't imported");
  // Nothing else at the entry's top level: an init call is the only statement there.
  const other = src.split("\n").filter((l) => l.trim() && !/^\s*\/\//.test(l) && !/^import /.test(l) && !/^init[A-Z]\w*\(\);$/.test(l));
  assert.deepEqual(other, [], "workspace.js holds only imports and init calls");
});

console.log(`${passed} workspace tests passed`);
