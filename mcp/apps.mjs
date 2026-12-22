// MCP Apps (spike 5 Dec 2026; the real build 6 Dec): a map in the host's conversation, for showing a run and for
// marking a site (drawing it, or dropping its file on the map).
//
// MCP Apps (the extension io.modelcontextprotocol/ui, spec 2026-01-26) lets a tool name a ui:// resource: an HTML page
// the host shows in a sandboxed frame, which talks to the host by JSON-RPC over postMessage and can call this server's
// tools. Tools marked visibility ["app"] are hidden from the model and callable only by the page: those carry the
// geometry, so outlines go between the page and Tobler in code and never through the model (invariant 3).
//
// Offered, never forced (Rob, 6 Dec): the map tools are listed only to a host that said in its initialize that it can
// show MCP Apps (uiOffered), and the host's model is asked to offer a map, not push one. On for every key since Rob's
// go (6 Dec, 14:43), except Tobler's own check keys (MAP_OFF_KEYS, the same as desk.mjs's CHECK_KEYS): the deploy
// check and the grounding check keep reading what they read before, so their results stay comparable. Pure, so Node
// can test it.
import { toolResult, toolError, KEPT_DAYS, archivedWords, archivedNamed } from "./replies.mjs";

export const MAP_KEYS = ["rob"];
export const MAP_FOR_ALL = true;
export const MAP_OFF_KEYS = ["deploy-check", "grounding-check"];
export const mapAllowed = (keyId) => MAP_KEYS.includes(keyId) || (MAP_FOR_ALL && !MAP_OFF_KEYS.includes(keyId));
export const UI_EXTENSION = "io.modelcontextprotocol/ui";
// What a client said about MCP Apps in its initialize: true (it shows our page's type), false (it said nothing of it).
export function uiFromCapabilities(caps) {
  const ui = caps?.extensions?.[UI_EXTENSION];
  return !!ui && (!Array.isArray(ui.mimeTypes) || ui.mimeTypes.includes(APP_MIME));
}
// The server is stateless, so what the client said is carried in the session id it was given and sends back
// (Streamable HTTP's Mcp-Session-Id): "ui1-…" or "ui0-…". No id (a client that doesn't keep sessions): not known, and
// the map tools are listed, since their replies never claim the map is showing.
export const sessionIdFor = (ui) => `ui${ui ? 1 : 0}-${crypto.randomUUID()}`;
export function uiFromSession(id) {
  const m = /^ui([01])-/.exec(String(id || ""));
  return m ? m[1] === "1" : null;
}
export const uiOffered = (keyId, sessionUi) => mapAllowed(keyId) && sessionUi !== false;
// The page's address carries a hash of its contents (5 Dec, 0.4): hosts may cache a ui:// resource, and claude.ai kept
// showing an old page after a deploy. A new page is a new address. mapUri(html) gives it; the tools are built for it.
export const MAP_URI_BASE = "ui://tobler/map";
export const APP_MIME = "text/html;profile=mcp-app";
export async function mapUri(html) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(html));
  return `${MAP_URI_BASE}-${[...new Uint8Array(h)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("")}.html`;
}
const ui = (uri, visibility) => ({ ui: { resourceUri: uri, ...(visibility ? { visibility } : {}) } });

