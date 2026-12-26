// Picture arithmetic for placing a map figure (V1, 24 Dec 2026; claude/figure-fit-js-design-2026-12-24.md): blurs,
// resizing, turning, Lab colour, edges and connected parts. Arrays in, arrays out: no DOM, no
// network, nothing about maps. Written to give what OpenCV gives (the Python trial the fit was measured with), to a
// rounding; where it's a port of OpenCV's method, it says so.
//
// A picture is { w, h, d } with d RGBA bytes, as a canvas hands it over. A plane is a Float32Array of w × h.

const clampByte = (v) => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));

// ---- blurs (edges mirrored without repeating the edge pixel, as OpenCV's default) ----
export function gaussian(sigma, size = Math.round(sigma * 8 + 1) | 1) {
  const r = size >> 1, k = new Float64Array(r + 1);
  let sum = 0;
  for (let i = 0; i <= r; i++) { k[i] = Math.exp((-i * i) / (2 * sigma * sigma)); sum += i ? 2 * k[i] : k[i]; }
  return k.map((v) => v / sum); // the centre and one side
}
const mirror = (i, n) => { if (n === 1) return 0; const p = 2 * (n - 1); i = ((i % p) + p) % p; return i < n ? i : p - i; };

export function blur(src, w, h, sigma) {
  const k = gaussian(sigma), r = k.length - 1, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const line = new Float32Array(w + 2 * r), acc = new Float64Array(w);
  // adds the pixels `d` before and after, weighted, for four distances at a time (so the running sum is read a quarter as often)
  const sides = (a, before, after) => {
    let i = 1;
    for (; i + 3 <= r; i += 4) {
      const p = before(i), q = after(i), p1 = before(i + 1), q1 = after(i + 1), p2 = before(i + 2), q2 = after(i + 2), p3 = before(i + 3), q3 = after(i + 3), c = k[i], c1 = k[i + 1], c2 = k[i + 2], c3 = k[i + 3];
      for (let x = 0; x < w; x++) acc[x] += c * (a[p + x] + a[q + x]) + c1 * (a[p1 + x] + a[q1 + x]) + c2 * (a[p2 + x] + a[q2 + x]) + c3 * (a[p3 + x] + a[q3 + x]);
    }
    for (; i <= r; i++) { const p = before(i), q = after(i), c = k[i]; for (let x = 0; x < w; x++) acc[x] += c * (a[p + x] + a[q + x]); }
  };
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) { line[x + r] = src[o + x]; acc[x] = k[0] * src[o + x]; }
    for (let i = 1; i <= r; i++) { line[r - i] = src[o + mirror(-i, w)]; line[r + w - 1 + i] = src[o + mirror(w - 1 + i, w)]; }
    sides(line, (i) => r - i, (i) => r + i);
    for (let x = 0; x < w; x++) tmp[o + x] = acc[x];
  }
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) acc[x] = k[0] * tmp[o + x];
    sides(tmp, (i) => mirror(y - i, h) * w, (i) => mirror(y + i, h) * w);
    for (let x = 0; x < w; x++) out[o + x] = acc[x];
  }
  return out;
}

// The mean over a square of side k (odd).
export function boxMean(src, w, h, k) {
  const r = k >> 1, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[o + mirror(i, w)];
    for (let x = 0; x < w; x++) { tmp[o + x] = s / k; s += src[o + mirror(x + r + 1, w)] - src[o + mirror(x - r, w)]; }
  }
  const s = new Float64Array(w);
  for (let i = -r; i <= r; i++) { const a = mirror(i, h) * w; for (let x = 0; x < w; x++) s[x] += tmp[a + x]; }
  for (let y = 0; y < h; y++) {
    const a = mirror(y + r + 1, h) * w, b = mirror(y - r, h) * w, o = y * w;
    for (let x = 0; x < w; x++) { out[o + x] = s[x] / k; s[x] += tmp[a + x] - tmp[b + x]; }
  }
  return out;
}

