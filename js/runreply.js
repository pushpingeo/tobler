// The reply after a run, written in code from the run record (plan item 1, 25 Nov). The model never writes the first
// reply after a screen, a study or an area budget: every name, number and decision here comes from the record, so
// nothing can be retyped wrong, and the reply can't run long. The model answers follow-ups (get_run).
// No DOM, so the page, the replay script and the tests share it.
import { budgetSummary } from "./developable.js";
import { andList as listed } from "./words.js";
import { offerLines, bringInReply } from "./bringin.js";
import * as U from "./units.js";
import { headlineFor, isRelevanceRun } from "./relevance.js";

// Sizes in the person's units, converted here from the record (package C): the reply carries no figure that code
// didn't work out.
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sentence = (s) => { const t = String(s || "").trim(); return t ? (/[.!?]$/.test(t) ? t : `${t}.`) : ""; };

// The first line: what ran, on what, and the decision.
function header(r, what) {
  // A screen ordered by relevance has no decision word; its headline follows (Rob, 27 Nov).
  if (isRelevanceRun(r)) return `**${what} of ${r.site.name} (${r.id}).** ${headlineFor(r)}`;
  const decision = r.decision?.value ? `: **${r.decision.value}**` : "";
  return `**${what} of ${r.site.name} (${r.id})**${decision}.`;
}

function decisionLines(r) {
  const out = [];
  if (isRelevanceRun(r)) return r.decision ? [`**${r.decision.value.charAt(0).toUpperCase()}${r.decision.value.slice(1)}:** ${sentence(r.decision.why).replace(/^./, (c) => c.toLowerCase())}`] : [];
  if (r.decision?.why) out.push(sentence(r.decision.why));
  if (r.decision?.changed) out.push(`Tobler changed the decision ${String(r.decision.changed).replace(": ", ", because ")}.`);
  return out;
}

// The constraints screen. Short, for a phone (Rob, 27 Nov): the headline (what's on the site, how many more, what
// couldn't be answered) and a pointer to the card, which is above the reply and has the rest. Only what the card
// doesn't say gets its own line: what changed from the run before, a search area, and layers offered.
export function screenReply(record, { replaced = null } = {}) {
  const r = record.tobler_run;
  const paras = [[header(r, "Constraints screening"), ...decisionLines(r)].join(" ")];
  if (!isRelevanceRun(r)) paras.push(r.flags.length ? `${plural(r.flags.length, "flag")}.` : "No flags raised.");
  if (replaced) paras.push(replaced);
  if (r.site.role === "search_area") paras.push(SEARCH_LINE);
  paras.push(r.parse_error ? "AI review's result couldn't be read, so there are no structured flags; its write-up is on the card above."
    : r.flags.length ? "The card above has the flags, their evidence and what wasn't checked. Ask me about any flag." : "The card above has what was checked.");
  paras.push(...offerLines(r, { brief: true }));
  return paras.join("\n\n");
}
const SEARCH_LINE = "This was a search area, not the site's outline, so nothing on the card is known to be on the site itself.";

// A study other than the screen: the contamination desk study. Short, as the screen.
export function studyReply(record, { replaced = null } = {}) {
  const r = record.tobler_run;
  const label = r.study?.label || "Study";
  const paras = [[header(r, label), ...decisionLines(r)].join(" ")];
  paras.push(r.flags.length ? `${plural(r.flags.length, "possible linkage")} in the open records checked.` : "No contaminant linkages found in the open records checked.");
  if (replaced) paras.push(replaced);
  if (r.site.role === "search_area") paras.push(SEARCH_LINE);
  const adds = r.study?.full_study_adds?.length || 0;
  paras.push(`The card above sets out the sources, pathways and receptors checked${adds ? `, and what a full desk study would add` : ""}. Ask me about any linkage.`);
  paras.push(...offerLines(r, { brief: true }));
  return paras.join("\n\n");
}

