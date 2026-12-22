// Shorten text a person reads without cutting a word in half. Whole when it fits; otherwise it ends at a word, with "…".
// Reasons a check wasn't run ("ask SEPA, and Scottish Water for public supplies") were cut at 160 characters in a
// share link and 200 in the record, so a printed report said "Scottish Water for pub" (22 Dec, the cold read of a real
// report). Nothing here decides an answer.
export const WHY_MAX = 400; // the longest reason in catalogue/config/ is about 250 characters
export function clipWords(t, n = WHY_MAX) {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  const at = s[n - 1] === " " ? cut.length : cut.lastIndexOf(" "); // the cut may already fall between words
  return `${(at > 0 ? cut.slice(0, at) : cut).replace(/[\s,;:.(]+$/, "")}…`;
}
