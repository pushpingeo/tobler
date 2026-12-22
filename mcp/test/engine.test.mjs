// The MCP engine, offline: every fetch fails and the model returns an empty judgement (as the gate's --offline), so
// this proves the plumbing, not an answer. Needs the private skills at worker/private (or TOBLER_SKILLS_DIR), as the
// gate does. Run from the repo's root: node mcp/test/engine.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEngine } from "../engine.mjs";
import { withManifest } from "../../scripts/private-skills.mjs";

const readCore = await withManifest(async (path, kind) => (kind === "text" ? readFileSync(path, "utf8") : JSON.parse(readFileSync(path, "utf8"))));
let modelCalls = 0;
const engine = createEngine({
  readCore,
  callClaude: async () => { modelCalls++; return { content: [{ type: "text", text: "Offline.\n```json\n{\"decision\":\"\",\"decision_why\":\"\",\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```" }], usage: { input_tokens: 1000, output_tokens: 100 }, stop_reason: "end_turn" }; },
  atlas: async () => { throw new Error("offline"); },
  epsg: async () => { throw new Error("offline"); },
  fetchFn: async () => { throw new Error("offline"); },
});
const desk = {};
const coordsIn = (o) => JSON.stringify(o).match(/"coordinates"\s*:/);

// Typed coordinates come back as a candidate (read in code, not searched for).
let r = await engine.call("find_place", { query: "55.9776, -3.6011" }, desk);
const c = r.result.candidates?.[0];
assert.ok(c?.id, `a candidate from typed coordinates (${JSON.stringify(r.result).slice(0, 200)})`);
assert.equal(desk.next_candidate, 1);
assert.ok(!coordsIn(r.result), "no coordinate lists in what the host reads");

// A 1 km² square on it, then a second call finds another candidate numbered on (C2, not C1 again).
r = await engine.call("make_place", { anchor: c.id, shape: "square", area_km2: 1, words: "a 1 km² site at 55.9776, -3.6011", match: "none", reason: "typed coordinates", name: "Test site", site_defined: true }, desk);
assert.equal(desk.places.length, 1, JSON.stringify(r.result).slice(0, 300));
assert.equal(r.result.place_now?.name, "Test site");
assert.ok(r.result.place_now.area_km2 > 0.99 && r.result.place_now.area_km2 < 1.01, `about 1 km² (${r.result.place_now.area_km2})`);
assert.ok(!coordsIn(r.result), "make_place's reply has no outline");
r = await engine.call("find_place", { query: "56.0, -3.5" }, desk);
assert.equal(r.result.candidates?.[0]?.id, "C2", "candidates are numbered on across calls");
assert.equal(desk.candidates.length, 2);

// A key keeps its newest 50 sites (10 Dec): the oldest drop off on the next call; candidates aren't counted.
{
  const big = { places: Array.from({ length: 55 }, (_, i) => ({ ...desk.places[0], id: `old${i}`, name: `Old ${i}`, alias: `Area ${i}` })) };
  await engine.call("find_place", { query: "55.9776, -3.6011" }, big);
  assert.equal(big.places.length, 50, "a desk keeps 50 sites");
  assert.equal(big.places[0].name, "Old 5", "the oldest five dropped");
  assert.equal(big.places.at(-1).name, "Old 54", "the newest kept");
}
// And a site held longer than analyses are saved for (90 days) drops off (R16, 14 Dec); one without a date is dated now.
{
  const d = { places: [{ ...desk.places[0], id: "a", name: "Aged", desk_at: "2020-01-01T00:00:00Z" }, { ...desk.places[0], id: "b", name: "Undated" }] };
  await engine.call("find_place", { query: "55.9776, -3.6011" }, d);
  assert.deepEqual(d.places.map((p) => p.name), ["Undated"], "a site older than 90 days drops off");
  assert.ok(Date.now() - Date.parse(d.places[0].desk_at) < 60000, "an undated site is dated when the desk first keeps it");
}

