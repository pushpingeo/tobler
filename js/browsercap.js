// Signed out, the browser keeps at most 5 projects of 5 sites each (Rob, 18 Dec ~21:35; loose-ends H28). At the cap,
// Tobler stops and offers sign-in; nothing is deleted. A browser already over the cap keeps everything and can use it,
// but can't start another project, or add a site to a full one, until it's under the cap or signed in. Signed in,
// there's no cap from this. Only where accounts exist: with nowhere to sign in, there's no cap (no way out of it).
// No DOM here: js/ws/projects.js asks and shows the card.
import { movedOut } from "./projectstore.js";

export const CAP = { projects: 5, sites: 5 };

/**
 * Is there room for `adding` more sites? → null (room) or { kind: "projects" | "sites", held, room }.
 * held: the browser's projects (js/projectstore.js allProjects); projectId: the page's project, if saved;
 * sites: how many sites the page holds now.
 */
export function capFor({ accounts = false, signedIn = false, held = [], projectId = null, sites = 0, adding = 1 }) {
  if (!accounts || signedIn) return null;
  // Projects moved into an account aren't the browser's any more.
  const kept = held.filter((p) => p && !movedOut(p));
  const isNew = !projectId || !kept.some((p) => p.id === projectId);
  if (isNew && sites === 0 && kept.length >= CAP.projects) return { kind: "projects", held: kept.length, room: 0 };
  if (sites + adding > CAP.sites) return { kind: "sites", held: sites, room: Math.max(0, CAP.sites - sites), newOk: kept.length < CAP.projects };
  return null;
}

/** The words for the card (and a tool's error). */
export function capWords(c, adding = 1) {
  if (!c) return "";
  const why = `Without an account, this browser keeps up to ${CAP.projects} projects of ${CAP.sites} sites each.`;
  if (c.kind === "projects") return `${why} It holds ${c.held} projects already, so a new one can't start. Sign in to keep more, or archive a project you don't need and delete it from the archive (All sites and projects, from the site list). Nothing has been deleted.`;
  const more = adding > 1 && c.room > 0 ? ` There's room for ${c.room} more here, and this would add ${adding}.` : "";
  return `${why} This project holds ${c.held} site${c.held === 1 ? "" : "s"}${c.held > CAP.sites ? ", more than that already (it keeps them all)" : ""}, so no more can be added.${more} Sign in to keep more, ${c.newOk ? "start a new project (All sites and projects), " : ""}or move a site to another project. Nothing has been deleted.`;
}
