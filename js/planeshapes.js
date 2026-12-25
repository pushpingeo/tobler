// Plane geometry on a figure's page, in its pixels (V1, 25 Dec 2026): areas joined, cut, moved in or out, and areas made
// from crossing lines. Used by the outline's tracer only (js/figuretrace.js, js/figurevectors.js). Nothing here is on the
// Earth: an outline is taken to WGS 84 by the figure's fit, and only js/measure.js measures it after that (invariant 2).
//
// A shape is a list of polygons, each a list of rings (the outside first, then the holes), each a closed list of [x, y].
import * as turf from "./vendor/turf.js";

const read = (g) => (!g ? [] : g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : (g.geometries || []).flatMap(read)).filter((p) => p[0]?.length > 3);
const geo = (s) => (s.length === 1 ? { type: "Polygon", coordinates: s[0] } : { type: "MultiPolygon", coordinates: s });

export function ringArea(r) { let s = 0; const [x0, y0] = r[0]; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - x0) * (r[i][1] - y0) - (r[i][0] - x0) * (r[j][1] - y0); return s / 2; }
export const areaOf = (s) => s.reduce((n, p) => n + p.reduce((m, r, i) => m + (i ? -1 : 1) * Math.abs(ringArea(r)), 0), 0);
const ringLength = (r) => { let s = 0; for (let i = 1; i < r.length; i++) s += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); return s; };
export const edgeLength = (s) => s.flat().reduce((n, r) => n + ringLength(r), 0);
export const solid = (s) => s.map((p) => [p[0]]); // without its holes
export function boundsOfShape(s) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of s) for (const [x, y] of p[0]) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; }

// Grown (or shrunk) by d pixels, with round corners or sharp ones (never further out than three times d).
export const grow = (s, d, sharp = false) => (s.length ? read(sharp ? turf.planarMitre(geo(s), d, 3) : turf.planarBuffer(geo(s), d)) : []);
export const join = (shapes) => { const all = shapes.flat(); return all.length > 1 ? grow(all, 0) : all; };
// Round every point, as one shape.
export const roundPoints = (pts, d) => (pts.length ? read(turf.planarBuffer({ type: "MultiPoint", coordinates: pts }, d)) : []);
const F = (s) => ({ type: "Feature", properties: {}, geometry: geo(s) });
const pair = (fn, a, b) => read(fn(turf.featureCollection([F(a), F(b)]))?.geometry);
export const minus = (a, b) => (!a.length || !b.length ? a : pair(turf.difference, a, b));
export const both = (a, b) => (!a.length || !b.length ? [] : pair(turf.intersect, a, b));

export function inRing([px, py], r) { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > py !== r[j][1] > py && px < ((r[j][0] - r[i][0]) * (py - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; }
export const holds = (s, pt) => s.some((p) => inRing(pt, p[0]) && !p.slice(1).some((h) => inRing(pt, h)));
// A point surely inside: on a level between two corners near the middle, half way along the widest stretch inside.
export function pointIn(s) {
  let best = null;
  for (const p of s) {
    const ys = p.flat().map((q) => q[1]), [, low, , top] = boundsOfShape([p]), mid = (top + low) / 2;
    let a = low, b = top;
    for (const y of ys) { if (y <= mid && y > a) a = y; if (y > mid && y < b) b = y; }
    const y = (a + b) / 2, xs = [];
    for (const r of p) for (let i = 1; i < r.length; i++) if (r[i][1] > y !== r[i - 1][1] > y) xs.push(((r[i - 1][0] - r[i][0]) * (y - r[i][1])) / (r[i - 1][1] - r[i][1]) + r[i][0]);
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best.w) best = { w: xs[i + 1] - xs[i], pt: [(xs[i] + xs[i + 1]) / 2, y] };
  }
  return best?.pt || null;
}
// Is every corner of b inside a's outside edge?
export const boxHolds = ([x0, y0, x1, y1], s) => { const [a, b, c, d] = boundsOfShape(s); return a >= x0 && b >= y0 && c <= x1 && d <= y1; };

// Closed regions, some inside others, to one area: a ring inside the site is cut out, a ring inside that is back in. Regions
// that share an edge (two parcels side by side) are both in. faces: polygons.
export function evenOdd(faces) {
  const f = faces.map((p) => [p]).filter((s) => areaOf(s) > 0), full = f.map(solid), size = full.map(areaOf), mark = full.map(pointIn), keep = [];
  f.forEach((s, i) => {
    const inner = full.filter((_, j) => j !== i && size[j] < size[i] && holds(full[i], mark[j])), cell = inner.length ? minus(s, join(inner)) : s, p = cell.length && pointIn(cell);
    if (p && full.filter((q) => holds(q, p)).length % 2 === 1) keep.push(cell);
  });
  return join(keep);
}

// The tightest rectangle round a shape at any angle: { sides: [a, b], degrees: how far from upright, area }.
export function tightBox(s) {
  const P = s.flatMap((p) => p[0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (pts) => { const h = []; for (const p of pts) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(p); } return h.slice(0, -1); };
  const H = [...half(P), ...half([...P].reverse())];
  let best = null;
  H.forEach((a, i) => {
    const b = H[(i + 1) % H.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!l) return;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], e = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of H) { const m = x * u[0] + y * u[1], n = y * u[0] - x * u[1]; e[0] = Math.min(e[0], m); e[1] = Math.max(e[1], m); e[2] = Math.min(e[2], n); e[3] = Math.max(e[3], n); }
    const sides = [e[1] - e[0], e[3] - e[2]], area = sides[0] * sides[1], d = (Math.atan2(u[1], u[0]) * 180) / Math.PI + 45;
    if (!best || area < best.area) best = { sides, area, degrees: Math.abs(d - 90 * Math.floor(d / 90) - 45) };
  });
  return best;
}

