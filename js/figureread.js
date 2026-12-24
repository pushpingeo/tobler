// Reads a figure's page as a picture (V1, 24 Dec 2026): straightens it, finds where the map might be, the scale bar's
// ends and a printed grid's lines. Everything is in the picture's pixels; what it means on the ground is
// js/figurematch.js's and js/figureplace.js's. No DOM, no network, no model.
import { blur, canny, closeRows, fill, flip, grey, houghLines, lab, boxMean, openRows, partsOf, resample, shrink, spreadRows, twice } from "./pixels.js";

export const MAX_SIDE = 3400; // the longest side a figure is worked on at, on every device (Rob, 24 Dec): A3 at 200 an inch
export const PAGE_DPI = 200; // a PDF page is drawn at this, or less for a big sheet

const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

// Turns a page scanned or pasted slightly askew so that its long straight lines run true.
// { im, turn: [[a, b, c], [d, e, f]] from the old picture's pixels to the new, degrees }
export function straighten(im) {
  const { w, h } = im, f = Math.min(1, 1600 / Math.max(w, h)), none = { im, turn: [[1, 0, 0], [0, 1, 0]], degrees: 0 };
  const s = shrink(im, f), lines = houghLines(canny(grey(s), s.w, s.h, 40, 120), s.w, s.h, 3600, 120, Math.floor(0.25 * Math.min(s.w, s.h)), 6, 7);
  const a = lines.map(([x0, y0, x1, y1]) => { const d = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI + 45; return [d - 90 * Math.floor(d / 90) - 45, Math.hypot(x1 - x0, y1 - y0)]; }).filter(([d]) => Math.abs(d) < 6);
  if (!a.length) return none;
  const steps = Array.from({ length: 241 }, (_, i) => -6 + i * 0.05), v = steps.map((t) => a.reduce((n, [d, l]) => n + (Math.abs(d - t) < 0.15 ? l : 0), 0));
  const top = Math.max(...v), t = median(steps.filter((_, i) => v[i] >= top * 0.98)), all = a.reduce((n, [, l]) => n + l, 0);
  if (Math.abs(t) < 0.2 || top < 0.5 * all || top < 1.5 * Math.max(w, h) * f) return none;
  const c = Math.cos((t * Math.PI) / 180), n = Math.sin((t * Math.PI) / 180), cx = w / 2, cy = h / 2;
  const turn = [[c, n, (1 - c) * cx - n * cy], [-n, c, n * cx + (1 - c) * cy]];
  const back = (x, y, q) => { const u = x - turn[0][2], z = y - turn[1][2]; q[0] = c * u - n * z; q[1] = n * u + c * z; };
  return { im: resample(im, w, h, back), turn, degrees: t };
}

