// Country names as Natural Earth spells them, one per ISO 3166 alpha-3 code, for the towns build
// (scripts/build-towns.mjs). Several Natural Earth features can share a code (AUS: Australia, Indian Ocean Ter.,
// Coral Sea Is., Ashmore and Cartier Is.; FRA with Clipperton I.; KAZ with Baikonur; BRA with Brazilian I.). The
// country itself is the one named after its sovereign; else the first one read. Before 17 Dec the last one read won,
// so every Australian town was labelled "Ashmore and Cartier Is." (fault 97). "-99" isn't a code.
export function neNamesByIso3(features) {
  const out = new Map();
  for (const { properties: p } of features) {
    if (!p?.iso || p.iso === "-99") continue;
    if (!out.has(p.iso) || (p.name === p.sovereign && out.get(p.iso) !== p.sovereign)) out.set(p.iso, p.name);
  }
  return out;
}
