// Headless browser check of two small things from Rob's Miri log (18 Nov): picking from the choices shows the
// person a name, not a candidate id, while the analyst still gets the id; and the scale bar sits below the zoom
// buttons. Model scripted, no network, no cost.
// Run: python3 -m http.server 8000 (in the repo), then node scripts/browser-choice.mjs [chrome path].
import { chromium } from "playwright-core";
import { goPlan } from "./plan-go.mjs";

const CHROME = process.argv[2] || "/usr/bin/google-chrome";
const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const results = [];
const check = (ok, what) => results.push(`${ok ? "PASS" : "FAIL"} ${what}`);

const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route(/openfreemap|nominatim|wikidata|overpass/, (r) => r.abort());
const sent = [];
// Scripted replies, oldest first; when the queue is empty the model just says "Done."
const queue = [];
const msg = (content, stop = "end_turn") => ({ id: "m", type: "message", role: "assistant", stop_reason: stop, content, usage: { input_tokens: 1, output_tokens: 1 } });
await page.route(/tobler-api.*\/v1\/messages/, (r) => {
  sent.push(JSON.parse(r.request().postData()));
  const body = JSON.parse(r.request().postData());
  let next = queue.shift() || msg([{ type: "text", text: "Done." }]);
  if (typeof next === "function") next = next(JSON.stringify(body.messages.at(-1).content));
  // { fail: true }: the model call fails (a server error), as a turn that breaks part way.
  if (next?.fail) return r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { message: "Internal server error" } }) });
  r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(next) });
});
await page.goto("http://localhost:8000/");
await page.waitForFunction(() => window.__ws?.map?.loaded?.() || document.querySelector(".maplibregl-canvas"), null, { timeout: 30000 });
await page.waitForTimeout(1500);

// The scale bar below the zoom buttons.
const pos = await page.evaluate(() => {
  const r = (s) => document.querySelector(s)?.getBoundingClientRect();
  const z = r(".maplibregl-ctrl-zoom-out"), s = r(".maplibregl-ctrl-scale");
  return z && s ? { zoomBottom: z.bottom, scaleTop: s.top } : null;
});
check(pos && pos.scaleTop >= pos.zoomBottom, `desktop: scale bar below the zoom buttons (${JSON.stringify(pos)})`);

