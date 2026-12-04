// Where the atlas's hosted files come from (5 Dec): same origin on tobler-web, data.asktobler.com everywhere else.
import assert from "node:assert/strict";
import { hostedBase, WEB_HOSTS, CONFIG } from "../js/config.js";

assert.equal(hostedBase(undefined), "https://data.asktobler.com/", "Node (the gate) goes straight to the atlas");
assert.equal(hostedBase({ hostname: "pushpingeo.github.io", origin: "https://pushpingeo.github.io" }), "https://data.asktobler.com/");
assert.equal(hostedBase({ hostname: "asktobler.com", origin: "https://asktobler.com" }), "https://asktobler.com/hosted/", "since the cutover");
assert.ok(WEB_HOSTS.includes("tobler-web.robdunfey.workers.dev"));
assert.equal(hostedBase({ hostname: "tobler-web.robdunfey.workers.dev", origin: "https://tobler-web.robdunfey.workers.dev" }), "https://tobler-web.robdunfey.workers.dev/hosted/");
assert.equal(CONFIG.osmSnapshotBase, "https://data.asktobler.com/osm/");
assert.equal(CONFIG.voiceBase, "https://data.asktobler.com/voice/kokoro-82m-v1.0/");
console.log("config tests pass");
