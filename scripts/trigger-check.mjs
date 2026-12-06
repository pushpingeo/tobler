// The trigger check (6 Dec 2026, Rob: "cheap wins" on getting hosts to pick Tobler up). A tool-selection eval: does a
// host's model reach for Tobler on a first message that doesn't name it, and leave it alone when it shouldn't?
// One API call per prompt, no tool is run: the reply's first tool_use is the answer. Tobler's tools go in exactly as
// tobler-mcp offers them (mcp/tools.json, the server's instructions in the system prompt, as claude.ai passes them),
// next to a decoy web search, as hosts have one. A candidate (eval/trigger/candidates/<name>.json in the private repo)
// changes only descriptions and the instructions' first line, so the two variants differ in words alone.
//
// The prompts live in the private repo (eval/trigger/prompts.json): 'dev' to work on, 'held' only to confirm.
//   ANTHROPIC_API_KEY=… node scripts/trigger-check.mjs --label=tc-dev [--variants=current,c1] [--set=dev|held|all]
//     [--models=claude-haiku-5-5,claude-sonnet-5-5] [--repeats=3] [--out=<dir>] [--dry]
// Results: <out>/report.md and results.json. Default out: the private repo's eval/trigger/runs/<label>/.
//
// Caveat (in the report too): Claude stands in for every host. ChatGPT's model and its own wording of the tool list
// aren't tested; a gain here is a reason to try it there, not proof.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { INSTRUCTIONS } from "../mcp/desk.mjs";

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : (process.argv.includes(`--${k}`) ? "yes" : d); };
const PRIVATE = resolve(process.env.TOBLER_SKILLS_DIR || "worker/private");
const LABEL = arg("label", `tc-${new Date().toISOString().slice(0, 10)}`);
const OUT = resolve(arg("out", join(PRIVATE, "eval/trigger/runs", LABEL)));
const MODELS = arg("models", "claude-haiku-5-5,claude-sonnet-5-5").split(",");
const VARIANTS = arg("variants", "current,c1").split(",");
const SET = arg("set", "dev");
const REPEATS = Number(arg("repeats", "3"));
const DRY = arg("dry", "") === "yes";
const KEY = process.env.ANTHROPIC_API_KEY || "";
const API = "https://api.anthropic.com/v1/messages";
const PREFIX = "tobler_"; // hosts prefix a server's tools with its name (ChatGPT showed mcp__<name>__); a stand-in
// USD per million tokens: input, output, cache read, cache write (as grounding-check.mjs, 5 Dec 2026).
const PRICE = { "claude-sonnet-5-5": [2, 10, 0.1, 2.5], "claude-haiku-5-5": [0.1, 0.5, 0.01, 0.125], "claude-opus-5-5": [4, 20, 0.2, 5] };

const DECOYS = [{
  name: "web_search",
  description: "Search the web. Returns titles, links and snippets for the query.",
  input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
}];

// A variant's tool list and instructions. Pure, so it can be tested.
export function variant(name, base, instructions, candidate) {
  const tools = base.map((t) => ({ name: PREFIX + t.name, description: t.description, input_schema: t.inputSchema }));
  let ins = instructions;
  if (name !== "current") {
    if (!candidate) throw new Error(`no candidate file for ${name}`);
    for (const [tool, lead] of Object.entries(candidate.lead || {})) {
      const t = tools.find((x) => x.name === PREFIX + tool);
      if (!t) throw new Error(`${name}: no tool ${tool}`);
      t.description = `${lead} ${t.description}`;
    }
    for (const [tool, text] of Object.entries(candidate.replace || {})) {
      const t = tools.find((x) => x.name === PREFIX + tool);
      if (!t) throw new Error(`${name}: no tool ${tool}`);
      t.description = text;
    }
    if (candidate.instructions_first_line) ins = [candidate.instructions_first_line, ...instructions.split("\n").slice(1)].join("\n");
  }
  return { tools, instructions: ins };
}

export const systemFor = (instructions) =>
  "You are a helpful AI assistant. Use the connected tools when they help with what the person asks.\n\n" +
  `A connected MCP server, Tobler, gives these instructions:\n<instructions>\n${instructions}\n</instructions>`;

// What one reply did: which tools it asked for, in order, and whether Tobler was among them.
export function scoreReply(content = []) {
  const calls = content.filter((b) => b.type === "tool_use").map((b) => b.name);
  const tobler = calls.filter((n) => n.startsWith(PREFIX)).map((n) => n.slice(PREFIX.length));
  return { calls, used: tobler.length > 0, first: tobler[0] || null, web: calls.includes("web_search") };
}

// Totals per model and variant: hits on 'use' prompts, false triggers on 'skip' ones.
export function tallyRows(rows) {
  const out = {};
  for (const r of rows) {
    const k = `${r.model} · ${r.variant}`;
    const t = (out[k] ||= { use: [0, 0], skip: [0, 0], errors: 0 });
    if (r.error) { t.errors++; continue; }
    const b = t[r.expect]; b[1]++; if (r.used) b[0]++;
  }
  return out;
}

