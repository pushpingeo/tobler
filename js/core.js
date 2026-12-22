// The core (work package R, step 3; 30 Nov 2026): one way to load what a screen needs and to build the screening, for
// the page, the replay gate and try-requests (and MCP later). Before this each built its own, and they had drifted:
// the gate loaded no study skills, try-requests read its own list.
//
// Two things are kept apart. The core is the same everywhere: the catalogue files, the skills, the screen config and
// the screening built on them. The environment is each caller's own: how it reaches the atlas, the EPSG registry, the
// network and the model (the page through Tobler's Worker, Node directly), and the person's settings. The caller passes
// its environment in `host`; the core adds its fields to it.
import { parseSkill } from "./converse.js";
import { chooseIndustry } from "./industry.js";
import { SCREEN_RULES } from "./ntrrun.js";
import { createScreening } from "./run/session.js";
import { screenConfigSource } from "./screenconfig.js";
import { PUBLIC_SKILLS, SKILLS_MANIFEST, skillMethod } from "./skillref.js";
import { loadCatalogue } from "./countryconfig.js";

// The files every screen reads (paths from the site's root). The check catalogue isn't one of them since 6 Dec
// (configuration step 1): it's put together from catalogue/config/ by js/countryconfig.js, into data.checks in
// checks.json's shape, and data.config keeps the parts as read.
export const CORE_FILES = {
  anchors: "catalogue/anchors.json",
  trusted: "catalogue/trusted.json",
  grids: "catalogue/grids.json",
  readableCrs: "catalogue/readable-crs.json",
  irz: "catalogue/sssi_irz_codes.json",
  assets: "catalogue/assets.json",
  readers: "catalogue/readers.json",
  pins: "catalogue/pins.json",
  industries: "catalogue/industries/index.json",
};
// What Tobler keeps for each layer it binds (invariant 15, phase 1): loaded when a run first reads a layer, not at
// start-up (about 200 KB; the page is light on a phone since H16).
export const KEPT_FILE = "catalogue/kept.json";
// The conversation's own skills; the profile adds its screen and its studies (which run sealed).
export const CONVERSATION_SKILLS = ["place-finding", "coordinate-reference"];
// Skills only code reads stay public files (js/skillref.js); the rest are named by tobler-api's /skills (B3).
const skillPath = (name) => `skills/${name}/SKILL.md`;

// The skills a profile uses: the conversation's, its screen, and each study's.
export const skillNamesFor = (profile) => [...new Set([...CONVERSATION_SKILLS, profile?.skill || "ntr-screening", ...(profile?.skills_offered || []).map((s) => s.skill).filter(Boolean)])];
// The skills the conversation loads: all but the sealed ones (the screen and the studies read their own method).
export const conversationSkillNames = (profile, loaded) => {
  const sealed = new Set([profile?.skill || "ntr-screening", ...(profile?.skills_offered || []).map((s) => s.skill).filter(Boolean)]);
  return loaded.filter((n) => !sealed.has(n));
};

// The industry profile for a stored choice, and the skills it needs that aren't loaded yet, into data.
// read(path, "json" | "text") → Promise.
export async function loadProfile(read, data, stored) {
  data.industries = data.industries || await read(CORE_FILES.industries, "json");
  const id = chooseIndustry(data.industries, stored);
  const entry = data.industries.industries.find((i) => i.id === id);
  if (!entry) throw new Error("no industry profile is ready");
  const profile = await read(entry.file, "json");
  data.skills = data.skills || {};
  // Each skill on its own (lesson 6: fall back per item): one that fails to load is lost alone and named in
  // data.skills_failed; the profile and the other skills still arrive. Before 1 Dec one failed skill left the profile
  // unset, and with it every screen. A skill that failed is asked for again the next time this runs.
  // The private skills (B3) come as names, versions and descriptions from one manifest; if it doesn't load, each of
  // them is lost alone and the public ones still arrive.
  const failed = [];
  const wanted = skillNamesFor(profile).filter((n) => !data.skills[n]);
  const priv = wanted.filter((n) => !PUBLIC_SKILLS.has(n));
  let manifest = null, manifestWhy = "";
  if (priv.length) { try { manifest = await read(SKILLS_MANIFEST, "json"); } catch (e) { manifestWhy = String(e?.message || e).slice(0, 160); } }
  for (const n of priv) {
    const m = manifest?.skills?.find((x) => x?.name === n);
    if (m?.version) data.skills[n] = { name: m.name, version: m.version, description: m.description || "", private: true };
    else failed.push({ skill: n, why: manifest ? "not in Tobler's list of skills" : manifestWhy || "the list of skills didn't load" });
  }
  await Promise.all(wanted.filter((n) => PUBLIC_SKILLS.has(n)).map(async (n) => {
    try { data.skills[n] = parseSkill(await read(skillPath(n), "text")); } catch (e) { failed.push({ skill: n, why: String(e?.message || e).slice(0, 160) }); }
  }));
  data.skills_failed = failed;
  data.profile = profile;
  return profile;
}

