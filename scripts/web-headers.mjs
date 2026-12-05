// tobler-web's headers (web/_headers), for local servers and browser checks (5 Dec, B2's leftover).
// The report and briefing pages are cross-origin isolated by these headers on tobler-web; coi-sw.js and js/isolate.js
// did it on GitHub Pages and are retired. A check that serves the repo itself adds the same headers from the same
// file, so it tests what tobler-web serves and there's one list to keep.
// Covers what _headers uses: exact paths, a trailing "*", and ":name" placeholders for one path segment.
import { readFileSync } from "node:fs";

const FILE = new URL("../web/_headers", import.meta.url);

export function parseHeaders(text) {
  const rules = []; let cur = null;
  for (const raw of text.split("\n")) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    if (!/^\s/.test(raw)) { cur = { pattern: raw.trim(), headers: {} }; rules.push(cur); continue; }
    const i = raw.indexOf(":"); if (!cur || i < 0) continue;
    cur.headers[raw.slice(0, i).trim()] = raw.slice(i + 1).trim();
  }
  return rules.map((r) => ({ ...r, re: toRegExp(r.pattern) }));
}

function toRegExp(pattern) {
  const esc = pattern.split(/(\*|:[A-Za-z]\w*)/).map((part) => part === "*" ? ".*" : part.startsWith(":") ? "[^/]+" : part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("");
  return new RegExp(`^${esc}$`);
}

let cached = null;
// The headers tobler-web sends for a path (no query), every matching rule's, later rules winning.
export function headersFor(path, rules = (cached ??= parseHeaders(readFileSync(FILE, "utf8")))) {
  const out = {};
  for (const r of rules) if (r.re.test(path)) Object.assign(out, r.headers);
  return out;
}
