// A site changed on two devices, or here and through MCP, joined (F161, 26 Dec; design: the claude.ai project's
// claude/changed-elsewhere-design-2026-12-26.md). The account's rule; js/accountplaces.js calls it before each save, and
// the save itself is still compare-and-set on the version (web/accounts/places.mjs). No DOM and no requests.
//
// A three-way merge of what the page has, what the page had when it last saved, and what the account holds:
// - The site itself (its outline, name, note and how it was made) is one thing, never joined field by field: changed here
//   only, the page's; changed there only, the account's; changed in both, a clash, and the page asks.
// - What's filed with it is joined and never asked about: analyses only ever grow, and each archived analysis, layer,
//   project and status keeps whichever side changed it.
import { sitePrint, printOf } from "./projectmerge.js";

export const ITSELF = ["id", "name", "alias", "given", "former", "kind", "feature", "extraParts", "origin", "edits", "scale", "scaleFrom", "note"];
export const FILED = ["runs", "runs_archived", "layers", "tags", "archived_at", "status", "screened_at"];
// Every other field the account keeps is in one of these two, or it would be dropped here without a word
// (test/changedelsewhere.test.mjs). These the page doesn't hold: they stay with the account's copy, and go when the page's
// own is written, as they always have.
export const NOT_THE_PAGES = ["proposal", "answers", "desk_at"];

/** The site itself as a short text, equal when nothing a person changed differs. A service's details are left out: the
 *  account cleans them as it saves (keptSecured), so its copy differs from the page's with nobody having changed it. */
export function itselfPrint(body) {
  const out = {};
  for (const k of ITSELF) if (body?.[k] !== undefined) out[k] = body[k];
  if (out.origin?.service) out.origin = { ...out.origin, service: undefined };
  return sitePrint(out);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const list = (x) => (Array.isArray(x) ? x : []);

/**
 * page: the site's body as the page would save it. was: the same at the page's last save or load (null: never).
 * held: what the account holds (null: nothing). agreed: itselfPrint of the account's copy when the two last agreed.
 * → { body: what to save, or null when the account already holds it; clash: the site itself changed on both sides;
 *     behind: it changed there only, so the page shows an older one }
 */
export function joinSite({ page, was = null, held = null, agreed = null }) {
  if (!held) return { body: page, clash: false, behind: false };
  const ours = itselfPrint(page), theirs = itselfPrint(held);
  const here = !was || ours !== itselfPrint(was), there = theirs !== agreed;
  const clash = here && there && ours !== theirs;
  const behind = !here && there && ours !== theirs;
  const body = { ...(here && !clash ? page : held) };
  const put = (k, v) => { if (v === undefined) delete body[k]; else body[k] = v; };

  body.runs = [...new Set([...list(held.runs), ...list(page.runs)])];
  const [awayNow, awayWas] = [new Set(list(page.runs_archived)), new Set(list(was?.runs_archived))];
  const away = [...new Set([...list(held.runs_archived), ...awayNow])].filter((h) => (awayNow.has(h) !== awayWas.has(h) ? awayNow.has(h) : list(held.runs_archived).includes(h)));
  put("runs_archived", away.length ? away : undefined);

  const before = new Map(list(was?.layers).map((l) => [l.atlas_id, l]));
  const layers = new Map(list(held.layers).map((l) => [l.atlas_id, l]));
  for (const l of list(page.layers)) if (!layers.has(l.atlas_id) || !same(l, before.get(l.atlas_id))) layers.set(l.atlas_id, l);
  put("layers", layers.size ? [...layers.values()] : held.layers);

  for (const k of ["tags", "archived_at", "status", "screened_at"]) put(k, same(page[k], was?.[k]) || (!was && page[k] === undefined) ? held[k] : page[k]);
  // Accepting a suggested site stands, whichever side did it; and the newest analysis is the later of the two.
  if (held.status === "accepted" && was?.status !== "accepted") body.status = "accepted";
  if (body.screened_at && held.screened_at > body.screened_at) body.screened_at = held.screened_at;
  return { body: printOf(body) === printOf(held) ? null : body, clash, behind };
}
