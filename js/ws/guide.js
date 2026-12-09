// The guide card (3 Dec): where things are, from js/guide.js, as a fixed card in the conversation. No model call.
// Opened by the ? in the header, the "How to use Tobler" link under the ways to start, or the analyst's show_guide.
// One guide card at a time: a new one replaces the last, so asking twice doesn't stack them.
import { GUIDE, GUIDE_DOCS, GUIDE_INTRO } from "../guide.js";
import { W, $ } from "./state.js";
import { el } from "./chat.js";
import { expandSheet } from "./sheet.js";

// A link to a docs page, in a new tab as the welcome panel's is, so the conversation isn't lost.
function docsLink(file, label) {
  const a = el("a", label);
  a.href = `help/${file}`;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

// topic: a section id to open first (the rest stay folded); none opens the first.
export function showGuide(topic = null) {
  document.querySelectorAll(".guide-card").forEach((c) => c.remove());
  const card = el("div", null, "msg analyst guide-card");
  card.setAttribute("aria-label", "How to use Tobler");
  card.append(el("p", "How to use Tobler", "guide-title"));
  const intro = el("p", `${GUIDE_INTRO} `, "guide-intro");
  intro.append(docsLink(GUIDE_DOCS.file, "documentation"), ".");
  card.append(intro);
  const open = GUIDE.some((s) => s.id === topic) ? topic : GUIDE[0].id;
  for (const s of GUIDE) {
    const d = document.createElement("details");
    d.dataset.section = s.id;
    d.open = s.id === open;
    d.append(el("summary", s.title));
    const ul = el("ul");
    for (const l of s.lines) ul.append(el("li", l));
    d.append(ul);
    if (s.more) {
      const more = el("p", "More: ", "guide-more");
      more.append(docsLink(s.more.file, s.more.label));
      d.append(more);
    }
    card.append(d);
  }
  card.append(el("p", "Or just ask me: \"how do I…?\"", "guide-foot"));
  if (W.pendingReply?.isConnected) $("conversation").insertBefore(card, W.pendingReply);
  else $("conversation").append(card);
  expandSheet({ tall: true });
  // Opened at a topic, that topic is what comes into view; otherwise the card's top.
  (card.querySelector("details[open]:not(:first-of-type)") || card).scrollIntoView({ block: topic ? "center" : "start", behavior: "smooth" });
  return { shown: true, open };
}

export function initGuide() {
  $("help")?.addEventListener("click", () => showGuide());
  document.querySelector("[data-open-guide]")?.addEventListener("click", () => showGuide());
}
