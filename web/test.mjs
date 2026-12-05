// tobler-web's own tests: what's served and the /hosted door. No network.
import assert from "node:assert/strict";
import { hosted } from "./worker.js";
import { served } from "./build.mjs";

// What's served.
const s = served(["index.html", "js/core.js", "eval/replay/R1/expected.json", "scripts/x.mjs", "test/a.mjs", "worker/worker.js",
  "web/worker.js", "docs/decisions.md", ".github/workflows/a.yml", ".nojekyll", "CLAUDE.md", "README.md", "package.json",
  "package-lock.json", "_headers", "data/eval_set.csv", "data/ref/towns/x.json", "coi-sw.js", "robots.txt", "skills/a/SKILL.md",
  "skills/ntr-screening/SKILL.md", "skills/place-finding/operations.md", "skills/developable-area/SKILL.md", "skills/video-briefing/SKILL.md", "skills/cartography/SKILL.md"]);
// Skills the model reads are never served (B3); the ones code runs in the page are.
assert.deepEqual(s, ["index.html", "js/core.js", "data/ref/towns/x.json", "coi-sw.js", "robots.txt",
  "skills/developable-area/SKILL.md", "skills/video-briefing/SKILL.md", "skills/cartography/SKILL.md"]);

// The /hosted door.
let seen = null;
const fake = async (url, init) => { seen = { url, init }; return new Response("body", { status: 206, headers: { "content-type": "application/octet-stream", "content-range": "bytes 0-3/10", "set-cookie": "x=1", "access-control-allow-origin": "https://asktobler.com" } }); };
const req = (path, init = {}) => new Request("https://tobler-web.example" + path, init);

let r = await hosted(req("/hosted/osm/uk.json?v=1", { headers: { range: "bytes=0-3", cookie: "a=b", authorization: "Bearer z" } }), fake);
assert.equal(seen.url, "https://data.asktobler.com/osm/uk.json?v=1");
assert.equal(seen.init.headers.get("range"), "bytes=0-3");
assert.equal(seen.init.headers.get("cookie"), null, "no cookies passed on");
assert.equal(seen.init.headers.get("authorization"), null, "no tokens passed on");
assert.equal(r.status, 206);
assert.equal(r.headers.get("content-range"), "bytes 0-3/10");
assert.equal(r.headers.get("set-cookie"), null);
assert.equal(r.headers.get("access-control-allow-origin"), null);
assert.equal(r.headers.get("cross-origin-resource-policy"), "same-origin");
assert.equal(await r.text(), "body");

r = await hosted(req("/hosted/voice/kokoro-82m-v1.0/onnx/model_quantized.onnx"), fake);
assert.equal(seen.url, "https://data.asktobler.com/voice/kokoro-82m-v1.0/onnx/model_quantized.onnx");

for (const bad of ["/hosted/", "/hosted/other/x.json", "/hosted/osm/../secret", "/hosted/osm/%2e%2e/x", "/hosted/osm/a b"]) {
  seen = null;
  r = await hosted(req(bad), fake);
  assert.equal(r.status, 404, bad);
  assert.equal(seen, null, `${bad} must not reach upstream`);
}
r = await hosted(req("/hosted/osm/uk.json", { method: "POST", body: "x" }), fake);
assert.equal(r.status, 405);
r = await hosted(req("/hosted/osm/uk.json", { method: "HEAD" }), fake);
assert.equal(await r.text(), "");
r = await hosted(req("/hosted/osm/uk.json"), async () => { throw new Error("down"); });
assert.equal(r.status, 502);

console.log("tobler-web tests pass");
