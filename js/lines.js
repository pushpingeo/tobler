// What makes two evidence rows read as one line: source, name, kind, band, where in a search area, details (the
// entity, step 3). Read by re-assess and the run card's count (js/ntrrun.js) and a share link's evidence_lines
// (js/share.js); its own module so a link and tobler-web's Worker don't load the run. Not a rule for "same thing":
// it reads the entities the checks resolved (js/identity.js).
// Since step 5: a row in an entity reads as that entity's line (a site in three parts is one line); else its question
// (the first answer that held it), name, kind and band; a record with neither (tobler-run/2) by its title, for good.
export const lineKey = (p) => (p.entities?.length ? JSON.stringify(["e", [...p.entities].sort()[0]])
  : JSON.stringify([p.queries?.[0] || p.dataset, p.name, p.type, p.band, p.in_search_area || null, p.details || null]));
