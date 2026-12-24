// Matches a map figure's picture to lines on the ground (V1, 24 Dec 2026): no control points. The figure's own lines are
// slid over OpenStreetMap's, over scale and rotation, then refined with a similarity (one scale, one rotation, two
// shifts). The ground is a flat plane in metres, made by js/measure.js (js/figureground.js); nothing here knows where on
// Earth it is, and nothing here is a distance to report. No DOM, no network, no model.
//
// A fit is [m, th, e, n]: metres per pixel, the rotation that takes the page to the plane (radians, anticlockwise), and
// the plane position of the frame's centre. The page's x runs right and y down.
import { blur, boxMean, drawLine, fft, fftPlan, fftSize, lab, meanStd, percentile } from "./pixels.js";

export function toPlane([m, th, e, n], [x, y], [cx, cy]) {
  const u = (x - cx) * m, v = (cy - y) * m, c = Math.cos(th), s = Math.sin(th);
  return [e + u * c - v * s, n + u * s + v * c];
}
export const centreOf = ([x0, y0, x1, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2];

const CLUTTER = 0.15;
// Two pictures of the map inside its frame: how far each pixel differs from its surroundings (thin lines) and how sharp
// the change is (edges of areas). Clipped, so a strong overlay counts no more than a few times a faint road, and turned
// down where drawing is dense, so a line on its own counts for more than one among many. { w, h, line, edge }
export function channels(im, frame) {
  const w = frame[2] - frame[0], h = frame[3] - frame[1], L = lab(im, frame), d = new Float32Array(w * h), e = new Float32Array(w * h);
  for (const c of L) {
    const b = blur(c, w, h, Math.max(2, w / 250));
    for (let i = 0; i < d.length; i++) d[i] += (c[i] - b[i]) ** 2;
    const s = blur(c, w, h, 1), at = (i, n) => (i < 0 ? -i : i >= n ? 2 * n - 2 - i : i);
    for (let y = 0; y < h; y++) {
      const u = at(y - 1, h) * w, o = y * w, q = at(y + 1, h) * w;
      for (let x = 0; x < w; x++) {
        const l = at(x - 1, w), r = at(x + 1, w);
        const gx = s[u + r] - s[u + l] + 2 * (s[o + r] - s[o + l]) + s[q + r] - s[q + l], gy = s[q + l] + 2 * s[q + x] + s[q + r] - s[u + l] - 2 * s[u + x] - s[u + r];
        e[o + x] += gx * gx + gy * gy;
      }
    }
  }
  const level = (a) => {
    for (let i = 0; i < a.length; i++) a[i] = Math.sqrt(a[i]);
    const t = percentile(a, 0.9) + 1e-6;
    for (let i = 0; i < a.length; i++) a[i] = Math.min(a[i], t) / t;
    const m = boxMean(a, w, h, Math.floor(w / 12) | 1);
    for (let i = 0; i < a.length; i++) a[i] /= m[i] + CLUTTER;
    return a;
  };
  return { w, h, line: level(d), edge: level(e), blurred: new Map() };
}
// The two pictures blurred, kept: every refit uses the same few.
function softened(ch, sigma) {
  if (!ch.blurred.has(sigma)) {
    const line = blur(ch.line, ch.w, ch.h, sigma), edge = blur(ch.edge, ch.w, ch.h, sigma);
    ch.blurred.set(sigma, { line, edge, stats: [meanStd(line), meanStd(edge)] });
  }
  return ch.blurred.get(sigma);
}
const sample = (a, w, x, y) => {
  const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, p = Y * w + X;
  return (a[p] * (1 - u) + a[p + 1] * u) * (1 - v) + (a[p + w] * (1 - u) + a[p + w + 1] * u) * v;
};

// ---- the rough search ----
// lines: [{ edge, xy: Float64Array [x, y, …] }], in plane metres about the start. reach: how far the start may be out.
// Slides the figure over the ground's lines at every scale and rotation given. { found: [{ v, fit }] } best first, one a place.
export function roughSearch(ch, lines, m0, reach, scales, rots, { width = 420, most = 2600, onStep } = {}) {
  const { w, h } = ch;
  let res = (m0 * w) / width; // plane metres to a search pixel
  const half = reach + (m0 * Math.hypot(w, h)) / 2;
  if ((2 * half) / res > most) { res = (2 * half) / most; width = (m0 * w) / res; }
  const N = Math.floor((2 * half) / res) + 1;
  let R = new Float32Array(N * N);
  for (const { xy } of lines) for (let i = 2; i < xy.length; i += 2) drawLine(R, N, (xy[i - 2] + half) / res, (half - xy[i - 1]) / res, (xy[i] + half) / res, (half - xy[i + 1]) / res);
  R = blur(R, N, N, 1.3);
  const src = new Float32Array(w * h);
  for (let i = 0; i < src.length; i++) src[i] = Math.max(ch.line[i], ch.edge[i]);
  const soft = blur(src, w, h, Math.max(0.6, (0.45 * w) / width));

  // sums over any window of the ground, for the correlation's own average and spread
  const S = new Float64Array((N + 1) * (N + 1)), Q = new Float64Array((N + 1) * (N + 1));
  let all = 0;
  for (let y = 0; y < N; y++) { let a = 0, b = 0; for (let x = 0; x < N; x++) { const v = R[y * N + x]; a += v; b += v * v; S[(y + 1) * (N + 1) + x + 1] = S[y * (N + 1) + x + 1] + a; Q[(y + 1) * (N + 1) + x + 1] = Q[y * (N + 1) + x + 1] + b; } all += a; }
  const mean = all / (N * N);

  const M = fftSize(N), plan = fftPlan(M), sheet = correlator(R, N, M, plan, mean);
  const best = new Float32Array(N * N).fill(-1), where = new Int32Array(N * N), tried = [];
  // one template: the picture shrunk and turned to a scale and rotation, less its own average
  const template = (s, th) => {
    const k = (m0 * s) / res, tw = Math.floor(w * k * 0.96), tt = Math.floor(h * k * 0.96), c = Math.cos(th), n = Math.sin(th);
    if (tw >= N || tt >= N) return null;
    const T = new Float32Array(tw * tt), ax = c / k, ay = -n / k, bx = n / k, by = c / k, ox = w / 2 - (ax * tw + ay * tt) / 2, oy = h / 2 - (bx * tw + by * tt) / 2;
    let sum = 0, sq = 0;
    for (let v = 0, i = 0; v < tt; v++) for (let u = 0; u < tw; u++, i++) {
      const x = Math.min(w - 1.001, Math.max(0, ax * u + ay * v + ox)), y = Math.min(h - 1.001, Math.max(0, bx * u + by * v + oy));
      sum += T[i] = sample(soft, w, x, y);
    }
    const mu = sum / T.length;
    for (let i = 0; i < T.length; i++) { T[i] -= mu; sq += T[i] * T[i]; }
    return { T, tw, tt, norm: Math.sqrt(sq), id: tried.push([s, th]) - 1 };
  };
  const take = (t, out) => { // out: the correlation, row by row, M wide
    const { tw, tt, norm, id } = t, A = tw * tt;
    for (let y = 0; y <= N - tt; y++) {
      const a = y * (N + 1), b = (y + tt) * (N + 1);
      for (let x = 0; x <= N - tw; x++) {
        const s = S[b + x + tw] - S[a + x + tw] - S[b + x] + S[a + x], q = Q[b + x + tw] - Q[a + x + tw] - Q[b + x] + Q[a + x], d = Math.sqrt(Math.max(q - (s * s) / A, 0)) * norm;
        let r = d > 1e-9 ? out[y * M + x] / d : 0;
        if (s / A < 0.25 * mean || Math.abs(r) > 0.999) r = 0;
        const p = (y + (tt >> 1)) * N + x + (tw >> 1);
        if (r > best[p]) { best[p] = r; where[p] = id; }
      }
    }
  };
  const jobs = [...scales].flatMap((s) => [...rots].map((th) => [s, th]));
  for (let i = 0; i < jobs.length; i += 2) { // two at a time: one in the transform's real part, one in its imaginary
    const a = template(...jobs[i]), b = jobs[i + 1] ? template(...jobs[i + 1]) : null;
    if (a || b) { const [x, y] = sheet(a, b); if (a) take(a, x); if (b) take(b, y); }
    onStep?.(Math.min(1, (i + 2) / jobs.length));
  }
  const found = [], rad = Math.max(6, Math.floor(0.08 * width));
  for (let n = 0; n < 6; n++) {
    let p = 0;
    for (let i = 1; i < best.length; i++) if (best[i] > best[p]) p = i;
    if (best[p] <= 0) break;
    const x = p % N, y = (p / N) | 0, [s, th] = tried[where[p]];
    found.push({ v: best[p], fit: [m0 * s, th, x * res - half, half - y * res] });
    for (let j = Math.max(0, y - rad); j <= Math.min(N - 1, y + rad); j++) for (let i = Math.max(0, x - rad); i <= Math.min(N - 1, x + rad); i++) if ((i - x) ** 2 + (j - y) ** 2 <= rad * rad) best[j * N + i] = -1;
  }
  return { found, size: N, tried: tried.length };
}

// Correlation of the ground with two templates at once, by the Fourier transform. The ground's own transform is made once.
function correlator(R, N, M, plan, mean) {
  const L = 16; // columns taken side by side
  const br = new Float32Array(M * L), bi = new Float32Array(M * L), cr = new Float32Array(M * L), ci = new Float32Array(M * L);
  const rowsOf = (re, im, y0, y1) => { // along rows, L rows at a time, turned on their side for the transform
    for (let y = y0; y < y1; y += L) {
      const n = Math.min(L, y1 - y);
      br.fill(0); bi.fill(0);
      for (let l = 0; l < n; l++) for (let x = 0, o = (y + l) * M; x < M; x++) { br[x * L + l] = re[o + x]; bi[x * L + l] = im[o + x]; }
      const [a, b] = fft(plan, L, br, bi, cr, ci);
      for (let l = 0; l < n; l++) for (let x = 0, o = (y + l) * M; x < M; x++) { re[o + x] = a[x * L + l]; im[o + x] = b[x * L + l]; }
    }
  };
  // down columns: transform, then (for a template) multiply by the ground's and transform back, while they're in hand
  const colsOf = (re, im, FR, FI, rows) => {
    for (let x = 0; x < M; x += L) {
      const n = Math.min(L, M - x);
      if (n < L) { br.fill(0); bi.fill(0); }
      if (rows < M) { br.fill(0, rows * L); bi.fill(0, rows * L); }
      for (let y = 0; y < rows; y++) for (let l = 0, o = y * M + x; l < n; l++) { br[y * L + l] = re[o + l]; bi[y * L + l] = im[o + l]; }
      let [a, b] = fft(plan, L, br, bi, cr, ci);
      if (FR) {
        const p = a === br ? cr : br, q = a === br ? ci : bi;
        for (let y = 0; y < M; y++) for (let l = 0, o = y * M + x; l < n; l++) { // the ground × the template's conjugate
          const i = y * L + l, gr = FR[o + l], gi = FI[o + l], tr = a[i], ti = -b[i];
          a[i] = gr * tr - gi * ti; b[i] = gr * ti + gi * tr;
        }
        [b, a] = fft(plan, L, b, a, q, p); // back: the same transform with the two parts exchanged
      }
      for (let y = 0; y < M; y++) for (let l = 0, o = y * M + x; l < n; l++) { re[o + l] = a[y * L + l]; im[o + l] = b[y * L + l]; }
    }
  };
  const FR = new Float32Array(M * M), FI = new Float32Array(M * M);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) FR[y * M + x] = R[y * N + x] - mean; // smaller numbers, less rounding
  rowsOf(FR, FI, 0, N); colsOf(FR, FI, null, null, N);
  const re = new Float32Array(M * M), im = new Float32Array(M * M);
  return (a, b) => {
    const tt = Math.max(a?.tt || 0, b?.tt || 0), keep = N - Math.min(a?.tt ?? N, b?.tt ?? N) + 1;
    re.fill(0, 0, tt * M); im.fill(0, 0, tt * M);
    if (a) for (let y = 0; y < a.tt; y++) re.set(a.T.subarray(y * a.tw, (y + 1) * a.tw), y * M);
    if (b) for (let y = 0; y < b.tt; y++) for (let x = 0; x < b.tw; x++) im[y * M + x] = -b.T[y * b.tw + x];
    rowsOf(re, im, 0, tt); colsOf(re, im, FR, FI, tt);
    rowsOf(im, re, 0, keep);
    const k = 1 / (M * M);
    for (let i = 0; i < keep * M; i++) { re[i] *= k; im[i] *= k; }
    return [re, im];
  };
}

