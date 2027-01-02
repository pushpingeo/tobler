// Place cards and choice cards: a place's card, its status and origin lines, and keeping a card current.
import * as G from "../geometry.js";
import * as R from "../reference.js";
import * as U from "../units.js";
import { placeRole } from "../siterole.js";
import { W, $, ref, places, runs, changed } from "./state.js";
import { scheduleRefresh, showCandidates, autoUnits, zoomTo, fitTo, flyToPoint } from "./map.js";
import { renameTo, SELECTED_HINT, startAdjust, endAdjust, focusPlace, currentSite, askDelete, applyGeometry } from "./places.js";
import { tools } from "./host.js";
import { el, activity, activityAbout, send, analysesFor, askAssetType, wireFold, showCard, sessionLog } from "./chat.js";
import { expandSheet } from "./sheet.js";
import * as M from "../measure.js";
import { readNote } from "../sitenote.js";
import { webLink } from "../weblink.js";

// ---- cards ----------------------------------------------------------------------------
export function makeCard(p) {
  const card = $("shape-card").content.firstElementChild.cloneNode(true);
  wireFold(card);
  card.dataset.id = p.id;
  const sw = document.createElement("span");
  sw.className = `swatch ${p.kind === "Line" ? "line" : p.kind === "Point" ? "point" : ""}`;
  const nm = el("span", p.name, "name");
  nm.title = "Rename"; nm.tabIndex = 0; nm.setAttribute("role", "button");
  card.querySelector("h2").append(sw, nm);
  // Tap the name to rename it in place: Enter or leaving the box saves, Escape cancels.
  const startRename = () => {
    if (card.querySelector("h2 input.rename")) return;
    const box = Object.assign(document.createElement("input"), { className: "rename", value: p.name, maxLength: 60 });
    box.setAttribute("aria-label", "Name");
    nm.hidden = true; nm.after(box); box.focus(); box.select();
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      if (save) renameTo(p, box.value, "by you");
      box.remove(); nm.hidden = false;
    };
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } if (e.key === "Escape") { e.preventDefault(); finish(false); } });
    box.addEventListener("blur", () => finish(true));
  };
  nm.addEventListener("click", startRename);
  nm.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); startRename(); } });
  if (p.kind === "Point") card.querySelectorAll('[data-op="rotate"], .resize').forEach((e) => e.remove());
  else card.querySelector(".unit").textContent = p.kind === "Area" ? U.areaUnit() : U.distUnit();
  paintOrigin(p, card);
  paintStatus(p, card);
  paintNote(p, card);
  wireNote(p, card);

  card.querySelector('[data-op="zoom"]').addEventListener("click", (e) => { e.stopPropagation(); zoomAndSay("zoom button"); });
  // A click on the card reports what the map did (F96): if the view afterwards doesn't show the place, the card says so
  // and the session log keeps it, rather than looking as if it worked.
  // A click on the card body zooms (Rob, 20 Dec, the card review: as in Felt and Google Maps, choosing a place's card
  // takes the map there), as does the zoom icon in the header (Rob, 21 Dec), so both report the same way.
  const zoomAndSay = async (by) => {
    const did = await zoomTo(p);
    if (did && !did.reached) {
      activity(`The map didn't move to ${p.name} (${did.why}). Try again, or zoom the map yourself.`);
      sessionLog.push({ at: new Date().toISOString(), user: `[${by}]`, events: [{ zoom_failed: { place: p.name, why: did.why, view: did.view } }], reply: "[the map didn't move]" });
    }
  };
  card.querySelector(".adjust-help").textContent = p.kind === "Point" ? "Drag the point on the map to move it." : SELECTED_HINT;
  card.querySelector('[data-op="adjust"]').addEventListener("click", () => {
    if (W.adjustingId === p.id) endAdjust();
    else { startAdjust(p); zoomTo(p); }
  });
  card.querySelector('[data-op="adjust-done"]').addEventListener("click", () => endAdjust());
  // Delete from the card, without going to the map's tools (handy for shapes the analyst made).
  card.querySelector('[data-op="delete"]').addEventListener("click", () => { if (places.has(p.id)) askDelete(p.id); });
  card.querySelectorAll('[data-op="rotate"]').forEach((b) => b.addEventListener("click", () => {
    const deg = +b.dataset.deg;
    applyGeometry(p, G.rotate(p.feature, deg), `rotated ${Math.abs(deg)}° ${deg > 0 ? "clockwise" : "anticlockwise"}`);
  }));
  card.querySelector('[data-op="fill"]').addEventListener("click", () => { const r = G.fillHoles(p.feature); if (r.holes) applyGeometry(p, r.feature, `${r.holes} cut-out${r.holes > 1 ? "s" : ""} filled in (adds ${U.areaMetric(r.addedKm2)})`); });
  card.querySelector(".resize")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const shown = parseFloat(e.target.querySelector("input").value);
    if (!(shown > 0)) return;
    // The box is in the person's units; the geometry tools work in km and km².
    const v = p.kind === "Area" ? U.fromArea(shown) : U.fromDist(shown);
    const before = p.kind === "Area" ? M.areaKm2(p.feature) : M.lengthKm(p.feature);
    applyGeometry(p, G.resizeTo(p.feature, v), `resized from ${R.fmtNum(before)} to ${R.fmtNum(v)} ${p.kind === "Area" ? "km²" : "km"}`);
  });
  wireAnalyse(p, card);
  // The answer buttons count as a reply in the conversation.
  card.querySelector('[data-op="accept"]').addEventListener("click", () => {
    if (W.busy) return;
    // A run held for this place: the yes runs exactly what was asked, from the page, with no model call (25 Nov).
    const held = tools.pendingFor(p);
    p.status = "accepted"; paintStatus(p); scheduleRefresh();
    if (held) {
      const whole = held.held === "which_part";
      send(whole ? `Use all of ${p.name}, as a rough first look.` : `Yes, use ${p.name}.`, undefined, { name: held.tool, input: { ...held.input, place: p.name, ...(whole ? { whole: true } : {}) } });
    } else {
      // Nothing waiting (13 Dec, the panel review; Rob's yes, 10:58): the card's one action is the next step, a screen.
      // It goes in code, as the screen chip does; its plan card then asks what's planned.
      const t = `Screen ${p.name} for environmental constraints`;
      send(t, t, { name: "screen_site", input: { place: p.name } });
    }
  });
  // A screen waiting on this place's yes, with what's planned read from the person's words: they can change it here,
  // and the pick is their yes to the place too (package E, 27 Nov).
  card.querySelector('[data-op="asset"]')?.addEventListener("click", () => {
    if (W.busy) return;
    askAssetType(p.name, `What's planned at ${p.name} instead? Picking one also uses this place.`);
  });
  card.querySelector('[data-op="revise"]').addEventListener("click", () => {
    if (W.busy) return;
    p.status = "revising"; paintStatus(p);
    send(`${p.name} isn't quite right.`);
  });
  card.addEventListener("click", (e) => {
    if (e.target.closest("button, input, form, a, summary, .name, details") || !places.has(p.id)) return;
    if (String(window.getSelection?.() || "")) return; // selecting text to copy isn't a request to move the map
    focusPlace(p);
    if (W.adjustingId !== p.id) zoomAndSay("card click");
  });
  // A place the analyst makes goes above its reply, so the reply reads as the caption.
  if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply);
  else $("conversation").append(card);
  showCard(card);
  expandSheet();
  return card;
}
// A carousel of candidates: flick through them on the map, each with its source; the pick is your reply.
// W.lastPick: the candidate the person last picked from a choice card: a place built on it as they saw it needs no second yes.
export function makeChoiceCard({ choices, recommended, reason, question, labels }) {
  const nameOf = (c) => labels?.get?.(c) || c.name || c.id;
  const card = $("choice-card").content.firstElementChild.cloneNode(true);
  let i = 0;
  card.querySelector(".question").textContent = question || "Which one do you mean?";
  const show = () => {
    const c = choices[i];
    card.querySelector("h2").textContent = nameOf(c);
    card.querySelector(".kind").textContent = c.type || "";
    const src = card.querySelector(".src");
    src.replaceChildren(document.createTextNode("Source: "), Object.assign(el("a", `${c.source.publisher}, ${c.source.title}`), { href: c.source.url, target: "_blank", rel: "noopener" }), document.createTextNode(` (${c.source.licence})`));
    const bits = [c.extra?.place || c.extra?.description, c.extra?.country, c.area_km2 != null ? U.area(c.area_km2) : null, c.distance_km != null ? `${U.dist(c.distance_km)} from the reference` : null].filter(Boolean);
    card.querySelector(".detail").textContent = bits.join(" · ");
    const isRec = c === recommended;
    card.querySelector(".rec").hidden = !isRec;
    card.querySelector(".why").textContent = isRec ? reason : "";
    card.querySelector('[data-op="lucky"]').hidden = isRec;
    card.querySelector(".count").textContent = `${i + 1} of ${choices.length}`;
    showCandidates([c]);
    const f = { type: "Feature", properties: {}, geometry: c.geometry };
    if (c.geometry.type === "Point") flyToPoint(c.geometry.coordinates, 12);
    else fitTo(f, { maxZoom: 14 });
  };
  card.querySelector('[data-op="prev"]').addEventListener("click", () => { i = (i - 1 + choices.length) % choices.length; show(); });
  card.querySelector('[data-op="next"]').addEventListener("click", () => { i = (i + 1) % choices.length; show(); });
  card.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") card.querySelector('[data-op="prev"]').click(); if (e.key === "ArrowRight") card.querySelector('[data-op="next"]').click(); });
  const pick = (c) => {
    if (W.busy) return;
    card.classList.add("done");
    W.lastPick = c.id;
    const said = `Use ${nameOf(c) || "that one"} (${c.source.publisher}).`;
    send(said, `${said}\n[Picked from the choices you offered: candidate ${c.id}, still available. Build it with make_place, anchor ${c.id}, match named_place (the person chose it); no need to search again. Don't mention the id.]`);
  };
  card.querySelector('[data-op="use"]').addEventListener("click", () => pick(choices[i]));
  card.querySelector('[data-op="lucky"]').addEventListener("click", () => pick(recommended));
  if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply);
  else $("conversation").append(card);
  i = Math.max(0, choices.indexOf(recommended));
  show();
  expandSheet();
}

