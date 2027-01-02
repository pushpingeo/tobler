// tobler-web: serves Tobler's site from Cloudflare (B2, 5 Dec 2026).
//
// Almost every request is a static file, answered by Cloudflare's asset server before this code runs (free, not
// counted as a Worker request). Only /hosted/* comes here: a same-origin path to the atlas's hosted files on
// data.asktobler.com (the OpenStreetMap copy, the hosted copies' dated snapshots and, until 16 Dec, the voice model). Same origin means no CORS rule to keep in step, and
// it opens on networks that block the newly registered data.asktobler.com (fault 19), since the fetch happens inside
// Cloudflare. A proxy is a door (lesson 12): GET and HEAD only, three folders only, no cookies or tokens passed on.
// Since 16 Dec the voice folder is Tobler's own bucket, read through a binding (ownVoice, below); OpenStreetMap still
// comes from the atlas's bucket until Tobler pins its releases (invariant 15 phase 3).
//
// And /auth/* (accounts step 3, 17 Dec): sign-in links and sessions, web/accounts/auth.mjs.
//
// And /logs (accounts step 4, 17 Dec): session logs from the page where accounts are open, passed to tobler-api's
// Accounts entrypoint over the API service binding with the signed-in account's id (web/accounts/logs.mjs).
//
// And /places (accounts step 5, 18 Dec): a signed-in account's places and full run records, D1's index and R2's
// tobler-places (web/accounts/places.mjs). Signed out, it answers 401 and the page never calls it.
//
// And /projects, /working-set (19 Dec, the working set): projects as names to group places, and the open sites kept
// so another device opens the same ones (web/accounts/projects.mjs).
// And /account/* (accounts step 7, 18 Dec): the dialog's summary and deleting the account (web/accounts/deleteaccount.mjs),
// with a daily run that finishes any deletion left part-way.
//
// And /runs (B5, 5 Dec): stored runs in R2 (`tobler-runs`, every object deleted after 90 days by the bucket's rule).
// POST /runs takes a run's share code (what a long link carries after #), checks it decodes to a run with nothing
// secured in it, and stores it under an id from its own hash; GET /runs/<id> gives the code back. Writes are limited
// per visitor (Cloudflare's rate-limiting binding, never KV). It takes nothing else, so it can't be used as a file store.

import { checkCode, runIdOf, RUN_ID, MAX_CODE } from "../js/storedruns.js";
import { handleAuth, fromD1, accountRequest, readCookie } from "./accounts/auth.mjs";
import { handleLogs } from "./accounts/logs.mjs";
import { handlePlaces } from "./accounts/places.mjs";
import { handleProjects } from "./accounts/projects.mjs";
import { handleAccount, finishPending } from "./accounts/deleteaccount.mjs";
import { goneKey, isTombstone, sweepDeleted } from "./accounts/erase.mjs";

const UPSTREAM = "https://data.asktobler.com/";
const FOLDERS = /^(osm|voice|files)\/[A-Za-z0-9._\-/]+$/;
const PASS_IN = ["range", "if-none-match", "if-modified-since", "if-range"];
const PASS_OUT = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified", "cache-control", "cf-cache-status"];
// Files that never change once published, so Cloudflare's edge may keep them (7 Dec: every range read of the copy went
// back to the bucket, cf-cache-status DYNAMIC, and a big Central Belt read timed out at 20 s): the OpenStreetMap copy's
// dated release folders (osm/2026-11-29/…) and the voice's versioned folders (voice/kokoro-82m-v1.0/…). The market
// manifests (osm/uk.json) change with each release and are never kept; a release's own manifest (osm/uk/2026-12-09.json)
// and the hosted copies' dated snapshots (files/<id>/<date>/, invariant 15 phase 3) never change, so they are. Files over Cloudflare's cacheable size (512 MB
// on this plan: Scotland's buildings) pass through uncached, as before.
export const IMMUTABLE = /^(osm\/\d{4}-\d{2}-\d{2}\/|osm\/[a-z]+\/\d{4}-\d{2}-\d{2}\.json$|files\/[^/]+\/\d{4}-\d{2}-\d{2}\/|voice\/[^/]+-v\d[^/]*\/)/;
const KEEP_S = 30 * 24 * 3600;
// Cloudflare's largest cacheable file on this plan, and the paths this isolate has seen to be over it (a few dozen files
// at most; a new isolate learns again from the first answer's length).
const MAX_KEPT = 512 * 1024 * 1024, TOO_BIG = new Set();
const noteTooBig = (path) => { if (TOO_BIG.size < 500) TOO_BIG.add(path); };

