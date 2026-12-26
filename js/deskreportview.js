// The desk study's report in the reports' new shape, drawn (V3 and V7, 23 Dec 2026). What it says is js/deskreport.js's; this
// file lays it out, for screen, phone and paper. kit: the report page's own parts (js/reportpage.js), so the method, sources,
// licences, footer and map engine are the same code as today's report.
import * as D from "./deskreport.js";
import { editionStyle, NLS_CREDIT, PICTURE_KM } from "./oldmaps.js";
import { planSheet, sheetInputs, reportMapSvg } from "./mapsheet.js";
import { drawBasemap, basemapRenderer } from "./basemapwarp.js";
import { withinReach } from "./reach.js";
import { webLink } from "./weblink.js";
import * as S from "./sheetindex.js";
import { OLD_MAPS_CHECK } from "./oldmaps.js";

const FRAME_SITE = { x: 0, y: 0, w: 182, h: 192 };
const FRAME_OLD = { x: 0, y: 0, w: 182, h: 104 }; // two to an A4 page, with their captions
const FRAME_ONE = { ...FRAME_OLD, h: 185 }; // one edition has the page to itself
// Beyond this scale the six-inch map's lettering can't be read on paper, so the site map is joined by close-ups, two to a row.
const up = (t) => String(t || "").replace(/^[a-z]/, (c) => c.toUpperCase());
const READABLE_SCALE = 10000;
const FRAME_CLOSE = { x: 0, y: 0, w: 89, h: 70 }, CLOSE_SCALE = 5000, MAX_CLOSEUPS = 4;
const LABEL_OLD_MM = 3.6;
// The site today shows the study's own distance, no further.
const TODAY_KM = 0.5;

