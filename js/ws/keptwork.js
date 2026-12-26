// Work that isn't kept yet, said and asked about; and the page being left (F159 and F160, 25 Dec; design: the claude.ai
// project's claude/state-tests-design-2026-12-25.md). js/ws/projects.js saves and says what it couldn't keep;
// js/projectmerge.js holds the rules; js/handover.js the note a page leaves behind. Signed in, js/ws/accountsync.js.
//
// - The same site changed in two tabs: the first save stands, and this page asks which to keep (Rob's card, 25 Dec).
//   Until then nothing of that site is written; every other site saves as usual.
// - A site deleted in another tab stays deleted; a change to it here is said not to be kept.
// - Signed in, the same for a site changed or deleted on another device or through MCP (Rob's card, 26 Dec). One that changed
//   there only is said, with the saved version a press away; what was added here is already in the account.
// - Leaving: what isn't kept is left as a note in this browser, and the next load of any page puts it in.
import { mergeProject } from "../projectmerge.js";
import { packNote, notesLeft, noteKey, partAsPage } from "../handover.js";
import { updateProject, movedOut, projectName } from "../projectstore.js";
import { W, $, places } from "./state.js";
import { el, note } from "./chat.js";
import { expandSheet } from "./sheet.js";
import { signedIn, accountKnown } from "./account.js";
import { project, saveBrowser, maybeUnsaved, notKept, settleClash, reopenSaved, deletedProjects, flushSave } from "./projects.js";
import { accountBusy, leaveAccount } from "./accountsync.js";
import { sizeOf } from "./library.js";

const cards = new Map(); // site id → { why, card }: what's being said or asked about it now
// A card taller than the conversation (a phone) shows its end, where the choices are.
const inView = (card) => { expandSheet(); card.scrollIntoView({ block: card.offsetHeight > $("conversation").clientHeight ? "end" : "nearest", behavior: document.hidden ? "auto" : "smooth" }); };

// One card: what happened, and the choices if there are any ([label, op, what it does]; it goes when that's done).
function say(id, why, words, choices = [], mark = undefined) {
  const card = el("div", null, "msg analyst kept-note");
  card.setAttribute("role", "alert");
  card.dataset.site = id;
  for (const w of [].concat(words)) card.append(el("p", w));
  const row = el("div", null, "picks");
  for (const [label, op, act] of choices) {
    const b = el("button", label, "chip"); b.type = "button"; b.dataset.op = op;
    b.addEventListener("click", async () => {
      if (W.busy) { note("Tobler is still working; choose once it's done."); return; }
      for (const x of row.children) x.disabled = true;
      try { await act(); drop(id, card); } catch (e) { note(`That didn't work: ${e.message}. Try again in a moment.`); for (const x of row.children) x.disabled = false; }
    });
    row.append(b);
  }
  if (choices.length) card.append(row);
  $("conversation").append(card);
  cards.set(id, { why, mark, card });
  inView(card);
}
function drop(id, card = cards.get(id)?.card) {
  card?.remove();
  if (cards.get(id)?.card === card) cards.delete(id);
}
/** Bring what's asked about a site into view. → whether there was anything. */
export function showAsked(id) { const c = cards.get(String(id))?.card; if (c) inView(c); return !!c; }

const what = (p) => { const size = sizeOf(p); return `${p.name || p.alias}${size ? `, ${size}` : ""}`; };
const shape = (p) => JSON.stringify([p.feature?.geometry, p.extraParts || []]);
// Told apart by name and size, and said when the outline differs: two outlines can be the same size.
const compare = (a, ours, b, theirs) => {
  if (!theirs) return [];
  const [x, y] = [what(ours), what(theirs)], moved = shape(ours) !== shape(theirs);
  const noted = (ours.note?.text || "") !== (theirs.note?.text || "") || (ours.note?.link || "") !== (theirs.note?.link || "");
  const differs = [moved && "outline", noted && "note"].filter(Boolean).join(" and ");
  return x === y && !differs ? [] : [`${a}: ${x}. ${b}: ${y}${differs ? `, with a different ${differs}` : ""}.`];
};
/** After a save (js/ws/projects.js): each site whose changes weren't kept, said once; one that's settled, no more. */
export function sayUnsaved(unsaved) {
  // Changed there again since it was asked: asked afresh, so nobody saves over a version they weren't shown (mark).
  for (const [id, c] of [...cards]) if (!c.left && (unsaved.get(id)?.why !== c.why || unsaved.get(id)?.mark !== c.mark)) drop(id);
  for (const [id, { why, theirs, account = false, mark, added }] of unsaved) {
    const p = places.get(id);
    if (!p || cards.has(id)) continue;
    if (why === "behind") {
      say(id, why, [`${p.name} was changed somewhere else, and this page shows the older one.${added ? " Your new analysis is saved in your account." : ""}`,
        ...compare("This page", p, "Saved", theirs)], [["Show the saved one", "clash-saved", async () => { await settleClash(id, false); }]], mark);
    } else if (why === "clash") {
      say(id, why, [account ? `${p.name} was also changed somewhere else, and your account has that version. Which should be saved?${added ? " Your new analysis is saved either way." : ""}`
        : `${p.name} was also changed in another tab, and that version is the one saved. Your changes to it here aren't saved yet. Which should be saved?`,
        ...compare("This page", p, "Saved", theirs)],
        [["Save this page's", "clash-here", async () => { await settleClash(id, true); }], ["Use the saved one", "clash-saved", async () => { await settleClash(id, false); }]], mark);
    } else if (why === "deleted") say(id, why, `${p.name} was deleted ${account ? "somewhere else" : "in another tab"}. It's still on this page, but changes to it${account ? " and new analyses of it" : ""} aren't saved.`);
    else if (why === "account") say(id, why, `${p.name} was moved into an account in another tab, so changes to it here aren't saved. Sign in to that account to change it there.`);
  }
}

