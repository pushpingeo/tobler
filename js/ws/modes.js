// Find a place by name (13 Dec; the panel review, Rob's yes 10:58: claude/panel-review-2026-12-13.md in the claude.ai
// project). The button beside the box sets the site: its tray starts with Find, then the drawing tools and a file.
// Find puts a "Find a place ×" chip in the box: the box is then a place search for one pick (suggestions from Photon
// on every keystroke from two characters, js/ws/typeahead.js), and its last row sends the words as an ordinary
// message. A pick makes the place in code, with no model call; a pick or a send ends it. There is no setting and no
// "/" menu: type-ahead never guesses at a sentence typed in the ordinary chat box (it fired on questions).
// (Before 13 Dec ~11:30 this file was the ?modes=1 prototype: a "+" menu of skills and ways to set the site.)
import { $ } from "./state.js";
import { el } from "./chat.js";
import { openTray } from "./places.js";
import { setTypeaheadMode, typeaheadMode } from "./typeahead.js";

const PLACEHOLDER_FIND = "Type a place name. Enter picks the first match";
let chip = null, placeholder = "";
const say = () => $("say");

// Start Find: the tray closes, the chip goes in the box and the box takes the focus.
export function startFind() {
  openTray(false);
  const box = say();
  box.value = ""; box.dispatchEvent(new Event("input"));
  setChip("Find a place");
  box.placeholder = PLACEHOLDER_FIND;
  box.focus();
  setTypeaheadMode({
    lead: [],
    askLabel: (q) => `Send “${q}” as a message`,
    askText: (q) => q,
    onPlace: () => endFind(),
    onEnd: () => endFind(),
  });
}

function setChip(text) {
  chip.replaceChildren(el("span", text));
  const x = el("button", "×", "mode-x"); x.type = "button"; x.title = "Back to chat"; x.setAttribute("aria-label", `Stop: ${text}`);
  x.addEventListener("click", () => { endFind(); say().focus(); });
  chip.append(x);
  chip.hidden = false;
}
export function endFind() {
  if (chip) chip.hidden = true;
  if (typeaheadMode()) setTypeaheadMode(null);
  say().placeholder = placeholder;
}

export function initModes() {
  const form = $("ask"), box = say();
  placeholder = box.placeholder;
  chip = el("div", null, "mode-chip"); chip.hidden = true;
  $("drawbtn").after(chip);
  document.querySelector('.tools [data-action="find"]')?.addEventListener("click", startFind);
  // Enter before any suggestion has come back: the words go as typed, as an ordinary message.
  form.addEventListener("submit", () => { if (typeaheadMode()) endFind(); }, true);
  box.addEventListener("keydown", (e) => {
    if (!typeaheadMode()) return;
    // Backspace in an empty box, or Escape, takes the chip away.
    if ((e.key === "Backspace" && !box.value) || e.key === "Escape") { e.preventDefault(); endFind(); }
  }, true);
}
