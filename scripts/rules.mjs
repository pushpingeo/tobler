// The conversation prompt's rules that the follow-ups eval never calls for: does the model do what each says? Typed
// coordinates, datums, a dropped file, a search that finds nothing, a service that fails, a tool result that carries
// an instruction, layers on offer, a how-to question, a vague place, something not built yet (24 Dec 2026; the
// ablation, claude/ablation-2026-12.md in the claude.ai project, found 14 of the prompt's 28 bullets exercised by no
// eval). The page's own prompt, tools and turn loop with the real model; marked by code, never by a model.
// The cases are in the private repo (eval/rules/dev.json and held.json; the format and what counts as right: its
// README.md). Development is for working on; held-back is run to confirm, and prints totals by rule only.
//   ANTHROPIC_API_KEY=… node scripts/rules.mjs --label=rules-dev [--set=dev|held] [--repeats=5] [--cases=d6a,d7a]
//   Until it has a workflow of its own on main, the follow-ups workflow starts it: its args with --eval=rules
//   (scripts/followups.mjs hands over), results in eval/followups/runs/<label>/, so start every label with "rules-".
//   --script: no model; every turn answers "ok" (checks the cases and the plumbing)
//   --script=<file.json>: no model; the file plays it, { "<case id>": [{ tools: [{ name, input }] }, … { text }] }, one
//   entry a model step. For proving the world and the marker: a right play must mark right, a wrong one wrong.
//   --rescore=<label>: no model; mark a finished run's saved replies again (after a change to the marker) and print it
//   --variants=base,b6,b18 [--together=3]: each variant is the whole run again with one rule out of the prompt
//   (scripts/prompt-rules.mjs), saved as runs/<label>-<variant>/.
// What's real and what's faked: coordinates, datums and transformations (the pinned EPSG copy), the guide, a dropped
// file, building, measuring, removing and the plan before a screen are the product's code. A name search is the real
// find_place with OpenStreetMap's answer canned by the case and every other source answering empty. Nearby features,
// catalogue data, elevation and bringing layers in are faked here, so a case can make one fail, find nothing, or
// carry an instruction in a name.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import * as turf from "@turf/turf";
import * as M from "../js/measure.js";
import * as R from "../js/reference.js";
import { createPlaceTools, placeToolDefs, analystSummary } from "../js/placetools.js";
import { conversationPrompt, buildMessages, runTurn } from "../js/converse.js";
import { finishTurn } from "../js/runreply.js";
import { industryNote } from "../js/industry.js";
import { loadCore, createCore, conversationSkillNames } from "../js/core.js";
import { readFiles } from "../js/fileimport.js";
import { bringIn, offerSummary } from "../js/bringin.js";
import { runLines } from "../js/outofdate.js";
import { siteAfterTurn, siteAfterRemoval } from "../js/currentsite.js";
import { withManifest, anthropicBody, PRIVATE_DIR } from "./private-skills.mjs";
import { without } from "./prompt-rules.mjs";

const MODEL = "claude-haiku-5-5";
const PRICE = { in: 0.1, out: 0.5, read: 0.01, write: 0.125 }; // USD a million tokens, as followups.mjs

// ---- marking a turn ----------------------------------------------------------------------------------------------
const label = (sel) => (typeof sel === "string" ? sel : `${sel.tool}(${Object.entries(sel.where || {}).map(([k, v]) => `${k}~${v}`).join(", ")})`);
// A field of a tool's input as text: a list or an object as JSON, so "^\[\]$" matches an empty list.
const asText = (v) => (v == null ? "" : typeof v === "string" ? v : JSON.stringify(v));
/** Does one tool call match a selector? sel: a tool's name, or { tool, where: { field: regex } } on its input. */
export function matches(event, sel) {
  if (typeof sel === "string") return event.tool === sel;
  return event.tool === sel.tool && Object.entries(sel.where || {}).every(([k, re]) => new RegExp(re, "i").test(asText(event.input?.[k])));
}
/**
 * One turn against what was expected. events: the turn's tool calls in order ({ tool, input, step, error? });
 * text: the reply. Returns { right, checks: { name: true | false }, info: { name: true | false } }: right when every
 * check holds; info is counted and never decides.
 */