// ---- refining ----
// Points every `step` metres along the ground's lines: { n, x, y, edge, line } (line: which it came from).
export function pointsAlong(lines, step) {
  const X = [], Y = [], E = [], I = [];
  lines.forEach(({ xy, edge }, id) => {
    let total = 0;
    for (let i = 2; i < xy.length; i += 2) total += Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]);
    if (total < step / 2) return;
    let want = total > step ? step / 2 : total / 2, gone = 0;
    for (let i = 2; i < xy.length; i += 2) {
      const l = Math.hypot(xy[i] - xy[i - 2], xy[i + 1] - xy[i - 1]);
      while (want < total && want <= gone + l && l > 0) {
        const t = (want - gone) / l;
        X.push(xy[i - 2] + t * (xy[i] - xy[i - 2])); Y.push(xy[i - 1] + t * (xy[i + 1] - xy[i - 1])); E.push(edge ? 1 : 0); I.push(id);
        want += total > step ? step : Infinity;
      }
      gone += l;
    }
  });
  return { n: X.length, x: Float64Array.from(X), y: Float64Array.from(Y), edge: Uint8Array.from(E), line: Int32Array.from(I) };
}
const pick = (P, f) => { const k = []; for (let i = 0; i < P.n; i++) if (f(i)) k.push(i); return { n: k.length, x: Float64Array.from(k, (i) => P.x[i]), y: Float64Array.from(k, (i) => P.y[i]), edge: Uint8Array.from(k, (i) => P.edge[i]), line: Int32Array.from(k, (i) => P.line[i]) }; };
// Plane to page, less the frame's corner.
const pager = ([m, th, e, n], w, h) => { const c = Math.cos(th) / m, s = Math.sin(th) / m; return (x, y, q) => { const u = x - e, v = y - n; q[0] = w / 2 + u * c + v * s; q[1] = h / 2 + u * s - v * c; }; };

