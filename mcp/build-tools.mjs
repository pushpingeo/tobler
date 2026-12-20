// Writes mcp/tools.json: the tools tobler-mcp offers an MCP host, with their input schemas taken from the page's own
// tool definitions (js/placetools.js), so the two can't drift. Descriptions are written for a host's model, which knows
// nothing of Tobler's page. node mcp/build-tools.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { placeToolDefs } from "../js/placetools.js";

const page = Object.fromEntries(placeToolDefs([]).map((t) => [t.name, t.input_schema]));
const pick = (schema, drop = [], extra = {}) => {
  const properties = Object.fromEntries(Object.entries(schema.properties).filter(([k]) => !drop.includes(k)));
  return { type: "object", properties: { ...properties, ...extra }, required: (schema.required || []).filter((k) => !drop.includes(k)) };
};
const screenSchema = (() => {
  const s = pick(page.screen_site, ["whole"]);
  s.properties.place.description = "The place's name, as make_place or list_places gave it";
  return s;
})();
// screen_place takes the plan_id plan_screen gave (fault 55): the plan the person saw is the plan that runs.
const screenRunSchema = (() => {
  const s = JSON.parse(JSON.stringify(screenSchema));
  s.properties.plan_id = { type: "string", description: "The plan_id from plan_screen for this place with these same inputs, after the person said yes to that plan" };
  s.required = [...s.required, "plan_id"];
  return s;
})();
const runId = { type: "object", properties: { run_id: { type: "string", description: "The run_id screen_place gave (22 characters)" } }, required: ["run_id"] };

