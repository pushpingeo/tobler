// The site grown by a distance, for drawing: each made once and shared (H36, 26 Dec). A ring close in to a detailed outline
// takes about a second to make, and the same ones were made again for every map in a report and every time an analysis was
// shown: up to half a minute of a frozen page. js/measure.js still makes every one (invariant 2); this only remembers them.
//
// - Known by the outline itself, not by whose it is, so an edited site gets new rings and two analyses of one site share.
// - Known by the number of steps too. The map, the report's maps and the sheets each ask for a different smoothness, and
//   a ring made for one is never handed to another: the shape is exactly what M.buffer gives for that call
//   (test/rings.test.mjs).
// - For drawing only. A check's own measuring calls M.buffer itself.
// - The shape is shared, so nobody may change it. The feature round it is the caller's own.
import * as M from "./measure.js";

const MOST = 80; // rings kept in all (a site has up to ten or so distances, at one or two smoothnesses a page)
const outlines = new Map(); // the outline as text → Map of "km|steps" → geometry (null where nothing comes of it), oldest first
let kept = 0;

/** `site` (a feature) grown by `km`, as M.buffer(site, km, { steps }) gives it. */
export function siteRing(site, km, { steps }) {
  if (!site?.geometry || !(steps > 0)) return M.buffer(site, km, { steps });
  const outline = JSON.stringify(site.geometry);
  const mine = outlines.get(outline) || new Map();
  outlines.delete(outline); outlines.set(outline, mine); // used last, so dropped last
  const key = `${km}|${steps}`;
  if (!mine.has(key)) {
    mine.set(key, M.buffer(site, km, { steps })?.geometry ?? null);
    kept++;
    for (const [o, rings] of outlines) { if (kept <= MOST || o === outline) break; kept -= rings.size; outlines.delete(o); }
  }
  const geometry = mine.get(key);
  return geometry ? { type: "Feature", properties: site.properties || {}, geometry } : null;
}

/**
 * Make the rings about to be drawn, one at a time, letting the page answer a tap or a scroll between them: a detailed
 * outline's take seconds together, and making them in one go is one long freeze. siteRing gives them at once afterwards.
 */
export async function readyRings(site, kms, { steps }) {
  let t = performance.now();
  for (const km of kms) {
    if (!(km > 0)) continue;
    siteRing(site, km, { steps });
    if (performance.now() - t > 50) { await breathe(); t = performance.now(); } // already kept, or a simple outline: no wait
  }
}
/** Let the page do what's waiting before going on. By a message, not a timer: a tab out of sight has its timers held to one a
 *  second, and a report opened behind another tab would take that long over each ring. */
export const breathe = () => new Promise((ok) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); ok(); };
  port2.postMessage(0);
});

/** How many are kept, of how many outlines (for the tests). */
export const ringsKept = () => ({ rings: kept, outlines: outlines.size });
