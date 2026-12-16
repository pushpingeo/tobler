// Refresh the kept records (invariant 15, phase 1): get_dataset for every atlas id the catalogue binds, written to
// catalogue/kept.json, with what changed added to catalogue/kept-log.md. Run only on purpose (keep-records.yml, by
// hand, on a branch); the branch is merged by a person, which is the "deliberate, logged step". Never run by a run.
// Usage: node scripts/keep-records.mjs [--only id,id] [--date YYYY-MM-DD] [--all-licences]
// --all-licences: list every binding whose licence differs from the atlas's, not only the ones new this refresh.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { atlasCall } from "./atlas-client.mjs";
import { boundIds, refreshKept, diffKept, bindingLicences, licenceDifferences, resolveLayer } from "../js/kept.js";
import { BOUNDARY_SOURCES } from "../js/boundaries.js";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const taken = arg("--date") || new Date().toISOString().slice(0, 10);
const only = arg("--only") ? new Set(arg("--only").split(",").map((s) => s.trim()).filter(Boolean)) : null;
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const KEPT = "catalogue/kept.json", LOG = "catalogue/kept-log.md";

const files = [...readdirSync("catalogue/config").filter((f) => f.endsWith(".json")).map((f) => json(`catalogue/config/${f}`)), json("catalogue/anchors.json")];
// Layers bound in code, not the catalogue (the boundaries tool's maritime boundaries).
const ids = [...new Set([...boundIds(files), ...BOUNDARY_SOURCES.map((x) => x.id).filter((x) => /^[0-9a-f]{16}$/.test(x))])].sort();
const before = existsSync(KEPT) ? json(KEPT).layers || {} : {};
const ask = only ? ids.filter((id) => only.has(id)) : ids;

const answers = new Map();
let i = 0;
const worker = async () => {
  while (i < ask.length) {
    const id = ask[i++];
    // Found by what Tobler kept (the atlas's lookup_layer, 16 Dec), falling back to the atlas id: a refresh doesn't
    // depend on the atlas's ids staying the same (its robustness plan, phase 2).
    const k = before[id];
    let how = { id, how: "atlas id", note: k?.service?.url ? null : "nothing kept to look up by" };
    if (k?.service?.url) {
      let look;
      try { look = await atlasCall("lookup_layer", { url: k.service.url, ...(k.service.layer ? { layer: k.service.layer } : {}), ...(k.title ? { title: k.title } : {}) }, { timeoutMs: 30000 }); }
      catch (e) { look = { error: e.message }; }
      how = resolveLayer(look, id);
    }
    const tries = [...new Set([how.id, id])];
    for (const rid of tries) {
      let got = null;
      for (let t = 0; t < 2 && !got; t++) {
        try { got = await atlasCall("get_dataset", { id: rid }, { timeoutMs: 30000 }); }
        catch (e) { if (t === 1) got = { error: e.message, not_found: /not found|unknown dataset|no such/i.test(e.message) }; }
      }
      const fell = rid !== how.id;
      answers.set(id, { ...got, resolved: fell ? { id, how: "atlas id", note: `${how.note ? `${how.note}; ` : ""}${how.id} didn't answer` } : how });
      if (!got.error) break;
    }
  }
};
await Promise.all(Array.from({ length: 6 }, worker));

// With --only, the layers not asked keep their entries as they are.
const fresh = refreshKept(before, ask, answers, taken);
const after = Object.fromEntries(ids.map((id) => [id, fresh[id] || before[id] || refreshKept({}, [id], new Map(), taken)[id]]));
writeFileSync(KEPT, `${JSON.stringify({ about: "What Tobler keeps for each layer it binds (invariant 15). Written by scripts/keep-records.mjs only; see catalogue/kept-log.md.", taken, layers: after }, null, 1)}\n`);

const changes = diffKept(before, after);
// Records the atlas now holds under another id, or says have moved or gone: a person repoints the binding.
const moved = Object.entries(after).filter(([, k]) => k.atlas_record || /moved|gone/.test(k.resolved_note || "")).map(([id, k]) => `- ${id} ${k.title || ""}: ${k.resolved_note || ""}${k.atlas_record ? ` (read from ${k.atlas_record})` : ""}`);
const found = Object.values(after).reduce((m, k) => ((m[k.resolved || "not read"] = (m[k.resolved || "not read"] || 0) + 1), m), {});
const unread = Object.entries(after).filter(([, k]) => k.atlas).map(([id, k]) => `- ${id} ${k.title || ""}: ${k.atlas}`);
const head = existsSync(LOG) ? readFileSync(LOG, "utf8") : "# Kept records: refresh log\n\nEach refresh of `catalogue/kept.json` (scripts/keep-records.mjs), newest first: what changed, per layer. A licence\nchange on a layer whose binding carries a person's decision (`licence_note`) means that decision is read again.\n";
// Where the atlas's licence differs from a binding's (Rob, 16 Dec): runs keep reading the binding's wording; the log
// names each difference new this refresh, so a person decides whether the binding should change.
const lic = licenceDifferences(before, after, bindingLicences(files));
const listAll = process.argv.includes("--all-licences");
const licLines = (listAll ? [...lic.fresh, ...licenceDifferences({}, after, bindingLicences(files)).fresh.filter((x) => !lic.fresh.some((y) => y.id === x.id && y.binding === x.binding))] : lic.fresh)
  .map((x) => `- ${x.id} ${x.title} (${x.binding}): the binding says "${x.binding_licence ?? "none"}", the atlas says "${x.atlas_licence ?? "none"}"${x.was !== undefined && x.was !== null && !listAll ? ` (was "${x.was}")` : ""}`);
const licSection = [
  "", `Licences: the atlas's differs from the binding's in ${lic.fresh.length} new case${lic.fresh.length === 1 ? "" : "s"} this refresh and ${lic.standing} standing (unchanged since the last refresh). Runs read the binding's.`,
  ...licLines];
const [title, ...rest] = head.split(/\n(?=## )/);
const section = [`## ${taken}: ${ask.length} asked, ${changes.length} changed, ${unread.length} not read`, "",
  ...(changes.length ? changes.map((c) => `- ${c.id} ${c.title}: ${c.changes.join("; ")}`) : ["No changes."]),
  ...(unread.length ? ["", "Not read from the atlas this time (old entry kept where there was one):", ...unread] : []), ...licSection,
  "", `Found by: ${Object.entries(found).map(([k, n]) => `${k} ${n}`).join(", ")}.`, ...(moved.length ? ["Moved, gone or under another id (repoint the binding):", ...moved] : []), ""].join("\n");
writeFileSync(LOG, [title.trimEnd() + "\n", section, ...rest].join("\n"));
console.log(`${ids.length} bound, ${ask.length} asked, ${changes.length} changed, ${unread.length} not read; licences: ${lic.fresh.length} new differences, ${lic.standing} standing`);
