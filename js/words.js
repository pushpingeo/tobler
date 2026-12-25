// Small words for lists, in one place (25 Dec 2026: fourteen copies before).
// ["a", "b", "c"] → "a, b and c"; one item is itself; none is "".
export const andList = (xs, and = "and") => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${and} ${xs.at(-1)}`);
