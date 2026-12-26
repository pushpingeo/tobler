// Where an output page gets its run (the report, the briefing, the map series and the sheet). The link's # part holds
// the run slimmed: only the shapes the findings cite (js/share.js). Opened from Tobler, the page reads the whole run:
//   - inside the workspace (the Report tab, report.html?embed=1): from the workspace itself, which holds it;
//   - from a run's place (?place=<id>, since 18 Dec, the shell's tabs): signed in, from the account (tobler-web's
//     /places); signed out, from this browser's projects (IndexedDB, js/projectstore.js). Signed out nothing leaves
//     the browser (invariant 7): the account is asked only once /auth/me says someone is signed in;
//   - older links (?p=<project>): from that browser project.
// The stored run must be the same one as the link's: id, start time and presentation CRS.
import { decodeRun } from "./share.js";
import { loadProject, allProjects, movedOut } from "./projectstore.js";
import { linkedCode } from "./storedruns.js";
import { setPageAccount } from "./accountfetch.js";

// This page's run code: the link's # part, or the stored run its ?run= names (B5, 5 Dec). Read once per page.
let codeOnce = null;
export function pageCode() { return (codeOnce ||= linkedCode(globalThis.location)); }

// Where this page's run came from in Tobler: { place, project, embedded }. Ids only, never the place itself.
export function pageRef(search = globalThis.location?.search || "") {
  const q = new URLSearchParams(search);
  const id = (v) => (v && /^[\w-]{1,80}$/.test(v) ? v : null);
  return { place: id(q.get("place")), project: id(q.get("p")), embedded: q.get("embed") === "1" };
}

export function sameRun(stored, linked) {
  const a = linked?.tobler_run, b = stored?.tobler_run;
  return !!a && !!b && b.id === a.id && b.started_at === a.started_at && b.presentation_crs?.code === a.presentation_crs?.code
    && !!stored.features?.some((f) => f.properties?.role === "site");
}

// The workspace around an embedded page (same origin): its full record for the linked run, or null.
function fromWorkspace(linked) {
  try {
    const w = globalThis.parent;
    if (!w || w === globalThis || typeof w.__toblerRunFor !== "function") return null;
    return w.__toblerRunFor(linked) || null;
  } catch { return null; } // another origin: nothing
}

// Signed in: the place's kept runs, read until the linked one is found. Signed out: null, having sent only /auth/me.
export async function fromAccount(placeId, linked, fetchFn = (...a) => fetch(...a)) {
  const get = async (path) => { const r = await fetchFn(path, { credentials: "same-origin", cache: "no-store" }); return r.ok ? r.json() : null; };
  const me = await get("/auth/me").catch(() => null);
  if (me?.available) setPageAccount(me.signed_in ? me.id : null); // so a link made from this page is noted against the right account
  if (!me?.signed_in) return null;
  // Deleted by its owner (410, 20 Dec): said, so the page shows the link's own copy with a note, not as if it were kept.
  const pr = await fetchFn(`/places/${encodeURIComponent(placeId)}`, { credentials: "same-origin", cache: "no-store" }).catch(() => null);
  if (pr?.status === 410) return { deleted: true };
  const place = pr?.ok ? await pr.json().catch(() => null) : null;
  for (const h of (place?.body?.runs || []).slice().reverse()) {
    const rec = await get(`/places/${encodeURIComponent(placeId)}/runs/${encodeURIComponent(h)}`).catch(() => null);
    if (sameRun(rec, linked)) return rec;
  }
  return null;
}

// Signed out (or a run kept in this browser while signed in, such as one that read a secured layer): any browser
// project holding a run of that place that is the linked one.
export async function fromBrowser(placeId, linked, all = allProjects) {
  for (const p of await all()) {
    const hit = (p.runs || []).find((x) => x?.tobler_run?.place_id === placeId && sameRun(x, linked));
    if (hit) return hit;
  }
  return null;
}

// The person's note on a run's site (js/sitenote.js), as it is now, for Download data on a page of its own. It's the site's,
// not the run's, so it's read from the live site: this browser's (never a copy left behind by a move), else the account's.
// Only for the person's own whole run: a shared link has no note. → { note } or { error } when it couldn't be looked up.
export async function siteNote({ record, full } = {}, { all = allProjects, fetchFn = (...a) => fetch(...a) } = {}) {
  const id = record?.tobler_run?.place_id;
  if (!full || !id) return { note: null };
  try {
    for (const p of await all()) {
      const site = movedOut(p) ? null : (p.places || []).find((x) => x.id === id && !x.moved_at);
      if (site) return { note: site.note || null };
    }
    const get = (path) => fetchFn(path, { credentials: "same-origin", cache: "no-store" });
    const me = await get("/auth/me");
    if (!me.ok || !(await me.json())?.signed_in) return { note: null };
    const r = await get(`/places/${encodeURIComponent(id)}`);
    if (r.status === 404 || r.status === 410) return { note: null };
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { note: (await r.json())?.body?.note || null };
  } catch (e) { return { error: e.message || String(e) }; }
}

// { record, full, from, deleted? }: full is true when the whole run was found; deleted when its site was (20 Dec). ref: pageRef(), or (older callers) a project id.
export async function openRun(hash, ref = null, { load = loadProject, all = allProjects, fetchFn } = {}) {
  const linked = await decodeRun(String(hash || "").replace(/^#/, ""));
  const r = typeof ref === "string" ? { project: ref } : ref || {};
  const found = (record, from) => ({ record, full: true, from });
  try {
    const w = fromWorkspace(linked);
    if (w) return found(w, "workspace");
    if (r.place) {
      const kept = await fromBrowser(r.place, linked, all).catch(() => null);
      if (kept) return found(kept, "browser");
      const acc = await fromAccount(r.place, linked, fetchFn);
      if (acc?.deleted) return { record: linked, full: false, from: "link", deleted: true };
      if (acc) return found(acc, "account");
    }
    if (r.project) {
      const project = await load(r.project);
      const hit = (project?.runs || []).find((x) => sameRun(x, linked));
      if (hit) return found(hit, "browser");
    }
  } catch { /* fall back to the link's run */ }
  return { record: linked, full: false, from: "link" };
}
