// Stored runs (B5, 5 Dec 2026). A run's share link carries the run itself, slimmed and compressed, in its # part
// (js/share.js). Some apps cut long links (4,096 characters on some routes), so Copy link now stores that same code on
// tobler-web (R2 bucket `tobler-runs`, kept 90 days: Rob, 4 Dec) and copies a short link, `report?run=<id>`. What is
// stored is exactly what the long link already holds: nothing more leaves the browser. A run that holds anything from
// a secured service is never stored (it keeps the long link). No DOM here: tobler-web's Worker uses the same rules.
import { SHARE_PREFIX, MAX_LINK, decodeRun } from "./share.js";
import { isWebHost } from "./config.js";

export const RUN_ID = /^[A-Za-z0-9_-]{22}$/; // 128 bits, base64url
export const MAX_CODE = MAX_LINK; // the longest code a link may carry is the longest that's stored
export const KEPT_DAYS = 90;

// Same origin only: on github.io (or a file) a run keeps its long link.
export const storesRuns = (loc = globalThis.location) => !!loc && isWebHost(loc.hostname);

// A run that holds anything from a secured service (a person's or their organisation's own layer) is never stored
// (Rob, 4 Dec: secured data stays in the browser). Any `secured: true` anywhere in the record counts.
// The site keeps the mark in a link as `site.secured` (since 5 Dec); before that only its how_found words said it.
export function holdsSecured(record) {
  const seen = (v) => v && typeof v === "object" && (v.secured === true || Object.values(v).some(seen));
  return seen(record) || /secured service/i.test(String(record?.tobler_run?.site?.how_found || ""));
}

// The id: the first 128 bits of the code's SHA-256, base64url. The same run copied twice is one object; whoever has
// the id has a link to the run, just as whoever has the long link has the run (a capability link).
export async function runIdOf(code) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))).subarray(0, 16);
  return btoa(String.fromCharCode(...h)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// What the Worker will take: a share code that decodes to a run, with nothing secured in it. Returns the record or
// throws with words a person can read.
export async function checkCode(code) {
  if (typeof code !== "string" || !code.startsWith(SHARE_PREFIX)) throw new Error("not a Tobler run link");
  if (code.length > MAX_CODE) throw new Error("too big to store");
  if (!/^[A-Za-z0-9._-]+$/.test(code)) throw new Error("not a Tobler run link");
  let record;
  try { record = await decodeRun(code); } catch { throw new Error("not a Tobler run link"); }
  const r = record?.tobler_run;
  if (!r || !/^tobler-run\//.test(String(r.schema || "")) || !r.id) throw new Error("not a Tobler run");
  if (holdsSecured(record)) throw new Error("holds data from a secured service");
  return record;
}

// The short link for a page address that carries a code in its # part: ?run=<id> and no #; ?p (this browser's
// project) left off, as the long link leaves it off.
export function shortLink(href, id) {
  const u = new URL(href);
  u.hash = ""; for (const k of ["p", "place", "embed"]) u.searchParams.delete(k); u.searchParams.set("run", id);
  return u.href;
}

// Store a code; resolves to its id. fetchFn and origin for tests.
export async function storeCode(code, { fetchFn = fetch, origin = globalThis.location?.origin } = {}) {
  const res = await fetchFn(`${origin}/runs`, { method: "POST", headers: { "content-type": "text/plain" }, body: code });
  let j = null; try { j = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || !RUN_ID.test(j?.id || "")) throw new Error(j?.error || `the store answered ${res.status}`);
  return j.id;
}

// The code a page should draw: the # part if there is one, else the stored run named by ?run=.
export async function linkedCode(loc = globalThis.location, { fetchFn = fetch } = {}) {
  const hash = String(loc?.hash || "").replace(/^#/, "");
  if (hash) return hash;
  const id = new URLSearchParams(loc?.search || "").get("run");
  if (!id) return null;
  if (!RUN_ID.test(id)) throw new Error("This link isn't complete. Check it was copied whole.");
  let res;
  try { res = await fetchFn(`${loc.origin}/runs/${id}`); } catch { throw new Error("Tobler couldn't reach its store of shared links. Check the connection and reload."); }
  // Deleted by whoever shared it (20 Dec): said plainly. The screen can't be made again from here: its site is gone.
  if (res.status === 410) throw new Error("Whoever shared this analysis has since deleted the site it was made for, so the link no longer opens. If you need it, ask them to run it again and send a new link.");
  if (res.status === 404) throw new Error(`This link has expired or never existed. Shared analyses are saved for ${KEPT_DAYS} days; ask whoever sent it for a new link.`);
  if (!res.ok) throw new Error(`Tobler's store of shared links didn't answer. Try again in a moment (error ${res.status}).`);
  return (await res.text()).trim();
}
