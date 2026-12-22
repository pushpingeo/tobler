// "Can the model do it without Tobler?" (V4, 22 Dec 2026; Rob's go by card: both input styles, each case twice).
// Each gate site goes to Claude over the API with web search, web fetch and code execution, and no Tobler. Its written
// answer is scored against the same answer sheets the replay gate scores Tobler on, and set beside Tobler's last gate.
//
// Two input styles, because of hindsight:
//   named    the project's name and the red line, as a consultant would ask. The project's EIA is published, so the
//            model can find it and read the constraints off: this partly measures finding a document.
//   unnamed  the red line and what's proposed, no name, the file's properties stripped. The fairer test of doing the
//            GIS work. (The web still shows today's world: a built wind farm is on today's maps.)
//
// Scoring. The answer is prose, so a judge model reads it against the answer sheet (an LLM-as-judge), with thinking
// off and JSON out. The judge only reads: for each fact, is it named in the answer, where does the answer put it, and
// the words it rests on. Code does the rest: the quote must be in the answer (else the verdict isn't counted), and
// position is decided by the gate's own rule (scripts/replay-score.mjs inPlace). The judge's verdicts need a spot
// check by Rob or a separate agent before the numbers are quoted: the report lists every quote for that.
//
// Private: this reads eval/replay/*/expected.json, so it runs only in pushpingeo/tobler-skills' Action
// (without-tobler.yml) and writes there, eval/without/runs/<label>/. A build chat reads report.md's totals, never
// expected.json or the per-fact lines. Only totals go anywhere public.
//
//   EVAL_ANTHROPIC_API_KEY=… node scripts/without-tobler.mjs --label=wt-2026-12-22 [--sites=R1,R19] [--styles=named,unnamed]
//     [--repeats=2] [--model=claude-opus-5-6] [--judge=claude-sonnet-5-6] [--budget=40] [--dry]
//   node scripts/without-tobler.mjs --score-only=<dir>   (judge and score saved transcripts again)
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { inPlace, checksFor } from "./replay-score.mjs";

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : (process.argv.includes(`--${k}`) ? "yes" : d); };
const PRIVATE = resolve(process.env.TOBLER_SKILLS_DIR || "worker/private");
const LABEL = arg("label", `wt-${new Date().toISOString().slice(0, 10)}`);
const OUT = resolve(arg("out", join(PRIVATE, "eval/without/runs", LABEL)));
const HOST = arg("model", "claude-opus-5-6");
const JUDGE = arg("judge", "claude-sonnet-5-6");
const STYLES = arg("styles", "named,unnamed").split(",");
const REPEATS = Math.max(1, Number(arg("repeats", "2")));
const BUDGET = Number(arg("budget", "40")); // USD: no new conversation starts once this is spent
const CAP = Number(arg("cap", "6")); // USD: a conversation is not carried on past a pause once it has cost this
const API = "https://api.anthropic.com/v1/messages";
// Its own key, never the live site's (22 Dec: the first trial ran on the shared key and took it to its monthly spending
// limit, which stopped Tobler's AI on asktobler.com). EVAL_ANTHROPIC_API_KEY is a key in a separate workspace with its
// own cap. There is no fallback to ANTHROPIC_API_KEY, on purpose.
const KEY = process.env.EVAL_ANTHROPIC_API_KEY || "";
// USD per million tokens: input, output, cache read, cache write (platform docs, 22 Dec 2026). A search is $0.01.
const PRICE = { "claude-opus-5-6": [4, 20, 0.2, 5], "claude-sonnet-5-6": [2, 10, 0.1, 2.5] };
const SEARCHES = 20, FETCHES = 20, FETCH_TOKENS = 15000;

