// The three states an answer can be in short of whole, each drawn one way wherever it's read (U2, 19 Dec): the run
// card, the report, the Data tab. A neutral outlined badge round the statement's own words; never red, which is the
// site's alone. The words are the statement's (js/statement.js) and aren't changed: this only marks where they are,
// so the text a person reads, copies or hears is the same with or without it.
//   not checked                       → .qual.q-nc    (solid outline)
//   a sample, partly read             → .qual.q-part  (dashed outline)
//   "at least" a count                → .qual.q-least (dotted outline)
// "12+" is the statement's short "at least 12" (a capped count, `at_least`); test/statebadge.test.mjs runs the
// statement's own words for each qualifier value through this, so a change of words there can't drop a badge silently.
const PATTERN = /(not checked|only a sample came back|in the sample(?: that came back)?|only partly (?:read|checked)|partly checked|at least|\b\d[\d,]*\+)/gi;
const KIND = (words) => (/^not checked$/i.test(words) ? "q-nc" : /^at least$|\+$/i.test(words) ? "q-least" : "q-part");

/** The pieces of text, with the qualifiers marked: [{ text, kind? }]. Pure, for tests. */
export function statePieces(text) {
  const out = [];
  let at = 0;
  const s = String(text ?? "");
  for (const m of s.matchAll(PATTERN)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ text: m[0], kind: KIND(m[0]) });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

/** A DocumentFragment of text with each qualifier in a <span class="qual …">. */
export function markStates(text, doc = document) {
  const frag = doc.createDocumentFragment();
  for (const p of statePieces(text)) {
    if (!p.kind) { frag.append(doc.createTextNode(p.text)); continue; }
    const span = doc.createElement("span");
    span.className = `qual ${p.kind}`;
    span.textContent = p.text;
    frag.append(span);
  }
  return frag;
}

/** Put text into node with its qualifiers marked (replaces what's there). */
export function setMarked(node, text) { node.replaceChildren(markStates(text, node.ownerDocument || document)); return node; }
