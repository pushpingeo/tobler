// A made-up map figure drawn from Tobler's real copy of OpenStreetMap, so where its site belongs is known and no one's drawing is used: for
// browser-figure.mjs and browser-figure-copy.mjs. Moved out of the first, unchanged but for the PDF's own words and pages, 31 Dec 2026.
import { PDFDocument, rgb, StandardFonts } from "../js/vendor/pdf-lib.js";

export const SITE = [[620, 520], [1120, 450], [1420, 760], [1330, 1180], [880, 1240], [560, 920]], SIZE = [2000, 1500], FRAME = [60, 60, 1620, 1440], SCALE = 25000, WHERE = [-3.625, 55.965];

// Draws the figure in the page (the map lines come through Tobler's own reader): { full, bare (without the site's line), truth }.
export async function made(page) {
  return page.evaluate(async ({ SITE, SIZE, FRAME, SCALE, WHERE }) => {
    const [{ readGround, metresAbout }, { pinnedOsm }] = await Promise.all([import("./js/figureground.js"), import("./js/pins.js")]), m = 2.4, turn = 0.02, mid = [(FRAME[0] + FRAME[2]) / 2, (FRAME[1] + FRAME[3]) / 2], { inv } = metresAbout(WHERE);
    const g = await readGround({ start: WHERE, half_m: 2700, kinds: ["roads", "water"], market: "uk", pins: pinnedOsm({ pins: await (await fetch("catalogue/pins.json")).json() }) });
    if (g.why) throw new Error(g.why);
    const cos = Math.cos(turn) / m, sin = Math.sin(turn) / m, at = (x, y) => [mid[0] + x * cos + y * sin, mid[1] + x * sin - y * cos], back = ([px, py]) => { const u = (px - mid[0]) * m, v = (py - mid[1]) * m; return inv([u * Math.cos(turn) + v * Math.sin(turn), u * Math.sin(turn) - v * Math.cos(turn)]); };
    const draw = ({ line = true, bar = true, off = false, half = false, blank = false } = {}) => {
      const c = document.createElement("canvas"), k = c.getContext("2d"); [c.width, c.height] = SIZE;
      k.fillStyle = "#fff"; k.fillRect(0, 0, ...SIZE); k.save(); k.beginPath(); k.rect(FRAME[0], FRAME[1], FRAME[2] - FRAME[0], FRAME[3] - FRAME[1]); k.clip(); k.lineJoin = "round";
      for (const { kind, xy } of g.lines) { k.beginPath(); for (let i = 0; i < xy.length; i += 2) k[i ? "lineTo" : "moveTo"](...at(xy[i], xy[i + 1])); k.strokeStyle = kind === "roads" ? "#8a8a86" : "#6aa5cd"; k.lineWidth = kind === "roads" ? 4 : 2; k.stroke(); }
      if (half) { k.fillStyle = "#fff"; k.fillRect(FRAME[0], FRAME[1], (FRAME[2] - FRAME[0]) * 0.48, FRAME[3] - FRAME[1]); } // nothing of the map left on one side: one test of the four fails
      if (blank) { k.fillStyle = "#fff"; k.fillRect(...FRAME); } // no map at all: nothing can match
      if (line) { k.strokeStyle = "#d3202a"; k.lineWidth = 5; k.beginPath(); (off ? [[60, 500], [900, 480], [1200, 900], [60, 1200]] : SITE).forEach((p, i) => k[i ? "lineTo" : "moveTo"](...p)); if (!off) k.closePath(); k.stroke(); }
      k.restore(); k.strokeStyle = "#17212b"; k.lineWidth = 3; k.strokeRect(FRAME[0], FRAME[1], FRAME[2] - FRAME[0], FRAME[3] - FRAME[1]);
      k.fillStyle = "#17212b"; k.font = "30px sans-serif"; ["A made-up site", "Figure 1"].forEach((t, i) => k.fillText(t, 1660, 900 + i * 50));
      const px = 500 / m; // a 500 m bar: black and white blocks, or one bare line with ticks, which code doesn't find
      if (bar) { for (let i = 0; i < 4; i++) { k.fillStyle = i % 2 ? "#fff" : "#000"; k.fillRect(1660 + (i * px) / 4, 1100, px / 4, 12); } k.strokeStyle = "#000"; k.lineWidth = 2; k.strokeRect(1660, 1100, px, 12); } else { k.strokeStyle = "#777"; k.lineWidth = 2; k.beginPath(); k.moveTo(1660, 1092); k.lineTo(1660, 1106); k.lineTo(1660 + px, 1106); k.lineTo(1660 + px, 1092); k.stroke(); }
      return c;
    };
    const url = (c) => c.toDataURL("image/png"), full = draw(), side = document.createElement("canvas"); // on its side: a quarter turn clockwise puts it right
    [side.width, side.height] = [SIZE[1], SIZE[0]]; const s = side.getContext("2d"); s.translate(0, SIZE[0]); s.rotate(-Math.PI / 2); s.drawImage(full, 0, 0);
    return { full: url(full), bare: url(draw({ line: false })), side: url(side), nobar: url(draw({ bar: false })), off: url(draw({ off: true })), half: url(draw({ half: true })), blank: url(draw({ blank: true, line: false })), truth: SITE.map(back), bar_px: 500 / m, m };
  }, { SITE, SIZE, FRAME, SCALE, WHERE });
}
export const png = (name, url) => ({ name, mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64") });
export async function pdf(F, words = [[]]) { // the page as a PDF: the map a picture, the site's line drawn as a line; 1:25,000 fits the page's own size
  const doc = await PDFDocument.create(), k = (F.m * 72) / (SCALE * 0.0254), im = await doc.embedPng(Buffer.from(F.bare.split(",")[1], "base64")), font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of words) { // a page for each list of words, printed as text beside the map
  const p = doc.addPage([SIZE[0] * k, SIZE[1] * k]);
  p.drawImage(im, { x: 0, y: 0, width: SIZE[0] * k, height: SIZE[1] * k });
  p.drawSvgPath(`M${SITE.map(([x, y]) => `${x * k} ${y * k}`).join("L")}Z`, { x: 0, y: SIZE[1] * k, borderColor: rgb(0.83, 0.13, 0.16), borderWidth: 5 * k });
  lines.forEach((t, i) => p.drawText(t, { x: 1660 * k, y: (SIZE[1] - 200 - 40 * i) * k, size: 26 * k, font }));
  }
  return { name: "Figure 1.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()) };
}