// A pick from the choices.
const cand = (id, name, lon, lat) => ({ id, name, type: "place: city", geometry: { type: "Point", coordinates: [lon, lat] }, source: { publisher: "OpenStreetMap contributors", title: "Nominatim search", url: "https://www.openstreetmap.org", licence: "ODbL 1.0" } });
await page.evaluate(([a, b]) => window.__ws.host.offerChoices({ choices: [a, b], recommended: a, reason: "The city most people mean." }), [cand("C29", "Miri", 113.988, 4.394), cand("C30", "Miri Division", 114, 4)]);
await page.waitForSelector('.choices [data-op="use"]', { state: "visible" });
await page.click('.choices [data-op="use"]');
await page.waitForFunction(() => document.querySelectorAll(".msg.analyst").length && !document.querySelector(".msg.analyst:last-child")?.textContent.includes("Thinking"), null, { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(500);
const bubble = await page.evaluate(() => [...document.querySelectorAll(".msg.user")].at(-1)?.textContent || "");
check(bubble === "Use Miri (OpenStreetMap contributors).", `the person's message names the pick, no id ("${bubble}")`);
const toModel = JSON.stringify(sent.at(-1)?.messages?.at(-1)?.content || "");
check(/candidate C29/.test(toModel) && /match named_place/.test(toModel), "the analyst still gets the candidate id and how to build it");
// The analyst removes places (Ben Nevis log, 20 Nov): its own proposal unasked; an accepted place only when asked.
const box = (x, y) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[x, y], [x + 0.05, y], [x + 0.05, y + 0.03], [x, y + 0.03], [x, y]]] } });
await page.evaluate(([a, b]) => {
  const h = window.__ws.host;
  h.addPlace({ feature: a, origin: { method: "words", words: "Ben Nevis", confidence: "low", steps: ["point"], checks: [] }, name: "Ben Nevis" });
  const k = h.addPlace({ feature: b, origin: { method: "words", words: "Ben Nevis SAC", confidence: "medium", steps: ["outline of Ben Nevis"], checks: [] }, name: "Ben Nevis SAC" });
  k.status = "accepted";
}, [box(-5.0, 56.79), box(-4.95, 56.81)]);
const use = (id, name, input) => ({ type: "tool_use", id, name, input });
const turn = async (text) => {
  const before = await page.evaluate(() => document.querySelectorAll(".msg.analyst").length);
  await page.fill("#say", text);
  await page.click("button.send");
  await page.waitForFunction((n) => document.querySelectorAll(".msg.analyst").length > n && !document.querySelector("#ask")?.classList.contains("busy"), before, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
};
queue.push(msg([use("t1", "remove_place", { place: "Ben Nevis", reason: "a duplicate of mine" }), use("t2", "remove_place", { place: "Ben Nevis SAC", reason: "tidying" })], "tool_use"), msg([{ type: "text", text: "Removed my duplicate." }]));
await turn("Thanks, that looks right.");
let state = await page.evaluate(() => ({ names: window.__ws.host.places().map((p) => p.name), gone: [...document.querySelectorAll(".gone .summary")].map((e) => e.textContent) }));
check(!state.names.includes("Ben Nevis") && state.gone.some((t) => /Removed by Tobler: a duplicate of mine/.test(t)), `its own proposal is removed and its card says so (${JSON.stringify(state)})`);
check(state.names.includes("Ben Nevis SAC"), "an accepted place stays when the person didn't ask");
// A deleted shape's card folds to one line (Rob, 14 Dec, R18): its name and why, nothing else.
const gone = await page.evaluate(() => { const c = document.querySelector(".shape.gone"); const r = c?.getBoundingClientRect();
  return c && { h: Math.round(r.height), shown: [...c.children].filter((e) => getComputedStyle(e).display !== "none").map((e) => e.tagName.toLowerCase()), title: c.title }; });
check(gone && gone.h <= 44 && gone.shown.join() === "header,p,button" && /Ben Nevis: Removed by Tobler/.test(gone.title), `a removed shape's card is one line, with its Undo (${JSON.stringify(gone)})`);
if (process.env.SHOTS) {
  await page.evaluate(() => document.querySelector(".shape.gone").scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${process.env.SHOTS}/choice-gone-desktop.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.getElementById("panel")?.classList.remove("collapsed"); document.querySelector(".shape.gone").scrollIntoView({ block: "center" }); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/choice-gone-phone.png` });
  await page.setViewportSize({ width: 1280, height: 820 });
}
const toolResults = JSON.stringify(sent.at(-1)?.messages?.at(-1)?.content || "");
check(/remove it only when they ask/.test(toolResults), "the analyst is told why the accepted place stayed");
// Asked by name first, then gone on a yes (F132, 24 Dec; the rest of the rule: browser-flow).
queue.push(msg([use("t3", "remove_place", { place: "Ben Nevis SAC", reason: "the person asked" })], "tool_use"));
await turn("Please remove Ben Nevis SAC.");
state = await page.evaluate(() => ({ names: window.__ws.host.places().map((p) => p.name), asks: document.querySelector(".remove-card p")?.textContent || "" }));
check(state.names.includes("Ben Nevis SAC") && /^Remove Ben Nevis SAC \(/.test(state.asks), `an accepted place is asked about by name before it goes (${JSON.stringify(state)})`);
queue.push(msg([use("t3a", "remove_place", { place: "Ben Nevis SAC", reason: "the person asked" })], "tool_use"), msg([{ type: "text", text: "Removed." }]));
await turn("Yes.");
state = await page.evaluate(() => window.__ws.host.places().map((p) => p.name));
check(!state.includes("Ben Nevis SAC"), `and goes on a yes (${JSON.stringify(state)})`);

// A failed turn says "Nothing was changed" only when nothing was (Tidy, 16 Dec): a lookup then a failure is nothing;
// a place removed then a failure isn't, and what ran stays readable under "How I worked this out".
const lastReply = () => page.evaluate(() => { const r = [...document.querySelectorAll(".msg.analyst")].at(-1); return { text: r?.querySelector("p")?.textContent || "", error: !!r?.classList.contains("error"), trace: !!r?.querySelector("details.trace") }; });
queue.push({ fail: true });
await turn("What's here?");
let failed = await lastReply();
check(failed.error && /Nothing was changed by this request/.test(failed.text), `a failure with nothing run says nothing was changed (${JSON.stringify(failed)})`);
await page.evaluate((a) => window.__ws.host.addPlace({ feature: a, origin: { method: "drawn" }, name: "Spare" }), box(-4.8, 56.8));
queue.push(msg([use("t3b", "remove_place", { place: "Spare", reason: "the person asked" })], "tool_use"));
await turn("Remove Spare.");
queue.push(msg([use("t3c", "remove_place", { place: "Spare", reason: "the person asked" })], "tool_use"), { fail: true });
await turn("Yes, and tell me what's left.");
failed = await lastReply();
const spareGone = await page.evaluate(() => !window.__ws.host.places().some((p) => p.name === "Spare"));
check(spareGone && failed.error && !/Nothing was changed/.test(failed.text) && /may have been done/.test(failed.text) && failed.trace, `a failure after a removal doesn't say nothing changed, and shows the steps (${JSON.stringify(failed)})`);

// A place and an activity in one message (Rob, 24 Nov): "screen a warehouse location in Livingston". The analyst
// finds Livingston and tries to screen it straight away; the screen is held until the person has seen the place.
await page.route(/nominatim/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
  body: JSON.stringify([{ osm_type: "relation", osm_id: 1, lat: "55.886", lon: "-3.522", category: "place", type: "town", name: "Livingston", display_name: "Livingston, West Lothian, Scotland, United Kingdom", importance: 0.6, address: { country: "United Kingdom" } }]) }));
let placeName = "";
queue.push(
  msg([use("t4", "find_place", { query: "Livingston" })], "tool_use"),
  (last) => msg([use("t5", "make_place", { anchor: (last.match(/C\d+/) || [])[0], shape: "circle", radius_km: 3, words: "a warehouse location in Livingston", match: "named_place", reason: "the town named" })], "tool_use"),
  (last) => { placeName = (last.match(/\\"place\\":\\"([^\\]+)/) || last.match(/\\"name\\":\\"([^\\]+)/) || [])[1] || "Livingston"; return msg([use("t6", "screen_site", { place: placeName, asset_type: "other", planned: "a warehouse" })], "tool_use"); },
);
await turn("I would like to screen a warehouse location in Livingston");
// The hold ends the turn and code writes the question (25 Nov): the analyst isn't asked again.
const held = JSON.stringify(await page.evaluate(() => window.toblerLog.at(-1).events.find((e) => e.tool === "screen_site")?.output || null));
const heldReplyText = await page.evaluate(() => [...document.querySelectorAll(".msg.analyst")].at(-1)?.textContent || "");
const heldLog = await page.evaluate(() => ({ reply: window.toblerLog.at(-1).reply || "", shown: window.toblerLog.at(-1).shown, plan: !!document.querySelector(".plan-card:not(.done)") }));
check(queue.length === 0 && heldLog.plan && heldLog.shown === "" && !/on the card above/.test(heldReplyText) && /^How I worked this out/.test(heldReplyText) && /^The plan for .* is on the card above\. Run it from there, or tell me what to change\./.test(heldLog.reply), `code asks, on the plan's card; nothing is said twice under it, and the log keeps the reply (${heldReplyText.slice(0, 120)})`);
const lv = await page.evaluate(() => ({ runs: document.querySelectorAll(".run").length, proposed: window.__ws.host.places().filter((p) => p.status === "proposed").map((p) => p.name), trace: [...document.querySelectorAll(".trace li")].map((li) => li.textContent).join(" | ") }));
check(/"held":"plan"/.test(held) && /"proposed":true/.test(held), `the screen is held until the person has seen ${placeName} and the plan (${held.slice(0, 160)})`);
check(lv.runs === 0 && lv.proposed.length >= 1, `no run card; the place waits as a proposal (${JSON.stringify(lv.proposed)})`);
check(/Not screened yet/.test(lv.trace), "the working-out says it wasn't screened yet");
await page.locator(".msg.analyst").last().screenshot({ path: "/tmp/choice-livingston.png" });
// The plan card's button runs exactly what was asked, from the page: no model call to decide it. The card says where the
// place came from, what's planned in the person's words, and what will run; the place card doesn't ask a second time.
const convBefore = sent.filter((b) => !/"kind":"(screen|study)"/.test(JSON.stringify(b.prompt || ""))).length;
const placeAsks = await page.evaluate(() => { const b = [...document.querySelectorAll(".shape.proposed [data-op=\"accept\"]")].at(-1); return !!b && b.checkVisibility(); });
const planCard = await goPlan(page);
check(/^Ready to screen /.test(planCard?.title || "") && /found from Livingston/.test(planCard?.lines.Site || "") && /^a warehouse or logistics site \(your words: “a warehouse location”\)\.$/.test(planCard?.lines.Planned || "") && /^A constraints screening: \d+ checks against public data/.test(planCard?.lines["What happens"] || ""),
  `the plan card: the place and where it came from, what's planned in the person's words, what will run (${JSON.stringify(planCard?.lines).slice(0, 330)})`);
check(planCard?.buttons.join("|") === "Screen it|Change what's planned|Change how far|Not the right place" && !placeAsks, `one card asks: go, change what's planned or how far, or not the right place (${planCard?.buttons.join(", ")})`);
await page.waitForFunction(() => document.querySelectorAll(".run").length > 0 && !document.querySelector("#ask")?.classList.contains("busy"), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(500);
const ran = await page.evaluate(() => ({ runs: document.querySelectorAll(".run").length, reply: [...document.querySelectorAll(".msg.analyst")].at(-1)?.textContent || "", user: [...document.querySelectorAll(".msg.user")].at(-1)?.textContent || "",
  input: window.toblerLog.at(-1).events.find((e) => e.tool === "screen_site")?.input || null }));
const convAfter = sent.filter((b) => !/"kind":"(screen|study)"/.test(JSON.stringify(b.prompt || ""))).length;
check(ran.runs === 1 && convAfter === convBefore, `the card's yes runs the held screen with no conversation call (${ran.runs} run, ${convAfter - convBefore} calls)`);
// Code's reading of the person's words wins over the analyst's (package E, Rob 27 Nov); the analyst's is kept.
check(ran.input?.planned === "warehouse or logistics site" && ran.input?.asset_from?.model?.planned === "a warehouse" && /^Yes, screen /.test(ran.user), `what was asked is what ran (${JSON.stringify(ran.input)})`);
const ranLog = await page.evaluate(() => window.toblerLog.at(-1).reply || "");
check(/^\*\*Constraints screening of .*\(R1\)/.test(ranLog) && !/Constraints screening of/.test(ran.reply), `the reply after the run is written from the record, and the page doesn't repeat the card's headline under it (${ran.reply.slice(0, 120)})`);

// C16 (Tidy, 16 Dec): show_on_map with a place search's candidate ids shows them, not "nothing to show".
let candId = null;
queue.push(
  msg([use("t6b", "find_place", { query: "Livingston" })], "tool_use"),
  (last) => { candId = (last.match(/C\d+/) || [])[0]; return msg([use("t6c", "show_on_map", { ids: [candId] })], "tool_use"); },
  msg([{ type: "text", text: "There it is." }]),
);
await turn("Where else is called Livingston? Show me on the map.");
const shownC = await page.evaluate(() => ({ out: window.toblerLog.at(-1).events.find((e) => e.tool === "show_on_map")?.output || null, marks: window.__ws.map.getSource("cands")?._data?.features?.length ?? null }));
check(candId && shownC.out?.candidates_shown === 1 && !/Nothing to show/.test(shownC.out?.note || "") && shownC.marks === 1, `show_on_map with a candidate id shows it (${candId}: ${JSON.stringify(shownC)})`);

// Heswall (Rob's log, 26 Nov): three Brimstage Roads, two of them stretches 30 m apart. One choice for those two, named
// by locality; no ids in the words the person reads; the pick is the yes, so the place it builds isn't a proposal.
await page.route(/nominatim/, (r) => {
  if (!/Brimstage/i.test(decodeURIComponent(r.request().url()))) return r.fallback();
  const line = (lon, lat) => ({ type: "LineString", coordinates: [[lon - 0.002, lat], [lon + 0.002, lat + 0.0005]] });
  const row = (id, type, lon, lat, place) => ({ osm_type: "way", osm_id: id, category: "highway", type, lat: String(lat), lon: String(lon), name: "Brimstage Road", display_name: place, importance: 0.05, geojson: line(lon, lat), address: { country: "United Kingdom" } });
  r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([
    row(11, "primary", -3.0743, 53.3296, "Brimstage Road, Heswall, Wirral, Liverpool City Region, England, CH60 1XF, United Kingdom"),
    row(12, "residential", -3.0747, 53.3295, "Brimstage Road, Heswall, Wirral, Liverpool City Region, England, CH60 1XF, United Kingdom"),
    row(13, "primary", -3.0351, 53.337, "Brimstage Road, Higher Bebington, Brimstage, Wirral, Liverpool City Region, England, CH63 6HY, United Kingdom")]) });
});
const ids = (last) => [...new Set(last.match(/C\d+/g) || [])];
let roadIds = [];
queue.push(
  msg([use("h1", "find_place", { query: "Brimstage Road" })], "tool_use"),
  (last) => { roadIds = ids(last).slice(0, 3); return msg([use("h2", "offer_choices", { candidates: roadIds, recommended: roadIds[0], reason: `${roadIds[0]} runs past the station; ${roadIds[1]} is the residential stretch; ${roadIds[2]} is further east` })], "tool_use"); },
);
await turn("brimstage road near the train station");
await page.waitForSelector('.choices:not(.done) [data-op="use"]', { state: "visible" });
const card = await page.evaluate(() => { const c = [...document.querySelectorAll(".choices")].at(-1); return { h: c.querySelector("h2").textContent, count: c.querySelector(".count").textContent, why: c.querySelector(".why").textContent }; });
const reply = await page.evaluate(() => [...document.querySelectorAll(".msg.analyst")].at(-1)?.textContent || "");
check(card.h === "Brimstage Road, Heswall" && card.count === "1 of 2", `one choice for the two stretches, named by locality (${JSON.stringify(card)})`);
// A road candidate's name is one point on the line, not one at each vertex (fault 37, C18).
const candLabels = await page.evaluate(() => { const cs = window.__ws.map.getSource("cands").serialize().data.features || []; const ls = window.__ws.map.getSource("cands-labels").serialize().data.features || []; return { lines: cs.filter((f) => f.geometry.type === "LineString").length, labels: ls.length, points: ls.every((f) => f.geometry.type === "Point") }; });
check(candLabels.lines >= 1 && candLabels.labels === candLabels.lines && candLabels.points, `candidate lines are named once each, at a point (${JSON.stringify(candLabels)})`);
check(!/\bC\d+\b/.test(card.why + reply) && /Brimstage Road, Heswall runs past the station/.test(card.why), `no ids in what the person reads (${card.why} | ${reply.slice(0, 160)})`);
queue.push((last) => msg([use("h3", "make_place", { anchor: (last.match(/candidate (C\d+)/) || [])[1], shape: "feature", words: "brimstage road near the train station", match: "named_place", reason: "the person picked it" })], "tool_use"), msg([{ type: "text", text: "It's on the map." }]));
const beforePick = await page.evaluate(() => document.querySelectorAll(".msg.analyst").length);
await page.locator(".choices").last().locator('[data-op="use"]').click();
await page.waitForFunction((n) => document.querySelectorAll(".msg.analyst").length > n && !document.querySelector("#ask")?.classList.contains("busy"), beforePick, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(500);
const road = await page.evaluate(() => { const p = window.__ws.host.places().at(-1); return { name: p?.name, status: p?.status, type: p?.feature?.geometry?.type, user: [...document.querySelectorAll(".msg.user")].at(-1)?.textContent }; });
check(road.status === "accepted" && road.type === "LineString", `the pick builds the road's line, accepted, with no second yes (${JSON.stringify(road)})`);
check(road.user === "Use Brimstage Road, Heswall (OpenStreetMap contributors).", `the person's message names it by locality (${road.user})`);
await page.locator(".choices").last().screenshot({ path: "/tmp/choice-heswall.png" });

// A lake isn't a site (Tekapo, 18–24 Nov): which part? The card's button uses all of it, as a rough look.
await page.evaluate(() => window.__ws.host.addPlace({ feature: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-3.62, 55.98], [-3.58, 55.98], [-3.58, 55.99], [-3.62, 55.98]]] } },
  origin: { method: "words", words: "Linlithgow Loch", shape: "feature", steps: ["outline of Linlithgow Loch"], checks: [], match: "name_and_type", confidence: "high", anchor: { name: "Linlithgow Loch", type: "natural: water (lake)", source: { publisher: "OpenStreetMap contributors" } } }, name: "Linlithgow Loch" }));
