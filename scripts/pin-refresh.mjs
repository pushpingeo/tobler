// Refreshing the pins (invariant 15, phase 3; claude/hosted-copies-pin-design-2026-12-16.md, "Refreshing: deliberate,
// logged, gated"): what's newer than each pin in catalogue/pins.json, checked, written as a new pins file and a
// catalogue/kept-log.md entry per item. Never run by a run; dispatched by hand (pin-refresh.yml), which then runs the
// shadow old pin against new (scripts/shadow-pins.mjs --old --new), adds what it saw to the log and pushes a branch for
// the gate and Rob's yes. Public reads only.
//   node scripts/pin-refresh.mjs [--only id,market] [--hash-osm] [--out folder] [--pins file]
// Newer: a hosted copy's newest conversion is the date in the atlas's current copy (data/f/<id>/index.json,
// atlas_source.converted); files.yml publishes a dated snapshot for each conversion. An OpenStreetMap market's newest
// release is the one its market manifest names; that release's own manifest is osm/<market>/<release>.json.
// Checked: a new snapshot's index and every tile against the index's hashes; a new release's manifest and every file's
// ETag and size against it (each file downloaded and hashed too with --hash-osm: about 70 GB for the US, so off by
// default; runs check ETag and size before every read anyway).
// Writes <out>/pins.json (the new pins, read still as before), <out>/log.md (the kept-log entry) and <out>/changes.json.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const day = new Date().toISOString().slice(0, 10);
const out = arg("--out") || `/tmp/pin-refresh-${day}`;
const only = arg("--only") ? new Set(arg("--only").split(",")) : null;
const hashOsm = process.argv.includes("--hash-osm");
const PAGES = "https://pushpingeo.github.io/ai-living-world-atlas/data/f/";
const FILES = "https://data.asktobler.com/files/";
const OSM = "https://data.asktobler.com/osm/";

const pins = json(arg("--pins") || "catalogue/pins.json");
const next = JSON.parse(JSON.stringify(pins));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const bytes = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const bare = (t) => String(t || "").replace(/^W\//, "").replace(/"/g, "");
async function streamSha(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const h = createHash("sha256");
  for await (const chunk of r.body) h.update(chunk);
  return h.digest("hex");
}
const changes = [], held = [], same = [];

// ---- hosted copies --------------------------------------------------------------------------------------------------
for (const [id, pin] of Object.entries(pins.hosted)) {
  if (only && !only.has(id) && !only.has(pin.atlas_folder)) continue;
  try {
    const cur = JSON.parse(await bytes(`${PAGES}${pin.atlas_folder}/index.json`));
    const date = cur.atlas_source?.converted;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) throw new Error("the atlas's current copy names no conversion date");
    if (date <= pin.snapshot) { same.push(`${pin.atlas_folder} ${pin.snapshot}`); continue; }
    const ib = await bytes(`${FILES}${pin.atlas_folder}/${date}/index.json`);
    const idx = JSON.parse(ib);
    if (idx.snapshot?.date !== date) throw new Error(`the snapshot's index says ${idx.snapshot?.date}, not ${date}`);
    let n = 0;
    for (const t of idx.tiles) {
      if (!/^[0-9a-f]{64}$/.test(t.sha256 || "")) throw new Error(`tile ${t.key} has no hash`);
      const b = await bytes(`${FILES}${pin.atlas_folder}/${date}/${t.key}.json.gz`);
      if (sha(b) !== t.sha256) throw new Error(`tile ${t.key} doesn't match its index`);
      n++;
    }
    const old = await bytes(`${FILES}${pin.atlas_folder}/${pin.snapshot}/index.json`).then((b) => JSON.parse(b), () => ({})); // an old pin from before snapshots: no counts to compare
    next.hosted[id] = { ...pin, snapshot: date, index_sha256: sha(ib), converted_now: date };
    changes.push({ kind: "hosted", id, title: pin.title, old: pin.snapshot, new: date, tiles_checked: n,
      features: [old.count ?? null, idx.count ?? null], licence: [old.atlas_source?.licence || null, idx.atlas_source?.licence || null],
      conversion: [old.atlas_source?.conversion ?? null, idx.atlas_source?.conversion ?? null] });
  } catch (e) { held.push({ kind: "hosted", id, title: pin.title, why: String(e.message || e).slice(0, 200) }); }
}

