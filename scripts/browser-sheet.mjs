// Headless browser check of a map sheet (sheet.html, plan step 2b), desktop and phone. The basemap is synthetic:
// vector tiles built here (geojson-vt and vt-pbf, dev only) holding dots at known places, served in place of
// OpenFreeMap, drawn by the page's own MapLibre (WebGL through SwiftShader) and warped into British National Grid
// through the run's projector. Each dot must come out within a pixel of where the projector puts it. The EPSG
// registry is Tobler's pinned copy (offline). It proves the page and the warp's positions; how the real positron
// basemap looks is for Rob's browser.
// Run: node --import ./scripts/route-local.mjs scripts/browser-sheet.mjs [chrome path]
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import geojsonvt from "geojson-vt";
import vtpbf from "vt-pbf";
import * as R from "../js/reference.js";
import { presentationCrs, projectorFor } from "../js/presentation.js";
import { encodeRun, slimRun } from "../js/share.js";
import { offline } from "../test/epsg-offline.mjs";
import { auditSheet, auditReport, auditPack, auditOutputs } from "../js/gridaudit.js";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const ROOT = new URL("..", import.meta.url).pathname;
const OUT = "/tmp/tobler-sheet"; mkdirSync(OUT, { recursive: true });
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const grids = json("catalogue/grids.json");
const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
const epsg = offline();
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);

// A run at Culham, in British National Grid by EPSG:7710 (OSTN15).
const sq = (w, s, e, n, props = {}) => ({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } });
const site = sq(-1.235, 51.652, -1.229, 51.655, { role: "site" });
const pc = await presentationCrs({ feature: site, ref, grids, epsg });
const P = await projectorFor(pc, { grids, epsg });
const OSM = (k) => `OpenStreetMap: ${k} (completeness varies; Tobler's copy, data as of 2026-11-24)`;
const FLOOD = "Flood Map for Planning: Flood Zones 2 and 3, rivers and sea, England (Environment Agency)";
const evid = (geometry, p) => ({ type: "Feature", properties: { role: "evidence", ...p }, geometry });
const record = { type: "FeatureCollection", features: [site,
  evid({ type: "Point", coordinates: [-1.2, 51.66] }, { fid: "a", name: "Listed barn", theme: "heritage", dataset: "Listed buildings", publisher: "Historic England", licence: "OGL v3.0", checked_at: "2026-11-28T11:00:00Z", distance_km: 2.3 }),
  evid(sq(-1.26, 51.645, -1.25, 51.65).geometry, { fid: "b", name: "Ancient wood", theme: "biodiversity", dataset: "Ancient woodland", publisher: "Natural England", distance_km: 1.2 }),
  // A fuller run, as a real one reads (Rob's Wirral run, 28 Nov): several features per source, long service titles.
  evid(sq(-1.243, 51.656, -1.240, 51.658).geometry, { fid: "c", name: "A school", theme: "community-health", dataset: OSM("schools"), publisher: "OpenStreetMap contributors", licence: "ODbL 1.0", distance_km: 0.4 }),
  evid(sq(-1.222, 51.649, -1.220, 51.650).geometry, { fid: "d", name: "Another school", theme: "community-health", dataset: OSM("schools"), publisher: "OpenStreetMap contributors", licence: "ODbL 1.0", distance_km: 0.6 }),
  evid(sq(-1.250, 51.660, -1.228, 51.662).geometry, { fid: "e", name: FLOOD, theme: "water", dataset: FLOOD, publisher: "Environment Agency", licence: "Open Government Licence v3.0", checked_at: "2026-11-28T11:00:00Z", distance_km: 0.5 }),
  evid(sq(-1.246, 51.6605, -1.232, 51.6615).geometry, { fid: "f", name: FLOOD, theme: "water", dataset: FLOOD, publisher: "Environment Agency", licence: "Open Government Licence v3.0", checked_at: "2026-11-28T11:00:00Z", distance_km: 0.55 }),
  evid({ type: "LineString", coordinates: [[-1.27, 51.640], [-1.23, 51.648], [-1.19, 51.650]] }, { fid: "g", name: "A415", theme: "material-assets", dataset: OSM("main roads"), publisher: "OpenStreetMap contributors", licence: "ODbL 1.0", distance_km: 0.5 }),
  evid({ type: "LineString", coordinates: [[-1.24, 51.67], [-1.22, 51.64]] }, { fid: "h", name: "Power line (132 kV)", theme: "material-assets", dataset: OSM("power lines"), publisher: "OpenStreetMap contributors", licence: "ODbL 1.0", distance_km: 0.3 }),
  evid({ type: "Point", coordinates: [-1.221, 51.659] }, { fid: "i", name: "Substation", theme: "material-assets", dataset: OSM("substations"), publisher: "OpenStreetMap contributors", licence: "ODbL 1.0", distance_km: 0.7 })],
  tobler_run: { id: "run-browser", skill: { name: "ntr-screening", version: "0.9" }, finished_at: "2026-11-28T12:00:00Z", release: "preview 2026-12-14 a1b2c3d",
    // Shaped like a real record (golden/screen.json), so the report prints what it prints for one (15 Dec, Tidy: the
    // fixture had no stage, scale, method, relevance or check answers, and the report printed "undefined").
    site: { name: "Culham", asset_label: "battery storage", area_km2: 0.2, stage: "greenfield (assumed)", footprint: "measured from the site's edge",
      summary: "0.2 km², in United Kingdom, 80 km from the coast, nearest town Abingdon, 3 km" }, presentation_crs: pc,
    reach: { scale: "local", scale_why: "battery storage: noise, fire and access close by", furthest_km: 5, ladder: [0.1, 0.25, 0.5, 1, 2, 5],
      range: "500 m to 5 km, by check", changes: [], set_by: "default" }, checks_scale: "local", checked: [],
    method: "Distances along geodesics on the WGS 84 ellipsoid from WGS84 coordinates, measured from the footprint edge (0 = on site).",
    flags: [{ id: "F-01", risk: "Flood zones 2 and 3 about 500 m north of the site", fids: ["e", "f"], evidence: [],
        relevance: { check: "flood-zones", label: "Flood zones (rivers and sea)", distance_km: 0.5, relation: "outside", reach_km: 1, must: true, nearest_name: FLOOD, class: "nearby" } },
      { id: "F-02", risk: "Two schools within 600 m", fids: ["c", "d"], evidence: [],
        relevance: { check: "community.schools", label: "Schools and nurseries", distance_km: 0.4, relation: "outside", reach_km: 1, must: false, nearest_name: "A school", class: "nearby" } },
      { id: "F-03", risk: "A415 and a 132 kV line beside the site", fids: ["g", "h"], evidence: [],
        relevance: { check: "material.power-lines", label: "Overhead power lines", distance_km: 0, relation: "crosses", reach_km: 0.5, must: false, nearest_name: "Power line (132 kV)", class: "on_site" } }],
    checks: [{ id: "flood-zones", topic: "water", label: "Flood zones (rivers and sea)", state: "found", answer: "count_by_band", count: 2, reach_km: 1,
      bands: [{ from_km: 0, to_km: 0.1, label: "0–100 m", count: 0 }, { from_km: 0.1, to_km: 0.25, label: "100–250 m", count: 0 }, { from_km: 0.25, to_km: 0.5, label: "250–500 m", count: 0 }, { from_km: 0.5, to_km: 1, label: "500 m–1 km", count: 2 }],
      nearest: { name: FLOOD, distance_km: 0.5, relation: "outside" }, source: { atlas_id: "flood1", dataset: FLOOD, publisher: "Environment Agency" } }] } };
