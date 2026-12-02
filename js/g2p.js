// Text to sounds for the briefing's voice (G2P, grapheme to phoneme). Kokoro doesn't read text: it speaks phonemes,
// in its own set (misaki's, documented in hexgrad/misaki EN_PHONES.md). This turns a briefing sentence into that
// string, in British English, with no eSpeak and no GPL code (Rob, 2 Dec night).
//
// Where a word's sounds come from, in order:
//   1. Tobler's lexicon (catalogue/lexicon.json): names the dictionary lacks or gets wrong, each checked by ear.
//   2. The dictionary (data/voice/en-gb.json, built from misaki's British gold and silver lists, Apache 2.0).
//   3. The dictionary with an ending taken off (-s, -'s, -ed, -ing), by misaki's own rules.
//   4. A compound split into dictionary words (OpenStreetMap = open street map).
//   5. Spelling rules (letterRules below): a rough guess, first syllable stressed. Every word that gets here is
//      listed in `unknown`, so it can be added to the lexicon and heard.
// Abbreviations in capitals are spelt out; digits are said as numbers (js/units.js sayNumber). No DOM, so the page,
// the voice worker, the tests and the sample Action share it.
//
// Ported in part from misaki's en.py (Apache 2.0, hexgrad): apply_stress, the -s/-ed/-ing endings, the special
// cases for a, an, the, to and in. misaki uses spaCy for parts of speech; a briefing is written by code, so its few
// homographs are settled here by rule (HOMOGRAPHS) and the rest take the dictionary's default.
import { sayNumber } from "./units.js";

const PRIMARY = "ˈ", SECONDARY = "ˌ", STRESSES = PRIMARY + SECONDARY;
const VOWELS = new Set("AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ");
const CONSONANTS = new Set("bdfhjklmnpstvwzðŋɡɹɾʃʒʤʧθ");
export const PUNCTS = ";:,.!?—…";

// misaki's apply_stress: -2 drops all stress, -1 (or 0 with a primary) demotes it, 0.5–1 adds a secondary where
// there's none, 2 adds a primary.
export function applyStress(ps, stress) {
  if (stress == null || !ps) return ps;
  const restress = (p) => {
    // Move each stress mark to just before the vowel it governs.
    let out = "", held = "";
    for (const c of p) {
      if (STRESSES.includes(c)) { held += c; continue; }
      if (held && VOWELS.has(c)) { out += held; held = ""; }
      out += c;
    }
    return out + held;
  };
  const has = (c) => ps.includes(c), anyVowel = [...ps].some((c) => VOWELS.has(c));
  if (stress < -1) return ps.replaceAll(PRIMARY, "").replaceAll(SECONDARY, "");
  if (stress === -1 || ((stress === 0 || stress === -0.5) && has(PRIMARY))) return ps.replaceAll(SECONDARY, "").replaceAll(PRIMARY, SECONDARY);
  if ([0, 0.5, 1].includes(stress) && !has(PRIMARY) && !has(SECONDARY)) return anyVowel ? restress(SECONDARY + ps) : ps;
  if (stress >= 1 && !has(PRIMARY) && has(SECONDARY)) return ps.replaceAll(SECONDARY, PRIMARY);
  if (stress > 1 && !has(PRIMARY) && !has(SECONDARY)) return anyVowel ? restress(PRIMARY + ps) : ps;
  return ps;
}

// misaki's endings, British.
const addS = (stem) => (!stem ? null : /[ptkfθ]$/.test(stem) ? `${stem}s` : /[szʃʒʧʤ]$/.test(stem) ? `${stem}ɪz` : `${stem}z`);
const addEd = (stem) => (!stem ? null : /[pkfθʃsʧ]$/.test(stem) ? `${stem}t` : /d$/.test(stem) ? `${stem}ɪd` : /t$/.test(stem) ? `${stem}ɪd` : `${stem}d`);
const addIng = (stem) => (!stem || /[əː]$/.test(stem) ? null : `${stem}ɪŋ`);

// Homographs a briefing can say, settled by the next word. Anything else takes the dictionary's DEFAULT.
const HOMOGRAPHS = {
  close: (next) => (next === "to" || next === "by" ? "ADJ" : "DEFAULT"),
  live: () => "ADJ",
  read: () => "DEFAULT",
};

