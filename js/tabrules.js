// The tabs beside the map (the shell, step 1; Rob, 18 Dec): Map | Report | Briefing | Data | Answers, each shown once it
// has something (claude/place-model-design-2026-12-17.md, section 6). Which tabs a run has, and which run the tabs
// show, decided here and nowhere else. No DOM; js/ws/tabs.js draws them.
import { canBrief } from "./briefable.js";

export const TABS = [
  { id: "map", label: "Map", short: "Map" },
  { id: "report", label: "Report", short: "Report" },
  { id: "briefing", label: "Briefing", short: "Brief", page: true }, // its own page (video.html), opened in a new tab
  { id: "data", label: "Data", short: "Data" },
  { id: "answers", label: "Answers", short: "Answers" },
];

// A run the views can show: finished and judged (not the early card drawn while the model judges).
export const finished = (record) => { const r = record?.tobler_run; return !!r && !r.interim && Array.isArray(r.flags); };

/**
 * Which tabs have something for this run record (null: no run yet).
 *   map: always (but a strip of one tab isn't drawn);
 *   report: a finished run;
 *   briefing: a finished run that has one (a constraints screen ordered by relevance; not an area budget);
 *   data: a finished run that read at least one layer;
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
    answers: pinned > 0,
  };
}

/**
 * The run the tabs show: the one on the map when it's finished; else the newest finished run of the place the map's
 * run (or, failing that, the last run) is about; else the newest finished run. entries: the page's runs, oldest first.
 */
export function runForTabs(entries, shownId = null) {
  const list = [...entries].filter((e) => finished(e.record));
  const shown = list.find((e) => e.record.tobler_run.id === shownId);
  if (shown) return shown;
  const any = entries.find((e) => e.record.tobler_run.id === shownId);
  const place = any?.record.tobler_run.place_id;
  const same = place != null ? list.filter((e) => e.record.tobler_run.place_id === place) : [];
  return same.at(-1) || list.at(-1) || null;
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
  return [r.id, r.finished_at, r.flags.length, r.reassessed_at || "", r.assessed_within_km ?? "", entry.outdatedState || "", r.replaced_by || ""].join("|");
}
