// Configuration (design: claude/configuration-design.md, sections A to D and G). The catalogue in three parts, as the
// files under catalogue/config/, which are the source since switch-over (7 Dec 2026; edit these):
//   checks.json  the check, global: what it means, its answer, where it applies, and Tobler's default
//                (default: { reach_km, must, why }; most taken from UK practice, and labelled so).
//   <country>.json, one per country or wider region (uk, world, eu, us):
//     practice   keyed by where the site is: reach and must per check, each with its why and source (uk only today).
//     bindings   keyed by where the data is: the layer that answers a check, its record, coverage, fields
//                ({ name, code, class, keep }) and role (primary, or supplementary).
//     gaps       a check's region with no layer yet, with the reason and who to ask.
// A check's bound_in lists the files that hold its lines, in the order they're read: each file's layers, then its
// gaps. This file puts them back into the catalogue's old shape in memory (sources on the check; reach_km, must and
// reach_why; name_field and the rest), so the code that reads the catalogue didn't change at switch-over. Practice is
// applied at run time (step 1b): js/reach.js resolveReaches takes it second, after Tobler's default, by the countries
// the site is in, and records each step. The files were made once from the last checks.json by
// scripts/switch-over-config.mjs; that checks.json is kept frozen in test/fixtures/.

// How a check's findings show on the map (checks.json "about_map").
export const MAP_WAYS = ["site", "drawn"];
// The country and region files, in the order they're read. nl and au are machine-made drafts (step b, 7 Dec:
// scripts/draft-country-config.mjs).
export const CONFIG_PARTS = ["uk", "world", "eu", "us", "nl", "au"];
export const configPath = (part) => `catalogue/config/${part}.json`;
export const CONFIG_CHECKS = "catalogue/config/checks.json";
// Tobler's default on a check, as the files name it → the catalogue's old names.
export const CHECK_DEFAULT = { reach_km: "reach_km", must: "must", why: "reach_why", kind: "kind" };
// What a counted check reports for a layer (identity review, 7 Dec; js/checks.js kindOf): items are counted; a network
// or coverage layer (NNN, residential land) is present or not, with the nearest and how much of the site it covers;
// lines are counted by name or by strand. On a check's default, overridden by a layer's own kind. Only on a
// count_by_band check: classes, inside and value answers count nothing.
export const KINDS = ["items", "network", "lines"];
// A layer's id_scheme (identity rule 2): two layers' codes are compared only when both declare the same scheme. A
// short lower-case name for the numbering, not a field name: "jncc-uk-site-code", "au-heritage-database-place-id".
export const ID_SCHEME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// A layer's fields, as the files name them → the catalogue's old names. say: the fields said beside a feature's name in the
// line the analyst reads (F118: a permit's kind and status), so a name alone never has to carry what the thing is.
// edition: the field naming the map edition a label was read off (F87): one works on several editions is counted once.
export const FIELD_NAMES = { name: "name_field", code: "code_field", class: "class_field", keep: "keep_fields", say: "say_fields", edition: "edition_field" };
export const ROLES = ["primary", "supplementary"];

// A layer or gap line back in the old shape: no id, fields unfolded where they were, supplementary from the role.
function fromLine(line, where) {
  const out = {};
  for (const [k, v] of Object.entries(line)) {
    if (k === "id" || k === "role") continue;
    if (k === "fields") {
      for (const [f, x] of Object.entries(v || {})) {
        if (!(f in FIELD_NAMES)) throw new Error(`configuration: ${line.id} has a field "${f}" (known: ${Object.keys(FIELD_NAMES).join(", ")})`);
        out[FIELD_NAMES[f]] = x;
      }
      continue;
    }
    out[k] = v;
  }
  if (line.kind != null && !KINDS.includes(line.kind)) throw new Error(`configuration: ${line.id} has kind ${JSON.stringify(line.kind)} (known: ${KINDS.join(", ")})`);
  if (line.id_scheme != null && !(typeof line.id_scheme === "string" && ID_SCHEME.test(line.id_scheme))) throw new Error(`configuration: ${line.id} has id_scheme ${JSON.stringify(line.id_scheme)} (lower-case words joined by hyphens)`);
  if (line.id_scheme != null && !line.fields?.code) throw new Error(`configuration: ${line.id} declares an id_scheme but has no code field`);
  if (where === "bindings") {
    if (!ROLES.includes(line.role)) throw new Error(`configuration: ${line.id} has role ${JSON.stringify(line.role)} (known: ${ROLES.join(", ")})`);
    if (line.pending) throw new Error(`configuration: ${line.id} is pending: it belongs in gaps`);
    if (line.role === "supplementary") out.supplementary = true;
  } else if (!line.pending) throw new Error(`configuration: ${line.id} is in gaps but isn't pending`);
  return out;
}