export function paintStatus(p, card = p.card) {
  card.classList.toggle("proposed", p.status === "proposed");
  let held = null;
  try { held = tools.pendingFor(p); } catch { held = null; } // the tools may not be made yet while the page starts
  // A plan waiting on this place asks on its own card (the site, what's planned, what will run), so this one doesn't
  // ask a second time.
  const asking = p.status === "proposed" && held?.held !== "plan";
  card.querySelector(".answers").hidden = !asking;
  // Asked which part of a lake, a country, a town or a road: the button uses all of it, said as a rough look.
  const accept = card.querySelector('[data-op="accept"]');
  if (accept) accept.textContent = held?.held === "which_part" ? "Use all of it" : held ? "Yes, go ahead" : "Yes, screen it";
  const asset = card.querySelector('[data-op="asset"]');
  if (asset) asset.hidden = true; // what's planned is changed on the plan card now
}

// A site's own way to its first analysis (U26; Rob, by card, 27 Dec: on the card until it's analysed, with room for other
// kinds). The screen starts in code, as "Yes, screen it" does; the others as their buttons elsewhere do.
function wireAnalyse(p, card) {
  const others = card.querySelector(".others"), more = card.querySelector('[data-op="others"]');
  card.querySelector('[data-op="screen"]').addEventListener("click", () => {
    if (W.busy || !places.has(p.id)) return;
    focusPlace(p, { scroll: false });
    const t = `Screen ${p.name} for environmental constraints`;
    send(t, t, { name: "screen_site", input: { place: p.name } });
  });
  more.addEventListener("click", () => {
    others.hidden = !others.hidden;
    more.setAttribute("aria-expanded", String(!others.hidden));
    // Read when it's opened: the profile, the site's name or its role may have changed since the card was made.
    if (!others.hidden) others.replaceChildren(...analysesFor(p).filter((a) => a.id !== "screen").map((a) => {
      const b = el("button", a.label);
      b.type = "button";
      if (!a.ready) b.append(el("span", "soon", "soon-tag"));
      b.addEventListener("click", () => { if (!W.busy && places.has(p.id)) { focusPlace(p, { scroll: false }); a.start(); } });
      return b;
    }));
  });
}
/** The repaint's: the button is there while a site has no analysis and its card isn't already asking about it. */
export function paintAnalyse() {
  const done = new Set([...runs.values()].map((e) => e.record.tobler_run.place_id));
  if (W.interim) done.add(W.interim.record.tobler_run.place_id);
  for (const p of places.values()) {
    const box = p.card?.querySelector(".analyse");
    if (!box) continue;
    box.hidden = done.has(p.id) || p.status === "proposed" || p.status === "revising" || !W.profile;
    if (!box.hidden) box.querySelector('[data-op="others"]').hidden = analysesFor(p).length < 2;
  }
}

