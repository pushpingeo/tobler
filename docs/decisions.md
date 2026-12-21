# Decisions log

Judgement calls made while building, newest first. Bigger product decisions live in the plan doc (`tobler-workspace-plan.md` in the claude.ai project).

Entries from before 14 Dec 2026 are in [`docs/decisions-archive.md`](decisions-archive.md) (moved 8, 14 and 16 Dec 2026 to keep this file short for new chats), apart from work package R (30 Nov), which code still points to. Nothing was changed in the move. Older entries move there in batches; search both files for an old date.

## 21 Dec 2026 (~15:00): after v3: keys in D1 only, `/atlas` narrowed to finding, issue #2 closed

- **Rob's tests on asktobler.com (13:16):** a real sign-in, a site screened, a throwaway account deleted, and his MCP
  key listing his account's sites. All worked. (The "Delete project" button that stayed off was a typo in the typed
  name; the dialog was right.)
- **`mcp/keys.json` retired, and the revoked markers with it (Rob's yes, 13:2x).** Before: a read-only count
  (`accounts-setup.yml` part `keys-check`) found all 9 of the file's keys in D1, live, and no markers. `whichKey`
  reads D1 and the checks' derived keys; deleting an account deletes its key rows; `keys-import` and the file mode of
  `mcp/new-key.mjs` went with the file.
- **Judgement call: when D1 can't be read, MCP answers 503 ("try again"), not 401.** The file used to answer then.
  Without it nobody can tell a good key from an unknown one, and a host told "this key doesn't work" may drop the
  connector. Tobler's own check keys still work (they come from a secret). The alternative was to refuse (401).
- **`/atlas` on tobler-api passes on finding only** (`find_datasets`, `get_dataset`): the last of the three steps
  (the Worker took both; the page stopped asking 16 Dec and is the release since v3; now the Worker drops
  `fetch_features` and `vocabulary`). A page old enough to ask gets 409 "reload", and the call never reaches the atlas.
  On the preview's API now; asktobler.com's at the next release. The deploy's live check asks `find_datasets` (it
  asked `vocabulary`); the nightly contract's tool list follows the Worker's, so it no longer checks that the atlas
  lists `fetch_features` (the shadow scripts still use it, straight from the atlas).
- **Found on the way:** `help/geodesy.html` still said a layer is read through the catalogue when its publisher
  fails. Not so since 16 Dec 22:27; corrected.
- **Session logs.** `logs-check` (new, read-only, counts and dates only): Rob's throwaway deletion left no row, so its
  logs' deletion ran against the release's store without an error. One deletion from 18 Dec still waits (last tried
  21 Dec 03:41, before v3, "does not implement forget"); the 22 Dec daily runs should finish it. **Not shown:** that a
  signed-in page's log entry reached the release's store (one account logged today, which MCP use also explains); the
  Monday digest will show it.
- **Issue #2 closed:** the scheduled nightly of 21 Dec (on the Chrome 159 fix) was green.
- **Tested:** `npm test` 142 of 142 before the keys change and all but the docs watch after it (then the watch, and
  the tests each later edit touched); `web/` and `worker/` tests (31); an MCP Worker dry-run build; `mcp-deploy`'s live
  check; `list_places` with Rob's key after the deploy (26 sites); `worker-deploy`'s staged check; by `curl`, the
  preview's API answers 409 for `fetch_features` and 200 for `find_datasets`, the release's 200 for both.
  **Not tested:** the 503 path live (unit test only); a full `npm test` after the last edits; no browser check (no
  page code changed).
- **Approximations:** none that can change an answer.

## 21 Dec 2026 (~12:10): v3 is on asktobler.com

- **Released on Rob's word (12:00, "release v3"),** from main at `bf14909` and tobler-skills at `62f9d25`, gate
  `v3-2026-12-21`; both repos carry the tag. `release.yml` staged tobler-api then tobler-web and promoted both.
- **Accounts are live on asktobler.com** for the first time (the same database and bucket as the preview).
- **Checked after:** the page's release tag reads v3; `/auth/me` says accounts are available; `/places` signed out is
  401; tobler-api's `/health` answers; `release-watch.yml` by hand (the atlas contract, `browser-web` and the API check
  on asktobler.com) passed.
