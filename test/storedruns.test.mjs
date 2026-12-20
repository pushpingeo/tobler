// Stored runs (B5): what may be stored, the id, the short link, and how a page finds its run.
import assert from "node:assert/strict";
import { encodeRun, SHARE_PREFIX, MAX_LINK } from "../js/share.js";
import { checkCode, runIdOf, holdsSecured, shortLink, storeCode, linkedCode, storesRuns, RUN_ID } from "../js/storedruns.js";
import { linkFor } from "../js/copylink.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${name}`); };
const run = (site = {}) => ({ type: "FeatureCollection", tobler_run: { schema: "tobler-run/1", id: "run-1", site: { name: "Area 1", how_found: "drawn", ...site }, flags: [] }, features: [] });
const web = { hostname: "asktobler.com", origin: "https://asktobler.com" };

await test("a run's code is taken; anything else, and runs with a secured service's data, are refused", async () => {
  const code = await encodeRun(run());
  assert.equal((await checkCode(code)).tobler_run.id, "run-1");
  // tobler-run/3 (the entity, step 4) and /2 are both runs.
  for (const schema of ["tobler-run/2", "tobler-run/3"]) assert.equal((await checkCode(await encodeRun({ ...run(), tobler_run: { ...run().tobler_run, schema } }))).tobler_run.schema, schema);
  for (const bad of ["", "hello", "v1.", "v1.!!!", "v2.abc", SHARE_PREFIX + "a".repeat(MAX_LINK)]) await assert.rejects(checkCode(bad));
  await assert.rejects(checkCode(await encodeRun({ hello: "world" })), /not a Tobler run/);
  await assert.rejects(checkCode(await encodeRun({ tobler_run: { schema: "other/1", id: "x" } })), /not a Tobler run/);
  await assert.rejects(checkCode(await encodeRun(run({ secured: true }))), /secured/);
  // Older runs said it only in words.
  await assert.rejects(checkCode(await encodeRun(run({ how_found: "from your organisation's secured service, layer Sites (\"A\")" }))), /secured/);
  assert.ok(holdsSecured({ features: [{ properties: { origin: { service: { secured: true } } } }] }));
  assert.ok(!holdsSecured({ origin: { service: { secured: false } } }));
});

await test("the id is 128 bits of the code's hash: the same run is one object", async () => {
  const code = await encodeRun(run());
  const id = await runIdOf(code);
  assert.match(id, RUN_ID);
  assert.equal(id, await runIdOf(code));
  assert.notEqual(id, await runIdOf(await encodeRun(run({ name: "Area 2" }))));
});

await test("the short link drops the # and ?p, keeps units and the page", () => {
  const id = "A".repeat(22);
  assert.equal(shortLink("https://asktobler.com/report.html?u=imperial&p=proj-1#v1.xyz", id), `https://asktobler.com/report.html?u=imperial&run=${id}`);
  assert.equal(shortLink("https://asktobler.com/video?voice=lily#v1.xyz", id), `https://asktobler.com/video?voice=lily&run=${id}`);
});

await test("only tobler-web stores runs", () => {
  assert.ok(storesRuns(web));
  assert.ok(storesRuns({ hostname: "tobler-web.robdunfey.workers.dev" }));
  assert.ok(!storesRuns({ hostname: "pushpingeo.github.io" }));
  assert.ok(!storesRuns(undefined));
});

await test("a page reads its # first, else the stored run, and says plainly when a stored link has gone", async () => {
  const code = await encodeRun(run());
  const id = await runIdOf(code);
  let asked = null;
  const store = { [id]: code };
  const fetchFn = async (u) => { asked = u; const k = u.split("/runs/")[1]; return store[k] ? new Response(store[k] + "\n") : new Response("{}", { status: 404 }); };
  assert.equal(await linkedCode({ ...web, hash: "#v1.abc", search: `?run=${id}` }, { fetchFn }), "v1.abc");
  assert.equal(asked, null, "no fetch when the # holds the run");
  assert.equal(await linkedCode({ ...web, hash: "", search: `?u=metric&run=${id}` }, { fetchFn }), code);
  assert.equal(asked, `https://asktobler.com/runs/${id}`);
  assert.equal(await linkedCode({ ...web, hash: "", search: "" }, { fetchFn }), null);
  await assert.rejects(linkedCode({ ...web, hash: "", search: "?run=short" }, { fetchFn }), /isn't complete/);
  await assert.rejects(linkedCode({ ...web, hash: "", search: `?run=${"B".repeat(22)}` }, { fetchFn }), /expired or never existed\. Shared analyses are saved for 90 days/);
  await assert.rejects(linkedCode({ ...web, hash: "", search: `?run=${id}` }, { fetchFn: async () => { throw new TypeError("Failed to fetch"); } }), /couldn't reach/);
});

await test("storeCode posts the code and reads the id; an error comes back in words", async () => {
  const id = "C".repeat(22);
  let sent = null;
  assert.equal(await storeCode("v1.x", { origin: web.origin, fetchFn: async (u, init) => { sent = { u, init }; return Response.json({ id }); } }), id);
  assert.equal(sent.u, "https://asktobler.com/runs"); assert.equal(sent.init.method, "POST"); assert.equal(sent.init.body, "v1.x");
  await assert.rejects(storeCode("v1.x", { origin: web.origin, fetchFn: async () => Response.json({ error: "Too many links made in a minute." }, { status: 429 }) }), /Too many/);
});

await test("Copy link: short where it can be, the long link where not, and why", async () => {
  const long = "https://asktobler.com/report.html?u=metric#v1.x";
  const code = await encodeRun(run());
  const ok = await linkFor(long, code, { loc: web, store: async () => "D".repeat(22) });
  assert.deepEqual([ok.stored, ok.link], [true, `https://asktobler.com/report.html?u=metric&run=${"D".repeat(22)}`]);
  const gh = await linkFor(long, code, { loc: { hostname: "pushpingeo.github.io" }, store: async () => assert.fail("never stored off tobler-web") });
  assert.deepEqual([gh.stored, gh.link, gh.why], [false, long, "elsewhere"]);
  const sec = await linkFor(long, await encodeRun(run({ secured: true })), { loc: web, store: async () => assert.fail("never stored") });
  assert.deepEqual([sec.stored, sec.why], [false, "secured"]);
  const whole = await linkFor(long, code, { loc: web, record: { origin: { service: { secured: true } } }, store: async () => assert.fail("never stored") });
  assert.equal(whole.why, "secured", "the run card's whole record is checked, not only the slimmed code");
  const down = await linkFor(long, code, { loc: web, store: async () => { throw new Error("the store answered 503"); } });
  assert.deepEqual([down.stored, down.link, down.why], [false, long, "failed"]);
});

console.log(`${n} stored-run tests passed`);
