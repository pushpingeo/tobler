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
    b.append(el("b", s.name), el("span", [s.kind, s.where].filter(Boolean).join(" · ")));
    b.addEventListener("mouseenter", () => { active = i; mark(); });
    b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the box's focus
    b.addEventListener("click", () => pick(s));
    box.append(b);
  });
  box.append(el("p", "Suggestions: OpenStreetMap, via Photon", "suggest-credit"));
  box.hidden = false;
  showSuggestions(list, active);
}
function mark() {
  box.querySelectorAll(".suggest-chip").forEach((b, i) => { b.classList.toggle("on", i === active); b.setAttribute("aria-selected", String(i === active)); });
  showSuggestions(list, active);
}

async function ask(text) {
  const q = suggestQuery(text);
  if (!q || W.busy || !typeaheadOn()) { clear(); return; }
  const n = ++asked;
  const v = viewCentre();
  try {
    const got = await suggestPlaces(q, { near: v?.lonlat, zoom: v?.zoom, fetchFn: host.fetchFn });
    if (n !== asked) return; // something newer was typed
    list = got; active = -1; paint();
  } catch { if (n === asked) clear(); } // suggestions are a convenience: a failure just shows none
}

// A pick: looked up by its OpenStreetMap id, kept as a candidate and built in code. If the lookup fails, the words go
// to the analyst as a normal message.
async function pick(s) {
  const words = `${s.name}${s.where ? `, ${s.where}` : ""}`;
  const say = $("say");
  clear();
  say.value = "";
  say.dispatchEvent(new Event("input"));
  activity(`Looking up “${s.name}” in OpenStreetMap…`, true, "search");
  startSearchRipple();
  let cand = null;
  try { cand = await lookupOsm(s.osm, { fetchFn: host.fetchFn, headers: host.headers }); } catch { /* falls back below */ }
  stopSearchRipple();
  if (!cand) { activity(""); send(words); return; }
  const id = tools.keepCandidate(cand);
  const shape = cand.geometry.type === "Point" && !cand.outline ? "point" : "feature";
  send(words, words, { name: "make_place", input: { anchor: id, shape, words, match: "named_place",
    reason: "Picked by the person from the place suggestions (OpenStreetMap, via Photon), then looked up in OpenStreetMap by its id." } });
}

export function initTypeahead() {
  const say = $("say"), form = $("ask");
  box = el("div", null, "suggest");
  box.setAttribute("role", "listbox");
  box.setAttribute("aria-label", "Place suggestions");
  box.hidden = true;
  form.before(box);
  say.addEventListener("input", () => {
    clearTimeout(timer);
    if (!typeaheadOn()) return;
    if (!suggestQuery(say.value)) { clear(); return; }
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
    } else if (e.key === "Enter" && !e.shiftKey && active >= 0) {
      e.preventDefault(); e.stopImmediatePropagation();
      pick(list[active]);
    } else if (e.key === "Escape") { e.preventDefault(); clear(); }
  }, true);
  form.addEventListener("submit", () => clear(), true);
}
