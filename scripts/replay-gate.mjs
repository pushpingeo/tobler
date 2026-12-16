// The replay gate (plan, next step 1): each site in eval/replay/sites.json screened from its boundary, as a file the
// person brought in, through the same sealed screen as the page (js/ntrrun.js createScreening, with the atlas on).
// No conversation: the gate tests the screen, not place-finding. Each run is scored against the site's expected.json
// (scripts/replay-score.mjs) and the digest's trust checks (scripts/log-checks.mjs); results go to
// <set>/runs/<label>/, and the report is compared with the last gate run (<set>/runs/latest.json). The set is
// tobler-skills' eval/replay/ (private since 5 Dec); the gate's workflow is there too.
//
// node scripts/replay-gate.mjs --label=gate-2026-11-27 [--sites=R1,R5] [--dir=<a replay set>]   (needs ANTHROPIC_API_KEY and ATLAS_MCP_KEY)
// node scripts/replay-gate.mjs --score-only --label=...                     (re-score saved runs, no network)
// node scripts/replay-gate.mjs --offline --label=offline                    (plumbing check: every fetch fails and the
//   model returns an empty result, so every fact should score not_checked or no_check, never missed or found)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import * as R from "../js/reference.js";
import { loadCore, createCore } from "../js/core.js";
import { releaseFromGit } from "./release-of.mjs";
import { withManifest, anthropicBody, PRIVATE_DIR } from "./private-skills.mjs";
import { atlasCall } from "./atlas-client.mjs";
import { atlasLog } from "./atlas-log.mjs";
import { firmsCall } from "./firms-client.mjs";
import { historicMapsCall } from "./historic-maps-client.mjs";
import { CONFIG } from "../js/config.js";
import { encodeRun, slimRun, shareCode } from "../js/share.js";
import { scoreSite, regressions, gateReport, belowThreshold } from "./replay-score.mjs";
import { trustChecks } from "./log-checks.mjs";
import { judgeSite, judgementReport } from "./judgement-score.mjs";

