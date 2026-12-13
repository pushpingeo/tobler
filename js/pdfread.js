// Reading a PDF the person drops (13 Dec 2026; Rob's yes 16:33 and 17:07: claude/pdf-drop-design-2026-12-13.md and
// claude/document-readers-and-check-claims-design-2026-12-08.md in the claude.ai project). Two things come out:
// - **GeoPDF map pages** (ISO 32000 georeferencing, as ArcGIS and QGIS export): each map frame's control points and
//   coordinate system (pdf-lib reads them: pdf.js doesn't expose them), and what's drawn in it, layer by layer (pdf.js:
//   the optional content groups Acrobat calls Layers). Drawings become shapes in the map's own projected coordinates,
//   with its WKT, and go through the site-file reader like a shapefile with a .prj (js/fileimport.js), so the datum
//   transformation is chosen from the EPSG registry for where the data is (invariant 1). Nothing here shifts a datum.
// - **The text**, page by page, for reading what's proposed (later; the person is told before any text leaves the page).
// Geometry here is plane geometry on the map's own grid: fitting page to grid from the control points, joining strokes
// end to end, closing a boundary along the map frame. Nothing is measured on the Earth here (invariant 2: sizes come
// from js/measure.js once the shapes are in WGS 84). The model never sees a coordinate (invariant 3).
// No DOM: runs in the page and in Node (the MCP engine, the tests). The libraries load only when a PDF arrives.

export const PDF_MAX_PAGES_TEXT = 300; // text read from at most this many pages
export const FIT_MAX_RESIDUAL_M = 2; // a map frame whose control points don't fit a plane this well isn't used
export const JOIN_TOL_PAGE = 0.6; // page units (points, 1/72 in) within which two stroke ends are the same point

let libs = null;
async function loadLibs() {
  if (libs) return libs;
  const [pdfjs, pdflib] = await Promise.all([import("./vendor/pdf.js"), import("./vendor/pdf-lib.js")]);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.js", import.meta.url).href;
  return (libs = { pdfjs, pdflib });
}

// ---- georeferencing -----------------------------------------------------------------------------------------
// Each map frame (viewport) on a page: its box on the page, control points (GPTS, latitude and longitude on the WKT's
// own geographic system; LPTS, the same points as fractions of the box) and the WKT.
export function viewportsOf(doc, pdflib, pageIndex) {
  const { PDFName, PDFRef, PDFString, PDFHexString } = pdflib;
  const L = (o) => (o instanceof PDFRef ? doc.context.lookup(o) : o);
  const nums = (a) => L(a)?.asArray?.().map((x) => L(x)?.asNumber?.()) || null;
  const str = (s) => { s = L(s); return s instanceof PDFString || s instanceof PDFHexString ? s.decodeText() : s ? String(s) : ""; };
  const node = doc.getPages()[pageIndex]?.node;
  const vp = node && L(node.get(PDFName.of("VP")));
  if (!vp?.asArray) return [];
  const out = [];
  for (const v0 of vp.asArray()) {
    const v = L(v0), m = L(v?.get(PDFName.of("Measure")));
    if (!m || String(m.get(PDFName.of("Subtype"))) !== "/GEO") continue;
    const g = L(m.get(PDFName.of("GCS")));
    const wkt = str(g?.get(PDFName.of("WKT"))), epsg = L(g?.get(PDFName.of("EPSG")))?.asNumber?.() || null;
    const bbox = nums(v.get(PDFName.of("BBox"))), gpts = nums(m.get(PDFName.of("GPTS"))), lpts = nums(m.get(PDFName.of("LPTS")));
    if (!bbox || !gpts || !lpts || gpts.length !== lpts.length || gpts.length < 6 || (!wkt && !epsg)) continue;
    out.push({ name: str(v.get(PDFName.of("Name"))).replace(/\0/g, "").trim() || `Map frame ${out.length + 1}`, bbox, gpts, lpts, wkt, epsg });
  }
  return out;
}

