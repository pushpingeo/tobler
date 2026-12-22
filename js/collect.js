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
// edge runs along the box. Points come back as they are; null where nothing of it is inside.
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
