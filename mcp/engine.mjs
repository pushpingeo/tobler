// The MCP engine (B6, 5 Dec 2026): Tobler's own tools, run in Node for an MCP host (Claude Desktop, Copilot). It runs in
// the container behind tobler-mcp, and in tests. Nothing here is new method: the place tools are the page's
// (js/placetools.js) and the screen is the page's sealed run (js/core.js, js/ntrrun.js), as the replay gate runs it.
//
// Each call is stateless. The Worker keeps a key's desk (its places and found candidates) and passes it in with every
// call; the engine builds the tools afresh around it, runs one tool, and hands the desk back with the result. So the
// container keeps nothing between calls, and any instance can answer any call.
//
// What the host's model reads follows the page's rules for Tobler's own analyst (invariant 3): names, sizes, distances
// and at most a centre, never coordinate lists. The one exception, as on the page, is a person's own file or typed
// coordinates, passed through as given.
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import * as R from "../js/reference.js";
import { loadCore, createCore } from "../js/core.js";
import { createPlaceTools } from "../js/placetools.js";
import { shareCode, decodeRun } from "../js/share.js";
import { buildBriefing, briefingLines, canBrief, skillVersion } from "../js/briefing.js";
import { checkBriefing } from "../js/briefingcheck.js";
import { forHost, KEPT_DAYS, archivedWords, archivedNamed } from "./replies.mjs";
import { parseSkill } from "../js/converse.js";
import { readFiles, resolveLayer, fileSummary } from "../js/fileimport.js";
import { createEpsgTools } from "../js/epsgtools.js";
import { withOutlines, OPEN_SIDE } from "../js/collect.js";
import { sheetInputs, planSheet, sheetSvg, frameBox, SHEET_KINDS } from "../js/mapsheet.js";
import { projectorFor, gridUnits } from "../js/presentation.js";
import { warpPlan, pixelsFor } from "../js/basemapwarp.js";
import { topicInfo, topicOf, bandOf, BIG_AREA_KM2 } from "../js/findings.js";
import { chooseLabels, labelFacts } from "../js/maplabels.js";
import * as G from "../js/geometry.js";
import * as turf from "../js/vendor/turf.js";
import * as M from "../js/measure.js";
import { checkedRelease, LOCAL } from "../js/release.js";
import { onSiteNotFlagged } from "../js/relevance.js";
import { liveLayers, layersForMcp } from "../js/placelayers.js";

const json = (p) => JSON.parse(readFileSync(p, "utf8"));
// Which version the image is (H6, 14 Dec): mcp-deploy.yml writes mcp/release.json before the image is built
// (scripts/release-of.mjs); without it (tests, a local build) "local".
export function imageRelease(path = "mcp/release.json") {
  try { return existsSync(path) ? checkedRelease(json(path).release) : LOCAL; } catch { return LOCAL; }
}
export const UA = { "User-Agent": "tobler-mcp/1.0 (+https://asktobler.com)" };

// The environment a call runs in: how it reaches the model, the atlas, the EPSG registry, NASA FIRMS and the network.
// Tests pass fakes; the container passes the real ones (mcp/server.mjs).
export const PLACES_KEPT = 50;

