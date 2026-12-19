// How the page and the session tell screens apart (the working set, 19 Dec; Rob ~13:00: "track by site and number";
// architect review ~13:30). A screen's number (R1, R2…) counts within one page load and every browser project starts
// at R1, so two open sites can both have an R1. Inside the page a screen is known by its key: its site and its number.
// What people read ("R3 · Area 1"), links (?place= + code) and stored records keep the number alone.
//
// The key is opaque: built only here, never split or parsed anywhere else (invariants.test.mjs checks that no other file
// holds the separator). Code that needs the site or the number reads them from the record, not the key.

const SEP = "\u241F"; // ␟, a character no place id or run id holds

/** The key for a site's screen number. A run with no site (older than places) shares the "-" bucket. */
export const runKeyOf = (placeId, runId) => `${placeId ?? "-"}${SEP}${String(runId ?? "").trim().toUpperCase()}`;
/** A record's key. */
export const runKey = (record) => runKeyOf(record?.tobler_run?.place_id, record?.tobler_run?.id);
/** The key of the screen a record names as replacing or replaced by it: the same site, that number. */
export const siblingKey = (record, runId) => runKeyOf(record?.tobler_run?.place_id, runId);

/**
 * Same key, two records: one screen saved again (re-assessed, layers brought in: the same start time), or two
 * different screens that were given the same number (made in two tabs or on two devices at once): a clash.
 */
export function sameKeyKind(a, b) {
  const s = (r) => r?.tobler_run?.started_at || r?.tobler_run?.finished_at || null;
  return s(a) && s(b) && s(a) !== s(b) ? "clash" : "version";
}

/**
 * Which held screen a name from the model (or a person) means. records: the screens held; name: "R3" (or "" for the
 * latest); site: a place id the call named, or null; focus: the place id in focus, or null; write: the call changes a
 * record, so a guess from focus isn't enough. → { record } | { error, candidates }
 */
export function resolveRun(records, name, { site = null, focus = null, write = false, siteName = (id) => id } = {}) {
  const want = String(name || "").trim().toUpperCase();
  const all = [...records].filter((r) => r?.tobler_run);
  const named = want ? all.filter((r) => r.tobler_run.id.toUpperCase() === want) : all;
  const pick = (list) => (want ? list : list.slice(-1));
  if (site != null) {
    const on = named.filter((r) => r.tobler_run.place_id === site);
    if (on.length) return { record: pick(on).at(-1) };
    return { error: want ? `${siteName(site)} has no screen called ${want}.` : `${siteName(site)} hasn't been screened yet.`, candidates: [] };
  }
  const sites = [...new Set(named.map((r) => r.tobler_run.place_id))];
  if (sites.length === 1) return { record: named.at(-1) };
  if (!named.length) return { error: want ? `No screen called ${want} is open.` : "No screening runs yet in this conversation.", candidates: [] };
  if (!write && focus != null && sites.includes(focus)) return { record: named.filter((r) => r.tobler_run.place_id === focus).at(-1) };
  const candidates = sites.map((s) => `${named.filter((r) => r.tobler_run.place_id === s).at(-1).tobler_run.id} of ${siteName(s)}`);
  return { error: `${want || "The latest screen"} could mean ${candidates.join(" or ")}: say which site.`, candidates };
}
