// Deleting an account (accounts step 7, H27; design: the claude.ai project's claude/place-model-design-2026-12-17.md,
// sections 9 and 11; invariant 7: "deleting an account deletes its places, records, keys, pinned answers, the share
// links it made and its session logs"). Rob's yes to the plan, 18 Dec ~11:02: immediate, confirmed by typing the
// account's email.
//
// How it runs: as a job that can stop and pick up again. An `account_deletions` row is written first (the random id and
// what's left; never the email), the account is marked deleted (so can(), keys and sign-in refuse it from that moment)
// and its sessions end. Then each part goes, every step safe to run twice. A deletion that stops part-way (an error, or
// its budget of storage calls for one request) is finished by tobler-web's daily run (finishPending).
//
// What goes, in order:
//   projects  its projects and its working set (19 Dec)
//   places    every place it owns, unless another account also owns it: every R2 object under p/<id>/ (the body, any
//             older body left behind, every full run record; soft-deleted places too), its tuples, its row. A place it
//             only views or edits: its own tuple. Pinned answers aren't built; when they are, they're in the body.
//   links     every share link noted against it (share_links), unless another account noted the same link (a run's
//             link is named by its own hash, so two people sharing the same run share one link). Links its MCP keys
//             made before links were noted carry the key's name in R2's metadata, and are found by listing mcp/ (only
//             names unique among keys). Web links made before 18 Dec, or signed out, can't be told apart: they expire
//             90 days after they were made.
//   keys      each key's old desk in R2 (mcp/desk/<hash>.json) and its desk_copies row; the key row becomes a revoked
//             marker holding only its hash (no account, no name), because mcp/keys.json still answers for a key D1
//             doesn't know (one release), and a deleted row would let a file key work again.
//   sign-in   sessions, sign-in tokens for its email, then the users row (the email can sign up again, as a new account).
//   logs      forgetAccountLogs (web/accounts/logs.mjs) through tobler-api's Accounts entrypoint. The release's log store
//             has no forget() until the next release: until then the deletion waits ('waiting'), keeping only its
//             log_days rows and its account_deletions row (the random id, no email), and the daily run tries again.
//
// deps: { db: { all, run }, places: R2 tobler-places, runs: R2 tobler-runs, api: { forgetLogs } | null, now, budget }
import { forgetAccountLogs } from "./logs.mjs";
import { sameOrigin, sessionUser, normalEmail, COOKIE } from "./auth.mjs";

const iso = (ms) => new Date(ms).toISOString();
const USER_ID = /^u_[A-Za-z0-9_-]{4,64}$/;
export const BUDGET = 600; // storage calls one request may spend before leaving the rest to the daily run

