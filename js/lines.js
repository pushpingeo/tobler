// What makes two evidence rows read as one line: source, name, kind, band, where in a search area, details (the
// entity, step 3). Read by re-assess and the run card's count (js/ntrrun.js) and a share link's evidence_lines
// (js/share.js); its own module so a link and tobler-web's Worker don't load the run. Not a rule for "same thing":
// it reads the entities the checks resolved (js/identity.js).
// Since step 5: a row in an entity reads as its entity's line (a site in three parts is one line); since the statement
// step, rows sharing any entity are one line, as the outputs show them (js/joins.js). Else its question (the first
// answer that held it), name, kind and band; a record with neither (tobler-run/2) by its title, for good.
import { entityIdOfRows } from "./joins.js";

// entityId: the row's group id from entityIdOfRows (rows sharing any entity are one group); without it, a row reads as
// its own lowest entity (a single row on its own).
export const lineKey = (p, entityId = null) => (p.entities?.length ? JSON.stringify(["e", entityId || [...p.entities].sort()[0]])
  : JSON.stringify([p.queries?.[0] || p.dataset, p.name, p.type, p.band, p.in_search_area || null, p.details || null]));
// Lines among a set of rows: each row's key, rows sharing an entity counted once (the entity, step 6's debt: lineKey
// read a row's first entity while the outputs chain them).
export function lineKeys(rows = []) {
  const ids = entityIdOfRows(rows);
  return new Map(rows.map((p) => [p, lineKey(p, ids.get(p))]));
}
