// The desk study's report in the reports' new shape, drawn (V3 and V7, 23 Dec 2026). What it says is js/deskreport.js's; this
// file lays it out, for screen, phone and paper. kit: the report page's own parts (js/reportpage.js), so the method, sources,
// licences, footer and map engine are the same code as today's report.
import * as D from "./deskreport.js";
import { editionStyle, NLS_CREDIT, PICTURE_KM } from "./oldmaps.js";
import { planSheet, sheetInputs, reportMapSvg } from "./mapsheet.js";
import { drawBasemap, basemapRenderer } from "./basemapwarp.js";
import { withinReach } from "./reach.js";

const FRAME_SITE = { x: 0, y: 0, w: 182, h: 150 };
const FRAME_OLD = { x: 0, y: 0, w: 182, h: 104 }; // two to an A4 page, with their captions
const FRAME_ONE = { ...FRAME_OLD, h: 165 }; // one edition has the page to itself
const LABEL_OLD_MM = 3.6;
// The site today shows the study's own distance, no further.
const TODAY_KM = 0.5;

export function drawDeskReport(record, kit) {
  const { el, U, main, state } = kit;
  // On paper and on the maps a linkage is a number, not a tool's code.
  const rec = { ...record, tobler_run: { ...record.tobler_run, flags: (record.tobler_run.flags || []).map((f, i) => ({ ...f, id: String(i + 1) })) } };
  const r = rec.tobler_run, s = r.site, dist = (km) => U.dist(km < 0.01 && km > 0 ? 0.01 : km);
  main.classList.add("desk");
  const sec = (cls, ...kids) => { const x = el("section", null, cls); x.append(...kids.filter(Boolean)); return x; };
  const head = (t, note) => { const x = el("header", null, "part"); x.append(el("h2", t)); if (note) x.append(el("p", note)); return x; };

  // 1. The answer.
  const o = D.opening(r, dist), links = D.linkages(r, dist), gaps = D.notChecked(r, kit.ask);
  const mast = el("header", null, "mast"), left = el("div"), right = el("div", null, "facts-line");
  left.append(el("p", r.study.label, "over"), el("h1", s.name || "Site"));
  const area = U.localise(/^[\d.,]+\s\S+(?=,|$)/.exec(String(s.summary || ""))?.[0] || "");
  for (const t of [area || null, s.nearest_town ? `Near ${s.nearest_town.name}` : null, kit.queried ? `Data read ${kit.queried}` : null].filter(Boolean)) right.append(el("span", t));
  if (kit.brand) right.prepend(kit.brand);
  mast.append(left, right);
  const lead = el("p", null, "lead"); lead.append(el("strong", o.lead), document.createTextNode(` ${U.localise(o.text)}`));
  const answer = sec("answer", mast, ...kit.notes, lead);
  if (links.length) {
    const list = el("ol", null, "linkages");
    for (const l of links) {
      const li = el("li"), fig = el("div", null, "figure"), body = el("div");
      fig.append(el("span", l.id, "num"), el("span", U.localise(l.figure).replace(/(\d) (?=k?m\b|mi\b|ft\b)/g, "$1\u00a0"), "far"));
      const h = el("h3", l.source); body.append(h);
      const route = el("p", null, "route");
      for (const [k, v] of [["Pathway", l.pathway], ["At risk", l.receptor]]) if (v) { const x = el("span"); x.append(el("b", `${k}: `), document.createTextNode(v)); route.append(x); }
      body.append(route, el("p", U.localise(l.why || l.risk)));
      if (l.next) { const n = el("p"); n.append(el("b", "Next: "), document.createTextNode(U.localise(l.next))); body.append(n); }
      h.append(el("span", `${l.rating ? `${l.rating.charAt(0).toUpperCase()}${l.rating.slice(1)} linkage` : "Linkage"}${l.confidence ? `, ${l.confidence} confidence` : ""}`, "rate"));
      li.append(fig, body); list.append(li);
    }
    answer.append(el("h2", links.length === 1 ? "The possible linkage" : "The possible linkages"), list);
  }
  if (gaps.length) {
    const p = el("p"); p.append(el("strong", `${D.listWords(gaps.map((g, i) => (i ? g.label.charAt(0).toLowerCase() + g.label.slice(1) : g.label)))} ${gaps.length === 1 ? "was" : "were"} not checked.`), document.createTextNode(" Not checked isn't the same as none found. The table says why, and who to ask."));
    answer.append(el("h2", "What we don't know"), p);
  }
  answer.append(el("p", `${links.length ? "Tobler's AI review wrote the words on each linkage. Everything else is measured by Tobler from published records. Where the two disagree, go by the measurements." : "Everything here is measured by Tobler from published records."} A desk study from open records, not advice or a survey.`, "who"));

  // 2. The site today.
  const picture = (cls, alt) => { const f = el("figure", null, `sheet ${cls}`), box = el("div", null, "face"); box.setAttribute("role", "img"); box.setAttribute("aria-label", alt); const cap = el("figcaption"); f.append(box, cap); return { f, box, cap }; };
  const today = picture("today", `Map of the site and what was found within ${dist(TODAY_KM)}`), key = el("ul", null, "key");
  today.f.append(key);
  const todaySec = sec("page", head("The site today", `What the records hold on the site and within ${dist(TODAY_KM)} of it.${links.length ? " Numbers are the linkages on page 1." : ""}`), today.f);

  // 3. The site on old maps.
  const editions = D.oldMapParts(rec), shown = [];
  const oldSec = editions.length ? sec("page old", head("The site on old maps", kit.oldMaps ? "One picture for each map edition read here, oldest first, all to the same frame. The site is outlined in red and each past use Tobler lists is ringed. Look for what isn't labelled: tips, tanks and sidings are often drawn without a word." : "The map editions read here, oldest first. The pictures aren't shown; each link opens the map.")) : null;
  for (const e of editions) {
    const n = e.found.length, note = n ? `${D.countWords(n, "past use").replace(/^./, (c) => c.toUpperCase())} found on this map within ${dist(reachOf(r))}.` : `No past use found on this map within ${dist(reachOf(r))}.`;
    const title = `Ordnance Survey, ${e.years}`;
    if (kit.oldMaps && e.tile_layer) {
      const p = picture("oldmap", `Old map of ${e.years} with the site outlined`);
      p.f.prepend(el("h3", title)); p.cap.textContent = `${note} ${NLS_CREDIT}.`;
      oldSec.append(p.f); shown.push({ e, p, note });
    } else {
      const d = el("div", null, "edition"); d.append(el("h3", title), el("p", `${note}${kit.oldMaps ? " Its picture isn't available here." : ""}`));
      const seen = new Set(), ul = el("ul"); for (const f of e.found) if (f.tile && !seen.has(f.tile)) { seen.add(f.tile); const li = el("li"), a = el("a", f.name); a.href = f.tile; a.rel = "noopener"; a.target = "_blank"; li.append(a); ul.append(li); }
      if (seen.size) d.append(ul); oldSec.append(d);
    }
  }
  if (oldSec) oldSec.append(el("p", "The years are the range the edition could date from. The library placed these maps on today's grid; Tobler hasn't checked their fit, so read positions as approximate. A map shows what was there, not that the ground is contaminated.", "who"));

  // 4. What was found, and who to ask.
  const table = (cols, rows, cls = "") => {
    const t = el("table", null, `rows ${cls}`.trim()), tr = el("tr"); cols.forEach((c) => { const th = el("th", c); th.scope = "col"; tr.append(th); });
    t.append(el("thead"), el("tbody")); t.tHead.append(tr);
    for (const cells of rows) { const x = el("tr"); cells.forEach((c, i) => { const td = el(i ? "td" : "th", c == null || c === "" ? "" : U.localise(String(c))); if (!i) td.scope = "row"; td.dataset.col = cols[i]; x.append(td); }); t.tBodies[0].append(x); }
    return t;
  };
  const together = (...kids) => { const d = el("div", null, "together"); d.append(...kids); return d; };
  const found = D.sourceRows(r, dist), other = D.answerRows(r, "sources", U.getUnits());
  const tableSec = sec("page", head("What was found, and who to ask"));
  tableSec.append(el("h3", "Possible sources"));
  if (found.rows.length) tableSec.append(table(["Source", "What the record says", "How far", "Record", "Linkage"], found.rows.map((x) => [x.name, x.what, x.far, x.record.replace(/^Past land use \(old maps, Great Britain\)$/, "Old maps").replace(/^Permitted industrial and waste sites$/, "Permits"), D.listWords(x.linkages) || "None"]), "sources"));
  if (found.more) tableSec.append(el("p", `${D.countWords(found.more, "more source")[0].toUpperCase()}${D.countWords(found.more, "more source").slice(1)}, further off, ${found.more === 1 ? "is" : "are"} in the data download.`, "after"));
  if (other.length) tableSec.append(table(["Other source records", "What they say"], other.map((x) => [x.label, x.line]), "two"));
  for (const [g, h] of [["pathways", "Pathways"], ["receptors", "What could be harmed"]]) { const rows = D.answerRows(r, g, U.getUnits()); if (rows.length) tableSec.append(together(el("h3", h), table([h === "Pathways" ? "Route" : "Receptor", "What the records say"], rows.map((x) => [x.label, x.line]), "two"))); }
  if (gaps.length) tableSec.append(together(el("h3", "Not checked: ask these"), table(["Record", "Why", "Who to ask"], gaps.map((x) => [x.label, x.why, x.ask || "The publisher"]), "three")));

  // 5. What's behind it: what a full study adds, the caveats, then the same back pages as every report.
  const back = sec("page back", head("What a full desk study would add"));
  if (r.study.full_study_adds?.length) { const ul = el("ul"); r.study.full_study_adds.forEach((g) => ul.append(el("li", `${g.charAt(0).toUpperCase()}${g.slice(1)}`))); back.append(ul); }
  const limits = D.otherLimits(r);
  if (limits.length) { const ul = el("ul"); limits.forEach((g) => ul.append(el("li", U.localise(g)))); back.append(el("h3", "Limits the AI review noted"), ul); }
  back.append(kit.site, kit.method, kit.sources, kit.foot);
  if (oldSec) kit.sources.append(el("p", `Old map pictures: Ordnance Survey maps. ${NLS_CREDIT}.`, "made"));

  main.replaceChildren(answer, todaySec, ...(oldSec ? [oldSec] : []), tableSec, back);
  state.shape = "new"; state.editions = editions.map((e) => ({ id: e.id, years: e.years, picture: shown.some((x) => x.e === e) }));
  return drawMaps(rec, { today, key, shown, dist, kit });
}
// On an old map each past use is ringed, not covered, so the drawing under it can be read.
function ringed(j, opts) {
  const svg = reportMapSvg(j.plan, opts); if (j.total == null) return svg;
  const rings = j.plan.layers.filter((l) => l.draws).flatMap((l) => l.mm.points).map(([x, y]) => `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.4" fill="none" stroke="#fff" stroke-width="1.3"/><circle class="found" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="2.4" fill="none" stroke="#a63d00" stroke-width="0.6"/>`).join("");
  return svg.replace(/<\/svg>$/, `${rings}</svg>`);
}
const reachOf = (r) => r.checks.find((c) => c.id === "ground.gb-land-use")?.reach_km ?? TODAY_KM;

