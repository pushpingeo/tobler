// A person's own note on a site, and a link (Rob, 26 Dec: a document's number and address beside the site made from it).
// Kept on the place as `note`: { text, link, at }, either part may be missing. It's the person's, not a finding: it isn't
// in a run's record, so it's never in a shared link, and it isn't sent to the model or the session log. A data download
// takes it from the site as it is on the day (js/runsource.js siteNote, js/datapack.js). No DOM.
import { webLink } from "./weblink.js";

export const NOTE_MAX = 2000;
export const LINK_MAX = 2000;

// What was typed as a link → an http(s) address, or null. "www.example.com/a" gets https://.
function linkOf(typed) {
  const s = String(typed || "").trim();
  if (!s || /\s/.test(s) || s.length > LINK_MAX) return null;
  const full = /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[\w.-]+\.[a-z]+:\d/i.test(s) ? s : `https://${s}`;
  if (!webLink(full)) return null;
  try { const u = new URL(full); return u.hostname.includes(".") && u.href.length <= LINK_MAX ? u.href : null; } catch { return null; }
}

/** What was typed → { note } (null when both boxes are empty: the note is removed), or { error } to show. */
export function readNote({ text = "", link = "" } = {}, at = new Date().toISOString()) {
  const t = String(text).replace(/\r\n?/g, "\n").trim();
  if (t.length > NOTE_MAX) return { error: `The note is ${t.length} characters; the most is ${NOTE_MAX}.` };
  const typed = String(link).trim();
  const l = typed ? linkOf(typed) : null;
  if (typed && !l) return { error: "The link needs to be a web address, such as https://example.com/report.pdf." };
  return { note: t || l ? { ...(t ? { text: t } : {}), ...(l ? { link: l } : {}), at } : null };
}

/** Is this a note as kept? The account refuses a place whose note isn't (web/accounts/places.mjs). */
export function isNote(n) {
  if (!n || typeof n !== "object" || Array.isArray(n)) return false;
  if (n.text === undefined && n.link === undefined) return false;
  if (n.text !== undefined && (typeof n.text !== "string" || n.text.length > NOTE_MAX)) return false;
  return n.link === undefined || (webLink(n.link) !== null && n.link.length <= LINK_MAX);
}
