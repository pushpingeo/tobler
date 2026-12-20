// Invariant 16 (Rob, 20 Dec ~17:05): nothing in the workspace runs when it's imported. Finds a module's top-level
// statements (strings, templates, comments and regexes blanked first, so their contents can't confuse it) and reports
// a statement that runs on import, or a declaration whose value touches the page (document, window, storage, timers,
// fetch) as it's made. Functions, arrows and object literals are fine: they run later. Used by
// test/invariants.test.mjs I17; run alone: node scripts/toplevel.mjs <file…>
import { readFileSync, readdirSync } from "node:fs";
// blank strings, templates, comments, regexes; keep newlines
export function blank(src) {
  let out = "", i = 0, prev = "";
  const n = src.length;
  const regexOk = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /\b(return|typeof|case|in|of|void|delete|throw|else|do|yield|await)$/.test(out.slice(-8).trimEnd());
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { while (i < n && src[i] !== "\n") { out += " "; i++; } continue; }
    if (c === "/" && d === "*") { out += "  "; i += 2; while (i < n && !(src[i] === "*" && src[i + 1] === "/")) { out += src[i] === "\n" ? "\n" : " "; i++; } out += "  "; i += 2; continue; }
    if (c === '"' || c === "'") { out += c; i++; while (i < n && src[i] !== c) { if (src[i] === "\\") { out += " "; i++; } out += src[i] === "\n" ? "\n" : " "; i++; } out += c; i++; prev = c; continue; }
    if (c === "`") { out += "`"; i++; let depth = 0;
      while (i < n) { if (src[i] === "\\") { out += "  "; i += 2; continue; }
        if (depth === 0 && src[i] === "`") break;
        if (depth === 0 && src[i] === "$" && src[i + 1] === "{") { out += " ("; i += 2; depth = 1; continue; }
        if (depth > 0) { if (src[i] === "{") depth++; if (src[i] === "}") { depth--; if (!depth) { out += ")"; i++; continue; } } out += src[i]; i++; continue; }
        out += src[i] === "\n" ? "\u0001" : " "; i++; }
      out += "`"; i++; prev = "`"; continue; }
    if (c === "/" && regexOk()) { out += "/"; i++; let cls = false; while (i < n && (src[i] !== "/" || cls)) { if (src[i] === "\\") { out += " "; i++; } else if (src[i] === "[") cls = true; else if (src[i] === "]") cls = false; out += " "; i++; } out += "/"; i++; prev = "/"; continue; }
    out += c; if (!/\s/.test(c)) prev = c; i++;
  }
  return out;
}
// top-level statements: [{ line, text }]
export function topLevel(src) {
  const b = blank(src); const out = []; let depth = 0, start = null, line = 1, startLine = 1;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (c === "\n" || c === "\u0001") line++;
    if (depth === 0 && start === null && /\S/.test(c)) { start = i; startLine = line; }
    if ("({[".includes(c)) depth++;
    else if (")}]".includes(c)) depth--;
    const end = depth === 0 && start !== null && (c === ";" || (c === "}" && /^\s*(function|async function|class|export (default )?(async )?function|export class)\b/.test(b.slice(start, i))) || (c === "\n" && !/[=,(\[{?:+\-*/&|.]\s*$/.test(b.slice(start, i)) && !/^\s*[.?:)\]}+\-*/&|,=]/.test(b.slice(i + 1, i + 200).replace(/^\n+/, ""))));
    if (end) { out.push({ line: startLine, text: b.slice(start, i + 1).trim() }); start = null; }
  }
  return out;
}
const SIDE = /\b(document|window|localStorage|sessionStorage|navigator|location)\s*\.|\b(addEventListener|setTimeout|setInterval|queueMicrotask|requestAnimationFrame|fetch)\s*\(/;
export function offences(src) {
  const bad = [];
  for (const s of topLevel(src)) {
    const t = s.text;
    if (/^(import|export\s+\*|export\s*\{)/.test(t)) continue;
    const decl = /^(export\s+)?(default\s+)?(const|let|var|async\s+function|function\*?|class)\b/.test(t);
    if (/^(export\s+)?(default\s+)?(async\s+function|function\*?|class)\b/.test(t)) continue;
    const init = t.replace(/^(export\s+)?(const|let|var)\s+[^=]*=\s*/, "");
    if (decl && /^(async\s*)?(\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>|^(async\s+)?function\b|^\{/.test(init)) continue;
    if (decl) { if (SIDE.test(t.replace(/typeof\s+(window|document|navigator|localStorage)/g, ""))) bad.push({ line: s.line, why: "a declaration that touches the page", text: t.slice(0, 100) }); continue; }
    if (/^export\s+default\b/.test(t)) continue;
    if (/^["']use strict["']/.test(t)) continue;
    bad.push({ line: s.line, why: "a statement that runs on import", text: t.slice(0, 100) });
  }
  return bad;
}
if (process.argv[1]?.endsWith("toplevel.mjs") && process.argv[2]) for (const f of process.argv.slice(2)) for (const o of offences(readFileSync(f, "utf8"))) console.log(`${f}:${o.line} ${o.why}: ${o.text.replace(/\s+/g, " ")}`);
