// The heavy arithmetic behind js/figurematch.js (V1 step 4, 24 Dec 2026): the two pictures of a map that are matched, their
// blurs, and the rough search, which slides the figure over OpenStreetMap's lines at every scale and rotation by the
// Fourier transform. Our own, no library, not even C's: the tables that need sines and exponentials are filled in by
// js/figurefast.js, which also says what goes where in memory.
// Built by scripts/wasm/build.sh to js/figuresearch.wasm; both are kept in the repo, and test/figurefast.test.mjs checks
// that the one was made from the other.
//
// The method and its numbers are the search the refusal rule was fixed on. What differs from the plain way of writing it:
// the ground is cut into tiles, so that each transform fits in the processor's cache; and the spread of the ground under
// the figure is worked out once a scale, since turning the figure doesn't change it.
#include <stdint.h>
#include <wasm_simd128.h>
typedef float f32; typedef double f64; typedef v128_t V;
#define OUT(name) __attribute__((export_name(name)))
#define L 16 // sequences transformed side by side
#define LD(p) wasm_v128_load(p)
#define ST(p, v) wasm_v128_store(p, v)
#define ADD wasm_f32x4_add
#define SUB wasm_f32x4_sub
#define MUL wasm_f32x4_mul
#define K1 wasm_f32x4_splat

// ---- memory: handed out in order, taken back by going back to a mark ----
extern unsigned char __heap_base;
static uint32_t top = 0;
OUT("mark") uint32_t mark(void) { if (!top) top = ((uint32_t)&__heap_base + 63) & ~63u; return top; }
OUT("release") void release(uint32_t to) { top = to; }
OUT("alloc") void *alloc(uint32_t bytes) {
  uint32_t p = mark(), end = p + ((bytes + 63) & ~63u), have = __builtin_wasm_memory_size(0) << 16;
  if (end < p) return 0;
  if (end > have && __builtin_wasm_memory_grow(0, (end - have + 65535) >> 16) == (unsigned long)-1) return 0;
  top = end;
  return (void *)p;
}
static void zero(f32 *a, uint32_t n) { __builtin_memset(a, 0, n * 4); }

// ---- blur: k holds the weights, the middle one and then one side; edges mirrored without repeating the edge pixel ----
static int mirror(int i, int n) { if (n == 1) return 0; int p = 2 * (n - 1); i = ((i % p) + p) % p; return i < n ? i : p - i; }
static void weigh(const f32 **before, const f32 **after, const f32 *mid, const f32 *k, int r, int w, f32 *out) {
  int x = 0;
  for (; x + 8 <= w; x += 8) {
    V c = K1(k[0]), a = MUL(c, LD(mid + x)), b = MUL(c, LD(mid + x + 4));
    for (int i = 1; i <= r; i++) {
      const f32 *p = before[i] + x, *q = after[i] + x; c = K1(k[i]);
      a = ADD(a, MUL(c, ADD(LD(p), LD(q)))); b = ADD(b, MUL(c, ADD(LD(p + 4), LD(q + 4))));
    }
    ST(out + x, a); ST(out + x + 4, b);
  }
  for (; x < w; x++) { f32 a = k[0] * mid[x]; for (int i = 1; i <= r; i++) a += k[i] * (before[i][x] + after[i][x]); out[x] = a; }
}
// One row of the blur: down the columns first, into `line`, then along it. line: w + 2r + 8.
static void blurRow(const f32 *src, int w, int h, int y, const f32 *k, int r, f32 *line, f32 *out) {
  const f32 *p[2048], *q[2048];
  for (int i = 1; i <= r; i++) { p[i] = src + (uint32_t)mirror(y - i, h) * w; q[i] = src + (uint32_t)mirror(y + i, h) * w; }
  weigh(p, q, src + (uint32_t)y * w, k, r, w, line + r);
  for (int i = 1; i <= r; i++) { line[r - i] = line[r + mirror(-i, w)]; line[r + w - 1 + i] = line[r + mirror(w - 1 + i, w)]; p[i] = line + r - i; q[i] = line + r + i; }
  weigh(p, q, line + r, k, r, w, out);
}
OUT("blur") void blur(const f32 *src, f32 *out, int w, int h, const f32 *k, int r, f32 *line) { for (int y = 0; y < h; y++) blurRow(src, w, h, y, k, r, line, out + (uint32_t)y * w); }

