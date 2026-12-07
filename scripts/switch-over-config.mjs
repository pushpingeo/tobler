// Configuration switch-over (6–7 Dec 2026): run once. It turned the last catalogue/checks.json (kept, frozen, as
// test/fixtures/checks-before-switch-over.json) into the files under catalogue/config/, which are the source from
// then on: edit those. Until that day this script was scripts/build-config.mjs, which regenerated catalogue/config/
// from checks.json on every stamp (configuration step 1).
// What it changed from step 1's split, as design D has it (claude/configuration-design.md):
//   a check's reach_km, must and reach_why became default: { reach_km, must, why } (Tobler's default);
//   a layer's name_field, code_field, class_field and keep_fields became fields: { name, code, class, keep };
//   every layer (binding) got role: "primary", or "supplementary" where it was marked so (no fallback exists yet);
//   no line numbers: a check's lines are read in the order of its bound_in, each file's layers then its gaps;
//   no generated_from; each file has its own version label, starting at 1, and the run records a hash of it too.
// js/countryconfig.js puts the files back into the catalogue's old shape in memory, so nothing downstream changed.
// test/countryconfig.test.mjs checks that converting the frozen copy and putting it back gives it exactly.
// Run (only to redo the switch-over): node scripts/switch-over-config.mjs [--write]
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG_PARTS, CONFIG_CHECKS, configPath, CHECK_DEFAULT, FIELD_NAMES } from "../js/countryconfig.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const FROZEN = "test/fixtures/checks-before-switch-over.json";

// Which file a source's region belonged in: where the data is (as step 1 had it).
export const REGION_PART = {
  uk: ["England", "Scotland", "Wales", "Northern Ireland", "England and Wales", "Great Britain", "United Kingdom", "UK",
    "Scotland's seas", "England, Wales and Northern Ireland seas", "UK offshore, beyond 12 nm", "UK waters",
    "UK power cables (interconnectors)", "UK oil and gas pipelines", "Lambeth", "Derby", "Sheffield", "Clackmannanshire"],
  world: ["World", "Tropics"],
  eu: ["EU (not UK since 2021)", "European seas", "Europe outside the UK (CDDA)", "European seas and coasts (WDPA via EMODnet)",
    "EU waters and neighbouring seas"],
  us: ["United States", "US waters and coasts"],
};
const partOf = (region, checkId) => {
  for (const [p, list] of Object.entries(REGION_PART)) if (list.includes(region)) return p;
  throw new Error(`${checkId}: a source's region "${region}" isn't in REGION_PART`);
};

const COUNTRY = { uk: "United Kingdom" };
const FILE_ABOUT = {
  uk: "The United Kingdom: its practice (keyed by where the site is) and the layers that answer checks for its nations, councils and waters (keyed by where the data is).",
  world: "Layers with worldwide or tropical coverage (OpenStreetMap, global datasets). No practice: a wider region has none.",
  eu: "Layers covering the EU or European seas. No practice yet.",
  us: "Layers covering the United States. No practice yet: US checks use Tobler's default.",
};
const STATUS = {
  uk: { status: "evaluated", how: "the replay gate, as a whole (8 sites, 60 of 93 must facts); not reviewed binding by binding" },
  world: { status: "draft", how: "layers used by UK gate sites; not reviewed for other countries" },
  eu: { status: "draft", how: "layers used by UK gate sites at sea; not reviewed for other countries" },
  us: { status: "draft", how: "never evaluated" },
};
const ABOUT_FILES = "Tobler's configuration (switch-over, 7 Dec 2026): checks.json holds the checks (global); one file per country or wider region holds its practice (keyed by where the site is), its layers (bindings, keyed by where the data is) and its gaps. Edit these files; js/countryconfig.js reads them.";

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// A source as a layer line: id first, the field names folded into fields where name_field was, a role for a layer.
function toLine(id, s) {
  const out = { id };
  const fields = {};
  for (const [k, v] of Object.entries(FIELD_NAMES)) if (v in s) fields[k] = s[v];
  for (const [k, v] of Object.entries(s)) {
    if (Object.values(FIELD_NAMES).includes(k)) { if (!("fields" in out)) out.fields = fields; continue; }
    if (k === "supplementary" && !s.pending) continue; // a layer's becomes its role; a gap keeps it as it was
    out[k] = v;
  }
  if (!s.pending) out.role = s.supplementary ? "supplementary" : "primary";
  return out;
}

