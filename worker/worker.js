// tobler-api: Tobler's own Cloudflare Worker.
//
//   POST /v1/messages  Claude proxy. Holds the Anthropic key, pins the model, caps max_tokens,
//                      and limits calls per visitor and in total per day. The page names a prompt and its skills
//                      ({ prompt, messages, tools }); the system prompt and skill text are added here (B3). A visitor's
//                      own key comes in the body as own_key: used for that call only, never stored or logged, and
//                      the daily limits don't apply to it.
//   POST /v1/read      One document's text read once by the model (13 Dec 2026; invariant 7 as reworded with Rob,
//                      16:33): { skill: { name, version }, document: { name, pages: [{ page, text }] } }. The text is
//                      sent on to Anthropic and nothing of it is stored or logged here; it counts as one analyst call.
//                      Its own size limit (READ_MAX_BODY), since a document is bigger than a conversation.
//   POST /v1/figure    One picture of a map figure's page, read once by the model (31 Dec 2026; V1): { picture: <a JPEG in base64> }. What's asked
//                      and the reply's shape are Tobler's (tobler-skills src/figure.mjs); what comes back is cut to a figure's short
//                      fields, so this can't be used to read a picture of anything else at length. Nothing is stored or logged. Its own
//                      route because its size limit and its schema are its own, and so that /v1/messages never takes a picture. It
//                      counts as one analyst call, and has a daily limit of its own.
//   POST /atlas        Finding only, in the AI Living World Atlas (find_datasets, get_dataset; invariant 15: the
//                      atlas finds, Tobler keeps. fetch_features and vocabulary went 21 Dec: a page old enough to
//                      ask for one is told to reload), adding the atlas key, through the ATLAS service
//                      binding (a Worker can't fetch another Worker on the account by workers.dev: 1042).
//   POST /firms        NASA FIRMS active fire / thermal hotspot detections (VIIRS, MODIS) for a box, with the
//                      FIRMS MAP_KEY added here. Returns GeoJSON. Open data under NASA's open data policy.
//   POST /historic-maps Past land uses read from old Ordnance Survey maps of Great Britain (the lab's
//                      historical-maps-pollution API, 9 Dec), for a box no more than 10 km a side, with its key
//                      (HISTORICAL_MAPS_API_KEY) added here. The API sends no CORS headers and its key never reaches a page.
//   POST /logs         A trimmed log of one conversation turn, sent by the page while "Share my sessions" is on
//                      (on by default; the welcome card says so). Stored for 90 days, one store per day.
//                      Signed-in visitors' logs come by the Accounts entrypoint instead (below), never this route.
//   GET  /logs?day=    Reads a day's logs back, for the weekly digest (scripts/log-digest.mjs). Needs the read key:
//                      sha256("tobler-logs:" + ATLAS_MCP_KEY) in hex, so no new secret is needed in the repo.
//   GET  /skills       The skills' names, versions and descriptions (never their text), for the page and the gate.
//   GET  /health       Liveness check, no counters, with the version that answered ({ id, tag }; every reply also
//                      carries it as x-tobler-version, H6 step 3).
//
// Only allowed origins are served. Counters live in a Durable Object (one per visitor per day, one for
// the daily total), not KV: KV refuses more than one write a second to a key, and the page sends ten
// atlas calls at once. A Durable Object handles its calls one at a time, so the counts are exact.

import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
// Tobler's prompts and the skills the model reads (B3, 5 Dec 2026): the private repo pushpingeo/tobler-skills, checked
// out here by the deploy (and for local tests) and bundled into the Worker. Never served to a browser.
import { buildRequest, cutCopy, manifest, RequestError } from "./private/src/index.mjs";
// Anthropic's limits in plain words, shared with the page and MCP (robustness pass, 9 Dec).
import { modelLimit } from "../js/modellimit.js";

