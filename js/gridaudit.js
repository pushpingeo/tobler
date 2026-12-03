// Grid labels follow the run's CRS (invariant 11, CLAUDE.md). Reads finished outputs back as text (a map sheet's SVG,
// the report's HTML, the data pack's files) and checks every coordinate label and every declared coordinate system
// against the run record's presentation_crs. It returns faults; it never fixes anything.
//
// Written on its own, not with js/presentation.js's gridLabel: a checker that called the formatter would agree with
// it whatever it wrote. Used by test/gridlabels.test.mjs and by scripts/browser-sheet.mjs on the drawn page. No DOM.

// What a label in each unit looks like. Only metres so far; any other unit is a fault until it's added here and in
// js/presentation.js together.
const UNITS = { metre: { plural: "metres", qgis: "meters", suffix: { e: "mE", n: "mN" } } };

// A whole number, grouped in threes with spaces ("5 724 000") or not grouped ("5724000"), and at most a unit after it.
const LABEL = /^(\d{1,3}(?: \d{3})+|\d+)(?: (\S+))?$/;

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
// JSON with keys in order, so a record that went through a share link compares by content, not by key order.
const canonical = (v) => JSON.stringify(v ?? null, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const words = (markup) => markup.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// Why a label isn't a whole number of the run's units, in words, or null if it is one.
function badLabel(text, axis, u) {
  if (/\d[.,]\d/.test(text) && !/^\d{1,3}(,\d{3})+$/.test(text.split(" ")[0])) return `"${text}" has a decimal part: grid labels are whole ${u.plural} (decimal kilometres?)`;
  if (/^\d{1,3}(,\d{3})+/.test(text)) return `"${text}" is grouped with commas, which read as decimals in much of Europe: group with spaces or not at all`;
  const m = LABEL.exec(text);
  if (!m) return `"${text}" isn't a whole number of ${u.plural}`;
  if (m[2] && m[2] !== u.suffix[axis]) {
    const other = axis === "e" ? u.suffix.n : u.suffix.e;
    return m[2] === other ? `"${text}" carries ${other} on the ${axis === "e" ? "easting" : "northing"} edge (axes swapped)` : `"${text}" is labelled in ${m[2]}, not ${u.suffix[axis]}`;
  }
  return null;
}

// One map sheet's SVG. name: how the fault names it ("sheet 1: around the site").
export function auditSheet(svg, pc, name = "sheet") {
  const faults = [], fault = (what) => faults.push(`${name}: ${what}`);
  const group = /<g class="ticks"([^>]*)>([\s\S]*?)<\/g>/.exec(svg);
  if (!group) return [`${name}: no coordinate ticks (a map sheet always has them)`];
  if (!pc?.code) return [`${name}: ticks are drawn, but the run records no presentation coordinate system`];
  if (!pc.axis_units) return [`${name}: ticks are drawn, but the run doesn't record its grid's units`];
  const u = UNITS[pc.axis_units];
  if (!u) return [`${name}: the run's grid is in ${pc.axis_units}, which this check can't read labels in`];
  const a = attrs(group[1]);
  if (+a["data-epsg"] !== +pc.code) fault(`ticks drawn in EPSG:${a["data-epsg"] || "?"}, but the run's coordinate system is EPSG:${pc.code}`);
  if (a["data-units"] !== pc.axis_units) fault(`ticks drawn in ${a["data-units"] || "unstated units"}, but the run's grid is in ${pc.axis_units}`);
  const interval = +a["data-interval"], [e0, n0, e1, n1] = (a["data-ground"] || "").split(",").map(Number);
  if (!(interval > 0)) fault("the ticks don't say their interval");
  if (![e0, n0, e1, n1].every(Number.isFinite)) fault("the ticks don't say the ground they cover");
  const range = { e: [e0, e1], n: [n0, n1] }, seen = { e: 0, n: 0 };
  for (const t of group[2].matchAll(/<text([^>]*)>([^<]*)<\/text>/g)) {
    const axis = (/class="tick-([en])"/.exec(t[1]) || [])[1], text = t[2].trim();
    if (!axis) { fault(`a label in the ticks says neither easting nor northing: "${text}"`); continue; }
    seen[axis]++;
    const why = badLabel(text, axis, u);
    if (why) { fault(why); continue; }
    const v = +text.split(" ").filter((w) => /^\d+$/.test(w)).join("");
    if (interval > 0 && v % interval !== 0) fault(`"${text}" isn't on the ${interval} m interval`);
    const [lo, hi] = range[axis];
    if (Number.isFinite(lo) && (v < lo || v > hi)) fault(`"${text}" is outside the frame's ${axis === "e" ? "eastings" : "northings"} (${Math.round(lo)} to ${Math.round(hi)}): wrong units or wrong grid`);
  }
  if (!seen.e || !seen.n) fault(`no ${!seen.e ? "easting" : "northing"} labels`);
  // The statement in the panel names the same system and units.
  const said = words(svg);
  if (!said.includes(`(EPSG:${pc.code})`)) fault(`the coordinate statement doesn't name EPSG:${pc.code}`);
  const every = /Ticks every [^.]*?, in (\w+)\./.exec(said);
  if (!every) fault("no \"Ticks every …, in …\" statement");
  else if (every[1] !== u.plural) fault(`the statement says the ticks are in ${every[1]}, but the run's grid is in ${u.plural}`);
  return faults;
}

// The report's HTML. Its maps carry no ticks (cartography skill 0.6); its method names the run's system.
export function auditReport(html, pc) {
  const faults = [];
  if (/class="ticks"/.test(html)) faults.push("report: a report map carries coordinate ticks (report maps have none)");
  const line = /Coordinates shown in [^<]*?\(EPSG:(\d+)\)/.exec(words(html));
  if (pc?.code) {
    if (!line) faults.push(`report: the method doesn't say coordinates are shown in EPSG:${pc.code}`);
    else if (+line[1] !== +pc.code) faults.push(`report: says coordinates are shown in EPSG:${line[1]}, but the run's system is EPSG:${pc.code}`);
  } else if (line) faults.push(`report: names EPSG:${line[1]}, but the run records no presentation coordinate system`);
  return faults;
}

// The data pack's files ({ path: text or bytes }, as js/datapack.js's buildPack returns them). The QGIS project is in
// the run's system and units, or in WGS 84 with the README saying why the run's couldn't be used.
export function auditPack(files, pc) {
  const faults = [], fault = (what) => faults.push(`data pack: ${what}`);
  const file = (end) => Object.entries(files).find(([p]) => p.endsWith(end))?.[1];
  const qgs = file(".qgs"), readme = file("README.txt") || "", run = file("run.json");
  if (!qgs) return ["data pack: no QGIS project"];
  const project = (/<projectCrs>[\s\S]*?<authid>EPSG:(\d+)<\/authid>/.exec(qgs) || [])[1];
  const canvas = (/<destinationsrs>[\s\S]*?<authid>EPSG:(\d+)<\/authid>/.exec(qgs) || [])[1];
  const units = (/<mapcanvas[^>]*>[\s\S]*?<units>([^<]*)<\/units>/.exec(qgs) || [])[1];
  if (project !== canvas) fault(`the QGIS project's CRS (EPSG:${project}) and its map canvas's (EPSG:${canvas}) differ`);
  const fellBack = +project === 4326 && /couldn't be used/.test(readme);
  if (fellBack) {
    if (units !== "degrees") fault(`the QGIS project is in WGS 84 but its map units are ${units}`);
  } else if (!pc?.code) fault(`the QGIS project is in EPSG:${project}, but the run records no presentation coordinate system`);
  else {
    if (+project !== +pc.code) fault(`the QGIS project is in EPSG:${project}, but the run's system is EPSG:${pc.code}`);
    const u = UNITS[pc.axis_units];
    if (!u) fault(`the run's grid units (${pc.axis_units || "not recorded"}) can't be checked`);
    else if (units !== u.qgis) fault(`the QGIS project's map units are ${units}, but the run's grid is in ${u.plural}`);
    if (!readme.includes(`(EPSG:${pc.code})`)) fault(`the README doesn't name EPSG:${pc.code}`);
  }
  if (run) {
    const back = JSON.parse(run).tobler_run?.presentation_crs ?? JSON.parse(run).presentation_crs;
    if (canonical(back) !== canonical(pc)) fault("run.json's presentation_crs isn't the run's");
  }
  return faults;
}

// Everything one run put out, against its record. Faults across outputs (two sheets in different systems, a sheet
// and a pack that disagree) show up as each one disagreeing with the record.
export function auditOutputs({ record, sheets = [], report = null, pack = null }) {
  const pc = (record.tobler_run || record).presentation_crs || null;
  return [
    ...sheets.flatMap((s, i) => auditSheet(typeof s === "string" ? s : s.svg, pc, typeof s === "string" ? `sheet ${i + 1}` : s.name)),
    ...(report != null ? auditReport(report, pc) : []),
    ...(pack ? auditPack(pack, pc) : []),
  ];
}
