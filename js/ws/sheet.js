// On a phone the panel is a bottom sheet; and the settings behind the gear.
import { getUserKey, setUserKey } from "../claude.js";
import { W, $, C, store } from "./state.js";
import { setShapeColour } from "./places.js";
import { host, loadIndustry } from "./host.js";
import { applyUnits, autoUnits } from "./map.js";
import { note } from "./chat.js";

// ---- phone: the panel is a bottom sheet -------------------------------------------------
let panel, handleBtn;
export function setSheet(open, { tall = false } = {}) {
  panel.classList.toggle("collapsed", !open);
  panel.classList.toggle("tall", !!(open && tall));
  handleBtn.setAttribute("aria-expanded", String(open));
}
// Opening never lowers a sheet that's already tall.
export function expandSheet({ tall = false } = {}) { if (innerWidth <= 720) setSheet(true, { tall: tall || (!panel.classList.contains("collapsed") && panel.classList.contains("tall")) }); }

// ---- settings: the gear on the panel (four tabs since 20 Dec; words in docs/words.md) ------------------------
let dlg;
let form;
function paintSettings() {
  // Industry: a dropdown to save space (Rob, 22 Nov). Profiles not ready yet show as disabled "coming soon" options.
  const list = W.industries?.industries || [];
  form.industry.replaceChildren(...list.map((i) => Object.assign(document.createElement("option"), {
    value: i.id, disabled: i.status !== "ready", selected: i.id === W.profile?.id,
    textContent: i.status === "ready" ? i.label : `${i.label} (coming soon)`,
  })));
  paintIndustryAbout();
  form.esri.checked = host.esriLicence();
  form.nonCommercial.checked = host.nonCommercial();
  form.shareAlike.checked = host.shareAlike();
  form.mergeShapes.checked = host.mergeShapes();
  form.analyst.checked = host.analyst() !== "off";
  form.shareSessions.checked = store.get("shareSessions") !== "no";
  form.openfreemap.checked = store.get("basemap") === "openfreemap";
  const chosen = store.get("units");
  form.querySelectorAll('input[name="units"]').forEach((r) => { r.checked = chosen == null ? r.value === "auto" : r.value === chosen; });
  const preset = [...form.querySelectorAll("[data-colour]")].find((b) => b.dataset.colour.toLowerCase() === C.pole.toLowerCase());
  form.querySelectorAll("[data-colour]").forEach((b, i) => { b.setAttribute("aria-checked", String(b === preset)); b.tabIndex = b === preset || (!preset && i === 0) ? 0 : -1; });
  form.colour.value = C.pole;
  form.querySelector(".pick").classList.toggle("on", !preset);
  const key = getUserKey();
  form.key.value = "";
  form.key.placeholder = key ? `Using your key (…${key.slice(-4)})` : "sk-ant-…";
  $("key-status").textContent = key
    ? "Your key is in use for this tab and calls are billed to you. It's never stored. Clear it to go back to Tobler's daily allowance."
    : "Optional. Used for this tab only and never stored. Without one, Tobler's daily allowance is used.";
}
// The tabs (20 Dec, the settings review): General, Data and licences, Privacy and account, Advanced. A tablist with a
// roving tabindex: arrows, Home and End move between tabs and show them (the panels are static, so no Enter needed).
const TABS = ["general", "data", "privacy", "advanced"];
function showTab(name, { focus = false } = {}) {
  for (const t of TABS) {
    const tab = $(`set-tab-${t}`), panel = $(`set-${t}`), on = t === name;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    panel.hidden = !on;
    if (on && focus) tab.focus();
  }
  dlg.querySelector(".set-panels").scrollTop = 0;
}
/** Open Settings at a tab (General by default, every time), focused on the tab, or on a named field in it (the welcome
 *  card's link lands on the sharing switch; Delete account's Keep goes back to its button). */
export function openSettings(tab = "general", focusOn = null) {
  paintSettings();
  if (!dlg.open) dlg.showModal();
  showTab(tab, { focus: !focusOn });
  const el = typeof focusOn === "string" ? (form.elements[focusOn] || dlg.querySelector(focusOn)) : focusOn;
  if (el) { el.scrollIntoView({ block: "nearest" }); el.focus(); }
}
function paintIndustryAbout() {
  const i = (W.industries?.industries || []).find((x) => x.id === form.industry.value);
  form.querySelector(".industry-about").textContent = i?.about || "";
}

