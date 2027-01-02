# Where things are: a code map

*Moved here on 21 Dec 2026 from `claude/plan-detail-2026-12-07.md` ("Where things are", last edited 18 Dec) when that
doc was retired in the docs diet (H24); text unchanged apart from pointers. Rules are in `CLAUDE.md`; the page's
parts are in `docs/page-map.md`; accounts and privacy in `docs/accounts-and-privacy.md`. When code moves, change it
here.*

- **Live:** asktobler.com (tobler-web; `noindex`), mcp.asktobler.com/mcp (tobler-mcp), tobler-api (model pinned in
  `worker/wrangler.toml`). Help: /help/mcp, /help/flags, /help/checks, /help/method, /help/geodesy.
- **Releases:** see `docs/releasing.md`. Every run says which version made it (`js/release.js`); the page picks its
  API by host (`js/config.js` `apiFor`). Nightly: `release-watch.yml`, `browser-nightly.yml`.
- **The current site and safe removal (24 Dec):** `js/currentsite.js` (which site after a turn, or after one goes; `siteAfterReply`, 25 Dec, for a turn that called no tool, reading figures with `areasIn` in `js/units.js`), `currentSite` and `offerUndo` in
  `js/ws/places.js`, `followTurn` and `showRemoveCard` in `js/ws/chat.js`, the hold in `js/placetools.js` (`remove_place`), `restorePlace` in
  `web/accounts/erase.mjs`. Checked by `browser-flow`; the eval is `scripts/followups.mjs`.
- **Every call that reaches the model goes through one sender (31 Dec):** `js/askclaude.js` (address, own key, time limit, one retry of a dropped connection, refusals in words), used by `js/claude.js` (the analyst) `js/docread.js` (a document)
  and `js/figurecopy.js` (a figure's picture). A caller brings what it asks, what the answer means, and its own words where they differ. Test: `test/askclaude.test.mjs`.
- **A site from a map figure (V1; marked "Trial"; `figureTrial` in `js/config.js` turns it off):** the ways in `js/ws/figureentry.js`, the panel
  `js/ws/figurepanel.js` (loaded when first opened), a longer PDF's pages to choose from `js/ws/figurepages.js` (test: `scripts/browser-figure-pages.mjs`), the joining up `js/figuresite.js` (the figure to the ground, `figureOnGround`; what a reading offers
  and its doubts, `offerOf`; whether a placing is offered, and what to check, `figureOnGround` and `whatToCheck`; the outline to the ground; two scales that disagree; the site and what it says of itself), the figure redrawn for the map `js/figurepicture.js`. The outline: `js/figuretrace.js` (off the picture, from one click), `js/figurevectors.js` (a PDF's own lines), `js/strokes.js` (yes/no picture
  arithmetic, OpenCV's to the pixel), `js/planeshapes.js` (plane geometry on the page). Held to the Python in `tobler-skills` `eval/figures/runner/tracer.py`:
  a rule changes there first. Tests: `test/figuretrace.test.mjs`, `scripts/browser-figure.mjs` (worked by `scripts/figure-panel.mjs`).
- **Copying what's printed on a figure (V1, 31 Dec; `FIGURE_COPY` in `js/config.js`, the preview only):** `js/figurecopy.js` makes the one picture, sends it, reads each field and checks it (the bar against the scale, a PDF's own
  text through `pageText` in `js/figureplace.js`, names against each other), and has the words under each field. Two bare numbers wait for the country (`COUNTRIES`, `readIn`: the person is asked when the figure is added), are read through the registry, and must land in it. The method is the private skill `figure-copying`; the Worker's route is `/v1/figure`. Tests: `test/figurecopy.test.mjs`, and
  every stored reply of both trials, privately: `tobler-skills` `eval/figures/runner/copy_reader.py`. After a change to any check, run that too.
- **Placing a map figure (V1), under it:** `js/figureplace.js` (the page's side: pdf.js draws the page, starts the
  worker, takes a printed grid to WGS 84, settles the answer), `js/figureworker.js`, `js/figurefit.js` (the fit, in order; a site plan in doubt is tried again without its buildings), `js/figureread.js`
  (tilt, frame, scale bar, printed grid), `js/figurematch.js` (the search and the refits), `js/figureground.js` (OpenStreetMap's lines, from
  the pinned copy through `js/osmsnapshot.js`), `js/figurerule.js` (accept or refuse: fixed; `judged` always asks about a second try), `js/pixels.js` (picture arithmetic),
  `js/figurefast.js` with `js/figuresearch.wasm` (the heavy part, our own C: `scripts/wasm/`; how to build it: `docs/running.md`). Tests:
  `test/figurefit.test.mjs`, `test/figurefast.test.mjs`. `figure-time.html` (`js/figuretimepage.js`) times a made-up figure on a phone. Real figures are private: `tobler-skills` `eval/figures/runner/run.py --fit=js` or `--fit=chrome`
  (`scripts/figure-chrome.mjs`).
