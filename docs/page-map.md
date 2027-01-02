# The page: where its parts are

*Moved out of `CLAUDE.md` on 21 Dec 2026 (the docs diet, H24), text unchanged unless marked. `CLAUDE.md` keeps the rule; this file keeps how it's built and run. When the build changes, change it here.*

The rules for the page (`js/ws/`, `W`, the map engine behind `ws/map.js`, nothing running on import) stay in `CLAUDE.md`. This is the map of what does what.

- **The tabs beside the map** (the shell, step 1; 18 Dec): Map | Report | Briefing | Data | Figures | Answers, each shown once it
  has something. Which tabs a run has, and which run they show (the one on the map, and only while its site is the one
  in focus: a new site leaves only Map; choosing a screen's card brings its site and tabs back; Rob, 18 Dec ~16:13), is `js/tabrules.js`; `ws/tabs.js`
  draws them; the Data tab is `ws/datatab.js`, from the data pack's own rows (`checkTableRows`, `sourceTableRows`). The
  Report tab is `report.html?embed=1`, which asks the workspace for the whole record (`window.__toblerRunFor`); a run's
  pages are found by its place (`?place=`, `js/runsource.js`: the workspace, this browser's projects, then the account
  once `/auth/me` says signed in), older `?p=` links still work. Figures is `series.html?embed=1` the same way (19 Dec, U8), and Share beside the strip copies the open tab's link (U9). The Briefing tab is `video.html?embed=1` the same way (18 Dec ~16:30; was a new browser
  tab), paused when the tab is left. On a phone (`onPhone`, `ws/device.js`) the page in a tab is let go when the tab is left, and drawn again on coming back; on a desktop it stays. The workspace is cross-origin isolated with `credentialless` (`web/_headers`) so
  the voice inside it gets threads (Safari ignores it: one thread, as always there). **The page opens only the working set** (19 Dec; `js/workingset.js` the rules,
  `ws/workingset.js` the list, Put away, Open, the nudge above three and the analyst's "also kept" line; the site header in
  the panel is `js/sitetree.js`, one button that opens the library drawer (20 Dec; its "On the map" view switches between
  open sites, from `onMapSites`, `showSite`, `showAnalysis` in `ws/runcard.js`), step 4: `ws/librarydrawer.js`
  draws, `ws/library.js` reads and acts over the account or this browser behind one adapter, `js/library.js` the rules;
  signed out a project is still one browser record and a move between two is one transaction, `moveBetween`, leaving a
  `left` mark that `mergeProject` honours): signed out, ids in `localStorage` and each site saved back to its own browser
  project by one merge (`js/projectmerge.js`, `updateProject`; a site leaves a project only when deleted on the page,
  `W.deleted`, taking its screens and leaving a `left` mark, and otherwise screens only grow). A save writes only what this page changed: each site and analysis is
  compared, in the transaction that writes, with what the page last read or wrote (`createBases`); changed in two tabs, neither is written and `ws/keptwork.js` asks
  which to save. What isn't saved when the page goes is left as a note in `localStorage` (`js/handover.js`), put in by the next load (`replayNotes`); a page being left gets
  no answers, so a read-then-write save never finishes. Signed in, `GET /places` and `GET /working-set`, then the account in one request,
  slim-first (`GET /places?open=1&slim=1&ids=…`, 18 Dec ~21:30): full records only for the
  screens the map shows (each open site's newest, and `?place=`'s), the rest as their slim copy (saved beside the full
  record in R2), held without a card (`holdRun` in `ws/runcard.js`) and fetched in full before they're shown, opened in a
  tab or re-run (`fullRun`, `guardScreening` in `ws/accountsync.js`); a slim record is never saved back.
- **On a phone, signed in, only the current site's analysis is held with its shapes** (`js/shapesaway.js`; the design is the project's `claude/one-analysis-design-2026-12-26.md`). The others keep their card and
  everything but the `geometry` of what they found. `restoreAccount` takes them off as the account's analyses arrive and `letShapesGo` after a save (`ws/accountsync.js`), only where the account holds exactly that text; `fullRun` puts them
  back, and `withShapes` holds them while something that waits is reading. `isSlim` is true of both kinds of not-whole record and `isAway` of this one. `showRunOnMap`, `highlight`, `showFeatureSet` and `flyToFinding` (`ws/map.js`) wait for them by themselves; anything else that reads a
  finding's `geometry` from an analysis that may not be on the map goes through `withShapes` (`host.wholeRun` for the tools). `browser-state` S6 fails on code that forgets.
