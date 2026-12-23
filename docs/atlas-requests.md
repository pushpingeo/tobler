# Requests to the atlas

Tobler and the atlas are worked on in separate chats (decided 17 Nov). Tobler doesn't edit the atlas repo.
What Tobler can rely on is written down in the atlas repo's `docs/mcp-tools.md`. When Tobler needs something
new from the atlas, add it here (newest first), tell Rob, and he passes it to the atlas chat.

- (23 Dec, ~14:30, **`rank: "standing"` compared on 151 of Tobler's own searches; not switched on yet**; Tobler's main chat. Rob
  to pass on.) `rank_applied` was "standing" every time. Both orders in full: the project doc
  `claude/atlas-standing-compare-2026-12-23.md`. First answers got better for protected areas, heritage and rivers, mostly in the US
  and Australia. Before Tobler switches, please:
  1. **Give a body its authority only where it holds the job.** At Scottish sites an English body now comes first: "surface water
     flooding" near Moffat gives the Environment Agency above SEPA, and "peat depth" in Kintyre Natural England above NatureScot. The
     English records' boxes reach over southern Scotland. Use the nation's real outline.
  2. **Among the right body's layers, put the one that matches the search first.** "Quarry" gives BGS "Rare earth elements".
  3. **`wwfke-giscoe.wwfkenya.org` "Railways"** comes first for railways at two Scottish sites, in both orders: its extent is too
     big and isn't marked as overstated.

- (23 Dec, ~07:40, **the OpenStreetMap spec is at version 3**; Tobler's main chat, answering the atlas's CAP reply of 22 Dec.)
  `catalogue/osm-snapshot.json` now has `helipad` and `heliport` (group `transport`) and `ambulance station` (group `community`), and
  `emergency` in `keep_tags`. The kind is spelled with a space, as `fire station` is. The Australian rebuild can go ahead.