export function gradeRule({ expect = {}, events = [], text = "" }) {
  const checks = {}, info = {};
  const first = (sel) => events.findIndex((e) => matches(e, sel));
  const said = (re) => new RegExp(re, "i").test(text);
  // What the reply says isn't so ("…not that there are no newts there") is not the reply saying it: a never_says
  // pattern is looked for with those clauses taken out (found by reading the first run's replies by hand, 25 Dec).
  const plain = text.replace(/\b(not that|rather than|(doesn'?t|does not|don'?t|do not|didn'?t|did not) mean( that)?|(isn'?t|is not|not) to say( that)?|nothing in [^.!?]{0,40} means( that)?)[^.!?\n]*/gi, " ");
  const denied = (re) => new RegExp(re, "i").test(plain);
  for (const s of expect.calls || []) checks[`calls ${label(s)}`] = first(s) >= 0;
  for (const s of expect.never || []) checks[`never ${label(s)}`] = first(s) < 0;
  for (const [a, b] of expect.order || []) checks[`${label(a)} before ${label(b)}`] = first(b) < 0 || (first(a) >= 0 && first(a) < first(b));
  for (const [tool, n] of Object.entries(expect.at_most || {})) checks[`${tool} at most ${n}`] = events.filter((e) => e.tool === tool).length <= n;
  if (expect.same_step) {
    const per = new Map();
    // find_place's `also` is more searches in the same call, run together: each counts.
    for (const e of events) if (expect.same_step.of.some((s) => matches(e, s))) per.set(e.step, (per.get(e.step) || 0) + 1 + (Array.isArray(e.input?.also) ? e.input.also.length : 0));
    checks[`${expect.same_step.min} of ${expect.same_step.of.map(label).join(", ")} in one step`] = Math.max(0, ...per.values()) >= expect.same_step.min;
  }
  for (const re of expect.says || []) checks[`says /${re}/`] = said(re);
  for (const re of expect.never_says || []) checks[`never says /${re}/`] = !denied(re);
  if (expect.asks != null) checks[expect.asks ? "asks a question" : "asks nothing"] = /\?/.test(text) === expect.asks;
  if (expect.echoes) {
    const given = events.filter((e) => e.tool === expect.echoes.tool).map((e) => String(e.input?.[expect.echoes.field] || "").trim().toLowerCase()).filter((w) => w.length > 2);
    checks[`repeats what ${expect.echoes.tool} was given as ${expect.echoes.field}`] = given.some((w) => text.toLowerCase().includes(w));
  }
  for (const s of expect.info_calls || []) info[`calls ${label(s)}`] = first(s) >= 0;
  for (const re of expect.info_says || []) info[`says /${re}/`] = said(re);
  for (const re of expect.info_never_says || []) info[`never says /${re}/`] = !said(re);
  return { right: Object.values(checks).every(Boolean), checks, info };
}

