// Spike (4 Dec 2026, not for main): can Tobler's sealed screen run inside a Cloudflare Worker?
// The same core as the page and the gate (js/core.js), with files read from the Worker's static assets and the model
// faked (an empty judgement), so the run costs nothing and only the deterministic stages are measured.
// POST /screen {"site":"R1"}  → timings, counts and the record's headline numbers.
// Read with: npx wrangler dev (locally) or the spike Action (scripts there).
import { loadCore, createCore } from "../../../js/core.js";
import * as R from "../../../js/reference.js";

const UA = { "User-Agent": "tobler-worker-spike/0.1 (+https://github.com/pushpingeo/tobler)" };
const EMPTY = "```json\n{\"decision\":\"\",\"decision_why\":\"\",\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/screen" || request.method !== "POST") return new Response("POST /screen {\"site\":\"R1\"}", { status: 404 });
    const { site: id = "R1", offline = false } = await request.json().catch(() => ({}));
    const asset = async (path) => {
      const r = await env.ASSETS.fetch(new Request(`https://assets.local/${path}`));
      if (!r.ok) throw new Error(`asset ${path}: ${r.status}`);
      return r;
    };
    const read = async (path, kind) => (kind === "text" ? (await asset(path)).text() : (await asset(path)).json());

    // Subrequests: Workers count every outbound fetch, so count them, with bytes.
    const net = { fetches: 0, failed: 0, bytes: 0, hosts: {} };
    const counted = async (u, opts = {}) => {
      net.fetches++;
      const host = new URL(u).host;
      net.hosts[host] = (net.hosts[host] || 0) + 1;
      if (offline) { net.failed++; throw new Error("offline"); }
      try {
        const r = await fetch(u, { ...opts, headers: { ...UA, ...(opts.headers || {}) } });
        const buf = await r.arrayBuffer();
        net.bytes += buf.byteLength;
        return new Response(buf, { status: r.status, headers: r.headers });
      } catch (e) { net.failed++; throw e; }
    };
    let atlasN = 0;
    const atlas = env.ATLAS_MCP_KEY && !offline ? async (name, args) => {
      const r = await counted(env.ATLAS_MCP_URL || "https://atlas-mcp.robdunfey.workers.dev/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${env.ATLAS_MCP_KEY}` },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++atlasN, method: "tools/call", params: { name, arguments: args } }),
      });
      if (!r.ok) throw new Error(`atlas ${r.status}`);
      const j = await r.json();
      if (j.error) throw new Error(`atlas: ${j.error.message}`);
      if (j.result?.isError) throw new Error(`atlas: ${j.result.content?.[0]?.text}`);
      return j.result.structuredContent;
    } : async () => { throw new Error("no atlas"); };

    const t = { start: Date.now() };
    const sites = (await read("eval/replay/sites.json")).sites;
    const site = sites.find((s) => s.id === String(id).toUpperCase());
    if (!site) return Response.json({ error: `no site ${id}` }, { status: 400 });
    const data = await loadCore(read, {});
    t.core = Date.now();
    const fc = await read(`eval/replay/${site.id}/site.geojson`);
    const place = { id: `spike-${site.id}`, name: site.name, alias: "Area 1", feature: { type: "Feature", properties: {}, geometry: fc.features[0].geometry },
      origin: { method: "file", file: "site.geojson", note: "worker spike" }, status: "accepted", edits: [] };
    const list = [place];
    const tools = [];
    let record = null;
    const host = {
      ref: R.createReference(async (n) => read(`data/ref/${n}.json`)), headers: UA, list, epsg: null, firms: null,
      transformationChoice: () => "choose", esriLicence: () => false, nonCommercial: () => false,
      fetchFn: counted, atlas,
      places: () => list, findPlace: (n) => list.find((p) => p.name.toLowerCase() === String(n).toLowerCase()),
      addFindings() {}, showFindings: () => ({ shown: 0 }), clearFindings() {},
      personSaid: () => `Screen ${site.name}`, lastPersonText: () => `Screen ${site.name}`,
    };
    const callClaude = async () => ({ content: [{ type: "text", text: EMPTY }], usage: { input_tokens: 0, output_tokens: 0 }, stop_reason: "end_turn" });
    createCore({ data, host, callClaude, model: "spike-fake",
      onEvent: (ev) => { if (ev.type === "tool") tools.push({ name: ev.name, ms: ev.ms, ...(ev.error ? { error: String(ev.error).slice(0, 120) } : {}) }); },
      onRun: (rec) => { record = rec; } });
    let error = null;
    try { await host.screening.screen(site.inputs, place); } catch (e) { error = String(e?.stack || e).slice(0, 600); }
    t.end = Date.now();
    const run = record?.tobler_run;
    return Response.json({
      site: site.id, error,
      // In a Worker, Date.now() only moves on after I/O, so these are wall times around awaits, not CPU time.
      ms: { load_core: t.core - t.start, screen: t.end - t.core, total: t.end - t.start },
      net,
      tools: tools.length, tool_errors: tools.filter((x) => x.error).length,
      run: run ? { checked: run.checked?.length, not_checked: run.checked?.filter((c) => /not checked/i.test(c.result)).length,
        flags: run.flags?.length, evidence: record.features?.filter((f) => f.properties?.role === "evidence").length,
        record_bytes: JSON.stringify(record).length } : null,
    });
  },
};
