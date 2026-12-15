// The proxy probe (loose-ends H23, for R30 "the atlas finds; Tobler keeps", Rob 15 Dec). Read-only.
// Today every layer Tobler reads goes through the atlas's fetch_features: the atlas's Worker asks the publisher on a
// server. Before Tobler reads publishers itself, this measures what would change. For every layer the configuration
// binds by atlas_id, side by side:
//   - direct: the publisher's own service (ArcGIS REST, WFS, OGC API Features) asked from this machine, with an
//     Origin of https://asktobler.com, so the answer also says whether a browser would be allowed to read it (CORS);
//   - atlas: fetch_features for the same box.
// A test box: 1 km around a feature the layer gave directly; without one, the binding file's country.
//   node scripts/probe-direct.mjs [--only <id,id>] [--out <folder>]     (needs ATLAS_MCP_KEY)
// Writes results.json and summary.md to --out (default eval/direct-probe/<date>/).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { boundIds } from "./atlas-contract.mjs";
import { atlasCall } from "./atlas-client.mjs";
import { boxKm } from "../js/measure.js";

export const ORIGIN = "https://asktobler.com";
const UA = "Tobler direct-read probe (github.com/pushpingeo/tobler; read-only, one-off)";
const TIMEOUT = 30000;
// Rough country boxes, only for asking the atlas where the publisher gave no feature to centre on.
export const COUNTRY_BOX = {
  "uk.json": [-8.7, 49.8, 1.8, 60.9], "world.json": [-8.7, 49.8, 1.8, 60.9], "anchors.json": [-8.7, 49.8, 1.8, 60.9],
  "nl.json": [3.3, 50.7, 7.3, 53.6], "au.json": [112, -44, 154, -10], "us.json": [-125, 24, -66, 50], "eu.json": [-10, 35, 30, 70],
};
const PREF = ["arcgis-featureserver", "arcgis-mapserver", "ogc-api-features", "wfs", "geojson"];
const HOSTED = /(^|\.)asktobler\.(com|io)$|atlas-mcp|robdunfey\.workers\.dev$|r2\.dev$/i;

// An ArcGIS endpoint's layer address: the url when it already ends in a layer number, else url/layer.
export function arcgisLayerUrl(url, layer) {
  const u = String(url).replace(/\/+$/, "");
  if (/\/(MapServer|FeatureServer)\/\d+$/i.test(u)) return u;
  return /\/(MapServer|FeatureServer)$/i.test(u) && layer !== "" && layer != null ? `${u}/${layer}` : u;
}

// A box grown `km` around a point, by js/measure.js (invariant 2), for the test only.
export const boxAround = ([lon, lat], km = 1) => boxKm([lon, lat, lon, lat], km).map((v) => Math.round(v * 1e5) / 1e5);

// The first position in an ArcGIS JSON or GeoJSON geometry.
export function firstPoint(g) {
  if (!g) return null;
  if (typeof g.x === "number") return [g.x, g.y];
  const arr = g.rings || g.paths || g.points || g.coordinates;
  let a = arr;
  while (Array.isArray(a) && Array.isArray(a[0])) a = a[0];
  return Array.isArray(a) && typeof a[0] === "number" ? [a[0], a[1]] : null;
}

// What the comparison says, in one word.
export function verdict(d, a) {
  if (d.hosted) return a.ok ? "atlas-hosted" : "atlas-hosted, failing";
  if (d.ok && a.ok) return d.cors ? "browser ok" : "server only";
  if (!d.ok && a.ok) return "atlas only";
  if (d.ok && !a.ok) return d.cors ? "direct only (browser ok)" : "direct only (server)";
  return "both fail";
}

async function get(url) {
  const t0 = Date.now();
  const r = await fetch(url, { headers: { origin: ORIGIN, "user-agent": UA, accept: "application/json, application/geo+json, */*" }, signal: AbortSignal.timeout(TIMEOUT), redirect: "follow" });
  const text = await r.text();
  const acao = r.headers.get("access-control-allow-origin");
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, ms: Date.now() - t0, cors: acao === "*" || acao === ORIGIN, acao, json, text: text.slice(0, 200) };
}

const errOf = (r) => r.json?.error ? `${r.json.error.code || ""} ${r.json.error.message || ""}`.trim() : r.status >= 400 ? `HTTP ${r.status}` : !r.json ? `not JSON: ${r.text.replace(/\s+/g, " ").slice(0, 80)}` : null;

