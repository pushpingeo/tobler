// Places a map figure on the ground (V1, 24 Dec 2026; claude/figure-to-boundary-design-2026-12-21.md and
// claude/figure-fit-js-design-2026-12-24.md in the claude.ai project). In order: straighten the page, find the frames the
// map might be in and the scale bar, read OpenStreetMap round the starting place, search roughly over scale and rotation,
// refine the three best places, refit on random halves of the lines, and check each half of the map. js/figurerule.js then
// accepts or refuses. A site plan that rule doubts gets one second try, without its buildings. The scale is always fitted: a printed scale or bar only says where to start (a printed bar has been
// 8% out). No model, no control points, no DOM: it runs in js/figureworker.js, and in Node for scoring.
//
// Scored by tobler-skills eval/figures/runner/run.py --fit=js, against the Python it was worked out in.
import { distanceKm } from "./measure.js";
import { frames, gridLines, MAX_SIDE, scaleBar, straighten } from "./figureread.js";
import { centreOf, channels, eachHalf, refine, refitOnHalves, roughSearch, toPlane } from "./figurematch.js";
import { newFast } from "./figurefast.js";
import { kindsFor, metresAbout, readGround } from "./figureground.js";
import { decide, MOST_FAILED } from "./figurerule.js";
import { shrink } from "./pixels.js";

export const FIT_VERSION = "2 (31 Dec 2026)";
const SHEET_MM = { A4: 297, A3: 420, A2: 594, A1: 841 }; // long side; all are 1 to √2
const SITE_PLAN = 5000; // buildings are matched to this scale and larger (kindsFor): what the second try is judged at
const TOL = 0.15; // how far the printed scale may be out, either way
const INCH = 0.0254;
const range = (a, b, d) => Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + i * d);
const rad = (d) => (d * Math.PI) / 180;

// A picture at most MAX_SIDE along its long side: { im, zoom }.
export function fitted(im) { const zoom = Math.min(1, MAX_SIDE / Math.max(im.w, im.h)); return { im: shrink(im, zoom), zoom }; }