export function drawDeskReport(record, kit) {
  const { el, U, main, state } = kit;
  // On paper and on the maps a linkage is a number, not a tool's code.
  const rec = { ...record, tobler_run: { ...record.tobler_run, flags: (record.tobler_run.flags || []).map((f, i) => ({ ...f, id: String(i + 1) })) } };
  const r = rec.tobler_run, s = r.site, dist = (km) => U.dist(km);
  main.classList.add("desk");
  const sec = (cls, ...kids) => { const x = el("section", null, cls); x.append(...kids.filter(Boolean)); return x; };
  const head = (t, note) => { const x = el("header", null, "part"); x.append(el("h2", t)); if (note) x.append(el("p", note)); return x; };

  // What the maps draw, and the letter each place a linkage names has on them. An area a check lies in isn't a place.
  const cites = { ...rec, tobler_run: { ...r, flags: r.flags.map((f) => ({ ...f, evidence: (f.evidence || []).filter((e) => !e.check) })) } };
  const inputs = sheetInputs(cites, { kind: "around", printed: new Date().toISOString() });
  const places = D.places(r, inputs.evidence.filter((f) => isOld(f) || onSiteMap(f))), letters = new Map(places.flatMap((p) => p.fids.map((id) => [id, p.letter])));
  const badge = (t) => el("span", t, "num letter");
  const named = (list) => list.flatMap((p) => { const x = el("span", null, "place"); x.append(badge(p.letter), document.createTextNode(` ${p.name}`)); return [x, document.createTextNode(" ")]; });

  // 1. The answer.
  const o = D.opening(r, dist), links = D.linkages(r, dist), gaps = D.notChecked(r, kit.ask);
  // The masthead every Tobler report has: what it is, the site, one line of facts; the name on the right.
  const mast = el("header", null, "rh"), left = el("div");
  const area = U.localise(/^[\d.,]+\s\S+(?=,|$)/.exec(String(s.summary || ""))?.[0] || "");
  left.append(el("p", r.study.label, "kicker"), el("h1", s.name || "Site"),
    el("p", [area || null, s.nearest_town ? `near ${s.nearest_town.name}` : null, kit.queried ? `data read ${kit.queried}` : null].filter(Boolean).join(" · "), "meta"));
  mast.append(left, ...(kit.brand ? [kit.brand] : []));
  const lead = el("p", null, "lead"); lead.append(el("strong", o.lead), document.createTextNode(` ${U.localise(o.text)}`));
  const answer = sec("answer", mast, ...kit.notes, lead, el("p", D.TESTED, "tested"));
  if (links.length) {
    const list = el("ol", null, "linkages");
    for (const l of links) {
      const li = el("li"), fig = el("div", null, "figure"), body = el("div");
      fig.append(el("span", l.id, "num"), el("span", U.localise(l.figure).replace(/(\d) (?=k?m\b|mi\b|ft\b)/g, "$1\u00a0"), "far"));
      const h = el("h3", l.receptor ? `${l.source} → ${l.receptor}` : l.source); body.append(h);
      const route = el("p", null, "route");
      for (const [k, v] of [["Pathway", l.pathway]]) if (v) { const x = el("span"); x.append(el("b", `${k}: `), document.createTextNode(v)); route.append(x); }
      const mine = places.filter((p) => p.linkages.includes(l.id));
      if (mine.length) { const x = el("span", null, "places"); x.append(el("b", "On the maps: "), ...named(mine)); route.append(x); }
      body.append(route);
      body.append(el("p", U.localise(l.why || l.risk)));
      if (l.next) { const n = el("p"); n.append(el("b", "Next: "), document.createTextNode(U.localise(l.next))); body.append(n); }
      h.append(el("span", `${l.rating ? `${l.rating.charAt(0).toUpperCase()}${l.rating.slice(1)}` : "Linkage"}${l.confidence ? `, ${l.confidence} confidence` : ""}`, "rate"));
      li.append(fig, body); list.append(li);
    }
    answer.append(el("h2", links.length === 1 ? "The possible linkage" : "The possible linkages"),
      el("p", "A linkage is a source of contamination, something it could harm, and the pathway between them.", "gloss"), list);
  }
  if (gaps.length) {
    const p = el("p"); p.append(el("strong", `${D.listWords(gaps.map((g, i) => (i ? g.label.charAt(0).toLowerCase() + g.label.slice(1) : g.label)))} ${gaps.length === 1 ? "was" : "were"} not checked.`), document.createTextNode(" Not checked isn't the same as none found. The table says why, and who to ask."));
    answer.append(el("h2", "What we don't know"), p);
  }
  answer.append(el("p", `${links.length ? `${r.linkages_opened ? "Tobler's rule settles which linkages are listed and how each is rated. Its" : "Tobler's"} AI review wrote the words on each linkage. Everything else is measured by Tobler from published records. Where the two disagree, go by the measurements.` : "Everything here is measured by Tobler from published records."} A desk study from open records, not advice or a survey.`, "who"));

  // 2. The site today.
  const picture = (cls, alt) => { const f = el("figure", null, `sheet ${cls}`), box = el("div", null, "face"); box.setAttribute("role", "img"); box.setAttribute("aria-label", alt); const cap = el("figcaption"); f.append(box, cap); return { f, box, cap }; };
  const today = picture("today", `Map of the site and what was found within ${U.setDist(TODAY_KM)}`), key = el("ul", null, "key");
  today.f.append(key);
  const todaySec = sec("page", head("The site today", `What the records hold on the site and within ${U.setDist(TODAY_KM)} of it.${places.length ? " Each letter is a place a linkage on page 1 names." : ""}`), today.f);

  // 3. The site on old maps.
  const editions = D.oldMapParts(rec), shown = [];
  const oldSec = editions.length ? sec("page old", head("The site on old maps", kit.oldMaps ? "One picture for each map edition read here, oldest first, all to the same frame. The site is outlined in red and each past use Tobler lists is ringed. Look for what isn't labelled: tips, tanks and sidings are often drawn without a word." : "The map editions read here, oldest first. The pictures aren't shown; each link opens the map.")) : null;
  // Which sheets exist over the site and which were read, filled in when the library's index answers. Before the pictures, so on
  // paper it never spills onto a page of its own.
  const mapCheck = r.checks.find((c) => c.id === OLD_MAPS_CHECK), siteShape = record.features.find((f) => f.properties?.role === "site");
  const listSheets = !!(kit.oldMaps && oldSec && siteShape?.geometry), sheetLine = listSheets ? el("p", "Looking up which map sheets exist here…", "sheetline") : null, sheetBox = listSheets ? el("div", null, "sheetbox") : null;
  if (sheetLine) oldSec.append(sheetLine);
  if (oldSec) oldSec.append(el("p", `The years are the range the edition could date from. The library placed these maps on today's grid; Tobler hasn't checked their fit, so read positions as approximate.${kit.oldMaps ? " Where a picture is blank, the library's joined-up map has nothing there; its own sheets may." : ""} A map shows what was there, not that the ground is contaminated.`, "gloss"));
  // A link made before links carried the old maps' marks: say so, never "none".
  const lost = D.marksNotCarried(rec);
  for (const e of editions) {
    const note = lost ? "This link doesn't carry the past uses found on this map; the table lists them." : D.editionNote(e, U.setDist(reachOf(r)));
    const title = `Ordnance Survey, ${e.years}`;
    const unread = e.reading.read === "none" && !e.found.length;
    if (kit.oldMaps && e.tile_layer && !unread) {
      const p = picture("oldmap", `Old map of ${e.years} with the site outlined`);
      p.f.prepend(el("h3", title)); p.cap.textContent = `${note} ${NLS_CREDIT}.`;
      oldSec.append(p.f); shown.push({ e, p, note });
    } else {
      const d = el("div", null, "edition"); d.append(el("h3", title), el("p", `${note}${kit.oldMaps && !unread ? " Its picture isn't available here." : ""}`));
      const seen = new Set(), ul = el("ul"); for (const f of e.found) if (webLink(f.tile) && !seen.has(f.tile)) { seen.add(f.tile); const li = el("li"), a = el("a", f.name); a.href = f.tile; a.rel = "noopener"; a.target = "_blank"; li.append(a); ul.append(li); }
      if (seen.size) d.append(ul); oldSec.append(d);
    }
  }

  // 4. What was found, and who to ask.
  const table = (cols, rows, cls = "") => {
    const t = el("table", null, `rows ${cls}`.trim()), tr = el("tr"); cols.forEach((c) => { const th = el("th", c); th.scope = "col"; tr.append(th); });
    t.append(el("thead"), el("tbody")); t.tHead.append(tr);
    for (const cells of rows) { const x = el("tr"); cells.forEach((v, i) => { const c = v?.text ?? v, td = el(i ? "td" : "th", c == null || c === "" ? "" : U.localise(String(c))); if (v?.letter) td.prepend(badge(v.letter), " "); if (!i) td.scope = "row"; td.dataset.col = cols[i]; x.append(td); }); t.tBodies[0].append(x); }
    return t;
  };
  const found = D.sourceRows(r, dist), other = D.answerRows(r, "sources", U.getUnits());
  const tableSec = sec("page", head("What was found, and who to ask"));
  tableSec.append(el("h3", "Possible sources"));
  if (found.rows.length) tableSec.append(table(["Source", "What the record says", "How far", "Record", "Linkage"], found.rows.map((x) => [{ letter: x.fids.map((id) => letters.get(id)).find(Boolean), text: x.name }, x.what, x.far, x.record.replace(/^Past land use \(old maps, Great Britain\)$/, "Old maps").replace(/^Permitted industrial and waste sites$/, "Permits"), D.listWords(x.linkages) || "None"]), "sources"));
  if (found.more) tableSec.append(el("p", `${D.countWords(found.more, "more source")[0].toUpperCase()}${D.countWords(found.more, "more source").slice(1)}, further off, ${found.more === 1 ? "is" : "are"} in the data download.`, "after"));
  if (other.length) tableSec.append(el("h3", "Other source records"), table(["Record", "What it says"], other.map((x) => [x.label, up(x.line)]), "two"));
  for (const [g, h] of [["pathways", "Pathways"], ["receptors", "What could be harmed"]]) { const rows = D.answerRows(r, g, U.getUnits()); if (rows.length) tableSec.append(el("h3", h), table([h === "Pathways" ? "Route" : "Receptor", "What the records say"], rows.map((x) => [x.label, up(x.line)]), "two")); }
  if (gaps.length) { const box = el("div", null, gaps.length <= 8 ? "together" : ""); box.append(el("h3", "Not checked: ask these"), table(["Record", "Why", "Who to ask"], gaps.map((x) => [x.label, up(x.why), x.ask || "The publisher"]), "three")); tableSec.append(box); }

  // 5. What's behind it: what a full study adds, the caveats, then the same back pages as every report.
  const back = sec("page back", head("What a full desk study would add"));
  if (r.study.full_study_adds?.length) { const ul = el("ul"); r.study.full_study_adds.forEach((g) => ul.append(el("li", `${g.charAt(0).toUpperCase()}${g.slice(1)}`))); back.append(ul); }
  const limits = D.otherLimits(r);
  if (limits.length) { const ul = el("ul"); limits.forEach((g) => ul.append(el("li", U.localise(g)))); back.append(el("h3", "Limits the AI review noted"), ul); }
  if (sheetBox) back.append(sheetBox);
  back.append(kit.site, kit.method, kit.sources, kit.foot);
  if (oldSec) kit.sources.append(el("p", `Old map pictures: Ordnance Survey maps. ${NLS_CREDIT}.`, "made"));

  main.replaceChildren(answer, todaySec, ...(oldSec ? [oldSec] : []), tableSec, back);
  state.shape = "new"; state.editions = editions.map((e) => ({ id: e.id, years: e.years, picture: shown.some((x) => x.e === e) }));
  const list = places.length ? el("p", null, "places after") : null;
  if (list) { list.append(...named(places)); today.f.after(list); }
  const linkTo = (s, text = s.name) => { const a = el("a", text); a.href = s.url; a.rel = "noopener"; a.target = "_blank"; return a; };
  const between = (nodes) => nodes.flatMap((x, i) => (i ? [document.createTextNode(", "), x] : [x]));
  const drawSheets = async () => {
    if (!listSheets) return;
    const got = await S.sheetsOver(siteShape, mapCheck?.maps_read || null, { fetchFn: kit.fetchFn }), rows = S.sheetRows(got.sheets);
    sheetLine.textContent = `${S.sheetSentence(got)}${rows.length ? " The full list is in the back pages." : ""}`;
    for (const { e, p } of shown) {
      const mine = S.sheetsShown(got.sheets, e.id); if (!mine.length) continue;
      const x = el("p", null, "sheetlinks"); x.append(document.createTextNode(`See the ${mine.length === 1 ? "sheet" : "sheets"} at the library: `), ...between(mine.map((s) => linkTo(s)))); p.f.append(x);
    }
    if (rows.length) {
      const t = table(["Map", "Surveyed or revised", "Sheets over the site", "Read by Tobler"], rows.map((x) => [`${x.scale}, ${x.label}`, x.surveyed, "", S.STATUS_WORDS[x.status]]), "mapsheets");
      rows.forEach((x, i) => { const same = (s) => x.sheets.filter((y) => y.name === s.name), twice = (s) => same(s).length > 1, when = (s) => (same(s).filter((y) => y.year === s.year).length > 1 ? `published ${s.published[0] || "undated"}` : s.year);
        t.tBodies[0].rows[i].cells[2].append(...between(x.sheets.map((s) => { const name = `${s.name}${twice(s) ? ` (${when(s)})` : ""}`; return s.url ? linkTo(s, name) : document.createTextNode(`${name} (${s.why_no_link})`); }))); });
      sheetBox.append(el("h3", "Map sheets over the site"), t,
        el("p", "From the National Library of Scotland's index, looked up when this report was opened. \"Read\" means Tobler's old-maps service went through the sheet for past uses, not that its picture is shown here. On the six-inch maps only the printed words were read. Sheets of one survey printed more than once are listed once. Town plans and smaller scales aren't listed.", "after"));
    }
    state.sheets = { count: got.sheets.length, rows: rows.length, failed: got.failed, overfull: got.overfull, line: sheetLine.textContent };
  };
  return Promise.all([drawMaps({ today, key, shown, kit, inputs, letters, list }), drawSheets().catch((e) => { state.sheets = { error: e.message }; sheetLine.textContent = "Which map sheets exist here wasn't checked: the list couldn't be made."; })]);
}
const reachOf = (r) => r.checks.find((c) => c.id === "ground.gb-land-use")?.reach_km ?? TODAY_KM;

