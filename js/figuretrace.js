// Reads a site's line off a figure from one click on the line (V1, 25 Dec 2026; claude/outline-tracer-design-2026-12-25.md
// in the claude.ai project). The page's side of tobler-skills eval/figures/runner/tracer.py: the same steps in the same
// order, with the same limits, held to the same outcomes by that folder's scorers (tracer_js.py there). A rule changes in
// the Python first, is scored, and is then brought here.
//
//   traceOutline(im, click, { vectors }) → { outcome, why, polygon, said, evidence, width, route, would, line }
//
// outcome: "site" (polygon: a shape on the page, js/planeshapes.js), "open" (the line doesn't close or runs off the map:
// no site is offered; line is what shows) or "refused" (why says what was in the way). would is what a refusal had in
// hand: for scoring, never for the person to keep. said is what the person must be told.
//
// The click gives the line's colour, its width, and which line. Everything else is the line's own doing: it's followed from
// the click over the whole page, breaks are joined only where two ends face each other, and only a closed area is a site.
// Positions are the picture's pixels, a pixel's number being its middle. No DOM, no network, no model.
import { enlarge, labBytes } from "./pixels.js";
import { frames } from "./figureread.js";
import { chainLength, close, crop, disc, drawLine, fillRings, gapDistance, halfEven, open, outlines, parts, ROUND, spread, square, thin } from "./strokes.js";
import { areaOf, both, boundsOfShape, boxHolds, edgeLength, evenOdd, grow, holds, join, percentile, pointIn, roundPoints, solid, tightBox, toEdges, walk, along } from "./planeshapes.js";

export const TRACE_VERSION = "2 (25 Dec 2026)";
// In line widths, or shares. Each one's reason is beside its twin in tracer.py.
export const LIMITS = Object.freeze({
  colour: 30, thin: 0.55, thick: 1.9, stroke: 8, dash_gap: 8, dash_deg: 25, hidden_gap: 45, facing_deg: 65, facing_sum: 90, seen_gap: 150, seen_support: 0.6, jog_gap: 15, t_join: 8,
  dangle: 12, dangle_share: 0.2, hidden_share: 0.05, seen_share: 0.35, steady_area_pct: 1, steady_edge: 1, wide: 3, band: 3.5, band_long: 3, touch: 0.15, divides: 25, round: 0.33, frame_page: 0.6, ends: 1500, enlarge: 3, enlarged_side: 5200,
});
const L = LIMITS, deg = (v) => (Math.acos(Math.max(-1, Math.min(1, v))) * 180) / Math.PI, int = Math.trunc;
const refused = (why, more = {}) => ({ outcome: "refused", polygon: null, why, ...more });
// a ring round the clicked line: the click may be on a cut-out, which is never handed over as the site
export const INNER = "that line is inside another ring of the same line, so it may be a cut-out: click the outer one";
const median = (v) => percentile(v, 50);
export const isWide = (s, w) => grow(solid(s), (-L.wide * w) / 2).length > 0;
const anyWide = (s, w) => s.some((p) => isWide([p], w));

// Where strokes stop: { x, y, hx, hy (pointing out of the stroke), long } for each end of a stroke long enough to have ends.
function looseEnds(sk, W, H, w) {
  const { label, box } = parts(sk, W, H), out = [], reach = halfEven(5 * w), need = halfEven(2 * w), on = (y, x) => y >= 0 && x >= 0 && y < H && x < W && sk[y * W + x];
  for (let i = sk.indexOf(1); i >= 0; i = sk.indexOf(1, i + 1)) {
    const x = i % W, y = (i - x) / W, n = ROUND.map(([dy, dx]) => (on(y + dy, x + dx) ? 1 : 0));
    let B = 0, A = 0;
    for (let k = 0; k < 8; k++) { B += n[k]; if (!n[k] && n[(k + 1) & 7]) A++; }
    if (A !== 1 || B > 2) continue;
    const seen = new Set([i]), way = [[y, x]];
    let cur = [y, x], met = false;
    while (way.length <= reach) { // back along the stroke, to see which way it was going
      const nx = ROUND.map(([dy, dx]) => [cur[0] + dy, cur[1] + dx]).filter(([a, b]) => on(a, b) && !seen.has(a * W + b));
      if (!nx.length) break;
      if (nx.length > 1 && way.length > 1 && nx.some((a) => nx.some((b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 1))) { met = true; break; } // a junction
      const c = cur, d = (p) => Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]);
      cur = nx.reduce((a, b) => (d(b) < d(a) ? b : a));
      for (const [a, b] of nx) seen.add(a * W + b);
      way.push(cur);
    }
    if (way.length <= (met ? need : Math.max(3, w))) continue; // a spur the thinning left at a corner, not an end
    const far = way.slice(Math.min(need, way.length - 2)), my = far.reduce((s, p) => s + p[0], 0) / far.length, mx = far.reduce((s, p) => s + p[1], 0) / far.length, l = Math.hypot(x - mx, y - my) || 1;
    out.push({ x, y, hx: (x - mx) / l, hy: (y - my) / l, long: box[label[i]][4] >= L.stroke * w });
  }
  return out;
}

