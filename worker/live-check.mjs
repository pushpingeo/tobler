// The live checks for tobler-api and tobler-api-beta (H6 step 3, 14 Dec), run by worker-deploy.yml against a version
// before it serves anyone, and again once it does. Every reply must carry the expected version's id
// (x-tobler-version, from the version_metadata binding): an override can be ignored while a deployment spreads, and a
// request that ignored it still answers, from the old version, so a check that doesn't look would pass on the old code.
//
//   node worker/live-check.mjs --url <base> --origin <page origin> --version <id>
//        [--override '<worker>="<id>"']   send Cloudflare-Workers-Version-Overrides (a version at 0% beside the old)
//        [--refuses <origin>]             also check this origin is refused (the preview refuses the release's pages)
//        [--fail]                          fail on purpose after the checks (to show a failed check leaves the old version)
// Needs ATLAS_MCP_KEY in the environment for the log read-back. One Claude call of 5 tokens, as before.
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const URL_ = (arg("url") || "").replace(/\/$/, "");
const ORIGIN = arg("origin");
const WANT = arg("version");
const OVERRIDE = arg("override");
const REFUSES = arg("refuses");
const FAIL = process.argv.includes("--fail");
if (!URL_ || !ORIGIN || !WANT) { console.error("usage: --url <base> --origin <origin> --version <id> [--override …] [--refuses <origin>] [--fail]"); process.exit(2); }

const results = [];
const check = (ok, what) => { results.push({ ok, what }); console.log(`${ok ? "PASS" : "FAIL"} ${what}`); };
const call = async (path, { method = "GET", origin = ORIGIN, body, headers = {} } = {}) => {
  const h = { ...headers, ...(origin ? { origin } : {}), ...(OVERRIDE ? { "cloudflare-workers-version-overrides": OVERRIDE } : {}), ...(body ? { "content-type": "application/json" } : {}) };
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(URL_ + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: r.status, version: r.headers.get("x-tobler-version"), json, text };
    } catch (e) {
      if (i >= 2) return { status: 0, version: null, json: null, text: String(e.message || e) };
      await new Promise((res) => setTimeout(res, 3000));
    }
  }
};
// Each reply must come from the version under test.
const from = (r, what) => check(r.version === WANT, `${what}: answered by ${r.version || "(no version header)"}${r.version === WANT ? "" : `, not ${WANT}`}`);

console.log(`=== ${URL_} as ${ORIGIN}, expecting version ${WANT}${OVERRIDE ? " (by override)" : ""}`);
const h = await call("/health", { origin: null });
check(h.status === 200 && h.json?.ok, `health (${h.status})`);
check(h.json?.version?.id === WANT, `health names the version (${JSON.stringify(h.json?.version)})`);
from(h, "health");

const refused = await call("/v1/messages", { method: "POST", origin: "https://example.com", body: {} });
check(refused.status === 403, `a stranger's origin is refused (${refused.status})`);
from(refused, "the refusal");

// A finding call: the only kind /atlas passes on since 21 Dec (it was vocabulary, retired with fetch_features).
const a = await call("/atlas", { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "find_datasets", arguments: { text: "flood", limit: 1 } } } });
check(a.status === 200, `atlas find_datasets (${a.status}: ${a.text.slice(0, 120)})`);
from(a, "atlas");

const k = await call("/skills");
const skills = k.json?.skills || [];
check(k.status === 200 && skills.length > 0, `skills (${skills.map((s) => `${s.name}@${s.version}`).join(", ") || k.text.slice(0, 120)})`);
from(k, "skills");

const pf = skills.find((s) => s.name === "place-finding");
const c = await call("/v1/messages", { method: "POST", body: { max_tokens: 5, prompt: { kind: "conversation", skills: pf ? [{ name: pf.name, version: pf.version }] : [], industry: "energy" }, messages: [{ role: "user", content: "Say ok" }] } });
check(c.status === 200 && Array.isArray(c.json?.content), `claude, 5 tokens through a named prompt (${c.status}: ${JSON.stringify({ model: c.json?.model, error: c.json?.error || c.json?.message })})`);
from(c, "claude");

// The figure route is up, and shut to anything but a JPEG; and the general route takes no picture (V1, 31 Dec). Refusals only: nothing is sent to Claude.
const fig = await call("/v1/figure", { method: "POST", body: { picture: "not a picture" } });
check(fig.status === 400 && /JPEG/.test(fig.json?.message || ""), `the figure route refuses what isn't a JPEG (${fig.status})`);
from(fig, "figure");
const pic = await call("/v1/messages", { method: "POST", body: { max_tokens: 5, prompt: { kind: "conversation", skills: [], industry: "energy" }, messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "/9j/" } }] }] } });
check(pic.status === 400 && /aren't read here/.test(pic.json?.message || ""), `the general route takes no picture (${pic.status})`);

const f = await call("/firms", { method: "POST", body: { source: "VIIRS_NOAA20_NRT", bbox: [5, 4, 8, 6], days: 1 } });
check(f.status === 200 && Array.isArray(f.json?.features), `firms, a day over the Niger Delta (${f.status}: ${f.json?.features?.length ?? f.text.slice(0, 120)} features)`);
from(f, "firms");

const l = await call("/logs", { method: "POST", body: { session: "deploy-check-0000", seq: 0, page: "deploy-check", log: { user: "deploy check" } } });
check(l.status === 200, `a marked test log is stored (${l.status}: ${l.text.slice(0, 120)})`);
from(l, "log write");
if (process.env.ATLAS_MCP_KEY) {
  const { createHash } = await import("node:crypto");
  const key = createHash("sha256").update(`tobler-logs:${process.env.ATLAS_MCP_KEY}`).digest("hex");
  const day = new Date().toISOString().slice(0, 10);
  const g = await call(`/logs?day=${day}&limit=500`, { origin: null, headers: { authorization: `Bearer ${key}` } });
  const mine = (g.json?.entries || []).filter((e) => e.page === "deploy-check").length;
  check(g.status === 200 && mine > 0, `the log reads back with the read key (${g.status}: ${mine} check entries today)`);
  from(g, "log read");
} else check(false, "the log read-back needs ATLAS_MCP_KEY");

if (REFUSES) {
  const r = await call("/v1/messages", { method: "POST", origin: REFUSES, body: {} });
  check(r.status === 403, `refuses ${REFUSES} (${r.status})`);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed}/${results.length} passed`);
if (FAIL) { console.log("FAIL on purpose (--fail): showing that a failed check leaves the old version serving"); process.exit(1); }
process.exit(failed ? 1 : 0);