// Page to grid: a least-squares affine fit through the control points, projected on the WKT's own datum (projection
// only, as a .prj is read). Returns the fit, its worst residual in grid units, and the frame's box on the page.
export function fitViewport(vp, project) {
  const [x0, y0, x1, y1] = vp.bbox;
  const pairs = [];
  for (let i = 0; i < vp.gpts.length / 2; i++) {
    const [E, N] = project([vp.gpts[2 * i + 1], vp.gpts[2 * i]]);
    pairs.push({ px: x0 + vp.lpts[2 * i] * (x1 - x0), py: y0 + vp.lpts[2 * i + 1] * (y1 - y0), E, N });
  }
  const solve = (key) => {
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], r = [0, 0, 0];
    for (const p of pairs) { const v = [p.px, p.py, 1]; for (let i = 0; i < 3; i++) { r[i] += v[i] * p[key]; for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j]; } }
    for (let i = 0; i < 3; i++) {
      let m = i; for (let k = i + 1; k < 3; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k;
      [A[i], A[m]] = [A[m], A[i]]; [r[i], r[m]] = [r[m], r[i]];
      if (!A[i][i]) return null;
      for (let k = 0; k < 3; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j < 3; j++) A[k][j] -= f * A[i][j]; r[k] -= f * r[i]; }
    }
    return r.map((v, i) => v / A[i][i]);
  };
  const a = solve("E"), b = solve("N");
  if (!a || !b) return null;
  const to = ([x, y]) => [a[0] * x + a[1] * y + a[2], b[0] * x + b[1] * y + b[2]];
  const residual = Math.max(...pairs.map((p) => { const [E, N] = to([p.px, p.py]); return Math.hypot(E - p.E, N - p.N); }));
  const scale = Math.hypot(a[0], b[0]); // grid units per page unit along x
  const frame = { minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minY: Math.min(y0, y1), maxY: Math.max(y0, y1) };
  return { to, residual, scale, frame };
}

// ---- drawings by layer ---------------------------------------------------------------------------------------
const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const app = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

