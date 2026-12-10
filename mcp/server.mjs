// The container's service (B6): Node, the core and one tool per request, as the replay gate runs a screen. Only
// tobler-mcp's Box Durable Object can reach it (the container has no public address). Listens on 8080.
//   GET /health → ok once the core has loaded
//   POST /call { tool, args, desk, code? } → { result, desk, code?, usage?, when?, place? } or { error }
// Keys come from the environment the Worker starts it with: ANTHROPIC_API_KEY, ATLAS_MCP_KEY, FIRMS_MAP_KEY, HISTORICAL_MAPS_API_KEY.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createEngine, UA } from "./engine.mjs";
import { withManifest, anthropicBody } from "../scripts/private-skills.mjs";
import { atlasCall } from "../scripts/atlas-client.mjs";
import { firmsCall } from "../scripts/firms-client.mjs";
import { historicMapsCall } from "../scripts/historic-maps-client.mjs";
import { CONFIG } from "../js/config.js";
import { modelLimit, modelTimeout } from "../js/modellimit.js";

const model = CONFIG.model; // invariant 8: the model is set in js/config.js
async function callClaude({ prompt, messages, tools, maxTokens }) {
  for (let attempt = 0; attempt < 4; attempt++) {
    let r;
    try { r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(await anthropicBody({ prompt, messages, tools, maxTokens }, { model })),
      signal: AbortSignal.timeout(CONFIG.modelTimeoutMs || 180000),
    }); } catch (e) {
      // A call past the time limit isn't retried: the screen ends as the checks alone (cold-eyes review, 10 Dec).
      if (e?.name === "TimeoutError" || e?.name === "AbortError") throw modelTimeout(CONFIG.modelTimeoutMs || 180000);
      await new Promise((ok) => setTimeout(ok, 3000)); continue;
    }
    if (r.ok) return r.json();
    // A spending limit ends the call at once, in plain words (js/modellimit.js): a screen then ends as checks only
    // (js/ntrrun.js judge, CAP_CODES). A rate limit or overload is worth the retries.
    const body = await r.json().catch(() => null);
    const limit = modelLimit(r.status, body);
    if (limit && !limit.retry) throw Object.assign(new Error(limit.message), { code: limit.code });
    if (r.status === 429 || r.status >= 500) { await new Promise((ok) => setTimeout(ok, 5000 * (attempt + 1))); continue; }
    throw new Error(`The model answered ${r.status}${body?.error?.message ? `: ${String(body.error.message).slice(0, 160)}` : ""}`);
  }
  throw new Error("Tobler couldn't reach its model, so the screen didn't run and wasn't counted. Try again in a minute.");
}
// The EPSG registry, read directly (as the gate does), remembered while the container runs.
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

const readCore = await withManifest(async (path, kind) => (kind === "text" ? readFileSync(path, "utf8") : JSON.parse(readFileSync(path, "utf8"))));
const engine = createEngine({
  readCore, callClaude, model, epsg: epsgCall,
  atlas: process.env.ATLAS_MCP_KEY ? (tool, args) => atlasCall(tool, args) : null,
  firms: process.env.FIRMS_MAP_KEY ? firmsCall : null,
  historicMaps: process.env.HISTORICAL_MAPS_API_KEY ? historicMapsCall : null,
});

const send = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true, model, version: process.env.TOBLER_VERSION || "" });
  if (req.method !== "POST" || req.url !== "/call") return send(res, 404, { error: "not found" });
  let body = "";
  for await (const chunk of req) body += chunk;
  const t0 = Date.now();
  let msg;
  try { msg = JSON.parse(body); } catch { return send(res, 400, { error: "not JSON" }); }
  try {
    const desk = msg.desk || { places: [] };
    const out = await engine.call(msg.tool, msg.args || {}, desk, { code: msg.code || null, checkOnly: !!msg.checkOnly });
    console.log(`${msg.tool} ${Date.now() - t0} ms`);
    send(res, 200, { ...out, desk });
  } catch (e) {
    console.log(`${msg.tool} failed after ${Date.now() - t0} ms: ${String(e?.message || e).slice(0, 200)}`);
    send(res, 200, { error: String(e?.message || e).slice(0, 400) });
  }
}).listen(8080, () => console.log(`tobler-mcp engine on 8080 (${model})`));
