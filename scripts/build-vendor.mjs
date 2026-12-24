// Bundles third-party code into js/vendor so the site doesn't depend on CDNs at run time.
// Usage: npm install && node scripts/build-vendor.mjs
import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("js/vendor", { recursive: true });
// The MCP map view's bundle (6 Dec): a classic script, global TV, inlined into the view by tobler-mcp.
// `node scripts/build-vendor.mjs mcp-view` builds only this one (the others are left byte for byte).
const ONLY = process.argv[2];
async function mcpView() {
  await build({ entryPoints: ["scripts/vendor/mcp-view.mjs"], bundle: true, format: "iife", globalName: "TV", minify: true,
    platform: "browser", outfile: "js/vendor/mcp-view.js", legalComments: "eof", logLevel: "warning" });
}
if (ONLY === "mcp-view") { await mcpView(); console.log("js/vendor/mcp-view.js written"); process.exit(0); }
// Reading PDFs (13 Dec, Rob's yes 17:07): pdf.js (Apache 2.0) for text, layers and drawings, with its worker (the "legacy" build, which also runs in Node for the MCP engine and the tests); pdf-lib
// (MIT) for a GeoPDF's georeferencing, which pdf.js doesn't expose. Copied as published (already minified ES modules,
// licence comments kept); loaded only when someone drops a PDF. `node scripts/build-vendor.mjs pdf` copies only these.
function pdfVendor() {
  copyFileSync("node_modules/pdfjs-dist/legacy/build/pdf.min.mjs", "js/vendor/pdf.js");
  copyFileSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "js/vendor/pdf.worker.js");
  copyFileSync("node_modules/pdf-lib/dist/pdf-lib.esm.min.js", "js/vendor/pdf-lib.js");
  // pdf.js's own decoders for JPEG 2000 (OpenJPEG, BSD 2-clause) and JBIG2 (PDFium, BSD 3-clause or Apache 2.0) pictures (Rob's yes,
  // 24 Dec), with their licences. pdf.js fetches one only when a page holds such a picture (js/figureplace.js openPdf).
  mkdirSync("js/vendor/pdf-wasm", { recursive: true });
  for (const f of ["openjpeg.wasm", "jbig2.wasm", "LICENSE_OPENJPEG", "LICENSE_PDFJS_OPENJPEG", "LICENSE_JBIG2", "LICENSE_PDFJS_JBIG2"]) copyFileSync(`node_modules/pdfjs-dist/wasm/${f}`, `js/vendor/pdf-wasm/${f}`);
}
if (ONLY === "pdf") { pdfVendor(); console.log("js/vendor/pdf.js, pdf.worker.js and pdf-lib.js and pdf-wasm/ written"); process.exit(0); }
pdfVendor();
await mcpView();
mkdirSync("fonts", { recursive: true });
for (const name of ["turf", "draw", "osmtogeojson", "fileread", "flatgeobuf", "geodesic"]) {
  await build({ entryPoints: [`scripts/vendor/${name}.mjs`], bundle: true, format: "esm", minify: true,
    ...(name === "flatgeobuf" ? { inject: ["scripts/vendor/flatgeobuf-fetch.mjs"] } : {}),
    outfile: `js/vendor/${name}.js`, legalComments: "eof", logLevel: "warning" });
}
// The data pack (step 2e): fflate's zip and sql.js's browser build; the SQLite engine's .wasm is copied beside it.
await build({ entryPoints: ["scripts/vendor/datapack.mjs"], bundle: true, format: "esm", minify: true, platform: "browser",
  outfile: "js/vendor/datapack.js", legalComments: "eof", logLevel: "warning" });
copyFileSync("node_modules/sql.js/dist/sql-wasm-browser.wasm", "js/vendor/sql-wasm.wasm");
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl.js", "js/vendor/maplibre-gl.js");
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl.css", "js/vendor/maplibre-gl.css");
for (const f of ["public-sans-latin-wght-normal.woff2", "public-sans-latin-ext-wght-normal.woff2", "public-sans-latin-wght-italic.woff2"])
  copyFileSync(`node_modules/@fontsource-variable/public-sans/files/${f}`, `fonts/${f}`);
console.log("vendor files written");
