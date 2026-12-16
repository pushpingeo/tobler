// The kept record (invariant 15, "the atlas finds; Tobler keeps", phase 1; design: claude/kept-record-design-2026-12-15.md).
// For every layer Tobler has chosen, what it needs to read that layer again without the atlas: the publisher's
// service and layer (with the record's filter), title, publisher, licence and attribution, stored coordinate system,
// fields, and the date this was taken. Held in catalogue/kept.json, keyed by atlas id, and written only by
// scripts/keep-records.mjs (a refresh someone chooses to run, logged in catalogue/kept-log.md). A run never asks the
// atlas about a layer; it reads this. Pure: no network.

import { serviceOf } from "./nativefeatures.js";

// A copy the atlas hosts itself (OpenStreetMap extracts, converted files), not the publisher's own service: phase 3.
const ATLAS_HOSTS = /^https:\/\/([^/]*\.)?(pushpingeo\.github\.io\/ai-living-world-atlas|data\.asktobler\.com|robdunfey\.workers\.dev)\b/i;

// What to keep from a get_dataset answer. taken: the date (YYYY-MM-DD) the record was read.
export function keepOf(d, taken) {
  if (!d || !d.id) return null;
  // A map service read through GetFeatureInfo (the atlas's "api" endpoint with feature_info: England's surface water,
  // 9 Dec) has no feature endpoint serviceOf would choose, but Tobler's reader opens it (phase 2), so it's kept too.
  const fiEp = (d.endpoints || []).find((e) => e.protocol === "api" && e.details?.feature_info?.layer);
  const svc = serviceOf(d) || (fiEp ? { protocol: "wms-feature-info", url: String(fiEp.url).split("#")[0], layer: fiEp.details.feature_info.layer } : null);
  // The endpoint chosen, for the details only it carries (fields, the filter, completeness).
  const ep = svc ? (svc.protocol === "wms-feature-info" ? fiEp : (d.endpoints || []).find((e) => e.protocol === svc.protocol && e.url === svc.url)) : null;
  const det = ep?.details || {};
  // What Tobler's own reader needs beyond the address (invariant 15, phase 2): a WFS's JSON output format (the first
  // the server lists, as the atlas picks it; none means GML only, which the reader doesn't read), and GetFeatureInfo's
  // settings (degrees a pixel, the largest image, the properties it answers with).
  const wfsFormat = svc?.protocol === "wfs" ? (det.output_formats || []).find((x) => /json/i.test(x)) || null : undefined;
  const fi = svc?.protocol === "wms-feature-info" ? det.feature_info : null;
  const fields = Object.fromEntries([["name", det.name_field], ["code", det.code_field], ["class", det.class_field], ["date", det.date_field]].filter(([, v]) => v));
  if (Array.isArray(det.class_values) && det.class_values.length) fields.class_values = det.class_values;
  const opt = (k, v) => (v == null || v === "" ? {} : { [k]: v });
  // The publisher's layer: a WFS type name, or an ArcGIS layer number where the address doesn't end in one. The
  // atlas's own endpoint names ("slug:0") aren't the publisher's and aren't kept.
  const layer = svc ? (svc.protocol === "wfs" || svc.protocol === "wms-feature-info" ? svc.layer || "" : /^\d+$/.test(String(svc.layer ?? "")) ? String(svc.layer) : "") : "";
  return {
    ...(svc ? { service: { protocol: svc.protocol, url: svc.url, layer, ...opt("query", det.query),
      ...(wfsFormat !== undefined ? { format: wfsFormat } : {}),
      ...(fi ? { feature_info: Object.fromEntries(["deg_per_px", "max_px", "properties"].filter((k) => fi[k] != null).map((k) => [k, fi[k]])) } : {}),
      ...(ATLAS_HOSTS.test(svc.url) ? { atlas_copy: true } : {}) } } : { service: null }),
    title: d.title || "",
    publisher: d.publisher || "",
    licence: d.licence ?? null,
    ...opt("licence_note", d.licence_note),
    ...(typeof d.open_licence === "boolean" ? { open_licence: d.open_licence } : {}),
    ...opt("attribution", d.attribution ? String(d.attribution).trim() : null),
    ...opt("terms", d.terms),
    ...opt("stored_crs", svc?.native_crs),
    ...(Object.keys(fields).length ? { fields } : {}),
    ...opt("completeness", det.completeness),
    ...opt("catalogue_page", d.catalogue_page),
    taken,
    taken_from: "get_dataset",
  };
}