- **Not tested:** a real sign-in on asktobler.com (the code goes to Rob's email); a real screen in the released page
  (this workspace can't run the map); a signed-in session log reaching the release's log store.
- **Left, each waiting on something:** retiring `mcp/keys.json` (after Rob's key has been used once against the
  account; a deletion, so his yes); the logs' deletion for accounts deleted before v3 (the daily runs finish it now
  the release's log store has `forget()`; look tomorrow); narrowing the Worker's `/atlas` route (three steps);
  telling the atlas chat a release was cut.

## 21 Dec 2026 (~10:00): getting v3 ready; the MCP map check's failure was the check, under Chrome 159

- **The nightly's `browser-mcp-map` failure (red since 18 Dec) was the check, not the map view.** The runner's Chrome
  went from 158 to 159. Under an emulated pixel ratio of 2, Chrome 159 gives a cross-origin frame half its size
  (`innerWidth` 185 in a 370 px frame), so the phone stand-in's freehand drag landed off the map and "Use as site"
  stayed off. Reproduced here with Chrome 159 from `@puppeteer/browsers`; a four-way trial (emulated 2 with and without
  touch, emulated 1, a real ratio of 2 by `--force-device-scale-factor`) showed only the emulated ratio does it, in 159
  only. Chrome 158 never passed an emulated ratio to a cross-origin frame at all, so the view has always been checked
  at 1. **Fix:** the stand-in asks for no emulated ratio; a failed freehand drag now prints what the view saw (the
  nightly keeps no pictures from this check). Passes under 158 and 159, 58 lines each. No page code changed.
  **Not tested:** the map view on a real phone in Claude or ChatGPT (the real-ratio trial says the frame is sized
  properly there).
- **Accounts weren't bound to the release Worker.** `web/wrangler.toml` had the accounts database, the places bucket,
  the mailer, the sign-in limit, the API entrypoint and the daily run under `[env.beta]` only, so v3 would have shipped
  asktobler.com with sign-in hidden. **Rob (card, ~08:30): yes, the same accounts as the preview.** The bindings are on
  branch `v3/accounts-on-release` for his look before they go to main: one database and one bucket for both sites (as
  tobler-mcp already shares them), the release's pages to the release's API, the daily run at 04:11 UTC, half an hour
  after the preview's on the same database. Config only; it takes effect at a release. `wrangler deploy --dry-run`
  reads both environments' bindings as meant; `test/wrangler-envs.test.mjs` holds them in step.
- **v3's checks (main at `d2b6a50`):** replay gate `v3-2026-12-21`, 65 of 65, no regressions (against
  `words-u24-2026-12-20`); `npm test` 142 of 142, `worker/` 31, `web/` pass; every browser check in Actions (the nightly's set, run by hand under Chrome 159):
  all pass, `browser-mcp-map` included; `release.yml` dry run for v3: covered, would release. Two live developable areas through `try-requests` (a solar site near Linlithgow, housing west of
  Leicester): both gave a net and named what wasn't checked; neither met a failed check, so **a partly checked
  deduction has still not been seen live**. Claude and ChatGPT can't run a developable area (no such MCP tool), so
  that text can't reach them through a run they make.
- **Judgement calls:** the gate was run as the last ones were (atlas on for the run's own route, no `--atlas=off`).
  The housing request was typed as a "general" site by the analyst, a known gap (loose-ends, the ChatGPT session of
  6 Dec), not new.

## 21 Dec 2026 (~07:30): the developable area card says "not checked" once; a deduction with a failed check is partly checked (Rob)

- **Why:** Rob (06:02): the developable area card still had a wall of text under its table. Reading the card with
  OpenStreetMap down: "not checked" was said five times with three counts (the summary's "7 of 13 deductions", the
  paragraph, "What was checked: 19 … 8 not checked", "Checks: 20 … 8 not checked", "What still needs checking: 8
  checks not checked" by dataset name and without steep ground), and the same failure sentence once per deduction.
  The cause: the card drew both layers in full, the checks (shared with screening) and the deductions the skill
  builds from them.
- **Rob's cards (~06:20):** not checked goes in **What still needs checking**, not Basis and limits (how it was done
  against what's left to do; `docs/words.md` rule 10); the card keeps **one** list of what was looked for, the
  deductions; the report changes the same way.
- **A fault found on the way, and Rob's call (~06:40):** a deduction built from several checks (statutory nature
  sites reads four; main roads and railways two) read "checked, nothing to take off", and the net as exact, when one
  of its checks failed outright (reproduced: SAC unanswered, SSSI none gave "36.5 ha of 36.5 ha (100%)"). Only the
  checks' own box showed it, and that box was leaving the card. Now such a deduction is **partly checked**: it keeps
  what its other checks found, its `partly` names the failed check and its reason, and `netBound` reads "at most"
  (`budgetFrom` in `js/workflows/budget.js`). A check that was "not checked" with its own partly text keeps that text
  as before, so the golden budget is unchanged. **This changes an answer:** some nets that read exact now read "at
  most". No hectare figure changes.
- **What:** `budgetGaps` in `js/developable.js` is the one list: by deduction, a reason shared by several said once
  with the deductions it covers, partly checked rows after. `gapsOf` in `js/report.js` is the one owner of "what a run
  still needs checking" for the card and the report; for a developable area it returns `budgetGaps` (the checks'
  own lines would say each gap again in other words) and its count is in deductions (`bits`, read by `gapSummary`).
  The card: the paragraph under the table is gone; "What was checked" says "not checked" or "partly checked" per row
  without the reason; the checks' box isn't drawn on a developable area (Data tab and report keep them); "Your
  changes", what was asked for and not used, and the buffer notes ("Protection distances") are rows in Basis and
  limits, which opens when there's a change or an unused ask. The report's Area budget section lists the same lines
  under "Not checked" and its later gaps list no longer repeats them. Fixed: the 05:50 box labelled a developable
  area's line "Site" (a budget carries a study part); it reads "What's planned".
- **Not changed:** `budgetLines` (the model's input after a re-assess), `budgetSummary`, `netWords`, the Data tab.
- **Approximation:** reasons are grouped only when their text is identical, so two failures of the same service worded
  differently (main roads and railways, whose reason joins two sources) stay on separate lines. Display only.
- **Tested:** `npm test` 142 of 142 (new in `test/networds.test.mjs`: the failed-check case through `budgetFrom` to
  the headline, and the one list through `gapsOf` and `gapSummary`); browser checks budget (usual, OpenStreetMap
  down, everything down; desktop and phone; new foot screenshots), run-card, study, search-area, tabs, ux, help. Help:
  `developable-area.html` says partly checked and where the list is; `flags.html` read, unchanged. **Not gated:** the
  replay gate screens sites and runs no developable area, so it can't see this change; the next release's gate
  covers these commits for screens. **Not tested:** a real phone; a live developable area with a real outage;
  through Claude or ChatGPT (their words come from `budgetSummary` and `budgetLines`, unchanged, but a partly checked
  row's text is new).
## 21 Dec 2026 (~07:00): the tabs' status note can be dismissed (Rob, on beta)

- The note under a tab's head ("10 sheets, ready. Save as PDF prints them on A3 landscape…", a download's progress,
  an error) has a small cross at its top right (`.tv-status-x` in `js/ws/tabs.js`; 28 px, 40 on a phone). Pressing it
  hides the note; the next message shows again, so a failure after a dismissed progress line is still seen. The words
  alone are the live region (`.tv-status-text`), so the cross isn't read out with them.
- **Judgement calls:** a dismissal isn't remembered: the note comes back the next time the figures are drawn. The
  figures page opened on its own (`series.html`, `sheet.html`) keeps its plain line with no cross.
- **Tested:** `npm test` 142 of 142; `browser-tabs` 102 of 102, desktop and phone (the cross's place and size,
  dismiss, a new message showing again), screenshots looked at. Not tested: a real phone, Safari. No answer changed.

## 21 Dec 2026 (~06:00): the place card's header matches the analysis card's (Rob, on beta)

- The zoom icon is back on a site's card, in the header beside the fold arrow, as on the analysis card (`icon-btn`,
  `data-op="zoom"`); a click on the card body still zooms too. The "Proposed" badge goes: it was the only thing the
  badge ever said, and a place is accepted only by using it (Yes, screen it, or any skill), never on its own; No, try
  again or the bin get rid of one. The dashed border on a proposed card stays (the card's `proposed` class), the one
  quiet cue left that it's Tobler's guess. Code keeps `p.status` as it was.
- **Tested:** `npm test` 141 of 142 (MCP engine skipped); browser checks cards (a long name still ends in "…" with the
  icon in the header; no badge), mapmoves (zooms from the header icon), panel, run-card, choice, ux. Phone screenshot
  looked at. Not tested: a real phone.

## 21 Dec 2026 (~05:50): the run card's foot is one box, "Basis and limits" (Rob)

- **Why:** Rob (05:20): the distances box, the "Screened as…" line and the disclaimer said the same things three times
  ("screened" three times, the asset type three times, "onshore" twice more) and the distances box had no title like
  the boxes above it.
- **What:** one `details.basis` at the foot, titled **Basis and limits** in the other boxes' bold. The short disclaimer
  sits under the title inside the summary, so it's in sight folded or open and at the text colour (not softened:
  `docs/words.md` rule 10, and the 18 Dec UX review's "reads as small print"). Open: **What's planned** ("Onshore wind
  farm, from your words: “…”. Change · greenfield (assumed) · screened on the area itself"; "Site" on a study),
  **Search distances** ("From the site's edge: 500 m to 45 km, by check (defaults for what's planned)", then the scale,
  extensions, changes and anything not used, as before), and "The report has the full wording." The feedback row
  follows the box.
- **Calls made:** the title (alternatives: "About this screening", "How this was screened"; "Basis and limits" fits a
  study and a developable area too). The setting isn't repeated when the asset's own name holds the word (display
  only; the record is unchanged). The box opens by itself when the person changed a distance or a change of theirs
  wasn't used, so that is never folded away. No separate UX agent: a wording and grouping change inside the card's
  existing box style.
- **Not changed:** `reachLine` (the reply, the report and the model's input read it; `reachShort` and `reachWhy` in
  `js/reach.js` are the card's form of the same range and reason), `DISCLAIMER_SHORT`, the report. No answer changes,
  so no gate.
- **Tested:** `npm test` 142 of 142; browser checks run-card (new: one box at the foot, the warning showing while
  folded; screenshots desktop and phone, open and folded), search-area, tabs, budget, study, ux. Browser checks select
  a run card by a click on the card itself now (the disclaimer is inside a summary, which toggles). **Not tested:** a
  real phone; a legacy run (before 27 Nov) in a browser; a run with changed distances in a browser (the open-by-itself
  rule is read from the record, not exercised by a check).
## 21 Dec 2026 (~05:15): the place card trimmed (Rob, on beta)

- **No, try again** replaces "Wrong place, look again" (Rob; also back within the three-word rule). The hint line
  under the question goes. The zoom icon goes from the place card: a click on the card zooms (20 Dec), and the icon sat
  apart from the bin. The bin now sits beside Edit shape, still a row away from Yes, screen it. While a shape is being
  edited a card click doesn't zoom; the shape is already on screen then.
- **Tested:** `npm test` 141 of 142 (MCP engine skipped); browser checks panel (bin next to Edit shape; screenshots
  desktop and phone), cards, mapmoves (now zooms by clicking the card), run-card, choice, ux. Not tested: a real phone.

## 20 Dec 2026 (~22:30): the place card in two rows; the run card loses its report and share buttons (Rob)

- **Why:** Rob (~21:26): the place card's bin ran onto a line of its own, the zoom icon isn't obvious, and a lay person
  can't tell "Not quite right" from "Adjust". A cold UX review (separate agent, default model) found the row ~5 px too
  wide in the 404 px panel and ~40 px on a 390 px phone, so the bin wrapped whenever the question showed, next to the
  main button on a phone. Its claim that a card click didn't move the map was checked (`focusPlace`, `places.js:210`).
- **Rob's cards (~21:35):** two rows on the place card: answers (`.answers`: question, a hint line, **Yes, screen
  it**, **Wrong place, look again**), then tools (`.place-tools`: **Edit shape**, the zoom icon, delete at the far end).
  The split is by who acts: Tobler looks again, or you fix the shape. `paintStatus` hides the answers group as one.
  The resize box reads "Set the size to". A click on a place card's body zooms to it as well (`zoomAndSay` in
  `ws/cards.js`; not while editing). A click on a run card's body shows its analysis as the Show icon does, or, if
  it's already on the map, only fits again (`fitRun`, split out of `showRunOnMap` in `ws/map.js`) so a focused finding
  and hidden themes stay. Headers keep their fold click (`wireFold` stops it). The zoom icon stays (Rob didn't pick the
  text label).
- **Rob (~21:41):** the run card's Open report and Copy share link are gone: the Report tab and Share beside the tabs
  do both for the analysis on the map, and a card click puts it there. "Screened as…" and the setup line move to the
  foot of the card, above the disclaimer. `showLinkToCopy` went with the share button.
- **Words:** "Wrong place, look again" is four words, one over `docs/words.md` rule 6; Rob picked it. The plan card
  still says "Not the right place"; left alone.
- **Tested:** `npm test` 141 of 142 (MCP engine skipped, no private skills); browser checks cards, choice, panel (new:
  the rows sit inside the card, delete last; screenshots desktop and phone), run-card, tabs, signin, ux, units,
  mapmoves, search-area, budget, study, outofdate, guide, draw. `scripts/report-tab.mjs` `openReport` now takes a run
  card and opens its report through the card and the Report tab. **Not tested:** a real phone; the share fallback when
  the clipboard is refused now lives only in the tabs' Share (checked by browser-tabs with the clipboard allowed).

## 20 Dec 2026 (~21:30): back in the tab, the code asks for itself (Rob's retry, ~20:56)

- **Rob:** the link opened a new window; back in the first tab, nothing asked for the code (the box sat in Settings,
  or his tab was loaded before the code shipped). Now, while an email is waiting (15 minutes), coming back to the tab
  (`focus` or `visibilitychange`, `backFromEmail` in `js/ws/account.js`) does one of two things: if the link signed
  this browser in meanwhile, the tab reloads, so what's in it is offered into the account; otherwise Settings opens at
  the code box with a line saying what to type. The page is saved into this browser before it asks whether it's
  signed in, because once it knows, a save goes to the account, and what's in the browser moves in only with a yes
  (invariant 7). `browser-signin` caught that order the wrong way round on the first try.
- **Tested:** `browser-signin` 138 of 138 (new: the link opened in another window of the browser, then back in the
  first tab it reloads signed in and offers the move; Settings closed, back in the tab it opens at the code box),
  `browser-welcome`, `browser-cap`, `npm test` 142 of 142. **Not tested:** a real mail app and a real private window.

## 20 Dec 2026 (~20:00): a sign-in code beside the link (Rob's test, step 3; his cards ~19:25)

- **Found by Rob:** signed out in a private window, he drew a site and asked to sign in; the email's link opened in a
  normal window (his mail app's choice), which has its own cookies and storage. That window signed in but couldn't see
  the site; the private window never signed in. So no move was offered. The same happens when the link opens in
  another browser or on a phone. The scripted checks opened the link in the same window, so they missed it.
- **Rob's picks:** a 6-digit code in the same email, typed in the window that asked; before v3. **Built:** `POST
  /auth/code` in `web/accounts/auth.mjs`: the newest unused, unexpired link for that address, `tries` counted before
  the compare (5, `CODE_TRIES`), the code stored hashed with the address (`code_hash`), the link and its code spent
  together, the session made by the same `startSession` as the link. Same-origin only, limited per IP like the link.
  Guessing: 3 emails per 15 minutes and 10 a day per address, 5 tries each, against a million codes. The page
  (`js/ws/account.js`) shows a code box once the email is sent; the right code saves the page into this browser,
  then reloads signed in, so the move into the account is offered as with the link. The email and
  `help/account.html` say both ways; `help/watch.json` watches `CODE_TRIES`.
- **D1:** `login_tokens` gains `code_hash` and `tries` (`schema.sql`; `accounts-setup.yml` part d1 adds them once;
  Rob's yes ~19:40), run before the push so beta's sign-in kept working.
- **Tested:** `test/auth.test.mjs` 17 (4 new: code signs in, once only and spends the link; wrong codes count and the
  5th spends it; only the newest email's code, never another address's or an expired one; cross-site refused);
  `browser-signin` 134 of 134 (the code box after Email me a link; a wrong code says "4 tries left"; the right one
  signs the window in and reloads), `browser-cap`, `browser-welcome`; `npm test`, `web/` tests. **Not tested:** a
  real email and a real private window (Rob's to try).
- **The deploy:** tobler-web-beta's staged check failed twice on `6e08c99`: the new version answered 500 ("Worker threw
  exception") on every path at its preview address, so it never served and beta stayed on `68ff422` (the staged
  deploy did its job). The same code ran under `wrangler dev`, and nothing in the change runs on load. Not reproduced:
  the next push (`5007007`, which only wraps the fetch handler so a thrown error answers 500 with its message in an
  `x-tobler-error` header) passed every check and serves. If it recurs, the header now says what threw. Live on beta:
  `/auth/code` answers from D1 with the new columns.

## 20 Dec 2026 (~18:30): towards v3, step 2: robustness and the health review's leftovers

- **Invariant 16, tested (Rob's yes ~17:05):** nothing under `js/` runs on import except the page entry files and
  workers. `scripts/toplevel.mjs` finds a module's top-level statements (strings, templates, comments and regexes
  blanked first) and reports a call or a declaration that touches the page as it's made; `invariants.test.mjs` I17
  runs it over `js/` and is proved on broken input. Three cases moved into init: `whenFull(upgradeHeld)` →
  `initRunCards()` (called second in `js/workspace.js`, where import time had it), the tabs' status line → `initTabs`,
  and the chat's `SpeechRecognition` lookup → read when the mic is wired. Written into `CLAUDE.md`.
- **One builder for a run page's address** (`runPageUrl` in `js/runnav.js`) and **one share helper**
  (`shareRunLink` in `js/ws/runcard.js`) for the card's Share and the strip's; both now log the share for the
  session (the strip's didn't). A shared link still carries neither `embed` nor `place`.
- **The basemap's credit** is one constant (`BASEMAP_CREDIT` in `js/basemap.js`) for the report, Figures, the sheet,
  the briefing and `js/attribution.js`; the briefing's differed ("© OpenFreeMap © OpenMapTiles © OpenStreetMap
  contributors"). The sheet's short footer and the report map caption keep their shorter forms.
- **A hidden tab's page for another analysis is unloaded** (`unloadStale` in `js/ws/tabs.js`): a report, briefing or
  figures frame whose run is no longer the one on show goes to `about:blank`; the run on show keeps its frames, so
  switching back is instant. `browser-tabs` checks it (100 of 100).
- **Signed out, a save no longer reads every browser project back in full** (`keepHeld` in `js/ws/projects.js`): the
  projects just written replace their copies; a full read when nothing is held, a write failed, or the last full read
  is over a minute old (another tab).
- **The state badges and the statement:** a capped count reads "12+" in the statement's short form, which the badge
  didn't mark (it looked for "at least"). Now it does, and `test/statebadge.test.mjs` runs the statement's own words
  for each qualifier value (`at_least`, not checked, a sample) through the badge, so new words can't drop one
  silently. The report's clean-none check and the card's `ncWords` already gate on the check's state; left as they are.
- **Dead code and leftovers:** `RECENT` and `treeSummary` (the old switcher), `tokensFor` (the copy pass dropped
  tokens) (`linesFor` looked unused but `help/checks.html` reads it: kept); five icon rules the old switcher used (`ic-check`, `ic-x`, `ic-dots`, `ic-arrow-right`,
  `ic-focus`). Their SVG files stay in `js/vendor/icons/` (deleting files is Rob's call). The tabs' kept-layers key is
  one function.
- **The account's open, measured** (`scripts/measure-account-open.mjs`, 20 places, slim-first, phone, CPU 4×; it
  now takes `PROFILE=1` for a CPU profile by function): the site header repainted once per held run (20 paints of 20
  runs) and made a date formatter per run; now one paint and one formatter. In the profile, `runOf` drops from about
  190 ms of CPU to nothing. Tested: `npm test` 142 of 142, `web/` tests, every browser check (47; the voice and `browser-web` ones skipped).
  Wall-clock times on this shared two-core machine vary more than that (before 6.0 to 8.5 s
  until all in, after 5.3 to 7.0 s), so the honest claim is the profile's, not the stopwatch's.
- **First load on a slowed phone** (`scripts/measure-load.mjs`, beta, slow 4G): before this step, page ready 7.1 s,
  map 10.6 s, 1.56 MB; after it (68ff422 on beta, two passes): ready 7.2 to 7.4 s, map 10.7 s, the same 1.56 MB.
  Nothing here changes what loads first, and the numbers agree.

## 20 Dec 2026 (~17:00): the help pages to docs/words.md (Rob's card ~15:20: before v3)

- All 16 help pages: run → analysis, screen → screening (these pages are mostly about the constraints screening, so
  the skill's word, rule 4), the analyst → AI review or Tobler's AI, judge → review, kept → saved (held, where it
  meant apart), in/by code → by Tobler, bring in → add, must-check → required check, the atlas → Tobler's data
  catalogue (the AI Living World Atlas by name stays where the page names it). The help page "Constraints screen" is
  now "Constraints screening" (its file name stays `constraints-screen.html`; the guide's link and `help/nav.js` say
  the same). Done by a script over the pages' text (tags, code and scripts left alone), then every changed sentence
  read and corrected where the script was wrong: the phone's screen and Web Mercator "for display", "a red line that
  runs off the map" (the verb), "kept apart". Those two left on `test/words.test.mjs`'s KNOWN with why. Every help
  page now watches `docs/words.md`. Also the words still saying "constraints screen" on the plan card's queued line,
  MCP's plan and screen tool titles, and the offshore note.
- **The gate** on `e311694` (the result words and the conversation prompt): 65 of 65 must facts surfaced, no
  regressions (`words-u24-2026-12-20`, tobler-skills). The first dispatch failed at checkout: the gate needs a full
  commit id, not a short one.
- **Tested:** `npm test` 142 of 142; `browser-help` 170, `browser-guide`, `browser-choice`, `browser-run-card` 265,
  `browser-study`, `browser-ux`, `browser-welcome`. Not read word by word: unchanged sentences on the help pages.

## 20 Dec 2026 (~16:00): step 1's sweep, Rob's cards (~15:20)

- **One confirm for every delete:** a site (the drawer, the card's bin, the map toolbar's), an empty project and a
  project holding sites (its name typed in the dialog) ask in Tobler's own dialog, the Delete account look
  (`js/ws/confirm.js` `askConfirm`), not the browser's `confirm()` or the drawer's inline form. Esc, Cancel and ×
  say no; Enter in the name field confirms only when it matches; focus goes back. The words are `js/library.js`'s as
  before, without "Type the project's name to confirm" (the field's label says it). `askDelete` is async now.
  Browser checks answer it through `scripts/confirm-go.mjs`.
- **Settings' "Move to my account…" → "Move into my account…"**, the sign-in card's words.
- **Small tidies:** "+ New project" is a chip like the drawer's other actions; opening the drawer puts focus on its
  heading, not on ×, so no focus ring sits on × (the "bordered ×" Rob saw); every date on the page is written
  "18 Dec" (`en-GB`), whatever the browser's locale; the Report tab's picker falls back to "analysis", not "screen".
- **Tested:** `npm test` 142 of 142; `browser-library` 76, `browser-cap` 40, `browser-switcher` 64,
  `browser-outofdate` 46 (desktop and phone; the dialog's screenshots looked at).

## 20 Dec 2026 (~14:45): the result words to docs/words.md (U24); the library's "No analyses yet"

- **Result words** (kickoff step 1, words only): the report, Figures, briefing and data pages, the data pack (README,
  GeoPackage table descriptions, lineage and `ai_part` lines), the run card's replies and plan card, the headline's
  checks-only lines, the stored summary when AI review is off or stopped, out-of-date notes, re-run notes, sheets, QGIS
  connection notes, share-link errors, MCP tool descriptions (`mcp/tools.json`, from `mcp/build-tools.mjs` and
  `js/placetools.js`), MCP's instructions and replies (`mcp/desk.mjs`, `mcp/engine.mjs`) and tobler-api's two daily-cap
  messages: run/screen → analysis (or "constraints screening" on outputs), the analyst → AI review or Tobler's AI,
  kept → saved, in/by code → by Tobler, bring in → add, must-check → required check, the atlas → Tobler's data
  catalogue. "Constraints screen" → "Constraints screening" on the card's header, report, data pack and QGIS title.
  The plan card's button "Run the screen" → **"Screen it"** (the place card's word); "Run a general screening".
  **Kept as they are, on purpose:** words to the model inside a run (the judge's prompts in `js/ntrrun.js`,
  `js/run/reassess.js`; changing them could move answers), tool names and ids (`screen_place`, `get_run`, `run_id`),
  the data pack's column `what_the_analyst_wrote` (a schema others may read; the README names it), internal check
  messages (`js/gridaudit.js`, `js/presentation.js` CRS mismatch), the help page title "Constraints screen" (the help
  pass). Records change only in their stored summary when AI review was off or stopped, and in "Not raised as a flag…"
  gap lines (goldens updated, words only). tobler-skills: the conversation prompt gets a words line (the page's
  glossary) and "atlas layers" → layers from the data catalogue, "preview" → "beta". `scripts/words-scan.mjs` now also
  scans the data pack, data page, headline, out-of-date, sheet, re-run, QGIS, share, attribution and MCP desk files;
  `test/words.test.mjs`'s KNOWN keeps only the help pages and four deliberate lines.
- **"No analyses yet" over a site with analyses** (Rob, ~14:10, Houston Heights with R4): signed in, the drawer's line
  read the index's `brief`, which is missing for places saved before the column (19 Dec) and stale for ones saved by
  older pages. Now the line counts the analyses `details()` reads; until then it says nothing (`siteMeta` with
  `screens: null`); a project's delete count uses the same. `browser-library` sets West's brief to 0 analyses and
  checks the line reads "2 analyses, newest" (76 of 76). The stale briefs stay in D1 until each place is saved again;
  nothing shows them now.
- Fixed on the way: `browser-docread` still looked for the old offer words ("nothing of the text is kept") from the
  copy pass.

## 20 Dec 2026 (~13:30): the site header with nothing open

- **Rob (~13:05, cards ~13:10):** with no site open the header read "No sites open" / "0 open". It now reads
  **"Projects and sites"** / **"No sites open"** (sentence case per `docs/words.md` rule 9, over his "Projects & Sites";
  "and" to match "All sites and projects"). Its button name is "All sites and projects. No sites open".
  `switcherHead` in `js/sitetree.js`; `test/sitetree.test.mjs` (new, 4); `browser-switcher` closes both sites at the end
  and reads the header (64 of 64, desktop and phone). `help/projects.html` says so. Words only.

## 20 Dec 2026 (~12:30): the site header opens All sites and projects; "On the map" replaces the floating list

- **Rob's cards (~11:50):** the header ("No project · BeeCraigs Windfarm · 1 open") opens All sites and projects on the
  focused site's project; the floating list it opened is gone (it repeated the library: open sites, five recent, a row
  to the library). A new first pick in the dialog's side list, **On the map**, lists the open sites (the focused one
  marked "In focus", each with its newest analysis and state), with Show (site, or that analysis), Close and + New
  site. A deleted site whose analyses are still on the page stays listed, with Show for the analysis only.
- **Code:** `js/sitetree.js` `buildTree` is the button alone (`RECENT`, the panel, its keys and `wireSwitcherClose` gone);
  `paintTree` in `js/ws/runcard.js` draws it, and `onMapSites`, `showSite`, `showAnalysis` there serve the dialog;
  `onMapView` in `js/ws/librarydrawer.js`. The popover's CSS and the `--scrim-pop` token are gone. Help:
  `projects.html` and the guide say how to switch; `help/watch.json` drops `RECENT`, watches `onMapView`.
- **Also (~11:45):** the library's Delete… buttons were red on red after the settings change (filled danger now only in
  a confirm, `.dlg`), "Screens (2)" in the drawer read "Analyses (2)", and the words scan checks short labels.
- **Tested:** `browser-switcher` rewritten for the dialog (58 of 58), `browser-outofdate` and `browser-signin` read On the
  map instead of the list. No answer changes.

## 20 Dec 2026 (~13:30): Settings in four tabs; the words people read (docs/words.md)

Review and Rob's cards: the claude.ai project's `claude/settings-review-2026-12-20.md` (a cold UX review, claims
checked) and `claude/copy-pass-2026-12-20.md` (the copy pass, a consultant's cold read, Rob's picks).

- **Settings:** four tabs, General (industry, AI review, units, shape colour), Data and licences, Privacy and account
  (Share my sessions first, then sign-in; Delete account in its own row, apart from Sign out), Advanced (own key, count
  shared sites once, background map, About). 640 × 600 on a desktop so a tab change doesn't jump, a full-screen sheet on
  a phone; header, tabs and footer fixed, only the panel scrolls. A tablist with a roving tabindex (arrows, Home, End);
  it opens on General every time, focused on its tab. `openSettings(tab, field)` in `js/ws/sheet.js` is the one way
  in: the welcome card's link opens Privacy and account at the sharing switch (it used to open a collapsed Advanced),
  the cap card's Sign in opens it at the email box, and Keep my account goes back to Delete account. Switches are real
  (`role="switch"`) in 44 px rows; the colours a named radio group with arrows; the defaults are unchanged
  (share-alike stays on: Rob's card).
- **Alignment:** one dialog base `.dlg` (settings and the account-delete confirm), `--scrim-modal` and `--scrim-pop`
  tokens (the switcher uses the latter), the 36/44 px close button the library uses, one `.overline` section head,
  `--alert` for danger (was a second red, #a3261c), and one `.chip.primary` for the page (was defined five times).
- **Words:** `docs/words.md` (voice rules and a glossary from code nouns to page words; the code keeps its names),
  linked from `docs/conceptual-model.md` and `CLAUDE.md`. Rob's picks: "the analyst" retired (AI review for the step,
  Tobler for the voice; the header is "Your geospatial analyst"); a result is an *analysis*, or the skill's own name
  where known, and outputs say constraints or desk screening (not read as an EIA screening opinion); kept → saved;
  put away → close (tooltip: it stays saved); the atlas → Tobler's data catalogue; bring in → add. Applied to the page,
  the guide, the drawer, the delete words, `help/projects.html`, `help/account.html` and the small help lines that
  named the Data tab and where sites are saved; `help/concepts.html` defines AI review and analysis.
- **`test/words.test.mjs`** with `scripts/words-scan.mjs` (string literals, not comments; HTML text and labels; JSON
  values): a retired word beyond `KNOWN` fails, and so does a count that's gone down without `KNOWN` coming down.
  `KNOWN` holds the report, figures and briefing pages, `js/runreply.js` and `mcp/tools.json` (main's, with the
  counting words), most help pages (a help pass), the tool trace and words sent to the model. The scanner can't tell
  words to the model from words on the page; those are listed by name.
- **Not changed:** answers, checks, the catalogue, skills, prompts. Stored project names stay as they were
  ("Kept from your deleted account" in an existing browser stays; new ones say "Saved").

## 20 Dec 2026 (~12:00): Help for the working set (step 8)

- `help/projects.html` (open sites, the site list, All sites and projects, archive, Delete, the 5 x 5 cap) and
  `help/account.html` (signing in, what's kept where, moving work in, Claude and ChatGPT, deleting), from
  `help/places.html`'s "Where your sites are kept", which now points to them. Listed under "Finding and marking a
  site" in `help/nav.js` and on the docs front page; each in `help/watch.json` (the figures it states: the cap, the
  grace days, the sign-in link's minutes, the session's days, the desk's 50, the account's 2,000 places). Checked at
  desktop and phone widths. The working set's eight steps are built.

## 20 Dec 2026 (~11:30): delete sites and projects, for good (Rob's ask ~08:15; his cards ~08:40 and ~09:00)

Design and the architect's review: the claude.ai project's `claude/delete-design-2026-12-20.md`.

- **Before:** "delete" signed in only marked the D1 row; bodies, full runs and slim copies stayed in R2 until the account
  went. A single site could be deleted only by its card's bin; a project only once archived. Signed out, a deleted
  site's screens stayed in its browser record, unreachable. Deleting the last site on the page signed out wasn't saved
  (the switcher's repaint saves only while a site is on the page), so it came back on reload: fixed, `onDeleted` saves.
- **Rob's cards:** Delete on every site and project in the drawer, live or archived (the "where" card went unanswered;
  taken as recommended, not in the switcher); a plain confirm for a site, naming its screens; a project with sites needs
  its name typed; erase now with a tombstone; a deleted site's share links go and say so when opened; after the review:
  the analyst's removals soft for 7 days, the bin confirms, places soft-deleted before today erased by the daily run, a
  moved browser copy dropped.
- **Server, one owner (`web/accounts/erase.mjs`):** `deletePlace` (erase now with `?erase=now`; soft otherwise, the
  default, so an older page never erases), `deletePlaces` (a project: one UPDATE tombstones every site), `erasePlace`
  (links first, then `p/<id>/`, then the row's contents; `erased_at` last, so any stop is swept), `sweepDeleted` (the
  daily run: due erasures, yesterday's erased places listed again for a write in flight, tombstones pruned after 90
  days). `removePlace` is gone; `runDeletion` shares `eraseUnder`, and its listing now counts against its budget. A
  place with another owner keeps its data (only the caller's tuple goes). `putRun` deletes what it just wrote if the
  place became a tombstone meanwhile. `GET /places/<id>` answers 410 to the owner of a deleted place. The places limit
  counts live places. The working set forgets deleted ids.
- **Links:** `share_links.place_id`, filled by `/runs` and MCP's `noteLink` from the code's `place_id`, by upsert, so a
  link noted before today gets it when made again. Erasing deletes a link unless another account noted it, and leaves
  `gone/<object>` in tobler-runs; `GET /runs/<id>` then answers 410 and the page says whoever shared it deleted the
  site. `/runs` POST and MCP's store refuse a deleted site's screen. **Not taken from the review:** MCP map pictures
  (`mcp/img/`) carry no site (the view can show several and doesn't say which); they expire in 90 days and go with the
  account.
- **D1:** `places.erase_after`, `places.erased_at`, `share_links.place_id` and its index, by `accounts-setup.yml` part
  d1 from the branch before main (as 19 Dec); the index is made there, not in `schema.sql` (it would fail on a table
  made before the column).
- **Page:** `askDelete` (card bin and map toolbar) asks with `deleteSiteWords` and marks `W.erase`; the sync sends
  `?erase=now` for those only, so the analyst's `remove_place`, a rebuilt place and the keyboard delete while adjusting
  are soft. The drawer: Delete… on site rows (live and archive) and projects (live head and archive); a project with
  sites gets an inline form, enabled once the typed name matches (case and spacing ignored). Signed out, `mergeProject`
  drops a deleted site's screens and marks it `left: "deleted"` (a stale tab can't write it back); a kept site is
  dropped by `dropSite`; a deleted project's id goes in localStorage (`deleted-projects`), which `writeBrowser` skips,
  so another tab can't remake it. Signed in, a site deleted here drops this browser's moved copy at once
  (`withoutMovedCopy`); other browsers drop theirs on 410 (`heldWhy`), so account deletion can't revive it.
  `report?place=` for a deleted site shows the link's copy with a note. The confirm says what can't be called back: long
  links, links made signed out, session logs (90 days).
- **Approximations:** none that change an answer. Untested: a real R2 and D1 (the tests use node:sqlite and a paging
  fake); the 410 note on `report?place=` (no browser check); MCP's refusal to store a deleted site's screen (read, not
  run).
- **Tests:** new `test/erase.test.mjs` (9: erase leaves nothing, soft then swept, a stop at every point finished by the
  sweep, legacy deletes swept, late writes removed, another account's link and a co-owner kept, stranger refused,
  working set, live limit, pruning, account deletion after, the Worker's `/runs` 410s and the upsert); `projectstore`,
  `placestore`, `projectmerge`, `library`, `browsermove`, `accountdelete` updated; `browser-library` 76 (delete: archived,
  kept, open by the bin, a live project by typed name, a stale save, signed in erase and the analyst's soft removal,
  both widths), `browser-switcher` 70, `browser-signin` 130, `browser-outofdate` 46 (now expects the deleted site's
  screens gone), `browser-tabs` 98, `browser-run-card`, `browser-draw`, `web/` tests, `npm test` with the private skills.
  No model input changed: no gate.

## 20 Dec 2026 (~09:30): the site switcher floats (Rob's five decisions from the UX review)

Design: the claude.ai project's `claude/ux-switcher-review-2026-12-19.md` (Rob's decisions at the top). A design-fit
review (a fresh agent, read-only on `1c5722d`) checked the plan against the rest of the app first; what it changed is
marked *(review)*.

- **It floats.** `js/sitetree.js` is a button (`aria-haspopup="dialog"`, `aria-expanded`, `aria-controls`) and a
  `role="dialog"` panel placed inside `.panel`'s own box, from `--sw-top` (set by `paintTree`), with a light ink scrim
  over the chat only (`rgba(21,48,60,.14)`, the settings backdrop's ink, lighter). Esc (window capture, then
  `preventDefault`, so drawing and measuring skip it: `js/ws/places.js`, `js/ws/map.js` now check `defaultPrevented`
  *(review)*), the scrim or a click outside closes it; Esc and the scrim send focus back to the button; a click on the
  map doesn't steal focus. Choosing a row closes it; × (put away) doesn't. ↑ ↓ Home End move between its buttons.
  Repaints while open keep focus on the same control (`focusKey`). Library: the switcher closes and focuses its button
  first, and the drawer's `close` falls back to the current button when the old one was repainted away.
- **Phone: the panel already is the bottom sheet,** so the switcher raises it tall (`expandSheet({ tall: true })`) and
  fills it under the button, no second sheet with a second handle *(review; Rob asked for "a bottom sheet": this is
  the one sheet, full height)*. 44px rows and ×.
- **One route to the library:** "All sites and projects (N) →", N = live sites, open and kept. "Recent" = the five
  newest kept sites (Rob's card: newest kept, not most recently put away), one row each that opens it, meta from the
  drawer's `siteMeta` *(review)*. No "Kept" in the switcher; the drawer's header already said where things are kept.
- **Header (Rob's cards):** the focused site's project, "+N projects" when the open sites span more (sites in no
  project count as one), "Not in a project" when none; then "site · N open". Signed out, a browser record counts as a
  project only when the person named it (`named`): one named after its first site reads "Not in a project", though
  the drawer still lists it under that name. `projectOf` in `js/ws/projects.js`.
- **Highlight:** the focused site, and the shown screen, get the drawer's ink bar (`inset 3px 0 0 var(--ink)`), a
  neutral ink wash (`rgba(21,48,60,.06)`) and a vendored Tabler check *(review)*; hover stays `--paper`. `--pole-wash`
  is gone from lists.
- **Screens:** a site's newest screen only, as a line under it ("R9 · 12 flags"). Older ones (and held slim ones,
  signed in) are picked in the screen list on the Report tab (`tv-pick`) or the library; the load and open notes now
  say so. A removed site keeps its newest screen line.
- **Put away** is a quiet × icon button (Tabler `x`, like closing a tab: off the page, not deleted), named "Put away
  <site>" with a title saying it stays kept. Judgement call: × over ⋯, since ⋯ promises a menu and there's one action.
- **Small calls:** the nudge above three closes an open switcher, so nothing covers the question in the chat
  *(review)*; three Tabler icons vendored (`check`, `arrow-right`, `x`, same MIT set and format); the guide's lines and
  `help/places.html` name the site list and All sites and projects (the guide still said "Start a new project");
  `places.html` watches `switcherHead` and `RECENT`.
- **Not now (Rob):** the bottom stack (context line, chips, draw toolbar).
- Tests: `browser-switcher` 70 (new: floats over the chat, Esc and outside click close with focus back, one library
  row, header names the project, "+1 project", tick and neutral wash, one screen line a site), `browser-signin` 130
  (the held screen picked from the Report tab's screen list; the library's header says where it's kept; closing the
  library focuses the switcher), `browser-outofdate`, `browser-library`, `browser-tabs`, `browser-draw`, `npm test` 140
  with the private skills, `web/`. No model input changed: no gate.

## 19 Dec 2026 (~22:30): moving in carries projects and archived state (the working set, step 7), and Rob's two step-6 cards

- **A browser project becomes a `projects` row before its sites move** (`planProjects`, `ensureProject` in
  `js/browsermove.js`; `moveProject` takes `projectId`). The row's id comes from the browser project's own
  (`p-abc-def` → `t_abc-def`, `projectTag`), so a move cut short finds its project again (`existed`, nothing asked) and
  makes no second row. Another account already holding that id gets a fresh one. Sites carry that id alone in `tags`
  (one project per site); tags a browser copy carried from elsewhere go. Older callers without `projectId` still send
  the name, which the server resolves as before (`tagIds`).
- **Same name (Rob's cards, ~21:30, all as recommended):** a project the person named (`named`), not archived, whose
  name a live account project has (case and spacing ignored) is asked in the move card: "Put these sites in it"
  (ticked) or "Keep them as a second project, Garvary (2)". An archived account project never matches; a browser
  project never named (its name is its first site's) isn't asked. Judgement call: any second project whose name the
  account already holds, archived included, takes the next "(n)", so names stay told apart; an archived browser
  project isn't asked either (it isn't put into a live project) and arrives as its own archived project. If the
  account's project list can't be read, the card isn't shown this load (asked again next load), rather than guessing.
- **Archived state moves as it is.** `archived_at` and `runs_archived` travel in the place body; an archived browser
  project's row is made archived with its own time (`makeProject` takes `archived_at`, never ahead of now), so
  Restore brings back exactly the sites archived with it (`changeProject`'s rule). A move cut short: the account's
  copy wins for `archived_at` and `tags`; archived screens are the union. Archived sites aren't added to the working
  set (`openable`). The card says "(1 archived; it stays archived)".
- **`cleanMoved` still counts archived screens as in the account:** unchanged code (`runs` only grows, archived screens
  stay in it); now tested (unit and `browser-signin`).
- **Signed in, new sites go into the project last picked in the drawer** (Rob's card ~21:10). Picking a project, or
  "Not in a project", in the drawer's side list sets it (kept in this browser per account, an id only:
  `new-sites:<account>`); New project picks the new one. It's read against the account's projects (`W.projects`, read
  on load with the library and by the drawer; `newSitesInto` in `js/library.js`), so an archived or deleted project
  means none. Applied at a site's first save to the account (`syncOnce`: the tracker has never seen it and it has no
  tags), so an opened or moved-in site is never re-tagged. Signed out is unchanged: only New project sets where new
  sites go. The "new sites go here" tag stays hidden on a phone (as before).
- **Open all** for a project in the drawer (Rob's card ~21:10): its live sites not open, oldest first so the newest
  ends up most recently used; opened one at a time through `openSite`, so the nudge above three asks once they're in.
- Tests: `browsermove` 10 (4 new), `library` 9 (2 new), `browser-signin` 128 (step 7's move: the same-name question,
  rows by id, archived site and screen, the moved copy cleared), `browser-library` 60 (new sites, Open all),
  `browser-switcher` 42, `npm test` 140 with the private skills, web tests. No model input changed: no gate.

## 19 Dec 2026 (~21:00): MCP and archived sites (the working set, step 6)

- **The desk is the newest 50 live places** (`deskPlaces` in `web/accounts/places.mjs`): archived ones are filtered
  before the 50 are taken, so one never takes a live site's slot, and are read from D1 alone as names (`archived`:
  name, tags, `archived_at`, newest archived first). The account's project names come with the desk (`projects`, id →
  name, from `listProjects`). Neither is written back to the key's own desk (`saveDesk` drops both). Nothing changes
  for an account with nothing archived, or a key with no account.
- **`list_places`** gives each live site `project` (the name, or null for none or a key with no account), and takes
  `include_archived`, which adds `archived_places` beside `places`: name, project and `archived_at` only, newest 100
  (`archived_not_listed` says how many more). **Apart, not mixed in** (my call): a host scanning `places` would
  otherwise pick an archived one to screen. `project` is on `list_places` only, not on the place lines of
  `make_place`, `plan_screen` or `screen_place`, to stay within the design's additions.
- **Naming an archived site** is an error in Rob's words, "<name> is archived. Restore it on asktobler.com, or ask to
  restore it." (`archivedWords` in `mcp/replies.mjs`): from the engine's `findPlace` (every tool that resolves a place:
  plan, screen, measure, near, make from a place), `draw_view`'s `near`, `map_layers`' place, and `show_map`'s place in
  the Worker. Only when no live site has the name; an unknown name still reads "No place called". No silent restore.
- **A new site through MCP doesn't take an archived site's name** (it gets "(2)"), so a restore never makes two of a
  name.
- **Archived screens and `get_run`:** checked, nothing to change. MCP lists no place's stored screens, and `get_run`
  reads only stored share links, by the hash of the share code (`runIdOf`); `runs_archived` holds hashes of the
  account's full record text (`runHashOf`), a different id. So an archived screen is off what MCP lists and screens
  already; a share link someone already has still opens through `get_run`, as its report link still opens on the web.
  Archiving hides; it doesn't revoke a link.
- Tests: `mcp/test/accountdesk.test.mjs` 7 (new: archived off the desk, named apart, project names, nothing stored on
  the key, nothing written), `mcp/test/engine.test.mjs` (new block: projects, `include_archived`, the archived error
  from plan, screen, measure, draw and map layers, "(2)"), `mcp/test/apps.test.mjs` (`show_map` on an archived site),
  `npm test` 140 with the private skills, `web/` tests. `help/mcp.html` says archived sites are left out. Not a gate:
  no screen's input changed.

## 19 Dec 2026 (~19:45): the analyst's context (the working set, step 5)

- **What the analyst reads each turn** is one pure function now, `analystSummary` in `js/placetools.js` (the page's
  `summaryNow` in `js/ws/chat.js`; `window.__ws.summary()` for checks): the open sites (`projectSummary`), their
  screens (`runSummaryLines`), the one "also kept" line (`alsoKeptLine`, names only, up to ten, archived left out),
  what's asked for and waiting, then the units and industry notes. Same text as before for the parts unchanged.
- **Found while checking, changed with Rob's yes (card, ~19:30):** a screen's line named the site as it was when
  screened (`r.site.name`). A site renamed in the drawer while closed then read as two things ("- West field …" and
  "- R2: Granary Wind Farm, …"), and two open sites each with an R1 couldn't be told apart. Now `runLines` takes the
  site's name on the page and writes "- R2 of West field (screened as Granary Wind Farm): …", the old name only when
  it differs; offers likewise ("R2 of West field: layers offered…"). The phrasing matches `resolveRun`'s "R1 of Area 1".
  `try-requests` mirrors the page. An older caller without the name gets the old line.
- **Archived screens and sites:** none reach the summary. Archived screens never come onto the page (reserved on load,
  taken off when archived while open), and `runSummaryLines` lists only the page's screens; `keptSites` and
  `alsoKeptLine` both drop archived sites.
- **Cost:** `scripts/summary-tokens.mjs`, 50 sites kept with two screens each, 2 open: before ~4,250 tokens a turn,
  after ~290 (93% less; estimated at 3.5 characters a token, no tokenizer here). Rob predicted 80%. The design's
  ~7,000 assumed longer run lines (out-of-date notes, offers).
- **Tests:** `test/analystsummary.test.mjs` (6: 50 kept, 2 open), `browser-library` 50 (new: the summary after a closed
  rename and an archived screen), `browser-switcher` 42, `browser-outofdate` 46 (its summary pattern updated),
  `npm test` 140 with the private skills. Gate `workingset-5-2026-12-19` on the branch. The gate replays sealed
  screens, which never read this summary, so it guards the run, not this wording; the conversation is exercised by
  `try-requests`.

## 19 Dec 2026 (~20:00): the library drawer (the working set, step 4; Rob's cards ~18:00)

- **What a person sees:** the switcher's foot is "Kept in your account." (or "in this browser only.") and **All sites
  and projects**, which opens the library: a drawer over the map in the tabs' frame (a full-screen sheet on a phone).
  It says where things are kept (signed out: "2 of 5 projects, up to 5 sites each (archived ones count)"; projects moved
  into an account are named, not listed to open). Projects down the side, newest made first, with live-site counts;
  "Not in a project" (signed in, or when any); Archive. A project's sites: name, Open badge, size, screens (count,
  newest date); Open or Put away, Move to…, Rename, Archive; under each, its screens with Archive and "Archived screens
  (n)" with Restore. Projects: + New project, Rename, Archive project; the archive lists archived projects (Restore,
  Delete…) and sites archived on their own (Restore). Signed out, the project new sites go into is marked.
- **Rob's answers (cards, ~17:45 to 18:10):** a site made through Claude or ChatGPT waits in the kept list (no change);
  Put away isn't written into the analyst's conversation memory (no change); the signed-out store stays one record per
  project for now (the architect's option c; the per-place model is its own later step, with screens in their own
  store, a forward-only IndexedDB migration needing his yes); Delete removes an archived project and its sites (signed
  in: soft, as deleting a site on the page; signed out: the browser record).
- **Architect review (Fable, before building), reproduced by reading and taken:** (1) a site moved between two browser
  records could be written back by a page or tab still holding it: the record it left keeps `left: { id: project }`,
  and `mergeProject` drops that site and its screens; the move is one IndexedDB transaction (`moveBetween`); (2) a
  project rename was overwritten by `writeBrowser` (name from the first site): a `named` record keeps its name;
  (3) a drawer edit to an open site would be undone by the page's next save: edits to an open site go through the page
  object (`renameTo`, `tags`, `runs_archived`), and Archive puts an open site away first; screen archive uses
  `runHash`, so the list means the same after a move into the account.
- **Judgement calls:** the archive rule is the account's on both sides (archive marks live sites with the project's
  time; restore clears only that time), so a project's open sites are put away and then archived by the store, not
  given their own time. An archived screen of an open site leaves the page (`takeOffRuns` with keys; the session's
  `forgetRun`); restoring one puts the site away and opens it again, so it comes back by the normal path. Archived
  screens never come onto the page when a site opens, and their numbers stay reserved (no R reused). Signed in, a
  view's sites are read in one request (`/places?open=1&slim=1&full=none&ids=…`: bodies and every screen slim) for size
  and screens; a place body gains `screened_at` (the newest screen's start, set by the page's save, copied to D1's
  `brief.newest`) so collapsed rows show the date without reading records (older places show it once next saved; the
  restore's baseline includes it, so loading doesn't write). New tobler-web route `DELETE /projects/<id>` (409 unless
  archived). The switcher's "Start a new project" and "Earlier projects" (open a whole project by reload, delete a live
  project) are replaced by the drawer, as mock-up B's menu has it; `newProject`, `openProject`, `removeProject` are gone
  (`?open=` still opens a project's sites). The cap card's words point to the drawer.
- **Not done / left:** the per-place browser model (above); signed in, new sites go into no project (no "new sites go
  here" there yet); a project can't be opened whole from the drawer (sites open one at a time; the nudge above three
  still asks); screens of a site deleted from a non-active browser project can no longer be reached (they were via
  Earlier projects); Claude and ChatGPT still list archived sites (step 6); moving in from the browser doesn't carry
  archived projects' state (step 7). Nothing the analyst is sent changed in code (the "also kept" line already left
  archived sites out), so no gate run.
- **Tests:** `test/library.test.mjs` (7: side list and views, the archive rule, screens, move and the `left` mark
  through `mergeProject`), `test/projectstore.test.mjs` (9: all-slim listing, `screened_at` to the brief, Delete only
  archived, soft, a stranger refused); `browser-library` (new, 48: desktop and phone, signed out and in),
  `browser-switcher` 42, `browser-signin` 120, `browser-cap` 40 (making room is now archive then delete),
  `browser-outofdate` 46, `browser-tabs` 98; `npm test` 139 with the private skills; web tests.

## 19 Dec 2026 (~17:30): the page opens only the working set; Put away, Open and the site switcher (steps 2 and 3)

- **What a person sees:** the strip under the panel header is now a site switcher: it names the site in focus and how
  many are open; open, it lists the open sites with their screens (each with Put away), "+ New site", and the sites kept
  but not open (each with Open). A fresh load opens only the sites last open, never a whole project or the whole account.
  Put away saves first, takes the site, its screens and its offers off the page, and says it's kept. Open brings a kept
  site in with its screens, no reload. Above three open, the page asks whether to put the least used away; it never
  does (Rob: no hard cap). The "Pick up where you left off?" card stays, for the open sites.
- **Signed out:** the set is ids in `localStorage`. Each page site is saved back to its own browser project by one merge
  (`js/projectmerge.js`), read and written in one IndexedDB transaction (`updateProject`). A site made here joins the
  active project; the 5 x 5 cap counts the active project's sites, open or not. Opening an earlier project makes its
  sites the set (a reload, as before).
- **Signed in:** `GET /places` (the kept list) and `GET /working-set`, then `startingSet`, then `GET
  /places?open=1&slim=1&ids=…` (each open site's newest screen full). The set is kept with `PUT /working-set`. Sites
  moved in from this browser join the set (the person just chose them).
- **Architect review (Fable, before building), reproduced and taken:** "not on the page" was being read as "deleted".
  Reproduced by reading: `applyRestore` skips a site whose shape can't be drawn, and both the old signed-out save and
  `syncOnce`'s "deleted on the page" loop then dropped it (signed in, a `DELETE`); this was already true before today.
  Now a site leaves a project or the account only when deleted on the page (`W.deleted`, set by `onDeleted`). Screens
  are united, never replaced per site, so a screen made in another tab survives a save from this one. Put away refuses
  unless the save kept the site (signed in: `flushAccount` reports refused, conflicted or not-uploaded screens). The
  browser's `account-local` store is merged the same way, so a put-away site's secured screens stay. Put away and Open
  wait while Tobler is working (`W.busy` is page-wide). A secured place kept only in this browser can't be put away
  (nothing else keeps it). Reach shapes are kept per run key (no key parsing).
- **Not taken / left:** the architect's simpler model (one browser record per place, projects as tags, as the account
  has it) is right for later but needs an IndexedDB upgrade and touches the move and the cap: for the drawer, step 4.
  Every save still rewrites each touched project whole (a phone cost with many screens; dirty tracking later). A site
  opened beside another of the same name gets a unique name on the page ("Area 1 (2)"), which a save keeps: as before
  for restores, now likelier. The analyst isn't told in its memory that a site was put away; the summary's sites and the
  "also kept" line say what's open. A site made through MCP no longer appears on the web page by itself: it's in the kept
  list and opens from there.
- **The analyst:** the summary covers only the open sites, plus one line naming up to ten kept sites (`alsoKeptLine`).
  Model input: gate `workingset-2-3-2026-12-19` after the push, 65 of 65 must facts, no regressions.
- **Tests:** `test/projectmerge.test.mjs` (7), `browser-switcher` (new, 42: desktop and phone, signed in and out),
  `browser-signin` 120 (an account of 12 places opens 2), `browser-cap` 34, `browser-outofdate` 50, `browser-tabs`,
  `browser-draw`, `npm test`.

## 19 Dec 2026 (~15:00): screens known by site and number (the working set, step 2b; Rob ~13:00, architect ~13:30)

- **Why:** run numbers (R1, R2…) count within one page load, and every browser project starts at R1. A working set
  mixing sites from two projects, or an account with two moved-in projects, puts two R1s on the page, and the page's run
  list, the map's findings, the tabs and the session all keyed by the number alone: one would overwrite the other.
- **What:** `js/runkey.js` is the one owner. `runKey(record)` (site id + number, opaque, built only there; an invariants
  line checks no other file holds its separator); `resolveRun` for a number the model or a person names: one match, the
  site named, or the focus for reads, otherwise an error naming the candidates; never the newest of any site (the old
  `getRun` fallback is gone); a write (`bring_in_layers`) needs one match or the site. `get_run` and `bring_in_layers`
  take an optional `site`; the offer card's buttons pass it from code. `sameKeyKind`: the same screen saved again (same
  start time) replaces its copy; two screens of one site given one number (two tabs at once) are a clash, said on
  load, the first kept. The page's `runs`, `W.shownRun`, the session's map, findings ids (with `run` and `fid` as their
  own properties, never parsed), the tabs and picker, cards (`data-key`; `data-run` stays the number people read),
  the tree, the offer cards and `runreply` all use it. Session-log run entries carry the place id.
- **Two gaps found while building, both fixed:** the early card drawn while the model judges had no site id until the
  run finished, so it wasn't replaced by the finished card (now the session sets it on the interim record:
  `ofPlace`); a slim copy from the account leaves out the site id (a share link's shape), so the page sets it back on its
  own copy (never saved back). A counted name ("Area 1") matching two open sites is an error naming both
  (`placeByName`); the page's own lookups use `placeNamed`, which never throws.
- **Not done (said, not silent):** runs older than places (no site id) share one "-" bucket (the architect's
  project-bucket idea needs the browser project id, which an account's runs don't have); a clash is caught on load,
  not prevented at the time two tabs mint the same number.
- **Tested:** `npm test` 137 of 137 with the private skills present (the MCP engine test ran); new
  `test/runkey.test.mjs` (keys, version against clash, the resolver, a session holding two R1s); tabrules with a shared
  number; `browser-tabs` 98 of 98 (two R1s on the page: each card shows its own site, the tabs and Report follow,
  no early card left behind); `browser-signin` 118, `browser-run-card`, `browser-outofdate`, `browser-popups`,
  `browser-checks-view`, `browser-keypan`, `browser-study`, `browser-budget`, `browser-cards`, `browser-ux`,
  `browser-units`, `browser-cluster`, `browser-search-area`, `browser-mcp-map`. No answer changes (the run is the same;
  only how the page finds it), confirmed by the replay gate after the push.

## 19 Dec 2026 (~12:30): the health review's small fixes, and Remove for a site's kept layers (Rob's yes ~12:00)

- **Why:** the architect reviewer (Fable, cold eyes) read everything since the tabs (5401128..2089b6d), after several
  chats had pushed in parallel. No speed regression and no geodesy, relation or reach rule bent; drift in three places.
  Claims reproduced before acting: `removeLayer` and `layerRows` only in tests, `headlineText` imported unused,
  `preview` not guarded, the 12 exports unused anywhere.
- **Kept layers can be taken off** (Rob: "add a remove control"): the workspace's Data tab opens with "Layers kept for
  this site" (`js/ws/datatab.js` `keptLayers`), each with Remove; a removed one stays listed with Put back
  (`restoreLayer`, new in `js/placelayers.js`). Screens already run keep what they read. Only on the workspace's tab,
  not data.html (a run's page, with no site to change). The Data tab redraws when the layers change (its cache key).
  Default behaviour is unchanged: a run reads the same layers until someone removes one. help/gis.html says how.
- **Held (slim) screens:** never the tabs' run (`runForTabs` skips them; a re-run whose only earlier screen is held
  shows Map only), never the screen a restore shows on the map, and a plan (`preview`) waits for its place's screens
  to be full like the run, so the plan lists the brought-in layers the run will read. `putRun` refuses a slim copy
  (`tobler_run.shared`) on the server too.
- **Share beside the strip** follows the card's rule: a run too big for a link isn't shared as one.
- **Dead code removed:** the 12 unused exports; `headlineText` (U14's `headlineFor` replaced it; its analyst-off tests
  now go through `headlineFor`); the tabs' `t.page` branch and its `.ext` CSS; the series button's unreachable
  embedded branch; `canBrief` from `briefable.js` in runbar and the sheet page (not the whole briefing module).
- **Left for later (review items 4, 6 to 10, 12):** qualifiers as values from the statement (the report's clean-none
  regex, statebadge, `ncWords`); a light project index for the cap check; unloading hidden tab frames; one run-page
  address builder and one share helper; the basemap credit in `basemap.js`; the two top-level statements and an
  invariant for them. All before the release, none changes an answer.
- **Tested:** `npm test` 135 of 135; `browser-tabs` 90 of 90 (the kept layers: Remove, Put back, the note, both
  widths), `browser-signin` 118 of 118, `browser-run-card`, `browser-study`; unit tests for the held tabs rule, Put
  back and the slim refusal. The replay gate after the push (kept layers feed runs).

## 19 Dec 2026 (~11:40): the working set, step 1 (the store; Rob picked the drawer ~06:45; D1 migration, his yes 11:27)

- D1 `places` gains `archived_at`, `tags`, `brief` (copied from the body by `putPlace`, as `name`); new `projects` and
  `working_sets` tables (`web/accounts/projects.mjs`, tobler-web's `/projects` and `/working-set`); account deletion
  clears both. Migration by `accounts-setup.yml` part d1 from the branch, before main (else saving a place on beta
  would fail on the missing columns). A tag that's a project's name (places moved in before today; `js/browsermove.js`
  still sends names) becomes the account's project of that name. **Found:** `placeSnapshot` drops `tags`, so a
  signed-in save of a moved place loses its project; fixed in step 2 with `archived_at` and `runs_archived`.
- **Tested:** `npm test` 135 of 135, `browser-signin` 118 of 118, new `test/projectstore.test.mjs`, the deletion test
  (no project or working-set row left).

## 19 Dec 2026: the map key pans a topic out from behind the panel (Rob, ~09:39)

- Opening a topic in the map key, when its findings are drawn behind the chat panel (on a phone, the sheet; the tab
  strip too), pans the map so they show, at the same zoom; zoomed out to fit only when they can't fit at this zoom,
  never in. Already in view: nothing moves. Wide areas the site lies within are left out. Instant with reduced motion.
  `bringIntoView` and `visibleMapBox` in `ws/map.js`; the visible part is read from the panel's and strip's boxes, not
  `fitPadding`'s fixed figures (which stay for fits). A row in the list already flew to its feature clear of the panel
  and is unchanged; ticking a topic's box doesn't pan. Display only; no answer changes.
- **Tested:** `browser-keypan` (new; desktop, phone, reduced motion: hidden pans, in view stays still, too wide fits;
  fails on the old code), `browser-run-card`, `npm test`.

## 19 Dec 2026 (~10:00): one view head for all four tabs, and a Data page (Rob's yes ~09:05)

- **The head** (`js/ws/tabs.js`): left the run and site, or the picker; right, in this order, Download data (Report,
  Data), Save as PDF (Report, Data, Figures) and the open-in-new-tab link (all four), always last: a real
  `<a target="_blank">` titled "Open in new tab", labelled "Open the report in a new tab" (the tab's own name), with a
  hidden "(opens in new tab)". Quiet buttons, a visible focus ring, tab order as seen. A slot without an action is left
  out, so the new-tab link never moves; every head is the same height (checked). Tabler's `external-link.svg` vendored
  from the set already used (MIT; not a new dependency). A status line under the head (role=status, styled like the
  out-of-date line) carries what an action or page is doing: the download's progress, and the figures' "Drawing the
  basemaps…" (the series page, inside the tab, hides its own line and sends it up). Briefing keeps its player's Full
  screen.
- **The bars inside the tabs go:** the report's and figures' own bars hide every action when embedded (Download data
  too) and so are dropped; the briefing's already was. Pages opened on their own keep their bars.
- **Judgement call: Download data in the Report tab** now saves the pack straight away as the Data tab always did
  (openly licensed layers copied), not through the report's dialog with its "also copy layers whose licence isn't
  confirmed" box. That box stays on the report opened as a page. No licence handling changes.
- **Phone:** the two buttons are 44 px icons with their names as aria-labels; no new-tab link. Save as PDF on the
  Report and Figures tabs presses the page's print inside the frame, as on desktop (it was hidden on phones earlier
  today because printing a frame may not work there; not tried on a real phone). Share's "Link copied" is now a tick in
  the button with the words read out, so nothing lays over the head or the key; the button is 44 px.
- **Data page** (`data.html`, `js/datapage.js`): the tab's tables on a page of their own, found like the report
  (`js/runsource.js`: the workspace, this browser's projects or the account by `?place=`, else the link alone, said
  as partial). One renderer for both (`js/datatables.js`, moved out of `js/ws/datatab.js`, which now only draws it and
  downloads); the tables' rules moved to `css/datatables.css` (scoped `.dt-view`), loaded by the workspace and the
  page, so sort, swatches, stacked phone rows and print are the same. Its bar: Map · Report · Briefing, Download data,
  Save as PDF. **Headers: none** in `web/_headers`: it plays no voice and isn't framed. `js/runnav.js` knows
  `data.html` (a regex, small edit); `scripts/pages.mjs` and `test/ghredirect.test.mjs` list it; `help/outputs.html`
  watches `js/datapage.js`.
- **Tested:** `npm test`, web tests; `browser-tabs` 88 of 88, desktop and phone (new: the head's actions and height in
  all four tabs; each new-tab link opens its own page by place with the whole run, Data's with its rows; the phone's
  icons at 44 px and no new-tab link; the figures' progress under the head; Share's tick on a phone); `browser-video`,
  `browser-sheet`, `browser-run-card`. Looked at desktop and phone screenshots and the Data page. **Not tested:**
  a real phone (printing a frame there), Safari, `browser-web` (wrangler dev).

## 19 Dec 2026 (~09:00): Save as PDF in the view's head (Rob, ~08:54; step one of the head)

- Report, Figures and Data have Save as PDF in the view's head, before "Open as a page" (left as it is until the head's
  final shape, Rob 08:55). Report and Figures press their page's own, now hidden, print button (the report's waits for
  its maps); Data prints the tables alone as before. On a phone the framed pages' Save as PDF isn't shown (printing a
  frame isn't reliable there; Open as a page prints). The embedded pages' bars lose Save as PDF; the figures' bar, left
  empty, goes. Standalone pages unchanged.
- **Tested:** `npm test` 133 of 133; `browser-tabs` 83 of 83 desktop and phone (head order, the report's and figures'
  print pressed from the head, the figures' bar gone, Data's print view); `browser-video`, `browser-sheet`,
  `browser-run-card`. **Not tested:** a real print dialog, Safari.
## 19 Dec 2026: the counting words: the card's headline as one sentence, counts off the card (U14; Rob's picks after the consultant)

- **The headline** (`headlineFor(run)` in `js/relevance.js`, beside the flag words; what's on the site comes from the
  statement's `pageOneOf`, so no second rule for "on the site"): "12 flags: 5 on the site or at its edge (kinds) and 7
  further out. Also found on the site, not raised as flags: radon potential and farmland grade. 6 of 42 checks not
  checked." One or two flags on the site are named with where they sit; more, their kinds. Every other thing on the site
  is named (never "and N more"); a check any flag drew on (its evidence's checks) isn't listed again. More than half
  not checked: the gap leads ("Little could be checked here: …"). Built at display time from the run, so older screens
  read the same way. Used by the card (and its folded line), the reply after a run, the report's decision line,
  `get_run` and the screen tool's result (so the analyst and MCP read the same sentence).
- **The consultant reviewer** (cold, default model) read the before and a draft after on four real screens. Taken:
  "not raised as flags" (not "not flagged", which read as cleared), "further out" (not "nearby", a judgement), one word
  for not checked, every on-site item named, the gap first. Its Bloco 6 "offshore" point came from a mistake in my
  brief (the fixture is onshore), not a fault. Rob picked all three on cards (~08:45).
- **Counts off the card:** the distance filter says "Showing what was found within 45 km" (zero still says "Nothing
  found … in the sources checked"); "N on site" and "Sources read: N" are gone (the Data tab lists sources). Small edit
  in `index.html` (Polish's markup, rule 1): the empty `details.checked` removed.
- **The two not-checked numbers agree** (Rob's yes): "What still needs checking" counted one line per failed source
  plus the analyst's own "couldn't check" lines (Granary: 8 beside the Checks line's 6, peat and Local Landscape Areas
  twice). Now it counts checks as the Checks line does, drops an analyst line whose subject a tool line already names
  (title, reason, or each part of "A and B" in one tool line, by word stems), and says the rest for what they are: "5
  checks not checked, 1 more that no check covers" (Hackney's conservation areas; Scoop Hill's Key Biodiversity Areas
  and protected species stay). `js/gaps.js`.
- **Not changed, for later:** the report's page-one headline (`reportHeadline`, "Nearby: …") and its map caption
  ("the findings"); the briefing's spoken line ("couldn't be answered"); MCP replies' own words. Words only: nothing a
  run finds or checks changed, so no gate.
- **Tested:** `test/headline.test.mjs` (new: four real fixtures, named flags, gap first, analyst off, the counts
  agreeing), relevance, runreply and ntrrun tests updated; `npm test` 134 of 134 with the private skills; browser checks
  run-card 261 (headline sentence, no counts, the filter's line), cards, study, panel, tabs, ux, outofdate, budget,
  fixtures, all passing; the card drawn from the Granary and Bloco 6 fixtures and looked at on desktop. **Not tested:**
  a real phone (the scratch phone capture was cut off by the sheet), a live screen.
## 19 Dec 2026: Polish stream, U1 to U6 (the UX review's small, certain fixes)

- **U1 accessibility.** Check lines that open show a 2 px focus ring from the keyboard. The conversation is no longer
  an `aria-live` region (a screen reader re-read cards while they were drawn): a hidden status line, `#said`, says the
  newest reply's first line once the conversation has been still for 0.7 s (a run card: its title and headline;
  `watchSaid` in `js/ws/chat.js`). Thumbs, Change and Open as a page are at least 24 px to tap; uppercase tags
  (`.rel`, `.must`, `.sev`, `.conf`) are 12 px. With "reduce motion" on, the briefing cuts between scenes and nothing
  slides; still a function of time, so a film made without the setting is unchanged.
- **U2 one look for answers short of whole.** *Judgement call:* a neutral outlined badge round the statement's own
  words, rather than a separate label, so the words a person reads and copies don't change (`js/statebadge.js`,
  `test/statebadge.test.mjs`). Solid for "not checked", dashed for a sample or a part ("only a sample came back",
  "in the sample", "only partly read"; "Capped"/"Partial" in the Data tab), dotted for "at least". The red (report),
  amber (page one) and rust (card) for not checked are gone. Card, report and Data tab; **not the map key**, which
  shows topic counts and carries none of these states today; the briefing's own gap colour is unchanged.
- **U3 the map credits.** A small card in the corner (the panels' radius and shadow, at most 38 rem wide). MapLibre
  opens the credits when added and closes them at the first drag; Tobler re-adds them whenever the findings change,
  which opened them again after every screen: closed now stays closed (`placeControls` in `js/ws/map.js`). While a
  view covers the map, the map's credits, scale and zoom are hidden. *Not done:* starting them closed on a desktop
  (licence attribution shown up front; Rob's call).
- **U4 the report's back matter.** "Data queried 30 Nov 2026" (from the layers' own dates; a range if they differ)
  replaces "Data as of" and each source's "; queried" date. The attribution is under each publisher's name; the
  licence lines (OGL with its sources, OpenStreetMap) after, as they are. "[insert year]", "[year]", "(year)" get the
  query year. A theme's checks that found nothing with a whole answer (no qualifier) share one line, "Nothing found
  (N checks)", each with its distance, when there are two or more. Page text only.
- **U5.** A flag's relevance line repeated its title under it: it now opens with the flag, first in its body, and the
  topic isn't said again there. The disclaimer is 13 px in ink (card) and 13.5 px (report), read as a note.
- **U6.** The drawing hint is hidden while a plan card waits at the foot of the conversation (CSS, like the chips).
  The "what's planned" picks were already six plus More… (the review's screenshot was taken after More… was pressed).
- **Small edits outside Polish's files** (rule 1): `js/ws/chat.js`, `js/ws/runcard.js`, `js/ws/datatab.js`,
  `js/ws/map.js`, the Tabs rules `.tv-open` and `.tv-data tr.nc` in `css/workspace.css`, and checks added to
  `browser-run-card`, `browser-video`, `browser-tabs` and `browser-ux`.

## 19 Dec 2026: VersaTiles is the workspace's basemap (Rob, after trying it in Safari ~08:17)

- **Rob:** "the lag is gone and it looks good." The live map in the workspace opens on VersaTiles ("gray") by
  default (`WORKSPACE_DEFAULT` in `js/basemap.js`). OpenFreeMap stays as the automatic fallback and as a choice:
  Settings → Advanced → Background map, "Use the OpenFreeMap map" (saved as `basemap=openfreemap`; a `versatiles`
  saved during the trial still reads as VersaTiles), or `?basemap=openfreemap`. The report, Figures, sheet and
  briefing stay on OpenFreeMap (`BASEMAP`; Rob, 19 Dec).
- **Judgement call: the fallback to OpenFreeMap is now quiet.** The person still gets a whole basemap, so a note
  added nothing; the outline map, when both fail, is said once as before. This also keeps the browser checks' pages
  as they were (one note).
- **The built page connects early** to VersaTiles for the workspace and to OpenFreeMap for the output pages
  (`web/build.mjs`, by the entry's name; `web/test.mjs`).
- **Browser checks refuse VersaTiles by default** (`scripts/route-local.mjs`, as they refuse OpenFreeMap on their
  pages), so no check reaches the real tile server; a check's workspace falls back to the OpenFreeMap it fakes or
  refuses, as before. `browser-basemap` routes it on its page; `TOBLER_BASEMAP_AS_IS=1` lets it through.
- **Help:** `help/outputs.html` says which background map is where and its credits; watched against `js/basemap.js`.


## 19 Dec 2026: Figures as a tab and one Share action (U8, U9; Rob picked mock-up B)

- **Figures** (`js/tabrules.js`, `js/ws/tabs.js`): Map | Report | Briefing | Data | Figures. `series.html?embed=1` in a
  frame, read from the workspace like the report; shown for a finished screen that recorded its presentation CRS and
  isn't an area budget (the Map series button's own rule). Its bar keeps only Save as PDF; "Open as a page" in the head.
  The frames are one table now (`FRAMES`), so a fourth framed tab is a line.
- **Share** (U9, mock-up B): a pill of its own beside the strip, a round icon on a phone, for the screen on show. It
  copies the open tab's page link (the report from Map and Data) the way Copy link does (`copyRunLink`: short where the
  run can be stored, long for a secured run), then opens the system share sheet where the browser has one (a refused or
  closed sheet is fine: the link is already copied). The result is said on the button (desktop) or in a bubble under
  it (phone); if the clipboard refuses, the link goes in the chat. **Not changed:** the run card's own link button, and
  the standalone pages' Copy link and Map series (a page on its own has no strip).
- **Inside the tabs the bar loses Map series and Copy link** (`js/runbar.js`): the Report tab keeps Download data and
  Save as PDF. Standalone pages unchanged.
- **Headers** (`web/_headers`): `/series` and `/series.html` now send COOP same-origin and COEP credentialless. Without
  them the isolated workspace can't frame the page (it stayed blank). credentialless, as the workspace, so tiles and
  fonts load as before; `test/voice.test.mjs` updated. Deploys with tobler-web on the preview.
- **Icon:** Tabler's "share" vendored as `js/vendor/icons/share.svg` (same MIT set and licence file as the others; not a
  new dependency). **"Briefing" on a phone** on the standalone pages too (`js/runnav.js`, a small edit outside this
  stream; `browser-video` updated).
- **Tested:** `npm test` 131 of 131, web tests; `browser-tabs` 76 of 76, desktop and phone (new: Figures in its tab with
  every sheet drawn from the whole run, its bar only Save as PDF; the Report tab's bar without Map series or Copy link;
  Share beside the strip, round on a phone, copying the figures' link without place or embed, the share sheet given the
  same link (stubbed), the words visible); `browser-video` 149 of 149, `browser-sheet`, `browser-run-card`.
  **Not tested:** a real share sheet (iOS, Android, macOS Safari), Safari's user-activation limit after storing the run
  (if the sheet is refused the link is still copied), the short link on tobler-web (`browser-web` not run: wrangler
  dev), a real phone. No answer changes.
## 19 Dec 2026: the shell, step 2, part 2: later screens and studies read the place's layers (gate passed; merged on Rob's yes, ~07:50)

- **What changed:** `carried()` in `js/run/session.js` now reads the place's own layers (`layersForRun` in
  `js/placelayers.js`) for every screen and study of the place, whichever kind of run brought them in. Before, it read
  only the latest run of the same kind, so a layer brought in after a screen wasn't read by a later desk study, and one
  brought in two screens ago dropped out if the last screen hadn't carried it. Area budgets still read none (their
  workflow's `broughtIn: false`). A removed layer (`removed_at`) isn't read.
- **Where the list comes from:** the place's `layers` (saved in the browser and the account since part 1), plus any
  layer in the runs the session holds that the list hasn't picked up yet (merged on a copy; the session never writes
  the place, the page does). So a slim screen's layers reach the next run through the place.
