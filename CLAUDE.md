# Tobler: rules for building

Tobler is an AI-first geospatial screening tool for environmental consultants (asktobler.com). A new chat reads the
project instructions, the plan (`tobler-workspace-plan.md` in the claude.ai project) and `claude/docs-index.md`, plus
this file; nothing else unless its task points there (a design doc, `docs/decisions.md`, or
`claude/plan-detail-2026-12-07.md` for where things are and the faults that change answers). Read `claude/lessons.md`
before relying on a technical detail.

## Where new code goes

The conceptual model in short (full version, with what's built: `docs/conceptual-model.md`; widened 26 Nov). Put new
work under the noun it belongs to. Don't build a noun ahead of the plan, or bend working code to fit a part that
isn't built.

- **Tools do.** Deterministic and generic, no judgement (`js/placetools.js`, `js/datatools.js`, `js/geometry.js`,
  `js/epsgtools.js`, `js/transform.js`).
- **Checks measure.** One report line each, always found, none found or not checked; data, not code, read by
  `js/checks.js`. A new must-check is a line in the configuration, not code in the run.
  **Since switch-over (7 Dec) `catalogue/config/` is the source; edit it by hand** (`catalogue/checks.json` is gone,
  frozen as `test/fixtures/checks-before-switch-over.json`). Three parts (design: `claude/configuration-design.md`):
  - **The check** (`catalogue/config/checks.json`): meaning, answer, where it applies, Tobler's default
    (`default: { reach_km, must, why }`), and `bound_in`, the files holding its lines in the order they're read.
  - **Practice** (`practice` in a country's file, keyed by where the site is): reach and must, with why and source;
    applied at run time second, after Tobler's default (`js/reach.js` `resolveReaches`; each step is recorded in the
    check's `reach_steps`). Only a file with a `country` has practice.
  - **Bindings and gaps** (keyed by where the data is: `uk.json`, `world.json`, `eu.json`, `us.json`, `nl.json`, `au.json`; `uk.json`, `us.json`,
    `nl.json` and `au.json` also carry practice): a layer is an
    atlas record (`atlas_id`), an OpenStreetMap kind (`osm`) or a keyed service outside the atlas (`service`, 9 Dec:
    `historic-maps`, asked by `js/datatools.js` through the Worker, its record held in the binding); it has an
    `id` (`<file>.<check>.<region>`), `role` (`primary` or `supplementary`) and `fields` (`name`, `code`, `class`,
    `keep`); a gap (no layer yet) is `pending`, with `ask` where there's a body to ask. A check's lines are read file
    by file in `bound_in` order, each file's layers before its gaps; a new file in `bound_in` needs lines there.
  `js/countryconfig.js` puts them back into the old in-memory shape (`sources`, `reach_km`, `name_field`…), so code
  reading the catalogue is unchanged; `test/countryconfig.test.mjs` refuses what doesn't fit. A new country is a new
  file plus `CONFIG_PARTS`; a region is in one file only. **`nl.json` and `au.json` are generated** from
  `scripts/draft-config/map.json` by the draft script: edit the map and re-run it, never the drafts by hand. `uk.json`
  and `us.json` are edited by hand.
- **Skills judge.** Which checks matter, the decision, the write-up. The model's severity rating is gone from screens (package E, 27 Nov): relevance classes set in code
  order them; studies and runs from before 27 Nov keep theirs.
  **Since B3 (5 Dec) the skills the model reads, and every system prompt, live in the private repo
  `pushpingeo/tobler-skills`** (`skills/`, `src/prompts.mjs`), built into requests by `tobler-api`; the page sends
  prompt names and skill versions (`js/skillref.js`). Skills only code reads (developable area, video briefing,
  cartography) stay in this repo's `skills/`.
- **The asset says what's proposed; the profile says who's asking.** A number that depends on what's being built
  (a reach, a protection distance) belongs in the shared asset table (`catalogue/assets.json`, read by
  `js/reach.js`), never the profile. Reach extensions live there now, and protection distances where a source
  gives one (its `protection` rows, package D, 27 Nov); the developable area skill's own buffers are the first cuts. The project holds the place, the proposal and the
  person's overrides (*not built*).
- **Three kinds of distance, kept apart:** search (the check's reach), protection (a skill's deduction), impact
  pathway (not a number). A shape someone drew, above all a published zone, beats a buffer Tobler computes.
- **The record is metric; units are for display.** Code converts, with exact factors (`js/units.js`); the model
  never does.
- **A place says where** (role set in code, how it was made recorded); **data says what exists** (the atlas, with
  publisher and licence).
- **Frameworks map topics to report headings**, per job; each skill owns its report shape and says which frameworks
  fit. *Not built:* flags, the map and the report use the neutral themes (`js/findings.js`); no framework, IFC
  included, sets headings.
- **Queries, entities, statements** (Rob, 7 Dec; *built*, the consolidation, merged 8 Dec; design in
  `docs/conceptual-model.md`). Each has one owner in code (`js/query.js`, `js/identity.js`, `js/statement.js`);
  don't answer its question anywhere else.
  - **A query** is one question to one source for one run, and says whether the answer was everything: `complete`,
    `capped`, `partial` or `failed`, with the reason and the limit, and the licence class set once. "Not checked" and
    the gap list are read from queries, never from the model's words. A capped query with nothing kept is never "none".
  - **An entity** is the real-world site, river or line a count, a flag and the map are about, resolved once from one
    or more features by the identity rules (`js/identity.js`), before the count and the evidence part ways. Outputs
    join by entity or query id, never by dataset title. (Not the CAD sense of one drawn shape; users see names, not
    the word.)
  - **A statement** is the words a person reads for a check's answer, with its qualifiers ("at least", partial,
    "present, nearest"); one writer for the card, report, data pack, briefing, map and MCP.
  - What's left (loose-ends F93): `sameSpot` (`js/run/ids.js`) and `sameExtent` (`js/identity.js`) still decide
    "same feature?" in raw degrees. The analyst's lines go through the statement since 15 Dec (H7) and "on the site"
    has one owner since 14 Dec (H4). Don't add more; a fix that needs a second answer to one of these questions goes
    to the main chat.

## Where the run and the page are (work package R, 1 Dec)

- **One core.** `js/core.js` (`loadCore`, `createCore`) builds the screening for the page, the gate and
  `try-requests`; each brings only its own environment. The screen config (`js/screenconfig.js`) is the one versioned
  input that says what a screen checks; every record names it (`screen_config`).
- **A run is six stages on one run object** (the stages in `js/ntrrun.js`; ids, tracing, re-assessing and the
  page's session in `js/run/`; what differs by kind of run in `js/workflows/`): `openRun` → `gatherChecks` → `fetchChecks` →
  `traceChecks` → `judge` → `settleRecord`. Each reads what it needs from the run and adds what it made, so a stage
  can be run and tested alone. `judge` is the only stage that calls the model. Change a stage; don't add a seventh
  path through `runScreening`. The run object's fields are listed in `docs/run-object.md`; a new field goes there.
  Since 14 Dec (H14) its ids, flag tracing, re-assessing and the page's `createScreening` are in `js/run/` (import them
  from there; `ntrrun.js` no longer re-exports them).
- **What differs between a screen, a study and a budget is the run's workflow** (`js/workflows/screen.js`, `study.js`,
  `budget.js`; hooks `setup`, `checksFor`, `reachFor`, `judge`, `settle`, `headline` and a few traits, described in
  `js/workflows/index.js`). A stage asks `run.workflow`; it never branches on `study` or `budget`. A new kind of run is
  a new workflow file, not a branch in a stage.