// Every path and every short text run (a marker glyph) on a page, in page coordinates, with the layer it's drawn in.
// pdf.js 6's constructPath: [paint op, [path data], bounds]; path data is 0 moveTo x y, 1 lineTo x y, 2 curveTo
// (6 numbers), 3 quadraticCurveTo (4), 4 closePath. Curves keep their end points only (screening scale).
export function drawingsOf(ops, OPS, layerName) {
  let ctm = [1, 0, 0, 1, 0, 0], tm = [1, 0, 0, 1, 0, 0], lm = tm, size = 1, clip = null;
  const stack = [], ocs = [], paths = [], marks = [];
  const layer = () => layerName([...ocs].reverse().find(Boolean));
  const CLIP_ONLY = OPS.endPath;
  for (let i = 0; i < ops.fnArray.length; i++) {
    const f = ops.fnArray[i], a = ops.argsArray[i];
    if (f === OPS.save) stack.push({ ctm, clip });
    else if (f === OPS.restore) { const s0 = stack.pop(); if (s0) ({ ctm, clip } = s0); }
    else if (f === OPS.transform) ctm = mul(a, ctm);
    else if (f === OPS.paintFormXObjectBegin) { stack.push({ ctm, clip }); if (a?.[0]) ctm = mul(Array.from(a[0]), ctm); }
    else if (f === OPS.paintFormXObjectEnd) { const s0 = stack.pop(); if (s0) ({ ctm, clip } = s0); }
    else if (f === OPS.beginMarkedContentProps) ocs.push(a?.[0] === "OC" && a[1]?.id ? a[1].id : null);
    else if (f === OPS.beginMarkedContent) ocs.push(null);
    else if (f === OPS.endMarkedContent) ocs.pop();
    else if (f === OPS.beginText) { tm = lm = [1, 0, 0, 1, 0, 0]; }
    else if (f === OPS.setFont) size = +a?.[1] || 1;
    else if (f === OPS.setTextMatrix) { tm = lm = Array.from(a?.[0]?.length === 6 ? a[0] : a); }
    else if (f === OPS.moveText || f === OPS.setLeadingMoveText) { lm = [lm[0], lm[1], lm[2], lm[3], lm[4] + a[0] * lm[0] + a[1] * lm[2], lm[5] + a[0] * lm[1] + a[1] * lm[3]]; tm = lm; }
    else if (f === OPS.showText || f === OPS.showSpacedText) {
      const glyphs = (a?.[0] || []).filter((g) => g && typeof g === "object");
      const chars = glyphs.map((g) => g.unicode || "").join("").trim();
      if (chars.length && chars.length <= 2) {
        // A marker: its glyph box, centred on its advance and on half an em above the baseline (how map exports set
        // marker fonts), on the page through the text and graphics matrices.
        const adv = glyphs.reduce((s, g) => s + (g.width || 0), 0) / 1000 * size;
        const m = mul(tm, ctm);
        const c = app(m, adv / 2, size / 2);
        const em = Math.hypot(m[0], m[1]) * size; // the glyph's size on the page
        marks.push({ layer: layer(), at: c, em, chars });
      }
    } else if (f === OPS.constructPath) {
      const data = a?.[1]?.[0] || [];
      if (a?.[0] === CLIP_ONLY) {
        // A clipping path draws nothing; a rectangular one is where the map is cut off (the frame a boundary that runs
        // off the map is closed along).
        const q = []; for (let k = 0; k + 2 < data.length + 1 && k < data.length;) { const op = data[k]; if (op === 0 || op === 1) { q.push(app(ctm, data[k + 1], data[k + 2])); k += 3; } else if (op === 4) k += 1; else { q.length = 0; break; } }
        const xs = q.map((v) => v[0]), ys = q.map((v) => v[1]);
        const box = q.length >= 4 && q.length <= 5 && q.every(([x, y]) => [Math.min(...xs), Math.max(...xs)].some((v) => Math.abs(v - x) < 0.01) && [Math.min(...ys), Math.max(...ys)].some((v) => Math.abs(v - y) < 0.01))
          ? { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) } : null;
        if (box) clip = clip ? { minX: Math.max(clip.minX, box.minX), maxX: Math.min(clip.maxX, box.maxX), minY: Math.max(clip.minY, box.minY), maxY: Math.min(clip.maxY, box.maxY) } : box;
        continue;
      }
      const lyr = layer();
      let cur = null;
      for (let k = 0; k < data.length;) {
        const op = data[k];
        if (op === 0) { cur = { layer: lyr, paint: a[0], clip, pts: [app(ctm, data[k + 1], data[k + 2])], closed: false }; paths.push(cur); k += 3; }
        else if (op === 1) { cur?.pts.push(app(ctm, data[k + 1], data[k + 2])); k += 3; }
        else if (op === 2) { cur?.pts.push(app(ctm, data[k + 5], data[k + 6])); k += 7; }
        else if (op === 3) { cur?.pts.push(app(ctm, data[k + 3], data[k + 4])); k += 5; }
        else if (op === 4) { if (cur) cur.closed = true; k += 1; }
        else break;
      }
    }
  }
  return { paths: paths.filter((p) => p.pts.length >= 2), marks };
}

