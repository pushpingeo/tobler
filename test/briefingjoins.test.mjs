// The model trial's join rules (scripts/briefing-joins.mjs): code decides what a model-written join may hold.
import assert from "node:assert/strict";
import { judgeJoin, applyJoin, trial } from "../scripts/briefing-joins.mjs";

const facts = new Set(["heritage", "monuments", "tweed"]);
for (const ok of ["Alongside that", "Then", "Separately,", "As for the gaps", "Also"]) assert.equal(judgeJoin(ok, facts), null, ok);
const bad = { "Next to the river": /place/, "Nothing else": /negative/, "Two more things": /number/, "A serious matter": /rating/, "Worth knowing": /rating/, "Put simply": /rating/, "Now, heritage": /record/,
  "Then the Tweed": /capital/, "Also in 2026": /character|number/, "This one is a really very big long join": /words/, "": /empty/ };
for (const [j, why] of Object.entries(bad)) assert.match(judgeJoin(j, facts) || "", why, j);
console.log("ok a join holds no place, negative, number, rating, name or fact word");

assert.equal(applyJoin("Alongside that", "The closest is Dryfe Water."), "Alongside that, the closest is Dryfe Water.");
assert.equal(applyJoin("Then,", "Special Areas of Conservation: about one point six kilometres from the edge."), "Then: Special Areas of Conservation: about one point six kilometres from the edge.");
console.log("ok a join lowers an ordinary first word and leaves a name alone");

// A faked answer on a real fixture: the kept join passes the briefing check; a bad one and a scene opener are dropped.
const r = await trial("scoop-hill", "United Kingdom", async () => ({ joins: [{ sentence: "s3.2", join: "Alongside that" }, { sentence: "s3.1", join: "Then" }, { sentence: "s4.2", join: "Near the river" }, { sentence: "s99.1", join: "Then" }], usage: {} }));
assert.deepEqual(r.check, []);
assert.deepEqual(r.log.map((l) => l.kept ? "kept" : l.dropped), ["kept", "a scene's first sentence", 'a place word ("Near")', "no such sentence"]);
console.log("ok the trial keeps only joins that pass, and the joined script passes the briefing check");

// The closing scene and the honesty lines are said exactly as written: no join may go in front of them.
const probe = await trial("scoop-hill", "United Kingdom", async () => ({ joins: [], usage: {} }));
const endAt = probe.base.scenes.findIndex((x) => x.kind === "end") + 1;
const gapsAt = probe.base.scenes.findIndex((x) => x.kind === "gaps") + 1, rule = probe.base.scenes[gapsAt - 1].sentences.findIndex((x) => /doesn't mean nothing/.test(x.text)) + 1;
const r2 = await trial("scoop-hill", "United Kingdom", async () => ({ joins: [{ sentence: `s${endAt}.2`, join: "Also" }, { sentence: `s${gapsAt}.${rule}`, join: "Then" }], usage: {} }));
assert.deepEqual(r2.log.map((l) => l.dropped), ["a line said exactly as written", "a line said exactly as written"]);
console.log("ok the close and the honesty lines take no join");
