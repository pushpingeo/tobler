// The words of a speech recognition session, from the browser's list of results (Rob, 1 Dec: dictated words came
// out jumbled). No DOM, so it can be tested.
//
// Each result is { text, final }. On a desktop the list is a run of sentences: finished ones, then the one being
// spoken, and the words are those joined. Chrome on Android instead repeats itself: each new result is the whole
// phrase so far ("screen", "screen this", "screen this site"), all marked final, and joining them says everything
// several times over. A result that only repeats the start of the next one is dropped.
const norm = (t) => String(t || "").replace(/\s+/g, " ").trim().toLowerCase();

export function speechText(results = []) {
  const kept = [];
  results.forEach((r, i) => {
    const text = String(r?.text || "");
    if (!norm(text)) return;
    const next = results[i + 1];
    if (next && norm(next.text).startsWith(norm(text))) return; // the next one says this and more
    kept.push(text.trim());
  });
  return kept.join(" ").replace(/\s+/g, " ").trim();
}

// What was in the message box before speaking, then the words, with one space between.
export function withSpeech(base, results) {
  const words = speechText(results);
  const before = String(base || "").replace(/\s+$/, "");
  return before && words ? `${before} ${words}` : before || words;
}

// What to tell the person when the recogniser stops with an error. Empty: nothing worth saying.
export function speechProblem(error) {
  switch (error) {
    case "aborted": return "";
    case "no-speech": return "I didn't hear anything. Tap the microphone and try again, or type.";
    case "not-allowed": case "service-not-allowed": return "Microphone access was blocked. You can type instead.";
    case "audio-capture": return "No microphone was found. You can type instead.";
    case "network": return "Speech needs a connection to the browser's speech service, and it didn't answer. You can type instead.";
    default: return `Speech stopped (${error}). You can type instead.`;
  }
}
