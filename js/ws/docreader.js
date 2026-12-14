// A document dropped on the page (13 Dec 2026; js/docread.js): offered for reading, read once with the person's yes,
// and what it says shown with its pages. Coordinates the document prints for the proposal (a turbine table) become the
// site in code, a width round each that the person picks; the screen is then asked for in the person's words, built
// from what the document proposes, so the plan card shows it and they say yes there as usual.
import { CONFIG } from "../config.js";
import { getUserKey } from "../claude.js";
import { readFiles, placesFromFile } from "../fileimport.js";
import * as D from "../docread.js";
import * as U from "../units.js";
import * as M from "../measure.js";
import { W, $ } from "./state.js";
import { host } from "./host.js";
import { el, activity, send, showCard, sessionLog } from "./chat.js";
import { expandSheet } from "./sheet.js";
import { fileGeodesy } from "./sitefile.js";

const WIDTHS_M = [100, 250, 500]; // round each point; the person picks one
const pageWord = (ps) => { const l = [...new Set((Array.isArray(ps) ? ps : [ps]).filter((n) => +n > 0))]; return l.length ? ` (page${l.length > 1 ? "s" : ""} ${l.slice(0, 4).join(", ")})` : ""; };

// The offer: what's in the document, what would be sent and where, and two buttons.
export function offerReading(doc, { noMap = false } = {}) {
  const send0 = D.pagesToSend(doc.text);
  const card = el("article", null, "msg analyst choices docread");
  if (!send0.pages.length) {
    card.append(el("p", `${doc.name}: ${doc.pages} page${doc.pages === 1 ? "" : "s"}, but no text Tobler can read (a scanned document has its text as pictures). Find the site by name or draw it.`));
    $("conversation").append(card); showCard(card); return;
  }
  card.append(el("p", `${doc.name}: ${doc.pages} pages${noMap ? ", with no map in it that Tobler can place (a GeoPDF exported from GIS has one)" : ""}. Shall I read it for the site and what's proposed?`, "question"));
  card.append(el("p", `Its text (about ${send0.chars > 0 ? D.tokensFor(send0.chars).toLocaleString("en-GB") : "a few"} tokens${send0.skipped ? `; pages 1 to ${send0.last}, as the rest won't fit in one reading` : ""}) goes once to the analyst, through Tobler's server, to Anthropic. The file itself stays here, and nothing of the text is kept: only what's read from it.`, "quiet"));
  const row = el("div", null, "row");
  const go = el("button", "Read it", "primary"); go.type = "button";
  const no = el("button", "Not now"); no.type = "button";
  row.append(go, no);
  card.append(row);
  no.addEventListener("click", () => { row.remove(); card.classList.add("done"); card.append(el("p", "Not read.", "quiet")); });
  go.addEventListener("click", () => { row.remove(); readNow(doc, send0, card); });
  $("conversation").append(card); expandSheet(); showCard(card);
}

async function readNow(doc, sent, card) {
  const status = el("p", `Reading ${doc.name}… This usually takes 15 to 30 seconds.`, "quiet");
  card.append(status); showCard(card);
  activity("Reading the document…", true);
  let r;
  try { r = await D.readDocument({ name: doc.name, pages: sent.pages }, { proxyUrl: CONFIG.proxyUrl, ownKey: getUserKey() }); }
  catch (e) { activity(""); status.textContent = `It couldn't be read: ${e.message}`; return; }
  activity("");
  // The session log keeps the file's name, size and pages, and what the reading cost; never the text (invariant 7).
  sessionLog.push({ at: new Date().toISOString(), user: "[read a document]", events: [{ document_read: { name: doc.name, pages: doc.pages, sent_pages: sent.pages.length, chars: sent.chars, skill: r.skill, usage: r.usage } }], reply: "[the reading]" });
  status.remove();
  card.classList.add("done");
  showReading(doc, sent, r);
}

function showReading(doc, sent, r) {
  const d = r.data || {};
  const chk = D.checkCoordinates(d, sent.pages);
  const crs = D.crsFor(d, chk.points);
  const card = el("article", null, "msg analyst docread result");
  if (r.summary) card.append(el("p", r.summary));
  const dl = el("dl", null, "facts");
  const row = (k, v) => { if (!v) return; dl.append(el("dt", k), el("dd", v)); };
  const p = d.proposal || {};
  row("Proposed", D.proposalWords(d, doc.name)?.replace(/ \([^)]*\)$/, "") + pageWord(p.pages));
  row("Where", d.site?.where ? `${d.site.where}${pageWord(d.site.where_page)}` : null);
  row("Area", d.site?.area ? `${d.site.area}${pageWord(d.site.area_page)}` : null);
  row("Boundary", d.site?.boundary_shown_as || null);
  const pts = chk.points;
  if (pts.length) row("Coordinates", `${pts.length} ${p.unit_word || "points"} from ${d.coordinates?.table || "a table"}${pageWord(pts[0].page)}, each checked on the page${chk.dropped.length ? `; ${chk.dropped.length} left out (${chk.dropped.slice(0, 3).map((x) => `${x.label}: ${x.why}`).join("; ")})` : ""}. ${crs.code ? (/^named/.test(crs.how) ? `Grid named in the document.` : "The document doesn't name its grid; British National Grid is assumed from the numbers.") : crs.why ? `${crs.why}.` : "The grid isn't named and couldn't be told from the numbers."}`);
  else row("Coordinates", chk.dropped.length ? `none usable: ${chk.dropped.slice(0, 3).map((x) => `${x.label}: ${x.why}`).join("; ")}` : "none for the site in the text");
  card.append(dl);
  const list = (title, items, fmt) => { if (!items?.length) return; const det = el("details"); det.append(el("summary", `${title} (${items.length})`)); const ul = el("ul"); items.slice(0, 40).forEach((x) => ul.append(el("li", fmt(x)))); det.append(ul); card.append(det); };
  list("What it says it will assess", d.assessments, (a) => `${a.topic}${a.study_area ? `: ${a.study_area}` : ""}${pageWord(a.page)}`);
  list("Places it names", d.named_features, (f) => `${f.name}${f.said ? `: ${f.said}` : ""}${pageWord(f.page)}`);
  list("Scoped out", d.scoped_out, (s) => `${s.topic}${pageWord(s.page)}`);
  card.append(el("p", `Read by the analyst with Tobler's ${r.skill.replace("@", " method, version ")}. Figures are as the document prints them; Tobler measures the site itself.`, "quiet"));
  if (pts.length && crs.code) {
    card.append(el("p", `Make the site from the ${pts.length} ${p.unit_word || "points"}, this far round each:`, "question"));
    const btns = el("div", null, "row");
    for (const w of WIDTHS_M) { const b = el("button", U.dist(w / 1000)); b.type = "button"; b.addEventListener("click", () => buildSite(doc, d, pts, w, card, btns)); btns.append(b); }
    card.append(btns);
  } else card.append(el("p", "Find the site by name (the magnifier) or draw it; say what's proposed when you screen it.", "quiet"));
  $("conversation").append(card); expandSheet(); showCard(card);
}

async function buildSite(doc, d, pts, width, card, btns) {
  if (W.busy) return;
  btns.remove();
  const out = el("p", "Making the site…", "quiet"); card.append(out);
  let made;
  try {
    const pf = D.pointsFile(d, pts, doc.name);
    const file = await readFiles([pf], { geodesy: fileGeodesy, grids: host.grids || null });
    if (!file.layers.length) throw new Error(file.skipped?.[0]?.replace(/^[^:]*: /, "") || "the coordinates couldn't be read");
    if (file.layers.some((l) => l.crs.pending)) throw new Error(`the coordinates need a decision first: ${file.layers[0].crs.pending.why}`);
    const name = `${d.site?.name || doc.name.replace(/\.pdf$/i, "")} ${d.proposal?.unit_word || "points"}`.replace(/\s+/g, " ").trim();
    const [built] = placesFromFile(file, { fids: "all", combine: "parts", buffer_m: width, name });
    built.origin = { ...built.origin, file: doc.name,
      crs: { ...built.origin.crs, how: String(built.origin.crs?.how || "").replace(" (if that's wrong, save the file as WGS 84 GeoJSON)", " (the document doesn't name its grid)") },
      document: { file: doc.name, page: pts[0].page, table: d.coordinates?.table || null, read_with: "document-reading", derived: "from the coordinates the document prints, not an official boundary" },
      role_why: `the site as you defined it: ${width} m round each of the ${pts.length} ${d.proposal?.unit_word || "points"} in ${doc.name}` };
    made = host.addPlace({ ...built, status: "accepted" });
    out.textContent = `Site set: ${made.name}, ${U.area(M.areaKm2(made.feature))}, ${width} m round each of the ${pts.length} ${d.proposal?.unit_word || "points"}.`;
  } catch (e) { out.textContent = `The site couldn't be made: ${e.message}`; return; }
  // The screen, asked for in the person's words: what the document proposes, with its pages (js/assetwords.js reads them).
  const what = D.proposalWords(d, doc.name);
  const t = what ? `Screen ${made.name} for ${/^[aeiou]/i.test(what) ? "an" : "a"} ${what}` : `Screen ${made.name}`;
  send(t, t, { name: "screen_site", input: { place: made.name } });
}
