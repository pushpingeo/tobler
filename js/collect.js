// No imports, so a share link and the data pack can use it without loading turf.
// Several shapes of one kind as one multi-part shape: a collect, never a union (an entity's parts in the data pack and
// a share link; Fable, step 6: a union would redraw shared edges and cost geometry on the main thread). Shapes of
// mixed kinds: null (the caller keeps them apart).
export function collectShapes(geoms) {
  const gs = (geoms || []).filter((g) => g?.coordinates);
  if (!gs.length) return null;
  const fam = (g) => g.type.replace(/^Multi/, "");
  const kinds = new Set(gs.map(fam));
  if (kinds.size !== 1) return null;
  const k = [...kinds][0];
  if (gs.length === 1) return gs[0];
  return { type: `Multi${k}`, coordinates: gs.flatMap((g) => (/^Multi/.test(g.type) ? g.coordinates : [g.coordinates])) };
}

// A geometry cut to a box [w, s, e, n], for carrying and drawing only: nothing is measured on what's left, and a cut
// edge runs along the box. An area cut this way carries the box (cut_box, js/share.js), so nobody draws that edge as if
// it were the area's boundary (cutEdges, below). Points come back as they are; null where nothing of it is inside.
export function cutToBox(g, [w, s, e, n]) {
  // One side of the box at a time: which coordinate, its limit, and which way is in.
  const sides = [[0, w, 1], [0, e, -1], [1, s, 1], [1, n, -1]];
  const cross = (a, b, k, v) => { const t = (v - a[k]) / (b[k] - a[k]); const p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; p[k] = v; return p; };
  const ring = (r) => {
    let pts = r.slice(0, -1);
    for (const [k, v, d] of sides) {
      const inside = (p) => d * (p[k] - v) >= 0, out = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[(i || pts.length) - 1], b = pts[i];
        if (inside(a) !== inside(b)) out.push(cross(a, b, k, v));
        if (inside(b)) out.push(b);
      }
      pts = out;
    }
    return pts.length >= 3 ? [...pts, pts[0]] : null;
  };
  const poly = (p) => { const outer = ring(p[0]); return outer ? [outer, ...p.slice(1).map(ring).filter(Boolean)] : null; };
  // A line leaves in pieces: each run of it that's inside.
  const line = (l) => {
    let parts = [l];
    for (const [k, v, d] of sides) {
      const inside = (p) => d * (p[k] - v) >= 0, next = [];
      for (const part of parts) {
        let run = inside(part[0]) ? [part[0]] : null;
        for (let i = 1; i < part.length; i++) {
          const a = part[i - 1], b = part[i];
          if (inside(a) !== inside(b)) { const x = cross(a, b, k, v); if (run) { run.push(x); next.push(run); run = null; } else run = [x]; }
          if (inside(b)) (run ||= []).push(b);
        }
        if (run) next.push(run);
      }
      parts = next.filter((p) => p.length > 1);
    }
    return parts;
  };
  if (/Polygon$/.test(g.type)) {
    const ps = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map(poly).filter(Boolean);
    return !ps.length ? null : ps.length === 1 ? { type: "Polygon", coordinates: ps[0] } : { type: "MultiPolygon", coordinates: ps };
  }
  if (/LineString$/.test(g.type)) {
    const ls = (g.type === "LineString" ? [g.coordinates] : g.coordinates).flatMap(line);
    return !ls.length ? null : ls.length === 1 ? { type: "LineString", coordinates: ls[0] } : { type: "MultiLineString", coordinates: ls };
  }
  return g;
}

// Is a point on one of a box's sides? A cut puts its points exactly there, so this is equality, not a tolerance.
export const onBox = (p, [w, s, e, n]) => p[0] === w || p[0] === e || p[1] === s || p[1] === n;

// A cut area's outline in two: its real boundary, and the edges the cut made along the box. { real, cut }, each a
// MultiLineString, or null where there's none.
export function cutEdges(g, [w, s, e, n]) {
  const along = (a, b) => [[0, w], [0, e], [1, s], [1, n]].some(([k, v]) => a[k] === v && b[k] === v);
  const out = { real: [], cut: [] };
  for (const r of g?.type === "Polygon" ? g.coordinates : g?.type === "MultiPolygon" ? g.coordinates.flat() : []) {
    const runs = [];
    for (let i = 1; i < r.length; i++) {
      const kind = along(r[i - 1], r[i]) ? "cut" : "real", last = runs.at(-1);
      if (last?.kind === kind) last.pts.push(r[i]); else runs.push({ kind, pts: [r[i - 1], r[i]] });
    }
    // The ring's start is anywhere on it: a run that carries on over the start is one line.
    if (runs.length > 1 && runs[0].kind === runs.at(-1).kind) { const tail = runs.pop(); runs[0].pts = [...tail.pts, ...runs[0].pts.slice(1)]; }
    for (const x of runs) out[x.kind].push(x.pts);
  }
  const lines = (ls) => (ls.length ? { type: "MultiLineString", coordinates: ls } : null);
  return { real: lines(out.real), cut: lines(out.cut) };
}

// For a map library that outlines whatever area it's given: the same features, and beside each cut area a line feature
// (outline: true, the same id) with its real boundary only. The line layer then leaves out what has a cut_box.
export function withOutlines(features) {
  return features.flatMap((f) => {
    const box = f.properties?.cut_box, real = box ? cutEdges(f.geometry, box).real : null;
    if (!real) return [f];
    const { cut_box, ...properties } = f.properties;
    return [f, { ...f, properties: { ...properties, outline: true }, geometry: real }];
  });
}
// What a reader is told where a cut edge is in view.
export const OPEN_SIDE = "An area with no outline along one side carries on past it: a shared link holds each area only as far as its check looked, or 1 km if that's further.";