// Everything, in parallel, into data (a fresh object unless the caller keeps one it reads from already).
// withProfile false: the files only (the page loads the profile itself, so it can paint as soon as that's in).
export async function loadCore(read, { industry = null, data = {}, withProfile = true } = {}) {
  data.skills = data.skills || {};
  // A missing or broken file reads as nothing kept: each layer is then looked up as before, never guessed.
  data.keptLoad = data.keptLoad || (() => (data.keptP ||= Promise.resolve().then(() => read(KEPT_FILE, "json")).then((j) => j?.layers || null).catch(() => null)));
  await Promise.all([
    ...Object.entries(CORE_FILES).filter(([k]) => k !== "industries").map(async ([k, path]) => { data[k] = await read(path, "json"); }),
    loadCatalogue(read).then(({ catalogue, files }) => { data.checks = catalogue; data.config = files; }),
    ...(withProfile ? [loadProfile(read, data, industry)] : []),
  ]);
  // A caller that loads everything in one go (the gate, try-requests) must have every skill: fail loudly.
  if (withProfile && data.skills_failed?.length) throw new Error(`Skills that didn't load: ${data.skills_failed.map((f) => `${f.skill} (${f.why})`).join("; ")}`);
  return data;
}

// The host's core fields, read from data as it stands (the page loads it after start-up and can switch profile), and
// the screening on top. host: the caller's environment (ref, fetchFn, atlas, epsg, settings, places, …).
export function createCore({ data, host, callClaude, model = "", onRun, onEvent, now }) {
  Object.defineProperties(host, {
    anchors: { get: () => data.anchors?.sources || [], configurable: true, enumerable: true },
    trusted: { get: () => data.trusted || { services: [], publishers: { patterns: [] } }, configurable: true, enumerable: true },
    grids: { get: () => data.grids || null, configurable: true, enumerable: true },
    readableCrs: { get: () => data.readableCrs || null, configurable: true, enumerable: true },
    irz: { get: () => data.irz || null, configurable: true, enumerable: true },
    // Who reads a kept layer's features (invariant 15, phase 2): catalogue/readers.json; missing, layers read "not checked".
    readers: { get: () => data.readers || null, configurable: true, enumerable: true },
    // What runs read where only the atlas serves the data (invariant 15, phase 3): catalogue/pins.json, read by js/pins.js.
    pins: { get: () => data.pins || null, configurable: true, enumerable: true },
  });
  host.profile = () => data.profile || null;
  host.keptLayers = host.keptLayers || (() => (data.keptLoad ? data.keptLoad() : Promise.resolve(null)));
  host.config = screenConfigSource(() => ({ checks: data.checks, assets: data.assets, profile: data.profile, files: data.config || null, readers: data.readers || null, pins: data.pins || null }), SCREEN_RULES);
  host.skillText = host.skillText || ((name) => skillMethod(data.skills?.[name]));
  host.screening = createScreening({
    host, callClaude, model, ...(onRun ? { onRun } : {}), ...(onEvent ? { onEvent } : {}), ...(now ? { now } : {}),
    skill: () => data.skills?.[data.profile?.skill || "ntr-screening"],
    skillFor: (name) => data.skills?.[name] || null,
  });
  return host;
}