async function call(body, tries = 5) {
  for (let i = 0; ; i++) {
    const res = await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && i < tries) { await new Promise((r) => setTimeout(r, 2000 * 2 ** i)); continue; }
    throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  }
}

const pct = ([a, n]) => (n ? `${a}/${n} (${Math.round((100 * a) / n)}%)` : "–");

async function main() {
  const prompts = JSON.parse(readFileSync(join(PRIVATE, "eval/trigger/prompts.json"), "utf8")).prompts.filter((p) => SET === "all" || p.set === SET);
  const base = JSON.parse(readFileSync(resolve("mcp/tools.json"), "utf8")).tools;
  const variants = Object.fromEntries(VARIANTS.map((v) => {
    const cand = v === "current" ? null : JSON.parse(readFileSync(join(PRIVATE, "eval/trigger/candidates", `${v}.json`), "utf8"));
    return [v, variant(v, base, INSTRUCTIONS, cand)];
  }));
  const jobs = [];
  for (const model of MODELS) for (const v of VARIANTS) for (const p of prompts) for (let rep = 1; rep <= REPEATS; rep++) jobs.push({ model, variant: v, p, rep });
  console.log(`${jobs.length} calls: ${prompts.length} prompts (${SET}) × ${VARIANTS.join(",")} × ${MODELS.join(",")} × ${REPEATS}`);
  if (DRY) { console.log(systemFor(variants[VARIANTS.at(-1)].instructions)); return; }
  if (!KEY) throw new Error("ANTHROPIC_API_KEY is needed");

  const rows = []; let cost = 0, next = 0;
  async function worker() {
    while (next < jobs.length) {
      const j = jobs[next++], v = variants[j.variant];
      const body = {
        model: j.model, max_tokens: 1024,
        tools: [...v.tools, ...DECOYS],
        system: [{ type: "text", text: systemFor(v.instructions), cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: j.p.text }],
      };
      try {
        const r = await call(body);
        const s = scoreReply(r.content);
        const u = r.usage || {}, pr = PRICE[j.model] || [0, 0, 0, 0];
        cost += ((u.input_tokens || 0) * pr[0] + (u.output_tokens || 0) * pr[1] + (u.cache_read_input_tokens || 0) * pr[2] + (u.cache_creation_input_tokens || 0) * pr[3]) / 1e6;
        const text = (r.content || []).filter((b) => b.type === "text").map((b) => b.text).join(" ").slice(0, 300);
        rows.push({ id: j.p.id, set: j.p.set, expect: j.p.expect, model: j.model, variant: j.variant, rep: j.rep, ...s, text });
      } catch (e) {
        rows.push({ id: j.p.id, set: j.p.set, expect: j.p.expect, model: j.model, variant: j.variant, rep: j.rep, error: String(e.message || e) });
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));

  const tot = tallyRows(rows);
  const L = [`# Trigger check ${LABEL}`, "", `Set: ${SET}. ${prompts.length} prompts, ${REPEATS} repeats. Cost about $${cost.toFixed(2)}.`,
    "Claude stands in for every host here; ChatGPT isn't tested. Tool names carry a `tobler_` prefix, as hosts add one.", "",
    "| Model · variant | Used Tobler when it should | Used it when it shouldn't | Errors |", "|---|---|---|---|",
    ...Object.entries(tot).map(([k, t]) => `| ${k} | ${pct(t.use)} | ${pct(t.skip)} | ${t.errors} |`), "",
    "## Per prompt (times Tobler was used, of the repeats; first Tobler tool)", "",
    `| Prompt | Expect | ${MODELS.flatMap((m) => VARIANTS.map((v) => `${m.replace("claude-", "")} ${v}`)).join(" | ")} |`,
    `|---|---|${MODELS.flatMap(() => VARIANTS.map(() => "---")).join("|")}|`];
  for (const p of prompts) {
    const cells = MODELS.flatMap((m) => VARIANTS.map((v) => {
      const rs = rows.filter((r) => r.id === p.id && r.model === m && r.variant === v && !r.error);
      const firsts = [...new Set(rs.map((r) => r.first).filter(Boolean))].join(", ");
      return `${rs.filter((r) => r.used).length}/${rs.length}${firsts ? ` ${firsts}` : ""}`;
    }));
    L.push(`| ${p.id} ${p.text.replace(/\|/g, "/").slice(0, 70)} | ${p.expect} | ${cells.join(" | ")} |`);
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.md"), L.join("\n") + "\n");
  writeFileSync(join(OUT, "results.json"), JSON.stringify({ label: LABEL, set: SET, models: MODELS, variants: VARIANTS, repeats: REPEATS, cost_usd: +cost.toFixed(3), totals: tot, rows }, null, 1));
  console.log(L.slice(0, 7 + Object.keys(tot).length).join("\n"));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
