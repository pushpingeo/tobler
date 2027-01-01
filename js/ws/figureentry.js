// The ways into placing a map figure (V1, 25 Dec 2026), a trial: a button in the drawing tray, a picture
// dropped or pasted on the map, and a PDF that has no map Tobler can read directly, which goes on to the same panel. The panel itself is
// js/ws/figurepanel.js, loaded the first time it's opened. Off (js/config.js FIGURES), nothing here shows or listens.
import { figureTrial } from "../config.js";
import { $ } from "./state.js";
import { el, note, showCard } from "./chat.js";
import { openTray } from "./places.js";
import { closeSiteFile } from "./sitefile.js";
import { expandSheet } from "./sheet.js";

const PICTURE = /\.(png|jpe?g|webp)$/i, FIGURE = /\.(png|jpe?g|webp|pdf)$/i;
let panel = null;
export const figuresOn = () => figureTrial();
const isOpen = () => !!$("figure") && !$("figure").hidden;

// { name, bytes } or null for an empty panel.
export async function openFigure(file = null, unused = null) {
  openTray(false);
  closeSiteFile("replaced"); // one document in hand at a time: they share the panel's place
  try { panel ||= await import("./figurepanel.js"); } catch (e) { note(`Placing a figure couldn't start: ${e.message}. Reload the page and try again.`); return; }
  panel.open(file, unused);
}
// Files dropped or picked: true when they're for the figure panel (a picture on its own, or anything it reads while it's open).
export function takeFigure(files) {
  if (!figuresOn() || files.length !== 1 || !(isOpen() ? FIGURE : PICTURE).test(files[0].name)) return false;
  openFigure(files[0]);
  return true;
}
export function closeFigure() { if (isOpen()) panel.close(); }
// A PDF without a map that can be read directly: its figure may still be placed. A page or two is a plan, and goes straight to the
// panel, as a GeoPDF's layers do; a longer document may hold a map or may be a report, so one card asks which, the map first. read: offers
// its words for reading; also what's done if the person closes the panel with no site made. False where it isn't for the panel.
export function offerFigure(file, pages = null, read = null) {
  if (!figuresOn() || !file || !/\.pdf$/i.test(file.name)) return false;
  if (pages > 0 && pages <= 2) { openFigure(file, read); return true; }
  const card = el("article", null, "msg analyst choices figure-offer"), row = el("div", null, "row"), go = el("button", "Use a map in it", "primary"), words = el("button", "Read its text");
  card.append(el("p", `${file.name}${pages ? `: ${pages} pages` : ""}. What would you like from it?`, "question"), el("p", "I can put a map or plan from one of its pages in the right place and read the site's boundary off it. Or I can read its text for the site and what's proposed.", "quiet"));
  go.type = words.type = "button"; go.dataset.op = "figure-offer"; words.dataset.op = "read-offer"; words.hidden = !read;
  let asked = false; // its words are offered once, by this button or by closing the panel
  const readOnce = () => { if (asked) return; asked = words.disabled = true; read?.(); };
  go.addEventListener("click", () => openFigure(file, readOnce));
  words.addEventListener("click", readOnce);
  row.append(go, words); card.append(row);
  $("conversation").append(card); expandSheet(); showCard(card);
  return true;
}

export function initFigures() {
  if (!figuresOn()) return;
  const b = document.querySelector('.tools [data-action="figure"]');
  b.hidden = false;
  b.addEventListener("click", () => openFigure());
  $("site-file").accept += ",.png,.jpg,.jpeg,.webp";
  // a plan or a picture can go where a site file does, so the two ways to it say so (U27)
  const start = document.querySelector('.start[data-start="file"] .start-how'), tool = document.querySelector('.tools [data-action="file"]');
  if (start) start.textContent = "A shapefile, GeoJSON or KML; a plan or map as a PDF or picture; or a PDF report";
  tool.title = tool.querySelector(".sr").textContent = "Use a site file (shapefile, GeoJSON or KML), or a plan or report (PDF or picture)";
  $("drop-overlay").firstElementChild.append(" In beta: or a picture of a map (PNG or JPG).");
  document.addEventListener("paste", async (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => /^image\/(png|jpeg|webp)$/.test(x.type));
    if (!f) return;
    e.preventDefault();
    openFigure({ name: null, bytes: new Uint8Array(await f.arrayBuffer()) });
  });
}
