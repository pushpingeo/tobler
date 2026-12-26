// The page's side of the account's place store (accounts step 5, 18 Dec; the server: web/accounts/places.mjs through
// tobler-web's /places). No DOM: js/ws/accountsync.js decides when to call. Only ever called while signed in
// (invariant 7: signed out, no request carries a place).
//
// A Tracker remembers, per place, the version the account holds, that version's body and what the page last saved, so a
// save sends only what changed and always names the version it read (compare-and-set). A 409 means the account holds a
// newer version, and its answer carries it: the page's is joined to that (js/sitejoin.js) and sent again. An analysis is
// always kept; the site itself, changed on both sides, is a clash the page asks about, and until then the account's stands.

import { accountFetch } from "./accountfetch.js";
import { joinSite, itselfPrint, FILED } from "./sitejoin.js";
import { textId } from "./hashes.js";
import { shapesAway } from "./shapesaway.js";

const J = { "content-type": "application/json" };

export function placeApi(fetchFn = (...a) => fetch(...a)) {
  const go = async (path, opts = {}) => {
    const r = await accountFetch(path, opts, fetchFn);
    const body = await r.json().catch(() => null);
    return { status: r.status, body };
  };
  return {
    list: () => go("/places"),
    /** The newest 50 places and their runs in one request (tobler-web's openLines): yields each line, parsed. With
     * `slim`, only the map's screens come full (the newest place with screens, and `full`); the rest are marked slim. */
    async *open({ slim = false, full = null, ids = null } = {}) {
      const q = `${slim ? "&slim=1" : ""}${full ? `&full=${encodeURIComponent(full)}` : ""}${Array.isArray(ids) ? `&ids=${ids.map(encodeURIComponent).join(",")}` : ""}`;
      const r = await accountFetch(`/places?open=1${q}`, {}, fetchFn);
      if (r.status !== 200) {
        const body = await r.json().catch(() => null);
        throw Object.assign(new Error(body?.error || `the account's places didn't load (HTTP ${r.status})`), { status: r.status });
      }
      yield* readLines(r.body);
    },
    get: (id) => go(`/places/${encodeURIComponent(id)}`),
    // The working set and projects (19 Dec; web/accounts/projects.mjs).
    workingSet: () => go("/working-set"),
    putWorkingSet: (ids, how = {}) => go("/working-set", { method: "PUT", headers: J, body: JSON.stringify({ places: ids }), ...how }),
    projects: () => go("/projects"),
    makeProject: (name, id, archivedAt) => go("/projects", { method: "POST", headers: J, body: JSON.stringify({ name, ...(id ? { id } : {}), ...(archivedAt ? { archived_at: archivedAt } : {}) }) }),
    changeProject: (id, change) => go(`/projects/${encodeURIComponent(id)}`, { method: "PATCH", headers: J, body: JSON.stringify(change) }),
    deleteProject: (id) => go(`/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),
    // `how` on these four: { keepalive }, for a request made as the page is left (js/ws/accountsync.js leaveAccount).
    put: (id, version, body, how = {}) => go(`/places/${encodeURIComponent(id)}`, { method: "PUT", headers: J, body: JSON.stringify({ version, body }), ...how }),
    // A confirmed Delete erases now; without `erase` the server waits 7 days (the analyst's removals; web/accounts/erase.mjs).
    remove: (id, { erase = false, ...how } = {}) => go(`/places/${encodeURIComponent(id)}${erase ? "?erase=now" : ""}`, { method: "DELETE", ...how }),
    // Take back a site removed in words, before its 7 days are up (web/accounts/erase.mjs restorePlace).
    restore: (id, how = {}) => go(`/places/${encodeURIComponent(id)}/restore`, { method: "POST", ...how }),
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

const TRIES = 4; // a save that keeps meeting a newer version gives up after this many, and is tried with the next change

export function createTracker() {
  // place id → { version, held (the account's body, as text), was (the page's at its last save, as text), agreed
  // (itselfPrint of the account's when the two last agreed), tried (the last text settled), out (what came of it) }
  const seen = new Map();
  // What the account holds of analyses, by each one's own id: the id of the record's text here (js/hashes.js textId, as the
  // account names it) → the name the account gave. Never the text itself: the page went on holding every analysis it had
  // loaded or saved, up to 16 MB each, closed sites' too (H36, 26 Dec).
  const runsSent = new Map();
  let noting = Promise.resolve(); // an id takes a moment to work out, so a save waits for those still being noted
  const flying = new Map(); // place id → the save on its way, so two never name the same version
  const parse = (t) => (t == null ? null : JSON.parse(t));

  async function send(api, id, body, text, how) {
    let { version, held, was, agreed } = seen.get(id) || { version: 0, held: null, was: null, agreed: null };
    const old = parse(was);
    for (let i = 0; i < TRIES; i++) {
      const now = parse(held);
      const j = joinSite({ page: body, was: old, held: now, agreed });
      if (j.body) {
        const { status, body: out } = await api.put(id, version, j.body, how);
        if (status === 409 && out?.current) { version = out.current.version; held = JSON.stringify(out.current.body); continue; }
        if ([404, 409, 410].includes(status) && await this.gone(api, id)) return { gone: true };
        if (status !== 200) return { refused: true, status, error: out?.error || `HTTP ${status}`, reason: out?.reason || null };
        version = out.version; held = JSON.stringify(j.body);
      }
      const open = j.clash ? "clash" : j.behind ? "behind" : null;
      if (!open) agreed = itselfPrint(j.body || now);
      // In a clash the page's own change is still unsaved, so only what's filed with the site counts as saved.
      if (j.clash) { const o = old || {}; was = JSON.stringify({ ...o, ...Object.fromEntries(FILED.map((k) => [k, body[k]])) }); }
      else was = text;
      const said = open ? { [open]: true, theirs: parse(held) } : {};
      seen.set(id, { version, held, was, agreed, tried: text, out: { unchanged: true, ...said } });
      return j.body ? { saved: true, version, ...said } : { unchanged: true, ...said };
    }
    return { refused: true, status: 409, error: "it was being changed somewhere else at the same time." };
  }

  return {
    loaded(id, version, body) { const text = JSON.stringify(body); seen.set(id, { version, held: text, was: text, agreed: itselfPrint(body), tried: null, out: null }); },
    /** After a restore: what the page would send for a place it just loaded is what the account holds. No request. */
    baseline(id, body) { const s = seen.get(id); if (s) Object.assign(s, { was: JSON.stringify(body), tried: JSON.stringify(body), out: { unchanged: true } }); },
    has: (id) => seen.has(id),
    /** The run hashes the account lists for a place, as last read or written ([] for a new one). */
    lastRuns(id) { return parse(seen.get(id)?.held)?.runs || []; },
    ids: () => [...seen.keys()],
    /** Is a save of this place on its way? */
    flying: (id) => flying.has(id),
    /** Would saving `body` be looked at at all? */
    differs: (id, body) => seen.get(id)?.tried !== JSON.stringify(body),
    /**
     * Save `body`, joined to what the account holds. → { saved, version } | { unchanged }, either with
     *   { clash, theirs }   the site itself changed here and there: the account's stands, what's filed with it is saved
     *   { behind, theirs }  it changed there only: what's filed with it is saved, and the page shows an older one
     * | { gone } deleted there: nothing is sent as new | { refused, status, error, reason }
     */
    async save(api, id, body, how) {
      while (flying.has(id)) await flying.get(id).catch(() => {}); // then judged against what that one left
      const text = JSON.stringify(body);
      const s = seen.get(id);
      if (s && s.tried === text) return s.out;
      const going = send.call(this, api, id, body, text, how);
      flying.set(id, going);
      try { return await going; } finally { flying.delete(id); }
    },
    /** The person has seen the account's version and chose the page's: the next save writes it over that one, no other. */
    settle(id) { const s = seen.get(id); if (s) Object.assign(s, { agreed: itselfPrint(parse(s.held)), tried: null }); },
    /** Does the account say this place was deleted? */
    async gone(api, id) { return (await api.get(id)).status === 410; },
    /** What's known of a place now, to put back if opening it again fails. → a function that puts it back. */
    hold(id) { const s = seen.get(id); return () => { if (s) seen.set(id, s); else seen.delete(id); }; },
    /** Keep a run record for a place; the same record text twice is sent once. → hash or null. */
    async saveRun(api, id, record) {
      if (shapesAway(record)) return null; // never kept as an analysis without its shapes
      const text = JSON.stringify(record); // as it is now: it may change while the rest is waited for
      await noting;
      const own = await textId(text);
      if (runsSent.has(own)) return runsSent.get(own);
      const { status, body } = await api.putRun(id, text);
      if (status !== 200) return null;
      runsSent.set(own, body.hash);
      return body.hash;
    },
    /** The account holds this record, under this name (it was just loaded from there). */
    runSent(record, hash) {
      const own = textId(JSON.stringify(record)); // the text is taken now, before the page changes the record
      noting = Promise.all([noting, own.then((t) => runsSent.set(t, hash), () => {})]); // not noted: sent once more, under the same name
    },
    forget(id) { seen.delete(id); },
  };
}
