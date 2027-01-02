# Tobler: rules for building

Tobler is an AI-first geospatial screening tool for environmental consultants (asktobler.com). A new chat reads the
project instructions, the plan (`tobler-workspace-plan.md` in the claude.ai project), `claude/docs-index.md` and this
file; nothing else unless its task points there. Read `claude/lessons.md` before relying on a technical detail.

**This file holds rules and where code goes, and nothing that changes daily** (Rob, 21 Dec; `test/docsize.test.mjs`
fails it over 24 KB). No dates of builds, no status, no counts, no step-by-step history. Each kind of fact has one
home; anything said twice is a pointer in one of them:

| Kind of fact | Home |
|---|---|
| Rules, and where code goes | this file |
| How a thing is built or run | a `docs/` file, linked from here |
| Everything open (items, faults, questions for Rob) | `claude/loose-ends.md` |
| Intent, last week's changes, what's next | the plan |
| History and reasons | `docs/decisions.md`, then `docs/decisions-archive.md` |
| Standing calls | `docs/standing-decisions.md` |
| Technical and working lessons | `claude/lessons.md` |

## Where new code goes

The conceptual model in short (full version, with what's built: `docs/conceptual-model.md`). Put new work under the
noun it belongs to. Don't build a noun ahead of the plan, or bend working code to fit a part that isn't built.

- **Tools do.** Deterministic and generic, no judgement (`js/placetools.js`, `js/datatools.js`, `js/geometry.js`,
  `js/epsgtools.js`, `js/transform.js`).
- **Checks measure.** One report line each, always found, none found or not checked; data, not code, read by
  `js/checks.js`. A new must-check is a line in `catalogue/config/`, not code in the run. The check, a country's
  practice, and the bindings and gaps are three parts in separate files; `nl.json` and `au.json` are generated from
  `scripts/draft-config/map.json` (edit the map, never the drafts), `uk.json` and `us.json` are edited by hand. The
  layout: `docs/configuration.md`.
- **Skills judge.** Which checks matter, the decision, the write-up. Relevance classes set in code order a screen's
  flags; the model rates no severity. The skills the model reads, and every system prompt, live in the private repo
  `pushpingeo/tobler-skills` (`skills/`, `src/prompts.mjs`), built into requests by `tobler-api`; the page sends
  prompt names and skill versions (`js/skillref.js`). Skills only code reads (developable area, video briefing,
  cartography) stay in this repo's `skills/`.
- **The asset says what's proposed; the profile says who's asking.** A number that depends on what's being built (a
  reach, a protection distance) belongs in the shared asset table (`catalogue/assets.json`, read by `js/reach.js`),
  never the profile.
- **Three kinds of distance, kept apart:** search (the check's reach), protection (a skill's deduction), impact
  pathway (not a number). A shape someone drew, above all a published zone, beats a buffer Tobler computes.
- **The record is metric; units are for display.** Code converts, with exact factors (`js/units.js`); the model
  never does.
- **A place says where** (role set in code, how it was made recorded); **data says what exists** (the atlas, with
  publisher and licence).
- **Frameworks map topics to report headings**, per job. *Not built:* flags, the map and the report use the neutral
  themes (`js/findings.js`).
- **Queries, entities, statements.** Each has one owner in code; don't answer its question anywhere else, and a fix
  that needs a second answer to one of them goes to the main chat.
  - **A query** (`js/query.js`) is one question to one source for one run, and says whether the answer was
    everything: `complete`, `capped`, `partial` or `failed`. "Not checked" and the gap list are read from queries,
    never from the model's words.
  - **An entity** (`js/identity.js`) is the real-world site, river or line a count, a flag and the map are about,
    resolved once from one or more features. Outputs join by entity or query id, never by dataset title.
  - **A statement** (`js/statement.js`) is the words a person reads for a check's answer, with its qualifiers; one
    writer for the card, report, data pack, briefing, map and MCP.

## Where the run and the page are

- **One core.** `js/core.js` (`loadCore`, `createCore`) builds the screening for the page, the gate and
  `try-requests`; each brings only its own environment. The screen config (`js/screenconfig.js`) is the one versioned
  input that says what a screen checks; every record names it.