const TOOL_DEFS = (uri) => [
  {
    name: "show_map",
    title: "Show a map",
    description: "Show an interactive map in the conversation: a screen's site and findings (give run_id), or a place on the desk (give place), or every place on the desk (give neither). Only run_id draws findings: a place's map has its outline alone, even after it was screened. The person can pan, tap a finding for its source, and copy or download the map as a picture. Offer it, don't push it: call it when the person asks to see a map or says yes to your offer, not after every screen. The map is a display: quote figures only from screen_place and get_run, never from the map.",
    inputSchema: { type: "object", properties: {
      run_id: { type: "string", description: "The run_id screen_place gave (22 characters)" },
      place: { type: "string", description: "A place's name, as make_place, site_from_file or list_places gave it" },
    } },
    _meta: ui(uri),
  },
  {
    name: "draw_site",
    title: "Draw a site on a map",
    description: "Open a map in the conversation for the person to mark their site: an area, a rectangle, or a point with a buffer they set, which they can adjust before using it; or they can drop the site's boundary file on the map, and Tobler reads it. Offer it when the person has no file and the site can't be found by name, or when they'd like to mark it themselves; don't open it unasked when a name or a file will do. Give near (a candidate id from find_place or a place name) to start the map there. Nothing is made until the person presses \"Use as site\"; the map then tells you the new place's name, size and where it is, and you go on with plan_screen. Never ask the person for coordinates instead.",
    inputSchema: { type: "object", properties: {
      near: { type: "string", description: "Optional: a candidate id (C3) or place name to centre the map on" },
      start: { type: "string", enum: ["area", "rectangle", "point"], description: "Optional: start drawing an area (default), a rectangle, or a point and buffer" },
    } },
    _meta: ui(uri),
  },
  {
    name: "map_layers",
    title: "Map layers (for the map view)",
    description: "For Tobler's map view only: the shapes to draw.",
    inputSchema: { type: "object", properties: { run_id: { type: "string" }, place: { type: "string" } } },
    _meta: ui(uri, ["app"]),
  },
  {
    name: "map_sheet",
    title: "A run's map sheet (for the map view)",
    description: "For Tobler's map view only: the run's printed map sheet, to make a picture of.",
    inputSchema: { type: "object", properties: { run_id: { type: "string" }, kind: { type: "string", enum: ["around", "site"] } }, required: ["run_id"] },
    _meta: ui(uri, ["app"]),
  },
  {
    name: "save_drawn_site",
    title: "Save a drawn site (for the map view)",
    description: "For Tobler's map view only: make a place from what the person drew.",
    inputSchema: { type: "object", properties: {
      polygon: { type: "array", description: "A closed ring of [lon, lat]", items: { type: "array", items: { type: "number" } } },
      point: { type: "array", items: { type: "number" }, description: "[lon, lat]" },
      radius_m: { type: "number" },
      name: { type: "string" },
      shape: { type: "string", enum: ["area", "freehand", "rectangle"] },
    } },
    _meta: ui(uri, ["app"]),
  },
  {
    name: "store_picture",
    title: "Store a map picture (for the map view)",
    description: "For Tobler's map view only: keep a PNG of the map and give back its address.",
    inputSchema: { type: "object", properties: { png_base64: { type: "string" }, title: { type: "string" } }, required: ["png_base64"] },
    _meta: ui(uri, ["app"]),
  },
  {
    name: "view_report",
    title: "Map view diagnostics",
    description: "For Tobler's map view only: what the host allowed, once per map shown.",
    inputSchema: { type: "object", properties: { lines: { type: "array", items: { type: "string" } } } },
    _meta: ui(uri, ["app"]),
  },
];
// The tools, the resource list and the read, all for one page address.
export function appSet(uri) {
  const tools = TOOL_DEFS(uri);
  const resources = [{ uri, name: "tobler-map", title: "Tobler map", description: "Tobler's map: a screen's site and findings, or drawing a site.", mimeType: APP_MIME, _meta: MAP_RESOURCE_META }];
  // Any version of the page's address gets today's page (6 Dec): a host that keeps a snapshot of the tool list
  // (ChatGPT's developer-mode connectors) asks for the address it was given then, and an unanswered address is "Couldn't
  // open". The hash still makes a new page a new address for hosts that cache by address.
  const isMap = (u) => u === uri || /^ui:\/\/tobler\/map(-[0-9a-f]{12})?\.html$/.test(String(u || ""));
  return { uri, tools, resources, read: (u, html) => (isMap(u) ? { contents: [{ uri: u, mimeType: APP_MIME, text: html, _meta: MAP_RESOURCE_META }] } : null) };
}
export const APP_TOOLS = TOOL_DEFS(`${MAP_URI_BASE}.html`); // names and shapes, for tests
export const APP_ONLY = new Set(APP_TOOLS.filter((t) => t._meta.ui.visibility?.length === 1 && t._meta.ui.visibility[0] === "app").map((t) => t.name));

// The page: mcp/app/map.html with MapLibre's script and style and the view's libraries (the MCP Apps SDK and Terra
// Draw, js/vendor/mcp-view.js) inlined, so the frame loads nothing but the basemap.
export function mapHtml(view, { js, css, viewJs }) {
  if (!viewJs) throw new Error("mapHtml needs the view's libraries (js/vendor/mcp-view.js)");
  return view.replace("/*MAPLIBRE_CSS*/", () => css).replace("/*MAPLIBRE_JS*/", () => js).replace("/*VIEW_JS*/", () => viewJs);
}
// What the frame may reach: the basemap's style, tiles, fonts and sprites, all on one host. Clipboard for the picture.
export const MAP_RESOURCE_META = {
  ui: {
    csp: { connectDomains: ["https://tiles.openfreemap.org"], resourceDomains: ["https://tiles.openfreemap.org"] },
    permissions: { clipboardWrite: {} },
    prefersBorder: false,
    // No ui.domain and no openai/* fields (6 Dec): ui.domain's format is each host's own (Claude refused asktobler.com
    // there), and with openai/widgetDomain and openai/widgetCSP added ChatGPT stopped showing the page too. ChatGPT
    // reads the MCP Apps standard; its own fields wait until publishing there needs them.
  },
};
const PNG_MAX = 12e6; // base64 characters: an A3 sheet at 150 dpi is a few MB
const randomId = () => { const b = new Uint8Array(16); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };

