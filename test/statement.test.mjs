// The statement (js/statement.js): one writer for a check's answer. Commit 1 moved checkLine here unchanged; this was
// proved against the old code on a synthetic matrix of every answer kind and qualifier (10,488 lines, three units
// systems, both, nearest off) and on the gate's eight records (4,764 lines), with no difference (8 Dec). These tests
// keep the value's shape and the qualifiers that must always reach the reader.
import assert from "node:assert/strict";
import { statementOf, line, REASONS, whyOf, pageOneOf, cellsOf, sameAnswer } from "../js/statement.js";
import { encodeRun, decodeRun, slimRun } from "../js/share.js";
import { classifyEvidence } from "../js/relevance.js";
import { nearestOf, analystLine, broughtLine, broughtRead } from "../js/statement.js";
import { checkLine } from "../js/checks.js";

const t = async (name, fn) => { try { await fn(); console.log(`ok ${name}`); } catch (e) { console.log(`not ok ${name}`); throw e; } };

await t("each kind of answer gives its own kind of statement", () => {
  assert.equal(statementOf({ state: "not_checked", reason: "capped" }).kind, "not_checked");
  assert.equal(statementOf({ state: "not_checked", reason: "capped" }).why, REASONS.capped);
  assert.equal(statementOf({ state: "found", answer: "value_at_site", text: "x" }).kind, "value");
  assert.equal(statementOf({ state: "found", answer: "classes", classes: [] }).kind, "classes");
  assert.equal(statementOf({ state: "found", answer: "count_by_band", irz: [], inside: false }).kind, "irz");
  assert.equal(statementOf({ state: "found", answer: "inside", inside: true }).kind, "inside");
  assert.equal(statementOf({ state: "found", answer: "count_by_band", count: 1 }).kind, "count");
});

await t("a capped count is a floor, in the value and the words", () => {
  const c = { state: "found", answer: "count_by_band", reach_km: 2, count: 12, capped: true, bands: [{ from_km: 0, to_km: 2, label: "0–2 km", count: 12 }] };
  assert.equal(statementOf(c).at_least, true);
  assert.match(line(statementOf(c)), /^12\+ within 2 km/);
  assert.equal(checkLine(c), line(statementOf(c)));
});

await t("a class check with only a sample nearby: the site is not checked, and nearby distances are the sample's (8 Dec)", () => {
  const c = { state: "found", answer: "classes", reach_km: 0.5, on_site_unclear: true, classes: [{ label: "Zone 2", on_site: false, nearest_km: 0.2 }] };
  assert.equal(line(statementOf(c)), "on the site: not checked (only a sample came back); nearby in the sample: Zone 2 at 200 m");
  assert.equal(statementOf(c).state, "found", "words only: the state stays");
  // A close-in answer whole to 100 m: a class at 50 m is a plain distance, one at 300 m is the sample's.
  const d = { state: "found", answer: "classes", reach_km: 0.5, near_sampled: true, whole_within_km: 0.1, classes: [{ label: "A", on_site: false, nearest_km: 0.05, sampled: true }, { label: "B", on_site: false, nearest_km: 0.3, sampled: true }, { label: "C", on_site: false, nearest_km: 0.4 }] };
  // C came from a source that answered whole (Fable: per class, not per check).
  assert.equal(line(statementOf(d)), "none on the site; nearby: A at 50 m, B at 300 m (in the sample), C at 400 m");
  const p = pageOneOf({ checks: [{ ...c, id: "c", label: "Surface water" }] });
  assert.equal(p.notChecked[0].why, "on the site: only a sample came back");
  assert.match(p.around[0].items[0].line, /\(in the sample\)$/);
  assert.match(cellsOf(statementOf(c)).qualifiers, /on the site: not checked \(only a sample came back\); nearby distances from the sample/);
});