const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : process.argv.includes(`--${k}`) ? true : d; };
const label = String(arg("label", `gate-${new Date().toISOString().slice(0, 10)}`)).replace(/[^\w.-]/g, "-");
// The replay set is private since 5 Dec (Rob): it lives in pushpingeo/tobler-skills under eval/replay/, and the gate
// runs there. --dir= points at another set (the held-back sites).
const DIR = String(arg("dir", `${PRIVATE_DIR}/eval/replay`)).replace(/\/$/, "");
if (!existsSync(`${DIR}/sites.json`)) { console.log(`No replay set at ${DIR}: check out pushpingeo/tobler-skills at worker/private (or set TOBLER_SKILLS_DIR), or pass --dir=.`); process.exit(1); }
const OUT = `${DIR}/runs/${label}`;
const all = JSON.parse(readFileSync(`${DIR}/sites.json`, "utf8")).sites;
const pick = arg("sites") ? String(arg("sites")).split(",").map((s) => s.trim().toUpperCase()) : null;
const sites = pick ? all.filter((s) => pick.includes(String(s.id).toUpperCase())) : all;
// --report-only (Rob, 13 Dec: the country gates): the report and scores are written and the baseline set as usual,
// but the exit code is always 0, so a country's gate never fails a push until Rob has seen its baseline.
const reportOnly = !!arg("report-only");
const scoreOnly = !!arg("score-only");
const offline = !!arg("offline");
mkdirSync(OUT, { recursive: true });
// Which commits were gated (H6 step 4, 14 Dec): release.yml refuses a release unless a gate ran on the commits it tags,
// or on earlier ones with nothing that can change an answer between (scripts/release-gate.mjs).
if (!scoreOnly) {
  const head = (cwd) => { try { return execFileSync("git", ["rev-parse", "HEAD"], { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return null; } };
  const clean = (cwd) => { try { return !execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], { cwd, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return false; } };
  const root = new URL("..", import.meta.url).pathname;
  writeFileSync(`${OUT}/commits.json`, JSON.stringify({ tobler: head(root), tobler_clean: clean(root), skills: head(PRIVATE_DIR), skills_clean: clean(PRIVATE_DIR),
    sites: pick || "all", offline, report_only: reportOnly }, null, 1) + "\n");
}

const UA = { "User-Agent": "tobler-replay-gate/1.0 (+https://github.com/pushpingeo/tobler)" };
// The checkout's release, written into every run record (H6, 14 Dec).
const RELEASE = releaseFromGit();
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const model = CONFIG.model;
let spend = { input: 0, output: 0 };
// Each model call's time and size, per site (9 Dec: the judgement's speed trial). Saved beside the run; scores ignore it.
let modelCalls = [];

async function callClaude({ prompt, messages, tools, maxTokens }) {
  if (offline) return { content: [{ type: "text", text: "Offline.\n```json\n{\"decision\":\"\",\"decision_why\":\"\",\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```" }], usage: { input_tokens: 0, output_tokens: 0 }, stop_reason: "end_turn" };
  for (let attempt = 0; attempt < 4; attempt++) {
    const t0 = Date.now();
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(await anthropicBody({ prompt, messages, tools, maxTokens }, { model })),
    });
    if (r.ok) {
      const j = await r.json(); spend.input += j.usage?.input_tokens || 0; spend.output += j.usage?.output_tokens || 0;
      const chars = (t) => (j.content || []).filter((b) => b.type === t).reduce((n, b) => n + String(b.text ?? b.thinking ?? "").length, 0);
      modelCalls.push({ ms: Date.now() - t0, tokens_in: j.usage?.input_tokens, tokens_out: j.usage?.output_tokens, stop: j.stop_reason, text_chars: chars("text"), thinking_blocks: (j.content || []).filter((b) => /thinking/.test(b.type)).length });
      return j;
    }
    if (r.status === 429 || r.status >= 500) { await new Promise((ok) => setTimeout(ok, 5000 * (attempt + 1))); continue; }
    throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
  throw new Error("API kept failing");
}

// The EPSG registry, read directly (as scripts/gigs-check.mjs does), for the presentation CRS. Remembered per run.
const epsgSeen = new Map();
function epsgCall({ path, query = {} }) {
  const q = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
  const key = `${path}?${q}`;
  if (!epsgSeen.has(key)) epsgSeen.set(key, (async () => {
    const r = await fetch(`https://apps.epsg.org/api/v1/${path}/${q.size ? `?${q}` : ""}`, { headers: { accept: "application/json", ...UA } });
    if (!r.ok) throw new Error(`EPSG answered ${r.status}`);
    const t = await r.text();
    try { return JSON.parse(t); } catch { return t; }
  })().catch((e) => { epsgSeen.delete(key); throw e; }));
  return epsgSeen.get(key);
}

// The skills' manifest comes from the private repo (B3), as the page gets it from tobler-api.
const readCore = await withManifest(async (path, kind) => (kind === "text" ? readFileSync(path, "utf8") : json(path)));

// One screen, as the page runs it. Returns the run record and the log events the trust checks read.
async function screenSite(site) {
  const ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
  // The core (js/core.js), read fresh for each site so no run can leave anything behind for the next.
  const data = await loadCore(readCore, { industry: process.env.INDUSTRY });
  const fc = json(`${DIR}/${site.id}/site.geojson`);
  const place = { id: `replay-${site.id}`, name: site.name, alias: "Area 1", feature: { type: "Feature", properties: {}, geometry: fc.features[0].geometry },
    origin: { method: "file", file: "site.geojson", note: "replay gate" }, status: "accepted", edits: [] };
  const list = [place];
  const events = [];
  let record = null;
  const host = {
    ref, headers: UA, list, epsg: offline ? null : epsgCall, release: RELEASE,
    firms: process.env.FIRMS_MAP_KEY ? firmsCall : null,
    historicMaps: offline ? null : process.env.HISTORICAL_MAPS_API_KEY ? historicMapsCall : null,
    transformationChoice: () => "choose", esriLicence: () => false, nonCommercial: () => false,
    fetchFn: offline ? async () => { throw new Error("offline"); } : (url, opts = {}) => fetch(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) } }),
    atlas: offline ? async () => { throw new Error("offline"); } : process.env.ATLAS_MCP_KEY ? (tool, args) => atlasCall(tool, args) : null,
    places: () => list, findPlace: (n) => list.find((p) => p.name.toLowerCase() === String(n).toLowerCase()),
    addFindings() {}, showFindings: () => ({ shown: 0 }), clearFindings() {},
    personSaid: () => `Screen ${site.name}`, lastPersonText: () => `Screen ${site.name}`,
  };
  // --atlas-log (invariant 15, phase 4's measure): every request a run makes to the atlas, by route, saved beside the
  // run as <site>.atlas.json. Measuring only: nothing is refused.
  const alog = arg("atlas-log") ? atlasLog() : null;
  let restoreFetch = null;
  if (alog) { host.atlas = alog.wrapAtlas(host.atlas); const f = globalThis.fetch; globalThis.fetch = alog.wrapFetch(f); restoreFetch = () => { globalThis.fetch = f; }; }
  createCore({
    data, host, callClaude, model,
    onEvent: (ev) => { if (ev.type === "tool") events.push({ screen_tool: ev.name, input: ev.input, ms: ev.ms, ...(ev.error ? { error: ev.error } : { output: ev.output }) }); },
    onRun: (rec) => { record = rec; },
  });
  const t0 = Date.now();
  let head;
  try { head = await host.screening.screen(site.inputs, place); } finally { restoreFetch?.(); }
  const ms = Date.now() - t0;
  if (alog) writeFileSync(`${OUT}/${site.id}.atlas.json`, JSON.stringify({ summary: alog.summarise(), entries: alog.entries }, null, 1));
  const r = record.tobler_run;
  // The same compact screen result the page logs (js/workspace.js), so the digest's checks read it unchanged.
  events.unshift({ tool: "screen_site", input: site.inputs, ms, output: head });
  events.push({ screen_result: { run: r.id, flags: r.flags.map((f) => ({ risk: f.risk, theme: f.theme, ...(f.relevance ? { relevance: f.relevance.class } : { confidence: f.confidence }), nearest_km: f.nearest_km, evidence: f.evidence.map((e) => `${e.name} ${e.distance_km} km${e.traced ? "" : " (not traced)"}`) })),
    checked: r.checked.map((c) => `${c.dataset}: ${c.result}${c.count ? ` ${c.count}` : ""}${c.why ? ` (${c.why})` : ""}`), gaps: r.data_gaps } });
  return { record, events, ms };
}