// The breaks: ends that face each other, joined across what hides the line. Returns the joins as a mask, and a list.
function joinBreaks({ S, C, W, H, w, seedAt }) {
  const E = looseEnds(thin(S, W, H), W, H, w), J = new Uint8Array(W * H), joins = [];
  if (E.length > L.ends) return { tooMany: true, E };
  if (!E.length) return { E, J, joins };
  const cand = [], sl = parts(S, W, H), comp = E.map((e) => sl.label[e.y * W + e.x]), had = new Set(), id = (i, j) => i * 100000 + j;
  // (1) a sliver: the line's colour where it's too thin to be the line, because something drawn along it half covers it
  const rest = new Uint8Array(W * H);
  for (let i = 0; i < rest.length; i++) rest[i] = C[i] & ~S[i] & 1;
  const lo = parts(rest, W, H), touch = new Map(), r = int(w) + 2;
  E.forEach((e, i) => {
    const s = new Set();
    for (let y = Math.max(0, e.y - r); y <= Math.min(H - 1, e.y + r); y++) for (let x = Math.max(0, e.x - r); x <= Math.min(W - 1, e.x + r); x++) if (lo.label[y * W + x]) s.add(lo.label[y * W + x]);
    for (const k of s) { if (!touch.has(k)) touch.set(k, []); touch.get(k).push(i); }
  });
  for (const [k, ends] of touch) {
    if (ends.length < 2 || ends.length > 40) continue;
    const [bx, by, bw, bh] = lo.box[k], q = [];
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) if (lo.label[y * W + x] === k) q.push([x, y]);
    for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) {
      const i = ends[a], j = ends[b], P = E[i], dx = E[j].x - P.x, dy = E[j].y - P.y, g = Math.hypot(dx, dy);
      if (g < 1 || g > L.seen_gap * w || had.has(id(i, j))) continue;
      const ux = dx / g, uy = dy / g, off = [], at = new Set();
      for (const [x, y] of q) { const t = (x - P.x) * ux + (y - P.y) * uy; if (t > 0 && t < g) { off.push(Math.abs((y - P.y) * ux - (x - P.x) * uy)); at.add(int(t)); } }
      if (off.length < 3 || percentile(off, 90) > 2 * w) continue; // the sliver doesn't run straight between them
      if (at.size < L.seen_support * g) continue; // ... or not most of the way
      had.add(id(i, j)); cand.push({ cost: g * 0.25, i, j, kind: "seen", g });
    }
  }
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const a = E[i], b = E[j], dx = b.x - a.x, dy = b.y - a.y, g = Math.hypot(dx, dy);
    if (g < 1 || g > L.hidden_gap * w || had.has(id(i, j))) continue;
    if (g <= 2 * w) { cand.push({ cost: g, i, j, kind: "hidden", g }); continue; } // (2) a hairline drawn across the line
    const ux = dx / g, uy = dy / g, ai = deg(a.hx * ux + a.hy * uy), aj = deg(-b.hx * ux - b.hy * uy);
    // (3) the line seen through a hatch, or drawn dashed: carried on while it runs dead straight across a short gap
    if (g <= L.dash_gap * w && Math.max(ai, aj) <= L.dash_deg) { cand.push({ cost: g * 1.2, i, j, kind: "hidden", g }); continue; }
    // (4) two ends of the line being followed (or of long strokes) that face each other
    if (Math.max(ai, aj) <= L.facing_deg && (ai + aj <= L.facing_sum || g <= L.jog_gap * w)) { cand.push({ cost: g * (1 + (ai + aj) / 90), i, j, kind: "hidden", g, longOnly: true }); continue; }
    // (5) a corner under a symbol or a label: both lines carried straight on until they meet
    const cr = a.hx * b.hy - a.hy * b.hx;
    if (Math.abs(cr) < 0.3) continue;
    const s = (dx * b.hy - dy * b.hx) / cr, t = (dx * a.hy - dy * a.hx) / cr;
    if (s > 0 && t > 0 && s + t <= L.hidden_gap * w) cand.push({ cost: (s + t) * 1.5, i, j, kind: "hidden", g: s + t, via: [halfEven(a.x + s * a.hx), halfEven(a.y + s * a.hy)], longOnly: true });
  }
  E.forEach((e, i) => { // (6) an end that stops just short of another stretch of the line: looked for in a narrow fan ahead of it
    let best = null;
    for (let turn = -30; turn <= 30; turn += 5) {
      const c = Math.cos((turn * Math.PI) / 180), s = Math.sin((turn * Math.PI) / 180), hx = e.hx * c - e.hy * s, hy = e.hx * s + e.hy * c;
      let left = false; // the stroke's own tip lies just ahead of its middle line's end, so a hit counts once the ray has left the colour
      for (let t = 1; t < (best ? best[0] : L.t_join * w); t++) {
        const x = halfEven(e.x + t * hx), y = halfEven(e.y + t * hy);
        if (x < 0 || y < 0 || x >= W || y >= H) break;
        if (!C[y * W + x]) left = true;
        else if (left && S[y * W + x]) { best = [t, [x, y]]; break; }
      }
    }
    if (best) cand.push({ cost: best[0] * 1.5, i, to: best[1], kind: "hidden", g: best[0], longOnly: true });
  });
  // Follow the line from the click: a join is made only from an end of the line as far as it's been followed, cheapest first,
  // so strokes elsewhere on the page are never joined to each other. Then the same from each other long stroke.
  const used = new Set(), taken = new Set(), thick = Math.max(1, halfEven(w)), first = sl.label[seedAt];
  const seeds = [first, ...sl.box.map((b, k) => [k, b?.[4]]).filter(([k, n]) => k && n >= L.stroke * w * w).sort((a, b) => b[1] - a[1]).map((b) => b[0])];
  cand.sort((a, b) => a.cost - b.cost);
  for (const seed of seeds) {
    if (taken.has(seed)) continue;
    const net = new Set([seed]);
    taken.add(seed);
    for (let grew = true; grew; ) {
      grew = false;
      for (const c of cand) {
        const pair = c.j !== undefined;
        if (used.has(c.i) || (pair && used.has(c.j))) continue;
        const ci = comp[c.i], cj = pair ? comp[c.j] : sl.label[c.to[1] * W + c.to[0]];
        if (!(net.has(ci) || (pair && net.has(cj)))) continue;
        // scraps aren't joined blind across a wide gap: both ends must be of a long stroke, or of the line as followed so far
        if (c.longOnly && !((E[c.i].long || net.has(ci)) && (!pair || E[c.j].long || net.has(cj)))) continue;
        const other = net.has(ci) ? cj : ci;
        if (!net.has(other) && taken.has(other)) continue; // that stroke belongs to a line already followed
        const a = [E[c.i].x, E[c.i].y], b = pair ? [E[c.j].x, E[c.j].y] : c.to;
        used.add(c.i); if (pair) used.add(c.j);
        net.add(other); taken.add(other);
        for (const [p, q] of c.via ? [[a, c.via], [c.via, b]] : [[a, b]]) drawLine(J, W, H, ...p, ...q, thick);
        joins.push({ kind: c.kind, g: c.g, at: a }); grew = true;
        break;
      }
    }
  }
  return { E, J, joins };
}