// Improves a fit against the picture at a few sharpnesses. keep: a set of line numbers to use (default all).
// { fit, value, points }. One unit of every variable moves the picture's edge about one pixel, so the search is evenly scaled.
export function refine(ch, lines, fit, levels = [6, 3, 1.5], keep = null) {
  const { w, h } = ch, span = Math.hypot(w, h) / 2, q = [0, 0];
  let to = pager(fit, w, h);
  const all = pointsAlong(lines, fit[0] * 3), near = (i) => { to(all.x[i], all.y[i], q); return Math.abs(q[0] - w / 2) < w * 0.56 && Math.abs(q[1] - h / 2) < h * 0.56; };
  const P = pick(all, (i) => (!keep || keep.has(all.line[i])) && near(i));
  if (P.n < 60) return { fit, value: 0, points: P.n };
  let value = 0;
  for (const sg of levels) {
    const { line, edge, stats: [[ml, sl], [me, se]] } = softened(ch, w > 1500 ? (sg * w) / 1500 : sg), ref = fit;
    const of = (v) => [ref[0] * Math.exp(v[0] / span), ref[1] + v[1] / span, ref[2] + v[2] * ref[0], ref[3] + v[3] * ref[0]];
    const score = (v) => {
      if (Math.abs(v[0]) > 0.06 * span || Math.abs(v[1]) > 0.04 * span || Math.max(Math.abs(v[2]), Math.abs(v[3])) > 0.12 * span) return 0; // a refinement, not a new search
      to = pager(of(v), w, h);
      let n = 0, a = 0, na = 0, b = 0, nb = 0;
      for (let i = 0; i < P.n; i++) {
        to(P.x[i], P.y[i], q);
        if (!(q[0] > 2 && q[0] < w - 3 && q[1] > 2 && q[1] < h - 3)) continue;
        n++;
        if (P.edge[i]) { b += sample(edge, w, q[0], q[1]); nb++; } else { a += sample(line, w, q[0], q[1]); na++; }
      }
      return n < 60 ? 0 : -((a - na * ml) / (sl + 1e-9) + (b - nb * me) / (se + 1e-9)) / Math.sqrt(n) / Math.sqrt(P.n);
    };
    const st = sg * 2, r = nelderMead(score, [[0, 0, 0, 0], [st, 0, 0, 0], [0, st, 0, 0], [0, 0, st, 0], [0, 0, 0, st]].map((v) => v.map((x) => x - st / 5)));
    fit = of(r.x); value = -r.f;
  }
  return { fit, value, points: P.n };
}
// Nelder and Mead's downhill simplex, as SciPy writes it (so the trial's results carry over): stops when the corners agree.
export function nelderMead(f, corners, { xatol = 0.02, fatol = 1e-6, maxiter = 600 } = {}) {
  let s = corners.map((x) => ({ x, f: f(x) })).sort((a, b) => a.f - b.f);
  const n = corners.length - 1;
  for (let it = 1; it < maxiter; it++) {
    if (s.slice(1).every((c) => Math.abs(c.f - s[0].f) <= fatol && c.x.every((v, i) => Math.abs(v - s[0].x[i]) <= xatol))) break;
    const mid = s[0].x.map((_, i) => { let t = 0; for (let k = 0; k < n; k++) t += s[k].x[i]; return t / n; }), last = s[n];
    const at = (t) => { const x = mid.map((m, i) => (1 + t) * m - t * last.x[i]); return { x, f: f(x) }; };
    const r = at(1);
    let use = null;
    if (r.f < s[0].f) { const e = at(2); use = e.f < r.f ? e : r; }
    else if (r.f < s[n - 1].f) use = r;
    else if (r.f < last.f) { const c = at(0.5); if (c.f <= r.f) use = c; }
    else { const c = at(-0.5); if (c.f < last.f) use = c; }
    if (use) s[n] = use;
    else for (let k = 1; k <= n; k++) { const x = s[k].x.map((v, i) => s[0].x[i] + 0.5 * (v - s[0].x[i])); s[k] = { x, f: f(x) }; }
    s = s.sort((a, b) => a.f - b.f);
  }
  return s[0];
}

