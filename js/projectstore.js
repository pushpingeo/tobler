// Projects kept in this browser (IndexedDB): a project is its places and its screening runs, saved as they change and
// put back on reload. Nothing leaves the browser (invariant 7). Several projects: starting a new one keeps the old,
// which can be opened again. No DOM; js/workspace.js does the saving and restoring.
//
// A project: { id, name, created_at, updated_at, places: [place snapshot], runs: [run record], counts }

const DB = "tobler", STORE = "projects", VERSION = 1;

function open(idb = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!idb) return reject(new Error("This browser can't keep projects (no IndexedDB)."));
    const req = idb.open(DB, VERSION);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const tx = async (mode, fn, idb) => {
  const db = await open(idb);
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(out?.result ?? out); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
};

export const saveProject = (project, idb) => tx("readwrite", (s) => s.put(project), idb);
/**
 * Read, change and write one project in a single transaction, so two tabs can't interleave a read and a write
 * (the working set's save merge; architect, 19 Dec). fn(record or undefined) → the record to put, or null to leave it.
 * Resolves with what was put (or null).
 */
export async function updateProject(id, fn, idb) {
  const db = await open(idb);
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");
    const s = t.objectStore(STORE);
    let out = null;
    const get = s.get(id);
    get.onsuccess = () => {
      try { out = fn(get.result); if (out) s.put(out); } catch (e) { t.abort(); reject(e); }
    };
    t.oncomplete = () => { db.close(); resolve(out); };
    t.onerror = () => { db.close(); reject(t.error); };
    t.onabort = () => { db.close(); reject(t.error || new Error("The save was stopped.")); };
  });
}
/**
 * Read two projects, change both and write both in one transaction (the library's Move to project, 19 Dec; architect:
 * two updateProject calls could leave a site in both projects or neither). fn(from, to) → { from, to } to put, or
 * { error }. Resolves with fn's answer; nothing is written when it holds an error or fn throws.
 */
export async function moveBetween(fromId, toId, fn, idb) {
  const db = await open(idb);
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, "readwrite");
    const s = t.objectStore(STORE);
    let out = null;
    const a = s.get(fromId);
    a.onsuccess = () => {
      const b = s.get(toId);
      b.onsuccess = () => {
        try {
          out = fn(a.result, b.result);
          if (!out || out.error) { t.abort(); return; }
          s.put(out.from); s.put(out.to);
        } catch (e) { out = { error: e.message }; t.abort(); }
      };
    };
    t.oncomplete = () => { db.close(); resolve(out); };
    t.onerror = (e) => { e?.preventDefault?.(); };
    t.onabort = () => { db.close(); out?.error ? resolve(out) : reject(t.error || new Error("The move was stopped.")); };
  });
}
export const loadProject = (id, idb) => tx("readonly", (s) => s.get(id), idb);
/** Remove a project from this browser (step 7: a moved project once the account is read back; Rob, 18 Dec ~10:28). */
export const deleteProject = (id, idb) => tx("readwrite", (s) => s.delete(id), idb);
/** Every project, in full (accounts step 6 reads them to offer a move into the account). */
export const allProjects = async (idb) => (await tx("readonly", (s) => s.getAll(), idb)) || [];
// The signed-in page's own browser store (js/browsermove.js LOCAL, accounts step 5): never listed or offered signed out.
const SIGNED_IN_LOCAL = "account-local";
/** A project moved into an account, in whole or in part (step 6): its browser copy is marked and never opened again. */
export const movedOut = (p) => !!(p?.moved || p?.partly_moved);
// Newest first, without the heavy parts: for the list of earlier projects. A moved one says so and can't be opened.
export async function listProjects(idb) {
  const all = await tx("readonly", (s) => s.getAll(), idb);
  return (all || []).filter((p) => p.id !== SIGNED_IN_LOCAL)
    .map((p) => ({ id: p.id, name: p.name, updated_at: p.updated_at, sites: p.places?.length || 0, screens: p.runs?.length || 0,
      ...(movedOut(p) ? { moved_at: (p.moved || p.partly_moved).at, in_part: !p.moved } : {}) }))
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}

// What of a place is kept: everything needed to put it back as it was (its id too, so runs still point at it).
// tags, archived_at and runs_archived (the working set, 19 Dec): a place's project, and what's put away, kept through a
// save (signed in, a moved place lost its project at its first save before these were carried).
const PLACE_KEYS = ["id", "name", "alias", "given", "former", "kind", "feature", "status", "origin", "edits", "scale", "scaleFrom", "extraParts", "layers",
  "tags", "archived_at", "runs_archived", "note"];
export function placeSnapshot(p) {
  const out = {};
  for (const k of PLACE_KEYS) if (p[k] !== undefined) out[k] = p[k];
  return JSON.parse(JSON.stringify(out));
}

// A default name: the first site's name, or the date.
export function projectName(places, when = new Date()) {
  const first = places.find((p) => p.status !== "proposed") || places[0];
  return first ? first.name : `Project, ${when.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

export const newProjectId = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
