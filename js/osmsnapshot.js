// Tobler's own copy of OpenStreetMap (25 Nov): the kinds the checks ask Overpass for, built weekly from Geofabrik
// extracts by scripts/osm-extract and hosted as FlatGeobuf files with a spatial index. A lookup reads the market's
// manifest once, then for each group of kinds only the parts of the files near the site (a few HTTP range requests),
// so it doesn't depend on the public Overpass servers. Answers come back in Overpass's shape (with the full geometry
// attached), so js/osmchecks.js sorts and measures them exactly as before.
//
// Returns null, and the caller asks Overpass instead, when the copy is switched off (no base URL), or when the
// ground the checks need isn't all inside the copy's outline. Throws when the copy can't be read (the caller asks
// Overpass then too, and says so if that fails as well). No DOM.
import * as turf from "./vendor/turf.js";
import { deserialize } from "./vendor/flatgeobuf.js";
import { CONFIG } from "./config.js";
import { sha256Hex } from "./hashes.js";

export const MAX_PER_GROUP = 20000;

// What went wrong, with the cause Node keeps apart (9 Dec: the gate logged 1,425 lines of a bare "fetch failed"; undici
// puts the reason, a reset connection or a socket the server closed, in e.cause).
export function fetchWhy(e) {
  const m = String(e?.message || e);
  const c = e?.cause;
  const why = c ? [c.code, c.message].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" ") : "";
  return why && !m.includes(why) ? `${m}: ${why}` : m;
}
// A network failure worth one more try: a fetch that failed before an answer came (dropped or refused connection), not
// a refusal (403) or our own time limit.
export const retryable = (e) => /fetch failed|Failed to fetch|Load failed|NetworkError|ECONNRESET|socket|other side closed|ETIMEDOUT|EPIPE/i.test(fetchWhy(e));
const MANIFEST_TTL_MS = 10 * 60 * 1000;
const manifests = new Map(); // url → { at, promise }

function manifest(url, fetchFn) {
  const hit = manifests.get(url);
  if (hit && Date.now() - hit.at < MANIFEST_TTL_MS) return hit.promise;
  const promise = fetchFn(url).then(async (r) => {
    if (!r.ok) throw new Error(`${r.status}`);
    return r.json();
  });
  promise.catch(() => manifests.delete(url));
  manifests.set(url, { at: Date.now(), promise });
  return promise;
}
export const forgetManifests = () => { manifests.clear(); heads.clear(); };

