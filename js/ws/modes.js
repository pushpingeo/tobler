// The tools menu and mode chips (13 Dec, Rob; a prototype behind ?modes=1; design and UX review:
// claude/composer-modes-design-2026-12-13.md in the claude.ai project).
// A "+" in the box (it takes the draw button's place) opens one menu: skills first, then ways to set the site, with
// the welcome card's own words. It filters as you type; "/" in an empty box opens it too, as a shortcut shown on each
// row. Picking "Find a place by name" or a skill puts a chip in the box: the box is then a place search (type-ahead on
// every keystroke), its last row hands the words to the analyst, and a pick ends the mode. A skill's chip offers the
// place already on the map first; once a place is picked or made, the skill is asked for in code (the plan card for a
// screen), with no model call.
import { W, $ } from "./state.js";
import { el, send, focusedOrLatest } from "./chat.js";
import { openTray } from "./places.js";
import { setTypeaheadMode, typeaheadMode } from "./typeahead.js";

export const modesOn = () => new URLSearchParams(globalThis.location?.search || "").get("modes") === "1";

const PLACEHOLDER_FIND = "Type a place name. Enter picks the first match";
const PLACEHOLDER_SKILL = "Which site? Type a name";

// The menu's rows, skills first (what people come for), then the ways to set the site. Each has a slash word.
function items() {
  const skills = (W.profile?.skills_offered || []).map((s) => ({
    group: "Screen and study", slash: s.id === "screen" ? "screen" : s.id.split("-")[0],
    label: s.id === "screen" ? "Constraints screen" : s.label, soon: s.status !== "ready", skill: s,
  }));
  return [...skills,
    { group: "Set the site", slash: "find", label: "Find a place by name", find: true },
    { group: "Set the site", slash: "draw", label: "Draw it on the map", draw: true },
    { group: "Set the site", slash: "file", label: "Use a site file", file: true }];
}

let menu = null, chip = null, rows = [], at = 0, filter = "", placeholder = "";
const say = () => $("say");

function openMenu(text = "") {
  filter = text; at = 0;
  const f = filter.toLowerCase();
  rows = items().filter((r) => !f || r.slash.startsWith(f) || r.label.toLowerCase().split(/\s+/).some((w) => w.startsWith(f)));
  menu.replaceChildren();
  let group = null;
  rows.forEach((r, i) => {
    if (r.group !== group) { group = r.group; menu.append(el("p", group, "mode-group")); }
    const b = el("button", null, `mode-row${i === at ? " on" : ""}${r.soon ? " soon" : ""}`);
    b.type = "button";
    b.setAttribute("role", "option");
    b.append(el("span", r.label), el("kbd", `/${r.slash}`));
    if (r.soon) b.append(el("em", "soon"));
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("mouseenter", () => { at = i; mark(); });
    b.addEventListener("click", () => choose(r));
    menu.append(b);
  });
  if (!rows.length) menu.append(el("p", "Nothing matches. Type a message instead.", "mode-group"));
  menu.hidden = false;
  $("modeplus").setAttribute("aria-expanded", "true");
}
function closeMenu() { if (!menu) return; menu.hidden = true; rows = []; $("modeplus")?.setAttribute("aria-expanded", "false"); }
function mark() { menu.querySelectorAll(".mode-row").forEach((b, i) => b.classList.toggle("on", i === at)); }

function choose(r) {
  closeMenu();
  const box = say();
  box.value = ""; box.dispatchEvent(new Event("input"));
  if (r.soon) return;
  if (r.draw) { openTray(true); return; }
  if (r.file) { $("site-file").click(); return; }
  setChip(r.find ? "Find a place" : r.label, r);
  box.placeholder = r.find ? PLACEHOLDER_FIND : PLACEHOLDER_SKILL;
  box.focus();
  const here = !r.find && focusedOrLatest();
  setTypeaheadMode({
    lead: here ? [{ place: here.name, name: here.name, kind: "on the map", where: "" }] : [],
    askLabel: r.find ? null : (q) => `Ask Tobler: ${r.label.toLowerCase()} for “${q}”`,
    askText: r.find ? null : (q) => (r.skill.id === "screen" ? `Screen ${q} for environmental constraints` : `Run the ${r.label.toLowerCase()} for ${q}`),
    onPlace: (name) => { endMode(); if (!r.find) runSkill(r.skill, r.label, name); },
    onEnd: () => endMode(),
  });
}
// The skill, asked for in code on the place: the screen's plan card, or the study's run, as the skill chips do.
function runSkill(skill, label, place) {
  if (skill.id === "screen") { const t = `Screen ${place} for environmental constraints`; send(t, t, { name: "screen_site", input: { place } }); return; }
  const t = `Run the ${label.toLowerCase()} for ${place}`;
  send(t, t, { name: "run_study", input: { place, study: skill.id } });
}

function setChip(text) {
  chip.replaceChildren(el("span", text));
  const x = el("button", "×", "mode-x"); x.type = "button"; x.title = "Back to chat"; x.setAttribute("aria-label", `Stop: ${text}`);
  x.addEventListener("click", () => { endMode(); say().focus(); });
  chip.append(x);
  chip.hidden = false;
}
function endMode() {
  if (chip) chip.hidden = true;
  if (typeaheadMode()) setTypeaheadMode(null);
  say().placeholder = placeholder;
}

export function initModes() {
  if (!modesOn()) return;
  const form = $("ask"), box = say();
  placeholder = box.placeholder = "Where should we look? A place, an area, or + for tools";
  // "+" takes the draw button's place: drawing is a row of its menu (UX review: one icon, not two).
  $("drawbtn").hidden = true;
  const plus = el("button", null, "modeplus");
  plus.type = "button"; plus.id = "modeplus"; plus.title = "Tools and skills"; plus.setAttribute("aria-haspopup", "listbox"); plus.setAttribute("aria-expanded", "false");
  plus.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span class="sr">Tools and skills</span>';
  plus.addEventListener("click", () => (menu.hidden ? openMenu() : closeMenu()));
  $("drawbtn").after(plus);
  chip = el("div", null, "mode-chip"); chip.hidden = true;
  plus.after(chip);
  menu = el("div", null, "mode-menu"); menu.hidden = true; menu.setAttribute("role", "listbox"); menu.setAttribute("aria-label", "Tools and skills");
  form.before(menu);
  // "/" in an empty box opens the menu, and what follows filters it.
  let bySlash = false;
  box.addEventListener("input", () => {
    if (typeaheadMode()) return;
    if (box.value.startsWith("/") && !/\s/.test(box.value)) { bySlash = true; openMenu(box.value.slice(1)); }
    else if (bySlash) { bySlash = false; closeMenu(); }
  });
  // Enter before any suggestion has come back, in a mode: the words go to the analyst, said as the mode means them.
  form.addEventListener("submit", () => {
    const m = typeaheadMode(), t = box.value.trim();
    if (!m) return;
    if (t) box.value = m.askText ? m.askText(t) : `Find ${t}`;
    endMode();
  }, true);
  box.addEventListener("keydown", (e) => {
    if (!menu.hidden && rows.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); at = (at + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length; mark(); return; }
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); choose(rows[at]); return; }
    }
    if (e.key === "Escape" && !menu.hidden) { e.preventDefault(); closeMenu(); if (box.value.startsWith("/")) box.value = ""; return; }
    // Backspace in an empty box takes the chip away.
    if (e.key === "Backspace" && !box.value && !chip.hidden) { e.preventDefault(); endMode(); }
  }, true);
  document.addEventListener("click", (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target.closest("#modeplus") !== plus) closeMenu(); });
}
