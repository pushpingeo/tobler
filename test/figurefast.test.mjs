// The C behind placing a figure (V1 step 4, 24 Dec 2026; scripts/wasm/figuresearch.c), against OpenCV's own answers, the sums it
// stands for written out plainly, and the .wasm against the source it was built from.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { newFast, tiles } from "../js/figurefast.js";
import { blur, boxMean, lab } from "../js/pixels.js";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };
const near = (a, b, tol, what = "") => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not ${b} ± ${tol}`);
const at = (f) => new URL(f, import.meta.url), F = JSON.parse(readFileSync(at("fixtures/figure-opencv.json")));
let seed = 1;
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

await test("the .wasm in js/ was built from the C beside it (run scripts/wasm/build.sh after a change)", () => {
  const sha = (f) => createHash("sha256").update(readFileSync(at(f))).digest("hex"), said = readFileSync(at("../scripts/wasm/built.sha256"), "utf8");
  for (const f of ["../scripts/wasm/figuresearch.c", "../js/figuresearch.wasm"]) assert.ok(said.includes(sha(f)), `${f} isn't the one last built`);
});

await test("blur and Lab give what OpenCV gives", async () => {
  const fast = await newFast(), src = fast.table(F.src.flat()), out = fast.room(12 * 9 * 4);
  fast.blur(src, out, 12, 9, 1.3);
  const b = fast.f32(out, 108);
  for (const [i, y] of [0, 4, 8].entries()) F.gauss13[i].forEach((v, x) => near(b[y * 12 + x], v, 0.002, `blur ${x},${y}`));
  // every colour in steps of 15: the same whole numbers as js/pixels.js, which the figure's frame is found with
  const px = []; for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) px.push(r, g, b, 255);
  const n = px.length / 4, want = lab({ w: n, d: px }, [0, 0, n, 1]), p = fast.room(n * 4), lin = fast.room(2048), o = fast.room(n * 3), { LINEAR } = await import("../js/pixels.js");
  new Uint8Array(fast.c.memory.buffer, p, n * 4).set(px); fast.f64(lin, 256).set(LINEAR); fast.c.lab(p, n, lin, o);
  const got = new Uint8Array(fast.c.memory.buffer, o, n * 3);
  want.forEach((c, k) => c.forEach((v, i) => assert.equal(got[k * n + i], v, `colour ${px.slice(4 * i, 4 * i + 3)}, part ${k}`)));
});

await test("the Fourier transform agrees with the sum it stands for, at every kind of size", async () => {
  const fast = await newFast(), L = 16;
  for (const n of [8, 12, 16, 48, 96, 128]) {
    const v = Array.from({ length: 2 * n * L }, () => rnd() - 0.5), a = fast.table(v), [b, c, z] = [0, 0, 0].map(() => fast.room(2 * n * L * 4));
    for (const to of [z, a]) { // to somewhere else, and to where it came from
      fast.f32(a, v.length).set(v); fast.c.fft(n, fast.plan(n), a, b, c, to);
      const got = fast.f32(to, v.length);
      for (const l of [0, 5, 15]) for (let k = 0; k < n; k++) {
        let x = 0, y = 0;
        for (let j = 0; j < n; j++) { const t = (-2 * Math.PI * j * k) / n, p = v[j * L + l], q = v[(n + j) * L + l]; x += p * Math.cos(t) - q * Math.sin(t); y += p * Math.sin(t) + q * Math.cos(t); }
        near(got[k * L + l], x, 2e-5); near(got[(n + k) * L + l], y, 2e-5);
      }
    }
  }
});

await test("the two pictures of a map are what they say: contrast and slope, clipped at nine tenths, over their surroundings", async () => {
  const W = 70, H = 50, frame = [5, 3, 65, 47], w = 60, h = 44, d = Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => (i % 4 === 3 ? 255 : (Math.floor(i / 4 / 9) % 3) * 80 + 60 * rnd()));
  const fast = await newFast(), { line, edge } = fast.channels({ w: W, h: H, d }, frame, 0.15), planes = lab({ w: W, d }, frame), m = (i, n) => (i < 0 ? -i : i >= n ? 2 * n - 2 - i : i);
  const settle = (a) => { a = a.map(Math.sqrt); const s = Float32Array.from(a).sort(), k = 0.9 * (s.length - 1), t = s[Math.floor(k)] + (k % 1) * (s[Math.ceil(k)] - s[Math.floor(k)]) + 1e-6; a = Float32Array.from(a, (v) => Math.min(v, t) / t); const b = boxMean(a, w, h, 5); return a.map((v, i) => v / (b[i] + 0.15)); };
  const A = new Float64Array(w * h), E = new Float64Array(w * h);
  for (const c of planes) {
    const wide = blur(c, w, h, 2), s = blur(c, w, h, 1), p = (x, y) => s[m(y, h) * w + m(x, w)];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = p(x + 1, y - 1) - p(x - 1, y - 1) + 2 * (p(x + 1, y) - p(x - 1, y)) + p(x + 1, y + 1) - p(x - 1, y + 1), gy = p(x - 1, y + 1) + 2 * p(x, y + 1) + p(x + 1, y + 1) - p(x - 1, y - 1) - 2 * p(x, y - 1) - p(x + 1, y - 1);
      A[y * w + x] += (c[y * w + x] - wide[y * w + x]) ** 2; E[y * w + x] += gx * gx + gy * gy;
    }
  }
  settle(A).forEach((v, i) => near(fast.f32(line, w * h)[i], v, 1e-4, `contrast at ${i}`));
  settle(E).forEach((v, i) => near(fast.f32(edge, w * h)[i], v, 1e-4, `slope at ${i}`));
});