// Finding only (invariant 15; narrowed 21 Dec, the last of three steps: the Worker took both, the page stopped asking
// on 16 Dec and that page is the release since v3, now the Worker drops the old). Only a page from before v3, still
// open in a tab, asks for a retired tool: it's told to reload, as a page from before B3 is on /v1/messages.
const ATLAS_TOOLS = new Set(["find_datasets", "get_dataset"]);
const ATLAS_RETIRED = new Set(["fetch_features", "vocabulary"]);
const MAX_BODY = 120_000;
// A session log entry may be one place's outline as made (invariant 7, 17 Dec), which can be larger than a turn.
const LOG_MAX_BODY = 1_000_000;
const READ_MAX_BODY = 450_000; // about 110,000 tokens of text at most; the page sends less (js/docread.js)
// FIRMS sources Tobler may ask for (near real-time; the archive "_SP" ones too, for a date).
const FIGURE_MAX_BODY = 2_000_000; // one JPEG in base64; the page sends less (js/figurecopy.js)
const FIRMS_SOURCES = new Set(["VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT", "MODIS_NRT", "VIIRS_SNPP_SP", "VIIRS_NOAA20_SP", "MODIS_SP", "LANDSAT_NRT"]);
const FIRMS_MAX_DEG2 = 400; // keeps one call to a few FIRMS transactions
// The historic maps API (lab, 9 Dec): Great Britain only, a box at most 10 km a side (its own limit, checked here first
// so a bad box costs no upstream call). Side lengths on the sphere, good to well under 1% at these sizes.
const HISTORIC_MAPS_URL = "https://historical-maps-pollution.robdunfey.workers.dev";
const HISTORIC_MAPS_GB = [-9, 49.5, 2.5, 61];
const HISTORIC_MAPS_MAX_SIDE_KM = 10;
export function boxSidesKm([w, so, e, n]) {
  const R = 6371.0088, rad = Math.PI / 180;
  return { width: R * (e - w) * rad * Math.cos(((so + n) / 2) * rad), height: R * (n - so) * rad };
}
// EPSG registry (apps.epsg.org/api/v1): read-only paths the coordinate tools need, and their query fields.
const EPSG_PATHS = [
  /^(CoordRefSystem|GeodeticCoordRefSystem|ProjectedCoordRefSystem|Transformation|ConcatenatedOperation|CoordOperation|CoordOperationMethod|Extent|Datum|DatumEnsemble|Ellipsoid|PrimeMeridian|Unit)\/\d{1,6}$/,
  /^(CoordRefSystem|Transformation|ConcatenatedOperation|Extent)\/\d{1,6}\/export$/,
  /^Extent\/\d{1,6}\/polygon$/,
  /^(CoordRefSystem|Transformation|Extent|VersionHistory)$/,
  /^Transformation\/crs$/,
];
const EPSG_QUERY = new Set(["keywords", "page", "pageSize", "includeDeprecated", "includeWorld", "sourceCRSCode", "targetCRSCode", "format", "formatVersion"]);
const EPSG_MAX_BYTES = 3_000_000;
// Public ArcGIS REST services that don't let a web page read them (no CORS headers): Tobler's page asks here instead
// (26 Nov, a site from a service; Rob's go). Public only: no token, no cookies, no login is ever passed on. Only
// service, layer, query and export requests, only the parameters the page uses, only hostnames (no IP addresses or
// local names), and a size cap. Nothing is logged or stored.
const ARCGIS_PATH = /^\/(?:[^/?#]+\/)*rest\/services\/(?:[^/?#]+\/)+(MapServer|FeatureServer)(?:\/\d+)?(?:\/(query|export))?\/?$/i;
const ARCGIS_QUERY = new Set(["f", "geometry", "geometryType", "inSR", "spatialRel", "distance", "units", "outFields", "returnGeometry", "resultRecordCount",
  "objectIds", "outSR", "maxAllowableOffset", "bbox", "bboxSR", "imageSR", "size", "dpi", "format", "transparent", "layers", "where"]);
const ARCGIS_MAX_BYTES = 5_000_000;
export function arcgisTarget(raw) {
  let u;
  try { u = new URL(String(raw || "")); } catch { return { error: "That isn't an address." }; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return { error: "Only plain https addresses." };
  const h = u.hostname.toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) || /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(h)) return { error: "Only public hostnames." };
  if (!ARCGIS_PATH.test(u.pathname)) return { error: "Only ArcGIS REST map and feature services." };
  for (const k of u.searchParams.keys()) {
    if (/^token$/i.test(k)) return { error: "Secured services aren't fetched through Tobler's server." };
    if (!ARCGIS_QUERY.has(k)) return { error: `Unknown parameter: ${k}` };
  }
  const v = [...u.searchParams.values()];
  if (v.some((x) => x.length > 2000 || /[\r\n]/.test(x))) return { error: "Bad parameter value." };
  return { url: u.toString() };
}

// FIRMS CSV → GeoJSON points. Numbers stay numbers; acq_date + acq_time become one ISO time.
export function firmsCsvToGeoJSON(csv) {
  const lines = csv.trim().split(/\r?\n/);
  if (!lines.length || !/latitude/i.test(lines[0])) return { type: "FeatureCollection", features: [] };
  const head = lines[0].split(",");
  const iLat = head.indexOf("latitude"), iLon = head.indexOf("longitude");
  const features = [];
  for (const line of lines.slice(1)) {
    const v = line.split(",");
    if (v.length < head.length) continue;
    const p = {};
    head.forEach((h, i) => { if (i !== iLat && i !== iLon) p[h] = v[i] !== "" && !isNaN(+v[i]) && !/date|time|satellite|instrument|version|daynight|confidence/.test(h) ? +v[i] : v[i]; });
    if (p.acq_date && p.acq_time) { const t = String(p.acq_time).padStart(4, "0"); p.acquired_utc = `${p.acq_date} ${t.slice(0, 2)}:${t.slice(2)} UTC`; }
    features.push({ type: "Feature", geometry: { type: "Point", coordinates: [+v[iLon], +v[iLat]] }, properties: p });
  }
  return { type: "FeatureCollection", features };
}
const DAY_MS = 24 * 60 * 60 * 1000;

export class Counter extends DurableObject {

  // Adds one to `name` unless it has reached `limit`. Returns { ok, count }.
  // Calls to one object run one at a time, so check-and-add can't race.
  async hit(name, limit) {
    const s = this.ctx.storage;
    const count = (await s.get(name)) || 0;
    if (count >= limit) return { ok: false, count };
    await s.put(name, count + 1);
    // Each object covers one day; clear it out two days later so storage doesn't pile up.
    if ((await s.getAlarm()) == null) await s.setAlarm(Date.now() + 2 * DAY_MS);
    return { ok: true, count: count + 1 };
  }

  async peek(name) {
    return (await this.ctx.storage.get(name)) || 0;
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

// Session logs: one object per day. SQLite-backed, so a day's logs can be listed in order and paged.
// The whole day is deleted 90 days after its first log (LOG_RETENTION_DAYS).
// `account` (17 Dec, invariant 7): the account's user id (u_…) on a signed-in entry, put there by tobler-web from the
// session (through the Accounts entrypoint) or by tobler-mcp from the key's account, never by the page. forget()
// deletes an account's entries from this day; which days to visit is kept in D1 (log_days), so deleting an account
// visits only the days it wrote on.
export class LogStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, visitor TEXT, session TEXT, seq INTEGER, page TEXT, body TEXT)");
    const cols = ctx.storage.sql.exec("PRAGMA table_info(logs)").toArray().map((c) => c.name);
    if (!cols.includes("account")) ctx.storage.sql.exec("ALTER TABLE logs ADD COLUMN account TEXT");
  }

  async add(rec, retentionDays) {
    this.ctx.storage.sql.exec("INSERT INTO logs (at, visitor, session, seq, page, body, account) VALUES (?, ?, ?, ?, ?, ?, ?)",
      rec.at, rec.visitor, rec.session, rec.seq, rec.page, rec.body, ACCOUNT_ID.test(String(rec.account || "")) ? rec.account : null);
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + retentionDays * DAY_MS);
    return { ok: true };
  }

  // Oldest first, `limit` at a time after id `after`.
  async list(after = 0, limit = 200) {
    return this.ctx.storage.sql.exec("SELECT id, at, visitor, session, seq, page, body, account FROM logs WHERE id > ? ORDER BY id LIMIT ?", after, limit)
      .toArray().map((r) => ({ ...r, log: JSON.parse(r.body), body: undefined, account: r.account || undefined }));
  }

  // Deletes every entry of one account from this day. Returns how many went.
  async forget(account) {
    if (!ACCOUNT_ID.test(String(account || ""))) return { deleted: 0 };
    const c = this.ctx.storage.sql.exec("DELETE FROM logs WHERE account = ? OR json_extract(body, '$.account') = ?", account, account);
    return { deleted: c.rowsWritten ?? 0 };
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
// An account's id, as web/accounts/auth.mjs makes it.
export const ACCOUNT_ID = /^u_[A-Za-z0-9_-]{22}$/;

async function sha256hex(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const logReadKey = (atlasKey) => sha256hex(`tobler-logs:${atlasKey}`);

async function visitorId(request, env) {
  return visitorIdOf(request.headers.get("CF-Connecting-IP") || "unknown", env);
}
// Counters and session logs know a visitor by a hash of their IP, so no IP is stored. Since 18 Dec the hash is an
// HMAC-SHA256 keyed with the secret LOG_SALT (Rob's yes, 18 Dec ~06:02): a plain hash of an IPv4 address can be undone by
// hashing all 4.3 billion of them, a keyed one can't without the secret. One fixed salt, so the digest can still tell a
// visitor across days. Without LOG_SALT (local tests, or before the secret is set) it falls back to the plain hash.
const saltKeys = new Map();
async function visitorIdOf(ip, env = {}) {
  const data = new TextEncoder().encode(String(ip || "unknown"));
  let bytes;
  if (env?.LOG_SALT) {
    if (!saltKeys.has(env.LOG_SALT)) saltKeys.set(env.LOG_SALT, crypto.subtle.importKey("raw", new TextEncoder().encode(env.LOG_SALT), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]));
    bytes = await crypto.subtle.sign("HMAC", await saltKeys.get(env.LOG_SALT), data);
  } else {
    bytes = await crypto.subtle.digest("SHA-256", data);
  }
  return [...new Uint8Array(bytes).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// One session log entry, checked, counted against the visitor's day and stored in the day's LogStore. Shared by the
// public POST /logs (signed out, or a page off tobler-web) and the Accounts entrypoint (tobler-web, with the account).
// Returns [status, body].
export async function storeLog(env, { vid, account = null, session, seq, page, log }) {
  if (env.LOGS_ENABLED !== "yes") return [200, { ok: false, message: "Session logging is off." }];
  if (!/^[a-z0-9-]{8,64}$/i.test(String(session || ""))) return [400, { message: "session id missing" }];
  if (!Number.isInteger(seq) || seq < 0 || seq > 10000) return [400, { message: "seq must be a whole number" }];
  if (!log || typeof log !== "object") return [400, { message: "log missing" }];
  if (account != null && !ACCOUNT_ID.test(String(account))) return [400, { message: "account id isn't right" }];
  // The account's id goes in the body as well as its own column: the LogStore class is tobler-api's (the release's), and
  // until a release brings the column, an entry from the preview is stored by the older code, which keeps only the
  // body. forget() matches either. A body's own "account" is never kept: only the server's.
  const clean = { ...log };
  delete clean.account;
  if (account) clean.account = account;
  const body = JSON.stringify(clean);
  // A turn stays under the old limit; only a place entry (an outline as made) may be larger.
  if (body.length > (log.place ? LOG_MAX_BODY : MAX_BODY)) return [413, { message: "Log entry too large." }];
  const day = new Date().toISOString().slice(0, 10);
  const used = await counter(env, `${day}:${vid}`).hit("logs", +env.LOGS_PER_VISITOR_DAILY || 300);
  if (!used.ok) return [429, { message: "Log limit reached for today." }];
  await env.LOGS.get(env.LOGS.idFromName(`logs:${day}`)).add({
    at: new Date().toISOString(), visitor: vid, session, seq, page: String(page || "").slice(0, 200), body, account,
  }, +env.LOG_RETENTION_DAYS || 90);
  return [200, { ok: true, day }];
}

// The body as text, never holding more than `most` bytes: a request that says it's bigger is refused before any of it is read, and one that doesn't
// say, or lies, is dropped as soon as it passes the limit. null: too big.
async function textUpTo(request, most) {
  if (+request.headers.get("content-length") > most) return null;
  const parts = [], reader = request.body?.getReader();
  for (let n = 0; reader; ) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((n += value.byteLength) > most) { await reader.cancel(); return null; }
    parts.push(value);
  }
  return new Blob(parts).text();
}
// A JPEG, by its first bytes, in plain base64. Nothing else is one: not a PNG, a PDF, a data: address or a list of pictures.
const isJpeg = (p) => typeof p === "string" && p.startsWith("/9j/") && p.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(p);
// A conversation is words and tool calls. Anything else in it (a picture, a file, a kind that doesn't exist yet) is refused; a tool's result can hold one too.
const WORDS = /^(text|tool_use|tool_result|thinking|redacted_thinking)$/;
const holdsPicture = (messages) => Array.isArray(messages) && messages.some(({ content: c } = {}) => c != null && typeof c !== "string" && (!Array.isArray(c) || c.some((b) => !WORDS.test(b?.type) || (b.type === "tool_result" && holdsPicture([b])))));

function counter(env, name) {
  return env.COUNTER.get(env.COUNTER.idFromName(name));
}

// Which version of this Worker answered (H6 step 3, 14 Dec): the version_metadata binding's id, on /health and on every
// reply as x-tobler-version, so a staged deploy's checks can prove the new version answered them (a version override
// can be ignored while a deployment spreads, and a request that ignored it still answers, from the old version).
export const versionOf = (env) => ({ id: env.VERSION?.id || null, tag: env.VERSION?.tag || null });

// A figure's copy, as the page gets it: Tobler's own short fields and what it cost, never the model's reply as it came. A refusal, a reply cut off or
// one that isn't the schema's is a failure, said as one: half a copy could look like a whole one.
function figureReply(j, reply) {
  let copy = null;
  try { if (j.stop_reason === "end_turn") copy = JSON.parse(j.content.filter((b) => b.type === "text").map((b) => b.text).join("")); } catch { /* said below */ }
  if (!copy || typeof copy !== "object" || Array.isArray(copy)) return reply(502, { message: "The figure couldn't be read." });
  const { name, version } = manifest().skills.find((s) => s.name === "figure-copying");
  return reply(200, { copy: cutCopy(copy), usage: { input_tokens: j.usage?.input_tokens ?? null, output_tokens: j.usage?.output_tokens ?? null }, skill: `${name}@${version}`, model: String(j.model || "").slice(0, 60) });
}

async function handle(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": okOrigin ? origin : allowed[0] || "",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    const reply = (status, obj) =>
      new Response(JSON.stringify(obj), { status, headers: { ...cors, "content-type": "application/json" } });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return reply(200, { ok: true, service: "tobler-api", version: versionOf(env) });
    // The skills' names and versions: harmless, but only for Tobler's pages (and the gate, which sends no Origin).
    if (request.method === "GET" && url.pathname === "/skills") {
      if (origin && !okOrigin) return reply(403, { message: "This endpoint only serves Tobler." });
      return new Response(JSON.stringify(manifest()), { status: 200, headers: { ...cors, "content-type": "application/json", "cache-control": "no-store" } });
    }

    // Reading logs back: for the digest Action, not the page, so no origin; the read key instead.
    if (request.method === "GET" && url.pathname === "/logs") {
      const auth = request.headers.get("authorization") || "";
      if (!env.ATLAS_MCP_KEY || auth !== `Bearer ${await logReadKey(env.ATLAS_MCP_KEY)}`) return reply(401, { message: "Not allowed" });
      const day = url.searchParams.get("day") || "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return reply(400, { message: "day must be YYYY-MM-DD" });
      const after = Math.max(0, Math.floor(+url.searchParams.get("after") || 0));
      const limit = Math.min(500, Math.max(1, Math.floor(+url.searchParams.get("limit") || 200)));
      const entries = await env.LOGS.get(env.LOGS.idFromName(`logs:${day}`)).list(after, limit);
      return reply(200, { day, entries, more: entries.length === limit });
    }

    if (request.method === "GET" && url.pathname === "/arcgis") {
      if (!okOrigin) return reply(403, { message: "This endpoint only serves Tobler." });
      const target = arcgisTarget(url.searchParams.get("url"));
      if (target.error) return reply(400, { message: target.error });
      const day = new Date().toISOString().slice(0, 10);
      const used = await counter(env, `${day}:${await visitorId(request, env)}`).hit("arcgis", +env.ARCGIS_PER_VISITOR_DAILY || 3000);
      if (!used.ok) return reply(429, { message: "You've reached today's limit for reading map services through Tobler." });
      let r;
      try { r = await fetch(target.url, { headers: { accept: "application/json, image/png, */*" }, redirect: "manual", cf: { cacheTtl: 300 } }); }
      catch (err) { return reply(502, { message: `The service didn't answer Tobler's server either: ${String(err.message || err).slice(0, 120)}` }); }
      if (r.status >= 300 && r.status < 400) return reply(502, { message: "The service redirected (often to a sign-in page), so it isn't a public service Tobler can read." });
      const type = r.headers.get("content-type") || "";
      const image = /^image\/(png|jpeg)/i.test(type);
      if (!image && !/json|javascript|text\/plain/i.test(type)) return reply(502, { message: `The service answered with ${type.split(";")[0] || "something"} that isn't map data.` });
      const bytes = await r.arrayBuffer();
      if (bytes.byteLength > ARCGIS_MAX_BYTES) return reply(502, { message: "The service's answer was too large to pass on." });
      return new Response(bytes, { status: r.ok ? 200 : 502, headers: { ...cors, "content-type": image ? type : "application/json", "x-tobler-via": "tobler-api" } });
    }

    const route = request.method === "POST" && ["/v1/messages", "/v1/read", "/v1/figure", "/atlas", "/firms", "/historic-maps", "/epsg", "/logs"].includes(url.pathname) ? url.pathname : null;
    if (!route) return reply(404, { message: "Not found" });
    if (!okOrigin) return reply(403, { message: "This endpoint only serves Tobler." });

    const raw = route === "/v1/figure" ? await textUpTo(request, FIGURE_MAX_BODY) : await request.text();
    if (raw == null) return reply(413, { message: "That picture is too big to read." });
    if (route !== "/v1/figure" && raw.length > (route === "/v1/read" ? READ_MAX_BODY : route === "/logs" ? LOG_MAX_BODY : MAX_BODY)) return reply(413, { message: route === "/v1/read" ? "That document's text is too long to read in one go." : "Conversation too long. Start a new chat." });
    let body;
    try { body = JSON.parse(raw); } catch { return reply(400, { message: "Bad request" }); }
    // A reading becomes a request like any other, with the "read" prompt and the pages as its one message.
    if (route === "/v1/read") {
      const pages = Array.isArray(body?.document?.pages) ? body.document.pages : null;
      if (!pages?.length || pages.some((p) => !Number.isInteger(p?.page) || typeof p?.text !== "string")) return reply(400, { message: "No document pages to read." });
      const name = String(body.document.name || "the document").replace(/[\r\n]/g, " ").slice(0, 160);
      body = { prompt: { kind: "read", skill: body.skill }, max_tokens: 16000, own_key: body.own_key,
        messages: [{ role: "user", content: `The document: ${name}, ${pages.length} page${pages.length > 1 ? "s" : ""} of text.\n\n${pages.map((p) => `=== Page ${p.page} ===\n${p.text}`).join("\n\n")}` }] };
    }

    // Only the picture and the person's own key are taken from what was sent.
    if (route === "/v1/figure") {
      if (!isJpeg(body?.picture)) return reply(400, { message: "Send one JPEG picture of the figure." });
      body = { prompt: { kind: "figure" }, picture: body.picture, own_key: body.own_key };
    }
    if (route === "/v1/messages" && (body?.prompt?.kind === "figure" || holdsPicture(body?.messages))) return reply(400, { message: "Pictures aren't read here." });

    const day = new Date().toISOString().slice(0, 10);
    const visitor = counter(env, `${day}:${await visitorId(request, env)}`);

    if (route === "/logs") {
      const [status, out] = await storeLog(env, { session: body?.session, seq: body?.seq, page: body?.page, log: body?.log, vid: await visitorId(request, env), account: null });
      return reply(status, out);
    }

    if (route === "/firms") {
      const { source, bbox, days = 5, date } = body || {};
      if (!FIRMS_SOURCES.has(source)) return reply(400, { message: `Unknown FIRMS source. Use one of: ${[...FIRMS_SOURCES].join(", ")}` });
      if (!Array.isArray(bbox) || bbox.length !== 4 || bbox.some((v) => typeof v !== "number" || !isFinite(v))) return reply(400, { message: "bbox must be [west, south, east, north]" });
      const [w, so, e, n] = bbox;
      if (w >= e || so >= n || w < -180 || e > 180 || so < -90 || n > 90) return reply(400, { message: "bbox out of range" });
      if ((e - w) * (n - so) > FIRMS_MAX_DEG2) return reply(400, { message: `Area too large for one call (max ${FIRMS_MAX_DEG2} square degrees).` });
      const d = Math.round(+days);
      if (!(d >= 1 && d <= 5)) return reply(400, { message: "days must be 1 to 5 (NASA FIRMS allows no more)" });
      if (date != null && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return reply(400, { message: "date must be YYYY-MM-DD" });
      if (!env.FIRMS_MAP_KEY) return reply(500, { message: "FIRMS isn't set up (FIRMS_MAP_KEY missing)." });
      const used = await visitor.hit("firms", +env.FIRMS_PER_VISITOR_DAILY || 300);
      if (!used.ok) return reply(429, { message: "You've reached today's limit for satellite fire searches." });
      const area = [w, so, e, n].map((v) => Math.round(v * 1e4) / 1e4).join(",");
      const firmsUrl = `${env.FIRMS_URL || "https://firms.modaps.eosdis.nasa.gov/api/area/csv"}/${env.FIRMS_MAP_KEY}/${source}/${area}/${d}${date ? `/${date}` : ""}`;
      let r;
      try { r = await fetch(firmsUrl, { cf: { cacheTtl: 900 } }); }
      catch (err) { return reply(502, { message: `NASA FIRMS didn't answer: ${String(err.message || err).slice(0, 120)}` }); }
      const text = await r.text();
      if (!r.ok || !/latitude/i.test(text.slice(0, 200))) {
        // FIRMS answers errors as plain text (e.g. "Invalid MAP_KEY."); never echo the key.
        if (r.ok && !text.trim()) return reply(200, { type: "FeatureCollection", features: [], source, days: d });
        return reply(502, { message: `NASA FIRMS answered: ${text.replaceAll(env.FIRMS_MAP_KEY, "…").slice(0, 160)}` });
      }
      return reply(200, { ...firmsCsvToGeoJSON(text), source, days: d, ...(date ? { date } : {}) });
    }

    if (route === "/historic-maps") {
      const { bbox } = body || {};
      if (!Array.isArray(bbox) || bbox.length !== 4 || bbox.some((v) => typeof v !== "number" || !isFinite(v))) return reply(400, { message: "bbox must be [west, south, east, north]" });
      const [w, so, e, n] = bbox;
      if (w >= e || so >= n) return reply(400, { message: "bbox out of range" });
      const [gw, gs, ge, gn] = HISTORIC_MAPS_GB;
      if (e < gw || w > ge || n < gs || so > gn) return reply(400, { message: "The historic maps cover Great Britain only." });
      const side = boxSidesKm(bbox);
      if (side.width > HISTORIC_MAPS_MAX_SIDE_KM + 1e-6 || side.height > HISTORIC_MAPS_MAX_SIDE_KM + 1e-6) return reply(400, { message: `Box too large for one call (at most ${HISTORIC_MAPS_MAX_SIDE_KM} km a side).` });
      if (!env.HISTORICAL_MAPS_API_KEY) return reply(500, { message: "The historic maps service isn't set up (HISTORICAL_MAPS_API_KEY missing)." });
      const used = await visitor.hit("historic-maps", +env.HISTORIC_MAPS_PER_VISITOR_DAILY || 500);
      if (!used.ok) return reply(429, { message: "You've reached today's limit for historic map searches." });
      const area = bbox.map((v) => Math.round(v * 1e5) / 1e5).join(",");
      const u = `${(env.HISTORIC_MAPS_URL || HISTORIC_MAPS_URL).replace(/\/$/, "")}/observations?bbox=${area}`;
      const clean = (t) => String(t).replaceAll(env.HISTORICAL_MAPS_API_KEY, "…").slice(0, 160);
      let r;
      // Through the service binding: a Worker can't fetch another Worker on the account by workers.dev (1042, a bare 404).
      const call = env.HISTORIC_MAPS ? (x, o) => env.HISTORIC_MAPS.fetch(x, o) : (x, o) => fetch(x, o);
      try { r = await call(u, { headers: { "x-api-key": env.HISTORICAL_MAPS_API_KEY, accept: "application/json" } }); }
      catch (err) { return reply(502, { message: `The historic maps service didn't answer: ${clean(err.message || err)}` }); }
      const text = await r.text();
      let j = null;
      try { j = JSON.parse(text); } catch { /* not JSON: said below */ }
      if (!r.ok || !j || !Array.isArray(j.observations)) return reply(502, { message: `The historic maps service answered ${r.status}${j?.message || j?.error ? `: ${clean(j.message || j.error)}` : ""}.` });
      return reply(200, { query: j.query, count: j.count, truncated: !!j.truncated, coverage: j.coverage || null, observations: j.observations, caution: j.caution || null, credit: j.credit || [] });
    }

    if (route === "/epsg") {
      const path = String(body?.path || "").replace(/^\/+|\/+$/g, "");
      if (!EPSG_PATHS.some((re) => re.test(path))) return reply(400, { message: "That EPSG path isn't served here." });
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(body?.query || {})) {
        if (!EPSG_QUERY.has(k)) return reply(400, { message: `Unknown EPSG query field: ${k}` });
        const val = String(v);
        if (val.length > 100 || /[\r\n]/.test(val)) return reply(400, { message: `Bad value for ${k}` });
        q.set(k, val);
      }
      q.sort(); // one cache entry per question
      const used = await visitor.hit("epsg", +env.EPSG_PER_VISITOR_DAILY || 1000);
      if (!used.ok) return reply(429, { message: "You've reached today's limit for coordinate registry lookups." });
      const epsgUrl = `${env.EPSG_URL || "https://apps.epsg.org/api/v1"}/${path}/${q.size ? `?${q}` : ""}`;
      let r;
      try { r = await fetch(epsgUrl, { headers: { accept: "application/json" }, cf: { cacheTtl: 7 * 86400, cacheEverything: true } }); }
      catch (err) { return reply(502, { message: `The EPSG registry didn't answer: ${String(err.message || err).slice(0, 120)}` }); }
      const text = await r.text();
      if (text.length > EPSG_MAX_BYTES) return reply(502, { message: "The EPSG answer was too large to pass on." });
      if (!r.ok) return reply(r.status === 404 ? 404 : 502, { message: `The EPSG registry answered ${r.status}${r.status === 404 ? " (no such record)" : ""}.` });
      const type = /^\s*[[{]/.test(text) ? "application/json" : "text/plain; charset=utf-8";
      return new Response(text, { status: 200, headers: { ...cors, "content-type": type, "x-epsg-source": "EPSG Geodetic Parameter Dataset (IOGP), apps.epsg.org" } });
    }

    if (route === "/atlas") {
      if (body?.method === "tools/call" && ATLAS_RETIRED.has(body?.params?.name)) return reply(409, { message: "Tobler was updated a moment ago. Reload the page to carry on." });
      if (body?.method !== "tools/call" || !ATLAS_TOOLS.has(body?.params?.name)) return reply(403, { message: "Not allowed" });
      const used = await visitor.hit("atlas", +env.ATLAS_PER_VISITOR_DAILY || 2000);
      if (!used.ok) return reply(429, { message: "You've reached today's limit for map searches." });
      if (!env.ATLAS) return reply(500, { message: "The atlas link isn't set up (service binding ATLAS missing)." });
      let upstream;
      try {
        upstream = await env.ATLAS.fetch("https://atlas-mcp/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${env.ATLAS_MCP_KEY}` },
          body: JSON.stringify({ jsonrpc: "2.0", id: body.id ?? 1, method: "tools/call", params: { name: body.params.name, arguments: body.params.arguments || {} } }),
        });
      } catch (e) {
        return reply(502, { message: `The atlas didn't answer: ${String(e.message || e).slice(0, 120)}` });
      }
      return new Response(upstream.body, { status: upstream.status, headers: { ...cors, "content-type": "application/json" } });
    }

    // /v1/messages. The prompt first (B3): what the page named becomes the system prompt and skill text here. Until
    // the page that sends names is live, LEGACY_SYSTEM = "yes" lets an old page's raw system text through.
    let built;
    if (body?.system != null && env.LEGACY_SYSTEM === "yes") built = { system: body.system, messages: body.messages, tools: body.tools };
    // A page from before B3 (still open in a tab) sends system text: tell it to reload rather than "bad request".
    else if (body?.system != null && body?.prompt == null && Array.isArray(body?.messages)) return reply(409, { message: "Tobler was updated a moment ago. Reload the page to carry on." });
    else {
      try { built = buildRequest({ prompt: body?.prompt, messages: body?.messages, tools: body?.tools, ...(route === "/v1/figure" ? { picture: body.picture } : {}), ...(body?.system != null ? { system: body.system } : {}) }); }
      catch (e) {
        if (e instanceof RequestError) return reply(e.status, { message: e.message });
        return reply(500, { message: "Tobler couldn't build that request." });
      }
    }
    // A visitor's own key: used for this call alone. It's in the body, never a header, so Workers Logs can't record it.
    const ownKey = typeof body?.own_key === "string" ? body.own_key.trim() : "";
    if (ownKey && !/^sk-ant-[A-Za-z0-9_-]{20,250}$/.test(ownKey)) return reply(400, { message: "That doesn't look like an Anthropic API key." });
    if (!ownKey) {
      // A figure's own limit first; then the visitor's allowance, then the day's total.
      if (route === "/v1/figure") {
        const most = +env.FIGURES_PER_VISITOR_DAILY || 30, figures = await visitor.hit("figures", most);
        if (!figures.ok) return reply(429, { code: "figures_daily", message: `You've had ${most} figures read today, which is the most in a day. It resets at midnight UTC.` });
      }
      const mine = await visitor.hit("claude", +env.PER_VISITOR_DAILY || 200);
      // code: which cap, so the page can say what still works (js/claude.js). Both reset at midnight UTC.
      if (!mine.ok) return reply(429, { code: "visitor_daily", message: "You've used today's free AI requests. They reset at midnight UTC; to carry on now, add your own Anthropic key in Settings." });
      const all = await counter(env, `${day}:all`).hit("claude", +env.TOTAL_DAILY || 5000);
      if (!all.ok) return reply(429, { code: "total_daily", message: "Tobler's AI has used its allowance for today, across everyone. It resets at midnight UTC; to carry on now, add your own Anthropic key in Settings." });
    }

    let upstream;
    try {
      upstream = await fetch(env.ANTHROPIC_URL || "https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": ownKey || env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: env.MODEL,
          max_tokens: built.max_tokens ?? Math.min(+body.max_tokens || 4000, +env.MAX_TOKENS || 8000),
          system: built.system,
          messages: built.messages,
          tools: built.tools,
          // A reading is copying, not reasoning: no thinking, so the whole reply goes on the list (lesson 11).
          ...(route === "/v1/read" ? { thinking: { type: "disabled" } } : {}),
          ...(route === "/v1/figure" ? { thinking: built.thinking, output_config: built.output_config } : {}),
        }),
      });
    } catch (e) {
      return reply(502, { message: `Claude didn't answer: ${String(e.message || e).slice(0, 120)}` });
    }
    if (upstream.ok && route === "/v1/figure") return figureReply(await upstream.json().catch(() => null), reply);
    if (upstream.ok) return new Response(upstream.body, { status: upstream.status, headers: { ...cors, "content-type": "application/json" } });
    // Not ok: a spending limit, a rate limit or overload says so in plain words (429 for a limit the person can't
    // retry past, 503 for one a minute's wait clears); anything else goes back as Anthropic said it.
    const text = await upstream.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* not JSON */ }
    const limit = modelLimit(upstream.status, parsed, { ownKey: !!ownKey });
    if (limit) return reply(limit.retry ? 503 : 429, { code: limit.code, message: limit.message, ...(limit.until ? { until: limit.until } : {}) });
    return new Response(text, { status: upstream.status, headers: { ...cors, "content-type": "application/json" } });
}