// ---- resizing and turning ----
// Shrinks by averaging what each new pixel covers.
export function shrink(im, f) {
  if (f >= 1) return im;
  const { w, h, d } = im, W = Math.round(w * f), H = Math.round(h * f), s = 1 / f;
  const table = (n, N) => Array.from({ length: N }, (_, i) => {
    const a = i * s, b = Math.min(a + s, n), cell = Math.min(s, n - a), out = [];
    for (let j = Math.floor(a); j < b - 1e-9 && j < n; j++) out.push([j, (Math.min(j + 1, b) - Math.max(j, a)) / cell]);
    return out;
  });
  const tx = table(w, W), ty = table(h, H), out = new Uint8ClampedArray(W * H * 4), row = new Float64Array(W * 3);
  const from = new Int32Array(W + 1), ix = [], wx = [];
  tx.forEach((t, i) => { from[i] = ix.length; for (const [j, v] of t) { ix.push(j * 4); wx.push(v); } });
  from[W] = ix.length;
  const IX = Int32Array.from(ix), WX = Float64Array.from(wx);
  for (let y = 0; y < H; y++) {
    row.fill(0);
    for (const [j, v] of ty[y]) {
      const o = j * w * 4;
      for (let x = 0; x < W; x++) {
        let r = 0, g = 0, b = 0;
        for (let t = from[x]; t < from[x + 1]; t++) { const p = o + IX[t], q = WX[t]; r += q * d[p]; g += q * d[p + 1]; b += q * d[p + 2]; }
        row[x * 3] += v * r; row[x * 3 + 1] += v * g; row[x * 3 + 2] += v * b;
      }
    }
    for (let x = 0; x < W; x++) { const p = (y * W + x) * 4; out[p] = clampByte(row[x * 3]); out[p + 1] = clampByte(row[x * 3 + 1]); out[p + 2] = clampByte(row[x * 3 + 2]); out[p + 3] = 255; }
  }
  return { w: W, h: H, d: out };
}

const cubic = (t, o) => { // OpenCV's bicubic weights (A = -0.75) for the four pixels round a position
  const A = -0.75, u = t + 1, v = 1 - t;
  o[0] = ((A * u - 5 * A) * u + 8 * A) * u - 4 * A;
  o[1] = ((A + 2) * t - (A + 3)) * t * t + 1;
  o[2] = ((A + 2) * v - (A + 3)) * v * v + 1;
  o[3] = 1 - o[0] - o[1] - o[2];
};
// Resamples with bicubic weights. at(x, y, out) says where in the source a new pixel comes from. Outside the source is
// white, or the edge pixel carried on (replicate).
export function resample(im, W, H, at, replicate = false) {
  const { w, h, d } = im, out = new Uint8ClampedArray(W * H * 4), a = new Float64Array(4), b = new Float64Array(4), q = [0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    at(x, y, q);
    const fx = Math.floor(q[0]), fy = Math.floor(q[1]);
    let r = 0, g = 0, l = 0;
    cubic(q[0] - fx, a); cubic(q[1] - fy, b);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      let X = fx - 1 + i, Y = fy - 1 + j;
      const k = a[i] * b[j];
      if (replicate) { X = X < 0 ? 0 : X >= w ? w - 1 : X; Y = Y < 0 ? 0 : Y >= h ? h - 1 : Y; }
      else if (X < 0 || Y < 0 || X >= w || Y >= h) { r += k * 255; g += k * 255; l += k * 255; continue; }
      const p = (Y * w + X) * 4;
      r += k * d[p]; g += k * d[p + 1]; l += k * d[p + 2];
    }
    const p = (y * W + x) * 4;
    out[p] = clampByte(r); out[p + 1] = clampByte(g); out[p + 2] = clampByte(l); out[p + 3] = 255;
  }
  return { w: W, h: H, d: out };
}
export const twice = (im) => resample(im, im.w * 2, im.h * 2, (x, y, q) => { q[0] = (x + 0.5) / 2 - 0.5; q[1] = (y + 0.5) / 2 - 0.5; }, true);