- **An opened finding** (27 Dec, U25): `js/findingparts.js` works out what it shows from the record (its features, the checks it cites whole, how far they looked, what was cited with no answer, every source in full), with no DOM;
  `findingBody` in `ws/runcard.js` draws it. Its rows are `featureList` in `ws/map.js`, the same as the Checks list's and the key's, so the map move and the shapes-away wait have one owner. On a phone a tapped row brings a strip over
  the map (`showSteps`), in place of the popup, on the lowered sheet. `browser-finding`.
- **A new site beside an old analysis** (27 Dec, U26): `putAside` in `ws/map.js` takes the old analysis's findings off the map when a site is made by hand (`onFinish`, `host.addPlace`) or, for one made in a turn, once the turn is
  over (`followTurn`); `bringBack`, from `focusPlace`, returns them when that site is chosen, and since 1 Jan (U28) puts the other's aside when the site chosen has none. Neither touches what a search found.
  The line above the buttons is about the current site or empty (`paintChips`), and the drawing tools close when a shape is finished (`onFinish`). A site's card offers its first analysis until it has one (`paintAnalyse` in `ws/cards.js`), and
  `analysesFor` in `ws/chat.js` is the one list of what's on offer for a site, from the profile's `skills_offered`.
- **A site from a map figure** (25 Dec; a trial on the preview): `ws/figureentry.js` listens for a dropped or pasted picture, shows the tray's button, and takes a PDF
  of a page or two with no map Tobler can read (a longer one is offered, and opens on small pictures of its pages, `ws/figurepages.js`); `openSiteFile` asks it first. `ws/figurepanel.js` sits where the file picker does (`.filepick`), and only one
  of the two is ever open. It holds the figure in its own `S`, never in `W`. Two steps: the figure is placed and drawn see-through (`showFigurePicture` in `ws/map.js`, redrawn for
  Web Mercator by `js/figurepicture.js`); then `takeClicks` gives the panel the map's clicks, to read the line there, or `W.drawnOver` says what a shape drawn by hand was drawn
  over (`onFinish` in `ws/places.js`). The outline uses the site file's shapes on the map until it's made a site by `host.addPlace`. Closing the panel lets the figure go.
- **Use my location** (2 Jan 2027, U29): `ws/locate.js`, a tray button on touch screens; `js/devicelocation.js` keeps the best of the phone's answers and writes the site's origin (`method: "device"`, `device.accuracy_m`), which
  `siteAccuracy` and the session log read. A rough answer's circle uses the site file's shapes on the map. `browser-locate`.
