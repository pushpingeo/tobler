// The basemap's one address and the workspace's switch (js/basemap.js, U17/U18, 19 Dec), and VersaTiles' Latin-only
// labels (js/basemaplabels.js).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { BASEMAP, OPENFREEMAP, VERSATILES, BASEMAPS, WORKSPACE_DEFAULT, workspaceBasemap } from "../js/basemap.js";
import { latinOnlyShortbread, labelsFor, latinLabels } from "../js/basemaplabels.js";

// One owner: no other page script writes a basemap style address.
for (const dir of ["js", "js/ws"]) {
  for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((n) => n.endsWith(".js") && n !== "basemap.js")) {
    const src = readFileSync(new URL(`../${dir}/${f}`, import.meta.url), "utf8");
    assert.ok(!/tiles\.(openfreemap|versatiles)\.org\/[a-z]*\/?styles/.test(src), `${dir}/${f} writes a basemap style address; read it from js/basemap.js`);
  }
}
assert.equal(BASEMAP, OPENFREEMAP, "the outputs (report, Figures, sheet, briefing) stay on OpenFreeMap (Rob, 19 Dec)");
assert.equal(WORKSPACE_DEFAULT, "versatiles", "the workspace's live map is VersaTiles (Rob, 19 Dec)");

// The switch: the address wins, then the saved setting, then VersaTiles.
assert.equal(workspaceBasemap("", null), BASEMAPS.versatiles);
assert.equal(workspaceBasemap("", null).url, VERSATILES);
assert.equal(workspaceBasemap("?basemap=openfreemap", null).id, "openfreemap");
assert.equal(workspaceBasemap("?basemap=OpenFreeMap&x=1", null).id, "openfreemap");
assert.equal(workspaceBasemap("", "openfreemap").id, "openfreemap", "the Settings choice");
assert.equal(workspaceBasemap("?basemap=versatiles", "openfreemap").id, "versatiles", "the address wins over the setting");
assert.equal(workspaceBasemap("?basemap=nonsense", null).id, "versatiles");
assert.equal(workspaceBasemap("?basemap=nonsense", "openfreemap").id, "openfreemap", "a word it doesn't know falls through");

// VersaTiles: ["get", "name"] becomes Latin only; the globe and sky go; everything else is as it came.
const style = {
  version: 8, glyphs: "https://example/{fontstack}/{range}.pbf", sources: {}, projection: { type: "globe" }, sky: { "sky-color": "#ccc" },
  layers: [
    { id: "bg", type: "background" },
    { id: "city", type: "symbol", layout: { "text-field": ["get", "name"], "text-font": ["noto_sans_bold"] } },
    { id: "house", type: "symbol", layout: { "text-field": ["get", "housenumber"] } },
    { id: "ref", type: "symbol", layout: { "text-field": "{ref}" } },
  ],
};
const out = latinOnlyShortbread(style);
assert.equal(out.projection, undefined, "drawn flat (Web Mercator), not a globe");
assert.equal(out.sky, undefined);
assert.equal(out.layers[0], style.layers[0]);
assert.equal(out.layers[2], style.layers[2], "a label that isn't a name is the same object");
assert.equal(out.layers[3], style.layers[3]);
assert.deepEqual(out.layers[1].layout["text-font"], ["noto_sans_bold"]);
assert.deepEqual(style.layers[1].layout["text-field"], ["get", "name"], "the style passed in is untouched");
assert.equal(labelsFor("openfreemap"), latinLabels);
assert.deepEqual(labelsFor("versatiles").transformStyle(undefined, style), out);

// What the expression gives, evaluated the way MapLibre does for these operators (case, <, to-string, coalesce, get).
function evaluate(e, props) {
  if (!Array.isArray(e)) return e;
  const [op, ...a] = e;
  if (op === "get") return props[a[0]] ?? null;
  if (op === "has") return props[a[0]] != null;
  if (op === "to-string") { const v = evaluate(a[0], props); return v == null ? "" : String(v); }
  if (op === "coalesce") { for (const x of a) { const v = evaluate(x, props); if (v != null) return v; } return null; }
  if (op === "<") return evaluate(a[0], props) < evaluate(a[1], props);
  if (op === "case") { for (let i = 0; i + 1 < a.length; i += 2) if (evaluate(a[i], props)) return evaluate(a[i + 1], props); return evaluate(a.at(-1), props); }
  throw new Error(op);
}
const label = (props) => evaluate(out.layers[1].layout["text-field"], props);
assert.equal(label({ name: "Linlithgow" }), "Linlithgow");
assert.equal(label({ name: "Den Haag", name_en: "The Hague" }), "The Hague", "the English name first, as Positron");
assert.equal(label({ name: "Deutschland", name_en: "Germany" }), "Germany");
assert.equal(label({ name: "Łódź" }), "Łódź", "Latin Extended stays");
assert.equal(label({ name: "Αθήνα", name_en: "Athens" }), "Athens", "another script: the English name");
assert.equal(label({ name: "Москва" }), "", "no Latin form: no label, rather than another script's fonts");
assert.equal(label({}), "");

console.log("basemap: one address, the switch and VersaTiles' Latin-only labels ok");