// checksFile: catalogue/config/checks.json; parts: { uk, world, eu, us } (the parsed files). Returns the catalogue in
// its old shape. Throws, rather than guessing, if a check's lines aren't where its bound_in says, a line names no
// check, or two lines share an id.
export function assembleCatalogue(checksFile, parts) {
  const lines = new Map(); // `${part} ${check id}` → { bindings, gaps }
  const ids = new Set();
  for (const name of CONFIG_PARTS) {
    const f = parts?.[name];
    if (!f) throw new Error(`configuration: ${configPath(name)} is missing`);
    for (const kind of ["bindings", "gaps"]) {
      for (const [id, list] of Object.entries(f[kind] || {})) {
        const key = `${name} ${id}`;
        if (!lines.has(key)) lines.set(key, { bindings: [], gaps: [], used: false });
        for (const line of list) {
          if (!line.id || ids.has(line.id)) throw new Error(`configuration: ${configPath(name)} has ${line.id ? `two lines ${line.id}` : `a line for ${id} with no id`}`);
          ids.add(line.id);
          lines.get(key)[kind].push(fromLine(line, kind));
        }
      }
    }
  }
  const known = new Set(checksFile.checks.map((c) => c.id));
  for (const key of lines.keys()) { const id = key.split(" ")[1]; if (!known.has(id)) throw new Error(`configuration: layers for ${id}, which isn't a check`); }
  const out = {};
  for (const [k, v] of Object.entries(checksFile)) {
    if (k === "schema" || k === "about_files" || k === "about_map") continue;
    if (k === "areas_in") { out.areas = parts[v]?.regions ?? null; continue; }
    if (k !== "checks") { out[k] = v; continue; }
    out.checks = v.map((c) => {
      const check = {};
      for (const [k, x] of Object.entries(c)) {
        if (k === "default") {
          for (const [d, y] of Object.entries(x || {})) {
            if (!(d in CHECK_DEFAULT)) throw new Error(`configuration: ${c.id}'s default has "${d}"`);
            if (d === "kind" && !KINDS.includes(y)) throw new Error(`configuration: ${c.id}'s default kind ${JSON.stringify(y)} (known: ${KINDS.join(", ")})`);
            check[CHECK_DEFAULT[d]] = y;
          }
          continue;
        }
        if (k !== "bound_in") { check[k] = x; continue; }
        check.sources = x.flatMap((p) => {
          const got = lines.get(`${p} ${c.id}`);
          if (!got || (!got.bindings.length && !got.gaps.length)) throw new Error(`configuration: ${c.id} says its layers are in ${p}, found none there`);
          got.used = true;
          return [...got.bindings, ...got.gaps];
        });
      }
      if (check.map != null && !MAP_WAYS.includes(check.map)) throw new Error(`configuration: ${c.id}'s map ${JSON.stringify(check.map)} (known: ${MAP_WAYS.join(", ")})`);
      if (check.answer !== "count_by_band" && (check.kind || check.sources.some((x) => x.kind))) throw new Error(`configuration: ${c.id} answers ${check.answer}, which counts nothing, so it takes no kind`);
      return check;
    });
  }
  for (const [key, got] of lines) if (!got.used && (got.bindings.length || got.gaps.length)) {
    const [p, id] = key.split(" ");
    throw new Error(`configuration: ${id} has layers in ${p}, which its bound_in doesn't list`);
  }
  return out;
}

// A stable 8-character hash of a file as read (FNV-1a over its JSON), the same in Node and the browser: what a run
// records next to a file's version label, so an edit without a new label still shows.
function hash8(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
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
    parts[p] = { version: f.version ?? null, hash: hash8(JSON.stringify(f)), status: f.status ?? null, ...(f.country ? { country: f.country } : {}) };
    if (f.country && f.practice?.length) practice[f.country] = { part: p, version: f.version ?? null, status: f.status ?? null, rows: f.practice };
    for (const kind of ["bindings", "gaps"]) for (const list of Object.values(f[kind] || {})) for (const b of list) {
      if (b.region == null) continue;
      if (regions[b.region] && regions[b.region] !== p) throw new Error(`configuration: the region "${b.region}" is in both ${regions[b.region]} and ${p}`);
      regions[b.region] = p;
    }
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
    version: cp.parts[p].version, hash: cp.parts[p].hash, status: cp.parts[p].status, for: ["practice", "layers"].filter((w) => use.get(p).has(w)) }));
}

// Experimental countries (H1; Rob, 12 Dec): a run that used the Netherlands', Australia's or the United States'
// configuration says so, in the same words on the run card, the report, MCP's replies and /help/checks. These three
// are drafts with no gate yet; the UK is evaluated, and world and European layers alone don't make a run experimental.
export const EXPERIMENTAL_PARTS = ["nl", "au", "us"];
const COUNTRY_WORDS = { nl: "the Netherlands", au: "Australia", us: "the United States" };
const listOf = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
// One country's sentence, for a page about that country (/help/checks).
export const experimentalWords = (part) => experimentalLine([{ country: part, status: "draft" }]);
// A run's line: from the configuration files it used (the record's tobler_run.config), or null.
export function experimentalLine(config) {
  const parts = EXPERIMENTAL_PARTS.filter((p) => (config || []).some((c) => c.country === p && c.status !== "evaluated"));
  if (!parts.length) return null;
  const many = parts.length > 1;
  return `Experimental: Tobler's checks for ${listOf(parts.map((p) => COUNTRY_WORDS[p]))} ${many ? "are drafts" : "are a draft"}, not yet tested against real projects there, and most of their distances are borrowed from UK practice. Treat the result as a first look.`;
}

// The same from a reader that returns parsed JSON at once (Node scripts and tests): read(path) → object.
export function catalogueSync(read) {
  const files = Object.fromEntries(CONFIG_PARTS.map((p) => [p, read(configPath(p))]));
  return { catalogue: assembleCatalogue(read(CONFIG_CHECKS), files), files: { checks: read(CONFIG_CHECKS), ...files } };
}

// Read everything with read(path, "json") and put the catalogue together: what js/core.js's loadCore calls.
export async function loadCatalogue(read) {
  const [checksFile, ...files] = await Promise.all([read(CONFIG_CHECKS, "json"), ...CONFIG_PARTS.map((p) => read(configPath(p), "json"))]);
  const parts = Object.fromEntries(CONFIG_PARTS.map((p, i) => [p, files[i]]));
  return { catalogue: assembleCatalogue(checksFile, parts), files: { checks: checksFile, ...parts } };
}
