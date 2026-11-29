// Writing the data pack in the browser (step 2e): a zip (fflate) holding a GeoPackage (SQLite, through sql.js).
// Loaded only when the person asks for the data. The SQLite engine's .wasm sits beside this file in js/vendor.
export { zipSync, strToU8 } from "fflate";
export { default as initSqlJs } from "sql.js/dist/sql-wasm-browser.js";