// A pinned release (invariant 15, phase 3; js/pins.js): its own manifest, osm/<market>/<release>.json, which the atlas
// never overwrites, checked against the SHA-256 in catalogue/pins.json. Immutable, so kept for the session.
function pinnedManifest(url, sha, fetchFn) {
  const hit = manifests.get(url);
  if (hit) return hit.promise;
  const promise = fetchFn(url).then(async (r) => {
    if (!r.ok) throw new Error(`${r.status}`);
    const b = new Uint8Array(await r.arrayBuffer());
    const h = await sha256Hex(b);
    if (h !== sha) throw new Error(`the pinned release's manifest doesn't match its hash (${h.slice(0, 12)}…, pinned ${sha.slice(0, 12)}…)`);
    return JSON.parse(new TextDecoder().decode(b));
  });
  promise.catch(() => manifests.delete(url));
  manifests.set(url, { at: Date.now(), promise });
  return promise;
}
// Each file of a pinned release is checked once (a HEAD) against the manifest's ETag and size before any range read:
// the same bytes the pin names, or the copy isn't read. ETags compared without quotes or a weak marker.
const heads = new Map(); // url → Promise
const bareTag = (t) => String(t || "").replace(/^W\//, "").replace(/"/g, "");
function checkFile(url, file, fetchFn) {
  if (!heads.has(url)) {
    const p = fetchFn(url, { method: "HEAD" }).then((r) => {
      if (!r.ok) throw new Error(`${url.split("/").slice(-2).join("/")}: HTTP ${r.status}${r.status === 404 ? " (the release may have been deleted: refresh the pin)" : ""}`);
      const tag = bareTag(r.headers.get("etag")), size = Number(r.headers.get("content-length"));
      if (file.etag && tag && tag !== bareTag(file.etag)) throw new Error(`${url.split("/").slice(-2).join("/")} isn't the pinned file (ETag ${tag}, pinned ${file.etag})`);
      if (file.size && Number.isFinite(size) && size !== file.size) throw new Error(`${url.split("/").slice(-2).join("/")} isn't the pinned file (${size} bytes, pinned ${file.size})`);
      if (!tag && !Number.isFinite(size)) throw new Error(`${url.split("/").slice(-2).join("/")}: no ETag or size to check against the pin`);
      return true;
    });
    p.catch(() => heads.delete(url));
    heads.set(url, p);
  }
  return heads.get(url);
}

const boxPoly = (b) => turf.bboxPolygon(b);
const unionBox = (boxes) => boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
const overlaps = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

// Is the whole box inside the copy's outline? The real outline, not its box (invariant 2): a box only picks the
// files. The outline was shrunk when it was made (scripts/osm-extract/publish.py), so "inside" errs towards Overpass.
// The box is inside when its four corners are inside the outline and no edge of the outline (outer ring or hole)
// reaches the box. Fault 46 (4 Dec night): this was turf.difference of the box and the whole outline, about 5 s of
// CPU a screen on R1; walking the edges once, with a box test first, gives the same answer in milliseconds
// (scripts/covers-compare.mjs). An edge that only touches the box counts as reaching it, so a touch goes to Overpass.
export function covers(outline, box) {
  if (!outline) return false;
  try {
    const polys = outline.type === "Polygon" ? [outline.coordinates] : outline.type === "MultiPolygon" ? outline.coordinates : null;
    if (!polys) return false;
    const [w, s, e, n] = box;
    const f = { type: "Feature", properties: {}, geometry: outline };
    for (const c of [[w, s], [e, s], [e, n], [w, n]]) if (!turf.booleanPointInPolygon(c, f)) return false;
    for (const rings of polys) for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) if (segmentReaches(ring[i - 1], ring[i], w, s, e, n)) return false;
    }
    return true;
  } catch { return false; }
}

// Does the segment a–b reach the closed box? Liang–Barsky clipping, after a quick test on the segment's own box.
function segmentReaches([x0, y0], [x1, y1], w, s, e, n) {
  if (Math.max(x0, x1) < w || Math.min(x0, x1) > e || Math.max(y0, y1) < s || Math.min(y0, y1) > n) return false;
  const dx = x1 - x0, dy = y1 - y0;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, x0 - w], [dx, e - x0], [-dy, y0 - s], [dy, n - y0]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 <= t1;
}

// Does every region the box touches hold this group's file? A region carried from an older release can lack a group
// added since (22 Dec, F107: the AU release had no minor-roads file for Victoria, New South Wales or the ACT, and the
// kind read as served, complete and empty). Without the file the copy can't answer for that ground, so the kind goes
// to Overpass like any other the copy can't serve, and reads "not checked" if that fails too. A file that is there
// and holds nothing (features: 0) is an answer. Regions are known by their boxes, so a neighbour's box that only
// overlaps counts: the careful side.
export function hasFiles(m, group, box) {
  return (m.regions || []).filter((r) => r.bbox && overlaps(r.bbox, box)).every((r) => !!r.files?.[group]);
}

// One feature from a file, as an Overpass element with its geometry (osmchecks' elementGeometry uses `geojson`).
// A one-part multipolygon becomes a polygon, as Overpass's way would.
function element(f) {
  const p = f.properties || {};
  let g = f.geometry;
  if (g?.type === "MultiPolygon" && g.coordinates.length === 1) g = { type: "Polygon", coordinates: g.coordinates[0] };
  let tags = {};
  try { tags = JSON.parse(p.tags || "{}"); } catch { /* keep none */ }
  return { type: p.osm_type, id: p.osm_id, tags, geojson: g };
}