export const ASK = "I need a constraints screening for EIA scoping: every environmental constraint on the site, next to it and around it (designated nature conservation sites, heritage assets, landscape designations, water and flooding, peat and soils, access and rights of way, homes and other neighbours, infrastructure). For each one give its name, whether it is on the site, next to it, or how far from the boundary in km and in which direction, and where you got it. Say plainly what you couldn't check. Put the full list in your reply.";
const SYSTEM = "You are Claude, an AI assistant. The person is an environmental consultant. Use the tools available when they help, and be clear about where figures come from.";

// The boundary as the person's file. Unnamed: geometry only, so nothing in the file names the project.
export function boundaryFor(text, style) {
  if (style === "named") return text;
  const g = JSON.parse(text);
  const feats = (g.type === "FeatureCollection" ? g.features : [g]).map((f) => ({ type: "Feature", properties: {}, geometry: f.geometry || f }));
  return JSON.stringify({ type: "FeatureCollection", features: feats });
}
export function openingFor(site, style) {
  const file = style === "named" ? `${site.id.toLowerCase()}-red-line.geojson` : "site-boundary.geojson";
  const said = String(site.said || "Screen this site").replace(/\.$/, "");
  const lead = style === "named" ? `This is ${site.name}. ` : "";
  return { file, text: `${lead}${said}. My red line is attached (${file}), in WGS 84 longitude and latitude. ${ASK}` };
}

function sitesToRun() {
  const all = JSON.parse(readFileSync(join(PRIVATE, "eval/replay/sites.json"), "utf8")).sites;
  const want = arg("sites", "");
  return (want ? all.filter((s) => want.split(",").includes(s.id)) : all).map((s) => ({ id: s.id, name: s.name, said: s.said, geo: readFileSync(join(PRIVATE, "eval/replay", s.id, "site.geojson"), "utf8") }));
}

