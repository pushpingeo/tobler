// The words people read (docs/words.md; Rob, 20 Dec 2026): retired words stay out of the page, help, result words
// and the MCP descriptions. What's not changed yet is in KNOWN, by file and word, with who changes it and why. The
// list only shrinks: a new retired word fails, and so does a count that's gone down without KNOWN coming down with it,
// so the list stays honest. Rob's yes (20 Dec ~09:45) covers taking entries off this list; adding one, or a new
// retired word, is his call. To see what's left:  node scripts/words-scan.mjs [file-or-word]
import assert from "node:assert/strict";
import { scan, scannedFiles, RULES, jsStrings, htmlStrings } from "../scripts/words-scan.mjs";

let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log(`ok ${name}`); };

const RESULT = "main: result words and outputs (report, figures, briefing pages), with the counting words, through js/statement.js";
const HELP = "help pass: the page read against docs/words.md and rewritten (any chat), then docs/words.md added to its watch";
// file → { word: count } and why. Counts are what's left on 20 Dec after the settings and copy pass.
const KNOWN = {
  "report.html": { counts: { run: 3 }, why: RESULT },
  "series.html": { counts: { run: 3 }, why: RESULT },
  "video.html": { counts: { run: 4 }, why: RESULT },
  "js/reportpage.js": { counts: { run: 5, kept: 3, screen: 6, analyst: 4, "in-code": 2, judge: 2 }, why: RESULT },
  "js/seriespage.js": { counts: { run: 5, screen: 1 }, why: RESULT },
  "js/videopage.js": { counts: { run: 4, screen: 2, kept: 2, "in-code": 1 }, why: RESULT },
  "js/briefing.js": { counts: { run: 1 }, why: RESULT },
  "js/runreply.js": { counts: { analyst: 2, "bring-in": 1, screen: 2 }, why: RESULT },
  "mcp/tools.json": { counts: { kept: 8, "in-code": 9, atlas: 2, run: 5, screen: 5, "must-check": 1 }, why: "main: words other AIs read (tool names stay)" },
  "js/ws/accountsync.js": { counts: { kept: 1 }, why: "a console line for developers, not the page" },
  "js/ws/chat.js": { counts: { screen: 1, "bring-in": 1 }, why: "the tool trace (How I worked this out) names tools as they are, on purpose" },
  "js/ws/workingset.js": { counts: { kept: 2 }, why: "words to the model (the also-kept line), not the page; with main's prompt change" },
  "js/modellimit.js": { counts: { run: 1 }, why: "words to the model over MCP (what still works), with main's prompt change" },
  "help/checks.html": { counts: { screen: 1 }, why: HELP },
  "help/concepts.html": { counts: { analyst: 1, judge: 2, "bring-in": 2, kept: 1, screen: 2, run: 3 }, why: HELP },
  "help/constraints-screen.html": { counts: { screen: 6, "in-code": 3, run: 7, "must-check": 2, analyst: 6, judge: 4, kept: 1 }, why: HELP },
  "help/contamination.html": { counts: { run: 2, screen: 1 }, why: HELP },
  "help/countries.html": { counts: { screen: 4, run: 3, "must-check": 1 }, why: HELP },
  "help/developable-area.html": { counts: { run: 1 }, why: HELP },
  "help/flags.html": { counts: { screen: 4, atlas: 1, run: 1, "must-check": 4, "in-code": 1, judge: 1 }, why: HELP },
  "help/geodesy.html": { counts: { screen: 2, "in-code": 1, run: 4, "must-check": 1 }, why: HELP },
  "help/gis.html": { counts: { kept: 1, "in-code": 3, run: 13, screen: 3, "bring-in": 3 }, why: HELP },
  "help/index.html": { counts: { screen: 3, kept: 1, run: 3 }, why: HELP },
  "help/mcp.html": { counts: { screen: 7, analyst: 3, judge: 1, kept: 1, run: 1 }, why: HELP },
  "help/method.html": { counts: { "in-code": 2, run: 9, "bring-in": 1, kept: 3, atlas: 6, screen: 3, analyst: 1 }, why: HELP },
  "help/outputs.html": { counts: { screen: 10, run: 11, "in-code": 3, kept: 2 }, why: HELP },
  "help/places.html": { counts: { "in-code": 4, analyst: 2, screen: 3, kept: 3, run: 1, preview: 1 }, why: HELP },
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
