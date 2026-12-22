// What kind of analysis a run is, in the words a person reads (docs/words.md rule 4: the skill's own name where the
// kind is known, "Constraints screening · R3"). Read from the record, full or slim: an area budget is the developable
// area, a study carries its own label, and anything else is the constraints screening.
export function analysisName(r) {
  if (!r) return null;
  if (r.budget) return "Developable area";
  return r.study?.label || "Constraints screening";
}
