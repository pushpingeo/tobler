// The library's index of map sheets over a site, and which were read (V7): matching by sheet id, never by year or because a
// picture is shown; an index that doesn't answer is "not checked", never none.
import assert from "node:assert/strict";
import * as S from "../js/sheetindex.js";
let n = 0; const test = async (name, f) => { await f(); n++; console.log(`ok ${name}`); };
const box = (x0, y0, x1, y1) => ({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
const site = { type: "Feature", properties: {}, geometry: box(0, 0, 1, 1) };
const f = (IMAGE, SHEET, EDITION, dates, geometry = box(-1, -1, 2, 2), more = {}) => ({ type: "Feature", geometry, properties: { IMAGE, SHEET, EDITION, DATES: `Series: Ordnance Survey<br>${dates}`, SERIES: "Scotland - 25 Inch", IN_NLS: "Y", IMAGEURL: `https://maps.nls.uk/view/${IMAGE}`, ...more } });
const LAYERS = {
  OS_6inch_all_find: [f("1", "Kent XIX", "1", "Surveyed: 1863 to 1865<br>Published: 1869"), f("2", "Kent XIX", "1", "Surveyed: 1863 to 1865<br>Published: 1869 (Later printing)"), f("3", "Kent XIX.NE", "2", "Revised: 1895<br>Published: 1898"),
    f("4", "Kent XX.NE", "2", "Revised: 1895<br>Published: 1898", box(5, 5, 6, 6))],
  Six_Inch_GB_WFS: [f("3", "Kent XIX.NE", "2", "Revised: 1895<br>Published: 1898")],
  OS_25inch_all_find: [f("10", "Kent XIX.3", "1", "Surveyed: 1872<br>Published: 1872"), f("11", "Kent XIX.3", "2", "Revised: 1896<br>Published: 1897"), f("", "", "3", "Kent XIX.3<br>x", undefined, { DATES: "Kent XIX.3<br>Series: OS<br>Revised: ca. 1910<br>Published: ca. 1912 (No copy in NLS)", IN_NLS: "N", IMAGEURL: "" })],
  OS_25_Inch_Eng_Wal_Scot_WFS: [f("10", "Kent XIX.3", "1", "Surveyed: 1872<br>Published: 1872")],
  OS_National_Grid_all_find_2500: [f("20", "TQ7469 - A", "A", "Surveyed: 1952<br>Published: 1954"), f("21", "", "CC", "", undefined, { DATES: "TQ7469 - CC<br>Series: OS<br>Revised: 1987<br>Copyright: 1989 <a href=\"/os/\">(In copyright)</a>", IMAGEURL: "" })],
  OS_National_Grid_all_find_1250: [],
};
const asked = [];
const fake = (down = []) => async (url) => { const l = new URL(url).searchParams.get("typeNames").slice(4); asked.push(l); if (down.includes(l)) throw new Error("timed out"); return { ok: true, json: async () => ({ features: LAYERS[l], numberMatched: LAYERS[l].length }) }; };
const SIX = { source: "os_six_inch_2nd_labels", date_from: 1888, date_to: 1914, complete: true, kinds_not_looked_for: [] };
const LATER = { source: "nls_25_inch_1892_1914", date_from: 1892, date_to: 1905, tiles_read: 4, tiles_no_map: 0, tiles_not_checked: 0, complete: true, kinds_not_looked_for: ["dock_wharf"] };
const by = (g) => Object.fromEntries(g.sheets.map((s) => [`${s.scale} ${s.name} ${s.edition}`, s.status]));

await test("a sheet is read only if its own id is in a layer the check read: the 1872 sheet was, the one dated like the edition wasn't", async () => {
  const g = await S.sheetsOver(site, [SIX, LATER], { fetchFn: fake() });
  assert.deepEqual(by(g), { "six-inch Kent XIX 1": "not_read", "six-inch Kent XIX.NE 2": "read", "25-inch Kent XIX.3 1": "some_kinds", "25-inch Kent XIX.3 2": "not_read", "25-inch Kent XIX.3 3": "not_read", "2500 TQ7469 A": "not_read", "2500 TQ7469 CC": "not_read" });
  assert.ok(!g.sheets.some((s) => s.name === "Kent XX.NE"), "a sheet whose outline misses the site isn't over it");
  assert.deepEqual(S.sheetsShown(g.sheets, "nls_25_inch_1892_1914").map((s) => s.url), ["https://maps.nls.uk/view/10"]);
  assert.equal(S.sheetSentence(g), "The library lists 7 map sheets over this site. 2 were read: 1 for every kind of past use and 1 for only some kinds of past use. 5 haven't been read.");
});
await test("two printings are one sheet; a sheet with no page says why", async () => {
  const g = await S.sheetsOver(site, [SIX], { fetchFn: fake() }), at = (name, ed) => g.sheets.find((s) => s.name === name && s.edition === ed);
  assert.deepEqual(at("Kent XIX", "1").ids, ["1", "2"]);
  assert.deepEqual([at("Kent XIX.3", "3").why_no_link, at("Kent XIX.3", "3").surveyed, at("TQ7469", "CC").why_no_link, at("TQ7469", "CC").published], ["no copy in the library", "about 1910", "in copyright", ["1989"]]);
});
await test("only the layers the check read are asked for: a study that read the six-inch maps makes five small queries", async () => {
  asked.length = 0; await S.sheetsOver(site, [SIX], { fetchFn: fake() });
  assert.deepEqual([...asked].sort(), ["OS_25inch_all_find", "OS_6inch_all_find", "OS_National_Grid_all_find_1250", "OS_National_Grid_all_find_2500", "Six_Inch_GB_WFS"]);
});
await test("part of the area read, or an edition with none read here, is said", async () => {
  const part = await S.sheetsOver(site, [SIX, { ...LATER, tiles_read: 1, tiles_not_checked: 3, complete: false }], { fetchFn: fake() });
  assert.equal(by(part)["25-inch Kent XIX.3 1"], "part");
  assert.match(S.sheetSentence(part), /1 was read, for every kind of past use\. 1 more may have been: only part of this area was read on its edition\. 5 haven't been read\.$/, "never counted as read");
  // Birkenhead, 23 Dec: the joined-up map has a hole where its index lists a sheet.
  assert.equal(by(await S.sheetsOver(site, [SIX, { ...LATER, tiles_no_map: 2 }], { fetchFn: fake() }))["25-inch Kent XIX.3 1"], "part");
  const none = await S.sheetsOver(site, [SIX, { ...LATER, tiles_read: 0, tiles_no_map: 4 }], { fetchFn: fake() });
  assert.equal(by(none)["25-inch Kent XIX.3 1"], "not_read");
});
await test("an index that doesn't answer is not checked, never none", async () => {
  const all = await S.sheetsOver(site, [SIX], { fetchFn: async () => { throw new Error("down"); } });
  assert.deepEqual([all.sheets.length, S.sheetSentence(all)], [0, "Which map sheets exist here wasn't checked: the library's index didn't answer."]);
  const one = await S.sheetsOver(site, [SIX], { fetchFn: fake(["OS_National_Grid_all_find_2500"]) });
  assert.match(S.sheetSentence(one), /The index didn't answer for the 1:2,500 maps, so those weren't checked\.$/);
  const seam = await S.sheetsOver(site, [SIX], { fetchFn: fake(["Six_Inch_GB_WFS"]) });
  assert.equal(by(seam)["six-inch Kent XIX.NE 2"], "unknown", "it may have been read: not \"not read\"");
  assert.match(S.sheetSentence(seam), /it couldn't be checked/);
  const bad = await S.sheetsOver(site, [SIX], { fetchFn: async () => ({ ok: true, json: async () => ({ error: 1 }) }) });
  assert.equal(bad.failed.length, 4);
});
await test("a study that doesn't say what it read claims nothing; more sheets than one answer holds is at least", async () => {
  const g = await S.sheetsOver(site, null, { fetchFn: fake() });
  assert.ok(g.sheets.every((s) => s.status === "unknown")); assert.match(S.sheetSentence(g), /doesn't say which were read/);
  const many = await S.sheetsOver(site, [SIX], { fetchFn: async (u) => { const r = await fake()(u), j = await r.json(); return { ok: true, json: async () => ({ ...j, numberMatched: 9999 }) }; } });
  assert.match(S.sheetSentence(many), /^The library lists at least /);
});
await test("rows: by scale and edition; later county editions apart by their survey", () => {
  const s = (name, edition, year, scale = "six-inch") => ({ scale, name, edition, year, surveyed: String(year), published: [], ids: [], status: "not_read" });
  assert.deepEqual(S.sheetRows([s("A", "3 and later", 1906), s("B", "3 and later", 1907), s("A", "3 and later", 1938), s("A", "2", 1895), s("C", "A", 1952, "1250")]).map((r) => [r.scale, r.label, r.surveyed, r.sheets.length]),
    [["Six-inch", "second edition", "1895", 1], ["Six-inch", "later edition", "1906 to 1907", 2], ["Six-inch", "later edition", "1938", 1], ["1:1,250", "edition A", "1952", 1]]);
});
console.log(`${n} sheet index tests passed`);
