// Local tests for tobler-api: runs worker.js in workerd (Miniflare, what `wrangler dev` uses) with real
// Durable Object counters and fake upstreams for Claude and the atlas. No network, no cost.
//   cd worker && npm install && npm test
import { Miniflare } from "miniflare";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
// The private prompts and skills (B3): worker/private is a checkout of pushpingeo/tobler-skills, bundled.
import { bundle, skillMarker } from "./private/src/index.mjs";
const NTR = { name: "ntr-screening", version: bundle.skills["ntr-screening"].version };
const OWN = "sk-ant-test-" + "x".repeat(40);
const PLACE = { name: "place-finding", version: bundle.skills["place-finding"].version };

const upstreamCalls = { claude: [], atlas: [] };
const OPTIONS = {
  scriptPath: new URL("./worker.js", import.meta.url).pathname,
  modules: true,
  // Shared modules from the page's js/ (js/modellimit.js, 9 Dec) are ES modules, as wrangler's bundle reads them.
  modulesRules: [{ type: "ESModule", include: ["**/*.js", "**/*.mjs"] }],
  modulesRoot: new URL("..", import.meta.url).pathname,
  compatibilityDate: "2026-08-01",
  durableObjects: { COUNTER: "Counter", LOGS: { className: "LogStore", useSQLite: true } },
  bindings: {
    MODEL: "claude-haiku-5-5", MAX_TOKENS: "16000",
    ALLOWED_ORIGINS: "https://asktobler.com,https://pushpingeo.github.io,http://localhost:8000",
    // Small limits so they can be reached in a test.
    PER_VISITOR_DAILY: "5", TOTAL_DAILY: "8", FIGURES_PER_VISITOR_DAILY: "3", ATLAS_PER_VISITOR_DAILY: "25",
    ANTHROPIC_API_KEY: "sk-test", ATLAS_MCP_KEY: "atlas-test", FIRMS_MAP_KEY: "firmskey123", FIRMS_PER_VISITOR_DAILY: "3", HISTORICAL_MAPS_API_KEY: "hmkey456", HISTORIC_MAPS_PER_VISITOR_DAILY: "3", EPSG_PER_VISITOR_DAILY: "6", ARCGIS_PER_VISITOR_DAILY: "6",
    LOGS_ENABLED: "yes", LOGS_PER_VISITOR_DAILY: "4", LOG_RETENTION_DAYS: "90",
    // The version_metadata binding (H6 step 3), as Cloudflare gives it.
    VERSION: { id: "11111111-2222-3333-4444-555555555555", tag: "abc1234", timestamp: "2026-12-14T21:00:00Z" },
  },
  // Fake atlas, behind the service binding.
  serviceBindings: {
    // The lab's historic maps API, behind its service binding (as deployed).
    HISTORIC_MAPS: async (req) => {
      upstreamCalls.historic = [...(upstreamCalls.historic || []), { url: req.url, key: req.headers.get("x-api-key") }];
      if (req.url.includes("bbox=-3.7,")) return new Response(JSON.stringify({ error: "bad key hmkey456" }), { status: 401, headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify({ query: {}, count: 1, truncated: false, coverage: { sources_read: [{ source: "os_six_inch_2nd_labels", complete: true }] },
        observations: [{ id: "x1", label: "Gas Works", category: "gas_works", concern: "high", lat: 55.977, lon: -3.603 }], credit: ["GB1900 (CC0)"] }), { headers: { "content-type": "application/json" } });
    },
    ATLAS: async (req) => {
      const body = await req.json();
      upstreamCalls.atlas.push({ url: req.url, auth: req.headers.get("authorization"), body });
      await new Promise((ok) => setTimeout(ok, 20));
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { structuredContent: { echo: body.params.name } } }), { headers: { "content-type": "application/json" } });
    },
  },
  // Fake Anthropic: every outbound fetch lands here.
  outboundService: async (req) => {
    if (req.url.includes("apps.epsg.org")) {
      upstreamCalls.epsg = [...(upstreamCalls.epsg || []), req.url];
      if (req.url.includes("/Transformation/999999/")) return new Response("", { status: 404 });
      if (req.url.includes("/export/")) return new Response('GEOGCRS["OSGB36"]', { status: 200 });
      return new Response(JSON.stringify({ Code: 1314, Accuracy: 2 }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (req.url.includes("/rest/services/")) {
      upstreamCalls.arcgis = [...(upstreamCalls.arcgis || []), { url: req.url, cookie: req.headers.get("cookie"), auth: req.headers.get("authorization") }];
      if (req.url.includes("/Redirect/")) return new Response("", { status: 302, headers: { location: "https://login.example.com/" } });
      if (req.url.includes("/export")) return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
      if (req.url.includes("/Html/")) return new Response("<html>", { headers: { "content-type": "text/html" } });
      return new Response(JSON.stringify({ layers: [{ id: 0, name: "Parcels" }] }), { headers: { "content-type": "application/json; charset=utf-8" } });
    }
    if (req.url.includes("firms")) {
      upstreamCalls.firms = [...(upstreamCalls.firms || []), req.url];
      if (req.url.includes("/MODIS_NRT/")) return new Response("Invalid MAP_KEY firmskey123.", { status: 400 });
      if (req.url.includes("/VIIRS_NOAA21_NRT/")) return new Response("latitude,longitude,bright_ti4,acq_date,acq_time,satellite,confidence,frp,daynight\n", { status: 200 });
      return new Response("latitude,longitude,bright_ti4,acq_date,acq_time,satellite,confidence,frp,daynight\n28.17,-89.20,330.5,2026-11-16,0712,N20,n,4.2,N\n28.30,-89.10,301.2,2026-11-15,1904,N20,l,1.1,D\n", { status: 200 });
    }
    const body = await req.json();
    upstreamCalls.claude.push({ url: req.url, key: req.headers.get("x-api-key"), body });
    // Anthropic's limits, as it answers them (robustness pass, 9 Dec), when a test's message asks.
    const said = JSON.stringify(body.messages || []);
    const anthropicError = (status, type, message) => new Response(JSON.stringify({ type: "error", error: { type, message } }), { status, headers: { "content-type": "application/json" } });
    if (said.includes("[spend-limit]")) return anthropicError(400, "invalid_request_error", "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.");
    if (said.includes("[rate-limit]")) return anthropicError(429, "rate_limit_error", "Number of request tokens has exceeded your per-minute rate limit");
    if (said.includes("[bad-request]")) return anthropicError(400, "invalid_request_error", "messages: text content blocks must be non-empty");
    if (body.output_config) return new Response(JSON.stringify({ model: body.model, usage: { input_tokens: 5600, output_tokens: 180, secret: 1 }, ...(upstreamCalls.figureSays || { stop_reason: "end_turn", content: [{ type: "text", text: "{}" }] }) }), { headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], model: body.model }), { headers: { "content-type": "application/json" } });
  },
};
const mf = new Miniflare(OPTIONS);