// The developable area: the budget's own summary, which the card and report also use.
export function budgetReply(record, { replaced = null } = {}) {
  const r = record.tobler_run;
  const paras = [`**Developable area of ${r.site.name} (${r.id})**`, budgetSummary(r.budget)];
  if (r.budget.unknown?.length) paras.push(`These weren't deductions Tobler measures, so they were left out: ${r.budget.unknown.join(", ")}.`);
  if (r.reach?.not_used?.length) paras.push(`Not used: ${r.reach.not_used.map((n) => n.line).join("; ")}.`);
  if (replaced) paras.push(replaced);
  paras.push("The card above has each deduction with its reason and source, and the map shows what's left. Tell me to change a buffer, leave something out or treat it as usable at a cost, and I'll run it again.");
  return paras.join("\n\n");
}

// A rerun says what changed from the run before, and why (js/rundiff.js), right after the decision.
export function changedLine(r) {
  if (r.follows && !r.replaces) return `This is ${r.follows.why}, so it isn't compared with ${r.follows.run}; both stand.`;
  const d = r.replaces?.diff;
  if (!d) return r.replaces ? `This replaces ${r.replaces.run} (${r.replaces.why}).` : null;
  return `Compared with ${r.replaces.run}: ${d.lines.join(" ")}`;
}

// Under a run's card (2 Dec): only what the card doesn't already say. The card has the headline, the flags, the gaps
// and the table, so this is what changed from the run before, a result that couldn't be read, what was left out of
// a developable area, and the offer. Often nothing. The full reply (runReply) still goes to the log and to the
// analyst's memory of the conversation.
export function runShown(record) {
  const r = record.tobler_run;
  const paras = [];
  const changed = changedLine(r);
  if (changed) paras.push(changed);
  if (r.budget) {
    if (r.budget.unknown?.length) paras.push(`These weren't deductions Tobler measures, so they were left out: ${r.budget.unknown.join(", ")}.`);
    if (r.reach?.not_used?.length) paras.push(`Not used: ${r.reach.not_used.map((n) => n.line).join("; ")}.`);
    paras.push("Tell me to change a buffer, leave something out or treat it as usable at a cost, and I'll run it again.");
    return paras.join("\n\n");
  }
  if (r.parse_error) paras.push("AI review's result couldn't be read, so there are no structured flags; its write-up is on the card above.");
  paras.push(...offerLines(r, { brief: true }));
  return paras.join("\n\n");
}

export function runReply(record, opts = {}) {
  const r = record.tobler_run;
  if (opts.replaced === undefined) opts = { ...opts, replaced: changedLine(r) };
  if (r.budget) return budgetReply(record, opts);
  if (r.study) return studyReply(record, opts);
  return screenReply(record, opts);
}

// ---- held runs: the place is shown and confirmed, or narrowed, before anything runs ----------------------------
// A size reads as the card has it (Rob, 26 Dec; replies rounded harder until then).
const size = (o) => (o.geometry === "Point" ? "a point" : o.area_km2 != null ? U.area(o.area_km2) : o.length_km != null ? `${U.dist(o.length_km)} long` : null);
const WHICH_PART = {
  water: (o) => ({ is: `is a lake or other water body${o.area_km2 ? ` (${size(o)})` : ""}`, ask: "Which part of it is the site?", ways: `draw it on the map, describe it ("a 2 km² block at the north end"), or use the whole of ${o.place} as a rough first look` }),
  region: (o) => ({ is: `is ${o.what}${o.area_km2 ? ` (${size(o)})` : ""}`, ask: "Which part of it is the site?", ways: `draw it, name a block, permit or parcel, or describe it ("a 10 km² area south-east of the capital"). I can run it on all of ${o.place} as a rough first look, but flags from anywhere in it won't say much about one site` }),
  settlement: (o) => ({ is: "is a town or village", note: o.geometry === "Point" ? "What's on the map is its centre point." : "The outline is the whole place.", ask: "Where in or around it is the site?", ways: `draw it, or describe it ("a 5 ha field on the north edge"), or screen around the ${o.geometry === "Point" ? "centre point" : "whole place"} as a rough first look` }),
  line: (o) => ({ is: `is ${o.what || "a road, railway or river"}`, ask: "Where along it is the site?", ways: "draw it, or describe it (\"a 2 ha plot on the east side, by the roundabout\")" }),
};

