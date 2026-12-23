// Ids and keys a run gives what it reads (moved from js/ntrrun.js, H14, 14 Dec 2026; no logic changed).
import * as turf from "../vendor/turf.js";
import { kindWords } from "../kindwords.js";

export const findingId = (i) => `F-${String(i + 1).padStart(2, "0")}`;
// The key an evidence row is held by, from the feature itself (the entity, step 3), or null for the old key: an atlas
// feature's layer and publisher id (js/atlasfeatures.js featureKey, on the candidate as fid), an OSM row's OSM id.
export function evidenceKey(c = {}) {
  if (c.source?.atlas_id && c.fid?.field && c.fid.value != null && c.fid.value !== "") return `atlas:${c.source.atlas_id}|${c.fid.field}=${c.fid.value}`;
  // A keyed service outside the atlas (the historic maps, 9 Dec): its own record id.
  if (c.source?.service && c.fid?.field && c.fid.value != null && c.fid.value !== "") return `svc:${c.source.service}|${c.fid.field}=${c.fid.value}`;
  const o = osmIdOf(c);
  return o ? `osm:${o}` : null;
}
// An OSM feature's id as the run holds it: the check rows' "kind|way/1" (set in fetchLayers), or, for the analyst's own
// find_features_near, "<feature type>|way/1" from the candidate's { type, id } (Fable: it was "[object Object]").
export function osmIdOf(c = {}) {
  if (typeof c.osm === "string" && c.osm) return c.osm;
  if (c.osm && typeof c.osm === "object" && c.osm.type && c.osm.id != null) return `${c.type || ""}|${c.osm.type}/${c.osm.id}`;
  return null;
}

// A feature's evidence id by its own id: its candidate id, or its OSM id (the entity, steps 2 and 3).
export const partFid = (idFid, f) => (f?.cid && idFid?.get(f.cid)) || (f?.osm_key && idFid?.get(`osm:${f.osm_key}`)) || (typeof f?.fid === "string" ? f.fid : null);
// A geometry's extent, and whether two extents are one place (they meet, give or take 0.003°, about 330 m north-south
// and 190 m east-west at 56°N: more than the atlas's simplification at 50 km, about 180 m): the same feature fetched at
// two simplifications still meets itself; one id on two features further apart doesn't.
export const boxOf = (g) => { try { return g ? turf.bbox({ type: "Feature", properties: {}, geometry: g }) : null; } catch { return null; } };
export const sameSpot = (a, b, tol = 0.003) => !a || !b || (a[0] - tol <= b[2] && b[0] - tol <= a[2] && a[1] - tol <= b[3] && b[1] - tol <= a[3]);

// A layer's key in a run's answers: its atlas id, or osm:<kind>.
// A check layer's fetch: one per atlas layer and name field, so two checks reading one layer by different names (SEPA's
// authorisations: industrial sites by description, water ones by activity) each get their own features and names.
// A keyed service outside the atlas (a binding's service, 9 Dec: the historic maps) is svc:<service>.
export const keyOf = (x) => (x.atlas_id ? `${x.atlas_id}|${x.name_field || ""}` : x.service ? `svc:${x.service}` : x.osm ? `osm:${x.osm}` : null);
// A question's id in the run (the entity, step 4): one per answer as fetchLayers keys them (atlas_id|name_field,
// osm:<kind>); brought-in layers q:in:<atlas_id>; sea values q:sea:<name>; boundaries q:boundaries:<title>; the analyst's own
// q:an:<dataset id> and q:an:near:<feature type>. Ids only: the model never reads them.
export const queryOf = (key) => (key ? `q:${key}` : null);
// What's said beside a feature's name in the analyst's line (F118): the binding's say fields, read from the rows' own
// attributes, for the source that read them (by the query's id, never a title). rows: the entity's rows, nearest first (one works on
// several maps says every map's years). The publisher's words, up to the first semicolon and 80 characters, a code or
// shorthand in plain words (js/kindwords.js); a field that's empty is left out.
export function sayWords(sources = [], rows = []) {
  const src = (sources || []).find((x) => x.say_fields?.length && (rows[0]?.queries || []).includes(queryOf(keyOf(x))));
  if (!src) return "";
  const word = (row, k) => kindWords(String(row.details?.[k] ?? "").split(";")[0]).slice(0, 80);
  return src.say_fields.map((k) => [...new Set(rows.map((r) => word(r, k)).filter(Boolean))].join(", ")).filter(Boolean).join("; ");
}
// An entity's id under today's rules (step 4; the rules themselves are step 5): its lowest part key (an atlas layer and
// publisher id, or an OSM kind and id), so the same parts give the same id whichever check holds them. A layer whose
// ids were set aside this run gives no part. Null when nothing is left: boundaries, class members, features with no id.
export function entityOf(parts = [], setAside = new Set()) {
  const ok = (Array.isArray(parts) ? parts : []).filter((k) => k && !(k.startsWith("atlas:") && setAside.has(k.slice(6).split("|")[0])));
  return ok.length ? `e:${[...ok].sort()[0]}` : null;
}
// What a fetch keeps: the union of its sources' filters when every one filters on the same field; otherwise everything.
// Features no check wants never become evidence, so they never reach the map, the record or the analyst (tidy, 6 Dec).
export function fetchFilter(sources = []) {
  const fs = sources.map((x) => x.filter || null);
  if (!fs.length || fs.some((f) => !f?.field) || new Set(fs.map((f) => f.field)).size > 1) return null;
  // A contains filter (7 Dec) has no values to union: keep what any one source's filter keeps (js/layerfilter.js).
  if (fs.some((f) => f.contains != null)) return { field: fs[0].field, any: fs };
  return { field: fs[0].field, values: [...new Set(fs.flatMap((f) => f.values || []))] };
}