// Places the map might be on the page; the fit tries each roughly and keeps the one that matches best. A frame can't be
// told from a map's own grid line, or a map from a legend beside it, by looks alone. Rectangles of long straight edges:
// the smallest at least half the biggest with blank paper outside it, the same of dark lines only, and the biggest
// itself; then the biggest block of dense drawing; then the whole picture. [[x0, y0, x1, y1]]
export function frames(im) {
  const f = Math.min(1, 1400 / Math.max(im.w, im.h)), s = shrink(im, f), { w, h } = s, C = [], M = 4; // M: inside the frame's own line
  const g = [0, 1, 2].map((c) => { // a light 3 × 3 smoothing
    const a = new Int32Array(w * h), o = new Int16Array(w * h), at = (i, n) => (i < 0 ? -i : i >= n ? 2 * n - 2 - i : i);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w; a[p + x] = s.d[(p + at(x - 1, w)) * 4 + c] + 2 * s.d[(p + x) * 4 + c] + s.d[(p + at(x + 1, w)) * 4 + c]; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = (a[at(y - 1, h) * w + x] + 2 * a[y * w + x] + a[at(y + 1, h) * w + x] + 8) >> 4;
    return o;
  });
  const rects = (level) => {
    const dx = new Uint8Array(w * h), dy = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (x > 0 && x < w - 1) dx[p] = Math.max(Math.abs(g[0][p + 1] - g[0][p - 1]), Math.abs(g[1][p + 1] - g[1][p - 1]), Math.abs(g[2][p + 1] - g[2][p - 1])) > level ? 1 : 0;
      if (y > 0 && y < h - 1) dy[p] = Math.max(Math.abs(g[0][p + w] - g[0][p - w]), Math.abs(g[1][p + w] - g[1][p - w]), Math.abs(g[2][p + w] - g[2][p - w])) > level ? 1 : 0;
    }
    const runs = (m, W, H) => openRows(closeRows(m, W, H, Math.max(9, Math.floor(W / 60))), W, H, Math.floor(W * 0.25));
    const hz = runs(dy, w, h), vt = runs(flip(dx, w, h), h, w); // vt is on its side: a row of it is a column of the page
    const peaks = (m, W, H, floor) => {
      const v = new Int32Array(H), out = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) v[y] += m[y * W + x];
      for (const i of [...v.keys()].sort((a, b) => v[b] - v[a])) { if (v[i] < floor || out.length >= 16) break; if (out.every((j) => Math.abs(i - j) > 4)) out.push(i); }
      return out.sort((a, b) => a - b);
    };
    const ys = peaks(hz, w, h, 0.25 * w), xs = peaks(vt, h, w, 0.25 * h);
    // how much of a stretch of a line is there, looking two pixels either side
    const share = (m, W, H, at) => { const c = new Int32Array(W + 1); for (let x = 0; x < W; x++) { let on = 0; for (let y = Math.max(0, at - 2); y <= Math.min(H - 1, at + 2); y++) on |= m[y * W + x]; c[x + 1] = c[x] + on; } return (a, b) => (c[b] - c[a]) / (b - a); };
    const hy = new Map(ys.map((y) => [y, share(hz, w, h, y)])), vx = new Map(xs.map((x) => [x, share(vt, h, w, x)]));
    const busy = new Float32Array(w * h), sum = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) for (let x = 0, r = 0; x < w; x++) { const v = dx[y * w + x] | dy[y * w + x]; busy[y * w + x] = v; r += v; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + r; }
    const quiet = (y0, y1, x0, x1) => {
      y0 = Math.max(0, y0); x0 = Math.max(0, x0); y1 = Math.min(h, Math.max(0, y1)); x1 = Math.min(w, Math.max(0, x1));
      if (y1 <= y0 || x1 <= x0) return 1;
      return 1 - (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
    };
    const out = [];
    for (let a = 0; a < ys.length; a++) for (let b = a + 1; b < ys.length; b++) for (let c = 0; c < xs.length; c++) for (let d = c + 1; d < xs.length; d++) {
      const y0 = ys[a], y1 = ys[b], x0 = xs[c], x1 = xs[d], area = (y1 - y0) * (x1 - x0);
      if (area < 0.12 * h * w || Math.min(hy.get(y0)(x0, x1), hy.get(y1)(x0, x1), vx.get(x0)(y0, y1), vx.get(x1)(y0, y1)) < 0.8) continue;
      out.push({ area, r: [x0, y0, x1, y1], q: [quiet(y0 - 7, y0 - 3, x0, x1), quiet(y1 + 4, y1 + 8, x0, x1), quiet(y0, y1, x0 - 7, x0 - 3), quiet(y0, y1, x1 + 4, x1 + 8)].sort((m, n) => m - n) });
    }
    return [out, busy];
  };
  const add = ([a, b, c, d]) => {
    const r = [Math.round((a + M) / f), Math.round((b + M) / f), Math.round((c - M) / f), Math.round((d - M) / f)];
    for (const o of C) {
      const i = Math.max(0, Math.min(r[2], o[2]) - Math.max(r[0], o[0])) * Math.max(0, Math.min(r[3], o[3]) - Math.max(r[1], o[1]));
      if (i / ((r[2] - r[0]) * (r[3] - r[1]) + (o[2] - o[0]) * (o[3] - o[1]) - i) > 0.9) return;
    }
    C.push(r);
  };
  const order = (a, b) => a.area - b.area || a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.r[2] - b.r[2] || a.r[3] - b.r[3];
  const [faint, busy] = rects(10), [dark] = rects(60);
  for (const S of [faint, dark]) {
    if (!S.length) continue;
    S.sort(order);
    const big = S.at(-1).area, half = S.filter((r) => r.area >= 0.5 * big), ok = half.find((r) => r.q[0] > 0.4 && r.q[1] > 0.6 && r.q[2] > 0.75);
    if (ok) add(ok.r);
    if (S === dark) add(half[0].r);
    add(S.at(-1).r);
  }
  const dense = Uint8Array.from(boxMean(busy, w, h, 21), (v) => (v > 0.12 ? 1 : 0));
  const p = partsOf(dense, w, h).reduce((a, b) => (!a || b.n > a.n ? b : a), null);
  if (p && p.n > 0.1 * h * w) add([p.x + 8, p.y + 8, p.x + p.w - 8, p.y + p.h - 8]);
  return C.length ? C : [[0, 0, im.w, im.h]];
}

