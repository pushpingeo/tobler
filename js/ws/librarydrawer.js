// The library drawer (the working set, step 4; design: the claude.ai project's claude/working-set-design-2026-12-19.md,
// "The library", mock-up B; Rob's pick 19 Dec ~06:45): opened from the site header in the panel (since 20 Dec ~11:50,
// Rob's cards, the header opens it directly, and "On the map" at the top of the side list switches between the open
// sites, shows each one's newest analysis, closes them and starts a new site), a drawer
// over the map in the frame the tabs use (the map stays loaded under it); on a phone a full-screen sheet. Projects down
// the side with counts, "Not in a project" and Archive; the chosen project's sites with Open or Close, Move to
// project, Rename, Archive and Delete (20 Dec), and each site's screens with Archive. Where things are kept is said at the top.
// Reading and doing are js/ws/library.js; the rules js/library.js. This file only draws and asks.
import { sideList, inView, screensOf, whereKept, siteMeta, toOpenAll, NONE, ARCHIVE, deleteSiteWords, deleteProjectWords, namesMatch } from "../library.js";
import { analysisRef } from "../runname.js";
import { W, asset, places, changed } from "./state.js";
import { el } from "./chat.js";
import { setSheet } from "./sheet.js";
import { onMapSites, showSite, showAnalysis, newSite } from "./runcard.js";
import * as L from "./library.js";
import { askConfirm } from "./confirm.js";

const phone = () => innerWidth <= 720;
const day = (t) => (t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""); // "18 Dec", whatever the browser's locale
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const ON_MAP = "on-map"; // the side list's first pick: the sites on the page
const S = { view: null, data: null, details: new Map(), working: false, opener: null };
let box, whereLine, movedLine, side, main, status;

function button(text, cls, op, onClick, label = null) {
  const b = el("button", text, cls);
  b.type = "button";
  if (op) b.dataset.op = op;
  if (label) b.setAttribute("aria-label", label);
  b.addEventListener("click", onClick);
  return b;
}
function say(text, error = false) { status.textContent = text || ""; status.hidden = !text; status.classList.toggle("error", !!error); }

/** Do one thing, then read everything again and redraw (the switcher too). */
async function act(fn) {
  if (S.working) return;
  S.working = true;
  box.setAttribute("aria-busy", "true");
  let r;
  try { r = await fn(); } catch (e) { r = { ok: false, said: `That didn't work: ${e.message}` }; }
  try { await load(); } catch { /* the error is said below */ }
  S.working = false;
  box.removeAttribute("aria-busy");
  if (r?.said) say(r.said, !r.ok);
  changed("library"); // whatever was done (a move, a rename, a project made or gone), the site header follows
  return r;
}

async function load() {
  S.data = await L.readAll();
  const ids = new Set([...S.data.projects.map((p) => String(p.id)), NONE, ARCHIVE, ON_MAP]);
  if (!S.view || !ids.has(String(S.view))) {
    const focus = [...places.values()].find((p) => p.name === W.focusName);
    const ofFocus = focus && S.data.sites.find((s) => s.id === String(focus.id))?.project;
    const first = sideList(S.data).projects[0]?.id;
    S.view = (ofFocus && ids.has(String(ofFocus)) ? ofFocus : null) || (S.data.account ? null : S.data.active) || first || NONE;
    if (!ids.has(String(S.view))) S.view = first || NONE;
  }
  paint();
  if (S.data.account) fillDetails();
}

// Signed in: sizes and screens for the view's sites, read once per opening (one request).
async function fillDetails() {
  if (S.view === ON_MAP) return;
  const v = inView(S.view, S.data);
  const ids = [...v.sites, ...v.projects.flatMap((p) => p.sites)].map((s) => s.id).filter((id) => !S.details.has(id));
  if (!ids.length) return;
  try {
    const got = await L.details(ids);
    for (const [id, d] of got) S.details.set(id, d);
    for (const id of ids) if (!S.details.has(id)) S.details.set(id, { size: "", runs: [], away: [] });
    paint();
  } catch (e) { say(`Your account's analyses didn't load: ${e.message}`, true); }
}

