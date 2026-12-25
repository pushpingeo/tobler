// Arithmetic on yes/no pictures of drawn lines, for reading a site's line off a figure (js/figuretrace.js; V1, 25 Dec
// 2026): opening and spreading by a shape, distance to the nearest gap, connected parts, outlines of parts, thinning.
// Each is OpenCV's method, to the pixel, because the tracer's limits were set in Python with OpenCV
// (tobler-skills eval/figures/runner/tracer.py). Arrays in, arrays out: no DOM, no network, nothing about maps.
//
// A mask is a Uint8Array of 0 and 1, w × h. A shape to open or spread by is rows [dy, a, b]: at dy below its middle, the
// pixels from a to b along. An even-sized one is off centre by a pixel, as OpenCV's is.

const halfEven = (v) => { const f = Math.floor(v), d = v - f; return d > 0.5 || (d === 0.5 && f % 2) ? f + 1 : f; };
export { halfEven };
export function disc(k) { // OpenCV's MORPH_ELLIPSE of k × k
  const r = k >> 1, out = [];
  for (let i = 0; i < k; i++) { const dy = i - r; if (Math.abs(dy) > r) continue; const dx = halfEven(r * Math.sqrt((r * r - dy * dy) / (r * r))); out.push([dy, Math.max(r - dx, 0) - r, Math.min(r + dx, k - 1) - r]); }
  return out;
}
export const square = (k) => Array.from({ length: k }, (_, i) => [i - (k >> 1), -(k >> 1), k - 1 - (k >> 1)]);

export function spread(m, w, h, shape) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w, end = o + w;
    for (let p = m.indexOf(1, o); p >= 0 && p < end; ) {
      let q = p;
      while (q + 1 < end && m[q + 1]) q++;
      for (const [dy, a, b] of shape) {
        const Y = y - dy;
        if (Y >= 0 && Y < h) out.fill(1, Y * w + Math.max(0, p - o - b), Y * w + Math.min(w, q - o - a + 1));
      }
      p = q + 1 < end ? m.indexOf(1, q + 1) : -1;
    }
  }
  return out;
}
export function wear(m, w, h, shape) {
  const out = new Uint8Array(w * h), run = new Uint16Array(w * h); // run: how many set pixels follow, this one included
  for (let y = 0; y < h; y++) for (let p = y * w + w - 1, n = 0; p >= y * w; p--) run[p] = n = m[p] ? n + 1 : 0;
  for (let p = m.indexOf(1); p >= 0; p = m.indexOf(1, p + 1)) {
    const x = p % w, y = (p - x) / w;
    let all = 1;
    for (const [dy, a, b] of shape) {
      const Y = y + dy;
      if (Y < 0 || Y >= h) continue;
      const s = Math.max(0, x + a);
      if (run[Y * w + s] < Math.min(w - 1, x + b) - s + 1) { all = 0; break; }
    }
    out[p] = all;
  }
  return out;
}
export const open = (m, w, h, shape) => spread(wear(m, w, h, shape), w, h, shape);
export const close = (m, w, h, shape) => wear(spread(m, w, h, shape), w, h, shape);