export function initSheet() {
  panel = $("panel");
  handleBtn = $("handle");
  // On a phone the sheet has three heights: lowered (the map), half (a run card, since 14 Dec), and tall (a plan card,
  // or reading at length). The handle steps through them: lowered → half → tall → lowered (Rob, 30 Nov).
  handleBtn.addEventListener("click", () => {
    if (panel.classList.contains("collapsed")) setSheet(true);
    else if (innerWidth <= 720 && !panel.classList.contains("tall")) setSheet(true, { tall: true });
    else setSheet(false);
  });
  // Going to type sets a tall sheet back to half, so the place line and the skill chips are there again.
  $("say").addEventListener("focus", () => { if (panel.classList.contains("tall")) setSheet(true); });
  // On a phone the sheet starts closed so the map shows, except on the first visit, when the welcome card is the
  // point: a newcomer otherwise sees an empty map and a handle (Rob, 22 Nov).
  if (innerWidth <= 720) { const first = !store.get("welcomed"); setSheet(first); store.set("welcomed", "yes"); }
  document.querySelectorAll(".tools [data-mode]").forEach((b) => b.addEventListener("click", () => {
    if (innerWidth <= 720 && b.dataset.mode !== "select") setSheet(false);
  }));
  dlg = $("settings");
  form = dlg.querySelector("form");
  form.industry.addEventListener("change", () => {
    const id = form.industry.value;
    paintIndustryAbout();
    store.set("industry", id);
    loadIndustry(id).catch((e) => note(`That industry didn't load: ${e.message}`));
  });
  $("gear").addEventListener("click", () => openSettings());
  const tabs = [...dlg.querySelectorAll('[role="tab"]')];
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => showTab(t.dataset.tab));
    t.addEventListener("keydown", (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to == null) return;
      e.preventDefault();
      showTab(tabs[(to + tabs.length) % tabs.length].dataset.tab, { focus: true });
    });
  });
  // Click outside the box closes it.
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  form.esri.addEventListener("change", () => store.set("esriLicence", form.esri.checked ? "yes" : null));
  form.nonCommercial.addEventListener("change", () => store.set("nonCommercial", form.nonCommercial.checked ? "yes" : null));
  form.shareAlike.addEventListener("change", () => store.set("shareAlike", form.shareAlike.checked ? null : "no"));
  form.mergeShapes.addEventListener("change", () => store.set("mergeShapes", form.mergeShapes.checked ? null : "no"));
  form.analyst.addEventListener("change", () => store.set("analyst", form.analyst.checked ? null : "off"));
  form.shareSessions.addEventListener("change", () => store.set("shareSessions", form.shareSessions.checked ? null : "no"));
  // The live map's background (js/basemap.js): read as the map is made, so it applies on the next load.
  form.openfreemap.addEventListener("change", () => store.set("basemap", form.openfreemap.checked ? "openfreemap" : null));
  // "settings" in the welcome card's note opens the dialog at the sharing switch, on Privacy and account.
  document.querySelectorAll("[data-open-settings]").forEach((b) => b.addEventListener("click", () => openSettings("privacy", "shareSessions")));
  form.querySelectorAll('input[name="units"]').forEach((r) => r.addEventListener("change", () => {
    if (!r.checked) return;
    // "From the site's country" forgets the choice; anything else is the person's and is kept (it always wins).
    if (r.value === "auto") { store.set("units", null); autoUnits(W.lastDescribed?.p, W.lastDescribed?.d, { force: true }); return; }
    store.set("units", r.value);
    applyUnits(r.value);
  }));
  form.querySelectorAll("[data-colour]").forEach((b) => b.addEventListener("click", () => { setShapeColour(b.dataset.colour); paintSettings(); }));
  // The colours are a radio group: one tab stop (the chosen one), arrows move along it and pick.
  const swatches = () => [...form.querySelectorAll("[data-colour]")];
  form.querySelector(".colours").addEventListener("keydown", (e) => {
    const list = swatches(), at = list.indexOf(document.activeElement);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (at < 0 || !step) return;
    e.preventDefault();
    const next = list[(at + step + list.length) % list.length];
    next.click(); next.focus();
  });
  form.colour.addEventListener("input", () => { setShapeColour(form.colour.value); paintSettings(); });
  form.querySelector('[data-op="key-save"]').addEventListener("click", () => {
    const k = form.key.value.trim();
    if (!k) return;
    if (!/^sk-ant-/.test(k)) { $("key-status").textContent = "That doesn't look like an Anthropic key (they start sk-ant-). Nothing was changed."; return; }
    setUserKey(k); paintSettings();
  });
  form.querySelector('[data-op="key-clear"]').addEventListener("click", () => { setUserKey(""); paintSettings(); });
  form.key.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); form.querySelector('[data-op="key-save"]').click(); } });
}
