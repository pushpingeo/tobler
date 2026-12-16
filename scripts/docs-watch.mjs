// Keeping the docs (help/) true to the code (Rob, 8 Dec 2026). Each docs page lists, in help/watch.json, the things it
// was written from, each with a short hash of how that thing read when the page was last checked against it.
// test/helpwatch.test.mjs (in npm test) fails when one has changed since, naming the pages to read again.
// The repo's own guides for building (`repo` in help/watch.json, keyed by path; CLAUDE.md since 16 Dec, Rob) are
// watched the same way: a new chat reads CLAUDE.md first and trusts it, so it goes stale silently unless something asks.
//
//   node scripts/docs-watch.mjs                         what's changed, page by page
//   node scripts/docs-watch.mjs reviewed flags.html …   "I've read these pages against the changes": records today's hashes
//   node scripts/docs-watch.mjs reviewed --all
//
// A source is one of:
//   path                 the whole file (use for a skill's SKILL.md, a small file)
//   path#Name            one top-level declaration in a .js or .mjs file (const, function or class), comments left out,
//                        so a page that describes FLAG_LIMIT isn't disturbed by every other edit to its file
//   path.json#a.b        one value in a JSON file, by its keys
//   path.md#version      the version in a skill's front matter
//   folder/              the names in a folder (sorted; not their contents), for "this code lives in these files"
//   folder/pat*tern      the names in a folder that match one * pattern (scripts/browser-*.mjs)
//   private:path…        the same, in the private repo (tobler-skills), read from TOBLER_SKILLS_DIR, worker/private or
//                        ../tobler-skills; left alone, and said so, when that repo isn't there
// Prefer the narrowest source that holds what the page says. A page whose content is worked out in the browser from
// the files a run reads (help/checks.html) says "generated" with where from, and needs no sources for that part.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const WATCH_FILE = "help/watch.json";
const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);

export function privateDir(root = ROOT) {
  return [process.env.TOBLER_SKILLS_DIR, join(root, "worker/private"), join(root, "../tobler-skills")].find((d) => d && existsSync(join(d, "skills"))) || null;
}

// One top-level declaration's text: from its line to the line before the next top-level statement, without comments
// or blank lines, so a reworded comment isn't a change.
export function declarationOf(source, name) {
  const lines = source.split("\n");
  const start = lines.findIndex((l) => new RegExp(`^(export\\s+)?(default\\s+)?(async\\s+)?(const|let|function\\*?|class)\\s+${name}\\b`).test(l));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !/^(export|import|const|let|var|function|async function|class)\b/.test(lines[end])) end++;
  return lines.slice(start, end).map((l) => l.replace(/\s+\/\/ .*$/, "").trimEnd()).filter((l) => l.trim() && !/^\s*\/\//.test(l)).join("\n");
}

// What a source reads as now: { text } or { missing: why } or { skipped: why }.
export function readSource(spec, root = ROOT) {
  let s = spec, base = root;
  if (s.startsWith("private:")) {
    base = privateDir(root);
    if (!base) return { skipped: "the private repo (tobler-skills) isn't here" };
    s = s.slice("private:".length);
  }
  const [path, part] = s.split("#");
  const file = join(base, path);
  const star = path.lastIndexOf("/") >= 0 && path.slice(path.lastIndexOf("/") + 1).includes("*");
  if (path.endsWith("/") || star) {
    const dir = star ? path.slice(0, path.lastIndexOf("/") + 1) : path;
    if (!existsSync(join(base, dir)) || !statSync(join(base, dir)).isDirectory()) return { missing: `${dir} isn't there` };
    const [pre, post] = star ? path.slice(dir.length).split("*") : ["", ""];
    const names = readdirSync(join(base, dir)).filter((n) => n.startsWith(pre) && n.endsWith(post) && n.length >= pre.length + post.length).sort();
    return { text: names.join("\n") };
  }
  if (!existsSync(file)) return { missing: `${path} isn't there` };
  const text = readFileSync(file, "utf8");
  if (!part) return { text };
  if (path.endsWith(".json")) {
    let v = JSON.parse(text);
    for (const k of part.split(".")) { if (v == null || !(k in v)) return { missing: `${path} has no ${part}` }; v = v[k]; }
    return { text: JSON.stringify(v) };
  }
  if (path.endsWith(".md")) {
    const m = text.match(new RegExp(`^---[\\s\\S]*?^${part}:\\s*(.+)$[\\s\\S]*?^---`, "m"));
    return m ? { text: m[1].trim() } : { missing: `${path} has no ${part} in its front matter` };
  }
  const d = declarationOf(text, part);
  return d == null ? { missing: `${path} has no top-level ${part}` } : { text: d };
}