// ---- how sure is it ----
// The fit made again on random halves of the ground's lines, taken in blocks so that one road counts once. How far these
// move a position says how steady the fit is; js/figurefit.js measures that. Returns the fits.
export function refitOnHalves(ch, lines, fit, tries = 6, seed = 1) {
  const cell = (fit[0] * ch.w) / 6, blocks = new Map(), out = [], rnd = numpyRandom(seed);
  lines.forEach(({ xy }, i) => {
    let x = 0, y = 0;
    for (let k = 0; k < xy.length; k += 2) { x += xy[k]; y += xy[k + 1]; }
    const a = Math.floor(x / (xy.length / 2) / cell), b = Math.floor(y / (xy.length / 2) / cell), key = `${a},${b}`;
    if (!blocks.has(key)) blocks.set(key, { a, b, lines: [] });
    blocks.get(key).lines.push(i);
  });
  const all = [...blocks.values()].sort((p, q) => p.a - q.a || p.b - q.b);
  for (let t = 0; t < tries; t++) {
    const keep = new Set(rnd.permutation(all.length).slice(0, all.length >> 1).flatMap((k) => all[k].lines)), r = refine(ch, lines, fit, [3, 1.5], keep);
    if (r.points >= 60) out.push(r.fit);
  }
  return out;
}

