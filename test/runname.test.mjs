import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisName } from "../js/runname.js";

test("an analysis is named by its kind: budget, a study's own label, else the constraints screening", () => {
  assert.equal(analysisName({ id: "R1", kind: "ntr-screen" }), "Constraints screening");
  assert.equal(analysisName({ id: "R2", study: { id: "contamination", label: "Contamination desk study" } }), "Contamination desk study");
  assert.equal(analysisName({ id: "R3", study: { id: "budget", label: "Anything" }, budget: { net_ha: 1 } }), "Developable area");
  assert.equal(analysisName(null), null);
});