// Ask the publisher directly. Returns { ok, cors, count, point, ms, error, protocol, url }.
export async function direct(ep, box) {
  const out = { protocol: ep.protocol, url: ep.url, host: (() => { try { return new URL(ep.url).hostname; } catch { return ""; } })() };
  if (HOSTED.test(out.host)) return { ...out, hosted: true, ok: false };
  try {
    if (ep.protocol.startsWith("arcgis")) {
      const L = arcgisLayerUrl(ep.url, ep.layer);
      let point = null, r;
      if (!box) {
        r = await get(`${L}/query?where=1%3D1&outFields=&returnGeometry=true&outSR=4326&resultRecordCount=1&f=json`);
        if (errOf(r)) { // older servers refuse resultRecordCount: one object id instead
          const ids = await get(`${L}/query?where=1%3D1&returnIdsOnly=true&f=json`);
          const id = ids.json?.objectIds?.[0];
          if (id == null) return { ...out, ok: false, cors: r.cors, error: errOf(r) || errOf(ids) || "no features", ms: r.ms };
          r = await get(`${L}/query?objectIds=${id}&returnGeometry=true&outSR=4326&f=json`);
        }
        if (errOf(r)) return { ...out, ok: false, cors: r.cors, error: errOf(r), ms: r.ms };
        point = firstPoint(r.json.features?.[0]?.geometry);
        if (!point) return { ...out, ok: true, cors: r.cors, count: 0, error: "answered, but gave no feature with a position", ms: r.ms };
        box = boxAround(point);
      }
      const c = await get(`${L}/query?where=1%3D1&geometry=${box.join(",")}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&returnCountOnly=true&f=json`);
      if (errOf(c)) return { ...out, ok: false, cors: c.cors, error: errOf(c), ms: c.ms, point, box };
      return { ...out, ok: true, cors: c.cors, count: c.json.count ?? null, ms: c.ms, point, box };
    }
    if (ep.protocol === "ogc-api-features") {
      const base = String(ep.url).replace(/\/items\/?$/, "").replace(/\/+$/, "");
      let point = null;
      if (!box) {
        const r = await get(`${base}/items?limit=1&f=json`);
        if (errOf(r)) return { ...out, ok: false, cors: r.cors, error: errOf(r), ms: r.ms };
        point = firstPoint(r.json.features?.[0]?.geometry);
        if (!point) return { ...out, ok: true, cors: r.cors, count: 0, error: "answered, but gave no feature with a position", ms: r.ms };
        box = boxAround(point);
      }
      const c = await get(`${base}/items?bbox=${box.join(",")}&limit=100&f=json`);
      if (errOf(c)) return { ...out, ok: false, cors: c.cors, error: errOf(c), ms: c.ms, point, box };
      return { ...out, ok: true, cors: c.cors, count: c.json.numberMatched ?? c.json.features?.length ?? null, ms: c.ms, point, box };
    }
    if (ep.protocol === "wfs") {
      const tn = ep.details?.type_name || ep.layer;
      const base = `${String(ep.url).split("?")[0]}?service=WFS&version=2.0.0&request=GetFeature&typeNames=${encodeURIComponent(tn)}&outputFormat=${encodeURIComponent("application/json")}&srsName=${encodeURIComponent("urn:ogc:def:crs:OGC:1.3:CRS84")}`;
      let point = null;
      if (!box) {
        const r = await get(`${base}&count=1`);
        if (errOf(r)) return { ...out, ok: false, cors: r.cors, error: errOf(r), ms: r.ms };
        point = firstPoint(r.json.features?.[0]?.geometry);
        if (!point) return { ...out, ok: true, cors: r.cors, count: 0, error: "answered, but gave no feature with a position", ms: r.ms };
        box = boxAround(point);
      }
      const c = await get(`${base}&count=100&bbox=${box.join(",")},${encodeURIComponent("urn:ogc:def:crs:OGC:1.3:CRS84")}`);
      if (errOf(c)) return { ...out, ok: false, cors: c.cors, error: errOf(c), ms: c.ms, point, box };
      return { ...out, ok: true, cors: c.cors, count: c.json.numberMatched ?? c.json.totalFeatures ?? c.json.features?.length ?? null, ms: c.ms, point, box };
    }
    const r = await get(ep.url); // a plain file
    return { ...out, ok: !errOf(r), cors: r.cors, error: errOf(r), ms: r.ms, count: r.json?.features?.length ?? null };
  } catch (e) {
    return { ...out, ok: false, error: String(e.name === "TimeoutError" ? "timed out (30 s)" : e.cause?.code || e.message).slice(0, 120) };
  }
}

async function atlasSide(id, box) {
  const t0 = Date.now();
  try {
    const r = await atlasCall("fetch_features", { id, bbox: box, limit: 100 }, { timeoutMs: 60000 });
    return { ok: true, returned: r?.returned ?? r?.features?.length ?? 0, ms: Date.now() - t0 };
  } catch (e) { return { ok: false, error: String(e.message).slice(0, 160), ms: Date.now() - t0 }; }
}