// The working set, step 6 (19 Dec): an account desk carries archived names and project names. list_places gives each
// live site its project; include_archived adds archived ones apart (names, project, date only); a tool that names an
// archived site is told it's archived, and a new site doesn't take an archived one's name.
{
  const live = { ...desk.places[0], id: "w1", name: "West field", tags: ["t_proj01"] };
  const d = { places: [live, { ...desk.places[0], id: "w2", name: "Loose site" }], account: true, projects: { t_proj01: "Granary" },
    archived: [{ name: "Linlithgow North", tags: ["t_proj01"], archived_at: "2026-12-19T09:00:00.000Z" }, { name: "Old pier", tags: [], archived_at: "2026-12-18T09:00:00.000Z" }] };
  let l = await engine.call("list_places", {}, d);
  assert.deepEqual(l.result.places.map((p) => [p.name, p.project]), [["West field", "Granary"], ["Loose site", null]]);
  assert.equal(l.result.archived_places, undefined, "archived sites only when asked");
  assert.ok(!JSON.stringify(l.result).includes("Linlithgow North"));
  l = await engine.call("list_places", { include_archived: true }, d);
  assert.deepEqual(l.result.archived_places, [{ name: "Linlithgow North", project: "Granary", archived_at: "2026-12-19T09:00:00.000Z" }, { name: "Old pier", project: null, archived_at: "2026-12-18T09:00:00.000Z" }]);
  assert.equal(l.result.places.length, 2, "archived sites are listed apart, not as places");
  const msg = /Linlithgow North is archived\. Restore it on asktobler\.com, or ask to restore it\.$/;
  await assert.rejects(() => engine.call("plan_screen", { place: "linlithgow north", asset_type: "solar" }, d), msg);
  await assert.rejects(() => engine.call("screen_place", { place: "Linlithgow North", asset_type: "solar", plan_id: "x" }, d), msg);
  await assert.rejects(() => engine.call("draw_view", { near: "Linlithgow North" }, d), msg);
  await assert.rejects(() => engine.call("map_layers", { place: "Linlithgow North" }, d), msg);
  const m = await engine.call("measure", { from: "Linlithgow North" }, d).catch((e) => ({ error: e.message }));
  assert.match(JSON.stringify(m), /Linlithgow North is archived/, `measure says so (${JSON.stringify(m).slice(0, 200)})`);
  const nope = await engine.call("plan_screen", { place: "Nowhere" }, d).catch((e) => e.message);
  assert.match(nope, /No place called "Nowhere"/, "an unknown name is still unknown");
  // A new site named like an archived one gets "(2)".
  const md = await engine.call("make_place", { anchor: "West field", shape: "square", area_km2: 1, words: "a site", match: "none", reason: "test", name: "Old pier", site_defined: true }, d);
  assert.equal(d.places.at(-1).name, "Old pier (2)", JSON.stringify(md.result).slice(0, 300));
  // A key with no account: project null, nothing archived.
  l = await engine.call("list_places", { include_archived: true }, { places: [desk.places[0]] });
  assert.equal(l.result.places[0].project, null);
  assert.deepEqual(l.result.archived_places, []);
  console.log("mcp archived places tests passed");
}

// The plan: no model call, nothing fetched.
r = await engine.call("plan_screen", { place: "Test site", asset_type: "solar" }, desk);
assert.equal(modelCalls, 0, "a plan asks no model");
assert.ok(r.result.will?.checks > 0, `the plan lists checks (${JSON.stringify(r.result.will)})`);
// Every check by name, with how far it looks; the ones with no data here say why (9 Dec).
assert.equal(r.result.will.list?.length, r.result.will.checks, "one line per check");
assert.equal(r.result.will.list.filter((c) => c.no_data).length, r.result.will.no_data, "the no-data count is the list's");
assert.ok(r.result.will.list.every((c) => c.label && c.topic && (c.reach_km === null || c.reach_km >= 0)), "each has a label, a topic and a reach");
assert.ok(r.result.will.list.some((c) => c.must), "must-checks are marked");
assert.ok(!coordsIn(r.result), "a plan has no coordinate lists");

const planIdSolar = r.result.plan_id;
assert.ok(/^[A-Za-z0-9_-]{12}$/.test(planIdSolar || ""), "the plan has an id");

// No plan id, or a plan for other inputs: nothing runs, no model is called, and the plan comes back (fault 55).
r = await engine.call("screen_place", { place: "Test site", asset_type: "solar" }, desk);
assert.equal(r.held, "no_plan"); assert.equal(modelCalls, 0); assert.equal(r.result.plan_id, planIdSolar);
r = await engine.call("screen_place", { place: "Test site", asset_type: "wind-onshore", plan_id: planIdSolar }, desk);
assert.equal(r.held, "changed", "a plan for solar doesn't run a wind screen"); assert.equal(modelCalls, 0);
assert.ok(r.result.will?.checks > 0 && r.result.plan_id !== planIdSolar, "the new plan comes back with its own id");