// Saved runs keep the run record without feature geometry (the map's shapes aren't needed to score, and Whitelee's
// would be megabytes); the site's own outline is in site.geojson.
const slim = (rec) => ({ ...rec, features: rec.features.map((f) => ({ type: "Feature", geometry: null, properties: f.properties })) });

const scores = [], sessions = [], failed = [];
for (const site of sites) {
  const path = `${OUT}/${site.id}.json`;
  try {
    let saved;
    if (scoreOnly) {
      if (!existsSync(path)) { failed.push(`${site.id} (no saved run)`); continue; }
      saved = json(path);
    } else {
      console.log(`== ${site.id} ${site.name}`);
      modelCalls = [];
      const { record, events, ms } = await screenSite(site);
      // The share link's length, measured before the geometry is dropped (step 6: Rob asked how long a real link is).
      // first: the link at the page's first simplification; final: what Copy link would give (it simplifies harder past
      // the open limit). A failure here never stops the gate.
      let link = null;
      try {
        const first = (await encodeRun(slimRun(record))).length, s = await shareCode(record);
        const flags = record.tobler_run.flags.map((f) => ({ theme: f.theme, fids: (f.fids || []).length }));
        link = { first, final: s.chars, long: s.long, tooLong: s.tooLong, flags };
        console.log(`   share link: ${first} characters (${s.chars} as copied${s.long ? ", long to paste" : ""}${s.tooLong ? ", too long" : ""})`);
      } catch (e) { link = { error: String(e.message || e).slice(0, 160) }; }
      saved = { site: site.id, ms, model, model_calls: modelCalls, record: slim(record), events, link };
      writeFileSync(path, JSON.stringify(saved));
      console.log(`   model: ${modelCalls.map((c) => `${(c.ms / 1000).toFixed(1)} s, ${c.tokens_out} out (${c.text_chars} chars of text, ${c.stop})`).join("; ")}`);
      console.log(`   ${record.tobler_run.id}: ${(ms / 1000).toFixed(0)} s, ${record.tobler_run.flags.length} flags, ${record.features.filter((f) => f.properties.role === "evidence").length} evidence features`);
      const pc = record.tobler_run.presentation_crs;
      console.log(`   presentation CRS: ${pc?.code ? `${pc.name} (EPSG:${pc.code})${pc.operation?.code ? ` by EPSG:${pc.operation.code}, ${pc.operation.accuracy_m} m` : ""}${pc.fallback_from ? `; not ${pc.fallback_from.name}: ${pc.fallback_from.reason}` : ""}` : `none (${pc?.why})`}`);
    }
    scores.push(scoreSite(json(`${DIR}/${site.id}/expected.json`), saved.record));
    sessions.push({ turns: [{ log: { user: `Screen ${site.name}`, reply: "", events: saved.events } }] });
  } catch (e) {
    failed.push(`${site.id} (${String(e.message || e).slice(0, 160)})`);
    console.log(`   FAILED: ${e.message}`);
  }
}

