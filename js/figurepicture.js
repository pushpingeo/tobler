// A placed figure redrawn to lie on a Web Mercator map (V1, 25 Dec 2026): the map stretches a picture straight between its four corners,
// which on a sheet 28 km across is 25 m out in the middle. Here the picture is cut into cells, each put where the fit says its own
// corners belong, so what's under the pointer is what the fit means. Only for looking at: positions come from the fit, never from this
// (invariant 2). No model; the picture stays in the page (invariant 7).
import { lonLatOf, turned } from "./figurefit.js";

const CELLS = 12, MOST = 4096; // cells each way: 25 m in the middle becomes under 0.2 m. A canvas bigger than MOST a side fails on phones
const RAD = Math.PI / 180, tall = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD, back = (y) => (Math.atan(Math.exp(y * RAD)) * 2 - Math.PI / 2) / RAD;

// { nodes: [[x, y]] on the new picture, row by row, size: [w, h], corners: lon and lat, top left first and clockwise }
export function mapped(record, [w, h], cells = CELLS) {
  const at = [];
  for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) at.push([(w * i) / cells - 0.5, (h * j) / cells - 0.5]);
  const m = lonLatOf(record, turned(record, at)).map(([lon, lat]) => [lon, tall(lat)]), xs = m.map((p) => p[0]), ys = m.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], n = cells + 1, across = Math.hypot(m[cells][0] - m[0][0], m[cells][1] - m[0][1]);
  const k = Math.min(w / across, MOST / (x1 - x0), MOST / (y1 - y0));
  const size = [Math.ceil((x1 - x0) * k), Math.ceil((y1 - y0) * k)], X1 = x0 + size[0] / k, Y0 = y1 - size[1] / k; // whole pixels, so the corners are where those end
  return { nodes: m.map(([x, y]) => [(x - x0) * k, (y1 - y) * k]), n, size, corners: [[x0, back(y1)], [X1, back(y1)], [X1, back(Y0)], [x0, back(Y0)]] };
}
// The canvas a figure is on, redrawn: { canvas, corners }.
export function onMercator(canvas, record, cells = CELLS) {
  const { nodes, n, size, corners } = mapped(record, [canvas.width, canvas.height], cells), out = document.createElement("canvas"), g = out.getContext("2d"), sw = canvas.width / cells, sh = canvas.height / cells;
  [out.width, out.height] = size;
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const a = nodes[j * n + i], b = nodes[j * n + i + 1], c = nodes[(j + 1) * n + i], x = i * sw, y = j * sh, over = 1; // a pixel over the next cell, so no seam shows
    g.setTransform((b[0] - a[0]) / sw, (b[1] - a[1]) / sw, (c[0] - a[0]) / sh, (c[1] - a[1]) / sh, a[0], a[1]);
    const ww = Math.min(sw + over, canvas.width - x), hh = Math.min(sh + over, canvas.height - y);
    g.drawImage(canvas, x, y, ww, hh, 0, 0, ww, hh);
  }
  return { canvas: out, corners };
}
