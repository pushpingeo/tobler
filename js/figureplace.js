// The page's side of placing a figure (V1, 24 Dec 2026): draws a PDF page to a picture, runs js/figureworker.js, takes a
// printed grid or map centre to WGS 84 through Tobler's one way for geodesy, and settles the answer with the refusal rule.
// The page's trial of it is js/ws/figurepanel.js, with js/figuresite.js between.
import { distanceKm } from "./measure.js";
import { definitionFromCode, toWgs84 } from "./nativeread.js";
import { gridSolve, MAX_SIDE, PAGE_DPI, toGrid } from "./figureread.js";
import { fitted, lonLatOf, movement, overFrame } from "./figurefit.js";
import { decide, positionFrom } from "./figurerule.js";

const worker = () => import.meta.resolve("./figureworker.js");
const loadProj4 = async () => (await import("./vendor/fileread.js")).proj4;

// ---- the picture
// A PDF, opened for drawing (js/pdfread.js opens one for reading). { doc, close }.
export async function openPdf(bytes) {
  const pdfjs = await import("./vendor/pdf.js");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.js", import.meta.url).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0, wasmUrl: new URL("./vendor/pdf-wasm/", import.meta.url).href });
  return { doc: await task.promise, close: () => task.destroy() };
}
// A PDF page as RGBA at PAGE_DPI, or less where the sheet is big: { im, dpi }, or { why } where a picture on the page couldn't
// be drawn. pdf.js leaves such a picture out without an error (as it did JPEG 2000, before its decoder was added), and a
// map without its base would read "nothing matches", which isn't what happened. doc: pdf.js's document. turn: quarter turns
// clockwise, for a page on its side. lines: also hand back the page's own drawn lines, for js/figurevectors.js.
export async function drawPage(doc, number = 1, { turn = 0, lines = false } = {}) {
  const page = await doc.getPage(number), rotation = (page.rotate + turn * 90) % 360, { width: pw, height: ph } = page.getViewport({ scale: 1, rotation });
  const scale = Math.min(PAGE_DPI / 72, MAX_SIDE / Math.max(pw, ph)), viewport = page.getViewport({ scale, rotation });
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true });
  canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
  g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: g, viewport, intent: "display" }).promise;
  const lost = undrawn(page);
  if (lost) return { why: `${lost === 1 ? "a picture on this page is" : `${lost} pictures on this page are`} in a format Tobler can't read yet, so the figure wasn't matched` };
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height), im = { w: canvas.width, h: canvas.height, d: data };
  canvas.width = canvas.height = 0; // a phone keeps a canvas's memory until it's told not to
  page.cleanup(); // and pdf.js the page's own pictures, whole, however big they were
  let strokes = null;
  if (lines) { // asked for after the drawing has been let go: both at once doubled a big sheet's memory
    const { OPS } = await import("./vendor/pdf.js"), { strokesOf } = await import("./figurevectors.js");
    try { strokes = strokesOf(await page.getOperatorList(), OPS, viewport.transform); } catch { /* the picture is read instead */ }
    page.cleanup();
  }
  return { im, dpi: scale * 72, strokes };
}
// How many of the page's pictures arrived empty, which is how pdf.js says it couldn't decode one. Read from what it already
// holds after drawing: asking for the page's drawing list again doubled the memory of a big sheet of line work.
const undrawn = (page) => [page.objs, page.commonObjs].flatMap((o) => [...o]).filter(([, data]) => data === null).length;
// A dropped or pasted picture. Its own dots per inch aren't trusted (a screenshot's are the screen's).
export async function drawPicture(blob, { turn = 0 } = {}) {
  // the file's own numbers, not the screen's: a Mac's screenshot carries its display's colour profile, and turning it to the
  // page's colours shifts a line's colour from what the tracer's limits were set on (25 Dec)
  const b = await createImageBitmap(blob, { colorSpaceConversion: "none" }), canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true });
  const [W, H] = turn % 2 ? [b.height, b.width] : [b.width, b.height];
  canvas.width = W; canvas.height = H;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.translate(W / 2, H / 2); g.rotate((turn * Math.PI) / 2); g.drawImage(b, -b.width / 2, -b.height / 2);
  const { data } = g.getImageData(0, 0, W, H), im = fitted({ w: W, h: H, d: data }).im;
  canvas.width = canvas.height = 0; b.close();
  return { im };
}

