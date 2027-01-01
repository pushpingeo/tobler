// Which page is the map on? (F184, 1 Jan 2027): a longer PDF opens on small pictures of its pages, with a box for a page number (Rob, by card).
// No guess is made at which look like maps: the one tried found one map of three in a real report. Each picture is drawn as it comes into view and
// let go when it's well out of it, one at a time, so a report of hundreds of pages costs a phone no more than what it's showing.
import { drawSmall } from "../figureplace.js";
import { el } from "./chat.js";

export const LONG = 3; // pages: fewer than this is a plan, and opens as itself
const SIDE = 300; // pixels: sharp at twice the size it's shown

// box: the panel's .fig-choose. onPick(page). → { show(current), rest(), stop() }. rest: nothing more is drawn until show; it answers once the drawing in hand has stopped.
export function pagePicker(box, { doc, pages, onPick }) {
  const list = box.querySelector(".fig-pictures"), number = box.querySelector("input"), wrong = box.querySelector(".fig-problem");
  const say = (t) => { wrong.hidden = !t; wrong.textContent = t || ""; };
  let want = new Set(), job = null, running = null, on = false;
  const buttons = Array.from({ length: pages }, (_, i) => {
    const b = el("button"), frame = el("span", null, "fig-picture");
    b.type = "button"; b.dataset.page = i + 1; b.setAttribute("aria-label", `Page ${i + 1}`);
    b.append(frame, el("span", String(i + 1)));
    b.addEventListener("click", () => onPick(i + 1));
    return b;
  });
  const empty = (b) => { const f = b.firstElementChild, c = f.firstElementChild; if (c) { c.width = c.height = 0; c.remove(); } };
  const draw = async () => {
    while (on && want.size) {
      const n = Math.min(...want), b = buttons[n - 1];
      want.delete(n);
      try {
        job = await drawSmall(doc, n, SIDE);
        if (!on) job.cancel(); // told to rest while the page was being fetched
        const c = await job.done;
        if (on && b.seen) { empty(b); b.firstElementChild.append(c); } else { c.width = c.height = 0; if (b.seen) want.add(n); } // finished just as it was told to rest: drawn again next time
      } catch { if (!on && b.seen) want.add(n); } // stopped: the same. Or a page that can't be drawn keeps its number, and says why when it's opened
      job = null;
    }
  };
  const start = () => { if (on && !running) running = draw().finally(() => { running = null; if (on && want.size) start(); }); };
  const eye = new IntersectionObserver((rows) => {
    for (const { target: b, isIntersecting: seen } of rows) { b.seen = seen; if (seen) { if (!b.firstElementChild.firstElementChild) want.add(+b.dataset.page); } else { want.delete(+b.dataset.page); empty(b); } }
    start();
  }, { root: list, rootMargin: "300px 0px" });
  list.replaceChildren(...buttons); buttons.forEach((b) => eye.observe(b));
  box.querySelector(".fig-of").textContent = `of ${pages}`; number.value = ""; say("");
  const go = () => { const t = number.value.trim(), n = /^\d+$/.test(t) ? +t : 0; if (n < 1 || n > pages) { say(`Type a page from 1 to ${pages}.`); number.focus(); return; } say(""); onPick(n); };
  number.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } };
  number.oninput = () => say("");
  box.querySelector('[data-op="page"]').onclick = go;
  const rest = async () => { on = false; job?.cancel(); await running; };
  return {
    show(current = null) { on = true; number.value = ""; say(""); buttons.forEach((b, i) => b.toggleAttribute("aria-current", i + 1 === current)); if (current) buttons[current - 1].scrollIntoView({ block: "nearest" }); start(); },
    rest,
    stop() { rest(); eye.disconnect(); buttons.forEach(empty); list.replaceChildren(); want.clear(); },
  };
}