// Spelling rules for a word nothing else knows: [letters, sounds], tried longest first at each position, with a
// few contexts written as regular expressions on what follows. Rough on purpose; the lexicon is the real fix.
const RULES = [
  ["tion", "ʃən"], ["sion", "ʒən"], ["ough", "ɒf"], ["augh", "ɔː"], ["eigh", "A"], ["igh", "I"], ["tch", "ʧ"], ["dge", "ʤ"],
  ["sch", "sk"], ["chr", "kɹ"], ["ch", "ʧ"], ["sh", "ʃ"], ["th", "θ"], ["ph", "f"], ["wh", "w"], ["gh", ""], ["ck", "k"], ["ng", "ŋ"],
  ["qu", "kw"], ["wr", "ɹ"], ["kn", "n"], ["mb$", "m"], ["ll", "l"], ["ss", "s"], ["ff", "f"], ["tt", "t"], ["pp", "p"], ["bb", "b"], ["dd", "d"],
  ["gg", "ɡ"], ["mm", "m"], ["nn", "n"], ["rr", "ɹ"], ["zz", "z"], ["cc", "k"],
  ["ee", "iː"], ["ea", "iː"], ["oo", "uː"], ["ou", "W"], ["ow$", "Q"], ["ow", "W"], ["oa", "Q"], ["oi", "Y"], ["oy", "Y"], ["ai", "A"], ["ay", "A"],
  ["au", "ɔː"], ["aw", "ɔː"], ["ei", "A"], ["ey$", "i"], ["ie$", "i"], ["ie", "iː"], ["eu", "juː"], ["ew", "juː"], ["ui", "uː"],
  ["ar", "ɑː"], ["or", "ɔː"], ["er$", "ə"], ["er", "ɜː"], ["ir", "ɜː"], ["ur", "ɜː"],
  ["c(?=[eiy])", "s"], ["c", "k"], ["g(?=[eiy])", "ʤ"], ["g", "ɡ"], ["x", "ks"], ["j", "ʤ"], ["y(?=[aeiou])", "j"], ["y$", "i"], ["y", "ɪ"], ["r", "ɹ"],
  ["e$", ""], ["a(?=[bcdfgklmnpstvz]e$)", "A"], ["i(?=[bcdfgklmnpstvz]e$)", "I"], ["o(?=[bcdfgklmnpstvz]e$)", "Q"], ["u(?=[bcdfgklmnpstvz]e$)", "juː"],
  ["a", "a"], ["e", "ɛ"], ["i", "ɪ"], ["o", "ɒ"], ["u", "ʌ"],
  ["b", "b"], ["d", "d"], ["f", "f"], ["h", "h"], ["k", "k"], ["l", "l"], ["m", "m"], ["n", "n"], ["p", "p"], ["s", "s"], ["t", "t"], ["v", "v"], ["w", "w"], ["z", "z"],
].map(([pat, ps]) => [new RegExp(`^${pat}`), ps]);
export function letterRules(word) {
  let w = word.toLowerCase().replace(/[^a-z]/g, ""), out = "";
  while (w) {
    const rule = RULES.find(([re]) => re.test(w));
    if (!rule) { w = w.slice(1); continue; }
    const m = w.match(rule[0])[0];
    out += rule[1]; w = w.slice(m.length || 1);
  }
  // The first vowel takes the stress; an unstressed final -ɛ, -a or -ʌ becomes a schwa.
  out = out.replace(/(ɛ|ʌ|a)(?=[^AIOQWYaiuæɑɒɔəɛɜɪʊʌ]*$)/, (v, _x, i) => (i > 0 ? "ə" : v));
  return applyStress(out, 2);
}

const SPELL = "\u0001"; // marks letters to be spelt out, inside g2p
// The names of the letters, for capitals that are spelt out (HGV, SP, A836).
const LETTERS = { A: "ˈA", B: "bˈiː", C: "sˈiː", D: "dˈiː", E: "ˈiː", F: "ˈɛf", G: "ʤˈiː", H: "ˈAʧ", I: "ˈI", J: "ʤˈA", K: "kˈA", L: "ˈɛl", M: "ˈɛm",
  N: "ˈɛn", O: "ˈQ", P: "pˈiː", Q: "kjˈuː", R: "ˈɑː", S: "ˈɛs", T: "tˈiː", U: "jˈuː", V: "vˈiː", W: "dˈʌbəljuː", X: "ˈɛks", Y: "wˈI", Z: "zˈɛd" };
