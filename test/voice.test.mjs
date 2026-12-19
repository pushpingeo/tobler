// The briefing's voice (2 Dec night): text to sounds in code (js/g2p.js, no eSpeak), Kokoro's input and output
// (js/kokoro.js), timing from real clips (js/briefing.js timeline), and the plumbing that keeps a deploy together.
// The model itself isn't run here (93 MB, on Tobler's own copy at /hosted/voice/); the samples Action
// (scripts/voice-samples.mjs) runs it on every fixture and listens back.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createG2P, applyStress, letterRules } from "../js/g2p.js";
import * as K from "../js/kokoro.js";
import { buildBriefing, briefingLines, timeline, canBrief, MAX_SECONDS } from "../js/briefing.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(`${ROOT}${p}`, "utf8");
const dict = JSON.parse(read("data/voice/en-gb.json")), lexicon = JSON.parse(read("catalogue/lexicon.json"));
const { g2p, word } = createG2P(dict, lexicon);
const lines = briefingLines(read("skills/video-briefing/SKILL.md"));
const fixtures = readdirSync(`${ROOT}test/fixtures/runs`).filter((f) => f !== "index.json").map((f) => JSON.parse(read(`test/fixtures/runs/${f}`))).filter(canBrief);
const briefings = fixtures.flatMap((r) => ["metric", "imperial", "nautical"].map((units) => buildBriefing(r, { lines, units, country: "United Kingdom" })));
const sentences = [...new Set(briefings.flatMap((b) => b.scenes.flatMap((s) => s.sentences.map((x) => x.text))))];
// Kokoro's British phonemes (misaki GB_VOCAB, plus ɐ) and the pauses it reads.
const SPOKEN = new Set("AIQWYabdfhijklmnpstuvwzðŋɑɒɔəɛɜɡɪɹʃʊʌʒʤʧˈˌːθᵊɐ ;:,.!?—…");

test("the dictionary is misaki's British lists, pinned, Apache 2.0, and big enough to matter", () => {
  assert.equal(dict.source.repo, "hexgrad/misaki");
  assert.match(dict.source.commit, /^[0-9a-f]{40}$/);
  assert.equal(dict.source.licence, "Apache-2.0");
  assert.ok(dict.count > 150000, `${dict.count} words`);
});

