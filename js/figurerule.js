// Accept or refuse a figure's placing, and the accuracy claimed. Version 1, FIXED 24 Dec 2026 (Rob, by card) from the
// development figures only. It gets one test, on the held-back figures: no limit moves to suit a figure. The same rule
// in Python, which it was set with, is tobler-skills eval/figures/runner/rule.py. Each limit has one job:
//   rough   the best place on the ground against the next best, at the rough search
//   fine    the same after both are refined
//   steady  how far the position moves when the fit is made again on half the ground's lines, against the pass mark
//   halves  the weakest half of the map against the strongest: a page of two maps, or a map half read
export const RULE_VERSION = "1 (24 Dec 2026)";
export const LIMITS = Object.freeze({ rough: 1.2, fine: 1.45, steady: 3, halves: 0.3 });
// The pass mark in metres: half a millimetre at the figure's scale, never tighter than 5 m.
export const passMark = (scale) => Math.max(5, (0.5 * scale) / 1000);

const against = (a) => (!a?.length ? null : a.length > 1 && a[1] > 0 ? a[0] / a[1] : 99);
export function evidence({ coarse, fine, spread_m, halves }, scale) {
  const h = Object.values(halves || {}).filter(Boolean).map((v) => v[0]);
  return {
    rough: against(coarse), fine: against(fine),
    steady: spread_m == null || !scale ? null : spread_m / passMark(scale),
    halves: h.length > 1 && Math.max(...h) > 0 ? Math.min(...h) / Math.max(...h) : null,
  };
}

// { accept, why: [words], failed: [the tests that failed, by name], claimed_m, evidence, version }. Two tests share one reason, so count failed, not why.
export function decide(ev, scale) {
  const e = evidence(ev, scale), why = [], failed = Object.keys(LIMITS).filter((k) => e[k] == null || (k === "steady" ? e[k] > LIMITS[k] : e[k] < LIMITS[k]));
  if (failed.includes("rough") || failed.includes("fine")) why.push("another place fits nearly as well");
  if (e.steady == null) why.push("there's too little to match to check how good the position is");
  else if (e.steady > LIMITS.steady) why.push("the position moves too much when it's fitted again on half the lines");
  if (e.halves == null) why.push("too little to match in part of the map to check it");
  else if (e.halves < LIMITS.halves) why.push("part of the map doesn't match: two maps on the page, or a map drawn over");
  return { accept: !failed.length, why, failed, claimed_m: ev.spread_m == null || !scale ? null : passMark(scale) + 2 * ev.spread_m, evidence: e, version: RULE_VERSION };
}

// What sets the final position (Rob, 24 Dec): the printed grid where one was found and it agrees with the match to within
// the pass mark; else the match, and the card says they disagree. The match always says which grid line is which.
export function positionFrom(gridToMatchMean, scale) {
  if (gridToMatchMean == null) return { from: "match", grid: "none found" };
  return gridToMatchMean <= passMark(scale) ? { from: "grid", grid: "agrees" } : { from: "match", grid: "disagrees" };
}
