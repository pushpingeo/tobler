// The screen config (work package R, step 2; 30 Nov 2026): what a screen is, as one versioned input. Today it's built
// in code from the files that already hold it (catalogue/config/, put together by js/countryconfig.js; catalogue/assets.json, the industry profile), so
// nothing changes for any answer; the run record names it (screen_config: { id, version }). The shape is the one Rob
// agreed on 30 Nov, with the asset parts in it from the start, so a country's reference screen (the Netherlands next)
// and an account's variant of one are the same kind of document. Design: claude/configurable-screens-and-mcp-2026-11-30.md.
//
// Today's screen is "default": one worldwide catalogue (each check says where it applies), reviewed and gated for the
// UK (markets). Assets are a dimension of the config, not a config each: which it covers (scope), which checks apply to
// which (applies: check id → asset ids, absent = all; empty today, as no check is switched by asset), and how far each
// looks (rows: scale, footprint, extends), plus which SSSI Impact Risk Zone categories each reads (irz).

import { configParts } from "./countryconfig.js";
import { pinsForConfig } from "./pins.js";

export const SCREEN_CONFIG_SCHEMA = "tobler-screen-config/1";

// A stable 8-character hash of what the config holds (FNV-1a over its JSON), the same in Node and the browser. Two
// configs with the same version string hold the same checks, layers, rules and asset parts.
function hash8(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

// checks: the catalogue (catalogue/config/, put together by js/countryconfig.js); assets: catalogue/assets.json; profile: the industry profile (energy.json).
// rules: what the run holds fixed (the flag limit, the ladder, the furthest fetch), passed in by js/ntrrun.js so the
// numbers stay where they are defined.
// files: catalogue/config/'s parts as read (js/countryconfig.js); with them the config carries each country's practice
// and which file each layer is in (step 1b, 6 Dec), so the version names the practice a run applied. Without them (a
// host built the older way) every check uses Tobler's default, and the version is as before.
export function buildScreenConfig({ checks, assets, profile, rules = {}, id = "default", markets = ["uk"], files = null, readers = null, pins = null }) {
  if (!checks?.checks || !assets?.assets) throw new Error("A screen config needs the checks and the asset table.");
  const { assets: rows, general = null, protection = null, ...assetsRest } = assets;
  const { topics = [], checks: list, areas = null, ...checksRest } = checks;
  const body = {
    topics, checks: list, areas, rules,
    assets: {
      scope: [...Object.keys(rows), "other"],
      picks: profile?.asset_picks || null,
      applies: {},
      general, rows,
      irz: profile?.irz_categories || {},
      protection,
    },
    studies: profile?.skills_offered || [],
  };
  const cp = configParts(files);
  if (cp) { body.practice = cp.practice; body.config_files = { parts: cp.parts, regions: cp.regions }; }
  // Who reads a kept layer (catalogue/readers.json, invariant 15 phase 2): its rules, not its notes, so flipping the
  // default or adding a host changes the version every record names.
  if (readers) body.readers = { default: readers.default || "atlas", fallback: readers.fallback || null, atlas_only: (readers.atlas_only || []).map((x) => x.id), hosts: (readers.hosts || []).map(({ host, wfs_version }) => ({ host, wfs_version })) };
  // What runs read where only the atlas serves the data (catalogue/pins.json, invariant 15 phase 3): the mode and each
  // pin's version and hash, so a record names the versions it read and a refresh changes the version.
  if (pins) body.pins = pinsForConfig(pins);
  const version = `${checks.version ?? "?"}.${assets.version ?? "?"}.${profile?.version ?? "?"}-${hash8(JSON.stringify(body))}`;
  const config = {
    schema: SCREEN_CONFIG_SCHEMA, id, version, markets,
    label: profile?.label ? `${profile.label} screen` : "Screen",
    built_from: { checks: `catalogue/config/checks.json@${checks.version ?? "?"}`, assets: `catalogue/assets.json@${assets.version ?? "?"}`, profile: profile ? `${profile.id}@${profile.version ?? "?"}` : null },
    ...body,
  };
  // The files' own notes (about, fields) aren't part of what's screened, but code that still reads the old shapes
  // gets them back unchanged (catalogueOf, assetTableOf). Kept off the enumerable fields so they're not in the hash.
  Object.defineProperty(config, "_files", { value: { checksRest, assetsRest }, enumerable: false });
  return config;
}

// The record's short name for it.
export const configRef = (config) => (config ? { id: config.id, version: config.version } : null);

// The check catalogue in checks.json's shape, for code that reads it (js/checks.js, js/reach.js, the offer). Built
// once per config.
const catalogues = new WeakMap();
export function catalogueOf(config) {
  if (!config) return { checks: [], topics: [] };
  if (!catalogues.has(config)) {
    const rest = config._files?.checksRest || {};
    catalogues.set(config, { ...rest, topics: config.topics, checks: config.checks, areas: config.areas });
  }
  return catalogues.get(config);
}

// The asset table in assets.json's shape, for code that reads it (js/reach.js, js/assetwords.js, the budget).
const tables = new WeakMap();
export function assetTableOf(config) {
  if (!config) return null;
  if (!tables.has(config)) {
    const rest = config._files?.assetsRest || {};
    const a = config.assets;
    tables.set(config, { ...rest, general: a.general, protection: a.protection, assets: a.rows });
  }
  return tables.get(config);
}

// Which SSSI Impact Risk Zone categories the bio.sssi-irz check reads for an asset type ("other" when it has none).
export const irzKeysFor = (config, assetType) => config?.assets?.irz?.[assetType] || config?.assets?.irz?.other || [];

// A memo for a page whose inputs load at different times and can change (Settings → Industry): rebuilt only when one
// of them is a different object. get() returns null until checks, assets and a profile are all in.
export function screenConfigSource(read, rules) {
  let last = null, key = [];
  return () => {
    const { checks, assets, profile, files = null, readers = null, pins = null } = read();
    if (!checks?.checks?.length || !assets?.assets || !profile) return null;
    if (!last || key[0] !== checks || key[1] !== assets || key[2] !== profile || key[3] !== files || key[4] !== readers || key[5] !== pins) {
      last = buildScreenConfig({ checks, assets, profile, rules, files, readers, pins });
      key = [checks, assets, profile, files, readers, pins];
    }
    return last;
  };
}
