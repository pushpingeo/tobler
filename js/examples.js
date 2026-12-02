// The welcome card's two examples (Rob, 1 Dec, night): one described place and one set of coordinates, each on the
// row that says how a site can be given. They come from the industry profile (catalogue/industries/<id>.json,
// "examples"), so each industry shows its own.
// - local, regional (and global, if a profile has any): described places, one pool for the "Describe a place" row.
//   Each names something the analyst can find or build without asking (2 Dec, from the session logs and live
//   replays): a named site with a mapped outline (the Oracle campus; Ravenscraig was tried and found one time in three), an area a published boundary
//   answers (The Droves: the Planning Inspectorate's own outline), or a size and an offset from a town (Newlands
//   Hill). "On the edge of" a town is out: the analyst asked which edge five times in six. No example outside the
//   UK for now: screens there came back "insufficient evidence" with most checks unanswered (Costa Rica, Croatia,
//   Portugal, the Netherlands, New South Wales and California, 2 Dec), which is honest but no place to start.
//   Newlands Hill (Scottish s36 inquiry) and The Droves (NSIP EN0110013) were both undecided on 22 Nov 2026, so the
//   screen is genuinely before consent and the map doesn't show them built. Swap them out once decided.
// - coordinates: a site given by typed coordinates, for the "Paste coordinates" row: one in latitude and longitude,
//   one as a British National Grid reference (the same place, so the datum conversion shows). Scoop Hill is the one
//   decided scheme (refused 5 Feb 2026; Rob relaxed "undecided only" for it, 1 Dec): never built, so the map doesn't
//   show it. The coordinates are the planning appeals record's (DPEA case WIN-170-2008). The example doesn't say
//   "refused": the screen doesn't yet surface either ground of refusal (docs/decisions.md, 2 Dec).
// No oil and gas, no mining. Screening examples say where and how big, so the analyst acts rather than asks.
// Each is tried through the live analyst, as written, before it goes in (docs/decisions.md).

const PLACE_KINDS = ["local", "regional", "global"];

// pool: { local: [...], regional: [...], global: [...], coordinates: [...] }. rand: () => [0, 1), so tests can pin
// the pick. last: the described place shown on the previous load, left out so a reload shows another.
export function pickStarts(pool = {}, rand = Math.random, last = null) {
  const one = (list) => (list.length ? list[Math.floor(rand() * list.length)] : null);
  const places = PLACE_KINDS.flatMap((k) => (Array.isArray(pool[k]) ? pool[k] : []));
  const fresh = places.filter((p) => p !== last);
  return { place: one(fresh.length ? fresh : places), coordinates: one(Array.isArray(pool.coordinates) ? pool.coordinates : []) };
}