await t("partial records never read as a clear none", () => {
  const c = { state: "none", answer: "count_by_band", reach_km: 1, only_partial: true, partial: "3 councils" };
  assert.match(line(statementOf(c)), /isn't a clear answer/);
});

await t("distances follow the reader's units; both keeps the metric value beside them", () => {
  const c = { state: "found", answer: "count_by_band", reach_km: 2, count: 1, bands: [], nearest: { name: "X", distance_km: 1.5, relation: "outside" } };
  assert.match(line(statementOf(c), { units: "imperial" }), /mi/);
  assert.match(line(statementOf(c), { units: "imperial", both: true }), /km/);
  assert.doesNotMatch(line(statementOf(c), { nearest: false }), /nearest/);
});

// Commit 3: readers move to the statement.
const capNone = { id: "w", label: "Surface water", state: "not_checked", reason: "capped", reach_km: 0.5, none_within_km: 0.1,
  sampled: { dataset: "SEPA surface water", limit: 500 }, why: "none within 100 m (complete data); from 100 m to 500 m SEPA surface water sent only part of what it holds (its first 500), so that band isn't a clear none" };
await t("a capped none's words come from its values, so they follow the reader's units", () => {
  assert.equal(whyOf(statementOf(capNone)), capNone.why);
  const im = whyOf(statementOf(capNone), { units: "imperial" });
  assert.doesNotMatch(im, /\d m\b/); assert.match(im, /ft/);
});
await t("an old record with only stored words still reads them", () => {
  const { sampled, ...old } = capNone;
  assert.equal(whyOf(statementOf(old)), capNone.why);
});
await t("page one carries the qualifiers: at least, partial records, not checked on the site", () => {
  const run = { checks: [
    { id: "a", label: "Listed buildings", topic: "heritage", state: "found", answer: "count_by_band", reach_km: 2, count: 12, capped: true, bands: [{ from_km: 0, to_km: 2, label: "0–2 km", count: 12 }], nearest: { name: "X", distance_km: 0.5 } },
    { id: "b", label: "Sewage", topic: "water", state: "found", answer: "count_by_band", reach_km: 1, count: 2, partial: "SEPA's register", bands: [{ label: "on site", count: 2 }], nearest: { name: "Y", distance_km: 0 } },
    { id: "c", label: "Surface water", topic: "water", state: "found", answer: "classes", reach_km: 0.5, on_site_unclear: true, classes: [{ label: "Medium", on_site: false, nearest_km: 0.2 }] },
  ] };
  const p = pageOneOf(run);
  assert.match(p.around[0].items[0].line, /^at least 12/);
  assert.match(p.onSite.find((x) => x.label === "Sewage").line, /partial records/);
  assert.match(p.onSite.find((x) => x.label === "Surface water").line, /not checked \(only a sample came back\)/);
});
await t("the data pack says whether a count is exact or a floor", () => {
  assert.equal(cellsOf(statementOf({ state: "found", answer: "count_by_band", count: 12, capped: true })).count_is, "at least");
  assert.equal(cellsOf(statementOf({ state: "found", answer: "count_by_band", count: 3 })).count_is, "exact");
});
await t("a re-run's diff compares answers, not words", () => {
  const { sampled, ...old } = capNone;
  assert.equal(sameAnswer({ ...capNone, why: "other words" }, capNone), true);
  assert.equal(sameAnswer(capNone, { ...capNone, none_within_km: 0.2 }), false);
});
await t("a link keeps a capped none's values", async () => {
  const rec = { type: "FeatureCollection", tobler_run: { id: "r", site: { name: "S" }, flags: [], checked: [], data_gaps: [], checks: [capNone] }, features: [] };
  const back = await decodeRun(await encodeRun(slimRun(rec)));
  assert.deepEqual(back.tobler_run.checks[0].sampled, capNone.sampled);
});

// Commit 4: the network answer.
const nnnOn = { name: "Natuurnetwerk Nederland (NNN)", why: "is a network of parcels", on_site: true, site_share: 0.18, off_site: true };
const nnnCheck = { id: "bio.national-sites", label: "Nationally designated sites", topic: "biodiversity", must: true, state: "found", answer: "count_by_band", reach_km: 5, count: 0, bands: [], presence: [nnnOn] };
await t("a network on the site reads in Rob's words, and a flag citing the check classes on the site", () => {
  assert.equal(line(statementOf(nnnCheck)), "on the site (18% of it), and present out to 5 km. Natuurnetwerk Nederland (NNN) is a network of parcels, so it isn't counted.");
  assert.equal(nearestOf(nnnCheck).distance_km, 0);
  const r = classifyEvidence({ ref: nnnCheck.id, check: nnnCheck.id, name: "x", distance_km: 0 }, { byCheck: new Map([[nnnCheck.id, nnnCheck]]) });
  assert.equal(r.class, "on_site");
});
await t("page one shows a network on the site, or 'present' in its nearest's band; the pack says it isn't counted", () => {
  const p = pageOneOf({ checks: [nnnCheck, { ...nnnCheck, id: "b", label: "B", presence: [{ ...nnnOn, on_site: false, site_share: undefined, nearest_km: 1.2 }] }] });
  assert.match(p.onSite[0].line, /on the site \(18% of it\)/);
  assert.match(p.around[0].items[0].line, /^present: Natuurnetwerk/);
  assert.match(cellsOf(statementOf(nnnCheck)).qualifiers, /not counted/);
});
await t("a link keeps a network's presence", async () => {
  const rec = { type: "FeatureCollection", tobler_run: { id: "r", site: { name: "S" }, flags: [], checked: [], data_gaps: [], checks: [nnnCheck] }, features: [] };
  const back = await decodeRun(await encodeRun(slimRun(rec)));
  assert.deepEqual(back.tobler_run.checks[0].presence, nnnCheck.presence);
});

await t("a network's nearest keeps its own name when it has one (R11: Windy Hill), and never the stock one", async () => {
  const { fromSources } = await import("../js/checks.js");
  const plan = { check: { id: "community.homes", label: "Nearest homes", answer: "count_by_band", topic: "community-health", kind: "network" }, reach_km: 2, source: {} };
  const f = (name, km, unnamed) => ({ name, distance_km: km, ...(unnamed ? { unnamed: true } : {}), extra: {} });
  const r = fromSources(plan, [{ source: { osm: "homes", kind: "network", region: "World" }, features: [f("Windy Hill", 0.013), f("Homes (residential land)", 0.26, true)], meta: { dataset: "OpenStreetMap: residential land (completeness varies)" } }]);
  assert.equal(r.presence[0].nearest_name, "Windy Hill");
  assert.match(line(statementOf(r)), /nearest 13 m \(Windy Hill\)\. Residential land in OpenStreetMap is mapped as patches/);
});

// Fable's finished-step review: a network mustn't hide the counted layers' gaps; a capped network says so.
await t("a network beside a counted layer that sent only a sample, or didn't answer, says so (invariant 12)", () => {
  const base = { ...nnnCheck, presence: [{ ...nnnOn, on_site: false, off_site: true, site_share: undefined, nearest_km: 1 }] };
  const sampled = { ...base, sampled: { dataset: "N2000", limit: 500 }, why: "x" };
  assert.match(line(statementOf(sampled)), /Other sites: not checked: N2000 sent back only part/);
  assert.ok(pageOneOf({ checks: [sampled] }).notChecked.length === 1);
  assert.match(cellsOf(statementOf(sampled)).qualifiers, /counted layers not checked/);
  assert.match(line(statementOf({ ...base, partly: "Other didn't answer" })), /Other sites: not checked \(Other didn't answer\)/);
  assert.equal(cellsOf(statementOf(base)).count_is, "", "no count when only a network answers");
  assert.equal(line(statementOf({ ...nnnCheck, presence: [{ ...nnnOn, off_site: false }] })), "on the site (18% of it). Natuurnetwerk Nederland (NNN) is a network of parcels, so it isn't counted.");
});
await t("a capped network: the nearest is the sample's; whole close in, the site's none is plain", () => {
  const p = { name: "NNN", why: "is a network of parcels", on_site: false, off_site: true, nearest_km: 1, at_least: true };
  const c = (x) => ({ ...nnnCheck, presence: [x] });
  assert.match(line(statementOf(c(p))), /^none on the site in the sample that came back; present within 5 km, nearest in the sample 1 km/);
  assert.match(line(statementOf(c({ ...p, site_clear: true }))), /^none on the site; present within 5 km, nearest in the sample 1 km/);
  assert.match(pageOneOf({ checks: [c(p)] }).around[0].items[0].line, /^present \(only a sample came back\)/);
});
await t("a re-run's diff: an older record without the new values, or a nearest that moves inside its rounding, isn't a change", async () => {
  const { checksChanged } = await import("../js/checks.js");
  const { sampled, ...old } = capNone;
  assert.deepEqual(checksChanged([old], [capNone]), []);
  const n = (km) => ({ id: "x", label: "X", state: "found", answer: "count_by_band", reach_km: 5, count: 1, bands: [], nearest: { name: "A", distance_km: km } });
  assert.deepEqual(checksChanged([n(2.0401)], [n(2.0404)]), []);
});

await t("a network with many parcels on a big site doesn't freeze the page (Fable: 3,000 took 23 s)", async () => {
  const { fromSources } = await import("../js/checks.js");
  const plan = { check: { id: "bio.national-sites", label: "N", answer: "count_by_band", topic: "biodiversity" }, reach_km: 5, source: {} };
  const sq = (x, y, d) => ({ type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
  const parcels = [];
  for (let i = 0; i < 40; i++) for (let j = 0; j < 25; j++) parcels.push({ name: "NNN", unnamed: true, distance_km: 0, relation: "within", site_share: 0.0009, geometry: sq(4.7 + i * 0.002, 52.1 + j * 0.002, 0.0015), extra: {} });
  const t0 = Date.now();
  const r = fromSources(plan, [{ source: { kind: "network", atlas_id: "a", record: { title: "NNN" } }, features: parcels, meta: { dataset: "NNN" } }], undefined, { site: { type: "Feature", geometry: sq(4.69, 52.09, 0.1) } });
  assert.ok(Date.now() - t0 < 2000, `${Date.now() - t0} ms`);
  assert.ok(r.presence[0].on_site && r.presence[0].site_share > 0.8);
});
await t("the run card counts lines as the link does: a row in two entities is one line", async () => {
  const { lineKeys } = await import("../js/lines.js");
  const rows = [{ fid: "E1", entities: ["e:b"] }, { fid: "E2", entities: ["e:a", "e:b"] }, { fid: "E3", entities: ["e:a"] }];
  const k = lineKeys(rows);
  assert.equal(new Set(rows.map((r) => k.get(r))).size, 1);
  const src = (await import("node:fs")).readFileSync(new URL("../js/ws/runcard.js", import.meta.url), "utf8");
  assert.ok(/lineKeys\(/.test(src) && !/lineKey\(f\.properties\)/.test(src));
});

await t("residential land (8 Dec): the caveat goes in the line only where asked (pack, analyst, MCP), never twice, never on not checked", () => {
  const c = { id: "community.homes", label: "Residential land (OpenStreetMap)", state: "none", answer: "count_by_band", reach_km: 0.5, count: 0, bands: [],
    caveat: "This isn't a check for homes: farmhouses and cottages often aren't mapped as residential land." };
  const st = statementOf(c);
  assert.equal(line(st), "none found within 500 m");
  assert.equal(line(st, { caveat: true }), "none found within 500 m. This isn't a check for homes: farmhouses and cottages often aren't mapped as residential land.");
  assert.equal((line(st, { caveat: true }).match(/isn't a check for homes/g) || []).length, 1);
  assert.doesNotMatch(line(statementOf({ ...c, state: "not_checked", reason: "failed" }), { caveat: true }), /homes/);
  assert.ok(sameAnswer(c, { ...c, caveat: undefined }), "a caveat isn't part of the answer");
});

await t("network bands (Rob, 8 Dec): present or absent per band, every piece and part at its own distance; patches under 50 m read 'within 50 m'", async () => {
  const { fromSources } = await import("../js/checks.js");
  const { LADDER } = await import("../js/reach.js");
  const plan = { check: { id: "community.homes", label: "Residential land (OpenStreetMap)", answer: "count_by_band", topic: "community-health", kind: "network" }, reach_km: 2, source: {} };
  // One unnamed row (OpenStreetMap's patches merge into one) with pieces at 300 m and 1.5 km; a named patch at 13 m.
  const row = { name: "Residential land", distance_km: 0.03, unnamed: true, extra: {}, pieces: [{ distance_km: 0.3 }, { distance_km: 1.5 }] };
  const osm = { osm: "homes", kind: "network", region: "World", precision_m: 50 };
  const r = fromSources(plan, [{ source: osm, features: [{ name: "Windy Hill", distance_km: 0.013, extra: {} }, row], meta: { dataset: "OpenStreetMap: residential land (completeness varies)" } }], LADDER);
  assert.deepEqual(r.presence[0].bands.map((b) => b.label), ["0–100 m", "250–500 m", "1–2 km"]);
  assert.equal(line(statementOf(r)), "none on the site; present at 0–100 m, 250–500 m and 1–2 km; nearest within 50 m (Windy Hill). Residential land in OpenStreetMap is mapped as patches, so it isn't counted.");
  assert.match(line(statementOf(r), { units: "imperial" }), /present at 0–300 ft, /);
  assert.equal(cellsOf(statementOf(r)).present_in_bands, "0–100 m; 250–500 m; 1–2 km");
  assert.match(cellsOf(statementOf(r)).qualifiers, /nearest within 50 m/);
  const p1 = pageOneOf({ checks: [r] });
  assert.deepEqual(p1.around.map((b) => b.band), ["0–100 m", "250–500 m", "1–2 km"], "page one: present in every band it's in");
  // An authoritative layer with no precision keeps the metre (NNN at 13 m).
  const nnn = fromSources({ ...plan, check: { ...plan.check, id: "bio.nnn", label: "NNN" } }, [{ source: { atlas_id: "x", kind: "network", region: "Zuid-Holland" }, features: [{ name: "P", unnamed: true, distance_km: 0.013, extra: {} }], meta: { dataset: "NNN" } }], LADDER);
  assert.match(line(statementOf(nnn)), /nearest 13 m/);
  // A run before 8 Dec (no bands) keeps its words, and isn't a change on re-run.
  const old = { ...r, presence: r.presence.map(({ bands, bands_imperial, precision_m, ...p }) => p) };
  assert.match(line(statementOf(old)), /present within 2 km, nearest 13 m \(Windy Hill\)/);
  assert.ok(sameAnswer(old, r), "bands added since aren't a change");
});

await t("a network parcel in several parts: each part has its own band (Rob, 8 Dec)", async () => {
  const { partDistancesKm } = await import("../js/relation.js");
  const site = { type: "Polygon", coordinates: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]]] };
  const sq = (x, d = 0.0005) => [[[x, 0], [x + d, 0], [x + d, d], [x, d], [x, 0]]];
  // Parts about 55 m and 1.1 km east of the site.
  const g = { type: "MultiPolygon", coordinates: [sq(0.0015), sq(0.011)] };
  const ds = partDistancesKm(site, g);
  assert.equal(ds.length, 2);
  assert.ok(ds[0] > 0.05 && ds[0] < 0.06 && ds[1] > 1.0 && ds[1] < 1.2, JSON.stringify(ds));
  const { fromSources } = await import("../js/checks.js");
  const { LADDER } = await import("../js/reach.js");
  const plan = { check: { id: "bio.nnn", label: "NNN", answer: "count_by_band", topic: "biodiversity", kind: "network" }, reach_km: 2, source: {} };
  const r = fromSources(plan, [{ source: { atlas_id: "x", kind: "network", region: "Zuid-Holland" }, features: [{ name: "P", unnamed: true, distance_km: ds[0], geometry: g, extra: {} }], meta: { dataset: "NNN" } }], LADDER, { site });
  assert.deepEqual(r.presence[0].bands.map((b) => b.label), ["0–100 m", "1–2 km"]);
});

await t("the data pack's qualifiers as columns (8 Dec): the worst query's completeness, reason and limit; blank for an old run", () => {
  const c = { id: "x", state: "found", answer: "count_by_band", count: 500, capped: true, reach_km: 2, bands: [], none_within_km: 0.1,
    sources: [{ query_completeness: "complete" }, { query_completeness: "capped", query_reason: "The service stopped at its limit, so there may be more.", service_limit: 500 }, { query_completeness: "failed", supplementary: true }] };
  const cells = cellsOf(statementOf(c));
  assert.equal(cells.query_completeness, "capped");
  assert.equal(cells.service_limit, 500);
  assert.match(cells.query_reason, /stopped at its limit/);
  assert.equal(cells.whole_within_m, 100);
  const old = cellsOf(statementOf({ ...c, sources: [{ completeness: "capped" }] }));
  assert.equal(old.query_completeness, "", "a run before 8 Dec: blank, never complete");
  assert.equal(cellsOf(statementOf({ ...c, sources: [{ query_completeness: "partial" }, { query_completeness: "failed" }] })).query_completeness, "failed");
  assert.ok(sameAnswer(c, { ...c, sources: [] }), "the query's columns aren't part of the answer");
});
await t("a link keeps the new values (8 Dec): caveat, presence bands and precision, sampled classes, the query's columns", async () => {
  const chk = { id: "c", state: "found", answer: "classes", caveat: "C.", near_sampled: true, whole_within_km: 0.1, classes: [{ label: "A", on_site: false, nearest_km: 0.3 }],
    sources: [{ dataset: "D", state: "answered", query_completeness: "capped", query_reason: "R", service_limit: 500 }],
    presence: [{ name: "N", why: "is a network of parcels", on_site: false, nearest_km: 0.2, precision_m: 50, bands: [{ from_km: 0.1, to_km: 0.25, label: "100–250 m" }] }] };
  const rec = { type: "FeatureCollection", tobler_run: { id: "r", site: { name: "S" }, flags: [], checked: [], data_gaps: [], checks: [chk] }, features: [] };
  const back = (await decodeRun(await encodeRun(slimRun(rec)))).tobler_run.checks[0];
  assert.equal(back.caveat, "C.");
  assert.equal(back.near_sampled, true);
  assert.equal(back.whole_within_km, 0.1);
  assert.deepEqual(back.presence[0].bands, chk.presence[0].bands);
  assert.equal(back.presence[0].precision_m, 50);
  assert.equal(back.sources[0].service_limit, 500);
  assert.equal(back.sources[0].query_completeness, "capped");
});

await t("a counted network is counted from the features, each once, by band (js/checks.js presenceOf)", async () => {
  const { fromSources } = await import("../js/checks.js");
  const plan = { check: { id: "community.buildings", label: "Buildings near the site (OpenStreetMap)", answer: "count_by_band", topic: "community-health", kind: "network" }, reach_km: 0.5, source: {} };
  const b = (km, i) => ({ name: "Buildings", unnamed: true, distance_km: km, around_site: false, osm: `way/${i}`, ...(km === 0 ? { relation: "within", site_share: 0.001 } : { relation: "outside" }) });
  const kms = [0, 0, 0.004, 0.05, 0.09, 0.2, 0.3, 0.31, 0.49];
  const meta = { dataset: "OpenStreetMap: buildings (completeness varies)", counted: true };
  const r = fromSources(plan, [{ source: { osm: "building", kind: "network", region: "World" }, features: kms.map(b), meta }]);
  assert.equal(r.state, "found");
  assert.equal(r.count, 0, "a network is never the check's count");
  const p = r.presence[0];
  assert.equal(p.name, "Buildings in OpenStreetMap");
  assert.deepEqual([p.counted, p.on_site_count, p.off_site_count], [true, 2, 7]);
  assert.deepEqual(p.bands.map((x) => [x.label, x.count]), [["0–100 m", 3], ["100–250 m", 1], ["250–500 m", 3]]);
  assert.equal(p.bands_imperial.reduce((t, x) => t + x.count, 0), 7, "every footprint is in one imperial band too");
  assert.equal(r.members.length, 1, "one row for them all");
  // Without the layer's say-so (residential land), bands carry no counts.
  const plain = fromSources(plan, [{ source: { osm: "homes", kind: "network", region: "World" }, features: kms.map(b), meta: { dataset: "OpenStreetMap: residential land (completeness varies)" } }]);
  assert.equal(plain.presence[0].counted, undefined);
  assert.equal(plain.presence[0].bands[0].count, undefined);
  // None in reach: none found, with nothing to count.
  const none = fromSources(plan, [{ source: { osm: "building", kind: "network", region: "World" }, features: [], meta }]);
  assert.equal(none.state, "none");
});

await t("a counted network (building footprints, 22 Dec, H19): how many on the site and in each band, and what the count isn't", async () => {
  const bands = [{ from_km: 0, to_km: 0.1, label: "0–100 m", count: 230 }, { from_km: 0.1, to_km: 0.25, label: "100–250 m", count: 1339 }];
  const imp = [{ from_km: 0, to_km: 0.09144, label: "0–300 ft", count: 189 }, { from_km: 0.09144, to_km: 0.3048, label: "300–1,000 ft", count: 1380 }];
  const p = (x) => ({ name: "Buildings in OpenStreetMap", why: "are footprints of any use", counted: true, on_site: true, on_site_count: 14, off_site_count: 1569, site_share: 0.0029, off_site: true, nearest_km: 0.005, precision_m: 50, bands, bands_imperial: imp, bands_of: 3, ...x });
  const c = (x, y = {}) => ({ id: "community.buildings", state: "found", answer: "count_by_band", count: 0, reach_km: 0.5, bands: [], presence: [p(x)], ...y });
  assert.equal(line(statementOf(c())), "14 on the site (under 1% of it); 230 at 0–100 m and 1,339 at 100–250 m. Buildings in OpenStreetMap are footprints of any use, so this isn't a count of homes.");
  assert.match(line(statementOf(c()), { units: "imperial" }), /189 at 0–300 ft and 1,380 at 300–1,000 ft/);
  // None on the site: the nearest is said. Nothing off it: said as an absence, out to the reach.
  assert.match(line(statementOf(c({ on_site: false, on_site_count: 0, site_share: undefined, nearest_km: 0.143 }))), /^none on the site; 230 at 0–100 m and 1,339 at 100–250 m; nearest 140 m\. Buildings/);
  assert.match(line(statementOf(c({ off_site: false, off_site_count: 0, nearest_km: null, bands: [], bands_imperial: [] }))), /^14 on the site \(under 1% of it\); none elsewhere within 500 m\. Buildings/);
  // From a sample (a dense town past the copy's limit): every figure is "at least", and no absence is claimed.
  const sample = line(statementOf(c({ at_least: true })));
  assert.match(sample, /^at least 14 on the site/);
  assert.match(sample, /at least 230 at 0–100 m and at least 1,339 at 100–250 m in the sample that came back\./);
  assert.doesNotMatch(line(statementOf(c({ at_least: true, bands: [], bands_imperial: [], off_site: false }))), /none elsewhere/);
  // The flag's nearest is the network's, as for residential land.
  assert.equal(nearestOf(c()).distance_km, 0);
});

await t("Fable's finished-step review (8 Dec): one wording for a near patch everywhere; empty bands; every band; a backed nearest; re-run diffs", async () => {
  const p = (x) => ({ name: "Residential land in OpenStreetMap", why: "is mapped as patches", on_site: false, off_site: true, nearest_km: 0.013, precision_m: 50, bands: [{ from_km: 0, to_km: 0.1, label: "0–100 m" }], bands_of: 5, ...x });
  const c = (x, y = {}) => ({ id: "community.homes", state: "found", answer: "count_by_band", count: 0, reach_km: 2, bands: [], presence: [p(x)], ...y });
  // The flag reads the network's nearest with its precision (nearestOf), as the card does.
  assert.equal(nearestOf(c()).precision_m, 50);
  // On the site and nowhere else, whole: an absence said plainly; from a sample, not.
  assert.match(line(statementOf(c({ on_site: true, off_site: false, site_share: 0.3, nearest_km: null, bands: [] }))), /^on the site \(30% of it\); not present elsewhere within 2 km\./);
  assert.match(line(statementOf(c({ on_site: true, site_share: 0.3, nearest_km: null, bands: [], at_least: true }))), /elsewhere, none in the sample that came back/);
  // No gap: "in every band out to 2 km".
  const all = [[0, 0.1], [0.1, 0.25], [0.25, 0.5], [0.5, 1], [1, 2]].map(([a, b]) => ({ from_km: a, to_km: b, label: `${a}-${b}` }));
  assert.match(line(statementOf(c({ bands: all }))), /present in every band out to 2 km; nearest within 50 m/);
  // A sample whose close-in answer was whole past the nearest: the nearest is backed, not "in the sample".
  assert.match(line(statementOf(c({ at_least: true, whole_within_km: 0.1 }))), /nearest within 50 m/);
  assert.doesNotMatch(line(statementOf(c({ at_least: true, whole_within_km: 0.1 }))), /nearest in the sample/);
  // A count's nearest gaining precision_m, and classes gaining per-class sampled, aren't changes on re-run.
  const old = { id: "x", state: "found", answer: "count_by_band", count: 1, reach_km: 2, bands: [], nearest: { name: "L", distance_km: 0.013 } };
  assert.ok(sameAnswer(old, { ...old, nearest: { ...old.nearest, precision_m: 50 } }));
  const oc = { id: "y", state: "found", answer: "classes", reach_km: 0.5, classes: [{ label: "A", on_site: false, nearest_km: 0.2 }] };
  assert.ok(sameAnswer(oc, { ...oc, near_sampled: true, classes: [{ ...oc.classes[0], sampled: true }] }));
});

await t("a count check's none from policy says the policy, not a search (NL national sites, 14 Dec)", () => {
  const c = { id: "bio.national-sites", label: "Nationally designated sites", answer: "count_by_band", state: "none", reach_km: 5, count: 0, bands: [],
    policy: ["the Netherlands has designated no national nature sites beyond Natura 2000"] };
  assert.equal(line(statementOf(c)), "none: the Netherlands has designated no national nature sites beyond Natura 2000");
  const { policy, ...plain } = c;
  assert.equal(line(statementOf(plain)), "none found within 5 km");
});

await t("a brought-in layer's analyst line goes through the statement: a sample is never none, and says at least (H7, 15 Dec)", () => {
  const b = { dataset: "Wrecks", publisher: "UKHO", for: "Shipwrecks", within_km: 50 };
  const near = [{ label: "E3 Troldfos 2 km", distance_km: 2 }];
  // A whole answer: the words as before the move.
  assert.equal(broughtLine({ ...b, ...broughtRead({ within_distance: 2 }) }, near), "- Wrecks (UKHO), for shipwrecks: 2 within 50 km; nearest E3 Troldfos 2 km");
  assert.equal(broughtLine({ ...b, ...broughtRead({ within_distance: 0 }) }), "- Wrecks (UKHO), for shipwrecks: none within 50 km");
  assert.equal(broughtLine({ ...b, ...broughtRead({ not_checked: "The service didn't answer. Try later." }) }), "- Wrecks (UKHO), for shipwrecks: not checked (The service didn't answer.)");
  // A sample with nothing in reach: not checked, never none (invariant 12).
  const empty = broughtLine({ ...b, ...broughtRead({ within_distance: 0, capped: "Stopped at 500." }) });
  assert.match(empty, /not checked: Stopped at 500\. None of what came back is within reach, so this isn't a clear none$/);
  assert.match(broughtLine({ ...b, ...broughtRead({ within_distance: 0, capped: true, complete_within_km: 2 }) }), /not checked: None within 2 km \(complete data\); beyond that only a sample came back$/);
  // A sample with something: at least, and its nearest is the sample's unless the close-in answer backs it.
  const r = broughtRead({ within_distance: 7, capped: true });
  assert.equal(r.at_least, true);
  assert.equal(broughtLine({ ...b, ...r }, near), "- Wrecks (UKHO), for shipwrecks: 7+ within 50 km (only a sample came back); nearest in the sample E3 Troldfos 2 km");
  assert.equal(broughtLine({ ...b, ...broughtRead({ within_distance: 7, capped: true }, 5) }, near), "- Wrecks (UKHO), for shipwrecks: 7+ within 50 km (only a sample came back; whole within 5 km); nearest E3 Troldfos 2 km");
  assert.match(broughtLine({ ...b, ...broughtRead({ within_distance: 7, capped: true }, 1) }, near), /nearest in the sample E3/);
});

await t("the analyst's check line moved to the statement without a word changed (H7, 15 Dec)", () => {
  const r = { id: "heritage.wrecks", label: "Wrecks", must: true, topic: "heritage", state: "found", answer: "count_by_band", count: 3, capped: true, reach_km: 5,
    bands: [{ from_km: 0, to_km: 5, label: "0–5 km", count: 3 }], nearest: { name: "A", distance_km: 1.2 }, partly: "SEPA: not checked (timed out)",
    sources: [{ dataset: "Wrecks", state: "found" }, { dataset: "SEPA", state: "not_checked" }] };
  const counted = [{ name: "A", distance_km: 1.2, more_parts: 1, parts_are: "parts" }];
  assert.equal(analystLine(r, { counted, nameOf: (f) => `${f.name} ${f.distance_km} km` }),
    `- [heritage.wrecks] Wrecks (must): ${checkLine(r, { nearest: false, caveat: true })}; nearest A 1.2 km (one site in 2 or more parts; this is the nearest) (partly: SEPA: not checked (timed out)) [Wrecks; SEPA: not checked]`);
  // partly travels on a classes answer too (it did before the move).
  assert.match(analystLine({ ...r, answer: "classes", classes: [], state: "none" }), /\(partly: SEPA/);
});
