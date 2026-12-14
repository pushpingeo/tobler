// The gate check for a release (H6 step 4, 14 Dec; release design point 4): release.yml refuses to tag and deploy a
// release unless a replay gate run covers what it ships.
//
//   node scripts/release-gate.mjs --run <tobler-skills>/eval/replay/runs/<label> --tobler <repo> --skills <repo>
//        [--explained "<Rob's words on the regressions>"]
//
// Both repos are checked out at the commits to be tagged (HEAD). It passes when:
//   - the run's report met the threshold, named no site that didn't run, and found no regression, or found some and
//     --explained says why (Rob's words, copied into the release's notes);
//   - the run was a full gate (every site, live, not report-only) and says which commits it gated (commits.json);
//   - each gated commit is the commit to be tagged or an earlier one on its line, and nothing that can change an answer
//     changed between them: in tobler, js/, catalogue/ and data/ (the run, checks, reach, data tools, reference data)
//     and skills/; in tobler-skills, skills/ and src/ (the skills and prompts the model reads).
// It prints what it found and exits 1 with the reasons otherwise.
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const ANSWER_PATHS = { tobler: ["js/", "catalogue/", "data/", "skills/"], skills: ["skills/", "src/"] };

const git = (cwd, ...a) => execFileSync("git", a, { cwd, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

// What changed between the gated commit and the one to be tagged, in paths that can change an answer.
export function answerChanges(repo, from, to, paths) {
  try { git(repo, "merge-base", "--is-ancestor", from, to); }
  catch { return { ok: false, why: `${from.slice(0, 7)} isn't ${to.slice(0, 7)} or an earlier commit on its line (or isn't in this checkout's history)` }; }
  const changed = git(repo, "diff", "--name-only", from, to).split("\n").filter(Boolean);
  const hits = changed.filter((f) => paths.some((p) => f.startsWith(p)));
  return hits.length ? { ok: false, why: `${hits.length} file(s) that can change an answer changed since the gate: ${hits.slice(0, 8).join(", ")}${hits.length > 8 ? "…" : ""}` }
    : { ok: true, changed: changed.length };
}

export function readGate(runDir) {
  const report = readFileSync(`${runDir}/report.md`, "utf8");
  const commits = existsSync(`${runDir}/commits.json`) ? JSON.parse(readFileSync(`${runDir}/commits.json`, "utf8")) : null;
  const regressions = /\*\*Regressions against the last gate run:\*\* none\./.test(report) ? 0
    : Number((report.match(/\*\*Regressions against the last gate run:\*\* (\d+)/) || [])[1] ?? NaN);
  return {
    label: runDir.split("/").filter(Boolean).at(-1),
    threshold: /\*\*Threshold[^*]*\*\* met\./.test(report),
    regressions,
    didntRun: /\*\*Sites that didn't run:\*\*/.test(report),
    reportOnly: /report only/i.test(report.split("\n")[0]),
    commits,
  };
}

export function releaseGate({ runDir, toblerRepo, skillsRepo, explained = "" }) {
  const why = [];
  if (!existsSync(`${runDir}/report.md`)) return { ok: false, why: [`no gate run at ${runDir}`] };
  const g = readGate(runDir);
  if (!g.threshold) why.push("the gate's threshold wasn't met (a must fact with a check not surfaced)");
  if (g.didntRun) why.push("a site didn't run in the gate");
  if (g.reportOnly) why.push("the gate run was report-only");
  if (!Number.isFinite(g.regressions)) why.push("couldn't read the gate's regressions line");
  else if (g.regressions > 0 && !explained.trim()) why.push(`the gate found ${g.regressions} regression(s) and none is explained (pass Rob's words as explained)`);
  const c = g.commits;
  if (!c) why.push("the gate run doesn't say which commits it gated (commits.json: gate runs from 14 Dec on)");
  else {
    if (c.offline) why.push("the gate run was offline");
    if (c.report_only) why.push("the gate run was report-only");
    if (c.sites !== "all") why.push(`the gate ran some sites only (${[].concat(c.sites).join(", ")})`);
    if (!c.tobler_clean || !c.skills_clean) why.push("the gate ran on a checkout with changes not in a commit");
    const t = c.tobler ? answerChanges(toblerRepo, c.tobler, git(toblerRepo, "rev-parse", "HEAD"), ANSWER_PATHS.tobler) : { ok: false, why: "no tobler commit" };
    const s = c.skills ? answerChanges(skillsRepo, c.skills, git(skillsRepo, "rev-parse", "HEAD"), ANSWER_PATHS.skills) : { ok: false, why: "no tobler-skills commit" };
    if (!t.ok) why.push(`tobler: ${t.why}`);
    if (!s.ok) why.push(`tobler-skills: ${s.why}`);
  }
  return { ok: why.length === 0, why, gate: g };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const r = releaseGate({ runDir: arg("run"), toblerRepo: arg("tobler") || ".", skillsRepo: arg("skills") || "worker/private", explained: arg("explained") || "" });
  const g = r.gate;
  if (g) console.log(`Gate ${g.label}: threshold ${g.threshold ? "met" : "not met"}, regressions ${g.regressions}; gated tobler ${g.commits?.tobler?.slice(0, 7) || "?"}, tobler-skills ${g.commits?.skills?.slice(0, 7) || "?"}`);
  if (r.ok) console.log("The release is covered by this gate.");
  else { console.log("Not covered:"); for (const w of r.why) console.log(`  - ${w}`); }
  process.exit(r.ok ? 0 : 1);
}
