// Tools the conversation agent uses to find places and build areas from words.
// The model works with ids (C3 for a found candidate, "Area 1" for a place); geometry stays here.
// A host object supplies the project's places and reference data, so the same code runs in the page and in the evaluation.
import { GUIDE, guideText } from "./guide.js";
import { bringIn } from "./bringin.js";
import { placeRole, notASite } from "./siterole.js";
import { placesFromFile, fileSummary, fileOriginText } from "./fileimport.js";
import { serviceOriginText } from "./servicesite.js";
import * as turf from "./vendor/turf.js";
import * as G from "./geometry.js";
import * as R from "./reference.js";
import * as U from "./units.js";
import { rateConfidence, runCheck, MATCHES } from "./confidence.js";
import { atlasFindNamed, atlasOutline, NAMED_KINDS, describeChecked } from "./atlasfeatures.js";
import { DATA_TOOL_DEFS, createDataTools, geometryDistanceKm } from "./datatools.js";
import { EPSG_TOOL_DEFS, createEpsgTools } from "./epsgtools.js";
import { elevationFrom, elevationSignificance } from "./elevation.js";
import { themeFor, TOPIC_IDS } from "./findings.js";
import { ASSET_TYPES } from "./reach.js";
import { readAsset, settleAsset } from "./assetwords.js";
import { deviceOriginText, ASK_ABOVE_M } from "./devicelocation.js";
import { searchAnchors, searchNominatim, searchNaturalEarth, searchWikidata, findFeaturesNear, featureOutline, FEATURE_TYPES, candidate, settlementNear } from "./gazetteer.js";
import { parseCoordinates, formatLatLon } from "./coords.js";
import { shapeMeasure, between, lineText } from "./measures.js";
import { maxOf } from "./arrays.js";
import * as M from "./measure.js";
import { keptRecordFor } from "./nativefeatures.js";
import { keepOf } from "./kept.js";

// What didn't answer in a find_place search (fault 28), as short lines: the name searches that failed, the catalogue's
// layer search, and catalogue layers that failed or were too slow. Code decides; the analyst only reports it.
export function notAnswered({ errors = [], atlas = null } = {}) {
  const out = [...new Set(errors)];
  // Only a search that failed: "the atlas isn't connected" or "the map view is too wide" is a choice, said elsewhere.
  if (atlas?.not_checked && atlas.failed) out.push(`The catalogue: ${atlas.not_checked}`);
  else if (atlas?.layer_search_failed?.length) out.push(`The catalogue's layer search, in part: ${atlas.layer_search_failed.join("; ")}`);
  const lc = atlas?.layers_checked;
  if (lc?.failed?.length) out.push(`Catalogue layers that failed: ${lc.failed.join("; ")}${lc.more_failed ? ` and ${lc.more_failed} more` : ""}`);
  if (lc?.too_slow) out.push(`Catalogue layers too slow to answer: ${(lc.too_slow_layers || []).join("; ")}${lc.too_slow > (lc.too_slow_layers || []).length ? ` (${lc.too_slow} in all)` : ""}`);
  return out;
}

// Candidates of one name within this distance are one place, not a choice.
export const SAME_PLACE_KM = 0.3;
const sameNameNear = (a, b) => {
  if (String(a.name).trim().toLowerCase() !== String(b.name).trim().toLowerCase()) return false;
  // The same kind of thing too: a platform and the field round it share a name and a place but are different choices.
  const kind = (c) => `${String(c.type || "").split(":")[0].trim().toLowerCase()}|${String(c.geometry?.type || "").replace(/^Multi/, "")}`;
  if (kind(a) !== kind(b)) return false;
  try { return geometryDistanceKm(a.geometry, b.geometry) <= SAME_PLACE_KM; } catch { return false; }
};
// How a choice is named to the person: its name, and where it is when names repeat ("Brimstage Road, Heswall").
export function choiceLabels(list) {
  const out = new Map();
  const count = new Map();
  for (const c of list) count.set(c.name, (count.get(c.name) || 0) + 1);
  for (const c of list) {
    if (count.get(c.name) < 2) { out.set(c, c.name); continue; }
    const parts = String(c.extra?.place || "").split(",").map((x) => x.trim()).filter((x) => x && x !== c.name && !/^\d/.test(x) && !/^[A-Z]{1,2}\d/.test(x));
    out.set(c, parts.length ? `${c.name}, ${parts[0]}` : c.name);
  }
  return out;
}

// The developable area skill's asset types and rule ids (skills/developable-area/SKILL.md "Rules"; a test checks they
// match), so the analyst can pass only what the skill knows.
export const BUDGET_ASSETS = ["solar", "bess", "wind-onshore", "warehouse", "general"];
export const BUDGET_RULE_IDS = ["nature-sites", "monuments", "world-heritage", "ancient-woodland", "water-bodies", "buildings", "roads-rail", "watercourses", "power-lines", "pipelines", "homes", "listed-buildings", "flood-zone-3", "flood-zone-2", "surface-water", "bmv-farmland", "grade-3-unsplit", "peat"];

// Common names that aren't Natural Earth's own, and seas (energy basins especially) by rough box.
const COUNTRY_ALIASES = { "united states": "united states of america", us: "usa", america: "united states of america", "u.s.": "usa", "u.s.a.": "usa",
  uk: "united kingdom", britain: "united kingdom", "great britain": "united kingdom", "russian federation": "russia",
  "democratic republic of the congo": "dem. rep. congo", drc: "dem. rep. congo", "ivory coast": "côte d'ivoire", "south korea": "south korea", uae: "united arab emirates" };
const box = (label, bbox) => ({ label, bbox });
const GOM = box("the Gulf of Mexico (Gulf of America)", [-98, 17.5, -80, 31]);
const SEAS = {
  "gulf of mexico": GOM, "gulf of america": GOM, gom: GOM,
  "north sea": box("the North Sea", [-4.5, 50.5, 12, 62]), "central north sea": box("the central North Sea", [-2, 55, 6, 58.5]),
  "irish sea": box("the Irish Sea", [-7, 51.5, -2.5, 55]), "celtic sea": box("the Celtic Sea", [-11, 48, -4, 52]),
  "norwegian sea": box("the Norwegian Sea", [-5, 62, 20, 72]), "barents sea": box("the Barents Sea", [15, 68, 60, 81]),
  "baltic sea": box("the Baltic Sea", [9, 53, 31, 66]), "mediterranean": box("the Mediterranean", [-6, 30, 36.5, 46]), "mediterranean sea": box("the Mediterranean", [-6, 30, 36.5, 46]),
  "gulf of guinea": box("the Gulf of Guinea", [-10, -6, 12, 7]), "persian gulf": box("the Persian Gulf", [47.5, 23, 57, 31]), "arabian gulf": box("the Persian Gulf", [47.5, 23, 57, 31]),
  "red sea": box("the Red Sea", [32, 12, 44, 30]), "caspian sea": box("the Caspian Sea", [46, 36, 55.5, 47.5]), "black sea": box("the Black Sea", [27, 40.5, 42, 47.5]),
  "caribbean": box("the Caribbean", [-88, 9, -59, 23]), "caribbean sea": box("the Caribbean", [-88, 9, -59, 23]),
  "south china sea": box("the South China Sea", [99, -3, 122, 25]), "timor sea": box("the Timor Sea", [122, -15.5, 133, -8]), "bass strait": box("Bass Strait", [143, -41.5, 149, -38]),
  "bay of bengal": box("the Bay of Bengal", [79, 5, 95, 23]), "arabian sea": box("the Arabian Sea", [51, 5, 77, 26]),
  "gulf of thailand": box("the Gulf of Thailand", [99, 5, 105.5, 14]), "java sea": box("the Java Sea", [105, -7.5, 119, -3]),
  "santos basin": box("the Santos Basin", [-49, -28, -40, -22]), "campos basin": box("the Campos Basin", [-42.5, -24, -39, -20.5]),
};

// A named project ("The Droves solar farm", "Newlands Hill wind farm"): the atlas is asked too, by the kind its name
// says, even when the analyst didn't give one (25 Nov: "Droves solar farm" by name only never reached the Planning
// Inspectorate's outline). Only names that say plainly what they are.
export const PROJECT_KINDS = [
  [/\b(wind ?farms?|wind ?parks?|wind energy|wind turbines?)\b/i, "wind farm or lease"],
  [/\b(solar ?(farms?|parks?|pv|scheme|project)|photovoltaic|battery (energy )?storage|bess|power (station|plant)|energy (park|centre|center)|hydro(electric|power)? (scheme|station|plant)|gas[- ]fired|biomass plant|energy from waste)\b/i, "power plant"],
  [/\b(mines?|quarry|quarries|colliery|opencast)\b/i, "mine or quarry"],
];
export function projectKind(names = []) {
  for (const n of names) for (const [re, k] of PROJECT_KINDS) if (re.test(n)) return k;
  return null;
}
const GENERIC_WORDS = /^(the|of|a|an|platform|platforms|field|fields|block|blocks|licen[cs]e|lease|mine|mines|farm|wind|solar|offshore|onshore|oil|gas|plant|power|station|project|site|terminal|port|harbour|harbor|tlp|spar|fpso|installation|facility|development|area|park|reserve)$/i;

