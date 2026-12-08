// The statement (the consolidation, step c; design: claude/statement-design-2026-12-08.md). The words a person reads
// for a check's answer, with its qualifiers ("at least", partial, "not clear", "present, nearest"), have one owner:
// this file. A statement is worked out from a check result at display time, in the reader's units (lesson 9: the
// record keeps values), so a units switch is a redraw and a run read from a link or through MCP reads the same way.
//
// statementOf(check) gives a value; the renderers below turn it into words for each kind of reader. Commit 1 moves
// checkLine here unchanged (`line`); the other readers move to it in later commits.

import { bandLabel } from "./reach.js";
import { dist as uDist, distBoth } from "./units.js";
import { whereWords } from "./relation.js";

// Why a check wasn't checked, when the check itself doesn't say. "no_check" is for a topic, not a check.
export const REASONS = {
  no_source: "no source for this region",
  capped: "only a sample came back, with nothing in reach",
  partly: "only partly checked",
  pending: "source on its way",
  not_published: "not published as GIS data",
  licence: "licence",
  failed: "the source didn't answer",
  no_check: "no standard check yet",
};

// What a check's answer says, as values. kind: not_checked, value, classes, irz, inside, count.
export function statementOf(r = {}) {
  const common = { id: r.id, label: r.label, must: !!r.must, topic: r.topic, state: r.state };
  if (r.state === "not_checked") return { ...common, kind: "not_checked", reason: r.reason || null, why: r.why || REASONS[r.reason] || "no reason given" };
  if (r.answer === "value_at_site") return { ...common, kind: "value", text: r.text || "read" };
  if (r.answer === "classes") {
    return { ...common, kind: "classes", search_area: !!r.search_area, reach_km: r.reach_km, none: r.state === "none", unclear: !!r.on_site_unclear,
      on: (r.classes || []).filter((c) => c.on_site).map((c) => ({ label: c.label, coverage: c.coverage || null })),
      near: (r.classes || []).filter((c) => !c.on_site).map((c) => ({ label: c.label, nearest_km: c.nearest_km })) };
  }
  if (r.irz) return { ...common, kind: "irz", inside: !!r.inside, consult: r.inside ? r.irz.filter((x) => x.consult).map((x) => x.category.toLowerCase()) : [] };
  const reach = { reach_km: r.reach_km, reach_wanted_km: r.reach_wanted_km || null, search_area: !!r.search_area };
  if (r.answer === "inside") {
    return { ...common, ...reach, kind: "inside", inside: !!r.inside, next_to: r.next_to || null, zones: r.zones || 0, name: r.nearest?.name || null,
      around: !!r.nearest?.around, share: r.site_share == null || r.nearest?.around ? null : r.site_share };
  }
  return { ...common, ...reach, kind: "count", none: r.state === "none", only_partial: !!r.only_partial, partial: r.partial || null,
    count: r.count, at_least: !!r.capped, bands: r.bands || [], bands_imperial: r.bands_imperial || null, adjacent: r.adjacent || 0,
    around: r.around || 0, nearest: r.nearest || null };
}

// One line per check: the card, the checks view, the report body, the data pack's result, the analyst and MCP.
// units: the reader's ("metric" by default, as the record and the sealed judge read it); both: each distance in the
// reader's units with the metric value beside it, for the conversation agent (it quotes, never converts); nearest:
// false leaves the nearest out (the analyst's baseline line lists its own).
const kmMetric = (v) => (v < 1 ? `${Math.round(v * 1000)} m` : `${+(+v).toFixed(1)} km`);
export function line(st, { nearest: withNearest = true, units = "metric", both = false } = {}) {
  const km = units === "metric" ? kmMetric : both ? (v) => distBoth(v, units) : (v) => uDist(v, units);
  if (st.kind === "not_checked") return `not checked: ${st.why}`;
  if (st.kind === "value") return st.text;
  if (st.kind === "classes") {
    const where = st.search_area ? "in the search area" : "on the site";
    if (st.none) return `none ${st.reach_km > 0 ? `within ${km(st.reach_km)}` : where}`;
    const on = st.on.map((c) => `${c.label}${c.coverage ? ` (${c.coverage < 0.005 ? "under 1" : Math.round(c.coverage * 100)}%)` : ""}`);
    const near = st.near.map((c) => `${c.label} ${c.nearest_km > 0 ? `at ${km(c.nearest_km)}` : "at the edge"}`);
    return [on.length ? `${where}: ${on.join(", ")}` : st.unclear ? `${where}: not clear (only a sample came back)` : `none ${where}`, near.length ? `nearby: ${near.join(", ")}` : null].filter(Boolean).join("; ");
  }
  if (st.kind === "irz") {
    if (!st.inside) return "the site isn't in a risk zone";
    return st.consult.length ? `inside a risk zone; consult Natural England for: ${st.consult.join(", ")}` : "inside a risk zone; no consultation needed for this kind of development";
  }
  const where = st.reach_km === 0 ? `inside or touching the ${st.search_area ? "search area" : "site"}` : `within ${km(st.reach_km)}${st.reach_wanted_km ? ` (of ${km(st.reach_wanted_km)}: the tools fetch to ${km(st.reach_km)})` : ""}`;
  if (st.kind === "inside") {
    if (!st.inside) return `the site isn't inside one${st.next_to ? ` (${st.next_to.name} is next to it, ${st.next_to.distance_km > 0 ? km(st.next_to.distance_km) : "touching its edge"})` : ""}`;
    const share = st.share == null ? "" : st.share >= 0.995 ? ", all of it" : `, about ${st.share >= 0.01 ? `${Math.round(st.share * 100)}%` : "under 1%"} of it`;
    return `the ${st.search_area ? "search area" : "site"} is inside ${st.zones > 1 ? `${st.zones} zones, among them ${st.name || "one"}` : st.name || "one"}${st.around ? " (a wide area it lies within)" : ""}${share}`;
  }
  if (st.none) return st.only_partial ? `none found ${where} in the records read (${st.partial}); the records are partial, so this isn't a clear answer` : `none found ${where}${st.partial ? ` (partial records: ${st.partial})` : ""}`;
  const onSite = st.search_area ? "in the search area" : "on site";
  // Bands in the reader's units: the imperial ladder's own where the run counted it; an older run's metric bands
  // with their words converted otherwise.
  const bands = units === "imperial" && st.bands_imperial ? st.bands_imperial : st.bands;
  const bandWords = (b) => (units === "metric" || bands === st.bands_imperial ? b.label : bandLabel(b.from_km, b.to_km, units));
  const bits = bands.filter((b) => b.count).map((b) => `${b.count} ${b.from_km == null ? onSite : `at ${bandWords(b)}`}${b.from_km === 0 && st.adjacent ? ` (${st.adjacent} next to the site)` : ""}`);
  const n = st.nearest;
  const words = !st.search_area && n && whereWords(n, km);
  const nearest = withNearest && n ? `; nearest ${n.name}${n.around ? " (around the site)" : words ? ` (${words})` : n.distance_km > 0 ? `, ${km(n.distance_km)}` : ` (${onSite})`}` : "";
  if (st.around) bits.push(`${st.around} around the site`);
  return `${st.count}${st.at_least ? "+" : ""} ${where}${bits.length ? ` (${bits.join(", ")})` : ""}${nearest}`;
}