export async function hosted(request, fetchFn = fetch, env = {}) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const url = new URL(request.url);
  const path = url.pathname.slice("/hosted/".length);
  if (!FOLDERS.test(path) || path.split("/").some((p) => p === "." || p === "..")) return new Response("Not found", { status: 404 });
  if (path.startsWith("voice/")) return ownVoice(request, path, env);
  const headers = new Headers();
  for (const k of PASS_IN) { const v = request.headers.get(k); if (v) headers.set(k, v); }
  // A part-file request is never answered with the whole file (F138, 24 Dec). Asked to keep a file, Cloudflare drops the
  // Range from its first request so it can keep all of it; over 512 MB it can't, and that first asker got the whole file
  // (1.4 GB for the first 13 KB of New York's buildings). So: a path seen to be too big isn't asked to be kept again, and
  // a 200 to a part-file request is dropped unread and asked again straight from the bucket, which honours the Range.
  const keep = IMMUTABLE.test(path) && !url.search && !TOO_BIG.has(path), part = request.method === "GET" && headers.has("range");
  const ask = (kept) => fetchFn(UPSTREAM + path + url.search, { method: request.method, headers, ...(kept ? { cf: { cacheEverything: true, cacheTtl: KEEP_S } } : {}) });
  let res;
  try {
    res = await ask(keep);
    if (Number(res.headers.get("content-length")) > MAX_KEPT || (keep && part && res.status === 200)) noteTooBig(path);
    if (part && res.status === 200 && !headers.has("if-range")) {
      await res.body?.cancel().catch(() => {});
      res = keep ? await ask(false) : null;
      if (res?.status === 200) { await res.body?.cancel().catch(() => {}); res = null; }
      if (!res) return new Response("The hosted copy sent the whole file for a part of it", { status: 502 });
    }
  } catch {
    return new Response("The hosted copy didn't answer", { status: 502 });
  }
  const out = new Headers();
  for (const k of PASS_OUT) { const v = res.headers.get(k); if (v) out.set(k, v); }
  // The report and briefing pages are cross-origin isolated (COEP require-corp); same-origin is all they need.
  out.set("cross-origin-resource-policy", "same-origin");
  out.set("x-robots-tag", "noindex, nofollow");
  return new Response(request.method === "HEAD" ? null : res.body, { status: res.status, headers: out });
}

