// The desk study's test runner (V7, 22 Dec 2026): the contamination desk study on each site of tobler-skills'
// eval/desk-study/, from its outline, through the same sealed study as the page (js/run/session.js `study`), scored
// against a consultant's published report (scripts/desk-score.mjs). Private: the workflow is in tobler-skills.
//
// node scripts/desk-gate.mjs --label=desk-2026-12-22 [--sites=dev-1,dev-2]   (needs ANTHROPIC_API_KEY)
// node scripts/desk-gate.mjs --set=held-back --label=...                     (totals only in the report and the log)
// node scripts/desk-gate.mjs --score-only --label=...   |   --offline --label=offline
// node scripts/desk-gate.mjs --repeat=20 [--effort=default,high] --label=...   each site read once, judged 20 times at each
//   effort (scripts/desk-repeat.mjs); writes repeat.md and, a site each, the message sent and every judgement. Not scored.
//
// The site's name is never given: a site called after its old works would hand over the main past use. The host is the replay gate's,
// written again here (scripts/replay-gate.mjs `screenSite`): a change to one belongs in the other.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import * as R from "../js/reference.js";
import { loadCore, createCore } from "../js/core.js";
import { releaseFromGit } from "./release-of.mjs";
import { withManifest, anthropicBody, PRIVATE_DIR } from "./private-skills.mjs";
import { atlasCall } from "./atlas-client.mjs";
import { historicMapsCall } from "./historic-maps-client.mjs";
import { CONFIG } from "../js/config.js";
import { scoreDesk, deskReport, totals } from "./desk-score.mjs";
import { pool, judgementOf, repeatReport } from "./desk-repeat.mjs";
import { judge, settleRecord, SCREEN_MAX_TOKENS } from "../js/ntrrun.js";
import { WORKFLOWS } from "../js/workflows/index.js";

const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : process.argv.includes(`--${k}`) ? true : d; };
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const label = String(arg("label", `desk-${new Date().toISOString().slice(0, 10)}`)).replace(/[^\w.-]/g, "-");
const DIR = String(arg("dir", `${PRIVATE_DIR}/eval/desk-study`)).replace(/\/$/, ""), OUT = `${DIR}/runs/${label}`;
const set = String(arg("set", "dev")), blind = set !== "dev", offline = !!arg("offline"), scoreOnly = !!arg("score-only");
const pick = arg("sites") ? String(arg("sites")).split(",").map((s) => s.trim()) : null;
const all = json(`${DIR}/sites.json`).sites;
if (pick && !blind && pick.some((p) => all.find((s) => s.id === p)?.set !== "dev")) { console.log("Those aren't all development sites: use --set=held-back."); process.exit(1); }
const sites = all.filter((s) => s.set === set && (!pick || pick.includes(s.id)));
mkdirSync(OUT, { recursive: true });
const UA = { "User-Agent": "tobler-desk-gate/1.0 (+https://github.com/pushpingeo/tobler)" };
const model = CONFIG.model, RELEASE = releaseFromGit();
const repeat = Math.max(0, Math.floor(Number(arg("repeat", 0)) || 0)), efforts = String(arg("effort", "default")).split(",").map((x) => x.trim());
if (efforts.some((e) => !["default", "low", "medium", "high"].includes(e)) || (!repeat && efforts.length > 1)) { console.log("--effort is default, low, medium or high; several only with --repeat."); process.exit(1); }
if (repeat && blind) { console.log("The held-back sites are run once, not repeated."); process.exit(1); }