// ---- the two pictures of a map ----
static f64 root3(f64 x) { // the cube root, for 0.008 < x < 1.1
  union { f64 f; uint64_t i; } u = { x }; u.i = u.i / 3 + 0x2A9F7893782DA1CEull;
  f64 t = u.f; for (int i = 0; i < 4; i++) t = (2 * t + x / (t * t)) / 3;
  return t;
}
static f64 bend(f64 t) { return t > 0.008856 ? root3(t) : 7.787 * t + 16.0 / 116; }
static uint8_t byte(f64 v) { return v <= 0 ? 0 : v >= 255 ? 255 : (uint8_t)(v + 0.5); }
// CIE Lab as js/pixels.js `lab`: whole numbers, three planes one after another. lin: what each byte of a colour stands for.
OUT("lab") void lab(const uint8_t *d, uint32_t n, const f64 *lin, uint8_t *out) {
  uint32_t last = 0xffffffff; uint8_t A[3] = { 0, 0, 0 };
  for (uint32_t i = 0; i < n; i++, d += 4) {
    uint32_t key = (uint32_t)d[0] << 16 | d[1] << 8 | d[2];
    if (key != last) { // a map's neighbouring pixels are mostly the same colour
      last = key;
      f64 r = lin[d[0]], g = lin[d[1]], b = lin[d[2]], yy = 0.212671 * r + 0.71516 * g + 0.072169 * b;
      f64 X = bend((0.412453 * r + 0.35758 * g + 0.180423 * b) / 0.950456), Y = bend(yy), Z = bend((0.019334 * r + 0.119193 * g + 0.950227 * b) / 1.088754);
      A[0] = byte((yy > 0.008856 ? 116 * Y - 16 : 903.3 * yy) * 2.55); A[1] = byte(500 * (X - Y) + 128); A[2] = byte(200 * (Y - Z) + 128);
    }
    out[i] = A[0]; out[n + i] = A[1]; out[2 * n + i] = A[2];
  }
}
OUT("widen") void widen(const uint8_t *a, f32 *out, uint32_t n) { for (uint32_t i = 0; i < n; i++) out[i] = a[i]; }
// Adds the square of how far each pixel is from its surroundings, blurred by k. line: w + 2r + 8, and w more.
OUT("away") void away(const f32 *src, int w, int h, const f32 *k, int r, f32 *line, f32 *sum) {
  f32 *b = line + w + 2 * r + 8;
  for (int y = 0; y < h; y++) { blurRow(src, w, h, y, k, r, line, b); const f32 *s = src + (uint32_t)y * w; f32 *o = sum + (uint32_t)y * w; for (int x = 0; x < w; x++) { f32 v = s[x] - b[x]; o[x] += v * v; } }
}
// Adds the square of the slope (Sobel's) of the picture blurred by k. line: w + 2r + 8, and 3w more.
OUT("slope") void slope(const f32 *src, int w, int h, const f32 *k, int r, f32 *line, f32 *sum) {
  f32 *b = line + w + 2 * r + 8, *row[3] = { b, b + w, b + 2 * w }; // the blurred rows y - 1, y, y + 1
  blurRow(src, w, h, mirror(1, h), k, r, line, row[0]); blurRow(src, w, h, 0, k, r, line, row[1]);
  for (int y = 0; y < h; y++) {
    blurRow(src, w, h, mirror(y + 1, h), k, r, line, row[2]);
    const f32 *u = row[0], *o = row[1], *q = row[2]; f32 *z = sum + (uint32_t)y * w;
    #define SLOPE(l, x, r) do { f32 gx = u[r] - u[l] + 2 * (o[r] - o[l]) + q[r] - q[l], gy = q[l] + 2 * q[x] + q[r] - u[l] - 2 * u[x] - u[r]; z[x] += gx * gx + gy * gy; } while (0)
    SLOPE(mirror(-1, w), 0, mirror(1, w));
    for (int x = 1; x < w - 1; x++) SLOPE(x - 1, x, x + 1);
    if (w > 1) SLOPE(w - 2, w - 1, mirror(w, w));
    f32 *t = row[0]; row[0] = row[1]; row[1] = row[2]; row[2] = t;
  }
}
// The value a share p of the way up the sorted picture, between neighbours as numpy does. No sorting and no copy: positive
// numbers sort as their bits do, so it counts by the top half of the bits, then by the bottom half. count: 65,536 of room.
OUT("percentile") f64 percentile(const f32 *a, uint32_t n, f64 p, uint32_t *count) {
  const uint32_t *v = (const uint32_t *)a; f64 at = p * (n - 1); uint32_t k = (uint32_t)at, hi = 0, lo = 0, before = 0;
  __builtin_memset(count, 0, 65536 * 4);
  for (uint32_t i = 0; i < n; i++) count[v[i] >> 16]++;
  while (before + count[hi] <= k) before += count[hi++];
  __builtin_memset(count, 0, 65536 * 4);
  for (uint32_t i = 0; i < n; i++) if (v[i] >> 16 == hi) count[v[i] & 65535]++;
  while (before + count[lo] <= k) before += count[lo++];
  union { uint32_t i; f32 f; } got = { hi << 16 | lo };
  if (at == k || k + 1 >= n || k + 1 < before + count[lo]) return got.f;
  f32 next = __builtin_inff();
  for (uint32_t i = 0; i < n; i++) if (a[i] > got.f && a[i] < next) next = a[i];
  return got.f + (at - k) * ((f64)next - got.f);
}
// The picture's square root, clipped at `top` and set against 1, over its average in a square of side k (odd) and a little
// more: so a line on its own counts for more than one among many. In place. sum: w; rows: w × the lesser of h and k + 2.
OUT("level") void level(f32 *a, int w, int h, f64 top, int k, f64 clutter, f64 *sum, f32 *rows) {
  uint32_t all = (uint32_t)w * h; int r = k >> 1, keep = h < k + 2 ? h : k + 2, have = 0;
  for (uint32_t i = 0; i < all; i++) a[i] = (f32)((a[i] < top ? a[i] : top) / top);
  // each row's own running average, made when first wanted and kept while the square still covers it
  #define ROW(i) (rows + (uint32_t)((i) % keep) * w)
  #define UPTO(i) for (; have <= (i) && have < h; have++) { \
    const f32 *s = a + (uint32_t)have * w; f32 *t = ROW(have); f64 v = 0; \
    for (int j = -r; j <= r; j++) v += s[mirror(j, w)]; \
    for (int x = 0; x < w; x++) { t[x] = (f32)(v / k); v += (f64)s[x + r + 1 < w ? x + r + 1 : mirror(x + r + 1, w)] - s[x >= r ? x - r : mirror(x - r, w)]; } }
  UPTO(r)
  __builtin_memset(sum, 0, w * 8);
  for (int i = -r; i <= r; i++) { const f32 *t = ROW(mirror(i, h)); for (int x = 0; x < w; x++) sum[x] += t[x]; }
  for (int y = 0; y < h; y++) {
    UPTO(y + r + 1)
    const f32 *in = ROW(mirror(y + r + 1, h)), *gone = ROW(mirror(y - r, h)); f32 *o = a + (uint32_t)y * w;
    for (int x = 0; x < w; x++) { o[x] = (f32)(o[x] / ((f32)(sum[x] / k) + clutter)); sum[x] += (f64)in[x] - gone[x]; }
  }
}
OUT("roots") void roots(f32 *a, uint32_t n) { for (uint32_t i = 0; i < n; i++) a[i] = __builtin_sqrtf(a[i]); }
// The mean and spread of a window of the picture, x0 up to x1 and y0 up to y1.
OUT("meanStd") void meanStd(const f32 *a, int w, int x0, int x1, int y0, int y1, f64 *out) {
  f64 s = 0, q = 0, n = (f64)(x1 - x0) * (y1 - y0);
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) s += a[(uint32_t)y * w + x];
  s /= n;
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) { f64 v = a[(uint32_t)y * w + x] - s; q += v * v; }
  out[0] = s; out[1] = __builtin_sqrt(q / n);
}
// The pictures under the ground's points, for a fit: how many land on the map, and each picture's sum and count over them.
// to: the plane's centre, the page's middle, and the turn over the size of a pixel. xy: x then y of each. on: 1 for an area's edge.
OUT("under") void under(const f32 *line, const f32 *edge, int w, int h, const f64 *xy, const uint8_t *on, int n, const f64 *to, f64 *out) {
  f64 a = 0, b = 0; int all = 0, nb = 0;
  for (int i = 0; i < n; i++) {
    f64 u = xy[2 * i] - to[0], v = xy[2 * i + 1] - to[1], x = w / 2.0 + u * to[2] + v * to[3], y = h / 2.0 + u * to[3] - v * to[2];
    if (!(x > 2 && x < w - 3 && y > 2 && y < h - 3)) continue;
    int X = (int)x, Y = (int)y; f64 p = x - X, q = y - Y; const f32 *s = (on[i] ? edge : line) + (uint32_t)Y * w + X;
    f64 z = (s[0] * (1 - p) + s[1] * p) * (1 - q) + (s[w] * (1 - p) + s[w + 1] * p) * q;
    all++; if (on[i]) { b += z; nb++; } else a += z;
  }
  out[0] = all; out[1] = a; out[2] = all - nb; out[3] = b; out[4] = nb;
}