// Points along every edge, at most `step` apart, corners included.
export const walk = (s, step) => s.flat().flatMap((r) => along(r, step));
export function along(line, step) {
  const out = [line[0]];
  for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
  return out;
}
export function toSegment([x, y], [ax, ay], [bx, by]) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); }
// Segments by the squares of a grid they pass near, so that a question about one place doesn't read them all.
class Squares {
  constructor(size) { this.size = size; this.cells = new Map(); }
  *over([ax, ay], [bx, by], pad = 0) { const c = this.size; for (let y = Math.floor((Math.min(ay, by) - pad) / c); y <= Math.floor((Math.max(ay, by) + pad) / c); y++) for (let x = Math.floor((Math.min(ax, bx) - pad) / c); x <= Math.floor((Math.max(ax, bx) + pad) / c); x++) yield x * 2097152 + y; }
  add(i, a, b) { for (const k of this.over(a, b)) { const l = this.cells.get(k); if (l) l.push(i); else this.cells.set(k, [i]); } }
  near(a, b, pad = 0) { const s = new Set(); for (const k of this.over(a, b, pad)) for (const i of this.cells.get(k) || []) s.add(i); return s; }
}
// How far each point is from a shape's edges, looked for up to `most` away (beyond it: `most`).
export function toEdges(pts, s, most) {
  const S = s.flat().flatMap((r) => r.slice(1).map((b, i) => [r[i], b])), G = new Squares(Math.max(4, most / 2));
  S.forEach(([a, b], i) => { const w = along([a, b], G.size); for (let k = 1; k < w.length; k++) G.add(i, w[k - 1], w[k]); });
  return pts.map((p) => { let d = most; for (const pad of [G.size / 4, most]) { for (const i of G.near(p, p, pad)) d = Math.min(d, toSegment(p, ...S[i])); if (d <= pad) break; } return d; });
}
export function percentile(v, p) { const s = Float64Array.from(v).sort(), k = ((s.length - 1) * p) / 100, i = Math.floor(k); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (k - i); }