// The app tools on a key's desk. deps as deskCall's, plus pictures: { put(id, bytes) } and mcpBase (this server's
// address, for picture links), and log(entry) for the view's report. Returns an MCP tool result, or null if the tool
// isn't one of these.
export async function appCall(name, args, key, deps) {
  const { loadDesk, saveDesk, engine, runs, base } = deps;
  if (name === "show_map") {
    const id = String(args.run_id || "").trim();
    if (id) {
      if (!/^[A-Za-z0-9_-]{22}$/.test(id) || !(await runs.get(id))) return toolError(`No run "${id}": it may have expired (runs are kept ${KEPT_DAYS} days).`);
      return toolResult(`A map of run ${id}'s site and findings was sent to the person's app. You can't see whether their app shows it: some apps don't show interactive maps yet. Don't describe the map or say it's open; offer the report, whose maps everyone can open: ${base}/report?run=${id}. The map is a display: figures come only from the screen's results.`, { mode: "show", run_id: id });
    }
    const desk = await loadDesk();
    const place = String(args.place || "").trim();
    const live = !place || desk.places?.some((p) => p.name.toLowerCase() === place.toLowerCase());
    if (!live && archivedNamed(desk, place)) return toolError(archivedWords(archivedNamed(desk, place).name));
    if (!live) return toolError(`No place called "${place}" (places: ${(desk.places || []).map((p) => p.name).join(", ") || "none"}).`);
    return toolResult(`A map of ${place || `the ${(desk.places || []).length} place(s) on the desk`} was sent to the person's app: outlines only, with no screen's findings (for those, call show_map with the run_id screen_place gave). You can't see whether their app shows it: some apps don't show interactive maps yet. Don't describe the map or say it's open; if they say they can't see it, carry on in words.`, { mode: "show", ...(place ? { place } : {}) });
  }
  if (name === "draw_site") {
    const desk = await loadDesk();
    const out = await engine("draw_view", args, desk, {});
    return toolResult(`A drawing map${out.result.label ? ` centred on ${out.result.label}` : ""} was sent to the person's app. You can't see whether their app shows it: some apps don't show interactive maps yet. Tell them they can draw their site on it and press "Use as site", and that if no map appears they can describe the site or send a boundary file instead. When they press it you'll be told the new place's name, size and where it is. Don't ask them for coordinates.`, { mode: "draw", ...out.result });
  }
  if (name === "map_layers") {
    const id = String(args.run_id || "").trim();
    if (id) {
      const code = /^[A-Za-z0-9_-]{22}$/.test(id) ? await runs.get(id) : null;
      if (!code) return toolError(`No run "${id}".`);
      const out = await engine("map_layers", { run_id: id, base }, { places: [] }, { code });
      return toolResult("Map layers for the view.", out.result);
    }
    const desk = await loadDesk();
    const out = await engine("map_layers", args, desk, {});
    return toolResult("Map layers for the view.", out.result);
  }
  if (name === "map_sheet") {
    const id = String(args.run_id || "").trim();
    const code = /^[A-Za-z0-9_-]{22}$/.test(id) ? await runs.get(id) : null;
    if (!code) return toolError(`No run "${id}".`);
    const out = await engine("map_sheet", { kind: args.kind }, { places: [] }, { code });
    return toolResult("The map sheet for the view.", out.result);
  }
  if (name === "save_drawn_site") {
    const desk = await loadDesk();
    const out = await engine("save_drawn_site", args, desk, {});
    await saveDesk(out.desk || desk);
    return toolResult(`Saved "${out.result.place.name}".`, out.result);
  }
  if (name === "store_picture") {
    const b64 = String(args.png_base64 || "");
    if (!b64 || b64.length > PNG_MAX) return toolError("The picture is missing or too big.");
    let bytes;
    try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return toolError("The picture isn't base64."); }
    if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return toolError("That isn't a PNG.");
    const id = randomId();
    await deps.pictures.put(id, bytes, { key: key.id, title: String(args.title || "").slice(0, 200) });
    return toolResult("Stored.", { url: `${deps.mcpBase}/img/${id}.png`, kept_days: KEPT_DAYS });
  }
  if (name === "view_report") {
    const lines = (Array.isArray(args.lines) ? args.lines : []).slice(0, 80).map((l) => String(l).slice(0, 1500));
    if (deps.log) {
      const at = new Date().toISOString();
      deps.log({ at, visitor: `mcp:${key.id}`, session: `mcp-${key.id}-${at.slice(0, 10)}`, seq: Date.parse(at) % 1e9, page: "mcp",
        body: JSON.stringify({ at, mcp_app: { key: key.id, lines } }) });
    }
    return toolResult("Noted.", { noted: lines.length });
  }
  return null;
}
