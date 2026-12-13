// Picking the site from a dropped file, layer by layer (Rob, 13 Dec: "way too much text"; the picker listed every
// drawing, 314 of them on the Barachander NTS map). No DOM: js/ws/sitefile.js shows the cards. Only potential sites
// are offered; nothing else from the file is kept (Rob, 13 Dec 21:55: keep it focused on extracting sites).
// Design: claude/import-picker-design-2026-12-13.md (the "keep as context" part was dropped).

// A GeoPDF's page furniture, drawn as layers by GIS layouts (ArcGIS Pro: "Legend", "North Arrow", "Text 4", a
// layer's annotation "…Anno"): never a site, so not stepped through; counted in one line.
const FURNITURE = /^(legend|title|north\s*arrow|scale(\s*(bar|text))?|alternating\s*scale\s*bar|text(\s*\d+)?|line(\s*\d+)?|rectangle(\s*\d+)?|picture(\s*\d+)?|group(\s*\d+)?|author|qa|map\s*ref|mapref|date|ref|tce\s*ref|tceref|layers?\s*map\s*frame|map\s*frame|wgs\s*84|graticule|grid|neatline|inset|locator|logo|.*anno(tation)?)(\s*\((lines|markers)\))?$/i;
// A name that says it's the site's boundary (the same words as js/fileimport.js uses to order PDF layers).
export const BOUNDARY = /\b(red\s*line|site\s*boundary|application\s*boundary|planning\s*boundary|order\s*limits?|development\s*boundary)\b/i;
const MANY = 1000; // layers with more features than this are almost never a site (a coastline, designations): last

export const isFurniture = (name) => FURNITURE.test(String(name).trim());

// The layers that could be the site, in the order they're offered, and the page furniture left out.
// Each: { name, kind, count, fids, area_ha, length_km, boundary, inset, framed, accuracy_m, page, frame, pending, why }
export function siteLayers(file) {
  const byLayer = new Map();
  for (const f of file.features) { if (!byLayer.has(f.layer)) byLayer.set(f.layer, []); byLayer.get(f.layer).push(f); }
  // The most detailed frame on each page: another frame there is an overview inset.
  const finest = new Map();
  for (const l of file.layers) {
    const d = l.document; if (!d || l.name.endsWith("(markers)")) continue; // markers carry their symbol's size, not the frame's
    const k = `${d.file}|${d.page}`;
    if (!finest.has(k) || d.accuracy_m < finest.get(k).accuracy_m) finest.set(k, d);
  }
  const cards = [], furniture = [];
  for (const l of file.layers) {
    const feats = byLayer.get(l.name) || [];
    if (!feats.length) continue;
    if (l.document && isFurniture(l.name)) { furniture.push(l.name); continue; }
    const kinds = [...new Set(feats.map((f) => f.kind))];
    const kind = kinds.length === 1 ? kinds[0] : "mixed";
    const d = l.document, best = d ? finest.get(`${d.file}|${d.page}`) : null;
    const inset = !!(d && best && best.frame !== d.frame);
    const sum = (k) => feats.reduce((s, f) => s + (f.size?.[k] || 0), 0);
    const card = {
      name: l.name, kind, count: feats.length, fids: feats.map((f) => f.fid),
      ...(kind === "polygon" || kind === "mixed" ? { area_ha: Math.round(sum("area_ha") * 100) / 100 } : {}),
      ...(kind === "line" ? { length_km: Math.round(sum("length_km") * 1000) / 1000 } : {}),
      boundary: BOUNDARY.test(l.name) && kind === "polygon", inset,
      framed: feats.some((f) => f.props?.framed),
      ...(d ? { accuracy_m: d.accuracy_m, page: d.page, frame: d.frame } : {}),
      pending: !!l.crs?.pending,
    };
    cards.push(card);
  }
  const group = (c) => (c.boundary && !c.inset ? 0 : c.boundary ? 1 : c.count > MANY ? 5 : c.kind === "polygon" ? 2 : c.kind === "point" ? 3 : 4);
  cards.forEach((c, i) => { c.order = i; });
  cards.sort((a, b) => group(a) - group(b) || (group(a) <= 1 ? (a.accuracy_m ?? 0) - (b.accuracy_m ?? 0) : 0) || a.order - b.order);
  for (const c of cards) delete c.order;
  return { cards, furniture };
}

// What's picked when the panel opens: a boundary layer on the most detailed map, with its reason; otherwise nothing,
// and the first layer is shown. A file of one layer with one shape is that shape (as before).
export function firstPick({ cards }) {
  const b = cards.find((c) => c.boundary && !c.inset);
  if (b) return { index: cards.indexOf(b), fids: b.fids.slice(), why: `named ${b.name}${b.frame ? `, on the main map` : ""}` };
  if (cards.length === 1 && cards[0].count === 1) return { index: 0, fids: cards[0].fids.slice(), why: "the only shape in the file" };
  return { index: 0, fids: [], why: null };
}

// "1 area, 7.92 km²"-style words need units (js/units.js); this gives the parts, the page joins them.
export function countWords(c) {
  const n = c.count;
  const noun = { polygon: n === 1 ? "area" : "areas", line: n === 1 ? "line" : "lines", point: n === 1 ? "point" : "points", mixed: n === 1 ? "shape" : "shapes" }[c.kind];
  return `${n.toLocaleString("en-GB")} ${noun}`;
}
