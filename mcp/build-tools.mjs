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
const runId = { type: "object", properties: { run_id: { type: "string", description: "The run_id screen_place gave (22 characters)" } }, required: ["run_id"] };

const RULE = "Tobler does all geometry and measuring in code: never work out distances, areas or positions yourself, and quote its figures as given.";
export const TOOLS = [
  {
    name: "find_place",
    title: "Find a place",
    description: `Search for a named place, asset or feature (OpenStreetMap, Wikidata, Natural Earth towns, a few fast offshore layers, and with kind and area the AI Living World Atlas catalogue of published map services). Typed coordinates (decimal degrees, degrees-minutes-seconds, a British National Grid reference) are read in code and come back as a candidate at that position. Returns candidates with ids (C1, C2…), type, source, licence, a centre and size. Candidates are kept for this key, so make_place can build a site from one in a later call. ${RULE}`,
    inputSchema: pick(page.find_place),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "make_place",
    title: "Make a site from a candidate",
    description: `Build a site (a place Tobler can screen) from a candidate or an existing place, with a deterministic geometry tool: a point, a square, circle or rectangle of a given size, the candidate's own outline (shape "feature"), or a buffer around it, optionally offset and rotated. The place is kept for this key and is referred to by the name the reply gives. Show the person what was built (name, size and where) before screening it. ${RULE}`,
    inputSchema: pick(page.make_place),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  {
    name: "list_places",
    title: "List sites",
    description: "The sites kept for this key: name, how each was made, its size, a centre and one line on where it is. Places are kept for 90 days.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "find_features_near",
    title: "Find features near a place",
    description: `Find features of a type (from the atlas catalogue and OpenStreetMap) within a radius of a candidate or a place, with each one's distance from the place's edge (0 = inside or touching), its source and licence. Reports how many were found in all and how many are listed. ${RULE}`,
    inputSchema: pick(page.find_features_near, ["theme"]),
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "measure",
    title: "Measure",
    description: `Measure in code: with from alone, a thing's own size (area and perimeter, or length); with to as well, the shortest distance between the two, edge to edge, and for two points the bearing. Each is a place name or a candidate id. ${RULE}`,
    inputSchema: page.measure,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "plan_screen",
    title: "Plan a constraints screen",
    description: "What a constraints screen of a place would check and how far out, before it runs: the number of checks, how many have no data for this place, the distances used and the scale. Nothing is fetched and no model is called. Show this plan to the person and get their yes before screen_place: it is what the page's plan card shows.",
    inputSchema: screenSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "screen_place",
    title: "Screen a place for environmental constraints",
    description: `Run Tobler's constraints screen on a place, as one sealed run: every check in its plan is measured against published data (protected sites, heritage, water, flood, homes, infrastructure and more, by country), then one judgement writes the flags. Takes 1 to 3 minutes. Returns the headline, the flags with where each is and its source, what was checked, what was NOT checked and why, and links to the full report and a narrated briefing anyone with the link can open (kept 90 days). Say what wasn't checked: "not checked" never means "none". Uses one of this key's daily screens. Run plan_screen first and show the plan. ${RULE}`,
    inputSchema: screenSchema,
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
    title: "Read a run's briefing",
    description: "The narrated briefing of a stored run as text: its scenes and every sentence, written by code from the run (no model), and the link that plays it with a map and voice. Quote it rather than rewording its figures.",
    inputSchema: runId,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "send_feedback",
    title: "Send feedback to Tobler",
    description: "Pass the person's feedback to the people who build Tobler: what they were trying to do, what they expected, and what happened instead. Use it only when the person asks to send feedback, or says yes when you offer (offer when Tobler didn't do what they expected). Write it in their words as far as you can, not your own judgement of Tobler. Show them what will be sent and send it after their yes. Leave out names, email addresses and other personal details unless they ask for them to be included. A person reads it in a weekly review; it changes nothing automatically and is kept 90 days.",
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