// Every object under a prefix, a page at a time. `bucket.list` is R2's: { objects: [{ key, customMetadata? }], truncated, cursor }.
async function* listAll(bucket, opts) {
  let cursor;
  do {
    const page = await bucket.list({ ...opts, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects || []) yield o;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

/** What deleting would remove, for the dialog: { places, keys, links, older_web_links_unknown: true }. */
export async function deletionSummary(db, userId) {
  const subject = `user:${userId}`;
  const [{ places }] = await db.all(`SELECT COUNT(*) AS places FROM tuples t JOIN places p ON t.object = 'place:' || p.id
    WHERE t.subject = ? AND t.relation = 'owner' AND p.deleted_at IS NULL`, subject);
  const [{ keys }] = await db.all("SELECT COUNT(*) AS keys FROM keys WHERE user_id = ? AND revoked_at IS NULL", userId);
  const [{ links }] = await db.all("SELECT COUNT(*) AS links FROM share_links WHERE user_id = ?", userId);
  return { places, keys, links };
}

/** Start: the marker row, the account marked deleted, its sessions ended. Safe to call twice. */
export async function startDeletion({ db, now = Date.now() }, userId) {
  if (!USER_ID.test(String(userId))) throw new Error("not an account id");
  // The account's keys by the name MCP gave their links (mcp/desk.mjs whichKey: label, or key-<first 8 of hash>),
  // kept here before the keys lose them. Only names no other key has, so no one else's link is matched.
  const mine = await db.all("SELECT hash, label FROM keys WHERE user_id = ?", userId);
  const names = [];
  for (const k of mine) {
    const name = k.label || `key-${k.hash.slice(0, 8)}`;
    const [{ n }] = k.label ? await db.all("SELECT COUNT(*) AS n FROM keys WHERE label = ?", k.label) : [{ n: 1 }];
    if (n === 1) names.push(name);
  }
  await db.run(`INSERT INTO account_deletions (user_id, started_at, updated_at, key_labels) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id) DO NOTHING`, userId, iso(now), iso(now), JSON.stringify(names));
  await db.run("UPDATE users SET deleted_at = COALESCE(deleted_at, ?) WHERE id = ?", iso(now), userId);
  await db.run("DELETE FROM sessions WHERE user_id = ?", userId);
}

/**
 * Carry a deletion on from wherever it got to. Returns { finished, logs, removed: { places, objects, links, keys },
 * error? }. `finished` is true when nothing of the account is left but, while logs wait, its log_days and marker row.
 */
export async function runDeletion({ db, places: placesBucket, runs: runsBucket, api = null, now = Date.now(), budget = BUDGET }, userId) {
  const [job] = await db.all("SELECT * FROM account_deletions WHERE user_id = ?", userId);
  if (!job) return { finished: false, error: "no deletion started for this account" };
  const subject = `user:${userId}`;
  const removed = { places: 0, objects: 0, links: 0, keys: 0 };
  let spent = 0;
  const spend = (n = 1) => { spent += n; if (spent > budget) throw Object.assign(new Error("budget"), { budget: true }); };
  const note = async (patch) => {
    const sets = Object.keys(patch).map((k) => `${k} = ?`).join(", ");
    await db.run(`UPDATE account_deletions SET ${sets}, updated_at = ? WHERE user_id = ?`, ...Object.values(patch), iso(now), userId);
  };
  try {
    // Places it owns (soft-deleted ones too: their tuples stay until now).
    const owned = await db.all("SELECT object FROM tuples WHERE subject = ? AND relation = 'owner'", subject);
    for (const { object } of owned) {
      const id = object.slice("place:".length);
      spend();
      const [{ others }] = await db.all("SELECT COUNT(*) AS others FROM tuples WHERE object = ? AND relation = 'owner' AND subject != ?", object, subject);
      if (others) { await db.run("DELETE FROM tuples WHERE object = ? AND subject = ?", object, subject); continue; }
      const keys = [];
      for await (const o of listAll(placesBucket, { prefix: `p/${id}/` })) keys.push(o.key);
      for (let i = 0; i < keys.length; i += 1000) { spend(); await placesBucket.delete(keys.slice(i, i + 1000)); }
      removed.objects += keys.length;
      // The row before its tuples: a place with no row can do and be nothing (can.mjs), so a stop between leaves no
      // place anyone can reach.
      await db.run("DELETE FROM places WHERE id = ?", id);
      await db.run("DELETE FROM tuples WHERE object = ?", object);
      removed.places++;
    }
    // Places it views or edits but doesn't own: only its own say.
    await db.run("DELETE FROM tuples WHERE subject = ?", subject);

    // Share links it made.
    const links = await db.all("SELECT object FROM share_links WHERE user_id = ?", userId);
    for (const { object } of links) {
      spend();
      const [{ others }] = await db.all("SELECT COUNT(*) AS others FROM share_links WHERE object = ? AND user_id != ?", object, userId);
      if (!others) { await runsBucket.delete(object); removed.links++; }
      await db.run("DELETE FROM share_links WHERE object = ? AND user_id = ?", object, userId);
    }
    // Links its MCP keys made before links were noted: their R2 metadata names the key.
    const names = new Set(JSON.parse(job.key_labels || "[]"));
    if (names.size) {
      const old = [];
      spend();
      for await (const o of listAll(runsBucket, { prefix: "mcp/", include: ["customMetadata"] })) {
        if (o.key.startsWith("mcp/desk/") || !names.has(o.customMetadata?.key)) continue;
        old.push(o.key);
      }
      for (const object of old) {
        spend();
        const [{ others }] = await db.all("SELECT COUNT(*) AS others FROM share_links WHERE object = ?", object);
        if (!others) { await runsBucket.delete(object); removed.links++; }
      }
      await note({ key_labels: "[]" });
    }

    // Keys: the old desk, the copy's record, then the row as a revoked marker (hash only).
    const keys = await db.all("SELECT hash FROM keys WHERE user_id = ?", userId);
    for (const { hash } of keys) {
      spend();
      await runsBucket.delete(`mcp/desk/${hash}.json`);
      await db.run("DELETE FROM desk_copies WHERE key_hash = ?", hash);
      removed.keys++;
    }
    await db.run("DELETE FROM desk_copies WHERE user_id = ?", userId);
    await db.run("DELETE FROM projects WHERE user_id = ?", userId);
    await db.run("DELETE FROM working_sets WHERE user_id = ?", userId);
    await db.run("UPDATE keys SET user_id = NULL, label = NULL, revoked_at = COALESCE(revoked_at, ?) WHERE user_id = ?", iso(now), userId);

    // Sign-in: sessions, the email's sign-in tokens, then the account itself.
    await db.run("DELETE FROM sessions WHERE user_id = ?", userId);
    await db.run("DELETE FROM login_tokens WHERE email = (SELECT email FROM users WHERE id = ?)", userId);
    await db.run("DELETE FROM users WHERE id = ?", userId);

    // Session logs, last: they're the part that may have to wait for the release.
    let logs = job.logs;
    if (logs !== "done") {
      if (!api) { logs = "waiting"; await note({ logs, last_error: "the log store isn't connected here" }); }
      else {
        try { await forgetAccountLogs(db, api, userId, { now }); logs = "done"; await note({ logs, last_error: null }); }
        catch (e) { logs = "waiting"; await note({ logs, last_error: String(e?.message || e).slice(0, 300) }); }
      }
    }
    if (logs === "done") {
      await db.run("DELETE FROM log_days WHERE user_id = ?", userId);
      await db.run("DELETE FROM account_deletions WHERE user_id = ?", userId);
    }
    return { finished: true, logs, removed };
  } catch (e) {
    if (e.budget) { await note({ last_error: "stopped part-way (one request's share); the daily run carries on" }); return { finished: false, logs: job.logs, removed, stopped: "budget" }; }
    await note({ last_error: String(e?.message || e).slice(0, 300) });
    return { finished: false, logs: job.logs, removed, error: e.message };
  }
}

/** The daily run: carry on every deletion that isn't finished (stopped part-way, or waiting for the log store). */
export async function finishPending(deps) {
  const rows = await deps.db.all("SELECT user_id FROM account_deletions ORDER BY started_at");
  const out = [];
  for (const { user_id } of rows) out.push({ user_id, ...(await runDeletion(deps, user_id)) });
  return out;
}

// ---- tobler-web's /account (the page, signed in) -----------------------------------------------------------------
//   GET  /account/summary   { places, keys, links } for the dialog
//   POST /account/delete    { email } (typed by the person, must be the account's) → { deleted, finished, logs }
//                           and the session cookie cleared. Same-origin writes only, as everywhere (auth.mjs).
const HEAD = { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
const reply = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { ...HEAD, ...extra } });

export async function handleAccount(request, { db, places, runs, api = null, now = Date.now(), budget = BUDGET }) {
  if (!db) return reply({ error: "Not found" }, 404);
  if (!sameOrigin(request)) return reply({ error: "Accounts are managed from Tobler's own pages." }, 403);
  const user = await sessionUser(db, request, now);
  if (!user) return reply({ error: "Sign in first." }, 401);
  const path = new URL(request.url).pathname;
  if (path === "/account/summary" && request.method === "GET") return reply(await deletionSummary(db, user.id));
  if (path === "/account/delete" && request.method === "POST") {
    if (!places || !runs) return reply({ error: "Accounts can't be deleted here." }, 404);
    let body = null;
    try { body = await request.json(); } catch { /* below */ }
    // Both sides normalised: sign-in stores emails lower-cased, but a row made another way (the live check's) may not be.
    const typed = normalEmail(body?.email);
    if (!typed || typed !== normalEmail(user.email)) return reply({ error: "Type your account's email address exactly to confirm." }, 400);
    await startDeletion({ db, now }, user.id);
    const out = await runDeletion({ db, places, runs, api, now, budget }, user.id);
    return reply({ deleted: true, finished: !!out.finished, logs: out.logs || "to do" }, 200,
      { "set-cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
  }
  return reply({ error: "Not found" }, 404);
}
