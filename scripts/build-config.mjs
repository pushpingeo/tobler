// Configuration, step 1 (6 Dec 2026): splits catalogue/checks.json into check, practice and bindings, as files under
// catalogue/config/ (js/countryconfig.js says what each holds and puts them back together). checks.json stays the
// source until switch-over day, so lines are still added there in today's format; scripts/stamp.mjs runs this, and
// test/countryconfig.test.mjs fails if the files are out of date or don't put back together exactly.
// Run: node scripts/build-config.mjs          (writes catalogue/config/*.json)
//      node scripts/build-config.mjs --check  (exits 1 if they're out of date)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG_PARTS, CONFIG_CHECKS, configPath } from "../js/countryconfig.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "catalogue/checks.json";

// Which file a source's region belongs in: where the data is. A region not listed here stops the build with a message
// saying where to add it (one line), rather than landing somewhere by guess.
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
  throw new Error(`${checkId}: a source's region "${region}" isn't in scripts/build-config.mjs REGION_PART; add it to the file it belongs in (uk, world, eu or us)`);
};

// The country a file's practice is for: a run finds practice by the countries its site is in (describe.countries).
// Only countries have practice; a wider region (world, eu) never does.
const COUNTRY = { uk: "United Kingdom" };
const FILE_ABOUT = {
  uk: "The United Kingdom: its practice (keyed by where the site is) and the layers that answer checks for its nations, councils and waters (keyed by where the data is).",
  world: "Layers with worldwide or tropical coverage (OpenStreetMap, global datasets). No practice: a wider region has none.",
  eu: "Layers covering the EU or European seas. No practice yet.",
  us: "Layers covering the United States. No practice yet: US checks use Tobler's default.",
};
// Status (design C: draft → reviewed → evaluated). The UK was evaluated as a whole by the replay gate, not binding by
// binding; the wider files' layers answer UK gate sites too (OSM, EMODnet), but haven't been reviewed for elsewhere.
const STATUS = {
  uk: { status: "evaluated", how: "the replay gate, as a whole (8 sites, 60 of 93 must facts); not reviewed binding by binding" },
  world: { status: "draft", how: "layers used by UK gate sites; not reviewed for other countries" },
  eu: { status: "draft", how: "layers used by UK gate sites at sea; not reviewed for other countries" },
  us: { status: "draft", how: "never evaluated" },
};

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sha = (text) => createHash("sha1").update(text).digest("hex").slice(0, 8);

// source: checks.json parsed; text: its bytes (for generated_from). Returns { checks, uk, world, eu, us } as objects.
export function splitCatalogue(source, text = JSON.stringify(source)) {
  const from = `${SOURCE}@${source.version ?? "?"} sha1:${sha(text)}`;
  const parts = Object.fromEntries(CONFIG_PARTS.map((p) => [p, { bindings: {}, gaps: {} }]));
  const ids = new Set();
  const checks = source.checks.map((c) => {
    const where = [];
    (c.sources || []).forEach((s, order) => {
      const p = partOf(s.region, c.id);
      if (!where.includes(p)) where.push(p);
      const kind = s.pending ? "gaps" : "bindings";
      let id = `${p}.${c.id}.${slug(s.region)}`;
      for (let n = 2; ids.has(id); n++) id = `${p}.${c.id}.${slug(s.region)}-${n}`;
      ids.add(id);
      (parts[p][kind][c.id] ||= []).push({ id, order, ...s });
    });
    const out = {};
    for (const [k, v] of Object.entries(c)) out[k === "sources" ? "bound_in" : k] = k === "sources" ? where : v;
    return out;
  });
  // UK practice: today's reach and must for every check that can apply in the UK (all but US-only ones), grouped
  // where they share numbers and reason. Its source is the reach_why text as written; its basis isn't classified yet.
  const groups = new Map();
  for (const c of source.checks) {
    const cs = c.applies?.countries;
    if (cs?.length && !cs.includes("United Kingdom")) continue;
    const key = JSON.stringify([c.reach_km, c.must, c.reach_why ?? null]);
    if (!groups.has(key)) groups.set(key, { checks: [], reach_km: c.reach_km, must: c.must, why: c.reach_why ?? null,
      basis: null, source: c.reach_why ? "as written in why (catalogue/checks.json reach_why); basis not yet classified" : "none recorded" });
    groups.get(key).checks.push(c.id);
  }
  const head = { schema: "tobler-config/0", about: "", generated_from: from };
  const areas = source.areas;
  // Keep today's top-level order (about, version, fields, topics, checks, areas) so the catalogue goes back exactly.
  const out = { checks: { schema: "tobler-config-checks/0", generated_from: from } };
  for (const [k, v] of Object.entries(source)) out.checks[k === "areas" ? "areas_in" : k] = k === "checks" ? checks : k === "areas" ? "uk" : v;
  for (const p of CONFIG_PARTS) {
    out[p] = { ...head, about: FILE_ABOUT[p], part: p, ...(COUNTRY[p] ? { country: COUNTRY[p] } : {}), version: `${source.version ?? "?"}-${sha(text)}`, ...STATUS[p],
      ...(p === "uk" ? { regions: areas ?? null, practice: [...groups.values()] } : { practice: [] }),
      bindings: parts[p].bindings, gaps: parts[p].gaps };
  }
  return out;
}

const fileText = (obj) => `${JSON.stringify(obj, null, 1)}\n`;
const pathOf = (name) => (name === "checks" ? CONFIG_CHECKS : configPath(name));

// The files as they should be, from the source on disk.
export function expectedFiles() {
  const text = readFileSync(join(root, SOURCE), "utf8");
  const split = splitCatalogue(JSON.parse(text), text);
  return Object.fromEntries(Object.entries(split).map(([name, obj]) => [pathOf(name), fileText(obj)]));
}

// The files that differ from what the source makes; write: put them right.
export function syncConfig({ write = false } = {}) {
  const want = expectedFiles();
  const stale = Object.entries(want).filter(([rel, t]) => !existsSync(join(root, rel)) || readFileSync(join(root, rel), "utf8") !== t).map(([rel]) => rel);
  if (write) {
    mkdirSync(join(root, "catalogue/config"), { recursive: true });
    for (const rel of stale) writeFileSync(join(root, rel), want[rel]);
  }
  return stale;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const check = process.argv.includes("--check");
  const stale = syncConfig({ write: !check });
  if (check && stale.length) { console.error(`catalogue/config is out of date (${stale.join(", ")}): run node scripts/build-config.mjs`); process.exit(1); }
  console.log(!stale.length ? "catalogue/config is up to date" : check ? "" : `wrote ${stale.join(", ")}`);
}
