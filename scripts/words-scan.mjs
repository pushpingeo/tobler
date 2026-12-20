// The words people read (docs/words.md): find retired words in the page, help, result words and MCP descriptions.
// Used by test/words.test.mjs; run it alone to list what's left:  node scripts/words-scan.mjs [file-or-rule…]
// It reads string literals (not comments) in code, visible text and a few attributes in HTML, and string values in
// JSON. It can't tell words a person reads from words sent to the model; those sit on the test's KNOWN list.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const ROOT = new URL("..", import.meta.url).pathname;

// Retired words (docs/words.md glossary). Case-insensitive; each match counts once.
export const RULES = {
  analyst: { re: /(?<!geospatial )\banalyst('s)?\b/gi, use: "AI review (the step) or Tobler (the voice)" },
  judge: { re: /\bjudg(e|es|ed|ing)\b/gi, use: "review, reviewing" },
  "put-away": { re: /\bput\s+(?:[^\s]+\s+)?away\b/gi, use: "close (it stays saved)" },
  kept: { re: /\bkept\b/gi, use: "saved" },
  atlas: { re: /\bthe atlas\b/gi, use: "Tobler's data catalogue, the catalogue" },
  "bring-in": { re: /\b(bring|brought|bringing)\s+(?:[^\s]+\s+)?in\b/gi, use: "add" },
  "must-check": { re: /\bmust-checks?\b/gi, use: "required check" },
  "in-code": { re: /\b(in|by) code\b/gi, use: "by Tobler" },
  preview: { re: /\bon the preview\b|\(trial\b/gi, use: "beta" },
  "not-in-project": { re: /\bnot in a project\b/gi, use: "no project" },
  "quick-picks": { re: /\bquick picks?\b/gi, use: "suggestions" },
  run: { re: /\b(this|the|a|that|each|every|earlier|older|newest|later|shared|your|its|their) runs?\b/gi, use: "analysis, or the skill's name" },
  "short-label": { re: /^(Screens?|Runs?)(?= \(|$)/g, use: "Analyses (n), or the skill's name", label: true },
  screen: { re: /\b(this|the|a|that|each|every|earlier|older|newest|later|its|your|their|whose|one) screens?\b(?!ing)/gi, use: "analysis, or the skill's name" },
};

// What's scanned. Page chrome, result words, help and the words other AIs read.
const ls = (dir, re) => readdirSync(join(ROOT, dir)).filter((n) => re.test(n)).map((n) => `${dir}/${n}`);
export function scannedFiles() {
  return [
    "index.html", "report.html", "series.html", "video.html",
    ...ls("js/ws", /\.js$/),
    "js/sitetree.js", "js/library.js", "js/workingset.js", "js/feedback.js", "js/runbar.js", "js/modellimit.js",
    "js/tabrules.js", "js/storedruns.js", "js/copylink.js", "js/reportpage.js", "js/seriespage.js", "js/videopage.js",
    "js/statement.js", "js/briefing.js", "js/statebadge.js", "js/runreply.js", "js/guide.js", "js/browsercap.js",
    // The outputs (20 Dec, U24): data pack and its page, the headline, out-of-date notes, sheets, re-run notes, links.
    "js/datapack.js", "js/datapage.js", "js/datatables.js", "js/relevance.js", "js/outofdate.js", "js/sheetpage.js",
    "js/mapsheet.js", "js/rundiff.js", "js/qgisconnections.js", "js/share.js", "js/attribution.js", "mcp/desk.mjs",
    ...ls("help", /\.html$/),
    "mcp/tools.json",
  ];
}

// ---- reading what a person could read --------------------------------------------------------------------------
/** String literals in JavaScript, comments skipped; a template's text parts joined with "…" where an expression sat. */
export function jsStrings(src) {
  const out = [];
  let i = 0, line = 1;
  const n = src.length;
  let prev = ""; // last significant character, to tell a regex from a division
  const regexAllowed = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /\b(return|typeof|case|in|of|void|delete|throw|else|do|yield|await)$/.test(src.slice(Math.max(0, i - 8), i).trimEnd());
  const readTemplate = () => { // at the opening backtick; returns text with … for expressions
    const start = line; let text = ""; i++;
    while (i < n && src[i] !== "`") {
      if (src[i] === "\\") { text += src[i + 1] ?? ""; i += 2; continue; }
      if (src[i] === "$" && src[i + 1] === "{") {
        i += 2; let depth = 1; const exprStart = i;
        while (i < n && depth) {
          const c = src[i];
          if (c === "\n") line++;
          if (c === "{") depth++;
          else if (c === "}") depth--;
          else if (c === "'" || c === '"') { const s = readQuoted(c); out.push(s); continue; }
          else if (c === "`") { const t = readTemplate(); out.push(t); continue; }
          if (depth) i++;
        }
        void exprStart; i++; text += "…"; continue;
      }
      if (src[i] === "\n") line++;
      text += src[i++];
    }
    i++;
    return { text, line: start };
  };
  const readQuoted = (q) => {
    const start = line; let text = ""; i++;
    while (i < n && src[i] !== q && src[i] !== "\n") {
      if (src[i] === "\\") { text += src[i + 1] ?? ""; i += 2; continue; }
      text += src[i++];
    }
    i++;
    return { text, line: start };
  };
  while (i < n) {
    const c = src[i];
    if (c === "\n") { line++; i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { i += 2; while (i < n && !(src[i] === "*" && src[i + 1] === "/")) { if (src[i] === "\n") line++; i++; } i += 2; continue; }
    if (c === "'" || c === '"') { out.push(readQuoted(c)); prev = "a"; continue; }
    if (c === "`") { out.push(readTemplate()); prev = "a"; continue; }
    if (c === "/" && regexAllowed()) { // a regex literal: skip it, classes included
      i++; let cls = false;
      while (i < n && src[i] !== "\n") { if (src[i] === "\\") { i += 2; continue; } if (src[i] === "[") cls = true; else if (src[i] === "]") cls = false; else if (src[i] === "/" && !cls) break; i++; }
      i++; while (/[a-z]/.test(src[i] || "")) i++; prev = "a"; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

/** Visible text and the title, placeholder, aria-label and alt attributes of HTML; scripts, styles, svg and code skipped. */
export function htmlStrings(src) {
  const out = [];
  const lineAt = (k) => src.slice(0, k).split("\n").length;
  const body = src.replace(/<(script|style|svg|code|pre)\b[\s\S]*?<\/\1>/gi, (m) => m.replace(/[^\n]/g, " ")).replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
  for (const m of body.matchAll(/<[^>]+>/g)) {
    for (const a of m[0].matchAll(/\b(title|placeholder|aria-label|alt)\s*=\s*"([^"]*)"/gi)) out.push({ text: a[2], line: lineAt(m.index) });
  }
  for (const m of body.matchAll(/>([^<]+)</g)) {
    const t = m[1].replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
    if (t) out.push({ text: t, line: lineAt(m.index) });
  }
  return out;
}

/** Every string value in a JSON document (MCP tool descriptions and the like). */
export function jsonStrings(src) {
  const out = [];
  const walk = (v) => { if (typeof v === "string") out.push({ text: v, line: 0 }); else if (v && typeof v === "object") Object.values(v).forEach(walk); };
  walk(JSON.parse(src));
  return out;
}

export function stringsOf(file, src = readFileSync(join(ROOT, file), "utf8")) {
  if (file.endsWith(".html")) return htmlStrings(src);
  if (file.endsWith(".json")) return jsonStrings(src);
  return jsStrings(src);
}

/** { file: { rule: [{ line, text, match }] } } for every retired word found. */
export function scan(files = scannedFiles()) {
  const found = {};
  for (const f of files) {
    for (const s of stringsOf(f)) {
      const words = /[a-z]{2,}\s+[a-z]/i.test(s.text); // words, not keys; a short label ("Screens (2)") is checked alone
      if (/^(msg|flag note)( [a-z][\w-]*)*$/.test(s.text)) continue; // class lists ("msg analyst plan-card")
      for (const [id, r] of Object.entries(RULES)) {
        if (!words && !r.label) continue;
        for (const m of s.text.matchAll(r.re)) ((found[f] ??= {})[id] ??= []).push({ line: s.line, text: s.text, match: m[0] });
      }
    }
  }
  return found;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const want = process.argv.slice(2);
  const found = scan();
  for (const [f, rules] of Object.entries(found)) {
    for (const [id, hits] of Object.entries(rules)) {
      if (want.length && !want.includes(f) && !want.includes(id)) continue;
      for (const h of hits) console.log(`${f}:${h.line}  [${id}] ${h.match}  …${h.text.slice(0, 140)}`);
    }
  }
}
