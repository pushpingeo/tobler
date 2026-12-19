// The Data tab (the shell's tabs, 18 Dec): what the run on show read, drawn by js/datatables.js (the Data page, data.html,
// draws the same). Download data and Save as PDF are in the view's head (js/ws/tabs.js; Rob, 19 Dec ~09:05).
import { asset } from "./state.js";
import { dataTables } from "../datatables.js";
import { savePack } from "../runbar.js";

/** Draw the Data view for a run entry ({ record }) into box. */
export function paintData(box, entry) {
  box.replaceChildren(...dataTables(entry.record));
}

/** The data pack for a run, saved as one zip (the head's Download data, on the Data and Report tabs). status(text). */
export function downloadData(record, status) {
  return savePack(record, { full: true, asset: (p) => fetch(asset(p)).then((x) => { if (!x.ok) throw new Error(`${p}: ${x.status}`); return x.json(); }), status });
}