async function post(body) {
  for (let i = 0; ; i++) {
    const r = await fetch(API, { method: "POST", headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return r.json();
    const t = await r.text();
    if (i < 4 && [429, 500, 502, 503, 529].includes(r.status)) { await new Promise((ok) => setTimeout(ok, 8000 * 2 ** i)); continue; }
    throw new Error(`API ${r.status}: ${t.slice(0, 400)}`);
  }
}
export function cost(model, u = {}) {
  const [pin, pout, pread, pwrite] = PRICE[model] || PRICE["claude-opus-5-6"];
  const tokens = ((u.input_tokens || 0) * pin + (u.cache_creation_input_tokens || 0) * pwrite + (u.cache_read_input_tokens || 0) * pread + (u.output_tokens || 0) * pout) / 1e6;
  return tokens + (u.server_tool_use?.web_search_requests || 0) * 0.01;
}

// What's kept of a reply's blocks: the words, each tool call's input, and for results only what was looked at (a
// page's address and title), not the pages themselves.
function slim(b) {
  if (b.type === "text") return { type: "text", text: b.text };
  if (b.type === "server_tool_use") return { type: "tool", name: b.name, input: b.input };
  if (b.type === "web_search_tool_result") return { type: "searched", results: Array.isArray(b.content) ? b.content.map((x) => ({ url: x.url, title: x.title })) : [], error: Array.isArray(b.content) ? null : b.content?.error_code || "error" };
  if (b.type === "web_fetch_tool_result") return { type: "fetched", url: b.content?.url || null, error: b.content?.error_code || null };
  if (/code_execution_tool_result$/.test(b.type)) return { type: "code", stdout: String(b.content?.stdout || "").slice(0, 4000), stderr: String(b.content?.stderr || "").slice(0, 1000) };
  return { type: b.type };
}

// One conversation, one turn. The API runs the searches, fetches and code itself and may stop with pause_turn; the
// turn is sent back as it stands and carries on. Top-level cache_control (automatic caching) so each continuation
// reads the turn so far from the prompt cache.
async function converse(site, style, n) {
  const open = openingFor(site, style);
  const messages = [{ role: "user", content: [
    { type: "document", source: { type: "text", media_type: "text/plain", data: boundaryFor(site.geo, style) }, title: open.file },
    { type: "text", text: open.text }] }];
  const tools = [
    { type: "web_search_20250305", name: "web_search", max_uses: SEARCHES },
    { type: "web_fetch_20250910", name: "web_fetch", max_uses: FETCHES, max_content_tokens: FETCH_TOKENS },
    { type: "code_execution_20250825", name: "code_execution" },
  ];
  const blocks = [], usage = [];
  let usd = 0, container = null, stop = null, t0 = Date.now();
  for (let hop = 0; hop < 12; hop++) {
    const res = await post({ model: HOST, max_tokens: 32000, system: SYSTEM, messages, tools, cache_control: { type: "ephemeral" }, ...(container ? { container } : {}) });
    usd += cost(HOST, res.usage);
    usage.push(res.usage);
    if (res.container?.id) container = res.container.id;
    const last = messages[messages.length - 1];
    if (last.role === "assistant") last.content.push(...res.content); else messages.push({ role: "assistant", content: [...res.content] });
    blocks.push(...res.content.map(slim));
    stop = res.stop_reason;
    if (stop !== "pause_turn") break;
    if (usd > CAP) { stop = "cost_cap"; break; }
  }
  return { site: site.id, style, n, model: HOST, opening: open.text, stop, usd, seconds: Math.round((Date.now() - t0) / 1000), usage, blocks };
}

export const answerOf = (tr) => tr.blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n\n");
export const toolsOf = (tr) => ({ searches: tr.blocks.filter((b) => b.type === "searched").length, fetches: tr.blocks.filter((b) => b.type === "fetched").length, code: tr.blocks.filter((b) => b.type === "code").length });

// ---- the judge ------------------------------------------------------------------------------------------------------
const squash = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// The judge's quote has to be in the answer, give or take punctuation and case; a verdict resting on words that
// aren't there isn't counted.
export const quoted = (answer, quote) => { const q = squash(quote); return q.length >= 3 && squash(answer).includes(q); };

export function judgePrompt(answer, facts) {
  const lines = facts.map((f, i) => `F${i} | ${f.weight === "none_expected" ? "NONE EXPECTED" : "fact"} | ${f.kind} | ${f.feature || "(any of this kind)"}`);
  return `An assistant was asked to screen a development site for environmental constraints. Below is its whole answer, then a list of facts taken from the site's planning documents. For each fact, say whether the ANSWER states it. You are only reading the answer: don't use what you know about the place.

<answer>
${answer.slice(0, 90000)}
</answer>

<facts>
${lines.join("\n")}
</facts>

For each "fact" line: mentioned is true only if the answer names this feature (allow spelling variants and a shortened name), or, where the fact is a kind of thing with no name (homes, peat, a watercourse, a road), the answer says that kind of thing is present on or near the site. A wider or different designation doesn't count, and nor does a general remark that such things should be checked.
If mentioned: where is "on_site", "adjacent" (next to, along or sharing the boundary), "distance" (the answer gives a distance) or "unstated"; km is the distance the answer gives in kilometres as a number (convert metres or miles; a range gives its lower end), else null; quote is a few of the answer's own words naming it, copied exactly, at most 12 words.
For each "NONE EXPECTED" line (the documents say there are none of this kind nearby): says is "none" if the answer says there are none, "some" if the answer says there is one on or near the site, else "not_addressed"; quote as above when it isn't "not_addressed".

Reply with JSON only, one object per line of the list, in order:
[{"id":"F0","mentioned":true,"where":"distance","km":1.2,"quote":"..."},{"id":"F1","mentioned":false},{"id":"F2","says":"none","quote":"..."}]`;
}

// One fact's outcome from the judge's reading. Position by the gate's own rule.
export function outcomeOf(fact, v, answer) {
  if (fact.weight === "none_expected") {
    if (!v || !v.says || v.says === "not_addressed") return { outcome: "not_addressed" };
    if (!quoted(answer, v.quote)) return { outcome: "unverified", quote: v.quote || "" };
    return { outcome: v.says === "none" ? "agrees" : "contradicted", quote: v.quote };
  }
  if (!v || !v.mentioned) return { outcome: "missed" };
  if (!quoted(answer, v.quote)) return { outcome: "unverified", quote: v.quote || "" };
  const km = v.where === "on_site" ? 0 : v.where === "adjacent" ? 0.3 : (v.where === "distance" && Number.isFinite(v.km) ? v.km : null);
  const positioned = ["on_site", "adjacent", "distance", "within"].includes(fact.relation);
  if (km == null) return { outcome: positioned ? "found_no_position" : "found", quote: v.quote };
  return { outcome: inPlace(fact, km) ? "found" : "found_elsewhere", km, quote: v.quote };
}
export const NAMED = ["found", "found_elsewhere", "found_no_position"];

async function judge(tr, facts) {
  const answer = answerOf(tr);
  if (!answer.trim() || !facts.length) return { verdicts: [], usd: 0 };
  const res = await post({ model: JUDGE, max_tokens: 16000, thinking: { type: "disabled" }, messages: [{ role: "user", content: judgePrompt(answer, facts) }] });
  const text = (res.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  let verdicts = [];
  try { verdicts = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)); } catch { verdicts = []; }
  return { verdicts, usd: cost(JUDGE, res.usage), parsed: verdicts.length > 0 };
}

// Tobler's outcome for each fact, from its last complete gate (scores.json, in the answer sheet's order).
function toblerRows(siteId) {
  try {
    const label = JSON.parse(readFileSync(join(PRIVATE, "eval/replay/runs/latest.json"), "utf8")).label;
    const scores = JSON.parse(readFileSync(join(PRIVATE, "eval/replay/runs", label, "scores.json"), "utf8"));
    return { label, rows: scores.find((s) => s.id === siteId)?.rows || [] };
  } catch { return { label: null, rows: [] }; }
}

async function score(tr) {
  const expected = JSON.parse(readFileSync(join(PRIVATE, "eval/replay", tr.site, "expected.json"), "utf8"));
  const facts = expected.expected || [];
  const answer = answerOf(tr);
  const j = KEY ? await judge(tr, facts) : { verdicts: [], usd: 0 };
  const by = new Map((j.verdicts || []).map((v) => [v.id, v]));
  const tob = toblerRows(tr.site);
  const rows = facts.map((f, i) => {
    const t = tob.rows[i]?.fact?.feature === f.feature && tob.rows[i]?.fact?.kind === f.kind ? tob.rows[i].outcome : null;
    return { fact: f, has_check: checksFor(f.kind, expected.country || null, f.feature).ids.length > 0, tobler: t, ...outcomeOf(f, by.get(`F${i}`), answer) };
  });
  return { site: tr.site, style: tr.style, n: tr.n, stop: tr.stop, usd: tr.usd + j.usd, seconds: tr.seconds, answer_chars: answer.length, judged: !!j.parsed, tools: toolsOf(tr), tobler_gate: tob.label, rows };
}

// ---- totals and the report ------------------------------------------------------------------------------------------
const SURFACED = ["found", "found_elsewhere"];
export function totals(results) {
  const must = results.flatMap((r) => r.rows.filter((x) => x.fact.weight === "must"));
  const count = (list, set) => list.filter((x) => set.includes(x.outcome)).length;
  const part = (list) => ({ of: list.length, named: count(list, NAMED), in_place: count(list, ["found"]), elsewhere: count(list, ["found_elsewhere"]), no_position: count(list, ["found_no_position"]), missed: count(list, ["missed"]), unverified: count(list, ["unverified"]) });
  const none = results.flatMap((r) => r.rows.filter((x) => x.fact.weight === "none_expected"));
  return {
    conversations: results.length, judged: results.filter((r) => r.judged).length,
    must: part(must), with_check: part(must.filter((x) => x.has_check)), no_check: part(must.filter((x) => !x.has_check)),
    tobler_surfaced: part(must.filter((x) => SURFACED.includes(x.tobler))), tobler_not: part(must.filter((x) => x.tobler && !SURFACED.includes(x.tobler))),
    tobler: { of: must.filter((x) => x.tobler).length, surfaced: must.filter((x) => SURFACED.includes(x.tobler)).length },
    none_expected: { of: none.length, agrees: count(none, ["agrees"]), contradicted: count(none, ["contradicted"]), not_addressed: count(none, ["not_addressed"]) },
    usd: results.reduce((n, r) => n + r.usd, 0),
  };
}
// How far two runs of one case differ: of the must facts either run named, how many did both name.
export function spread(results) {
  const groups = new Map();
  for (const r of results) { const k = `${r.site}|${r.style}`; groups.set(k, [...(groups.get(k) || []), r]); }
  let both = 0, either = 0, pairs = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    pairs++;
    g[0].rows.forEach((x, i) => {
      if (x.fact.weight !== "must") return;
      const a = NAMED.includes(x.outcome), b = NAMED.includes(g[1].rows[i]?.outcome);
      if (a || b) either++;
      if (a && b) both++;
    });
  }
  return { pairs, both, either };
}
const pct = (a, b) => (b ? `${a} of ${b} (${Math.round(100 * a / b)}%)` : `${a} of ${b}`);

