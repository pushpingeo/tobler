// A map sheet as a georeferenced PDF (V2, 22 Dec 2026): the sheet as one picture on its page, with the map frame tied
// to the ground in the run's presentation CRS, so it drops into GIS in the right place. The vectors are in the data
// pack; this is the picture, positioned.
//
// The georeferencing is ISO 32000's (a page /VP viewport with a /Measure of subtype /GEO), which GDAL and so QGIS
// read. A sheet's plan (js/mapsheet.js planSheet) already holds what it needs: the frame's rectangle on the page in
// millimetres and the same rectangle on the ground in the grid, axis-aligned, so the fit is exact and no new position
// is worked out here. Two things the format asks for, and how they're met:
//   - Corner points (GPTS) as latitude and longitude ON THE GRID'S OWN DATUM (OSGB36 for British National Grid).
//     They come from js/presentation.js ownGeographic: the projection undone, no datum changed (invariant 1). WGS 84
//     there would put a sheet about 100 m out in Great Britain.
//   - The CRS by its EPSG code, the run's presentation CRS (invariant 10); no output picks its own.
// Pure but for sheetsPdf (pdf-lib) and rasterise (a page's canvas).
import { PAPER } from "./mapsheet.js";

export const PT_PER_MM = 72 / 25.4;
export const PDF_DPI = 200; // as the basemap is drawn (js/basemapwarp.js PRINT_DPI)
export const JPEG_QUALITY = 0.92;

// The numbers the PDF states for one sheet. own: js/presentation.js ownGeographic(plan.pc.code, grids).
export function geoOf(plan, own) {
  const code = +(plan.pc?.code ?? NaN);
  if (!Number.isFinite(code)) throw new Error("A georeferenced sheet needs the run's presentation CRS.");
  if (own.code !== code) throw new Error(`The sheet is in EPSG:${code}, but its corner points were asked for in EPSG:${own.code}.`);
  const P = PAPER[plan.paper] || PAPER.A3, F = plan.frame, G = plan.ground;
  // PDF space starts at the page's bottom left; the sheet's millimetres start at its top left.
  const bbox = [F.x * PT_PER_MM, (P.h - F.y - F.h) * PT_PER_MM, (F.x + F.w) * PT_PER_MM, (P.h - F.y) * PT_PER_MM];
  // Lower left, upper left, upper right, lower right: the order of LPTS below.
  const corners = [[G.e0, G.n0], [G.e0, G.n1], [G.e1, G.n1], [G.e1, G.n0]];
  const gpts = corners.flatMap((en) => { try { const [lon, lat] = own.inverse(en); return [lat, lon]; } catch { return [NaN, NaN]; } });
  if (!gpts.every(Number.isFinite)) throw new Error("A corner of the map frame has no position in the grid's own datum.");
  return { epsg: code, base: own.base, name: own.name, page_pt: [P.w * PT_PER_MM, P.h * PT_PER_MM], bbox, corners, gpts, lpts: [0, 0, 0, 1, 1, 1, 1, 0] };
}

// The PDF: one page per sheet, the picture across the whole page, the frame georeferenced.
// sheets: [{ jpeg (Uint8Array), geo (geoOf), title }]. lib: pdf-lib (js/vendor/pdf-lib.js), handed in so this file
// loads nothing by itself.
export async function sheetsPdf(sheets, { lib, title = "Tobler map sheet", made = new Date() } = {}) {
  const { PDFDocument, PDFName, PDFString } = lib;
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator("Tobler (asktobler.com)");
  doc.setProducer("Tobler, with pdf-lib");
  doc.setCreationDate(made);
  doc.setModificationDate(made);
  for (const s of sheets) {
    const [w, h] = s.geo.page_pt;
    const page = doc.addPage([w, h]);
    const img = await doc.embedJpg(s.jpeg);
    page.drawImage(img, { x: 0, y: 0, width: w, height: h });
    const c = doc.context;
    const gcs = c.obj({ Type: "PROJCS", EPSG: s.geo.epsg });
    const measure = c.obj({ Type: "Measure", Subtype: "GEO", Bounds: s.geo.lpts, GCS: gcs, GPTS: s.geo.gpts, LPTS: s.geo.lpts });
    const vp = c.obj({ Type: "Viewport", BBox: s.geo.bbox, Measure: measure });
    vp.set(PDFName.of("Name"), PDFString.of(s.title || "Map"));
    page.node.set(PDFName.of("VP"), c.obj([vp]));
  }
  return doc.save();
}

// In a page: the sheet's SVG as a JPEG at the print resolution. An SVG drawn as a picture can't see the page's fonts,
// so the fonts are put inside it first (fontCss: @font-face rules with the font files as data: addresses); without
// them the browser would set the sheet in another face and the words would no longer fit their boxes.
export async function rasterise(svgText, { paper = "A3", dpi = PDF_DPI, fontCss = "", doc = document } = {}) {
  const P = PAPER[paper] || PAPER.A3;
  const w = Math.round((P.w / 25.4) * dpi), h = Math.round((P.h / 25.4) * dpi);
  const svg = fontCss ? svgText.replace(/(<svg\b[^>]*>)/, `$1<style>${fontCss}</style>`) : svgText;
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "sync";
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("The sheet couldn't be drawn as a picture.")); img.src = url; });
    const canvas = doc.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((ok) => canvas.toBlob(ok, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new Error("The sheet's picture couldn't be made (the browser gave none back).");
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), widthPx: w, heightPx: h };
  } finally { URL.revokeObjectURL(url); }
}

// The page's own @font-face rules for the sheet's face (css/sheet.css), with each font file inside its rule as a
// data: address. One source for the face: whatever the page declares is what the picture is set in.
// fetchBytes(address) → ArrayBuffer.
export async function fontCssFromPage(doc, fetchBytes, family = "Public Sans") {
  const rules = [];
  for (const sheet of doc.styleSheets) {
    let list = [];
    try { list = [...sheet.cssRules]; } catch { continue; } // another origin's sheet
    for (const r of list) {
      if (r.constructor?.name !== "CSSFontFaceRule" && r.type !== 5) continue;
      if (r.style.getPropertyValue("font-family").replace(/["']/g, "").trim() !== family) continue;
      const m = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(r.style.getPropertyValue("src"));
      if (!m) continue;
      const bytes = new Uint8Array(await fetchBytes(new URL(m[1], sheet.href || doc.baseURI).href));
      let bin = "";
      for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
      const d = (name) => { const v = r.style.getPropertyValue(name); return v ? `${name}:${v};` : ""; };
      rules.push(`@font-face{font-family:'${family}';${d("font-style")}${d("font-weight")}${d("unicode-range")}src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2');}`);
    }
  }
  if (!rules.length) throw new Error("The page's font couldn't be read, so the sheets can't be drawn as pictures in it.");
  return rules.join("");
}