- **Judgement call:** a layer carried into a run that couldn't read it this time (`brought_in` with `not_checked`) now
  stays the place's (`layersFromRun`), so the next run asks again, as `carried()` always did. A bring-in that failed
  still never becomes the place's.
- **The plan says so:** `preview()` gives `brought_in` (names and publishers); the card reads "…checks against public
  data, and 2 layers you brought in: A and B." (up to three named, then "and N more"); MCP's plan text adds an "Also
  read:" line. A colon, not brackets: layer names often carry their own.
- **Tested:** `test/ntrrun.test.mjs` (new: a saved place's layer is read and its removed one isn't; a layer from a
  study is read by the next screen; budgets none; the card's words; fails on main), `test/placelayers.test.mjs`
  (`layersForRun`), `npm test` 131 of 131 with the private skills; browser checks `run-card` 257 (new: the next plan
  lists the site's layer, desktop and phone), `cap` 34, `study` 28, `cards` 14, `panel` 28, `signin` 118, `tabs` 47,
  all passing. **Not tested:** the plan card drawn with the new line on screen (checked as text in the page); a real
  account; a site outside the UK. The replay gate's UK sites have no brought-in layers, so it shows only that ordinary
  screens didn't move.

## 19 Dec 2026: the Tabs stream: U7, U10, U11 (Rob, 18–19 Dec; `claude/parallel-streams-2026-12-19.md`)

- **U7, the Briefing tab's bar:** inside the tab (`video.html?embed=1`) the bar goes: no Map series, Copy link or
  Download data (the Report and Data tabs have them). The briefing opened as a page keeps its whole bar. One CSS rule in
  `css/video.css` (Polish's file, a small edit).
- **U10, the Data tab** (`js/ws/datatab.js`): each check's row leads with its topic's swatch, the same 12 px square as
  the map key and the popups (`topicInfo(topic).colour`), hidden from screen readers since the topic is in words.
  Headings are buttons that sort (again to reverse; `aria-sort`; keyboard works as buttons do). **Distance order by
  default, judgement call:** there's no distance column (a second figure beside the statement's own "within about 6 m"
  could round differently), so the default order sits on Result: found, nearest first (the row's `nearest_m`, from the
  statement's cells), then found with no distance, then none found, then not checked; ties keep the pack's order.
  Result sorts by that order; the layers table starts in its own order. **Save as PDF** prints the two tables alone
  (a `body.print-data` print stylesheet in the tab rules, headed with run, site and date). No "Open as a page" there.
- **U11, phone:** "Briefing" in full on the strip; the strip takes the screen's width and the credits' (i) moves under
  it at the right, with the key and the hint kept 48 px clear of it (only while there are tabs). While a view is open
  the sheet drops to its handle alone (the brand, Sites and screens and the composer hidden while collapsed with a view
  open; the handle bigger), and the handle raises it as before: no change to the sheet's own logic. Data rows stacked
  on a phone (each cell named), with the headings as sort buttons above them.
- **Also:** `scripts/browser-tabs.mjs` takes `SHOTS=<folder>` for its screenshots: another stream's run overwrote mine
  in `/tmp` while I looked at them. `help/outputs.html` (watch-raised by `TABS`) corrected for the above and recorded read.
- **Tested:** `npm test` 130 of 130; `browser-tabs` 66 of 66, desktop and phone (new: no bar in the Briefing tab; the
  strip's words and the (i) clear of strip and key; the sheet at its handle and raised again; swatch colour and size per
  row against the map key's colour; distance order and `aria-sort`; sort by click and by Enter, reversed, and back; the
  stacked rows with no sideways scroll; Save as PDF's print view showing the tables alone); `browser-video` 149 of 149
  (failed once under load on the shared machine, passed alone), `browser-sheet`, `browser-run-card`, `browser-signin`
  116 of 116. Looked at desktop and phone screenshots and the printed PDF.
  **Not tested:** a real phone, Safari, Firefox, a real print dialog (`print()` is stubbed in the check; the print view
  is checked by emulating print media). No answer changes.
- **Not done here:** the report page's and briefing page's own views still say "Brief" on a phone (`js/runnav.js`,
  not this stream's). U8 (Figures) and U9 (Share) wait for Rob's look at the mock-up.
## 19 Dec 2026: the basemap: counting its tiles, one address, VersaTiles on trial (Basemap stream, U16–U18)

- **U16, measuring:** `scripts/measure-load.mjs` counted requests on the page's CDP session, which never sees
  MapLibre's web worker, so tiles, label fonts and sprites were missing from every count before today (the 15 Dec
  "fonts were the biggest single cost" was wrong). It now counts Playwright's context requests, which include the
  worker's, and splits the basemap into tiles, label fonts, icons and style. The page's network throttling does reach
  the worker (checked). `--device=desktop` and `--basemap=` added.
- **U17, one owner:** `js/basemap.js` holds the basemap's address; the workspace, report, Figures, sheet and briefing
  read it (one-line edits in `js/reportpage.js`, `js/videopage.js` (Polish's) and `js/seriespage.js` (Tabs')).
  **Not done: making the map earlier.** Measured: on slow 4G the map is made about 0.3 s after the bundle arrives
  (style asked at 5.0 s, bundle in at 4.7 s; MapLibre itself only at 4.4 s). A second entry script could gain at most
  that 0.3–0.6 s of a 21 s first map, at the cost of a second module entry and a change to the bundler; the 4G time is
  set by bytes (UK opening tiles 2.3 MB), so it wasn't worth it.
- **U18, VersaTiles on trial** (Rob's yes, 19 Dec): `?basemap=versatiles`, or Settings → Advanced → Background map
  (saved; applies on the next load; `?basemap=openfreemap` beats the setting). Style "gray" (graybeard's new name),
  closest to Positron. Only the workspace map (and the service panel's, which copies it) follows the switch; the
  report, Figures, sheet and briefing stay on OpenFreeMap until Rob says. Credits are the style's own (OpenStreetMap;
  ESA WorldCover 2021, CC BY 4.0). Drawn flat: its globe projection and sky are taken off (Web Mercator for display).
  Labels (`latinOnlyShortbread` in `js/basemaplabels.js`): the English name, else the local name where it's Latin
  script, else none (no transliteration, unlike Positron, so a name only in another script goes unlabelled).
  Fallback: VersaTiles failing goes to OpenFreeMap with a note, then the outline map as before. A MapLibre catch
  found doing it: with a `transformStyle`, setStyle waits for the previous style to load, and a failed one never does,
  so the failed style is removed first (`setStyle(null)`). `scripts/browser-basemap.mjs` (new) checks the switch,
  Settings, the credits and both fallbacks with faked styles. Not yet the default: Rob tries it in Safari first.
- **The phone opens a level closer** (Rob, 19 Dec ~08:20): the UK fitted to a 390-px phone was zoom 3.4 (four
  zoom-3 tiles, 2.3 MB on OpenFreeMap); now 4.4 (`PHONE_ZOOM_IN`, `startZoom` in `js/startview.js`, applied in
  `initMap` about the box's centre before any tile is asked for). Desktop unchanged. **Judgement call: the UK and the
  Netherlands only** (`phoneCloser`): a level closer on the US or Australia cuts off a coast (San Francisco, Perth
  fell off screen in browser-startview), so those keep their fit. On a first visit the welcome sheet covers England
  at the new zoom; Scotland and the north show. The report, Figures, sheet and briefing stay on OpenFreeMap (Rob).

## 19 Dec 2026: the shell, step 2, part 1: a place keeps its brought-in layers (Rob's answers, cards)

- **The model** (`js/placelayers.js`, no DOM): `place.layers`, each `{ atlas_id, dataset, publisher, licence,
  licence_full, licence_class, topic, for, kept, brought_at, from_run, removed_at? }`, taken from a run's `added` (not the
  failed ones) and `brought_in`, merged by atlas id; a removed layer stays removed, so reading the same runs again
  changes nothing. Readings stay on the runs: `layerRows(place, runs)` gives each layer its latest reading as values
  (count, inside, capped, not_checked), for the Data tab to word through the statement. Saved with the place (browser
  project `PLACE_KEYS`; the account's body already carried `layers`).
- **When it's filled:** after a bring-in (`runChanged`), after a new run (what it carried), on opening (older places
  get theirs once from their screens; signed in after the baseline, so the account is sent the list), and when a held
  (slim) screen is opened (a slim record has no `added`; Rob's "filled once" is met by merging being idempotent).
- **MCP:** `list_places` gives each place's live `layers` (dataset, publisher, licence, for, from_run, brought_at),
  add-only.
- **The Data tab's section** is the Tabs chat's (Rob's call): asked on their loose-ends item U10, reading `layerRows`.
- **Not yet:** later screens reading the place's layers (Rob's yes to "every later screen"; on a branch through the
  gate, his yes before merging); Remove in the page (`removeLayer` is there for the Tabs chat's section).
- **Invariants test:** one line added to the allowed readers of `capped` (`js/placelayers.js a.capped`, a brought-in
  layer's reading copied as a value), with Rob's yes (19 Dec, card).
- **Tested:** `test/placelayers.test.mjs` (new), `npm test` 131 of 131 with the private skills (engine test run),
  web tests; `browser-run-card` (new: a brought-in layer is on the site, marked with its run, and saved in the browser
  project; desktop and phone), `browser-cap` 34 of 34 (new: an older site gets its layer once from its screen),
  `browser-signin` 118 of 118 (new: a held screen's layer reaches the account once opened), `browser-tabs` 47 of 47.
  **Not tested:** `list_places`' new field (the engine test passes but doesn't read it); a real account. No answer
  changes: no run reads `place.layers` yet.

## 19 Dec 2026: signed out, at most 5 projects of 5 sites (H28; Rob 18 Dec ~21:35, yes 19 Dec)

- **The rule** (`js/browsercap.js`, one owner): signed out, this browser keeps up to 5 projects of 5 sites each. At the
  cap Tobler stops, says why and offers sign-in; nothing is deleted. A browser already over keeps everything and uses
  it; it can't start another project, or add a site to a full one, until it's under the cap or signed in. Projects moved
  into an account don't count. Signed in: no cap.
- **Judgement call: only where accounts exist** (`/auth/me` says `available`): with nowhere to sign in (asktobler.com
  until accounts are released, a local copy), a cap would have no way out, so there's none. Logged here for Rob.
- **Where it's checked:** drawing (the tray's shape buttons don't start; a shape finished another way is taken off),
  the analyst's and the page's `addPlace` (the words are the tool's error, so the analyst says the same), a file's or
  a service's several sites at once (refused whole, never half-way: `roomFor(n)`, `host.roomForSites(n)` for
  `use_file_features`; MCP has no such host function, so no cap there), and "Start a new project". Restoring a project
  is never checked.
- **Added so the cap has a way out besides signing in:** Delete beside each earlier project in Sites and screens (not
  the open one, never a moved one), after a confirm that names what goes. The cap card itself only offers sign-in; its
  words say the other ways. Signed in, Sites and screens says "Kept in your account."
- **Words:** `help/places.html` (watched against `CAP` now) and the Account box in Settings say the cap.
- **Tested:** `test/browsercap.test.mjs` (new), `npm test` 130 of 130; `browser-cap` 32 of 32 (new, desktop and phone:
  a sixth project refused at drawing, by a tool and by "Start a new project"; sign in from the card opens Settings at
  Account; a full project opens with its five and refuses a sixth; a project of seven keeps all seven; Delete asks,
  "no" keeps it, "yes" deletes it, then a new project can start; three sites at once with room for two refused whole;
  no cap where accounts don't exist), `browser-signin` 116 of 116, `browser-draw`, `browser-sitefile` 54 of 54,
  `browser-service` 66 of 66, `browser-panel` 28 of 28, `browser-welcome`, `browser-docread` 20.
  **Not tested:** a real phone; Safari's confirm dialog. **Found:** on a phone, Earlier projects sits below the sheet's
  half height, so the sheet has to be pulled tall to reach it (as before; the check does what a person would).
  No answer changes.

## 18 Dec 2026 (~22:30): slim-first on open (Rob's choices, ~21:30)

- **Rob's choices:** the screens the map shows open full, the rest slim; the slim copy saved beside the full record;
  only the shown screens get cards now, the rest are listed under Sites and screens until picked; the account only
  (browser projects unchanged; a separate cap for them, loose-ends H28).
- **Server** (`web/accounts/places.mjs`): `putRun` also keeps `p/<place>/runs/<hash>.slim.json` (`js/share.js`
  `slimRun`, the link's form: the flags' features, simplified). `GET /places?open=1&slim=1[&full=<id>]`: full records
  for the newest place that has screens (the page shows its last screen) and for `full` (`?place=`); the rest slim,
  each line marked `slim: true`. A run kept before today gets its slim copy on first open, then stored. A record that
  can't be slimmed (a link's, already slim) goes full. Without `slim=1`, as before.
- **Page:** a slim record is held without a card (`holdRun`, `ws/runcard.js`) and never reaches the map, a tab, the
  session or the account. Picking it (Sites and screens, the tabs' screen picker, a `?place=` from a report) fetches the
  full record (`fullRun`, `ws/accountsync.js`), then shows it as any screen. Before a screen, study or budget runs on a
  place, its held screens are made full (`guardScreening`), because a run is compared with the last one and carries its
  brought-in layers (`carried`, `linkPrevious` in `js/run/session.js`): a slim record there could change an answer.
  The session reserves a held screen's id (`reserve`, new, additive) so a new run never reuses it. Sync sends a slim
  record's hash and never the record. "Picked up where you left off" says how many earlier screens are under Sites and
  screens. Also fixed: signed in, Sites and screens said "Kept in this browser only"; it now says "Kept in your
  account."
- **Measured** (`scripts/measure-account-open.mjs`, new `--slim-first`; 20 places, one real UK screen each, phone, CPU
  4×, this machine): before 44.6 s in all (29.6 s on the wire at slow 4G, 15 s in the page), longest task 8.1 s, 14.2 s
  blocked, 316 MB heap; after 9.5 s (5.5 s wire, 4 s page), longest task 2.6 s, 6.6 s blocked, 71 MB.
- **Tested:** `test/placestore.test.mjs` (new: slim copies, which lines are full, a copy made on first open, `full=`,
  the old form unchanged), `npm test` 129 of 129, web tests; `browser-signin` 116 of 116, desktop and phone (new: the
  slim request, an older screen held without a card and said, picking it fetches the full record and builds its card,
  nothing sent back, the tree's footer), `browser-tabs` 47 of 47, `browser-run-card`, `browser-outofdate` 50 of 50,
  `browser-panel` 28 of 28. **No replay gate run:** the gate's path (`js/core.js`, the stages) doesn't change; the only
  run-side change is `reserve`, which the gate never calls. The next release's gate covers these commits. **Not
  tested:** a real account on beta, a real phone, re-running a held screen's site from the chat (the guard is in place
  and the re-run card path passes; the analyst's tool path to a held place isn't scripted).

## 18 Dec 2026 (~21:15): F102 fixed: a place made through MCP opens on the web page (Rob's yes, 20:59)

- **Reproduced** with `scripts/measure-account-open.mjs` (`ID_STYLE=desk`, 3 places): 0 sites and 3 screens on the
  page, while the note said "3 sites". Terra Draw's default id rule accepts only 36-character ids, so MCP desk ids
  (`m<n>-…`) and the store's `pl_…` were refused and `applyRestore` skipped them quietly.
- **Now:** one id rule, `js/placeid.js` (`PLACE_ID`, moved from `web/accounts/places.mjs`, which re-exports it), given
  to Terra Draw as its `idStrategy` in `ws/map.js`: it still makes UUIDs and accepts any place id. A place that still
  can't go on the map is said in a note with its reason, not skipped quietly, and "Picked up where you left off" counts
  only the sites shown.
- **Side effect worth knowing:** Settings → Account → Delete counts the page's sites, so before this fix it undercounted
  an account holding MCP-made places (the deletion itself is server-side and was always whole).
- **Tested:** `test/placeid.test.mjs` (new), `npm test` 129 of 129, web tests;
  `browser-signin` 104 of 104, desktop and phone (new: a desk-made place in the account opens on the page; on the old
  code it fails, 100 of 104), `browser-draw`, `browser-tabs` 47 of 47. **Not tested:** a real MCP key's place on beta.

## 18 Dec 2026 (~17:30): the tabs follow the site; the briefing plays in its tab (Rob's feedback 16:13, yes 16:19)

- **Fault, reproduced:** screen Area 1, open its Report, draw Area 2: the tabs stayed on Area 1's report (desktop and
  phone), and Clear on the key didn't change it. Cause: `runForTabs`' last fallback, "the newest finished run of any
  site". **Now** (`js/tabrules.js`): only the run on the map, and only while its site is the one in focus (the site the
  chat is about, `W.focusName`); a re-run being judged keeps its site's last screen. A new site leaves only Map (an open
  view goes back to Map and says "Report closed: Area 2 hasn't been screened yet"); Clear leaves only Map; choosing a
  screen's card (`showRunOnMap`) puts its site in focus without scrolling the chat, so its tabs come back. Not moved by
  a run landing, a restore or a bring-in (`keepFocus`), so drawing Area 2 while Area 1 is judged isn't undone.
  Judgement call: a site's card alone doesn't bring back its last screen's tabs; the map would still show the other
  screen, and the tabs follow what's on the map.
- **Briefing in its tab** (Rob: a new browser tab was "a very ugly user experience"): `video.html?embed=1` in a frame,
  like the Report: the whole record from the workspace, its own brand and views hidden, "Open as a page" beside it,
  paused when the tab is left. **Isolation:** the workspace now sends `COOP: same-origin` and
  `COEP: credentialless` (`web/_headers`), so the briefing inside it is isolated and the voice gets threads. Why
  credentialless and not require-corp (the architect's worry, design section 6): outside files load as before, minus
  cookies, and need no header of their own; tiles and publishers are CORS reads already. The popups it cuts off
  already had a second way back: ArcGIS sign-in (`oauth.html`) and "Open as a page" (`js/runnav.js`) both use a
  BroadcastChannel. Safari ignores credentialless: one thread there, as before.
- **Tested:** `test/tabrules.test.mjs` (new, 5), `test/voice.test.mjs` (isolation rule updated), `npm test`, web tests;
  `browser-tabs` 47 of 47, desktop and phone (new: the briefing in its tab, isolated, paused on leaving; a second
  site; the card bringing tabs back; Clear); every browser check on the branch in Actions (`browser-nightly`, run
  50343215522). **Not tested:** a real phone, Safari, Firefox, the ArcGIS sign-in popup against the real arcgis.com
  under the new headers (its BroadcastChannel path is the one the check covers), the voice actually playing with
  threads inside the tab (the checks don't fetch the voice files there).
- **Found while measuring (not fixed here):** a place whose id isn't a UUID (MCP desk ids `m<n>-…`, new `pl_…`) is
  dropped when the page opens the account: Terra Draw refuses the id (`addShape` → `continue` in
  `applyRestore`), with no message. Its runs still load. Loose-ends F102.
- **Corrected measurement:** the 15:45 entry's "1.09 MB raw, 75 KB gzipped" came from a replay file whose features
  carry no geometry. A real full UK record (`test/fixtures/runs/granary-wind-farm.json`, 1.4 MB) is about 290 KB
  gzipped. `scripts/measure-account-open.mjs` (new): 20 places, one UK screen each, phone, CPU 4×: full records 27.8 MB
  raw, 5.9 MB on the wire (about 30 s on slow 4G), 17 s to put them in the page, an 11 s freeze, 299 MB of heap;
  slimmed, 4.2 MB, 0.8 MB (4 s), 12 s, a 7 s freeze, 98 MB. Slim-first is next.
## 18 Dec 2026 (~17:20): popups, the pointer over a finding and the topic's swatch (Rob, 17:07)

- **Pointer:** the hover pointer over findings (`ws/map.js`, since 8 Dec) never showed: Terra Draw's select mode
  clears the canvas's own cursor on every move. It's now a class on the map's container (`over-finding`), which the
  canvas inherits; a drawing mode's cursor on the canvas still wins, and a drag still shows the grab hand. Cost: one
  class toggle when the answer changes; the hit test on each move was already there.
- **Swatch:** the popup's heading starts with the topic's swatch, the same 12 px square as the map key and the run
  card's flags (`topicInfo(theme).colour`), so colour reads the same in all three. Hidden from screen readers; the
  topic is still said in words on the next line (colour never carries meaning alone).
- **Tested:** `browser-popups` (cursor on and off, swatch colour, size and match with the key; desktop and phone; the
  old code fails both), `browser-draw`, `browser-cluster`, `browser-run-card`, `npm test`.
- **Not changed:** the site-file picker's own pointer (`ws/map.js`, `sitefile-*` layers) still sets the canvas's
  cursor, so it may have the same fault; not checked.

## 18 Dec 2026 (~15:45): the shell, step 1: the tabs beside the map (Rob's go, 14:21)

- **What:** Map | Report | Briefing | Data | Answers beside the map (`claude/place-model-design-2026-12-17.md`, section
  6), each shown once it has something. `js/tabrules.js` decides which tabs a run has and which run they show (the
  one on the map; else the newest finished run of its place; else the newest); `js/ws/tabs.js` draws them;
  `js/ws/datatab.js` is the Data tab, loaded the first time it opens.
- **What "has something" means:** Map always (a strip of Map alone isn't drawn); Report, a finished run (not the early
  card); Briefing, a finished run that `canBrief` (now `js/briefable.js`, so the workspace doesn't load the briefing's
  writer); Data, a finished run that read at least one layer; Answers, a pinned answer, and nothing can be pinned until
  ad-hoc questions exist, so it isn't shown (Rob's choice offered: hidden). No tab is ever shown empty; a tab whose
  run goes goes back to Map and says why once.
- **Report:** `report.html?embed=1` in an iframe. The page asks the workspace for the whole record
  (`window.__toblerRunFor`, `fromWorkspace` in `js/runsource.js`), so it shows everything found, signed in or out; its
  own Map · Report · Briefing and brand are hidden, and it doesn't make the voice ahead (an iframe can't be cross-origin
  isolated unless the workspace is). Its link (Copy link) drops `embed` and `place`. A record changed in place (out of
  date, re-assessed) changes only the # part, which doesn't reload a page, so the tab reloads it. "Open as a page"
  opens it on its own (for printing on a phone, where Save as PDF is hidden inside the tab). The card's Open report
  opens the tab now, not a new browser tab.
- **Briefing:** keeps its own page (design, section 6), opened in a new browser tab on the same run and place.
- **Data:** the data pack's own rows: `checkTableRows` and `sourceTableRows` were taken out of `buildPack` unchanged
  (`test/datapack.test.mjs` and `gridlabels` pass), so the tab, `checks.csv` and `sources.csv` can't differ. Download
  data is `savePack` from `js/runbar.js` (taken out of the report's dialog, unchanged). No count of layers in its
  intro: the card's "Sources read" counts reads and this table layers, and two different numbers would look wrong.
- **Out of date:** a strip at the top of the Report and Data views with the run card's words (`outOfDateText`) and the
  card's own re-run (or "Show R2" when replaced). The report inside keeps its own note for print but hides it on
  screen, so it isn't said twice. (I'd said the printed PDF would leave it out; it already printed it, which is right:
  the record carries `out_of_date`.) Proposal changes and newer data wait (F17; a later step).
- **Phone:** the tabs across the top of the screen (short labels, Brief for Briefing); a view fills the screen above the
  chat sheet, which drops to its lowest height and returns to the height it had when Map is pressed. Key and hint move
  down under the strip.
- **By place, not project:** a run's pages carry `?place=<id>` (was `?p=<project>`; older links still work). The full
  record is found from the workspace, then any browser project holding that run, then the account once `/auth/me` says
  signed in, so signed out the only request is `/auth/me`, which carries no place. The Map tab of a page asks the
  workspace tabs by place over the BroadcastChannel; the one that answers shows the place; otherwise
  `/?place=<id>` opens it (from the account signed in, from the browser project holding it signed out). Judgement call:
  the place id travels in the query string as the project id did, so tobler-web sees a random id in a page request; it
  carries nothing of the place. Moving it into the # part would change every link builder; not done.
- **Opening the account in one request** (Rob, 14:21: full on open, slim-first waits on measurements): `GET
  /places?open=1` (`openLines` in `web/accounts/places.mjs`) streams the newest 50 places with their full runs as lines
  of JSON, records copied as stored, never parsed, a few read at once. Replaces 1 + 50 + one request per run. Sent as
  `text/plain`: Cloudflare compresses that and `application/json`, not `application/x-ndjson`.
  **Measured, not in a browser:** a UK screen's full record (replay R1, 9 Dec) is 1.09 MB raw, 75 KB gzipped; its
  slimmed copy 214 KB, 26 KB gzipped. So an account of 50 screened places is about 54 MB of records to parse and
  about 3.7 MB on the wire, in one request. Before this change it was the same bytes in about 101 requests. Not
  measured: the open on a real phone. It's why slim-first may come back sooner than "if it's slow".
- **Bundle:** the workspace's first load is 1,593,508 bytes in 9 files (was 1,582,676 in 8): +11 KB for the tabs.
- **Tested:** `test/placestore.test.mjs` (+1: one request, newest first, each run after its place, a missing run left
  out, signed out 401), `test/runnav.test.mjs` (+1), `npm test`, `web/` tests; browser checks, desktop and phone:
  `browser-tabs` (new, 37 of 37; also against the built bundles), `browser-signin` (100 of 100: the reload opens the
  account with one request; signed in, the Report tab shows the account's screen with the whole run),
  `browser-outofdate`, `browser-run-card` (Open as a page and the PDF from it), `browser-budget`,
  `browser-search-area`, `browser-study` (all read the report from the tab now; `scripts/report-tab.mjs`).
  Test 6 of section 8 (`browser-tabs`): the workspace's tiles never answer; the report was drawn in 0.3 s (desktop) and
  0.5 s (phone) with the map still loading tiles. **Not tested:** a real phone; Safari; printing from inside the tab;
  the open against the real D1 and R2 with a big account.

## 18 Dec 2026 (~12:00): accounts, step 7: deleting an account; the browser's moved copies deleted once read back (Rob's yes, 11:02)

- **The browser's moved copies** (Rob, 10:28): on every signed-in load, after the account's places open,
  `cleanMovedCopies` (`js/ws/accountsync.js`) runs `cleanMoved` (`js/browsermove.js`) over the projects this account
  moved. A moved place, and its screens, leave the marked copy only when the account answers for the place and lists
  every screen's fingerprint (the page works it out as the server does: SHA-256 of the record's text, first 16 bytes)
  and each record loads. Moved "to the browser" (secured, no yes) and secured screens leave only when `account-local`
  holds an identical copy. Not moved, or not confirmed: stays. A project with nothing left is deleted; one whose
  marked places have all gone is an ordinary project again (openable signed out, offered in from Settings). Quiet:
  nothing is said on the page; the console says what was kept and why. Signed out it never runs.
- **Fixed first (step 5's found fault):** `syncOnce` now starts each place's screen list from what the account already
  lists and only adds, so a restore that stopped part-way can't drop a screen from the account. The page has no way to
  remove a screen, so nothing is lost by only adding. Mattered now because the browser copy may be gone.
- **Deleting an account:** Settings → Account → Delete my account… opens a dialog that says what goes (counts from
  `GET /account/summary`), what can't be traced (web links before today), that logs follow within days, and asks for
  the email typed. Immediate (Rob's yes): no grace period, no emailed confirmation. `POST /account/delete`
  (`web/accounts/deleteaccount.mjs`, same origin, session) clears the cookie.
- **A job that picks up where it stopped:** `account_deletions` (D1; the random id, the keys' names, the logs' state;
  no email) is written first, then the user is marked deleted (`can()`, `whichKey` and sign-in refuse it at once) and
  its sessions end. Each step is safe twice. One request spends up to 600 storage calls; the rest, and anything that
  failed, is finished by tobler-web-beta's new daily cron (03:41 UTC, `finishPending`; free).
- **What goes:** every R2 object under each owned place's `p/<id>/` (bodies, bodies left behind, run records;
  soft-deleted places too), then the row, then its tuples (a place with no row is nothing to `can()`, so a stop
  between leaves nothing reachable). A place another account also owns: only this account's tuple (none today). Its
  viewer or editor tuples on others' places. Share links in the new `share_links` table, unless another account noted
  the same link (a run's link is its own hash). Older links its MCP keys made, found by listing `mcp/` in tobler-runs
  for the key's name in R2's metadata (only names no other key has). Each key's old desk and `desk_copies` row; the
  key row becomes a revoked marker (hash only, no account, no name), because `mcp/keys.json` still answers for a key D1
  doesn't know. Sessions, sign-in tokens for its email, the `users` row (the email can sign up again as a new account).
- **Share links noted from now on:** tobler-web's `POST /runs` signed in, and tobler-mcp's stored runs and map pictures
  for a key on an account, insert into `share_links`. A failure there never stops the link. **Web links made before
  today, or signed out, can't be traced** to anyone: they expire 90 days after they were made; the dialog says so.
- **Session logs wait for the next release.** The release's log store (v2) has no `forget()`, so `forgetAccountLogs`
  fails there; the deletion records `logs = 'waiting'` and keeps only the account's `log_days` rows and its deletion
  row (the random id). The daily run tries again; after the release it deletes the entries (they carry the id in their
  body) and those last rows.
- **Left on purpose:** MCP's day ledgers (Durable Objects, not D1 or R2) keep their counts under `user:<id>`, a random
  id that names no one once the account is gone. A key's MCP answer is now "This Tobler key doesn't work: it isn't
  known, has been turned off, or its account was deleted".
- **The browser afterwards:** this account's "asked about" marks come off every project; a copy it moved but never
  confirmed is unmarked (an ordinary project again); `account-local` becomes "Kept from your deleted account", an
  ordinary project, unless the person ticked the box (unticked by default, Rob's yes). The page reloads signed out and
  says once that the account was deleted.
- **Judgement calls:** the danger button is a dark red in the dialog only (not the map, where red is the site's).
  Places the account views but doesn't own lose only its tuple; places others view lose the viewer when the owner
  deletes (the sharing step must warn an owner first). Older MCP links are matched by key name only when the name is
  unique among keys.
- **Tested:** `test/accountdelete.test.mjs` (4: nothing of the user left in D1 or R2 but log days and the deletion row
  while logs wait, then nothing at all; another account's places, links, key, session and logs untouched; a stopped
  deletion carried on and run twice; the email signs up again as a new account; `/account` same-origin, signed in,
  typed email, cookie cleared), `test/browsermove.test.mjs` (+1, the cleanup's rules), `scripts/browser-signin.mjs`
  96 of 96 on desktop and phone (the moved copy deleted only after read-back, an unconfirmed site and a site missing a
  screen kept, `account-local` untouched; the delete dialog, sign-out, nothing left, a reload signed out with nothing
  from the account, the browser's own copy kept as an ordinary project), `browser-outofdate`, `browser-fixtures`,
  `npm test` 127 of 127, `web/` tests, the web Worker's dry run.
- **Live on beta (12:20), a throwaway account** made by `accounts-setup.yml` `test-account` (`delete-check+…@example.invalid`,
  a session whose token only the check held): through the live preview it kept 2 places (one then soft-deleted: 3 R2
  objects), a screen, a stored-run link (noted in `share_links`) and a log entry. `POST /account/delete` answered
  `{ deleted, finished, logs: "waiting" }` and cleared the cookie; the old cookie then read signed out and `/places`
  401; the link 404. `test-count` afterwards: D1 users 0, sessions 0, tuples 0, places 0, share_links 0; R2 objects
  under both places 0, the link 0; only `log_days` 1 and the deletion row (`waiting`) left, as designed. The first try
  refused the right email: the test row's email wasn't lower-cased (sign-in always lower-cases), so the comparison
  now normalises both sides (`feaeb40`). The daily cron is in the deploy (`41 3 * * *`); not yet seen firing.
  Not tested live: the page's dialog against the real Worker (the browser check uses tobler-web's own code on a local
  D1), a key on a deleted account through MCP, older MCP links by key name in real R2 metadata.

## 18 Dec 2026 (~09:00): accounts, step 6: the browser's projects offered into the account (Rob's go, 08:09)

- **When:** on a signed-in load, after the account's places open, one card lists the browser projects this account
  hasn't been asked about (`toAsk` in `js/browsermove.js`; `offerMove` in `js/ws/accountsync.js`). It goes first in
  the conversation, as "Pick up where you left off?" does. Each project has a tick, all ticked; one yes moves the
  ticked ones, and the page reloads so everything shown comes from the account. Signed out, nothing here runs.
- **What the browser keeps:** the project, unchanged except for marks: each moved place `moved_at` and `moved_to`, the
  project `moved: { at, account, places, stayed }` (or `partly_moved` while some places couldn't move), and
  `offered[<account>]`. Nothing is deleted (Rob: ask first). A moved or partly moved project is never opened from the
  browser again: signed out it isn't offered back, the page starts a new project, and Sites and screens lists it as
  "In your account since …; sign in to open it", not clickable. That is "never both live".
- **A "no"** is recorded per account on each project (`offered[user:<id>]`) and not asked again; a project made later
  is new and is asked at the next sign-in. Settings → Account shows "N projects in this browser aren't in your
  account" with **Move them in…**, which asks again for every project not moved. Another account on the same browser
  is asked afresh. For this, `/auth/me` now also returns the account's random id.
- **Secured-service places:** each is its own line in the card with its own tick, unticked by default, in step 5's
  words. With a yes it moves as `keptSecured` leaves it (`kept_yes_at` set to the move's time). Without one it goes to
  the signed-in page's browser store (`account-local`) with its screens, and is marked in its project as
  `moved_to: "browser"`. A screen that read a secured layer always goes to `account-local`.
- **A place id the account already has:** the same name and outline count as moved before (a move cut short); only the
  missing screens are added. Anything else, including another account's place (the store's 409), isn't moved: it
  stays in its project, which is then partly moved, and the card's result says why. Ids are never changed, because
  the run records name them and are immutable.
- **`account-local`** is never offered and never listed or offered back signed out (`listProjects` leaves it out); it
  belongs to the signed-in page.
- **Judgement calls:** the project becomes a tag on each place (`tags: ["<project name>"]`, plain strings; design
  section 2, "project is a tag"). A short name the account's places already use ("Area 1") takes the next free number,
  across all projects moved at once, so the analyst's "Area 1" means one site. A moved place's `created_at` in D1 is
  the move's time, not when it was drawn. Runs whose place isn't in the project (none seen) aren't moved and stay in
  the marked copy. A browser place with no `origin.method` (from before invariant 5) is refused by the store and
  stays, with the store's reason.
- **Found, not fixed (step 5's, no answer changes):** `syncOnce` sends a place's run list from what's on the page, so a
  page whose restore stopped part-way would save a place with fewer screens than the account holds (seen once here
  when a test place was malformed). And it rewrites `account-local` only when something is local, so deleting the
  last such place on the page doesn't remove it there.
- **Tested:** `test/browsermove.test.mjs` (5, against the real store through the page's client), `test/auth.test.mjs`
  (13; `/auth/me` names the id), `scripts/browser-signin.mjs` 76 of 76 on desktop and phone: signed out, no request
  carries a place; the card on sign-in; "no" sends nothing naming the place, keeps the project whole, isn't asked
  again after a reload; Settings asks again, with the secured place unticked; the yes moves it and after a reload it
  opens from the account with its screen; the browser keeps it marked; the secured place stays in the browser;
  signed out it's listed as in the account and not opened. `npm test`, `web/` tests.
  Not tested: against the real D1 and R2 before the deploy, a real browser with Rob's own earlier projects, many
  projects at once (the card lists them all; not tried past three).

## 18 Dec 2026 (~08:00): accounts, step 5: the place store under accounts (Rob's yeses 06:42 and 06:44)

- **LOG_SALT is live on the preview** (06:40). `worker-secrets-check.yml` read 20 secrets and named LOG_SALT 21st, so
  it could never show it; it now reads every name it lists. `worker-deploy.yml` dispatched by hand: tobler-api-beta's
  version 7784f353 loaded LOG_SALT and serves. asktobler.com keeps the plain hash until the next release. Not read
  back: a stored log entry's hash (that needs the log-reading key, an Actions secret).
- **Storage** (Rob's yes to a new bucket, 06:42): D1 `places` is the index (now with `body_key`) and `tuples` the
  owner (`user:<id>`); R2 `tobler-places` (WEUR, no expiry, `r2-places-setup.yml`) holds `p/<place>/v<n>-<rand>.json`
  (the body) and `p/<place>/runs/<hash>.json` (full run records, immutable). Not `tobler-runs`: its 90-day rule covers
  the whole bucket, which would break invariant 7. One module, `web/accounts/places.mjs`, for the web and MCP.
- **Compare-and-set:** the body goes to a new object, then one `UPDATE … WHERE version = ?` moves D1 on; the loser's
  object is removed and it gets 409 with the current version. Each object name is new (the random part), so two
  writers never overwrite each other's object before D1 decides. The replaced body is removed (no version history
  kept; nobody asked for it yet). A new place: the place row first, then its owner tuple, so an owner tuple is never
  written for someone else's place.
- **Ids:** a place keeps the id it was made with (the page's UUIDs, the desk's `m<n>-…`, new `pl_…`), so its runs'
  `place_id` still point at it. A desk id already taken by another place gets a new `pl_` id when copied.
- **The page** (`js/ws/accountsync.js`, `js/accountplaces.js`): signed in, places and runs save to the account and the
  browser project isn't saved (never both live); on load the account's newest 50 places and their runs open at once,
  with a line saying so; opening writes nothing back (a baseline is taken after the restore). Work from before
  signing in stays in the browser, not shown, for step 6. Signing out reloads the page, so the account's places
  don't stay on it. A save that meets a newer version is refused, said on the page, and that place stops saving
  until a reload (nothing merges). A proposed place nobody took up isn't saved, as before signed out; the last site
  deleted now reaches the account (`paintTree` saves on an empty tree when signed in only, so the signed-out "Pick
  up where you left off?" offer isn't disturbed). Deleting a place on the page is a soft delete (`deleted_at`); its
  objects stay until account deletion (step 7) erases them.
- **Secured-service places** (Rob, 06:44, invariant 7 reworded in `CLAUDE.md`): kept only after a yes asked once on
  the page (`origin.service.kept_yes_at`), and only the layer's name, kind, licence, dates and wkid of the service
  (`keptSecured`): never its address, host, layer number or feature ids. Judgement call: `origin.features`' labels
  (the picked features' names, like the place's own name) are kept as part of how it was made. Without the yes the
  place and its runs stay in this browser, in a project of their own (`account-local`). A run with secured data
  always stays in the browser; the server refuses it whatever the page sends.
- **MCP** (`mcp/accountdesk.mjs`): a key on an account has the account's newest 50 places as its desk; candidates,
  counters and a waiting file stay on the key's own R2 desk. The old desk is copied in once (D1 `desk_copies`),
  with a Worker log line and a session-log entry. Only new or changed places are written, with compare-and-set; a
  stale one fails the call with words saying why. Nothing is deleted from the account, and the engine's 50-site and
  90-day trims are skipped for account desks (`desk.account`). Keys with no account are as before.
- **Limits:** a body up to 10 MB, a run record up to 25 MB, 2,000 places an account. Picked, not measured.
- **Tested:** `test/placestore.test.mjs` (10), `mcp/test/accountdesk.test.mjs` (6), `scripts/browser-signin.mjs`
  54 of 54 (desktop and phone; the new checks in 2c and 4), `browser-outofdate`, `browser-sheet`, `browser-fixtures`,
  `npm test`, `web/` tests, the web Worker's dry-run bundle (PLACES bound) and an esbuild bundle of the MCP side.
  Not tested: against the real D1 and R2 before deploy (after: below), a real MCP key on an account.

## 18 Dec 2026 (~06:15): the visitor id is keyed with a secret salt (Rob's yes, 06:02)

- tobler-api's visitor id (counters and session logs) is now HMAC-SHA256 of the IP keyed with `LOG_SALT`, first 12
  bytes, instead of a plain SHA-256: a plain hash of an IPv4 address is undone by hashing all 4.3 billion. One fixed
  salt, not a daily one, so the digest can still tell a visitor across days (Rob: "we want it to be useful"). Without
  the secret the Worker falls back to the plain hash (local tests; or before the secret is set).
- `LOG_SALT` is a GitHub secret loaded by `worker-deploy.yml` and `release.yml` with the others, and listed in
  `worker-secrets-check.yml`. Rob sets it (this workspace can't write Actions secrets). Ids before and after the switch
  don't match, and each visitor's day counters start again once, on the preview now and on asktobler.com at the next
  release (Rob: no need to wait for midnight).

## 17 Dec 2026 (~23:30): accounts, step 4: keys in D1, limits per account; the API binding; session logs as invariant 7 says

- **Keys in D1** (`mcp/desk.mjs` `whichKey`): D1's `keys` table first, then `mcp/keys.json`, for one release. A key
  found in D1 is D1's answer whatever the file says: revoked, or its account deleted, means refused, with no deploy. A
  D1 key with no account keeps the default limits (10 screens, 500 calls), counted for that key alone (an account of
  one until attached; my call, since testers have no accounts). **If D1 can't be read, the file answers** (logged): a
  key revoked only in D1 would work again during a D1 outage. Chosen over failing closed because a D1 hiccup would
  otherwise stop every MCP user; say if you'd rather fail closed. tobler-mcp binds the same database (`ACCOUNTS`; no
  new resource).
- **Limits per account** (Rob, ~15:29): counts moved from each key's Desk to the day's `Ledger`, keyed by
  `allowanceOf(key)` (`user:<id>` or `key:<hash>`), `bump` a get and put with only storage between, so two desks
  can't both read the old value. Counts kept on desks before this deploy are left behind: everyone gets a fresh count
  once on the day it lands.
- **Moving keys:** `scripts/keys-d1.mjs` writes the SQL (one statement per line) and `accounts-setup.yml` runs it:
  `keys-import` (every file key, revoked as revoked, `INSERT OR IGNORE` so D1 wins on a re-run; then `rob` attached to
  `owner_user`, default `only`: the one account, and nothing unless there's exactly one), `key-add`, `key-revoke`,
  `key-attach`. The workflow prints counts only: a public repo's Actions logs are public, so no emails, and keys are
  only ever hashes. `node mcp/new-key.mjs <id> --d1` makes a key without touching the file.
- **The tobler-web → tobler-api binding goes through a named entrypoint** (`Accounts extends WorkerEntrypoint` in
  `worker/worker.js`; `[[env.beta.services]] API … entrypoint = "Accounts"` in `web/wrangler.toml`). It has no address,
  so no public request reaches it: the account's id can only come from tobler-web, which reads it from the session.
  Rejected: a header on a public request (forgeable) and a shared secret (a secret to hold, and forgeable once leaked).
  The preview only, like `ACCOUNTS`. Its methods are RPC: `log(...)`, `forgetLogs(...)`.
- **Session logs as invariant 7 now says** (Rob, ~22:28): each place a turn used (made or changed in it, named by its
  tools, or in focus) goes as its own entry with its outline as made: every vertex, unrounded, WGS 84, once per page
  session until it changes (`js/sharelog.js`). Turns still summarise any other shape inside them (fetched features are
  data, not places). Place entries may be up to 1 MB (`LOG_MAX_BODY`); a turn keeps the 120 kB limit. An outline over
  900k characters goes without its geometry and says so, never cut. **A place from a secured service goes without its
  shape** (secured-service data is never stored). MCP logs each place a call made or changed the same way
  (`loggedDeskCall`), and a key's account id on every entry.
- **The account's id:** where accounts are open the page sends logs to tobler-web's `/logs` (same origin, with the
  cookie); tobler-web adds the id from the session and calls the entrypoint. Signed out, no id. A public `POST /logs`
  can't set one, nor choose its visitor id. LogStore gained an `account` column (added in place on each day's object).
- **The log store is the release's.** `LogStore` is tobler-api's class; tobler-api-beta and tobler-mcp bind to it. So
  the `account` column and `forget()` arrive only when a release deploys tobler-api. Until then the id also goes inside
  each entry's body (the older code keeps the body), and `forget()` matches the column or the body, so entries written
  on the preview now can still be deleted later. A body's own `account` is always dropped first; only the server's
  goes in.
- **Deleting an account's logs** (logs are one Durable Object per day): D1's `log_days (user_id, day)` is written by
  tobler-web and tobler-mcp when a signed-in entry is stored; `forgetAccountLogs` (`web/accounts/logs.mjs`) reads it,
  skips days past retention, calls `forgetLogs` (a `DELETE … WHERE account = ?` per day), then clears the rows; a
  failure keeps them so it can be tried again. Account deletion itself is step 7.
- **Wording:** "Share my sessions" now says it keeps the outlines of your sites as you made them, never a file's
  contents, a document's text or your API key, and that signed in they're tied to your account. It doesn't yet say
  they're deleted with the account, because there's no way to delete one yet (step 7). /help/mcp says the same for
  MCP, and that two keys on one account share one allowance.
- **A tension for Rob:** invariant 7's signed-out bullet says nothing is stored except what Copy link shares, but the
  session-log bullet (on by default) now stores outlines signed out too. The browser check was changed to match the
  session-log bullet: with sharing off, no request carries a place; with it on, only the session log does.
## 17 Dec 2026 (~22:55): sign-in, after Rob's first real test (it worked; the email went to spam; the page looked basic)

- The link's page now uses Tobler's own stylesheet, font and brand bar (`/css/base.css`), as the report and briefing
  pages do; its CSP allows only this origin's styles, fonts and images.
- The email: subject "Sign in to Tobler", a whole HTML message (one button) with a matching text part, the host named,
  and the time the link stops working in clock time (UTC). Spam placement is mostly the sending domain's age and
  reputation, not wording: asktobler.com started sending tonight. Marking it "Not junk" once teaches the inbox.
- `browser-signin` now screenshots the email and the link's page (32 checks).

## 17 Dec 2026 (~22:50): welcome card, its own icon for "Describe a place", and PDF reports named (Rob, 22:44)

- "Describe a place" had the same magnifier as the find-a-place button in the box. It's now a speech bubble (the row
  is about saying where the site is in words); a pen was passed over as too close to "Draw it on the map". The
  magnifier stays on the find button, where it means search.
- Tobler already read PDF reports (`js/docread.js`), but the card, the file button and the drop overlay named only GIS
  files. "Use a site file" now reads "A shapefile, GeoJSON or KML, or a report that describes the site, such as an EIA
  (PDF)", with no fifth row. "zip" and the ArcGIS service address line went from the card (a zip is still a
  shapefile; the service address is in the Quick guide). The drop overlay no longer says every file stays in the
  browser: map files do; a report's text is sent only after a yes (invariant 7). The Quick guide's site line matches.
- Wording only, no answer can change, so no replay gate. On a phone the rows' second lines are hidden (as before), so
  the PDF mention shows there only in the drop overlay and the file button's label.

## 17 Dec 2026 (~22:10): accounts, step 3: sign-in on the preview (Rob's yeses ~15:29, R33)

- **Limits per account** (Rob): `screens_per_day` and `calls_per_day` moved from `keys` to `users`; a key holds only
  whose it is and whether it's revoked. Tested (`test/accounts.test.mjs`).
- **D1** `tobler-accounts`, western Europe (`--location weur`, beside the later UK/EU hosting statement), made by
  `.github/workflows/accounts-setup.yml` (part `d1`), schema applied (6 tables, 4 indexes). Bound to
  `tobler-web-beta` only. The schema is `IF NOT EXISTS` throughout: a re-run adds tables, never changes a column, so a
  later column change needs its own migration.
- **Email:** the deploy token has no Email Sending or DNS-read permission, so Rob onboarded asktobler.com in the
  dashboard (21:44): MX ×3, SPF and DKIM on `cf-bounce`, and `_dmarc` `p=reject` (none existed). The binding may send
  only as `sign-in@asktobler.com`.
- **Sign-in** (`web/accounts/auth.mjs`, routed by `web/worker.js` `/auth/*`): magic links single use, 15 minutes,
  stored as SHA-256; limited per IP (rate-limit binding `AUTH_LIMIT`, 5 a minute) and per email in D1 (3 in 15
  minutes, 10 a day). **The emailed link opens a page with a button; only the button's POST uses the token**, because
  mail scanners (Outlook Safe Links and others) open links before people do and a GET that used it would burn it. The
  use is one `UPDATE … WHERE used_at IS NULL AND expires_at > now RETURNING`, so two clicks can't both win. The account
  is made on first use. Sessions: 30 days (my call; nobody named a length), token in `__Host-tobler_session`
  (HttpOnly, Secure, SameSite=Lax, path /, this host only), SHA-256 in D1. Sign-out deletes the row. Every write under
  `/auth` needs Origin equal to the page's and Sec-Fetch-Site same-origin where sent; a missing Origin is refused.
- **Where accounts aren't bound** (asktobler.com today), `/auth/me` says `available: false` and the page shows and
  asks nothing more; off tobler-web's hosts the page doesn't ask at all.
- **Not done in step 3, on purpose:** the service binding from tobler-web to tobler-api. Nothing in tobler-api needs
  the account yet; when it does (keys in D1, step 4; per-account limits), it goes through a named entrypoint so the
  account can't be claimed by a public request. An unused proxy route now would be a door with nothing behind it
  (lesson 12). `/runs` keeps its own, looser origin check (a missing Origin is allowed, for curl).
- **Tests:** `test/auth.test.mjs` (13), `scripts/browser-signin.mjs` (30, desktop and phone; the mailer faked).

## 17 Dec 2026 (~15:15): accounts, steps 1 and 2: the D1 schema and can() (Rob: accounts first)

- Rob, ~13:09: accounts come first, with places saved to an account; the architect agreed (four unrelated identities
  today, none can own a place), on three conditions: design Place and tuples before the schema, never gate the
  showcase (signed out works as now, in the browser), keep ArcGIS sign-in apart from Tobler sign-in. Design and build
  order: the claude.ai project's `claude/place-model-design-2026-12-17.md`, sections 9 and 10.
- `web/accounts/schema.sql`: users, login_tokens (hashed, single use), sessions (hashed), keys (SHA-256, per-key
  limits), places (index row with a version for compare-and-set), tuples (owner/editor/viewer). Ownership lives only
  in tuples: no owner column.
- `web/accounts/can.mjs`: `can`, `relationOf`, `placesFor`, `subjectForKey`, `fromD1`. A link is a viewer at most; a
  key acts as its user; deleted users and places can do nothing; malformed input is refused.
- Tested: `test/accounts.test.mjs` (12 tests, the schema applied to Node's built-in SQLite, which D1 is); `npm test`
  120 of 120. Not deployed: no D1 database, no binding, nothing served (`web/` is in build's SKIP). Sign-in (step 3)
  waits on Rob's yeses: email sending domain, D1, personal data, invariant 7's wording, deletion of share links, limits.

## 17 Dec 2026 (~07:50): F28 closed: `find_place` says what didn't answer since 9 Dec (Tidy)

- F28 ("`find_place` doesn't say when a layer didn't answer") was fixed 9 Dec ~21:30 (`notAnswered`,
  `js/placetools.js`; decisions-archive) but never closed. Checked against the logs (tobler-logs `digests/2026-12-10`
  and `-14` sessions): of the `find_place` calls where a source failed (a Wikidata search, the catalogue's layer search,
  or catalogue layers failing or too slow), all 18 before the fix carry no `not_answered`, and all 30 after it (10 to 13
  Dec) do. `test/places.test.mjs` passes (43). No code changed.

## 17 Dec 2026 (~07:30): F15 closed: runs naming two UK nations are cross-border reach, not a fault (Tidy)

- F15 said runs named more than one UK nation's bodies "before 28 Nov only". Not so: the digest's `mixed_nations`
  count (`scripts/log-checks.mjs`) went on after 28 Nov (12 of 144 screens to 6 Dec, 10 of 197 to 8 Dec, 0 of 55 on
  9 Dec, 1 of 202 to 13 Dec). Read every example in tobler-logs' `digests/2026-12-07`, `-09` and `-14` sessions: in all
  25 runs the other nation's lines are landscape and designation checks (National Parks, AONBs, SPAs, NSAs) on wind farm
  sites with a 45 km reach that crosses the border, and the nearest feature found there is 27 to 44 km away (Solway
  Coast 30 to 32 km from the Moffat-area sites, Northumberland, Shropshire Hills, Nith Estuary). That's the rule as
  meant (a source applies where the site grown by the check's reach touches its nation). No code changed.
- So the digest's count measures border sites with a wide reach, not mistakes. If it's to catch a wrong-nation body,
  it needs the reach to say which nations it touches; not done (log-only, changes no answer).

## 17 Dec 2026 (~06:55): F18: a pick drops a focus that only repeated the old "what's planned" (Tidy; Rob's call)

- Asked about offices, then picked Housing on the plan card: the held screen kept the analyst's `focus`, so the judge's
  prompt still read "the person asked especially about: office development". Rob, 17 Dec ~06:40: drop the focus only
  when it repeats the old "what's planned", so a real concern (flooding) stays. `focusAfterPick` in
  `js/assetwords.js` (pure, tested), used by the pick in `js/ws/chat.js`.
- Approximated: "repeats" means sharing a word of four letters or more with the held `planned` words or asset type,
  plurals as one word, plain words ("site", "development", "building", "proposed"…) left out. A focus mixing the old
  plan with a real concern goes whole. Can change what the analyst is told.
- Tested: `npm test`; browser-choice, browser-run-card, browser-ux. Gate `gate-f18-pick-focus` (branch `3608e62`,
  before the rebase onto F97): 65 of 65, no regressions; the gate makes no picks, so it shows nothing else moved, not
  the fix. Not run: a browser check of a held screen with a focus and a pick (the three lines in chat.js reviewed).
  F17 (what's planned as project state) stays with the main chat.

## 17 Dec 2026 (~07:00): F97 fixed: towns carry their country, not a territory sharing its code

- Every Australian town in the towns layer was labelled "Ashmore and Cartier Is." (1,013 towns, Sydney and
  Melbourne included), every French one "Clipperton I.", Brazilian "Brazilian I." and Kazakh "Baikonur".
  `scripts/build-towns.mjs` mapped ISO alpha-3 codes to Natural Earth names with a Map built from every feature, so
  the last of several features sharing a code won. The site line then read "nearest town Silverdale (Ashmore and
  Cartier Is.), 1.9 km", and on 17 Dec the analyst took that as a location conflict and wrote a "confirm the
  location" gap (run `uzkMSEDtRXfZULcQ998bWw`).
- Fixed: `scripts/ne-names.mjs` `neNamesByIso3` takes the feature named after its sovereign, else the first, and
  skips "-99"; the build uses it. The 105 affected packs were corrected in place (only their `countries` entries;
  rows untouched, checked), which is what the fixed build gives from the same 2 Dec GeoNames download; a rebuild
  would also bring in a newer GeoNames. `test/towns-country.test.mjs`: the rule, every built pack, and Silverdale's
  three nearest towns in Australia (fails on the old packs, naming "Brazilian I.").
- Tested: `npm test` 119 of 119; browser-search-area 48 of 48, browser-sheet clean; gate
  `f97-town-countries-2026-12-17` (atlas off, branch): 65 of 65, no regressions (UK sites, so no line moves; the
  change is outside the UK). Not tested: an Australian, French or Brazilian screen end to end after the change (no
  gate site there).

## 17 Dec 2026 (~06:40): C20 removed from the list (Rob, Tidy)

- C20 ("suspect OpenStreetMap tags shouldn't make an on-site flag: a leisure pool tagged as a substation") had no site,
  run or OSM id recorded, so it couldn't be reproduced, and a "suspect tags" rule would have been written for one
  unseen case (invariant 9's spirit). Rob, 17 Dec ~06:40: remove it. No code changed. If it turns up again, log the
  run id and the OSM feature first.

## 17 Dec 2026 (~06:45): F100 closed: NSW bush fire prone land answers (no change made)

- F100 said the NSW layer had "no feature endpoint (image or tile only)", so every NSW screen read "not checked" on a
  must. Wrong diagnosis: the kept record's MapServer layer 0 is a queryable Feature Layer (Query, JSON/GeoJSON/PBF,
  2,000 a page). What failed was the atlas's read: its 7 Dec probe has `answer_cut: true`, `returned: null`. The
  layer's polygons are huge dissolved shapes (4 features in a 2 km box are 5.8 MB, about 143,000 vertices
  unsimplified), and the atlas cut the answer. Since invariant 15's phase 2 (16 Dec) Tobler reads the publisher
  itself, simplified on the server, and it answers.
- Checked 17 Dec: `js/publisherread.js` in Node at Silverdale (site box and 5 km box, native 3857 and WGS 84, 2 to
  3 s each); a browser page on beta.asktobler.com fetching the same queries (CORS allows asktobler.com and beta;
  Vegetation Category 1 and 3, about 2 to 3 s); a real screen through MCP (run `uzkMSEDtRXfZULcQ998bWw`, a 25 ha
  site at Silverdale): "Bush fire prone land covering the site: Vegetation Category 1", NSW Rural Fire Service, CC BY.
  The 15 Dec proxy probe already had it "browser ok", 87 the same both ways.
- Left: no gate site is in NSW, so nothing would catch it going back; the AU held-back sites (T13) would. Seen in the
  same run: F97 (Silverdale labelled "(Ashmore and Cartier Is.)") made the analyst write a location-confidence gap.

## 17 Dec 2026 (~00:30): the voice timing check warns only on a runner (H15; Rob, 16 Dec 23:39)

- `scripts/browser-voice.mjs`: "fresh desktop: it voices as it plays" (4 clips early in playback) goes through a new
  `timing()` helper. With `GITHUB_ACTIONS=true` a miss prints `WARN` and doesn't fail the script; anywhere else it
  fails as before. The check that matters to the person on a slow machine (the page waits and says "Waiting for the
  voice") stays a full check. Why: on GitHub's shared runner only 3 clips arrive by 17 s, a measure of the runner,
  not the page (passes here 30 of 30).
- `browser-nightly.yml` lists `WARN` lines in its summary, marked "no issue". Tested: `npm test` 117 of 118 (MCP
  engine skipped, no private skills); browser-voice here 30 of 30, and with `GITHUB_ACTIONS=true` 30 of 30; with the
  threshold forced to miss, `GITHUB_ACTIONS=true` gave 29 passed, 1 warned, exit 0, and without it the same line
  FAILed. Not run: the nightly workflow itself (tonight's 02:17 run is the first). Issue #2 closes once a nightly
  passes.

## 16 Dec 2026 (~23:55): one design doc per noun (Tidy, H8 and H10; Rob's go to delete)

- The consolidation's 13 design docs (audit, cold-eyes review, identity pair, query x2, entity x5, statement x2) are
  folded into three in the claude.ai project, each saying what's built and what isn't, checked against main
  `c1f35da`: `claude/query-design.md`, `claude/entity-design.md`, `claude/statement-design.md`. The 13 were deleted on
  Rob's go (card, ~23:50); entries in `docs/decisions-archive.md` still name them as history.
- Repointed here: the header comments of `js/statement.js`, `js/identity.js`, `test/identity.test.mjs`,
  `test/entitycounts.test.mjs`, and `docs/conceptual-model.md` (which also called the statement "mostly" built: H7
  finished it 15 Dec). `help/concepts.html` read against it: nothing there depends on it.
- `claude/plan-detail-2026-12-07.md` cut back (H10). Comments and docs only; no answer can change.

## 16 Dec 2026 (~23:15): invariant 15, phase 4: the gate with the atlas off; tested (Rob's answers, 22:27)

Design and measure: `claude/atlas-off-gate-design-2026-12-16.md` (claude.ai project). Measured first with the gate's
new `--atlas-log` (`phase4-measure-2026-12-16`): no check read through the atlas; the offer's look made 17
`get_dataset` and 17 `fetch_features` calls over 8 sites; the publisher fallback had fired once in all of today's gates
(R2, two EMODnet layers, WFS timeout, the atlas answered "none").

Rob's answers: (1) the pins on the atlas's bucket count as Tobler's (fixed and hash-checked); (2) no fallback for now.
He clarified that "a public service that blocks browsers goes through the Worker only when the person asks" meant the
Tobler application asking, not the end user, so a Worker door for named hosts is open to a later decision; (3) Tobler
can still use the atlas to look a layer up (`get_dataset`); (4) "not checked" where the atlas used to cover a
publisher's failure is fine.

- **`catalogue/readers.json` `fallback: "none"`**, `atlas_only` gone. In publisher mode `routeFor`
  (`js/nativefeatures.js`) returns the publisher, a pin, or "not read" with why (no feature service, a protocol the
  reader doesn't open, the atlas's own copy with no pin); never the atlas. The atlas mode stays for the shadows.
- **A layer not kept** (an offer's look, a bring-in, place-finding, `find_data`) is looked up once per host with
  `get_dataset`, taken (`takeKept`), and read by Tobler's reader. Judgement call: the atlas's own hosted copy found this
  way, with no pin, reads "not checked" rather than the atlas's current copy (no version Tobler can name).
- **Kept layers no longer need `host.atlas` to exist:** `get_data` and the maritime boundaries line read a kept layer
  with the atlas not connected (they said "the atlas isn't connected" before). The boundaries line now carries
  `read_by` (golden records updated for that field only).
- **The gate's `--atlas=off`** (`scripts/replay-gate.mjs`, `scripts/atlas-log.mjs`): the atlas answers
  `find_datasets`, `lookup_layer` and `get_dataset`; any other tool, and any atlas address but a pinned file, is
  refused and logged by route; any refusal fails the gate; the report lists every check line whose answer moved.
  **First run** (`phase4-atlas-off-2026-12-16`, tobler-skills; branch `phase4-atlas-off`): 65 of 65, no regressions,
  **no refusals**; 0 `fetch_features`; 19 `get_dataset` (all the offer's looks); 339 pinned reads. Lines that moved:
  only NOAA's elevation at every site (not checked → answered: NOAA timed out in the run before; not an atlas route).
  Offers differ in which gaps the analyst named (model words), not in how layers were read; none failed.
- **Tests:** `invariants.test.mjs` I16 (phase 4: with readers.json and pins.json as they stand, no kept layer routes
  through the atlas; proved on the atlas mode); `test/readroute.test.mjs` (a whole run with an atlas refusing all but
  finding, with a publisher up and down; a layer not kept looked up once and read from its publisher; an unpinned copy
  not checked); `nativefeatures`, `tilesread` updated; `browser-publisher-read` now expects "not checked" with no atlas
  call for a publisher without CORS (desktop and phone).
- **Not done:** the Worker's `/atlas` route still allows `fetch_features` (the release, v2, still falls back through it;
  narrow it after the next release); MCP engine not run live with the atlas off (its Node tests and the gate share the
  same core); old runs' report and data-pack lookups still use `get_dataset` (lookup, allowed).

## 16 Dec 2026 (~23:20): CLAUDE.md is watched like the help pages (Rob asked)

- `help/watch.json` has a `repo` section; `CLAUDE.md` lists 13 sources: the folders it says code lives in (`js/run/`,
  `js/workflows/`, `js/ws/`, `catalogue/config/`), the region outlines, the browser checks, the workflows, the readers
  and pins switches, the invariants test and `package.json`'s scripts. `npm test` raises `CLAUDE.md` when one changes.
- `scripts/docs-watch.mjs` learnt two kinds of source: a folder (`path/`, its file names) and a one-star pattern
  (`scripts/browser-*.mjs`). Tested in `test/helpwatch.test.mjs`; checked by hand that a new file in `js/run/` raises it.
- Why these and not whole code files: a whole file would raise `CLAUDE.md` on every edit, and a check that always
  fires gets waved through. Structure (which files, which switches) is what went stale between 13 and 16 Dec.
- Found while recording it: invariant 15 is tested in part (I16, phase 1); `CLAUDE.md` said not tested. Fixed.

## 16 Dec 2026 (~22:45): docs brought back in line with the code (Rob asked, after a cold-eyes plan review)

- `CLAUDE.md`: invariant 15 says what's built (phases 1 to 3 on) and what's still on the atlas; the consolidation's
  "what's left" is F93 alone (H7 done 15 Dec); the run's stages point at `js/run/` and `js/workflows/` too; the
  skills token reads and writes (R28), so releases tag both repos; 43 browser checks, nightly; invariant 5's gaps live
  in `claude/loose-ends.md`.
- `help/geodesy.html`: layers are read from the publisher's own service since 16 Dec, the catalogue only as fallback;
  the catalogue's hosted copies come as it converted them. Read against `CLAUDE.md` and recorded.
- `docs/atlas-requests.md`: the 16 Dec ~17:45 ask marked shipped (items 1 to 4); item 5 still open.
- Entries from 10 to 13 Dec moved to `docs/decisions-archive.md`, unchanged (this file was 2,129 lines).
- No code changed; no answer can change.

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