const code = await encodeRun(record);
// The same run as the app keeps it: 40 more listed buildings no finding cites, and a finding that cites a check's
// result (surface water flooding), whose shapes no finding cites by id. Its link carries only the cited shapes.
const SW = "Surface water flooding, medium likelihood (made up)";
const ALC = "Farmland grade (made up)";
const fullRecord = { ...record, features: [...record.features,
  ...Array.from({ length: 40 }, (_, i) => evid({ type: "Point", coordinates: [-1.25 + (i % 8) * 0.005, 51.645 + Math.floor(i / 8) * 0.004] }, { fid: `lb${i}`, name: `Listed building ${i}`, theme: "heritage", dataset: "Listed buildings", publisher: "Historic England", licence: "OGL v3.0", distance_km: 0.5 + i * 0.01 })),
  evid(sq(-1.234, 51.6525, -1.232, 51.6535).geometry, { fid: "sw1", name: "Surface water flooding", theme: "water", dataset: SW, publisher: "A publisher", distance_km: 0 }),
  evid(sq(-1.228, 51.656, -1.226, 51.657).geometry, { fid: "sw2", name: "Surface water flooding", theme: "water", dataset: SW, publisher: "A publisher", distance_km: 0.1 }),
  // The land itself (9 Dec 20:13): a farmland grade covering the site, no land-use flag; its theme still gets a map.
  evid(sq(-1.245, 51.648, -1.225, 51.660).geometry, { fid: "alc", name: ALC, theme: "land-use", dataset: ALC, publisher: "Natural England", licence: "Open Government Licence v3.0", distance_km: 0, relation: "covers", class: "Grade 3" })],
  tobler_run: { ...record.tobler_run, started_at: "2026-11-28T11:59:00Z", data_gaps: [], assessments: [],
    flags: [...record.tobler_run.flags.map((f, i) => ({ ...f, theme: ["water", "community-health", "material-assets"][i] })), { id: "F-04", risk: "Surface water flooding on the site", theme: "water", fids: [],
      relevance: { check: "surface-water", label: "Surface water flooding", distance_km: 0, relation: "within", reach_km: 0.25, must: true, nearest_name: "Surface water flooding", class: "on_site" }, evidence: [{ ref: "surface-water", check: "surface-water", traced: true }] }],
    checks: [...record.tobler_run.checks, { id: "surface-water", topic: "water", label: "Surface water flooding", state: "found", answer: "count_by_band", count: 2, reach_km: 0.25,
      bands: [{ label: "on site", count: 1 }, { from_km: 0, to_km: 0.1, label: "0–100 m", count: 1 }, { from_km: 0.1, to_km: 0.25, label: "100–250 m", count: 0 }],
      nearest: { name: "Surface water flooding", distance_km: 0, relation: "within" }, source: { dataset: SW, publisher: "A publisher" } },
      // For the report's page 1 (step 2d): a count by band, one on the site, a class check, one not checked, one with none.
      { id: "community.schools", topic: "community-health", label: "Schools and nurseries", state: "found", answer: "count_by_band", count: 2, reach_km: 1,
        bands: [{ from_km: 0, to_km: 0.1, label: "0–100 m", count: 0 }, { from_km: 0.1, to_km: 0.25, label: "100–250 m", count: 0 }, { from_km: 0.25, to_km: 0.5, label: "250–500 m", count: 1 }, { from_km: 0.5, to_km: 1, label: "500 m–1 km", count: 1 }],
        nearest: { name: "A school", distance_km: 0.4, relation: "outside" } },
      { id: "material.power-lines", topic: "material-assets", label: "Overhead power lines", state: "found", answer: "count_by_band", count: 1, reach_km: 0.5,
        bands: [{ label: "on site", count: 1 }, { from_km: 0, to_km: 0.1, label: "0–100 m", count: 0 }], nearest: { name: "Power line (132 kV)", distance_km: 0, relation: "crosses" } },
      { id: "land.farmland-grade", topic: "land-use", label: "Farmland grade", state: "found", answer: "classes", count: 1, reach_km: 0, map: "site", source: { dataset: ALC, publisher: "Natural England" }, classes: [{ label: "Grade 3", on_site: true, coverage: 1 }] },
      { id: "ground.peat", topic: "ground-soil", label: "Peat and carbon-rich soils", state: "not_checked", answer: "classes", reach_km: 0, why: "not in Tobler's data yet" },
      { id: "heritage.battlefields", topic: "heritage", label: "Battlefields", state: "none", answer: "count_by_band", count: 0, reach_km: 0.5, bands: [] }] } };
const slimCode = await encodeRun(slimRun(fullRecord));
// The same, with a farmland grade that runs far past the site: its link cuts it 1 km out, and the cut isn't a boundary (V3).
const wideRecord = { ...fullRecord, features: fullRecord.features.map((f) => (f.properties.fid === "alc" ? { ...f, geometry: { type: "Polygon", coordinates: [[[-1.233, 51.60], [-1.0, 51.60], [-1.0, 51.70], [-1.231, 51.70], [-1.233, 51.60]]] } }
  : f.properties.fid === "sw1" ? { ...f, geometry: { type: "Polygon", coordinates: [[[-1.234, 51.6525], [-1.0, 51.6525], [-1.0, 51.6535], [-1.234, 51.6535], [-1.234, 51.6525]]] } } : f)) };
const wideCode = await encodeRun(slimRun(wideRecord));
// A share link from before a record had a stage, or a flag its relevance class (C28): nothing prints as "undefined".
const oldCode = await encodeRun(slimRun({ ...fullRecord, tobler_run: { ...fullRecord.tobler_run, site: { ...fullRecord.tobler_run.site, stage: undefined },
  flags: fullRecord.tobler_run.flags.map((f, i) => ({ ...f, relevance: undefined, relevance_badge: undefined, ...(i ? { severity: undefined, confidence: undefined } : { severity: "high", confidence: undefined }) })) } }));
// A busy run for page 1 (Rob, 29 Nov: page 1 must hold on one A4 page): R21's checks from a gate run, the made-up site.
const busyRun = json("test/fixtures/gate/wirral-R21.json").record.tobler_run;
const busyCode = await encodeRun(slimRun({ ...record, tobler_run: { ...record.tobler_run, checks: busyRun.checks, reach: busyRun.reach } }));

