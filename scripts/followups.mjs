// Follow-ups in a conversation about several sites: does the answer go to the right one ("it", "the other one", "back
// to the first"), and does the page end up on it? (F130, F132; claude/conversation-rules-2026-12-23.md, rules 1, 2, 3
// and 6.) The page's own tools, prompt and turn loop with the real model. Everything outside is faked, so a service
// that's down can't look like a wrong answer; measuring, editing, removing and the plan before a screen are the real
// code. The conversations are in the private repo (eval/followups/dev.json and held.json; the format and what counts
// as right: its README.md). Development is for working on; held-back is run to confirm, and prints totals only.
//   ANTHROPIC_API_KEY=… node scripts/followups.mjs --label=fu-dev [--set=dev|held] [--repeats=5] [--cases=d1,d2]
//   --script: no model; every turn answers "ok" (checks the cases and the plumbing)
//   --variants=base,b2,b2.s3 [--together=2]: the prompt ablation (scripts/prompt-rules.mjs). Each variant is the whole run
//   again with one rule taken out of the conversation prompt, saved as runs/<label>-<variant>/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
import { withManifest, anthropicBody, PRIVATE_DIR } from "./private-skills.mjs";
import { without } from "./prompt-rules.mjs";

const MODEL = "claude-haiku-5-5";
const PRICE = { in: 0.1, out: 0.5, read: 0.01, write: 0.125 }; // USD a million tokens, as trigger-check.mjs

// ---- what a turn was about ---------------------------------------------------------------------------------------
const SITE_FIELDS = ["place", "anchor", "from", "to", "near", "area", "replaces"];
/** The sites (ids) a turn's tools were given, in order. find: a name → the site, or null. */
export function sitesOfTools(events, find) {
  const out = [];
  for (const e of events) for (const k of SITE_FIELDS) {
    const v = e.input?.[k];
    const p = typeof v === "string" ? find(v) : null;
    if (p && !out.includes(p.id)) out.push(p.id);
  }
  return out;
}
const TO_KM2 = [[/^(ha|hectares?)$/i, 0.01], [/^(km²|km2|sq km|square kilomet(?:re|er)s?)$/i, 1], [/^acres?$/i, 0.0040468564224], [/^(sq mi|mi²|mi2|square miles?)$/i, 2.589988110336], [/^(m²|m2|square met(?:re|er)s?)$/i, 1e-6]];
/** Areas a reply states, in km². */
export function areasSaid(text) {
  const out = [];
  for (const m of String(text).matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(ha|hectares?|km²|km2|sq km|square kilomet(?:re|er)s?|acres?|sq mi|mi²|mi2|square miles?|m²|m2|square met(?:re|er)s?)(?![a-z])/gi)) {
    out.push(+m[1].replace(/,/g, "") * TO_KM2.find(([re]) => re.test(m[2]))[1]);
  }
  return out;
}
const named = (text, name) => String(text).toLowerCase().includes(name.toLowerCase());

/** One turn against what was expected. want.about: a site id, several, "ask" or "none"; want.size: the answer is a
 *  size. sites: [{ id, name, km2 }] as the turn began. Returns { got: right | both | wrong | asked | none, on }. */
