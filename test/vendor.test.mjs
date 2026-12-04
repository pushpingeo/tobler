// Every turf.<fn> the code calls is in the vendored bundle (fault 45, 4 Dec night: along, coordAll, simplify and
// booleanValid were called but not bundled, so a line site got no grid labels and a big file didn't simplify).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";

const ROOT = new URL("..", import.meta.url).pathname;
const files = [...readdirSync(ROOT + "js").filter((f) => f.endsWith(".js")).map((f) => `js/${f}`),
  ...readdirSync(ROOT + "js/ws").filter((f) => f.endsWith(".js")).map((f) => `js/ws/${f}`)];
const missing = [];
for (const f of files) {
  const src = readFileSync(ROOT + f, "utf8");
  if (!/from\s+"\.\.?\/(vendor\/)?turf\.js"|vendor\/turf\.js/.test(src)) continue;
  for (const [, fn] of src.matchAll(/\bturf\.([A-Za-z]+)\s*\(/g)) if (typeof turf[fn] !== "function") missing.push(`${f}: turf.${fn}`);
}
assert.deepEqual([...new Set(missing)], [], "add these to scripts/vendor/turf.mjs and rebuild js/vendor/turf.js");
console.log(`vendor: every turf call in ${files.length} files is bundled`);