// Of the areas one joined-up line shuts in, those on the site's side of it. Crossing the line goes in or out, so an area
// with the outside across its edge is the site; one with only site across it is a cut-out, however it's tied on.
function siteSide(F, fm, m, [bx, by, bw, bh], w) {
  const pad = 2, W = bw + 2 * pad, H = bh + 2 * pad, level = F.map(() => null);
  let shape = new Uint8Array(W * H).fill(1);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (fm[y * bw + x] | m[y * bw + x]) shape[(y + pad) * W + x + pad] = 0;
  const ring = F.map((f) => along(f[0], 1).map(([x, y]) => [halfEven(x - bx + pad), halfEven(y - by + pad)])), in_ = (v, n) => Math.max(0, Math.min(n - 1, v));
  for (let n = 1; n < 9; n++) {
    const d = gapDistance(shape.map((v) => 1 - v), W, H), now = ring.flatMap((q, i) => (level[i] === null && q.filter(([x, y]) => d[in_(y, H) * W + in_(x, W)] <= w / 2 + 2).length / q.length >= L.touch ? [i] : []));
    if (!now.length) break;
    shape = new Uint8Array(W * H);
    for (const i of now) { level[i] = n; fillRings(shape, W, H, [ring[i]]); }
  }
  return F.filter((_, i) => level[i] === null || level[i] % 2 === 1);
}
// How much of the way round a point these points go: the share of 180 directions with one in it.
export function wayRound(pts, [mx, my]) { const on = new Set(); for (const [x, y] of pts) on.add((Math.floor((Math.atan2(y - my, x - mx) * 90) / Math.PI) + 180) % 180); return on.size / 180; }
// The map's own frame, drawn in the site line's colour and width: an upright rectangle most of the page wide and high.
export function isFrame(faces, W, H) {
  if (!faces.length) return false;
  const s = join(faces.map((p) => solid([p]))), r = tightBox(s), [x0, y0, x1, y1] = boundsOfShape(s);
  return areaOf(s) >= 0.97 * r.area && r.degrees <= 2 && x1 - x0 >= L.frame_page * W && y1 - y0 >= L.frame_page * H;
}
// A small upright rectangle standing alone is the legend's sample of the line, not a parcel.
function plainBox(s, w) { const r = tightBox(s); return areaOf(s) >= 0.9 * r.area && r.degrees <= 5 && Math.max(...r.sides) <= 40 * w; }
// Is a separate piece on the same map as the clicked line? The map is the smallest frame that holds the clicked line whole.
function insideTheMap(page, main, piece) {
  const { im } = page, C = (page.frames ||= frames(im)), size = (c) => (c[2] - c[0]) * (c[3] - c[1]), whole = 0.98 * im.w * im.h, [x0, y0, x1, y1] = boundsOfShape(main);
  const hold = C.filter((c) => c[0] <= x0 && c[1] <= y0 && c[2] >= x1 && c[3] >= y1 && size(c) < whole);
  if (!hold.length) return C.every((c) => size(c) >= whole); // no frame found at all: the page is the map
  return boxHolds(hold.reduce((a, b) => (size(b) < size(a) ? b : a)), piece);
}

