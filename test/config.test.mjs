// Where the hosted files come from (5 Dec): same origin on tobler-web, data.asktobler.com everywhere else for the
// OpenStreetMap copy; the voice is Tobler's own everywhere, asktobler.com's copy off tobler-web (16 Dec).
import assert from "node:assert/strict";
import { hostedBase, voiceHostedBase, WEB_HOSTS, CONFIG, apiFor, API, BETA_API, isWebHost } from "../js/config.js";

assert.equal(hostedBase(undefined), "https://data.asktobler.com/", "Node (the gate) goes straight to the atlas");
assert.equal(hostedBase({ hostname: "pushpingeo.github.io", origin: "https://pushpingeo.github.io" }), "https://data.asktobler.com/");
assert.equal(hostedBase({ hostname: "asktobler.com", origin: "https://asktobler.com" }), "https://asktobler.com/hosted/", "since the cutover");
assert.ok(WEB_HOSTS.includes("tobler-web.robdunfey.workers.dev"));
assert.equal(hostedBase({ hostname: "tobler-web.robdunfey.workers.dev", origin: "https://tobler-web.robdunfey.workers.dev" }), "https://tobler-web.robdunfey.workers.dev/hosted/");
assert.equal(CONFIG.osmSnapshotBase, "https://data.asktobler.com/osm/");
assert.equal(CONFIG.voiceBase, "https://asktobler.com/hosted/voice/kokoro-82m-v1.0/", "Node reads Tobler's own voice, never the atlas's (deleted 16 Dec)");
assert.equal(voiceHostedBase({ hostname: "beta.asktobler.com", origin: "https://beta.asktobler.com" }), "https://beta.asktobler.com/hosted/");
assert.equal(voiceHostedBase({ hostname: "pushpingeo.github.io", origin: "https://pushpingeo.github.io" }), "https://asktobler.com/hosted/");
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
// A version's preview address (H6 step 3, 14 Dec) is a tobler-web page: hosted files through it, and the preview's
// versions talk to the preview's API. Nothing that only looks like one counts.
assert.equal(hostedBase({ hostname: "3f2a9c1b-tobler-web.robdunfey.workers.dev", origin: "https://3f2a9c1b-tobler-web.robdunfey.workers.dev" }), "https://3f2a9c1b-tobler-web.robdunfey.workers.dev/hosted/");
assert.equal(apiFor({ hostname: "3f2a9c1b-tobler-web.robdunfey.workers.dev" }), API);
assert.equal(apiFor({ hostname: "3f2a9c1b-tobler-web-beta.robdunfey.workers.dev" }), BETA_API);
assert.ok(isWebHost("3f2a9c1b-tobler-web-beta.robdunfey.workers.dev"));
for (const h of ["3f2a9c1b-tobler-api.robdunfey.workers.dev", "evil-tobler-web.robdunfey.workers.dev", "3f2a9c1b-tobler-web.evil.workers.dev", "3f2a9c1b-tobler-web.robdunfey.workers.dev.evil.com"])
  assert.ok(!isWebHost(h), `${h} isn't a tobler-web page`);
console.log("config tests pass");
