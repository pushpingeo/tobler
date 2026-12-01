// The words of a dictation, from the browser's results (js/speechtext.js).
import assert from "node:assert/strict";
import { speechText, withSpeech, speechProblem } from "../js/speechtext.js";

let n = 0;
const ok = (what, fn) => { fn(); n++; console.log(`ok ${what}`); };

ok("a desktop session: finished sentences, then the one being spoken", () => {
  assert.equal(speechText([{ text: "Screen this site", final: true }, { text: " for a wind farm", final: false }]), "Screen this site for a wind farm");
  assert.equal(speechText([{ text: "Screen this site.", final: true }, { text: "Look out to five kilometres", final: true }]), "Screen this site. Look out to five kilometres");
});
ok("Android repeats the phrase so far in every result: said once, not three times", () => {
  assert.equal(speechText([{ text: "screen", final: true }, { text: "screen this", final: true }, { text: "screen this site", final: true }]), "screen this site");
  assert.equal(speechText([{ text: "Screen", final: true }, { text: "screen this", final: true }, { text: "a second sentence", final: false }]), "screen this a second sentence");
});
ok("empty results and stray spaces don't leave gaps", () => {
  assert.equal(speechText([{ text: "", final: true }, { text: "  hello   there ", final: true }, { text: " ", final: false }]), "hello there");
  assert.equal(speechText([]), "");
});
ok("the words go after what was already typed, with one space", () => {
  assert.equal(withSpeech("Screen Area 1 ", [{ text: "as a solar farm", final: true }]), "Screen Area 1 as a solar farm");
  assert.equal(withSpeech("", [{ text: "hello", final: false }]), "hello");
  assert.equal(withSpeech("Typed already", []), "Typed already");
});
ok("problems are said plainly; stopping on purpose says nothing", () => {
  assert.equal(speechProblem("aborted"), "");
  assert.match(speechProblem("no-speech"), /didn't hear anything/);
  assert.match(speechProblem("not-allowed"), /blocked/);
  assert.match(speechProblem("network"), /browser's speech service/);
});
console.log(`${n} speech text tests passed`);
