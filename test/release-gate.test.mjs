// The gate check for a release (H6 step 4): scripts/release-gate.mjs on throwaway git repos and gate runs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { releaseGate } from "../scripts/release-gate.mjs";

const git = (cwd, ...a) => execFileSync("git", a, { cwd, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
function repo(files) {
  const d = mkdtempSync(join(tmpdir(), "rg-"));
  git(d, "init", "-q", "-b", "main"); git(d, "config", "user.email", "t@t"); git(d, "config", "user.name", "t");
  commit(d, files);
  return d;
}
function commit(d, files) {
  for (const [f, c] of Object.entries(files)) { mkdirSync(join(d, f, ".."), { recursive: true }); writeFileSync(join(d, f), c); }
  git(d, "add", "-A"); git(d, "commit", "-qm", "c");
  return git(d, "rev-parse", "HEAD");
}
const report = ({ threshold = "met", regressions = "none", didnt = "", first = "gate-x (against gate-w)" } = {}) =>
  `# Replay gate: ${first}\n\n**Must facts surfaced:** 65 of 65.\n**Threshold (every must fact with a check surfaced):** ${threshold}.\n**Regressions against the last gate run:** ${regressions}.${didnt}\n`;
function gateRun(over = {}, rep = {}) {
  const d = mkdtempSync(join(tmpdir(), "run-"));
  writeFileSync(join(d, "report.md"), report(rep));
  if (over !== null) writeFileSync(join(d, "commits.json"), JSON.stringify({ tobler: T0, tobler_clean: true, skills: S0, skills_clean: true, sites: "all", offline: false, report_only: false, ...over }));
  return d;
}

const tob = repo({ "js/a.js": "1", "docs/d.md": "1" });
const T0 = git(tob, "rev-parse", "HEAD");
const sk = repo({ "skills/x/SKILL.md": "1", "README.md": "1" });
const S0 = git(sk, "rev-parse", "HEAD");
const gate = (run, explained) => releaseGate({ runDir: run, toblerRepo: tob, skillsRepo: sk, explained });

let r = gate(gateRun());
assert.ok(r.ok, `the gated commits themselves: ${r.why}`);

commit(tob, { "docs/d.md": "2", ".github/workflows/x.yml": "y" });
commit(sk, { "README.md": "2" });
r = gate(gateRun());
assert.ok(r.ok, `later commits that can't change an answer: ${r.why}`);

r = gate(gateRun({}, { regressions: "2" }));
assert.ok(!r.ok && /2 regression/.test(r.why.join()), "regressions need Rob's words");
assert.ok(gate(gateRun({}, { regressions: "2" }), "R5's A836: SEPA outage, Rob 14 Dec").ok, "and pass with them");
assert.ok(!gate(gateRun({}, { threshold: "failed, 1 not surfaced" })).ok, "threshold not met");
assert.ok(!gate(gateRun({}, { didnt: "\n**Sites that didn't run:** R5 (timeout)." })).ok, "a site that didn't run");
assert.ok(!gate(gateRun({}, { first: "gate-x (against gate-w), report only: never fails" })).ok, "report-only");
assert.ok(!gate(gateRun(null)).ok, "a run without commits.json");
assert.ok(!gate(gateRun({ sites: ["R1"] })).ok, "some sites only");
assert.ok(!gate(gateRun({ offline: true })).ok, "offline");
assert.ok(!gate(gateRun({ tobler_clean: false })).ok, "uncommitted changes in the gated checkout");

commit(tob, { "catalogue/config/uk.json": "{}" });
r = gate(gateRun());
assert.ok(!r.ok && /catalogue\/config\/uk\.json/.test(r.why.join()), "a catalogue change since the gate");
const T2 = git(tob, "rev-parse", "HEAD");
r = gate(gateRun({ tobler: T2 }));
assert.ok(r.ok, `a gate on the newer commit covers it: ${r.why}`);

commit(sk, { "skills/x/SKILL.md": "2" });
r = gate(gateRun({ tobler: T2 }));
assert.ok(!r.ok && /tobler-skills: .*skills\/x\/SKILL\.md/.test(r.why.join()), "a skill change since the gate");

// A gated commit that isn't on the release's line (a hotfix branch made from elsewhere).
const other = repo({ "js/a.js": "9" });
r = releaseGate({ runDir: gateRun({ tobler: git(other, "rev-parse", "HEAD") }), toblerRepo: tob, skillsRepo: sk });
assert.ok(!r.ok && /isn't/.test(r.why.join()), "a commit not on the line");
console.log("release-gate tests pass");
