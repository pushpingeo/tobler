// The words people read (docs/words.md; Rob, 20 Dec 2026): retired words stay out of the page, help, result words
// and the MCP descriptions. What's not changed yet is in KNOWN, by file and word, with who changes it and why. The
// list only shrinks: a new retired word fails, and so does a count that's gone down without KNOWN coming down with it,
// so the list stays honest. Rob's yes (20 Dec ~09:45) covers taking entries off this list; adding one, or a new
// retired word, is his call. To see what's left:  node scripts/words-scan.mjs [file-or-word]
import assert from "node:assert/strict";
import { scan, scannedFiles, RULES, jsStrings, htmlStrings } from "../scripts/words-scan.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };

// file → { word: count } and why. Counts are what's left on 20 Dec after the settings and copy pass.
const KNOWN = {
  "js/ws/accountsync.js": { counts: { kept: 1 }, why: "a console line for developers, not the page" },
  "js/ws/chat.js": { counts: { screen: 1, "bring-in": 1 }, why: "the tool trace (How I worked this out) names tools as they are, on purpose" },
  "help/outputs.html": { counts: { screen: 1 }, why: "\"the top of the screen\": the phone's screen, not a result" },
  "help/places.html": { counts: { run: 1 }, why: "\"a red line that runs off the map\": the verb" },
};

const found = scan();

await test("the scanner reads strings, not comments, and HTML text, not markup", () => {
  const js = jsStrings(`// the analyst judges\nconst a = "Put it away"; /* kept */ const r = /the atlas/; const t = \`Opened \${x} kept\`;`);
  assert.deepEqual(js.map((s) => s.text), ["Put it away", "Opened … kept"]);
  const html = htmlStrings(`<p title="the atlas">Hello <b>kept</b></p><script>const kept = 1</script><code>the analyst</code>`);
  assert.deepEqual(html.map((s) => s.text), ["the atlas", "Hello", "kept"]);
  assert.ok(scannedFiles().includes("index.html") && scannedFiles().some((f) => f.startsWith("help/")) && scannedFiles().includes("mcp/tools.json"));
});

await test("no retired word where people read, beyond what KNOWN lists (docs/words.md)", () => {
  const over = [];
  for (const [file, rules] of Object.entries(found)) {
    for (const [word, hits] of Object.entries(rules)) {
      const allowed = KNOWN[file]?.counts?.[word] || 0;
      if (hits.length > allowed) over.push(`${file}: "${hits[0].match}" (${word}; use ${RULES[word].use}) ×${hits.length}, KNOWN ${allowed}; first at line ${hits[0].line}: …${hits[0].text.slice(0, 90)}`);
    }
  }
  assert.deepEqual(over, [], `retired words (docs/words.md):\n${over.join("\n")}`);
});

await test("KNOWN only shrinks: a count that's gone down comes off the list", () => {
  const under = [];
  for (const [file, { counts }] of Object.entries(KNOWN)) {
    for (const [word, n] of Object.entries(counts)) {
      const now = found[file]?.[word]?.length || 0;
      if (now < n) under.push(`${file}: ${word} is ${now} now, KNOWN says ${n}; lower it${now ? "" : " (or remove it)"}`);
    }
  }
  assert.deepEqual(under, [], under.join("\n"));
  for (const [file, k] of Object.entries(KNOWN)) assert.ok(k.why && Object.keys(k.counts).every((w) => RULES[w]), `${file}: a reason, and only known words`);
});

console.log(`words: ${passed} passed`);
