// Signed out, the working set (19 Dec; design: the claude.ai project's claude/working-set-design-2026-12-19.md) can
// hold sites from several browser projects. Each project stays one IndexedDB record (js/projectstore.js), and a save
// merges the page back into each record it touches. The same merge keeps what a signed-in page holds in this browser
// beside the account (js/ws/accountsync.js, LOCAL). No DOM and no storage.
//
// The rules (architect review, 19 Dec): a site leaves a record only when it was deleted on the page (a tombstone),
// and then its screens go too and a `left` mark stays (20 Dec); a site that isn't on the page (put away, never opened
// here, or not drawable) is left exactly as stored. Otherwise screens only ever grow: the record's and the page's are united, the page's copy winning for the same screen, so a screen made in
// another tab survives a save from this one.

/**
 * One project's record after a save.
 * record: as stored now (null for a project not saved yet). pid: its id. snaps: Map id → snapshot of the page's sites
 * that belong to this project. deleted: ids deleted on this page. pageRuns: the page's full run records that belong to
 * this project. counts: the page's alias counters. Returns the record to write, or null when there's nothing to write.
 */
export function mergeProject(record, { pid, snaps = new Map(), deleted = new Set(), pageRuns = [], counts = {}, now = new Date().toISOString(), name = null } = {}) {
  const was = record || null;
  const gone = new Set([...deleted].map(String));
  // A site moved to another project (the library, 19 Dec: js/library.js moveSite) left a mark here: a page or another
  // tab still holding it with a stale home doesn't write it, or its screens, back (architect, fault 1).
  // A site deleted here or in another tab (20 Dec) leaves the same mark, valued "deleted", so a stale tab can't write it
  // back either; its screens go with it (they were left behind, unreachable, before).
  const moved = new Set(Object.keys(was?.left || {}).map(String));
  for (const id of moved) gone.add(id);
  const left = { ...(was?.left || {}) };
  for (const id of deleted) if ((was?.places || []).some((p) => String(p.id) === String(id))) left[String(id)] = "deleted";
  const page = new Map([...snaps].map(([id, s]) => [String(id), s]));
  const places = [];
  const seen = new Set();
  for (const p of was?.places || []) {
    const id = String(p.id);
    if (seen.has(id) || gone.has(id)) continue;
    places.push(page.get(id) || p);
    seen.add(id);
  }
  for (const [id, s] of page) if (!seen.has(id) && !gone.has(id)) { places.push(s); seen.add(id); }
  const runs = [];
  const at = new Map();
  for (const r of was?.runs || []) { if (gone.has(String(r?.tobler_run?.place_id))) continue; const k = screenOf(r); if (at.has(k)) continue; at.set(k, runs.length); runs.push(r); }
  for (const r of pageRuns) { if (gone.has(String(r?.tobler_run?.place_id))) continue; const k = screenOf(r); if (at.has(k)) runs[at.get(k)] = r; else { at.set(k, runs.length); runs.push(r); } }
  if (!was && !places.length && !runs.length) return null;
  const merged = { ...(was?.counts || {}) };
  for (const [k, v] of Object.entries(counts || {})) merged[k] = Math.max(merged[k] || 0, v || 0);
  return { ...(was || {}), id: pid, name: name ?? was?.name ?? null, created_at: was?.created_at || now, updated_at: now, places, runs, counts: merged,
    ...(Object.keys(left).length ? { left } : {}) };
}
// One screen: its site, number and start time (a re-save of the same screen replaces; a different screen with the same
// number, made elsewhere, is kept beside it, and js/runkey.js says the clash when it's opened).
const screenOf = (r) => `${r?.tobler_run?.place_id ?? "-"}|${r?.tobler_run?.id ?? ""}|${r?.tobler_run?.started_at ?? r?.tobler_run?.finished_at ?? ""}`;

/** How many sites the active project holds with the page's changes: what the 5 × 5 cap counts (js/browsercap.js). */
export function projectSites(record, { pageIds = [], deleted = new Set() } = {}) {
  const ids = new Set((record?.places || []).map((p) => String(p.id)));
  for (const id of pageIds) ids.add(String(id));
  for (const id of deleted) ids.delete(String(id));
  return ids.size;
}