// A caller that keeps its own calls, so studies can run side by side. effort: sent only when it isn't the default.
const caller = (kept, effort = "default") => async function callClaude({ prompt, messages, tools, maxTokens }) {
  if (offline) return { content: [{ type: "text", text: "Offline.\n```json\n{\"decision\":\"insufficient evidence\",\"decision_why\":\"\",\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```" }], usage: { input_tokens: 0, output_tokens: 0 }, stop_reason: "end_turn" };
  for (let attempt = 0; attempt < 4; attempt++) {
    const t0 = Date.now();
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ ...(await anthropicBody({ prompt, messages, tools, maxTokens }, { model })), ...(effort === "default" ? {} : { output_config: { effort } }) }) });
    if (r.ok) { const j = await r.json(); kept.push({ ms: Date.now() - t0, tokens_in: j.usage?.input_tokens, tokens_out: j.usage?.output_tokens, stop: j.stop_reason, message: messages, reply: (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("") }); return j; }
    if (r.status === 429 || r.status >= 500) { await new Promise((ok) => setTimeout(ok, 5000 * (attempt + 1))); continue; }
    throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
  throw new Error("API kept failing");
};
const epsgSeen = new Map();
function epsgCall({ path, query = {} }) {
  const q = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])), key = `${path}?${q}`;
  if (!epsgSeen.has(key)) epsgSeen.set(key, (async () => {
    const r = await fetch(`https://apps.epsg.org/api/v1/${path}/${q.size ? `?${q}` : ""}`, { headers: { accept: "application/json", ...UA } });
    if (!r.ok) throw new Error(`EPSG answered ${r.status}`);
    const t = await r.text(); try { return JSON.parse(t); } catch { return t; }
  })().catch((e) => { epsgSeen.delete(key); throw e; }));
  return epsgSeen.get(key);
}
const readCore = await withManifest(async (path, kind) => (kind === "text" ? readFileSync(path, "utf8") : json(path)));

// calls: where this study's model calls are kept. call: another way to answer them (a repeat reads a site without asking).
async function study(site, calls, { effort, call } = {}) {
  const data = await loadCore(readCore, {}), ref = R.createReference(async (n) => json(`data/ref/${n}.json`));
  const entry = data.profile.skills_offered.find((x) => x.id === "contamination-desk-study");
  const place = { id: `desk-${site.id}`, name: "The site", alias: "Area 1", feature: { type: "Feature", properties: {}, geometry: json(`${DIR}/${site.id}/site.geojson`).features[0].geometry },
    origin: { method: "file", file: "site.geojson", features: [{ fid: 1, label: "site outline" }], note: "desk study test set" }, status: "accepted", edits: [] };
  let record = null;
  const host = {
    ref, headers: UA, list: [place], epsg: offline ? null : epsgCall, release: RELEASE, firms: null,
    historicMaps: offline || !process.env.HISTORICAL_MAPS_API_KEY ? null : historicMapsCall,
    transformationChoice: () => "choose", esriLicence: () => false, nonCommercial: () => false,
    fetchFn: offline ? async () => { throw new Error("offline"); } : (url, opts = {}) => fetch(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) } }),
    atlas: offline || !process.env.ATLAS_MCP_KEY ? null : (tool, args) => atlasCall(tool, args),
    places: () => [place], findPlace: () => place, addFindings() {}, showFindings: () => ({ shown: 0 }), clearFindings() {},
    personSaid: () => "Contamination desk study", lastPersonText: () => "Contamination desk study",
  };
  createCore({ data, host, callClaude: call || caller(calls, effort), model, onRun: (rec) => { record = rec; } });
  const head = await host.screening.study(entry, place);
  if (!record) throw new Error(head?.not_available || "no record");
  return { ...record, features: record.features.map((f) => ({ type: "Feature", geometry: null, properties: f.properties })) };
}

const head = (cwd) => { try { return execFileSync("git", ["rev-parse", "HEAD"], { cwd }).toString().trim(); } catch { return null; } };
const commits = () => writeFileSync(`${OUT}/commits.json`, JSON.stringify({ tobler: head("."), skills: head(PRIVATE_DIR), model, ...(efforts.join() === "default" ? {} : { effort: efforts }), at: new Date().toISOString() }, null, 1) + "\n");

