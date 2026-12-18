// F102 (18 Dec): one id rule for the page's drawing tool and the account's store.
import assert from "node:assert/strict";
import { PLACE_ID, isPlaceId, newUuid, drawIdStrategy } from "../js/placeid.js";
import { PLACE_ID as STORE_ID, newPlaceId } from "../web/accounts/places.mjs";

assert.equal(STORE_ID, PLACE_ID, "the store and the page use the same rule");
for (const id of ["0f8b6c1e-3a2d-4c5e-9f00-1234567890ab", "m3-miz8q1", "m12-desksite", newPlaceId(), newUuid()]) assert.ok(isPlaceId(id), id);
for (const id of ["", "../x", "m-abc", "pl_short", 7, null, undefined, "R1"]) assert.ok(!isPlaceId(id), String(id));
for (let i = 0; i < 200; i++) assert.ok(drawIdStrategy.isValidId(drawIdStrategy.getId()), "every id the drawing tool makes is one it accepts");
assert.match(newUuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
console.log("placeid: ok");
