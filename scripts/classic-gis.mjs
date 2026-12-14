// The classic-GIS figure (help/img/model-in-classic-gis.svg, shown on help/gis.html): its counts are read from the
// configuration a run reads (catalogue/config/checks.json), so the figure can't drift from it (Rob, 14 Dec, R13).
//   node scripts/classic-gis.mjs           rewrite the counts in the figure
//   node scripts/classic-gis.mjs --check   change nothing; fail if a count is out of date (npm test runs this)
// The layout and words are drawn by hand (first drawn 6 Dec 2026 by a script outside the repo); only the numbers move.
import { readFileSync, writeFileSync } from "node:fs";

const FIG = "help/img/model-in-classic-gis.svg";
const cfg = JSON.parse(readFileSync("catalogue/config/checks.json", "utf8"));
const checks = Array.isArray(cfg.checks) ? cfg.checks : Object.values(cfg.checks);
const by = (f) => checks.reduce((m, c) => m.set(f(c), (m.get(f(c)) || 0) + 1), new Map());
const answers = by((c) => c.answer), topics = by((c) => c.topic);
const plural = (n) => `${n} check${n === 1 ? "" : "s"}`;

// Each line of the figure that holds a count: its words, a pattern for the number, and the number now.
const lines = [
  [/>\d+ checks; not all apply everywhere</, `>${checks.length} checks; not all apply everywhere<`],
  [/>Proximity · \d+ checks?</, `>Proximity · ${plural(answers.get("count_by_band") || 0)}<`],
  [/>Class overlay · \d+ checks?</, `>Class overlay · ${plural(answers.get("classes") || 0)}<`],
  [/>Inside a zone · \d+ checks?</, `>Inside a zone · ${plural(answers.get("inside") || 0)}<`],
  [/>Value at the site · \d+ checks?</, `>Value at the site · ${plural(answers.get("value_at_site") || 0)}<`],
  [/>\d+ topics; each check has one</, `>${cfg.topics.length} topics; each check has one<`],
  ...cfg.topics.map((t) => [new RegExp(`>${t.label} · \\d+<`), `>${t.label} · ${topics.get(t.id) || 0}<`]),
];
const known = new Set(["count_by_band", "classes", "inside", "value_at_site"]);
const other = [...answers.keys()].filter((a) => !known.has(a));
if (other.length) throw new Error(`classic-gis: answer types the figure has no box for: ${other.join(", ")} (redraw it)`);

let svg = readFileSync(FIG, "utf8");
const was = svg;
for (const [re, now] of lines) {
  if (!re.test(svg)) throw new Error(`classic-gis: the figure has no line matching ${re} (a topic or box renamed? redraw it)`);
  svg = svg.replace(re, now);
}
if (process.argv.includes("--check")) {
  if (svg !== was) { console.error(`${FIG}'s counts are out of date with catalogue/config/checks.json: run node scripts/classic-gis.mjs`); process.exit(1); }
  console.log("classic-gis figure is current");
} else {
  writeFileSync(FIG, svg);
  console.log(svg === was ? "classic-gis figure already current" : `classic-gis figure updated (${checks.length} checks)`);
}
