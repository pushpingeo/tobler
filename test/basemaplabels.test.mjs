// Latin-only labels on the workspace basemap (js/basemaplabels.js; Rob, 15 Dec).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { boldFont, latinOnly, latinLabels } from "../js/basemaplabels.js";

// Positron's two label shapes (15 Dec), and its road shields.
const two = (sep) => ["case", ["has", "name:nonlatin"], ["concat", ["get", "name:latin"], sep, ["get", "name:nonlatin"]], ["coalesce", ["get", "name_en"], ["get", "name"]]];
const style = {
  version: 8, glyphs: "https://example/fonts/{fontstack}/{range}.pbf", sources: {},
  layers: [
    { id: "bg", type: "background" },
    { id: "place", type: "symbol", layout: { "text-field": two("\n"), "text-font": ["Noto Sans Bold"] }, paint: { "text-color": "#333" } },
    { id: "river", type: "symbol", layout: { "text-field": two(" "), "text-font": ["Noto Sans Italic"] } },
    { id: "shield", type: "symbol", layout: { "text-field": ["to-string", ["get", "ref"]], "text-font": ["Noto Sans Regular"] } },
  ],
};
const out = latinOnly(style);

// Tobler's own labels use the bold font the style's glyph server has (1 Jan: VersaTiles has no "Noto Sans Bold", so none drew).
const withFont = (f) => ({ layers: [{ id: "bg" }, { id: "a", layout: { "text-font": ["noto_sans_regular"] } }, { id: "b", layout: { "text-font": f } }] });
assert.equal(boldFont(withFont(["noto_sans_bold"])), "noto_sans_bold");
assert.equal(boldFont(withFont(["step", ["zoom"], ["literal", ["Noto Sans Bold"]], 8, ["literal", ["x"]]])), "Noto Sans Bold");
assert.equal(boldFont({ layers: [] }), "Noto Sans Bold");
// No font is named by hand where a layer is made: a name that's right on one basemap is a 404 on another, and nothing says so
// (F192). Whether the real servers have the font is scripts/live-labels.mjs's question, every night.
const JS = new URL("../js/", import.meta.url).pathname;
const named = readdirSync(JS, { recursive: true }).filter((n) => n.endsWith(".js") && !/^(vendor\/|app-)/.test(n)).filter((n) => /["']?text-font["']?\s*:\s*\[\s*["'`]/.test(readFileSync(JS + n, "utf8")));
assert.deepEqual(named, [], "a label's font comes from boldFont (js/basemaplabels.js), never typed in");
assert.ok(!JSON.stringify(out).includes("name:nonlatin\"]]"), "no label joins the local script any more");
assert.ok(!JSON.stringify(out.layers.map((l) => l.layout?.["text-field"])).includes("concat"), "no two-line labels");
const latinCase = ["case", ["has", "name:nonlatin"], ["get", "name:latin"], ["coalesce", ["get", "name_en"], ["get", "name"]]];
assert.deepEqual(out.layers[1].layout["text-field"], latinCase, "a two-line label keeps its Latin line");
assert.deepEqual(out.layers[2].layout["text-field"], latinCase, "the one-line form too");
assert.deepEqual(out.layers[1].layout["text-font"], ["Noto Sans Bold"], "fonts kept");
assert.equal(out.layers[3], style.layers[3], "a label with no name is the same object");
assert.equal(out.layers[0], style.layers[0], "a layer with no text is the same object");
assert.equal(out.glyphs, style.glyphs);
assert.equal(JSON.stringify(style.layers[1].layout["text-field"]), JSON.stringify(two("\n")), "the style passed in is untouched");
assert.deepEqual(latinLabels.transformStyle(undefined, style), out, "MapLibre's transformStyle gets the same");
assert.equal(latinOnly(undefined), undefined);

console.log("basemaplabels: ok");
