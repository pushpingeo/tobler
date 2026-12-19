// The Data tab (the shell's tabs, 18 Dec): what a run read, as two tables a consultant would otherwise build by hand,
// and the data pack's download. Each check's row leads with its topic's swatch; the headings sort; Save as PDF prints
// the two tables alone (U10, 19 Dec). The rows are the data pack's own (js/datapack.js checkTableRows, sourceTableRows), so
// the tab, checks.csv and sources.csv can't say different things; the words in them are the statement's
// (js/statement.js) as the report and the pack give them. Read from the full record the page holds.
import { el } from "./chat.js";
import { markStates } from "../statebadge.js";
import { asset } from "./state.js";
import { checkTableRows, sourceTableRows } from "../datapack.js";
import { checksView } from "../checks.js";
import { savePack } from "../runbar.js";
import * as U from "../units.js";
import { topicInfo } from "../findings.js";
import { layerRows, removeLayer } from "../placelayers.js";
import { statementOf, line } from "../statement.js";
import { saveSoon } from "./projects.js";

const COMPLETE = { complete: "Complete", capped: "Capped: a sample", partial: "Partial", failed: "Failed" };
const STATE = { found: "found", none: "none found", "not checked": "not checked" };
const metres = (m) => (m == null ? "" : U.dist(m / 1000));
const words = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

// The checks' default order (U10, Rob 19 Dec: "distance order by default"): what was found, nearest first; then what
// was found with no distance to it; then none found; then not checked. Ties keep the data pack's order, so a sort can
// always be undone. The Result heading sorts by this, since it's the order of the results; the distance is the one
// the statement gives (nearest_m), never measured here.
const RANK = { found: 0, none: 2, "not checked": 3 };
const distanceKey = (c) => [c.state === "found" && c.nearest_m == null ? 1 : RANK[c.state] ?? 4, c.nearest_m ?? Infinity];

function compare(a, b) {
  if (Array.isArray(a)) { for (let i = 0; i < a.length; i++) { const d = compare(a[i], b[i]); if (d) return d; } return 0; }
  if (typeof a === "number" || typeof b === "number") return (a ?? Infinity) - (b ?? Infinity);
  // Empty cells last either way round would need two rules; last when ascending is enough.
  if (!a !== !b) return a ? -1 : 1;
  return words.compare(String(a), String(b));
}

// A table whose headings sort it (U10): tap or press a heading to sort by it, again to reverse. Each column is
// [key, label, sortKey?]; sortKey(row) gives what's compared (the cell's text by default). sorted: the column it starts
// sorted by, ascending, or null for the rows' own order. The swatch (row._swatch) leads the first cell: the topic's
// colour, the same square as the map key and the popups; hidden from screen readers, as the topic is said in words.
function table(cols, rows, cls, sorted = null) {
  const wrap = el("div", null, "table-wrap");
  const t = el("table", null, cls);
  const hr = el("tr");
  const S = { key: sorted, dir: 1 };
  const ths = cols.map(([key, label, , opts = {}]) => {
    const th = el("th"); th.scope = "col"; th.dataset.key = key;
    if (opts.nosort) { th.append(el("span", label, opts.sr ? "sr" : "dt-plain")); hr.append(th); return th; }
    const b = el("button", null, "dt-sort"); b.type = "button";
    b.append(el("span", label), el("span", null, "dt-arrow"));
    b.addEventListener("click", () => { S.dir = S.key === key ? -S.dir : 1; S.key = key; paint(); });
    th.append(b);
    hr.append(th);
    return th;
  });
  t.append(el("thead"), el("tbody"));
  t.tHead.append(hr);
  const trs = rows.map((row, i) => {
    const tr = el("tr");
    if (row._cls) tr.className = row._cls;
    cols.forEach(([k, label], j) => {
      const td = el("td");
      td.dataset.label = /\?$/.test(label) ? `${label} ` : `${label}: `; // the phone's stacked rows name each cell
      if (j === 0 && row._swatch) { const sw = el("span", null, "swatch"); sw.style.background = row._swatch; sw.setAttribute("aria-hidden", "true"); td.append(sw); }
      // Not checked, a sample and "at least" drawn as everywhere else (U2, js/statebadge.js); the words are the same.
      if (k === "result") td.append(markStates(row[k] ?? ""));
      else if (k === "complete" && row._part) { const [head, ...rest] = String(row[k]).split(":"); td.append(Object.assign(el("span", head, "qual q-part")), document.createTextNode(rest.length ? `:${rest.join(":")}` : "")); }
      else if (row[k] instanceof Node) td.append(row[k]);
      else td.append(document.createTextNode(row[k] ?? ""));
      tr.append(td);
    });
    return { tr, row, i };
  });
  function paint() {
    const col = cols.find(([k]) => k === S.key);
    const key = col ? col[2] || ((r) => r[col[0]] ?? "") : null;
    const order = key ? [...trs].sort((a, b) => S.dir * compare(key(a.row), key(b.row)) || a.i - b.i) : trs;
    t.tBodies[0].replaceChildren(...order.map((x) => x.tr));
    for (const th of ths) {
      const on = th.dataset.key === S.key;
      if (on) th.setAttribute("aria-sort", S.dir > 0 ? "ascending" : "descending"); else th.removeAttribute("aria-sort");
      const arrow = th.querySelector(".dt-arrow");
      if (arrow) arrow.textContent = on ? (S.dir > 0 ? "↑" : "↓") : "";
    }
  }
  paint();
  wrap.append(t);
  return wrap;
}

