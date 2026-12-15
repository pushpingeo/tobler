// npm test (H15, 14 Dec 2026). Runs every check and every test file, each in its own process, and lists every failure
// at the end, not only the first: the old `a && b && c` chain stopped at the first thrown assertion, often without
// printing "fail", and hid everything after it.
//   node scripts/run-tests.mjs            everything; exit 1 if anything failed
//   node scripts/run-tests.mjs ntrrun     only files whose path contains a word given
// Test files are found, not listed: every test/*.test.mjs and mcp/test/*.test.mjs runs, so a new test file needs no
// line anywhere (and package.json's test line no longer conflicts between chats). The few checks that aren't test
// files are in CHECKS. A file that needs the private skills (tobler-skills, at worker/private or TOBLER_SKILLS_DIR) is
// skipped, and said so, when they aren't there; a skip is never counted as a pass.
import { readdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const CHECKS = [
  "scripts/stamp.mjs --check",
  "scripts/classic-gis.mjs --check",
  "mcp/build-tools.mjs --check",
  "scripts/build-ref-packs.mjs --check",
];
const NEEDS_PRIVATE = new Set(["mcp/test/engine.test.mjs"]);
// TOBLER_SKILLS_DIR, when set, is the only place looked (a wrong one skips, not a silent fallback).
const privateDir = (process.env.TOBLER_SKILLS_DIR ? [process.env.TOBLER_SKILLS_DIR] : ["worker/private", "../tobler-skills"]).find((d) => existsSync(`${d}/src/index.mjs`));

const files = (dir) => readdirSync(dir).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => `${dir}/${f}`);
const only = process.argv.slice(2);
const steps = [...CHECKS, ...files("test"), ...files("mcp/test")].filter((s) => !only.length || only.some((w) => s.includes(w)));

const failed = [], skipped = [];
const t0 = Date.now();
for (const step of steps) {
  const file = step.split(" ")[0];
  if (NEEDS_PRIVATE.has(file) && !privateDir) { skipped.push(`${file} (needs the private skills: worker/private or TOBLER_SKILLS_DIR)`); console.log(`skip  ${file}`); continue; }
  const t = Date.now();
  const r = spawnSync(process.execPath, step.split(" "), { encoding: "utf8", env: { ...process.env, ...(privateDir && !process.env.TOBLER_SKILLS_DIR ? { TOBLER_SKILLS_DIR: privateDir } : {}) }, maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trimEnd();
  const secs = ((Date.now() - t) / 1000).toFixed(1);
  if (r.status === 0) { console.log(`ok    ${step}  (${secs} s) ${out.split("\n").at(-1).slice(0, 100)}`); continue; }
  failed.push({ step, out, status: r.status ?? r.signal });
  console.log(`FAIL  ${step}  (${secs} s, exit ${r.status ?? r.signal})`);
}
const secs = Math.round((Date.now() - t0) / 1000);
console.log(`\n${steps.length - failed.length - skipped.length} passed, ${failed.length} failed, ${skipped.length} skipped, of ${steps.length} (${secs} s)`);
for (const s of skipped) console.log(`skipped: ${s}`);
for (const f of failed) console.log(`\n==== FAILED: ${f.step} (exit ${f.status})\n${f.out.split("\n").slice(-40).join("\n")}`);
if (failed.length) console.log(`\nFailed: ${failed.map((f) => f.step).join(", ")}`);
process.exit(failed.length ? 1 : 0);
