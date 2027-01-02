# The invariants in full: dates, files and tests

*Moved out of `CLAUDE.md` on 21 Dec 2026 (the docs diet, H24), text unchanged unless marked. `CLAUDE.md` keeps the rule; this file keeps how it's built and run. When the build changes, change it here.*

`CLAUDE.md` states each invariant, its exceptions and its test. This is each entry as it stood on 21 Dec, with the dates, file names and history that were cut from there. Invariant 7 is in `docs/accounts-and-privacy.md`, invariant 15 in `docs/atlas-finds-tobler-keeps.md`.

1. **One way for geodesy** (*tested*). Datum transformations are chosen from the EPSG registry, by
   `js/epsgtools.js`, for where the data is, and applied by `js/transform.js`. No other file holds datum shift
   parameters or picks a transformation. The one exception is approved practice (Rob, 12 Dec):
   `catalogue/geodesy-practice.json` may name an operation for a source CRS in an area, by EPSG codes only (source,
   target, extent, operation; never parameters), each row with why, reference and who approved it. Only
   `js/epsgtools.js` reads it (loaded by `js/epsgsnapshot.js`), tests it against the extent's outline and the
   operation's own area of use, and records the rule used ("practice"). Projection maths on a single datum (proj4 in `js/fileimport.js`, grid
   references in `js/coords.js`) may live elsewhere. The coordinate-reference skill decides when to ask the person.

2. **WGS84 in storage; true measures and true shapes.** Places and findings are stored as WGS84 longitude and
   latitude. Every distance, bearing, length, area, buffer, grown box and local plane is worked out by
   `js/measure.js` alone, on the WGS 84 ellipsoid (Karney's algorithms, GeographicLib; since 12 Dec), and a run
   records how it measured (`measure`); never Turf's sphere, never raw degrees or a km-per-degree factor
   (*tested*: I14, for `js/` and `mcp/`). Web Mercator is for display only. Which country or region a place is in, and what it overlaps, are
   decided with real outlines, never boxes or centre points; a box may only narrow a search before the real test.
   *Checked by review and the place tests.* UK nations and councils are matched on ONS outlines
   (`data/ref/uk-areas.json`, `js/ukareas.js`) since 26 Nov; the boxes that missed England's border strip are gone.
   Dutch provinces and Australian states likewise since 7 Dec, and US states since 13 Dec (`nl-areas.json`,
   `au-areas.json`, `us-areas.json`; CBS, ABS and the US Census Bureau; `scripts/build-region-areas.mjs` in its
   Action, listed in `js/regionfiles.js`); `regionsNear` merges them, and a name is in one file only.
   **Accepted exception** (Rob, 12 Dec): the Worker's historic-maps request-size guard (`worker/worker.js`
   `boxSidesKm`, 10 km a side) measures on a sphere. It only refuses oversized requests before an upstream call; no
   answer reads it. I14 covers `js/` and `mcp/`, not `worker/`.

3. **The model never does geometry** (*tested*: tool inputs and the summaries it reads). The analyst sees names,
   sizes and at most a centre, never coordinate lists. All geometry is done by tools in code. **The model may copy
   coordinates, never work them out** (Rob, 14 Dec; the third exception 30 Dec). Three exceptions, each a copy: `transform.points`, numbers the person
   typed, copied as given; a document's coordinates, copied from its text by the reading route (`js/docread.js`)
   with their page, which code checks against the page before anything is built from them (invariant 7); and what's printed on a map
   figure (`js/figurecopy.js`): its scale, paper size, scale bar labels, place names or postcode, and map centre or grid reference. The model
   gives no position of its own, on the picture or on the ground: the reply's schema has no field for one (`tobler-skills` `src/figure.mjs`). A bar's
   length, where a reference is and which names lie together are worked out in code; each value shows whether anything on the page backs it;
   what the person types is never written over; and "Put it on the map" is theirs to press.

4. **Honest about gaps.** A source that failed or wasn't checked is reported as "not checked", never "none found".
   A licence that isn't stated stays "unknown". *Tested in `data.test.mjs` and `ntrrun.test.mjs` (not checked,
   licence classes, non-commercial and Esri data left out by default).*

5. **Provenance travels.** Every place records how it was made (`origin.method`: words, drawn, file or service), and every
   run feature carries its source, licence and date. Known gaps in tracing are listed in `claude/loose-ends.md`;
   don't add new ones.

6. **No CDN at run time** (*tested*). Pages load only vendored files.

8. **One model setting** (*tested*). The model id is set in `js/config.js` and the Worker's environment only.

