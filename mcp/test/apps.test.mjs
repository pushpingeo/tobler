// The map view (MCP Apps; spike 5 Dec, real build 6 Dec): resources over JSON-RPC, the page put together, and the app tools on a desk
// with fakes. No network, no container. node mcp/test/apps.test.mjs (from the repo's root)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rpc, deskCall, callEntry, CHECK_KEYS } from "../desk.mjs";
import { rpc as rpc2, INSTRUCTIONS, MAP_INSTRUCTIONS } from "../desk.mjs";
import { screenText, KEPT_DAYS } from "../replies.mjs";
import { PLACES_KEPT } from "../engine.mjs";
import { APP_TOOLS, APP_ONLY, APP_MIME, MAP_KEYS, MAP_FOR_ALL, MAP_OFF_KEYS, mapAllowed, uiFromCapabilities, uiFromSession, sessionIdFor, uiOffered, mapHtml, mapUri, appSet, MAP_RESOURCE_META } from "../apps.mjs";

const TOOLS = JSON.parse(readFileSync("mcp/tools.json", "utf8")).tools;

// On for every key since Rob's go (6 Dec), except Tobler's own check keys, which read what they read before.
assert.deepEqual(MAP_KEYS, ["rob"]);
assert.equal(MAP_FOR_ALL, true);
assert.deepEqual(MAP_OFF_KEYS, CHECK_KEYS, "the keys kept off the map are exactly Tobler's own check keys");
assert.ok(mapAllowed("rob") && mapAllowed("bruce") && mapAllowed("phil"));
assert.ok(!mapAllowed("deploy-check") && !mapAllowed("grounding-check"));
// Offered, never forced: only to a host that says in its initialize that it shows MCP Apps (or one that keeps no
// session, which can't have said otherwise).
assert.equal(uiFromCapabilities({ extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } }), true);
assert.equal(uiFromCapabilities({ extensions: { "io.modelcontextprotocol/ui": {} } }), true);
assert.equal(uiFromCapabilities({ extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/x-other"] } } }), false);
assert.equal(uiFromCapabilities({}), false);
assert.equal(uiFromCapabilities(undefined), false);
assert.equal(uiFromSession(sessionIdFor(true)), true);
assert.equal(uiFromSession(sessionIdFor(false)), false);
assert.equal(uiFromSession(null), null);
assert.equal(uiFromSession("abc"), null);
assert.ok(uiOffered("rob", true) && uiOffered("rob", null) && !uiOffered("rob", false) && uiOffered("bruce", true) && !uiOffered("bruce", false) && !uiOffered("grounding-check", true));
// A tool can be callable without being listed (the page's tools on a connection that didn't declare MCP Apps).
let rc = await rpc2({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { tools: [{ name: "a" }], callable: [{ name: "a" }, { name: "map_layers" }], callTool: async () => ({ ok: 1 }) });
assert.deepEqual(rc.result.tools.map((t) => t.name), ["a"]);
rc = await rpc2({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "map_layers" } }, { tools: [{ name: "a" }], callable: [{ name: "a" }, { name: "map_layers" }], callTool: async () => ({ ok: 1 }) });
assert.deepEqual(rc.result, { ok: 1 });
rc = await rpc2({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "map_layers" } }, { tools: [{ name: "a" }], callTool: async () => ({ ok: 1 }) });
assert.equal(rc.error.code, -32602, "not callable unless given");
// The map instructions and the screen's offer go only where the map is offered.
let ri = await rpc2({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, { tools: [], instructions: `${INSTRUCTIONS}\n${MAP_INSTRUCTIONS}` });
assert.ok(ri.result.instructions.includes("show_map"));
ri = await rpc2({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, { tools: [] });
assert.ok(!ri.result.instructions.includes("show_map"));
const st = { checked: [], flags: [] };
assert.ok(/offer it, and show it only if the person wants it/.test(screenText(st, { id: "R".repeat(22), base: "https://a.example", mapOffer: true })));
assert.ok(!/show_map/.test(screenText(st, { id: "R".repeat(22), base: "https://a.example" })));
// Only the standard's fields (6 Dec): a host-specific ui.domain stopped Claude showing the page, and openai/* fields
// stopped ChatGPT; the standard alone is what both read.
assert.ok(!("domain" in MAP_RESOURCE_META.ui), "no ui.domain");
assert.deepEqual(Object.keys(MAP_RESOURCE_META), ["ui"], "no host-specific fields beside ui");
assert.ok(!TOOLS.some((t) => t._meta?.ui), "tools.json itself has no map tools");

// The tools: two for the model, four for the page only, all pointing at the one page.
assert.deepEqual(APP_TOOLS.filter((t) => !APP_ONLY.has(t.name)).map((t) => t.name), ["show_map", "draw_site"]);
assert.deepEqual([...APP_ONLY], ["map_layers", "map_sheet", "save_drawn_site", "store_picture", "view_report"]);
assert.ok(APP_TOOLS.every((t) => APP_ONLY.has(t.name) || /Offer|offer/.test(t.description)), "the model's map tools say to offer, not push");
assert.ok(APP_TOOLS.every((t) => t.inputSchema.type === "object"));

// The page: MapLibre and the view's libraries inlined (a $ in a library mustn't be read as a replacement pattern),
// nothing else loaded.
const view = readFileSync("mcp/app/map.html", "utf8");
assert.throws(() => mapHtml(view, { js: "", css: "" }), /mcp-view/);
const html = mapHtml(view, { js: "var a='$&$1';window.maplibregl={}", css: ".x{}", viewJs: "var TV={b:'$`'}" });
assert.ok(html.includes("var a='$&$1'") && html.includes(".x{}") && html.includes("var TV={b:'$`'}") && !html.includes("/*MAPLIBRE_") && !html.includes("/*VIEW_JS*/"));
// The view's bundle is the official SDK and Terra Draw, built by scripts/build-vendor.mjs.
const vjs = readFileSync("js/vendor/mcp-view.js", "utf8");
assert.ok(vjs.startsWith("var TV=") && /ui\/initialize/.test(vjs) && /TerraDraw/.test(vjs), "js/vendor/mcp-view.js: the SDK and Terra Draw as one classic script");
assert.ok(!/<script[^>]+src=|<link[^>]+href=/.test(view), "no script or style loaded from anywhere (invariant 6)");
assert.ok([...view.matchAll(/https:\/\/[a-z0-9.-]+/g)].every((m) => /tiles\.openfreemap\.org|asktobler\.com/.test(m[0])), "only the basemap's host is reached");

// The page's address carries a hash of its contents: a changed page is a new address (hosts may cache by address).
const MAP_URI = await mapUri(html);
assert.match(MAP_URI, /^ui:\/\/tobler\/map-[0-9a-f]{12}\.html$/);
assert.notEqual(MAP_URI, await mapUri(html + " "), "a changed page, a new address");
const A = appSet(MAP_URI);
assert.ok(A.tools.every((t) => t._meta.ui.resourceUri === MAP_URI), "every tool names this page's address");
assert.deepEqual(A.tools.map((t) => t.name), APP_TOOLS.map((t) => t.name));
// JSON-RPC: resources only where offered.
const res = { resources: A.resources, readResource: (uri) => A.read(uri, html) };
let r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, { tools: TOOLS, ...res });
assert.ok(r.result.capabilities.resources, "resources declared for the spike");
r = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, { tools: TOOLS });
assert.ok(!r.result.capabilities.resources, "and not for anyone else");
r = await rpc({ jsonrpc: "2.0", id: 2, method: "resources/list" }, { tools: TOOLS });
assert.equal(r.error.code, -32601);
r = await rpc({ jsonrpc: "2.0", id: 3, method: "resources/list" }, { tools: TOOLS, ...res });
assert.equal(r.result.resources[0].uri, MAP_URI);
r = await rpc({ jsonrpc: "2.0", id: 4, method: "resources/read", params: { uri: MAP_URI } }, { tools: TOOLS, ...res });
const c = r.result.contents[0];
assert.equal(c.mimeType, APP_MIME);
assert.equal(c.mimeType, "text/html;profile=mcp-app");
assert.deepEqual(c._meta.ui.csp.connectDomains, ["https://tiles.openfreemap.org"], "CSP on the read result (the spec reads it there)");
assert.ok(c._meta.ui.permissions.clipboardWrite);
assert.equal(c.text, html);
// An older version's address (a host's snapshot of the tool list) still gets today's page.
r = await rpc({ jsonrpc: "2.0", id: 6, method: "resources/read", params: { uri: "ui://tobler/map-0123456789ab.html" } }, { tools: TOOLS, ...res });
assert.equal(r.result.contents[0].text, html);
assert.equal(r.result.contents[0].uri, "ui://tobler/map-0123456789ab.html", "answered at the address asked");
r = await rpc({ jsonrpc: "2.0", id: 7, method: "resources/read", params: { uri: "ui://tobler/map.html" } }, { tools: TOOLS, ...res });
assert.equal(r.result.contents[0].text, html, "and the spike's first address");
r = await rpc({ jsonrpc: "2.0", id: 5, method: "resources/read", params: { uri: "ui://other" } }, { tools: TOOLS, ...res });
assert.equal(r.error.code, -32002);

// The app tools on a desk, with fakes.
const stored = new Map([["A".repeat(22), "code"]]);
const pictures = [], logs = [];
let desk = { places: [{ name: "Garvary", feature: {} }] };
const deps = {
  base: "https://asktobler.com", mcpBase: "https://mcp.example",
  loadDesk: async () => desk, saveDesk: async (d) => { desk = d; },
  count: async () => 1, ledger: { spent: async () => 0, screens: async () => 0, add: async () => 0 },
  runs: { get: async (id) => stored.get(id) || null, put: async () => {} },
  runIdOf: async () => "x", checkCode: async () => {},
  engine: async (tool, args, d) => {
    if (tool === "draw_view") return { result: { centre: { lat: 58, lon: -4.4 }, span_km: 6, label: "Garvary", start: "area" } };
    if (tool === "save_drawn_site") { d.places.push({ name: "Area 2" }); return { result: { place: { name: "Area 2", area_km2: 1.2 } }, desk: d }; }
    if (tool === "map_layers") return { result: { kind: "places", places: [] } };
    throw new Error(tool);
  },
  pictures: { put: async (id, bytes, meta) => pictures.push({ id, bytes, meta }) },
  log: (e) => logs.push(e),
};
const key = { id: "rob", calls_per_day: 500, screens_per_day: 10 };
r = await deskCall("show_map", { run_id: "A".repeat(22) }, key, deps);
assert.equal(r.structuredContent.mode, "show");
assert.ok(!r.isError && /display/.test(r.content[0].text), "the text says it's a display");
assert.ok(/can't see whether/.test(r.content[0].text) && !/is open|shows run/.test(r.content[0].text), "and never claims the map is showing (the host can't know)");
r = await deskCall("show_map", { run_id: "B".repeat(22) }, key, deps);
assert.ok(r.isError, "an unknown run is refused");
r = await deskCall("show_map", { place: "Garvary" }, key, deps);
assert.ok(!r.isError && /outlines only, with no screen's findings \(for those, call show_map with the run_id/.test(r.content[0].text), "a place's map says it has no findings (C27)");
r = await deskCall("show_map", { place: "Nowhere" }, key, deps);
assert.ok(r.isError && /Garvary/.test(r.content[0].text));
// An archived site (step 6, 19 Dec) is named as archived, not as unknown.
desk.archived = [{ name: "Old pier", tags: [], archived_at: "2026-12-19T09:00:00.000Z" }];
r = await deskCall("show_map", { place: "old pier" }, key, deps);
assert.ok(r.isError && r.content[0].text === "Old pier is archived. Restore it on asktobler.com, or ask to restore it.", r.content[0].text);
delete desk.archived;
r = await deskCall("draw_site", { near: "Garvary" }, key, deps);
assert.equal(r.structuredContent.mode, "draw");
assert.ok(/Don't ask them for coordinates/.test(r.content[0].text) && /no map appears/.test(r.content[0].text), "a way on if the app can't show it");
r = await deskCall("save_drawn_site", { point: [-4, 58], radius_m: 500 }, key, deps);
assert.equal(r.structuredContent.place.name, "Area 2");
assert.equal(desk.places.length, 2, "the desk is saved");
// A picture: a PNG only, stored under a random id, its address on this server.
r = await deskCall("store_picture", { png_base64: Buffer.from("not a png").toString("base64") }, key, deps);
assert.ok(r.isError);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]).toString("base64");
r = await deskCall("store_picture", { png_base64: png, title: "Map" }, key, deps);
assert.match(r.structuredContent.url, /^https:\/\/mcp\.example\/img\/[A-Za-z0-9_-]{22}\.png$/);
assert.equal(pictures.length, 1);
r = await deskCall("view_report", { lines: ["a", "b"] }, key, deps);
assert.equal(r.structuredContent.noted, 2);
assert.ok(JSON.parse(logs[0].body).mcp_app.lines.length === 2);

// The call log keeps the shape of a drawing and a picture's size, never the corners or the bytes.
const e = JSON.parse(callEntry("save_drawn_site", { polygon: [[1.234567, 2], [3, 4], [5, 6], [1.234567, 2]] }, key).body);
assert.equal(e.mcp.args.corners, 3);
assert.ok(!JSON.stringify(e).includes("1.234567"), "no drawn coordinates in the log");
const p = JSON.parse(callEntry("store_picture", { png_base64: png }, key).body);
assert.ok(!JSON.stringify(p).includes(png) && p.mcp.args.bytes > 0);
// The draw map's one line on the other sites says what the desk keeps (R16, 14 Dec): typed in the view, held to the code.
assert.match(readFileSync("mcp/app/map.html", "utf8"), new RegExp(`the newest ${PLACES_KEPT}, each kept ${KEPT_DAYS} days`));
console.log("mcp app tests passed");
