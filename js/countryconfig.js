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
// screen config's version, and every answer, are unchanged. Practice is not applied yet (step 2: reach resolved in
// order, with where each number came from); the test checks UK practice equals the default it will replace.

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

// Read everything with read(path, "json") and put the catalogue together: what js/core.js's loadCore calls.
export async function loadCatalogue(read) {
  const [checksFile, ...files] = await Promise.all([read(CONFIG_CHECKS, "json"), ...CONFIG_PARTS.map((p) => read(configPath(p), "json"))]);
  const parts = Object.fromEntries(CONFIG_PARTS.map((p, i) => [p, files[i]]));
  return { catalogue: assembleCatalogue(checksFile, parts), files: { checks: checksFile, ...parts } };
}