// What a refresh changed, per layer, for the log: [{ id, title, changes: ["licence: A → B", …] }].
const SHOWN = ["service", "title", "publisher", "licence", "licence_note", "open_licence", "attribution", "terms", "stored_crs", "fields", "completeness", "catalogue_page", "atlas"];
const show = (v) => (v == null ? "none" : typeof v === "object" ? JSON.stringify(v) : String(v));
export function diffKept(before = {}, after = {}) {
  const out = [];
  for (const id of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const a = before[id], b = after[id];
    if (!a) { out.push({ id, title: b.title, changes: ["new"] }); continue; }
    if (!b) { out.push({ id, title: a.title, changes: ["no longer bound"] }); continue; }
    const changes = SHOWN.filter((k) => show(a[k]) !== show(b[k])).map((k) => `${k}: ${show(a[k])} → ${show(b[k])}`);
    if (changes.length) out.push({ id, title: b.title, changes });
  }
  return out;
}

// One refresh: the new file from the old one and the atlas's answers. answers: Map(id → dataset | { error }).
// A record the atlas no longer knows keeps its old entry, marked; it's never dropped by a refresh.
export function refreshKept(before = {}, ids = [], answers = new Map(), taken) {
  const after = {};
  for (const id of [...ids].sort()) {
    const got = answers.get(id);
    const kept = got && !got.error ? keepOf(got, taken) : null;
    if (kept) after[id] = kept;
    else if (before[id]) after[id] = { ...before[id], atlas: `${got?.not_found ? "not found" : "not read"} on ${taken}${got?.error ? ` (${String(got.error).slice(0, 120)})` : ""}` };
    else after[id] = { service: null, title: "", publisher: "", licence: null, taken, taken_from: "get_dataset", atlas: `not read on ${taken}${got?.error ? ` (${String(got.error).slice(0, 120)})` : ""}` };
  }
  return after;
}

// The licence each binding states, by atlas id: [{ binding, licence }] (a layer can be bound by more than one line).
// The binding's wording is what runs read (Rob, 16 Dec: keep the bindings' wording); the kept record holds the atlas's.
export function bindingLicences(files = []) {
  const out = new Map();
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      if (typeof v.atlas_id === "string" && v.atlas_id && v.record && "licence" in v.record) {
        const list = out.get(v.atlas_id) || [];
        list.push({ binding: v.id || "", licence: v.record.licence ?? null });
        out.set(v.atlas_id, list);
      }
      for (const x of Object.values(v)) walk(x);
    }
  };
  files.forEach(walk);
  return out;
}

// Where the atlas's licence differs from a binding's (Rob, 16 Dec): the refresh log names each one that is new this
// refresh (a new layer, or the atlas's licence changed), and counts the ones already standing, so a log doesn't repeat
// a hundred known differences every time. Compared as written, spacing aside: the bindings keep their own wording.
const sameText = (a, b) => String(a ?? "").replace(/\s+/g, " ").trim() === String(b ?? "").replace(/\s+/g, " ").trim();
export function licenceDifferences(before = {}, after = {}, bindings = new Map()) {
  const fresh = [];
  let standing = 0;
  for (const id of Object.keys(after).sort()) {
    const a = after[id];
    if (!a || a.atlas) continue; // not read this time: nothing new to compare
    for (const b of bindings.get(id) || []) {
      if (sameText(b.licence, a.licence)) continue;
      const was = before[id];
      if (was && sameText(was.licence, a.licence)) standing++;
      else fresh.push({ id, title: a.title, binding: b.binding, binding_licence: b.licence, atlas_licence: a.licence, was: was ? was.licence ?? null : undefined });
    }
  }
  return { fresh, standing };
}

// Every atlas id the catalogue binds: walk the config files and anchors for atlas_id values.
export function boundIds(files = []) {
  const ids = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (k === "atlas_id" && typeof x === "string" && x) ids.add(x); else walk(x); }
  };
  files.forEach(walk);
  return [...ids].sort();
}

// The kept record for one layer, from what the host loaded (catalogue/kept.json), or null.
export const keptFor = (kept, id) => (kept && id && kept[id]) || null;