// ---- shapes from strokes -------------------------------------------------------------------------------------
const same = (a, b, tol) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;
const ringArea = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return s / 2; };
function inRing(p, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Which edge of the frame a page point lies on (within tol), or null.
function edgeOf(p, fr, tol) {
  if (Math.abs(p[1] - fr.minY) <= tol) return "bottom";
  if (Math.abs(p[0] - fr.maxX) <= tol) return "right";
  if (Math.abs(p[1] - fr.maxY) <= tol) return "top";
  if (Math.abs(p[0] - fr.minX) <= tol) return "left";
  return null;
}
// Position along the frame's outline, anticlockwise from the bottom-left corner, for walking round it.
function alongFrame(p, fr) {
  const w = fr.maxX - fr.minX, h = fr.maxY - fr.minY, e = edgeOf(p, fr, Infinity);
  const dB = Math.abs(p[1] - fr.minY), dR = Math.abs(p[0] - fr.maxX), dT = Math.abs(p[1] - fr.maxY), dL = Math.abs(p[0] - fr.minX);
  const m = Math.min(dB, dR, dT, dL);
  void e;
  if (m === dB) return p[0] - fr.minX;
  if (m === dR) return w + (p[1] - fr.minY);
  if (m === dT) return w + h + (fr.maxX - p[0]);
  return 2 * w + h + (fr.maxY - p[1]);
}
function frameWalk(from, to, fr) {
  // The corners met walking anticlockwise from `from` to `to` along the frame.
  const w = fr.maxX - fr.minX, h = fr.maxY - fr.minY, P = 2 * (w + h);
  const corners = [[w, [fr.maxX, fr.minY]], [w + h, [fr.maxX, fr.maxY]], [2 * w + h, [fr.minX, fr.maxY]], [P, [fr.minX, fr.minY]]];
  let a = alongFrame(from, fr), b = alongFrame(to, fr);
  if (b < a) b += P;
  const out = [];
  for (const lap of [0, P]) for (const [s, c] of corners) if (s + lap > a && s + lap < b) out.push(c);
  return out;
}

// A point outside or on the frame, moved onto it (for ordering pieces round the frame).
const toFrame = (p, fr) => {
  const x = Math.min(Math.max(p[0], fr.minX), fr.maxX), y = Math.min(Math.max(p[1], fr.minY), fr.maxY);
  const d = [Math.abs(y - fr.minY), Math.abs(x - fr.maxX), Math.abs(y - fr.maxY), Math.abs(x - fr.minX)], m = Math.min(...d);
  return m === d[0] ? [x, fr.minY] : m === d[1] ? [fr.maxX, y] : m === d[2] ? [x, fr.maxY] : [fr.minX, y];
};
const outside = (p, fr, tol) => p[0] < fr.minX + tol || p[0] > fr.maxX - tol || p[1] < fr.minY + tol || p[1] > fr.maxY - tol;
// Sutherland-Hodgman: a ring cut to the frame.
function clipRing(ring, fr) {
  let pts = ring.slice(0, -1);
  const edges = [[(p) => p[0] >= fr.minX, (a, b) => { const t = (fr.minX - a[0]) / (b[0] - a[0]); return [fr.minX, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[0] <= fr.maxX, (a, b) => { const t = (fr.maxX - a[0]) / (b[0] - a[0]); return [fr.maxX, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[1] >= fr.minY, (a, b) => { const t = (fr.minY - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), fr.minY]; }],
    [(p) => p[1] <= fr.maxY, (a, b) => { const t = (fr.maxY - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), fr.maxY]; }]];
  for (const [ins, cut] of edges) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i];
      if (ins(b)) { if (!ins(a)) out.push(cut(a, b)); out.push(b); } else if (ins(a)) out.push(cut(a, b));
    }
    pts = out;
    if (!pts.length) return null;
  }
  return pts.length >= 3 ? [...pts, pts[0]] : null;
}

// Rings and lines from one layer's strokes in one frame, in page coordinates. Strokes that meet end to end are joined;
// a joined line whose two ends lie on the frame is closed along it (the boundary runs off the map), the shorter way
// round, and said. Filled paths are areas as drawn.
// Strokes joined end to end where their ends lie within tol, by an index of their ends. The same choices as testing
// every stroke in turn (kept so shapes don't change): chains start from the last stroke; at each step the earliest
// unused stroke that touches either end of the chain joins, tried tail-to-start, tail-to-end, head-to-end, head-to-start.
export function joinStrokes(strokes, tol) {
  const key = (x, y) => `${x},${y}`;
  const cellOf = (p) => [Math.floor(p[0] / tol), Math.floor(p[1] / tol)];
  const index = new Map(); // cell -> stroke numbers with an end there
  const add = (i, p) => { const [cx, cy] = cellOf(p); const k = key(cx, cy); if (!index.has(k)) index.set(k, []); index.get(k).push(i); };
  strokes.forEach((q, i) => { add(i, q[0]); add(i, q.at(-1)); });
  const used = new Uint8Array(strokes.length);
  const near = (p, into) => { const [cx, cy] = cellOf(p); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of index.get(key(cx + dx, cy + dy)) || []) if (!used[i]) into.add(i); };
  const chains = [];
  for (let s = strokes.length - 1; s >= 0; s--) {
    if (used[s]) continue;
    used[s] = 1;
    let c = strokes[s];
    for (;;) {
      const cand = new Set(); near(c.at(-1), cand); near(c[0], cand);
      let joined = false;
      for (const i of [...cand].sort((x, y) => x - y)) {
        const q = strokes[i];
        if (same(c.at(-1), q[0], tol)) c = c.concat(q.slice(1));
        else if (same(c.at(-1), q.at(-1), tol)) c = c.concat(q.slice(0, -1).reverse());
        else if (same(c[0], q.at(-1), tol)) c = q.concat(c.slice(1));
        else if (same(c[0], q[0], tol)) c = q.slice().reverse().concat(c.slice(1));
        else continue;
        used[i] = 1; joined = true; break;
      }
      if (!joined) break;
    }
    chains.push(c);
  }
  return chains;
}