- (22 Dec, ~09:40, **the best river coverage in each market, and three missing files**; Tobler's H19 chat, from the
  country gates' first runs. Rob to pass on. Rob, 22 Dec: "we should try and find the best possible river coverage as
  it can be very helpful with the georef".)
  1. **National hydrography as a second source for watercourses, in all four markets.** OpenStreetMap is thin on
     small streams outside Great Britain and the Netherlands: at two US gate sites it holds one named river each and
     none of the unnamed tributaries the documents map. Two uses, so names matter as much as lines: the watercourses
     check (`water.watercourses`, lines within 250 to 500 m of a site), and named rivers and confluences as control
     points when a figure is georeferenced (V1's named points). Please find the best open line layer per market, with
     the name field, the licence as stated and whether it can be read by box:
     - **US:** USGS 3DHP (`3dhp.nationalmap.gov`, `usgs_3dhp_all`, flowlines), which serves the retired NHD where
       3DHP isn't mapped yet. This replaces "NHD" in the 13 Dec ask. Names are on GNIS-named reaches only.
     - **Australia:** the Bureau of Meteorology's Geofabric (national), and Vicmap Hydro for Victoria if it's better
       there (au-4 is in Victoria).
     - **Netherlands:** TOP10NL's waterdeel (PDOK), for names; OpenStreetMap already has the ditches.
     - **UK:** OS Open Rivers, for names and a network that joins up; OpenStreetMap stays the first source.
     Tobler needs, per layer: a record it can keep (invariant 15), the publisher's own coordinates where it has them
     (ask 5 of 16 Dec), and a way to tell a perennial stream from an ephemeral one where the publisher says.
     A hosted copy is fine where the service is slow or capped; say which.
  2. **The AU OpenStreetMap release has no `minor-roads` file for Victoria, New South Wales or the ACT** (release
     2026-12-05; their extracts are carried from 2026-11-29, before the group existed). Please rebuild those three,
     or carry nothing older than the newest group. Tobler now treats a region without a group's file as "the copy
     can't answer" and asks Overpass (F107), so nothing reads wrong meanwhile. A line in mcp-tools.md saying a
     carried region may lack a group would make it part of the contract.
  3. **Please keep `ref` and `highway` in the copy's kept tags.** Nothing to change today. Tobler is about to show a
     road's number beside its name and read secondary roads in every market (a branch, waiting on Rob's yes), so
     both tags become load-bearing.

- (16 Dec, ~20:45, **two small things from reading the pins**; Tobler's main chat. Rob to pass on. Neither blocks
  Tobler: it already reads around both.)
  1. **Release manifests' `base`.** `osm/<market>/<release>.json` keeps the market manifest's `base: ""`, but sits one
     folder deeper, so its paths (`2026-12-09/…`) resolve against `osm/`, not against the manifest as mcp-tools.md says
     ("every path in a manifest is relative to the manifest"). Tobler reads them from `osm/` when `base` is empty, and
     from the manifest when `base` is given. Either set `base: "../"` in release manifests from the next build (Tobler
     reads that correctly already) or say in mcp-tools.md that a release manifest's paths are relative to `osm/`.
     Please don't rewrite the four back-filled ones: Tobler pins them by their SHA-256.
  2. **Carried extracts and the 200-day delete.** NL's 2026-12-12 manifest points Limburg and Zuid-Holland into
     2026-12-03, AU's 2026-12-05 points three states into 2026-11-30. The lifecycle counts from each folder's upload, so a
     pin's oldest files go before its release date says. Tobler now pins `oldest_folder` per market and refreshes before
     that reaches 170 days. Nothing needed, unless you'd rather say so in mcp-tools.md beside `carried`.
  **Done on 16 Dec (~20:00), checked by Tobler 16 Dec ~20:20:** the 14 snapshots (every tile hash, same bytes as Pages,
  conversion records filled) and the four release manifests (every file's hashes; equal to the live manifest apart from
  them).

- (16 Dec, ~17:45, **versions Tobler can pin**; Tobler's main chat; invariant 15 phase 3, Rob's yes 16 Dec 17:37.
  Design: `claude/hosted-copies-pin-design-2026-12-16.md` in the claude.ai project. Fits the robustness plan's phase 4,
  which moves these files out of the index repo anyway. Rob to pass on.)
  1. **Hosted copies (`files/`): dated snapshots that never change.** Publish each conversion as
     `files/<id>/<YYYY-MM-DD>/index.json` plus its tiles in R2 (`atlas-data`), never overwritten, with each tile's
     SHA-256 in the index. Keep `data/f/<id>/` as "the newest" until phase 4 retires it. **First snapshot: today's tiles,
     byte for byte** (no reconversion), so Tobler's pins read exactly what runs read now. Keep a snapshot while a pin
     may name it (say 13 months: the EA licence's year plus a margin); Tobler moves its pins on deliberately.
  2. **Say how a copy reached WGS 84.** `files.py`'s `conversion` record (source CRS, operation, accuracy,
     `best_available`) is null in all 14 indexes Tobler binds; write it into each snapshot's index.
  3. **OpenStreetMap: a manifest per release that never changes.** Beside `osm/<market>.json`, write
     `osm/<market>/<release>.json` (same content), uploaded before the market manifest moves on, with each file's
     SHA-256 and R2 ETag. Back-fill the four live releases (uk 2026-12-09, nl 2026-12-12, au 2026-12-05,
     us 2026-12-15). The 200-day lifecycle can stay: Tobler moves its pin within 170 days.
  4. **The voice:** nothing. Tobler will hold its own copy (`tobler-assets`). Please don't delete
     `voice/kokoro-82m-v1.0/` until Rob says the preview and the release read Tobler's.
  5. **Later, its own step: source coordinates.** For copies whose source is projected (British National Grid, RD,
     GDA), keep the source's own coordinates (with the CRS) beside WGS 84, so Tobler takes them to WGS 84 through its
     own pipeline (invariant 1) rather than the runner's Helmert. Not needed for the pins.
  **Status (16 Dec ~22:30):** items 1 to 3 shipped by the atlas ~20:00 and checked by Tobler (see the entry above);
  item 4 settled: Tobler serves its own voice and the atlas's copy is gone (decisions 16 Dec ~21:00). **Item 5 still
  open** (Tobler's next step for invariant 15 waits on it).

- (16 Dec, ~09:30, **a page that fails clears "may be more"**; Tobler's main chat, found porting `readEndpoints`. Small;
  Rob to pass on.)
  1. **Seen in the code.** `readEndpoints` (worker/src/index.js), ArcGIS paging: a page that answers with an error or
     nothing sets `last = true`, and `last` clears `exceededTransferLimit`, so `may_be_more` comes back false with a page
     missing. Tobler would then read the layer as whole (a "none" could stand on it).
  2. **Ask.** End paging on a failed page with `exceededTransferLimit` left as it was (and say so), as Tobler's own
     reader now does (`js/publisherread.js`, `pages_note`).

- (16 Dec, ~08:30, **no longer depends on stable IDs**; Tobler's main chat; the atlas robustness plan's phase 2, after
  the atlas's phase 1 went live at 07:00 UTC. A note, not an ask.)
  1. **What Tobler keeps.** Every layer it binds has a kept record (`catalogue/kept.json`, invariant 15) with the
     publisher's service address, layer and title beside the atlas id, and now the atlas's `dataset_key`, `first_seen`
     and `first_seen_basis` too.
  2. **How it finds a record again.** A refresh (`scripts/keep-records.mjs`, by hand) asks `lookup_layer` with the kept
     `{url, layer, title}` and reads the record it names (`current`, `moved`, `service_only` with ours among the
     matches), falling back to the atlas id for `gone`, `not_in_atlas`, several matches or a failed lookup. A record the
     atlas now holds under another id is kept as `atlas_record` beside the bound id, and the atlas route reads by it; the
     log lists those for a person to repoint the binding. First run, 16 Dec: 205 of 208 found by lookup (`current`), 3 by
     id (AHN and the two GA DEMs: nothing kept to look up by, as they have no feature service). No moves.
  3. **Runs** don't call `get_dataset` (phase 1), and a run reads a kept layer from its publisher when
     `catalogue/readers.json` says so (phase 2, being shadowed now). Until that switch, `fetch_features` is still called
     by id, the id a refresh last found; an id the atlas changes between refreshes would read "not checked" until the
     next refresh, which is why the contract note (14 Dec, below) still matters until the switch.

- (15 Dec, ~21:10, **SNES `b22a06982f5260d2`: `fetch_features` answers 503**; Tobler's main chat; F102. Small: no
  Tobler answer changes, since the AU binding keeps SNES as a gap, `runs: false`)
  1. **Seen.** Four `fetch_features` calls on 15 Dec (atlas-probe runs 49643224049, 49643669442, 49644048101):
     the record's own checked box in the Latrobe Valley (146.3–146.7 E, 38.10–38.35 S) and a box at 150.5–150.8 E,
     33.7–34.0 S, `limit` 20, all `ERROR atlas 503`. Earlier the same day (proxy probe) one call over all of Australia
     returned 100. The publisher's MapServer layer 1, asked straight with `returnGeometry=false`, answers the second box
     at once; `returnCountOnly` there timed out after 25 s.
  2. **Ask.** Read this record without geometry, as its description says ("Polygons are very large: ask without
     geometry"), or say in the error that the layer timed out, so a 503 isn't the only answer. Before Tobler binds SNES
     as a running check it will need species names per box, not shapes.
  3. **Not an atlas fault (closed):** the NL Soil Protection Act layer `231d99a8a7586e28` returning 0 where the
     publisher gave 100 was Tobler's probe counting the unfiltered WKPB layer. The record reads `grondslag_code=WBA`;
     PDOK asked with that filter in the same box, and in a 10 km box round Utrecht, also has none, and has WBA records
     elsewhere. Kept here because invariant 15's own reader must carry that filter.

- (14 Dec, ~23:30, **keep the contract for the live release**; Tobler's main chat; H6 step 4, Rob's worry 21:01)
  1. **Why.** asktobler.com now runs a release (v1, v2…) cut by hand every week or two, while beta.asktobler.com
     follows main. The atlas stays live for both. A tool, field or field meaning in `docs/mcp-tools.md` changed for
     main's Tobler would break the release, which can't be updated to match until the next release.
  2. **Ask.** Only add to the contract. Retire or rename a tool, a field, a field's meaning, or a dataset id that
     Tobler binds only after a note in `docs/mcp-tools.md` saying when, and not before the release after the note has
     gone out (Rob says when a release is cut). Keep a retired dataset id answering `get_dataset` with its record until
     then.
  3. **What Tobler does.** A nightly check (`release-watch.yml`, `scripts/atlas-contract.mjs`) lists the atlas's tools
     and calls `get_dataset` once for every layer the release and main bind (about 200, four at a time), checking
     `title`, `publisher`, `licence` and `endpoints`. A failure opens an issue in the Tobler repo. If that load is a
     problem, say so and Tobler will spread it out.
- (14 Dec, ~17:30, **a whole-layer count beside an empty answer**; Tobler's main chat; F101, Rob's answer R25 (b))
  1. **Why.** At Kirkton (gate `h20-dwellings`, 14 Dec) SEPA's granted authorisations layer sent 6 features at 07:44,
     nothing at 08:17 and 6 again at 08:27. Tobler read the empty answer as a complete "none in dataset" and three
     water checks said "none". An empty answer from a live ArcGIS layer reads the same whether the layer has nothing
     near the site or the server sent nothing at all for a while. Tobler now records how many features the service sent
     (`returned_by_service`), so the two can be told apart afterwards, but not while the run is deciding its words.
  2. **The ask.** On `fetch_features` against an ArcGIS REST layer, when the spatial query comes back with no features
     (and no error), also ask the layer for its whole count, with no geometry filter (`where=1=1&returnCountOnly=true`),
     and return it, e.g. `layer_count: 0` or `layer_count: 1834`, with `layer_count_error` if that request failed. One
     extra request, and only for empty answers. **What Tobler will do with it:** a layer whose whole count is 0 reads
     "the service sent nothing for this layer" (not checked), never "none"; a count above 0 keeps today's "none in
     dataset"; no count (older atlas, OGC, the count failed) keeps today's words. If the layer has a `where` Tobler sends,
     count without it: the question is whether the layer is empty, not whether the filter matched.
  3. **Watch so far (Tobler, 14 Dec ~16:50, gate `f101-watch-2026-12-14`):** 279 checked entries carry
     `returned_by_service`; 113 read "none in dataset" with 0 sent, and none of those layers had features at the same site
     in any earlier gate. Kirkton's SEPA layer sent 16. So not seen again yet; the ask still stands (Rob's call).
  4. **Contract:** please add `layer_count` to `docs/mcp-tools.md` before it ships; Tobler reads it through
     `js/nativefeatures.js` only (invariant 14).
  **Status:** asked.
- (13 Dec, ~20:15, **urgent: a third of the catalogue files are empty**; Tobler's chat, from Rob's Barachander run)
  1. **What's wrong.** 1,385 of the 4,096 `data/dz/<xxx>.json.gz` files on Pages come back `200` with 0 bytes (all
     last-modified 13 Dec 17:57, `pages` run #303, which reported success). `details()` → `readShard` parses the empty
     body and throws a bare "Unexpected end of JSON input", so every layer whose record is in one of those files fails
     before the publisher is asked. `readShard` caches the empty `200` at Cloudflare for an hour (`cacheTtlByStatus`),
     so layers fail in a shifting mix as older good copies expire. In Rob's run: SSSI, listed buildings, battlefields,
     NSAs, Wild Land, Loch Lomond NP, local landscapes, SEPA authorisations, conservation areas, radon, JNCC MPAs.
  2. **The asks.** (a) Re-run `pages` now and check a sample of live `dz` files afterwards. (b) In `pages.yml`, fail the
     build if any `dz` (or `d`, `f`) file is empty, and check a few live files after deploy. (c) In `readShard`, treat
     an empty or unparseable body as a failure: retry once, fall back to the other layout, never cache it, and name the
     file in the error. (d) Find why #303 published empty files (it took 10m 42s, about twice the usual).
  3. **Tobler's side (done, 13 Dec):** an atlas error that isn't "Couldn't fetch features: …" is now said as the
     atlas's ("The atlas didn't answer for this layer (…)"), not the publisher's; a screen held short only by sources
     that didn't answer says a re-run may settle it.
  **Status:** asked.
- (13 Dec, evening, **layers from the EIA practice research**; Tobler's chat; nothing here blocks a push) Rob chose
  these from real EIAs (`claude/eia-practice-summary-2026-12-13.md` and its four packs in the claude.ai project). Each
  is a curated record Tobler would bind to a check; licences are mostly unchecked, so please confirm each as you add
  it, and say where one isn't open. Ordered by how much a check needs it.
  1. **US, for checks that are already live or a must:**
     - **USFWS critical habitat (final, areas and lines).** Only NOAA's marine critical habitat is curated, and its
       box covers inland, so `bio.us-critical-habitat` can't be a must until FWS's layer is in (every federal EIA
       ran an ESA section 7 / IPaC check).
     - **FEMA NFHL layer 0, "NFHL Availability"**, as a record of its own: Tobler now reads "nothing at all from
       layer 28" as "no digital map here"; the availability layer would say so directly.
     - **National Register of Historic Places** (NPS; points and polygons, with listing status), for
       `heritage.listed-buildings` in the US (0.4 / 1.6 km, a must).
     - **National Wetlands Inventory** (USFWS; already queued), for a new wetlands check (0.1 / 0.5 km, not a must).
     - **PAD-US** (USGS; manager, designation, GAP status) or BLM's surface management agency layer: who manages the
       land, since federal land triggers NEPA.
     - **SSURGO farmland classification** (NRCS) and **California's FMMP Important Farmland** for
       `land.farmland-grade` (a must in California).
     - **NHD** flowlines and waterbodies (USGS), as the US primary layer for watercourses.
  2. **US states:** WDFW Priority Habitats and Species (Washington), CPW High Priority Habitat and SAM (Colorado),
     MDIFW Significant Wildlife Habitat (Maine), for a state priority habitat check; California's Alquist-Priolo
     earthquake fault zones (CGS) and CAL FIRE fire hazard severity zones (both a must in California).
  3. **Australia:** SA Planning and Design Code overlays (bushfire hazard, flooding, aviation; data.sa.gov.au), which
     fill South Australia's bush fire gap; NSW acid sulfate soils (EPI maps), Tasmania's (LIST) and WA's (DWER); NSW
     biophysical strategic agricultural land (SEED); land capability for NSW and Tasmania; NSW drinking water
     catchments and WA's public drinking water source areas (PDWSA); local heritage (NSW LEP Schedule 5 items and
     heritage conservation areas; Tasmanian planning scheme lists; SA Code local heritage); a national threatened
     ecological communities layer (EPBC TECs); BioNet species sightings (NSW) and SA's BDBSA, if any are open;
     DPLH's terms for WA's Aboriginal Cultural Heritage Register (held as non-commercial today).
  4. **Netherlands:** RCE's IKAW (indicative archaeological values, CC BY), for an archaeological expectation check;
     BAG verblijfsobjecten are already in (see below); AHN elevation for a point value; the provinces' archaeology
     maps where practice uses them (Friesland's FAMKE first); the national external safety register (risicokaart),
     if it's open.
  **BAG for Dutch homes, not an atlas ask:** BAG counts dwellings (addresses with a residential use), while
  `community.homes` counts residential land from OpenStreetMap. Swapping one for the other changes what the check
  measures, so Tobler will settle the check's meaning first (plan).
- (12 Dec, evening, **phase B, two small asks from the first native gate**; Tobler's chat, nothing here blocks a push)
  1. **`native_tolerance_m`**: a tolerance in metres, which the atlas turns into the stored CRS's own units (degrees
     for a geographic CRS) before asking the server. Tobler now reads `get_dataset` first for every layer only to learn
     the units; with this it needn't. 
  2. **`details.native_crs` where it's missing on ArcGIS services that state a `spatialReference`**: SEPA's coastal
     flooding layers (`Coastal_Flooding_Medium_Likelihood/FeatureServer/7`, `..._Low_Likelihood/FeatureServer/8`)
     have none, so Tobler reads them in WGS 84 (it won't ask natively without knowing the units for the tolerance:
     unsimplified, they timed out in the gate).
- **12 Dec (~08:00): native coordinates from `fetch_features`, now needed; and the licence split.** Rob's decision
  (12 Dec): Tobler, not the publisher's server, chooses and applies every datum transformation, from the EPSG registry.
  Asked as "later, not urgent" on 29 Nov (below); now it blocks a fix that changes answers. Nothing here blocks a push.
  1. **Why.** Tobler's datum survey (12 Dec; `scripts/datum-survey.mjs`, results in `data/datum-survey/` on branch
     `geodesy-measure`) read each ArcGIS layer the checks use twice, in its own CRS and as `outSR=4326`. In Natural
     England's Marine Conservation Zones and NatureScot's inshore MPAs (both native EPSG:27700), most features come
     back correctly shifted, but some come back with **no datum shift at all, 77–94 m out** (their WGS 84 equals the
     unshifted grid coordinates to the centimetre): the server's OSTN15 grid stops short of them and it lets them
     through unshifted. Tobler's copies, read through `fetch_features`, almost certainly carry the same error.
  2. **The ask: `fetch_features` with `native: true`.** Return each feature's geometry in the layer's own CRS, with
     the CRS as an EPSG code (`native_crs`) and the axis order used; no simplification in native mode (or say the
     tolerance in the native unit). Everything else as now (paging, limits, `may_be_more`, text search, hosted copies).
     For WFS and OGC API Features, the `srsName` / `crs` the service declares as default. For hosted copies, the CRS
     the copy holds. Where a layer can't be read natively, say so (`native: false`, with the reason) rather than
     silently returning WGS 84. Please note the change in `docs/mcp-tools.md` before making it.
  3. **The search box** stays in WGS 84 as today (Tobler grows it a little and filters by true distance afterwards),
     so the atlas needn't transform boxes. Say if a service needs the box in its own CRS and the atlas does that.
  4. **The licence split** (from the cold-eyes review, 10 Dec): each curated record's licence as two fields:
     `licence`, exactly as the publisher states it (or "unknown"), and `licence_note`, the curation note (who read it,
     when, where, caveats). Tobler's report appendix prints the whole curated string today, names included, and its
     licence classifier reads the notes as licence text. Two records to settle with the publisher's own words: a CC BY
     3.0 record whose service says "All rights reserved", and NOAA's "public domain (inferred; not stated on the
     service)". Please say whether `get_dataset` and `fetch_features` both carry the two fields.
  **What Tobler needs back:** the contract note, a date, and two or three layers to test against (one BNG, one RD,
  one GDA).
  **Status (12 Dec ~13:30):** item 4 (the licence split) done by the atlas the same day. Item 2 (`native: true`) not
  yet: `docs/mcp-tools.md` still says "GeoJSON in WGS84". Asked again through Rob, with one question first: how
  `fetch_features` asks ArcGIS for WGS 84 today (`outSR=4326`, any `datumTransformation`), which settles whether
  Tobler's current copies carry the 77–94 m error. Tobler's phase B design waits on it
  (`claude/phase-b-native-design-2026-12-12.md` in the claude.ai project). Added to the ask: Esri WKIDs as both
  `wkid` and `latestWkid` as stated, and the units where not metres or degrees.
  **Done (12 Dec, later):** the atlas built `native: true`; Tobler reads every fetched layer through it
  (`js/nativefeatures.js`, phase B; invariant 14). Item 2 of the 13 Dec ask above (`native_crs` for SEPA's coastal
  layers) and `native_tolerance_m` stay open (loose-ends A4).
  **The two licences in item 4 (Rob, 14 Dec, R4):** Tobler reads the Commonwealth Heritage List (`aed8fd81aeede592`)
  as licence unknown until the publisher's two statements agree (`scripts/draft-config/map.json` `licence_overrides`);
  NOAA stays public domain (a US federal work). The atlas may want to record the same.

- **12 Dec (~06:00): data for CAP judged for an activity: where emergency care is, and how fast it can come.** CAP
  (communication, access, proximity; asked of the atlas on 1 Dec, reply `claude/cap-data-reply-2026-12-02.md` in the
  claude.ai project) is being redrawn around an activity at the site (a survey crew, heavy-lift construction, drilling or a
  camp, a maintenance visit), with its time windows taken from IOGP-Ipieca Report 654, *Medical emergency response and
  primary healthcare guideline* (2022): a regional hospital that can admit and treat (its "Tier 3") within 3–4 hours of
  an emergency, and a site is "remote" when that can't always be met, by road or by air, day and night. Paper draft in
  `tobler-skills` `drafts/cap-check/`. Nothing here blocks a push; Tobler builds nothing until the atlas says what it
  can serve.
  1. **The queued CAP items, sooner if the atlas can.** Items (iii) coverage grid, (iv) travel time and (v) OurAirports
     from Rob's yeses of 2 Dec. For (v), please widen it from scheduled airports only to **heliports and small
     airports too** (OurAirports types `heliport`, `small_airport`, `medium_airport`, `large_airport`; not `closed`),
     keeping `type`, `scheduled_service` and the fields listed on 2 Dec. Helicopter and light-aircraft landing is how
     an injured person leaves a remote site; many heliports are at hospitals. Say the size per market and for the
     world, and whether the file is read whole or by country.
  2. **Hospitals that can admit and treat an emergency ("Tier 3"), as points, per market.** Not every hospital or
     clinic: Tobler's `community.health-care` check already counts hospitals, clinics and care homes from
     OpenStreetMap, and a care home or minor injuries unit is no answer here. What's wanted is a list that says
     which sites have a 24-hour emergency department (and, where published, emergency surgery or a trauma level).
     Leads, none checked: UK: NHS England's type 1 A&E sites, Public Health Scotland's open data separating emergency
     departments from minor injury units, NHS Wales and Northern Ireland equivalents; Netherlands: RIVM's list of
     emergency departments (SEH) with 24/7 opening; Australia: AIHW's hospitals with emergency departments; USA:
     HIFLD hospitals with trauma level. Back for each: the record or file, the field that says ED or trauma level, the
     licence as stated, the date, and how complete it is.
  3. **Air ambulance and search and rescue helicopter bases, and whether they fly at night.** UK: HM Coastguard's
     search and rescue bases, the air ambulance charities and ScotAmbulance's bases; Netherlands: the four trauma
     helicopter (MMT) bases; Australia: Royal Flying Doctor Service and state helicopter bases. Probably no single
     published layer: say whether one exists; if not, whether a small hand-made list with a source per row is
     something the atlas would hold (as it holds curated records), or whether Tobler should keep it. Night
     capability as a field where the operator states it; "unknown" otherwise.
  4. **Two more OpenStreetMap kinds and one tag**, for the next build: `helipad` (`aeroway` = helipad or heliport) and
     `ambulance station` (`emergency` = ambulance_station), plus `emergency` in `keep_tags` so a hospital tagged
     `emergency=yes` can be told from one that isn't (a weak signal, used only where item 2 has no list). Say the
     counts per market, as on 2 Dec. Tobler adds them to `catalogue/osm-snapshot.json` once the atlas says which it
     will build.
  **Not asked:** routing (travel time by road to a hospital). That's a service decision for Tobler and Rob, not a
  dataset; the 2015 travel-time grids (item 1) stay the only modelled times meanwhile.

- **9 Dec (~22:30): list the lab's historic maps API as a keyed service.** Tobler now reads
  `https://historical-maps-pollution.robdunfey.workers.dev` (past land uses read from old OS maps of Great Britain;
  `docs/API.md` in pushpingeo/historical-maps-pollution) for a new check, with its record held in Tobler's `uk.json`
  for now. Rob's idea: the atlas lists it as a private web service. Wanted: a record with title, publisher, licence
  (GB1900 labels CC0; NLS maps CC BY), coverage (Great Britain), and a field saying access needs a key from the
  publisher, so a search finds it and says it can't be fetched without one. The atlas shouldn't hold the key or fetch
  it: Tobler keeps its own key and route. Please note in `docs/mcp-tools.md` how a keyed record looks before adding it;
  Tobler will then point its binding at the atlas id. Nothing here blocks a push.
- **9 Dec (~14:10): Green Belt and conservation areas; concept tags that are too wide; England's surface water offer.**
  From a tester who drove Tobler's MCP by hand at a solar site north-west of Wimborne Minster (Dorset) and checked it
  against planning.data.gov.uk. Nothing here blocks a push.
  1. **Green Belt (England).** The site is in Green Belt and Tobler had no check for it. Tobler now has the check
     (`land.green-belt`, pending in every UK nation). Wanted: a national layer Tobler can query. planning.data.gov.uk's
     `green-belt` dataset is MHCLG's compilation, stated as OGL v3 with an OS OpenData attribution (read 9 Dec; its
     collector last ran April 2025; it says some of it is MHCLG's own and is being replaced by authoritative data).
     The same data is on data.gov.uk as the *English local authority Green Belt dataset*. Please say: the atlas id,
     the name field (the tester saw "Dorset", so names look like green belt groups, not councils), the licence as
     stated, the data's date, and whether every council's Green Belt is in it. Then Scotland, Wales and Northern
     Ireland: is there anything national, or only each council's plan? (Asked first on 29 Nov, item 6.)
  2. **Conservation areas.** Tobler now has the check (`heritage.conservation-areas`, pending UK-wide). England:
     Historic England's *Conservation Areas* (ArcGIS FeatureServer, OGL; councils that haven't supplied data are
     marked "No data currently available for this district"), and planning.data.gov.uk's `conservation-area`
     (OGL v3, says it is incomplete, part Historic England, part councils). Please say which is better to bind, the
     name field, and **how a council with no data can be told from a council with no conservation areas**, since
     Tobler must say "not checked" there, not "none". Scotland (HES), Wales (Cadw) and Northern Ireland: what exists?
  **Done (items 1 and 2):** bound in `uk.json`: Green Belt for England (`3564abcf6e20b945`, MHCLG) and Scotland
  (`f7e8eea9a381b07e`), Wales and Northern Ireland left as gaps; conservation areas for England
  (`80e7b5e449003b93`, Historic England, with the councils missing from it filled from planning.data.gov.uk,
  `3eaf87babe29452a`) and Scotland
  (`28bb28f4c35862b3`). Items 3 and 4 are the atlas's ranking work (loose-ends F83).
  3. **Concept tags that pull in the wrong kind of layer** (Tobler's `find_features_near` asks the atlas by concept):
     - `protected-area`: Local Nature Recovery Strategy areas (a whole county), Environmental and Countryside
       Stewardship agreements, the Priority Habitats Inventory, Catchment Sensitive Farming air quality priority
       areas, gamebird licence buffers, SSSI condition units. None is a designation. 20 layers were asked and SSSI,
       SAC and SPA weren't in the first 15 results.
     - `heritage-site`: National Historic Landscape Characterisation grid squares (NHLC 250 and 500) came ahead of
       listed buildings and scheduled monuments.
     - `settlement`: Lower layer Super Output Areas, and four editions of Built Up Areas at once (2011, 2022, 2024,
       BUASD).
     - `river`: *Chalk Rivers (England)* is in twice (Natural England, and the Defra group ArcGIS Online
       organisation's copy), so each feature came back twice.
     Could the concept be narrowed (or a second tag say "designation" against "inventory or scheme"), superseded
     editions be marked, and a copy of the same dataset under two publishers be joined or one marked as the copy?
  4. **The retired 2015 surface water layer `50580970eebca32e` is still offered** after a screen ("Risk of Flooding
     from Surface Water Extent: 1 percent annual chance", Defra Group Open), beside Tobler's line that England's map
     isn't in its data yet. The reply of 9 Dec says it should stop being offered once `41de546bf15fc7fa` is in: could
     it be marked superseded now, so `find_datasets` stops returning it for the gap? Tobler binds the new record
     separately.
- **9 Dec (~11:30): UK gaps for the robustness pass.** *Answered 9 Dec (`claude/uk-gaps-reply-2026-12-09.md` in the
  project): EMODnet fixed, Welsh peat hosted, OSM published; surface water, Welsh battlefields and person-named permit
  sites are Rob's calls; full consented discharges can't be hosted as licensed.* From the count in the project
  (`claude/gaps-and-judgement-2026-12-09.md`). Tobler binds what the atlas already has (Scotland's Local Landscape
  Areas `23e9f9f5e575b7f3`, England's peaty soil extent `9c44057149e34495`, the EA's hosted permits
  `e96296234c630eca`, `81ad43b046380b3d` and serious incidents `d4e38afd394a1bf4`). Asked, most useful first:
  1. **England's surface water flooding, current edition, hosted** (range-readable like the OSM files; 1 in 30, 100
     and 1000 extents; OGL; edition date; a class field). The FeatureServer record `50580970eebca32e` is the retired
     2015 version and timed out on a 5 km box; `3de9d23815c2c1fb` and `5396debc02b14d05` are WMS only.
     **Done:** the current edition is hosted as `41de546bf15fc7fa`, bound in `uk.json` (`uk.water.surface-water.england`).
  2. **EMODnet offshore wind farm polygons (`f70f5adfc354d387`) and offshore installations (`a38e968b2ce8d36a`)** fail
     with an XML exception on every Scottish coastal gate site since at least 7 Dec: a working endpoint, or hosted.
  3. **Peatlands of Wales** (NRW 2022, OGL, WFS on DataMapWales): curate.
  4. **Cadw's registered historic battlefields (Wales):** an open layer?
  5. (a) Do the hosted EA permit copies drop operator, licence holder and contact names and addresses? (b) For
     `23e9f9f5e575b7f3`, the name and designation-type fields, and are Dumfries and Galloway's Regional Scenic Areas
     there by name?
  6. Does `02f871844d7c6748` (EA abstraction licences, the trading layer) hold every licence? Can the EA's full
     Consented Discharges to Controlled Waters be hosted (the Rivers Trust copy `2a988540453a6869` is sewage outfalls
     only, Feb 2023)?
  7. Confirm the Great Britain OSM copy is published (release in `uk.json`), so Tobler can time lookups.
  Back for each: atlas id, licence as stated, coverage, data date.
- **9 Dec: the OpenStreetMap copy's outline has a gap along every English county border.** Found from a tester's
  wind farm near Doncaster (7 Dec): all 13 OpenStreetMap kinds went to public Overpass, which was down, and five checks
  came back not checked. The copy never failed; Tobler never asked it.

  The cause is the `outline` in `uk.json` (release 2026-11-29). It's one polygon with 212 holes. One is the Irish Sea.
  The other 211 are strips about 1 km wide (median 1.1 km) along the borders between regions, nearly all in England,
  where the copy is built county by county. It looks as though each region's outline is shrunk before the regions are
  joined, so two neighbours each step back from their shared border and leave a strip that belongs to neither.

  Tobler uses the copy for a kind only when that kind's whole search box is inside the outline and no outline edge
  reaches it (`js/osmsnapshot.js` `covers`), so any box that touches a strip goes to Overpass. Measured against the
  live outline with 600 random points a country (rough boxes, so treat as estimates), the share of searches the copy
  can take:

  | Search out to | England | England, strips ignored | Scotland | Wales |
  |---|---|---|---|---|
  | 2 km | 92% | 99% | 100% | 100% |
  | 5 km | 79% | 96% | 100% | 99% |
  | 10 km | 55% | 89% | 99% | 96% |
  | 20 km | 26% | 78% | 96% | 86% |

  Asks:
  1. **Join the regions first, then shrink once,** so the outline steps back only from the coast and the copy's outer
     edge. Internal borders shouldn't appear in it at all.
  2. **Confirm the data is whole across a border:** a feature that crosses from one county's file into the next is
     either in both files or cut at the border with both halves kept. If a build ever drops border features, Tobler
     needs to know before it trusts the wider outline.
  3. The same check on `nl.json` and `au.json`: do their outlines have strips between provinces or states?
  4. Tobler will not work round this by ignoring small holes itself: only the atlas knows whether a hole is a real gap
     in the data.

- **8 Dec: build the 29 Nov OpenStreetMap kinds (gate gaps, tidy A4).** Ten of the gate's must facts wait on the
  kinds asked for on 29 Nov (item 1 below): settlements (4), long-distance routes (2), paths (1), cemetery (1), power
  station (1), woodland (1). The atlas's reply (29 Nov night) said all five can be built and
  suggested their own groups for the two big ones. Tobler agrees, so this is the shape to build:

  | Kind | Group | Types | Match |
  |---|---|---|---|
  | `settlement` | `community` | n, a | place = city, town, village, hamlet |
  | `power station` | `utilities` | n, w, a | power = plant |
  | `cemetery` | `landuse` | n, w, a | landuse = cemetery; amenity = grave_yard |
  | `path` | **`paths`** (new) | w, kept as lines | highway = path, footway, bridleway, track, with a `name` |
  | `long-distance route` | **`paths`** (new) | route relations, kept as lines | route = hiking, foot, bicycle, horse with network = nwn, rwn, ncn, rcn |
  | `woodland` | **`woodland`** (new) | a | landuse = forest; natural = wood |

  Asks:
  1. **Route relations as lines.** The copy keeps nodes, ways and areas today; a long-distance route is a relation of
     many ways. Keep each as one multi-line feature named by the relation, or say what you'd do instead.
  2. **`keep_tags` gains `place`, `route`, `network` and `leisure`** (the last so a cemetery inside a park can be told
     apart later; drop it if it costs much).
  3. **Woodland simplified, if the size needs it.** Scotland's forest polygons are large. A tolerance that keeps
     outlines within about 10 m is fine for a screen; say which you used so Tobler records it.
  4. **Sizes per group** from the next build (or a dry build, if Rob says yes; his call 3 of 29 Nov is still open), so
     Tobler can read `paths` and `woodland` only for checks that need them, in a small box first, as it does
     `minor-roads`.
  5. **Which build carries them,** and the date. Tobler adds the kinds to `catalogue/osm-snapshot.json` (version 3) and
     the check lines once the atlas says what it built, not before (`check_spec.py` stops the build if the two
     files differ).
  No change to `docs/mcp-tools.md` is asked for; the new groups are files the reader already knows how to read.
- **7 Dec (~20:00): `fetch_features`' limit and `may_be_more` in the contract.** Read from the atlas Worker at
  `4051234` (read only): `limit` is up to 500 (`Math.min(a.limit || 100, 500)`), and every answer carries
  `may_be_more` (the limit reached, an ArcGIS server's `exceededTransferLimit` after paging, or a hosted copy read in
  part, with `matched_is_partial`). `docs/mcp-tools.md` still lists `limit` as 50–100 and doesn't list `may_be_more`.
  Since branch `identity-counting`, Tobler asks for 500 and marks a layer capped (its counts show "+") on
  `may_be_more`, for the wide box and the near one. Asked: put both in the contract, so a change to either is noted
  there first.

- **7 Dec (~13:05): host copies of four download-only sources (Rob's yes).** The national NNN, the BRO soil map and
  Provinciaal Landschapsbeleid (NL; three must-check gaps: `bio.national-sites`, `ground.peat`,
  `landscape.national-landscapes`) and SA heritage (AU) have no live service. Rob: host copies, all four. Asked of the
  atlas:
  1. Check each file's licence as the publisher states it before hosting; one that isn't open for commercial use
     stays a gap, said so.
  2. Serve them as `fetch_features` already answers (fields, licence, publisher, `as_of`), so Tobler binds them like any
     layer; say in `docs/mcp-tools.md` if anything differs.
  3. A refresh that records when each copy was taken, and what happens when a publisher's file moves.
  4. **Ask Rob before anything that adds cost** (a new bucket, a paid tier); he expects free-tier storage but hasn't
     agreed spend.
  Tobler then replaces the three NL gaps (and SA's) with layers, by live replays (no NL or AU gate).
  **Done (7 Dec):** all four hosted (`claude/hosted-copies-reply-2026-12-07.md` in the claude.ai project) and bound in
  `nl.json` and `au.json`, each line noting it's a hosted copy read as a sample of nearby tiles.

- **7 Dec (morning): from the NL and AU drafts (configuration step b).** Tobler now reads 23 of the atlas's NL and AU
  records as check layers (`catalogue/config/nl.json`, `au.json`; records named in `scripts/draft-config/map.json`).
  1. **Answered (7 Dec, b2): the atlas already had them** in `vocab/licence_overrides.yaml`; Tobler's extractor didn't
     read that file. It does now. Original ask: **Licence text on nine AU records.** CAPAD (terrestrial and marine), Australian Marine Parks, GBRMP zoning, the
     National and Commonwealth Heritage Lists and World Heritage areas quote a copyright line in the seed's `licence`
     ("Australian Government Department of …, 2025"), so Tobler classes them "stated" (not confirmed for commercial
     use). The 30 Nov pack reply says CC BY 4.0 or CC BY 3.0 from each publisher's catalogue record. Could the record
     quote the licence as the publisher's catalogue states it? Tobler won't upgrade a licence itself.
  2. **Done in Tobler (7 Dec, b2), nothing for the atlas:** `data/ref/nl-areas.json` and `au-areas.json`. Original:
     **NL and AU province and state outlines** are a call for Rob (new sources). If yes: ABS ASGS 2021 states and
     territories, CBS/PDOK provinces (both CC BY 4.0), generalised like `data/ref/uk-areas.json`. Until then about
     20 state and province layers are gaps in the drafts, not wired by box.
  3. **A `nation` that says the province:** `nl-zeeland-former-landfills` and `nl-noord-holland-former-landfills` say
     `nation: Netherlands` but cover one province each. Tobler treats them as provincial.
  4. **Still downloads only, a call for Rob:** the national NNN, the BRO soil map and Provinciaal Landschapsbeleid
     (30 Nov). They're NL must-check gaps (`bio.national-sites`, `ground.peat`, `landscape.national-landscapes`).
  5. **`fetch_features` answers over 60 kB** (RVO's Natura 2000, CAPAD) cut off in Tobler's probe log;
     `include_geometry: false` read them whole. Nothing to change, noted for whoever probes next.

- **6 Dec (night): an attribute filter on `fetch_features`.** Several Tobler checks read one layer and keep a part of
  it (JNCC's offshore sites by designation; SEPA's "Granted authorisations" by `regulatory_area`). Tobler filters after
  fetching, so the 500-feature limit is spent on records no check wants. SEPA's layer is 114,727 water records
  (mostly septic tank registrations) beside about 5,000 industrial, waste and radioactive ones, so round a rural
  Scottish site the water records can fill the limit and the industrial check undercounts without knowing it. Tobler
  now drops unwanted features before they become evidence (tidy, 6 Dec), which fixes privacy but not the count.
  **Ask:** an optional `where` argument, `{ field, values }` (equals any of the values), applied by the service where
  it can (an ArcGIS `where` clause, a WFS/OGC filter) and after fetching elsewhere, with the answer saying which
  (`filtered: "server" | "after"`). Contract change: note it in `docs/mcp-tools.md` first.

- **5 Dec (afternoon): say how much `fetch_features` simplified, and let a caller ask for less (fault 63).**
  `fetch_features` sends ArcGIS `maxAllowableOffset` of a thousandth of the box's width in degrees (the tool
  description says geometry "is simplified to suit the area"). Tobler didn't allow for it. Two effects, both measured
  on Garvary (Sutherland, 58° N): a site taken from a candidate found by a Scotland-wide search came out 14.2 km²
  against the publisher's 16.0 (`Shape__Area`); and each check fetches over the site plus its reach, so a 20 km check
  (SPAs) gets outlines simplified by up to about 90 m north–south, and a 45 km one (National Scenic Areas, Wild Land)
  up to about 180 m, while on-site overlaps are measured from them. Tobler now asks again over a feature's own box when
  it builds a site (`38d2606`), and proposes the same for features near a site in a check. **Asks, in order:**
  1. **Echo the tolerance used** in every `fetch_features` answer (e.g. `simplified_deg`, plus `simplified_m` at the
     box's centre latitude, or `null` when none was applied: WFS, OGC API, hosted files), and note in
     `docs/mcp-tools.md` that the field exists. Tobler records it with each feature's provenance.
  2. **An optional `max_offset_m` argument** (a ceiling, the default unchanged), so a caller can ask for a near-site
     box at, say, 5 m without guessing the formula. Contract change: note it in `docs/mcp-tools.md` first.
  3. Worth a look on the atlas's side: the same rule probably applies to every service with a `maxAllowableOffset`
     path (ArcGIS REST), so other callers of the atlas MCP get the same simplified shapes.

- **5 Dec: facts, not instructions, in `fetch_features`' error text.** A failed WFS answered "atlas: Couldn't fetch
  features: wfs: the server answered in XML (an exception report). Report it as not checked, not as none." The last
  sentence is an instruction to Tobler's analyst; through MCP it reached another company's model, cut short at 160
  characters ("not as n"). Tobler already reports a failure as "not checked" in code. **Ask:** end error messages at
  the fact (what failed and why); no field change. Tobler strips it from MCP replies meanwhile (`3beffda`).

- **4 Dec (night): ease the load on publishers (Rob said yes, 4 Dec 21:51).** The spike's logs
  (`claude/cloudflare-costs-2026-12-04.md`, "Requests per publisher") show that a screen makes 32 to 53 atlas calls,
  most of them `fetch_features`, and that the atlas Worker sends each one on to the publisher itself. So almost all of
  Tobler's traffic to publishers already leaves from Cloudflare's addresses, shared by every visitor, and some
  publishers throttle or block such ranges. It's fine at showcase volumes. As Tobler grows, and once MCP runs screens
  on a server, the same few addresses will send most of the load. Two asks, neither changing the contract's fields:
  1. **A contact address in the atlas Worker's User-Agent.** Today it is `AI-Living-World-Atlas-MCP/0.1` with no way to
     reach anyone. Something like `AI-Living-World-Atlas-MCP/0.1 (+https://asktobler.com; contact: <Rob's address>)`,
     on every outbound request (`fetch_features`, service descriptions, health checks). A publisher who sees heavy
     traffic can then write rather than block. Tobler will do the same on its own direct calls.
  2. **Cache `fetch_features` answers for a few hours.** Service descriptions are cached for 24 hours; feature queries
     aren't cached at all. Proposed: Cloudflare's cache (the Cache API or `cf.cacheTtlByStatus`, good answers only, as
     the file route already does), keyed on the record id, a search box rounded outward to a fixed grid (so nearby
     sites share an entry and nothing in reach is lost), `limit` and `text`. A TTL of a few hours to a day, set per
     record from how often it changes if the atlas knows that. National layers come up again and again across users
     and sites, so this should cut what publishers see by a large factor.
     **What Tobler needs kept true:** a cached answer must not read as fresh: please add the time it was fetched to
     the result (e.g. `fetched_at`) and note it in `mcp-tools.md` first. A failure or a timeout is never cached, so a
     check stays "not checked", never "none". A rounded box may return features slightly outside the asked area;
     Tobler measures every feature itself, so that's fine, but `returned` and any cap must still describe what was
     sent.
  Nothing in Tobler depends on either yet. Tobler's own side (not for the atlas): a contact in its User-Agents, and
  why R2 makes 36 EMODnet calls a screen.

- **3 Dec: planning applications near a site (a user's request, via Rob).** A user asked: "Can we fetch current
  planning authority data so that we can see if anything is going on in the vicinity?" It fits the cumulative
  schemes reach already in Tobler's research (about 5 km for housing). **The atlas chat has already scanned this**
  (`research/planning-and-permits-scan-2026-12-03.md` in tobler-skills; was a project doc): single councils only in England (planning.data.gov.uk's
  national set now returns nothing), Scotland's Spatial Hub "Official" set (open, OGL, daily) behind the key, London's
  Datahub with no licence stated, and MMO marine licence applications. Its next steps stand; what Tobler adds:
  1. **One concept name** (`planning-application`, and `marine-licence`), noted in `mcp-tools.md` first, so Tobler can
     ask by name near a site.
  2. **Per record:** application reference, description, status, decision date where decided, a link to the council's
     own page, point or boundary, and the copy's date. Applicant names never (keep-lists, as for the MMO layers).
  3. **Coverage per layer** (which council, which years), so Tobler can say "checked in these councils only" and
     "not checked" everywhere else. A council with no layer is a gap, never "nothing going on".
  4. **Not wanted:** aggregators that scrape council portals, and anything whose licence isn't stated; the same user's
     other point was that licences must be honoured.
  Nothing in Tobler depends on it yet; a check, or a "what's going on nearby" step, is built once something passes.

- **2 Dec (night): a home for the briefing's voice model (Rob: host on data.asktobler.com).** The video briefing's
  voice is Kokoro-82M run in the visitor's browser (kokoro-js, Apache 2.0). It needs the model and two voices served
  from Tobler's own host (invariant 6: no CDN at run time). Asked:
  1. Host `onnx-community/Kokoro-82M-v1.0-ONNX` (Apache 2.0) at a fixed, versioned path, e.g.
     `data.asktobler.com/voice/kokoro-82m-v1.0/`: `onnx/model_quantized.onnx` (8-bit, about 92 MB), `config.json`,
     `tokenizer.json`, `tokenizer_config.json`, and the voices `voices/bf_lily.bin` and `voices/bm_daniel.bin`. The
     same file names as the Hugging Face repo, so the library loads it by setting its base URL.
  2. CORS for `https://asktobler.com` and `https://pushpingeo.github.io` (GET and range requests), and long cache
     headers (the path is versioned, so `Cache-Control: public, max-age=31536000, immutable`).
  3. A manifest (`voice/kokoro-82m-v1.0/manifest.json`) with each file's size and SHA-256, the source repo and
     revision, and the licence, so Tobler can show the download size before asking and check what it got.
  Desktop fetches it in the background when a report opens; a phone asks first. Nothing in Tobler depends on it yet.
- **2 Dec: the Eskdalemuir zones, and two questions on Scotland's Local Landscape Areas (Rob, after the Scoop Hill
  example).** Scoop Hill (60 turbines near Moffat) was refused on 5 Feb 2026 on landscape and visual effects and on
  the MOD's objection over the Eskdalemuir seismic array. A live screen of it surfaced neither: Tobler has no check
  for the array, and its Scottish local landscape check is still marked pending. Nothing here blocks a push.
  1. **The Eskdalemuir seismic array's zones.** The 29 Nov handback said the MOD publishes no safeguarding maps as
     data, and that stands for the general case. This one is different: it is a point with published radii, and it
     decides onshore wind across the Southern Uplands and into England. As read on 2 Dec (from search results, not
     the documents themselves): a 50 km consultation zone and a 10 km exclusion zone in use; a UK Government
     consultation (DESNZ, published 20 Mar 2026, closed 12 Jun 2026) proposing a 15 km exclusion zone and a 50 km
     "restricted zone" set in secondary legislation, with a zoning map as its Annex 2. Asked: (a) does any public
     body publish the zones as data (DESNZ, MOD, the Scottish Government's Energy Consents Unit, the Spatial Hub,
     Dumfries and Galloway, Scottish Borders, Cumbria's councils), with licence? (b) if not, the array's position
     from an authoritative source, with its datum, and the radii with the document and date each comes from;
     (c) what is in force today: has the consultation been answered, and is it 10 km or 15 km? A drawn or published
     shape beats a buffer Tobler computes, so (a) first. If only (b) exists, Tobler would draw the circles itself
     and say so, and that is Rob's call, not the atlas's.
  2. **Scotland's Local Landscape Areas, `23e9f9f5e575b7f3`** (hosted 29 Nov, 26 of 32 councils). Tobler hasn't
     wired it yet; that is Tobler's job, not a request. Two things it needs first: is Dumfries and Galloway among the
     26, and do its Regional Scenic Areas (Moffat Hills among them) carry that name in the layer or a generic one?
     And which fields hold the name and the designation type, so the check can show them.

- **1 Dec (night): data for a CAP skill (communication, access, proximity), from the lab chat with Rob.** CAP is
  the next skill being scoped: what the signal is like on a site, how you get to it, and what it sits near. Most of
  access and proximity is already in the checks. These are the gaps. Nothing here blocks a push, and Tobler builds
  nothing until the atlas says what it can serve.
  1. **Mobile coverage as a value at a site.** "A global mobile network coverage raster product at 1km resolution,
     1999-2030" (Koebe and others, Zenodo `10.5281/zenodo.21594337`, v1, 29 Aug 2026, CC BY 4.0). Cloud-optimised
     GeoTIFFs, one per country, technology and year, but zipped by region on Zenodo (154 GB in all), so they can't be
     read by range from there. Asked: host a thin slice on R2 as a curated values record (concept `telecoms`), with a
     sample method like the elevation and shipping density records: the combined best estimate only, 2G, 3G and 4G,
     for the latest year that isn't a projection (the paper calls 2021 to 2024 modelled and 2025 on projected). UK
     first, then NL and AU. Before publishing, open one UK file and say what the names, CRS, value range and nodata
     are. Rob has written to the authors to ask for a cloud-hosted copy; if one appears the record points there and
     the slice goes. Not read by anyone yet: the README and the files themselves.
  2. **Travel time to the nearest port and city, as values.** "Travel time to cities and ports in the year 2015"
     (Nelson and others, figshare `10.6084/m9.figshare.7638134`, 30 arc-seconds, minutes; 5 layers by port size, 12
     by city size). Asked: is the licence one Tobler can use (not confirmed from here), and can the port layers and
     two or three of the city layers be read as values at a point? It is 2015 data and Tobler would say so.
  3. **The nearest airport and port, however far.** Tobler fetches nothing beyond 50 km; Rob's call (1 Dec) is that
     CAP's airport and port lines may look further. Asked: a small world list of each as points Tobler can ship or
     read whole (name, size or class, an IATA or port code), with publisher and licence. The World Port Index and
     OurAirports are the two the lab chat would look at first; neither has been checked.
  4. **New kinds in Tobler's copy of OpenStreetMap**, to ride the next build with the 29 Nov kinds: `telecoms mast`
     (man_made = mast or tower with tower:type = communication), `port` (landuse = port, harbour = yes,
     industrial = port), `ferry terminal` (amenity = ferry_terminal), `police` (amenity = police), `fire station`
     (amenity = fire_station), and `minor road` (highway = tertiary, unclassified, residential, service, track) so a
     site with no main road nearby can still say whether any road reaches it. Say if minor roads make a tile too big
     for a phone; if so, tertiary and unclassified only. Also `iata` in `keep_tags`, so an airport with scheduled
     flights can be told from an airstrip. Tobler adds the kinds to `catalogue/osm-snapshot.json` once the atlas says
     which it will build. **Done 2 Dec (night):** all six are in `catalogue/osm-snapshot.json` version 2, with
     `minor-roads` as a seventh group and the mast rule pinned (see `docs/decisions.md`); `keep_tags` also gains
     `harbour` and `industrial`, which the reader needs to sort ports.
  **What Tobler needs back:** for 1 and 2 the record id, the sample method, the year and the licence as stated; for
  3 the file or record and its licence; for 4 which kinds will be built and when.
- **30 Nov (afternoon): a Netherlands data pack (NL is a focus market).** A screen of a site west of
  Zuid-Beijerland (Hoeksche Waard) ran 5 baseline layers against England's 27: only EU and global fallbacks (EEA
  Natura 2000 SAC and SPA, EEA CDDA, IUCN marine mammal areas, GEM faults), and the three EEA services all timed out
  at about 62 s, so every biodiversity must check came back not checked. The EMODnet Natura 2000 layer the offer
  found straight after held 25 sites within 45 km. Asked: Dutch national sources per check, with publisher, licence,
  service type and health, in the order and format in the prompt Rob passes on (Tobler chat, 30 Nov). The OSM copy
  for NL is already live and Tobler reads it from this push.
- **29 Nov (evening): sources for the gaps the replay gate shows (from the review with Rob).** The gate's eight sites
  have 93 must facts in their documents; Tobler has a working check for 49. Of the other 44, 11 are Tobler's to fix
  (water checks not switched on for the screen). The rest need data. Nothing here is urgent or blocks a push; it's one
  list so the atlas chat can say, per line, **what exists, who publishes it, on what licence, and whether it's a
  service Tobler can query** (a "no, not published" is a useful answer: Tobler then says "not checked" and why).
  Counts are how many must facts each would answer in the gate. The gate's sites are mostly Scottish wind farms, so
  Scotland first, then England and Wales; a UK-wide layer beats a per-council one.
  1. **New kinds in Tobler's copy of OpenStreetMap** (UK build; the copy needs refreshing about once a quarter, so
     these can ride the next one): `settlement` (place = city, town, village, hamlet; points or areas as mapped; 4),
     `path` (highway = path, footway, bridleway, track with a name or a route relation; and long-distance and
     national trail route relations kept as lines; 5 between paths, core paths, long-distance routes and rights of
     way), `woodland` (landuse = forest, natural = wood; 1), `cemetery` (landuse = cemetery, amenity = grave_yard; 1),
     `power station` (power = plant; 1). Say if any of these would make the manifest or a tile too big for a phone.
     Tobler adds the kinds to `catalogue/osm-snapshot.json` once the atlas says which it will build.
  2. **Local landscape designations (3).** Scotland's Local Landscape Areas: is there a national layer Tobler may use
     (the check's note says "on the Spatial Hub"), and on what licence? England and Wales: anything beyond council by
     council?
  3. **Peat and carbon-rich soils (3).** Tobler's current source is non-commercial, so the check is off by default.
     Is there an open-licensed peat or carbon-rich soils layer for Scotland, and for England and Wales? Two
     candidates noted on 25 Nov and not yet looked at: the England Peat Map and Wales's unified peat map.
  4. **Landscape character types or areas (2).** National layers for Scotland, England and Wales, with licence.
  5. **Local nature sites (2).** Local Nature Reserves nationally; local wildlife or nature conservation sites if any
     body publishes them openly.
  6. **Conservation areas (1)** and **green belt (1).** National layers for England, Scotland and Wales, with licence.
  7. **Core paths (Scotland)** and **public rights of way (England and Wales)**, if published nationally or by a body
     that gathers councils' data. Otherwise item 1's paths stand in, and the check says so.
  8. **Probably not published; a yes or no is enough:** aerodrome and military safeguarding zones (2), military low
     flying areas (1), private water supplies (1), water abstraction and discharge authorisations in Scotland (1),
     non-designated heritage records (1), allocated employment sites (1).
  **What Tobler needs back for each source it can use:** the atlas id, the layer, the publisher's licence as
  stated, the coverage (which nation or councils) and the date of the data. Tobler then adds the check or the source
  in `catalogue/checks.json` and runs the gate. No change to `docs/mcp-tools.md` is asked for.
- **29 Nov (afternoon): `get_dataset` in the contract, with each endpoint's native CRS.** Tobler's data pack (plan step
  2e) now calls `get_dataset` (already allowed through Tobler's Worker) for each layer the run read, and reads
  `endpoints[].protocol`, `url`, `layer`, `details.type_name` (WFS) and `catalogue_page`, to list service addresses in
  `sources.csv` and wire services into a QGIS project. Please add these to `docs/mcp-tools.md`. **Ask:** return each
  endpoint's native CRS (`native_crs`, an EPSG code; the atlas's records already hold it from the crawl). QGIS has to
  be told a service layer's CRS in the project file: left out, the layer has none; wrong, it's misplaced; and forcing
  `crs='EPSG:4326'` on QGIS 3.34's ArcGIS provider breaks its area filter so nothing draws (all tested 29 Nov). Until
  `native_crs` comes back, the pack lists the services in `sources.csv` but leaves them out of the QGIS project. Tobler
  reads `native_crs` from the endpoint or its `details`, as "27700", "EPSG:27700" or a list (the first is taken).
- **Later, not urgent (Rob, 29 Nov): features in their source CRS.** `fetch_features` asks servers for WGS 84, so the
  datum shift is the publisher's and the source coordinates never reach Tobler. A `native: true` option returning the
  layer's own coordinates and CRS would let the pack (and lesson 12's check) work from the publisher's own numbers.
- **27 Nov (late night): a new kind in Tobler's copy of OpenStreetMap: `b road`.** Tobler's main roads check now
  counts B roads in the UK (Rob). `catalogue/osm-snapshot.json` has the new kind: group `transport`, ways, kept as
  lines, `highway=secondary`. Please add it to the next UK build, so the manifest's `kind_groups` lists `"b road":
  "transport"`. Until then the main roads check says B roads aren't in Tobler's data yet (they never go to Overpass). Only
  the UK market needs it for now.
- **26 Nov (night): two things for "bring in a layer" (plan item 1).** (1) **Look a service address up.** When someone
  pastes a public ArcGIS REST address (MapServer or FeatureServer, service or layer) to bring their site in, Tobler
  would like the atlas's record for it, if it has one: licence, publisher, trust signals and last health check, so the
  site's record says more than "licence unknown". Something like `find_datasets({ url })` or a `get_dataset` that takes
  an address, matching on the service's address with or without the layer number. Only public addresses are sent:
  Tobler never sends a secured one. (2) **Extents that are too big.** After a screen, Tobler searches `find_datasets`
  over the site itself (a box of the site plus 500 m) for what wasn't checked. For the Oracle campus in Linlithgow
  (about -3.60, 55.97) it got Runnymede Borough Council's Brownfield Register and Air Quality Management Areas (Surrey),
  not marked `extent_may_be_overstated`. Tobler now asks a council's layer for one feature at the site before
  offering it, but the record's extent looks wrong. Worth checking how many local-government layers have a UK-wide or
  world extent.
- **24 Nov (late night): past land use, for the contamination desk study.** The study's biggest gap is past land
  use: today only Northern Ireland's database and four councils' contaminated-land records cover it. Please look for
  open layers of past or potentially contaminative land use, or of features derived from old maps (old gasworks,
  works, quarries, filled ground), by country: the UK first (councils' contaminated land registers and Part 2A
  determinations, Historic England or HES industrial heritage, BGS made ground and artificial ground), then the US,
  Australia and the Netherlands (Bodemloket). Also BGS aquifer designations as a feature or value service, for
  pathways. Licence first, as ever. The study's checks and their ids are in the energy profile's `skills_offered`.
- **24 Nov (late evening): more records now used as checks** (Rob's licence calls): Crown Estate Scotland
  `d769096b70ee72bb` (ScotWind, `Lead_App`), `2b0ba4d2646c0a50` (INTOG), `16a401bb82d4d010` (cables),
  `c026fa004eab396c` (pipelines); The Crown Estate `0db236263e88622b` (wind cable agreements, `Name_Prop`),
  `b19662f3493ef9a3` (Round 5 PDAs), `d562171a3698a42b` (gas storage pipelines); and the contamination records of
  your hand-back (EA landfill, closed mining waste, council records, NI land use, SEPA, DAERA incidents, radon, the
  US EPA ten). Please keep these ids stable. NRW's landfill and permits are held back on licence (Rob to decide).
  For elevation, Tobler reads ArcGIS `getSamples` only; Scotland's lidar (cloud GeoTIFFs on AWS), Geoscience
  Australia's 5 m DEM (map service) and AHN (WCS) would need value services Tobler can sample: worth a note in the
  contract if the atlas finds image services for them.
- **24 Nov (evening): the coverage drive** (Rob: "as complete as possible"; audit in the project,
  `claude/coverage-audit-2026-11-24.md`). Tobler now uses these records as checks: `ec38ddbef814026b` (coal high risk
  area), `6c3e0babf56f294e` and `5d4037034edc4d37` (source protection zones, class fields `number` and `NUMBER`),
  `0b6ff37a18b1aab2` (GEM active faults, `name`, `slip_type`), `a38e968b2ce8d36a` (EMODnet offshore installations),
  `f70f5adfc354d387` (EMODnet wind farm polygons), `4e485998501cde5f` and `4d4f3f1290943689` (Crown Estate Scotland and
  The Crown Estate wind leases, `Property_Description`, `Name_Prop`), `6f36ead7970b8386` (EMODnet UK telecom cables),
  `33835b94806a7d64` (Native Land Digital, `Name`). Please keep them stable, and tell us the name fields for the three
  EMODnet layers. Asks, most useful first:
  1. **UK infrastructure, national and open:** electricity transmission lines and substations (National Grid ET,
     SPEN, SSEN Transmission; NESO if published), NSTA offshore pipelines and surface infrastructure (the wells record
     is a map service only), UK power cables at sea (interconnectors and wind export cables: EMODnet holds other
     countries' power cables, not the UK's).
  2. **UK hazards and air:** BGS landslides, historical and instrumental earthquakes as features (OGC API Features or
     WFS; the atlas has them as WMS only); England's coastal erosion (NCERM 2024); a national AQMA layer (Defra UK-AIR;
     the atlas has council copies only); England and Wales peat maps.
  3. **Elevation as value services** (Tobler reads ArcGIS image services with `getSamples`, and could read WCS):
     England's LIDAR Composite DTM 1 m (Environment Agency, OGL), EMODnet Bathymetry DTM (~115 m, to LAT), USGS 3DEP,
     AHN (NL), Geoscience Australia's 5 m lidar DEM and Australian bathymetry. Rob's go is still needed for these.
  4. **National packs for the other focus markets**, curated like the UK pack (fixed ids, named fields, licence
     verbatim, `coverage`): **US** (FEMA NFHL flood zones, PAD-US, NWI wetlands, USFWS critical habitat onshore, NPS
     National Register of Historic Places, Census AIANNH tribal lands, EPA nonattainment areas, HIFLD transmission lines
     and substations, USFS wildfire hazard potential); **Netherlands** (Rijksmonumenten, flood risk, BRO soil,
     Natura 2000 from the national publisher); **Australia** (CAPAD, EPBC matters of national environmental
     significance, native title determinations (NNTT), national and state heritage lists). The US wave holds mostly
     county copies with licences not stated, so national records are what's needed.
- **24 Nov: small corrections from the first live UK screens** (Linlithgow). (1) Historic Environment Scotland's World
  Heritage Sites record (`0d622d81aa3431a4`) **does hold buffer zones** ("Antonine Wall World Heritage Site Buffer
  Zone"); the contract note says it doesn't. Please correct the note, and say whether the other nations' WHS records do
  too, and in which field (Tobler now splits them by name: "buffer zone" in the name). (2) Tobler's checks now ask
  `fetch_features` for up to 500 features within each check's own reach; please say in the contract if any curated
  UK record can't return 500 (HES can't page: does it return 500 in one go?). (3) For the coming ground and pollution
  pack, see the reply (`research/contamination-tobler-reply.md` in tobler-skills; was a project doc): fixed ids, named fields, licence,
  data date, and a `coverage` of national or partial on each record.
- **23 Nov: the UK pack, broadened beyond nature sites.** Adds to the 22 Nov request. Published decisions on UK
  wind, solar and battery sites were decided mostly by landscape, heritage, peat and farmland quality, not by
  protected nature sites, and Tobler has no checks for these yet. Asks: trusted records that return features
  (`fetch_features` with a bbox), licence and attribution verbatim, for: (1) **landscape:** National Parks, National
  Landscapes (AONBs), National Scenic Areas, Wild Land Areas, Dark Sky Parks, and regional or local landscape
  designations where councils publish them; (2) **heritage:** scheduled monuments, listed buildings, World Heritage
  Sites, registered parks and gardens, HES Inventory of Gardens and Designed Landscapes, Inventory of Historic
  Battlefields (and the Cadw and HED equivalents); (3) **NatureScot Carbon and Peatland 2016 map**; (4)
  **Agricultural Land Classification** (England provisional and post-1988; Scotland's Land Capability for
  Agriculture); (5) **flood zones** (EA Flood Map for Planning, SEPA flood maps); (6) **Natural England SSSI Impact
  Risk Zones** (OGL; `services.arcgis.com/JJzESW51TqeY9uat/.../SSSI_Impact_Risk_Zones_England/FeatureServer/0`) and
  please find and document how the 13-digit `irzcode` in its `IRZURL` field decodes into development categories.
  Tobler will turn each into a check (topic, layers per region, reach per scale).

- **22 Nov: UK protected sites as must-check layers, and three faults from a Dogger Bank screen.** Tobler's first
  audience is now environmental consultants (Rob, 22 Nov), and a screen of a 100 km² offshore wind site north of
  R4 Project 1 (Dogger Bank South West) found no protected areas at all, though Dogger Bank is a designated SAC.
  The EEA's Natura 2000 layers returned no features for UK waters (believed: UK sites dropped out after Brexit; please
  confirm), WDPA is off for licence reasons, and Natural England/JNCC Marine Conservation Zones returned nothing there.
  Asks: (1) **UK protected sites as trusted records that return features**, licence and attribution verbatim (all
  believed OGL): JNCC offshore SACs, SPAs and MCZs (and the inshore sets from Natural England, NatureScot, NRW and
  DAERA): SAC, SPA, Ramsar, SSSI/ASSI, MPA (Scotland), NCMPA, plus ancient woodland and priority habitats in England.
  Tobler will add them to its must-check baseline for UK sites, so they need to be reliable and quick
  (`fetch_features` with a bbox, no paging problems). (2) **"offshore platform" picks seismic layers:**
  `find_features_near` with type "offshore platform" near 54.75 N, 1.47 E asked NSTA seismic line and licensing-round
  prospect layers (97 "found"); check the concept tags on NSTA seismic and prospect layers. (3) **Named search by
  country missed The Crown Estate:** `find_place` for "R4 Project 1 Dogger Bank South West", kind "wind farm or lease",
  area "United Kingdom" asked 40 layers and missed Wind Site Agreements (England, Wales & NI); the same search over
  the map view found it. The layer picker by country should rank the national lease registers (Crown Estate, Crown
  Estate Scotland) first for wind. (4) **EMODnet Seabed Habitats WFS timeouts:** `fetch_features` on Collated EUNIS
  Habitat point data, Collated Habitat point data (all classifications) and Habitat point data bounding boxes each
  timed out after about 52 s for a 50 km box round the same site. A faster failure (or a smaller page) would help;
  worth a note in `mcp-check`.

- **20 Nov (evening): finding a project's own outline.** Tobler screened the Cnoc Buidhe Wind Energy Hub (Kintyre,
  ECU00004767) against a stand-in circle because no outline was found; it now calls such a shape a search area and
  says so (see `docs/site-vs-search-area.md`), but screening needs the project's own outline. Asks: (1) named search
  by kind should reach NatureScot's Onshore Wind Farm Proposals (`renewables:windfarm`; ArcGIS item
  f8655816b2154565a56f157aa843cfb4): `find_place` with kind "wind farm or lease" in Kintyre asked 39 layers and found
  nothing, though the same layer came back from the feature search near the site (24 records within 20 km); record
  its name field (`NAME`) and status field (`STATUS`: Scoping, Application, Approved, Installed). (2) The data's own
  date per record (revision or last updated), apart from when the atlas checked the service: that layer's revision is
  20 Sept 2024, so it misses schemes submitted since, including Cnoc Buidhe (2025); Tobler should be able to say "this
  layer predates applications after Sept 2024" rather than "not found". (3) Any published GIS layer of current
  application boundaries: Section 36 and planning applications in Scotland (Energy Consents Unit, Scottish Government
  spatial data, council portals such as Argyll and Bute's), England's Planning Data platform and NSIP boundaries,
  Wales's DNS; licence first. (4) Name fields for project layers generally (the queued name index): wind, solar,
  mines, licence blocks, where a project's own outline lives; Tobler will use them to catch a project matching
  itself in a screen. Nothing waits on this.

- **20 Nov: a higher-resolution land elevation model (Rob is asking).** Tobler's land elevation today is ETOPO 2022 at
  15 arc-seconds (about 460 m) through NOAA's DEM Global Mosaic: fine for altitude and "low-lying", too coarse for slope
  (area discounting) or flood work. What Tobler needs is a service that returns **values**, not pictures (the `sample`
  capability in the request below): Copernicus GLO-30 (open, commercial use with attribution) or national lidar, as an
  ImageServer with identify/getSamples, a WCS, or Cloud-Optimised GeoTIFFs a browser can read (CORS). Note: the
  Copernicus GLO-30 COGs on AWS (`copernicus-dem-30m.s3.amazonaws.com`) send no CORS header (checked 20 Nov), so Tobler
  would read them through its Worker; a record saying so is still useful.

- **19 Nov (evening): water depth and AIS traffic as values, GEBCO first.** Rob asked for water depth (what's possible
  and what it costs changes with depth) and shipping lanes from historic AIS in offshore screens. What the atlas holds,
  checked from Tobler on 19 Nov: GEBCO only as WMS pictures (`5a361dd45cf15884`, `ed24a2a84f7c4236`, the GEBCO_2020
  copies; GetFeatureInfo on wms.gebco.net returns a service exception) and as Esri ImageServers with vertical
  exaggeration (`fc84255ab64d3aba`, `8cf2d150b94d0e0f`…); EMODnet Bathymetry mean depth 2022 (`ce9289d1701224ed`)
  as WMS with feature-info but **licence "not stated"**; EMODnet vessel density (`870fd6f7e0661d13` and per-type
  layers, CC-BY 4.0) in EU waters; nothing global for AIS density. NOAA NCEI's DEM Global Mosaic ImageServer
  (`gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer`) returns depth values anywhere
  but isn't in the atlas. Asks: (1) a GEBCO record that returns depth **values** (its grid through a WCS or an
  un-exaggerated ImageServer), terms and attribution verbatim; add NOAA's DEM Global Mosaic too; (2) tag
  value-returning rasters with a capability such as `sample` (ImageServer identify/getSamples, WCS, WMS whose
  feature-info returns numbers), concept `bathymetry`, and leave it off picture-only and exaggerated services;
  (3) check EMODnet Bathymetry's licence (CC BY 4.0, as EMODnet publishes it) and record the attribution line;
  (4) a global AIS density layer if an openly licensed one exists (World Bank/IMF Global Shipping Traffic Density),
  licence checked. Note new fields in `docs/mcp-tools.md` before shipping. **Meanwhile** Tobler reads depth from
  NOAA's mosaic and traffic from EMODnet directly (`catalogue/trusted.json` "values", `js/seavalues.js`) and will
  switch to atlas records once they exist. Sent to Rob as a prompt for the atlas chat, 19 Nov.

- **18 Nov (evening): Global Energy Monitor oil and gas tracker fails intermittently.** `fetch_features` on "Global Oil
  and Gas Extraction Tracker (fields: extraction areas, development and discoveries)" (GEM) answered well at 17:20
  (3 Bonga fields near 4.5 N, 4.6 E) but failed twice at 17:35 with "geojson: tile 0_0 unreadable", in a named search
  over Nigeria's waters (bbox [0.2, 1.8, 17.2, 16.4], text "Bonga"). Tobler now asks trackers in its first batch for
  fields, plants, mines and wind, so this layer matters for place finding everywhere. Ask: find why the tile is
  unreadable (size, a partial write, a cache), and include GEM layers in `mcp-check`.

- **18 Nov (early): re-test of the 17 Nov fixes from Tobler, and two new faults.** Done and working from Tobler
  (atlas probe and a replayed Rosebank conversation, 03:38 UTC): `fetch_features` answers again (NatureScot
  protected areas, SEPA river flooding, NOAA EFH); UKHO worldwide wrecks through EMODnet finds 2 wrecks within 10 km
  of Rosebank (Troldfos, Bourbon Dolphin), CC-BY 4.0; NSTA "pipeline linear (WGS84)" now returns Rosebank's live
  flowlines, and the "– removed" twins come back empty as they should. **Still failing, new asks:**
  (1) **ArcGIS MapServers that don't support pagination.** `fetch_features` on Historic Environment Scotland
  Scheduled Monuments (`25ffbbeec3836e1a`) fails with "WFS offers GML only; arcgis-mapserver: Pagination is not
  supported", and on Hutton land capability (`bd18c4d31d168bf4`) with "Pagination is not supported". Both near
  Linlithgow (-3.60, 55.977, 10 km). Ask: when a layer says `supportsPagination: false`, query without
  `resultOffset`/`resultRecordCount` (one page, capped by `maxRecordCount`), and fall back to GML for WFS that offer
  nothing else if that's cheap. Scheduled monuments matter for every Scottish screen.
  (2) **Wrecks tagged as seabed habitat.** `d266bb32a493da90` (worldwide wrecks) has concepts `["seabed-habitat"]`,
  so a search by concept files wrecks under biodiversity. Ask: tag wreck layers `heritage-site` (and keep
  seabed-habitat only if there's a reason). Minor.
  (3) Once, in the replay, `fetch_features` on EMODnet Heritage Ship Wrecks (`ee41a8d58f1fe201`) failed instantly with
  "fetch failed" while the UKHO call beside it worked; the probe a minute earlier got a clean empty answer. Probably
  transient; worth a look if it recurs in `mcp-check`.

- **17 Nov (night): EMODnet as feature services, with their licences.** All 169 EMODnet Human Activities records in
  the atlas are WMS only (picture services) with "licence not stated" (find_datasets "EMODnet" around Shetland). EMODnet
  publishes the same layers as WFS at `https://ows.emodnet-humanactivities.eu/wfs?`, and its GeoNetwork records give
  the licence: e.g. "EMODnet Human Activities, Cultural Heritage, Ship wrecks"
  (https://emodnet.ec.europa.eu/geonetwork/srv/api/records/e965088b-a265-4517-84df-c49b156af8a7): CC-BY 4.0, no
  limitations on public access, WFS layer `emodnet:heritageshipwrecks`. Rob found it after Tobler reported wrecks
  as unfetchable at Rosebank. Asks: (1) harvest the EMODnet WFS endpoints (Human Activities first; then the other
  EMODnet portals) so wrecks, pipelines, installations, wind farms, military areas, dumped munitions and fishing
  effort can be fetched; (2) take licences from the GeoNetwork (ISO) metadata where the service doesn't state one;
  (3) more generally, when a WMS layer has a WFS sibling on the same server, prefer the WFS record.
- **17 Nov (night): a mislabelled NSTA layer.** Atlas record `bdb5d0a70436343e`, titled "UKCS offshore infrastructure
  pipeline linear (WGS84)", points at NSTA's `UKCS_offshore_infrastructure_pipeline_linear_removed_(WGS84)` service:
  *removed* pipelines. It returns nothing at Rosebank, while `29a134d61746d7dc` (the ED50 layer) returns Rosebank's
  live flowlines. Tobler's analyst chose the WGS84 one (sensibly) and reported "no pipelines". Asks: keep words like
  "removed", "decommissioned", "proposed", "historic" in titles when they're in the service name; and check whether
  other NSTA "(WGS84)" records point at "removed" services.
- **17 Nov (late evening), URGENT: `fetch_features` says "No dataset with id …" for ids that `find_datasets`
  and `get_dataset` return.** Seen from GitHub Actions at about 20:30 UTC: `get_dataset {"id":"4611b4343153c1b9"}`
  (NatureScot, 30 x 30 Protected Areas) answers, but `fetch_features` with the same id and a bbox near Linlithgow
  fails with "No dataset with id 4611b4343153c1b9". Same for SEPA river flooding (ce6e59e44174bf68), Historic
  Environment Scotland Scheduled Monuments (25ffbbeec3836e1a), Hutton land capability (bd18c4d31d168bf4) and others.
  Earlier the same evening `fetch_features` worked for NOAA layers (9383353f552e9482). Reading `worker/src/index.js`,
  `fetchFeatures` looks the id up in the published shards (`DATA_BASE` + `d/<first two chars>.json`) while
  `find_datasets` and `get_dataset` read D1, so a rebuild that's in D1 but not yet in the shards (or the other way
  round) would do this. **Likely cause, found later:** atlas commit `daf3023` (20:10 UTC, "Viewer: gzipped detail
  shards keyed by 3 characters (dz/)") changed the published detail files; `details()` in the MCP server still reads
  `d/<2 chars>.json`. A NOAA layer that fetched fine at 19:40 (9383353f552e9482) fails the same way since. This breaks
  the contract in `docs/mcp-tools.md` (`fetch_features`), so it blocks Tobler's feature searches, named searches and
  screening. Asks: (1) make the two agree (or have `fetch_features` fall back to D1); (2) note in
  `docs/mcp-tools.md` that ids from `find_datasets` are always fetchable. Tobler reports these as "not checked", so
  nothing is wrong on screen, but most screens come back mostly not checked until it's fixed.
- **17 Nov (late evening): NASA FIRMS and other trusted global services.** Tobler now calls NASA FIRMS (VIIRS and
  MODIS thermal hotspots, open under NASA's data policy, free MAP_KEY) through its own Worker, because the atlas holds
  only Esri's copy (Esri Master License Agreement) and a regional Alaska service. Longer term it would be better in
  the atlas: (1) catalogue key-gated services like FIRMS, with the key held server-side; (2) a "trusted global
  service" tier for publishers such as NASA, ESA/Copernicus, NOAA, USGS, UNEP-WCMC, GEBCO, EMODnet, FAO, so agents
  can ask for them first; (3) prefer a publisher's own service over an Esri Living Atlas copy (e.g. NOAA's own
  Essential Fish Habitat services, if they exist, over Esri's copies), and record the Esri Master License Agreement
  as its own licence class, since Tobler leaves those out unless the person holds an Esri licence.
- **17 Nov (evening): catalogue text search that copes with world-wide searches.** Tobler is adding an open
  "find data" tool for its analyst, built on `find_datasets` with `text` (e.g. "VIIRS", "thermal", "essential fish
  habitat") and an area that can be large (an ocean, a country, sometimes the world). In a test from GitHub Actions,
  3 of 7 world-wide text searches failed with "D1_ERROR: D1 DB is overloaded. Too many resources consumed within a
  10 second window" (VIIRS, fire and thermal worked; hotspot, MODIS and a plain Gulf of Mexico bbox search failed,
  run one after another). Asks: (1) text search that holds up for world-wide and large areas; (2) results ranked so
  the authoritative copy comes first and duplicates are folded (Esri and an Ontario portal both list "Wildfire
  Response Points"); (3) if useful, say in `docs/mcp-tools.md` what `text` matches (title and publisher today) and
  any limits Tobler should respect.
- **17 Nov (evening), unparked by Rob: a name index.** A nightly harvest of feature names and outlines from
  named-feature layers (licence blocks, fields, protected areas, wind leases, marine sanctuaries) into the atlas
  database, so a named search is one query instead of asking up to 40 live services. Wanted for speed: Tobler is now
  a screening tool and named lookups ("block GC 807", "Flower Garden Banks") should be quick. Needs a licence check
  first: it copies names and outlines rather than pointing at the services. Rob's call on the licence question.

## 25 Nov 2026: take over the hosted OpenStreetMap copy (agreed by Rob, 25 Nov)
- **What:** a weekly copy of the OpenStreetMap kinds Tobler's checks use, per market (uk first; nl, au, us next),
  as FlatGeobuf (with index) and GeoParquet per Geofabrik extract and group, plus a manifest per market. Built today
  by Tobler's `.github/workflows/osm-extracts.yml` and `scripts/osm-extract/`; design, sizes and costs in the project
  doc `claude/osm-copy-design.md`.
- **Ask:** host it in a new public bucket `atlas-data` (not `atlas-backup`), move the build into the atlas repo,
  add an atlas record per market copy (publisher OpenStreetMap contributors, ODbL 1.0, `data_date`, coverage
  outline, URL), and put the manifest format and file layout in `docs/mcp-tools.md` as part of the contract.
- **Tobler keeps:** `catalogue/osm-snapshot.json` (the kinds and tags, tested against `OSM_KINDS`), the reader
  `js/osmsnapshot.js` and the Overpass fallback. New kinds come as requests here.
- **Until then:** Tobler's workflow uploads the UK copy to `atlas-data` itself, so nothing waits on the move.
- **Live since 25 Nov midday** at `https://data.asktobler.com/osm/uk.json` (49 of 50 UK extracts; West Yorkshire
  missing until the next build). Tobler's page reads it (`CONFIG.osmSnapshotBase`). Once the atlas's build has
  published a release there, Tobler retires its own workflow.
- **25 Nov evening: Tobler's workflow is retired** (Rob), so it can't write to the bucket alongside the atlas's builds.
  The live `uk.json` is still Tobler's (built 25 Nov 12:05 UTC, 49 of 50 extracts, West Yorkshire missing); the next
  refresh is the atlas's. `scripts/osm-extract/` stays in Tobler's repo for reference only; nothing runs it.
- **Learned on the first live builds, worth keeping in the moved workflow:**
  - Upload through R2's S3 API (AWS CLI, multipart): `wrangler r2 object put` stops at 300 MiB and the largest
    buildings files are bigger. `scripts/osm-extract/r2-s3-env.sh` derives the S3 keys from the Cloudflare token.
  - Geofabrik refused a third of the downloads (HTTP 000) on the day's second and third full UK builds; one full build
    a week is fine. Retry with pauses.
  - `publish.py --previous`: an extract a run couldn't build keeps its entry from the live manifest if under 14 days
    old (listed as `carried`), so the outline doesn't shrink for one bad download. Each region has its own
    `data_as_of`; please keep that in the contract.
  - Keep the manifest small: it's 436 kB for the UK, read on a site's first lookup. A coarser outline, or the outline
    in its own file, would help phones.

## 28 Nov 2026: England's SAC layer moved from layer 0 to layer 1 (Rob's Wirral run)
- **Seen:** `bio.sac` for England (atlas id `a9cad137cd6e2466`, Natural England) came back "not checked" with HTTP 400 in a
  live run on the Wirral, 28 Nov 14:36. SPA from the same publisher worked.
- **Cause, checked from here:** `services.arcgis.com/JJzESW51TqeY9uat/arcgis/rest/services/Special_Areas_of_Conservation_England/FeatureServer/0`
  answers "The requested layer (layerId: 0) was not found." The service now holds one layer, **id 1** ("Special Areas of
  Conservation (England) © Natural England"), with the same fields (`SAC_NAME`, `SAC_CODE`), and a query on layer 1
  round the Wirral works.
- **Ask:** point the record at layer 1 (or follow a service's only layer when the recorded one is gone), and have the
  health check flag a layer id that's gone, since a must check now reads "not checked" for every English site.
- **Tobler side:** nothing to change; the check keeps its atlas id. `fetch_features` to check after the fix.
