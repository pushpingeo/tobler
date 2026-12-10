// A scripted MCP client for tobler-mcp: the B6 test. Talks to the server as an MCP host does (JSON-RPC over POST) and
// checks each step's reply. Used by mcp-deploy.yml against the live Worker with the deploy check's key, and by hand.
//   MCP_URL=https://tobler-mcp.robdunfey.workers.dev/mcp MCP_KEY=… [SCREEN=yes] [SITE="55.9776, -3.6011"] node mcp/client-check.mjs
// Without SCREEN=yes it stops after the plan, so no model is called and no screen is counted.
const URL_ = process.env.MCP_URL || "https://tobler-mcp.robdunfey.workers.dev/mcp";
const KEY = process.env.MCP_KEY || "";
const SITE = process.env.SITE || "55.9776, -3.6011";
const screen = process.env.SCREEN === "yes";
let id = 0, bad = 0;
const ok = (cond, what) => { console.log(`${cond ? "PASS" : "FAIL"} ${what}`); if (!cond) bad++; return cond; };
async function send(method, params, { key = KEY } = {}) {
  const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, j, text };
}
const call = async (name, args) => {
  const t0 = Date.now();
  const r = await send("tools/call", { name, arguments: args });
  const res = r.j?.result || {};
  const text = res.content?.[0]?.text || r.j?.error?.message || r.text.slice(0, 300);
  console.log(`   ${name} (${((Date.now() - t0) / 1000).toFixed(1)} s): ${text.replace(/\s+/g, " ").slice(0, 400)}`);
  return { ...res, text, status: r.status };
};
const noCoordinates = (o) => !/"coordinates"\s*:/.test(JSON.stringify(o));

// Wait for the engine (10 Dec). A deploy takes a little while to reach every location, and the first start of a new
// image can take minutes: without this the check could pass against the previous Worker and engine (9 Dec) or give up
// on a cold start (228 s). /engine wakes this key's engine and says which version the Worker and the engine are;
// EXPECT_VERSION (from wrangler deploy) is the one just deployed. Without it, the two only have to agree.
{
  const EXPECT = process.env.EXPECT_VERSION || "";
  const t0 = Date.now(), limit = +process.env.ENGINE_WAIT_S || 480;
  let last = null, waited = false;
  while ((Date.now() - t0) / 1000 < limit) {
    try {
      const r = await fetch(new URL("/engine", URL_), { headers: { authorization: `Bearer ${KEY}` } });
      last = await r.json().catch(() => ({ status: r.status }));
    } catch (e) { last = { error: e.message }; }
    if (last?.same && (!EXPECT || last.worker === EXPECT)) break;
    waited = true;
    await new Promise((res) => setTimeout(res, 10000));
  }
  const secs = ((Date.now() - t0) / 1000).toFixed(0);
  const good = !!last?.same && (!EXPECT || last.worker === EXPECT);
  ok(good, `the engine answering is the one deployed (${good ? `${String(last.worker).slice(0, 8)}, ${waited ? `after ${secs} s` : "at once"}` : `after ${secs} s: ${JSON.stringify(last).slice(0, 200)}${EXPECT ? `, expected ${EXPECT.slice(0, 8)}` : ""}`})`);
  if (!good) { console.log("1 check failed: stopping before the tools, which would only say the same"); process.exit(1); }
}

