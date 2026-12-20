// The site switcher in the panel header (the working set; design: the claude.ai project's
// claude/working-set-design-2026-12-19.md, mock-up B, and claude/ux-switcher-review-2026-12-19.md, Rob's five decisions
// of 19 Dec ~21:30, built 20 Dec). Built from plain data (js/ws/runcard.js paintTree supplies it and the clicks), so it
// can be tested without the map.
//
// Closed, a button: the project of the site in focus on the first line (with "+N" when the open sites span more
// projects, "No project" when it has none), the site in focus and "N open" under it. Open, a panel over the chat
// (a light scrim over the chat only; Esc, the scrim or a click outside closes it and focus goes back to the button):
//   - On the map: one row per open site, the shown one marked with an ink bar and a tick (never pole red, which is the
//     site's on the map), its newest screen as a second line ("R9 · 12 flags"), and × to put it away. Older screens are
//     in the screen picker beside the tabs and in the library.
//   - Recent: up to five kept sites that aren't open, newest first, each one row that opens it.
//   - All sites and projects (N) →: the one way to the library drawer (js/ws/librarydrawer.js), which says where things
//     are kept.
//   - + New site.
// On a phone the panel is already a bottom sheet: the switcher raises it tall and fills it under the button, rather
// than a second sheet (design review, 20 Dec).
//
// model: [{ id, name, size, kind, project: { id, name } | null, runs: [{ id, key, time, flags, decision, outdated,
//   replacedBy, shown }] }] (runs newest first; key: the page's run key)
// on: { site(id), run(key), putAway(id)?, open(id)?, newSite()?, library()?, toggle(open)? }
// options: { open, current (the focused site's name), recent: [{ id, name, meta }], total (sites kept, open or not) }

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const RECENT = 5;

export function treeSummary(model) {
  const runs = model.reduce((a, s) => a + s.runs.length, 0);
  return `${plural(model.length, "site")}${runs ? ` · ${runs} ${runs === 1 ? "analysis" : "analyses"}` : ""}`;
}

// One line for a run: id, time, then its state (out of date first, because that's what the person must notice).
export function runLine(run) {
  const state = run.replacedBy ? `Replaced by ${run.replacedBy}` : run.outdated ? "Out of date: site edited" : [
    run.flags != null ? plural(run.flags, "flag") : "", run.decision ? cap(run.decision) : "",
  ].filter(Boolean).join(" · ");
  return { id: run.id, time: run.time, state, stale: !!(run.replacedBy || run.outdated) };
}

/** The closed button's two lines. Line one: the focused site's project ("No project" when none), with "+N
 *  projects" when the open sites span more (sites in no project count as one more). Line two: the site, and N open. */
export function switcherHead(model, current = null) {
  const live = model.filter((s) => !s.orphan);
  const cur = live.find((s) => s.name === current) || live[0];
  if (!cur) return { project: "No sites open", extra: "", site: "", count: "0 open" };
  const key = (s) => (s.project?.id != null ? String(s.project.id) : "");
  const others = new Set(live.filter((s) => key(s) !== key(cur)).map(key)).size;
  return { project: cur.project?.name || "No project", extra: others ? `+${plural(others, "project")}` : "", site: cur.name, count: `${live.length} open` };
}

const icon = (name) => Object.assign(document.createElement("span"), { className: `ic ic-${name}` });
const span = (cls, text) => Object.assign(document.createElement("span"), { className: cls, textContent: text });
const btn = (cls, ...kids) => { const b = Object.assign(document.createElement("button"), { type: "button", className: cls }); b.append(...kids); return b; };

