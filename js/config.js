// Settings for the agent page.

// The atlas's hosted files (the OpenStreetMap copy; the voice is Tobler's own, below). On a host served by tobler-web (web/, 5 Dec) they
// come through the site's own /hosted/ path: no CORS rule to keep in step, and it opens where data.asktobler.com is
// blocked (fault 19). Everywhere else (github.io, the gate in Node) they come straight from data.asktobler.com.
// asktobler.com moved onto tobler-web on 4 Dec, 23:27 (Rob's go).
// The preview (H6, release design 12 Dec): beta.asktobler.com, served by tobler-web-beta (live since 14 Dec).
export const BETA_HOSTS = ["beta.asktobler.com", "tobler-web-beta.robdunfey.workers.dev"];
export const WEB_HOSTS = ["tobler-web.robdunfey.workers.dev", "asktobler.com", "www.asktobler.com", ...BETA_HOSTS];
// A version's preview address (H6 step 3, 14 Dec): `wrangler versions upload` gives each new version of tobler-web and
// tobler-web-beta its own address (<first 8 of the version id>-tobler-web….workers.dev), checked before it serves
// anyone. The page there is a tobler-web page, so its hosted files and stored runs go through that version's own code.
const VERSION_HOST = /^[0-9a-f]{8}-tobler-web(-beta)?\.robdunfey\.workers\.dev$/;
export const isWebHost = (host) => WEB_HOSTS.includes(host) || VERSION_HOST.test(host);
export const isBetaHost = (host) => BETA_HOSTS.includes(host) || (VERSION_HOST.test(host) && host.includes("-tobler-web-beta."));
export function hostedBase(loc = globalThis.location) {
  return loc && isWebHost(loc.hostname) ? `${loc.origin}/hosted/` : "https://data.asktobler.com/";
}
const HOSTED = hostedBase();
// The voice is Tobler's own (R2 bucket tobler-assets, served only by tobler-web at /hosted/voice/). Off tobler-web's
// hosts (Node: the samples, the gate, MCP; a local check) it comes from asktobler.com's copy, never the atlas's: the
// atlas deleted voice/ from data.asktobler.com on 16 Dec, 20:30. A page on another origin (github.io) reads it
// cross-origin: tobler-web's voice door allows any origin (web/worker.js, VOICE_CORS).
export const OWN_HOSTED = "https://asktobler.com/hosted/";
export function voiceHostedBase(loc = globalThis.location) {
  return loc && isWebHost(loc.hostname) ? `${loc.origin}/hosted/` : OWN_HOSTED;
}

// Which Worker a page talks to, by the host it's served from (H6): the preview's page talks to the preview's API, so
// it gets main's prompts and skills; everything else (asktobler.com, the gate, a local check, github.io) to tobler-api,
// as before.
export const API = "https://tobler-api.robdunfey.workers.dev";
// The old Ordnance Survey map pictures in the desk study's report (V7, 23 Dec 2026): "off", "preview" or "on". They're the
// National Library of Scotland's. Rob's choice, 25 Dec: on everywhere from v5, and the library asked after, knowing the licence
// isn't settled. If it says no, "off" here is all it takes: the report links to the maps instead. Nothing else decides.
export const OLD_MAP_PICTURES = "on";
export const oldMapPictures = (host = globalThis.location?.hostname || "", setting = OLD_MAP_PICTURES) => setting === "on" || (setting === "preview" && (isBetaHost(host) || host === "localhost" || host === "127.0.0.1"));
// Placing a map figure from a PDF or a screenshot (V1, 25 Dec 2026): a trial, "off", "preview" or "on". Rob, 26 Dec: on everywhere
// from v5, still marked "Trial". "off" here takes it away. The page's entry (js/ws/figureentry.js) is the one place that asks.
export const FIGURES = "on";
export const figureTrial = (host = globalThis.location?.hostname || "", setting = FIGURES) => setting === "on" || (setting === "preview" && (isBetaHost(host) || host === "localhost" || host === "127.0.0.1"));
// The card where the AI copies what's printed on a figure (V1, 31 Dec 2026): "off", "preview" or "on". It goes on everywhere only once ten new
// figures have been run (T15; Rob, 30 Dec). js/ws/figurepanel.js is the one place that asks.
export const FIGURE_COPY = "preview";
export const figureCopying = (host = globalThis.location?.hostname || "", setting = FIGURE_COPY) => figureTrial(host, setting);
export const BETA_API = "https://tobler-api-beta.robdunfey.workers.dev";
export function apiFor(loc = globalThis.location) {
  return loc && isBetaHost(loc.hostname) ? BETA_API : API;
}

