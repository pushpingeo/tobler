// What an MCP host's model reads back from each tool (B6). Plain functions, no Worker or Node APIs, so tests and the
// Worker share them. A reply has `content` (text the host's model reads) and `structuredContent` (the same as JSON).
// The text says which figures are Tobler's, measured in code, so the host's model quotes them rather than reworking them.

import { KEPT_DAYS } from "../js/storedruns.js";
export { KEPT_DAYS };

// An archived site (the working set, step 6, 19 Dec; Rob's words). It's kept in the account but off the desk, so a
// host that names one is told plainly; nothing restores it silently. desk.archived holds names only (accountdesk.mjs).
export const archivedWords = (name) => `${name} is archived. Restore it on asktobler.com, or ask to restore it.`;
export const archivedNamed = (desk, name) => {
  const n = String(name ?? "").trim().toLowerCase();
  return n ? (desk?.archived || []).find((a) => String(a.name).toLowerCase() === n) || null : null;
};
const SOURCE_NOTE = "Figures are measured in code by Tobler from the sources named; quote them as given.";

export const links = (base, id) => ({ report: `${base}/report?run=${id}`, briefing: `${base}/video?run=${id}` });

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The nearest of each kind a flag cites (fault 58): written by the engine from the run's joins (js/nearestofeach.js,
// js/ntrrun.js getRun) as nearest_of_each. A detail from an older engine has none, so it's worked out here as before,
// by each evidence row's title.
import { nearestOfEach } from "../js/nearestofeach.js";
import { setMetric, areaMetric } from "../js/units.js";
import { releaseWords } from "../js/release.js";
export { nearestOfEach };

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
  L.push(`Screened ${d.site}${place?.area_km2 != null && !place?.where ? ` (${areaMetric(place.area_km2)})` : ""} for ${d.asset || "a site of unknown type"}${date ? ` on ${date}` : ""}. Scope: ${d.scope}. Distances: ${d.distances}.`);
  if (d.experimental) L.push(d.experimental); // NL, AU and the US (H1): js/countryconfig.js experimentalLine
  if (releaseWords(d.release)) L.push(`Made by ${releaseWords(d.release)}.`); // H6, 14 Dec: js/release.js
  if (place?.where) L.push(`Where: ${place.where}.`);
  if (d.decision?.value) L.push(`Decision: ${d.decision.value}${d.decision.why ? ` (${d.decision.why})` : ""}.`);
  if (d.headline) L.push(`Headline: ${d.headline}`);
  const flags = d.flags || [];
  L.push("", flags.length ? `Flags (${flags.length}):` : "No flags.");
  for (const f of flags) {
    L.push(`- ${f.risk}${f.where ? ` (${f.where})` : ""}${f.source ? `. Source: ${String(f.source).replace(/^Source:\s*/, "")}` : ""}`);
    const each = f.nearest_of_each ?? nearestOfEach(f);
    if (each) L.push(`  Nearest of each: ${each}.`);
    // The flag's caveat and next step (9 Dec): they were in structuredContent only, and most hosts give their model
    // the text alone, so "one record's name doesn't read like a landfill" never reached it.
    if (f.why) L.push(`  Note: ${String(f.why).trim()}`);
    if (f.next_step) L.push(`  Next step: ${String(f.next_step).trim().replace(/\.$/, "")}.`);
  }
  // Found on the site and in no flag (F60): said here with its answer, as the text is all most hosts give their model.
  const on = d.on_site_not_flagged || [];
  if (on.length) L.push("", "Also found on the site by the checks, not raised as flags:", ...on.map((x) => `- ${x}`));
  const checked = d.checked || [];
  const not = checked.filter((c) => c.result === "not checked");
  // Sources, not checks (F81, 14 Dec): a check can read several sources, so this count differs from the headline's "N of
  // M checks"; said so, or "8 of 51 checks" beside "Checked 56 sources" reads as two counts of one thing that disagree.
  L.push("", `Sources read: ${checked.length} (a check can read more than one, so this counts sources, not checks); ${not.length ? `${not.length} of them not checked, so nothing is known from them (not checked is not "none"):` : "every source answered."}`);
  for (const c of not) L.push(`- ${c.dataset}${c.publisher ? ` (${c.publisher})` : ""}: ${c.why || "no answer"}`);
  if (d.data_gaps?.length) L.push("", "Gaps:", ...d.data_gaps.map((g) => `- ${g}`));
  // Layers the atlas holds for a check that wasn't answered: found after the run, looked at, with something in reach.
  // They weren't used in this screen, and can't be brought in through this connection yet; said in the text so a
  // "not in Tobler's data" line above doesn't read as "no data exists" (9 Dec).
  const offered = (d.offered_after_run || []).filter((o) => o.state === "offered");
  if (offered.length) {
    L.push("", `Not used in this screen: the atlas lists ${offered.length === 1 ? "a layer" : "layers"} with something in reach for ${offered.length === 1 ? "a check" : "checks"} that came back not checked. ${offered.length === 1 ? "It hasn't" : "They haven't"} been measured or judged, and can't be added to a screen through this connection yet:`);
    for (const o of offered) L.push(`- ${o.for}: ${o.dataset}${o.publisher ? ` (${o.publisher})` : ""}${o.licence ? `, licence as stated: ${o.licence}` : ""}`);
  }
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