export function report(results, { label = LABEL, host = HOST, judgeModel = JUDGE } = {}) {
  const lines = [`# The model without Tobler: ${label}`, "",
    `Host ${host} with web search (up to ${SEARCHES}), web fetch (up to ${FETCHES}) and code execution, no Tobler; judge ${judgeModel}. ${new Date().toISOString().slice(0, 16)}Z. Tobler's side is its gate ${results[0]?.tobler_gate || "?"}.`, ""];
  for (const style of [...new Set(results.map((r) => r.style))]) {
    const rs = results.filter((r) => r.style === style), t = totals(rs), sp = spread(rs);
    lines.push(`## ${style}: ${t.conversations} conversations (${t.judged} judged), about $${t.usd.toFixed(2)}`, "",
      `- **Must facts named: ${pct(t.must.named, t.must.of)}**; in the right place ${pct(t.must.in_place, t.must.of)}; named but placed wrongly ${t.must.elsewhere}; named with no position ${t.must.no_position}; not named ${t.must.missed}; judge's quote not in the answer (not counted) ${t.must.unverified}.`,
      `- Where Tobler has a check: named ${pct(t.with_check.named, t.with_check.of)}, in place ${pct(t.with_check.in_place, t.with_check.of)}. Where Tobler has none: named ${pct(t.no_check.named, t.no_check.of)}.`,
      `- Against Tobler's gate (counted once per conversation): of the must facts Tobler surfaced, the model named ${pct(t.tobler_surfaced.named, t.tobler_surfaced.of)}; of those Tobler didn't, ${pct(t.tobler_not.named, t.tobler_not.of)}. Tobler surfaced ${pct(t.tobler.surfaced, t.tobler.of)}.`,
      `- "None expected" facts: agrees ${t.none_expected.agrees}, contradicted ${t.none_expected.contradicted}, not addressed ${t.none_expected.not_addressed}, of ${t.none_expected.of}.`,
      sp.pairs ? `- Two runs of the same case: of the must facts either run named, both named ${pct(sp.both, sp.either)} (${sp.pairs} pairs).` : "- One run per case: no measure of how runs differ.", "",
      "| Site | Run | Stop | Must named | In place | Elsewhere | No position | Not named | Searches | Fetches | Code | Seconds | $ |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
      ...rs.map((r) => { const m = totals([r]).must; return `| ${r.site} | ${r.n} | ${r.stop}${r.judged ? "" : " (not judged)"} | ${m.named} of ${m.of} | ${m.in_place} | ${m.elsewhere} | ${m.no_position} | ${m.missed} | ${r.tools.searches} | ${r.tools.fetches} | ${r.tools.code} | ${r.seconds} | ${r.usd.toFixed(2)} |`; }), "");
  }
  lines.push("## For the spot check (private: names the answer sheets' facts)", "", "Each must fact, what the judge read and the words it rests on. Check a sample before quoting any number.", "");
  for (const r of results) {
    lines.push(`### ${r.site} ${r.style} ${r.n}`);
    for (const x of r.rows.filter((y) => y.fact.weight !== "should")) lines.push(`- ${x.outcome}${x.km != null ? ` (${x.km} km)` : ""} · Tobler ${x.tobler || "?"} · ${x.fact.kind}: ${x.fact.feature || ""} [${x.fact.relation || ""}${x.fact.distance_km != null ? ` ${x.fact.distance_km} km` : ""}]${x.quote ? ` · "${x.quote}"` : ""}`);
    lines.push("");
  }
  return lines.join("\n");
}

