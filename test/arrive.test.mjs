// Words typed on the landing page reach the app once, and only if they're fresh (js/ws/arrive.js, 2 Jan 2027).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../js/ws/arrive.js", import.meta.url), "utf8");
const body = src.slice(src.indexOf("const FRESH_MS"), src.indexOf("export function initArrive")).replace("export function", "function");
const takeWords = new Function("store", `${body}; return takeWords;`)(null);
const box = (v) => { const m = new Map(v == null ? [] : [["ask", v]]); return { get: (k) => m.get(k) ?? null, set: (k, x) => (x == null ? m.delete(k) : m.set(k, x)), m }; };
const now = 1e12, note = (words, age = 1000) => JSON.stringify({ at: now - age, words });

let b = box(note("  Linlithgow Palace "));
assert.equal(takeWords(now, b), "Linlithgow Palace");
assert.equal(takeWords(now, b), null, "once only");
for (const [v, why] of [[null, "none"], [note("x", 3 * 60e3), "old"], [note("x", -5000), "from the future"], ["{", "unreadable"], [note("   "), "empty"], [JSON.stringify({ at: now, words: 5 }), "not words"]]) {
  b = box(v); assert.equal(takeWords(now, b), null, why); assert.equal(b.m.size, 0, `${why}: the note is gone`);
}
assert.equal(takeWords(now, box(note("a".repeat(5000)))).length, 2000);
// The landing page writes the note this reads, and never puts the words in an address.
const page = readFileSync(new URL("../js/aboutpage.js", import.meta.url), "utf8");
assert.match(page, /localStorage\.setItem\("tobler\.ask", JSON\.stringify\(\{ at: Date\.now\(\), words: words \}\)\)/);
assert.ok(!/encodeURIComponent/.test(page));
console.log("ok - words from the landing page: once, fresh, and never in an address");
