// Tobler's own reader for a publisher's service (invariant 15, phase 2; claude/publisher-reader-design-2026-12-16.md).
// From a kept record (catalogue/kept.json, js/kept.js), it asks the publisher's ArcGIS REST, WFS, OGC API Features or
// WMS GetFeatureInfo service for the features in a box, the way the atlas's fetch_features does, and answers in the
// same shape: native mode gives the stored CRS's coordinates untransformed, for js/nativefeatures.js readLayer to take
// to WGS 84 (invariant 1); WGS 84 mode gives the server's own conversion, and says so. So everything after the read
// (the operation, the tolerance, the close-in re-ask, completeness) is unchanged whichever route read the layer.
//
// Only js/nativefeatures.js imports this (invariant 14: one owner for fetched layers). It holds no datum parameters and
// picks no transformation; it measures nothing. The network only through the fetch function passed in. No DOM.

export const ARCGIS_WAIT_MS = 25000; // per request, as the atlas (Natural England's priority habitats can take 20 s)
export const WFS_WAIT_MS = 15000;    // one wait per WFS read
export const MAX_PAGES = 25;         // pages read where a layer's page is smaller than the limit
export const MAX_LIMIT = 500;
export const PAGE_BUDGET_MS = 45000; // all the further pages of one read together
const CRS84 = "urn:ogc:def:crs:OGC:1.3:CRS84";
const NAMEY = /name|title|label|number|ref|road|route|site|project|plant|mine|facility|nom|nombre|naam/i;
import { esriToGeoJSON } from "./esrijson.js";
import { sha256Hex } from "./hashes.js";
export { esriToGeoJSON };
export const READS = ["arcgis-featureserver", "arcgis-mapserver", "wfs", "ogc-api-features", "wms-feature-info", "tiles"];
// A pinned copy of one of the atlas's hosted layers (invariant 15, phase 3; claude/hosted-copies-pin-design-2026-12-16.md):
// a dated snapshot, files/<id>/<date>/index.json plus gzipped GeoJSON tiles, each tile's SHA-256 in the index and the
// index's own SHA-256 in catalogue/pins.json. Read the way the atlas's fetch_features reads its hosted files (its
// fileFeatures): the tiles touching the box, in the index's order, at most 40 (300 with a name search), 12 at a time,
// stopping early once four times the limit is in hand; each feature kept if its own box touches the area and, with a
// name search, a text property holds the words. So the answer is the atlas's, feature for feature, from bytes Tobler
// has pinned. A hash that doesn't match is a failed read ("not checked", with why), never a silent other version.
export const TILES_MAX = 40;
export const TILES_MAX_TEXT = 300;
export const TILES_BATCH = 12;
export const TILES_WAIT_MS = 20000;

// ---- small pieces, as the atlas has them (its tests' cases are in test/publisherread.test.mjs) -----------------------
const WEB_MERCATOR_IDS = new Set([3857, 3785, 900913, 102100, 102113]);
export function epsgOf(code) {
  const n = Number(code);
  if (!Number.isInteger(n)) return null;
  if (WEB_MERCATOR_IDS.has(n)) return "EPSG:3857";
  return n >= 1024 && n <= 32767 ? `EPSG:${n}` : null;
}
export function crsCode(s) {
  if (!s) return null;
  const t = String(s).trim();
  if (/CRS:?84\b/i.test(t)) return "EPSG:4326";
  const m = t.match(/EPSG(?::+|\/\d+\/)(\d+)\s*$/i) || t.match(/^(\d+)$/);
  return m ? epsgOf(m[1]) : null;
}
const accepted = (code, accept) => !accept || (code && accept.has(code));
const notAccepted = (code, accept, esriId) => (accepted(code, accept) ? null
  : code ? `stored in ${code}, not one Tobler reads` : `stored in a CRS with no EPSG code (${esriId ? `Esri ${esriId}` : "WKT only"})`);
export const acceptSet = (list) => (list == null ? null : new Set(list.map((x) => (typeof x === "number" ? epsgOf(x) : crsCode(x))).filter(Boolean)));

