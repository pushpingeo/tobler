import { test } from "node:test";
import assert from "node:assert/strict";
import { analysisName, analysisRef } from "../js/runname.js";

test("an analysis is named by its kind: budget, a study's own label, else the constraints screening", () => {
  assert.equal(analysisName({ id: "R1", kind: "ntr-screen" }), "Constraints screening");
  assert.equal(analysisName({ id: "R2", study: { id: "contamination", label: "Contamination desk study" } }), "Contamination desk study");
  assert.equal(analysisName({ id: "R3", study: { id: "budget", label: "Anything" }, budget: { net_ha: 1 } }), "Developable area");
  assert.equal(analysisName(null), null);
});

test("a reference is the kind then the number, for a run or a library row; the number never alone", () => {
  assert.equal(analysisRef({ id: "R3", kind: "ntr-screen" }), "Constraints screening · R3");
  assert.equal(analysisRef({ id: "R4", budget: {} }), "Developable area · R4");
  assert.equal(analysisRef({ id: "R2", what: "Contamination desk study", hash: "x" }), "Contamination desk study · R2");
  assert.equal(analysisRef({ what: null, id: undefined }), "An analysis");
});
