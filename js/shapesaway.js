// An analysis whose shapes are away (H36, 26 Dec; design: the claude.ai project's claude/one-analysis-design-2026-12-26.md).
// About nine tenths of an analysis is the shapes of what it found, and the map draws one analysis at a time. On a phone, one
// that isn't the current site's keeps everything but those: its checks, counts, distances and words are all still there, so
// its card, the lists and the analyst read what they always did. The account holds it whole, and its shapes are put back
// before anything draws it, re-assesses it or adds to it (js/ws/accountsync.js fullRun; when they go: letShapesGo there).
//
// The same record all along, never a copy: the card's buttons and the session hold it. A shape's place in the record is kept
// (null), so the shapes put back give the same text, and the account knows it as the same analysis. While they're away the
// record says so (`shapes_away`), and a record that says so is never kept as an analysis (js/accountplaces.js,
// web/accounts/places.mjs). No DOM, no network.
import { textId } from "./hashes.js";

// The site's own outline stays, and an area budget's shapes: the card counts them.
const stays = (f) => ["site", "budget"].includes(f?.properties?.role);

/** Everything about an analysis but the shapes that go, as text: the same before they go, while they're away, and after,
 *  unless something in the analysis changed. */
export function restText(record) {
  const { shapes_away: _, ...run } = record.tobler_run;
  return JSON.stringify({ ...record, tobler_run: run, features: record.features.map((f) => (stays(f) ? f : { ...f, geometry: null })) });
}
/** That text's id (SHA-256): what's remembered of it while the shapes are away. Not a shorter print: two that matched by chance
 *  would mean a change never saved. */
export const restId = (record) => textId(restText(record));
export const shapesAway = (record) => !!record?.tobler_run?.shapes_away;

/** Take its shapes off. */
export function takeShapes(record) {
  for (const f of record.features) if (!stays(f)) f.geometry = null;
  record.tobler_run.shapes_away = true;
}
/** Put them back from the account's copy. → false, with nothing touched, if the two don't list the same features. */
export function putShapesBack(record, whole) {
  const from = whole?.features || [];
  if (from.length !== record.features.length || !record.features.every((f, i) => f.properties?.fid === from[i].properties?.fid && f.properties?.role === from[i].properties?.role)) return false;
  record.features.forEach((f, i) => { if (!stays(f)) f.geometry = from[i].geometry; });
  delete record.tobler_run.shapes_away;
  return true;
}
