// The basemap's address: one owner (U17, 19 Dec). Every page that draws a basemap (the workspace, the report's maps,
// Figures, the map sheet, the briefing) reads it from here; before 19 Dec it was written out in five files.
// A tile and style service is a data source (invariant 6 is about code): neither needs a key.
export const OPENFREEMAP = "https://tiles.openfreemap.org/styles/positron";
// VersaTiles' light grey style ("graybeard" is now called "gray"): OpenStreetMap in the Shortbread schema, plus ESA
// WorldCover for land cover. Its UK opening tiles are about a fifteenth of OpenFreeMap's. The workspace's default
// since 19 Dec (Rob, after trying it in Safari: "the lag is gone and it looks good"); on trial behind a switch before.
export const VERSATILES = "https://tiles.versatiles.org/assets/styles/gray/style.json";

// The style the outputs use: the report's maps, Figures, the sheet and the briefing stay on OpenFreeMap (Rob, 19 Dec:
// they're what a consultant prints). Only the workspace's live map is VersaTiles.
export const BASEMAP = OPENFREEMAP;
// Its credit, said the same on every output (the health review, 19 Dec: it was written out in five files).
export const BASEMAP_CREDIT = "© OpenFreeMap, OpenMapTiles, OpenStreetMap contributors (ODbL).";

export const BASEMAPS = {
  openfreemap: { id: "openfreemap", url: OPENFREEMAP, name: "OpenFreeMap" },
  versatiles: { id: "versatiles", url: VERSATILES, name: "VersaTiles" },
};

// The workspace's own default; OpenFreeMap is where it falls back to (js/ws/map.js) when VersaTiles can't be reached.
export const WORKSPACE_DEFAULT = "versatiles";

// Which basemap the workspace opens on: `?basemap=openfreemap` (or `versatiles`) in the address wins for that visit,
// then the saved setting (Settings → Advanced → Background map), then VersaTiles. Anything else reads as the default.
export function workspaceBasemap(search = "", saved = null) {
  let asked = null;
  try { asked = new URLSearchParams(search).get("basemap"); } catch { /* not an address */ }
  const pick = [asked, saved].map((v) => String(v || "").toLowerCase()).find((v) => BASEMAPS[v]);
  return BASEMAPS[pick || WORKSPACE_DEFAULT];
}
