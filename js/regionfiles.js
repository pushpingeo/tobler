// The region files: real outlines finer than the world map, each with the country it divides and a loose box that only
// says when it's worth loading. Read by js/ukareas.js (which regions a site's reach touches) and js/reference.js (land
// or sea near a coast, 10 Dec). Its own module so neither imports the other (reference.js is below checks.js). A name is
// in one file only (test/regions.test.mjs), because the checks' `in` lists name regions without saying the file.
export const REGION_FILES = [
  { layer: "uk-areas", country: "United Kingdom", window: [-14, 49, 3.5, 61.5], label: "UK nation and council outlines" },
  { layer: "nl-areas", country: "Netherlands", window: [2.5, 50.5, 7.5, 54], label: "Dutch province outlines" },
  { layer: "au-areas", country: "Australia", window: [108, -48, 160, -8], label: "Australian state and territory outlines" },
  // The fifty states and DC (Census, 13 Dec): state practice and state layers (California's CEQA questions, state habitat).
  { layer: "us-areas", country: "United States of America", window: [-180, 17, -64, 72], label: "US state outlines" },
];