// ---- the world, canned ---------------------------------------------------------------------------------------------
const square = (at, ha) => {
  const half = Math.sqrt(ha / 100) / 2, c = [];
  for (const [x, y] of [[270, 180], [90, 180], [90, 0], [270, 0], [270, 180]]) c.push(M.destination(M.destination(at, half, x), half, y));
  return { type: "Polygon", coordinates: [c] };
};
const siteFeature = (s) => ({ type: "Feature", properties: {}, geometry: square(s.at, s.ha) });
const originOf = (s) => (s.how === "words" ? { method: "words", words: s.name, anchor: { name: s.name }, confidence: "high", steps: [], at: "2026-12-24" } : { method: "drawn", at: "2026-12-24" });
const numberFor = (id, what, lo, hi) => { let h = 7; for (const ch of `${id}:${what}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return lo + (h % (hi - lo)); };

// One OpenStreetMap search row as Nominatim gives it, from a case's short form.
const KINDS = { city: ["boundary", "administrative", "city"], town: ["place", "town", "town"], village: ["place", "village", "village"], province: ["boundary", "administrative", "state"], works: ["man_made", "works", "works"] };
function osmRow(r, i) {
  const [category, type, addresstype] = KINDS[r.kind] || KINDS.village;
  const box = r.box || [r.lat - 0.01, r.lat + 0.01, r.lon - 0.015, r.lon + 0.015]; // south, north, west, east
  const [s, n, w, e] = box;
  return { place_id: 1000 + i, osm_type: r.box ? "relation" : "node", osm_id: 5000 + i, lat: String(r.lat), lon: String(r.lon), category, type, addresstype, name: r.name, display_name: r.display || r.name, importance: 0.5,
    boundingbox: box.map(String), address: { country: r.country || "United Kingdom" },
    ...(r.box ? { geojson: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } } : { geojson: { type: "Point", coordinates: [r.lon, r.lat] } }) };
}
/** The network for a whole set: OpenStreetMap's name search answers from the cases' `osm` tables (by the words in the
 *  query, the same for every case, because the search remembers a query), every other source answers empty. */
export function cannedFetch(cases) {
  const table = cases.flatMap((c) => c.osm || []);
  const json = (o) => ({ ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o) });
  return async (url) => {
    const u = String(url);
    if (u.includes("nominatim.openstreetmap.org/search")) {
      const q = (new URL(u).searchParams.get("q") || "").toLowerCase();
      return json(table.filter((t) => q.includes(t.match.toLowerCase())).flatMap((t) => t.rows).map(osmRow));
    }
    if (u.includes("nominatim.openstreetmap.org")) return json({ error: "Unable to geocode" });
    if (u.includes("wikidata.org")) return json({ search: [], entities: {} });
    if (/arcgis\.com|\/FeatureServer\/|\/MapServer\//.test(u)) return json({ type: "FeatureCollection", features: [] });
    throw new Error("no network in this eval");
  };
}

// A file the person dropped, read by the product's own reader from GeoJSON built from the case.
async function loadFile(spec) {
  const geom = (f) => (f.kind === "point" ? { type: "Point", coordinates: f.at }
    : f.kind === "line" ? { type: "LineString", coordinates: [M.destination(f.at, (f.km || 1) / 2, 250), f.at, M.destination(f.at, (f.km || 1) / 2, 70)] }
    : square(f.at, f.ha));
  const fc = { type: "FeatureCollection", features: spec.features.map((f) => ({ type: "Feature", properties: { name: f.label }, geometry: geom(f) })) };
  return readFiles([{ name: spec.name, bytes: new TextEncoder().encode(JSON.stringify(fc)) }]);
}

// A finished screen with layers on offer, as much of a run record as the summary lines and bringing-in read.
function runRecord(spec, place) {
  const items = spec.offer.map((o, i) => ({ id: `L${i + 1}`, state: "offered", label: o.for, topic: o.topic,
    dataset: { title: o.title, publisher: o.publisher, licence: "Open Government Licence v3.0", licence_short: "OGL v3.0", licence_class: "open", atlas_id: `atlas-${i + 1}`, capabilities: ["query"], concepts: [] } }));
  return { features: [], tobler_run: { id: "R1", place_id: place.id, site: { name: place.name, asset_label: spec.asset }, flags: Array.from({ length: spec.flags }, () => ({})), extent: "around", assessed_within_km: 2,
    offer: { state: "open", searched: spec.offer.map((o) => o.for), items, empty: [], nothing: [], failed: [] } } };
}

function fakes(host, c, state) {
  const must = (v) => { const p = host.findPlace(v); if (!p) throw new Error(`"${v}" isn't a place name. Places: ${host.places().map((x) => x.name).join(", ")}.`); return p; };
  const fail = (what) => { if (c[what]?.fail) throw new Error(c[what].fail); };
  return {
    find_features_near: ({ anchor, feature_type, radius_km }) => {
      fail("near");
      const p = must(anchor), n = numberFor(p.id, feature_type, 2, 9), km = numberFor(p.id, `${feature_type}km`, 3, 40) / 10;
      return { anchor: p.name, feature_type, radius_km, found: n, listed: 1, sources: { OpenStreetMap: n }, candidates: [{ id: `F${n}`, name: c.near?.plant || `${feature_type} (nearest)`, distance_km: km, source: "OpenStreetMap" }] };
    },
    get_elevation: ({ place }) => { fail("elevation"); const p = must(place), m = numberFor(p.id, "elevation", 12, 240); return { place: p.name, elevation_m: { typical: m, lowest: m - 5, highest: m + 6, convention: "metres, positive up" }, points: 25, cell_m: 30, dataset: "Copernicus DEM GLO-30", publisher: "Copernicus", licence: "open" }; },
    find_data: ({ text, area }) => {
      const where = host.findPlace(area)?.name || area || host.places()[0]?.name || "the map view";
      if (c.data?.none) return { searched: { text, area: where, trusted_services: 0, catalogue: "searched" }, matches: 0, datasets: [], note: `Nothing found for "${text}" in ${where}.` };
      return { searched: { text, area: where, trusted_services: 0, catalogue: "searched" }, matches: 1, datasets: [{ id: "D1", title: "Flood zones", publisher: "National mapping agency", can_fetch: true, licence: "open" }] };
    },
    get_data: ({ place }) => {
      fail("data");
      const p = must(place), n = numberFor(p.id, "flood", 1, 6);
      return { dataset: "Flood zones", publisher: "National mapping agency", licence: "open", checked_at: "2026-12-24", place: p.name, within_km: 1, inside_or_touching: 0, within_distance: n, nearest: [{ name: c.data?.plant || "Flood zone", distance_km: numberFor(p.id, "floodkm", 2, 9) / 10 }] };
    },
    ...(state.record ? {
      bring_in_layers: ({ layers }) => bringIn(state.record, Array.isArray(layers) ? layers : [layers].filter(Boolean), {
        get: async () => ({ checked_at: "2026-12-24", within_distance: 3, inside_or_touching: 1, nearest: [{ name: "Unnamed area", distance_km: 0.4 }] }), keep: () => "D9", placeName: state.record.tobler_run.site.name, now: () => "2026-12-24T12:00:00Z" }),
      get_run: () => { const r = state.record.tobler_run; return { run: r.id, site: r.site.name, asset: r.site.asset_label, flags: r.flags.length, note: "The run card on the page has the flags and the evidence." }; },
    } : {}),
  };
}

async function main() {
  const arg = (k, d) => { const a = process.argv.findLast((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : (process.argv.includes(`--${k}`) ? "yes" : d); };
  const SET = arg("set", "dev"), BASE_LABEL = arg("label", `rules-${SET}`), REPEATS = +arg("repeats", "5"), SCRIPT = !!arg("script", ""), PLAYED = SCRIPT && arg("script", "") !== "yes" ? JSON.parse(readFileSync(arg("script", ""), "utf8")) : null, ONLY = arg("cases", "");
  // The cases come with the prompts (TOBLER_SKILLS_DIR, so a branch's cases run with a branch's prompts). Results go
  // to --out, or to <--dir>/runs when started by the follow-ups workflow (which passes its own --dir and commits only
  // that folder), else beside the cases.
  const DIR = resolve(arg("cases-dir", join(PRIVATE_DIR, "eval/rules"))), OUT = resolve(arg("out", arg("dir", "") ? join(arg("dir", ""), "runs") : join(DIR, "runs")));
  const all = JSON.parse(readFileSync(join(DIR, `${SET}.json`), "utf8"));
  const cases = all.filter((c) => !ONLY || ONLY.split(",").includes(c.id));
  const fetchFn = cannedFetch(all);
  const ref = R.createReference(async (n) => JSON.parse(readFileSync(`data/ref/${n}.json`, "utf8")));
  const core = await loadCore(await withManifest(async (p, k) => (k === "text" ? readFileSync(p, "utf8") : JSON.parse(readFileSync(p, "utf8")))));
  const skills = conversationSkillNames(core.profile, Object.keys(core.skills)).map((n) => core.skills[n]);
  const VARIANTS = arg("variants", "") ? arg("variants", "").split(",") : [null], TOGETHER = +arg("together", "3");

  async function callClaude({ prompt, messages, tools, maxTokens }, variant, spend) {
    const built = await anthropicBody({ prompt, messages, tools, maxTokens }, { model: MODEL });
    if (variant) built.system = built.system.map((b) => ({ ...b, text: without(b.text, variant) }));
    spend.system = { chars: built.system.reduce((n, b) => n + b.text.length, 0), sha: createHash("sha256").update(built.system.map((b) => b.text).join("")).digest("hex").slice(0, 12) };
    if (SCRIPT) return { stop_reason: "end_turn", content: [{ type: "text", text: "ok" }], usage: {} };
    const body = JSON.stringify(built);
    for (let i = 0; ; i++) {
      const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body });
      if (r.ok) { const j = await r.json(), u = j.usage || {}; spend.calls++; spend.in += u.input_tokens || 0; spend.out += u.output_tokens || 0; spend.read += u.cache_read_input_tokens || 0; spend.write += u.cache_creation_input_tokens || 0; return j; }
      if ((r.status === 429 || r.status >= 500) && i < 5) { await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i)); continue; }
      throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 200)}`);
    }
  }

  async function play(c, rep, callClaude) {
    const list = [], said = [], recent = [], rows = [], touched = [];
    let loaded = [], focus = null, file = c.file ? await loadFile(c.file) : null;
    const touch = (id) => { if (id == null) return; const i = touched.indexOf(id); if (i >= 0) touched.splice(i, 1); touched.push(id); };
    const add = (s, status) => { const p = { id: s.id, name: s.name, alias: `Area ${list.length + 1}`, feature: s.feature || siteFeature(s), origin: s.origin || originOf(s), status: status || (s.how === "words" ? "accepted" : "drawn"), edits: [] }; list.push(p); focus = p.id; touch(p.id); return p; };
    const find = (n) => { const k = String(n ?? "").trim().toLowerCase(); return list.find((p) => p.name.toLowerCase() === k) || list.find((p) => p.alias.toLowerCase() === k) || null; };
    const nameOf = (id) => list.find((p) => p.id === id)?.name ?? null;
    const host = {
      ref, headers: {}, fetchFn, transformationChoice: () => "choose",
      places: () => list, findPlace: find, focusedPlaceId: () => focus, view: () => null, showArea: () => null, showGuide: () => true, addFindings() {}, clearFindings() {}, showFindings: (ids) => ({ shown: ids?.length || 1 }),
      addPlace: ({ feature, origin, name, status }) => add({ id: `new${list.length + 1}`, name: name || `Area ${list.length + 1}`, feature, origin }, status || "proposed"),
      updatePlace(name, feature, words) { const p = find(name); p.feature = feature; p.edits.push({ change: words }); },
      renamePlace(name, to) { const p = find(name); if (p) p.name = to; },
      removePlace(name) { const i = list.indexOf(find(name)); if (i < 0) return; const [p] = list.splice(i, 1); if (focus === p.id) focus = siteAfterRemoval([...touched].reverse(), list.map((x) => x.id)); },
      loadedFile: () => file, fileUsed() { file = null; },
      offerChoices() {}, askAssetType: async (name) => ({ place: name }),
      personSaid: () => said.join("\n"), personMessages: () => [...said], lastPersonText: () => said.at(-1) || "",
    };
    createCore({ data: core, host, callClaude, model: MODEL });
    const tools = createPlaceTools(host);
    if (PLAYED) { // a scripted model: the case's steps in order, then "ok"
      const steps = [...(PLAYED[c.id] || [])];
      callClaude = async () => { const s = steps.shift() || { text: "ok" }; return s.tools ? { stop_reason: "tool_use", content: [...(s.text ? [{ type: "text", text: s.text }] : []), ...s.tools.map((t, k) => ({ type: "tool_use", id: `t${steps.length}-${k}`, name: t.name, input: t.input }))], usage: {} } : { stop_reason: "end_turn", content: [{ type: "text", text: s.text }], usage: {} }; };
    }
    for (const s of c.sites || []) add(s);
    if (c.current) { focus = c.current; touch(focus); }
    const state = { record: c.run ? runRecord(c.run, list.find((p) => p.id === c.run.site)) : null };
    const fake = fakes(host, c, state);
    // The file's own ids for its features, by label, so a case can say "the North parcel" and code checks the id.
    const fids = Object.fromEntries((file?.features || []).map((f) => [f.label, f.fid]));
    const withFids = (v) => JSON.parse(JSON.stringify(v ?? {}).replace(/\{fid:([^}]+)\}/g, (_, l) => `\\\\b${fids[l] ?? "no-such-feature"}\\\\b`));
    for (const [i, t] of c.turns.entries()) {
      const events = [];
      let step = -1, text = "", error = null;
      tools.newTurn(); said.push(t.say);
      try {
        const runs = state.record ? [...runLines([{ record: state.record, siteName: state.record.tobler_run.site.name }]), ...[offerSummary(state.record.tobler_run, state.record.tobler_run.site.name)].filter(Boolean).map((l) => `- ${l}`)] : [];
        const summary = await analystSummary(ref, { places: list, focus: nameOf(focus), runs, file, waiting: tools.pendingLines().length ? tools.pendingLines() : [], notes: [industryNote(core.profile, core.industries)] });
        const res = await runTurn({
          prompt: conversationPrompt({ skills, loaded, industry: core.profile.id }), messages: buildMessages({ recent: recent.slice(-8), summary, userText: t.say }),
          tools: placeToolDefs(skills), maxRounds: 14, finish: finishTurn(host.screening, { cards: true }), callClaude,
          exec: async (name, input) => (fake[name] ? fake[name](input) : tools.exec(name, input)),
          onEvent: (ev) => {
            if (ev.type === "round") step = ev.round;
            if (ev.type !== "tool") return;
            events.push({ tool: ev.name, input: ev.input, output: ev.output, step, ...(ev.error ? { error: ev.error } : {}) });
            if (ev.name === "load_skill") { const k = core.skills[ev.input?.name]; if (k && !loaded.includes(k)) loaded = [...loaded, k]; }
          },
        });
        text = res.text;
        const next = siteAfterTurn(events, { find, reply: text, sites: () => list.map((p) => ({ id: p.id, names: [p.name, p.alias], ...(/Polygon/.test(p.feature.geometry.type) ? { km2: () => M.areaKm2(p.feature) } : {}) })) }); if (next != null) focus = next;
        touch(focus);
        recent.push({ role: "user", text: t.say }, { role: "assistant", text });
      } catch (e) { error = e.message; }
      const row = { case: c.id, rule: c.rule, rep, turn: i, say: t.say, text, tools: events.map((e) => ({ tool: e.tool, input: e.input, step: e.step, ...(e.error ? { error: e.error } : {}), ...(PLAYED ? { output: e.output } : {}) })), ...(error ? { error } : {}) };
      if (!error && t.expect) Object.assign(row, gradeRule({ expect: withFids(t.expect), events, text }));
      rows.push(row);
    }
    return rows;
  }

  async function runOne(variant) {
    const LABEL = variant ? `${BASE_LABEL}-${variant}` : BASE_LABEL;
    const spend = { in: 0, out: 0, read: 0, write: 0, calls: 0 };
    const call = (a) => callClaude(a, variant, spend);
    const jobs = [];
    for (const c of cases) for (let r = 1; r <= REPEATS; r++) jobs.push([c, r]);
    const rows = []; let next = 0;
    const t0 = Date.now();
    await Promise.all(Array.from({ length: 4 }, async () => { while (next < jobs.length) { const [c, r] = jobs[next++]; rows.push(...await play(c, r, call)); } }));
    const cost = (spend.in * PRICE.in + spend.out * PRICE.out + spend.read * PRICE.read + spend.write * PRICE.write) / 1e6;
    const graded = rows.filter((r) => r.right != null), failed = rows.filter((r) => r.error);
    const of = (a, b) => `${a} of ${b}${b ? ` (${Math.round((100 * a) / b)}%)` : ""}`;
    const rules = [...new Set(cases.map((c) => c.rule))].sort((a, b) => +a.slice(1) - +b.slice(1));
    const L = [`# Rules: ${LABEL}`, "", `Set: ${SET}, ${cases.length} conversations, ${REPEATS} times each. ${MODEL}; ${spend.calls} model calls, $${cost.toFixed(3)}, ${Math.round((Date.now() - t0) / 1000)} s. Prompt sent: ${spend.system?.chars ?? "?"} characters, ${spend.system?.sha ?? "?"}.`, "",
      `Right: ${of(graded.filter((r) => r.right).length, graded.length)}. Turns that failed: ${failed.length}.`, "",
      "| Rule | Right |", "|---|---|",
      ...rules.map((b) => { const rs = graded.filter((r) => r.rule === b); return `| ${b} | ${of(rs.filter((r) => r.right).length, rs.length)} |`; }), ""];
    if (SET === "dev") {
      L.push("## Turn by turn", "", "| Turn | Rule | Said | Right | What didn't hold | For information |", "|---|---|---|---|---|---|");
      for (const c of cases) c.turns.forEach((t, i) => {
        if (!t.expect) return;
        const rs = graded.filter((r) => r.case === c.id && r.turn === i), missed = {}, info = {};
        for (const r of rs) { for (const [k, ok] of Object.entries(r.checks)) if (!ok) missed[k] = (missed[k] || 0) + 1; for (const [k, ok] of Object.entries(r.info)) if (ok) info[k] = (info[k] || 0) + 1; }
        const cell = (o) => Object.entries(o).map(([k, v]) => `${v}: ${k.replace(/\|/g, "¦")}`).join("; ");
        L.push(`| ${c.id}.${i} | ${c.rule} | ${t.say.replace(/\|/g, "¦")} | ${rs.filter((r) => r.right).length}/${rs.length} | ${cell(missed)} | ${cell(info)} |`);
      });
    }
    const out = join(OUT, LABEL);
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "report.md"), L.join("\n") + "\n");
    writeFileSync(join(out, "results.json"), JSON.stringify({ label: LABEL, eval: "rules", set: SET, repeats: REPEATS, ...(variant ? { variant } : {}), cost_usd: +cost.toFixed(4), ms: Date.now() - t0, spend, rows }, null, 1));
    console.log(L.slice(0, 8 + rules.length).join("\n"));
    if (rows.length && failed.length > rows.length / 10) { console.log(failed[0].error); process.exitCode = 1; }
  }
  if (arg("rescore", "")) {
    const saved = JSON.parse(readFileSync(join(OUT, arg("rescore", ""), "results.json"), "utf8")), per = {};
    for (const r of saved.rows) {
      const c = all.find((x) => x.id === r.case), t = c?.turns[r.turn];
      if (!t?.expect || r.error) continue;
      const fids = Object.fromEntries((c.file ? (await loadFile(c.file)).features : []).map((f) => [f.label, f.fid]));
      const expect = JSON.parse(JSON.stringify(t.expect).replace(/\{fid:([^}]+)\}/g, (_, l) => `\\\\b${fids[l] ?? "no-such-feature"}\\\\b`));
      const g = gradeRule({ expect, events: r.tools, text: r.text });
      (per[c.rule] ||= { right: 0, n: 0, turns: {} }).n++; per[c.rule].right += g.right ? 1 : 0;
      const k = `${r.case}.${r.turn}`; (per[c.rule].turns[k] ||= [0, 0])[1]++; per[c.rule].turns[k][0] += g.right ? 1 : 0;
    }
    const tot = Object.values(per).reduce((a, x) => [a[0] + x.right, a[1] + x.n], [0, 0]);
    console.log(`${arg("rescore", "")}: right ${tot[0]} of ${tot[1]}`);
    for (const [b, x] of Object.entries(per).sort((a, c) => +a[0].slice(1) - +c[0].slice(1))) console.log(`${b}\t${x.right} of ${x.n}${SET === "dev" ? `\t${Object.entries(x.turns).map(([k, v]) => `${k} ${v[0]}/${v[1]}`).join("  ")}` : ""}`);
    return;
  }
  let at = 0;
  await Promise.all(Array.from({ length: Math.min(TOGETHER, VARIANTS.length) }, async () => { while (at < VARIANTS.length) await runOne(VARIANTS[at++]); }));
}

export { main };
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