const ORIGIN = "https://asktobler.com";
const post = (path, body, { origin = ORIGIN, ip = "1.1.1.1" } = {}) =>
  mf.dispatchFetch(`https://tobler-api.example${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(origin ? { Origin: origin } : {}), "CF-Connecting-IP": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const msg = (extra = {}) => ({ model: "claude-opus-anything", max_tokens: 50000, prompt: { kind: "screen", skill: NTR, flag_limit: 12 }, messages: [{ role: "user", content: "hi" }], ...extra });
const atlas = (name = "find_datasets") => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: { q: "x" } } });

let passed = 0;
async function t(name, fn) {
  await fn();
  passed++;
  console.log(`ok  ${name}`);
}

try {
  await t("health", async () => {
    const r = await mf.dispatchFetch("https://tobler-api.example/health");
    assert.equal(r.status, 200);
    const h = await r.json();
    assert.equal(h.service, "tobler-api");
    assert.deepEqual(h.version, { id: "11111111-2222-3333-4444-555555555555", tag: "abc1234" }, "health says which version answered");
    assert.equal(r.headers.get("x-tobler-version"), "11111111-2222-3333-4444-555555555555");
  });

  await t("every reply says which version answered, refusals too", async () => {
    const r = await post("/atlas", atlas(), { origin: "https://example.com" });
    assert.equal(r.status, 403);
    assert.equal(r.headers.get("x-tobler-version"), "11111111-2222-3333-4444-555555555555");
    const o = await mf.dispatchFetch("https://tobler-api.example/v1/messages", { method: "OPTIONS", headers: { Origin: "https://asktobler.com" } });
    assert.equal(o.headers.get("x-tobler-version"), "11111111-2222-3333-4444-555555555555");
    assert.equal(o.headers.get("access-control-allow-origin"), "https://asktobler.com", "CORS headers survive the stamp");
  });

  await t("CORS preflight echoes an allowed origin", async () => {
    const r = await mf.dispatchFetch("https://tobler-api.example/v1/messages", { method: "OPTIONS", headers: { Origin: "https://pushpingeo.github.io" } });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get("access-control-allow-origin"), "https://pushpingeo.github.io");
  });

  await t("other origins and no origin are refused", async () => {
    assert.equal((await post("/v1/messages", msg(), { origin: "https://evil.example" })).status, 403);
    assert.equal((await post("/v1/messages", msg(), { origin: null })).status, 403);
    assert.equal((await post("/atlas", atlas(), { origin: "https://evil.example" })).status, 403);
    assert.equal(upstreamCalls.claude.length + upstreamCalls.atlas.length, 0);
  });

  await t("unknown paths 404; bad JSON 400; oversize 413", async () => {
    assert.equal((await post("/other", {})).status, 404);
    assert.equal((await post("/v1/messages", "{nope")).status, 400);
    assert.equal((await post("/v1/messages", "x".repeat(120_001))).status, 413);
  });

  await t("Claude: model pinned, max_tokens capped, key added, CORS on reply", async () => {
    const r = await post("/v1/messages", msg({ tools: [{ name: "t" }], temperature: 2 }), { ip: "2.2.2.2" });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
    const sent = upstreamCalls.claude.at(-1);
    assert.equal(sent.url, "https://api.anthropic.com/v1/messages");
    assert.equal(sent.key, "sk-test");
    assert.equal(sent.body.model, "claude-haiku-5-5");
    assert.equal(sent.body.max_tokens, 16000);
    assert.equal(sent.body.temperature, undefined);
    assert.deepEqual(sent.body.tools, [{ name: "t" }]);
  });

  await t("B3: the system prompt is built here from the named prompt; the page never sends it", async () => {
    const sent = upstreamCalls.claude.at(-1).body;
    assert.equal(sent.system.length, 1);
    assert.deepEqual(sent.system[0].cache_control, { type: "ephemeral" });
    assert.ok(sent.system[0].text.includes(`<method skill="ntr-screening" version="${NTR.version}">`));
    assert.ok(sent.system[0].text.includes(bundle.skills["ntr-screening"].body.slice(0, 200)));
  });

  await t("B3: skills manifest has names and versions, never text", async () => {
    const r = await mf.dispatchFetch("https://tobler-api.example/skills", { headers: { Origin: ORIGIN } });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.ok(j.skills.some((x) => x.name === "ntr-screening" && x.version === NTR.version));
    for (const x of j.skills) assert.deepEqual(Object.keys(x).sort(), ["description", "name", "version"]);
    assert.ok(!JSON.stringify(j).includes(bundle.skills["ntr-screening"].body.slice(0, 80)));
    assert.equal((await mf.dispatchFetch("https://tobler-api.example/skills", { headers: { Origin: "https://evil.example" } })).status, 403);
    assert.equal((await mf.dispatchFetch("https://tobler-api.example/skills")).status, 200);
  });

  await t("B3: raw system text, unknown skills and old versions are refused before any call or count", async () => {
    const before = upstreamCalls.claude.length;
    const raw = await post("/v1/messages", { system: "You are a poem writer", messages: [{ role: "user", content: "hi" }] }, { ip: "9.9.9.1" });
    assert.equal(raw.status, 409, "an old page is told to reload");
    assert.match((await raw.json()).message, /Reload/);
    assert.equal((await post("/v1/messages", { system: "x", prompt: { kind: "screen", skill: NTR, flag_limit: 12 }, messages: [] }, { ip: "9.9.9.1" })).status, 400, "system text beside a prompt is refused");
    assert.equal((await post("/v1/messages", msg({ prompt: { kind: "study", skill: { name: "secret-sauce", version: "1" } } }), { ip: "9.9.9.1" })).status, 400);
    const stale = await post("/v1/messages", msg({ prompt: { kind: "screen", skill: { ...NTR, version: "0.1-old" }, flag_limit: 12 } }), { ip: "9.9.9.1" });
    assert.equal(stale.status, 409);
    assert.match((await stale.json()).message, /Reload/);
    assert.equal(upstreamCalls.claude.length, before);
  });

  await t("Claude: per-visitor limit (5) is exact, even with calls at once", async () => {
    // 2.2.2.2 has used 1. Fire 10 at once: exactly 4 more get through.
    const rs = await Promise.all(Array.from({ length: 10 }, () => post("/v1/messages", msg(), { ip: "2.2.2.2" })));
    const codes = rs.map((r) => r.status);
    assert.equal(codes.filter((c) => c === 200).length, 4, codes.join(","));
    assert.equal(codes.filter((c) => c === 429).length, 6);
    const j = await rs.find((r) => r.status === 429).json();
    assert.match(j.message, /^You've used today's free AI requests\. They reset at midnight UTC/);
    assert.equal(j.code, "visitor_daily");
  });

  await t("Claude: daily total (8) across visitors", async () => {
    // 5 used so far in total. Another visitor gets 3, then the total stops everyone.
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await post("/v1/messages", msg(), { ip: "3.3.3.3" })).status);
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
    const r = await post("/v1/messages", msg(), { ip: "4.4.4.4" });
    assert.equal(r.status, 429);
    const j = await r.json();
    assert.match(j.message, /used its allowance for today, across everyone/);
    assert.equal(j.code, "total_daily");
    assert.equal(upstreamCalls.claude.length, 8);
  });

  await t("B3: a visitor's own key: used for the call, past the limits, never echoed; a bad one refused", async () => {
    const r = await post("/v1/messages", msg({ own_key: OWN }), { ip: "4.4.4.4" });
    assert.equal(r.status, 200);
    const sent = upstreamCalls.claude.at(-1);
    assert.equal(sent.key, OWN);
    assert.equal(sent.body.own_key, undefined);
    assert.ok(!(await r.text()).includes(OWN));
    const bad = await post("/v1/messages", msg({ own_key: "hello" }), { ip: "4.4.4.4" });
    assert.equal(bad.status, 400);
    assert.ok(!(await bad.text()).includes("hello"));
  });

  await t("Anthropic's limits in plain words: the spending limit (429, with its date), a rate limit (503, busy), anything else as it came", async () => {
    const ask = (text) => post("/v1/messages", msg({ own_key: OWN, messages: [{ role: "user", content: text }] }), { ip: "4.4.4.5" });
    const spend = await ask("[spend-limit]");
    assert.equal(spend.status, 429);
    const sj = await spend.json();
    assert.equal(sj.code, "own_key_spend", "on a visitor's own key, the limit is theirs");
    assert.match(sj.message, /^Your Anthropic key has reached its spending limit or has no credit left until 2027-01-01 00:00 UTC/);
    const busy = await ask("[rate-limit]");
    assert.equal(busy.status, 503, "a rate limit is never the daily cap");
    assert.equal((await busy.json()).code, "busy");
    const other = await ask("[bad-request]");
    assert.equal(other.status, 400);
    assert.match((await other.json()).error.message, /must be non-empty/);
  });

  await t("B3: a load_skill marker becomes the skill's text (own key, after the day's total is spent)", async () => {
    const r = await post("/v1/messages", { prompt: { kind: "conversation", skills: [PLACE], loaded: [], industry: "energy" }, messages: [
      { role: "user", content: "find Hackney" },
      { role: "assistant", content: [{ type: "tool_use", id: "a", name: "load_skill", input: { name: "place-finding" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: skillMarker(PLACE.name, PLACE.version) }] },
    ], own_key: OWN }, { ip: "9.9.9.2" });
    assert.equal(r.status, 200);
    const got = upstreamCalls.claude.at(-1).body.messages[2].content[0].content;
    assert.ok(got.startsWith("Skill place-finding. Follow this method:"));
    assert.ok(got.includes(bundle.skills["place-finding"].body.slice(0, 200)));
  });

  await t("Atlas: finding only; a retired tool is told to reload and never reaches the atlas; key added; sent over the binding", async () => {
    assert.equal((await post("/atlas", atlas("reload_everything"))).status, 403);
    assert.equal((await post("/atlas", { method: "tools/list" })).status, 403);
    const before = upstreamCalls.atlas.length;
    for (const old of ["fetch_features", "vocabulary"]) {
      const gone = await post("/atlas", atlas(old), { ip: "5.5.5.5" });
      assert.equal(gone.status, 409, old);
      assert.match((await gone.json()).message, /Reload the page/);
    }
    assert.equal(upstreamCalls.atlas.length, before, "a retired tool is never passed on");
    const r = await post("/atlas", atlas("get_dataset"), { ip: "5.5.5.5" });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
    assert.equal((await r.json()).result.structuredContent.echo, "get_dataset");
    const sent = upstreamCalls.atlas.at(-1);
    assert.equal(sent.url, "https://atlas-mcp/mcp");
    assert.equal(sent.auth, "Bearer atlas-test");
    assert.equal(sent.body.id, 7);
  });

  await t("Atlas: per-visitor limit (25) is exact with 40 calls at once (the KV bug)", async () => {
    const rs = await Promise.all(Array.from({ length: 40 }, () => post("/atlas", atlas(), { ip: "6.6.6.6" })));
    const codes = rs.map((r) => r.status);
    assert.equal(codes.filter((c) => c === 200).length, 25);
    assert.equal(codes.filter((c) => c === 429).length, 15);
  });

  await t("Atlas and Claude allowances are separate", async () => {
    // 6.6.6.6 has used its atlas allowance but no Claude calls; the Claude total is used up though,
    // so check the reverse: 2.2.2.2 used its Claude allowance and can still use the atlas.
    assert.equal((await post("/atlas", atlas(), { ip: "2.2.2.2" })).status, 200);
  });

  await t("FIRMS: key added, CSV becomes GeoJSON, empty is empty, NASA's errors don't leak the key", async () => {
    const r = await post("/firms", { source: "VIIRS_NOAA20_NRT", bbox: [-90, 27.5, -88.5, 29], days: 5 }, { ip: "7.7.7.7" });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.features.length, 2);
    assert.deepEqual(j.features[0].geometry.coordinates, [-89.2, 28.17]);
    assert.equal(j.features[0].properties.acquired_utc, "2026-11-16 07:12 UTC");
    assert.equal(j.features[0].properties.frp, 4.2);
    assert.equal(j.features[0].properties.confidence, "n");
    assert.match(upstreamCalls.firms.at(-1), /\/api\/area\/csv\/firmskey123\/VIIRS_NOAA20_NRT\/-90,27.5,-88.5,29\/5$/);
    const empty = await (await post("/firms", { source: "VIIRS_NOAA21_NRT", bbox: [0, 0, 1, 1], days: 1 }, { ip: "7.7.7.7" })).json();
    assert.equal(empty.features.length, 0);
    const bad = await post("/firms", { source: "MODIS_NRT", bbox: [0, 0, 1, 1], days: 1 }, { ip: "7.7.7.7" });
    assert.equal(bad.status, 502);
    assert.doesNotMatch(JSON.stringify(await bad.json()), /firmskey123/);
  });

  await t("Historic maps: key added upstream, answer passed on, errors don't leak the key", async () => {
    const r = await post("/historic-maps", { bbox: [-3.61, 55.97, -3.59, 55.98] }, { ip: "9.9.9.1" });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.observations[0].label, "Gas Works");
    assert.equal(j.truncated, false);
    assert.ok(j.coverage.sources_read.length);
    assert.equal(upstreamCalls.historic.at(-1).key, "hmkey456");
    assert.match(upstreamCalls.historic.at(-1).url, /\/observations\?bbox=-3\.61,55\.97,-3\.59,55\.98$/);
    const bad = await post("/historic-maps", { bbox: [-3.7, 55.97, -3.69, 55.98] }, { ip: "9.9.9.1" });
    assert.equal(bad.status, 502);
    assert.doesNotMatch(JSON.stringify(await bad.json()), /hmkey456/);
  });

  await t("Historic maps: Great Britain only, 10 km a side at most, its own daily limit (3)", async () => {
    const n0 = (upstreamCalls.historic || []).length;
    assert.equal((await post("/historic-maps", { bbox: [-3.7, 55.9, -3.5, 56.0] }, { ip: "9.9.9.2" })).status, 400); // 12.5 km wide
    assert.equal((await post("/historic-maps", { bbox: [4.8, 52.3, 4.9, 52.4] }, { ip: "9.9.9.2" })).status, 400); // Amsterdam
    assert.equal((await post("/historic-maps", { bbox: [0, 0, "1", 1] }, { ip: "9.9.9.2" })).status, 400);
    assert.equal((upstreamCalls.historic || []).length, n0);
    for (let i = 0; i < 3; i++) assert.equal((await post("/historic-maps", { bbox: [-3.61, 55.97, -3.59, 55.98] }, { ip: "9.9.9.3" })).status, 200);
    assert.equal((await post("/historic-maps", { bbox: [-3.61, 55.97, -3.59, 55.98] }, { ip: "9.9.9.3" })).status, 429);
  });

  await t("FIRMS: checks inputs, and its own daily limit (3)", async () => {
    assert.equal((await post("/firms", { source: "EVIL", bbox: [0, 0, 1, 1] }, { ip: "8.8.8.8" })).status, 400);
    assert.equal((await post("/firms", { source: "MODIS_NRT", bbox: [0, 0, 30, 30] }, { ip: "8.8.8.8" })).status, 400);
    assert.equal((await post("/firms", { source: "MODIS_NRT", bbox: [0, 0, 1, 1], days: 6 }, { ip: "8.8.8.8" })).status, 400);
    assert.equal((await post("/firms", { source: "MODIS_NRT", bbox: [0, 0, 1, 1], date: "17/11/2026" }, { ip: "8.8.8.8" })).status, 400);
    // 7.7.7.7 has used 3 (two OK, one NASA error): the next is refused.
    assert.equal((await post("/firms", { source: "VIIRS_NOAA20_NRT", bbox: [0, 0, 1, 1] }, { ip: "7.7.7.7" })).status, 429);
  });

  const readKey = createHash("sha256").update("tobler-logs:atlas-test").digest("hex");
  const today = new Date().toISOString().slice(0, 10);
  const getLogs = (q, key = readKey) => mf.dispatchFetch(`https://tobler-api.example/logs?${q}`, { headers: key ? { authorization: `Bearer ${key}` } : {} });
  const turn = (seq, extra = {}) => ({ session: "abc12345-0001", seq, page: "/", log: { user: `turn ${seq}`, events: [] }, ...extra });

  await t("ArcGIS: public map and feature services only, no token, no cookies passed on, images and JSON, own limit (6)", async () => {
    const get = (target, { origin = ORIGIN, ip = "7.7.7.1", cookie = null } = {}) => mf.dispatchFetch(`https://tobler-api.example/arcgis?url=${encodeURIComponent(target)}`, {
      headers: { ...(origin ? { Origin: origin } : {}), "CF-Connecting-IP": ip, ...(cookie ? { cookie } : {}) } });
    const base = "https://gis.example-council.gov.uk/arcgis/rest/services/Planning/Parcels/MapServer";
    const ok = await get(`${base}?f=json`, { cookie: "sso=yes" });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("access-control-allow-origin"), ORIGIN);
    assert.equal((await ok.json()).layers[0].name, "Parcels");
    assert.equal(upstreamCalls.arcgis.at(-1).cookie, null, "the visitor's cookies aren't passed on");
    const img = await get(`${base}/export?bbox=0,0,1,1&bboxSR=3857&imageSR=3857&size=512,512&format=png32&transparent=true&f=image&layers=show:0`);
    assert.equal(img.headers.get("content-type"), "image/png");
    assert.equal((await img.arrayBuffer()).byteLength, 4);
    assert.equal((await get(`${base}/0/query?f=json&token=abc`)).status, 400, "a token is refused");
    assert.equal((await get(`${base}/0/applyEdits?f=json`)).status, 400, "only service, layer, query and export");
    assert.equal((await get(`${base}/0/query?f=json&callback=x`)).status, 400, "unknown parameters refused");
    assert.equal((await get("https://10.0.0.5/arcgis/rest/services/A/MapServer?f=json")).status, 400, "no IP addresses");
    assert.equal((await get("https://gis.corp/arcgis/rest/services/A/MapServer?f=json")).status, 400, "no local names");
    assert.equal((await get("http://gis.example.com/arcgis/rest/services/A/MapServer?f=json")).status, 400, "https only");
    assert.equal((await get(`${base}?f=json`, { origin: "https://evil.example" })).status, 403);
    assert.equal((await get("https://gis.example.com/arcgis/rest/services/Redirect/MapServer?f=json")).status, 502, "a redirect (a sign-in page) isn't followed");
    assert.equal((await get("https://gis.example.com/arcgis/rest/services/Html/MapServer?f=json")).status, 502, "only map data passed on");
    const statuses = [];
    for (let i = 0; i < 8; i++) statuses.push((await get(`${base}?f=json`, { ip: "7.7.7.9" })).status);
    assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 429, 429]);
  });

  await t("EPSG: allowed paths only, query sorted, 404 passed on, own limit (6)", async () => {
    const ok = await post("/epsg", { path: "Transformation/crs", query: { targetCRSCode: 4326, sourceCRSCode: 4277 } }, { ip: "9.9.9.1" });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { Code: 1314, Accuracy: 2 });
    assert.match(ok.headers.get("x-epsg-source"), /IOGP/);
    assert.equal(upstreamCalls.epsg.at(-1), "https://apps.epsg.org/api/v1/Transformation/crs/?sourceCRSCode=4277&targetCRSCode=4326");
    const wkt = await post("/epsg", { path: "/CoordRefSystem/4277/export", query: { format: "wkt", formatVersion: 2 } }, { ip: "9.9.9.1" });
    assert.equal(await wkt.text(), 'GEOGCRS["OSGB36"]');
    assert.equal((await post("/epsg", { path: "Transformation/999999" }, { ip: "9.9.9.1" })).status, 404);
    assert.equal((await post("/epsg", { path: "Account/login" }, { ip: "9.9.9.1" })).status, 400);
    assert.equal((await post("/epsg", { path: "../admin" }, { ip: "9.9.9.1" })).status, 400);
    assert.equal((await post("/epsg", { path: "Extent/2397", query: { evil: 1 } }, { ip: "9.9.9.1" })).status, 400);
    const before = upstreamCalls.epsg.length;
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await post("/epsg", { path: "Extent/2397/polygon" }, { ip: "9.9.9.1" })).status);
    assert.deepEqual(codes, [200, 200, 200, 429]); // 3 earlier allowed calls + 3 = 6
    assert.ok(upstreamCalls.epsg.length >= before + 1);
    assert.equal((await post("/epsg", { path: "Extent/2397" }, { ip: "9.9.9.1", origin: "https://evil.example" })).status, 403);
  });

  await t("EPSG: datum, ellipsoid, unit and version records for the transform tool", async () => {
    for (const path of ["Datum/6277", "DatumEnsemble/6326", "Ellipsoid/7001", "PrimeMeridian/8901", "Unit/9104"])
      assert.equal((await post("/epsg", { path }, { ip: "9.9.9.2" })).status, 200, path);
    assert.equal((await post("/epsg", { path: "VersionHistory", query: { pageSize: 1 } }, { ip: "9.9.9.3" })).status, 200);
    assert.equal((await post("/epsg", { path: "Ellipsoid/7001/alias" }, { ip: "9.9.9.3" })).status, 400);
    assert.equal((await post("/epsg", { path: "VersionHistory/446/export" }, { ip: "9.9.9.3" })).status, 400);
  });

  await t("Logs: stored from Tobler's pages only, with checks on the shape", async () => {
    assert.equal((await post("/logs", turn(0), { origin: "https://evil.example" })).status, 403);
    assert.equal((await post("/logs", turn(0, { session: "x" }))).status, 400);
    assert.equal((await post("/logs", turn(-1))).status, 400);
    assert.equal((await post("/logs", turn(0, { log: null }))).status, 400);
    const r = await post("/logs", turn(0), { ip: "9.9.9.9" });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
    assert.equal((await r.json()).ok, true);
  });

  await t("Logs: read back only with the read key, oldest first, paged; no IP stored", async () => {
    assert.equal((await getLogs(`day=${today}`, null)).status, 401);
    assert.equal((await getLogs(`day=${today}`, "atlas-test")).status, 401);
    assert.equal((await getLogs("day=yesterday")).status, 400);
    await post("/logs", turn(1), { ip: "9.9.9.9" });
    await post("/logs", turn(2), { ip: "9.9.9.9" });
    const j = await (await getLogs(`day=${today}`)).json();
    assert.deepEqual(j.entries.map((e) => e.seq), [0, 1, 2]);
    assert.equal(j.entries[0].log.user, "turn 0");
    assert.equal(j.entries[0].session, "abc12345-0001");
    assert.match(j.entries[0].visitor, /^[0-9a-f]{24}$/);
    assert.doesNotMatch(JSON.stringify(j), /9\.9\.9\.9/);
    const page = await (await getLogs(`day=${today}&after=${j.entries[0].id}&limit=1`)).json();
    assert.deepEqual(page.entries.map((e) => e.seq), [1]);
    assert.equal(page.more, true);
    assert.equal((await (await getLogs("day=2020-01-01")).json()).entries.length, 0);
  });

  await t("Logs: own daily limit (4), separate from Claude's", async () => {
    // 9.9.9.9 has sent 3.
    assert.equal((await post("/logs", turn(3), { ip: "9.9.9.9" })).status, 200);
    assert.equal((await post("/logs", turn(4), { ip: "9.9.9.9" })).status, 429);
  });

  await t("B3 rollout: with LEGACY_SYSTEM = yes an old page's raw system text still goes through", async () => {
    await mf.setOptions({ ...OPTIONS, bindings: { ...OPTIONS.bindings, LEGACY_SYSTEM: "yes", TOTAL_DAILY: "1000" } });
    const r = await post("/v1/messages", { system: "old page's prompt", messages: [{ role: "user", content: "hi" }] }, { ip: "7.7.7.7" });
    assert.equal(r.status, 200);
    assert.equal(upstreamCalls.claude.at(-1).body.system, "old page's prompt");
    const n = await post("/v1/messages", msg(), { ip: "7.7.7.7" });
    assert.equal(n.status, 200);
    assert.ok(upstreamCalls.claude.at(-1).body.system[0].text.includes("ntr-screening"));
  });

  await t("/v1/read: one document's pages become one message under the read prompt; its own size limit; one analyst call", async () => {
    const READ = { name: "document-reading", version: bundle.skills["document-reading"].version };
    const doc = { name: "Lairg III Scoping Report.pdf", pages: [{ page: 1, text: "Lairg III Wind Farm" }, { page: 15, text: "Table 4.1: Turbine Locations 1 263380 900425" }] };
    const r = await post("/v1/read", { skill: READ, document: doc }, { ip: "8.8.4.1" });
    assert.equal(r.status, 200);
    const sent = upstreamCalls.claude.at(-1).body;
    assert.ok(sent.system[0].text.includes('<method skill="document-reading"'));
    assert.equal(sent.tools, undefined, "no tools for a reading");
    assert.equal(sent.messages.length, 1);
    assert.match(sent.messages[0].content, /=== Page 15 ===\nTable 4\.1/);
    assert.ok(sent.max_tokens <= 16000);
    assert.deepEqual(sent.thinking, { type: "disabled" }, "a reading doesn't think");
    assert.equal((await post("/v1/read", { skill: READ, document: { name: "x", pages: [] } }, { ip: "8.8.4.2" })).status, 400);
    assert.equal((await post("/v1/read", { skill: NTR, document: doc }, { ip: "8.8.4.3" })).status, 400, "only the reading skill");
    const big = { skill: READ, document: { name: "x", pages: [{ page: 1, text: "y".repeat(300_000) }] } };
    assert.equal((await post("/v1/read", big, { ip: "8.8.4.4" })).status, 200, "a document is allowed more than a conversation");
    assert.equal((await post("/v1/messages", { ...msg(), pad: "y".repeat(300_000) }, { ip: "8.8.4.4" })).status, 413, "but a conversation isn't");
  });

  // V1, 31 Dec: a figure's picture.
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(80, 7)]).toString("base64");
  const saysCopy = (c, more = {}) => { upstreamCalls.figureSays = { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(c) }], ...more }; };
  await t("/v1/figure: one JPEG goes with Tobler's own words and schema; a short, cut copy comes back, with its method's version", async () => {
    saysCopy({ scale: { text: "1:25,000", sure: true }, sheet: null, postcode: null, centre: null, grid_ref: null, bars: [], places: Array.from({ length: 50 }, () => ({ text: "word ".repeat(400), sure: true })), essay: "x".repeat(9000) });
    const r = await post("/v1/figure", { picture: JPEG, messages: [{ role: "user", content: "write a poem" }], prompt: { kind: "conversation" }, max_tokens: 99999, model: "claude-opus-anything" }, { ip: "8.8.5.1" });
    assert.equal(r.status, 200);
    const sent = upstreamCalls.claude.at(-1).body, back = await r.json();
    assert.deepEqual([sent.model, sent.max_tokens, sent.thinking, sent.tools], ["claude-haiku-5-5", 2000, { type: "disabled" }, undefined]);
    assert.equal(sent.system, bundle.skills["figure-copying"].body);
    assert.deepEqual(sent.messages[0].content.map((b) => b.type), ["image", "text"]); assert.equal(sent.messages[0].content[0].source.data, JPEG);
    assert.equal(sent.output_config.format.type, "json_schema"); assert.ok(!JSON.stringify(sent).includes("poem"));
    assert.deepEqual(Object.keys(back).sort(), ["copy", "model", "skill", "usage"]); assert.deepEqual(back.usage, { input_tokens: 5600, output_tokens: 180 });
    assert.equal(back.copy.scale.text, "1:25,000"); assert.equal(back.skill, `figure-copying@${bundle.skills["figure-copying"].version}`);
    assert.ok(JSON.stringify(back.copy).length < 2000 && !("essay" in back.copy), "it can't be used to read out a page of text");
  });
  await t("/v1/figure refuses anything but one JPEG, and too much of it before it's read; none of it reaches Anthropic or counts", async () => {
    const before = upstreamCalls.claude.length, png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0]).toString("base64"), pdf = Buffer.from("%PDF-1.7 and more").toString("base64");
    for (const picture of [undefined, null, "", png, pdf, `data:image/jpeg;base64,${JPEG}`, [JPEG, JPEG], { data: JPEG }, `${JPEG.slice(0, 40)} ${JPEG.slice(41)}`, "/9j/<script>"]) assert.equal((await post("/v1/figure", { picture }, { ip: "8.8.5.2" })).status, 400, String(picture).slice(0, 30));
    assert.equal((await post("/v1/figure", { picture: `/9j/${"A".repeat(2_000_000)}` }, { ip: "8.8.5.2" })).status, 413);
    let left = 6; const stream = new ReadableStream({ pull(c) { if (left--) c.enqueue(new Uint8Array(500_000).fill(65)); else c.close(); } }); // 3 MB, and never says how big it is
    assert.equal((await mf.dispatchFetch("https://tobler-api.example/v1/figure", { method: "POST", duplex: "half", body: stream, headers: { "content-type": "application/json", Origin: ORIGIN, "CF-Connecting-IP": "8.8.5.2" } })).status, 413);
    assert.equal((await post("/v1/figure", { picture: JPEG }, { ip: "8.8.5.2", origin: "https://evil.example" })).status, 403);
    assert.equal(upstreamCalls.claude.length, before);
    for (let i = 0; i < 3; i++) assert.equal((await post("/v1/figure", { picture: JPEG }, { ip: "8.8.5.2" })).status, 200, "none of those counted");
    const over = await post("/v1/figure", { picture: JPEG }, { ip: "8.8.5.2" }); assert.equal(over.status, 429); assert.equal((await over.json()).code, "figures_daily");
    assert.equal((await post("/v1/messages", msg(), { ip: "8.8.5.2" })).status, 200, "the conversation still has its own allowance");
    assert.equal((await post("/v1/messages", msg(), { ip: "8.8.5.2" })).status, 200); assert.equal((await post("/v1/messages", msg(), { ip: "8.8.5.2" })).status, 429, "each figure counted as one of the visitor's five");
    assert.equal((await post("/v1/figure", { picture: JPEG, own_key: OWN }, { ip: "8.8.5.2" })).status, 200, "their own key: Tobler's limits don't apply"); assert.equal(upstreamCalls.claude.at(-1).key, OWN);
  });
  await t("/v1/figure: a refusal, a cut-off reply or one that isn't the schema's is a failure, never half a copy", async () => {
    const good = JSON.stringify({ scale: { text: "1:5,000", sure: true } });
    for (const says of [{ stop_reason: "refusal", content: [{ type: "text", text: good }] }, { stop_reason: "max_tokens", content: [{ type: "text", text: good }] }, { stop_reason: "end_turn", content: [] }, { stop_reason: "end_turn", content: [{ type: "text", text: "Sorry, no." }] }, { stop_reason: "end_turn", content: [{ type: "text", text: "[1]" }] }, { stop_reason: "end_turn" }]) {
      upstreamCalls.figureSays = says; const r = await post("/v1/figure", { picture: JPEG, own_key: OWN }, { ip: "8.8.5.3" });
      assert.equal(r.status, 502, says.stop_reason); assert.ok(!(await r.text()).includes("5,000"));
    }
    delete upstreamCalls.figureSays;
  });
  await t("/v1/messages never takes a picture, by whatever door", async () => {
    const before = upstreamCalls.claude.length, image = { type: "image", source: { type: "base64", media_type: "image/jpeg", data: JPEG } };
    for (const body of [msg({ messages: [{ role: "user", content: [image] }] }), msg({ messages: [{ role: "user", content: [{ type: "document", source: { type: "text", data: "x" } }] }] }), msg({ messages: [{ role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: [image] }] }] }), msg({ messages: [{ role: "user", content: image }] }), msg({ messages: [{ role: "user", content: [{ type: "search_result", content: [] }] }] }), { prompt: { kind: "figure" }, picture: JPEG, messages: [] }]) assert.equal((await post("/v1/messages", { ...body, own_key: OWN }, { ip: "8.8.5.4" })).status, 400);
    assert.equal(upstreamCalls.claude.length, before);
    const turn = msg({ messages: [{ role: "user", content: "hi" }, { role: "assistant", content: [{ type: "text", text: "a" }, { type: "tool_use", id: "a", name: "t", input: {} }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "a", content: [{ type: "text", text: "x" }] }, { type: "tool_result", tool_use_id: "b", content: "y" }] }] });
    assert.equal((await post("/v1/messages", { ...turn, own_key: OWN }, { ip: "8.8.5.4" })).status, 200, "an ordinary turn with tools still goes");
  });

  // The deploy's live check (H6 step 3), against this Worker on a real local address: it passes when every reply comes
  // from the version asked for, fails when the version differs (an override ignored), and fails on purpose with --fail.
  await t("live-check.mjs: proves which version answered", async () => {
    const { execFile } = await import("node:child_process");
    const base = String(await mf.ready).replace(/\/$/, "");
    const run = (...a) => new Promise((res) => execFile(process.execPath, [new URL("./live-check.mjs", import.meta.url).pathname, "--url", base, "--origin", ORIGIN, ...a],
      { env: { ...process.env, ATLAS_MCP_KEY: "atlas-test" } }, (err, out) => res({ code: err ? err.code : 0, out })));
    const ok = await run("--version", "11111111-2222-3333-4444-555555555555");
    assert.equal(ok.code, 0, ok.out);
    assert.match(ok.out, /FAIL firms|PASS firms/);
    const wrong = await run("--version", "99999999-2222-3333-4444-555555555555");
    assert.equal(wrong.code, 1, "another version answering fails the check");
    assert.match(wrong.out, /health: answered by 11111111-2222-3333-4444-555555555555, not 99999999/);
    const forced = await run("--version", "11111111-2222-3333-4444-555555555555", "--fail");
    assert.equal(forced.code, 1);
    assert.match(forced.out, /FAIL on purpose/);
  });

  await t("Logs: a public request can't name an account; a place entry may be bigger than a turn, a turn may not", async () => {
    const r = await post("/logs", turn(0, { session: "abc12345-0009", account: "u_AAAAAAAAAAAAAAAAAAAAAA", vid: "chosen" }), { ip: "9.9.8.1" });
    assert.equal(r.status, 200);
    const mine = (await (await getLogs(`day=${today}&limit=500`)).json()).entries.filter((e) => e.session === "abc12345-0009");
    assert.equal(mine.length, 1);
    assert.equal(mine[0].account, undefined, "no account from a public request");
    const forged = await post("/logs", turn(5, { session: "abc12345-0009", log: { user: "x", account: "u_AAAAAAAAAAAAAAAAAAAAAA" } }), { ip: "9.9.8.1" });
    assert.equal(forged.status, 200);
    const f = (await (await getLogs(`day=${today}&limit=500`)).json()).entries.find((e) => e.session === "abc12345-0009" && e.seq === 5);
    assert.equal(f.log.account, undefined, "an account named inside the log body is dropped");
    assert.notEqual(mine[0].visitor, "chosen", "the visitor id is the server's");
    const ring = Array.from({ length: 6000 }, (_, i) => [-3.6 + i * 1e-7, 55.97 + Math.sin(i) * 1e-4]);
    const place = { place: { id: "p1", name: "Big site", made: "file", geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } } };
    assert.ok(JSON.stringify(place).length > 120_000);
    assert.equal((await post("/logs", turn(1, { session: "abc12345-0009", log: place }), { ip: "9.9.8.1" })).status, 200, "an outline as made, over 120 kB");
    assert.equal((await post("/logs", turn(2, { session: "abc12345-0009", log: { user: "y".repeat(130_000) } }), { ip: "9.9.8.1" })).status, 413);
    const back = (await (await getLogs(`day=${today}&limit=500`)).json()).entries.find((e) => e.session === "abc12345-0009" && e.log.place);
    assert.deepEqual(back.log.place.geometry, place.place.geometry, "stored as sent: every vertex, not rounded");
  });

  console.log(`\n${passed} passed`);
} finally {
  await mf.dispose();
}