export function shapesFrom(paths, frame, tol = JOIN_TOL_PAGE) {
  const rings = [], lines = [], notes = [];
  const open = [];
  for (const p of paths) {
    const pts = p.pts.slice();
    const fill = p.paint !== undefined && p.paint !== 20 && p.paint !== 21; // anything but stroke / closeStroke fills
    if (p.closed || same(pts[0], pts.at(-1), tol)) { if (!same(pts[0], pts.at(-1), 0)) pts.push(pts[0]); if (pts.length >= 4) rings.push({ pts, filled: fill }); continue; }
    if (fill && pts.length >= 3) { pts.push(pts[0]); rings.push({ pts, filled: true }); continue; }
    open.push(pts);
  }
  // Join open strokes end to end. Stroke ends are indexed in a grid of cells the size of the tolerance, so a map with
  // tens of thousands of strokes (a national map's coastline: 66,000 on the Crown Estate's OTNR map) joins in about
  // linear time; comparing every stroke with every other took minutes there (13 Dec).
  const chains = joinStrokes(open, tol);
  // Chains that close, close; chains whose ends both lie on the frame are closed along it.
  const ftol = Math.max(tol * 2, 1.5);
  let framed = 0;
  // Pieces of one boundary cut by the frame: join chain ends that meet along the frame, in order round it.
  const onFrame = chains.filter((c) => !same(c[0], c.at(-1), tol) && outside(c[0], frame, ftol) && outside(c.at(-1), frame, ftol));
  const rest = chains.filter((c) => !onFrame.includes(c));
  for (const c of rest) {
    if (same(c[0], c.at(-1), tol)) { c.push(c[0]); if (c.length >= 4) rings.push({ pts: c, filled: false }); }
    else lines.push(c);
  }
  if (onFrame.length) {
    // Walk: from a piece's end, the next piece is the one whose start comes next going round the frame (anticlockwise);
    // try both directions of travel and keep the closed ring with the smaller area (the inside of a boundary cut by the
    // frame is the side away from the rest of the map).
    const build = (pieces) => {
      const left = pieces.slice(), ring = [];
      let cur = left.shift();
      ring.push(...cur);
      const P = 2 * ((frame.maxX - frame.minX) + (frame.maxY - frame.minY));
      while (true) {
        const endF = toFrame(cur.at(-1), frame), endAt = alongFrame(endF, frame);
        let best = null, bestD = Infinity;
        let dStart = alongFrame(toFrame(ring[0], frame), frame) - endAt; if (dStart < 0) dStart += P;
        for (const q of left) { let d = alongFrame(toFrame(q[0], frame), frame) - endAt; if (d < 0) d += P; if (d < bestD) { bestD = d; best = q; } }
        if (!best || dStart <= bestD) { ring.push(endF, ...frameWalk(endF, toFrame(ring[0], frame), frame), toFrame(ring[0], frame), ring[0]); break; }
        const nf = toFrame(best[0], frame);
        ring.push(endF, ...frameWalk(endF, nf, frame), nf, ...best);
        left.splice(left.indexOf(best), 1); cur = best;
      }
      return clipRing(ring, frame) || ring;
    };
    const a = build(onFrame), b = build(onFrame.map((c) => c.slice().reverse()).reverse());
    const pick = Math.abs(ringArea(a)) <= Math.abs(ringArea(b)) ? a : b;
    rings.push({ pts: pick, filled: false, framed: true });
    framed = onFrame.length;
  }
  if (framed) notes.push("closed along the map frame: the boundary runs off this map, so its outline here stops at the frame");
  return { rings, lines, notes };
}