- **How a part learns that something changed, and when the page saves** (H30, 21 Dec; the review is the project's
  `claude/state-review-2026-12-21.md`). `W` is still the only holder of state. `ws/state.js` has `setFocus(name)`
  and `setShownRun(key)`, the only places `W.focusName` and `W.shownRun` are assigned, and `changed(topic)`, which
  queues one `repaint()` for the end of the current task (a microtask). Whoever changes what the page shows or keeps
  (a site made, renamed, deleted or closed; a run arriving, re-assessed or gone out of date; a layer taken off a
  site; the profile; the units; the working set) says so with `changed`, and doesn't paint or save.
  - **The repaint's seven steps, in order** (`PAINT_ORDER`), each registered by its part's init function with
    `onRepaint`: `set` (the working set's order follows the page: `reconcile` in `ws/workingset.js`), then the five
    paints, `chips` (`paintChips`), `cards` (`paintShownCard`: the ring on the analysis on the map), `tabs` (`paintTabs`), `tree` (the site header, `paintTree`) and `sites` (the current site drawn in full, the others quieter: `paintSiteStrength` in `ws/map.js`), then `save`
    (`saveAfterRepaint` in `ws/projects.js`). A paint reads and draws; it never saves, reorders the working set or
    changes state.
  - **When a repaint saves** has one owner, `saveAfterRepaint`: signed out, only while a site or an analysis is on
    the page (a save on an empty page would be taken as new work and dismiss "Pick up where you left off?"); signed
    in, always (an emptied page is a change for the account).
  - **By hand, on purpose** (each says why beside the call, and `test/workspace.test.mjs` lists them): `paintTabs`
    in `choose` and `initTabs` (`ws/tabs.js`: which tab is open is `T`'s, not `W`'s; the first paint) and in
    `chooseRun` (`ws/map.js`: nothing changed, and the reach slider calls it on every step). `clearFindings` no
    longer paints the tabs (22 Dec): a view left with nothing to show is closed by the repaint, so its note comes
    after the task's own ("Closed <site>…", then "Report closed: …"). `saveSoon` in `onDeleted` (`ws/places.js`: deleting
    the last site, signed out, leaves a page the repaint doesn't save). The Data tab's list of a site's layers
    (`ws/datatab.js`) is drawn at once on Remove and Put back, as well as asking for the repaint: the repaint's own
    redraw of that tab sits behind a dynamic import. The flushes (`flushSave`, `flushAccount`) save at once and wait,
    as before.
  - **Mind the microtask.** Code that reads the chips, the tabs or the header straight after changing something
    reads them as they were; the repaint is a microtask later. Nothing on a pointer move calls `changed`.
  - **The current site** (24 Dec). `currentSite()` in `ws/places.js` is the one reader; nothing falls back to another site. After a turn it's
    settled by `js/currentsite.js` (from the turn's tools; with no tool called, from the one site the reply names) and moved by `followTurn` (`ws/chat.js`). `setFocus(name, { by })`: `by: "person"` (the default) is a choice made by
    hand, which a turn running at the time won't undo; code that moves it for a reason of its own passes `by: "code"`.
  - `setFocus` is the site in focus and nothing else. Which findings are picked out on the map is `pickOut` in
    `ws/map.js` (it was a second `setFocus` until 22 Dec).
  - Checked by `test/workspace.test.mjs` (the assignments; one repaint per tick in the fixed order; registration in
    an init function; the init order; a paint never saves or reorders; the hand calls are the listed ones),
    `scripts/browser-focus.mjs` (F104) and `scripts/browser-repaint.mjs` (the save follows a repaint; the resume
    offer survives one on an empty page);
    `scripts/browser-flow.mjs` (F125: a
    site drawn inside another keeps the focus; header, card, working set and analyst agree after each step).
- **A place is in the drawing tool only while it's drawn or adjusted** (1 Dec). Terra Draw redraws everything it holds
  on every pointer move, so places at rest are "parked": drawn by Tobler's own `aoi` layer from `p.feature` (the
  record of a place's geometry), put back by Adjust (`park`, `unpark` in `ws/places.js`). The shape being drawn has
  its own source, `aoi-live`. Nothing that runs on a pointer move may grow with the project
  (`scripts/browser-draw.mjs`).
- **The tool holds one plain outline** (2 Jan 2027, F68). It takes no second part and nothing cut out, so `p.tool` keeps those beside it while a
  place is adjusted: `toTool` and `fromTool` in `js/geometry.js`, which also decide whether the whole shape moved (what's cut out goes with
  it) or a corner did (it stays). `p.feature` is always the whole shape. `test/cutouts.test.mjs`, `scripts/browser-cutouts.mjs`.

## The front address, and arriving in the app

- `about.html` (script `js/aboutpage.js`, styles inside the page) is the landing page. tobler-web serves it at `/` to people who
  are new, and always at `/about`; the app (`index.html`) is at `/app`. Who gets which: `docs/releasing.md`.
- `js/ws/arrive.js` (`initArrive`, last to start) takes the words typed on the landing page from a note in this browser
  (`tobler.ask`: once, two minutes at most, never an address) and sends them as typed; `app#signin` opens the sign-in box.
- `tobler.kept` (`js/ws/projects.js`) says this browser holds sites, so the landing page steps aside before it draws.
- Checked by `test/arrive.test.mjs`, `web/test.mjs` (`front`) and `scripts/browser-about.mjs` (needs a real server).

## The three nouns, as they stood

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
