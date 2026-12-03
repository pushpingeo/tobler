// KML (and the KML inside a KMZ) read into plain GeoJSON geometries for js/fileimport.js. Written here rather than
// vendored: a site file needs placemarks only, and this runs the same in the page and in Node tests (no DOMParser).
// KML is WGS 84 longitude, latitude[, altitude] by its standard (OGC 07-147r2), so there's no coordinate system to
// read; heights are dropped, as for every site file. Overlays, models and network links aren't shapes and are named
// in the notes, never fetched.

// ---- a small XML reader -------------------------------------------------------------------------------------
// Elements, attributes and text; comments, processing instructions and doctypes skipped; CDATA kept as text;
// namespace prefixes dropped (kml:Placemark and gx:Track read as Placemark and Track).
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);
const local = (n) => n.slice(n.indexOf(":") + 1);

export function parseXml(src) {
  const root = { tag: "#root", attrs: {}, children: [], text: "" };
  const stack = [root];
  let i = 0;
  const top = () => stack[stack.length - 1];
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) { top().text += decode(src.slice(i)); break; }
    if (lt > i) top().text += decode(src.slice(i, lt));
    if (src.startsWith("<!--", lt)) { const e = src.indexOf("-->", lt + 4); i = e < 0 ? src.length : e + 3; continue; }
    if (src.startsWith("<![CDATA[", lt)) { const e = src.indexOf("]]>", lt + 9); top().text += src.slice(lt + 9, e < 0 ? src.length : e); i = e < 0 ? src.length : e + 3; continue; }
    if (src.startsWith("<?", lt)) { const e = src.indexOf("?>", lt + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (src.startsWith("<!", lt)) { const e = src.indexOf(">", lt + 2); i = e < 0 ? src.length : e + 1; continue; }
    // A tag: find its end outside quoted attribute values.
    let j = lt + 1, q = null;
    for (; j < src.length; j++) { const c = src[j]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === ">") break; }
    const body = src.slice(lt + 1, j);
    i = j + 1;
    if (body[0] === "/") {
      const name = local(body.slice(1).trim());
      // Close back to the matching element; a stray closing tag is ignored rather than unwinding the document.
      const at = stack.map((n) => n.tag).lastIndexOf(name);
      if (at > 0) stack.length = at;
      continue;
    }
    const self = body.endsWith("/");
    const m = (self ? body.slice(0, -1) : body).match(/^\s*([^\s/>]+)([\s\S]*)$/);
    if (!m) continue;
    const attrs = {};
    for (const a of m[2].matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) attrs[local(a[1])] = decode(a[3] ?? a[4]);
    const node = { tag: local(m[1]), attrs, children: [], text: "" };
    top().children.push(node);
    if (!self) stack.push(node);
  }
  return root;
}

const kids = (n, tag) => n.children.filter((c) => c.tag === tag);
const kid = (n, tag) => n.children.find((c) => c.tag === tag);
const deep = (n, tag, out = []) => { for (const c of n.children) { if (c.tag === tag) out.push(c); else deep(c, tag, out); } return out; };
const textOf = (n) => (n ? (n.text + n.children.map(textOf).join("")).trim() : "");

// ---- geometry -----------------------------------------------------------------------------------------------
// "lon,lat[,alt] lon,lat[,alt] …"; some writers put spaces after the commas.
function positions(n) {
  const s = textOf(n).replace(/\s*,\s*/g, ",");
  if (!s) return [];
  return s.split(/\s+/).map((t) => t.split(",").slice(0, 2).map(Number)).filter((c) => c.length === 2 && c.every(Number.isFinite));
}
const closed = (r) => (r.length && (r[0][0] !== r.at(-1)[0] || r[0][1] !== r.at(-1)[1]) ? [...r, r[0]] : r);
const ring = (n) => { const r = closed(positions(kid(n, "coordinates") || n)); return r.length >= 4 ? r : null; };

