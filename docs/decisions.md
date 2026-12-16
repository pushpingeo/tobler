# Decisions log

Judgement calls made while building, newest first. Bigger product decisions live in the plan doc (`tobler-workspace-plan.md` in the claude.ai project).

Entries from before 10 Dec 2026 are in [`docs/decisions-archive.md`](decisions-archive.md) (moved 8 Dec and 14 Dec 2026 to keep this file short for new chats), apart from work package R (30 Nov), which code still points to. Nothing was changed in the move. Older entries move there in batches; search both files for an old date.

## 16 Dec 2026 (~21:30): invariant 15, phase 3: pins switched on (Rob's yes, 21:07)

- `catalogue/pins.json` `read: "pinned"`: runs read the 14 hosted copies from their dated snapshots and OpenStreetMap
  from its pinned releases (uk 2026-12-09, nl 2026-12-12, au 2026-12-05, us 2026-12-15). The screen config's version
  changes with it, so every record from now names the pins it read.
- **The run's layers table** names the snapshot a pinned copy was read from (`service`: protocol `tiles`, its public
  storage address `data.asktobler.com/files/…/index.json`, the index's SHA-256, the date) and keeps the atlas copy it
  was found as (`found_as`). Done in `layersTable` from the pin, not by rewriting `kept.json`, so switching back is one
  word and one file says which version runs read. The data pack names it in `sources.csv` ("Tobler's pinned copy");
  QGIS can't open it as a service, so it stays out of the project file, as the atlas's `geojson` copies did.
- `scripts/route-local.mjs` serves `pins.json` with `read: "atlas"` (`TOBLER_PINS_AS_IS=1` to keep it), as it does
  `readers.json`: browser checks fake the atlas and never reach the real storage.
- ⚠ **Found by the gate on main and fixed (~22:00):** the run's data tools are built on their own host
  (`js/placetools.js`), which passed on the kept records and readers but not the pins, so the records named the
  snapshot while the 14 copies were still read through the atlas (`read_by: "atlas"`). Same bytes, so the gate's
  answers were right (65 of 65, no regressions), but the copies weren't on their pins. The same kind of gap as phase 1's.
  Fixed, and a whole-run test (`test/readroute.test.mjs`, phase 3) that fails without the fix. Gated again on main.
- `help/method.html`'s line on hosted copies rewritten (it said they were still read through the atlas); the page now
  watches `catalogue/pins.json#read`.

## 16 Dec 2026 (~21:00): invariant 15, phase 3: the tile reader, OSM pins, pin-refresh, the shadow (built, switched off; Rob's yes 20:16)

The atlas shipped the asks at ~20:00 (its mcp-tools.md 16 Dec). Checked before building: all 14 snapshots exist at
`files/<atlas_folder>/<converted_now>/`, every tile hashed, the same tile keys and counts as the Pages copy runs read
today, one tile per copy hashed from R2 and from Pages (equal, and equal to the index); conversion records filled. All
four release manifests: every file has `sha256`, `etag`, `size`; equal to the live market manifest apart from them.

Built (design: `claude/hosted-copies-pin-design-2026-12-16.md`):
- **`catalogue/pins.json` filled:** each copy's `snapshot` and `index_sha256`, each market's `manifest_sha256` and
  `oldest_folder`. New `read`: `"atlas"` (as before; today) or `"pinned"`. **Switched off** until the shadow and gate
  pass and Rob says switch on. `js/pins.js` is its one reader; `host.pinMode` overrides it for the shadow and tests.
  The screen config's version names the mode and every pin's version and hash (`pinsForConfig`), so records say which
  versions they read; this changes the version string every record names, not any answer.
- **The tile reader** (`protocol: "tiles"` in `js/publisherread.js`, so invariant 14 holds: still only
  `nativefeatures.js` reads): the index checked against the pin, each tile against the index (Web Crypto), gunzipped,
  filtered exactly as the atlas's `fileFeatures` (tiles touching the box in index order, 40 or 300 with text, 12 at a
  time, early stop at 4× the limit). Native mode answers EPSG:4326 with the snapshot's conversion record, as the atlas
  does. `read_by: "Tobler's pinned copy (<date>)"`.
- **Judgement call: no fallback for a pinned copy.** A pin that can't be read or doesn't match is "not checked", never
  the atlas's current copy, which after 3 Jan's monthly conversion may be another version (the design's "never a
  silent other version"). Publishers' layers keep phase 2's fallback.
- **Judgement call: the tiles service is built from the pin at read time** (`pinnedCopy`), not written into
  `kept.json`. One file says which version runs read, and switching off is one word. At switch-on the kept records'
  `service` for the 14 should name the snapshot too, so the report's layers table shows the address actually read.
- **OSM reads its pin** (`osmSnapshot({ pins })`, from `pinnedOsm(host)` in the run): the release's own manifest,
  hash-checked, then a HEAD per file (once a session) checking ETag and size before any range read. A mismatch is the
  copy failing, so the kinds go to Overpass and the record says why, as when the copy can't be read today (lesson 6).
  Release manifests keep `base: ""` though they sit a folder deeper: paths read from `osm/` (asked of the atlas).
  The place search (`js/gazetteer.js`) still reads the current manifest: it's finding, not a run.
- **`oldest_folder`:** NL's and AU's pinned releases carry extracts from older folders (Limburg and Zuid-Holland from
  2026-12-03; three AU states from 2026-11-30). The bucket deletes by folder, so the 170-day test counts from those.
- **tobler-web:** `/hosted/files/` added to the door; release manifests and dated snapshots cached at the edge as
  immutable. OSM ETags checked through the live door: the same through asktobler.com, beta and the bucket, HIT or not (`/hosted/files/` checked once deployed to the preview).
- **`pin-refresh.yml` + `scripts/pin-refresh.mjs`:** what's newer (the Pages copy's `converted` date; the market
  manifest's release), checked (every tile against its index; every OSM file's ETag and size; full SHA-256 only with
  `hash_osm=yes`, ~70 GB for the US, a deliberate departure from the design's "downloads and hashes"), the shadow old
  against new, a kept-log entry, and a **branch**, never main. Gating it is by hand (tobler has no token to dispatch
  tobler-skills' gate). Tried from a deliberately old pins file: it reproduced today's pins exactly.
- **The shadow:** `scripts/shadow-pins.mjs`, `shadow-pins.yml` (hosted: atlas route against the pinned tiles at three
  points from each copy's own snapshot, 1/5/20 km; OSM: current manifest against pinned release at 11 town centres,
  every kind). Here, without the atlas key: OSM 11 of 11 the same, element for element (1 km); the tile reader on all 14
  real snapshots, 120 boxes, every hash checked, under 0.5 s a read.
- **The shadow on main** (`shadow-pins.yml` run 49900207731, `eval/shadow-pins/2026-12-16/`): hosted copies 119 of
  120 boxes the same (feature for feature, vertices within 1 cm, same geodesy); the 120th failed on the atlas's side
  (Pages 503), not Tobler's. The pinned read was faster in 11 of 14 copies (slowest 11 s against the atlas's 25 s).
  OpenStreetMap: 15 boxes the same, 1 outside the copy on both sides, 1 where today's read timed out (pinned 7.5 s),
  and 5 at 5 km where both sides were capped at the same count with no tag or geometry difference but a different
  sample. **Not the pin:** two reads of the current manifest back to back differ the same way (Cardiff 5 km: 197
  buildings), because which features fill a capped group depends on the order groups finish in (a feature in two groups
  is kept once). Lesson 4 already says a capped answer is a sample; the shadow now names these "both capped samples".
  Worth a low fault: the sample could be made stable (sort before capping) without changing a count.
- **The gate with pins on** (branch `phase3-pins-on`, tobler-skills `gate-phase3-pins-2026-12-16`): 64 of 64 must
  facts; one regression, R6's homes "not checked": the whole OSM read timed out at 45 s on the runner (previous gate:
  21 s) and Overpass was down. Timed here on R6's own site, alternating three times each way: current 2.5 to 3.2 s,
  pinned 2.8 to 3.0 s, identical answers. Re-run R6 alone (`gate-phase3-pins-2026-12-16-r6`): no regressions, every OSM
  count as before the pins, 18 s. So: no answer changed with pins on.
- **Not done:** an MCP engine test with the atlas refused (the Node tests read with no atlas, but not through the
  engine); the switch itself; the help page (method.html still says the hosted copies go through the atlas, true
  while off). **MCP deploy failed** for this push and a hand retry: Docker Hub refused the runner's pull of
  `node:22-slim` (401, then 429 "too many failed login attempts"), before any of Tobler's code. The MCP serves its
  previous image (171af72); harmless while pins are off. Not retried further.