9. **Rules live in skills, not prompts.** Expertise goes in `skills/*/SKILL.md`; tools stay deterministic and
   generic. Don't add a rule to fix one evaluation case.

10. **One presentation CRS per run** (Rob, 28 Nov; *tested*: chosen once by `js/presentation.js` from
   `catalogue/grids.json`, set only by the run, kept by the share link; outputs project only through its
   `projectorFor`). The coordinate system
   that outputs show is chosen once, in code, from where the site is (the country's standard grid where it has one,
   from a data table; WGS 84 / UTM elsewhere), recorded in the run record with the operation that reaches it, and read
   by every output: report maps, map series, coordinates in tables, the data pack's map files. No output picks its
   own, and none shows coordinates in any other system. Getting there obeys invariant 1.

11. **Grid labels follow the run's CRS** (Rob, 3 Dec; *tested*: `test/gridlabels.test.mjs` reads drawn sheets, report
   maps and data packs back through `js/gridaudit.js`; `invariants.test.mjs` I11 keeps the formatting in one place).
   The run records its grid's axis units (`presentation_crs.axis_units`, from the EPSG registry's "UoM"; UTM is
   metres). Every coordinate label is written by `gridLabel` in `js/presentation.js`: whole metres, grouped in threes
   or not, never decimals or kilometres; units words and QGIS map units come from `gridUnits`. Every output declares the
   record's system and no other. A run without recorded units, or in units other than metres, shows no labels and says
   why. The 28 Nov mock-up's "5724.5" (kilometres, from cartography skill drafts 0.1 and 0.2) is the case this exists for.

12. **A query says whether it's complete** (Rob, 7 Dec; *tested in part*, `invariants.test.mjs` I12 and
   `test/query.test.mjs`: every layer answer carries its completeness from `js/query.js`, and a sample never reads as
   "none found"; near-first fetching and the backed nearest are the close-in re-ask, `js/datatools.js`, 8 Dec; the report's method
   line listing sampled layers is still to build). Every layer a
   run reads records `complete`, `capped` (a sample in the server's order, with its limit) or `partial` (tiles, pages
   or regions missing), with the reason, set in code from what the service said. It travels like provenance: a capped
   count is "at least N"; a nearest from a capped query only where a close-in query backs it; the report's method
   lists sampled layers. A capped or partial query never reads as "none found". Fetch near first, then widen, so
   capping is rare. Rob ties this to geodetic integrity: a query is expected to return what's there.

13. **One owner each for "on the site", "how far it looks" and joins** (Rob, 7 Dec; *tested*: joins in
   `test/joins.test.mjs`; "on the site" and a distance against a reach in `invariants.test.mjs` I13, 14 Dec, with
   `withinReach` in `js/reach.js` the one comparison). How a feature sits against the site (on, crosses, adjacent, distance) is decided only by
   `js/relation.js`, with distances rounded for display only; a check's reach only by `js/reach.js`; outputs join by
   entity or query id, never by dataset title. **A screen on the page is known by its site and number** (the working
   set, 19 Dec: two open sites can each have an R1): `js/runkey.js` builds the key (`runKey`), resolves a number the
   model or a person names (`resolveRun`, one match, the site named, or the focus for reads; never the newest of any
   site) and tells a version from a clash; the page's `runs`, `W.shownRun`, the session, findings ids and the tabs use
   it, and nothing else builds or splits it (*tested*: I13's run key line, `test/runkey.test.mjs`). People still read
   "R3 · Area 1"; links and stored records keep the number alone.

14. **One owner for fetched layers** (Rob, 14 Dec, R21; *tested*: I15). Every layer read from the atlas's
   `fetch_features` is read through `js/nativefeatures.js` alone: in the publisher's own coordinates where it has
   them, taken to WGS 84 by Tobler's pipeline (invariant 1), so no caller keeps a copy the publisher's server shifted
   beside one Tobler shifted. Checked for `js/` and `mcp/`. Where a layer still arrives in WGS 84 from the server, the
   record says the server chose the shift (fault 89).

16. **Nothing in the workspace runs on import** (Rob, 20 Dec ~17:05; *tested*: I17 with `scripts/toplevel.mjs`).
   A module under `js/` makes no call and touches no page global (document, window, storage, timers, fetch) at its top
   level; code that runs on load is in an `init…` function that `js/workspace.js` calls in a fixed order. The pages'
   entry files (`js/*page.js`, `js/workspace.js`) and workers are exempt: running on load is their job. Import loops
   between the parts are normal, so a top-level statement can run before its neighbours exist.
