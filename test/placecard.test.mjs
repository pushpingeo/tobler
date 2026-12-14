// R10 (Rob, 14 Dec): under a place card that asks "Is this the right place?", the reply asks nothing more.
import assert from "node:assert/strict";
import { placeCardShown } from "../js/runreply.js";

const made = [{ tool: "find_place", output: {} }, { tool: "make_place", output: { place: "Kirkton", how: "the OS gazetteer's outline" } }];
const asking = () => true;
assert.equal(placeCardShown("Here's Kirkton, from the OS outline. What would you like to do with it?", made, asking), "Here's Kirkton, from the OS outline.");
assert.equal(placeCardShown("Is this the right place?", made, asking), "Here's **Kirkton**: the OS gazetteer's outline.");
assert.equal(placeCardShown("It's 2 km² (Mr. Smith's farm).\n\nWant me to screen it?", made, asking), "It's 2 km² (Mr. Smith's farm).");
// Not the last thing done, not asking, or failed: the model's reply stands.
assert.equal(placeCardShown("Done. Shall I screen it?", [...made, { tool: "screen_site", output: {} }], asking), null);
assert.equal(placeCardShown("What next?", made, () => false), null);
assert.equal(placeCardShown("What next?", [{ tool: "make_place", error: "no outline" }], asking), null);
console.log("place card reply tests passed");
