// Joins: the one owner of "which check, flag and source is this evidence row about?" (the entity, step 4;
// CLAUDE.md invariant 13: outputs join by entity or query id, never by dataset title).
//
// A run record holds three things that point at each other:
//   - evidence rows (record.features, role "evidence"): fid, and queries, every answer that held the row;
//   - checks (tobler_run.checks): sources[] each with its query, and features[] each with the fid it became;
//   - flags (tobler_run.flags): fids, and evidence[] citing a row (fid) or a whole check (check).
// Every output asks here; none joins itself. A GIS analogy: this is the one relationship class between the feature
// class (evidence) and the two tables (checks, flags), so nobody writes their own join on a name column.
//
// Records from before step 4 (share links and stored runs at tobler-run/2) carry no query ids, so they are joined by
// dataset title, as they always were: legacyTitleJoin. That path is permanent: a long link never expires.

const up = (v) => String(v ?? "").toUpperCase();
const srcsOf = (c) => (c?.sources?.length ? c.sources : c?.source ? [c.source] : []).filter(Boolean);
const evidenceRows = (record) => (record?.features || []).filter((f) => f?.properties?.role === "evidence").map((f) => f.properties);

// Whether a record carries query ids (written since step 4). One query anywhere is enough: every answer has one since.
export function hasQueryIds(record) {
  const r = record?.tobler_run || {};
  if ((r.checks || []).some((c) => srcsOf(c).some((s) => s.query))) return true;
  if ((r.checked || []).some((c) => c?.query)) return true;
  return evidenceRows(record).some((p) => Array.isArray(p.queries) && p.queries.length);
}

// The joins for one record. Returns:
//   checksOf(row)  check ids the row belongs to, in plan order: the checks that list its fid among their features,
//                  then (only if none does) the checks whose sources asked a query that held it;
//   checkOf(row)   one check id or null: the first that lists it; else the one check whose query held it (two checks
//                  sharing a query can't be told apart, so neither is picked; today's dsCheck rule);
//   rowsOf(id)     the evidence rows a check read: those it lists, and every row its queries held (beyond its reach too);
//   flagsOf(row)   ids of the flags that cite the row, by fid or by citing a check it belongs to, in flag order;
//   flagOf(row)    { flag, flag_rank } of the first flag that cites it by fid, else the first that cites its check;
//   sourceOf(row)  the source row (a check's sources[] entry) it came from, or for a layer no check names (brought in,
//                  the analyst's), { atlas_id?, dataset, publisher, licence, query }; null when nothing says;
//   sourceOfQuery(q)  the source a query asked (a checked[] row's query), or null;
//   layerKey(src)  the key a source is one layer by: its atlas id, else tool and title (tools with no layer of their own);
//                  in a record without ids, its title, everywhere, as before;
//   legacy         true when the record has no query ids and these are title joins.
export function runJoins(record) {
  if (!hasQueryIds(record)) return legacyTitleJoin(record);
  const r = record?.tobler_run || {};
  const checks = r.checks || [];
  const flags = r.flags || [];
  const byQuery = new Map(); // query → [{ check, source }]
  for (const c of checks) for (const s of srcsOf(c)) if (s.query) { if (!byQuery.has(s.query)) byQuery.set(s.query, []); byQuery.get(s.query).push({ check: c, source: s }); }
  const order = new Map(checks.map((c, i) => [c.id, i]));
  const inOrder = (ids) => [...ids].sort((a, b) => order.get(a) - order.get(b));
  const listed = new Map(); // fid → [check ids], in plan order
  // A link keeps the first ten of a check's features, and fids_also: the other ones whose shapes travel (a flag's
  // evidence), so a row stays its listing check's in a link as in the run (Fable, step 4 review: two checks sharing a
  // query named the first in the link and the listing one in the run).
  for (const c of checks) for (const fid of [...(c.features || []).map((f) => f?.fid), ...(c.fids_also || [])]) if (fid) { const k = up(fid); if (!listed.has(k)) listed.set(k, []); if (!listed.get(k).includes(c.id)) listed.get(k).push(c.id); }
  const viaQuery = (row) => {
    const ids = new Set();
    for (const q of row?.queries || []) for (const { check } of byQuery.get(q) || []) ids.add(check.id);
    return inOrder(ids);
  };
  const checksOf = (row) => { const l = listed.get(up(row?.fid)); return l?.length ? [...l] : viaQuery(row); };
  const checkOf = (row) => { const l = listed.get(up(row?.fid)); if (l?.length) return l[0]; const q = viaQuery(row); return q.length === 1 ? q[0] : null; };
  const rows = evidenceRows(record);
  const rowsOf = (id) => {
    const c = checks.find((x) => x.id === id);
    if (!c) return [];
    const qs = new Set(srcsOf(c).map((s) => s.query).filter(Boolean));
    return rows.filter((p) => (listed.get(up(p.fid)) || []).includes(id) || (p.queries || []).some((q) => qs.has(q)));
  };
  // Every check that read the row (listed or held by its queries), for a flag citing a whole check: rowsOf's reading.
  const readBy = (row) => inOrder(new Set([...(listed.get(up(row?.fid)) || []), ...viaQuery(row)]));
  const flagsOf = flagsBy(flags, readBy);
  const flagOf = firstFlag(flags, readBy);
  // A query's own source: a check's sources[] row; a layer no check names, by its atlas id (q:in:<atlas id>) or, with
  // none, by the query itself (the analyst's q:an:<dataset id>, a boundary source): never by its title (Fable).
  const sourceOfQuery = (q) => {
    if (!q) return null;
    const hit = byQuery.get(q)?.[0];
    if (hit) return hit.source;
    const m = /^q:in:(.+)$/.exec(q);
    return m ? { atlas_id: m[1], query: q } : { query: q };
  };
  const sourceOf = (row) => {
    for (const q of row?.queries || []) { const hit = byQuery.get(q)?.[0]; if (hit) return hit.source; }
    // A layer no check names: brought in (q:in:<atlas id>) or the analyst's own (q:an:<dataset id>, no atlas id here).
    const q = (row?.queries || [])[0];
    if (!q) return null;
    return { ...sourceOfQuery(q), dataset: row.dataset || "", publisher: row.publisher || "", licence: row.licence || "" };
  };
  return { legacy: false, checksOf, checkOf, rowsOf, flagsOf, flagOf, sourceOf, sourceOfQuery, layerKey };
}