queue.push(msg([use("t8", "screen_site", { place: "Linlithgow Loch", asset_type: "solar" })], "tool_use"));
await turn("Screen Linlithgow Loch for floating solar");
const lake = await page.evaluate(() => ({ reply: [...document.querySelectorAll(".msg.analyst")].at(-1)?.textContent || "", runs: document.querySelectorAll(".run").length,
  button: [...document.querySelectorAll(".shape")].find((c) => /Linlithgow Loch/.test(c.textContent))?.querySelector('[data-op="accept"]')?.textContent }));
check(/^Linlithgow Loch is a lake or other water body.*so it isn't a site yet\. Which part of it is the site\?/.test(lake.reply) && lake.runs === 1, `a lake: which part, and nothing runs (${lake.reply.slice(0, 140)})`);
check(lake.button === "Use all of it", `the card's button offers all of it (${lake.button})`);
await page.locator(".msg.analyst").last().screenshot({ path: "/tmp/choice-lake.png" });

// A search in the conversation shows what it found, but no distance rings: those are a run's (Rob, 25 Nov: rings
// round Castle Acre appeared while the analyst was only looking for the solar farm).
await page.evaluate(() => window.__ws.map.getSource("rings").setData({ type: "FeatureCollection", features: [] }));
const ringsAfterSearch = await page.evaluate(() => {
  const at = { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [0.6879, 52.7041] } };
  window.__ws.host.addFindings([{ id: "C99", name: "Burntstalk Solar Park", type: "PV, operating", distance_km: 5.3, geometry: { type: "Point", coordinates: [0.6271, 52.6732] }, source: { publisher: "Global Energy Monitor" } }], { dataset: "solar farm", place: at });
  return new Promise((ok) => setTimeout(() => ok(window.__ws.map.getSource("rings")._data.features?.length ?? 0), 300));
});
check(ringsAfterSearch === 0, `a search adds findings but no rings (${ringsAfterSearch})`);