- **The page is `js/ws/`,** started by `js/workspace.js`. Code that runs on load lives in a file's `init…` function,
  called from `workspace.js` in a fixed order; never at a module's top level (import loops between the parts are
  normal, and a top-level statement would run before its neighbours exist). State that is reassigned and shared is a
  field of `W` in `ws/state.js`, read in place and never copied into a variable that outlives the call.
- **The map engine is behind `ws/map.js`.** MapLibre and Terra Draw are called only there and in the drawing
  functions of `ws/places.js`. Other files ask in Tobler's terms (`fitTo`, `showHighlight`, `addShape`…); if a new
  need has no such function, add one to `ws/map.js` rather than reaching for the map. What still reaches the engine
  directly is listed in `docs/decisions.md` ("Step 5", under work package R); keep that list current. A map library only draws what
  code has already transformed (invariant 1).
- **The tabs beside the map** (the shell, step 1; 18 Dec): Map | Report | Briefing | Data | Figures | Answers, each shown once it
  has something. Which tabs a run has, and which run they show (the one on the map, and only while its site is the one
  in focus: a new site leaves only Map; choosing a screen's card brings its site and tabs back; Rob, 18 Dec ~16:13), is `js/tabrules.js`; `ws/tabs.js`
  draws them; the Data tab is `ws/datatab.js`, from the data pack's own rows (`checkTableRows`, `sourceTableRows`). The
  Report tab is `report.html?embed=1`, which asks the workspace for the whole record (`window.__toblerRunFor`); a run's
  pages are found by its place (`?place=`, `js/runsource.js`: the workspace, this browser's projects, then the account
  once `/auth/me` says signed in), older `?p=` links still work. Figures is `series.html?embed=1` the same way (19 Dec, U8), and Share beside the strip copies the open tab's link (U9). The Briefing tab is `video.html?embed=1` the same way (18 Dec ~16:30; was a new browser
  tab), paused when the tab is left; the workspace is cross-origin isolated with `credentialless` (`web/_headers`) so
  the voice inside it gets threads (Safari ignores it: one thread, as always there). **The page opens only the working set** (19 Dec; `js/workingset.js` the rules,
  `ws/workingset.js` the list, Put away, Open, the nudge above three and the analyst's "also kept" line; the site header in
  the panel is `js/sitetree.js`, one button that opens the library drawer (20 Dec; its "On the map" view switches between
  open sites, from `onMapSites`, `showSite`, `showAnalysis` in `ws/runcard.js`), step 4: `ws/librarydrawer.js`
  draws, `ws/library.js` reads and acts over the account or this browser behind one adapter, `js/library.js` the rules;
  signed out a project is still one browser record and a move between two is one transaction, `moveBetween`, leaving a
  `left` mark that `mergeProject` honours): signed out, ids in `localStorage` and each site saved back to its own browser
  project by one merge (`js/projectmerge.js`, `updateProject`; a site leaves a project only when deleted on the page,
  `W.deleted`, taking its screens and leaving a `left` mark, and otherwise screens only grow); signed in, `GET /places` and `GET /working-set`, then the account in one request,
  slim-first (`GET /places?open=1&slim=1&ids=…`, 18 Dec ~21:30): full records only for the
  screens the map shows (each open site's newest, and `?place=`'s), the rest as their slim copy (saved beside the full
  record in R2), held without a card (`holdRun` in `ws/runcard.js`) and fetched in full before they're shown, opened in a
  tab or re-run (`fullRun`, `guardScreening` in `ws/accountsync.js`); a slim record is never saved back.