export const readWatch = (root = ROOT) => JSON.parse(readFileSync(join(root, WATCH_FILE), "utf8"));

// Every page's sources against what was recorded: [{ page, source, state: "same" | "changed" | "missing" | "skipped" | "new", why }].
// A repo doc's name is its path (CLAUDE.md); a docs page's is its file in help/.
const entries = (watch) => [...Object.entries(watch.pages || {}), ...Object.entries(watch.repo || {})];
export const shownAs = (watch, page) => (watch?.repo && page in watch.repo ? page : `help/${page}`);

export function status(watch, root = ROOT) {
  const out = [];
  for (const [page, entry] of entries(watch)) {
    for (const [source, recorded] of Object.entries(entry.sources || {})) {
      const now = readSource(source, root);
      const state = now.skipped ? "skipped" : now.missing ? "missing" : !recorded ? "new" : hash(now.text) === recorded ? "same" : "changed";
      out.push({ page, shown: shownAs(watch, page), source, state, why: now.skipped || now.missing || null, reviewed: entry.reviewed || null });
    }
  }
  return out;
}

// Records how each of these pages' sources read today. A private source that can't be read keeps its old hash.
export function markReviewed(watch, pages, today, root = ROOT) {
  for (const page of pages) {
    const entry = watch.pages?.[page] || watch.repo?.[page];
    if (!entry) throw new Error(`${page} isn't in ${WATCH_FILE}`);
    for (const source of Object.keys(entry.sources || {})) {
      const now = readSource(source, root);
      if (now.missing) throw new Error(`${page}: ${now.missing}. Point the page at where that now lives, or take the source out.`);
      if (now.text != null) entry.sources[source] = hash(now.text);
    }
    entry.reviewed = today;
  }
  return watch;
}

// What the test and the report both say for a page that needs reading again.
export function stale(rows) {
  const by = new Map();
  for (const r of rows) if (["changed", "missing", "new"].includes(r.state)) by.set(r.page, [...(by.get(r.page) || []), r]);
  return by;
}
export function staleMessage(by) {
  const lines = ["The docs may no longer match the code. Each page below was written from something that has changed since the page was last read against it:", ""];
  for (const [page, rows] of by) {
    lines.push(`  ${rows[0].shown || `help/${page}`}${rows[0].reviewed ? ` (last read ${rows[0].reviewed})` : ""}`);
    for (const r of rows) lines.push(`    ${r.source}: ${r.state === "missing" ? r.why : r.state === "new" ? "not recorded yet" : "changed"}`);
  }
  lines.push("", "Read each page against the change (git diff shows it), correct the page where it's now wrong, then record that you have:",
    `  node scripts/docs-watch.mjs reviewed ${[...by.keys()].join(" ")}`, "Don't record a page you haven't read: that is the whole check. How it works: scripts/docs-watch.mjs.");
  return lines.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, ...args] = process.argv.slice(2);
  const watch = readWatch();
  if (cmd === "reviewed") {
    const pages = args.includes("--all") ? entries(watch).map(([k]) => k) : args.map((a) => (watch.repo && a in watch.repo ? a : a.replace(/^help\//, "")));
    if (!pages.length) { console.error("Name the pages you've read, or --all."); process.exit(2); }
    const today = new Date().toISOString().slice(0, 10);
    writeFileSync(join(ROOT, WATCH_FILE), JSON.stringify(markReviewed(watch, pages, today), null, 2) + "\n");
    console.log(`Recorded as read on ${today}: ${pages.join(", ")}`);
  } else {
    const rows = status(watch);
    const by = stale(rows);
    const skipped = [...new Set(rows.filter((r) => r.state === "skipped").map((r) => r.source))];
    console.log(by.size ? staleMessage(by) : `Docs: every page's sources read as they did when it was last checked (${rows.filter((r) => r.state === "same").length} sources, ${entries(watch).length} pages, CLAUDE.md included).`);
    if (skipped.length) console.log(`\nNot looked at, because the private repo isn't here: ${skipped.join(", ")}`);
    process.exit(by.size ? 1 : 0);
  }
}
