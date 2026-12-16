// Voice samples for Rob's ear (and Whisper's): Tobler's own copy of the model (tobler-assets, through the preview), through exactly the code
// the page runs (js/g2p.js, js/kokoro.js, the vendored onnxruntime), on two fixture briefings and every lexicon name.
// Writes WAVs and results.json to the output folder; scripts/voice-listen.py transcribes them and writes the page.
// Run in the voice-samples Action (VOICE_BASE=<folder URL> reads another host; VOICE_DIR=<folder> a local copy):
//   node scripts/voice-samples.mjs eval/voice-samples/<date>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import * as ort from "../js/vendor/ort-1.31.1/ort.wasm.min.mjs";
import * as K from "../js/kokoro.js";
import { createG2P } from "../js/g2p.js";
import { VOICE } from "../js/voicefiles.js";
import { buildBriefing, briefingLines, skillVersion } from "../js/briefing.js";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = process.argv[2] || `eval/voice-samples/${new Date().toISOString().slice(0, 10)}`;
mkdirSync(`${ROOT}${OUT}/clips`, { recursive: true });
const read = (p) => readFileSync(`${ROOT}${p}`, "utf8");
// Tobler's own copy, as the preview serves it (16 Dec: the voice moved to Tobler's bucket); VOICE_BASE to try another.
const base = process.env.VOICE_BASE || `https://beta.asktobler.com/hosted/voice/${VOICE.folder}/`;
// The model, as the page gets it: each file checked against its SHA-256 in js/voicefiles.js.
// The model, as the page gets it: the manifest, then each file checked against its SHA-256.
// VOICE_DIR=<folder> reads a local copy instead (the browser check's stand-in), to try this script without the host.
const DIR = process.env.VOICE_DIR;
const bytes = async (path) => (DIR ? new Uint8Array(readFileSync(`${DIR}/${path}`)) : new Uint8Array(await (await fetch(new URL(path, base))).arrayBuffer()));
const manifest = VOICE;
const file = async (path) => {
  const f = manifest.files.find((x) => x.path === path);
  if (!f?.sha256) throw new Error(`${path} isn't in js/voicefiles.js`);
  const buf = await bytes(path);
  const sum = await K.sha256(buf);
  if (sum !== f.sha256) throw new Error(`${path}: checksum ${sum} isn't js/voicefiles.js's ${f.sha256}`);
  return buf;
};
const [model, tokenizer, lily, daniel] = await Promise.all(["onnx/model_quantized.onnx", "tokenizer.json", "voices/bf_lily.bin", "voices/bm_daniel.bin"].map(file));
const vocab = K.vocabOf(JSON.parse(new TextDecoder().decode(tokenizer))); // tokenizer.json's model.vocab
const f32 = (u8) => new Float32Array(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
const voices = { bf_lily: f32(lily), bm_daniel: f32(daniel) };
ort.env.wasm.numThreads = 1; // as on a page that isn't cross-origin isolated (GitHub Pages); threads also fail to load from disk in Node
const session = await ort.InferenceSession.create(model);
const lexicon = JSON.parse(read("catalogue/lexicon.json"));
const { g2p } = createG2P(JSON.parse(read("data/voice/en-gb.json")), lexicon);

// What's said: two briefings in full (one per voice), then every lexicon name in a sentence, then "loch" both ways.
const skill = read("skills/video-briefing/SKILL.md"), lines = briefingLines(skill);
const brief = (slug) => buildBriefing(JSON.parse(read(`test/fixtures/runs/${slug}.json`)), { lines, units: "metric", country: "United Kingdom", version: skillVersion(skill) });
const sets = [
  { id: "scoop-hill", voice: "bf_lily", title: "Scoop Hill, the whole briefing (Lily)", texts: brief("scoop-hill").scenes.flatMap((s) => s.sentences.map((x) => x.text)) },
  { id: "granary", voice: "bm_daniel", title: "Granary Wind Farm, the whole briefing (Daniel)", texts: brief("granary-wind-farm").scenes.flatMap((s) => s.sentences.map((x) => x.text)) },
  { id: "names", voice: "bf_lily", title: "Names in Tobler's lexicon (Lily)", texts: Object.keys(lexicon.words).filter((w) => typeof lexicon.words[w] === "string").map((w) => `The nearest is ${w}.`) },
  { id: "loch", voice: "bf_lily", title: "Loch: k or the Scottish ch (Lily)", raw: [["Loch Ness, with k", "lˈɒk nˈɛs."], ["Loch Ness, with ch (x)", "lˈɒx nˈɛs."]] },
];

const results = { made: new Date().toISOString(), model: { base, revision: manifest.source?.revision || null }, sets: [] };
let took = 0, said = 0;
for (const set of sets) {
  const items = set.raw ? set.raw.map(([text, phonemes]) => ({ text, phonemes, unknown: [] })) : set.texts.map((text) => ({ text, ...g2p(text) }));
  const out = { id: set.id, title: set.title, voice: set.voice, clips: [] };
  const whole = [];
  for (const [i, it] of items.entries()) {
    const t0 = performance.now();
    const audio = await K.speak(ort, session, it.phonemes, { vocab, voice: voices[set.voice] });
    const secs = audio.length / K.SAMPLE_RATE, t = (performance.now() - t0) / 1000;
    took += t; said += secs;
    const name = `clips/${set.id}-${String(i + 1).padStart(2, "0")}.wav`;
    writeFileSync(`${ROOT}${OUT}/${name}`, K.wav(audio));
    out.clips.push({ text: it.text, phonemes: it.phonemes, unknown: it.unknown, seconds: +secs.toFixed(2), took: +t.toFixed(2), file: name });
    whole.push(audio, new Float32Array(Math.round(0.35 * K.SAMPLE_RATE)));
    console.log(`${set.id} ${i + 1}/${items.length} ${secs.toFixed(1)} s (${t.toFixed(1)} s) ${it.text.slice(0, 60)}`);
  }
  const all = new Float32Array(whole.reduce((a, x) => a + x.length, 0));
  let at = 0;
  for (const x of whole) { all.set(x, at); at += x.length; }
  out.file = `${set.id}.wav`; out.seconds = +(all.length / K.SAMPLE_RATE).toFixed(1);
  writeFileSync(`${ROOT}${OUT}/${out.file}`, K.wav(all));
  results.sets.push(out);
}
results.speed = { voiced_seconds: +said.toFixed(1), took_seconds: +took.toFixed(1), real_time_factor: +(took / said).toFixed(2), threads: 1, runner: "GitHub Actions ubuntu-latest, WebAssembly in Node" };
// Words per second as the voice really speaks, to set the estimate the page uses before clips exist.
const briefSets = results.sets.filter((s) => s.id !== "names" && s.id !== "loch");
const wordsSaid = briefSets.flatMap((s) => s.clips).reduce((a, c) => a + c.text.split(/\s+/).length, 0);
results.words_per_second = +(wordsSaid / briefSets.flatMap((s) => s.clips).reduce((a, c) => a + c.seconds, 0)).toFixed(2);
writeFileSync(`${ROOT}${OUT}/results.json`, JSON.stringify(results, null, 1));
console.log(`done: ${said.toFixed(0)} s of speech in ${took.toFixed(0)} s; ${results.words_per_second} words a second`);