OUT("larger") void larger(const f32 *a, const f32 *b, f32 *out, uint32_t n) { for (uint32_t i = 0; i < n; i++) out[i] = a[i] > b[i] ? a[i] : b[i]; }

// ---- the Fourier transform: Stockham's method, L sequences side by side (element j of sequence l at a[j * L + l]) ----
// tw: cos then -sin of 2πi/n, n of each. Sizes 2^k and 3 × 2^k, 8 or more. From (ar, ai) to (zr, zi), which may be the same place; b and
// c are room to work, each both parts of n × L, small enough to stay in the cache. The way back is the same transform with
// the two parts exchanged.
#define TW(ar, ai, wr, wi, orr, oi) do { V A_ = ar, B_ = ai; ST(orr, SUB(MUL(A_, wr), MUL(B_, wi))); ST(oi, ADD(MUL(A_, wi), MUL(B_, wr))); } while (0)
static void fft(int n, const f32 *tw, const f32 *ar, const f32 *ai, f32 *b, f32 *c, f32 *zr, f32 *zi) {
  const f32 *co = tw, *si = tw + n;
  int len = n, st = 1;
  while (len > 1) {
    int r = len % 4 == 0 ? 4 : len % 2 == 0 ? 2 : 3, m = len / r, step = n / len, q = st * L;
    f32 *br = m == 1 ? zr : b, *bi = m == 1 ? zi : b + n * L;
    for (int p = 0; p < m; p++) {
      const f32 *xr = ar + p * q, *xi = ai + p * q; f32 *yr = br + p * r * q, *yi = bi + p * r * q;
      int d = m * q;
      V w1r = K1(co[p * step]), w1i = K1(si[p * step]);
      if (r == 4) {
        V w2r = K1(co[2 * p * step]), w2i = K1(si[2 * p * step]), w3r = K1(co[3 * p * step]), w3i = K1(si[3 * p * step]);
        #define BUTTERFLY4 \
          V x0 = LD(xr + k), y0 = LD(xi + k), x1 = LD(xr + d + k), y1 = LD(xi + d + k), x2 = LD(xr + 2 * d + k), y2 = LD(xi + 2 * d + k), x3 = LD(xr + 3 * d + k), y3 = LD(xi + 3 * d + k); \
          V tr = ADD(x0, x2), ti = ADD(y0, y2), ur = SUB(x0, x2), ui = SUB(y0, y2), vr = ADD(x1, x3), vi = ADD(y1, y3), wr = SUB(y1, y3), wi = SUB(x3, x1); \
          ST(yr + k, ADD(tr, vr)); ST(yi + k, ADD(ti, vi));
        if (p) for (int k = 0; k < q; k += 4) {
          BUTTERFLY4
          TW(ADD(ur, wr), ADD(ui, wi), w1r, w1i, yr + q + k, yi + q + k);
          TW(SUB(tr, vr), SUB(ti, vi), w2r, w2i, yr + 2 * q + k, yi + 2 * q + k);
          TW(SUB(ur, wr), SUB(ui, wi), w3r, w3i, yr + 3 * q + k, yi + 3 * q + k);
        } else for (int k = 0; k < q; k += 4) {
          BUTTERFLY4
          ST(yr + q + k, ADD(ur, wr)); ST(yi + q + k, ADD(ui, wi));
          ST(yr + 2 * q + k, SUB(tr, vr)); ST(yi + 2 * q + k, SUB(ti, vi));
          ST(yr + 3 * q + k, SUB(ur, wr)); ST(yi + 3 * q + k, SUB(ui, wi));
        }
      } else if (r == 2) {
        for (int k = 0; k < q; k += 4) {
          V x0 = LD(xr + k), y0 = LD(xi + k), x1 = LD(xr + d + k), y1 = LD(xi + d + k);
          ST(yr + k, ADD(x0, x1)); ST(yi + k, ADD(y0, y1));
          TW(SUB(x0, x1), SUB(y0, y1), w1r, w1i, yr + q + k, yi + q + k);
        }
      } else {
        V w2r = K1(co[2 * p * step]), w2i = K1(si[2 * p * step]), half = K1(0.5f), S = K1(0.8660254037844386f);
        for (int k = 0; k < q; k += 4) {
          V x0 = LD(xr + k), y0 = LD(xi + k), x1 = LD(xr + d + k), y1 = LD(xi + d + k), x2 = LD(xr + 2 * d + k), y2 = LD(xi + 2 * d + k);
          V tr = ADD(x1, x2), ti = ADD(y1, y2), cr = SUB(x0, MUL(tr, half)), ci = SUB(y0, MUL(ti, half)), dr = MUL(S, SUB(y1, y2)), di = MUL(S, SUB(x2, x1));
          ST(yr + k, ADD(x0, tr)); ST(yi + k, ADD(y0, ti));
          TW(ADD(cr, dr), ADD(ci, di), w1r, w1i, yr + q + k, yi + q + k);
          TW(SUB(cr, dr), SUB(ci, di), w2r, w2i, yr + 2 * q + k, yi + 2 * q + k);
        }
      }
    }
    ar = br; ai = bi;
    f32 *t = b; b = c; c = t;
    len = m; st *= r;
  }
}
OUT("fft") void fft_test(int n, const f32 *tw, const f32 *a, f32 *b, f32 *c, f32 *z) { fft(n, tw, a, a + n * L, b, c, z, z + n * L); } // for the tests

