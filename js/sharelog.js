// Session logs for improving Tobler. While "Share my sessions" is on (the default; the welcome card says so),
// each finished turn's log goes to Tobler's servers, trimmed: shapes inside the turn become a summary, long text and
// long lists are cut, and anything that looks like an API key is removed. The full log stays in the page for
// "Download the log". Sending never blocks or breaks the page: failures are ignored.
//
// The places a turn used go as their own entries, their outlines as made (invariant 7, Rob, 17 Dec ~22:28: "we want it
// to be useful"): WGS 84, every vertex, never simplified or rounded; each outline once per session until it changes.
// A place from a secured service goes without its outline (secured-service data is never stored). Where to send
// (url) is asked at send time: tobler-web's own /logs where accounts are open, so a signed-in entry carries the
// account's id (added on the server from the session; the page names its account only so another's session is refused,
// js/accountfetch.js); tobler-api's /logs elsewhere.

// An ArcGIS REST address may be private, so no shared log carries one, whichever path wrote the turn (4 Dec).
import { redactService } from "./servicesite.js";
import { boundsOf, longestArray } from "./arrays.js";
import { accountHeaders } from "./accountfetch.js";
import { fromDevice } from "./devicelocation.js";

const MAX_TEXT = 4000;      // the person's words and the analyst's reply
const MAX_STRING = 600;     // any other string
const MAX_LIST = 40;        // items kept from a long list
const MAX_CHARS = 100_000;  // the whole turn, under the Worker's 120k body limit
const KEY = /sk-ant-[A-Za-z0-9_-]{8,}/g;

const isPosition = (a) => Array.isArray(a) && a.length >= 2 && a.length <= 4 && a.every((n) => typeof n === "number");

// A GeoJSON geometry becomes its type, vertex count and bounding box: enough to see where and how big.
function geometrySummary(g) {
  const pts = [];
  const walk = (c) => { if (isPosition(c)) pts.push(c); else if (Array.isArray(c)) c.forEach(walk); };
  if (g.type === "GeometryCollection") (g.geometries || []).forEach((x) => walk(x.coordinates)); else walk(g.coordinates);
  if (!pts.length) return { type: g.type };
  const r = (n) => Math.round(n * 1e4) / 1e4;
  return pts.length === 1 ? { type: g.type, at: pts[0].slice(0, 2).map(r) }
    : { type: g.type, vertices: pts.length, bbox: boundsOf(pts).map(r) };
}

function trim(v, key = "") {
  if (typeof v === "string") {
    const s = redactService(v.replace(KEY, "[key removed]"));
    const max = key === "user" || key === "sent" || key === "reply" ? MAX_TEXT : MAX_STRING;
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
  }
  if (Array.isArray(v)) {
    if (v.length && v.every(isPosition)) return { positions: v.length };
    const kept = v.slice(0, MAX_LIST).map((x) => trim(x));
    if (v.length > MAX_LIST) kept.push(`…${v.length - MAX_LIST} more left out`);
    return kept;
  }
  if (v && typeof v === "object") {
    if (typeof v.type === "string" && ("coordinates" in v || v.type === "GeometryCollection")) return geometrySummary(v);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trim(x, k)]));
  }
  return v;
}

// One turn's log, ready to send. Halves the longest list until it fits; cuts outright as a last resort.
export function trimLog(entry, { maxChars = MAX_CHARS } = {}) {
  const v = trim(entry);
  let text = JSON.stringify(v);
  while (text.length > maxChars) {
    const arr = longestArray(v);
    if (!arr || arr.length < 2) break;
    arr.length = Math.ceil(arr.length / 2);
    v.trimmed = true;
    text = JSON.stringify(v);
  }
  return text.length > maxChars ? { cut: true, head: text.slice(0, maxChars - 200) } : v;
}

