// A markdown table in the analyst's reply ("| Name | Status |" then "|---|---|"), read into rows so the chat can draw
// a real table (8 Dec: 15 wind farms came out as raw pipes). Pure: no DOM, so it's tested in Node.

const row = (line) => {
  let t = line.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|") && !t.endsWith("\\|")) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
};
const isRow = (line) => /^\s*\|.*\|\s*$/.test(line);
const isRule = (line) => isRow(line) && row(line).every((c) => /^:?-{2,}:?$/.test(c));

// Where a table starts in a block's lines: its header row, followed by the rule. -1 if none.
export function tableStart(lines) {
  for (let i = 0; i + 1 < lines.length; i++) if (isRow(lines[i]) && isRule(lines[i + 1])) return i;
  return -1;
}

// lines from a table's header onwards. Returns { head, align, body, rest }: rest is any lines after the table.
export function readTable(lines) {
  const head = row(lines[0]);
  const align = row(lines[1]).map((c) => (c.endsWith(":") ? (c.startsWith(":") ? "center" : "right") : "left"));
  let end = 2;
  while (end < lines.length && isRow(lines[end])) end++;
  const body = lines.slice(2, end).map((l) => {
    const cells = row(l);
    return head.map((_, i) => cells[i] ?? "");
  });
  // A column of figures ("3.8 km", "12", "40%") reads right-aligned even when the rule didn't say so.
  const figure = /^[~≈<>]?\s?-?[\d.,]+\s?(km|m|mi|ft|ha|km²|m²|%|MW)?$/;
  head.forEach((_, i) => {
    if (align[i] === "left" && body.length && body.every((r) => figure.test(r[i]) || r[i] === "")) align[i] = "right";
  });
  return { head, align, body, rest: lines.slice(end) };
}