// A square of L × L turned on its side: from rows `sa` apart to rows `sb` apart.
static inline void turn(const f32 *a, int sa, f32 *b, int sb) {
  for (int i = 0; i < L; i += 4) for (int j = 0; j < L; j += 4) {
    const f32 *p = a + i * sa + j; f32 *q = b + j * sb + i;
    V r0 = LD(p), r1 = LD(p + sa), r2 = LD(p + 2 * sa), r3 = LD(p + 3 * sa);
    V t0 = wasm_i32x4_shuffle(r0, r1, 0, 4, 1, 5), t1 = wasm_i32x4_shuffle(r0, r1, 2, 6, 3, 7), t2 = wasm_i32x4_shuffle(r2, r3, 0, 4, 1, 5), t3 = wasm_i32x4_shuffle(r2, r3, 2, 6, 3, 7);
    ST(q, wasm_i64x2_shuffle(t0, t2, 0, 2)); ST(q + sb, wasm_i64x2_shuffle(t0, t2, 1, 3)); ST(q + 2 * sb, wasm_i64x2_shuffle(t1, t3, 0, 2)); ST(q + 3 * sb, wasm_i64x2_shuffle(t1, t3, 1, 3));
  }
}

// ---- the search ----
// Everything one search needs; js/figurefast.js fills it in, in this order (32-bit numbers and addresses).
typedef struct {
  int N;             // the ground is N × N
  int mx, my;        // a tile's transform, across and down
  int nx, ny;        // tiles across and down
  int sx, sy;        // how far apart they start
  const f32 *twx, *twy;
  f32 *R;            // the ground, N × N
  f32 *G;            // its transform, a tile after another: both parts, each mx × my
  f32 *T;            // a figure's transform: both parts, mx × my
  f32 *W;            // a tile's answer on its way back: both parts, mx × sy made up to a whole number of L
  f32 *a, *b, *c;    // room for L sequences of the longer of mx, my: a for two of both parts, b and c for one
  f32 *best; uint16_t *where; // the best score anywhere, and which try gave it
  f32 mean;          // the ground's own average
} Search;
typedef struct { const f32 *T; int tw, tt; f32 norm; int id; const f32 *spread; } Try; // a turned and shrunk figure, less its average

