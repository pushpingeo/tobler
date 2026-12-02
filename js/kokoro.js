// Kokoro-82M, the briefing's voice: phonemes in, 24 kHz audio out. No imports and no DOM, so the voice worker
// (js/voiceworker.js), the tests and the sample Action (scripts/voice-samples.mjs) share it; each brings its own
// onnxruntime (the web build in the browser, the same build or the native one in Node).
//
// What the model wants, as kokoro-js and the reference code feed it: token ids for the phonemes (the vocabulary is
// config.json's), padded with 0 at each end; a 256-number style vector from the voice file, the row for this many
// phonemes (a voice file is 510 rows); and a speed. Longer than 510 phonemes is cut at a pause and joined.
// What comes back is one channel of floats at 24,000 samples a second.
export const SAMPLE_RATE = 24000;
export const STYLE_DIM = 256;
export const MAX_TOKENS = 510;

// The phoneme vocabulary from the model folder's tokenizer.json (Hugging Face's shape, model.vocab; "$" is the pad, 0).
// The onnx-community folder's config.json holds only the model type (found 2 Dec night, when the first samples run
// failed on it). A plain { vocab } is read too.
export function vocabOf(json) {
  const v = json?.model?.vocab || json?.vocab;
  if (!v || typeof v !== "object" || Object.keys(v).length < 40) throw new Error("the voice's tokenizer has no vocabulary");
  return v;
}

export const tokenize = (phonemes, vocab) => [...phonemes].map((c) => vocab[c]).filter((id) => id != null);

// Pieces of at most MAX_TOKENS phonemes, cut after punctuation, else at a space, else anywhere.
export function pieces(phonemes, vocab) {
  const out = [];
  let rest = phonemes.trim();
  while (rest) {
    if (tokenize(rest, vocab).length <= MAX_TOKENS) { out.push(rest); break; }
    let cut = -1, n = 0;
    for (let i = 0; i < rest.length && n < MAX_TOKENS; i++) { if (vocab[rest[i]] != null) n++; if (/[;:,.!?—…]/.test(rest[i])) cut = i + 1; else if (rest[i] === " " && cut < 0) cut = i; }
    if (cut <= 0) cut = Math.min(rest.length, MAX_TOKENS);
    out.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim();
  }
  return out;
}

// One piece through the model. The token input is named input_ids in the onnx-community export Tobler hosts and
// tokens in some others; both are handled so a test with another export reads the same.
async function run(ort, session, ids, style, speed) {
  const tokens = session.inputNames.includes("input_ids") ? "input_ids" : "tokens";
  const feeds = {
    [tokens]: new ort.Tensor("int64", BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, ids.length + 2]),
    style: new ort.Tensor("float32", style, [1, STYLE_DIM]),
    speed: new ort.Tensor("float32", new Float32Array([speed]), [1]),
  };
  const out = await session.run(feeds);
  return out[session.outputNames[0]].data;
}

// A sentence's phonemes to audio. `voice` is the voice file as a Float32Array (510 × 256).
export async function speak(ort, session, phonemes, { vocab, voice, speed = 1 }) {
  const parts = [];
  for (const p of pieces(phonemes, vocab)) {
    const ids = tokenize(p, vocab);
    if (!ids.length) continue;
    const row = Math.min(ids.length, voice.length / STYLE_DIM) - 1; // the reference code's pack[len(ps) - 1]
    parts.push(await run(ort, session, ids, voice.slice(row * STYLE_DIM, (row + 1) * STYLE_DIM), speed));
  }
  const total = parts.reduce((a, p) => a + p.length, 0), audio = new Float32Array(total);
  let at = 0;
  for (const p of parts) { audio.set(p, at); at += p.length; }
  return audio;
}

export async function sha256(buffer) {
  const d = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A WAV file (16-bit mono), for the samples and for anyone who saves a clip.
export function wav(audio, rate = SAMPLE_RATE) {
  const b = new DataView(new ArrayBuffer(44 + audio.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); b.setUint32(4, 36 + audio.length * 2, true); str(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, "data"); b.setUint32(40, audio.length * 2, true);
  for (let i = 0; i < audio.length; i++) b.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(audio[i] * 32767))), true);
  return new Uint8Array(b.buffer);
}