- **Checks:** `test/tilesread.test.mjs` (recorded scot-green-belt snapshot; the atlas's filter as reference; tampered
  index and tile; pins on and off), `test/osmpin.test.mjs`, `test/pins.test.mjs` (pins complete; ages from
  `oldest_folder`), web tests, `scripts/browser-pins.mjs` (Chromium, desktop and phone, the atlas's services refused).

## 16 Dec 2026 (~21:00): the voice off tobler-web reads Tobler's copy; the atlas's is gone

The atlas deleted `voice/kokoro-82m-v1.0/` from data.asktobler.com at 20:30. On tobler-web's hosts the page already
read Tobler's own bucket through `/hosted/voice/`; everywhere else (Node: the gate, MCP, scripts; github.io) `voiceBase`
still pointed at the atlas's copy. Now `js/config.js` `voiceHostedBase` gives the page's own origin on tobler-web and
`https://asktobler.com/hosted/` elsewhere. The OpenStreetMap copy keeps `hostedBase` (still the atlas's until its
releases are pinned). Judgement calls:
- **asktobler.com, not the preview**, as the off-site default: the release is the stable door, and both read the same
  bucket. `voice-samples.mjs` keeps reading through the preview (its default since this afternoon), so the samples hear
  what main serves.
- **CORS on `/hosted/voice/`** (Rob's yes, ~21:30): `access-control-allow-origin: *` on every voice reply, errors
  included, so a page on github.io reads asktobler.com's copy. The files are public, versioned and hash-checked, and
  the door is read-only with no cookies or tokens, so it opens nothing new. The page's fetches are simple GETs, so no
  preflight; CORP stays same-origin (it only governs no-cors loads). The OpenStreetMap door stays same-origin.
- `browser-voice.mjs` had a dead `BASE` constant naming the atlas's address: removed (it serves a local stand-in).
  `browser-video.mjs` now blocks any `/hosted/voice/` address and expects the silent message to name asktobler.com.

## 16 Dec 2026 (~20:30): v2 cut; browser checks nightly (H15); H18 measured; F98 (Rob's cards, ~19:05)

Rob's answers on the evening's cards: cut v2 now; browser checks nightly with an issue on a failure; the thing to try
tomorrow (a reminder is set for 08:47); after H18, F98 first. R29 needed no card: it was answered 15 Dec 19:23 and is on
main (`e86b1c0`); the plan still listed it as open.

- **v2** (R27's follow-on). `release.yml` dry run (49878610054) then the real one (49880226278), on main `659e82b`,
  gate `phase3-first-2026-12-16` (65 of 65, no regressions; the only commit since is a workflow file). Tags `v2` in
  tobler (`fd83d31`, annotated) and tobler-skills (`7d62a93`). Checked after: asktobler.com's release tag reads v2;
  tobler-api `/health` answers; the voice files answer from `/hosted/voice/` on asktobler.com (config 200, a voice
  200 at 522,240 bytes, the model 206 to a range request). Not checked by hand: a briefing played on asktobler.com
  in a browser (release-watch's browser-web runs tonight). v2 carries 50 commits over v1: kept records and reading
  from publishers (invariant 15 phases 1 and 2), the voice from `tobler-assets`, Latin-script labels (R29), the
  bundled phone page's follow-ons and the Tidy fixes since 15 Dec. The atlas's `voice/kokoro-82m-v1.0/` can go once
  Rob says so: both the release and the preview now read Tobler's copy.
- **H15: `browser-nightly.yml`** (02:17 UTC, and by hand with a list of checks). Every `scripts/browser-*.mjs` but
  browser-web (it needs a server; release-watch runs it against asktobler.com), each under a 20-minute alarm,
  voice-speed without route-local, browser-voice with the stand-in built as browser-webkit.yml builds it, tobler-skills
  at `worker/private` for browser-mcp-map. A summary per check in the job summary; logs and screenshots kept 14 days;
  any failure opens or comments on one issue titled "Browser checks:". Public repo, standard runner: no charge.
- **H18 measured** (`scripts/measure-geometry.mjs`; Node on this workspace, 2 cores; a phone is about 4x slower).
  Granary Wind Farm's fixture: site 18.4 km², 92 vertices; 488 features, 37,858 vertices (two SEPA flood polygons of
  12,500 each). Per fetched feature, as `js/datatools.js` does it: distance 207 ms in all, longest call 73 ms (a SEPA
  flood polygon), 2 calls over 50 ms; relation 103 ms, longest 16 ms; area around the site 3 ms. With the site
  densified to 20 m edges (1,212 vertices, a surveyed file): distance 573 ms, longest 170 ms; relation 177 ms, longest
  29 ms. These run between awaits, layer by layer, so the page stays responsive; the worst single hitch on a phone
  would be about 0.3 to 0.7 s, twice a run. **The developable area is the outlier:** `areaBudget` is one synchronous
  call of 2.5 s (2.9 s densified), about 10 s frozen on a phone. By deduction: buffering OSM rivers (15 lines, 3,305
  vertices) 735 ms; 264 turbine points buffered and unioned 348 ms; the two SEPA flood polygons 289 and 240 ms (clip
  and union). **Not acted on:** the developable area is closed (1 Dec), so the fix (the budget in a worker, or fewer
  buffer steps and a cheaper union for points) waits for it to reopen; loose-ends H18 keeps the numbers. **Not
  measured:** a big GeoPDF's stroke joining (`js/pdfread.js` `shapesFrom`, on the main thread; pdf.js parses in its
  own worker). The OTNR map read in about 22 s in the page (13 Dec), but how much of that is Tobler's joining rather
  than pdf.js isn't known without the file, which isn't in the repo.
- **F98: a flag named after a check that found nothing** (Silverdale, NSW: "Aboriginal cultural heritage: registered
  places" on the site, with only Native Land Digital's indicative territories behind it, while AHIMS, the register it
  named, is restricted and was a gap). The flag's words came from the analyst; code checked only their place words.
  Now `flagWords` (`js/relevance.js`) also takes the run's checks: when the analyst's "what" begins with the name of
  a check (its label before any colon, 6 letters or more) that came back none or not checked, and that isn't the check
  its evidence traced to, the "what" becomes the evidence check's own name (as place words already were) and the
  concern is left off; both are kept in `analyst_words` and recorded in `overruled` with the check and its state. It
  stands when any check that found something, or the evidence's own check, shares that name, and for records from
  before checks had states. The gap line for AHIMS was already there. Not a rule for one case: the same holds for any
  check (a "Listed buildings" flag whose evidence is something else, with listed buildings none). help/flags.html and
  help/method.html say so. Tests: `test/relevance.test.mjs` (F98 case and its guards), `npm test` 116 of 116,
  browser-run-card 250 passed, browser-fixtures 47 of 47. Gate on the branch (`f98-flag-names-2026-12-16`): 65 of 65,
  no regressions; the rule didn't fire on any UK gate site (no flag there is named after a check that found nothing).
  On main 16 Dec ~20:15 (`34aec67`, on the preview).
- **The first nightly run** (by hand, 49880231289, 35 minutes): 40 of 42 checks passed; browser-voice and voice-speed
  failed because their stand-in (kokoro-onnx's export) no longer matches `js/voicefiles.js`, which the page has checked
  since phase 3's first part. Both workflows now fetch Tobler's real files with `scripts/voice-copy.mjs` (as
  `assets-setup.yml` does). Re-run on the voice pair (49888005421): voice-speed 22 of 22; browser-voice 29 of 30, the
  one miss "fresh desktop: it voices as it plays" (3 clips by 17 s of playback, where it wants 4): voicing speed on a
  shared runner. The same check passes here (30 of 30, 2 cores, the same code), so it's timing, not a fault; it will
  show in issue #2 until Rob says whether that check should only warn in the nightly run.

## 16 Dec 2026 (~18:30): invariant 15, phase 3, first part: the voice owned; pins declared; OSM release recorded; ODbL tables (Rob's yes, 17:37)

Design: `claude/hosted-copies-pin-design-2026-12-16.md` (claude.ai project). Rob's answers: pin the hosted copies and
OpenStreetMap (the atlas keeps building them; Tobler reads fixed versions by hash); own the voice in a new R2 bucket;
refresh an OSM pin before 170 days rather than lengthen the atlas bucket's 200-day rule; native coordinates for the
projected hosted copies later, as their own gated step.

- **The voice is Tobler's.** R2 bucket `tobler-assets` (made 16 Dec by `assets-setup.yml`, run 49863303399: six files
  from Hugging Face at revision `1939ad2…`, each checked against `js/voicefiles.js` before upload, read back and checked
  again). No public address: tobler-web reads it through the `TOBLER_ASSETS` binding at `/hosted/voice/` (both the
  release and the preview), with no fallback to the atlas's copy. The page sends the worker Tobler's file list and
  hashes; the worker no longer reads a manifest from the host and refuses a file with no hash. Off tobler-web (github.io,
  Node) `voiceBase` is still the atlas's copy of the same bytes; the hashes hold either way. ~93 MB, about two cents a
  year. The "couldn't be downloaded" message names the host the voice comes from.
- **`catalogue/pins.json`, declared, not yet read.** OSM releases as runs read them today (uk 2026-12-09, nl 2026-12-12,
  au 2026-12-05, us 2026-12-15) and the 14 hosted copies (snapshot `null` until the atlas publishes dated snapshots).
  `test/pins.test.mjs` fails when an OSM pin passes 170 days, or an EA copy (Conditional Licence, a year) passes 11
  months. The readers switch to the pins once the atlas's asks land (`docs/atlas-requests.md`, 16 Dec ~17:45); the
  screen config takes `pins.json` then, not before, so no record claims a pin it didn't read.
- **A run records which OSM release it read.** `checked` rows from the copy keep `osm_release` (the meta had it; the
  record dropped it) beside `via` and `data_as_of`, and the share link keeps all three (`test/osmrelease.test.mjs`).
- **ODbL in the data pack.** OSM features shared `found_<topic>_<kind>` tables with other publishers' features, which
  would make each such table a database derived from OSM. They now have their own tables (`found_…_osm`), described
  with the ODbL notice, and the README says what that means. `help/outputs.html` and `help/gis.html` say so;
  `help/gis.html` no longer calls the copy weekly.

## 16 Dec 2026 (~11:00): invariant 15, phase 2, step 6: the switch (Rob's yes, 10:50)

`catalogue/readers.json` `default: "publisher"`: runs read kept layers from the publishers' own services, falling back
to the atlas (recorded) until phase 4; the atlas's hosted copies stay on it until phase 3. Gated before the switch on
`phase2-publisher-b` (the same content): 65 of 65, no regressions; 5 of 429 checks changed, each where the atlas route
had failed or been cut short. `help/method.html`'s "Tobler keeps what it chose" row says so. In the page, a publisher
that doesn't let a browser in (Derby, the three EEA layers) falls back to the atlas, as the shadow predicted.

## 16 Dec 2026 (~10:30): ⚠ phase 1's gap: a run's own layer reads still asked the atlas (fixed); phase 2's shadow

- **Phase 1's gap.** The run reads layers through the data tools (`js/placetools.js` builds their host), and that host
  never passed `keptLayers` on, so every layer read in a run still called `get_dataset` for its stored CRS. I16 tested
  `fetchLayer` directly and passed; the run never used the kept file for its reads (the report, data pack and `layers`
  table did). Same for the phase 2 switch: a gate with `default: "publisher"` read nothing from publishers. Fixed: the
  data tools' host reads `keptLayers`, `readers`, `readerMode`, `readerFallback`, `publisherFetch` through from the run's
  host (no extra headers from a page: a custom header makes the browser preflight). New `test/readroute.test.mjs` runs
  a whole study and fails without the fix (16 kept layers looked up). Answers can't change: the stored CRS comes from the
  same atlas record either way.
- **The shadow** (`shadow-read.yml`, `eval/shadow-read/2026-12-16/`): 208 kept layers, boxes of 1 and 5 km round a
  feature each holds, both routes through the same geodesy. 171 the same; 17 on the atlas route (hosted copies, no
  service); 6 the atlas fails where the publisher answers (Derby, Clackmannanshire, surface water at 5 km, three that
  503'd or timed out); 6 fail both ways (the three EEA layers, NSW notices, SNES, surface water at 5 km once); 3 are
  both capped samples (server order differs between asks); 2 timed out natively on one side. One real difference: RIVM's
  high-voltage lines, 5 km, the atlas 37 and the publisher 36; the publisher's own answer to that request, read by hand,
  is 36. CORS: 187 of 191 publishers let asktobler.com in; Derby and the three EEA layers don't.
- **Reader fixes from the shadow:** Derby and Clackmannanshire answer only WFS 1.0.0 (above); one retry on a dropped
  connection; a 45 s budget for further pages; a failed page leaves "may be more" set (the atlas clears it; asked of it
  in `docs/atlas-requests.md`).
- Goldens changed by the order of `checked` rows only (finishing order). `npm test` passes; browser checks run-card
  (250), publisher-read (12, new: the reader in a real page, desktop and phone), study (28).

## 16 Dec 2026 (~08:30): invariant 15, phase 2, steps 1 to 3: Tobler's own reader, built and switched off (Rob's yes, 07:20)

Design: `claude/publisher-reader-design-2026-12-16.md`; Rob said yes to all three questions (fall back to the atlas
until phase 4, recorded; Derby and Clackmannanshire may move from "not checked" to an answer; shadow in an Action) and
kept Crown Estate Round 5 as it is (a screen's use is viewing; Tobler isn't enhancing or selling the data).
- **Kept records** (`js/kept.js`): a WFS's JSON output format; GetFeatureInfo's settings, so England's surface water
  now has a kept service (`wms-feature-info`); the kept service is the one the atlas actually reads (answers queries, and
  never a GML-only WFS: WA's bush fire prone areas moved from its WFS to the MapServer layer the atlas reads); the
  atlas's `dataset_key`, `first_seen`, `first_seen_basis`. Two refreshes on `phase2-kept` (`keep-records.yml`), logged.
- **Found by what was kept** (the atlas's `lookup_layer`, live 07:00): a refresh looks each layer up by `{url, layer,
  title}` and falls back to the id (`resolveLayer`); 205 of 208 found by lookup, 3 by id (no service kept). A record
  under another id is kept as `atlas_record`, and the atlas route reads by it. Noted in `docs/atlas-requests.md`.
- **The reader** (`js/publisherread.js`, only `js/nativefeatures.js` imports it, I15): ArcGIS, WFS, OGC API Features
  and WMS GetFeatureInfo, the atlas's requests and answer shape, from the kept record; one Esri JSON converter
  (`js/esrijson.js`, the atlas's rule; `js/servicesite.js` uses it, so a site from a service keeps a hole whose first
  vertex touches its outer ring). 13 tests on recorded answers.
- **The switch** (`catalogue/readers.json`, in the screen config's version): `default: "atlas"`, `fallback: "atlas"`,
  and Derby's and Clackmannanshire's WFS are asked in version 1.0.0. The design guessed they read every box in their own
  grid; checked by hand in the cloud browser (16 Dec ~09:00) they refuse 1.1.0 (an exception report), read a 1.0.0 box
  in longitude and latitude and answer in British National Grid, named. So they're read natively like any WFS, in 1.0.0.
  `fetchLayer` routes by it; every layer answer, checked row and the record's `layers` table say `read_by`.
- No answer changes: the default is the atlas. Goldens changed only by `read_by` and the order of `checked` rows (the
  extra await before each fetch changes which layer finishes first; the rows were already in finishing order).
  `npm test` passes; browser checks run-card (250), sheet (71), service (66), study (28) pass; phone screenshots not
  looked at (no page change).

## 16 Dec 2026 (~07:15): licences after phase 1 (Rob's answers; invariant 15)

Rob's answer to "bindings cut to decisions only": **keep the bindings' wording**; runs go on reading the binding's
licence, and `kept.json` keeps the atlas's beside it. Two bindings changed:
- **Commonwealth Heritage List** (AU, `aed8fd81aeede592`): takes the atlas's licence, CC BY 3.0 (was "unknown" by his
  14 Dec ruling, R4: the service's own text says "All rights reserved"). Changed in `scripts/draft-config/map.json`'s
  `licence_overrides` (the ruling now records the new answer and the old one) and `au.json` re-drafted. Licence class
  unknown → open.
- **Crown Estate Offshore Wind Leasing Round 5 PDAs** (UK, `b19662f3493ef9a3`): the item's own licence text on ArcGIS
  Online (item `f14c2aa7ccdd40e9a7b3e443023a2197`, read 16 Dec) is **"The Crown Estate Public Data Licence (GIS) –
  Version 1.1"**, as the atlas says, not the Open Data Licence the binding named. Name corrected; class open → stated
  ("not confirmed for commercial use"). The licence limits use to viewing and forbids combining the data with other
  data; whether a screen may measure against this layer at all is with Rob (loose-ends R30). The same three areas are
  in the Wind Site Agreements layer (`4d4f3f1290943689`, Open Data Licence), already bound for the same check.
- **The refresh log** (`scripts/keep-records.mjs`, `js/kept.js` `bindingLicences`, `licenceDifferences`): each
  refresh adds a "Licences:" line naming every layer whose atlas licence now differs from its binding's and didn't
  last time (a new layer, or the atlas's text changed), and counting the standing ones (121 today, after the two
  above). `--all-licences` lists them all. Compared as written, spacing aside.

No count or flag changes: both layers were read before and are read the same way; only the licence words and class
in the record change. `npm test` passes; goldens updated for the screen config's version only.
## 16 Dec 2026 (~07:05): C18, candidate and site-file names at one point each (Tidy, small items; fault 37)

The candidates' and a dropped site file's names were symbol layers on the shapes themselves, so MapLibre placed them
its own way: a road candidate got a name at its vertices and an area's hung off it. Both now read their own label
sources (`cands-labels`, `sitefile-labels` in `js/ws/map.js`), one point per feature from `nameAt`, the spot a
place's own name uses (a point's own position, a line's middle, an area's inside), with the same layout as before.
`browser-choice` (a road candidate named once, at a point) and `browser-sitefile` (one name point per shape, cleared
with the file; desktop and phone) pass; `browser-placesearch` and `npm test` pass. Not seen with real lettering: the
checks run without the basemap's glyphs, so the sources are checked, not how the names look. Changes no answer.

## 16 Dec 2026 (~06:45): C16, show_on_map shows a place search's candidates (Tidy, small items)

`show_on_map` with ids from `find_place` (C1, C2…) said "Nothing to show": the page's map holds those as candidates,
not findings. `showFindings` (`js/ws/map.js`) now hands back the ids it doesn't hold (`missing`); `show_on_map`
(`js/placetools.js`) shows any that are candidates through the host's `showCandidatesById` (marks them and fits the
map to them) and reports `candidates_shown` and `not_found`. A host with no way to show candidates (MCP, the gate)
still says nothing to show. The tool's description names candidates too. `test/data.test.mjs` (candidates, mixed,
unknown ids, no host) and a `browser-choice` check (desktop); `browser-placesearch` and `browser-showarea` pass;
`npm test` passes. Not checked on a phone. Changes no answer (a screen's judge has no tools).

## 16 Dec 2026 (~06:10): a failed turn says "nothing was changed" only when nothing was (Tidy, loose-ends found lines)

A turn that failed always read "Nothing was changed by this request; try again", even when a place had been made,
removed or screened before the model call broke. `failedTurnLine` (`js/converse.js`) now says that only when no tool
outside `READ_ONLY` was started (finished, failed, or the direct run); otherwise "Some of it may have been done before
it stopped (see How I worked this out), so check your places and the map before trying again", and the steps stay
under the reply (they were dropped on an error before). The daily-cap message is unchanged. `test/failedturn.test.mjs`
(new) and two checks in `browser-choice` (desktop: a lookup-only failure, and a removal then a failure); `npm test`
passes. Not done: which change happened isn't named, and a tool that errored part way is treated as a change. Changes
no answer.

## 16 Dec 2026 (~05:30): ⚠ "themes", not "topics", in the no-check line (Tidy, loose-ends found lines; Rob's yes)

`noCheckLine` (`js/checks.js`) said "N topics have no standard check yet"; words people read say "theme". The same
line goes into the analyst's baseline, so it went through the gate on a branch (`tidy/nocheck-themes`): gate
`gate-nocheck-themes`, 65 of 65 must facts surfaced, no regressions against `gate-h7-2026-12-15`. Merged on Rob's yes
(16 Dec). `npm test` and `browser-run-card` (desktop and phone) pass after the merge. The ids stay topics in code.

## 15 Dec 2026 (~22:35): re-assess logs its tokens (Tidy, loose-ends found lines)

A re-assessment added its model call to the run's `usage` but its session-log line (`js/ws/runcard.js`) had no tokens,
so the digest couldn't count its cost. The line now carries `usage: { input_tokens, output_tokens }` (the turn's
shape: the run's usage after, less before), and the digest's re-assess line prints it. `browser-run-card` checks the
logged line has tokens (desktop and phone); `npm test` passes. Not done: the MCP engine has no re-assess. Changes no
answer.

## 15 Dec 2026 (~22:20): "undefined within NaN km" was browser-sheet's fixture (Tidy, loose-ends found lines)

The report `browser-sheet` prints (`/tmp/tobler-sheet/report.pdf`) read "undefined" in eight places and "undefined
within NaN km" for both flood checks: its made-up run had no stage, footprint, scale, reach range, method, flag
relevance, or check `answer`/`reach_km`, which every current record has (`test/fixtures/golden/screen.json`). The
report wasn't wrong for a real run, but the check couldn't have seen it if it were. The fixture is now record-shaped
(those fields, the flood checks as counts by band) and the check asserts the report and the busy run's report print no
"undefined" or "NaN"; the page-1 band check allows the flood line beside the schools. All four PDFs read with no hole;
71 checks pass; page 1 looked at. Not done: a guard in `js/reportpage.js` for share links from before these fields
existed (stage, relevance); an old link may still print "undefined" (small items). Changes no answer.

## 15 Dec 2026 (~21:50): H22, find_place reads one name pack, not all of places.json (Tidy)

`find_place`'s Natural Earth search (`searchNaturalEarth`, an exact lower-cased name) loaded the whole of
`data/ref/places.json` (447 KB now, not the 169 KB the note said) on a page's first search; a local site never needs
it otherwise (that reads the towns cells). `scripts/build-ref-packs.mjs` now also writes `data/ref/packs/places-names/`:
44 packs by the first letter of the lower-cased name (largest 49 KB, for S), whole rows in the file's order with their
row numbers, and `--check` (in `npm test`) keeps them current. `createReference` has `placesNamed(term)`: the index and
one pack, falling back to the whole file if the packs can't be read. Considered a single names file with row numbers
(about 150 KB, still loaded whole) and two-letter keys (more files for little gain). `test/refpacks.test.mjs`: every
name in the file, upper-cased, padded, cut short and lengthened (35,389 terms) finds exactly what the whole-file search
finds, reading no `places.json`; each named row is in one pack once; a failed pack read falls back. `places.json`
stays (wide areas list the places inside them). The page's activity line says "towns and cities" for the packs too.
`npm test`, `browser-placesearch`, `browser-choice`, `browser-showarea` pass. Place eval on the branch
(`eval/places/h22-names-10s/`, 10 described sites): six placed exactly as on 14 Dec (`r9-10s`), three closer, one
further (CBG Expansion: the model marked mine and port this time and the port was scored); Natural Earth answered in
neither run, so it shows the route still works, not the names (the test does that). Changes no answer.

## 15 Dec 2026 (~22:10): invariant 15, phase 1 built on branch `kept-records` (main chat; Rob's yes 21:25)
- **`catalogue/kept.json`**, from `scripts/keep-records.mjs` in `keep-records.yml` (by hand, on a branch, refuses
  main; Rob 21:10: refreshes only when someone runs one), logged in `catalogue/kept-log.md`. 208 layers: the 207 the
  catalogue binds and the boundaries tool's maritime boundaries. 4 have no feature service (surface water, AHN, two GA
  DEMs, as the proxy probe found); 14 are the atlas's own copies (`atlas_copy`, phase 3). The publisher's layer only:
  the atlas's endpoint names ("slug:0") aren't kept. The record's filter is kept (`service.query`, F102); the atlas
  applies a record filter only to OGC API Features today, so that is the one there is.
- **A run reads a kept layer's stored CRS from the file** (`js/nativefeatures.js` `storedDefinition`), the same value
  `get_dataset` gave, so the tolerance sent is the same. A layer not kept (being found) is still looked up, and what
  came back is taken; a layer brought in keeps that record on its `brought_in` entry and a re-run reads it.
- **The record's `layers` table** (service, stored CRS, attribution, catalogue page, date taken) travels in the share
  link (Rob: in full); the report's attributions and the data pack's services read it, and ask the atlas only for a run
  from before it (the pack says it looked today). Not the licence: runs keep reading the binding's (below).
- Tests: `kept.test.mjs`; I16 in `invariants.test.mjs` (where `get_dataset` may appear) and in
  `nativefeatures.test.mjs` (a kept layer: no lookup, same tolerance and positions, the same with `get_dataset` down).
- **Not done, back to Rob:** the bindings cut to people's decisions. 123 of 200 binding licences differ from what the
  atlas says now (e.g. "US federal government work: public domain" where the atlas has "unknown"), so the binding's
  licence is a reviewed judgement, not a copy, and moving runs to the atlas's would change licence classes.

## 15 Dec 2026 (~21:15): F102 closed, not a fault; SNES 503 asked of the atlas (main chat)
- **NL Soil Protection Act (`231d99a8a7586e28`).** The atlas record reads PDOK's WKPB layer filtered to
  `grondslag_code=WBA` (serious contamination decisions). The proxy probe (`scripts/probe-direct.mjs`) asked the
  unfiltered layer, which holds every public-law restriction, so its 100 was a count of other things. Asked with the
  filter, PDOK has no WBA in the probe's box nor in a 10 km box round Utrecht, and has WBA elsewhere; the atlas agrees
  (0, and 1 in the Rotterdam box of 7 Dec). The probe ignores records' filters, so a count gap on a filtered record
  isn't evidence of a fault; its finding that 197 of 207 read directly stands. For invariant 15: **the kept record
  must hold the record's filter**, or Tobler's own reader would count every restriction as contamination.
- Utrecht's box does hold WBB (an unusual incident) and WBI decisions, which the binding doesn't read. Whether the
  contaminated-land check should is a question of the check's meaning, put to Rob, not changed.
- **AU SNES (`b22a06982f5260d2`).** The probe's "0 direct" was its own query (SNES polygons are read without
  geometry; asked that way the publisher answers). But the atlas's `fetch_features` returned 503 on four calls today.
  No answer changes (SNES is a gap, `runs: false`); written up in `docs/atlas-requests.md`.

## 15 Dec 2026 (~21:15): H7, the statement's debt paid (main chat)
- **The analyst's lines go through `js/statement.js`.** The check line (`analystLine`) moved out of `js/ntrrun.js`
  without a word changed (a test pins it against `checkLine`); `partly` now travels on every statement kind, as the
  baseline always read it. The brought-in layers' lines (`broughtLine`, from `broughtRead` on the get_data reply's
  own word, `js/query.js` `layerRead`) were written by hand and could say **"none within 50 km" for a 500-feature
  sample with nothing in reach**, and "N within" for a sample. Now: a sample with nothing in reach is "not checked"
  with the same words the sources list uses; a sample with something reads "N+ … (only a sample came back)", its
  nearest "in the sample" unless a close-in answer was whole out past it (invariant 12). Whole answers read as before.
  An earlier run's `count`, `at_least`, `unread`, `not_checked` are dropped from what's brought in before re-reading.
- **The field-access test now holds `capped`, `partial`, `partly`** by receiver (`file receiver.field`), since layer
  answers share the names: 27 reads listed with why each isn't a check's answer turned into words; a new one fails,
  and so does a listed one that's gone. Mutation-checked (a `r.partly` read in `js/rundiff.js` fails it).
- Changes what the model reads only where a brought-in layer came back as a sample; no gate site brings one in, so the
  gate should be identical.
## 15 Dec 2026 (~21:25): the NSTA blocks anchor is back; issue #1 closed (Tidy, loose-ends small items)

The atlas knows `b7511d28c5973e49` again (atlas-probe run 49643653307): same title, publisher, service address, and
licence "not stated" (unknown, as `catalogue/anchors.json` holds it). Not re-id'd, so `anchors.json` is unchanged.
Why it went missing on 14 Dec isn't known here; likely the atlas's empty detail files (A1), worth a line to the atlas
chat. A release-watch run by hand (49643937157) passed every step, both atlas contracts included; issue #1 closed
with that evidence. `find_datasets` with a query alone is refused ("Give either lon and lat, or bbox"), so a name
search wasn't tried. Changes no answer.

## 15 Dec 2026 (~21:15): C24, the find box pushed off a short desktop window (Tidy)

Reproduced at 1280×560 with five suggestions: the list (351 px) never shrank, so the box ended 41 px below the window.
`.suggest` now has `max-height: max(96px, calc(100vh - 340px))` and scrolls (340 px is about the panel's header, the
box and margins, with room for the sites strip); phones keep their 34vh. The arrow keys now scroll the one in focus
into view (`js/ws/typeahead.js` `mark`), which phones lacked too. Checked by a scratch script at 820, 640, 560 and
440 px tall (box in view each time; unchanged at 820) and arrowing to the fifth at 440; `browser-typeahead`,
`browser-panel`, `browser-coords` and `npm test` pass. Not tested: a real trackpad or browser zoom. Changes no answer.

## 15 Dec 2026 (~20:55): Settings' empty "Finding places" heading removed (Tidy, loose-ends small items)

`index.html` had a `<fieldset>` with only its legend, left when the type-ahead setting went (13 Dec). Removed; nothing
read it. `browser-sheet`, `browser-units`, `npm test` pass; Settings looked at on a phone viewport. Changes no answer.

## 15 Dec 2026 (~20:45): the two phone browser checks (Tidy, loose-ends small items)

`browser-nowebgl` was a real page fault: `initFind` (`js/ws/find.js`) runs after `initMap` and put the short phone
placeholder over the "map can't start" reason, so a phone without WebGL had a dead box with no why. It now leaves a
disabled box alone. `browser-coords` was the check: the phone hint is cut to "Where should we look?" on purpose (one
line in a ~160 px box), and the welcome card still offers "Paste coordinates"; the check now holds the phone to that
hint and the desktop to naming coordinates. Both checks, `browser-panel`, `browser-typeahead` and `npm test` pass;
the phone screenshot of nowebgl looked at. Changes no answer.

## 15 Dec 2026 (~20:30): invariant 15, "the atlas finds; Tobler keeps" (Rob, 20:16, R30)

Added to `CLAUDE.md` as phased, not yet true and not tested, with its four phases and the proxy probe's finding (no
default proxy). Until phase 4, new code doesn't add atlas calls to a run. `help/geodesy.html` read against it: its
"fetched in their own coordinates too, through the catalogue" is still how it works today, so no change.

## 15 Dec 2026 (~20:20): the proxy probe (H23, for R30 "the atlas finds; Tobler keeps")

Rob's worry: if Tobler reads publishers itself instead of through the atlas's server-side `fetch_features`, how many
services stop answering? `scripts/probe-direct.mjs` (`direct-probe.yml`, run 49635989928; results in
`eval/direct-probe/2026-12-15/`) asked all 207 layers bound by `atlas_id` both ways, for the same 1 km box round a
feature the publisher gave, with `Origin: https://asktobler.com`.
- **197 answer both ways and allow a browser (CORS)**; 181 of those give the same count (direct capped at the
  atlas's 100). Every publisher server that answers the atlas answered directly; one (Derby, WFS) sends no CORS header.
  So a page could read nearly every bound layer itself: **no default proxy needed**, and "a proxy is a door" can stand.
- **4 fail both ways** (EEA's Natura 2000 and CDDA MapServer, 503; FEMA NFHL, slow): down, not a regression.
- **4 have no feature endpoint** (protocol `api`: England's surface water flooding, AHN and both GA DEMs): read by the
  atlas's own GetFeatureInfo and sampling paths. Tobler would need its own readers for these (phase 2).
- **14 are the atlas's hosted copies** on `pushpingeo.github.io` (GeoJSON tiles; CORS fine): phase 3.
- **2 WFS servers ignore the requested CRS** (Derby, Clackmannanshire): the atlas refuses them, the direct count read 0.
  Tobler's native reader may handle them; neither path does now.
- **2 counts disagree:** NL Soil Protection Act decisions (`231d99a8a7586e28`, OGC API): 100 direct, 0 from the atlas,
  a possible silent empty (F102); AU SNES (`b22a06982f5260d2`): 0 direct, 100 atlas, likely the probe's count query.
- Speed: median 0.19 s direct, 0.56 s through the atlas (runner times, one request each).
Not shown: the runner is GitHub's, not Cloudflare's; a count, not features, native coordinates or paging, so
answers aren't compared feature by feature (that's phase 2's shadow test, through the gate).

## 15 Dec 2026 (~20:00): closed loose ends, moved out of `claude/loose-ends.md` (Tidy; Rob asked)

Everything struck through in the loose-ends list, moved here so the list holds only what's open. One line each: the
id (ids are never reused), what was decided or done, and where the detail is. Most have their own entry below.

**Rob's answers (R).** All 14 Dec unless dated.
- R1 releases: yes to beta.asktobler.com, two beta Workers, live deploys only from release tags, v1 once gated. Built
  as H6.
- R2 dwellings: "nearest dwellings: not checked" now, with the city caveat and the report's "within 50 m" line
  (`689cabd`); address data (AddressBase, BAG, G-NAF) later, licences first.
- R3 the consultant's points: (a) the NNN gets its own provincial-policy line (`95ddb00`); (b) source, date and
  licence in the appendix only; (c) settled by (a), see R24.
- R4: the CC BY 3.0 record whose service says "All rights reserved" reads unknown (`50263c1`); NOAA stays public
  domain.
- R5: per-user limits stay per-IP until accounts; no tester codes.
- R6: no "ask any atlas dataset" yet; paging or server counts so city sites don't read "at least 500"; minimum
  accounts before anyone pays. Paging and counts wait in loose-ends P.
- R7 (12 Dec): the Worker's historic-maps sphere guard stays, an accepted exception to invariant 2 (H12).
- R8: keep the OS grid reference in the site line and output schemas on MCP tools (both in loose-ends P); drop
  "confidence: low" on self-defined sites.
- R9: place calls time out at 4 s; the place eval held (`9ff83e3`).
- R10: no second question under a place card, written by code (`6a69428`); the run card at half height on a phone
  (`d023921`); the four panel ideas wait in loose-ends P.
- R11: PDF drop widths stay 100, 250 and 500 m.
- R12: deletions done (`aeebcaa`). Rob still deletes `claude/gigs-agent-handover.md` himself (loose-ends T15).
- R13: "we" on the Claude and ChatGPT page; the classic-GIS figure redrawn (`dbb58ba`).
- R14: the four data sources and both grids after housekeeping, licences first (loose-ends P).
- R16: MCP's "other sites" in one line, aged out at 90 days (`ed56409`).
- R17: heritage's magenta stays.
- R18: a deleted shape's card folds to one line (`0c8a763`).
- R19: the analyst's chat tables short, pointing to the map key (tobler-skills `ea197f5`, `04b1a43`).
- R20: the project instructions' stack line updated by Rob.
- R21: I15 is its own invariant (14) in `CLAUDE.md` (H12).
- R22: thinking for the screen's judgement: closed, left as is.
- R24: R3a settles R3c, nothing to build; the NL national-sites sentence confirmed.
- R25 (F101): watch `returned_by_service` first, then the atlas ask for a whole-layer count. Watched (nothing seen
  again); ask written (A8). F101 stays open until the atlas ships it.
- R26: the beta Workers' config, yes; built (H6 step 2).
- R27 (15 Dec 18:52): v1 cut. `release.yml` succeeded; tobler tag `v1` on `b567269`; asktobler.com serves v1
  (checked 19:40).
- R28 (15 Dec): Rob widened `TOBLER_SKILLS_TOKEN` to read and write; the next release tags tobler-skills too.
- R29 (15 Dec 19:23): basemap labels in Latin script only, on every screen size (entry above, `e86b1c0`; on main, in
  the next release).

**Housekeeping (H).**
- H1 NL, AU and the US labelled experimental (`1cbcd03`).
- H2 the US config's missing parts, with F94 (`7e40be0`…`a2c99d5`, `ea9ca30`, `5e09fa1`).
- H3 and H15 `npm test` runs every file and lists every failure (`f55c5c6`). Left in loose-ends: browser checks in CI.
- H4 invariant 13's tests (`4fbbb69`) and its reach half (`46a54d0`).
- H5 replaced by H14.
- H9 curation notes out of the report's sources appendix (`1fa6c9b`).
- H11 the architect's findings sorted into F91–F93 and H13–H18.
- H12 the repo docs that drifted (`b4caacc`; invariant 3 `f8e9dca`).
- H13 golden-record tests.
- H14 `ntrrun.js` split: moves (`bce7dba`), workflow hooks (`e601a87`), `docs/run-object.md`.
- H16 bundled page and reference packs (`d54f752`, `cfbb2ff`); left: the fonts (R29, done) and `places.json` (H22).
- H20 the work from Rob's 14 Dec answers. What's left after housekeeping (R6, R8, R10, R14) is in loose-ends P.

**Faults (F).** F80 who-to-ask lines (`04396ff`); F81 counts and timeout words (`c7277e3`); F82 "within 150 m"
(`43d9817`, `dfd5be2`); F88 dwellings (R2); F90 country gates built (H19); F91 UTM zones read with their datum; F93
"on the site" has one owner (`4fbbb69`; the raw-degree "same feature?" tests stay open in loose-ends); F94 US
critical habitat inland (with H2); F96 the map that didn't move (`3cd3b62`).

**Rob tried (T).** T4 contamination desk study: reasonable for current coverage. T6 Claude Desktop map, trackpad,
phone popups: fine apart from C27. T7 docs on a phone and in Safari: fine. T10 busy site and report map: fine. T11
OAuth redirect: became H21. T14 F96 on the live map: lands every time.

**Small items.** C28 freehand on the phone wasn't lost (freehand on the page itself is in `claude/enhancements.md`);
`browser-web`'s cold first load gets one retry (`7d5cf14`); plain http now redirects to https on both hosts (Rob,
Always Use HTTPS, 15 Dec; checked 19:40).

## 15 Dec 2026 (~19:40): the workspace basemap's labels in Latin script only (Rob, 19:23: "Latin only")

- **Why:** the font files left on a slow phone (H16's "after"). Positron writes a name in two lines where the feature
  has a non-Latin name (Latin, then the local script), and each script is its own set of font files: the UK start view
  pulled Cyrillic, Hebrew, Arabic, Georgian and Tifinagh ranges for labels at its edges. Rob chose from a comparison
  (three styles at the UK start view and Athens, with font counts) between this and Latin only in one font.
- **The change** (`js/basemaplabels.js`): wherever a label joins `name:latin` to `name:nonlatin`, it keeps
  `name:latin`; nothing else in the style changes (fonts, sizes, colours). Applied with MapLibre's `transformStyle`:
  the workspace map is made with no style and `setStyle(BASEMAP, latinLabels)` straight after, and the service
  panel's small map the same. **Judgement calls:** all screen sizes, not phones only (the UK, NL, AU and US look the
  same either way, and one look is simpler); the report's, map series', sheet's and video's basemaps are unchanged
  (a printed map abroad may want the local name; not asked).
- **Measured** (the workspace on a 390-pixel phone, Europe/London, the real basemap, the opening view): font files
  fetched 30 before, 5 after (Noto Sans Regular, Italic and Bold Latin ranges). Elsewhere the local script goes and the
  transliteration stays (Αθήνα → Athens).
- **Tested:** `npm test` (109 of 109, `test/basemaplabels.test.mjs` new); browser checks welcome, ux, draw, mapmoves,
  sitezoom, service, cluster, startview, loading (they block the basemap, so they prove the fallback and the page);
  the real basemap by hand as above, with a screenshot. No answer path changes, but it's under `js/`, so the next
  release needs a gate run after this commit.

## 15 Dec 2026 (~08:10): H16 measured after, on beta (`cfbb2ff`, the same script, place and profiles as before)

| | Before, fast link | After, fast link | Before, slow 4G | After, slow 4G |
|---|---|---|---|---|
| Page code running | 1.7 s | 1.2 s | 8.6 s | 5.7 s |
| Map drawn | 3.6 s | 2.8 s | 27.6 s | 24.9 s |
| First answer, "Linlithgow Palace" | 9.1 s | 10.7 s | 15.9 s | 14.3 s |
| Requests to a drawn map | 184 | 70 | 184 | 70 |
| Tobler's JS (wire) | 122 files, 830 KB | 8 files, 484 KB | same | same |
| Reference JSON for a first place | 1,061 KB | 258 KB | same | same |

- The answer's time is the model's and varies run to run (one run each).
- **What's left on a slow phone is the basemap's label fonts:** 30 requests, 1.41 MB, unchanged, about 9 s of the 24.9.
  A Latin-only or English label style for phones cuts them to 0.1–0.4 MB a view (mock-up shown to Rob, 15 Dec; his
  call).
- Of the 258 KB, 169 KB is `places.json`, read whole by `find_place`'s Natural Earth name search (the analyst's
  place-finding, not `describe`); the packed layers are about 89 KB. A name index for it is a separate job.
- Served as built: `/js/app-*` with `cache-control: public, max-age=31536000, immutable`; brotli; the deploy's own
  check passed browser-web at the version's preview address (39 of 39) before promoting.

## 15 Dec 2026 (~08:00): H16 part B, reference data in packs (Rob's yes 05:54: "B through the gate")

- **Before:** a first place loaded 1.06 MB of reference JSON on the wire (coastline 533 KB, countries 347 KB, places
  169 KB); a first screen planned anywhere in the US outlines' window, which takes in Canada and Mexico, loaded all
  of them (1.0 MB), and Australia's (560 KB) the same.
- **Packs** (`scripts/build-ref-packs.mjs`, committed under `data/ref/packs/`, `--check` in `npm test`): countries,
  coastline and the four region files split into packs of whole features, unchanged and each stored once, with an
  index of each pack's box. Countries and coastline in 10° cells, the region files in 2° (councils are small); a
  feature spanning more than 20° has a pack of its own. Pack files are named by their contents; only the index is
  stamped. The whole files stay: they're the packs' source and the whole-world questions read them (a country by
  name, the fallback map, the developable area's UK nations, MCP's sheet).
- **Reading them** (`js/reference.js`): `near(layer, box)` gives the features whose box meets `box`, in the whole
  file's order (a question that stops at its first match answers as before). `describe` reads the countries near the
  shape and its anchor; the coast distance reads coastline packs nearest first and stops when the next pack's box is
  further than the best line found (each line's box is inside its pack's, so the whole-file search would have
  stopped before it); places only for a wide area or when the towns cells fail, the only times they're read;
  `landFromRegions`, `regionsNear` and `nearestBoundaries` read the packs meeting the box they already narrowed by.
  `areasNear`'s island rule needs outlines beyond the box: with a pack read it now says so (`needsAll`) and the
  whole file is read, so its answer doesn't move. **Found by the side-by-side test:** an empty pack read had returned
  "no areas" before the island rule could ask; fixed before anything shipped.
- **Proof:** `test/refpacks.test.mjs` answers the same questions both ways (whole file and packs) on random points
  worldwide and in the four regions' windows, beside real coastline, at borders, small islands and the date line,
  and on squares up to 40 km: countryAt, the coast distance, regionsNear at three reaches, describe and the nearest
  boundaries. In `npm test` at a smaller size (219 points, 108 shapes, about 50 s); `REFPACKS_N=4` ran 2,623 points and 674 shapes, all the
  same. The golden records are identical. A first place at Linlithgow reads no whole file.
- `build-region-areas.yml` re-packs after rebuilding the outlines; `build-uk-areas.mjs` says to. `help/places.html`
  read against `landFromRegions` (the rule is the same); it now names the US outlines too, which it had missed since 13 Dec.

## 15 Dec 2026 (~07:30): H16 part A, the pages' code bundled (Rob's yes 05:54; plan: `claude/bundling-design-2026-12-15.md`)

- **Before** (beta, `ded48a3`, a cold phone, `scripts/measure-load.mjs`): on Lighthouse's slow 4G the page's code ran
  at 8.6 s and the map was drawn at 27.6 s; 122 module requests, 830 KB on the wire; the map is only created once every
  module has run, so the basemap started at 7.5 s. On this workspace's own link: 1.7 s and 3.6 s.
- **The built copy only.** `web/build.mjs` bundles the five pages' entry modules with esbuild (ESM, code splitting,
  minified, names kept, linked source maps, target `esnext`: the same syntax the source already ships) into
  `js/app-*.js`, content-hashed. The repo's own pages stay unbundled, so local work, the route-local browser checks and
  the MCP image are unchanged, and `scripts/stamp.mjs` still stamps them (its page list is now `scripts/pages.mjs`,
  shared with the build). **Judgement call:** the bundles sit in `js/`, not a subfolder, because three modules find
  data by `new URL("../…", import.meta.url)`; a subfolder would have moved those addresses.
- **The built page:** the module script points at the bundle; each static chunk gets a `modulepreload` so a phone
  asks for them together; the import map keeps only what's still loaded unbundled (the voice worker and Kokoro, by
  `import.meta.resolve`); MapLibre is `defer` (deferred and module scripts run in document order, so it's there
  first); a `preconnect` to the basemap's host. `/js/app-*` is cached for a year, `immutable` (`web/_headers`).
- **Invariant 6:** only repo files go in. The two vendored aliases (`@turf/turf`, `osmtogeojson`) resolve to
  `js/vendor/` as the import map does; any other bare import fails the build (tested in `web/test.mjs`), and the build
  refuses a page that loads a script from another host. Vendored files are still served as they were (MapLibre is
  not bundled: four pages use its global).
- **Browser checks:** `TOBLER_DIST=1` makes route-local serve `web/dist`. Three checks reached into the page's modules
  from outside (`import("./js/ws/map.js")`), which a bundled page doesn't share; `window.__ws.fns` now hands them the
  page's own functions (mapmoves, sitezoom), and `browser-pdf` accepts pdf.js and pdf-lib as bundled chunks with the
  worker from `js/vendor/`. All route-local checks were run against the bundle: every one passes but the two phone
  checks that fail the same way on main's source (`browser-coords`, `browser-nowebgl`, in loose-ends); `browser-voice`
  skips here (no voice stand-in), `browser-web` runs at the preview address on deploy.

## 14 Dec 2026 (~23:30): H6 step 4, releases (Rob's go 21:02: "proceed"; v1 not cut, that's his yes)

- **A push reaches the preview only.** web-deploy and worker-deploy deploy tobler-web-beta and tobler-api-beta;
  asktobler.com (tobler-web, tobler-api) changes only through `release.yml`. Until v1 is cut, asktobler.com stays on
  the last commit deployed before this change. MCP tracks the preview (Rob, 12 Dec) and now links to its pages
  (`PUBLIC_BASE` = beta.asktobler.com), so a run made by main's code opens in main's pages.
- **`release.yml`** (by hand; `dry_run=yes` by default): vN only from main, vN.M only from `release/vN`; the tag free
  in both repos; every test (root, tobler-skills, worker/, web/); the gate check; both repos tagged here first (so
  the build reads "vN") and a `git push --dry-run` of each tag proves the tokens may push; then tobler-api and
  tobler-web from these commits, each staged; if tobler-web fails, tobler-api is rolled back to what it was (a
  release's page never talks to another release's prompts); then the tags are pushed. **Judgement call:** tags are
  pushed last, so a release whose deploy failed leaves no tag to clash with a retry.
- **The gate check** (`scripts/release-gate.mjs`, `test/release-gate.test.mjs` on throwaway repos): a full, live gate
  run (not report-only, all sites, clean checkouts), threshold met, no site that didn't run, regressions only with
  Rob's words (`explained`, which go in the tag's run log); its gated commits (`commits.json`, written by
  `scripts/replay-gate.mjs` since today) must be the ones tagged or earlier on their line, with nothing between them in
  tobler's `js/`, `catalogue/`, `data/`, `skills/` or tobler-skills' `skills/`, `src/`. **Judgement call:** those
  paths are the ones CLAUDE.md says need the gate; a change to `worker/` (limits, routes) or a workflow doesn't.
- **Hotfix lane:** fix on main, cherry-pick onto `release/v1` (from the tag), gate that branch with the release's own
  skills (`replay-gate.yml` gained `skills_ref`, tobler-skills `6de8bc2`: it reads the skills from that tag and copies
  only the run's folder back, so main's baseline isn't moved), then `release.yml` on the branch with `skills_ref=v1`.
- **The nightly watch** (`release-watch.yml`, 03:41 UTC; Rob's worry about the atlas breaking a release): the atlas
  contract (`scripts/atlas-contract.mjs`: the four tools tobler-api lets a page call are listed, and every layer the
  checkout binds, about 200, resolves with title, publisher, licence and endpoints) for what asktobler.com serves
  (read from its own pages) and for main; browser-web on asktobler.com, expecting that release; the API check. A
  failure opens an issue here, or comments on the open one. The atlas side (only add; retire nothing a live release
  reads until the next release) is an ask in `docs/atlas-requests.md` (A9). Cost: one 5-token Claude call a night.
- **Not built:** a run opened in an older page than made it doesn't yet say so (design's "what's shared"); step 5's
  help-page line. Both in loose-ends H6.
- **Found by the first dry run** (49402325298): `TOBLER_SKILLS_TOKEN` reads only, so tobler-skills can't be tagged
  from here. Rather than a secret change (Rob's call), tobler's tag names tobler-skills' commit, and a hotfix passes
  that commit as `skills_ref`; tobler-skills is tagged too once the token may write (release.yml tries each time).
- **Tested:** `npm test` (106, with `release-gate`, `atlas-contract`, `staged-deploy`), tobler-skills' tests. Gate
  `h6-release-candidate` on main (a8febe7, skills 527d2be): 65 of 65, no regressions. **Dry run of v1**
  (49403301542, main f54c980): every test, the gate check covered (no answer path changed since a8febe7), tobler's tag
  pushable, the checkout read as "v1"; nothing tagged (checked: no v1 tag on either remote). A push since this change
  (0f2311a) deployed beta only: asktobler.com still says "preview 2026-12-14 a8febe7", beta "…0f2311a". **The watch,
  run by hand** (49404179074): asktobler.com and tobler-api passed; the atlas contract found one real fault, the
  NSTA UKCS blocks layer bound in `catalogue/anchors.json` (`b7511d28c5973e49`) is gone from the atlas (place-finding
  reads that service directly, so no answer changes; provenance points at a missing record), and opened issue #1.
  **Not tested:** a real release (v1 waits on Rob), a hotfix end to end, the nightly schedule firing.

## 14 Dec 2026 (~22:30): H6 step 3, staged deploys (nothing serves anyone until it's been checked)

- **One script for every Worker** (`scripts/staged-deploy.sh`, its order held by `test/staged-deploy.test.mjs` against
  a stand-in for wrangler): what serves now → `wrangler triggers deploy` (routes and the workers.dev and preview
  settings, as a plain deploy applied them; not staged) → `wrangler versions upload` with the secrets
  (`--secrets-file`) → reach the new version before anyone else → the check → promote at 100% → the live check, which
  rolls back to the old version if it fails. A failed check never promotes; where the new version was at 0% beside the
  old, the old goes back to 100% alone. A Durable Object migration can't go up as a version: that deploy fails at the
  upload and needs a plain `wrangler deploy` by hand.
- **How each is reached:** tobler-web and tobler-web-beta at the version's preview address (`preview_urls = true`),
  with `browser-web`; with no preview address they aren't promoted (`NEED_PREVIEW`). tobler-api-beta: **no preview address** (checked live
  on the first run, 49394714335: with `preview_urls = true` Cloudflare still answered `has_preview: false`; it
  implements no Durable Object, but binds to tobler-api's), so it's staged like tobler-api; the setting was taken out. tobler-api (Counter, LogStore: no preview address) at 0% beside the old version, by
  `Cloudflare-Workers-Version-Overrides`. The preview goes first in each workflow; if it fails, the release isn't
  touched.
- **Proving which version answered:** a `version_metadata` binding (`VERSION`) on both APIs; `/health` returns
  `{ id, tag }` and every reply carries `x-tobler-version`. `worker/live-check.mjs` replaces the workflow's curl
  checks (the same ones: health, a refused origin, atlas, skills, a 5-token Claude call, FIRMS, a log written and read
  back, and the preview refusing asktobler.com) and fails any reply from another version. An override can be ignored
  while a deployment spreads, so the check waits 20 s and is tried three times. **Not covered:** the Durable Objects
  (Counter, LogStore) stay on the old version's code until promotion, so a change to their class code is checked only
  after it serves.
- **Secrets:** loaded into the version as it's uploaded, added to the ones it inherits; never changed while traffic is
  split. MCP's go in with its deploy (`--secrets-file`), so one MCP deploy is now one version, not two.
- **The page at a version's address** (`js/config.js` `isWebHost`, `isBetaHost`): `<8 hex>-tobler-web(-beta)` on
  robdunfey.workers.dev is a tobler-web page, so `/hosted/` and `/runs` are that version's own code, and a preview
  version talks to tobler-api-beta. It still can't hold a conversation there (the APIs' origins don't list it).
  **Judgement call:** without this, `browser-web` on a version's address would have tested the old code's `/hosted/`
  through data.asktobler.com and skipped Copy link's stored run.
- **MCP:** deploy, then check (Rob's call); each deploy's message names its commit (`tobler <sha> skills <sha>`).
  If the check fails, the commit that served before is deployed again, image and all, then checked. A Worker rollback
  alone would leave the new engine in the container (`wrangler versions` never changes the image). It rebuilds with
  tobler-skills' main as it is now, not as it was. Before this, deploys recorded no commit, so the first failure after
  this change can only roll the Worker back (and says so).
- **Showing the failure path:** each deploy workflow takes `fail_check=yes` by hand (the preview only, for web and
  API; the live check for MCP).
- **The live check after promoting knows which release it should see** (`EXPECT_COMMIT`, `EXPECT_RELEASE` in
  `browser-web`): on the first run tobler-web's workers.dev address still served the old commit 15 s after
  promotion and the check passed on the tag's shape alone. Now it must be the commit just deployed, tried three times
  20 s apart.
- **browser-web's cold first load** (small item): the first visit to the workspace and the report gets one more try
  if it misses its wait, and says so; every later wait is as strict as before.
- **Tested live:** every push since (7d5cf14, 5dd0713, a8febe7, 0f2311a) went through the staged route on all four
  Workers, each check passing at the new version before it served. **The failure path, on the preview**
  (`fail_check=yes`): worker-deploy 49397228245 put tobler-api-beta's new version at 0%, its checks passed, the forced
  failure put the old version back alone, and `/health` from here still named the old id; web-deploy 49397232706
  checked tobler-web-beta's new version at its preview address (39 of 39), then refused to promote it, and the release
  steps were skipped. **MCP's rollback, live** (49399721911, Rob's go 20:57): a8febe7 deployed and checked, failed on
  purpose, 7d5cf14 deployed again image and all, and its client check passed; about 6 minutes on a container that
  restarted. Local: `npm test`, `worker/` (30, with live-check against the local Worker), `web/`; browser-web against
  `wrangler dev` (35 of 35), browser-welcome, browser-run-card. **Not tested:** a real Durable Object migration (it
  should fail at the upload and leave the old version).

## 14 Dec 2026 (~21:00): H6 step 2, the preview's Workers (Rob's go, 20:24)

- **beta.asktobler.com:** `tobler-web-beta` (`[env.beta]` in `web/wrangler.toml`, a Custom Domain, the shared
  `tobler-runs` bucket, its own rate-limit namespace 5002) and `tobler-api-beta` (`[env.beta]` in
  `worker/wrangler.toml`, the same vars but `ALLOWED_ORIGINS`: the preview's pages only, held in step by
  `test/wrangler-envs.test.mjs`).
- **Rob's three choices:** (a) asktobler.com keeps deploying on every push until `release.yml` exists (step 4), so
  `web-deploy.yml` and `worker-deploy.yml` deploy both; (b) the preview shares tobler-api's counters and session logs
  (Durable Object bindings to tobler-api's `Counter` and `LogStore`, so one daily cap, one log store, and a visitor's
  limit counts across both); because tobler-api-beta implements no Durable Object, a version of it can have a preview
  address in step 3; (c) MCP stays deploy, then check, with a rollback.
- **Secrets:** `worker-deploy.yml` loads the same four GitHub secrets into tobler-api-beta (`secret bulk --env beta`).
  No new secret. **Cost:** none on Workers Paid.
- **Live checks:** `worker-deploy.yml` runs its checks against both APIs, each with its own pages' origin (the log
  written through the preview is read back through it, from the shared store), and shows the preview refusing
  asktobler.com's origin. `web-deploy.yml` waits for beta.asktobler.com's certificate, then runs `browser-web` on all
  four addresses; `browser-web` now also checks the page's release tag and that it talks to its own API.
- **Session logs carry the page's release** (`js/sharelog.js`, in each entry's `log`), so the digest can tell the
  preview's sessions from the release's. The digest doesn't use it yet.
- **Tested:** `npm test` (103 of 103, the new `wrangler-envs` test included), `worker/` and `web/` tests; dry runs of
  both `--env beta` configs; `browser-welcome`, `browser-run-card`, `browser-ux`. **Live:** worker-deploy
  (49386928442) uploaded both APIs and their secrets; both answered every check (atlas, skills, a 5-token Claude call,
  FIRMS, a log written and read back), and the preview refused asktobler.com's origin (403). web-deploy (49386928334):
  `browser-web` passed on all four addresses (each page carries "preview 2026-12-14 7ae5950" and talks to its own
  API; stored runs through the shared bucket on beta) on a re-run; the first run's "draws its map" failed once on
  tobler-web-beta's first cold load (as the report wait did once at ~20:10), so `browser-web` on a first load is
  flaky (small item). beta.asktobler.com answered at once, certificate included. Not tested: a full screen on beta.

## 14 Dec 2026 (~20:30): H6 step 1 (which version made a run; the page's API by host), and the step 2 check

- **`release` on every run record** (step 1 of `claude/release-design-2026-12-12.md`; R1 answered 14 Dec): "v1" or
  "v1.1" from a release tag at the commit, "preview <commit date, UTC> <short commit>" from main, or "local" where no
  build stamped one (a checkout, a test, a browser check, github.io). One module says the names (`js/release.js`); a
  host brings its own (`host.release`), and `settleRecord` writes it, checked, so a stray value reads "local", never a
  release. Where each host's comes from: tobler-web's build puts `<meta name="tobler-release">` in every served page
  (`web/build.mjs`, from git); the MCP image carries `mcp/release.json`, written by `mcp-deploy.yml` before the image is
  built (a new step there; the Dockerfile copies it if present); the gate and try-requests read git
  (`scripts/release-of.mjs`, which `TOBLER_RELEASE` overrides for step 4's `release.yml`). **Judgement call:** a
  checkout with changed tracked files reads "local", not its commit, since the commit wouldn't say what ran; a
  preview is dated by its commit, not the build, so one commit always has one name.
- **Where it shows:** the report's method line ("run by … in Tobler preview 2026-12-14 a1b2c3d"), its footer ("Made
  with Tobler preview …") and printed footer, the data pack's about table, MCP's screen reply ("Made by Tobler …")
  and `get_run` JSON, and settings' About on the page ("This is Tobler preview …"). It travels in the share link
  (`slimRun`'s allow-list, lesson 8). Runs from before today have none and every output says nothing for them. For
  MCP it's added beside `getRun`'s result in `mcp/engine.mjs`, not inside `getRun`, which Tobler's own analyst reads.
- **The API by host** (`js/config.js` `apiFor`): beta.asktobler.com and tobler-web-beta's workers.dev address go to
  tobler-api-beta; everything else to tobler-api as before. `BETA_HOSTS` joined `WEB_HOSTS` (hosted files and stored
  runs through the site). Neither beta Worker exists yet (step 2, waiting on Rob's look at the config).
- **Goldens:** all five change by one line, `"release": "local"`, and nothing else.
- **Step 2's check (`wrangler versions upload`):** written up in the project's `claude/lessons.md` ("Hosting,
  Cloudflare and deploys"). In short: routes are untouched by versions; tobler-web stages cleanly with a preview
  address; tobler-api gets no preview address (it implements Durable Objects) but can be checked through a version
  override at 0%; tobler-mcp's container isn't staged by versions at all.
- **Tested:** `npm test` (102 of 102, the new `test/release.test.mjs` included), `worker/`, `web/` and `mcp/` tests;
  `browser-sheet` (new check: the release in the method line, footer, printed footer and data pack, from a share
  link) and `browser-run-card` (new check: the page's run says "local" and settings' About says so); every other
  browser check, one at a time: all pass but `coords` and `nowebgl`'s known phone checks; `voice`, `voice-speed` and
  `web` not run (no voice stand-in; `web` needs `wrangler dev`). `node web/build.mjs` puts the tag in all 22 pages.
  `wrangler versions upload --dry-run` for all three Workers. Replay gate on the branch (`h6-release-field`,
  49375283398): 65 of 65, no regressions against `h14-workflows`; its records carry "preview 2026-12-14 be260e4".
  Not tested: a live deploy's tag (it shows after the next web deploy and MCP deploy).

## 14 Dec 2026 (~17:40): H14 finished (workflow hooks, re-exports dropped); F101 watch and the atlas ask

- **The run object written down** (`docs/run-object.md`): every field, by the stage that adds it (about 70 with the
  stages' own). A new field goes there.
- **Workflow hooks** (`js/workflows/screen.js`, `study.js`, `budget.js`, described in `index.js`): `setup`,
  `checksFor`, `reachFor`, `judge`, `settle`, `headline`, plus five traits (`byRelevance`, `interim`, `patient`,
  `topicGaps`, `broughtIn`), each read by one stage. **Judgement call:** the architect's list had no traits; five
  yes/no choices (relevance order, the early draw, Overpass's patient wait, "topics with no check", re-fetching
  brought-in layers) read more plainly as named flags than as one-line functions. `openRun` sets `run.workflow` from
  the entry (`workflowOf`). No stage branches on `study` or `budget` now; `gatherChecks` still passes the study's id to
  `planChecks` and keeps `run.budget` (the budget plan, data). `getRun` still reads a stored record's `budget` to shape
  its reply: that's a record, not a run. Study-only and budget-only code moved with its workflow: `studyPrompt`,
  `studyMessage`, `settleStudy` to `study.js`, `budgetFrom` to `budget.js`; the session's three setups are the
  workflows' `setup`. `studyTurn` is `oneTurn` (any workflow's one turn; the prompt is now always passed). The repair
  of a cut-off reply stays shared in `judge`; each workflow gives its prompt and wording. `ntrrun.js` is 989 lines.
- **Re-exports dropped:** `ntrrun.js` no longer re-exports `js/run/`; 15 importers repointed by a script that split
  each import (page, scripts, tests). The invariant tests that name `js/ntrrun.js` still point at code that stayed
  there (`presentationCrs`, `layerAnswers.set`, `complete_within_km`, the capture keys in `joins.test.mjs`), and each
  asserts it found it, so none passes vacuously. `steering.test.mjs` scanned `ntrrun.js` alone, so since the moves it
  had missed `js/run/`; it now scans `js/run/` and `js/workflows/` by folder.
- **Done in one change, not one commit per stage:** the hooks went in across the stages together and the goldens were
  run after, then again after `session.js` and after the re-exports. Identical each time.
- **F101 watch (R25 (d)):** UK gate `f101-watch-2026-12-14` on main (49337900692): 65 of 65, no regressions. 279
  checked entries carry `returned_by_service`; 113 read "none in dataset" with 0 sent, and none of those layers had
  features at the same site in any earlier gate (all 484 entries matched an earlier one by site, dataset and check).
  At Kirkton SEPA's authorisations layer sent 16; `air.permitted-sites` reads none with 16 sent (its filter), so the
  field tells the two cases apart as meant. Not seen again. **R25 (b):** the atlas ask for a whole-layer count on an
  empty ArcGIS answer is written (`docs/atlas-requests.md`, 14 Dec ~17:30).
- **Tested:** `npm test` (101 of 101: 98 test files and 3 checks; the 102 in the ~16:40 entry was a miscount); goldens
  identical after each step; every browser check, one at a time: 35 pass, `coords` and `nowebgl` fail only their known
  phone checks (small items), `mcp-map` passes with the private skills; `voice` and `voice-speed` skipped (no voice
  stand-in here) and `web` not run (needs `wrangler dev`), none touched by this. Replay gate on the branch
  (`h14-workflows`, 49341407726): 65 of 65, no regressions against `f101-watch-2026-12-14`. The gate runs screens only:
  the study and the budget are held by the goldens and `browser-study`, `browser-budget`.

## 14 Dec 2026 (~16:40): H14 steps 2–3 (ntrrun.js split, the moves), H4's reach half, H7's first part

- **H14, the moves (main chat; the Tidy brief's 8b).** `js/ntrrun.js` (1,765 lines) loses four groups to `js/run/`:
  `ids.js` (finding, evidence, OSM, query and entity ids, `keyOf`, `fetchFilter`), `trace.js` (reading the analyst's
  JSON, tracing flags to evidence, `checkedFrom`), `reassess.js` (re-assessing at a new distance, headlines) and
  `session.js` (`createScreening`, the page's service, with `ukAreasNear` and `furthestFor`). `ntrrun.js` re-exports
  them, so no importer changed; it's 1,120 lines. Moved by a script that cut whole top-level statements, then imports
  checked by loading each module and a scan for names used but not imported (it found two the first pass missed:
  `layerReadResult` after a spread, `reachByCheck`; both failed the goldens before they were added). **No logic
  changed:** the five golden records are identical. The invariant tests that read `js/ntrrun.js` by name still point at
  code that stayed there (presentation CRS, `layerAnswers.set`, `complete_within_km`, the joins); `help/watch.json`
  follows `traceResult` to `js/run/trace.js` (same hash). Next: the workflow hooks (`workflows/screen.js`, `study.js`,
  `budget.js`) replacing the ~40 study/budget branches, a stage at a time; then drop the re-exports.
- **H4, invariant 13's reach half.** `withinReach(km, reachKm)` in `js/reach.js` is the one comparison of a feature's
  distance with a check's reach (one tolerance, 1e-9); `js/checks.js` (six places) and `js/ntrrun.js` (boundary rows)
  call it. New I13 test: no file in `js/` or `mcp/` but `reach.js` compares a `distance_km` with a reach (proved on
  broken input). Goldens identical. **Number-only "on the site" words:** the bring-in reply's nearest read "on the
  site" for anything at 0 km, touching included; it now takes `isOnSite`, `whereWords` and `distanceWords` from
  `js/relation.js` (the offer keeps each nearest's relation, edge and precision for it; test in `bringin.test.mjs`).
  The run card's distance for older runs and studies with no relation reads "on or touching the site" at 0 km, not
  "on site". `relevance.js` `kmText` is a reach ("the site itself" for a 0 km reach), not a feature's place: left.
  Words only; no answer changes.
- **H7, first part.** `layerReadResult`'s sentences move from `js/query.js` to `js/statement.js` (`readWhy`); the
  query keeps deciding the word (`layerRead`: result, `because`, and the distance as `none_within_km`, the
  statement's name for it, so I12's "complete_within_km read only by the query" holds). Words unchanged; goldens
  identical. **Left in H7:** the analyst's baseline writes its own lines for brought-in layers ("none within N km")
  and reads `checkLine`; moving those changes what the model reads, so it goes through the gate. The field-access test
  still can't hold `capped` and `partial` (layer answers use the same names).
- **Tested:** `npm test` (102 of 102); every browser check on the H14 commit (37, one at a time): all pass but
  `nowebgl` and `coords`, which fail the same phone check on the commit before today's work (dfd5be2: "the message box
  is off and says why", "the input hint mentions coordinates"); `mcp-map` with the private skills. After H4 and H7:
  `run-card`, `sheet`, `budget`, `study`, `help` pass. `help/method.html` read and a line added (reach decided in one
  place too).

## 14 Dec 2026 (~15:20): no second question under a place card (R10, code's line); the service's count in the record (F101, part)

- **R10 (Rob's yes, ~10:08: code writes the line).** The place card asks "Is this the right place?" with Screen it,
  Not quite and Adjust, but live replays still ended "What would you like to do with it?" after the prompt and
  place-finding 4.20 said not to (lesson 2). `placeCardShown` in `js/runreply.js`: when a turn ends with the model's
  own text and its last tool made a place whose card is asking, the page shows that text without its questions, or,
  if nothing is left, "Here's **X**: <how it was made>." The full reply stays in the log and the analyst's memory
  (`turnLog.shown_by: "code"`). A turn that goes on to a plan or a run is untouched. Page only; MCP has no card. Test
  `test/placecard.test.mjs`. Words only; no answer changes.
- **F101 (the SEPA "none" at Kirkton), what's done:** the cause can't be told from the gate's records: they kept the
  check's count after its filter, not what the service sent. Each `checked` entry now carries `returned_by_service`,
  so the next empty answer says whether the service sent nothing or Tobler's filter kept nothing. The atlas doesn't
  cache feature queries (its `fetch_features` fetch has no `cf` cache; read 14 Dec), so the empty answer came from
  SEPA's server or Tobler's own path, not A1's cache. The fix itself (re-asking an empty answer, or a whole-layer
  count) waits on Rob: it adds requests to publishers' servers. Goldens: the new field only.
- **Tested:** `npm test` (101 of 101); browser checks `choice`, `placesearch`, `search-area`, `run-card` pass;
  `coords` fails one check ("phone: the input hint mentions coordinates") on main too, so not this change (small
  items).

## 14 Dec 2026 (~14:30): "within 150 m" in a flag's nearest of each kind (F82)

- A flag citing several kinds lists each kind's nearest (`js/nearestofeach.js`, fault 58). It wrote its own distances
  and ignored the layer's precision, so an old map's label 40 m off read "40 m" where its check line reads "within
  150 m". It now takes the words from `distanceWords` in `js/relation.js`, as the check line and the flag's own line
  do. Read by MCP's reply and `get_run`'s `nearest_of_each`. Test in `mcp/test/desk.test.mjs`. Words only.
- **Tested:** `npm test` (100 of 100).

## 14 Dec 2026 (~14:15): counts that read as disagreeing, and raw timeout text (F81)

- **The counts measure different things:** the headline counts checks ("8 of 51 checks couldn't be answered"), the
  sources list counts sources, and a check can read several. Both now say so: MCP's reply reads "Sources read: 56 (a
  check can read more than one, so this counts sources, not checks); 8 of them not checked…", and the run card's list
  "Sources read: 56, 8 not checked (a check can read more than one)". No count changed.
- **Raw timeout text:** a fetch stopped by its timer threw the runtime's sentence ("The operation was aborted due to
  timeout"), copied into the not-checked reason. `failureWords` in `js/query.js` (the owner of "why didn't this answer")
  turns it into "timed out", keeping the rest of the message; used where a caught error becomes a `why`:
  `js/datatools.js` (the catalogue search and a layer's fetch), `js/elevation.js`, `js/seavalues.js`. Test in
  `test/query.test.mjs`. Other raw texts (Safari's JSON-parse message, "Unexpected token '<'") stay with C25.
- Words only; no answer changes. **Tested:** `npm test` (100 of 100), `browser-run-card` (246 passes, desktop and
  phone), `browser-sheet`.

## 14 Dec 2026 (~13:45): the two wrong "who to ask" lines (F80)

- **Where they came from:** the gate's scorer, not a screen. It matches an answer-sheet fact to a check by its kind
  alone, and a bare or technical "safeguarding zone" kind went to `material.aerodrome-safeguarding`, so its "Must facts
  not checked" lines gave the aerodrome check's gap words for R6's Eskdalemuir zone and R19's major hazard pipeline zone.
- **Scorer (`scripts/replay-score.mjs`):** a zone kind that doesn't name an aerodrome is placed by the fact's own name
  (`ZONE_OF`): a pipeline's zone is the pipelines check's. Read from the name, not fitted to R19 (tests in
  `replayscore.test.mjs`). `judgement-score.mjs` passes the name too. Re-scoring the saved `h20-nnn` runs: 65 of 65
  surfaced (was 64 of 64); R19's zone is found elsewhere (a gas pipeline 0.078 km away, the document says on site), and
  its gap line is gone. Nothing else in the report moved.
- **Eskdalemuir stays with "Aerodrome and technical safeguarding"** (the check's own meaning: aerodromes, radars,
  navigation aids). Its UK gap line now says so: "…NATS and the MOD (for its radars and other technical sites, such as a
  seismic array) don't publish theirs as data"; the ask is unchanged (aerodromes, NATS, the MOD's DIO). Words people
  read on every UK screen's not-checked list; no answer changes. Goldens: that line and the config hash only.
- **Tested:** `npm test` (100 of 100); the gate re-scored locally (`--score-only`, saved runs, not committed). Not run:
  a live gate (the scorer change only re-labels R19's zone, and the screen changes only words).

## 14 Dec 2026 (~11:15): the US reads Tobler's OpenStreetMap copy (H2, second half)

- `"us"` joins `osmSnapshotMarkets`. The atlas's US copy (manifest built 13 Dec) holds Texas, northern and southern
  California, New York, Washington and Maine; Colorado failed that build (`missing`). Its outline decides: a site
  outside it reads the four manifests and goes to Overpass, as before (`browser-osmcopy`'s outside case: 4 of 4
  manifests, no range reads).
- **Changes answers (US only):** live replays, main against the branch (runs 49268658460, 49268662253), Overpass down
  in both. North-west Houston, inside the copy: 14 of 24 checks unanswered on main, 2 of 24 on the branch, with homes,
  watercourses and the rest from the copy (data as of 12 Dec). Greeley, Colorado, outside it: the same on both (14 of
  24, Overpass failed). The UK gate can't see this.
- **Tested:** `npm test` (100 of 100); `browser-osmcopy` (desktop and phone inside, desktop outside).
## 14 Dec 2026 (~11:00): the US's silent checks read not checked (H2, F94; Rob's yes ~10:20)

- **Found:** every check that applied in the US had a layer, so a `gaps` section had nothing to hold. But 17 checks that
  the Netherlands and Australia carry (as layers or gaps) weren't widened to the US at all, and `bio.national-sites`
  (a must, `applies: any`) had no line there: a US screen didn't show them. Silence, not "not checked" (invariant 4).
- **Rob (14 Dec, card):** widen them as gaps, musts stay musts. Done by hand in `checks.json` (US box and names added to
  `applies`, `us` to `bound_in`, as the draft script's `widen`) and `us.json` (`gaps`, with `gap_kinds`
  `not_looked_yet` and `no_layer_yet`; `ask` only where there's an obvious body: the SHPO for heritage, USFWS IPaC for
  critical habitat). Six musts: Ramsar, national sites, scheduled monuments and listed buildings (both NRHP), World
  Heritage, national parks. Not widened (judgement, as AU): SAC, SPA, the NNN, flood defences, conservation areas,
  bush fire, council records, the indigenous AU checks; `air.permitted-sites` is `not_here` (the US's own EPA check
  answers it). Wildfire hazard has no US check: an idea, not a gap.
- **F94:** a `no_layer_yet` line for USFWS critical habitat (land and fresh water) beside NOAA's marine layer, so
  inland reads "partly", not "none". Its region names it, so the partly line reads "USFWS critical habitat on land
  isn't in Tobler's data yet".
- **Coverage:** the US joins `VIEW_COUNTRIES`, so /help/checks has a US tab; `us.json` carries `regions` (51 Census
  outlines) and `coverage` (24 of 42 checks have a layer; 1 of 7 must-checks), copied from `js/configview.js` and held
  equal by `test/configview.test.mjs` (the file is hand-edited, so there's no draft to agree with).
- **Changes answers (US only):** live replay, Blythe CA solar farm, main against the branch (runs 49264261507,
  49264265516): 25 checks → 41, the 16 new ones not checked; decision was already insufficient evidence (Overpass was
  down) and stays so, with more must themes named. Critical habitat: "none" → not checked, partly. UK goldens: only the
  screen config's hash moved. The UK gate wasn't run: no UK line changed.
- **Tested:** `npm test` (100 of 100); `browser-checks-view` with a US tab (52 of 52; desktop and phone screenshots).

## 14 Dec 2026 (~10:20): place calls time out at 4 s (R9)

- **Rob (14 Dec, R9):** 4 s if the place eval holds (same picks); otherwise keep 10 s.
- **The eval:** `place-eval.yml`, the described set (48 sites), once on main at 10 s (`eval/places/r9-10s`) and once on
  a branch at 4 s (`eval/places/r9-4s`). Placed 48 of 48 both times; median error 1.33 km (10 s) and 0.95 km (4 s);
  within 1 km 48% and 52%; within 10 km 77% and 81%. Median time 25 s and 23 s.
- **Same picks?** 29 of 48 identical. Each of the other 19 was checked for a source cut off by the shorter limit:
  there were two timeouts in each run, at the same two sites (Azura Edo, Mazar), so none of the differences came
  from 4 s. They are the model reading the description differently between runs (lessons: "asked by name, the model
  read a different proposal each time"), many the same place under another name. **Judgement call:** that holds;
  merged, and easy to put back (`PLACE_CALL_MS` in `js/gazetteer.js`). A strict "identical picks" bar can't be met by
  two runs at the same setting either; not measured here (a second 10 s run would show the noise floor).
- **Tested:** `npm test`; `browser-placesearch` and `browser-typeahead`.

## 14 Dec 2026 (~09:20): the map stopped moving while the chat said it had (F96, Rob)

- **Cause, reproduced in a browser:** `zoomTo` (a point place's zoom button) and `flyToPoint` (choice cards, the
  type-ahead) passed the panel's padding to MapLibre's `flyTo`. MapLibre 4.7 keeps padding given to `flyTo`/`easeTo` as
  the map's own and subtracts it again, on top of the padding passed in, in every later `fitBounds` and
  `cameraForBounds`. After one point zoom a desktop fit needed 560 + 200 + 560 + 200 = 1,520 px of width: below that
  MapLibre logs "cannot fit within canvas" and doesn't move; above it the view lands off-centre and too wide. Phones
  were hit too (the browser check shows the map stuck on the point after every later fit). `fitBounds` itself never
  stores padding, which is why `fitAroundSite` (an offset, 13 Dec) was safe.
- **Fix (`js/ws/map.js`):** point moves use `panelOffset()` instead of padding; every move in the file goes through
  `moveMap()`, which clears any stored padding first. `test/mapmoves.test.mjs` refuses padding in any
  `flyTo`/`easeTo`/`jumpTo` under `js/ws/` and any direct `map.fitBounds/easeTo/flyTo` in `ws/map.js`.
- **Report what the map did, not what was asked:** `viewAfterMove(target)` waits for the move to end (8 s at most), then
  `readView` reads the view back: reached means the target's middle is in the part of the map not under the panel, an
  area isn't under a twentieth of the view's width (unless at zoom 14), and a point move reached its own zoom.
  `fitTo`, `zoomTo` and `flyToPoint` return it. `show_area` uses it: not reached → `map_moved: false, move_failed:
  true`, and code writes "I asked the map to go to X, but it didn't get there…" (`js/runreply.js`); reached → as
  before, with `map_view_now`. Hosts without a map (MCP, try-requests, the gate) return nothing and keep the old reply:
  there's no view to read. The card's zoom button says on the activity line when the map didn't move and logs
  `zoom_failed` in the session log. The "fills" and "deep" thresholds are judgement, not measured; they only decide
  whether a move is called a failure.
- **Browser check:** `scripts/browser-mapmoves.mjs` replays Rob's session shape (a point in NL, a site in NSW,
  "zoom there, to sydney", three rounds) on a 1280 px laptop, a 1920 px desktop and a phone, reading the view back
  after each move; then breaks the map on purpose and checks the reply and the card say so. With the old padding put
  back it fails 9 ways on the laptop and the phone, as Rob saw. 57/57 with the fix.
## 14 Dec 2026 (~09:00): the NNN gets its own line as provincial policy (H20, Rob's R3a)

- **Rob (14 Dec, R3a, from the consultant's review):** the NNN is provincial policy, not "nationally designated".
- **A new check, `bio.nature-network`:** "Natuurnetwerk Nederland (NNN, provincial policy)", Netherlands only (its box
  for sea sites, so it never reaches an offshore screen elsewhere: the goldens caught that), a must, the national
  sites' reach (2, 5, 20 km) until Dutch practice gives one, `kind: network`. The national NNN layer moved to it
  unchanged (same record); `scripts/draft-config/map.json` edited and NL re-drafted.
- **NL national sites now read from policy**, not "not checked": "none: the Netherlands has designated no national
  nature sites beyond Natura 2000 since the Wet natuurbescherming (2017; now the Omgevingswet); its nature network
  (NNN) is provincial policy, on its own line". Judgement call: a policy line (as Wales's Green Belt) rather than a gap,
  because there is nothing to check. Rob to confirm the legal sentence.
- **Supporting changes:** the draft script writes a policy line from map.json (`policy`, `policy_record`); a count
  check's none from policy reads in the policy's words (`js/statement.js`; the share link already kept `policy`); the
  NL gate's scorer maps "Natuurnetwerk Nederland" to the new check (`scripts/replay-score.mjs`, NL sheets only).
- **Shown:** an offline NL run (Otterlo, an NNN parcel crossing): "Natuurnetwerk Nederland (NNN, provincial policy):
  on the site (20% of it)…"; national sites read the policy. UK gate on the branch; live replays of one Dutch site on
  main and the branch. Goldens: the config hash only.
## 14 Dec 2026 (~12:30): NL, AU and the US labelled experimental, from one line (Tidy, H1; Rob's yes 12 Dec)

- **One place:** `experimentalLine(config)` in `js/countryconfig.js` reads the run record's `config` (the files it
  used, with their status) and, when the Netherlands', Australia's or the United States' file is among them and not
  evaluated, returns: "Experimental: Tobler's checks for … are a draft, not yet tested against real projects there,
  and most of their distances are borrowed from UK practice. Treat the result as a first look." The UK, and world or
  European layers alone, get nothing. `experimentalWords(part)` is the same sentence for one country.
- **Read by:** the run card (first line under the title; hidden when folded), the report (its lead and page one),
  the run's detail the analyst and MCP read (`experimental`, so `screen_place` and `get_run` replies say it second,
  `mcp/replies.mjs`), and `/help/checks`'s draft banner for NL and AU (the US has no view yet, H2). The field
  survives the share code (`config` was already kept). `countries.html` and `method.html` say so, and watch the
  function.
- **Not in:** the briefing and the data pack (not asked; the data pack's lineage already names each file's status).
- Tested: `npm test` (new: the line's cases in `countryconfig.test.mjs`; MCP's reply in `desk.test.mjs`);
  `browser-run-card` (a UK run has no line, desktop and phone), `browser-checks-view`, `browser-help`,
  `browser-fixtures`; a Hackney fixture given a Dutch and an Australian configuration, its report and card looked at
  at 1280 and 390 px. Not tested: a real NL, AU or US run live. Words people read change; no finding does.

## 14 Dec 2026 (~08:40): "Nearest dwellings: not checked", the city caveat and the "within" line (H20, Rob's R2; F88)

- **Rob (14 Dec, R2):** a "nearest dwellings: not checked" line now; address data (AddressBase, BAG, G-NAF) later,
  licences first; the city-site caveat and the "within 50 m" report line go with it.
- **The check:** `community.dwellings`, "Nearest dwellings", count by band, local 500 m / regional 2 km (as residential
  land), never a must, on land. Its only line is one world gap (`world.json` `gaps`), so every land screen reads
  "not checked: Tobler has no address data yet, so the residential land line is the closest it has. Address registers
  (AddressBase, BAG, G-NAF) are to come, licences checked first". Words it answers to: "dwellings", "nearest
  dwellings", "properties"; not "houses", which stays residential land's, so "houses within 1 km" means what it did.
  A UK practice row equal to the default (as every UK check has).
- **A world gap counts as a country's gap:** `scripts/draft-country-config.mjs` and `js/configview.js` now count a
  world or European gap as the country's gap, as they already counted a wider layer. NL and AU re-drafted: only the
  dwellings rows changed.
- **The caveat** on residential land: "farmhouses, cottages and homes in mixed-use areas (flats over shops) often
  aren't mapped as residential land. Nearest dwellings are not checked."
- **The report's method** says once why near figures read "within" (`precisionNote` in `js/relation.js`): only when the
  run holds a feature nearer than its layer's precision and above 0 km.
- **Side effect, accepted:** after a run, the offer searches the atlas for not-checked checks by label, so "Nearest
  dwellings" may be searched and an address layer offered; nothing comes in without a yes, with its licence.
- **Shown:** goldens rewritten (the land screen gains the line; offshore, study and budget don't; elsewhere only the
  screen config's hash and the caveat). Gate before (`f93-on-site`, main) and after (`h20-dwellings`).
  `help/constraints-screen.html` and `help/concepts.html` say so; the classic-GIS figure counts 78 checks.
- **Not tested:** the report's new line in a browser (unit-tested only); a live replay.
## 14 Dec 2026 (~11:45): the prototypes' dead code (Tidy, H17)

- `js/ws/modes.js` is `js/ws/find.js` (`initFind`): it has been the Find button since 13 Dec. In
  `js/ws/typeahead.js`, the mode's `lead`, `askLabel` and `askText` (and the pick branch for a place offered by a
  skill's chip) served only the `?modes=1` prototype; Find always passed the same values, so they're gone and its
  "Send “…” as a message" row is written in place. `browser-panel`'s `?modes=1` went with R12.
- **One `pct`:** the area budget's share of the site had three copies (`js/ws/runcard.js`, `js/reportpage.js`,
  `js/areabudget.js`); now `percentWords` in `js/units.js`, with a short form ("<1%") for the card's and report's
  columns and "under 1%" for the budget's sentence. Same output at every edge (0, 0.1%, 0.5%, 99.4%, 99.5%, 100%).
  `js/siterole.js`'s "all" and `shareWords` are a different reading (the site's share of a class) and stay.
- **Left:** the document reader's own model call and reply parser beside `js/claude.js` and `parseResult` (it touches
  the reading route; main chat).
- Tested: `npm test`; `browser-typeahead`, `browser-placesearch`, `browser-panel`, `browser-budget`. No answer changes.

## 14 Dec 2026 (~11:15): invariant 3's wording agrees with invariant 7 (Rob's yes, 08:25)

- Invariant 3 named `transform.points` as its only exception, but invariant 7 lets the document reader copy a
  document's coordinates (checked against the page by code). Now one rule: the model may copy coordinates, never work
  them out; the two copies are named. Wording only; no test or code changes.

## 14 Dec 2026 (~11:00): npm test runs every file and lists every failure (Tidy, H15)

- `npm test` is now `scripts/run-tests.mjs`. It finds every `test/*.test.mjs` and `mcp/test/*.test.mjs` instead of a
  hand-kept `&&` chain, runs each in its own process (plus the three `--check` scripts), prints one line per file and,
  at the end, every failure with the last 40 lines of its output; exit 1 if any failed. The chain stopped at the
  first thrown assertion and hid the rest. Two files the chain never ran now run: `mcp/test/engine.test.mjs` (needs
  the private skills: skipped and said so without them, never counted as a pass) and `mcp/test/image.test.mjs`.
  99 steps, about 3.7 minutes here. A new test file needs no line anywhere, so `package.json`'s test line stops
  conflicting between chats (`CLAUDE.md` updated).
- Proved with two throwaway failing files (both listed, exit 1) and a wrong `TOBLER_SKILLS_DIR` (engine test skipped).
- Not done (H15's last part): no workflow runs the Chromium browser checks on push; that's a CI and cost question for
  Rob, left in loose-ends.

## 14 Dec 2026 (~10:40): the run card at half height on a phone; the analyst's replies under a place card and its lists (Tidy; Rob, R10, R19)

- **Run card, phone (R10):** a finished run now leaves the sheet at half height, scrolled to the card's heading, with
  the findings on the map above (`js/ws/runcard.js`; replaces 30 Nov's tall sheet). The handle still takes it tall.
  `browser-run-card` checks it (sheet not tall, the map 48% of a 390 × 844 screen, the card's heading in view);
  screenshot read. `browser-ux`, `browser-study`, `browser-sitezoom`, `browser-panel` pass.
- **No second question under a place card (R10), short lists pointing to the map key (R19):** `tobler-skills`
  conversation prompt and place-finding 4.20 (the card that asks is the question; one line under it; a reply that
  lists features gives five at most and points to the map key's row for the rest). A first try with the prompt alone
  didn't hold (live replay 49238221487: "What would you like to do with it?" under the card; a heritage answer listing
  everything), because the skill's own step 5 still said "show it and ask"; hence the skill change. Stand-in manifest
  at place-finding 4.20; `places.html` read against it (still true: "you confirm it"). The replay after the skill
  change and the Worker deploy are noted below when done. Can change what the analyst writes, not what's found.
- **Deployed 14 Dec ~09:06** (Rob's yes): `worker-deploy.yml` run 49250489076; `/skills` serves place-finding 4.20.
  The run's own live check failed on its model call (409, "skill version stale") seconds after the deploy, an instance
  still on 4.19; the same call from the build chat a few minutes later answered normally three times out of three.

## 14 Dec 2026 (~08:20): curation notes out of licence text (Rob; loose-ends H9, C19)

- **What Rob saw:** licence lines such as "Open Government Licence (accepted, Rob, 24 Nov 2026)" in sources. They came
  from Tobler's own binding records, copied from the atlas before its 12 Dec split of `licence` and `licence_note`.
- **UK (`uk.json`, by hand):** the 11 records naming Rob now hold the licence alone in `record.licence` and the
  curation note, without the name ("the atlas owner"), in `record.licence_note`. No output reads `licence_note`:
  it stays in the configuration as provenance. Every licence class is unchanged (checked in the split script).
- **NL and AU (generated):** `extract-atlas-records.py` now keeps the atlas's `licence_note`; `atlas-records.json` took
  only the clean `licence` and the note from the atlas at its current commit (`licence_from_atlas_commit`), every
  other field left as it was (a full re-extract drops seven records the atlas has moved out of its seeds: a separate
  job). The draft script carries the note into each layer's `drafted_from.atlas_licence_note`. One class moves:
  Tasmania's EPA regulated sites goes from "stated" to "unknown", as the atlas now says the publisher states none
  (invariant 4: unknown stays unknown). It's still used and flagged; the analyst is told "licence not stated".
- **Goldens:** only licence text and config versions changed.
- **Not changed:** frozen fixtures of old runs (`test/fixtures/runs/`, `gate/`, `checks-before-switch-over.json`) keep
  their old text; `licenceName` still cuts notes from any older record.

## 14 Dec 2026 (~10:00): the classic-GIS figure redrawn and shown; "we" on the MCP page kept (Tidy; Rob, R13)

- **"We" on the Claude and ChatGPT page:** already so since 9 Dec (the "I" lines became "we", "us" or the passive);
  Rob's answer keeps it. The remaining "I"s are example prompts a person types. Nothing changed.
- **The figure** moved from `docs/img/` (not served) to `help/img/model-in-classic-gis.svg` and is now shown on
  `help/gis.html` above the table (it links to itself full size; small on a phone). Its counts were 6 Dec's (62
  checks); `scripts/classic-gis.mjs` now rewrites them from `catalogue/config/checks.json` (77 checks: 58 proximity, 6
  class overlay, 10 inside a zone, 3 value at the site; the 13 topics' counts), and `--check` runs first in `npm test`,
  failing if a count drifts or a box or topic it expects is gone. Three sentences corrected by hand: a drawn or
  published shape beats a buffer (no longer "SSSI impact risk zones in England only"), the output grid is the country's
  own where it has one (not only BNG), and datum shifts are chosen in one place for files and fetched layers alike.
  Layout and other words unchanged.
- Tested: `npm test`; `browser-help` (gis.html loads, no sideways scroll, desktop and phone); the figure and page read
  at 1280 and 390 px. No answer changes.

## 14 Dec 2026 (~09:20): MCP's "other sites" explained and aged out (Tidy; Rob, R16, fault 52)

- **Explained:** the draw map's "Show my other sites (n)" now has one line beside it: "Sites made with this key in any
  chat: the newest 50, each kept 90 days." (`mcp/app/map.html`; `mcp/test/apps.test.mjs` holds the figures to
  `PLACES_KEPT` and `KEPT_DAYS`).
- **Pruned:** the desk kept the newest 50 since 10 Dec but nothing aged. `settle` (`mcp/engine.mjs`) now dates a site
  when the desk first keeps it (`desk_at`) and drops one held longer than runs are kept (90 days). Sites already on a
  desk are dated at their next call, so nothing drops for 90 days. Runs are stored apart and aren't touched.
- Tested: `npm test`, `mcp/test/engine.test.mjs` (with the private skills), `browser-mcp-map` (screenshot read).
  Not tested in a real host. No answer changes.

## 14 Dec 2026 (~08:50): a deleted shape's card folds to one line (Tidy; Rob, R18 / C22)

- The grey card kept every part of the place (facts, history, source) at 55% opacity. Now `.shape.gone` is one line:
  the name, then "Deleted." or "Removed by the analyst: why", cut with an ellipsis; the whole line is the card's title
  (hover). CSS only, plus the title in `onDeleted` (`js/ws/places.js`). Nothing in the record changes.
- Tested: `browser-choice` (new check: the card is one line, 36 px, header and summary only), with screenshots at
  1280 × 820 and 390 × 844 read; `npm test`. Not tested on a real phone.

## 14 Dec 2026 (~08:30): the deletions Rob approved (Tidy; R12)

- **`rawFound`** (`js/ntrrun.js`): a map of every feature by dataset title, filled in `capture` and handed through the
  run, never read. Gone, with its one `ds` line. No answer can change (nothing read it).
- **`coi-sw.js`**, the stub that unregistered the old isolation service worker (retired 5 Dec): deleted. Its test now
  checks the file is gone and no page registers a worker; `web/test.mjs`'s served-files fixture uses `oauth.html`
  instead. A browser still holding the 5-Dec-or-older worker now gets a 404 when it checks for an update; the old
  worker only added isolation headers, so the worst case is a stale isolated page until the browser drops it.
- **`?modes=1` and `?searchfx=`:** confirmed dead before deleting: no file in `js/` reads either (only `?prefetchAfter`
  and `?open` are read in `js/ws/`). The only use left, `browser-panel`'s `?modes=1`, now opens the plain page.
- **Tested:** `npm test`, `npm test` in `web/`, `browser-panel` 28/28. Not run: `browser-web` (needs `wrangler dev`),
  `browser-voice-speed`.

## 14 Dec 2026 (~08:05): the Commonwealth Heritage List's licence reads unknown (Tidy; Rob, R4)

- The record (`aed8fd81aeede592`) says CC BY 3.0 on the catalogue and "All rights reserved" on the service. Rob: unknown
  until the publisher settles it; NOAA's "public domain" stays (a US federal work). Done in the draft's input, not by
  hand: `scripts/draft-config/map.json` gains `licence_overrides`, which `scripts/draft-country-config.mjs` reads; the
  re-run changed only that layer in `au.json` (licence "unknown", class unknown, the atlas's text and Rob's ruling kept
  in `drafted_from.licence_ruling`). The layer is still used (unknown isn't left out) and its line now says the licence
  isn't stated. **Can it change an answer?** Not what's found; only the licence words on Australian heritage lines
  and the analyst's note for that layer. Tested: `npm test`, the draft script's `--check` after the re-run.

## 14 Dec 2026 (~07:45): H12, the repo docs that drifted (Tidy; docs only, no answer changes)

- **`CLAUDE.md`:** the consolidation's owners are built (merged 8 Dec), with what's left named (H7, F93); the severity
  rating is gone from screens; frameworks aren't built (no "IFC only"); the bindings files include `nl.json` and
  `au.json` (generated from `scripts/draft-config/map.json`) and four files carry practice; US state outlines under
  invariant 2; the Worker's historic-maps size guard recorded as an accepted exception to invariant 2 (Rob, 12 Dec,
  R7); invariant 12's "still to build" narrowed to the report's method line; invariant 13 tested in part (joins);
  40 browser checks, and none needs a server (the two lines agreed). **New invariant 14, one owner for fetched
  layers** (Rob, 14 Dec, R21): the I15 test, written down. Invariant 3's wording against 7's waits on Rob's yes.
- **R22 closed (Rob, 14 Dec):** thinking for the screen's judgement stays as it is (on, normal effort), as answered 9
  Dec; low effort and thinking off are not taken up. Nothing to build.
- **`docs/conceptual-model.md`:** the query, entity and statement rows say what's built.
- **Help pages:** `countries.html` (the US row, Australia's one practice row, US states among the real boundaries,
  the restricted-register gap kind, which step each draft is at), `checks.html`'s draft banner counts a draft's
  practice rows (`practice_rows` in `js/configview.js`'s view), `index.html` and `method.html` name the US,
  `gis.html` and `geodesy.html` say 0.3 to 0.4%. `help/watch.json` now raises them on a draft's `practice`, the NL
  and AU gap kinds and `js/regionfiles.js`.
- **Also:** the skills stand-in (`test/fixtures/skills-manifest.json`) at ntr-screening 4.7 and contamination 0.4;
  `docs/atlas-requests.md` marks `native: true`, Green Belt and conservation areas, the hosted copies and England's
  surface water as done, and gives the CAP reply's real path; entries from 1 to 9 Dec moved to
  `docs/decisions-archive.md` unchanged.
- **Tested:** `npm test`; `browser-help` and `browser-checks-view`. Nothing here can change an answer.

## 14 Dec 2026 (~08:00): invariant 13's "on the site", one owner and its tests (H4, F93)

- **The fault (architect, 13 Dec night):** "on the site" was decided outside `js/relation.js` in about ten places,
  mostly as `distance_km === 0` or `!(distance_km > 0)`, plus two private copies of the on-site relations
  (`relevance.js`, `joins.js`). The owner says a feature that only touches the edge (adjacent at 0 m), or lies within
  the two sources' positional accuracy of it (`on_edge`), isn't on the site; those places said it was.
- **One owner, two answers:** `isOnSite` (counts, "on the site" words) and a new `meetsSite` (on it, along its edge or
  touching it: the old "distance 0" meaning, kept where taking in anything that meets the site is right).
- **Moved, same answer (`meetsSite`):** a topic's land-itself map (joins), the pieces whose overlap makes a class
  share and the coarse and no-relation fallbacks (checks), search-area banding and coverage (ntrrun, map), the place
  finder's `inside_or_touching` count (datatools), the run card's reach line (which already says "or touching its
  edge"), and **SSSI Impact Risk Zone membership** (judgement call: a zone the site may be in still applies, the
  cautious reading). The map's no-relation fallback words use `isOnSite` (same answer there).
- **Fixed, answer can change (`isOnSite`):** OpenStreetMap rows (a line only touching the edge, or within accuracy
  of it, no longer counts as on the site when deciding which lines are kept apart); a flag citing a whole check whose
  nearest feature only touches the edge is "at the edge", not "on the site" (a check with no nearest feature at 0 km,
  a zone answer, is still on it); a statement's "among them X" no longer names a touching or edge feature among the
  on-site ones.
- **Tests:** `invariants.test.mjs` I13 (no `distance_km` 0 test, no copy of the on-site relations, no on-site relation
  tested by name outside `js/relation.js`, in `js/` and `mcp/`; the checker proved on four broken and four fine
  lines first). `test/onsite.test.mjs`: six SSSI polygons (deep inside, 0.4 m inside the edge, touching, 2 m, 49 m and
  51 m out) through `relation.js`, a real run (analyst off), the check's statement ("1 on site … 3 along the site
  boundary"), and each one's flag class; the check-cited case fails on the old classifier. Goldens unchanged.
  `help/method.html` gains the rule.
- **Not done:** the reach half of invariant 13 ("only `js/reach.js` compares with a reach": `distance_km <= reach +
  1e-9` is in `checks.js` and elsewhere) and number-only words that say "on the site" for 0 km without the relation
  (`bringin.js` `where`, `ws/runcard.js` `fmtKm`, `relevance.js` `kmText`, `nearestofeach.js`, which already says "on
  or touching"). `sameSpot`/`sameExtent` (raw-degree "same feature?") are identity's, not this. The property test
  reaches the statement every output reads, not each output's own page (report, pack, briefing, MCP).

## 14 Dec 2026 (~07:25): golden records (H13), before the ntrrun.js split

- **What:** `test/golden.test.mjs` runs five whole runs and compares each record, deep, with
  `test/fixtures/golden/<name>.json`: a screen (the Rosebank-like field, three layers brought in, one failing), the
  same inside the area only, a solar screen with the analyst off, the contamination desk study, and the developable
  area (a budget, through `createScreening`). In `npm test` after `ntrrun.test.mjs`.
- **Fixed inputs:** `test/runfakes.mjs`, the run tests' fake atlas, scripted model and sites, **copied and frozen**
  (not shared with `ntrrun.test.mjs`), so a golden's inputs can't move when the run tests' fakes do. A fixed clock
  for the whole process (`Date` replaced before anything loads): every stamp is 2026-12-14T06:00Z and every tool's
  `ms` is 0. Nothing random reaches a record (checked). The skills manifest stand-in is frozen too
  (`test/fixtures/golden/skills-manifest.json`; the shared one moved under the first run, which is how this was found).
  **The catalogue, assets table and `data/ref` are read live on purpose:** a change there changes records, so it
  shows as a golden diff and is updated with its reason.
- **Comparison:** keys, strings and array order exact; numbers to 1e-9 relative, so another Node build's last float
  bit can't fail it. A failure names the first path that differs, with both values. The comparer is proved on
  broken input first; the screen is run twice in one process to catch cache-order effects; passes under other time
  zones and locales.
- **Proved to catch:** the adjacent distance moved 50 → 200 m (study, `$.features[2].properties.relation`) and a
  one-word change to the analyst-off summary, each reverted.
- **Rule:** `UPDATE_GOLDENS=1 node test/golden.test.mjs` only for a change meant to change records, with the diff
  read and the reason in the commit. Never to make a refactor pass. About 520 KB of fixtures.
- **Not covered:** re-assess, the offer, a run with the person's own reach overrides, the page's and MCP's copies of
  the record (share link, report); the split's later steps may want a re-assess golden.

## 14 Dec 2026 (~07:15): F91, a document's UTM zone is read as UTM, and a named grid must fit the numbers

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
