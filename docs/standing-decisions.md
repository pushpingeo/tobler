# Decisions that stand

*Moved out of `CLAUDE.md` on 21 Dec 2026 (the docs diet, H24), text unchanged unless marked. `CLAUDE.md` keeps the rule; this file keeps how it's built and run. When the build changes, change it here.*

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
  trunk, primary and secondary roads everywhere (the UK's A and B roads; B roads in the UK from 27 Nov, secondary
  roads in every country from 22 Dec, Rob's choice by card). A road with a number is shown by it, its name after:
  "I 10 (Pearl Harbor Memorial Highway)". Buildings near the site are one line, counted by band out to 250 m (local)
  or 500 m, said as footprints and never as homes (Rob, 22 Dec, by card).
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

## Decided, no work (standing calls)

*Moved from `claude/plan-detail-2026-12-07.md` on 21 Dec 2026 when that doc was retired; text unchanged.*

Peat stays off until an open-licensed source (NL has one: BRO, CC BY 4.0); an old run's data pack keeps its refusal;
planning applications will be a separate "nearby" step; examples outside the UK one per country as data arrives;
`TOTAL_DAILY` stays 5,000; the repo stays public; the coast rule stays (fault 9); A3 only for the map sheet; point-only
lochs make the developable net "at most" (when it reopens); parked until after "show it": the Pro `.mapx`, live
services in project files, "Open in ArcGIS", a person's own ArcGIS service as check data; sealed runs stay; NL uses
RVO for Natura 2000; new country-only checks are candidates until designed; Tasmania's EPA sites held as
`licence_unconfirmed`; the read-only view is linked from help, not the workspace; keys stay in MCP addresses until B7;
identity: one module, four rules, network layers "present, nearest"; invariant 12 (a fetch limit of 500 is fine if
recorded and shown); "entity", not "thing" (Rob, 7 Dec); the NNN from one national layer in every Dutch province (9
Dec); SA heritage keeps State and Local, not Contributory (easy to widen); Crown Estate Round 5 kept as it is (Rob,
16 Dec: a screen's use is viewing).

**To do:** renew the Cloudflare `tobler-deploy` token and the `tobler-skills` read token around 4 Dec 2027.
