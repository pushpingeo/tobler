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
  const listed = new Map(); // fid → [check ids], in plan order
  for (const c of checks) for (const f of c.features || []) if (f?.fid) { const k = up(f.fid); if (!listed.has(k)) listed.set(k, []); if (!listed.get(k).includes(c.id)) listed.get(k).push(c.id); }
  const viaQuery = (row) => {
    const ids = [];
    for (const q of row?.queries || []) for (const { check } of byQuery.get(q) || []) if (!ids.includes(check.id)) ids.push(check.id);
    return checks.map((c) => c.id).filter((id) => ids.includes(id));
  };
  const checksOf = (row) => { const l = listed.get(up(row?.fid)); return l?.length ? [...l] : viaQuery(row); };
  const checkOf = (row) => { const l = listed.get(up(row?.fid)); if (l?.length) return l[0]; const q = viaQuery(row); return q.length === 1 ? q[0] : null; };
  const rows = evidenceRows(record);
  const rowsOf = (id) => {
    const c = checks.find((x) => x.id === id);
    if (!c) return [];
    const fids = new Set((c.features || []).map((f) => up(f?.fid)).filter(Boolean));
    const qs = new Set(srcsOf(c).map((s) => s.query).filter(Boolean));
    return rows.filter((p) => fids.has(up(p.fid)) || (p.queries || []).some((q) => qs.has(q)));
  };
  // Every check that read the row (listed or held by its queries), for a flag citing a whole check: rowsOf's reading.
  const readBy = (row) => { const l = listed.get(up(row?.fid)) || []; return checks.map((c) => c.id).filter((id) => l.includes(id) || viaQuery(row).includes(id)); };
  const flagsOf = flagsBy(flags, readBy);
  const flagOf = firstFlag(flags, readBy);
  // A query's own source: a check's sources[] row, or a layer no check names (q:in:<atlas id>).
  const sourceOfQuery = (q) => {
    if (!q) return null;
    const hit = byQuery.get(q)?.[0];
    if (hit) return hit.source;
    const m = /^q:in:(.+)$/.exec(q);
    return m ? { atlas_id: m[1], query: q } : null;
  };
  const sourceOf = (row) => {
    for (const q of row?.queries || []) { const hit = byQuery.get(q)?.[0]; if (hit) return hit.source; }
    // A layer no check names: brought in (q:in:<atlas id>) or the analyst's own (q:an:<dataset id>, no atlas id here).
    const q = (row?.queries || [])[0];
    if (!q) return null;
    const m = /^q:in:(.+)$/.exec(q);
    return { ...(m ? { atlas_id: m[1] } : {}), dataset: row.dataset || "", publisher: row.publisher || "", licence: row.licence || "", query: q };
  };
  return { legacy: false, checksOf, checkOf, rowsOf, flagsOf, flagOf, sourceOf, sourceOfQuery, layerKey };
}

// The key a source is one layer by, for tables of sources and the licence rule: its atlas id; else, for a tool with no
// layer of its own (boundaries, elevation) or a row with no id, its tool and title.
export const layerKey = (s) => (s?.atlas_id ? `atlas:${s.atlas_id}` : `${s?.tool || ""}|${s?.dataset || ""}`);

// Flags citing a row, in flag order: by its fid, or by a check that read it (a finding citing a whole check takes
// every feature that check read).
function flagsBy(flags, readBy) {
  return (row) => {
    const out = [];
    const mine = readBy(row);
    for (const fl of flags) {
      const byFid = (fl.fids || []).some((x) => up(x) === up(row?.fid)) || (fl.evidence || []).some((e) => e.fid && up(e.fid) === up(row?.fid));
      const byCheck = (fl.evidence || []).some((e) => e.check && mine.includes(e.check));
      if ((byFid || byCheck) && fl.id && !out.includes(fl.id)) out.push(fl.id);
    }
    return out;
  };
}
function firstFlag(flags, readBy) {
  const idOf = (fl, i) => fl.id || `F-${String(i + 1).padStart(2, "0")}`;
  return (row) => {
    const i = flags.findIndex((fl) => (fl.fids || []).some((x) => up(x) === up(row?.fid)) || (fl.evidence || []).some((e) => e.fid && up(e.fid) === up(row?.fid)));
    if (i >= 0) return { flag_rank: i, flag: idOf(flags[i], i) };
    const mine = readBy(row);
    const j = flags.findIndex((fl) => (fl.evidence || []).some((e) => e.check && mine.includes(e.check)));
    return j >= 0 ? { flag_rank: j, flag: idOf(flags[j], j) } : null;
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