- **A run is six stages on one run object** (`js/ntrrun.js`; ids, tracing, re-assessing and the page's session in
  `js/run/`): `openRun` → `gatherChecks` → `fetchChecks` → `traceChecks` → `judge` → `settleRecord`. Each reads what
  it needs from the run and adds what it made, so a stage can be run and tested alone. `judge` is the only stage that
  calls the model. Change a stage; don't add a seventh path through `runScreening`. The run object's fields are
  listed in `docs/run-object.md`; a new field goes there.
- **What differs between a screen, a study and a budget is the run's workflow** (`js/workflows/`, hooks described in
  its `index.js`). A stage asks `run.workflow`; it never branches on `study` or `budget`. A new kind of run is a new
  workflow file.
- **The page is `js/ws/`,** started by `js/workspace.js`. Code that runs on load lives in a file's `init…` function,
  called from `workspace.js` in a fixed order (invariant 16). State that is reassigned and shared is a field of `W`
  in `ws/state.js`, read in place and never copied into a variable that outlives the call. The site in focus and the run
  on the map are set only through `setFocus` and `setShownRun` there. Code that changes what the page shows or keeps
  says so with `changed(topic)`, which queues one repaint: the working set's order, the paints, then the save. It
  doesn't call a paint or `saveSoon` itself, and a paint never saves. A step joins with `onRepaint` in its init
  function, and nothing on a pointer move calls `changed`. What each part does (the
  tabs, the working set, the library, the account's slim-first open, parked places): `docs/page-map.md`.
- **The map engine is behind `ws/map.js`.** MapLibre and Terra Draw are called only there and in the drawing
  functions of `ws/places.js`. Other files ask in Tobler's terms (`fitTo`, `showHighlight`, `addShape`…); if a new
  need has no such function, add one to `ws/map.js`. A map library only draws what code has already transformed
  (invariant 1). Nothing that runs on a pointer move may grow with the project.

## Invariants

These must always be true. `test/invariants.test.mjs` checks the ones marked *tested*, and `npm test` runs it. If a
change would bend one, **stop and ask Rob first**, even when it seems sensible or temporary. Don't add to the
test's `KNOWN` list or loosen a check without his say-so. Explaining it afterwards in `docs/decisions.md` isn't
asking. Each entry's dates, file lists and history: `docs/invariants-detail.md`.

1. **One way for geodesy** (*tested*). Datum transformations are chosen from the EPSG registry, by
   `js/epsgtools.js`, for where the data is, and applied by `js/transform.js`. No other file holds datum shift
   parameters or picks a transformation. One exception, approved practice: `catalogue/geodesy-practice.json` may name
   an operation for a source CRS in an area, by EPSG codes only, each row with why, reference and who approved it;
   only `js/epsgtools.js` reads it. Projection maths on a single datum may live elsewhere.
2. **WGS84 in storage; true measures and true shapes** (*tested*: I14, for `js/` and `mcp/`). Places and findings
   are stored as WGS84 longitude and latitude. Every distance, bearing, length, area, buffer, grown box and local
   plane is worked out by `js/measure.js` alone, on the WGS 84 ellipsoid, and a run records how it measured; never
   Turf's sphere, raw degrees or a km-per-degree factor. Web Mercator is for display only. Which country or region a
   place is in, and what it overlaps, are decided with real outlines (`data/ref/*-areas.json`), never boxes or centre
   points; a box may only narrow a search. Accepted exception: the Worker's historic-maps request-size guard measures
   on a sphere; no answer reads it.
3. **The model never does geometry** (*tested*: tool inputs and the summaries it reads). The analyst sees names,
   sizes and at most a centre, never coordinate lists. **The model may copy coordinates, never work them out.** Three
   exceptions, each a copy: `transform.points`, numbers the person typed; a document's coordinates, copied by the reading
   route (`js/docread.js`) with their page, which code checks against the page before anything is built; and what's
   printed on a map figure (`js/figurecopy.js`): its scale, paper size, scale bar labels, place names or postcode, and
   map centre or grid reference. It gives no position of its own: none on the picture, and on the ground only a centre
   or reference printed there. Code checks the copy where it can, the person sees each value and can change it, and
   nothing is placed until they say so.
4. **Honest about gaps** (*tested* in `data.test.mjs` and `ntrrun.test.mjs`). A source that failed or wasn't checked
   is "not checked", never "none found". A licence that isn't stated stays "unknown".
5. **Provenance travels.** Every place records how it was made (`origin.method`), and every run feature carries its
   source, licence and date. Known gaps in tracing are in `claude/loose-ends.md`; don't add new ones.
6. **No CDN at run time** (*tested*). Pages load only vendored files.
7. **Signed out, nothing leaves the browser; signed in, the account keeps what it holds** (*tested in part*: I7,
   `test/auth.test.mjs`, `test/accountlogs.test.mjs`, `scripts/browser-signin.mjs`). How each part is built:
   `docs/accounts-and-privacy.md`.
   - Signed out, Tobler works in full; places, runs and files stay in the browser, and nothing is stored on Tobler's
     servers except what the person shares with Copy link.
   - Signed in, the account's places and full run records are kept as made until deleted. Moving work from the
     browser into the account is offered once, with a yes; never both live.
   - A file's bytes are never stored, only the place made from it. A document's text, or one picture of a map figure's
     page, goes to the model once, with a yes, and Tobler keeps it nowhere. What was copied from a figure is kept with
     the site made from it.
   - Secured-service data is never stored, except a place the signed-in person says yes to (its outline and the
     service's name, never its address or token). Runs that read a secured layer stay in the browser.
   - Session logs (while "Share my sessions" is on) are kept 90 days: what was typed, what the analyst did, the
     outlines of places used; never a file's bytes, a document's text, a figure's picture or the values copied from
     it, a key, or where someone's own location is (a site made from it, and every turn while it's in the conversation).
   - Deleting a site, a project or an account erases it from Tobler's servers, with the share links made from it: at once
     from the library or for an account, after 7 days where the page offers an Undo (the bin, or asked for in words);
     `web/accounts/erase.mjs` and `deleteaccount.mjs` are the only owners.
8. **One model setting** (*tested*). The model id is set in `js/config.js` and the Worker's environment only.
9. **Rules live in skills, not prompts.** Expertise goes in `skills/*/SKILL.md`; tools stay deterministic and
   generic. Don't add a rule to fix one evaluation case.
10. **One presentation CRS per run** (*tested*). The coordinate system that outputs show is chosen once, by
    `js/presentation.js` from `catalogue/grids.json` and where the site is, recorded in the run with the operation
    that reaches it, and read by every output through its `projectorFor`. No output picks its own.
11. **Grid labels follow the run's CRS** (*tested*: `test/gridlabels.test.mjs`, I11). Every coordinate label is
    written by `gridLabel` in `js/presentation.js`: whole metres, never decimals or kilometres. A run without
    recorded axis units, or in units other than metres, shows no labels and says why.
12. **A query says whether it's complete** (*tested in part*: I12, `test/query.test.mjs`). Every layer a run reads
    records `complete`, `capped` or `partial`, with the reason, set in code from what the service said. A capped
    count is "at least N"; a nearest from a capped query only where a close-in query backs it; a capped or partial
    query never reads as "none found". Fetch near first, then widen.
13. **One owner each for "on the site", "how far it looks", joins and a run's key** (*tested*: I13,
    `test/joins.test.mjs`, `test/runkey.test.mjs`). How a feature sits against the site is decided only by
    `js/relation.js`; a check's reach only by `js/reach.js` (`withinReach` the one comparison); outputs join by
    entity or query id. A screen on the page is known by its site and number, built and resolved only by
    `js/runkey.js`; never "the newest run of any site".
