// Where the workspace map opens (js/startview.js): the browser's time zone picks one of Tobler's markets, anything
// else opens on the UK.
import assert from "node:assert/strict";
import { startViewFor, START_VIEWS, DEFAULT_START, startZoom, PHONE_ZOOM_IN } from "../js/startview.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok", name); };

test("each market's zones open on that market", () => {
  const cases = {
    "Europe/London": "GB", "Europe/Belfast": "GB", "GB": "GB",
    "Europe/Amsterdam": "NL",
    "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Phoenix": "US",
    "America/Los_Angeles": "US", "America/Indiana/Indianapolis": "US", "America/Kentucky/Louisville": "US",
    "America/North_Dakota/Center": "US", "US/Pacific": "US",
    "America/Anchorage": "US_AK", "Pacific/Honolulu": "US_HI",
    "Australia/Sydney": "AU", "Australia/Perth": "AU", "Australia/Lord_Howe": "AU", "Australia/Eucla": "AU",
  };
  for (const [tz, key] of Object.entries(cases)) {
    const v = startViewFor(tz);
    assert.equal(v.key, key, tz);
    assert.equal(v.from, "time zone", tz);
  }
});

test("zones shared with other countries, unknown zones and none open on the UK", () => {
  for (const tz of ["America/Toronto", "Europe/Brussels", "Europe/Dublin", "Europe/Berlin", "Asia/Tokyo", "UTC", "Etc/UTC", "", undefined, null, "Not/AZone"]) {
    const v = startViewFor(tz);
    assert.equal(v.key, DEFAULT_START, String(tz));
    assert.equal(v.from, "default", String(tz));
  }
  assert.equal(DEFAULT_START, "GB");
});

test("every box is west<east, south<north, in range, and holds a known point", () => {
  const inside = { GB: [-3.6, 55.97], NL: [4.9, 52.37], US: [-98.6, 39.8], US_AK: [-149.9, 61.2], US_HI: [-157.86, 21.31], AU: [133.9, -23.7] };
  for (const [k, v] of Object.entries(START_VIEWS)) {
    const [[w, s], [e, n]] = v.bounds;
    assert.ok(w < e && s < n && w >= -180 && e <= 180 && s >= -90 && n <= 90, k);
    const [x, y] = inside[k];
    assert.ok(x > w && x < e && y > s && y < n, `${k} holds its test point`);
    assert.ok(v.name, k);
  }
});

test("a phone opens the UK and the Netherlands one zoom closer, not the US or Australia (Rob, 19 Dec)", () => {
  assert.equal(startZoom(3.4, true, startViewFor("Europe/London")), 4.4);
  assert.equal(startZoom(5.6, true, startViewFor("Europe/Amsterdam")), 6.6);
  assert.equal(startZoom(3.4, false, startViewFor("Europe/London")), 3.4, "desktop unchanged");
  for (const tz of ["America/Chicago", "Australia/Sydney", "America/Anchorage", "Pacific/Honolulu"]) assert.equal(startZoom(2, true, startViewFor(tz)), 2, tz);
  assert.equal(PHONE_ZOOM_IN, 1);
});

console.log(`${passed} startview tests passed`);