// ---- colour ----
export function grey({ w, h, d }) {
  const g = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = Math.round(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]);
  return g;
}
// CIE Lab (D65) of a window of the picture, as OpenCV's 8-bit Lab: L × 255/100, a + 128, b + 128, whole numbers.
export const LINEAR = Float64Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); // a byte of a colour, as light
export function lab({ w, d }, [x0, y0, x1, y1]) {
  const W = x1 - x0, H = y1 - y0, out = [0, 1, 2].map(() => new Float32Array(W * H));
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  let last = -1, L = 0, A = 0, B = 0; // a map's neighbouring pixels are mostly the same colour
  for (let y = 0, i = 0; y < H; y++) for (let x = 0, p = ((y0 + y) * w + x0) * 4; x < W; x++, i++, p += 4) {
    const key = (d[p] << 16) | (d[p + 1] << 8) | d[p + 2];
    if (key !== last) {
      last = key;
      const r = LINEAR[d[p]], g = LINEAR[d[p + 1]], b = LINEAR[d[p + 2]];
      const X = f((0.412453 * r + 0.35758 * g + 0.180423 * b) / 0.950456), yy = 0.212671 * r + 0.71516 * g + 0.072169 * b, Y = f(yy), Z = f((0.019334 * r + 0.119193 * g + 0.950227 * b) / 1.088754);
      L = clampByte((yy > 0.008856 ? 116 * Y - 16 : 903.3 * yy) * 2.55); A = clampByte(500 * (X - Y) + 128); B = clampByte(200 * (Y - Z) + 128);
    }
    out[0][i] = L; out[1][i] = A; out[2][i] = B;
  }
  return out;
}

// The same colours by OpenCV's own whole-number method, exact to it (lab() above is one out in about one pixel in eight), as
// three planes of bytes for the whole picture: for reading a line's colour (js/figuretrace.js), where a limit of one either
// way can change what's read. lab() stays as it is: the figure's fit and its refusal rule were scored with it.
let tables = null;
export function labBytes({ w, h, d }) {
  const half = (v) => { const f = Math.floor(v); return v - f > 0.5 || (v - f === 0.5 && f % 2) ? f + 1 : f; };
  tables ||= {
    light: Int32Array.from(LINEAR, (v) => half(2040 * v)),
    root: Int32Array.from({ length: 3072 }, (_, i) => { const x = i / 2040; return half(32768 * (x < 0.008856 ? x * 7.787 + 16 / 116 : Math.cbrt(x))); }),
    mix: [[0.412453 / 0.950456, 0.35758 / 0.950456, 0.180423 / 0.950456], [0.212671, 0.71516, 0.072169], [0.019334 / 1.088754, 0.119193 / 1.088754, 0.950227 / 1.088754]].map((r) => r.map((v) => half(4096 * v))),
  };
  const { light, root, mix: [X, Y, Z] } = tables, n = w * h, out = [0, 1, 2].map(() => new Uint8Array(n)), byte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v), to = (m, r, g, b) => root[(m[0] * r + m[1] * g + m[2] * b + 2048) >> 12];
  let last = -1, L = 0, A = 0, B = 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const key = (d[p] << 16) | (d[p + 1] << 8) | d[p + 2];
    if (key !== last) {
      last = key;
      const r = light[d[p]], g = light[d[p + 1]], b = light[d[p + 2]], x = to(X, r, g, b), y = to(Y, r, g, b), z = to(Z, r, g, b);
      L = byte(Math.floor((296 * y - 1336934 + 16384) / 32768)); A = byte(Math.floor((500 * (x - y) + 4194304 + 16384) / 32768)); B = byte(Math.floor((200 * (y - z) + 4194304 + 16384) / 32768));
    }
    out[0][i] = L; out[1][i] = A; out[2][i] = B;
  }
  return out;
}