// One KML geometry element to a list of GeoJSON geometries (MultiGeometry can hold several kinds).
function geometries(n, odd) {
  switch (n.tag) {
    case "Point": { const [c] = positions(kid(n, "coordinates")); return c ? [{ type: "Point", coordinates: c }] : []; }
    case "LineString": { const c = positions(kid(n, "coordinates")); return c.length >= 2 ? [{ type: "LineString", coordinates: c }] : []; }
    case "LinearRing": { const r = ring(n); return r ? [{ type: "Polygon", coordinates: [r] }] : []; }
    case "Polygon": {
      const outer = kid(n, "outerBoundaryIs"), lr = outer && kid(outer, "LinearRing");
      const o = lr && ring(lr);
      if (!o) return [];
      const holes = kids(n, "innerBoundaryIs").flatMap((b) => kids(b, "LinearRing")).map(ring).filter(Boolean);
      return [{ type: "Polygon", coordinates: [o, ...holes] }];
    }
    case "Track": { // gx:Track: "lon lat alt" in each gx:coord
      const c = kids(n, "coord").map((x) => textOf(x).split(/\s+/).slice(0, 2).map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
      return c.length >= 2 ? [{ type: "LineString", coordinates: c }] : c.length ? [{ type: "Point", coordinates: c[0] }] : [];
    }
    case "MultiTrack": case "MultiGeometry": return n.children.flatMap((c) => geometries(c, odd));
    case "Model": odd.models++; return [];
    default: return [];
  }
}
const GEOM_TAGS = new Set(["Point", "LineString", "LinearRing", "Polygon", "Track", "MultiTrack", "MultiGeometry", "Model"]);

// Several geometries of one kind become one Multi geometry; mixed kinds stay apart, one per kind.
function grouped(list) {
  const by = { Polygon: [], LineString: [], Point: [] }; // areas first: usually the site
  for (const g of list) by[g.type].push(g.coordinates);
  return Object.entries(by).filter(([, cs]) => cs.length).map(([t, cs]) => (cs.length === 1 ? { type: t, coordinates: cs[0] } : { type: `Multi${t}`, coordinates: cs }));
}

// Descriptions are often HTML balloons: kept as plain text, short.
const plain = (s) => s.replace(/<br\s*\/?>|<\/(p|div|li|tr|td|th|h\d)>/gi, " ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 500);

function propsOf(pm, folders) {
  const p = {};
  const name = textOf(kid(pm, "name"));
  if (name) p.name = name;
  const desc = plain(textOf(kid(pm, "description")));
  if (desc) p.description = desc;
  const ext = kid(pm, "ExtendedData");
  if (ext) {
    for (const d of kids(ext, "Data")) if (d.attrs.name && !(d.attrs.name in p)) p[d.attrs.name] = textOf(kid(d, "value"));
    for (const s of deep(ext, "SimpleData")) if (s.attrs.name && !(s.attrs.name in p)) p[s.attrs.name] = textOf(s);
  }
  if (folders.length) p.folder = folders.join(" / ");
  return p;
}

// KML text to rows ({ geometry, props }) in WGS 84, plus notes on anything that isn't a shape.
export function readKml(text) {
  const doc = parseXml(String(text).replace(/^﻿/, ""));
  if (!deep(doc, "kml").length && !deep(doc, "Placemark").length) throw new Error("not a KML document");
  const rows = [], odd = { models: 0, overlays: 0, links: 0, empty: 0, split: 0 };
  const walk = (n, folders) => {
    for (const c of n.children) {
      if (c.tag === "Folder" || c.tag === "Document") {
        const nm = textOf(kid(c, "name"));
        walk(c, c.tag === "Folder" && nm ? [...folders, nm] : folders);
      } else if (c.tag === "Placemark") {
        const list = grouped(c.children.filter((x) => GEOM_TAGS.has(x.tag)).flatMap((x) => geometries(x, odd)));
        if (!list.length) { odd.empty++; continue; }
        const props = propsOf(c, folders);
        if (list.length > 1) odd.split++;
        for (const geometry of list) {
          const word = /Polygon/.test(geometry.type) ? "area" : /LineString/.test(geometry.type) ? "line" : "point";
          rows.push({ geometry, props: list.length > 1 && props.name ? { ...props, name: `${props.name} (${word})` } : props });
        }
      } else if (/Overlay$/.test(c.tag)) odd.overlays++;
      else if (c.tag === "NetworkLink") odd.links++;
      else if (c.tag === "kml") walk(c, folders);
    }
  };
  walk(doc, []);
  const notes = [];
  if (odd.split) notes.push(`${odd.split} placemark${odd.split > 1 ? "s" : ""} mixing points, lines and areas ${odd.split > 1 ? "were" : "was"} split into one feature for each kind`);
  if (odd.empty) notes.push(`${odd.empty} placemark${odd.empty > 1 ? "s" : ""} had no shape and ${odd.empty > 1 ? "were" : "was"} left out`);
  if (odd.overlays) notes.push(`${odd.overlays} image overlay${odd.overlays > 1 ? "s" : ""} left out (Tobler reads placemarks only)`);
  if (odd.models) notes.push(`${odd.models} 3D model${odd.models > 1 ? "s" : ""} left out`);
  if (odd.links) notes.push(`${odd.links} network link${odd.links > 1 ? "s" : ""} not followed: Tobler doesn't fetch linked files. Save the linked layer itself as KML and drop that`);
  return { rows, notes };
}