// The plan before a run (plan step 2, 1 Dec), as lines: the same words on the page's card and in a reply where there
// is no card. Everything here is from code: the place, what the person said is planned, and the run's own preview.
const an = (w) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
// The developable area's plan in plain words (Rob, 1 Dec: "general site" and "judgement" are our words, not a
// consultant's): what is looked for, by name, and what happens to it. The "no data" count comes from the catalogue
// (which sources cover this place); nothing has been fetched yet.
const lowerFirst = (t) => (/[A-Z]/.test(String(t).slice(1)) ? String(t) : String(t).charAt(0).toLowerCase() + String(t).slice(1));
function budgetPlan(w) {
  const names = (w.names || []).map(lowerFirst), soft = (w.soft_names || []).map(lowerFirst);
  const general = /^general/.test(w.asset_label || "") || w.asset_assumed;
  return [
    `Tobler looks for ${w.deductions} thing${w.deductions === 1 ? "" : "s"} on the site that reduce the land you can build on${names.length ? `: ${listed(names)}` : ""}.`,
    "Each one found is measured and taken off the site's area.",
    w.soft ? `Then it measures ${w.soft} thing${w.soft === 1 ? "" : "s"} that make${w.soft === 1 ? "s" : ""} the land that's left harder to build on${soft.length ? `: ${listed(soft)}` : ""}.` : "",
    general ? "You haven't said what's being built, so set-backs that depend on it aren't applied." : `Set-back distances are those for ${an(w.asset_label)}.`,
    w.no_data ? `Tobler has no data here yet for ${w.no_data} of these, so ${w.no_data === 1 ? "it" : "they"}'ll be shown as not checked.` : "",
  ].filter(Boolean).join(" ");
}
// Said before the run as well as after it (Rob, 1 Jan, U28): a kind the screening's method wasn't built for gets a first look.
// outside: what's planned, where it's such a kind. With nothing said yet, which kinds it is.
const OUTSIDE_ANY = "Not built for housing and some other kinds yet. For those it's a first look: some issues may not be checked.";
const firstLook = (planned) => `Not built for ${planned} yet. A first look: some issues may not be checked.`;
export function planLines(o, { outside = null } = {}) {
  const study = o.tool === "run_study";
  const label = study ? String(o.study_label || "study").toLowerCase() : "constraints screening";
  const found = o.proposed ? `found from ${[o.anchor ? `${o.anchor}${o.source ? ` (${o.source})` : ""}` : "your description", o.confidence ? `${o.confidence} confidence` : null].filter(Boolean).join(", ")}` : o.made;
  const role = o.role === "search_area" || (o.role === "point" || o.geometry === "Point")
    ? o.geometry === "Point" ? " It's a point, so a small area round it is treated as a search area: findings in it may or may not be on the site."
      : ` It's a search area (${o.role_why}), not the site's own outline: findings in it may or may not be on the site.` : "";
  const site = `${o.place}, ${[found, size(o)].filter(Boolean).join(", ")}.${role}`;
  const pl = o.planned;
  const planned = !pl ? null
    : pl.ask === "several" ? `not settled: you mentioned ${(pl.named || []).map(an).join(" and ")}.`
    : pl.ask === "guess" ? `not said. My guess is ${an(pl.guess)}.`
    : pl.ask ? "not said."
    : pl.general || !pl.label ? "nothing in particular, so a general screen."
    : `${an(pl.label)}${pl.words ? ` (your words: “${pl.words}”)` : pl.earlier_run ? ", as before" : ""}.`;
  const w = o.will || {};
  const far = w.inside ? "inside the area only" : U.localise ? U.localise(w.range || "") : w.range;
  // The place's own layers this run reads too (part 2, Rob 19 Dec: "and 2 layers you brought in"), named up to three.
  const bi = w.brought_in || [];
  const names = bi.slice(0, 3).map((l) => l.dataset).filter(Boolean);
  const more = bi.length - names.length;
  const brought = bi.length ? `, and ${bi.length} layer${bi.length === 1 ? "" : "s"} you added${names.length ? `: ${listed(more ? [...names, `${more} more`] : names)}` : ""}` : "";
  const gaps = w.no_data ? ` ${w.no_data} of them ${w.no_data === 1 ? "has" : "have"} no data for this place yet and will be listed as not checked.` : "";
  const what = !o.will ? String(o.queued || `${an(label)}`)
    : study && o.study_kind === "budget"
    ? budgetPlan(w)
    : study ? `${an(label)}: ${w.checks} checks of open records${brought}, each looking out its own distance from the site's edge (${far}).${gaps}`
    : w.inside ? `a constraints screening: ${w.checks} checks against public data${brought}, inside the area only.${gaps}`
    : `a constraints screening: ${w.checks} checks against public data${brought}. Each looks out its own distance from the site's edge: ${far}.${gaps}`;
  const general = !study && pl?.ask && pl.ask !== "guess";
  return {
    title: study ? `Ready to run the ${label} on ${o.place}` : `Ready to screen ${o.place}`,
    lines: [["Site", site], ...(planned ? [["Planned", planned]] : []), ["What happens", what.charAt(0).toUpperCase() + what.slice(1)]],
    go: study ? `Run the ${o.study_kind === "budget" ? "developable area" : "study"}` : general ? "Run a general screening" : pl?.ask === "guess" ? `Screen as ${an(pl.guess)}` : "Screen it",
    asks: !study && !!pl?.ask,
    limit: study ? "" : outside ? firstLook(outside) : pl?.ask ? OUTSIDE_ANY : "",
  };
}

