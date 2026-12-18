// The Data tab (the shell's tabs, 18 Dec): what a run read, as two tables a consultant would otherwise build by hand,
// and the data pack's download. The rows are the data pack's own (js/datapack.js checkTableRows, sourceTableRows), so
// the tab, checks.csv and sources.csv can't say different things; the words in them are the statement's
// (js/statement.js) as the report and the pack give them. Read from the full record the page holds.
import { el } from "./chat.js";
import { asset } from "./state.js";
import { checkTableRows, sourceTableRows } from "../datapack.js";
import { checksView } from "../checks.js";
import { savePack } from "../runbar.js";
import * as U from "../units.js";

const COMPLETE = { complete: "Complete", capped: "Capped: a sample", partial: "Partial", failed: "Failed" };
const STATE = { found: "found", none: "none found", "not checked": "not checked" };
const metres = (m) => (m == null ? "" : U.dist(m / 1000));

function table(cols, rows, cls) {
  const wrap = el("div", null, "table-wrap");
  const t = el("table", null, cls);
  const hr = el("tr");
  for (const [, label] of cols) hr.append(el("th", label));
  t.append(el("thead"), el("tbody"));
  t.tHead.append(hr);
  for (const row of rows) {
    const tr = el("tr");
    if (row._cls) tr.className = row._cls;
    for (const [k] of cols) tr.append(el("td", row[k] ?? ""));
    t.tBodies[0].append(tr);
  }
  wrap.append(t);
  return wrap;
}

/** Draw the Data view for a run entry ({ record }) into box. */
export function paintData(box, entry) {
  const record = entry.record;
  const r = record.tobler_run;
  const out = [];
  const cv = checksView(r);
  const intro = el("div", null, "dt-intro");
  intro.append(el("h2", "What this screen read"));
  const checks = checkTableRows(record);
  const sources = sourceTableRows(record);
  // No count of layers here: the card's "Sources read" counts each read, this table each layer once.
  intro.append(el("p", `${cv ? `${cv.summary}. ` : ""}Every check, then every layer read with its publisher and licence: the same rows as checks.csv and sources.csv in the download. "Not checked" is not the same as "none found".`));
  const dl = el("button", null, "chip primary dt-download"); dl.type = "button"; dl.dataset.op = "data-download";
  dl.append(el("span", null, "ic ic-download"), document.createTextNode(" Download data"));
  dl.title = "A zip for your own GIS: a GeoPackage, the tables as CSVs and a QGIS project";
  const status = el("p", null, "dt-status"); status.setAttribute("role", "status");
  dl.addEventListener("click", async () => {
    dl.disabled = true;
    try {
      const got = await savePack(record, { full: true, asset: (p) => fetch(asset(p)).then((x) => { if (!x.ok) throw new Error(`${p}: ${x.status}`); return x.json(); }), status: (t) => { status.textContent = t; } });
      box.dataset.pack = got.name;
    } catch (e) { status.textContent = `The pack couldn't be made: ${e.message || e}`; }
    finally { dl.disabled = false; }
  });
  intro.append(dl, status);
  out.push(intro);

  if (checks.length) {
    out.push(el("h3", "Checks"));
    const rows = checks.map((c) => ({
      topic: c.topic, check: c.must ? `${c.check} (must)` : c.check, result: c.result || STATE[c.state] || c.state,
      complete: c.query_completeness ? `${COMPLETE[c.query_completeness] || c.query_completeness}${c.query_reason ? `: ${c.query_reason}` : ""}` : "",
      reach: metres(c.looked_out_to_m), source: c.source,
      _cls: c.state === "not checked" ? "nc" : c.state === "found" ? "found" : "",
    }));
    out.push(table([["topic", "Topic"], ["check", "Check"], ["result", "Result"], ["complete", "Was the answer everything?"], ["reach", "Looked out to"], ["source", "Layer"]], rows, "dt-checks"));
  }
  if (sources.length) {
    out.push(el("h3", "Layers and licences"));
    const rows = sources.map((s) => ({ layer: s.layer, publisher: s.publisher, licence: s.licence, cls: s.licence_class, positions: [s.positions, s.positions_accuracy_m != null ? `±${s.positions_accuracy_m} m` : ""].filter(Boolean).join(", "), used: s.used_by_checks }));
    out.push(table([["layer", "Layer"], ["publisher", "Publisher"], ["licence", "Licence"], ["cls", "Licence class"], ["positions", "Positions"], ["used", "Used by"]], rows, "dt-sources"));
  }
  if (!checks.length && !sources.length) out.push(el("p", "This screen kept no table of what it read."));
  box.replaceChildren(...out);
}