// A random id for this page load, so a session's turns can be put back together. Not tied to the person.
export function newSessionId() {
  try { return crypto.randomUUID(); } catch { return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`; }
}

// A short fingerprint of a geometry, to tell an outline already sent from a changed one. Not a security hash.
export function geometryPrint(g) {
  const s = JSON.stringify(g ?? null);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${s.length.toString(36)}-${(h >>> 0).toString(36)}`;
}

// The largest outline sent whole (characters of JSON); tobler-api and tobler-web take place entries up to 1 MB. A
// bigger one goes without its geometry and says so, rather than cut: a cut outline isn't the place as made.
export const MAX_OUTLINE_CHARS = 900_000;

// A turn while someone's own location is in the conversation (Rob, 2 Jan 2027, U29): what ran, how long it took and what
// it cost, never the words, the site's name or anything found near it, which between them say where the person is.
export const LEFT_OUT = "uses the person's own location: where it is, and what's near it, is never logged";
export function privateTurn(e = {}) {
  const tools = (e.events || []).map((x) => x?.tool).filter(Boolean), at = (e.events || []).find((x) => x?.location)?.location;
  const f = e.feedback;
  return { at: e.at, ...(e.ms != null ? { ms: e.ms } : {}), ...(e.usage ? { usage: e.usage } : {}), ...(tools.length ? { tools } : {}), ...(at ? { location: at } : {}),
    ...(f ? { feedback: { on: f.on, ...(f.rating ? { rating: f.rating } : {}), ...(f.turn_at ? { turn_at: f.turn_at } : {}) } } : {}),
    ...(e.error ? { failed: true } : {}), left_out: LEFT_OUT };
}

// One place, as a log entry: its outline as made, how it was made, its role and name. Never a file's bytes, a
// service's address or a secured service's shape.
export function placeEntry(p) {
  const g = p?.feature?.geometry || null;
  const out = { id: String(p?.id ?? ""), name: String(p?.name ?? "").slice(0, 200), made: p?.origin?.method || null,
    ...(p?.role || p?.origin?.role ? { role: p.role || p.origin.role } : {}), ...(p?.status ? { status: p.status } : {}) };
  if (fromDevice(p?.origin)) return { id: out.id, made: out.made, geometry: null, left_out: LEFT_OUT };
  if (p?.origin?.service?.secured) return { ...out, geometry: null, left_out: "from a secured service: its shape is never stored" };
  if (!g) return { ...out, geometry: null };
  const text = JSON.stringify(g);
  if (text.length > MAX_OUTLINE_CHARS) return { ...out, geometry: null, left_out: `outline too large to log (${text.length} characters)` };
  return { ...out, geometry: g, crs: "EPSG:4326" };
}

// Which places a turn used: any made or changed during it (its print differs from `before`), any its tool calls named
// (by name, alias or id), and the place the conversation is about. Of those, the ones whose outline this session hasn't
// sent yet (`sent`: id → print, updated here).
export function placesUsed(places, { before = new Map(), events = [], focus = null, sent = new Map() } = {}) {
  const named = new Set();
  const walk = (v) => { if (typeof v === "string") named.add(v.trim().toLowerCase()); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") Object.values(v).forEach(walk); };
  for (const e of events) if (e?.tool) walk(e.input);
  if (focus) named.add(String(focus).toLowerCase());
  const out = [];
  for (const p of places) {
    const print = geometryPrint(p?.feature?.geometry);
    const touched = before.get(p.id) !== print
      || [p.name, p.alias, p.id].some((n) => n && named.has(String(n).toLowerCase()));
    if (!touched || sent.get(p.id) === print) continue;
    sent.set(p.id, print);
    out.push(placeEntry(p));
  }
  return out;
}

// Sends one entry. `enabled` is read at send time, so the switch applies at once. `release` (H6, 14 Dec): the page's
// version (js/release.js), stored in each entry, so the digest can tell the preview's sessions from the release's
// (both write to one log store).
// `personal` says whether someone's own location is, or has been, in this session: then turns go as privateTurn, and no
// site's outline goes at all (one drawn beside it gives it away as surely).
// `url` is a string or a function giving one (asked at send time). Same-origin sends carry the session cookie.
export function createLogSharer({ url, enabled, session = newSessionId(), fetchFn = (...a) => fetch(...a), release = null, personal = () => false }) {
  let seq = 0;
  const post = (log) => {
    const to = typeof url === "function" ? url() : url;
    if (!to || !enabled()) return null;
    const body = JSON.stringify({ session, seq: seq++, page: globalThis.location?.pathname || "/", log: release ? { release, ...log } : log });
    const same = /^\//.test(to);
    // keepalive lets a send finish if the tab closes, but only for bodies under 64 KB.
    return fetchFn(to, { method: "POST", headers: { "content-type": "application/json", ...(same ? accountHeaders() : {}) }, body, keepalive: body.length < 60_000, ...(same ? { credentials: "same-origin" } : {}) })
      .then((r) => r.ok).catch(() => false);
  };
  return {
    session,
    share(entry) { return post(personal() ? privateTurn(entry) : trimLog(entry)); },
    // Place entries (placesUsed): one send each, untrimmed, so an outline is never cut to fit beside a turn.
    sharePlaces(entries = []) { return personal() ? [] : entries.map((place) => post({ at: new Date().toISOString(), place })); },
  };
}