// The voice is Tobler's own since 16 Dec (invariant 15 phase 3; Rob's yes, 17:37): R2 bucket `tobler-assets`, made and
// filled by .github/workflows/assets-setup.yml, which checks every file against js/voicefiles.js before uploading. The
// bucket has no public address; this is its only door, read-only. No fallback to the atlas's copy: a missing file is a
// missing file, and the page plays the briefing silent with captions and says why.
const VOICE_KEEP = /^voice\/[^/]+-v\d[^/]*\/(?!manifest\.json$)/; // versioned files never change; the manifest may be rewritten
// Any page may read the voice (Rob, 16 Dec ~21:30): since the atlas's copy went, a page off tobler-web (github.io)
// reads asktobler.com's, cross-origin. The files are public, versioned and hash-checked by the page, and the door is
// read-only with no cookies or tokens, so "*" opens nothing new. The page's fetches are simple GETs (no preflight).
// CORP stays same-origin: it only governs no-cors loads, which this route has no reason to serve elsewhere.
const VOICE_CORS = { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range, accept-ranges, etag" };
const voiceSays = (text, status) => new Response(text, { status, headers: VOICE_CORS });
async function ownVoice(request, path, env) {
  const bucket = env.TOBLER_ASSETS;
  if (!bucket) return voiceSays("Tobler's copy of the voice isn't connected here", 503);
  let obj;
  try { obj = await bucket.get(path, { range: request.headers, onlyIf: request.headers }); } catch { return voiceSays("Tobler's copy of the voice didn't answer", 502); }
  if (!obj) return voiceSays("Not found", 404);
  const out = new Headers(VOICE_CORS);
  if (obj.writeHttpMetadata) obj.writeHttpMetadata(out);
  out.set("etag", obj.httpEtag);
  out.set("accept-ranges", "bytes");
  out.set("cache-control", VOICE_KEEP.test(path) ? "public, max-age=31536000, immutable" : "no-cache");
  out.set("cross-origin-resource-policy", "same-origin");
  out.set("x-robots-tag", "noindex, nofollow");
  // onlyIf failed (an If-None-Match that matches): R2 gives the object without a body.
  if (!("body" in obj)) return new Response(null, { status: 304, headers: out });
  const r = obj.range;
  if (r && request.headers.get("range")) {
    const start = r.offset ?? (r.suffix != null ? obj.size - r.suffix : 0);
    const len = r.length ?? (r.suffix ?? obj.size - start);
    out.set("content-range", `bytes ${start}-${start + len - 1}/${obj.size}`);
    out.set("content-length", String(len));
    return new Response(request.method === "HEAD" ? null : obj.body, { status: 206, headers: out });
  }
  out.set("content-length", String(obj.size));
  return new Response(request.method === "HEAD" ? null : obj.body, { status: 200, headers: out });
}

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });

// env.RUNS: the R2 bucket; env.RUN_WRITES: the rate limiter (absent in tests that don't need it).
export async function runs(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/runs") {
    if (request.method !== "POST") return json({ error: "Use POST to store a run." }, 405);
    // Same origin only: the pages that store runs are this Worker's own.
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) return json({ error: "Runs are stored from Tobler's own pages." }, 403);
    const who = request.headers.get("cf-connecting-ip") || "unknown";
    if (env.RUN_WRITES) { const { success } = await env.RUN_WRITES.limit({ key: who }); if (!success) return json({ error: "Too many links made in a minute. Wait a moment and try again." }, 429); }
    const size = Number(request.headers.get("content-length") || 0);
    if (size > MAX_CODE + 16) return json({ error: "This run is too big to store; its long link still works." }, 413);
    // Whose link it is, before it's stored: refused when the browser has changed account under the page (F158).
    const { user, refused } = await linkMaker(request, env);
    if (refused) return refused;
    const code = (await request.text()).trim();
    let record;
    try { record = await checkCode(code); } catch (e) { return json({ error: `Not stored: ${e.message}.` }, 400); }
    const id = await runIdOf(code);
    // A deleted site's screens aren't stored again (20 Dec, web/accounts/erase.mjs): not from a stale tab, and not a
    // link its owner deleted.
    const placeId = record?.tobler_run?.place_id || null;
    if ((await env.RUNS.head?.(goneKey(`web/${id}`))) || (env.ACCOUNTS && placeId && (await isTombstone(fromD1(env.ACCOUNTS), placeId).catch(() => false))))
      return json({ error: "Not stored: the site this screen was made for has been deleted.", deleted: true }, 410);
    await env.RUNS.put(`web/${id}`, code, { httpMetadata: { contentType: "text/plain; charset=utf-8" }, customMetadata: { stored: new Date().toISOString() } });
    // Signed in, the link is noted against the account, so deleting the account removes it (accounts step 7).
    await noteShareLink(user, env, `web/${id}`, placeId);
    return json({ id, kept_days: 90 });
  }
  const id = url.pathname.slice("/runs/".length);
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "Method not allowed" }, 405);
  if (!RUN_ID.test(id)) return json({ error: "Not found" }, 404);
  // Runs stored from the pages are under web/, runs from tobler-mcp (B6) under mcp/: one link form for both.
  const obj = (await env.RUNS.get(`web/${id}`)) || (await env.RUNS.get(`mcp/${id}`));
  if (!obj) {
    // Deleted by whoever shared it (erase.mjs leaves a marker): said plainly, not as "expired".
    if ((await env.RUNS.head?.(goneKey(`web/${id}`))) || (await env.RUNS.head?.(goneKey(`mcp/${id}`))))
      return json({ error: "The site this screen was made for was deleted by whoever shared it.", deleted: true }, 410);
    return json({ error: "This run has expired or never existed." }, 404);
  }
  return new Response(request.method === "HEAD" ? null : obj.body, { headers: {
    "content-type": "text/plain; charset=utf-8", "cache-control": "private, max-age=3600",
    // The report and briefing pages are cross-origin isolated (COEP require-corp); same-origin is all they need.
    "cross-origin-resource-policy": "same-origin", "x-robots-tag": "noindex, nofollow" } });
}