// The scale bar: at the picture's own size, then at twice it (a small screenshot's bar is only a few pixels deep).
// { m_per_px, box } from a bar of alternating black and white blocks whose printed length is `metres`, or null.
export function scaleBar(im, metres) {
  let r = bar(im, metres, 110) || bar(im, metres, 170);
  if (!r && Math.max(im.w, im.h) < 2600) { r = bar(twice(im), metres, 110); if (r) r = { m_per_px: r.m_per_px * 2, box: r.box.map((v) => Math.round(v / 2)) }; }
  return r;
}
function bar({ w, h, d }, metres, black) {
  const dark = new Uint8Array(w * h), seen = new Uint8Array(w * h), stack = new Int32Array(w * h), deep = Math.floor(h / 35);
  for (let i = 0, p = 0; i < dark.length; i++, p += 4) dark[i] = Math.max(d[p], d[p + 1], d[p + 2]) < black ? 1 : 0; // black, not a dark colour
  let best = null;
  for (const r of partsOf(openRows(dark, w, h, Math.max(25, Math.floor(w / 40))), w, h)) {
    if (r.h > h / 35 || r.w > 0.5 * w) continue;
    // grow to the whole bar: the connected dark shape this run belongs to, in a thin window
    const y0 = Math.max(0, r.y - deep), y1 = Math.min(h, r.y + r.h + deep), x0 = Math.max(0, r.x - r.w * 8), x1 = Math.min(w, r.x + r.w * 9);
    const sx = r.x + (r.w >> 1), sy = r.y + (r.h >> 1);
    if (!dark[sy * w + sx]) continue;
    const b = fill(dark, w, x0, y0, x1, y1, sx, sy, seen, stack), on = (x, y) => seen[(b.y + y) * w + b.x + x];
    const s = barScore(b, on, w, h);
    if (s && (!best || s > best.s)) best = { s, box: [b.x, b.y, b.x + b.w, b.y + b.h] };
    for (let y = b.y; y < b.y + b.h; y++) seen.fill(0, y * w + b.x, y * w + b.x + b.w);
  }
  return best && { m_per_px: metres / (best.box[2] - best.box[0]), box: best.box };
}
function barScore(b, on, W, H) {
  if (b.w < 60 || b.h > H / 35 || b.h < 4 || b.w / b.h < 8 || b.w > 0.6 * W) return 0;
  const rows = []; // without the end ticks and their labels
  for (let y = 0; y < b.h; y++) { let n = 0; for (let x = 0; x < b.w; x++) n += on(x, y); if (n / b.w > 0.25) rows.push(y); }
  if (rows.length < 3) return 0;
  const top = rows[0], n = rows.at(-1) + 1 - top, x6 = Math.floor(n / 6), mid = Math.floor(n / 2);
  // one row of blocks, or two rows with the colours swapped: solid and hollow stretches in the same half
  let score = 0;
  for (const [a, z] of [[x6, Math.max(x6 + 1, mid - 1)], [mid + 1, Math.max(mid + 2, n - x6)]]) {
    const end = Math.min(z, n);
    if (end <= a) continue;
    let solid = 0, hollow = 0;
    for (let x = 0; x < b.w; x++) { let c = 0; for (let y = a; y < end; y++) c += on(x, top + y); c /= end - a; if (c > 0.9) solid++; if (c < 0.3) hollow++; }
    score = Math.max(score, Math.min(solid, hollow) / b.w);
  }
  const e = Math.max(2, Math.floor(b.w / 200));
  let l = 0, r = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < e; x++) { l += on(x, top + y); r += on(b.w - 1 - x, top + y); }
  return score < 0.15 || Math.min(l, r) / (n * e) < 0.5 ? 0 : score * Math.sqrt(b.w);
}

