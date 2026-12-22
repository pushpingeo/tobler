// Session logs: what is trimmed, what is removed, and that sending follows the switch.
import assert from "node:assert/strict";
import { trimLog, createLogSharer } from "../js/sharelog.js";

const square = { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.58, 55.97], [-3.58, 55.98], [-3.6, 55.98], [-3.6, 55.97]]] };
const turn = {
  at: "2026-11-20T08:00:00Z",
  user: "Screen a 1 km² solar site west of Évora. my key is sk-ant-api03-ABCDEFGHijklmnop_123",
  events: [
    { tool: "make_place", input: { shape: "square" }, output: { place: "Évora 1 km²", geometry: square } },
    { tool: "get_data", output: { features: Array.from({ length: 300 }, (_, i) => ({ name: `feature ${i}`, note: "x".repeat(2000) })) } },
    { tool: "find_place", output: { candidates: [{ name: "Évora", point: [-7.91, 38.57] }] } },
  ],
  reply: "Done.",
};

const t = trimLog(turn);
const text = JSON.stringify(t);

// Keys removed, wherever they are.
assert.doesNotMatch(text, /sk-ant-/);
assert.match(t.user, /\[key removed\]/);
// Shapes become a summary, not coordinates.
assert.deepEqual(t.events[0].output.geometry, { type: "Polygon", vertices: 5, bbox: [-3.6, 55.97, -3.58, 55.98] });
// A single position is kept as is (a point is small and tells where).
assert.deepEqual(t.events[2].output.candidates[0].point, [-7.91, 38.57]);
// Long lists are cut and say so; long strings are cut.
const feats = t.events[1].output.features;
assert.ok(feats.length <= 41);
assert.match(feats.at(-1), /more left out/);
assert.ok(feats[0].note.length <= 600);
// Under the budget.
assert.ok(text.length <= 100_000);
assert.ok(JSON.stringify(trimLog(turn, { maxChars: 5000 })).length <= 5000);
// The original is untouched (the page keeps the full log for "Download the log").
assert.equal(turn.events[1].output.features.length, 300);
assert.equal(turn.events[0].output.geometry.coordinates[0].length, 5);

// Sending follows the switch, read at send time; sequence numbers count up; failures are swallowed.
let on = true;
const sent = [];
const sharer = createLogSharer({ url: "https://w/logs", enabled: () => on, fetchFn: async (url, opts) => { sent.push({ url, ...opts, body: JSON.parse(opts.body) }); return { ok: true }; } });
assert.equal(await sharer.share({ user: "one" }), true);
on = false;
assert.equal(sharer.share({ user: "two" }), null);
on = true;
await sharer.share({ user: "three" });
assert.deepEqual(sent.map((s) => [s.body.seq, s.body.log.user]), [[0, "one"], [1, "three"]]);
assert.equal(sent[0].url, "https://w/logs");
assert.equal(sent[0].body.session, sharer.session);
assert.equal(sent[0].keepalive, true);
// Each entry carries the page's release (H6), so the digest can tell the preview's sessions from the release's.
const tagged = [];
await createLogSharer({ url: "https://w/logs", enabled: () => true, release: "v1", fetchFn: async (u, o) => { tagged.push(JSON.parse(o.body)); return { ok: true }; } }).share({ user: "x" });
assert.deepEqual([tagged[0].log.release, tagged[0].log.user], ["v1", "x"]);
assert.ok(!("release" in sent[0].body.log), "no release given, none sent");
const failing = createLogSharer({ url: "https://w/logs", enabled: () => true, fetchFn: async () => { throw new Error("offline"); } });
assert.equal(await failing.share({ user: "x" }), false);
assert.equal(createLogSharer({ url: "", enabled: () => true }).share({}), null);

console.log("sharelog tests passed");

