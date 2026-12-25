// Places a figure in a background thread, so the map never stalls (V1, 24 Dec 2026). The picture arrives once and stays
// here; nothing leaves the browser (invariant 7): the only network reads are Tobler's copy of OpenStreetMap, round the
// place the figure is said to be.
//
// Messages in:  { type: "place", im: { w, h, d }, printed, start, near, market, pins }
//               { type: "grid", sim, step }  after a fit: look for the printed grid's lines where sim says they are
//               { type: "load", im, strokes }  a picture to keep, with its page's own lines if it's a PDF's; then "place" needs no im
//               { type: "bar", metres }  its scale bar     { type: "trace", click }  the line under a click (js/figuretrace.js)
// Messages out: { type: "loaded" }  { type: "bar", bar }  { type: "traced", trace } { type: "progress", step, share }  { type: "placed", record }  { type: "grid", grid }  { type: "error", message }
import { gridLines, placeFigure } from "./figurefit.js";
import { scaleBar } from "./figureread.js";
import { traceOutline } from "./figuretrace.js";
import { fromVectors } from "./figurevectors.js";

let im = null, record = null, given = null, strokes = null; // given: as loaded, before any straightening
onmessage = async ({ data: m }) => {
  const answer = (a) => postMessage({ ...a, id: m.id }); // js/figureplace.js startFigure: an answer carries its question's number
  try {
    if (m.type === "place") {
      if (!m.im) m.im = given;
      const job = { ...m, onPicture: (p) => { im = p; }, onProgress: (p) => answer({ type: "progress", ...p }) }, placing = placeFigure(job);
      m.im = job.im = null; // it has the picture now, and a straightened copy may take its place: don't hold both
      record = await placing;
      answer({ type: "placed", record });
    } else if (m.type === "load") { given = m.im; strokes = m.strokes || null; im = record = null; answer({ type: "loaded" }); }
    else if (m.type === "bar") answer({ type: "bar", bar: scaleBar(given, m.metres) });
    else if (m.type === "trace") {
      const t0 = Date.now(), trace = traceOutline(given, m.click, { vectors: strokes && fromVectors(strokes, m.click, given), reach: m.reach || 0 });
      answer({ type: "traced", trace: { ...trace, took_ms: Date.now() - t0 } });
    } else if (m.type === "grid") answer({ type: "grid", grid: record?.fit ? gridLines(im, record.frame, m.sim, m.step) : null });
  } catch (e) { answer({ type: "error", message: String(e?.message || e) }); }
};
