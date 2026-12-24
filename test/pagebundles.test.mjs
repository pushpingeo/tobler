// Every page's code parses and every import finds what it names (24 Dec 2026: a name declared twice in js/ws/map.js
// stopped the workspace starting while every unit test passed, as none of them loads the page). Bundled as web/build.mjs
// does, written nowhere.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { build } from "esbuild";

const entries = ["js/workspace.js", ...readdirSync(new URL("../js/", import.meta.url)).filter((f) => /page\.js$/.test(f)).map((f) => `js/${f}`)];
const out = await build({ entryPoints: entries, bundle: true, write: false, format: "esm", outdir: "/tmp/none", logLevel: "silent", external: ["node:*"], // read only when the same module runs in Node
  absWorkingDir: new URL("..", import.meta.url).pathname }).catch((e) => e);
assert.deepEqual((out.errors || []).map((e) => `${e.location?.file}:${e.location?.line} ${e.text}`), []);
assert.deepEqual((out.warnings || []).filter((w) => w.id === "import-is-undefined").map((w) => `${w.location?.file}:${w.location?.line} ${w.text}`), []);
console.log(`${entries.length} pages bundle with nothing missing`);
