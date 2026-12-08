// The video briefing (skills/video-briefing/SKILL.md): numbers said as the card shows them, the place answer in parts,
// the script built in code from real runs, and the check that reads it back. The last tests plant faults in a good
// briefing, one at a time, to see that the check catches each: a check is only worth its recall.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as U from "../js/units.js";
import { placeParts, placeWords, spokenPlace } from "../js/relevance.js";
import { buildBriefing, briefingLines, skillVersion, canBrief, findingScenes, saidName, plainName, MAX_WORDS } from "../js/briefing.js";
import { checkBriefing, spokenNumbers, shownNumbers } from "../js/briefingcheck.js";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok ${name}`); };
const ROOT = new URL("..", import.meta.url).pathname;
const skill = readFileSync(`${ROOT}skills/video-briefing/SKILL.md`, "utf8");
const lines = briefingLines(skill);
const fixture = (slug) => JSON.parse(readFileSync(`${ROOT}test/fixtures/runs/${slug}.json`, "utf8"));
const SCREENS = ["scoop-hill", "granary-wind-farm", "hackney-warehouse", "bloco-6"];
const UNITS = ["metric", "imperial", "nautical"];
const brief = (rec, units = "metric") => buildBriefing(rec, { lines, units, country: "United Kingdom", version: skillVersion(skill) });
const copy = (x) => JSON.parse(JSON.stringify(x));

test("a number is said as it is written: whole numbers, decimals digit by digit, British 'and'", () => {
  const cases = { "0": "zero", "1": "one", "21": "twenty-one", "100": "one hundred", "101": "one hundred and one", "480": "four hundred and eighty", "1,000": "one thousand",
    "1,005": "one thousand and five", "2,430": "two thousand four hundred and thirty", "4,836": "four thousand eight hundred and thirty-six", "12.6": "twelve point six",
    "0.05": "zero point zero five", "1.59": "one point five nine", "-426": "minus four hundred and twenty-six", "1,200,034": "one million two hundred thousand and thirty-four" };
  for (const [written, said] of Object.entries(cases)) assert.equal(U.sayNumber(written), said);
  for (const junk of ["", "abc", "1.2.3", "12 km", null, "1e6"]) assert.equal(U.sayNumber(junk), "", `"${junk}" isn't a number and gets no words`);
});

test("the card's own figures: sayDist and friends say exactly what the card shows (speech rounds on top, by one rule)", () => {
  // 32.5 km was said as "about thirty", 1.59 km as "a kilometre and a half", 12.55 km as "twelve".
  assert.equal(U.sayDist(32.5, "metric"), "thirty-two point five kilometres");
  assert.equal(U.sayDist(1.59, "metric"), "one point five nine kilometres");
  assert.equal(U.sayDist(12.55, "metric"), "twelve point six kilometres"); // the card rounds to 12.6; so does the voice
  assert.equal(U.sayDist(0.086, "metric"), "eighty-six metres");
  assert.equal(U.sayDist(1, "metric"), "one kilometre");
  assert.equal(U.sayDist(1.609344, "imperial"), "one mile");
  assert.equal(U.sayDist(0.0004, "imperial"), "one foot");
  assert.equal(U.sayArea(56.714, "metric"), "fifty-six point seven square kilometres");
  assert.equal(U.sayHeight(528, "imperial"), "one thousand seven hundred and thirty-two feet");
  assert.equal(U.sayDist(null), "");
});

