// The pages that load Tobler's modules: each with its entry module and stylesheets. Read by scripts/stamp.mjs (the
// repo's version stamps) and web/build.mjs (the built copy's bundles, H16, 15 Dec), so the two can't drift.
export const PAGES = [
  { page: "index.html", entry: "js/workspace.js", css: ["css/workspace.css", "css/datatables.css"] },
  { page: "report.html", entry: "js/reportpage.js", css: ["css/base.css", "css/report.css"] },
  { page: "sheet.html", entry: "js/sheetpage.js", css: "css/sheet.css" },
  { page: "series.html", entry: "js/seriespage.js", css: ["css/base.css", "css/sheet.css"] }, // the run bar (4 Dec)
  { page: "video.html", entry: "js/videopage.js", css: ["css/base.css", "css/video.css"] },
  { page: "data.html", entry: "js/datapage.js", css: ["css/base.css", "css/datatables.css"] }, // the Data page (19 Dec)
];
