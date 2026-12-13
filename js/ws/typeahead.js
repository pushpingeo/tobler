// Type-ahead in the chat box (13 Dec, Rob's go; Settings → "Suggest places as I type", off by default). There is no
// search box: the chat box is it. While a short place name is typed, up to five suggestions appear as chips above the
// box and as faint rings on the map. Picking one makes the place in code, with no model call: the suggestion is looked
// up in OpenStreetMap by its id (js/gazetteer.js lookupOsm), kept as a candidate like find_place's, and built by
// make_place as "the place the person named". Pressing Enter without picking sends the message as usual.
// Suggestions come from Photon (komoot's public server); what's typed goes there only while the setting is on.
import { suggestPlaces, lookupOsm, suggestQuery } from "../gazetteer.js";
import { W, $, store } from "./state.js";
import { showSuggestions, viewCentre, inView, flyToPoint, startSearchRipple, stopSearchRipple } from "./map.js";
import { host, tools } from "./host.js";
import { send, activity, el } from "./chat.js";

export const typeaheadOn = () => store.get("typeahead") === "on";
// A mode chip in the box (js/ws/modes.js, the ?modes=1 prototype, 13 Dec): while one is active, every keystroke from
// two characters is a place search, whatever the setting or the length, and a pick hands the place to the mode
// (onPlace) instead of ending there. lead: suggestions shown before anything's typed (the place already on the map).
let mode = null; // { onPlace(placeName), lead: [suggestion] } or null
export function setTypeaheadMode(m) {
  mode = m; clear();
  if (m?.lead?.length) { list = m.lead.slice(); active = 0; paint(); }
}
export const typeaheadMode = () => mode;
const PAUSE_MS = 280;
let box = null, list = [], active = -1, timer = null, asked = 0;
function clear() {
  clearTimeout(timer); asked++;
  list = []; active = -1;
  if (box) { box.replaceChildren(); box.hidden = true; }
  showSuggestions([]);
}
function paint() {
  box.replaceChildren();
  if (!list.length) { box.hidden = true; showSuggestions([]); return; }
  list.forEach((s, i) => {
    const b = el("button", null, `suggest-chip${i === active ? " on" : ""}`);
    b.type = "button";
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", String(i === active));
    b.append(el("b", s.name));
    const sub = [s.kind, s.where].filter(Boolean).join(" · ");
    if (sub) b.append(el("span", sub));
    if (s.ask) b.classList.add("ask-row");
    b.addEventListener("mouseenter", () => { active = i; mark(); });
    b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the box's focus
    b.addEventListener("click", () => pick(s));
    box.append(b);
  });
  if (list.some((x) => x.osm)) box.append(el("p", "Suggestions: OpenStreetMap, via Photon", "suggest-credit"));
  box.hidden = false;
  showSuggestions(list.filter((x) => x.lonlat), list[active]?.lonlat ? list.filter((x) => x.lonlat).indexOf(list[active]) : -1);
}
function mark() {
  box.querySelectorAll(".suggest-chip").forEach((b, i) => { b.classList.toggle("on", i === active); b.setAttribute("aria-selected", String(i === active)); });
  showSuggestions(list.filter((x) => x.lonlat), list[active]?.lonlat ? list.filter((x) => x.lonlat).indexOf(list[active]) : -1);
}

async function ask(text) {
  const raw = String(text || "").trim();
  const q = mode ? (raw.length >= 2 ? raw : null) : suggestQuery(text);
  if (!q || W.busy || !(mode || typeaheadOn())) { if (mode?.lead?.length && !raw) setTypeaheadMode(mode); else clear(); return; }
  const n = ++asked;
  const v = viewCentre();
  try {
    const got = await suggestPlaces(q, { near: v?.lonlat, zoom: v?.zoom, fetchFn: host.fetchFn, limit: innerWidth <= 720 ? 3 : 5 });
    if (n !== asked) return; // something newer was typed
    // In a mode, the last row hands the words to the analyst, so Enter never does that unseen (UX review, 13 Dec).
    list = [...(mode?.lead || []), ...got, ...(mode ? [{ ask: q, name: mode.askLabel ? mode.askLabel(q) : `Ask Tobler to find “${q}”`, kind: "", where: "" }] : [])];
    active = mode ? 0 : -1; paint();
  } catch { if (n === asked) clear(); } // suggestions are a convenience: a failure just shows none
}