// The Accounts entrypoint (accounts step 4, 17 Dec): reached only through a service binding that names it
// (tobler-web-beta's API binding, web/wrangler.toml), never by a public request, because it has no address. tobler-web
// reads the session from its cookie and D1, and passes the account's id here; nothing a browser sends can name an
// account. Methods are RPC calls (Workers RPC), so their arguments are plain values, not requests.
//   log({ ip, account, session, seq, page, log })  one session log entry, as POST /logs, with the account's id
//   forgetLogs({ account, days })                  deletes the account's entries from each listed day's LogStore
export class Accounts extends WorkerEntrypoint {
  async log({ ip, account = null, session, seq, page, log } = {}) {
    const [status, body] = await storeLog(this.env, { vid: await visitorIdOf(ip, this.env), account, session, seq, page, log });
    return { status, ...body };
  }
  async forgetLogs({ account, days = [] } = {}) {
    if (!ACCOUNT_ID.test(String(account || ""))) return { ok: false, message: "account id isn't right" };
    let deleted = 0;
    for (const day of days) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) continue;
      deleted += (await this.env.LOGS.get(this.env.LOGS.idFromName(`logs:${day}`)).forget(account)).deleted;
    }
    return { ok: true, deleted };
  }
}

export default {
  async fetch(request, env) {
    const res = await handle(request, env);
    const out = new Response(res.body, res);
    out.headers.set("x-tobler-version", versionOf(env).id || "unknown");
    return out;
  },
};