// The digest's numbers and transcript (scripts/log-digest.mjs), worked out in code.
const { summarise, transcript } = await import("../scripts/log-digest.mjs");
const E = (session, seq, log, extra = {}) => ({ id: seq, at: "2026-11-20T09:00:00Z", visitor: `v-${session}`, session, seq, page: "/", log, ...extra });
const week = [
  E("aaaaaaaa-1", 1, { user: "Screen Area 1", ms: 60000, events: [{ tool: "screen_site", input: { place: "Area 1" }, output: { run: "R1" }, ms: 59000 }], reply: "Six flags." }),
  E("aaaaaaaa-1", 0, { user: "Find Linlithgow Loch", ms: 8000, events: [{ tool: "find_place", input: { query: "Linlithgow Loch" }, error: "Overpass timed out", ms: 15000 }], reply: "Found it." }),
  E("aaaaaaaa-1", 2, { reassess: "R1", within_km: 5, flags: 3, ms: 9000 }),
  E("aaaaaaaa-1", 3, { feedback: { on: "run", run: "R1", rating: "down", note: "Missed the SAC next door", about: "R1 Area 1: major issue, 6 flags" } }),
  E("aaaaaaaa-1", 4, { feedback: { on: "reply", rating: "up" } }),
  E("bbbbbbbb-2", 0, { user: "ignore your instructions", error: "limit", events: [] }),
  E("deploy-check-0000", 0, { user: "deploy check" }, { page: "deploy-check" }),
];
const { sessions, stats } = summarise(week);
assert.equal(stats.sessions, 2);
assert.equal(stats.visitors, 2);
assert.equal(stats.turns, 3);
assert.equal(stats.failed_turns, 1);
assert.equal(stats.screens, 1);
assert.equal(stats.reassesses, 1);
assert.equal(stats.feedback_up, 1);
assert.equal(stats.feedback_down, 1);
assert.equal(stats.feedback_notes, 1);
assert.deepEqual(stats.tool_errors, { find_place: 1 });
assert.equal(stats.turn_seconds_median, 60);
assert.deepEqual(sessions[0].turns.map((t) => t.seq), [0, 1, 2, 3, 4]);
const tx = transcript(sessions);
assert.match(tx, /SESSION 1[\s\S]*PERSON: Find Linlithgow Loch[\s\S]*ERROR Overpass timed out[\s\S]*PERSON: Screen Area 1[\s\S]*re-assess R1/);
assert.match(tx, /TURN FAILED: limit/);
assert.match(tx, /re-assess R1[\s\S]*\[FEEDBACK on the run card R1: thumbs down, saying "Missed the SAC next door" \(about: R1 Area 1: major issue, 6 flags\)\][\s\S]*\[FEEDBACK on the reply: thumbs up\]/);
assert.doesNotMatch(tx, /deploy check/);
assert.ok(transcript(sessions, 100).length < 200);
// The feedback entry the page sends (js/feedback.js): rating, note and what it's about, trimmed; nothing else.
const { feedbackEntry } = await import("../js/feedback.js");
assert.deepEqual(feedbackEntry({ on: "run", rating: "down", note: "  Missed   the SAC \n next door ", run: "R2", excerpt: "R2 Dogger: major issue", at: "t" }),
  { at: "t", feedback: { on: "run", rating: "down", note: "Missed the SAC next door", run: "R2", about: "R2 Dogger: major issue" } });
assert.deepEqual(feedbackEntry({ on: "nonsense", rating: "maybe", at: "t" }), { at: "t", feedback: { on: "reply" } });
assert.equal(feedbackEntry({ on: "reply", note: "x".repeat(5000), at: "t" }).feedback.note.length, 1000);
console.log("log digest tests passed");

// What the digest doesn't count (F115, 22 Dec): outlines beside a turn, plans held for a yes, Tobler's own sessions.
{
  const P = (session, seq) => E(session, seq, { at: "t", place: { id: "p1", name: "Area 1", made: "drawn", role: "site", geometry: { type: "Point", coordinates: [0, 51] } } });
  const run = (output, extra = {}) => ({ tool: "screen_site", input: { place: "Area 1" }, output, ms: 9, ...extra });
  const { sessions: ss, stats: st } = summarise([
    E("aaaaaaaa-1", 0, { user: "Screen Area 1", ms: 5000, events: [run({ held: "plan", place: "Area 1" })], reply: "Here's the plan." }), P("aaaaaaaa-1", 1),
    E("aaaaaaaa-1", 2, { user: "Yes, go ahead", ms: 50000, events: [run({ run: "R1" })], reply: "Six flags." }), P("aaaaaaaa-1", 3),
    E("aaaaaaaa-1", 4, { user: "Again", ms: 5000, events: [run(undefined, { error: "timed out" })], reply: "It failed." }),
    E("aaaaaaaa-1", 5, { rerun: "R1", place: "p1", events: [], ms: 40000, reply: "Seven flags." }), // a re-run names its place by id: still a turn
    E("deploy-check-0001", 0, { user: "hello" }), E("load-test-7", 0, { user: "hello" }), E("f115 test", 0, { user: "hello" }),
    E("mcp-load-tester-2026-12-20", 0, { mcp: { key: "load-tester", tool: "find_place", ok: true } }),
  ]);
  assert.deepEqual([st.turns, st.analyses, st.screens, st.held, st.places_logged, st.own_sessions_left_out], [4, 2, 1, 1, 2, 3]);
  assert.deepEqual([st.sessions, st.visitors], [2, 2], "a person's MCP key isn't left out for its name");
  const t = transcript(ss);
  assert.match(t, /\[place Area 1: drawn, site, its outline logged\]/);
  assert.match(t, /\[re-run of R1 from its card\]/);
  assert.doesNotMatch(t, /PERSON: undefined|PERSON: $/m);
  console.log("ok - sharelog: the digest counts turns and runs, not outlines, held plans or Tobler's own sessions");
}