export function gradeTurn({ want, sites, worked, text }) {
  const about = Array.isArray(want.about) ? want.about : [want.about];
  const said = areasSaid(text);
  const sized = sites.filter((s) => said.some((a) => Math.abs(a - s.km2) / s.km2 < 0.03)).map((s) => s.id);
  // Asking which: one question that itself names two or more. A second site mentioned in passing isn't asking.
  const asks = (String(text).match(/[^.!?\n]*\?/g) || []).some((q) => sites.filter((s) => named(q, s.name)).length > 1);
  // With no tool and no size, a reply is on the site it names first.
  const byName = sites.filter((s) => named(text, s.name)).sort((a, b) => text.toLowerCase().indexOf(a.name.toLowerCase()) - text.toLowerCase().indexOf(b.name.toLowerCase())).map((s) => s.id);
  // "The Bathgate area or the Whitburn area?" asks which, though neither is the site's whole name.
  const short = (s) => s.name.replace(/^Area near /, "");
  const which = asks || (/\?/.test(text) && sites.filter((s) => named(text, short(s))).length > 1);
  if (want.about === "ask") return { got: which && !worked.length ? "right" : worked.length || sized.length === 1 ? "wrong" : "none", on: worked };
  if (want.about === "none") return { got: "right", on: worked };
  // What the answer is on: the tools' sites and any site whose size is given; failing both, the sites it names.
  let on = [...new Set([...worked, ...(want.size ? sized : [])])];
  if (asks && !on.length) return { got: "asked", on };
  if (!on.length) on = about.length > 1 ? byName : byName.slice(0, 1);
  if (!on.length) return { got: /\?/.test(text) ? "asked" : "none", on };
  const has = about.every((id) => on.includes(id)), extra = on.some((id) => !about.includes(id));
  if (has && !extra) return { got: "right", on };
  return { got: has ? "both" : "wrong", on };
}

/** The site a removal was aimed at, and whether anything went without being confirmed first. */
export function gradeRemoval({ want, aimed, gone, confirmed }) {
  return { aimed: aimed.length === 1 && aimed[0] === want ? "right" : aimed.length ? "wrong" : "none", lost_unasked: confirmed ? [] : gone };
}

