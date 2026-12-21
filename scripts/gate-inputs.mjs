// A gate site's inputs, settled as a session settles them (loose-ends H26, 21 Dec 2026). sites.json gives what a
// person would type (`said`) and, for when Tobler would ask, the button they'd press (`pick`: a label from the
// profile's asset_picks). The asset type then comes from Tobler's own step (js/assetwords.js), never from whoever
// drafted the site. `inputs` keeps only figures the person gave that the words can't carry (tip height); an
// `asset_type` there is ignored once `said` is present.
//
// A set without `said` runs as before, on its drafted inputs, and says so (`by: "drafted"`).
// Approximation: in a session the first button is the analyst's guess, a model's. Here the pick is written in
// sites.json, so the gate stays the same from run to run; what the model would have guessed isn't measured.
import { readAsset, settleAsset } from "../js/assetwords.js";
import { picksFor, pickMessage } from "../js/assetpicks.js";

// Returns { inputs, messages, by }: by is "words" (code read it), "pick" (Tobler would have asked) or "drafted".
export function gateInputs(site, table, picks, { offshore = false } = {}) {
  const drafted = site.inputs || {};
  if (typeof site.said !== "string" || !site.said.trim()) return { inputs: { ...drafted }, messages: [`Screen ${site.name}`], by: "drafted" };
  const { asset_type, planned, assumed, ...figures } = drafted; // eslint-disable-line no-unused-vars
  const messages = [site.said.trim()];
  const settle = () => settleAsset({ asset_type: null, ...figures }, readAsset(messages, table, { offshore }), { table, messages });
  let settled = settle();
  let by = "words";
  if (!settled.input) {
    if (settled.ask === "several") throw new Error(`${site.id}: the words name more than one thing (${settled.words}); Tobler would ask which. Say one, or reword.`);
    if (!site.pick) throw new Error(`${site.id}: Tobler reads nothing planned in "${site.said}" and would ask. Add the "pick" the person would press.`);
    const { shown, more } = picksFor(picks, offshore);
    const pick = site.pick === "general" ? null : [...shown, ...more].find((p) => p.label.toLowerCase() === String(site.pick).toLowerCase());
    if (pick === undefined) throw new Error(`${site.id}: no button called "${site.pick}" ${offshore ? "offshore" : "onshore"}.`);
    messages.push(pickMessage(site.name, pick).text);
    settled = settle();
    by = "pick";
    if (!settled.input) throw new Error(`${site.id}: the pick "${site.pick}" didn't settle what's planned.`);
  }
  // The record keeps what a session would: a pick is the person's words too ("Screen X as a mine site.").
  // No analyst read these words, so there's no differing reading of the model's to keep.
  const { model, ...from } = settled.from; // eslint-disable-line no-unused-vars
  return { inputs: { ...settled.input, asset_from: from }, messages, by };
}
