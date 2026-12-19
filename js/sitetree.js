// Sites and runs, like a desktop GIS project's folders (Rob, 24 Nov): each site with the screens run on it, newest
// first, old runs beside new ones and marked when they're out of date. Discreet: a closed strip under the header
// that says how many of each, opening into the tree. Built from plain data (js/workspace.js supplies it and the
// clicks), so it can be tested without the map.
//
// model: [{ id, name, size, kind, runs: [{ id, key, time, flags, decision, outdated, replacedBy, shown }] }] (key: the page's)
// on: { site(id), run(id), putAway(id)?, open(id)?, newSite()? }; project: { earlier: [{ id, name, updated_at, sites,
// screens }], onNew(), onOpen(id) }.
//
// Since the working set (19 Dec, step 3; design: the claude.ai project's claude/working-set-design-2026-12-19.md, mock-up
// B) it is the panel header's site switcher: closed, it names the site in focus and how many are open; open, it lists
// the open sites with their screens (each with Put away), New site, and the sites kept but not open (each with Open).
// The full library (projects, archive) is the drawer, step 4.

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export function treeSummary(model) {
  const runs = model.reduce((a, s) => a + s.runs.length, 0);
  return `${plural(model.length, "site")}${runs ? ` · ${plural(runs, "screen")}` : ""}`;
}

// One line for a run: id, time, then its state (out of date first, because that's what the person must notice).
export function runLine(run) {
  const state = run.replacedBy ? `Replaced by ${run.replacedBy}` : run.outdated ? "Out of date: site edited" : [
    run.flags != null ? plural(run.flags, "flag") : "", run.decision ? cap(run.decision) : "",
  ].filter(Boolean).join(" · ");
  return { id: run.id, time: run.time, state, stale: !!(run.replacedBy || run.outdated) };
}

/** The switcher's closed line: the site in focus (or the newest), and how many are open. */
export function switcherLabel(model, current = null) {
  const live = model.filter((s) => !s.orphan);
  const cur = live.find((s) => s.name === current) || live[0];
  const runs = model.reduce((a, s) => a + s.runs.length, 0);
  return { name: cur ? cur.name : "Sites and screens", count: `${live.length} open${runs ? ` · ${plural(runs, "screen")}` : ""}` };
}

export function buildTree(model, on, { open = false, project = null, current = null, kept = null } = {}) {
  const box = document.createElement("details");
  box.className = "sitetree switcher";
  box.open = open;
  const sum = document.createElement("summary");
  const label = switcherLabel(model, current);
  sum.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h6l2 2h10v10H3z"/></svg>';
  sum.setAttribute("aria-label", `Sites and screens: ${label.name}, ${label.count}`);
  sum.append(Object.assign(document.createElement("span"), { className: "current", textContent: label.name }),
    Object.assign(document.createElement("span"), { className: "count", textContent: label.count }));
  box.append(sum);
  box.append(Object.assign(document.createElement("p"), { className: "ws-head", textContent: "Open" }));
  const ul = document.createElement("ul");
  ul.className = "sites";
  for (const s of model) {
    const li = document.createElement("li");
    li.className = "site-node";
    const b = document.createElement("button");
    b.type = "button";
    b.className = "site-row";
    b.dataset.site = s.id;
    b.append(Object.assign(document.createElement("span"), { className: "name", textContent: s.name }),
      ...(s.size ? [Object.assign(document.createElement("span"), { className: "size", textContent: s.size })] : []),
      ...(s.proposed ? [Object.assign(document.createElement("span"), { className: "size", textContent: "suggested" })] : []));
    b.addEventListener("click", () => on.site?.(s.id));
    const head = document.createElement("div");
    head.className = "site-head";
    head.append(b);
    // Put away (the working set): off the page, still kept. Not for a site that's gone (deleted) or only a suggestion.
    if (on.putAway && s.id != null && !s.orphan) {
      const pa = Object.assign(document.createElement("button"), { type: "button", className: "put-away", textContent: "Put away" });
      pa.dataset.site = s.id;
      pa.setAttribute("aria-label", `Put away ${s.name}`);
      pa.addEventListener("click", () => on.putAway(s.id));
      head.append(pa);
    }
    li.append(head);
    const runs = document.createElement("ul");
    runs.className = "runs";
    if (!s.runs.length) runs.append(Object.assign(document.createElement("li"), { className: "none", textContent: "Not screened yet" }));
    for (const r of s.runs) {
      const line = runLine(r);
      const rl = document.createElement("li");
      const rb = document.createElement("button");
      rb.type = "button";
      rb.className = `run-row${line.stale ? " stale" : ""}${r.shown ? " shown" : ""}`;
      rb.dataset.run = r.id; // the number people read
      if (r.key) rb.dataset.key = r.key; // the page's key (js/runkey.js: site and number)
      if (r.shown) rb.setAttribute("aria-current", "true");
      rb.append(Object.assign(document.createElement("b"), { textContent: r.id }),
        Object.assign(document.createElement("span"), { className: "time", textContent: r.time }),
        Object.assign(document.createElement("span"), { className: "state", textContent: line.state }));
      rb.addEventListener("click", () => on.run?.(r.key ?? r.id));
      rl.append(rb);
      runs.append(rl);
    }
    li.append(runs);
    ul.append(li);
  }
  box.append(ul);
  if (on.newSite) {
    const ns = Object.assign(document.createElement("button"), { type: "button", className: "new-site", textContent: "+ New site" });
    ns.addEventListener("click", () => on.newSite());
    box.append(ns);
  }
  if (kept) box.append(keptList(kept, on));
  if (project) box.append(projectFoot(project));
  return box;
}

