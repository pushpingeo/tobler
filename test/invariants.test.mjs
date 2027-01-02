// Invariants (CLAUDE.md): the few things that must always be true of Tobler, checked so that drift fails a test
// instead of relying on someone noticing. Each known breach is listed in KNOWN with its reason; a new breach fails.
// To change a rule or add to KNOWN, ask Rob first (Rob, 23 Nov: "how do you build applications with intent?").
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { placeToolDefs, projectSummary } from "../js/placetools.js";
import { readFiles, fileSummary } from "../js/fileimport.js";
import * as R from "../js/reference.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (/^(node_modules|vendor|\.git|fixtures|eval|data)$/.test(n)) return [];
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const files = walk(ROOT).map((p) => relative(ROOT, p));
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const pageCode = files.filter((f) => /^js\/.*\.js$/.test(f));

// Known breaches, waiting for Rob's decision. Each entry: file → why it's allowed for now.
const KNOWN = {
  geodesy: {}, // fileimport.js's built-in shifts went on 12 Dec 2026, once the pinned registry copy existed (Rob)
  cdn: {},
};
const unexpected = (hits, allowed = {}) => hits.filter((f) => !allowed[f]);

await test("I1 geodesy: only epsgtools.js and transform.js hold datum shifts or choose transformations", () => {
  // Datum shift parameters or a pinned transformation: towgs84 strings, Helmert parameter literals, EPSG operation picks.
  const SHIFT = /towgs84|datum_params\s*[:=]\s*\[|\btx\s*:\s*-?\d+(\.\d+)?\s*,\s*ty\s*:|446\.448|-125\.157|482\.53?\b/;
  const hits = pageCode.filter((f) => !["js/epsgtools.js", "js/transform.js"].includes(f) && SHIFT.test(read(f)));
  assert.deepEqual(unexpected(hits, KNOWN.geodesy), [], "datum shifts outside the registry path; ask Rob before adding one");
  // Known breaches that have been fixed should leave the list, so it stays honest.
  for (const f of Object.keys(KNOWN.geodesy)) assert.ok(hits.includes(f), `${f} no longer breaks I1: remove it from KNOWN`);
});

await test("I1 practice: geodesy-practice.json names operations by EPSG code only, and only epsgtools.js reads it", () => {
  // Rob, 12 Dec 2026: approved practice rows are the one place outside epsgtools.js that names an operation.
  const p = JSON.parse(read("catalogue/geodesy-practice.json"));
  assert.ok(p.version && Array.isArray(p.rows) && p.rows.length, "practice needs a version and rows");
  const KEYS = ["id", "source", "target", "extent", "operation", "why", "reference", "approved"];
  for (const r of p.rows) {
    assert.deepEqual(Object.keys(r).sort(), [...KEYS].sort(), `practice row ${r.id}: only ${KEYS.join(", ")}`);
    for (const k of ["source", "target", "extent", "operation"]) assert.ok(Number.isInteger(r[k]), `practice row ${r.id}: ${k} must be an EPSG code`);
    for (const k of ["id", "why", "reference", "approved"]) assert.ok(typeof r[k] === "string" && r[k].trim(), `practice row ${r.id}: ${k} must be said`);
  }
  // Readers: epsgsnapshot.js loads it, epsgtools.js decides with it. Nothing else in the page or MCP touches it.
  const code = files.filter((f) => /^(js|mcp)\/.*\.(m?js)$/.test(f));
  const readers = code.filter((f) => /geodesy-practice\.json["'`]|\bloadPractice\s*\(/.test(read(f)));
  assert.deepEqual(readers.sort(), ["js/epsgsnapshot.js", "js/epsgtools.js"], "only epsgtools.js (via epsgsnapshot.js) reads geodesy practice");
});

await test("I3 the model never does geometry: no tool takes coordinate lists (one exception, the person's own typed points), and the summaries carry none", async () => {
  const defs = placeToolDefs([]);
  const takesGeometry = (schema, path = "") => Object.entries(schema?.properties || {}).flatMap(([k, v]) => {
    const p = `${path}${k}`;
    if (v.type === "array" && v.items?.type === "array") return [p];
    if (/^(geometry|coordinates|geojson|polygon|ring)s?$/i.test(k)) return [p];
    return v.type === "object" ? takesGeometry(v, `${p}.`) : [];
  });
  const found = defs.flatMap((d) => takesGeometry(d.input_schema).map((p) => `${d.name}.${p}`));
  // transform.points: latitude and longitude the person typed, copied exactly; the maths is done in code.
  assert.deepEqual(found, ["transform.points"]);
  // And what the analyst sees each turn: the project summary and a dropped file's summary carry no coordinate pairs.
  const PAIR = /\[\s*-?\d+\.\d+\s*,\s*-?\d+\.\d+\s*\]/;
  const fix = (n) => ({ name: n, bytes: new Uint8Array(readFileSync(join(ROOT, "test/fixtures/import", n))) });
  const file = await readFiles([fix("areas.shp"), fix("areas.dbf")]);
  const ref = R.createReference(async (n) => JSON.parse(read(`data/ref/${n}.json`)));
  const place = { name: "Area A", status: "accepted", feature: { type: "Feature", properties: {}, geometry: file.features[0].geometry }, origin: { method: "drawn" }, edits: [] };
  const summary = await projectSummary(ref, [place], "Area A", null, [], file);
  assert.ok(!PAIR.test(summary), "coordinates in the project summary");
  assert.ok(!PAIR.test(JSON.stringify(fileSummary(file))), "coordinates in the file summary");
});

await test("I6 no CDN at run time: pages load only vendored files", () => {
  const CDN = /https?:\/\/(unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|esm\.sh|cdn\.skypack\.dev|fonts\.googleapis\.com|ga\.jspm\.io)/;
  const hits = files.filter((f) => /\.(html|js|css|mjs)$/.test(f) && !/^(scripts|test)\//.test(f) && CDN.test(read(f)));
  assert.deepEqual(unexpected(hits, KNOWN.cdn), [], "a page loads from a CDN");
});

await test("I7 the person's files stay in the browser: the file readers make no network calls", () => {
  for (const f of ["js/fileimport.js", "js/filedrop.js", "js/pdfread.js"]) {
    const src = read(f).replace(/\/\/.*$/gm, "");
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|import\(\s*["']https?:/.test(src), `${f} reaches the network`);
  }
  // A document's text (13 Dec, invariant 7 as reworded with Rob): sent only by js/docread.js, only to tobler-api's
  // reading route (and /skills for the method's version); the page's log of it holds no text; the Worker's reading
  // route stores nothing.
  const dr = read("js/docread.js").replace(/\/\/.*$/gm, "");
  const urls = [...[...dr.matchAll(/fetchFn\(`([^`]*)`/g)].map((m) => m[1].replace(/^\$\{[^}]*\}/, "")), ...[...dr.matchAll(/\bpath: "([^"]*)"/g)].map((m) => m[1])];
  assert.deepEqual(urls.sort(), ["/skills", "/v1/read"], "js/docread.js reaches somewhere other than the reading route");
  assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket/.test(dr));
  // One sender (js/askclaude.js, 31 Dec): it goes only where its caller says, and only these callers use it.
  const ask = read("js/askclaude.js").replace(/^\s*\/\/.*$/gm, "");
  assert.ok((ask.match(/fetchFn\(/g) || []).length === 1 && /fetchFn\(proxyUrl\.replace\([^)]*\) \+ path,/.test(ask) && !/https?:|XMLHttpRequest|sendBeacon|WebSocket/.test(ask), "js/askclaude.js reaches somewhere its caller didn't name");
  assert.deepEqual(pageCode.filter((f) => /\baskClaude\b/.test(read(f)) && f !== "js/askclaude.js").sort(), ["js/claude.js", "js/docread.js", "js/figurecopy.js"], "another file sends to the model");
  const log = read("js/ws/docreader.js").match(/sessionLog\.push\(([^\n]*)\)/)?.[1] || "";
  assert.ok(log && !/\btext\b|\bpages:\s*sent\.pages(?!\.length)|\bsummary\b|\bdata\b/.test(log), "the session log of a reading carries document text");
  const wk = read("worker/worker.js"); const at = wk.indexOf('if (route === "/v1/read") {');
  assert.ok(at > 0 && !/LOGS|\.put\(|\.add\(/.test(wk.slice(at, wk.indexOf("\n    }\n", at))), "the Worker's reading route stores something");
  // One picture of a map figure's page, and what's copied off it (invariants 3 and 7 as reworded with Rob, 30 Dec): sent only by js/figurecopy.js,
  // only to its own route, holding the picture and nothing else; asked for in one place, the panel's button; the page's log says that it was read,
  // never what; the Worker's route stores nothing, and the general route refuses pictures.
  const fc = read("js/figurecopy.js").replace(/^\s*\/\/.*$/gm, "");
  assert.deepEqual([...fc.matchAll(/\bpath: "([^"]*)", body: (\{[^}]*\})/g)].map((m) => [m[1], m[2]]), [["/v1/figure", "{ picture: picture.data }"]], "js/figurecopy.js sends something other than one picture to its route");
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|sessionLog|localStorage|indexedDB/.test(fc), "js/figurecopy.js reaches the network, a log or a store by itself"); assert.match(fc, /retry: false/, "a figure's picture could go twice for one yes");
  assert.deepEqual(pageCode.filter((f) => /\baskForCopy\b/.test(read(f)) && f !== "js/figurecopy.js"), ["js/ws/figurepanel.js"]);
  const fp = read("js/ws/figurepanel.js"), body = (n) => { const i = fp.indexOf(`function ${n}(`); return fp.slice(i, fp.indexOf("\n}\n", i)); };
  assert.equal((fp.match(/askForCopy\(/g) || []).length, 1); assert.ok(body("readIt").includes("askForCopy(") && (fp.match(/\breadIt\b/g) || []).length === 2 && /on\("read", readIt\)/.test(fp), "a figure is read without a press of its button");
  const logged = body("logCopy").match(/sessionLog\.push\((.*)\);/)?.[1] || ""; assert.ok(logged && !/\.read\b|\.copy\b|\.data\b|\.said\b|\.text\b|\.names\b/.test(logged), "the session log of a figure's reading carries what was copied");
  const fr = wk.indexOf("function figureReply("), fa = wk.indexOf('if (route === "/v1/figure") {'); assert.ok(fr > 0 && fa > 0);
  for (const part of [wk.slice(fr, wk.indexOf("\n}\n", fr)), wk.slice(fa, wk.indexOf("\n    }\n", fa))]) assert.ok(!/LOGS|\.put\(|\.add\(|console\./.test(part), "the Worker's figure route stores or logs something");
  assert.match(wk, /route === "\/v1\/messages" && \(body\?\.prompt\?\.kind === "figure" \|\| holdsPicture\(body\?\.messages\)\)/, "the general route takes pictures");
});

await test("I8 one model setting: the model id lives only in js/config.js (and the Worker's env)", () => {
  const hits = pageCode.filter((f) => f !== "js/config.js" && /["'`]claude-(haiku|sonnet|opus|fable|mythos)-[\d-]+["'`]/.test(read(f)));
  assert.deepEqual(hits, []);
});

await test("I10 one presentation CRS per run: chosen once, by js/presentation.js, from the grid table; outputs only read it", async () => {
  const src = (f) => read(f).replace(/^\s*\/\/.*$/gm, "");
  // Chosen in one place: only presentation.js reads the grid table's rows (the page only loads it for the host).
  const readsRows = pageCode.filter((f) => /\bgrids\??\.grids\b/.test(src(f)));
  assert.deepEqual(readsRows, ["js/presentation.js"], "the grid table's rows read outside js/presentation.js");
  // Once per run: one call, in the run (js/ntrrun.js), and the record field set only there.
  const calls = pageCode.filter((f) => f !== "js/presentation.js" && /\bpresentationCrs\s*\(/.test(src(f)));
  assert.deepEqual(calls, ["js/ntrrun.js"]);
  assert.equal((src("js/ntrrun.js").match(/\bpresentationCrs\s*\(/g) || []).length, 1, "chosen more than once in a run");
  const sets = pageCode.filter((f) => f !== "js/ntrrun.js" && /presentation_crs\s*(=(?!=)|:)/.test(src(f)));
  assert.deepEqual(sets, [], "only the run sets presentation_crs; outputs read it");
  // No output picks its own: projection definitions (proj4 strings, UTM codes built from a zone) only where files are
  // read (fileimport.js, the native-reading core nativeread.js, the cross-check) and in presentation.js. An output
  // projects through presentation.js's projectorFor.
  const PROJ = /["'`]\+proj=|\b32[67]00\s*\+|\bproj4\s*\(/;
  const ALLOWED = { "js/fileimport.js": "reads the person's files in their own CRS", "js/presentation.js": "the presentation CRS and its projector",
    "js/crosscheck.js": "reads a service's native coordinates to check its WGS 84 (presentation.js's definitions)",
    "js/nativeread.js": "the native-reading core: a source's own projection, unprojected on its own datum (Rob, 12 Dec 2026)" };
  const projects = pageCode.filter((f) => PROJ.test(src(f)));
  assert.deepEqual(unexpected(projects, ALLOWED), [], "a file builds its own projection; outputs use projectorFor (js/presentation.js)");
  // The grid table holds projections only: no datum shift (invariant 1), codes as numbers, every region with an outline.
  const grids = JSON.parse(read("catalogue/grids.json"));
  for (const g of grids.grids) {
    const c = g.crs || g.zones;
    assert.ok(Number.isInteger(c.code ?? c.code_base) && Number.isInteger(c.base), `${g.id}: EPSG codes as numbers`);
    assert.ok(/^\+proj=\w+/.test(c.projection) && !/towgs84|nadgrids|\+datum=(?!WGS84)|\+pm=/i.test(c.projection), `${g.id}: a projection only, no datum shift`);
    assert.ok(["uk-areas", "countries"].includes(g.outline.layer) && g.outline.names.length, `${g.id}: a real outline`);
  }
  // The field travels: the share link's allow-list keeps it, and the report prints it.
  assert.match(src("js/share.js"), /pick\(r, \["presentation_crs"\]\)/);
  assert.match(src("js/reportpage.js"), /r\.presentation_crs/);
});

await test("I10 the briefing's map is a display, not an output: no coordinate, grid, tick or scale, and no projection of its own", () => {
  // Rob's ruling, 2 Dec: a map in a narrated briefing isn't a map sheet, so it is drawn in Web Mercator like the
  // workspace map. That holds only while it shows none of the things a presentation CRS exists for. If one is ever
  // wanted, it goes through projectorFor like any other output, and this test changes with Rob's say-so.
  const src = read("js/videopage.js").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/ScaleControl|NavigationControl|GeolocateControl|new\s+[\w.]*AttributionControl|addControl\s*\(|graticule|\bticks?\b|\bgrid\b/.test(src), "a scale, a grid or a map control on the briefing's map");
  assert.ok(!/projectorFor|presentation_crs|proj4|["'`]\+proj=/.test(src), "the briefing's map projects nothing itself");
  assert.ok(!/toFixed\(\s*[4-9]\s*\)|\blat(itude)?\b|\blon(gitude)?\b|\beasting\b|\bnorthing\b/i.test(src.replace(/\.lng\b|\.lat\b/g, "")), "a coordinate written out on the briefing page");
  assert.match(src, /attributionControl:\s*false/);
  for (const f of ["video.html", "css/video.css"]) assert.ok(!/maplibregl-ctrl-scale|scale-bar|graticule/.test(read(f)), `${f} styles a scale or a grid`);
});

await test("I11 grid labels follow the run's CRS: written only by js/presentation.js, never with units of an output's own", () => {
  // The labels themselves, on drawn outputs, are checked against the record by test/gridlabels.test.mjs
  // (js/gridaudit.js). This part keeps the formatting in one place, so there's only one thing for that test to prove.
  const code = (f) => read(f).replace(/^\s*\/\/.*$/gm, "").replace(/\/\/ .*$/gm, "");
  const writers = pageCode.filter((f) => /\b(groupMetres|gridLabel|gridUnits|axisUnitsOf)\s*(=|\()\s*(\(|[\w{])/.test(code(f)) && /(const|function)\s+(groupMetres|gridLabel|gridUnits|axisUnitsOf)\b/.test(code(f)));
  assert.deepEqual(writers, ["js/presentation.js"], "grid labels formatted outside js/presentation.js");
  const own = (f) => /["'`]\s?m[EN]\b|in metres\.|<units>(meters|metres|feet)<\/units>/.test(code(f));
  assert.deepEqual(pageCode.filter((f) => !["js/presentation.js", "js/gridaudit.js"].includes(f) && own(f)), [], "an output writes grid units itself");
  assert.match(code("js/mapsheet.js"), /gridLabel\(t\.v, "e", plan\.pc/);
  assert.match(code("js/mapsheet.js"), /gridLabel\(t\.v, "n", plan\.pc/);
  assert.match(code("js/datapack.js"), /<units>\$\{srs\.units\}<\/units>/);
  // The checker is written on its own: it must not call the formatter it checks.
  assert.ok(!/from "\.\/presentation\.js"/.test(code("js/gridaudit.js")), "js/gridaudit.js imports the formatter it checks");
});

await test("I12 a query says whether it's complete: every layer answer carries it, and a sample never reads as none found", async () => {
  // Every answer the run keeps for a layer goes through js/query.js withCompleteness (or is a failure), so a check
  // never works completeness out for itself.
  const code = (f) => read(f).replace(/^\s*\/\/.*$/gm, "");
  const sets = code("js/ntrrun.js").match(/layerAnswers\.set\([^;]*/g) || [];
  assert.ok(sets.length >= 3, "layerAnswers.set not found in js/ntrrun.js");
  for (const s of sets) assert.ok(/withCompleteness\(|not_checked/.test(s), `a layer answer kept without its completeness: ${s.slice(0, 80)}`);
  // The vocabulary is written in one place.
  const vocab = pageCode.filter((f) => /\bCOMPLETENESS\s*=/.test(code(f)));
  assert.deepEqual(vocab, ["js/query.js"]);
  // And the rule itself, end to end through the check and its line.
  const { fromSources, checkLine } = await import("../js/checks.js");
  const { withCompleteness } = await import("../js/query.js");
  const plan = { check: { id: "i12", topic: "heritage", label: "Listed buildings", answer: "count_by_band", must: true }, reach_km: 2 };
  const source = { title: "Listed buildings", region: "x", role: "primary" };
  for (const meta of [{ capped: true }, { partial: "some tiles unread" }]) {
    const r = fromSources(plan, [withCompleteness({ source, features: [{ name: "Far", distance_km: 9 }], meta })]);
    assert.equal(r.state, "not_checked");
    assert.ok(!/none found/.test(checkLine(r)), checkLine(r));
  }
  // The close-in re-ask (Rob, 8 Dec): how far a sample was whole is said by the fetcher (js/datatools.js), carried by
  // the run (js/ntrrun.js, into the answer's meta) and read only by js/query.js; no check or output reads it itself.
  const sayers = pageCode.filter((f) => /complete_within_km/.test(code(f))).sort();
  assert.deepEqual(sayers, ["js/datatools.js", "js/ntrrun.js", "js/query.js"], `complete_within_km read outside the query: ${sayers.join(", ")}`);
  // A sample whole only close in still isn't a none.
  const close = fromSources({ ...plan, reach_km: 0.5 }, [withCompleteness({ source, features: [], meta: { capped: true, complete_within_km: 0.1 } })]);
  assert.equal(close.state, "not_checked");
});

await test("the statement: a check's qualifiers are read only by js/statement.js (and js/checks.js, which sets them)", () => {
  // One writer for a check's answer (the statement step, 8 Dec): any other file reading these fields off a check is
  // writing words for an answer of its own. "capped", "partial" and "partly" also name layer answers' fields, so they're
  // held by receiver in the next test.
  const fields = /\.(on_site_unclear|only_partial|none_within_km|bands_imperial|presence|sampled)\b/;
  const allowed = { "js/statement.js": "the writer", "js/checks.js": "sets them" };
  const hits = [...pageCode, ...files.filter((f) => /^mcp\/[^/]+\.mjs$/.test(f))].filter((f) => !allowed[f] && fields.test(read(f)));
  assert.deepEqual(hits, [], `read only through js/statement.js: ${hits.join(", ")}`);
});

await test("the statement: \"capped\", \"partial\" and \"partly\" are read off a check only where it's named here (H7, 15 Dec)", () => {
  // The same names are layer answers' fields (a get_data reply, a fetch's meta), so the test above can't hold them by
  // name alone. Every read (not a write) of one, by receiver, is listed here with why it isn't a check's answer turned
  // into words of its own; a new reader fails until it's looked at and added, or goes through js/statement.js.
  const known = {
    "js/bringin.js a.capped": "an offered layer's reply, in the offer's own line", "js/bringin.js close.capped": "a layer reply",
    "js/bringin.js close?.capped": "a layer reply", "js/bringin.js got.capped": "a layer reply", "js/bringin.js out.capped": "a layer reply",
    "js/bringin.js p.capped": "an offered layer's look", "js/datatools.js h.capped": "a fetch's meta", "js/datatools.js h.partly": "a fetch's meta",
    "js/datatools.js f.partly": "a fetch's meta", "js/gazetteer.js got.capped": "a gazetteer reply", "js/ntrrun.js meta.capped": "a layer answer's meta",
    "js/ntrrun.js raw.capped": "a get_data reply", "js/osmchecks.js json.capped": "the OSM copy's reply", "js/osmchecks.js meta?.capped": "the OSM copy's meta",
    "js/query.js m.capped": "a fetch's meta (the query's owner)", "js/query.js m.partial": "a fetch's meta (the query's owner)",
    "js/query.js out.capped": "a get_data reply (the query's owner)", "js/reach.js ch.capped": "a reach the person asked for, capped at 50 km",
    "js/ws/servicepanel.js got.capped": "a service reply", "js/configview.js r.partly": "a configuration row (layer and gap both)",
    "js/developable.js o.partly": "the developable area's own open list", "js/developable.js r.partly": "a budget row: decides the bound, writes no words",
    "js/workflows/budget.js d.partly": "copies onto a budget row", "js/workflows/budget.js d?.partly": "copies onto a budget row",
    "js/workflows/budget.js r.partly": "a check's partly text, copied as given onto its budget row", "js/ws/runcard.js row.partly": "a budget row",
    "js/figureground.js got.capped": "the OSM copy's reply: a sample can't place a figure, so the figure is refused (Rob's yes, 24 Dec)",
    "js/industry.js r.partly": "decides an outage from a check, writes no words",
    "js/placelayers.js a.capped": "a brought-in layer's reading, copied as a value for the Data tab, no words (Rob's yes, 19 Dec)", "js/reportpage.js c.partly": "a report item, already in words from js/checks.js",
  };
  const scope = [...pageCode, ...files.filter((f) => /^mcp\/[^/]+\.mjs$/.test(f))].filter((f) => !/^js\/vendor\//.test(f) && !["js/statement.js", "js/checks.js"].includes(f));
  const RE = /([A-Za-z_]+\??)\.(capped|partial|partly)\b(?!\s*=[^=])/g;
  const seen = new Set();
  for (const f of scope) for (const m of read(f).replace(/\/\/.*$/gm, "").matchAll(RE)) seen.add(`${f} ${m[1]}.${m[2]}`);
  const unknown = [...seen].filter((k) => !known[k]).sort();
  assert.deepEqual(unknown, [], `read a check's qualifier through js/statement.js, or name why this isn't one: ${unknown.join(", ")}`);
  const gone = Object.keys(known).filter((k) => !seen.has(k));
  assert.deepEqual(gone, [], `no longer read; take it off the list: ${gone.join(", ")}`);
});

await test("I16 the atlas finds; Tobler keeps (invariant 15, phase 1): get_dataset only where a layer isn't kept", () => {
  // A run reads a layer's details from its kept record (catalogue/kept.json, or one taken when it was brought in); the
  // atlas is asked only about a layer being found, or by an output for a run from before kept records. The behaviour
  // (no lookup for a kept layer, same answer with the atlas down) is tested in nativefeatures.test.mjs and kept.test.mjs.
  const allowed = {
    "js/nativefeatures.js": "storedDefinition: only a layer not kept (being found), and takes what came back",
    "js/placetools.js": "bring_in_layers: a layer brought in that wasn't taken while it was found",
    "js/datapack.js": "lookUpServices: a run from before kept records, and says it looked today",
    "js/attribution.js": "lookUpAttributions: a run from before kept records",
    "js/kept.js": "names its source (taken_from), calls nothing",
  };
  const hits = [...pageCode, ...files.filter((f) => /^mcp\/[^/]+\.mjs$/.test(f))].filter((f) => /["']get_dataset["']/.test(read(f)));
  const unknown = hits.filter((f) => !allowed[f]);
  assert.deepEqual(unknown, [], `get_dataset outside the kept-record fallbacks: ${unknown.join(", ")}`);
});

await test("I14 one measurer: only js/measure.js measures, on the WGS 84 ellipsoid; no Turf measuring and no Earth radius or degree factor elsewhere", () => {
  // The page, the MCP engine and the gate share js/ (12 Dec 2026, claude/geodesy-design-2026-12-12.md). Turf's
  // measuring functions work on a sphere of 6,371.0088 km; hand-rolled factors (111.32 km a degree) are short near the
  // equator. Web Mercator's own sphere (40075016.686 m round) is display, not measuring, and stays allowed.
  const TURF = /\bturf\.(distance|area|length|bearing|destination|circle|buffer|pointToLineDistance|nearestPointOnLine|along|rhumb\w*|transformTranslate|transformRotate|transformScale)\s*\(/;
  const EARTH = /\b6371(\.\d+)?\b|\b6371008|\b111\.3\d*|\b110\.5\d*|\b111320\b|\b40075(?!016)\b/;
  const code = (f) => read(f).replace(/\/\/.*$/gm, "");
  const scope = [...pageCode, ...files.filter((f) => /^mcp\/[^/]+\.mjs$/.test(f))].filter((f) => f !== "js/measure.js");
  const turf = scope.filter((f) => TURF.test(code(f)));
  const earth = scope.filter((f) => EARTH.test(code(f)));
  assert.deepEqual(turf, [], `Turf measuring outside js/measure.js: ${turf.join(", ")}`);
  assert.deepEqual(earth, [], `an Earth radius or degree factor outside js/measure.js: ${earth.join(", ")}`);
});

await test("I13 joins by id: a screen's page key (site and number) is built and read only by js/runkey.js (the working set, 19 Dec)", () => {
  // Nothing else holds the key's separator, so nothing else can build a key by hand or split one back into its parts
  // (architect, 19 Dec: a key parsed elsewhere is what you'd undo in six months).
  const hits = files.filter((f) => /^(js|mcp)\/.*\.(m?js)$/.test(f) && f !== "js/runkey.js" && /\u241F|\\u241F/i.test(read(f)));
  assert.deepEqual(hits, [], `the run key's separator outside js/runkey.js: ${hits.join(", ")}`);
});
await test("I15 one owner for fetched layers: no fetch_features call outside js/nativefeatures.js (phase B, 12 Dec 2026)", () => {
  // Every layer read from the atlas is read in its own coordinates and taken to WGS 84 by Tobler through one owner, so
  // no caller keeps a copy the publisher's server shifted beside one Tobler shifted (claude/phase-b-native-design).
  // The page, the MCP engine and the gate share js/; mcp/ is checked too.
  const code = (f) => read(f).replace(/\/\/.*$/gm, "");
  const hits = files.filter((f) => /^(js|mcp)\/.*\.(m?js)$/.test(f) && !/\/test\//.test(f) && f !== "js/nativefeatures.js" && /["'`]fetch_features["'`]/.test(code(f)));
  assert.deepEqual(hits, [], `fetch_features outside js/nativefeatures.js: ${hits.join(", ")}`);
});

await test("I15 one owner for fetched layers: only js/nativefeatures.js reads a publisher's service itself (invariant 15, phase 2, 16 Dec)", () => {
  // Tobler's own reader (js/publisherread.js) is a second route inside fetchLayer, not a second door: a caller that
  // imported it would keep a copy no one took to WGS 84 by Tobler's pipeline, and skip the record of who read it.
  const code = (f) => read(f).replace(/\/\/.*$/gm, "");
  const hits = files.filter((f) => /^(js|mcp)\/.*\.(m?js)$/.test(f) && !/\/test\//.test(f) && !["js/nativefeatures.js", "js/publisherread.js"].includes(f)
    && /from\s+["'][./]*(js\/)?publisherread\.js["']|import\(\s*["'][./]*(js\/)?publisherread\.js["']\s*\)/.test(code(f)));
  assert.deepEqual(hits, [], `js/publisherread.js imported outside js/nativefeatures.js: ${hits.join(", ")}`);
});

await test("I16 the atlas finds; Tobler keeps: with readers.json and pins.json as they stand, no layer Tobler binds is read through the atlas (invariant 15, phase 4, 16 Dec)", async () => {
  // Rob, 16 Dec 22:27: no fallback to the atlas; a pin on the atlas's bucket counts as Tobler's; a layer being found may
  // be looked up (get_dataset), never read (fetch_features). The atlas route survives only as the shadows' atlas mode.
  const readers = JSON.parse(read("catalogue/readers.json"));
  const pins = JSON.parse(read("catalogue/pins.json"));
  const kept = JSON.parse(read("catalogue/kept.json")).layers;
  assert.equal(readers.default, "publisher", "runs read from publishers");
  assert.equal(readers.fallback, "none", "no fallback to the atlas");
  const { routeFor } = await import("../js/nativefeatures.js");
  const host = { readers, pins, keptLayers: async () => kept };
  const viaAtlas = [];
  for (const id of Object.keys(kept)) {
    const r = await routeFor(host, id, async () => { throw new Error("the atlas isn't asked for a kept layer"); });
    if (r.by === "atlas") viaAtlas.push(id);
  }
  assert.deepEqual(viaAtlas, [], `kept layers routed through the atlas: ${viaAtlas.join(", ")}`);
  // The checker, proved on a broken configuration: the atlas mode routes kept layers through the atlas.
  const some = Object.keys(kept).filter((id) => !kept[id].service?.atlas_copy).slice(0, 3);
  for (const id of some) assert.equal((await routeFor({ ...host, readers: { ...readers, default: "atlas" } }, id)).by, "atlas", "the checker would miss the atlas mode");
  // A layer not kept: looked up, never routed through the atlas, even when the lookup fails.
  const r = await routeFor({ readers, pins, keptLayers: async () => ({}) }, "not-kept", async () => { throw new Error("down"); });
  assert.equal(r.by, "none");
});

await test("I13 one owner for \"on the site\": only js/relation.js decides it, from a distance or a relation (F93, 14 Dec 2026)", () => {
  // How a feature sits against the site is js/relation.js's (isOnSite: on it; meetsSite: on it, along its edge or
  // touching it). Anywhere else, "distance 0" or a copy of the on-site relations answers the question again, and a
  // feature only touching the edge, or within positional accuracy of it, reads "on site" there and "adjacent" here.
  // Distances still compared for words or bands ("> 0 ? … away") are display, not this question.
  const RULES = [
    [/distance_km\s*(===|==|<=)\s*0(?![\d.])/, "a distance of 0 read as on the site"],
    [/!\(\s*[\w.?]*distance_km\s*>\s*0\s*\)/, "\"not more than 0 km\" read as on the site"],
    [/\[\s*["']within["']\s*,\s*["']crosses["']\s*,\s*["']covers["']\s*\]/, "a copy of the on-site relations"],
    [/relation\s*===?\s*["'](within|crosses|covers)["']/, "an on-site relation tested by name"],
  ];
  const breaches = (text) => RULES.filter(([re]) => re.test(text)).map(([, why]) => why);
  // The checker, proved on broken input first.
  for (const bad of ["if (f.distance_km === 0) on++;", "x.filter((c) => !(c.distance_km > 0))", "const ON = new Set([\"within\", \"crosses\", \"covers\"]);", "f.relation === \"crosses\""]) assert.ok(breaches(bad).length, `the checker missed: ${bad}`);
  for (const ok of ["f.distance_km > 0 ? `${km} away` : here", "isOnSite(f)", "c.distance_km <= reach + 1e-9", "x.distance_km === 0.5"]) assert.deepEqual(breaches(ok), [], `the checker flagged: ${ok}`);
  const code = (f) => read(f).replace(/\/\/.*$/gm, "");
  const scope = files.filter((f) => /^(js|mcp)\/.*\.(m?js)$/.test(f) && !/\/test\//.test(f) && f !== "js/relation.js");
  const hits = scope.flatMap((f) => breaches(code(f)).map((why) => `${f}: ${why}`));
  assert.deepEqual(hits, [], `"on the site" decided outside js/relation.js:\n  ${hits.join("\n  ")}`);
});

await test("I13 one owner for how far a check looks: only js/reach.js compares a feature's distance with a reach (H4, 14 Dec 2026)", () => {
  // withinReach in js/reach.js is the one comparison, with one tolerance; a copy elsewhere can drift (a different
  // epsilon, < for <=) and count a feature at the reach's edge in one output and not another.
  const RE = /distance_km\s*[<>]=?\s*\(?[\w.?]*[rR]each/;
  for (const bad of ["f.distance_km <= reach + 1e-9", "x.distance_km > r.reach_km", "p.distance_km <= (r.reach_km ?? 0)"]) assert.ok(RE.test(bad), `the checker missed: ${bad}`);
  for (const ok of ["withinReach(f.distance_km, reach)", "c.nearest_km <= r.whole_within_km + 1e-9", "f.distance_km > 0"]) assert.ok(!RE.test(ok), `the checker flagged: ${ok}`);
  const scope = files.filter((f) => /^(js|mcp)\/.*\.(m?js)$/.test(f) && !/\/test\//.test(f) && !/vendor/.test(f) && f !== "js/reach.js");
  const hits = scope.filter((f) => RE.test(read(f).replace(/\/\/.*$/gm, "")));
  assert.deepEqual(hits, [], `a distance compared with a reach outside js/reach.js: ${hits.join(", ")}`);
});

await test("I17 nothing in the workspace runs on import (invariant 16): init functions, called in order by js/workspace.js", async () => {
  const { offences } = await import("../scripts/toplevel.mjs");
  // Entry files run on load by design: the pages, workspace.js, and workers.
  const entry = (f) => /page\.js$|^js\/workspace\.js$|worker\.js$/.test(f);
  const scope = [...walk(join(ROOT, "js"))].map((f) => relative(ROOT, f)).filter((f) => f.endsWith(".js") && !f.startsWith("js/vendor/") && !f.startsWith("js/app-") && !entry(f));
  const hits = scope.flatMap((f) => offences(read(f)).map((o) => `${f}:${o.line} ${o.why}: ${o.text.replace(/\s+/g, " ").slice(0, 80)}`));
  assert.deepEqual(hits, [], `code that runs on import (move it into an init function):\n${hits.join("\n")}`);
  // The checker is proved on broken input.
  assert.equal(offences("import x from './x.js';\nconst f = () => document.body;\nexport function g() { window.x = 1; }\n").length, 0);
  assert.equal(offences("const a = document.createElement('p');\nfoo();\n").length, 2);
});

console.log(`${passed} invariant tests passed`);
