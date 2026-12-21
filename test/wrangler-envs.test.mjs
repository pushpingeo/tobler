// The preview's Workers (H6 step 2, 14 Dec): tobler-api-beta repeats tobler-api's vars (an environment doesn't inherit
// them), so they're held in step here; only ALLOWED_ORIGINS differs, and it lists the preview's pages alone.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BETA_HOSTS } from "../js/config.js";

const toml = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
// key = "value" lines of one [table], up to the next table header.
function table(text, name) {
  const at = text.indexOf(`\n[${name}]\n`);
  assert.ok(at >= 0, `[${name}] is there`);
  const rest = text.slice(at + name.length + 4);
  const body = rest.slice(0, rest.search(/\n\[/) >= 0 ? rest.search(/\n\[/) : undefined);
  return Object.fromEntries([...body.matchAll(/^(\w+)\s*=\s*"([^"]*)"/gm)].map((m) => [m[1], m[2]]));
}

const api = toml("worker/wrangler.toml");
const rel = table(api, "vars"), beta = table(api, "env.beta.vars");
const { ALLOWED_ORIGINS: relOrigins, ...relRest } = rel;
const { ALLOWED_ORIGINS: betaOrigins, ...betaRest } = beta;
assert.deepEqual(betaRest, relRest, "tobler-api-beta's vars match tobler-api's (but the origins)");
const bo = betaOrigins.split(",");
for (const h of BETA_HOSTS) assert.ok(bo.includes(`https://${h}`), `the preview's API serves ${h}`);
assert.ok(!bo.includes("https://asktobler.com") && !bo.includes("https://www.asktobler.com"), "and not the release's pages");
for (const h of BETA_HOSTS) assert.ok(!relOrigins.split(",").includes(`https://${h}`), `the release's API doesn't serve ${h}`);
assert.match(api, /\[env\.beta\]\nname = "tobler-api-beta"/);
// Shared counters and logs (Rob, 14 Dec): bound to tobler-api's classes, so the preview has no migrations of its own.
assert.equal((api.match(/script_name = "tobler-api"/g) || []).length, 2);
assert.ok(!/\[\[env\.beta\.migrations\]\]/.test(api));

const web = toml("web/wrangler.toml");
assert.match(web, /\[env\.beta\]\nname = "tobler-web-beta"\nroutes = \[\{ pattern = "beta\.asktobler\.com", custom_domain = true \}\]/);
assert.match(web, /\[\[env\.beta\.r2_buckets\]\]\nbinding = "RUNS"\nbucket_name = "tobler-runs"/);
// Staged deploys (H6 step 3): both APIs say which version answered (live-check.mjs reads it), and tobler-web asks for
// preview addresses (staged-deploy.sh checks its versions there, and won't promote without one).
assert.equal(table(api, "version_metadata").binding, "VERSION");
assert.equal(table(api, "env.beta.version_metadata").binding, "VERSION");
assert.match(web, /^preview_urls = true$/m);
// Accounts on both sites (v3, 21 Dec): one database and one places bucket, and each site's pages hand logs to their own
// API (the release never to the preview's).
const top = web.slice(0, web.indexOf("\n[env.beta]\n")), prev = web.slice(web.indexOf("\n[env.beta]\n"));
const dbId = (t) => (t.match(/binding = "ACCOUNTS"\ndatabase_name = "tobler-accounts"\ndatabase_id = "([0-9a-f-]+)"/) || [])[1];
assert.ok(dbId(top) && dbId(top) === dbId(prev), "the release and the preview bind the same accounts database");
assert.match(top, /binding = "PLACES"\nbucket_name = "tobler-places"/);
assert.match(top, /binding = "API"\nservice = "tobler-api"\nentrypoint = "Accounts"/);
assert.match(prev, /binding = "API"\nservice = "tobler-api-beta"\nentrypoint = "Accounts"/);
const cron = (t) => (t.match(/crons = \["([^"]+)"\]/) || [])[1];
assert.ok(cron(top) && cron(prev) && cron(top) !== cron(prev), "the two daily runs on one database don't start together");
console.log("wrangler environment tests pass");
