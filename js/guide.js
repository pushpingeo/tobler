// The guide: where things are in Tobler, in a few lines each (3 Dec 2026; a user asked for "a short guide where to
// find which tool"). Words only, no model: the page shows it as a fixed card (js/ws/guide.js), from the ? in the
// header, the link under the ways to start, or when the analyst calls show_guide. Keep every line true to the page:
// a control renamed or moved is a line changed here (test/guide.test.mjs checks the names against index.html).
export const GUIDE_VERSION = "1.0";

export const GUIDE = [
  {
    id: "site", title: "Give me a site",
    lines: [
      "Type it in the box at the bottom: a place, an address, coordinates or a grid reference. Roughly is fine.",
      "Or draw it: the shape button to the left of the box opens the drawing tools (a point, a line, an area, a rectangle or a circle).",
      "Or bring a file: the file button in the same tools takes a shapefile, zip, GeoJSON or KML (from Google Earth, say). You can also paste an ArcGIS service address in the box.",
    ],
  },
  {
    id: "work", title: "How your work is kept",
    lines: [
      "A project holds your sites, and each site holds the screens you've run on it. Sites and screens, under the header, lists them.",
      "Each piece of work arrives as a card in the conversation: one for each site, a plan before each screen, and a results card once it has run.",
      "A results card is a complete record of that screen: the site as it was, what was checked, how far out, what was found and where each fact came from. Running another screen or editing the site doesn't change it; it's marked out of date instead.",
      "Tap a card's header to fold it away or open it again. Older cards fold themselves when a new screen arrives. Pick a screen in Sites and screens to see it on the map again.",
    ],
  },
  {
    id: "adjust", title: "Change a site",
    lines: [
      "Each site has a card in the conversation. Adjust moves, rotates or resizes it; the bin deletes it.",
      "Or say it, for example \"make it 20 hectares\".",
      "Sizes show on the map as you draw or adjust. Click a site to see its area and perimeter under its name; click anywhere else to hide them.",
    ],
  },
  {
    id: "screen", title: "Screen it",
    lines: [
      "Press \"Screen for environmental constraints\" above the box, or ask (\"screen it for a solar farm\").",
      "A plan card comes first: what's planned, what will be checked and how far out. Press its button to run, or change it.",
      "You can also ask for the net developable area, or a contamination desk study (early version).",
    ],
  },
  {
    id: "results", title: "Read the results",
    lines: [
      "The run card shows the headline, then findings you can open, then what was checked and what wasn't.",
      "The slider sets how far out findings are shown, from on the site to the furthest check.",
      "Findings are drawn on the map by theme; the key on the map turns themes on and off.",
    ],
  },
  {
    id: "outputs", title: "Reports, data and sharing",
    lines: [
      "Open report on the run card: the full report, with Save as PDF, Map series and Download data (a GeoPackage, CSVs and a QGIS project).",
      "Map, Report and Briefing at the top of the report move between the map, the report and a short briefing of the screen.",
      "The link button on the run card copies a link anyone can open.",
      "Every report lists its sources, their licences and the attribution statements they ask for.",
    ],
  },
  {
    id: "more", title: "Other things to ask",
    lines: [
      "\"What's within 5 km?\", \"show substations near the site\", \"how far is the nearest SSSI?\", \"how high is it?\"",
      "\"How far is the school from the site?\", \"how big is that field?\": measured in code and drawn on the map as a line, until you next click the map.",
      "\"Find data on flood zones here\": I'll look in the atlas of public map services and say what I found and on what licence.",
    ],
  },
  {
    id: "settings", title: "Projects and settings",
    lines: [
      "Your projects are saved in this browser only. \"Start a new project\" is in Sites and screens; earlier projects stay listed there.",
      "The gear opens Settings: units, the site's colour, your own API key and whether conversations are saved.",
    ],
  },
];

// The guide as plain text, for the analyst (show_guide's result) and tests.
export function guideText(sections = GUIDE) {
  return sections.map((s) => `${s.title}\n${s.lines.map((l) => `- ${l}`).join("\n")}`).join("\n\n");
}