async function probeOne(id, files) {
  let rec = null, recErr = null;
  for (let i = 0; i < 2 && !rec; i++) { try { rec = await atlasCall("get_dataset", { id }); } catch (e) { recErr = e.message; } }
  if (!rec) return { id, files, verdict: "no record", error: recErr };
  const eps = (rec.endpoints || []).filter((e) => PREF.includes(e.protocol)).sort((a, b) => PREF.indexOf(a.protocol) - PREF.indexOf(b.protocol));
  const base = { id, files, title: rec.title, publisher: rec.publisher, protocols: (rec.endpoints || []).map((e) => e.protocol) };
  if (!eps.length) return { ...base, verdict: "no readable endpoint" };
  // The first endpoint that answers directly; each is tried in the atlas's order of preference.
  let d = null;
  for (const ep of eps) { d = await direct(ep, null); if (d.ok || d.hosted) break; }
  const box = d.box || COUNTRY_BOX[files[0].split("/").pop()] || COUNTRY_BOX["uk.json"];
  const a = await atlasSide(id, box);
  const v = verdict(d, a);
  const agree = d.ok && a.ok && d.count != null ? (Math.min(d.count, 100) === a.returned ? "same" : d.count > 0 && a.returned === 0 ? "atlas empty" : d.count === 0 && a.returned > 0 ? "direct empty" : "differ") : null;
  return { ...base, verdict: v, agree, box, direct: d, atlas: a };
}

export function summarise(rows) {
  const by = (k) => rows.reduce((m, r) => (m[k(r)] = (m[k(r)] || 0) + 1, m), {});
  const v = by((r) => r.verdict);
  const lines = [`# Direct reads against the atlas (${new Date().toISOString().slice(0, 16)}Z)`, "",
    `${rows.length} layers bound by atlas_id. Asked directly from a GitHub runner (not Cloudflare) with Origin ${ORIGIN}, and through the atlas's fetch_features for the same box.`, "",
    "| Verdict | Layers |", "|---|---|", ...Object.entries(v).sort((x, y) => y[1] - x[1]).map(([k, n]) => `| ${k} | ${n} |`), ""];
  const ag = by((r) => r.agree || "n/a");
  lines.push("Feature counts where both answered (direct capped at 100 to match the atlas's limit):", "", ...Object.entries(ag).map(([k, n]) => `- ${k}: ${n}`), "");
  const hosts = {};
  for (const r of rows.filter((r) => r.direct && !r.direct.hosted)) {
    const h = r.direct.host || "?"; hosts[h] ||= { n: 0, browser: 0, server: 0, fail: 0 };
    hosts[h].n++; if (r.direct.ok && r.direct.cors) hosts[h].browser++; else if (r.direct.ok) hosts[h].server++; else hosts[h].fail++;
  }
  lines.push("## By publisher server", "", "| Host | Layers | Browser ok | Server only | Direct fails |", "|---|---|---|---|---|",
    ...Object.entries(hosts).sort((x, y) => y[1].n - x[1].n).map(([h, s]) => `| ${h} | ${s.n} | ${s.browser} | ${s.server} | ${s.fail} |`), "");
  const worry = rows.filter((r) => ["atlas only", "both fail", "no record", "no readable endpoint", "atlas-hosted, failing"].includes(r.verdict) || ["atlas empty", "direct empty"].includes(r.agree));
  lines.push("## To look at", "", "| Layer | Files | Verdict | Direct | Atlas |", "|---|---|---|---|---|",
    ...worry.map((r) => `| ${r.id} ${String(r.title || "").slice(0, 50)} | ${r.files.map((f) => f.split("/").pop()).join(", ")} | ${r.verdict}${r.agree ? ` (${r.agree})` : ""} | ${r.direct ? `${r.direct.protocol || ""} ${r.direct.ok ? `count ${r.direct.count}` : r.direct.error || ""}` : r.error || ""} | ${r.atlas ? (r.atlas.ok ? `returned ${r.atlas.returned}` : r.atlas.error) : ""} |`));
  return lines.join("\n") + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const only = arg("--only")?.split(",").filter(Boolean);
  const outDir = arg("--out") || join("eval", "direct-probe", new Date().toISOString().slice(0, 10));
  const root = new URL("..", import.meta.url).pathname;
  const all = [...boundIds(root)].filter(([id]) => !only || only.includes(id));
  const queue = [...all], rows = [];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const [id, files] = queue.shift();
      const row = await probeOne(id, files);
      rows.push(row);
      console.log(`${rows.length}/${all.length} ${id} ${row.verdict}${row.agree ? ` (${row.agree})` : ""} ${row.direct?.host || ""}`);
    }
  }));
  rows.sort((a, b) => a.id.localeCompare(b.id));
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "results.json"), JSON.stringify(rows, null, 1));
  const md = summarise(rows);
  writeFileSync(join(outDir, "summary.md"), md);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  console.log(md);
}
