// Real runs as fixtures, for checking the outputs (report, map series, data pack) on real geometry before Rob sees
// them (agreed 29 Nov). Reads the run.json from data packs Rob downloaded and keeps them in test/fixtures/runs/.
// The repo is public, so a feature keeps its shape only where the data pack's own copy rule says its licence is open
// (js/datapack.js, with the tick box off). Others keep their properties and lose their shape, as a pack's links-only
// rows do. Shapes Tobler made (the site, budget areas) stay.
// Run: node scripts/build-run-fixtures.mjs <unzipped pack folder or run.json> ...
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, basename } from "node:path";
import { copyRule } from "../js/datapack.js";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = join(ROOT, "test/fixtures/runs"); mkdirSync(OUT, { recursive: true });
const FROM_SOURCES = new Set(["evidence", "added"]); // roles whose shapes come from a publisher
const round = (g) => JSON.parse(JSON.stringify(g, (k, v) => (typeof v === "number" && k !== "distance_km" ? Math.round(v * 1e7) / 1e7 : v)));

const findRun = (p) => (statSync(p).isDirectory() ? readdirSync(p).flatMap((n) => findRun(join(p, n))) : basename(p) === "run.json" ? [p] : []);
const index = [];
for (const path of process.argv.slice(2).flatMap(findRun)) {
  const rec = JSON.parse(readFileSync(path, "utf8"));
  let kept = 0, stripped = 0;
  const features = rec.features.map((f) => {
    if (!FROM_SOURCES.has(f.properties?.role) || !f.geometry) return f;
    if (copyRule(f.properties.licence).copy) { kept++; return f; }
    stripped++;
    return { ...f, geometry: null, properties: { ...f.properties, fixture_note: "shape left out: licence not confirmed open" } };
  });
  const slug = basename(path.replace(/\/run\.json$/, "")).replace(/^tobler-R\d+-/, "").replace(/-data$/, "");
  writeFileSync(join(OUT, `${slug}.json`), JSON.stringify(round({ ...rec, features })));
  index.push({ slug, name: rec.tobler_run.site?.name, kind: rec.tobler_run.kind, features: features.length, shapes_kept: kept, shapes_left_out: stripped,
    finished_at: rec.tobler_run.finished_at });
  console.log(`${slug}: ${features.length} features, ${kept} source shapes kept, ${stripped} left out (licence)`);
}
const old = (() => { try { return JSON.parse(readFileSync(join(OUT, "index.json"), "utf8")); } catch { return []; } })();
const all = [...old.filter((o) => !index.some((n) => n.slug === o.slug)), ...index].sort((a, b) => a.slug.localeCompare(b.slug));
writeFileSync(join(OUT, "index.json"), JSON.stringify(all, null, 1) + "\n");