// Skill chips (Rob, 24 Nov): every skill in the profile is ready since the developable area was built (25 Nov), so no
// chip is "soon" now; a ready chip fills the input with no model call; a chip that doesn't suit the place's role is hidden.
const chipsNow = () => page.evaluate(() => [...document.querySelectorAll(".chips .chip")].filter((b) => !b.hidden).map((b) => `${b.firstChild.textContent}${b.classList.contains("soon") ? " (soon)" : ""}`));
let chips = await chipsNow();
check(chips.includes("Contamination desk study") && chips.includes("Developable area") && chips.some((c) => /^Screen/.test(c)), `the skill chips show for an area (${JSON.stringify(chips)})`);
const calls = sent.length;
await page.click('.chip[data-skill="developable-area"]');
await page.waitForTimeout(300);
const typedChip = await page.inputValue("#say");
check(/^Run the developable area for /.test(typedChip) && sent.length === calls, `the developable area chip fills the input, with no model call (${typedChip})`);
await page.fill("#say", "");
await page.evaluate(() => { const h = window.__ws.host; h.addPlace({ feature: { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [-3.6, 55.97] } }, origin: { method: "drawn" }, name: "Pin 1" }); });
await page.waitForTimeout(300);
await page.evaluate(() => window.__ws.focus?.("Pin 1"));
chips = await chipsNow();
const focused = await page.evaluate(() => document.querySelector(".place.active, .card.active")?.textContent?.slice(0, 20) || "");
check(!chips.includes("Developable area") && chips.includes("Contamination desk study"), `developable area is hidden for a point (${JSON.stringify(chips)}; focused ${focused})`);
await page.screenshot({ path: "/tmp/choice-chips.png" });