// Does each half of the map match on its own? How much stronger the picture is under the ground's lines than round about:
// [strength, points] a half, null where the ground has too little to say. Guards against a page of two maps.
export function eachHalf(ch, lines, fit) {
  const { w, h } = ch, P = pointsAlong(lines, fit[0] * 5), { line, edge } = softened(ch, 2), to = pager(fit, w, h), q = [0, 0], out = {};
  const pts = [];
  for (let i = 0; i < P.n; i++) { to(P.x[i], P.y[i], q); if (q[0] > 3 && q[0] < w - 4 && q[1] > 3 && q[1] < h - 4) pts.push([q[0], q[1], P.edge[i]]); }
  for (const [name, x0, x1, y0, y1] of [["left", 0, w / 2, 0, h], ["right", w / 2, w, 0, h], ["top", 0, w, 0, h / 2], ["bottom", 0, w, h / 2, h]]) {
    const k = pts.filter(([x, y]) => x >= x0 && x < x1 && y >= y0 && y < y1);
    if (k.length < 40) { out[name] = null; continue; }
    let t = 0;
    for (const [a, e] of [[line, 0], [edge, 1]]) {
      const p = k.filter((v) => v[2] === e);
      if (!p.length) continue;
      const X0 = Math.floor(x0), X1 = Math.floor(x1), Y0 = Math.floor(y0), Y1 = Math.floor(y1), z = new Float32Array((X1 - X0) * (Y1 - Y0));
      for (let y = Y0; y < Y1; y++) z.set(a.subarray(y * w + X0, y * w + X1), (y - Y0) * (X1 - X0));
      const [m, s] = meanStd(z);
      for (const [x, y] of p) t += (sample(a, w, x, y) - m) / (s + 1e-9);
    }
    out[name] = [t / k.length, k.length];
  }
  return out;
}

