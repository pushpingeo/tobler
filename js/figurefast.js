// The heavy arithmetic of placing a figure, in WebAssembly (V1 step 4, 24 Dec 2026): loads js/figuresearch.wasm, which is
// our own C (scripts/wasm/figuresearch.c), and looks after its memory. js/figurematch.js decides what to try and what an
// answer means; this only says it to the C. Needs WebAssembly's vector instructions: Chrome and Firefox since 2021,
// Safari since 16.4 (2023). No DOM.
import { drawLine, gaussian, LINEAR } from "./pixels.js";

const CELL = 36 * 33, LANES = 16; // figuresearch.c's
const SIZES = [64, 96, 128, 192, 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096]; // the transform's: 2^k and 3 × 2^k
let module = null;
// newFast() → the C's functions with a memory of their own, for one figure; the memory goes when the figure is let go.
export async function newFast() {
  module ||= (async () => {
    const at = new URL("./figuresearch.wasm", import.meta.url);
    if (at.protocol === "file:") return WebAssembly.compile((await import("node:fs")).readFileSync(at));
    const r = await fetch(at);
    if (!r.ok) throw new Error(`the matching code didn't load (${r.status})`);
    return WebAssembly.compile(await r.arrayBuffer());
  })().catch((e) => { module = null; throw e; });
  return fastFrom((await WebAssembly.instantiate(await module, {})).exports);
}