// Words in the person's message that ask for the map to move (show_area).
// "now to Edinburgh" and the like (9 Dec): a follow-up that takes its verb from the turn before.
const SEE_WORDS = /\b(zoom|show|go to|take me|move the map|pan|cent(?:re|er)|fly|let me see|can i see|look at|where is|where's|(?:now|over|across|back|then|next|onto|on) to|head (?:to|over)|jump to|switch to|hop to)\b/i;

// Kinds of place that can hold a site: a town, a village, a council (13 Dec, the panel review's rule 1).
const AREA_KINDS = /\b(city|town|village|hamlet|suburb|neighbourhood|quarter|locality|municipality|county|district|borough|parish|administrative|province|state|region)\b/i;

// Kinds of place that are wide: a centre-only result of one of these is shown with 15 km round it, not 5.
const WIDE_KINDS = /region|county|district|borough|province|city|metropolitan|area\b/i;

const walkCoords = (g) => { const out = []; const w = (c) => (typeof c[0] === "number" ? out.push(c) : c.forEach(w)); w(g.coordinates); return out; };

const round = (v, d = 3) => (v == null ? v : Math.round(v * 10 ** d) / 10 ** d);

export function placeToolDefs(skills) {
  return [
    {
      name: "load_skill",
      description: `Load a skill: a written method for a kind of GIS work. Load it before doing that work and follow it. Available: ${skills.map((s) => `${s.name} (${s.description})`).join("; ")}`,
      input_schema: { type: "object", properties: { name: { type: "string", enum: skills.map((s) => s.name) } }, required: ["name"] },
    },
    {
      name: "find_place",
      description: "Search for a named place, asset or feature. Always searches OpenStreetMap (Nominatim), Wikidata (good for named mines, dams, power plants and ports), Natural Earth towns and a few fast layers (NSTA offshore installations, fields and UK licensing blocks; Crown Estate and Crown Estate Scotland offshore wind lease areas). Give `kind` and `area` to also search the AI Living World Atlas catalogue: it finds the published layers that hold that kind of thing in that area (any country) and searches them for the name. Do that for things OpenStreetMap rarely holds: licence blocks and concessions, fields, wells, leases, protected areas, official boundaries, numbered roads. The reply lists the layers searched, so you can say what was and wasn't checked. Returns candidates with ids (C1, C2…), type, source, position and size. Coordinates in the query (decimal degrees, degrees-minutes-seconds, or a British National Grid reference or eastings and northings) are read in code and returned as a candidate at that position, not searched for as a name.",
      input_schema: {
        type: "object",
        properties: {
          query: { type: "string", description: "The name or reference to search for, e.g. 'Jackdaw', 'Mocuba', '30/2', 'OML 145', 'Lake Turkana'" },
          also: { type: "array", items: { type: "string" }, maxItems: 3, description: "Optional: up to three other spellings or forms searched at the same time, e.g. ['Tasiast mine', 'Tasiast gold'] or ['Oil Mining Lease 145']. Cheaper than separate calls." },
          near: { type: "string", description: "Optional: a candidate id or place name to search near" },
          country: { type: "string", description: "Optional ISO 3166 two-letter country code to restrict OpenStreetMap results" },
          kind: { type: "string", enum: Object.keys(NAMED_KINDS), description: "Optional: what kind of thing it is, to search Tobler's data catalogue for it" },
          area: { type: "string", description: "With kind: where to look. A country name (its waters are included), a candidate id or a place name. Leave it out to use the map view." },
        },
        required: ["query"],
      },
    },
    {
      name: "find_features_near",
      description: `Find features of a type (from Tobler's data catalogue and OpenStreetMap) within a radius of an anchor (a candidate or a place). For an area or line, distances are from its edge (0 = inside or touching); for a point, from the point, with bearing. Reports how many were found in all and how many are listed. Found features go on the map and stay there when the anchor is a place, or the person asked for that kind of thing; round a candidate they're for you only (to find a site) and aren't drawn. Assets near a point come largest first, everything else nearest first. Use it for "schools near X" or "hospitals within 5 km of Area 1", and to find an asset once a town anchors the search. One call does the whole search: don't search by name for kinds of things. Types: ${Object.keys(FEATURE_TYPES).join(", ")}.`,
      input_schema: {
        type: "object",
        properties: {
          anchor: { type: "string", description: "Candidate id (e.g. C2) or place name (e.g. Area 1)" },
          feature_type: { type: "string", enum: Object.keys(FEATURE_TYPES) },
          radius_km: { type: "number", description: "Search radius, 0.5 to 50 km" },
          name: { type: "string", description: "Optional: part of the feature's name" },
          theme: { type: "string", enum: TOPIC_IDS, description: "Optional, when screening: which topic this search is for (sets the colour on the map): one of the topic ids, as for get_data." },
        },
        required: ["anchor", "feature_type", "radius_km"],
      },
    },
    {
      name: "make_place",
      description: "Build a place on the map from an anchor, with a deterministic geometry tool. Shapes: point; square (area_km2 or side_km); circle (radius_km or area_km2); rectangle (width_km, height_km); feature (the anchor's own outline, e.g. a field or block); buffer (buffer_km around the anchor's geometry, e.g. a corridor along a line). Any shape can be offset from the anchor by offset_km along bearing_deg, and rotated by rotation_deg (clockwise). The place is shown as a proposal for the person to accept or adjust.",
      input_schema: {
        type: "object",
        properties: {
          anchor: { type: "string", description: "Candidate id or existing place name" },
          also: { type: "array", items: { type: "string" }, description: "With shape 'feature': more candidate ids whose outlines are joined with the anchor's, e.g. the A, B and C parts of one wind farm. With shape 'buffer': more pieces of the same thing (road or river segments) buffered and joined into one corridor." },
          shape: { type: "string", enum: ["point", "square", "circle", "rectangle", "feature", "buffer"] },
          area_km2: { type: "number" }, side_km: { type: "number" }, radius_km: { type: "number" },
          width_km: { type: "number", description: "East–west size before rotation" }, height_km: { type: "number", description: "North–south size before rotation" },
          buffer_km: { type: "number" }, rotation_deg: { type: "number" },
          offset_km: { type: "number" }, bearing_deg: { type: "number", description: "Degrees clockwise from north for the offset" },
          words: { type: "string", description: "The person's own words that this place answers" },
          name: { type: "string", description: "Optional short name for the place, as the person would say it (e.g. 'Jackdaw', 'Linlithgow Palace 4 km²', 'M9 corridor'). Leave out to name it after the anchor and the shape. No candidate ids (C1) or source names in it. Refer to the place by the name the tool returns." },
          match: { type: "string", enum: MATCHES, description: "How the anchor relates to what the person wants. named_place: they asked for this place itself (a palace, a town, a block, a field). name_and_type: the asset itself, matched by name and of the right type (a mine for a mine). type_near_clues: a feature of the right type found where the clues point, its name not confirmed. name_only: the name matches but the type is wrong or unknown. settlement_or_region: a town, village or region stands in for the site. none: nothing specific." },
          checks: { type: "array", description: "Every distance clue the PERSON gave that the place can be checked against, e.g. 'Nok Kundi lies about 80 km south-east of the mine' → { against: <Nok Kundi's candidate id>, expected_km: 80, direction: 'SE', quote: 'Nok Kundi lies about 80 km south-east of the mine' }. Only clues in the person's own words: never make one up from what you know (a check without a quote from the person is left out). Direction is the way you travel FROM the site TO that feature. Give all the person gave; they are measured, not trusted.", items: { type: "object", properties: { against: { type: "string", description: "Candidate id" }, expected_km: { type: "number" }, direction: { type: "string", description: "Compass point from the site to it: N, NE, ENE… (optional)" }, quote: { type: "string", description: "The exact words in the person's message this clue comes from" } }, required: ["against", "expected_km", "quote"] } },
          site_defined: { type: "boolean", description: "True when the person defines the site themselves by its size and where it is ('a 1 km² site 5 km west of Évora', 'a 2 km square 10 km north of Ayr'): nothing existing is meant, so the shape you build IS the site. Leave out when they name or describe something that exists (a wind farm, a mine, a field) whose outline you're standing in for." },
          replaces: { type: "string", description: "Name of a place YOU proposed earlier in this conversation that this one replaces (a rebuild or a correction). The old one is removed, the new one takes its name, and the old one's distance checks carry over. Use it instead of leaving a duplicate on the map." },
          reason: { type: "string", description: "One line: the evidence for the location" },
          clip: { type: "object", description: "Optional: cut the shape to a limit, e.g. a corridor along the M9 'within 5 km of Linlithgow' → { to: <Linlithgow's candidate id>, within_km: 5 }. Without within_km it's cut to the outline of 'to' (a place or a candidate with an outline, e.g. 'only inside Fife').", properties: { to: { type: "string", description: "Candidate id or place name" }, within_km: { type: "number" } }, required: ["to"] },
          scale: { type: "string", enum: ["local", "regional", "global"], description: "Only when the request itself says the scale of the work (e.g. 'screen Mozambique' is global, 'the whole of the Moray Firth' regional) and it differs from the shape's size. Otherwise leave it out and the size decides." },
        },
        required: ["anchor", "shape", "words", "match", "reason"],
      },
    },
    {
      name: "work_on_site",
      description: "Go to one of the open sites: it becomes the current site (in focus) on the page. Call it when the person turns to another site and no other tool you're calling works on that site alone, e.g. \"how big is the north one?\" or \"back to the first\". Returns the site's details, so nothing else is needed for its size or where it is. Not for a question about several sites at once.",
      input_schema: { type: "object", properties: { place: { type: "string", description: "Place name, as in the project summary" } }, required: ["place"] },
    },
    {
      name: "remove_place",
      description: "Remove a place from the map and the project. Only when the person asks to remove or delete it, or to clear a proposal of your own that's no longer wanted (to rebuild one, use make_place with replaces instead). For a place the person drew, loaded or accepted, Tobler asks them to confirm it by name before anything goes: call this as soon as they ask, and again when they've said yes.",
      input_schema: { type: "object", properties: { place: { type: "string", description: "Place name" }, reason: { type: "string", description: "One short line: why it's being removed" } }, required: ["place", "reason"] },
    },
    {
      name: "offer_choices",
      description: "When several found candidates could be what the person means and the difference matters, show them as choices: the person flicks through them on the map, each with its source, and picks one or takes your recommendation. Give two to five candidate ids in order of preference, the one you recommend, and a one-line reason. The turn ends as soon as they're shown, so write any line for the person in the same step as this call; their pick comes back as their next message.",
      input_schema: {
        type: "object",
        properties: {
          candidates: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 5 },
          recommended: { type: "string", description: "The candidate id you recommend" },
          reason: { type: "string", description: "One line: why you recommend it" },
          question: { type: "string", description: "Optional: what the person is choosing, e.g. 'Which Linlithgow Palace do you mean?'" },
        },
        required: ["candidates", "recommended", "reason"],
      },
    },
    {
      name: "edit_place",
      description: "Change a place: rotate (degrees clockwise), resize to an area (km²) or length (km), move (km along a bearing) or rename. Rotation and resizing keep the centre and are done on the ground, not on the map projection.",
      input_schema: {
        type: "object",
        properties: {
          place: { type: "string", description: "Place name, e.g. Jackdaw 3 km² or Area 1" },
          rotate_deg: { type: "number" }, resize_to: { type: "number" },
          move_km: { type: "number" }, move_bearing_deg: { type: "number" },
          rename: { type: "string" },
        },
        required: ["place"],
      },
    },
    {
      name: "get_place",
      description: "Full details of a place: size, where it is, how it was made and its edit history.",
      input_schema: { type: "object", properties: { place: { type: "string" } }, required: ["place"] },
    },
    {
      name: "use_file_features",
      description: "Make the site from a file the person dropped on the map (a shapefile, zip, GeoJSON, KML or KMZ; read in their browser, never uploaded). Only when the project summary says a file is loaded, and the person has said in words which features to use (they can also pick on the card themselves). The features are copied into places and the file is then forgotten. Polygons become the site's outline. Points and lines need width_m (metres either side: 1 m for the line itself, 30 m for a cable corridor); if the person hasn't said, ask them, don't choose. Several features: combine 'parts' makes one site in pieces (a wind farm's separate areas), 'separate' makes one place each; if they haven't said which, ask.",
      input_schema: {
        type: "object",
        properties: {
          features: { type: "array", items: { type: "string" }, description: "Feature ids from the file summary (F1, F2…), or [\"all\"]" },
          combine: { type: "string", enum: ["parts", "separate"] },
          width_m: { type: "number", description: "For points and lines only: the width round them in metres, as the person gave it" },
          name: { type: "string", description: "Optional: the site's name, if the person gave one" },
        },
        required: ["features"],
      },
    },
    {
      name: "set_file_transformation",
      description: "Settle the coordinates of a dropped file's layer that is waiting for a decision (the project summary lists it under waiting_for_a_decision, with its options). Only after the person has answered in their own words. operation: the EPSG code of the transformation they chose (one of the options, or another between the same CRSs that can be applied here), or \"none\" to use the coordinates with no datum shift (flagged; only if they accept that). Load the coordinate-reference skill first and follow its section 4.",
      input_schema: {
        type: "object",
        properties: {
          layer: { type: "string", description: "The layer's name, from the summary" },
          operation: { type: "string", description: "An EPSG transformation code, e.g. '1314', or 'none'" },
        },
        required: ["layer", "operation"],
      },
    },
    ...DATA_TOOL_DEFS,
    ...EPSG_TOOL_DEFS,
    {
      name: "get_elevation",
      description: "Elevation over a place or candidate, on land or at sea: typical, lowest and highest of up to 25 points sampled over it, in metres, positive up (land above sea level is positive, the seabed negative), from published elevation models. At sea it also gives the water depth (depth = -elevation). Use it when height or depth matters to the question (flooding, altitude, what can be built in that depth of water). Cells are a few hundred metres on land and in open ocean, so it's for screening, not design.",
      input_schema: { type: "object", properties: { place: { type: "string", description: "Place name (e.g. Area 1) or candidate id" } }, required: ["place"] },
    },
    {
      name: "screen_site",
      description: "Screen a place for environmental constraints and environmental and social (E&S) risk (themes: land and livelihoods, biodiversity, Indigenous Peoples, cultural heritage, community health and safety, operating context). Runs the screening method as its own sealed run with the data tools, then shows a run card (flags first, evidence on the map, the distances used with a slider, gaps) and returns the headline. Use it for any request to screen a site or ask what risks, sensitivities or constraints it raises. The place must already exist (find or build it first). Each check looks out its own distance (from the check, the asset type and size) unless the person gives their own. Call it as soon as the place is on the map, with everything they asked for, even for a place you built from their words in this turn: Tobler then shows them the place and asks (is it right, or which part of a lake, country, town or road) before anything runs, and keeps what was asked for their yes. Takes 30 to 90 seconds.",
      input_schema: {
        type: "object",
        properties: {
          place: { type: "string", description: "Place name, e.g. Jackdaw 3 km² or Area 1" },
          asset_type: { type: "string", enum: ASSET_TYPES, description: "What would be built or done there. Use 'other' if unknown." },
          assumed: { type: "boolean", description: "True if the person didn't say the asset type and you inferred it (e.g. an oil field's name)." },
          planned: { type: "string", description: "With asset_type other: what the person said is planned, in their words, when it isn't one of the asset types (housing, a warehouse, offices). The screening runs at once as a general screening, and the card says the method wasn't built for it." },
          stage: { type: "string", enum: ["greenfield", "expansion", "existing asset"], description: "Only if the person said; otherwise leave out (greenfield is assumed and said)." },
          capacity_mw: { type: "number", description: "Only if the person gave it" },
          tip_height_m: { type: "number", description: "Wind turbine tip height, only if the person gave it" },
          distances: { type: "array", description: "Only if the person gave distances. One item per thing they said, with the number and unit exactly as they said them; never convert. what: \"all\" for every check (\"look out to 5 km\"), a topic (heritage, water, biodiversity…), a check (\"listed buildings\", \"homes\"). Tobler converts the unit and decides whether it's a search or a protection distance.", items: { type: "object", properties: { what: { type: "string" }, value: { type: "number" }, unit: { type: "string", description: "as said: m, km, metres, miles, feet…" } }, required: ["what", "value", "unit"] } },
          focus: { type: "string", description: "Optional: what the person is most concerned about, in their words" },
          whole: { type: "boolean", description: "Only when the person, asked which part of a place to screen, said to use all of it as it is (the whole lake, the whole country)." },
          extent: { type: "string", enum: ["around", "inside"], description: "Areas only. around (default): the area and its surroundings, each check out to its own distance. inside: only what lies inside the area or touches its edge; use it only when the person asks to keep the screening within the area (\"only inside the block\", \"just within the boundary\"). An around screen of an area can also be switched to inside-only on the analysis card, with no new fetching." },
        },
        required: ["place", "asset_type"],
      },
    },
    {
      name: "ask_asset_type",
      description: "Before screening, when the person hasn't said what's planned at the place and it isn't clear from the place itself (a named oil field, a wind lease, their earlier words), show quick-pick buttons of asset types, with a general-screen option, instead of asking in words. The turn ends as soon as they're shown, so write any line for the person in the same step as this call; their pick comes back as their next message, and you screen then.",
      input_schema: { type: "object", properties: { place: { type: "string", description: "Place name" }, question: { type: "string", description: "Optional: the question above the buttons, if the default (\"What's planned at <place>?\") doesn't fit" } }, required: ["place"] },
    },
    {
      name: "run_study",
      description: "Run a study other than the constraints screening on a place that's on the map, as its own sealed run with a card. \"contamination-desk-study\": an early contaminated-land look from open records set out as sources, pathways and receptors, for sites on land; use it when the person asks about contamination, past land use, landfill, pollution or ground conditions (20 to 40 seconds). \"developable-area\": an area budget on the site's outline (gross area, each deduction with its reason, the net developable area, soft constraints), for an outline on land, not a point or a search area; use it when the person asks for the developable, net or usable area, area discounting or how many hectares they can use (10 to 30 seconds). Either study also runs when the person picks it from the skills. As with screen_site, call it as soon as the place is on the map: Tobler asks the person first if they haven't seen the place.",
      input_schema: { type: "object", properties: {
        place: { type: "string", description: "Place name" },
        study: { type: "string", enum: ["contamination-desk-study", "developable-area"] },
        focus: { type: "string", description: "Optional, desk study: what the person asked about especially" },
        whole: { type: "boolean", description: "Only when the person, asked which part of a place to use, said to use all of it as it is." },
        asset_type: { type: "string", enum: BUDGET_ASSETS, description: "Developable area: what would be built. general if the person hasn't said (the card says it was assumed)." },
        distances: { type: "array", description: "Only if the person gave distances. One item per thing they said, with the number and unit exactly as they said them; never convert. what: \"all\" for every check (\"look out to 5 km\"), a topic (heritage, water, biodiversity…), a check (\"listed buildings\", \"homes\"), or for the developable area a deduction to keep that far from (" + BUDGET_RULE_IDS.join(", ") + "). Tobler converts the unit and decides whether it's a search or a protection distance.", items: { type: "object", properties: { what: { type: "string" }, value: { type: "number" }, unit: { type: "string", description: "as said: m, km, metres, miles, feet…" } }, required: ["what", "value", "unit"] } },
        leave_out: { type: "array", items: { type: "string", enum: BUDGET_RULE_IDS }, description: "Developable area: deductions the person asked to ignore (buildings to be cleared)" },
        as_soft: { type: "array", items: { type: "string", enum: BUDGET_RULE_IDS }, description: "Developable area: deductions the person would treat as usable at a cost (flood zone 3 for raised solar panels)" },
      }, required: ["place", "study"] },
    },
    {
      name: "offer_skills",
      description: "When a place is settled but the person hasn't said which analysis they want (they named a place and what's planned, but not a screen or another skill), show the skills on offer as buttons under your reply instead of choosing one for them. The turn ends as soon as they're shown, so write any line for the person in the same step as this call; their pick comes back as their next message.",
      input_schema: { type: "object", properties: { place: { type: "string", description: "Place name" } }, required: ["place"] },
    },
    {
      name: "get_run",
      description: "Details of a screening run (R1, R2…; leave out for the latest): flags with their evidence, what was checked and the gaps. For follow-up questions about a screen; don't re-run to answer them. Two open sites can each have an R1: name the site when the person did, or when Tobler asks which.",
      input_schema: { type: "object", properties: { run: { type: "string" }, site: { type: "string", description: "The site the run is of (its name), when more than one open site could have that run" } } },
    },
    {
      name: "bring_in_layers",
      description: "After a screen or study, Tobler may offer atlas layers for what wasn't checked (the project summary lists them with ids L1, L2… under the run). When the person says yes to some or all of them, bring them in: each is fetched for the run's site, held to the run's distances, and put on the map with its source. An empty list means the person said no. Only for layers on offer, and only when the person has answered the offer; Tobler writes the reply.",
      input_schema: { type: "object", properties: { run: { type: "string", description: "The run the layers were offered for, e.g. R1" }, site: { type: "string", description: "The site the run is of (its name), when more than one open site has that run" }, layers: { type: "array", items: { type: "string" }, description: "Offer ids (L1, L2…), or [\"all\"]; [] to decline" } }, required: ["run", "layers"] },
    },
    {
      name: "show_on_map",
      description: "Bring findings into view: fits the map to the given ids (findings from find_features_near or get_data, or candidates from find_place), or to everything found so far, together with the place in focus. Findings already stay on the map; use this when the person asks to see them. clear: true removes all findings from the map.",
      input_schema: { type: "object", properties: { ids: { type: "array", items: { type: "string" }, description: "Feature ids; leave out for all findings" }, clear: { type: "boolean" } } },
    },
    {
      name: "show_guide",
      description: "Show the person Tobler's guide card: where things are in the page (giving a site, drawing, the plan card, the run card, the report, Download data, sharing, settings). Use it when the person asks how to use Tobler, where a tool or button is, or what they can do. The card is shown in code; the result also gives you the guide's text, so answer their specific question from it in a line or two. Never describe a button or place in the page that the guide doesn't name.",
      input_schema: { type: "object", properties: { topic: { type: "string", enum: GUIDE.map((s) => s.id), description: "The section to open first" } } },
    },
    {
      name: "measure",
      description: "Measure in code, never in your head. With `from` alone: that thing's own size (area and perimeter for an area, length for a line). With `to` as well: the shortest distance between the two, edge to edge (0 when they touch, cross or one holds the other), each one's size, and for two points the bearing from the first to the second. Each is a place name, a candidate or feature id (C1…), or coordinates the person typed. The distance is drawn on the map as a dimension line, labelled, until the person next clicks the map. For \"how far is the school from Area 1\", \"how big is that field\", \"how long is the boundary\". A screen's findings already carry their distances (get_run); don't re-measure those. Quote the figures as given.",
      input_schema: { type: "object", properties: { from: { type: "string", description: "Place name, candidate or feature id, or typed coordinates" }, to: { type: "string", description: "Optional: the second thing, measured to from the first" } }, required: ["from"] },
    },
    {
      name: "show_area",
      description: "Move the map to a found candidate or a place, and nothing else: no place is made and nothing is added to the map or the project. For when the person names somewhere real that is too wide or too vague to be a site (part of a city, a borough, a district, 'near Leeds'): the map goes there, so they can draw the site or say where in it. Also when the person asks to see or go to somewhere. A town or an area is shown whole; a point with about 5 km round it. When places on the map are in view and the person's message didn't ask to see or move to somewhere, the map is left where it is, and the result names what it shows; say that, not a guess. Of several candidates for the same place, pass the one with an outline or an OpenStreetMap extent over a centre-only one.",
      input_schema: { type: "object", properties: { area: { type: "string", description: "Candidate id (e.g. C2) from find_place, or a place name" } }, required: ["area"] },
    },
  ];
}