function paint() {
  const d = S.data;
  whereLine.textContent = whereKept({ account: d.account, projects: d.kept });
  movedLine.hidden = !d.moved?.length;
  movedLine.textContent = d.moved?.length ? `In your account: ${d.moved.map((m) => `${m.name} (${m.part ? "partly, " : ""}since ${day(m.at)})`).join(", ")}. Sign in to open ${d.moved.length === 1 ? "it" : "them"}.` : "";
  const list = sideList(d);
  const nav = el("ul", null, "lib-nav");
  const navItem = (id, name, count, extra = "") => {
    const li = el("li");
    const b = button(null, `lib-pick${String(S.view) === String(id) ? " on" : ""}`, "lib-view", () => {
      S.view = id; say("");
      // Signed in, the project picked here is where new sites go (Rob's card, 19 Dec ~21:10); the archive isn't a pick.
      if (d.account && id !== ARCHIVE && id !== ON_MAP) { L.pick(id); d.active = L.newSitesProject(); }
      paint(); if (d.account) fillDetails();
    });
    b.dataset.view = id;
    if (String(S.view) === String(id)) b.setAttribute("aria-current", "true");
    b.append(el("span", name, "name"), el("span", String(count), "n"));
    if (extra) b.append(el("span", extra, "tag"));
    li.append(b);
    return li;
  };
  const here = "new sites go here";
  nav.append(navItem(ON_MAP, "On the map", onMapSites().length));
  for (const p of list.projects) nav.append(navItem(p.id, p.name, p.count, d.active && String(d.active) === String(p.id) ? here : ""));
  if (d.account || list.none) nav.append(navItem(NONE, "No project", list.none, d.account && !d.active ? here : ""));
  nav.append(navItem(ARCHIVE, "Archive", list.archive));
  const adder = el("div", null, "lib-new");
  adder.append(button("+ New project", "chip", "lib-new-project", () => askName(adder, "", "Name the new project", async (name) => {
    const r = await act(() => L.newProject(name));
    if (r?.ok && r.id) { S.view = r.id; paint(); }
  })));
  side.replaceChildren(nav, adder);
  main.replaceChildren(...(S.view === ARCHIVE ? archiveView() : S.view === ON_MAP ? onMapView() : projectView()));
}

// A name asked inline (no prompt()): an input with Save and Cancel in place of `slot`'s contents.
function askName(slot, value, label, then) {
  const keep = [...slot.childNodes];
  const form = el("form", null, "lib-name");
  const input = Object.assign(document.createElement("input"), { type: "text", value, maxLength: 120, required: true });
  input.setAttribute("aria-label", label);
  const ok = el("button", "Save", "chip primary"); ok.type = "submit";
  const cancel = button("Cancel", "chip", null, () => slot.replaceChildren(...keep));
  form.append(input, ok, cancel);
  form.addEventListener("submit", (ev) => { ev.preventDefault(); const v = input.value.trim(); if (v) then(v); });
  form.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); slot.replaceChildren(...keep); } });
  slot.replaceChildren(form);
  input.focus();
  input.select();
}

// Delete, asked (Rob's cards, 20 Dec): in Tobler's own confirm (js/ws/confirm.js, ~15:20), naming a site's screens; a
// project that holds sites by typing its name, saying what can't be called back; an empty project plainly.
async function askDeleteSite(s, screens) {
  const [words, note] = deleteSiteWords({ name: s.name, screens, account: S.data.account }).split("\n\n");
  if (await askConfirm({ title: "Delete site", words, note })) act(() => L.deleteSite(s));
}
async function askDeleteProject(p, sites) {
  const screens = sites.reduce((a, s) => a + (screensFor(s) || 0), 0);
  const ask = deleteProjectWords({ name: p.name, sites: sites.length, screens, account: S.data.account });
  if (await askConfirm({ title: "Delete project", words: ask.words, note: ask.note, typed: ask.typed ? p.name : null, match: namesMatch })) act(() => L.deleteProject(p.id, { name: p.name }));
}
// A project's sites, live and archived, as the confirm counts them.
const sitesOf = (id) => S.data.sites.filter((s) => String(s.project) === String(id));
const screensFor = (s) => { const det = S.data.account ? S.details.get(s.id) : null; return (S.data.account ? det?.runs?.length : s.runs?.length) ?? s.screens ?? 0; };

