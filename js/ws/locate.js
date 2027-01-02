// "Use my location" (Rob, 2 Jan 2027, U29): first in the draw tray, on a touch screen only. One tap asks the browser where
// the phone is and makes a point site there, with no model call. A rough answer is drawn as a circle and asked about first.
import * as turf from "../vendor/turf.js";
import * as M from "../measure.js";
import { bestFix, deviceOrigin, ASK_ABOVE_M } from "../devicelocation.js";
import { dist } from "../units.js";
import { W, $ } from "./state.js";
import { fitTo, showSiteFileShapes } from "./map.js";
import { drawReady, nameFromSettlement, openTray, setMode, focusPlace } from "./places.js";
import { roomFor } from "./projects.js";
import { host } from "./host.js";
import { el, activity, showCard, logLocation } from "./chat.js";
import { expandSheet } from "./sheet.js";

const WHY = {
  denied: "Tobler isn't allowed to see where this phone is. Allow location for this site in your browser's settings, then try again. Or find the place by name.",
  timeout: "The phone took too long to say where it is. Try again with a clearer view of the sky, or find the place by name.",
  unavailable: "The phone couldn't say where it is. Check that location is switched on, or find the place by name.",
};
let card = null, looking = false; // the question on show; whether the phone is being asked
const button = () => document.querySelector('.tools [data-action="locate"]');

function dropCard() {
  if (!card) return;
  card.remove(); card = null;
  if (!W.siteFile) showSiteFileShapes([]);
}

async function locate() {
  if (looking || !drawReady() || !roomFor(1)) return; // the signed-out cap (H28): the card says why, and the phone isn't asked
  looking = true;
  dropCard();
  setMode("select");
  button().disabled = true;
  activity("Asking your phone where you are…", true);
  let fix = null, why = null;
  try { fix = await bestFix({ geo: navigator.geolocation }); } catch (e) { why = e.reason || "unavailable"; }
  looking = false;
  button().disabled = false;
  activity("");
  openTray(false);
  if (!fix) {
    logLocation(why); expandSheet();
    const said = el("p", WHY[why], "msg note");
    $("conversation").append(said); showCard(said); // in view: the foot of a full panel is out of sight on a phone
    return;
  }
  if (fix.accuracy_m > ASK_ABOVE_M) ask(fix); else make(fix);
}

function make(fix) {
  dropCard();
  if (!roomFor(1)) return;
  const p = host.addPlace({ feature: turf.point([fix.lon, fix.lat]), origin: deviceOrigin(fix), status: "drawn" });
  focusPlace(p);
  nameFromSettlement(p);
  logLocation("used", fix.accuracy_m);
}

// The circle of doubt on the map, and the choice under it. Nothing is made until they say so.
function ask(fix) {
  const about = dist(fix.accuracy_m / 1000);
  const ring = M.circle([fix.lon, fix.lat], fix.accuracy_m / 1000, { steps: 64 });
  showSiteFileShapes([ring]);
  card = el("div", null, "msg analyst locate-card");
  card.append(el("p", `Your phone is only sure of where you are to about ${about}: somewhere in the circle on the map. Use the middle of it?`));
  const row = el("div", null, "locate-row");
  const b = (words, cls, fn) => { const x = el("button", words, cls); x.type = "button"; x.addEventListener("click", fn); row.append(x); };
  b("Try again", "chip primary", locate);
  b("Use it", "chip", () => make(fix));
  b("Cancel", "chip", dropCard);
  card.append(row);
  $("conversation").append(card);
  expandSheet();
  showCard(card);
  // A little more than the circle, so the phone's sheet doesn't sit on its foot.
  fitTo(M.circle([fix.lon, fix.lat], (fix.accuracy_m / 1000) * 1.25, { steps: 32 }), { maxZoom: 15 });
  logLocation("asked", fix.accuracy_m);
}

export function initLocate() {
  const b = button();
  if (!navigator.geolocation || !matchMedia("(pointer: coarse)").matches) return;
  b.hidden = false;
  b.addEventListener("click", locate);
}