// ---- This site's layers (the shell, step 2; Rob 19 Dec): the layers brought in for the site in focus, which every
// later screen and study of it reads (js/placelayers.js layerRows). Their latest reading is worded by the statement
// (js/statement.js statementOf and line), from the reading's values: a failed read is "not checked", a capped one is
// "at least" ("+") with no nearest, and a capped one with nothing in reach is "not checked", never "none"
// (invariant 12). How far it looked is the run's own (its `added` entry for the layer).
const day = (t) => (t ? new Date(t).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "");
function readingWords(row, records) {
  const rd = row.reading;
  if (!rd) return "not read by a screen yet";
  const rec = records.find((x) => x?.tobler_run?.id === rd.run);
  const a = (rec?.tobler_run.added || []).find((x) => x.atlas_id === row.atlas_id) || {};
  const base = { id: row.atlas_id, label: row.dataset };
  const st = rd.not_checked ? statementOf({ ...base, state: "not_checked", why: rd.not_checked })
    : rd.capped && !rd.count ? statementOf({ ...base, state: "not_checked", reason: "capped" })
    : statementOf({ ...base, state: rd.count ? "found" : "none", count: rd.count, capped: rd.capped, reach_km: a.within_km ?? 0, bands: [], nearest: rd.capped ? null : a.nearest?.[0] || null });
  return `${line(st, { units: U.getUnits(), nearest: !rd.capped })} (${[rd.run, day(rd.checked_at)].filter(Boolean).join(", ")})`;
}
function siteLayers(place, records, changed) {
  const rows = layerRows(place, records);
  if (!rows.length) return [];
  const live = rows.filter((x) => !x.removed_at), gone = rows.filter((x) => x.removed_at);
  const sec = el("section", null, "dt-site-layers");
  sec.append(el("h2", "This site's layers"), el("p", `Brought in for ${place.name || "this site"}. Every later screen and study of the site reads them; remove one and they stop.`, "dt-note"));
  if (live.length) {
    sec.append(table([["layer", "Layer"], ["publisher", "Publisher"], ["licence", "Licence"], ["for", "For"], ["brought", "Brought in", (x) => x._brought], ["reading", "Latest reading"], ["act", "Remove", null, { nosort: true, sr: true }]], live.map((l) => {
      const b = el("button", "Remove", "chip dt-remove"); b.type = "button"; b.dataset.op = "layer-remove"; b.dataset.atlas = l.atlas_id;
      b.setAttribute("aria-label", `Remove ${l.dataset} from ${place.name || "this site"}`);
      b.addEventListener("click", () => {
        if (!confirm(`Take ${l.dataset} off ${place.name || "this site"}? Later screens and studies won't read it. It stays listed here as removed.`)) return;
        if (removeLayer(place, l.atlas_id)) { saveSoon(); changed?.(); }
      });
      return { layer: l.dataset, publisher: l.publisher || "", licence: l.licence || "not stated", for: l.for || "", brought: [day(l.brought_at), l.from_run && `from ${l.from_run}`].filter(Boolean).join(", "),
        reading: readingWords(l, records), act: b, _brought: l.brought_at || "" };
    }), "dt-layers"));
  }
  if (gone.length) {
    sec.append(el("h3", "Taken off this site"));
    const ul = el("ul", null, "dt-removed");
    for (const l of gone) ul.append(el("li", `${l.dataset}${l.publisher ? ` (${l.publisher})` : ""}: removed ${day(l.removed_at)}. Later screens don't read it.`));
    sec.append(ul);
  }
  return [sec];
}

/** Draw the Data view into box: the site's own layers (opts.place, with the page's run records, opts.runs), then what
 *  the screen on show read (entry: { record }; null for a site with layers and no screen on show). */
