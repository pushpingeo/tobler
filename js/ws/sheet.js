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

// ---- settings: the gear on the panel ----------------------------------------------------------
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
  form.querySelectorAll("[data-colour]").forEach((b) => b.setAttribute("aria-checked", String(b === preset)));
  form.colour.value = C.pole;
  form.querySelector(".pick").classList.toggle("on", !preset);
  const key = getUserKey();
  form.key.value = "";
  form.key.placeholder = key ? `Using your key (…${key.slice(-4)})` : "sk-ant-…";
  $("key-status").textContent = key
    ? "Your key is in use for this tab: Tobler's server passes it to Anthropic with each call (never storing it), and calls are billed to you. Clear it to go back to Tobler's shared allowance."
    : "Optional. Without one, Tobler's shared daily allowance is used. A key is kept for this tab only. Tobler's server passes it to Anthropic with each call and never stores it.";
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
  $("gear").addEventListener("click", () => { paintSettings(); form.querySelector(".advanced").open = false; dlg.showModal(); });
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
  // "settings" in the welcome card's note opens the dialog at the sharing switch.
  document.querySelectorAll("[data-open-settings]").forEach((b) => b.addEventListener("click", () => {
    paintSettings(); dlg.showModal();
    form.querySelector(".advanced").open = true; // the sharing switch lives under Advanced
    form.shareSessions.closest("fieldset").scrollIntoView({ block: "nearest" });
    form.shareSessions.focus();
  }));
  form.querySelectorAll('input[name="units"]').forEach((r) => r.addEventListener("change", () => {
    if (!r.checked) return;
    // "From the site's country" forgets the choice; anything else is the person's and is kept (it always wins).
    if (r.value === "auto") { store.set("units", null); autoUnits(W.lastDescribed?.p, W.lastDescribed?.d, { force: true }); return; }
    store.set("units", r.value);
    applyUnits(r.value);
  }));
  form.querySelectorAll("[data-colour]").forEach((b) => b.addEventListener("click", () => { setShapeColour(b.dataset.colour); paintSettings(); }));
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