// A picture's transform is kept in strips L wide, each strip row by row: what the pass down the columns reads in order.
// rowsIn is the pass along the rows. rows: how many of the picture's rows aren't all nothing.
static int rowsIn(const Search *s, f32 *re, f32 *im, int rows, void (*fill)(const void *, int, f32 *, f32 *), const void *from) {
  int mx = s->mx, y = 0; f32 *ar = s->a, *ai = ar + mx * L;
  for (; y < rows; y += L) {
    zero(ar, 2 * mx * L);
    fill(from, y, ar, ai);
    fft(mx, s->twx, ar, ai, s->b, s->c, ar, ai);
    for (int x = 0; x < mx; x += L) { uint32_t o = (uint32_t)x * s->my + y * L; turn(ar + x * L, L, re + o, L); turn(ai + x * L, L, im + o, L); }
  }
  return y;
}
typedef struct { const Search *s; int x0, y0; } Tile;
static void fillGround(const void *f, int y, f32 *re, f32 *im) {
  const Tile *t = f; const Search *s = t->s; int w = s->N - t->x0 < s->mx ? s->N - t->x0 : s->mx;
  for (int l = 0; l < L && t->y0 + y + l < s->N; l++) { const f32 *r = s->R + (uint32_t)(t->y0 + y + l) * s->N + t->x0; for (int x = 0; x < w; x++) re[x * L + l] = r[x] - s->mean; } // smaller numbers, less rounding
}
static void fillPair(const void *f, int y, f32 *re, f32 *im) {
  const Try *a = f, *b = a + 1;
  for (int l = 0; l < L; l++) {
    if (a->T && y + l < a->tt) { const f32 *r = a->T + (y + l) * a->tw; for (int x = 0; x < a->tw; x++) re[x * L + l] = r[x]; }
    if (b->T && y + l < b->tt) { const f32 *r = b->T + (y + l) * b->tw; for (int x = 0; x < b->tw; x++) im[x * L + l] = -r[x]; }
  }
}
OUT("ground") void ground(const Search *s) {
  uint32_t size = (uint32_t)s->mx * s->my;
  for (int j = 0, n = 0; j < s->ny; j++) for (int i = 0; i < s->nx; i++, n++) {
    f32 *re = s->G + 2 * size * n, *im = re + size; Tile t = { s, i * s->sx, j * s->sy };
    int my = s->my, rows = rowsIn(s, re, im, s->N - t.y0 < my ? s->N - t.y0 : my, fillGround, &t);
    for (int x = 0; x < s->mx; x += L) { // then down the columns
      f32 *r = re + (uint32_t)x * my, *i = im + (uint32_t)x * my;
      zero(r + rows * L, (my - rows) * L); zero(i + rows * L, (my - rows) * L);
      fft(my, s->twy, r, i, s->b, s->c, r, i);
    }
  }
}