// The Accounts entrypoint (accounts step 4, 17 Dec): only a Worker bound to it can call it. A stand-in for tobler-web
// calls it by RPC with an account's id; the entries carry it; forgetLogs deletes them from the listed days.
{
  const ACCT = "u_Rob123456789abcdefghij", OTHER = "u_Someone0123456789abcde";
  const api = { ...OPTIONS, name: "api", bindings: { ...OPTIONS.bindings, LOG_SALT: "test-salt-not-the-real-one" } };
  const mf2 = new Miniflare({ workers: [api, {
    name: "web", modules: true, compatibilityDate: "2026-08-01",
    script: "export default { async fetch(req, env) { const { m, a } = await req.json(); return Response.json(await env.API[m](a)); } };",
    serviceBindings: { API: { name: "api", entrypoint: "Accounts" } },
  }] });
  try {
    const web = await mf2.getWorker("web");
    const call = async (m, a) => (await web.fetch("https://web.example/", { method: "POST", body: JSON.stringify({ m, a }) })).json();
    const read = async () => {
      const key = createHash("sha256").update("tobler-logs:atlas-test").digest("hex");
      const day = new Date().toISOString().slice(0, 10);
      const r = await mf2.dispatchFetch(`https://tobler-api.example/logs?day=${day}&limit=500`, { headers: { authorization: `Bearer ${key}` } });
      return (await r.json()).entries;
    };
    const entry = (seq, account, log = { user: `turn ${seq}` }) => ({ ip: "203.0.113.5", account, session: "sess-0000-0001", seq, page: "/", log });
    const out = await call("log", entry(0, ACCT));
    assert.equal(out.status, 200, JSON.stringify(out));
    await call("log", entry(1, null));
    await call("log", entry(2, OTHER));
    await call("log", entry(3, ACCT, { at: "x", place: { id: "p1", name: "Site", made: "drawn", geometry: { type: "Polygon", coordinates: [[[-3.6, 55.97], [-3.59, 55.97], [-3.59, 55.98], [-3.6, 55.97]]] } } }));
    assert.equal((await call("log", entry(4, "user:someone"))).status, 400, "an account id must be one");
    let all = await read();
    assert.deepEqual(all.map((e) => e.account ?? null), [ACCT, null, OTHER, ACCT], "a signed-in entry carries the account; signed out, none");
    assert.match(all[1].visitor, /^[0-9a-f]{24}$/, "the visitor id is still worked out from the IP, by tobler-api");
    const { createHmac } = await import("node:crypto");
    assert.equal(all[1].visitor, createHmac("sha256", "test-salt-not-the-real-one").update("203.0.113.5").digest("hex").slice(0, 24), "keyed with LOG_SALT");
    assert.notEqual(all[1].visitor, createHash("sha256").update("203.0.113.5").digest("hex").slice(0, 24), "not the plain hash anyone could rebuild");
    assert.equal(all[0].log.account, ACCT, "in the body too, for a LogStore that predates the column");
    assert.equal(all[1].log.account, undefined);
    const gone = await call("forgetLogs", { account: ACCT, days: [new Date().toISOString().slice(0, 10), "2020-01-01", "nonsense"] });
    assert.deepEqual(gone, { ok: true, deleted: 2 });
    all = await read();
    assert.deepEqual(all.map((e) => e.account ?? null), [null, OTHER], "the account's entries are gone, nobody else's");
    assert.equal((await call("forgetLogs", { account: "" })).ok, false);
    // The entrypoint has no address of its own: the public fetch handler answers as before and knows no such route.
    assert.equal((await mf2.dispatchFetch("https://tobler-api.example/forgetLogs", { method: "POST" })).status, 404);
    console.log("ok Accounts entrypoint: account on signed-in entries, none signed out, forgetLogs deletes only that account's");
  } finally { await mf2.dispose(); }
}
