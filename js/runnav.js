// The views of one run, on the report and the briefing pages (Rob, 4 Dec): Map · Report · Briefing, the same three
// in the same place on each page, the one you're on marked. Before this, the report reached the map only through
// the logo, and the briefing only back to the report.
//
// "Map" goes back to the workspace. The report opens in a new tab from a run card, so the workspace is usually
// still open in the tab it came from. The two pages can't see each other directly (the report and the briefing are
// cross-origin isolated, which cuts the link to the tab that opened them), so they ask over a BroadcastChannel:
// if a workspace holding this run's project answers, this tab closes and the browser goes back to it. Otherwise
// this tab opens the workspace on the project (?open=, read by js/ws/projects.js, which restores it at once).

export const CHANNEL = "tobler-views";

// The three addresses for a run page's address (report.html or video.html, with or without .html, as asktobler.com
// serves them). The run's code (#), units and project (?p) travel with Report and Briefing.
export function viewLinks(href) {
  const u = new URL(href);
  const at = (name) => { const v = new URL(u.href); v.pathname = v.pathname.replace(/(report|video|series|sheet)(\.html)?$/, name); v.searchParams.delete("kind"); v.searchParams.delete("topic"); v.searchParams.delete("voice"); return v.href; };
  const map = new URL(u.href); map.pathname = map.pathname.replace(/(report|video|series|sheet)(\.html)?$/, ""); map.search = ""; map.hash = "";
  return { map: map.href, report: at("report.html"), briefing: at("video.html"), project: u.searchParams.get("p") || null };
}

// Ask the workspace tabs whether one holds this project; resolves true if one answers within `ms`.
export function askForMap(project, ms = 300) {
  return new Promise((resolve) => {
    let ch;
    try { ch = new BroadcastChannel(CHANNEL); } catch { resolve(false); return; }
    const id = Math.random().toString(36).slice(2);
    const done = (v) => { clearTimeout(t); ch.close(); resolve(v); };
    const t = setTimeout(() => done(false), ms);
    ch.onmessage = (e) => { if (e.data?.mapFor === id) done(true); };
    ch.postMessage({ ask: "map", project, id });
  });
}

// Draw the switch into `nav` (a <nav> in the bar). `current` is "report" or "briefing"; `briefing` says whether the
// run has one (an area budget doesn't), so its tab isn't offered where it would only say no.
export function paintViews(nav, { current, briefing = true, note } = {}) {
  const L = viewLinks(location.href);
  const tab = (key, label, short, icon, href) => {
    const a = document.createElement("a");
    a.className = "view"; a.href = href; a.dataset.view = key;
    a.innerHTML = `<span class="ic ${icon}" aria-hidden="true"></span><span class="long">${label}</span><span class="short">${short}</span>`;
    if (key === current) a.setAttribute("aria-current", "page");
    return a;
  };
  const map = tab("map", "Map", "Map", "ic-map-pin", L.map);
  map.title = "Back to the map in Tobler";
  map.addEventListener("click", async (ev) => {
    ev.preventDefault();
    if (await askForMap(L.project)) {
      window.close(); // works for a tab Tobler opened; the browser then shows the tab it came from
      setTimeout(() => { if (note) { note.hidden = false; note.textContent = "The map is open in your other Tobler tab."; } }, 300);
      return;
    }
    // ?open: sessionStorage doesn't survive the move out of an isolated page, so the project goes in the address.
    location.href = L.project ? `${L.map}?open=${encodeURIComponent(L.project)}` : L.map;
  });
  const items = [map, tab("report", "Report", "Report", "ic-report", L.report)];
  // "pending": the run isn't read yet, so the tab holds its place unseen and nothing moves when it's settled.
  if (briefing || current === "briefing") { const b = tab("briefing", "Briefing", "Brief", "ic-play", L.briefing); if (briefing === "pending" && current !== "briefing") b.classList.add("pending"); items.push(b); }
  nav.replaceChildren(...items);
  nav.hidden = false;
}