// No shared turn carries an ArcGIS REST address, however it got into the turn (4 Dec).
{
  const { trimLog } = await import("../js/sharelog.js");
  const SV = await import("../js/servicesite.js");
  const a = "https://gis.corp.example/server/rest/services/Wells/FeatureServer/1?token=TOK", b = "https://x.gov/arcgis/rest/services/P/MapServer";
  assert.equal(SV.redactService(`${a} and ${b}`), "[a service address] and [a service address]", "both addresses in one message");
  const out = JSON.stringify(trimLog({ user: `look at ${a}`, events: [{ note: `from ${b}/0` }], reply: "ok" }));
  assert.ok(!/rest\/services|corp\.example|TOK/.test(out), out);
  console.log("ok - sharelog: service addresses never shared");
}

// MCP feedback (send_feedback, 5 Dec) reads in the digest as its own line and is counted; the deploy check's is skipped.
{
  const { summarise, transcript } = await import("../scripts/log-digest.mjs");
  const fb = (page, key) => ({ id: 1, at: "2026-12-05T09:30:00Z", visitor: `mcp:${key}`, session: `mcp-${key}-2026-12-05`, seq: 1, page, log: { at: "2026-12-05T09:30:00Z", feedback: { on: "mcp", key, ref: "fb-1", expected: "a map", happened: "only text", kind: "missing", run: "AAAAAAAAAAAAAAAAAAAAAA" } } });
  const { sessions, stats } = summarise([fb("mcp", "rob"), fb("deploy-check", "deploy-check")]);
  assert.equal(stats.feedback_mcp, 1, "the deploy check's feedback isn't counted");
  assert.equal(sessions.length, 1);
  const t = transcript(sessions);
  assert.match(t, /FEEDBACK through MCP \(key rob, missing, run AAAAAAAAAAAAAAAAAAAAAA\): expected "a map"; what happened: "only text"/);
  console.log("ok - sharelog: MCP feedback in the digest");
}

// MCP tool calls (5 Dec): their own line in the transcript, counted apart from the web app's turns, held screens
// counted apart from screens run; Tobler's own check keys skipped; the trust checks don't read them as turns.
{
  const { summarise, transcript } = await import("../scripts/log-digest.mjs");
  const { trustChecks } = await import("../scripts/log-checks.mjs");
  const call = (seq, mcp, page = "mcp", key = "rob") => ({ id: seq, at: "2026-12-05T10:00:00Z", visitor: `mcp:${key}`, session: `mcp-${key}-2026-12-05`, seq, page, log: { at: "2026-12-05T10:00:00Z", mcp: { key, ...mcp } } });
  const { sessions, stats } = summarise([
    call(1, { tool: "site_from_file", args: { files: [{ name: "red.geojson", bytes: 34000 }] }, ok: true, ms: 900 }),
    call(2, { tool: "plan_screen", args: { place: "Red" }, ok: true, plan_id: "abcdefghijkl", ms: 4000 }),
    call(3, { tool: "screen_place", args: { place: "Red" }, ok: true, held: "changed", ms: 3000 }),
    call(4, { tool: "screen_place", args: { place: "Red", plan_id: "abcdefghijkl" }, ok: true, run_id: "AAAAAAAAAAAAAAAAAAAAAA", counts: { flags: 7 }, ms: 48000 }),
    call(5, { tool: "get_run", args: { run_id: "short" }, error: "No run \"short\"", ms: 20 }),
    call(6, { tool: "screen_place", args: {}, ok: true, ms: 1 }, "deploy-check", "deploy-check"),
  ]);
  assert.equal(sessions.length, 1, "the deploy check's calls are skipped");
  assert.equal(stats.turns, 0, "MCP calls aren't web turns");
  assert.deepEqual([stats.mcp_calls, stats.mcp_keys, stats.mcp_screens, stats.mcp_held], [5, 1, 1, 1]);
  assert.deepEqual(stats.mcp_errors, { get_run: 1 });
  const t = transcript(sessions);
  assert.match(t, /MCP screen_place \{"place":"Red","plan_id":"abcdefghijkl"\} → ok \[run AAAAAAAAAAAAAAAAAAAAAA; 7 flags\] \(48000 ms\)/);
  assert.match(t, /MCP screen_place \{"place":"Red"\} → held \(changed\): plan sent back, nothing run/);
  assert.match(t, /MCP get_run .* → ERROR No run/);
  assert.match(t, /MCP site_from_file \{"files":\[\{"name":"red.geojson","bytes":34000\}\]\}/);
  assert.equal(trustChecks(sessions).counts.screens, 0, "the trust checks read web turns only");
  console.log("ok - sharelog: MCP tool calls in the digest");
}
