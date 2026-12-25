// The site's line from a PDF's own drawing (V1, 25 Dec 2026): where the page holds the clicked line as vectors, the outline
// is those vectors and no picture is read, so it's exact. js/figuretrace.js reads the picture when this has no answer. The
// page's side of from_vectors in tobler-skills eval/figures/runner/tracer.py, held to the same outcomes.
//
// Positions are the drawn picture's pixels: a line at page x is drawn centred on pixel x·k − 0.5, so a PDF's own line is
// moved half a pixel to match. No DOM; the page comes from pdf.js.
import { along, areaOf, edgeLength, evenOdd, holds, join, network, pointIn, solid, toSegment } from "./planeshapes.js";
import { INNER, isFrame, isWide, LIMITS, wayRound } from "./figuretrace.js";
import { labBytes } from "./pixels.js";

const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const hex = (c) => (typeof c === "string" && /^#[0-9a-f]{6}/i.test(c) ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : null);
const meet = (a, b) => (!a ? b : [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);

// Every stroked path on a page: [{ n, layer, colour: [r, g, b] bytes, width, dashed, lines, clip: box or null }], in the
// picture's pixels. ops, OPS: pdf.js's operator list and names. to: the page to the picture (its viewport's transform).
export function strokesOf(ops, OPS, to) {
  const start = { ctm: to, clip: null, colour: [0, 0, 0], width: 1, dashed: false }, stack = [], layers = [], out = [], PAINT = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]), CLOSES = new Set([OPS.closeStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  let g = { ...start }, clipping = false;
  const back = () => { g = stack.pop() || g; }, dash = (a) => (a || []).some((v) => v > 0);
  ops.fnArray.forEach((f, n) => {
    const a = ops.argsArray[n];
    if (f === OPS.save) stack.push({ ...g });
    else if (f === OPS.restore) back();
    else if (f === OPS.transform) g.ctm = mul(a, g.ctm);
    else if (f === OPS.paintFormXObjectBegin) { stack.push({ ...g }); if (a?.[0]) g.ctm = mul(Array.from(a[0]), g.ctm); if (a?.[1]) { const [x0, y0, x1, y1] = a[1]; g.clip = meet(g.clip, boxOf([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => at(g.ctm, ...p)))); } }
    else if (f === OPS.paintFormXObjectEnd) back();
    else if (f === OPS.beginMarkedContentProps) layers.push(a?.[0] === "OC" ? a[1]?.id || JSON.stringify(a[1]?.ids || null) : null);
    else if (f === OPS.beginMarkedContent) layers.push(null);
    else if (f === OPS.endMarkedContent) layers.pop();
    else if (f === OPS.setLineWidth) g.width = a[0];
    else if (f === OPS.setDash) g.dashed = dash(a[0]);
    else if (f === OPS.setGState) { for (const [k, v] of a[0]) { if (k === "LW") g.width = v; else if (k === "D") g.dashed = dash(v[0]); } }
    else if (f === OPS.setStrokeRGBColor) g.colour = hex(a[0]) || (a.length === 3 ? Array.from(a) : g.colour);
    else if (f === OPS.setStrokeColorN) g.colour = null; // a pattern: no one colour to follow
    else if (f === OPS.clip || f === OPS.eoClip) clipping = true;
    else if (f === OPS.constructPath) {
      const strokes = PAINT.has(a[0]) && g.colour, d = a[1]?.[0];
      if (d && (clipping || strokes)) {
        const lines = linesOf(d, g.ctm, CLOSES.has(a[0]));
        if (clipping && lines.length) g.clip = meet(g.clip, boxOf(lines.flat()));
        const drawn = lines.filter((l) => l.length > 1);
        if (strokes && drawn.length) out.push({ n, layer: [...layers].reverse().find(Boolean) || "", colour: g.colour, width: g.width * Math.sqrt(Math.abs(g.ctm[0] * g.ctm[3] - g.ctm[1] * g.ctm[2])), dashed: g.dashed, lines: drawn, clip: g.clip });
      }
      clipping = false;
    }
  });
  return out;
}
const at = (m, x, y) => [m[0] * x + m[2] * y + m[4] - 0.5, m[1] * x + m[3] * y + m[5] - 0.5];
const boxOf = (p) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
// pdf.js's path data: 0 move, 1 line, 2 curve (two handles and an end), 3 a curve with one handle, 4 close.
function linesOf(d, m, closes) {
  const out = [];
  let l = null;
  for (let k = 0; k < d.length; ) {
    const op = d[k], p = (i) => at(m, d[k + i], d[k + i + 1]);
    if (op === 0) { l = [p(1)]; out.push(l); k += 3; }
    else if (op === 1) { l?.push(p(1)); k += 3; }
    else if (op === 2 || op === 3) {
      const A = l?.at(-1), D = op === 2 ? p(5) : p(3), q = p(1), B = op === 2 ? q : A && A.map((v, i) => v + (2 / 3) * (q[i] - v)), C = op === 2 ? p(3) : D.map((v, i) => v + (2 / 3) * (q[i] - v));
      if (A) for (let i = 1; i < 12; i++) { const t = i / 11, u = 1 - t; l.push([0, 1].map((c) => u * u * u * A[c] + 3 * u * u * t * B[c] + 3 * u * t * t * C[c] + t * t * t * D[c])); }
      k += op === 2 ? 7 : 5;
    } else if (op === 4) { if (l) { l.push(l[0]); l = [l[0]]; out.push(l); } k += 1; }
    else break;
  }
  if (closes && l?.length > 1) l.push(l[0]);
  return out;
}

// A line cut to a box: the parts inside, and how much was outside.
function cutTo(line, box) {
  if (!box) return { inside: [line], outside: 0 };
  const inside = [];
  let outside = 0, cur = null;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], d = [b[0] - a[0], b[1] - a[1]], len = Math.hypot(...d);
    let s = 0, e = 1;
    for (const [p, q] of [[-d[0], a[0] - box[0]], [d[0], box[2] - a[0]], [-d[1], a[1] - box[1]], [d[1], box[3] - a[1]]]) { if (!p) { if (q < 0) e = -1; } else if (p < 0) s = Math.max(s, q / p); else e = Math.min(e, q / p); }
    if (e <= s) { outside += len; cur = null; continue; }
    outside += len * (1 - (e - s));
    const P = s ? [a[0] + s * d[0], a[1] + s * d[1]] : a, Q = e < 1 ? [a[0] + e * d[0], a[1] + e * d[1]] : b;
    if (cur && !s) cur.push(Q); else { cur = [P, Q]; inside.push(cur); }
    if (e < 1) cur = null;
  }
  return { inside, outside };
}

