// For the browser checks: Tobler's own delete confirm (js/ws/confirm.js, 20 Dec) in place of the browser's confirm().
// autoConfirm answers every plain one (no name to type) with its danger button, pushing "words\n\nnote" to `asked`, as
// page.on("dialog") did; it returns a function that stops it. A confirm that asks for a name is left for the check.
export function autoConfirm(page, asked = [], { answer = "ask-go" } = {}) {
  let busy = false;
  const t = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const d = page.locator("#ask-confirm[open]");
      if (await d.count() && !(await d.locator(".ask-typed").isVisible())) {
        asked.push(`${await d.locator(".ask-words").textContent()}\n\n${await d.locator(".ask-note").textContent()}`);
        await d.locator(`[data-op='${answer}']`).click();
      }
    } catch { /* the page moved on */ }
    busy = false;
  }, 120);
  return () => clearInterval(t);
}