await test("the search's best score at every place is the plain correlation's, whether the ground is cut into tiles or not", async () => {
  // a small figure slid over a ground of random lines, against every score worked out one at a time
  const w = 64, h = 48, turns = [-0.05, 0, 0.04];
  for (const N of [90, 230]) {
    const fast = await newFast(), half = N / 2, lines = Array.from({ length: 40 }, () => ({ xy: Array.from({ length: 6 }, () => (rnd() - 0.5) * N) }));
    const pic = Array.from({ length: w * h }, (_, i) => (i % 17 === 0 || Math.floor(i / w) % 13 === 0 ? 1 : 0) + 0.2 * rnd()), pictures = () => ({ line: fast.table(pic), edge: fast.table(pic.map(() => 0)) });
    const tries = [0.4, 0.5].flatMap((k) => turns.map((th) => ({ k, th, tw: Math.floor(w * k * 0.96), tt: Math.floor(h * k * 0.96) })));
    const s = fast.search({ w, h, pictures }, lines, { N, res: 1, half, width: w / 2, sizes: tries.map((t) => [t.tw, t.tt]) });
    assert.equal(s.tile.nx * s.tile.ny > 1, N === 230, `${N}: ${JSON.stringify(s.tile)}`);
    s.run(tries);
    const got = s.best(), best = got.best.slice(), where = got.where.slice();
    // the same, plainly. The ground is drawn and blurred, and the picture too, by js/pixels.js
    const { drawLine } = await import("../js/pixels.js"); let R = new Float32Array(N * N);
    for (const { xy } of lines) for (let i = 2; i < 6; i += 2) drawLine(R, N, xy[i - 2] + half, half - xy[i - 1], xy[i] + half, half - xy[i + 1]);
    R = blur(R, N, N, 1.3);
    const soft = blur(Float32Array.from(pic), w, h, 0.9), mean = R.reduce((a, b) => a + b, 0) / R.length, want = new Float32Array(N * N), id = new Int32Array(N * N);
    tries.forEach(({ k, th, tw, tt }, n) => {
      const c = Math.cos(th), z = Math.sin(th), T = [];
      for (let v = 0; v < tt; v++) for (let u = 0; u < tw; u++) {
        const p = (u - tw / 2) / k, q = (v - tt / 2) / k, x = Math.min(w - 1.001, Math.max(0, p * c - q * z + w / 2)), y = Math.min(h - 1.001, Math.max(0, p * z + q * c + h / 2)), X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y;
        T.push((soft[Y * w + X] * (1 - a) + soft[Y * w + X + 1] * a) * (1 - b) + (soft[(Y + 1) * w + X] * (1 - a) + soft[(Y + 1) * w + X + 1] * a) * b);
      }
      const mu = T.reduce((a, b) => a + b, 0) / T.length, norm = Math.sqrt(T.reduce((a, b) => a + (b - mu) ** 2, 0));
      for (let y = 0; y <= N - tt; y++) for (let x = 0; x <= N - tw; x++) {
        let r = 0, sum = 0, sq = 0;
        for (let v = 0, i = 0; v < tt; v++) for (let u = 0; u < tw; u++, i++) { const g = R[(y + v) * N + x + u]; r += g * (T[i] - mu); sum += g; sq += g * g; }
        const A = tw * tt, score = sum / A < 0.25 * mean ? 0 : r / (Math.sqrt(Math.max(1e-12, sq - (sum * sum) / A)) * norm), p = (y + (tt >> 1)) * N + x + (tw >> 1);
        if (score > want[p] && score <= 0.999) { want[p] = score; id[p] = n; }
      }
    });
    let other = 0;
    want.forEach((v, i) => { near(best[i], v, 2e-5, `${N}, place ${i}`); if (v > 0 && where[i] !== id[i]) other++; });
    assert.ok(other <= 2, `${other} places credited to another try`); // two tries can tie to a rounding
    s.done();
  }
});

await test("tiles cover every place a figure fits, and never let one wrap round", () => {
  for (const N of [300, 912, 1473, 2125, 2601]) for (const [tw, tt] of [[40, 30], [289, 229], [473, 374], [473, 700]]) {
    if (tw >= N || tt >= N) continue;
    const small = [Math.floor(tw * 0.74), Math.floor(tt * 0.74)], t = tiles(N, [small, [tw, tt]]);
    assert.ok(t.nx * t.sx >= N - small[0] + 1 && t.ny * t.sy >= N - small[1] + 1, "a place left out");
    assert.ok(t.mx >= N || t.sx - 1 + tw <= t.mx, "wraps across"); assert.ok(t.my >= N || t.sy - 1 + tt <= t.my, "wraps down");
  }
});
console.log(`${passed} tests passed`);