- **A place is in the drawing tool only while it's drawn or adjusted** (1 Dec). Terra Draw redraws everything it holds
  on every pointer move, so places at rest are "parked": drawn by Tobler's own `aoi` layer from `p.feature` (the
  record of a place's geometry), put back by Adjust (`park`, `unpark` in `ws/places.js`). The shape being drawn has
  its own source, `aoi-live`. Nothing that runs on a pointer move may grow with the project
  (`scripts/browser-draw.mjs`).

## Invariants

These must always be true. `test/invariants.test.mjs` checks the ones marked *tested*, and `npm test` runs it. If a
change would bend one, **stop and ask Rob first**, even when it seems sensible or temporary. Don't add to the
test's `KNOWN` list or loosen a check without his say-so. Explaining it afterwards in `docs/decisions.md` isn't asking.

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
   coordinates, never work them out** (Rob, 14 Dec). Two exceptions, each a copy: `transform.points`, numbers the person
   typed, copied as given; and a document's coordinates, copied from its text by the reading route (`js/docread.js`)
   with their page, which code checks against the page before anything is built from them (invariant 7).
4. **Honest about gaps.** A source that failed or wasn't checked is reported as "not checked", never "none found".
   A licence that isn't stated stays "unknown". *Tested in `data.test.mjs` and `ntrrun.test.mjs` (not checked,
   licence classes, non-commercial and Esri data left out by default).*
5. **Provenance travels.** Every place records how it was made (`origin.method`: words, drawn, file or service), and every
   run feature carries its source, licence and date. Known gaps in tracing are listed in `claude/loose-ends.md`;
   don't add new ones.