const spell = (s) => [...s.toUpperCase()].map((c) => LETTERS[c] || "").filter(Boolean).map((p, i, a) => (i < a.length - 1 ? applyStress(p, -1) : p)).join(" ");

// The dictionary and the lexicon, joined once. `dict` is data/voice/en-gb.json; `lexicon` is catalogue/lexicon.json.
// A lexicon entry is { "word": "phonemes" } or { "word": { "say": "other words" } } for a name that reads as words.
export function createG2P(dict, lexicon = {}) {
  const words = dict?.words || dict || {};
  const lex = Object.fromEntries(Object.entries(lexicon.words || lexicon).filter(([k]) => !k.startsWith("_")));
  const lexLower = Object.fromEntries(Object.entries(lex).map(([k, v]) => [k.toLowerCase(), v]));
  const raw = (w) => words[w] ?? (w.length > 1 ? (w === w.toLowerCase() ? words[w[0].toUpperCase() + w.slice(1)] : w === w[0].toUpperCase() + w.slice(1).toLowerCase() ? words[w.toLowerCase()] : undefined) : undefined);
  const known = (w) => raw(w) != null;
  const pick = (v, tag) => (v == null ? null : typeof v === "string" ? v : v[tag] ?? v.DEFAULT);

  function lookup(w, next) {
    const v = raw(w);
    if (v == null) return null;
    const lower = w.toLowerCase();
    return pick(v, HOMOGRAPHS[lower] ? HOMOGRAPHS[lower](next) : "DEFAULT");
  }
  function stemmed(w) {
    const lw = w.toLowerCase();
    if (/'s$/.test(lw) && known(w.slice(0, -2))) return addS(lookup(w.slice(0, -2)));
    if (/s'$/.test(lw) && known(w.slice(0, -1))) return lookup(w.slice(0, -1));
    if (lw.length >= 3 && lw.endsWith("s") && !lw.endsWith("ss") && known(w.slice(0, -1))) return addS(lookup(w.slice(0, -1)));
    if (lw.length > 4 && lw.endsWith("es") && !lw.endsWith("ies") && known(w.slice(0, -2))) return addS(lookup(w.slice(0, -2)));
    if (lw.length > 4 && lw.endsWith("ies") && known(`${w.slice(0, -3)}y`)) return addS(lookup(`${w.slice(0, -3)}y`));
    if (lw.length >= 4 && lw.endsWith("d") && !lw.endsWith("dd") && known(w.slice(0, -1))) return addEd(lookup(w.slice(0, -1)));
    if (lw.length > 4 && lw.endsWith("ed") && !lw.endsWith("eed") && known(w.slice(0, -2))) return addEd(lookup(w.slice(0, -2)));
    if (lw.length >= 5 && lw.endsWith("ing")) {
      if (lw.length > 5 && known(w.slice(0, -3))) return addIng(applyStress(lookup(w.slice(0, -3)), 0.5));
      if (known(`${w.slice(0, -3)}e`)) return addIng(applyStress(lookup(`${w.slice(0, -3)}e`), 0.5));
      if (/([bcdgklmnprstvxz])\1ing$/.test(lw) && known(w.slice(0, -4))) return addIng(applyStress(lookup(w.slice(0, -4)), 0.5));
    }
    return null;
  }
  // A compound of two or three dictionary words, each of three letters or more; the first keeps its stress.
  function compound(w) {
    const lw = w.toLowerCase();
    const parts = (s, depth) => {
      if (!s) return [];
      if (depth > 3) return null;
      for (let i = s.length; i >= 3; i--) {
        const head = s.slice(0, i);
        if (!known(head) || (s.length - i > 0 && s.length - i < 3)) continue;
        const rest = parts(s.slice(i), depth + 1);
        if (rest) return [head, ...rest];
      }
      return null;
    };
    const p = lw.length >= 6 ? parts(lw, 1) : null;
    if (!p || p.length < 2) return null;
    return p.map((x, i) => applyStress(lookup(x), i ? -1 : null)).join("");
  }

  // Whether the next word starts with a vowel sound ("the edge", "the A road", "the hour"), from its own sounds.
  function vowelNext(next) {
    if (!next) return false;
    if (next.startsWith(SPELL)) return /^[AEFHILMNORSX]/.test(next.slice(1));
    if (/^\d/.test(next)) return /^(8|11|18|80)/.test(next);
    const r = /\p{L}/u.test(next) && !/^(the|to|a|an)$/i.test(next) ? word(next) : null;
    const first = r?.ps ? [...r.ps].find((c) => !STRESSES.includes(c)) : null;
    return first ? VOWELS.has(first) : /^[aeiou]/i.test(next);
  }
  // One word (letters and apostrophes, maybe capitals) to sounds, and how it was found.
  function word(w, next) {
    const l = lex[w] ?? lexLower[w.toLowerCase()];
    if (l != null) return typeof l === "string" ? { ps: l, by: "lexicon" } : { say: l.say, by: "lexicon" };
    const lw = w.toLowerCase();
    if (lw === "a") return { ps: "ɐ", by: "rule" };
    if (lw === "an") return { ps: "ɐn", by: "rule" };
    if (lw === "the") return { ps: vowelNext(next) ? "ði" : "ðə", by: "rule" };
    if (lw === "to") return { ps: vowelNext(next) ? "tʊ" : "tə", by: "rule" };
    if (lw === "in") return { ps: "ɪn", by: "rule" };
    // Capitals of two to four letters that aren't a word: an abbreviation, spelt out.
    if (/^[A-Z]{2,4}$/.test(w) && !known(lw)) return { ps: spell(w), by: "spelt" };
    let ps = lookup(w, next);
    if (ps != null) return { ps: w !== lw && w === w.toUpperCase() ? ps : w !== lw ? applyStress(ps, 0.5) : ps, by: "dictionary" };
    ps = stemmed(w);
    if (ps != null) return { ps, by: "dictionary" };
    ps = compound(w);
    if (ps != null) return { ps, by: "compound" };
    return { ps: letterRules(w), by: "rules" };
  }

  // A sentence to one phoneme string; `unknown` lists the words that fell to the spelling rules.
  function g2p(text) {
    const unknown = [], out = [];
    const src = String(text ?? "")
      .replace(/[‘’]/g, "'").replace(/[“”"]/g, "")
      .replace(/\s*[–-]\s+|\s+[–-]\s*/g, ", ") // a dash between words is a pause
      .replace(/(\p{L})–(\p{L})/gu, "$1 $2") // an en dash inside a name joins two names
      .replace(/\.(?=com\b|org\b|io\b|co\b|uk\b|ai\b)/gi, " dot ");
    const tokens = src.match(/\b[A-Z]{1,3}\d+\b|\p{L}+(?:'\p{L}+)*'?|\d+(?:[.,]\d+)*|[;:,.!?…—]|\S/gu) || [];
    const flat = [];
    for (const t of tokens) {
      // A code such as A836 or B7076: the letters spelt, the digits one by one ("the A eight three six").
      const code = t.match(/^([A-Z]{1,3})(\d+)$/);
      if (code) { flat.push(SPELL + code[1]); for (const d of code[2]) flat.push(d); } else flat.push(t);
    }
    for (let i = 0; i < flat.length; i++) {
      const t = flat[i], next = flat.slice(i + 1).find((x) => /\p{L}|\d/u.test(x));
      if (PUNCTS.includes(t)) { if (out.length) out[out.length - 1] += t; else out.push(t); continue; }
      if (t.startsWith(SPELL)) { out.push(spell(t.slice(1))); continue; }
      if (/^\d/.test(t)) {
        const said = sayNumber(t);
        if (said) out.push(g2p(said.replace(/-/g, " ")).phonemes);
        continue;
      }
      if (!/\p{L}/u.test(t)) continue;
      const hyphenated = t.split(/(?<=\p{L})-(?=\p{L})/u);
      for (const part of hyphenated) {
        const r = word(part.normalize("NFKC"), next);
        if (r.say != null) { out.push(g2p(r.say).phonemes); continue; }
        if (r.by === "rules") unknown.push(part);
        if (r.ps) out.push(r.ps);
      }
    }
    return { phonemes: out.join(" ").replace(/\s+([;:,.!?…—])/g, "$1").trim(), unknown };
  }
  return { g2p, word };
}
