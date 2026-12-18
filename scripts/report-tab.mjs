// The Report tab for browser checks (the shell's tabs, 18 Dec): the run card's Open report now opens the report inside
// the workspace (report.html?embed=1 in #tabview), where it used to open a new browser tab. openReport presses the
// card's button and gives back the report's frame once that page has loaded the run, so a check reads it as it read the
// popup (frame.evaluate, frame.waitForFunction). closeReport goes back to the map.
export async function openReport(page, selector = '.run [data-op="report"]', { timeout = 45000 } = {}) {
  const before = await page.evaluate(() => document.querySelector("#tabview .tv-report")?.getAttribute("src") || "");
  await page.locator(selector).last().click();
  await page.waitForFunction((was) => {
    const f = document.querySelector("#tabview .tv-report");
    const src = f?.getAttribute("src") || "";
    return f && !f.hidden && /report\.html\?embed=1/.test(src) && (src !== was || document.getElementById("tabview").dataset.view === "report");
  }, before, { timeout: 20000 });
  const handle = await page.$("#tabview .tv-report");
  const want = await handle.getAttribute("src");
  const frame = await handle.contentFrame();
  await frame.waitForFunction((src) => location.href === new URL(src, location.href).href && window.__report?.ready, want, { timeout }).catch(() => {});
  return frame;
}
export async function closeReport(page) {
  await page.evaluate(() => window.__toblerTabs?.open("map"));
}