// placeFigure({ im, printed, start, near, market, pins, …}) → a record, with `fit` or `refused` (words).
//   im       { w, h, d: RGBA }, no bigger than MAX_SIDE
//   printed  only what the figure says: { scale, sheet, bar_m, dpi }. dpi is the picture's own, known for a PDF page. m_per_px: a
//            pixel's size from the bar's two ends, clicked by the person, used only where code finds no bar
//   start    [lon, lat]; near: true when it's the printed map centre (good to metres), not a place's name (a kilometre or two)
//   kinds, frame, m0, upright: for tests and scoring; the page leaves them out
//   onPicture: handed the straightened picture, for the printed grid's lines afterwards
// Pixels in the record are the straightened picture's; `turn` takes the given picture's there.
export async function placeFigure({ im, printed = {}, start, near = false, market, pins = null, read = null, kinds = null, frame = null, m0 = null, upright = false, onProgress = () => {}, onPicture = () => {} }) {
  const t0 = Date.now(), took = {}, ev = {}, lap = (k) => { const n = Date.now(); took[k] = n - lap.at; lap.at = n; };
  lap.at = t0;
  const st = upright ? { im, turn: [[1, 0, 0], [0, 1, 0]], degrees: 0 } : straighten(im), { w: W, h: H } = st.im;
  im = st.im; onPicture(im);
  const out = { version: FIT_VERSION, start, turn: st.turn, size: [W, H], evidence: ev, took_ms: took };
  const no = (why) => { out.refused = why; took.all = Date.now() - t0; return out; };
  ev.straightened_deg = st.degrees;
  lap("straighten");

  // ---- where the map is on the page, and how big a pixel is
  onProgress({ step: "reading the page", share: 0.02 });
  const cands = frame ? [frame] : frames(im), size = (r) => (r[2] - r[0]) * (r[3] - r[1]);
  lap("frames");
  const bar = printed.bar_m ? scaleBar(im, printed.bar_m) : null;
  lap("scale bar");
  let dpi = printed.dpi;
  if (!dpi && SHEET_MM[printed.sheet] && Math.abs(W / H / Math.SQRT2 - 1) < 0.06) { dpi = W / (SHEET_MM[printed.sheet] / 25.4); ev.dpi_from = "taking the picture as the whole sheet"; }
  const ratio = printed.scale && dpi ? (printed.scale * INCH) / dpi : null;
  m0 ??= bar ? bar.m_per_px : printed.m_per_px || ratio;
  if (!m0) return no("no scale could be read off the figure");
  Object.assign(ev, { scale_from: bar ? "bar" : printed.m_per_px ? "the bar's ends, clicked" : "ratio", m0, bar: bar?.box ?? null, m_bar: bar?.m_per_px ?? null, m_ratio: ratio });

  // ---- the ground: as much as the biggest frame could cover from anywhere the start might be out by
  let fr = cands.reduce((a, b) => (size(b) > size(a) ? b : a));
  const diag = Math.hypot(fr[2] - fr[0], fr[3] - fr[1]) * m0;
  const reach = near ? Math.max(150, diag * 0.25) : Math.max(diag < 2500 ? 1500 : 2500, diag * 0.75);
  kinds ||= kindsFor(printed.scale);
  onProgress({ step: "reading OpenStreetMap", share: 0.08 });
  const g = await readGround({ start, half_m: reach + (diag / 2) * (1 + TOL), kinds, market, pins, read });
  lap("OpenStreetMap");
  Object.assign(ev, { reach_m: Math.round(reach), lines: g.counts ?? null, not_in_copy: g.missing ?? [], past_copy_edge: g.past ?? [], osm: g.source ?? null });
  if (g.why) return no(g.why);
  if (!g.lines.length) return no("OpenStreetMap has no roads, water or buildings here to match the figure to");

  // ---- which frame, roughly
  onProgress({ step: "finding the map on the page", share: 0.15 });
  const fast = await newFast(); // the heavy arithmetic, with a memory of its own (js/figurefast.js)
  if (cands.length > 1) {
    let best = -1;
    ev.frames_tried = [];
    for (const r of cands) {
      const { found } = roughSearch(channels(fast, im, r), g.lines, m0, reach, range(-5, 5, 1).map((i) => Math.exp(i * 0.03)), range(-4, 4, 1).map(rad), { width: 260, most: 1500 });
      const v = found.length > 1 ? found[0].v / Math.max(found[1].v, 1e-6) : 0;
      ev.frames_tried.push([v, r]);
      if (v > best) { best = v; fr = r; }
    }
  }
  lap("choose the frame");

  // ---- the search, once, and again without buildings where that's in doubt
  const again = g.lines.some((l) => l.kind === "buildings") && g.lines.some((l) => l.kind !== "buildings"), clean = fast.c.mark();
  const first = attempt({ fast, im, fr, lines: g.lines, m0, reach, lap, tell: (step, s) => onProgress({ step, share: 0.2 + s * (again ? 0.38 : 0.78) }) });
  let use = first;
  const failed = (a) => (a.fit ? decide({ ...a.ev, spread_m: movement({ ...out, ...a.placed }, overFrame(a.placed)) }, SITE_PLAN).failed : null);
  // A plan of homes not built yet: its many new houses can fit the estate next door better than its few real roads fit the
  // ground (Cheltenham, 31 Dec). Tried on roads and water, over the whole of the biggest frame, since a block of colour on the
  // plan can be taken for the map's edge. Only for a placing that would be shown and asked about: a refused one stays refused (a
  // must-refuse case came back 1 km out as "not sure", 31 Dec). Taken only where it fails fewer of the rule's tests, and never as certain
  // (js/figurerule.js judged): the rule's limits were set on one try.
  const f1 = failed(first);
  if (again && f1?.length && f1.length <= MOST_FAILED) {
    fast.c.release(clean); // the same memory again, not twice as much
    const whole = frame || cands.reduce((a, b) => (size(b) > size(a) ? b : a));
    const second = attempt({ fast, im, fr: whole, lines: g.lines.filter((l) => l.kind !== "buildings"), m0, reach, lap: (k) => lap(`${k}, without buildings`), tell: (step, s) => onProgress({ step: `${step}, without buildings`, share: 0.6 + s * 0.38 }) });
    const f2 = failed(second), better = !!f2 && f2.length < f1.length, brief = (a, f) => ({ fit: a.fit, coarse: a.ev.coarse?.slice(0, 2), fine: a.ev.fine?.slice(0, 2), failed: f });
    ev.second_try = { left_out: "buildings", used: better, first: brief(first, f1), second: brief(second, f2) };
    if (better) use = second;
  }
  Object.assign(ev, use.ev);
  if (!use.fit) return no("nothing on the figure matches the ground here");
  Object.assign(out, use.placed);
  ev.memory_mb = Math.round(fast.c.memory.buffer.byteLength / 1e6); // the most the matching held at once (its own memory never shrinks)
  took.all = Date.now() - t0;
  onProgress({ step: "placed", share: 1 });
  return out;
}

