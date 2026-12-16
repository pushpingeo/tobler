// What a run reads where only the atlas serves the data today (invariant 15, phase 3;
// claude/hosted-copies-pin-design-2026-12-16.md): catalogue/pins.json, read here and nowhere else. Its `read` says
// whether runs read the pins ("pinned") or the atlas's current copies as before ("atlas"); host.pinMode overrides it
// for the shadow and tests. A pin names an immutable object by version and holds its hash, so a run, re-run or share
// link reads the same bytes whatever the atlas does next. Pins move only by a deliberate refresh (pin-refresh.yml,
// logged in catalogue/kept-log.md), never by a run. No DOM, no network.
import { CONFIG } from "./config.js";

export const PIN_MODES = ["atlas", "pinned"];
// Where the snapshots are kept, as a record names them (the page reads the same bytes through its /hosted/ door).
export const PINNED_FILES = "https://data.asktobler.com/files/";
export const pinMode = (host) => {
  const m = host && typeof host === "object" ? host.pinMode || host.pins?.read || "atlas" : "atlas";
  return PIN_MODES.includes(m) ? m : "atlas";
};

// The tiles service for a kept hosted copy, or null (not pinned, not switched on, or the pin incomplete).
// base: where the snapshots are served (the page's same-origin /hosted/files/, else data.asktobler.com/files/).
export function pinnedCopy(host, id, base = CONFIG.filesBase) {
  if (pinMode(host) !== "pinned") return null;
  const p = host.pins?.hosted?.[id];
  if (!p?.snapshot || !/^[0-9a-f]{64}$/.test(p.index_sha256 || "") || !p.atlas_folder) return null;
  return { protocol: "tiles", url: `${base}${p.atlas_folder}/${p.snapshot}/index.json`, sha256: p.index_sha256, snapshot: p.snapshot };
}

// The OpenStreetMap releases a run reads, { market: { release, manifest_sha256 } }, or null (read the market's
// current manifest, as before). Only markets with a full pin.
export function pinnedOsm(host) {
  if (pinMode(host) !== "pinned") return null;
  const out = {};
  for (const [m, p] of Object.entries(host.pins?.osm || {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(p?.release || "") && /^[0-9a-f]{64}$/.test(p?.manifest_sha256 || "")) out[m] = { release: p.release, manifest_sha256: p.manifest_sha256 };
  }
  return Object.keys(out).length ? out : null;
}

// What the screen config's version names: the mode and each pin's version and hash (not titles or notes), so a record
// says which versions it read.
export function pinsForConfig(pins) {
  if (!pins) return null;
  return {
    read: PIN_MODES.includes(pins.read) ? pins.read : "atlas",
    osm: Object.fromEntries(Object.entries(pins.osm || {}).map(([m, p]) => [m, { release: p.release, manifest_sha256: p.manifest_sha256 ?? null }])),
    hosted: Object.fromEntries(Object.entries(pins.hosted || {}).map(([id, p]) => [id, { snapshot: p.snapshot ?? null, index_sha256: p.index_sha256 ?? null }])),
  };
}