// The key a source is one layer by, for tables of sources and the licence rule: its atlas id; else its query (OSM by
// kind, a boundary source, the analyst's own layer; Fable: two of the analyst's layers with one title were one licence
// rule); else, for a tool's joined source (boundaries, elevation) or a row with no id, its tool and title.
export const layerKey = (s) => (s?.atlas_id ? `atlas:${s.atlas_id}` : s?.query && !s?.tool ? `q|${s.query}` : `${s?.tool || ""}|${s?.dataset || ""}`);

// Whether two rows of a list are one feature in parts (the card's and the map key's "2 parts"; Rob, 24 Nov): the same
// entity; else the same name from the same answer (any query in common); else, with no ids at all (the conversation's
// own finds, a class list), the same name and layer name, as before step 4. Two entities are never one.
export function sameFeatureInParts(a, b, layerName = (x) => String(x.dataset || x.publisher || "")) {
  // A row can be in several checks' entities (evidence rows carry entities, plural): one in common is enough.
  const ea = [a.entity, ...(a.entities || [])].filter(Boolean), eb = [b.entity, ...(b.entities || [])].filter(Boolean);
  if (ea.length || eb.length) return ea.some((e) => eb.includes(e));
  if (!a.name || String(a.name).toLowerCase() !== String(b.name || "").toLowerCase()) return false;
  const qa = a.queries || [], qb = b.queries || [];
  if (qa.length || qb.length) return qa.some((q) => qb.includes(q));
  return layerName(a).toLowerCase() === layerName(b).toLowerCase();
}

