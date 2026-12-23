// What a record's kind is called, in words a person would use (F124, 23 Dec 2026). A publisher's code read as it stands
// misleads: "75kte HCI Waste TS" was written up as hydrochloric acid, and "depot garage tank" as fuel tanks. A kind that
// covers several things says "or", because the record doesn't say which. Words only: nothing here decides an answer.
const KINDS = {
  metal_works_foundry: "metal works or foundry", engineering_works: "engineering works", works_unspecified: "works, kind not stated",
  chemical_tar_oil: "chemical, tar or oil works", gas_works: "gas works", electricity_works: "electricity works", brick_tile_lime_cement: "brick, tile, lime or cement works",
  tannery_leather: "tannery or leather works", textile_dye_bleach: "textile, dye or bleach works", brewery_distillery_malting: "brewery, distillery or maltings",
  paper_mill: "paper mill", mill_other: "mill", mine_shaft: "mine or shaft", quarry_pit: "quarry or pit", waste_sewage_refuse: "waste, sewage or refuse site",
  depot_garage_tank: "depot, yard, garage or tank", railway_land: "railway land", burial_ground: "burial ground", military_explosives: "military or explosives site", slaughterhouse: "slaughterhouse",
  shipyard_boatyard: "shipyard or boatyard", dock_wharf: "dock or wharf", timber_yard: "timber yard", scrap_builders_yard: "council, builders', stone or scrap yard",
  electricity_substation: "electricity substation", smithy: "smithy", redeveloped: "former works, since built over",
};
// The Environment Agency's shorthand in a waste permit's type (its size, "75kte", isn't its kind).
const SHORT = [[/^\d+\s?kte\s+/i, ""], [/\bHCI\b/g, "household, commercial and industrial"], [/\bWaste TS\b/g, "waste transfer station"], [/\bTS\b/g, "transfer station"], [/\bWTS\b/g, "waste transfer station"], [/\bMRF\b/g, "materials recycling facility"]];

export const hasWords = (k) => Object.hasOwn(KINDS, k);
export function kindWords(raw) {
  const s = String(raw ?? "").trim();
  if (Object.hasOwn(KINDS, s)) return KINDS[s];
  return SHORT.reduce((t, [re, w]) => t.replace(re, w), s).replace(/[\s_]+/g, " ").trim();
}