const latestPath = `${DIR}/runs/latest.json`;
const latest = existsSync(latestPath) ? json(latestPath) : null;
const before = latest && latest.label !== label && existsSync(`${DIR}/runs/${latest.label}/scores.json`) ? json(`${DIR}/runs/${latest.label}/scores.json`) : null;
const regressed = regressions(scores, before);
const trust = trustChecks(sessions);
const report = gateReport(scores, { label: `${label}${before ? ` (against ${latest.label})` : " (first run: sets the baseline)"}${reportOnly ? ", report only: never fails" : ""}`, trust, regressed, failed });
writeFileSync(`${OUT}/scores.json`, JSON.stringify(scores, null, 1));
writeFileSync(`${OUT}/report.md`, report);
// The judgement score (29 Nov): what the analyst's one call did with the checks. Reported beside the gate; it never fails it.
try {
  const judged = scores.map((s) => judgeSite(s.id, json(`${OUT}/${s.id}.json`).record, s.rows));
  writeFileSync(`${OUT}/judgement.json`, JSON.stringify({ label, sites: judged }, null, 1));
  writeFileSync(`${OUT}/judgement.md`, judgementReport(judged, { label }));
} catch (e) { console.log(`Judgement score not written: ${e.message}`); }
// A complete run becomes the baseline for the next; a partial or failed one doesn't.
if (!failed.length && !pick && !offline) writeFileSync(latestPath, JSON.stringify({ label, at: new Date().toISOString(), model }, null, 1) + "\n");
console.log(`\n${report}`);
if (!scoreOnly) console.log(`Tokens: ${spend.input} in, ${spend.output} out`);
// The gate fails on a regression, a site that didn't run, or a must fact with a check not surfaced (the threshold), so
// the Action shows red.
process.exitCode = !reportOnly && (regressed.length || failed.length || belowThreshold(scores).length) ? 1 : 0;
