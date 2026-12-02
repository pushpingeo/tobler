// Builds data/voice/en-gb.json, the British English pronouncing dictionary the briefing's voice reads (js/g2p.js).
// Source: misaki's gb_gold.json and gb_silver.json (hexgrad/misaki, Apache 2.0), the dictionaries Kokoro was trained
// with, in Kokoro's own phoneme set. Gold wins over silver. Pinned to one commit so a rebuild gives the same file.
// No eSpeak and no GPL code anywhere in it (Rob, 2 Dec night: the GPL-free route).
//   node scripts/build-voice-lexicon.mjs
import { writeFileSync } from "node:fs";
const COMMIT = "fba1236595f2d2bf21d414ba6e57d25256afada3";
const base = `https://raw.githubusercontent.com/hexgrad/misaki/${COMMIT}/misaki/data`;
const get = async (f) => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); };
const [gold, silver] = await Promise.all([get("gb_gold.json"), get("gb_silver.json")]);
const words = {};
for (const [k, v] of Object.entries(silver)) words[k] = v;
for (const [k, v] of Object.entries(gold)) words[k] = v; // gold wins
// A homograph is { DEFAULT, VERB, … }; nothing in a briefing is tagged, so keep only DEFAULT and the noun, verb and
// adjective readings js/g2p.js can choose between.
for (const [k, v] of Object.entries(words)) if (v && typeof v === "object") {
  const keep = Object.fromEntries(Object.entries(v).filter(([t]) => ["DEFAULT", "NOUN", "VERB", "ADJ", "VBD", "VBN", "None"].includes(t)));
  words[k] = Object.keys(keep).length === 1 ? keep.DEFAULT : keep;
}
const out = {
  source: { repo: "hexgrad/misaki", commit: COMMIT, files: ["misaki/data/gb_gold.json", "misaki/data/gb_silver.json"], licence: "Apache-2.0" },
  built: new Date().toISOString().slice(0, 10),
  count: Object.keys(words).length,
  words,
};
writeFileSync(new URL("../data/voice/en-gb.json", import.meta.url), JSON.stringify(out));
console.log(`data/voice/en-gb.json: ${out.count} words`);
