// The map engine (plan step 2b): one printed map sheet, worked out from a run, as an SVG. No DOM, so it can be tested.
// The rules are the cartography skill's (skills/cartography/SKILL.md); this file applies the parts marked "always".
// Everything is projected through the run's projector (js/presentation.js, projectorFor; invariant 10): this file holds
// no projection of its own. Geometry is projected vertex by vertex, so a sheet is in the run's grid, not warped.
//   planSheet(inputs, projector) → a plan: frame, scale, ticks, legend, north-arrow corner, paths in millimetres.
//   sheetSvg(plan, { basemap }) → the sheet as an SVG string (millimetre units, A3 landscape).
//   sheetInputs(record, { kind, topic }) → the inputs for planSheet from a run record (full or from a share link).
import { runJoins, entityGroups, siteOnlyFids, landItselfTopics } from "./joins.js";
import { topicOf, topicInfo } from "./findings.js";
import { presentationLine, gridLabel, gridUnits, groupMetres } from "./presentation.js";
import { riskLine } from "./relevance.js";
import { boundsOf as pointBounds } from "./arrays.js";
import { siteRing, readyRings, breathe } from "./rings.js";
import { isOGL, OGL_LINE } from "./attribution.js";
import { classifyLicence } from "./licence.js";
import { cutEdges, OPEN_SIDE } from "./collect.js";
import { PER_FLAG } from "./maplabels.js";
import { areaMetric } from "./units.js"; // the sheet is metric throughout, as its grid and scale bar are

// ---- the sheet (millimetres) ----------------------------------------------------------------------------------------

export const PAPER = { A3: { w: 420, h: 297 } };
export const PANEL_MM = 95; // Rob, 28 Nov
const RING_GAP_MM = 3; // bands closer than this on paper are dropped, inner first (Rob, 29 Nov)
// Space outside the frame for the coordinate labels: wider on the left (labels read across) and at the bottom.
const MARGIN = { left: 18, right: 8, top: 8, bottom: 12 };
export const STANDARD_SCALES = [2500, 5000, 10000, 25000, 50000, 100000, 250000];
// Beyond the skill's list, only when a run's furthest finding won't fit at 1:250,000 (a 50 km reach is about 100 km
// across; A3 at 1:250,000 shows about 75 km). Every finding stays on its map; the sheet says the scale.
export const WIDE_SCALES = [500000, 1000000];
export const TICK_INTERVALS_M = [100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000];
const TICK_MIN_MM = 30;
const SCALE_BAR_MAX_MM = 60;
export const SHEET_DISCLAIMER = "Made with Tobler from public web services, each named under Sources. A screening map: boundaries may have been generalised. Not a survey, title plan or legal boundary.";
export const SITE_COLOUR = "#d1352a";
const INK = "#15303c";

export function frameBox(paper = "A3") {
  const P = PAPER[paper];
  return { x: MARGIN.left, y: MARGIN.top, w: P.w - MARGIN.left - MARGIN.right - PANEL_MM, h: P.h - MARGIN.top - MARGIN.bottom };
}

// The next standard scale up from an extent (metres across and down) for a frame (millimetres).
export function scaleFor(widthM, heightM, frame) {
  const need = Math.max(widthM * 1000 / frame.w, heightM * 1000 / frame.h);
  return [...STANDARD_SCALES, ...WIDE_SCALES].find((s) => s >= need) ?? WIDE_SCALES.at(-1);
}

// The first interval that puts ticks at least 30 mm apart (1 km at 1:25,000).
export const tickInterval = (scale) => TICK_INTERVALS_M.find((i) => i * 1000 / scale >= TICK_MIN_MM) ?? TICK_INTERVALS_M.at(-1);

// Full metres, grouped in threes: "622 000".
export { groupMetres }; // written in js/presentation.js with every other grid label (invariant 11)

// The longest round length (1, 2 or 5 × 10ⁿ m) that fits the bar.
export function scaleBarLength(scale, maxMm = SCALE_BAR_MAX_MM) {
  const maxM = maxMm * scale / 1000;
  let best = 1;
  for (let p = 1; p <= 1e7; p *= 10) for (const k of [1, 2, 5]) if (k * p <= maxM) best = k * p;
  return best;
}
const lengthText = (m) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);
export const scaleText = (s, paper = "A3") => `1:${s.toLocaleString("en-GB")} at ${paper}`;

// ---- geometry in the grid, then in millimetres -----------------------------------------------------------------------

// Every ring, line or point of a GeoJSON geometry, projected: { polys: [[ring…]…], lines: [[pt…]…], points: [pt…] }.
function projectGeometry(g, fwd) {
  const out = { polys: [], lines: [], points: [] };
  const ring = (r) => r.map(fwd);
  const walk = (g) => {
    if (!g) return;
    if (g.type === "Point") out.points.push(fwd(g.coordinates));
    else if (g.type === "MultiPoint") g.coordinates.forEach((c) => out.points.push(fwd(c)));
    else if (g.type === "LineString") out.lines.push(ring(g.coordinates));
    else if (g.type === "MultiLineString") g.coordinates.forEach((l) => out.lines.push(ring(l)));
    else if (g.type === "Polygon") out.polys.push(g.coordinates.map(ring));
    else if (g.type === "MultiPolygon") g.coordinates.forEach((p) => out.polys.push(p.map(ring)));
    else if (g.type === "GeometryCollection") g.geometries.forEach(walk);
  };
  walk(g);
  return out;
}
function boundsOf(shapes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = ([x, y]) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  for (const s of shapes) { s.points.forEach(add); s.lines.forEach((l) => l.forEach(add)); s.polys.forEach((p) => p[0].forEach(add)); }
  return { x0, y0, x1, y1 };
}

