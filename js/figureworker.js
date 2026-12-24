// Places a figure in a background thread, so the map never stalls (V1, 24 Dec 2026). The picture arrives once and stays
// here; nothing leaves the browser (invariant 7): the only network reads are Tobler's copy of OpenStreetMap, round the
// place the figure is said to be.
//
// Messages in:  { type: "place", im: { w, h, d }, printed, start, near, market, pins }
//               { type: "grid", sim, step }  after a fit: look for the printed grid's lines where sim says they are
// Messages out: { type: "progress", step, share }  { type: "placed", record }  { type: "grid", grid }  { type: "error", message }
import { gridLines, placeFigure } from "./figurefit.js";
import { wholeRanges } from "./wholerange.js";

globalThis.fetch = wholeRanges(globalThis.fetch.bind(globalThis)); // this worker's own reads only

let im = null, record = null;
onmessage = async ({ data: m }) => {
  try {
    if (m.type === "place") {
      const job = { ...m, onPicture: (p) => { im = p; }, onProgress: (p) => postMessage({ type: "progress", ...p }) }, placing = placeFigure(job);
      m.im = job.im = null; // it has the picture now, and a straightened copy may take its place: don't hold both
      record = await placing;
      postMessage({ type: "placed", record });
    } else if (m.type === "grid") postMessage({ type: "grid", grid: record?.fit ? gridLines(im, record.frame, m.sim, m.step) : null });
  } catch (e) { postMessage({ type: "error", message: String(e?.message || e) }); }
};
