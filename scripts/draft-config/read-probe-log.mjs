// Reads an atlas-probe log (fetch_features calls made through scripts/atlas-call.mjs) and prints evidence entries in
// evidence.json's shape: { atlas_id: [{ box, returned, read, answer_cut?, fields_seen, values_seen }] }.
//   node scripts/draft-config/read-probe-log.mjs <log.txt> [--merge <run id>]
// --merge adds them to scripts/draft-config/evidence.json under layers (a layer's earlier reads are kept), noting the
// run in `runs`. values_seen keeps up to 6 distinct values per field, as the first probe did.
import { readFileSync, writeFileSync } from "node:fs";

const [path, ...rest] = process.argv.slice(2);
const text = readFileSync(path, "utf8").split("\n").map((l) => l.replace(/^\S+Z /, ""));
const out = {};
for (let i = 0; i < text.length; i++) {
  const m = text[i].match(/^>>> fetch_features (\{.*\})$/);
  if (!m) continue;
  const args = JSON.parse(m[1]);
  const body = text[i + 1] || "";
  let fc = null, cut = false;
  try { fc = JSON.parse(body); } catch { cut = true; }
  const entry = { box: args.bbox, returned: null, read: 0, ...(cut ? { answer_cut: true } : {}), fields_seen: [], values_seen: {} };
  if (fc) {
    entry.returned = fc.returned ?? fc.features?.length ?? 0;
    const feats = fc.features || [];
    entry.read = feats.length;
    const vals = {};
    for (const f of feats) for (const [k, v] of Object.entries(f.properties || {})) {
      if (v == null || v === "") continue;
      (vals[k] ||= new Set()).add(String(v));
    }
    entry.fields_seen = Object.keys(vals).sort();
    entry.values_seen = Object.fromEntries(entry.fields_seen.map((k) => [k, [...vals[k]].slice(0, 6)]));
    entry.licence_now = fc.licence ?? null;
  } else {
    const r = body.match(/"returned":(\d+)/);
    entry.returned = r ? +r[1] : null;
  }
  (out[args.id] ||= []).push(entry);
}
const mergeAt = rest.indexOf("--merge");
if (mergeAt >= 0) {
  const run = +rest[mergeAt + 1];
  const evPath = "scripts/draft-config/evidence.json";
  const ev = JSON.parse(readFileSync(evPath, "utf8"));
  ev.runs = [...new Set([...(ev.runs || [ev.run]), run])];
  for (const [id, reads] of Object.entries(out)) {
    // The licence the atlas answered with is for checking the seed, not part of the read.
    ev.layers[id] = [...(ev.layers[id] || []), ...reads.map(({ licence_now, ...r }) => ({ ...r, run }))];
  }
  writeFileSync(evPath, JSON.stringify(ev, null, 1) + "\n");
  console.log(`merged ${Object.keys(out).length} layers from run ${run}`);
} else console.log(JSON.stringify(out, null, 1));