// Planar tests in millimetres (sheet space).
const inRing = ([x, y], r) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const inPoly = (p, poly) => inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h));
function segDist([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
const lineDist = (p, l) => { let d = Infinity; for (let i = 1; i < l.length; i++) d = Math.min(d, segDist(p, l[i - 1], l[i])); return l.length === 1 ? Math.hypot(p[0] - l[0][0], p[1] - l[0][1]) : d; };
const segsCross = (a, b, c, d) => {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
};
const inBox = ([x, y], b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const boxEdges = (b) => { const c = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]; return c.map((p, i) => [p, c[(i + 1) % 4]]); };

// Does a shape (in millimetres) draw inside a box? On its real outline: a vertex inside, an edge crossing the box, or
// the box inside a polygon. Never on the shape's bounding box (the skill's legend rule).
export function drawsIn(s, b) {
  const lineHits = (l) => l.some((p) => inBox(p, b)) || boxEdges(b).some(([c, d]) => l.some((p, i) => i > 0 && segsCross(l[i - 1], p, c, d)));
  if (s.points.some((p) => inBox(p, b))) return true;
  if (s.lines.some(lineHits)) return true;
  for (const poly of s.polys) {
    if (poly.some(lineHits)) return true;
    if (inPoly([b.x + b.w / 2, b.y + b.h / 2], poly)) return true;
  }
  return false;
}

// ---- the north arrow's corner ---------------------------------------------------------------------------------------

export const ARROW = { w: 12, h: 22, inset: 5 };
export const CORNERS = ["top left", "top right", "bottom left", "bottom right"];
// k: a smaller arrow for a small picture (Rob, 23 Dec: too big on the old maps).
export function cornerBox(frame, corner, k = 1) {
  const w = ARROW.w * k, h = ARROW.h * k, inset = ARROW.inset * k;
  const x = corner.endsWith("left") ? frame.x + inset : frame.x + frame.w - inset - w;
  const y = corner.startsWith("top") ? frame.y + inset : frame.y + frame.h - inset - h;
  return { x, y, w, h };
}
// How busy a box on the map is: does the site touch it, and what share of a 16 × 16 grid of points in it is drawn on.
// Only edges that reach the box's band of y matter to it (Rob, 4 Dec: every edge in Scotland was tested 256 times a
// corner): nearer than the reach in y, for the distance tests; spanning a y in the box, for inside-or-out (a ray along
// x crosses only those). Each ring becomes its kept edges as two-point lines, plus the edges for the ray test.
function inBand(s, b, reach) {
  const y0 = b.y - reach, y1 = b.y + b.h + reach;
  const keep = (r) => { const out = []; for (let i = 1; i < r.length; i++) { const a = r[i - 1], c = r[i]; if (Math.max(a[1], c[1]) >= y0 && Math.min(a[1], c[1]) <= y1) out.push([a, c]); } return out; };
  return { points: s.points.filter((p) => p[1] >= y0 && p[1] <= y1), lines: s.lines.flatMap(keep), polys: s.polys.map((p) => p.map(keep)) };
}
// The same tests as drawnAt, on a band's edges: a ray from the point along +x crosses an edge an odd number of times
// when the point is inside (the ring's closing edge is in the ring already: rings are closed).
function drawnAtBand(p, s, { fill = true, lineMm = 0.8, pointMm = 1.6 } = {}) {
  if (s.points.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= pointMm)) return true;
  const near = (edges) => edges.some(([a, c]) => segDist(p, a, c) <= lineMm);
  if (s.lines.some((e) => segDist(p, e[0], e[1]) <= lineMm)) return true;
  const crosses = (edges) => { let n = 0; for (const [[xi, yi], [xj, yj]] of edges) if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) n++; return n % 2 === 1; };
  for (const poly of s.polys) {
    if (fill && crosses(poly[0]) && !poly.slice(1).some(crosses)) return true;
    if (poly.some(near)) return true;
  }
  return false;
}
function busyness(b, { site, drawn }) {
  const N = 16, REACH = 1.6;
  const bandOf = drawn.map((s) => ({ mm: inBand(s.mm, b, REACH), fill: s.fill })), siteBand = inBand(site, b, REACH);
  let hits = 0, siteHit = drawsIn(site, b);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const p = [b.x + (i + 0.5) * b.w / N, b.y + (j + 0.5) * b.h / N];
    const onSite = drawnAtBand(p, siteBand);
    if (onSite) siteHit = true;
    if (onSite || bandOf.some((s) => drawnAtBand(p, s.mm, { fill: s.fill }))) hits++;
  }
  return { siteHit, share: hits / (N * N) };
}
// The first quiet corner (the site doesn't touch it and under 5% of it is drawn on), else the least busy.
export function arrowCorner(frame, { site, drawn, k = 1 }) {
  const scored = CORNERS.map((corner) => { const box = cornerBox(frame, corner, k); return { corner, box, ...busyness(box, { site, drawn }) }; });
  const quiet = scored.find((c) => !c.siteHit && c.share < 0.05);
  return quiet ? { ...quiet, quiet: true } : { ...scored.slice().sort((a, b) => (a.siteHit - b.siteHit) || (a.share - b.share))[0], quiet: false };
}
// A report map's scale bar (skill, section 1): whichever bottom corner is quieter and not taken by the arrow.
export const REPORT_BAR = { w: 34, h: 9, inset: 3 };
export function barCorner(frame, { site, drawn, arrow }) {
  const box = (corner) => ({ x: corner === "bottom left" ? frame.x + REPORT_BAR.inset : frame.x + frame.w - REPORT_BAR.inset - REPORT_BAR.w,
    y: frame.y + frame.h - REPORT_BAR.inset - REPORT_BAR.h, w: REPORT_BAR.w, h: REPORT_BAR.h });
  const scored = ["bottom left", "bottom right"].filter((c) => c !== arrow).map((corner) => ({ corner, box: box(corner), ...busyness(box(corner), { site, drawn }) }));
  return scored.sort((a, b) => (a.siteHit - b.siteHit) || (a.share - b.share))[0];
}

// ---- feature labels -------------------------------------------------------------------------------------------------

export const LABEL_MM = 2.8; // about 8 pt
const MAX_LABELS = 30;

const BADGE_PAD = 1.1; // the dark badge's room either side of its number, in mm
const INK_RING = "#a63d00";
const anchorXY = (a) => (a.kind === "line" ? a.pts[Math.floor(a.pts.length / 2)] : [a.x, a.y]);
const near = (a, b) => { const [ax, ay] = anchorXY(a), [bx, by] = anchorXY(b); return Math.hypot(ax - bx, ay - by) < 8; };
const textW = (t, mm = LABEL_MM) => t.length * mm * 0.56;
const boxesHit = (a, list) => list.some((b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y);

// Labels: the finding's number only ("F-01"), on each thing a flag cites (up to four per flag, nearest first; an entity in parts once); the
// panel's key says what each number is, in the card's order (Rob, 28 Nov: "just put F1 on the map … like a key").
// Placed in the card's order, so F-01 wins a crowded spot. Kept inside the frame and clear of each other and of the
// north arrow; a label that can't be placed clear is left off, never overlapped. Unflagged features aren't labelled.
// A layer's label_text, where a map gives one, stands in for the flag's number: all the numbers of a thing two findings
// share ("1, 2"), or a name on an old map too small to read. gap: how far a point's label stands off it, in mm.
export function placeLabels(layers, frame, obstacles = [], mm = LABEL_MM, gap = 2.2, badges = false) {
  const inner = { x: frame.x + 2, y: frame.y + 2, w: frame.w - 4, h: frame.h - 4 };
  const best = [], perFlag = new Map();
  const order = (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9);
  const done = new Set(); // flag and entity: each entity carries a flag's number once (the entity, step 6)
  for (const l of [...layers].filter((x) => x.flag || x.label_text).sort(order)) {
    const text = l.label_text || l.flag;
    if ((perFlag.get(text) || 0) >= PER_FLAG) continue;
    if (l.entity && done.has(`${text}|${l.entity}`)) continue;
    const a = anchorOf(l.mm, inner);
    if (!a) continue;
    if (l.entity) done.add(`${text}|${l.entity}`);
    // Two features of one flag side by side take one number.
    if (best.some((b) => b.text === text && near(b.a, a))) continue;
    perFlag.set(text, (perFlag.get(text) || 0) + 1);
    best.push({ text, a, order: best.length });
  }
  const placed = [], taken = [...obstacles];
  for (const { text, a } of best) {
    if (placed.length >= MAX_LABELS) break;
    const w = textW(text, mm) + (badges ? BADGE_PAD * 2 : 0), h = badges ? mm * 1.5 : mm * 1.15;
    const tries = a.kind === "line" ? lineTries(a, w, h) : a.kind === "area" && a.room.w > w + 2 && a.room.h > h + 1 ? [{ x: a.x, y: a.y + h * 0.35, anchor: "middle" }] : [];
    if (a.kind === "area") {
      // Too small to hold its name: beside the shape, not over it.
      const { x0, x1, y0, y1 } = a.bb, cy = (y0 + y1) / 2, cx = (x0 + x1) / 2;
      tries.push({ x: x1 + 1, y: cy + h * 0.35, anchor: "start" }, { x: x0 - 1, y: cy + h * 0.35, anchor: "end" },
        { x: cx, y: y0 - 1.2, anchor: "middle" }, { x: cx, y: y1 + h * 0.8 + 0.6, anchor: "middle" });
    } else if (a.kind === "point") {
      const r = gap;
      tries.push({ x: a.x + r, y: a.y + h * 0.35, anchor: "start" }, { x: a.x - r, y: a.y + h * 0.35, anchor: "end" },
        { x: a.x, y: a.y - r - 0.4, anchor: "middle" }, { x: a.x, y: a.y + r + h * 0.8, anchor: "middle" });
      // An old map's own words start at the mark and run right, so a badge goes above first, off the word it's about.
      if (badges && gap > 2.2 && /^([\d, ]+|[A-Z]{1,2})$/.test(text)) tries.unshift(tries[2]);
    }
    for (const t of tries) {
      const box = t.box || { x: t.anchor === "start" ? t.x : t.anchor === "end" ? t.x - w : t.x - w / 2, y: t.y - h * 0.8, w, h };
      if (box.x < inner.x || box.y < inner.y || box.x + box.w > inner.x + inner.w || box.y + box.h > inner.y + inner.h) continue;
      if (boxesHit(box, taken)) continue;
      placed.push({ text, x: t.x, y: t.y, anchor: t.anchor, angle: t.angle || 0, box });
      taken.push({ x: box.x - 0.6, y: box.y - 0.4, w: box.w + 1.2, h: box.h + 0.8 });
      break;
    }
  }
  return placed;
}

// A number or a letter as the dark badge the report's list uses, so the two read as one and it stands out on an old map; any name after
// it on a white strip.
function badge(L, mm) {
  const [, num, name] = /^(?:(\d+(?:, \d+)*|[A-Z]{1,2})(?=\s{2}|$))?\s*(.*)$/.exec(L.text), { x, y, w, h } = L.box, r = h / 2;
  const nw = num ? Math.max(textW(num, mm) + BADGE_PAD * 2, h) : 0, ty = y + h / 2 + mm * 0.35, out = [];
  if (name) out.push(`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(nw + textW(name, mm) * 0.9 + BADGE_PAD * 2)}" height="${f2(h)}" rx="${f2(r)}" fill="#fff" fill-opacity="0.92"/><text x="${f2(x + nw + BADGE_PAD)}" y="${f2(ty)}" font-size="${mm}" font-weight="700" fill="${INK}">${esc(name)}</text>`);
  if (num) out.push(`<rect class="badge" x="${f2(x)}" y="${f2(y)}" width="${f2(nw)}" height="${f2(h)}" rx="${f2(r)}" fill="${INK}" stroke="#fff" stroke-width="0.5"/><text x="${f2(x + nw / 2)}" y="${f2(ty)}" font-size="${mm}" font-weight="700" text-anchor="middle" fill="#fff">${esc(num)}</text>`);
  return out.join("");
}

// Where to put a feature's label: a point, the middle of its longest stretch of line in the frame, or the most inner
// point of its largest polygon in the frame (sampled), with the room round it. weight: how much of it is in the frame.
function anchorOf(mm, box) {
  if (mm.points.length) { const p = mm.points.find((q) => inBox(q, box)); return p ? { kind: "point", x: p[0], y: p[1], weight: 1 } : null; }
  if (mm.lines.length) {
    let bestRun = null;
    for (const l of mm.lines) {
      let run = [], len = 0;
      const close = () => { if (run.length > 1 && (!bestRun || len > bestRun.len)) bestRun = { pts: run, len }; run = []; len = 0; };
      for (const p of l) { if (inBox(p, box)) { if (run.length) len += Math.hypot(p[0] - run.at(-1)[0], p[1] - run.at(-1)[1]); run.push(p); } else close(); }
      close();
    }
    if (!bestRun) return null;
    return { kind: "line", pts: bestRun.pts, len: bestRun.len, weight: bestRun.len };
  }
  let bestA = null, bb = null;
  for (const poly of mm.polys) {
    const [bx0, by0, bx1, by1] = pointBounds(poly[0]);
    const x0 = Math.max(bx0, box.x), x1 = Math.min(bx1, box.x + box.w);
    const y0 = Math.max(by0, box.y), y1 = Math.min(by1, box.y + box.h);
    if (x1 <= x0 || y1 <= y0) continue;
    const N = 14, before = bestA;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const p = [x0 + (i + 0.5) * (x1 - x0) / N, y0 + (j + 0.5) * (y1 - y0) / N];
      if (!inPoly(p, poly)) continue;
      const d = Math.min(...poly.map((r) => lineDist(p, r)), p[0] - box.x, box.x + box.w - p[0], p[1] - box.y, box.y + box.h - p[1]);
      if (!bestA || d > bestA.d) bestA = { d, x: p[0], y: p[1] };
    }
    if (bestA !== before) bb = { x0, x1, y0, y1 };
  }
  if (!bestA) return null;
  return { kind: "area", x: bestA.x, y: bestA.y, room: { w: bestA.d * 2, h: bestA.d * 2 }, bb, weight: bestA.d };
}