// ---- OpenStreetMap ---------------------------------------------------------------------------------------------------
const featuresOf = (m) => (!m.regions?.length ? null : m.regions.reduce((n, r) => n + Object.values(r.files).reduce((k, f) => k + (f.features || 0), 0), 0));
const oldestOf = (m) => [...new Set(m.regions.flatMap((r) => Object.values(r.files).map((f) => f.path.split("/")[0])))].sort()[0];
for (const [market, pin] of Object.entries(pins.osm)) {
  if (only && !only.has(market)) continue;
  try {
    const cur = JSON.parse(await bytes(`${OSM}${market}.json`));
    if (cur.release <= pin.release) { same.push(`osm ${market} ${pin.release}`); continue; }
    const mb = await bytes(`${OSM}${market}/${cur.release}.json`);
    const m = JSON.parse(mb);
    if (m.release !== cur.release) throw new Error(`the release manifest says ${m.release}, not ${cur.release}`);
    let n = 0;
    for (const r of m.regions) for (const f of Object.values(r.files)) {
      if (!f.features) continue;
      if (!f.etag || !f.size || !/^[0-9a-f]{64}$/.test(f.sha256 || "")) throw new Error(`${f.path} has no hashes in the release manifest`);
      const url = new URL(f.path, m.base ? new URL(m.base, `${OSM}${market}/${cur.release}.json`) : OSM).href;
      const h = await fetch(url, { method: "HEAD" });
      if (!h.ok) throw new Error(`${f.path}: HTTP ${h.status}`);
      if (bare(h.headers.get("etag")) !== bare(f.etag) || Number(h.headers.get("content-length")) !== f.size) throw new Error(`${f.path} isn't the file the manifest names`);
      if (hashOsm && (await streamSha(url)) !== f.sha256) throw new Error(`${f.path} doesn't match its SHA-256`);
      n++;
    }
    const old = await bytes(`${OSM}${market}/${pin.release}.json`).then((b) => JSON.parse(b), () => ({ regions: [] }));
    next.osm[market] = { release: m.release, manifest_sha256: sha(mb), oldest_folder: oldestOf(m) };
    changes.push({ kind: "osm", id: market, title: `OpenStreetMap copy, ${market}`, old: pin.release, new: m.release, files_checked: n, hashed: hashOsm,
      features: [featuresOf(old), featuresOf(m)], licence: [old.about || null, m.about || null], spec_version: [old.spec_version ?? null, m.spec_version ?? null],
      carried: m.carried || [], missing: m.missing || [] });
  } catch (e) { held.push({ kind: "osm", id: market, why: String(e.message || e).slice(0, 200) }); }
}

next.pinned = day;
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "pins.json"), `${JSON.stringify(next, null, 1)}\n`);
writeFileSync(join(out, "changes.json"), `${JSON.stringify({ at: new Date().toISOString(), changes, held, same }, null, 1)}\n`);
const pct = (a, b) => (a && b != null ? ` (${b >= a ? "+" : ""}${(((b - a) / a) * 100).toFixed(1)}%)` : "");
const lines = [`## ${day}: pins refreshed (pin-refresh), ${changes.length} moved, ${held.length} held, ${same.length} already newest`, ""];
for (const c of changes) {
  const lic = c.licence[0] == null ? "licence not known before" : c.licence[0] === c.licence[1] ? "licence unchanged" : `**licence changed**: ${c.licence[0]} → ${c.licence[1]}`;
  lines.push(`- ${c.id} ${c.title}: ${c.old} → ${c.new}; features ${c.features[0] ?? "not known"} → ${c.features[1]}${pct(c.features[0], c.features[1])}; ${lic}${c.kind === "hosted" ? `; ${c.tiles_checked} tiles checked against the index${JSON.stringify(c.conversion[0]) !== JSON.stringify(c.conversion[1]) ? `; conversion ${JSON.stringify(c.conversion[0])} → ${JSON.stringify(c.conversion[1])}` : ""}` : `; ${c.files_checked} files' ETag and size checked${c.hashed ? " and hashed" : ""}; spec ${c.spec_version.join(" → ")}${c.carried.length ? `; carried from an older release: ${c.carried.join(", ")}` : ""}`}`);
}
for (const h of held) lines.push(`- **held** ${h.id} ${h.title || ""}: ${h.why} (the pin stays where it was)`);
lines.push("", "The shadow, old pin against new: SHADOW", "");
writeFileSync(join(out, "log.md"), lines.join("\n"));
console.log(`${changes.length} moved, ${held.length} held, ${same.length} already newest`);
for (const h of held) console.log(`held ${h.id}: ${h.why}`);
