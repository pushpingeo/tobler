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
  const take = (a, when) => {
    if (!a?.atlas_id || a.not_checked) return;
    const l = { brought_at: when || r.finished_at || null, from_run: r.id };
    for (const k of KEEP) if (a[k] !== undefined) l[k] = a[k];
    out.push(l);
  };
  for (const a of r.brought_in || []) take(a, r.started_at);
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

/** The place's layers in use (not removed). */
export const liveLayers = (place) => (place?.layers || []).filter((l) => !l.removed_at);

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