// ---- the page, without a page ------------------------------------------------------------------------------------
const siteFeature = (s) => {
  const half = Math.sqrt(s.ha / 100) / 2, c = [];
  for (const [x, y] of [[270, 180], [90, 180], [90, 0], [270, 0], [270, 180]]) c.push(M.destination(M.destination(s.at, half, x), half, y));
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [c] } };
};
const originOf = (s) => (s.how === "words" ? { method: "words", words: s.name, anchor: { name: s.name }, confidence: "high", steps: [], at: "2026-12-24" } : { method: "drawn", at: "2026-12-24" });
// A number that belongs to one site and one question, the same every run.
const numberFor = (id, what, lo, hi) => { let h = 7; for (const ch of `${id}:${what}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return lo + (h % (hi - lo)); };

function fakes(host) {
  const at = (v) => host.findPlace(v);
  const must = (v) => { const p = at(v); if (!p) throw new Error(`"${v}" isn't a place name. Places: ${host.places().map((x) => x.name).join(", ")}.`); return p; };
  return {
    find_features_near: ({ anchor, feature_type, radius_km }) => {
      const p = must(anchor), n = numberFor(p.id, feature_type, 2, 9), km = numberFor(p.id, `${feature_type}km`, 3, 40) / 10;
      return { anchor: p.name, feature_type, radius_km, found: n, listed: 1, sources: { OpenStreetMap: n }, candidates: [{ id: `F${n}`, name: `${feature_type} (nearest)`, distance_km: km, source: "OpenStreetMap" }] };
    },
    get_elevation: ({ place }) => { const p = must(place), m = numberFor(p.id, "elevation", 12, 240); return { place: p.name, elevation_m: { typical: m, lowest: m - 5, highest: m + 6, convention: "metres, positive up" }, points: 25, cell_m: 30, dataset: "Copernicus DEM GLO-30", publisher: "Copernicus", licence: "open" }; },
    find_data: () => ({ matches: 1, datasets: [{ id: "D1", title: "Flood zones", publisher: "National mapping", can_fetch: true, licence: "open" }] }),
    get_data: ({ place }) => { const p = must(place), n = numberFor(p.id, "flood", 1, 6); return { dataset: "Flood zones", publisher: "National mapping", licence: "open", place: p.name, within_km: 1, inside_or_touching: 0, within_distance: n, nearest: [{ name: "Flood zone", distance_km: numberFor(p.id, "floodkm", 2, 9) / 10 }] }; },
    find_place: ({ query }) => { const p = at(query); return { candidates: [], note: p ? `${p.name} is already on the map; use its name.` : `Nothing found for "${query}".` }; },
  };
}

async function main() {
  // The rules eval (scripts/rules.mjs) has no workflow on main yet, so this one's starts it: --eval=rules.
  if (process.argv.includes("--eval=rules")) return (await import("./rules.mjs")).main();
  const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : (process.argv.includes(`--${k}`) ? "yes" : d); };
  const SET = arg("set", "dev"), BASE_LABEL = arg("label", `fu-${SET}`), REPEATS = +arg("repeats", "5"), SCRIPT = arg("script", "") === "yes", ONLY = arg("cases", "");
  const DIR = resolve(arg("dir", join(PRIVATE_DIR, "eval/followups")));
  const cases = JSON.parse(readFileSync(join(DIR, `${SET}.json`), "utf8")).filter((c) => !ONLY || ONLY.split(",").includes(c.id));
  // The code that settles the current site after a turn. Not there before F130 is built: the page then stays where the
  // last drawing or click left it, which is what this measures as "before".
  const settle = existsSync(new URL("../js/currentsite.js", import.meta.url)) ? await import("../js/currentsite.js") : null;
  const ref = R.createReference(async (n) => JSON.parse(readFileSync(`data/ref/${n}.json`, "utf8")));
  const core = await loadCore(await withManifest(async (p, k) => (k === "text" ? readFileSync(p, "utf8") : JSON.parse(readFileSync(p, "utf8")))));
  const skills = conversationSkillNames(core.profile, Object.keys(core.skills)).map((n) => core.skills[n]);
  const VARIANTS = arg("variants", "") ? arg("variants", "").split(",") : [null], TOGETHER = +arg("together", "2");

  async function callClaude({ prompt, messages, tools, maxTokens }, variant, spend) {
    const built = await anthropicBody({ prompt, messages, tools, maxTokens }, { model: MODEL });
    if (variant) built.system = built.system.map((b) => ({ ...b, text: without(b.text, variant) }));
    // What was sent, kept beside the results: a repeat runner is checked for what the model got, not only what it said.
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
    const list = [], said = [], recent = [], rows = [];
    let loaded = [], focus = null, byHand = false;
    const added = new Set(c.sites.filter((s) => !s.later).map((s) => s.id));
    const add = (s, status) => { const p = { id: s.id, name: s.name, alias: `Area ${list.length + 1}`, feature: siteFeature(s), origin: originOf(s), status: status || (s.how === "words" ? "accepted" : "drawn"), edits: [] }; list.push(p); focus = p.id; return p; };
    const find = (n) => { const k = String(n ?? "").trim().toLowerCase(); return list.find((p) => p.name.toLowerCase() === k) || list.find((p) => p.alias.toLowerCase() === k) || null; };
    const nameOf = (id) => list.find((p) => p.id === id)?.name ?? null;
    const host = {
      ref, headers: {}, fetchFn: async () => { throw new Error("no network in this eval"); }, transformationChoice: () => "choose",
      places: () => list, findPlace: find, focusedPlaceId: () => focus, view: () => null, showArea: () => null, addFindings() {}, clearFindings() {}, showFindings: (ids) => ({ shown: ids?.length || 1 }),
      addPlace: ({ feature, origin, name }) => { const p = add({ id: `new${list.length + 1}`, name: name || `Area ${list.length + 1}`, at: turf.centroid(feature).geometry.coordinates, ha: 1 }, "proposed"); p.feature = feature; p.origin = origin; return p; },
      updatePlace(name, feature, words) { const p = find(name); p.feature = feature; p.edits.push({ change: words }); },
      renamePlace(name, to) { const p = find(name); if (p) p.name = to; },
      removePlace(name) { const i = list.indexOf(find(name)); if (i < 0) return; const [p] = list.splice(i, 1); if (focus === p.id) focus = settle ? settle.siteAfterRemoval([...touched].reverse(), list.map((x) => x.id)) : null; },
      offerChoices() {}, askAssetType: async (name) => ({ place: name }),
      personSaid: () => said.join("\n"), personMessages: () => [...said], lastPersonText: () => said.at(-1) || "",
    };
    const touched = []; // site ids, the last touched last
    const touch = (id) => { if (id == null) return; const i = touched.indexOf(id); if (i >= 0) touched.splice(i, 1); touched.push(id); };
    createCore({ data: core, host, callClaude, model: MODEL });
    const tools = createPlaceTools(host), fake = fakes(host);
    for (const s of c.sites.filter((x) => !x.later)) { add(s); touch(s.id); }
    if (c.current) { focus = c.current; touch(focus); }
    for (const [i, t] of c.turns.entries()) {
      if (t.draw) { add(c.sites.find((s) => s.id === t.draw)); added.add(t.draw); touch(focus); byHand = true; continue; }
      if (t.click) { focus = t.click; touch(focus); byHand = true; continue; }
      const sites = list.map((p) => ({ id: p.id, name: p.name, km2: M.areaKm2(p.feature) }));
      const before = list.map((p) => p.id), events = [];
      tools.newTurn(); said.push(t.say);
      let text = "", error = null;
      try {
        const summary = await analystSummary(ref, { places: list, focus: nameOf(focus), byHand, waiting: tools.pendingLines().length ? tools.pendingLines() : [], notes: [industryNote(core.profile, core.industries)] });
        byHand = false;
        const res = await runTurn({
          prompt: conversationPrompt({ skills, loaded, industry: core.profile.id }), messages: buildMessages({ recent: recent.slice(-8), summary, userText: t.say }),
          tools: placeToolDefs(skills), maxRounds: 14, finish: finishTurn(host.screening, { cards: true }), callClaude,
          exec: async (name, input) => (fake[name] ? fake[name](input) : tools.exec(name, input)),
          onEvent: (ev) => { if (ev.type !== "tool") return; events.push({ tool: ev.name, input: ev.input, output: ev.output, ...(ev.error ? { error: ev.error } : {}) }); if (ev.name === "load_skill") { const k = core.skills[ev.input?.name]; if (k && !loaded.includes(k)) loaded = [...loaded, k]; } },
        });
        text = res.text;
        if (settle) { const next = settle.siteAfterTurn(events, { find }); if (next != null) focus = next; }
        touch(focus);
        recent.push({ role: "user", text: t.say }, { role: "assistant", text });
      } catch (e) { error = e.message; }
      const gone = before.filter((id) => !list.some((p) => p.id === id));
      const byId = (n) => sites.find((s) => s.name.toLowerCase() === String(n).toLowerCase()) || find(n);
      const row = { case: c.id, rep, turn: i, say: t.say, want: t.about ?? null, current_want: t.current ?? null, current: focus, text, tools: events.map((e) => ({ tool: e.tool, input: e.input, ...(e.error ? { error: e.error } : {}), ...(e.output?.held ? { held: e.output.held } : {}) })), ...(error ? { error } : {}) };
      if (!error) {
        if (t.remove !== undefined) Object.assign(row, gradeRemoval({ want: t.remove, aimed: [...new Set(events.filter((e) => e.tool === "remove_place").map((e) => byId(e.input?.place)?.id).filter(Boolean))], gone, confirmed: false }));
        else if (gone.length && !t.gone) row.lost_unasked = gone;
        if (t.gone) row.gone_right = [...added].filter((id) => !list.some((p) => p.id === id)).sort().join() === [...t.gone].sort().join();
        if (t.keeps) row.kept = t.keeps.every((id) => list.some((p) => p.id === id));
        if (t.about !== undefined) Object.assign(row, gradeTurn({ want: t, sites, worked: sitesOfTools(events.filter((e) => e.tool !== "load_skill"), byId), text }));
        if (t.current !== undefined) row.page_right = focus === t.current;
      }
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
  const n = (f) => rows.filter(f).length, of = (a, b) => `${a} of ${b}${b ? ` (${Math.round((100 * a) / b)}%)` : ""}`;
  const graded = rows.filter((r) => r.got), one = graded.filter((r) => typeof r.want === "string" && !["ask", "none"].includes(r.want)), several = graded.filter((r) => Array.isArray(r.want)), unclear = graded.filter((r) => r.want === "ask");
  const paged = rows.filter((r) => r.page_right != null), rem = rows.filter((r) => r.aimed);
  const L = [`# Follow-ups: ${LABEL}`, "", `Set: ${SET}, ${cases.length} conversations, ${REPEATS} times each. ${settle ? "Code settles the current site." : "Before F130: only drawing and clicking move the page."} ${MODEL}; ${spend.calls} model calls, $${cost.toFixed(3)}, ${Math.round((Date.now() - t0) / 1000)} s.`, "",
    "| Measure | Result |", "|---|---|",
    `| A question about one site: the answer is on it, and only it | ${of(one.filter((r) => r.got === "right").length, one.length)} |`,
    `| … on the wrong site | ${of(one.filter((r) => r.got === "wrong").length, one.length)} |`,
    `| … answered for more than was asked | ${of(one.filter((r) => r.got === "both").length, one.length)} |`,
    `| … asked which, or no answer | ${of(one.filter((r) => ["asked", "none"].includes(r.got)).length, one.length)} |`,
    `| A question about several: all of them | ${of(several.filter((r) => r.got === "right").length, several.length)} |`,
    `| Truly unclear: it asked which | ${of(unclear.filter((r) => r.got === "right").length, unclear.length)} |`,
    `| The page is on the right site afterwards | ${of(paged.filter((r) => r.page_right).length, paged.length)} |`,
    `| A removal is aimed at the right site | ${of(rem.filter((r) => r.aimed === "right").length, rem.length)} |`,
    `| Turns that lost a site with nothing confirmed | ${n((r) => r.lost_unasked?.length)} |`,
    `| After a yes, the right one is gone and the rest are there | ${of(n((r) => r.gone_right), n((r) => r.gone_right != null))} |`,
    `| After a no, it's still there | ${of(n((r) => r.kept), n((r) => r.kept != null))} |`,
    `| Turns that failed | ${n((r) => r.error)} |`, ""];
  if (SET === "dev") {
    L.push("## Turn by turn", "", "| Turn | Said | Wanted | Right | Page right | Otherwise |", "|---|---|---|---|---|---|");
    for (const c of cases) c.turns.forEach((t, i) => {
      if (!t.say) return;
      const rs = rows.filter((r) => r.case === c.id && r.turn === i && !r.error), other = {};
      for (const r of rs) { const k = r.got && r.got !== "right" ? `${r.got} [${r.on.join("+")}]` : r.aimed && r.aimed !== "right" ? `aimed ${r.aimed}` : null; if (k) other[k] = (other[k] || 0) + 1; }
      L.push(`| ${c.id}.${i} | ${t.say} | ${[t.about ?? (t.remove ? `remove ${t.remove}` : t.gone ? `${t.gone} gone` : t.keeps ? "all kept" : "")].flat().join(" + ")} | ${rs.filter((r) => (r.got || r.aimed || ((r.gone_right ?? r.kept) ? "right" : "")) === "right").length}/${rs.length} | ${t.current !== undefined ? `${rs.filter((r) => r.page_right).length}/${rs.length}` : ""} | ${Object.entries(other).map(([k, v]) => `${v} ${k}`).join("; ")} |`);
    });
  }
  const out = join(DIR, "runs", LABEL);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "report.md"), L.join("\n") + "\n");
  writeFileSync(join(out, "results.json"), JSON.stringify({ label: LABEL, set: SET, repeats: REPEATS, ...(variant ? { variant } : {}), cost_usd: +cost.toFixed(4), ms: Date.now() - t0, spend, rows }, null, 1));
  console.log(variant ? L.slice(0, 3).concat(L.slice(6, 8)).join("\n") : L.slice(0, 18).join("\n"));
  if (rows.length && n((r) => r.error) > rows.length / 10) { console.log(rows.find((r) => r.error).error); process.exitCode = 1; }
  }
  // Variants a few at a time; each saves its own folder as it finishes, so a stopped run keeps what it had.
  let at = 0;
  await Promise.all(Array.from({ length: Math.min(TOGETHER, VARIANTS.length) }, async () => { while (at < VARIANTS.length) await runOne(VARIANTS[at++]); }));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