// The line under the click, from the page's strokes. null when there's no stroked path under the click or it doesn't show on
// the drawn page: the picture is read instead. im: the page as drawn.
export function fromVectors(strokes, click, im) {
  const L = LIMITS;
  let best = null;
  for (const s of strokes) {
    let d = Infinity;
    for (const l of s.lines) for (let i = 1; i < l.length; i++) d = Math.min(d, toSegment(click, l[i - 1], l[i]));
    if (d <= Math.max(3, 1.5 * s.width) && (!best || d < best.d - 0.5 || (Math.abs(d - best.d) <= 0.5 && s.n > best.s.n))) best = { d, s };
  }
  if (!best) return null;
  const c = best.s, w = Math.max(c.width, 1);
  if (c.dashed) return { outcome: "refused", polygon: null, why: "the line is dashed, which isn't read yet", route: "vectors", width: w };
  const size = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]), sameClip = (a, b) => (!a && !b) || (a && b && size(a) + size(b) - 2 * size(meet(a, b)) < 4);
  const style = strokes.filter((s) => s.layer === c.layer && s.colour.every((v, i) => Math.abs(v - c.colour[i]) <= 5) && Math.abs(s.width - c.width) <= 0.1 * w && s.dashed === c.dashed && sameClip(s.clip, c.clip));
  let outside = 0, lines = [];
  for (const l of style.flatMap((s) => s.lines)) { const r = cutTo(l, c.clip); outside += r.outside; lines.push(...r.inside); }
  if (!lines.length) return null;
  const cut = outside > L.dangle * w; // more than a graze: the line carries on beyond the map
  // a PDF can hold lines nobody sees: walk the line on the drawn page
  const near = lines.flatMap((l) => along(l, 3)), t = labBytes({ w: 1, h: 1, d: [...c.colour, 255] }).map((v) => v[0]), page = labBytes(im), W = im.w;
  let on = 0;
  for (const [x, y] of near) {
    const xi = Math.min(Math.max(Math.trunc(x), 1), im.w - 2), yi = Math.min(Math.max(Math.trunc(y), 1), im.h - 2);
    let d = Infinity;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = (yi + j) * W + xi + i; d = Math.min(d, Math.hypot(page[0][p] - t[0], page[1][p] - t[1], page[2][p] - t[2])); }
    if (d < 45) on++;
  }
  const shown = on / near.length;
  if (shown < 0.5) return null;
  const snap = lines.map((l) => l.map((p) => p.map((v) => Math.round(v * 4) / 4)));
  let net = network(snap);
  if (!cut) { // a ring left a hair open: join its two ends
    const more = net.chains.filter(({ pts: [...p], length }) => { const g = Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]); return g > 0 && g <= 1.5 * w && length > 6 * w; }).map(({ pts }) => [pts.at(-1), pts[0]]);
    if (more.length) net = network([...snap, ...more]);
  }
  let mine = null, dist = Infinity;
  for (const e of net.edges) { const d = toSegment(click, e.a, e.b); if (d < dist) { dist = d; mine = e.group; } }
  const of = (g) => net.faces.filter((f) => f.group === g).map((f) => f.poly), wide = (F) => F.some((p) => isWide([p], w)), whole = (F) => join(F.map((p) => solid([p])));
  const F = of(mine), own = net.edges.filter((e) => e.group === mine), sum = (E) => E.reduce((s, e) => s + e.length, 0), length = sum(own), dangle = sum(own.filter((e) => !e.bounds)), would = F.length ? evenOdd(F) : null;
  const base = { route: "vectors", width: w, evidence: { line_width_px: w, layer: c.layer, beyond_the_map_px: Math.round(outside), shown_on_the_page: shown, line_px: Math.round(length), leads_nowhere_px: Math.round(dangle), cut_by_the_map_edge: cut, paths_of_this_style: style.length } };
  if (cut || dangle > Math.max(L.dangle * w, L.dangle_share * length) || !F.length || !wide(F)) return { ...base, outcome: "open", polygon: null, why: cut ? "the line runs off the map" : "the line doesn't close", line: own.map((e) => [e.a, e.b]), would };
  const main = whole(F), chosen = [...F];
  let pieces = 0;
  const mid = pointIn([main.reduce((a, b) => (areaOf([b]) > areaOf([a]) ? b : a))]), out = new Map(); // the same line outside the clicked shape, by group
  for (const e of net.edges) if (e.group !== mine) for (const q of along([e.a, e.b], 3)) if (!holds(main, q)) { if (!out.has(e.group)) out.set(e.group, []); out.get(e.group).push(q); }
  for (const [g, pts] of out) if (wayRound(pts, mid) >= L.round && !isFrame(of(g), im.w, im.h)) return { ...base, outcome: "refused", polygon: null, why: INNER, would };
  for (let g = 0; g < net.groups; g++) {
    if (g === mine) continue;
    const Fg = of(g);
    if (!Fg.length || !wide(Fg)) continue;
    const s = whole(Fg);
    if (holds(s, pointIn(main)) && areaOf(s) > areaOf(main)) continue; // the map's frame: anything else round the line was refused above
    if (!holds(main, pointIn(s))) pieces++;
    chosen.push(...Fg);
  }
  const polygon = evenOdd(chosen), holesIn = polygon.flatMap((p) => p.slice(1));
  base.evidence.outline_px = Math.round(edgeLength(polygon));
  return { ...base, outcome: "site", polygon, said: { pieces: 1 + pieces, cut_out: holesIn.length, cut_out_px2: Math.round(holesIn.reduce((s, h) => s + areaOf([[h]]), 0)), joined_hidden_px: 0, joined_seen_px: 0, same_line_left_out: 0, merged_lines_px: 0 } };
}