// How far each set pixel is from the nearest unset one (OpenCV's 5 × 5 chamfer distance). Off the picture isn't a gap.
export function gapDistance(m, w, h) {
  const A = 65536, B = halfEven(1.4 * 65536), C = halfEven(2.1969 * 65536), W = w + 4, d = new Int32Array(W * (h + 4)).fill(0x1fffffff), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, p = (y + 2) * W + 2; x < w; x++, p++) {
    if (!m[y * w + x]) { d[p] = 0; continue; }
    let t = d[p - 2 * W - 1] + C, u;
    if ((u = d[p - 2 * W + 1] + C) < t) t = u; if ((u = d[p - W - 2] + C) < t) t = u; if ((u = d[p - W - 1] + B) < t) t = u; if ((u = d[p - W] + A) < t) t = u;
    if ((u = d[p - W + 1] + B) < t) t = u; if ((u = d[p - W + 2] + C) < t) t = u; if ((u = d[p - 1] + A) < t) t = u;
    d[p] = Math.min(t, 0x1fffffff);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1, p = (y + 2) * W + 2 + x; x >= 0; x--, p--) {
    let t = d[p], u;
    if (t > A) {
      if ((u = d[p + 2 * W + 1] + C) < t) t = u; if ((u = d[p + 2 * W - 1] + C) < t) t = u; if ((u = d[p + W + 2] + C) < t) t = u; if ((u = d[p + W + 1] + B) < t) t = u; if ((u = d[p + W] + A) < t) t = u;
      if ((u = d[p + W - 1] + B) < t) t = u; if ((u = d[p + W - 2] + C) < t) t = u; if ((u = d[p + 1] + A) < t) t = u;
      d[p] = t;
    }
    out[y * w + x] = t / 65536;
  }
  return out;
}

// Connected parts, corners counting as touching: { n, label (0 where unset), box: [[x, y, w, h, pixels]] }, box[0] unused.
export function parts(m, w, h) {
  const label = new Int32Array(w * h), box = [null], stack = [];
  for (let s = m.indexOf(1); s >= 0; s = m.indexOf(1, s + 1)) {
    if (label[s]) continue;
    const k = box.length;
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    label[s] = k; stack.push(s);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let j = y ? y - 1 : 0; j <= y + 1 && j < h; j++) for (let i = x ? x - 1 : 0; i <= x + 1 && i < w; i++) { const q = j * w + i; if (m[q] && !label[q]) { label[q] = k; stack.push(q); } }
    }
    box.push([x0, y0, x1 - x0 + 1, y1 - y0 + 1, n]);
  }
  return { n: box.length, label, box };
}
export function crop(m, w, [x, y, cw, ch], want = 1) { // the pixels equal to `want` in a window, as a mask of its own
  const out = new Uint8Array(cw * ch);
  for (let j = 0; j < ch; j++) for (let i = 0, p = (y + j) * w + x; i < cw; i++, p++) if (m[p] === want) out[j * cw + i] = 1;
  return out;
}

// The outlines of every part and of every gap shut in by one, pixel by pixel (Suzuki and Abe's border following, as
// OpenCV's findContours): [{ hole, pts: [[x, y]] }]. A hole's outline runs through the set pixels round it.
export function outlines(m, w, h) {
  const W = w + 2, f = new Int8Array(W * (h + 2)), D = [1, 1 - W, -W, -W - 1, -1, W - 1, W, W + 1], DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, -1, -1, -1, 0, 1, 1, 1], out = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[(y + 1) * W + x + 1] = m[y * w + x];
  for (let y = 0; y < h; y++) {
    let prev = 0;
    for (let x = 0; x <= w; x++) {
      let p = f[(y + 1) * W + x + 1];
      if (p === prev) continue;
      const outer = prev === 0 && p === 1, hole = p === 0 && prev >= 1;
      if (outer || hole) {
        const i0 = (y + 1) * W + x + 1 - (hole ? 1 : 0), pts = [];
        let X = hole ? x - 1 : x, Y = y, s = hole ? 0 : 4, end = s, i1;
        do { s = (s - 1) & 7; i1 = i0 + D[s]; } while (!f[i1] && s !== end);
        if (s === end) { f[i0] = -126; pts.push([X, Y]); }
        else for (let i3 = i0; ; ) {
          end = s;
          let i4;
          do i4 = i3 + D[++s & 7]; while (!f[i4]);
          s &= 7;
          if (s >= 1 && s - 1 < end) f[i3] = -126; else if (f[i3] === 1) f[i3] = 2;
          pts.push([X, Y]); X += DX[s]; Y += DY[s];
          if (i4 === i0 && i3 === i1) break;
          i3 = i4; s = (s + 4) & 7;
        }
        out.push({ hole, pts });
        p = f[(y + 1) * W + x + 1];
      }
      prev = p;
    }
  }
  return out;
}
export function chainLength(pts) { let s = 0; for (let i = 0, a = pts.at(-1); i < pts.length; a = pts[i++]) s += Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]); return s; }