// Flags citing a row, in flag order: by its fid, or by a check that read it (a finding citing a whole check takes
// every feature that check read).
// Indexed once per record (Fable: scanning every flag for every row cost seconds over a map series on a phone).
function flagIndex(flags) {
  const byFid = new Map(), byCheck = new Map();
  const put = (m, k, i) => { if (!m.has(k)) m.set(k, []); if (m.get(k).at(-1) !== i) m.get(k).push(i); };
  flags.forEach((fl, i) => {
    for (const x of fl.fids || []) if (x) put(byFid, up(x), i);
    for (const e of fl.evidence || []) { if (e.fid) put(byFid, up(e.fid), i); if (e.check) put(byCheck, e.check, i); }
  });
  return { byFid, byCheck };
}
function flagsBy(flags, readBy) {
  const ix = flagIndex(flags);
  return (row) => {
    const at = new Set(ix.byFid.get(up(row?.fid)) || []);
    for (const c of readBy(row)) for (const i of ix.byCheck.get(c) || []) at.add(i);
    return [...at].sort((a, b) => a - b).map((i) => flags[i].id).filter((id, k, all) => id && all.indexOf(id) === k);
  };
}
function firstFlag(flags, readBy) {
  const ix = flagIndex(flags);
  const idOf = (i) => flags[i].id || `F-${String(i + 1).padStart(2, "0")}`;
  return (row) => {
    const i = ix.byFid.get(up(row?.fid))?.[0];
    if (i != null) return { flag_rank: i, flag: idOf(i) };
    const j = Math.min(...readBy(row).map((c) => ix.byCheck.get(c)?.[0] ?? Infinity));
    return Number.isFinite(j) ? { flag_rank: j, flag: idOf(j) } : null;
  };
}

// The joins for a record with no query ids (tobler-run/2 and older): by dataset title, as before step 4. Two layers
// with one title share a check here; that is what those records can say, and it is kept, not guessed past.
export function legacyTitleJoin(record) {
  const r = record?.tobler_run || {};
  const checks = r.checks || [];
  const flags = r.flags || [];
  const listed = new Map();
  for (const c of checks) for (const f of c.features || []) if (f?.fid) listed.set(up(f.fid), [...(listed.get(up(f.fid)) || []), c.id]);
  const byTitle = new Map(); // dataset title → [{ check, source }]
  for (const c of checks) for (const s of srcsOf(c)) if (s.dataset) { if (!byTitle.has(s.dataset)) byTitle.set(s.dataset, []); byTitle.get(s.dataset).push({ check: c, source: s }); }
  const viaTitle = (row) => [...new Set((byTitle.get(row?.dataset) || []).map((x) => x.check.id))];
  const checksOf = (row) => { const l = listed.get(up(row?.fid)); return l?.length ? [...new Set(l)] : viaTitle(row); };
  const checkOf = (row) => { const l = listed.get(up(row?.fid)); if (l?.length) return l.at(-1); const t = viaTitle(row); return t.length === 1 ? t[0] : null; };
  const rows = evidenceRows(record);
  const rowsOf = (id) => {
    const c = checks.find((x) => x.id === id);
    if (!c) return [];
    const ds = new Set(srcsOf(c).map((s) => s.dataset).filter(Boolean));
    return rows.filter((p) => ds.has(p.dataset));
  };
  const sourceOf = (row) => byTitle.get(row?.dataset)?.[0]?.source || (row?.dataset ? { dataset: row.dataset, publisher: row.publisher || "", licence: row.licence || "" } : null);
  // A flag citing a whole check took every feature of the check's datasets (mapsheet, data pack): rowsOf's reading.
  const readBy = (row) => [...new Set([...(listed.get(up(row?.fid)) || []), ...viaTitle(row)])];
  // A layer is its title here, everywhere (sources tables, the licence rule): one key for every reader of the record.
  return { legacy: true, checksOf, checkOf, rowsOf, flagsOf: flagsBy(flags, readBy), flagOf: firstFlag(flags, readBy), sourceOf, sourceOfQuery: () => null, layerKey: (s) => `|${s?.dataset || ""}` };
}

