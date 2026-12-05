// Where an output page gets its run (the sheet and the map series). The link's # part holds the run slimmed: only the
// shapes the findings cite (js/share.js). Opened from the run in Tobler (?p=<project>), the page reads the whole run
// as this browser keeps it (IndexedDB, js/projectstore.js): every feature found, full shapes. Nothing leaves the
// browser (invariant 7). The stored run must be the same one as the link's: id, start time and presentation CRS.
import { decodeRun } from "./share.js";
import { loadProject } from "./projectstore.js";
import { linkedCode } from "./storedruns.js";

// This page's run code: the link's # part, or the stored run its ?run= names (B5, 5 Dec). Read once per page.
let codeOnce = null;
export function pageCode() { return (codeOnce ||= linkedCode(globalThis.location)); }

export function sameRun(stored, linked) {
  const a = linked?.tobler_run, b = stored?.tobler_run;
  return !!a && !!b && b.id === a.id && b.started_at === a.started_at && b.presentation_crs?.code === a.presentation_crs?.code
    && !!stored.features?.some((f) => f.properties?.role === "site");
}

// { record, full }: full is true when the whole run was found in this browser.
export async function openRun(hash, projectId, { load = loadProject } = {}) {
  const linked = await decodeRun(String(hash || "").replace(/^#/, ""));
  if (!projectId) return { record: linked, full: false };
  try {
    const project = await load(projectId);
    const hit = (project?.runs || []).find((x) => sameRun(x, linked));
    return hit ? { record: hit, full: true } : { record: linked, full: false };
  } catch { return { record: linked, full: false }; }
}
