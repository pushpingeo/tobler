// The MCP map view's libraries (6 Dec 2026), bundled into js/vendor/mcp-view.js as one classic script (global
// TV) by scripts/build-vendor.mjs, so tobler-mcp can inline it into the view's page with MapLibre: the frame loads
// nothing but the basemap. The official MCP Apps SDK (Rob, 6 Dec: a new dependency, agreed) does the handshake,
// sizing and every ui/* call; Terra Draw (the version the page uses) does the drawing.
export { App, PostMessageTransport, applyDocumentTheme, applyHostStyleVariables, applyHostFonts } from "@modelcontextprotocol/ext-apps/app-with-deps";
export { TerraDraw, TerraDrawPolygonMode, TerraDrawFreehandMode, TerraDrawRectangleMode, TerraDrawPointMode, TerraDrawSelectMode, TerraDrawRenderMode } from "terra-draw";
export { TerraDrawMapLibreGLAdapter } from "terra-draw-maplibre-gl-adapter";
export { renderWarped } from "../../js/basemapwarp.js";