async function drawMaps(record, { today, key, shown, dist, kit }) {
  const { state, projector: make, basemap, credit, maplibregl, el } = kit;
  let projector = null;
  try { projector = await make(); } catch (e) { state.engine = `failed: ${e.message || e}`; }
  if (!projector) { for (const p of [today, ...shown.map((x) => x.p)]) { p.box.classList.add("missing"); p.box.textContent = "This map couldn't be drawn: the coordinate system wasn't available."; } return; }
  // A number goes only on what a linkage names, not on everything in a check it mentions.
  const cites = { ...record, tobler_run: { ...record.tobler_run, flags: record.tobler_run.flags.map((f) => ({ ...f, evidence: (f.evidence || []).filter((e) => !e.check) })) } };
  const all = sheetInputs(cites, { kind: "around", printed: new Date().toISOString() });
  const isOld = (f) => !!f.properties.details?.map_tile;
  const near = { ...all, evidence: all.evidence.filter((f) => f.properties.surrounds || withinReach(f.properties.distance_km ?? 0, TODAY_KM)), rings_km: all.rings_km.filter((k) => k <= TODAY_KM), extent_km: TODAY_KM };
  const jobs = [{ p: today, plan: planSheet({ ...near, frame: FRAME_SITE, label_mm: 3.6 }, projector), style: basemap, id: "today", credit: `Basemap: ${credit}` },
    ...shown.map(({ e, p, note }) => ({ p, note, style: editionStyle(e), id: `old-${e.id}`, credit: NLS_CREDIT,
      plan: planSheet({ ...all, evidence: all.evidence.filter((f) => isOld(f) && e.fids.includes(f.properties.fid)), rings_km: [], extent_km: PICTURE_KM, frame: shown.length > 1 ? FRAME_OLD : FRAME_ONE, label_mm: LABEL_OLD_MM }, projector), total: e.fids.length }))];
  for (const e of jobs[0].plan.legend) { const li = el("li"), sw = el("span", null, `sw ${e.kind === "site" ? "site" : e.kind === "band" ? "ring" : ""}`); if (e.kind === "topic") sw.style.background = e.colour; li.append(sw, document.createTextNode(e.label)); key.append(li); }
  for (const j of jobs) {
    j.p.box.innerHTML = ringed(j, { id: j.id });
    if (j.total != null) { const out = j.total - j.plan.layers.filter((l) => l.draws).length; j.p.cap.textContent = `${j.note}${j.total && out ? ` ${out === j.total ? "All are" : `${D.countWords(out, "").trim().replace(/^./, (c) => c.toUpperCase())} ${out === 1 ? "is" : "are"}`} outside this picture.` : ""} ${NLS_CREDIT}.`; }
    else j.p.cap.textContent = j.credit;
  }
  state.engine = "engine"; state.plans = jobs.map((j) => ({ id: j.id, scale: j.plan.scale, labels: j.plan.labels.length, ground: j.plan.ground }));
  const failed = [];
  for (const j of jobs) {
    const renderer = basemapRenderer({ maplibregl, style: j.style });
    try {
      const bm = await drawBasemap({ maplibregl, style: j.style, ground: j.plan.ground, frame: j.plan.frame, inverse: projector.inverse, renderer });
      if (bm.error) { failed.push(`${j.id}: ${bm.error}`); if (j.total != null) j.p.cap.textContent = `The map itself couldn't be loaded, so only the outline and marks are shown. ${j.p.cap.textContent}`; }
      j.p.box.innerHTML = ringed(j, { id: j.id, basemap: bm.error ? { missing: bm.error } : { href: bm.href, attribution: j.credit } });
    } finally { renderer.close(); }
    await new Promise((ok) => setTimeout(ok, 0));
  }
  state.basemaps = failed.length ? `failed: ${failed.join("; ")}` : "drawn";
}
