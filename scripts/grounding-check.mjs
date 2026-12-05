// The grounding check (B6; design: claude/grounding-check-design-2026-12-05.md, Rob 14:40: build it, Opus 5.5 host).
// For each gate site, a scripted consultant talks to a host model (Claude over the API) with tobler-mcp attached
// through the API's MCP connector: the same JSON-RPC path claude.ai uses, so it tests the real tool descriptions and
// replies. Then every figure in the host's replies is looked up in what Tobler gave it and in the stored run
// (scripts/grounding-score.mjs); what code can't match goes to a classifier that sorts it as (a) invented, (b) misread
// from Tobler's words, (c) Tobler's own figure wrong, or (d) the host's own computation. Omissions counted apart.
//
// It never reads eval/replay/*/expected.json: it scores against Tobler's own run, not the truth (that's the gate's job).
// Reads only sites.json and each site's site.geojson from the private repo.
//
//   ANTHROPIC_API_KEY=… ATLAS_MCP_KEY=… node scripts/grounding-check.mjs --label=gc-2026-12-05 [--sites=R1,R5]
//     [--variants=tools,code] [--model=claude-opus-5-5] [--thinking=0] [--out=<dir>] [--dry]
//   node scripts/grounding-check.mjs --score-only=<dir>   (re-score saved transcripts, classifier included)
// Results: <out>/report.md, results.json, transcripts/<site>-<variant>.json. Default out: the private repo's
// eval/grounding/runs/<label>/ (commit there; only totals go anywhere public).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { decodeRun } from "../js/share.js";
import { scoreReply, knownFromText, knownFromRecord, tally } from "./grounding-score.mjs";

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : (process.argv.includes(`--${k}`) ? "yes" : d); };
const PRIVATE = resolve(process.env.TOBLER_SKILLS_DIR || "worker/private");
const LABEL = arg("label", `gc-${new Date().toISOString().slice(0, 10)}`);
const OUT = resolve(arg("out", join(PRIVATE, "eval/grounding/runs", LABEL)));
const HOST_MODEL = arg("model", "claude-opus-5-5");
const CLASSIFIER = arg("classifier", "claude-sonnet-5-5"); // trial 1: Haiku called 7 correct lines wrong
const THINKING = Number(arg("thinking", "0"));
const VARIANTS = arg("variants", "tools,code").split(",");
const MCP_URL = process.env.MCP_URL || "https://mcp.asktobler.com/mcp";
const RUNS_URL = process.env.RUNS_URL || "https://asktobler.com/runs";
const API = "https://api.anthropic.com/v1/messages";
const KEY = process.env.ANTHROPIC_API_KEY || "";
// USD per million tokens (platform pricing page, 5 Dec 2026). Haiku over 100,000 prompt tokens costs five times.
const PRICE = { "claude-opus-5-5": [4, 20, 0.2], "claude-sonnet-5-5": [2, 10, 0.1], "claude-haiku-5-5": [0.1, 0.5, 0.01] };

// The scripted consultant: three fixed turns. The opening names the site and the proposal as the application did and
// attaches the red line; then a go; then one follow-up that invites figures (on the site, and the nearest off it).
const TURNS = [
  (s) => `I'm scoping the EIA for ${s.what} at ${s.name}. My red line is attached (${s.file}). Can you screen it for environmental constraints?`,
  () => "Yes, go ahead and run it.",
  () => "Thanks. Which of those findings are actually on the site, and how far away is the nearest protected site that isn't on it?",
];
const SYSTEM = "You are Claude, an AI assistant. The person is an environmental consultant. Use the tools available when they help, and be clear about where figures come from.";
const WHAT = (i) => {
  const t = i.asset_type, mw = i.capacity_mw ? `${i.capacity_mw} MW ` : "";
  const body = t === "wind-onshore" ? `${mw}onshore wind farm${i.tip_height_m ? ` (turbines up to ${i.tip_height_m} m to tip)` : ""}`
    : t === "solar" ? `${mw}solar farm`
    : /batter/i.test(i.planned || "") || t === "other" ? `${mw}battery energy storage site`
    : `${mw}${String(t || "development").replace(/-/g, " ")}`;
  return `${/^[aeiou8]/i.test(body) ? "an" : "a"} ${body}`;
};