- **The map sheets as georeferenced PDFs, in the data pack (22 Dec):** `js/sheetpdf.js` (the numbers, the PDF, the sheet as a
  picture), on `ownGeographic` in `js/presentation.js` (a grid position on the grid's own datum). One PDF a
  sheet, named by its map, made by `js/mapfiles.js` when the pack is (`savePack` in `js/runbar.js`; not on a phone).
  Checked by `test/sheetpdf.test.mjs` (against pyproj's values), `scripts/browser-sheet.mjs` (the saved file read
  back by GDAL where the machine has it) and `scripts/geopdf-check.py` (every grid, GDAL and pyproj).
- **Accounts (design `claude/place-model-design-2026-12-17.md` §9–12):** schema `web/accounts/schema.sql`
  (limits on `users`), `can()` in `web/accounts/can.mjs`, sign-in in `web/accounts/auth.mjs` via tobler-web `/auth/*`;
  page side `js/ws/account.js` (the header's Sign in and its box `#signin`; who's signed in, sign out, move in and delete in Settings → Account; all shown only where `/auth/me` says available). D1 `tobler-accounts`
  (WEUR, `accounts-setup.yml`), `MAILER` (Email Service, sender `sign-in@asktobler.com`) and `AUTH_LIMIT`. Tests
  `test/accounts.test.mjs`, `test/auth.test.mjs`, `scripts/browser-signin.mjs`.
  **MCP keys** in D1 (`whichKey` in `mcp/desk.mjs`; tobler-mcp binds `ACCOUNTS`; add, revoke, attach by
  `accounts-setup.yml` parts `key-*`, SQL from `scripts/keys-d1.mjs`); counts per account in mcp's `Ledger`.
  tobler-web's `API` binding → tobler-api's `Accounts` entrypoint. Session logs: `js/sharelog.js` (page) → tobler-web
  `/logs` where accounts are open (`web/accounts/logs.mjs`: adds the account's id, notes D1 `log_days`) or tobler-api
  `/logs` elsewhere → `LogStore` in `worker/worker.js`. Tests `test/keysd1.test.mjs`, `test/accountlogs.test.mjs`, the
  worker tests.
  **The place store (design §14):** `web/accounts/places.mjs` (D1 `places` + `body_key`, `tuples`, `desk_copies`; R2
  `tobler-places`, WEUR, no expiry, `r2-places-setup.yml`, bound as `PLACES` on tobler-web and tobler-mcp); tobler-web
  `/places`; the page signed in `js/ws/accountsync.js` + `js/accountplaces.js`, joined by `js/sitejoin.js` when it changed elsewhere; MCP `mcp/accountdesk.mjs`. Tests
  `test/placestore.test.mjs`, `mcp/test/accountdesk.test.mjs`, `browser-signin` (2c, 4).
  **The move on sign-in (design §15):** `js/browsermove.js` (what moves, the marks, id collisions, secured places),
  `offerMove` in `js/ws/accountsync.js` (the card; Settings → Account's "Move them in…"), `allProjects` and `movedOut`
  in `js/projectstore.js`; `/auth/me` returns the account's id. Tests `test/browsermove.test.mjs`, `browser-signin`
  (2d).
  **Deleting an account (design §16):** `web/accounts/deleteaccount.mjs` (`startDeletion`, `runDeletion`,
  `finishPending`; D1 `account_deletions`, `share_links`) via tobler-web `/account/*` and its daily cron (`scheduled`
  in `web/worker.js`); share links noted in `web/worker.js` `noteShareLink` and `mcp/worker.js` `noteLink`; the dialog
  `js/ws/accountdelete.js` (`forgetAccountInBrowser`). The browser's moved copies: `cleanMoved` in
  `js/browsermove.js`, run by `cleanMovedCopies` in `js/ws/accountsync.js`; `deleteProject` in `js/projectstore.js`.
  Live check: `accounts-setup.yml` parts `test-account` and `test-count`. Tests `test/accountdelete.test.mjs`,
  `test/browsermove.test.mjs`, `browser-signin` (2e, 5).
  A new D1 column goes in `accounts-setup.yml`'s d1 part as a guarded `ALTER TABLE` (CREATE IF NOT EXISTS won't add
  it).
- **The tabs (design §6, §8 test 6):** which tabs a run has and which run they show, `js/tabrules.js`; the strip and
  views `js/ws/tabs.js`; the Data tab `js/ws/datatab.js` (rows from `checkTableRows` and `sourceTableRows` in
  `js/datapack.js`; download `savePack` in `js/runbar.js`; a project's sites alone `js/sitespack.js`; both saved by `js/savezip.js`); `canBrief` in `js/briefable.js`. The Report tab is
  `report.html?embed=1` (`html.embed` in `css/report.css`), reading the whole record from `window.__toblerRunFor`. A
  run's pages by place: `pageRef`, `fromWorkspace`, `fromBrowser`, `fromAccount` in `js/runsource.js`; `askForMap` by
  place in `js/runnav.js`, answered by `answerViews` and `?place=` in `js/ws/projects.js`. Signed in, the account
  opens in one request: `openLines` in `web/accounts/places.mjs` (`GET /places?open=1`), read by `api.open()` /
  `readLines` in `js/accountplaces.js`. Tests `scripts/browser-tabs.mjs` (with `scripts/report-tab.mjs`, which other
  checks use to read the Report tab), `test/placestore.test.mjs`, `test/runnav.test.mjs`, `browser-signin`.
- **Invariant 15:** kept records (`js/kept.js`, `keep-records.yml`); Tobler's own reader (`js/publisherread.js`,
  `catalogue/readers.json`); pinned hosted copies and OSM releases (`js/pins.js`, `catalogue/pins.json`,
  `pin-refresh.yml`, `shadow-pins.yml`); the voice in the `tobler-assets` bucket. More in
  `docs/atlas-finds-tobler-keeps.md`.
- **Repos:** `pushpingeo/tobler` (public); `pushpingeo/tobler-skills` (private: skills, prompts, the gate, the
  grounding check, `research/`). Read only: `ai-living-world-atlas`, `asktobler-lab`, `tobler-video`, `tobler-logs`.
- **Deploys:** tobler-web and tobler-mcp on relevant pushes to main (to the preview); tobler-api by
  `worker-deploy.yml`. A `tobler-skills` change reaches MCP only by dispatching `mcp-deploy.yml`.
- **The owners:** queries `js/query.js` (completeness), `js/datatools.js` `get_data` (limits, close-in); entities
  `js/identity.js` (`groupEntities`), `js/joins.js` (`entityGroups`), `js/lines.js`; statements `js/statement.js`
  (`statementOf`, `line`, `pageOneOf`, `cellsOf`, `whyOf`, `analystLine`); relations `js/relation.js`
  (`entityRelation`, `isOnSite`, `meetsSite`); reach `js/reach.js` (`withinReach`). Tests: `test/identity.test.mjs`,
  `test/joins.test.mjs`, `test/query.test.mjs`, `test/statement.test.mjs`, `test/onsite.test.mjs`, and the invariant
  tests in `test/invariants.test.mjs`. Designs: `claude/query-design.md`, `claude/entity-design.md`,
  `claude/statement-design.md`.
- **The run:** the six stages in `js/ntrrun.js`; ids, tracing, re-assess and `createScreening` in `js/run/`; what
  differs between a screen, a study and the developable area in `js/workflows/`; the run object's fields in
  `docs/run-object.md`. Golden records: `test/golden.test.mjs`.
- **Configuration:** `catalogue/config/` is the source (`docs/configuration.md`); `js/countryconfig.js` in
  `loadCore`; practice by `js/reach.js` `resolveReaches`; tests `test/countryconfig.test.mjs`,
  `test/practice.test.mjs`. `nl.json` and `au.json` are drafted by `scripts/draft-country-config.mjs` from
  `scripts/draft-config/` (`map.json` by hand); `--check` in `npm test`. A layer in `map.json` can carry `kind`,
  `filter`, `classes`, `dense`, `in` or `not_in`, `policy`. Outlines `data/ref/nl-areas.json`, `au-areas.json`
  (`build-region-areas.yml`), merged by `js/ukareas.js` `regionsNear`. Layer filters: `js/layerfilter.js`. The
  read-only view: `help/checks.html` from `js/configview.js`.
- **The OSM copy in runs:** `RUN_COPY_WAIT_MS` (45 s) in `js/ntrrun.js`; `copyFailed` from `js/osmchecks.js`; the
  pinned release in `catalogue/pins.json`; live check `osm-timing.yml`.
- **The MCP desk:** one Durable Object per key (`mcp/worker.js`, `mcp/desk.mjs`), places in R2; a key keeps its newest
  50 sites; the draw map lists them as "my other sites", aged out. Daily counts are in the day's `Ledger`, per
  account. A key on an account: its sites are the account's (`mcp/accountdesk.mjs`), the newest 50 on the desk, never
  aged out; candidates and counters stay on the key's own desk.
- **Last checks:** each push's tests are in `docs/decisions.md`.
