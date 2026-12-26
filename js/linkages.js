// Which records open a contaminant linkage in a desk study, and how it's rated: settled in code from the record (F119;
// Rob's choices by card, 23 Dec 2026), because the same records gave different answers from run to run. The AI review writes
// each opened linkage up (the pathway, the receptor, why it matters, what to do) and never drops one. Its doubt about one is kept in
// the record and not shown (Rob, 23 Dec): it doubted most for what's true of any record.
// The numbers and what counts as strong are the profile's (skills_offered → linkage_rule); nothing is asked of a model here.
//
// How it goes: a source record has a strength (its own concern rating where the source gives one, else its check's) and a
// distance. A strong one opens a linkage if it could lie within open_km, its position's accuracy allowed for; a medium one if
// it's within open_km as measured; a weak one never does alone. Records of one kind are one linkage. A strong source on the
// site or within next_to_km of it makes a likely one. An area the site lies in (a coal mining zone) is medium.
import { isOnSite } from "./relation.js";
import { withinReach } from "./reach.js";
import { kmMetric } from "./units.js";
import { kindWords } from "./kindwords.js";
import { topicOf } from "./findings.js";

const RANK = { high: 0, medium: 1, low: 2 };
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
const upTo = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);

// checks: the run's check results after tracing; rows: evidence properties by fid; searchArea: the outline wasn't found,
// so nothing is known to be on or next to the site and nothing is likely.
// Returns { opened: [{ id: "S1", kind, check, topic, rating, strength, confidence, members, further }], more, others }.
export function openLinkages({ study, checks = [], rows = new Map(), searchArea = false }) {
  const rule = study?.linkage_rule;
  if (!rule) return null;
  const sources = new Set(study.groups.find((g) => g.id === "sources")?.checks || []);
  const kinds = new Map();
  const add = (key, base, m) => { const k = kinds.get(key) || { ...base, members: [], further: [] }; if (m.fid && ![...k.members, ...k.further].some((x) => x.fid)) Object.assign(k, base); (m.opens ? k.members : k.further).push(m); kinds.set(key, k); };
  for (const c of checks) {
    if (!sources.has(c.id) || c.state !== "found") continue;
    const byCheck = rule.strength?.[c.id] || "medium";
    if (c.answer === "inside") {
      if (c.inside !== false) add(rule.joins?.[c.id] || c.id, { kind: kindOfCheck(c), check: c.id, topic: c.topic }, { check: c.id, name: c.label, strength: byCheck, km: 0, area: true, opens: byCheck !== "low" });
      continue;
    }
    for (const f of c.features || []) {
      const p = rows.get(f.fid) || {}, d = p.details || {};
      const raw = (rule.kind_fields || []).map((k) => d[k]).find((v) => v) || f.detail || "";
      const first = String(raw).split(";")[0].trim(), word = /^(permit|registration|licen[cs]e)$/i.test(first) ? "" : first; // SEPA's level of permit isn't a kind
      const strong = (rule.strong_kinds?.[c.id] || []).some((w) => word.toLowerCase().includes(w));
      const own = String(d[rule.strength_field] || "").toLowerCase();
      const strength = strong ? "high" : own in RANK ? own : byCheck;
      const accuracy = Number(d.accuracy_m ?? p.precision_m) / 1000 || 0, km = f.distance_km ?? 0;
      const opens = strength === "high" ? withinReach(km - accuracy, rule.open_km) : strength === "medium" && withinReach(km, rule.open_km);
      const key = rule.joins?.[word] || `${c.id}|${word.toLowerCase()}`;
      add(key, { kind: word ? kindWords(word) : kindOfCheck(c), check: c.id, topic: c.topic }, { fid: f.fid, name: f.name, strength, km, accuracy, on_site: !searchArea && isOnSite(f), years: d.years || null, status: d.Status || d.STAT_SDESC || null, opens });
    }
  }
  const byStrength = (a, b) => RANK[a.strength] - RANK[b.strength] || a.km - b.km || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const all = [...kinds.values()].map((k) => { k.members.sort(byStrength); k.further.sort(byStrength); return k; });
  const open = all.filter((k) => k.members.length).map((k) => {
    const near = (m) => !searchArea && !m.area && (m.on_site || withinReach(m.km, rule.next_to_km));
    const likely = k.members.some((m) => m.strength === "high" && near(m));
    // An official record on or next to the site is firm; one further off, a rough position or an area it lies in is medium.
    const firm = k.members.some((m) => near(m) && !m.accuracy && (!likely || m.strength === "high"));
    return { ...k, strength: k.members[0].strength, km: Math.min(...k.members.map((m) => m.km)), rating: likely ? "likely" : "possible", confidence: firm ? "high" : "medium" };
  }).sort((a, b) => (b.rating === "likely") - (a.rating === "likely") || RANK[a.strength] - RANK[b.strength] || a.km - b.km || (a.kind < b.kind ? -1 : 1));
  const max = rule.max || 6;
  return { opened: open.slice(0, max).map((k, i) => ({ id: `S${i + 1}`, ...k })), more: open.slice(max), others: all.filter((k) => !k.members.length) };
}
const kindOfCheck = (c) => String(c.label || c.id).split(/:| \(/)[0].replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase());

