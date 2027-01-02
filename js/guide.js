// The guide: where things are in Tobler, in a few lines each (3 Dec 2026; a user asked for "a short guide where to
// find which tool"). Words only, no model: the page shows it as a fixed card (js/ws/guide.js), from the ? in the
// header, the link under the ways to start, or when the analyst calls show_guide. Keep every line true to the page:
// a control renamed or moved is a line changed here (test/guide.test.mjs checks the names against index.html).
// Since 9 Dec the documentation (help/, asktobler.com/help/) explains how Tobler works; the guide only says where
// things are. A section's `more` names the docs page that carries on from it (a file in help/nav.js; a test checks).
export const GUIDE_DOCS = { file: "index.html", label: "Documentation" };
export const GUIDE_INTRO = "Where things are, in brief. How Tobler works, what each analysis checks and how to read a report are in the";
export const HELP_BASE = "asktobler.com/help/";

export const GUIDE = [
  {
    id: "site", title: "Give me a site", more: { file: "places.html", label: "Finding and marking a site" },
    lines: [
      "Type it in the box at the bottom: a place, an address, coordinates or a grid reference. Roughly is fine.",
      "Or draw it, or bring a file (a shapefile, GeoJSON or KML, a plan as a PDF or picture, or a PDF report that describes the site): the shape button to the left of the box opens the drawing tools and the file button. An ArcGIS service address can be pasted in the box.",
    ],
  },
  {
    id: "work", title: "How your work is saved", more: { file: "concepts.html", label: "How Tobler works" },
    lines: [
      "A project holds your sites, and each site holds the analyses you've run on it. The site header under the panel's title opens All sites and projects: On the map, first in its list, switches between the open sites; the projects hold the rest.",
      "Each site, plan and result arrives as a card in the conversation. Tap a card's header to fold it away or open it again.",
      "A results card is the record of that analysis and doesn't change; edit the site or run it again and it's marked out of date.",
    ],
  },
  {
    id: "adjust", title: "Change a site", more: { file: "places.html", label: "Finding and marking a site" },
    lines: [
      "Edit shape on the site's card moves, rotates or resizes it; the bin deletes it. Or say it: \"make it 20 hectares\".",
      "Click a site to see its area and perimeter under its name; click anywhere else to hide them.",
    ],
  },
  {
    id: "screen", title: "Screen it", more: { file: "constraints-screen.html", label: "Constraints screening" },
    lines: [
      "Press \"Screen for environmental constraints\" above the box, or ask (\"screen it for a solar farm\").",
      "A plan card comes first: what will be checked and how far out. Press its button to run, or change it.",
      "You can also ask for the net developable area, or a contamination desk study (early version).",
    ],
  },
  {
    id: "results", title: "Read the results", more: { file: "flags.html", label: "How the flags work" },
    lines: [
      "The results card shows the headline, then findings you can open, then what was checked and what wasn't.",
      "The slider sets how far out findings are shown; the key on the map turns themes on and off.",
    ],
  },
  {
    id: "outputs", title: "Reports, data and sharing", more: { file: "outputs.html", label: "Report, briefing and data pack" },
    lines: [
      "The Report tab beside the map: the full report, with Save as PDF, Map series and Download data.",
      "Map, Report and Briefing at the top of the report move between the map, the report and a short briefing.",
      "Share beside the tabs copies a link to the analysis on the map that anyone can open.",
    ],
  },
  {
    id: "more", title: "Other things to ask",
    lines: [
      "\"What's within 5 km?\", \"show substations near the site\", \"how far is the school from the site?\", \"how high is it?\"",
      "\"Find data on flood zones here\": I'll look in Tobler's data catalogue of public map services and say what I found and on what licence.",
    ],
  },
  {
    id: "settings", title: "Projects and settings",
    lines: [
      "Signed out, projects are saved in this browser only. New project, Rename and Archive are in All sites and projects, from the site header.",
      "The gear opens Settings: units, shape colour, licences, whether conversations are saved, and your own API key.",
    ],
  },
];

// The guide as plain text, for the analyst (show_guide's result) and tests. Each section ends with its docs page, so
// the analyst can say where the longer answer is.
export function guideText(sections = GUIDE) {
  const body = sections.map((s) => `${s.title}\n${s.lines.map((l) => `- ${l}`).join("\n")}${s.more ? `\n- More: "${s.more.label}", ${HELP_BASE}${s.more.file}` : ""}`).join("\n\n");
  return `${body}\n\n${GUIDE_DOCS.label}: ${HELP_BASE}`;
}