// ---- yes/no pictures (Uint8Array of 0 and 1) ----
// Along each row: spread (dilate) or wear away (erode) by a run of k pixels; the window is OpenCV's, so an even k shifts
// by one, as there. Off the picture counts as nothing for a spread and as filled for a wear.
function alongRows(m, w, h, k, wear) {
  const out = new Uint8Array(w * h), a = k >> 1, sum = new Int32Array(w + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) sum[x + 1] = sum[x] + m[o + x];
    for (let x = 0; x < w; x++) {
      const lo = Math.max(0, x - a), hi = Math.min(w, x - a + k), n = sum[hi] - sum[lo];
      out[o + x] = wear ? (n === hi - lo ? 1 : 0) : n > 0 ? 1 : 0;
    }
  }
  return out;
}
export const spreadRows = (m, w, h, k) => alongRows(m, w, h, k, false);
export const closeRows = (m, w, h, k) => alongRows(alongRows(m, w, h, k, false), w, h, k, true);
export const openRows = (m, w, h, k) => alongRows(alongRows(m, w, h, k, true), w, h, k, false);
export function flip(m, w, h) { // rows to columns
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + y] = m[y * w + x];
  return out;
}
// Connected parts, corners counting as touching: [{ x, y, w, h, n }], n the pixels in it.
export function partsOf(m, w, h) {
  const seen = new Uint8Array(w * h), out = [], stack = new Int32Array(w * h);
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    out.push(fill(m, w, 0, 0, w, h, s % w, (s / w) | 0, seen, stack));
  }
  return out;
}
// The part a pixel belongs to, inside a window of the picture. seen is marked as it goes.
export function fill(m, w, x0, y0, x1, y1, sx, sy, seen, stack) {
  let top = 0, n = 0, ax = sx, bx = sx, ay = sy, by = sy;
  stack[top++] = sy * w + sx; seen[sy * w + sx] = 1;
  while (top) {
    const p = stack[--top], x = p % w, y = (p / w) | 0;
    n++;
    if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y;
    for (let j = Math.max(y0, y - 1); j <= y + 1 && j < y1; j++) for (let i = Math.max(x0, x - 1); i <= x + 1 && i < x1; i++) {
      const q = j * w + i;
      if (m[q] && !seen[q]) { seen[q] = 1; stack[top++] = q; }
    }
  }
  return { x: ax, y: ay, w: bx - ax + 1, h: by - ay + 1, n };
}