// One reading at one colour tolerance.
function readOnce(page, click, tol, frame) {
  const { im: { w: W, h: H }, lab: [cl, ca, cb] } = page, N = W * H;
  let x = halfEven(click[0]), y = halfEven(click[1]);
  if (!(x >= 0 && x < W && y >= 0 && y < H)) return refused("the click is off the page");
  const window = (r) => { const out = []; for (let j = Math.max(0, y - r); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(W - 1, x + r); i++) out.push(j * W + i); return out; };
  const mid = (ps) => [cl, ca, cb].map((c) => median(ps.map((p) => c[p]))), from = (p, c) => Math.sqrt((cl[p] - c[0]) ** 2 + (ca[p] - c[1]) ** 2 + (cb[p] - c[2]) ** 2);
  const seed = mid(window(1)), close30 = window(30).filter((p) => from(p, seed) < 25), col = close30.length ? mid(close30) : seed;
  let C = new Uint8Array(N);
  for (let p = 0, t2 = tol * tol; p < N; p++) { const a = cl[p] - col[0], b = ca[p] - col[1], c = cb[p] - col[2]; if (a * a + b * b + c * c < t2) C[p] = 1; }
  C = close(C, W, H, disc(3)); // a hairline drawn across the line doesn't break it
  // the nearest set pixel within r, or null
  const nearest = (m, r) => { let best = null; for (let j = Math.max(0, y - r); j <= Math.min(H - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(W - 1, x + r); i++) if (m[j * W + i]) { const d = (i - x) ** 2 + (j - y) ** 2; if (!best || d < best[0]) best = [d, i, j]; } return best; };
  if (!C[y * W + x]) { const n = nearest(C, 6); if (!n) return refused("nothing of one colour at the click"); [, x, y] = n; }
  // the width, round the click
  const x0 = Math.max(0, x - 150), y0 = Math.max(0, y - 150), x1 = Math.min(W, x + 151), y1 = Math.min(H, y + 151), M = 90, X0 = Math.max(0, x0 - M), Y0 = Math.max(0, y0 - M), DW = Math.min(W, x1 + M) - X0, DH = Math.min(H, y1 + M) - Y0;
  const dt = gapDistance(crop(C, W, [X0, Y0, DW, DH]), DW, DH), sw = x1 - x0, sh = y1 - y0, here = parts(crop(C, W, [x0, y0, sw, sh]), sw, sh), k = here.label[(y - y0) * sw + x - x0], v = [];
  for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
    if (here.label[j * sw + i] !== k) continue;
    const p = (j + y0 - Y0) * DW + i + x0 - X0, d = dt[p];
    let top = true;
    for (let b = Math.max(0, j - 1); top && b <= Math.min(sh - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(sw - 1, i + 1); a++) if (dt[(b + y0 - Y0) * DW + a + x0 - X0] - 1e-6 > d) { top = false; break; }
    if (top) v.push(2 * d - 1);
  }
  if (v.length < 8) return refused("no line at the click");
  // the commonest width along the stroke round the click: a symbol drawn over the line, or a junction, doesn't set it
  const hist = [];
  for (const q of v) { const b = halfEven(q * 2); hist[b] = (hist[b] || 0) + 1; }
  let mode = v[0], most = -1;
  for (let i = 0; i + 1 < hist.length; i++) { const n = (hist[i] || 0) + (hist[i + 1] || 0); if (n > most) { most = n; mode = i / 2 + 0.25; } }
  const usual = v.filter((q) => Math.abs(q - mode) <= 0.75), steady = 1 - usual.length / v.length;
  let w = median(usual.length ? usual : v);
  if (w > 40 || steady > 0.6) return refused("the click is on a filled shape or lettering, not a line of steady width", { width: w });
  // strict: the colour, and as wide as the line. Done twice: the width read at the click depends on which way the line runs
  // there, so the clicked stroke's own area over its length sets it the second time round.
  let S, big, k2;
  for (const again of [false, true]) {
    const k1 = Math.max(2, halfEven(L.thin * w)), body = spread(open(C, W, H, disc(k1)), W, H, square(3));
    k2 = Math.ceil(L.thick * w) + 1;
    const T = open(C, W, H, disc(k2)), t = parts(T, W, H);
    big = new Uint8Array(N);
    for (let p = T.indexOf(1); p >= 0; p = T.indexOf(1, p + 1)) if (t.box[t.label[p]][4] > (2.5 * w) ** 2) big[p] = 1;
    const no = spread(big, W, H, disc(k2 + 2));
    S = new Uint8Array(N);
    for (let p = 0; p < N; p++) S[p] = C[p] & body[p] & (no[p] ^ 1);
    const s = parts(S, W, H);
    for (let p = S.indexOf(1); p >= 0; p = S.indexOf(1, p + 1)) if (s.box[s.label[p]][4] < w * w) S[p] = 0;
    if (!S[y * W + x]) { const n = nearest(S, halfEven(2 * w) + 1); if (!n) return refused("no line of steady width at the click", { width: w }); [, x, y] = n; }
    if (!again) {
      const l = s.label[y * W + x], b = s.box[l], one = crop(s.label, W, b, l), half = outlines(one, b[2], b[3]).reduce((n, c) => n + chainLength(c.pts), 0) / 2;
      if (half > 20 * w) w = b[4] / half;
    }
  }
  // where two lines of the site run so close that they merge, the band they make is still the site's edge. Kept if it touches
  // the line, is no wider than two lines and a gap, and is long; a stubby one is a symbol and stays out.
  const B = new Uint8Array(N), nearS = spread(S, W, H, disc(k2 + 6)), bigs = parts(big, W, H);
  for (let i = 1; i < bigs.n; i++) {
    const [px, py, pw, ph, n] = bigs.box[i], one = new Uint8Array((pw + 2) * (ph + 2));
    let meets = false;
    for (let j = 0; j < ph; j++) for (let q = 0; q < pw; q++) if (bigs.label[(py + j) * W + px + q] === i) { one[(j + 1) * (pw + 2) + q + 1] = 1; if (nearS[(py + j) * W + px + q]) meets = true; }
    const wide = 2 * gapDistance(one, pw + 2, ph + 2).reduce((a, b) => Math.max(a, b), 0) - 1;
    if (!meets || wide > L.band * w || n / Math.max(wide, 1) < L.band_long * wide) continue;
    // grown in a window of its own: a page of that colour has hundreds of these, and a page at a time took a minute
    const pad = k2 + 4, wx = Math.max(0, px - pad), wy = Math.max(0, py - pad), ww = Math.min(W, px + pw + pad) - wx, wh = Math.min(H, py + ph + pad) - wy, full = new Uint8Array(ww * wh);
    for (let j = 0; j < ph; j++) for (let q = 0; q < pw; q++) if (one[(j + 1) * (pw + 2) + q + 1]) full[(py + j - wy) * ww + px + q - wx] = 1;
    const grown = spread(full, ww, wh, disc(k2 + 2));
    for (let j = 0, p = 0; j < wh; j++) for (let q = 0; q < ww; q++, p++) B[(wy + j) * W + wx + q] |= grown[p] & C[(wy + j) * W + wx + q];
  }
  for (let p = 0; p < N; p++) S[p] |= B[p];

  const { tooMany, E, J, joins } = joinBreaks({ S, C, W, H, w, seedAt: y * W + x });
  if (tooMany) return refused("that colour is all over the map", { width: w, ends: E.length });
  const A = new Uint8Array(N);
  for (let p = 0; p < N; p++) A[p] = S[p] | J[p];
  const net = parts(A, W, H), k0 = net.label[y * W + x], r = halfEven(w) + 3;
  // The regions one joined-up line shuts in, each grown to the middle of the line; and the same as a picture.
  const facesOf = (n) => {
    const b = net.box[n], [bx, by, bw, bh] = b, m = crop(net.label, W, b, n), cs = outlines(m, bw, bh), fm = new Uint8Array(bw * bh), wp = b[4] / Math.max(1, cs.reduce((s, c) => s + chainLength(c.pts), 0) / 2); // the line's true width: its area over its length
    let faces = [];
    for (const c of cs) {
      if (!c.hole || c.pts.length < 4) continue;
      const ring = [...c.pts, c.pts[0]].map(([a, d]) => [a + bx, d + by]), raw = grow([[ring]], 0);
      if (!raw.length) continue;
      // The ring runs through the middles of the line's innermost pixels. Out to the line's edge is what makes its area the
      // area of the pixels it shuts in; from there, half the line's width to its middle.
      const one = fillRings(new Uint8Array(bw * bh), bw, bh, [c.pts]);
      let inner = 0;
      for (let p = 0; p < one.length; p++) if (one[p] && !m[p]) inner++;
      const off = Math.max(0, wp / 2 - (Math.abs(shoelace(c.pts)) - inner) / Math.max(1, chainLength(c.pts))), p = grow(grow(raw, off + 0.5, true), -0.5, true);
      if (areaOf(p) >= (1.5 * w) ** 2) { faces.push(...p); for (let q = 0; q < one.length; q++) fm[q] |= one[q]; }
    }
    return { faces, fm, b, m };
  };
  // the line's own strokes in a window that no area is beside, in pixels along
  const loose = (m, fm, [bx, by, bw, bh]) => {
    const s = crop(S, W, [bx, by, bw, bh]), fat = spread(fm, bw, bh, disc(2 * r + 1));
    let all = 0, left = 0;
    for (let j = 0, p = 0; j < bh; j++) for (let i = 0; i < bw; i++, p++) { s[p] &= m[p]; all += s[p]; if (fat[p]) s[p] = 0; else left += s[p]; }
    return { mask: s, all, left };
  };
  const main = facesOf(k0), [bx, by, bw] = main.b, tail = loose(main.m, main.fm, main.b), length = tail.all / w;
  let loosePx = 0;
  for (let p = tail.mask.indexOf(1); p >= 0; p = tail.mask.indexOf(1, p + 1)) { if (B[((p / bw) | 0) * W + by * W + bx + (p % bw)]) tail.mask[p] = 0; else loosePx++; } // a band shuts in no picture of its own; it isn't a loose line
  const dangle = loosePx / w, ofLine = (n) => joins.filter((j) => net.label[j.at[1] * W + j.at[0]] === n), mine = ofLine(k0);
  const ev = { line_width_px: w, width_spread: steady, colour_lab: col, ends: E.length, joins: mine.length, longest_hidden_join_w: Math.max(0, ...mine.filter((j) => j.kind === "hidden").map((j) => j.g)) / w, line_px: Math.round(length), leads_nowhere_px: Math.round(dangle), leads_nowhere_share: dangle / Math.max(length, 1) };
  const base = { route: "picture", evidence: ev, width: w };
  const F = main.faces.length > 1 ? siteSide(main.faces, main.fm, main.m, main.b, w) : main.faces, would = F.length ? evenOdd(F) : null;
  // where the loose line stops: at the picture's edge or on bare page, it has run off the map. Then there's no site, even if
  // the rest closes: near the edge the two sides of a strip can get joined to each other.
  let offMap = false;
  if (dangle > L.dangle * w || !F.length) {
    const edge = [];
    for (let i = 0; i < W; i++) edge.push(i, (H - 1) * W + i);
    for (let j = 0; j < H; j++) edge.push(j * W, j * W + W - 1);
    const bg = mid(edge);
    for (const e of E) {
      if (net.label[e.y * W + e.x] !== k0 || !tail.mask[(e.y - by) * bw + e.x - bx]) continue;
      let n = 0, on = 0, bare = 0;
      for (let t = 3 * w; t < 9 * w; t++) { const qx = e.x + t * e.hx, qy = e.y + t * e.hy; n++; if (qx >= 0 && qx < W && qy >= 0 && qy < H) { on++; if (from(int(qy) * W + int(qx), bg) < 12) bare++; } }
      if (on / n < 0.5 || bare / on > 0.8) { offMap = true; break; }
    }
  }
  if (!F.length || !anyWide(F, w) || offMap || dangle > Math.max(L.dangle * w, L.dangle_share * length)) {
    const line = outlines(tail.mask, bw, main.b[3]).filter((c) => !c.hole && c.pts.length > 1).map((c) => c.pts.map(([a, d]) => [a + bx, d + by]));
    return { ...base, outcome: "open", polygon: null, why: offMap ? "the line runs off the map" : "the line doesn't close", would, line };
  }
  const full = join(F.map((p) => solid([p]))), chosen = [...F], kept = new Set([k0]);
  let pieces = 0, leftOut = 0;
  if (plainBox(full, w)) return { ...base, ...refused("a small upright box: that looks like the legend's sample of the line, not a site"), would };
  const fill = fillRings(new Uint8Array(N), W, H, full.map((p) => whole(p)[0])), mids = pointIn([full.reduce((a, b) => (areaOf([b]) > areaOf([a]) ? b : a))]);
  for (let n = 1; n < net.n; n++) {
    if (n === k0 || net.box[n][4] < L.stroke * w * w) continue;
    const [px, py, pw, ph] = net.box[n], out = [];
    for (let j = py; j < py + ph; j++) for (let i = px; i < px + pw; i++) if (net.label[j * W + i] === n && !fill[j * W + i]) out.push([i, j]);
    if (wayRound(out, mids) >= L.round && !isFrame(facesOf(n).faces, W, H)) return { ...base, ...refused(INNER), would };
  }
  for (let n = 1; n < net.n; n++) { // other pieces of the same line: rings inside are part of the answer; closed pieces beside it too (Rob's choice 1)
    if (n === k0 || net.box[n][4] < L.stroke * w * w) continue;
    const o = facesOf(n), Fk = o.faces.length > 1 ? siteSide(o.faces, o.fm, o.m, o.b, w) : o.faces;
    if (!Fk.length || !anyWide(Fk, w)) continue;
    const sk = join(Fk.map((p) => solid([p]))), t = loose(o.m, o.fm, o.b);
    if (t.left / w > Math.max(L.dangle * w, (L.dangle_share * t.all) / w)) { leftOut++; continue; }
    if (holds(sk, pointIn(full)) && areaOf(sk) > areaOf(full)) continue; // the map's frame: anything else round the line was refused above
    if (!holds(full, pointIn(sk))) {
      if (plainBox(sk, w) || !(frame ? boxHolds(frame, sk) : insideTheMap(page, full, sk))) { leftOut++; continue; }
      pieces++;
    }
    chosen.push(...Fk); kept.add(n); mine.push(...ofLine(n));
  }
  let g = evenOdd(chosen);
  if (!g.length) return { ...base, ...refused("no area inside the line") };
  g = join(g.map((p) => [[p[0], ...p.slice(1).filter((h) => areaOf([[h]]) >= (1.5 * w) ** 2)]]));
  const band = new Uint8Array(N);
  let bandPx = 0;
  for (let p = B.indexOf(1); p >= 0; p = B.indexOf(1, p + 1)) if (net.label[p] === k0) { band[p] = 1; bandPx++; }
  if (bandPx) g = withBand(g, band, net.label, k0, W, H, w, r);
  const sum = (kind) => mine.reduce((s, j) => s + (j.kind === kind ? j.g : 0), 0), hid = sum("hidden"), seen = sum("seen"), per = edgeLength(g), holesIn = g.flatMap((p) => p.slice(1));
  Object.assign(ev, { hidden_share: hid / per, seen_share: seen / per, outline_px: Math.round(per) });
  const said = { pieces: 1 + pieces, cut_out: holesIn.length, cut_out_px2: Math.round(holesIn.reduce((s, h) => s + areaOf([[h]]), 0)), joined_hidden_px: Math.round(hid), joined_seen_px: Math.round(seen), same_line_left_out: leftOut, merged_lines_px: int(bandPx / w) };
  if (hid / per > L.hidden_share || seen / per > L.seen_share) return { ...base, ...refused("too much of the line is hidden under other drawing"), would: g, said };
  // Crossing the line goes in or out, so a real length of it dividing two areas that are both called site means a side was read
  // wrong. A line that runs in to go round a loch has one area on both sides of it, and isn't counted.
  if (chosen.length > 1) {
    const beside = (s) => { const rim = new Uint8Array(N); for (const p of s) for (const q of whole(p)) for (let i = 1; i < q.length; i++) drawLine(rim, W, H, ...q[i - 1], ...q[i]); return spread(rim, W, H, disc(2 * r + 1)); }, near = new Uint8Array(N), rim = beside(g);
    for (const f of chosen) { const b = beside([f]); for (let i = 0; i < N; i++) near[i] += b[i]; }
    let both = 0;
    for (let p = S.indexOf(1); p >= 0; p = S.indexOf(1, p + 1)) if (near[p] > 1 && !rim[p] && kept.has(net.label[p])) both++;
    ev.divides_the_site_w = both / w / w;
    if (both / w > L.divides * w) return { ...base, ...refused("the line also runs through the middle of that shape, so which side is the site isn't clear"), would: g, said };
  }
  return { ...base, outcome: "site", polygon: g, said };
}
const whole = (p) => p.map((q) => q.map(([a, b]) => [halfEven(a), halfEven(b)])); // corners at whole pixels
const shoelace = (r) => { let s = 0; for (let i = 0, a = r.at(-1); i < r.length; a = r[i++]) s += a[0] * r[i][1] - r[i][0] * a[1]; return s / 2; };
// The strip inside a band: the site, the line and the band as one shape, taken in by half a line.
function withBand(g, band, label, k0, W, H, w, r) {
  const M = Uint8Array.from(band), fat = spread(band, W, H, square(2 * r + 1)), touch = [];
  for (let p = 0, n = 0; p < M.length; p++) { if (fat[p] && label[p] === k0) M[p] = 1; if (band[p] && n++ % 7 === 0) touch.push([p % W, (p / W) | 0]); }
  for (const p of g) { const one = fillRings(new Uint8Array(W * H), W, H, whole(p)); for (let i = 0; i < M.length; i++) M[i] |= one[i]; }
  const shell = join(outlines(M, W, H).filter((c) => !c.hole && c.pts.length > 3).map((c) => grow([[[...c.pts, c.pts[0]]]], 0)));
  const strip = both(grow(grow(grow(shell, -(w - 1) / 2, true), -0.15 * w), 0.15 * w), roundPoints(touch, 3 * w)), out = grow(grow(join([g, strip]), 0.5), -0.5), least = 0.5 * areaOf(strip);
  return join(out.filter((p) => isWide([p], w) || areaOf([p]) > least).map((p) => [p]));
}

// Do two readings give the same outline? Area within the mark, and the edge within a line width both ways (95%).
function agree(a, b, w) {
  if (!a?.length || !b?.length) return { ok: false, area: null, edge: null };
  const area = Math.abs(areaOf(a) / areaOf(b) - 1) * 100, most = 4 * w, far = (p, q) => percentile(toEdges(walk(p, 2), q, most), 95), edge = Math.max(far(a, b), far(b, a)) / w;
  return { ok: area <= L.steady_area_pct && edge <= L.steady_edge, area, edge };
}
// One reading; and where a thin line gives no site at the picture's own size, the same reading of the picture enlarged. Every
// limit is in line widths, and a line a pixel or two wide has none to speak of: half its colour is the map's. Enlarged, it's read by
// the same rules, not looser ones. Only a line thinner than L.enlarge is, so a refusal of a line seen well enough stands. What it
// finds is always asked about, never certain: enlarged, Great North Road gave a steady outline with its cable routes left out.
const THIN = "the line is very thin on this picture, and I had to enlarge it to read it";
export function fromPicture(im, click, { frame = null } = {}) {
  let r = atSize(im, click, { frame });
  const w = r.width || r.evidence?.line_width_px;
  if (r.outcome === "site" || (w && w >= L.enlarge)) return r;
  for (const s of [2, 3]) {
    if (Math.max(im.w, im.h) * s > L.enlarged_side) break;
    const o = atSize(enlarge(im, s), click.map((v) => (v + 0.5) * s - 0.5), { frame: frame && frame.map((v) => v * s) }), back = (g) => g && g.map((p) => p.map((q) => q.map(([x, y]) => [(x + 0.5) / s - 0.5, (y + 0.5) / s - 0.5])));
    if (o.outcome !== "site" && !o.would?.length) continue;
    const ev = o.evidence || {}, less = (k) => (ev[k] == null ? {} : { [k]: Math.round(ev[k] / s) }), said = o.said && { ...o.said, ...Object.fromEntries(["joined_hidden_px", "joined_seen_px", "merged_lines_px"].map((k) => [k, Math.round((o.said[k] || 0) / s)])), cut_out_px2: Math.round((o.said.cut_out_px2 || 0) / s / s) };
    const at = { ...o, polygon: back(o.polygon), would: back(o.would), width: o.width / s, line: null, evidence: { ...ev, enlarged: s, line_width_px: o.width / s, ...less("line_px"), ...less("leads_nowhere_px"), ...less("outline_px") }, ...(said ? { said } : {}) };
    if (o.outcome === "site") return { ...at, outcome: "refused", polygon: null, would: at.polygon, why: THIN };
    r = at; // still no site, but it has something in hand to be asked about
  }
  return r;
}
function atSize(im, click, { frame = null } = {}) {
  const page = { im, lab: labBytes(im), frames: null }, r = readOnce(page, click, L.colour, frame);
  r.route ||= "picture";
  if (r.outcome !== "site") return r;
  // An answer that moves when the setting moves isn't one: read again with a tighter and a looser match on colour. No reading
  // may give a different outline, and at least one must give the same (the other may fail to close).
  let same = 0, differs = null;
  for (const [f, name] of [[0.75, "tighter"], [1.3, "looser"]]) {
    const o = readOnce(page, click, L.colour * f, frame), g = o.outcome === "site" ? o.polygon : o.would, s = agree(r.polygon, g, r.width);
    r.evidence[`${name}_colour`] = { outcome: o.outcome, area_pct: s.area, edge_w: s.edge };
    if (s.ok) same++; else if (g?.length && anyWide(g, r.width)) differs = name;
  }
  if (differs || !same) return { ...r, outcome: "refused", polygon: null, would: r.polygon, why: `the reading isn't steady: ${differs ? `a ${differs} match on colour gives a different outline` : "neither a tighter nor a looser match on colour gives an outline"}` };
  return r;
}
// A hand isn't exact to the pixel, and a thin line's edge is half its colour and half the map's. The middle of the line a click
// just missed: within `reach` pixels, the one furthest in colour from what's round it. Where the clicked pixel is itself part
// line, only one further along the same way from the background to the line's colour counts, so a click on the edge of a red
// line can't become a black road beside it. null when there's nothing there, or the click is already on it.
export function middleOfLine(im, click, reach) {
  const x = halfEven(click[0]), y = halfEven(click[1]), R = 15, x0 = Math.max(0, x - R), y0 = Math.max(0, y - R), w = Math.min(im.w, x + R + 1) - x0, h = Math.min(im.h, y + R + 1) - y0;
  if (w < 3 || h < 3) return null;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) d.set(im.d.subarray(((y0 + j) * im.w + x0) * 4, ((y0 + j) * im.w + x0 + w) * 4), j * w * 4);
  const P = labBytes({ w, h, d }), bg = P.map((v) => median(v)), off = (i, j) => P.map((v, c) => v[(j - y0) * w + i - x0] - bg[c]), size = (v) => Math.hypot(...v), here = off(x, y), n = size(here);
  let best = null;
  for (let j = Math.max(y0, Math.ceil(y - reach)); j <= Math.min(y0 + h - 1, y + reach); j++) for (let i = Math.max(x0, Math.ceil(x - reach)); i <= Math.min(x0 + w - 1, x + reach); i++) {
    const far = Math.hypot(i - x, j - y), v = off(i, j), s = size(v);
    if (far > reach || s < 30 || (n > 12 && (v[0] * here[0] + v[1] * here[1] + v[2] * here[2]) / (s * n) < 0.9)) continue;
    if (!best || s > best.s + 3 || (s > best.s - 3 && far < best.far)) best = { s, far, at: [i, j] };
  }
  return best && best.far > 0 ? best.at : null;
}
// The page's reading of a click: the PDF's own line where it holds one (vectors: js/figurevectors.js's answer for the same
// click), else the picture; and where the clicked pixel gives no site, once more from the middle of the line it just missed.
export function traceOutline(im, click, { vectors = null, frame = null, reach = 0 } = {}) {
  if (vectors) return vectors;
  const r = fromPicture(im, click, { frame }), at = r.outcome === "site" || r.why === THIN || !reach ? null : middleOfLine(im, click, reach);
  if (!at) return r;
  const again = fromPicture(im, at, { frame });
  return again.outcome === "site" || r.outcome === "refused" ? { ...again, moved_px: Math.hypot(at[0] - click[0], at[1] - click[1]) } : r;
}
