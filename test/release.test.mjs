// Which version made a run (H6, 14 Dec 2026; js/release.js, scripts/release-of.mjs, web/build.mjs's tag): the names,
// reading them from git and from a page, and the field surviving the share link.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { releaseName, checkedRelease, isRelease, pageRelease, releaseWords, LOCAL } from "../js/release.js";
import { releaseFromGit } from "../scripts/release-of.mjs";
import { withRelease } from "../web/build.mjs";
import { slimRun, encodeRun, decodeRun } from "../js/share.js";
import { imageRelease } from "../mcp/engine.mjs";
import { screenText } from "../mcp/replies.mjs";

// Names.
assert.equal(releaseName({ tag: "v1", date: "2026-12-14", commit: "a1b2c3d4e5" }), "v1", "a release tag wins");
assert.equal(releaseName({ tag: "v1.1" }), "v1.1");
assert.equal(releaseName({ tag: "beta", date: "2026-12-14T19:00:00Z", commit: "A1B2C3D4E5F6" }), "preview 2026-12-14 a1b2c3d", "a tag that isn't a release is ignored");
assert.equal(releaseName({ date: "2026-12-14", commit: "abc" }), LOCAL, "too short a commit");
assert.equal(releaseName({}), LOCAL);
assert.equal(checkedRelease("v2"), "v2");
assert.equal(checkedRelease(" preview 2026-12-14 a1b2c3d "), "preview 2026-12-14 a1b2c3d");
for (const bad of [undefined, null, "", "v1-rc", "preview today", "<b>v1</b>", "v1.1.1"]) assert.equal(checkedRelease(bad), LOCAL, String(bad));
assert.ok(isRelease("v1") && isRelease("v1.1") && !isRelease("preview 2026-12-14 a1b2c3d") && !isRelease(LOCAL));
assert.equal(releaseWords("v1"), "Tobler v1");
assert.equal(releaseWords("preview 2026-12-14 a1b2c3d"), "Tobler preview 2026-12-14 a1b2c3d");
assert.equal(releaseWords(LOCAL), "a local copy of Tobler");
assert.equal(releaseWords(undefined), null, "a run from before the field says nothing");

// A page: the tag tobler-web's build writes, read back; no tag is local.
const doc = (html) => ({ querySelector: (sel) => { const m = html.match(/<meta name="tobler-release" content="([^"]*)">/); return sel.includes("tobler-release") && m ? { getAttribute: () => m[1] } : null; } });
const page = "<!doctype html>\n<html>\n<head>\n<meta charset=\"utf-8\">\n</head><body><header>x</header></body></html>";
const built = withRelease(page, "preview 2026-12-14 a1b2c3d");
assert.match(built, /<head>\n<meta name="tobler-release" content="preview 2026-12-14 a1b2c3d">\n<meta charset/);
assert.equal(withRelease(built, "v1").match(/tobler-release/g).length, 1, "built twice: one tag");
assert.equal(pageRelease(doc(withRelease(page, "v1"))), "v1");
assert.equal(pageRelease(doc(page)), LOCAL, "a checkout's page");
assert.equal(pageRelease(undefined), LOCAL, "no document (Node)");
assert.throws(() => withRelease("<html><body></body></html>", "v1"));

// git: a throwaway repo, committed, tagged and changed.
const dir = mkdtempSync(join(tmpdir(), "release-"));
const git = (...a) => execFileSync("git", a, { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: "2026-12-14T23:30:00Z", GIT_COMMITTER_DATE: "2026-12-14T23:30:00Z" } }).toString().trim();
git("init", "-q"); git("config", "user.email", "t@example.com"); git("config", "user.name", "t");
writeFileSync(join(dir, "a.txt"), "1");
git("add", "a.txt"); git("commit", "-qm", "one");
const sha = git("rev-parse", "HEAD").slice(0, 7);
const env = { ...process.env, TOBLER_RELEASE: "" };
assert.equal(releaseFromGit(dir, env), `preview 2026-12-14 ${sha}`, "the commit's date in UTC");
git("tag", "nightly"); assert.equal(releaseFromGit(dir, env), `preview 2026-12-14 ${sha}`);
git("tag", "v1"); git("tag", "v1.1"); assert.equal(releaseFromGit(dir, env), "v1.1", "the newest release tag at HEAD");
writeFileSync(join(dir, "b.txt"), "untracked"); assert.equal(releaseFromGit(dir, env), "v1.1", "untracked files don't count");
writeFileSync(join(dir, "a.txt"), "2"); assert.equal(releaseFromGit(dir, env), LOCAL, "changed tracked files: not the commit");
assert.equal(releaseFromGit(tmpdir(), env), LOCAL, "not a repo");
assert.equal(releaseFromGit(dir, { TOBLER_RELEASE: "v2" }), "v2", "release.yml's override");
assert.throws(() => releaseFromGit(dir, { TOBLER_RELEASE: "v2-final" }));

// The MCP image's file.
writeFileSync(join(dir, "release.json"), JSON.stringify({ release: "preview 2026-12-14 a1b2c3d" }));
assert.equal(imageRelease(join(dir, "release.json")), "preview 2026-12-14 a1b2c3d");
assert.equal(imageRelease(join(dir, "none.json")), LOCAL);
writeFileSync(join(dir, "bad.json"), "{");
assert.equal(imageRelease(join(dir, "bad.json")), LOCAL);
assert.match(screenText({ site: "S", scope: "x", distances: "y", release: "v1" }), /\nMade by Tobler v1\./);
assert.doesNotMatch(screenText({ site: "S", scope: "x", distances: "y" }), /Made by/);

// The share link's allow-list (lesson 8): the field survives the slim copy and the code.
const record = { type: "FeatureCollection", features: [], tobler_run: { schema: "tobler-run/2", id: "R1", release: "preview 2026-12-14 a1b2c3d", skill: { name: "s", version: "1" }, model: "m",
  flags: [], checked: [], data_gaps: [], site: { name: "S" }, started_at: "x", finished_at: "y", extent: "around", method: "m", summary: "", disclaimer: "", assessments: [] } };
const slim = slimRun(record);
assert.equal(slim.tobler_run.release, "preview 2026-12-14 a1b2c3d");
assert.equal((await decodeRun(await encodeRun(slim))).tobler_run.release, "preview 2026-12-14 a1b2c3d");
delete record.tobler_run.release;
assert.ok(!("release" in slimRun(record).tobler_run), "an older run gets no field");

// An analysis made by a newer Tobler than the page it's opened in (H6, 22 Dec).
{
  const { newerThanPage: n } = await import("../js/release.js");
  const P = (d) => `preview 2026-12-${d} a1b2c3d`;
  assert.equal(n("v5", "v4"), "Made with Tobler v5, which is newer than this page (Tobler v4), so some of it may not show here.");
  assert.match(n("v4.1", "v4"), /is newer/); assert.match(n("v10", "v9.2"), /is newer/);
  assert.match(n(P(22), P(21)), /is newer/); assert.match(n(P(22), "v4"), /may be newer/);
  for (const [a, b] of [["v4", "v4"], ["v4", "v5"], ["v4", "v4.1"], [P(21), P(22)], [P(22), P(22)], ["v5", P(22)], [undefined, "v4"], ["local", "v4"], ["v5", "local"], ["junk", "v4"]]) assert.equal(n(a, b), null, `${a} in ${b}`);
}

console.log("release tests pass");
