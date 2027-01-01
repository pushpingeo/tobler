// Find a place by name (13 Dec; the panel review, Rob's yes 10:58: claude/panel-review-2026-12-13.md in the claude.ai
// project). A magnifier in the box, beside the draw button, one click (Rob, 16:33: in the draw tray it took two, which
// defeats a quick search). While it's on (the button red, the placeholder saying so) the box is a place search for one
// pick: suggestions from Photon on every keystroke from two characters (js/ws/typeahead.js); Enter takes the first; a
// pick makes the place in code, with no model call; the last row sends the words as an ordinary message. A pick, a
// send, Escape, Backspace in an empty box or the button again ends it. Type-ahead never guesses at a sentence typed in
// the ordinary chat box (the setting that did fired on questions). Before 13 Dec ~11:30 this file was the ?modes=1
// prototype (a "+" menu of skills and ways to set the site), named modes.js until 14 Dec (H17).
import { $ } from "./state.js";
import { openTray } from "./places.js";
import { setTypeaheadMode, typeaheadMode } from "./typeahead.js";

// On a phone the box is about 160 px wide beside four buttons, so the placeholders are short enough for one line (a
// three-line placeholder made the box jump when the first letter was typed).
const narrow = () => matchMedia("(max-width: 720px)").matches;
const findPlaceholder = () => (narrow() ? "Type a place name" : "Find a place: type its name. Enter picks the first match");
let placeholder = "", first = ""; // what it says now outside Find; what it opened with
const say = () => $("say");

// Start Find: the drawing tray closes, the button goes red and the box takes the focus.
export function startFind() {
  openTray(false);
  const box = say();
  box.value = ""; box.dispatchEvent(new Event("input"));
  setButton(true);
  box.placeholder = findPlaceholder();
  box.focus();
  setTypeaheadMode({ onPlace: () => endFind(), onEnd: () => endFind() });
}
function setButton(on) {
  const b = $("findbtn");
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", String(on));
}
/** What the box asks for, once the current site has an analysis: the next thing is a question about it, or another site
 *  (Rob, 1 Jan, U28). Left alone while Find has the box. */
export function paintAsk(analysed) {
  const box = say();
  if (!box || box.disabled || !first) return;
  const next = analysed ? (narrow() ? "Ask, or name a place" : "Ask about this site, or name another") : first;
  if (next === placeholder) return;
  placeholder = next;
  if (typeaheadMode()) return;
  box.placeholder = next;
  if (!box.value) box.dispatchEvent(new Event("input")); // the box takes the height its words need
}
export function endFind() {
  setButton(false);
  if (typeaheadMode()) setTypeaheadMode(null);
  say().placeholder = placeholder;
}

export function initFind() {
  const form = $("ask"), box = say();
  // Not when the map couldn't start: the box is off and its placeholder says why (ws/map.js noMap).
  if (narrow() && !box.disabled) { box.placeholder = "Where should we look?"; box.dispatchEvent(new Event("input")); }
  first = placeholder = box.placeholder;
  $("findbtn").addEventListener("click", () => { if (typeaheadMode()) { endFind(); say().focus(); } else startFind(); });
  // Enter before any suggestion has come back: the words go as typed, as an ordinary message.
  form.addEventListener("submit", () => { if (typeaheadMode()) endFind(); }, true);
  box.addEventListener("keydown", (e) => {
    if (!typeaheadMode()) return;
    // Backspace in an empty box, or Escape, ends it.
    if ((e.key === "Backspace" && !box.value) || e.key === "Escape") { e.preventDefault(); endFind(); }
  }, true);
}
