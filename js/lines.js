// What makes two evidence rows read as one line: source, name, kind, band, where in a search area, details (the
// entity, step 3). Read by re-assess and the run card's count (js/ntrrun.js) and a share link's evidence_lines
// (js/share.js); its own module so a link and tobler-web's Worker don't load the run. It goes when entities do (step
// 5); it is not a rule for "same thing".
export const lineKey = (p) => JSON.stringify([p.dataset, p.name, p.type, p.band, p.in_search_area || null, p.details || null]);