// ---- edges and straight lines (ports of OpenCV's Canny and probabilistic Hough transform) ----
export function canny(g, w, h, low, high) {
  const dx = new Int16Array(w * h), dy = new Int16Array(w * h), mag = new Int32Array((w + 2) * (h + 2)), W = w + 2;
  for (let y = 0; y < h; y++) {
    const u = Math.max(0, y - 1) * w, c = y * w, b = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const l = Math.max(0, x - 1), r = Math.min(w - 1, x + 1);
      const X = g[u + r] - g[u + l] + 2 * (g[c + r] - g[c + l]) + g[b + r] - g[b + l], Y = g[b + l] + 2 * g[b + x] + g[b + r] - g[u + l] - 2 * g[u + x] - g[u + r];
      dx[c + x] = X; dy[c + x] = Y; mag[(y + 1) * W + x + 1] = Math.abs(X) + Math.abs(Y);
    }
  }
  const out = new Uint8Array(w * h), stack = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y + 1) * W + x + 1, m = mag[p], i = y * w + x;
    if (m <= low) continue;
    const xs = dx[i], ys = dy[i], ax = Math.abs(xs), ay = Math.abs(ys) * 32768, t = ax * 13573;
    let keep;
    if (ay < t) keep = m > mag[p - 1] && m >= mag[p + 1];
    else if (ay > t + ax * 65536) keep = m > mag[p - W] && m >= mag[p + W];
    else { const s = (xs ^ ys) < 0 ? -1 : 1; keep = m > mag[p - W - s] && m > mag[p + W + s]; }
    if (!keep) continue;
    if (m > high) { out[i] = 2; stack.push(i); } else out[i] = 1;
  }
  while (stack.length) {
    const p = stack.pop(), x = p % w, y = (p / w) | 0;
    for (let j = Math.max(0, y - 1); j <= y + 1 && j < h; j++) for (let i = Math.max(0, x - 1); i <= x + 1 && i < w; i++) if (out[j * w + i] === 1) { out[j * w + i] = 2; stack.push(j * w + i); }
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i] === 2 ? 1 : 0;
  return out;
}
// Straight lines in an edge picture: [x0, y0, x1, y1]. angles: how many steps in half a turn. The order points are taken
// in is OpenCV's own generator with its fixed seed, so the same picture gives the same lines. within: only
// lines this many degrees from level or upright are looked for, which is all a page's tilt needs and a sixth of the work.
export function houghLines(edge, w, h, steps, threshold, minLength, maxGap, within = 45) {
  const turns = Array.from({ length: steps }, (_, n) => n).filter((n) => { const d = (n * 180) / steps; return Math.min(d, Math.abs(d - 90), 180 - d) <= within; }), angles = turns.length;
  const nr = 2 * (w + h) + 1, mid = (nr - 1) / 2, votes = new Int32Array(nr * angles), mask = Uint8Array.from(edge), pts = [];
  const co = new Float32Array(angles), si = new Float32Array(angles);
  turns.forEach((t, n) => { co[n] = Math.cos((t * Math.PI) / steps); si[n] = Math.sin((t * Math.PI) / steps); });
  for (let i = 0; i < edge.length; i++) if (edge[i]) pts.push(i);
  let lo = 0xffffffff, hi = 0xffffffff;
  const next = () => { // state = low × 4164903690 + high, in 64 bits
    const M = 4164903690, a = lo & 0xffff, b = lo >>> 16, p = a * M, q = b * M + Math.floor(p / 65536), low = (q % 65536) * 65536 + (p % 65536) + hi;
    hi = (Math.floor(q / 65536) + Math.floor(low / 4294967296)) >>> 0; lo = low >>> 0;
    return lo;
  };
  const out = [], end = [[0, 0], [0, 0]];
  for (let count = pts.length; count > 0; count--) {
    const at = next() % count, p = pts[at], px = p % w, py = (p / w) | 0;
    pts[at] = pts[count - 1];
    if (!mask[p]) continue;
    let best = threshold - 1, bn = 0;
    for (let n = 0; n < angles; n++) { const v = ++votes[((px * co[n] + py * si[n] + mid + 0.5) | 0) * angles + n]; if (v > best) { best = v; bn = n; } }
    if (best < threshold) continue;
    const a = -si[bn], b = co[bn], flat = Math.abs(a) > Math.abs(b);
    const sx = flat ? Math.sign(a) : a / Math.abs(b), sy = flat ? b / Math.abs(a) : b > 0 ? 1 : -1;
    const walk = (k, f) => { for (let t = 0; ; t++) { const s = k ? -t : t, x = Math.floor(px + s * sx + (flat ? 0 : 0.5)), y = Math.floor(py + s * sy + (flat ? 0.5 : 0)); if (x < 0 || y < 0 || x >= w || y >= h || f(x, y)) break; } };
    for (const k of [0, 1]) { let gap = 0; walk(k, (x, y) => { if (mask[y * w + x]) { gap = 0; end[k][0] = x; end[k][1] = y; return false; } return ++gap > maxGap; }); }
    const good = Math.abs(end[1][0] - end[0][0]) >= minLength || Math.abs(end[1][1] - end[0][1]) >= minLength;
    for (const k of [0, 1]) walk(k, (x, y) => {
      const i = y * w + x;
      if (mask[i]) { if (good) for (let n = 0; n < angles; n++) votes[((x * co[n] + y * si[n] + mid + 0.5) | 0) * angles + n]--; mask[i] = 0; }
      return x === end[k][0] && y === end[k][1];
    });
    if (good) out.push([...end[0], ...end[1]]);
  }
  return out;
}

