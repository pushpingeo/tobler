// Builds web/dist: the files the site serves, from what git tracks, less what only the repo needs.
// node web/build.mjs   (from the repo root or web/)
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { releaseFromGit } from "../scripts/release-of.mjs";

const web = dirname(fileURLToPath(import.meta.url));
const root = join(web, "..");
const dist = join(web, "dist");

// Never served: the evaluation set (answer sheets), build and test code, the Workers, notes, repo plumbing, and any
// skill the model reads (B3, 5 Dec): only the ones code runs in the page stay served (js/skillref.js PUBLIC_SKILLS).
const SKIP = [/^skills\/(?!(developable-area|video-briefing|cartography)\/)/, /^eval\//, /^scripts\//, /^test\//, /^worker\//, /^web\//, /^mcp\//, /^docs\//, /^\.github\//, /^\./,
  /^CLAUDE\.md$/, /^README\.md$/, /^package(-lock)?\.json$/, /^_headers$/, /^data\/eval_set\.csv$/];
const MAX = 25 * 1024 * 1024; // Workers static assets: 25 MiB a file

export function served(files) { return files.filter((f) => !SKIP.some((re) => re.test(f))); }

// Which version a page is (H6, 14 Dec; js/release.js): a tag in its head, read by pageRelease(). Only the built copy
// carries it, so a checkout's pages read "local".
export function withRelease(html, release) {
  const tag = `<meta name="tobler-release" content="${String(release).replace(/[^\w .-]/g, "")}">`;
  const out = html.replace(/<meta name="tobler-release"[^>]*>\n?/g, "").replace(/<head>\n?/i, (h) => `${h}${tag}\n`);
  if (!out.includes(tag)) throw new Error("no <head> to put the release in");
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = served(execFileSync("git", ["ls-files", "-z"], { cwd: root }).toString().split("\0").filter(Boolean));
  rmSync(dist, { recursive: true, force: true });
  let bytes = 0;
  for (const f of files) {
    const size = statSync(join(root, f)).size;
    if (size > MAX) throw new Error(`${f} is ${size} bytes, over the 25 MiB asset limit`);
    bytes += size;
    mkdirSync(dirname(join(dist, f)), { recursive: true });
    cpSync(join(root, f), join(dist, f));
  }
  cpSync(join(web, "_headers"), join(dist, "_headers"));
  const release = releaseFromGit(root);
  const pages = files.filter((f) => /\.html$/.test(f));
  for (const f of pages) writeFileSync(join(dist, f), withRelease(readFileSync(join(dist, f), "utf8"), release));
  console.log(`web/dist: ${files.length} files, ${(bytes / 1e6).toFixed(1)} MB; release ${release} in ${pages.length} pages`);
}