// numpy's default generator (PCG64) and its shuffle, so that "random halves" here are the halves the refusal rule was set
// on. Checked against numpy in test/figurefit.test.mjs.
export function numpyRandom(seed) {
  const U = 0xffffffffn, mul = (a, b) => Math.imul(a, b) >>> 0;
  let hc = 0x43b0d7e5;
  const hash = (v) => { v = (v ^ hc) >>> 0; hc = mul(hc, 0x931e8875); v = mul(v, hc); return (v ^ (v >>> 16)) >>> 0; };
  const mix = (x, y) => { const r = (mul(0xca01f9dd, x) - mul(0x4973f715, y)) >>> 0; return (r ^ (r >>> 16)) >>> 0; };
  const pool = [seed, 0, 0, 0].map((v) => hash(v));
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) pool[b] = mix(pool[b], hash(pool[a]));
  let hb = 0x8b51f9dd;
  const words = Array.from({ length: 8 }, (_, i) => { let d = (pool[i % 4] ^ hb) >>> 0; hb = mul(hb, 0x58f38ded); d = mul(d, hb); return BigInt((d ^ (d >>> 16)) >>> 0); });
  const w64 = [0, 1, 2, 3].map((i) => words[2 * i] | (words[2 * i + 1] << 32n)), MASK = (1n << 128n) - 1n, MULT = 0x2360ed051fc65da44385df649fccf645n;
  const inc = ((((w64[2] << 64n) | w64[3]) << 1n) | 1n) & MASK;
  let st = inc;
  const step = () => { st = (st * MULT + inc) & MASK; };
  st = (st + ((w64[0] << 64n) | w64[1])) & MASK; step();
  let held = null;
  const u32 = () => {
    if (held !== null) { const v = held; held = null; return v; }
    step();
    const x = (st >> 64n) ^ (st & 0xffffffffffffffffn), r = st >> 122n, v = ((x >> r) | (x << (64n - r))) & 0xffffffffffffffffn;
    held = Number(v >> 32n);
    return Number(v & U);
  };
  const upTo = (max) => { let mask = max; for (const s of [1, 2, 4, 8, 16]) mask |= mask >>> s; for (;;) { const v = (u32() & mask) >>> 0; if (v <= max) return v; } };
  return { permutation: (n) => { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = upTo(i); [a[i], a[j]] = [a[j], a[i]]; } return a; } };
}