const RULE = "Tobler does all geometry and measuring with its own tools: never work out distances, areas or positions yourself, and quote its figures as given.";
export const TOOLS = [
  {
    name: "find_place",
    title: "Find a place",
    description: `Search for a named place, asset or feature (OpenStreetMap, Wikidata, Natural Earth towns, a few fast offshore layers, and with kind and area the AI Living World Atlas catalogue of published map services). Typed coordinates (decimal degrees, degrees-minutes-seconds, a British National Grid reference) are read by Tobler and come back as a candidate at that position. Returns candidates with ids (C1, C2…), type, source, licence, a centre and size. Candidates are saved for this key, so make_place can build a site from one in a later call. ${RULE}`,
    inputSchema: pick(page.find_place),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "make_place",
    title: "Make a site from a candidate",
    description: `Build a site (a place Tobler can screen) from a candidate or an existing place, with a deterministic geometry tool: a point, a square, circle or rectangle of a given size, the candidate's own outline (shape "feature"), or a buffer around it, optionally offset and rotated. The place is saved for this key and is referred to by the name the reply gives. Show the person what was built (name, size and where) before screening it. If the person has given a boundary file, use site_from_file instead: never stand a shape in for their outline. ${RULE}`,
    inputSchema: pick(page.make_place),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "site_from_file",
    title: "Make a site from the person's own file",
    description: `Make the site from a boundary file the person has given you (a red line, a site outline, a cable route): GeoJSON, KML, KMZ, a zipped shapefile, or a shapefile's parts. Pass the file's contents exactly as they are, never converted, reprojected, simplified or summarised: text for GeoJSON, KML and .prj; base64 for a zip, KMZ, .shp, .shx and .dbf. If a zip holds more than the boundary (images, documents), send only the boundary layer's parts. Tobler reads the file, places it from its own coordinate system (choosing the datum transformation from the EPSG registry for where it is) and measures it, so you never work out its position, area or grid reference yourself. If the file holds several features, or its coordinates need a transformation chosen, or points and lines need a width, the reply says so and the file is held: ask the person, then call again with features, transformation or width_m and without files. Through MCP the file is read by Tobler's server; the site made from it is saved for this key and in its analyses (90 days). ${RULE}`,
    inputSchema: {
      type: "object",
      properties: {
        files: { type: "array", description: "The file, or a shapefile's parts, as given. Leave out when answering a question about a file already sent.", items: {
          type: "object",
          properties: {
            name: { type: "string", description: "The file name with its extension, e.g. boundary.geojson, site.kml, redline.zip, redline.shp" },
            text: { type: "string", description: "The contents, for text files (GeoJSON, KML, .prj)" },
            base64: { type: "string", description: "The contents in base64, for binary files (zip, KMZ, .shp, .shx, .dbf)" },
          },
          required: ["name"],
        } },
        features: { type: "array", items: { type: "string" }, description: "Which features make the site (ids from the reply, F1, F2…, or [\"all\"]), as the person chose" },
        combine: { type: "string", enum: ["parts", "separate"], description: "Several features: one site in pieces (parts) or one site each (separate), as the person said" },
        width_m: { type: "number", description: "For points and lines only: the width round them in metres, as the person gave it" },
        transformation: { type: "string", description: "Only when the reply asked for one: the EPSG code of the transformation the person chose, or 'none'" },
        name: { type: "string", description: "Optional: the site's name, if the person gave one" },
        words: { type: "string", description: "The person's own words about the site, if any" },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "list_places",
    title: "List sites",
    description: "The sites saved for this key: name, its project (null if none), how each was made, its size, a centre and one line on where it is. Archived sites aren't listed and can't be used; with include_archived, their names, projects and when they were archived are listed apart. Places are saved for 90 days.",
    inputSchema: { type: "object", properties: { include_archived: { type: "boolean", description: "Also list archived sites (names, projects and dates only), when the person asks about sites they've archived" } } },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "find_features_near",
    title: "Find features near a place",
    description: `Find features of a type (from Tobler's data catalogue and OpenStreetMap) within a radius of a candidate or a place (50 km at most), with each one's distance from the place's edge (0 = inside or touching), its source and licence. Reports how many were found and how many are listed; when the count is a sample it says "at least". Catalogue layers are matched by topic, so a search can return related layers as well as the thing itself (habitat inventories and land management agreements under "protected area", landscape character areas under "heritage site", statistical areas under "settlement"): read each one's type and source before calling it one. For designated sites, heritage assets and flood zones with their distances, use the constraints screening (plan_screen, screen_place), which reads each from its named national layer. ${RULE}`,
    inputSchema: pick(page.find_features_near, ["theme"]),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "measure",
    title: "Measure",
    description: `Measure with Tobler's tools: with from alone, a thing's own size (area and perimeter, or length); with to as well, the shortest distance between the two, edge to edge, and for two points the bearing. Each is a place name or a candidate id; a candidate that came with a published outline (a town's boundary) is measured as that outline. ${RULE}`,
    inputSchema: page.measure,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "plan_screen",
    title: "Plan a constraints screening",
    description: "What a constraints screening of a place would check and how far out, before it runs: every check by name with how far it looks, which are required checks, which have no data for this place and why, and what the person's distances changed. Nothing is fetched and no model is called. Show this plan to the person, including what has no data, and get their yes before screen_place, which needs the plan_id it gives. Any change to the site, what's planned or the distances makes a new plan, to show again. It is what the page's plan card shows.",
    inputSchema: screenSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "screen_place",
    title: "Screen a place for environmental constraints",
    description: `Run Tobler's constraints screening on a place, as one sealed run: every check in its plan is measured against published data (protected sites, heritage, water, flood, homes, infrastructure and more, by country), then one judgement writes the flags. Takes 1 to 3 minutes. Returns the headline, the flags with where each is and its source, what was checked, what was NOT checked and why, and links to the full report and a narrated briefing anyone with the link can open (saved 90 days). Say what wasn't checked: "not checked" never means "none". Uses one of this key's daily screens. Needs the plan_id of a plan the person has seen and agreed to, made with these same inputs: if there's none, or the inputs differ, nothing runs and the plan comes back to show. ${RULE}`,
    inputSchema: screenRunSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "get_run",
    title: "Read a screening run",
    description: "A stored run's detail for follow-up questions, without running it again: flags with their evidence (name, distance, band, dataset, publisher), every check and its result, and the gaps.",
    inputSchema: runId,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_briefing",
    title: "Read an analysis's briefing",
    description: "The narrated briefing of a stored analysis as text: its scenes and every sentence, written by Tobler from the analysis (no model), and the link that plays it with a map and voice. Quote it rather than rewording its figures.",
    inputSchema: runId,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "send_feedback",
    title: "Send feedback to Tobler",
    description: "Pass the person's feedback to the people who build Tobler: what they were trying to do, what they expected, and what happened instead. Use it only when the person asks to send feedback, or says yes when you offer (offer when Tobler didn't do what they expected). Write it in their words as far as you can, not your own judgement of Tobler. Show them what will be sent and send it after their yes. Leave out names, email addresses and other personal details unless they ask for them to be included. A person reads it in a weekly review; it changes nothing automatically and is saved for 90 days.",
    inputSchema: {
      type: "object",
      properties: {
        expected: { type: "string", description: "What the person expected Tobler to do or say, in their words" },
        happened: { type: "string", description: "What happened instead, in their words" },
        asked: { type: "string", description: "What they asked or were trying to do, if it helps" },
        run_id: { type: "string", description: "The run_id it's about, if there is one" },
        kind: { type: "string", enum: ["wrong", "missing", "confusing", "slow", "idea", "praise"], description: "What sort of feedback, if clear" },
      },
      required: ["expected", "happened"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
];

const out = JSON.stringify({ generated: "by mcp/build-tools.mjs from js/placetools.js; don't edit", tools: TOOLS }, null, 1) + "\n";
const path = new URL("./tools.json", import.meta.url);
if (process.argv.includes("--check")) {
  let now = "";
  try { now = readFileSync(path, "utf8"); } catch { /* missing */ }
  if (now !== out) { console.error("mcp/tools.json is out of date: run node mcp/build-tools.mjs"); process.exit(1); }
  console.log("mcp/tools.json is current");
} else {
  writeFileSync(path, out);
  console.log(`mcp/tools.json: ${TOOLS.map((t) => t.name).join(", ")}`);
}
