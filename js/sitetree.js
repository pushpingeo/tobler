// The site header in the panel (the working set; design: the claude.ai project's claude/working-set-design-2026-12-19.md
// and claude/ux-switcher-review-2026-12-19.md). Since 20 Dec (Rob's cards, ~11:50) it's one button that opens All sites
// and projects (js/ws/librarydrawer.js) on the focused site's project; switching between open sites, their newest
// analysis, Close and New site are in that dialog's "On the map" view. The floating list it used to open is gone.
// Built from plain data (js/ws/runcard.js paintTree supplies it and the click), so it can be tested without the map.
//
// The button: the project of the site in focus on the first line (with "+N" when the open sites span more projects,
// "No project" when it has none), the site in focus and "N open" under it. With nothing open: "Projects and sites",
// "No sites open" under it (Rob, 20 Dec ~13:10).
//
// model: [{ id, name, size, kind, project: { id, name } | null, runs: [{ id, key, time, flags, decision, outdated,
//   replacedBy, shown }] }] (runs newest first; key: the page's run key)
// on: { library() }   options: { current (the focused site's name) }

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
  if (!cur) return { project: "Projects and sites", extra: "", site: "", count: "No sites open" }; // Rob, 20 Dec ~13:10
  const key = (s) => (s.project?.id != null ? String(s.project.id) : "");
  const others = new Set(live.filter((s) => key(s) !== key(cur)).map(key)).size;
  return { project: cur.project?.name || "No project", extra: others ? `+${plural(others, "project")}` : "", site: cur.name, count: `${live.length} open` };
}

const icon = (name) => Object.assign(document.createElement("span"), { className: `ic ic-${name}` });
const span = (cls, text) => Object.assign(document.createElement("span"), { className: cls, textContent: text });
const btn = (cls, ...kids) => { const b = Object.assign(document.createElement("button"), { type: "button", className: cls }); b.append(...kids); return b; };

export function buildTree(model, on = {}, { current = null } = {}) {
  const box = document.createElement("div");
  box.className = "sitetree switcher";
  const head = switcherHead(model, current);
  const trigger = btn("sw-trigger");
  trigger.dataset.op = "open-library";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-label", head.site ? `All sites and projects. ${head.project}${head.extra ? ` ${head.extra}` : ""}, ${head.site} in focus, ${head.count}` : `All sites and projects. ${head.count}`);
  const lines = span("sw-lines", "");
  const first = span("sw-project", head.project);
  if (head.extra) first.append(span("sw-extra", head.extra));
  lines.append(first, span("sw-sub", [head.site, head.count].filter(Boolean).join(" · ")));
  const glyph = document.createElement("span");
  glyph.className = "sw-glyph";
  glyph.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h6l2 2h10v10H3z"/></svg>';
  trigger.append(glyph, lines, span("chev", ""));
  trigger.addEventListener("click", () => on.library?.());
  box.append(trigger);
  return box;
}