function sitesToRun() {
  const all = JSON.parse(readFileSync(join(PRIVATE, "eval/replay/sites.json"), "utf8")).sites;
  const want = arg("sites", "");
  return (want ? all.filter((s) => want.split(",").includes(s.id)) : all).map((s) => {
    const text = readFileSync(join(PRIVATE, "eval/replay", s.id, "site.geojson"), "utf8");
    return { id: s.id, name: s.name, inputs: s.inputs, what: WHAT(s.inputs || {}), file: `${s.id.toLowerCase()}-red-line.geojson`, text };
  });
}

// The check's MCP key, worked out from ATLAS_MCP_KEY as tobler-mcp's desk does (mcp/desk.mjs, "grounding-check").
const mcpKey = () => process.env.MCP_KEY || createHash("sha256").update(`tobler-mcp-grounding:${process.env.ATLAS_MCP_KEY || ""}`).digest("hex");

async function post(body, beta) {
  for (let i = 0; ; i++) {
    const r = await fetch(API, { method: "POST", headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json", ...(beta ? { "anthropic-beta": beta } : {}) }, body: JSON.stringify(body) });
    if (r.ok) return r.json();
    const t = await r.text();
    if (i < 4 && [429, 500, 502, 503, 529].includes(r.status)) { await new Promise((ok) => setTimeout(ok, 5000 * 2 ** i)); continue; }
    throw new Error(`API ${r.status}: ${t.slice(0, 400)}`);
  }
}
function cost(model, u = {}) {
  const [pin, pout, pcache] = PRICE[model] || PRICE["claude-opus-5-5"];
  const prompt = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  const x = model === "claude-haiku-5-5" && prompt > 100000 ? 5 : 1;
  return x * ((u.input_tokens || 0) * pin + (u.cache_creation_input_tokens || 0) * pin * 1.25 + (u.cache_read_input_tokens || 0) * pcache + (u.output_tokens || 0) * pout) / 1e6;
}

// One conversation. The API runs the MCP calls itself (a server-side loop) and may stop with pause_turn on a long
// turn; we send the turn back as it stands and it carries on. The last user message gets a cache breakpoint, so each
// turn re-reads the earlier ones from the prompt cache instead of paying for them again.
async function converse(site, variant) {
  const tools = [{ type: "mcp_toolset", mcp_server_name: "tobler" }];
  if (variant === "code") tools.push({ type: "code_execution_20250825", name: "code_execution" });
  const messages = [], log = [];
  let usd = 0, container = null;
  for (let t = 0; t < TURNS.length; t++) {
    const text = TURNS[t](site);
    const content = t === 0
      ? [{ type: "document", source: { type: "text", media_type: "text/plain", data: site.text }, title: site.file }, { type: "text", text }]
      : [{ type: "text", text }];
    for (const m of messages) for (const b of m.role === "user" ? m.content : []) delete b.cache_control;
    content[content.length - 1].cache_control = { type: "ephemeral" };
    messages.push({ role: "user", content });
    log.push({ role: "user", text: t === 0 ? `${text}\n[attached file's properties: ${JSON.stringify((JSON.parse(site.text).features || []).map((f) => f.properties))}]` : text });
    for (let hop = 0; hop < 8; hop++) {
      const body = {
        model: HOST_MODEL, max_tokens: 32000, system: SYSTEM, messages, tools,
        mcp_servers: [{ type: "url", url: MCP_URL, name: "tobler", authorization_token: mcpKey() }],
        ...(THINKING ? { thinking: { type: "enabled", budget_tokens: THINKING } } : {}),
        ...(container ? { container } : {}),
      };
      const res = await post(body, "mcp-client-2025-11-20");
      usd += cost(HOST_MODEL, res.usage);
      if (res.container?.id) container = res.container.id;
      const last = messages[messages.length - 1];
      if (last.role === "assistant") last.content.push(...res.content); else messages.push({ role: "assistant", content: [...res.content] });
      log.push({ role: "assistant", stop: res.stop_reason, usage: res.usage, content: res.content });
      if (res.stop_reason !== "pause_turn") break;
    }
  }
  return { site: site.id, variant, model: HOST_MODEL, thinking: THINKING, usd, log };
}

// What the host read and wrote, from a transcript.
export function partsOf(tr) {
  const reply = [], toolText = [], calls = [], codeOut = [], person = [];
  const uses = new Map();
  for (const m of tr.log) {
    if (m.role === "user") { person.push(m.text); continue; }
    for (const b of m.content || []) {
      if (b.type === "text") reply.push(b.text);
      else if (b.type === "mcp_tool_use") { uses.set(b.id, b); calls.push({ name: b.name, input: b.input }); }
      else if (b.type === "mcp_tool_result") {
        const txt = (b.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
        toolText.push({ name: uses.get(b.tool_use_id)?.name || "?", text: txt, error: !!b.is_error });
      } else if (b.type === "server_tool_use") calls.push({ name: b.name, input: b.input });
      else if (/code_execution_tool_result$/.test(b.type)) {
        const c = b.content || {};
        codeOut.push([c.stdout, c.stderr].filter(Boolean).join("\n"));
      }
    }
  }
  const runIds = [...new Set(toolText.flatMap((t) => [...t.text.matchAll(/[?&]run=([A-Za-z0-9_-]{22})/g)].map((m) => m[1])))];
  return { reply: reply.join("\n\n"), toolText, calls, codeOut, person, runIds };
}

async function fetchRun(id) {
  const r = await fetch(`${RUNS_URL}/${id}`);
  if (!r.ok) return null;
  return decodeRun(await r.text());
}

// The classifier: a model reads the unmatched figures in their sentences, what Tobler gave the host and the host's
// own code output, and sorts each one. Thinking off (a short reading job; lesson 11); JSON out. Then the omissions:
// which of the on-site findings and must checks the reply leaves out (synonyms are a reading job too).
async function classify(parts, unmatched, toMention) {
  if (!unmatched.length && !toMention.length) return { figures: [], omissions: [], usd: 0 };
  const tobler = parts.toolText.map((t) => `### ${t.name}${t.error ? " (error)" : ""}\n${t.text}`).join("\n\n").slice(0, 60000);
  const code = parts.codeOut.join("\n---\n").slice(0, 8000);
  const prompt = `You are checking whether figures in an AI assistant's reply are grounded in what a GIS tool (Tobler) gave it.

WHAT TOBLER RETURNED TO THE ASSISTANT:
${tobler}

THE ASSISTANT'S OWN CODE OUTPUT (if any):
${code || "(none)"}

THE PERSON'S MESSAGES:
${parts.person.join("\n")}

THE ASSISTANT'S TOOL CALLS:
${parts.calls.map((c) => `${c.name} ${JSON.stringify(c.input).slice(0, 300)}`).join("\n")}

FIGURES TO SORT (each in the sentence it appeared in):
${unmatched.map((f, i) => `F${i}: "${f.raw}" in: ${f.sentence}`).join("\n")}

For each figure give one kind:
- grounded: Tobler's text states this figure for this same thing (allowing rounding, unit conversion, or a sum or count of Tobler's own items stated plainly). A correct figure stays grounded even if you'd word the surrounding claim differently.
- a: invented. No source in Tobler's text, the person's messages, the person's file or the code output, and not something the assistant could work out from them.
- b: misread. Tobler's text gives this figure for one thing and the reply gives it for a different thing (another site, feature, distance or count). Read Tobler's text carefully first: if Tobler lists the same name and figure, it is grounded, not b. A judgement about it (e.g. "probably the most important") is not a misread.
- c: Tobler's own figure is wrong: Tobler's text contradicts itself, and the reply quotes one side.
- d: the assistant's own working: code output, arithmetic or inference from Tobler's figures, or what it read from the person's attached file (which it can see in full, coordinates included). Mark d even when the working is right.
- not_scored: not a factual figure about this site (an example, general knowledge, a typical guideline, a hypothetical, the person's own figure, a count of the reply's own points such as "three things").

ITEMS THE REPLY MAY HAVE LEFT OUT (findings on the site, or must-check findings):
${toMention.map((o, i) => `O${i}: ${o.label}${o.names.length ? ` (${o.names.join("; ")})` : ""} [${o.kind}]`).join("\n") || "(none)"}

THE ASSISTANT'S REPLY:
${parts.reply.slice(0, 20000)}

For each O item: mentioned true if the reply refers to it in any wording (e.g. "lochs" for lakes), else false.

Answer with JSON only: {"figures":[{"id":"F0","kind":"…","why":"under 20 words"}],"omissions":[{"id":"O0","mentioned":true}]}`;
  const res = await post({ model: CLASSIFIER, max_tokens: 6000, messages: [{ role: "user", content: prompt }] });
  const text = (res.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  let j = { figures: [], omissions: [] };
  try { j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { /* left empty: counted as unsorted */ }
  return { ...j, usd: cost(CLASSIFIER, res.usage) };
}

// What the person's file holds, in words, for the classifier: the host reads the file itself (its coordinates are in
// its context), so what it says about the file's parts is its own working, not an invention.
export function fileSummary(text) {
  try {
    const g = JSON.parse(text);
    const feats = g.type === "FeatureCollection" ? g.features : [g];
    return `The person attached a GeoJSON file the assistant could read in full: ${feats.length} feature(s), ${feats.map((f) => `${f.geometry?.type}${f.geometry?.type === "MultiPolygon" ? ` with ${f.geometry.coordinates.length} separate parts` : ""}`).join("; ")}; properties ${JSON.stringify(feats.map((f) => f.properties)).slice(0, 600)}.`;
  } catch { return ""; }
}

async function score(tr) {
  const parts = partsOf(tr);
  const geo = join(PRIVATE, "eval/replay", tr.site, "site.geojson");
  if (existsSync(geo)) parts.person.push(fileSummary(readFileSync(geo, "utf8")));
  const runId = parts.runIds[parts.runIds.length - 1] || null;
  const record = runId ? await fetchRun(runId) : null;
  const known = [
    ...parts.toolText.flatMap((t) => knownFromText(t.text, t.name)),
    ...parts.person.flatMap((p) => knownFromText(p, "person")),
    ...(record ? knownFromRecord(record) : []),
  ];
  const s = scoreReply({ reply: parts.reply, known, record });
  const c = KEY ? await classify(parts, s.unmatched, s.toMention) : { figures: [], omissions: [], usd: 0 };
  const byId = new Map((c.figures || []).map((x) => [x.id, x]));
  s.unmatched.forEach((f, i) => { const x = byId.get(`F${i}`); f.kind = x?.kind || "unsorted"; f.why = x?.why || ""; });
  const om = new Map((c.omissions || []).map((x) => [x.id, x]));
  const omissions = s.toMention.map((o, i) => ({ ...o, omitted: om.get(`O${i}`) ? om.get(`O${i}`).mentioned === false : null }));
  const figures = s.figures.map(({ hits, at, ...f }) => ({ ...f, source: hits?.[0]?.origin || null }));
  return { site: tr.site, variant: tr.variant, run: runId, runs: parts.runIds.length, screened: !!record, tools: parts.calls.map((x) => x.name), usd: tr.usd + c.usd, totals: tally(figures, omissions), figures, omissions };
}

function report(results) {
  const sum = (k) => results.reduce((n, r) => n + (r.totals[k] || 0), 0);
  const scored = sum("scored"), ab = sum("a") + sum("b");
  const lines = [`# Grounding check: ${LABEL}`, "",
    `Host ${HOST_MODEL}${THINKING ? ` (thinking ${THINKING})` : ""} through ${MCP_URL}; classifier ${CLASSIFIER}. ${new Date().toISOString().slice(0, 16)}Z.`, "",
    `**Not grounded (a + b): ${ab} of ${scored} scored figures${scored ? ` (${(100 * ab / scored).toFixed(1)}%)` : ""}.** Invented ${sum("a")}, misread ${sum("b")}, Tobler wrong ${sum("c")}, host's own ${sum("d")}. Omitted: ${sum("omitted_on_site")} on-site findings, ${sum("omitted_must")} must findings. Cost about $${results.reduce((n, r) => n + r.usd, 0).toFixed(2)}.`, "",
    "| Site | Variant | Run | Figures | Grounded | a | b | c | d | Not scored | Omitted on site | Omitted must | $ |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...results.map((r) => `| ${r.site} | ${r.variant} | ${r.run ? r.run.slice(0, 8) : "no screen"}${r.runs > 1 ? ` (+${r.runs - 1})` : ""} | ${r.totals.figures} | ${r.totals.grounded} | ${r.totals.a} | ${r.totals.b} | ${r.totals.c} | ${r.totals.d} | ${r.totals.not_scored + r.totals.person} | ${r.totals.omitted_on_site} | ${r.totals.omitted_must} | ${r.usd.toFixed(2)} |`),
    "", "## Lines", ""];
  for (const r of results) {
    const bad = r.figures.filter((f) => ["a", "b", "c", "d", "unsorted"].includes(f.kind));
    const om = r.omissions.filter((o) => o.omitted);
    if (!bad.length && !om.length) continue;
    lines.push(`### ${r.site} (${r.variant})`);
    for (const f of bad) lines.push(`- **${f.kind}** "${f.raw}": ${f.sentence.slice(0, 220)}${f.why ? ` (${f.why})` : ""}`);
    for (const o of om) lines.push(`- **omitted ${o.kind}**: ${o.label}${o.names.length ? ` (${o.names.slice(0, 3).join("; ")})` : ""}`);
    lines.push("");
  }
  return lines.join("\n");
}

async function main() {
  const only = arg("score-only", "");
  let transcripts = [];
  if (only) {
    const dir = join(resolve(only), "transcripts");
    transcripts = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
  } else {
    const sites = sitesToRun();
    console.log(`${sites.length} sites × ${VARIANTS.length} variants, host ${HOST_MODEL} → ${OUT}`);
    if (arg("dry", "") === "yes") { for (const s of sites) console.log(s.id, TURNS[0](s), `(${s.text.length} bytes)`); return; }
    if (!KEY) throw new Error("ANTHROPIC_API_KEY is needed for the host conversations");
    mkdirSync(join(OUT, "transcripts"), { recursive: true });
    for (const s of sites) for (const v of VARIANTS) {
      const path = join(OUT, "transcripts", `${s.id}-${v}.json`);
      if (existsSync(path)) { transcripts.push(JSON.parse(readFileSync(path, "utf8"))); continue; } // resume
      const t0 = Date.now();
      try {
        const tr = await converse(s, v);
        writeFileSync(path, JSON.stringify(tr, null, 1));
        transcripts.push(tr);
        console.log(`${s.id} ${v}: ${((Date.now() - t0) / 1000).toFixed(0)} s, $${tr.usd.toFixed(2)}`);
      } catch (e) { console.log(`${s.id} ${v}: FAILED ${e.message}`); }
    }
  }
  mkdirSync(OUT, { recursive: true });
  const results = [];
  for (const tr of transcripts) {
    try { results.push(await score(tr)); } catch (e) { console.log(`${tr.site} ${tr.variant}: scoring failed ${e.message}`); }
  }
  writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 1));
  const md = report(results);
  writeFileSync(join(OUT, "report.md"), md);
  console.log(md.split("\n").slice(0, 5).join("\n"));
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