// How far a check looks, in the plan's list: "on the site" for one that reads the site itself.
const reachWords = (km) => (km == null || km === 0 ? "on the site" : setMetric(km));
// The plan's checks by topic, one line a topic: each check with how far it looks, and "must" on a must-check. Then
// the ones with no data here, each with why (9 Dec: a count alone gave the person nothing to say yes to).
export function planList(list = []) {
  const withData = list.filter((c) => !c.no_data), none = list.filter((c) => c.no_data);
  const topics = [...new Set(withData.map((c) => c.topic))];
  const L = [];
  if (withData.length) {
    L.push("What will be checked, and how far from the site's edge (must = a topic can't be called clear without it):");
    for (const t of topics) L.push(`- ${t}: ${withData.filter((c) => c.topic === t).map((c) => `${c.label} (${reachWords(c.reach_km)}${c.must ? ", must" : ""})`).join("; ")}`);
  }
  if (none.length) {
    L.push(`No data source for this place, so ${none.length === 1 ? "this" : "these"} will come back "not checked" (never "none"):`);
    for (const c of none) L.push(`- ${c.label}: ${c.no_data}`);
  }
  return L;
}

export function planText(plan) {
  const w = plan.will || {};
  const p = plan.place || {};
  if (w.unknown) return `The plan for ${p.name} can't be worked out here: ${w.unknown}. screen_place will say why if it can't run.`;
  const listed = Array.isArray(w.list) && w.list.length;
  return [
    `Plan for ${p.name}${p.where ? ` (${p.where})` : p.area_km2 != null ? ` (${areaMetric(p.area_km2)})` : ""}: a constraints screen for ${w.asset_label || "a site of unknown type"}.`,
    `${plural(w.checks || 0, "check")}, out to ${w.furthest_km} km (${w.range})${w.inside ? ", inside the area only" : ""}${w.offshore ? ", offshore" : ""}.`,
    ...(w.changes?.length ? [`Changed from the defaults, as asked: ${w.changes.join("; ")}. A check that reads the site itself has no distance to change.`] : []),
    ...(listed ? planList(w.list)
      : [w.no_data ? `${plural(w.no_data, "check")} ${w.no_data === 1 ? "has" : "have"} no data source for this place, so ${w.no_data === 1 ? "it" : "they"} will come back "not checked".` : "Every check has a data source for this place."]),
    ...(listed && !w.no_data ? ["Every check has a data source for this place."] : []),
    ...(w.brought_in?.length ? [`Also read: ${plural(w.brought_in.length, "layer")} brought in for this site earlier (${w.brought_in.map((l) => `${l.dataset}${l.publisher ? `, ${l.publisher}` : ""}`).join("; ")}), each out to the run's reach and listed apart from the checks.`] : []),
    ...(w.footprint_note ? [w.footprint_note] : []),
    `Show this plan to the person, with what will be checked and what has no data, and ask before running screen_place, with plan_id ${plan.plan_id}. If anything changes first (the site, what's planned, the distances), make a new plan and show it: screen_place won't run a plan the person hasn't seen.`,
  ].join("\n");
}

export function briefingText(b, { id, base }) {
  if (b?.not_available) return b.not_available;
  // A scene whose words already open with its title (the first: "<site>: a desk screen…") isn't given the title twice.
  const said = (b?.scenes || []).map((s) => (String(s.text || "").startsWith(`${s.title}:`) ? s.text : `${s.title}: ${s.text}`)).join("\n\n");
  return `${said}\n\nAbout ${Math.round((b.seconds || 0) / 60 * 10) / 10} minutes spoken. Play it with a map and voice: ${links(base, id).briefing}\nThe briefing is written by code from the run, not by a model; quote it rather than rewording its figures.`;
}

// Any tool's result as an MCP tool result.
export function toolResult(text, structured) {
  return { content: [{ type: "text", text }], ...(structured && typeof structured === "object" && !Array.isArray(structured) ? { structuredContent: structured } : {}) };
}
export const toolError = (message) => ({ content: [{ type: "text", text: message }], isError: true });
