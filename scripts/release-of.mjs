// The release name of a checkout (js/release.js): a release tag at HEAD ("v1"), else "preview <commit date> <commit>",
// else "local" (no git, or tracked files changed since the commit, so the commit wouldn't say what ran).
// TOBLER_RELEASE overrides it (release.yml, step 4), and must be one of the three shapes.
//   node scripts/release-of.mjs                 prints the name
//   node scripts/release-of.mjs --json <file>   writes { "release": name } (mcp-deploy.yml: mcp/release.json)
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { releaseName, checkedRelease, RELEASE_TAG, LOCAL } from "../js/release.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export function releaseFromGit(cwd = root, env = process.env) {
  if (env.TOBLER_RELEASE) {
    const r = checkedRelease(env.TOBLER_RELEASE);
    if (r === LOCAL && env.TOBLER_RELEASE !== LOCAL) throw new Error(`TOBLER_RELEASE "${env.TOBLER_RELEASE}" isn't a release name`);
    return r;
  }
  const git = (...a) => execFileSync("git", a, { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  try {
    if (git("status", "--porcelain", "--untracked-files=no")) return LOCAL;
    const tag = git("tag", "--points-at", "HEAD").split("\n").filter((t) => RELEASE_TAG.test(t)).sort(byVersion).at(-1) || null;
    const [secs, commit] = git("log", "-1", "--format=%ct %H").split(" ");
    return releaseName({ tag, date: new Date(Number(secs) * 1000).toISOString(), commit });
  } catch { return LOCAL; }
}

// v1 < v1.1 < v2
function byVersion(a, b) {
  const n = (t) => t.slice(1).split(".").map(Number);
  const [x, y] = [n(a), n(b)];
  return (x[0] - y[0]) || ((x[1] || 0) - (y[1] || 0));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const name = releaseFromGit();
  const i = process.argv.indexOf("--json");
  if (i > 0) { writeFileSync(process.argv[i + 1], JSON.stringify({ release: name }) + "\n"); console.log(`${process.argv[i + 1]}: ${name}`); }
  else console.log(name);
}