// On the map (Rob, 20 Dec ~11:50): the sites on the page, the one in focus marked, each with its newest analysis; Show
// brings a site (or that analysis) onto the map and closes the dialog; Close takes a site off the page, still saved;
// Move to and the project's name come from the library's own record of the site, as in a project's list.
function onMapView() {
  const open = onMapSites();
  const head = el("div", null, "lib-head");
  head.append(el("h3", "On the map"), el("div", null, "lib-acts"));
  head.lastChild.append(button("+ New site", "chip", "lib-new-site", () => { close(); if (phone()) setSheet(true); newSite(); }));
  const ul = el("ul", null, "lib-sites");
  if (!open.length) ul.append(el("li", "No sites are open. Open one from its project, or start a new one.", "none"));
  for (const s of open) {
    const li = el("li", null, `lib-site open${s.focus ? " focus" : ""}`);
    if (s.id != null) li.dataset.site = s.id;
    if (s.newest) Object.assign(li.dataset, { run: s.newest.id, state: s.newest.state, stale: String(!!s.newest.stale), shown: String(s.newest.shown) });
    const top = el("div", null, "lib-site-top");
    const name = el("div", null, "lib-site-name");
    name.append(el("strong", s.name), ...(s.focus ? [el("span", "In focus", "lib-open")] : []), ...(s.proposed ? [el("span", "suggested", "lib-open")] : []));
    const n = s.newest;
    // The library's own record of the site (its project), for where it is and Move to; none for a deleted site.
    const rec = s.id != null ? S.data?.sites?.find((x) => String(x.id) === String(s.id)) : null;
    const where = rec ? (S.data.projects.find((p) => String(p.id) === String(rec.project))?.name || "No project") : "";
    const meta = [where, s.size, n ? `${n.ref} · ${n.state}` : "No analyses yet", s.count > 1 ? `${s.count} analyses` : ""].filter(Boolean).join(" · ");
    top.append(name, el("p", meta, `lib-meta${n?.stale ? " stale" : ""}`));
    const acts = el("div", null, "lib-acts");
    if (s.id != null) acts.append(button("Show", s.focus ? "chip" : "chip primary", "lib-show-site", () => { if (showSite(s.id)) close(); }, `Show ${s.name} on the map`));
    if (n && !n.shown) {
      const b = button("Show analysis", "chip", "lib-show-analysis", () => { if (showAnalysis(n.key)) close(); }, `Show ${n.ref} of ${s.name} on the map`);
      b.dataset.key = n.key;
      acts.append(b);
    }
    if (s.id != null) acts.append(button("Close", "chip", "lib-put-away", () => act(() => L.putAway(s.id)), `Close ${s.name} (it stays saved)`));
    const sel = rec && moveSelect(rec);
    if (sel) acts.append(sel);
    li.append(top, acts);
    ul.append(li);
  }
  return [head, ul];
}

function projectView() {
  const d = S.data;
  const proj = d.projects.find((p) => String(p.id) === String(S.view));
  const head = el("div", null, "lib-head");
  const title = el("h3", proj ? proj.name : "No project");
  const acts = el("div", null, "lib-acts");
  const v = inView(S.view, d);
  const get = v.sites.length ? button("Download sites", "chip", "lib-download", () => {
    const gone = d.sites.filter((s) => s.archived_at && (proj ? String(s.project) === String(proj.id) : !d.projects.some((p) => String(p.id) === String(s.project)))).length;
    say("Reading the sites…");
    act(() => L.downloadSites(v.sites, { project: proj?.name || "", archived: gone, asset, status: say }));
  }, `Download ${proj ? `the sites in ${proj.name}` : "the sites in no project"} for a GIS`) : null;
  if (get) get.title = "A zip for your own GIS: a GeoPackage and a QGIS project with each site's note and link, a CSV and a README";
  if (!proj && get) acts.append(get);
  if (proj) {
    // "Open all" (Rob's card, 19 Dec ~21:10): every live site of the project not open yet; above three the nudge asks.
    const toOpen = toOpenAll(proj.id, d.sites);
    if (toOpen.length) acts.append(button(`Open all (${toOpen.length})`, "chip primary", "lib-open-all", async () => {
      const r = await act(() => L.openAll(toOpen));
      if (r?.ok) { close(); if (phone()) setSheet(false); }
    }, `Open all ${toOpen.length} sites in ${proj.name}`));
    acts.append(...(get ? [get] : []),
      button("Rename", "chip", "lib-rename-project", () => askName(head, proj.name, `New name for ${proj.name}`, (name) => act(() => L.renameProject(proj.id, name))), `Rename ${proj.name}`),
      button("Archive project", "chip", "lib-archive-project", () => act(() => L.archiveProject(proj.id, true, { name: proj.name })), `Archive ${proj.name} and its sites`),
      button("Delete…", "chip danger", "lib-delete-project", () => askDeleteProject(proj, sitesOf(proj.id)), `Delete ${proj.name} and its sites`));
  }
  head.append(title, acts);
  const ul = el("ul", null, "lib-sites");
  if (!v.sites.length) ul.append(el("li", proj ? "No sites in this project yet. Move one here, or make one while it's the project new sites go into." : "Every site is in a project.", "none"));
  for (const s of v.sites) ul.append(siteItem(s));
  return [head, ul];
}

