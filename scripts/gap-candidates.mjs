// Gaps the atlas may now answer (Rob, 9 Dec 2026): every check line in the configuration that is still a gap (pending,
// not "not published"), searched in the atlas with the check's own search words over the gap's own region. A record
// that isn't bound anywhere yet is listed as a candidate, for a Tobler chat to read and bind (fields, coverage, licence,
// the gate). Nothing is bound from here. Scotland's Local Landscape Areas sat in the atlas from 29 Nov to 9 Dec without
// a binding: this is the step that was missing.
// Run: ATLAS_MCP_KEY=… node scripts/gap-candidates.mjs > candidates.md   (the weekly digest runs it too)
import { readFileSync } from "node:fs";
import * as turf from "../js/vendor/turf.js";

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const PARTS = ["uk", "world", "eu", "us", "nl", "au"];
const AREAS = ["uk", "nl", "au"];

// Every gap line a check still has, with its region's box. Pure: tested in test/gapcandidates.test.mjs.
export function openGaps({ checks, parts, areas }) {
  const byName = new Map();
  for (const a of areas) for (const f of a.features) byName.set(f.properties.name, f);
  const label = new Map(checks.checks.map((c) => [c.id, c]));
  const bound = new Set(Object.values(parts).flatMap((p) => Object.values(p.bindings || {}).flat().map((b) => b.atlas_id)).filter(Boolean));
  const out = [];
  for (const [part, cfg] of Object.entries(parts)) {
    for (const [id, gaps] of Object.entries(cfg.gaps || {})) {
      const check = label.get(id);
      if (!check) continue;
      for (const g of gaps) {
        if (g.not_published) continue;
        const shapes = (g.in || []).map((n) => byName.get(n)).filter(Boolean);
        const bbox = shapes.length ? turf.bbox(turf.featureCollection(shapes)) : g.extent || null;
        if (!bbox) continue;
        out.push({ part, gap: g.id, check: id, label: check.label, region: g.region, why: g.pending, words: check.search || [check.label], bbox: bbox.map((x) => +x.toFixed(3)) });
      }
    }
  }
  return { gaps: out, bound };
}

// The candidates for each gap: records the search returned that no binding uses yet.
export function candidatesFor(results, bound, max = 3) {
  const seen = new Set();
  return results.filter((r) => r?.id && !bound.has(r.id) && !seen.has(r.id) && seen.add(r.id)).slice(0, max)
    .map((r) => ({ id: r.id, title: r.title || "", publisher: r.publisher || "", licence: Array.isArray(r.licence) ? r.licence.join("; ") : String(r.licence || "not stated") }));
}

export function markdown(rows, { at = new Date().toISOString().slice(0, 10) } = {}) {
  const hit = rows.filter((r) => r.candidates.length);
  const L = [`## Gaps the atlas may now answer (${at})`, "",
    `*Worked out in code (scripts/gap-candidates.mjs): ${rows.length} open gap lines searched with each check's own words over its region; ${hit.length} have records no binding uses yet. A candidate isn't a fix: a Tobler chat reads its fields, coverage and licence, binds it and runs the gate.*`, ""];
  if (!hit.length) L.push("None this week.");
  for (const r of hit) {
    L.push(`- **${r.label}, ${r.region}** (\`${r.gap}\`; now: ${r.why})`);
    for (const c of r.candidates) L.push(`  - \`${c.id}\` ${c.title} (${c.publisher}; ${c.licence.slice(0, 90)})`);
  }
  const failed = rows.filter((r) => r.error);
  if (failed.length) L.push("", `Searches that failed: ${failed.map((r) => r.gap).join(", ")}.`);
  return `${L.join("\n")}\n`;
}

export async function gapCandidates(call, { onlyParts = null } = {}) {
  const checks = read("catalogue/config/checks.json");
  const parts = Object.fromEntries(PARTS.map((p) => [p, read(`catalogue/config/${p}.json`)]));
  const areas = AREAS.map((a) => read(`data/ref/${a}-areas.json`));
  const { gaps, bound } = openGaps({ checks, parts, areas });
  const rows = [];
  for (const g of gaps.filter((x) => !onlyParts || onlyParts.includes(x.part))) {
    try {
      const got = [];
      for (const text of g.words.slice(0, 2)) got.push(...((await call("find_datasets", { text, bbox: g.bbox, capability: "query", limit: 10 }))?.results || []));
      rows.push({ ...g, candidates: candidatesFor(got, bound) });
    } catch (e) { rows.push({ ...g, candidates: [], error: String(e.message || e).slice(0, 120) }); }
  }
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { atlasCall } = await import("./atlas-client.mjs");
  const only = process.argv[2] ? process.argv[2].split(",") : null;
  process.stdout.write(markdown(await gapCandidates(atlasCall, { onlyParts: only })));
}
