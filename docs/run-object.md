# The run object

*Written 14 Dec 2026 for H14 (the `ntrrun.js` split), before the workflow hooks went in. One object, `run`, is made by
`openRun` and passed through every stage in `js/ntrrun.js`; each stage reads what it needs and adds what it made
(`Object.assign(run, …)`). This is the list of what is on it, by the stage that puts it there. If you add a field, add
it here. Nothing outside the stages (and the workflow hooks, `js/workflows/`) should read a run object; outputs read
the record `settleRecord` returns.*

## Given to `openRun` (the caller's arguments)

| Field | What it is |
|---|---|
| `host` | The environment: `ref` (reference files), `atlas`, `grids`, `epsg`, `profile()`, `analyst()`, `release`… The page, the gate and MCP each bring their own (`js/core.js`). `release` (14 Dec, H6) is which version of Tobler is running (`js/release.js`): the page's from tobler-web's build tag, MCP's from the image's `mcp/release.json`, the gate's and try-requests' from git; none is `"local"`. |
| `site` | `{ name, feature, origin }`: the place as made (`origin.method`: words, drawn, file, service). |
| `inputs` | What was asked: `asset_type`, `asset_label`, `asset_assumed`, `stage`, `focus`, `extent` (`inside` or `around`), `capacity_mw`, `tip_height_m`, `outside_profile`, `asset_from`. |
| `asset` | The asset row the run uses (`js/reach.js` `chooseAsset`; a study's or budget's is made by its workflow's `setup`). |
| `said` | The person's distances, read: `{ search, protection, not_used }`. |
| `skill` | The parsed skill (`name`, `version`, text). |
| `study` | The study entry, or `null` for a screen. A budget's entry carries `budget` (the resolved deductions) and generated `groups`. |
| `callClaude` | The model call, wrapped by `roomy` (the larger reply limit). |
| `model`, `runId`, `onEvent`, `now`, `broughtIn` | Model id for the record; `R1`…; progress events; the clock; layers the person brought in earlier. |

## Added by `openRun` (no network)

| Field | What it is |
|---|---|
| `workflow` | The run's workflow (`js/workflows/`): screen, study or budget. Every kind-specific choice is asked of it. |
| `started` | Start time. |
| `fp` | The footprint screened (`footprintOf`): `feature`, `note`. |
| `inside` | Inside only (an area, and the person asked). |
| `screenPlace` | The one place the sealed tools know. |
| `siteKm2`, `role`, `searchArea`, `searchNote` | Area, the site's role (`js/siterole.js`), and whether it's screened as a search area, with the note. |
| `evidence` | The evidence rows (map features, `E1`…), filled by `capture`. |
| `capture` | Adds features as evidence rows, one row per entity key. |
| `idFid` | Candidate id or `osm:<kind>|<id>` → evidence id. |
| `idsSetAside` | Atlas layers whose publisher ids weren't unique this run. |
| `tools`, `exec` | The sealed place tools and the one way to call them. |
| `checked` | Every source the run read, with its result (the record's `checked`). |
| `calls` | Every tool call, with time and error. |
| `lastOut` | Dataset id → a tool's own output, for the checks. |

## Added by `gatherChecks` (no network but reference files)

`describe` (where the site is), `offshore`, `presentationP` (the presentation CRS, a promise), `config` (the screen
config), `catalogue`, `flagLimit`, `budget` (the budget plan or `null`, from `study.budget`), `scale`, `edges` (the
ladder), `plans` (every check that applies, with its sources and reach), `reachRec` (the reach record), `reach` (the
furthest reach, 0 when inside only), `runLike` (`{ reach }`, for banding), `results` (check id → its answer), `sea`,
`configUsed`.

## Added by `fetchChecks`

- `fetchBoundaries`: answers the boundaries check into `results`; evidence rows; `atlasIdsRead` (the boundary layers'
  atlas ids, for the record's `layers` table).
- `fetchLayers`: `layerPlans`, `layers`, `layerAnswers` (query → answer, with its completeness), `mergeShapes`,
  `seaJob` (raster values, a promise), `seaVals`, `valuePlans` (`depthPlan`, `elevPlan`, `trafficPlan`, `want…`),
  `valuesRead()`.
- `answerLayerChecks`: each layer check's answer into `results`.
- `fetchBroughtIn`: registers each brought-in layer's `kept` record with the host (invariant 15), then `brought` (the brought-in layers as fetched again; each with `count`, and from `js/statement.js` `broughtRead`: `at_least` and `whole_within_km` for a sample with something in it, `unread` (the query's word and why) for one that isn't a clear none, or `not_checked`).
- `settleValues`: `seaRes`, `elevation`, `elevSig`.

## Added by `traceChecks`

`checkResults` (the checks' answers in plan order, tied to evidence ids), `noCheck` (topics with no check),
`baselineLines` (what the analyst reads), `baselineCalls`, `summarise` (a source's line for the repair prompt), `origin`
(how the site was found, in words).

## Added by `judge`

`linkages` (a study with a `linkage_rule`: which records open a linkage and how each is rated, `js/linkages.js`),
`checksSettled` (from here a feature arriving again keeps its row), `analystOff`, `analystWhy`, `analystCode` (a screen
with the analyst switched off or capped), `budgetOut` (a budget's result and shapes), `parsed` (`{ json, summary }`),
`usage`, `repaired`, `debug`.

## Read by `settleRecord`

All of the above, with `linkageNotes` (what the AI review raised outside the rule, how many it left unwritten) from the
workflow's `written`; it returns the record (`{ type, tobler_run, features }`) and adds nothing else to the run. The record's
`release` ("v1", "preview 2026-12-14 a1b2c3d" or "local") is `host.release`, checked; it travels in the share link
(`slimRun`) and is shown in the report's method line and footer, the data pack's about table and MCP's screen and
`get_run` replies. Runs from before 14 Dec have none, and outputs say nothing for them.
A study's record also has `linkages_opened`, and, only where there are any, `linkages_not_shown` (kinds past the rule's
most), `linkages_unwritten` and `set_aside` (F119, 23 Dec).
The record's `said_corrected` (V3, 22 Dec; `js/saidcheck.js`), only where something changed: what the AI review wrote in
its summary, a gap or a flag's why that the record contradicts, as `{ where, said, now, check, record }`. The text in
the record is the corrected one. Counts tied to one check, a site said to be inside or covered by something, and part of a
metre that is a kilometre figure are all it looks at; what it can't compare for certain it leaves. A screen's summary that
leaves out what's on the site gets one line from the record; that entry has `said: null`.
The record's `layers` (invariant 15, phase 1): for every atlas id the run read (its checks' sources, brought-in layers,
the boundaries), the kept record's `service`, `stored_crs`, `attribution`, `catalogue_page` and `taken`, from
`catalogue/kept.json` or a record taken when the layer was brought in (`layersTable`). It travels in the share link; the
report's attributions and the data pack's services read it, and ask the atlas only for a run without it.
Since phase 2 (16 Dec) each entry also has `read_by`: who read the layer's features this run, from the layer answers
(`readByOf`): `"publisher"` (Tobler's own reader, `js/publisherread.js`), `"atlas"`, or `"atlas (the publisher didn't
answer: …)"`; a layer read in parts that went different ways says both ("…; close in, …"). Each `checked` row from
`get_data` carries the same `read_by`, and both travel in the share link. Which route is taken is
`catalogue/readers.json`'s, named in the screen config's version.
An OpenStreetMap row read from Tobler's copy also has `via: "copy"`, `data_as_of` and `osm_release` (the copy's
release folder, e.g. `2026-12-09`), so a record says which release it read (invariant 15 phase 3, 16 Dec); all three
travel in the share link.
`interimRecord` settles a copy of the run with no judgement, for the page's early draw.
`tobler_run.shapes_away` (27 Dec) is on a record only while the page holds it without the shapes of what it found (a phone, `js/shapesaway.js`). It's never stored: the page doesn't send such a record and the account
refuses it.
