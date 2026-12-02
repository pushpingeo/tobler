// The model trial for video briefings (plan step 1a; claude/video-briefings-build-plan-2026-12-02.md, "Next" 3).
// Code writes the whole script (js/briefing.js). Here Haiku may add short spoken joins between its sentences, to
// make it flow, and nothing else: a join holds no number, name, negative, place word, rating or any word from the
// record's own facts. Code checks every join and drops any that breaks a rule; the joined script must still pass
// js/briefingcheck.js and the three-minute cap. Nothing in the product calls this.
//
// Output, for Rob to compare blind: eval/briefing-trial/<date>/index.html shows each fixture's two scripts as A and B
// in a random order; key.json says which is which (open it after choosing). results.json has every join proposed,
// kept or dropped and why, and the token spend.
//
// Usage: ANTHROPIC_API_KEY=… node scripts/briefing-joins.mjs [--offline]   (--offline fakes the model, for tests)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { buildBriefing, briefingLines, skillVersion, MAX_SECONDS, WORDS_PER_SECOND } from "../js/briefing.js";
import { checkBriefing } from "../js/briefingcheck.js";

const ROOT = new URL("..", import.meta.url).pathname;
const OFFLINE = process.argv.includes("--offline");
const MODEL = "claude-haiku-5-5"; // as js/config.js; this is an eval script, not the product
const skill = readFileSync(`${ROOT}skills/video-briefing/SKILL.md`, "utf8");
const lines = briefingLines(skill);
const FIXTURES = [
  ["scoop-hill", "United Kingdom"], ["granary-wind-farm", "United Kingdom"],
  ["hackney-warehouse", "United Kingdom"], ["bloco-6", "Angola"],
];

// ---- the rules a join must keep ------------------------------------------------------------------------------
const MAX_JOIN_WORDS = 6;
const NEGATIVE = /\b(no|not|none|nothing|never|nor|without|neither|nobody|absent|lack|lacks|missing|isn't|aren't|wasn't|weren't|doesn't|don't|didn't|can't|couldn't|won't)\b/i;
const PLACE = /\b(on|onto|near|nearer|nearest|nearby|next|beside|by|edge|edges|site|sites|inside|outside|within|beyond|close|closer|closest|far|farther|further|furthest|around|across|over|under|between|from|away|along|north|south|east|west|here|there|local|wider|distance|distances|metres|meters|kilometres|kilometers|miles|feet|yards|area|areas|boundary)\b/i;
const NUMBER = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|hundred|thousand|million|first|second|third|half|quarter|dozen|several|many|few|most|all|every|each|both|single|couple|some|more|less|fewer)\b/i;
// Words that weigh a finding ("worth knowing", "notably", "put simply") are a soft rating, and the record has none.
const RATING = /\b(risk|risks|risky|high|low|medium|major|minor|serious|significant|critical|severe|important|key|big|small|worrying|concerning|safe|fine|clear|reassuring|good|bad|worst|best|worth|note|notably|notable|crucially|simply|especially|particularly|mainly|chiefly|still|however|but|though|although)\b/i;
const OPENERS = new Set(["the", "it", "its", "this", "that", "these", "those", "in", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "every", "all", "bear", "why", "what", "now", "and", "they", "there", "tobler", "starting", "turning"]);

