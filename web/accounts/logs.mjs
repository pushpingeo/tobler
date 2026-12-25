// Session logs through tobler-web (accounts step 4, 17 Dec; invariant 7 as Rob reworded it, ~22:28). Where accounts
// are open, the page sends its logs here, same origin, with its session cookie; tobler-web works out who is signed in
// and passes the account's id to tobler-api's Accounts entrypoint (worker/worker.js) over a service binding. The page
// names an account only to be refused when the session is another's (auth.mjs accountRequest), and the entrypoint has no
// public address, so nobody can write a log as someone else.
//
//   POST /logs   { session, seq, page, log } → stored by tobler-api, with the account's id when signed in
//
// Signed out, an entry carries no account id (the same as tobler-api's own /logs). Signed in, the day is noted in D1's
// log_days, so forgetAccountLogs (account deletion, step 7) can delete the account's entries from each day's store.
//
// deps: { db (the adapter in auth.mjs, or null), api (the API binding: log(), forgetLogs()), now }
import { sameOrigin, accountRequest } from "./auth.mjs";

export const LOGS_MAX_BYTES = 1_050_000; // tobler-api takes a place entry up to 1 MB
const HEAD = { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: HEAD });

export async function handleLogs(request, { db, api, now = Date.now() }) {
  if (!db || !api) return json({ error: "Not found" }, 404);
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  if (!sameOrigin(request)) return json({ error: "Logs are sent from Tobler's own pages." }, 403);
  if (Number(request.headers.get("content-length") || 0) > LOGS_MAX_BYTES) return json({ message: "Log entry too large." }, 413);
  const raw = await request.text();
  if (raw.length > LOGS_MAX_BYTES) return json({ message: "Log entry too large." }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ message: "Bad request" }, 400); }
  // A page that loaded signed out logs without an account, whoever has signed in since (invariant 7).
  const { user, refused } = await accountRequest(db, request, { now, anonymous: true });
  if (refused) return refused;
  let out;
  try {
    out = await api.log({ ip: request.headers.get("cf-connecting-ip") || "unknown", account: user?.id || null,
      session: body?.session, seq: body?.seq, page: body?.page, log: body?.log });
  } catch (e) {
    return json({ ok: false, message: "Tobler's log store didn't answer." }, 502);
  }
  const { status = 502, ...rest } = out || {};
  if (user && status === 200 && /^\d{4}-\d{2}-\d{2}$/.test(String(rest.day || ""))) {
    await db.run("INSERT OR IGNORE INTO log_days (user_id, day) VALUES (?, ?)", user.id, rest.day);
  }
  return json(rest, status);
}

// Deletes every session log entry an account wrote, from every day it wrote on, then the record of those days.
// For account deletion (accounts step 7, not built yet). Days past the logs' retention are skipped: their store is
// already empty. Returns { deleted, days }.
export async function forgetAccountLogs(db, api, userId, { now = Date.now(), retentionDays = 90 } = {}) {
  const rows = await db.all("SELECT day FROM log_days WHERE user_id = ? ORDER BY day", userId);
  const since = new Date(now - (retentionDays + 2) * 864e5).toISOString().slice(0, 10);
  const days = rows.map((r) => r.day).filter((d) => d >= since);
  const out = days.length ? await api.forgetLogs({ account: userId, days }) : { ok: true, deleted: 0 };
  if (!out?.ok) throw new Error(`session logs not deleted: ${out?.message || "no answer"}`);
  await db.run("DELETE FROM log_days WHERE user_id = ?", userId);
  return { deleted: out.deleted, days: days.length };
}
