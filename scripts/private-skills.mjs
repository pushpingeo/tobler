// Node's way to the private skills and prompts (B3, 5 Dec 2026), for the replay gate, try-requests and the place eval:
// the same code tobler-api bundles, so a run in Node sends Anthropic exactly what the Worker would.
// The private repo pushpingeo/tobler-skills is checked out at TOBLER_SKILLS_DIR, or worker/private (Actions check it out
// with the TOBLER_SKILLS_TOKEN read token).
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { SKILLS_MANIFEST } from "../js/skillref.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const PRIVATE_DIR = process.env.TOBLER_SKILLS_DIR || `${ROOT}worker/private`;

let mod = null;
export async function loadPrivate() {
  if (mod) return mod;
  if (!existsSync(`${PRIVATE_DIR}/src/index.mjs`)) throw new Error(`The private skills aren't at ${PRIVATE_DIR}: check out pushpingeo/tobler-skills there (or set TOBLER_SKILLS_DIR).`);
  if (!existsSync(`${PRIVATE_DIR}/dist/skills.mjs`)) execFileSync("node", [`${PRIVATE_DIR}/scripts/bundle.mjs`], { stdio: "inherit" });
  mod = await import(pathToFileURL(`${PRIVATE_DIR}/src/index.mjs`).href);
  return mod;
}

// A core read() (js/core.js) that answers the skills' manifest from the private bundle, as tobler-api's /skills does.
export async function withManifest(read) {
  const p = await loadPrivate();
  return async (path, kind) => (path === SKILLS_MANIFEST ? p.manifest() : read(path, kind));
}

// The body Anthropic receives for one call the core makes ({ prompt, messages, tools, maxTokens }).
export async function anthropicBody({ prompt, messages, tools, maxTokens }, { model, maxTokensDefault = 8000 }) {
  const p = await loadPrivate();
  const built = p.buildRequest({ prompt, messages, tools });
  return { model, max_tokens: maxTokens || maxTokensDefault, ...built };
}