// The screen: one judgement, a record, a share code.
r = await engine.call("screen_place", { place: "Test site", asset_type: "solar", plan_id: planIdSolar }, desk);
assert.equal(modelCalls, 1, "one judgement");
assert.ok(r.code && r.code.startsWith("v1."), "a share code to store");
assert.ok(Array.isArray(r.result.checked) && r.result.checked.length, "what was checked");
// Offline, every source that needs the network is "not checked", never "none found" (Tobler's own reference files
// still answer).
assert.ok(r.result.checked.filter((x) => !/Tobler reference/.test(x.dataset)).every((x) => x.result === "not checked"), "offline, nothing is 'none found'");
assert.ok(!coordsIn(r.result), "the run's detail has no coordinates");
const code = r.code;

// A run read back from its stored code, and its briefing, written by code.
r = await engine.call("get_run", {}, desk, { code });
assert.equal(r.result.site, "Test site");
// How coordinates were reached, from the one writer (js/presentation.js presentationLine; Rob, 12 Dec).
assert.match(r.result.coordinate_system || "", /\(EPSG:\d+\)/, JSON.stringify(r.result.coordinate_system));
r = await engine.call("get_briefing", {}, desk, { code });
assert.ok(r.result.scenes?.length, JSON.stringify(r.result).slice(0, 200));
assert.ok(r.result.scenes.every((s) => s.title && s.text), "each scene is a title and its text");
assert.ok(!coordsIn(r.result), "the briefing has no positions");

// Unknown place, unknown tool.
await assert.rejects(engine.call("screen_place", { place: "Nowhere", asset_type: "solar" }, desk), /No place called "Nowhere"/);
await assert.rejects(engine.call("delete_everything", {}, desk), /Unknown tool/);
console.log("mcp engine tests passed");

// The person's own file (site_from_file, 5 Dec): read and placed by Tobler's reader, never by the host.
{
  const fx = (n) => readFileSync(`test/fixtures/import/${n}`);
  const d2 = {};
  // A zipped shapefile in British National Grid, sent as base64: one polygon, so the site is made at once.
  r = await engine.call("site_from_file", { files: [{ name: "redline.zip", base64: fx("redline.zip").toString("base64") }] }, d2);
  assert.equal(d2.places.length, 1, JSON.stringify(r.result).slice(0, 300));
  const pl = r.result.places?.[0];
  assert.ok(pl && Math.abs(pl.area_km2 - 0.04) < 0.001, `about 4 ha (${JSON.stringify(pl)})`);
  assert.equal(d2.places[0].origin?.method, "file", "made from a file (invariant 5)");
  assert.ok(/British National Grid|27700/.test(JSON.stringify(r.result.coordinate_system)), `says how it was placed (${r.result.coordinate_system})`);
  assert.ok(!coordsIn(r.result), "no coordinate lists in what the host reads");
  assert.ok(!d2.file, "a used file isn't kept");

  // A KML with several features: Tobler asks which, keeps the file, and the next call picks without sending it again.
  const d3 = {};
  r = await engine.call("site_from_file", { files: [{ name: "sites.kml", text: fx("sites.kml").toString("utf8") }] }, d3);
  assert.ok(r.result.choose && r.result.features?.length > 1, JSON.stringify(r.result).slice(0, 300));
  assert.ok(!coordsIn(r.result), "the list has labels and sizes, not coordinates");
  assert.ok(d3.file, "the file waits on the desk");
  const poly = r.result.features.find((f) => f.kind === "polygon") || r.result.features[0];
  r = await engine.call("site_from_file", { features: [poly.fid], ...(poly.kind === "polygon" ? {} : { width_m: 30 }) }, d3);
  assert.equal(d3.places.length, 1, JSON.stringify(r.result).slice(0, 300));
  assert.ok(!d3.file, "and is dropped once used");

  // Junk and size limits are refused in words.
  await assert.rejects(() => engine.call("site_from_file", { files: [{ name: "x.shp" }] }, {}), /text|base64/);
  await assert.rejects(() => engine.call("site_from_file", {}, {}), /No file has been sent/);
  console.log("mcp site_from_file tests passed");
}