export function buildTree(model, on = {}, { open = false, current = null, recent = [], total = null } = {}) {
  const box = document.createElement("div");
  box.className = "sitetree switcher";
  const head = switcherHead(model, current);

  // ---- the button ----
  const trigger = btn("sw-trigger");
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-controls", "sw-pop");
  trigger.setAttribute("aria-label", `Sites: ${head.project}${head.extra ? ` ${head.extra}` : ""}${head.site ? `, ${head.site} in focus` : ""}, ${head.count}`);
  const lines = span("sw-lines", "");
  const first = span("sw-project", head.project);
  if (head.extra) first.append(span("sw-extra", head.extra));
  lines.append(first, span("sw-sub", [head.site, head.count].filter(Boolean).join(" · ")));
  const glyph = document.createElement("span");
  glyph.className = "sw-glyph";
  glyph.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h6l2 2h10v10H3z"/></svg>';
  trigger.append(glyph, lines, span("chev", ""));

  // ---- the panel ----
  const scrim = Object.assign(document.createElement("div"), { className: "sw-scrim" });
  const pop = document.createElement("div");
  pop.className = "sw-pop";
  pop.id = "sw-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Sites");
  const list = Object.assign(document.createElement("div"), { className: "sw-list" });
  const live = model.filter((s) => !s.orphan);
  const heading = (text, id) => { const h = Object.assign(document.createElement("h3"), { className: "ws-head", textContent: text, id }); return h; };
  if (model.length) {
    list.append(heading(`On the map · ${live.length}`, "sw-h-open"));
    const ul = document.createElement("ul");
    ul.className = "sites";
    ul.setAttribute("aria-labelledby", "sw-h-open");
    const focus = live.find((s) => s.name === current) || live[0];
    for (const s of model) {
      const li = document.createElement("li");
      li.className = "site-node";
      const isCur = s === focus;
      const row = btn(`site-row${isCur ? " current" : ""}`, isCur ? icon("check") : span("tick-space", ""), span("name", s.name),
        ...(s.size ? [span("size", s.size)] : []), ...(s.proposed ? [span("size", "suggested")] : []));
      row.dataset.site = s.id ?? "";
      if (isCur) row.setAttribute("aria-current", "true");
      row.addEventListener("click", () => on.site?.(s.id));
      const headRow = Object.assign(document.createElement("div"), { className: "site-head" });
      headRow.append(row);
      // Put away (the working set): off the page, still kept. Not for a site that's gone or only a suggestion.
      if (on.putAway && s.id != null && !s.orphan) {
        const pa = btn("put-away icon-btn", icon("x"));
        pa.dataset.site = s.id;
        pa.setAttribute("aria-label", `Close ${s.name}`);
        pa.title = `Close ${s.name} (it stays saved)`;
        pa.addEventListener("click", () => on.putAway(s.id));
        headRow.append(pa);
      }
      li.append(headRow);
      // The newest screen only, as the row's second line; picking it puts it on the map.
      const r = s.runs[0];
      if (r) {
        const line = runLine(r);
        const rb = btn(`run-row${line.stale ? " stale" : ""}${r.shown ? " shown" : ""}`, ...(r.shown ? [icon("check")] : []),
          span("rid", r.id), span("state", line.state));
        rb.dataset.run = r.id; // the number people read
        if (r.key) rb.dataset.key = r.key; // the page's key (js/runkey.js: site and number)
        if (r.shown) rb.setAttribute("aria-current", "true");
        rb.setAttribute("aria-label", `${r.id} of ${s.name}: ${line.state || "analysis"}${s.runs.length > 1 ? `, the newest of ${s.runs.length}` : ""}`);
        rb.addEventListener("click", () => on.run?.(r.key ?? r.id));
        li.append(rb);
      } else li.append(span("none", "No analyses yet"));
      ul.append(li);
    }
    list.append(ul);
  }
  if (recent.length) {
    list.append(heading("Recent", "sw-h-recent"));
    const ul = document.createElement("ul");
    ul.className = "recent";
    ul.setAttribute("aria-labelledby", "sw-h-recent");
    for (const k of recent.slice(0, RECENT)) {
      const li = document.createElement("li");
      const words = span("words", "");
      words.append(span("name", k.name || "An unnamed site"), span("meta", k.meta || ""));
      const b = btn("open-site", words, icon("arrow-right"));
      b.dataset.site = k.id;
      b.setAttribute("aria-label", `Open ${k.name || "this site"}${k.meta ? `, ${k.meta}` : ""}`);
      b.addEventListener("click", () => on.open?.(k.id));
      li.append(b);
      ul.append(li);
    }
    list.append(ul);
  }
  pop.append(list);
  const foot = Object.assign(document.createElement("div"), { className: "sw-foot" });
  if (on.library) {
    const lib = btn("open-library", span("words", `All sites and projects${total != null ? ` (${total})` : ""}`), icon("arrow-right"));
    lib.dataset.op = "open-library";
    lib.addEventListener("click", () => on.library());
    foot.append(lib);
  }
  if (on.newSite) {
    const ns = btn("new-site", span("plus", "+"), span("words", "New site"));
    ns.dataset.op = "new-site";
    ns.addEventListener("click", () => on.newSite());
    foot.append(ns);
  }
  pop.append(foot);
  box.append(trigger, scrim, pop);

  // ---- open and close ----
  const set = (v, { refocus = false } = {}) => {
    box.classList.toggle("open", v);
    trigger.setAttribute("aria-expanded", String(v));
    pop.hidden = !v;
    scrim.hidden = !v;
    if (refocus) trigger.focus();
    on.toggle?.(v);
  };
  box.setOpen = set;
  set(open);
  trigger.addEventListener("click", () => {
    const v = !box.classList.contains("open");
    set(v);
    if (v) (pop.querySelector(".site-row.current") || pop.querySelector("button"))?.focus();
  });
  scrim.addEventListener("click", () => set(false, { refocus: true }));
  // ↑ ↓ Home End move between the panel's buttons (the rows, then their × and the foot); Tab works as usual.
  pop.addEventListener("keydown", (ev) => {
    const all = [...pop.querySelectorAll("button")];
    const i = all.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[ev.key];
    if (to == null || !all.length) return;
    ev.preventDefault();
    all[(to + all.length) % all.length].focus();
  });
  return box;
}

// Esc and a click outside, once for the page: whichever switcher is open now (paintTree replaces it often).
let wired = false;
export function wireSwitcherClose(doc = document) {
  if (wired) return;
  wired = true;
  // Capture, so it runs before the page's other Escape handlers, which skip a key whose default was prevented.
  doc.defaultView.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || ev.defaultPrevented) return;
    const box = doc.querySelector(".switcher.open");
    if (!box) return;
    ev.preventDefault(); // so drawing and measuring don't also take this Escape (js/ws/places.js, js/ws/map.js)
    box.setOpen(false, { refocus: true });
  }, true);
  doc.addEventListener("pointerdown", (ev) => {
    const box = doc.querySelector(".switcher.open");
    if (box && !box.contains(ev.target)) box.setOpen(false);
  }, true);
}
