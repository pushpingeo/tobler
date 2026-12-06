// Configuration, step 1 (6 Dec 2026; design: claude/configuration-design.md, sections A to D and G). The catalogue in
// three parts, as files under catalogue/config/:
//   checks.json  the check, global: what it means, its answer, where it applies, and Tobler's default reach and must
//                (reach_km, must, reach_why: today's values, most from UK practice, and labelled so).
//   <country>.json, one per country or wider region (uk, world, eu, us):
//     practice   keyed by where the site is: reach and must per check, each with its why and source (uk only today).
//     bindings   keyed by where the data is: the layer that answers a check, its record, coverage and fields.
//     gaps       a check's region with no layer yet (today's "pending" sources), with the reason and who to ask.
// Until switch-over day the files are generated from catalogue/checks.json by scripts/build-config.mjs (run by
// scripts/stamp.mjs), so lines can still be added there in today's format. This file puts them back together into
// today's catalogue, exactly: test/countryconfig.test.mjs checks the result is byte-identical to checks.json, so the
// screen config's version, and every answer, are unchanged. Since step 1b (6 Dec) practice is applied at run time:
// js/reach.js resolveReaches takes it second, after Tobler's default, by the countries the site is in, and records each
// step; the test checks UK practice equals the default it replaces, so no UK answer changed.

// The country and region files, in the order they're read. A check's `bound_in` names the ones that hold its layers.
export const CONFIG_PARTS = ["uk", "world", "eu", "us"];
export const configPath = (part) => `catalogue/config/${part}.json`;
export const CONFIG_CHECKS = "catalogue/config/checks.json";

// Fields the generator adds to a binding or gap, taken off when the catalogue is put back together.
const ADDED = new Set(["id", "order"]);
const strip = (b) => Object.fromEntries(Object.entries(b).filter(([k]) => !ADDED.has(k)));

// checksFile: catalogue/config/checks.json; parts: { uk, world, eu, us } (the parsed files). Returns the catalogue in
// checks.json's shape. Throws if a check's layers aren't where its bound_in says, or two lines claim one position.
export function assembleCatalogue(checksFile, parts) {
  const lines = new Map(); // check id → [{ order, line, part }]
  for (const name of CONFIG_PARTS) {
    const f = parts?.[name];
    if (!f) throw new Error(`configuration: ${configPath(name)} is missing`);
    for (const kind of ["bindings", "gaps"]) {
      for (const [id, list] of Object.entries(f[kind] || {})) {
        for (const line of list) {
          if (!lines.has(id)) lines.set(id, []);
          lines.get(id).push({ order: line.order, line: strip(line), part: name });
        }
      }
    }
  }
  const known = new Set(checksFile.checks.map((c) => c.id));
  for (const id of lines.keys()) if (!known.has(id)) throw new Error(`configuration: layers for ${id}, which isn't a check`);
  const out = {};
  for (const [k, v] of Object.entries(checksFile)) {
    if (k === "generated_from" || k === "schema") continue;
    if (k === "areas_in") { out.areas = parts[v]?.regions ?? null; continue; }
    if (k !== "checks") { out[k] = v; continue; }
    out.checks = v.map((c) => {
      const mine = (lines.get(c.id) || []).sort((a, b) => a.order - b.order);
      mine.forEach((m, i) => { if (m.order !== i) throw new Error(`configuration: ${c.id} has layers out of order (${mine.map((x) => x.order).join(", ")})`); });
      const where = [...new Set(mine.map((m) => m.part))];
      const said = c.bound_in || [];
      if (where.length !== said.length || where.some((p) => !said.includes(p))) throw new Error(`configuration: ${c.id} says its layers are in ${said.join(", ") || "none"}, found in ${where.join(", ") || "none"}`);
      const check = {};
      for (const [k, x] of Object.entries(c)) {
        if (k === "bound_in") check.sources = mine.map((m) => m.line);
        else check[k] = x;
      }
      return check;
    });
  }
  return out;
}

// What the run needs from the files beyond the catalogue (step 1b, 6 Dec): each file's version and status, the practice
// keyed by the country it's for (where the site is), and which file each layer's region is in (where the data is), so a
// run can say which files it used. Goes into the screen config, so a practice change changes its version.
// files: { uk, world, eu, us } as read. Returns null without them (a host built the older way: Tobler's defaults only).
export function configParts(files) {
  if (!files || !CONFIG_PARTS.every((p) => files[p])) return null;
  const parts = {}, practice = {}, regions = {};
  for (const p of CONFIG_PARTS) {
    const f = files[p];
    parts[p] = { version: f.version ?? null, status: f.status ?? null, ...(f.country ? { country: f.country } : {}) };
    if (f.country && f.practice?.length) practice[f.country] = { part: p, version: f.version ?? null, status: f.status ?? null, rows: f.practice };
    for (const kind of ["bindings", "gaps"]) for (const list of Object.values(f[kind] || {})) for (const b of list) if (b.region != null) regions[b.region] = p;
  }
  return { parts, practice, regions };
}

// The files a run used: the practice of each country the site is in, and the file of every layer it planned. For the
// run record (config: [{ country, version, status, for }]); `country` is the file's name (uk, world, eu, us), as the
// design's example has it, with the country it's for where it has one.
export function configUsed(cp, { countries = [], regions = [] } = {}) {
  if (!cp) return [];
  const use = new Map();
  const add = (p, why) => { if (!use.has(p)) use.set(p, new Set()); use.get(p).add(why); };
  for (const c of countries) if (cp.practice[c]) add(cp.practice[c].part, "practice");
  for (const r of regions) if (cp.regions[r]) add(cp.regions[r], "layers");
  return CONFIG_PARTS.filter((p) => use.has(p)).map((p) => ({ country: p, ...(cp.parts[p].country ? { name: cp.parts[p].country } : {}),
    version: cp.parts[p].version, status: cp.parts[p].status, for: ["practice", "layers"].filter((w) => use.get(p).has(w)) }));
}

// Read everything with read(path, "json") and put the catalogue together: what js/core.js's loadCore calls.
export async function loadCatalogue(read) {
  const [checksFile, ...files] = await Promise.all([read(CONFIG_CHECKS, "json"), ...CONFIG_PARTS.map((p) => read(configPath(p), "json"))]);
  const parts = Object.fromEntries(CONFIG_PARTS.map((p, i) => [p, files[i]]));
  return { catalogue: assembleCatalogue(checksFile, parts), files: { checks: checksFile, ...parts } };
}