// Words that carry the record's facts: names, labels, concerns, topics. A join may not echo one. Ordinary function
// words ("that", "with") are in every concern and carry no fact, so they don't count.
const COMMON = new Set("that this these those with from into onto than then them they their there were what when where which while will would could should have been also only such some more most other about after before over under each just like very much well your here".split(" "));
function factWords(record, briefing) {
  const r = record.tobler_run, bag = new Set();
  const add = (s) => String(s || "").toLowerCase().split(/[^a-z']+/).filter((w) => w.length >= 4 && !COMMON.has(w)).forEach((w) => bag.add(w));
  add(r.site?.name); add(r.site?.asset_label);
  for (const f of r.flags || []) { add(f.what); add(f.concern); add(f.theme); add(f.relevance?.label); add(f.relevance?.nearest_name); for (const e of f.evidence || []) add(e.name); }
  for (const c of r.checks || []) { add(c.label); add(c.why); }
  for (const s of briefing.scenes) { add(s.title); for (const c of s.cards) add(c.label); }
  return bag;
}

export function judgeJoin(join, facts) {
  const j = String(join || "").trim();
  if (!j) return "empty";
  if (j.split(/\s+/).length > MAX_JOIN_WORDS) return `over ${MAX_JOIN_WORDS} words`;
  if (/[^A-Za-z' ,.:;—–-]/.test(j)) return "a character a join can't hold";
  if (/[A-Z]/.test(j.slice(1))) return "a capital after the first letter (a name)";
  for (const [why, re] of [["a negative", NEGATIVE], ["a place word", PLACE], ["a number or quantity", NUMBER], ["a rating", RATING]]) {
    const m = j.match(re); if (m) return `${why} ("${m[0]}")`;
  }
  const echo = j.toLowerCase().split(/[^a-z']+/).find((w) => facts.has(w));
  if (echo) return `a word from the record ("${echo}")`;
  return null;
}

// A join goes in front of a sentence: "Alongside that, the closest is …". The sentence's first letter is lowered
// only when its first word is an ordinary one; a sentence that opens with a name keeps it, after a dash.
export function applyJoin(join, text) {
  const j = join.trim().replace(/[,.:;—–-]+$/, "");
  const first = text.split(/\s/)[0].replace(/[^A-Za-z']/g, "").toLowerCase();
  return OPENERS.has(first) && first !== "tobler" ? `${j}, ${text[0].toLowerCase()}${text.slice(1)}` : `${j}: ${text}`;
}

// ---- the model -------------------------------------------------------------------------------------------------
const SYSTEM = `You help a briefing script sound like a person talking. The script is a narrated walk-through of a desk screening of a site, written by code from a record. Every sentence is a checked fact and must stay exactly as written.

You may add short spoken joins in front of sentences, so the script flows: "Alongside that", "Then", "Also", "Separately", "As for the gaps". Rules for a join:
- at most ${MAX_JOIN_WORDS} words; plain spoken British English; no exclamation marks
- no numbers or quantities, no names, no negatives, no place or distance words (near, on, edge, site, from, here…), no judgement of how much something matters (risk, important, good, serious…)
- no word that names a topic, a feature or a concern from the script
- at most one join in any scene, and none before a scene's first sentence
- none in the closing scene, and none before the sentences that say too little could be checked or that not checked doesn't mean nothing there: those are said exactly as they stand
- fewer is better: add a join only where the script sounds abrupt without it. Leaving a scene alone is fine.

Answer with JSON only: {"joins": [{"sentence": "<id>", "join": "<words>"}]}, ids as given.`;

async function askModel(listing) {
  if (OFFLINE) return { joins: [{ sentence: "s3.2", join: "Alongside that" }, { sentence: "s4.2", join: "Next to the river" }], usage: { input_tokens: 0, output_tokens: 0 } };
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      // No thinking: a short no-tool writing job (CLAUDE.md lesson 11). Low max_tokens: the answer is a short list.
      body: JSON.stringify({ model: MODEL, max_tokens: 1500, system: SYSTEM, messages: [{ role: "user", content: listing }] }),
    });
    if (r.ok) {
      const j = await r.json(), text = (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
      let parsed = null;
      try { parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)); } catch { parsed = null; }
      return { joins: Array.isArray(parsed?.joins) ? parsed.joins : [], raw: parsed ? undefined : text, usage: j.usage };
    }
    if (r.status === 429 || r.status >= 500) { await new Promise((ok) => setTimeout(ok, 5000 * (attempt + 1))); continue; }
    throw new Error(`API ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
  throw new Error("API kept failing");
}

// ---- one fixture -----------------------------------------------------------------------------------------------
const copy = (x) => JSON.parse(JSON.stringify(x));
const secondsOf = (b) => b.scenes.reduce((a, s) => a + s.sentences.reduce((t, x) => t + x.text.split(/\s+/).length / WORDS_PER_SECOND, 0), 0);

export async function trial(slug, country, ask = askModel) {
  const record = JSON.parse(readFileSync(`${ROOT}test/fixtures/runs/${slug}.json`, "utf8"));
  const base = buildBriefing(record, { lines, units: "metric", country, version: skillVersion(skill) });
  const listing = base.scenes.map((s, i) => `Scene "${s.title}":\n${s.sentences.map((x, k) => `  [s${i + 1}.${k + 1}] ${x.text}`).join("\n")}`).join("\n\n");
  const answer = await ask(listing);
  const facts = factWords(record, base);
  // Said exactly as written: the closing scene (Rob's own lines) and the two honesty lines.
  const flat = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const fixed = new Set([...flat(lines.thin), ...flat(lines.gaps_rule)]);
  const isFixed = (si, x) => base.scenes[si]?.kind === "end" || fixed.has(x?.text);
  const joined = copy(base), log = [], used = new Set();
  for (const p of answer.joins) {
    const m = String(p.sentence || "").match(/^s(\d+)\.(\d+)$/);
    const entry = { sentence: p.sentence, join: p.join };
    if (!m) { log.push({ ...entry, dropped: "no such sentence" }); continue; }
    const [si, xi] = [+m[1] - 1, +m[2] - 1], scene = joined.scenes[si], x = scene?.sentences[xi];
    const why = !x ? "no such sentence" : isFixed(si, base.scenes[si]?.sentences[xi]) ? "a line said exactly as written" : xi === 0 ? "a scene's first sentence" : used.has(si) ? "a second join in one scene" : judgeJoin(p.join, facts);
    if (why) { log.push({ ...entry, dropped: why }); continue; }
    x.text = applyJoin(p.join, x.text); used.add(si); log.push({ ...entry, kept: x.text });
  }
  for (const s of joined.scenes) s.text = s.sentences.map((x) => x.text).join(" ");
  // The joined script must pass the same check and fit the same cap; if not, joins come off from the end.
  let check = checkBriefing(joined, record);
  while ((!check.ok || secondsOf(joined) > MAX_SECONDS) && log.some((l) => l.kept && !l.undone)) {
    const last = log.filter((l) => l.kept && !l.undone).at(-1), [si, xi] = last.sentence.slice(1).split(".").map((n) => +n - 1);
    joined.scenes[si].sentences[xi].text = base.scenes[si].sentences[xi].text; joined.scenes[si].text = joined.scenes[si].sentences.map((x) => x.text).join(" ");
    last.undone = check.ok ? "over the cap" : `the check: ${check.problems[0]}`;
    check = checkBriefing(joined, record);
  }
  return { slug, base, joined, log, check: check.problems, usage: answer.usage, raw: answer.raw,
    seconds: { code: Math.round(secondsOf(base)), joined: Math.round(secondsOf(joined)) } };
}

// ---- the page ---------------------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const script = (b) => b.scenes.map((s) => `<h4>${esc(s.title)}</h4><p>${esc(s.text)}</p>`).join("");
function page(results, order, date) {
  const rows = results.map((r, i) => {
    const [a, b] = order[i] ? [r.joined, r.base] : [r.base, r.joined];
    return `<section><h2>${esc(r.base.scenes[0]?.title || r.slug)}</h2><div class="pair"><div><h3>A</h3>${script(a)}</div><div><h3>B</h3>${script(b)}</div></div></section>`;
  }).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Briefing trial, ${date}</title>
<style>body{font:16px/1.55 system-ui,sans-serif;max-width:1200px;margin:2rem auto;padding:0 1rem;color:#15303c}h2{margin-top:2.5rem;border-top:1px solid #ccd;padding-top:1rem}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:2rem}@media(max-width:800px){.pair{grid-template-columns:1fr}}h3{background:#eef3f5;padding:.3rem .6rem;border-radius:4px}h4{margin:.8rem 0 .2rem;font-size:.9rem;color:#567}p{margin:0}</style>
<h1>Which reads better aloud?</h1><p>Each site has two scripts, A and B, in a random order. One is the script code writes; the other adds short spoken joins proposed by Haiku and checked by code. Read each pair aloud if you can, pick A or B for each site, then open <a href="key.json">key.json</a>.</p>${rows}</html>`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const date = new Date().toISOString().slice(0, 10), dir = `${ROOT}eval/briefing-trial/${date}${OFFLINE ? "-offline" : ""}`;
  mkdirSync(dir, { recursive: true });
  const results = [];
  for (const [slug, country] of FIXTURES) { const r = await trial(slug, country); results.push(r); console.log(`${slug}: ${r.log.filter((l) => l.kept && !l.undone).length} joins kept of ${r.log.length}; ${r.seconds.code} s → ${r.seconds.joined} s; check ${r.check.length ? r.check.join("; ") : "passes"}`); }
  const order = results.map(() => Math.random() < 0.5); // true: A is the joined script
  writeFileSync(`${dir}/index.html`, page(results, order, date));
  writeFileSync(`${dir}/key.json`, JSON.stringify(Object.fromEntries(results.map((r, i) => [r.slug, { joined: order[i] ? "A" : "B", code: order[i] ? "B" : "A" }])), null, 1));
  const spend = results.reduce((a, r) => ({ input: a.input + (r.usage?.input_tokens || 0), output: a.output + (r.usage?.output_tokens || 0) }), { input: 0, output: 0 });
  writeFileSync(`${dir}/results.json`, JSON.stringify({ model: MODEL, skill: skillVersion(skill), date, spend, fixtures: results.map((r) => ({ slug: r.slug, seconds: r.seconds, check: r.check, joins: r.log, raw: r.raw })) }, null, 1));
  console.log(`spend: ${spend.input} in, ${spend.output} out; ${dir}`);
}