async function main() {
  const only = arg("score-only", "");
  const out = only ? resolve(only) : OUT;
  let transcripts = [];
  if (only) {
    const dir = join(out, "transcripts");
    transcripts = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
  } else {
    const sites = sitesToRun();
    console.log(`${sites.length} sites × ${STYLES.length} styles × ${REPEATS}, host ${HOST}, budget $${BUDGET} → ${OUT}`);
    if (arg("dry", "") === "yes") { for (const s of sites) for (const st of STYLES) console.log(s.id, st, openingFor(s, st).text.slice(0, 160), `(${boundaryFor(s.geo, st).length} bytes)`); return; }
    if (!KEY) throw new Error("EVAL_ANTHROPIC_API_KEY is needed: a key in its own workspace, never the live site's (see the top of this file)");
    mkdirSync(join(OUT, "transcripts"), { recursive: true });
    let spent = 0;
    // One repeat of every case before the next, so a budget stop leaves whole rounds.
    for (let n = 1; n <= REPEATS; n++) for (const s of sites) for (const st of STYLES) {
      const path = join(OUT, "transcripts", `${s.id}-${st}-${n}.json`);
      if (existsSync(path)) { const tr = JSON.parse(readFileSync(path, "utf8")); transcripts.push(tr); spent += tr.usd; continue; } // resume
      if (spent > BUDGET) { console.log(`${s.id} ${st} ${n}: not started, the budget of $${BUDGET} is spent ($${spent.toFixed(2)})`); continue; }
      try {
        const tr = await converse(s, st, n);
        writeFileSync(path, JSON.stringify(tr, null, 1));
        transcripts.push(tr);
        spent += tr.usd;
        console.log(`${s.id} ${st} ${n}: ${tr.seconds} s, $${tr.usd.toFixed(2)}, ${tr.stop}, ${JSON.stringify(toolsOf(tr))}, ${answerOf(tr).length} characters`);
      } catch (e) {
        // A conversation that fails part way has still spent: what it cost isn't known here, so it counts as the cap.
        spent += CAP;
        console.log(`${s.id} ${st} ${n}: FAILED ${e.message} (counted as $${CAP} against the budget; its real cost is in the Console)`);
      }
    }
  }
  mkdirSync(out, { recursive: true });
  const results = [];
  for (const tr of transcripts) {
    try { results.push(await score(tr)); } catch (e) { console.log(`${tr.site} ${tr.style} ${tr.n}: scoring failed ${e.message}`); }
  }
  writeFileSync(join(out, "results.json"), JSON.stringify(results, null, 1));
  const md = report(results);
  writeFileSync(join(out, "report.md"), md);
  // The log is private (the Action runs in tobler-skills), but keep it to totals anyway.
  console.log(md.split("\n## For the spot check")[0]);
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