// A pick: looked up by its OpenStreetMap id, kept as a candidate and built in code. If the lookup fails, the words go
// to the analyst as a normal message.
async function pick(s) {
  const words = `${s.name}${s.where ? `, ${s.where}` : ""}`;
  const say = $("say");
  const m = mode;
  mode = null;
  clear();
  // The hand-over row: the words go to the analyst as a message.
  if (s.ask) { say.value = ""; say.dispatchEvent(new Event("input")); await send(m?.askText ? m.askText(s.ask) : `Find ${s.ask}`); m?.onEnd?.(); return; }
  // The place already on the map, offered first by a skill's chip: nothing to look up or make.
  if (s.place) { say.value = ""; say.dispatchEvent(new Event("input")); m?.onPlace?.(s.place); return; }
  say.value = "";
  say.dispatchEvent(new Event("input"));
  activity(`Looking up “${s.name}” in OpenStreetMap…`, true, "search");
  startSearchRipple();
  let cand = null;
  try { cand = await lookupOsm(s.osm, { fetchFn: host.fetchFn, headers: host.headers }); } catch { /* falls back below */ }
  stopSearchRipple();
  if (!cand) { activity(""); await send(m ? `Find ${words}` : words); m?.onEnd?.(); return; }
  const id = tools.keepCandidate(cand);
  const shape = cand.geometry.type === "Point" && !cand.outline ? "point" : "feature";
  const before = new Set(host.places().map((p) => p.name));
  await send(words, words, { name: "make_place", input: { anchor: id, shape, words, match: "named_place",
    reason: "Picked by the person from the place suggestions (OpenStreetMap, via Photon), then looked up in OpenStreetMap by its id." } });
  const made = host.places().find((p) => !before.has(p.name));
  if (made) m?.onPlace?.(made.name); else m?.onEnd?.();
}
// Enter with nothing in focus while a mode is on takes the first suggestion (the box is a search box then).
export function pickFirst() { if (mode && list.length) { pick(list[active >= 0 ? active : 0]); return true; } return false; }

export function initTypeahead() {
  const say = $("say"), form = $("ask");
  box = el("div", null, "suggest");
  box.setAttribute("role", "listbox");
  box.setAttribute("aria-label", "Place suggestions");
  box.hidden = true;
  form.before(box);
  say.addEventListener("input", () => {
    clearTimeout(timer);
    if (say.value.startsWith("/")) { clear(); return; } // the tools menu's shortcut (js/ws/modes.js)
    if (!mode && !typeaheadOn()) return;
    if (!mode && !suggestQuery(say.value)) { clear(); return; }
    timer = setTimeout(() => ask(say.value), PAUSE_MS);
  });
  // Before the box's own Enter-to-send (a capture listener on the box runs first): arrows move through the
  // suggestions, and the map follows the one in focus; Enter picks it; Escape puts them away.
  say.addEventListener("keydown", (e) => {
    if (!list.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = e.key === "ArrowDown" ? (active + 1) % list.length : (active <= 0 ? list.length : active) - 1;
      mark();
      if (!inView(list[active].lonlat)) flyToPoint(list[active].lonlat, 11);
    } else if (e.key === "Enter" && !e.shiftKey && (active >= 0 || mode)) {
      e.preventDefault(); e.stopImmediatePropagation();
      pick(list[active >= 0 ? active : 0]);
    } else if (e.key === "Escape") { e.preventDefault(); clear(); }
  }, true);
  form.addEventListener("submit", () => clear(), true);
}
