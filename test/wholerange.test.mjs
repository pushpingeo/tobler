// A part of a file that arrives short is asked for again, past the cache (js/wholerange.js).
import assert from "node:assert/strict";
import { wholeRanges } from "../js/wholerange.js";
const part = (bytes, said) => new Response(new Uint8Array(bytes), { status: 206, headers: { "content-range": `bytes 100-${99 + said}/5000`, etag: "x" } });
const asks = [], from = (...answers) => wholeRanges(async (url, init) => { asks.push(init); return answers.shift(); });
let r = await from(part(32, 32))("u", { headers: { Range: "bytes=100-131" } });
assert.equal((await r.arrayBuffer()).byteLength, 32); assert.equal(r.headers.get("etag"), "x"); assert.equal(asks.length, 1, "a whole answer is asked for once");
asks.length = 0; r = await from(part(12, 32), part(32, 32))("u", { headers: { Range: "bytes=100-131" } });
assert.equal((await r.arrayBuffer()).byteLength, 32); assert.equal(r.status, 206); assert.equal(asks[1].cache, "no-store"); assert.equal(asks[1].headers.Range, "bytes=100-131");
await assert.rejects(from(part(12, 32), part(12, 32))("u", {}), /cut short/);
// The whole file for a part (F138): never read. Its body is cancelled and the part asked for again; twice is an error.
let dropped = 0;
const all = () => new Response(new ReadableStream({ cancel() { dropped++; } }), { status: 200 });
asks.length = 0; r = await from(all(), part(32, 32))("u", { headers: { Range: "bytes=100-131" } });
assert.equal(r.status, 206); assert.equal((await r.arrayBuffer()).byteLength, 32); assert.equal(dropped, 1, "cancelled, not read"); assert.equal(asks[1].cache, "no-store");
r = await from(all(), part(32, 32))("u", { headers: new Headers({ range: "bytes=100-131" }) }); assert.equal(r.status, 206, "a Headers object's Range counts too");
dropped = 0; await assert.rejects(from(all(), all())("u", { headers: { range: "bytes=100-131" } }), /whole file kept arriving/); assert.equal(dropped, 2);
await assert.rejects(from(all(), part(12, 32))("u", { headers: { range: "bytes=100-131" } }), /whole file kept arriving/);
// The FlatGeobuf bundle reads through it, whatever fetch the caller has at the time (F137: every check's reads).
{
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../js/vendor/flatgeobuf.js", import.meta.url), "utf8");
  assert.ok(src.includes("kept arriving cut short"), "js/vendor/flatgeobuf.js is built with js/wholerange.js under its fetch (node scripts/build-vendor.mjs)");
  assert.ok(src.includes(readFileSync(new URL("../js/wholerange.js", import.meta.url), "utf8").match(/"the whole file kept arriving[^"]*"/)[0]), "and with today's js/wholerange.js: rebuild the bundle after changing it");
  assert.equal((src.match(/[^.\w$]fetch\(/g) || []).filter((m) => m !== ".fetch(").length, 0, "no bare fetch is left in the bundle");
}
const plain = new Response("whole file"); assert.equal(await from(plain)("u"), plain, "a whole file that was asked for whole is handed on untouched");
console.log("wholerange tests passed");
