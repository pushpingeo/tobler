# Decisions log

Judgement calls made while building, newest first. Bigger product decisions live in the plan doc (`tobler-workspace-plan.md` in the claude.ai project).

Entries from before 1 Dec 2026 are in [`docs/decisions-archive.md`](decisions-archive.md) (moved 8 Dec 2026 to keep this file short for new chats), apart from work package R (30 Nov), which code still points to. Nothing was changed in the move. Older entries move there in batches; search both files for an old date.

## 14 Dec 2026 (~07:45): F91, a document's UTM zone is read as UTM, and a named grid must fit the numbers

- **The fault (architect, 13 Dec night; reproduced 14 Dec):** `crsFor` in `js/docread.js` matched "wgs 84" before
  anything else, so "WGS84 UTM Zone 30N" came back as EPSG:4326 "named in the document" and `pointsFile` wrote it
  into the file: eastings and northings went in as degrees.
- **Fix:** `epsgFromWords` in `js/fileimport.js`, beside `epsgFromPrj` and sharing its UTM table (`utmCode`), reads
  a datum, zone and hemisphere (WGS 84, ETRS89, ED50, NAD83 UTM; GDA94 and GDA2020 MGA, including "MGA94"; a bare
  "EPSG:nnnn"). `crsFor` asks it first. **A datum is never assumed** ("UTM zone 30N" alone gives no site, said why:
  WGS 84, ETRS89 and ED50 UTM differ by up to about 100 m), nor a hemisphere for WGS 84 (ED50, ETRS89 and NAD83 UTM
  are north only). **A named system is used only where the numbers fit it:** degrees for WGS 84, eastings and
  northings in range for a grid; otherwise no site and the card says why. Judgement call: refuse rather than fall
  back to the British National Grid guess, since a document that names a system and doesn't fit it is the case
  where a guess is most likely wrong.
- **The file reader's short table** (`epsgDef`) gains NAD83 / UTM 1–23N and GDA94 / MGA 48–58 (projection only;
  the datum transformation still comes from the registry), so every code the words give can be read. GDA2020 / MGA
  stays with the grid table. A code the reader can't read now gives the reader's own reason on the card, not a
  generic failure.
- **Tested:** `npm test` (five new docread tests: the fault case end to end against pyproj to 1 cm, northing first,
  GDA94 MGA 55 and NAD83 UTM 11N through the registry within 3 m, a table of 20 phrasings, and the numbers-don't-fit
  cases; `scripts/docread-utm-fixtures.py` makes the reference values); `browser-docread` and `browser-pdf` (desktop
  and phone). `help/places.html` updated. Not tested: the card's new "why" line in a browser (only the unit tests
  read it); a real UTM document read live. No gate: documents don't feed the replay sites, and `.prj` codes are
  unchanged.

## 13 Dec 2026 (~23:55): country gates from the held-back EIAs, the scorer's side (Rob)

- **Rob (23:13):** make gates for the US, Australia and the Netherlands from the held-back documents downloaded that
  evening. His calls (23:20): boundaries from official GIS first, Rob georeferences the rest; a country's gate is
  report-only until he has seen its baseline; the held-back documents become the ongoing gate (they stop being a blind
  test over time, which he accepted); go with what's there (Arica not downloaded; Riverside is 5 exhibits).
- **Answer sheets are written by fresh agents** that read only the held-back documents, never the configs or the
  practice packs (whoever drafts a country's practice doesn't write its answer sheets). Build chats don't open them.
  They go in `tobler-skills` as `eval/replay-us/`, `-au/`, `-nl/`, each a set for `--dir=`.
- **`scripts/replay-score.mjs`:** `COUNTRY_KIND_CHECKS`, the kinds of the answer-sheet brief's vocabulary mapped to
  checks, written before any sheet existed. It applies only to a sheet with a `country`, so the UK set scores exactly
  as before (the last UK gate re-scored: every outcome identical, 8 sites). Kinds with no check (wetland, threatened
  ecological community, archaeological site, mine, solar farm, state priority habitat) score no_check: a gap.
- **`scripts/replay-gate.mjs`:** `--report-only` (writes the report and baseline, always exits 0); `--sites=` matches
  ids case-insensitively (the new ids are lower case). `judgement-score.mjs` reads the country kinds for found rows
  (a found row already matched a check, UK first, so nothing UK moves).
- **Tested:** `npm test` (new test: country kinds apply only with a country); the UK re-score above. Not tested: a live
  country gate run (waits on the sheets and boundaries).

## 13 Dec 2026 (~22:45): the site is picked from a file layer by layer, in a panel over the map (Rob)

Rob, 21:21, dropping the Barachander NTS: "way too much text". The file card listed every drawing (314: "Turbine
Layout 1…9", 112 track pieces) with the reading notes under it. Now the chat gets one line ("12 layers that could be
the site. Red Line Boundary looks like the site.") and "How this was read" folds away; a panel over the map
(`#filepick`, top right; on a phone at the top, with the sheet lowered until a site is made) steps through layers,
drawing the one on show and what's picked, nothing else (a national map has 25,000 shapes). `js/filepick.js` (no DOM)
orders them: a boundary-named area on the most detailed frame, an inset's copy (marked), areas, points, lines, then
layers of over 1,000 shapes; a GIS layout's furniture (legend, text, "…Anno") isn't offered. A boundary on the main map
is picked at the start with its reason (Rob, 21:28: no harm in a likely default); otherwise nothing is. Several shapes
make one site or separate sites (asked again over 50). Rob, 21:55: **only sites are kept**; keeping the other layers as
context was dropped (it would also have widened invariant 7), and with it the topic matching.
Rob's second example, the Crown Estate's OTNR generation map (5 MB, 1:5,000,000, 61 layers), never finished reading:
joining 66,000 strokes compared each with every other, and nesting 24,000 rings did the same. Ends are now indexed
in cells the size of the join tolerance, making the same choices as before (2,000 random cases compared, and
Barachander's layers identical to the metre-square), and a ring is tested only against rings whose box holds it. It
reads in about 28 s (in the page about 22 s, with only "Reading your file…" meanwhile). Its datum waits for a decision
(the map reaches past the British grid's area), as designed. Tested: `npm test`; `browser-sitefile` 52/52,
`browser-pdf` 10/10; Barachander and the OTNR map dropped on the page and looked at, desktop and phone. Not tested on
a real phone or with the live model.

## 13 Dec 2026 (~21:30): the composer's buttons stand in two columns on a wide screen, one row on a phone (Rob)

Rob, 19:46: the four buttons in a row left the message box narrow (his screenshot, the web page: the placeholder in
three lines). Wide screens now have find over draw on the left and mic over send on the right, the box between
taking the width (CSS grid on `.ask`, no markup change; the box is at least as tall as a column). First tried on the
phone too: the empty composer went from 54 to 98 px and the half sheet's conversation from 275 to 231 px, and
`browser-ux` "a short turn that fits ends at the bottom" failed. Rob, 21:19: stack on the web page, keep the row on a
phone, where height is short and the placeholder is already the short one. Tested: `npm test`; `browser-panel`,
`browser-ux`, `browser-typeahead`, `browser-placesearch` all pass; the box measured and looked at, desktop and phone,
empty, with a long message and with the mic hidden.
## 13 Dec 2026 (~21:00): country practice from real EIAs (Rob's picks, 19:50–20:13)
- **Source:** `claude/eia-practice-summary-2026-12-13.md` and four practice packs in the claude.ai project; Rob chose
  from groups A–D one at a time, taking Claude's recommendation on each. Held-back documents weren't read.
- **US practice (`us.json` now has a country, edited by hand):** Superfund 1.6 km and cleanup 0.8 / 1.6 km (ASTM
  E1527-21), homes 0.8 km local, schools a must in California only (`must_in`, CEQA Appendix G; the 1 km search kept,
  Rob 19:14; the quarter mile is the imperial ladder's band). Flood zones open to the US with FEMA's NFHL (two
  bindings of layer 28: the 1% zones by `FLD_ZONE`, the 0.2% by `ZONE_SUBTY`), and a new `air.us-nonattainment`
  (EPA Green Book, seven standards). Critical habitat stays not a must until USFWS's layer is bound (NOAA's marine
  layer's box covers inland, so a must would read "none" inland).
- **NFHL "nothing at all" is not checked (`fills_coverage`, `js/ntrrun.js`).** NFHL tiles every community it maps,
  zone X included, so an answer with no feature in reach means no digital map there. A binding's `fills_coverage`
  is the reason said; zone D (undetermined) is a `no_data` placeholder. A capped or failed answer is left as it was.
- **State outlines for the US** (`data/ref/us-areas.json`, Census cartographic boundary file, 2025, 50 states and DC,
  public domain; built by the `build-region-areas` Action). Practice by state uses the existing `must_in` and `in`;
  no per-state reach was needed (Tasmania's, the only one, is parked).
- **Australia and the Netherlands stay script-made drafts**: changes went into `scripts/draft-config/map.json`. The
  script now carries practice rows (each with why, source and `from_pack`; the test checks it) and a gap kind
  `restricted` (a register that isn't open; the line says who to ask; card words "is a restricted register"). New
  live checks: `hazards.bushfire-prone` (NSW, Vic, WA layers; a must in NSW and SA; SA a gap until the Code's
  overlays are in), `indigenous.native-title` (NNTT determinations, claims, ILUAs), `indigenous.aboriginal-heritage`
  (Victoria's sensitivity areas; NSW, Tas and SA restricted from day one, Rob's yes; WA held for its non-commercial
  terms), `water.flood-defences` (NL: primary and regional defences, the water boards' protection zones),
  `heritage.conservation-areas` opened to NL (the RCE's protected townscapes). Archis added to NL scheduled
  monuments' ask. Coverage per region now counts `must_in`, as the config view does.
- **Kept at the default:** NL Natura 2000 at 10 km (Claude's steer, Rob agreed: nitrogen is its own check, as review
  F decided; `nl.nitrogen` stays a candidate because a value at the site needs code); NL scheduled monuments, council
  records and boundaries; AU permitted sites.
- **Share-alike (Rob, 20:05):** a licence class `share-alike` (CC BY-SA and the like), used by default, with a
  setting ("Use share-alike data") to switch it off; the data pack copies it with a note that what's made from it
  carries the same licence. ODbL stays open: OpenStreetMap's maps and reports are produced works.
- **Asset table:** US wind extends homes to 3.2 km (2 miles, noise receptors in Maine's Silver Maple application; one document). NL wind's 15 km is already inside the tip-height extension (15 to 45 km); Maine's 8 miles waits for a scenic resources check.
- **Not built, and why:** BAG for Dutch homes (BAG counts dwellings, the check counts residential land: a meaning
  change, so the opt-in `replaces_osm` rule waits with it); the other new layers wait on the atlas
  (`docs/atlas-requests.md`, 13 Dec); the other asset-type distances wait for checks to use them.
- **Skill:** ntr-screening 4.7-draft (tobler-skills): restricted registers, what a desk screen can't see, share-alike.
## 13 Dec 2026 (~20:20): who failed, and when a re-run may help (Rob's Barachander run)
- **Cause:** 16 of 32 layers failed with "Unexpected end of JSON input". The atlas's Pages deploy at 17:57 published
  1,385 of 4,096 catalogue files empty; the atlas failed on its own record and Tobler said "the publisher's service
  didn't answer". Asked of the atlas in `docs/atlas-requests.md` (13 Dec).
- **What changed:** `js/atlasclient.js` marks any atlas error that isn't "Couldn't fetch features: …" (the atlas's words
  for a publisher's failure), and an empty or unreadable body, as the atlas's own; `get_data` then says "The atlas
  didn't answer for this layer (…)". `settleScreen` adds "running the screen again may settle it" (and `outage: true`)
  when every must-check holding a topic short failed only because sources didn't answer; not for a licence, a missing
  layer or a cap. The decision value is unchanged; the analyst sees the new not-checked words only on a failure.
- **Not done:** no retry for an atlas-side failure (an empty file stays empty for an hour in the atlas's cache).

## 13 Dec 2026 (~20:00): a document's text read for the site and the proposal (invariant 7 reworded, Rob 16:33)
- **What:** a PDF with text (from `readFiles`' `documents`) is offered for reading on its own card, saying what goes
  where; nothing is sent before "Read it". `js/docread.js` sends the pages (whole pages, up to 250,000 characters) to
  tobler-api's `/v1/read` (document-reading skill, no tools, thinking off, 16,000 tokens). The result card shows the
  summary, what's proposed, where, the area and what it says it will assess, each with its page.
- **Coordinates are kept only if code finds both numbers on a page** (`checkCoordinates`). A cited page is tried
  first; if they aren't there, the pair is kept only when it's printed on exactly one page (the model cites printed
  page numbers: Lairg III's Table 4.1 is printed page 9, PDF page 15). The grid is decided in code (`crsFor`): named
  wins; otherwise six-figure eastings and northings in Britain's range are British National Grid, said as a guess
  and left to the file reader (no `crs` in the points file, so it records the guess itself).
- **The site** is made in code from the kept points, a width round each that the person picks (100, 250, 500 m),
  through `readFiles` → `placesFromFile`, so the datum step is the registry's (invariant 1). `origin.document` names
  the file, page and table. The screen is then sent in the person's words, built from the extract ("Screen X for an
  onshore wind farm: 20 turbines, 230 m to blade tip, up to 132MW (file, pages 6, 14)"), so `assetwords.js` reads
  the asset as from anything typed, and the plan card holds it as usual. A first try ("for environmental constraints:
  an onshore…") wasn't read as an asset: the words now lead with "for an".
- **Invariant 7** reworded in CLAUDE.md as agreed. I7 now also checks `pdfread.js` makes no calls, `docread.js` calls
  only `/skills` and `/v1/read`, the page's session log of a reading carries no text, and the Worker's reading route
  stores nothing.
- **Judgement calls:** the widths (100/250/500 m) are mine, a site for screening, not a red line; a document whose
  only map is a GeoPDF still gets the reading offer under the file card. The skills manifest stand-in
  (`test/fixtures/skills-manifest.json`) gains document-reading 1.1, as live.
- **Approximations:** the site is circles round turbines, not the applicant's boundary (Lairg III: 3.9 km² at 250 m
  against ~18.6 km² stated); that changes which data a site gets near its edges. The card says how it was made. The
  model's summary may still quote printed page numbers; the card's pages are code's.

## 13 Dec 2026 (~18:30): GeoPDF maps read as site files (Rob's yes to pdf.js and pdf-lib, 16:33 and 17:07)
- **What:** a PDF dropped on the page (or picked) goes to `readFiles` like any site file. `js/pdfread.js` reads each
  page's map frames (ISO 32000 `/VP` → `/Measure /GEO`: box, GPTS, LPTS, WKT; pdf-lib, since pdf.js doesn't expose
  them), fits page → grid by least squares through the control points (refused above 2 m residual), and reads what's
  drawn layer by layer (pdf.js's operator list: optional content groups, the graphics and text matrices, clipping
  rectangles). Strokes are joined end to end; a boundary that runs past the map's clip is closed along it the shorter
  way round and cut to it (Sutherland–Hodgman), and that's said; rings inside rings are holes; one- or two-glyph text
  runs (map symbols) are points, the smallest glyph's centre kept. Shapes come out in the map's own grid with its WKT
  and go through the shapefile route (`converterFor`, `epsgFromPrj`, the native-reading core), so the datum
  transformation is the registry's (invariant 1). Projection is built in `js/fileimport.js` and passed in
  (`projectFor`), so invariant 10's allow-list is unchanged.
- **Offered:** named layers only, boundary first (`PDF_BOUNDARY`), then markers, then the rest; layers named "Other
  N", "Image", "Labels" and the like are left out and the card says how many. The view goes to the boundary from the
  most detailed frame (not an overview inset). The card has one line per frame: read to about N m (half a point at the
  map's scale plus the fit), derived from the plan, not an official boundary; the place's origin carries `document`
  (file, page, frame, accuracy, "derived from the plan").
- **Barachander NTS, page 29 (development; the document is in `tobler-skills`' eval, not here):** both frames fit
  (0.15 m and 0.22 m); the red line 846.3 ha gross with two holes (53.09 ha, 0.65 ha), 792.4 ha net, matching the
  8 Dec prototype (7.924 km²); nine turbines, good to about 29 m (the "E" and "!" glyphs' centres differ by 1.6
  points, ~11 m); read in about 2 s in the browser. Holes are still filled when a site is made (fault 68, parked):
  the card's steps say "2 holes filled (adds 53.73 ha)".
- **Lairg III scoping report:** no georeferencing, so "no georeferenced map in it"; its text (94 pages, ~211,000
  characters, about 53,000 tokens) is kept on the file (`documents`) for the reading route, not built yet.
- **Libraries:** `pdfjs-dist` 6.5.438 (Apache 2.0; the legacy build, which also runs in Node) and `pdf-lib` 1.17.1
  (MIT), pinned devDependencies, copied by `node scripts/build-vendor.mjs pdf` to `js/vendor/pdf.js`,
  `pdf.worker.js`, `pdf-lib.js`; loaded only when a PDF arrives (checked). About 2.3 MB.
- **Also:** `epsgFromPrj` knows Esri's `GCS_North_American_1983` (EPSG:4269).
- **Checks:** `test/pdfread.test.mjs` (6: frame closure, holes, lines, the fit, GDAL's sample GeoPDF, a plain PDF);
  `scripts/browser-pdf.mjs` (10, desktop and phone); sitefile 52, panel 28, ux 40; `npm test`. Docs: places (a
  GeoPDF line under boundary files) and gis; MCP is unchanged (a host can't pass a 5 MB PDF as base64).

## 13 Dec 2026 (~17:10): Find is a magnifier in the box, one click (Rob, 16:33: two clicks defeats a quick search)
- `#findbtn` sits beside the draw button; one click turns the box into a place search (the button red, the
  placeholder saying so), a second click, Escape, a pick or a send ends it. The mode chip is gone (the red button and
  placeholder say the mode); the draw tray is drawing and files again, and opening it ends Find.
- Phone: four buttons left the box about 160 px wide, so the placeholder ran to three lines and the box jumped on the
  first letter; the phone placeholders are now one line ("Where should we look?", "Type a place name") and the box's
  gap is 4 px.
- Checks: panel 28/28, typeahead 30/30, ux 40/40 and the other eight touched pass; `npm test` passes.
- Also answered (16:33): invariant 7's new wording approved; pdf.js approved, with the ask to consider a library that
  reads GeoPDFs at the same time; a separate Worker route for reading a document approved
  (`claude/pdf-drop-design-2026-12-13.md`).

## 13 Dec 2026 (~11:45): the panel and the map as one (the whole-panel review; Rob's go 10:38, yes to removals 10:58)
- **Review:** a cold-eyes product designer looked at 45 live screenshots (desktop and phone; find, a vague site, a
  screen, a follow-up, the `?modes=1` menu) and the code: `claude/panel-review-2026-12-13.md` in the claude.ai project.
  Its rule: when the panel asks about a place, the map already shows what's needed to answer. Controls: the button
  beside the box sets the site; the chips are the skills; the box takes the rest.
- **The map is on the town before the reply shows** (rule 1; `settleView` in `js/placetools.js`, called by
  `ws/chat.js` at the end of a model turn). If the turn searched, made no place and didn't move the map, and a
  candidate of a settlement or council kind (`AREA_KINDS`) has a name the person's message contains, it goes through
  `show_area`, so show_area's own rule (don't take a view of the person's places away unasked) still holds. Before,
  the same Kimberley request left the map on Europe in one run and on Kimberley in the next. Unit test in
  `test/data.test.mjs`. Approximation: the first matching candidate in the search's order wins; a same-named town
  abroad could be taken if it came first with a settlement kind (Natural Earth's are "populated place", not matched).
- **The tray from country scale** (rule 2; `openTray`): below zoom 9 it goes to the last area shown (`W.lastArea`,
  set by `host.showArea`), or the place in focus. No hint yet when there's neither.
- **The tray is "set the site"**: Find a place by name first, then the drawing tools and a file. Find (`js/ws/modes.js`,
  rewritten) is one-shot: a chip in the box, Photon suggestions from two characters, Enter takes the first, a pick
  makes the place in code (no model call), the last row "Send '…' as a message" sends the words as typed, and a pick
  or a send ends it. **Removed (Rob's yes):** the "Suggest places as I type" setting (type-ahead now runs only in
  Find; a stored "on" is ignored), the "+" button, the "/" menu and `?modes=1`. The pressed tool showed white on
  white (hover beat `aria-pressed`): fixed. Suggestions take focus on mousemove, not mouseenter (a list opening under
  a resting pointer took its focus). The phone tray is one row (34–36 px buttons).
- **The place card's one action is "Screen it"** (Rob's yes): with nothing held it asks for the screen in code
  (`screen_site`, so the plan card comes up, no model call); held runs keep "Yes, go ahead" and "Use all of it". Its
  question reads "Is this the right place?". Not done: code writing the one-line reply under a card so the analyst
  doesn't ask a second question (a prompt change in tobler-skills).
- **Smaller:** skill chips hidden (visibility, so nothing jumps) while a turn runs or a plan card waits at the end of
  the conversation; the welcome card hidden once a place exists; a found point zooms to 15 (a town 12), not 11; the
  activity line says "Choosing from what was found…" after `find_place`; a folded plan card reads "Screening X · as
  planned", not "Ready to screen X · run"; on a phone the sheet drops to half when a screen starts (the run card
  still opens it tall, Rob's 30 Nov call) and the map credits start as the (i).
- **Checks:** `scripts/browser-panel.mjs` (new, from `browser-modes.mjs`; 28 of 28), `browser-typeahead.mjs` (now
  Find; 30 of 30); placesearch, ux, run-card, welcome, draw, sheet, study, sitezoom, cards, sitefile, guide,
  startview all pass. `npm test` passes. No replay gate: nothing a run reads changed (`exec` only records what a
  tool did).
- **Not built from the review (later):** reach rings on the plan card; highlighting what a follow-up names; the
  welcome card's rows as Find/Draw/File/Describe; "Tap" for "Click" in touch hints; three sheet heights per state.

## 13 Dec 2026 (~10:50): no map-wide search effect; the five to try are gone (Rob, 10:35)
- Rob tried the five (`?searchfx=`): none works; an effect at the middle of the screen fails in too many cases, and
  the wait belongs in the chat. Kept: the activity line (its dot's rings, the count and who has answered) and each
  candidate dropping onto the map as its source answers. Removed: `startSearchRipple`, `stopSearchRipple`,
  `searchFx`, `SEARCH_FX` and their CSS; the `?searchfx=` switch does nothing now. Check: `browser-placesearch.mjs`
  asserts nothing moves on the map as a whole (16 of 16); typeahead and modes 26 of 26 each.
- Also agreed (10:35–10:38): "+" doesn't replace the draw button; nothing more is built on the tools menu or place
  search until a whole-panel review (the panel and the map together) is back; Rob approved acting on its outcome.

## 13 Dec 2026 (~10:45): a screen's zoom keeps the site in sight (Rob, 10:01: Kimber village went to a regional view)
- Fitting to a run's findings (`showRunOnMap`, and "show these" from the analyst, `showFindings`) goes out no further
  than one zoom level below the zoom that fits the site (`siteFloorZoom`, `fitAroundSite` in `js/ws/map.js`): the site
  then fills about a quarter of the visible map, at any site size. A point site counts as 200 m across. When the
  findings' box needs more, the view centres on the site at that zoom (the floor wins over the fit's maxZoom of 13; a
  150 m site lands at about 16). Not changed: a check's own "show on the map" and a flag's feature, where the person
  asked to see those features. Found on the way: `easeTo`'s `padding` becomes the map's standing padding in MapLibre,
  so a one-off `offset` centres it instead. Check: `scripts/browser-sitezoom.mjs` (6 of 6).

## 13 Dec 2026 (~10:15): the tools menu and mode chips, a prototype behind ?modes=1 (Rob, 09:32 and 09:36)
- Rob: type-ahead doesn't fire once the place is inside a sentence; could tools and skills be picked from a menu, with
  a chip showing what's active (as in VS Code)? Design and a cold-eyes UX review, with what changed because of it:
  `claude/composer-modes-design-2026-12-13.md` in the claude.ai project.
- Built (`js/ws/modes.js`; type-ahead takes a mode through `setTypeaheadMode`): "+" in the box (it takes the draw
  button's place) and "/" open one menu, skills first, filterable; "Find a place by name" and each skill set a chip;
  under a chip every keystroke from two characters searches Photon, the last row hands the words to the analyst, and
  a pick ends the mode. A skill's chip offers the place in focus first; a picked place is asked for in code
  (`screen_site` for the plan card, `run_study` for a study), as the skill chips already do. Without the flag nothing
  changes. Check: `scripts/browser-modes.mjs` (26 of 26).
- Not built from the review: the phone menu as its own sheet; rings that can be picked on the map; in-sentence
  type-ahead (the reviewer's simpler alternative, to weigh against the menu after a test with consultants).

## 13 Dec 2026 (~09:40): type-ahead in the chat box; search effects to try (Rob, 08:40 and 08:47)
- **Type-ahead** (Rob: "put photon in as a setting"): Settings → "Suggest places as I type", off by default, stored as
  `typeahead`. Suggestions from Photon's public server (Nominatim forbids autocomplete), after a 280 ms pause, biased
  to the map view, remembered for the session; only for short place names (`suggestQuery` in `js/gazetteer.js`: up to
  six words and 60 characters, a leading "find"/"screen" and a trailing "for …" taken off, never coordinates or grid
  references). Up to five chips above the box and faint rings on the map; arrows move through them and the map follows
  one that's out of view; Enter or a tap picks. **A pick is made in code, with no model call:** looked up in Nominatim
  by its OSM id (one request, so the place has its real outline and the same fields as find_place's), kept as a
  candidate (`keepCandidate`), built by `make_place` as `named_place` (high), with the reason saying it was picked from
  the suggestions. If the lookup fails, the words go to the analyst as a normal message. The setting's text says
  what's typed goes to komoot while it's on. Check: `scripts/browser-typeahead.mjs` (26 of 26).
- **Search effects** (Rob: the ripple fixed to the screen looks artificial when the map is panned): five, picked with
  `?searchfx=` until Rob settles one (`searchFx` in `js/ws/map.js`): centre (the first version, still the default),
  anchored (pinned to the map, pans with it), edge (the visible map's edge breathes red), sweep (a red line along the
  top of the visible map), calm (nothing on the map). Not yet chosen.

## 13 Dec 2026 (~09:10): finding a place, quicker and visible while it searches (Rob, 07:01: "go with your suggestion")
- **Measured first** (`try-requests`, eight place requests): the model's rounds were 1-2 s each; `find_place` was most
  of the wait, about 2.5 s typically, because the analyst sends three spellings and Nominatim's one-a-second queue ran
  them in turn; catalogue searches (`kind`) took 8-16 s, waiting on slow publisher layers to their 10 s limit. My
  guess beforehand (the model) was wrong.
- **Nominatim gets the main spelling only**; the others go to it only when the main one answers with nothing (a
  failed main search doesn't trigger them). Wikidata, the national layers and the catalogue still get every spelling.
  Same eight requests after: `find_place` 0.5-0.7 s for names (was 2.3-2.7 s); a typical "find X" 3-4 s (was 5-7 s).
  Place eval, described set, main vs branch, one run each: placed 45 vs 47 of 48, median error 2.1 vs 1.1 km; three
  sites worse and more better, which reads as the model's run-to-run spread, not the change (the two worst moved for
  reasons outside Nominatim: Abydos was declined from the same catalogue match; Sierra Rutile chose a village).
- **Candidates show as each source answers** (`host.onSearchProgress`, display only, nothing read back): each drops
  onto the map as a ring that pops once and settles; the activity line counts them and names who has answered. While
  `find_place` is out, rings ripple from the middle of the visible map (beside the panel, above the phone sheet), in
  the site's red, and the activity dot sends rings out. Reduced motion: no ripple, drops without the pop. The drops
  fade into the quiet candidate markers when the full list is in. New check: `scripts/browser-placesearch.mjs`.
- **Not built:** searching while typing (the analyst's spellings differ from what's typed, so the cache would rarely
  be hit); a shorter limit for slow catalogue layers in `find_place` (would cut Tasiast-like searches from ~16 s to
  ~6 s but could lose a slow layer's match; for Rob). Type-ahead on Photon's public server waits on Rob (a new
  outside service).

## 12 Dec 2026 (~22:10): on-site counts name their features; the consultant's other two asks closed (Rob, 21:29)
- Page one's count line names every on-site feature (`checks.js` keeps `on_names`: proper names, nearest first, up to
  `ON_NAMES` = 8, then "N more named" and "N unnamed"; `statement.js` writes it; share link allow-list carries it). Runs
  without `on_names` keep "among them" their nearest. Gate on the branch: 64 of 64 must facts, no regressions.
- Not built, by Rob's call: how each layer's positions were reached stays in the data pack's sources table (already
  there), not the report body or displays; OSTN15's plain name stays out of the body.
- Rob asked for releases (stable asktobler.com, preview he builds in, v1/v2 every week or two; MCP tracks the
  preview). Design for his yes: `claude/release-design-2026-12-12.md` in the claude.ai project.

## 12 Dec 2026 (~18:45): phase B, fetched layers read in their own coordinates (Rob, 17:10–18:36)

Design and reviews: `claude/phase-b-native-design-2026-12-12.md` ("Build plan", "Architect review of the build plan").
- **One owner, `js/nativefeatures.js`** (`fetchLayer`, `readLayer`): every `fetch_features` call (`get_data`'s wide,
  near and close-in fetches, `atlasOutline`, `atlasFeaturesNear`, `atlasFindNamed`, the offer's preview, maritime
  boundaries) asks the atlas with `native: true` and `accept_crs`, and Tobler takes the answer to WGS 84 through the
  native-reading core. I15 (new, tested): no `fetch_features` call outside it, in `js/` or `mcp/`.
- **One operation per layer, chosen at the site** (Rob, 17:23: "the transformation should apply to all features in a
  layer"): per base CRS per site (`layerGeodesy.plan` in `js/epsgtools.js`, seeded with the site's own operation),
  so the choice never depends on which layer answered first. Applied to every feature; features outside its area of
  use are counted and marked (`position.outside_area`) and don't take its accuracy. No per-feature fallback, no
  server copies mixed in, nothing stored on its own datum (Rob, 17:21, invariant 2 unchanged).
- **A layer past a grid's edge** (OSTN15 has no values beyond 49–61°N, 9°W–2°E) is taken whole by the best
  parametric operation covering the site (EPSG:1314 in GB), and the record says why (Rob, 17:25).
- **The readable CRSs:** the grid table's (via `gridCodes` in `js/presentation.js`, so I10 holds) plus
  `catalogue/readable-crs.json` (GDA94 / MGA zones; ETRS89, GDA94, GDA2020 and the grids' bases; WGS 84 and Web
  Mercator as declared). Never read by the presentation choice.
- **Tolerance in the stored CRS's units:** wide fetches a thousandth of the box's width (as before, now in metres or
  degrees and recorded); close-in fetches the same, capped at 5 m, floor 1 m (1 m flat timed out on a Hebridean SAC).
  The stored CRS comes from `get_dataset` first; where the catalogue doesn't list it, the layer is read in WGS 84 as
  before and marked "publisher's server" (SEPA's coastal flood layers, unsimplified, timed out). Asked of the atlas: a
  tolerance in metres, and the missing CRSs (`docs/atlas-requests.md`).
- **The record:** a `geodesy` record per answer (status: transformed by Tobler, conversion only, declared WGS 84,
  publisher's server; operation; accuracy = operation + 2 m, or 7 m in OSTN15's fill), `positions` on each check's
  sources and the checked list (`positionsOf` in `js/query.js`), the run's `positions` counts, the method line
  ("Layer positions: …"), `get_run`'s `layer_positions`, the share link, `sources.csv` (`positions`,
  `positions_accuracy_m`, `positions_operation`, and `service_crs` from the run) and the data pack's lineage. OSM,
  historic maps and FIRMS are "declared WGS 84".
- **The boundary band keeps the 5 m floor** (Rob, 18:36, after the consultant's review: a good conversion doesn't make
  a drawn boundary better). A layer is held to max(5 m or its binding's figure, the conversion's figure); the
  simplification a measured shape was fetched at widens it where larger. My brief's "take the status's accuracy where
  better than 5 m" turned R17's Kersall conservation area from "along the boundary" to "on site": reversed.
- **Found by the gate:** the data tools didn't see the registry and tables (`js/placetools.js` builds their host), so
  the first gate read nothing natively; getters added, and an end-to-end `get_data` test in `test/data.test.mjs`.
- **Proof:** `test/nativefeatures.test.mjs` (MCZs from the publisher's own service, `scripts/build-mcz-fixture.mjs`:
  the server's unshifted features move 73–141 m by OSTN15 (measured with the site at each vertex), its shifted ones agree with Tobler within 5 cm; HE, RD and GDA
  control; one operation either order; every not-native path says so; axes refused; the record at the far end).
- **Not done here:** `js/gazetteer.js` and a service site's fallback still take the server's WGS 84 (next); the
  consultant's three report asks (name the "publisher's server" layers, OSTN15's plain name in the body, name every
  feature an "on site" count holds).

## 12 Dec 2026 (~16:20): published layers default to 5 m; a docs page on coordinates

- **Rob (16:04): "default per kind of layer… we can say 5 metres".** Read as: a published layer that states no
  accuracy is taken as 5 m (`LAYER_DEFAULT_ACCURACY_M`, `layerAccuracy` in `js/relation.js`); a site stays 2 m, and 2 m
  stays every source's floor. The band becomes √(2² + 5²) = 5.4 m, said "within about 6 m". From the consultant's
  review: council-digitised designations and modelled flood edges are metres out. A binding can still state its own
  figure (`accuracy_m`); none does yet. Can change answers: gated.
- **Rob also said** the sub-metre geodesy is more than screening needs; he wanted to learn what it takes. Kept as is:
  it costs nothing now, and the gross-error checks (a skipped shift, 77–94 m) and the provenance are what earn it.
- **`help/geodesy.html`** (Rob asked): coordinates and geodetic integrity, for consultants and GIS specialists. Listed
  under "For GIS specialists" and on the front page; watched on the files it describes; its 2 m, 5 m and "about 6 m"
  pinned in `test/help.test.mjs`. `gis.html`, `concepts.html` and `flags.html` say about 6 m.
- **Gate** `gate-2026-12-12-layer-5m`: 64 of 64, no regressions; 414 of 421 checks identical. Moved to "along the
  site boundary": R1 one watercourse, R11 three watercourses and one turbine, R17 a railway and a watercourse, R2 the
  Sound of Gigha SPA (was "next to the site"). Browser check help 150/150 (desktop and phone), `npm test`.

## 12 Dec 2026 (~16:30): on the site held to positional accuracy (Rob: "A", 2 m)

Phase B review change 4; design `claude/relation-accuracy-design-2026-12-12.md` (claude.ai project).
- **The rule** (`js/relation.js`, invariant 13): each source's positional accuracy is what it states (a site file's
  or service's transformation, a typed grid reference's square), else Tobler's default of 2 m (the WGS 84 ensemble),
  and never under it; site and layer combine as √(a² + b²), rounded up to 0.1 m (typically 2.9 m). A feature that
  touches or overlaps the site only within that band of the edge, either side, carries `on_edge`: its relation stays
  what the geometry says; it isn't counted on the site, isn't "next to the site", and isn't cleared. The band inward is
  the site shrunk by u (`M.buffer`, negative, cached per site and band). The 1 m² and 1 mm stay as floors.
  `precision_m` (a display rule, OSM's 50 m) is a different question and isn't used.
- **Words** (one writer, `js/statement.js` `edgeWords`): "1 along the site boundary (name), within about 3 m, so not
  clear whether on the site" in the first band; inside checks "not clear: <zone> runs along the site boundary…"; class
  checks "on the site: not clear (<class> along the site boundary…)"; flags "At edge", "along the site boundary,
  within about 3 m". Metres said rounded up; the record keeps 2.9. The run records `relation_accuracy`; the method line
  says the rule; `on_edge` travels in share links and the data pack (`on_edge_within_m`).
- **Consultant review** (cold, on the gate's before and after lines): trusts the new lines more; asked for the
  feature's name, "along the site boundary" rather than "at the edge", "about 3 m" not "2.9 m", and named flood
  classes: all done. **Raised for Rob:** 2 m is too tight for council-digitised conservation areas (5–20 m out is
  common) and modelled flood outlines; it would rather have a stated default per layer type. Not done: it widens the
  band, so it changes answers and goes against today's 2 m call.
- **Tested:** `npm test` (relation 30, checks 27 with an on-edge case for counts, inside and classes; ntrrun's shared
  boundary now reads along the boundary); browser checks cards 14/14, run-card, fixtures 47/47. Gate
  `gate-2026-12-12-relation-accuracy` against the core's: 64 of 64, no regressions; 411 of 421 checks identical. Real
  moves: two on R17 (a scheduled monument and a conservation area touching the red line: "next to the site" →
  along the boundary, not clear); six class checks gained a per-class flag with no change of meaning (removed); the
  rest source outages. Re-gated after the wording: `gate-2026-12-12-relation-accuracy-2`.

## 12 Dec 2026 (~15:20): the native-reading core; service sites in RD and MGA2020 read in their own coordinates

Phase B review change 1 (Rob: "yes to the shared native-reading core, its place on invariant 10's proj4 allow-list").
- **`js/nativeread.js`** holds definition (a .prj's projection, or the grid table's for an EPSG code), unproject,
  plan (the chooser in `js/epsgtools.js`, grid tiles loaded inside it), apply and the operation's record. Site files
  (`js/fileimport.js`, both the chooser's pick and the person's own operation) and the cross-check (`js/crosscheck.js`)
  read through it. Invariant 10's proj4 allow-list gains it, nothing else.
- **Refactor proved:** old against new on the cross-check (Historic England, a skipped shift, 1 km off, Web Mercator,
  RD, MGA, UTM) and on nine site files (BNG on land and off Scotland, ITM, Irish Grid, UTM, ED50 in UK and German
  waters, ETRS89, WGS 84): figures, verdicts and records identical, except the cross-check's operation `direction`,
  which now reads "forward", the way it's applied (it said "reverse", the presentation's direction). The cross-check
  is the oracle in `test/nativeread.test.mjs`: core and cross-check agree to 1 cm on BNG, RD and MGA, and BNG through
  the core is within 5 cm of Historic England's own WGS 84.
- **Service sites were already read natively** (the panel asks for the service's own coordinates and sends them through
  the file pipeline); `help/places.html` said the server converted them, which was wrong. The gap: a layer in a grid
  the file reader's short table lacks (RD, MGA2020) was refused, so it fell back to the server's WGS 84. `readFiles`
  now takes the grid table (page, service panel, MCP), and the core gives that grid's projection, so Tobler chooses the
  shift. GDA94 / MGA (283xx) and other codes still fall back, and say so.
- **Tested:** `npm test` (new `test/nativeread.test.mjs`, a fileimport case for RD and MGA2020); browser checks
  sitefile 52/52, epsg, service 66/66. Gate `gate-2026-12-12-native-core` (against the AU gate): 64 of 64, no
  regressions; 417 of 421 checks identical, the four others source outages (EMODnet offshore wind farms answered
  this time on R1 and R6; the EA's surface water on R17 and elevation on R21 didn't), not the change.

## 12 Dec 2026 (~14:40): Australia's two datums line up (practice rows; Rob: "yes to AU practice rows now")

The fault found at ~13:50: EPSG:9688 (GDA94 → WGS 84) and 9690 (WGS 84 → GDA2020) both carry 8048's parameters, so
the ranking put GDA94 data at GDA2020 positions and GDA2020 data at GDA94 positions. Checked in the pinned copy:
9688 was already the pivot through GDA2020 (right); 9690 was the fault. Two rows in `catalogue/geodesy-practice.json`
on extent 4177 (Australia – GDA): **gda2020-as-wgs84** (7844 ↔ 4326 by the null 8450, the fix) and
**gda94-via-gda2020** (4283 → 4326 by 9688, a pin: it ties with the null 1150 at 3 m, so a registry update could flip
it; Rob: yes). Practice matches both directions, so the MGA presentation CRS now reaches GDA2020 by 8450.
- **What moves:** MGA grid labels and coordinates on AU outputs, about 1.5–1.8 m (Adelaide 1.6 m, bearing about 204°:
  northings fall about 1.5 m, eastings about 0.7 m); a GDA2020 site file about the same. GDA94 data doesn't move.
  Checks are measured in WGS 84 and don't move.
- **Tested:** `test/gda.test.mjs` against PROJ 9.8's own EPSG:8048 (`scripts/gda-proj-fixtures.py`, eight points
  across Australia): the same point in GDA94 and GDA2020 within 2 cm; without the rows, 1.2–2.2 m apart (the fault);
  MGA2020 within 1 cm of PROJ, round trip under 1 mm. `test/presentation.test.mjs` now expects 8450 by practice.
  `npm test`; browser checks epsg, sitefile, sheet. Gate `gate-2026-12-12-au-gda`: 64 of 64, no regressions (UK set;
  no AU site in it). Live replays (Adelaide by coordinates) on main and the branch: 35 of 35 checks identical. The
  first pair, asked by name, wasn't comparable (the model read a different proposal each time).
- `help/gis.html` says it.

## 12 Dec 2026 (~13:50): phase B design reviewed; waits on the atlas

`claude/phase-b-native-design-2026-12-12.md` in the claude.ai project, reviewed by the architect (Fable) and the
geodesist; claims reproduced first. Nothing built: the atlas hasn't added `native: true`. What changed: one shared
native-reading core for file sites, service sites, the cross-check and fetched features (not a fourth route); the
operation chosen per layer answer per run from the vertices inside the search box; features beyond every operation's
area kept and marked with `precision_m`, not dropped; service sites and the gazetteer in scope; status words carry an
accuracy, plus "checked against control"; `relation.js`'s 1 m² and 1 mm thresholds to come from combined accuracy
(Rob's call, can change answers). **Found while reproducing (live today):** EPSG:9688 (GDA94 → WGS 84) and 9690 (WGS 84
→ GDA2020) both carry 8048's parameters (checked against PROJ 9.8), so GDA94 and GDA2020 data land about 1.5 m apart,
swapped; within the stated 3 m, but a regional pivot (practice rows: GDA94 → GDA2020 by 8048, GDA2020 as WGS 84) would
line them up. Asked of Rob.

## 12 Dec 2026 (~13:15): positions outside OS's OSTN15 model flagged; outputs say how coordinates were reached

Rob's two step 3 follow-ups (12 Dec).
- **Where OS's model stops, measured.** OS defines OSTN15 on its own grid, BNG eastings 0–700 km and northings
  0–1,250 km; the NTv2 file (EPSG:7710) covers 49°–61°N, 9°W–2°E. At every one of the file's 122,019 nodes outside OS's
  grid the offsets equal EPSG:1314 (the OSGB36 Helmert) to 0.00 m (median and p95; pyproj 3.8 / PROJ 9.8), and the
  field steps at the edge; inside, OSTN15 differs from 1314 by 1.9 m median, 4.5 m p95, 7.1 m at most. So a position
  in the fill is Helmert-quality. Recorded accuracy 5 m (the p95, rounded up); the basis travels in the record.
- **How it's found.** `scripts/build-ostn15-model.mjs` projects each node (OSGB36, BNG's own Transverse Mercator on
  Airy; no datum shift) and writes per-row column ranges into the grid's index (`model`; the index grows from about
  5 KB to 20 KB). `js/gridfiles.js` `modelCheck` flags a point whose interpolation cell has any corner outside (the
  edge cell mixes the two). Agreed with pyproj on 5,000 random points, none different.
- **How much it matters.** Most of the fill is outside 7710's own area (UKCS from 49°45′N), so already refused (R1). A
  0.05° survey found 62 points where both hold: a band at 49°45′–49°51′N south of Scilly and the Lizard, and a strip
  about 8.5°–9°W west of the Hebrides. All GB land is inside OS's grid, so a presentation CRS (BNG only for sites
  touching land) almost never meets it; a site file in BNG offshore can, and phase B's native data will.
- **The record:** `grid.outside_model` on the operation record (`js/epsgtools.js` `modelNote`, the one writer), with
  the count of the data's points, the model's name and extent, the accuracy and its basis. Nothing is refused.
- **The words:** `operationHow` in `js/presentation.js`, read by `presentationLine`, so the report's method line, the
  map sheet panel and the data pack README say the rule (ranked, practice, person, site), any Helmert applied near its
  area, and the outside-model flag. MCP `get_run` gains `coordinate_system` (named so, not `coordinates`, which the
  host tests treat as geometry). Records from before 12 Dec have no rule and say nothing more.
- **Tested:** `npm test`; `ntv2.test.mjs` (model area, the edge cell, a transform and a site file in the slivers);
  `presentation.test.mjs` (each rule's words); `mcp` tests with a `get_run` assertion; browser checks sheet, fixtures,
  sitefile, help and epsg on desktop and phone; the sheet's coordinate panel looked at in the PDF. No replay gate:
  words and record fields only, no answer can move. `help/gis.html` corrected ("OS's fill … 2 to 5 m" → equal to
  EPSG:1314, about 5 m, flagged) and its watch now includes the words and the model's figures.

## 12 Dec 2026 (~11:30): invariant 1 admits approved practice (Rob: "make the proposed change")

`catalogue/geodesy-practice.json` names operations (ED50 offshore by sector), which the old wording ("no other file
picks a transformation") didn't allow. Rob approved the wording in `CLAUDE.md`: practice rows are the one exception,
EPSG codes only (source, target, extent, operation), each with why, reference and approver; only `js/epsgtools.js`
reads them (loaded by `js/epsgsnapshot.js`), tests them against the extent's outline and the operation's own area, and
records rule "practice". Tested: a new I1 case in `test/invariants.test.mjs` refuses a row with any other field or a
non-integer code, and any reader of the file in `js/` or `mcp/` other than those two. No answer can change.

## 12 Dec 2026 (~11:00): the geodetic framework and OSTN15 (geodesy steps 2 and 3; Rob, 08:52: practice by sector, retire the built-ins, OSTN15 yes)

Design and reviews: `claude/geodesy-design-2026-12-12.md` in the claude.ai project ("Step 2 reviews", then "Steps 2 and
3 built").
- **A pinned copy of the EPSG registry** (`data/ref/epsg/`, v13.111; `js/epsgsnapshot.js`), read before the live
  registry: 1,242 records (59 KB gzipped, fetched on first use) and 59 area-of-use outlines, one file each, only for
  operations Tobler applies or practice names. A code outside it is read live and its record says "live". Built by
  `scripts/build-epsg-snapshot.mjs` from `seeds.json`; `epsg-drift.yml` compares it with the live registry monthly and
  commits `drift.md` only when something changed. It never rebuilds itself: a change to an operation Tobler uses is a
  decision. Tests run on the copy offline (`test/epsg-offline.mjs`); `test/fake-epsg.mjs` is gone (Rob's yes, 09:38).
- **The chooser** (`transformation_options`): every candidate read (not the first 40); 999 is unknown; current before
  superseded, then accuracy (R5: Amersfoort's RD now by 4833, 1.5 m, not the superseded 15934); every vertex tested
  against the area's outline, edges bucketed by latitude (50,000 vertices in about 0.35 s). R1 by method: a grid is
  strict, and also limited by its own grid; a Helmert may run past its area by `helmertMarginKm` (10 km, or a twentieth
  of a small area's narrower side; Tobler's practice, recorded), offered only when nothing applicable covers every
  point. A grid operation whose outline isn't held never covers on a box.
- **Practice** (`catalogue/geodesy-practice.json`, EPSG codes and extent codes only): ED50 offshore by sector, 1311
  UK/NL/DK/IE, 1613 and 1612 Norway south and north of 62°N, 1998 Germany. A row that can't be honoured (Denmark's
  extent takes in the Baltic, where 1311 doesn't reach) is recorded and the next row or the ranking decides.
- **One record** (`operationRecord` in `js/epsgtools.js`) on the place, the run's presentation CRS and the transform
  tool: code, method, accuracy, direction and how a reverse is done, source and target CRS, area, registry version and
  pinned or live, the rule (ranked, practice, person, site), vertices outside, and for a grid its file, source hash,
  tiles and attribution. `FRAME_NOTE` once per run says what "WGS 84" means here.
- **Gates:** `transform` applies only what `transformation_options` offered in the conversation, and re-tests its points
  (1613 offered for Norway is refused at Madrid); a person's pick for a file layer is tested against the layer's
  vertices. The presentation CRS reuses the site's own operation, reversed, when it reaches the grid's base CRS.
- **Retired** (Rob's yes): `fileimport.js`'s built-in OSGB36, Irish Grid and ED50 shifts and `builtinToWgs84`; a layer
  or grid reference the registry can't settle waits for the person, drawn unshifted. I1's KNOWN list is empty.
- **OSTN15** (Rob's yes; BSD licence, © Ordnance Survey 2016, `data/ref/grids/ostn15/LICENCE.txt`): OS's own
  `OSTN15_NTv2_OSGBtoETRS.gsb` from `OSTN15-NTv2.zip` as 264 tiles (8.3 MB in the repo; a site loads a few, about 30 KB
  each); identical to PROJ's conversion of the same file. NTv2 in `js/transform.js`: bilinear inside the grid only,
  reverse by iteration. EPSG:7710 now reaches British National Grid and reads BNG files offshore as well as on land.
  OS's 40 test points: mean 1.9 mm, largest 7.8 mm (TP15, the same in PROJ); Historic England's control points now
  agree with Tobler's to 1 cm (3.8 m with the Helmert).
- **What moves:** GB positions from files, typed grid references and BNG outputs by up to about 2 m (1314 → 7710);
  offshore BNG data, refused under step 2 without the grid, is now transformed; NL outputs by about 1 m (4833).
- **Not done, and why:** one-pivot chains (not needed for the markets yet); outputs don't yet show the rule or "near"
  (the record carries them); `worker/worker.js boxSidesKm` still measures on a sphere (Rob: leave it); sub-grids in
  NTv2 (OSTN15 has none: the converter refuses a file with them); grids for NL (RDNAPTRANS2018) and AU are new data
  sources, each its own yes.

## 12 Dec 2026 (~09:30): one measurer, on the WGS 84 ellipsoid (geodesy step 1; Rob, 07:58: "all yes, lets go")

Design and reviews: `claude/geodesy-design-2026-12-12.md` in the claude.ai project. Turf measured on a sphere of
6,371.0088 km: UK distances read 0.3 to 0.4% short east–west and areas about 0.5% small (10 Dec's "within about 0.3%"
was itself wrong). Hand-rolled boxes used 111.32 km a degree, short near the equator.
- **`js/measure.js` is the only measurer** (GeographicLib 2.2.0, MIT, vendored; Rob's go, 12 Dec): distances,
  bearings, lengths, areas, buffers, circles, moves, points along and nearest on lines, grown boxes, km per degree and
  the two local planes (ellipsoidal Lambert equal-area and azimuthal equidistant). Tested against PROJ (pyproj 3.8.0,
  PROJ 9.8.1: 300 lines, 35 polygons) and an octant of the ellipsoid; Turf fails 298 of the 300.
- **Buffers** are Turf's own buffer engine (jsts, already in the vendored bundle as `planarBuffer`) run in the
  measurer's ellipsoidal equidistant plane centred on the shape, not a new dependency. Rings drawn match bands counted.
- **Call sites moved** (about 110 in 30 files), including `siterole.js laea` and `areabudget.js laeaInverse` (now the
  ellipsoidal plane), `geometry.js toLocal/fromLocal`, `checks.js growBox`, the gazetteer, OSM, boundaries and
  identity box growers (now `boxKm`, never short), `nearness.js` (a nearest point part way along an edge was found by
  blending longitudes and latitudes; now through the plane's inverse), `historicmaps.js` tile sizes, the coast and
  town search bounds, a raster's cell size and the server simplification estimate.
- **A drawn circle's radius** is the mean distance from its centroid to its ring (a lon/lat centroid sits a little
  off the true centre; the mean takes that out).
- **Words:** method lines, the data pack's lineage and README lines, the developable area's method and the place
  tool's measure method now say "along geodesics on the WGS 84 ellipsoid" from `measure.js` (`DISTANCE_WORDS`,
  `METHOD`); `METHOD` no longer claims sub-millimetre agreement (a figure is as good as its positions). Docs: gis,
  constraints screen, developable area and method pages; the gis and constraints pages now watch `measure.js`.
- **The run records `measure`** (`{ id: "wgs84-karney", … }`), carried by the share link; a run without it was on
  the sphere (`SPHERE_BEFORE`). `rundiff` says when two runs measured differently, and no longer puts a changed
  result down to the analyst's judgement then.
- **Invariant test I14:** no Turf measuring function and no Earth radius or km-per-degree factor in `js/` or `mcp/`
  outside `measure.js` (Web Mercator's own sphere in display code is allowed). **Not covered:** `worker/worker.js`
  `boxSidesKm` (the historic-maps request-size guard, 10 km a side) still uses a sphere; bringing it in means the
  Worker importing `measure.js` and with it the vendored Turf bundle. Left for Rob.
- **Tests that built fixtures with Turf** (squares by `turf.destination`, circles, areas) now build and measure them
  with `measure.js`; three expected figures moved to the ellipsoid's: a 0.002° box at Linlithgow is 6.87 acres
  (PROJ: 27,809 m²; it read 6.84), and the run-card browser check's flowline has 5.01 km on site (the square was built
  at 111.32 km a degree; it read 4.98).
- **Approximations that can change an answer:** every distance and area moves by up to about 0.5%, so a feature near
  a band's edge can change band and a count near a reach's edge can change by one; boxes are wider (never short), so a
  capped layer can return a different sample. The replay gate is run on the branch before main.

## 10 Dec 2026 (~10:10): fixes from the cold-eyes project review (Rob, 09:50: "attach the repo and push")

Review: `claude/project-review-cold-eyes-2026-12-10.md` in the claude.ai project (architect on Fable read the repo;
consultant on Opus read a live screen, Sleaford west solar, run iQd98eXYr54cV13LpMdxNg). Each fault below was
reproduced before it was fixed.
- **Licence classes:** `classifyLicence` read "CC BY-ND 4.0", "CC BY 4.0, except third party data which may not be
  reused" and "public domain dedication does not apply" as open, and the data pack copied them. A qualified grant (no
  derivatives, a carve-out, a negated grant) now reads as stated. Measured first on every licence string in
  `catalogue/`: none of today's changed class. Two curated strings contradict themselves and were left as Rob accepted
  them, for him to look at: a CC BY 3.0 record whose service says "All rights reserved", and NOAA's "public domain
  (inferred; not stated on the service)".
- **The model call has a time limit:** 3 minutes (`CONFIG.modelTimeoutMs`; Haiku's longest judgement at the 16,000
  token cap is about 2). Past it the call is aborted with code `analyst_timeout`, which a screen handles like a usage
  cap: it ends as the checks alone, the headline says "the analyst didn't answer in time". Page (`js/claude.js`) and
  MCP (`mcp/server.mjs`, not retried). A study still fails, as before.
- **A risk zone needing no consultation doesn't place a flag** that has other evidence (`relevanceOf`, a "quiet"
  evidence item): Sleaford's first flag read "Sites of Special Scientific Interest, at least one on the site" from a
  zone covering 3% of the site that asked for nothing, with the SSSI 800 m away. Alone, the zone still places the flag.
  A general rule about consultation triggers, not a fix for one case. Can change answers: gated (below).
- **Licence and the day read on the source line** in the report and MCP (`sourceNote(flag, { terms: true })`): the
  consultant couldn't defend a line without them. The card already shows both in its sources. The dataset's own edition
  date isn't in the record; "read" is when Tobler fetched it, and says so.
- **Live check (~10:25, Sleaford again, run vybGiybc6g-34HXrAbvTIQ):** the SSSI flag reads "nearest 800 m from the edge"
  and no longer leads; every source line has its licence and read date; the analyst writes "ask the council's
  conservation officer what consents apply" and treats the scheduled monuments as setting. **But the licence line
  printed the catalogue's curation notes** ("Environment Agency Conditional Licence (accepted for screening, Rob, 24
  Nov 2026: …"). Fixed at once: `licenceName` cuts at the first note, and a non-open class says so ("not confirmed for
  commercial use"); a test runs every licence string in `catalogue/config/` through it. **Older, for Rob:** the
  report's sources appendix and practice notes already print those notes, Rob's name included ("read by Rob, 24 Nov
  2026"); the fix is a separate note field in the catalogue.
- **Distance wording:** the run's method line, the data pack and the docs said "geodesic on WGS84" or "on the
  ellipsoid"; the code measures great-circle on a sphere (Turf, R = 6371.0088 km), within about 0.3% (~15 m at 5 km).
  The words now say that. Measuring on the ellipsoid (Karney) is Rob's call: it can move a feature across a band edge.
- **The skill (tobler-skills, ntr-screening 4.6-draft):** a consent, licence or permission is named only when the
  analyst is sure it exists and applies; otherwise what to ask and whom; works *to* an asset kept apart from effects
  on its *setting*; the two English traps named (conservation area consent, abolished 2013; scheduled monument
  consent for works to the monument, never near it); "no consultation needed" said as the rule's answer.
- **Not done, for Rob:** daily limits per IP on the web (MCP is already per key; a web visitor has no identity but an
  IP until tester codes or accounts).
- **Tested:** `npm test` (843 ok, with `sql.js` installed: the chain had stopped at `joinsoutputs` in the review's
  clone), new tests for each fix (licence strings; a call that never answers is stopped and coded; a timed-out screen
  ends as checks only with the right headline; a quiet zone doesn't place a flag, a consulting one does; the source
  line with terms); browser checks run-card, cards, study, fixtures, checks-view (all pass); docs pages read and
  corrected (constraints-screen, flags, gis). Replay gate on the branch (tobler-skills b401ec5): 64 of 64 must facts with a check surfaced, no regressions; the gate's flags now say scheduled monument consent covers works to the monument itself and treat setting apart.

## 10 Dec 2026 (~09:15): the MCP deploy check waits for the engine it deployed

- **Why:** on 9 Dec the check passed against the previous engine, and on a cold start its first call waited 228 s and
  could hit the engine's own four-minute limit. A deploy takes a while to reach every Cloudflare location, so 20 s
  after `wrangler deploy` the old Worker (and the container it started) could still answer, and the check had no way
  to tell.
- **What:** `GET /engine` on tobler-mcp, for the deploy and grounding check keys only (it starts a container), wakes
  that key's engine and returns the Worker's version and the engine's (`CF_VERSION_METADATA`; the container is given it
  as `TOBLER_VERSION` and reports it on `/health`). `mcp-deploy.yml` reads "Current Version ID" from `wrangler deploy`
  as `EXPECT_VERSION` (with `pipefail`, so a failed deploy still fails); `mcp/client-check.mjs` polls `/engine` every
  10 s for up to 8 min (`ENGINE_WAIT_S`) until both are that version, then runs the tools. If they never are, it fails
  once, plainly, and stops. The fixed `sleep 20` is gone. With `deploy=no` the two only have to agree.
- **First live run failed, as a check should:** `/engine` said "not found" (the key reader only takes a Bearer key on
  `/mcp`, so the route now reads its own). The expected version is now read from `wrangler deployments status` after
  the secrets step, in case `wrangler secret bulk` publishes a version of its own (it didn't on the next run: the live
  version was the deploy's).
- **Live, ~09:35:** the deploy run waited for 30aedc41, found the Worker and engine on it at once, and all checks
  passed.
- **Tested:** the wait against a fake server (reaches the new version on the second poll; fails and stops when it never
  comes); `mcp` tests and `npm test`. The route itself only live: the deploy run after this push.

## 10 Dec 2026 (~08:40): a key keeps its newest 50 sites; the deploy check's store reset

- **What broke:** from ~07:50 the MCP deploy check failed on every call that saves a key's sites (`find_place`,
  `list_places`, `site_from_file`): R2 answered "put: We encountered an internal error" (10001) for the check key's
  one object (`mcp/desk/<hash>.json` in `tobler-runs`); reads worked, and a re-run with no deploy failed the same way,
  so not the code. The object was 242 KB (190 sites, 60 candidates), far under R2's limits: size isn't the cause.
  `mcp-deploy.yml` now prints that object's size and site count when the check fails (read only).
- **Rob (~08:35): delete it** (the check's own test squares). By hand: `mcp-deploy.yml` with
  `reset_check_desk=yes` deletes that one object before the check.
- **Rob: keep only the most recent sites.** A key's store of sites grew without end (candidates were already capped
  at 60): every deploy added two or three, `list_places` took 16 s describing 190, and a store rewritten on every call
  never meets the bucket's 90-day rule. Now the newest 50 are kept and the oldest drop off on the next call
  (`PLACES_KEPT`, `settle` in `mcp/engine.mjs`; tested in `mcp/test/engine.test.mjs`). Runs are stored apart and are
  untouched. A site dropped this way answers "No place called …" like any unknown name.
- **Not settled (Rob):** how a person's sites are held "needs thinking about more holistically", and probably ties into
  accounts. The per-key store (called the desk in code; a map in Claude was titled "Places on your desk") is the
  nearest thing to a project today, but it belongs to a key, not a job. Left for the accounts work (plan item 4).

## 10 Dec 2026 (~07:45): a wide query that fails is asked again close in

- **Rob (~07:22): "the wording is reasonable"** for the proposal in the plan's "Waiting on Rob". In a run (not the
  analyst's own `get_data`), a layer whose wide fetch fails is asked over the close-in rungs (`CLOSE_IN_KM`: 2 km, then
  100 m, each only inside the reach), once each without the retry (the wide call already retried); a rung that fails
  gives way to the smaller one, and the first whole answer stops it (`closeInAfterFailure`, `js/datatools.js`).
  Nothing answering leaves "not checked" as before.
- **What it says:** the answer is `partial` with `wide_failed` and, where a rung came back whole, `complete_within_km`
  (`js/query.js`). With nothing found: "not checked beyond 2 km: none within 2 km (complete data); beyond that, out to
  5 km, X didn't answer" (`sampledWords`). Found close in: counted as at least ("1+"), with partial records naming the
  layer and how far it was read (`withPartial` now reads a failed-wide answer's own words too); no "its first 500".
  Rob's rule from 8 Dec holds: whole only nearer than the reach stays not checked, so no must topic clears on it.
- **Approximation:** the data pack's qualifier still reads "at least: only a sample came back" for these (beside the
  partial records line saying why). Changes no answer.
- **Tested:** `npm test` (new cases in `test/query.test.mjs` and `test/data.test.mjs`: whole at 2 km; 2 km failing and
  100 m finding one; every rung failing; no close-in for the analyst); browser `cards`, `run-card`, `fixtures`. Gate
  `gate-2026-12-10-closein-failed`: 64 of 64 must facts, no regressions. No service failed during it, so the new path
  didn't fire live: watch the digest and the next gates for SEPA's flood services. Not tested: phone screenshots by
  eye, MCP against a live screen.
- Docs: `help/constraints-screen.html` says the service may not answer for the whole area, with the line as an example;
  `method.html` read against the change (still true).

## 10 Dec 2026 (~07:00): "Checks: … 7 not checked" beside "8 not checked" in the gap list

- **Rob's Scaleby screen (near Carlisle):** the card said 7 checks not checked and the gap list 8. Not a miscount: local
  landscape designations found Scotland's areas (the border is in reach) and England's half is a pending gap ("council
  by council"), which `fetchChecks` lists as not checked beside answered sources on purpose. One counts checks, the
  other the parts not checked. The checks line now says how many found checks were only partly checked ("29 found, 1
  of them only partly checked, …"), from the check's own `partly`, so the two can be read against each other. The
  gap list is unchanged. The help's constraints-screen page says the same. Words only; no answer changes, so no gate.

## 10 Dec 2026 (~06:30): the MCP engine down since 9 Dec; old maps through Claude; a coastal site read as offshore

- **MCP engine down from ~22:35 on 9 Dec to ~05:45 on 10 Dec.** The old-maps commit made `mcp/server.mjs` import
  `scripts/historic-maps-client.mjs`; the image copies scripts by name (the Dockerfile's COPY and the root
  `.dockerignore`, an allow-list) and neither listed it. The container died on boot (`ERR_MODULE_NOT_FOUND`) and every
  place tool waited about four minutes, then said "Tobler's engine is still starting". Reproduced by laying out the
  image's files and starting the server. Fixed in both lists; **new test** `mcp/test/image.test.mjs` (in mcp's
  `npm test`) walks the server's relative imports and fails on any file either list leaves out (checked by removing
  each line in turn).
- **Why the 22:30 deploy passed:** its live check answered in 4 s, so a container from before the deploy served it;
  the version guard in `Box.#start` didn't replace it, and the broken image was never started until the next deploy.
  **Open fault:** a deploy check can pass against the previous image. Not investigated (needs Cloudflare's logs).
- **The deploy check now fails on a cold start:** the first tool call after a real new image took 228 s (the Worker
  gives up at about 4 minutes), and the calls that need its candidate fail after it. The engine was answering a few
  minutes later. Either the check waits for `/health` first, or the Worker waits longer on a first start; not changed.
- **Old maps through Claude (Rob asked):** Ravenscraig, Motherwell, 300 m square, housing: past land use answered
  (old coal pits, Nether Johnston colliery, an old quarry within 500 m; run `ABtZ7G8l0kIs2eseFKXvQg`). Two faults,
  fixed: the flag said "100 m from the edge" where the check said "within 150 m" (a keyed service's findings didn't
  carry the binding's precision; `get_data` now takes `precision_m`, run-only like `name_suffix`); and the analyst
  read the caveat's "nothing after about 1973" as the maps running to 1973 ("later steelworks use is not covered";
  Ravenscraig opened 1957). The caveat now says most records are the six-inch maps of about 1888 to 1914. Gated on
  the branch: 64 of 64 must facts, no regressions; `npm test`, `mcp/` and `worker/` tests; `browser-study`,
  `browser-sheet`, `browser-search-area`.
- **Found, not fixed (waits on Rob): a coastal site read as offshore.** The Granton gasworks (Edinburgh), 400 m
  inland, was planned as a sea screen (28 marine checks, no ground or old maps): `describe` decides land or sea from
  Natural Earth 1:10m, good to about a kilometre. Leith docks the same. The ONS outlines (`uk-areas.json`, clipped
  to the coast to within 100 m) put both in Scotland. Proposed: before calling a site offshore, test the finer
  national outlines Tobler holds (UK, NL, AU); on land if one contains or touches it.
- **Built (Rob's go, 06:18):** `landFromRegions` in `js/reference.js`, asked by `describe` only when the world map
  says sea; a top-level area (nation, province, state) that contains or touches the site makes it land, which is the
  world map's own rule for one country (`countrySplit` counts any touch, so a corridor reaching its landfall was
  already land wherever Natural Earth's coast met it). The record says `land_from`, and the source line says so.
  The region list moved to `js/regionfiles.js` (reference.js importing ukareas.js would loop through checks.js and
  units.js). About 60 to 90 ms when it runs. Test in `test/regions.test.mjs` (Granton and Leith on land; the Firth,
  the Dogger Bank and off Rottnest at sea; inland not asked), failing without the change. The finding-a-site docs page
  says how land or sea is decided, and its stale line on searches that fail silently is corrected. Gated on the
  branch: 64 of 64, no regressions; `npm test`, `mcp/`, `worker/`; `browser-coords`, `-sitefile`, `-choice`, `-help`.
  **Live through Claude:** Granton now plans 52 land and coastal checks and screened with the listed gasworks
  structures on the site and old-map gasworks, ironworks and water works within 500 m.
- **Approximation that can change an answer:** outside the UK, the Netherlands and Australia a site within about a
  kilometre of the coast can still read as at sea; the docs say so. A site truly at sea within about 100 m of the
  coast can now read as land (the outlines are simplified to within 100 m); sea checks still apply with the coast in
  reach.

## 9 Dec 2026 (~23:00): moving the map between places (Rob's log, 21:39)

- **Fault:** after a held wind farm screen, "zoom me to clapham in london" moved the map, but "now to Edinburgh in
  scotland" didn't: `show_area` held the view whenever any place existed (the site was 500 km off screen) and only
  moved on a listed verb. The reply then said the map "stayed on the wind farm site", a guess.
- **Changed:** the guard holds only while a place is **in view** (`host.view()`; without a map, MCP and the gate,
  every place counts as in view, as before). "now/over/back/next to X", "head to", "jump to", "switch to" count as
  asking. A held view returns `map_shows` (the places in view). The tool description prefers a candidate with an
  outline or extent over a centre-only one (live: Edinburgh now goes to the City of Edinburgh outline, not the
  Wikidata point).
- **The reminder:** every reply after the move ended "the wind farm screen is still waiting for your go-ahead". A
  summary fact (the card stays on screen, the person was told) and a prompt line in `tobler-skills` (don't remind of
  something waiting on a card) didn't stop it in live replays. **Code now writes the reply when `show_area` moves the
  map** (`finishTurn`, soft: a line the analyst wrote in the same step is kept), and the turn ends: "The map is on X,
  about N km across. Draw the site there, or name a street, postcode or neighbourhood and roughly how big it is." A
  held view still goes back to the analyst. Rob: "whatever you think best". The cost: no model touches on those
  turns (why this Clapham). The prompt line stays; it's general and harmless.
- **Replays didn't match the page:** `try-requests` left the "Asked for and waiting" lines out of the summary, so a
  replay couldn't show how the analyst treats a held plan. Now sent as the page sends them.
- **Tested:** `npm test`; `worker/` tests with the private repo; `browser-showarea` 20/20 desktop and phone (a new
  case: no place in view, a bare name moves the map); live replays: Clapham, Edinburgh and the held screen's "yes"
  (it ran), and north London then "a 2 hectare site near Finsbury Park station" (made). No gate: screening answers
  don't change.
- **Open idea (Rob):** a search box on the map for moving around, in code with no model, leaving the chat for
  making sites. MCP is unaffected (no map). Not decided; for `claude/enhancements.md` and the plan.

## 9 Dec 2026 (~22:40): the gate losing the OpenStreetMap copy: found, and one more try (robustness pass)

- **Found** (`tobler-skills` `eval/replay/runs/`, every gate since 7 Dec): R1 Lethen, the first site of every gate,
  lost the copy 12 times in 85 runs and R5 3 times in 79; the other six sites never. Every one a bare "fetch failed"
  (Node keeps the cause in `e.cause`, which the message dropped). R1's copy read is slow even when it works (median
  16 s, against 1 to 8 s elsewhere), sharing the runner with 35 catalogue fetches, and one dropped connection lost
  every kind. Not the wide boxes or the bucket (timed earlier today).
- **What:** `js/osmsnapshot.js` reads each group once more after a network failure (dropped or reset connection; not
  a refusal or the 45 s limit), skipping rows the first read kept, so nothing counts twice; the manifest likewise. The
  message gives the cause (`fetchWhy`), and "after one more try" when the second read failed too. The answer records
  `retried`.
- **Judgement call:** one retry, inside the same 45 s; no more, so a copy that's really down still falls back to
  Overpass in time.
- **Tested:** `test/osmsnapshot.test.mjs` (a local server that drops the next file read: the same answer as a clean
  read, nothing twice; one that keeps dropping: not checked, with the cause); `npm test`; the gate on the branch
  (`gate-2026-12-09-osm-retry`): 64 of 64 must facts, no regressions, every site read the copy (no drop happened,
  so it shows no harm, not the retry). It also covers today's ungated pushes (fault 28, the place search's limits).

## 9 Dec 2026 (~22:30): past land use from old maps in Great Britain (the lab's historic maps API)

- **What:** a new check, `ground.gb-land-use` ("Past land use (old maps, Great Britain)"), in England, Scotland and
  Wales, answered by the lab's `historical-maps-pollution` API (land-use labels on the six-inch OS maps of about
  1888 to 1914, GB1900 CC0; the Linlithgow pilot from larger-scale and later maps, read from NLS images). In the
  desk study's potential sources, and in every GB land screen beside Northern Ireland's own check. Rob said go, with
  both licences cleared (9 Dec evening).
- **A new kind of binding: a keyed service outside the atlas.** Every check layer was an atlas record; this one is
  `service: "historic-maps"` with its record held in `uk.json`, fetched by `get_data` through `host.historicMaps`
  (the Worker's new `POST /historic-maps`, which holds `HISTORICAL_MAPS_API_KEY`; scripts, the gate and the MCP
  container call the API directly with the same key). Its query is `q:svc:historic-maps`; its records are entities
  by their own id (`svc:historic-maps|id=…`). Rob's idea was to list it in the atlas as a private service: agreed for
  the record (atlas request, 9 Dec), not the key: the atlas stays an index, and Tobler fetches with its own key. When
  the atlas lists it, the binding can point at the record.
- **Label positions (Rob's yes):** most records are where the label was printed, median 80 m from the feature. The
  check looks 150 m beyond the 0.25 km usual for past land use, rounded up to the ladder (0.5 km local; 1 km
  regional, as NI), and the binding's `precision_m` is 150, so near distances read "within 150 m". A label within
  50 m of the site is no longer called "next to the site" for a layer whose precision is coarser than that
  (`js/checks.js`; OpenStreetMap, at 50 m, is unchanged).
- **Completeness:** the API caps at 2,000 records per box (`truncated` → capped, so never a clear none); a box over
  10 km is cut into tiles (`js/historicmaps.js`), a failed tile makes the answer partial, and an area needing more
  than 16 tiles (a site about 36 km across at 1 km reach) is not checked, with the reason.
- **Evidence:** each record keeps its category, concern, years, map, how it was read and reviewed, and the NLS map
  tile it falls on (the evidence row's link). Coordinates never reach the analyst.
- **Skill:** contamination desk study 0.4-draft (tobler-skills): what a record means, which categories are strong
  sources, approximate positions, what the check can't see.
- **Approximations that can change an answer:** a label inside the outline counts as on the site, and band counts
  use the label's position (Rob accepted label positions with the wider search). Not approximated: the reach and the
  words. The gate runs it only if `HISTORICAL_MAPS_API_KEY` is set in tobler-skills' secrets; otherwise it's a gap.
- **Tested:** `npm test` (new `test/historicmaps.test.mjs`, a desk study run in `ntrrun.test.mjs`), `worker/` tests
  (two new: key added and never leaked, GB only, 10 km, own limit), `web/` tests, the MCP engine tests; browser checks
  study, help, checks-view, credits and run-card (desktop and phone). Not tested here: the live API (this workspace
  can't reach it); checked after deploy through the live Worker.

## 9 Dec 2026 (~22:00): the gate losing the OpenStreetMap copy at the Highland sites: what's ruled out (robustness pass)

- **Timed on a GitHub runner** (`osm-timing.yml`, `data/osm-extracts/timing-uk.json`, 20:27 UTC): Garvary and Beinn
  Tharsuinn as boxes of their area, at a large onshore wind farm's reaches (the run's own: turbines 45 km, aerodromes
  30 km, the rest 0.5 to 5 km). The copy answered both in about 2 s cold (25 requests, about 2 MB) and 1.4 to 1.6 s
  warm, inside the run's 45 s; without the two wide kinds, 1.7 s. Bucket range reads 0.27 s each (not edge-cached,
  `DYNAMIC`). So neither the wide group boxes nor a slow bucket explains it.
- **The live site** has logged no copy failure since 5 Dec (digest of 9 Dec: the 403s and "Failed to fetch" were the
  github.io address on 2 and 4 Dec; the timeouts were the old 20 s limit, 4 and 5 Dec).
- **Still open:** the gate's own error text (in `tobler-skills`'s gate logs, which this chat couldn't attach). Next:
  read it; if it's a 403 or "fetch failed", suspect many sites reading at once from one runner.
- **Seen on the way:** at wind-farm reach a dense site reads much more (London 26 MB, Whitelee 9 MB, against 1.4 to
  1.8 MB without turbines and aerodromes): a 45 km turbine box reads the whole utilities group. Fine on a runner
  (2.4 to 3.7 s); a phone would feel it. An atlas ask if it shows in the digest: wind turbines in a group of their own.

## 9 Dec 2026 (~21:50): a faster place search (robustness pass)

- **The digest (2 to 9 Dec, 52 `find_place` calls):** median 3 s, p90 12.5 s, worst 16 s. Slowest: a typed grid
  reference (NY 155 985, 13.5 s), which only waits on Nominatim's reverse lookup for "near X"; "Linlithgow" with two
  other spellings (12.9 s, no catalogue search); catalogue "kind" searches over 20 layers (12 to 16 s, budgeted by
  design: 8 s a layer, 25 s in all).
- **What:** the anchor services (NSTA and the offshore wind layers) are asked side by side, not one after another, per
  spelling; every outside call in a place search has a time limit (`timed` in `js/gazetteer.js`: 10 s for searches,
  4 s for the reverse lookup). One that runs out is an error named in `problems` and `not_answered`, never an empty
  answer.
- **Judgement call:** 10 s, not shorter: Nominatim and Wikidata usually answer in 1 to 3 s, and a cut-off loses a
  candidate (said, but lost). The catalogue's own budgets are unchanged.
- **Not measured yet:** the gain on the live site. The next digest's `find_place` timings will show it.
- **Tested:** `test/places.test.mjs` (four services in parallel inside one service's time, a silent one named; the
  reverse lookup gives up); `npm test`; `scripts/browser-draw.mjs`.

## 9 Dec 2026 (~21:30): finding a place says what didn't answer (fault 28; robustness pass)

- **What:** `find_place` returns `not_answered` (`notAnswered` in `js/placetools.js`): the name searches that failed,
  the catalogue's layer search when it failed (it was swallowed, then read as "the catalogue has no … layers covering
  …", a false none), and catalogue layers that failed or were too slow (now named, not only counted). With nothing found
  and anything in that list, the note says the search was incomplete and the place may still exist; with candidates,
  it says a match could be missing. `find_features_near` passes a failed layer search on too
  (`layer_search_failed`, and `not_checked` when no layer was found at all).
- **Why in code:** the analyst only reports it; it never decides whether a search was whole (lesson 1).
- **Tested:** `test/places.test.mjs` (a failed layer search and a failed Wikidata search, both named, the note; all
  answering gives the plain "Nothing found."); `npm test`. Not tested: the place eval (in `tobler-skills`, which this
  chat couldn't attach), a live replay, any browser check (nothing on the page changed).

## 9 Dec 2026 (~21:00): the land itself on its theme's report map, even without a flag (Rob, 20:13)

- **What:** a theme with a land-itself row on the site (a row only `map: "site"` checks read, within, crossing or
  covering the site, or at 0 km) gets its report page with a map, and its map-series sheet, even with no flag. Before,
  with no land-use flag the farmland grade was on no report map. Topics unchanged (radon stays under community and
  health). One owner: `landItselfTopics` in `js/joins.js`, read by `topicPages` (`js/report.js`, which now takes the
  record) and `seriesSheets` (`js/mapsheet.js`). Such pages come after the flagged themes, in the checks' order, say
  "No finding in this theme" in place of the findings table, and leave "Other themes checked".
- **Judgement calls:** the sheet for such a theme frames the site (the land itself is at 0 km, so 500 m round it),
  not the furthest thing the theme found; the theme's other features are drawn as context. A land-itself row off the
  site (a radon cell nearby) makes no page.
- **Not changed:** a link that carries only cited shapes (a run that read a secured service) doesn't carry the
  farmland grade, so from such a link the theme stays under "Other themes checked", as before. Runs from before
  9 Dec have no `map: "site"` checks and are unchanged.
- **Tested:** `test/joins.test.mjs` (Hackney: land use added, order, extent, an older run unchanged, off-site makes no
  page); `npm test`; `scripts/browser-sheet.mjs` (desktop and phone: six series sheets, Land use page with its map
  before "Other themes checked", PDFs). Docs: `help/outputs.html` updated and recorded as read.

## 9 Dec 2026 (~20:00): the land itself off the map (radon, farmland grade, peat)
**Rob (19:21–19:28):** the radon grid and farmland grades "ruin the display": off the map by default, like elevation,
kept in the data pack and on their theme's map; topics unchanged; peat with them; source protection zones and the
"inside a zone" checks stay drawn. **Built as a setting on the check** (`map` in `catalogue/config/checks.json`, one
value for every country's layers under it): `"site"` for `community.radon`, `land.farmland-grade`, `ground.peat`;
`"drawn"` for `water.source-protection`. `test/countryconfig.test.mjs` makes every class check on the site alone say
which, so a new one can't arrive either way by default. A run records it on the check (`js/checks.js`, kept by the
share link); `siteOnlyFids` (`js/joins.js`, by `checksOf`, so a row another check also counts is still drawn) gives
the rows. Not drawn: the workspace map (kept in memory: a popup, "Show these on the map" and a flag's evidence still
show them; not counted in the key), the sheet around the site, so the report's page 1, the series' "around" sheet and
the MCP map. Still drawn: their topic's sheet, the site sheet, the data pack. Runs from before have no setting and
draw as before. **Open:** the report draws a theme's map only when the theme has flags, so with no land-use flag the
farmland grade is on no report map (asked Rob).

## 9 Dec 2026 (~19:30): the robustness pass, item 2: points group when zoomed out; the report's maps open sooner
**Grouping (Rob asked, 18:37).** The workspace map gathers points (display only) with MapLibre's own clustering on a new
source, `find-points`: up to zoom 13, within 44 px, three or more at a time. Only the crowd gathers: a point a flag
cites, one named on the map (`label_on`), a candidate, one picked out on `hl` or in focus stays on `findings` as its own
dot (`isLoosePoint`), so names never hang over a group and "Show these on the map" never hides what it shows. A group
is its topic's colour when all its points share one (`tmin`/`tmax` cluster properties), else ink; its number is drawn
only where the basemap has fonts (not on the plain fallback map). A tap zooms to where it comes apart; no popup.
Lines and areas don't group. Focus and highlight changes re-split only the two sources (`regroup`), never the key or
names: redrawing the key on focus broke the open list on a phone (`browser-run-card`). The MCP map view isn't changed.
New check `scripts/browser-cluster.mjs`.
**Report maps (Rob: "slow to open").** Timed locally with 300 ms per request: the maps waited 1.6 s for the EPSG
registry (13 lookups in four rounds) before even the plain maps were drawn, then about 0.65 s per basemap, each from a
new MapLibre. Two changes, no new data or service: `epsgViaWorker` keeps answers in `localStorage` for a week (the
Worker's own time), so a report opened in the browser that made the run, or opened again, draws its plain maps at once
(1.75 s → 0.17 s locally); and `basemapRenderer` keeps one engine for every sheet of the report and the series (the
second sheet 650 ms → 11 ms locally where tiles are shared). `window.__report.timing` records the phases.
`browser-sheet` now checks every series sheet's dots land within a pixel (sheets 2 to 4 from the reused engine: worst
0.43 px). Not measured on the live site yet; the first report in a new browser still waits for the registry.

## 9 Dec 2026 (~18:20): the robustness pass, item 1: the atlas's UK layers bound; plain words at the caps; the early run card
**Bound (one gated change; the atlas's replies `claude/uk-gaps-reply-2026-12-09.md`, `claude/green-belt-reply-2026-12-09.md`;
fields checked against the atlas's `docs/mcp-tools.md`, 9 Dec evening):**
- **Surface water, England:** the EA's current map (`41de546bf15fc7fa`, read live from its WMS), `risk_band` into three
  classes (high 1 in 30 or more, medium 1 in 100 to 1 in 30, low 1 in 1,000 to 1 in 100); `class_order` puts high
  before medium, low last. Each feature is one band in one 1 km square, so classes sum coverage over squares.
- **Green Belt:** England from MHCLG's WFS (`3564abcf6e20b945`), named by `GB_Name` with " Green Belt" added
  (`name_suffix`, new on `get_data`), the council kept as detail: the Wimborne site reads "inside South West Hampshire
  Green Belt". **A must-check in England only (Rob, 17:10, "yes")**: a practice row can now carry `must_in` (nations or
  councils, matched on the site's own outlines, `mustAt` in `js/reach.js`); no outlines means a must. Tobler's default
  stays false. Scotland from the Spatial Hub (`f7e8eea9a381b07e`), named "<council> green belt"; South Ayrshire is a gap
  (its green belt is non-commercial). Wales and Northern Ireland are **policy lines** (new: a binding with `policy`, no
  layer, answering "none" in its plan's words, with the plan as its source): Wales "no Green Belt designated outside
  Newport", plus the Future Wales note in Newport, Cardiff, Wrexham and Flintshire; Northern Ireland "not applicable:
  PPS 21". Newport is "not checked" (its Green Belt isn't published as data).
- **Conservation areas:** Historic England (`80e7b5e449003b93`) with `no_data` (its placeholder area per council with
  no data: never a feature, never drawn, returned apart by `get_data` as `no_data_areas`) plus the atlas's gap-filler
  (`3eaf87babe29452a`) with `fills_no_data` (17 councils) and `fills_no_data_partly` (Greenwich, Harrow,
  Stratford-on-Avon), in HE's spelling of the councils (read from HE's live layer: 36). A placeholder in reach that no
  layer fills makes the check "not checked (partly)", never "none" (`noDataHoles` in `js/checks.js`). Scotland from
  the Spatial Hub (`28bb28f4c35862b3`). Wales (Cadw, not curated yet) and Northern Ireland stay pending.
- The catalogue is version 13. Council outlines added: South Ayrshire, Newport, Cardiff, Wrexham, Flintshire.
- **Gate (branch `uk-layers-9dec`):** every must fact with a check surfaced in each of three runs. Run 1: R5's three
  OpenStreetMap facts "not checked" (the copy couldn't be read from the runner, then Overpass failed); run 2: R1's
  four and R5's, the same; R1 and R5 alone then clean, no regressions, 20 of 20. The same failure hit today's
  `gate-green-belt` runs at the same two sites: it's the runner, not the change (now three gate runs today; worth a
  look). The gate's sites are Scottish and English wind and solar: none sits in Green Belt, a conservation area or a
  surface water band that its document lists as a must, so the gate doesn't test the new layers' answers.
- **Approximations that can change an answer:** Scotland's six councils that the atlas read "in part" or not at all
  (Highland, Dumfries and Galloway, Scottish Borders, the three island councils) read "none" from the layer, as the
  atlas found no green belt in their plans; Wales's policy line is the atlas's reading of Future Wales and Newport's
  LDP, not a search of every Welsh plan; a Scottish green belt is named after its council, as the layer has no name.

**Plain words at the caps (item 2):** `js/modellimit.js` words Anthropic's own limits (the spending limit, with the date
it lifts; no credit; a refused own key; a rate limit or overload as "busy"), shared by tobler-api, the page and the
MCP engine. Before: a spending limit showed Anthropic's API wording ending "try again", a rate limit read as the
daily cap, and MCP said "The model answered 400" after retrying for about 50 seconds. Tobler's own caps carry a `code`
and say they reset at midnight UTC and that an own key carries on now; MCP's say which ceiling and that nothing was
counted. **A cap reached as the analyst is asked no longer loses the screen:** it ends as checks only, as with the
analyst switched off, and the record, card and headline say why (`analyst_why`, `analyst_capped`). Any other failure
still fails the turn. Worker tests: Miniflare now reads `js/` as ES modules from the repo root (`modulesRoot`).

**The early run card (item 3; Rob, 9 Dec: no streaming of the summary, judgement speed unchanged):** when code has
measured the checks, the run's own card appears, marked interim: checks open, the flags part saying the analyst is
judging, the lead "Checks read; the analyst is judging them.", and no report, share, re-run or feedback. It isn't in
the project's runs until the finished card replaces it in place (same run id). The finished card starts with its
checks closed (2 Dec), unless the person opened or closed them on the early card. A failed turn removes it. The
progress card's first step says "Each check is in the card above" (on a phone it's out of view). Not built: map dots
that cluster when zoomed out.

**Tested:** `npm test` (new `test/ukgaps.test.mjs`, `test/modellimit.test.mjs`; the practice, data, checks, ntrrun and
desk tests extended), `worker/` tests (25, two new), both Workers' wrangler dry-run bundles, browser checks run-card,
loading, checks-view, ux, study, budget, search-area, outofdate, choice, sheet and osmcopy (all pass). Not tested here:
the live MHCLG, HE and EA services from Tobler's own fetch (the workspace can't reach them; checked live after deploy).

## 9 Dec 2026 (~14:40): Green Belt and conservation areas are checks, "not checked" until there's data
- **Seen (the tester's cross-check on planning.data.gov.uk):** the Wimborne site is in Green Belt and touches Pamphill
  Conservation Area. Tobler had no check for either, so neither was a finding nor a "not checked" line: silence,
  which invariant 4 exists to stop. For solar in England, Green Belt is often the deciding constraint. The cross-check
  used a square standing in for the site, so "touches Pamphill" is the tester's, not measured by Tobler.
- **Now:** `land.green-belt` (inside, read for the site) and `heritage.conservation-areas` (counted, 500 m at site
  scale, 5 km regional, as registered parks and gardens), both UK, neither a must-check, both pending in `uk.json` with
  who to ask. So every UK screen gains two "not checked" lines until the atlas has layers (asked, 9 Dec).
- **Calls for Rob:** should Green Belt be a must-check in England once it has data? Is two more "not checked" lines
  on every UK screen right meanwhile (the alternative is silence)?
- **Gate (branch `phil-feedback`):** every must fact with a check surfaced, threshold met. The first run showed 7
  regressions at R1 and R5, all "Tobler's copy of OpenStreetMap couldn't be read (fetch failed)" from the runner; the
  one re-run cleared R5 and repeated R1's four; R1 alone then matched the last good run (10 of 10). So no regression
  from this change, but **the gate's baseline is now the re-run, with R1's four OpenStreetMap facts "not checked"**:
  the next full run will show them as recovered, not as held. The copy failed to fetch from GitHub's runners twice in
  twenty minutes; worth a look in the robustness pass. The gate's documents hold a green belt fact and a conservation
  area fact; both still count under "no check" (how facts map to checks is in the answer sheet, not opened).
- **Tested:** `npm test`, `mcp/test/engine.test.mjs`; the plan for the Wimborne site lists both as "not checked".
- **Approximation:** the wording for Scotland, Wales and Northern Ireland ("drawn in each council's development plan,
  no national layer in Tobler's data") is from general knowledge, not a search of each nation's publishers; the atlas
  request asks.

## 9 Dec 2026 (~14:10): a tester's feedback on the MCP (Phil, with Claude driving the server by hand; Rob: "fix the ones that make sense")
A 45 MW solar farm, 70 ha, north-west of Wimborne Minster. Twelve points; each was reproduced in the raw replies or
in code before anything changed. No screen's answer changes in this entry (the two new checks are their own entry, above).
- **`find_features_near` returned the wrong kind from Tobler's OpenStreetMap copy** (a real fault, on the page too):
  the copy reads a whole group's file, and the lookup didn't test each element against the kind asked for. "Substation"
  listed pipelines and power lines first; "main road" could return B roads and railways. Now tested against
  `OSM_KINDS[kind].match`, as the checks do.
- **"found" was how many were kept, said as a total.** Each source keeps 200 at most round a shape, so 308
  substations read "200 found", with the instruction to quote it. Now: the count is each source's own; when only a
  sample was measured from the edge, or a catalogue layer returned as many as it was asked for, the reply says
  `found_is: "at least"`, why, and `Say "at least N found"`. Extends the old place that words this; the query (invariant
  12) isn't built for place searches yet.
- **A radius over 50 km** is searched to 50 and says so (it used to blame the shape's size).
- **`measure` to a town with a published outline** measures to the outline (it measured to the centre and called it
  "a point").
- **The plan lists what will be checked.** `preview` now returns each check (label, topic, reach, must, and why for
  one with no data) and what the person's distances changed; MCP's plan text prints them by topic. The page's plan card
  is unchanged (it could use the list later).
- **What was only in `structuredContent` is in the text too:** each flag's note and next step ("one record's name
  doesn't read like a landfill"), and the layers offered after the run, said as "not used in this screen" (there is no
  way to accept one through MCP yet).
- **Two distances to one town:** a place's `where` line now comes with `where_measured` (centre to the town's centre
  point; `measure` is edge to edge). MCP only; the line itself is the run's and didn't change.
- **Briefing text:** the first scene's title isn't said twice.
- **Tool descriptions:** `find_features_near` says catalogue layers are matched by topic and to use the screen for
  designations; `plan_screen` says what it lists.
- **Not changed, and why:** the SSSI Impact Risk Zone leading the headline though it needs no consultation (the
  headline follows the analyst's flag order: it belongs with the relevance classes, plan step 2, and needs the gate);
  `confidence: low` on a site the person defined; no `outputSchema`; no OS grid reference in the site line
  (enhancements). OAuth: Claude takes an API key and ChatGPT the key in the address (help/mcp.html), so not a blocker
  for the beta. The map's tools are listed only for a host that says it can show MCP Apps (lesson, 6 Dec); the tester's
  client was curl, so it saw the resource and no tool. By design.
- **Asked of the atlas** (`docs/atlas-requests.md`): Green Belt and conservation area layers, concept tags that pull in
  the wrong kind of layer (LSOAs as settlements, stewardship agreements as protected areas, HLC squares as heritage, a
  dataset in twice), and the retired surface water layer still on offer.
- **Tested:** `npm test`; `mcp/test/engine.test.mjs`; `browser-measure`, `browser-osmcopy`, `browser-run-card`. New
  tests: the copy keeps only the kind asked for; "at least" on a sample; the radius note; measure to an outline; the
  plan's list; the flag note, next step and offered layers in the text. Not tested: a live call through the deployed
  MCP until the deploy check has run.

## 9 Dec 2026 (~13:50): UK bindings on main; the gate matches a designation named by its council (Rob, 13:19)
- **Live:** Scotland's Local Landscape Areas (the six councils missing from the layer each read "not checked"),
  England's peat, Wales's peat (Peatlands of Wales, "mapped as peat", modelled), the EA's industrial and waste
  permits, its serious incidents to water, and England's abstraction licences (partial: as at December 2023). Scotland's
  source protection, incidents and landfill, and Wales's battlefields, read "not published", with who to ask.
- **Permits are named by permit number, not site name**, until Rob decides on site names that are a person's name
  (the atlas's reply: about 620 of 19,092 waste sites). The abstraction holder's name and address are never read.
- **The gate:** a fact named by its council ("East Ayrshire Local Landscape Area") matches a feature whose council or
  authority field is that council, where the document puts it (`namedByCouncil`, Rob's go). Listed under "named
  differently" in the report.
- **EMODnet** works again (the atlas's fix, 9 Dec): no failures on the Aberdeen coast replay.
- **Gate:** 64 of 64 must facts with a check, threshold met, no regressions. **Tested:** `npm test`;
  `browser-run-card` (237 passed); live replays at Cors Caron (Welsh peat found), south of Cambridge (abstractions 2,
  permits 4) and the Aberdeen coast (no failed checks). Not tested: a live screen on asktobler.com after deploy.

## 9 Dec 2026 (~12:30): the analyst on or off; the OpenStreetMap Great Britain copy timed; UK bindings on a branch (Rob, 11:23)
- **Settings → The analyst: "Judge the checks with AI"** (on by default). Off, a screen skips the one model call:
  the record is the checks alone (`analyst: "off"`, kept by the share link), the headline says "Checks only: the
  analyst is off, so no flags were judged", the card and the report's summary say the same, never "No flags raised".
  Studies always use the analyst; the gate, try-requests and MCP don't set it, so no answer they give can change.
  Rob's ask was for demonstrating what the analyst adds; it's also a quick screen that costs nothing. Not done: the
  progress card still shows "Analysing what was found" for a moment.
- **The OpenStreetMap copy is Great Britain in one extract** (atlas release 2026-12-09, two regions). Timed from
  GitHub's runners (`osm-timing.yml`, three sites plus Doncaster town centre and a 20 km box from Doncaster to Bawtry
  across the old county border): every lookup answered from the copy, cold 1.2 to 3.0 s, 0.3 to 3.9 MB. Slower than
  the county copy on 7 Dec (warm 0.1 to 0.5 s then, 0.9 to 3 s now): the 5.3 GB buildings file has a deeper index, so
  more range requests, and the edge reported DYNAMIC, not a cache hit. Well inside a screen's fetch; worth a look if
  the developable area feels slow. Nothing in Tobler reads region ids: files are picked by each region's box.
- **UK bindings (branch `uk-bind-batch1b`, not on main):** Scotland's Local Landscape Areas, England's peaty soil
  extent, the EA's industrial and waste permits, and its serious incidents with a water impact. The six councils
  missing from the Spatial Hub layer each have their own gap line, so a site in Angus reads "Angus isn't in Tobler's
  data yet". Scotland's source protection, incidents and landfill now read "not published", with who to ask. The
  weekly digest lists gaps the atlas may now answer (`scripts/gap-candidates.mjs`). Gate: no regression from the
  change; the threshold fails on one fact, explained to Rob (the East Ayrshire LLA is found at 3.46 km as "Uplands and
  Moorlands", East Ayrshire; the scorer matches by name). Held for Rob's call.
- **Tested:** `npm test`; `browser-run-card` (237 passed, desktop and phone: the setting and an analyst-off screen
  with no judging call); live replays on main and the branch (Norfolk, Scoop Hill, Angus, Doncaster). Not tested:
  the setting on a real phone, Safari; `gap-candidates.mjs` against the live atlas (unit-tested only; its first live
  run is the next digest).

## 9 Dec 2026 (~11:00): the gap count; the thinking trial; browser checks stay out of the session logs (Rob, 09:04)
- **The count** (digest 2 to 8 Dec, the latest gate, the configuration): most "not checked" lines are standing gaps
  that come up on every screen in a nation, not failures. Detail and a ranked shortlist for Rob to pick from are in
  the project (`claude/gaps-and-judgement-2026-12-09.md`); nothing is built from it yet. Three of the top gaps
  already have records in the atlas that Tobler doesn't bind (Scotland's Local Landscape Areas, England's peat,
  the EA's permits and serious pollution incidents, hosted since 4 Dec): the gap text "downloads only" is now wrong.
- **56 of the digest's 96 screens were browser checks.** Their faked model calls posted turns to tobler-api's real
  `/logs`, because `scripts/route-local.mjs` didn't answer it. It does now (a context route; a check that reads its
  own logs routes them on its page, which wins). `browser-run-card` (230 passed) and `browser-choice` pass with it.
  The digest isn't changed: older weeks still hold check sessions (their model rounds are 100/10 or 1/1 tokens).
- **The gate records each model call's time, tokens and stop** (`model_calls` in a site's saved run). Scores ignore
  it. No answer can change.
- **The thinking trial** (four gate runs with `--sites` so the baseline didn't move; settings on `tobler-skills`
  trial branches, main unchanged): the model call takes 32 s now, 23 s at low effort, 15 s with thinking off, 16 s
  with thinking off and a slimmer prompt. Must facts held in all. Without thinking the analyst ignores the flag limit
  (up to 20) and writes the place words it's told not to (code overrules them). The slim prompt didn't shorten the
  reply. Left for Rob: thinking off with the flag limit in code, or low effort alone. Figures in the project doc.
- **Tested:** `npm test`; browser checks `run-card`, `choice` (Chromium). The gate runs above. Not tested: a live
  screen with any of the trial settings.

## 9 Dec 2026 (~08:45): "Analysing"; the gap search starts during the analysis; candidates leave the map; cards scroll into view (Rob, 08:11)
- **"Analysing what was found"** is the card's third step (was "Judging which findings matter"): Rob's word. British
  spelling for now; the docs still call the step "the judgement", which is what it is.
- **The screen seemed to hang at the end.** After the model's reply the run searched the atlas for what wasn't
  checked (about 4 s in Rob's HAR), with the card saying little. Two changes. The card has a fourth step, "Looking in
  the atlas for what wasn't checked". And the search now starts while the model is still working (`searchEarly` in
  `js/ntrrun.js`): most gaps are the checks' own and known before the judgement; only the few kinds the analyst
  names wait for it. The same `offerFor` runs early on the interim record through an atlas that remembers its answers
  for the run, and that result is thrown away; the search after the judgement is unchanged and finds most answers
  already in. A failed call isn't remembered.
  - **Can it change an answer?** Not a check, a count or a flag. The offer is the same function on the same finished
    record; a test compares it with a fresh search and checks no catalogue search is asked twice. Not gated.
  - **Cost:** when the analyst's own gaps push a check's gap past the limit of gaps searched, the early pass has
    searched one the final doesn't use: a few wasted atlas calls, never a different offer.
  - The interim record is now made in the gate, try-requests and MCP too (the early search asks for it), once per
    run. The 06:00 entry said they didn't ask; the test that asking changes nothing still holds.
- **Candidates left on the map.** A place search draws its candidates as findings ("Context 8" in the key) and
  nothing took them off once the site was made. A place made from words now clears them
  (`clearCandidateFindings`); what a "what's near here" search found stays until cleared.
- **Scrolling:** a card that arrives or grows is brought into view by one helper (`showCard` in `js/ws/chat.js`): all
  of it when it fits, its top when it's taller than the space. Used by the progress card, a new place card and a
  site-file card. The end of a turn still scrolls to the turn's first card (`showTurnTop`).
- **Tested:** `npm test`; `mcp/test/engine.test.mjs`; browser checks `run-card` (the four steps, the early search, the
  candidates, the card in view), `cards`, `sitefile`, `ux`, `study`, `budget`, `choice`, `search-area`, `guide`,
  `outofdate`, `popups`, in Chromium at desktop and phone sizes. Not tested: a live screen, a real phone, Safari.

## 9 Dec 2026 (~08:00): the wait as three steps; findings arrive ring by ring; a point's name on any free side (Rob, 07:30 and 07:44)
- **What Rob saw** on a real screen: the new line on the progress card was cut off under the composer, the findings
  still felt dropped on the map, and the middle of a busy map had the fewest names.
- **The card** (`js/ws/progress.js`) lists a screen's three steps, each a real stage with a real figure: "53 checks
  read: 28 found something, 14 found nothing, 11 not checked." / "Putting what was found on the map: within 5 km",
  then "514 findings on the map." (the count the run card will show) / "Judging which findings matter". The step in
  hand pulses; the line under the bar keeps the time. The card is scrolled back into view when it grows. A study and
  the developable area keep the one line. Three options were mocked in the chat; Rob picked this one, with the run
  card arriving early and filling in as the later destination.
- **Ring by ring** (`js/ws/map.js` `buildUp`): the build-up now steps outwards through the last five rings of the
  run's ladder, each ring drawn with what lies inside it, 550 ms apart, then the names. It replaces areas, lines,
  points (two hours old): near first is the order a reader looks, and the card can say how far it has got.
- **Names:** a point's name may sit under, over, left or right of its dot (MapLibre's variable anchor), so more
  survive in a cluster; lines and areas are a second label layer, centred. Cartography skill 1.2-draft, section 8.
- **Not done:** clustering dots when zoomed out (Rob: a good idea, later; in the plan's "Next"); callouts
  with leader lines stay a printed-sheet thing.
- **Can't change an answer:** the page only. No gate.
- **Tested:** `npm test`; browser checks `run-card` (the three steps, the build-up, the card in view), `popups`,
  `search-area`, `ux`, `cards`, `outofdate`, `study`, `budget`, `units`, `credits`, in Chromium at desktop and phone
  sizes. Not tested: a live screen, how the names sit round their dots (labels can't be seen in this workspace), a
  real phone, Safari.

## 9 Dec 2026 (~07:00): the map names only things with a name of their own; findings are built up (Rob, 06:13 and 06:20)
- **What Rob saw** (a solar site in Norfolk, on asktobler.com): the map covered in "Provisional Agricultural Land
  Classification, England (Natural England)", radon cells and the like, many times over; and the interim findings
  "dumped" on the map at once.
- **The old rule** named everything within 1 km plus the nearest three of each topic, straight from the findings'
  polygons. A class or a zone has no name, so it carried its dataset's title; a big polygon was named again in every
  tile. On three gate runs the old rule gave 415, 774 and 1,238 labels; the new one gives 20 or fewer.
- **The rule now** (cartography skill 1.1-draft, section 8; one owner in code, `js/maplabels.js`, for the page and the
  MCP map): only a thing with a name of its own is named; once per real thing and once per name; what a flag cites
  first (four per flag), then the nearest, three per topic, twenty in all; a wide area round the site isn't named.
  One label point per thing: a point's under its dot, an area's inside it, a line's where it passes the site.
- **No finding numbers on the workspace map** (Rob, 06:20): on an interactive map a finding is read in the panel and
  clicked, and the map answers; numbers belong on the printed sheet, which keeps them (section 6).
- **`unnamed` on an evidence row** (new): set where the row is made when its name is a stock word, a class or the
  layer's title (the identity rules' own mark, which the record didn't keep). For display only; the analyst's message
  is built from picked fields and doesn't carry it. Kept by the share link. A run from before today has no mark and is
  judged by `ownName` alone (not blank, not its kind, not its dataset's title), so an old run's map can still name a
  "Stream".
- **Build-up:** when a screen's findings first arrive (the interim record) they draw areas, then lines, then points,
  then names, 450 ms apart; all at once under prefers-reduced-motion. Not used when a finished run is opened.
- **The MCP map** asks the same rule. Before today `runLayers` in `mcp/engine.mjs` marked every row `label_on` (it
  read the whole list back from `chooseLabels`, not the chosen ones). Its page still labels from the polygons, so a
  big named area can repeat across tiles there: not done.
- **Judgement calls:** twenty, four and three are first cuts; a name that is a reference number ("D169") still counts
  as a name; an `inside` zone with a name (a coal high-risk area) isn't named, by the rule for zones.
- **Can it change an answer?** No count, flag or statement reads the new field. Gated anyway, since the run's record
  gained a field: see the push note.
- **Gate** (`gate-2026-12-09-map-labels`, on the branch): 61 of 61 must facts with a check surfaced, no regressions.
- **Tested:** `npm test` (with `test/maplabels.test.mjs`, new); `mcp/test/engine.test.mjs`; browser checks `run-card`
  (the build-up and the names), `popups`, `search-area`, `credits`, `units`, `ux`, `cards`, `outofdate`, `study`,
  `mcp-map`, in Chromium at desktop and phone sizes; the rule tried on today's gate records for R11 and R17. Not
  tested: how the names look on a real map (labels can't be seen in this workspace), a real phone, Safari.
## 9 Dec 2026 (~06:35): the national NNN answers in every Dutch province, alone; "Quick guide · Documentation" (Rob, 06:04)
- **The NNN said twice is fixed by binding one layer** (Rob's pick of three). Zuid-Holland's own NNN layer
  (`nl-zh-natuurnetwerk`) is no longer bound to `bio.national-sites`; the national hosted copy (`fc9f45c1e7d37e4e`),
  which holds Zuid-Holland's parcels too, answers everywhere. Not chosen: merging the two layers' statements in
  `js/checks.js` (code UK screens run through, so a gate), and the national layer only for sites outside Zuid-Holland
  (a border site would miss the neighbour province's parcels without a word). `map.json` edited, `nl.json` regenerated
  (18 layers, was 19; coverage figures unchanged).
- **Lost:** Zuid-Holland's `Onderverdeling` class on each parcel; a live service swapped for the monthly hosted copy
  (whether the province's own layer is newer than PDOK's compilation of 19 Oct 2026 is still not checked). Zuid-Holland's
  other layers (archaeology, quiet areas, peat meadows) are untouched.
- **Replays, main and branch** (try-requests, CHECKS compared): Oud-Beijerland 37 of 38 identical, Nieuwkoop 37 of
  38, Otterlo 38 of 38; only `bio.national-sites` moved, and only its source. Oud-Beijerland reads the same from
  either layer (under 1% of the site, the same five bands). Nieuwkoop now says the network once (24% of the site).
- **Tests:** the regions test shows "a province's layer answers only there" with Zuid-Holland's quiet areas;
  `test/entitycounts.test.mjs` keeps the old Zuid-Holland line as a fixture so its cases don't move with the draft.
- **Welcome panel:** the two links read "Quick guide · Documentation" (were "How to use Tobler: where everything is"
  and "Documentation: how Tobler works"); the docs label in Settings' About and at the foot of the guide's text
  (`GUIDE_DOCS.label`) is "Documentation" too. The ? button's title and the guide card's heading keep "How to use Tobler".
- **UK:** nothing a UK screen reads changed (`nl.json` apart): the 144 UK plans' applied sources are identical to main.
- **Tested:** `npm test` (exit 0), the draft `--check`, `browser-run-card`, `browser-guide`, `browser-checks-view`
  (all pass), the three replays on both sides. **Not tested:** the gate (not needed); the welcome line by eye on a
  phone (the checks pass; nobody has looked at how it wraps); the Groene Hart double count is still there (fault 72).

## 9 Dec 2026 (~06:00): what the checks found goes on the map while the model judges (Rob's go, 05:32)
- **Why:** a HAR of a Whitelee screen (Rob, 9 Dec) showed 3.5 s of fetching and 27.9 s waiting on the one model call,
  with nothing new on the page in between. A tester's session on 7 Dec had the same shape (21.6 s of 32.5 s).
- **What:** once the checks are traced, the run offers an interim record (`interimRecord` in `js/ntrrun.js`): the
  record `settleRecord` would write with no flags, marked `interim`. The page draws it with `showRunOnMap` and the
  progress card gains one line, written from the checks' statements (`interimWords` in `js/ws/progress.js`): "16
  checks read: 5 found something, 10 found nothing, 1 not checked. What was found is on the map." Its step reads "Now
  judging which findings matter". No run card and no flag appears until the judgement is back. When it lands the
  finished run takes the interim one's place and the map isn't refitted, so a view the person moved to is kept. A run
  that fails clears the map.
- **The standing line "nothing on the map looks like a screen until one has run"** now reads "until its checks have
  been read" (`CLAUDE.md`). The plan card still holds a first run; nothing is drawn before the person's go.
- **Can't change an answer:** the interim record is made only when a listener asks (the event carries a function),
  from a copy of the run. A test runs the same screen with and without asking and compares the finished records whole
  (wall-clock fields aside). The gate, try-requests and MCP don't ask. So no gate run.
- **The log gains `screen_checks_done_ms`** on a screening turn, so the digest can show the split between fetching and
  judging without a HAR.
- **Judgement calls:** a screen only (a study and a budget keep the old wait); the progress bar isn't re-timed; the
  interim run isn't in the site tree or the run list, so nothing can open a report or a link from it.
- **Also:** the run-card check's About line was stale since the guide change earlier today (the About text gained a
  documentation link); the check now expects it.
- **Found on the way, not fixed here:** the OpenStreetMap copy's outline has a strip along every English county
  border, so a 10 km search in England uses the copy only about 55% of the time and the rest goes to public Overpass
  (`docs/atlas-requests.md`, 9 Dec). This is the cause of the tester's five unanswered OpenStreetMap checks.
- **Tested:** `npm test`; browser checks `run-card`, `search-area`, `osmcopy`, `outofdate`, `study`, `budget`,
  `choice`, `popups`, `units`, `credits`, `ux`, `cards` (Chromium, desktop and phone sizes). Not tested: a real
  phone, Safari, a live screen with the real model, and the failed-run path in a browser.
## 9 Dec 2026 (~06:00): the NL and AU hosted copies are on main; the national NNN is a network layer
The 7 Dec branch (`nl-au-hosted-copies`, `06c84c6`; its entry is below at 7 Dec ~16:00) replayed on the consolidated
main. Conflicts as expected: stamped pages (main's, restamped), this log (both kept), `scripts/draft-config/map.json`
(by hand). `nl.json` and `au.json` are the draft script's output, never edited.
- **National NNN is `kind: network`** in `map.json`, as Zuid-Holland's is: not counted, read "on the site (3% of it);
  also present at 250–500 m …" through `js/statement.js`; a capped read is "at least".
- **Landscape policy stays items** (a call): 35 named areas (Veluwe, Hoeksche Waard, Groene Hart), which count and
  name properly; it isn't a patchwork of unnamed parcels.
- **Docs watch:** `help/countries.html` read against the change; only the atlas commit id in `nl.json`'s `how` moved.
- **No UK answer can move.** The change touches no file a UK run reads apart from `nl.json` and `au.json`:
  `uk.json`, `world.json`, `eu.json`, `us.json`, `checks.json`, `js/`, `data/`, `skills/`, `mcp/`, `worker/`, `web/`
  are identical to main. And what a UK run reads from the catalogue was compared: `planChecks` for 12 UK sites
  (Scotland, England, Wales, Northern Ireland, the Irish border, Dover and Lowestoft nearest the Dutch file) at three
  scales, two sizes, land and coast, 144 plans and 6,812 applied sources, identical on main and the branch; no NL or
  AU line applies in any. So no gate run (and this chat had `tobler-skills` read-only).
- **Live replays, main and branch** (try-requests, 1 km squares by coordinates, CHECKS lines compared check by check):
  Otterlo 35 of 38 identical, Oud-Beijerland 36 of 38, Nieuwkoop 35 of 38, Adelaide 39 of 40. Every check that moved
  is one of the four bound: NNN (Otterlo "not checked" → on the site, 3%), landscape policy (not checked → Veluwe,
  Hoeksche Waard, Groene Hart on site), peat (not checked or partly → none at Otterlo and Oud-Beijerland; Nieuwkoop
  adds "mapped as soil with a thin peat layer", 22%), SA heritage (5 → 470+ within 2 km, capped and said so). The
  "isn't in Tobler's data yet" partly lines went from all of them.
- **Seen in the replays, not fixed (fault 72):** near a provincial border the national NNN answers beside
  Zuid-Holland's own layer, so Nieuwkoop's line says the network twice, once per layer (same share, slightly different
  bands). Nieuwkoop's landscape count is 2 for one landscape under two provinces' names ("Groene Hart", "Landschap
  Groene Hart"). Both are honest but read oddly; the first wants a rule (one NNN statement per check, or the national
  layer only where no provincial one is bound).
- **Tested:** `npm test` (796 lines ok, exit 0), `test/regions.test.mjs`, the draft script's `--check`, the UK plan
  comparison, `browser-checks-view` (40 passed, desktop and phone), the four live replays on both sides. **Not
  tested:** the replay gate; the other browser checks (no page code changed; stamps only); the page or MCP live after
  deploy.

## 9 Dec 2026 (~05:15): the guide card points to the documentation and is shorter (Rob, 04:54)
- **The split:** the guide card (`js/guide.js`, the ? in the header) says where things are; the documentation
  (`help/`) explains how Tobler works. The card opens with a line linking the documentation, and six of its eight
  sections end with "More:" and the docs page that carries on from them (`more` on a section; a test checks each is a
  page in `help/nav.js` under that label). Links open in a new tab, as the welcome panel's does.
- **Shorter:** 26 lines to 19, none of a section over three (a test). Cut because the docs now say it: what the data
  pack holds, the sources and licences line, cards folding themselves, sizes while drawing, the measure line's detail.
  Section ids are unchanged, so `show_guide`'s topics and `mcp/tools.json` are too.
- **The analyst's text** (`guideText`, `show_guide`'s result) carries each section's docs address as a fact, so it can
  say where the longer answer is. The prompt in `tobler-skills` is unchanged. Can't change a screen's answer: the
  guide is read only in conversation.

## 9 Dec 2026 (~01:00): the rest of the docs written; no name on the pages; "Tobler documentation" (Rob, 8 Dec ~23:09, then away)
- **Written, so no page says "to come":** `help/outputs.html` (the report's parts, the briefing, map sheets, the data
  pack file by file, sharing a run, units and wording), `help/places.html` (ways to give a site, how a place is found
  from words, confidence, what the shape stands for, files, services, measuring) and `help/contamination.html` (the
  early desk study; its checks by group, conclusions and "what a full study adds" are read in the page from
  `catalogue/industries/energy.json` and the checks configuration). Private skills are described in the pages' own
  words, never quoted.
- **Rob's three asks:** his name is off every page; one line at the foot of each (from `help/nav.js`) says the
  documentation is written with AI from the code, configuration and methods and checked against them when they
  change, linking to "About this documentation" on the front page, which says why that makes it closer to the product
  (live tables, pinned figures, pages re-read when the code moves) and that a result and its run record win where a
  page disagrees; the front page and titles read "Tobler documentation".
- **Calls made without Rob (he was away; all are wording, none can change an answer):**
  - Pages that spoke as "I" (`mcp.html`, `flags.html`, one line of `gis.html`) now say "we", "us" or the passive: an
    unnamed "I" beside "written with AI" would read as the AI speaking ("I read all of it" became "All of it is
    read"). Rob to say if he'd rather keep a personal voice on the MCP page.
  - `contamination.html` says plainly where this skill differs from the screen: the AI picks the conclusion from a
    fixed list and rates each linkage, with a severity and a confidence. It carries an "Early" note at the top.
  - `places.html` says a site taken from a map service is converted to WGS 84 by the publisher's server
    (`outSR=4326` in `js/servicesite.js`), not by Tobler, and that the site records the service's own system. That is
    what the code does; `CLAUDE.md`'s lesson 12 prefers native coordinates through Tobler's pipeline. **For Rob:**
    a fault to log, or accepted for sites from services?
  - "that would be good" was read as yes to writing the outputs page next. The watch still fails the tests rather
    than warning; the scheduled job where a model reads a flagged page against the diff isn't built (it adds cost).
- **Seen working:** the main chat's push `c965171` was the watch's first real use: its skill change raised
  `developable-area.html`, it corrected the page and recorded it.
- **Tested:** `npm test` (two new cases in `test/help.test.mjs`; the watch lists sources for the three pages);
  `scripts/browser-help.mjs` at desktop and phone sizes (every page loads without errors and carries the foot line; the
  contamination lists load from the profile), `browser-welcome`; screenshots read. Not tested: a real phone, Safari.

## 9 Dec 2026 (~00:15): the developable area's docs page, and a watch that keeps the docs true to the code (Rob asked, 8 Dec ~22:52)
- **`help/developable-area.html`** is written, on the skill template. Its two tables (the deductions with their
  default buffers by what's planned, and the distances that have a source) are worked out in the page from the rules
  block of `skills/developable-area/SKILL.md` (through `budgetRules`) and `catalogue/assets.json`'s protection rows,
  the files a run reads, so no buffer or source is typed. The prose covers what it needs, the five steps, the three
  forms of the net figure (exact, "at most", "not worked out": `netBound`), changing it in words, and what it doesn't
  do.
- **Keeping the docs true: three layers** (Rob: "a mechanism by which the docs remain up to date with the code").
  1. **Generate where the code holds it:** `checks.html` and the developable area's tables read the run's own files.
  2. **Pin what must be typed:** `test/help.test.mjs` holds each typed figure to its file.
  3. **Watch the rest:** `help/watch.json` lists, per page, what it was written from (a file, one top-level
     declaration, one JSON value, or a private skill's version), each with a hash from when the page was last read
     against it. `test/helpwatch.test.mjs`, in `npm test`, fails when one has changed and names the pages; the fix is
     to read the page, correct it and run `node scripts/docs-watch.mjs reviewed <page>`. A declaration is hashed
     without its comments, so a reworded comment raises nothing. Proved on broken input in the test, and by changing
     `FLAG_LIMIT` (raised `constraints-screen.html` and `flags.html`; put back).
- **Calls made:** the watch **fails** `npm test` rather than warning, because a warning in a long test log is never
  read; the cost is a short read of a page when a watched thing changes. Sources are narrow on purpose (71 across 13
  pages; whole files only for the skill, the invariants test, the conceptual model and `mcp/tools.json`). The rule is
  in `CLAUDE.md` ("Before pushing to main") and the skill template; `tobler-skills`' README says what to do after a
  skill's version bump.
- **What it can't do (none can change an answer):** it can't tell that a page is right, only that what it describes
  has moved; a chat can record a page without reading it; private skills are watched only where `tobler-skills` is
  present, by version, so a skill edit without a version bump isn't seen; a behaviour that changes without touching
  any listed source isn't raised (the `CLAUDE.md` rule asks for a look and a new source then).
- **Tested:** `npm test` (with `test/helpwatch.test.mjs` and the new case in `test/help.test.mjs`);
  `scripts/browser-help.mjs` at desktop and phone sizes (the new page's tables load from the rules, picking what's
  planned changes the buffers; nothing scrolls sideways); screenshots read. Not tested: a real phone, Safari.

## 8 Dec 2026 (~23:00): the statement's words: the consultant's points 1–5 (merged to main on Rob's go, ~22:55)
Design, Fable's two reviews, Rob's answers (~21:45): `claude/statement-words-design-2026-12-08.md`. Five commits from
`76de1ac`, each gated against the tip before it (`gate-2026-12-08-words-base`, `-c1` … `-c5`).
- **Residential land, not homes (c1):** `community.homes` is labelled "Residential land (OpenStreetMap)", with a caveat
  ("This isn't a check for homes: farmhouses and cottages often aren't mapped as residential land.") shown once on the
  card and report, and in the line for the pack, the analyst and MCP. A new `said_as` list keeps "home", "homes",
  "houses" and "nearest home" setting its reach (Fable reproduced "home" going to care homes without it); `search`
  stays the bring-in's atlas words. Feature name "Residential land"; developable area's deduction label likewise;
  `ntr-screening` 4.5-draft (a flag's "what" example). Catalogue 12, world 2, uk 3.
- **Bands present or absent (c2):** a network records the ladder bands it's present in (every piece of a merged row,
  every part of a multipart parcel: `relation.js partDistancesKm`, Rob's answer), "present at 0–100 m, 250–500 m and
  1–2 km", "in every band out to 2 km" with no gap, "not present elsewhere within 2 km" when only on the site and
  whole. Page one lists it in every band; the pack gains `present_in_bands` (text, Rob's answer).
- **Within 50 m (c2):** `precision_m: 50` on every OpenStreetMap binding (Rob's answer: all OSM features); under it a
  distance reads "within 50 m" on the card, page one, pack text, flags, popups and the briefing (`relation.js
  heldToPrecision`, `distanceWords`). The record and the pack's `nearest_m` keep the measured value.
- **A sampled class (c3):** "on the site: not checked (only a sample came back)", nearby distances "in the sample" per
  class (only when its own nearest came from a sampled source, and beyond a whole close-in answer). State unchanged;
  page one also lists it under not checked for the site (Rob's answer), so that list can show one more than the gap
  summary.
- **Pack columns (c4):** `query_completeness` (worst primary query: failed, partial, capped, complete;
  `query.js checkCompleteness`), `query_reason`, `service_limit`, `whole_within_m`; each source row records its
  query's completeness, reason and limit. Blank for older runs, never "complete" by default.
- **Fable's finished-step review (c5):** the briefing refused a "within" flag (fixed, tested); a network's flag and OSM
  evidence rows didn't carry the precision (fixed); re-run diffs on new fields (fixed); empty bands read as an old
  record (always written now); a backed nearest called a sample (fixed); per-class samples; parts measured only while
  a band is empty, at most 2,000 (it cost seconds on 3,000 parcels); the first judge's baseline carries the caveat.
  Fault 79 closed: `browser-outofdate` counted every caveat; SEPA's and residential land's are their own.
- **c6:** "within 50 m of the site" for an adjacent OpenStreetMap feature ("next to the site (within 50 m)" nested
  inside a count line's brackets). Words only; not gated.
- **Gates:** 61 of 61 at base, c1, c2, c4 and c5; c3 lost R1's B roads to the copy not answering (c4, which holds c3's
  code, read it). Base to c4 and to c5: **no value differs** (state, count, reach, classes, presence, nearest); c1's R5 and R11
  timeouts came back in c2. Words moved: residential land on every site, R11's pipeline "within 50 m", R6's surface
  water "not checked".
- **NL and AU try-requests, main and branch (c4 and again at c5):** Nieuwkoop 36 of 38 identical (main's World Heritage service failed;
  the branch's answered); Adelaide 35 of 35. NNN reads "on the site (24% of it); also present at 0–100 m, 1–2 km and
  2–5 km".
- **Tests:** `npm test`; browser cards, checks-view, run-card, sheet, outofdate, popups, fixtures, units, mcp-map,
  budget, study, ux, search-area. Not run: `worker/`, `web/` (needs wrangler dev), the phone by hand, a real QGIS.
- **Debt:** three names for "whole out to" (`none_within_km`, `whole_within_km`, the query's `complete_within_km`);
  `sources[]` has `completeness` and `query_completeness`; the pack's sources table lacks the query columns.

## 8 Dec 2026 (~23:30): docs pages under `help/` (Rob asked ~22:00; read and approved ~22:32)
- **What:** a docs section for consultants and the GIS specialists who support them. Written: `help/index.html` (front
  page), `concepts.html` (how Tobler works), `method.html` (the approach and why an answer can be checked),
  `countries.html` (check, practice and layer; evaluated or draft; how a country is added), `gis.html` (for GIS
  specialists), `constraints-screen.html`. Outlines only, each saying "This page isn't written yet": `places.html`,
  `developable-area.html`, `contamination.html`, `outputs.html`.
- **One list of pages:** `help/nav.js` (the side list). A new page is one line there, a card on the front page and a
  file from `docs/help-skill-template.html`, whose headings every skill page keeps (use it for, needs, how it works,
  what you get, changing it, what it doesn't do, reference). Shared styles: `css/help.css`.
- **Rob's calls (~22:32):** "skill" is the word for a job such as the constraints screen ("tool" stays the model's
  word for a deterministic operation); bring the older pages in and link the docs up. So `mcp.html`, `flags.html` and
  `checks.html` now sit in the docs layout with the side list (their words unchanged, apart from the two lines
  below and a link each), and the workspace links the docs from the welcome panel and from Settings, About.
- **`flags.html`, two stale lines:** "62 in all" is gone (no count is typed; the configuration has 69), and "one
  designation in several parts can be counted as several sites" is removed from "not right yet" (fault 64, closed).
- **Figures:** no count of checks is typed; the few figures typed (13 topics, the must-checks, four kinds of query,
  the flag limit, 90 days, which countries are evaluated or drafts) are held to their files by `test/help.test.mjs`.
  The classic-GIS figure isn't shown (it carries 6 Dec counts and `docs/` isn't served); `gis.html` has it as a table.
- **Approximations (none can change an answer):** `method.html`'s limits follow the plan's "Known wrong answers" as
  of 8 Dec and need updating with it; `countries.html` describes steps 3 to 5 of adding a country as the intended
  route (the Netherlands and Australia are at step 2).
- **Tested:** `npm test` (with `test/help.test.mjs`); `scripts/browser-help.mjs` at desktop and phone sizes (all 13
  docs pages load without errors, mark themselves in the list, don't scroll sideways; the list folds on a phone),
  `browser-checks-view`, `browser-welcome` and `browser-guide`; screenshots read. Not tested: a real phone, Safari.

## 8 Dec 2026 (~21:00): a shorter start for new chats; the plan written for Rob (tidy hand-back)
- After the cold review of the process (Rob, 8 Dec): `CLAUDE.md`'s opening now says a new chat reads the project
  instructions, the plan and `claude/docs-index.md`, plus this file, and nothing else unless its task points there.
- In the claude.ai project (no repo change): the plan opens with what changed for people using Tobler, next for users
  and the known wrong answers, with no commit ids or step codes; the consolidation's record moved to
  `claude/plan-detail-2026-12-07.md`. Faults split in two: the 16 that can change or mislead an answer stay in
  plan-detail; 33 low ones in `claude/faults-low.md` (new 79: the contamination caveat twice on the card). Closed and
  removed: 10, 22, 23, 31, 39, 64, 77, 78, and 11, 75, 76 (checked against main: joins by id, `js/identity.js` names
  and schemes and place candidates, `may_be_more` read). `claude/faults-by-noun-2026-12-07.md` deleted (stale).
- Tests: `npm test`. Docs only; no answer can change.

## 8 Dec 2026 (~18:20): the map opens on the person's country; double-click zooms (Rob)
- **Start view from the browser's time zone** (`js/startview.js`, Rob chose it over IP country and the location
  prompt): `Intl…resolvedOptions().timeZone` picks the UK, the Netherlands, the US (Alaska and Hawaii their own) or
  Australia; any other zone, or none, opens on the UK. No prompt, no request, nothing leaves the browser. Zones shared
  with other countries (America/Toronto, Europe/Brussels) aren't mapped. It's only a starting view, fitted with the
  same padding as `fitTo` so the country sits clear of the chat panel; it never says which country a place is in
  (invariant 2 untouched), and a restored project still fits to its places. Cloudflare's IP country is the next step
  if time zones mislead too often (ask first: it's visitor data).
- **Double-click zoom on at rest.** Terra Draw turns MapLibre's double-click zoom off for every mode it starts,
  select included, and on only when a mode stops, so with select as the resting mode it was off all the time.
  `setMode` in `ws/places.js` now calls `doubleClickZoom(mode === "select")` (new in `ws/map.js`): on at rest and
  while adjusting, off while drawing, where a double click belongs to the tool.
- `scripts/browser-startview.mjs` (new): each market's zone, a non-market zone, desktop, a 1024 px laptop and phone;
  double click zooms at rest, not while drawing, and again after. `browser-ux` dropped its point at a fixed screen
  corner (Siberia on the old world view, the North Sea now); it now drops it on Linlithgow, where its faked address
  lookup says it is.
- **WebKit (Safari's engine) in the workspace:** `scripts/route-local.mjs` now routes WebKit as well as Chromium
  (`node node_modules/playwright-core/cli.js install webkit` once per fresh workspace, matching the repo's
  Playwright). `ENGINE=webkit` runs `browser-startview` in it: 39 of 39. Other checks still launch Chromium only.

## 8 Dec 2026 (~19:30): the statement: one writer for a check's answer; the network answer (merged to main on Rob's go, ~19:30, rebased onto the tidy)
Design, Fable's two reviews, Rob's answers: `claude/statement-design-2026-12-08.md`. Eight commits from `4dbb678`, each
gated against the tip before it (`gate-2026-12-08-statement-base`, `-c1` … `-c8`; c3's own run hit an R1 OpenStreetMap
outage, so c3 is judged through c4, which holds its code and read R1 fine; `-c3-r1-r6` hit the same outage).
- **One writer (`js/statement.js`):** `statementOf(check)` gives the answer as values; `line` (card, checks view, report
  body, pack result, analyst, MCP, a flag's cited check), `pageOneOf` (report page one), `cellsOf` (pack columns),
  `whyOf` (not-checked words, also the briefing's gap cards). c1 moved checkLine there unchanged: 10,488 synthetic lines
  and 4,764 from the gate's records, no difference; gate 397 of 397 identical.
- **Qualifiers reach every reader:** page one now says "at least", partial records and "not clear" (it dropped them);
  the pack's checks table has `count_is` (exact or at least) and `qualifiers`; a capped none keeps its values
  (`sampled`) so its words follow the reader's units (an imperial or MCP reader got metres); the card and report lose
  their second units path; re-run diffs compare values; one share formatter (`units.js shareWords`).
- **Step 6's debt:** an entity's relation is its parts' together (`relation.js entityRelation`: pieces add up, copies
  across layers don't, areas unioned); lines counted by group (`lines.js lineKeys`, also the run card); a line's piece
  keeps its own name (R1's headwater streams aren't "River").
- **The network answer (Rob's wording, 7 Dec; his answers ~17:50):** Natuurnetwerk Nederland, Zuid-Holland's
  archaeological value areas and quiet areas, and OSM residential land ("Nearest homes") aren't counted: present on the
  site with its share (parcels unioned; summed past 150) or with its nearest. Buildings are counted one by one. A close-in
  none reads "not checked beyond 100 m: none within 100 m (complete data); …" (no new state).
- **Fable's finished-step review (c8):** a network beside a counted layer that sent only a sample hid it (invariant 12);
  now "Other sites: not checked: …". A capped network's nearest is "in the sample". Plus the member's relation, the
  run card's line count, false re-run diffs, a union that froze a big site. Each reproduced, each a test.
- **UK answers that moved (base to c8, 61 of 61 at every gate):** "Nearest homes" on every site where it found
  something (R11 "20 within 2 km" → "none on the site; present within 2 km, nearest 13 m (Windy Hill). Residential land in
  OpenStreetMap is mapped as patches, so it isn't counted."); R6 and R17 ancient woodland's nearest reads the whole wood
  (c2). Words: a 0.5–1% class "under 1%", a whole-site class "all of it". **NL** (Nieuwkoop): 35 of 38 identical, the
  three network checks moved; **AU** (Adelaide): 39 of 40, homes only.
- **Tests:** `npm test` (statement, invariants field-access test proved by a planted read), `web/`, MCP engine; browser
  cards, checks-view, run-card, sheet, popups, fixtures, search-area, units, budget, study, ux, mcp-map, outofdate
  (`outofdate` fails on main too: the contamination caveat twice). Not run: `worker/`, the phone by hand, a real QGIS.
- **Consultant's review (for Rob):** residential land isn't homes (call the check what it reads?); NNN under "nationally
  designated" is a classification call; keep homes' bands as present/absent; "13 m" claims more than OSM patches
  support; "not clear" vs "not checked" for a sampled class on the site; qualifiers as separate pack columns.
- **Approximations and debt:** a network's share past 150 parcels is a sum (parcels in one layer don't overlap);
  `layerReadResult` still writes its own "None within" words; the field-access test skips `capped`, `partial`,
  `partly`; network names come from titles by rule (a config label would be cleaner); `localise` reads the page's
  units; a network-only check stays found when the counted layers were a sample (as when parcels were counted: Rob's
  call whether a must topic can be clear on a network alone).

## 8 Dec 2026 (~18:45): tidy, older decisions moved to an archive (Rob, after a cold review of the process)
- Entries before 1 Dec moved, unchanged, to `docs/decisions-archive.md` (141 sections, about 3,200 lines); this file
  went from 6,063 lines to about 2,900. Work package R (30 Nov) stays here: `CLAUDE.md`, `js/ws/map.js`,
  `js/ws/servicepanel.js` and a test point to its "Step 5" list. Sections that were out of date order (a 3 Dec and a
  6 Dec entry among older ones) are now in order; no line was changed or lost (checked line by line). Can't change an
  answer.

## 8 Dec 2026 (~17:45): the entity, step 6: OpenStreetMap entities, a stable nearest, outputs by entity (merged to main on Rob's go, ~17:45, fast-forward)
Design, both Fable reviews and what changed: `claude/entity-step6-design-2026-12-08.md`. Eight commits from `d5ea84e`,
gated against the tip before each (`gate-2026-12-08-entity-step6-base`, `-c1`, `-c2`, `-c3b`, `-c4`, `-c4b`, `-c5`; c3's
gate was replaced by c3b's while queued, so c3b covers both).
- **Every way of an OpenStreetMap line is a part of its entity:** its own evidence row (the map draws the whole line, a
  flag highlights all of it), in `part_keys`/`part_refs`/`part_fids`; the entity id is its lowest way. The row rules
  moved to `js/identity.js` `osmRows` (on-site decided by the caller). Homes and buildings (network layers) unchanged.
- **One key for "nearer"** (`js/checks.js` `nearer`): on the site, distance, most on the site (length, share), relation,
  a proper name, name, lowest part key or box. The on-site nearest no longer flips with the copy's element order (the
  base gate itself flipped R17's against step 5's c6; R5's stream was 3.1 km or 0.4 km on site by run).
- **`featsOf` and `onceEach` gone;** boundaries are members grouped by the identity rules; the analyst's nearest list is
  always the check's own features.
- **Outputs by entity** (`js/joins.js` `entityGroups`, a partition): the data pack has one row per entity per layer, its
  parts collected (never unioned), the card's relation and the parts' area, plus an `entity_parts` table and CSV; the
  report and the map sheet label an entity once per finding; a share link carries a flagged entity as one shape per
  layer under its head's id (flags, `relevance.ref`, check rows remapped); totals a reader sees count things, not rows;
  re-assess no longer calls a line's ways features; the map key groups by entity (it had folded every unnamed
  "Stream" of one answer into "N parts"); the card highlights every part. MCP's map view drops the furthest features
  over its cap.
- **Leftovers:** `strandsOf` stays "any shared vertex" (Fable agreeing; a test names the confluence case); dead code
  out (`sameThing`, `opts.names`, `c.name_from`, `isGenericName`, `boundaryFids`); OSM layers not re-stranded in
  `fromSources`.
- **UK counts that moved, base to c5 (61 of 61 at base, c1, c3b, c5):** watercourses R1 7 to 6, R11 173 to 169, R17 54 to
  51 (a stream's unnamed strand is one row whatever its ways' stock names: step 5 joined a drain and a stream only when
  their nearest ways touched); R17 main roads 15 to 14 (Great North Road's main-road and B-road ways are one road: a
  name with the whole lines touching). Nearest names changed where ties now break by most on the site, then name.
  Evidence rows rose (R17 548 to 1,030; R11 2,479 to 2,748). R1 (OSM copy, c2 and c4) and R19 (HES timing out, c4b)
  failed to read in some gates: rerun alone on c4b, both read and matched. NL (Nieuwkoop, by coordinates) and AU
  (Adelaide, by coordinates): try-requests on main and the branch, 38 and 35 checks identical.
- **Before merging (~18:15):** main hadn't moved, so no rebase; `npm test` on the tip passed. A real stream entity: R1's
  unnamed `waterway=river` (way 800457045) and the streams that form it (809717046, 809717050, 809717049), one
  watercourse, 9.72 km on site; Leonach Burn (named) stays apart. Share links measured on real runs (the gate now
  records each site's link length, `34c6100`; step 5's on branch `link-measure-step5`): R11 46,383 → 45,781 characters,
  R17 35,445 → 35,153, both already past the 8,000 "long to paste" mark on step 5. Found: a piece takes the head's
  name (R1's headwater streams read "River"); fixed in the statement step.
- **Tests:** `npm test`; browser checks sheet, popups, run-card, cards, checks-view, ux, budget, search-area, mcp-map,
  study. Not run: `worker/`, `web/` beyond its test, the phone, a real QGIS on the new pack.
- **Approximations:** pieces are the ways within the check's reach; a stream entity is a connected network (a burn and
  its tributaries are one); evidence rows and link length grow with long lines (a link with two flagged long lines
  measured about 13,000 characters on a synthetic run: past the "long to paste" mark; stored short links are unaffected).
  **Debt for the statement step:** atlas strands read the head piece's relation, OSM lines the whole line's; `lineKey`
  reads a row's first entity while `entityGroups` chains; `before` in capture beside `nearer`.

## 8 Dec 2026 (~15:45): other OpenStreetMap lines off the site stay one row per name (Rob)
Power lines, pipelines, roads and railways: told apart where they reach the site, one row per name off it (fault 56's
rule, as since step 5's commit 4b). Not told apart like streams: off the site their pieces are substation spans,
installation pipework and roads split at roundabouts (gate c4: R17 power lines 8 to 33, R6 pipelines 5 to 22). No
answer changes: this is what's on main.

## 8 Dec 2026 (~16:00): the entity, step 5: the identity rules in code (merged to main on Rob's go, ~15:25, fast-forward)
Design and both reviews: `claude/entity-step5-design-2026-12-08.md`. Seven commits from `6c7582d`, each gated against
the tip before it (`gate-2026-12-08-entity-step5-c1` … `-c6`).
- **Rob's three calls (~14:00):** a field called `name` (naam, site_name, a road number) is a proper name without a
  binding; the `name_is_label` list as drafted; no name and no code means counted one by one (unnamed Scottish ancient
  woodland parcels, unnamed streams off the site; pieces sharing a point stay one line).
- **One owner for "same thing?": `js/identity.js` `groupEntities`.** Union-find over a check's features: rule 0 the same
  publisher feature key (none for a layer whose ids were set aside); rule 1 a code within a layer; rule 2 a code across
  layers only within one `id_scheme`, else the same shape (switch) or a proper name with the features touching (50 m
  plus the fetch's own simplification); rule 3 titles, labels, `name_missing`, stock names and a ref that isn't the name
  never match; rule 4 no identity, no merge. A group never holds two codes of one layer or scheme (Fable: a chain of
  code 1, no code, code 2 made one). "A similar distance from the site" is gone, except below.
- **Network layers** (`kind: network`, written in the config) keep today's merging, not chained, until the statement step
  builds their answer with Rob's wording; they never read to the analyst as "one site in N parts".
- **Lines:** streams (OSM `apart`) are told apart everywhere in reach; a named one is one only where its pieces touch
  (`lineGroups`, in identity). Atlas `lines` layers: unnamed pieces sharing a point are one. **Other OSM lines keep
  fault 56's rule** (gate c4: a substation's 400 kV spans and a gas installation's short pipes, sharing no node, read
  as 11 and 17 lines; roads split at roundabouts): Rob's call to extend.
- **Readers:** the analyst's nearest list is the entities counted, once each ("one site in N parts", "one line in N
  pieces"); a flag citing a part cites the entity once and keeps every part's map id; evidence rows carry `entities`
  (plural: a row can be in two checks' entities); `lineKey`, re-assess and the map key read them (re-assess strips ids
  before the model); a counted row with no id gets a row id; a `/3` link's check rows get local ids on reading
  (`oneRowEach`), so namesakes never fold into "2 parts"; capture's fallback key uses the query before the title.
- **Gate (61 of 61 at c1 to c4; c6 57 of 57 with R1's OpenStreetMap unreadable, copy and Overpass both, in c5 and c6:
  an outage: R1 rerun on main and on the branch at ~15:55 read it, with only R1's turbines moving, 394 to 398).** UK counts that moved, base to c6: Scottish ancient woodland parcels up (R2 2 to 8,
  R6 14 to 29, R11 6 to 7: call 3); England's woods up where namesakes don't touch (R17 21 to 26); streams up (R2 21 to
  27, R5 9 to 11, R6 21 to 27, R11 150 to 173, R17 42 to 54: call 3); wind turbines up (R5 247 to 302, R11 1,395 to
  1,646: ref'd turbines were merged by "Wind turbine" within 0.5 km); R17 power lines 8 to 10, roads 14 to 15; R21
  substations 7 to 8; R6 national landscapes 4 to 5 (**a fault fixed:** England's Solway Coast AONB had merged with
  Scotland's Nith Estuary NSA through an equal code in two unrelated numberings). No must fact lost. NL (Nieuwkoop):
  watercourses 32 to 41 (ditches, call 3), nothing else; AU (Adelaide): nothing moved.
- **Approximations (can change a count):** atlas strands see only the pieces an answer holds; pieces join on any shared
  vertex, so streams meeting at a confluence node are one; a capped OSM answer can split a strand (the count reads "at
  least"); a gapped pipeline or road leaving reach and coming back is two (only streams are affected now);
  `name_is_label` is read per fetch; find_place's touching has no simplification allowance.
- **Not done here:** OSM entities, `onceEach`/`featsOf` and outputs by entity were step 6 (entry above).

## 8 Dec 2026 (~14:30): the entity, step 4: query and entity ids; outputs join by id (merged to main with step 3 on Rob's go, ~13:45)
Route: `claude/entity-step4-design-2026-12-08.md`, five commits plus fixes, from `a74b717`. Each that can move an answer
gated against the branch tip before it (`gate-2026-12-08-entity-step4-base`, then `-c1b`, `-c3`, `-c4`, `-c5`, `-c6`).
- **Ids, written (1, 1b).** Every answer a run reads has a query id: `q:<atlas_id|name_field>`, `q:osm:<kind>`,
  `q:in:<atlas_id>` (brought in), `q:sea:<name>`, `q:boundaries:<source code>`, the analyst's `q:an:…`. It sits on the
  answer, the check's source row and `checked[]`; an evidence row carries `queries`, every answer that held it. A count
  check's features carry `entity`, `e:<lowest part key>` under today's rules (`fromSources` now keeps the parts a
  feature absorbs). The model never reads either (tested: the screen, re-assess, the MCP reply).
- **A slip, caught by the first gate:** commit 1 called its list of part keys `parts`, which `js/relation.js` uses for
  a feature's count of pieces; 6 of 8 sites crashed. Renamed `part_keys` (1b); the commit wasn't rewritten.
- **One owner for joins (2): `js/joins.js`.** `runJoins(record)`: `checksOf`, `checkOf`, `rowsOf`, `flagsOf`,
  `flagOf`, `sourceOf`, `sourceOfQuery`, `layerKey` (a layer by its atlas id, else its query), `sameFeatureInParts`.
  A record with no query ids (tobler-run/2 and older) joins by title through `legacyTitleJoin`, for good.
- **Run-time readers (3):** relevance, brought-in nearest, the repair prompt's lines and the card list's fallbacks read
  by query id. A row listed by several checks takes the best class any gives it (it was last-wins). Reclassifying the
  gate's 95 flags with old and new code: none moved (no two layers share a title today).
- **Outputs (4),** on Rob's go (8 Dec ~11:44) for the licence rule: the data pack's licence copy rule is keyed by layer;
  its features' check, source row, citations and left-out list too; the map sheet's finding and legend name; the
  report's sources; attribution statements by atlas id; the card's "parts"; the MCP reply's nearest of each kind, now
  grouped in `getRun` (`js/nearestofeach.js`). Static test (`test/joins.test.mjs`, invariant 13): no dataset map key or
  title-to-title equality outside `js/joins.js`; five allowed lines, each with its reason (the offer's matching of
  other catalogue records, an id-keyed map, two fallbacks for rows with no layer id).
- **Share link (5): tobler-run/3.** Links keep `queries`, sources' and `checked[]`'s query, a check's map ids only where
  the shape travels (`fids_also` past its first ten), no entity ids; `evidence_total` stays rows, `evidence_lines` added
  (`js/lines.js`, so tobler-web's Worker doesn't load the run). Links are 5 to 7% longer (gate sites: 20k to 34k
  characters; all were already past `LONG_LINK`, so the short stored link is what people get).
- **Comparing old and new outputs on the same records** (the five real /2 runs, and the gate's): found the value checks
  and boundaries had no query on their source row (fixed in 4), and one query for all boundary datasets dropping
  Maritime Boundaries from the report's and pack's sources (fixed in 5). What moved, intended: a finding citing a whole
  multi-source check now marks that check's features in the pack (the joined title matched nothing); SEPA's one layer
  read by several checks is named by each feature's own check in the legend; R11's industrial SEPA site is no longer
  marked as the private-sewage finding's (fault 11's shape).
- **Fable, finished-step review** (all reproduced first): a "Countries; Maritime" row in the report's sources (boundaries
  now has a source row per dataset); two of the analyst's layers with one title sharing a licence rule (keyed by query);
  the map key splitting parts when the analyst re-asked a layer; two checks sharing a query naming different checks in
  a run and its link (`fids_also`); and speed: about 190 ms per sheet over 2,500 rows, so seconds for a map series on a
  phone, now flags indexed once (14 sheets in a test budget of 1.5 s; about 11 ms a sheet). Capture's fallback key uses
  the atlas id where there is one.
- **Gates:** 61 of 61 every time, no regressions. Check answers: identical except which of several on-site OSM streams
  or ponds is called "nearest" (R5, R11; it flips between runs: the known unstable pick, step 6). Flags vary run to run
  with the model, as between any two gates.
- **Tested:** `npm test` (new: `test/joins.test.mjs`, `test/joinsoutputs.test.mjs`); browser checks fixtures (the five
  /2 runs: report, series, pack, desktop and phone), sheet, run-card, popups, mcp-map, video, credits. Not tested:
  `mcp/client-check.mjs` (runs live on deploy), the live site (nothing is on main).
- **Approximations, none can change an answer:** entity ids aren't stable across runs on a capped layer (not used by
  `rundiff`); `lineKey` still keys by title (step 5); `hasQueryIds` tells /2 from /3 by content, not schema; the legacy
  path keeps fidCheck's last-wins; titles still name the analyst's `q:an:near:<feature type>`.
- **For Rob:** `rawFound` (written, never read) still waits on your say to delete.

## 8 Dec 2026 (~11:45): the entity, step 3: evidence keyed by the feature itself (branch `consolidation-entity`)
Route: `claude/entity-design-2026-12-08.md`, step 3; design and Fable's two reviews in
`claude/entity-step3-design-2026-12-08.md`. Step 2 went to main on Rob's go (8 Dec ~09:26, `3c3cc52`).
- `capture` (`openRun`) keys an atlas feature by layer and publisher id (`evidenceKey`, from `featureKey`), an OSM row by
  kind and id (`osm:<kind>|way/1`; the analyst's own OSM finds by type and id), anything else by title, name and
  distance as before. Two parcels of one site called the same are two pins; one feature fetched twice is one.
- **Fable, design review:** a publisher id on two features whose extents don't meet (0.003°, wider than the atlas's
  simplification at 50 km) sets that layer's ids aside for the run (`idsSetAside`); the old key is registered for
  every row so such a layer still meets its rows. While the checks fetch, the row shows the nearer copy, then a real
  name over a stand-in, then name, then theme (not whichever answer came first); after `judge` starts, the first stands.
  Brought-in layers take the new key (they're atlas candidates).
- **Fable, finished-step review** found three faults, each reproduced in a test first: the analyst's OSM finds keyed
  as `[object Object]` (two farms 20 m apart were one row), a set-aside layer making a second row for a feature it
  held, and a nameless copy beating a named one. Fixed.
- `cidFid` renamed `idFid` (OSM keys too); the card and the analyst's lists join OSM members by id.
- **What moved:** evidence rows, 6 to 459 more per site, mostly class layers whose cells used to fold into one pin
  (radon 1 km cells, SEPA surface water polygons, land capability). The record is 20 to 30% bigger; the analyst's
  main-run input is unchanged. Two readers would have grown with rows, so both now count "lines" (same source, name,
  kind, band: `lineKey`): the run card's "N findings" and re-assess's evidence list (`sameLines`, nearest ref, "rows":
  N explained in the prompt). R11's 10 km re-assess would otherwise have gone from about 92k to 160k tokens; it is now
  561 lines against 713 rows before step 3. Both go when entities land (step 5); neither decides "same thing" for a count.
- **Gate** (`gate-2026-12-08-entity-step3b` against `-step3-base`, both on the branch): 61 of 61, no regressions,
  397 of 397 check answers identical. Card lists differ only in the order of on-site ties (R17 and R5 water; the
  known unstable OSM picks). An Overpass outage left R6's OSM turbines and aerodromes not checked in two of the three
  runs (not this change).
- Tests: two parcels two rows one count; one feature twice one row; OSM ponds two rows; the id guard; both fetch
  orders give the same row; Fable's three faults; re-assess lines.
- **Approximation that can't change an answer:** a reused id on two features within about 300 m merges them into one
  pin without a trace; set-aside layers are on the run (`idsSetAside`) but not yet in the record (the query, step 4).

## 8 Dec 2026 (~11:15): finding popups step through what's under a tap; tables in replies (Rob's East Calder log)

From Rob's session log (wind potential near East Calder, then "any nearby wind farms?"): the 15-row table came out as
raw pipes, and the wind farms' popups "don't work".

- **Popups.** Only points and outlines answered a tap (`find-pt`, `find-line`); a finding's inside never did, so the
  NatureScot wind farms (areas of 0.2 to 6 km²) opened nothing unless the tap landed on the 2 px outline. Not from the
  morning's tidy commits; it was the rule "not a big area's inside" applied to every area. Now one map click handler
  (`findingsAt` in `ws/map.js`) takes points and lines within 5 px, plus the inside of any area up to `BIG_AREA_KM2`
  (200 km²); a big area's inside still lets the tap through to the site. Everything under the tap goes in one popup
  with ‹ › and "1 of N here" (Rob's design): points first, then lines and outlines, then areas smallest first.
  MapLibre has no built-in stepping popup; it returns every rendered feature under a point, and the order is ours. The
  pointer becomes a hand over anything that would open. Judgement call: a tap inside the site that also lands in a
  smaller-than-200 km² finding now opens that finding's popup as well as showing the site's size.
- **Tables.** `renderText` (`ws/chat.js`) knew bold and "- " lists only. Pipe tables are now read by
  `js/replytable.js` (pure, tested in `test/replytable.test.mjs`) and drawn as a compact table that scrolls sideways
  on a phone; a column of figures is right-aligned. The prompt is unchanged: the analyst may still write a long table
  where the map key's list would do (a possible prompt change in `tobler-skills`, not made).
- **Tested:** `npm test`; new `scripts/browser-popups.mjs` (desktop and phone: the stack order, stepping both ways, a
  wind farm's inside, a big area's inside opening nothing, the table drawn, bold and alignment, no page errors);
  `browser-run-card`, `browser-measure`, `browser-draw`, `browser-cards` still pass. No replay gate: nothing here
  changes an answer.

## 8 Dec 2026 (~09:30): the entity, step 2: features join the evidence by candidate id (branch `consolidation-entity`)
Route: `claude/entity-design-2026-12-08.md`, step 2 ("carry the id down both streams; expect no answer change"). On
top of `consolidation-query-2`.
- `capture` (`openRun`) records `cidFid`: each candidate id (C1…, from `get_data`'s keep) → the evidence id it became,
  for new and already-seen rows. `fetchLayers` keeps `cid` on each layer answer's features.
- `answerLayerChecks`: the analyst's nearest names (`featsOf`) are the evidence rows of the check's own features, by
  id; features without a cid (OpenStreetMap, until its step) fall back to the title join.
- **Fable's review** found the card's own list (`traceChecks` `fidOf`) still joined by title, name and distance, and
  wrong today: two same-named points at one distance (SEPA septic tanks a metre apart) are two evidence rows since tidy
  1a, but both members got the second row's id. Reproduced in a test (E2, E2), fixed (by cid; OSM keeps the old key).
  This is the one intended change: map ids on a card's list for such points.
- **Expected answer change: none** on today's catalogue (Fable scanned it: no two atlas layers share a title; SEPA's
  two-name-field layer has disjoint filters). Gate below.
- Tests: the join by id with two same-title layers (fails on the old code: England's check took Wales's "Tower"); end
  to end, every counted feature has an evidence id and two same-named points keep two; the candidate id doesn't reach
  the record.
- **A slip:** the branch was force-pushed once (rebased onto the query branch's wording commit; `-f` replaced
  `d651453` about 40 minutes after it was first pushed). The old commit is kept as `consolidation-entity-before-rebase`;
  from then on, merges only.
- Still joined by title, for step 4 (they need a query id on evidence): brought-in nearest and `summarise` in
  `traceChecks`, `citations` in `js/datapack.js`, `dsCheck` in `js/relevance.js`, `js/gaps.js`. `rawFound` in `openRun`
  is written and never read (removing it is a deletion: for Rob).

## 8 Dec 2026 (~08:30): the query, step 4: a capped layer asked again close in (merged to main ~08:40 on Rob's go)
Rob, 8 Dec ~07:00: when a query hits its limit, re-ask close in, so a whole close-in answer can say "none within X";
"not checked (capped)" stays the fallback. Design reviewed cold by Fable first (`claude/query-design-2026-12-08.md`).
- **Branch:** `consolidation-query` rebased onto main `8d77d6c` (Tidy 1a) as `consolidation-query-2` (a new branch,
  not a force-push); only stamp and log conflicts. Tidy 1a's same-name rule and the query's sample rule both stand in
  `fromSources`.
- **The fetcher** (`get_data`, `nearDetail`): a wide answer at its limit (or `may_be_more`) that leaves the run's checks
  with nothing (no kept feature within the shortest reach of the checks reading the layer; for a class layer, nothing
  touching the site) is asked again over the site's box grown by each rung of `CLOSE_IN_KM` smaller than the reach (2 km,
  then 100 m: the ladder's), largest first, stopping at the first answer that isn't at its limit. It reports
  `complete_within_km`. Same merge as fault 63 (publisher key, else name and touching shape). At most two more calls,
  only for capped layers (7 of 373 checks in the last gate). The analyst's own `get_data` never does it (`close_in` is
  run-only).
- **The query owns the reading** (`js/query.js`): `completeWithinKm` (the nearer of the sampled primaries, null if any
  wasn't whole), `sampledWhy` with it, `layerReadResult` for the sources list (the second decider Fable found in
  `checkedFrom`, moved).
- **What a check says (Rob's two answers, 8 Dec ~08:15):** whole out to the check's own reach (a shared layer
  fetched further) is a plain "none found"; whole only nearer stays **not checked (capped)**, its words now "none
  within 100 m, where Tobler asked again and got everything; beyond that X sent only part of what it holds (its first
  500)", with `none_within_km`. So must topics, page one, the gap list, briefing, data pack and MCP don't change: a
  real "none within K (of R)" waits for the statement step. A class check whose close-in answer was whole no longer says
  "on the site: not clear". **None cases only** in this step: a capped layer that already gave a check something isn't
  asked again, so found counts don't move here (Rob: their own gated step).
- **Words (consultant review, `09b7931`):** "not checked: none within 100 m (complete data); from 100 m to 500 m
  <layer> sent only part of what it holds (its first 500), so that band isn't a clear none". The reviewer would like a
  "partly checked (to 100 m)" state that stays in the gaps list: for Rob, with the statement step.
- **Gate** `gate-2026-12-08-closein-step4` against `…-closein-base`: 61 of 61, no regressions, 392 of 397 checks
  identical (two Overpass error timings; three OpenStreetMap-copy "nearest" picks among on-site streams, counts
  identical, code not touched). R6 surface water: asked again at 100 m, 500 came back again, still "not clear".
  Replays: Adelaide 40 of 40, Otterlo 38 of 38 identical; Nieuwkoop not comparable (different anchor each run).
- **Fixed with it (Fable):** the share link dropped `on_site_unclear`, `partial` and `only_partial` (step 2's "on the
  site: not clear" read "none on the site" in a shared report); kept now, with `none_within_km`.
- **Tests:** `query.test.mjs` (6), `data.test.mjs` (2: the rungs against a fake atlas, a failed or capped close-in,
  no re-ask when something's in reach, a missed close-in feature counted once), I12 (the distance said by the fetcher,
  read only by `js/query.js`).
- **Approximated:** whether to re-ask is judged on the wide fetch's simplified shapes (it can ask when it needn't;
  never decides an answer); keyless features across two rungs match by name and touching shape, so two simplifications
  that don't touch could double-count (tested only for the touching case); the OSM copy, brought-in layers and place
  candidates aren't asked again; the report's method line doesn't list sampled layers yet.

## 8 Dec 2026 (~00:30): the query, steps 1 to 3 (merged to main ~08:40 with step 4, on Rob's go)
The consolidation's first noun. Design reviewed cold by Fable before building (Rob's choice, 7 Dec); its review changed
the design (below). Built on `consolidation-query`: main `5630ccc` plus the capped fix from `identity-counting`
(`a17e661`, cherry-picked as `22ddf13`).
- **Step 1 (`0e0ac99`), no answer change:** `js/query.js` turns what a fetcher said into one word (`complete`,
  `capped`, `partial`, `failed`) with its reason and limit; `fetchLayers` writes it into every layer answer once
  (`withCompleteness`); a sampled source line carries `completeness`, kept by the share link; `get_data` returns its
  `fetch_limit`. I12 test: every `layerAnswers.set` goes through `withCompleteness`; the vocabulary lives only in
  `js/query.js`.
- **Step 2, changes answers:** a sample is never a none (fault 77). In `fromSources` and `classesFrom`, a check whose
  state would be "none" while any primary answer was capped or partly read is **not checked**, reason `capped`, saying
  the service sent back only part of what it holds (its first N) and none of it is within reach. Chosen over a
  qualified "none among the first N" because the state feeds the summary, headline, briefing and MCP, and a qualifier
  would be lost in one of them (lesson 8); a close-in refetch (near first, then widen) should later turn many of these
  into an honest "none within 2 km". Fable's review found what had to follow:
  - **The OpenStreetMap copy capped every kind at once** (one `capped` for the read). Now per group: `capped_kinds`
    from `js/osmsnapshot.js`; one dense group (buildings) no longer makes every OSM kind a sample. Overpass caps the
    whole query (quadtile order), so all its kinds stay capped together when it hits `MAX_ELEMENTS`.
  - **The sources list said "none in dataset" / "none found"** for a capped layer with nothing in reach: now
    "not checked", with why, so the card's sources and gap list agree with the check (invariant 4).
  - **Class checks** with classes nearby but none on the site, from a sample, say "on the site: not clear (only a
    sample came back)" instead of "none on the site".
  - **The offer** doesn't search the atlas for another layer when a check's source answered with a sample.
  - Inside checks were already covered (the rule keys on the state "none", so an adjacent-only sample counts).
- **Not done yet (from the review):** near-first fetching; a nearest from a capped query only where a close-in query
  backs it; the report's method listing sampled layers; brought-in layers and place candidates through
  `completenessOf`; maritime boundaries (`js/boundaries.js` asks for 50 and doesn't read `may_be_more`; few lines
  exist, low risk); a layer fetched once at the furthest reach of its checks makes a shorter check inherit its cap
  (safe direction, more "not checked" than needed); `partial` means two things (a query read in part, and a source
  that covers part of its subject, `source.partial`): different fields, worth a rename when the statement lands.
- **Step 3 (`b7105c0`), fault 78:** the gap list reads "not checked" from the tools' record, never from the model's
  wording; an analyst line naming such a dataset and saying something else stays, so a contradiction shows.
- Tests: `test/query.test.mjs` (13), `test/gaps.test.mjs`, I12 in `invariants.test.mjs`; root `npm test` passes.
- **Gates, compared check by check from each run's `record.tobler_run.checks`:** base `gate-2026-12-08-query-base`
  (on `22ddf13`): 60 of 60 must facts with a check surfaced (its one "regression" was against the Tidy chat's 1a run,
  whose checks this branch hasn't got). Step 1: 371 of 373 identical, the two differences R19's flood checks timing out
  at the Environment Agency. Steps 2 and 3 (`gate-2026-12-08-query-step3`): 60 of 60, no regressions, 371 of 373
  identical; R1's flood zones were SEPA not answering (R1 and R19 re-run alone: identical to the base). **One real
  change: R6 (Scoop Hill) surface water flooding**, SEPA's layer capped: "none on the site; nearby: medium likelihood
  at 30 m" becomes "on the site: not clear (only a sample came back); nearby: …". 7 of 373 checks had a sampled
  source; fault 77's own route didn't occur in the UK set.
- **Live replays on main and the branch** (try-requests, Nieuwkoop, Adelaide Town Hall, Otterlo by coordinates):
  38 of 38, 35 of 35 and 38 of 38 checks identical.
- Browser checks on `39ea310`: `browser-cards` 14/14, `browser-fixtures` 47/47, `browser-run-card` and
  `browser-osmcopy` pass. Not run: `web/`, `worker/`, MCP engine tests (need `tobler-skills` at `worker/private`), the
  phone. Waits for Rob's look before main.

## 8 Dec 2026: QGIS connection files in the data pack (enhancement of 2 Dec; Rob's go, 08:01)
- **What:** the pack gains up to three files, `qgis-connections-arcgis.xml`, `-wfs.xml` and `-osm.xml`, which QGIS
  loads from the Browser panel (right-click the type > Load Connections…). Every public service the run read becomes a
  server connection, for browsing it and QC'ing the run against it. Built by `js/qgisconnections.js` from the pack's
  `sources.csv` rows; `js/datapack.js` only adds the files and a README section.
- **The format** isn't documented; it's what QGIS's own Save/Load Connections reads (`qgsmanageconnectionsdialog.cpp`,
  read in 3.34, 3.40 and master). QGIS checks the root tag against the type being loaded, so one file per type. ArcGIS
  uses `qgsARCGISFEATURESERVERConnections`: master renamed it `qgsArcgisConnections` but still accepts the old one, and
  3.34 and 3.40 accept only the old one. OGC API Features goes in the WFS file with `version="OGC_API_FEATURES"`. XYZ
  tiles give `zmin`/`zmax` (QGIS reads a missing one as 0).
- **Calls (Rob agreed):** one connection per service (an ArcGIS layer URL cut back to its FeatureServer or MapServer; a
  WFS URL without the OGC request parameters; an OGC API collection as its landing page). Only services with an atlas
  id; never credentials. Names start "Tobler · publisher · service" so they sit together in QGIS and are easy to delete.
  Services without a native CRS, left out of the `.qgs`, still get a connection (a connection needs no CRS). WMS not
  included (the pack keeps only each layer's feature endpoint). Files sit loose beside the `.qgs`.
- **OpenStreetMap (Rob):** Tobler's copy has no live service, so OSM is OpenStreetMap's public standard tiles as an XYZ
  connection: a picture of today's map, not the snapshot's features. The README says so, with the copy's date and the
  tile usage policy.
- **Tested:** `test/qgisconnections.test.mjs` (files read back the way QGIS loads them: root tag, then each child's
  name and url; one per service; unique names; no credentials; what's skipped and why), a case in `datapack.test.mjs`,
  `npm test`, and `browser-sheet` (desktop and phone: the downloaded zip holds the ArcGIS file with the right root) and
  `browser-fixtures`. **Not tested:** loading the files into a real QGIS (none in the workspace). Can't change an answer.

## 8 Dec 2026: tidy small items (A4 and group C)
One line per item, newest first.
- **"Themes" in the words people read; a "Maps by theme" heading (C12, Rob 8 Dec).** People now read "theme" where they
  read "topic": the report (the heading over the per-theme pages, "This theme's checks", "Other themes checked", the
  method and captions), the map series button, the guide, the map sheet's note, the offer's and the reach's reasons
  and the insufficient-evidence line. Field names, config, ids and the model's tool descriptions keep `topic`, so old
  records, links and prompts are untouched. Left for the main chat (the statement's ground): `noCheckLine` in
  `js/checks.js` ("7 topics have no standard check yet"), which the card and report show. The heading sits on the first
  theme page, not a page of its own; Rob's "Findings and Maps by Theme" became this, as "Findings and distances" already
  heads the lists after the summary.
- **Ten map colours (C11, Rob 8 Dec).** "At most eight" was Claude's first cut (24 Nov), not Rob's rule. On the gate's
  sites biodiversity and landscape meet on 6 of 8 and both are areas, so they couldn't be told apart; ground and soil
  shared ochre with land use. Landscape and visual is now a pale green `#70cca0`, ground and soil a dark brown
  `#643410`; the other shared pairs stay (they rarely meet). `test/data.test.mjs` keeps every pair of different colours
  at least ΔE 15 apart (OKLab ×100, normal vision), with three older close pairs named (blue/violet 10.5,
  ochre/yellow 11.2, teal/grey 14.7). Found on the way: heritage's magenta is ΔE 10.6 from the site's red; the site is
  kept apart by its dashed line and white casing, and the test now stops any other topic drifting towards red. The
  pale green is 1.9:1 on white, so its areas keep their outline and the legend its name. CLAUDE.md and the
  cartography skill updated.
- **A screen asked as something else is a different question (C17).** Before, any new screen on a place replaced the
  last one and was diffed against it, so asking for housing after a wind farm read every difference as a change and
  marked the wind farm run replaced. Now, when the asset differs (and it isn't the card's own re-run), the new run
  `follows` the earlier one ("a different question from R1: asked as wind farm then, housing now"), isn't compared,
  and both stay current; the reply, the report's note, the project summary line and the share link say so. The next
  run asked the same way is a rerun of the newest, as before. Measured answers unchanged; `ntrrun` test added.
- **Turn usage counts the screen (C15).** A turn's logged `usage` was the conversation's rounds only, so a run started
  from a button (no conversation call) logged 0 tokens and a typed one under-counted. Now `usage` is the conversation's
  plus the screen's rounds (`screen_model_round`), with `usage_parts` beside it when a screen ran. Re-assess still logs
  no tokens (it isn't a turn); noted, not changed. `browser-run-card` checks the sum.
- **Map · Report · Briefing on the map sheet (C13, fault 39).** The series already had it (4 Dec, `js/runbar.js`); the
  single sheet (`sheet.html`) now paints the same `paintViews` switch, no tab marked (it's neither), the briefing's
  place held until the run is read, then shown only if the run can brief. The sheet now loads `css/base.css` for the
  switch's look; on a phone its bar stays on one line (the sheet picker narrows). `browser-sheet` passes, desktop and phone.
- **`read` refuses a web page (C10, fault 22).** The status check was already there (`9d946a0`); what was left was a host
  that answers a missing file with a page and 200, which `read(..., "text")` would load as a skill. `js/ws/host.js` now
  refuses any `text/html` answer, so the skill is reported as not loaded, as a 404 is. Checked in the browser with a
  skill answered by a page: "Part of the analyst's method didn't load (developable area)", no errors.
- **No WebGL, a plain message (C9, fault 10).** Before, MapLibre threw while making the map and every later part of the
  page failed to start (a blank screen). Now `initMap` tests for WebGL first and catches the throw: a box where the map
  would be says the map can't be shown, why, and what to try; the rest of the page starts; the message box is off and
  says why. The conversation isn't kept working without a map: sending needs the drawing tool, and places are drawn and
  shown on the map, so a half-working Tobler would mislead. `scripts/browser-nowebgl.mjs` checks it, desktop and phone.
- **A plain "page not found" (C8, fault 31).** `404.html` at the root: a heading, one sentence and a link home (to
  `/tobler/` on GitHub Pages, which serves it by itself). tobler-web's `not_found_handling` goes from `none` (an empty
  404) to `404-page`; `/runs` and `/hosted` still answer from the Worker. No new cost.
- **The map rule is tested (C7, fault 23).** `test/workspace.test.mjs` fails if a file in `js/ws/` or `workspace.js`
  names MapLibre or Terra Draw (globals or vendored modules) outside `ws/map.js`, or reaches `W.draw` outside
  `ws/places.js`'s drawing functions (a named list in the test). The service panel's second MapLibre map stays allowed,
  as the Step 5 inventory says; it may not reach Terra Draw. Nothing in the page changed.
- **The 29 Nov OSM kinds, groups proposed to the atlas (A4).** `docs/atlas-requests.md`, 8 Dec: settlement, power
  station, cemetery, path and long-distance route (a new `paths` group), woodland (a new `woodland` group). Check lines
  wait for the atlas to say what it built.

## 7 Dec 2026 (~23:50): Scotland's water authorisations, three check lines on SEPA's register (tidy 1a)
Rob, 6 Dec 21:38: include the registrations (septic tanks too), points named by activity and never by address, no holder
field, counted by kind, distances to the band, a partial-source caveat, 1 km, Scotland only.
- **Three checks on one layer** (`b32daeca2c368112`, SEPA's granted authorisations, Water records: 114,727 on 7 Dec,
  1,020 activity values read from the live service): `water.abstractions` (abstractions, impoundments, irrigation,
  hydro: 3,904), `water.private-sewage` (septic tanks and private treatment systems, never anything saying "public":
  91,468), `water.other-authorisations` (everything else: public sewage and overflows, trade effluent, fish farms,
  run-off, culverts, crossings, bank works: 19,363). Split by a `name_filter` on `authorisation_activity`; every record
  lands in at least one; 8 name both an abstraction and private sewage and count in both. Each 1 km, not a must,
  `partial` (SEPA's records only), with a caveat: SEPA's point isn't always the intake or outlet, and activities under
  general binding rules aren't listed. England, Wales and NI have no layer: not checked there, never none found.
- **`name_missing`** (new layer field): what an empty name field shows ("Water authorisation (activity not stated)",
  3,983 records). Before, an empty name fell back to `pickName`, which happened to pick `category` but could have picked
  the description (an address).
- **A layer's records with different codes are never merged by name** (`fromSources`): SEPA names by activity, so
  every septic tank within 0.5 km was one "Sewage (Private) Primary". Merging across layers by name is unchanged (one
  site in two nations' layers).
- **Evidence keeps two points with one name at one distance apart by position** (`openRun` capture): two septic tanks on
  a site were one point on the map while the card said two. Points only; shapes keep the old key.
- **Caveats come only from checks that ran** (`checksView`): SEPA's caveat on an English site's not-checked lines would
  describe data never read. The contamination caveat still comes from landfill and radon.
- **Approximated:** the split is by words in free text (abstraction purposes such as "Agriculture (other than
  irrigation)" and "Industrial or Commercial: Process Water" checked against SEPA's own descriptions); new activity
  wording SEPA adds lands in "other". The 500-feature fetch limit is shared with the Waste and Industrial records until
  the atlas's server-side `where` (Found, tidy brief); a capped fetch is flagged (but see fault 77). Changes answers: gated.
- **The consolidation (entry below):** the two merge changes are the entity's ground; Rob's go to merge as they are
  (8 Dec), and the main chat moves them into `js/identity.js` with the entity.

## 7 Dec 2026 (~23:35): consolidation: queries, entities and statements (Rob)
Rob paused building (~23:15): the faults that change answers kept coming back as symptoms. An audit of main at
`bc5063e`, and a cold-eyes agent review of the same code with no history, found the same gap: the conceptual model had
no noun between "a layer" and "a check's answer". So seven places decide "same thing?" by different rules, six decide
"was that everything?", and the count and the evidence are de-duplicated separately and joined back by dataset title.
Both reports are in the claude.ai project (`claude/architecture-audit-2026-12-07.md`,
`claude/architecture-review-cold-eyes-2026-12-07.md`); the open faults sorted by owner are beside them.
- **Three nouns, each with one owner** (Rob agreed ~23:32): the query, the entity and the statement. Rob chose
  "entity" over "thing" (entity resolution, as in master data management), defined so it isn't read in the CAD sense.
  Written into `docs/conceptual-model.md` and `CLAUDE.md`. Invariant 12 (a query says whether it's complete, agreed
  ~22:54) and invariant 13 (one owner each for "on the site", reach and joins) written in, not yet tested.
- **Fault 77, found by the review and reproduced:** a capped answer with nothing kept within reach reads "none found
  within 5 km" (`fromFeatures` and `checkLine` never read `capped` for "none"), on main and on `identity-counting`.
  `get_data`'s close-in refetch runs only when the capped sample already holds something near, so it doesn't rescue
  it. Breaks invariant 4. The query's first job.
- **Fault 78:** `gaps.groupGaps` drops a code "not checked" line when the analyst's prose names the dataset.
- Also confirmed: `classifyLicence("licence not stated")` gives `stated` (fault 3, on classifying its own short text);
  report page one writes its own lines, dropping "+", partial and partly.
- Docs only; nothing a run reads changed. The identity and hosted-copies branches wait for the reworked route.

## 7 Dec 2026 (~16:00): four atlas hosted copies bound (NL NNN, peat, landscape policy; SA heritage)
The atlas's reply (`claude/hosted-copies-reply-2026-12-07.md`): four download-only sources are now hosted and answer
`fetch_features`. Bound through `scripts/draft-config/map.json` and the draft script (nl.json and au.json are its
output), with `atlas-records.json` regenerated from the atlas at 4051234 (only these four records changed).
- **NNN national** (`fc9f45c1e7d37e4e`) answers in the 11 provinces the gap covered; Zuid-Holland keeps its own layer.
  No names: a flag lists the layer's title. `dense`.
- **Peat** (BRO soil map, `1974a617115df3b0`) nationally, beside Zuid-Holland's peat-meadow layer. Only `soil_class`
  "Veengronden" and "Moerige gronden" are kept (filter), and each reads "Mapped as peat soil …" / "Mapped as soil with
  a thin peat layer …, soil map 1:50,000, surveyed partly 1960s to 1995": mapped as peat, not peat today. The draft
  script now carries a layer's `classes`, as the UK's peat layers have. Not marked `coarse` (1:50,000 is not the
  1:250,000 that rule is for); an edge sliver will count as on the site.
- **Landscape policy** (`69aaa1a9a875ff64`) nationally: the 35 former Nationale Landschappen.
- **SA heritage** (`d2a9190e12581225`) in South Australia, `heritage_1` State and Local only: Contributory items are
  parts of historic areas, not listed one by one (as WA leaves out a place's parts). `dense`. Easy to widen.
- Licences as the atlas records them (NNN and landscape now CC BY 4.0, replacing the 30 Nov pack reply's CC0).
- Side effect of the generator: with two layers on a check, line ids come from the record slug, so
  `nl.bio.national-sites.zuid-holland` is now `…zh-natuurnetwerk`, `nl.ground.peat.zuid-holland` `…zh-peat-meadows`.
  The gap that listed Zuid-Holland's unwired soil map has gone with it.
- Coverage: NL 30 of 39 checks have a layer (was 29), must-checks 7 of 10 (was 6); AU unchanged in totals (SA's line
  was a regional gap).
- **Approximation that can change an answer:** hosted answers are a sample from the nearby tiles, not the nearest
  features; the run already asks a near box first (`nearDetail`), but a wide reach in central Adelaide or dense NNN
  can still be `capped`, and the record says so.
- **Tested:** `npm test` (regions test now expects the national NNN in Gelderland, the peat filter, SA State and Local),
  the draft script's `--check`, `browser-checks-view`, the gate (see the push note), an NL and AU live replay.

## 7 Dec 2026 (~15:00): the OpenStreetMap copy in runs: a longer wait, edge caching (from the 7 Dec digest)
Cam's UK wind-farm screen timed out today; the 30 Nov to 6 Dec digest shows why the copy failed in the browser.
- **The 403s and "Failed to fetch" were all the github.io address** (365 failed reads, 6 visitors, 30 Nov to 4 Dec,
  none after the 4 Dec 23:48 redirect to tobler-web). asktobler.com: 280 reads answered, 39 timed out at 20 s (38 one
  visitor, Central Belt sites), 24 Safari "Load failed" (one visitor). The public Overpass servers were down on
  7 Dec (kumi and private.coffee: database not running; overpass-api.de: no connection), so the fallback added waiting,
  not answers. The redirect stays on workers.dev (Rob: his work network blocks asktobler.com as a new domain).
- **A run waits 45 s for the copy** (`RUN_COPY_WAIT_MS`, `js/ntrrun.js`; was the 20 s default). A dense Central Belt
  read at 15 km took 6.4 s on a fast server and the page's device decodes the features. The place search keeps 20 s.
- **After the copy fails, Overpass gets the quick wait** (15 s) even in a study (`osmAnswers` tells `query`
  `copyFailed`). Worst case for a study: 45 + 15 s, not 20 + 55 s plus a retry.
- **tobler-web keeps the copy's dated release files and the voice's versioned files at Cloudflare's edge for 30 days**
  (`IMMUTABLE`, `web/worker.js`; `cf: { cacheEverything, cacheTtl }`). Before, every range read went back to the
  bucket (`cf-cache-status: DYNAMIC`). Manifests (`osm/uk.json`) and anything with a query string aren't kept;
  `cf-cache-status` is passed on so a deploy can be checked. Files over 512 MB (Scotland's buildings, 649 MB) pass
  through uncached. No cost: edge cache is free on this plan.
- **Tested:** `npm test`, `web/` tests (new: what is kept, what isn't, the range still goes up, cf-cache-status passed
  on), `osmchecks` (new: `copyFailed`). Copy reads timed in Node from the workspace (UK sites 2 to 7 s; wind-farm
  reaches 4 to 6 s). **Not tested:** the gate, browser checks, a live deploy, whether a cached range read on a first
  miss is slower (Cloudflare may fetch the whole file first; check `cf-cache-status` and timings on asktobler.com and
  workers.dev after deploy).
- **Left for later:** the atlas splitting Scotland into smaller regions; a server-side query of the copy (DuckDB on
  the GeoParquet copies in the MCP container) if the digest still shows timeouts.

## 7 Dec 2026 (~13:05): Rob's "To decide" list, by cards

Two cards, four questions each. Also in the claude.ai project (`claude/plan-answered-2026-12.md`).
- **Layers with no name field: count per layer kind.** A network layer (NNN) says "part of the NNN network within X km,
  nearest Y", with no count; an item layer (Rijksmonumenten, Victoria's priority sites) counts each feature. The 500 m
  merge by title goes (it made Zuid-Beijerland's 67 parcels "8 NNN", and can lump separate monuments). NL and AU
  counts only; to be built in the main chat, by live replays.
- **NL Natura 2000, as the independent review proposed:** Tobler's default reach for direct effects on `bio.sac` and
  `bio.spa`; a new NL nitrogen check that answers "needs an AERIUS calculation", never "none"; sites to 25 km
  listed as labelled context (AERIUS's calculation limit, not a search distance). Changes NL answers; no NL gate, so
  live replays.
- **No `regime` on practice rows until a row needs one** (Rob's "don't make it so complicated it can't scale").
- **Host copies of the four download-only sources** (national NNN, BRO soil map, Provinciaal Landschapsbeleid, SA
  heritage): request in `docs/atlas-requests.md`; licence per file first; spend asked first.
- **Testers:** a small, closed call (3 to 5, keys by hand) after a robustness pass: fewer unanswered checks (fault 16,
  gated), plain messages when a daily or spend cap is hit, a per-tester view in the digest. Keys stay in MCP
  addresses until B7.
- **Order:** card 1's NL and AU changes first, then "show it" with the robustness pass; "ask any atlas dataset"
  design after.

## 7 Dec 2026 (~10:00): configuration step (c), the read-only screen view per country

Rob, 09:26: plan agreed; link it from help, not from the workspace yet; UK per-nation coverage fine; Tasmania's held
licence needs nothing special.
- **The page:** `help/checks.html?country=uk|nl|au` (asktobler.com/help/checks.html), linked from `help/flags.html`.
  For each country: the draft banner (NL, AU) or the UK's gate note; the coverage figure for the whole country or one
  nation, province or state (a picker); each check by topic with its must, search distance and where it comes from,
  the layers that answer it (coverage, publisher, licence and its class, as of, filter, evidence read) and its gaps
  (kind, reason, who to ask); a filter for what isn't fully checked; then checks at sea, checks for a few places only,
  UK checks not run here, and candidates. Nothing on it is typed by hand.
- **One derivation, from the files a run reads** (`js/configview.js` `countryView`), not the drafts' stored
  `checks_here` and `coverage`: the UK file has neither, and one function treats the three countries alike.
  `test/configview.test.mjs` holds it to the NL and AU drafts' own counts, check by check and per region, so the
  two can't drift apart unseen.
- **Sea checks aren't counted, with lines or without.** The AU draft had counted marine protected areas (its own
  lines), against its own coverage note; NL's sea checks weren't. `scripts/draft-country-config.mjs` now lists a sea
  check with lines as `sea` (keeping its practice note: it still runs for a site at sea or near the coast). **AU's
  figure moves: 28 of 37 checks, 6 of 7 must-checks; 26 to 28 and 5 to 6 per state** (was 29 of 38, 7 of 8; 27 to 29
  and 6 to 7). NL unchanged. Counting only: the catalogue, practice and regions a run reads are identical (compared
  with the file hashes left out); the screen config version moves because it hashes each file whole.
- **UK figures, new:** 44 of 48 land checks have a layer somewhere in the UK, 10 of 10 must-checks. Per nation:
  England 37 of 48, Scotland 37 of 46, Wales 36 of 47, Northern Ireland 30 of 46 (must 8 of 10). A count of what has
  a layer, like the drafts'; the UK's must-checks here are the 10 on land (the gate's 11 include marine). The four
  councils' own records are listed apart ("only in some places"), not counted.
- **Wording calls:** check labels stay the UK's, with the layer's own title shown; distances read "Tobler's default,
  taken from UK practice" with "Dutch (Australian) source: not looked yet"; a non-commercial or Esri layer says it's
  left out of screens unless switched on; an unstated licence says so.
- **Tested:** root `npm test` (with `configview.test.mjs`, 10, and `countryconfig.test.mjs` updated for the sea
  rule), `web/` (the page is in `dist`), `worker/` (24); new `browser-checks-view` 40/40 (three countries, desktop
  and phone: figure, banner, a region, the gaps filter, an opened check, no console errors, the flags link);
  `browser-loading` 24/24, `browser-fixtures` 47/47. No gate: nothing a run reads changed. Not tested: the live page
  after deploy on a real phone.

## 7 Dec 2026 (~09:00): configuration step (b2), NL province and AU state outlines; province and state layers

Rob, 06:16: outlines next; 07:41: "Yes, run it", and WA's two registers as read (the Aboriginal heritage register and
the one under DataWA's terms stay as they are; the State Heritage Register is wired).
- **Outlines** (`data/ref/nl-areas.json`, `au-areas.json`), both CC BY 4.0, built by `scripts/build-region-areas.mjs`
  in the new by-hand Action "Build region outlines" (build chats can't reach PDOK or the ABS):
  - NL: CBS Gebiedsindelingen, Provincie gegeneraliseerd 2026 (PDOK OGC API), 12 provinces, 129 kB.
  - AU: ABS ASGS Edition 3 (2021) STE_GEN, 8 states and territories plus Other Territories, 2.0 MB (islands under
    5 km² left out; NL keeps the UK's 0.5 km²).
  - Simplified to within 100 m like `uk-areas.json`. Served in WGS 84 by PDOK and the ABS from ETRS89 and GDA2020
    (under 2 m), well inside the 100 m slack, so nothing picks a datum transformation (invariant 1).
- **Matching** (`js/ukareas.js`): `regionsNear` merges every region file whose window the site's reach meets (each
  loaded only then) into the one `site.areas` the checks already read, so `in` works for provinces and states as for
  UK nations and councils. A site on land in NL or AU always takes its nearest province or state (`about.nearest_on_land`);
  the UK keeps its 5 km. The developable area's protection distances still read UK nations only. A name is in one
  file only (`test/regions.test.mjs`).
- **The nine `waits_on_outlines` gaps are now layers** (20 records, all read live: atlas-probe 47773964897; fields
  from that read, in `evidence.json` via the new `read-probe-log.mjs`), each limited by `in`, with a gap line for the
  rest of the country (`not_in` in `map.json`). The gap kind `waits_on_outlines` is gone.
  - NL: Zuid-Holland's NNN, archaeology (high value), quiet areas and peat meadows; Zeeland's and Noord-Holland's
    former landfills. Zuid-Holland's BRO soil map is listed under the national soil map gap, not wired: its peat
    classes weren't in the read, so no filter is guessed.
  - AU: NSW and Queensland licence registers; heritage registers of NSW, Victoria, Queensland, WA (parts of a place
    left out by filter, so a place counts once) and Tasmania; Victoria's Heritage Inventory; NSW's and Victoria's
    contaminated land registers (Victoria's points and areas counted once by notice number). Heritage layers `dense`.
  - Held: **Tasmania's EPA regulated sites**, new gap kind `licence_unconfirmed` (licence not stated; commercial use
    needs a Land Tasmania agreement). Fields the atlas's terms say can name a person are never kept.
- **Licences: the drafts now read the atlas's `vocab/licence_overrides.yaml`** (`extract-atlas-records.py`), which step
  (b) missed. The nine AU national records classed "stated" (CAPAD, marine parks, GBRMP, the heritage lists, World
  Heritage) carry the publisher-stated CC BY 3.0 or 4.0 the atlas already serves, and so do four state records (NSW
  licences, Queensland and Tasmania heritage, WA's register on Rob's 5 Dec decision). This is the atlas's own record,
  not Tobler upgrading a licence; no answer changes ("stated" was never left out). The 7 Dec atlas request 1 is
  answered by it.
- **Coverage, per province or state** (`coverage.by_region`): NL 24 of 39 checks and 4 of 10 must in most provinces,
  25 in Zeeland and Noord-Holland, 28 and 6 of 10 in Zuid-Holland; AU 27 of 38 and 6 of 8 in most states, 28 in NSW, 29
  and 7 of 8 in Victoria. Country-wide (a layer anywhere): NL 29 of 39, 6 of 10; AU 29 of 38, 7 of 8. Not evaluated.
- **Found by the live replay and fixed:** a gap's words said "Victoria's Heritage Inventory answers there"; read at
  Goulburn the model took it as applying in NSW. Gap words now speak only of the site's own region, and a line
  covering several regions shows the country in its brackets.
- **Tested:** root `npm test` (new `regions.test.mjs`: UK areas identical to the old function on 15 sites at four
  reaches), `worker/` (24), `web/`, `mcp/test/engine.test.mjs`; `browser-loading` 24/24, `browser-fixtures` 47/47,
  `browser-run-card`, `browser-web` 33/33 against `wrangler dev`. Gates `gate-outlines-1` (`ba5bedc`) and
  `gate-outlines-2` (`1773d75`) against `gate-outlines-base` (`1cf3174`): top lines unchanged (60 of 60 with a check,
  93 must facts, no regressions), and 373 of 373 UK check results identical in reach, must, sources, state, count,
  nearest and reason; the screen config version moves (`10.1.2-7335d738` to `10.1.2-0cd65a9f`). Live replays
  (try-requests 47779535116 on main plus a print-only line, 47779552351 on the branch), 20 ha solar unless said:
  - Zuid-Beijerland (Zuid-Holland): not checked 15 → 12 of 39. NNN crosses the site edge (about 4%); three
    high-value archaeology areas (nearest 2.7 km, with the national gap kept, so "partly"); a quiet area 1.9 km;
    peat meadows none on site, partly (the national soil map gap).
  - Barneveld (Gelderland, no provincial layers): 15 of 38 not checked, as before; scheduled monuments now say
    "not published as data" alone (the Zuid-Holland gap no longer shows there).
  - Goulburn (NSW): 13 → 10 of 36. Two state heritage places 1.4 and 1.6 km; licences and contaminated land answer
    (none in reach).
  - Ballarat (VIC): 12 → 9 of 36. 135 inventory sites within 5 km, a historic gold mining site crossing about 2% of the
    site's edge; nine heritage places, nearest 240 m; contaminated land none in reach.
  - Bullsbrook (WA, 100 ha): 13 → 12 of 36. WA's register answers (none within 2 km).
- **Found, not changed:** the place label "Ashmore and Cartier Is." for Goulburn and Ballarat (main as well; from the
  towns layer, not this change). The NNN and other layers with no name field: features with the same title within
  500 m are merged when counted, so "8 within 5 km" at Zuid-Beijerland was 67 parcels (as Rijksmonumenten already
  do). Both for Rob.

## 7 Dec 2026 (~08:00): configuration step (b), machine-made NL and AU drafts

Rob, 06:10: plan first; 06:16 (cards): draft first and outlines next; RVO in place of the EEA for the Netherlands; `au`
into the OSM copy's markets; new country-only checks listed as candidates, not run.
- **`catalogue/config/nl.json` and `au.json`, status draft, version 0.1,** written by
  `scripts/draft-country-config.mjs` from `scripts/draft-config/`. Edit `map.json` and rerun; `npm test` fails if the
  files aren't what the script makes. Inputs:
  - `atlas-records.json`: the atlas's seed records read by `extract-atlas-records.py`, with ids worked out by the
    atlas's own rule (all 68 ids the atlas chat quoted on 5 Dec came out the same), at atlas `ab98622`.
  - `map.json`: the one hand-made input (which record answers which check, and the gaps), from the atlas chat's table
    of 5 Dec and the 30 Nov pack replies.
  - `evidence.json`: live reads of every layer bound (atlas-probe runs 47762945251 and 47767258308): fields and the
    values seen for each filter and class field. Two of the table's guesses changed on reading: RVO's `beschermin`
    is HR, VR or VR+HR, and GA's waste facilities hold drop-off shops beside landfills.
- **Every line says where it came from:** a layer's `drafted_from` (pack, atlas slug, table, licence class) and
  `evidence`; `approved: null`. Bindings keyed by where the data is (`countries` on the outlines Tobler already has;
  the record's box at sea, the existing rule).
- **No Dutch or Australian figure.** `practice` is empty, so every reach and must is Tobler's default; `practice_notes`
  says so per check (taken from UK practice where the default's why says so). `touched_by` marks the rows the open
  calls would change: `nitrogen` (bio.sac, bio.spa) and `regime`.
- **Gaps say their kind:** not looked yet, no source found (`not_published` where it isn't data at all), waits on
  region outlines, a download only, or a source that measures something else (NL flood depth, the BRP crop parcels).
  Province and state layers wait on outlines, never a box (invariant 2). New checks (nitrogen, flood depth and
  defences, native title, bushfire, threatened species, EPBC referrals…) are listed as `candidates`, `runs: false`.
- **Coverage, counted by the script:** NL 24 of 39 checks that apply on land have a layer, 4 of 10 must-checks; AU 27
  of 38, 6 of 8 (two partly: state registers missing beside the national ones). Sea checks not counted.
- **What else changed:**
  - `checks.json`: 21 checks widened to NL and/or AU. Each country joins `applies.countries`, and its box joins
    `where_any` behind the UK's (the same test for any site the UK box let in). `ground.council-records` gains
    `in_for: ["United Kingdom"]`, so its four UK councils still limit UK sites only (`js/checks.js`). `bound_in` gains
    `nl`, `au`; `CONFIG_PARTS` too.
  - `eu.json`: the EEA's Natura 2000 and CDDA lines skip the Netherlands (they time out from cloud machines).
  - `uk.json`: the UK radon grid gains `countries: ["United Kingdom"]`. It had only a box, and once radon was
    widened it answered for Dutch and Australian sites (the first branch replay showed it). No UK answer changes. A
    test now checks no other country's layer answers for an NL or AU site, and the script refuses to widen past one.
  - `js/layerfilter.js`: a filter may be `contains` (design D), shared by the check's count and the fetch.
    `fetchFilter` keeps what any one filter keeps when they include `contains`; a values-only union kept nothing, and
    the first live NL run said no Natura 2000 site within 10 km of the Haringvliet (fixed and tested before merging).
  - `js/config.js`: `au` in `osmSnapshotMarkets`. Every kind the checks use sits in a group every AU region had at
    spec v1, so the states still on v1 until 8 Dec hold them.
- **Not changed:** UK practice, `catalogue/assets.json` (the wind extensions), offshore matching to a country's
  waters, fallback bindings (rule 7), the EEA lines for other EU countries.
- **Licences kept as the atlas gives them:** nine AU layers class "stated" (copyright lines in the seed), not open;
  asked of the atlas (`docs/atlas-requests.md`, 7 Dec).
- **Tested:** root `npm test`, `worker/` (24), `web/`, `mcp/test/engine.test.mjs`; `browser-loading` 24/24,
  `browser-fixtures` 47/47, `browser-run-card`, `browser-web` 33/33 against `wrangler dev` (it serves `nl.json` and
  `au.json`). Gate on `9e8dfe4` (`gate-nl-au-base`), on the branch's first commit (`gate-nl-au-1`) and its last
  (`gate-nl-au-2`, `0a24ca1`): the same top lines (60 of 60 with a check; 93 must facts; no regressions), and 373 of
  373 UK check results identical in reach, must, sources, state, count, nearest and reason; only the screen config
  version moves (`10.1.2-65a4327e` to `10.1.2-7335d738`). Live replays (try-requests) of a 20 ha solar site 1 km NE of
  Zuid-Beijerland and a 100 ha one 2 km NE of Bullsbrook, on main and the branch:
  - **Zuid-Beijerland:** before, 3 of 19 checks unanswered: the EEA's SAC, SPA and CDDA services answered 503, so
    biodiversity was "insufficient evidence". After, 15 of 39 unanswered (the NL gaps, 6 of them must), but the
    Haringvliet is found 1.8 km away as SAC and SPA (with Hollands Diep and Krammer-Volkerak), and three
    Rijksmonumenten within 2 km.
  - **Bullsbrook:** before, 1 of 17 unanswered (CAPAD's must-check had no source). After, 13 of 36 unanswered, but
    CAPAD finds a protected area crossing the site and Walyunga National Park 4.8 km away; the national heritage
    lists answer, the state registers are a gap.
  - Overpass was down in both before-runs; the OSM copy answered for both NL runs and the AU after-run.

## 7 Dec 2026 (~00:30): configuration switch-over, `catalogue/config/` is the source (no answer change)

Rob, 22:40: go, with Tidy paused; 23:05 (cards): move `checks.json` to a frozen test copy, and the renames as described.
- **`catalogue/config/` is edited by hand from now on.** The last `catalogue/checks.json` (version 9) is
  `test/fixtures/checks-before-switch-over.json`, never edited. `scripts/build-config.mjs` became the one-off
  `scripts/switch-over-config.mjs`, which made the files from it; `stamp.mjs` no longer generates anything.
- **Renames (design D):** a check's `reach_km`, `must` and `reach_why` are `default: { reach_km, must, why }`
  (Tobler's default); a layer's `name_field`, `code_field`, `class_field` and `keep_fields` are `fields: { name, code,
  class, keep }`; every layer has `role`: `primary`, or `supplementary` for the two marked so (no fallback exists yet,
  so none is called that). A gap keeps its lines as they were (no role; `supplementary` kept where it was).
- **No line numbers.** A check's lines are read in its `bound_in` order, each file's layers then its gaps. This gives
  today's order exactly (the one check with world before UK, `material.main-roads`, says so in its `bound_in`); the
  converter refuses to write files that wouldn't.
- **Code is unchanged:** `js/countryconfig.js` puts the files back into the old shape in memory, and refuses what
  doesn't fit (a `bound_in` file with no lines, lines in a file not in `bound_in`, an unknown field or role, a pending
  layer, two lines with one id, a region in two files, practice for a non-check). Tests read the catalogue the same way
  (`test/catalogue.mjs`); `scripts/build-uk-areas.mjs` too.
- **Versions:** each file has a `version` label, starting at "1", plus a `hash` the run records next to it (`config`
  in the record), so an edit without a new label still shows. The catalogue is version "10"; the screen config
  `10.1.2-65a4327e` (from `9.1.2-23c255ce`: the version, key order and practice's source text, no answer).
- **Proof:** the committed files put back together equal the frozen copy (key order aside); a permanent test converts
  the frozen copy and puts it back exactly.
- **Not changed:** `catalogue/assets.json` (its `about` still names `catalogue/checks.json`; Rob asked for the file to
  be left alone), `docs/decisions.md` history, `docs/atlas-requests.md`.
- **Tidy:** rules updated in `CLAUDE.md`, the plan and `claude/tidy-brief.md`. Item 1a's check lines, if not yet
  pushed, go into `catalogue/config/uk.json` (bindings) in the new shape.
- **Tested:** root `npm test`, `worker/` (24), `web/`, `mcp/test/engine.test.mjs`; `browser-fixtures` 47/47,
  `browser-run-card`, `browser-loading`, `browser-sheet`, `browser-web` 33/33 against `wrangler dev` (it serves
  `catalogue/config/*`; `catalogue/checks.json` now 404s). Gate on main `5fe06b9` (`gate-switch-over-base`) and on the
  branch (`gate-switch-over-1`): the same top lines (60 of 60 with a check; 93 must facts; no regressions). Of 373 check
  results, every reach and every plan is the same; 364 differ only in practice's reworded source text in
  `reach_steps`; R6's aerodromes and wind turbines were not checked in the branch run because public Overpass failed
  (same plan and reach; fault 16); R17's water bodies tie at 0 m and the run named the other as nearest; R17's three
  live-Overpass checks failed in both runs with different wording.

## 6 Dec 2026 (~22:15): tidy, Found: home addresses in the evidence (branch `tidy/found-evidence-filter`, gated)

Found while starting 1a. `air.permitted-sites` fetched SEPA's whole "Granted authorisations" layer and dropped the
Water records only when counting; by then the run had put every fetched feature into its evidence, so septic tank
registrations named by home address were on the map, in the record and in stored runs (fixtures: 12 at Learielaw, 10
at Granary, 50 at Scoop Hill). Fixed in the fetch stage, with the main chat's go (21:48): `get_data` takes a run-only
`filter` (as `fields` and `name_field` are) and drops features that fail it before they become candidates; a check
layer is fetched once per atlas id **and name field** (`keyOf`), with the union of its sources' filters when they all
filter on one field (`fetchFilter`), and its answer comes from that fetch's own features (`collect`), not from every
feature with the same dataset title. So two checks can read one layer by different names (1a needs this), and
JNCC's three designation filters still share one fetch. Not fixed: the shared 500-feature limit, which can still fill
with water records before the filter (an atlas request for a server-side `where`, `docs/atlas-requests.md`). Evidence
shrinks wherever a layer held records no check wanted; counts shouldn't move.

## 6 Dec 2026 (~23:30): configuration step 1b, practice applied at run time (no UK answer change)

Rob, 22:40: go, as recommended (design B; `claude/configuration-design.md` in the claude.ai project).
- **Reach is resolved in order B** in `js/reach.js` `resolveReaches`: Tobler's default (the check's), the site's
  country practice (sets it and may shorten it), the asset (only extends), the person, a skill. Each check result gains
  `reach_steps`: every step that spoke, `{ from, km }` with countries and source for practice, why and source for the
  asset, what was said for the person. A site across a border takes the further practice reach, naming every country.
  A practice row can also say a check doesn't look at a scale (null), as a check can.
- **Practice is keyed by where the site is** (`describe.countries`; `uk.json` now says `country: "United Kingdom"`);
  bindings stay keyed by where the data is. A Dutch site reaching a UK layer takes no UK practice (a test).
- **Must comes from practice too**, where a country records one (any country's must makes it one, as the further
  reach). UK rows equal today's, so nothing changed.
- **`reach_from` is "practice"** on UK checks where practice set the number (Rob, 22:39: option a). The data pack's
  lineage sentence says "UK practice" in place of "the check's default"; its checks table keeps the coded value
  ("practice"). Practice's why is the check's `why_reach`, so it isn't repeated as `reach_note`. The card, report,
  briefing, plan card and MCP don't show who set a reach (as before); the read-only view (step c) is where practice
  will show properly.
- **The run gains `config`**: `[{ country, name?, version, status, for }]`, one per file the run used: its country's
  practice and the file of every layer it planned (`country` is the file's name: uk, world, eu, us). The report's
  method line names them ("configuration uk 9-bf9aefb1 (evaluated: practice, layers); world … (draft: layers)").
- **The screen config carries practice and which file each layer region is in,** so its version names the practice
  applied: `9.1.2-341668f0` became `9.1.2-23c255ce` with no answer change. A host built the older way (unit tests)
  has no files and gets Tobler's default, with the old version.
- **Survives to the far end (lesson 8):** `reach_steps` (without their long why) and `config` are in the share link's
  allow-list; checked through a link into `report.html` on desktop and phone.
- **Edge, no answer change today:** a site at sea has no country in `describe` (Rosebank: none), so it takes Tobler's
  default, not UK practice, and its `config` lists layers only. Equal today; once UK practice differs from the
  default, offshore UK sites need their waters matched to a country first.
- `catalogue/assets.json` untouched: the wind extensions with no `countries` stay as they are (moving them to UK
  practice changes NL and AU answers; Rob's call).
- **Tested:** root `npm test` (new `test/practice.test.mjs`, 12; two stage tests in `ntrrun.test.mjs`), `worker/`
  (24), `web/`, `mcp/test/engine.test.mjs`; `browser-fixtures` 47/47, `browser-run-card`, `browser-loading`,
  `browser-sheet`; a probe of `report.html` from a share link (desktop and phone). Gate on `eea4a50`
  (`gate-practice-base`) and on the branch (`gate-practice-1`): the same top lines (60 of 60 with a check; 93 must
  facts); 373 of 373 check results give the same answer, apart from the new fields and evidence ids; in two (R6,
  aerodromes and wind turbines, not checked in both) only the wording of public Overpass's failure differs. The
  model's flag counts vary run to run, as before. Rebased onto `bd7f83f` (Tidy's evidence filter) after the gate;
  all tests and the four browser checks rerun.

## 6 Dec 2026 (~22:10): configuration step 1, the catalogue split into check, practice and bindings (no answer change)

Rob, 21:47: go on the plan (design: `claude/configuration-design.md` A–D and G, in the claude.ai project).
- **`catalogue/checks.json` stays the source** until switch-over day, so Tidy chats add lines in today's format.
  `scripts/build-config.mjs` generates `catalogue/config/`: `checks.json` (the checks, global), `uk.json` (practice,
  bindings, gaps, regions), `world.json`, `eu.json` and `us.json` (bindings only). `scripts/stamp.mjs` runs it first,
  so there's no new step; `npm test` fails if the files are stale.
- **`loadCore` reads the split files** and `js/countryconfig.js` puts them back together. The result is byte-identical
  to `checks.json` (`test/countryconfig.test.mjs`), so the screen config version (`9.1.2-341668f0`) is unchanged: the
  page, the gate, try-requests and MCP all get the catalogue this way, and nothing downstream changed.
- **A fifth file, `us.json`** (Claude's call, 21:47): seven US sources had to go somewhere. Draft.
- **Where a source goes is where its data is:** `REGION_PART` in the generator lists each region by file; a new region
  stops the build with a one-line message rather than landing by guess. Pending sources (33, none with a layer) are
  the file's `gaps`, not bindings.
- **Kept as today, unlike design D, so the round trip stays exact:** field names and nesting (`name_field`,
  `reach_km`, `must`, `reach_why` on the check as Tobler's default), and each line's position (`order` on bindings
  and gaps, `bound_in` on the check where `sources` was). The renames (`fields`, `default`, `role`) come at
  switch-over, when nothing is compared byte for byte.
- **UK practice is written, not applied** (step 2 resolves reach in order B with `from`): 59 rows for the 62 checks
  that can apply in the UK, each with `why` from `reach_why` and `basis: null` (not classified; not guessed). A test
  keeps every row equal to the default it will replace, so applying it changes no UK answer. `assets.json` is
  untouched: moving the wind extensions to UK practice changes NL and AU answers, so it waits for Rob.
- **Status:** uk `evaluated` (by the gate, as a whole, not per binding); world, eu, us `draft`.
- **Tested:** root `npm test`, `worker/` (24), `web/`, `mcp/test/engine.test.mjs`; `browser-fixtures` 47/47,
  `browser-run-card`, `browser-loading` 24/24, `browser-web` 33/33 against `wrangler dev`; a probe showing the page
  (desktop and phone) fetches only `catalogue/config/*` and builds `9.1.2-341668f0`, as the baseline gate
  (`gate-tidy-a1-ask-checks`, on `074867d`) recorded. The gate on the branch: `gate-config-split-1`.

## 6 Dec 2026 (~21:30): tidy A1, checks for what isn't published as GIS (branch `tidy/a1-ask-checks`, gated)

Rob, 20:47: as checks, not a fixed "ask" list. Four new check lines (`catalogue/checks.json` version 9), all UK land,
none a must (a must that can never be run would hold its topic at "insufficient evidence" on every UK screen):
aerodrome and technical safeguarding, military low flying (both `inside`, read for the site), private water supplies
(1 km) and, for England and Wales, public rights of way (500 m local, 1 km regional). Each reports "not checked:
<why>; ask <body>". A source's new `ask` field names the body; `not_published: true` gives the new reason
`not_published` where nothing is published at all (low flying; private supplies in England and Wales). Where some
local copies exist (council safeguarding maps, rights of way) the reason stays `pending`, so the atlas offer can still
find a council's layer; Scotland's private supplies layer stays held (licence not stated, may hold addresses).
**Water authorisations (CAR) left out:** SEPA does publish them, in the same "Granted authorisations" layer
`air.permitted-sites` reads (114,727 Water records, CAR and EASR since 1 Nov 2025), filtered out there. A real check is
Rob's call (many records are private sewage registrations named by home address). The replay scorer maps the four
gap kinds to the new checks, so they score "not checked", not "no check". Reaches are first cuts.

## 6 Dec 2026 (~19:00): Rob's calls from the plan's waiting list (cards)

- **`SCREENS_CAP` 60 → 80** (Rob): seven keys at 10 a day is 70, plus room for Rob's own. `SPEND_CAP_USD` 6 is
  unchanged and stays the hard stop, so on a heavy day spend may bind before screens do. `mcp/wrangler.toml`, the
  fallback in `mcp/worker.js`, `mcp/README.md`.
- **The gate's 33 gaps:** worked, new OSM kinds first (settlements, paths, cemetery, power station, woodland), then a
  "not published as GIS; ask X" pattern for the unpublished ones. Gated; placed after the programme items.
- **The coast rule stays** (a sea check applies on land with the coast within its reach plus 1 km; Oracle at 2.9 km
  keeps its offshore layers).
- **A3 only** for the map sheet; A4 to the enhancements list.
- **The repo stays public; package H closed** (Rob: the github.io route from work is a red herring, and keep it open if
  that saves cost). It does: public repos get Actions minutes free, and tobler ran 335 workflow runs in the week to
  6 Dec (about 175 minutes for the latest 100), which with the WebKit check's macOS runner at 10x would pass a private
  repo's 2,000 free minutes a month. The skills, prompts, gate and logs are already private; the code is all rights
  reserved, source visible. GitHub Pages and its redirect stay as they are.
- **Bug track:** write the brief now (`claude/bug-track-brief.md`).
- **Point-only lochs make the developable net "at most"** when the developable area reopens.
- **To the enhancements list:** a ruler for arbitrary points, a grid in feet, imagery, the gate's coverage.
- **`coi-sw.js` stub:** ask Rob again in January before deleting.

## 6 Dec 2026 (~18:30): the model in classic GIS terms (a figure in docs/conceptual-model.md)

Rob, 17:55: a schematic that maps each part of the model to classic GIS operations, for him and the build chats now
and public later; a figure in the conceptual model; today's model and the target, with what isn't built dashed.
`docs/img/model-in-classic-gis.svg` (`cae6736`, topic band `3196355`), drawn by a script kept outside the repo.
Checked against the code at `68527b5`, not taken from the last chat's mapping:
- **Proximity draws no buffer.** `planChecks` grows the site's box by the reach to choose sources and fetch; each
  feature's geodesic distance to the edge is then measured. So "select by location within a distance, plus Near",
  with an amber note that no buffer polygon exists.
- **Value at the site is a sample over the site** (`elevationOver`: about 25 points, median, lowest, highest), so it
  reads as zonal statistics, not identify.
- **The layer is chosen by a spatial test too:** a source's `in` touched by the site grown by the reach.
- **Topics** (Rob, 18:16): a band between checks and flags, as a theme field; the framework above it dashed.
- **The gate's gap breakdown stays out of the figure** (results are private). It's in the claude.ai project,
  `claude/gate-gaps-by-topic-2026-12-06.md`.
- Four stale status lines in the conceptual model corrected: relations built (`js/relation.js`), units by country
  (`unitsFor`), severity replaced by relevance classes (`js/relevance.js`). Docs only; no gate.

## 6 Dec 2026 (~17:15): a help page on flags (asktobler.com/help/flags)

Rob, 16:48: understand the flag logic and write it up as a brief help page; public, describing today's logic, to be
updated after the flags think. `help/flags.html`, same style as `help/mcp.html`, which now links to it. It says what
the code does at `55e8a12`: checks first (found, none found, not checked; the eleven must-checks in
`catalogue/checks.json`); up to 12 flags (`FLAG_LIMIT`) chosen by the model, which writes what and concern only;
untraced flags go to the gaps; place words and the source note from code; the badge from the closest traced evidence
(`CLASSES`, `classifyEvidence` in `js/relevance.js`); the order (`compareFlags`); the headline (`headlineText`); no
verdict except "insufficient evidence" (`settleScreen`). Its "isn't right yet" list: the model's pick isn't forced
(measured 23 of 23, not enforced), background classes rarely flagged, fault 64, a several-kinds flag badged by its
nearest (fault 58 on the page). Display only; no gate.
- **~17:30, Rob: present checks as layer-based queries.** "Checks come first" now says a check is a spatial query
  against one published layer, chosen by where the site is (`sources` by region in `catalogue/checks.json`): 49 of 62
  are proximity queries (`count_by_band`), 6 class overlays (`classes`), 4 inside tests (`inside`), 3 values at the
  site (`value_at_site`). With `tobler-skills` attached (Rob's go), the page also paraphrases ntr-screening 4.4's
  flag rule (flag anything that might be a risk, concern or delay; one per distinct risk; when in doubt, flag and say
  the evidence is weak). Found while reading it: **the 12-flag limit is only a compactness line in
  `systemForScreen` (`src/prompts.mjs`), with no rule for what gives way on a busy site.** Input for the flags think.

## 6 Dec 2026 (~15:15): the wording batch from Rob's phone session (evidence ids in gaps; "and 1 other source")

Rob, 14:43: "anything else you can be getting on with". Both items are display only: the record keeps what it had,
so nothing the gate scores moves and no gate is due.

- **Gap lines without evidence ids.** The analyst cites evidence by id in its gap lines ("Permitted industrial sites
  (E25, E28) are about 1 km away", "Existing wind turbines (E104–E106)…", Area 10, `Ngt3W_KbxGbnMXqRzeAR7w`).
  `gapWords` in `js/gaps.js` drops a bracket that holds nothing but ids when a gap is shown: on the run card and in
  the report (`groupGaps`), in `getRun` (MCP and the page's conversation) and in the page's tool summary
  (`js/ws/host.js`). **Judgement call:** an id in running text or beside other words stays, because it could be a real
  name (the E45 is a European road); so "(E3; about 3%)" keeps its id. The prompt still asks for ids in flags, where
  code traces them; not asking for them in gaps would be a prompt change in `tobler-skills`, not made.
- **The other sources are named.** `sourceNote` in `js/relevance.js` said "and 1 other source". It now names them
  ("Source: OpenStreetMap: main roads (completeness varies; …); also OpenStreetMap: B roads."), up to three, then
  "also N other sources". A count row's joined datasets ("A; B") are split (outside brackets, since a title's own
  caveat can hold "; "), so the "1 other source" on Area 10's main roads, which was the same row's B roads, is now
  named; the lead's publisher is the first of a joined list, and left out when the title already carries it or its
  abbreviation (no more "(SEPA) (Scottish Environment Protection Agency (SEPA))"); a caveat bracket the lead shares
  (OpenStreetMap's) isn't repeated; items are split by ";" because titles hold commas.
- **Tested:** `npm test` (new cases in `test/gaps.test.mjs` and `test/relevance.test.mjs`); `mcp` tests; route-local
  in Chrome: `browser-run-card`, `browser-fixtures` 47/47, `browser-sheet`.
- **Grounding rerun `gc-2026-12-06-wording`** (R1, R5, R6; tools only; Opus 5.5 host; $1.84; at `45419fd`): 0
  invented; 2 "misread", both R6's one sentence "They sit 20–40 m off the south-east corner": the gaps between the
  file's parts are Tobler's (0.019–0.043 km, fault 67, read right); the corner is the host's own reading of the file,
  which the classifier can't see. Omitted must: 1 (R6's marine and coastal protected areas, Solway Firth, 10 km out).
  Against `gc-2026-12-05` on the same three: 0 and 0 invented, omitted on site 2 → 0. The other sources are named
  and no ids show in the gaps. It also showed **"Source: Source: …"** in what the host reads (`screenText` added a
  "Source:" to a note that already had one; there since 27 Nov): fixed in `mcp/replies.mjs`, with a test.
- **A real mismatch, fixed in MCP's "Nearest of each":** R6's analyst wrote a gap "Scheduled monument counts and
  nearest distances disagree", and the host passed the warning on. The check said "nearest Laverhay Cottage,
  enclosure 480m NNE of (on site)"; the flag's "Nearest of each" said Poldean at 10 m, because it took the nearest of
  the features the flag *cites*, and the on-site enclosure wasn't cited. `nearestOfEach` (`mcp/replies.mjs`) now lets
  a count line from a single source name the kind's nearest when it's closer; a count line joining sources (main
  roads; B roads) isn't used, since it can't say which kind its nearest is. Tests in `mcp/test/desk.test.mjs`. The
  page doesn't list "nearest of each" (fault 58), so it has no such line; the analyst's own gap line is its words.

## 6 Dec 2026 (~14:45): the map on for every key (Rob, 14:43); a map section on the help page

- **Rob's go (14:43): "switch the capability on for all keys".** `MAP_FOR_ALL = true` in `mcp/apps.mjs`. Every
  tester key is now offered the map on a host that declares MCP Apps (and served its page on any connection), as
  `rob`'s was.
- **Judgement call: Tobler's own check keys stay off it** (`MAP_OFF_KEYS`, tested equal to `desk.mjs`'s
  `CHECK_KEYS`: `deploy-check`, `grounding-check`). The deploy check asserts its key isn't offered the map, and the
  grounding check's host (the API's MCP connector, which keeps no session, so would be offered it) keeps reading what
  it read for `gc-2026-12-05`, so a rerun stays comparable. If Rob wants the grounding check to see what testers see,
  it's one line, then a rerun.
- **Help page:** a "The map" section (how to ask; marking a site, full screen on a phone, corners and Finish area with
  a mouse, dropping a file; Picture for the A3 sheet; figures from the written results, not the map) and a row under
  "If it doesn't work" ("try again" in ChatGPT; Details for Tobler → Copy details → hello@asktobler.com). It names
  Claude and ChatGPT without promising each surface, since claude.ai in Chrome and Claude Desktop aren't retried since
  `5d81fc1`.
- **Tested:** `npm test`; `mcp` tests (desk, apps with the new key cases, engine); the help page at desktop and phone
  width in Chrome (no sideways scroll). After the push: MCP deploy with its live client check; web deploy.
  **Not tested:** a tester key in a real host (Rob's next round of tries is on his own key, which behaves the same).

## 6 Dec 2026 (~12:30): ChatGPT shows the map; the map 1.4 hides earlier sites when drawing

- **Rob (12:25): the map loads in ChatGPT on the web** after "try again" (the any-address fix, `fd963de`). So
  ChatGPT works with the MCP Apps standard alone. His one problem there: **earlier sites on the desk showed on the
  drawing map, with no way to clear them.** Now a drawing map hides them by default, with **Show my other sites (N)**
  in the legend; a show map still shows them. Display only: nothing is deleted from the desk (a delete would be
  asked first). Tested in the stand-in.

## 6 Dec 2026 (~12:10): the map 1.3, Tobler's tool buttons, no tool on at the start; any page address answered

- **Rob (12:06), iPhone:** full-screen drawing works well once the map is in the right place, but Area was on at
  the start, so the map couldn't be panned or zoomed to the site. **Now no tool is on at the start**; the status names
  the suggested one ("Pan and zoom to your site, then press Area…"). His idea, taken: **the drawing tool's buttons
  from Tobler's page** (its SVG icons from `index.html`, ranging-pole red when on), with a short word under each since
  a phone shows no tooltips: Point, Area, Rectangle, File, and Picture and Full on the right.
- **ChatGPT web:** "Couldn't open Draw a site on a map", while ChatGPT's model said the map was open (the reply said it
  was sent and that the host can't see whether it shows; the model still claimed it). Most likely cause: ChatGPT's
  developer-mode connector keeps a snapshot of the tool list, whose page address (`map-<hash>.html`) changes with every
  page change, and the server answered only today's. **Now any `ui://tobler/map(-<12 hex>).html` gets today's page**,
  answered at the address asked (tested). Hosts that cache by address still get a new address for a new page. If it
  still fails, refreshing the connector in ChatGPT is the next try, then the page's size.
- Tests: `browser-mcp-map` (no tool on at the start on desktop and phone; Area on press; the rest as before); app
  tests (old addresses answered).

## 6 Dec 2026 (~11:50): the map 1.2, drawing in full screen on a phone; no openai/* fields

- **Rob (11:47): on a phone a thumb drag moved the page, not the pen;** and **ChatGPT in Chrome stopped showing the
  map** ("There was a problem displaying content").
- **Phone:** the Claude app's chat scrolls under a finger before the frame sees the move, so turning MapLibre's
  gestures off (1.1) couldn't help. Now choosing Area, Rectangle or Point on a touch device asks the host for **full
  screen** (no chat to scroll there) and goes back inline once the site is used or drawing is cancelled; the map
  also stops `touchmove` while drawing, for hosts that pass touches through. Tested in the stand-in (full screen asked,
  back inline after); a real finger is Rob's test.
- **ChatGPT:** the only ChatGPT-specific change since the map last worked there was `openai/widgetDomain` and
  `openai/widgetCSP` on the resource. Both removed; the resource now carries the MCP Apps standard's `ui` fields alone
  (tested). Their use (publishing in ChatGPT's directory, links out) waits until it's needed, and then gets tried
  in ChatGPT before it ships.
- `browser-mcp-map`: one show check now waits for tiles to fill (it failed once in three on timing).

## 6 Dec 2026 (~10:35–11:10): the map 1.1, freehand on a phone (Rob, 10:34)

- **Rob's phone session (10:10–10:19, his session log doc):** the whole flow worked in the Claude phone app (drawn
  site, plan, screen, briefing). "Drawing a polygon was a bit tricky but rectangle and point worked well." His idea:
  drag a thumb round the area, close on lift, with Clear.
- **Draw area is freehand where touch comes first** (the host's `deviceCapabilities.touch`, `platform: mobile`, or a
  coarse pointer): Terra Draw's freehand mode, `click-drag` (one press-drag-release), a point every 8 px. On release
  it closes; a loop that crosses itself is refused at once in words (the server's own test, `crossesItself`, run in
  the page too), and the person draws again. **With a mouse, Draw area stays corners**, now with **Finish area**
  (from three corners; Terra Draw's own Enter on its canvas), so the first corner needn't be hit. Either way, one
  button switches ("Freehand instead" / "Corners instead"). A freehand outline can be dragged as a whole before use,
  not edited point by point. Recorded as `origin.shape: "freehand"`.
- **While drawing, a one-finger drag is the pen:** MapLibre's cooperative gestures are off and the canvas has
  `touch-action: none`, so the page can't scroll away with the stroke (back on inline on a phone afterwards). Not
  provable here (Playwright drives a mouse); Rob's phone is the test.
- **An unnamed drawing is named after where the map opened** ("Oracle (drawn)", not "Area 10"; observation 10 in
  Rob's log). The name box shows only once there's a shape, which shortens the bar on a phone.
- Tests: `browser-mcp-map` 49 checks (new: Finish area at three corners; on a phone frame, freehand by one drag,
  saved as freehand and named after the place, a figure of eight refused in words, corners on request; the earlier
  rectangle and point now named "Linlithgow (drawn)" and "(2)"); `mcp` engine and app tests; `npm test`.

## 6 Dec 2026 (~09:30–10:15): the map refused in Claude, then fixed (`4cc17a6`, `5d81fc1`)

- Rob in Claude Desktop (09:25): "There was a problem displaying content from Asktobler MCP." The 1.0 resource set
  `_meta.ui.domain` to `https://asktobler.com` for ChatGPT, but the SDK says the field's format is each host's own
  (claude.ai's is `{hash}.claudemcpcontent.com`), so Claude very likely refused the page. Moved to ChatGPT's own field,
  `openai/widgetDomain`; `ui.domain` left out (tested).
- **~09:50, still refused in both (Rob, 09:44, new chats).** Next suspect, and the likelier one: the gating. The
  page (`resources/read`) and the page's app-only tool calls were served only on a connection whose session said
  "MCP Apps"; a host can fetch the resource or relay the page's calls on a connection of its own (no session, or one
  that declared nothing), and then got "Resource not found" / "Unknown tool". The spike served them to the key
  unconditionally, and worked. Now: **listing** is gated (`uiOffered`), **serving** isn't (`mapAllowed`: the resource,
  its read, and `tools/call` for the map's tools, through `rpc`'s new `callable`). If it still fails, the third suspect
  is the page's size (1.7 MB against the spike's 0.8 MB).
- **Confirmed (Rob, 10:12): the map works in the Claude phone app** after `5d81fc1` ("works well"). So the gating was
  the fault, and 1.7 MB is fine there. Claude Desktop and claude.ai in Chrome not yet retried.

## 6 Dec 2026 (~08:40–09:40): the MCP map's real build (parts 1 and 2); fault 66 merged

Rob's steer (08:45): close out MCP to a state fit to be public. Agreed build in the plan ("Next on B6", item 4).

- **Fault 66 merged (`9a0309f`)** after its gate, `gate-lca-class-names-66` in `tobler-skills`: 60 of 60 must facts
  with a check surfaced, 93 in all, no regressions against `gate-atlas-near-63b`. Labels only.
- **The official MCP Apps SDK, vendored (Rob, 08:31: a new dependency, agreed):** `@modelcontextprotocol/ext-apps`
  2.0.4 (licence MIT, moving to Apache 2.0; the spike note said Apache only), pinned, a devDependency.
  `js/vendor/mcp-view.js` is its `app-with-deps` build with Terra Draw 1.40.0 and the MapLibre adapter (the page's
  versions), one classic script (global `TV`), built alone by `node scripts/build-vendor.mjs mcp-view` so the other
  bundles stay byte for byte. 754 KB; the whole page is about 1.7 MB (MapLibre 0.8 MB of it), sent once per page
  hash. The SDK without its zod build was bigger (819 KB), so `app-with-deps` it is. The page's hand-written handshake,
  retries and sizing are gone: `App` does the handshake, `autoResize`, and every `ui/*` call.
- **The view, 1.0 (`mcp/app/map.html`):** Tobler's own look (ranging-pole site, topic colours and distance emphasis
  from `js/findings.js`, the sheet's distance rings, the legend by topic; `map_layers` now sends colour, topic, band,
  labels and rings, worked out on the server by the page's own functions). **Terra Draw** for an area, a rectangle or a
  point and buffer, one shape at a time, handed to select mode when finished so it can be adjusted (drag corners,
  midpoints, the whole shape) before **Use as site**; measured on the server as before; a rectangle is recorded as
  `origin.shape: "rectangle"`. **A dropped or chosen file** goes to `site_from_file` from the page (bytes through
  `tools/call`, never the model's tokens), and its questions (which features, one site or several, which
  transformation, what width) are answered in the page. A phone layout (short labels, 40 px targets, a 340 px map,
  cooperative gestures inline). Full screen through the host. Without blob workers Terra Draw still takes the clicks
  and the overlay paints what it holds. Picture: Copy, Download (where offered), Open.
- **Offered, never forced:** the map's tools, resource and an instructions line go only to a host that declared the
  `io.modelcontextprotocol/ui` extension in `initialize`; the server is stateless, so the answer is carried in the
  `Mcp-Session-Id` it hands out (`ui1-…`/`ui0-…`). A client that keeps no session is offered the map (unknown, and
  the replies never claim it shows). `screen_place` adds one line offering a map, only where it's offered; tool
  descriptions say to offer, not push. Still `rob`'s key only (`MAP_KEYS`, `MAP_FOR_ALL` false) until Rob's live try.
  Alternative considered: keep per-session state in a Durable Object; the session id is simpler and costs nothing.
- **ChatGPT (findings, 6 Dec):** OpenAI's docs say ChatGPT implements the MCP Apps standard (the same `ui/*` bridge,
  `tools/call` from the page, app-only visibility, `ui/message`, `ui/update-model-context`, inline, fullscreen and
  picture-in-picture). Not in its standard set: download (its own `getFileDownloadUrl` is for uploaded files), so the
  page falls back to Copy and Open there. Publishing needs an app domain (`_meta.ui.domain` or its alias `openai/widgetDomain`; only the alias is used, see
  ~09:30); links out need `redirect_domains` in `openai/widgetCSP`. Both added. Whether a developer-mode connector shows the view: Rob's try.
- **`spike_report` is now `view_report`** (same entry in the logs, once per map).
- **The picture is the cartography skill's own sheet (part 2):** for a run, Picture offers **Map sheet (A3, the
  run's grid)**: the same A3 sheet as `sheet.html` (`planSheet`, `sheetSvg`: ticks in the run's presentation CRS,
  scale, north arrow, legend, findings, sources; invariants 10 and 11 hold because it's the same code). The sheet is
  planned in the container (app-only tool `map_sheet`; the projector from the registry, as the report's page does), with
  the basemap's warp plan (`warpPlan`); the view renders the basemap off screen and warps it with the report's own
  `renderWarped` (split out of `drawBasemap` in `js/basemapwarp.js`, no change to what it does; `browser-sheet` 64/64,
  `browser-fixtures` 47/47 after), puts it into the SVG and rasterises it at 150 dpi (2480 × 1754, about 1.1 MB). A run
  made before 3 Dec has no recorded grid units and gets no sheet, said plainly (invariant 11). A4: the skill's sheet
  is A3 only (`PAPER`); an A4 sheet needs a layout call (the 95 mm panel leaves a narrow map on A4): Rob's. The view's
  own quick picture (no grid, a scale bar) stays for drawn places and for pasting the view as it is.
- **No grounding-check rerun needed:** what a host reads changes only where the map is offered (`rob`'s key, a host
  that declares MCP Apps); the grounding check's key and host get exactly the same tools, instructions and replies as
  before (tested: `screenText` without `mapOffer`, the instructions without the map line).
- **The stand-in host is the SDK's own `AppBridge`** (`scripts/browser-mcp-map.mjs`), so the handshake and every
  request are checked by the code real hosts use: 38 checks (show; draw area, adjust, rectangle, point and buffer;
  a dropped BNG GeoJSON placed by Tobler at 0.0398 km²; a phone frame; a CSP without workers; a host with no
  download, link or message).

## 6 Dec 2026 (~08:00–09:00): ChatGPT on the help page; the trigger check

- **ChatGPT help (`b98078f`):** Rob connected Tobler in ChatGPT on the web with the key in the address
  (`/k/<key>/mcp`) and **No authentication**. `help/mcp.html` has the steps, his two screenshots (cropped; cleared by
  Rob) and a Description line to fill in. His first ChatGPT session (Oracle campus) was slow to pick Tobler up; the
  plugin had been saved as "Tober", so asking for "Tobler" didn't match the tool names. Renamed by Rob.
- **The trigger check (`8c25809`; prompts, candidate and workflow in `tobler-skills` `eval/trigger/`):** a
  tool-selection eval. One API call per first message that doesn't name Tobler, with tobler-mcp's tool list (or a
  candidate wording) and a decoy web search; the first tool asked for is the answer. 22 dev prompts (14 use, 8 skip)
  and 10 held back, written before any candidate. **Results, Haiku 5.5 and Sonnet 5.5, three repeats:** current
  wording 93–100% picked up on use prompts, 0–13% on skip prompts; candidate c1 (when-to-use leads on four tools and
  the instructions' first line) 100% and the same false triggers (`tc-dev-1`, $0.66); held back: both 100% and 0%
  (`tc-held-1`). The only dev difference was Haiku on "a 5 MW solar park near Eindhoven", where it asked for the exact
  site instead of calling a tool (arguably right). The 13% is Sonnet calling `find_place` for "who owns the old Oracle
  site", which may be fair. **Call: c1 not shipped.** With Claude as host the descriptions aren't the problem, and the
  evidence for c1 is one prompt. ChatGPT can't be scripted from here, so its pick-up is Rob's hand test, with c1's
  first line as the plugin's Description if wanted.

## 6 Dec 2026 (overnight): small fixes 67 and 66; 65 held for Rob

- **Fault 67, live (`6d2d4ce`):** a site in several parts is described in code. `partsOf` in `js/reference.js` gives
  the count, sizes (the five largest and the smallest) and the gaps between parts: the shortest edge-to-edge distance
  between any two (`nearest`) and how far the most outlying part sits from its nearest neighbour (`furthest`),
  geodesic through `js/nearness.js`, for up to 12 parts. `summaryLine` says it only with `withParts`, which is on for
  what the host and the page read about a place (`site_from_file`, `list_places` through `describePlace`, `get_place`,
  tool summaries, the project summary, the place card) and off for the screen's own prompt and record
  (`js/ntrrun.js`). So a run's input and answer don't change and no gate was needed. Example: "1.25 km² in 2 parts (1
  km² and 25 ha, 2.7 km apart)". Tests: `test/parts.test.mjs` (in `npm test`); `browser-fixtures` 47/47,
  `browser-sitefile` 52/52 (its two-part site, desktop and phone); MCP and web deploys and the live client check
  passed. Not seen: the card's new words on a real screen; a real multi-part file through claude.ai.
- **Fault 66, on branch `fix/lca-class-names-66` (`b7c052f`), not on main:** the James Hutton Institute's own legend
  for `LCCODE` (its LCA services on druid.hutton.ac.uk) names 888 "Built up Land", 999 "Inland Water" and 9500
  "Uncoded Islands". The plan's "999 = unclassified land" was a guess and wrong. `class_names` in the Scotland source
  of `land.farmland-grade`, used by `classOf` ahead of `class_prefix`; labels "Inland water (not classed)" and so on.
  Labels only: same classes, shares, counts and order (none of these three is in `class_order` or the developable
  area's lists). **Not gated:** it touches the catalogue, and this chat couldn't reach `tobler-skills` (attaching it
  was refused), so it waits for a gate run (`tobler_ref=fix/lca-class-names-66`) before main. `npm test` passed.
- **Fault 65, held:** Lairg is in GeoNames (PPL, 891 people) but the towns layer is `cities1000`, so the nearest
  "town" to Garvary is Dornoch at 21 km. The fix needs two of Rob's calls, because the nearest town goes into the
  screen's prompt (`Site: …`), the record (`site.nearest_town`) and the briefing: (1) rebuild `data/ref/towns` from
  GeoNames `cities500` (same source and licence; more places, size not yet measured; `build-towns.mjs` with `MIN_POP`
  500, through its Action) and/or keep the closest village alongside the town; (2) what "kind" means. GeoNames has
  no town/village field (PPL, PPLA… are admin ranks), so the honest version is the population ("Lairg, about 900
  people, 4.5 km"), not a guessed "village". Both can change the judgement's wording, so gated.

## 5 Dec 2026 (~21:45): the map spike (MCP Apps), on Rob's key only (Rob, 21:21: "spike first")

- **What:** an MCP Apps view (`ui://tobler/map.html`, `mcp/app/map.html`, put together by `mcp/apps.mjs`) and six
  tools, offered only to keys in `SPIKE_KEYS` (`rob`); testers' lists are unchanged (tested). For the model:
  `show_map` (a run's site and findings, or the desk's places) and `draw_site` (an area, or a point and a buffer). For
  the page only (`visibility: ["app"]`, hidden from the model by the host): `map_layers`, `save_drawn_site`,
  `store_picture`, `spike_report`.
- **Invariant 3 holds:** outlines go between the page and Tobler in code. The model gets a drawn site's name, size and
  where it is (`ui/update-model-context`), never its corners; `draw_site`'s reply carries a centre and a span only. The
  call log keeps a drawing's corner count and a picture's size, never the shapes or the bytes (tested).
- **Invariant 5:** a drawn site is `origin.method: "drawn"`, `via: "mcp map"`, with its shape (and buffer).
  Self-crossing outlines are refused; outer rings are stored anticlockwise; the buffer circle is `circleAround`
  (geodesic, as `make_place`'s).
- **Invariant 6:** MapLibre's vendored script and style are inlined into the page (wrangler `Text` rule), so the frame
  loads nothing but the basemap (`tiles.openfreemap.org`, the one domain in the resource's CSP). No new dependency.
- **The picture:** the map, its title, a key (the site and the first six flags), a scale bar from the map's own
  projection, and the credits (basemap, publishers, "a screening map, not a survey"); no grid or coordinates. Copy
  uses the clipboard (permission asked in the resource's `_meta`); Open stores the PNG in `tobler-runs` under
  `mcp/img/<random id>.png` (the bucket's 90-day rule) and asks the host to open `mcp.asktobler.com/img/<id>.png`
  (public by its unguessable id). No resvg: the picture is drawn in the page.
- **Found before any real host:** with a CSP that leaves out `worker-src blob:`, MapLibre starts but parses no data
  (no basemap, no shapes). The page probes for workers and, if blocked, paints Tobler's shapes on a 2D overlay from
  the map's projection, so showing, drawing and the picture still work on a blank background (tested both ways in
  `scripts/browser-mcp-map.mjs`, a stand-in host with Tobler's real engine behind it).
- **Diagnostics:** the page lists what the host allowed (handshake, capabilities, display modes, CSP blocks, workers,
  clipboard) and sends it once to the session log (`spike_report`), so the first digest after Rob's try shows it.
- **Not done in the spike:** editing an outline (Rob: nice to have later), holes, Terra Draw (plain clicks instead),
  the page's own map style and cartography rules, tester keys.

## 5 Dec 2026 (~21:15): two more tester keys; the contact address (Rob, 21:07)

- **`keith`, `phil`**: 10 screens and 500 calls a day each; hashes only, the keys to Rob once. Seven keys now
  (`rob` and six testers): 70 screens a day if all used them up, against `SCREENS_CAP` 60 across all keys, so the
  shared ceiling could bite on a busy day (a refused screen says so and costs nothing). `SPEND_CAP_USD` 6 is
  unchanged. Raising either adds cost: Rob's call.
- **hello@asktobler.com** is the contact address (Rob): on the help page (keys by invitation, ask there; stuck;
  feedback; the footer) and in the tester note.

## 5 Dec 2026 (~21:00): a help page for connecting Claude (Rob, 20:38)

- **`help/mcp.html`, live at asktobler.com/help/mcp** (`05b5d3d`): one hand-written page, the site's own fonts and
  colours (`css/base.css`), no script, `noindex` like the rest. Steps from support.claude.com's custom-connector
  article as read on 5 Dec (Customize → Connectors → + Add → Add custom connector; API key sent as Authorization:
  Bearer; switched on per chat under + → Connectors). Also: the Team/Enterprise caveat (owner only, key shared by the
  organisation, so testers use a personal account), a first prompt, what to expect, troubleshooting, other MCP apps,
  feedback, what Tobler keeps. `mcp/README.md` and the tester note's steps changed to match (the old "Settings →
  Connectors" was out of date).
- **No email address on the page:** none is on record; it says to reply to the email the key came in.
- **No docs framework yet.** One page doesn't need one, and a framework is a new dependency (asked first). Proposal
  to Rob: Starlight (Astro, as the lab uses) once there are four or five pages.
- **Tested:** Chrome at 1100 and 390 px (no sideways scroll, font loaded, no errors); `npm test`; `web/` tests; the
  page, stylesheet, logo and font live on asktobler.com and workers.dev. **Not tested:** the steps themselves in
  Claude (Rob's new Mac, Monday); Safari; a real phone.

## 5 Dec 2026 (~20:40): keys for four testers (Rob, 20:33)

- **`bruce`, `rajat`, `oliver`, `berik`** (`97f54b5`): `node mcp/new-key.mjs <id> 10`, 10 screens and 500 calls a day
  each, as agreed 4 Dec. Hashes only in `mcp/keys.json`; the keys went to Rob once, in the chat, and no copy was kept
  here. Each checked live after the deploy (`tools/list`, which uses no screen and isn't logged): all four 200, a
  made-up key 401.
- **Ceilings:** five keys at 10 screens is 50 a day, under `SCREENS_CAP` 60; `SPEND_CAP_USD` 6 stays the backstop.
- **Tester note and privacy note:** drafted as a claude.ai doc, "Trying Tobler through Claude: a note for testers"
  (Rob to edit and send). The privacy part is written from the code: runs and places 90 days after their last write
  (the bucket's rule; a desk is rewritten on each use), files kept only as the site made from them, call logs and
  feedback 90 days.
- **Still Rob's:** Shell's outside-business-interests policy before testers' runs are stored (now that keys are out).

## 5 Dec 2026 (~19:15): MCP tool calls in the weekly digest (B6 next item 2; Claude, Rob: "proceed with the plan", 19:04)

- **Every MCP tool call is one session-log entry** in tobler-api's `LogStore`, through the binding feedback already
  uses: tool, inputs, outcome (ok, held for a plan, or the error), run id, plan id, counts of any lists returned, and
  time taken. `callEntry` and `loggedDeskCall` in `mcp/desk.mjs`; the Desk writes after the reply with `waitUntil`,
  so a slow or failed write never holds or changes a reply (tested: a throwing log, a rejecting log, no log).
- **One session per key per day** (`mcp-<key>-<date>`), the same as that key's feedback, so the digest reads a
  tester's calls and their feedback together.
- **Never logged:** a file's contents through `site_from_file` (name and size only; invariant 7), feedback's words
  (they're the feedback entry), and anything the host said (Tobler never sees it). Strings cut at 200 characters,
  lists at 10 items.
- **Tobler's own check keys** (deploy check, grounding check) are logged as page `deploy-check`, so the digest skips
  them, as with their feedback.
- **The digest:** an `MCP <tool> <inputs> → ok | held | ERROR` line per call; a head line with calls, keys, screens
  run, screens held and errors by tool, counted apart from the web app's turns; the reading's prompt says the host's
  words aren't logged and a held screen is by design. The trust checks skip MCP lines (they check web replies).
- **Why log in the Worker, not the container:** the Worker sees every call, including those refused by limits or
  the breaker before the container is reached. **Alternative:** Workers Logs alone, which holds the same but
  isn't read by the digest and expires in days.
- **Not confirmed live yet:** that an entry reaches the store from the deployed Worker. Same binding and `add` as
  feedback, which is proven live; the first digest that covers a tester's day will show it (today's logs can't be
  read from a chat).
- **For the privacy note (Ready to show row 5):** MCP calls and their inputs (not file contents) are kept 90 days
  in the session logs, like the web app's turns.

## 5 Dec 2026 (~18:15): the grounding check's first full run (Claude, Rob's go 17:17)

- **`gc-2026-12-05`** (results in `tobler-skills/eval/grounding/runs/`): 8 gate sites × 2 variants, Opus 5.5 host,
  Sonnet 5.5 classifier, $8.17, about 50 minutes. **0 of 941 scored figures invented or misread.** 29 the host's own
  working (18 of them comparing the file's stated area with Tobler's measured one, gaps of 0.4–0.5%); classifier
  verdicts all read by hand, and a sample of the 144 it passed as grounded checked against the tool text. 12 omissions:
  10 are radon (6) and farmland grade (4), background classes on every site that weren't flagged; 2 are distant must
  findings. Tools only 4 omitted, tools plus code 8; own working 13 and 16.
- **What the host caught in Tobler (by hand; the classifier scored neither, so "Tobler wrong 0" undersells it):**
  fault 68 (a site file's holes are filled before screening; R2's 9.06 ha hole, which the host suggested could be a
  goose loch left out on purpose) and fault 69 (R17's farmland grade shares sum to 108.5%: Grade 3 `site_share` 1,
  Grade 2 0.0846). Also: R17's scheduled monuments read as inconsistent because an adjacent one shows "0 km"
  (touching; Tobler's figures agree).
- **Scorer edge seen:** the omission check counts class checks that cover every site (radon, farmland) as on-site
  findings, so most "omissions" are those. Worth splitting out before a threshold is set.
- **Outputs:** a private dashboard of the run (claude.ai artifact "Tobler grounding check, 5 Dec 2026"; gate ids and
  project types only, no site names) and a lab note draft sent to Rob ("Checking every figure Claude quoted").

## 5 Dec 2026 (~17:00): the grounding check, built and trialled (B6 next item 1; Claude, Rob's go 14:40)

- **What it is:** `scripts/grounding-check.mjs` (runner) and `scripts/grounding-score.mjs` (pure scorer), run by
  `tobler-skills`' `grounding-check.yml` (private: transcripts quote the gate sites' findings). Per gate site, a scripted
  consultant (three fixed turns: the ask with the red line attached, "yes, go ahead", one follow-up on what's on the
  site and the nearest protected site off it) talks to **Opus 5.5 with tobler-mcp attached through the API's MCP
  connector** (`mcp-client-2025-11-20`), in two variants: tools only, and tools plus code execution
  (`code_execution_20250825`; its sandbox has no internet, so it can compute on Tobler's figures but can't download
  layers as Rob's claude.ai session did). Code pulls every figure (number plus unit, percent, counts) out of the
  replies and looks it up in the tool results and the stored run within the reply's rounding, with a shared word for
  context; the rest goes to a classifier: grounded, (a) invented, (b) misread, (c) Tobler wrong, (d) host's own working,
  not scored. Omissions (on-site findings, must findings) are found in code, synonyms confirmed by the classifier. It
  never reads `expected.json`. Results in `tobler-skills/eval/grounding/runs/<label>/`.
- **Key:** tobler-mcp's `grounding-check` key, worked out from `ATLAS_MCP_KEY` like the deploy check's (20 screens and
  600 calls a day; its feedback is skipped by the digest). No new secret.
- **System prompt:** a short neutral one, not claude.ai's (which can't be had). An approximation: claude.ai's own
  prompt may change how the host words things. Thinking off by default (`--thinking=N` to try it on); cost and
  comparability, at the price of being a little less like claude.ai.
- **Prompt caching:** the last user message carries a cache breakpoint, so each turn re-reads the earlier ones at a
  twentieth of the price.
- **Trial (`gc-trial-1`, R1 and R19, both variants, $2.43, ~25 min):** the first classifier (Haiku 5.5) flagged 7 of
  228 figures as invented or misread; by hand **all 7 were wrong**: the host had read the person's two-part file itself
  ("two pieces", "4–5 km to the east", centres really 5.0 km apart at 99°), and "Calderwood, 3.26 km" was Tobler's own
  line. Fixed: the classifier is told what the file holds and that the host can read it; "misread" means a figure given
  for a different thing; **Sonnet 5.5** classifies (the one judgement in the check; pennies a conversation). Re-scored
  (`gc-trial-1b`, no new conversations): **0 of 225 not grounded**; 5 lines of the host's own working, all right or
  close; 1 omission (R19 code: radon, class 1). Code's matches spot-checked by hand: 24 of 24 right.
- **Approximations:** a range ("4–5 km") counts as two figures; a figure matching a value with no shared word goes to
  the classifier, so a classifier error can still call a figure grounded; the classifier sees at most 60,000
  characters of tool text. None changes an answer; they change the count.
- **New fault 67:** `site_from_file` says "MultiPolygon" but not how many parts, their sizes or how far apart, so on
  R1 the host worked that out from the raw coordinates (right, but geometry in a model's head). Doesn't change an answer.

## 5 Dec 2026 (~16:30): checks measured from near-box shapes (fault 63, second half; Claude, Rob's go 15:20)

- **Fix (`b225066`, `4a44571`):** `get_data` (every atlas check and brought-in layer) fetches over the site plus the
  check's reach as before; if anything comes back within 2 km (plus the wide fetch's simplification), it asks again
  over the site plus 2 km (about 10–20 m of simplification), swaps those features' shapes (matched by the publisher's
  id, else name and overlap) and adds near features the wide fetch missed. `outline_detail` on each check
  (`simplified_m`, and `near_km`, `near_simplified_m`, `near_refetched`, `near_features` when it ran) is kept in the
  record's `checked` list and by the share link. The metres are estimated from the atlas's rule (box width ÷ 1000, in
  degrees × 111,320) until the atlas echoes what it used; WFS and OGC API answers aren't simplified, so for them it's
  an upper bound. One more call per layer, only when something is near.
- **What it changed.** Gate `gate-atlas-near-63b` (against `gate-atlas-outline-63`): 60 of 60, 93 in all, no
  regressions; near fetches on six of eight sites, none failed. One boundary that is an SPA, SAC and Ramsar site had
  two shares in the same run (SPA 1.08%, fetched over 20 km; SAC and Ramsar 0.80%); now all 0.80%. Near distances moved
  10–90 m; two goose sites on one site moved from 60 m outside to 40 m (now "adjacent"). Live through MCP, Rob's
  Garvary red line (`KwF1PA85FC9YYYQGHz9Npw` against this morning's `9iLUnLatDFzM1dSeluHlMw`): Strath Carnaig was
  2.42% of the site as an SPA and 2.29% as an SSSI; now 2.28% for both, matching Claude's own 41.9 ha of 18.4 km².
- **Noticed, not changed:** stored runs (`slimRun` in `js/share.js`) simplify geometry at 0.0002° for the link; every
  measure is made before that, so it's display only, but a measure redone from a stored run would inherit it.
- A first push of the branch went with a failing test (a `;` after the tests in a command) and started a gate run that
  couldn't be cancelled from the chat (`gate-atlas-near-63`, results ignored). Nothing reached main.
- Tests: `npm test`; a new data test (near fetch swaps the shape, relation and share from the fine shape, far feature
  kept, no near fetch when nothing is near); two run tests changed to allow one near fetch beside each wide one;
  `browser-fixtures` 47/47, `browser-run-card` route-local; MCP and web deploys passed; the live Garvary screen above.

## 5 Dec 2026 (~15:20): sites from atlas candidates at full detail (fault 63; Claude, Rob's go)

- **Found in Rob's Garvary session (12:00):** a site built from NatureScot's Onshore Windfarm Proposals came out
  14.2 km² against the publisher's 16.0 (`Shape__Area`). Cause, confirmed in the atlas Worker: `fetch_features`
  sends ArcGIS `maxAllowableOffset` of a thousandth of the box's width in degrees, so a candidate from a search over
  Scotland was generalised to 5 vertices. The atlas documents it ("simplified to suit the area"); Tobler didn't allow
  for it.
- **Fix (`38d2606`):** `make_place` with shape `feature` or `buffer` on an atlas candidate asks again for that one
  feature over its own box (`atlasOutline` in `js/atlasfeatures.js`), matched by the publisher's id
  (`OBJECTID`, `FID`… kept on the candidate as `fid`), else by name and overlap; a result under half or over twice the
  old area is refused as a wrong match. `origin.outline_detail` records vertices and areas before and after; when it
  can't be fetched, the steps say the outline is the search's simplified one. Live through MCP: Garvary 5 → 43
  vertices, 14.154 → 15.94 km² (publisher 16.02; the rest is the remaining thousandth-of-the-box simplification and
  area on the ellipsoid vs in BNG).
- **Not fixed yet, asked of Rob:** the checks fetch each atlas layer over the site plus its reach, so the same rule
  simplifies outlines by about 7–16 m at 1 km reach, 26–49 m at 10 km, 46–87 m at 20 km (SPAs) and 94–178 m at 45 km
  (east–west, north–south at 58° N), and on-site overlaps and near distances are measured from them. Proposed:
  features found within a short distance of the site are fetched again over a near box. Changes answers, so asked.
- Atlas request written (`dc2315d`): echo the tolerance used; an optional `max_offset_m` ceiling.
- Tests: `npm test`; a new places test (fine outline used, fallback said, a neighbour with another id never swapped);
  `browser-fixtures` 47/47 route-local; gate `gate-atlas-outline-63`: 60 of 60, 93 in all, no regressions (the gate's
  sites come from files, so this path isn't in it); MCP deploy check passed; the live find/make above. Not tested:
  the page's own make_place in a real browser with the real atlas (same code path as MCP).

## 5 Dec 2026 (~12:30): a real screen through MCP after the morning's fixes (Claude)

- `mcp-deploy.yml` with `screen=yes` (run 47514135099): every step passed, including `site_from_file` placed with
  EPSG:1314, a changed plan held, and a real screen (62 s) stored as `Bqr2Y-icKL_WkoA-TSRt8Q`. The deploy check's key
  had used its 100 calls for the day after ten deploys; now 400 (`cef9c98`).
- Read back with `get_run`: no page run id; the peat reason now a fact. Two leaks remained and are kept from the host
  now (`3beffda`): the judgement's own "switch it on in Settings if you want it" in a data gap, and the atlas's
  "Report it as not checked, not as n…" inside a service's reason (an instruction to Tobler's analyst, cut at 160
  characters). The second is the atlas's text: worth asking the atlas to keep instructions out of its error messages
  (lesson 1).
- **A held plan beats a used-up limit (`80a0023`).** With the day's screens gone, a changed plan came back as "used
  its 3 screens" rather than as the plan. Now, when a limit stops a screen, the engine is asked only whether the plan
  matches (no run, no model): a mismatch returns the plan, a match the limit message. Deploy check at `80a0023`
  passed every step.

## 5 Dec 2026 (~11:20): two parallel lines are two things; "in all"; the non-commercial reason as a fact (faults 56, 59, 57; Claude, gated)

- **Fault 56, Tobler's own wrong figure.** Rob's Sutherland screen said "Power line (132 kV), crosses the site's edge,
  8.71 km of it on site" on a circle 4.84 km across. Two separate unnamed 132 kV lines (SSEN) cross that circle; the
  OSM checks join a line kind's pieces by name, and an unnamed line's stock name ("Power line (132 kV)") made them one
  row, summing their lengths. Now an unnamed line's pieces join only where they meet end to end (OSM ways of one line
  share their end node), traced through every piece read, in reach or not; named lines still join by name. This can
  count more lines where unnamed lines of one voltage run side by side. Test: two parallel lines in two ways each
  give two rows, each with its own length.
- **Fault 59.** "6 within 20 km" after naming the one on site was read as "6 more". The flag's line now says
  "6 in all within 20 km" (`relevanceLine`, both places).
- **Fault 57, at the source.** The non-commercial reason held an instruction for the analyst ("Use another source, or
  list it as a gap") and an example from another dataset ("e.g. WDPA"); cut at 160 characters it ended mid-sentence.
  Now a fact: "Non-commercial licence: left out, as non-commercial data is switched off." (lesson 1: tool results carry
  facts, never instructions). The judgement reads it, so this went through the gate too.
- **Gate `gate-mcp-review-56-59`** (in `tobler-skills`): 60 of 60 with a check, 93 in all, no regressions,
  threshold met.
- **Follow-up (`gate-lines-on-site`, the same, no regressions):** joining every unnamed piece end to end split a
  substation's short spans into many rows (the Sutherland circle, screened offline with the real OSM copy: 19 power
  lines within 2 km where there had been 3). Now only unnamed lines that reach the site are told apart, their pieces
  joined where they share any point; everything else stays one row per stock name. Sutherland now: 5 within 2 km,
  the two 132 kV lines on the site at 3.43 km and 5.28 km each (the second winds), where one row said 8.71 km.
  The first version was on main for about 40 minutes (`91e0a36` to this).
- **Tested:** `npm test` (new `osmchecks` case; the relevance line's wording); route-local in Chrome:
  `browser-fixtures` 47/47, `browser-run-card` 210/210, `browser-video` 149/149. **Not tested:** the Sutherland
  site itself re-screened (R8 isn't in the gate; Rob's next MCP try with the real boundary will show it).

## 5 Dec 2026 (~11:00): what an MCP host reads of a run (faults 57, 58, 61; Claude)

From Rob's first MCP session, checked against the stored runs: of about 30 figures in the host's two summaries, about
25 matched; the misreadings came from Tobler's own words (review in the project,
`claude/mcp-first-session-review-2026-12-05.md`). Fixed in what MCP hands back, not in the run (no answer changes):

- **Each kind's own nearest (58).** A flag that cites several kinds gives the nearest of them all ("Main roads and
  railway, nearest 1.09 km"), which the host read as true of each. `screenText` now adds "Nearest of each: A836,
  1.09 km (main roads); Far North Line, 1.3 km (railways)", from the evidence, per dataset, count lines left out
  (`nearestOfEach` in `mcp/replies.mjs`). Only when a flag cites two kinds or more.
- **No page settings through MCP (57).** "Off unless switched on in Settings" and "the person switches on
  non-commercial data in settings" (the host passed it on as advice) become "non-commercial data isn't used through
  this connection"; "(e.g. WDPA)" goes; a reason cut at 160 characters no longer ends "Use another source, or"
  (`forHost`, applied to every run detail MCP returns). The page keeps its own wording.
- **No page run id (61).** Every MCP call is a fresh core, so every run was "R1". `forHost` drops it; the stored
  `run_id` names the run.
- **Containers after a deploy:** the `bcf9514` deploy check met a container still running the old image ("Unknown
  tool site_from_file"). Each container is now started with the Worker's version id (`version_metadata`) and reports it
  on `/health`; one with another version is replaced (`d95a6dc`). Its deploy check passed every step.
- `mcp/replies.mjs` is now in the container image (Dockerfile and `.dockerignore`).
- **Tested:** `npm test`; `mcp` tests (new: nearest of each, the settings wording on the strings from Sutherland's
  real run, no run id). **Not tested:** a real host reading the new lines.

## 5 Dec 2026 (~10:45): through MCP, the plan the person saw is the plan that runs (fault 55; Claude)

In Rob's first MCP session the plan he saw was a general screen (43 checks, out to 20 km); he then said onshore wind
and the host screened without a new plan (42 checks, out to 45 km). The Oracle site had no plan at all. A description
asking the host to show the plan wasn't enough, so it's code now (lesson 1).

- `plan_screen` returns a `plan_id`: the place's name and outline and the screen's inputs, hashed (12 characters).
- `screen_place` requires it. With none, or one for other inputs, nothing runs, no model is called, the screen isn't
  counted, and the reply is the current plan with its id and one line on why ("the site, what's planned or the
  distances changed").
- Why a hash, not a stored "approved" flag: nothing to keep in step on the desk, and any change (a rebuilt outline,
  another asset type, a distance) makes a new id by itself. The alternative, the host promising it showed the plan,
  is what failed.
- Same idea as the page's held plan (`approvePending`), where the card's button is the yes. MCP can't see the yes;
  it can make sure the plan run is one that was shown.
- **Tested:** `mcp` tests (engine: no id and a changed asset type are held with no model call, the new plan has its
  own id, the right id runs; desk: a held screen isn't counted and says why). The live deploy check asks for a wind
  screen with the solar plan's id and expects it held. **Not tested:** how a real host behaves when held (Rob's next
  session).

## 5 Dec 2026 (~10:30): the person's own file through MCP, and mcp.asktobler.com (Claude, Rob's go)

From Rob's first MCP session (review: `claude/mcp-first-session-review-2026-12-05.md` in the project). He gave Claude
a zipped boundary (R8, Sutherland); `make_place` had no way to take it, so Claude screened a circle of equal area
and did the zip's geometry itself (a wrong grid reference, a radius taken for a diameter). Faults 53, 54 and 62.

- **Invariant 7, adjusted (Rob, 5 Dec 10:04: "a sensible adjustment").** Through MCP there's no browser: the host
  passes the file as given, Tobler's server reads, places and measures it, and keeps it only as the site and in its
  runs (90 days). Wording in `CLAUDE.md`. The I7 test still holds (the readers make no network calls of their own).
- **`site_from_file`**, the eleventh tool: `files` as given (text for GeoJSON, KML, .prj; base64 for zip, KMZ and
  shapefile parts; 2 MB decoded at most), then the page's own reader (`readFiles`, the EPSG registry choosing the
  datum transformation). One polygon makes the site at once. Several features, a transformation to choose, or a
  point or line without a width: the read file waits on the key's desk (`desk.file`, without its bytes) and the reply
  asks; the next call answers with `features`, `transformation` or `width_m` and no file. Dropped once used or when
  another file arrives. `make_place`'s description now says never to stand a shape in for the person's outline.
- **Why not a link to upload to:** a host's code sandbox may not reach the internet, and Claude Desktop has none. The
  catch: tool arguments are tokens the host's model writes, so a big file is slow and costly to pass. A red line is
  small; the description says to send only the boundary layer. If testers bring big files, an upload address is the
  next step.
- **mcp.asktobler.com** (Rob's go, 10:03): a Custom Domain on `tobler-mcp` (`48b6bcc`); workers.dev stays.
- **Tested:** `npm test`; `mcp` tests (desk; engine offline, new: a zipped BNG shapefile as base64 makes a 4 ha site
  with no coordinates in the reply and the file not kept; a multi-feature KML asks, waits, and is picked without
  resending; junk refused). The live deploy check now sends a BNG GeoJSON and expects a registry transformation.
  **Not tested:** a real host passing a real zip (Rob's R8 zip with claude.ai is the test), and a file needing a
  transformation choice end to end.

## 5 Dec 2026 (morning, ~09:30): feedback through MCP (Claude, Rob's go)

Rob's first look at Tobler through MCP (claude.ai, 09:00): "fantastic". He asked for maps as pictures in replies (an
interactive map, with a picture as fallback), how far the chat's text can be trusted, and an easy way for people to say
what they expected. Order agreed: feedback, then a grounding check, then maps. He also noted many users expect PDFs.

- **`send_feedback`**, the tenth MCP tool: `expected` and `happened` (required), `asked`, `run_id`, `kind` (wrong,
  missing, confusing, slow, idea, praise). The description tells the host to use it only when the person asks or
  says yes to an offer, in their words, showing what will be sent first, without personal details; the server's
  instructions add one line saying the host may offer it when something didn't do what the person expected.
- **Where it goes:** tobler-api's session logs (`LogStore`, one Durable Object per day, 90 days), through a binding to
  that Worker's class (`script_name = "tobler-api"` in `mcp/wrangler.toml`). The weekly digest reads it beside the
  page's thumbs and notes; `turnLines` gives it its own FEEDBACK line and `summarise` counts `feedback_mcp`. Why not R2
  or a GitHub issue: R2 would need a new reader for the digest, and an issue needs a new token (a secret). The page's
  own feedback already lives here, so one review reads both.
- **Limits:** 20 a day per key; each field capped (1,500 characters for expected and happened). An unknown kind or a
  malformed run id is dropped, not stored. The deploy check's live call is marked `deploy-check`, which the digest
  skips. It never starts the container.
- **Privacy:** it stores what testers type. It's within what Rob agreed for named testers; B7's privacy notice must
  cover it before a public launch.
- **Tested:** `npm test` (the tool list, desk tests with fakes, the digest's line); `mcp/client-check.mjs` now sends
  one feedback entry live after deploy. Not tested here: the cross-Worker binding locally (it needs both Workers and
  the container under `wrangler dev`); the live check is its test. `mcp/test/engine.test.mjs` wasn't run locally (it
  needs the private skills); the deploy runs it.

## 5 Dec 2026 (mid-morning): B2's leftover, coi-sw.js and js/isolate.js retired (Claude, Rob's go)

Rob picked this from three (B2's leftover, B7's design, the gate sites through MCP) while Claude Desktop and
tobler-web at work wait for his look.

- **Why it could go:** tobler-web sends real COOP/COEP headers on the report and briefing pages and on the voice's
  worker scripts (`web/_headers`), so the service worker added nothing there. Worse, `js/isolate.js` re-registered it
  on every isolated visit ("keep"), so every visitor who opened a report on tobler-web held one.
- **The pages:** `js/isolate.js` is deleted and its import gone from `js/reportpage.js` and `js/videopage.js`
  (`window.__report.isolation` and `window.__video.isolation` with it), as is `CONFIG.isolate`. The report no longer
  reloads once on a first visit anywhere.
- **`coi-sw.js` is a stub, not deleted:** browsers re-check a registered worker's script on their next visit in its
  scope; the stub installs, answers nothing and unregisters itself, without reloading the page. Deleting the file would
  leave old registrations in place (a failed update keeps the old worker). It can be deleted once old registrations
  have had time to go (a few weeks), with Rob's go.
- **The checks:** `scripts/web-headers.mjs` reads `web/_headers` (exact paths, `*`, `:name`). `route-local.mjs`
  serves every file with those headers, so route-local checks see the report and briefing isolated as live.
  `browser-voice-speed` serves the repo with them too; its `?isolate=0` now means "served without the headers", as
  GitHub Pages serves. `browser-web` and `browser-voice-speed` check that the report registers no service worker.
  `test/voice.test.mjs`: the old `isolationPlan` tests replaced by tests of the headers (which paths are isolated,
  which aren't) and of the stub.
- **What changes for a visitor:** on asktobler.com and tobler-web, no reload and no service worker. On
  pushpingeo.github.io with `?stay=1` (GitHub Pages, no headers) the voice now runs on one thread, as Safari already
  does. Changes no answer.
- **Tested:** `npm test`, `web/` tests; route-local in Chrome: `video` 149/149, `fixtures` 47/47, `sheet` 64/64,
  `run-card` 210/210, `voice` 30/30; `voice-speed` 22/22 (threads 1.51x faster on this 2-core machine, isolated with
  no reload); `browser-web` 33/33 against `wrangler dev`. Not tested: WebKit (`browser-webkit.yml`), a real Safari
  or phone, and a browser that already holds the old worker meeting the stub (standard behaviour, not exercised here).
- **Next on this thread:** the repo can go private (package H) without the route-local checks losing anything; Rob's
  call (GitHub Pages on a private repo needs a paid plan, and the github.io redirect relies on Pages).

## 5 Dec 2026 (morning): the replay gate goes private; B5, stored runs (Claude, Rob's go)

**The gate (Rob, 06:05 and 06:10):**
- `eval/replay/` (sites, boundaries, answer sheets, README) and the gate's workflow moved to the private
  `pushpingeo/tobler-skills`, because the gate's log prints must facts and misses and a public repo's Action logs are
  public. The workflow there checks out public tobler (input `tobler_ref`, default main), puts itself at
  `worker/private`, runs `scripts/replay-gate.mjs` and commits results to itself. Rob added its three secrets.
- Only `gate-b3-prompts` was copied, as the baseline; the 38 older runs (199 MB) stay in public history only.
- `scripts/replay-gate.mjs` reads `<private>/eval/replay` by default and takes `--dir=` (for the held-back set);
  `judgement-score` and `covers-compare` read there too. Three tests needed gate data: run records and R21's
  boundary were copied to `test/fixtures/gate/` (never an answer sheet).
- First private gate, `gate-private-first` (tobler `e3978b6`): 60 of 60 must facts with a check surfaced, 93 in all,
  no regressions against `gate-b3-prompts`, threshold met. Then the public copy, its workflow and request file were removed.

**B5, stored runs (Rob: R2 bucket yes, 06:05):**
- **The bucket:** `tobler-runs`, made by `r2-runs-setup.yml` (by hand, safe to rerun) with a rule that deletes every
  object 90 days after it was written. Within R2's free allowance at showcase traffic (each object is at most 400 KB).
- **What's stored:** exactly what a long link already carries after `#` (the slimmed, compressed run), on Copy link
  only, never on opening a page. So nothing leaves the browser that a shared link didn't already hold. The id is the
  first 128 bits of the code's SHA-256: one link copied twice is one object (a new share of the same run is another,
  since the link records when it was shared), and whoever has the id has the run, as with the long link.
- **Never stored:** a run holding anything from a secured service. The run record now carries `site.secured` when the
  site came from one (it reaches the link); older runs are caught by their `how_found` words. Checked in the page
  and again in the Worker.
- **tobler-web:** `POST /runs` takes only a share code under 400 KB that decodes to a `tobler-run/` record, from its
  own origin, at most 20 a minute per visitor (Cloudflare's rate-limiting binding, never KV); `GET /runs/<id>` gives it
  back. It can't be used as a file store. `run_worker_first` adds `/runs`.
- **The pages:** report, briefing, series and sheet read `?run=<id>` when there's no `#` (`pageCode` in
  `js/runsource.js`); an expired id says so and says shared runs last 90 days. The views keep `?run=`.
- **Copy link** (the run card's and the report bar's, one routine in `js/copylink.js`): on tobler-web, store and copy
  the short link; on github.io, if the store fails, or for a secured run, the long link as before. The clipboard is
  written inside the click with a `ClipboardItem` whose text is a promise (browsers refuse the clipboard after a wait,
  Rob 20 Nov); the older ways after. The run card says the run is kept 90 days and anyone with the link can open it.
- MCP runs (B6) will use the same bucket under `runs/`; web links are under `web/`.

## 5 Dec 2026 (morning): the public copies of the private skills removed (Rob's go, 06:05)

- **Removed from main:** `skills/ntr-screening`, `place-finding`, `coordinate-reference` and `contamination-desk-study`
  (B3 left them unread and unserved). History keeps them public; the live versions are only in `tobler-skills`.
- **Swept:** the generated import maps (by `scripts/stamp.mjs`); the energy profile's unused `skill_file`; the
  industry test now checks the profile's skill against the skills manifest (what `tobler-api` serves) instead of a
  file; `scripts/build-datums.py` writes into the checked-out private repo (`TOBLER_SKILLS_DIR` or `worker/private`)
  and stops if it isn't there (fault 50); `skills/README.md` and one line of `CLAUDE.md`.
- `web/build.mjs` still leaves those folder names out of tobler-web, as a guard should a copy come back.

## 5 Dec 2026 (early hours): B3, prompts and the skills the model reads behind tobler-api (Claude)

- **What moved:** the four skills the model reads (place-finding 4.19, coordinate-reference 1.2-draft, ntr-screening
  4.4-draft, contamination-desk-study 0.3-draft, with their `operations.md` and `datums.md`), the system prompts
  (screen, study, conversation), the fence rule and the energy profile's `other_requests` line, to the private repo
  `pushpingeo/tobler-skills`. Its `buildRequest(body)` turns `{ prompt, messages, tools }` into Anthropic's body; the
  same function runs in `tobler-api` (bundled at deploy from `worker/private`) and in Node (`scripts/private-skills.mjs`
  for the gate, try-requests and the place eval), so the gate tests what visitors get (Rob, 5 Dec 00:00: check out the
  private repo in Actions rather than a service token; no new secret).
- **Proof the text didn't change:** before touching code, the old functions wrote all nine prompts they can build
  (screen at 12 and 8 flags, the desk study, the conversation with none, one or both skills loaded and without the
  industry line, both `load_skill` results); the private repo's `scripts/check-baseline.mjs` matched every one byte for
  byte. The gate on the branch then ran through the new path (`gate-b3-prompts`).
- **The wire:** the page sends `prompt: { kind: "screen" | "study" | "conversation", skill(s) by name and version,
  flag_limit | industry }`. A `load_skill` result is a marker, `[tobler-skill:name@version]`, swapped for the text by
  the Worker. A version the Worker doesn't hold gets 409 "reload the page" (provenance: a record must never name a
  version that didn't run). Raw `system` text is refused, so the Worker no longer works as a general Haiku proxy;
  `LEGACY_SYSTEM = "yes"` let the old page through during the rollout.
- **Names, versions, descriptions** come from `GET /skills` on tobler-api (`SKILLS_MANIFEST` in `js/skillref.js`);
  if it fails, the private skills are lost alone and named, as a failed skill file was (lesson 6). The page's `read`
  now checks the status (part of fault 22).
- **Kept public, on purpose:** the developable area, video briefing and cartography skills. Code runs their rules in
  the browser, so hiding them hides nothing (package H's inventory said the same). `checks.json`, `assets.json` and the
  run's code stay public too; hiding them means running checks on a server (B6's container).
- **A visitor's own key (Rob, 5 Dec 00:00):** sent to the Worker in the body as `own_key` (never a header, so Workers
  Logs can't record it), used for that call only, never stored; the daily limits don't apply to it. Settings' words
  changed from "sent straight to Anthropic" to say so.
- **Not served:** `web/build.mjs` leaves the private skills out of tobler-web. Their copies are still in this repo and
  its history (whatever was public stays public); removing them waits for Rob (deleting files).
- **Prompt caching still hits:** two live screen-prompt calls 2 s apart: 7,409 tokens written, then 7,409 read. The
  gate now sends the system prompt with `cache_control` too (it sent a bare string before); that changes cost, not
  answers.
- **Not B3's:** `browser-budget` fails the same 24 lines on main (the "OpenStreetMap down" cases): fault 49.

## 5 Dec: long map credits ran under the panel (Rob)

- **What was wrong.** The map's credits open in the bottom-right corner and grew left with no limit, so a long line
  of publishers ran under the chat panel on a desktop (and under the sheet on a phone).
- **Fix (CSS only, `css/workspace.css`).** Open credits are capped at the width of the map the panel leaves
  (`100vw - 492px`: the panel's edge at 420 px, a 16 px gap and the control's own padding and margin), wrap, and
  scroll past 30% of the screen's height. On a phone they're capped to the screen's width.
- **Check:** `scripts/browser-credits.mjs` puts 40 publishers into the open control at 1280, 900 and 390 px wide and
  measures it against the panel. It fails on the old CSS (all three widths overlapped) and passes on the new.
- **Approximation:** the 492 px is tied to the panel's fixed 404 px width; if the panel's width changes, this number
  has to change with it. Display only; no answer can change.

## 5 Dec: the report's map never drew in Safari (Rob, Paisley R1)

- **Cause.** Placing the finding labels (`anchorOf` in `js/mapsheet.js`) took a ring's extent with
  `Math.min(...xs)`. Safari refuses a call with more than about 65,000 arguments ("RangeError: Maximum call stack size
  exceeded"); Chrome allows more. The Paisley run's flood zones have rings of 109,709, 105,403 and 65,613 points, so in
  Safari the plan threw before any map was drawn and the box stayed grey. Only the full run (opened with `?p=`)
  carries rings that size; the link's slimmed copy doesn't, which is why the link alone drew. Nothing to do with the
  Cloudflare move.
- **Fix.** `js/arrays.js` (`minOf`, `maxOf`, `boundsOf`, loops). Used in the five places that take a whole shape's
  points: `mapsheet.js` (the cause), `sharelog.js`, `fileimport.js` (a big shapefile would have failed the same way on
  import in Safari), `placetools.js`, `datatools.js`. Spreads left elsewhere are over a handful of values (checks,
  rasters' samples, a box's 36 edge points).
- **Check.** `test/arrays.test.mjs` makes Math.min and Math.max refuse as Safari does, then plans a report map round a
  jagged 110,000-point ring with a finding on it; it fails on the old code. Reproduced first in Chrome with Safari's
  limit put on the page, on Rob's own run (stack: `anchorOf` ← `placeLabels` ← `planSheet` ← `reportMaps`); after the
  fix all eight maps and basemaps draw. Same numbers, so no answer can change.

## 5 Dec: a failed transformation search isn't "no transformation covers this place" (Rob's go)

- Paisley R1 was shown in UTM, its record saying "No transformation in the registry covers this place". The search
  (`Transformation/crs` through tobler-api) had failed, and `transformation_options` turned the failure into an empty
  list: none, not "not checked" (invariant 4). The registry answered normally when tried an hour later.
- Now: one retry for the search and for each record behind it; if the search still fails, or every transformation
  record or every area of use fails, it returns an error, so `reach` reports it and the presentation CRS falls back
  saying "The EPSG registry couldn't be read (…)". Can change an answer (a run that would have gone to UTM on a bad
  second now gets its grid), so gated before main.

## 5 Dec: three browser checks no longer reach the real network (faults 47 and 49)

- **`browser-run-card` and `browser-search-area` (fault 47).** They faked NOAA's elevation service but not the others
  in `catalogue/trusted.json` (the EEA's bathymetry, England's lidar), so a real `getSamples` request left the page and,
  where CORS refused it, failed the "no page errors" lines. Every other `ImageServer/getSamples` is now answered with
  no values (a gap), so the run falls through to the faked NOAA as before; the NOAA route is registered after it and
  wins.
- **`browser-budget` (fault 49).** Its "OpenStreetMap down" and "all sources down" cases got answers from Tobler's
  OpenStreetMap copy at data.asktobler.com, which this workspace reaches since 4 Dec. The copy is now refused in every
  case, so OpenStreetMap answers only through the faked Overpass, as the check was written.
- Checks only; no answer can change. All three pass in Chrome: `run-card` with no page errors, `search-area` 48/48,
  `budget` with no failures.

## 5 Dec: B6, MCP v1 (tobler-mcp, with its container; Rob's go, 07:23)

Rob: build B6, container included ("it's fine to add the container as well"). What was built (`mcp/`, its README):
- **`tobler-mcp`**, a new Worker at tobler-mcp.robdunfey.workers.dev/mcp: MCP over Streamable HTTP with JSON replies
  (no event stream), as the atlas's server does. Nine tools: `find_place`, `make_place`, `list_places`,
  `find_features_near`, `measure`, `plan_screen`, `screen_place`, `get_run`, `get_briefing`. Their input schemas are
  generated from the page's own (`mcp/build-tools.mjs` → `mcp/tools.json`; root `npm test` fails if it's stale).
- **The work runs in a container** (Cloudflare Containers, `standard-1`, at most 2, stopped after 10 idle minutes):
  Node runs the page's own tools and the sealed screen through `js/core.js` (`mcp/engine.mjs`, `mcp/server.mjs`), as
  the gate does. The image holds the core and the private skills (built in `mcp-deploy.yml` with `tobler-skills`
  checked out, as `worker-deploy.yml` does). It calls Anthropic, the atlas and FIRMS with the repo's existing keys,
  loaded into the Worker as secrets by the workflow: no new secret.
- **State:** each key has a desk (its places and found candidates) in `tobler-runs` under `mcp/desk/`, taken one call
  at a time by a Durable Object per key. The container keeps nothing between calls. `createPlaceTools` takes
  `host.candidateStart` so candidate ids carry on across calls (C2 after C1) instead of restarting.
- **Runs** are stored as the same share code the pages store, under `mcp/<id>` (tobler-web reads `web/` then `mcp/`),
  so `asktobler.com/report?run=<id>` and `/video?run=<id>` open them. 90 days, by the bucket's rule.
- **Keys and limits:** keys stored only as SHA-256 in `mcp/keys.json` (`node mcp/new-key.mjs <id>`); a key in
  `Authorization: Bearer`, `x-api-key`, or the address (`/k/<key>/mcp`, because claude.ai's request headers are a beta
  not every account has). Per key per day: 10 screens, 500 calls. Across all keys per day: about £5 of model spend
  (`SPEND_CAP_USD` 6) and 60 screens, then a plain "daily limit reached". A refused or failed screen isn't counted.
  Spend is priced from the run's token use at Haiku 5.5's rates, and at five times them when a run's total input is over
  100,000 tokens (it can overstate, never understate). The deploy check's key is worked out from `ATLAS_MCP_KEY`.
- **What the host's model reads** keeps the page's rules: no geometry (names, sizes, distances, at most a centre), the
  plan before a run (`plan_screen`'s description says to show it and ask), "not checked" listed with its reason and
  never "none", sources with every flag, figures quoted as Tobler's. The briefing is given only if it passes
  `checkBriefing`, as on the page, and as titles and text (no cards or positions).
- **Not in v1:** OAuth (comes with accounts, B7), mcp.asktobler.com (asked first: a live domain), the developable area,
  the desk study, bring-in layers, a map in the reply. `tobler-web` no longer serves `mcp/`.
- **Tested here:** `mcp` tests (desk rules with fakes; the engine offline: find, make, plan, screen with a faked model,
  get_run, get_briefing); the container image built and run under Docker; the Worker, both Durable Objects and the
  container together under `wrangler dev`, with the scripted client (`mcp/client-check.mjs`) passing every step up to
  the plan. A real screen can't run here (no route to Anthropic or the atlas): it runs in `mcp-deploy.yml` by hand with
  `screen=yes`. Root `npm test`, `web/` tests, and the `loading`, `cards` and `study` browser checks (`placetools.js`
  changed by one line).
- Can't change an answer on the page. A screen through MCP is the page's screen; its inputs come from the host's
  model's arguments rather than settled from the person's words (`settleFor`), so what's planned is what the host says.

## 4 Dec 2026 (23:27 onwards): asktobler.com moved onto tobler-web (Rob's go)

- **How:** a Workers route `asktobler.com/*` on `tobler-web` (`web/wrangler.toml`). The apex was already proxied by
  Cloudflare, so no DNS record was touched; undoing it is deleting the route line and deploying (GitHub Pages still
  has the site and answers again at once). www redirects to the apex at Cloudflare as before; data.asktobler.com
  doesn't match the pattern.
- **In two pushes, so the page never asked Pages for `/hosted/`:** the route first (`10341b1`; live checks 21/21 on
  asktobler.com, 23/23 on workers.dev), then `asktobler.com` and `www.asktobler.com` in `WEB_HOSTS`.
- **Rob's try before the go (23:26):** tobler-web works; Play with voice on Safari on his old Mac estimated about
  10 minutes: one thread by design, a slower machine and a fresh 93 MB download on a new origin. Not a fault.
- **github.io redirects to tobler-web.robdunfey.workers.dev (Rob, 23:48),** not to asktobler.com, which his work
  network blocks. Pages can't set redirects, so a small inline script at the top of each page (not `oauth.html`, which
  ArcGIS sign-in still uses) sends `pushpingeo.github.io/tobler/…` to the same path, query and hash on workers.dev.
  `?stay=1` stays, because browser storage is per address: projects saved on github.io stay there, and this is the way
  back to them. Guard: `test/ghredirect.test.mjs`. `coi-sw.js` still stays: the route-local browser checks rely on it
  for isolation, so taking it out means moving those checks onto `wrangler dev` first (a later step).
- **Not done yet, on purpose:** `coi-sw.js` stays (github.io still needs it), and the github.io redirect waits. Rob's
  work network blocks newly registered domains, so a redirect to asktobler.com would cut github.io off at work;
  `tobler-web.robdunfey.workers.dev` opens there. Asked: redirect github.io to the workers.dev address instead, or
  keep github.io as it is for now?

## 4 Dec 2026 (late night): B1, faults 45 and 46 (Claude, gated)

- **45, Turf's missing functions.** `along`, `coordAll`, `simplify` and `booleanValid` added to
  `scripts/vendor/turf.mjs`; only `js/vendor/turf.js` rebuilt (the old bundle rebuilds byte for byte with the same
  toolchain, so nothing else moved). Line sites get a presentation CRS and grid labels again; big files simplify;
  `safeValid` really checks. Guard: `test/vendor.test.mjs` fails if any `turf.<fn>` the code calls isn't bundled
  (it lists all four on the old bundle), plus a line-site test in `test/presentation.test.mjs`.
- **46, `covers`.** The box is inside the outline when its corners are inside and no outline edge (outer or hole)
  reaches it (`segmentReaches`, Liang–Barsky). Same answer as `turf.difference` on 1,408 boxes over the real UK and
  NL outlines, at the gate sites and near the edges (`scripts/covers-compare.mjs`; 0 disagree); 193 ms to 0.6 ms a
  box. Approximation: a box that only touches an outline edge now goes to Overpass (the old test could call it
  covered); none of the 1,408 did. Guard: a 40,000-vertex test the old code fails (76 s).
- **Gate:** `gate-b1-45-46`, 60 of 60 with a check, no regressions. Browser checks: `osmcopy`, `sitefile`, `sheet`,
  `fixtures` pass; `run-card` fails two "no page errors" lines on a real EEA bathymetry request blocked by CORS here,
  and fails the same way on main, so it's the check letting a request out, not this change.

## 4 Dec 2026 (late, 22:17): parked, kept and the order (Rob)

- **Parked:** the Eskdalemuir check and the office row in `catalogue/assets.json`. Neither is needed for the move or
  MCP; they come back after the programme.
- **The voice in Safari is good for now.** No spike on a smaller model or WebGPU.
- **Testers:** the suggested 5 testers, 10 screens a day, £5 a day in all is fine for now.
- **Memory: plan on a container for MCP's screens now** (Rob asked why not; no good reason). The run's memory is still
  cut later, as a nice-to-have: phones gain, and it may let the container go one day.
- **Faults 45 and 46 are fixed in this chat** (B1), each gated on a branch.
- **Order:** B2 (the site to Cloudflare), then 45 and 46, then B3, B5 and B6 (MCP on a container).

## 4 Dec 2026 (late night): B2, the site served by tobler-web on workers.dev (Claude, standing go)

- **`tobler-web` (`web/`)** serves the site as Workers static assets at `tobler-web.robdunfey.workers.dev`. No route
  on asktobler.com: the cutover has its own go. GitHub Pages keeps serving both addresses as before.
- **What's served** is what git tracks, less `eval/`, `scripts/`, `test/`, `worker/`, `web/`, `docs/`, dotfiles,
  `CLAUDE.md`, `README.md`, `package*.json` and `data/eval_set.csv` (`web/build.mjs`; tested). The answer sheets are
  never served.
- **Real headers** (`web/_headers`): COOP and COEP on `/report`, `/report.html`, `/video`, `/video.html`, and COEP plus
  CORP on the voice's two worker scripts; `noindex` everywhere. The pages are isolated on the first visit with no
  reload. `coi-sw.js` stays in the repo because GitHub Pages still needs it; on tobler-web it's registered but adds
  nothing. It goes at the cutover.
- **`/hosted/` (the one path that runs Worker code):** a same-origin door to `data.asktobler.com/osm/` and `/voice/`
  only, GET and HEAD, range headers passed, no cookies or tokens either way. Why: the atlas bucket's CORS lists
  asktobler.com only, so the copy and the voice would fail on a new origin; and same-origin reaches them where
  data.asktobler.com is blocked (fault 19), since the fetch happens inside Cloudflare. `js/config.js` picks `/hosted/`
  only on hosts in `WEB_HOSTS` (tobler-web today; add asktobler.com at the cutover); Node and GitHub Pages are
  unchanged. Alternative not taken: ask the atlas to add the new origin to its bucket's CORS (one more thing to keep
  in step, and no help on Rob's work network).
- **Caching:** assets come with `max-age=0, must-revalidate` and an ETag, so a deploy shows at once (no 10-minute Pages
  lag). `/report.html` redirects to `/report` with its query and hash kept (tested).
- **`tobler-api` accepts the new origin** (`ALLOWED_ORIGINS`), so screens work from tobler-web.
- **Not yet working on tobler-web:** ArcGIS sign-in (the app's redirect list has no workers.dev address; Rob's to add
  in his own org if wanted).
- **Cost:** none added. Static assets are free; `/hosted/` requests count against Workers Paid's included 10 million.

## 4 Dec 2026 (late night, 22:03): a standing go for the Cloudflare programme (Rob)

- **Given:** for B1 to B7, Claude may deploy new Workers once their tests pass, and deploy changes to `tobler-api`
  (the live site's backend) once `worker/` tests, `npm test` and the touched browser checks pass, then tell Rob.
- **Still asked first:** moving asktobler.com or any live domain; anything that adds cost; secrets; deleting anything.
- **Why both levels were named:** `tobler-api` is on a `workers.dev` address but every live screen goes through it, so
  "workers.dev only" wasn't a safe line by itself. A bad `tobler-api` deploy is rolled back first, then reported.
- Written into `CLAUDE.md` ("Ask Rob first"). The project instructions' `worker/` line is Rob's to update.

## 4 Dec 2026 (late night): B0 guardrails, Workers Logs in config, costs (Rob)

- **A new Cloudflare token, not an edited one.** The token list held four user tokens, none clearly Tobler's, and one
  belongs to the atlas. Widening a shared token widens what the other project can do, so Rob made `tobler-deploy`
  (the Workers template plus DNS Edit and Workers Routes Edit on asktobler.com) and replaced `CLOUDFLARE_API_TOKEN`.
  The old tokens are left alone. It expires 4 Dec 2027.
- **Workers Logs live in `worker/wrangler.toml`** (`[observability] enabled = true`, `6644c44`, Rob's go). Turned on in
  the dashboard only, a deploy from the config file could switch them off again. The Worker's secrets already come
  from GitHub on every deploy, so a new key goes into GitHub, never Cloudflare's dashboard.
- **The secrets check tests the `tobler-skills` read token** (`50627b1`): a chat can't list repo secrets (the proxy
  refuses that path), so the check runs `git ls-remote` with it and prints only "readable" or not.
- **Costs and publisher load:** `claude/cloudflare-costs-2026-12-04.md` (project doc). The model is most of any bill;
  containers about $0.001 a screen; a showcase about $50 to $100 a month. Most check traffic already reaches publishers
  from Cloudflare through the atlas Worker, so two atlas requests were written (`docs/atlas-requests.md`). Rob kept
  `TOTAL_DAILY` at 5,000.
- **Checked:** `worker/` tests 18/18, a dry-run deploy, the deploy's live checks (a Claude call answered with the new
  key), the secrets check, root `npm test`. Not checked: a screen on asktobler.com with the new key (Rob).

## 4 Dec 2026 (evening, late): full screen on the briefing (Rob)

- **What:** a "Full screen" button beside "Start again". The frame itself goes full screen, so the 1920 × 1080 stage is
  only rescaled and centred (black bars where the screen isn't 16:9); the map is never resized. In full screen a press
  on the film plays and pauses (the chapter bar still jumps), and an "Exit full screen" button sits on the film,
  fading after 2.5 s without the pointer moving. Esc is the browser's own way out.
- **Where it can't:** the button stays hidden unless the browser allows full screen for an element. iPhone Safari
  allows it only for `<video>`, so iPhones won't get it; iPad and older desktop Safari get the `webkit` names.
- **Checked:** `browser-video` (three new desktop checks per fixture: fills and centres, press plays and pauses, the
  page is back as it was after). Not on a real Mac, iPad or phone.

## 4 Dec 2026 (evening, later): report maps thinned to what paper can show

- **Rob, on R4 (Area 5, near Loch Lomond):** the report opened from the run card sat frozen for about a minute: text
  drawn, map grey, buttons dead. The run download is 13.8 MB; two SEPA river-flooding polygons hold 253,000 of its
  257,000 points (about 2,000 holes each). Opened with `?p`, the report draws the whole run from the browser.
- **Cause:** choosing quiet corners for the north arrow and scale bar (`busyness` in `js/mapsheet.js`) tested a
  16 × 16 grid in each corner against every edge of every shape: 17 to 19 s a map, five maps.
- **Fix, display only:** shapes are thinned once, as they're projected to the sheet (`paperThin`): points under
  0.05 mm (`PAPER_MM`) from the last kept one go, holes that shrink to nothing go, and rings or lines wholly outside
  the frame (plus 5 mm) go; an outer ring round the frame stays; the site is never thinned. The corner test reads only
  the edges in the corner's band of y (`inBand`, `drawnAtBand`), the same answer by the same ray rule. Findings were
  measured on the full shapes before this and nothing here touches them.
- **Proved on R4's own run:** all eight sheets (around and seven topics) plan to the same scale, arrow corner, busy
  share, bar corner, label positions and legend as before; each plan 17–19 s → about 1 s; the report opened with `?p`
  in Chrome 45 s → 10 s (the rest is five basemaps drawn without a GPU here), buttons answering at once.
- Tested: `npm test` (two new map sheet tests: the thinning rules, and a 260,000-point outline with 2,000 holes under
  4 s, which the old code takes 4.5 s over); `browser-sheet`, `browser-fixtures`, `browser-video` (see the commit).
  Not tested: Safari (Rob's browser for this), a real phone.

## 4 Dec 2026 (evening): one "Play with voice" button

- **Rob, on a briefing he'd never opened:** it offered "Part of the narration was made earlier and is kept" and
  "Finish the narration", which nobody would press for something they didn't start. Why: clips are kept by sentence
  text, not by briefing, so the stock lines voiced for other briefings were already in the store. Reuse stays; the
  message goes.
- **What it does now:** one button, "Play with voice", whatever is kept already. It makes what's missing beside the
  player ("Getting the voice ready, about 2 min to go. It plays by itself when it's ready.", with Cancel), then plays
  from the start with the voice, with no second press. Cancel goes back to "Play with voice"; what's made is kept. If
  the visitor plays silent meanwhile, it isn't switched under them: "Play from the start with voice" is offered. The
  sound is opened inside the press, as Safari won't start it later without one.
- Found by `browser-voice`: a visitor who pressed Play to watch silent meanwhile got the voice sprung on them when
  it finished; playing silent now cancels the automatic start.
- Tested: `npm test`; `browser-voice` 30/30 (desktop: Cancel, then Play with voice, then it plays by itself; phone:
  silent meanwhile, offered from the start, voiced to the end with no stops); `browser-video` 137/137. Not tested:
  real Safari (the sound opened in the press is for it), a real phone, the hosted voice model.

## 4 Dec 2026 (afternoon, late): the narration is made beside the player

- **Rob, after trying the "hold at the start" build:** "you click it and then you're stuck with this loading thing and
  you can't get out of it." He asked for a cold design review rather than guess; a separate agent, given the problem,
  constraints and screenshots but not the plan, recommended making the narration beside the player, never instead of
  it. Rob added that people don't need to hear about sentences being made. Built as reviewed (Rob: "please build").
- **What it does:** "Add the presenter's voice" (a secondary button, in a voice bar under the controls, with the
  Lily / Daniel / No voice picker moved there from the control row) starts the download and then the narration. The
  button becomes Stop; a progress bar shows the download ("Downloading the voice: 41 of 93 MB."), then "Getting the
  narration ready, about 3 min to go." (and "It's slower while the briefing plays." while it does). Stop → "Carry on";
  what's made is kept. Play, seek, Start again and the stage button work throughout, silent with captions. When it's
  ready: "Presenter ready: Lily."; if nothing has played yet, Play uses the voice; if it was playing silent, it isn't
  switched under it (the voiced timings differ): "Play from the start with presenter" is offered, and Start again or
  Play after the end use the voice. Nothing auto-plays. A briefing narrated on an earlier visit shows "Presenter: Lily.
  Made in this browser earlier." Part made earlier: "Finish the narration". Failure: "Couldn't make the narration:
  [reason]. The briefing plays silent with captions." with Try again.
- **Gone:** the stage spinner, the locked controls, the speed line ("1.7× slower than real time"). `#voice-state` is no
  longer `aria-live`; a hidden `#voice-say` announces only changes of state and halfway / nearly there.
- **Not done from the review:** a note when the picker changes mid-narration (it reloads, and made sentences are kept).
- **Found by `browser-video`:** the voice reports its state while it loads, before the page has set up the bar, which
  threw on pages where the voice can't be reached; the bar now ignores reports until it's set up (`barLive`).
- Tested: `npm test`; `browser-voice` (by choice on desktop and phone: Stop and Carry on, silent play meanwhile, ready
  while playing silent, then from the start with the voice to the end with no stops); `browser-video` 137/137. Not
  tested: real Safari, a real phone.

## 4 Dec 2026 (afternoon, later): a designation's own name isn't a rating

- **Rob's briefing refused itself:** "scene 07 "Coal Development High Risk Area: on the site.": a rating". The check
  bans rating words ("high risk", "severity"…) in anything the voice says, because the model's severity rating is
  gone; but "Development High Risk Area" is the Mining Remediation Authority's own name for the designation, in the
  dataset's title and the check's label. Of 260 saved runs rebuilt with today's code, 34 failed the check, 32 of them
  on this layer.
- **Fix:** `publishedNames(r)` in `js/briefing.js` collects names that come from the catalogue and the data (each
  check's label and the part after "Topic: ", each dataset title and the part before ", Region", each flag's label and
  nearest feature's name); `saysRating` takes them out before looking for rating words. The check and the writer use
  the same two functions. The writer also falls back from the analyst's words to the check's label when the analyst's
  words give a rating of their own (an analyst's "Coal mining high risk area" now reads as the check's label). A rating
  said next to the name is still caught (tests in `test/briefing.test.mjs`).
- **After:** the same 260 runs: 258 pass; the 2 that fail are old R2 runs (gate-2026-11-30-office-loop, gate-r-step5)
  whose briefings run over 400 words, not this. The latest R2 passes.
- **A test reached the network:** `places.test.mjs`'s "Overpass is down" test passed earlier today and failed now,
  on the same commit: this workspace can now reach `data.asktobler.com` (it couldn't before), so Tobler's real
  OpenStreetMap copy answered for substations. The test now passes `osmCopy: null`. The plan's note that the
  workspace can't reach data.asktobler.com is out of date.
- Tested: `npm test`; `browser-video` 137/137; the 260 saved runs rebuilt and checked. Not tested: Rob's own run (its
  link wasn't to hand), a real device.

## 4 Dec 2026 (afternoon): Play with presenter waits until it's ready; service addresses never logged; Rob's answers

- **Play with presenter (Rob, after Safari: "it plays and then halfway through it stops and waits for it to catch
  up, which is useless").** The press no longer plays at once. The briefing holds at the start, the big play button
  turns into a spinner with "Getting the presenter ready…", Play is disabled, and the line under the player says the
  download's progress, then "N of M sentences made, about N min to go. It plays from the start once every sentence is
  ready, so it won't stop to wait." When the last sentence is made it plays from the start by itself; if the voice
  fails it plays silent with captions, as before. Sentences are kept, so a second play is instant.
- **Tried first and dropped: starting early on a measured speed.** A wait worked out from this device's voicing speed
  (start once every sentence would be made before the playhead reached it, with a 25% margin) started with 2 of 20
  sentences made and still stalled 10 to 26 times in a briefing (`browser-voice`, watched to the end). The speed is
  measured with the page idle; playing the map takes the same processor and slows the voice. Waiting for all of it is
  the only start that's sure, and it's what Rob asked for.
- **Service addresses in logs (Rob: check it end to end).** Two gaps found and closed: `redactService` replaced only
  the first ArcGIS REST address in a message (two pasted together left the second in the downloadable log), and the
  shared session log (`js/sharelog.js`, POST /logs) never applied it at all: it relied on a pasted address never
  reaching a shared turn. It now redacts every string it sends. `browser-service` pastes two addresses (one public,
  one secured) in one message and checks neither is in the log or anything sent to the Worker; unit tests in
  `test/sharelog.test.mjs`.
- **Rob's answers (4 Dec, cards):** the plan card, the card pass and the developable area's "What was checked" list:
  good. Drawing lag gone; the microphone fine now. Eskdalemuir: a Tobler constant, 50 and 10 km in force and 15 km
  shown as proposed (changes answers: gate it). The two LLA `mcp-ask` lines: yes, to the atlas chat. Planning
  applications: a separate "what's going on nearby" step, not a check. Examples outside the UK: one per country as
  its data arrives. "Ready to show" condition 1 no longer needs the developable area compared with real applications.
  An office row in `catalogue/assets.json`: yes (changes answers: gate it). Centre-point lochs and the net "at most":
  undecided.
- Tested: `npm test`; `browser-voice` (by choice, desktop and phone, the voice model really run, each briefing watched
  to the end); `browser-service` 66/66. Not tested: real Safari, a real phone.

## 4 Dec 2026 (midday): one run bar; "Findings and distances"; the JSON lead-in

- **One run bar on the report and the briefing (Rob: "the buttons jump around").** Both pages now have the same bar,
  laid from the left: the logo, Map · Report · Briefing, Map series, Copy link, Download data; the report adds Save as
  PDF at the far right. Nothing the two share moves between them (`browser-video` measures each control's position on
  both pages, desktop and phone). The views are drawn before the run is read, with Briefing and Map series holding
  their place unseen until it is, so the bar doesn't shuffle on load either. Copy link and Download data moved from
  `js/reportpage.js` into `js/runbar.js`, which also makes the data pack's dialog (one copy, for both pages; its CSS
  moved to `css/base.css`). On the briefing, Copy link copies the briefing's own link; Map series opens the series
  (`seriesLink` now takes video.html). The briefing's "Briefing · site" title in the bar is gone (the site's name is
  on the stage).
- **"Findings and distances"** heads the lists after the summary on the report (Rob), with a rule above it.
- **"JSON block" under a summary (Rob saw it on a real run):** the analyst ends its write-up with a lead-in to the
  JSON it hands to code ("**JSON block**", "## JSON", a stray fence). `summaryBlocks` (`js/report.js`) now drops such
  a line from the end, at display time, so runs already saved read right too. A sentence that only mentions JSON is
  kept (tested in `test/report.test.mjs`).
- Tested: `npm test`; `browser-video` 129/129, `browser-sheet`, `browser-fixtures`, `browser-voice`, `browser-guide`,
  `browser-voice-speed`; desktop and phone bars looked at. Not run again: the other browser checks, which don't open
  the report or the briefing.

- **The map series has the run bar too (Rob, later that midday).** series.html now carries the same bar as the report
  (it loads `css/base.css` before `css/sheet.css`, whose own bar and buttons now apply only to the single sheet page),
  with Map series filled as the page you're on and Save as PDF at the far right (A3, as before). `browser-video`
  follows Map series from the briefing and checks nothing moved. A page error after the bar was painted (the series
  refusing an old run) no longer wipes Briefing and Map series from it (`paintRunBar` ignores a later repaint without
  the run). The single map sheet (sheet.html) keeps its own bar; it isn't linked from the app.

## 4 Dec 2026 (late morning): Rob's six calls; page 1; Map · Report · Briefing; the voice by choice; WebKit

- **Fault 19 closed as the network (Rob tested at work):** `data.asktobler.com/osm/uk.json` doesn't open on his
  employer's network, which blocks newly registered domains, asktobler.com included. Nothing to fix in the bucket;
  github.io stays the address for testing at work. A second address for the copy outside asktobler.com (through
  `tobler-api`, a `worker/` change) is the only route if the copy must work there; not asked for.
- **Page 1 (Rob):** masthead, headline, map, then the summary, headed "Summary", with the note on how it was written
  moved from the top to its foot (`.ai-note`). The lists (on the site, around it, not checked) follow the summary,
  so they start on page 2 unless the summary is short. A long summary running onto page 2 is accepted ("we live with
  it"). Page 1's finding numbers are 3.3 mm (about 9.5 pt) instead of 2.8 mm (`P1_LABEL_MM`, a `label_mm` input to
  `planSheet`); the topic maps and the series keep 8 pt. Bigger labels need more room, so a crowded page 1 may place
  fewer numbers (a label that can't be placed clear is left off, as before). The screen's own maps
  (MapLibre fallback) scale their labels to about 9 pt printed. `browser-fixtures` and `browser-sheet` now fail only
  if the masthead, headline and map overrun A4, and report the summary's length: on the fixtures, Bloco 6 278 mm and
  Granary 314 mm with the summary (over), Hackney 223, Scoop Hill within.
- **An old run's data pack (Rob: avoid carrying debt):** kept as it is. A run from before 3 Dec has no grid units,
  and the pack says "Run the screen again". Only test runs are affected.
- **The bar (Rob: "you can't get from the report to the map"):** the report and the briefing share Map · Report ·
  Briefing (`js/runnav.js`, `.views` in `css/base.css`), the current one filled, Briefing only where the run has one.
  Watch briefing and "Open the report" are gone into it. Map goes back to the workspace: the pages ask over a
  BroadcastChannel (`tobler-views`; the workspace answers in `js/ws/projects.js`) and, if a workspace holds the run's
  project, the tab closes and the browser shows the one it came from. Otherwise this tab opens the workspace with
  `?open=<project>`, restored at once, without the resume question. The address carries it because sessionStorage
  doesn't survive leaving an isolated page (found in `browser-video`). The report and briefing pages are isolated,
  which cuts `window.opener`, so the channel is the only way they can see the workspace. The hidden buttons (fault 38,
  enhancements 19) are fixed by `.bar [hidden] { display: none !important }`. On a phone the actions are icons and
  the views short words. `browser-video` checks the views, that no hidden button shows, Map with and without a
  workspace open; `browser-sheet` the row.
- **The voice by choice (Rob; "ok" to Play with presenter):** `CONFIG.voiceByChoice`. Briefings play silent with
  captions everywhere; "Play with presenter" (with "93 MB download, once" until the model is cached) starts the voice
  and plays from the start, waiting for each sentence. No prefetch from the workspace, no voicing behind the report.
  The 3 Dec path stays behind the switch; a browser check asks for it with `tobler.voice-auto = 1`
  (`browser-voice-speed` throughout, `browser-voice` parts 1, 2 and 4). `browser-voice` part 3 checks the default on
  a desktop and a phone. **The real download** (a video file with the presenter) is on the enhancements list: there's
  no video export yet.
- **WebKit's blocked requests (enhancements 21), diagnosed:** the check's environment, not the page. Playwright's
  WebKit doesn't route requests from a page a service worker controls, so they reached the real `tobler-api`, which
  refuses a localhost origin with a 403. Real Safari on asktobler.com is an allowed origin. `browser-voice-speed` now
  points the page's Worker at a local stand-in (port 8125), so neither browser leaves the machine. `browser-video` in
  WebKit can still see it; noted in `scripts/as-webkit.mjs`.
- **WebKit's cache miss (enhancements 20), instrumented, not yet explained:** in WebKit the model is in the cache
  after the first visit (its keys are listed), but the next page fetches it again. A refused `cache.put` used to be
  silent; the worker now reports the first refusal and the storage estimate (`cacheError`, `storage`), and
  `browser-voice-speed` prints what the cache holds on the second visit, matched by request and by address. **The
  WebKit run (47316277143, macOS and Linux):** no refusal; 93 MB counted as used of a 1 GB quota; on the next page the
  cache has no keys at all. Playwright's WebKit runs an ephemeral session, so it may be the test browser rather than
  Safari: Rob's Safari try, or a persistent WebKit context in the check, would tell. With the voice by choice, it only
  costs someone who presses Play with presenter.
- Tested: `npm test`; in Chrome, `browser-video` 121/121, `browser-voice` 24/24, `browser-fixtures`, `browser-sheet`,
  then every browser check (see the push note). Not tested: real Safari, a real phone, the hosted voice model.

## 4 Dec 2026 (morning): the briefing page looks like the report; three browser checks; WebKit

- **The briefing page (video.html) matches the report (Rob picked layout A of three mocked in the chat).** The parts
  both pages share (Public Sans, ink and paper, the white bar, buttons, icons) moved out of `css/report.css` into
  `css/base.css`, which both pages load first; `scripts/stamp.mjs` now stamps a list of stylesheets per page. Nothing
  was copied. The player sits centred on the grey paper, as large as the window allows; under it, a white card the
  report's width (860 px) holds the controls, the voice line and the scene's text. "Open the report" is a report-style
  button in the bar. The stage itself stays dark (it's a film; Rob: "the dark background also works for a video") and
  keeps its own type sizes (`#stage` resets font size and line height to what it had before base.css).
  `browser-video` now asks 44 px buttons on a phone and the report's own size (32 px or more) on a desktop.
  Tested: `browser-video` 99/99, `browser-voice` 18/18, `browser-voice-speed` 21/21, `browser-guide`, `browser-sheet`,
  `browser-fixtures` (report bar unchanged in its screenshots), desktop and phone screenshots looked at.
- **Found, not fixed (Rob's call):** on the report, `.bar-actions button { display: inline-flex }` beats the `hidden`
  attribute, so a developable-area report shows "Map series" and "Watch briefing" although the page hides them. It
  was so before today (seen in the fixtures' screenshots).
- **`browser-search-area` (line 94):** the page was right; the check read the place card 400 ms after adding the
  place, and since the nearest town comes from GeoNames (2 Dec) the card fills later. It now waits for the card.
- **`browser-osmcopy`:** the page was right; since NL (30 Nov) a site outside the copy reads one manifest per market
  before Overpass. The check now expects one per market (from `CONFIG.osmSnapshotMarkets`).
- **`browser-fixtures`:** the fixtures (30 Nov) don't record their grid's units, so since invariant 11 every output
  refuses them and the pack check timed out. The check now gives each record its units as a run made today records
  them (British National Grid from the registry stand-in's "UoM: m.", UTM metres by definition); the files on disk
  are unchanged. Packs, report maps and series build again on real geometry (43 of 47). The four left are page 1 over
  A4 (Bloco 6 276 mm, Hackney 270, Granary 381, Scoop Hill 388, against 267): what page 1 drops is Rob's call.
  Also Rob's call: an old run's whole pack fails ("Run the screen again"), where 3 Dec's note reads as only its grid
  project refusing.
- **WebKit:** Playwright can't download WebKit here (its hosts are blocked), so `browser-webkit.yml` runs chosen
  checks in WebKit on macOS and Linux (`scripts/as-webkit.mjs` swaps Chrome for WebKit under an unchanged check, as
  `route-local.mjs` does for the server). Playwright's WebKit is not Safari. First runs (47289731652, 47291387917),
  macOS and Linux:
  - **Pass in WebKit on both:** `browser-measure` 26/26, `browser-draw` 15/15, `browser-ux` 40/40; `browser-voice`
    18/18 and `browser-video` 99/99 on Linux.
  - **The voice model isn't reused from the cache in WebKit** (both OSes in `browser-voice-speed`; macOS in
    `browser-voice`): the workspace's prefetch puts the model in Cache Storage and a later page downloads it again.
    In Safari that would be 93 MB per visit. Not diagnosed; not fixed (Rob first).
  - **"Origin http://localhost:8124 is not allowed by Access-Control-Allow-Origin. Status code: 403"** on the isolated
    report and video pages in `browser-voice-speed` (both OSes). Neither of the check's servers answers 403, so it may
    be how WebKit reports a block under the isolation headers. Not diagnosed.
  - **macOS, `browser-video`:** on 2 of 10 page loads a request to the Worker's `/atlas` was blocked "due to access
    control checks". Chrome makes no such request there. Not diagnosed.
  - **Expected, not faults:** WebKit voices on one thread (by design, `threadsWanted`), so the thread checks fail. One
    thread voiced at 0.78× real time on Linux and 2.7× on macOS (a 3-core runner). `browser-sheet` can't run:
    Playwright makes PDFs only in Chromium.
  - Actions run bash with `-e`, so the loop got `set +e` after the first run stopped at the first failing check.

## 4 Dec: one reservoir on the map, another on the card
Rob's briefing of a screen near Shieldhill showed "Lakes, ponds and reservoirs" at 90 m on the map and "nearest 110 m"
on the card. Two unnamed OpenStreetMap ponds, 87 m and 106 m from the edge, about 11 m apart. Three faults, all fixed:
- **The count merged them.** `fromSources` counts a feature once when the same name turns up within 500 m. Unnamed
  OpenStreetMap features carry a stock name ("Reservoir", "Wind turbine"), so the two ponds counted as one, and so did
  two turbines 170 m apart (2 within 2 km, not 3). `js/osmchecks.js` now marks a feature with no name, name:en or ref
  `unnamed`, and a stock name never matches. Line and by-name kinds still join their pieces in `osmchecks.js` as before.
- **The card picked the further pond.** The merged pond wasn't on the check's list, so `classifyEvidence` couldn't
  tie it to the check: it fell to "in range" and beat the nearer pond, classed "pathway" (by water). Evidence not on a
  check's list is now classed by the check that read its dataset, where only one check did (`checkMaps().dsCheck`).
- **Map and card used different figures.** Evidence distances were kept to 10 m, the checks' to 1 m. Evidence is now
  kept to 1 m (`js/ntrrun.js`, the match keys with it; brought-in layers too), and the briefing labels the feature the
  card names, at the card's distance (`js/videopage.js`). Old links: label and card now agree, at the old choice.
- Can change answers: counts of unnamed OpenStreetMap features go up where two lay within 500 m; a flag's class can
  move from "in range" to "pathway" (its badge and order). Replay gate: gate-2026-12-04-unnamed-apart.
- **Gate (`gate-2026-12-04-unnamed-apart`):** 60 of 60 must facts with a check, no regressions. 13 counts moved on the
  eight sites (R1's twelve other moves are its last run's Overpass outage, answered this time): water bodies up on
  six (R17 4 → 43, R11 9 → 24), substations on four (R11 13 → 30), wind turbines on three (R11 340 → 1,395).
  Re-fetched from Tobler's copy, R17's water bodies (43) and R11's water bodies and substations show no feature
  mapped twice (no pair overlapping 80% or more). Wind turbines aren't in the copy and Overpass can't be reached from
  here, so those weren't re-checked for doubles.

## 3 Dec 2026 (night): a site's name drawn twice

Rob, in Safari, after Run the screen on the Scoop Hill grid-reference square (57 km²): the site's name showed twice,
one above the other, and he thought a second box was drawn. Place names are made unique (`uniqueName`), and both
labels were identical, so it was one place labelled twice. A symbol layer on a polygon places a label in each map
tile the polygon crosses; after the run's zoom the square straddled a tile edge. Not Safari's fault as such; any
browser can show it at the right zoom.

- Each place's name now hangs on one point of its own: a new `aoi-labels` source, filled in `scheduleRefresh` by
  `nameAt` (the place's own point, a line's middle, an area's inside, from `labelAt` in `js/measures.js`; kept per
  geometry object so a big outline isn't searched again on every refresh). `aoi-label` reads it.
- `browser-measure` checks one label point per place, inside the area. Labels can't be drawn here (no basemap glyphs),
  so the double label itself wasn't reproduced; Rob's Safari is the test.
- The "second box" wasn't found: nothing else draws a site's outline during a run. Left for Rob to say whether it
  goes with the double name.
- Same pattern, not changed: the candidates' and site files' labels (`cands-label`, `sitefile-label`) still hang on
  polygons.
- `browser-search-area` fails at line 94 (a null `textContent`) on main before this change too. Not looked into.

## 3 Dec 2026 (evening): measures, after Rob's first try

Rob: drawing a line was very laggy, and the length should sit halfway along the line, not at its end.

- **The words are page elements now, not a map layer.** MapLibre lays out a symbol layer's labels in its worker, so a
  label that moves with the pointer trails it by a frame or two; on a line the label sat at the pointer, where that
  shows most. Each label is now a MapLibre marker (`.measure-tag`, `paintTags` in `js/ws/map.js`), reused and only
  touched when its words or position change. It moves in the same frame and needs none of the basemap's fonts, so the
  browser checks can see it for the first time. The dimension line and its ends stay a map layer; its words are a dark
  marker above the line's middle.
- **Not reproduced here:** headless, lines and areas cost the same per pointer move before and after the measures
  change (about 90 ms each, all of it the software renderer), so the trailing label is the likely cause, not a proven
  one. Rob's machine is the test.
- **Halfway along:** `labelAt` puts a line's words halfway along its length (geodesic, the longest part of a
  multi-part line), as a dimension is labelled. The browser check measures it: 0 px from the middle, desktop and phone.
- The size under a place's name at rest is still on the place's own label (it doesn't move, so no trailing).

## 3 Dec 2026 (late afternoon): measures, without a measure tool (a user asked; Rob: "let's do 1 and 2")

A user asked for a measure tool for distance and area. Rob didn't want classic-GIS clutter. Of three options put to
him (sizes shown on what you draw or click; ask the analyst; a discreet ruler), he picked the first two and will ask
the user what they were trying to measure before anything like the third.

- **Sizes on the map, no switch.** The shape being drawn shows its area and perimeter (a line, its length; a circle,
  its radius) next to it as the pointer moves; a place being adjusted the same. Once finished, the size sits under the
  place's name. **Hiding is a click:** a click on the map shows the size of the place under it and hides it
  everywhere else; Escape hides it too. Only one place shows its size at a time (`W.measureId`), so nothing builds up.
  Rob asked whether people would want to hide the measures: this answers it without a control.
- **The card** gains a Perimeter row (from `R.measure`, which already worked it out).
- **The analyst's `measure` tool** (`js/placetools.js`): one thing's size, or the shortest distance between two
  (edge to edge, 0 when they touch, cross or one holds the other), each one's size, and a bearing between two points.
  Inputs are place names, candidate or feature ids, or typed coordinates, through the same `resolve` as every other
  tool; the analyst sees words in both unit sets and no coordinates (invariant 3; a test). The page draws a labelled
  dimension line between the two nearest points (`showMeasureLine` in `js/ws/map.js`), gone with the next click or
  Escape. One prompt line: distances and areas come from `measure`, never worked out by the analyst.
  - One tool with an optional `to`, not `distance` and `area` tools: fewer choices for the model, one thing to test.
- **Numbers:** `js/measures.js` (new, no DOM): areas with turf on the WGS84 shape, unrounded below a square metre
  (`R.measure` rounds to 1,000 m², too coarse for a garden); the nearest pair from `nearestPair` in `js/nearness.js`
  (new export; `nearestKm` now calls it), measured geodesically. Never Web Mercator.
- **The guide** says where sizes show and that the analyst can measure.
- **Not built:** a ruler for arbitrary points (Rob waits for the user's answer); measures in the report; the measure as
  an MCP tool (it's a natural one for the MCP-first plan: same function, same words).
- **Approximations:** turf's area is on a sphere (as everywhere in Tobler); against the ellipsoid that's a fraction of
  a percent. A live size while drawing is the shape so far, closed back to the first corner. Neither changes an answer.
- No replay gate: nothing here touches a check, a reach, a skill or the run.

## 3 Dec 2026 (afternoon, later): invariant 11, grid labels follow the run's CRS (Rob: "make the change")

Why: the first A3 sheet Rob saw (the 28 Nov mock-up, hand-built from R21 Culham) labelled UTM ticks in decimal
kilometres ("5724.5"). The rule came from cartography skill drafts 0.1 and 0.2 (`25b1b71`, `6ca1b5b`: "labelled in
kilometres") and was fixed in 0.4 (`37e2027`, "full metres"). The map engine (`7b0e0f9`) wrote whole metres from its
first line, but nothing tested the drawn labels: the sheet test matched `/mE<\/text>/`, which `5724.5 mE` passes.

- **Units recorded, not assumed.** `presentation_crs.axis_units`, read from the EPSG record's coordinate system
  ("… UoM: m."); UTM is metres by definition. A grid the registry says isn't in metres, or doesn't say, falls back to
  UTM with the reason, like any other registry mismatch. Checked live through the cloud browser (3 Dec): 27700, 2157,
  28992 and 7855 all say "UoM: m." (the Worker passes the record through unchanged).
- **One formatter.** `gridLabel` and `gridUnits` in `js/presentation.js` write tick labels, the "in metres"
  statement and the QGIS project's map units. `groupMetres` moved there; `js/mapsheet.js` re-exports it.
- **A checker written apart from the formatter** (`js/gridaudit.js`), so the outputs aren't marked by the code that
  made them. The ticks group carries `data-epsg`, `data-units`, `data-interval` and `data-ground` so a drawn sheet can
  be read back; the extent test is what catches whole kilometres ("5724 mN" is a thousand times outside the frame).
- **Ungrouped whole metres pass** (Rob: "not ideal, … not completely wrong"). **Comma grouping fails:** "5,724" reads
  as a decimal in Dutch and much of Europe.
- **Old runs:** no shim (Rob: only test runs so far). A run without `axis_units` gets "Run the screen again" on the
  sheet and series pages; the data pack refuses its grid project too.
- **Not covered:** a grid in feet. `gridUnits` refuses it and the checker can't read it; adding one (a US State Plane
  row) means adding its units to both files together.
- No replay gate: nothing here changes a check, a reach or an answer, and the CRS chosen is the same for the registry's
  real records.

## 3 Dec 2026 (afternoon): the guide, after Rob's read

- "The pencil beside the box" was wrong: the button is a shape. Now "the shape button to the left of the box".
- **A new section, "How your work is kept"** (Rob asked for the idea of cards and runs, in plainer words): a project
  holds sites, a site holds screens; each piece of work arrives as a card; a results card is a complete record of that
  screen and is marked out of date rather than changed; cards fold and reopen, and Sites and screens brings a screen
  back to the map. It uses the page's own words (project, site, screen, card); "run" isn't said, though run ids
  (R1…) still show in Sites and screens. Renaming anything on the page was not done: that's Rob's call.
- "Your work and settings" became "Projects and settings", since the list moved to the new section.

## 3 Dec 2026: attribution, a guide, and a planning-applications request (a user's feedback; Rob: "do these now")

A user testing Tobler asked three things: current planning applications near a site; a short guide to where each
tool is; and copyright statements, since Tobler uses Open Government Licence data.

- **Attribution (`js/attribution.js`).** Per source, in order: the publisher's own statement, verbatim, where the
  atlas records one (`get_dataset`'s `attribution`; the OGL asks for the provider's statement when it gives one);
  "© OpenStreetMap contributors (ODbL)"; the OGL's own wording ("Contains public sector information licensed under
  the Open Government Licence v3.0."), once, naming the publishers; anything else credits the layer and publisher
  with its licence as stated, "licence not stated" included. Canada's OGL isn't read as the UK's.
  - **The map:** the credits control now says who published what's on screen, the OGL wording if any of it is OGL,
    OpenStreetMap if any, and that each report has the sources and licences. It follows the findings drawn (cleared
    findings take their credits with them). Findings now carry `licence` for this; display only.
  - **The report:** an Attribution part under Sources and licences. It shows the licences' wording at once, then the
    publishers' own statements when the atlas answers (8 s per lookup, six at a time; a failure leaves the licence's
    wording). `window.__report.attribution` holds the lines.
  - **The data pack:** README.txt gains "Attribution (keep these with the data…)", and sources.csv an `attribution`
    column, from the same lookup the pack already makes.
  - **Not changed:** which data is used (`js/licence.js`), the sheets' one-line summary (it already says the OGL
    wording and points to the report), the run, the gate.
- **The guide (`js/guide.js`, `js/ws/guide.js`).** Seven short sections (give a site, change it, screen it, read the
  results, reports and sharing, other things to ask, your work and settings), as a fixed card with no model call.
  Opened by a ? beside the gear, a "How to use Tobler" link under the ways to start, or the analyst's new
  `show_guide` tool when someone asks how or where (one prompt line). The tool's result gives the analyst the guide's
  text whole (tool results clip long strings, so it has its own `resultFor` case, as `load_skill` does), and its
  description says never to describe a control the guide doesn't name. One guide card at a time. A test checks that
  every label the guide quotes is on the pages. Why not a help page or a manual: the user asked where things are, and
  a card in the conversation is where they're already looking; the analyst answering "how do I…" makes the guide
  part of the product rather than a document beside it. This is option B's "What can you do?" card from 1 Dec, in
  a different place.
- **Planning applications:** asked of the atlas (`docs/atlas-requests.md`, 3 Dec), alongside the atlas chat's own scan the same hour (`claude/planning-and-permits-scan-2026-12-03.md`). Nothing built.
- **Checked by:** `test/attribution.test.mjs` (6), `test/guide.test.mjs` (3), a new case in `test/datapack.test.mjs`;
  `scripts/browser-guide.mjs` (desktop and phone: the ?, the link, a scripted "where do I download the data?", the
  map's credits added and cleared); `browser-welcome`, `browser-ux`, `browser-run-card`, `browser-fixtures` (report).
  **Not checked:** the atlas's real statements in a live report (this workspace can't reach the atlas); a real phone.
- **Approximations (none changes an answer):** the map's credits name publishers of features on screen, not of
  checks that found nothing; the map gives the OGL's own wording, not each publisher's statement (those are in the
  report and the pack).

## 3 Dec, afternoon: KML and KMZ site files (a user's request)
- **Read by Tobler's own code (`js/kml.js`), not a library.** A site file needs placemarks only, and a new dependency
  needs Rob's go. About 150 lines: a small XML reader (no DOMParser, so the Node tests run the page's code) and the
  KML geometry rules. KMZ is unzipped with the fflate Tobler already ships.
- **Coordinates: WGS 84 by the KML standard** (OGC 07-147r2), like GeoJSON without a `crs`: not a guess, and with the
  registry it goes through the same EPSG:4326 plan ("already on WGS 84"). Heights are dropped, as for every site file.
- **What comes in:** Point, LineString, LinearRing, Polygon (holes kept, then filled by `placesFromFile` as for other
  files), MultiGeometry, gx:Track and gx:MultiTrack (as lines). A placemark mixing kinds is split into one feature per
  kind, areas first, named "Name (area)", "Name (line)", and that's said. Properties: name, description (HTML
  balloons as plain text, 500 characters), ExtendedData Data and SimpleData, and the folder path as `folder`.
- **What doesn't, and is said on the card:** image overlays, 3D models, placemarks with no shape, and network links.
  Links are never followed: that would be Tobler fetching an address from the person's file.
- **One layer per KML file**, not one per folder; the folder goes into each feature's properties. Folders as layers is
  easy to add if real files want it.
- Tested: `test/fileimport.test.mjs` (4 new tests, fixtures `sites.kml`, `prefixed.kml`, `redline.kmz`) and
  `scripts/browser-sitefile.mjs` (KML dropped, KMZ picked; desktop and phone). Not tested: real Google Earth or My Maps
  exports beyond the hand-written fixtures.

## 3 Dec, evening: the first briefing, faster (Rob: "yes please proceed")
Rob's first live briefing: about 5 minutes to download the 92 MB model, then about 15 minutes to voice it; fine once
made. Three changes, all in the page, no `worker/` change and no new dependency.
- **The workspace fetches the model ahead** (`js/ws/voiceprefetch.js`, `prefetchVoice` in `js/voiceclient.js`): 15 s
  after load, when the browser is idle, a worker downloads and checks the files into the same Cache Storage, with no
  model started. A desktop only, not with data saver or a 2g connection, not with the voice off, not when already
  cached. `CONFIG.prefetchVoice` switches it off. A 93 MB download for a visitor who never watches a briefing is the
  cost; Rob chose that over waiting on the report page.
- **Several threads** (`coi-sw.js`, `js/isolate.js`): onnxruntime needs SharedArrayBuffer for threads, which needs a
  cross-origin-isolated page (COOP same-origin + COEP require-corp). GitHub Pages can't send headers, so a small
  service worker of Tobler's own (not the coi-serviceworker package) adds them to report.html and video.html
  navigations and to the voice's two worker scripts, and answers nothing else. First visit: register, reload once;
  after that no reload. A loop is impossible (one try per page per session). If the threaded start fails, the voice
  starts again on one thread. `?isolate=0` skips it for a visit; `CONFIG.isolate = false` unregisters it everywhere.
  The workspace isn't isolated (its many cross-origin loads stay as they are). Up to four threads.
  Measured here (2 cores, stand-in model): one thread 1.14× real time, two threads 0.73×, 1.56–1.68× faster. A
  four-core laptop should do better; not measured.
- **Saying how long, and that leaving loses nothing:** after three timed clips the report's button reads
  "voice 40%, about 4 min" and the briefing page "…, about 4 min left" (`secondsLeft`, `leftWords`: words left at the
  measured 2.36 words a second × this device's speed, rounded as a person would say it). The tooltip and the briefing
  page say each sentence is kept as it's made. With the report tab in the background its title reads
  "Voicing 40% · …", then "✓ Briefing ready · …", and goes back when the person returns. No browser notification
  (it needs a permission prompt); held until the new speed is seen.
- **Not known yet:** why Rob's run was so slow (about 9× real time against 1.1× here). Most likely the tab was in the
  background (browsers lower a background tab's priority, laptops on battery more so) or the report and briefing
  pages were voicing at once. The status line on the briefing page says the speed; worth reading next time.
- **Test harness:** `browser-voice`, `browser-video` and `browser-fixtures` wait for the report page to settle before
  writing to it (it may reload once). `browser-voice` answers tobler-api's attribution lookup with 503 rather than
  counting it as an error (it failed on main for that). New `scripts/browser-voice-speed.mjs` serves the repo over a
  real local server, which a service worker needs.

## 3 Dec, night: Safari hung on the threaded voice
Rob, in Safari: the report's button reached "voice download 100%" and stayed there; the briefing played two seconds
and then waited for sentences that never came. No error, so the one-thread fallback never ran. The likely cause, not
reproduced (WebKit can't be installed in this workspace): a WebAssembly runtime whose helper threads can't start
waits for them forever instead of failing.
- **A watchdog** (`js/voiceclient.js`): the worker says "downloaded" once the files are in hand; the model must start
  within 60 s of that (`CONFIG.voiceStartSeconds`), and the first sentence within 120 s (`voiceFirstClipSeconds`). A
  threaded voice that misses either starts again on one thread for the rest of the page; a single thread that misses
  either gives up, and the briefing plays silent with captions and says the voice stopped responding.
- **Safari and every iOS browser use one thread** (`isWebKit`), until threads have been seen working there.
- Tested: `npm test` (a new test of the browser rule); `browser-voice-speed` 20 of 20, including a threaded start
  made to hang (the test server patches the worker), which restarted on one thread and voiced all 20 sentences;
  `browser-voice` 18, `browser-video` 99. Not tested: Safari itself, and a single thread that hangs.

## 3 Dec, night (later): threads never ran on asktobler.com
Rob's Chrome showed the briefing at `asktobler.com/video?…`: the host drops ".html", and `coi-sw.js` only matched
`report.html` and `video.html`, so the live pages were never isolated and the voice stayed on one thread (no
"(N threads)" on the line; 9.3× slower than real time on his Mac, 8.4× in Safari). It now matches both forms.
`browser-voice-speed` serves the pages without ".html" too and checks the briefing is isolated there (21 of 21).

## 2 Dec 2026 (night, latest): the briefing's voice, with no GPL code (Rob: "go with your suggestion")

- **Why not kokoro-js.** Its text-to-sound step is the `phonemizer` package: labelled Apache 2.0 on npm, but it is
  eSpeak NG compiled to WebAssembly, and eSpeak NG is GPL 3.0 or later. Shipped to visitors' browsers in a
  commercial product that brings GPL obligations, and enterprise buyers' legal reviews flag GPL in the supply chain.
  Rob asked whether a separate repo would wrap it; it can, if the separation is real (own module, own thread, text in
  and phonemes out), but it's an interpretation, so he took the GPL-free route.
- **Text to sounds in code (`js/g2p.js`).** British English: Tobler's lexicon (`catalogue/lexicon.json`, names the
  dictionary lacks or gets wrong) → misaki's British gold and silver dictionaries (`data/voice/en-gb.json`, built by
  `scripts/build-voice-lexicon.mjs`, pinned to one commit, Apache 2.0; 197,000 words, 5.7 MB, 1.5 MB gzipped, fetched
  only when voicing) → misaki's -s/-ed/-ing rules → a compound split (OpenStreetMap) → rough spelling rules, first
  syllable stressed, every such word listed in `unknown` so it can be added and heard. Capitals are spelt (HGV), road
  numbers said digit by digit (A836), digits as numbers. "the" and "to" take their vowel form from the next word's
  own first sound. Homographs a briefing can say (close, live) are settled by rule; misaki uses spaCy for that.
  Every sentence of every fixture briefing comes out with no word left to the spelling rules (a test).
- **The model, in a worker (`js/voiceworker.js`, `js/kokoro.js`).** onnxruntime-web 1.31.1, WebAssembly only, MIT,
  vendored in `js/vendor/ort-1.31.1/` (15 MB). Not 1.22, which kokoro-js pins: 1.31 voiced the same sentence 1.8×
  faster here. Model and voices from `CONFIG.voiceBase` (the atlas's folder, 2 Dec night), each file checked against
  the manifest's SHA-256 and kept in Cache Storage ("tobler-voice"); a file that doesn't match is thrown away. One
  thread: GitHub Pages can't make a page cross-origin isolated. WebGPU isn't used: the hosted model is 8-bit, which
  WebGPU runs poorly; the fp32/fp16 files would be 170 to 330 MB more (Rob's call, later).
- **Speed, measured (2 Dec night).** The same 8-bit model through WebAssembly on this workspace's 2.3 GHz Xeon: 1.2×
  slower than real time on one thread with 1.31 (2.2× with 1.22); headless Chrome voiced Bloco 6 (20 sentences) at
  1.3×. A laptop core is faster; a phone slower. Not measured on a real laptop or phone: the page now says the speed
  on the device it runs on.
- **How it plays (`js/voiceclient.js`, `js/videopage.js`).** Clips are made per sentence (so a caption is exactly what
  is said) and kept in IndexedDB by voice and phonemes. On a desktop the report page voices the briefing in the
  background (`voiceAhead`), with the Watch button showing "voice N%"; Watch briefing then plays at once, and the
  three-minute cap is checked on the clips' real seconds (the briefing is rebuilt with `secondsOf`, which can only
  trim more concerns). Opened directly, the page voices as it plays and waits ("Waiting for the voice") when it's
  behind, rather than running ahead silent. On a phone a button asks first ("Turn on voice (93 MB, once)"). If the
  manifest doesn't answer within six seconds, the briefing plays silent with captions from the start and says why.
  Lily by default; Lily, Daniel or no voice from a menu, remembered. The two stings from the lab (made in code, no
  licence) play under the title and the end card, a little under the voice; with the voice the first scene waits
  2.2 s and the last holds 4.5 s, as in the lab.
- **Stamping a worker.** A module worker doesn't read the page's import map, so the page passes the worker stamped
  URLs from `import.meta.resolve`, and `scripts/stamp.mjs` now follows `import.meta.resolve("./x.js")` into the graph.
- **Checked by:** `test/voice.test.mjs` (10); `scripts/browser-voice.mjs` (18, with a local stand-in for the hosted
  folder: kokoro-onnx's 8-bit export of the same weights, its input named `tokens`, which `js/kokoro.js` handles);
  `browser-video` with the voice's host blocked (plays silent and says why). **Not checked:** the hosted files
  themselves from a browser (this workspace can't reach data.asktobler.com); how it sounds. The `voice-samples`
  Action runs the hosted model through the page's code on two briefings and every lexicon name, transcribes them back
  with Whisper and commits a page for Rob's ear (`eval/voice-samples/<date>/`).
- **Found on the first samples run (fixed the same hour):** the hosted folder's `config.json` is 44 bytes (the model
  type only); the phoneme vocabulary is `tokenizer.json`'s `model.vocab`. The browser check's stand-in had a
  `config.json` with a vocabulary, so it hid this; the stand-in now has the hosted folder's shape, and
  `vocabOf` in `js/kokoro.js` reads it (tested). The first push (`8e0cffa`) would have played silent with "the voice
  didn't start" on the live site until this one.
- **Approximations (none changes an answer):** the spelling rules are rough; lexicon entries for Scottish names are
  guesses until heard ("Loch" as k, since misaki maps eSpeak's x to k; the samples page has both); "St" is read as
  "Saint". The words-a-minute estimate (150) is used until clips exist; the samples measure the real rate.

## 2 Dec 2026 (night): the CAP kinds in the OpenStreetMap copy's spec (version 2)

- **Added** (agreed by Rob with the atlas, `claude/cap-data-reply-2026-12-02.md` in the project): `telecoms mast`
  (utilities), `port` and `ferry terminal` (transport), `police` and `fire station` (community), and `minor road` in a
  new seventh group, `minor-roads`. `keep_tags` gains `iata`, `tower:type` and `communication:mobile_phone` as asked,
  plus `harbour` and `industrial`: the reader sorts features back into kinds by their tags, so every tag a kind matches
  on has to be kept (the spec test checks it). Nothing asks for these kinds yet; CAP will.
- **The mast rule, pinned:** (`man_made` mast or tower) with `tower:type=communication`, or anything with
  `communication:mobile_phone=yes`. `man_made=mast` alone also catches lighting and monitoring masts (about 6,500 in GB).
- **`port` drops `landuse=port`**: it matches nothing in the UK, NL or AU.
- **Minor roads are read in a small box first** (`firstKm: 2` on the kind, in `osmAnswers`): 2 km out, and only if that
  holds none, again at the check's own reach. A first read that finds roads says `fetched_km: 2`, so a check reaching
  further reports the shorter distance, never "none" beyond it. Why: a 40 km box in London holds about 245,000 minor
  roads against the reader's 20,000-a-group cap. A test keeps them out of any check that reads main or B roads.
- **Not changed:** every existing kind reads exactly as before (the wrapper only re-reads `firstKm` kinds). The replay
  gate wasn't run: no check reads the new kinds, so no answer can change.

## 2 Dec 2026 (night, later): the briefing's model trial (plan order: town, trial, voice)

- **What's tried.** Haiku proposes short spoken joins in front of code's sentences; code decides what survives
  (`scripts/briefing-joins.mjs`). A join is at most six words and holds no number or quantity, name, negative,
  place word, word that weighs a finding, or content word from the record (function words like "that" don't count);
  at most one per scene, never on a scene's first sentence, the closing scene or the two honesty lines ("too little
  could be checked", "not checked doesn't mean nothing there"). The joined script must pass `briefingcheck` and the
  three-minute cap, or joins come off from the end. A join goes before an ordinary first word with a comma and a
  lowered letter, and before a name with a colon, so captions never lower a name.
- **Why joins and not a rewrite.** A model that rewrites a sentence can move a fact; one that only adds connectives
  can't, and code can prove it. The alternative (the model writes the whole script, code checks it) puts the check on
  the critical path for every number. This is the "polish layer" Rob asked for, kept to what a check can bound.
- **Model settings.** Haiku 5.5, no thinking, max_tokens 1500 (the answer is a short JSON list), called directly from
  the Action with the Actions key; nothing goes through the Worker and nothing in the product calls it.
- **First run, read before Rob saw it:** joins landed on Rob's closing lines and "Worth knowing" / "Put simply" went
  in front of findings (a soft rating). Both are now refused; the run was repeated over the same folder.
- **Result (second run):** 3 to 5 joins kept per fixture, 1 to 3 seconds longer, every joined script passes; about
  10,000 tokens. Blind page at `eval/briefing-trial/2026-12-02/` with `key.json`. It ships only if Rob picks it.
- **Rob's verdict (2 Dec, 19:59): he couldn't tell A from B.** The joins didn't win, so they don't ship: the briefing
  stays written wholly by code, with no model call and no `worker/` change. The script and its Action stay for a later
  trial if the script's shape changes (for example once the voice gives real timings).
- **Seen on the way:** a mistyped address under a folder (`/eval/breifing-trial/`) gets GitHub Pages' 404, which is a
  copy of the workspace with relative paths, so it draws unstyled with a large black circle. A plain "page not found"
  with a link home would be better; on the enhancements list, not built.

## 2 Dec 2026 (night): nearest town from GeoNames (known fault 5); the briefing says it (Rob: "whole world")

- **The data.** GeoNames' cities1000 (CC BY 4.0, commercial use allowed, credit GeoNames), every populated place of
  1,000 people or more, built by `scripts/build-towns.mjs` into `data/ref/towns/`: 5° cells (`<x>_<y>.json`, rows of
  lon, lat, name, country, population; each cell names its own countries) and `index.json`. Left out: PPLX (sections
  of a place, so Livingston and not its districts), and abandoned, destroyed, historical and religious places. Country
  names are Natural Earth's spelling (through ISO alpha-3), so `summaryLine` doesn't add "(United Kingdom)". About
  107,000 towns, 4.2 MB in 800 cells; the largest cell is 216 KB (89 KB gzipped); a UK site loads one or two cells.
- **Built by an Action.** This workspace can't reach geonames.org, so `build-towns.yml` (by hand) downloads, builds,
  re-stamps and commits to the branch it ran on. The layer was tried here on a 2022 copy of the same file (the
  `all-the-cities` npm package, read as data) and not committed.
- **The lookup.** `nearestTowns` in `js/reference.js` loads the site's own cell, then any neighbour whose edge is
  closer than the third town found (two rings at most). Null if the layer can't load; `describe` then falls back to
  Natural Earth as before. Measured from the site's centre (or the point), as before. `describe` adds
  `towns_source`; the place card's source line credits GeoNames when it's used; README credits it.
- **Results on the 2022 copy:** Almondvale Livingston 1.8 km (was Edinburgh, 19.9 km); Scoop Hill Moffat 6.5 km from
  the centre (was Dumfries, 26.8 km); a point in Linlithgow, Linlithgow 400 m (was Edinburgh, 24 km); Granary
  Scalloway 18 km; Bloco 6 Soio (Angola) 57.5 km; Dogger Bank Flamborough 157 km.
- **Stamping.** `scripts/stamp.mjs` stamps `towns/index.json` only; 800 cells listed would add ~50 KB to every page.
  A cell cached for ten minutes past a rebuild still reads right because it holds its own country names.
- **The record.** A screen's `site` gains `nearest_town` (name, country, distance_km, from "centre", source) only
  when the town came from GeoNames. The `summary` string the analyst reads changes too, so this goes through the gate.
- **The briefing (lines 1.3, skill 1.3-draft).** The site scene says "The nearest town is Moffat, about six and a half
  kilometres from the middle of the site." Only from a record whose `nearest_town` is from GeoNames, in the site's own
  country, and within 30 km (`TOWN_MAX_KM`); the card shows "Moffat, 6.5 km". `briefingcheck.js` still fails any
  "nearest town" sentence unless the record holds that town from GeoNames. Older records (all five fixtures) say no
  town. The sentence adds about 14 words, which on the busiest runs may trim a concern at the three-minute cap.
- **Approximations.** Distance from the centre, not the edge: for a 57 km² site the edge can be several kilometres
  nearer, which the words say. GeoNames' populations vary in date and quality ("Barnsbury, 10,000"); a place just
  under 1,000 people isn't a town here. Both can change which town is named, never a check or a flag.

## 2 Dec 2026 (late evening): warmth in the briefing, in code (Rob: "yes on warmth")

- **Wordings.** A line in `skills/video-briefing/SKILL.md` may now be a list of wordings with the same slots (lines
  1.2, skill 1.2-draft). `wordings()` in `js/briefing.js` picks one from a hash of the run's id and site name plus how
  many times that line has been said, so the same record always gives the same script, different runs sound
  different (six run ids on Scoop Hill: at least four distinct scripts, tested), and a line said twice running
  changes wording (two concerns in a row never open the same way, tested). The first wording of each is the old line.
  Twelve lines have two or three wordings; `close` stays a fixed sequence, and Rob's closing lines are unchanged.
- **Links between scenes.** Each topic scene opens with "Starting with …", "Next, …", "Turning to …" or "Moving on
  to …", naming only the scene's topics (already its title). It replaces the old bare "{topic}." line.
- **Facts untouched:** every wording holds the same slots (tested) and no figure (tested); the checker doesn't read
  patterns, so it judges every wording the same way; 33 planted faults still caught.
- **The cost, under the three-minute cap:** the links add about three words a scene, so long runs lose one or two
  more concerns at the end (Scoop Hill 2 → 4, Granary 9 → 11, Hackney 0 → 2; Bloco 6 none). Wordings longer than the
  old line were cut back to its length so the links are the only real cost.
- **Also fixed:** a run with every check answered said "Every check was answered." twice in a row (stats, then the
  not-checked scene); the second now reads "Nothing went unanswered."
- **Checks:** `npm test` passes (`test/briefing.test.mjs`, 18); `browser-video` 91 of 91, desktop and phone.
  No gate: nothing a screen reads, fetches or judges changed.

## 2 Dec 2026 (evening): the briefing after Rob's first look (Rob's notes, on a 24-inch screen)

- **Rob's notes:** it opens and plays smoothly and "shows the absolute potential"; the closing line didn't read
  naturally; "3.86 kilometres" is too exact to say; and a run with 17 checks not answered, because OpenStreetMap was
  failing, said nothing to suggest an outage rather than a real gap.
- **Rounded speech, true cards (Rob's ruling, which changes the afternoon's "the number said is the number shown").**
  The card keeps the record's figure. The voice says it to two significant figures and says "about" when that changes
  it: "3.86 km" is "about three point nine kilometres"; "231 m to 482 m" is "about two hundred and thirty metres to
  about four hundred and eighty metres". Counts are never rounded. `speechFigure` and `sayRounded` in `js/units.js`.
  Guards, all in code: a distance is said as shown if rounding would move it into another band of the distance ladder
  (2.04 km isn't "about two"); metres that would round to a thousand stay as shown; two heights that would round to
  the same figure are both said as shown. Rob's own example rounded 482 to 500; two significant figures gives 480,
  which keeps the rule one rule.
- **How it stays honest:** `js/briefingcheck.js` works out two significant figures with its own arithmetic and
  accepts a spoken figure only if it is the card's figure with no "about", or that rounding with "about". It also
  checks the band. Six new planted faults (the wrong way, harder than the rule, rounded without "about", "about" on an
  exact figure, the wrong band, a service blamed for one failure) are caught, 33 in all.
- **Outage or gap (Rob: "if the not checked is high… there may be a network issue"; only in one place, so the
  briefing alone).** Each not-checked check already carries its reason in code: `failed` is a source that didn't
  answer; `no_source`, `pending`, `licence` and `partly` are gaps in Tobler's data. When three or more failed
  (`FAILED_HINT`), the not-checked scene says how many, names the source when they share one (OpenStreetMap is read
  from the reason, as its checks carry no dataset), and adds "That's usually temporary, so it's worth running the
  screen again later." The check counts `failed` from the record. Bloco 6: "Twelve of them because OpenStreetMap
  didn't answer."
- **The closing line, Rob's pick (a):** "Tobler measured every distance and count from published data. AI wrote the
  short descriptions of each finding." The end card's small print matches.
- **Seen while looking into the 17:** Newlands Hill replayed live twice the same afternoon (`try-requests`): 7 of 42
  not checked both times, Tobler's OpenStreetMap copy answered every kind it holds, and only existing wind turbines
  (not in the copy) went to Overpass and failed. The Bloco 6 fixture's twelve failures read "Tobler's copy of
  OpenStreetMap couldn't be read (Load failed)", which is Safari's wording for a fetch the browser refused. Rob's 17
  is most likely the copy not being read in his browser, not the servers. Not fixed; a lead (with known fault 19).
- **Approximations, none of which changes an answer** (no check, run or record is touched): the threshold of three
  is a judgement; a failure partly from one source and partly from another names none; "partly" checks aren't
  counted as failed even when one of their sources failed.
- **Checks:** `npm test` passes (`test/briefing.test.mjs`, 17); `browser-video` 91 of 91, desktop and phone.

## 2 Dec 2026 (afternoon): briefings, built in code (Rob asked; from the lab's `pushpingeo/tobler-video`)

- **Asked:** bring the lab's narrated video briefing into Tobler: after a screen, watch a two-to-three-minute
  walk-through from the report, and later ask for an MP4 by email. Rob's decisions that morning: watch in the page
  first; Kokoro voices (Lily, Daniel) later; units follow the person; the email and the MP4 are held.
- **Rob's ruling on invariant 10:** the briefing's map is a **display, not an output**. It is drawn in Web Mercator
  like the workspace map and shows no coordinate, grid, tick or scale. If one is ever wanted it goes through
  `projectorFor` like the map sheets. A test in `test/invariants.test.mjs` keeps `js/videopage.js` free of them
  (added with his say-so).
- **The change from the lab's design, agreed by Rob: code writes the script; no model call.** The lab had a model
  write the scenes and code check them afterwards. A separate agent reviewed that cold: a check after the fact proves
  the numbers, not the sentence ("nothing else within 1.6 km" passes a number check), the place words were the
  model's, and every viewer of a shared link could spend a call and get a different script. Lesson 3 says the same.
  So `js/briefing.js` builds everything from the record: which scenes, which flags in which scene, each card and
  every sentence, from sentence patterns kept as data in `skills/video-briefing/SKILL.md` ("Lines"). The same record
  gives the same briefing for everyone; nothing is stored, nothing travels in the link, the Worker isn't touched.
  A model writing the joins between fact sentences is a later trial, to be compared blind by Rob; it ships only if
  it wins.
- **The number said is the number shown.** `sayDist`, `sayArea`, `sayHeight` in `js/units.js` turn the card's own
  text into words ("1.59 km" is "one point five nine kilometres"), so there is no second rounding and no "about" or
  "nearly". This is stricter than the plan of that morning, which kept those words with rules; the lab's three loose
  roundings can't happen at all now.
- **Where a flag is:** `placeParts` in `js/relevance.js` gives the same answer as `placeWords` in parts (on, edge,
  search area, away with its distance), so a voice can say the figure in words. One decision, two wordings; a test
  holds them in step on every flag of every real-run fixture.
- **Left out on purpose:** the nearest town (known fault 5; it returns when the town list is fixed), the coast, how
  the outline arrived (it names the person's file), and any rating. A name is said only when it's a real name; a
  concern is said whole or not at all.
- **The check** (`js/briefingcheck.js`) reads a briefing back against the record with its own reading of numbers
  from words, and the page won't play one that fails. 28 planted faults (a looser number, a swapped distance, an
  absence claimed, a softened not-checked card, a dropped flag…) are all caught (`test/briefing.test.mjs`).
- **The page:** `video.html`, `js/videopage.js`, `css/video.css`, opened by Watch briefing on a screen's report
  (`videoLink` in `js/share.js`). The stage is 1920 × 1080 and scaled to the window; on a phone the caption and the
  cards are also under it as text. It pauses in a hidden tab. If the basemap doesn't load it plays on a plain
  background and says so. The OpenFreeMap and OpenStreetMap credit is on the map and the end card.
- **Approximations, none of which changes an answer** (no check, run or record is touched): scene lengths come from
  the words at 150 a minute until a voice gives real timings; a name of one word ("Kinetica") is treated as a kind
  of thing and not said (the card still shows it when it has a capital inside, not otherwise); the locator is
  skipped for a country more than 70° wide and for a site whose centre is in no country; a run over three minutes
  loses concerns from its last flags backwards.
- **Not done:** voice and stings; the MP4 by email; a portrait layout for phones; the model trial.
- **Checks:** `test/briefing.test.mjs` (15); `scripts/browser-video.mjs` (91 on the five fixtures, desktop and phone).

## 2 Dec 2026 (morning): a vague place moves the map there (`show_area`; Rob asked)

- **Asked:** "im looking to located a housing development in north london" got two questions and a still map. Rob:
  the map should go there, so the person can see it and refine by eye. Zoom straight away, don't offer.
- **Built:** a view-only tool, `show_area` (`js/placetools.js`): the map goes to a found candidate or a place and
  nothing is made. The page's side is `host.showArea` (`js/ws/host.js`), which is `fitTo` with a closest zoom of 14.
  One line in the conversation prompt (`js/converse.js`) says when: somewhere real but too wide or vague to be a
  site. Places are still built only by `make_place`, which keeps its own strictness.
- **The rule that must hold is in code (lesson 1):** on a map with no places it moves at once. With a place on the
  map it moves only when the person's own message asks (`SEE_WORDS`: zoom, show, go to, take me…); otherwise it
  returns `map_moved: false` and the analyst offers. Nobody's view of their site is taken unasked. A place by name
  is always shown.
- **How the view is sized:** the candidate's outline; else Nominatim's own box for the result (now kept on the
  candidate as `view`, for display only: a box never decides membership, invariant 2); else its own shape; else a
  circle round its centre, 15 km for a wide kind (region, county, district, borough, city), 5 km otherwise. The
  result says which (`view_sized_by`), so the reply doesn't claim an extent the source never gave.
- **Tried live** (`try-requests` on the branch, 5 conversations, once each): north London (twice), "near Leeds" and
  "in the Fens" each found the place, moved the map, placed nothing and asked for a street, a postcode or a drawing.
  "Screen a 5 ha housing site at Kingsfield Road, Linlithgow" still built the site and stopped at its plan card. A
  second turn, "somewhere in Enfield, about 4 hectares off the A10", moved the map to the A10 in Enfield and asked
  which stretch.
- **Approximations, none of which changes an answer** (no place, check or run is touched): North London and The
  Fens come from Wikidata as a centre only, so the view is a 30 km circle, not their extent (the Fens are about
  100 km wide); `SEE_WORDS` is a word list and will miss some ways of asking; the wide-kind list is a word list too.
- **Seen and not fixed:** the Fens reply said "Suomi-free East Anglia" (Nominatim's first hit for "Fens" was
  Finland, and the analyst made a joke of it); the A10 search in Enfield took 35.7 s in `find_place` with `kind`.
- **Checks:** `test/data.test.mjs` (the tool); `scripts/browser-showarea.mjs` (the page, desktop and phone).

## 2 Dec 2026 (small hours): the welcome card's examples, chosen from the logs and live replays (Rob asked)

- **Asked:** a sensible set of example prompts: the Livingston warehouse left the analyst asking where, and should
  Scoop Hill be the described place instead?
- **From the logs** (68 sessions, 20 to 29 Nov): "on the edge of" a town made the analyst ask which edge in five of
  six tries (Linlithgow housing, Livingston warehouse). A named site with a mapped outline ran straight through
  nearly every time (the Oracle campus in Linlithgow, 12 ha, Rob's own test).
- **Tried live** (`try-requests`, 2 Dec, 27 conversations, each with "Yes, go ahead"). Every one reached its plan
  card in the first turn; none asked a question. What differed was what was found and how much could be checked:
  - Oracle campus, solar (2 of 2: the mapped outline, 12 flags, 5 of 47 checks with no data); for housing (1 of 1).
  - The Droves (2 of 2: the Planning Inspectorate's own boundary, 9.3 km², high confidence).
  - Newlands Hill (2 of 2: a 10 km² square from the offset, medium confidence).
  - Scoop Hill by coordinates, latitude and longitude (3 of 3) and grid reference NY 155 985 (2 of 2: converted
    through the EPSG registry, a 57 km² square).
  - **Scoop Hill by name** (2 tries): once the NatureScot proposals layer gave the real 55 km² outline; once the
    search took 27 s, returned only an OpenStreetMap hill top, and the screen ran on a default search area.
    `find_place` said nothing about a layer not answering. A fault for the plan; it is why Scoop Hill stays the
    coordinates example and isn't the described one.
  - Kirkton Energy Park by name (1 of 1: real outline; the World Heritage Site on the site is flagged, which is
    what it was refused on). Held back from the pool: same layer, same risk, one run.
  - Ravenscraig for housing (1 of 3 found the mapped outline; twice a low-confidence search area). Out.
  - Whitelee (found, but "repowering" wasn't read as what's planned), Cockenzie and Rugeley ("power station" in the
    name was read as a second thing planned). Out.
  - Outside the UK (Évora, Reventazón, Rudine, Zuid-Beijerland, Dubbo, Lancaster in California): all placed and
    screened, all "insufficient evidence", with 3 to 15 checks unanswered of 10 to 23. Out of the welcome card
    until a country has its data. This drops the two IFC examples (Rob's 22 Nov rule was one per scale).
- **The pools now:** described places: the Oracle campus for a solar farm and for housing, Newlands Hill, The
  Droves. Coordinates: Scoop Hill in latitude and longitude, and the same place as a grid reference. "Refused" is
  out of the Scoop Hill wording until a screen surfaces what it was refused on.
- Tested: `npm test`; `browser-welcome` (22 pass). No gate: nothing a screen reads changed. All six strings
  in the pool were replayed exactly as written.

## 2 Dec 2026 (just after midnight): the slider dims the map beyond its distance; greyed flags say why
- **Rob, after trying the one-slider filter:** stopping the slider anywhere should mask the map as the old
  inside/outside buttons did, and flags "just appeared greyed out for some reason".
- **The map is dimmed beyond the slider's distance** at every stop short of the furthest (`paintMask` in
  `js/ws/map.js`): the world with the site grown by that distance cut out, from the same buffer the rings use, so the
  dimming starts on a ring. At the furthest stop nothing is dimmed, as before; at the first, everything outside the
  site, as before. The rings stay. The furthest stop is the slider's own last step, so it holds in miles. Buffers are
  kept per run and distance (`reachShape`), so dragging back and forth buffers each step once. Display only.
- **The slider on a card whose run isn't the one on the map** now puts that run there first (the scope buttons did;
  the slider used to do nothing to the map).
- **Greyed flags were by design** (all of a flag's evidence is beyond the slider's distance) but the reason was only
  a hover tooltip, which a phone doesn't have. The line over Re-assess now says it: "The flags were written for
  findings up to 50 km. 2 are greyed: their evidence is all beyond 1 km."
- **Left as is (Rob: "I guess that's logical"):** the flags themselves change only on Re-assess.
- **Tested:** `npm test`; browser checks run-card (two new assertions), units, budget, study, search-area, sheet, ux,
  cards and outofdate, desktop and phone; the 1 km screenshot looked at. **Not tested:** the other browser checks;
  a real phone; a live run; a very detailed outline (each stop buffers it once, as the rings already do).

## 1 Dec 2026 (near midnight): the welcome card's ways to start (Rob: "I like A")

- **What Rob asked:** fewer canned prompts on the landing panel, more room, and a way to show what else Tobler takes
  (coordinates, drawing, files, services). Three options were drawn on a design canvas; he picked A.
- **Built:** the three quoted examples are replaced by four rows, each a way to give a site, each doing what it says:
  "Describe a place" and "Paste coordinates" send the quoted example on their second line; "Draw it on the map"
  opens the drawing tools; "Use a site file" opens the file picker (its line also says an ArcGIS service address can
  be pasted in the box). `index.html` (`.starts`), `css/workspace.css`, the click handler in `initChat`.
- **Examples:** `pickStarts` in `js/examples.js` picks one described place from local, regional and global together
  (six today) and one from the profile's new `examples.coordinates`. The described place shown last is remembered
  in the browser (`lastExample`) and left out next time, so a reload always shows another. Rob had only ever seen the
  same three: those were the page's own text, and each slot had a pool of two.
- **Scoop Hill by coordinates (Rob: relax "undecided only" for it).** Refused 5 Feb 2026, never built, decision
  public. "Screen the refused Scoop Hill wind farm site: about 57 km² centred on 55.2734, -3.3316": the coordinates
  are the planning appeals record's (DPEA WIN-170-2008), about 700 m from the middle of the boundary's extent; the
  area is the boundary's (56.7 km²) rounded. **Approximation:** the example screens a 57 km² square, not the real
  boundary, so its distances and "on site" findings differ from the gate's R6 run.
- **Tried live** (`try-requests`, twice, with and without the scheme's name): coordinates read in code, a 57 km²
  square made, the plan card, then the screen. It flags the SSSI on the site (Dryfe Water), ancient woodland, flood
  zones, scheduled monuments, pipelines; landscape and wild land in range. **What it doesn't surface are the two
  grounds of refusal as the decision states them:** the Eskdalemuir seismic array (Tobler has no check for
  safeguarding zones) and local landscape (Scotland's Local Landscape Areas aren't in the data; listed as not
  checked). Rob should know this before the example is shown to anyone as "check it against the decision".
- **On a phone** the half-height sheet showed under two rows, so there the rows come straight under the headline,
  tighter, with the draw and file rows as titles only, and the paragraph follows them. Three rows show; the fourth
  peeks.
- **A rule broken, said plainly:** this chat opened `eval/replay/R6/expected.json` before it had the repo's
  CLAUDE.md (the comparison Rob asked for). Nothing a screen reads was changed here, so nothing was tuned to it, but
  this chat shouldn't work on checks or skills for that site. The comparison above is from the gate's own report
  (`gate-r-merged`: R6 4 of 4 with a check; one must fact not checked, two with no check) and the live run.
- **Not built:** the "What can you do?" guide card (option B's, offered as a quiet link under the rows).
- Tested: `npm test`; new `scripts/browser-welcome.mjs` (22 pass, desktop and phone: the rows, the reload, each
  row's action, the example sent word for word with the coordinate note); `browser-run-card`, `-sheet`, `-ux`,
  `-loading`, `-coords` pass. Not run: the other thirteen browser checks (none reads the welcome card). No gate:
  nothing a screen reads, fetches or judges changed. Not seen: a real phone, Safari, a screen reader.

## 1 Dec 2026 (night, later): the distance filter is one sentence and one slider
- **Rob's pick (option A of three mocked up in chat).** The filter block was two scope buttons, a label, a slider
  and a small "Nearest: …" paragraph. It is now a sentence ("12 findings within 5 km", with "2 on site" at the
  right) over the slider, with "On site" and the furthest reach under its ends.
- **The scope buttons are gone.** "Inside the area only" was already the slider at 0 km for an area
  (`paintReach`), so the slider's first stop does that job: the outside dims and the rings go, as before.
  Dragging to it doesn't re-fit the map (the button did); the header's zoom does that.
- **The small text is gone,** nearest-by-topic and the "lies within N wide areas" line with it: flags, checks and
  the feature lists below carry both. Wide areas still aren't counted as findings. `nearestByTheme` stays in
  `js/ntrrun.js`, unused by the card.
- **Zero keeps its qualifier:** "Nothing found within 1 km in the sources checked", never a bare 0.
- **A run screened inside the area only** has nowhere to slide to: no slider, the note as before, and the count as
  "n findings inside the area or touching its edge".
- **The slider's `aria-valuetext`** is the sentence, so a screen reader hears "12 findings within 5 km", not "4".
- **Open report and the link button** are the same height: the row stretched nothing (`align-items: flex-start`)
  and the icon button has less padding. Now `stretch`.
- **Tested:** `npm test`; browser checks run-card (rewritten for the slider's first stop), budget, units, study,
  search-area, sheet, ux, cards and outofdate, desktop and phone; the filter and button-row screenshots looked at
  on both. **Not tested:** the other browser checks (choice, coords, draw, epsg, loading, osmcopy, service,
  sitefile), which don't touch the run card; a real phone; a screen reader; a live run.

## 1 Dec 2026 (late night): a CAP check scoped, nothing built (lab chat with Rob)
- **What:** a draft method and build notes for a fourth skill, CAP (communication, access, proximity), in
  `docs/cap/`. Docs only: no skill folder, no check, no code, nothing wired in. The data it needs is asked of the
  atlas in `docs/atlas-requests.md` (1 Dec, night).
- **Rob's calls:** the C is communication, not constraints. The airport and port lines may look past 50 km, from a
  small world list, which is a read of a list and not a wider fetch. Straight-line distances for a first version,
  labelled, with published travel-time grids beside them where the atlas can serve them. Mobile coverage from an
  open 1 km modelled grid, plus the nearest mapped mast as supporting evidence.
- **Judgement calls in the draft, for the Tobler chat to accept or change:** no decision line and no "remote"
  class; a point is accepted (the developable area refuses one); a switched-off network is reported from a table by
  country, because the coverage grid never shows coverage going down; 3G and 2G stay "not checked" until that table
  exists.
- **Not tested:** nothing to test. The draft's rules block parses and its `checks` ids exist in the catalogue.

## 1 Dec 2026 (late): the satellite switch backed out
- **Removed (Rob: "too slow, actually useless in its current form").** The `satellite` raster layer, the
  `#basemap-switch` button, its styles and its browser check are gone; the map is the grey basemap only again. The
  entry below is kept as the record of what was tried: EOX's tiles were slow to arrive, and a 2016 mosaic at 10 m
  adds little at site scale. A choice of "satellite" saved in a browser is ignored. The microphone work from the
  same push stays.
- **Next, not built:** imagery asked for only once someone has zoomed in to a useful scale, from a recent Sentinel-2
  scene rather than a whole-world basemap (Rob). To be researched; `claude/eye-in-the-sky-build-brief.md` already
  covers the per-site route (Earth Search, a window read from the scene's files).

## 1 Dec 2026 (night): a satellite view; the microphone
- **Map or satellite (Rob: yes to EOX 2016, "a really super simple little toggle").** One raster layer,
  `satellite`, over the basemap and under everything Tobler draws, hidden until asked for, so no tile is requested
  until then. The source is EOX's Sentinel-2 cloudless mosaic, the 2016 layer (`s2cloudless_3857`), which EOX
  licenses CC BY 4.0 with commercial use allowed; its credit is on the map while it shows. Their 2018-and-later
  layers are non-commercial without a paid licence, so the layer name must not be bumped to a newer year without
  one. 10 m imagery, zoom 0 to 14 (stretched beyond). The switch (`#basemap-switch`, `setBasemap` in
  `js/ws/map.js`) is named for the view a tap goes to, top right on a desktop with the map key under it, top left on
  a phone; the choice is kept in the browser. The report, sheet and series pages are untouched. Basemap labels are
  hidden under the imagery (the simple version). **Not seen with imagery in a browser check** (the workspace can't
  reach EOX); one tile was opened directly and loads.
- **The microphone.** It is the browser's own speech recogniser (`SpeechRecognition`), not a model of Tobler's, so
  how well it hears depends on the browser. What was Tobler's: the button waited for the recogniser's "end" before
  showing off (seconds, sometimes), a second tap in that gap did nothing visible, words that arrived after Send were
  written into the emptied box, and on Android every result repeats the phrase so far, which was joined as if new.
  Now: on and off show at once (`stopMic` in `js/ws/chat.js`); a desktop session is continuous, ending on a second
  tap, on Send, or after 7 s of silence; a phone's ends at a pause; Send aborts it and drops late words; the words
  are assembled in `js/speechtext.js` (`speechText` drops a result that only repeats the start of the next;
  `speechProblem` says plainly why it stopped), tested in `test/speechtext.test.mjs` and, with a stand-in
  recogniser, in `scripts/browser-draw.mjs`. **Not tested with a real voice.** If the browser's recogniser itself is
  the weak part, the fix is a speech-to-text service through the Worker: a new outside service, a cost per minute,
  audio leaving the browser, and a `worker/` change. Rob's call; not started.

## 1 Dec 2026 (late evening): drawing lag; the map's controls follow the window
Rob: drawing an area was "very slow and very laggy", the outline trailing the line and taking about 10 seconds to
catch up; the zoom buttons had gone and the credits were at the top right.
- **Why drawing lagged.** Terra Draw held every place in the project, and on every pointer move it copies every
  shape it holds and sends them all to the map again; Tobler's own refresh then sent every place a second time and
  rebuilt the tree of sites. The cost grew with the number of places and the corners in their outlines, so it got
  worse as a saved project filled up (a town, a loch or a country from OpenStreetMap has thousands of corners). It
  wasn't package R: the same code was there before; the project grew. Measured in a headless browser with six
  outlines of 6,000 corners: 1.6 s of script in Terra Draw's `clone`, 0.5 s in MapLibre and 0.4 s of garbage
  collection over 75 pointer moves, and 50 MB of outlines re-sent. After: none of the three, the same as an empty
  project. (That browser draws in software, so its remaining time is rendering; Rob's own machine is the real test.)
- **Places are parked.** A place is in the drawing tool only while it's being drawn or adjusted (`park`, `unpark`,
  `inDraw` in `js/ws/places.js`). At rest it's drawn by the `aoi` layer from `p.feature`, which was always the
  record. Adjust puts it back in the tool; Done, Escape or a click away takes it out. A new place is parked in a
  microtask after it's made (never inside the tool's own callback). `applyGeometry` still has the tool check an
  edited shape: a parked place goes in for the check and straight out.
- **What the tool used to do for places at rest, now in `js/ws/map.js`:** points are drawn (`aoi-pt`); a click on a
  place brings its card forward (a click handler on the `aoi` layers, through `onSelect`; not while drawing). A
  delete reported by the tool counts only for the shape being adjusted (the Delete key); a place leaving the tool
  is not a deletion.
- **The shape being drawn has its own source,** `aoi-live`, redrawn per frame (`scheduleLive`). `scheduleRefresh`
  (the places and the tree) runs when a place is made, changed, renamed or removed, and once, not per frame, while
  one is dragged.
- **New check, `scripts/browser-draw.mjs` (the 18th):** with big outlines in the project, drawing sends no places to
  the map and doesn't rebuild the tree; the tool is empty at rest; a click focuses; Adjust and Done move a place in
  and out. `PROFILE=1` prints where script time went. `window.__ws.clickPlace(id)` stands in for a map click in
  checks that used `draw.selectFeature`.
- **The map's controls follow the window.** `phone` was read once as the page loaded, so a window that opened at
  720 px or less and was then widened kept the phone's map: no zoom buttons, credits at the top. Now a media query
  with a listener (`placeControls` in `js/ws/map.js`; `phone` is a live binding). Wide: zoom, scale bar, credits,
  from the top, bottom right, as before. Narrow: credits at the top (the sheet covers the bottom), zoom by pinch.
- **Not built, asked of Rob:** a basemap switch to satellite imagery. It needs an imagery service, which is a new
  outside source with licence terms (CLAUDE.md, "Ask Rob first").

## 1 Dec 2026 (evening): the card pass, after a cold UX review
A separate agent reviewed the cards cold against the best current product UX, on the real page at desktop and phone
widths (`claude/ux-review-2026-12-01.md` in the project). Its main finding: a run card was about five screens long,
and older cards never folded. Rob: build it all, in his order. Nothing here changes what a screen checks, fetches or
judges, so no gate run.
- **The run card's order (Rob's):** headline; one setup line; Open report and share; the distance filter; the flags;
  everything that was checked (closed); what wasn't checked (closed, at the foot); distances; sources. The reviewer
  would have kept the gaps open and capped at three lines; Rob chose folded at the foot with the count in the title.
  The count of unanswered checks is still in the headline, first thing on the card, and "N not checked" is picked
  out in the gap colour in each folded title (`ncWords` in `js/ws/runcard.js`), so "not checked" is never out of
  sight, only its list (invariant 4 is about what's reported, and nothing is reported less).
- **Checks are closed on a desktop too** (they were open there). The title says how many found something, how many
  found none and how many weren't checked.
- **"couldn't check" is "not checked"** in the gaps title (`gapSummary`), the product's own words.
- **One setup line:** "Screened as …, from your words: “…”. Change · stage · setting · footprint". The asset's label
  isn't said twice. Studies and the developable area keep their own `.setup` line.
- **A flag's row:** colour, the line at full width, then badge, topic, relevance and distance on the line under it,
  the next step in one line before it's opened, and a chevron. The badge and its classes are unchanged.
- **One chevron** (`.chev`, and `summary::after` in the panel and the map key): right when closed, down when open, at
  the right-hand end. It replaces the "▾/▸" glyphs, the browser's own triangles and the check line's "›".
- **Folding:** the whole header is the control (`wireFold`, `setFold` in `js/ws/chat.js`); a folded run card keeps its
  headline (`.fold-line`), a folded place card its summary. **Older cards fold on their own** when a run lands: the
  place's earlier run cards and its own card (`showRun`). A proposal still being asked about isn't folded.
- **The card is the reply.** `finishTurn(…, { cards: true })` returns `{ text, shown }` for a run and for a plan:
  `text` is the full reply as before (the log, the analyst's memory, `try-requests`); `shown` is what the page prints
  under the card (`runShown` in `js/runreply.js`): what changed from the run it replaces, a result that couldn't be
  read, what a developable area left out, and the offer. Often nothing, and then only "How I worked this out" is
  left. The plan card gets no echo line. `runTurn` passes `shown` through.
- **The plan card with picks:** the question and the picks come first; "Run a general screen" is the quiet, dashed
  last option. With a guess, the guess stays the dark button. Which screen runs from which button is unchanged.
- **One family of signs, built on the buffer pulse.** The spinning globe is gone. The activity line has one drawing in
  three states: the dot and a still ring (a note), the dot alone, breathing (thinking, lookups), the rings growing
  out (measuring round a site, as before). Zoom to a place or a run is the same dot and ring, still (`.ic-site`).
  Not built: "done" and "failed" ring states (nowhere shows them once the progress card has gone), and thumbs as
  line icons (the vendored set has none; adding files is small, but left).
- **Phone:** everything tapped is at least 44 px (chips, icon buttons, fold, section titles, Change, thumbs, the
  composer's buttons); the sheet's handle is the full width. Not done: drag to resize; hiding the tree row in half.
- **The developable area says exactly what it looked for** (Rob: "I don't know whether it's checking buildings").
  The card has "What was checked: N things looked for", closed, listing every deduction and soft constraint with its
  buffer, what came of it and its source; it replaces the one-line "Checked, nothing taken off". **Its plan is in
  plain words and names them** (`budgetPlan` in `js/runreply.js`; the preview now passes `names` and `soft_names`):
  "Tobler looks for 11 things on the site that reduce the land you can build on: … Each one found is measured and
  taken off the site's area." "General site", "deductions", "soft constraints" and "not a judgement" are gone from
  it. The "no data" count is the catalogue's (no source covers the place); nothing is fetched for a plan.
- **Small:** "Why: undefined" on a place card with no reason (`js/ws/cards.js`).
- **Left from the review:** the whole conversation is still `aria-live` (a screen reader hears each card in full);
  the progress bar has no value attributes; the composer's chips take two rows on a desktop.

## 1 Dec 2026 (afternoon): the plan before a run (plan step 2); cards fold
Feedback from two people Rob showed Tobler to: "it gets to the point too quickly". Decided by Rob, 29 Nov: every site
waits. Design and the three calls below agreed 1 Dec before building; Rob also asked for cards that collapse.
- **One card before the first run of a skill on a place,** built in code with no model turn: the site (how it was
  made, its size, and where it came from when it's a proposal found from words), what's planned (in the person's
  words, or "not said" with the quick picks on the same card), and what will happen (how many checks, how far each
  looks, and how many have no data for this place yet). One button to go; "Change what's planned", "Change how far"
  and, for a proposal, "Not the right place". Once answered it folds to one line.
- **It replaces two holds (call 1).** The "is this the right place?" hold (`held: "confirm"`) and the "what's
  planned?" picks (`held: "asset"`) are gone; the tools return `held: "plan"`. A place found from words is stopped
  once, not three times (Jubilee Gardens, 30 Nov). The place card stops asking while a plan waits on it. "Which part
  of it is the site?" (a lake, a country, a town, a road) stays as it was, and "Use all of it" isn't stopped again.
- **A pick runs the screen (call 2);** so does the card's button. Both go from the page with what was asked, no
  conversation call. A typed answer in the next message runs it too: the plan was seen. The same message asking
  twice (the analyst retrying) is held again.
- **Which runs wait (call 3):** the first run of each skill on an outline. A re-run on the same outline goes straight
  through (the run records say so: same place, same kind, same geometry); an edited outline shows the plan again,
  except from the run card's own "re-run" button, which is the person's instruction and doesn't pass through the
  tools.
- **The plan is the run's own.** `createScreening().preview(i, place, entry)` uses the same setup as the run
  (`screenSetup`, `studySetup`, `budgetSetup`, extracted so both read them) and the run's first two stages, `openRun`
  and `gatherChecks`, which fetch nothing (`gatherChecks(run, { preview: true })` only skips starting the presentation
  CRS lookup). A unit test holds the plan's check count, range and furthest reach equal to the run's. A run that can't
  be planned (a point for an area budget, a method not loaded) isn't held: the run says why in its own words.
- **Where the words are:** `planLines` and `heldReply` in `js/runreply.js`; `finishTurn(screening, { cards })`: on the
  page the reply only points to the card, and where there's no card (`try-requests`) the reply carries the lines.
  The facts are `holdPlan`'s in `js/placetools.js`; the card is `showPlanCard` in `js/ws/chat.js`.
- **The screen chip** goes straight to the plan card (a direct `screen_site`, no model call) until the place has been
  screened; after that it fills the box as before. The picks on the plan card leave out "Just a general screen",
  because the card's own button says it.
- **Typed coordinates** are the person's own: the plan doesn't present them as something found.
- **Cards fold (Rob, 1 Dec):** a fold button on place and run cards takes the card down to its header and back. Only
  the person folds those; nothing folds them on its own. The plan card is the one that folds itself.
- **No gate:** nothing a screen reads, fetches or judges changed; the refactor of the run's setup is covered by the
  unit tests' runs. `worker/` untouched.
- **Approximations and things left:** a project reloaded from the browser forgets a plan that was waiting (the
  person asks again). The typed-answer rule is "any later message": if the analyst screens the place in a later
  message that wasn't a yes, it runs. A re-run from the run card on an edited site shows no plan. "Change how far"
  only fills the message box. Whether what's planned should be held as project state (known fault 17) is unchanged.
- **Tests:** `npm test` 493 (`places` and `runreply` rewritten for the plan; `ntrrun` runs go through the card's
  button, and one asserts the plan equals the run). Browser checks take the plan's button through
  `scripts/plan-go.mjs`; `browser-ux`, `browser-choice`, `browser-run-card` and `browser-budget` assert the card.

## 1 Dec 2026 (late morning): cautious net wording for the developable area; `preview-r/` deleted
Plan step 1's first item (decided by Rob, 30 Nov; wording and the four calls below agreed 1 Dec before building).
Seen in the digest as S16 (Overpass down) and S30 (Malaysia): a net of "100%" when almost nothing had been checked.
- **One function, every copy.** `netBound(b)` and `netWords(b, { ha })` in `js/developable.js` decide how sure the net
  is from the budget's rows and write every phrase: the summary (card, reply, report), the report's headline, the
  table row and its note, the map and pack label, the analyst's line and the run comparison. The record keeps
  `net_ha` and gains `net_bound: "exact" | "at_most" | "unknown"` and, when not exact, `net_open` (the rows counted).
  A record from before the field reads the same way, because the words come from its rows, not the field; its stored
  summary sentence stays as it was written.
- **Which rows count (call 1).** Only rows that come off the net: can't build, keep clear, avoided by default. Soft
  constraints aren't taken off, and steep ground is never checked, so counting them would make every run "at most";
  they keep their own "not checked" line.
- **Partly checked counts (call 2).** A row where one source answered and another failed makes the net "at most" and
  is named "partly checked". The sentence says "weren't checked" when every open row failed outright, "weren't fully
  checked" once one was partial.
- **No percentage in the "at most" sentence (call 3);** the table says "at most 64%". "At most 100%" says nothing, so
  it's left blank.
- **"Not worked out" draws no net shape (call 4):** when none of the can't-build and keep-clear rows was checked, the
  run makes no `part: "net"` feature, so the map, the report's map and key, and the pack have none. A partly checked
  hard row is a ceiling, not "unknown". The analyst's `get_run` headline gets no `net_ha` or share in that case, so it
  has no figure to repeat (lesson 1).
- **Where it travels (lesson 8):** the share link carries the whole budget object, so `net_bound` rides with it; the
  net feature's `net_bound` is added to the link's `KEEP_PROPS` and to the pack's `area_budget` table as a column.
- **The summary names an unchecked row once:** the "at most" sentence lists the rows it counted; the closing line is
  "Also not checked:" with only the rest (soft rows).
- **The rule is in code, not the skill's text** (lesson 1: what must always be said goes in code). The skill's rules
  block is untouched, so no answer a screen gives can move: no gate (the gate doesn't run budgets).
- **Left as they were, said to Rob:** OpenStreetMap relations that come only as a centre point and shapes that couldn't
  be read also overstate the net; each already has its own line on the card and report, and neither makes it "at
  most". On pushpingeo.github.io (known fault 19) the copy-only B roads make "main roads and railways" partly
  checked, so every budget there reads "at most"; the scripted browser check shows the same, for the same reason.
- **Tests:** `test/networds.test.mjs` (9: each bound, partly, units, the run with nothing and with one check answered,
  the share link, the run comparison); `test/runreply.test.mjs`'s budget fixture had Flood Zone 3 unchecked and now
  expects "at most". `npm test` 492. `browser-budget` runs three times at each size (usual, OpenStreetMap down, all
  sources down): 68 lines pass, with the report opened on desktop for each.
- **`preview-r/` deleted from main (Rob's go, 1 Dec).** The OpenStreetMap error on his preview run was on
  pushpingeo.github.io and not on asktobler.com: known fault 19, nothing new.

## 30 Nov 2026 (evening): work package R, the refactor (branch `refactor-r`)
Rob's order: on a branch, step by step, each gated; no answer may change; no `worker/` changes. Package:
`claude/work-package-r-refactor-2026-11-30.md`.
- **Baseline (step 1), on `refactor-r` at `9d72e57` (identical to main).** `npm test` 468. Browser checks: 14 of 16
  pass; two fail on main already and must stay as they are: `browser-fixtures` (page 1 over A4 on desktop, four runs,
  left for Rob in `9d72e57`) and `browser-osmcopy` "desktop outside: only the manifest read (2, 0)" (expects one
  manifest; since `e4a9892` uk and nl are both read; the check wasn't run then). Gate: the first run
  (`gate-r-baseline`) showed 9 "regressions" on R1, R2 and R5, every one "not checked": Tobler's OpenStreetMap copy
  couldn't be read and all three Overpass servers failed, mid-run. The copy answered minutes later (release
  2026-11-29). Re-run alone (`gate-r-baseline-2`): **60 of 93**, no regressions; judgement 0 of 91 lines at fault,
  23 of 23, 56 of 60 must facts flagged, 7 overruled. **Rule for the package:** a step's regression that is only "not
  checked" with a source outage as the reason gets one re-run; any other moves stop the work and go to Rob.
- **Step 2: the screen config** (`js/screenconfig.js`). The shape Rob agreed (30 Nov, evening): id, version, markets,
  topics, checks, areas, rules, and the asset parts (scope, picks, applies, general, rows, irz, protection), plus the
  profile's studies. **Id `default`** (Rob): one worldwide catalogue today, gated for the UK (`markets: ["uk"]`); the
  Netherlands will be the first screen that is truly per country. **Version** `<checks>.<assets>.<profile>-<hash8>`
  (FNV-1a over what's screened, the same in Node and the browser; the files' `about` and `fields` notes are left out
  of the hash). **Rules** hold the flag limit and the ladder; the 50 km fetch cap stays a constant (a standing
  decision, not something a screen varies). The flag limit now reaches the analyst's prompt from the config
  (`systemForScreen(skill, flagLimit)`, 12 as before); a re-assessment keeps the constant.
  - **Built from today's files, nothing moved.** `catalogueOf` and `assetTableOf` give back checks.json's and
    assets.json's shapes; a unit test proves they deep-equal the files. That is why no answer can change.
  - **Asset parts, from the code:** no check is switched on or off by asset today (`applies` is empty). An asset
    changes a screen only by its scale, its `extends`, the IRZ categories read and the budget's protection rows.
  - **Who passes it:** the page (`host.config`, rebuilt when Settings → Industry changes the profile), the gate and
    `try-requests` (both build it once). `host.checks` and createScreening's `table` are gone from all three.
    **Kept for one step:** `configFor(host)` builds a config from an older host's `checks`, `profile` and table, so the
    34 unit-test hosts run unchanged (and so prove old and new wiring agree). Step 3's single builder retires it.
    `js/placetools.js` still reads the profile's `skills_offered` for studies (the same array as `config.studies`);
    moved in step 3 to avoid an import loop now.
  - **Where it travels (lesson 8):** the record (`screen_config: {id, version}`), the share link (its own `pick`, so
    the invariant-10 test's exact match on the `presentation_crs` line is untouched), the report's method line and
    the data pack's README rows. `browser-run-card` checks the page's run names it, desktop and phone.
  - **Gate, step 2 (`gate-r-step2`):** 60 of 93, no regressions; judgement 0 of 98 lines at fault, 23 of 23, 59 of
    60 must facts flagged, 6 overruled, 8 of 8 at the limit. The gate's runs carry the same version as the page's
    (`default 8.1.2-08a3ee5c`).
- **Step 3: one core** (`js/core.js`). `loadCore(read)` loads the catalogue files, the industry profile and the skills
  it names (the conversation's two, its screen, its studies); `createCore({ data, host, … })` adds them to the caller's
  host with the screen config and builds the screening. The page, the gate and `try-requests` all use it; each keeps
  its own environment (how it reaches the atlas, EPSG, the network and the model). What changed by unifying:
  - **The gate now loads the study skills** (it had only the screen's), so it could run a study. Screens unchanged.
  - **`try-requests`' conversation skills and "coming soon" list come from the same place as the page's**
    (`conversationSkillNames`, `COMING_SOON`); the lists were equal, now they can't drift. Its `skillText` for an
    unknown skill now answers empty, as the page's does (it gave the place-finding method).
  - **The page's skills come from the profile** (`skillNamesFor`), not a hard-coded list of five; for Environment and
    Energy it's the same five.
  - **The gate still reads its files fresh for each site,** so a run can't leave a changed object behind for the next.
  - **Checked offline:** the gate's offline plumbing run on R1 gives the same 45 checks, states, config and record
    fields before and after.
  - **Not done:** `configFor`'s older-host path in `js/ntrrun.js` stays, now used only by the unit tests' hand-built
    hosts (34 of them, several overriding the profile); moving them all to `createCore` is churn with no gain for the
    product. Every real caller goes through `createCore`.
- **Step 4: `runScreening` in stages** (1 Dec, `js/ntrrun.js`). `runScreening` is now six calls on one run object:
  `openRun` (the site as screened, the evidence store, the run's own sealed tools; no network), `gatherChecks` (where
  the site is, the screen config, the plans and reaches), `fetchChecks` (`fetchBoundaries`, `fetchLayers`,
  `answerLayerChecks`, `fetchBroughtIn`, `settleValues`), `traceChecks` (answers tied to evidence ids, the analyst's
  lines), `judge` (the one model call and, if the reply was cut off, up to two repair tries; a budget asks no model) and `settleRecord`. All exported.
  - **How it was split:** the function's own lines were moved, not retyped, by a script; each stage opens by reading
    what it needs from the run and ends by adding what it made. Three lines changed: the evidence store and the tool
    wrapper read the run's furthest reach as `run.reach` (they were closures over a variable declared further down).
    `plainName`, `nameOf`, `keyOf` and the "plan answered by a tool" lookup moved to module level, same text.
  - **Order kept:** the raster values still start with the layers and are awaited after the brought-in layers, so
    events arrive in the same order. `planFor` is asked at the same two moments as before.
  - **Stayed in `js/ntrrun.js`** rather than a new file: the stages use a dozen helpers that live there, and a second
    file would import them back in a loop. A stage file per job can follow if the stages grow.
  - **Screen, study and budget** still share the stages; what differs sits in the stage that owns it (which checks in
    `gatherChecks`, no model in `judge`, the decision in `settleRecord`). Not untangled further: that would change code
    paths, and this step may not.
  - **Proved the same, three ways:** (1) every `runScreening` call the unit tests make (44: 38 screens, 2 studies, 4
    budgets; 3 repaired, 25 with brought-in layers, 2 search areas, 1 inside-only) had its record and its
    event stream saved before and after: identical, timings and clock stamps aside; (2) the gate's offline run on R1,
    record and events: identical; (3) a lint for names used before they exist or not defined: none in the new file
    (the old one had the three closures). Three new unit tests run the stages on their own (481).
  - **Not covered by (1) and (2):** the live network paths (real Overpass, real atlas answers). The gate covers those.
  - **Gate, step 4 (`gate-r-step4`, against `gate-r-step3`):** 60 of 93, no regressions; judgement 0 of 100 lines at
    fault, 23 of 23, 57 of 60 must facts flagged, 8 overruled, 7 of 8 at the limit. Browser checks: 14 of 16, the two
    known failures word for word as before (705 lines pass before and after).
- **Step 5: `js/workspace.js` split into `js/ws/`** (1 Dec). Twelve files, as agreed: `state`, `map`, `places`,
  `projects`, `host`, `cards`, `sitefile`, `servicepanel`, `progress`, `runcard`, `chat`, `sheet`. `workspace.js` is
  now the entry: it imports each part's init function and calls them in the order the single file ran its code.
  - **How it was split:** by a script that moved every top-level statement whole, by line range, to its file (parsed,
    not pattern-matched, so a local name that shadows a shared one is left alone). Functions and constants with
    nothing evaluated on load stay at module level. Everything that ran on load (55 statements, and any constant that
    calls something or reads another declared value) went into its file's init function, in the original order:
    `initSettings`, `initReference`, `initMap`, `initProjects`, `initKey`, `initPlaces`, `initHost`, `initSiteFile`,
    `initServicePanel`, `initChat`, `initSheet`. So nothing runs when a file is merely imported, and import loops
    between the parts are harmless (the `progress` lesson).
  - **Shared state that changes** (20 names that are reassigned and used from more than one file: the drawing tools,
    the selected place, the profile, the run in hand, busy…) is one object, `W`, in `ws/state.js`, read and written in
    place as `W.name`. `places`, `counts` and `runs` (filled and emptied, never reassigned) are constants there. State
    used by one file only stays a plain variable in that file. Constants that are set on load (`ref`, `host`, `tools`,
    `project`, DOM handles) became `let`, assigned once in their init; other files read them through live imports.
  - **By hand, after the script:** the map functions below; `W`'s comments; a header on each file; `scheduleRefresh`
    placed in `ws/map.js` (it redraws the places' shapes); `test/units.test.mjs` now also looks in `js/ws/` for stray
    conversion factors (it listed `js/` only, so the split would have hidden these files from it).
  - **The map engine stays swappable (Rob, 1 Dec).** The MapLibre map object is private to `ws/map.js` (not
    exported). Other files ask in Tobler's terms: `fitTo`, `flyToPoint`, `zoomTo`, `showHighlight`, `highlight`,
    `showSiteFileShapes`, `paintPlaceColour`, `whenMapIdle`, `mapView`, `viewBounds`, `showRunOnMap`, `showFindings`,
    `addFindings`, `clearFindings`, `showCandidates`, `drawFindings`, `setFocus`, `showFeatureSet`, `paintMask`,
    `scheduleRefresh`. Drawing goes through `ws/places.js`: `addShape`, `drawReady`, `setMode`,
    `startAdjust`, `endAdjust`, `removePlace`, `applyGeometry`. Geodesy is untouched (invariant 1): a map library draws
    what code has already transformed.
  - **What still reaches MapLibre or Terra Draw outside `ws/map.js`** (the inventory for a later swap):
    - `ws/servicepanel.js`: the panel's own small map is a second MapLibre map, built and driven directly in
      `openServicePanel` (the map, its sources and layers, its events), `setServiceLayer` (the raster layer),
      `drawServiceLayer` (bounds, the features source), `pickServiceFeature` (the click's `lngLat`, zoom),
      `paintServicePicks` (the picks source) and `closeServicePanel` (removes the map). Left as is: wrapping a whole
      second map changes more than this step should.
    - `ws/places.js`, Terra Draw through `W.draw`: `addShape`, `drawReady`, `featureOf`, `setShapeColour` and
      `drawStyles` (Terra Draw's style options), `setMode`, `showHint`, `startAdjust`, `endAdjust`, `onSelect`,
      `removePlace`, `applyGeometry`, and `initPlaces` (the tray's buttons and Escape). `onFinish`, `onSelect` and
      `onDeleted` take Terra Draw's events (registered in `ws/map.js` `start`).
    - `ws/map.js` `start` puts `window.__ws = { map, draw, … }` on the page for the browser checks, which drive
      MapLibre and Terra Draw directly (`scripts/browser-*.mjs`).
    - `ws/state.js` holds `W.draw`, so any file could reach Terra Draw; `test/workspace.test.mjs` stops it (8 Dec).
    - `js/findings.js` `colourExpression` builds a MapLibre style expression for the findings layer; `BASEMAP` (a
      MapLibre style address) goes from `ws/map.js` to the service panel.
    - Not in the workspace: the report, sheet and series pages use MapLibre for their basemap (`js/basemapwarp.js`,
      `js/reportpage.js`, passed in by `js/sheetpage.js` and `js/seriespage.js`); `js/mapsheet.js` itself has none.
  - **Checked:** lint on the new files (no undefined name, no write to an imported name, no unused import);
    `npm test` 481; all 16 browser checks after the script alone and again after the hand edits, the same 705 lines
    passing and the two known failures word for word.
  - **Not checked by any script:** real WebGL drawing on a phone, the fallback basemap when the tiles can't be reached,
    ArcGIS sign-in, and dictation. Rob's real run covers the first; the others are unchanged code moved whole.
  - **Approximations:** none that can change an answer; the split touches no run, check or catalogue code. One
    difference in kind: load-time constants are now `let` (assigned once), so the language no longer stops a second
    assignment; the lint does.
  - **Gate, step 5 (`gate-r-step5`, against `gate-r-step4`):** 60 of 93, no regressions; judgement 0 of 107 lines at
    fault, 23 of 23, 57 of 60 must facts flagged, 4 overruled, 7 of 8 at the limit.
- **Step 6: docs** (1 Dec). `CLAUDE.md` gains "Where the run and the page are": one core, the six stages, the page's
  init rule and `W`, and the map rule with a pointer to the inventory above. The plan doc and the package doc carry
  the state. No code.
- **Seen in the gate runs, not from the refactor:** the analyst goes over its 12-flag limit by more than the plan
  says ("13 against 12"). Flags per screen reached 16 and 18 on main's 30 Nov runs (`…-pieces` R1, `…-office-loop`
  R2) and 17, 16 and 20 on this branch (step 3 R5, step 4 R6, step 5 R2 and R6). The prompt's limit is word for word
  the same; code still doesn't cut. It bears on Rob's open call (leave it, or cut in code).
- **Cold review of the branch against main** (1 Dec, a separate agent, reading only). Steps 4 and 5: no defect found
  (every stage's reads and writes, the order of awaits and events, all 224 moved declarations, the nine replaced map
  calls, 97 listeners before and after). It corrected the inventory and three claims above, and found comments the
  split had dropped (restored). **Open, from step 3, for Rob:** the page's loading changed in ways no check covers,
  all while files load or when one fails:
  1. one skill file failing to load now leaves the profile unset, so no screen runs (`loadProfile` waits for every
     skill before it sets the profile; before, only that skill was lost);
  2. skills load after the industry index and the profile, two round trips later than before, and not at all if the
     index fails;
  3. before `assets.json` arrives the asset table reads as empty, not missing: `js/placetools.js` `settleFor` and the
     study and budget paths don't tell the two apart;
  4. a study now needs `assets.json` too, and without it runs with no checks and still writes a record;
  5. so `configFor`'s older path is not "only the unit tests'": the page takes it whenever the config isn't ready.
  Not fixed at first: each fix changes loading behaviour, which is Rob's call on a branch whose rule is no change.
- **Fixed on Rob's go (1 Dec): findings 1 and 4.**
  - **A skill that fails to load is lost alone** (`js/core.js` `loadProfile`): each skill settles by itself, the
    profile is set whatever happens, and what failed is listed in `data.skills_failed` and asked for again next time.
    The page says which part is missing ("Part of the analyst's method didn't load (developable area); the rest
    works. Reload the page to try again."). `loadCore` with the profile (the gate, `try-requests`) still throws if
    any skill is missing: a gate run on half its skills should fail loudly.
  - **A study or budget refuses to run with no checks** (`js/ntrrun.js` `study`): when the catalogue isn't in (still
    loading, or `assets.json` or `checks.json` failed), it throws "The checks for the … haven't loaded yet", as a
    screen already did, before any run id, card or record. Invariant 4: no record that ran nothing.
  - **Left as notes (findings 2, 3 and 5):** skills load after the index and the profile; `settleFor` reads an empty
    table as a table; `configFor`'s older path serves the page until the config is ready. None writes a record or
    changes an answer; each lasts only while files load.
  - **Tests:** two unit tests in `test/core.test.mjs` (483 in all) and a new browser check,
    `scripts/browser-loading.mjs` (17 checks now): it blocks the skill file, then the asset table, on desktop and
    phone, 24 lines. On the code before the fix it can't pass (the profile is null and it stops).
  - **Gate (`gate-r-review-fixes`, against `gate-r-step6`):** 60 of 93, no regressions; judgement 0 of 99 lines at
    fault, 23 of 23, 59 of 60 must facts flagged, 8 overruled.
  - **Not covered:** a file that answers 404 with a page of HTML rather than failing. `read` in `ws/host.js` doesn't
    look at the status (it didn't on main either), so a skill "loads" as that page's text. GitHub Pages serves all or
    nothing per deploy, so the real case is a dropped connection, which is covered.
- **A preview of the branch on the live site (Rob's go, 1 Dec).** `preview-r/` on main (`9b3023e`): a copy of
  `refactor-r`'s site at `de9c936` (the pages, `js`, `css`, `catalogue`, `skills`, `data`, `fonts`, `img`), at
  `asktobler.com/preview-r/` and `pushpingeo.github.io/tobler/preview-r/`. A new folder only: nothing live reads it,
  and it reads nothing outside itself (checked headless, desktop and phone; main's `npm test` 468 with it in place).
  It shares the live site's saved project in the browser, and ArcGIS sign-in doesn't work from it. It is a copy, so a
  later change to the branch needs copying again. Delete it once the branch is merged (a deletion: Rob's go).
- **Merged to main (Rob's go, 1 Dec, 10:10)** after his run of the preview on desktop and phone, the by-hand
  blocking steps included (in Edge). A merge commit, `3489ea6`; the merged tree is the branch's plus `preview-r/`.
  On it: `npm test` 483; all 17 browser checks, 729 lines passing, the two known failures as before; gate
  `gate-r-merged` on main: 60 of 93, no regressions; judgement 0 of 96 at fault, 23 of 23, 59 of 60, 2 overruled.
  Live checked on asktobler.com (`js/workspace.js` is the entry). **Still to do:** delete `preview-r/` (Rob's go); the
  OpenStreetMap error Rob saw during his run (which address, which words: not yet known); `browser-osmcopy`'s
  expectation.