// Move to project: the live projects other than the site's own (signed in, also out of any project); null when there's
// nowhere to move it. One control for a project's list and On the map.
function moveSelect(s) {
  const d = S.data;
  const sel = document.createElement("select");
  sel.className = "lib-move";
  sel.setAttribute("aria-label", `Move ${s.name} to a project`);
  sel.append(Object.assign(document.createElement("option"), { value: "", textContent: "Move to…" }));
  for (const p of d.projects) if (!p.archived_at && String(p.id) !== String(s.project)) sel.append(Object.assign(document.createElement("option"), { value: p.id, textContent: p.name }));
  if (d.account && s.project) sel.append(Object.assign(document.createElement("option"), { value: NONE, textContent: "No project" }));
  sel.addEventListener("change", () => { const to = sel.value; if (to) act(() => L.moveTo(s, to)); });
  return sel.options.length > 1 ? sel : null;
}

function siteItem(s) {
  const d = S.data;
  const det = d.account ? S.details.get(s.id) : null;
  // Signed in, the count and newest date come from the analyses themselves once read (details), not the index's brief:
  // a place saved before the brief column, or by an older page, has none or a stale one (Rob, 20 Dec ~14:10).
  const live = det?.runs ? det.runs.filter((x) => !(det.away || []).includes(x.hash)) : null;
  const site = { ...s, size: s.size || det?.size || "", ...(live ? { screens: live.length, newest: live.map((x) => x.at).filter(Boolean).sort().at(-1) || s.newest } : {}) };
  const li = el("li", null, `lib-site${s.open ? " open" : ""}`);
  li.dataset.site = s.id;
  const top = el("div", null, "lib-site-top");
  const name = el("div", null, "lib-site-name");
  name.append(el("strong", s.name || "An unnamed site"), ...(s.open ? [el("span", "Open", "lib-open")] : []));
  top.append(name, el("p", siteMeta(site, day), "lib-meta"));
  const acts = el("div", null, "lib-acts");
  if (s.open) acts.append(button("Close", "chip", "lib-put-away", () => act(() => L.putAway(s.id)), `Close ${s.name} (it stays saved)`));
  else acts.append(button("Open", "chip primary", "lib-open-site", async () => { const r = await act(() => L.open(s.id)); if (r?.ok) { close(); if (phone()) setSheet(false); } }, `Open ${s.name}`));
  const sel = moveSelect(s);
  if (sel) acts.append(sel);
  acts.append(
    button("Rename", "chip", "lib-rename", () => askName(top, s.name, `New name for ${s.name}`, (n) => act(() => L.rename(s, n))), `Rename ${s.name}`),
    button("Archive", "chip", "lib-archive", () => act(() => L.archiveSite(s, true)), `Archive ${s.name}`),
    button("Delete…", "chip danger", "lib-delete", () => askDeleteSite(s, screensFor(s)), `Delete ${s.name}`));
  li.append(top, acts);
  const runs = d.account ? det?.runs : s.runs;
  if (runs?.length) li.append(screensList(s, runs, d.account ? det.away : s.away));
  else if (d.account && !det && s.screens !== 0) li.append(el("p", "Reading its analyses…", "lib-meta"));
  return li;
}

function screensList(s, runs, away) {
  const { live, archived } = screensOf(runs, away);
  const wrap = el("div", null, "lib-screens");
  const row = (r, on) => {
    const li = el("li");
    // The kind first, then the number (docs/words.md rule 4): "Constraints screening · R3".
    li.append(el("b", analysisRef(r)), el("span", day(r.at), "time"));
    li.append(button(on ? "Archive" : "Restore", "lib-link", on ? "lib-archive-screen" : "lib-restore-screen", () => act(() => L.archiveScreen(s, r, on)), `${on ? "Archive" : "Restore"} ${analysisRef(r)} of ${s.name}`));
    return li;
  };
  if (live.length) {
    const dl = el("details");
    dl.append(el("summary", `Analyses (${live.length})`));
    const ul = el("ul");
    for (const r of live) ul.append(row(r, true));
    dl.append(ul);
    wrap.append(dl);
  }
  if (archived.length) {
    const dl = el("details", null, "lib-archived-screens");
    dl.append(el("summary", `Archived analyses (${archived.length})`));
    const ul = el("ul");
    for (const r of archived) ul.append(row(r, false));
    dl.append(ul);
    wrap.append(dl);
  }
  return wrap;
}