// One site's run as it stands just before the AI review, taken from a real study: everything read, measured and traced.
async function readRun(site) {
  const wf = WORKFLOWS.study, own = wf.judge; let run = null;
  wf.judge = async (r) => { run ||= { ...r, evidence: structuredClone(r.evidence), checkResults: structuredClone(r.checkResults) }; return own(r); };
  const nothing = { content: [{ type: "text", text: "```json\n{\"flags\":[]}\n```" }], usage: { input_tokens: 0, output_tokens: 0 }, stop_reason: "end_turn" };
  try { await study(site, [], { call: async () => nothing }); } finally { wf.judge = own; }
  if (!run) throw new Error("the study never reached its AI review");
  return run;
}
// That run, reviewed and settled again by the same two stages a study uses. Its reply limit is a study's own (roomy).
async function again(run, effort) {
  const calls = [], ask = caller(calls, effort);
  const mine = { ...run, evidence: structuredClone(run.evidence), checkResults: structuredClone(run.checkResults), callClaude: (a) => ask({ ...a, maxTokens: SCREEN_MAX_TOKENS }) };
  await judge(mine);
  return { calls, judgement: judgementOf(await settleRecord(mine)) };
}

if (repeat) {
  const runs = new Map(), arms = efforts.map((effort) => ({ effort, sites: [] })), text = (x) => JSON.stringify(x.calls[0]?.message);
  for (const site of sites) { const t0 = Date.now(); runs.set(site.id, await readRun(site)); console.log(`== ${site.id}: read in ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
  commits();
  for (const arm of arms) for (const site of sites) {
    const got = await pool(Array.from({ length: repeat }, () => () => again(runs.get(site.id), arm.effort)), 10);
    const ok = got.filter((x) => x.ok).map((x) => x.ok), first = ok[0] ? text(ok[0]) : null;
    const row = { site: site.id, judgements: ok.map((x) => x.judgement), failed: got.filter((x) => x.failed).map((x) => x.failed), other_inputs: ok.filter((x) => text(x) !== first).length, calls: ok.flatMap((x) => x.calls.map(({ message, reply, ...c }) => c)) };
    arm.sites.push(row);
    // Written as it goes: a job that's stopped keeps what it has.
    writeFileSync(`${OUT}/${site.id}-${arm.effort}.json`, JSON.stringify({ site: site.id, effort: arm.effort, message: ok[0]?.calls[0]?.message[0]?.content ?? null, replies: ok.map((x) => x.calls.map((c) => c.reply)), ...row }, null, 1));
    writeFileSync(`${OUT}/repeat.md`, repeatReport(arms.filter((a) => a.sites.length), { label }));
    console.log(`   ${arm.effort} ${site.id}: ${ok.length} judged, ${row.failed.length} failed`);
  }
  console.log(`\n${readFileSync(`${OUT}/repeat.md`, "utf8")}`);
  process.exit(arms.some((a) => a.sites.some((s) => s.failed.length)) ? 1 : 0);
}

const checks = json("catalogue/config/checks.json"), list = Array.isArray(checks) ? checks : checks.checks;
const reach = Object.fromEntries(list.map((c) => [c.id, c.default?.reach_km?.local ?? null]));
const scores = [], failed = [];
for (const site of sites) {
  const path = `${OUT}/${site.id}.json`;
  try {
    if (!existsSync(`${DIR}/${site.id}/site.geojson`)) throw new Error("no outline yet");
    if (!scoreOnly) {
      console.log(`== ${site.id}`);
      const modelCalls = [], t0 = Date.now(), record = await study(site, modelCalls, { effort: efforts[0] });
      writeFileSync(path, JSON.stringify({ site: site.id, ms: Date.now() - t0, model, model_calls: modelCalls, record }));
      console.log(`   ${((Date.now() - t0) / 1000).toFixed(0)} s; model ${modelCalls.map((c) => `${c.tokens_in} in, ${c.tokens_out} out, ${c.stop}`).join("; ")}`);
    }
    scores.push(scoreDesk(json(`${DIR}/${site.id}/expected.json`), json(path).record, { country: site.country, reach }));
  } catch (e) { failed.push(`${site.id} (${String(e.message || e).slice(0, 160)})`); console.log(`   FAILED: ${e.message}`); }
}
if (!scoreOnly) commits();
const report = deskReport(scores, { label, blind, failed });
writeFileSync(`${OUT}/scores.json`, JSON.stringify({ totals: totals(scores), sites: scores }, null, 1));
writeFileSync(`${OUT}/report.md`, report);
console.log(`\n${report}`);
process.exitCode = failed.length ? 1 : 0;