// Along a line: at the middle of its run and a little either side, turned to the line (kept upright), sitting just off it.
function lineTries(a, w, h) {
  const out = [];
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    let target = a.len * f, i = 1;
    for (; i < a.pts.length; i++) { const d = Math.hypot(a.pts[i][0] - a.pts[i - 1][0], a.pts[i][1] - a.pts[i - 1][1]); if (target <= d) break; target -= d; }
    const p0 = a.pts[Math.min(i, a.pts.length - 1) - 1], p1 = a.pts[Math.min(i, a.pts.length - 1)];
    const seg = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, t = Math.min(1, target / seg);
    const cx = p0[0] + (p1[0] - p0[0]) * t, cy = p0[1] + (p1[1] - p0[1]) * t;
    let ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180 / Math.PI;
    if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    if (a.len < w * 0.8) ang = 0; // a short stretch: level, beside it
    const rad = ang * Math.PI / 180, off = 1.0;
    // Above the line (on the page's up side of it).
    const x = cx + Math.sin(rad) * off, y = cy - Math.cos(rad) * off;
    const cw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)), ch = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
    out.push({ x, y, anchor: "middle", angle: ang, box: { x: x - cw / 2, y: y - ch / 2 - h * 0.3, w: cw, h: ch } });
  }
  return out;
}

// ---- the plan -------------------------------------------------------------------------------------------------------

// inputs: { site (WGS 84 feature), evidence ([features] with theme, dataset, name), rings_km ([…]),
//   extent_km (grow the site by this for the frame; 0 = the site), title, subtitle, pc (presentation_crs),
//   small (lines), locator (country feature or null), paper }
const FRAME_STEPS = 64, RING_STEPS = 96; // how smooth the grown site that sets the frame is, and the rings drawn
/** Several sheets planned one after another, the page free between them and between the rings each needs (H36, 26 Dec: a
 *  report's seven maps were one freeze). The same plans, in the same order, as planSheet gives for each. */
