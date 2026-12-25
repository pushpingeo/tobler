// Smallest and largest of a list, by a loop. Math.min(...list) passes every item as an argument, and Safari refuses a
// call with more than about 65,000 (RangeError: Maximum call stack size exceeded); Chrome allows more, so it passed
// there. A flood zone outline can have over 100,000 points (Paisley R1, 5 Dec: the report's map never drew in
// Safari). Use these for anything that grows with a shape or a fetch; test/arrays.test.mjs holds the line.
export function minOf(list) { let m = Infinity; for (const v of list) if (v < m) m = v; return m; }
export function maxOf(list) { let m = -Infinity; for (const v of list) if (v > m) m = v; return m; }
// [minX, minY, maxX, maxY] of [x, y] pairs.
export function boundsOf(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  return [x0, y0, x1, y1];
}
// The longest array anywhere in a value, itself included; null when it holds none.
export function longestArray(v, best = null) {
  if (Array.isArray(v)) {
    if (!best || v.length > best.length) best = v;
    for (const x of v) best = longestArray(x, best);
  } else if (v && typeof v === "object") for (const x of Object.values(v)) best = longestArray(x, best);
  return best;
}
