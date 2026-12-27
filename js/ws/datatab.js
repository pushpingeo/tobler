// The Data tab (the shell's tabs, 18 Dec): what the run on show read, drawn by js/datatables.js (the Data page, data.html,
// draws the same). Download data and Save as PDF are in the view's head (js/ws/tabs.js; Rob, 19 Dec ~09:05).
// Above the tables, in the workspace only: the layers kept for the run's site (js/placelayers.js), each with Remove,
// since every later screen and study of the site reads them (Rob, 19 Dec ~11:55, after the health review: they were
// kept with no way to take one off). A removed layer stays listed, with Put back; screens already run keep what they read.
import { asset, places, changed } from "./state.js";
import { dataTables } from "../datatables.js";
import { savePack } from "../runbar.js";
import { withShapes } from "./accountsync.js";
import { removeLayer, restoreLayer } from "../placelayers.js";
import { note } from "./chat.js";

const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const day = (t) => (t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/** Draw the Data view for a run entry ({ record }) into box. */
export function paintData(box, entry) {
  const kept = keptLayers(box, entry);
  box.replaceChildren(...(kept ? [kept] : []), ...dataTables(entry.record));
}

// "Layers kept for this site": null when the site keeps none (or isn't on the page).
function keptLayers(box, entry) {
  const place = places.get(entry.record.tobler_run.place_id);
  const layers = place?.layers || [];
  if (!layers.length) return null;
  const sec = el("section", null, "dt-kept");
  sec.append(el("h3", "Layers added to this site"));
  sec.append(el("p", `Added to ${place.name} and used by every later analysis. Removing one doesn't change analyses already done.`));
  const ul = el("ul", null, "kept-layers");
  const live = layers.filter((l) => !l.removed_at), gone = layers.filter((l) => l.removed_at);
  for (const l of [...live, ...gone]) {
    const li = el("li", null, l.removed_at ? "removed" : "");
    const what = el("div", null, "kl-what");
    what.append(el("b", l.dataset || l.atlas_id), el("span", [l.publisher, l.licence || "licence unknown"].filter(Boolean).join(" · "), "kl-src"),
      el("span", l.removed_at ? `Removed ${day(l.removed_at)}` : `Added ${day(l.brought_at)}${l.from_run ? ` (${l.from_run})` : ""}`, "kl-when"));
    const b = el("button", l.removed_at ? "Put back" : "Remove", "chip kl-op");
    b.type = "button"; b.dataset.op = l.removed_at ? "layer-restore" : "layer-remove"; b.dataset.layer = l.atlas_id;
    b.setAttribute("aria-label", `${l.removed_at ? "Put back" : "Remove"} ${l.dataset || "this layer"} ${l.removed_at ? "on" : "from"} ${place.name}`);
    b.addEventListener("click", () => {
      const putBack = !!l.removed_at; // read before the change: removing sets it
      const did = putBack ? restoreLayer(place, l.atlas_id) : removeLayer(place, l.atlas_id);
      if (!did) return;
      note(putBack ? `${l.dataset} is back on ${place.name}; the next analysis uses it.` : `${l.dataset} is taken off ${place.name}: later analyses won't use it. Put it back from the Data tab.`);
      // The site's layers changed: the repaint saves the site (ws/state.js). The list is drawn here, at once, as it
      // always was: the repaint's own redraw of this tab (ws/tabs.js keys the Data view on the layers) comes a few
      // turns later, behind a dynamic import, and whoever pressed the button reads the list straight away.
      changed("places");
      paintData(box, entry);
    });
    li.append(what, b);
    ul.append(li);
  }
  sec.append(ul);
  return sec;
}

/** The data pack for a run, saved as one zip (the head's Download data, on the Data and Report tabs). status(text). */
export function downloadData(record, status) {
  return withShapes(record, () => savePack(record, { full: true, note: places.get(record.tobler_run.place_id)?.note || null, asset: (p) => fetch(asset(p)).then((x) => { if (!x.ok) throw new Error(`${p}: ${x.status}`); return x.json(); }), status }));
}
