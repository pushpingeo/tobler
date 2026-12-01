// The welcome card's two examples (Rob, 1 Dec, night): one described place and one set of coordinates, each on the
// row that says how a site can be given. They come from the industry profile (catalogue/industries/<id>.json,
// "examples"), so each industry shows its own.
// - local, regional, global: described places, one pool for the "Describe a place" row.
//   - local: a site of a few hectares in places the atlas covers well (housing and warehouses are outside the
//     profile, so they also show the general-screen caveat).
//   - regional: wind and solar schemes that are proposed but not yet decided, so the screen is genuinely before
//     consent and the map doesn't show them built. Newlands Hill (Scottish s36 inquiry) and The Droves (NSIP
//     EN0110013) were both undecided on 22 Nov 2026. Swap them out once decided.
//   - global: projects from the IFC evaluation set with high or medium location confidence, calm and well documented.
// - coordinates: a site given by typed coordinates, for the "Paste coordinates" row. Scoop Hill is the one decided
//   scheme (refused 5 Feb 2026; Rob relaxed "undecided only" for it, 1 Dec): never built, so the map doesn't show
//   it, and its decision is public, so a visitor can hold the screen against it. The coordinates are the planning
//   appeals record's (DPEA case WIN-170-2008).
// No oil and gas, no mining. Screening examples say where and how big, so the analyst acts rather than asks.
// Each should be tried through the live analyst before it goes in (docs/decisions.md).

const PLACE_KINDS = ["local", "regional", "global"];

// pool: { local: [...], regional: [...], global: [...], coordinates: [...] }. rand: () => [0, 1), so tests can pin
// the pick. last: the described place shown on the previous load, left out so a reload shows another.
export function pickStarts(pool = {}, rand = Math.random, last = null) {
  const one = (list) => (list.length ? list[Math.floor(rand() * list.length)] : null);
  const places = PLACE_KINDS.flatMap((k) => (Array.isArray(pool[k]) ? pool[k] : []));
  const fresh = places.filter((p) => p !== last);
  return { place: one(fresh.length ? fresh : places), coordinates: one(Array.isArray(pool.coordinates) ? pool.coordinates : []) };
}
