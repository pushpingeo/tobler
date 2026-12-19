// The tabs beside the map (the shell, step 1; Rob, 18 Dec): Map | Report | Briefing | Data | Figures | Answers, each shown once it
// has something (claude/place-model-design-2026-12-17.md, section 6). Which tabs a run has, and which run the tabs
// show, decided here and nowhere else. No DOM; js/ws/tabs.js draws them.
import { canBrief } from "./briefable.js";

import { runKey } from "./runkey.js";

export const TABS = [
  { id: "map", label: "Map", short: "Map" },
  { id: "report", label: "Report", short: "Report" },
  { id: "briefing", label: "Briefing", short: "Briefing" }, // U11 (19 Dec): "Briefing" on a phone too. video.html?embed=1 in the tab (Rob, 18 Dec ~16:13: was a new browser tab)
  { id: "data", label: "Data", short: "Data" },
  { id: "figures", label: "Figures", short: "Figures" }, // series.html?embed=1: the map sheets (U8, Rob 19 Dec; was the Map series button)
  { id: "answers", label: "Answers", short: "Answers" },
];

// A run the views can show: finished and judged (not the early card drawn while the model judges, W.interim, which the
// page passes in with its runs so a re-run still being judged keeps its site's last screen in the tabs).
export const finished = (record) => { const r = record?.tobler_run; return !!r && !r.interim && Array.isArray(r.flags); };

/**
 * Which tabs have something for this run record (null: no run yet).
 *   map: always (but a strip of one tab isn't drawn);
 *   report: a finished run;
 *   briefing: a finished run that has one (a constraints screen ordered by relevance; not an area budget);
 *   data: a finished run that read at least one layer;
 *   figures: a finished run that recorded its presentation CRS, not an area budget (as the Map series button was);
 *   answers: a pinned answer. None can be pinned yet (ad-hoc questions aren't built), so it's never shown (Rob, 18 Dec).
 */
export function tabsFor(record, { pinned = 0 } = {}) {
  const done = finished(record);
  const r = record?.tobler_run;
  return {
    map: true,
    report: done,
    briefing: done && canBrief(record),
    data: done && (r.checked || []).length > 0,
    figures: done && !!r.presentation_crs?.code && r.kind !== "budget",
    answers: pinned > 0,
  };
}

/**
 * The run the tabs show (Rob, 18 Dec ~16:13: "you should have to select the card"): only a run of the site being worked
 * on. That's the run on the map when it's finished, else (a re-run still being judged) the newest finished run of the
 * same place; and either only when its place is the site in focus (focusPlaceId; null when no site is in focus, or a
 * run made before places had ids). Nothing on the map, or a different site in focus (a new site drawn, another card
 * chosen): no run, so only Map shows. There is no "newest run of any site": that kept the last site's report up while
 * a new site was being drawn. entries: the page's runs, oldest first.
 */
export function runForTabs(entries, shownKey = null, focusPlaceId = null) {
  if (shownKey == null) return null;
  // The run on the map by its key (js/runkey.js: site and number), so two sites' R1s are never taken for each other.
  const any = [...entries].find((e) => runKey(e.record) === shownKey);
  if (!any) return null;
  const place = any.record.tobler_run.place_id;
  if (focusPlaceId != null && place != null && place !== focusPlaceId) return null;
  if (finished(any.record) && !any.held) return any;
  if (place == null) return null;
  // A held screen (slim-first: no card, no link yet) isn't shown in the tabs until it's opened (the health review, 19 Dec).
  return [...entries].filter((e) => finished(e.record) && !e.held && e.record.tobler_run.place_id === place).at(-1) || null;
}

// The other finished runs of the same place, oldest first: the views' picker.
export function runsOfPlace(entries, entry) {
  const place = entry?.record.tobler_run.place_id;
  if (place == null) return entry ? [entry] : [];
  return [...entries].filter((e) => finished(e.record) && e.record.tobler_run.place_id === place);
}

// A key that changes whenever the view of a run would: a re-assessment, out of date, replaced. The Report tab
// reloads its page when this changes while it's showing.
export function viewKey(entry) {
  if (!entry) return "";
  const r = entry.record.tobler_run;
  return [runKey(entry.record), r.finished_at, r.flags.length, r.reassessed_at || "", r.assessed_within_km ?? "", entry.outdatedState || "", r.replaced_by || ""].join("|");
}