/** The person's note and link on a site (js/sitenote.js), as kept. */
export function paintNote(p, card = p.card) {
  const box = card.querySelector(".site-note"), text = box.querySelector("p"), a = box.querySelector("a");
  const link = webLink(p.note?.link);
  box.hidden = !p.note;
  text.textContent = p.note?.text || ""; text.hidden = !p.note?.text;
  a.hidden = !link;
  if (link) { a.href = link; a.textContent = link.replace(/^https?:\/\//i, ""); a.title = link; } else a.removeAttribute("href");
  card.querySelector('[data-op="note"]').textContent = p.note ? "Edit note" : "Add note";
}
function wireNote(p, card) {
  const form = card.querySelector(".note-form"), open = card.querySelector('[data-op="note"]'), err = form.querySelector(".note-error");
  const show = (on) => {
    form.hidden = !on; open.setAttribute("aria-expanded", String(on));
    card.querySelector(".site-note").hidden = on || !p.note; // being edited: the boxes hold it
    err.hidden = true;
    if (!on) { open.focus(); return; }
    form.elements.text.value = p.note?.text || ""; form.elements.link.value = p.note?.link || "";
    form.elements.text.focus();
    form.scrollIntoView({ block: "nearest" });
  };
  open.addEventListener("click", () => show(form.hidden));
  form.querySelector('[data-op="note-cancel"]').addEventListener("click", () => show(false));
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); show(false); }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = form.elements.text.value, link = form.elements.link.value;
    const got = readNote({ text, link });
    if (got.error) { err.textContent = got.error; err.hidden = false; return; }
    const same = (got.note?.text || "") === (p.note?.text || "") && (got.note?.link || "") === (p.note?.link || "");
    if (!same) { if (got.note) p.note = got.note; else delete p.note; }
    paintNote(p); show(false);
    if (!same) changed("places");
  });
}