// Removing a site the person drew, loaded or accepted is asked about by name first (F132, 24 Dec), in code.
export const removeQuestion = (o) => `Delete **${o.place}** (${size(o) || "a point"}, ${o.made})${o.analyses ? ` and its ${o.analyses === 1 ? "analysis" : `${o.analyses} analyses`}` : ""}?`;

// cards: the page shows the plan as a card, so the reply only points to it.
export function heldReply(o, { cards = false } = {}) {
  if (o.held === "plan") {
    const p = planLines(o);
    if (cards) return p.asks ? `The plan for **${o.place}** is on the card above. Pick what's planned there and the screening runs, or tell me in words.`
      : `The plan for **${o.place}** is on the card above. Run it from there, or tell me what to change.`;
    return [`**${p.title}.**`, ...p.lines.map(([k, v]) => `${k}: ${v}`), p.asks ? "Tell me what's planned, or say yes for a general screen." : "Say yes and I'll run it, or tell me what to change."].join("\n\n");
  }
  if (o.held === "remove") return removeQuestion(o);
  if (o.held === "skills") return `**${o.place}** is ready. Which analysis would you like? The options are under this message.`;
  if (o.held === "which_part") {
    const w = (WHICH_PART[o.kind] || WHICH_PART.region)(o);
    return `**${o.place}** ${w.is}, so it isn't a site yet.${w.note ? ` ${w.note}` : ""} ${w.ask} You can ${w.ways}. Then I'll run ${o.queued}.`;
  }
  return null;
}

// The line under a set of buttons, when the model didn't write one in the step that showed them.
const BUTTONS = {
  offer_skills: () => "Pick one above, or tell me in words what you'd like.",
  ask_asset_type: () => "Pick one above, or tell me in words what's planned.",
  offer_choices: (o) => [o.recommended_name ? `I'd go with **${o.recommended_name}**.` : "", sentence(o.reason), "Flick through them on the map and pick one."].filter(Boolean).join(" "),
};