// Rings of whole-pixel corners filled in, their edges included; a ring inside another is a gap (even and odd).
export function fillRings(m, w, h, rings) {
  const rows = new Map();
  for (const r of rings) for (let i = 0, a = r.at(-1); i < r.length; a = r[i++]) {
    let [x0, y0] = a, [x1, y1] = r[i];
    drawLine(m, w, h, x0, y0, x1, y1);
    if (y0 === y1) continue;
    if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) { let l = rows.get(y); if (!l) rows.set(y, (l = [])); l.push(x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)); }
  }
  for (const [y, xs] of rows) { xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.max(0, Math.ceil(xs[i])), b = Math.min(w - 1, Math.floor(xs[i + 1])); if (b >= a) m.fill(1, y * w + a, y * w + b + 1); } }
  return m;
}
// A straight line, `thick` pixels wide with round ends.
export function drawLine(m, w, h, x0, y0, x1, y1, thick = 1) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)), r = thick / 2;
  if (thick <= 1) { for (let i = 0; i <= n; i++) { const x = Math.round(x0 + (n ? ((x1 - x0) * i) / n : 0)), y = Math.round(y0 + (n ? ((y1 - y0) * i) / n : 0)); if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1; } return m; }
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy, R = Math.ceil(r);
  for (let y = Math.max(0, Math.min(y0, y1) - R); y <= Math.min(h - 1, Math.max(y0, y1) + R); y++) for (let x = Math.max(0, Math.min(x0, x1) - R); x <= Math.min(w - 1, Math.max(x0, x1) + R); x++) {
    const t = l2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0;
    if (Math.hypot(x - x0 - t * dx, y - y0 - t * dy) <= r + 0.25) m[y * w + x] = 1;
  }
  return m;
}

// The eight neighbours, clockwise from north: [dy, dx].
export const ROUND = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];
// The middle of every stroke, one pixel wide (Zhang and Suen's thinning), worked only on the pixels that are set.
export function thin(m, w, h) {
  const W = w + 2, f = new Uint8Array(W * (h + 2)), O = ROUND.map(([dy, dx]) => dy * W + dx);
  let idx = [];
  for (let p = m.indexOf(1); p >= 0; p = m.indexOf(1, p + 1)) { const x = p % w, q = ((p - x) / w + 1) * W + x + 1; f[q] = 1; idx.push(q); }
  for (let gone = 1; gone; ) {
    gone = 0;
    for (const step of [0, 1]) {
      const rm = [], keep = [];
      for (const i of idx) {
        const n = f[i + O[0]], ne = f[i + O[1]], e = f[i + O[2]], se = f[i + O[3]], s = f[i + O[4]], sw = f[i + O[5]], v = f[i + O[6]], nw = f[i + O[7]]; // v: west
        const B = n + ne + e + se + s + sw + v + nw, A = (ne & ~n) + (e & ~ne) + (se & ~e) + (s & ~se) + (sw & ~s) + (v & ~sw) + (nw & ~v) + (n & ~nw);
        const c = step ? !(n & e & v) && !(n & s & v) : !(n & e & s) && !(e & s & v);
        (B >= 2 && B <= 6 && A === 1 && c ? rm : keep).push(i);
      }
      for (const i of rm) f[i] = 0;
      if (rm.length) { idx = keep; gone += rm.length; }
    }
  }
  const out = new Uint8Array(w * h);
  for (const q of idx) out[((q / W | 0) - 1) * w + (q % W) - 1] = 1;
  return out;
}
