// What a signed-out page hasn't saved yet, left for the next load when the page goes (F160, 25 Dec). A save reads, merges
// and writes, and a browser drops a page before the read answers: measured in Chrome, that survived a reload 0 times in 8,
// and a plain localStorage write 8 in 8. So the page leaves a note under a key of its own, and the next load of any page
// puts it through the same merge as a save (js/ws/leaving.js; js/projectmerge.js), then removes it. A small redo log:
// putting it through twice changes nothing, and something changed elsewhere meanwhile is asked about, never overwritten.
//
// The note: { at, project, parts: [{ pid, sites: [{ snap, stored }], deleted: [ids], undone: [ids], counts }] }.
// `stored` is the print of what storage held when the page read the site (null for a new one). Outlines, names and the person's notes on sites only:
// analyses are megabytes, so they're saved the moment they land instead. Browser only, like the projects (invariant 7).
import { createBases } from "./projectmerge.js";

const PREFIX = "tobler.leaving.";
export const noteKey = (page) => `${PREFIX}${page}`;

/** The note for what isn't kept yet, or null when there's nothing. parts: as above. */
export function packNote(parts, { project = null, at = new Date().toISOString() } = {}) {
  const some = parts.filter((p) => p.pid && (p.sites.length || p.deleted.length || p.undone.length));
  return some.length ? { at, project, parts: some } : null;
}
/** Every note left in this browser, oldest first: [{ key, note }]. One that can't be read is dropped. */
export function notesLeft(storage) {
  const out = [];
  let keys = [];
  try { keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k?.startsWith(PREFIX)); } catch { return out; }
  for (const key of keys) {
    let note = null;
    try { note = JSON.parse(storage.getItem(key)); } catch { /* not ours to read */ }
    if (Array.isArray(note?.parts)) out.push({ key, note }); else storage.removeItem(key);
  }
  return out.sort((a, b) => String(a.note.at).localeCompare(String(b.note.at)));
}
/** One part of a note as mergeProject takes it: every site in it was changed on the page that left. */
export function partAsPage(part) {
  const bases = createBases();
  for (const s of part.sites) if (s.stored) bases.sites.set(String(s.snap.id), { stored: s.stored, page: null });
  return { pid: part.pid, snaps: new Map(part.sites.map((s) => [String(s.snap.id), s.snap])), deleted: new Set(part.deleted), undone: new Set(part.undone), counts: part.counts || {}, bases };
}
