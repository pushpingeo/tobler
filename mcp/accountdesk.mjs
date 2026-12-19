// A key's desk when the key is on an account (accounts step 5, 18 Dec; design: the claude.ai project's
// claude/place-model-design-2026-12-17.md, section 9). The desk's places are the account's places, the same ones the
// web app keeps (web/accounts/places.mjs), so a site made on the web is on the desk and one made through MCP is on the
// web. What isn't a place (found candidates, counters, a file waiting to be used) stays on the key's own R2 desk, as
// before, without places.
//
//   load:  the first time a key on an account is used, its old desk's places are copied into the account, once
//          (D1 desk_copies), with a log line. Then the desk is the account's newest 50 live places, oldest first
//          (the working set, step 6, 19 Dec: an archived place is never on the desk). The desk also carries, for
//          reading only, the archived places' names (`archived`) and the account's project names (`projects`, id →
//          name), so list_places can say which project a site is in and a host that names an archived site is told so.
//   save:  each place that's new or changed is saved with compare-and-set on the version read. Nothing is deleted:
//          a place the engine leaves off the desk stays in the account. If someone changed a place elsewhere since
//          this call read it, the call fails and says so; the server's copy stands.
//
// deps: { db, bucket, now, oldDesk: { get() → desk|null, put(desk) }, log(line) }
import { deskPlaces, putPlace, copyDeskOnce, placeBody } from "../web/accounts/places.mjs";
import { listProjects } from "../web/accounts/projects.mjs";

export const DESK_PLACES = 50;
// What would be kept of a place: a change only the engine sees (a key the body doesn't hold) isn't a change.
const print = (p) => JSON.stringify(placeBody(p));

export function accountDesk(key, { db, bucket, now = Date.now, oldDesk, log = () => {} }) {
  const subject = `user:${key.account}`;
  const read = new Map(); // id → { version, print }
  return {
    async loadDesk() {
      const old = (await oldDesk.get()) || {};
      // Once per key: D1's desk_copies decides (a desk with nothing to copy is noted too); the old desk then says
      // `copied`, so later calls don't ask D1 again.
      if (!old.copied) {
        const c = await copyDeskOnce({ db, bucket, now: now() }, subject, key.hash, old);
        if (!c.already) log(`desk copied into account ${key.account} for key ${key.id}: ${c.copied} place${c.copied === 1 ? "" : "s"}${c.skipped ? `, ${c.skipped} not copied` : ""}`);
      }
      const { places, versions, archived } = await deskPlaces({ db, bucket }, subject, { limit: DESK_PLACES });
      const projects = Object.fromEntries((await listProjects(db, subject)).map((t) => [t.id, t.name]));
      read.clear();
      for (const p of places) read.set(p.id, { version: versions.get(p.id), print: print(p) });
      const { places: _old, copied, ...rest } = old;
      return { ...rest, places, archived, projects, account: true };
    },
    async saveDesk(desk) {
      // archived and projects are the account's, read for this call: never written back to the key's own desk.
      const { places = [], account, archived, projects, ...rest } = desk || {};
      for (const p of places) {
        const had = read.get(p.id);
        if (had && had.print === print(p)) continue;
        const out = await putPlace({ db, bucket, now: now() }, subject, p.id, { version: had?.version ?? 0, body: p });
        if (out.ok) { read.set(p.id, { version: out.version, print: print(p) }); continue; }
        if (out.status === 409) throw new Error(`"${p.name}" was changed somewhere else (in Tobler on the web, or another key on this account) since this call read it, so this call's change to it wasn't kept. Ask again.`);
        throw new Error(`"${p.name}" couldn't be kept in the account: ${out.error}`);
      }
      await oldDesk.put({ ...rest, places: [], copied: true });
    },
  };
}
