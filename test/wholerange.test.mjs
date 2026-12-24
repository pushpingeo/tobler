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
const plain = new Response("whole file"); assert.equal(await from(plain)("u"), plain, "anything else is handed on untouched");
console.log("wholerange tests passed");