export function paintData(box, entry, { place = null, runs: records = [], changed = null } = {}) {
  const layers = place ? siteLayers(place, records, changed) : [];
  if (!entry) { box.replaceChildren(...layers, el("p", "No screen of this site is on show. Choose one of its screens, or screen it, to see what it read.", "dt-note")); return; }
  const record = entry.record;
  const r = record.tobler_run;
  const out = [];
  const cv = checksView(r);
  const intro = el("div", null, "dt-intro");
  // Printed (Save as PDF), the tables need saying whose they are; on screen the view's head says it.
  const when = r.finished_at ? new Date(r.finished_at).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "";
  intro.append(el("p", [r.id, r.site?.name, when && `screened ${when}`].filter(Boolean).join(" · "), "dt-print-head"));
  intro.append(el("h2", "What this screen read"));
  const checks = checkTableRows(record);
  const sources = sourceTableRows(record);
  // No count of layers here: the card's "Sources read" counts each read, this table each layer once.
  intro.append(el("p", `${cv ? `${cv.summary}. ` : ""}Every check, then every layer read with its publisher and licence: the same rows as checks.csv and sources.csv in the download. "Not checked" is not the same as "none found".`));
  const dl = el("button", null, "chip primary dt-download"); dl.type = "button"; dl.dataset.op = "data-download";
  dl.append(el("span", null, "ic ic-download"), document.createTextNode(" Download data"));
  dl.title = "A zip for your own GIS: a GeoPackage, the tables as CSVs and a QGIS project";
  // Save as PDF (U10): the browser's print, with only the two tables on the page (css/workspace.css, body.print-data).
  const pdf = el("button", null, "chip dt-pdf"); pdf.type = "button"; pdf.dataset.op = "data-pdf";
  pdf.append(el("span", null, "ic ic-print"), document.createTextNode(" Save as PDF"));
  pdf.title = "Print the two tables, or save them as a PDF";
  pdf.addEventListener("click", () => {
    document.body.classList.add("print-data");
    addEventListener("afterprint", () => document.body.classList.remove("print-data"), { once: true });
    print();
  });
  const status = el("p", null, "dt-status"); status.setAttribute("role", "status");
  dl.addEventListener("click", async () => {
    dl.disabled = true;
    try {
      const got = await savePack(record, { full: true, asset: (p) => fetch(asset(p)).then((x) => { if (!x.ok) throw new Error(`${p}: ${x.status}`); return x.json(); }), status: (t) => { status.textContent = t; } });
      box.dataset.pack = got.name;
    } catch (e) { status.textContent = `The pack couldn't be made: ${e.message || e}`; }
    finally { dl.disabled = false; }
  });
  const acts = el("div", null, "dt-actions");
  acts.append(dl, pdf);
  intro.append(acts, status);
  out.push(intro);

  if (checks.length) {
    out.push(el("h3", "Checks"));
    // checkTableRows keeps the run's own order of checks, so the n-th row is the n-th check (its topic's colour).
    const rows = checks.map((c, i) => ({
      topic: c.topic, check: c.must ? `${c.check} (must)` : c.check, result: c.result || STATE[c.state] || c.state,
      complete: c.query_completeness ? `${COMPLETE[c.query_completeness] || c.query_completeness}${c.query_reason ? `: ${c.query_reason}` : ""}` : "",
      reach: metres(c.looked_out_to_m), source: c.source,
      _cls: c.state === "not checked" ? "nc" : c.state === "found" ? "found" : "",
      _part: c.query_completeness === "capped" || c.query_completeness === "partial",
      _swatch: topicInfo(r.checks?.[i]?.topic)?.colour || "", _distance: distanceKey(c), _reach: c.looked_out_to_m,
    }));
    out.push(table([["topic", "Topic"], ["check", "Check"], ["result", "Result", (x) => x._distance], ["complete", "Was the answer everything?"], ["reach", "Looked out to", (x) => x._reach], ["source", "Layer"]], rows, "dt-checks", "result"));
  }
  if (sources.length) {
    out.push(el("h3", "Layers and licences"));
    const rows = sources.map((s) => ({ layer: s.layer, publisher: s.publisher, licence: s.licence, cls: s.licence_class, positions: [s.positions, s.positions_accuracy_m != null ? `±${s.positions_accuracy_m} m` : ""].filter(Boolean).join(", "), used: s.used_by_checks }));
    out.push(table([["layer", "Layer"], ["publisher", "Publisher"], ["licence", "Licence"], ["cls", "Licence class"], ["positions", "Positions"], ["used", "Used by"]], rows, "dt-sources"));
  }
  if (!checks.length && !sources.length) out.push(el("p", "This screen kept no table of what it read."));
  box.replaceChildren(...layers, ...out);
}