// ---- the worker
// startFigure() → { place(job, onProgress) → record, grid(sim, step) → lines or null, load(im, strokes), bar(metres), trace(click),
// stop() }. One figure a worker. After load, the picture is the worker's: bar finds the scale bar on it, trace reads the line
// under a click, and place needs no picture of its own.
export function startFigure() {
  const w = new Worker(worker(), { type: "module" });
  const ask = (m, give, type, onProgress) => new Promise((ok, no) => {
    w.onmessage = ({ data }) => { if (data.type === "progress") onProgress?.(data); else if (data.type === type) ok(data); else if (data.type === "error") no(new Error(data.message)); };
    w.onerror = (e) => no(new Error(e.message || "the figure's worker didn't start"));
    w.postMessage(m, give);
  });
  return {
    place: async (job, onProgress) => (await ask({ type: "place", ...job }, job.im ? [job.im.d.buffer] : [], "placed", onProgress)).record,
    load: async (im, strokes) => { await ask({ type: "load", im, strokes }, [im.d.buffer], "loaded"); },
    bar: async (metres) => (await ask({ type: "bar", metres }, [], "bar")).bar,
    trace: async (click, reach = 0) => (await ask({ type: "trace", click, reach }, [], "traced")).trace,
    grid: async (sim, step) => (await ask({ type: "grid", sim, step }, [], "grid")).grid,
    stop: () => w.terminate(),
  };
}

// ---- a printed coordinate system. geodesy: js/epsgtools.js's fileGeodesy; grids: catalogue/grids.json.
// Grid positions to WGS 84: { lonlat, operation }, by the operation the registry gives for there (invariant 1). Throws in
// words where the grid isn't one Tobler reads, or where Tobler may not choose the operation without asking.
export async function gridToWgs84(pts, code, { grids, geodesy }) {
  const def = definitionFromCode(await loadProj4(), code, grids);
  if (!def) throw new Error(`EPSG:${code} isn't a grid Tobler reads yet`);
  const r = await toWgs84({ geoms: [{ type: "MultiPoint", coordinates: pts }], unproject: def.unproject, source: def.code, geodesy });
  if (r.kind === "ask") throw new Error(r.why);
  return { lonlat: r.geoms[0].coordinates, operation: r.operation || null };
}
// The other way, for saying where a grid's lines should be: the grid position whose WGS 84 is this, by asking and
// correcting (the shift is smooth, so three rounds reach well under a millimetre).
async function gridNear(lonlat, code, how) {
  const { project } = definitionFromCode(await loadProj4(), code, how.grids) || {};
  if (!project) throw new Error(`EPSG:${code} isn't a grid Tobler reads yet`);
  let at = lonlat, g = at.map(project);
  for (let i = 0; i < 3; i++) { const got = (await gridToWgs84(g, code, how)).lonlat; at = at.map(([x, y], k) => [x + lonlat[k][0] - got[k][0], y + lonlat[k][1] - got[k][1]]); g = at.map(project); }
  return g;
}
// The match, said in the printed grid: where its lines should be on the page (js/figureread.js gridLines' s0).
export async function gridFromFit(record, code, how) {
  const pts = overFrame(record, 7);
  return gridSolve(pts, await gridNear(lonLatOf(record, pts), code, how));
}

// ---- the answer
// settle(record, { pts, grid, code, scale, … }) → { accept, why, claimed_m, position_from, grid, scale, … }.
// pts: page positions (the straightened picture's pixels) the accuracy is judged on: the outline's, or the whole frame.
// scale: the figure's scale as fitted. grid: what the worker found of the printed grid, or null.
export async function settle(record, { pts = overFrame(record), grid = null, code = null, scale, grids, geodesy }) {
  const spread_m = movement(record, pts);
  let g = null, mean = null;
  if (grid) {
    const { lonlat, operation } = await gridToWgs84(pts.map((p) => toGrid(grid.sim, p)), code, { grids, geodesy }), at = lonLatOf(record, pts);
    const d = lonlat.map((p, i) => distanceKm(p, at[i]) * 1000);
    mean = d.reduce((a, b) => a + b, 0) / d.length;
    g = { ...grid, code, operation, to_match_mean_m: mean, to_match_max_m: Math.max(...d) };
  }
  const { from, grid: said } = positionFrom(mean, scale);
  return { ...decide({ ...record.evidence, spread_m }, scale), spread_m, scale, position_from: from, grid_says: said, grid: g };
}
// The scale the fit found, from the picture's dots per inch; a picture without them can only take the printed one.
export const fittedScale = (record, { dpi = null, scale = null }) => (dpi ? (record.fit[0] * dpi) / 0.0254 : scale || null);
