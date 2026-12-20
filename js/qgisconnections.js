// QGIS connection files for the data pack (enhancement of 2 Dec, built 8 Dec): every public service the run read, as
// server connections QGIS can load in one step (Browser panel > right-click a connection type > Load Connections…),
// so a consultant can browse the publishers' services and QC the run against them. No DOM; reads the pack's
// sources.csv rows (`sourceRows` in js/datapack.js).
//
// The format isn't documented; it is what QGIS's own Save/Load Connections writes and reads
// (src/gui/qgsmanageconnectionsdialog.cpp, read in 3.34, 3.40 and master on 8 Dec 2026):
// - QGIS checks the root tag against the connection type being loaded, so each type is its own file.
// - Children are read by their `name` and `url` (plus a few settings); the child's tag isn't checked.
// - ArcGIS REST: master's root is `qgsArcgisConnections` but it still accepts `qgsARCGISFEATURESERVERConnections`,
//   which 3.34 and 3.40 require. So the old tag.
// - OGC API Features lives with WFS: a `wfs` connection with version "OGC_API_FEATURES".
// - XYZ tiles read zmin and zmax as integers; left out, zmax is 0 (one tile for the world), so both are given.
// No credentials, ever: username, password and authcfg are left out, and only services the atlas lists (public) go in.

const xml = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attrs = (o) => Object.entries(o).map(([k, v]) => `${k}="${xml(v)}"`).join(" ");

