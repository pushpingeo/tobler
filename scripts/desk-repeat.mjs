// Judging one site's records many times (V7 step 5, 23 Dec 2026; a repeated-sample eval): what the desk study's test
// runner needs to tell chance from cause. The publishers are read once and every later study is given the same replies,
// so only the AI review can differ. No I/O here but the call it's given; tested in test/deskrepeat.test.mjs.

// A fetch that asks once and gives the same reply after, a failure included (a source that failed for the first study
// fails for all of them, or the studies wouldn't be of the same records).
export function onceFetch(fetchFn) {
  const kept = new Map();
  return async (url, opts = {}) => {
    const h = new Headers(opts.headers || {}), key = [opts.method || "GET", String(url), h.get("range") || "", typeof opts.body === "string" ? opts.body : opts.body ? String(opts.body) : ""].join("|");
    if (!kept.has(key)) kept.set(key, (async () => {
      const r = await fetchFn(url, opts);
      return { status: r.status, statusText: r.statusText, headers: [...r.headers].filter(([k]) => !/^content-(encoding|length)$/i.test(k)), body: await r.arrayBuffer(), url: r.url };
    })().then((v) => ({ v }), (e) => ({ e })));
    const { v, e } = await kept.get(key);
    if (e) throw e;
    const r = new Response([204, 205, 304].includes(v.status) ? null : v.body.slice(0), { status: v.status, statusText: v.statusText, headers: v.headers });
    Object.defineProperty(r, "url", { value: v.url });
    return r;
  };
}
// The same for a call that takes values and gives a value.
export function onceCall(fn) {
  const kept = new Map();
  return async (...args) => {
    const key = JSON.stringify(args);
    if (!kept.has(key)) kept.set(key, Promise.resolve().then(() => fn(...args)).then((v) => ({ v }), (e) => ({ e })));
    const { v, e } = await kept.get(key);
    if (e) throw e;
    return structuredClone(v);
  };
}

// jobs, at most n at a time, in order. Each answer is { ok } or { failed }.
export async function pool(jobs, n) {
  const out = new Array(jobs.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => {
    while (next < jobs.length) { const i = next++; try { out[i] = { ok: await jobs[i]() }; } catch (e) { out[i] = { failed: String(e?.message || e).slice(0, 200) }; } }
  }));
  return out;
}

const SOURCE_CHECKS = (run) => new Set((run.study?.groups || []).find((g) => g.id === "sources")?.checks || []);
// What one study said, small enough to keep a hundred of: its decision, and each linkage with the sources it names.
export function judgementOf(record) {
  const r = record.tobler_run, src = SOURCE_CHECKS(r), owner = new Map();
  for (const c of r.checks || []) if (src.has(c.id)) for (const f of c.features || []) for (const id of [f.fid, ...(f.part_fids || [])]) if (id) owner.set(id, f.name);
  return { decision: r.decision?.value || null, why: r.decision?.why || "", ...(r.decision?.changed ? { changed: r.decision.changed } : {}), summary: r.summary || "", data_gaps: r.data_gaps || [], repaired: !!r.note,
    ...(r.linkages_unwritten ? { unwritten: r.linkages_unwritten } : {}), ...(r.set_aside?.length ? { set_aside: r.set_aside } : {}), ...(r.said_corrected?.length ? { said_corrected: r.said_corrected } : {}),
    linkages: (r.flags || []).map((f) => ({ id: f.id, risk: f.risk, ...f.linkage, severity: f.severity, confidence: f.confidence, why: f.why, next_step: f.next_step,
      sources: [...new Set((f.evidence || []).map((e) => (e.fid ? owner.get(e.fid) : src.has(e.check) && !(r.checks.find((c) => c.id === e.check)?.features || []).length ? e.check : null)).filter(Boolean))] })) };
}