const isOld = (f) => !!f.properties.details?.map_tile;
const onSiteMap = (f) => f.properties.surrounds || withinReach(f.properties.distance_km ?? 0, TODAY_KM);
async function drawMaps({ today, key, shown, kit, inputs: all, letters, list }) {
  const { state, projector: make, basemap, credit, maplibregl, el } = kit;
  let projector = null;
  try { projector = await make(); } catch (e) { state.engine = `failed: ${e.message || e}`; }
  if (!projector) { for (const p of [today, ...shown.map((x) => x.p)]) { p.box.classList.add("missing"); p.box.textContent = "This map couldn't be drawn: the coordinate system wasn't available."; } return; }
  const letter = (f) => letters.get(f.properties.fid) || "";
  const labelled = (list, names = false) => list.map((f) => ({ ...f, properties: { ...f.properties, label_text: [letter(f), names ? up(f.properties.name) : ""].filter(Boolean).join("  ") || null } }));
  const near = { ...all, evidence: labelled(all.evidence.filter(onSiteMap)), rings_km: all.rings_km.filter((k) => k <= TODAY_KM), extent_km: TODAY_KM };
  const jobs = [{ p: today, plan: planSheet({ ...near, frame: FRAME_SITE, label_mm: 3.4, badges: true }, projector), style: basemap, id: "today", credit: `Basemap: ${credit}` }];
  // A letter with no clear room on the map is left off it, so the key says so.
  const placed = new Set(jobs[0].plan.labels.map((l) => l.text));
  for (const x of list?.querySelectorAll(".place") || []) if (!placed.has(x.querySelector(".num").textContent)) x.append(el("i", " (no room to mark it here)"));
  for (const { e, p, note } of shown) {
    const mine = all.evidence.filter((f) => isOld(f) && e.fids.includes(f.properties.fid));
    const base = { ...all, rings_km: [], extent_km: PICTURE_KM, label_mm: LABEL_OLD_MM, ringed: true, badges: true, arrow_scale: 0.6 };
    const old = (extra) => ({ style: editionStyle(e), credit: NLS_CREDIT, ...extra });
    let plan = planSheet({ ...base, evidence: labelled(mine), frame: shown.length > 1 ? FRAME_OLD : FRAME_ONE }, projector);
    // A big site: the map's own words are too small to read, so each past use is named, and what a linkage rests on is
    // shown again close up.
    const wide = plan.scale > READABLE_SCALE;
    if (wide) plan = planSheet({ ...base, evidence: labelled(mine, true), frame: FRAME_OLD }, projector);
    jobs.push(old({ p, note, id: `old-${e.id}`, plan, total: mine.length, wide }));
    if (!wide) continue;
    const seen = new Set(), spots = mine.filter((f) => { const k = f.properties.entity_group || f.properties.fid; return letter(f) && f.geometry?.type === "Point" && !seen.has(k) && seen.add(k); });
    if (!spots.length) continue;
    const row = el("div", null, "closeups"); p.f.after(row);
    spots.slice(0, MAX_CLOSEUPS).forEach((f, i) => {
      const fig = el("figure", null, "sheet closeup"), box = el("div", null, "face"), cap = el("figcaption"); box.setAttribute("role", "img"); box.setAttribute("aria-label", `Old map of ${e.years}, close up at ${f.properties.name}`);
      cap.append(el("span", letter(f), "num letter"), el("b", ` ${up(f.properties.name)}`), document.createTextNode(`, on the ${e.years} map`)); fig.append(box, cap); row.append(fig);
      jobs.push(old({ p: { box, cap }, id: `old-${e.id}-${i}`, closeup: true, plan: planSheet({ ...base, evidence: labelled(mine), arrow_scale: 0.45, frame: FRAME_CLOSE, view: { centre: f.geometry.coordinates, scale: CLOSE_SCALE } }, projector) }));
    });
    if (spots.length > MAX_CLOSEUPS) row.after(el("p", `${D.countWords(spots.length - MAX_CLOSEUPS, "more place").replace(/^./, (c) => c.toUpperCase())} a linkage names ${spots.length - MAX_CLOSEUPS === 1 ? "isn't" : "aren't"} shown close up.`, "after"));
  }
  for (const e of jobs[0].plan.legend) { const li = el("li"), sw = el("span", null, `sw ${e.kind === "site" ? "site" : e.kind === "band" ? "ring" : ""}`); if (e.kind === "topic") sw.style.background = e.colour; li.append(sw, document.createTextNode(e.label)); key.append(li); }
  const outside = (j) => { const out = j.total - j.plan.layers.filter((l) => l.draws).length; return j.total && out ? ` ${out === j.total ? "All are" : `${D.countWords(out, "").trim().replace(/^./, (c) => c.toUpperCase())} ${out === 1 ? "is" : "are"}`} outside this picture.` : ""; };
  for (const j of jobs) {
    j.p.box.innerHTML = reportMapSvg(j.plan, { id: j.id });
    if (!j.closeup) j.p.cap.textContent = j.total != null ? `${j.note}${outside(j)} ${NLS_CREDIT}.` : j.credit;
  }
  state.engine = "engine"; state.plans = jobs.map((j) => ({ id: j.id, scale: j.plan.scale, labels: j.plan.labels.map((l) => l.text), ground: j.plan.ground }));
  const failed = [];
  for (const j of jobs) {
    const renderer = basemapRenderer({ maplibregl, style: j.style });
    try {
      const bm = await drawBasemap({ maplibregl, style: j.style, ground: j.plan.ground, frame: j.plan.frame, inverse: projector.inverse, renderer });
      if (bm.error) { failed.push(`${j.id}: ${bm.error}`); if (j.total != null || j.closeup) j.p.cap.prepend(document.createTextNode("The map itself couldn't be loaded, so only the outline and marks are shown. ")); }
      j.p.box.innerHTML = reportMapSvg(j.plan, { id: j.id, basemap: bm.error ? { missing: bm.error } : { href: bm.href, attribution: j.credit } });
    } finally { renderer.close(); }
    await new Promise((ok) => setTimeout(ok, 0));
  }
  state.basemaps = failed.length ? `failed: ${failed.join("; ")}` : "drawn";
}