// ---- a printed grid ----
// A page-to-grid similarity is [a, b, c, d]: E = a x + b y + c, N = b x - a y + d (y runs down the page).
export const toGrid = ([a, b, c, d], [x, y]) => [a * x + b * y + c, b * x - a * y + d];
const toPage = ([a, b, c, d], [e, n]) => { const u = e - c, v = n - d, k = a * a + b * b; return [(a * u + b * v) / k, (b * u - a * v) / k]; };
// Least squares over rows of [c0, c1, c2, c3, value].
function solve(rows) {
  // centred on the first value, so that metre-sized differences aren't lost beside six-figure coordinates
  const A = Array.from({ length: 4 }, () => new Float64Array(5));
  for (const r of rows) for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) A[i][j] += r[i] * r[j];
  for (let i = 0; i < 4; i++) {
    let p = i;
    for (let k = i + 1; k < 4; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]];
    if (!A[i][i]) return null;
    for (let k = 0; k < 4; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j < 5; j++) A[k][j] -= f * A[i][j]; }
  }
  return A.map((r, i) => r[4] / r[i]);
}
// centre: page and grid origins the sums are taken about.
function fitRows(seen, use) {
  const s = seen.filter((_, i) => use[i]), px = s[0].x, py = s[0].y, first = [0, 1].map((k) => s.find((o) => o.axis === k)?.v ?? 0);
  const r = solve(s.map((o) => (o.axis === 0 ? [o.x - px, o.y - py, 1, 0, o.v - first[0]] : [-(o.y - py), o.x - px, 0, 1, o.v - first[1]])));
  return r && [r[0], r[1], r[2] + first[0] - r[0] * px - r[1] * py, r[3] + first[1] - r[1] * px + r[0] * py];
}
// The similarity through matched page and grid points.
export function gridSolve(page, grid) {
  const seen = page.flatMap(([x, y], i) => [{ axis: 0, x, y, v: grid[i][0] }, { axis: 1, x, y, v: grid[i][1] }]);
  return fitRows(seen, seen.map(() => true));
}