// Synthetic basemap: a dot every 0.02° round the site.
const dots = [];
for (let lon = -1.40; lon <= -1.06; lon += 0.02) for (let lat = 51.56; lat <= 51.75; lat += 0.02) dots.push([+lon.toFixed(4), +lat.toFixed(4)]);
const index = new geojsonvt({ type: "FeatureCollection", features: dots.map((c) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: c } })) }, { maxZoom: 18, indexMaxZoom: 6, buffer: 64 });
const STYLE = { version: 8, sources: { dots: { type: "vector", tiles: ["https://tiles.openfreemap.org/synthetic/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 18 } },
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#ffffff" } },
    { id: "dots", type: "circle", source: "dots", "source-layer": "dots", paint: { "circle-radius": 2.5, "circle-color": "#000000", "circle-blur": 0 } }] };

const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const [label, viewport, touch] of [["desktop", { width: 1400, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 3 : 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let tiles = 0;
  const atlasAsked = [];
  await page.route(/^https:\/\//, async (route) => {
    const u = new URL(route.request().url());
    if (u.href === "https://tiles.openfreemap.org/styles/positron") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(STYLE) });
    let m;
    if ((m = u.pathname.match(/^\/synthetic\/(\d+)\/(\d+)\/(\d+)\.pbf$/))) {
      tiles++;
      const t = index.getTile(+m[1], +m[2], +m[3]);
      return route.fulfill({ status: 200, contentType: "application/x-protobuf", body: Buffer.from(vtpbf.fromGeojsonVt({ dots: t || { features: [] } }, { version: 2 })) });
    }
    // The atlas, for the data pack's service addresses (get_dataset): one layer with a service, the rest unknown.
    if (u.href.endsWith("/atlas")) {
      const { params } = JSON.parse(route.request().postData());
      atlasAsked.push(params.name);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { id: params.arguments.id, title: "Flood zones", endpoints: [{ protocol: "arcgis-featureserver", url: "https://environment.data.gov.uk/arcgis/rest/services/Flood/FeatureServer/0", layer: "0", details: { native_crs: "27700" } }] } } }) });
    }
    if (u.href.endsWith("/epsg")) {
      try { return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(await epsg(JSON.parse(route.request().postData()))) }); }
      catch (e) { return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ message: e.message }) }); }
    }
    return route.abort();
  });
  // A link cut short (as pasted at about 4,096 characters) says so plainly.
  await page.goto(`http://localhost:8000/sheet.html?kind=around#${code.slice(0, Math.floor(code.length * 0.6))}`);
  await page.waitForFunction(() => window.__sheet?.ready, null, { timeout: 30000 });
  const cut = await page.evaluate(() => document.getElementById("status").textContent);
  check(/looks cut short or changed/.test(cut), `${label}: a cut-short link says so ("${cut.slice(0, 70)}")`);
  await page.goto(`http://localhost:8000/report.html?u=metric#${oldCode}`);
  await page.waitForSelector("#series:not([hidden])", { timeout: 30000 });
  const old = await page.evaluate(() => ({ text: document.body.innerText, ratings: [...document.querySelectorAll("td.rating")].map((x) => x.innerText.trim()) }));
  check(!/undefined/.test(old.text) && old.ratings[0] === "Severity high" && old.ratings.slice(1).every((x) => /^(Severity n|N)ot rated$/.test(x)),
    `${label}: a link from before stages and relevance classes prints no "undefined" (${old.ratings.slice(0, 3).join(" | ")})`);
  // The report's toolbar (Rob, 29 Nov): Map series, Copy link, Download data, Save as PDF, with icons, on one row; the series opens
  // for the same run with ?p kept; the copied link leaves ?p off.
  await page.goto(`http://localhost:8000/report.html?u=metric&p=p-test#${code}`);
  await page.waitForSelector("#series:not([hidden])", { timeout: 30000 });
  const bar = await page.evaluate(async () => {
    // The briefing moved to the views (Map · Report · Briefing, 4 Dec), which share the row.
    const watch = false;
    const bs = ["series", "copy", "data", "print"].map((id) => document.getElementById(id)).concat([...document.querySelectorAll("#views .view")]);
    const icons = [...document.querySelectorAll(".bar-actions button:not([hidden]) .ic")];
    const loaded = await Promise.all(icons.map((i) => { const m = getComputedStyle(i).maskImage || getComputedStyle(i).webkitMaskImage; const url = (m.match(/url\("?([^")]+)"?\)/) || [])[1];
      return url ? fetch(url).then((r) => r.ok && r.headers.get("content-type")?.includes("svg")).catch(() => false) : false; }));
    const mids = bs.map((b) => { const r = b.getBoundingClientRect(); return r.top + r.height / 2; });
    const tops = { size: Math.max(...mids) - Math.min(...mids) < 8 ? 1 : 2 }; // centres: the views sit in their own frame
    return { watch, words: bs.filter((b) => b.tagName === "BUTTON").map((b) => b.innerText.trim()), icons: icons.length - (watch ? 1 : 0), loaded: loaded.every(Boolean), oneRow: tops.size === 1,
      inside: bs.every((b) => b.getBoundingClientRect().right <= innerWidth), named: document.getElementById("copy").querySelector(".label").textContent, copyWordsShown: document.getElementById("copy").querySelector(".label").getBoundingClientRect().width > 2 };
  });
  check(bar.icons === 4 && bar.loaded && bar.oneRow && bar.inside && bar.named === "Copy link" && (label === "phone" ? bar.words[0] === "Maps" && bar.words[2] === "Data" && bar.words[3] === "PDF" && !bar.copyWordsShown : bar.words.join("|") === "Map series|Copy link|Download data|Save as PDF" && bar.copyWordsShown),
    `${label}: the report's toolbar shows Map series, Copy link, Download data and Save as PDF with their icons on one row (${bar.words.join(" | ")}; ${bar.icons} icons, loaded ${bar.loaded})`);
  await page.locator(".bar").screenshot({ path: `/tmp/report-bar-${label}.png` });
  // Download data (step 2e): a panel with the licence tick box, then a zip holding a GeoPackage SQLite can read, the
  // CSVs, a QGIS project in the run's grid and a README. Opened from a link with no run stored here: partial, and it says so.
  await page.click("#data");
  await page.waitForSelector("#pack[open]", { timeout: 5000 });
  const packPanel = await page.evaluate(() => { const d = document.getElementById("pack").getBoundingClientRect(); return { inside: d.left >= 0 && d.right <= innerWidth && d.bottom <= innerHeight, partialShown: !document.getElementById("pack-partial").hidden }; });
  await page.locator("#pack").screenshot({ path: `${OUT}/pack-${label}.png` });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 240000 }), page.click("#pack-go")]);
  const { unzipSync, strFromU8 } = await import("fflate");
  const files = unzipSync(new Uint8Array(await (await import("node:fs/promises")).readFile(await dl.path())));
  const names = Object.keys(files).map((n) => n.split("/").pop()).sort();
  const SQLjs = await (await import("node:module")).createRequire(import.meta.url)("sql.js")();
  const gp = new SQLjs.Database(files[Object.keys(files).find((n) => n.endsWith(".gpkg"))]);
  const q = (x) => gp.exec(x)[0]?.values || [];
  const gpOk = q("PRAGMA application_id")[0][0] === 1196444487 && q("SELECT count(*) FROM site")[0][0] === 1 && q("SELECT srs_id FROM gpkg_geometry_columns WHERE table_name = 'site'")[0][0] === 4326
    && q("SELECT count(*) FROM gpkg_contents WHERE table_name LIKE 'found_%'")[0][0] > 0 && /from the site's edge|on site|crosses/.test(q("SELECT group_concat(description) FROM found_water_areas")[0]?.[0] || "");
  gp.close();
  const qgs = strFromU8(files[Object.keys(files).find((n) => n.endsWith(".qgs"))]);
  const ps = await page.evaluate(() => ({ pack: window.__report.pack, err: window.__report.packError || null, status: document.getElementById("pack-status").textContent }));
  check(packPanel.partialShown && /Partial: from a shared link\.$/.test(ps.status) && packPanel.inside && gpOk && names.filter((n) => !n.startsWith("qgis-connections-") && !n.endsWith(".pdf")).join(",") === "README.txt,checks.csv,culham.gpkg,culham.qgs,findings.csv,run.json,sources.csv"
    && /^<!DOCTYPE connections>\n<qgsARCGISFEATURESERVERConnections version="1\.0">/.test(strFromU8(files[Object.keys(files).find((n) => n.endsWith("qgis-connections-arcgis.xml"))] || new Uint8Array()))
    && /<authid>EPSG:27700<\/authid>/.test(qgs) && /arcgisfeatureserver/.test(qgs) && atlasAsked.includes("get_dataset") && /^Saved tobler-run-browser-culham-data\.zip/.test(ps.status) && /\.zip$/.test(dl.suggestedFilename()),
    `${label}: Download data gives the data pack (${dl.suggestedFilename()}: ${names.join(", ")}; GeoPackage read back ${gpOk}; QGIS project in EPSG:27700; "${ps.status.slice(0, 90)}"${ps.err ? `; error ${ps.err}` : ""})`);
  await page.keyboard.press("Escape");
  await page.click("#series");
  await page.waitForURL(/series\.html\?u=metric&p=p-test#v1\./, { timeout: 30000 });
  check(true, `${label}: the report's Map series button opens the series for the same run, with the project kept`);
  await page.goto(`http://localhost:8000/sheet.html?u=metric&kind=around#${code}`);
  await page.waitForFunction(() => window.__sheet?.ready, null, { timeout: 90000 });
  const st = await page.evaluate(() => ({ error: window.__sheet.error || null, warp: window.__sheet.warp, status: document.getElementById("status").textContent,
    ground: window.__sheet.plan?.ground, scale: window.__sheet.plan?.scale, svg: !!document.querySelector("#sheet svg image"),
    text: document.querySelector("#sheet svg")?.textContent || "" }));
  check(!st.error && !st.warp?.error && st.svg, `${label}: the sheet drew with a warped basemap (${st.error || st.warp?.error || st.status}); ${tiles} synthetic tiles`);
  check(/EPSG:27700/.test(st.text) && /1:\d[\d,]* at A3/.test(st.text) && /mE/.test(st.text), `${label}: the sheet names EPSG:27700, its scale and the tick units`);
  check(/Basemap © OpenFreeMap/.test(st.text) && /Sources and licences appendix/.test(st.text), `${label}: sources in short, with the basemap's attribution and a pointer to the report`);
  // Invariant 11: the drawn sheet's labels, read back from the page, against the run's CRS.
  const sheetFaults = auditSheet(await page.evaluate(() => document.querySelector("#sheet svg")?.outerHTML || ""), pc, "sheet");
  check(!sheetFaults.length, `${label}: every grid label on the drawn sheet is whole metres in EPSG:${pc.code}, on the interval and inside the frame (${sheetFaults.join("; ") || "no faults"})`);

  if (st.ground && st.warp?.widthPx) {
    // Where each dot should be in the warped picture, from the projector (node side).
    const m = (st.ground.e1 - st.ground.e0) / st.warp.widthPx;
    const want = dots.map((d) => { const [e, n] = P.forward(d); return [(e - st.ground.e0) / m, (st.ground.n1 - n) / m]; })
      .filter(([x, y]) => x > 20 && y > 20 && x < st.warp.widthPx - 20 && y < st.warp.heightPx - 20);
    const found = await page.evaluate(async (want) => {
      const img = document.querySelector("#sheet svg image");
      const im = new Image(); im.src = img.getAttribute("href"); await im.decode();
      const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
      const x2 = c.getContext("2d"); x2.drawImage(im, 0, 0);
      const d = x2.getImageData(0, 0, c.width, c.height).data;
      return want.map(([ex, ey]) => {
        let sx = 0, sy = 0, w = 0;
        for (let y = Math.floor(ey - 9); y < ey + 9; y++) for (let x = Math.floor(ex - 9); x < ex + 9; x++) {
          const v = 255 - d[(y * c.width + x) * 4]; if (v > 20) { sx += (x + 0.5) * v; sy += (y + 0.5) * v; w += v; }
        }
        return w ? Math.hypot(sx / w - ex, sy / w - ey) : null;
      });
    }, want);
    const ok = found.filter((v) => v != null), worst = Math.max(...ok), mean = ok.reduce((a, b) => a + b, 0) / ok.length;
    check(ok.length === want.length && worst < 1, `${label}: ${ok.length} of ${want.length} synthetic dots found, each within a pixel of the projector's place (worst ${worst.toFixed(2)} px, mean ${mean.toFixed(2)} px at 200 dpi, ${(worst * 25.4 / 200).toFixed(2)} mm)`);
  }
  check(errors.length === 0, `${label}: no page errors${errors.length ? ` (${errors.join("; ")})` : ""}`);
  await page.screenshot({ path: `${OUT}/sheet-${label}.png`, fullPage: false });
  // The legend: one patch per thing, in plain words; the panel's last line sits on the bottom edge.
  const panel = await page.evaluate(() => {
    const svg = document.querySelector("#sheet svg"), texts = [...svg.querySelectorAll("text")];
    const at = (re) => texts.find((t) => re.test(t.textContent));
    const leg = +at(/^LEGEND$/).getAttribute("y"), loc = +at(/^LOCATION$/).getAttribute("y");
    const fnd = at(/^FINDINGS$/) ? +at(/^FINDINGS$/).getAttribute("y") : loc;
    return { legend: texts.filter((t) => +t.getAttribute("y") > leg && +t.getAttribute("y") < Math.min(loc, fnd) && +t.getAttribute("x") > 330).map((t) => t.textContent),
      labels: texts.filter((t) => t.getAttribute("paint-order") === "stroke" && t.getAttribute("font-weight") === "700").map((t) => t.textContent),
      all: texts.map((t) => t.textContent).join(" "),
      lastY: Math.max(...texts.filter((t) => +t.getAttribute("x") >= 322).map((t) => +t.getAttribute("y"))), bottom: 297 - 12 };
  });
  const joined = panel.legend.join(" ");
  const topics = panel.legend.filter((t) => /^[A-Z][\w ,&-]+:/.test(t)).map((t) => t.split(":")[0]);
  check(new Set(topics).size === topics.length && /Flood zones \(rivers and sea\)/.test(joined) && !/completeness|Tobler's copy|Flood Map for Planning/.test(joined),
    `${label}: the legend has one entry per topic, in plain words (${panel.legend.join(" | ")})`);
  check(panel.labels.length >= 3 && panel.labels.every((t) => /^F-0[123]$/.test(t)) && ["F-01", "F-02", "F-03"].every((f) => panel.labels.includes(f)), `${label}: the map carries finding numbers only (${panel.labels.join(", ")})`);
  check(/FINDINGS/.test(panel.all) && /Two schools within 600 m/.test(panel.all), `${label}: the panel's findings key says what each number is`);
  check(panel.bottom - panel.lastY > 3 && panel.bottom - panel.lastY < 5, `${label}: the panel's small print sits on the bottom edge (${(panel.bottom - panel.lastY).toFixed(1)} mm above the border)`);
  // A cut area (V3, 22 Dec): its one real side is outlined, the three the link cut aren't, and the sheet and report say so.
  for (const [kind, inFrame, points] of [["topic&topic=land-use", false, 2], ["around", true, 4]]) {
    await page.goto(`http://localhost:8000/sheet.html?kind=${kind}&p=p-none#${wideCode}`);
    await page.reload(); await page.waitForFunction(() => window.__sheet?.ready, null, { timeout: 90000 });
    const o = await page.evaluate(() => { const svg = document.querySelector("#sheet svg"), ls = [...svg.querySelectorAll(".open-outline")].map((x) => x.getAttribute("d")); return { error: window.__sheet.error || null, n: ls.length, lines: (ls[0]?.match(/M/g) || []).length, points: (ls[0]?.match(/[ML]/g) || []).length, closed: ls.some((d) => /Z/.test(d)),
      fill: svg.querySelector(".open-outline")?.previousElementSibling?.getAttribute("stroke"), said: [...svg.querySelectorAll("text")].map((t) => t.textContent).join(" ").includes("An area with no outline along one side carries on past it") }; });
    await page.screenshot({ path: `${OUT}/sheet-cut-${inFrame ? "in" : "out"}-${label}.png` });
    check(!o.error && o.n === 1 && o.lines === 1 && o.points === points && !o.closed && o.fill === "none" && o.said === inFrame, `${label}: an area the link cut is outlined on its real sides only, and the sheet ${inFrame ? "says so where the cut is in view" : "says nothing where the cut is out of view"} (${JSON.stringify(o)})`);
  }
  // The whole run (Rob, 28 Nov): from a link alone the sheet draws the cited shapes and says so; opened from the run
  // in Tobler (?p=, the project this browser keeps) it draws everything found, and a check-cited finding gets its number.
  const look = () => page.evaluate(() => { const svg = document.querySelector("#sheet svg"); return { full: window.__sheet.full, error: window.__sheet.error || null, context: svg?.querySelectorAll(".context").length || 0,
    labels: [...(svg?.querySelectorAll("text") || [])].filter((t) => t.getAttribute("paint-order") === "stroke").map((t) => t.textContent), text: (svg?.textContent || "").replace(/\s+/g, " ") }; });
  await page.goto(`http://localhost:8000/sheet.html?kind=around&p=p-none#${slimCode}`);
  await page.reload(); await page.waitForFunction(() => window.__sheet?.ready, null, { timeout: 90000 });
  const fromLink = await look();
  check(!fromLink.error && fromLink.full === false && fromLink.context === 0 && /Drawn from a shared link: 8 of the 52 features found/.test(fromLink.text) && fromLink.labels.includes("F-04"),
    `${label}: from a link alone, the sheet says it draws 8 of 52 features, F-04's flooding on the site among them though the flag cites its check, not its shape (V3, 22 Dec; 6 before) (${fromLink.error || `full ${fromLink.full}, context ${fromLink.context}, ${fromLink.text.match(/Drawn from[^.]*\./)?.[0]}, labels ${fromLink.labels.join(",")}`})`);
  await page.evaluate((project) => new Promise((res, rej) => { const rq = indexedDB.open("tobler", 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore("projects", { keyPath: "id" });
    rq.onsuccess = () => { const t = rq.result.transaction("projects", "readwrite"); t.objectStore("projects").put(project); t.oncomplete = () => { rq.result.close(); res(); }; t.onerror = () => rej(t.error); };
    rq.onerror = () => rej(rq.error); }), { id: "p-test", name: "Culham", places: [], runs: [fullRecord] });
  await page.goto(`http://localhost:8000/sheet.html?kind=around&p=p-test#${slimCode}`);
  await page.reload(); await page.waitForFunction(() => window.__sheet?.ready, null, { timeout: 90000 });
  const whole = await look();
  check(!whole.error && whole.full === true && whole.context >= 40 && !/Drawn from a shared link/.test(whole.text) && whole.labels.includes("F-04") && !/not drawn on this map/.test(whole.text) && /Surface water flooding/.test(whole.text),
    `${label}: opened from the run, the whole run draws (${whole.context} unlabelled context shapes) and F-04 has its number on the map (${whole.error || whole.labels.join(", ")})`);
  await page.screenshot({ path: `${OUT}/sheet-whole-${label}.png`, fullPage: false });
  if (label === "desktop") {
    // Printed three ways: as Chrome does it (paper from @page), forced A3, and on A4 portrait with margins, as a
    // browser that ignores @page size would (Safari before 18.2). Each must be one page with the sheet on it.
    await page.pdf({ path: `${OUT}/sheet-css.pdf`, preferCSSPageSize: true, printBackground: true });
    await page.pdf({ path: `${OUT}/sheet.pdf`, format: "A3", landscape: true, printBackground: true });
    await page.pdf({ path: `${OUT}/sheet-a4-portrait.pdf`, format: "A4", margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" } });
    for (const f of ["sheet-css.pdf", "sheet.pdf", "sheet-a4-portrait.pdf"]) {
      const pdf = readFileSync(`${OUT}/${f}`), pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
      check(pages === 1 && pdf.length > 50000, `${label}: ${f} is one page with the sheet on it (${pages} page(s), ${Math.round(pdf.length / 1024)} KB)`);
    }
  }
  // The map series (step 2c): every sheet of the run on one page, each with its basemap, one PDF page each.
  await page.goto(`http://localhost:8000/series.html?u=metric&p=p-test#${slimCode}`);
  await page.waitForFunction(() => window.__series?.ready, null, { timeout: 240000 });
  const ser = await page.evaluate(() => ({ error: window.__series.error || null, full: window.__series.full, sheets: window.__series.sheets, status: document.getElementById("status").textContent,
    svgs: document.querySelectorAll("#sheets .page svg").length, images: document.querySelectorAll("#sheets .page svg image").length, maps: document.querySelectorAll(".maplibregl-map").length,
    contents: [...document.querySelectorAll("#contents a")].map((a) => a.textContent), wide: document.documentElement.scrollWidth > window.innerWidth + 1 }));
  check(!ser.error && ser.full === true && ser.svgs === 6 && ser.images === 6 && ser.sheets.every((x) => x.basemap === "drawn") && ser.maps === 0,
    `${label}: the series draws six sheets (land use for the farmland grade on the site, with no flag), each with its warped basemap, and leaves no MapLibre behind (${ser.error || ser.sheets.map((x) => `${x.kind}${x.topic ? `:${x.topic}` : ""} 1:${x.scale}`).join(", ")})`);
  // One map engine draws every sheet, moved and resized between them (9 Dec): each sheet's dots must still land within a
  // pixel of where the projector puts them, at its own scale.
  const perSheet = [];
  for (const [i, sh] of ser.sheets.entries()) {
    const size = await page.evaluate((i) => { const im = document.querySelectorAll("#sheets .page svg image")[i]; const p = new Image(); p.src = im.getAttribute("href"); return p.decode().then(() => [p.width, p.height]); }, i);
    const m = (sh.ground.e1 - sh.ground.e0) / size[0];
    const want = dots.map((d) => { const [e, n] = P.forward(d); return [(e - sh.ground.e0) / m, (sh.ground.n1 - n) / m]; })
      .filter(([x, y]) => x > 20 && y > 20 && x < size[0] - 20 && y < size[1] - 20);
    const found = await page.evaluate(async ({ i, want }) => {
      const im = new Image(); im.src = document.querySelectorAll("#sheets .page svg image")[i].getAttribute("href"); await im.decode();
      const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
      const x2 = c.getContext("2d"); x2.drawImage(im, 0, 0);
      const d = x2.getImageData(0, 0, c.width, c.height).data;
      return want.map(([ex, ey]) => {
        let sx = 0, sy = 0, w = 0;
        for (let y = Math.floor(ey - 9); y < ey + 9; y++) for (let x = Math.floor(ex - 9); x < ex + 9; x++) {
          const v = 255 - d[(y * c.width + x) * 4]; if (v > 20) { sx += (x + 0.5) * v; sy += (y + 0.5) * v; w += v; }
        }
        return w ? Math.hypot(sx / w - ex, sy / w - ey) : null;
      });
    }, { i, want });
    const ok = found.filter((v) => v != null);
    perSheet.push({ n: want.length, ok: ok.length, worst: ok.length ? Math.max(...ok) : Infinity });
  }
  // A sheet at 1:2500 or 1:5000 can hold none of the dots (2 km apart); three sheets after the first must hold some.
  check(perSheet.every((x) => x.n === 0 || (x.ok === x.n && x.worst < 1)) && perSheet.slice(1).filter((x) => x.n > 0).length >= 3, `${label}: every series sheet's basemap dots land within a pixel of the projector's place, sheet after sheet from one engine (${perSheet.map((x) => `${x.ok}/${x.n}, worst ${x.worst.toFixed(2)} px`).join("; ")})`);
  if (label === "desktop") {
    // The picture is set in the page's own face: the same words drawn with and without the fonts inside differ.
    const face = await page.evaluate(async () => {
      const P = await import("./js/sheetpdf.js");
      const css = await P.fontCssFromPage(document, (u) => fetch(u).then((r) => r.arrayBuffer()));
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="420mm" height="297mm" font-family="'Public Sans', monospace"><rect width="420" height="297" fill="#fff"/><text x="10" y="60" font-size="40">Tobler sheet 0123</text></svg>`;
      const sum = async (fontCss) => { const { jpeg } = await P.rasterise(svg, { dpi: 40, fontCss }); let h = 0; for (const v of jpeg) h = (h * 31 + v) >>> 0; return `${jpeg.length}:${h}`; };
      return { rules: (css.match(/@font-face/g) || []).length, ranged: /unicode-range/.test(css), withFont: await sum(css), without: await sum("") };
    });
    check(face.rules >= 2 && face.ranged && face.withFont !== face.without, `${label}: the sheets' pictures are set in the page's own face: its ${face.rules} font rules go inside the picture, and the words draw differently without them`);
  }
  check(ser.contents.join("|") === "On the site|Around the site|Water|Community and health|Material assets|Land use" && /6 sheets, ready/.test(ser.status) && !ser.wide,
    `${label}: its contents line names the sheets in the card's order, and the page isn't wider than the screen (${ser.contents.join(" | ")})`);
  const seriesFaults = auditOutputs({ record, sheets: await page.evaluate(() => [...document.querySelectorAll("#sheets .page svg")].map((svg, i) => ({ name: `series sheet ${i + 1}`, svg: svg.outerHTML }))) });
  check(!seriesFaults.length, `${label}: every sheet in the series labels its grid in the run's CRS and units (${seriesFaults.join("; ") || "no faults"})`);
  await page.click("#contents a:nth-child(3)");
  check(await page.evaluate(() => location.hash.startsWith("#v1.")), `${label}: jumping to a sheet keeps the run in the address`);
  await page.screenshot({ path: `${OUT}/series-${label}.png`, fullPage: false });
  if (label === "desktop") {
    await page.pdf({ path: `${OUT}/series.pdf`, preferCSSPageSize: true, printBackground: true });
    const pdf = readFileSync(`${OUT}/series.pdf`), pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
    check(pages === 6, `${label}: the series prints as six pages, a sheet on each (${pages} page(s), ${Math.round(pdf.length / 1024)} KB)`);
  }
  // The report (step 2d), opened from the run: page 1 from the checks, a page per theme with findings, each with an
  // engine map in the run's grid and its warped basemap; the download is the whole run.
  await page.goto(`http://localhost:8000/report.html?u=metric&p=p-test#${slimCode}`);
  await page.waitForFunction(() => window.__report?.ready, null, { timeout: 240000 });
  const rep = await page.evaluate(() => ({ engine: window.__report.engine, basemaps: window.__report.basemaps, full: window.__report.full, plans: window.__report.plans,
    svgs: document.querySelectorAll(".rmap svg").length, images: document.querySelectorAll(".rmap svg image").length, live: document.querySelectorAll(".maplibregl-map").length,
    h2: [...document.querySelectorAll("main h2")].map((h) => h.textContent.trim()), on: document.querySelector(".on-site")?.textContent || "", around: document.querySelector(".around")?.textContent || "",
    nc: document.querySelector(".not-checked")?.textContent || "", keys: [...document.querySelectorAll(".report-map .key")].map((k) => k.textContent), wide: document.documentElement.scrollWidth > window.innerWidth + 1,
    error: document.querySelector("main .error")?.textContent || null }));
  check(!rep.error && rep.engine === "engine" && rep.full === true && rep.svgs === 5 && rep.images === 5 && rep.basemaps === "drawn" && rep.live === 0,
    `${label}: the report draws page 1's map and one per topic (land use too, for the farmland grade) with the map engine, each with its basemap, no live maps left (${rep.error || rep.engine}; ${rep.svgs} maps; ${JSON.stringify(rep.plans)})`);
  // The lists after the summary under their own heading (Rob, 4 Dec: "Findings and distances").
  rep.h2 = rep.h2.filter((h) => h !== "Summary");
  check(rep.h2.slice(0, 3).join("|") === "Findings and distances|On the site|Around the site" && /^Not checked: 1 of \d+ checks$/.test(rep.h2[3]) && rep.h2.includes("Water") && rep.h2.includes("Community and health") && rep.h2.includes("Material assets") && rep.h2.includes("Land use") && rep.h2.indexOf("Land use") < rep.h2.indexOf("Other themes checked") && rep.h2.includes("Maps by theme") && rep.h2.indexOf("Maps by theme") < rep.h2.indexOf("Water") && rep.h2.includes("Other themes checked") && rep.h2.includes("Appendix: sources and licences"),
    `${label}: page 1 (on the site, around, not checked), then topic pages, other topics and the sources appendix (${rep.h2.join(" | ")})`);
  check(/Overhead power lines: 1 on or crossing the site, among them Power line/.test(rep.on) && /Farmland grade: Grade 3 \(all of it\)/.test(rep.on) && /250–500 mSchools and nurseries: 1, nearest A school at 400 m/.test(rep.around) && /500 m–1 km(?:(?!Each check).)*Schools and nurseries: 1/.test(rep.around) && /500 m–1 kmFlood zones \(rivers and sea\): 2, nearest/.test(rep.around) && /Peat and carbon-rich soils: not in Tobler's data yet/.test(rep.nc),
    `${label}: page 1's lines come from the checks (${rep.on.slice(0, 80)} | ${rep.around.slice(0, 90)} | ${rep.nc.slice(0, 60)})`);
  // Page 1's key: topic headings with their finding numbers; the layers stay on the topic pages (Rob, 29 Nov).
  check(/Water: F-01/.test(rep.keys[0]) && !/Surface water flooding, Flood zones|Flood zones \(rivers and sea\), Surface/.test(rep.keys[0]) && /Water: .*Flood zones/.test(rep.keys.slice(1).join("|")),
    `${label}: page 1's key lists topics with their finding numbers; layer names are on the topic pages (${rep.keys[0].slice(0, 160)})`);
  check(/The site/.test(rep.keys[0]) && rep.keys.every((k) => k.length > 0) && !rep.wide, `${label}: each map has its key from what draws; the page isn't wider than the screen (${rep.keys[0].slice(0, 80)})`);
  // Nothing in the report reads "undefined" or "NaN" (15 Dec, Tidy: a fixture missing fields printed both).
  const holes = await page.evaluate(() => (document.body.innerText.match(/[^\n]{0,40}\b(undefined|NaN)\b[^\n]{0,20}/g) || []).slice(0, 4));
  check(!holes.length, `${label}: the report prints no "undefined" or "NaN" (${holes.join(" | ") || "none"})`);
  await page.screenshot({ path: `${OUT}/report-${label}.png`, fullPage: true });
  await page.click("#data"); await page.waitForSelector("#pack[open]", { timeout: 5000 });
  const partialShown2 = await page.evaluate(() => !document.getElementById("pack-partial").hidden);
  const [dl2] = await Promise.all([page.waitForEvent("download", { timeout: 240000 }), page.click("#pack-go")]);
  const z2 = (await import("fflate")).unzipSync(new Uint8Array(readFileSync(await dl2.path())));
  const gj2 = JSON.parse((await import("fflate")).strFromU8(z2[Object.keys(z2).find((n) => n.endsWith("run.json"))]));
  const pk2 = await page.evaluate(() => window.__report.pack);
  // The maps in the pack (22 Dec): on a desktop, each sheet of the series as a georeferenced PDF named by its map, and in
  // the QGIS project; on a phone none, and the README says why. Read back with GDAL where this machine has it.
  const mapNames = Object.keys(z2).filter((n) => /\/maps\//.test(n)).sort();
  const said2 = await page.evaluate(() => document.getElementById("pack-status").textContent);
  const readme2 = Buffer.from(z2[Object.keys(z2).find((n) => n.endsWith("README.txt"))]).toString("utf8");
  writeFileSync(`${OUT}/pack-whole-${label}.zip`, readFileSync(await dl2.path()));
  if (label === "phone") check(!mapNames.length && /There are no maps in this pack: they're made on a computer, not on a phone\./.test(readme2) && /No maps: they're made on a computer/.test(said2), `${label}: a pack made on a phone has no maps, and says so (${said2.slice(-70)})`);
  else {
    check(mapNames.length === 6 && ser.contents.every((c, i) => mapNames[i].split("/").pop().startsWith(`${i + 1}-${c.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-`)) && / 6 maps\.$/.test(said2) && !/without a basemap/.test(readme2),
      `${label}: the pack holds the six sheets as PDFs named by their maps, each with its basemap (${mapNames.map((n) => n.split("/").pop()).join(", ")}; "${said2.slice(-40)}")`);
    const worst = [];
    let gdal = true;
    for (const [i, n] of mapNames.entries()) {
      const at = `${OUT}/${n.split("/").pop()}`; writeFileSync(at, Buffer.from(z2[n]));
      const gd = spawnSync("gdalinfo", ["-json", at], { encoding: "utf8" });
      if (gd.error || gd.status !== 0) { gdal = false; break; }
      const j = JSON.parse(gd.stdout), G = ser.sheets[i].ground;
      const nums = (j.metadata?.[""]?.NEATLINE || "").match(/-?\d+\.?\d*/g)?.map(Number) || [];
      const xs = nums.filter((_, k) => k % 2 === 0), ys = nums.filter((_, k) => k % 2 === 1);
      worst.push(nums.length && /ID\["EPSG",27700\]\]\s*$/.test(j.coordinateSystem?.wkt || "") ? Math.max(Math.abs(Math.min(...xs) - G.e0), Math.abs(Math.max(...xs) - G.e1), Math.abs(Math.min(...ys) - G.n0), Math.abs(Math.max(...ys) - G.n1)) : Infinity);
    }
    if (!gdal) results.push(`NOT CHECKED ${label}: the pack's maps weren't read back with GDAL (none on this machine); scripts/geopdf-check.py does that`);
    else check(worst.length === 6 && worst.every((v) => v < 0.01), `${label}: GDAL reads each map in EPSG:27700 on its sheet's ground rectangle (worst ${Math.max(...worst).toFixed(4)} m)`);
  }
  const packText = Object.fromEntries(Object.entries(z2).filter(([n]) => /\.(qgs|txt|json)$/.test(n)).map(([n, b]) => [n, Buffer.from(b).toString("utf8")]));
  const packFaults = [...auditPack(packText, pc), ...auditReport(await page.evaluate(() => document.querySelector("main")?.outerHTML || ""), pc)];
  check(!packFaults.length, `${label}: the downloaded data pack's QGIS project and the report name the run's CRS and units (${packFaults.join("; ") || "no faults"})`);
  await page.keyboard.press("Escape");
  // Rob, 29 Nov: no browser header or footer in print (no page margin), Tobler's own footer on every page instead.
  const pf = await page.evaluate(() => ({ foot: document.querySelector(".print-foot")?.textContent || "", page: [...document.styleSheets].flatMap((ss) => { try { return [...ss.cssRules]; } catch { return []; } }).filter((r) => r.type === CSSRule.PAGE_RULE).map((r) => r.style.margin).join("|") }));
  check(/asktobler\.com/.test(pf.foot) && /^0(px)?$/.test(pf.page), `${label}: printed pages have no page margin (so no browser header or footer) and Tobler's own footer (${pf.page}; ${pf.foot.slice(0, 90)})`);
  // Which version made the run (H6, 14 Dec), at the far end of the share link: method line, footer, printed footer, pack.
  const rel = await page.evaluate(() => ({ method: document.querySelector("section.method p")?.textContent || "", made: document.querySelector("main footer .made")?.textContent || "" }));
  const packAbout = Object.values(packText).find((t) => /preview 2026-12-14 a1b2c3d/.test(t));
  check(/AI review by .* in Tobler preview 2026-12-14 a1b2c3d\./.test(rel.method) && /^Made with Tobler preview 2026-12-14 a1b2c3d \(asktobler\.com\)/.test(rel.made) && /^Tobler preview 2026-12-14 a1b2c3d ·/.test(pf.foot) && gj2.tobler_run?.release === "preview 2026-12-14 a1b2c3d",
    `${label}: the run's release is in the method line, the footer, the printed footer and the data pack (${rel.method.slice(0, 70)}… | ${rel.made.slice(0, 60)} | ${pf.foot.slice(0, 50)} | pack ${gj2.tobler_run?.release}${packAbout ? ", in its text files too" : ""})`);
  // The made-up surface water layer and ancient woodland state no licence: their three features go as links only, their
  // properties kept.
  check(!partialShown2 && !gj2.partial && gj2.features.length === fullRecord.features.length && pk2?.partial === false && pk2.notCopied === 3 && gj2.features.filter((f) => !f.geometry).length === 3,
    `${label}: opened from the run, the data pack holds the whole run (${gj2.features.length} features in run.json; ${pk2?.copied} copied, ${pk2?.notCopied} links only; ${dl2.suggestedFilename()})`);
  // Page 1 laid out as the mock-up (masthead, headline, map, two columns) and, printed, inside one A4 page (267 mm of
  // text height at 14 + 16 mm margins), also for a busy run.
  const fits = async () => {
    await page.emulateMedia({ media: "print" });
    await page.setViewportSize({ width: Math.round(182 / 25.4 * 96), height: 1100 });
    // Page 1 since 4 Dec (Rob): masthead, headline, map, then the summary; the lists follow in two columns. The
    // masthead to the map must fit one page; the summary may run over (reported, accepted).
    const h = await page.evaluate(() => { const e = document.querySelector(".page-one"), top = e.getBoundingClientRect().top, mm = (y) => (y - top) / 96 * 25.4; const cols = document.querySelector(".p1-lists .cols");
      return { mm: mm(e.querySelector("figure").getBoundingClientRect().bottom), all: mm(e.getBoundingClientRect().bottom), cols: cols ? Number(getComputedStyle(cols).columnCount) : 0, logo: !!e.querySelector(".rh .logo"),
        summaryOnP1: !!e.querySelector(".summary"), aiNoteLast: e.querySelector(".summary")?.lastElementChild?.classList.contains("ai-note") ?? null }; });
    await page.emulateMedia({ media: null }); await page.setViewportSize(viewport);
    return h;
  };
  if (label === "desktop") {
    const p1 = await fits();
    // The QR code to asktobler.com in the printed masthead, 12 mm square; not on screen.
    await page.emulateMedia({ media: "print" });
    const qr = await page.evaluate(() => { const q = document.querySelector(".page-one .qr"); const r = q.getBoundingClientRect(); return { mm: r.width / 96 * 25.4, loaded: q.complete && q.naturalWidth > 0 }; });
    await page.emulateMedia({ media: null });
    const qrScreen = await page.evaluate(() => getComputedStyle(document.querySelector(".page-one .qr")).display);
    check(qr.loaded && Math.abs(qr.mm - 12) < 0.5 && qrScreen === "none", `${label}: a 12 mm QR code to asktobler.com in the printed masthead, hidden on screen (${qr.mm.toFixed(1)} mm, ${qrScreen} on screen)`);
    check(p1.cols === 2 && p1.logo && p1.mm <= 267 && (!p1.summaryOnP1 || p1.aiNoteLast), `${label}: page 1 printed is the masthead, headline and map (${p1.mm.toFixed(0)} mm of 267), then the summary with its AI note at the foot (${p1.all.toFixed(0)} mm with it), then the lists in two columns (${JSON.stringify(p1)})`);
    await page.goto(`http://localhost:8000/report.html?u=metric#${busyCode}`);
    await page.waitForFunction(() => window.__report?.ready, null, { timeout: 240000 });
    const busy = await fits();
    const lines = await page.evaluate(() => document.querySelectorAll(".p1-lists ul.tight li").length);
    check(busy.mm <= 267, `${label}: a busy run's page 1 (R21's checks, ${lines} lines after it) still fits its masthead, headline and map on one A4 page (${busy.mm.toFixed(0)} mm of 267; ${busy.all.toFixed(0)} mm with the summary)`);
    const busyHoles = await page.evaluate(() => (document.body.innerText.match(/[^\n]{0,40}\b(undefined|NaN)\b[^\n]{0,20}/g) || []).slice(0, 4));
    check(!busyHoles.length, `${label}: the busy run's report prints no "undefined" or "NaN" (${busyHoles.join(" | ") || "none"})`);
    await page.pdf({ path: `${OUT}/report-busy.pdf`, preferCSSPageSize: true, printBackground: true });
    await page.goto(`http://localhost:8000/report.html?u=metric&p=p-test#${slimCode}`);
    await page.waitForFunction(() => window.__report?.ready, null, { timeout: 240000 });
    await page.pdf({ path: `${OUT}/report.pdf`, preferCSSPageSize: true, printBackground: true });
    const pdf = readFileSync(`${OUT}/report.pdf`), pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
    check(pages >= 5 && pages <= 9, `${label}: the report prints to ${pages} A4 pages (page 1, topic pages, back pages)`);
  }
  await ctx.close();
}
await browser.close();
console.log(results.join("\n"));
console.log(`Screenshots in ${OUT}`);
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
