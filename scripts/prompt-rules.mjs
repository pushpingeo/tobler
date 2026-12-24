// The conversation prompt's rules, numbered, for the prompt ablation (claude/ablation-2026-12.md, 24 Dec 2026): which
// evaluation case fails without each one? A rule is a bullet under "How you work:" (b1, b2…) or one sentence of a
// bullet (b2.s3). Evaluation only: scripts/followups.mjs --variants= uses it; nothing the page or the Worker runs.
const HEAD = "How you work:\n", TAIL = "\n\nSkills:";
const parts = (system) => {
  const a = system.indexOf(HEAD), b = system.indexOf(TAIL);
  if (a < 0 || b < 0) throw new Error("The conversation prompt has no rule list to number.");
  return { before: system.slice(0, a + HEAD.length), bullets: system.slice(a + HEAD.length, b).split("\n").filter((l) => l.startsWith("- ")), after: system.slice(b) };
};
// Sentences end at . ? or ! (with a closing bracket or quote) before a space and a capital, a quote or a bracket.
export const sentencesOf = (bullet) => bullet.replace(/^- /, "").split(/(?<=[.?!][)"”]?)\s+(?=[A-Z"“\[(])/);
/** Every rule: [{ id: "b3", text }, { id: "b3.s1", text }…]. */
export function rulesOf(system) {
  const out = [];
  parts(system).bullets.forEach((b, i) => { out.push({ id: `b${i + 1}`, text: b.replace(/^- /, "") }); sentencesOf(b).forEach((s, j) => out.push({ id: `b${i + 1}.s${j + 1}`, text: s })); });
  return out;
}
/** The prompt without one rule ("b3", "b3.s2"), or several joined by "+". "base" or nothing: unchanged. */
export function without(system, variant) {
  if (!variant || variant === "base") return system;
  const p = parts(system);
  let bullets = p.bullets.map((b) => sentencesOf(b));
  const drops = variant.split("+").map((v) => { const m = v.match(/^b(\d+)(?:\.s(\d+))?$/); if (!m || +m[1] > bullets.length) throw new Error(`No rule ${v}.`); return [+m[1] - 1, m[2] ? +m[2] - 1 : null]; });
  for (const [i, j] of drops) { if (j == null) bullets[i] = []; else { if (bullets[i][j] == null) throw new Error(`No sentence ${j + 1} in b${i + 1}.`); bullets[i][j] = null; } }
  const kept = bullets.map((s) => s.filter((x) => x != null)).filter((s) => s.length).map((s) => `- ${s.join(" ")}`);
  return p.before + kept.join("\n") + p.after;
}