// Which account made a share link (accounts step 7, 18 Dec): D1's share_links, where accounts are open and someone is
// signed in. Signed out, nothing is noted (the link stays ownerless, as before). A failure here never stops the link.
// The site it was made for is noted too (20 Dec), so deleting the site deletes the link; a link noted before then gets it
// the next time it's shared (the upsert fills a missing place_id, never changes one).
async function linkMaker(request, env) {
  if (!env.ACCOUNTS) return { user: null };
  try { return await accountRequest(fromD1(env.ACCOUNTS), request, { anonymous: true }); }
  catch (e) { console.log(`share link's maker not known: ${e.message}`); return { user: null }; }
}
async function noteShareLink(user, env, object, placeId = null) {
  if (!user) return;
  try {
    const db = fromD1(env.ACCOUNTS);
    await db.run(`INSERT INTO share_links (object, user_id, made_at, place_id) VALUES (?, ?, ?, ?)
      ON CONFLICT (object, user_id) DO UPDATE SET place_id = COALESCE(share_links.place_id, excluded.place_id)`, object, user.id, new Date().toISOString(), placeId);
  } catch (e) { console.log(`share link not noted: ${e.message}`); }
}

// Sign-in (accounts step 3, 17 Dec; web/accounts/auth.mjs). Only where the ACCOUNTS database is bound (the preview,
// tobler-web-beta); elsewhere /auth/me says accounts aren't available and the page hides sign-in.
export const authDeps = (env) => ({
  db: env.ACCOUNTS ? fromD1(env.ACCOUNTS) : null,
  mailer: env.MAILER, limiter: env.AUTH_LIMIT || null, now: Date.now(),
  ...(env.MAIL_FROM ? { from: env.MAIL_FROM } : {}),
});

// Deleting an account (accounts step 7, 18 Dec; web/accounts/deleteaccount.mjs). The preview only, like ACCOUNTS.
export const accountDeps = (env) => ({ db: env.ACCOUNTS ? fromD1(env.ACCOUNTS) : null, places: env.PLACES || null, runs: env.RUNS || null, api: env.API || null, now: Date.now() });