test("an outage: three or more checks whose source didn't answer get the split and a suggestion to run again", () => {
  const rec = fixture("bloco-6"), b = brief(rec), gaps = b.scenes.find((s) => s.kind === "gaps").text;
  assert.match(gaps, /Twelve of them because OpenStreetMap didn't answer\. That's usually temporary, so it's worth running the screen again later\./);
  assert.deepEqual(checkBriefing(b, rec).problems, []);
  // Every unanswered check failed, from two different services: "all of them", and no name.
  const all = copy(rec);
  all.tobler_run.checks = all.tobler_run.checks.filter((c) => c.state !== "not_checked" || c.reason === "failed");
  all.tobler_run.checks.find((c) => c.reason === "failed").source = { publisher: "Another publisher" };
  const a = brief(all);
  assert.match(a.scenes.find((s) => s.kind === "gaps").text, /All of them because a data service didn't answer\./);
  assert.deepEqual(checkBriefing(a, all).problems, []);
  // Two failed: under the threshold, nothing said about services.
  const two = copy(rec); let k = 0;
  for (const c of two.tobler_run.checks) if (c.reason === "failed" && k++ >= 2) c.reason = "pending";
  assert.ok(!/didn't answer/.test(brief(two).scenes.find((s) => s.kind === "gaps").text));
});

test("said and shown never part: read back from the words, every distance, area and height gives the card's figure and unit", () => {
  const kms = [0, 0.0004, 0.01, 0.086, 0.11, 0.48, 0.73, 0.999, 1, 1.59, 2.34, 6.87, 12.55, 32.5, 45, 123.4, 1.609344, 1.852];
  const areas = [0.0001, 0.002, 0.009, 0.5, 0.99, 1, 18.299, 56.714, 4835.825];
  let n = 0;
  for (const units of UNITS) {
    for (const [values, show, say] of [[kms, U.dist, U.sayDist], [areas, U.area, U.sayArea], [[0, 15, 23, 83, 426, 528, 1344], U.height, U.sayHeight]]) {
      for (const v of values) {
        const shown = show(v, units), said = say(v, units);
        assert.ok(said, `${shown} has words`);
        assert.ok(!/\d/.test(said), `"${said}" holds no digits`);
        const back = spokenNumbers(said), want = shownNumbers(shown);
        assert.equal(back.length, 1, `"${said}" is one figure`);
        assert.deepEqual({ text: back[0].text, unit: back[0].unit }, want[0], `"${said}" reads back as ${shown}`);
        n++;
      }
    }
  }
  assert.ok(n > 90);
});

test("a bare 'one' that counts nothing isn't a figure; counts of flags and checks are", () => {
  assert.deepEqual(spokenNumbers("One concern: at least one on the site. The report lists every one."), []);
  assert.deepEqual(spokenNumbers("It raised twelve flags: eight on the site or at its edge, and four further out.").map((x) => x.num), [12, 8, 4]);
  assert.deepEqual(spokenNumbers("One check couldn't be answered.").map((x) => x.num), [1]);
});

test("where a flag is: the parts agree with the card's words on every flag of every real run, in every unit set", () => {
  let n = 0;
  for (const slug of SCREENS) for (const f of fixture(slug).tobler_run.flags) for (const units of UNITS) {
    const p = placeParts(f), card = placeWords(f, (km) => U.dist(km, units)), said = spokenPlace(f, (km) => U.sayDist(km, units));
    if (p.kind === "on") assert.ok(/on the site|crossing|covering/.test(card) && !/from the edge/.test(card) && /on the site/.test(said), `${slug} ${f.id}: ${card}`);
    if (p.kind === "edge") assert.ok(/at the site's edge/.test(card) && /at the site's edge/.test(said), `${slug} ${f.id}: ${card}`);
    if (p.kind === "search") assert.ok(/in the search area/.test(card) && /in the search area/.test(said));
    if (p.kind === "away") {
      assert.ok(card.endsWith(`${U.dist(p.km, units)} from the edge`) && said.endsWith(`${U.sayDist(p.km, units)} from the edge`), `${slug} ${f.id}: ${card} / ${said}`);
      assert.equal(/nearest/.test(card), p.many); assert.equal(/nearest/.test(said), p.many);
    }
    if (!p.kind) assert.equal(card, "");
    assert.equal(/at least one/.test(card), p.many && p.kind !== "away", `${slug} ${f.id}: "at least one" in step`);
    n++;
  }
  assert.ok(n >= 100);
});

test("names: said only when real; monuments and numbered areas read as a person would say them", () => {
  assert.equal(plainName("Laverhay Cottage, enclosure 480m NNE of"), "Enclosure near Laverhay Cottage");
  assert.equal(plainName("02. Talla- Hart fell"), "Talla–Hart fell");
  const f = { what: "Lakes, ponds and reservoirs", relevance: { label: "Lakes, ponds and reservoirs" } };
  for (const generic of ["Water body", "Gas pipeline", "Wind turbine", "Substation", "Railway", "Power line (132 kV)", "Homes (residential land)", "Ancient Woodland Inventory, Scotland (NatureScot)", "A836", "Laverhay Cottage, enclosure 480m NNE of", ""]) assert.equal(saidName(generic, f), "", generic);
  for (const real of ["Dryfe Water", "River Tweed", "Castle Loch, Lochmaben", "SpaMedica", "North London line", "02. Talla- Hart fell"]) assert.ok(saidName(real, f), real);
});

test("an area budget has no briefing; a screen does", () => {
  assert.equal(canBrief(fixture("flats-at-almond-vale")), false);
  assert.throws(() => brief(fixture("flats-at-almond-vale")), /no briefing/);
  for (const slug of SCREENS) assert.equal(canBrief(fixture(slug)), true);
});

test("real runs: every flag once, every unanswered check counted, the check passes, in every unit set", () => {
  for (const slug of SCREENS) for (const units of UNITS) {
    const rec = fixture(slug), b = brief(rec, units), r = rec.tobler_run;
    const res = checkBriefing(b, rec);
    assert.deepEqual(res.problems, [], `${slug} ${units}`);
    assert.deepEqual(b.scenes.flatMap((s) => s.flags).sort(), r.flags.map((f) => f.id).sort(), `${slug}: every flag once`);
    const gaps = b.scenes.find((s) => s.kind === "gaps");
    assert.equal(gaps.cards.length + (gaps.more || 0), r.checks.filter((c) => c.state === "not_checked").length);
    assert.ok(b.scenes.indexOf(gaps) === b.scenes.length - 2, "not checked comes just before the close");
    assert.ok(b.words <= MAX_WORDS, `${slug} ${units}: ${b.words} words`);
    assert.ok(b.seconds <= 180, `${slug} ${units}: ${b.seconds} s`);
    assert.ok(b.scenes.length >= 5 && b.scenes.length <= 11, `${slug}: ${b.scenes.length} scenes`);
    const text = b.scenes.map((s) => s.text).join(" ");
    assert.ok(!/nearest town|Dumfries|Inverness/i.test(text), "no nearest town (known fault 5)");
    assert.ok(!/\[\s*-?\d+\.\d+\s*,/.test(JSON.stringify(b)), "no coordinate pairs");
    assert.ok(!/georef\.zip|EPSG/.test(JSON.stringify(b)), "no file names or codes from how the site was found");
  }
});

test("the same record gives the same briefing; changing units changes figures, not which flags or scenes", () => {
  for (const slug of SCREENS) {
    const rec = fixture(slug);
    assert.deepEqual(brief(rec), brief(copy(rec)));
    const m = brief(rec, "metric"), i = brief(rec, "imperial");
    assert.deepEqual(m.scenes.map((s) => [s.kind, s.title, s.flags]), i.scenes.map((s) => [s.kind, s.title, s.flags]));
  }
  const m = brief(fixture("hackney-warehouse"), "metric"), i = brief(fixture("hackney-warehouse"), "imperial");
  assert.match(m.scenes.map((s) => s.text).join(" "), /ten metres from the edge/);
  assert.match(i.scenes.map((s) => s.text).join(" "), /thirty-three feet from the edge/);
});

test("Scoop Hill reads as the record does", () => {
  const b = brief(fixture("scoop-hill")), text = b.scenes.map((s) => s.text).join(" ");
  // The facts, whatever the wording.
  assert.match(text, /Tobler (ran|worked through) forty-one checks/);
  assert.match(text, /twelve flags: eight on the site or at its edge, and four further out\. Seven checks couldn't be answered/);
  assert.match(text, /Special Areas of Conservation: the nearest, River Tweed, is about one point six kilometres from the edge\./);
  assert.ok(b.scenes.flatMap((s) => s.cards).some((c) => /1\.59 km/.test(c.shown)), "the card keeps the true 1.59 km");
  assert.match(text, /Tobler measured every distance and count from published data\. AI wrote the short descriptions of each finding\./);
  assert.ok(!/didn't answer|again later/.test(text), "one failed check: no outage hint");
  assert.match(text, /Homes: the nearest is eighty-six metres from the edge\./);
  assert.match(text, /[Nn]ot checked doesn't mean nothing there\./);
  // Each topic scene opens with a link that names only its topics.
  assert.deepEqual(b.scenes.filter((s) => s.kind === "findings").map((s) => s.sentences[0].text), ["Starting with biodiversity.", "Next, heritage, hazards and water.", "Turning to material assets.", "Moving on to land use, community and landscape."]);
  assert.deepEqual(b.scenes.map((s) => s.kind), ["title", "site", "stats", "findings", "findings", "findings", "findings", "gaps", "end"]);
});

test("grouping: a topic with two flags gets a scene, single-flag topics share one (three at most), order kept", () => {
  const f = (id, theme) => ({ id, theme });
  const g = findingScenes([f("1", "biodiversity"), f("2", "heritage"), f("3", "biodiversity"), f("4", "water"), f("5", "hazards"), f("6", "land-use"), f("7", "heritage")]);
  assert.deepEqual(g.map((x) => x.flags.map((y) => y.id)), [["1", "3"], ["2", "7"], ["4", "5", "6"]]);
  const many = findingScenes(Array.from({ length: 6 }, (_, i) => f(String(i), "water")));
  assert.deepEqual(many.map((x) => x.flags.length), [4, 2]);
});

// A small made-up run, for the shapes the fixtures don't have.
const tiny = (over = {}) => ({ type: "FeatureCollection", features: [], tobler_run: { id: "R9", kind: "ntr-screen", order: "relevance", site: { name: "Field 12", area_km2: 0.4, asset_label: "solar farm", asset_type: "solar" },
  elevation: { min_m: 12, max_m: 40 }, flags: [], checks: [{ id: "a.one", label: "Listed buildings", state: "none_found", must: true }], decision: null, ...over } });

test("edges: no flags, one flag, one check, all answered, a search area, no elevation, a general screen", () => {
  let rec = tiny(), b = brief(rec);
  assert.deepEqual(checkBriefing(b, rec).problems, []);
  const text = (x) => x.scenes.map((s) => s.text).join(" ");
  assert.match(text(b), /Tobler (?:ran|worked through) one check(?: here)?\. It raised no flags from the checks it could answer\. Every check was answered\./);
  assert.match(text(b), /Every check was answered\. .*Nothing went unanswered\. The report lists the topics Tobler has no check for\./);
  assert.ok(b.scenes.some((s) => s.kind === "gaps"), "the not-checked scene is there even with nothing unanswered");
  assert.match(text(b), /^Field 12: a desk screen for a solar farm in the United Kingdom\./);

  const flag = (id, cls, km, more = {}) => ({ id, theme: "heritage", what: "Listed buildings", concern: "change to their setting", relevance: { class: cls, distance_km: km, label: "Listed buildings", ...more }, evidence: [] });
  rec = tiny({ flags: [flag("F-01", "in_range", 0.3)], checks: [{ id: "a.one", label: "Listed buildings", state: "found" }, { id: "b.two", label: "Flood zones (rivers and sea)", state: "not_checked", must: true, why: "The service timed out." }] });
  b = brief(rec);
  assert.deepEqual(checkBriefing(b, rec).problems, []);
  assert.match(text(b), /It raised one flag, beyond the site's edge\. One check couldn't be answered[.;]/);
  assert.match(text(b), /Listed buildings: three hundred metres from the edge\. (The concern|Why it matters|What to watch for): change to their setting\./);
  assert.equal(b.scenes.find((s) => s.kind === "gaps").cards[0].shown, "Not checked (a must-check): The service timed out");

  rec = tiny({ flags: [flag("F-01", "in_search_area", 0), flag("F-02", "on_site", 0, { relation: "within" })], elevation: null, site: { name: "Somewhere", area_km2: 3, asset_label: "general (no asset type)", asset_type: "general" } });
  b = brief(rec);
  assert.deepEqual(checkBriefing(b, rec).problems, []);
  assert.match(text(b), /^Somewhere: a general desk screen in the United Kingdom\./);
  assert.match(text(b), /It raised two flags, all in the search area or at its edge\./);
  assert.match(text(b), /Listed buildings: in the search area\./);
  assert.ok(!/Height/.test(JSON.stringify(b)), "no height card without elevation");
});

test("the analyst's words are used only when they hold no figure and place nothing", () => {
  const rec = tiny({ flags: [{ id: "F-01", theme: "material-assets", what: "132 kV power line next to the site", concern: "a 30 m clearance may apply; outage risk", relevance: { class: "in_range", distance_km: 0.2, label: "Overhead power lines" }, evidence: [] }] });
  const b = brief(rec), text = b.scenes.map((s) => s.text).join(" ");
  assert.deepEqual(checkBriefing(b, rec).problems, []);
  assert.match(text, /Overhead power lines: two hundred metres from the edge\./);
  assert.ok(!/clearance|next to/.test(text));
});

test("the voice rounds to two significant figures and says 'about' when that changes the figure; the card doesn't round", () => {
  const cases = { "3.86 km": ["3.9 km", "about three point nine kilometres"], "482 m": ["480 m", "about four hundred and eighty metres"],
    "231 m": ["230 m", "about two hundred and thirty metres"], "87 m": ["87 m", "eighty-seven metres"], "45 km": ["45 km", "forty-five kilometres"],
    "996 m": ["996 m", "nine hundred and ninety-six metres"], "12.7 km": ["13 km", "about thirteen kilometres"], "2,350 ft": ["2,400 ft", "about two thousand four hundred feet"],
    "0.46 mi": ["0.46 mi", "zero point four six miles"], "10.3 km²": ["10 km²", "about ten square kilometres"] };
  for (const [shown, [text, said]] of Object.entries(cases)) {
    assert.equal(U.speechFigure(shown).text, text, shown);
    assert.equal(U.sayRounded(shown), said, shown);
  }
  // Never across a band of the distance ladder: 2.04 km would be "about two", which is the 1 to 2 km band.
  const b = brief(tiny({ flags: [{ id: "F-1", theme: "heritage", what: "Listed buildings", relevance: { class: "in_range", distance_km: 2.04, label: "Listed buildings" }, evidence: [] }] }));
  const text = b.scenes.map((s) => s.text).join(" ");
  assert.match(text, /two point zero four kilometres from the edge/);
  assert.ok(!/about two kilometres/.test(text));
  // And the check catches it if a writer did: "about two" is the right two figures, but the wrong band.
  const rec = tiny({ flags: [{ id: "F-1", theme: "heritage", what: "Listed buildings", relevance: { class: "in_range", distance_km: 2.04, label: "Listed buildings" }, evidence: [] }] });
  assert.deepEqual(checkBriefing(b, rec).problems, []);
  const x = b.scenes.flatMap((s) => s.sentences).find((y) => /two point zero four/.test(y.text));
  x.text = x.text.replace("two point zero four", "about two");
  assert.ok(checkBriefing(b, rec).problems.some((p) => /another distance band/.test(p)));
});

test("the nearest town: only from GeoNames, in the site's country, within 30 km, from the middle of the site", () => {
  const town = (over = {}) => ({ name: "Moffat", country: "United Kingdom", distance_km: 6.5, from: "centre", source: "GeoNames (geonames.org, CC BY 4.0), places of 1,000 people or more", ...over });
  const site = (t) => ({ name: "Field 12", area_km2: 0.4, asset_label: "solar farm", asset_type: "solar", nearest_town: t });
  const said = (b) => b.scenes.flatMap((s) => s.sentences).find((x) => x.town);
  let rec = tiny({ site: site(town()) }), b = brief(rec);
  assert.deepEqual(checkBriefing(b, rec).problems, []);
  assert.match(said(b).text, /^(?:The nearest town is Moffat|Moffat is the nearest town), six point five kilometres from the middle of the site\.$/);
  assert.equal(b.scenes.find((s) => s.kind === "site").cards.at(-1).shown, "Moffat, 6.5 km");
  rec = tiny({ site: site(town({ distance_km: 19.66 })) }); b = brief(rec);
  assert.deepEqual(checkBriefing(b, rec).problems, []);
  assert.match(said(b).text, /about twenty kilometres from the middle/);
  for (const t of [town({ source: "Natural Earth" }), town({ country: "Ireland" }), town({ distance_km: 31 }), undefined]) {
    assert.equal(said(brief(tiny({ site: site(t) }))), undefined, JSON.stringify(t));
  }
  // The check: a town the record doesn't hold, or holds from Natural Earth, is caught.
  rec = tiny({ site: site(town()) }); b = copy(brief(rec));
  said(b).text = said(b).text.replace("Moffat", "Dumfries");
  for (const s of b.scenes) s.text = s.sentences.map((x) => x.text).join(" ");
  assert.ok(!checkBriefing(b, rec).ok, "another town's name");
  const old = tiny({ site: site(town({ source: "Natural Earth" })) }), ob = copy(brief(rec));
  assert.ok(!checkBriefing(ob, old).ok, "a town from a record that holds it from Natural Earth");
});

test("planted faults: the check catches every one", () => {
  const rec = fixture("scoop-hill"), good = brief(rec);
  assert.deepEqual(checkBriefing(good, rec).problems, []);
  const find = (b, re) => { for (const s of b.scenes) for (const x of s.sentences) if (re.test(x.text)) return [s, x]; throw new Error(`no sentence matches ${re}`); };
  const FAULTS = {
    "a looser number": (b) => { const [, x] = find(b, /about one point six kilometres/); x.text = x.text.replace("about one point six", "about one and a half"); },
    "rounded the wrong way": (b) => { const [, x] = find(b, /about one point six kilometres/); x.text = x.text.replace("one point six", "one point five"); },
    "rounded harder than the rule": (b) => { const [, x] = find(b, /about one point six kilometres/); x.text = x.text.replace("about one point six", "about two"); },
    "rounded without saying about": (b) => { const [, x] = find(b, /about one point six kilometres/); x.text = x.text.replace("about one point six", "one point six"); },
    "'about' on an exact figure": (b) => { const [, x] = find(b, /eighty-six metres/); x.text = x.text.replace("eighty-six", "about eighty-six"); },
    "a service blamed for one failure": (b) => { const s = b.scenes.find((x) => x.kind === "gaps"); s.sentences.splice(1, 0, { text: "Five of them because OpenStreetMap didn't answer.", card: null, flag: null, shown: ["5"] }); },
    "a wrong number": (b) => { const [, x] = find(b, /eighty-six metres/); x.text = x.text.replace("eighty-six", "ninety-six"); },
    "the wrong unit": (b) => { const [, x] = find(b, /eighty-six metres/); x.text = x.text.replace("metres", "kilometres"); },
    "a figure in digits": (b) => { const [, x] = find(b, /eighty-six metres/); x.text = x.text.replace("eighty-six metres", "86 m"); },
    "two flags' distances swapped": (b) => { const [, a] = find(b, /River Tweed/), [, c] = find(b, /Castle Loch/); const t = a.text; a.text = c.text.replace("Special Protection Areas", "Special Areas of Conservation"); c.text = t.replace("Special Areas of Conservation", "Special Protection Areas"); },
    "a thing moved onto the site": (b) => { const [, x] = find(b, /Homes: the nearest is/); x.text = "Homes: on the site."; },
    "a thing moved off the site": (b) => { const [, x] = find(b, /Ancient Woodland Inventory: on the site/); x.text = "Ancient Woodland Inventory: eighty-six metres from the edge."; },
    "an absence claimed": (b) => { const [s] = find(b, /Gas pipelines/); s.sentences.push({ text: "No other pipelines were found nearby.", card: null, flag: null, shown: [] }); },
    "an absence in the not-checked scene": (b) => { const [, x] = find(b, /They include/); x.text = "Nothing was found for wind turbines."; },
    "a rating": (b) => { const [, x] = find(b, /concern: habitat loss/); x.text = "This is a high-risk constraint."; },
    "a place in a concern": (b) => { const [, x] = find(b, /concern: habitat loss/); x.text = "One concern: habitat loss next to the site."; },
    "a figure in a concern": (b) => { const [, x] = find(b, /concern: habitat loss/); x.text = "One concern: habitat loss within five hundred metres."; },
    "a flag dropped": (b) => { const s = b.scenes.find((x) => x.kind === "findings"); const id = s.flags.pop(); s.cards = s.cards.filter((c) => c.flag !== id); s.sentences = s.sentences.filter((x) => x.flag !== id); },
    "a flag said twice": (b) => { const s = b.scenes.filter((x) => x.kind === "findings"); s[1].flags.push(s[0].flags[0]); },
    "a flag that isn't in the record": (b) => { b.scenes.find((x) => x.kind === "findings").flags.push("F-99"); },
    "a card with another figure": (b) => { const s = b.scenes.find((x) => x.cards.some((c) => /1\.59 km/.test(c.shown))); const c = s.cards.find((k) => /1\.59 km/.test(k.shown)); c.shown = c.shown.replace("1.59", "1.5"); },
    "the not-checked scene removed": (b) => { b.scenes = b.scenes.filter((s) => s.kind !== "gaps"); },
    "the not-checked scene moved to the end": (b) => { const g = b.scenes.find((s) => s.kind === "gaps"); b.scenes = [...b.scenes.filter((s) => s !== g), g]; },
    "an unanswered check left out": (b) => { b.scenes.find((s) => s.kind === "gaps").more -= 1; },
    "an answered check called not checked": (b) => { b.scenes.find((s) => s.kind === "gaps").cards[0].gap = "bio.national-sites"; },
    "a softened not-checked card": (b) => { b.scenes.find((s) => s.kind === "gaps").cards[0].shown = "None found"; },
    "the count of flags changed": (b) => { b.scenes.find((s) => s.kind === "stats").stats.flags = 11; },
    "the wrong count said": (b) => { const [, x] = find(b, /It raised twelve flags/); x.text = x.text.replace("twelve", "ten"); },
    "the nearest town": (b) => { b.scenes[1].sentences.push({ text: "The nearest town is Dumfries.", card: null, flag: null, shown: [] }); },
    "the area changed": (b) => { b.scenes[1].cards[0].shown = "57 km²"; },
    "a coordinate on a card": (b) => { b.scenes[1].cards.push({ label: "Centre", shown: "55.3021, -3.3312", topic: null }); },
    "another run's briefing": (b) => { b.run = "R2"; },
    "too long": (b) => { const e = b.scenes.at(-1); for (let i = 0; i < 12; i++) e.sentences.push({ text: "This is a desk screen and not a survey of the ground.", card: null, flag: null, shown: [] }); },
  };
  const missed = [];
  for (const [name, plant] of Object.entries(FAULTS)) {
    const b = copy(good); plant(b);
    for (const s of b.scenes) s.text = s.sentences.map((x) => x.text).join(" ");
    if (checkBriefing(b, rec).ok) missed.push(name);
  }
  assert.deepEqual(missed, [], `of ${Object.keys(FAULTS).length} planted faults`);
  console.log(`   ${Object.keys(FAULTS).length} planted faults, all caught`);
});

test("wordings: the same record always gives the same script; another run picks other wordings; a repeated line changes wording; every wording has the same slots", () => {
  const rec = fixture("scoop-hill");
  assert.deepEqual(brief(rec).scenes.map((s) => s.text), brief(copy(rec)).scenes.map((s) => s.text));
  const scripts = new Set(["R1", "R2", "R3", "R4", "R5", "R6"].map((id) => { const r = copy(rec); r.tobler_run.id = id; return brief(r).scenes.map((s) => s.text).join(" "); }));
  assert.ok(scripts.size >= 4, `six run ids gave only ${scripts.size} different scripts`);
  // Same facts every time: the check passes for each.
  for (const id of ["R1", "R2", "R3"]) { const r = copy(rec); r.tobler_run.id = id; assert.deepEqual(checkBriefing(brief(r), r).problems, []); }
  // Two concerns in a row never use the same wording.
  const said = brief(rec).scenes.flatMap((s) => s.sentences).filter((x) => x.part === "concern").map((x) => x.text.split(":")[0]);
  for (let i = 1; i < said.length; i++) assert.notEqual(said[i], said[i - 1], `concern ${i} repeats "${said[i]}"`);
  const slots = (t) => [...String(t).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  for (const [k, v] of Object.entries(lines)) if (Array.isArray(v) && k !== "close") for (const w of v) assert.equal(slots(w), slots(v[0]), `${k}: "${w}" has other slots`);
});

test("the skill's lines hold no fact of their own", () => {
  for (const [k, v] of Object.entries(lines)) for (const line of [].concat(typeof v === "object" && !Array.isArray(v) ? Object.values(v) : v)) {
    if (k === "version") continue;
    assert.ok(!/\d/.test(line), `${k}: a figure in a pattern`);
  }
  assert.equal(skillVersion(skill), "1.3-draft");
});

console.log(`${passed} briefing tests passed`);

// A designation's own name may hold rating words; saying it isn't a rating (4 Dec, Rob's briefing refused itself).
{
  const B = await import("../js/briefing.js");
  const r = { checks: [{ id: "hazards.coal-mining", label: "Coal mining: development high risk area", source: { dataset: "Coal Development High Risk Area, Great Britain (Mining Remediation Authority)" } }], flags: [] };
  const names = B.publishedNames(r);
  assert.equal(B.saysRating("Coal Development High Risk Area: on the site.", names), false, "the dataset's own name");
  assert.equal(B.saysRating("The development high risk area: at the site's edge.", names), false, "the check's own label");
  assert.equal(B.saysRating("A high-risk constraint on the site.", names), true, "a rating of its own is still caught");
  assert.equal(B.saysRating("Coal Development High Risk Area: a high risk for the scheme.", names), true, "a rating said beside the name is still caught");
  assert.equal(B.saysRating("Coal Development High Risk Area: on the site.", []), true, "without the record's names, it's caught");
  console.log("ok - briefing: published names with rating words aren't ratings");
}

test("a flag under its layer's precision (OpenStreetMap, 50 m) says 'within fifty metres of the edge' and plays (8 Dec)", () => {
  for (const units of ["metric", "imperial"]) {
    const rec = fixture("scoop-hill");
    const run = rec.tobler_run;
    const f = run.flags.find((x) => x.relevance?.distance_km > 0 && !(x.evidence || []).length === false) || run.flags.find((x) => x.relevance?.distance_km > 0);
    f.relevance = { ...f.relevance, class: "at_edge", distance_km: 0.013, precision_m: 50 };
    for (const e of f.evidence || []) if (e.distance_km != null) Object.assign(e, { distance_km: 0.013, precision_m: 50 });
    const b = brief(rec, units);
    const text = b.scenes.map((s) => s.text).join(" ");
    assert.match(text, units === "metric" ? /within fifty metres of the edge/ : /within (a hundred and sixty|one hundred and sixty) feet of the edge/, text.slice(0, 0));
    assert.deepEqual(checkBriefing(b, rec).problems, [], units);
  }
});