function paintOrigin(p, card = p.card) {
  const o = p.origin, box = card.querySelector(".origin");
  if (o?.method === "file") {
    box.querySelector("summary").textContent = `From your file ${o.file}`;
    const body = box.querySelector("div");
    body.append(el("p", `Features: ${o.features.map((f) => f.label).join(", ")}${o.buffer_m ? `, ${o.buffer_m} m wide` : ""}.`));
    body.append(el("p", `Coordinates: ${o.crs?.how || "as given"}.`, o.crs?.warning || o.crs?.guessed ? "warn" : "quiet"));
    if (o.steps?.length) body.append(el("p", `Built: ${o.steps.join(", then ")}.`, "quiet"));
    body.append(el("p", "Read in your browser; the file wasn't uploaded or saved.", "quiet"));
    return;
  }
  if (o?.method === "service") {
    const sv = o.service || {};
    box.querySelector("summary").textContent = `From ${sv.secured ? "your organisation's service" : "a published service"}: ${sv.layer}`;
    const body = box.querySelector("div");
    body.append(el("p", `Features: ${o.features.map((f) => f.label).join(", ")}${o.buffer_m ? `, with ${o.buffer_m} m round ${o.features.length > 1 ? "them" : "it"}` : ""}.`));
    body.append(el("p", `Coordinates: ${o.crs?.how || "as given"}${sv.native_wkid ? ` (the service's own: EPSG:${sv.native_wkid})` : ""}.${sv.converted_by ? ` Converted by ${sv.converted_by}.` : ""}`, o.crs?.warning || sv.converted_by ? "warn" : "quiet"));
    if (sv.read_through) body.append(el("p", `Read through ${sv.read_through}.`, "quiet"));
    body.append(el("p", `Source: ${sv.host}, layer ${sv.layer}${sv.feature_ids?.length ? `, feature ${sv.feature_ids.length > 1 ? "ids" : "id"} ${sv.feature_ids.join(", ")}` : ""}; fetched ${String(sv.retrieved_at || "").slice(0, 16).replace("T", " ")}. Licence: ${sv.licence}.`, "quiet"));
    if (o.steps?.length) body.append(el("p", `Built: ${o.steps.join(", then ")}.`, "quiet"));
    body.append(el("p", "The outline was saved in this project; the service isn't saved or asked again.", "quiet"));
    return;
  }
  if (o?.method === "device") {
    const about = U.dist(o.device.accuracy_m / 1000);
    box.querySelector("summary").textContent = `From your phone's location, good to about ${about}`;
    const body = box.querySelector("div");
    body.append(el("p", `The phone gave this position at ${new Date(o.device.fixed_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}, and said it was 95% sure you were within ${about} of it.`));
    body.append(el("p", "The position is saved with this site. Session logs leave it out.", "quiet"));
    return;
  }
  if (o?.method !== "words") { box.remove(); return; }
  const a = o.anchor || {};
  const src = a.source ? Object.assign(el("a", `${a.source.publisher}, ${a.source.title}`), { href: a.source.url, target: "_blank", rel: "noopener" }) : null;
  box.querySelector("summary").textContent = `From your words, ${o.confidence} confidence`;
  const body = box.querySelector("div");
  body.append(el("p", `“${o.words}”`, "words"));
  if (a.name) {
    const line = el("p", `Anchor: ${a.name}${a.type ? ` (${a.type})` : ""}`);
    if (src) line.append(document.createTextNode(", from "), src);
    if (a.source?.licence) line.append(document.createTextNode(`, licence: ${a.source.licence}`));
    body.append(line);
  } else if (a.place) body.append(el("p", `Anchor: ${a.place}`));
  body.append(el("p", `Built: ${(o.steps || []).join(", then ")}.`), ...(o.reason ? [el("p", `Why: ${o.reason}`)] : []));
  if (o.confidence_rules?.length) body.append(el("p", `Confidence: ${o.confidence_rules.join("; ")}.`));
  for (const c of o.checks || []) {
    const verdict = c.pass === true ? "fits" : c.pass === false ? `doesn't fit (${c.why})` : "not checked";
    body.append(el("p", `Check: ${c.against} about ${c.expected_km} km${c.direction ? ` ${c.direction}` : ""}: measured ${c.actual_km ?? "?"} km, ${verdict}.`, c.pass === false ? "warn" : "quiet"));
  }
  if (a.extra?.CRS_NAME && /ED50/i.test(a.extra.CRS_NAME)) body.append(el("p", `The source position was surveyed in ${a.extra.CRS_NAME}; the publisher supplies it in WGS84.`, "quiet"));
}

let refreshSeq = 0;
export async function refreshCard(p) {
  const seq = ++refreshSeq; p.seq = seq;
  const sum = p.card.querySelector(".summary");
  sum.classList.add("loading");
  if (!p.described) sum.textContent = "Measuring…";
  try {
    const d = await R.describe(ref, p.feature);
    if (p.seq !== seq) return; // a newer edit overtook this one
    p.described = d;
    // Scale is worked out (from the request, the size or the zoom) and goes to the analyst; it isn't shown or
    // set on the card (Rob, 19 Nov: the Local/Regional/Global buttons spilled out of the panel and did little).
    if (p.scaleFrom === "size") p.scale = d.scale;
    sum.textContent = R.summaryLine(d, U.forPage(), { withParts: true });
    sum.classList.remove("loading");
    p.card.querySelector('[data-op="fill"]').hidden = !G.cutOuts(p.feature).n;
    const [lon, lat] = d.centroid;
    const role = placeRole(p.origin || {}, p.feature.geometry), standIn = p.card.querySelector(".stand-in");
    standIn.hidden = role.role !== "search_area";
    standIn.textContent = standIn.hidden ? "" : `A search area (${role.why}), used because no outline was found. Results say how much of it each finding covers, not "on site". Draw the real outline if you have it.`;
    const rows = [
      [p.kind === "Point" ? "Location" : "Centre", `${lat.toFixed(4)}, ${lon.toFixed(4)}`],
      d.area_km2 != null && ["Area", U.area(d.area_km2)],
      d.perimeter_km != null && ["Perimeter", U.dist(d.perimeter_km)],
      d.length_km != null && ["Length", U.dist(d.length_km)],
      d.extent_km != null && ["Across", U.dist(d.extent_km)],
      ["Country", d.offshore ? "None (offshore)" : d.countries.join(", ")],
      d.coast_km != null && ["Coast", U.dist(d.coast_km)],
      d.nearest_places.length && ["Towns", d.nearest_places.map((x) => `${x.name} ${U.dist(x.km)}`).join(", ")],
      d.places_inside && ["Cities", d.places_inside.count ? `${d.places_inside.largest.map((x) => x.name).join(", ")}${d.places_inside.count > 3 ? ` and ${d.places_inside.count - 3} more` : ""}` : "None mapped at this scale"],
    ].filter(Boolean);
    p.card.querySelector(".facts").replaceChildren(...rows.flatMap(([k, v]) => [el("dt", k), el("dd", v)]), el("dd", d.towns_source ? "Coast and borders from Natural Earth (1:10m), good to about a kilometre. Towns from GeoNames (geonames.org), CC BY 4.0." : "Places, coast and borders from Natural Earth (1:10m), good to about a kilometre.", "src"));
    const input = p.card.querySelector(".resize input");
    if (input && document.activeElement !== input) input.value = p.kind === "Area" ? +U.toArea(d.area_km2).toPrecision(4) : +U.toDist(d.length_km).toPrecision(4);
    p.card.querySelector(".unit") && (p.card.querySelector(".unit").textContent = p.kind === "Area" ? U.areaUnit() : U.distUnit());
    autoUnits(p, d);
    if (p.seq !== seq) return; // the switch redrew this card; the newer refresh writes the line
    // A switch of units is said once, on the redrawn line of the place that caused it.
    const why = W.unitsSwitched?.p === p && U.getUnits() === W.unitsSwitched.units ? ` ${W.unitsSwitched.text}` : "";
    if (why) W.unitsSwitched = null;
    if (!W.busy && places.get(p.id) === p && currentSite() === p) activityAbout(p.id, `${p.name}: ${R.summaryLine(d, U.forPage(), { withParts: true })}.${why}`.replace(/\.\./g, "."));
  } catch (e) {
    sum.textContent = `Couldn't place this shape: ${e.message}`;
  }
}
