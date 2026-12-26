// A person's note and link on a site (js/sitenote.js, 26 Dec): what's accepted, that it survives every copy of a place, that
// the account takes it and refuses a bad one, that the data pack carries it, and that nothing shared, logged or sent to the
// model does.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { readNote, isNote, NOTE_MAX } from "../js/sitenote.js";
import { placeSnapshot } from "../js/projectstore.js";
import { sitePrint } from "../js/projectmerge.js";
import { placeBody, refuseBody } from "../web/accounts/places.mjs";
import { placeEntry } from "../js/sharelog.js";
import { siteNote } from "../js/runsource.js";
import { buildPack } from "../js/datapack.js";

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log("ok", name); };
const at = "2026-12-26T08:00:00.000Z";
const NOTE = { text: "ECU00004736\nDoc 0201", link: "https://www.energyconsents.scot/ApplicationDetails.aspx?cr=ECU00004736", at };
const g = { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.59, 55.97], [-3.59, 55.98], [-3.6, 55.98], [-3.6, 55.97]]] };
const place = (x = {}) => ({ id: "00000000-0000-4000-8000-000000000001", name: "Alpha", alias: "Area 1", kind: "Area", feature: { type: "Feature", properties: {}, geometry: g }, status: "accepted", origin: { method: "drawn" }, edits: [], ...x });

await test("a note, a link or both; empty boxes take it off; a link must be a web address", () => {
  assert.deepEqual(readNote({ text: " ECU1 ", link: "" }, at), { note: { text: "ECU1", at } });
  assert.deepEqual(readNote({ link: "www.example.com/a" }, at), { note: { link: "https://www.example.com/a", at } });
  assert.equal(readNote({ link: "example.com:8080/x" }, at).note.link, "https://example.com:8080/x");
  assert.deepEqual(readNote({ text: "  ", link: " " }, at), { note: null });
  for (const link of ["javascript:alert(1)", "data:text/html,x", "file:///C:/x.pdf", "not a link", "ECU00004736", "https://"]) assert.match(readNote({ link }).error || "", /web address/, link);
  assert.match(readNote({ text: "x".repeat(NOTE_MAX + 1) }).error, /the most is/);
});

await test("it survives the browser's copy and the account's, and a change to it counts as a change", () => {
  assert.deepEqual(placeSnapshot(place({ note: NOTE })).note, NOTE);
  assert.deepEqual(placeBody(placeSnapshot(place({ note: NOTE }))).note, NOTE);
  assert.notEqual(sitePrint(place({ note: NOTE })), sitePrint(place()));
  assert.equal(refuseBody(placeBody(place({ note: NOTE })), place().id), null);
  for (const note of ["ECU", {}, { text: 4 }, { link: "javascript:alert(1)" }, { text: "x".repeat(NOTE_MAX + 1) }]) {
    assert.equal(isNote(note), false);
    assert.match(refuseBody(placeBody(place({ note })), place().id), /note/);
  }
});

await test("the session log's entry for a place leaves it out", () => {
  assert.doesNotMatch(JSON.stringify(placeEntry(place({ note: NOTE }))), /ECU00004736/);
});

const record = () => ({ type: "FeatureCollection", features: [{ type: "Feature", geometry: g, properties: { role: "site", name: "Alpha" } }],
  tobler_run: { id: "R1", place_id: place().id, started_at: at, finished_at: at, skill: {}, site: { name: "Alpha", area_km2: 0.7 }, flags: [], checks: [] } });

await test("a page of its own reads the note from the live site: this browser's, then the account's; never for a shared link", async () => {
  const all = (list) => async () => list, whole = { record: record(), full: true };
  const none = async () => { throw new Error("not asked"); };
  assert.deepEqual(await siteNote(whole, { all: all([{ id: "p", places: [place({ note: NOTE })] }]), fetchFn: none }), { note: NOTE });
  assert.deepEqual(await siteNote({ ...whole, full: false }, { all: none, fetchFn: none }), { note: null });
  const reply = (status, body) => ({ ok: status === 200, status, json: async () => body });
  const account = (place) => async (path) => (path === "/auth/me" ? reply(200, { signed_in: true }) : place);
  // A copy left behind by a move into the account isn't the live site.
  const moved = all([{ id: "p", places: [place({ note: { text: "old" }, moved_at: at })] }]);
  assert.deepEqual(await siteNote(whole, { all: moved, fetchFn: account(reply(200, { body: { note: NOTE } })) }), { note: NOTE });
  assert.match((await siteNote(whole, { all: moved, fetchFn: account(reply(503)) })).error, /503/);
  assert.deepEqual(await siteNote(whole, { all: all([]), fetchFn: async () => reply(200, { signed_in: false }) }), { note: null });
});

await test("the data pack carries it: the site layer, the about table, run.json and the README; without one, nothing is made up", async () => {
  const SQL = await createRequire(import.meta.url)("sql.js")();
  const read = (opts) => {
    const pack = buildPack(record(), { full: true, SQL, now: at, ...opts });
    const db = new SQL.Database(pack.files[`${pack.name}/alpha.gpkg`]);
    return { row: db.exec("SELECT note, link FROM site")[0].values[0], about: Object.fromEntries(db.exec("SELECT key, value FROM about")[0].values),
      run: JSON.parse(pack.files[`${pack.name}/run.json`]).features[0].properties, readme: pack.files[`${pack.name}/README.txt`] };
  };
  const w = read({ note: NOTE });
  assert.deepEqual(w.row, [NOTE.text, NOTE.link]);
  assert.equal(w.about.site_note, NOTE.text); assert.equal(w.about.site_link, NOTE.link);
  assert.equal(w.run.note, NOTE.text); assert.equal(w.run.link, NOTE.link);
  assert.ok(/  ECU00004736\r?\n  Doc 0201\r?\n/.test(w.readme) && w.readme.includes(NOTE.link), w.readme.slice(0, 600));
  const none = read({});
  assert.ok(none.row.every((v) => !v)); assert.equal(none.about.site_note, undefined); assert.ok(!("note" in none.run)); assert.doesNotMatch(none.readme, /Your note/);
  assert.match(read({ noteError: "HTTP 503" }).readme, /couldn't be read/);
});

await test("nothing that writes to the model, a link or MCP reads a place's note", () => {
  for (const f of ["js/placetools.js", "js/share.js", "js/converse.js", "js/ws/chat.js", "js/ws/host.js", "js/ntrrun.js"])
    assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), /\b(p|place|site|x)\.note\b/, f);
});
console.log(`${n} passed`);
