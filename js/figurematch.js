// Matches a map figure's picture to lines on the ground (V1, 24 Dec 2026): no control points. The figure's own lines are
// slid over OpenStreetMap's, over scale and rotation, then refined with a similarity (one scale, one rotation, two
// shifts). The ground is a flat plane in metres, made by js/measure.js (js/figureground.js); nothing here knows where on
// Earth it is, and nothing here is a distance to report. No DOM, no network, no model.
//
// A fit is [m, th, e, n]: metres per pixel, the rotation that takes the page to the plane (radians, anticlockwise), and
// the plane position of the frame's centre. The page's x runs right and y down.

export function toPlane([m, th, e, n], [x, y], [cx, cy]) {
  const u = (x - cx) * m, v = (cy - y) * m, c = Math.cos(th), s = Math.sin(th);
  return [e + u * c - v * s, n + u * s + v * c];
}
export const centreOf = ([x0, y0, x1, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2];

const CLUTTER = 0.15;
// Two pictures of the map inside its frame: how far each pixel differs from its surroundings (thin lines) and how sharp
// the change is (edges of areas). Clipped, so a strong overlay counts no more than a few times a faint road, and turned
// down where drawing is dense, so a line on its own counts for more than one among many. { w, h, line, edge }
// They live in the C's memory (js/figurefast.js), and are made when wanted: the search needs that room for itself, and
// making them again after it takes well under a second. { fast, w, h, pictures, line, edge, blurred }
export function channels(fast, im, frame) { return { fast, w: frame[2] - frame[0], h: frame[3] - frame[1], pictures: () => fast.channels(im, frame, CLUTTER), line: 0, edge: 0, blurred: [] }; }
// The two pictures blurred. Two sharpnesses are kept, the last two used: the refits go back and forth between two.
function softened(ch, sigma) {
  const { fast, w, h, blurred } = ch, n = w * h;
  let b = blurred.find((x) => x.sigma === sigma);
  if (!ch.line) Object.assign(ch, ch.pictures());
  if (!b) {
    b = blurred.length < 2 ? { line: fast.room(n * 4), edge: fast.room(n * 4) } : blurred.shift();
    fast.blur(ch.line, b.line, w, h, sigma); fast.blur(ch.edge, b.edge, w, h, sigma);
    Object.assign(b, { sigma, stats: [b.line, b.edge].map((a) => fast.meanStd(a, w, 0, w, 0, h)) });
  } else blurred.splice(blurred.indexOf(b), 1);
  blurred.push(b);
  return b;
}
const sample = (a, w, x, y) => {
  const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, p = Y * w + X;
  return (a[p] * (1 - u) + a[p + 1] * u) * (1 - v) + (a[p + w] * (1 - u) + a[p + w + 1] * u) * v;
};

// ---- the rough search ----
// lines: [{ edge, xy: Float64Array [x, y, …] }], in plane metres about the start. reach: how far the start may be out.
// Slides the figure over the ground's lines at every scale and rotation given. { found: [{ v, fit }] } best first, one a place.
// The heavy part is in C (scripts/wasm/figuresearch.c, through js/figurefast.js); what to try, and what a peak is, stay here.
export function roughSearch(ch, lines, m0, reach, scales, rots, { width = 420, most = 2600, onStep } = {}) {
  const { fast, w, h } = ch;
  let res = (m0 * w) / width; // plane metres to a search pixel
  const half = reach + (m0 * Math.hypot(w, h)) / 2;
  if ((2 * half) / res > most) { res = (2 * half) / most; width = (m0 * w) / res; }
  const N = Math.floor((2 * half) / res) + 1;
  // each try: the picture shrunk and turned to a scale and rotation, and how big that makes it
  const tries = scales.flatMap((s) => rots.map((th) => { const k = (m0 * s) / res; return { s, k, th, tw: Math.floor(w * k * 0.96), tt: Math.floor(h * k * 0.96) }; })).filter((t) => t.tw < N && t.tt < N);
  if (!tries.length) return { found: [], size: N, tried: 0 };
  const search = fast.search(ch, lines, { N, res, half, width, sizes: tries.map((t) => [t.tw, t.tt]) });
  try {
    search.run(tries, onStep);
    const { best, where } = search.best(), found = [], rad = Math.max(6, Math.floor(0.08 * width));
    for (let n = 0; n < 6; n++) {
      let p = 0;
      for (let i = 1; i < best.length; i++) if (best[i] > best[p]) p = i;
      if (best[p] <= 0) break;
      const x = p % N, y = (p / N) | 0, { s, th } = tries[where[p]];
      found.push({ v: best[p], fit: [m0 * s, th, x * res - half, half - y * res] });
      for (let j = Math.max(0, y - rad); j <= Math.min(N - 1, y + rad); j++) for (let i = Math.max(0, x - rad); i <= Math.min(N - 1, x + rad); i++) if ((i - x) ** 2 + (j - y) ** 2 <= rad * rad) best[j * N + i] = -1;
    }
    return { found, size: N, tried: tries.length };
  } finally { search.done(); }
}

// ---- refining ----
// Points every `step` metres along the ground's lines: { n, x, y, edge, line } (line: which it came from). fit: leave out
// the lines that come nowhere near this one's map; only: a set of line numbers to use.
export function pointsAlong(lines, step, { ch, fit }, only = null) {
  const X = [], Y = [], E = [], I = [], far = 0.6 * Math.hypot(ch.w, ch.h) * fit[0]; // from its middle past every corner, with room to spare
  lines.forEach(({ xy, edge }, id) => {
    if (only && !only.has(id)) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < xy.length; i += 2) { x0 = Math.min(x0, xy[i]); x1 = Math.max(x1, xy[i]); y0 = Math.min(y0, xy[i + 1]); y1 = Math.max(y1, xy[i + 1]); }
    if (x0 > fit[2] + far || x1 < fit[2] - far || y0 > fit[3] + far || y1 < fit[3] - far) return;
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

// Improves fits against the picture at a few sharpnesses. from: [{ fit, keep }], keep being a set of line numbers to use
// (default all). [{ fit, value, points }], in order. One unit of every variable moves the picture's edge about one pixel, so
// the search is evenly scaled. All the fits go through one sharpness before the next, so few blurs are held at once.
export function refine(ch, lines, from, levels = [6, 3, 1.5]) {
  const { fast, w, h } = ch, span = Math.hypot(w, h) / 2, q = [0, 0];
  const done = from.map(({ fit, keep = null }) => {
    const to = pager(fit, w, h), all = pointsAlong(lines, fit[0] * 3, { ch, fit }, keep), near = (i) => { to(all.x[i], all.y[i], q); return Math.abs(q[0] - w / 2) < w * 0.56 && Math.abs(q[1] - h / 2) < h * 0.56; };
    return { fit, value: 0, P: pick(all, near) };
  });
  for (const sg of levels) {
    const { line, edge, stats: [[ml, sl], [me, se]] } = softened(ch, w > 1500 ? (sg * w) / 1500 : sg);
    for (const d of done) if (d.P.n >= 60) fast.inPassing(() => {
      const ref = d.fit, under = fast.points(d.P, w, h), of = (v) => [ref[0] * Math.exp(v[0] / span), ref[1] + v[1] / span, ref[2] + v[2] * ref[0], ref[3] + v[3] * ref[0]];
      const score = (v) => {
        if (Math.abs(v[0]) > 0.06 * span || Math.abs(v[1]) > 0.04 * span || Math.max(Math.abs(v[2]), Math.abs(v[3])) > 0.12 * span) return 0; // a refinement, not a new search
        const [n, a, na, b, nb] = under(line, edge, of(v));
        return n < 60 ? 0 : -((a - na * ml) / (sl + 1e-9) + (b - nb * me) / (se + 1e-9)) / Math.sqrt(n) / Math.sqrt(d.P.n);
      };
      const st = sg * 2, r = nelderMead(score, [[0, 0, 0, 0], [st, 0, 0, 0], [0, st, 0, 0], [0, 0, st, 0], [0, 0, 0, st]].map((v) => v.map((x) => x - st / 5)));
      d.fit = of(r.x); d.value = -r.f;
    });
  }
  return done.map(({ fit, value, P }) => ({ fit, value, points: P.n }));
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
  const cell = (fit[0] * ch.w) / 6, blocks = new Map(), rnd = numpyRandom(seed);
  lines.forEach(({ xy }, i) => {
    let x = 0, y = 0;
    for (let k = 0; k < xy.length; k += 2) { x += xy[k]; y += xy[k + 1]; }
    const a = Math.floor(x / (xy.length / 2) / cell), b = Math.floor(y / (xy.length / 2) / cell), key = `${a},${b}`;
    if (!blocks.has(key)) blocks.set(key, { a, b, lines: [] });
    blocks.get(key).lines.push(i);
  });
  const all = [...blocks.values()].sort((p, q) => p.a - q.a || p.b - q.b);
  const halves = Array.from({ length: tries }, () => ({ fit, keep: new Set(rnd.permutation(all.length).slice(0, all.length >> 1).flatMap((k) => all[k].lines)) }));
  return refine(ch, lines, halves, [3, 1.5]).filter((r) => r.points >= 60).map((r) => r.fit);
}

// Does each half of the map match on its own? How much stronger the picture is under the ground's lines than round about:
// [strength, points] a half, null where the ground has too little to say. Guards against a page of two maps.
export function eachHalf(ch, lines, fit) {
  const { fast, w, h } = ch, P = pointsAlong(lines, fit[0] * 5, { ch, fit }), { line, edge } = softened(ch, 2), to = pager(fit, w, h), q = [0, 0], out = {};
  const pts = [];
  for (let i = 0; i < P.n; i++) { to(P.x[i], P.y[i], q); if (q[0] > 3 && q[0] < w - 4 && q[1] > 3 && q[1] < h - 4) pts.push([q[0], q[1], P.edge[i]]); }
  for (const [name, x0, x1, y0, y1] of [["left", 0, w / 2, 0, h], ["right", w / 2, w, 0, h], ["top", 0, w, 0, h / 2], ["bottom", 0, w, h / 2, h]]) {
    const k = pts.filter(([x, y]) => x >= x0 && x < x1 && y >= y0 && y < y1);
    if (k.length < 40) { out[name] = null; continue; }
    let t = 0;
    for (const [a, e] of [[line, 0], [edge, 1]]) {
      const p = k.filter((v) => v[2] === e);
      if (!p.length) continue;
      const [m, s] = fast.meanStd(a, w, Math.floor(x0), Math.floor(x1), Math.floor(y0), Math.floor(y1)), v = fast.f32(a, w * h);
      for (const [x, y] of p) t += (sample(v, w, x, y) - m) / (s + 1e-9);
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
