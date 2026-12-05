// How the page names a skill the model reads, now that the text lives only behind tobler-api (B3, 5 Dec 2026). The
// skills the model reads are in the private repo pushpingeo/tobler-skills; the page knows their names, versions and
// descriptions from tobler-api's /skills, never their text. A load_skill result carries a marker, and the Worker (or,
// for the gate, the same code in Node) swaps the skill's text in. The format must match the private repo's
// src/request.mjs (MARKER, skillMarker); worker/test.mjs proves the two agree.
export const skillMarker = (name, version) => `[tobler-skill:${name}@${version}]`;
export const isSkillMarker = (s) => typeof s === "string" && /^\[tobler-skill:[a-z0-9-]{1,60}@[A-Za-z0-9.-]{1,30}\]$/.test(s);

// The skills only code reads: their rules run in the browser (the developable area's deductions, the briefing's lines,
// the cartography rules), so they stay public files in skills/. Every other skill comes from the manifest.
export const PUBLIC_SKILLS = new Set(["developable-area", "video-briefing", "cartography"]);
// The manifest's path for a core read(): the page fetches tobler-api's /skills for it; Node reads the private bundle.
export const SKILLS_MANIFEST = "tobler-api/skills";

// What a load_skill result carries for one loaded skill: the marker for a private skill, the text for a public one.
export const skillMethod = (sk) => (!sk ? "" : sk.private ? skillMarker(sk.name, sk.version) : sk.body || "");

// A skill is ready to run once it's named in the manifest (private) or its file is in (public).
export const skillReady = (sk) => !!sk && (sk.private ? !!sk.version : !!sk.body);