// Which version made a run (H6, 14 Dec), for the host: added here rather than in getRun, which Tobler's own analyst
// reads too. A run from before the field has none, and the reply says nothing.
const withRelease = (detail, record) => {
  const r = record?.tobler_run;
  // What the checks found on the site that no flag drew on (F60, 22 Dec): radon and farmland grade could be left out.
  const on = r?.checks?.length && !r.budget ? onSiteNotFlagged(r, { dist: (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${+km.toFixed(1)} km`) }).map((x) => `${x.label}: ${x.line}`) : [];
  return { ...detail, ...(on.length ? { on_site_not_flagged: on } : {}), ...(r?.release ? { release: r.release } : {}) };
};

export function createEngine({ callClaude, atlas = null, epsg = null, firms = null, historicMaps = null, fetchFn = globalThis.fetch, model = "", readCore, now, release = imageRelease() } = {}) {
  if (!readCore) throw new Error("readCore is needed (the core's files and the skills' manifest)");
  const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
  const briefingSkill = parseSkill(readFileSync("skills/video-briefing/SKILL.md", "utf8"));

  // A fresh host, core and tool set around a desk. Returns what the call needs; the desk is changed in place.
  async function open(desk, { words = "" } = {}) {
    const data = await loadCore(readCore, {});
    const list = desk.places;
    let record = null;
    const host = {
      ref, headers: UA, list, epsg, firms, historicMaps, release,
      candidateStart: desk.next_candidate || 0,
      transformationChoice: () => "choose", esriLicence: () => false, nonCommercial: () => false,
      fetchFn: (url, opts = {}) => fetchFn(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) } }),
      atlas,
      places: () => list,
      // A live site by name or alias; a name that's only an archived site's is an error that says so (step 6).
      findPlace(n) {
        const p = list.find((q) => q.name.toLowerCase() === String(n).toLowerCase()) || list.find((q) => q.alias?.toLowerCase() === String(n).toLowerCase());
        if (p) return p;
        const a = archivedNamed(desk, n);
        if (a) throw new Error(archivedWords(a.name));
        return undefined;
      },
      addPlace({ feature, origin, name, given }) {
        const alias = `Area ${desk.next_place = (desk.next_place || 0) + 1}`;
        let nm = name || alias;
        // Unique among archived sites too, so restoring one never makes two of a name.
        const taken = (x) => list.some((q) => q.name.toLowerCase() === x.toLowerCase()) || !!archivedNamed(desk, x);
        for (let k = 2; taken(nm); k++) nm = `${name || alias} (${k})`;
        const p = { id: `m${desk.next_place}-${Date.now().toString(36)}`, name: nm, alias, given, feature, origin, status: "proposed", edits: [] };
        list.push(p);
        return p;
      },
      updatePlace(name, feature, change) { const p = host.findPlace(name); p.feature = feature; p.edits.push({ change }); },
      renamePlace(name, to) { host.findPlace(name).name = to; },
      removePlace(name) { const i = list.findIndex((p) => p.name.toLowerCase() === String(name).toLowerCase()); if (i >= 0) list.splice(i, 1); },
      // No map here: findings aren't drawn. The tools' replies still say what was found.
      addFindings() {}, showFindings: () => ({ shown: 0 }), clearFindings() {}, showArea() {},
      // The host model's own words for this call are the person's words as far as Tobler can know them (make_place's
      // distance clues must quote them).
      personSaid: () => words, personMessages: () => (words ? [words] : []), lastPersonText: () => words,
    };
    createCore({ data, host, callClaude, model, onRun: (rec) => { record = rec; }, ...(now ? { now } : {}) });
    const tools = createPlaceTools(host);
    for (const c of desk.candidates || []) tools.candidates.set(c.id, c);
    return { host, data, tools, record: () => record };
  }

  // Keep what a call found: candidates are numbered on from the desk's count, so ids never repeat for a key.
  function settle(desk, tools) {
    const all = [...tools.candidates.values()];
    const top = all.reduce((m, c) => Math.max(m, +String(c.id).slice(1) || 0), desk.next_candidate || 0);
    // The newest 60 are enough to build from; older ones drop off so a desk can't grow without end.
    desk.candidates = all.sort((a, b) => (+a.id.slice(1)) - (+b.id.slice(1))).slice(-60);
    desk.next_candidate = top;
    // The newest 50 sites are kept for a key (Rob, 10 Dec): a key's sites grew without end (the deploy check's reached
    // 190, and list_places took 16 s), and a store rewritten on every call never ages out. Until accounts and projects
    // own a person's sites, the oldest drop off. Runs are stored apart and aren't touched.
    // A key on an account (accounts step 5, 18 Dec): its sites are the account's, kept until deleted (invariant 7), and
    // the desk holds only the newest 50 of them (mcp/accountdesk.mjs), so nothing here drops one.
    if (desk.account) return;
    if (desk.places.length > PLACES_KEPT) desk.places = desk.places.slice(-PLACES_KEPT);
    // And a site the desk has held longer than its runs are kept (90 days; Rob, 14 Dec, R16) drops off too: its runs
    // have gone, and on the draw map it's only clutter. A site is dated when the desk first keeps it.
    const t = now ? Date.parse(now()) : Date.now();
    for (const p of desk.places) p.desk_at ||= new Date(t).toISOString();
    desk.places = desk.places.filter((p) => t - Date.parse(p.desk_at) <= KEPT_DAYS * 86400000);
  }

  const projectOf = (tags, desk) => (Array.isArray(tags) ? tags.map((t) => desk.projects?.[t]).find(Boolean) : null) || null;
  // How many archived sites list_places names with include_archived: names, project and date only.
  const ARCHIVED_LISTED = 100;
  // A place as the host's model may read it: its name, how it was made, its size, a centre and one line on where it
  // is (Natural Earth; R.summaryLine), never its outline.
  async function describePlace(p) {
    const d = await R.describe(ref, p.feature).catch(() => null);
    const c = p.feature.geometry.type === "Point" ? p.feature.geometry.coordinates : d?.centroid;
    return { name: p.name, made: p.origin?.method || "drawn", geometry: p.feature.geometry.type,
      ...(d?.area_km2 != null ? { area_km2: d.area_km2 } : {}), ...(d?.length_km != null ? { length_km: d.length_km } : {}), ...(d?.parts ? { parts: d.parts } : {}),
      ...(c ? { centre: { lat: +(+c[1]).toFixed(4), lon: +(+c[0]).toFixed(4) } } : {}),
      ...(d ? { where: R.summaryLine(d, undefined, { withParts: true }) } : {}),
      // How the line's distances were measured (9 Dec: "nearest town Wimborne Minster, 4.6 km" beside measure's 2.41 km
      // to the same town read as two answers to one question; they are centre to centre and edge to edge).
      ...(d && (d.nearest_places?.[0] || d.coast_km != null) ? { where_measured: `Distances in "where" are from the site's centre${d.nearest_places?.[0] ? ", the town's to its centre point (GeoNames)" : ""}. For a distance from the site's edge, use measure.` } : {}),
      ...(p.origin?.confidence ? { confidence: p.origin.confidence } : {}),
      // The site's own layers (step 2, add-only; Rob, 19 Dec): what was brought in for it on the web.
      ...(liveLayers(p).length ? { layers: layersForMcp(p) } : {}) };
  }

  // The person's own file (5 Dec, Rob's go: through MCP a person's file is read and measured by Tobler's server, used
  // for their site and kept only in that site and its runs). The host passes the file's parts as given: text for
  // GeoJSON, KML and .prj; base64 for zips, KMZ and shapefile parts. Tobler's own reader places them (js/fileimport.js,
  // with the EPSG registry choosing the datum transformation for where the data is), so the host never converts or
  // measures a coordinate. A read file waits on the desk (without its bytes) until a site is made from it.
  const FILE_MAX = 2e6; // decoded bytes in one call: a red line's boundary is far smaller
  function decodeFiles(list) {
    if (!Array.isArray(list) || !list.length) return null;
    let total = 0;
    const out = list.map((f, i) => {
      const name = String(f?.name || "").trim() || `file${i + 1}`;
      let bytes;
      if (typeof f?.base64 === "string" && f.base64) bytes = new Uint8Array(Buffer.from(f.base64.replace(/^data:[^,]*,/, ""), "base64"));
      else if (typeof f?.text === "string") bytes = new TextEncoder().encode(f.text);
      else throw new Error(`${name}: give its contents as text (GeoJSON, KML, .prj) or base64 (zip, KMZ, .shp, .shx, .dbf).`);
      total += bytes.byteLength;
      return { name, bytes };
    });
    if (total > FILE_MAX) throw new Error(`That's ${Math.round(total / 1e5) / 10} MB. Send only the site boundary's layer (for a shapefile, its .shp, .shx, .dbf and .prj), up to ${FILE_MAX / 1e6} MB.`);
    return out;
  }
  async function siteFromFile(args, desk) {
    const o = await open(desk, { words: args.words || "" });
    const geodesy = createEpsgTools({ epsg, transformationChoice: () => "choose" }, () => null).fileGeodesy;
    const given = decodeFiles(args.files);
    let file = given ? await readFiles(given, { geodesy, grids: json("catalogue/grids.json") }) : desk.file || null;
    if (!file) throw new Error("No file has been sent. Pass the site's file in files (GeoJSON or KML as text; a zip, KMZ or shapefile parts as base64).");
    if (given) delete desk.file;
    if (!file.features.length) return { result: { read: false, file: file.name, why: [...file.skipped, ...file.notes].join("; ") || "no shapes in it" } };
    // A layer whose datum transformation needs the person's choice: settled only with their answer (transformation).
    const waiting = file.layers.filter((l) => l.crs.pending);
    if (waiting.length && args.transformation) {
      for (const l of waiting) await resolveLayer(file, l.name, String(args.transformation), { geodesy });
    }
    // fileSummary's "coordinates" is words on how each layer was placed; renamed so nothing the host reads looks like a
    // coordinate list.
    const { coordinates: placedHow, ...rest } = fileSummary(file);
    const summary = { ...rest, coordinate_system: placedHow };
    const keep = () => { desk.file = file; };
    if (file.layers.some((l) => l.crs.pending)) {
      keep();
      return { result: { read: true, ...summary, needs_decision: "The file's coordinates need a datum transformation chosen before it can be used. Show the person the options (waiting_for_a_decision) and ask; then call site_from_file again with transformation (an EPSG code from the options, or \"none\" only if they accept no shift). The file is kept, so don't send it again." } };
    }
    // Which features: the ones asked for; or the only polygon; otherwise ask.
    const polys = file.features.filter((f) => f.kind === "polygon");
    const wanted = Array.isArray(args.features) && args.features.length ? args.features : file.features.length === 1 ? [file.features[0].fid] : polys.length === 1 && file.features.length === polys.length ? [polys[0].fid] : null;
    if (!wanted) {
      keep();
      return { result: { read: true, ...summary, choose: "The file holds several features. Show the person the list (labels, kinds and sizes) and ask which make the site, and whether several are one site in pieces (combine parts) or separate sites; then call site_from_file again with features. The file is kept, so don't send it again." } };
    }
    o.host.loadedFile = () => file;
    o.host.fileUsed = () => {};
    const out = await o.tools.exec("use_file_features", { features: wanted, ...(args.combine ? { combine: args.combine } : {}), ...(args.width_m != null ? { width_m: args.width_m } : {}), ...(args.name ? { name: args.name } : {}) });
    if (out?.needs_width || out?.needs_decision) { keep(); return { result: { read: true, ...summary, ...out } }; }
    settle(desk, o.tools);
    delete desk.file; // used: the outline now lives in the place
    const made = (out.made || []).map((m) => o.host.findPlace(m.name || m.place || "")).filter(Boolean);
    return { result: { file: file.name, coordinate_system: out.coordinates, how: out.how, places: await Promise.all(made.map(describePlace)),
      note: "The site is the person's own outline from their file. Show them its name, size and where it is before planning a screen." } };
  }

  // The screen's inputs, from the MCP tool's arguments (what the page's screen_site takes).
  const screenInputs = (a) => ({
    asset_type: a.asset_type || "other", ...(a.planned ? { planned: String(a.planned) } : {}), assumed: !!a.assumed,
    ...(a.capacity_mw != null ? { capacity_mw: +a.capacity_mw } : {}), ...(a.tip_height_m != null ? { tip_height_m: +a.tip_height_m } : {}),
    ...(a.stage ? { stage: a.stage } : {}), ...(a.focus ? { focus: String(a.focus) } : {}),
    ...(Array.isArray(a.distances) && a.distances.length ? { distances: a.distances } : {}), extent: a.extent === "inside" ? "inside" : "around",
  });
  // A plan's id: the place's name and outline and the screen's inputs, hashed. Any change to them is a new plan.
  const planId = (p, args) => createHash("sha256").update(JSON.stringify([p.name, p.feature?.geometry, screenInputs(args)])).digest("base64url").slice(0, 12);
  const needPlace = (host, name) => {
    const p = host.findPlace(name || "");
    if (!p) throw new Error(`No place called "${name}". Use find_place and make_place first (places so far: ${host.places().map((q) => q.name).join(", ") || "none"}).`);
    return p;
  };

  // One tool. desk: { places, candidates, next_candidate, next_place }, changed in place. code: a stored run's share
  // code, for the tools that read a run. Returns { result } and, after a screen, { code, usage }.
  async function call(name, args = {}, desk = {}, { code = null, checkOnly = false } = {}) {
    desk.places = desk.places || [];
    desk.candidates = desk.candidates || [];
    if (name === "find_place" || name === "make_place" || name === "find_features_near" || name === "measure") {
      const o = await open(desk, { words: args.words || args.query || "" });
      const input = name === "find_features_near" ? (({ theme, ...rest }) => rest)(args) : args;
      const out = await o.tools.exec(name, input);
      settle(desk, o.tools);
      if (name === "make_place" && out && !out.error) {
        const p = o.host.findPlace(out.place || out.name || "") || desk.places.at(-1);
        if (p) out.place_now = await describePlace(p);
      }
      return { result: out };
    }
    if (name === "site_from_file") return siteFromFile(args, desk);
    if (name === "list_places") {
      // Each with its project (step 6, 19 Dec): the project's name from the account, or null when it's in none or the key
      // has no account. Only here: the other tools' place lines are unchanged.
      const places = await Promise.all(desk.places.map(async (p) => { const { name, ...rest } = await describePlace(p); return { name, project: projectOf(p.tags, desk), ...rest }; }));
      if (!args.include_archived) return { result: { places } };
      // Archived sites (step 6, 19 Dec): name, project and when only, never an outline or a size; the newest 100.
      const all = desk.archived || [];
      const archived = all.slice(0, ARCHIVED_LISTED).map((a) => ({ name: a.name, project: projectOf(a.tags, desk), archived_at: a.archived_at }));
      return { result: { places, archived_places: archived, ...(all.length > archived.length ? { archived_not_listed: all.length - archived.length } : {}) } };
    }
    if (name === "plan_screen") {
      const o = await open(desk);
      const p = needPlace(o.host, args.place);
      const will = await o.host.screening.preview(screenInputs(args), p);
      return { result: { place: await describePlace(p), will, plan_id: planId(p, args) } };
    }
    if (name === "screen_place") {
      const o = await open(desk);
      const p = needPlace(o.host, args.place);
      // The plan the person saw must be the plan that runs (fault 55, 5 Dec): a screen needs the plan_id of a plan made
      // for this place's outline with these same inputs. Otherwise nothing runs and the plan comes back to show.
      const want = planId(p, args);
      if (args.plan_id !== want) {
        const will = await o.host.screening.preview(screenInputs(args), p);
        return { held: args.plan_id ? "changed" : "no_plan", result: { place: await describePlace(p), will, plan_id: want } };
      }
      // Asked only whether the plan matches (a limit stopped the screen): nothing runs.
      if (checkOnly) return { result: { plan_ok: true } };
      await o.host.screening.screen(screenInputs(args), p);
      const record = o.record();
      if (!record) throw new Error("The screening ended without a result.");
      const share = await shareCode(record);
      o.host.screening.restore?.(record);
      const detail = withRelease(forHost(o.host.screening.getRun(record.tobler_run.id, { placeId: record.tobler_run.place_id ?? null })), record);
      return { result: detail, place: await describePlace(p), code: share.tooLong ? null : share.code, usage: record.tobler_run.usage || null,
        when: record.tobler_run.finished_at || null };
    }
    if (name === "get_run" || name === "get_briefing") {
      if (!code) throw new Error("No such analysis: it may have expired (analyses are saved for 90 days).");
      const record = await decodeRun(code);
      if (name === "get_briefing") {
        if (!canBrief(record)) return { result: { not_available: "This analysis has no briefing (only constraints screenings have one)." } };
        const b = buildBriefing(record, { lines: briefingLines(briefingSkill), version: skillVersion(briefingSkill) });
        // As on the page: a briefing that fails its read-back (js/briefingcheck.js) isn't given out.
        const ok = checkBriefing(b, record);
        if (!ok.ok) return { result: { not_available: `This analysis's briefing didn't pass its check (${ok.problems.slice(0, 2).join("; ")}), so it isn't given.` } };
        // Scenes as text only: titles and sentences, no cards or map positions.
        return { result: { site: b.site, seconds: b.seconds, words: b.words, scenes: b.scenes.map((s) => ({ title: s.title, text: s.text })) } };
      }
      const o = await open({ places: [] });
      o.host.screening.restore?.(record);
      return { result: withRelease(forHost(o.host.screening.getRun(record.tobler_run.id, { placeId: record.tobler_run.place_id ?? null })), record) };
    }
    if (name === "draw_view") return { result: await drawView(args, desk) };
    if (name === "map_layers") return { result: code ? runLayers(Object.assign(await decodeRun(code), { __run_id: args.run_id || null }), args.base || "") : deskLayers(desk, args.place) };
    if (name === "save_drawn_site") return saveDrawn(args, desk);
    if (name === "map_sheet") return { result: await mapSheet(await decodeRun(code), args) };
    throw new Error(`Unknown tool ${name}`);
  }

  // ---- The map view (MCP Apps spike, 5 Dec) ----
  // Where the drawing map opens: a place on the desk or a found candidate, as a centre and a span (no outline).
  async function drawView(args, desk) {
    const near = String(args.near || "").trim();
    const start = ["point", "rectangle"].includes(args.start) ? args.start : "area";
    if (!near) {
      const last = desk.places.at(-1);
      return last ? { ...spanOf(last.feature), label: last.name, start } : { start };
    }
    const p = desk.places.find((q) => q.name.toLowerCase() === near.toLowerCase() || q.alias?.toLowerCase() === near.toLowerCase());
    if (p) return { ...spanOf(p.feature), label: p.name, start };
    const gone = archivedNamed(desk, near);
    if (gone) throw new Error(archivedWords(gone.name));
    const c = (desk.candidates || []).find((q) => q.id === near.toUpperCase());
    if (c) {
      const shape = c.feature?.geometry ? c.feature : c.outline ? { type: "Feature", properties: {}, geometry: c.outline } : null;
      if (shape) return { ...spanOf(shape), label: c.name || c.label || c.id, start };
      if (c.lonlat) return { centre: { lon: +(+c.lonlat[0]).toFixed(5), lat: +(+c.lonlat[1]).toFixed(5) }, span_km: 3, label: c.name || c.label || c.id, start };
    }
    return { start, label: null, not_found: `"${near}" isn't a place or candidate on the desk; the map opens on the last place, or the UK.` };
  }
  // Does a closed ring cross itself? Every pair of edges that don't share a corner (n² is fine at 2,000 corners).
  function crossesItself(ring) {
    const n = ring.length - 1;
    const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
    return false;
  }
  function spanOf(feature) {
    const [w, s, e, n] = turf.bbox(feature);
    const centre = { lon: +((w + e) / 2).toFixed(5), lat: +((s + n) / 2).toFixed(5) };
    const span = Math.max(M.distanceKm([w, centre.lat], [e, centre.lat]), M.distanceKm([centre.lon, s], [centre.lon, n]));
    return { centre, span_km: +Math.max(span * 1.6, 1).toFixed(2) };
  }
  // A run's site and findings, as the "around the site" sheet sees them (js/mapsheet.js): each finding with the flag
  // that cites it first. Coordinates to 6 places (about 0.1 m) and properties trimmed to what the popup shows.
  const KEEP = ["fid", "name", "theme", "distance_km", "relation", "dataset", "publisher", "licence", "flag", "flag_rank"];
  const round6 = (g) => JSON.parse(JSON.stringify(g, (k, v) => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v)));
  const slim = (f, keep) => ({ type: "Feature", properties: Object.fromEntries(keep.filter((k) => f.properties?.[k] != null).map((k) => [k, f.properties[k]])), geometry: round6(f.geometry) });
  const EVIDENCE_MAX = 2500;
  // The view draws as Tobler's page does (6 Dec): findings by topic colour (js/findings.js), distance as emphasis, big
  // areas quiet, labels where they help, and the sheet's distance rings; the legend lists the topics drawn.
  function runLayers(record, base = "") {
    const s = sheetInputs(record, { kind: "around" });
    const ev = s.evidence.filter((f) => f.geometry).sort((a, b) => (a.properties.flag ? 0 : 1) - (b.properties.flag ? 0 : 1) || (a.properties.distance_km ?? 1e9) - (b.properties.distance_km ?? 1e9)).slice(0, EVIDENCE_MAX);
    // Over the cap, the furthest go first (a stream's every way is a row since the entity, step 6: drop far ways, not
    // arbitrary ones in the middle of a line).
    const all = s.evidence.filter((f) => f.geometry).length;
    // The names on the map: the one rule the page uses (js/maplabels.js; before 9 Dec this named every row).
    const facts = labelFacts(record);
    const labelled = new Set(chooseLabels(ev.map((f) => ({ ...f, properties: { ...f.properties, label: f.properties.name, theme: topicOf(f.properties.theme), ...(facts.get(f.properties.fid) || {}) } }))).filter((f) => f.properties.label_on).map((f) => f.properties.fid));
    const out = ev.map((f) => {
      const t = topicInfo(f.properties.theme), sl = slim(f, KEEP);
      const area = /Polygon/.test(f.geometry.type) ? M.areaKm2(f) : 0;
      Object.assign(sl.properties, { _c: t.colour, topic: t.label, band: bandOf(f.properties.distance_km), ...(area > BIG_AREA_KM2 ? { big: true } : {}), ...(area ? { area_km2: +area.toFixed(3) } : {}), ...(labelled.has(f.properties.fid) && f.properties.name ? { label_on: true } : {}), ...(f.properties.cut_box ? { cut: true } : {}) });
      return sl;
    });
    // An area the link cut (js/collect.js cutEdges): the view fills it, and outlines only its real boundary, sent beside it.
    const at = new Map(out.map((f) => [f.properties.fid, f.properties]));
    const outlines = withOutlines(ev).filter((f) => f.properties.outline).map((f) => ({ type: "Feature", properties: { ...at.get(f.properties.fid), cut: undefined, label_on: undefined }, geometry: round6(f.geometry) }));
    const seen = new Map();
    for (const f of out) if (!seen.has(f.properties.topic)) seen.set(f.properties.topic, f.properties._c);
    const rings = s.site ? (s.rings_km || []).filter((km) => km > 0).map((km) => ({ ...slim(M.buffer(s.site, km, { steps: 64 }), []), properties: { label: km >= 1 ? `${km} km` : `${km * 1000} m` } })) : [];
    const id = record.tobler_run?.id;
    return {
      kind: "run", title: s.title, subtitle: s.subtitle,
      site: s.site ? slim(s.site, ["name"]) : null,
      evidence: out, ...(outlines.length ? { outlines } : {}), ...(out.some((f) => f.properties.cut) ? { open_side: OPEN_SIDE } : {}), rings,
      legend: [...seen].map(([label, colour]) => ({ label, colour })),
      flags: s.flags.map((f) => ({ id: f.id, risk: f.risk, nearest_km: f.nearest_km })),
      ...(base && record.__run_id ? { report_url: `${base}/report?run=${record.__run_id}` } : {}),
      ...(all > EVIDENCE_MAX ? { note: `${EVIDENCE_MAX} of ${all} features drawn (those the findings cite first). The report's maps have them all.` } : {}),
    };
  }
  function deskLayers(desk, place) {
    const gone = place && !desk.places.some((p) => p.name.toLowerCase() === String(place).toLowerCase()) && archivedNamed(desk, place);
    if (gone) throw new Error(archivedWords(gone.name));
    const ps = desk.places.filter((p) => !place || p.name.toLowerCase() === String(place).toLowerCase());
    return { kind: "places", title: place ? ps[0]?.name || place : "Places on your desk", places: ps.map((p) => ({ ...slim(p.feature, []), properties: { name: p.name } })) };
  }
  // The run's printed map sheet for the view's picture (6 Dec): the cartography skill's A3 sheet as sheet.html makes it
  // (js/mapsheet.js, in the run's presentation CRS with its grid ticks; invariants 10 and 11), with the basemap's warp
  // plan made here with the same projector. The view renders the basemap, warps it (js/basemapwarp.js) and puts it in
  // the sheet where BASEMAP_HREF stands. No outline goes to the model: this is an app-only tool.
  const BASEMAP_HREF = "tobler:basemap";
  async function mapSheet(record, args = {}) {
    const pc = record.tobler_run?.presentation_crs;
    if (!pc?.code) throw new Error("This analysis has no presentation coordinate system (made before 28 Nov), so it has no map sheet. Run it again to get one.");
    gridUnits(pc);
    const kind = SHEET_KINDS.includes(args.kind) && args.kind !== "topic" ? args.kind : "around";
    const projector = await projectorFor(pc, { grids: json("catalogue/grids.json"), epsg });
    const site = record.features.find((f) => f.properties.role === "site");
    const countries = await ref.get("countries").catch(() => null);
    const centre = site ? turf.centroid(site) : null;
    const locator = countries && centre ? countries.features.find((c) => { try { return turf.booleanPointInPolygon(centre, c); } catch { return false; } }) || null : null;
    const plan = planSheet(sheetInputs(record, { kind, locator }), projector);
    const dpi = Math.min(200, Math.max(100, +args.dpi || 150));
    const { widthPx, heightPx } = pixelsFor(frameBox(plan.paper), dpi);
    const w = warpPlan({ ground: plan.ground, widthPx, heightPx, inverse: projector.inverse });
    return {
      title: plan.title, paper: plan.paper, dpi, kind, crs: `EPSG:${pc.code} ${pc.name || ""}`.trim(), scale: plan.scale,
      svg: sheetSvg(plan, { basemap: { href: BASEMAP_HREF, attribution: "© OpenFreeMap, OpenMapTiles, OpenStreetMap contributors (ODbL)." } }),
      svg_plain: sheetSvg(plan, { basemap: { missing: "the basemap couldn't be drawn in this app" } }),
      basemap_href: BASEMAP_HREF,
      warp: { ...w, sx: [...w.sx].map((v) => Math.round(v * 100) / 100), sy: [...w.sy].map((v) => Math.round(v * 100) / 100) },
    };
  }
  // What the person drew on the map view: an area (a ring of [lon, lat]) or a point and a buffer in metres. Checked and
  // measured here; the circle is geodesic (js/geometry.js). The page never sends anything the person didn't draw.
  async function saveDrawn(args, desk) {
    const ok = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85;
    let feature, how;
    if (Array.isArray(args.polygon)) {
      const ring = args.polygon.map((p) => [+p[0], +p[1]]);
      if (ring.length < 4 || ring.length > 2000 || !ring.every(ok)) throw new Error("An area needs 3 to 2,000 corners in longitude and latitude.");
      const [a, z] = [ring[0], ring.at(-1)];
      if (a[0] !== z[0] || a[1] !== z[1]) ring.push([...a]);
      if (crossesItself(ring)) throw new Error("The outline crosses itself. Clear it and draw it again, corner by corner around the edge.");
      // RFC 7946: an outer ring runs anticlockwise (shoelace sign, in degrees: only the sign is used).
      let twice = 0;
      for (let i = 0; i < ring.length - 1; i++) twice += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
      if (twice < 0) ring.reverse();
      feature = turf.polygon([ring]);
      how = args.shape === "rectangle" ? { shape: "rectangle" } : { shape: args.shape === "freehand" ? "freehand" : "area", corners: ring.length - 1 };
    } else if (ok(args.point)) {
      const r = +args.radius_m;
      if (!(r >= 10 && r <= 50000)) throw new Error("A buffer must be between 10 m and 50 km.");
      feature = G.circleAround([+args.point[0], +args.point[1]], { radiusKm: r / 1000 });
      how = { shape: "point and buffer", radius_m: r };
    } else throw new Error("Nothing was drawn.");
    const o = await open(desk);
    const name = String(args.name || "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
    const p = o.host.addPlace({ feature: { ...feature, properties: {} }, name, origin: { method: "drawn", via: "mcp map", at: new Date().toISOString(), ...how }, given: null });
    settle(desk, o.tools);
    return { result: { place: await describePlace(p), feature: { ...slim(p.feature, []), properties: { name: p.name } } }, desk };
  }
  return { call };
}
