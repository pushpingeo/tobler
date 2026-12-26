// The developable area skill's rules (skills/developable-area/SKILL.md, its "Rules" JSON block), made ready for one run:
// the deductions for an asset type, with the person's own buffers, leave-outs and soft calls applied, and each change
// recorded so the card can say what changed. The rules are the skill's; this file only reads and applies them.
// No DOM, so it runs in the page and the tests.

import { hectares } from "./units.js";

export function budgetRules(skill) {
  const m = String(skill?.body || "").match(/## Rules[\s\S]*?```json\s*\n([\s\S]*?)\n```/);
  if (!m) throw new Error("The developable area method has no rules block.");
  const rules = JSON.parse(m[1]);
  if (!rules.asset_types || !Array.isArray(rules.deductions)) throw new Error("The developable area rules are missing their asset types or deductions.");
  return rules;
}

const BUFFER_MAX_M = 2000;

// The protection distance for one deduction and asset at this place (package D, 27 Nov): a reviewed row from the
// asset table's protection block (catalogue/assets.json) whose country and, where it names one, nation or state the
// site is in. where: { countries: [world outline names], areas: { England: 0, … } from js/ukareas.js, or null when
// the outlines couldn't be loaded }. A row naming a state Tobler has no outlines for can't be decided, so it isn't
// applied and comes back in skipped. Several rows matching (a site across a border): the largest, and it says so.
export function protectionFor(protection, deductionId, asset, where = {}) {
  const countries = new Set(where.countries || []);
  const areas = where.areas;
  const hits = [], skipped = [];
  for (const r of protection?.rows || []) {
    if (r.deduction !== deductionId || r.status !== "reviewed") continue;
    if (r.assets !== "all" && !(r.assets || []).includes(asset)) continue;
    if (r.countries?.length && !r.countries.some((c) => countries.has(c))) continue;
    if (r.in?.length) {
      if (!r.in.every((n) => UK_AREA_NAMES.has(n))) { skipped.push({ row: r, why: "Tobler can't yet tell which state a site is in there" }); continue; }
      if (!areas) { skipped.push({ row: r, why: "the UK's nation outlines couldn't be loaded" }); continue; }
      if (!r.in.some((n) => areas[n] === 0)) continue;
    }
    hits.push(r);
  }
  hits.sort((a, b) => b.m - a.m);
  return { row: hits[0] || null, also: hits.slice(1), skipped };
}
// The nations Tobler has real outlines for (data/ref/uk-areas.json). A row in one of these is decided from the
// outlines; a row in anything else (Victoria, California) can't be yet.
const UK_AREA_NAMES = new Set(["England", "Scotland", "Wales", "Northern Ireland"]);

// The words for a deduction at this place (V3, 22 Dec): a nation's own terms where the whole site is in it, so a Scottish
// report never talks of Flood Zones or 3a. Across a border, or with no outlines, the rule's plain words. Words only:
// what's taken off is decided by the rule's checks, classes and buffer.
const nationsOf = (where) => Object.entries(where?.areas || {}).filter(([n, km]) => km === 0 && UK_AREA_NAMES.has(n)).map(([n]) => n);
export function wordsFor(d, where) {
  const at = nationsOf(where);
  const w = at.length === 1 ? (d.words || []).find((x) => x.in.includes(at[0])) : null;
  return { label: w?.label || d.label, reason: w?.reason || d.reason };
}

const BASIS = { reg: "law or regulation", gov: "government guidance", prof: "professional guidance", plan: "local policy", case: "practice in a named case" };
const fmtM = (m) => (Math.round(m * 10) / 10).toString();
// The line under a buffer on the card: where the distance comes from.
export function distanceNote(d) {
  if (!d) return "";
  if (d.basis === "first cut") return "A first cut for site finding, not from a rule or guidance.";
  return `${d.as_published}: ${d.publisher || d.title} (${BASIS[d.basis] || d.basis}${d.secondary ? ", from a secondary source" : ""}).`;
}

// i: { asset_type, buffers: [{ id, buffer_m }], leave_out: [ids], as_soft: [ids] } from the conversation's run_study.
// opts: { protection: the asset table's protection block, where: see protectionFor }.
export function resolveDeductions(rules, i = {}, opts = {}) {
  const asset = rules.asset_types[i.asset_type] ? i.asset_type : "general";
  const assumed = !rules.asset_types[i.asset_type];
  const leave = new Set((i.leave_out || []).map(String));
  const soft = new Set((i.as_soft || []).map(String));
  const over = new Map((i.buffers || []).filter((b) => b && Number.isFinite(+b.buffer_m) && +b.buffer_m >= 0).map((b) => [String(b.id), Math.min(BUFFER_MAX_M, Math.round(+b.buffer_m))]));
  const known = new Set(rules.deductions.map((d) => d.id));
  const unknown = [...leave, ...soft, ...over.keys()].filter((id) => !known.has(id));
  const out = [];
  const changes = [];
  const notes = [];
  const nations = nationsOf(opts.where);
  for (const rule of rules.deductions) {
    if (nations.length && rule.not_in && nations.every((n) => rule.not_in.includes(n))) continue; // its classes don't exist there
    const d = { ...rule, ...wordsFor(rule, opts.where) };
    const first = typeof d.buffer_m === "object" && d.buffer_m !== null ? d.buffer_m[asset] : d.buffer_m;
    if (leave.has(d.id)) { changes.push(`${d.label}: left out, as you asked`); continue; }
    // A sourced protection distance beats the skill's first cut; only buffers, never a deduction's own land.
    const p = opts.protection ? protectionFor(opts.protection, d.id, asset, opts.where) : { row: null, also: [], skipped: [] };
    for (const { row: r, why } of p.skipped) notes.push(`${d.label}: the distance for ${r.in.join(" and ")} (${r.as_published}) isn't applied, because ${why}`);
    if (p.row && p.also.length) notes.push(`${d.label}: the site is in ${[p.row, ...p.also].map((r) => r.in?.join(" and ") || r.countries.join(", ")).join(" and ")}; the larger distance (${fmtM(p.row.m)} m) is used for the whole site`);
    else if (p.row?.in && opts.where?.areas && Object.entries(opts.where.areas).filter(([n, km]) => km === 0 && UK_AREA_NAMES.has(n)).length > 1)
      notes.push(`${d.label}: the distance for ${p.row.in.join(" and ")} (${fmtM(p.row.m)} m) is used for the whole site, which crosses a border`);
    const def = p.row ? Math.round(p.row.m * 10) / 10 : first;
    const distance = p.row
      ? { basis: p.row.basis, as_published: p.row.as_published, title: p.row.source?.title, publisher: p.row.source?.publisher, url: p.row.source?.url, ...(p.row.secondary ? { secondary: true } : {}), row: p.row.id }
      : (first ? { basis: "first cut" } : null);
    const reason = p.row?.reason || d.reason;
    let buffer = def, kind = d.kind, changed = null;
    if (over.has(d.id)) {
      buffer = over.get(d.id);
      changed = def == null ? `${buffer} m, as you asked (none by default for a ${rules.asset_types[asset]})` : `${buffer} m, as you asked (default ${def} m)`;
    }
    if (buffer == null) continue; // doesn't apply to this asset type
    if (soft.has(d.id) && kind !== "soft") { kind = "soft"; changed = [changed, "counted as usable at a cost, as you asked"].filter(Boolean).join("; "); }
    if (changed) changes.push(`${d.label}: ${changed}`);
    out.push({ id: d.id, label: d.label, kind, checks: d.checks, ...(d.classes ? { classes: d.classes } : {}), buffer_m: buffer, reason, ...(distance && buffer ? { distance } : {}), ...(changed ? { changed } : {}) });
  }
  // Hard, then buffers, then avoided: the order they're taken off in. Soft last.
  const rank = { hard: 0, buffer: 1, avoid: 2, soft: 3 };
  out.sort((a, b) => rank[a.kind] - rank[b.kind]);
  return { asset_type: asset, asset_label: rules.asset_types[asset], asset_assumed: assumed, deductions: out, changes, ...(notes.length ? { notes } : {}), ...(unknown.length ? { unknown } : {}), not_checked: rules.not_checked || [] };
}

// Does a class label match one of a deduction's classes: the same, or that followed by a space.
export const classMatches = (label, classes) => !classes?.length || (label != null && classes.some((c) => label === c || label.startsWith(`${c} `)));

// How far out each check must look for this budget: its largest buffer (a feature further out can't touch the site).
export function reachByCheck(deductions) {
  const m = new Map();
  for (const d of deductions) for (const c of d.checks) m.set(c, Math.max(m.get(c) ?? 0, (d.buffer_m || 0) / 1000));
  return m;
}

// How sure the net figure is (Rob, 30 Nov; built 1 Dec). A deduction that wasn't checked takes nothing off, so the
// net can only be too high: "at_most" when any row that comes off the net (can't build, keep clear, avoided by
// default) wasn't checked or was only partly checked; "unknown" when none of the hard ones (can't build, keep clear)
// was checked at all, so there is no figure worth giving. Soft constraints never come off the net, so they don't
// count here (steep ground is never checked; they keep their own "not checked" line). Worked out from the rows, so a
// record made before the field existed reads the same way.
const HARD_KINDS = new Set(["hard", "buffer"]);
export function netBound(b) {
  const rows = b?.rows || [];
  const open = rows.filter((r) => r.state === "not_checked" || r.partly).map((r) => ({ id: r.id, label: r.label, partly: r.state !== "not_checked" }));
  const hard = rows.filter((r) => HARD_KINDS.has(r.kind));
  const bound = hard.length && hard.every((r) => r.state === "not_checked") ? "unknown" : open.length ? "at_most" : "exact";
  return { bound, rows: rows.length, open, hard: hard.length };
}

// The net figure's words, the same for every copy: card, report, map label, data pack, get_run, the reply.
// ha: how to write hectares (the page passes its units; the default is metric, as the record is).
const fmtHa = (v) => hectares(v, "metric");
const sharePct = (v) => (v >= 0.995 ? "100%" : v > 0 && v < 0.005 ? "under 1%" : `${Math.round(v * 100)}%`);
const openList = (open) => open.map((o) => `${o.label.toLowerCase()}${o.partly ? ", partly checked" : ""}`).join("; ");
export function netWords(b, { ha = fmtHa } = {}) {
  const n = netBound(b);
  const N = n.open.length, gross = ha(b.gross_ha), net = ha(b.net_ha);
  // "Not checked" when every open row failed outright; "not fully checked" once one of them was partly checked.
  const fully = n.open.some((o) => o.partly) ? "fully " : "";
  const werent = `${N === 1 ? "wasn't" : "weren't"} ${fully}checked`;
  const count = `${N} of ${n.rows} deductions`;
  if (n.bound === "unknown") return { ...n,
    label: "Net developable", figure: "not worked out", share: "", map_label: null,
    headline: `Net developable: not worked out. Gross ${gross}.`,
    sentence: `not worked out. Gross area ${gross}. None of the ${n.hard} "can't build" and "keep clear" deductions could be checked.`,
    note: "Too little was checked to give a figure. Not checked is not the same as none.",
    line: `Net developable: not worked out (gross ${gross}; none of the ${n.hard} "can't build" and "keep clear" deductions checked)` };
  if (n.bound === "at_most") return { ...n,
    label: "Net developable", figure: `at most ${net}`, share: b.net_share >= 0.995 ? "" : `at most ${sharePct(b.net_share)}`, // "at most 100%" says nothing
    map_label: "Net developable area (at most)",
    headline: `Net developable: at most ${net} of ${gross}. ${count} not ${fully}checked.`,
    sentence: `at most ${net} of ${gross} gross. ${count} ${werent} (${openList(n.open)}), so the real figure could be lower.`,
    note: `What's left after the deductions that were checked. The ${N} not ${fully}checked could take more off, as will access, layout and drainage.`,
    line: `Net developable: at most ${net} (${count} not ${fully}checked: ${openList(n.open)})` };
  return { ...n,
    label: "Net developable", figure: net, share: sharePct(b.net_share), map_label: "Net developable area",
    headline: `Net developable: ${net} of ${gross} (${Math.round(b.net_share * 100)}%).`,
    sentence: `${net} of ${gross} gross (${Math.round(b.net_share * 100)}%).`,
    note: "What's left. Access, layout and drainage take more off later.",
    line: `Net developable: ${net} (${sharePct(b.net_share)} of gross)` };
}

// What a budget still leaves to check, by deduction (Rob, 21 Dec): the one list the card's and the report's "What still
// needs checking" read, in the table's own words. A reason shared by several deductions is said once, with the
// deductions it covers; a deduction only partly checked says which part. Before, each copy wrote its own paragraph and
// the same reason was printed once per deduction.
export function budgetGaps(b) {
  const all = [...(b?.rows || []), ...(b?.soft || [])];
  const tidy = (w) => String(w || "").trim().replace(/\.$/, "");
  const by = new Map();
  for (const r of all.filter((x) => x.state === "not_checked")) { const why = tidy(r.why) || "no data"; by.set(why, [...(by.get(why) || []), r.label]); }
  const notChecked = [...by].map(([why, labels]) => ({ why, labels }));
  const partly = all.filter((r) => r.state !== "not_checked" && r.partly).map((r) => ({ label: r.label, why: tidy(r.partly) }));
  const list = (labels) => labels.map((l, i) => (i ? l.toLowerCase() : l)).join(", ");
  const n = notChecked.reduce((t, g) => t + g.labels.length, 0);
  return { not_checked: notChecked, partly, count: n,
    lines: [...notChecked.map((g) => `${list(g.labels)}: ${g.why}`), ...partly.map((x) => `${x.label}, partly checked: ${x.why}`)],
    bits: [n && `${n} not checked`, partly.length && `${partly.length} partly checked`].filter(Boolean) };
}

// The budget in a few plain sentences: the card's and report's summary, and nothing the table doesn't say.
export function budgetSummary(b) {
  const w = netWords(b);
  const out = [`Net developable area for ${/^general/.test(b.asset_label) ? "a general site" : `a ${b.asset_label}`}${b.asset_assumed ? " (no asset type given)" : ""}: ${w.sentence}`];
  const taken = b.rows.filter((r) => r.ha > 0).sort((x, y) => y.ha - x.ha);
  if (taken.length) out.push(`The biggest deduction is ${taken[0].label.toLowerCase()}${taken[0].buffer_m ? ` with a ${taken[0].buffer_m} m buffer` : ""} (${fmtHa(taken[0].ha)}).`);
  else if (w.bound === "exact") out.push("Nothing in the data checked takes any of the site.");
  const soft = b.soft.filter((r) => r.ha > 0);
  if (soft.length && w.bound !== "unknown") out.push(`${fmtHa(b.soft_ha)} of what's left is under soft constraints (${soft.map((r) => r.label.toLowerCase()).join(", ")}).`);
  // Named once: the "at most" sentence already lists the rows it counted, so this line carries only the rest.
  const said = new Set(w.bound === "at_most" ? w.open.map((o) => o.id) : []);
  const nc = [...b.rows, ...b.soft].filter((r) => r.state === "not_checked" && !said.has(r.id));
  if (nc.length) out.push(`${said.size ? "Also not checked" : "Not checked"}: ${nc.map((r) => r.label.toLowerCase()).join(", ")}.`);
  return out.join(" ");
}
