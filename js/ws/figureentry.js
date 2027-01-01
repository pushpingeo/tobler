// The ways into placing a map figure (V1, 25 Dec 2026), a trial: a button in the drawing tray, a picture
// dropped or pasted on the map, and a PDF that has no map Tobler can read directly, which goes on to the same panel. The panel itself is
// js/ws/figurepanel.js, loaded the first time it's opened. Off (js/config.js FIGURES), nothing here shows or listens.
import { figureTrial } from "../config.js";
import { $ } from "./state.js";
import { el, note, showCard } from "./chat.js";
import { openTray } from "./places.js";
import { closeSiteFile } from "./sitefile.js";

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
// panel, as a GeoPDF's layers do; a longer document is more likely a report, so it's offered. True where the panel took it: unused is
// what to do if the person closes it with no site made.
export function offerFigure(file, pages = null, unused = null) {
  if (!figuresOn() || !file || !/\.pdf$/i.test(file.name)) return false;
  if (pages > 0 && pages <= 2) { openFigure(file, unused); return true; }
  const card = el("article", null, "msg analyst choices figure-offer"), row = el("div", null, "row"), go = el("button", "Try to place its map", "primary");
  card.append(el("p", `Is there a site boundary on a map in ${file.name}? I can try to place it from a click on the line.`, "question"));
  go.type = "button"; go.dataset.op = "figure-offer";
  go.addEventListener("click", () => openFigure(file));
  row.append(go); card.append(row);
  $("conversation").append(card); showCard(card);
  return false;
}

export function initFigures() {
  if (!figuresOn()) return;
  const b = document.querySelector('.tools [data-action="figure"]');
  b.hidden = false;
  b.addEventListener("click", () => openFigure());
  $("site-file").accept += ",.png,.jpg,.jpeg,.webp";
  $("drop-overlay").firstElementChild.append(" In beta: or a picture of a map (PNG or JPG).");
  document.addEventListener("paste", async (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => /^image\/(png|jpeg|webp)$/.test(x.type));
    if (!f) return;
    e.preventDefault();
    openFigure({ name: null, bytes: new Uint8Array(await f.arrayBuffer()) });
  });
}
