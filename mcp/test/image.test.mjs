// The engine's image holds every file the server imports (10 Dec). The Dockerfile copies scripts by name, and on 9 Dec
// a new import (scripts/historic-maps-client.mjs) wasn't added: the container crashed on start, every place tool timed
// out with "Tobler's engine is still starting", and the deploy's live check was the first to notice. This walks the
// server's relative imports (static, and dynamic ones with a literal path) and fails on any file the image lacks.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(dirname(new URL(import.meta.url).pathname), "../..");
const docker = readFileSync(join(root, "mcp/Dockerfile"), "utf8");

// What the image holds: each COPY's sources, relative to the build context (the repo's root). A directory holds
// everything under it.
const held = [];
for (const line of docker.split("\n")) {
  const m = line.match(/^COPY\s+(.+)$/);
  if (!m) continue;
  const parts = m[1].trim().split(/\s+/).filter((p) => !p.startsWith("--"));
  parts.pop(); // the destination: every COPY today puts a source at the same path under /app
  held.push(...parts);
}
const copied = (rel) => held.some((h) => rel === h || rel.startsWith(h.replace(/\/$/, "") + "/"));

// The build only sees what the root .dockerignore lets through (an allow-list: "**", then "!" lines, then exclusions),
// and a COPY of a file it holds back fails the build (10 Dec: the first fix added the COPY and not the "!" line).
const glob = (p) => new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*") + "$");
const rules = readFileSync(join(root, ".dockerignore"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
  .map((l) => ({ allow: l.startsWith("!"), re: glob(l.replace(/^!/, "")) }));
const sent = (rel) => rules.reduce((ok, r) => (r.re.test(rel) ? r.allow : ok), true); // the last matching line wins
const inImage = (rel) => copied(rel) && sent(rel);

const IMPORT = /(?:import|export)\s[^"'`]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)|^\s*import\s*["']([^"']+)["']/gm;
const seen = new Set();
const missing = [];
function walk(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const rel = relative(root, file);
  if (!inImage(rel)) missing.push(rel);
  if (!/\.(m?js)$/.test(file) || !existsSync(file)) return;
  for (const m of readFileSync(file, "utf8").matchAll(IMPORT)) {
    const spec = m[1] || m[2] || m[3];
    if (!spec || !spec.startsWith(".")) continue; // node: built-ins and packages
    const target = resolve(dirname(file), spec);
    if (target.includes("/node_modules/")) continue;
    if (!existsSync(target)) { missing.push(`${relative(root, target)} (imported by ${rel}, not in the repo)`); continue; }
    walk(target);
  }
}
walk(join(root, "mcp/server.mjs"));

assert.ok(seen.size > 20, `the walk found only ${seen.size} files; the import pattern has stopped matching`);
assert.deepEqual(missing, [], `the engine imports files the image won't hold (each needs a COPY in mcp/Dockerfile and a "!" line in .dockerignore):\n  ${missing.join("\n  ")}`);
console.log(`ok image: ${seen.size} imported files, all in the image`);