export async function planSheets(list, projector) {
  const plans = [];
  for (const inputs of list) {
    if (inputs.extent_km > 0) await readyRings(inputs.site, [inputs.extent_km], { steps: FRAME_STEPS });
    await readyRings(inputs.site, inputs.rings_km || [], { steps: RING_STEPS });
    plans.push(planSheet(inputs, projector));
    await breathe();
  }
  return plans;
}
export function planSheet(inputs, projector) {
  const { site, evidence = [], rings_km = [], extent_km = 0, paper = "A3" } = inputs;
  if (!site?.geometry) throw new Error("A sheet needs the site's outline.");
  const fwd = (ll) => projector.forward(ll);
  // A report map (inputs.frame) is the map face alone, sized for an A4 page; a sheet's frame leaves room for the panel.
  const frame = inputs.frame || frameBox(paper);
  // The extent: the site grown by the extent distance (a true buffer), in the grid.
  const grown = extent_km > 0 ? siteRing(site, extent_km, { steps: FRAME_STEPS }) : site;
  const gb = boundsOf([projectGeometry(grown.geometry, fwd)]);
  const pad = extent_km > 0 ? 1 : 1.15; // a site map leaves the site a little room
  const wM = Math.max(gb.x1 - gb.x0, 1) * pad, hM = Math.max(gb.y1 - gb.y0, 1) * pad;
  // A close-up (inputs.view: { centre: [lon, lat], scale }) shows one spot at a scale of its own, not the whole site.
  const view = inputs.view || null;
  const scale = view ? view.scale : scaleFor(wM, hM, frame);
  const [cx, cy] = view ? fwd(view.centre) : [(gb.x0 + gb.x1) / 2, (gb.y0 + gb.y1) / 2];
  const halfW = frame.w * scale / 2000, halfH = frame.h * scale / 2000;
  const ground = { e0: cx - halfW, e1: cx + halfW, n0: cy - halfH, n1: cy + halfH };
  const toMm = ([e, n]) => [frame.x + (e - ground.e0) * 1000 / scale, frame.y + (ground.n1 - n) * 1000 / scale];
  const mmOf = (g, { exact = false } = {}) => {
    const s = projectGeometry(g, fwd);
    const out = { points: s.points.map(toMm), lines: s.lines.map((l) => l.map(toMm)), polys: s.polys.map((p) => p.map((r) => r.map(toMm))) };
    return exact ? out : paperThin(out, PAPER_MM, frame);
  };

  const siteMm = mmOf(site.geometry, { exact: true });
  const cutMm = (f) => {
    if (!f.properties.cut_box) return {};
    const { real, cut } = cutEdges(f.geometry, f.properties.cut_box);
    return { outline: real ? mmOf(real).lines : [], cutLines: cut ? mmOf(cut).lines : [] };
  };
  const rings = rings_km.filter((v) => v > 0).map((km) => ({ km, mm: mmOf(siteRing(site, km, { steps: RING_STEPS }).geometry) }))
    .map((r) => ({ ...r, draws: drawsIn(r.mm, frame) }));
  // Rings closer than 3 mm on paper (to the next ring out, or to the site for the innermost) read as one thick line
  // at small scales (Rob, 29 Nov: "the buffers don't show well" on a wide overview). Keep the outer ones, drop the
  // crowded inner ones; the legend lists only those drawn. RING_GAP_MM is the minimum spacing.
  let keptKm = Infinity;
  for (const r of [...rings].sort((a, b) => b.km - a.km)) {
    if (!r.draws) continue;
    const gap = Math.min(keptKm === Infinity ? Infinity : (keptKm - r.km) * 1e6 / scale, r.km * 1e6 / scale);
    if (gap < RING_GAP_MM) { r.draws = false; r.crowded = true; } else keptKm = r.km;
  }
  const layers = evidence.map((f) => {
    const theme = topicOf(f.properties.theme);
    return { name: f.properties.name || "", theme, colour: topicInfo(theme).colour, dataset: f.properties.dataset || topicInfo(theme).label,
      publisher: f.properties.publisher || "", licence: f.properties.licence || "", checked_at: f.properties.checked_at || "", surrounds: !!f.properties.surrounds, label: f.properties.label || null, distance_km: f.properties.distance_km, type: f.properties.type || "",
      legend_name: f.properties.legend_name || null, label_text: f.properties.label_text || null, layer: f.properties.layer || null, entity: f.properties.entity_group || null, flag: f.properties.flag || null, rank: Number.isFinite(f.properties.flag_rank) ? f.properties.flag_rank : Infinity, mm: mmOf(f.geometry), ...cutMm(f) };
  }).map((l) => ({ ...l, draws: drawsIn(l.mm, frame) }));
  // An area a link cut at its check's reach (cut_box): its real boundary is what's outlined; the cut edge isn't drawn, and
  // where one is in the frame the reader is told (open_sides).
  const open_sides = layers.some((l) => l.draws && l.cutLines && drawsIn({ points: [], lines: l.cutLines, polys: [] }, frame));

  // The legend: only what draws inside the frame (skill, section 4), site first, then bands, then each layer by source.
  const legend = [{ kind: "site", label: inputs.site_label || "The site", colour: SITE_COLOUR }];
  const ringsDrawn = rings.filter((r) => r.draws);
  if (ringsDrawn.length) legend.push({ kind: "band", label: `Distance from the site: ${ringsDrawn.map((r) => lengthText(r.km * 1000)).join(", ")}`, colour: INK });
  // One patch per topic (Rob, 28 Nov): the topic's colour, a mark for each kind of shape drawn, and the layers drawn
  // named after it in plain words (the check's own name where a check read the layer). Colour never carries it alone.
  // A layer's name: the check's label (sheetInputs), else its title in plain words.
  const nameOf = (l) => l.legend_name || plainName(l.dataset);
  const byTopic = new Map();
  for (const l of layers.filter((x) => x.draws)) {
    if (!byTopic.has(l.theme)) byTopic.set(l.theme, { kind: "topic", topic: topicInfo(l.theme).label, colour: l.colour, marks: new Set(), layers: [] });
    const e = byTopic.get(l.theme), label = nameOf(l);
    if (l.mm.polys.length) e.marks.add("area"); if (l.mm.lines.length) e.marks.add("line"); if (l.mm.points.length) e.marks.add("point");
    if (!e.layers.some((x) => x.toLowerCase() === label.toLowerCase())) e.layers.push(label);
  }
  legend.push(...[...byTopic.values()].sort((a, b) => a.topic.localeCompare(b.topic))
    .map((e) => ({ ...e, marks: [...e.marks], label: `${e.topic}: ${e.layers.join(", ")}` })));

  // Sources: each layer drawn, with publisher, licence and the date it was queried (skill, section 3).
  const src = new Map();
  for (const l of layers.filter((x) => x.draws)) {
    // One row per layer (its key from sheetInputs); evidence from elsewhere without one, per title and publisher.
    const k = l.layer || `${l.dataset}|${l.publisher}`;
    const was = src.get(k);
    if (!was) src.set(k, { dataset: l.dataset, publisher: l.publisher, licence: l.licence, checked_at: l.checked_at });
    else { was.licence ||= l.licence; if (l.checked_at && (!was.checked_at || l.checked_at > was.checked_at)) was.checked_at = l.checked_at; }
  }

  const drawn = [...rings.filter((r) => r.draws).map((r) => ({ mm: { points: [], lines: r.mm.polys.flat(), polys: [] }, fill: false })),
    ...layers.filter((l) => l.draws).map((l) => ({ mm: l.mm, fill: !l.surrounds }))];
  const arrow = arrowCorner(frame, { site: siteMm, drawn, k: inputs.arrow_scale || 1 });

  const bar = inputs.frame ? barCorner(frame, { site: siteMm, drawn, arrow: arrow.corner }) : null;
  const labels = placeLabels(layers.filter((l) => l.draws).map((l) => ({ ...l, layerName: nameOf(l) })), frame, [arrow.box, ...(bar ? [bar.box] : [])], inputs.label_mm || LABEL_MM, inputs.ringed ? 3.4 : undefined, !!inputs.badges);

  const interval = tickInterval(scale);
  const ticks = {
    interval,
    e: range(Math.ceil(ground.e0 / interval) * interval, ground.e1, interval).map((e) => ({ v: e, x: toMm([e, ground.n0])[0] })),
    n: range(Math.ceil(ground.n0 / interval) * interval, ground.n1, interval).map((n) => ({ v: n, y: toMm([ground.e0, n])[1] })),
  };

  // The locator: the country in the same grid, fitted to the panel's box, with the frame drawn on it.
  let locator = null;
  if (inputs.locator?.geometry) {
    // The inset uses the projector's locator projection: the whole country, at a scale where metres don't show.
    const s = projectGeometry(inputs.locator.geometry, (ll) => (projector.forwardLocator || projector.forward)(ll));
    const b = boundsOf([s]);
    locator = { shape: s, bounds: b, frameGround: ground };
  }

  // The findings key: every flag this sheet is about, in the card's order, so the numbers never skip (Rob, 28 Nov:
  // "F-01 is missing?"). A flag with nothing drawn in this frame (its evidence is a check's result with no shape, or
  // its shapes aren't in the link) is still listed, and the key says it isn't drawn. Never left out: not drawn is not
  // "not found".
  const drawnFlags = new Set(layers.filter((l) => l.draws && l.flag).map((l) => l.flag));
  const findings = (inputs.flags || []).filter((f) => drawnFlags.has(f.id) || f.on_sheet !== false).map((f) => ({ ...f, drawn: drawnFlags.has(f.id) }));
  return { paper, frame, scale, ground, site: siteMm, rings, layers, legend, arrow, bar, ticks, locator, labels, findings, label_mm: inputs.label_mm || LABEL_MM,
    dashed_site: !!inputs.dashed_site, scale_bar_m: bar ? scaleBarLength(scale, REPORT_BAR.w - 6) : scaleBarLength(scale), title: inputs.title || "", subtitle: inputs.subtitle || "", pc: inputs.pc || null,
    ringed: !!inputs.ringed, badges: !!inputs.badges, sources: [...src.values()].sort((a, b) => a.dataset.localeCompare(b.dataset)), small: inputs.small || [], wide_scale: WIDE_SCALES.includes(scale), open_sides, notes: [...(inputs.notes || []), ...(open_sides ? [OPEN_SIDE] : [])] };
}
// A layer's name in plain words for the legend when no check names it: the source's title without its publisher,
// caveats or dates in brackets (those are under Sources) and without the "OpenStreetMap:" lead-in.
export function plainName(dataset) {
  let t = String(dataset || "").replace(/^OpenStreetMap:\s*/i, "");
  while (/\s*\([^()]*\)\s*$/.test(t) && t.replace(/\s*\([^()]*\)\s*$/, "").trim()) t = t.replace(/\s*\([^()]*\)\s*$/, "");
  t = t.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Other features";
}
const range = (from, to, step) => { const out = []; for (let v = from; v <= to + 1e-6; v += step) out.push(v); return out; };

// ---- SVG ------------------------------------------------------------------------------------------------------------

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f2 = (v) => (Math.round(v * 100) / 100).toString();
const ringD = (r) => `M${r.map(([x, y]) => `${f2(x)} ${f2(y)}`).join("L")}Z`;
const lineD = (l) => `M${l.map(([x, y]) => `${f2(x)} ${f2(y)}`).join("L")}`;
const polysD = (polys) => polys.map((p) => p.map(ringD).join("")).join("");