// Looks for a map grid's straight lines (every `step` metres) close to where s0 says they are, and fits the page to that
// grid. Which line is which comes from s0, so s0 must be right to well under half a step: a grid can tighten a fit and
// check its scale and turn, and can't check that it's the right kilometre. null where too few lines are found.
export function gridLines(im, fr, s0, step = 1000) {
  const [x0, y0, x1, y1] = fr, w = x1 - x0, m = Math.hypot(s0[0], s0[1]);
  const L = lab(im, [0, 0, im.w, im.h]);
  for (const c of L) { const b = blur(c, im.w, im.h, Math.max(2, w / 400)); for (let i = 0; i < c.length; i++) c[i] = Math.max(-25, Math.min(25, c[i] - b[i])); }
  const D = Math.floor(Math.min((0.2 * step) / m, Math.max(12, 0.003 * w))), offs = 4 * D + 1; // this many pixels either side, by halves
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => toGrid(s0, p)), es = corners.map((c) => c[0]), ns = corners.map((c) => c[1]);
  const box = [[Math.min(...es), Math.max(...es)], [Math.min(...ns), Math.max(...ns)]], seen = [];
  const sample = (a, x, y) => {
    const X = Math.floor(x), Y = Math.floor(y);
    if (X < 0 || Y < 0 || X >= im.w - 1 || Y >= im.h - 1) return 0;
    const u = x - X, v = y - Y, p = Y * im.w + X;
    return (a[p] * (1 - u) + a[p + 1] * u) * (1 - v) + (a[p + im.w] * (1 - u) + a[p + im.w + 1] * u) * v;
  };
  for (const axis of [0, 1]) for (let i = Math.ceil(box[axis][0] / step); i <= Math.floor(box[axis][1] / step); i++) {
    const v = i * step, [lo, hi] = box[1 - axis], P = [];
    for (let k = 0; k < 2400; k++) {
      const t = lo + ((hi - lo) * k) / 2399, p = toPage(s0, axis ? [t, v] : [v, t]);
      if (p[0] > x0 + D + 4 && p[0] < x1 - D - 4 && p[1] > y0 + D + 4 && p[1] < y1 - D - 4) P.push(p);
    }
    if (P.length < 300) continue;
    const dx = P.at(-1)[0] - P[0][0], dy = P.at(-1)[1] - P[0][1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
    const third = Math.floor(P.length / 3), more = P.length % 3; // three stretches, the first ones a point longer, as numpy splits
    for (let part = 0, at = 0; part < 3; part++) {
      const S = P.slice(at, (at += third + (part < more ? 1 : 0))), prof = new Float64Array(offs);
      for (let o = 0; o < offs; o++) {
        const off = -D + o / 2;
        for (const a of L) { let s = 0; for (const [x, y] of S) s += sample(a, x + off * nx, y + off * ny); prof[o] += (s / S.length) ** 2; }
        prof[o] = Math.sqrt(prof[o]);
      }
      let k = 0;
      for (let o = 1; o < offs; o++) if (prof[o] > prof[k]) k = o;
      const mid = median(prof), mad = median(Array.from(prof, (q) => Math.abs(q - mid))) + 1e-6;
      if (k <= 1 || k >= offs - 2 || (prof[k] - mid) / mad <= 8) continue;
      const j = -D + k / 2 + (0.25 * (prof[k - 1] - prof[k + 1])) / (prof[k - 1] - 2 * prof[k] + prof[k + 1] - 1e-9);
      seen.push({ axis, v, x: S.reduce((n, p) => n + p[0], 0) / S.length + j * nx, y: S.reduce((n, p) => n + p[1], 0) / S.length + j * ny });
    }
  }
  const names = (a) => new Set(a.map((s) => `${s.axis}/${s.v}`)), axes = (a) => new Set(a.map((s) => s.axis));
  if (seen.length < 6 || names(seen).size < 4 || axes(seen).size < 2) return null;
  let use = seen.map(() => true), s = null, res = [];
  for (let n = 0; n < 6; n++) {
    s = fitRows(seen, use);
    if (!s) return null;
    res = seen.map((o) => Math.abs(toGrid(s, [o.x, o.y])[o.axis] - o.v));
    const lim = Math.max(3 * 1.48 * median(res.filter((_, i) => use[i])), 0.75 * m), now = res.map((r) => r < lim);
    if (now.every((v, i) => v === use[i]) || now.filter(Boolean).length < 6) break;
    use = now;
  }
  const kept = seen.filter((_, i) => use[i]), r = res.filter((_, i) => use[i]);
  if (axes(kept).size < 2 || names(kept).size < 4) return null;
  return { sim: s, found: seen.length, used: kept.length, lines: names(kept).size, rms_m: Math.sqrt(r.reduce((n, v) => n + v * v, 0) / r.length), max_m: Math.max(...r) };
}
