// Judging one site's records many times (scripts/desk-repeat.mjs; V7 step 5, 23 Dec 2026).
import assert from "node:assert/strict";
import { onceFetch, onceCall, pool, tally, judgementOf, styleOf, repeatReport } from "../scripts/desk-repeat.mjs";

// Asked once, the same reply after; a byte range and a body are questions of their own; a failure stays a failure.
let n = 0;
const f = onceFetch(async (url, o) => { n++; if (/bad/.test(url)) throw new Error("down"); return new Response(`${url} ${new Headers(o.headers).get("range") || ""} ${n}`, { status: 206, headers: { "content-range": "bytes 0-1/9" } }); });
const a = await f("http://x/a", { headers: { Range: "bytes=0-1" } }), b = await f("http://x/a", { headers: { range: "bytes=0-1" } });
assert.equal(await a.text(), await b.text()); assert.equal(n, 1); assert.equal(b.status, 206); assert.equal(b.headers.get("content-range"), "bytes 0-1/9");
await f("http://x/a", { headers: { Range: "bytes=2-3" } }); assert.equal(n, 2);
await assert.rejects(f("http://x/bad"), /down/); await assert.rejects(f("http://x/bad"), /down/); assert.equal(n, 3);
let m = 0; const c = onceCall(async (x) => ({ x, m: ++m }));
const one = await c({ q: 1 }); one.x.q = 9; assert.deepEqual(await c({ q: 1 }), { x: { q: 1 }, m: 1 }, "a reader can't change what the next is given");

// At most n at once, answers in order, one failure doesn't stop the rest.
let live = 0, most = 0;
const got = await pool([0, 1, 2, 3, 4].map((i) => async () => { live++; most = Math.max(most, live); await new Promise((r) => setTimeout(r, 5)); live--; if (i === 2) throw new Error("no"); return i; }), 2);
assert.equal(most, 2); assert.deepEqual(got.map((x) => x.ok ?? x.failed), [0, 1, "no", 3, 4]);

// A linkage counts for the sources it cites, by a part's id too; one source in two linkages is raised once, at its higher rating.
const record = (flags) => ({ tobler_run: { study: { groups: [{ id: "sources", checks: ["s", "z"] }] }, checks: [{ id: "s", features: [{ fid: "E1", part_fids: ["E2"], name: "Works" }] }, { id: "z" }, { id: "r", features: [{ fid: "E9", name: "School" }] }], flags } });
const fl = (rating, ...evidence) => ({ id: "F-01", linkage: { rating }, evidence });
const js = [record([fl("possible", { fid: "E2" }, { fid: "E9" }), fl("likely", { fid: "E1" }, { check: "s" })]), record([fl("possible", { check: "z" })]), record([])].map(judgementOf);
assert.deepEqual(js[0].linkages[0].sources, ["Works"]);
assert.deepEqual(tally(js).sources, [{ name: "Works", raised: 1, likely: 1 }, { name: "z", raised: 1, likely: 0 }]);
// The countable half of the house style: judging words, tool talk, evidence numbers; plain words count for neither.
const words = (summary) => styleOf({ summary, why: "", data_gaps: [], linkages: [] });
assert.deepEqual([words("The main concern is E7, 0.02 km off, flagged by the screen.").judging, words("The main concern is E7, 0.02 km off, flagged by the screen.").tool], [1, 4]);
assert.deepEqual([words("An old map shows a gas works 180 m away. Ask the council.").judging, words("An old map shows a gas works 180 m away. Ask the council.").tool], [0, 0]);
assert.match(repeatReport([{ effort: "default", sites: [{ site: "a", judgements: js, failed: [], calls: [], other_inputs: 0 }] }], { label: "x" }), /\| Works \| 1 of 3 \| 1 \|/);
console.log("repeat runner tests passed");
