// Reading a model's copy of a map figure (js/figurecopy.js; V1, 31 Dec 2026): each check with a right value and a wrong one. Every figure,
// name and place here is made up. The stored replies of the two trials are private: tobler-skills eval/figures/runner/copy_reader.py runs this
// same reader over all of them, and fails if a wrong value is ever shown as checked.
import assert from "node:assert/strict";
import * as C from "../js/figurecopy.js";
import { CONFIG, figureCopying } from "../js/config.js";

let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log("ok", name); };
const bar = (labels, unit = null) => C.barOf({ labels, unit }), says = (text, sure = true) => ({ text, sure });

await t("a scale is read however it's printed, and nothing else is", () => {
  for (const [s, n] of [["1:25,000", 25000], ["1:25.000", 25000], ["1 : 2 500", 2500], ["1:1250 @ A1", 1250], ["Scale 1:10000 at A3", 10000], ["1/5000", 5000], ["1 in 2500", 2500], ["1:1,250.00", 1250], ["1:500 0 50m", 500], ["1:2500 (1:2,500)", 2500]]) assert.equal(C.ratioOf(s), n, s);
  for (const s of ["", null, "NTS", "1:3", "11:25", "1 inch = 2000 feet", "As shown", "1:2500 1:1250"]) assert.equal(C.ratioOf(s), null, String(s));
  assert.deepEqual(["A3", "a1 landscape", "11X17", '11" x 17"', "17x11", "Letter", "B1"].map(C.paperOf), ["A3", "A1", "11x17", "11x17", "11x17", null, null]);
  assert.deepEqual([420.1, 1189, 431.8, 400].map(C.paperAt), ["A3", "A0", "11x17", null]);
});
await t("a bar's length is worked out here, with any piece left of zero added", () => {
  for (const [labels, unit, m, left] of [[["0", "0.5", "1", "2 km"], "km", 2000, 0], [["20", "0", "20", "40", "60", "80", "100"], "Metres", 120, 20], [["10", "5", "0", "5", "10", "15"], "m", 25, 10], [["0", "250", "500 m"], null, 500, 0], [["0", "1", "2", "km"], null, 2000, 0],
    [["0", "2,000", "4,000"], "FEET", 1219.2, 0], [["5.00"], "km", 5000, 0], [["0", "12,5", "25"], "m", 25, 0], [["0", "500", "1.000"], "m", 1000, 0], [["300 m", "1000 ft"], null, 300, 0]]) { const b = bar(labels, unit); assert.deepEqual([b.m, b.left_m], [m, left], labels.join(" ")); }
  assert.equal(bar(["0", "0.1", "0.2", "0.3"], "km").text, "0.3 km");
});
await t("labels that aren't a bar's are never turned into a length", () => {
  for (const [labels, unit, why] of [[["0", "50", "100"], null, /no unit/], [["20", "40", "60"], "m", /no zero/], [["1", "0.5", "0"], "km", /rise/], [["0", "100", "50"], "m", /rise/], [["0", "10", "1000"], "m", /rise/], [["0", "A", "B"], "m", /read/], [["0", "1.000"], "m", /thousand or a decimal/],
    [["100 m", "1000 ft"], null, /different units/], [["0", "1 km"], "m", /different units/], [["0"], "m", /rise/], [[], "m", /read/]]) { const b = bar(labels, unit); assert.equal(b.m, undefined, labels.join(" ")); assert.match(b.why, why, labels.join(" ")); }
});
await t("a reply is read field by field: a bad one is said, and never costs a good one", () => {
  const r = C.readCopy({ scale: says("1:10,000"), sheet: says("Letter"), postcode: says("ZZ1 1ZZ"), centre: says("somewhere"), grid_ref: says("NT 0012 7734"), bars: [{ labels: ["0", "1"], unit: null, sure: true }, { labels: ["0", "1", "2"], unit: "km", sure: true }], places: ["Alpha", "alpha", "", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot"].map((x) => says(x)) });
  assert.deepEqual([r.scale.n, r.paper, r.bar.m, r.at.map((a) => a.what)], [10000, null, 2000, ["grid reference"]]);
  assert.deepEqual(r.unused.map((u) => u.field), ["paper", "bar", "map centre"]);
  assert.deepEqual(r.names, ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "ZZ1 1ZZ"], "six at most, the postcode among them");
  const two = C.readCopy({ bars: [{ labels: ["0", "1"], unit: "km", sure: true }, { labels: ["0", "1"], unit: "miles", sure: true }] });
  assert.equal(two.bar, null); assert.equal(two.unused.length, 2);
  for (const c of [null, {}, { scale: null, bars: [], places: [] }, { scale: "1:5000", bars: [{}], places: [null] }]) assert.equal(C.readCopy(c).empty, true);
});
await t("the page's text confirms a scale only where it's the only one, on the paper it says", () => {
  const a3 = { page_mm: 420 }, says1 = (text, page = a3, n = 25000) => C.scaleInText(n, text, page);
  assert.equal(says1("Site plan Scale: 1:25,000 @ A3 Drawn by"), "only");
  assert.equal(says1("Scale 1:25,000 at A3 (1:25 000)"), "only", "the same scale printed twice is still one");
  assert.equal(says1("Scale 1: 25,000 Paper A3"), "only");
  for (const [why, text, page] of [["two scales", "Main 1:25,000 Key plan 1:250,000 A3"], ["a scale in inches too", "1:25,000 A3 Inset 1 inch = 2 miles"], ["no paper size", "Scale 1:25,000"], ["two paper sizes, or a road", "1:25,000 A3 A1"], ["a reduced page", "1:25,000 @ A3", { page_mm: 297 }], ["a page of no size", "1:25,000 @ A3", { page_mm: null }], ["no scale", "Figure 2 A3"], ["no text", ""]]) assert.equal(says1(text, page || a3), null, why);
  assert.equal(says1("Scale 1:50,000 @ A3"), "missing");
  assert.equal(says1("Scale 1:125,000 @ A3"), "missing", "part of a longer number isn't it");
  assert.equal(C.barInText(["0", "250", "500 m"], "0 250 500 m"), null);
  assert.equal(C.barInText(["0", "250", "600 m"], "0 250 500 m"), "missing");
  assert.equal(C.barInText(["0", "1", "2"], "figure 1"), null, "single figures say nothing");
});
await t("a line says checked only when a second thing agrees, and never on the model's word", () => {
  const sure = { sure: true }, not = { sure: false };
  assert.equal(C.saidOfScale(sure, { agrees: true }).line, "Copied, and it agrees with the scale bar");
  assert.equal(C.saidOfScale(sure, { text: "only" }).line, "Copied, and it's the only scale in the page's text");
  for (const [who, how] of [[sure, {}], [not, { agrees: true }], [not, { text: "only" }], [sure, { agrees: false, text: "only" }]]) assert.deepEqual(C.saidOfScale(who, how), { checked: null, line: C.NOT_CHECKED });
  assert.deepEqual(C.saidOfScale(sure, { agrees: true, text: "missing" }), { checked: null, line: C.NOT_IN_TEXT });
  assert.equal(C.saidOfBar(sure, { agrees: true }).checked, "the printed scale");
  assert.equal(C.saidOfBar(sure).checked, null); assert.equal(C.saidOfBar(sure, { agrees: true, text: "missing" }).checked, null);
  for (const l of [C.NOT_CHECKED, C.NOT_IN_TEXT]) assert.ok(!/certain|sure/i.test(l));
});

const at = (name, lon, lat, where = "") => ({ name, where, lonlat: [lon, lat] });
await t("names agree where two different ones lie together, and nowhere else has as many", () => {
  const near = { text: "Alpha", hits: [at("Alpha", 10, 50), at("Alpha", -3, 56)] }, two = { text: "Bravo Farm", hits: [at("Bravo Farm", -3.01, 56.005), at("Bravo Farm", 20, 40)] }, lone = { text: "Charlie", hits: [at("Charlie", 0, 0)] };
  const a = C.whereNamesAgree([near, two, lone], 5000);
  assert.deepEqual([a.n, a.names, a.hit.name], [2, ["Alpha", "Bravo Farm"], "Alpha"]); assert.ok(Math.abs(a.lonlat[0] + 3.005) < 1e-6);
  assert.equal(C.whereNamesAgree([near, lone], 5000), null, "one name is a guess");
  assert.equal(C.whereNamesAgree([near, two], 100), null, "too far apart for this figure");
  assert.equal(C.whereNamesAgree([near, { text: "Alpha, Midlothian", hits: [at("Alpha", -3, 56)] }], 5000), null, "the same place found twice is one witness");
  assert.equal(C.whereNamesAgree([{ text: "A1", hits: [at("A1", 0, 50), at("A1", 5, 50)] }, { text: "B1", hits: [at("B1", 0, 50.001), at("B1", 5, 50.001)] }], 5000), null, "a tie picks nothing");
  assert.equal(C.whereNamesAgree([], 5000), null);
  assert.equal(C.widthOf(2, 3000), 6000); assert.equal(C.widthOf(0.1, 3000), C.NEAR_M); assert.equal(C.widthOf(null, 3000), C.NEAR_M, "a width nobody knows isn't guessed");
});
await t("a printed position comes first, but not against another one or against the names", () => {
  const ref = { what: "grid reference", said: "NT 0012 7734", lonlat: [-3.6, 55.98], system: "letters", sure: true }, centre = { what: "map centre", said: "300100, 677300", lonlat: [-3.601, 55.98], system: "numbers", sure: true };
  const names = (lon) => [{ text: "Alpha", hits: [at("Alpha", lon, 55.98)] }, { text: "Bravo", hits: [at("Bravo", lon + 0.01, 55.98)] }];
  assert.deepEqual(C.placeFrom({ at: [ref, centre] }, 5000).fill.lonlat, ref.lonlat); assert.ok(C.placeFrom({ at: [ref, centre] }, 5000).fill.checked);
  assert.equal(C.placeFrom({ at: [{ ...ref, system: "numbers" }, centre] }, 5000).fill.checked, null, "one print copied into two fields doesn't back itself");
  const alone = C.placeFrom({ at: [ref] }, 5000).fill; assert.equal(alone.checked, null); assert.match(alone.line, /Not checked/);
  assert.match(C.placeFrom({ at: [ref], finds: names(-3.6) }, 5000).fill.checked, /2 names/);
  for (const r of [C.placeFrom({ at: [ref, { ...centre, lonlat: [-2, 55] }] }, 5000), C.placeFrom({ at: [ref], finds: names(4) }, 5000)]) { assert.equal(r.fill, undefined); assert.ok(r.list.length > 1); }
  assert.equal(C.placeFrom({ finds: names(-3.6) }, 5000).fill.line, "Near Alpha: 2 names on the figure agree.");
  const one = C.placeFrom({ finds: names(-3.6).slice(0, 1) }, 5000); assert.equal(one.fill, undefined); assert.equal(one.list.length, 1);
  assert.deepEqual(C.placeFrom({}, 5000), { list: [], why: "" });
});
await t("two bare numbers are a position only once the country is known, and only if they land in it", async () => {
  const [{ gridToWgs84 }, { createEpsgTools }, { readFileSync }, { countryAt }] = await Promise.all([import("../js/figureplace.js"), import("../js/epsgtools.js"), import("node:fs"), import("../js/reference.js")]), json = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
  const how = { grids: json("catalogue/grids.json"), geodesy: createEpsgTools({ epsg: null, transformationChoice: () => "choose" }, () => null).fileGeodesy }, bbox = (f) => { const p = f.geometry.coordinates.flat(f.geometry.type === "Polygon" ? 1 : 2), x = p.map((q) => q[0]), y = p.map((q) => q[1]), m = (v, g) => v.reduce((a, b) => (g(a, b) ? a : b)); return { ...f, bbox: [m(x, (a, b) => a < b), m(y, (a, b) => a < b), m(x, (a, b) => a > b), m(y, (a, b) => a > b)] }; };
  const layers = Object.fromEntries(["countries", "uk-areas"].map((l) => [l, { features: json(`data/ref/${l}.json`).features.map(bbox) }]));
  const inside = async (p, k) => { const [l, n] = C.COUNTRIES[k].in || []; return !!l && n.includes(countryAt(layers[l], p)?.name); }, toWgs84 = async (p, code) => (await gridToWgs84([p], code, how)).lonlat[0];
  const centre = (text) => C.readCopy({ centre: says(text) }).at[0], read = (k, text) => C.readIn(k, centre(text), { toWgs84, inside });
  assert.deepEqual(centre("121000, 487000").pair, [121000, 487000]); assert.deepEqual(centre("E 121,000 N 487,000").pair, [121000, 487000]); assert.equal(centre("121000 487000").lonlat, undefined);
  assert.equal(C.readCopy({ grid_ref: says("NT 0012 7734") }).at[0].bare, undefined, "letters say which grid"); assert.ok(centre("52.37 N, 4.89 E").lonlat, "and so do north and east");
  const dam = await read("nl", "121000, 487000"); assert.ok(Math.abs(dam.lonlat[0] - 4.89) < 0.02 && Math.abs(dam.lonlat[1] - 52.37) < 0.02, String(dam.lonlat)); assert.match(dam.as, /RD/);
  assert.match((await read("gb", "121000, 487000")).why, /aren't in Great Britain/, "Amsterdam's numbers on the British grid are in Northern Ireland");
  const edi = await read("gb", "325000, 673000"); assert.ok(Math.abs(edi.lonlat[0] + 3.2) < 0.03 && Math.abs(edi.lonlat[1] - 55.94) < 0.03);
  assert.match((await read("nl", "325000, 673000")).why, /Netherlands/); for (const k of ["us", "au", "other"]) assert.match((await read(k, "325000, 673000")).why, /which grid/, k);
  assert.deepEqual((await read("nl", "4.89, 52.37")).lonlat, [4.89, 52.37], "degrees go in the order that's in the country"); assert.deepEqual((await read("gb", "55.95, -3.2")).lonlat, [-3.2, 55.95]);
  const alone = C.placeFrom({ at: [centre("121000, 487000")] }, 5000); assert.equal(alone.fill, undefined); assert.equal(alone.needs, "country"); assert.match(alone.why, /121000, 487000.*country/);
  const f = C.placeFrom({ at: [dam] }, 5000).fill; assert.match(f.line, /read as the Dutch RD grid\. Not checked/); assert.equal(f.checked, null);
});
await t("names are looked up one at a time; one failure isn't an outage, all of them is", async () => {
  let open = 0, most = 0; const search = async (n) => { most = Math.max(most, ++open); await new Promise((ok) => setTimeout(ok, 1)); open--; if (n === "bad") throw new Error("down"); return [at(n, 0, 0)]; };
  const r = await C.lookUp(["a", "bad", "b"], search); assert.deepEqual([r.finds.length, r.down, r.failed, most], [2, false, 1, 1]);
  assert.equal((await C.lookUp(["bad"], search)).down, true); assert.equal((await C.lookUp([], search)).down, false);
});
await t("the picture is shrunk to what the model sees, and no further", () => {
  const see = CONFIG.modelSees, cost = ([w, h]) => Math.ceil(w / see.patch) * Math.ceil(h / see.patch);
  for (const [w, h] of [[3400, 2404], [2404, 3400], [3400, 900], [1200, 800], [3400, 3400], [100, 3400]]) { const s = C.sizeFor(w, h, see); assert.ok(cost(s) <= see.tokens && Math.max(...s) <= see.side, `${w}×${h} → ${s}`); assert.ok(Math.abs(s[0] / s[1] / (w / h) - 1) < 0.02); }
  assert.deepEqual(C.sizeFor(1200, 800, see), [1200, 800]);
});
await t("what's kept with the site: what was copied, used, checked and changed, and never the picture; the analyst and the logs never see it", async () => {
  const read = C.readCopy({ scale: says("1:16,000 @ A4"), sheet: says("A4"), bars: [{ labels: ["10", "0", "10", "20 m"], unit: "m", sure: true }], places: [says("Alphaville"), says("Bravo")], grid_ref: says("nowhere") });
  assert.equal(C.recordOf({ read, picture: { w: 1, h: 1 } }, {}, {}, {}, "nl").country_given, "Netherlands");
  const r = C.recordOf({ read, picture: { w: 9, h: 8, data: "SECRETPICTURE" }, skill: "figure-copying@1.0", model: "m", at: "2026-12-31", page: 2, text: "PAGETEXT" }, { scale: 16000, paper: "A4", bar: "25 m", place: "Alphaville, Lothian" }, { scale: true, paper: true, place: true }, { scale: "the scale bar", place: "2 names agree" });
  assert.deepEqual(r.fields.scale, { copied: "1:16,000 @ A4", used: 16000, checked: "the scale bar" }); assert.deepEqual(r.fields.paper.checked, null);
  assert.deepEqual(r.fields.bar, { copied: "10, 0, 10, 20 m (30 m)", used: "25 m", changed_by_the_person: true }); assert.equal(r.fields.place.copied, "Alphaville; Bravo");
  assert.equal(r.not_used[0].copied, "nowhere"); assert.ok(!/SECRETPICTURE|PAGETEXT/.test(JSON.stringify(r)));
  // the site that carries it, as the analyst and the session log read a site
  const { createPlaceTools, projectSummary } = await import("../js/placetools.js"), { placeEntry } = await import("../js/sharelog.js"), R = await import("../js/reference.js"), { readFileSync } = await import("node:fs");
  const ref = R.createReference(async (n) => JSON.parse(readFileSync(new URL(`../data/ref/${n}.json`, import.meta.url)))), geometry = { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.59, 55.97], [-3.59, 55.98], [-3.6, 55.97]]] };
  for (const method of ["file", "drawn"]) {
    const place = { id: "p1", name: "Area 1", status: "accepted", edits: [], feature: { type: "Feature", properties: {}, geometry }, origin: { method, file: "Figure 1.pdf", crs: { name: "WGS 84", how: "placed by matching" }, steps: [], figure: { trial: true, copied: r } } };
    const host = { ref, places: () => [place], findPlace: () => place }, seen = JSON.stringify([await createPlaceTools(host).exec("get_place", { place: "Area 1" }), await projectSummary(ref, [place], "Area 1"), placeEntry(place)]);
    assert.ok(seen.includes("Area 1") && !/Alphaville|16,000|16000|figure-copying/.test(seen), `${method}: the copy reaches the analyst or the log`);
  }
});
await t("one picture goes to the figure route and nothing else goes with it", async () => {
  const sent = [], fetchFn = async (url, o) => { sent.push([url, JSON.parse(o.body)]); return new Response(JSON.stringify({ copy: {} })); }; let posts = 0;
  await assert.rejects(C.askForCopy({ data: "A" }, { proxyUrl: "https://api.test", fetchFn: async () => { posts++; throw new TypeError("dropped"); } })); assert.equal(posts, 1, "a drop never sends the picture again by itself");
  await assert.rejects(C.askForCopy({ data: "A" }, { proxyUrl: "https://api.test", fetchFn: async () => new Response("{}") }), /without its copy/);
  await C.askForCopy({ data: "AAAA", w: 9, h: 9 }, { proxyUrl: "https://api.test", fetchFn });
  assert.deepEqual(sent, [["https://api.test/v1/figure", { picture: "AAAA" }]]);
  assert.deepEqual(["asktobler.com", "beta.asktobler.com", "localhost"].map((h) => figureCopying(h)), [false, true, true], "on the preview only until ten new figures have been run (T15)");
  assert.deepEqual([figureCopying("asktobler.com", "on"), figureCopying("beta.asktobler.com", "off")], [true, false]);
});
console.log(`${passed} figure copy tests passed`);
