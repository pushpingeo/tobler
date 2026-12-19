// A site from a map or feature service: the panel, its own small map, sign-in, and using what was picked.
// The panel's small map is MapLibre, called directly here (listed in docs/decisions.md, "Step 5" under work package R).
import { latinLabels } from "../basemaplabels.js";
import * as turf from "../vendor/turf.js";
import * as SV from "../servicesite.js";
import { createSignIn } from "../arcgisauth.js";
import { CONFIG } from "../config.js";
import * as U from "../units.js";
import { readFiles, placesFromFile } from "../fileimport.js";
import { setupFileDrop } from "../filedrop.js";
import { W, $ } from "./state.js";
import { BASEMAP, mapView } from "./map.js";
import { host } from "./host.js";
import { fileGeodesy, openSiteFile, showFileCard } from "./sitefile.js";
import { el, note, sessionLog } from "./chat.js";
import { expandSheet } from "./sheet.js";
import * as M from "../measure.js";
import { roomFor } from "./projects.js";

// ---- a site from a map or feature service (26 Nov; claude/site-from-service-spec.md) -----------------------------
// The person pastes an ArcGIS REST address. It doesn't go to the analyst: a panel opens with the service drawn in it,
// they click the feature(s) that are their site, and the outline comes in through the file pipeline (the datum chosen
// from the registry, not trusted to the server). The service isn't kept. Requests go straight from this page to the
// service, with the browser's own login if it needs one, or a token kept only in this closure.
let svcOpen = null;
const svcEl = (sel) => $("svc-panel").querySelector(sel);
const SVC_NAME_KEYS = [/^name$/i, /^site_?name$/i, /^title$/i, /^label$/i, /name/i, /^ref(erence)?$/i];
const svcLabel = (a, layer, id) => { const k = Object.keys(a || {}).find((x) => SVC_NAME_KEYS.some((re) => re.test(x)) && a[x] != null && String(a[x]).trim() && String(a[x]).length <= 80); return k ? String(a[k]).trim() : `${layer.name} ${id ?? ""}`.trim(); };
export async function openServicePanel(svc) {
  closeServicePanel();
  const panel = $("svc-panel");
  const state = { token: svc.token || null, credentialed: false, secured: false, proxy: svc.viaProxy ? CONFIG.proxyUrl : null,
    // Sign in with ArcGIS, for ArcGIS Online's own servers only (js/arcgisauth.js decides; nothing else gets the token).
    getToken: SV.isOnline(svc.url) && !svc.viaProxy ? (u) => arcgisSignIn.tokenFor(u) : null };
  const S = { svc, state, info: null, layer: null, picked: new Map(), buffer: null, map: null, shown: null };
  svcOpen = S;
  panel.hidden = false;
  svcEl(".svc-title").textContent = `${svc.host} · ${svc.url.split("/rest/services/")[1] || svc.url}${svc.token ? " (the token in the address is used here, not kept)" : ""}`;
  svcEl(".svc-signin").hidden = true; svcEl(".svc-layers").hidden = true; svcEl(".svc-picked").hidden = true;
  svcEl('[data-op="svc-use"]').disabled = true;
  const status = (t) => { svcEl(".svc-status").textContent = t; };
  status("Reading the service…");
  const view = mapView();
  // The same background as the main map; a plain one if that can't be reached (as the main map falls back).
  const plain = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef2f1" } }] };
  S.map = new maplibregl.Map({ container: "svc-map", style: W.fellBack ? plain : undefined, center: [view.center.lng, view.center.lat], zoom: Math.max(view.zoom, 2), attributionControl: false,
    // The browser's own login, or the token, on the service's tiles; nothing for anyone else's.
    transformRequest: (url) => (!url.startsWith(svc.base) ? undefined
      : state.proxy ? { url: SV.proxied(state.proxy, url), credentials: "omit" }
      : { url: state.token && !/[?&]token=/.test(url) ? `${url}&token=${encodeURIComponent(state.token)}` : url, credentials: state.credentialed ? "include" : "omit" }) });
  if (!W.fellBack) S.map.setStyle(BASEMAP, latinLabels); // the main map's labels, Latin only (js/basemaplabels.js)
  S.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  let styled = false;
  const ready = new Promise((ok) => S.map.once("style.load", () => { styled = true; ok(); }));
  S.map.on("error", (e) => { if (!styled && /style|fetch|Failed|NetworkError/i.test(String(e?.error?.message || ""))) { styled = true; S.map.setStyle(plain); S.map.once("style.load", () => ready.then(() => {})); } });
  const loaded = Promise.race([ready, new Promise((ok) => S.map.once("styledata", () => setTimeout(ok, 50)))]).then(() => new Promise((ok) => (S.map.isStyleLoaded() ? ok() : S.map.once("style.load", ok))));
  try {
    S.info = await SV.describeService(svc, state);
  } catch (e) { if (svcOpen === S) showSignIn(S, e); return; }
  await loaded;
  if (svcOpen !== S) return;
  const via = state.signedIn && arcgisSignIn.who() ? ` Opened with your ArcGIS sign-in (${arcgisSignIn.who().username || "signed in"}).` : "";
  status(`${S.info.name}: ${S.info.layers.length === 1 ? "one layer" : `${S.info.layers.length} layers`}. Click a feature to pick it; click again to drop it.${via}`);
  for (const id of ["svc-pick-fill", "svc-pick-line"]) if (S.map.getLayer(id)) S.map.removeLayer(id);
  S.map.addSource("svc-pick", { type: "geojson", data: turf.featureCollection([]) });
  S.map.addSource("svc-feat", { type: "geojson", data: turf.featureCollection([]) });
  S.map.addLayer({ id: "svc-feat-fill", type: "fill", source: "svc-feat", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#0b6e8a", "fill-opacity": 0.12 } });
  S.map.addLayer({ id: "svc-feat-line", type: "line", source: "svc-feat", paint: { "line-color": "#0b6e8a", "line-width": 1.2 } });
  S.map.addLayer({ id: "svc-feat-pt", type: "circle", source: "svc-feat", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 4, "circle-color": "#0b6e8a" } });
  S.map.addLayer({ id: "svc-pick-fill", type: "fill", source: "svc-pick", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#e4572e", "fill-opacity": 0.3 } });
  S.map.addLayer({ id: "svc-pick-line", type: "line", source: "svc-pick", paint: { "line-color": "#e4572e", "line-width": 2.5 } });
  S.map.addLayer({ id: "svc-pick-pt", type: "circle", source: "svc-pick", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 6, "circle-color": "#e4572e", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
  const layers = svcEl(".svc-layers");
  layers.replaceChildren();
  if (S.info.layers.length > 1) {
    layers.hidden = false;
    for (const l of S.info.layers) { const b = el("button", `${l.name} (${l.geometry}s)`); b.type = "button"; b.dataset.layer = l.id; b.addEventListener("click", () => setServiceLayer(S, l)); layers.append(b); }
  }
  setServiceLayer(S, S.info.layers.find((l) => l.geometry === "polygon") || S.info.layers[0]);
  S.map.on("moveend", () => drawServiceLayer(S));
  S.map.on("click", (e) => pickServiceFeature(S, e));
}
function setServiceLayer(S, layer) {
  if (S.layer && S.layer !== layer && S.picked.size) { S.picked.clear(); paintServicePicks(S); svcEl(".svc-status").textContent = `Switched to ${layer.name}: picks from the other layer were dropped (pick from one layer at a time).`; }
  S.layer = layer;
  svcEl(".svc-layers").querySelectorAll("button").forEach((b) => b.classList.toggle("on", +b.dataset.layer === layer.id));
  if (S.map.getLayer("svc-img")) S.map.removeLayer("svc-img");
  if (S.map.getSource("svc-img")) S.map.removeSource("svc-img");
  // A map service draws itself, reprojected to Web Mercator by the server; a feature service's features in view are drawn here.
  if (S.svc.kind === "MapServer") {
    S.map.addSource("svc-img", { type: "raster", tileSize: 512, tiles: [`${S.svc.base}/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&dpi=96&format=png32&transparent=true&f=image&layers=show:${layer.id}`] });
    S.map.addLayer({ id: "svc-img", type: "raster", source: "svc-img" }, "svc-feat-fill");
    S.map.getSource("svc-feat").setData(turf.featureCollection([]));
  } else drawServiceLayer(S);
}
let svcDrawSeq = 0;
async function drawServiceLayer(S) {
  if (svcOpen !== S || S.svc.kind !== "FeatureServer" || !S.layer) return;
  const b = S.map.getBounds();
  const seq = ++svcDrawSeq;
  try {
    const got = await SV.featuresInBox(S.svc, S.layer, [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((v) => Math.round(v * 1e5) / 1e5), S.state);
    if (seq !== svcDrawSeq || svcOpen !== S) return;
    S.map.getSource("svc-feat").setData(turf.featureCollection(got.features));
    if (got.capped) svcEl(".svc-status").textContent = "Only some features are drawn at this zoom; zoom in to see them all. Clicking still finds any feature.";
  } catch (e) { if (svcOpen === S) svcEl(".svc-status").textContent = `The features couldn't be drawn: ${e.message}`; }
}
async function pickServiceFeature(S, e) {
  if (!S.layer) return;
  const mpp = 40075016.686 * Math.cos(e.lngLat.lat * Math.PI / 180) / (512 * 2 ** S.map.getZoom());
  svcEl(".svc-status").textContent = "Looking at what's there…";
  let got;
  try { got = await SV.featuresAt(S.svc, S.layer, [e.lngLat.lng, e.lngLat.lat], 6 * mpp, S.state); }
  catch (err) { svcEl(".svc-status").textContent = `That didn't work: ${err.message}`; return; }
  if (!got.features.length) { svcEl(".svc-status").textContent = `Nothing on ${S.layer.name} there. Zoom in and click on a feature.`; return; }
  // The smallest feature under the click (a parcel inside a bigger zone).
  const f = got.features[0];
  const key = `${S.layer.id}:${f.id}`;
  if (S.picked.has(key)) S.picked.delete(key);
  else S.picked.set(key, { layer: S.layer, id: f.id, attributes: f.attributes, esri: f.geometry, wkid: got.wkid, label: svcLabel(f.attributes, S.layer, f.id), kind: f.geometry.rings ? "polygon" : f.geometry.paths ? "line" : "point" });
  await paintServicePicks(S);
}
async function paintServicePicks(S) {
  const picks = [...S.picked.values()];
  const box = svcEl(".svc-picked");
  box.hidden = !picks.length;
  svcEl(".svc-list").textContent = picks.length ? `Picked: ${picks.map((p) => p.label).join("; ")}.` : "";
  const thin = picks.some((p) => p.kind !== "polygon");
  svcEl(".svc-buffer").hidden = !thin;
  svcEl(".svc-buffer").querySelectorAll("[data-b]").forEach((b) => b.classList.toggle("on", +b.dataset.b === S.buffer));
  svcEl('[data-op="svc-use"]').disabled = !picks.length || (thin && !S.buffer);
  svcEl('[data-op="svc-use"]').textContent = picks.length > 1 ? `Bring in ${picks.length} features as the site` : "Bring in as the site";
  svcEl(".svc-status").textContent = picks.length ? "Click more to add them, or bring them in." : "Click a feature to pick it.";
  // Drawn from the server's WGS84 copy: for the highlight only.
  try {
    const shown = picks.length ? await SV.featuresWgs84(S.svc, S.layer, picks.map((p) => p.id), S.state) : [];
    if (svcOpen === S) S.map.getSource("svc-pick").setData(turf.featureCollection(shown.map((f) => ({ type: "Feature", properties: {}, geometry: f.geometry }))));
  } catch { /* the highlight is a nicety */ }
}
function showSignIn(S, err) {
  svcEl(".svc-status").textContent = "";
  const box = svcEl(".svc-signin");
  box.hidden = false;
  // A service that doesn't let web pages read it: Tobler's server can, if it's public, and only if the person says so
  // (the address then goes to Tobler's server; no login or token ever does).
  const via = svcEl('[data-op="svc-proxy"]');
  via.hidden = !(err.blocked && CONFIG.proxyUrl && !S.svc.token && !S.svc.viaProxy);
  // ArcGIS Online: Sign in with ArcGIS first; a token and a file are folded under "Other ways in".
  const online = SV.isOnline(S.svc.url) && !S.svc.viaProxy;
  svcEl(".svc-arcgis").hidden = !online;
  svcEl(".svc-other").open = !online || !!S.svc.token;
  if (online) {
    let org = "";
    try { org = localStorage.getItem(ORG_KEY) || ""; } catch { /* no storage */ }
    if (!svcEl(".svc-org").value) svcEl(".svc-org").value = org;
    renderArcgisWho();
  }
  svcEl(".svc-why").textContent = !err.needsSignIn ? err.message
    : online ? (err.refused ? `${err.message} Sign in as someone it's shared with, or check the address.` : `${err.message} Sign in with your ArcGIS account. If your organisation has its own sign-in page (a company login), give its ArcGIS address first.`)
    : `${err.message} If it's on your organisation's network, it should use your login when you're signed in to its portal; otherwise use a token below. (Sign in with ArcGIS covers ArcGIS Online only for now, not an organisation's own ArcGIS Enterprise.)`;
}
// Sign in with ArcGIS (js/arcgisauth.js): one sign-in for the page, in memory only; a reload forgets it. The
// organisation's address (not a secret) is remembered in this browser, so a company sign-in is one press next time.
let arcgisSignIn;
const ORG_KEY = "tobler.arcgisOrg";
function renderArcgisWho(note) {
  const w = arcgisSignIn.who();
  const line = svcEl(".svc-who");
  line.replaceChildren();
  if (note) line.append(note);
  else if (w) {
    line.append(`Signed in to ${w.org || new URL(w.portal).host} as ${w.username || "you"}. `);
    const out = el("button", "Sign out"); out.type = "button"; out.className = "link";
    out.addEventListener("click", () => { arcgisSignIn.signOut(); if (svcOpen) openServicePanel({ ...svcOpen.svc }); });
    line.append(out);
  }
  svcEl('[data-op="svc-arcgis"]').textContent = arcgisSignIn.waiting() ? "Waiting for the sign-in window…" : w ? "Sign in again" : "Sign in with ArcGIS";
}
function closeServicePanel() {
  const S = svcOpen;
  svcOpen = null;
  if (S) { S.state.token = null; try { S.map?.remove(); } catch { /* already gone */ } }
  $("svc-panel").hidden = true;
  svcEl(".svc-token-in").value = "";
}
async function useServicePicks() {
  const S = svcOpen;
  if (!S || W.busy) return;
  const picks = [...S.picked.values()];
  if (!picks.length) return;
  const btn = svcEl('[data-op="svc-use"]');
  btn.disabled = true;
  svcEl(".svc-status").textContent = "Bringing it in…";
  const meta = { url: S.svc.url, host: S.svc.host, kind: S.svc.kind, layer: S.layer.name, layerId: S.layer.id, ids: picks.map((p) => p.id), at: new Date().toISOString(),
    wkid: picks[0].wkid || S.layer.wkid || null, secured: !!S.state.secured, licence: "unknown", ...(S.state.proxy ? { via: "Tobler's server, because the service doesn't let web pages read it" } : {}) };
  // The service's own coordinates through the file pipeline; if Tobler can't convert them, the server's WGS84 copy.
  const asGeo = picks.map((p) => ({ attributes: { ...p.attributes, _label: p.label }, geojson: SV.esriToGeoJSON(p.esri) })).filter((p) => p.geojson);
  let file = null;
  try { file = await readFiles([SV.asFile(S.layer, asGeo, meta.wkid, S.layer.name)], { geodesy: fileGeodesy, grids: host.grids || null }); } catch { file = null; }
  if (!file?.features?.length) {
    try {
      const w = await SV.featuresWgs84(S.svc, S.layer, meta.ids, S.state);
      file = await readFiles([SV.asFile(S.layer, w.map((f) => ({ attributes: f.attributes, geojson: f.geometry })), 4326, S.layer.name)], {});
      meta.serverConverted = true;
    } catch (e) { svcEl(".svc-status").textContent = `It couldn't be brought in: ${e.message}`; btn.disabled = false; return; }
  }
  file.name = `${S.layer.name} (from the service)`;
  for (const f of file.features) f.label = f.props?._label || f.label;
  file.service = meta;
  closeServicePanel();
  // A datum that needs a judgement goes to the usual file card, where the analyst asks.
  if (file.layers.some((l) => l.crs.pending)) { showFileCard(file, [...file.skipped, ...file.notes]); return; }
  let built;
  try { built = placesFromFile(file, { fids: "all", combine: "parts", buffer_m: picks.some((p) => p.kind !== "polygon") ? S.buffer : null }); }
  catch (e) { note(`That couldn't become a site: ${e.message}`); return; }
  if (!roomFor(built.length)) return; // the signed-out cap (H28): the card says why; nothing is made
  const made = built.map((b) => host.addPlace({ ...b, origin: SV.serviceOrigin(b.origin, meta), status: "accepted" }));
  const p = made[0];
  const reply = el("div", null, "msg analyst");
  reply.append(el("p", `Site set from ${meta.secured ? "your organisation's service" : S.svc.host}, layer ${meta.layer}: ${p.name} (${/Polygon/.test(p.feature.geometry.type) ? U.area(M.areaKm2(p.feature)) : "a point"}${picks.length > 1 ? `, ${picks.length} features joined` : ""}${p.origin.buffer_m ? `, ${p.origin.buffer_m} m round ${picks.length > 1 ? "them" : "it"}` : ""}). Coordinates: ${p.origin.crs?.how || "as given"}${meta.serverConverted ? "; converted to WGS 84 by the service itself, because Tobler couldn't convert its own coordinates: check the outline against the map" : ""}. The service isn't kept. Ask me to screen it when you're ready.`));
  $("conversation").append(reply);
  expandSheet();
  reply.scrollIntoView({ block: "end", behavior: "smooth" });
  sessionLog.push({ at: new Date().toISOString(), user: "[picked a site from a service]", events: [{ service_site: { layer: meta.secured ? "[secured]" : meta.layer, features: picks.length, wkid: meta.wkid, secured: meta.secured, server_converted: !!meta.serverConverted } }], reply: "[site set from a service]" });
}

export function initServicePanel() {
  arcgisSignIn = createSignIn();
  arcgisSignIn.onChange(() => { if (svcOpen) renderArcgisWho(); });
  svcEl('[data-op="svc-arcgis"]').addEventListener("click", () => {
    const S = svcOpen;
    if (!S) return;
    const org = svcEl(".svc-org").value.trim();
    // Straight from the click, so the window isn't blocked.
    const going = arcgisSignIn.begin(org);
    renderArcgisWho("Sign in in the window that opened. It closes itself when you're done.");
    svcEl('[data-op="svc-arcgis"]').textContent = "Waiting for the sign-in window…";
    going.then(() => {
      try { if (org) localStorage.setItem(ORG_KEY, org); else localStorage.removeItem(ORG_KEY); } catch { /* no storage */ }
      sessionLog.push({ at: new Date().toISOString(), user: "[signed in with ArcGIS]", events: [{ arcgis_sign_in: "ok" }], reply: "[signed in]" });
      if (svcOpen === S) openServicePanel({ ...S.svc });
    }, (e) => {
      sessionLog.push({ at: new Date().toISOString(), user: "[signed in with ArcGIS]", events: [{ arcgis_sign_in: e.cancelled ? "cancelled" : "failed" }], reply: "[not signed in]" });
      if (svcOpen === S) renderArcgisWho(e.message);
    });
  });
  document.querySelectorAll('#svc-panel [data-op="svc-close"]').forEach((b) => b.addEventListener("click", () => closeServicePanel()));
  svcEl('[data-op="svc-use"]').addEventListener("click", () => useServicePicks());
  svcEl(".svc-buffer").querySelectorAll("[data-b]").forEach((b) => b.addEventListener("click", () => { if (svcOpen) { svcOpen.buffer = +b.dataset.b; paintServicePicks(svcOpen); } }));
  svcEl('[data-op="svc-token"]').addEventListener("click", () => {
    const S = svcOpen; const t = svcEl(".svc-token-in").value.trim();
    if (!S || !t) return;
    svcEl(".svc-token-in").value = "";
    const svc = { ...S.svc, token: t };
    openServicePanel(svc);
  });
  svcEl('[data-op="svc-file"]').addEventListener("click", () => { closeServicePanel(); $("site-file").click(); });
  svcEl('[data-op="svc-proxy"]').addEventListener("click", () => { const S = svcOpen; if (S) openServicePanel({ ...S.svc, token: null, viaProxy: true }); });
  setupFileDrop({ overlay: $("drop-overlay"), input: $("site-file"), onFiles: openSiteFile, onError: (e) => note(`The files couldn't be read: ${e.message || e}`) });
  document.querySelector('.tools [data-action="file"]').addEventListener("click", () => $("site-file").click());
}
