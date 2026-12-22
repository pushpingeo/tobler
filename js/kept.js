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
  // The endpoint the atlas's fetch_features reads first (its order: feature server, OGC API, WFS, map server, GeoJSON),
  // among those that answer queries, and never a WFS that offers GML only (WA's bush fire prone areas: the atlas
  // skips it for the map service, 16 Dec). So Tobler's reader opens the same service the atlas did.
  const readable = (d.endpoints || []).filter((e) => (!Array.isArray(e.capabilities) || e.capabilities.includes("query"))
    && !(e.protocol === "wfs" && !(e.details?.output_formats || []).some((x) => /json/i.test(x))));
  const svc = serviceOf({ ...d, endpoints: readable }) || (fiEp ? { protocol: "wms-feature-info", url: String(fiEp.url).split("#")[0], layer: fiEp.details.feature_info.layer } : null);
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
    // The atlas's lasting key for the record and when it first saw it (live 16 Dec): kept beside the id.
    ...opt("dataset_key", d.dataset_key), ...opt("first_seen", d.first_seen), ...opt("first_seen_basis", d.first_seen_basis),
    taken,
    taken_from: "get_dataset",
  };
}

// What a refresh changed, per layer, for the log: [{ id, title, changes: ["licence: A → B", …] }].
const SHOWN = ["service", "title", "publisher", "licence", "licence_note", "open_licence", "attribution", "terms", "stored_crs", "fields", "completeness", "catalogue_page", "atlas", "atlas_record", "resolved_note"];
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

// Which atlas record a kept layer is now, from the atlas's lookup_layer (its robustness plan, phase 1; live 16 Dec):
// a refresh looks each layer up by what Tobler kept (service address, layer, title) and falls back to the atlas id, so
// it doesn't depend on the atlas's ids staying the same. answer: lookup_layer's (or { error }). Returns
// { id, how, note? }: id is the record to read (get_dataset), how says how it was found.
export function resolveLayer(answer, id) {
  if (!answer || answer.error) return { id, how: "atlas id", note: answer?.error ? `lookup failed (${String(answer.error).slice(0, 100)})` : null };
  const ms = Array.isArray(answer.matches) ? answer.matches : [];
  const same = ms.find((m) => m.dataset_id === id);
  if (answer.status === "current") {
    if (same) return { id, how: "lookup: current", key: same.dataset_key || null };
    if (ms.length === 1) return { id: ms[0].dataset_id, how: "lookup: current", key: ms[0].dataset_key || null, note: `the atlas holds this layer as ${ms[0].dataset_id}, not ${id}` };
    return { id, how: "atlas id", note: `lookup: current, ${ms.length} records for this layer` };
  }
  if (answer.status === "moved") {
    const to = answer.moved?.to ? `${answer.moved.to.url}${answer.moved.to.layer != null && answer.moved.to.layer !== "" ? ` layer ${answer.moved.to.layer}` : ""}` : "elsewhere";
    const m = same || ms[0];
    if (m) return { id: m.dataset_id, how: "lookup: moved", key: m.dataset_key || null, note: `moved to ${to}${answer.moved?.since ? ` since ${answer.moved.since}` : ""}${m.dataset_id !== id ? `; now ${m.dataset_id}` : ""}` };
    return { id, how: "atlas id", note: `lookup: moved to ${to}, no record named` };
  }
  if (answer.status === "gone") return { id, how: "atlas id", gone: true, note: `lookup: gone${answer.gone?.since ? ` since ${answer.gone.since}` : ""}${answer.gone?.reason ? ` (${answer.gone.reason})` : ""}` };
  if (answer.status === "service_only" && same) return { id, how: "lookup: service", key: same.dataset_key || null };
  return { id, how: "atlas id", note: `lookup: ${answer.status || "no status"}` };
}

// An address in kept.json is always https: a browser won't read an http one from an https page (mixed content), while
// Node reads it happily, so the gate can't see it (F114, 22 Dec: Scotland's farmland grade). Only for the file: a
// layer found in a session keeps the address the atlas gave, as MCP can still read an http-only publisher.
const httpsOnly = (k) => (k?.service?.url ? { ...k, service: { ...k.service, url: k.service.url.replace(/^http:\/\//i, "https://") } } : k);

// One refresh: the new file from the old one and the atlas's answers. answers: Map(id → dataset | { error }).
// A record the atlas no longer knows keeps its old entry, marked; it's never dropped by a refresh.
export function refreshKept(before = {}, ids = [], answers = new Map(), taken) {
  const after = {};
  for (const id of [...ids].sort()) {
    const got = answers.get(id);
    const kept = got && !got.error ? httpsOnly(keepOf(got, taken)) : null;
    // How the record was found (resolveLayer): by lookup_layer from what was kept, or by the atlas id. A record the
    // atlas now holds under another id says so (atlas_record), so the binding can be repointed by a person.
    const how = got?.resolved;
    if (kept && how) Object.assign(kept, { resolved: how.how, ...(how.id && how.id !== id ? { atlas_record: how.id } : {}), ...(how.note ? { resolved_note: how.note } : {}) });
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