export default {
  // Once a day (the preview's cron, web/wrangler.toml): finish any account deletion that stopped part-way or is
  // waiting for the release's log store to be able to forget.
  async scheduled(event, env, ctx) {
    if (!env.ACCOUNTS) return;
    ctx.waitUntil(finishPending(accountDeps(env)).then((out) => { for (const x of out) console.log(`account deletion ${x.user_id.slice(0, 6)}…: ${x.finished ? "finished" : "not finished"}, logs ${x.logs}${x.error ? `, ${x.error}` : ""}`); }));
    // Deleted sites (20 Dec, erase.mjs): erase those due, check yesterday's again, prune old tombstones.
    if (env.PLACES) ctx.waitUntil(sweepDeleted(accountDeps(env)).then((o) => console.log(`deleted sites: ${o.erased} erased, ${o.rechecked} rechecked, ${o.pruned} pruned${o.stopped ? ", stopped (budget)" : ""}`)).catch((e) => console.log(`deleted sites sweep failed: ${e.message}`)));
  },
  async fetch(request, env) {
    // A thrown error answers 500 with its message in a header (20 Dec: a staged version threw on every request and the
    // deploy check could only say "500"), so the check can say what broke. No stack, no request data.
    try { return await route(request, env); }
    catch (e) { return new Response("Tobler had a problem answering that.", { status: 500, headers: { "x-tobler-error": String(e?.message || e).slice(0, 200).replace(/[^\x20-\x7e]/g, "?") } }); }
  },
};

// The front address and the app (2 Jan; docs/releasing.md, "The front page"). The app is at /app everywhere. What "/"
// gives depends on FRONT_PAGE (wrangler.toml): "landing" shows about.html to people who are new here, and sends anyone
// signed in, or whose link is for the app, on to it; without it "/" is the app, as it always was. People signed out with
// sites kept in their browser are sent on by the page itself, before it draws (about.html): only the browser knows them.
const APP_LINKS = ["open", "place", "app", "basemap", "prefetchAfter"]; // what links to the app's map carry
const asset = async (request, env, path) => {
  const res = await env.ASSETS.fetch(new Request(new URL(path, request.url), request));
  const out = new Response(res.body, res);
  out.headers.set("cache-control", "no-cache"); // which page an address gives can change: always ask
  out.headers.append("vary", "cookie");
  return out;
};
const inApp = (res) => { res.headers.set("cross-origin-opener-policy", "same-origin"); res.headers.set("cross-origin-embedder-policy", "credentialless"); return res; };
export async function front(request, env) {
  const url = new URL(request.url);
  if (url.pathname === "/app") return inApp(await asset(request, env, "/"));
  if (env.FRONT_PAGE !== "landing") return inApp(await asset(request, env, "/"));
  if (readCookie(request) || APP_LINKS.some((k) => url.searchParams.has(k)))
    return new Response(null, { status: 302, headers: { location: `/app${url.search}`, "cache-control": "no-store" } });
  return asset(request, env, "/about");
}

async function route(request, env) {
  {
    const url = new URL(request.url);
    if ((url.pathname === "/" || url.pathname === "/app") && (request.method === "GET" || request.method === "HEAD")) return front(request, env);
    if (url.pathname.startsWith("/auth/")) return handleAuth(request, authDeps(env));
    if (url.pathname === "/places" || url.pathname.startsWith("/places/")) return handlePlaces(request, { db: env.ACCOUNTS ? fromD1(env.ACCOUNTS) : null, bucket: env.PLACES || null, runs: env.RUNS || null });
    if (url.pathname === "/projects" || url.pathname.startsWith("/projects/") || url.pathname === "/working-set")
      return handleProjects(request, { db: env.ACCOUNTS ? fromD1(env.ACCOUNTS) : null, bucket: env.PLACES || null, runs: env.RUNS || null });
    if (url.pathname.startsWith("/account/")) return handleAccount(request, accountDeps(env));
    if (url.pathname === "/logs") return handleLogs(request, { db: env.ACCOUNTS ? fromD1(env.ACCOUNTS) : null, api: env.API || null });
    if (url.pathname.startsWith("/hosted/")) return hosted(request, fetch, env);
    if (url.pathname === "/runs" || url.pathname.startsWith("/runs/")) return runs(request, env);
    return env.ASSETS.fetch(request);
  }
}