6. **No CDN at run time** (*tested*). Pages load only vendored files.
7. **Signed out, nothing leaves the browser; signed in, the account keeps what it holds** (Rob, 17 Dec ~22:28;
   replaces "the person's files are read as little as the job needs, and kept no longer", 13 Dec). *Tested in part:*
   I7 (the file readers make no network calls), `test/auth.test.mjs`, `test/accountlogs.test.mjs` and
   `scripts/browser-signin.mjs` (signed out with "Share my sessions" off, no request to Tobler's servers carries a
   place; with it on, only the session log does, with no account id; signed in, the log carries the account's id).
   - **Signed out (the public tier):** Tobler works in full, as today. Places, runs and files stay in the browser;
     nothing is stored on Tobler's servers except what the person chooses to share with Copy link. No sign-in is
     needed to try it.
   - **Signed in:** the account's places, their full run records and pinned answers are kept on Tobler's servers for
     that account, as made (WGS 84, never simplified), under the account's retention policy, until deleted. Moving
     work from the browser into the account is offered once, with a yes; never both live. *Built 18 Dec (step 5, the
     preview only):* the place store (`web/accounts/places.mjs`: D1's `places` index and `tuples`, R2 `tobler-places`
     for bodies and full run records (made by `r2-places-setup.yml`), compare-and-set on the version; tobler-web's `/places`), the page signed in
     (`js/ws/accountsync.js`, `js/accountplaces.js`; signed in, the browser project isn't saved) and MCP keys on an
     account (`mcp/accountdesk.mjs`: the desk is the account's newest 50 places; the old desk copied in once, logged).
     *Built 18 Dec (step 6):* on sign-in the browser's projects are offered in once, in one card (`js/browsermove.js`,
     `offerMove` in `js/ws/accountsync.js`); moved ones are marked in the browser and never opened again; a "no"
     is remembered per account, and Settings → Account asks again. *Step 7 (18 Dec):* a marked copy is deleted from the
     browser only after a signed-in load has read the account back and found the place and every one of its screens
     (`cleanMoved` in `js/browsermove.js`, the same SHA-256 the server names a record by); anything not moved or not
     confirmed stays, and `account-local` is never touched.
   - **Files, either way:** read as little as the job needs; a file's bytes are never stored, only the place made from
     it (its geometry, how it was made, the file's name). GIS files (shapefiles, GeoJSON, KML, a GeoPDF's map) are read
     in the page; only EPSG codes and registry lookups go to the Worker. **Through MCP** (Rob, 5 Dec) the host passes
     the file as given (`site_from_file`); Tobler's own reader places and measures it on Tobler's server, and only the
     site made from it is kept (a file not yet used waits on the key's desk without its bytes). The host never
     converts or measures it. A **document** (a PDF report) may have its text sent once, with the person's yes, to the
     model through the Worker's reading route (`js/docread.js`, `POST /v1/read`) to extract the site, what's proposed
     and what it says, each with its page; what's used is kept with the site, the document and its text nowhere.
     Geometry from a document is built by code from coordinates checked against the page, never by the model
     (invariant 3).
   - **Secured-service data is never stored, signed in or out, with one exception** (Rob, 18 Dec 06:44): signed in, a
     place made from a secured service is kept in the account (its outline, how it was made, the service's name, never
     its address or token) once the person says yes. Runs that read a secured layer stay in the browser, and session
     logs keep such a place without its shape. (`keptSecured` and `refuseBody` in `web/accounts/places.mjs`; the yes
     is asked by `js/ws/accountsync.js` and recorded as `origin.service.kept_yes_at`.)
   - **Session logs** (while "Share my sessions" is on, the default, said where it's switched): kept 90 days to
     improve Tobler. They hold what was typed, what the analyst did, and the outlines of the places used, as made;
     never a file's bytes, a document's text or an API key. Signed in, they carry the account's id, and deleting the
     account deletes them. *Built 17 Dec:* each place a turn used goes as its own entry, outline as made (`js/sharelog.js`
     `placesUsed`, `placeEntry`; MCP: `loggedDeskCall`); where accounts are open the page logs through tobler-web's
     `/logs`, which adds the account's id from the session and hands the entry to tobler-api's `Accounts` entrypoint
     (`web/accounts/logs.mjs`); D1's `log_days` says which days an account wrote on, and `forgetAccountLogs` deletes them
     (called by account deletion). A secured service's place goes without its shape.
   - **Deleting a site or project** (Rob, 20 Dec; `web/accounts/erase.mjs`, the one owner): a confirmed Delete (the
     drawer, the card's bin, the map toolbar's, each asked in `js/ws/confirm.js`; `W.erase`) erases it from the account at once: the D1 row becomes a
     nameless tombstone (so no stale tab or MCP write brings it back; 410 to its owner, and a browser's moved copy is
     then dropped), every R2 object under `p/<id>/`, and the share links noted with it (`share_links.place_id`; a
     `gone/` marker makes the link say it was deleted). The analyst's removals, a rebuilt place's replacement and any
     caller that doesn't say are soft: hidden at once, erased by tobler-web's daily run after 7 days. Signed out, the
     site and its screens leave the browser record. Long links, links made signed out and session logs can't be called
     back; the confirm says so.
   - **Deleting an account** deletes its places, records, keys, pinned answers, the share links it made and its
     session logs. *Built 18 Dec (step 7, the preview only; Rob's yes ~11:02):* Settings → Account → Delete my
     account…, confirmed by typing the email, immediate (`js/ws/accountdelete.js`; tobler-web's `/account/*`,
     `web/accounts/deleteaccount.mjs`). A job that picks up where it stopped (D1 `account_deletions`, no email; the
     preview's daily cron finishes it): every R2 object under each owned place (deleted places' tombstones too), tuples and rows;
     links in D1 `share_links` (noted by `/runs` signed in and by MCP for keys on an account; older MCP links found by
     the key's name in R2's metadata; older web links can't be traced and expire in 90 days); key rows are deleted
     (21 Dec; they were revoked markers while `mcp/keys.json` could still revive one); sessions, sign-in tokens, the `users` row.
     **Session logs wait for the next release** (the release's log store has no `forget()`): until then only the
     account's `log_days` rows and its deletion row (the random id) remain. The browser keeps what was never confirmed
     moved, unmarked, and `account-local` as an ordinary project unless the person ticks it away.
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
15. **The atlas finds; Tobler keeps** (Rob, 15 Dec, R30; *built and tested, 16 Dec*: `invariants.test.mjs` I16 (no
   `get_dataset` for a kept layer; with `readers.json` and `pins.json` as they stand, no kept layer routed through the
   atlas), `test/readroute.test.mjs` phase 4 (a whole run with the atlas refusing all but finding), and the gate's
   `--atlas=off` (`scripts/replay-gate.mjs`, `scripts/atlas-log.mjs`): the atlas answers `find_datasets`,
   `lookup_layer` and `get_dataset` and refuses the rest, and any refusal fails the gate; first run
   `phase4-atlas-off-2026-12-16`, no refusals, no regressions). **How it works:** runs read kept records
   (`catalogue/kept.json`, `js/kept.js`); publishers' layers through Tobler's own reader (`js/publisherread.js`,
   `catalogue/readers.json` default `publisher`, **fallback `none`**: a publisher that fails is asked again close in,
   then reads "not checked" with its reason; Rob, 16 Dec 22:27); the atlas's hosted copies and OpenStreetMap from pinned
   snapshots and releases (`catalogue/pins.json`, hash-checked; a pin on the atlas's bucket counts as Tobler's, Rob
   22:27); the voice from Tobler's own bucket. A layer being found (an offer's look, a bring-in, place-finding, the
   analyst's `find_data`) is looked up once with `get_dataset` ("Tobler can still use the atlas for lookup", Rob 22:27)
   and read by Tobler, never through `fetch_features` (`routeFor` in `js/nativefeatures.js`); the atlas's own copy with
   no pin is "not checked". `fetch_features` survives only as the shadows' atlas mode (`readerMode: "atlas"`), never in
   runs. The Worker's `/atlas` route passes on finding only (`find_datasets`, `get_dataset`) since 21 Dec, and tells a
   page old enough to ask for `fetch_features` to reload; that's on the preview's API, and reaches asktobler.com's with
   the next release (until then v3's API still passes `fetch_features` on, which no v3 page asks for). **Still open:** in a browser, publishers that send no CORS header (Derby, three EEA layers) read
   "not checked"; native coordinates for the projected hosted copies wait on an atlas ask (item 5).
   The rest of this entry is the rule as agreed: The atlas is how Tobler
   finds data, and Tobler needs it for nothing else. When a layer is chosen (bound in `catalogue/config/`, or offered
   and brought in), Tobler records what it needs to read that layer again without the atlas: the publisher's service
   address and layer, title, publisher, licence and attribution, stored coordinate system, fields, and the date all
   this was taken. Runs, re-runs, share links and data packs read the layer from the publisher using that record; the
   atlas id is kept as a pointer back to the catalogue, not as the way in. If the atlas is down, or has changed or
   dropped a record, runs still work and give the same answers; only finding new data stops. Refreshing a record from
   the atlas is a deliberate, logged step, never a side effect of a run. **Phases** (each gated so no answer changes;
   loose-ends R30): (1) keep the record, no `get_dataset` in a run (the atlas robustness plan's phase 2); (2) Tobler's
   own reader for ArcGIS REST, OGC API Features and WFS, in the page, shadowed against the atlas route before the
   switch, plus readers for the few layers only the atlas reads today (surface water, DEMs); (3) own or pin the hosted
   copies (OpenStreetMap, the hosted layers, the voice); (4) the gate with the atlas off except search, then *tested*.
   The proxy probe (15 Dec, `eval/direct-probe/`) found 197 of 207 bound layers readable straight from a browser, so
   no default proxy: "a proxy is a door" stands. New code doesn't add atlas calls to a run.
16. **Nothing in the workspace runs on import** (Rob, 20 Dec ~17:05; *tested*: I17 with `scripts/toplevel.mjs`).
   A module under `js/` makes no call and touches no page global (document, window, storage, timers, fetch) at its top
   level; code that runs on load is in an `init…` function that `js/workspace.js` calls in a fixed order. The pages'
   entry files (`js/*page.js`, `js/workspace.js`) and workers are exempt: running on load is their job. Import loops
   between the parts are normal, so a top-level statement can run before its neighbours exist.

## Geodetic integrity

How Tobler keeps positions right with a model in the loop (Rob, 28 Nov). The invariants above enforce parts of it.

- **The model never touches a coordinate** (invariant 3). It reads names, sizes and distances; tools compute.
- **Each decision happens in one place, from the registry, and is recorded.** Transformations are chosen by
  `js/epsgtools.js` (invariant 1); the presentation CRS by one module from a grid table (invariant 10). Each writes
  what it chose, its EPSG code and its accuracy into the run record: provenance for coordinates, as for data.
- **Skills hold the conventions; code enforces what must always hold.** `skills/coordinate-reference/` (in `tobler-skills` since B3) says when to
  ask and how to choose; `skills/cartography/` says how maps show position (ticks, not grid lines; the accuracy a
  sheet claims). Tests make the "always" parts true.
- **Check against independent truth.** Control points with published coordinates in both systems (Historic England's
  easting and northing fields, for example) must come through the pipeline within the operation's stated accuracy, as
  unit tests. Where a service gives native coordinates, compare its WGS 84 output with Tobler's own transformation:
  about 100 m in Great Britain means one side skipped the OSGB36 shift (lesson 12); 1 to 2 m is two valid
  transformations disagreeing. Round trips return the start point. The replay gate scores positions against documents.
- **Say what isn't known.** A file converted elsewhere without saying how is recorded as "conversion unknown" and the
  sheet says so; a clean grid over a possible 100 m error is a false claim of accuracy.
- **Don't claim more accuracy than the sources have.** No grid lines or graticule on screening maps; ticks only;
  distances to the metre only where the sources support it.

## Ask Rob first

- Anything that bends an invariant.
- Changes under `worker/`: a push deploys the Worker. **Standing go for the Cloudflare programme (B1 to B7; Rob, 4 Dec
  2026):** new Workers (e.g. `tobler-web`, test Workers) may be deployed once their tests pass, and changes to
  `tobler-api` may be deployed once `worker/` tests, `npm test` and the browser checks the change touches pass; tell
  Rob what was deployed and tested. Still ask first for: moving asktobler.com (or any live domain), anything that adds
  cost (new R2 buckets, containers, paid features), secrets, and deleting anything. If a `tobler-api` deploy breaks
  the live site, roll it back first, then say so.
- A new dependency, external service or data source, or a change to licence handling.
- Deleting files or features, rewriting history, or force-pushing. Never delete branches.

## Approximations

End each piece of work by saying what was approximated and whether it can change an answer. One that can change an
answer (which data a site gets, a count, a decision) is asked about first, not parked as a small fix.

## Before pushing to main

- `node scripts/stamp.mjs`, then `npm test` (which includes the invariants).
- **The replay gate**, for any push that can change an answer (checks, the catalogue, skills, reach, the run, data
  tools). **Private since 5 Dec** (Rob): the replay set and the gate's workflow live in `pushpingeo/tobler-skills`
  (`eval/replay/`, `.github/workflows/replay-gate.yml`), so its answer sheets and logs aren't public. Push a change to
  that repo's `.github/replay-gate-request` (tests tobler's main), or dispatch its workflow with `tobler_ref=<branch>`
  to gate a branch; results commit there. Put only the top of its `report.md` in a public push note. A regression is
  fixed or explained to Rob before the next push. Never open or tune to `eval/replay/*/expected.json`: it's the answer
  sheet (`eval/replay/README.md` in tobler-skills).
- Run the browser checks the change touches (`scripts/browser-*.mjs`; no server needed, see "How things run") and
  look at the phone screenshots.
- Search for the commercial site-report product's name before any push touching checks, distances or skills. It
  must never appear in the repo.
- **The docs** (`help/`, Rob, 8 Dec): each page lists what it was written from in `help/watch.json`, and `npm test`
  fails (`test/helpwatch.test.mjs`) when one of those has changed since the page was last read against it. Read the
  page it names against your change, correct it where it's now wrong, then `node scripts/docs-watch.mjs reviewed
  <page>`; never record a page you haven't read. A change to words people read, a limit, a default or a step of a run
  that the watch didn't raise still gets a look at the page that describes it, and a narrower or new source in
  `help/watch.json`. Prefer a page that reads its figures from the files a run reads (`checks.html`, the developable
  area's tables) to one that types them; a figure that must be typed is pinned in `test/help.test.mjs`. A change to a
  skill in `tobler-skills` is checked with that repo present (`TOBLER_SKILLS_DIR`), where its version is watched. A
  new skill gets a page from `docs/help-skill-template.html`, a line in `help/nav.js` and an entry in the watch.
- **This file is watched the same way** (16 Dec, Rob): `repo` in `help/watch.json` lists what it claims about where
  things are (the run's and the page's folders, the config files, the browser checks, the workflows, the readers and
  pins switches, the invariants test). When `npm test` raises `CLAUDE.md`, read the sections that describe the change,
  correct them, then `node scripts/docs-watch.mjs reviewed CLAUDE.md`. Add a source when you add a claim worth
  keeping true.
- Tell Rob what was and wasn't tested, and log judgement calls in `docs/decisions.md`.

## How things run

- **Tests:** `npm test`, `npm test` in `worker/` and in `web/`. In a fresh clone run `npm ci` first. `worker/` tests, the gate,
  try-requests and the place eval need the private repo at `worker/private` (clone `pushpingeo/tobler-skills` there,
  or set `TOBLER_SKILLS_DIR`); `npm test` doesn't. Changing a private skill or prompt: edit and test it there, bump the
  skill's `version:`, gate it (the gate checks out the private repo's main), then dispatch `worker-deploy.yml` by hand. `npm test` is
  `scripts/run-tests.mjs` (14 Dec, H15): it finds and runs every `test/*.test.mjs` and `mcp/test/*.test.mjs` (a new
  test file needs no line anywhere) plus the `--check` scripts in its `CHECKS`, each in its own process, and lists
  every failure at the end; `node scripts/run-tests.mjs <word>` runs only matching files. The MCP engine test needs the
  private skills and is skipped, and said so, without them. A skip isn't a pass.
- **Browser checks** (`scripts/browser-*.mjs`, 50; all run nightly on main by `browser-nightly.yml`, 02:17 UTC, a
  failure opens an issue, since 16 Dec, H15): `node --import ./scripts/route-local.mjs scripts/browser-x.mjs`
  needs no server (a backgrounded `http.server` can be refused by the session's safety check). The model, network
  and ArcGIS are faked, so they prove the page, not the answer. A route that blocks outside services must match only
  `https://` addresses, or it blocks Tobler's own files. A scripted check must queue exactly the model calls the page
  will make. A first run stops at its plan card: `goPlan(page)` from `scripts/plan-go.mjs` reads it and presses its
  button.
- **Actions** start through the REST API (`gh workflow run` needs GraphQL, which isn't available):
  `gh api -X POST repos/pushpingeo/tobler/actions/workflows/<file>/dispatches -f ref=main …`. The digest:
  `log-digest.yml` with `-f 'inputs[days]=7'`, about 4 minutes.
- **Live replays:** `try-requests.yml` with `-f 'inputs[requests]=<one conversation per line; " >> " between turns>'`.
  Every first run is held for its plan (1 Dec), so add `" >> Yes, go ahead"` or nothing runs. Read the log with
  `gh api repos/pushpingeo/tobler/actions/runs/<id>/logs` (a zip; unzip into a new empty folder).
- **The workspace** reaches GitHub, package registries, `*.arcgis.com`, the EPSG registry (`apps.epsg.org/api/v1`),
  `*.workers.dev`, asktobler.com and beta.asktobler.com (14 Dec; `curl` a page's release tag or `/health`), not data.asktobler.com. Check a
  deploy on asktobler.com with the cloud browser. It may open an ArcGIS authorize address to check a redirect URI;
  never sign in there.
- **New files are served only once git knows them:** `web/build.mjs` serves what `git ls-files` lists, so `git add` a
  new page file before `node build.mjs` and `wrangler dev`, or the page 404s on it (5 Dec).
- **Stored runs (B5, 5 Dec):** tobler-web's `/runs` (R2 bucket `tobler-runs`, 90 days, made by
  `r2-runs-setup.yml`) holds a run's share code under its hash; pages read `?run=<id>` (`js/storedruns.js`,
  `pageCode` in `js/runsource.js`); Copy link stores and copies the short link (`js/copylink.js`). A run with a
  secured service's data is never stored. `browser-web` checks it against `wrangler dev` and the live address.
- **Release and preview (H6, 14 Dec):** asktobler.com is `tobler-web` and `tobler-api`; beta.asktobler.com is
  `tobler-web-beta` and `tobler-api-beta` (`[env.beta]` in `web/wrangler.toml` and `worker/wrangler.toml`; the
  preview shares the release's counters, session logs and stored runs; `js/config.js` `apiFor` picks the API by host).
  **A push to main reaches the preview only** (web-deploy, worker-deploy; MCP tracks the preview and links to its
  pages). **asktobler.com changes only through `release.yml`** (by hand, Rob's yes): it checks the version (vN from
  main, vN.M from `release/vN`), runs every test, refuses a commit without a covering replay gate run
  (`scripts/release-gate.mjs`: a full gate on these commits, or earlier ones with no change since in `js/`,
  `catalogue/`, `data/`, `skills/` or tobler-skills' `skills/`, `src/`; regressions only with Rob's words), tags both
  repos, deploys tobler-api then tobler-web from the tags, and pushes the tags. `dry_run=yes` (the default) does
  everything but deploy and tag. **A hotfix:** fix on main first; `git checkout -b release/v1 v1`, cherry-pick the fix,
  push the branch; gate it (`replay-gate.yml` with `tobler_ref=release/v1` and the same `skills_ref`); dispatch `release.yml` on
  `release/v1` with `version=v1.1`, `skills_ref=` that release's tobler-skills tag (`TOBLER_SKILLS_TOKEN` reads and
  writes since 15 Dec, R28, so both repos carry the tag from v2 on; v1's tobler-skills commit is named in tobler's v1
  tag message). Every run record says which version made it (`release`,
  `js/release.js`). **Nightly** (`release-watch.yml`): the atlas contract (`scripts/atlas-contract.mjs`) for the
  release asktobler.com serves and for main, plus browser-web and the API check on asktobler.com; a failure opens an
  issue. **Deploys are staged** (step 3; `scripts/staged-deploy.sh`): a version is uploaded with no traffic and its
  secrets, checked, then promoted; a failed check leaves the old version serving, a failed live check after promoting
  rolls back. tobler-web and tobler-web-beta are checked by `browser-web` at the version's preview address
  (`isWebHost` in `js/config.js` knows those). Both APIs have no preview address (Durable Objects; tobler-api-beta by its
  bindings to tobler-api's) and are checked at 0% beside the old version, by a version override, with
  `worker/live-check.mjs`; every API reply names its version (`x-tobler-version`). A new Durable Object class can't go
  up as a version: that deploy fails and needs a plain `wrangler deploy` by hand. MCP deploys then checks, and a failed
  check redeploys the commit that served before (`mcp-deploy.yml`). Each deploy workflow takes `fail_check=yes` by
  hand to show the failure path.
- **Pushing:** fetch and rebase first (several chats push to main); `git -c push.negotiate=true push origin
  HEAD:main`. A push lands on beta.asktobler.com, not asktobler.com (above); say "on the preview" when reporting it. On a conflict in `index.html` or `report.html` take main's and re-run `node scripts/stamp.mjs`. (Test files
  aren't listed in `package.json` any more, so its test line no longer conflicts.) Bring a clone up to date with `git merge --ff-only
  origin/main`. If the session's safety check refuses a push to main, don't work round it: push a branch and tell
  Rob. Rerun tests and browser checks after every rebase.
- **MCP (B6, 5 Dec):** `tobler-mcp` (`mcp/`, its README): a Worker, Durable Objects per key and per day, and a
  container running `mcp/engine.mjs` (the page's tools and the sealed screen in Node). `mcp-deploy.yml` redeploys it on
  any change to `js/`, `catalogue/`, `data/ref/`, `skills/` or `mcp/` (its image holds the core), then runs
  `mcp/client-check.mjs` live; dispatch it by hand after a change to `tobler-skills`, and with `screen=yes` for a real
  screen. A change to a page tool's schema needs `node mcp/build-tools.mjs` (root `npm test` checks `mcp/tools.json`).
- **ArcGIS app:** "Ask Tobler", client ID `4GhkbypqSzSYKEb2`, in Rob's own org (`linlithgow.maps.arcgis.com`), never
  an employer's. Redirects: asktobler.com, pushpingeo.github.io/tobler and localhost:8080, each `/oauth.html`.

## Decisions that stand

The dated history and reasons are in `docs/decisions.md` (before 14 Dec: `docs/decisions-archive.md`); these shape daily work.

- **Checks** report found, none found or not checked. A source that doesn't cover a place never answers for it. UK
  nations and councils are matched on ONS outlines (a source's `in`, touched by the site grown by the check's reach;
  a new council needs `node scripts/build-uk-areas.mjs`); NL provinces and AU states the same way (7 Dec); `extent`
  boxes only at sea. A sea check applies on land
  only with the coast within its reach plus 1 km.
- **Runs are sealed.** The first run of a skill on a place waits for its plan (1 Dec): one card, in code, saying the
  site, what's planned and what will be checked and how far, from the run's own preview; its button or a pick runs
  it, and a re-run on the same outline goes straight through. The screen judges its checks with no tools. Nothing on
  the map looks like a screen until its checks have been read: what they found is drawn while the model judges (9 Dec),
  and the run card and flags wait for the judgement.
- **The offer:** code searches the atlas for the named gaps, looks at each layer first and offers only those with
  something in reach, saying what they hold. Nothing comes in without a yes; what comes in keeps publisher, licence
  and date, is held to the run's distances and isn't judged until the person re-runs.
- **Distances:** three kinds, kept apart (search, protection, impact pathway). A check owns its default reach; the
  asset extends it with a reason and a source; the person overrides both; a skill's own reach wins in its run.
  "Look out to X" sets every count check. A drawn or published shape beats a computed buffer. One ladder (within
  the site, 0–100 m … 30–50 km; in imperial 300 ft, 1,000 ft, ¼ … 30 mi); bands are for reporting, never risk;
  nothing fetched beyond 50 km. A size rule that widens the scale to global (a large wind farm, mine or plant, any site
  of 100 km² or more) keeps the checks it had, each at the further reach (Rob, 27 Nov). Main roads are motorway,
  trunk and A roads everywhere, plus B roads in the UK (Rob, 27 Nov, night).
- **Relations:** within, crosses, covers, adjacent (within 50 m, touching included), outside. An overlap under 1 m² is
  a touch; class checks count any overlap over 1 m² except from sources marked `coarse`.
- **Units:** the record is metric; code converts with exact factors (`js/units.js`); the model never converts.
- **Severity:** the model's rating is gone from screens; relevance classes set in code replace it (package E).
- **Licences:** non-commercial and Esri MLA data off unless switched on; "unknown" stays unknown; no competitor or
  commercial product names in the repo.
- **Services and sign-in:** a site from a service keeps the geometry and drops the service. Tokens live in memory
  only and go only to https `arcgis.com` hosts; secured requests never go through the Worker; secured addresses never
  reach the atlas or the model. A public service that blocks browsers goes through the Worker only when the person
  asks.
- **Map colours:** ten, from one palette (`js/findings.js` `TOPICS`), every pair of different colours at least ΔE 15
  apart (a test); topics that rarely meet share one (Rob, 8 Dec: landscape split from biodiversity, ground and soil
  from land use). Red is the site's
  alone; colour never carries identity alone.
- **The replay gate** fails on a regression, a site that didn't run, or any must fact with a check not surfaced
  (Rob, 27 Nov). Gaps are reported apart and never fail it.
- **Briefings are written by code** (2 Dec): `js/briefing.js` builds the scenes, cards and every sentence from the
  record and the patterns in `skills/video-briefing/SKILL.md`; no model is called. The card shows the record's
  figure; the voice says it to two significant figures with "about" when that changes it, never across a distance
  band (`speechFigure` in `js/units.js`; Rob, 2 Dec evening); where a thing is comes from `placeParts`. `js/briefingcheck.js` reads it back
  and the page won't play a briefing that fails. The briefing's map is a display, not an output (invariant 10).
- **The briefing's voice** (2 Dec night): Kokoro-82M in a worker, with Tobler's own text-to-sound step (`js/g2p.js`,
  misaki's dictionaries and `catalogue/lexicon.json`); no eSpeak or other GPL code, ever (a test). A name said wrongly
  is a lexicon line, heard in the `voice-samples` Action before it counts. Model files are Tobler's own (16 Dec,
  invariant 15 phase 3): R2 bucket `tobler-assets`, filled by `assets-setup.yml`, served by tobler-web at
  `/hosted/voice/`, each file checked against the hashes in `js/voicefiles.js` (never a fetched manifest); no voice
  means silent with captions, said plainly. The model is fetched ahead from the
  workspace on a desktop; report.html and video.html are cross-origin isolated by tobler-web's
  headers (`web/_headers`) so the voice can use threads (3 Dec; `coi-sw.js` and `js/isolate.js` retired 5 Dec, both
  deleted since; local checks get the same headers via `scripts/web-headers.mjs`). Anything cross-origin those two pages load must allow CORS.
- **Words people read** (Rob, 20 Dec): `docs/words.md` sets the voice and the glossary (a run is an *analysis*, or the
  skill's name where known; *AI review*, not "the analyst"; *saved*, not kept; *close*, not put away; *Tobler's data
  catalogue*, not the atlas). Code keeps its own names. `test/words.test.mjs` fails on a retired word in the page, help,
  result words or MCP descriptions beyond its `KNOWN` list, which only shrinks; a help page rewritten to it watches
  `docs/words.md` in `help/watch.json`.
- **Scope:** three skills stay visible, an early one marked. Quality means trust in the process, not scoring Tobler's
  decisions against a consultant's. New ideas go on `claude/enhancements.md`, not into the plan.

## Lessons worth keeping

1. Anything that must always be checked or said goes in code. Tool results carry facts, never instructions; when
   code holds a fact, the model points to it by id.
2. A turn can end in code: when a tool's result is the answer, let code write the reply. Buttons are an ending too.
3. Where the rules are written down and the geometry is code, don't call a model. A model asked to convert units or
   rate severity will, and the result has no source.
4. Don't offer what you haven't looked at. A catalogue record says a layer covers a place, not that it holds anything
   there. A capped answer is a sample in the server's order, never the nearest N.
5. Membership and overlap come from real shapes; a box only narrows which shapes get measured. Trim the big shape to
   the small one's box before an overlay, and measure the cheap thing first.
6. Answer per item and fall back per item: all-or-nothing fallbacks hide partial success. Public Overpass fails;
   our copy first.
7. When two parts each hold a default for the same thing, write down which wins. When a new rule lands, sweep for
   every place that answers the same question by the old rule.
8. A new field has to survive every copy to the person: record, card, map, evidence and the share link's allow-list.
   Test at the far end (the report).
9. Keep the record in values and build display lines at display time, so a units switch is a redraw. Count on every
   ladder you'll show while the features are in hand.
10. Words the person reads must match what the code did. Scripted browser checks prove the page; live replays, logs
    and the gate show the answer. Read them, and check `git status` and the live page before saying something is
    live.
11. Thinking counts against `max_tokens`; for a no-tool reading or writing job turn it off, and always handle a reply
    with no text.
12. Security: a proxy is a door (public only, on request, no tokens). An app's "Temporary Token" is the app, not the
    person: use user sign-in with PKCE, keep the verifier in the page, open the popup straight from the click. Don't
    trust a server's datum shift: take its native coordinates through Tobler's pipeline.