ok((await send("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x" } }, { key: "" })).status === 401, "no key: 401");
ok((await send("initialize", { protocolVersion: "2025-06-18" }, { key: "not-a-real-key-0123456789" })).status === 401, "a wrong key: 401");
const init = await send("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "tobler-client-check", version: "1" } });
ok(init.j?.result?.serverInfo?.name === "tobler", `initialize (${init.status} ${init.j?.result?.protocolVersion})`);
const list = await send("tools/list", {});
const names = (list.j?.result?.tools || []).map((t) => t.name);
ok(["find_place", "make_place", "plan_screen", "screen_place", "get_run", "get_briefing"].every((n) => names.includes(n)), `tools/list: ${names.join(", ")}`);
// The map view (6 Dec): a session id that carries what the host said about MCP Apps; this key isn't given the map
// (Tobler's own check keys are kept off it, MAP_OFF_KEYS), whatever the host says.
const ui = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${KEY}` },
  body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } }, clientInfo: { name: "tobler-client-check", version: "1" } } }) });
const sid = ui.headers.get("mcp-session-id") || "";
await ui.text();
ok(/^ui1-/.test(sid), `a host that shows MCP Apps gets a session id saying so (${sid.slice(0, 8)}…)`);
ok(!names.includes("show_map") && !names.includes("map_layers"), "the deploy key isn't offered the map");

let r = await call("find_place", { query: SITE });
const cand = r.structuredContent?.candidates?.[0]?.id;
ok(!r.isError && cand, `find_place gives a candidate (${cand})`);
const name = `Check ${new Date().toISOString().slice(11, 19)}`;
r = await call("make_place", { anchor: cand, shape: "square", area_km2: 1, words: `a 1 km² site at ${SITE}`, match: "none", reason: "typed coordinates", name, site_defined: true });
ok(!r.isError && r.structuredContent?.place_now?.name === name, "make_place builds the site");
ok(noCoordinates(r.structuredContent), "make_place's reply holds no outline");
r = await call("list_places", {});
ok((r.structuredContent?.places || []).some((p) => p.name === name), "list_places keeps it for the key");
r = await call("plan_screen", { place: name, asset_type: "solar" });
ok(!r.isError && r.structuredContent?.will?.checks > 0, `plan_screen (${r.structuredContent?.will?.checks} checks)`);
const planId = r.structuredContent?.plan_id;
ok(/^[A-Za-z0-9_-]{12}$/.test(planId || ""), `the plan has an id (${planId})`);
// A screen without the plan, or for other inputs, runs nothing (fault 55); no screen is used.
r = await call("screen_place", { place: name, asset_type: "wind-onshore", plan_id: planId });
ok(!r.isError && r.structuredContent?.held === "changed" && /Nothing was run/.test(r.text), "a changed plan is held and shown again");
r = await call("measure", { from: name });
ok(!r.isError, "measure");
// The person's own file (site_from_file): a 200 m square in British National Grid near Linlithgow, as GeoJSON text.
// Tobler places it with the live EPSG registry, so the reply should name a registry transformation.
const bng = { type: "FeatureCollection", crs: { type: "name", properties: { name: "urn:ogc:def:crs:EPSG::27700" } },
  features: [{ type: "Feature", properties: { name: "Check red line" }, geometry: { type: "Polygon", coordinates: [[[300000, 677000], [300200, 677000], [300200, 677200], [300000, 677200], [300000, 677000]]] } }] };
r = await call("site_from_file", { files: [{ name: "redline.geojson", text: JSON.stringify(bng) }], name: `${name} file` });
const fp = r.structuredContent?.places?.[0];
ok(!r.isError && fp && Math.abs(fp.area_km2 - 0.04) < 0.002, `site_from_file makes the site (${fp?.area_km2} km²)`);
ok(/EPSG:\d+/.test(JSON.stringify(r.structuredContent?.coordinate_system || "")), `placed with a registry transformation (${String(r.structuredContent?.coordinate_system).slice(0, 120)})`);
ok(noCoordinates(r.structuredContent), "site_from_file's reply holds no outline");
// Feedback reaches tobler-api's log store through the binding (marked deploy-check, so the digest skips it).
r = await call("send_feedback", { expected: "the deploy check's feedback is stored", happened: "a scripted check sent it", kind: "idea" });
// Every deploy sends one, so on a busy day the deploy check's own key reaches its 20 a day: a refusal that says so is
// the tool working (5 Dec, the 21st deploy of the day).
const capped = r.isError && /pieces of feedback today/.test(r.content?.[0]?.text || "");
ok(capped || (!r.isError && /^fb-/.test(r.structuredContent?.ref || "")), capped ? "send_feedback answered (this key's daily limit is reached)" : `send_feedback is stored (${r.structuredContent?.ref})`);

if (screen) {
  r = await call("screen_place", { place: name, asset_type: "solar", plan_id: planId });
  const run = r.structuredContent?.run_id;
  ok(!r.isError && /^[A-Za-z0-9_-]{22}$/.test(run || ""), `screen_place stores the run (${run})`);
  ok(/Report: https:\/\/\S+\/report\?run=/.test(r.text) && /not checked/i.test(r.text), "the reply has the report link and says what wasn't checked");
  ok(noCoordinates(r.structuredContent), "the screen's reply holds no coordinates");
  if (run) {
    r = await call("get_run", { run_id: run });
    ok(!r.isError && r.structuredContent?.site === name, "get_run reads the stored run");
    r = await call("get_briefing", { run_id: run });
    ok(!r.isError && /video\?run=/.test(r.text), "get_briefing gives the script and its link");
    const page = await fetch(`https://asktobler.com/runs/${run}`);
    ok(page.ok && (await page.text()).startsWith("v1."), `asktobler.com/runs/${run} opens it (${page.status})`);
  }
}
r = await call("get_run", { run_id: "AAAAAAAAAAAAAAAAAAAAAA" });
ok(r.isError && /expired/.test(r.text), "an unknown run is a plain refusal");
console.log(bad ? `${bad} checks failed` : "all checks passed");
process.exitCode = bad ? 1 : 0;
