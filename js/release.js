// Which version of Tobler made something (H6, step 1 of claude/release-design-2026-12-12.md, 14 Dec 2026).
//
// A release is "v1", "v1.1" (major for a release, minor for a hotfix), taken from a tag on tobler. Anything built from
// main is a preview, named by its commit's date (UTC) and short commit: "preview 2026-12-14 a1b2c3d". A page or engine
// that no build stamped (a checkout, a test, a browser check, github.io) is "local": it says so rather than claiming a
// commit it may not be.
//
// Where the name comes from: tobler-web's build writes it into each page (<meta name="tobler-release">, web/build.mjs);
// the MCP image carries mcp/release.json (mcp-deploy.yml); the gate and try-requests read git
// (scripts/release-of.mjs). Each host sets host.release; settleRecord writes it into the run record as `release`.
// This file has no Node or browser APIs, so all of them share it.

export const LOCAL = "local";
export const RELEASE_TAG = /^v\d+(?:\.\d+)?$/;
const PREVIEW = /^preview \d{4}-\d{2}-\d{2} [0-9a-f]{7}$/;

// The name, from what a build knows: a release tag at the commit, or the commit's date and id.
export function releaseName({ tag = null, date = null, commit = null } = {}) {
  if (tag && RELEASE_TAG.test(tag)) return tag;
  const d = date ? String(date).slice(0, 10) : "";
  const c = commit ? String(commit).slice(0, 7).toLowerCase() : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && /^[0-9a-f]{7}$/.test(c) ? `preview ${d} ${c}` : LOCAL;
}

// A name is one of the three shapes, or it isn't used (a stray value reads as local, never as a release).
export function checkedRelease(s) {
  const t = String(s ?? "").trim();
  return RELEASE_TAG.test(t) || PREVIEW.test(t) ? t : LOCAL;
}

export const isRelease = (s) => RELEASE_TAG.test(String(s ?? ""));

// The page's own release, from the tag tobler-web's build put in its head.
export function pageRelease(doc = globalThis.document) {
  const m = doc?.querySelector?.('meta[name="tobler-release"]');
  return checkedRelease(m?.getAttribute("content"));
}

// For people: "Tobler v1", "Tobler preview 2026-12-14 a1b2c3d", "a local copy of Tobler". A record from before the
// field (14 Dec) has none: null, and outputs say nothing rather than guess.
export function releaseWords(s) {
  if (s == null || s === "") return null;
  const t = checkedRelease(s);
  return t === LOCAL ? "a local copy of Tobler" : `Tobler ${t}`;
}

// An analysis opened in a page older than the one that made it (H6, 22 Dec): what the page may not show, in a sentence,
// or null. Two releases compare by number and two previews by date; a preview opened in a release may be newer, and
// says "may". The other way round, or a local copy on either side, isn't known to be older, so nothing is said.
export function newerThanPage(made, page) {
  const m = checkedRelease(made), p = checkedRelease(page);
  if (made == null || m === LOCAL || p === LOCAL || m === p) return null;
  const num = (t) => t.slice(1).split(".").map(Number), day = (t) => t.slice(8, 18);
  const tail = `than this page (${releaseWords(p)}), so some of it may not show here.`;
  if (isRelease(m) && isRelease(p)) {
    const [a, b] = [num(m), num(p)];
    return a[0] > b[0] || (a[0] === b[0] && (a[1] || 0) > (b[1] || 0)) ? `Made with ${releaseWords(m)}, which is newer ${tail}` : null;
  }
  if (!isRelease(m) && !isRelease(p)) return day(m) > day(p) ? `Made with ${releaseWords(m)}, which is newer ${tail}` : null;
  return isRelease(p) ? `Made with ${releaseWords(m)}, which may be newer ${tail}` : null;
}
