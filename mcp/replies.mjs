// What an MCP host's model reads back from each tool (B6). Plain functions, no Worker or Node APIs, so tests and the
// Worker share them. A reply has `content` (text the host's model reads) and `structuredContent` (the same as JSON).
// The text says which figures are Tobler's, measured in code, so the host's model quotes them rather than reworking them.

export const KEPT_DAYS = 90;
const SOURCE_NOTE = "Figures are measured in code by Tobler from the sources named; quote them as given.";

export const links = (base, id) => ({ report: `${base}/report?run=${id}`, briefing: `${base}/video?run=${id}` });

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// A flag can cite several kinds of thing (main roads and a railway; schools and a hospital), and its line gives the
// nearest of them all. Said alone, that figure reads as true of each (fault 58, Rob's first MCP session: "the railway
// at 1.09 km" was the A836; the railway was 1.3 km). So each kind's own nearest is listed too, from the evidence: a
// name and a distance per dataset, nearest first. Count lines ("Main roads: 2 within 2 km…") are left out.
const kindOf = (ds) => String(ds || "").split(";")[0].replace(/^OpenStreetMap:\s*/, "").replace(/\s*\(.*$/, "").replace(/,.*$/, "").trim();
const COUNT_LINE = /:\s*(\d+ within|on the site:|none )/;
// A flag cites only some features, so a kind's nearest cited feature isn't always its nearest: a count line from one
// source names the nearest the check found, and wins when it's closer (grounding rerun, 6 Dec, R6: the check said
// "nearest Laverhay Cottage, enclosure … (on site)", the flag's list said Poldean at 10 m, and the host flagged the
// disagreement). A count line that joins sources ("main roads; B roads") can't say which kind its nearest is, so it
// isn't used.
const nearestNamed = (name) => {
  const m = /;\s*nearest\s+(.+)$/.exec(String(name || ""));
  return m ? m[1].replace(/\s*\([^()]*\)\s*$/, "").replace(/,\s*[\d.,]+\s*(?:m|km)\s*$/, "").trim() : "";
};
const oneSource = (ds) => !/;\s/.test(String(ds || "").replace(/\([^()]*\)/g, ""));
export function nearestOfEach(flag) {
  const best = new Map();
  for (const e of flag?.evidence || []) {
    if (e.traced === false || e.distance_km == null || !e.dataset || COUNT_LINE.test(e.name || "")) continue;
    const k = kindOf(e.dataset);
    if (!k) continue;
    if (!best.has(k) || e.distance_km < best.get(k).distance_km) best.set(k, e);
  }
  for (const e of flag?.evidence || []) {
    if (e.traced === false || e.distance_km == null || !COUNT_LINE.test(e.name || "") || !oneSource(e.dataset)) continue;
    const k = kindOf(e.dataset), name = nearestNamed(e.name);
    if (k && name && best.has(k) && e.distance_km < best.get(k).distance_km) best.set(k, { ...e, name });
  }
  if (best.size < 2) return "";
  const km = (d) => (d === 0 ? "on or touching the site" : d < 1 ? `${Math.round(d * 1000)} m` : `${Math.round(d * 100) / 100} km`);
  return [...best].sort((a, b) => a[1].distance_km - b[1].distance_km).map(([k, e]) => `${e.name}, ${km(e.distance_km)} (${k})`).join("; ");
}

// A run's detail as an MCP host reads it (faults 57 and 61, 5 Dec). The page's run id ("R1", counted per
// conversation) means nothing here, where every call starts afresh: the stored run_id is the run's name. And there
// are no settings through MCP, so text that points to them says what is true here instead.
const NO_SETTINGS = [
  [/off unless switched on in Settings/gi, "left out (non-commercial data isn't used through this connection)"],
  [/Tobler leaves it out unless the person switches on non-commercial data in settings\.?[^"]*/gi, "Non-commercial data isn't used through this connection."],
  [/\(non-commercial licence, off\)/gi, "(non-commercial licence, not used here)"],
  [/,? ?off in Settings/gi, ", not used here"],
  [/left out unless switched on in settings for non-commercial use/gi, "not used through this connection"],
  [/\s*\(e\.g\. WDPA\)/g, ""],
  // The run's own judgement can still write it in its own words ("so switch it on in Settings if you want it").
  [/[,;]?\s*(so\s+)?(you can\s+)?switch(ed)?\s+(it\s+|them\s+)?on\s+in\s+settings[^.;]*/gi, ""],
  // An instruction for Tobler's own analyst inside a reason ("Report it as not checked, not as none"), often cut short.
  [/\.?\s*Report it as not checked[^"]*$/i, "."],
];
const fix = (t) => NO_SETTINGS.reduce((x, [re, to]) => x.replace(re, to), t);
const walkStrings = (v) => (typeof v === "string" ? fix(v) : Array.isArray(v) ? v.map(walkStrings) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walkStrings(x)])) : v);
export function forHost(detail) {
  const { run, ...rest } = detail || {};
  return walkStrings(rest);
}

// A screen's reply: the headline, the flags with where each is and its source, what wasn't checked and why, and links.
export function screenText(detail, { id = null, base = "", when = null, place = null, mapOffer = false } = {}) {
  const d = detail || {};
  const L = [];
  const date = when ? new Date(when).toUTCString().slice(5, 16) : null;
  L.push(`Screened ${d.site}${place?.area_km2 != null && !place?.where ? ` (${place.area_km2} km²)` : ""} for ${d.asset || "a site of unknown type"}${date ? ` on ${date}` : ""}. Scope: ${d.scope}. Distances: ${d.distances}.`);
  if (place?.where) L.push(`Where: ${place.where}.`);
  if (d.decision?.value) L.push(`Decision: ${d.decision.value}${d.decision.why ? ` (${d.decision.why})` : ""}.`);
  if (d.headline) L.push(`Headline: ${d.headline}`);
  const flags = d.flags || [];
  L.push("", flags.length ? `Flags (${flags.length}):` : "No flags.");
  for (const f of flags) {
    L.push(`- ${f.risk}${f.where ? ` (${f.where})` : ""}${f.source ? `. Source: ${String(f.source).replace(/^Source:\s*/, "")}` : ""}`);
    const each = nearestOfEach(f);
    if (each) L.push(`  Nearest of each: ${each}.`);
  }
  const checked = d.checked || [];
  const not = checked.filter((c) => c.result === "not checked");
  L.push("", `Checked ${plural(checked.length, "source")}; ${not.length ? `${not.length} not checked, so nothing is known from them (not checked is not "none"):` : "every source answered."}`);
  for (const c of not) L.push(`- ${c.dataset}${c.publisher ? ` (${c.publisher})` : ""}: ${c.why || "no answer"}`);
  if (d.data_gaps?.length) L.push("", "Gaps:", ...d.data_gaps.map((g) => `- ${g}`));
  if (id && base) {
    const l = links(base, id);
    L.push("", `Report: ${l.report}`, `Briefing (narrated, with a map): ${l.briefing}`,
      `run_id: ${id}. Kept for ${KEPT_DAYS} days; anyone with these links can open them.`);
    // Offered, never forced (Rob, 6 Dec): only where the host can show the map view.
    if (mapOffer) L.push(`A map of the site and findings can be shown in the conversation with show_map (run_id ${id}): offer it, and show it only if the person wants it.`);
  } else L.push("", "This run is too big to store, so it has no links; get_run can't read it later either.");
  L.push("", SOURCE_NOTE);
  return L.join("\n");
}

export function planText(plan) {
  const w = plan.will || {};
  const p = plan.place || {};
  if (w.unknown) return `The plan for ${p.name} can't be worked out here: ${w.unknown}. screen_place will say why if it can't run.`;
  return [
    `Plan for ${p.name}${p.where ? ` (${p.where})` : p.area_km2 != null ? ` (${p.area_km2} km²)` : ""}: a constraints screen for ${w.asset_label || "a site of unknown type"}.`,
    `${plural(w.checks || 0, "check")}, out to ${w.furthest_km} km (${w.range})${w.inside ? ", inside the area only" : ""}${w.offshore ? ", offshore" : ""}.`,
    w.no_data ? `${plural(w.no_data, "check")} ${w.no_data === 1 ? "has" : "have"} no data source for this place, so ${w.no_data === 1 ? "it" : "they"} will come back "not checked".` : "Every check has a data source for this place.",
    ...(w.footprint_note ? [w.footprint_note] : []),
    `Show this plan to the person and ask before running screen_place, with plan_id ${plan.plan_id}. If anything changes first (the site, what's planned, the distances), make a new plan and show it: screen_place won't run a plan the person hasn't seen.`,
  ].join("\n");
}

export function briefingText(b, { id, base }) {
  if (b?.not_available) return b.not_available;
  const said = (b?.scenes || []).map((s) => `${s.title}: ${s.text}`).join("\n\n");
  return `${said}\n\nAbout ${Math.round((b.seconds || 0) / 60 * 10) / 10} minutes spoken. Play it with a map and voice: ${links(base, id).briefing}\nThe briefing is written by code from the run, not by a model; quote it rather than rewording its figures.`;
}

// Any tool's result as an MCP tool result.
export function toolResult(text, structured) {
  return { content: [{ type: "text", text }], ...(structured && typeof structured === "object" && !Array.isArray(structured) ? { structuredContent: structured } : {}) };
}
export const toolError = (message) => ({ content: [{ type: "text", text: message }], isError: true });