test("no GPL text-to-sound anywhere: nothing loads eSpeak, phonemizer or kokoro-js", () => {
  const files = readdirSync(`${ROOT}js`, { recursive: true }).filter((f) => /\.m?js$/.test(f)).map((f) => `js/${f}`);
  for (const f of files) assert.doesNotMatch(read(f), /from\s+["'](?:phonemizer|kokoro-js|espeak)|espeak-ng\.(?:js|wasm)/i, f);
  assert.doesNotMatch(read("package.json"), /phonemizer|kokoro-js|espeak/i);
});

test("dictionary words, endings and the little words come out as Kokoro's British sounds", () => {
  assert.equal(word("site").ps, "sˈIt");
  assert.equal(word("about").ps, "əbˈWt");
  assert.equal(word("checks").ps, "ʧˈɛks"); // check + s after k
  assert.equal(word("Lochs").ps, "lˈɒks"); // the dictionary's "lˈɒkz" is fixed in the lexicon
  assert.equal(word("flags").ps, "flˈaɡz");
  assert.match(word("measured").ps, /ʒəd$/);
  assert.equal(g2p("the edge").phonemes, "ði ˈɛʤ"); // "the" before a vowel
  assert.equal(g2p("the site").phonemes, "ðə sˈIt");
  assert.equal(g2p("a desk screen").phonemes.split(" ")[0], "ɐ");
  assert.equal(g2p("close to the road").phonemes.split(" ")[0], "klˈQs"); // the adjective, not "to close"
});

test("Tobler's lexicon wins, a 'say' entry reads as words, capitals are spelt and road numbers said digit by digit", () => {
  assert.equal(word("Tobler").ps, lexicon.words.Tobler);
  assert.equal(word("Moffat").by, "lexicon");
  assert.equal(g2p("asktobler.com").phonemes, g2p("ask Tobler dot com").phonemes);
  assert.equal(word("HGV").by, "spelt");
  assert.equal(g2p("the A836").phonemes, `ði ${word("A").ps === "ɐ" ? "ˈA" : ""} ˈAt θɹˈiː sˈɪks`.replace("  ", " "));
  assert.equal(g2p("Bloco 6").phonemes, `${lexicon.words.Bloco} sˈɪks`);
  assert.deepEqual(Object.keys(lexicon.words).filter((w) => typeof lexicon.words[w] === "string" && [...lexicon.words[w]].some((c) => !SPOKEN.has(c))), [], "every lexicon entry uses Kokoro's sounds");
});

test("a word nothing knows falls to the spelling rules, stressed, and is listed so it can be added and heard", () => {
  const r = g2p("Near Quoyburray today.");
  assert.deepEqual(r.unknown, ["Quoyburray"]);
  assert.match(letterRules("Quoyburray"), /^ˈ?[^ˈ]*ˈ/u);
  assert.ok(applyStress("sIt", 2).includes("ˈ"));
  assert.equal(applyStress("sˈIt", -2), "sIt");
});

test("every sentence of every fixture briefing becomes sounds Kokoro has, with no word left to the spelling rules", () => {
  assert.ok(sentences.length > 100, `${sentences.length} sentences`);
  const unknown = new Set();
  for (const s of sentences) {
    const r = g2p(s);
    for (const c of r.phonemes) assert.ok(SPOKEN.has(c), `"${c}" in "${s}" → ${r.phonemes}`);
    assert.ok(r.phonemes.length > 0, s);
    r.unknown.forEach((u) => unknown.add(u));
  }
  assert.deepEqual([...unknown], [], "add these to catalogue/lexicon.json and hear them");
});

test("Kokoro's input: one id per sound, cut at a pause under 510, and a playable WAV", () => {
  const vocab = Object.fromEntries([..."abc ,."].map((c, i) => [c, i + 1]));
  assert.deepEqual(K.tokenize("ab?c", vocab), [1, 2, 3]);
  const long = Array.from({ length: 300 }, () => "abc,").join(" ");
  const parts = K.pieces(long, vocab);
  assert.ok(parts.length >= 2);
  for (const p of parts) assert.ok(K.tokenize(p, vocab).length <= K.MAX_TOKENS);
  assert.equal(parts.join(" ").replace(/\s+/g, " "), long.replace(/\s+/g, " "));
  // The hosted folder's shape: tokenizer.json holds the vocabulary under model.vocab; config.json doesn't.
  const big = Object.fromEntries([..."$abcdefghijklmnopqrstuvwxyzAIOQWYðŋɑɒɔəɛɜɡɪɹʃʊʌʒʤʧˈˌːθᵊ"].map((c, i) => [c, i]));
  assert.equal(K.vocabOf({ model: { vocab: big } }).a, 1);
  assert.throws(() => K.vocabOf({ model_type: "style_text_to_speech_2" }), /no vocabulary/);
  const w = K.wav(new Float32Array([0, 0.5, -0.5, 1]));
  assert.equal(String.fromCharCode(...w.slice(0, 4)), "RIFF");
  assert.equal(w.length, 44 + 8);
});

test("with the voice, a sentence lasts as long as its clip, and the first and last scenes make room for the stings", () => {
  const b = briefings[0], first = b.scenes[0].sentences[0].text;
  const est = timeline(b), real = timeline(b, { secondsOf: (t) => (t === first ? 10 : null), voiced: true });
  assert.equal(real[0].sentLen[0], 10);
  assert.equal(real[0].sentLen[1], est[0].sentLen[1]); // not made yet: still the estimate
  assert.ok(real[0].lead > est[0].lead && real.at(-1).tail > est.at(-1).tail);
});

test("the three-minute cap on real seconds: a slow voice trims more concerns, never what a thing is or where", () => {
  const r = fixtures.find((x) => x.tobler_run.flags.length >= 8);
  const words = buildBriefing(r, { lines, units: "metric", country: "United Kingdom" });
  const slow = buildBriefing(r, { lines, units: "metric", country: "United Kingdom", secondsOf: (t) => t.split(/\s+/).length / 1.6, voiced: true });
  assert.equal(slow.timed, "voice");
  assert.ok(slow.trimmed > words.trimmed, `${slow.trimmed} vs ${words.trimmed}`);
  assert.ok(slow.seconds <= MAX_SECONDS || slow.scenes.every((s) => s.sentences.every((x) => x.part !== "concern")));
  const flagsSaid = (b) => b.scenes.flatMap((s) => s.sentences.filter((x) => x.flag && x.part !== "concern").map((x) => x.flag));
  assert.deepEqual([...new Set(flagsSaid(slow))], [...new Set(flagsSaid(words))]);
});

test("a deploy loads together: the worker and Kokoro are stamped in the pages that voice, and the runtime is a pinned folder", () => {
  for (const page of ["video.html", "report.html"]) {
    const html = read(page);
    for (const f of ["voiceworker", "kokoro", "g2p", "voiceclient"]) assert.match(html, new RegExp(`"\\./js/${f}\\.js": "\\./js/${f}\\.js\\?v=`), `${page}: ${f}`);
    assert.match(html, /"data\/voice\/en-gb\.json": "data\/voice\/en-gb\.json\?v=/);
  }
  assert.match(read("js/voiceclient.js"), /vendor\/ort-1\.31\.1\//);
  assert.match(read("js/vendor/ort-1.31.1/LICENSE"), /MIT License/);
});

// ---- Faster first briefing (3 Dec): prefetch, threads, time left ----
const VC = await import("../js/voiceclient.js");
const WH = await import("../scripts/web-headers.mjs");

test("the workspace prefetches the voice only on a desktop, with the voice on and no data saver", () => {
  const base = { on: true, supported: true, coarse: false, saveData: false, voice: null, connection: "4g" };
  assert.equal(VC.prefetchPlan(base), "go");
  assert.equal(VC.prefetchPlan({ ...base, coarse: true }), "phone");
  assert.equal(VC.prefetchPlan({ ...base, saveData: true }), "saving data");
  assert.equal(VC.prefetchPlan({ ...base, connection: "slow-2g" }), "saving data");
  assert.equal(VC.prefetchPlan({ ...base, voice: "off" }), "voice off");
  assert.equal(VC.prefetchPlan({ ...base, on: false }), "off");
  assert.equal(VC.prefetchPlan({ ...base, supported: false }), "unsupported");
});

test("isolation is tobler-web's headers: the report and briefing pages, the workspace and the figures (credentialless) and the voice's own workers, nothing else", () => {
  // Since 5 Dec (B2's leftover) web/_headers isolates them; the local checks read the same file (scripts/web-headers.mjs).
  const iso = (p) => WH.headersFor(p)["Cross-Origin-Embedder-Policy"] === "require-corp" && WH.headersFor(p)["Cross-Origin-Opener-Policy"] === "same-origin";
  for (const p of ["/report", "/report.html", "/video", "/video.html"]) assert.ok(iso(p), p);
  // The workspace since 18 Dec (the briefing in a tab): credentialless, so outside files need no header of their own.
  // The map figures since 19 Dec (U8, the Figures tab): an isolated workspace can only frame pages that opt in.
  for (const p of ["/", "/index.html", "/series", "/series.html"]) assert.ok(WH.headersFor(p)["Cross-Origin-Embedder-Policy"] === "credentialless" && WH.headersFor(p)["Cross-Origin-Opener-Policy"] === "same-origin", p);
  for (const p of ["/sheet.html", "/oauth.html", "/reporting"]) assert.ok(!WH.headersFor(p)["Cross-Origin-Embedder-Policy"], p);
  for (const p of ["/js/voiceworker.js", "/js/vendor/ort-1.31.1/ort-wasm-simd-threaded.mjs"]) assert.equal(WH.headersFor(p)["Cross-Origin-Embedder-Policy"], "require-corp", p);
  for (const p of ["/js/vendor/duckdb/duckdb-browser-eh.worker.js", "/js/vendor/maplibre-gl.js", "/js/vendor/ort-1.31.1/x/ort-wasm-simd-threaded.mjs"]) assert.ok(!WH.headersFor(p)["Cross-Origin-Embedder-Policy"], p);
  assert.match(WH.headersFor("/anything")["X-Robots-Tag"], /noindex/);
  assert.match(read("js/voiceworker.js"), /self\.crossOriginIsolated \? Math\.max\(1, Math\.min\(4, m\.threads/);
});

test("coi-sw.js is gone (retired 5 Dec, deleted 14 Dec on Rob's go, R12), and no page registers a service worker", () => {
  assert.equal(existsSync(`${ROOT}coi-sw.js`), false);
  for (const f of ["report.html", "video.html", "index.html", "js/reportpage.js", "js/videopage.js", "js/workspace.js"]) assert.doesNotMatch(read(f), /isolate\.js|serviceWorker\.register|coi-sw/, f);
});

test("time left: from the measured speed, rounded as a person would say it, nothing before a measure", () => {
  assert.equal(VC.secondsLeft(["a b c"], {}), null);
  assert.equal(VC.leftWords(null), "");
  const s = VC.secondsLeft(["one two three four five six seven eight nine ten"], { speed: 2 }); // 10 words / 2.36 × 2
  assert.ok(Math.abs(s - 8.47) < 0.01, String(s));
  assert.equal(VC.leftWords(30), "under a minute left");
  assert.equal(VC.leftWords(80), "about a minute left");
  assert.equal(VC.leftWords(400), "about 7 min left");
});

test("Safari and every iOS browser get one thread; Chrome, Edge and Firefox don't", () => {
  const ua = {
    safari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
    ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1",
    chrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    firefox: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:133.0) Gecko/20100101 Firefox/133.0",
    android: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  };
  assert.ok(VC.isWebKit(ua.safari) && VC.isWebKit(ua.ios));
  for (const k of ["chrome", "edge", "firefox", "android"]) assert.ok(!VC.isWebKit(ua[k]), k);
  assert.equal(VC.START_SECONDS(), 60);
  assert.equal(VC.FIRST_CLIP_SECONDS(), 120);
});

console.log(`${passed} voice tests passed`);