// One over the spread of the ground under a window tw × tt, at each place it fits; nothing where there's too little drawn
// there. sum: 2 × N of room.
OUT("spread") void spread(const f32 *R, int N, int tw, int tt, f64 mean, f64 *sum, f32 *out) {
  f64 *S = sum, *Q = sum + N, A = (f64)tw * tt; int w = N - tw + 1;
  __builtin_memset(sum, 0, 16 * N);
  for (int y = 0; y < N; y++) {
    const f32 *in = R + (uint32_t)y * N, *gone = y >= tt ? in - (uint32_t)tt * N : 0;
    for (int x = 0; x < N; x++) { f64 v = in[x], u = gone ? gone[x] : 0; S[x] += v - u; Q[x] += v * v - u * u; }
    if (y < tt - 1) continue;
    f32 *o = out + (uint32_t)(y - tt + 1) * w; f64 a = 0, q = 0;
    for (int x = 0; x < tw - 1; x++) { a += S[x]; q += Q[x]; }
    for (int x = 0; x < w; x++) {
      a += S[x + tw - 1]; q += Q[x + tw - 1];
      f64 v = q - a * a / A;
      o[x] = a / A < 0.25 * mean || v < 1e-12 ? 0 : (f32)(1 / __builtin_sqrt(v));
      a -= S[x]; q -= Q[x];
    }
  }
}

