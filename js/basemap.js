// The basemap's address: one owner (U17, 19 Dec). Every page that draws a basemap (the workspace, the report's maps,
// Figures, the map sheet, the briefing) reads it from here; before 19 Dec it was written out in five files.
// A tile and style service is a data source (invariant 6 is about code): OpenFreeMap's Positron, no key.
export const OPENFREEMAP = "https://tiles.openfreemap.org/styles/positron";

// The style every page uses.
export const BASEMAP = OPENFREEMAP;