// Polygons (outer rings with the rings inside them as holes) from a set of rings.
export function polygonsFrom(rings) {
  const box = (pts) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
  const rs = rings.map((r) => ({ ...r, area: Math.abs(ringArea(r.pts)), box: box(r.pts) })).sort((a, b) => b.area - a.area);
  const depth = rs.map(() => 0), parent = rs.map(() => -1);
  // A ring can only lie in a ring whose box holds its box: tested first, so tens of thousands of rings stay quick.
  const holds = (o, i) => o[0] <= i[0] && o[1] <= i[1] && o[2] >= i[2] && o[3] >= i[3];
  for (let i = 0; i < rs.length; i++) for (let j = i - 1; j >= 0; j--) if (holds(rs[j].box, rs[i].box) && inRing(rs[i].pts[0], rs[j].pts) && inRing(rs[i].pts[Math.floor(rs[i].pts.length / 2)], rs[j].pts)) { parent[i] = j; depth[i] = depth[j] + 1; break; }
  const polys = [];
  rs.forEach((r, i) => { if (depth[i] % 2 === 0) polys.push({ outer: r, holes: [], i }); });
  rs.forEach((r, i) => { if (depth[i] % 2 === 1) polys.find((p) => p.i === parent[i])?.holes.push(r); });
  return polys;
}

