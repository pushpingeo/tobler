// What the page remembers of the analyses its account already holds (js/accountplaces.js; H36, 26 Dec): enough never to send
// one twice, and never the analysis itself, which it went on holding after its site was closed.
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createTracker } from "../js/accountplaces.js";
import { textId } from "../js/hashes.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const account = () => { const sent = []; return { sent, putRun: async (id, text) => { sent.push(text); return { status: 200, body: { hash: await textId(text) } }; } }; };
const rec = (o = {}) => ({ type: "FeatureCollection", tobler_run: { id: "R1", place_id: "a", ...o }, features: [] });

await test("an analysis just loaded isn't sent back, even when the save comes at once", async () => {
  const T = createTracker(), api = account(), r = rec();
  T.runSent(r, "as-the-account-names-it");
  assert.equal(await T.saveRun(api, "a", r), "as-the-account-names-it");
  assert.equal(api.sent.length, 0);
});
await test("one made here is sent once, and named as the account names it", async () => {
  const T = createTracker(), api = account(), r = rec();
  const h = await T.saveRun(api, "a", r);
  assert.equal(h, await textId(JSON.stringify(r)));
  assert.equal(await T.saveRun(api, "a", structuredClone(r)), h);
  assert.equal(api.sent.length, 1);
});
await test("the smallest change is sent, under a name of its own", async () => {
  const T = createTracker(), api = account(), r = rec();
  T.runSent(r, "first");
  r.tobler_run.replaced_by = "R2"; // changed the moment after it was noted: the note is of what was loaded
  assert.notEqual(await T.saveRun(api, "a", r), "first");
  assert.equal(api.sent.length, 1);
  delete r.tobler_run.replaced_by;
  assert.equal(await T.saveRun(api, "a", r), "first");
});
await test("what's sent is the analysis as it was when the save was asked for", async () => {
  const T = createTracker(), api = account(), r = rec();
  const going = T.saveRun(api, "a", r);
  r.tobler_run.id = "changed";
  await going;
  assert.equal(JSON.parse(api.sent[0]).tobler_run.id, "R1");
});
await test("one the account refused isn't remembered as kept", async () => {
  const T = createTracker(), api = account(), r = rec();
  assert.equal(await T.saveRun({ putRun: async () => ({ status: 413, body: {} }) }, "a", r), null);
  await T.saveRun(api, "a", r);
  assert.equal(api.sent.length, 1);
});
await test("twenty analyses of 2 MB, loaded and let go, leave next to nothing behind", async () => {
  setFlagsFromString("--expose_gc");
  const gc = runInNewContext("gc");
  const T = createTracker(), held = () => { gc(); gc(); return process.memoryUsage().heapUsed / 1e6; };
  const api = account();
  const before = held();
  for (let i = 0; i < 20; i++) { const r = rec({ id: `R${i}` }); r.features = Array.from({ length: 100000 }, (_, k) => [i + k / 1e5, k]); T.runSent(r, `h${i}`); }
  await T.saveRun(api, "a", rec());
  api.sent.length = 0;
  const grew = held() - before;
  assert.ok(grew < 15, // kept as text they were 40 MB; the last one or two may not be cleared up yet
     `${grew.toFixed(1)} MB more held`);
});
console.log(`${n} runs-sent tests passed`);