// OpenStreetMap's own standard tiles, the public face of the data Tobler reads from its copy (Rob, 8 Dec). Raster:
// a picture of today's map for side-by-side QC, not the snapshot's features (those are in the GeoPackage).
export const OSM_TILES = { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", zmin: 0, zmax: 19 };

// The parameters a client adds to an OGC address; QGIS adds its own, so they come off a WFS connection's url.
const OGC_PARAMS = new Set(["service", "request", "version", "acceptversions", "typename", "typenames", "outputformat", "srsname", "bbox", "count", "maxfeatures", "startindex", "resulttype"]);

// The address QGIS should connect to for one source row, and the kind of connection; null where there's none.
export function connectionOf(s) {
  if (!s) return null;
  if (/^OpenStreetMap\b/i.test(s.layer || "")) return { kind: "xyz", url: OSM_TILES.url, osm: true };
  if (!s.atlas_id || !s.service_url || !/^https?:\/\//i.test(s.service_url)) return null;
  let u;
  try { u = new URL(s.service_url); } catch { return null; }
  const t = String(s.service_type || "");
  if (/^ArcGIS (feature|map) service$/.test(t)) {
    // The service, not one layer of it: …/FeatureServer/3 > …/FeatureServer.
    const m = u.pathname.match(/^(.*?\/(?:FeatureServer|MapServer))(?:\/\d+)?\/?$/i);
    if (!m) return null;
    return { kind: "arcgis", url: `${u.origin}${m[1]}`, service: decodeURIComponent(m[1].split("/").slice(-2, -1)[0] || "") };
  }
  if (t === "WFS") {
    for (const k of [...u.searchParams.keys()]) if (OGC_PARAMS.has(k.toLowerCase())) u.searchParams.delete(k);
    return { kind: "wfs", url: u.toString().replace(/\?$/, ""), version: "auto" };
  }
  if (t === "OGC API Features") {
    // The atlas gives the collection; the connection is the landing page.
    const p = u.pathname.replace(/\/$/, ""), k = p.lastIndexOf("/collections/");
    if (k < 0) return null;
    return { kind: "wfs", url: `${u.origin}${p.slice(0, k)}`, version: "OGC_API_FEATURES" };
  }
  return null;
}

// What goes in each file, and what was left out and why. One connection per address; its name lists the layers the
// run read from it. Names start "Tobler · " so they sit together in QGIS and are easy to find and delete.
export function qgisConnections(sourceRows) {
  const byUrl = new Map();
  const skipped = [];
  for (const s of sourceRows || []) {
    const c = connectionOf(s);
    if (!c) {
      if (s?.layer) skipped.push({ layer: s.layer, why: !s.atlas_id ? (s.service_lookup || "not from Tobler's data catalogue") : s.service_lookup || (s.service_url ? `no QGIS connection for ${s.service_type || "this kind of service"}` : "no service address") });
      continue;
    }
    const key = `${c.kind}|${c.version || ""}|${c.url}`;
    if (!byUrl.has(key)) byUrl.set(key, { ...c, publisher: s.publisher || "", layers: [] });
    const x = byUrl.get(key);
    if (!x.layers.includes(s.layer)) x.layers.push(s.layer);
    if (!x.publisher && s.publisher) x.publisher = s.publisher;
  }
  const conns = [...byUrl.values()];
  // Names must be unique within a type (QGIS keys connections by name).
  const nameOf = (c) => {
    if (c.osm) return "Tobler · OpenStreetMap · standard map (live)";
    const what = c.kind === "arcgis" && c.service ? c.service.replace(/_/g, " ") : c.layers.length === 1 ? c.layers[0] : `${c.layers.length} layers`;
    return `Tobler · ${c.publisher || new URL(c.url).hostname} · ${what}`.replace(/\s+/g, " ").slice(0, 120);
  };
  const used = new Map();
  for (const c of conns) {
    let n = nameOf(c), i = 2;
    const k = (x) => `${c.kind}|${x}`;
    while (used.has(k(n))) n = `${nameOf(c)} (${i++})`;
    used.set(k(n), true);
    c.name = n;
  }
  const doc = (root, tag, rows) => rows.length ? `<!DOCTYPE connections>\n<${root} version="1.0">\n${rows.map((r) => `  <${tag} ${attrs(r)}/>`).join("\n")}\n</${root}>\n` : null;
  const of = (kind) => conns.filter((c) => c.kind === kind);
  const files = {};
  const arcgis = doc("qgsARCGISFEATURESERVERConnections", "arcgisfeatureserver", of("arcgis").map((c) => ({ name: c.name, url: c.url })));
  const wfs = doc("qgsWFSConnections", "wfs", of("wfs").map((c) => ({ name: c.name, url: c.url, version: c.version, pagingenabled: "true", pagesize: "", maxnumfeatures: "", ignoreAxisOrientation: "0", invertAxisOrientation: "0" })));
  const xyz = doc("qgsXYZTilesConnections", "xyztiles", of("xyz").map((c) => ({ name: c.name, url: c.url, zmin: OSM_TILES.zmin, zmax: OSM_TILES.zmax, tilePixelRatio: "0" })));
  if (arcgis) files["qgis-connections-arcgis.xml"] = arcgis;
  if (wfs) files["qgis-connections-wfs.xml"] = wfs;
  if (xyz) files["qgis-connections-osm.xml"] = xyz;
  return { files, connections: conns.map(({ kind, name, url, version, layers }) => ({ kind, name, url, ...(version ? { version } : {}), layers })), skipped };
}

// README lines for the connection files (js/datapack.js puts them under their own heading).
const FILE_OF = { arcgis: "qgis-connections-arcgis.xml", wfs: "qgis-connections-wfs.xml", xyz: "qgis-connections-osm.xml" };
const WHERE = {"qgis-connections-arcgis.xml": "ArcGIS REST Servers", "qgis-connections-wfs.xml": "WFS / OGC API - Features", "qgis-connections-osm.xml": "XYZ Tiles" };
export function connectionsReadme({ files, connections, skipped }, { osmAsOf = "" } = {}) {
  const names = Object.keys(files);
  if (!names.length) return ["- None: no service the analysis read has a public address QGIS can connect to."];
  const L = [];
  const n = connections.length;
  L.push(`- ${n} connection${n === 1 ? "" : "s"} to the services the analysis read, for browsing them in QGIS and checking the analysis against them. In QGIS's Browser panel, right-click the type named below, choose Load Connections…, pick the file and select all. They're named "Tobler · …"; delete them the same way when you're done.`);
  for (const f of names) L.push(`  - ${f}: under ${WHERE[f]} (${connections.filter((c) => FILE_OF[c.kind] === f).length}).`);
  L.push("- Each connection is the whole service, so you'll see layers around the ones the analysis used; sources.csv names the layer each check read.");
  L.push("- These are the services as they are now. A publisher may have changed a layer since the analysis, so a difference isn't necessarily an error in it.");
  if (connections.some((c) => c.kind === "xyz")) L.push(`- OpenStreetMap: Tobler reads its own copy${osmAsOf ? ` (data as of ${osmAsOf})` : ""}; the connection is OpenStreetMap's public standard map, as it is today. It's a picture to compare against; the features the analysis found are in the GeoPackage. Map data © OpenStreetMap contributors, ODbL 1.0; use the tiles under OpenStreetMap's tile usage policy.`);
  if (skipped.length) L.push(`- Not included: ${skipped.map((s) => `${s.layer} (${s.why})`).join("; ")}.`);
  return L;
}