14. **One owner for fetched layers** (*tested*: I15). A layer is read in the publisher's own coordinates where it
    has them and taken to WGS 84 by Tobler's pipeline (invariant 1), through `js/nativefeatures.js` alone. Where a
    layer still arrives in WGS 84, the record says the server chose the shift.
15. **The atlas finds; Tobler keeps** (*tested*: I16, `test/readroute.test.mjs`, the gate's `--atlas=off`). The atlas
    is how Tobler finds data, and Tobler needs it for nothing else. A chosen layer is read from its publisher using
    Tobler's kept record (`catalogue/kept.json`), by Tobler's own reader; hosted copies and OpenStreetMap from pinned,
    hash-checked releases (`catalogue/pins.json`). A publisher that fails is asked again close in, then reads "not
    checked"; the atlas never reads a layer for a run. Refreshing a record from the atlas is a deliberate, logged
    step. New code doesn't add atlas calls to a run. How it's built: `docs/atlas-finds-tobler-keeps.md`.
16. **Nothing in the workspace runs on import** (*tested*: I17). A module under `js/` makes no call and touches no
    page global at its top level; code that runs on load is in an `init…` function that `js/workspace.js` calls. The
    pages' entry files (`js/*page.js`, `js/workspace.js`) and workers are exempt.

## Geodetic integrity

How Tobler keeps positions right with a model in the loop. The invariants above enforce parts of it.

- **The model never touches a coordinate** (invariant 3). It reads names, sizes and distances; tools compute.
- **Each decision happens in one place, from the registry, and is recorded.** Transformations are chosen by
  `js/epsgtools.js` (invariant 1); the presentation CRS by one module from a grid table (invariant 10). Each writes
  what it chose, its EPSG code and its accuracy into the run record: provenance for coordinates, as for data.
- **Skills hold the conventions; code enforces what must always hold.** The coordinate-reference skill (in
  `tobler-skills`) says when to ask and how to choose; `skills/cartography/` says how maps show position.
- **Check against independent truth.** Control points with published coordinates in both systems must come through
  the pipeline within the operation's stated accuracy, as unit tests. Where a service gives native coordinates,
  compare its WGS 84 output with Tobler's own transformation: about 100 m in Great Britain means one side skipped the
  OSGB36 shift (lesson 12); 1 to 2 m is two valid transformations disagreeing. Round trips return the start point.
- **Say what isn't known.** A file converted elsewhere without saying how is recorded as "conversion unknown" and
  the sheet says so.
- **Don't claim more accuracy than the sources have.** No grid lines or graticule on screening maps; ticks only;
  distances to the metre only where the sources support it.

## Ask Rob first

- Anything that bends an invariant.
- Changes under `worker/`: a push deploys the Worker. **Standing go (Rob, 4 Dec 2026):** new Workers may be deployed
  once their tests pass, and changes to `tobler-api` once `worker/` tests, `npm test` and the browser checks the
  change touches pass; tell Rob what was deployed and tested. Still ask first for: moving asktobler.com (or any live
  domain), anything that adds cost, secrets, and deleting anything. If a deploy breaks the live site, roll it back
  first, then say so.
- A new dependency, external service or data source, or a change to licence handling.
- Deleting files or features, rewriting history, or force-pushing. Never delete branches.

## Approximations

End each piece of work by saying what was approximated and whether it can change an answer. One that can change an
answer (which data a site gets, a count, a decision) is asked about first, not parked as a small fix.

## Before pushing to main

The full version of this list, with the reasons: `docs/running.md`.

- `node scripts/stamp.mjs`, then `npm test` (which includes the invariants). In a fresh clone, `npm ci` first.
- **The replay gate**, for any push that can change an answer (checks, the catalogue, skills, reach, the run, data
  tools). It's private, in `pushpingeo/tobler-skills`: push a line to its `.github/replay-gate-request`, or dispatch
  `replay-gate.yml` with `tobler_ref=<branch>`. Put only the top of its `report.md` in a public push note. A
  regression is fixed or explained to Rob before the next push. Never open or tune to `expected.json`.
- Run the browser checks the change touches and look at the phone screenshots:
  `node --import ./scripts/route-local.mjs scripts/browser-x.mjs` (no server needed; they prove the page, not the
  answer).
- Search for the commercial site-report product's name before any push touching checks, distances or skills. It
  must never appear in the repo.
- **Help pages and this file are watched** (`help/watch.json`). When `npm test` raises one, read it against your
  change, correct it, then `node scripts/docs-watch.mjs reviewed <page>`; never record a page you haven't read.
- **Pushing:** fetch and rebase first (several chats push to main), rerun the tests, then
  `git -c push.negotiate=true push origin HEAD:main`. Never chain the push after the tests with `;`. A push lands on
  beta.asktobler.com; say "on the preview". asktobler.com changes only through `release.yml`, on Rob's yes
  (`docs/releasing.md`, which also holds the checklist run at each release). If the session's safety check refuses
  a push to main, push a branch and tell Rob.
- Tell Rob what was and wasn't tested, and log judgement calls in `docs/decisions.md`.

## How things run

Tests, browser checks, Actions, live replays, what the workspace can reach, stored runs, MCP and the ArcGIS app:
`docs/running.md`. The preview, a release, a hotfix and staged deploys: `docs/releasing.md`. Which file holds what
(accounts, tabs, the owners, configuration, the MCP desk): `docs/code-map.md`. Standing calls
(sealed runs, the offer, distances, licences, map colours, the briefing and its voice, words people read):
`docs/standing-decisions.md`.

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