export const CONFIG = {
  // Tobler's own Cloudflare Worker (worker/): holds the keys, pins the model, limits use per visitor.
  // To switch back to demo 1's Worker: "https://north-sea-geo-demo.robdunfey.workers.dev".
  proxyUrl: apiFor(),
  model: "claude-haiku-5-5",
  // What that model sees of a picture: at most this many pixels a side and this many tokens, one for each 28 × 28 pixel square (Anthropic's vision
  // page, read 29 Dec 2026). They change with the model, so they sit beside it; js/figurecopy.js shrinks a figure to them.
  modelSees: { side: 2576, tokens: 4784, patch: 28 },
  maxTokens: 8000,
  // Screening runs get more room: Haiku thinks before it writes, and on busy sites the thinking used most of 8,000
  // tokens before the write-up ended (Kelso, 20 Nov). The cap costs nothing unless used. The Worker allows up to this.
  screenMaxTokens: 16000,
  // How long one model call may take before it's given up (cold-eyes review, 10 Dec: a stalled call hung the screen).
  // Haiku's longest judgement is about 2 minutes at the 16,000-token cap; a screen past this ends as the checks alone.
  modelTimeoutMs: 180000,
  maxRounds: 10,
  // The workspace analyst: a screening asks for many datasets, so it gets more rounds per turn.
  workspaceRounds: 14,
  // The hosted copy of OpenStreetMap (js/osmsnapshot.js; built by the atlas since 25 Nov, Tobler's own workflow retired): the folder
  // holding <market>.json manifests, ending in /. Empty: off, and every OpenStreetMap check goes to Overpass.
  // Markets are tried in order; each manifest's outline says what it covers. nl published by the atlas 27 Nov.
  // us (H2, 14 Dec): the atlas's copy holds some states only (Texas, California, New York, Washington, Maine on 13 Dec);
  // its outline says which, and a site outside it goes to Overpass as before.
  osmSnapshotBase: `${HOSTED}osm/`,
  osmSnapshotMarkets: ["uk", "nl", "au", "us"],
  // Pinned snapshots of the atlas's hosted copies (invariant 15, phase 3; js/pins.js): files/<id>/<date>/index.json and
  // tiles, never overwritten. Through tobler-web's /hosted/ on its hosts, as the OpenStreetMap copy.
  filesBase: `${HOSTED}files/`,
  // The briefing's voice (Kokoro-82M, 8-bit, Apache 2.0): one folder per version, whose files never change, checked
  // against the hashes in js/voicefiles.js. Tobler's own copy (R2 bucket tobler-assets) everywhere since 16 Dec: the
  // page's own origin on tobler-web's hosts, asktobler.com's elsewhere (voiceHostedBase, above). Empty: no voice.
  voiceBase: `${voiceHostedBase()}voice/kokoro-82m-v1.0/`,
  voices: { lily: { id: "bf_lily", name: "Lily" }, daniel: { id: "bm_daniel", name: "Daniel" } },
  // Fetch the voice model in the background once the workspace has settled (3 Dec), on a desktop, so the first
  // briefing doesn't wait for 93 MB. false: it downloads on the report page, as before.
  prefetchVoice: true,
  // The voice by choice (Rob, 4 Dec): briefings play silent with captions, and the spoken version is made only when the
  // person asks for the presenter (Add the presenter's voice), since it's a slow start. No prefetch, no voicing behind the report. false: the
  // 3 Dec behaviour (a desktop fetches and voices ahead). A browser check can ask for that with tobler.voice-auto = 1.
  voiceByChoice: true,
};
