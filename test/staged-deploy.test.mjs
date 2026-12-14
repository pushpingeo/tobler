// The staged deploy's order (H6 step 3, 14 Dec): scripts/staged-deploy.sh against a stand-in for wrangler that records
// its calls. Nothing serves until CHECK passes; a failed check leaves (or puts back) the old version at 100%; a failed
// live check after promoting rolls back; a page with no preview address isn't promoted.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = new URL("../scripts/staged-deploy.sh", import.meta.url).pathname;
const OLD = "aaaaaaaa-0000-0000-0000-000000000001", NEW = "bbbbbbbb-0000-0000-0000-000000000002";
const dir = mkdtempSync(join(tmpdir(), "staged-"));
const log = join(dir, "calls.log");
writeFileSync(join(dir, "npx"), `#!/usr/bin/env bash
shift
echo "wrangler $*" >> "${log}"
case "$1 $2" in
  "deployments status") echo '{"versions":[{"version_id":"${OLD}","percentage":100}]}';;
  "versions upload") pv=""; [ -n "$FAKE_PREVIEW" ] && pv=',"preview_url":"https://bbbbbbbb-x.robdunfey.workers.dev"'; echo "{\\"type\\":\\"version-upload\\",\\"version_id\\":\\"${NEW}\\"$pv}" >> "$WRANGLER_OUTPUT_FILE_PATH";;
esac
`);
chmodSync(join(dir, "npx"), 0o755);

function run(env) {
  writeFileSync(log, "");
  let code = 0;
  try { execFileSync("bash", [SCRIPT], { cwd: dir, env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, WORKER: "x", STAGE_WAIT: "0", ENV_NAME: "", CHECK: "true", ...env }, stdio: "pipe" }); }
  catch (e) { code = e.status; }
  return { code, calls: readFileSync(log, "utf8").trim().split("\n").filter((l) => !/deployments status|triggers deploy/.test(l)) };
}
const promote = `wrangler versions deploy ${NEW}@100%`;

if (!existsSync("/bin/bash") && !existsSync("/usr/bin/bash")) { console.log("staged-deploy: skipped (no bash)"); process.exit(0); }

let r = run({ FAKE_PREVIEW: "1", ENV_NAME: "beta", CHECK: `[ "$VERSION" = ${NEW} ] && [ -n "$PREVIEW_URL" ] && [ -z "$OVERRIDE" ]` });
assert.equal(r.code, 0, "a version with a preview address is checked there, then promoted");
assert.deepEqual(r.calls, ["wrangler versions upload --env beta", `wrangler versions deploy --env beta ${NEW}@100% --yes --message checked: ${NEW}`]);

r = run({ CHECK: `[ "$OVERRIDE" = 'x="${NEW}"' ] && [ -z "$PREVIEW_URL" ]` });
assert.equal(r.code, 0, "without a preview address: 0% beside the old, the override, then promoted");
assert.match(r.calls[1], new RegExp(`versions deploy ${OLD}@100% ${NEW}@0%`));
assert.ok(r.calls[2].startsWith(promote));

r = run({ CHECK: "false" });
assert.equal(r.code, 1, "a failed check fails the deploy");
assert.ok(!r.calls.some((c) => c.startsWith(promote)), "and never promotes");
assert.match(r.calls.at(-1), new RegExp(`versions deploy ${OLD}@100% --yes`), "the old version goes back to 100% alone");

r = run({ FAKE_PREVIEW: "1", FORCE_FAIL: "yes" });
assert.equal(r.code, 1, "FORCE_FAIL fails a check that passed");
assert.deepEqual(r.calls, ["wrangler versions upload"], "nothing deployed: the old version never stopped serving");

r = run({ NEED_PREVIEW: "yes" });
assert.equal(r.code, 1, "a page with no preview address can't be checked, so isn't promoted");
assert.deepEqual(r.calls, ["wrangler versions upload"]);

r = run({ FAKE_PREVIEW: "1", AFTER: "false" });
assert.equal(r.code, 1, "a failed live check after promoting");
assert.match(r.calls.at(-1), new RegExp(`wrangler rollback ${OLD} --yes`), "rolls back to the old version");

r = run({ FAKE_PREVIEW: "1", SECRETS: "/tmp/s.json", MESSAGE: "tobler abc" });
assert.equal(r.calls[0], "wrangler versions upload --secrets-file /tmp/s.json --message tobler abc", "secrets go in with the version");
console.log("staged-deploy tests pass");