// One go at it: slid over these lines inside this frame, the three best places refined, and the best of them checked.
// { fit, placed: { fit, frame, centre, refits }, ev }, or { ev } where nothing matches.
function attempt({ fast, im, fr, lines, m0, reach, lap, tell }) {
  const ch = channels(fast, im, fr), n = Math.round(TOL / 0.02), ev = {};
  const { found } = roughSearch(ch, lines, m0, reach, range(-n, n, 1).map((i) => Math.exp(i * 0.02)), range(-4, 4, 0.5).map(rad), { onStep: (s) => tell("matching the figure to the ground", 0.75 * s) });
  lap("rough search");
  if (!found.length) return { ev };
  ev.coarse = found.map((f) => f.v);
  tell("refining", 0.8);
  // the three best places, each refined; then the best against the next best at the same sharpness
  let fine = refine(ch, lines, found.slice(0, 3)).sort((a, b) => b.value - a.value);
  const { fit } = fine[0], w = fr[2] - fr[0];
  fine = [fine[0], ...fine.slice(1).filter((r) => Math.hypot(r.fit[2] - fit[2], r.fit[3] - fit[3]) > 0.05 * w * fit[0])]; // two that end in one place are one
  Object.assign(ev, { fine: fine.map((r) => r.value), points: fine[0].points, scale_vs_start: fit[0] / m0, rotation_deg: (fit[1] * 180) / Math.PI });
  lap("refine");
  tell("checking how steady it is", 0.9);
  const placed = { fit, frame: fr, centre: centreOf(fr), refits: refitOnHalves(ch, lines, fit) };
  lap("refit on halves");
  ev.halves = eachHalf(ch, lines, fit);
  lap("each half of the map");
  return { fit, placed, ev };
}

// ---- reading a placed figure: page positions (the straightened picture's pixels) to WGS 84 longitude and latitude
export function lonLatOf(r, pts, fit = r.fit) { const { inv } = metresAbout(r.start); return pts.map((p) => inv(toPlane(fit, p, r.centre))); }
// The other way: WGS 84 to the given picture's own pixels (the turn undone), for a click on the map.
export function pixelsOf(r, lonlats) {
  const { fwd } = metresAbout(r.start), [m, th, e, n] = r.fit, [cx, cy] = r.centre, c = Math.cos(th), s = Math.sin(th), [[a, b, p], [d, f, q]] = r.turn, det = a * f - b * d;
  return lonlats.map((ll) => { const [x, y] = fwd(ll), u = (x - e) * c + (y - n) * s, v = -(x - e) * s + (y - n) * c, X = cx + u / m - p, Y = cy - v / m - q; return [(f * X - b * Y) / det, (a * Y - d * X) / det]; });
}
export const turned = (r, pts) => pts.map(([x, y]) => r.turn.map(([a, b, c]) => a * x + b * y + c));
// How far the refits on half the lines move these points: the root mean square, in metres on the ellipsoid.
export function movement(r, pts) {
  if (!r.refits?.length) return null;
  const base = lonLatOf(r, pts);
  let s = 0;
  for (const f of r.refits) lonLatOf(r, pts, f).forEach((p, i) => { s += (distanceKm(p, base[i]) * 1000) ** 2; });
  return Math.sqrt(s / (r.refits.length * pts.length));
}
// Points spread evenly over the map's frame, n each way: what movement and the grid are judged on before there's an outline.
export function overFrame({ frame: [x0, y0, x1, y1] }, n = 8) { return range(0, n - 1, 1).flatMap((j) => range(0, n - 1, 1).map((i) => [x0 + ((x1 - x0) * i) / (n - 1), y0 + ((y1 - y0) * j) / (n - 1)])); }
export { gridLines };
