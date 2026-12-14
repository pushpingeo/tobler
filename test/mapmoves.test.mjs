// F96 (14 Dec): no flight or ease in the page's map code is given padding. MapLibre keeps padding given to flyTo or
// easeTo as the map's own and counts it again in every later fit; once a point zoom had stored the panel's padding, a
// laptop's map refused every fit while the chat said it had moved. Moves use an offset (panelOffset) instead.
// The browser check scripts/browser-mapmoves.mjs replays the session; this keeps the cause from coming back cheaply.
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const files = readdirSync(new URL("../js/ws/", import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => `js/ws/${f}`);
const bad = [];
for (const f of files) {
  const src = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  // Each flyTo / easeTo / jumpTo call's options, up to the closing brace of its first object.
  for (const m of src.matchAll(/\.(flyTo|easeTo|jumpTo)\(\{([^}]*)\}/g)) if (/\bpadding\s*:/.test(m[2])) bad.push(`${f}: ${m[1]}({${m[2].slice(0, 80)}…`);
  if (/\.setPadding\(\s*(?!\{\s*top:\s*0)/.test(src)) bad.push(`${f}: setPadding with non-zero padding`);
}
assert.deepEqual(bad, [], `padding given to a map move (use an offset; F96):\n${bad.join("\n")}`);
// Every move in ws/map.js starts from no stored padding.
const map = readFileSync(new URL("../js/ws/map.js", import.meta.url), "utf8");
const direct = [...map.matchAll(/(?<![\w.])map\.(fitBounds|easeTo|flyTo)\(/g)].length;
assert.equal(direct, 0, "ws/map.js moves the map through moveMap(), which clears stored padding");
console.log("mapmoves: ok");
