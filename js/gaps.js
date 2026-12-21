// The run card's gaps, grouped so they can be read at a glance (Rob, 18 Nov):
//   - couldn't check: a source failed, timed out or wasn't fetched (from the tools, and the analyst's own lines);
//   - no data: nothing published for this here, or the catalogue holds nothing on it;
//   - caveats: everything else (rough sources, assumptions, hindsight, scope).
// The analyst's gap lines are plain sentences, so they're sorted by wording. A line that fits none stays a caveat.

const COULDNT = /\b(not checked|unchecked|couldn['’]?t|could not|cannot be checked|can['’]?t be checked|failed|failing|fails|errors?\b|timed? ?out|time-?out|unavailable|unreachable|did ?n['’]?o?t (load|respond|answer|return)|didn['’]?t (load|respond|answer|return)|no response|not respond|refused|blocked|down\b|not fetched|wasn['’]?t fetched|not (searched|queried))/i;
const NODATA = /\b(no (data|dataset|datasets|layer|layers|coverage|source|sources|mapped|published|record|records|map|maps|information)\b|not (in|held in) the catalogue|catalogue (has|holds) (no|nothing)|nothing (published|mapped|in the catalogue)|not mapped|isn['’]?t mapped|unmapped|not available (for|in|here)|none available|no .{0,40}\b(data|layer|dataset)s? (for|in|on|here|covering)|lacks?\b|missing\b|not covered|isn['’]?t covered|outside (its|the) coverage)/i;

export function gapKind(line) {
  const s = String(line || "");
  if (COULDNT.test(s)) return "couldnt";
  if (NODATA.test(s)) return "nodata";
  return "caveat";
}

// The analyst cites evidence by id (E25) in its gap lines, as its prompt asks for flags. Those ids are the run's own
// bookkeeping and mean nothing to a reader (Rob's phone session, 6 Dec: "Permitted industrial sites (E25, E28)…",
// "Existing wind turbines (E104–E106)…"), so they're dropped when a gap is shown. The record keeps the line as written.
// Only a bracket that holds nothing but ids is dropped: an id in running text, or beside other words, could be a real
// name (the E45 is a European road), so it stays.
const ID = String.raw`E\d+(?:\s*[–—-]\s*E?\d+)?`;
const ID_ONLY = new RegExp(String.raw`^\s*(?:(?:evidence|ids?)\s+)?${ID}(?:\s*(?:,|;|&|and)\s*${ID})*\s*$`, "i");
export const gapWords = (line) => String(line ?? "").replace(/\s*\(([^()]*)\)/g, (all, inner) => (ID_ONLY.test(inner) ? "" : all));

const STOP = new Set(["with", "from", "that", "this", "their", "there", "these", "other", "some", "near", "site"]);
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Sources the tools couldn't check always go first under "couldn't check": the tools' record decides what wasn't
// checked, never the analyst's wording (the query, 8 Dec; fault 78: a line such as "Natural England's SSSI data showed
// nothing nearby" used to hide the tool's "not checked" for that dataset). An analyst's own "couldn't check" line that
// names one of those datasets is the same fact twice, so it's dropped; any other line naming it stays, under its own
// kind, so a contradiction shows rather than hides.
// also: lines that go first under "couldn't check" (the topics nothing checks yet, from js/checks.js noCheckGap).
export function groupGaps(dataGaps = [], checked = [], also = [], notCheckedLabels = []) {
  const extraAlso = also.filter(Boolean);
  const out = { couldnt: [...extraAlso], nodata: [], caveat: [], beyond_checks: extraAlso.length };
  const lines = dataGaps.map(gapWords).filter((g) => g.trim());
  const names = notCheckedLabels.map(norm).filter((n) => n.length >= 8);
  const toolText = [];
  for (const c of checked.filter((x) => x.result === "not checked")) {
    const name = norm(c.dataset);
    const head = name.split(" ").slice(0, 3).join(" ");
    if (name) names.push(name, ...(head.length >= 8 ? [head] : []));
    toolText.push(norm(`${c.dataset} ${c.why || ""}`));
    // First sentence of the reason (not cut at "e.g."); the publisher only when the title doesn't already carry one.
    const why = c.why ? String(c.why).split(/(?<=\w{2}\.)\s+(?=[A-Z])/)[0] : "";
    const pub = c.publisher && !/\(/.test(c.dataset) ? ` (${c.publisher})` : "";
    out.couldnt.push(`${c.dataset}${pub}${why ? `: ${why.length > 160 ? `${why.slice(0, 159).trim()}…` : why}` : ""}`);
  }
  // An analyst's "X not checked" line whose X the tools' own line already names (in its title or its reason) is the
  // same gap twice (U14, 19 Dec: Granary listed peat and Local Landscape Areas twice, so the card said 8 not checked
  // beside the Checks line's 6).
  const subject = (g) => { const m = norm(g).match(/^(.{8,}?) (?:were |was |is |are )?not checked\b/); return m ? m[1] : null; };
  // Or every word of X (stemmed, so "bodies" meets "body") is in one tool line: "Water bodies and watercourses not
  // checked" beside the tools' "water body" and "watercourse" lines. All words in one line, so a gap no check covers
  // (Key Biodiversity Areas, protected species) isn't hidden by a stray word elsewhere.
  const stem = (w) => w.replace(/ies$/, "y").replace(/(?<!s)s$/, "");
  const words = (t) => t.split(" ").filter((w) => w.length >= 4 && !STOP.has(w)).map(stem);
  const toolWords = toolText.map((t) => new Set(t.split(" ").map(stem)));
  const oneLine = (part) => { const ws = words(part); return ws.length > 0 && toolWords.some((t) => ws.every((w) => t.has(w))); };
  // "A and B" names two things: each must be one tool line's.
  const sameWords = (sub) => sub.split(/ and /).every(oneLine);
  for (const g of lines) {
    const kind = gapKind(g);
    const sub = kind === "couldnt" ? subject(g) : null;
    if (kind === "couldnt" && (names.some((n) => norm(g).includes(n)) || (sub && (toolText.some((t) => t.includes(sub)) || sameWords(sub))))) continue;
    out[kind].push(g);
    if (kind === "couldnt") out.beyond_checks++;
  }
  return out;
}

// Worded as the work left to do (Rob, 22 Nov): these are what a consultant still has to check.
export const GAP_GROUPS = [
  ["couldnt", "Not checked: check these yourself"],
  ["nodata", "No data here: may need a site visit or a local source"],
  ["caveat", "Assumptions and caveats"],
];

// "What still needs checking: 2 not checked, 3 no data, 1 caveat" ("not checked" since 2 Dec: the product's own words,
// and what the folded title at the foot of the card has to say).
export function gapSummary(groups, { checksNotChecked = null } = {}) {
  // A run whose gaps are counted in its own units (a developable area counts deductions: js/report.js gapsOf).
  if (groups.bits) return groups.bits.length ? `What still needs checking: ${groups.bits.join(", ")}` : "What still needs checking: nothing flagged";
  const bits = [];
  // Counted as the Checks line counts (U14, Rob 19 Dec: the two numbers must agree): checks not checked, then the gaps
  // no check covers (topics with no check yet, and what the analyst named beyond the checks), each said for what it is.
  if (checksNotChecked != null) {
    if (checksNotChecked) bits.push(`${checksNotChecked} check${checksNotChecked === 1 ? "" : "s"} not checked`);
    if (groups.beyond_checks) bits.push(`${groups.beyond_checks} more that no check covers`);
  } else if (groups.couldnt.length) bits.push(`${groups.couldnt.length} not checked`);
  if (groups.nodata.length) bits.push(`${groups.nodata.length} no data`);
  if (groups.caveat.length) bits.push(`${groups.caveat.length} caveat${groups.caveat.length === 1 ? "" : "s"}`);
  return bits.length ? `What still needs checking: ${bits.join(", ")}` : "What still needs checking: nothing flagged";
}
