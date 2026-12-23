// What's said beside a feature's name in the analyst's line (js/run/ids.js sayWords; F118, 23 Dec 2026): England's permits
// were named by their number alone, so a waste site and a factory read the same.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sayWords, queryOf, keyOf } from "../js/run/ids.js";

const waste = { atlas_id: "w", name_field: "SITE", say_fields: ["kind", "status"] }, works = { atlas_id: "i", name_field: "NAME", say_fields: ["activity"] }, plain = { atlas_id: "p", name_field: "NAME" };
const row = (x, details) => [{ queries: [queryOf(keyOf(x))], details }];
assert.equal(sayWords([works, waste], row(waste, { kind: "Transfer  station", status: "Revoked" })), "Transfer station; Revoked");
// Up to the first semicolon, so a long activity code isn't read out; an empty field is left out.
assert.equal(sayWords([works, waste], row(works, { activity: "Inorganic Chemicals; Release into air -  4.2 A(1) f)" })), "Inorganic Chemicals");
assert.equal(sayWords([waste], row(waste, { kind: null, status: "Issued" })), "Issued");
// By the layer that read it, never another's fields; a layer that says nothing adds nothing.
assert.equal(sayWords([works], row(waste, { activity: "Tannery" })), "");
assert.equal(sayWords([plain], row(plain, { kind: "x" })), "");
assert.equal(sayWords(undefined, []), "");

// England's two permit layers are named by the site, and keep the permit number.
const uk = JSON.parse(readFileSync(new URL("../catalogue/config/uk.json", import.meta.url)));
const [ind, wst] = uk.bindings["air.permitted-sites"];
assert.equal(ind.fields.name, "Installation_Name"); assert.ok(ind.fields.keep.includes("Permit_Number"));
assert.equal(wst.fields.name, "LIC_SITE"); assert.ok(wst.fields.keep.includes("LIC_NMBR"));
for (const b of [ind, wst]) assert.ok(b.fields.say.every((k) => b.fields.keep.includes(k)), `${b.id}: what's said is kept too`);
// One works on several maps says each map's years once.
const maps = { service: "m", say_fields: ["category", "years"] };
assert.equal(sayWords([maps], [...row(maps, { category: "mill_other", years: "1888–1914" }), ...row(maps, { category: "mill_other", years: "1944–1966" })]), "mill; 1888–1914, 1944–1966");
// A code or shorthand in plain words (js/kindwords.js, F124); anything else is left as the publisher wrote it.
assert.equal(sayWords([waste], row(waste, { kind: "75kte HCI Waste TS", status: "Revoked" })), "household, commercial and industrial waste transfer station; Revoked");
assert.equal(sayWords([maps], row(maps, { category: "depot_garage_tank", years: "1944–1966" })), "depot, yard, garage or tank; 1944–1966");
assert.equal(sayWords([waste], row(waste, { kind: "Landfill taking Non-Biodegradeable Wastes" })), "Landfill taking Non-Biodegradeable Wastes");
console.log("8 say words tests passed");