// Kept, not open: the sites this account or browser keeps that aren't on the page, newest first, each with Open. A
// simple list for now; the drawer (step 4) adds projects and the archive. kept: [{ id, name, meta }].
function keptList(kept, on) {
  const d = document.createElement("details");
  d.className = "kept-list";
  d.append(Object.assign(document.createElement("summary"), { textContent: `Kept, not open (${kept.length})` }));
  const ol = document.createElement("ul");
  if (!kept.length) ol.append(Object.assign(document.createElement("li"), { className: "none", textContent: "Nothing else kept." }));
  for (const k of kept.slice(0, 50)) {
    const li = document.createElement("li");
    li.append(Object.assign(document.createElement("span"), { className: "name", textContent: k.name || "An unnamed site" }),
      Object.assign(document.createElement("span"), { className: "time", textContent: k.meta || "" }));
    const b = Object.assign(document.createElement("button"), { type: "button", className: "open-site", textContent: "Open" });
    b.dataset.site = k.id;
    b.setAttribute("aria-label", `Open ${k.name || "this site"}`);
    b.addEventListener("click", () => on.open?.(k.id));
    li.append(b);
    ol.append(li);
  }
  if (kept.length > 50) ol.append(Object.assign(document.createElement("li"), { className: "none", textContent: `And ${kept.length - 50} more.` }));
  d.append(ol);
  return d;
}

// Kept in this browser: start a new project (the current one stays), or open an earlier one.
function projectFoot({ earlier = [], onNew, onOpen, onDelete, account = false }) {
  const foot = document.createElement("div");
  foot.className = "project-foot";
  const kept = Object.assign(document.createElement("p"), { className: "kept", textContent: account ? "Kept in your account." : "Kept in this browser only." });
  const nb = Object.assign(document.createElement("button"), { type: "button", className: "new-project", textContent: "Start a new project" });
  nb.addEventListener("click", () => onNew?.());
  foot.append(kept);
  if (onNew) foot.append(nb); // signed in there are no browser projects to start (projects are the drawer's, step 4)
  if (earlier.length) {
    const d = document.createElement("details");
    d.className = "earlier";
    d.append(Object.assign(document.createElement("summary"), { textContent: `Earlier projects (${earlier.length})` }));
    const ol = document.createElement("ul");
    for (const p of earlier.slice(0, 20)) {
      const li = document.createElement("li");
      const b = Object.assign(document.createElement("button"), { type: "button", className: "open-project" });
      b.dataset.project = p.id;
      const day = (t) => (t ? new Date(t).toLocaleDateString([], { day: "numeric", month: "short" }) : "");
      // Moved into an account (accounts step 6): listed so it isn't a mystery, never opened from the browser.
      const moved = p.moved_at ? `${p.in_part ? "Partly in your account" : "In your account"} since ${day(p.moved_at)}; sign in to open it` : "";
      b.append(Object.assign(document.createElement("span"), { className: "name", textContent: p.name }),
        Object.assign(document.createElement("span"), { className: "time", textContent: moved || [plural(p.sites, "site"), p.screens ? plural(p.screens, "screen") : "", day(p.updated_at)].filter(Boolean).join(" · ") }));
      if (moved) { b.disabled = true; b.classList.add("moved"); }
      else b.addEventListener("click", () => onOpen?.(p.id));
      li.append(b);
      // Delete a project kept in this browser (H28: at the signed-out cap, the way to make room besides signing in).
      // Asked first; never offered for one moved into an account.
      if (!moved && onDelete) {
        const del = Object.assign(document.createElement("button"), { type: "button", className: "delete-project", textContent: "Delete" });
        del.setAttribute("aria-label", `Delete ${p.name} from this browser`);
        del.addEventListener("click", () => {
          if (confirm(`Delete ${p.name} from this browser, with its ${plural(p.sites, "site")}${p.screens ? ` and ${plural(p.screens, "screen")}` : ""}? This can't be undone.`)) onDelete(p.id);
        });
        li.append(del);
      }
      ol.append(li);
    }
    d.append(ol);
    foot.append(d);
  }
  return foot;
}