// host: { places(), addPlace({feature, origin}), updatePlace(name, feature, words), renamePlace(name, newName),
//         findPlace(name), ref, anchors (sources), fetchFn, headers, onCandidates(list), skillText(name) }
const norm = (t) => String(t || "").toLowerCase().replace(/[‘’“”"'`]/g, "").replace(/\s+/g, " ").trim();

// Words that ask for a screen or a judgement on the place, in any of the person's messages.
const SCREEN_ASKED = /\b(screen\w*|constraints?|risks?|sensitivit\w*|issues?|due diligence|e&s|environmental (check|assessment|review)|assess\w*|red flags?)\b/i;

const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const an = (t) => `${/^[aeiou]/i.test(t) ? "an" : "a"} ${t}`;
// Did the person ask for this kind of thing by name ("schools near Linlithgow")? Each word of the feature type
// (four letters or more), as a word, singular or plural.
export function askedForType(featureType, text) {
  const words = String(featureType).split(/\s+|\bor\b/).filter((w) => w.length >= 4 && !/^(area|site|space)$/.test(w));
  return words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/s$/, "")}(?:s|es)?\\b`, "i").test(String(text || "")));
}

// The question above the asset picks, when what's planned wasn't in the person's words.
function assetQuestion(name, settled, guess) {
  if (settled.ask === "several") return `You mentioned ${settled.options.map((o) => an(o.label)).join(" and ")}. Which should the screen of ${name} be for? It sets how far each check looks.`;
  if (guess) return `What's planned at ${name}? My guess is ${an(guess)}, but you didn't say. It sets how far each check looks.`;
  return `What's planned at ${name}? It sets how far the screen looks.`;
}

