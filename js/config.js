// Settings for the agent page.

// The atlas's hosted files (the OpenStreetMap copy, the voice model). On a host served by tobler-web (web/, 5 Dec) they
// come through the site's own /hosted/ path: no CORS rule to keep in step, and it opens where data.asktobler.com is
// blocked (fault 19). Everywhere else (github.io, the gate in Node) they come straight from data.asktobler.com.
// asktobler.com moved onto tobler-web on 4 Dec, 23:27 (Rob's go).
export const WEB_HOSTS = ["tobler-web.robdunfey.workers.dev", "asktobler.com", "www.asktobler.com"];
export function hostedBase(loc = globalThis.location) {
  return loc && WEB_HOSTS.includes(loc.hostname) ? `${loc.origin}/hosted/` : "https://data.asktobler.com/";
}
const HOSTED = hostedBase();

export const CONFIG = {
  // Tobler's own Cloudflare Worker (worker/): holds the keys, pins the model, limits use per visitor.
  // To switch back to demo 1's Worker: "https://north-sea-geo-demo.robdunfey.workers.dev".
  proxyUrl: "https://tobler-api.robdunfey.workers.dev",
  model: "claude-haiku-5-5",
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
  // The briefing's voice (Kokoro-82M, 8-bit, Apache 2.0), hosted by the atlas on 2 Dec night: one folder per version,
  // whose files never change, with a manifest of sizes and SHA-256. Empty: no voice, and briefings play silent.
  voiceBase: `${HOSTED}voice/kokoro-82m-v1.0/`,
  voices: { lily: { id: "bf_lily", name: "Lily" }, daniel: { id: "bm_daniel", name: "Daniel" } },
  // Fetch the voice model in the background once the workspace has settled (3 Dec), on a desktop, so the first
  // briefing doesn't wait for 93 MB. false: it downloads on the report page, as before.
  prefetchVoice: true,
  // The voice by choice (Rob, 4 Dec): briefings play silent with captions, and the spoken version is made only when the
  // person asks for the presenter (Add the presenter's voice), since it's a slow start. No prefetch, no voicing behind the report. false: the
  // 3 Dec behaviour (a desktop fetches and voices ahead). A browser check can ask for that with tobler.voice-auto = 1.
  voiceByChoice: true,
};
