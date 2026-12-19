// H28 (Rob, 18 Dec ~21:35): signed out, at most 5 projects of 5 sites each; nothing deleted; over already keeps all.
import assert from "node:assert/strict";
import { capFor, capWords, CAP } from "../js/browsercap.js";

const proj = (id, extra = {}) => ({ id, places: [], runs: [], ...extra });
const five = ["a", "b", "c", "d", "e"].map((x) => proj(x));
const on = { accounts: true };

assert.equal(CAP.projects, 5); assert.equal(CAP.sites, 5);
// No accounts here (nowhere to sign in), or signed in: no cap.
assert.equal(capFor({ held: five, sites: 0 }), null);
assert.equal(capFor({ ...on, signedIn: true, held: [...five, proj("f")], sites: 9 }), null);
// A sixth project can't start; a site in one of the five can.
assert.equal(capFor({ ...on, held: five, sites: 0 }).kind, "projects");
assert.equal(capFor({ ...on, held: five, projectId: "c", sites: 2 }), null);
// A stale project id (deleted) counts as new.
assert.equal(capFor({ ...on, held: five, projectId: "gone", sites: 0 }).kind, "projects");
// Moved projects are the account's, not the browser's.
assert.equal(capFor({ ...on, held: [...five.slice(0, 4), proj("m", { moved: true })], sites: 0 }), null);
// Sites: the sixth is refused; a page of 4 has room for 1, not 3.
assert.equal(capFor({ ...on, held: five, projectId: "a", sites: 4 }), null);
const s = capFor({ ...on, held: five, projectId: "a", sites: 5 });
assert.equal(s.kind, "sites"); assert.equal(s.room, 0); assert.equal(s.newOk, false);
const three = capFor({ ...on, held: [proj("a")], projectId: "a", sites: 4, adding: 3 });
assert.equal(three.room, 1); assert.ok(three.newOk);
assert.match(capWords(three, 3), /room for 1 more here, and this would add 3/);
assert.match(capWords(three, 3), /start a new project/);
assert.doesNotMatch(capWords(s), /start a new project/);
// Over already: keeps them all, and says so; never a word about deleting for them.
assert.match(capWords(capFor({ ...on, held: [proj("a")], projectId: "a", sites: 7 })), /more than that already \(it keeps them all\)/);
// More than 5 projects already (before the cap): the page still opens and uses them; only a new one is refused.
const seven = [...five, proj("f"), proj("g")];
assert.equal(capFor({ ...on, held: seven, projectId: "g", sites: 1 }), null);
assert.equal(capFor({ ...on, held: seven, sites: 0 }).kind, "projects");
for (const c of [s, capFor({ ...on, held: five, sites: 0 })]) assert.match(capWords(c), /Nothing has been deleted/);
console.log("browsercap: ok");
