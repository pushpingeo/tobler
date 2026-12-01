// For the browser checks: the plan card that comes before a first run (plan step 2, 1 Dec), and its button.
// goPlan waits for an unanswered plan card, reads it, presses its main button (or the pick named in `pick`) and
// returns what the card said, so a check can assert on the plan as well as the run. Returns null if no card came.
export async function goPlan(page, { timeout = 30000, pick = null } = {}) {
  const sel = ".plan-card:not(.done)";
  try { await page.waitForSelector(`${sel} .go`, { timeout }); } catch { return null; }
  const card = await page.evaluate((s) => {
    const c = [...document.querySelectorAll(s)].at(-1);
    return { title: c.querySelector(".ptitle")?.textContent || "", lines: Object.fromEntries([...c.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent || ""])),
      buttons: [...c.querySelectorAll(".plan-acts button")].map((b) => b.textContent), picks: [...c.querySelectorAll(".picks button")].map((b) => b.textContent), question: c.querySelector(".pick-q")?.textContent || "" };
  }, sel);
  if (pick) await page.locator(`${sel} .picks button`, { hasText: pick }).first().click();
  else await page.locator(`${sel} .go`).last().click();
  return card;
}