export function createPlaceTools(host) {
  // The person's licence settings, for every catalogue search (Esri MLA and non-commercial data are off by default).
  const allowed = () => ({ esri: !!host.esriLicence?.(), nonCommercial: !!host.nonCommercial?.(), shareAlike: host.shareAlike?.() !== false });
  const cands = new Map();
  // Candidates count from C1 in a conversation; a host that keeps candidates between separate calls (MCP, where each
  // call builds the tools afresh) says where to carry on counting, so a new C id never overwrites a kept one.
  let n = host.candidateStart || 0;
  const keep = (c) => { const id = `C${++n}`; cands.set(id, { ...c, id }); return id; };
  // A place the analyst built from words is still the analyst's to rebuild or clear while it's a proposal, or after the
  // person said "Not quite" (status "revising"): a rejected proposal isn't the person's (Shell House, Perth, 24 Nov:
  // the rejected outline stayed beside its replacement, because both replace and remove refused it).
  const analystsOwn = (p) => p.origin?.method === "words" && ["proposed", "revising"].includes(p.status);
  // Removals asked for in words and waiting for a yes (F132, 24 Dec): place key → the turn that asked. The person's
  // next message answers it; after that it has lapsed, and asking again asks again. Kept apart from the held runs
  // below, which hold one entry a place: a removal must not wipe a plan that's waiting on the same site.
  const removing = new Map();
  const removalYes = new Set(); // the card's own yes, as approved is a plan's
  const SAYS_NO = /^\s*(no\b|nope|don'?t|do not|keep|leave|wait|stop|cancel|hang on)/i;
  // The site the analyst said it's on this turn (work_on_site), for a tool called after it with no site named.
  let workingOn = null;
  // Places built from coordinates the person typed: exactly what they gave, so the plan before a run doesn't present
  // them as something found (Rob, 24 Nov: "screen a warehouse location in Livingston" found Livingston and screened it
  // at once; since 1 Dec every place waits for its plan, and a found one says where it came from).
  const typed = new WeakSet();
  // A run held back until the person has seen the place, or said which part of it (plan item 1, 25 Nov): what was
  // asked is kept here, in code, so a yes runs exactly that, whoever remembers it. Keyed by place id (or name).
  const pending = new Map();
  const pkey = (p) => p.id ?? p.name;
  // The plan shown before a run (plan step 2, 1 Dec): every first run of a skill on a place waits for a yes to a card
  // that says, in code, the site, what's planned, and what will be checked and how far. It takes the place of the
  // "is this the right place?" hold and the "what's planned?" picks, so a site is stopped once, not three times.
  // A run goes straight through when the card's own button or a pick sent it (approved), when the plan was shown in
  // an earlier message and this one is the person's answer, or when this skill already ran on this outline (a re-run).
  let turn = 0;
  let seen = { found: [], made: false, shown: false }; // this turn, for settleView
  const planShown = new Map(); // plan key → { turn, geom }
  const approved = new Set();
  const planKey = (tool, p, i) => `${pkey(p)}:${tool === "run_study" ? i.study : "screen"}`;
  const ranOn = (tool, p, i, geom) => [...(host.screening?.runs?.values?.() || [])].some((rec) => {
    const r = rec.tobler_run;
    return p.id != null && r.place_id === p.id && (r.kind || "ntr-screen") === (tool === "run_study" ? i.study : "ntr-screen") && r.place_geometry_at_run === geom;
  });
  const HOW_MADE = { drawn: "drawn on the map", file: "from your file", service: "from a service", words: "built from your description", device: "from your phone's location" };
  async function holdPlan(tool, p, i, { asked = i, settled = null, entry = null, said = queued(tool, i) } = {}) {
    const k = planKey(tool, p, i), geom = JSON.stringify(p.feature.geometry);
    if (approved.delete(k)) return null;
    // "Use all of it" answers the which-part question, which already said what would run: not stopped twice.
    if (i.whole) return null;
    if (ranOn(tool, p, i, geom)) return null;
    const shown = planShown.get(k);
    if (shown && shown.turn < turn && shown.geom === geom) return null;
    // What the run would do, from the run's own first two stages (nothing is fetched). A run that can't be planned
    // (a point for an area budget, a method not loaded) isn't held: the run says why in its own words.
    const will = host.screening?.preview ? await host.screening.preview(i, p, entry) : null;
    if (will?.unknown) return null;
    planShown.set(k, { turn, geom });
    pending.set(pkey(p), { tool, input: { ...asked }, held: "plan", place: p.name, ...(settled?.ask ? { ask: settled.ask } : {}) });
    const d = await R.describe(host.ref, p.feature);
    const role = placeRole(p.origin || {}, p.feature.geometry);
    const a = p.origin?.anchor || {};
    // Still a proposal the person hasn't said yes to (made this turn or earlier): the plan says where it came from.
    const fresh = p.status === "proposed" && p.origin?.method === "words" && !typed.has(p);
    const from = i.asset_from || {};
    const guess = settled?.ask === "guess" ? (settled.model.planned || host.screening.assetLabel?.(settled.model.asset_type) || null) : null;
    const planned = tool !== "screen_site" ? null
      : settled?.ask ? { ask: settled.ask, ...(guess ? { guess } : {}), ...(settled.options ? { named: settled.options.map((o) => o.label) } : {}) }
      : { label: (i.planned && String(i.planned).replace(/^(a|an|the)\s+/i, "")) || (i.asset_type && i.asset_type !== "other" ? host.screening?.assetLabel?.(i.asset_type) || i.asset_type.replace(/-/g, " ") : null),
        ...(from.general ? { general: true } : {}), ...(from.by === "words" && from.words && !from.general ? { words: from.words } : {}), ...(from.earlier_run ? { earlier_run: true } : {}) };
    // The picks the card leads with: the analyst's guess, or the things the person named.
    const first = settled?.ask === "guess" ? [{ type: settled.model.planned ? "other" : settled.model.asset_type, ...(settled.model.planned ? { planned: settled.model.planned } : {}), label: cap(guess) }]
      : settled?.ask === "several" ? settled.options.map((o) => ({ type: o.asset_type || "other", ...(o.planned ? { planned: o.planned } : {}), label: cap(o.label) })) : [];
    return { held: "plan", tool, place: p.name, ...(entry ? { study: entry.id, study_label: entry.label, ...(entry.kind ? { study_kind: entry.kind } : {}) } : {}),
      made: HOW_MADE[p.origin?.method] || HOW_MADE.drawn,
      ...(fresh ? { proposed: true, anchor: a.name || a.place || null, source: a.source?.publisher || a.source?.title || null, confidence: p.origin?.confidence || null } : {}),
      role: role.role, role_why: role.why, geometry: p.feature.geometry.type,
      ...(d.area_km2 != null ? { area_km2: d.area_km2 } : {}), ...(d.length_km != null ? { length_km: d.length_km } : {}),
      ...(planned ? { planned } : {}), ...(first.length ? { first } : {}), will, queued: said };
  }
  // What the person will get on a yes, in words, from what was asked.
  const queued = (tool, i) => {
    if (tool === "run_study") {
      const entry = (host.profile?.()?.skills_offered || []).find((x) => x.id === i.study);
      return `${/^[aeiou]/i.test(entry?.label || "") ? "an" : "a"} ${(entry?.label || String(i.study || "study").replace(/-/g, " ")).toLowerCase()}`;
    }
    const what = (i.planned && String(i.planned).replace(/^(a|an|the)\s+/i, "")) || (i.asset_type && i.asset_type !== "other" ? host.screening?.assetLabel?.(i.asset_type) || i.asset_type.replace(/-/g, " ") : null);
    const words = i.asset_from?.by === "words" && i.asset_from.words && !i.asset_from.general ? ` (your words: “${i.asset_from.words}”)` : "";
    return `a constraints screening${what ? ` for ${/^[aeiou]/i.test(what) ? "an" : "a"} ${what}${words}` : i.asset_from?.general ? ", a general one" : ""}`;
  };
  // Before a run: hold it if the place isn't a site (a lake, a country, a town, a road). Returns the held result, or
  // null. Whether the person has seen the place is the plan's to ask now (holdPlan).
  async function holdRun(tool, p, i, said = queued(tool, i)) {
    const k = pkey(p);
    if (!i.whole) {
      const d = await R.describe(host.ref, p.feature);
      const n = notASite(p.origin || {}, p.feature.geometry, { area_km2: d.area_km2 ?? null, offshore: !!d.offshore });
      if (n) {
        pending.set(k, { tool, input: { ...i }, held: "which_part", place: p.name });
        return { held: "which_part", place: p.name, kind: n.kind, what: n.what, ...(n.area_km2 ? { area_km2: n.area_km2 } : {}), geometry: p.feature.geometry.type, queued: said };
      }
    }
    return null;
  }
  // What's asked and waiting, for the project summary: the person's yes runs it. A held plan says it's on screen and
  // already told (9 Dec: every later reply ended "the screen is still waiting for your go-ahead"). Facts, not a rule.
  const pendingLines = () => [...pending.values()].filter((x) => host.findPlace(x.place))
    .map((x) => `- ${x.place}: ${queued(x.tool, x.input)} is waiting for the person's ${x.held === "which_part" ? "answer on which part of it is the site" : x.held === "plan" ? `go-ahead on the plan shown on its card (the site, what's planned, what will be checked and how far)${x.ask ? "; what's planned wasn't said, and the card has the picks" : ""}; the card and its button stay on screen, and the person was told about it when it was held` : "yes that the place is right"} (${x.tool} ${JSON.stringify(x.input)})`)
    .concat(host.places().filter((p) => removing.has(pkey(p)) && removing.get(pkey(p)) >= turn - 1)
      .map((p) => `- ${p.name}: the person was asked whether to remove it. If their message says yes, call remove_place for it again; if not, it stays`));

  const resolve = (ref) => {
    if (!ref) throw new Error("No anchor given.");
    const c = cands.get(String(ref).trim().toUpperCase());
    if (c) return { feature: { type: "Feature", properties: {}, geometry: c.geometry }, lonlat: c.lonlat, label: c.name || c.id, cand: c };
    const p = host.findPlace(ref);
    if (!p) {
      // The model sometimes passes a name instead of an id: take the most recent candidate with that name.
      const byName = [...cands.values()].reverse().find((x) => x.name && x.name.toLowerCase() === String(ref).trim().toLowerCase());
      if (byName) return resolve(byName.id);
    }
    if (p) {
      const at = p.feature.geometry.type === "Point" ? p.feature.geometry.coordinates : turf.centroid(p.feature).geometry.coordinates;
      return { feature: p.feature, lonlat: at, label: p.name, place: p };
    }
    // Coordinates given straight as the anchor are read in code, like find_place does.
    const typed = typedCandidate(ref);
    if (typed) return resolve(keep(typed));
    throw new Error(`"${ref}" isn't a candidate id from this conversation or a place name. Use find_place first.`);
  };

  // Coordinates the person typed (decimal degrees, degrees-minutes-seconds, British National Grid), read in code
  // (js/coords.js) and kept as a candidate like any found feature. Rob, 20 Nov: "55.522759, -5.650122" went to the
  // place-name search and came back as the county centre 100 km away.
  // Grid references (British National Grid) arrive on their own datum (OSGB36). They're converted to WGS84 the same
  // way as site files (Rob, 23 Nov): the transformation is chosen from the EPSG registry for where they are and applied
  // by js/transform.js. Done once per reference before any tool runs (exec below), and kept here.
  const typedWgs = new Map(); // input → { lon, lat, datum, transformation } | { ask }
  async function readTyped(q) {
    const c = parseCoordinates(q);
    if (!c?.grid || typedWgs.has(c.input)) return;
    const g = epsgTools.fileGeodesy;
    try {
      const pl = await g.plan({ source: c.grid.epsg, lonlat: [c.lon, c.lat] });
      if (pl.kind === "apply") {
        const [[lat, lon]] = pl.apply([[c.lat, c.lon]]);
        const o = pl.operation;
        typedWgs.set(c.input, { lon, lat, transformation: o, datum: `OSGB36, converted to WGS84 with EPSG:${o.code}, ${o.name} (good to about ${o.accuracy_m} m), chosen from the EPSG registry for where it is` });
        return;
      }
      if (pl.kind === "ask") { typedWgs.set(c.input, { ask: pl.why, options: pl.options }); return; }
      if (pl.kind === "none") { typedWgs.set(c.input, { lon: c.lon, lat: c.lat, datum: "already on WGS84" }); return; }
    } catch (e) {
      // Never the unshifted position, and no shift but a registered one: the reference waits for the person.
      typedWgs.set(c.input, { ask: `The EPSG registry couldn't be read (${String(e.message || e).slice(0, 80)}), so no transformation could be chosen.`, options: [] });
    }
  }

  function typedCandidate(q) {
    const c = parseCoordinates(q);
    if (!c) return null;
    let { lon, lat, datum } = c;
    if (c.grid) {
      const w = typedWgs.get(c.input);
      if (!w || w.ask) return null; // not converted (yet), or it needs a decision: never use the unshifted position
      ({ lon, lat, datum } = w);
    }
    const cand = candidate({
      name: c.grid ? `${c.input} (${formatLatLon(lon, lat)})` : c.read, type: "coordinates you typed", geometry: { type: "Point", coordinates: [lon, lat] },
      source: { id: "typed", title: "coordinates you typed", publisher: "You", licence: "your own" },
      extra: { typed: c.input, read_as: c.system, ...(c.order ? { order: c.order } : {}), datum,
        ...(c.easting != null ? { easting: c.easting, northing: c.northing } : {}), ...(c.precision_m ? { grid_square_m: c.precision_m } : {}),
        ...(c.alternative ? { other_reading: `${c.alternative.read}, if the numbers were the other way round` } : {}) },
    });
    cand.lonlat = [lon, lat]; // exactly as typed (or as converted), not rounded
    return cand;
  }

  const compact = (c) => ({
    id: c.id, name: c.name, type: c.type, source: `${c.source.publisher} – ${c.source.title}`, licence: c.source.licence,
    lat: round(c.lonlat[1], 4), lon: round(c.lonlat[0], 4),
    ...(c.area_km2 != null ? { area_km2: c.area_km2 } : {}), ...(c.length_km != null ? { length_km: c.length_km } : {}),
    ...(c.distance_km != null ? { distance_km: c.distance_km, bearing_deg: c.bearing } : {}),
    ...(c.edge_km != null ? { nearest_edge_km: c.edge_km } : {}), ...(c.contains_anchor ? { contains_anchor: true } : {}),
    ...(c.outline ? { has_outline: true, note: "Anchors on its centre; its outline is used with shape \"feature\"." } : {}),
    ...(Object.keys(c.extra || {}).length ? { details: c.extra } : {}),
  });

  async function placeSummary(p) {
    const d = await R.describe(host.ref, p.feature);
    return { place: p.name, status: p.status, summary: R.summaryLine(d, U.forModel(), { withParts: true }), scale: d.scale, area_km2: d.area_km2, length_km: d.length_km, countries: d.countries, offshore: d.offshore, ...(d.parts ? { parts: d.parts } : {}) };
  }

  // Where to search the catalogue: a country (with a margin for its waters), a sea, a candidate or place, any other
  // named area via OpenStreetMap, or the map view. (Mars, 17 Nov: "United States" and "Gulf of America" weren't
  // recognised, so the catalogue was never searched, and the USA's box spanned the date line, so it covered the world.)
  async function catalogueArea(area, nearAt) {
    if (area) {
      const want = String(area).trim().toLowerCase().replace(/^the\s+/, "");
      const sea = SEAS[want];
      if (sea) return { bbox: sea.bbox, label: sea.label };
      try {
        const countries = await host.ref.get("countries");
        const name = COUNTRY_ALIASES[want] || want;
        // The country itself first; its sovereign's territories only when nothing has that name ("United Kingdom" had
        // pulled in all 18 UK territories and been labelled Dhekelia, Ben Nevis log, 20 Nov).
        const own = countries.features.filter((f) => [f.properties.name, f.properties.iso].some((v) => v && v.toLowerCase() === name));
        const hit = own.length ? own : countries.features.filter((f) => f.properties.sovereign?.toLowerCase() === name);
        if (hit.length) {
          let b = turf.bbox({ type: "FeatureCollection", features: hit });
          let note = "";
          if (b[2] - b[0] > 180) {
            // Crosses the date line or has far-flung parts (USA, Russia, Fiji, New Zealand): use the largest part.
            const parts = hit.flatMap((f) => (f.geometry.type === "MultiPolygon" ? f.geometry.coordinates.map((c) => turf.polygon(c)) : [f]));
            const big = parts.reduce((a, x) => (M.areaKm2(x) * 1e6 > M.areaKm2(a) * 1e6 ? x : a));
            b = turf.bbox(big); note = " (main part only)";
          }
          return { bbox: [b[0] - 2.5, b[1] - 2.5, b[2] + 2.5, b[3] + 2.5].map((v, i) => round(Math.max(Math.min(v, i % 2 ? 85 : 180), i % 2 ? -85 : -180), 3)), label: `${hit[0].properties.name} and its waters${note}` };
        }
      } catch { /* reference not loaded */ }
      try {
        const a = resolve(area);
        const b = /Polygon|Line/.test(a.feature.geometry.type) ? turf.bbox(a.feature) : null;
        const pad = 0.5;
        return { bbox: b ? [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad] : [a.lonlat[0] - 1, a.lonlat[1] - 1, a.lonlat[0] + 1, a.lonlat[1] + 1], label: `around ${a.label}` };
      } catch { /* not a candidate or place */ }
      try {
        // Any other named area (a state, a province, a bay): OpenStreetMap's outline, or its centre ± 1.5°.
        const [g] = await searchNominatim(String(area), { fetchFn: host.fetchFn, headers: host.headers, limit: 1 });
        if (g) {
          const b = g.outline ? turf.bbox({ type: "Feature", properties: {}, geometry: g.outline }) : [g.lonlat[0] - 1.5, g.lonlat[1] - 1.5, g.lonlat[0] + 1.5, g.lonlat[1] + 1.5];
          if (b[2] - b[0] < 60) return { bbox: b.map((v) => round(v, 3)), label: `${g.name} (from OpenStreetMap)` };
        }
      } catch { /* OpenStreetMap down */ }
    }
    if (nearAt) return { bbox: [nearAt[0] - 1, nearAt[1] - 1, nearAt[0] + 1, nearAt[1] + 1], label: "around the 'near' anchor" };
    const v = host.view?.();
    if (v) return { bbox: v, label: `the map view${area ? ` ("${area}" wasn't recognised)` : ""}` };
    return null;
  }

  // An atlas candidate's shape is the one a search returned, simplified to suit the search's box (fault 63). A place
  // built from it gets that one feature asked for again over its own extent; the origin records what happened, and
  // the steps say so when it couldn't be done.
  async function fullOutline(a, steps) {
    if (a.cand?.source?.id !== "atlas" || a.outlineDetail || !host.atlas || !/Polygon|LineString/.test(a.cand.geometry?.type || "")) return;
    const r = await atlasOutline(a.cand, { call: host.atlas, host }).catch(() => null);
    if (!r) {
      a.outlineDetail = { refetched: false, why: "the feature couldn't be fetched again for its own extent, so the search's simplified outline was used" };
      steps.push("outline as the catalogue search gave it (simplified to suit the search area; a fuller one couldn't be fetched)");
      return;
    }
    a.cand.geometry = r.geometry;
    a.feature = { type: "Feature", properties: {}, geometry: r.geometry };
    a.outlineDetail = { refetched: true, ...r, geometry: undefined };
    delete a.outlineDetail.geometry;
    steps.push(`outline fetched again from ${a.cand.source.publisher || "the publisher"} for its own extent (${r.vertices_before} → ${r.vertices_after} vertices${r.area_before_km2 != null ? `, ${U.areaMetric(r.area_before_km2)} → ${U.areaMetric(r.area_after_km2)}` : ""})`);
  }

  async function searchCatalogue(names, kind, area, nearAt, { maxSpanDeg = null } = {}) {
    if (!host.atlas) return { report: { not_checked: "The atlas isn't connected here." } };
    const where = await catalogueArea(area, nearAt);
    if (!where) return { report: { not_checked: `"${area}" isn't a country, candidate or place, and there's no map view: find the area first.` } };
    if (maxSpanDeg && Math.max(where.bbox[2] - where.bbox[0], where.bbox[3] - where.bbox[1]) > maxSpanDeg && !area) {
      return { report: { not_checked: `${kind} layers weren't searched: no area or country was given and the map view is too wide.` } };
    }
    try {
      const r = await atlasFindNamed(names, kind, where.bbox, { call: host.atlas, host, allow: allowed() });
      return { candidates: r.candidates, report: {
        searched: `${kind} layers covering ${where.label}`, found: r.candidates.length,
        layers_checked: describeChecked(r.checked), layers_found: r.layers_found,
        ...(r.layers_not_checked ? { more_layers_not_checked: r.layers_not_checked } : {}),
        ...(r.search_failed ? { layer_search_failed: r.search_failed } : {}),
        ...(r.layers_found ? {} : r.search_failed ? { failed: true, not_checked: `The catalogue's search for ${kind} layers covering ${where.label} didn't answer, so its layers weren't searched for the name.` } : { note: `The catalogue has no ${kind} layers covering ${where.label}.` }),
        ...(r.left_out?.length ? { left_out_for_licence: `${r.left_out.length} layer${r.left_out.length > 1 ? "s" : ""} (${r.left_out.slice(0, 2).map((x) => x.title).join("; ")}): ${r.left_out[0].why}` } : {}),
      } };
    } catch (e) {
      return { report: { failed: true, not_checked: String(e.message || e).slice(0, 160) } };
    }
  }

  const run = {
    async load_skill({ name }) {
      return { skill: name, method: host.skillText(name) };
    },

    async find_place({ query, also = [], near, country, kind, area }) {
      // "near" is a hint: if it isn't a candidate or place yet, search without it rather than fail the call.
      let nearAt = null, nearNote = null;
      if (near) { try { nearAt = resolve(near).lonlat; } catch { nearNote = `"${near}" isn't a candidate id or place yet, so the search wasn't narrowed to it.`; } }
      const asked = [...new Set([query, ...(Array.isArray(also) ? also : [])].map((x) => String(x || "").trim()).filter(Boolean))].slice(0, 4);
      // Coordinates aren't names: read them in code and keep them out of the name searches.
      const typed = [];
      for (const q of asked) { const c = typedCandidate(q); if (c) typed.push(c); }
      const names = asked.filter((q) => !parseCoordinates(q));
      const undecided = asked.map((q) => parseCoordinates(q)).filter((c) => c?.grid && typedWgs.get(c.input)?.ask)
        .map((c) => `${c.input}: ${typedWgs.get(c.input).ask}`);
      if (undecided.length && !typed.length && !names.length) {
        return { searched_for: asked, candidates: [], needs_decision: undecided,
          note: "The grid reference couldn't be converted to WGS84 without a decision, so nothing was placed." };
      }
      if (typed.length && !names.length) {
        // Two numbers that could be either way round: decided in code where land and sea tell them apart (a site
        // typed longitude first lands in the ocean read the usual way); otherwise both go back for the person to pick.
        let orderNote = null;
        for (let i = 0; i < typed.length; i++) {
          const c = typed[i], alt = c.extra.other_reading && parseCoordinates(c.extra.typed)?.alternative;
          if (!alt) continue;
          const other = typedCandidate(`${alt.lat}, ${alt.lon}`);
          if (!other) continue;
          other.extra = { ...c.extra, other_reading: `${c.name}, read the other way round`, order: c.extra.order === "lat, lon" ? "lon, lat" : "lat, lon" };
          let seaA = null, seaB = null;
          try { seaA = (await R.describe(host.ref, { type: "Feature", properties: {}, geometry: c.geometry })).offshore; seaB = (await R.describe(host.ref, { type: "Feature", properties: {}, geometry: other.geometry })).offshore; } catch { /* reference not loaded */ }
          if (seaA && seaB === false) { typed[i] = other; orderNote = `Read longitude first: as typed the other way it would be at sea (${c.name}), this way it's on land.`; }
          else if (seaA === seaB) { typed.splice(i + 1, 0, other); i++; orderNote = "Both readings are plausible (both on land or both at sea), so both are candidates."; }
        }
        const list = typed.map((c) => cands.get(keep(c)));
        // Where it is, in words: the settlement it's in or near (Nominatim reverse; skipped if that fails).
        await Promise.all(list.map(async (c) => { try { const near = await settlementNear(c.lonlat, { fetchFn: host.fetchFn, headers: host.headers }); if (near) c.extra.near = near; } catch { /* no name nearby */ } }));
        host.onCandidates?.(list);
        return { searched_for: asked, candidates: list.map(compact),
          note: `Coordinates, read in code, not searched for as a name.${orderNote ? ` ${orderNote}` : ""}` };
      }
      const errors = [];
      // Every source and every spelling at once, the catalogue too; results keep this order (authoritative first).
      // Nominatim answers one request a second, so three spellings queue for over two seconds (13 Dec: 2.5 s of a
      // typical find_place was that queue). It gets the main spelling only; the others go to it only when the main one
      // finds nothing (below). Every other source gets every spelling at once.
      // host.onSearchProgress({ source, found, candidates }) as each source answers, so the page can show what's in
      // while the rest are still out; display only, nothing is kept from it.
      const arrived = [], answered = [];
      const progress = (source) => (v) => {
        const got = Array.isArray(v) ? v.filter((x) => x && !x.error && x.lonlat) : [];
        arrived.push(...got);
        if (!answered.includes(source)) answered.push(source);
        try { host.onSearchProgress?.({ query: names[0], source, answered: answered.slice(), candidates: arrived.slice() }); } catch { /* display only */ }
        return v;
      };
      const nominatim = (q) => searchNominatim(q, { near: nearAt, view: host.view?.() || null, country, fetchFn: host.fetchFn, headers: host.headers }).then(progress("OpenStreetMap"));
      const perName = (q, i) => Promise.allSettled([
        searchAnchors(host.anchors, q, { near: nearAt, fetchFn: host.fetchFn }).then(progress("national layers")),
        i === 0 ? nominatim(q) : Promise.resolve([]),
        searchWikidata(q, { fetchFn: host.fetchFn, headers: host.headers }).then(progress("Wikidata")),
      ]);
      // The catalogue also gets the name without words that describe the kind of thing ("Mars platform" → "Mars"),
      // because a publisher's record rarely repeats them ("A-Mars TLP"; Mars missed on 17 Nov when the analyst
      // didn't happen to try "Mars TLP").
      const core = (n) => n.split(/\s+/).filter((w) => !GENERIC_WORDS.test(w)).join(" ").trim();
      const catalogueNames = [...new Set([...names, ...names.map(core).filter((c) => c && c.length >= 3)])].slice(0, 6);
      // A kind read from the name is searched where the call says (its area, or its country), or in a map view no
      // wider than a region: the whole world's power-plant layers would be slow and noisy.
      // Only the main query: a project name the analyst adds as an alternative spelling to an address search
      // ("Riccarton solar farm" beside "Riccarton Road") made a 3 s search take 34 s in a replay (26 Nov).
      const named = !kind ? projectKind([asked[0]]) : null;
      const namedSearch = named ? searchCatalogue(catalogueNames, named, area || country, nearAt, { maxSpanDeg: 15 }) : null;
      const catalogue = kind ? searchCatalogue(catalogueNames, kind, area, nearAt) : namedSearch;
      const [atlas, ...byName] = await Promise.all([catalogue?.then((r) => (progress("the catalogue")(r?.candidates), r)), ...names.map(perName)]);
      // The other spellings go to Nominatim only when the main one answered with nothing.
      if (names.length > 1 && byName[0]?.[1].status === "fulfilled" && !byName[0][1].value.length) {
        for (let i = 1; i < names.length; i++) {
          try { byName[i][1] = { status: "fulfilled", value: await nominatim(names[i]) }; }
          catch (e) { byName[i][1] = { status: "rejected", reason: e }; }
        }
      }
      if (atlas?.report && named) atlas.report.kind_from_name = named;
      const anchors = [], others = [];
      byName.forEach(([an, nom, wd], i) => {
        const q = names[i];
        if (an.status === "fulfilled") for (const x of an.value) (x.error ? errors.push(x.error) : anchors.push(x));
        if (nom.status === "fulfilled") others.push(...nom.value); else errors.push(`OpenStreetMap search for "${q}": ${nom.reason?.message}`);
        if (wd.status === "fulfilled") others.push(...wd.value); else errors.push(`Wikidata search for "${q}": ${wd.reason?.message}`);
      });
      // Only the pack each name could be in (H22), not the whole of places.json.
      try { for (const q of names) others.push(...searchNaturalEarth(await host.ref.placesNamed(q), q)); } catch { /* reference not loaded */ }
      // The same feature found under two spellings comes once.
      const seen = new Set();
      const results = [...(atlas?.candidates || []), ...anchors, ...others].filter((c) => {
        const k = `${c.source?.id}|${c.source?.url || c.source?.atlas_id || ""}|${(c.name || "").toLowerCase()}|${c.lonlat.map((v) => v.toFixed(3))}`;
        if (seen.has(k)) return false; seen.add(k); return true;
      });
      const list = [...typed, ...results].map((c) => {
        if (nearAt) { c.distance_km = round(M.distanceKm(nearAt, c.lonlat), 1); c.bearing = Math.round((M.bearing(nearAt, c.lonlat) + 360) % 360); }
        return cands.get(keep(c));
      });
      host.onCandidates?.(list);
      // Fault 28: what didn't answer is said, in code, beside what was found, and a search with nothing found where a
      // source failed isn't "nothing found": the place may be in what wasn't read.
      const unread = notAnswered({ errors, atlas: atlas?.report });
      return { searched_for: names, candidates: list.slice(0, 12).map(compact), ...(list.length > 12 ? { more_candidates: list.length - 12 } : {}),
        ...(atlas ? { atlas: atlas.report } : {}), ...(errors.length ? { problems: [...new Set(errors)] } : {}), ...(nearNote ? { near_ignored: nearNote } : {}),
        ...(unread.length ? { not_answered: unread } : {}),
        note: list.length ? (unread.length ? `Some sources didn't answer (not_answered), so a match could be missing; say so if the person's place isn't among these.` : undefined)
          : unread.length ? `Nothing found in the sources that answered, but ${unread.length === 1 ? "one didn't" : `${unread.length} didn't`} (not_answered). Say the search was incomplete and the place may still exist; don't say it doesn't. Try again, or another spelling.` : "Nothing found." };
    },

    async find_features_near({ anchor, feature_type, radius_km: asked_km, name, theme, query = null }) {
      const a = resolve(anchor);
      const g = a.feature.geometry;
      const shaped = g.type !== "Point";
      // Nothing is searched beyond 50 km. A wider ask is searched to 50 km and says so (9 Dec: 200 km was taken, the
      // search stopped at 50, and the note blamed the shape's size).
      const radius_km = Math.min(+asked_km || 0, 50);
      // For an area or line, search a circle that covers the shape plus the radius, then measure each feature from
      // the shape's edge (Rosebank, 17 Nov: distances were from the field's centre and read as from its edge).
      const reach = shaped ? maxOf(walkCoords(g).map((c) => M.distanceKm(a.lonlat, c))) : 0;
      const r = await findFeaturesNear(a.lonlat, feature_type, Math.min(radius_km + reach, 50), { name, fetchFn: host.fetchFn, headers: host.headers, atlas: host.atlas || null, host, limit: shaped ? 200 : 15, allow: allowed() });
      let found = r.candidates;
      if (shaped) {
        for (const c of found) { const d = geometryDistanceKm(g, c.geometry); c.distance_km = d == null ? null : round(d, 2); delete c.bearing; delete c.edge_km; }
        found = found.filter((c) => c.distance_km != null && c.distance_km <= radius_km).sort((x, y) => x.distance_km - y.distance_km);
      }
      const total = shaped ? found.length : r.total;
      // Round a shape only the nearest 200 (to its centre) are measured from its edge. When more than that came back,
      // the count is of that sample, not of everything in the radius: "at least", never a total (invariant 12; 9 Dec:
      // the reply said to quote "200 found" when OpenStreetMap alone held 308). The same when a catalogue layer
      // answered with as many as it was asked for: it may hold more.
      const cut = shaped && r.total > r.candidates.length;
      const sampled = cut || !!r.layer_capped;
      const list = found.slice(0, 15).map((c) => cands.get(keep(c)));
      // Drawn when the search is round a place, or the person asked for these by name; a search round a candidate
      // while the place is still being found is the analyst's working and stays off the map and its key (Rob's
      // Wirral log, 28 Nov: 25 M53 and green-space features drew before any site existed).
      const drawn = !a.cand || askedForType(feature_type, host.personMessages?.()?.at(-1) ?? host.personSaid?.() ?? "");
      if (list.length && drawn) (host.addFindings ? host.addFindings(list, { theme: themeFor({ theme, featureType: feature_type }), dataset: feature_type, place: a.feature, ...(query ? { query } : {}), ...(r.sources?.some((x) => /^OpenStreetMap/.test(x.source) && x.found) && !r.sources.some((x) => !/^OpenStreetMap/.test(x.source) && x.found) ? { publisher: "OpenStreetMap", licence: "ODbL" } : {}) }) : host.onCandidates?.(list));
      const count = sampled ? `at least ${total}` : `${total}`;
      return {
        anchor: a.label, feature_type, radius_km, ...(asked_km > 50 ? { radius_note: `${asked_km} km was asked for; a search goes out 50 km at most, so 50 km was used.` } : {}),
        measured_from: shaped ? `the edge of ${a.label} (0 = inside or touching)` : `the point ${a.label}`,
        found: total, ...(sampled ? { found_is: "at least", found_why: [
          cut ? `only the ${r.candidates.length} nearest the centre of ${a.label} were measured from its edge, of ${r.total} the sources returned in the wider circle searched` : null,
          r.layer_capped ? `${r.layer_capped} catalogue layer${r.layer_capped > 1 ? "s" : ""} returned as many features as ${r.layer_capped > 1 ? "they were" : "it was"} asked for, so ${r.layer_capped > 1 ? "they" : "it"} may hold more` : null,
        ].filter(Boolean).join("; ") + `; there may be more within ${radius_km} km` } : {}),
        listed: list.length, ...(list.length && !drawn ? { on_map: "not drawn: searched round a candidate while the place is still being found. Make the place first if the person wants to see them." } : {}), ...(total > list.length ? { not_listed: `${sampled ? "at least " : ""}${total - list.length} more found but not listed (nearest ${list.length} shown). Say "${count} found", not ${list.length}.` } : {}),
        ...(shaped && reach + radius_km > 50 ? { note_reach: "The search stops 50 km from the shape's centre, so features near the far end of the radius may be missed." } : {}),
        sources: r.sources, wind_turbines: r.wind_turbines, ...(r.note ? { note: r.note } : {}), candidates: list.map(compact),
      };
    },

    async make_place(i) {
      const a = resolve(i.anchor);
      let centre = a.lonlat;
      const steps = [];
      if (i.offset_km) {
        centre = M.destination(centre, i.offset_km, i.bearing_deg ?? 0);
        steps.push(`moved ${i.offset_km} km on a bearing of ${i.bearing_deg ?? 0}° from ${a.label}`);
      }
      let f;
      switch (i.shape) {
        case "point": f = turf.point(centre); steps.push("point"); break;
        case "square": {
          const area = i.area_km2 ?? (i.side_km ? i.side_km ** 2 : null);
          if (!area) throw new Error("A square needs area_km2 or side_km.");
          f = G.squareAround(centre, area, i.rotation_deg || 0); steps.push(`square of ${round(area)} km² centred there`); break;
        }
        case "circle": {
          const r = i.radius_km ?? (i.area_km2 ? Math.sqrt(i.area_km2 / Math.PI) : null);
          if (!r) throw new Error("A circle needs radius_km or area_km2.");
          f = G.circleAround(centre, { radiusKm: r }); steps.push(`circle of radius ${round(r, 2)} km`); break;
        }
        case "rectangle":
          if (!i.width_km || !i.height_km) throw new Error("A rectangle needs width_km and height_km.");
          f = G.rectangleAround(centre, i.width_km, i.height_km, i.rotation_deg || 0); steps.push(`rectangle ${i.width_km} × ${i.height_km} km`); break;
        case "feature":
          await fullOutline(a, steps);
          if (a.cand?.approx && a.cand.osm) {
            const g = await featureOutline(a.cand.osm, { fetchFn: host.fetchFn, headers: host.headers }).catch(() => null);
            if (g) { a.cand.geometry = g; a.cand.approx = false; a.feature = { type: "Feature", properties: {}, geometry: g }; }
            else steps.push("outline unavailable, so its bounding box was used");
          }
          f = JSON.parse(JSON.stringify(a.cand?.outline ? { type: "Feature", properties: {}, geometry: a.cand.outline } : a.feature));
          if (i.also?.length) {
            const parts = i.also.map(resolve);
            for (const p of parts) {
              if (!/Polygon/.test(p.feature.geometry.type) || !/Polygon/.test(f.geometry.type)) throw new Error("Only outlines (polygons) can be joined.");
              f = turf.union(turf.featureCollection([f, p.feature])) || f;
            }
            steps.push(`outlines of ${[a.label, ...parts.map((p) => p.label)].join(", ")}, joined`);
          } else {
            // Say what the shape is: "outline of" only for an outline (Heswall, 26 Nov: a point was called an outline,
            // and the agent had to take it back a turn later).
            const t = f.geometry?.type || "";
            steps.push(/Polygon/.test(t) ? `outline of ${a.label}` : /LineString/.test(t) ? `the line of ${a.label}` : `the point for ${a.label} (the source gives no outline)`);
          }
          if (i.offset_km) f = G.move(f, i.offset_km, i.bearing_deg ?? 0);
          break;
        case "buffer":
          if (!i.buffer_km) throw new Error("A buffer needs buffer_km.");
          await fullOutline(a, steps);
          f = M.buffer(i.offset_km ? G.move(a.feature, i.offset_km, i.bearing_deg ?? 0) : a.feature, i.buffer_km, { steps: 16 });
          if (i.also?.length) {
            // Several pieces of one thing (the segments of a road or river): buffer each and join them.
            const parts = i.also.map(resolve);
            for (const p of parts) f = turf.union(turf.featureCollection([f, M.buffer(p.feature, i.buffer_km, { steps: 16 })])) || f;
            steps.push(`${i.buffer_km} km buffer around ${[a.label, ...parts.map((p) => p.label)].join(", ")}, joined`);
          } else steps.push(`${i.buffer_km} km buffer around ${a.label}`);
          break;
        default: throw new Error(`Unknown shape ${i.shape}.`);
      }
      if (i.clip?.to) {
        // Cut to a circle (or buffer) round another feature, or to its outline: "within 5 km of Linlithgow".
        const lim = resolve(i.clip.to);
        const limGeom = lim.cand?.outline || lim.feature.geometry;
        let limit;
        if (i.clip.within_km) {
          limit = limGeom.type === "Point" ? M.circle(limGeom.coordinates, i.clip.within_km, { steps: 64 })
            : M.buffer({ type: "Feature", properties: {}, geometry: limGeom }, i.clip.within_km, { steps: 32 });
        } else if (/Polygon/.test(limGeom.type)) limit = { type: "Feature", properties: {}, geometry: limGeom };
        else throw new Error(`${lim.label} is a ${limGeom.type === "Point" ? "point" : "line"}, so it needs within_km to clip to.`);
        if (!/Polygon/.test(f.geometry.type)) throw new Error("Only areas can be clipped (build the corridor or shape first, then clip it).");
        const cut = turf.intersect(turf.featureCollection([f, limit]));
        if (!cut) throw new Error(`The shape doesn't reach ${i.clip.within_km ? `within ${i.clip.within_km} km of ` : ""}${lim.label}, so clipping would leave nothing.`);
        const before = M.areaKm2(f);
        f = cut;
        steps.push(`clipped to ${i.clip.within_km ? `within ${i.clip.within_km} km of ${lim.label}` : `the outline of ${lim.label}`} (${U.areaMetric(before)} → ${U.areaMetric(M.areaKm2(f))})`);
      }
      {
        // The map editor can't hold holes. Fill them, and say so with the area it adds, rather than
        // let the analyst swap the publisher's outline for an invented shape (Beatrice, 16 Nov).
        const filled = G.fillHoles(f);
        if (filled.holes) { f = filled.feature; steps.push(`${filled.holes} hole${filled.holes > 1 ? "s" : ""} in the outline filled (adds ${U.areaMetric(filled.addedKm2)}), because the map can't edit holes yet`); }
        const main = G.largestPart(f);
        if (main.dropped) { f = main.feature; steps.push(`kept the main part; ${main.dropped} smaller part${main.dropped > 1 ? "s" : ""} (${U.areaMetric(main.droppedKm2)}, e.g. islands) left out, because the map can't edit multi-part shapes yet`); }
      }
      if (i.rotation_deg && !["square", "rectangle", "point"].includes(i.shape)) { f = G.rotate(f, i.rotation_deg); steps.push(`rotated ${i.rotation_deg}°`); }
      else if (i.rotation_deg && ["square", "rectangle"].includes(i.shape)) steps.push(`rotated ${i.rotation_deg}°`);
      f = G.roundCoords({ type: "Feature", properties: {}, geometry: f.geometry });
      // Confidence from the evidence, in code: checks are measured from the place just built.
      const site = f.geometry.type === "Point" ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
      // Checks must come from the person's own words (Ben Nevis, 20 Nov: the analyst made one up, it failed, and it
      // rebuilt the place without it to get the confidence back). A rebuild doesn't carry old checks over (the person may
      // have corrected the clue: "sorry, I meant north-west"), but any that failed and are now left out are listed in
      // the result, so dropping one is visible and has to be explained.
      const old = i.replaces ? host.findPlace(i.replaces) : null;
      if (i.replaces) {
        if (!old) throw new Error(`No place called "${i.replaces}" to replace.`);
        if (!analystsOwn(old)) throw new Error(`"${old.name}" isn't a proposal of yours, so it can't be replaced; ask the person, or build a new place.`);
      }
      const given = [...(i.checks || [])];
      const dropped = (old?.origin?.checks || []).filter((c) => c.pass === false && c.quote && !given.some((g) => norm(g.quote) === norm(c.quote)))
        .map((c) => ({ quote: c.quote, against: c.against, was: c.why }));
      const said = host.personSaid ? norm(host.personSaid()) : null;
      const checks = [];
      for (const c of given) {
        if (said != null && !(c.quote && norm(c.quote).length >= 4 && said.includes(norm(c.quote)))) {
          checks.push({ against: c.against, expected_km: c.expected_km, pass: null, why: c.quote ? `"${String(c.quote).slice(0, 80)}" isn't in the person's words, so this check was left out` : "no quote from the person's words, so this check was left out: checks must come from distance clues the person gave" });
          continue;
        }
        try { const t = resolve(c.against); checks.push({ ...runCheck(site, { lonlat: t.lonlat, name: t.label }, c), quote: c.quote, target: c.against }); }
        catch { checks.push({ against: c.against, expected_km: c.expected_km, pass: null, why: "not a candidate id, so not checked" }); }
      }
      // Built on a place already on the map: it starts from that place's confidence (a person's drawing counts as high),
      // not from the anchor rules, which would read a platform point as "nothing specific" (Mars, 17 Nov).
      const inherit = !a.cand && a.place ? { name: a.place.name, confidence: a.place.origin?.method === "words" ? a.place.origin.confidence : a.place.origin?.device?.accuracy_m > ASK_ABOVE_M ? "medium" : "high", drawn: a.place.origin?.method !== "words", how: a.place.origin?.method === "device" ? deviceOriginText(a.place.origin) : null } : null;
      const rated = rateConfidence({ cand: a.cand, match: i.match, checks: checks.filter((c) => c.pass !== null), offset: !!i.offset_km, shape: i.shape, inherit });
      const phone = [a.place, ...(i.also || []).map((n) => host.findPlace(n))].map((p) => p?.origin?.device).filter(Boolean).sort((x, y) => y.accuracy_m - x.accuracy_m)[0];
      const origin = {
        method: "words", words: i.words, steps, confidence: rated.confidence, confidence_rules: rated.rules, match: i.match, checks, reason: i.reason,
        anchor: a.cand ? { name: a.cand.name, type: a.cand.type, source: a.cand.source, lonlat: a.cand.lonlat, extra: a.cand.extra } : { place: a.label },
        shape: i.shape, offset: !!i.offset_km, ...(i.site_defined === true ? { site_defined: true } : {}),
        ...(a.outlineDetail ? { outline_detail: a.outlineDetail } : {}),
        // Built on a phone's location: no better placed than that, and as private (js/devicelocation.js).
        ...(phone ? { device: phone } : {}),
        at: new Date().toISOString(),
      };
      // What the place stands for, set in code from how it was built (js/siterole.js): a published outline, an area
      // the person asked for, or a search area standing in for an outline nobody found (Cnoc Buidhe, 20 Nov).
      { const r = placeRole(origin, f.geometry); origin.role = r.role; origin.role_why = r.why; }
      // Replacing: the old proposal goes first, so the new one can take its name.
      // Replacing: add the new place first (so a failure leaves the old one), then remove the old one and let the new
      // one take its name unless a new name was given.
      // The person picked this candidate on the map and it's built as they saw it (its own shape, not moved or grown):
      // the pick was the confirmation, so it isn't shown as a proposal to confirm again (Heswall, 26 Nov: pick, then
      // "Yes, use Brimstage Road", then the asset type, then the screen). Decided in code from the page's record of
      // the pick, never from the analyst's say-so.
      const asPicked = !!a.cand && host.pickedCandidate?.() === a.cand.id && ["feature", "point"].includes(i.shape) && !i.offset_km && !i.also?.length && !i.clip;
      const p = host.addPlace({ feature: f, origin, scale: i.scale, name: placeName(i, a, f), given: i.name ? String(i.name).replace(/\s+/g, " ").trim() : null, ...(asPicked ? { status: "accepted" } : {}) });
      if (["typed", "transformed"].includes(a.cand?.source?.id)) typed.add(p);
      if (old && host.removePlace) {
        const oldName = old.name;
        host.removePlace(oldName, { by: "analyst", reason: "replaced by a rebuilt place" });
        // It takes the old name back unless it was given a different one (giving the same name made "X (2)": Cnoc Buidhe, 20 Nov).
        if ((!i.name || norm(i.name) === norm(oldName)) && p.name !== oldName) host.renamePlace?.(p.name, oldName);
      }
      return { ...(await placeSummary(p)), ...(old ? { replaced: old.name } : {}), how: steps.join(", then "), confidence: rated.confidence, why: rated.rules,
        ...(origin.role === "search_area" ? { role: "search_area", role_why: origin.role_why, what_it_is: `A search area (${origin.role_why}), standing in for an outline that wasn't found. A screen of it reports findings by how much of the area they cover, not as on site.` } : {}),
        ...(checks.length ? { checks } : {}),
        ...(dropped.length ? { failed_checks_left_out: dropped, about_them: "These clues failed on the place this one replaces and aren't checked now." } : {}),
        shown_as: asPicked ? "accepted: the person picked it from the choices" : "proposal" };
    },

    async remove_place({ place, reason }) {
      const p = host.findPlace(place);
      if (!p) throw new Error(`No place called "${place}".`);
      if (!host.removePlace) return { not_available: "Places can't be removed here." };
      const own = analystsOwn(p);
      const asked = /\b(remove|delete|get rid of|bin|clear|drop|take away|lose)\b/i.test(host.lastPersonText?.() || "");
      if (!own) {
        const k = pkey(p);
        const yes = removalYes.delete(k) || (removing.get(k) === turn - 1 && !SAYS_NO.test(host.lastPersonText?.() || ""));
        if (!yes) {
          if (!asked) throw new Error(`"${p.name}" was drawn or accepted by the person; remove it only when they ask in their latest message.`);
          removing.set(k, turn);
          const d = await R.describe(host.ref, p.feature);
          const analyses = [...(host.screening?.runs?.values?.() || [])].filter((r) => p.id != null && r.tobler_run.place_id === p.id).length;
          return { held: "remove", place: p.name, made: HOW_MADE[p.origin?.method] || HOW_MADE.drawn, ...(d.area_km2 != null ? { area_km2: d.area_km2 } : {}), ...(d.length_km != null ? { length_km: d.length_km } : {}), ...(analyses ? { analyses } : {}) };
        }
        removing.delete(k);
      }
      host.removePlace(p.name, { by: "analyst", reason, undo: true });
      return { removed: p.name, places_left: host.places().map((x) => x.name) };
    },

    async use_file_features({ features, combine, width_m, name }) {
      const file = host.loadedFile?.();
      if (!file) throw new Error("No file is waiting. Ask the person to drop the site's file on the map (a shapefile folder or zip, GeoJSON, or KML/KMZ).");
      const fids = !features?.length || features.some((f) => String(f).toLowerCase() === "all") ? "all" : features;
      let built;
      try { built = placesFromFile(file, { fids, combine: combine || "parts", buffer_m: width_m ?? null, name: name || null }); }
      catch (e) { if (e.needs_width) return { needs_width: true, why: e.message }; if (e.needs_decision) return { needs_decision: true, why: e.message }; throw e; }
      // The page's signed-out cap (H28): checked for the whole file at once, so it never stops half-way. MCP has none.
      const full = host.roomForSites?.(built.length);
      if (full) throw new Error(full);
      const made = [];
      for (const b of built) made.push(await placeSummary(host.addPlace({ ...b, status: "accepted" })));
      host.fileUsed?.();
      return { made, coordinates: file.layers.map((l) => l.crs.how), how: built.map((b) => b.origin.steps.join(", ")).filter(Boolean),
        confidence: "high", why: "the person's own outline, from their file" };
    },

    async set_file_transformation({ layer, operation }) {
      if (!host.loadedFile?.()) throw new Error("No file is waiting.");
      if (!host.resolveFileLayer) return { not_available: "This can't be settled here." };
      const r = await host.resolveFileLayer(layer, operation);
      return { ...r, settled: true };
    },

    async run_study(i) {
      const p = host.findPlace(i.place);
      if (!p) throw new Error(`No place called "${i.place}". Find or build the site first.`);
      if (!host.screening?.study) return { not_available: "Studies can't be run here." };
      const entry = (host.profile?.()?.skills_offered || []).find((s) => s.id === i.study && s.status === "ready" && s.skill);
      if (!entry) return { not_available: `The ${String(i.study || "study").replace(/-/g, " ")} isn't available in this profile.` };
      const was = pending.get(pkey(p));
      if (was?.tool === "run_study" && was.input.study === i.study) i = { ...was.input, ...i };
      const held = await holdRun("run_study", p, i);
      if (held) return held;
      const plan = await holdPlan("run_study", p, i, { entry });
      if (plan) return plan;
      pending.delete(pkey(p));
      planShown.delete(planKey("run_study", p, i));
      return host.screening.study(entry, p, i);
    },

    async offer_skills({ place }) {
      const p = host.findPlace(place);
      if (!p) throw new Error(`No place called "${place}".`);
      if (!host.offerSkills) return { not_available: "Ask in words which analysis they want." };
      const shown = host.offerSkills(p.name);
      return { ...shown, buttons_shown: true };
    },

    async ask_asset_type({ place, question }) {
      if (!host.findPlace(place)) throw new Error(`No place called "${place}".`);
      if (!host.askAssetType) return { not_available: "Ask in words which asset type, or offer a general screen (asset_type other)." };
      const shown = await host.askAssetType(host.findPlace(place).name, question);
      return { ...shown, buttons_shown: true };
    },

    async offer_choices({ candidates, recommended, reason, question }) {
      let list = (candidates || []).map((id) => cands.get(String(id).trim().toUpperCase())).filter(Boolean);
      const allLabels = choiceLabels(list);
      if (list.length < 2) throw new Error("Give at least two candidate ids from this conversation.");
      const rec = cands.get(String(recommended).trim().toUpperCase());
      if (!rec || !list.includes(rec)) throw new Error("The recommended id must be one of the candidates.");
      // Two of the same name within a few hundred metres are one place (Heswall, 26 Nov: the primary and residential
      // stretches of Brimstage Road, 30 m apart, were offered as two choices). Kept: the recommended one, else the first.
      const kept = [];
      for (const c of [rec, ...list.filter((x) => x !== rec)]) {
        const twin = kept.find((k) => sameNameNear(k, c));
        if (!twin) kept.push(c);
      }
      list = list.filter((c) => kept.includes(c));
      if (list.length < 2) throw new Error(`${list.map((c) => c.id).join(", ")}: the candidates are the same ${rec.name} within ${SAME_PLACE_KM * 1000} m of each other, so there's only one to offer.`);
      const labels = choiceLabels(list);
      // The person reads names, never ids: ids in the analyst's reason become the choice's name.
      const said = String(reason || "").replace(/\bC\d+\b/g, (id) => { const c = cands.get(id); return c ? (labels.get(c) || allLabels.get(c) || c.name) : "another candidate"; });
      host.offerChoices?.({ choices: list, recommended: rec, reason: said, question, labels });
      return { offered: list.length, recommended: rec.id, recommended_name: labels.get(rec) || rec.name, reason: said, buttons_shown: true,
        ...(list.length < (candidates || []).length ? { merged: "candidates of the same name within a few hundred metres were shown as one" } : {}) };
    },

    async edit_place(i) {
      const p = host.findPlace(i.place);
      if (!p) throw new Error(`No place called "${i.place}".`);
      let f = p.feature;
      const words = [];
      if (i.rotate_deg) { f = G.rotate(f, i.rotate_deg); words.push(`rotated ${i.rotate_deg}°`); }
      if (i.resize_to) { f = G.resizeTo(f, i.resize_to); words.push(`resized to ${i.resize_to} ${/Polygon/.test(f.geometry.type) ? "km²" : "km"}`); }
      if (i.move_km) { f = G.move(f, i.move_km, i.move_bearing_deg ?? 0); words.push(`moved ${i.move_km} km on a bearing of ${i.move_bearing_deg ?? 0}°`); }
      if (words.length) host.updatePlace(p.name, G.roundCoords(f), `${words.join(", ")} (asked in chat)`);
      if (i.rename) { host.renamePlace(p.name, i.rename); words.push(`renamed to ${i.rename}`); }
      return { ...(await placeSummary(host.findPlace(i.rename || p.name))), changed: words.join(", ") || "nothing" };
    },

    async get_place({ place }) {
      const p = host.findPlace(place);
      if (!p) throw new Error(`No place called "${place}".`);
      const d = await R.describe(host.ref, p.feature);
      return {
        place: p.name, status: p.status, summary: R.summaryLine(d, U.forModel(), { withParts: true }), ...pickD(d),
        how_made: p.origin?.method === "words" ? { words: p.origin.words, anchor: p.origin.anchor?.name || p.origin.anchor?.place, source: p.origin.anchor?.source?.title, steps: p.origin.steps, confidence: p.origin.confidence } : p.origin?.method === "file" ? { file: p.origin.file, features: p.origin.features, coordinates: p.origin.crs?.how, ...(p.origin.buffer_m ? { width_m: p.origin.buffer_m } : {}), steps: p.origin.steps }
          : p.origin?.method === "service" ? { from: serviceOriginText(p.origin), features: p.origin.features, ...(p.origin.buffer_m ? { buffer_m: p.origin.buffer_m } : {}), steps: p.origin.steps } : p.origin?.method === "device" ? { from: deviceOriginText(p.origin) } : { method: "drawn on the map" },
        what_it_is: (({ role, why }) => `${role === "search_area" ? "search area" : role}: ${why}`)(placeRole(p.origin, p.feature.geometry)),
        edits: (p.edits || []).map((e) => e.change),
      };
    },
  };

  const data = createDataTools({
    atlas: host.atlas || null,
    firms: host.firms || null,
    historicMaps: host.historicMaps || null,
    get trusted() { return host.trusted; },
    // What reading a layer in its own coordinates needs (js/nativefeatures.js; phase B): the EPSG registry and the CRS
    // tables, read through as the host has them now.
    get epsg() { return host.epsg || null; },
    get grids() { return host.grids || null; },
    get readableCrs() { return host.readableCrs || null; },
    get geodesyPractice() { return host.geodesyPractice || undefined; },
    // What Tobler kept for each layer and who reads it (invariant 15): read through as the host has them now. Before
    // 16 Dec this host didn't pass them on, so a run's own layer reads still asked the atlas for the stored CRS.
    keptLayers: () => (typeof host.keptLayers === "function" ? host.keptLayers() : Promise.resolve(null)),
    get readers() { return host.readers || null; },
    get readerMode() { return host.readerMode || undefined; },
    // And what runs read where only the atlas serves the data (invariant 15, phase 3: catalogue/pins.json, js/pins.js).
    // Missed when pins were switched on (16 Dec ~21:15): the record named the snapshot while the copy was still read
    // through the atlas (the gate on main; same bytes, so no answer changed). test/readroute.test.mjs holds it.
    get pins() { return host.pins || null; },
    get pinMode() { return host.pinMode || undefined; },
    get publisherFetch() { return host.publisherFetch || host.fetchFn || undefined; },
    // No extra headers from a page: a custom header makes the browser ask the publisher first (a CORS preflight).
    get publisherHeaders() { return host.publisherHeaders || undefined; },
    esriLicence: () => !!host.esriLicence?.(),
    nonCommercial: () => !!host.nonCommercial?.(),
    shareAlike: () => host.shareAlike?.() !== false,
    resolve,
    area: (ref) => catalogueArea(ref, null),
    keep: (c) => keep(c),
    onCandidates: (list, meta) => { const l = list.map((c) => cands.get(c.id)); host.addFindings ? host.addFindings(l, { ...meta, candidates: true }) : host.onCandidates?.(l); },
    now: host.now,
  });
  run.find_data = (i) => data.find_data(i);
  run.show_on_map = async ({ ids, clear }) => {
    if (clear) { host.clearFindings?.(); return { cleared: true }; }
    const r = host.showFindings ? host.showFindings(ids) : { shown: 0, missing: ids || [] };
    // A place search's candidates aren't findings (C16): ids the map didn't hold as findings, if they're candidates
    // from find_place, are shown as candidates and brought into view.
    const list = (r.missing || []).map((id) => cands.get(String(id).trim().toUpperCase())).filter((c) => c?.geometry);
    const shownCands = list.length && host.showCandidatesById ? (await host.showCandidatesById(list), list.length) : 0;
    const { missing, ...rest } = r;
    const left = (missing || []).filter((id) => !list.some((c) => c.id === String(id).trim().toUpperCase()));
    const out = { ...rest, ...(shownCands ? { candidates_shown: shownCands } : {}), ...(left.length && (r.shown || shownCands) ? { not_found: left } : {}) };
    if (!r.shown && !shownCands) return { shown: 0, note: "Nothing to show: no findings or candidates with those ids." };
    return { ...out, note: r.shown && shownCands ? "The map now shows these findings and candidates." : shownCands ? "The map now shows these candidates." : "The map now shows these with the place in focus." };
  };
  // The view only: the map goes to a candidate or a place and nothing is made (Rob, 2 Dec: "north London" got two
  // questions and a still map; with the map there the person can draw the site or say where in it). Whether to move
  // is decided here, not by the analyst: straight away on a map with no places; with places on it, only when the
  // person's own message asks, so nobody's view of their site is taken away unasked.
  // The guide (3 Dec): a fixed card in code; the text comes back so the analyst answers from it, not from memory.
  run.show_guide = async ({ topic } = {}) => {
    const shown = host.showGuide ? host.showGuide(topic || null) : null;
    return { card_shown: !!shown, guide: guideText() };
  };
  run.show_area = async ({ area }) => {
    const a = resolve(area);
    const asked = SEE_WORDS.test(host.lastPersonText?.() || "");
    // What's being protected is the person's view of their places. If none is in view (they've already moved away,
    // 9 Dec: Clapham, then "now to Edinburgh" was held for a site 500 km off screen), there's nothing to take away.
    // Without a map (MCP, the gate) every place counts as in view, as before.
    const box = host.view?.();
    const inView = host.places().filter((p) => !box || turf.booleanIntersects(p.feature, turf.bboxPolygon(box))).map((p) => p.name);
    if (a.cand && inView.length && !asked) {
      return { map_moved: false, area: a.label, map_shows: inView, because: "the map shows the places listed, and the person's message didn't ask to see or move to somewhere, so the view was left where it is" };
    }
    const c = a.cand;
    const point = { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: a.lonlat } };
    const target = !c ? a.feature
      : c.outline ? { type: "Feature", properties: {}, geometry: c.outline }
      : c.view ? turf.bboxPolygon(c.view)
      : c.geometry.type !== "Point" ? a.feature
      : M.buffer(point, WIDE_KINDS.test(c.type || "") ? 15 : 5, { steps: 16 });
    // How the view was sized, so the reply doesn't claim an extent the source never gave (North London and The Fens
    // come from Wikidata as a centre only, live replays 2 Dec).
    const extent = !c ? "the place itself" : c.outline ? "its published outline" : c.view ? "the extent OpenStreetMap gives for it"
      : c.geometry.type !== "Point" ? "its own shape" : "a circle round its centre: the source gives a centre only, so its real extent isn't known";
    const [w, s, e, n] = turf.bbox(target);
    const across = Math.max(M.distanceKm([w, (s + n) / 2], [e, (s + n) / 2]), M.distanceKm([(w + e) / 2, s], [(w + e) / 2, n]));
    // What the map did, read back after the move (F96, 14 Dec: "zoom there" said "The map is on Sydney" while the map
    // stayed where it was). A host with a map returns its view; one without (MCP, the gate) returns nothing, and the
    // reply is as before: there's no view to read.
    const did = await host.showArea?.(target);
    const size = across >= 10 ? Math.round(across) : round(across, 1);
    if (did?.reached === false) {
      return { map_moved: false, move_failed: true, area: a.label, about_km_across: size, map_view_now: did.view, because: `the map was asked to show ${a.label} but its view afterwards doesn't (${did.why || "unknown"}), so it hasn't moved there`, made: "nothing: no place was added" };
    }
    return { map_moved: !!host.showArea, showing: a.label, about_km_across: size, view_sized_by: extent, made: "nothing: no place was added", ...(did?.view ? { map_view_now: did.view } : {}) };
  };
  // Measures (3 Dec; a user asked for a measure tool). Code measures (js/measures.js) and words it in both unit sets,
  // so the analyst quotes and never converts; the line is drawn by the page. Nothing is made or kept.
  run.measure = async ({ from, to }) => {
    const f = U.forModel();
    // A found candidate that came with its published outline (a town's boundary) is measured as that outline, not as
    // the centre it anchors on (9 Dec: Wimborne Minster, 4.7 km², was measured to as "a point").
    const shapeOf = (r) => r.cand?.outline || r.feature.geometry;
    const sizeOf = (r) => {
      const g = shapeOf(r);
      const m = shapeMeasure(g);
      if (!m) return { name: r.label, kind: g.type === "Point" ? "a point" : "no size" };
      return { name: r.label, ...(r.cand?.outline ? { measured_as: "its published outline" } : {}), ...(m.area_km2 != null ? { area: f.area(m.area_km2), perimeter: f.dist(m.perimeter_km) } : { length: f.dist(m.length_km) }) };
    };
    const a = resolve(from);
    if (!to) return { ...sizeOf(a), method: "area and lengths on the WGS 84 ellipsoid (geodesics), from the WGS84 shape; not Web Mercator" };
    const b = resolve(to);
    const ga = shapeOf(a), gb = shapeOf(b);
    const m = between(ga, gb);
    const km = m ? m.distance_km : geometryDistanceKm(ga, gb);
    if (km == null) throw new Error(`Couldn't measure between ${a.label} and ${b.label} here.`);
    const drawn = !!(m?.line && host.showMeasureLine?.(m.line, lineText(m)));
    return {
      from: sizeOf(a), to: sizeOf(b),
      distance: km > 0 ? f.dist(km) : "0: they touch, cross or one holds the other",
      edge_to_edge: ga.type !== "Point" || gb.type !== "Point",
      ...(m?.bearing_deg != null ? { bearing_deg: m.bearing_deg } : {}),
      drawn_on_map: drawn,
      method: "shortest distance between the two shapes, measured geodesically on WGS84; not Web Mercator",
    };
  };
  run.get_data = (i) => data.get_data(i);
  // Elevation for any skill (js/elevation.js): positive up, whatever sign the source uses; depth shown at sea.
  run.get_elevation = async ({ place }) => {
    const r = resolve(place);
    if (!r?.feature) throw new Error(`No place or candidate called "${place}".`);
    const sources = host.trusted?.values?.elevation || [];
    // Land sources first (lidar, then the global model); a place that reads as all seabed, or has no land value, is
    // read again from the sea sources (a bathymetry model) when there are any.
    const opt = { feature: r.feature, fetchFn: host.fetchFn || globalThis.fetch, ...(host.now ? { now: host.now } : {}) };
    let { elevation, checked } = await elevationFrom(sources, { ...opt, setting: "land" });
    if ((!elevation || elevation.below_sea_level_points === elevation.points) && sources.some((x) => x.serves === "sea")) {
      const sea = await elevationFrom(sources, { ...opt, setting: "sea" });
      if (sea.elevation) ({ elevation, checked } = sea);
    }
    if (!elevation) return { not_checked: checked.why || checked.result, dataset: checked.dataset };
    const sig = elevationSignificance(elevation);
    const atSea = elevation.below_sea_level_points === elevation.points;
    return {
      place, elevation_m: { typical: elevation.typical_m, lowest: elevation.min_m, highest: elevation.max_m, convention: elevation.convention },
      ...(elevation.below_sea_level_points ? { water_depth_m: atSea ? { typical: -elevation.below.typical_m, shallowest: -elevation.below.max_m, deepest: -elevation.below.min_m } : "part of the place is below sea level: it may be sea, or land below sea level (polders); check the coastline" } : {}),
      ...(sig && !atSea ? { notable: sig.why } : {}),
      points: elevation.points, cell_m: elevation.cell_m, vertical_datum: elevation.vertical_datum,
      dataset: elevation.dataset, publisher: elevation.publisher, licence: elevation.licence, checked_at: elevation.checked_at,
    };
  };
  // What's planned, from the person's own words (package E, 27 Nov; js/assetwords.js). Read from their messages back
  // to the last screen of another place, so context given first counts ("I'm planning a solar farm", then the
  // drawing) and an earlier site's asset doesn't carry over. Code's reading wins over the analyst's (Rob, 27 Nov).
  const screenedAt = new Map(); // place key → how many of the person's messages there were when it was last screened
  const messagesFor = (p) => {
    const all = host.personMessages?.() || [];
    const from = Math.max(0, ...[...screenedAt].filter(([k]) => k !== pkey(p)).map(([, at]) => at));
    return all.slice(from);
  };
  async function settleFor(p, i) {
    const table = host.screening?.assetTable?.();
    if (!table?.assets || !host.personMessages) return { input: i };
    let offshore = false;
    try { offshore = !!(await R.describe(host.ref, p.feature)).offshore; } catch { /* on land */ }
    const said = messagesFor(p);
    const settled = settleAsset(i, readAsset(said, table, { offshore }), { table, messages: said });
    // Nothing new said, but this place was screened before for something the person said: screened for that again.
    const before = lastAsset.get(pkey(p));
    if (settled.ask && settled.ask !== "several" && before) {
      const input = { ...i, asset_type: before.asset_type, assumed: false };
      delete input.planned;
      if (before.planned) input.planned = before.planned;
      return { input, from: { ...before.from, earlier_run: true } };
    }
    return settled;
  }
  const lastAsset = new Map(); // place key → what it was last screened for, when the person said it
  run.screen_site = async (input) => {
    if (!host.screening) return { not_available: "Screening isn't connected here." };
    const p = host.findPlace(input.place);
    if (!p) throw new Error(`No place called "${input.place}". Find or build the site first.`);
    // A yes to a held screen runs what was asked then: what's given now adds to it or changes it.
    const was = pending.get(pkey(p));
    const asked = was?.tool === "screen_site" ? { ...was.input, ...input } : input;
    const settled = await settleFor(p, asked);
    // A yes to the plan settles the same words again: what the analyst had asked for, where it differed, stays on record.
    if (settled.from && !settled.from.model && asked.asset_from?.model && asked.asset_from.words === settled.from.words) settled.from.model = asked.asset_from.model;
    const i = settled.input ? { ...settled.input, ...(settled.from ? { asset_from: settled.from } : {}) } : { ...asked };
    const held = await holdRun("screen_site", p, i);
    if (held) return held;
    // Several skills are on offer (Rob, 24 Nov): the analyst runs a screen only when the person asked for one (in
    // words, with the screen chip or an asset-type pick, which all say "screen"), and otherwise offers the skills.
    // Shell House, Perth: "site a substation on that parcel", then "Use this area", and a screen ran unasked.
    // The skills are offered in code (25 Nov), not by telling the analyst to.
    if (host.offerSkills && host.personSaid && !SCREEN_ASKED.test(host.personSaid())) {
      host.offerSkills(p.name);
      return { held: "skills", place: p.name };
    }
    // The plan, before the first screen of this outline: the site, what's planned (with the quick picks when it wasn't
    // in the person's words: nothing said, the analyst's guess, or two things named) and what will be checked. A pick
    // or the card's button runs it from the page with what was asked (Rob, 29 Nov: every site waits for it).
    // Kept for the yes: what was asked, as settled from the person's words; when it wasn't said, as asked, for the pick.
    const plan = await holdPlan("screen_site", p, i, { asked: settled.ask ? asked : i, settled });
    if (plan) return { ...plan, ...(settled.ask ? { question: assetQuestion(p.name, settled, plan.planned?.guess || null) } : {}) };
    pending.delete(pkey(p));
    planShown.delete(planKey("screen_site", p, i));
    const out = await host.screening.screen(i, p);
    screenedAt.set(pkey(p), (host.personMessages?.() || []).length);
    if (i.asset_from) lastAsset.set(pkey(p), { asset_type: i.asset_type, ...(i.planned ? { planned: i.planned } : {}), from: (({ model, earlier_run, ...f }) => f)(i.asset_from) });
    return out;
  };
  // Coordinate reference (EPSG registry via the Worker): js/epsgtools.js.
  // transform takes the person's own numbers only: a typed-coordinates candidate, never a place already in WGS 84.
  // A grid reference is already converted to WGS84 when it becomes a candidate, so it isn't the person's raw numbers.
  const typedAt = (ref) => { try { const r = resolve(ref); return r.cand?.source?.id === "typed" && !/National Grid/.test(r.cand.extra?.read_as || "") ? r.cand.lonlat : null; } catch { return null; } };
  const epsgTools = createEpsgTools(host, (ref) => resolve(ref).lonlat, typedAt);
  Object.assign(run, epsgTools);
  // Each transformed point becomes a candidate, so make_place can use it and the place keeps how it was transformed.
  const transformTool = run.transform;
  run.transform = async (i) => {
    const r = await transformTool(i);
    if (!r?.applied) return r;
    r.points.forEach((pt) => {
      const c = candidate({
        name: formatLatLon(pt.output.lon, pt.output.lat, 6), type: `coordinates transformed to ${r.to.name}`,
        geometry: { type: "Point", coordinates: [pt.output.lon, pt.output.lat] },
        source: { id: "transformed", title: `your coordinates, ${r.from.name} → ${r.to.name} by EPSG:${r.operation.code}`, publisher: "You", licence: "your own" },
        extra: { input: pt.input, from: r.from.name, transformation: r.record, moved_m: pt.moved_m, ...(pt.outside_area_of_use ? { outside_area_of_use: true } : {}) },
      });
      c.lonlat = [pt.output.lon, pt.output.lat];
      pt.candidate = keep(c);
    });
    r.next = "Each point is now a candidate (see candidate): use it with make_place to put it on the map; the place keeps the transformation.";
    return r;
  };
  // Layers offered after a run (js/bringin.js): fetched with get_data for the run's place, so they keep their source,
  // licence and date and go on the map as findings. The record keeps what came in (run.added).
  run.bring_in_layers = async ({ run: id, site = null, layers }) => {
    if (!host.screening?.runs) return { not_available: "Screening isn't connected here." };
    // It changes a record, so the run must be clear: one match, or the site named (js/runkey.js; the working set, 19 Dec).
    const found = host.screening.resolve ? host.screening.resolve(id, { site, write: true }) : { record: host.screening.runs.get(String(id || "").trim().toUpperCase()) };
    if (found.error) throw new Error(found.error);
    const rec = found.record;
    if (!rec) throw new Error(`No run called "${id}".`);
    const r = rec.tobler_run;
    const p = (r.place_id != null && host.places().find((x) => x.id === r.place_id)) || host.findPlace(r.site.name);
    if (!p) return { run: r.id, not_available: `${r.site.name}, the site ${r.id} ran on, isn't on the map any more, so there's nothing to bring layers in for.` };
    await host.wholeRun?.(rec); // on a phone its shapes may be away (js/shapesaway.js): what comes in is added to the whole of it
    const out = await bringIn(rec, Array.isArray(layers) ? layers : [layers].filter(Boolean), {
      get: (i) => data.get_data(i), keep: (d) => data.keepDataset(d), keptOf: async (aid) => (await keptRecordFor(host, aid)) || (host.atlas ? keepOf({ id: aid, ...(await host.atlas("get_dataset", { id: aid })) }, new Date().toISOString().slice(0, 10)) : null), placeName: p.name, placeIsPoint: p.feature.geometry.type === "Point", now: host.now,
    });
    host.onRunChanged?.(rec);
    return out;
  };
  run.get_run = async ({ run: id, site = null }) => {
    if (!host.screening) return { not_available: "Screening isn't connected here." };
    return host.screening.getRun(id, { site, ...(workingOn != null ? { focus: workingOn } : {}) });
  };
  // Going to a site (F130, 24 Dec). The page moves once, at the end of the turn, from what the turn did
  // (js/currentsite.js); here it only answers with the site's details.
  run.work_on_site = async ({ place }) => {
    const out = await run.get_place({ place });
    workingOn = host.findPlace(place)?.id ?? null;
    return out;
  };

  return {
    candidates: cands,
    // A candidate made outside a search (a type-ahead pick, 13 Dec), kept like find_place's: returns its id.
    keepCandidate: (c) => keep(c),
    datasets: data.datasets,
    newTurn: () => { turn++; workingOn = null; seen = { found: [], made: false, shown: false }; },
    // The end of a turn (13 Dec, the panel review's rule 1: "when the panel asks about a place, the map is already
    // showing what's needed to answer"). If this turn searched, made no place and didn't move the map, and the search
    // found a town or area the person named, the map goes there, through show_area and its own rule on not taking a
    // view of the person's places away. Before, it moved only when the analyst happened to call show_area: the same
    // words left the map on Europe in one run and on Kimberley in the next. Returns what show_area said, or null.
    async settleView() {
      if (!host.showArea || seen.made || seen.shown || !seen.found.length) return null;
      const said = String(host.lastPersonText?.() || "").toLowerCase();
      const named = (c) => { const n = String(c?.name || "").trim().toLowerCase(); return n.length > 2 && new RegExp(`(^|[^a-z])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(said); };
      const c = seen.found.map((id) => cands.get(id)).find((x) => x && AREA_KINDS.test(x.type || "") && named(x));
      if (!c) return null;
      return run.show_area({ area: c.id });
    },
    // The card's own yes to a held plan (its button, or a pick): the next call for that run goes straight through.
    approvePending: (ref) => { const p = typeof ref === "string" ? host.findPlace(ref) : ref; const h = p && pending.get(pkey(p)); if (h?.held === "plan") approved.add(planKey(h.tool, p, h.input)); },
    // The card's own yes to a removal: the next remove_place for that site goes straight through.
    approveRemoval: (p) => { if (p) removalYes.add(pkey(p)); },
    dropRemoval: (p) => { if (p) removing.delete(pkey(p)); },
    pendingLines,
    // The held run for a place, for the card's buttons: { tool, input, held } or null.
    pendingFor: (p) => (p ? pending.get(pkey(p)) || null : null),
    dropPending: (p) => { if (p) pending.delete(pkey(p)); },
    useDataset: data.keepDataset,
    async exec(name, input) {
      if (!run[name]) throw new Error(`Unknown tool ${name}`);
      // Grid references anywhere in the input are converted first, so every tool sees them in WGS84.
      const strings = Object.values(input || {}).flatMap((v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x) => typeof x === "string") : []));
      for (const v of strings) await readTyped(v);
      const out = await run[name](input || {});
      // What the turn did to the view, for settleView.
      if (name === "find_place") seen.found.push(...(out?.candidates || []).map((c) => c.id).filter(Boolean));
      if (name === "make_place" || name === "use_file_features" || name === "edit_place") seen.made = true;
      if (name === "show_area" && out?.map_moved) seen.shown = true;
      return out;
    },
  };
}

// A place built from words is named after what it was built from, as the person would say it: "Jackdaw",
// "Linlithgow Palace 4 km²", "M9 corridor" (Rob, 18 Nov: "Area 1" says nothing). Drawn shapes keep "Area 1".
export function cleanName(raw) {
  let n = String(raw || "").replace(/\s+/g, " ").trim();
  // Tracker names carry the country and kind: "Bonga North Oil and Gas Field (Nigeria)" → "Bonga North".
  n = n.replace(/\s*\([^)]*\)\s*$/, "").replace(/\s+(oil and gas|oil|gas|wind|solar)( and gas)? (field|farm|project|plant|mine)$/i, "").trim();
  // Registers shout: "JACKDAW" → "Jackdaw" (short codes like "30/2" or "M9" stay as they are).
  if (/[A-Z]{3,}/.test(n) && n === n.toUpperCase()) n = n.toLowerCase().replace(/(^|[\s\-/])([a-z])/g, (_, p, c) => p + c.toUpperCase());
  return n.length > 40 ? `${n.slice(0, 39).trim()}…` : n;
}
export function placeName(i, a, f) {
  // A name the analyst gives is used as given (trimmed), so the name it then uses in tool calls matches.
  // Candidate ids (C29) are handles for the tools, never part of a name the person sees: "Miri city (OpenStreetMap
  // C29)" → "Miri city". The place still answers to the analyst's own wording (passed to the host as `given`).
  if (i.name && String(i.name).trim()) {
    const n = String(i.name).replace(/\s*\([^()]*\bC\d+\b[^()]*\)/gi, "").replace(/\bC\d+\b:?/gi, "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (n) return n;
  }
  const base = cleanName(a.cand ? a.cand.name || a.cand.type : a.place?.name || a.label);
  if (!base || /^C\d+$/i.test(base)) return null;
  const km2 = M.areaKm2(f);
  const size = km2 >= 0.1 ? U.areaMetric(km2) : null;
  switch (i.shape) {
    case "square": case "circle": case "rectangle": return size ? `${base} ${size}` : base;
    case "buffer": return `${base} corridor`;
    default: return base; // point, feature (the publisher's own outline)
  }
}

const pickD = (d) => ({ scale: d.scale, area_km2: d.area_km2, length_km: d.length_km, extent_km: d.extent_km, countries: d.countries, ...(d.touches_at_edge ? { touches_at_edge: d.touches_at_edge } : {}), offshore: d.offshore, coast_km: d.coast_km, ...(d.parts ? { parts: d.parts } : {}), centre: { lat: round(d.centroid[1], 4), lon: round(d.centroid[0], 4) } });

// The whole summary the analyst reads each turn (the working set, step 5, 19 Dec): the open sites and their screens
// (projectSummary), the one "also kept" line (js/workingset.js alsoKeptLine), what's asked for and waiting, then notes.
// Pure, so a test can build it from 50 kept places and check that only the open ones are described.
export async function analystSummary(ref, { places = [], focus = null, byHand = false, view = null, runs = [], file = null, kept = "", waiting = [], notes = [] } = {}) {
  // The person chose the current site by hand since the last message (a click, a drawing): the conversation before it may
  // have been about another, and nothing in it says they moved (F130; the follow-ups eval, 24 Dec).
  const moved = byHand && places.length > 1 && places.some((p) => p.name === focus) ? `Since their last message the person went to ${focus} on the page, so it's the current site now, whatever the conversation was about before.` : "";
  return [await projectSummary(ref, places, focus, view, runs, file), moved, kept, waiting.length ? ["Asked for and waiting:", ...waiting].join("\n") : "", ...notes].filter(Boolean).join("\n");
}

// Which way a site lies from the current one, worked out here so "the north one" needs no geometry from the analyst
// (invariant 3). Eight points, centre to centre, with no distance (that's for measure, edge to edge). Nothing when
// their boxes meet: for sites that overlap or sit inside each other a direction between centres says little.
function liesFrom(p, current) {
  const [a, b] = [turf.bbox(p.feature), turf.bbox(current.feature)];
  if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) return "";
  const at = (f) => (f.geometry.type === "Point" ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates);
  return `; lies ${G.compass(M.bearing(at(current.feature), at(p.feature)))} of the site in focus`;
}

// One line per place for the conversation agent's project summary. Coordinates stay out.
// runs: one line per screening run (js/outofdate.js runLines), so the analyst knows which are out of date.
export async function projectSummary(ref, places, focus, view = null, runs = [], file = null) {
  const viewLine = view ? `Map view: about ${U.distBoth(Math.round(R.viewKm(view)))} across (${R.scaleForKm(R.viewKm(view))} scale).` : "";
  const runPart = runs.length ? ["Screening runs:", ...runs] : [];
  // A file the person dropped, shown on the map and waiting for them to pick the site from it (use_file_features).
  if (file) runPart.push(`A file is loaded and waiting for the person to pick the site from it (card shown; or use use_file_features if they say which in words): ${JSON.stringify(fileSummary(file))}`);
  if (!places.length) return ["No places yet.", ...runPart, viewLine].filter(Boolean).join("\n");
  const lines = [];
  const current = places.find((p) => p.name === focus);
  for (const p of places) {
    const d = await R.describe(ref, p.feature);
    const how = p.origin?.method === "words" ? `from words "${p.origin.words}" (anchor: ${p.origin.anchor?.name || p.origin.anchor?.place}, ${p.origin.confidence} confidence)` : p.origin?.method === "file" ? fileOriginText(p.origin) : p.origin?.method === "service" ? serviceOriginText(p.origin) : p.origin?.method === "device" ? `from ${deviceOriginText(p.origin)}` : "drawn on the map";
    const role = placeRole(p.origin, p.feature.geometry).role === "search_area" ? "; a search area (the site's outline wasn't found)" : "";
    const edits = p.edits?.length ? `; edited: ${p.edits.slice(-3).map((e) => e.change).join("; ")}` : "";
    lines.push(`- ${p.name}${p.name === focus ? " [in focus]" : ""} (${p.status}): ${R.summaryLine(d, U.forModel(), { withParts: true })}; scale ${p.scale || d.scale}${p.scaleFrom && p.scaleFrom !== "size" ? ` (from ${p.scaleFrom === "you" ? "the person" : p.scaleFrom})` : ""}; ${how}${role}${current && p !== current ? liesFrom(p, current) : ""}${edits}`);
  }
  lines.push(...runPart);
  if (viewLine) lines.push(viewLine);
  return lines.join("\n");
}