// ---- drawing lines: soft-edged and one pixel wide, with the weights OpenCV's anti-aliased lines use ----
const SOFT = [168, 177, 185, 194, 202, 210, 218, 224, 231, 236, 241, 246, 249, 252, 254, 254, 254, 254, 252, 249, 246, 241, 236, 231, 224, 218, 210, 202, 194, 185, 177, 168,
  158, 149, 140, 131, 122, 114, 105, 97, 89, 82, 75, 68, 62, 56, 50, 45, 40, 36, 32, 28, 25, 22, 19, 16, 14, 12, 11, 9, 8, 7, 5, 5];
export function drawLine(R, N, x0, y0, x1, y1) {
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  if (steep) { [x0, y0] = [y0, x0]; [x1, y1] = [y1, x1]; }
  if (x0 > x1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
  if (x1 < -1 || x0 > N || Math.max(y0, y1) < -2 || Math.min(y0, y1) > N + 1) return;
  const g = x1 > x0 ? (y1 - y0) / (x1 - x0) : 0, corr = Math.min(1, Math.SQRT1_2 * Math.sqrt(1 + g * g)) / 255;
  const a = Math.max(0, Math.floor(x0 + 0.5)), b = Math.min(N - 1, Math.floor(x1 + 0.5));
  for (let x = a; x <= b; x++) {
    const v = y0 + (x - x0) * g + 0.5, i = Math.floor(v), t = Math.min(31, Math.floor((v - i) * 32));
    const end = Math.min(1, x + 0.5 - x0) * Math.min(1, x1 - x + 0.5), k = corr * Math.max(0, Math.min(1, end)); // part of a pixel at each end
    for (let j = -1; j <= 1; j++) {
      const y = i + j;
      if (y < 0 || y >= N) continue;
      const c = k * (j === 0 ? SOFT[t] : j < 0 ? SOFT[t + 32] : SOFT[63 - t]), p = steep ? x * N + y : y * N + x;
      R[p] += (1 - R[p]) * c;
    }
  }
}

// A picture a whole number of times bigger, by OpenCV's resize with INTER_LINEAR, to the last bit: its fixed-point weights and its
// two roundings (the outline's tracer reads thin lines from this, and must read what its Python does).
export function enlarge({ w, h, d }, s) {
  const W = w * s, H = h * s, clamp = (v, n) => Math.max(0, Math.min(n - 1, v)); // at an edge both ends are the edge's own pixel, weighed as usual
  const at = (n, N) => Array.from({ length: N }, (_, i) => { const f = (i + 0.5) / s - 0.5, j = Math.floor(f), b = Math.round((f - j) * 2048); return [clamp(j, n), clamp(j + 1, n), 2048 - b, b]; }), X = at(w, W), Y = at(h, H), out = new Uint8ClampedArray(W * H * 4), rows = new Map(), x0 = Int32Array.from(X, (v) => v[0] * 4), x1 = Int32Array.from(X, (v) => v[1] * 4), a = Int32Array.from(X, (v) => v[2]), b = Int32Array.from(X, (v) => v[3]);
  const row = (y) => { // one row stretched sideways, kept while the rows below still need it
    let r = rows.get(y);
    if (!r) { r = new Int32Array(W * 3); const o = y * w * 4; for (let x = 0, q = 0; x < W; x++) for (let c = 0; c < 3; c++) r[q++] = d[o + x0[x] + c] * a[x] + d[o + x1[x] + c] * b[x]; rows.set(y, r); if (rows.size > 3) rows.delete(rows.keys().next().value); }
    return r;
  };
  for (let y = 0, o = 0; y < H; y++) {
    const [j, k, c, e] = Y[y], p = row(j), q = row(k);
    for (let x = 0, i = 0; x < W; x++, o += 4) { for (let n = 0; n < 3; n++, i++) out[o + n] = (((c * (p[i] >> 4)) >> 16) + ((e * (q[i] >> 4)) >> 16) + 2) >> 2; out[o + 3] = 255; }
  }
  return { w: W, h: H, d: out };
}