// For runTurn's finish hook: the tools that end the conversation's turn, and the reply code writes for each.
// screening: the page's createScreening service (for the run records). Returns null when the model should carry on.
export function finishTurn(screening, { cards = false } = {}) {
  return (name, input, out) => {
    if (!out || typeof out !== "object") return null;
    if (name === "screen_site" || name === "run_study") {
      if (out.run) {
        // A run just made has a number no other held screen has (the session counts past every one), so its number
        // alone finds it (js/runkey.js: the session holds screens by site and number).
        const rec = screening?.resolve ? screening.resolve(out.run).record : screening?.runs?.get(out.run);
        return rec ? (cards ? { text: runReply(rec), shown: runShown(rec) } : runReply(rec)) : null;
      }
      // Couldn't run here (offshore, a point for an area budget, no such study): code already wrote why.
      if (out.not_available) return sentence(out.not_available);
      // Held until the person has seen the place, said which part of it is the site, or picked an analysis.
      // Asked what's planned with the quick picks (package E): the question is on the buttons' card.
      // The plan's card is the question (2 Dec): the page prints nothing under it; the text is for the log and memory.
      if (out.held) { const t = heldReply(out, { cards }); return cards && out.held === "plan" && t ? { text: t, shown: "" } : t; }
    }
    // A removal waiting for its yes: the question ends the turn, on its card in the page.
    if (name === "remove_place" && out.held) { const t = heldReply(out, { cards }); return cards ? { text: t, shown: "" } : t; }
    // Layers brought in after a run (or the offer declined): what came back, written in code.
    if (name === "bring_in_layers") return bringInReply(out);
    // The map moved (9 Dec): code says where it is and what next, and the turn ends. Left to the analyst, every such
    // reply carried a reminder of a held plan whose card was on screen anyway, which a prompt line didn't stop. Soft:
    // a line the analyst wrote in the same step (why this Clapham) is kept. Not moved: the analyst offers to move it.
    // The map was asked to move and its view afterwards says it didn't (F96): code says so plainly, never "The map is on…".
    if (name === "show_area" && out.move_failed) {
      return { text: `I asked the map to go to ${out.area}, but it didn't get there. Try the zoom button on its card, or zoom the map yourself.`, soft: true };
    }
    if (name === "show_area" && out.map_moved) {
      const across = out.about_km_across != null ? `, about ${U.dist(out.about_km_across)} across` : "";
      const own = out.view_sized_by === "the place itself";
      return { text: `The map is on ${out.showing}${across}.${own ? "" : " Draw the site there, or name a street, postcode or neighbourhood and roughly how big it is."}`, soft: true };
    }
    // Buttons are on screen: the turn ends here, so nothing runs or gets built until the person picks.
    if (BUTTONS[name] && !out.not_available) return { text: BUTTONS[name](out, input), soft: true };
    return null;
  };
}

// The line under a place card (R10, Rob 14 Dec ~10:08: "code writes the line under the card"). The card asks "Is this
// the right place?" with Yes, screen it, No, try again and Edit shape, so the reply asks nothing more. The prompt and place-finding
// 4.20 said so in words and live replays still ended "What would you like to do with it?" (lesson 2). When a turn ends
// with the model's own text and the last thing it did was make a place whose card is asking, the page shows that text
// without its questions; if nothing is left, code's line. The full text stays in the log and the analyst's memory.
// events: the turn's tool events, in order ({ tool, output }); asking(name): whether that place's card is asking.
export function placeCardShown(text, events = [], asking = () => false) {
  const last = [...events].reverse().find((e) => e.tool);
  if (!last || last.tool !== "make_place" || last.error || !last.output?.place || !asking(last.output.place)) return null;
  const kept = String(text || "").split(/\n{2,}/).map((para) => (para.match(/[^.!?]+(?:[.!?]+["”’)]*|$)\s*/g) || [])
    .filter((s) => s.trim() && !/\?["”’)]*\s*$/.test(s.trim())).join("").trim()).filter(Boolean).join("\n\n");
  const o = last.output;
  return kept || `Here's **${o.place}**${o.how ? `: ${sentence(o.how)}` : "."}`;
}