// ---- areas from crossing lines
// lines: lists of [x, y]. Every crossing becomes a corner; then { faces: [polygon], edges: [{ a, b, length, group, bounds }],
// groups, chains }. A group is the edges joined to each other, or nearer than `gap`; bounds: whether it edges a face. chains:
// runs of edges between forks, [{ pts, length }].
export function network(lines, gap = 0.6) {
  const S = [], G = new Squares(24), key = (p) => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;
  for (const l of lines) for (let i = 1; i < l.length; i++) if (l[i][0] !== l[i - 1][0] || l[i][1] !== l[i - 1][1]) S.push([l[i - 1], l[i]]);
  S.forEach(([a, b], i) => G.add(i, a, b));
  const cuts = S.map(([a, b]) => [a, b]), cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), between = (a, b, p) => Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
  S.forEach(([a, b], i) => {
    for (const j of G.near(a, b)) {
      if (j <= i) continue;
      const [c, d] = S[j], p = cross(a, b, c), q = cross(a, b, d), r = cross(c, d, a), s = cross(c, d, b);
      if (!p && between(a, b, c)) cuts[i].push(c); if (!q && between(a, b, d)) cuts[i].push(d);
      if (!r && between(c, d, a)) cuts[j].push(a); if (!s && between(c, d, b)) cuts[j].push(b);
      if (p * q < 0 && r * s < 0) { const t = r / (r - s), x = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; cuts[i].push(x); cuts[j].push(x); }
    }
  });
  const nodes = [], at = new Map(), node = (p) => { const k = key(p); let n = at.get(k); if (n === undefined) { at.set(k, (n = nodes.length)); nodes.push({ p, out: [] }); } return n; }, edges = [], had = new Set();
  S.forEach(([a, b], i) => {
    const c = cuts[i].map((p) => [(p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]), p]).sort((m, n) => m[0] - n[0]).map((m) => node(m[1]));
    for (let k = 1; k < c.length; k++) {
      const [m, n] = [c[k - 1], c[k]], id = m < n ? `${m}/${n}` : `${n}/${m}`;
      if (m === n || had.has(id)) continue;
      had.add(id); const [P, Q] = [nodes[m].p, nodes[n].p]; nodes[m].out.push(edges.length); nodes[n].out.push(edges.length);
      edges.push({ m, n, a: P, b: Q, length: Math.hypot(Q[0] - P[0], Q[1] - P[1]), group: 0, bounds: false });
    }
  });
  // groups
  const up = edges.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, E = new Squares(24);
  for (const n of nodes) for (const e of n.out) up[root(e)] = root(n.out[0]);
  edges.forEach((e, i) => E.add(i, e.a, e.b));
  const near = (e, f) => Math.min(toSegment(e.a, f.a, f.b), toSegment(e.b, f.a, f.b), toSegment(f.a, e.a, e.b), toSegment(f.b, e.a, e.b)) <= gap;
  edges.forEach((e, i) => { for (const j of E.near(e.a, e.b, gap)) if (j > i && root(i) !== root(j) && near(e, edges[j])) up[root(j)] = root(i); });
  const names = new Map(); edges.forEach((e, i) => { const r = root(i); if (!names.has(r)) names.set(r, names.size); e.group = names.get(r); });
  // chains between forks
  const chains = [], done = new Set();
  const chain = (from, first) => { const pts = [nodes[from].p]; let n = from, e = first, length = 0; for (;;) { done.add(e); length += edges[e].length; n = edges[e].m === n ? edges[e].n : edges[e].m; pts.push(nodes[n].p); const on = nodes[n].out; if (on.length !== 2) break; const next = on[0] === e ? on[1] : on[0]; if (done.has(next)) break; e = next; } chains.push({ pts, length }); };
  nodes.forEach((n, i) => { if (n.out.length !== 2) for (const e of n.out) if (!done.has(e)) chain(i, e); });
  nodes.forEach((n, i) => { for (const e of n.out) if (!done.has(e)) chain(i, e); });
  // faces: loose ends dropped, then walked with the face always on one side; an edge with one face on both sides bounds nothing
  const live = new Uint8Array(edges.length).fill(1), left = nodes.map((n) => n.out.length), other = (e, n) => (edges[e].m === n ? edges[e].n : edges[e].m);
  const prune = () => { const q = []; left.forEach((c, i) => { if (c === 1) q.push(i); }); while (q.length) { const i = q.pop(), e = nodes[i].out.find((k) => live[k]); if (left[i] !== 1 || e === undefined) continue; live[e] = 0; left[i]--; const o = other(e, i); if (--left[o] === 1) q.push(o); } };
  let rings = [];
  for (;;) {
    prune(); rings = [];
    const next = new Map(); // half edge (edge × 2 + 1 when walked from n to m) → the next one round its face
    nodes.forEach((n, i) => {
      const o = n.out.filter((e) => live[e]).map((e) => { const p = nodes[other(e, i)].p; return [Math.atan2(p[1] - n.p[1], p[0] - n.p[0]), e]; }).sort((a, b) => a[0] - b[0]);
      o.forEach(([, e], k) => { const f = o[(k + 1) % o.length][1]; next.set(e * 2 + (edges[e].n === i ? 0 : 1), f * 2 + (edges[f].m === i ? 0 : 1)); });
    });
    const side = new Map();
    for (const h of next.keys()) {
      if (side.has(h)) continue;
      const r = [], es = [];
      for (let k = h; !side.has(k); k = next.get(k)) { side.set(k, rings.length); const e = edges[k >> 1]; r.push(k & 1 ? e.b : e.a); es.push(k >> 1); }
      r.push(r[0]); rings.push({ r, es, area: ringArea(r) });
    }
    let cut = 0;
    edges.forEach((e, i) => { if (live[i] && side.get(i * 2) === side.get(i * 2 + 1)) { live[i] = 0; left[e.m]--; left[e.n]--; cut++; } });
    if (!cut) break;
  }
  edges.forEach((e, i) => { e.bounds = !!live[i]; });
  // walked this way round, a face's own ring has one sign and the outside of a whole group the other
  const shells = rings.filter((q) => q.area < 0).sort((a, b) => b.area - a.area), faces = shells.map((q) => ({ poly: [q.r], group: edges[q.es[0]].group }));
  for (const q of rings) {
    if (q.area <= 0) continue;
    const p = q.r[0], i = shells.findIndex((s) => -s.area > q.area && !sameNet(s, q) && inRing(p, s.r));
    if (i >= 0) faces[i].poly.push(q.r);
  }
  return { faces, edges, groups: names.size, chains };
}
const sameNet = (s, q) => { const on = (s.nodes ||= new Set(s.r.map(String))); return on.has(String(q.r[0])); };
// Fewer corners, none of them moved further than `tol`.
export const simpler = (s, tol) => (s.length ? read(turf.simplify(geo(s), { tolerance: tol, highQuality: true })) : []);