// The picture kept in cells of 32 × 32, each with one more pixel across and down so that a sample never needs two cells.
// Sampling every sixth pixel along a slope lands on a new row, so a new page of memory, every few samples; in cells it doesn't.
#define CW 36
#define CELL (CW * 33)
OUT("cells") void cells(const f32 *src, int w, int h, f32 *out) {
  int across = (w + 31) >> 5;
  for (int y = 0; y < h; y += 32) for (int x = 0; x < w; x += 32) {
    f32 *o = out + (uint32_t)((y >> 5) * across + (x >> 5)) * CELL; int n = w - x < 33 ? w - x : 33;
    for (int j = 0; j < 33 && y + j < h; j++) __builtin_memcpy(o + j * CW, src + (uint32_t)(y + j) * w + x, n * 4);
  }
}
// The picture (in cells) shrunk by k and turned `many` ways, less its average each time. turns: the cosine and sine of
// each, and room for the root of its squares' sum. All the ways are done together, a block at a time, because they read
// nearly the same pixels: one after another, each would fetch the whole picture from memory again.
OUT("shrunk") void shrunk(const f32 *src, int w, int h, f64 k, int many, f64 *turns, int tw, int tt, f32 *T) {
  int across = (w + 31) >> 5; uint32_t all = (uint32_t)tw * tt;
  V top_ = wasm_f64x2_make(w - 1.001, h - 1.001), none = wasm_f64x2_const(0, 0), one = wasm_f32x4_const(1, 1, 1, 1);
  for (int v0 = 0; v0 < tt; v0 += 24) for (int u0 = 0; u0 < tw; u0 += 24) for (int m = 0; m < many; m++) {
    f64 c = turns[3 * m], n = turns[3 * m + 1], ax = c / k, ay = -n / k, bx = n / k, by = c / k, ox = w / 2.0 - (ax * tw + ay * tt) / 2, oy = h / 2.0 - (bx * tw + by * tt) / 2;
    int v1 = v0 + 24 < tt ? v0 + 24 : tt, u1 = u0 + 24 < tw ? u0 + 24 : tw;
    for (int v = v0; v < v1; v++) {
      f32 *t = T + all * m + v * tw;
      for (int u = u0; u < u1; u++) {
        V at = wasm_f64x2_make(ax * u + ay * v + ox, bx * u + by * v + oy);
        at = wasm_f64x2_pmin(wasm_f64x2_pmax(at, none), top_);
        V cell = wasm_i32x4_trunc_sat_f64x2_zero(at), f = wasm_f32x4_demote_f64x2_zero(wasm_f64x2_sub(at, wasm_f64x2_convert_low_i32x4(cell))), g = SUB(one, f);
        int X = wasm_i32x4_extract_lane(cell, 0), Y = wasm_i32x4_extract_lane(cell, 1);
        const f32 *s = src + (uint32_t)((Y >> 5) * across + (X >> 5)) * CELL + (Y & 31) * CW + (X & 31);
        V px = wasm_v128_load64_lane(s + CW, wasm_v128_load64_zero(s), 1); // two above, two below
        V kx = wasm_i32x4_shuffle(g, f, 0, 4, 0, 4), ky = wasm_i32x4_shuffle(g, f, 1, 1, 5, 5), z = MUL(MUL(px, kx), ky);
        z = ADD(z, wasm_i32x4_shuffle(z, z, 2, 3, 0, 1)); z = ADD(z, wasm_i32x4_shuffle(z, z, 1, 0, 3, 2));
        wasm_v128_store32_lane(t + u, z, 0);
      }
    }
  }
  for (int m = 0; m < many; m++) {
    f32 *t = T + all * m; f64 sum = 0, sq = 0;
    for (uint32_t i = 0; i < all; i++) sum += t[i];
    sum /= all;
    for (uint32_t i = 0; i < all; i++) { t[i] = (f32)(t[i] - sum); sq += (f64)t[i] * t[i]; }
    turns[3 * m + 2] = __builtin_sqrt(sq);
  }
}