function archiveView() {
  const d = S.data;
  const v = inView(ARCHIVE, d);
  const head = el("div", null, "lib-head");
  head.append(el("h3", "Archive"));
  const intro = el("p", "Archived projects and sites are saved but left out of the lists and On the map. Restore brings them back; Delete removes them for good.", "lib-meta");
  const out = [head, intro];
  if (!v.projects.length && !v.sites.length) out.push(el("p", "Nothing archived.", "none"));
  if (v.projects.length) {
    const ul = el("ul", null, "lib-sites lib-archived-projects");
    for (const p of v.projects) {
      const li = el("li", null, "lib-site");
      li.dataset.project = p.id;
      const top = el("div", null, "lib-site-top");
      top.append(el("div", null, "lib-site-name"));
      top.firstChild.append(el("strong", p.name), el("span", "Project", "lib-open"));
      top.append(el("p", `Archived ${day(p.archived_at)} · ${plural(p.sites.length, "site")}${p.sites.length ? `: ${p.sites.map((s) => s.name).join(", ")}` : ""}`, "lib-meta"));
      const acts = el("div", null, "lib-acts");
      acts.append(
        button("Restore", "chip", "lib-restore-project", () => act(() => L.archiveProject(p.id, false, { name: p.name })), `Restore ${p.name}`),
        button("Delete…", "chip danger", "lib-delete-project", () => askDeleteProject(p, sitesOf(p.id)), `Delete ${p.name}`));
      li.append(top, acts);
      ul.append(li);
    }
    out.push(el("h4", "Projects"), ul);
  }
  if (v.sites.length) {
    const ul = el("ul", null, "lib-sites");
    for (const s of v.sites) {
      const li = el("li", null, "lib-site");
      li.dataset.site = s.id;
      const top = el("div", null, "lib-site-top");
      const proj = d.projects.find((p) => String(p.id) === String(s.project));
      top.append(el("div", null, "lib-site-name"));
      top.firstChild.append(el("strong", s.name));
      top.append(el("p", [proj ? proj.name : "", `archived ${day(s.archived_at)}`, siteMeta(s, day)].filter(Boolean).join(" · "), "lib-meta"));
      const acts = el("div", null, "lib-acts");
      acts.append(button("Restore", "chip", "lib-restore", () => act(() => L.archiveSite(s, false)), `Restore ${s.name}`),
        button("Delete…", "chip danger", "lib-delete", () => askDeleteSite(s, screensFor(s)), `Delete ${s.name}`));
      li.append(top, acts);
      ul.append(li);
    }
    out.push(el("h4", "Sites"), ul);
  }
  return out;
}

// ---- open and close ---------------------------------------------------------------------------------------------------
/** opener: where focus goes back to on close (the site header's button, or whatever had focus). */
export async function openLibrary(opener = null) {
  S.opener = opener || document.activeElement;
  S.details = new Map();
  box.hidden = false;
  document.body.classList.add("library-open");
  say("");
  main.replaceChildren(el("p", "Reading what's saved…", "lib-meta"));
  box.querySelector(".lib-top h2").focus(); // the heading, not ×: a screen reader hears where it is, and no ring sits on × (Rob, 20 Dec)
  try { await load(); } catch (e) { main.replaceChildren(el("p", `The library didn't load: ${e.message}. Try again in a moment.`, "tv-error")); }
}
export function close() {
  if (box.hidden) return;
  box.hidden = true;
  document.body.classList.remove("library-open");
  // The site header repaints while the drawer is open, so its button may be a new one: focus goes to that.
  const back = S.opener?.isConnected ? S.opener : S.opener?.classList?.contains("sw-trigger") ? document.querySelector("#sitetree .sw-trigger") : null;
  back?.focus();
}

export function initLibrary() {
  box = el("section", null, "library");
  box.id = "library";
  box.hidden = true;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "All sites and projects");
  const head = el("header", null, "lib-top");
  const h = el("h2", "All sites and projects");
  h.tabIndex = -1;
  whereLine = el("p", "", "lib-where");
  movedLine = el("p", "", "lib-where lib-moved");
  movedLine.hidden = true;
  const shut = button("×", "lib-close", "lib-close", close, "Close the library");
  const words = el("div");
  words.append(h, whereLine, movedLine);
  head.append(words, shut);
  status = el("p", "", "lib-status");
  status.setAttribute("role", "status");
  status.hidden = true;
  side = el("nav", null, "lib-side");
  side.setAttribute("aria-label", "Projects");
  main = el("div", null, "lib-main");
  const body = el("div", null, "lib-body");
  body.append(side, main);
  box.append(head, status, body);
  // Escape closes it wherever focus is (a redraw can drop focus to the page).
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !box.hidden && !ev.defaultPrevented) { ev.preventDefault(); close(); } });
  document.body.append(box);
  window.__toblerLibrary = { open: openLibrary, close, state: () => ({ view: S.view, open: !box.hidden, data: S.data }) };
}