// Wraps text to a width in millimetres. An estimate (no DOM to measure with): an average sans-serif letter is about
// half the font size wide. Good enough for a panel with room to spare; the sheet page checks the real sizes.
export function wrap(text, widthMm, sizeMm) {
  const max = Math.max(8, Math.floor(widthMm / (sizeMm * 0.5)));
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let line = "";
  for (const w of words) {
    if (line && (line + " " + w).length > max) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines;
}

function textBlock(x, y, lines, size, { weight = 400, fill = INK, lead = 1.3 } = {}) {
  return lines.map((t, i) => `<text x="${f2(x)}" y="${f2(y + i * size * lead)}" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(t)}</text>`).join("");
}

function northArrow(b) {
  const k = b.h / ARROW.h, cx = b.x + b.w / 2, top = b.y + 7 * k, base = b.y + b.h - k, half = 3.2 * k;
  // Split down its length: left half black, right half white, black outline; N above. No halo, no circle.
  return `<g class="north-arrow" stroke="#000" stroke-width="${f2(0.35 * k)}" stroke-linejoin="round">`
    + `<path d="M${f2(cx)} ${f2(top)}L${f2(cx - half)} ${f2(base)}L${f2(cx)} ${f2(base - 3 * k)}Z" fill="#000"/>`
    + `<path d="M${f2(cx)} ${f2(top)}L${f2(cx + half)} ${f2(base)}L${f2(cx)} ${f2(base - 3 * k)}Z" fill="#fff"/>`
    + `</g><text x="${f2(cx)}" y="${f2(b.y + 5 * k)}" font-size="${f2(4.2 * k)}" font-weight="700" text-anchor="middle" fill="#000">N</text>`;
}

function scaleBar(x, y, lengthM, scale) {
  const w = lengthM * 1000 / scale, seg = w / 4, h = 1.6;
  const parts = [0, 1, 2, 3].map((i) => `<rect x="${f2(x + i * seg)}" y="${f2(y)}" width="${f2(seg)}" height="${h}" fill="${i % 2 ? "#fff" : "#000"}"/>`).join("");
  const lab = (dx, t, anchor) => `<text x="${f2(x + dx)}" y="${f2(y + h + 3.2)}" font-size="2.5" text-anchor="${anchor}" fill="${INK}">${esc(t)}</text>`;
  return `<g class="scale-bar">${parts}<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${h}" fill="none" stroke="#000" stroke-width="0.3"/>`
    + lab(0, "0", "start") + lab(w / 2, lengthText(lengthM / 2), "middle") + lab(w, lengthText(lengthM), "middle") + `</g>`;
}

function legendPatch(e, x, y) {
  if (e.kind === "topic") {
    const m = new Set(e.marks), out = [];
    if (m.has("area")) out.push(`<rect x="${x}" y="${y}" width="7" height="4" fill="${e.colour}" fill-opacity="0.2" stroke="${e.colour}" stroke-width="0.4"/>`);
    else if (m.has("line")) out.push(`<line x1="${x}" y1="${y + 2}" x2="${x + 7}" y2="${y + 2}" stroke="${e.colour}" stroke-width="0.6"/>`);
    if (m.has("point")) out.push(`<circle cx="${x + 3.5}" cy="${y + 2}" r="1.3" fill="${e.colour}" stroke="#fff" stroke-width="0.35"/>`);
    return out.join("");
  }
  if (e.kind === "site") return `<rect x="${x}" y="${y}" width="7" height="4" fill="none" stroke="#fff" stroke-width="1.1"/><rect x="${x}" y="${y}" width="7" height="4" fill="none" stroke="${SITE_COLOUR}" stroke-width="0.6"/>`;
  if (e.kind === "band") return `<line x1="${x}" y1="${y + 2}" x2="${x + 7}" y2="${y + 2}" stroke="${INK}" stroke-opacity="0.55" stroke-width="0.3" stroke-dasharray="1 0.8"/>`;
  if (e.kind === "line") return `<line x1="${x}" y1="${y + 2}" x2="${x + 7}" y2="${y + 2}" stroke="${e.colour}" stroke-width="0.6"/>`;
  if (e.kind === "point") return `<circle cx="${x + 3.5}" cy="${y + 2}" r="1.3" fill="${e.colour}" stroke="#fff" stroke-width="0.35"/>`;
  return `<rect x="${x}" y="${y}" width="7" height="4" fill="${e.colour}" fill-opacity="0.2" stroke="${e.colour}" stroke-width="0.4"/>`;
}

// basemap: { href (an image of the frame, already in the run's grid), attribution } or null (a plain ground).
export function sheetSvg(plan, { basemap = null } = {}) {
  const { frame: F, paper } = plan, P = PAPER[paper];
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${P.w} ${P.h}" width="${P.w}mm" height="${P.h}mm" font-family="'Public Sans', system-ui, sans-serif">`);
  out.push(`<rect width="${P.w}" height="${P.h}" fill="#fff"/>`);
  out.push(`<defs><clipPath id="frame"><rect x="${F.x}" y="${F.y}" width="${f2(F.w)}" height="${f2(F.h)}"/></clipPath></defs>`);
  out.push(faceSvg(plan, basemap));

  // Ticks outside the frame: left, bottom and top; labels in full metres on the left and bottom, units at the corner.
  // Every label is written by js/presentation.js from the run's presentation CRS (invariant 11); the group says which
  // CRS, units, interval and ground extent it was drawn for, so js/gridaudit.js can read the sheet back.
  const units = gridUnits(plan.pc), G = plan.ground;
  const T = [], tk = 1.8;
  plan.ticks.e.forEach((t, i) => {
    T.push(`<line x1="${f2(t.x)}" y1="${f2(F.y + F.h)}" x2="${f2(t.x)}" y2="${f2(F.y + F.h + tk)}"/><line x1="${f2(t.x)}" y1="${F.y}" x2="${f2(t.x)}" y2="${f2(F.y - tk)}"/>`);
    T.push(`<text class="tick-e" x="${f2(t.x)}" y="${f2(F.y + F.h + tk + 3)}" font-size="2.3" text-anchor="middle" stroke="none" fill="${INK}">${gridLabel(t.v, "e", plan.pc, { unit: i === 0 })}</text>`);
  });
  plan.ticks.n.forEach((t, i) => {
    T.push(`<line x1="${F.x}" y1="${f2(t.y)}" x2="${f2(F.x - tk)}" y2="${f2(t.y)}"/>`);
    T.push(`<text class="tick-n" x="${f2(F.x - tk - 0.8)}" y="${f2(t.y + 0.8)}" font-size="2.3" text-anchor="end" stroke="none" fill="${INK}">${gridLabel(t.v, "n", plan.pc, { unit: i === 0 })}</text>`);
  });
  out.push(`<g class="ticks" data-epsg="${plan.pc.code}" data-units="${units.name}" data-interval="${plan.ticks.interval}" data-ground="${[G.e0, G.n0, G.e1, G.n1].map((v) => v.toFixed(1)).join(",")}" stroke="${INK}" stroke-width="0.25">${T.join("")}</g>`);

  // The panel, flush with the map: one outer border round both. Laid out from both ends (Rob, 28 Nov): title, legend,
  // locator and sources from the top; scale, coordinates, disclaimer and small print pinned to the bottom edge.
  const px = F.x + F.w, pw = PANEL_MM, pad = 5, inner = pw - 2 * pad, X = px + pad, GREY = "#536a75";
  out.push(`<rect x="${F.x}" y="${F.y}" width="${f2(F.w + pw)}" height="${f2(F.h)}" fill="none" stroke="${INK}" stroke-width="0.4"/>`);
  out.push(`<line x1="${f2(px)}" y1="${F.y}" x2="${f2(px)}" y2="${f2(F.y + F.h)}" stroke="${INK}" stroke-width="0.4"/>`);
  const heading = (t, yy) => `<text x="${f2(X)}" y="${f2(yy)}" font-size="2.3" font-weight="700" letter-spacing="0.14" fill="${GREY}">${esc(t.toUpperCase())}</text>`;
  const rule = (yy, w = 0.25) => `<line x1="${f2(X)}" y1="${f2(yy)}" x2="${f2(X + inner)}" y2="${f2(yy)}" stroke="${INK}" stroke-width="${w}"/>`;

  // The bottom block, measured first so it can sit on the bottom edge: sources in short (each layer, its licence and
  // date are in the report's appendix; Rob, 28 Nov), scale and coordinates, the disclaimer, the small print.
  const B = { coord: 2.5, note: 2.3, small: 2.3, lead: 1.32 };
  const coord = wrap(`${presentationLine(plan.pc)} Ticks every ${lengthText(plan.ticks.interval)}, in ${units.plural}.`, inner, B.coord);
  const notes = plan.notes.flatMap((n) => wrap(n, inner, B.note));
  const disc = wrap(SHEET_DISCLAIMER, inner, B.small);
  const small = plan.small.flatMap((s) => wrap(s, inner, B.small));
  const srcText = wrap(sourcesSummary(plan.sources, basemap), inner, B.small);
  const bottomBlock = (top) => {
    const o = []; let by = top;
    o.push(heading("Sources", by)); by += 4;
    o.push(textBlock(X, by, srcText, B.small, { lead: B.lead })); by += srcText.length * B.small * B.lead + 3.4;
    o.push(heading("Scale and coordinates", by)); by += 4.8;
    o.push(`<text x="${f2(X)}" y="${f2(by)}" font-size="3" font-weight="700" fill="${INK}">${esc(scaleText(plan.scale, paper))}</text>`); by += 3;
    o.push(scaleBar(X, by, plan.scale_bar_m, plan.scale)); by += 8.8;
    o.push(textBlock(X, by, coord, B.coord, { lead: B.lead })); by += coord.length * B.coord * B.lead;
    if (notes.length) { by += 1.2; o.push(textBlock(X, by, notes, B.note, { weight: 600, lead: B.lead })); by += notes.length * B.note * B.lead; }
    by += 0.6; o.push(rule(by)); by += 3.4;
    o.push(textBlock(X, by, disc, B.small, { fill: "#4a5a62", lead: B.lead })); by += disc.length * B.small * B.lead;
    o.push(textBlock(X, by, small, B.small, { fill: GREY, lead: B.lead })); by += (small.length - 1) * B.small * B.lead;
    return { svg: o.join(""), last: by };
  };
  const bottomTop = F.y + F.h - 4 - bottomBlock(0).last;

  let y = F.y + pad + 5;
  const title = wrap(plan.title, inner, 5.2);
  out.push(textBlock(X, y, title, 5.2, { weight: 700, lead: 1.22 })); y += (title.length - 1) * 5.2 * 1.22 + 3;
  const sub = wrap(plan.subtitle, inner, 2.8);
  if (sub.length) { y += 2.2; out.push(textBlock(X, y, sub, 2.8, { fill: GREY })); y += (sub.length - 1) * 2.8 * 1.3 + 2.6; }
  out.push(rule(y, 0.4)); y += 6.2;

  out.push(heading("Legend", y)); y += 5;
  for (const e of plan.legend) {
    const lines = wrap(e.label, inner - 11, 2.6);
    out.push(legendPatch(e, X, y - 3));
    out.push(e.kind === "topic" ? lines.map((t, i) => `<text x="${f2(X + 11)}" y="${f2(y + i * 2.6 * 1.3)}" font-size="2.6" fill="${INK}">${i === 0 ? `<tspan font-weight="700">${esc(e.topic)}:</tspan>${esc(t.slice(e.topic.length + 1))}` : esc(t)}</text>`).join("") : textBlock(X + 11, y, lines, 2.6));
    y += Math.max(1, lines.length) * 2.6 * 1.3 + 2;
  }
  y += 3;

  // Findings: the key to the numbers on the map, in the card's order. Cut short (and said so) where the room ends.
  if (plan.findings.length) {
    out.push(heading("Findings", y)); y += 4.6;
    const FS = 2.6, numW = 9, room = bottomTop - 6;
    for (let i = 0; i < plan.findings.length; i++) {
      const f = plan.findings[i], lines = wrap(`${f.risk || "See the report."}${f.drawn === false ? " (not drawn on this map: see the report)" : ""}`, inner - numW, FS), last = i === plan.findings.length - 1;
      if (y + (lines.length - 1) * FS * 1.3 > room - (last ? 0 : FS * 1.3 + 1)) { out.push(textBlock(X, y, [`… and ${plan.findings.length - i} more in the report.`], FS, { fill: GREY })); y += FS * 1.3 + 1; break; }
      out.push(`<text x="${f2(X)}" y="${f2(y)}" font-size="${FS}" font-weight="700" fill="${INK}">${esc(f.id)}</text>`);
      out.push(textBlock(X + numW, y, lines, FS)); y += lines.length * FS * 1.3 + 1.2;
    }
    y += 3;
  }

  // The locator, filling the panel's width, in whatever room is left above the bottom block (left off below 16 mm).
  if (plan.locator) {
    const L = plan.locator, b = L.bounds, boxH = Math.min(46, bottomTop - y - 10);
    if (boxH >= 16) {
      out.push(heading("Location", y)); y += 3;
      const k = Math.min(inner / (b.x1 - b.x0), boxH / (b.y1 - b.y0));
      const lx = X + (inner - (b.x1 - b.x0) * k) / 2, ly = y;
      const t = ([e, n]) => [lx + (e - b.x0) * k, ly + (b.y1 - n) * k];
      const d = L.shape.polys.map((p) => p.map((r) => ringD(thin(r.map(t), 0.25))).join("")).join("");
      out.push(`<g class="locator"><path d="${d}" fill="#e3e6e1" stroke="#8a9599" stroke-width="0.2" fill-rule="evenodd"/>`);
      const [ax, ay] = t([L.frameGround.e0, L.frameGround.n1]), [bx, by] = t([L.frameGround.e1, L.frameGround.n0]);
      const fw = Math.max(bx - ax, 1.6), fh = Math.max(by - ay, 1.6);
      out.push(`<rect x="${f2(ax + (bx - ax - fw) / 2)}" y="${f2(ay + (by - ay - fh) / 2)}" width="${f2(fw)}" height="${f2(fh)}" fill="${SITE_COLOUR}" fill-opacity="0.25" stroke="${SITE_COLOUR}" stroke-width="0.5"/></g>`);
      y += (b.y1 - b.y0) * k + 7;
    }
  }

  out.push(bottomBlock(bottomTop).svg);
  out.push(`</svg>`);
  return out.join("");
}
// The map face, clipped to the frame: basemap, bands, features (context under findings), the site, the finding
// numbers, band labels and the north arrow. Shared by the series sheet and the report's maps.
function faceSvg(plan, basemap, clip = "frame") {
  const F = plan.frame, out = [];
  out.push(`<g clip-path="url(#${clip})">`);
  out.push(basemap?.href
    ? `<image href="${esc(basemap.href)}" x="${F.x}" y="${F.y}" width="${f2(F.w)}" height="${f2(F.h)}" preserveAspectRatio="none"/>`
    : `<rect x="${F.x}" y="${F.y}" width="${f2(F.w)}" height="${f2(F.h)}" fill="#f4f5f3"/>`);
  for (const r of plan.rings.filter((x) => x.draws)) out.push(`<path d="${polysD(r.mm.polys)}" fill="none" stroke="${INK}" stroke-opacity="0.75" stroke-width="0.35" stroke-dasharray="1.6 1.2"/>`);
  // Drawing order: features no flag cites first, then the flags from the last to F-01, so F-01 is drawn on top where
  // they overlap (Rob, 28 Nov); within each, areas, then lines, then points.
  const kindOrder = (l) => (l.mm.points.length && !l.mm.polys.length && !l.mm.lines.length ? 2 : l.mm.lines.length && !l.mm.polys.length ? 1 : 0);
  const drawOrder = plan.layers.filter((x) => x.draws).sort((a, b) => (b.rank ?? Infinity) - (a.rank ?? Infinity) || kindOrder(a) - kindOrder(b));
  // What no finding cites is context (Rob, 28 Nov: "points without labels might be worth something"): everything the
  // run found draws, smaller and fainter, unlabelled; what a finding cites draws at full weight on top, with its number.
  for (const l of drawOrder) {
    const q = !l.flag;
    const edge = `stroke="${l.colour}" stroke-width="${q ? 0.25 : 0.45}"${q ? ' stroke-opacity="0.7"' : ""}`, cls = q ? ' class="context"' : "";
    if (l.mm.polys.length) out.push(`<path${cls} d="${polysD(l.mm.polys)}" fill="${l.colour}" fill-opacity="${l.surrounds ? 0.03 : q ? 0.08 : 0.16}" fill-rule="evenodd" ${l.outline ? 'stroke="none"' : edge}/>`);
    if (l.outline?.length) out.push(`<path class="open-outline" d="${l.outline.map(lineD).join("")}" fill="none" ${edge}/>`);
    for (const ln of l.mm.lines) out.push(`<path${q ? ' class="context"' : ""} d="${lineD(ln)}" fill="none" stroke="${l.colour}" stroke-width="${q ? 0.35 : 0.6}"${q ? ' stroke-opacity="0.7"' : ""}/>`);
    // On an old map a thing is ringed, not covered, so the drawing under it can be read (V7).
    if (plan.ringed) { for (const [x, y] of l.mm.points) out.push(`<circle cx="${f2(x)}" cy="${f2(y)}" r="2.5" fill="none" stroke="#fff" stroke-width="1.4"/><circle class="found" cx="${f2(x)}" cy="${f2(y)}" r="2.5" fill="none" stroke="${INK_RING}" stroke-width="${q ? 0.5 : 0.8}"/>`); continue; }
    for (const [x, y] of l.mm.points) out.push(q ? `<circle class="context" cx="${f2(x)}" cy="${f2(y)}" r="0.75" fill="${l.colour}" fill-opacity="0.75" stroke="#fff" stroke-width="0.2"/>`
      : `<circle cx="${f2(x)}" cy="${f2(y)}" r="1.3" fill="${l.colour}" stroke="#fff" stroke-width="0.35"/>`);
  }
  // The site: a red line with a white casing and no fill (Rob, 28 Nov), so what's inside it reads; red is the site's alone.
  const sd = polysD(plan.site.polys);
  const dash = plan.dashed_site ? ' stroke-dasharray="2 1.2"' : "";
  if (sd) out.push(`<path d="${sd}" fill="none" stroke="#fff" stroke-width="1.3"${dash}/><path d="${sd}" fill="none" stroke="${SITE_COLOUR}" stroke-width="0.6"${dash}/>`);
  for (const ln of plan.site.lines) out.push(`<path d="${lineD(ln)}" fill="none" stroke="#fff" stroke-width="1.3"/><path d="${lineD(ln)}" fill="none" stroke="${SITE_COLOUR}" stroke-width="0.6"/>`);
  for (const [x, y] of plan.site.points) out.push(`<circle cx="${f2(x)}" cy="${f2(y)}" r="1.6" fill="${SITE_COLOUR}" stroke="#fff" stroke-width="0.6"/>`);
  // Feature labels: the findings' own names, dark with a white halo, each once (Rob, 28 Nov; skill section 6).
  for (const L of plan.labels) {
    if (plan.badges) { out.push(badge(L, plan.label_mm || LABEL_MM)); continue; }
    out.push(`<text x="${f2(L.x)}" y="${f2(L.y)}" font-size="${plan.label_mm || LABEL_MM}" font-weight="700" text-anchor="${L.anchor}"${L.angle ? ` transform="rotate(${f2(L.angle)} ${f2(L.x)} ${f2(L.y)})"` : ""} fill="${INK}" stroke="#fff" stroke-width="0.7" stroke-linejoin="round" paint-order="stroke">${esc(L.text)}</text>`);
  }
  // Band labels, at the top of each ring that draws.
  for (const r of plan.rings.filter((x) => x.draws)) {
    const pts = r.mm.polys.flatMap((p) => p[0]).filter((p) => inBox(p, { x: F.x + 4, y: F.y + 4, w: F.w - 8, h: F.h - 8 }));
    if (!pts.length) continue;
    const [x, y] = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
    out.push(`<text x="${f2(x)}" y="${f2(y - 0.8)}" font-size="2.4" text-anchor="middle" fill="${INK}" stroke="#fff" stroke-width="0.6" paint-order="stroke">${esc(lengthText(r.km * 1000))}</text>`);
  }
  out.push(northArrow(plan.arrow.box));
  out.push(`</g>`);
  return out.join("");
}

// A report map (plan step 2d; skill, section 1): the map face alone, for an A4 page. No ticks, coordinates or panel; the
// north arrow by the corner rule and a simple scale bar (a round length, labelled once, no ratio) in the quieter
// bottom corner. The legend, bands and sources are the page's (caption and key) and the report's back pages.
export function reportMapSvg(plan, { basemap = null, id = "m" } = {}) {
  const F = plan.frame, clip = `frame-${String(id).replace(/[^a-z0-9-]/gi, "")}`;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f2(F.x)} ${f2(F.y)} ${f2(F.w)} ${f2(F.h)}" width="${f2(F.w)}mm" height="${f2(F.h)}mm" font-family="'Public Sans', system-ui, sans-serif">`];
  out.push(`<defs><clipPath id="${clip}"><rect x="${F.x}" y="${F.y}" width="${f2(F.w)}" height="${f2(F.h)}"/></clipPath></defs>`);
  out.push(faceSvg(plan, basemap, clip));
  if (plan.bar) {
    const b = plan.bar.box, w = plan.scale_bar_m * 1000 / plan.scale, h = 1.4, x = b.x + 2.5, y = b.y + b.h - 3.2;
    out.push(`<g class="scale-bar"><rect x="${f2(b.x)}" y="${f2(b.y)}" width="${f2(w + 5)}" height="${f2(b.h)}" rx="0.8" fill="#fff" fill-opacity="0.85"/>`
      + `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w / 2)}" height="${h}" fill="#000"/><rect x="${f2(x + w / 2)}" y="${f2(y)}" width="${f2(w / 2)}" height="${h}" fill="#fff"/>`
      + `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${h}" fill="none" stroke="#000" stroke-width="0.3"/>`
      + `<text x="${f2(x)}" y="${f2(y - 1.3)}" font-size="2.6" fill="${INK}">${esc(lengthText(plan.scale_bar_m))}</text></g>`);
  }
  if (basemap?.missing) out.push(`<text x="${f2(F.x + F.w - 2)}" y="${f2(F.y + 4)}" font-size="2.4" text-anchor="end" fill="#536a75">Basemap not drawn</text>`);
  out.push(`<rect x="${F.x}" y="${F.y}" width="${f2(F.w)}" height="${f2(F.h)}" fill="none" stroke="${INK}" stroke-width="0.35"/>`);
  out.push(`</svg>`);
  return out.join("");
}