// Rows sharing any entity, as groups (union-find; the one reading of "which rows are one thing" for outputs). rows:
// evidence rows' properties. Returns the groups, each a list of rows. Used by entityGroups and by js/lines.js (a
// line's key), so the run card, re-assess and the link count lines as the pack and the sheet show things.
export function partsByEntity(rows = []) {
  const parent = rows.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const firstOf = new Map();
  rows.forEach((p, i) => { for (const e of p.entities || []) { if (firstOf.has(e)) parent[find(i)] = find(firstOf.get(e)); else firstOf.set(e, i); } });
  const byRoot = new Map();
  rows.forEach((p, i) => { const r = find(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(p); });
  return byRoot;
}
// Each row's group id: the group's lowest entity id; a row in no entity has none (null).
export function entityIdOfRows(rows = []) {
  const out = new Map();
  for (const ps of partsByEntity(rows).values()) {
    const id = [...new Set(ps.flatMap((p) => p.entities || []))].sort()[0] || null;
    for (const p of ps) out.set(p, id);
  }
  return out;
}

// Which evidence rows are one entity (the entity, step 6): the partition every output shows parts by (the data pack's
// rows, the report's and the map sheet's labels), so a count of 1 never sits beside three rows. Rows sharing any entity
// are one group (union-find: a row can be in two checks' entities, and two checks can group one layer differently;
// Fable), as sameFeatureInParts reads them. A row with no entity (beyond every check's reach, brought in, the analyst's
// own, a tobler-run/2 record) is a group of its own. Works on a run and on a /3 link (its rows keep entities).
// Returns Map(fid → { id, head, fids }): id the group's lowest entity id (or the row's fid), head the fid a check lists
// for it (else its nearest part), fids every part, nearest first.
export function entityGroups(record) {
  const rows = evidenceRows(record);
  const byRoot = partsByEntity(rows);
  const listed = new Set();
  for (const c of record?.tobler_run?.checks || []) for (const f of c.features || []) if (f?.fid) listed.add(up(f.fid));
  const out = new Map();
  for (const ps of byRoot.values()) {
    ps.sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9) || String(a.fid).localeCompare(String(b.fid), "en", { numeric: true }));
    const ents = [...new Set(ps.flatMap((p) => p.entities || []))].sort();
    const head = (ps.find((p) => listed.has(up(p.fid))) || ps[0]).fid;
    const g = { id: ents[0] || `row:${ps[0].fid}`, head, fids: ps.map((p) => p.fid) };
    for (const p of ps) out.set(p.fid, g);
  }
  return out;
}

// The evidence rows that only the land-itself checks read (map: "site" on the run's check: radon, farmland grade, peat;
// Rob, 9 Dec): not drawn on the workspace map, the MCP map or the sheet around the site. A row any other check counts,
// or that no check counts (a search's finding), is drawn. A run from before 9 Dec has no such checks, so nothing changes.
export function siteOnlyFids(record) {
  const checks = record?.tobler_run?.checks || [];
  const siteChecks = new Set(checks.filter((c) => c.map === "site").map((c) => c.id));
  const out = new Set();
  if (!siteChecks.size) return out;
  const J = runJoins(record);
  for (const f of record.features || []) {
    const p = f.properties || {};
    if (p.role !== "evidence") continue;
    const ids = J.checksOf(p);
    if (ids.length && ids.every((id) => siteChecks.has(id))) out.add(p.fid);
  }
  return out;
}

// The topics with something of the land itself on the site (Rob, 9 Dec 20:13): a land-itself row (siteOnlyFids) that
// is within, crosses, covers or touches the site. Such a topic gets its report map and series sheet even with no flag,
// so the farmland grade is on a map when nothing in land use was flagged. In the order of the run's checks (the card's).
const ON_SITE = new Set(["within", "crosses", "covers"]);
export function landItselfTopics(record, topicOf) {
  const only = siteOnlyFids(record);
  const out = [];
  if (!only.size) return out;
  for (const f of record.features || []) {
    const p = f.properties || {};
    if (!only.has(p.fid)) continue;
    if (!(ON_SITE.has(p.relation) || p.distance_km === 0)) continue;
    const t = topicOf(p.theme);
    if (t && !out.includes(t)) out.push(t);
  }
  const at = (t) => { const i = (record.tobler_run?.checks || []).findIndex((c) => topicOf(c.topic) === t); return i < 0 ? 1e9 : i; };
  return out.sort((a, b) => at(a) - at(b));
}