// A place and what's planned, but no analysis named (Shell House, Perth, 24 Nov): the analyst offers the skills as
// buttons; the screen button sends a screen request as the person's next message.
// The buttons end the turn in code: the model isn't asked again, and code writes the line under them.
queue.push(msg([use("t7", "offer_skills", { place: placeName })], "tool_use"));
const callsBefore = sent.length;
await turn(`I'd like to site a warehouse on ${placeName}`);
check(sent.length - callsBefore === 1 && queue.length === 0, `the buttons end the turn with no second model call (${sent.length - callsBefore} call)`);
const underPick = await page.evaluate(() => [...document.querySelectorAll(".msg.analyst")].at(-1)?.textContent || "");
check(/Pick one above/.test(underPick), `code writes the line under the buttons when the model didn't (${underPick.slice(0, 60)})`);
const pick = await page.evaluate(() => [...([...document.querySelectorAll(".skill-pick")].at(-1)?.querySelectorAll(".chip") || [])].map((b) => `${b.firstChild.textContent}${b.classList.contains("soon") ? " (soon)" : ""}`));
check(pick.length === 3 && /^Screen/.test(pick[0]) && pick.includes("Contamination desk study") && pick.includes("Developable area"), `the skills offered as buttons (${JSON.stringify(pick)})`);
await page.screenshot({ path: "/tmp/choice-skillpick.png" });
queue.push(msg([{ type: "text", text: "Screening." }]));
const before2 = sent.length;
await page.locator(".skill-pick").last().locator(".chip:not(.soon)").first().click();
await page.waitForFunction((n) => !document.querySelector("#ask")?.classList.contains("busy"), before2, { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(1500);
const lastUser = sent.at(-1)?.messages?.filter((m) => m.role === "user").at(-1);
const lastText = typeof lastUser?.content === "string" ? lastUser.content : JSON.stringify(lastUser?.content || "");
check(/Screen Livingston[^"]* for environmental constraints\./.test(lastText), `the screen button sends a screen request (${lastText.slice(0, 90)})`);

check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);

await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