// The map view (MCP Apps; spike 5 Dec, real build 6 Dec): drawing a site, where the drawing map opens, and a run's layers.
{
  const d4 = {};
  // A point and a 500 m buffer: a geodesic circle of about 0.785 km², made a place and recorded as drawn.
  r = await engine.call("save_drawn_site", { point: [-3.6011, 55.9776], radius_m: 500, name: "Drawn circle" }, d4);
  assert.equal(d4.places.length, 1);
  assert.equal(r.result.place.name, "Drawn circle");
  assert.ok(Math.abs(r.result.place.area_km2 - Math.PI * 0.25) < 0.01, `about 0.785 km² (${r.result.place.area_km2})`);
  assert.equal(d4.places[0].origin.method, "drawn", "made by drawing (invariant 5)");
  assert.equal(d4.places[0].origin.radius_m, 500);
  // An area drawn clockwise is stored anticlockwise; unclosed rings are closed.
  r = await engine.call("save_drawn_site", { polygon: [[-3.61, 55.97], [-3.60, 55.97], [-3.60, 55.98], [-3.61, 55.98]].reverse() }, d4);
  assert.equal(d4.places.length, 2);
  const ring = d4.places[1].feature.geometry.coordinates[0];
  assert.deepEqual(ring[0], ring.at(-1), "closed");
  let twice = 0; for (let i = 0; i < ring.length - 1; i++) twice += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  assert.ok(twice > 0, "anticlockwise outer ring");
  assert.ok(r.result.place.area_km2 > 0.6 && r.result.place.area_km2 < 0.75, `about 0.69 km² (${r.result.place.area_km2})`);
  // A bow tie, too few corners, and an empty drawing are refused in words.
  await assert.rejects(() => engine.call("save_drawn_site", { polygon: [[0, 0], [1, 1], [1, 0], [0, 1]] }, {}), /crosses itself/);
  await assert.rejects(() => engine.call("save_drawn_site", { polygon: [[0, 0], [1, 1]] }, {}), /3 to 2,000/);
  await assert.rejects(() => engine.call("save_drawn_site", { point: [0, 0], radius_m: 5 }, {}), /10 m and 50 km/);
  await assert.rejects(() => engine.call("save_drawn_site", {}, {}), /Nothing was drawn/);

  // Where the drawing map opens: the named place, as a centre and a span only (no outline).
  r = await engine.call("draw_view", { near: "Drawn circle" }, d4);
  assert.equal(r.result.label, "Drawn circle");
  assert.ok(Math.abs(r.result.centre.lat - 55.9776) < 0.001 && r.result.span_km > 1, JSON.stringify(r.result));
  assert.ok(!coordsIn(r.result), "a centre, not a coordinate list");
  r = await engine.call("draw_view", { near: "Nowhere" }, d4);
  assert.ok(r.result.not_found);

  // The desk's layers for the view (the view's own tool: shapes are for drawing, never for the model).
  r = await engine.call("map_layers", {}, d4);
  assert.equal(r.result.places.length, 2);
  assert.equal(r.result.places[0].properties.name, "Drawn circle");

  // A run's layers: the stored run's site and its findings, each with the flag that cites it first.
  const { shareCode } = await import("../../js/share.js");
  const rec = JSON.parse(readFileSync("test/fixtures/runs/granary-wind-farm.json", "utf8"));
  const share = await shareCode(rec);
  r = await engine.call("map_layers", { run_id: "x" }, { places: [] }, { code: share.code });
  assert.equal(r.result.kind, "run");
  assert.ok(r.result.site?.geometry, "the site");
  assert.ok(r.result.evidence.length > 0 && r.result.evidence.some((f) => f.properties.flag), "findings, some cited by a flag");
  assert.ok(r.result.flags.length > 0 && r.result.flags[0].id === "F-01");
  assert.ok(r.result.evidence.every((f) => !("details" in f.properties)), "properties trimmed");
  // Drawn as the page draws (6 Dec): each finding with its topic's colour and label and a distance band; a legend of
  // the topics drawn; the sheet's distance rings; the report's address.
  const { TOPICS } = await import("../../js/findings.js");
  const colours = new Set(Object.values(TOPICS).map((t) => t.colour));
  assert.ok(r.result.evidence.every((f) => colours.has(f.properties._c) && f.properties.topic && ["near", "close", "wider"].includes(f.properties.band)), "topic colour, label and band on every finding");
  assert.ok(!r.result.evidence.some((f) => f.properties._c === "#d1352a"), "red is the site's alone");
  assert.ok(r.result.legend.length > 0 && r.result.legend.length <= colours.size && r.result.legend.every((t) => colours.has(t.colour)), "a legend from the topic palette");
  assert.ok(r.result.rings.every((f) => /Polygon/.test(f.geometry.type) && /k?m$/.test(f.properties.label)), "rings labelled by distance");
  // An area the link cut at its check's reach (22 Dec): marked, so the view doesn't outline it, with its real boundary beside it.
  assert.equal(r.result.outlines, undefined, "nothing cut, nothing extra");
  {
    const site = rec.features.find((f) => f.properties.role === "site"), [x, y] = site.geometry.coordinates.flat(9);
    const wide = { ...rec, features: [...rec.features, { type: "Feature", properties: { role: "evidence", fid: "WIDE", name: "Farmland", theme: "land-use", distance_km: 0, relation: "covers", dataset: "Farmland" }, geometry: { type: "Polygon", coordinates: [[[x, y - 2], [x + 2, y - 2], [x + 2, y + 2], [x, y + 2], [x, y - 2]]] } }] };
    const m = (await engine.call("map_layers", { run_id: "x" }, { places: [] }, { code: (await shareCode(wide)).code })).result;
    const f = m.evidence.find((e) => e.properties.fid === "WIDE");
    assert.ok(f, "the wide area is on the map");
    assert.equal(f.properties.cut, true); assert.equal(m.outlines.length, 1);
    assert.deepEqual([m.outlines[0].geometry.type, m.outlines[0].geometry.coordinates.length, m.outlines[0].geometry.coordinates[0].length], ["MultiLineString", 1, 2], "its one real side");
    assert.equal(m.outlines[0].properties._c, f.properties._c); assert.match(m.open_side, /carries on past it/);
  }
  r = await engine.call("map_layers", { run_id: "A".repeat(22), base: "https://asktobler.com" }, { places: [] }, { code: share.code });
  assert.equal(r.result.report_url, `https://asktobler.com/report?run=${"A".repeat(22)}`);
  // A rectangle is recorded as one, and the drawing map can start in rectangle mode.
  r = await engine.call("save_drawn_site", { polygon: [[-3.61, 55.97], [-3.60, 55.97], [-3.60, 55.98], [-3.61, 55.98], [-3.61, 55.97]], shape: "rectangle" }, d4);
  assert.equal(d4.places.at(-1).origin.shape, "rectangle");
  assert.equal((await engine.call("draw_view", { start: "rectangle" }, d4)).result.start, "rectangle");

  // The run's map sheet for the view's picture: the cartography skill's A3 sheet in the run's grid (BNG here, through
  // the registry's transformation, faked offline), with its ticks, and the basemap's warp plan as plain arrays.
  const { offline } = await import("../../test/epsg-offline.mjs");
  const e2 = createEngine({ readCore, callClaude: async () => { throw new Error("no model"); }, atlas: async () => { throw new Error("offline"); }, epsg: offline(), fetchFn: async () => { throw new Error("offline"); } });
  // The fixture predates 3 Dec's recorded units; a run today records them (invariant 11).
  const rec3 = { ...rec, tobler_run: { ...rec.tobler_run, presentation_crs: { ...rec.tobler_run.presentation_crs, axis_units: "metre" } } };
  const share3 = await shareCode(rec3);
  await assert.rejects(() => e2.call("map_sheet", {}, { places: [] }, { code: share.code }), /grid's units/);
  r = await e2.call("map_sheet", { kind: "around" }, { places: [] }, { code: share3.code });
  assert.equal(r.result.paper, "A3");
  assert.match(r.result.crs, /27700/);
  assert.ok(r.result.svg.startsWith("<svg") && r.result.svg.includes(r.result.basemap_href) && !r.result.svg_plain.includes(r.result.basemap_href), "the sheet, with a stand-in for the basemap");
  assert.ok(/1:[\d,]+ at A3/.test(r.result.svg), "the scale on the sheet");
  assert.ok(Array.isArray(r.result.warp.sx) && r.result.warp.sx.length === r.result.warp.cols * r.result.warp.rows && r.result.warp.widthPx > 1500, "the warp plan, JSON-safe");
  const old = (await shareCode({ ...rec, tobler_run: { ...rec.tobler_run, presentation_crs: null } })).code;
  await assert.rejects(() => e2.call("map_sheet", {}, { places: [] }, { code: old }), /no presentation coordinate system/);
  console.log("mcp map view tests passed");
}