// ---- leaving the page -------------------------------------------------------------------------------------------------
let page = null; // this page's own key, made when first needed
let noted = false; // a note of this page's is in the browser now
const mineKey = () => noteKey(page ??= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
function leaveNote() {
  let left = null;
  try {
    left = packNote(notKept(), { project: project.id });
    if (left) localStorage.setItem(mineKey(), JSON.stringify(left)); else dropNote();
    noted = !!left;
  } catch (e) { if (left) console.warn("What wasn't saved yet couldn't be left for the next load:", e); }
}
function dropNote() {
  if (!noted) return;
  noted = false;
  try { localStorage.removeItem(mineKey()); } catch { /* storage blocked: there was no note */ }
}
/** A save finished (js/ws/projects.js): what it kept no longer needs the note; what it couldn't keep still does. */
export function afterSave() { if (noted) leaveNote(); }

// `gone`: the page is being unloaded, not only out of sight. The two events come in either order, and a phone may give
// only the first, so each does its part and doing both does no harm.
function leaving(gone) {
  if (!project || project.restoring || !accountKnown()) return;
  if (signedIn() || project.account) {
    if (gone) leaveAccount(); else if (maybeUnsaved() || accountBusy()) flushSave();
    return;
  }
  leaveNote(); // looked at whatever's been said to have changed: a page in the background says so late
  if (!gone && (noted || maybeUnsaved())) flushSave(); // out of sight but still running: the ordinary save, at once
}
/** Called once by js/workspace.js (invariant 16). */
export function initKeptWork() {
  window.addEventListener("pagehide", () => leaving(true));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { leaving(false); return; }
    // Back again: the page holds the work itself. A question that came up meanwhile is looked at afresh, and shown.
    dropNote();
    if (cards.size && !signedIn() && !project?.account) saveBrowser().then(() => { const c = [...cards.values()].at(-1); if (c) inView(c.card); });
  });
}

// ---- the next load: notes left by pages that went ---------------------------------------------------------------------
/** Put what was left into the browser's projects, before they're read. A clash is asked about and its note kept until
 *  it's answered; anything else, the note goes once it's written. If the browser can't write, it stays for next time.
 *  → what to call once the page has opened its sites: the questions, asked last so nothing pushes them out of view. */
export async function replayNotes() {
  const asks = [];
  let left = [];
  try { left = notesLeft(localStorage); } catch { return () => {}; }
  for (const { key, note: n } of left) {
    const ask = [];
    try {
      for (const part of n.parts) await replayPart(part, ask);
      keepOnly(key, n, ask);
      for (const a of ask) asks.push(() => askLeft(key, a));
    } catch (e) { console.warn("What a page left unsaved couldn't be put back yet:", e); }
  }
  return () => { for (const ask of asks) ask(); };
}
const lost = (names, why) => { if (names.length) note(`${names.join(", ")}: a change made just before you left wasn't saved, because ${names.length === 1 ? "the site" : "they"} ${why}.`); };
async function replayPart(part, ask, followed = false) {
  const names = part.sites.map((s) => s.snap.name || s.snap.alias);
  if (deletedProjects().has(String(part.pid))) { lost(names, `${names.length === 1 ? "was" : "were"} deleted in another tab`); return; }
  const as = partAsPage(part);
  let out = null;
  await updateProject(part.pid, (cur) => {
    if (movedOut(cur)) return null;
    out = mergeProject(cur, as);
    if (out.record && !out.record.named) out.record.name = projectName(out.record.places);
    return out.record;
  });
  if (!out) { lost(names, `${names.length === 1 ? "is" : "are"} in an account now`); return; }
  const nameOf = (id) => as.snaps.get(id)?.name || "A site";
  lost([...out.lost].map(nameOf), `${out.lost.size === 1 ? "was" : "were"} deleted in another tab`);
  for (const [id, theirs] of out.clashes) ask.push({ pid: part.pid, site: part.sites.find((s) => String(s.snap.id) === id), theirs });
  // Moved to another project since: put in there.
  for (const [id, to] of followed ? [] : out.moved) await replayPart({ pid: to, sites: part.sites.filter((s) => String(s.snap.id) === id), deleted: [], undone: [] }, ask, true);
}
// The note without what's settled; gone when nothing's left to ask.
function keepOnly(key, n, ask) {
  const parts = ask.map((a) => ({ pid: a.pid, sites: [a.site], deleted: [], undone: [] }));
  if (parts.length) localStorage.setItem(key, JSON.stringify({ ...n, parts })); else localStorage.removeItem(key);
}
function askLeft(key, { pid, site, theirs }) {
  const id = String(site.snap.id);
  const settle = () => { // this one is answered: the note keeps the others
    const now = notesLeft(localStorage).find((x) => x.key === key)?.note;
    if (now) keepOnly(key, now, now.parts.filter((p) => String(p.sites[0]?.snap.id) !== id).map((p) => ({ pid: p.pid, site: p.sites[0] })));
  };
  say(id, "left", [`You changed ${site.snap.name || "a site"} just before leaving Tobler, and it was changed in another tab too. Which should be saved?`,
    ...compare("Your last change", site.snap, "Saved", theirs)],
    [["Save my last change", "left-mine", async () => {
      await updateProject(pid, (cur) => (movedOut(cur) ? null : mergeProject(cur, { ...partAsPage({ pid, sites: [site], deleted: [], undone: [] }), mine: new Set([id]) }).record));
      settle();
      await reopenSaved(id);
    }], ["Use the saved one", "left-saved", async () => settle()]]);
  cards.get(id).left = true;
}
