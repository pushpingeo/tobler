// Where the workspace map opens (Rob, 8 Dec): on the country the person is probably in, read from the browser's
// time zone. Nothing is asked and nothing leaves the browser. Only a starting view: it never decides which country a
// place is in (that is real outlines, invariant 2), and a restored project still fits to its own places.
// A zone outside Tobler's four markets, or none, opens on the United Kingdom.

// Boxes are [[west, south], [east, north]] in WGS84 degrees, the extent the map fits on load.
export const START_VIEWS = {
  GB: { name: "the United Kingdom", bounds: [[-8.2, 49.9], [1.8, 60.9]], phoneCloser: true },
  NL: { name: "the Netherlands", bounds: [[3.3, 50.7], [7.25, 53.6]], phoneCloser: true },
  US: { name: "the United States", bounds: [[-125, 24.4], [-66.9, 49.4]] },
  US_AK: { name: "Alaska", bounds: [[-170, 51.2], [-129.9, 71.4]] },
  US_HI: { name: "Hawaii", bounds: [[-160.3, 18.9], [-154.8, 22.3]] },
  AU: { name: "Australia", bounds: [[112.9, -43.7], [153.7, -10.6]] },
};
export const DEFAULT_START = "GB";

// On a phone the UK and the Netherlands open one zoom level closer than the box would fit (Rob, 19 Dec): the UK
// fitted to a 390-pixel phone is zoom 3.4, whose four tiles are about 2.3 MB on OpenFreeMap (21 s on slow 4G); a
// level closer is zoom-4 tiles, about 0.9 MB, and the whole country is still on the screen (part of it under the
// sheet). Not the US or Australia (`phoneCloser` unset): a level closer cuts a coast off, Perth or San Francisco
// (judgement call, 19 Dec, for Rob).
export const PHONE_ZOOM_IN = 1;

// The opening zoom for a view: the zoom that fits its box, one closer on a phone where the view says so.
export const startZoom = (fitZoom, phone, view) => fitZoom + (phone && view?.phoneCloser ? PHONE_ZOOM_IN : 0);

// IANA zone names (and the old aliases some systems still report) for each view. Zones shared with other countries
// aren't here: America/Toronto is Canada, and Europe/Brussels is Belgium even though newer zone data folds
// Amsterdam into it.
const US_MAIN = ["America/New_York", "America/Detroit", "America/Chicago", "America/Menominee", "America/Denver",
  "America/Boise", "America/Phoenix", "America/Los_Angeles", "US/Eastern", "US/Central", "US/Mountain", "US/Pacific",
  "US/Arizona", "US/Michigan", "US/East-Indiana", "US/Indiana-Starke", "EST5EDT", "CST6CDT", "MST7MDT", "PST8PDT"];
const ZONES = {
  GB: ["Europe/London", "Europe/Belfast", "GB", "GB-Eire"],
  NL: ["Europe/Amsterdam"],
  US_AK: ["America/Anchorage", "America/Juneau", "America/Sitka", "America/Metlakatla", "America/Yakutat",
    "America/Nome", "America/Adak", "US/Alaska", "US/Aleutian"],
  US_HI: ["Pacific/Honolulu", "US/Hawaii"],
  US: US_MAIN,
};
const BY_ZONE = new Map(Object.entries(ZONES).flatMap(([k, zs]) => zs.map((z) => [z, k])));

// The view for a time zone name: { key, name, bounds, from }. `from` says why: "time zone" or "default".
export function startViewFor(timeZone) {
  const tz = String(timeZone || "");
  let key = BY_ZONE.get(tz);
  // Whole families: every Australia/* zone, and the US's sub-zones (America/Indiana/…, America/Kentucky/…,
  // America/North_Dakota/…).
  if (!key && /^Australia\//.test(tz)) key = "AU";
  if (!key && /^America\/(Indiana|Kentucky|North_Dakota)\//.test(tz)) key = "US";
  const from = key ? "time zone" : "default";
  key ||= DEFAULT_START;
  return { key, ...START_VIEWS[key], from };
}

// The browser's own time zone, or "" where it can't say.
export function browserTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; }
}
