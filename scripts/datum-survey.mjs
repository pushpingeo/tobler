// The datum survey (12 Dec 2026; geodesy design, phase B, in the claude.ai project): for every ArcGIS layer the UK,
// Dutch and Australian checks read, does the service's own WGS 84 (outSR=4326) agree with Tobler's transformation of
// the same features' native coordinates, or did it skip the datum shift? Diagnostic only: no answer changes. Uses the
// cross-check Tobler already has (js/crosscheck.js servicePairs + crossCheck). No Anthropic cost.
// Run by .github/workflows/datum-survey.yml (the workspace can't reach the services or apps.epsg.org). Writes
// data/datum-survey/results.json and summary.md.
//
// What it can't see: Tobler reads features through the atlas (fetch_features), so this tests the services, not how
// the atlas asks them; that's a question for the atlas chat. Hosted copies and non-ArcGIS layers are listed, not tested.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { crossCheck, servicePairs } from "../js/crosscheck.js";
import { atlasCall } from "./atlas-client.mjs";

const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const grids = json("catalogue/grids.json");
const UA = { "User-Agent": "tobler-datum-survey/1.0 (+https://github.com/pushpingeo/tobler)" };
const seen = new Map();
const epsg = ({ path, query = {} }) => {
  const q = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
  const key = `${path}?${q}`;
  if (!seen.has(key)) seen.set(key, (async () => {
    const r = await fetch(`https://apps.epsg.org/api/v1/${path}/${q.size ? `?${q}` : ""}`, { headers: { accept: "application/json", ...UA } });
    if (!r.ok) throw new Error(`EPSG answered ${r.status} for ${path}`);
    const t = await r.text();
    try { return JSON.parse(t); } catch { return t; }
  })());
  return seen.get(key);
};

// Every atlas layer a check reads, by file, with the checks that read it.
const layers = new Map();
for (const file of ["uk", "nl", "au"]) {
  const cfg = json(`catalogue/config/${file}.json`);
  for (const [check, lines] of Object.entries(cfg.bindings || {})) for (const l of lines) {
    if (!l.atlas_id) continue;
    const e = layers.get(l.atlas_id) || { id: l.atlas_id, file, title: l.record?.title || "", checks: [] };
    e.checks.push(check);
    layers.set(l.atlas_id, e);
  }
}
// Which layers: ONLY (comma-separated ids), or a line "only: id,id" in .github/datum-survey-request; else all.
const reqOnly = (() => { try { return (readFileSync(".github/datum-survey-request", "utf8").match(/^only:\s*(.+)$/m) || [])[1]; } catch { return null; } })();
const onlyList = process.env.ONLY || reqOnly || "";
const only = onlyList.trim() ? new Set(onlyList.split(",").map((x) => x.trim())) : null;
const rows = [];
for (const L of layers.values()) {
  if (only && !only.has(L.id)) continue;
  const row = { ...L, checks: [...new Set(L.checks)] };
  try {
    const d = await atlasCall("get_dataset", { id: L.id });
    row.title = d.title || row.title;
    row.publisher = d.publisher || null;
    const eps = d.endpoints || [];
    const arc = eps.find((e) => /arcgis|featureserver|mapserver/i.test(`${e.protocol} ${e.url || ""}`) && /\/(Feature|Map)Server\/\d+/i.test(e.url || ""));
    if (!arc) {
      row.result = "not tested";
      row.why = eps.length ? `not an ArcGIS layer (${[...new Set(eps.map((e) => e.protocol))].join(", ")})` : "no endpoint in the atlas (a hosted copy?)";
    } else {
      row.url = arc.url;
      const pairs = await servicePairs({ url: arc.url, n: 10, fetchFn: (u) => fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }) });
      row.native_crs = pairs.native_crs;
      if (pairs.native_crs === 4326 || pairs.native_crs === 4258 || pairs.native_crs === 4283 || pairs.native_crs === 7844) {
        row.result = "not tested";
        row.why = `stored in geographic EPSG:${pairs.native_crs}; no projection to undo (a datum difference of at most a couple of metres)`;
      } else if (!pairs.points.length) {
        row.result = "not tested";
        row.why = "no features came back";
      } else {
        const r = await crossCheck({ points: pairs.points, nativeCrs: pairs.native_crs, grids, epsg });
        if (r.error || !r.verdict) { row.result = "not tested"; row.why = r.error || "the cross-check gave no verdict"; rows.push(row); console.log(`not tested ${row.id}: ${row.why}`); continue; }
        Object.assign(row, { result: r.verdict, median_m: r.median_m, max_m: r.max_m, operation: r.operation, what: r.what, points: pairs.points.length, point_rows: r.points });
      }
    }
  } catch (e) {
    row.result = "error";
    row.why = String(e.message || e).slice(0, 200);
  }
  rows.push(row);
  console.log(`${String(row.result).padEnd(32)} ${row.file} ${row.id} ${row.title.slice(0, 60)}${row.median_m != null ? ` (median ${row.median_m} m)` : row.why ? ` — ${row.why}` : ""}`);
}

const count = (r) => rows.filter((x) => x.result === r).length;
const tested = rows.filter((x) => x.median_m != null);
const lines = [
  `# Datum survey, ${new Date().toISOString().slice(0, 10)}`,
  "",
  "Does each ArcGIS layer the checks read give the same WGS 84 as Tobler's own transformation of its native coordinates?",
  "",
  `- Layers: ${rows.length}. Tested: ${tested.length}. Agree: ${count("agree")}. **Skipped the datum shift: ${count("service skipped the datum shift")}.** Disagree otherwise: ${count("disagree")}. Not tested: ${count("not tested")}. Errors: ${count("error")}.`,
  "",
  "| Result | File | Layer | Native CRS | Median m | Checks |",
  "|---|---|---|---|---|---|",
  ...rows.sort((a, b) => a.result.localeCompare(b.result)).map((r) => `| ${r.result} | ${r.file} | ${r.title.replace(/\|/g, "/").slice(0, 70)} | ${r.native_crs ?? ""} | ${r.median_m ?? ""} | ${r.checks.join(", ")} |`),
  "",
  "Not tested and errors, with the reason:",
  "",
  ...rows.filter((r) => r.why).map((r) => `- ${r.file} ${r.id} ${r.title.slice(0, 60)}: ${r.why}`),
];
mkdirSync("data/datum-survey", { recursive: true });
const tag = only ? "-only" : "";
writeFileSync(`data/datum-survey/results${tag}.json`, JSON.stringify({ made: new Date().toISOString(), rows }, null, 1));
writeFileSync(`data/datum-survey/summary${tag}.md`, lines.join("\n") + "\n");
console.log(`\n${lines[4]}`);