static void take(const Search *s, const Try *t, const f32 *row, int y, int x0, int x1) { // one row's scores, from x0 up to x1
  int w = s->N - t->tw + 1; if (!t->T || y > s->N - t->tt || !(t->norm > 0)) return;
  if (x1 > w) x1 = w;
  const f32 *d = t->spread + (uint32_t)y * w; uint32_t o = (uint32_t)(y + (t->tt >> 1)) * s->N + (t->tw >> 1);
  f32 *best = s->best + o; uint16_t *where = s->where + o; f32 k = 1 / (t->norm * ((f32)s->mx * s->my));
  V K = K1(k), most = K1(0.999f); int x = x0;
  for (; x + 4 <= x1; x += 4) {
    V r = MUL(MUL(LD(row + x - x0), K), LD(d + x)), b = LD(best + x), up = wasm_v128_and(wasm_f32x4_gt(r, b), wasm_f32x4_le(r, most));
    if (wasm_v128_any_true(up)) { ST(best + x, wasm_v128_bitselect(r, b, up)); int m = wasm_i32x4_bitmask(up); for (int i = 0; i < 4; i++) if (m >> i & 1) where[x + i] = t->id; }
  }
  for (; x < x1; x++) { f32 r = row[x - x0] * k * d[x]; if (r > best[x] && r <= 0.999f) { best[x] = r; where[x] = t->id; } }
}
// Two tries at once, one in the transform's real part and one in its imaginary; the second may be empty (T of nothing).
OUT("pair") void pair(const Search *s, const Try *t) {
  int mx = s->mx, my = s->my, N = s->N; uint32_t size = (uint32_t)mx * my;
  int tt = t[0].T ? t[0].tt : 0, low = t[0].T ? N - t[0].tt : 0;
  if (t[1].T) { if (t[1].tt > tt) tt = t[1].tt; if (N - t[1].tt > low) low = N - t[1].tt; }
  int high = (tt + L - 1) / L * L, tall = (s->sy + L - 1) / L * L; // rows of the figure, and of a tile's answer, made up to L
  uint32_t part = (uint32_t)mx * tall;
  f32 *TR = s->T, *TI = TR + size;
  rowsIn(s, TR, TI, tt, fillPair, t);
  for (int x = 0; x < mx; x += L) {
    f32 *r = TR + (uint32_t)x * my, *i = TI + (uint32_t)x * my;
    zero(r + high * L, (my - high) * L); zero(i + high * L, (my - high) * L);
    fft(my, s->twy, r, i, s->b, s->c, r, i);
  }
  for (int j = 0, n = 0; j < s->ny; j++) for (int i = 0; i < s->nx; i++, n++) {
    const f32 *G = s->G + 2 * size * n; f32 *w = s->W; int x0 = i * s->sx, y0 = j * s->sy, rows = low + 1 - y0 < s->sy ? low + 1 - y0 : s->sy;
    if (rows <= 0) continue;
    for (int x = 0; x < mx; x += L) { // the tile of ground × the figure's conjugate, and back up the columns
      const f32 *gr = G + (uint32_t)x * my, *gi = gr + size, *fr = TR + (uint32_t)x * my, *fi = fr + size; f32 *pr = s->a, *pi = pr + my * L;
      for (int k = 0; k < my * L; k += 4) {
        V a = LD(gr + k), b = LD(gi + k), c = LD(fr + k), d = LD(fi + k);
        ST(pr + k, ADD(MUL(a, c), MUL(b, d))); ST(pi + k, SUB(MUL(b, c), MUL(a, d)));
      }
      fft(my, s->twy, pi, pr, s->b, s->c, pi, pr); // parts exchanged: back
      f32 *o = w + (uint32_t)x * tall; uint32_t bytes = (uint32_t)((rows + L - 1) / L * L) * L * 4;
      __builtin_memcpy(o, pr, bytes); __builtin_memcpy(o + part, pi, bytes);
    }
    f32 *ar = s->a, *ai = ar + mx * L, *rowR = ai + mx * L, *rowI = rowR + mx * L;
    for (int y = 0; y < rows; y += L) { // back along the rows, scoring each as it's done
      for (int x = 0; x < mx; x += L) { uint32_t o = (uint32_t)x * tall + y * L; turn(w + o, L, ar + x * L, L); turn(w + part + o, L, ai + x * L, L); }
      fft(mx, s->twx, ai, ar, s->b, s->c, ai, ar);
      for (int x = 0; x < mx; x += L) { turn(ar + x * L, L, rowR + x, mx); turn(ai + x * L, L, rowI + x, mx); }
      for (int l = 0; l < L && y + l < rows; l++) { take(s, t, rowR + l * mx, y0 + y + l, x0, x0 + s->sx); take(s, t + 1, rowI + l * mx, y0 + y + l, x0, x0 + s->sx); }
    }
  }
}
