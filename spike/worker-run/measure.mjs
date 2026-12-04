// Spike (4 Dec 2026, not for main): CPU time and memory of one sealed screen, in Node, with the network on and the
// model faked. A Worker can't time its own CPU (its clock stands still while code runs), so Node stands in: same V8,
// same core. Run one site per process so memory is the site's own:
//   node measure.mjs --site=R1            (needs ATLAS_MCP_KEY for the atlas; without it checks go unanswered)
//   node --max-old-space-size=128 measure.mjs --site=R1   (does it fit a Worker's 128 MB?)
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import { loadCore, createCore } from "../../js/core.js";
import * as R from "../../js/reference.js";
import { atlasCall } from "../../scripts/atlas-client.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const arg = (k, d = null) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const id = String(arg("site", "R1")).toUpperCase();
const json = (p) => JSON.parse(readFileSync(ROOT + p, "utf8"));
const read = async (p, kind) => (kind === "text" ? readFileSync(ROOT + p, "utf8") : json(p));
const UA = { "User-Agent": "tobler-worker-spike/0.1 (+https://github.com/pushpingeo/tobler)" };
const EMPTY = "```json\n{\"decision\":\"\",\"decision_why\":\"\",\"flags\":[],\"data_gaps\":[],\"checked\":[]}\n```";

let peakHeap = 0;
const sample = () => { peakHeap = Math.max(peakHeap, v8.getHeapStatistics().used_heap_size); };
const timer = setInterval(sample, 20);

const net = { fetches: 0, failed: 0, bytes: 0, biggest: 0, hosts: {} };
const counted = async (u, opts = {}) => {
  net.fetches++;
  const host = new URL(u).host;
  net.hosts[host] = (net.hosts[host] || 0) + 1;
  try {
    const r = await fetch(u, { ...opts, headers: { ...UA, ...(opts.headers || {}) } });
    const buf = await r.arrayBuffer();
    net.bytes += buf.byteLength; net.biggest = Math.max(net.biggest, buf.byteLength);
    sample();
    return new Response(buf, { status: r.status, headers: r.headers });
  } catch (e) { net.failed++; throw e; }
};
let atlasCalls = 0;
const atlas = process.env.ATLAS_MCP_KEY ? async (n, a) => { atlasCalls++; return atlasCall(n, a); } : null;

const site = json("eval/replay/sites.json").sites.find((s) => s.id === id);
const cpu0 = process.cpuUsage();
const t0 = Date.now();
const data = await loadCore(read, {});
const fc = json(`eval/replay/${site.id}/site.geojson`);
const place = { id: `spike-${site.id}`, name: site.name, alias: "Area 1", feature: { type: "Feature", properties: {}, geometry: fc.features[0].geometry },
  origin: { method: "file", file: "site.geojson", note: "worker spike" }, status: "accepted", edits: [] };
const list = [place];
let record = null;
const host = {
  ref: R.createReference(async (n) => json(`data/ref/${n}.json`)), headers: UA, list, epsg: null, firms: null,
  transformationChoice: () => "choose", esriLicence: () => false, nonCommercial: () => false,
  fetchFn: counted, atlas,
  places: () => list, findPlace: (n) => list.find((p) => p.name.toLowerCase() === String(n).toLowerCase()),
  addFindings() {}, showFindings: () => ({ shown: 0 }), clearFindings() {},
  personSaid: () => `Screen ${site.name}`, lastPersonText: () => `Screen ${site.name}`,
};
const callClaude = async () => ({ content: [{ type: "text", text: EMPTY }], usage: { input_tokens: 0, output_tokens: 0 }, stop_reason: "end_turn" });
createCore({ data, host, callClaude, model: "spike-fake", onRun: (rec) => { record = rec; } });
let error = null;
try { await host.screening.screen(site.inputs, place); } catch (e) { error = String(e?.stack || e).slice(0, 400); }
sample();
clearInterval(timer);
const cpu = process.cpuUsage(cpu0);
const run = record?.tobler_run;
console.log(JSON.stringify({
  site: id, error,
  wall_ms: Date.now() - t0,
  cpu_ms: Math.round((cpu.user + cpu.system) / 1000),
  peak_heap_mb: +(peakHeap / 1048576).toFixed(1),
  max_rss_mb: +(process.resourceUsage().maxRSS / 1024).toFixed(1),
  net: { ...net, bytes_mb: +(net.bytes / 1048576).toFixed(2), biggest_mb: +(net.biggest / 1048576).toFixed(2) }, atlas_calls: atlasCalls,
  run: run ? { checked: run.checked?.length, not_checked: run.checked?.filter((c) => /not checked/i.test(c.result)).length, flags: run.flags?.length,
    evidence: record.features?.filter((f) => f.properties?.role === "evidence").length, record_mb: +(JSON.stringify(record).length / 1048576).toFixed(2) } : null,
}));
