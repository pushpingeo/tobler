// Where the atlas's hosted files come from (5 Dec): same origin on tobler-web, data.asktobler.com everywhere else.
import assert from "node:assert/strict";
import { hostedBase, WEB_HOSTS, CONFIG, apiFor, API, BETA_API } from "../js/config.js";

assert.equal(hostedBase(undefined), "https://data.asktobler.com/", "Node (the gate) goes straight to the atlas");
assert.equal(hostedBase({ hostname: "pushpingeo.github.io", origin: "https://pushpingeo.github.io" }), "https://data.asktobler.com/");
assert.equal(hostedBase({ hostname: "asktobler.com", origin: "https://asktobler.com" }), "https://asktobler.com/hosted/", "since the cutover");
assert.ok(WEB_HOSTS.includes("tobler-web.robdunfey.workers.dev"));
assert.equal(hostedBase({ hostname: "tobler-web.robdunfey.workers.dev", origin: "https://tobler-web.robdunfey.workers.dev" }), "https://tobler-web.robdunfey.workers.dev/hosted/");
assert.equal(CONFIG.osmSnapshotBase, "https://data.asktobler.com/osm/");
assert.equal(CONFIG.voiceBase, "https://data.asktobler.com/voice/kokoro-82m-v1.0/");
// The API by host (H6, 14 Dec): the preview's pages talk to the preview's API; everything else to tobler-api, as before.
assert.equal(API, "https://tobler-api.robdunfey.workers.dev");
assert.equal(apiFor({ hostname: "asktobler.com" }), API);
assert.equal(apiFor({ hostname: "www.asktobler.com" }), API);
assert.equal(apiFor({ hostname: "beta.asktobler.com" }), BETA_API);
assert.equal(apiFor({ hostname: "tobler-web-beta.robdunfey.workers.dev" }), BETA_API);
assert.equal(apiFor({ hostname: "tobler-web.robdunfey.workers.dev" }), API);
assert.equal(apiFor({ hostname: "localhost" }), API, "a local check, as today");
assert.equal(apiFor({ hostname: "pushpingeo.github.io" }), API);
assert.equal(apiFor(undefined), API, "Node (the gate)");
assert.equal(CONFIG.proxyUrl, API, "in Node, tobler-api");
assert.equal(BETA_API, "https://tobler-api-beta.robdunfey.workers.dev");
assert.equal(hostedBase({ hostname: "beta.asktobler.com", origin: "https://beta.asktobler.com" }), "https://beta.asktobler.com/hosted/");
console.log("config tests pass");