// Memory is handed out in order and given back in order: mark() before, release(mark) after.
function fastFrom(c) {
  const f32 = (p, n) => new Float32Array(c.memory.buffer, p, n), f64 = (p, n) => new Float64Array(c.memory.buffer, p, n);
  const room = (bytes) => { const p = c.alloc(Math.ceil(bytes)) >>> 0; if (!p) throw new Error("this device doesn't have the memory to match the figure"); return p; };
  const table = (values) => { const p = room(values.length * 4); f32(p, values.length).set(values); return p; };
  const plan = (n) => table([...Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * i) / n)), ...Array.from({ length: n }, (_, i) => -Math.sin((2 * Math.PI * i) / n))]);
  const inPassing = (fn) => { const m = c.mark(), r = fn(); c.release(m); return r; };
  const weights = (sigma) => { const k = gaussian(sigma); return [table(k), k.length - 1]; };
  const blur = (from, to, w, h, sigma) => inPassing(() => { const [k, r] = weights(sigma); c.blur(from, to, w, h, k, r, room((w + 2 * r + 8) * 4)); });
  return {
    c, f32, f64, room, table, plan, blur, inPassing,
    // js/figurematch.js's two pictures of the map inside a frame, before `clutter` and all: { line, edge } (addresses).
    channels({ w: W, d }, [x0, y0, x1, y1], clutter) {
      const w = x1 - x0, h = y1 - y0, n = w * h, line = room(n * 4), edge = room(n * 4);
      f32(line, n).fill(0); f32(edge, n).fill(0);
      inPassing(() => {
        const planes = room(n * 3), one = room(n * 4);
        inPassing(() => {
          const px = room(n * 4), lin = room(256 * 8), to = new Uint8Array(c.memory.buffer, px, n * 4);
          for (let y = 0; y < h; y++) to.set(d.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x1) * 4), y * w * 4);
          f64(lin, 256).set(LINEAR); c.lab(px, n, lin, planes);
        });
        const [wide, rw] = weights(Math.max(2, w / 250)), [soft, rs] = weights(1), row = room((w + 2 * rw + 8 + 3 * w) * 4);
        for (let i = 0; i < 3; i++) { c.widen(planes + i * n, one, n); c.away(one, w, h, wide, rw, row, line); c.slope(one, w, h, soft, rs, row, edge); }
      });
      inPassing(() => {
        const k = Math.floor(w / 12) | 1, count = room(65536 * 4), sum = room(w * 8), rows = room(w * Math.min(h, k + 2) * 4);
        for (const a of [line, edge]) { c.roots(a, n); c.level(a, w, h, c.percentile(a, n, 0.9, count) + 1e-6, k, clutter, sum, rows); }
      });
      return { line, edge };
    },
    meanStd: (a, w, x0, x1, y0, y1) => inPassing(() => { const o = room(16); c.meanStd(a, w, x0, x1, y0, y1, o); return [...f64(o, 2)]; }),
    // Points of the ground, kept for asking what's under them many times over: under(line, edge, fit) → [on the map, sum over
    // the lines, how many, sum over the edges, how many].
    points(P, w, h) {
      const xy = room(P.n * 16), on = room(P.n), to = room(32), out = room(40), a = f64(xy, P.n * 2);
      for (let i = 0; i < P.n; i++) { a[2 * i] = P.x[i]; a[2 * i + 1] = P.y[i]; }
      new Uint8Array(c.memory.buffer, on, P.n).set(P.edge);
      return (line, edge, [m, th, e, n]) => { f64(to, 4).set([e, n, Math.cos(th) / m, Math.sin(th) / m]); c.under(line, edge, w, h, xy, on, P.n, to, out); return f64(out, 5); };
    },
    // The figure ready to be slid over the ground. pictures: makes js/figurematch.js's two
    // pictures, which are used up and let go before the big arrays are taken; lines: the ground's; N, res, half: its
    // size in pixels, metres a pixel, and metres from the middle to the edge; width: how wide the figure is there, in pixels;
    // sizes: the [tw, tt] of every try. Then run(jobs) tries it: [{ k, th, tw, tt }], a scale's turns together.
    search({ pictures, w, h }, lines, { N, res, half, width, sizes }) {
      const start = c.mark(), soft = room(Math.ceil(w / 32) * Math.ceil(h / 32) * CELL * 4), R = room(N * N * 4);
      inPassing(() => {
        const { line, edge } = pictures();
        c.larger(line, edge, line, w * h); blur(line, edge, w, h, Math.max(0.6, (0.45 * w) / width)); c.cells(edge, w, h, soft);
      });
      inPassing(() => {
        const at = room(N * N * 4), g = f32(at, N * N);
        g.fill(0);
        for (const { xy } of lines) for (let i = 2; i < xy.length; i += 2) drawLine(g, N, (xy[i - 2] + half) / res, (half - xy[i - 1]) / res, (xy[i] + half) / res, (half - xy[i + 1]) / res);
        blur(at, R, N, N, 1.3);
      });
      let mean = 0;
      for (const v of f32(R, N * N)) mean += v;
      mean /= N * N;
      const widest = Math.max(...sizes.map((s) => s[0])), tallest = Math.max(...sizes.map((s) => s[1])), tile = tiles(N, sizes);
      const { mx, my, nx, ny } = tile, size = mx * my * 4, G = room(2 * size * nx * ny), up = (n) => Math.ceil(n / LANES) * LANES, T = room(2 * size), W = room(2 * mx * up(tile.sy) * 4), lane = Math.max(mx, my) * LANES * 4;
      const best = room(N * N * 4), where = room(N * N * 2);
      f32(best, N * N).fill(0); new Uint16Array(c.memory.buffer, where, N * N).fill(0);
      const most = Math.max(...sizes.map((s) => sizes.filter((q) => q[0] === s[0] && q[1] === s[1]).length));
      const S = room(19 * 4), tries = room(2 * 24), sum = room(16 * N), turns = room(most * 24);
      const sheet = { from: 0, to: 0, spread: room(N * N * 4), T: room(widest * tallest * 4 * most) };
      const parts = [N, mx, my, nx, ny, tile.sx, tile.sy, plan(mx), plan(my), R, G, T, W, room(4 * lane), room(2 * lane), room(2 * lane), best, where];
      new Int32Array(c.memory.buffer, S, 18).set(parts); // after the last room(): memory that grows moves
      f32(S + 72, 1)[0] = mean;
      c.ground(S);
      // everything to be tried at job i's scale, made ready: the figure at each turn, and the ground's spread
      const ready = (jobs, i) => {
        const q = sheet, { k, tw, tt } = jobs[i];
        q.from = q.to = i;
        while (q.to < jobs.length && q.to - i < most && jobs[q.to].k === k) q.to++;
        const n = q.to - i, t = f64(turns, n * 3);
        for (let j = 0; j < n; j++) { t[3 * j] = Math.cos(jobs[i + j].th); t[3 * j + 1] = Math.sin(jobs[i + j].th); }
        c.shrunk(soft, w, h, k, n, turns, tw, tt, q.T); c.spread(R, N, tw, tt, mean, sum, q.spread);
        q.norms = Array.from({ length: n }, (_, j) => t[3 * j + 2]);
      };
      const put = (slot, jobs, i) => {
        const o = tries + slot * 24, at = new Int32Array(c.memory.buffer, o, 6);
        if (i >= sheet.to) { at.fill(0); return; }
        const { tw, tt } = jobs[i], q = sheet;
        at.set([q.T + (i - q.from) * tw * tt * 4, tw, tt, 0, i, q.spread]); f32(o + 12, 1)[0] = q.norms[i - q.from];
      };
      return {
        tile,
        // two at a time, one in the transform's real part and one in its imaginary; a scale's odd one out goes alone
        run(jobs, onStep) {
          for (let i = 0; i < jobs.length; i = sheet.to) {
            ready(jobs, i);
            for (let j = i; j < sheet.to; j += 2) { put(0, jobs, j); put(1, jobs, j + 1); c.pair(S, tries); onStep?.(Math.min(1, (j + 2) / jobs.length)); }
          }
        },
        best: () => ({ best: f32(best, N * N), where: new Uint16Array(c.memory.buffer, where, N * N) }),
        done: () => c.release(start),
      };
    },
  };
}

// How to cut the ground into tiles: the transform's size across and down that costs least, for figures of these sizes.
export function tiles(N, sizes) {
  const tw = Math.max(...sizes.map((s) => s[0])), tt = Math.max(...sizes.map((s) => s[1])), low = Math.min(...sizes.map((s) => s[0])), enough = SIZES.find((m) => m >= N), least = Math.min(...sizes.map((s) => s[1]));
  const ways = (n, most, small) => SIZES.filter((m) => m <= enough && (m >= n || m >= 1.25 * most)).map((m) => (m >= n ? { m, n: 1, s: n } : { m, n: Math.ceil((n - small + 1) / (m - most + 1)), s: m - most + 1 }));
  let best = null;
  for (const x of ways(N, tw, low)) for (const y of ways(N, tt, least)) {
    const all = x.m * y.m, lx = Math.log2(x.m), ly = Math.log2(y.m), n = x.n * y.n, cost = all * (n * (ly + 2 + (lx * Math.min(y.s, N - least + 1)) / y.m) + ly + (lx * tt) / y.m);
    if (!best || cost < best.cost) best = { cost, mx: x.m, my: y.m, nx: x.n, ny: y.n, sx: x.s, sy: y.s };
  }
  return best;
}