// The sources as lines for the panel: one line per publisher, licence and date, naming each layer drawn from it. A
// caveat in brackets that every layer in the line shares (OpenStreetMap's "completeness varies; Tobler's copy, data as
// of …") is printed once; the publisher's name in brackets after a title is dropped, since the line leads with it.
export function sourceLines(sources) {
  const groups = new Map();
  for (const s of sources) {
    const m = String(s.dataset).match(/^(.*?)\s*\(([^()]*)\)\s*$/);
    let base = m ? m[1] : String(s.dataset), tail = m ? m[2] : "";
    if (tail && s.publisher && tail.toLowerCase() === s.publisher.toLowerCase()) tail = "";
    if (s.publisher && /^OpenStreetMap/i.test(s.publisher)) base = base.replace(/^OpenStreetMap:\s*/i, "");
    const licence = s.licence && !/^unknown$/i.test(s.licence) ? s.licence : "licence not stated";
    const date = s.checked_at ? String(s.checked_at).slice(0, 10) : "";
    const k = `${s.publisher}|${licence}|${date}|${tail}`;
    if (!groups.has(k)) groups.set(k, { publisher: s.publisher || "Publisher not stated", licence, date, tail, names: [] });
    groups.get(k).names.push(base);
  }
  return [...groups.values()].sort((a, b) => a.publisher.localeCompare(b.publisher) || a.names[0].localeCompare(b.names[0]))
    .map((g) => `${g.publisher}: ${g.names.join("; ")}${g.tail ? ` (${g.tail})` : ""}. ${cap1(g.licence)}${g.date ? `; queried ${g.date}` : ""}.`);
}
const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// Sources in a few lines for the sheet: who published what's drawn, the attributions their licences ask for, a word
// if any licence isn't open or isn't stated, and where the full list is (the report's appendix).
export function sourcesSummary(sources, basemap = null) {
  const pubs = [...new Set(sources.map((s) => s.publisher).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const osm = sources.some((s) => /openstreetmap/i.test(`${s.publisher} ${s.licence}`)) || !!basemap?.attribution;
  const ogl = sources.some((s) => isOGL(s.licence));
  const odd = sources.some((s) => !["open", "share-alike"].includes(classifyLicence(s.licence).class));
  const parts = [];
  if (pubs.length) parts.push(`Data from ${pubs.join(", ")}.`);
  if (ogl) parts.push(OGL_LINE);
  if (osm) parts.push("© OpenStreetMap contributors (ODbL).");
  if (basemap?.attribution) parts.push("Basemap © OpenFreeMap, OpenMapTiles.");
  else parts.push(`Basemap not drawn${basemap?.missing ? `: ${basemap.missing}` : ""}.`);
  if (odd) parts.push("Some layers' licences aren't standard open licences or aren't stated.");
  parts.push("Each layer, its licence and the date it was queried: the report's Sources and licences appendix.");
  return parts.join(" ");
}

// Shapes as they can be drawn on paper (Rob, 4 Dec: a report took a minute to open on SEPA's river flooding, two
// polygons of 126,000 points and 2,000 holes each, nearly all closer together than a printed line is wide). Points
// under PAPER_MM from the last kept one are dropped, holes that shrink below a few points go (they can't be seen), and
// an outer ring or line keeps its ends. Display only: what a check found was measured on the full shapes before this.
export const PAPER_MM = 0.05;
function thinPath(r, tol, keepEnd) {
  if (r.length < 3) return r;
  const out = [r[0]];
  for (let i = 1; i < r.length - 1; i++) { const q = out[out.length - 1]; if (Math.hypot(r[i][0] - q[0], r[i][1] - q[1]) >= tol) out.push(r[i]); }
  if (keepEnd || out.length > 1) out.push(r[r.length - 1]);
  return out;
}
// A ring or line wholly outside the frame (grown by a margin) can't be seen there, so it goes: a hole out there, or a
// whole polygon whose outer ring is. An outer ring round the frame is never outside it, so a site in a park keeps it.
const FRAME_MARGIN_MM = 5;
const outside = (r, f) => {
  if (!f) return false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const m = FRAME_MARGIN_MM;
  return x1 < f.x - m || x0 > f.x + f.w + m || y1 < f.y - m || y0 > f.y + f.h + m;
};
export function paperThin(s, tol = PAPER_MM, frame = null) {
  return {
    points: s.points,
    lines: s.lines.filter((l) => !outside(l, frame)).map((l) => thinPath(l, tol, true)),
    polys: s.polys.filter((p) => !outside(p[0], frame))
      .map((p) => p.map((r, i) => (i === 0 ? (() => { const t = thinPath(r, tol, true); return t.length >= 4 ? t : r; })() : outside(r, frame) ? [] : thinPath(r, tol, false)))
        .filter((r, i) => i === 0 || r.length >= 4)),
  };
}

// Drops points closer than tol mm to the last kept one (the locator only).
function thin(r, tol) { const out = [r[0]]; for (const p of r.slice(1)) { const q = out.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= tol) out.push(p); } return out.length > 3 ? out : r; }

// ---- from a run record ----------------------------------------------------------------------------------------------

export const SHEET_KINDS = ["site", "around", "topic"];
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

// kind: "site" (map 1, the site fills the frame), "around" (map 2, the site grown by the furthest finding), "topic"
// (one topic's findings; topic = its id). printed: the date the sheet is made (ISO).
export function sheetInputs(record, { kind = "around", topic = null, printed = new Date().toISOString(), locator = null } = {}) {
  const r = record.tobler_run, s = r.site || {};
  const site = record.features.find((f) => f.properties.role === "site");
  const all = record.features.filter((f) => f.properties.role === "evidence");
  const furthestOf = (fs) => Math.max(0, ...fs.map((f) => f.properties.distance_km ?? 0).filter(Number.isFinite));
  const furthestReach = r.reach?.furthest_km ?? r.fetched_to_km ?? 50;
  const t = topic ? topicOf(topic) : null;
  // Which flag each feature is evidence for: the first (most relevant) in the card's order that cites it; else the first
  // that cites a check that read it, whose shapes it takes (only a full run holds those shapes; a link carries the ones
  // cited by id). By id, never by title (js/joins.js).
  const J = runJoins(record);
  // on_sheet: the flags this sheet is about (all of them, or the topic's own on a topic sheet); the key lists these
  // whether or not anything of theirs draws.
  const flags = (r.flags || []).map((fl, i) => ({ id: fl.id || `F-${String(i + 1).padStart(2, "0")}`, risk: String(riskLine(fl) || "").trim(), nearest_km: fl.nearest_km ?? null,
    on_sheet: kind !== "topic" || topicOf(fl.theme || fl.topic) === t }));
  // Legend names: a check's own label for the layer a feature came from, so the legend says "Flood zones", not the
  // service's title; and the layer itself, so two layers with one title are two sources.
  const labelOf = (p) => { const id = J.checksOf(p)[0]; return id ? (r.checks || []).find((c) => c.id === id)?.label || null : null; };
  // Which entity each row is part of (js/joins.js), so a flag's number goes on an entity once, not on every part.
  const groups = entityGroups(record);
  const ranked = all.map((f) => {
    const fl = J.flagOf(f.properties), legend_name = labelOf(f.properties), src = J.sourceOf(f.properties);
    const g = groups.get(f.properties.fid);
    return { ...f, properties: { ...f.properties, ...(fl || {}), ...(legend_name ? { legend_name } : {}), layer: J.layerKey(src || f.properties), ...(g && g.fids.length > 1 ? { entity_group: g.id } : {}) } };
  });
  // A topic sheet draws its topic's own layers and everything its findings cite, whatever topic the citing check
  // files the feature under: F-06 (ground and soil) cites SEPA permits read by an air check (Edinburgh, 28 Nov).
  const onSheet = new Set(flags.filter((fl) => fl.on_sheet).map((fl) => fl.id));
  // The land itself (radon, farmland grade, peat: js/joins.js siteOnlyFids) is on its topic's sheet and the site sheet,
  // not on the sheet around the site (Rob, 9 Dec), which the report's page 1 and the MCP map draw too.
  const siteOnly = kind === "around" ? siteOnlyFids(record) : new Set();
  const evidence = kind === "topic" ? ranked.filter((f) => topicOf(f.properties.theme) === t || onSheet.has(f.properties.flag)) : ranked.filter((f) => !siteOnly.has(f.properties.fid));
  // A topic sheet reaches its furthest finding (skill, section 2), not the furthest thing found: with the whole run
  // to hand, context far out would otherwise shrink the map. With no finding in the topic, the furthest feature.
  const cited = evidence.filter((f) => f.properties.flag);
  // A topic sheet with no finding but the land itself on the site (series and report, 9 Dec) frames the site, not the
  // furthest thing the topic found.
  const landHere = kind === "topic" && !cited.length ? (() => { const so = siteOnlyFids(record); return evidence.filter((f) => so.has(f.properties.fid)); })() : [];
  const extent_km = kind === "site" ? 0 : Math.min(furthestOf(kind === "topic" && cited.length ? cited : landHere.length ? landHere : evidence) || (kind === "around" ? Math.min(furthestReach, 1) : 0.5), furthestReach);
  const rings = (r.reach?.ladder || []).filter((v) => v <= extent_km * 1.5 + 1e-9);
  const place = s.name || "The site";
  const what = kind === "site" ? "on the site" : kind === "around" ? "around the site" : topicInfo(t).label.toLowerCase();
  const assetWord = s.asset_label && !s.asset_assumed ? ` ${s.asset_label}` : "";
  const notes = [];
  if (kind === "topic" && !evidence.length) notes.push(`Nothing from this theme's checks is in this analysis's shared shapes.`);
  // From a link (js/share.js), only the shapes behind the findings travelled. Said on the sheet: not drawn isn't not found.
  if (r.shared && Number.isFinite(r.evidence_total) && r.evidence_total > all.length) notes.push(`Drawn from a shared link: ${all.length} of the ${r.evidence_total} features found (those the findings cite, and those on the site). Open the sheet from the analysis in Tobler for all of them.`);
  const skill = typeof r.skill === "string" ? r.skill : `${r.skill?.name || "ntr-screening"}${r.skill?.version ? ` ${r.skill.version}` : ""}`;
  return {
    site, evidence, rings_km: rings, extent_km, pc: r.presentation_crs || null, locator, flags,
    // A search area (the site's outline wasn't found): dashed, and named for what it is (20 Nov).
    ...(s.role === "search_area" ? { site_label: "The search area", dashed_site: true } : {}),
    title: `${place}${assetWord}: ${what}`,
    subtitle: [s.asset_label ? `${cap(s.asset_label)}${s.asset_assumed ? " (assumed)" : ""}` : null, s.area_km2 ? areaMetric(s.area_km2) : null].filter(Boolean).join(" · "),
    notes,
    small: [`Run ${r.id || "not recorded"}${r.finished_at ? ` · screened ${String(r.finished_at).slice(0, 10)}` : ""} · skill ${skill} · cartography 1.0 · printed ${printed.slice(0, 10)} · A3 · asktobler.com`],
  };
}
// The map series (plan step 2c): on the site, around the site, then one sheet per topic with a finding, in the card's
// order (the topic of F-01 first), then one per topic with the land itself on the site and no finding (radon, farmland
// grade, peat; Rob, 9 Dec 20:13), as the report's topic pages (js/report.js topicPages). [{ kind, topic, label }]
export function seriesSheets(record) {
  const out = [{ kind: "site", topic: null, label: "On the site" }, { kind: "around", topic: null, label: "Around the site" }];
  const seen = new Set();
  for (const fl of record.tobler_run.flags || []) {
    if (!fl.theme && !fl.topic) continue;
    const t = topicOf(fl.theme || fl.topic);
    if (seen.has(t)) continue;
    seen.add(t);
    out.push({ kind: "topic", topic: t, label: topicInfo(t).label });
  }
  const land = landItselfTopics(record, topicOf).filter((t) => !seen.has(t));
  for (const t of land) out.push({ kind: "topic", topic: t, label: topicInfo(t).label });
  return out;
}
