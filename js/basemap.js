// The basemap's address: one owner (U17, 19 Dec). Every page that draws a basemap (the workspace, the report's maps,
// Figures, the map sheet, the briefing) reads it from here; before 19 Dec it was written out in five files.
// A tile and style service is a data source (invariant 6 is about code): neither needs a key.
export const OPENFREEMAP = "https://tiles.openfreemap.org/styles/positron";
// VersaTiles' light grey style (U18, 19 Dec; "graybeard" is now called "gray"): OpenStreetMap in the Shortbread
// schema, plus ESA WorldCover for land cover. Its UK opening tiles are about a twentieth of OpenFreeMap's. On trial
// behind a switch; it becomes the default only after Rob has tried it in Safari.
export const VERSATILES = "https://tiles.versatiles.org/assets/styles/gray/style.json";

// The style every page uses unless the workspace's switch says otherwise. The report's maps, Figures, the sheet and
// the briefing stay on this (Rob to decide whether they follow the switch).
export const BASEMAP = OPENFREEMAP;

export const BASEMAPS = {
  openfreemap: { id: "openfreemap", url: OPENFREEMAP, name: "OpenFreeMap" },
  versatiles: { id: "versatiles", url: VERSATILES, name: "VersaTiles" },
};

// Which basemap the workspace opens on: `?basemap=versatiles` (or `openfreemap`) in the address wins for that visit,
// then the saved setting (Settings → Advanced), then OpenFreeMap. Anything else reads as the default.
export function workspaceBasemap(search = "", saved = null) {
  let asked = null;
  try { asked = new URLSearchParams(search).get("basemap"); } catch { /* not an address */ }
  const pick = [asked, saved].map((v) => String(v || "").toLowerCase()).find((v) => BASEMAPS[v]);
  return BASEMAPS[pick || "openfreemap"];
}
