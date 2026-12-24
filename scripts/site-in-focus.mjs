// Which site each part of the page says the conversation is about, and whether they agree (F125, 23 Dec). For any
// browser check, or a played-through conversation, to ask after every step: a new step that leaves the header on one
// site and the analyst on another fails here, whatever caused it.
export async function siteInFocus(page) {
  return page.evaluate(async () => {
    const ws = window.__ws, all = [...ws.places.values()];
    const set = JSON.parse(localStorage.getItem("tobler.working-set") || "[]") || [];
    const summary = await ws.summary();
    const says = {
      header: (document.querySelector("#sitetree .sw-sub")?.textContent || "").split(" · ")[0] || null,
      card: all.filter((p) => p.card.classList.contains("active")).map((p) => p.name).join(" + ") || null,
      workingSet: all.find((p) => String(p.id) === String(set[0]))?.name ?? null,
      analyst: [...summary.matchAll(/^- (.+?) \[in focus\]/gm)].map((m) => m[1]).join(" + ") || null,
    };
    // Which site a chip would act on, and, while an analysis is open beside the map, whose it is (24 Dec).
    if (ws.currentSite) says.chips = ws.currentSite();
    if (ws.shownRun?.() && !document.getElementById("tabs")?.hidden && document.body.classList.contains("has-tabs")) {
      const on = [...ws.runs.entries()].find(([k]) => k === ws.shownRun())?.[1];
      says.tabs = all.find((p) => p.id === on?.record.tobler_run.place_id)?.name ?? null;
    }
    const names = new Set(Object.values(says));
    return { says, sites: all.map((p) => p.name), agree: names.size === 1, site: names.size === 1 ? [...names][0] : null };
  });
}