// ---- the whole file -----------------------------------------------------------------------------------------
// layers: [{ name, page, frame, kind: "polygon"|"line"|"point", rows: [{ geometry (grid coordinates), props }], wkt,
// epsg, accuracy_m, notes }]. text: [{ page, text }]. notes: words for the card.
// projectFor(vp) returns a function from [lon, lat] on the WKT's own datum to its grid: the caller's (js/fileimport.js,
// which reads the person's files in their own CRS; invariant 10's allow-list), so no projection is built here.
export async function readPdf(bytes, { projectFor, text = true } = {}) {
  const { pdfjs, pdflib } = await loadLibs();
  const notes = [];
  const data = new Uint8Array(bytes);
  const pdoc = await pdflib.PDFDocument.load(data, { ignoreEncryption: true, updateMetadata: false });
  const doc = await pdfjs.getDocument({ data: data.slice(), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const pages = doc.numPages;
  let layerNames = {};
  try { const oc = await doc.getOptionalContentConfig(); if (oc) layerNames = Object.fromEntries([...oc].map(([id, g]) => [id, String(g?.name || "").replace(/\0/g, "").trim()])); } catch { /* no layers */ }
  const nameOf = (id) => (id && layerNames[id]) || "Unnamed layer";
  const layers = [], textOut = [];
  for (let pi = 0; pi < pages; pi++) {
    const page = await doc.getPage(pi + 1);
    if (text && pi < PDF_MAX_PAGES_TEXT) {
      try { const tc = await page.getTextContent(); textOut.push({ page: pi + 1, text: tc.items.map((t) => t.str + (t.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+\n/g, "\n").trim() }); } catch { /* unreadable text */ }
    }
    const vps = viewportsOf(pdoc, pdflib, pi);
    if (!vps.length) continue;
    const fits = [];
    for (const vp of vps) {
      let project = null;
      try { project = projectFor(vp); } catch { notes.push(`Page ${pi + 1}, ${vp.name}: its coordinate system couldn't be read, so it's not used`); continue; }
      const fit = fitViewport(vp, project);
      if (!fit) { notes.push(`Page ${pi + 1}, ${vp.name}: its control points don't define a map, so it's not used`); continue; }
      if (fit.residual > FIT_MAX_RESIDUAL_M) { notes.push(`Page ${pi + 1}, ${vp.name}: its control points disagree by ${fit.residual.toFixed(1)} m, so it's not used`); continue; }
      fits.push({ ...vp, ...fit });
    }
    if (!fits.length) continue;
    const ops = await page.getOperatorList();
    const { paths, marks } = drawingsOf(ops, pdfjs.OPS, nameOf);
    // Each drawing belongs to the frame it lies in; where frames overlap, the more detailed one (fewer metres a point).
    const byScale = fits.slice().sort((a, b) => a.scale - b.scale);
    const inside = (f, [x, y]) => x >= f.frame.minX - 1 && x <= f.frame.maxX + 1 && y >= f.frame.minY - 1 && y <= f.frame.maxY + 1;
    const frameOf = (pts) => byScale.find((f) => pts.filter((p) => inside(f, p)).length * 2 > pts.length);
    const groups = new Map();
    const put = (f, name, kind, row) => { const k = `${f.name}|${name}`; if (!groups.has(k)) groups.set(k, { f, name, paths: [], marks: [] }); groups.get(k)[kind].push(row); };
    for (const p of paths) { const f = frameOf(p.pts); if (f && !/^image$/i.test(p.layer)) put(f, p.layer, "paths", p); }
    for (const m of marks) { const f = frameOf([m.at]); if (f) put(f, m.layer, "marks", m); }
    // A layer drawn in two frames is kept from the more detailed one only.
    const best = new Map();
    for (const g of groups.values()) { const cur = best.get(g.name); if (!cur || g.f.scale < cur.f.scale) best.set(g.name, g); }
    const res = (f) => Math.max(f.residual, 0);
    for (const g of best.values()) {
      const f = g.f, to = f.to, base = { page: pi + 1, frame: f.name, wkt: f.wkt, epsg: f.epsg };
      const pageM = f.scale; // grid metres per page point
      // Close along the clip the layer was drawn through (the map is cut off there), or the frame's box.
      const clips = new Map(); for (const p of g.paths) if (p.clip) { const k = JSON.stringify(p.clip); clips.set(k, (clips.get(k) || 0) + 1); }
      const clipBox = clips.size ? JSON.parse([...clips].sort((a, b) => b[1] - a[1])[0][0]) : f.frame;
      const { rings, lines, notes: sn } = shapesFrom(g.paths, clipBox);
      const polys = polygonsFrom(rings);
      const lnotes = sn.slice();
      const acc = Math.max(1, Math.round((res(f) + pageM * 0.5) * 10) / 10); // half a point on the page, plus the fit
      if (polys.length) layers.push({ ...base, name: g.name, kind: "polygon", accuracy_m: acc, notes: lnotes,
        rows: polys.map((p, i) => ({ geometry: { type: "Polygon", coordinates: [p.outer.pts.map(to), ...p.holes.map((h) => h.pts.map(to))] }, props: { name: polys.length > 1 ? `${g.name} ${i + 1}` : g.name, layer: g.name, page: pi + 1, ...(p.outer.framed ? { framed: true } : {}) } })) });
      if (lines.length) layers.push({ ...base, name: polys.length ? `${g.name} (lines)` : g.name, kind: "line", accuracy_m: acc, notes: [],
        rows: lines.map((l, i) => ({ geometry: { type: "LineString", coordinates: l.map(to) }, props: { name: `${g.name} ${i + 1}`, layer: g.name, page: pi + 1 } })) });
      if (g.marks.length) {
        // Two glyphs drawn on one spot (a marker and its overlay) are one point.
        // Where several glyphs make one symbol (Esri's turbine "E" with a "!" over it), the smallest one's centre is
        // used (the overlay sits on the point; at Barachander the two differ by 1.6 points on the page, about 11 m).
        const pts = [];
        for (const m of g.marks.slice().sort((a, b) => a.em - b.em)) if (!pts.some((q) => same(q.at, m.at, Math.max(q.em, m.em) * 0.6))) pts.push(m);
        const macc = Math.max(acc, Math.round(Math.max(...pts.map((m) => m.em)) * pageM / 2)); // a marker's centre is known to about half its size
        layers.push({ ...base, name: polys.length || lines.length ? `${g.name} (markers)` : g.name, kind: "point", accuracy_m: macc,
          notes: [`points read from the map's symbols, good to about ${macc} m`],
          rows: pts.map((m, i) => ({ geometry: { type: "Point", coordinates: to(m.at) }, props: { name: `${g.name} ${i + 1}`, layer: g.name, page: pi + 1 } })) });
      }
    }
  }
  await (doc.destroy?.() ?? doc.cleanup?.())?.catch?.(() => {});
  return { pages, layers, text: textOut, notes };
}