// The house style's rules that code can count (V7 step 5): words that judge, tool talk and evidence numbers in what the AI
// wrote for a reader, and how long it is. The other rules are read by a person.
const JUDGING = /\b(significant(ly)?|main (concern|issue|risk)|key (concern|issue|risk)|weak link|sensitive|plausible|robust|critical(ly)?)\b/gi;
const TOOL = /\b(flag(s|ged)?|screen(s|ed|ing)?|bands?|source checks?|the checks?|record shows)\b|\b[SE]\d+\b|\[[a-z]+\.[a-z-]+\]|\b0\.\d+ km\b/gi;
export function styleOf(j) {
  const own = [j.summary, j.why, ...j.data_gaps.filter((g) => !/^Not raised as a flag/.test(g)), ...j.linkages.flatMap((l) => [l.risk, l.pathway, l.receptor, l.why, l.doubt, l.next_step])].filter(Boolean), text = own.join("\n");
  const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
  return { judging: (text.match(JUDGING) || []).length, tool: (text.match(TOOL) || []).length, words: words(text), summary_words: words(j.summary), why_words: j.linkages.length ? Math.round(j.linkages.reduce((n, l) => n + words(l.why), 0) / j.linkages.length) : 0 };
}

const count = (xs) => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || (String(a[0]) < String(b[0]) ? -1 : 1)); };
// One site's judgements counted: decisions, and how often each source was put in a linkage and rated likely.
export function tally(js) {
  const seen = new Map();
  for (const j of js) {
    const mine = new Map();
    for (const l of j.linkages) for (const s of l.sources) mine.set(s, mine.get(s) === "likely" ? "likely" : l.rating);
    for (const [s, r] of mine) { const t = seen.get(s) || { raised: 0, likely: 0 }; t.raised++; if (r === "likely") t.likely++; seen.set(s, t); }
  }
  return { n: js.length, decisions: count(js.map((j) => j.decision)), linkages: count(js.map((j) => j.linkages.length)), sources: [...seen].map(([name, t]) => ({ name, ...t })).sort((a, b) => b.raised - a.raised || (a.name < b.name ? -1 : 1)) };
}
export function repeatReport(arms, { label } = {}) {
  const out = [`# Desk study, judged many times: ${label}`, "", "Each site's records were read once and judged again and again; only the AI review can differ.", ""];
  for (const a of arms) {
    out.push(`## Effort: ${a.effort}`, "", "| Site | Studies | Decisions | Linkages in each |", "|---|---|---|---|");
    for (const s of a.sites) { const t = tally(s.judgements); out.push(`| ${s.site} | ${t.n}${s.failed.length ? ` (${s.failed.length} failed)` : ""} | ${t.decisions.map(([d, n]) => `${d}: ${n}`).join("; ")} | ${t.linkages.map(([k, n]) => `${k} (${n})`).join(", ")} |`); }
    const c = a.sites.flatMap((s) => s.calls), m = (k) => (c.length ? Math.round(c.reduce((x, y) => x + (y[k] || 0), 0) / c.length) : 0);
    out.push("", `${c.length} model calls; on average ${m("tokens_in")} tokens in, ${m("tokens_out")} out, ${(m("ms") / 1000).toFixed(1)} s. Inputs that weren't the same as the site's first: ${a.sites.reduce((n, s) => n + s.other_inputs, 0)}.`, "");
    const st = a.sites.flatMap((s) => s.judgements.map(styleOf)), avg = (k) => (st.length ? (st.reduce((x, y) => x + y[k], 0) / st.length).toFixed(1) : "0"), js = a.sites.flatMap((s) => s.judgements);
    out.push(`House style, a study: ${avg("judging")} judging words, ${avg("tool")} of tool talk, ${avg("words")} words (summary ${avg("summary_words")}, each reason ${avg("why_words")}). Linkages not written up: ${js.reduce((n, j) => n + (j.unwritten || 0), 0)}; doubted: ${js.reduce((n, j) => n + j.linkages.filter((l) => l.doubt).length, 0)} of ${js.reduce((n, j) => n + j.linkages.length, 0)}; raised outside the rule: ${js.reduce((n, j) => n + (j.set_aside?.length || 0), 0)}.`, "");
    for (const s of a.sites) { const t = tally(s.judgements); out.push(`### ${s.site}`, "", ...(t.sources.length ? ["| Source | In a linkage | Rated likely |", "|---|---|---|", ...t.sources.map((x) => `| ${x.name} | ${x.raised} of ${t.n} | ${x.likely} |`)] : ["No source was put in a linkage."]), "", ...(s.failed.length ? [`Failed: ${[...new Set(s.failed)].join("; ")}`, ""] : [])); }
  }
  return out.join("\n");
}
