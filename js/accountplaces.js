// The page's side of the account's place store (accounts step 5, 18 Dec; the server: web/accounts/places.mjs through
// tobler-web's /places). No DOM: js/ws/accountsync.js decides when to call. Only ever called while signed in
// (invariant 7: signed out, no request carries a place).
//
// A Tracker remembers, per place, the version last read or written and what was sent, so a save sends only what
// changed and always names the version it read (compare-and-set). A 409 means the account holds a newer version:
// the tracker marks the place as conflicted and stops saving it; nothing merges.

const J = { "content-type": "application/json" };

export function placeApi(fetchFn = (...a) => fetch(...a)) {
  const go = async (path, opts = {}) => {
    const r = await fetchFn(path, { credentials: "same-origin", cache: "no-store", ...opts });
    const body = await r.json().catch(() => null);
    return { status: r.status, body };
  };
  return {
    list: () => go("/places"),
    /** The newest 50 places and their runs in one request (tobler-web's openLines): yields each line, parsed. With
     * `slim`, only the map's screens come full (the newest place with screens, and `full`); the rest are marked slim. */
    async *open({ slim = false, full = null, ids = null } = {}) {
      const q = `${slim ? "&slim=1" : ""}${full ? `&full=${encodeURIComponent(full)}` : ""}${Array.isArray(ids) ? `&ids=${ids.map(encodeURIComponent).join(",")}` : ""}`;
      const r = await fetchFn(`/places?open=1${q}`, { credentials: "same-origin", cache: "no-store" });
      if (r.status !== 200) {
        const body = await r.json().catch(() => null);
        throw Object.assign(new Error(body?.error || `the account's places didn't load (HTTP ${r.status})`), { status: r.status });
      }
      yield* readLines(r.body);
    },
    get: (id) => go(`/places/${encodeURIComponent(id)}`),
    // The working set and projects (19 Dec; web/accounts/projects.mjs).
    workingSet: () => go("/working-set"),
    putWorkingSet: (ids) => go("/working-set", { method: "PUT", headers: J, body: JSON.stringify({ places: ids }) }),
    projects: () => go("/projects"),
    makeProject: (name, id, archivedAt) => go("/projects", { method: "POST", headers: J, body: JSON.stringify({ name, ...(id ? { id } : {}), ...(archivedAt ? { archived_at: archivedAt } : {}) }) }),
    changeProject: (id, change) => go(`/projects/${encodeURIComponent(id)}`, { method: "PATCH", headers: J, body: JSON.stringify(change) }),
    deleteProject: (id) => go(`/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),
    put: (id, version, body) => go(`/places/${encodeURIComponent(id)}`, { method: "PUT", headers: J, body: JSON.stringify({ version, body }) }),
    // A confirmed Delete erases now; without `erase` the server waits 7 days (the analyst's removals; web/accounts/erase.mjs).
    remove: (id, { erase = false } = {}) => go(`/places/${encodeURIComponent(id)}${erase ? "?erase=now" : ""}`, { method: "DELETE" }),
    // Take back a site removed in words, before its 7 days are up (web/accounts/erase.mjs restorePlace).
    restore: (id) => go(`/places/${encodeURIComponent(id)}/restore`, { method: "POST" }),
    putRun: (id, text) => go(`/places/${encodeURIComponent(id)}/runs`, { method: "POST", headers: J, body: text }),
    getRun: (id, hash) => go(`/places/${encodeURIComponent(id)}/runs/${encodeURIComponent(hash)}`),
  };
}

// Lines of JSON from a stream, each parsed as it completes. A line `{ error }` is the server stopping part-way.
export async function* readLines(body) {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: !done });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
      if (!line.trim()) continue;
      const o = JSON.parse(line);
      if (o?.error && Object.keys(o).length === 1) throw new Error(o.error);
      yield o;
    }
    if (done) break;
  }
  if (buf.trim()) yield JSON.parse(buf);
}

export function createTracker() {
  const seen = new Map(); // place id → { version, sent, conflicted }
  const runsSent = new Map(); // record text → hash
  return {
    loaded(id, version, body) { seen.set(id, { version, sent: JSON.stringify(body), conflicted: false }); },
    /** After a restore: what the page would send for a place it just loaded is what the account holds. No request. */
    baseline(id, body) { const was = seen.get(id); if (was && !was.conflicted) was.sent = JSON.stringify(body); },
    has: (id) => seen.has(id),
    /** The run hashes last sent or read for a place ([] for a new one). */
    lastRuns(id) { try { return JSON.parse(seen.get(id)?.sent || "{}").runs || []; } catch { return []; } },
    conflicted: (id) => !!seen.get(id)?.conflicted,
    ids: () => [...seen.keys()],
    /** Save `body` if it differs from what was last sent. → { saved } | { unchanged } | { conflict, current } | { refused, error, reason } */
    async save(api, id, body) {
      const was = seen.get(id);
      if (was?.conflicted) return { conflict: true, current: null, already: true };
      const text = JSON.stringify(body);
      if (was && was.sent === text) return { unchanged: true };
      const { status, body: out } = await api.put(id, was?.version ?? 0, body);
      if (status === 200) { seen.set(id, { version: out.version, sent: text, conflicted: false }); return { saved: true, version: out.version }; }
      if (status === 409) { seen.set(id, { ...(was || { version: 0, sent: null }), conflicted: true }); return { conflict: true, current: out?.current || null }; }
      return { refused: true, status, error: out?.error || `HTTP ${status}`, reason: out?.reason || null };
    },
    /** Keep a run record for a place; the same record text twice is sent once. → hash or null. */
    async saveRun(api, id, record) {
      const text = JSON.stringify(record);
      if (runsSent.has(text)) return runsSent.get(text);
      const { status, body } = await api.putRun(id, text);
      if (status !== 200) return null;
      runsSent.set(text, body.hash);
      return body.hash;
    },
    runSent(record, hash) { runsSent.set(JSON.stringify(record), hash); },
    forget(id) { seen.delete(id); },
  };
}
