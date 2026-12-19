// A place's own layers (the shell, step 2; Rob's answers 19 Dec): the layers brought in for a site, kept on the place
// so they belong to the site, not to the one screen that brought them in. No DOM: the page (js/ws/projects.js), MCP's
// list_places and the Data tab (js/ws/datatab.js, the Tabs chat's) read them from here.
//
// A layer on a place: { atlas_id, dataset, publisher, licence, licence_full, licence_class, topic, for, kept,
// brought_at, from_run, removed_at? }. Values, never words: a reading's completeness is given as values for the
// statement to word (invariant 12: a capped reading is "at least", never "none").
// Each comes from a run's brought-in layers (`added`, not the failed ones; `brought_in`, what an earlier run carried),
// marked with the run it came from. Merging is by atlas id and never undoes a removal, so reading the same runs again
// changes nothing ("filled once", Rob 19 Dec). Runs aren't rewritten.

const KEEP = ["atlas_id", "dataset", "publisher", "licence", "licence_full", "licence_class", "topic", "for", "kept"];

/** The layers a run brought in for its place (or carried from before), as place layers. */
export function layersFromRun(record) {
  const r = record?.tobler_run;
  if (!r) return [];
  const out = [];
  // A layer carried in from before stays the place's even when this run couldn't read it (part 2, 19 Dec: a failed
  // reading is a reading, and the next run asks again); a bring-in that failed never became the place's.
  const take = (a, when, carried = false) => {
    if (!a?.atlas_id || (a.not_checked && !carried)) return;
    const l = { brought_at: when || r.finished_at || null, from_run: r.id };
    for (const k of KEEP) if (a[k] !== undefined) l[k] = a[k];
    out.push(l);
  };
  for (const a of r.brought_in || []) take(a, r.started_at, true);
  for (const a of r.added || []) take(a, a.checked_at);
  return out;
}

/** Merge a run's layers into the place's list. Returns true if the list changed. A removed layer stays removed. */
export function mergeLayers(place, record) {
  if (!place || !record?.tobler_run || record.tobler_run.place_id !== place.id) return false;
  const have = Array.isArray(place.layers) ? place.layers : [];
  const known = new Set(have.map((l) => l.atlas_id));
  const add = layersFromRun(record).filter((l) => !known.has(l.atlas_id) && known.add(l.atlas_id));
  if (!add.length && Array.isArray(place.layers)) return false;
  place.layers = [...have, ...add];
  return add.length > 0;
}

/** Take a layer off the place: kept as removed (when), not deleted. Returns true if it changed. */
export function removeLayer(place, atlasId, now = () => new Date().toISOString()) {
  const l = (place?.layers || []).find((x) => x.atlas_id === atlasId && !x.removed_at);
  if (!l) return false;
  l.removed_at = now();
  return true;
}

/** Put a removed layer back on the place. Returns true if it changed. */
export function restoreLayer(place, atlasId) {
  const l = (place?.layers || []).find((x) => x.atlas_id === atlasId && x.removed_at);
  if (!l) return false;
  delete l.removed_at;
  return true;
}

/** The place's layers in use (not removed). */
export const liveLayers = (place) => (place?.layers || []).filter((l) => !l.removed_at);

/**
 * What a later screen or study of the place reads as brought in (part 2; Rob 19 Dec: every later screen and study, not
 * area budgets, which never fetch brought-in layers): the place's live layers, plus any in `records` (the place's runs
 * the session holds, oldest first) that the place's list hasn't picked up yet. Merged on a copy, so a removed layer
 * stays out and the place isn't changed here. In the run's broughtIn shape (js/ntrrun.js openRun).
 */
export function layersForRun(place, records = []) {
  if (!place || place.id == null) return [];
  const scratch = { id: place.id, layers: (place.layers || []).map((l) => ({ ...l })) };
  for (const rec of records) mergeLayers(scratch, rec);
  return liveLayers(scratch).map((l) => ({ atlas_id: l.atlas_id, dataset: l.dataset, publisher: l.publisher, licence: l.licence, licence_full: l.licence_full, topic: l.topic, for: l.for, ...(l.kept ? { kept: l.kept } : {}) }));
}

/**
 * Rows for the Data tab's "This site's layers" (the Tabs chat draws them): each live layer with its latest reading in
 * `runs` (the place's runs, any order) as values: { count, inside, capped, not_checked, run, checked_at } or null when
 * no run has read it. Removed layers come last, marked, so the list says what was taken off and when.
 */
export function layerRows(place, runs = []) {
  const byTime = [...runs].filter((x) => x?.tobler_run?.place_id === place?.id)
    .sort((a, b) => String(b.tobler_run.finished_at || "").localeCompare(String(a.tobler_run.finished_at || "")));
  const readingOf = (aid) => {
    for (const rec of byTime) {
      const a = (rec.tobler_run.added || []).find((x) => x.atlas_id === aid);
      if (a) return { run: rec.tobler_run.id, checked_at: a.checked_at || null, ...(a.not_checked ? { not_checked: a.not_checked } : { count: a.count ?? 0, inside: a.inside ?? 0, capped: !!a.capped }) };
    }
    return null;
  };
  const rows = (place?.layers || []).map((l) => ({ ...l, reading: readingOf(l.atlas_id) }));
  return [...rows.filter((x) => !x.removed_at), ...rows.filter((x) => x.removed_at)];
}

/** What MCP's list_places says of a place's layers (add-only): the live ones, briefly, with where each came from. */
export const layersForMcp = (place) => liveLayers(place).map((l) => ({ dataset: l.dataset, publisher: l.publisher, licence: l.licence ?? null, for: l.for ?? null, from_run: l.from_run ?? null, brought_at: l.brought_at ?? null }));