// An answer in a geographic CRS's EPSG axis order (north, east), judged against the WGS 84 box asked for.
export function looksNorthEast(features, box) {
  const pts = [];
  const first = (c) => (Array.isArray(c) && typeof c[0] === "number" ? c : Array.isArray(c) ? first(c[0]) : null);
  for (const f of features.slice(0, 20)) { const p = first(f?.geometry?.coordinates); if (p) pts.push(p); }
  if (!pts.length || pts.some((p) => Math.abs(p[0]) > 180.0001 || Math.abs(p[1]) > 180.0001)) return false;
  const fits = (p, a, b) => p[a] >= box[0] - 1 && p[a] <= box[2] + 1 && p[b] >= box[1] - 1 && p[b] <= box[3] + 1;
  return pts.filter((p) => fits(p, 1, 0)).length > pts.filter((p) => fits(p, 0, 1)).length;
}
export function swapAxes(g) {
  if (!g) return g;
  const sw = (c) => (typeof c[0] === "number" ? [c[1], c[0], ...c.slice(2)] : c.map(sw));
  if (g.type === "GeometryCollection") return { ...g, geometries: g.geometries.map(swapAxes) };
  return { ...g, coordinates: sw(g.coordinates) };
}
export function notDegrees(features) {
  let bad = false;
  const walk = (c) => { if (bad || !Array.isArray(c)) return; if (typeof c[0] === "number") { if (Math.abs(c[0]) > 180.0001 || Math.abs(c[1]) > 90.0001) bad = true; } else c.forEach(walk); };
  for (const f of features.slice(0, 20)) walk(f?.geometry?.coordinates);
  return bad;
}
const sep = (u) => (u.includes("?") ? "&" : "?");
const sqlText = (s) => String(s).replace(/'/g, "''").toUpperCase().slice(0, 80);
// Properties as the atlas passes them on: the first 40, strings cut at 300 characters.
const cutProps = (p) => Object.fromEntries(Object.entries(p || {}).slice(0, 40).map(([k, v]) => [k, typeof v === "string" && v.length > 300 ? `${v.slice(0, 300)}…` : v]));
const hasText = (f, t) => Object.values(f.properties || {}).some((x) => typeof x === "string" && x.toLowerCase().includes(t));

// ---- the reader ---------------------------------------------------------------------------------------------------
// createPublisherReader({ fetchFn, headers }) → { read(kept, args, opts) }. Descriptions (an ArcGIS layer's, an OGC
// collection's) are read once per reader, i.e. once per page session or MCP process.
//   kept: the layer's kept record ({ service: { protocol, url, layer, query?, format?, feature_info? }, stored_crs }).
//   args: { id, bbox: [w, s, e, n] (WGS 84), limit, text?, include_geometry? }.
//   opts: { native: { accept: [EPSG codes], tol } | false, wfsVersion: "1.0.0" (a WFS that answers only 1.0.0:
//          catalogue/readers.json's hosts) }.
// Throws Error("Couldn't read the publisher's service: …") when nothing could be read, as fetch_features throws.
export function createPublisherReader({ fetchFn = globalThis.fetch, headers = {} } = {}) {
  const described = new Map();
  // One more try after a dropped connection ("fetch failed", a reset): seen twice in the first shadow (16 Dec), each
  // then answering at once. A timeout or an HTTP error isn't retried: the server answered, or is slow.
  // A page on https can't read an http address (mixed content), so there it's asked over https, which most publishers
  // answer too (F114: a layer found in a session keeps the atlas's address; kept.json's are https already). Node asks as
  // given: an http-only publisher still answers MCP and the gate. The record keeps the publisher's own address.
  const reach = (url) => (globalThis.location?.protocol === "https:" ? url.replace(/^http:\/\//i, "https://") : url);
  const get = async (asked, ms) => {
    const url = reach(asked);
    const once = () => fetchFn(url, { headers, signal: AbortSignal.timeout(ms) });
    const late = (e) => e?.name === "TimeoutError" || e?.name === "AbortError";
    try {
      try { return await once(); }
      catch (e) {
        if (late(e) || !/fetch failed|ECONNRESET|socket|network/i.test(`${e?.message} ${e?.cause?.code || ""}`)) throw e;
        return await once();
      }
    } catch (e) {
      if (url === asked || late(e)) throw e;
      throw new Error(`its address is http, which a web page can't read, and it didn't answer over https (${e?.message || e})`);
    }
  };
  const describe = (url) => {
    if (!described.has(url)) {
      const p = (async () => { const r = await get(url, 10000); if (!r.ok) throw new Error(`its description answered HTTP ${r.status}`); return r.json(); })();
      p.catch(() => described.delete(url));
      described.set(url, p);
    }
    return described.get(url);
  };

  async function read(kept, args, { native = false, wfsVersion = null } = {}) {
    const svc = kept?.service;
    if (!svc?.url || !READS.includes(svc.protocol)) throw new Error(`Couldn't read the publisher's service: ${svc?.protocol || "no service"} isn't one Tobler's reader opens.`);
    if (!Array.isArray(args?.bbox) || args.bbox.length !== 4) throw new Error("Couldn't read the publisher's service: give a bbox [west, south, east, north].");
    const v = args.bbox.map(Number);
    const limit = Math.min(args.limit || 100, MAX_LIMIT);
    const ctx = { svc, kept, args, v, limit, wfsVersion };
    if (!native) return once(ctx, false);
    const nat = { accept: acceptSet(native.accept), tol: native.tol ?? null };
    if (nat.tol != null && !(typeof nat.tol === "number" && nat.tol > 0 && isFinite(nat.tol))) throw new Error("native tolerance must be a positive number, in the stored CRS's units");
    // Native first; only if it can't be read that way, WGS 84 as the server converts it, and the answer says so.
    try { return await once(ctx, nat); }
    catch (err) {
      const why = String(err.message || err).replace(/^Couldn't read the publisher's service: /, "");
      let wgs;
      // Both ways failed: say why for each, so a native failure isn't hidden behind the WGS 84 one.
      try { wgs = await once(ctx, false); }
      catch (e2) { const m = String(e2.message || e2); throw new Error(m.endsWith(why) ? m : `${m} (natively: ${why})`); }
      const { type, features, ...head } = wgs;
      return { ...head, native: false, native_reason: why, native_crs: "EPSG:4326", axis_order: "east-north", crs_basis: "transformed by the publisher", type, features };
    }
  }

  async function once(ctx, nat) {
    const p = ctx.svc.protocol;
    try {
      if (p === "tiles") return await tiles(ctx, nat);
      if (p === "wms-feature-info") {
        if (nat) throw new Error("read through WMS GetFeatureInfo with a lon/lat box; natively the box would have to be given in the layer's CRS");
        return await featureInfo(ctx);
      }
      if (p === "wfs") return await wfs(ctx, nat);
      if (p === "ogc-api-features") return await ogcApi(ctx, nat);
      return await arcgis(ctx, nat);
    } catch (err) {
      if (p === "tiles") throw new Error(`Couldn't read Tobler's pinned copy: ${err?.name === "TimeoutError" ? `timed out after ${TILES_WAIT_MS / 1000} s` : String(err?.message || err)}`);
      const words = err?.name === "TimeoutError" ? `timed out after ${(p === "wfs" ? WFS_WAIT_MS : ARCGIS_WAIT_MS) / 1000} s (the publisher's server is slow for this request; a smaller area may answer)` : String(err?.message || err);
      throw new Error(`Couldn't read the publisher's service: ${p}: ${words}`);
    }
  }

  const answer = (ctx, feats, extra = {}) => {
    const geom = ctx.args.include_geometry !== false;
    const out = feats.slice(0, ctx.limit).map((f) => ({ type: "Feature", geometry: geom ? f.geometry : null, properties: cutProps(f.properties) }));
    return { dataset: ctx.args.id, endpoint: { protocol: ctx.svc.protocol, url: ctx.svc.url }, area: ctx.v.map((n) => +n.toFixed(5)), read_by: "publisher",
      returned: out.length, ...extra, type: "FeatureCollection", features: out };
  };
  const box6 = (v) => v.map((n) => n.toFixed(6));

  // ArcGIS feature and map services: as the atlas reads them, with paging where a layer's page is smaller than the limit.
  async function arcgis(ctx, nat) {
    const { svc, args, v, limit } = ctx;
    const [x0, y0, x1, y1] = box6(v);
    let where = "1=1", filterAfter = false;
    const meta = nat || args.text ? await describe(`${svc.url}?f=json`) : null;
    if (args.text) {
      const fields = (meta?.fields || []).filter((f) => f.type === "esriFieldTypeString" && NAMEY.test(`${f.name} ${f.alias || ""}`)).map((f) => f.name).slice(0, 8);
      if (fields.length) where = `(${where}) AND (${fields.map((f) => `UPPER(${f}) LIKE '%${sqlText(args.text)}%'`).join(" OR ")})`;
      else filterAfter = true;
    }
    const common = `${svc.url}/query?where=${encodeURIComponent(where)}&geometry=${x0},${y0},${x1},${y1}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&resultRecordCount=${limit}&returnGeometry=${args.include_geometry === false ? "false" : "true"}`;
    let url, crs = null;
    if (nat) {
      // The stored CRS as the service states it now (sourceSpatialReference, else the layer's own), checked against
      // the kept record's: a publisher that has moved a layer to another CRS is read as it is now, and said so.
      const sr = meta.sourceSpatialReference || meta.extent?.spatialReference || meta.spatialReference;
      if (!sr || (!sr.wkid && !sr.latestWkid && !sr.wkt)) throw new Error("the layer doesn't state a spatial reference");
      const code = epsgOf(sr.latestWkid) || epsgOf(sr.wkid);
      const no = notAccepted(code, nat.accept, sr.latestWkid || sr.wkid);
      if (no) throw new Error(no);
      const out = sr.wkid || sr.latestWkid ? String(sr.wkid || sr.latestWkid) : encodeURIComponent(JSON.stringify({ wkt: sr.wkt }));
      url = `${common}&outSR=${out}&f=json${nat.tol ? `&maxAllowableOffset=${nat.tol}` : ""}`;
      const srOf = (s) => (s ? { wkid: s.wkid ?? null, latestWkid: s.latestWkid ?? null, ...(s.wkt ? { wkt: s.wkt } : {}) } : null);
      crs = { sr, code, crs_basis: meta.sourceSpatialReference ? "stored" : "service-default",
        source_spatial_reference: srOf(meta.sourceSpatialReference), layer_spatial_reference: srOf(meta.spatialReference || meta.extent?.spatialReference) };
    } else {
      url = `${common}&outSR=4326&f=geojson&maxAllowableOffset=${((v[2] - v[0]) / 1000).toPrecision(2)}&geometryPrecision=6`;
    }
    // Layers that can't page (supportsPagination false) refuse resultRecordCount: asked again without it.
    let gj = null, used = url, r = null;
    for (const u of [url, url.replace(/&resultRecordCount=\d+/, "")]) {
      used = u;
      r = await get(u, ARCGIS_WAIT_MS);
      if (!r.ok) continue;
      gj = await parse(r);
      if (Array.isArray(gj.features)) break;
    }
    if (!r.ok && !gj) throw new Error(`HTTP ${r.status}`);
    let pages = 1, pagesFailed = false;
    const more = (g) => !!(g?.exceededTransferLimit || g?.properties?.exceededTransferLimit);
    if (Array.isArray(gj?.features) && used === url && gj.features.length && gj.features.length < limit && more(gj)) {
      const size = gj.features.length;
      const n = Math.min(Math.ceil((limit - size) / size), MAX_PAGES - 1);
      const urls = Array.from({ length: n }, (_, i) => `${used}&resultOffset=${(i + 1) * size}`);
      // Paging stops at PAGE_BUDGET_MS from the first page (the Tasmanian Heritage Register's pages took minutes in the
      // first shadow); what was read is kept and may_be_more stays set, so it reads as a sample, never a none.
      const stopAt = Date.now() + PAGE_BUDGET_MS;
      for (let i = 0; i < urls.length; i += 8) {
        const left = stopAt - Date.now();
        if (left <= 0) break;
        const got = await Promise.all(urls.slice(i, i + 8).map((u) => get(u, Math.min(ARCGIS_WAIT_MS, left)).then((x) => (x.ok ? x.json() : null)).catch(() => null)));
        let last = false, failed = false;
        for (const g of got) {
          // A page that didn't answer ends the read with "may be more" still set: the atlas clears it here (asked of
          // it, docs/atlas-requests.md 16 Dec), which would let a read with a page missing count as whole.
          if (!g || !Array.isArray(g.features)) { failed = true; break; }
          gj.features.push(...g.features); pages++;
          if (!more(g)) { last = true; break; }
        }
        if (failed) { pagesFailed = true; break; }
        if (last || gj.features.length >= limit) { if (last) { gj.exceededTransferLimit = false; if (gj.properties) gj.properties.exceededTransferLimit = false; } break; }
      }
    }
    if (!Array.isArray(gj?.features) && args.text && !filterAfter) {
      // The server refused the text filter (some don't allow UPPER or LIKE): fetched without it and filtered here.
      filterAfter = true;
      const plain = used.replace(/where=[^&]*/, `where=${encodeURIComponent("1=1")}`).replace(/resultRecordCount=\d+/, "resultRecordCount=2000");
      const r2 = await get(plain, ARCGIS_WAIT_MS);
      gj = r2.ok ? await parse(r2) : {};
    }
    if (!Array.isArray(gj?.features)) throw new Error(gj?.error?.message || "not GeoJSON");
    let feats = gj.features, nativeOut = null;
    if (nat) {
      // An empty answer states no spatialReference: nothing to place, so it takes the one asked for.
      const got = gj.spatialReference || (feats.length ? null : crs.sr);
      if (!got) throw new Error("the answer doesn't state its spatial reference");
      const s = crs.sr;
      const same = (got.wkid && (got.wkid === s.wkid || got.wkid === s.latestWkid)) || (got.latestWkid && (got.latestWkid === s.latestWkid || got.latestWkid === s.wkid))
        || (!s.wkid && !s.latestWkid && got.wkt && got.wkt === s.wkt);
      if (!same) throw new Error(`asked for its stored CRS (${s.latestWkid || s.wkid || "WKT"}) but it answered in ${got.latestWkid || got.wkid || "WKT"}`);
      feats = feats.map((f) => ({ type: "Feature", geometry: esriToGeoJSON(f.geometry), properties: f.attributes || {} }));
      const code = epsgOf(got.latestWkid) || epsgOf(got.wkid);
      const keptCode = ctx.kept?.stored_crs ? `EPSG:${ctx.kept.stored_crs}` : null;
      nativeOut = { native_crs: code, esri_wkid: got.wkid ?? null, esri_latest_wkid: got.latestWkid ?? null, ...(got.wkt ? { wkt: got.wkt } : {}),
        crs_basis: crs.crs_basis, source_spatial_reference: crs.source_spatial_reference, layer_spatial_reference: crs.layer_spatial_reference,
        simplified: nat.tol ? { tolerance: nat.tol, units: "stored CRS", by: "publisher's server (ArcGIS maxAllowableOffset)" } : false,
        ...(keptCode && code && keptCode !== code ? { stored_crs_changed: `kept as ${keptCode}, stated now as ${code}` } : {}) };
    }
    if (args.text && filterAfter) feats = feats.filter((f) => hasText(f, String(args.text).toLowerCase()));
    return answer(ctx, feats, { may_be_more: feats.length >= limit || more(gj), ...(pages > 1 ? { pages_read: pages } : {}), ...(pagesFailed ? { pages_note: "a page of the answer didn't come back, so there may be more" } : {}), ...(nativeOut ? { native: true, ...nativeOut, axis_order: "east-north" } : {}) });
  }

  // WFS GetFeature 1.1.0 in the kept JSON format. Natively: no srsName, so the server answers in its own CRS and names
  // it (or the kept stored CRS stands, said so). The box in CRS84. A server that answers only 1.0.0 (ctx.wfsVersion,
  // from catalogue/readers.json) is asked in 1.0.0, whose box is longitude and latitude with no CRS named.
  async function wfs(ctx, nat) {
    const { svc, kept, args, v, limit, wfsVersion } = ctx;
    if (!svc.format) throw new Error(svc.format === null ? "the WFS offers GML only" : "the kept record has no output format (refresh it)");
    const head = `${svc.url}${sep(svc.url)}service=WFS&request=GetFeature&typeName=${encodeURIComponent(svc.layer)}&outputFormat=${encodeURIComponent(svc.format)}&maxFeatures=${limit}`;
    const [x0, y0, x1, y1] = box6(v);
    const v10 = wfsVersion === "1.0.0";
    const urls = nat ? [v10 ? `${head}&version=1.0.0&bbox=${x0},${y0},${x1},${y1}` : `${head}&version=1.1.0&bbox=${x0},${y0},${x1},${y1},${CRS84}`]
      : [...(v10 ? [] : [`${head}&version=1.1.0&srsName=${CRS84}&bbox=${x0},${y0},${x1},${y1},${CRS84}`]), `${head}&version=1.0.0&srsName=EPSG:4326&bbox=${x0},${y0},${x1},${y1},EPSG:4326`];
    let gj = null, lastStatus = null;
    const started = Date.now();
    for (const u of urls) {
      // one wait for the whole read: a WFS that times out on 1.1.0 won't answer 1.0.0 any faster
      const left = WFS_WAIT_MS - (Date.now() - started);
      if (left <= 0) { const e = new Error("timed out"); e.name = "TimeoutError"; throw e; }
      const r = await get(u, left);
      if (!r.ok) { lastStatus = r.status; continue; }
      gj = await parse(r);
      if (!nat && Array.isArray(gj.features) && notDegrees(gj.features)) { gj = { error: { message: "the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS)" } }; continue; }
      if (Array.isArray(gj.features)) break;
    }
    if (!Array.isArray(gj?.features)) throw new Error(gj?.error?.message || (lastStatus ? `HTTP ${lastStatus}` : "not GeoJSON"));
    let feats = gj.features, nativeOut = null;
    if (nat) {
      const named = gj.crs?.properties?.name;
      const code = named ? crsCode(named) : kept?.stored_crs ? `EPSG:${kept.stored_crs}` : null;
      if (named && !code) throw new Error(`it answered in ${named}, which isn't an EPSG code`);
      if (!code) throw new Error("the WFS didn't say which CRS it answered in");
      const no = notAccepted(code, nat.accept);
      if (no) throw new Error(no);
      nativeOut = { native_crs: code, crs_basis: named ? "service-default" : "kept record (the answer names no CRS)", simplified: false,
        ...(nat.tol ? { simplify_note: "native tolerance not applied: WFS can't simplify on the server" } : {}),
        ...(v10 ? { wfs_version: "1.0.0" } : {}) };
      if (looksNorthEast(feats, v)) { feats = feats.map((f) => ({ ...f, geometry: swapAxes(f.geometry) })); nativeOut.axis_swapped = true; }
    }
    if (args.text) feats = feats.filter((f) => hasText(f, String(args.text).toLowerCase()));
    return answer(ctx, feats, { may_be_more: feats.length >= limit, ...(nativeOut ? { native: true, ...nativeOut, axis_order: "east-north" } : {}) });
  }

  // OGC API Features: items in the CRS84 box, with the kept filter; natively in the collection's storageCrs.
  async function ogcApi(ctx, nat) {
    const { svc, args, v, limit } = ctx;
    const base = svc.url.replace(/\/$/, "");
    const [x0, y0, x1, y1] = box6(v);
    let url = `${base}/items?bbox=${x0},${y0},${x1},${y1}&limit=${limit}&f=json${svc.query ? `&${svc.query}` : ""}`;
    let crs = null;
    if (nat) {
      const meta = await describe(`${base}?f=json`);
      if (!meta.storageCrs) throw new Error("the collection states no storageCrs, so its stored CRS isn't known");
      const code = crsCode(meta.storageCrs);
      if (!code) throw new Error(`its storageCrs (${meta.storageCrs}) isn't an EPSG code`);
      const no = notAccepted(code, nat.accept);
      if (no) throw new Error(no);
      if (!/CRS84/i.test(meta.storageCrs)) url += `&crs=${encodeURIComponent(meta.storageCrs)}`;
      crs = { native_crs: code, crs_basis: "stored", want: meta.storageCrs, ...(meta.storageCrsCoordinateEpoch != null ? { coordinate_epoch: meta.storageCrsCoordinateEpoch } : {}) };
    }
    const r = await get(url, ARCGIS_WAIT_MS);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const contentCrs = r.headers?.get?.("content-crs") || null;
    const gj = await parse(r);
    if (!Array.isArray(gj.features)) throw new Error(gj?.error?.message || gj?.description || "not GeoJSON");
    let feats = gj.features, nativeOut = null;
    if (nat) {
      if (contentCrs && crsCode(contentCrs.replace(/[<>]/g, "")) !== crs.native_crs) throw new Error(`asked for its storageCrs (${crs.want}) but it answered in ${contentCrs}`);
      const { want, ...rest } = crs;
      nativeOut = { ...rest, simplified: false, ...(nat.tol ? { simplify_note: "native tolerance not applied: OGC API Features can't simplify on the server" } : {}) };
      if (looksNorthEast(feats, v)) { feats = feats.map((f) => ({ ...f, geometry: swapAxes(f.geometry) })); nativeOut.axis_swapped = true; }
    }
    if (args.text) feats = feats.filter((f) => hasText(f, String(args.text).toLowerCase()));
    return answer(ctx, feats, { may_be_more: feats.length >= limit, ...(nativeOut ? { native: true, ...nativeOut, axis_order: "east-north" } : {}) });
  }

  // A pinned snapshot of the atlas's hosted copy. svc: { protocol: "tiles", url: …/index.json, sha256, snapshot }.
  // The index is read once per reader and checked against the pin; each tile against the index. Hosted copies hold
  // WGS 84 (converted when the atlas made them, the index says how), so native mode answers in EPSG:4326 with that
  // record, as the atlas does; accept and tolerance don't apply (a copy isn't simplified on read).
  const indexes = new Map();
  const bytesOf = async (url) => {
    const r = await get(url, TILES_WAIT_MS);
    if (!r.ok) throw new Error(`${url.split("/").slice(-1)[0]}: HTTP ${r.status}`);
    const b = new Uint8Array(await r.arrayBuffer());
    if (!b.length) throw new Error(`${url.split("/").slice(-1)[0]} came back empty`);
    return b;
  };
  const indexOf = (svc) => {
    const k = `${svc.url}|${svc.sha256}`;
    if (!indexes.has(k)) {
      const p = (async () => {
        if (!/^[0-9a-f]{64}$/.test(svc.sha256 || "")) throw new Error("the pin has no index hash");
        const b = await bytesOf(svc.url);
        const h = await sha256Hex(b);
        if (h !== svc.sha256) throw new Error(`the snapshot's index doesn't match the pin (SHA-256 ${h.slice(0, 12)}…, pinned ${svc.sha256.slice(0, 12)}…)`);
        const idx = JSON.parse(new TextDecoder().decode(b));
        if (!Array.isArray(idx.tiles) || idx.tiles.some((t) => !/^[0-9a-f]{64}$/.test(t.sha256 || "") || !Array.isArray(t.bbox))) throw new Error("the snapshot's index has a tile without a hash or box");
        return idx;
      })();
      p.catch(() => indexes.delete(k));
      indexes.set(k, p);
    }
    return indexes.get(k);
  };
  async function tiles(ctx, nat) {
    const { svc, kept, args, v, limit } = ctx;
    const idx = await indexOf(svc);
    const t = args.text ? String(args.text).toLowerCase() : "";
    const keep = (f) => {
      const b = featBox(f.geometry);
      if (b[0] > v[2] || b[2] < v[0] || b[1] > v[3] || b[3] < v[1]) return false;
      return !t || Object.values(f.properties || {}).some((x) => typeof x === "string" && x.toLowerCase().includes(t));
    };
    const base = svc.url.replace(/index\.json$/, "");
    const near = idx.tiles.filter((x) => !(x.bbox[0] > v[2] || x.bbox[2] < v[0] || x.bbox[1] > v[3] || x.bbox[3] < v[1]));
    const cap = t ? TILES_MAX_TEXT : TILES_MAX;
    let partial = near.length > cap;
    const todo = near.slice(0, cap), hits = [];
    for (let i = 0; i < todo.length; i += TILES_BATCH) {
      const batch = todo.slice(i, i + TILES_BATCH);
      const got = await Promise.all(batch.map(async (tile) => {
        const b = await bytesOf(`${base}${tile.key}.json.gz`);
        const h = await sha256Hex(b);
        if (h !== tile.sha256) throw new Error(`tile ${tile.key} doesn't match the snapshot's index (SHA-256 ${h.slice(0, 12)}…)`);
        return gunzipJson(b, tile.key);
      }));
      got.forEach((gj, j) => {
        if (!Array.isArray(gj?.features)) throw new Error(`tile ${batch[j].key} isn't GeoJSON`);
        for (const f of gj.features) if (keep(f)) hits.push(f);
      });
      if (hits.length >= limit * 4 && !t) { partial = partial || i + TILES_BATCH < near.length; break; }
    }
    const src = idx.atlas_source || null;
    const date = idx.snapshot?.date || svc.snapshot || null;
    const out = answer(ctx, hits, {
      matched: hits.length, ...(partial ? { matched_is_partial: true } : {}), may_be_more: partial || hits.length > limit,
      licence: kept?.licence || "not stated", ...(kept?.licence_note ? { licence_note: kept.licence_note } : {}), ...(src ? { source: src } : {}),
      snapshot: { date, index_sha256: svc.sha256 } });
    out.read_by = `Tobler's pinned copy (${date})`;
    out.endpoint = { protocol: "tiles", url: svc.url };
    if (!nat) return out;
    const { type, features, ...head } = out;
    return { ...head, native: true, native_crs: "EPSG:4326", axis_order: "east-north", crs_basis: "stored",
      conversion: src?.conversion || "not recorded",
      ...(src?.simplify_deg != null ? { simplified_at_conversion_deg: src.simplify_deg } : {}),
      ...(src?.coordinate_decimals != null ? { coordinate_decimals: src.coordinate_decimals } : {}), type, features };
  }

  // A WMS whose GetFeatureInfo returns whole features as GeoJSON (England's surface water): the area as one image, its
  // centre pixel and a buffer reaching the corners, at the service's scale (degrees a pixel) and no more than its
  // largest image; a wider area is read round its centre and the answer says so. In CRS:84, as the server converts it.
  async function featureInfo(ctx) {
    const { svc, args, v, limit } = ctx;
    const g = svc.feature_info || {};
    const per = Math.min(Number(g.deg_per_px) || 0.0001, 0.00012), maxPx = g.max_px || 1500;
    const noGeom = args.include_geometry === false;
    const cx = (v[0] + v[2]) / 2, cy = (v[1] + v[3]) / 2;
    const hx = Math.min((v[2] - v[0]) / 2, (maxPx * per) / 2), hy = Math.min((v[3] - v[1]) / 2, (maxPx * per) / 2);
    const cut = hx < (v[2] - v[0]) / 2 - 1e-9 || hy < (v[3] - v[1]) / 2 - 1e-9;
    const b = [cx - hx, cy - hy, cx + hx, cy + hy];
    const odd = (n) => Math.max(3, Math.round(n) | 1);
    const w = odd((2 * hx) / per), h = odd((2 * hy) / per);
    const layer = encodeURIComponent(svc.layer);
    const url = `${svc.url}${sep(svc.url)}service=WMS&version=1.3.0&request=GetFeatureInfo&layers=${layer}&query_layers=${layer}&styles=&crs=CRS:84` +
      `&bbox=${b.map((n) => n.toFixed(6)).join(",")}&width=${w}&height=${h}&i=${(w - 1) / 2}&j=${(h - 1) / 2}&buffer=${(Math.max(w, h) + 1) / 2}` +
      `&feature_count=${limit + 1}&info_format=application/json` + (noGeom && g.properties ? `&propertyName=${encodeURIComponent(g.properties)}` : "");
    let r = await get(url, ARCGIS_WAIT_MS);
    // the EA's platform answers 429 after a burst of large answers: one more try
    if (r.status === 429) { await new Promise((ok) => setTimeout(ok, 3000)); r = await get(url, ARCGIS_WAIT_MS); }
    if (!r.ok) throw new Error(r.status === 429 ? "HTTP 429 (the publisher is limiting requests; try again shortly)" : `HTTP ${r.status}`);
    const gj = await parse(r);
    if (!Array.isArray(gj.features)) throw new Error(gj?.error?.message || "no features array in the answer");
    if (!noGeom && notDegrees(gj.features)) throw new Error("the server answered in a projected CRS, not lon/lat degrees");
    const t = args.text ? String(args.text).toLowerCase() : "";
    const feats = t ? gj.features.filter((f) => hasText(f, t)) : gj.features;
    return answer(ctx, feats, { ...(cut ? { area_read: b.map((n) => +n.toFixed(5)), note: "The area is wider than this service can answer in one request: only its centre (area_read) was read." } : {}),
      may_be_more: cut || gj.features.length > limit });
  }

  return { read };
}

// A feature's own box (the atlas's featBbox).
function featBox(g) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const walk = (c) => { if (typeof c[0] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); };
  if (g && g.coordinates) walk(g.coordinates);
  return [w, s, e, n];
}
// A tile's bytes as served (gzip, no content-encoding), read as GeoJSON.
async function gunzipJson(b, key) {
  try {
    if (b[0] === 0x1f && b[1] === 0x8b) {
      const s = new Response(b).body.pipeThrough(new DecompressionStream("gzip"));
      return JSON.parse(await new Response(s).text());
    }
    return JSON.parse(new TextDecoder().decode(b));
  } catch (e) { throw new Error(`tile ${key} won't parse (${b.length} bytes: ${e.message})`); }
}

async function parse(r) {
  const t = await r.text();
  try { return JSON.parse(t); }
  catch { return { error: { message: t.trimStart().startsWith("<") ? "the server answered in XML (an exception report)" : "not JSON" } }; }
}