// A check as the checks file has it: Tobler's default folded in where reach_km was, bound_in where sources was.
function toCheck(c, boundIn) {
  const out = {};
  const def = {};
  for (const [k, v] of Object.entries(CHECK_DEFAULT)) if (v in c) def[k] = c[v];
  for (const [k, v] of Object.entries(c)) {
    if (Object.values(CHECK_DEFAULT).includes(k)) { if (!("default" in out)) out.default = def; continue; }
    out[k === "sources" ? "bound_in" : k] = k === "sources" ? boundIn : v;
  }
  return out;
}

// source: the catalogue in the old shape. Returns { checks, uk, world, eu, us } as objects.
export function convert(source) {
  const parts = Object.fromEntries(CONFIG_PARTS.map((p) => [p, { bindings: {}, gaps: {} }]));
  const ids = new Set();
  const checks = source.checks.map((c) => {
    const where = [];
    for (const s of c.sources || []) {
      const p = partOf(s.region, c.id);
      if (!where.includes(p)) where.push(p);
      let id = `${p}.${c.id}.${slug(s.region)}`;
      for (let n = 2; ids.has(id); n++) id = `${p}.${c.id}.${slug(s.region)}-${n}`;
      ids.add(id);
      (parts[p][s.pending ? "gaps" : "bindings"][c.id] ||= []).push(toLine(id, s));
    }
    return toCheck(c, where);
  });
  // The old order must come back from bound_in, then each file's layers, then its gaps: refuse if it wouldn't.
  for (const c of source.checks) {
    const got = (checks.find((x) => x.id === c.id).bound_in || []).flatMap((p) => [...(parts[p].bindings[c.id] || []), ...(parts[p].gaps[c.id] || [])]);
    const want = c.sources || [];
    if (got.length !== want.length || got.some((l, i) => l.region !== want[i].region || !!l.role === !!want[i].pending)) throw new Error(`${c.id}: its lines wouldn't come back in their old order`);
  }
  // UK practice: today's reach and must for every check that can apply in the UK, grouped where they share numbers
  // and reason (as step 1 wrote it).
  const groups = new Map();
  for (const c of source.checks) {
    const cs = c.applies?.countries;
    if (cs?.length && !cs.includes("United Kingdom")) continue;
    const key = JSON.stringify([c.reach_km, c.must, c.reach_why ?? null]);
    if (!groups.has(key)) groups.set(key, { checks: [], reach_km: c.reach_km, must: c.must, why: c.reach_why ?? null,
      basis: null, source: c.reach_why ? "as written in why (the check's default why); basis not yet classified" : "none recorded" });
    groups.get(key).checks.push(c.id);
  }
  const out = { checks: { schema: "tobler-config-checks/1", about_files: ABOUT_FILES } };
  for (const [k, v] of Object.entries(source)) {
    if (k === "version") out.checks.version = "10";
    else out.checks[k === "areas" ? "areas_in" : k] = k === "checks" ? checks : k === "areas" ? "uk" : v;
  }
  for (const p of CONFIG_PARTS) {
    out[p] = { schema: "tobler-config/1", about: FILE_ABOUT[p], part: p, ...(COUNTRY[p] ? { country: COUNTRY[p] } : {}), version: "1", ...STATUS[p],
      ...(p === "uk" ? { regions: source.areas ?? null, practice: [...groups.values()] } : { practice: [] }),
      bindings: parts[p].bindings, gaps: parts[p].gaps };
  }
  return out;
}

export const fileText = (obj) => `${JSON.stringify(obj, null, 1)}\n`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = convert(JSON.parse(readFileSync(join(root, FROZEN), "utf8")));
  const files = Object.entries(out).map(([name, obj]) => [name === "checks" ? CONFIG_CHECKS : configPath(name), fileText(obj)]);
  if (process.argv.includes("--write")) for (const [rel, t] of files) writeFileSync(join(root, rel), t);
  console.log(process.argv.includes("--write") ? `wrote ${files.map(([r]) => r).join(", ")}` : `would write ${files.map(([r]) => r).join(", ")} (add --write)`);
}
