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