// A time limit that counts only time the thread was free to take the answer (22 Dec, H19). A read is given
// timeoutMs to arrive, but a run measures shapes on the same thread, and on a large site that holds it for tens of
// seconds (the Great North Road solar park: 10 s, then 30 s). A plain timer then fires the moment the thread is
// free, before the answer that arrived meanwhile is taken, and every OpenStreetMap check reads "not checked" for
// want of a turn. So the clock ticks, and a tick that comes late counts as one tick, not as the time it was held
// up. A read that really is stuck still runs out of time. out: a promise that only ever rejects; stop() ends it.
export function freeTimeLimit(timeoutMs) {
  const tick = Math.max(5, Math.min(500, timeoutMs / 4));
  let timer = null, free = 0, last = Date.now();
  const out = new Promise((_, no) => {
    timer = setInterval(() => {
      const now = Date.now();
      free += Math.min(now - last, 2 * tick);
      last = now;
      if (free >= timeoutMs) { clearInterval(timer); no(new Error(`timed out after ${timeoutMs / 1000} s`)); }
    }, tick);
  });
  out.catch(() => {});
  return { out, stop: () => clearInterval(timer) };
}

// The source osmAnswers takes: (kinds, boxOf) → { elements, via, data_as_of, release, capped, kinds } | null, where
// kinds are the ones it answered (each kind's own box inside the copy's outline); the rest are Overpass's.
// options: base (URL ending in /, default CONFIG.osmSnapshotBase), markets (default CONFIG.osmSnapshotMarkets),
// pins ({ market: { release, manifest_sha256 } }, js/pins.js pinnedOsm: read that release's own manifest, checked, and
// each file's ETag and size; a market without a pin reads its current manifest, as before),
// fetchFn (for the manifest; the file reads use the page's fetch), timeoutMs, maxPerGroup (features read per group
// before the answer is marked capped; the place search asks for fewer than the checks).
// around ([lon, lat], for placing a figure only, js/figureground.js, 24 Dec): take what the copy holds even where the box
// reaches past its outline (a coast, a border), as long as this place is inside it; the answer then names those kinds in
// past_outline. Never for a check: there, ground the copy lacks has to read "not checked".
export function osmSnapshot({ base = CONFIG.osmSnapshotBase, markets = CONFIG.osmSnapshotMarkets || [], fetchFn = globalThis.fetch, timeoutMs = 20000, maxPerGroup = MAX_PER_GROUP, pins = null, around = null } = {}) {
  return async (kinds, boxOf) => {
    if (!base || !markets.length || !kinds.length) return null;
    // Which kinds the copy can answer: each kind's own box inside the copy's outline (Heswall, 26 Nov: a mine's 15 km
    // aerodrome box reached out into Liverpool Bay, past the outline, so the whole run went to Overpass, which was
    // down, and ten checks came back not checked). The kinds the copy can't answer go to Overpass on their own.
    let lastErr = null, m = null, mMarket = null, mUrl = null, mPin = null, served = [];
    for (const market of markets) {
      const pin = pins?.[market] || null;
      const url = new URL(pin ? `${market}/${pin.release}.json` : `${market}.json`, base).href;
      const get = () => (pin ? pinnedManifest(url, pin.manifest_sha256, fetchFn) : manifest(url, fetchFn));
      try {
        // One more try after a dropped connection (the manifest is one small file).
        const j = await get().catch((e) => (retryable(e) ? get() : Promise.reject(e)));
        if (pin && j.release !== pin.release) throw new Error(`the pinned manifest names release ${j.release}, not ${pin.release}`);
        const here = around && covers(j.outline, [around[0], around[1], around[0], around[1]]);
        const ok = kinds.filter((k) => j.kind_groups?.[k] && (here || covers(j.outline, boxOf(k))) && hasFiles(j, j.kind_groups[k], boxOf(k)));
        if (ok.length > served.length) { m = j; mMarket = market; mUrl = url; mPin = pin; served = ok; }
        if (served.length === kinds.length) break;
      } catch (e) { lastErr = e; }
    }
    if (!m) {
      if (lastErr) throw new Error(`Tobler's copy of OpenStreetMap couldn't be read (${fetchWhy(lastErr)})`);
      return null; // outside the copy: Overpass
    }
    const groups = new Map(); // group → box
    for (const k of served) {
      const g = m.kind_groups[k];
      groups.set(g, groups.has(g) ? unionBox([groups.get(g), boxOf(k)]) : boxOf(k));
    }
    // A release manifest (osm/<market>/<release>.json) keeps the market manifest's base "", so its paths are read from
    // the osm/ folder, as the market manifest's are (16 Dec; the atlas's contract says "relative to the manifest": asked
    // in docs/atlas-requests.md). A base it does state is read from the manifest, as the contract says.
    const fileBase = m.base ? new URL(m.base, mUrl).href : mPin ? base : mUrl;
    const seen = new Set(), elements = [], used = new Set();
    let capped = false;
    const cappedGroups = new Set();
    // Each group is read on its own and, after a dropped connection, read once more (lesson 6: per item; 9 Dec: one
    // dropped connection lost the whole copy for the gate's first site, about one run in seven). A second read skips
    // what the first kept (by OSM type and id), so nothing counts twice; n carries over, so the limit is the same.
    let retried = 0;
    const read = async () => {
      await Promise.all([...groups].map(async ([g, b]) => {
        const rect = { minX: b[0], minY: b[1], maxX: b[2], maxY: b[3] };
        let n = 0;
        const once = async () => {
          for (const r of m.regions.filter((x) => overlaps(x.bbox, b) && x.files?.[g])) {
            used.add(r);
            if (!r.files[g].features) continue;
            const fileUrl = new URL(r.files[g].path, fileBase).href;
            if (mPin) await checkFile(fileUrl, r.files[g], fetchFn);
            for await (const f of deserialize(fileUrl, { rect })) {
              const el = element(f);
              const key = `${el.type}/${el.id}`;
              if (seen.has(key)) continue; // an extract's edge overlaps its neighbour's, or a second read
              seen.add(key);
              elements.push(el);
              if (++n >= maxPerGroup) { capped = true; cappedGroups.add(g); break; }
            }
            if (n >= maxPerGroup) break;
          }
        };
        try { await once(); }
        catch (e) {
          if (!retryable(e)) throw e;
          retried++;
          await once();
        }
      }));
    };
    const wait = freeTimeLimit(timeoutMs);
    try {
      await Promise.race([read(), wait.out]);
    } catch (e) {
      throw new Error(`Tobler's copy of OpenStreetMap couldn't be read (${fetchWhy(e)}${retried ? ", after one more try" : ""})`);
    } finally { wait.stop(); }
    const dates = [...used].map((r) => r.data_as_of).filter(Boolean).sort();
    // capped_kinds: the kinds whose group stopped at its limit, so one dense group (buildings) doesn't mark every
    // kind as a sample (the query, 8 Dec; Fable's review).
    return { elements, via: "copy", market: mMarket, release: m.release, ...(mPin ? { pinned: { release: mPin.release, manifest_sha256: mPin.manifest_sha256 } } : {}), data_as_of: dates[0] || null, capped, ...(retried ? { retried } : {}), capped_kinds: served.filter((k) => cappedGroups.has(m.kind_groups[k])), kinds: served, ...(around ? { past_outline: served.filter((k) => !covers(m.outline, boxOf(k))) } : {}) };
  };
}