const said = (m) => `${m.fid ? `${m.fid} ` : `[${m.check}] `}${m.name} ${m.area ? "(the site lies in it)" : `${m.on_site ? "on the site" : kmMetric(m.km)}${m.accuracy ? `, position good to about ${Math.round(m.accuracy * 1000)} m` : ""}`}${[m.years, m.status].filter(Boolean).map((x) => `, ${x}`).join("")}`;
const some = (ms, n) => `${ms.slice(0, n).map(said).join("; ")}${ms.length > n ? `; and ${ms.length - n} more of this kind` : ""}`;
// What the AI review is told: every linkage to write up, by id, and what was recorded without opening one.
export function linkageLines(L) {
  if (!L) return "";
  const out = [];
  if (L.opened.length) out.push("Linkages the records open. Tobler's rule has settled which these are and how each is rated. Write up every one, by its id:",
    ...L.opened.map((k) => `- ${k.id}, ${k.kind} (${k.rating}, ${k.confidence} confidence): ${some(k.members, 6)}${k.further.length ? `. Further off: ${some(k.further, 3)}` : ""}`));
  else out.push("No record opens a linkage under Tobler's rule, so \"flags\" is an empty list.");
  const rest = [...L.more, ...L.others];
  if (rest.length) out.push("Recorded, but not a linkage (too far off, or a weak source); mention one only if it's worth knowing:", ...rest.map((k) => `- ${k.kind}: ${some([...k.members, ...k.further], 3)}`));
  return out.join("\n");
}

// A linkage's source, in code's words: what kind of thing, and which. The AI's own words for it said what the map didn't.
export function sourceWords(k) {
  const ms = k.members.filter((m) => !m.area), names = [...new Set(ms.map((m) => m.name))];
  if (!ms.length) return cap(k.kind);
  return upTo(`${cap(k.kind)}: ${names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}`, 160);
}

// The flags of the record, one for each opened linkage in the rule's order, with the AI's write-up where it gave one. Its
// rating, confidence, source and source evidence are code's. isBrought(id): evidence from a layer the person brought in,
// which the rule doesn't know: the AI may raise one from that, as possible. Anything else it raised is set aside, and kept.
export function writeUps(L, flags, isBrought = () => false) {
  const list = Array.isArray(flags) ? flags.filter((f) => f && typeof f === "object") : [], used = new Set();
  const idOf = (f) => String(f.source_id || "").trim().toUpperCase();
  const evOf = (f) => (Array.isArray(f?.evidence) ? f.evidence : []);
  const refOf = (e) => String(typeof e === "string" ? e : e?.ref || e?.id || "").replace(/^\[|\]$/g, "").toUpperCase();
  // By its id; one that names no id is met by the source it cites.
  const ids = new Set(L.opened.map((k) => k.id)), mine = new Map();
  for (const by of [(k, x) => idOf(x) === k.id, (k, x) => !ids.has(idOf(x)) && evOf(x).some((e) => k.members.some((m) => (m.fid || m.check).toUpperCase() === refOf(e)))])
    for (const k of L.opened) if (!mine.has(k)) { const f = list.find((x) => !used.has(x) && by(k, x)); if (f) { mine.set(k, f); used.add(f); } }
  // A source is evidence only for the linkage it opened: the AI's own evidence is for the pathway and the receptor.
  const sources = new Set([...L.opened, ...L.more, ...L.others].flatMap((k) => [...k.members, ...k.further]).map((m) => String(m.fid || m.check).toUpperCase()));
  const out = L.opened.map((k) => {
    const f = mine.get(k);
    const doubt = String(f?.doubt || "").replace(/\s+/g, " ").trim().slice(0, 300);
    return { risk: String(f?.risk || "").trim() || `${cap(k.kind)} could affect the site`, topic: topicOf(k.topic),
      linkage: { source: sourceWords(k), pathway: String(f?.linkage?.pathway || "").trim(), receptor: String(f?.linkage?.receptor || "").trim(), rating: k.rating, opened: k.id, ...(doubt ? { doubt } : {}) },
      severity: f?.severity, confidence: k.confidence, evidence: [...k.members.map((m) => m.fid || m.check), ...evOf(f).filter((e) => !sources.has(refOf(e)))],
      why: f ? String(f.why || "") : "The records open this linkage, but the AI review didn't write it up.", next_step: String(f?.next_step || "") };
  });
  const set_aside = [];
  for (const f of list.filter((x) => !used.has(x))) {
    if (evOf(f).some((e) => isBrought(refOf(e)))) out.push({ ...f, linkage: { ...f.linkage, rating: "possible" } });
    else set_aside.push(String(f.risk || f.linkage?.source || "").trim().slice(0, 240));
  }
  return { flags: out, set_aside: set_aside.filter(Boolean), unwritten: L.opened.length - used.size };
}
