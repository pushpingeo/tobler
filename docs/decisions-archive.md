# Decisions log: archive (before 19 Dec 2026)

Older entries moved out of [`docs/decisions.md`](decisions.md) on 8 Dec 2026 (before 1 Dec), 14 Dec 2026 (1 to 9 Dec) 16 Dec 2026 (10 to 13 Dec), 21 Dec 2026 (14 Dec), 22 Dec 2026 (15 Dec, up to 08:10) 25 Dec 2026 (15 Dec evening to 17 Dec) and 26 Dec 2026 (18 Dec), unchanged, newest first. Work package R (30 Nov) stays in `decisions.md` because code points to it.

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

## 30 Nov 2026 (afternoon): the OpenStreetMap copy for the Netherlands; the github.io 403
From Rob's log (Jorrit Winfarm, Lake District, and west of Zuid-Beijerland, NL; page pushpingeo.github.io/tobler).
- **NL copy read.** The atlas published `osm/nl.json` on 27 Nov (12 provinces, Zuid-Holland included); Tobler only
  read `uk`. `CONFIG.osmSnapshotMarkets` is now `["uk", "nl"]`, tried in order; each manifest's outline decides. UK
  sites are unchanged (uk answers every kind and the loop stops). NL sites get homes, schools, health care, power
  lines, substations, pipelines, main roads, railways, aerodromes, wind turbines, water bodies and watercourses from
  the copy instead of Overpass. No B roads in NL (UK only).
- **Copy-only kinds no longer wrap the copy's error twice** ("couldn't be read (Tobler's copy … couldn't be read
  (403))").
- **The 403 is not explained yet.** Every successful copy read in the 23-29 Nov digest was from asktobler.com (`/`);
  every github.io session (`/tobler/`, visitor 54b2…) got a 403 or went to Overpass. A 403 reaching the code means
  the response was readable, so the bucket's CORS answered. From GitHub's runners the bucket answers both origins
  with 200 and the right CORS headers, with and without Referer (`osm-timing.yml` now checks both origins and nl).
  Not reproduced: the cloud browser has no WebGL, so the workspace doesn't start there. Open: whether it's the
  origin or the device and network behind visitor 54b2. Asked Rob to run the same screen on asktobler.com from that
  device.

## 30 Nov 2026 (morning): Almondvale log fixes
From Rob's log (a 110-flat housing site off Almondvale Parkway, Livingston, screened first as hydro by mistake).
- **What's planned, from words:** a denial before "as a" or "for a" ("not as a hydro site, but a housing site") now
  refuses that name (`DENIED_RE`, `js/assetwords.js`); before, "as a" won and the screen held to ask between housing
  and hydro. "flats", "apartments", "apartment block" and the counts "flat", "apartment" are housing
  (`catalogue/assets.json` general row). Risk: "on the flats" isn't read (no lead word); "for the tidal flats" would
  be. Judged rare.
- **The screen chip** reads the person's words before asking: if they already said what's planned (one thing, or a
  general screen), it fills the request and the screen reads the words itself. Before, it asked whenever the place
  hadn't been screened, ignoring "a housing development of 110 flats" in the first message.
- **Housing is a quick pick** (land only, third), sent as `other` with planned "housing development": the general
  defaults and the housing extensions, as the words already gave. A housing asset row of its own is on the
  enhancements list.
- **One progress indicator:** while a run's card is up, the activity line under the conversation stays empty (no
  "Thinking…", no step line). The card's step says "Checking the must-check layers and boundaries: 12 of 29 done ·
  35 s so far" (unit on the same line); OpenStreetMap and the offer search show on the card.
- **The atlas's own error text stays out of replies:** `plainWhy` in `js/bringin.js` turns "D1_ERROR: D1 DB is
  overloaded…" into "it was busy; try again in a minute". The full text stays in the run record and the log.
- **A check's evidence line isn't given a second distance** (it already ends "nearest Calderwood, 1.9 km"): card,
  report page and the log.
- **Not done here:** the developable area still runs housing as "general (no asset type)", which is what its rules
  have. It moves with the housing asset row.

## 30 Nov, early: the gate's scorer, "found, named differently" (plan step 2)
**Rob's decision (29 Nov):** a feature of the same kind where the document puts it, but named differently, scores
as found and says so; a general rule, never a per-case alias. Built in `scripts/replay-score.mjs`
(`namedDifferently`, `consonantKey`):
- Tried only after the normal name match fails, only on features from the fact's own check, and only where
  `inPlace` puts the fact. Named differently and somewhere else stays a miss (never "found elsewhere").
- The test for "same name": drop the fact's own kind words ("reservoir", "loch") from both names, ignore spaces,
  vowels, accents and doubled letters, and the consonants left must be identical, at least four of them. Names with
  numbers never qualify (road numbers match exactly). A generic label ("Stream", "Water body", "Pond") never stands
  in: that would be position alone.
- The row keeps `outcome: "found"` with `named_differently: true` and the run's name, so the threshold, regressions
  and the judgement score need no change. The report's headline says how many, and a section lists each pair.
- Why consonants: the drift seen is anglicised Gaelic and Scots spelling in OpenStreetMap, where vowels change and
  words join or split. Alternative was a looser edit distance (two or three letters), which matches unrelated short
  names more often and has no natural cut-off. Known false match: two different lochs with the same consonants
  ("Ard"/"Ord" shapes) at the same position; the four-consonant floor and the position test make it rare, and the
  report lists every pair for a person to see.
- Re-scored offline on `gate-2026-11-29-steps23-c`'s saved records: 59 of 60 (was 57); only the two water facts in
  the plan changed; R1's unnamed burn stays a miss (asked Rob whether position alone may count). Committed outputs
  left as they were; the live gate run is the record.

Tested: `npm test` (two new tests in `replayscore`, made-up names). No page code changed, so no browser checks.

## 30 Nov, morning: "found by position alone" (Rob: yes)
Rob agreed that an unnamed feature of the same kind on the site counts as found. Built as `byPosition` in
`scripts/replay-score.mjs`, tried after the name match and the named-differently rule:
- Only for facts the document puts **on the site or next to it**. Further out, "something of this kind within 3 km"
  says too little, so a fact at a distance still needs a name. (My narrowing of Rob's yes; he was asked about "on the
  site".)
- Only a feature from the fact's own check whose source gives no name of its own ("Stream", "River", "Water body").
  A feature with a different real name is another place and never stands in, unless the named-differently rule
  says it's the same one.
- The row keeps `outcome: "found"` with `by_position: true`; the headline counts them and a section lists each.
- Re-scored offline on `gate-2026-11-30-named-differently`: 60 of 60, threshold met; only R1's Tomlachlan Burn
  changed (an unnamed "River" crossing the site). Committed outputs left as they were.
- Rob asked which kinds the named-differently rule reaches: every kind the scorer matches by name (designations,
  heritage records, landscapes, ancient woodland, roads, aerodromes, water). Left as is.

Tested: `npm test` (one new test in `replayscore`). No page code changed.

## 30 Nov, morning: two developable-area bugs from the 30 Nov digest (Rob's Brimstage log, S29)
- **The crash** ("Spread syntax requires ...iterable", twice, 26 Nov, Safari's wording). `js/osmchecks.js` kept a
  feature's other pieces in `parts`, then `Object.assign`ed the relation fields over it, and `js/relation.js` sets
  `parts` to a count for a lone multi-part shape. A multipolygon from Tobler's copy of OpenStreetMap (live since
  26 Nov; Overpass never returns one) turned the list into a number, and the area budget spread it. The list is now
  `pieces`; `parts` only ever means the count. Side effect, also fixed: evidence copied `parts` (`relationPart`'s
  KEEP), so a road or stream in several pieces carried every piece's geometry in its properties (38 such features in
  one gate record, R11). Evidence now carries no piece shapes.
- **Copy relations took nothing off.** The budget skipped every OpenStreetMap relation as "mapped only as a centre
  point", true of Overpass, false of the copy, which has the whole shape. A loch or building mapped as a
  multipolygon was left in the net area, and the card said it was a centre point. Now skipped only when its geometry
  is a point. This can make a net area smaller; it's the code doing what the card already said.
- Tested: `npm test` (new tests in `osmchecks` and `ntrrun`; the `ntrrun` one fails on the old code with both bugs),
  browser checks budget, osmcopy, choice, run-card. The gate, since the run's data path changed.

## 30 Nov, mid-morning: the "building an office" loop, and a taller sheet on a phone (Rob's Jubilee Gardens log)

**The loop.** Rob asked to build an office on Jubilee Gardens. The table has no office row, so `readAsset` read
nothing; the analyst passed `planned: "building an office"`, `settleAsset` offered it as a guess, and the guess
button sent "Screen Jubilee Gardens as a building an office site." That message still had no table name in it, so
the screen asked again: four times, picked and typed, until Rob gave up and picked Housing. Fix (`settleAsset`,
`js/assetwords.js`): when the asset is `other` with a `planned` phrase, and that phrase appears word for word in one
of the person's messages for this place (not just after "not", "no", "rather than"…), it counts as their words and
runs. That also settles it on the first ask, since Rob's first message said "building an office". A row the table
has (solar, wind) still needs the table to read it. The run is general defaults with the phrase as its label, the
same reach as before. Unit tests in `test/assetwords.test.mjs`.

*Judgement call:* the phrase is the analyst's, matched against the person's text. A paraphrase ("offices" for "an
office block") still asks once; the guess button's own message then matches, so it can't loop. Whether to add an
office row to `catalogue/assets.json` (with a sourced reach, like warehouses) is Rob's call; it isn't done.

**The phone sheet.** On a 390 × 844 phone a run card had about 190 px between the panel's headers and the chips.
The sheet now has three heights: lowered, half (52vh, as before) and tall (88vh). A run card opens it tall and
scrolls to the card's heading; tall hides the place line and the skill chips; tapping the message box sets it back
to half; the handle steps lowered → half → tall → lowered. The heading is smaller on a phone. The card now gets
about 560 px. Hiding the chips on `:focus-within` was tried first and dropped: the layout moved under a tap as focus
left the box (the run-card check caught it).

### 30 Nov evening: real runs as output fixtures
Rob's five runs of 30 Nov (Scoop Hill, Granary wind farm, Hackney warehouse, flats at Almondvale, Angola Bloco 6) are
in `test/fixtures/runs/`, from the data packs he put in `tobler-logs`. `scripts/build-run-fixtures.mjs` rebuilds them.
The repo is public, so a source feature keeps its shape only where the data pack's copy rule says its licence is open
(tick box off). Scoop Hill loses 72 shapes from the EA's conditional licence; their properties stay. Shapes Tobler made
(the site, budget areas) stay. `scripts/browser-fixtures.mjs` opens the report, map series and data pack from each,
desktop and phone, with a blank basemap and no atlas. It proves layout on real geometry, not the basemap's look.
First catches: (1) a long source URL in the report's facts list (Hackney's reach source) made the phone page 674 px
wide; facts now wrap (`minmax(0, 1fr)`, `overflow-wrap: anywhere`), the workspace's run card too. (2) Page 1 doesn't
fit one A4 page on four of five real runs: Bloco 6 276 mm, Hackney 270, Granary 381, Scoop Hill 388, against 267.
The made-up busy run in `browser-sheet` passes, so it isn't realistic enough. How to cut page 1 changes what it says,
so it's Rob's call; the fixtures check fails until then.

## 29 Nov 2026, morning: a topic sheet draws what its findings cite (the F-06 sheet, Edinburgh)

- **Seen by Rob** on the Edinburgh series (28 Nov night): the ground and soil sheet had F-06 ("Permitted industrial and
  service sites near the search area") in its key as "not drawn on this map", with nothing on the map. Rob: if the
  topic has a finding, it has features, so it should have a map.
- **Cause:** a topic sheet kept only features whose own topic matched the sheet. F-06 is a ground and soil finding, but
  its three SEPA sites (E34 to E36) were read by `air.permitted-sites` and carry its topic, air and climate. They were in
  the run (and in the link) and were dropped by the filter. Not the dataset-title join (that lead stands, untouched).
- **Fix:** a topic sheet draws its topic's own layers plus every feature a finding on that sheet cites, whatever topic
  the feature is filed under (`js/mapsheet.js`). Cited features keep their own topic's colour and legend entry
  ("Air and climate: Permitted industrial and waste sites" on the ground and soil sheet): the legend names the layer,
  the key names the finding. The single sheet's picker now offers every finding's topic, then any other topic drawn
  (`js/sheetpage.js`); ground and soil wasn't offered there either.
- **Checked on Rob's own link:** ground and soil now draws 3 features to 230 m. From the link alone the water sheet
  still has nothing: F-01 cites the surface water check as a whole, and a link carries only features cited by id. From
  the run in the browser (how the series opens) it draws. Leaving out a sheet with nothing to draw wasn't built:
  with this fix the only empty case is that link-only one, and the sheet already says why.
- No gate: no answer changes.

## 29 Nov 2026, morning: outputs open from the report; icons; the buffer pulse (Rob)

- **One way out of the chat.** The run card's row is now **Open report** and **More** (three dots: Copy share link,
  Download run (GeoJSON)). Map series left the card and is on the report's toolbar; the data pack goes there too in
  step 2e. Rob: "the map series link should probably just be a button at the top of the report". Answers 2d's first
  question for the series (the old single-sheet button is gone from the report); whether each topic's map also sits on
  its report page is still 2d's.
- **The report's toolbar** (screen only, never printed): Map series (map icon; "Maps" on a phone), Copy link (link
  icon; icon alone on a phone, named for screen readers), Save as PDF (printer icon; "PDF" on a phone). Map series
  shows for a screen with a presentation CRS, not an area budget. The report keeps `?p`, so the series draws the
  whole run; Copy link leaves `?p` off (it means nothing in another browser).
- **"Show on map" is now Zoom to this run**: a crosshair icon in the card's header (Rob asked what it was for: it
  puts the run's findings back on the map at its own distance and zooms to them, like Zoom to layer).
- **Icons: Tabler, MIT** (Rob chose it over hand-drawn): seven outline SVGs copied into `js/vendor/icons/` with the
  licence, used as CSS masks so they take the text colour. No CDN. Rule: an icon alone only where the symbol is
  universal (link, more, zoom); Tobler's own actions keep a word.
- **The buffer pulse** (picked 27 Nov; Rob, 29 Nov: "use that for processing time"): the site as a red point
  (`--pole`), two rings growing out, features lighting as a ring reaches them (timed from each square's distance).
  Shown while a screen's checks run and for `find_features_near`; the globe stays for thinking and other look-ups.
  The reduced-motion rule freezes it.
- **Download run (GeoJSON)** stays in More until the data pack (2e) holds the run record; then it goes.
- Tested: `npm test`; run-card browser check (195 pass, desktop and phone: card buttons, zoom, pulse while screening,
  menu on screen); sheet browser check (38 pass: toolbar on one row with icons loading, series opens with `?p`).
  Screenshots looked at. No gate: no answer changes.

## 29 Nov, mid-morning: the pulse where it's seen; data on the report's toolbar

- **The buffer pulse, seen.** Rob: it didn't appear to be there. It was, but at 16 px in the activity line, under the
  progress box, it read as a faint dot. Now a 26 px copy sits beside the progress box's title for the whole screen
  (where the eye is), and both draw stronger (rings 1.6 px at .7, squares .8). The run-card check measures it (at least
  24 px, animating).
- **Download data moves to the report's toolbar** (Rob: "move the download data button to the report header"), ahead
  of 2e rather than after it: download icon, "Download data" ("Data" on a phone), between Copy link and Save as PDF.
  For now it gives the run as GeoJSON with the disclaimer first; 2e makes it the data pack. It reads the run through
  `js/runsource.js`: the whole run when opened from Tobler (`?p`), else the link's run, with a `partial` line in the
  file and `-from-link` in its name.
- **More is gone from the run card.** With download off it held only Copy share link, so that's now a link icon
  beside Open report (named for screen readers). Supersedes "the card holds nothing besides Open report, More and the
  zoom icon".
- Tested: `npm test`; run-card browser check (195 pass, desktop and phone); sheet browser check (40 pass: four
  buttons on one row on both, the download read back as GeoJSON from a link). Screenshots looked at. Not tested: the
  whole-run download from a real project (same `openRun` the sheets use), the live site. No gate: no answer changes.

## 29 Nov, late morning: step 2d, the report on the map engine

- **Page 1 stands alone** (design, 28 Nov): the headline, the site map with its bands, **On the site** (each check
  with something on or crossing the site, with its share where known), **Around the site** (by band, nearest first,
  one line per check), **Not checked** (always shown, with the topics that have no check). Every line is written in
  code from the run's checks (`pageOne` in `js/report.js`), never by the analyst. The analyst's summary is kept, after
  page 1, headed "The analyst's summary" and marked as the model's.
- **A page per topic with findings**, in the card's order (Rob, 29 Nov: each topic's map on its report page as well
  as in the series): its map, its findings (the card's table), the evidence nearest first (what, where, class, source
  and date) and the topic's checks. A finding's class shows on its closest evidence row only, since that row set it.
  Then **Other topics checked** on one page: every topic with no finding of its own, its checks listed (a feature
  there may still be cited under another topic). Then the back pages: the site and what was screened, what still
  needs checking, method (with the coordinate statement), **Appendix: sources and licences** (the one the sheets
  point to), the disclaimer.
- **Report maps** (cartography skill, section 1): the map face from the series engine, alone, 180 × 100 mm on page 1
  and 180 × 110 mm on topic pages, in the run's presentation CRS with the warped basemap; no ticks or coordinates;
  north arrow by the corner rule; a simple scale bar (round length, labelled once) in the quieter bottom corner not
  taken by the arrow. The key under each is the engine's legend (only what draws). The caption carries the basemap
  attribution. Drawn plain at once, then the basemaps one at a time, as the series.
- **Fallback:** a run without a presentation CRS (before 28 Nov), or where the registry doesn't answer in 15 s, gets
  the old live maps (Web Mercator, for display), and the caption says so and why. An area budget and runs from
  before checks keep the old single-page layout unchanged.
- **The report reads the whole run** through `js/runsource.js` (agreed 29 Nov), as the sheets and the download do.
- **A search area draws dashed on engine maps** (report and series), keyed "The search area". It wasn't before in the
  series: a gap since 2c.
- **A basemap style that doesn't load fails at once** (`js/basemapwarp.js`), not after the 30 s timeout, and the
  report doesn't try again for its other maps. Before, a page with tiles blocked waited 30 s a map.
- Tested: `npm test` (report tests 8, two new for page 1 and topic pages); all 15 browser checks pass (sheet 51 with
  a new whole-run report: four engine maps with basemaps, page 1's lines, topic pages, appendix, a 7-page A4 PDF,
  download is the whole run). Screenshots and the PDF looked at, desktop and phone. Not tested: a real run on the live
  site; whether page 1 still fits one A4 page on a busy run (R21 has about 20 page-1 lines; it may run onto page 2).
  No gate: no answer changes.

## 29 Nov 2026: OpenCage compared with Nominatim (evaluation only, Rob)
Rob took OpenCage's free trial (key in the `OPENCAGE_KEY` secret) to see whether it should replace or back up public
Nominatim. Nothing in the product changed: `scripts/geocoder-compare.mjs` and `geocoder-compare.yml` run the 203
distinct `find_place` searches from `pf-v4-described` through both, with the workspace's own Nominatim parameters.
Results: `eval/geocoders/gc-v1/`.
- **Found something:** OpenCage 131 of 203, Nominatim 120. Where both answered, 107 of 117 top results within 1 km:
  mostly the same OpenStreetMap data.
- **Sites (each site's first search, 48):** OpenCage answered 22, Nominatim 19; top-result median 9.1 km against
  9.4 km; within 5 km 9 against 8. Its extra wins are named assets (Upper Trishuli-1, best of five 3 km; Port of
  Acajutla, 1.2 km). Nominatim alone found Nachtigal dam (19 km).
- **OpenCage falls back to coarse answers:** "FRV Solar Jordan" returned Jordan itself (confidence 1, 154 km);
  "Aurora Gold mine" a place 127 km away at confidence 9. Its confidence is the size of the result's box, not
  whether it's right, so any use must reject country- and region-level answers unless an area was asked for.
- **The ten gaps over 10 km** are mostly same-named villages (Tobene, Sembehun, La India, Isimba) or OpenCage giving
  the district instead of the village. Not judged: there's no truth for those anchors.
- **Doesn't touch Overpass:** the timeouts outside the core markets are feature searches, which neither geocoder does.
- Not decided: whether to add it. It's a new external service and its key would live in the Worker, both Rob's call.

## 29 Nov, late morning: page 1 back to the mock-up's layout, on one page

- Rob: page 1 spilled over a page and wasn't the layout he'd reviewed. It had become the screen layout (a stacked
  label/value list) rather than the mock-up's. Now, as the mock-up: a masthead ("Site screening · constraints screen",
  the site's name, asset, area, setting, date and run; Tobler on the right), the headline in bold without the box, the
  map, then the lists as compact bullets ("**Label**: line") in two columns, bands as small grey labels. The three
  lists (on the site, around the site, not checked) flow through two balanced columns, so a busy run still fits.
- To fit: two classes of one check in the same band share a line ("Flood Zone 3, 30 m; Flood Zone 2, 20 m"); a
  service's own error text is cut to its plain reason on page 1 (the topic's checks keep it whole); a shorter caption;
  print sizes of 8 to 8.5 pt for the lists; **the page-1 map is 180 × 95 mm, not the mock-up's 105**, to leave room.
- The sheet browser check now measures page 1 in print: the made-up run 180 mm, and R21's 24 page-1 lines 251 mm,
  of the 267 mm an A4 page holds at the report's margins. A run with much more than R21 on page 1 could still spill.

## 29 Nov, midday: the report after Rob's Linlithgow PDF

From Rob's printed report (Oracle campus, Linlithgow, 22 pages):
- **No browser header or footer.** The date, title and long address at the top and bottom of each page were Chrome's
  own. The report's `@page` margin is now 0, which Chrome takes as "no room for its header and footer"; the margins
  are padding on `main`, repeated on every page (`box-decoration-break: clone`, Chrome 130+), and a fixed footer
  prints on every page: "Tobler · screen a site of your own at asktobler.com" and the site, screen and date. Tested in
  headless Chromium's PDF (margins on every page, the footer on every page); Chrome's print dialog itself not tested.
- **The headline in plain words**, written in code (`reportHeadline` in `js/report.js`): "Four kinds of constraint are
  on the site or right beside it: … Nearby: Linlithgow Loch (nationally designated sites, 320 m), …, and one more."
  Nearby is the nearest three of the other findings by their closest evidence's name and distance. The counts of
  checks moved to the Not checked heading ("Not checked: 6 of 45 checks"). The card and chat reply keep their
  headline.
- **Rings on wide maps:** a ring closer than 3 mm on paper to the next ring out (or to the site, for the innermost)
  isn't drawn, inner first; rings draw a little darker. Applies to the series too.
- **The AI's part, said plainly:** "Summary from the AI analyst", with a note that what was found, where and how far
  is measured by Tobler from the published data (page 1, maps, tables), and that this summary and the words describing
  each finding are written by the AI from those measurements; if they disagree, go by the measured figures.
- **Less repetition:** the sources appendix lists each layer once (a check naming several layers is split, and
  layers are keyed by name); topic pages drop the separate evidence table, the restated class line and the source
  note, and evidence lines drop the publisher (the appendix has it); "What still needs checking" leaves out gaps
  that repeat page 1's Not checked, and is headed "Also not checked".
- Not done, for Rob: short links (see the reply of 29 Nov). Tested: `npm test`; sheet (55), run-card (195),
  search-area, out-of-date, study browser checks; the PDFs looked at.

## 29 Nov, after midday: a QR code to asktobler.com (Rob)

- Rob chose a link to asktobler.com with a QR code over short links to each report (which would have meant storing
  runs on the Worker). The printed page 1's masthead has "Tobler", a 12 mm QR code and "asktobler.com" under it; on
  screen only "Tobler". The code is a fixed file, `img/qr-asktobler.svg` (https://asktobler.com, version 2, level M,
  25 modules at 0.48 mm), made once with Python's `qrcode` package; no library in the page. It decodes from the
  printed PDF rendered at 300 dpi (OpenCV). The footer on every page still names asktobler.com.

## 29 Nov, early afternoon: sources grouped by publisher and licence

- Rob: OpenStreetMap's licence was repeated line after line in the sources appendix. Now one entry per publisher and
  licence (`sourceGroups` in `js/report.js`): "**OpenStreetMap**: aerodromes; B roads; …; wind turbines (completeness
  varies; Tobler's copy, data as of …). OpenStreetMap contributors. ODbL 1.0 (…); queried 2026-11-29." A shared
  prefix and a shared bracketed qualifier are said once; a layer name's trailing "(publisher)" is dropped where it
  only repeats the publisher; dates show as one date or a range. A publisher with two licence wordings keeps two
  entries (they say different things).
- Fixed: `b62af12` split layer names on every "; ", which cut OpenStreetMap's names inside their brackets. Names now
  split only on semicolons outside brackets.
- Parked (Rob): the QR code opens asktobler.com, not the run. Linking to the run waits for accounts.

## 29 Nov, afternoon: page 1's key lists the findings

- Rob: page 1's map shows F numbers the page never explains, and its key lists every layer. Now page 1's key is the
  site, the bands, then one line per topic with its findings, in the card's order: "Water: F-01 surface water
  flooding; F-05 flood zones". Each finding is named by its check's label (code, not the analyst's title). Topics
  drawn only as context are listed by name alone. The layers behind each topic stay in each topic page's own key
  (they were already there). The caption says the numbers are listed below and each has a page after.

## 29 Nov, afternoon: step 2e, the data pack

Download data on the report's toolbar now opens a small panel and saves one zip, built in the browser
(`js/datapack.js`, no DOM; the page part in `js/reportpage.js`): a GeoPackage (site, distance bands, features found by
topic and geometry kind; checks, findings, sources and an "about" table), `checks.csv`, `findings.csv`, `sources.csv`
(UTF-8 with a byte-order mark for Excel), a QGIS project, `run.json` (the run record) and a README.
- **New dependency (approved 28 Nov): sql.js 1.17 (MIT)**, vendored as `js/vendor/datapack.js` (its browser build, with
  fflate's zip) and `js/vendor/sql-wasm.wasm` (688 kB), loaded only when the person asks for the pack. GeoPackage written
  by hand to the 1.2 spec (required tables, `application_id`, `user_version`, the geometry blob); no R-tree index.
- **Licences (Rob: "could we give the user the choice?").** Features from openly licensed layers are copied; the rest go
  as links only (service address and licence in `sources.csv`, properties kept in `run.json` with no geometry and the
  reason), unless the person ticks "also copy layers whose licence isn't confirmed for commercial use". Then each copy
  carries its licence class and a note. The README says Tobler doesn't license the data. This is stricter than the
  GeoJSON download it replaces, which held everything. A check's record with no licence takes its features' licence.
- **Coordinates (Rob: source CRS would be cleanest, else WGS 84).** Source CRS isn't available honestly: `fetch_features`
  returns WGS 84 shifted by the publisher's server, so writing features back into a grid would add a transformation.
  The GeoPackage holds them in WGS 84 as stored. The QGIS project opens in the run's presentation CRS (invariant 10),
  and QGIS reprojects for display with its own transformation (the README says so). CRS definitions for map files come
  from `js/presentation.js` (`crsDefinition`: its grids and UTM, plus WGS 84 and Web Mercator); QGIS matches them by
  code (tested for 27700, 4326, 3857, 32630).
- **Live services in the QGIS project** only when the atlas gives the service's native CRS (requested today); QGIS
  needs it named, and asking the server for WGS 84 both hands it the datum shift (lesson 12) and breaks QGIS 3.34's
  ArcGIS area filter. Until then the services are listed in `sources.csv` with their addresses, and the README says how
  to add one.
- **Rich attributes (Rob).** Each feature: the check that found it and how far it looked (and who set that), the
  measured distance, on site or not, the report's own wording of where it is, band, relation, share of the site,
  the findings citing it and their class (only on the finding's closest evidence; otherwise "from E6"), the AI's
  wording in its own column (`finding_words_ai`), source, licence and service, a `summary` and `description` for
  popups (written by code; QGIS display name and map tip), a step-by-step `lineage`, and `ai_part` saying what, if
  anything, in the row is the AI's. The site and bands carry summary, description, lineage and AI part too; a site
  found from words says the AI proposed the place and the person confirmed it.
- **From a link alone** the panel, README, `about` table and `run.json` say the pack is partial.
- **Not yet:** the Pro `.mapx` (next, once Rob has tried a GeoPackage in Pro); services in the project (atlas).
- Tested: `npm test` (11 new tests, invariants unchanged); the sheet browser check (58, the pack on desktop and phone,
  link-only and whole run, the zip unpacked and the GeoPackage read back) and the run-card, search-area, out-of-date,
  study, units and budget checks; GDAL 3.12 (pyogrio) reads the GeoPackage; **QGIS 3.34 opens the project** headless:
  layers valid, project CRS EPSG:27700, rendered, display names and map tips, and a live Natural England service
  layer drawn when named in its own CRS. Not tested: Chrome's own download on a real phone; a real run's pack (the gate
  keeps no geometry); the atlas's `get_dataset` through the live Worker.

## 29 Nov, late afternoon: the judgement score (review with Rob)
A cold review of the plan, the code and the gate (`claude/review-2026-11-29.md` in the project) found two things the
plan understated. The gate's "48 of 48" is 48 of the 93 must facts the documents state (27 have no check, 11 a check
the run didn't include, 7 a source off or missing): quote it as 48 of 93. And the gate scores the checks only, so the
analyst's one call had no measure at all. Rob: go ahead and measure it.
- **`scripts/judgement-score.mjs`**, pure, no model, no network, from the gate's own run records. Four properties of a
  run and one across runs: a risk line against the flag's own evidence (says on the site, says at the edge, a stated
  distance, or evidence on the site that the line doesn't mention); must checks with something on the site or at its
  edge that no flag cites; must facts the gate found that no flag cites (from `scores.json`, by the feature or by its
  check); how many screens sit at the 8-flag limit; and, between runs of the same site, the share of cited checks in
  common. The alternative was a second model grading the summary: slower, dearer and needing its own checking.
- **It reports and never fails the gate.** `replay-gate.mjs` writes `judgement.md` and `judgement.json` beside
  `report.md`. A threshold waits until Rob has read a few (invariant 9).
- **Calls made:** adjacent is within 50 m, as `js/relation.js`; a stated distance matches within 10% or 50 m; a line
  naming two things passes if either sits where it says; only the risk line is read (it's what the card, the map key
  and the report print); a size ("180 m turbines") isn't a distance unless a place word sits beside it; units in a
  line are converted by `js/units.js`.
- **First result, on `gate-2026-11-28-wirral`:** 2 of 62 risk lines at fault (both mild); 23 of 23 must checks on the
  site cited; 44 of 48 found must facts cited; 7 of 8 screens at the flag limit. Across the last three gate labels the
  same site cites 72% to 86% of the same checks, but those runs differ in code too.
- **Next:** the same commit screened three times (`gate-2026-11-29-judgement`, `-b`, `-c`) for a true repeat figure.
- Tested: `npm test` (12 new tests; the factor guard in `units.test.mjs` caught a conversion table in the first draft);
  the score read against the eight run records by hand, two false alarms removed; the gate re-scored offline with the
  new lines, its old outputs unchanged. Not tested: the browser checks (nothing they cover changed).
- Also from the review, in the plan: the Pro `.mapx` is parked until Tobler has been shown; the hold before a run is
  to say what will be screened (feedback from two people Rob showed it to); the plan was cut to about a third, with
  leads and standing calls moved to `claude/plan-leads-and-standing-calls-2026-11-29.md`.

## 29 Nov, evening: the same commit screened three times; the understating rule narrowed; a gate workflow fault
- **Three repeats** on one commit (`gate-2026-11-29-judgement`, `-b`, `-c`; the gate green each time, 49 of 49 must
  facts with a check, 93 in all). Risk lines at fault: 0, 5 and 1 of about 64 flags. Nearly all are one habit: "at the
  site's edge", "next to" or "adjacent" for something 80 m to 690 m away. Must checks with something on the site,
  cited: 23 of 23 every time. Found must facts cited: 44 to 46 of 49; the same few are left out each time (a SAC on
  R2's site, an airfield at 2.1 km, a railway at 140 m, best farmland on R21's site). Every screen is at the 8-flag
  limit. Checks cited in common between two runs of the same site: 0.71 (R11) to 1.0 (R5), median about 0.87; what
  comes and goes is mostly distant or secondary (schools, a second designation, landscape at range), not what's on
  the site.
- **The understating rule was too eager** on the new runs ("Site lies in river and coastal flood zones", "The site is
  Class 2 agricultural land" counted as not saying on site). It now fires only when something cited is on the site,
  the line has a near word, and nothing in it could mean on the site. A miss is better than a false alarm in a score
  people will quote. The earlier figure for `gate-2026-11-28-wirral` is 2 of 62, not 3.
- **Gate workflow:** two runs started 20 seconds apart both wrote `runs/latest.json`; the second run's commit hit a
  rebase conflict, its results never reached main, and the step showed green. Fixed: this run's copy wins on a
  rebase and the step fails if nothing is pushed. My first fix broke the step (`git rebase --abort` exits 128 under
  `bash -e` when there's no rebase) and lost another run's results; the second fix is tested by the run that
  followed. Five gate runs were spent where three were needed.
- Tested: `npm test`; the three live gate runs wrote `judgement.md` themselves, so the new lines in
  `replay-gate.mjs` are proven live.
- **29 Nov, night: one atlas request for the gate's data gaps** (`docs/atlas-requests.md`), asked for by Rob after the
  gap was explained: new OpenStreetMap kinds (settlement, path, woodland, cemetery, power station), local landscape
  designations, an open peat source, landscape character, local nature sites, conservation areas, green belt, core
  paths and rights of way, and a yes-or-no list of things probably not published. The 11 water facts are Tobler's
  own (the checks exist but are the developable area's only) and go with the flag-limit work, since more findings
  will compete for the eight flags.

## 29 Nov, night: eight decisions from Rob (question cards)
1. **Risk wording:** code writes a flag's place words ("on the site", "80 m from the edge") from the measurement; the
   analyst writes only what the thing is. (Not: code correcting the line afterwards; not: leave it.)
2. **Flag limit:** raise from 8 to 12 and measure with three gate runs; keep it only if fewer found must facts are
   left out of the flags. (Not: no limit grouped by topic; not: keep 8 with an "also found" list.)
3. **Data pack:** the licence default stays as built: open-licence layers copied, the rest as links unless ticked.
4. **Saying what will be screened:** every site waits for the one-tap confirmation, drawn and uploaded ones too.
5. **Peat:** stays off until the atlas finds an open-licensed source; "not checked" meanwhile.
6. **Water checks** (watercourses, water bodies) go on for the constraints screen, in the same change as the flag
   limit, measured together by the gate.
7. **Held-back sites:** answers in a private repo, scored by an Action, only totals published. Needs a new private
   repo from Rob.
8. **Project docs:** Claude lists the superseded ones with a reason each; Rob approves before anything is deleted.

## 29 Nov, late night: steps 2 and 3, code writes the place words; 12 flags; the water checks on for the screen
**Step 2, the risk line (Rob's decision 1).** A screen's flag now carries the analyst's `what` ("Homes") and
`concern` ("noise and fire safety during construction"), and code writes where it is, from the flag's closest traced
evidence: "on the site", "crossing the site's edge, 4% of the site", "at the site's edge", "80 m from the edge",
"in the search area". Where the flag cites things in more than one place, or a count, it says "at least one on the
site" or "nearest 130 m from the edge", never that both are there. The line is built at display time by
`riskLine` (`js/relevance.js`), so a units switch is a redraw; `risk` is still stored, in metres, for anything that
reads it. Every copy to the person uses it: the card, the report's rows, the map key, the data pack (a new
`finding_lines` field and a `line` column in the findings table; `finding_words_ai` and `what_the_analyst_wrote`
keep the analyst's own words apart), the share link (allow-list), `get_run`, and the cut-off summary (now rebuilt
from the traced flags). Old records and studies (no `what`) show their words as they were.
- **The guard.** One list of place words, `js/placewords.js`, now read by both the run and the judgement score (moved
  out of the score). If the analyst writes place words anyway, code doesn't rewrite its sentence: a `what` with them
  is replaced by the check's own name for the thing (with the feature's name), a `concern` with them is left off the
  line, the analyst's words are kept in `analyst_words` and the change in `overruled`. The guard is wider than the
  score (it also catches "at 1.35 km", "at 4–5 km", "within the 45 km study area"); "185 m turbines" is a size and
  passes. Alternative: strip the phrase out of the analyst's sentence, which is the "code correcting the line" Rob
  turned down.
- The skill (4.4-draft) and the system prompt say `what` and `concern`, never where; the skill's old example
  ("Listed buildings at the site's edge") taught the habit and is gone.
- **The judgement score** reads the printed line, and adds two counts: lines whose place words code wrote, and of
  those, flags where the analyst's place words were overruled.
- Dry run on the 33 flags of four sites from `gate-2026-11-29-judgement-b`, their old lines read through the guard:
  0 faults. Two faults found and fixed on the way: a feature touching the edge read as "at least one", and one
  feature in a search area read as "at least one in the search area" (seen in the browser check's report).
- **Not covered:** the analyst's summary text and its "why" can still say "next to"; the score doesn't read them.

**Step 3, the flag limit and the water checks (Rob's decisions 2 and 6).** The analyst may raise 12 flags, not 8
(`FLAG_LIMIT` in `js/ntrrun.js`), recorded on each screen as `flag_limit`, so the judgement score reads the limit
the run had (8 for runs before). `water.watercourses` and `water.water-bodies` are on for screens, worldwide on land
(OpenStreetMap), at the flood zones' reach: 250 m local, 500 m regional, none at global scale (Rob, 29 Nov, question
card: "As flood zones", over edge only and the pollution checks' 500 m / 1 km). The developable area keeps its own
buffers. Things past 50 m class as "Pathway" (reached by water). Kept only if three gate runs show fewer found must
facts left out of the flags.
- Consequences seen in tests: the Netherlands now gets the two water checks; "look out to 5 km" now says "was 500 m to
  45 km" (they're the shortest count checks in a regional screen), and sets them to 5 km like every count check.

Tested: `npm test` (new tests in `relevance`, `ntrrun`, `datapack`, `judgementscore`), the worker's tests, all 15
browser checks, the search-area report looked at on desktop and phone. Old gate records re-scored offline: fault
counts unchanged. Not tested before the gate: a live model reply in the new shape (the gate is the test), the map
key's new line in a browser (the sheet's browser fixtures use old flags; the unit test checks the key's inputs).

**Results (29–30 Nov), gate run on branch `steps-2-3`, merged after.** First run (`gate-2026-11-29-steps23`, skill as
first written): 0 of 97 lines at fault, but the guard left 42 concerns off the card ("Homes close to the site could
be affected by…": the place restated inside the concern). The skill and prompt were reworded (the concern lists
effects, "not even in passing"), with no change to code. Then three runs of that commit (`-a`, `-b`, `-c`):

| Run | Lines at fault | Concerns overruled | Found must facts in no flag | Screens at the limit (12) | Must surfaced |
|---|---|---|---|---|---|
| -a | 0 of 96 | 4 | 1 of 57 | 7 of 8 | 57 of 93 |
| -b | 0 of 97 | 6 | 2 of 57 | 8 of 8 | 57 of 93 |
| -c | 0 of 98 | 9 | 1 of 57 | 8 of 8 | 57 of 93 |

Before (`gate-2026-11-29-judgement`, `-b`, `-c`): 0, 5 and 1 lines at fault; 3 to 5 of 49 found must facts in no flag;
8 of 8 at the 8-flag limit; 49 of 93 surfaced. **Step 2 is done** (0 in three runs of one commit). **Step 3: 12 stays**
(fewer left out: 1–2 of 57 against 3–5 of 49), and the water checks add 8 surfaced must facts. Still left out: R21's
best farmland (every run), R5's A836 at 1.66 km (once).
- **The gate's threshold fails** on three water facts with a check, every run. Two were found and named differently
  in OpenStreetMap ("Loch Ulgadail" for the document's "Loch Ulagadale", R2; "Loch Goin" for "Lochgoin Reservoir",
  R11, both crossing the site); R1's "Tomlachlan Burn" isn't named in OpenStreetMap, though five watercourses cross
  the site. No regressions. **Rob (29 Nov, question card): merge, and fix the scorer next** with a general rule: a
  feature of the same kind where the document puts it, named differently, scores "found, named differently", by
  position, never per case.
- Screens still sit at the limit (7 or 8 of 8), and the analyst sometimes sends 13 (R6 in `-a`, R19 and R21 in the
  first run). Code doesn't cut a flag the analyst raised, so the limit is the prompt's alone. Not changed: Rob to see.

## 28 Nov 2026 (morning): package D's search reaches (Rob)
- **What:** asset extensions from package D's research (`claude/research-asset-reaches.md` §1.1), UK only, where they
  reach further than a check's own default. Housing: SAC, SPA and Ramsar to 10 km, scheduled monuments, registered
  parks and gardens and battlefields to 1 km, ancient woodland to 1 km, National Parks, National Landscapes and wild
  land to 2.5 km (West of Ifield scoping; MOD PEAs). Warehouses: European sites to 10 km (East Midlands Gateway 2).
  Data centres: those heritage checks to 2 km, the landscape checks to 3 km (SDC M40 scoping opinion). Battery
  storage: the landscape checks to 3 km (two LVAs, thin evidence). Pipelines and cables: European sites 10 km, ancient
  woodland and heritage 1 km (HyNet ES; used for cables and lines until a source for those is read).
- **How:** a planned label (`general.planned`) may carry `extends`; its scale and footprint stay the general defaults,
  so the asset tool's list, the reading of words and the gate's `other` runs don't change. An extension may name
  `countries`, matched on the world outlines the site touches; none means everywhere (wind's, as before). Onshore only
  for planned labels. The card's note says some reaches are extended, each with its source.
- **Rob's calls, 28 Nov:** listed buildings stay at the check's reach for every asset, as for wind (fetch limit in
  towns). The PEA's "any asset" figures (10 km European sites, 1 km ancient woodland) stay in asset rows; check
  defaults are unchanged. Solar from Mallard Pass and Botley West only, leaving Great North Road out (R17 is in the
  gate). Then found: Botley West is R16, held back, so it can't be a source either; Mallard Pass alone (850 ha) adds
  nothing a regional-scale solar screen doesn't already have, and only a sub-5 MW array is local. **Solar has no rows
  yet**; it needs a source that isn't in the replay set.
- **Not done:** UK only (US, Australian and Dutch rows mostly have no check to extend yet). Overhead lines' 3 km LVIA
  (the pipeline-cable row can't tell a line from a pipe). Local landscape designations aren't extended (as before).
- **Approximations:** a pipeline's figures stand in for cables and overhead lines; a 171 ha housing scheme's study
  areas stand in for small sites (a 1 km heritage search at 10 ha is generous, not short). Either can change which
  features a run lists, never by cutting a reach.

## 28 Nov 2026, mid-morning: outputs designed, cartography skill, geodetic integrity

- **Step 2 is three outputs** (Rob): a report (A4, page 1 standalone), a map series (A3, maps only) and a data pack
  (offline zip first; "Open in ArcGIS" later, as the sign-in isn't reliable yet). Design: the project's
  `claude/outputs-design-2026-11-28.md`; mock-up from R21's gate run, reviewed by Rob three times.
- **Cartography skill** (`skills/cartography/`, 0.5): sheet layout, furniture, legend only for what draws, standard
  scales, ticks outside the frame and no grid lines, graticule or convergence note (never for navigation; grid lines
  overstate accuracy), a split north arrow in the first quiet corner (top left, top right, bottom left, bottom right),
  the disclaimer in the panel's small print.
- **One presentation CRS per run** (invariant 10): the country's standard grid where it has one, UTM elsewhere,
  chosen once and used by every output. First draft said UTM everywhere; Rob changed it after seeing UTM numbers that
  match nothing a UK consultant uses.
- **Checked:** Historic England's WGS 84 output for two listed buildings is within 1 to 2 m of EPSG:1314 applied to
  their native British National Grid coordinates (about 115 m with no shift). The warp from Web Mercator to the
  presentation CRS through a 64 px control grid matches exact proj4 to under 0.01 px.
- **Geodetic integrity** written up in `CLAUDE.md`: decisions in one place and recorded, control points and run-time
  cross-checks, "conversion unknown" said out loud.
- **Slip:** `25b1b71` was pushed without restamping (a skill file is a stamped asset), so `npm test` failed on main
  until `629ed5d`. The page was unaffected.

## 28 Nov 2026, late morning: step 2a, presentation CRS and geodetic checks

- **What:** `catalogue/grids.json` (Great Britain 27700, Northern Ireland 2157, the Netherlands 28992, Australia GDA2020 /
  MGA zones 46 to 59); `js/presentation.js` picks one per run and the run records it as `presentation_crs` (code, name,
  region, base CRS, the operation with its EPSG code, accuracy, direction and dataset version, and why); the share link
  keeps it; the report's method prints it. `js/crosscheck.js` compares a service's WGS 84 with Tobler's transform of its
  native coordinates. Invariant 10 tested. Historic England control points as a fixture.
- **How it picks:** sample points over the site (a 30 × 30 grid in an area, as `countrySplit` does); the region or
  other country holding the most of them wins, on real outlines (ONS for the UK, Natural Earth elsewhere). A grid only if
  that winner is a grid region; otherwise UTM for the zone holding most of the site. At sea: a grid only if its region is
  within 1 km (Natural Earth's accuracy); so offshore UK sites get UTM, as the industry uses there.
- **The registry decides the rest:** the grid's code is looked up (projected, not deprecated, the base the table says,
  the site inside its area of use) and the transformation from WGS 84 is `js/epsgtools.js`'s choice for the site, with
  "choose" (nobody to ask). Anything that stops it falls back to UTM, and the record says what and why
  (`fallback_from`). Judgement call: a UK run whose registry lookup fails shows UTM rather than no coordinates.
- **Projections are data, shifts never:** grids.json holds projection-only proj4 strings; `projectorFor` rebuilds the
  projection from the code (never from the record: a share link can be edited) and the transformation from the registry
  by the recorded code. The alternative, reading each grid's conversion parameters from EPSG, was more calls and more
  code for the same numbers; the control points and the Action check the table's strings.
- **Control points:** ten listed buildings across England, both coordinate pairs from Historic England's service
  (OGL). Through Tobler (EPSG:1314, reversed): median 1.8 m, max 3.8 m (west Cornwall) from Historic England's own
  WGS 84, which is probably OSTN15; without the shift, 92 to 132 m. Test tolerance 2.5 × the stated 2 m. NGR, the
  Easting/Northing fields and the geometry agree to a metre; proj4 and `js/coords.js` agree to a millimetre.
- **Gate host:** the replay gate now reads the EPSG registry directly (as the GIGS check does) so its runs carry the
  grid; offline it falls back to UTM and says so.
- **Not tested here:** the real registry (the workspace can't reach it): `presentation-check.yml` reads it for a
  place in each region and runs the control points, live too. Ireland's, the Netherlands' and Australia's real
  transformation records are seen only there.

## 28 Nov 2026, afternoon: step 2b, map engine and basemap warp

- **Map library first (Rob):** asked whether vector tiles could be reprojected instead of warped. MapLibre can't
  (Web Mercator and globe; its custom projections, v6.15+, take only tiles already cut in that CRS, and OpenFreeMap is
  Web Mercator only). OpenLayers can (vector tiles reprojected in the page, positron through `ol-mapbox-style`), and
  Rob thinks it may be the better library, but only as a whole-app swap, not a second library for print. So 2b goes
  ahead with the warp, and map library architecture goes to the next plan with public/private, logging and accounts
  (project's `claude/enhancements.md`). The engine takes the basemap as an image, so swapping it later is contained.
- **Rob's answers to 2b's questions:** synthetic vector tiles plus his browser for testing the warp (`geojson-vt` and
  `vt-pbf` as dev dependencies only, never served); an unlinked test page first (`sheet.html`); 200 dpi, a 95 mm panel
  and the page's own sans-serif.
- **What:** `js/mapsheet.js` (no DOM): frame and next standard scale from the extent, ticks every first interval at
  least 30 mm apart, in full metres with mE/mN at the corner, legend and sources from what draws in the frame (tested on
  real outlines, so an L-shape round a corner doesn't count), the north arrow in the first quiet corner (16 × 16
  samples, site untouched, under 5% drawn on), true buffers, topic colours, the panel, a locator, SVG out. Vertex by
  vertex through `projectorFor` only. `js/basemapwarp.js`: MapLibre draws the style off screen at 2× pixel ratio (labels
  print at about 8 pt), a 64 px control grid back through the projector's inverse to Web Mercator pixels, bilinear
  warp in plain JS. `sheet.html` and `js/sheetpage.js`: `?kind=site|around|topic&topic=…#<share code>`.
- **Tested:** 15 unit tests (`test/mapsheet.test.mjs`): the grid within 0.05 px of the exact projection for BNG and
  UTM from 1:10,000 to 1:250,000; a synthetic picture's dots land within 0.35 px; canvas within 4,096 px at
  1:250,000. `scripts/browser-sheet.mjs`: synthetic tiles drawn by the page's own MapLibre (SwiftShader) and warped into
  BNG by EPSG:1314 (fake registry): 18 of 18 dots within 0.43 px of the projector's place (0.05 mm at 200 dpi), desktop
  and phone; the A3 PDF prints on one page. **Not tested:** the real positron basemap (no tile access here; Rob's
  browser), the real registry in the page, a real run's share link.
- **Judgement calls:** beyond 1:250,000, 1:500,000 and 1:1,000,000, so every finding stays on its map (a 50 km reach is
  about 100 km across; A3 at 1:250,000 shows about 75 km). Ticks on the left, bottom and top (the right edge is the
  panel). Panel text wraps by an estimate (half the font size per letter). The locator is the country in the run's grid
  (distorted far from the grid's centre, e.g. all of Australia in one MGA zone). Sheets are metric whatever the run's
  units (grid metres). A layer's sources line takes the latest `checked_at` among its features.
- **Found:** main's `index.html` and `report.html` stamps were stale for `js/presentation.js` (so `npm test` failed on
  main); restamped here.

## 28 Nov 2026, afternoon: Map sheet button, plain words for a broken link

- **Why:** Rob's first try of a sheet failed with "extra bytes past end": the sheet address was made by hand from the
  report's, and the copy he sent was cut at about 4,096 characters (Chrome says "Failed to fetch" for that; Safari's
  "extra bytes" means something after the end). Hand-editing addresses shouldn't be the way in.
- **What:** the report page has a Map sheet button (runs with a presentation CRS) that opens `sheet.html` for the same
  run code and units, around the site (`sheetLink` in `js/share.js`). `decodeRun` turns any failure to read the code
  into "This link looks cut short or changed (n characters after the #) …", on the report and the sheet alike.
- **Tested:** `test/report.test.mjs` (a cut code; the button's address on asktobler.com and github.io);
  `scripts/browser-sheet.mjs` (the button opens the sheet; a cut link says so; desktop and phone); a code with junk
  after the end is refused in Chrome (Node's DecompressionStream lets it through, so it isn't a unit test).

## 28 Nov 2026, late afternoon: the sheet after Rob's first look (panel, legend, sources, printing)

- **Why:** Rob tried a sheet from a real run (Wirral, in Safari on macOS 12). Save as PDF gave a blank A4 page though
  the sheet drew in the browser; the scale bar and the text under it floated above the bottom edge; the legend read
  as several patches for one thing; and the sheet fell short of the mock-up he approved.
- **What:** the panel is laid out from both ends: title (with a rule), legend, locator and sources from the top; scale,
  coordinate statement, disclaimer and small print measured first and set on the bottom edge (last baseline 4 mm above
  the border). Section headings as the mock-up's (small capitals, grey). The scale bar is labelled at 0, the middle
  and the end. Legend names are the check's own label for a layer where a check read it, otherwise the source's title
  without bracketed publisher, caveats or dates (`plainName`); layers that read the same share one patch. Sources are
  one line per publisher, licence and date (`sourceLines`), with a shared caveat printed once, so four OpenStreetMap
  layers are one line, not four. Printing: the sheet is fitted to the page's width (`width: 100%`, in proportion)
  instead of a fixed 420 × 297 mm box; Chrome and Edge still take A3 landscape from `@page`. Cartography skill 0.7.
- **Tested:** 17 unit tests (two new: legend and sources; the bottom block at 4 mm for a short and a longer panel).
  `scripts/browser-sheet.mjs` with a fuller run (several features per source, long service titles): legend one patch
  per thing, bottom block on the edge, desktop and phone; three prints in headless Chrome (paper from `@page`, forced
  A3, A4 portrait with margins), each one page with the sheet on it. The check no longer swallows a failed print.
- **Not tested:** Safari. The blank page wasn't reproduced (no Safari here; headless Chrome printed the old page fine),
  so the print change is a likely fix, not a proven one. The real positron basemap still hasn't been seen from a chat.
- **Judgement calls:** the legend uses Tobler's check label rather than the service's title (the title stays under
  Sources). Safari before 18.2 ignores `@page size`, so there the person picks A3 landscape in the print box; the
  status line says so. A sheet printed on other paper is fitted to it, so its "1:25,000 at A3" is then not true to
  scale (the scale bar still is).

## 28 Nov 2026, evening: the sheet after Rob's PDFs from Chrome (legend by topic, labels, date)

- **Why:** Rob printed the Linlithgow solar run's site and heritage sheets in Chrome ("very good"). Asks: one legend
  swatch per topic (the heritage sheet had three of the same pink), labels on the map (nothing was labelled), and the
  screened date in the small print rather than the subtitle. Safari on his old MacBook isn't worth more work.
- **What:** the legend has one entry per topic: its colour, a mark for each kind of shape drawn, and "**Topic:** layer,
  layer". Labels (`placeLabels`): every named finding drawn, nearest first, each name once; points beside the dot,
  lines along the line (upright), areas inside when the name fits and beside the shape when not; kept in the frame,
  clear of each other and of the north arrow, else left off; at most 30. Names that only say what kind of thing it is
  (compared word by word with the feature's own layer and type: "Power line (132 kV)", "Homes (residential land)")
  aren't labels. The screened date moved to the small print. Cartography skill 0.8.
- **Tested:** 19 unit tests (new: one entry per topic with its marks; labels once each, in the frame, clear of each
  other and the arrow, kinds of thing left out, a line's label along it; the date in the small print). Browser check
  on desktop and phone sizes: one legend entry per topic, five labels drawn.
- **Not tested:** labels on a real run with many features (a town's listed buildings): the 30 cap and "left off
  rather than overlap" decide which show, nearest first. Labels don't yet avoid the basemap's own labels or lines.
- **Judgement calls:** labels are the findings' names, not F numbers (the report's F numbers are flags, not features;
  linking them is for 2d). Nearest first decides who wins a crowded spot.

## 28 Nov 2026, evening: Rob's Wirral log (helper searches on the map, playing fields, road numbers, retail, SAC)

- **Why:** Rob's run "build a supermarket on the Woodchurch High playing field, next to the school, adjacent to the
  M53" (log 28 Nov 14:34). While the place was still being found, the analyst's two helper searches drew 25 features
  on the map and its key; OpenStreetMap was never asked for the playing field; the copy found no M53 by name; the
  supermarket was asked about again and the run recorded an unknown site; England's SAC check failed with HTTP 400.
- **What:** (1) `find_features_near` round a *candidate* (the place not yet made) doesn't draw, unless the person's
  latest message names that kind of thing (`askedForType`: "schools near Linlithgow" still draws); the analyst still
  gets the results, with `on_map: "not drawn…"`. Round a place, as before. (2) A new feature type, "playing field or
  sports pitch" (OpenStreetMap pitches, playing fields, sports centres, tracks, stadiums, recreation grounds). (3) A
  name matches a road's number too (`ref`), in Tobler's copy and on Overpass. (4) Retail words in the asset table's
  general rows ("retail development": supermarket, superstore, food store, retail park, retail unit, shopping centre,
  shop), read from the person's words like housing and offices: general defaults, its own label, no search reaches.
  (5) The SAC fault is the atlas's record (layer 0 gone; layer 1 now): request filed in `docs/atlas-requests.md`.
- **Not changed:** the 3-second grace after the atlas answers stays (the playing field wasn't an OpenStreetMap type
  anyway). The gap "coastal and tidal flood risk not checked" beside a rivers-and-sea flood check is the analyst's
  wording (known fault 2).
- **Tested:** unit tests for each (helper search not drawn, drawn when asked for or round a place; a motorway by its
  number in the copy; "build a supermarket" read as retail, "next to the supermarket" and "workshop" not).
- **Judgement calls:** "asked for" is word-level (a feature type's words of four letters or more, singular or plural,
  in the person's latest message). Retail runs on general defaults with no reaches: no source reviewed yet.

## 28 Nov 2026, late evening: labels follow the flags; F-01 drawn on top (Rob's Edinburgh sheet)

- **Why:** Rob's city-centre sheet (Edinburgh New Town) was "not bad", but the labels went to the nearest named
  features (permit holders' addresses, a filling station) rather than the most prominent findings; and F-01 should be
  drawn over F-05 where they overlap.
- **What:** labels go first to features the run's flags cite, in the card's order, led by the flag's number ("F-01
  …"; a generic name gets the number alone); other named features only while fewer than six labels are on the map.
  Drawing order: unflagged features at the bottom, then flags from the last up to F-01; areas, then lines, then points
  within each. The share link already carries each flag's `fids`, so nothing new travels. Cartography skill 0.9.
- **Tested:** a new unit test (F-01, F-02, F-03 labelled first in order, a generic name as its number alone, other
  names capped, F-01's area drawn after F-03's); the sheet browser check.
- **Judgement calls:** the F number on the label (the plan had F numbers for the sheets; easy to drop). A feature
  cited by several flags takes the first.

## 28 Nov 2026, late evening: numbers on the map, a findings key in the panel, sources in short (Rob)

- **Why:** Rob, on the Edinburgh sheet: "just put F1 on the map, and list what F1 is in the panel on the right,
  matching the finding order … like a key", and summarise the sources at the bottom, pointing to a source appendix
  published with the report.
- **What:** labels are the finding's number only, on each feature a flag cites (up to four per flag; two of one flag
  within 8 mm take one number); unflagged features aren't labelled. The panel: legend, then **Findings** (each flag
  with a feature drawn on this sheet, in the card's order, number and the card's risk line; cut short with "… and n
  more in the report"), then the locator if at least 16 mm is left. At the bottom: **Sources** in a few lines
  (publishers, the OGL statement, © OpenStreetMap contributors, the basemap's attribution, a word if any licence isn't
  standard or isn't stated, and a pointer to the report's Sources and licences appendix), then scale and coordinates,
  disclaimer, small print. The report's sources list now gives the date each layer was queried. Cartography 1.0.
- **Tested:** unit tests (numbers only; the key lists only flags drawn here, in order; unflagged names not on the
  sheet; the sources summary names publishers, says when a licence isn't stated and points to the appendix; F-01 on
  top). The sheet browser check on desktop and phone sizes with three flags.
- **Judgement calls:** the key uses the card's risk line, which is still the analyst's wording (fault 1). The number
  keeps the card's form, "F-01".

## 28 Nov 2026, after the Edinburgh sheet with the key: every finding is listed (Rob: "F-01 is missing?")
The key listed only flags with a feature drawn on the sheet, so a first flag with no shape made the numbers start at
F-02 and read as a fault. A flag has no shape when its evidence is a check's result cited by the check's id (no `fids`),
or its shapes aren't in the link.
- **Now:** the key lists every flag in the card's order; one with nothing drawn in the frame ends "(not drawn on this
  map: see the report)". A topic sheet lists its own topic's flags (and any other with a feature drawn on it).
- **Not done:** giving a check-cited flag a shape. The link carries only shapes cited by `fid` (`js/share.js`), so the
  check's own features don't travel. A lead, not in the order.
- **Not confirmed:** which of the two causes Rob's F-01 had; the sheet's link wasn't to hand.
- Skill `cartography` wording changed (findings key); version left at 1.0. No gate: no answer changes.

## 28 Nov 2026, evening: the sheet draws the whole run, with findings on top (Rob: "the printed map loses a lot of features")
Rob's Edinburgh run found 646 features; the sheet drew the few dozen the findings cite, because it reads the share
link and the link carries only those. F-01 (surface water flooding, cited as a check's result) had no shape at all.
Rob chose: hand the whole run to the sheet in the browser (not a fatter link); every context point draws.
- **How:** the app's Report button adds `?p=<project id>` (the copied share link doesn't). The sheet page reads that
  project from this browser's IndexedDB (`js/projectstore.js`, where runs are already kept whole) and uses the run with
  the same id, start time and presentation CRS; otherwise the link's. Nothing leaves the browser (invariant 7).
- **Drawing:** what no finding cites is context (points 0.75 mm, fainter, thinner outlines), unlabelled, under the
  findings. Labels unchanged: numbers only, four per finding.
- **Check-cited findings:** a flag whose evidence is a check takes the features from that check's source datasets
  where no flag cites them by id. So every feature of that dataset draws as that finding's.
- **From a link alone:** the sheet says "Drawn from a shared link: n of N features found".
- **Approximations:** dataset title is the join between a check and its features (a title shared by two checks would
  give both to the earlier finding). A project is saved 0.7 s after a change; a sheet opened sooner falls back to the
  link. Neither changes a screening answer. No gate: no answer changes.

## 28 Nov 2026, evening: step 2c, the map series (and the site as an outline)
Rob, on the whole-run sheets: "the maps are good"; the site should be the red outline only, not filled (`8c7424a`).
- **`series.html`** (`js/seriespage.js`, `css/sheet.css`): every sheet of a run on one page. On the site, around the
  site, then one per topic with a finding, in the card's order (`seriesSheets` in `js/mapsheet.js`). All sheets show at
  once without basemaps and can be printed straight away; the basemaps then draw one at a time (one MapLibre, removed
  before the next). A contents line jumps between sheets without losing the run in the address. Prints a sheet to a page.
- **The run card's row is now Report (PDF), Map series, More.** An existing check holds the row to one line, so Copy
  share link moved into More (first in the menu). Map series shows only for a screen with a presentation CRS, not for
  an area budget. It opens with `?p=` so the series draws the whole run; from a link alone it draws the cited shapes
  and each sheet says so.
- **`js/runsource.js`:** the one place a page gets its run (link, or the whole run from this browser's project).
- **Topic sheets reach the topic's furthest finding** (`df840f0`); **around the site reaches the furthest thing found**
  when the whole run is to hand (Rob saw it and liked it; the skill now says so). Stands unless Rob objects.
- **Topics without a finding get no sheet**, even where the run found features of that topic; they're on the around map.
- **Not done:** the report's Map sheet button still opens the single sheet. Step 2d decides how the report links to maps.
- No gate: no answer changes.

## 27 Nov 2026 (late night): the developable area's protection distances from package D
Plan step 1, first half. Rob chose (27 Nov): battery storage 30 m from homes in the UK, sourced, over the 100 m
first cut; the Scottish 50 m watercourse buffer stays out (its only source is R7, held back); reaches come next, gated.
- **Where they live:** `catalogue/assets.json`, a new `protection` block: one row per deduction, asset and place, with
  the source's words (`as_published`), basis, source and status. Only `reviewed` rows load. The skill keeps which
  deductions exist, their kinds and classes, and its buffers as the **first cuts** where no row applies.
- **Loaded (7 rows):** ancient woodland 15 m (England, standing advice); watercourses 8 m (England and Wales, the
  permit rule; every stream, since OpenStreetMap doesn't mark main rivers); homes 30 m from BESS (UK, NFCC, a
  secondary source); pipelines 5 m (Netherlands, Bkl); homes from wind 1 km (Victoria) and 1,500 m (Queensland);
  homes 1,000 ft from a warehouse (California, CARB, advisory).
- **Matched by place, on real outlines (invariant 2):** a row's country from the world outlines, and a UK nation from
  the ONS outlines (`js/ukareas.js`). Tobler has no state outlines for Australia or the US, so those three rows
  **aren't applied yet**, and the card says so ("the distance for Victoria … isn't applied, because Tobler can't yet
  tell which state a site is in there"). If the UK outlines fail to load, a nation's row isn't guessed either.
- **Across a border:** a site in England and Scotland takes England's row for the whole site, and the card says so.
  The larger wins if two rows match.
- **Not loaded, with why** (`protection.not_loaded`): anything that needs the tip height (US and Dutch homes from
  wind, England's strategic roads); US road setbacks (the deduction is roads and railways together); NSW's BESS
  vegetation rows (no deduction for it); UK overhead line clearances (not a strip width); quarry rows (no asset);
  published zones (they come in as zones).
- **On the card and in the report:** each buffered row says where its distance comes from: the source's words, the
  publisher and the kind of source, with a link, or "A first cut for site finding, not from a rule or guidance."
  The person's own distance still beats both, and the change names the sourced default ("default 30 m").
- **Can change an answer:** UK battery storage sites lose less to homes (30 m, not 100 m). Nothing else moves a
  number today: the England and Wales rows match the old first cuts, and the rest don't apply yet.
- Tests: `test/developable.test.mjs` (new, 10), the developable area run in `test/ntrrun.test.mjs`, and
  `scripts/browser-budget.mjs` (the distance line, desktop and phone).

## 27 Nov 2026 (late night): B roads in the UK main roads check; "hydropower scheme"
Rob: "In the UK, we probably should include B roads", chosen over reweighting R1's B9007 on the answer sheet.
- **The main roads check** keeps motorway, trunk and A roads everywhere and adds a second source for the UK's four
  nations: OpenStreetMap's `highway=secondary` (new kind `b road`, "B roads"), which is how the UK tags B roads. Same
  reach (500 m local, 2 km regional). Outside the UK nothing changes: secondary roads elsewhere aren't B roads.
- **Approximation, can change an answer:** a minor B road tagged `tertiary` is missed, and a secondary road with no B
  number is counted. Matching on the `ref` (B123) would be exact, but the copy's tag sets can't match a ref.
- **B roads come from Tobler's copy of OpenStreetMap alone, never public Overpass** (`copyOnly` on the kind). The
  first gate run (`gate-2026-11-27-b-roads`, `679eb99`) asked Overpass for them and it failed on all eight sites, so
  every UK screen would have waited on Overpass and said main roads was only partly checked. Until the atlas adds the
  kind to the copy (request in `docs/atlas-requests.md`), main roads says "The B road layer isn't in Tobler's data
  yet" beside its A roads (or not checked, if there are none), never "none found". Once the copy has them they're
  counted with no change here. The browser check's test copy lists the kind.
- **A test failed on `679eb99` and was pushed:** `osmsnapshot.test.mjs` (the new kind's tags written as a list). The
  check read the output for "fail"; a thrown assertion stops `npm test` without that word. Fixed in the next push;
  `CLAUDE.md` now says to read the exit code.
- `scripts/replay-score.mjs` maps a fact of kind "B road" to the main roads check, like "A road".
- **The hydro row's label** reads "hydropower scheme" (Rob), so the card says "Screened as a hydropower scheme".

## 27 Nov 2026 (late night): a licence, and package H parked
- **LICENSE added:** © Rob Dunfey, all rights reserved, source visible. Vendored libraries, fonts and other
  publishers' data keep their own licences and are listed as outside it. One line in the README points to it.
- **Package H (Cloudflare hosting, skills private) is parked**, not dropped (Rob). The github.io address is useful:
  new domains like asktobler.com are blocked on work networks where he shows it. Making the repo private on the free
  plan would turn Pages off, and option A leaves the skills in public git history anyway. Back on the enhancements
  list with what was learned (inventory in `claude/work-package-hosting-and-skills-2026-11-27.md`).

## 27 Nov 2026 (night): the reply after a run is short, and points to the card above
Rob: "it often says the card below when it means the card above; it's also very verbose, with the text repeating much
of what's on the card." The card is drawn while the run goes, so it's always above the reply.
- **A screen's reply** is now the headline (what's on the site or at its edge, how many more within range, how many
  checks couldn't be answered) and "The card above has the flags, their evidence and what wasn't checked. Ask me
  about any flag." Gone from the text: what it was screened for and how far out, the first three flags, "Not
  checked: …", and the atlas layers looked at with nothing to offer. All of it is on the card.
- **Kept**, as the card doesn't say it in the chat: what changed from the run before; a line when it's a search
  area; layers actually offered (with what they hold, above their buttons); an atlas search that failed.
- **The desk study** the same: decision, the count of possible linkages, the card above. **The developable area**
  keeps its figure and biggest deduction (the figure is the answer) and now says "above".
- Old runs (decision word, no headline) say the decision, its why and the count of flags.
- Tested: `npm test` (reply tests rewritten to the short form, with a check that nothing the card says is repeated);
  all 14 browser checks. The gate wasn't run: it scores run records, and the record didn't change.

## 27 Nov 2026 (evening): what's planned is read from the person's words, and asked only when not said (package E)
Rob's answers at 18:00: confirm the asset only when it wasn't said; code's reading wins over the model's.
- **Read in code** (`js/assetwords.js`, tested in `test/assetwords.test.mjs`): the asset table's names, and new
  `general.planned` names for what has no row (housing, a warehouse, battery storage, a data centre, offices), each
  read only when a word sets it up as what's planned ("for a solar farm", "as a housing site", "a proposed
  warehouse", "a 200-home scheme"), never when it sits beside the site ("near the wind farm", "keep 50 m from homes",
  "a wind farm is next door"). It errs on missing: a miss falls back to the picks, a wrong read screens the wrong
  thing. A size in MW comes with it. Wind farm or oil and gas words take the row for where the place is (a new
  `pair` field: offshore wind at sea).
- **Which messages:** the person's, newest first, back to the last screen of another place. So context given before
  the drawing counts, and an earlier site's asset doesn't carry over. A re-run of a place with nothing new said keeps
  what it was last screened for.
- **When it's asked:** said → runs at once, and the card says "Screened as a housing development, from your words:
  “a 200-home scheme”" with Change (which re-runs). A place built from words still waits for its yes, and the yes
  covers the asset (the reply quotes the words); "Change the asset" sits on that card. Not said, the analyst's guess
  (an oil field's name), or two things named ("a solar farm with battery storage") → the quick picks, with the guess
  or the named things first. A pick runs from the page with what was asked, with no model call. Every pick's own
  words read back as its asset (tested), so a pick can't loop.
- **The record** keeps `site.asset_from` (`by: "words"`, the words, and the model's own choice when it differed).
  The report's "Planned" line quotes the words. Old runs have no `asset_from` and read as before.
- **The analyst** is told to call screen_site rather than ask what's planned; ask_asset_type stays for the chip.
- **Labels with a noun:** "battery energy storage site", not "battery energy storage".
- **Tested:** `npm test`, with new tests in `assetwords.test.mjs` and `places.test.mjs`; all 14 browser checks at
  desktop and phone sizes (pushed from the next chat, same evening). Not tested: a live model run.
- **Found by the browser checks before pushing:** a re-run dropped `asset_from`, so the diff said "asked with
  different settings" (now carried, and left out of the settings comparison: it's provenance). "I would like to
  screen a warehouse location in Livingston" wasn't read: "screen a/an X" and "X location" now set it up, but a bare
  "screen X" doesn't ("Screen Port Glasgow" stays a place). Three checks said nothing about what's planned and now
  stop at the picks, as designed: they now say it. The choice check expected the model's free text to run; code's
  label now runs, with the model's kept in `asset_from.model`.
- **The front page's starters** are read too (tested): a project's own name may sit between the words that set it up
  and what it is ("for the proposed Newlands Hill wind farm", "screen the Reventazón hydropower dam"), up to four
  capitalised words. A bare "Screen Whitelee wind farm" isn't read, and "next to the proposed … wind farm" or "near a
  proposed wind farm" is beside the site (the words before the lead-in count too). Named twice, the quote is the
  "for a"/"as a" phrase, and a leading "screen" is dropped from it.
- **Live check** (`try-requests`, which now reads the person's words as the page does): Newlands Hill read from the
  words and run on one yes; Reventazón read as hydropower; Linlithgow Peel with nothing said asked once for the place,
  then showed the picks.

## 27 Nov 2026 (late afternoon): relevance classes replace severity on a screen (package E, step 2)
Rob approved the samples at 15:49 (page and prototype: `claude/package-e-samples-2026-11-27.md` in the project).
- **Classes, set in code** (`js/relevance.js`): on site (within, crosses, covers), at edge (within 50 m), in search
  area, in range (within the check's reach for this asset and size), pathway (in range, off the site, and the check is
  reached only by water, ground or flight), extended (only beyond the check's default because the person widened it),
  beyond range. A flag takes the class of its closest traced evidence. A reach the asset sets reads as in range, with
  its reason (Rob).
- **Order:** class, then nearest first, then must-checks, then the catalogue's topic order, then the analyst's. F
  numbers are given after that sort, so they read F-01 down the card (they always were code's; the analyst never
  numbered flags).
- **No decision word on a screen** (Rob): the headline is written in code (what's on the site or at its edge, how many
  more in range, how many checks couldn't be answered). "Insufficient evidence" stays, set in code (`settleScreen`)
  when every must-check for a topic came back not checked; the analyst's "progress" or "major issue" is no longer
  asked for or kept.
- **Confidence goes on a screen** (Rob): a source note from the closest evidence's dataset (with the caveat the dataset
  carries, such as "completeness varies") takes its place. The search-area confidence cap becomes its own class and a
  note; the card and report never say "on the site" for a search area.
- **The skill** (4.3-draft) no longer asks for severity, confidence or a decision; weak evidence is said in "why".
- **Left as they were:** the contamination desk study keeps severity, confidence and its linkage decisions (it's
  marked early; not in package E's brief). Old runs and share links keep what they had: the card, reply and report
  read either. `catalogue/industries/energy.json`'s decision list is no longer used by screens; left in place
  rather than deleted without Rob's say.
- **Pathway:** 24 of 62 checks have no `reached_by` (including SSSIs and SACs), so they never show a pathway line.
  Rob wants to see one on a real run before judging it.
- **Rerun comparison:** a new screen compared with an older one says the old decision word isn't compared, instead
  of "was progress, now none".

## 27 Nov 2026 (afternoon): a site that widens to global keeps its checks; main roads stay A roads
Rob, 13:51.
- **Main roads don't include B roads.** The gate's one miss (Lethen's B9007) stays a miss by definition: the check is
  motorway, trunk and primary. The gate stays red on it until the outcome or the check changes; that's Rob's call,
  not a fix to tune.
- **Very large sites keep the local checks.** A site of 100 km² or more goes global and keeps the checks of the scale
  it would have had. Applied as one rule: any size rule that widens the scale keeps the one it had (a large mine of
  20 km² or more, a power plant of 500 MW or more, as well as the 100 MW wind farm). Can change answers: those runs now
  get homes, roads, heritage and water. Why no reason not to: a capped fetch already says "n+", so a big area
  undercounts honestly; the cost is time, which the gate's slow-runs check watches.
- **Left alone:** an asset whose base scale is global (onshore hydro; offshore rows) isn't widened by size, so keeps
  nothing. Onshore hydro still drops the local checks: same question, not asked.

## 27 Nov 2026 (midday): large wind farms keep their local checks; the gate's threshold; CLAUDE.md takes the handover
Rob's yes to both, 11:30.
- **The 100 MW rule:** onshore wind of 100 MW or more still runs at global scale (wider landscape, bird and boundary
  reach) and now keeps the regional checks too: homes, main roads, listed buildings, scheduled monuments, flood
  zones and the rest. A `by_size` rule in `catalogue/assets.json` may say `keeps: "regional"`; `resolveReaches`
  takes each check's further default of the two, then the asset's extensions. So the 10 km heritage extension now
  applies to large wind farms (at global scale alone the heritage checks had no reach to extend). The run's `reach`
  records `keeps`. Why: the baseline lost heritage, homes, roads and water at Lethen and Scoop Hill; a bigger project
  needs more checks, not fewer.
- **Not changed, still a lead:** a site of 100 km² or more goes global whatever it is, and drops the local checks.
  Not asked, so left; it's the same question for any huge site.
- **The gate's threshold:** every must fact Tobler has a check for is surfaced. A single missed or beyond-reach must
  fact fails the gate; gaps (not checked, check not run, no check) are reported and never fail it. The report says
  "Threshold … met" or "failed, n not surfaced".
- **CLAUDE.md** now holds how things run, the decisions that stand and twelve lessons (merged from the plan
  archive's forty-odd), so the plan can stay short.

## 27 Nov 2026: the replay gate (plan, next step 1)

Built `scripts/replay-gate.mjs`, `scripts/replay-score.mjs` and `eval/replay/` with Rob's go on where the data
lives (here, development sites only), which sites (R1, R2, R5, R6, R11, R17, R19, R21) and pushing. Judgement calls:

- **The gate screens the boundary directly, not through a chat.** Each `site.geojson` becomes a place made from a
  file and goes to `host.screening.screen`, the sealed screen the page runs. Place-finding has its own evaluation;
  mixing it in would make a miss hard to place. The alternative was a `try-requests` line per site.
- **Scoring is in code, by kind.** Each expected kind maps to the check that should find it (`KIND_CHECKS`); a
  feature counts only from that check's own datasets, matched on its distinctive name words (designation words and
  record numbers left out; road numbers exact). Classes (homes, peat, farmland grade, railways, wind farms) match
  by any feature or class the check returns. No model judges a match.
- **Gaps aren't misses.** Not checked, check not run and no check are reported apart and left out of recall, so an
  honest "not checked" never scores as a pass or a fail.
- **Position tolerance:** documents often measure from the nearest turbine, so closer than stated is in place;
  further by more than 30% (at least 500 m) is "found elsewhere", still surfaced.
- **Pass or fail is against the last complete run**, not a fixed threshold, until Rob sets one from the baseline.
- **Battery storage runs as `other`** (no asset type for it yet), as the page would.
- Already visible offline: Kirkton's peat check is off by default (its source is non-commercial), and the
  watercourses check doesn't run for onshore wind, so Halladale River scores "check not run".
- R5's outcome was redone from the real decision letter and Kirkton's own summary: 39 facts, all matched to the page.
- **Baseline (`gate-2026-11-27-baseline`):** 44 of 44 must facts surfaced where Tobler has a check, but that's 44 of
  93; the rest are check not run (19), no check (27) or not checked (3). Two first-run misses were the scorer's
  (Lochgoin/Lochgoyn; "Thame Lane railway bridge"/"Thame Lane Bridge"), so names now allow one letter's difference
  in a long word, and one missing word in a name of three or more. Re-scored; only those two facts changed.
- **Leads from the baseline, for Rob (can change answers, not fixed):** onshore wind of 100 MW or more is screened
  at global scale (`catalogue/assets.json`), and the global scale has 17 checks against 39 to 45, with no heritage,
  homes, roads or water: Lethen and Scoop Hill lost them. Kirkton's A836 is found at 1.66 km though the turning-area
  exclaves sit beside it. Three none-expected facts read as contradicted, two of them because the document measures
  from the turbines and the run from the boundary (R2, R5 homes), one because R17's polygon is larger than decided
  (the railway). Whitelee's run names both Scotland and England.

## 27 Nov, night: the map key's lists, wider and shorter (Rob)
- The key widens to 340 px (phone: the screen less 24 px) while a theme's list is open; closed it stays 260 px (220 on a phone).
- Feature rows in a list: "next to the site (touching its edge)" reads "touching the site"; the card's check lines keep the long form. A feature named only by its layer (unnamed flood areas) shows no name when the list already says "From <layer>", so the row reads "touching the site · 25 parts". Display only: nothing the model reads changed, so no gate run.

## 26 Nov 2026 (night, last): fixes from Rob's Heswall log (Brimstage Road, screened as a mine)

Rob's log (asktobler.com, 21:34–21:40) turned up seven faults, three of them from this week's changes. Fixed:

- **The offer said a gap had a layer and had none** (`js/bringin.js`). The analyst's look-for "surface water flood
  risk" and the check "Surface water flooding" were one gap in two wordings, searched twice; the looser search found
  a layer and the stricter said "found no layer". Now a look-for that names a not-checked check (most of its words,
  either way round, `namesEnough`) is dropped and the check's curated words search it.
- **A capped look gave a wrong nearest.** The look before offering reads 500 features from the run's reach, in the
  server's order, so "nearest 12 km" for surface water on the Wirral. When it's capped, Tobler looks again within
  2 km (`NEAR_LOOK_KM`) and gives the nearest only if that look isn't capped too; a feature with no name of its own
  isn't named after its layer ("nearest 400 m away").
- **The same data offered again under another title.** "Permitted Waste Sites - Authorised Landfill Site
  Boundaries" was offered after the run had read "Authorised Landfill Site Boundaries, England". A layer whose title
  holds a used title's core (no brackets, no nation), from the same publisher, counts as read.
- **Class checks used a share cut-off, not package B's relation** (`js/checks.js`). Flood zones crossing about 2 ha
  of the 8 km² buffer (0.13% and 0.25%) read "none on the site; nearby: … at the edge" beside evidence saying they
  crossed it: the 0.5% cut-off. Judgement call: a class feature is now on the site by its relation (any overlap over
  1 m², B's rule), except from a source marked `coarse` in `catalogue/checks.json` (the 1 km radon grid, the
  provisional and predictive farmland maps, Hutton's 1:250,000 land capability, the Carbon and Peatland map), which
  keep the 0.5% cut-off because a sliver may be the map's resolution. Under 1% now reads "(under 1%)", not "(1%)".
  **Can change an answer:** small overlaps of flood zones and source protection zones now count as on the site.
- **A road became a point, called an outline** (`js/gazetteer.js`, `js/placetools.js`). Nominatim's line was thrown
  away (only polygons were kept). A road, railway or river now keeps its line, anchored on Nominatim's own point, and
  `make_place`'s steps say what the shape is ("the line of …", "the point for … (the source gives no outline)").
- **Ids and near-duplicates in the choices** (`offer_choices`). Ids in the analyst's reason are replaced by names in
  code; names that repeat get their locality ("Brimstage Road, Heswall"); candidates of one name and kind within
  300 m (`SAME_PLACE_KM`) are one choice. A platform and its field share a name but are different kinds, so stay two.
- **A pick is the yes** (Rob: the route to the site was protracted). A place built on a candidate the person picked
  from the choice card, as they saw it (its own shape or point, not moved, grown, joined or clipped), is accepted
  straight away: the pick was the confirmation. Decided from the page's record of the pick (`pickedCandidate`), not
  the analyst's word. A buffer or square round a pick is still a proposal.
- **"X near Y"** (place-finding 4.19): find both; the X by Y is the one, and the place meant is the part of X by Y.
- **The OpenStreetMap copy wasn't used** (`js/osmsnapshot.js`, `js/osmchecks.js`). The copy answered only if the box
  round all kinds together lay inside its outline; a mine's aerodrome check (15 km) reached into Liverpool Bay, so
  every kind went to Overpass, which was down: ten checks not checked. Now each kind's own box is tested; the copy
  answers the kinds it can and Overpass is asked only for the rest. Not confirmed against the live manifest (this
  workspace can't reach data.asktobler.com); the live replay is the check.
- **A flag joining two kinds of evidence** says which is that near ("SSSI Impact Risk Zones: on site"), so "SSSI
  close to the site … ; on the site" no longer reads as an SSSI on the site.
- **Live replay (run 45903282663, on main):** "brimstage road near the train station" found Heswall station on
  Brimstage Road in one turn (the new "X near Y" step) and screened a 1-mile circle there as a mine. The
  OpenStreetMap checks came from Tobler's copy (homes, schools, health care, power lines, roads, railways); only
  aerodromes and wind turbines, whose boxes leave the copy, went to Overpass (down again: not checked). The offer
  had no contradiction and didn't offer the landfill layer again. It showed one more fault, fixed in the next commit:
  a brought-in layer's fetch is capped too, so its "nearest" ("11.9 km" for surface water) now comes from the look
  before the offer, and a feature named after its layer is given as a distance alone.
- **Map colours:** nothing to fix. This run found nothing under hazards or air and climate, the two topics whose
  colours changed on 26 Nov.
- **Left:** the headline sentence is still the model's (it named the Dee Estuary, not in the top three): package E.
  "none in dataset" in the checked list means none within the check's reach; renaming the state touches four modules
  and their tests, so it waits. "Nearest town Liverpool" for Heswall: the known fault.
- **Tested:** `npm test` (new tests in bringin, checks, places, osmsnapshot, runreply); all 14 browser checks with
  `route-local` (no server could be started in this session), desktop and phone, `browser-choice` now replaying the
  Heswall pick. **Not tested:** a real browser on a real phone; the copy against the live manifest (see the replay).

## 26 Nov 2026 (late night): imperial wired into rings, slider, bands and check lines (package C's last part)

- **Rings and slider** sit on the reader's ladder: in feet and miles, 300 ft, 1,000 ft, ¼, ½, 1, 2, 5, 10, 20, 30 mi, cut at the run's furthest reach (`runRings`, `sliderSteps`, `ladderTo` in `js/reach.js` take the units). Ring labels use the ladder's own words (`U.ringText`: "¼ mi", not "0.25 mi"). Changing units redraws a run's rings; nothing is re-measured. Old runs keep their near/close/wider rings in any units.
- **Each check is counted on both ladders at run time:** `bands` (metric, as before) and `bands_imperial` (counts, edges in km). Counts aren't a unit, so the record stays metric; the share link carries both. An older run without `bands_imperial` shows its metric bands with the words converted (0–330 ft, 0.31–0.62 mi), the only honest regrouping without the features' distances.
- **Check lines are built in the reader's units** when drawn (`checkLine(r, { units })`, `checksView(run, units)`), on the card and the report. Metric lines are unchanged. The sealed judge still reads metric (the record); `get_run` gives the conversation agent both ("6.21 mi (10 km)").
- **Short distances:** 1,000 ft now shows as "1,000 ft" (feet up to and including 1,000 ft), so the ladder's edge and the distance agree.
- **localise** (the last resort, for text the record holds as words: the reach line, changes, sea, elevation, the analyst's summary) now converts metres and ranges ("1–2 km" → "0.62–1.24 mi"), not only km. Package A's record lines (`range`, `changes`) stay metric words in the record and pass through it.
- **Approximations:** none that change an answer. Counts in imperial bands come from the same features and distances as the metric ones. Densities ("hours per km²") stay in km²: converting a rate isn't a distance and is left as the publisher gave it.
- **Tested:** `npm test` (new tests in `test/checks.test.mjs`, `test/reach.test.mjs`, `test/units.test.mjs`); all 14 browser checks, desktop and phone; `browser-run-card` now switches a finished run to feet and miles and back (rings on the round ladder with its words, the slider redrawn, check lines with no km left, back to metric as it was). **Not tested:** a live replay in imperial on a US site; a real phone.

## 26 Nov 2026 (night, later): how a feature sits against the site, wired in (package B, second half)
- **Rob's yes (26 Nov, 20:28)** to the five calls below ("covers"; a multi-part feature partly on the site is
  "crosses"; touching from outside is adjacent at 0 m; a point on the edge is on the site; under 1 m² is a touch).
- **Measured where distances are measured:** `fetch_features` (`js/datatools.js`), the OpenStreetMap checks
  (`js/osmchecks.js`: a road's or river's pieces taken together, `relationFieldsAll`) and the offer's look before
  offering (`js/bringin.js`). Each feature carries `relation` and, on the site, `site_share` or `length_inside_km`
  (and `parts`/`parts_on_site` for a multi-part feature). Only features within 50 m are measured further; the rest
  are "outside" from the distance already found. A point site has no outline, so it gets none (its run measures
  from the point, as before). The tool result gives the analyst `on_site` and `next_to_site` counts beside
  `inside_or_touching`.
- **What changes in answers:** a feature that only touches the site's edge from outside is no longer "on site": it
  counts in the first band (0–100 m), the check says "(n next to the site)", and its map band is the first band. An
  inside check (MARPOL, coal mining risk, IRZs, World Heritage buffers) is inside only when a zone is on the site,
  not touching it; it now says how much of the site the zones cover together ("about 40% of it", each piece once,
  `zonesAtSite`), and when it isn't inside, a zone next to the site is named. A check's nearest is something on
  the site before anything off it.
- **Where it shows:** the check line ("nearest X (crosses the site's edge, 5 km of it on site)"), the map's tap
  details, the card's feature lists and flag evidence, the report, the share link (it now keeps the fields) and the
  code-written replies ("next to the site, 40 m"; "crosses the site's edge, 40% of the site"). The words are
  `whereWords` in `js/relation.js`, in the person's units; package E may reword them. A search area keeps its own
  words ("in the search area"), and a wide area the site lies within keeps "around the site".
- **Left as they were:** class checks (flood zones, farmland) still use `coverageIn` with their own minimum share;
  `coverageIn` for search areas. Both could move onto `relationOf` later. The point-site fault (brought-in layers
  measured from the point) stays: it's about which shape a point run measures from, not the relation.
- **Tested:** `npm test` (relation 25 tests; a sealed run with a pipeline crossing the edge, a SAC touching it and
  MARPOL over 40% of the site; replies with relation evidence); all 14 browser checks on desktop and phone, with
  `browser-run-card`'s flowline now crossing the edge and checked on the card's check line and in the report.
  **Not tested:** a live replay; the map's tap details by a real tap (the words come from the same function the
  report uses); a site with thousands of features on its edge in a real browser (node: 500 features on a
  4,688-vertex edge in about 0.3 s).

## 26 Nov 2026 (evening, later): how a feature sits against the site, as a tool (package B, first half)
- **What:** `js/relation.js`, new and not yet wired in. `relationOf(site, feature)` says **within**, **crosses**,
  **covers**, **adjacent** (off the site, within 50 m of its edge: `ADJACENT_KM`) or **outside**, with the distance;
  for an area, the overlap in km² and its share of the site (holes taken off) and of the feature; for a line, its
  length inside; for a multi-part feature, how many parts are on the site. `zonesAtSite(site, zones)` is the zone
  answer: the zones the site touches, largest share first, the share of the site they cover together (each piece
  counted once), whether the site is wholly inside, and the nearest zone off the site. 21 tests in
  `test/relation.test.mjs`, now in `npm test`.
- **Judgement calls (Rob to confirm):**
  - **A fifth relation, "covers":** the site lies wholly inside the feature (a flood zone, a national park). The
    package named four; calling that "crosses the edge" or "within" would be wrong. Close to what `around_site`
    already does for very wide areas, which stays as it is.
  - **A multi-part feature with one part on the site and one off is "crosses"**, with `parts_on_site`, even though
    no edge is crossed. The words for it ("partly on the site") are package E's.
  - **Touching from outside is adjacent at 0 m**, not on the site: a field that shares a hedge with the site isn't on
    it. A point on the edge is on the site (a point has no other way to touch).
  - **An overlap under 1 m² is a touch**, not a crossing (the same sliver rule as the area budget).
  - A check may pass its own adjacent distance (`adjacentKm`); none does, and the default stays 50 m.
- **How it measures (invariant 2):** distances from `js/nearness.js` (geodesic); overlays and areas in the
  equal-area plane centred on the site (`laea`); lengths inside are each segment's geodesic length times the share
  of it inside. The overlay runs only for features that touch the site. Before it, the site is trimmed to the
  feature's box (a hand-written rectangle clip; the vendored Turf has no `bboxClip`): on a 4,688-vertex outline the
  overlay took about 60 ms a feature untrimmed and under 1 ms trimmed. A test checks 60 shapes on a concave site
  with a hole against the untrimmed overlay (same to the square metre).
- **Not done yet (waits for package A on main):** wiring into the count checks, the card, the report, the map's tap
  details and the code-written replies. The point-site fault (brought-in layers measured from the point) is tied to
  `distances.wider` in `js/bringin.js`, which A rewrites, so it's left for the wiring.
- **Tested:** `npm test`. Nothing in the page uses it yet, so no browser check applies.

## 26 Nov 2026 (night): units, package C (claude/work-packages-2026-11-26.md)

- **One place for factors.** `js/units.js` holds the exact ones (foot 0.3048 m, yard, mile 1,609.344 m, nautical mile 1,852 m, acre 4,046.8564224 m², square mile); `test/units.test.mjs` fails if any other file in `js/` or `scripts/` holds one. `js/elevation.js` now takes its foot from there. Floating-point noise is rounded at 12 significant figures (under a micrometre on 50 km).
- **Short distances:** metres under 1 km (metric and nautical: sea practice gives safety zones in metres); feet under 1,000 ft in imperial, miles from there. This changes metric too: "250 m", not "0.25 km". The 1,000 ft switch is mine, matching the imperial ladder's second edge; Rob to confirm.
- **Units as said:** `parseLength("150", "feet")` → `{ km: 0.04572, said: { value: 150, unit: "feet" }, unit: "ft" }`. The usual spellings; anything else (furlongs, "US survey feet", cm) is refused, never guessed. Package A's distances-in-words input calls it.
- **Default from the country:** `unitsFor`: imperial in the United States, metric elsewhere, nautical offered at sea; the person's choice wins. The page follows the place in view until the person chooses in Settings, which now has "From the site's country" (the default; forgets the choice) beside the three units. A switch is said once on the activity line, with why. The choice is kept in the browser.
- **The model never converts.** The conversation agent's note no longer says "give miles first, with km in brackets". The project summary and `find_place`/`describe_place` summaries carry figures code converted, in both units ("1.37 mi (2.2 km)"), and the note says to quote them and never convert; a figure given only in km stays in km. Code-written replies (`js/runreply.js`) give distances and sizes in the person's units (metric replies keep the whole hectares of the approved wording). The digest's number check now traces a figure in miles, feet, nautical miles, acres or square miles through the exact factors, so a quoted conversion traces and km passed off as miles doesn't.
- **localise** stays only as the last resort: the place card's line and the activity line are now built from values (`summaryLine` takes formatters). Still through `localise`: check lines, the distances line, sea and elevation lines, the search headline. They come from `js/checks.js`, `js/ntrrun.js` and `js/siterole.js`, which package A rewrites; it should build them with `U.dist`.
- **Report and share link** say which units they show: the link carries `?u=` (the units it was made in) and the report has a Units line.
- **Bands in imperial (Rob, 26 Nov 18:47: "B everywhere in imperial"):** a second ladder in round values, 300 ft, 1,000 ft, ¼, ½, 1, 2, 5, 10, 20, 30 mi (30 mi is 48.3 km), because US practice searches to ½ and 1 mile (40 CFR 312.26) and the metric ladder puts both mid-band. Nautical uses the metric ladder. `ladder()` and `ladderBands(reach)` in `js/units.js`, cut at the reach ("1–1.24 mi"). Not wired: rings, slider and band lines move onto them after package A. The comparison Rob saw was drawn on the former GE plant, Pittsfield, Massachusetts, with EPA records.
- **US survey foot:** not a display unit. A shapefile whose .prj is in US survey feet (EPSG:2249, as ArcGIS writes it) converts exactly through proj4 (new test in `test/fileimport.test.mjs`; read as international feet it would be 0.4 m off there). Gaps found: a GeoJSON naming a state plane code is refused (only a few codes are built in), and a service in a state plane wkid falls back to the server's WGS84 copy, flagged. Both need EPSG definitions from the registry, not a units change. NAD83 is also treated as WGS84 (no shift, about 1–2 m): flag it with the datum work.
- **Rebased onto package A, step 1 (`e304aea`):** A's `toKm` (metres and kilometres) now goes through `parseLength`, so A's distances in words read feet, yards, miles and nautical miles with the exact factors; `js/reach.js`'s refusal now names what it reads; two lines of `test/reach.test.mjs` moved with it. A's `LADDER` in `js/reach.js` is the metric one; when A wires rings, slider and bands, the imperial edges and labels come from `ladder()`/`ladderBands()` here.
- **Tested:** `npm test` (new `test/units.test.mjs`, 11 tests; log checks; file import); all 14 browser checks on desktop and phone, including the new `browser-units` (a US site in acres and miles with nothing chosen, a Scottish one back to metric, a choice that's kept and wins, handing it back) and `browser-run-card`'s report link and Units line. **Not tested:** a live replay with imperial; a real phone.

## 26 Nov 2026 (night): package A, reach, ladder and the asset table (plan item 1)
- **One search distance.** Each check's reach is the only search distance (`js/reach.js` `resolveReaches`): the
  check's default for the scale, extended by the asset where `catalogue/assets.json` has a stated reason, overridden
  by the person. The run's near/close/wider, `catalogue/distances.json`, `js/distances.js`, the screening skill's
  1/5/20 table and the desk study's 0.25/0.5/2 are gone. Each layer still fetches to its own check's reach;
  brought-in layers, the rings and the slider go to the furthest any check looked (capped at 50 km). The run record
  has `reach` (scale and why, the asset, the range, the furthest, the ladder, extensions, changes, what wasn't used)
  in place of `distances`; each check result says `reach_from` and `reach_default_km` when its reach isn't its own.
- **The scale** still picks which of a check's three reaches applies. It now comes from the asset table: each row's
  scale and size rules are distances.json's draft-1 values carried over unchanged (the old wider band mapped through
  the old thresholds: up to 10 km local, up to 25 km regional, beyond that global), marked as first-cut defaults
  awaiting package D. One change: an asset row with no entry for the setting (solar at sea) now uses the general
  defaults for its size, as an asset with no row does. A site of 100 km² or more is global, as before.
- **The asset table's extensions, each with a source** (claude/research-reach-evidence.md; Rob's EIA review):
  onshore wind's National Parks, National Landscapes, wild land and wind turbines (cumulative) to 45 km, or by
  NatureScot's tip-height table when the height is given; its scheduled monuments, parks and gardens, battlefields
  and World Heritage Sites to 10 km; its SPAs to 20 km. Judgement calls: listed buildings stay at their own reach
  (towns have hundreds, and the fetch limit would undercount them); local landscape designations aren't extended
  (the sources speak of designated landscapes); offshore wind gets no extension yet (the 45 km source is onshore).
  An extension never shortens a check. Effects (sight, flight) are recorded for wind with sources; nothing reads
  them yet.
- **An asset with no row** (housing, a warehouse, nothing said) runs on the general defaults for its size, and the
  card, the report and the analyst's brief say "No distances are set for housing yet, so the checks use the general
  defaults for a site of this size."
- **One ladder** (`LADDER` in `js/reach.js`): within the site, 0–100 m, 100–250 m, 250–500 m, 500 m–1 km, 1–2, 2–5,
  5–10, 10–20, 20–30, 30–50 km, closed at a check's reach (a 45 km reach ends 30–45 km). `checks.json`'s per-scale
  band sets are gone (version 8). The map's rings are the ladder's steps up to the furthest reach; the card's
  slider steps along it (an index, so 0, 100 m, 250 m, …). The map's emphasis (strong near, fainter out) is by
  distance alone, for display.
- **Distances in words**, one input for all three skills: `distances: [{what, value, unit}]` on `screen_site` and
  `run_study`, the number and unit as said. `what` is `all`, a topic, a check, or a developable-area deduction;
  exact names first, then words ("heritage" is the topic, not World Heritage Sites; "homes" is Nearest homes in a
  screen and the homes deduction in a budget). "All" sets every count check (cutting as well as stretching), never a
  zone (inside) or class check; a check named outright can take a class check with a reach. In the developable area
  every distance is a protection distance, and a search distance there is said as not used. Metres and kilometres
  only (`toKm` in `js/units.js`); anything else comes back as "not used: only metres and kilometres are read for
  now" until package C. The old `buffers` and near/close/wider inputs are still read (held runs, re-runs of old runs:
  an old `wider` becomes "all").
- **Changes on the card:** "You changed: every count check to 5 km (was 250 m to 5 km, by check)", and anything not used,
  on the card's distance line, in the reply, the report and the rerun comparison. The record keeps what was said and
  the metric value.
- **Reached by** (`reached_by` in checks.json) on 38 checks where it's clear: water, sight, flight, ground, road.
  Left out where it isn't clear (air permits, most nature sites, homes' noise: there's no "sound" in the list yet).
- **Vessel traffic** read "out to the close band"; it now has its own `read_km` (2, 5, 10 km by scale, the old close
  bands), which "look out to" doesn't change.
- **A check whose own reach is past 50 km** (boundaries at global scale, 100 km) keeps it; the fetch is cut to 50 km
  and its line says so, as before.
- **Skill wording:** ntr-screening 4.2-draft drops the distances table and `distances_km`, and restates its
  confidence and receptor rules that named near/close/wider bands in the old defaults' kilometres (high within about
  1 km, 2 km at sea; transboundary high within 5 km, 10 km at sea). developable-area 0.3-draft names the new input.
- **Old runs** in people's browsers keep `distances` and open as they were (`isLegacy`, `runBand`,
  `legacyDistancesLine`); re-assessing one narrows its bands as before.
- **Barnston:** the brief's test said Barnston reports to 2 km. At site scale aerodrome safeguarding looks out 5 km,
  so the rings stop at 5 km; nature and heritage at 2 km; no 10 km ring. The tests say that.
- **Tested:** `npm test` (new `test/reach.test.mjs`; ntrrun end to end: Barnston on the general defaults, "look out
  to 5 km" from the conversation, "keep 80 m from homes" in the developable area); all 13 browser checks, desktop and
  phone. Live replay on main (run 45881070635): Whitelee for 200 m turbines (regional, 500 m to 45 km, the
  landscape checks to 45 km); Barnston housing with "look out to 5 km" (the change on the card and in the reply); the
  developable area on Whitelee keeping 80 m from homes (homes buffer 80 m, no search moved). The replay showed
  "every check to 5 km" beside a range that still started at 250 m (flood zones keep their reach), so the line says
  "every count check". **Not tested:** ring labels (the test basemap has no glyphs).

## 26 Nov 2026 (afternoon, later): sea checks on land need the sea within reach; named projects ask the atlas (plan item 1)
- **Sea checks on a coastal land site:** a check for the sea (`setting: "sea"`) now applies on land only when the
  coast is within the check's own reach, plus 1 km for the coastline's accuracy (Natural Earth, about a kilometre).
  Before, any land site with the coast inside the run's wider band (20 km) got them, so the Oracle campus, Stanlow
  and Riccarton Road listed "subsea pipelines" (reach 2 km) as not checked from several kilometres inland. Marine
  protected areas and offshore wind farms (10 km at regional scale) still apply to those sites. Value checks with no
  reach (vessel traffic) keep the run's rule. Offshore sites are unchanged. `js/checks.js` `settingFits`.
- **Named projects:** when `find_place` gets a name that says plainly what it is ("… solar farm", "… wind farm",
  "battery storage", "power station", "… quarry") and no `kind`, code asks the atlas for that kind too (`projectKind`
  in `js/placetools.js`), in the call's area or country, or a map view no wider than 15°; otherwise it says it
  wasn't searched. The report says `kind_from_name`. Rob's Droves log (25 Nov): the analyst searched by name only, so
  the Planning Inspectorate's outline was never asked for. Only the main query is read: in a replay (run
  45826101833) the analyst added "Riccarton solar farm" as an alternative to a Riccarton Road search, and the extra
  UK-wide atlas search made a 3 s search take 34 s. An atlas search by kind takes about 30 s either way.
- **Live replay on main** (run 45824550185, real outlines, before these two): the Stanlow desk study and a Barnston
  housing screen asked England's layers only; their not-checked lines are England's own pending sources (permits,
  pollution incidents, surface water flooding), with no Welsh source among them.
- **Tested:** `npm test` (a checks test for sea checks inland, on the shore, just past the slack and at sea; a place
  test for the kinds read from names and the wide-view refusal); browser checks choice, ux, run-card, search-area,
  study, desktop and phone. Replay 45826101833: Droves found the Planning Inspectorate's outline (the analyst gave
  the kind itself that time, so the new path wasn't needed); Riccarton Road showed the slow-search problem above,
  now fixed. **Not tested:** a live replay where the analyst leaves the kind out.

## 26 Nov 2026 (afternoon): real nation and council outlines in place of boxes (plan item 1, first part)
- **What:** which UK nation's or council's layers a site gets is now decided on real outlines, not boxes
  (invariant 2's known breach, now closed). `data/ref/uk-areas.json`: the ONS's Countries (December 2025) and Local
  Authority Districts (May 2025) for the four councils that publish records (Clackmannanshire, Derby, Lambeth,
  Sheffield), generalised outlines clipped to the coastline, simplified to within 100 m, islands under 0.5 km² left
  out; 0.8 MB (about 240 KB compressed), loaded only for a site near the UK. Open Government Licence v3.0 (Rob's yes,
  26 Nov). Built by `scripts/build-uk-areas.mjs`.
- **How:** `js/ukareas.js` `areasNear` measures the distance from the site's footprint to each nation and named
  council (`js/nearness.js`, exact on the edges; a box only narrows which outlines are measured). In
  `catalogue/checks.json` a UK source now says `in: ["England"]` (Great Britain: three nations; England and Wales:
  two) instead of copying the boxes; it's used when the site grown by the check's reach touches one of them.
  `extent` keeps the box of a source's own data, used only at sea (inshore marine layers). `applies.in`: England's
  SSSI Impact Risk Zones and the councils' records apply only where the site itself touches the area. The
  `regions` boxes are gone. The developable area's own buffers now choose the sources too (`reachOf`), not the
  wider scale reach.
- **Judgement calls:** 100 m of slack, the simplification's own tolerance, so a site within 100 m of a border gets
  both nations' layers (more asked, never fewer). A site on land in the UK that falls in no nation (an island or
  sliver the simplification lost) gets its nearest nation within 5 km. If the outlines can't load, every nation's
  layers are asked, so a pending source elsewhere can only make an answer "partly checked", never hide a find. The
  ONS portal serves WGS84 with its own OSGB36 shift (a few metres, well under the 100 m simplification), so nothing
  picks or applies a datum transformation (invariant 1).
- **What changes:** Stanlow (9 km from Wales) and Barnston (8 km across the Dee) no longer get Wales's layers at
  site scale: before, the fifth England box overlapped Wales, and Wales's pending landfill and permits turned clean
  English answers into "partly checked". At regional scale (10 km) the reach really does cross into Wales, so Wales's
  SACs are asked, rightly. England's layers are no longer asked for sites deep in Wales through their data's extent
  box (that was for the sea only).
- **Also fixed:** the browser checks `browser-study`, `browser-budget` and `browser-osmcopy` blocked any address
  containing "arcgis", which since midday includes Tobler's own `js/arcgisauth.js`, so the page never started. They
  now block only outside https addresses.
- **Tested:** `npm test` (a new checks test on real outlines: Stanlow, Barnston, Derby in and out, the IRZ by nation,
  the island fallback, outlines missing, Liverpool Bay at sea; the old border-strip test passes on outlines); all 13
  browser checks, desktop and phone. **Not tested:** a live run timing in a real browser (about 0.1–0.3 s in node).

## 26 Nov 2026 (late morning): Sign in with ArcGIS in the service panel
- **What:** when a service on ArcGIS Online (`*.arcgis.com`) says it needs a sign-in, the service panel leads with
  "Sign in with ArcGIS". Above it is an optional field for the organisation's address (e.g. `shell.maps.arcgis.com`),
  so a company's own SAML page appears. OAuth 2.0 authorization code with PKCE, in a popup, with Tobler's app
  "Ask Tobler" (client ID `4GhkbypqSzSYKEb2`, in Rob's own org). No client secret. `js/arcgisauth.js`, `oauth.html`.
- **Hand-rolled, not ArcGIS REST JS** (Rob asked us to consider vendoring it). Its popup flow writes the PKCE verifier
  and state to localStorage, and puts the page's full address into the `state` it sends to ArcGIS. Its best feature,
  token exchange for federated servers, only matters for Enterprise. About 150 lines and no new dependency instead.
  Revisit for Enterprise portals.
- **Where things live:** the popup only hands the code back (to its opener, same origin only, and on a
  BroadcastChannel for when a sign-in page cuts the popup's link to the opener). This page holds the verifier,
  exchanges the code and keeps the token and refresh token in memory. A reload forgets the sign-in. `oauth.html`
  takes the code out of its address and history at once. The organisation's address (not a secret) is remembered in
  localStorage. The log records only "signed in", "cancelled" or "failed", with no name or org.
- **Where the token may go:** `tokenAllowed`, one rule used by the panel too (`SV.isOnline`): https, no port, an
  `arcgis.com` host. A company server, the Worker, the atlas and the model never get it (unit tests and
  `browser-service` check this). The sign-in is asked for only after the service says it needs one, so a public
  Online service is still read, and recorded, as public. ArcGIS Online gets no credentialed (browser-login) try.
- **The token field** stays, folded under "Other ways in" for Online services (open by default for other servers).
  Next to it: a portal's Generate Token works; an app item's "Temporary Token" doesn't, because it's the app's own.
- **Messages:** signed in but not shared → "Your ArcGIS sign-in doesn't open this service: it isn't shared with you,
  or it belongs to another organisation." Org declines the app / person cancels → "The sign-in was cancelled, or your
  organisation doesn't allow this app." Popup blocked → says to allow pop-ups.
- **Tested:** `npm test` (new `test/arcgisauth.test.mjs`: the token rule, org addresses, redirect, PKCE, the return
  by message and channel, wrong origin/state ignored, refusal, pop-up blocker, refresh); `browser-service` desktop and
  phone (new: a faked Online service, org sign-in page, popup, token exchange, pick, bring in; no token, code or name
  in storage or the log; token only to arcgis.com); `browser-ux`, `browser-sitefile`, `browser-run-card`.
  **Not tested:** real ArcGIS Online (the sign-in page, token endpoint and CORS are faked), a real SAML login, a real
  phone's popup handling, the registered redirect URIs.

## 26 Nov 2026 (morning, Rob's log): look at a layer before offering it
- **Rob's Riccarton Road log:** the offer put up EMODnet's Pipelines for "subsea pipelines" on a site in Linlithgow;
  brought in, it had nothing within 20 km. The offer only checked that a layer's extent covered the site.
- **Now each candidate is looked at first** (`offerFor`): its features out to the run's reach (the assessed distance;
  inside only stays inside), measured from the site, counted and the nearest named. Only a layer with something in
  reach is offered, and the offer says what it holds ("2 within 50 km, nearest Troldfos (Possibly), 2 km away").
  Up to three candidates per gap are tried in turn. One with nothing in reach is said ("I also looked at Pipelines
  (EMODnet Human Activities) for subsea pipelines: nothing within 20 km, so it isn't offered"). Nothing is put on the
  map or kept until the yes. The one-feature probe of council layers is gone: the look covers it.
- **Live replay on main** (run 45775099977): Riccarton Road 1 mile radius and the Oracle campus: Pipelines (EMODnet),
  a fishing-intensity layer and the NSTA's ED50 pipelines were looked at and not offered (nothing within 20 km);
  Stirling Council's historic environment records were offered for Riccarton Road (35 within 20 km, nearest 15.5 km).
  Empty layers are now said once per gap ("For subsea pipelines…, the atlas has 3 layers (…), but none has anything
  within 20 km").
- **Cost:** one `fetch_features` (up to 500 features) per candidate looked at, in parallel across gaps, 12 s each.
  The yes fetches again through `get_data` (the page's atlas client may answer it from its cache).
- **Approximations:** a layer that hits the 500-feature limit shows its count with a "+"; distances are from the run's
  site (the footprint, for a point).
- **Tested:** `npm test` (bring-in 6, ntrrun 41); `browser-run-card` (the layer is looked at once before the offer, the
  offer says what it holds, it comes in on the yes), `browser-search-area`, `browser-outofdate`, `browser-study`.

## 26 Nov 2026 (morning, later): a re-run takes what was brought in; the screen's old search code deleted (Rob's yes to both)
- **A re-run includes the layers brought in after the last run** of the same kind on the same place (and whatever that
  run carried over). They're fetched again, out to the new run's reach, become evidence the analyst can cite, and
  are listed apart from the standard checks in its brief ("Brought in by the person after an earlier run"). The record
  keeps them as `brought_in`, and the offer doesn't offer them again. The reply after a bring-in now ends "Explore it
  on the map; to have it judged, ask me to re-run the screen, which will include it" (the desk study likewise; the
  developable area has no offer). The card says "a re-run includes them". ntr-screening 4.1-draft: one sentence on
  judging them.
- **Deleted:** the screen's analyst searches (`analystSearches`, the tool loop, the tool-era system prompt, and the
  volume guard, evidence refs and search-area marks that only fed it). The lab has its own copy in asktobler-lab. Tests
  that used it now bring the same layers in (`BROUGHT` in `ntrrun.test.mjs`) or take them from the checks (the
  fixture's Crown Estate Scotland pipelines); counts that changed say why. The re-assess call uses the sealed
  screen's prompt.
- **A re-run says what it judged anew:** "This run also judged what you brought in: …" in the comparison with the run
  before; the old line blaming "the analyst's own searches" is now "the analyst's judgement of them".
- **Live replay on main** (run 45770920810): Stanlow solar, bring them all in, re-run: R2 fetched the two brought-in
  layers (Pipelines, Battlefields) to 20 km and judged them; no layer offered twice.
- **Tested:** `npm test` (ntrrun 41, a re-run including what was brought in), and the browser checks that run
  screens and studies (run-card, search-area, outofdate, choice, ux, study, budget, cards), desktop and phone.

## 26 Nov 2026 (morning): Rob's answers on item 1, and Tobler's server reads public services that block browsers
- **Rob:** a run isn't re-judged when layers are brought in; the person explores them first. Prompting a re-run is
  wanted, but a re-run doesn't yet take the brought-in layers, so the prompt waits for his yes on building that.
- **Invariant 5** now names `origin.method` as words, drawn, file or service (Rob's yes).
- **`GET /arcgis` on tobler-api (Rob's go for the `worker/` change).** A public ArcGIS REST service that doesn't let web
  pages read it (no CORS headers) can be read through Tobler's server, but only when the person presses "Read it
  through Tobler's server (public services only)" in the panel: a blocked service may be a company's internal one, and
  its address shouldn't leave the browser unasked. The Worker passes on only service, layer, query and export
  requests, only the parameters the page uses, only https and public hostnames (no IP addresses, no local names), no
  token (refused), no cookies or login, no redirects (a sign-in page), JSON or PNG/JPEG only, at most 5 MB; its own
  daily limit per visitor (3,000); nothing logged or stored. Through it, the panel's tiles and clicks go the same way.
  The place's record says it was read through Tobler's server.
- **Tested:** `npm test` in `worker/` (new test: allowed and refused requests, no cookies passed on, images, the
  limit); `npm test`; `browser-service` (44: a third case, a public service the browser refuses, read through the
  Worker only after the button), `browser-sitefile`, `browser-run-card`, `browser-ux`. **Not tested:** the deployed
  Worker against a real public service that blocks browsers.

## 26 Nov 2026 (night): a site from a map or feature service (plan item 1, second half; Rob's spec of 26 Nov, `claude/site-from-service-spec.md`)
- **Pasting an ArcGIS REST address opens a panel; it doesn't go to the analyst.** `js/servicesite.js` finds a
  MapServer or FeatureServer address (service or layer) in what the person types; the page shows their message, opens
  the panel, and makes no model call. The session log keeps "[a service address]", not the address (it may be
  private). A token in the address is taken out of it and used only in the panel.
- **The panel:** the service drawn over the same basemap (a map service through `export` in Web Mercator, the server
  reprojecting; a feature service's features in view, fetched as WGS84 for drawing only), a layer chip per layer when
  the address is a whole service, and a click picks the feature under it (6 px of tolerance), again to drop it. Picks
  come from one layer at a time (switching layer drops them, and says so). Points and lines need a buffer of 10, 30, 50
  or 100 m before the button works. The notice says what's kept and what the AI sees.
- **The datum isn't trusted to the server.** The picked features are asked for in the service's own coordinates (Esri
  JSON, no `outSR`), written as a GeoJSON naming its EPSG code, and read by the file pipeline (`readFiles`), which
  picks the transformation from the EPSG registry for where the data is, as for a dropped file. A datum that needs a
  judgement goes to the usual file card, where the analyst asks. If Tobler can't convert the service's coordinate
  system (only the built-in list: WGS 84, ETRS89, OSGB36, BNG, Irish grids, Web Mercator, UTM on WGS 84, ETRS89 and
  ED50), the server's WGS 84 copy is used and the place says so, with a warning. Rob's steer was to query with
  `outSR=4326`; this asks for the native coordinates instead, because that's how the datum gets checked.
- **Several features** come in as one site, joined, with each part's label and the service's feature ids in the
  record (ready for multi-site). **The record** (`origin.method: "service"`, a new value beside words, drawn and file):
  address, host, layer, layer id, feature ids, when, the native EPSG code, whether it was secured, the buffer, the
  conversion, and the licence: "unknown" for a public service until the atlas can look addresses up, "your own or your
  organisation's data" for a secured one. **Invariant 5 names the three old values; this adds a fourth, which keeps
  provenance travelling rather than bending it, but Rob may want the invariant's wording changed.**
- **Signing in, without the Worker:** a plain request first; if the service wants a sign-in, the same request with the
  browser's own login (`credentials: "include"`: a company portal's single sign-on, if it lists asktobler.com as an
  allowed origin; the error message names that setting); then a token field in the panel (a password box), kept in
  the panel's memory only and dropped when it closes, never saved, logged or sent to the model or the atlas. The
  panel also offers the file fallback (export as GeoJSON or a shapefile and drop it).
- **What the model sees:** the place's name (the feature's), its size and whereabouts, and one origin line: "the
  layer Parcels on gis.example-council.gov.uk" for a public service, "your organisation's secured service, layer
  Parcels" for a secured one. Never an address, a token or coordinates (checked in the browser).
- **Not built yet:** "Use as basemap" and the basemap switcher (the spec's secondary use); WMS/WFS; looking a public
  address up in the atlas for its licence and trust signals (an atlas request); OAuth for ArcGIS Online. A public
  service that blocks browser requests can't be read: going through tobler-api would be a `worker/` change, so it waits
  for Rob.
- **Tested:** `npm test` (new `test/servicesite.test.mjs`, 5: addresses, sign-in order, Esri rings, BNG through the
  file pipeline, buffers); new browser check `browser-service` (40, desktop and phone) against a fake council parcels
  service in BNG and a fake secured company service. **Not tested:** a real ArcGIS server, a real company portal's
  login, a real token, a MapServer export drawing a real map.

## 26 Nov 2026 (night): bring in a layer, after a run (plan item 1, first half; Rob: "it would be great if you could do 1")
- **The screen judges its checks with no tools.** The constraints screen is now one sealed judgement, like the desk
  study (`systemForScreen`, one call, no tools). Before, the analyst searched and fetched catalogue layers itself, out
  to the wider band, and brought in layers nobody asked for (Welsh layers at Stanlow, the digest of 18–24 Nov). Its
  searches are off in the product; `runScreening({ analystSearches: true })` keeps them for the tests of the evidence
  pipeline and for the lab. Not deleted: that's Rob's call.
- **ntr-screening 4.0-draft.** Steps: start from the checks, plan, flag, list the gaps, and name up to three things to
  look for (`look_for`: what, two or three title words, topic). The theme sections stay: they say what evidence
  matters, so the analyst can say what's missing. Tool-only rules went or were reworded.
- **After the run, code looks in the atlas for the gaps** (`js/bringin.js`, `offerFor`). In order: must-checks not
  checked, the analyst's look-fors, other checks not checked, topics with no check (where the topic has search words);
  at most 6, two wordings each, 12 s each. Left out: values read over the site (depth, elevation, traffic), the
  boundaries, OpenStreetMap kinds, and sources held for a licence decision (Natural Resources Wales). Searched over
  the site itself plus 500 m, not the wider band, so a layer is offered only if it covers the site. One layer per gap:
  its words in the title, fetchable, not a stand-in (centroids, labels), licences the person hasn't switched on left
  out (Esri, non-commercial), not a layer the run already read, the newest edition of a series (by the year in the
  title), then trusted and national publishers and open licences first. At most 4 offered. A search with a failed
  wording that found nothing is "didn't answer", not "found nothing".
- **The offer is in the reply code writes**, after the run's own lines: the layers with publisher and licence, then
  "Nothing is added unless you say so", then what the atlas had nothing for and what didn't answer. Buttons under the
  reply: one per layer, All of them, No thanks; a tap runs `bring_in_layers` with no model call. In words, the analyst
  calls the same tool (the project summary lists what's on offer, L1, L2…), and code writes the reply.
- **On a yes:** each layer is fetched with `get_data` for the run's place, held to the run's distances as the card now
  assesses them (inside only stays inside; a point adds its footprint). Features go on the record as role `added`
  (fid A1…, up to 200 a layer, nearest first) with dataset, publisher, licence and date, and show on the map with the
  run, marked "brought in after the run; not part of its judgement". The run card lists them apart. The decision and
  flags aren't re-judged: the reply says so. **For Rob:** whether a yes should also re-judge (a re-run that takes the
  added layers as checks) is the next choice here.
- **Search words in `catalogue/checks.json`** (`search`, 35 checks and 4 topics); without them the label is used.
- **Licences in a line:** the licence's own name where it's a known one (CC BY 4.0, Open Government Licence),
  otherwise the publisher's words cut to 60 characters. Display only: the class and the full text are unchanged.
- **Tested:** `npm test` (new `test/bringin.test.mjs`, 6; a sealed screen end to end in `ntrrun.test.mjs`); all 12
  browser checks on desktop and phone (`browser-run-card` now checks the screen's call has no tools, the offer's
  buttons sit under the reply, nothing is fetched before the yes, the button makes no model call, and the card lists
  what came in; `browser-search-area` and `browser-outofdate` take their evidence from the checks' own layers now).
  Live replays on the branch (runs 45731685148 and later): Oracle campus solar, Stanlow desk study, Rosebank.
- **Seen in the replays:** the Stanlow desk study was offered the Environment Agency's serious pollution incidents
  layer (the gap the atlas request is about; licence "Environment Agency Conditional Licence", classed stated). The
  Oracle campus (on land, 3 km from the Forth) was offered subsea pipelines: the sea checks on a coastal land site,
  plan item 2. "Surface water bodies failing good ecological status" was offered for surface water flooding; the
  search words are now "flooding from surface water" and "surface water flood".
- **Approximations:** title words decide relevance (a layer with the right words can still be the wrong thing: the
  person sees its title and publisher before saying yes); the newest edition is read from the year in the title;
  distances from a point site are from the point plus the footprint, not the footprint's edge. None of these changes
  the run's own answer; they change what's offered.

## 26 Nov 2026 (overnight): the handover sweep: tool results are data (plan item 1, first part; Rob: "Handover sweep")
- **What must always happen is in code.** The button tools (`offer_skills`, `ask_asset_type`, `offer_choices`) now end
  the turn through `runTurn`'s `finish` hook, so nothing runs or gets built until the person picks. They used to say
  "End your turn… don't screen until they pick" in their results. `finish` can now return `{ text, soft: true }`: the
  turn ends, but the model's own line from that step is kept; code's line ("Pick one above, or tell me in words…") is
  only the fallback. A run's reply in the same step still wins. The tool descriptions say to write any line in the same
  step as the call.
- **Facts stay in the results; how to report them moved out.** make_place (`next`, search-area wording, failed clues),
  the file tools (`next`, the needs-width and needs-decision messages), find_place (coordinates, grid references,
  "nothing found"), the EPSG tools (`note`, `decide`'s `why`, crs_lookup, `source_note`), find_data and get_data
  (`note`, `service_note`, `time_note`, around-site and licence notes) and the sealed screen's `dense` line now state
  facts only. New data fields where a rule needed one: make_place `role`/`role_why`/`shown_as`; use_file_features
  `confidence`/`why`; set_file_transformation `settled`, and `site_made`/`features_waiting` from the page;
  offer_choices `recommended_name`/`reason`.
- **Where the rules went:** the system prompt (coordinates read both ways → offer_choices; a grid reference or file
  needing a decision → coordinate-reference skill, ask, build nothing; dropped files; reporting time-aware layers,
  empty services, around-site areas and licences from get_data; buttons end the turn). Skills: place-finding 4.18
  (search areas, a search that finds nothing), ntr-screening 3.12-draft (busy areas, around-site, empty services,
  licences: the sealed screen reads these through `forAnalyst`), coordinate-reference 1.2-draft (`ask: true`, area of
  use, CRS search).
- **Kept:** error messages that name the right tool ("No place called X. Find or build the site first") are errors,
  not steering; left as they are. `get_place`'s `what_it_is` is a fact.
- **Guard:** `test/steering.test.mjs` (in `npm test`) scans the note-like fields of the tool files, the licence notes
  and the around-site note for words that steer ("tell the person", "say so", "end your turn"…). It fails on the old
  code with 20 hits. A word list, so it catches the usual phrasing, not every possible instruction.
- **Approximations that can change an answer:** none in code. The risk is behavioural: the model now gets reporting
  rules from the prompt and skills rather than at the moment of the result, so it may follow them less reliably (for
  example forgetting to say a layer is recent detections only). Checked with a live replay (below).
- **Tests:** `npm test`; all 12 browser checks (desktop and phone), served through a route wrapper because a local
  server couldn't be started; `browser-choice` and `browser-ux` now check the buttons end the turn with one model call
  (they had queued a second reply that leaked into the next turn). `reply-samples` prints the new fallback lines.
- **Live replays** (`try-requests` runs 45723004366 and 45723511252, on the branch `handover-sweep`): typed "12.5, 13.5"
  → both readings offered with offer_choices; the model wrote no line, so code's line was the reply, and the turn ended
  there (2 model rounds). Hotspots near Grangemouth: the reply still said "a 5-day window only, not a long record"
  with the time note now only a fact. Oracle campus: held for a confirm, then a solar screen ran with ntr-screening
  3.12-draft (8 flags, progress with targeted investigation). Not seen: the model chose `asset_type: other` and
  screen_site over ask_asset_type or offer_skills in both cases where they might fit (Oracle, Shell House), so the
  live button path is proven only for offer_choices. The Grangemouth reply offered "the older MODIS record for a
  longer history", which is wrong (FIRMS MODIS is recent too); not from this change.
- **Small fix from the replay:** the held reply said "0 ha" for Shell House (a 440 m² building). Under 1 ha it now gives
  m² (`runreply.js` `size`).

## 26 Nov 2026 (morning, later still): hazards and air and climate get their own colours
- **Rob's ask:** four topics shared ochre in the legend. Hazards now take a warning yellow (`#d4b000`) and air and
  climate a teal (`#0f9e9e`); ground and soil and land use keep ochre. Eight map colours, up from six; the cap in
  `test/data.test.mjs` moves to eight with his say-so.
- **Why these:** red belongs to the person's site, and an orange or brown sat too close to it for red-blind readers
  (ΔE 1–4). Yellow is about as far from ochre as a warm colour can get here (ΔE 11 normal, 9.7 deuteranope), so the
  two are cousins and the legend name still does the work. Yellow is pale on white (2.1:1): fine for fills and 2 px
  outlines with labels, weak as a thin line alone. Teal clears blue and green by ΔE 15+; it's close to heritage's
  magenta only for deuteranopes (ΔE 5.2).
- **No public standard to copy:** INSPIRE gives each data theme its own portrayal rules, and agencies style their own
  layers (flood maps in blues, designated sites in greens), but there's no cross-topic palette for a constraints map.
  Consultants' maps vary by firm. Tobler's choices follow the common conventions where they exist (water blue,
  nature green, hazard yellow).
- **Not done (in the plan):** topic headings changeable in settings. It overlaps frameworks (topics to report
  headings, per job), so it waits for that design rather than adding a second way to rename topics.

## 26 Nov 2026 (evening): the conceptual model widened; distances, units and the asset table agreed
A thinking session with Rob, from his review of EIA screening practice. Docs only: no code changed.
- **Three kinds of distance, kept apart.** Search (a check's reach), protection (a skill's deduction) and impact
  pathway, which isn't a number: the check says how its receptor can be reached, the asset says what effects it
  sends out, the skill judges whether a pathway joins them, and tools will measure it later.
- **Rob's decisions:** the project is stated (place, proposal, overrides, framework, units, data brought in). The
  asset table is split from the profile, so the profile is only about who's asking. A drawn shape beats a computed
  buffer, a published zone above all, and the card says whose shape it is. Adjacent means within 50 m of the edge.
  One reporting ladder whose last band is 30–50 km; nothing is fetched beyond 50 km for now. The model's severity
  rating goes. Checks gain "reached by". Units need one coherent design: metric record, display in the person's
  units, defaults from the place's country.
- **Asset types** come from the person's words, are confirmed like the place, and aren't tied to the profile. An
  asset with no row runs on general defaults and says so.
- **Defaults by country** are tables with sources, picked in code from the place's country. No model call advises on
  practice at run time.
- **Why nine nouns, not six:** framework and project were already in the model uncounted, and the asset was inside
  the profile.
- `docs/conceptual-model.md` rewritten; `CLAUDE.md`'s "Where new code goes" brought into line. The build is split
  into four packages in the claude.ai project (`claude/work-packages-2026-11-26.md`).
- **Not tested:** nothing to test beyond `npm test` still passing; no page or answer changes.

## 25 Nov 2026 (late night): no distance rings for a conversation search (Rob's Droves log)
- **Rob:** "Screen a 10 km² area between Swaffham and Castle Acre for the proposed Droves solar farm". While looking
  for the solar farm by type round Castle Acre (`find_features_near`), the page drew the default 1/5/20 km rings round
  Castle Acre, before any site was confirmed: they read as a screen on the wrong place. No screen ran.
- **Fix:** `addFindings` no longer draws rings. Rings are a run's bands and come only from its card. This also stops a
  search after a run from replacing the run's rings with defaults round the search point.
- **Test:** `browser-choice` (a search adds findings and no rings; fails on the old code with 3 rings).
- **Seen in the same log, not fixed:** the analyst searched "Droves solar farm" by name only, without `kind` and `area`,
  so the atlas wasn't asked; the Planning Inspectorate's outline of The Droves Solar Farm was found that way in an
  earlier session. It built a 10 km² square 3.1 km north of Swaffham, low confidence, and code asked before screening.

## 25 Nov 2026 (night): the handover from a run to the conversation, in code (plan item 1; Rob: "please proceed")
- **The reply after a run is written in code** (`js/runreply.js`): the decision and why, what was screened and how far,
  the three most serious flags with code's distances, what wasn't checked (musts first), and what changed from the run
  before. `runTurn` takes a `finish` hook: when `screen_site` or `run_study` returns a run, a hold or a refusal, the turn
  ends with code's reply and the model isn't asked to write one. The model answers follow-ups with `get_run`. The
  wording is in `scripts/reply-samples.mjs` (Rob saw it before it went live).
- **No instructions in the run tools' results.** The headline is data only (no `note`, no "say in a sentence"). The
  conversation can't load the desk study's or developable area's method (`sealedSkills` in `workspace.js`). The stale
  "developable area isn't available" line is gone. Other tools' `next` and `note` strings (make_place, the file tools,
  EPSG, find_data) still steer: the sweep is listed in the plan.
- **Flags cite evidence by id** (E7 from the tool output's `ref` or the checks' lines; a check id in brackets when the
  check found something). `traceResult` fills in name, distance, band, dataset, publisher, licence and date. A check
  that came back none found or not checked can't support a flag. **A flag with nothing traced isn't raised** (Rob's
  call: a gap line, not silence): it's kept in `not_raised` and shown in the gaps as "Not raised as a flag, because its
  evidence didn't trace…". Name matching after the fact (and its sea-value word lists) is gone. The skills ask for ids,
  and for risk words without distances, so the words and the number can't disagree: ntr-screening 3.11-draft,
  contamination-desk-study 0.3-draft.
- **Confirm and "which part?" in code.** `screen_site` and `run_study` hold a run when the place was built from words
  this turn and the person hasn't seen it, or when it isn't a site (`notASite` in `siterole.js`: a lake or water body,
  a country or administrative area, a town's point or outline, a road, railway or river; or anything over 2,500 km² on
  land unless its type names a licence, permit, lease, field or similar). Only places built straight on a found feature
  are asked about: a shape built round it, or drawn, typed or from a file, is already a choice. The request is kept in
  code (`pending`), listed in the project summary, merged into the next call for that place, and run exactly as asked
  by the place card's button with no model call ("Use all of it" for a which-part: Rob's call, a rough first look).
  The skills are offered in code when nothing was chosen. place-finding 4.17. The analyst is told to call the run as
  soon as the place exists, so the request is captured.
- **Reruns explain themselves** (`js/rundiff.js`): every new run of a skill on a place links to the last one, edited or
  not, and says what was asked differently, whether the site changed, which checks were or weren't reached, and the
  decision and flags by topic. When none of the asking, the site or the checks changed, it says the difference is the
  analyst's judgement. The card's re-run uses the same reply.
- **Approximations that can change an answer:** `notASite` reads the anchor's type words (Nominatim, Wikidata, OSM);
  an unusual type can slip through (asked about nothing) or catch a site (asked which part, and "Use all of it" runs it
  as before). The 2,500 km² threshold is a first cut. Dropping untraced flags removes flags the analyst would have
  raised from regional knowledge (the Shetland seabird case): they show as gap lines instead.
- **Tests:** `test/runreply.test.mjs` (new, 11), place tests for holds and `notASite`, ntrrun tests for ids, not raised
  and rerun links; browser checks: the study's reply is code's with no conversation call after it, the card's yes
  runs the held screen with no model call and the request intact, a lake gets "which part" and "Use all of it", the
  re-run reply says what changed. Scripted models cite ids through `scripts/scripted-refs.mjs`.

## 25 Nov 2026 (overnight): the developable area, an area budget with no model call (Rob asked)
- **What:** the developable area skill (0.1-draft) is ready: gross area, each deduction in hectares and share with
  its reason and source, the net developable area, soft constraints inside it, and what wasn't checked. Card, map,
  report and share link. Contract: `claude/skill-contracts.md` §2.
- **The tool:** `js/areabudget.js` `areaBudget(site, deductions)`. Features are clipped to the site's neighbourhood
  (a box, to narrow only), buffered with turf, then overlaid and measured in the site-centred Lambert azimuthal
  equal-area projection (`siterole.js` `laea`, plus a new inverse). Hard, then keep-clear, then avoided-by-default are
  taken off in order, each counted once against the first; soft constraints are measured on what's left and not taken
  off. Shapes come back as WGS84. Added `difference` to the vendored turf bundle (same package, one more export).
- **Rules in the skill:** the deductions, buffers per asset type (solar, BESS, onshore wind, warehouse, general) and
  reasons are a JSON block in `skills/developable-area/SKILL.md`; `js/developable.js` reads it and applies the
  person's own buffers, leave-outs and "count as soft". A test keeps the analyst's rule ids in `run_study` in step.
- **No model in the run.** The rules are written down and the geometry is code, so a model call would only add cost
  and a chance of error. The conversation agent picks the asset type and the person's changes, then writes two or
  three sentences from the headline (names and numbers only).
- **Each check looks only as far as its largest buffer** for the budget (homes 50 m for solar, not a screen's 500 m),
  always at local scale. New `used_by` field: checks for named skills only. Three new OpenStreetMap checks for the
  budget only (buildings, open water, watercourses); catalogue version 7, 62 checks.
- **OpenStreetMap:** each kind now asks Overpass only to its own reach (one query, a box per kind), so buildings on a
  site don't fetch a town; line and residential pieces folded into one row keep their other pieces' shapes (`parts`)
  for the budget. Counts are unchanged.
- **Defaults to look at (Rob):** homes solar 50 m, BESS 100 m, wind 500 m; listed buildings 50/50/250 m; power lines
  30 m; pipelines 10 m; watercourses 8 m (the EA permit distance, applied to all streams); roads and rail 15 m from the
  centre line; ancient woodland 15 m (standing advice). Flood Zone 3 is avoided by default; Flood Zone 2, surface water,
  BMV farmland (with unsplit grade 3 apart) and peat are soft. Slope is always "not checked".
- **Approximations that can change an answer (asked about in the handover, not parked):** OpenStreetMap relations
  (large lakes, some residential areas) come only as a centre point, so their area isn't counted (the card says how
  many); roads and rail are main roads only; buildings depend on OpenStreetMap's completeness; if Overpass hits its
  4,000-element cap the budget isn't told.
- **Tests:** `test/areabudget.test.mjs` (12: true areas, overlaps once, soft not taken off, not checked kept apart,
  holes and multipolygons, a 120 km designation in under 2 s); two ntrrun tests (an end-to-end budget near York with
  faked atlas and Overpass, the person's changes, a point and a search area refused); osmchecks per-kind boxes and
  parts. New browser check `scripts/browser-budget.mjs` (32 checks, desktop and phone, card, map, report);
  `browser-choice` updated (no "soon" chips left). `npm test`, and browser-budget, -study, -choice, -outofdate,
  -run-card and -ux pass. Not seen live.

## 25 Nov 2026: Tobler's own copy of OpenStreetMap (Rob: "a more reliable solution")
- **Why:** the public Overpass servers are volunteer-run and often busy; on Barnston (25 Nov) all three timed out and
  every OpenStreetMap deduction in the area budget was "not checked". Our own 15 s overall limit made it worse
  (the servers got 15, 11 and 7 s; the eval fetch log has good answers at 50–60 s).
- **What:** a weekly GitHub Action (`.github/workflows/osm-extracts.yml`) downloads each market's Geofabrik extracts
  (counties for England, then Scotland, Wales, and Ireland with Northern Ireland, which only comes that way), keeps
  only the kinds in `catalogue/osm-snapshot.json`, and writes one file per extract per group (transport, utilities,
  water, land use, community, buildings). A manifest per market (`<market>.json`) lists the files, the data date and
  the outline the copy covers; it's uploaded last, so readers never see half a release.
- **Same tags as Overpass:** `catalogue/osm-snapshot.json` mirrors `OSM_KINDS`; `test/osmsnapshot.test.mjs` fails if
  they drift. The copy's answers go through the same `osmAnswers` sorting and measuring.
- **Format (my call):** FlatGeobuf with its packed R-tree for lookups in the page (the reader is 53 KB, vendored;
  DuckDB-WASM would be tens of MB, and isn't vendored yet). GeoParquet 1.1 with a bbox column is written beside it
  from the same data, for DuckDB, QGIS and the atlas. Both sorted along a Hilbert curve.
- **Order:** the copy first, when the whole of every kind's search box is inside the copy's outline (the real
  outline, shrunk by about 1 km when made, so the edge goes to Overpass); otherwise Overpass. If the copy can't be read,
  Overpass, and the record says the copy failed (`copy_failed`). If both fail, "not checked" names both.
- **Provenance:** `meta.via` ("copy" or "overpass"), `data_as_of` and `release`; the dataset title says
  "Tobler's copy, data as of …"; the run record's checked line carries `via` and `data_as_of`.
- **Better than Overpass in one way:** areas mapped as multipolygon relations (big lakes, some residential land,
  some buildings) are whole polygons, not centre points. Building and water relations are a deliberate superset of
  the Overpass selectors (which ask for ways only).
- **Off until hosted:** `CONFIG.osmSnapshotBase` is empty, so nothing changes for visitors until Rob creates the R2
  bucket and the workflow's variable `OSM_R2_BUCKET` is set. Without it the workflow only builds and commits a size
  report (`data/osm-extracts/`).
- **Licence:** a derived database of OpenStreetMap, ODbL 1.0; the manifest says so, and every feature keeps its
  osm.org link. If the files are public, they're offered under ODbL with attribution.
- **First UK build (25 Nov, branch osm-copy, about 20 min):** 50 extracts (2.62 GB of Geofabrik downloads, 1.14 GB
  after tags-filter), 23.5 million features, 7.6 GB of FlatGeobuf and 3.1 GB of GeoParquet. Buildings are 21.3
  million of the features and 86% of the bytes. Data as of 24 Nov 21:21 UTC. 12 shapes skipped as broken. The
  manifest was 580 kB with a 200 m outline tolerance; now 1 km (Geofabrik's outlines run out to sea).
- **US:** Geofabrik lists both regional bundles and states under the US; the bundles are skipped
  (`markets.us.skip`), so 54 extracts, 12.2 GB, the same as its single US file.

## 25 Nov 2026 (midday): the OpenStreetMap copy goes live on R2
- **Merged:** `osm-copy` fast-forwarded into main (a383c84) after `npm test` and six browser checks passed.
- **Bucket:** `atlas-data`, public at `https://data.asktobler.com/osm/`. The repo variable first said `tobler-data`;
  the token probe caught it in a minute (Rob changed it).
- **Uploads over 300 MiB:** wrangler's `r2 object put` stops at 300 MiB and the biggest buildings files are larger. The
  build now uploads through R2's S3 API with the AWS CLI (multipart), with credentials derived from the existing token
  (Cloudflare: Access Key ID = the token's id, secret = SHA-256 of its value; `scripts/osm-extract/r2-s3-env.sh`).
  No new secret. The plan job's probe tries both routes.
- **Geofabrik refused downloads** (HTTP 000, connection refused, even after 2 minutes of retries) for a third of the
  extracts on the second and third full UK runs of the day; probably a per-address limit. Downloads now retry with
  pauses and report the HTTP code.
- **A release stays whole (my call):** `publish.py --previous` carries an extract this run couldn't build from the live
  manifest (its files and data date) if that release is under 14 days old; the manifest lists `carried`. Each region
  keeps its own `data_as_of`. Without this, one refused download would drop a county from the copy and the outline
  (honest, but needlessly worse). "publish-only stats-from <run>" rebuilt today's manifest from the first run's stats.
- **Live now:** 49 of 50 UK extracts, data as of 24 Nov 21:21 UTC. West Yorkshire is missing (never built today);
  the outline leaves it out, so sites there go to Overpass until next week's build.
- **Overpass, two speeds (`OVERPASS_SPEEDS` in `js/gazetteer.js`):** quick (conversation lookups) unchanged at 15 s with
  the 2-minute down latch. Patient (sealed study runs: developable area, desk study) waits up to 55 s, isn't stopped
  by the latch (a real attempt), and retries once after 5 s if every server failed fast; its query asks the server for
  50 s. The alternative was one longer limit for everything, which would have made conversation lookups hang when
  the servers are down. A constraints screen keeps quick for now: it has many other sources running beside it.
- **Staggered start fixed:** the next server is asked at once when every earlier one has already failed; the stagger
  only protects a server that's still working. (The study browser check caught the old behaviour: 14 failures.)
- **The run says when it waits on Overpass:** "Asking OpenStreetMap's public servers (when they're busy this can take
  up to a minute)".
- **Place search through the copy:** `find_features_near` asks the copy first for the eight feature types it holds with
  the same tags (substation, main road, railway, pipeline, power line, airport, residential area, river). Candidates
  carry their real shape and edge distance, so no outline fetch is needed. Residential areas, airports and substations
  mapped as relations come whole (a superset of the Overpass selector). Solar farms, mines, ports, schools (the place
  search includes universities), hospitals (it includes doctors) and the rest still go to Overpass. At most 5,000
  features per lookup, with a note if cut.
- **Tests:** osmsnapshot 17 (new: place search from the copy, name filter, a type it doesn't hold, copy unreadable;
  Overpass latch, patient retry, stagger skip, server limits). New browser check `browser-osmcopy` (13): with the
  base set, a developable area inside the copy reads only from data.asktobler.com by range requests, never Overpass,
  and its record says "Tobler's copy, data as of 2026-11-24"; outside it, one Overpass query.
- **Checked live (`osm-timing` workflow, from a GitHub runner, 12:12 UTC):** `uk.json` 200 with
  `Access-Control-Allow-Origin: https://asktobler.com`; a range request on a `.fgb` 206 with `Content-Range` and the
  exposed headers; the preflight for `Range` 204. Results in `data/osm-extracts/http-check-uk.txt`.
- **Timed (`data/osm-extracts/timing-uk.json`; the checks' own reaches; Overpass the same query):**

  | Site | Lookup | Copy, cold | Copy, warm | Overpass quick (15 s) | Overpass patient (55 s) |
  |---|---|---|---|---|---|
  | Barnston (Wirral), 10 ha by the railway | developable area | 5.3 s, 44 requests, 0.5 MB | 2.7 s | 12 s, answered | failed |
  | Barnston | constraints screen | 3.4 s, 37, 0.9 MB | 2.7 s | failed | failed |
  | London (Barking Riverside) | developable area | 4.9 s, 36, 0.6 MB | 2.1 s | failed | failed |
  | London | constraints screen | 3.7 s, 27, 2.2 MB | 2.3 s | failed | 43 s, answered |
  | Highland (west of Lairg) | developable area | 3.0 s, 23, 0.5 MB | 1.5 s | failed | failed |
  | Highland | constraints screen | 1.5 s, 14, 0.1 MB | 1.2 s | failed | failed |

  The copy answered all six; Overpass two of twelve, with the same counts as the copy both times. Cold includes reading
  the 436 kB manifest (not in the byte counts). Requests are round trips in sequence (header, index, features), so
  time follows latency; a UK browser should be faster than a US runner. Overpass may treat cloud runners worse than a
  home browser, so its failure rate here is an upper bound, but it matches Barnston's live log.
- **Switched on:** `CONFIG.osmSnapshotBase = "https://data.asktobler.com/osm/"`.

## 25 Nov 2026 (evening): Tobler's OpenStreetMap build retired
- **What:** `.github/workflows/osm-extracts.yml` and its request file `.github/osm-extract-request` are removed (Rob),
  before the weekly run on Monday 03:17 UTC could write to `atlas-data` alongside the atlas's builds.
- **State at retirement:** the live `osm/uk.json` is still the one Tobler's workflow published (release 2026-11-25,
  built 12:05 UTC, 49 of 50 extracts, West Yorkshire missing). Refreshes now come only from the atlas.
- **Kept:** the reader (`js/osmsnapshot.js`), the kinds (`catalogue/osm-snapshot.json`), the timing workflow
  (`osm-timing.yml`, read-only against the bucket), and `scripts/osm-extract/` for reference (nothing runs it; the
  atlas has its own copy). The record's title still says "Tobler's copy"; it becomes the atlas's wording once the
  atlas's first release is live.

## 25 Nov 2026 (late): the lab moved to asktobler-lab
- **What (Rob's go, 25 Nov):** the IFC screening agent and its evaluation now live in `pushpingeo/asktobler-lab`
  under `ntr-lab/` (commit `9f21ed4`), self-contained and outside the Astro site build: `lab.html`,
  `lab-results.html`, `tools.html`, `js/agent.js`, `js/tools.js`, `js/rules.js`, `skills/ntr-screening-ifc`,
  `catalogue/catalogue.json`, `eval/runs`, `eval/index.json`, the rules baseline, `scripts/run-eval.mjs`,
  `screen-all.mjs`, `fetch-snapshots.mjs`, `score.py`, the `eval.yml` and `osm-snapshots.yml` workflows (kept there
  for reference, not active) and their request files, `test/agent.test.mjs`, `test/tools.test.mjs`, and
  `docs/lab-writeup.md`. Its tests pass there on their own.
- **Beyond the plan's list (judgement call):** the evaluation's data went too (`data/eval-sites.json`,
  `eval-split.json`, `_fetch-log.txt`, `data/osm`, `data/gbif`, `data/wikidata`), since only the lab read them.
  `data/eval_set.csv` stays (place finding's evaluation uses it); the lab has a copy. `js/claude.js` and
  `js/config.js` were copied, not moved.
- **Product side:** `fetchOverpass` and `OVERPASS_ENDPOINTS` now live in `js/gazetteer.js`; `scripts/probe-overpass.mjs`
  imports them from there. The invariants test's CDN exceptions are empty: no page in the repo loads from a CDN now.
- **Not done:** the lab pages aren't served anywhere yet. Serving them at asktobler.ai would mean putting them under
  the lab site's `public/`, which is Rob's call.

## 25 Nov 2026 (late): the weekly digest can't come out blank, and counts trust faults
- **Why it was blank (confirmed):** the 23 Nov run's Action log shows 8,000 tokens out of 8,000 and no text: the
  model thought until the limit. The reply limit is now 32,000, the prompt asks it to think briefly, and a reply with
  no text writes the digest with the numbers and "the reading failed", then fails the job.
- **Trust checks in code** (`scripts/log-checks.mjs`, plan item 1): long replies after a screen, numbers in a reply
  not found in the session's record, evidence the run marked "not traced", runs naming more than one UK nation's
  bodies, known open publishers not classed open, and screens over 120 s. Counts go to `<date>-checks.json` in
  tobler-logs; the digest shows them beside up to four earlier weeks. Examples stay in the private digest; the public
  Action log shows counts only.
- **Approximations:** a reply number is traced if any number in the session's record rounds to it at the precision
  written (or matches in m/km, ha/km²); a coincidence can pass a wrong number. Numbers from the place summary the
  analyst reads aren't in the log yet, so they show as untraced. "Known open publishers" is a short hand list; one
  layer can differ from its publisher's norm. None of these change an answer Tobler gives: they only steer the digest.
- **On last week's logs:** 7 of 59 replies with numbers had one not in the record (unit conversions done by the
  model, rounded country areas, place-summary numbers), 27 of 220 evidence items not traced, 1 of 18 runs naming two
  nations, 74 of 622 datasets from known open publishers not classed open (mostly the European Environment Agency),
  5 of 18 screens over 120 s.
- The digest's brief now covers all three skills.
- **Later, 25 Nov:** a 32,000 limit wasn't enough either (the model thought through all of it on 37 sessions), so
  the digest call now turns thinking off (`thinking: {type: "between_tools"}`; the API refused "disabled" for this model and named this instead) and the
  limit is back to 16,000. Rob reads the digest on the web, not by email (his call, 25 Nov: lowest upkeep wins). The
  workflow makes `digests/README.md` in tobler-logs the newest digest plus links to the rest, so
  github.com/pushpingeo/tobler-logs/tree/main/digests always opens on it. A failed run still emails him through
  GitHub.
- **Rob's go, 25 Nov:** the Worker now allows `https://asktobler.ai`, so the lab agent at asktobler.ai/ntr-lab/ runs
  through it, under the same per-visitor limits as Tobler.

## 24 Nov 2026 (late night): ask before restoring the last project (Rob)
- **Rob:** "old runs appear to be loaded when the website is loaded". It was the projects-in-the-browser restore,
  but run cards without their conversation read as stray old runs. Rob chose "ask first".
- **Now:** the page opens empty, with one line above the welcome card: "Pick up where you left off? <name>: n sites,
  m screens, last changed …", with Resume and Start new. On a phone the sheet opens so it's seen. Resume restores as
  before; Start new keeps the last project saved and listed under Sites and screens. Any new work before a choice
  counts as Start new, so the old project is never overwritten. Opening a project from the list restores it at once.
- **Tests:** `browser-outofdate`: the offer on reload with nothing restored, Resume brings the screens back, Start new
  stays empty and keeps the project listed. All ten browser checks pass.

## 24 Nov 2026 (late night): England's border strip; the site's own use as a source (Rob's Stanlow log)
- **Rob's log:** a contamination desk study of Stanlow refinery (Ellesmere Port) read only Wales's landfill, mining
  waste and source protection layers, so every source check was "not checked" and the decision fell to insufficient
  evidence. Rob: "a little disappointed".
- **Cause:** England's nation boxes (`catalogue/checks.json` `regions`, copied into each English source's
  `where_any`) left out the border strip west of 2.72°W and south of 53.3°N: the Wirral's south, Chester, Ellesmere
  Port, Shropshire's and Herefordshire's west. Natural England's layers still answered there through their own data
  extent; the contamination layers have none.
- **Fix:** a fifth England box, [-3.25, 51.6, -2.72, 53.3], in the regions and in all 30 copies. It overlaps Wales;
  that's safe, because an English layer answering nothing beside a Welsh source that's held back gives "not checked
  (partly)", never a clear none (`fromSources`). The real fix is nation outlines instead of boxes (small fixes).
- **The site's own use:** the run now says what the site was anchored on, with its type ("Stanlow Refinery, a
  landuse: industrial"), and the desk study skill (0.2-draft) treats an industrial site's own use as a potential source
  on site, even when no contamination layer covers it.
- **Still true after the fix:** England's permitted sites and pollution incidents are downloads only, so an operating
  refinery's own permit isn't read; the EA flood WFS timed out at 15 s for a 2.4 km² site (small fixes: timeouts).
- **Tests:** a checks test (Stanlow, Chester, Hereford and Oswestry ask England's layers; mid-Wales doesn't), which
  fails on the old boxes. All browser checks touched pass.

## 24 Nov 2026 (late night): the contamination desk study (first skill beyond the screen)
- **Rob:** "if you can build a contamination desk study, that would be great". Contract in `claude/skill-contracts.md`.
- **How it runs:** the profile's `skills_offered` entry (ready) names its skill file, its checks grouped as potential
  sources, pathways and receptors, its distances (0.25 / 0.5 / 2 km: local scale), its decision words and what a full
  desk study would add. `runScreening` takes a `study`: it runs only the study's checks, in code as for a screen, then
  asks once for the judgement with **no tools** (`systemForStudy`, `studyMessage`): the data is the checks, all measured
  in code, so the run is quicker, cheaper and repeatable. Alternative considered: let it search the atlas for extra
  local records, as the screen does; left out of v1 so results stay tied to the checks.
- **Output:** each plausible linkage is a finding (F-01…) with `linkage` {source, pathway, receptor, rating}, in the
  screen's JSON shape, so the map, slider, report, share link and download all work unchanged. The decision is the
  study's own (no linkages identified in open records; possible linkages: investigate; likely linkages: investigate
  before purchase or design; insufficient evidence), settled in code: every source check not checked, or none
  covering the place, means insufficient evidence (`settleStudy`).
- **Card and report:** the study's title, the linkage line under each finding, checks grouped by the study's groups
  (`checksView` reads `run.study.groups`), "what a full desk study would add" with the gaps, no re-assess button.
  The report's Method line says it's LCRM-shaped and open records only. The screen's Method line now names neutral
  topics, not IFC themes (missed in 3a).
- **Asking for it:** the study's chip is ready and fills the input; the analyst's new `run_study` tool (generic, so the
  next study needs no new tool) holds a place found from words this turn, as `screen_site` does, and refuses offshore.
- **Skill:** `skills/contamination-desk-study` 0.1-draft.
- **Tests:** an ntrrun test (only the study's checks, local scale, one call with no tools, a traced linkage, the
  groups, the settled decision); `scripts/browser-study.mjs` (new: chip, run, card, report, desktop and phone).
  All ten browser checks pass. Not run with the live model; no evaluation yet (example sites with published Phase 1
  reports are the plan).

## 24 Nov 2026 (night): a rejected proposal stays the analyst's; skills offered, not chosen (Rob's Perth log)
- **Rob's log (Shell House, Perth):** "site a sub station on that parcel", then "Not quite", "a rectangle not a
  triangle", then "Use this area". Two problems: the rejected outline stayed beside its replacement, and a screen ran
  though the person never asked for one.
- **Rejected proposals:** a place the analyst built from words is still its own while proposed *or* after the person
  said "Not quite" (status "revising"). Before, both `replaces` and `remove_place` refused it as the person's.
- **Skills offered, not chosen:** `screen_site` runs only when one of the person's messages asks for a screen or a
  judgement (screen, constraints, risks, issues, sensitivities, assess, due diligence, E&S, red flags; the screen
  chip and asset picks all say "screen"). Otherwise it returns `not_yet` and the analyst calls the new `offer_skills`
  tool, which shows the profile's skills as buttons; a ready one sends its request as the person's next message, a
  "soon" one explains. Judgement call: a word list is crude, but it fails safe (an unmatched request gets the buttons,
  one tap), and a tool result asking the model to ask wasn't enough before (Livingston).
- **Skill:** place-finding 4.16: saying what's planned isn't asking for a screen.
- **Tests:** place tests (rejected proposal replaced and removed; accepted one still refused; screen held until asked,
  then run for the chip, a pick and plain words). `browser-choice`: the skills as buttons, the screen button sends a
  screen request. All nine browser checks pass. Not tested with the live model.

## 24 Nov 2026 (night): skill contracts and the skill chips (plan item 3b)
- **Contracts:** `claude/skill-contracts.md` in the project. The contamination desk study (LCRM in the UK, an
  ASTM-style records review in the US; sources, pathways, receptors; no new tool) and developable area (an area budget;
  one new deterministic tool, `area_budget`; slope not checked yet). Neither needs a new noun; frameworks barely touch
  either, so step 3c stays small.
- **Chips (Rob: "start seeing some skills as chips"):** the profile's `skills_offered` lists the skills. The screen
  runs; the two contracted skills show as dashed chips with a visible "soon" tag. A tap says in one line what the skill
  will do and that it isn't built yet, with no model call. Developable area is hidden for points (`roles`). Hiding the
  contamination chip at sea waits until the skill is built (it needs the async onshore test).
- **Tests:** `browser-choice` (chips shown, a soon chip explains with no model call, hidden for a point). Phone
  screenshot looked at: the row scrolls sideways. This brings back "soon" chips, which Rob removed on 18 Nov for a quieter composer; they show only once there is a place, as before.

## 24 Nov 2026 (night): the neutral topics on flags, the map and the report (plan item 3a)
- **What:** the six IFC-based themes are gone from code. Flags, map features, the legend, popups and the report use
  the thirteen topics in `catalogue/checks.json`; `js/findings.js` holds their colours and short names, and a test
  keeps its names in step with the catalogue.
- **Colours (judgement call):** a map puts every colour beside every other, and the dataviz validator passes no set
  of more than three hues on all pairs. So the topics share six colours, today's five hues plus grey, and the legend,
  labels and tap details carry the name: green biodiversity and landscape; blue water; ochre ground, land use,
  hazards, air; magenta heritage; violet community and health, Indigenous Peoples; grey material assets, topography,
  context. Orange was tried for ground and dropped: against green it was worse for red-green colour blindness (CVD
  ΔE 3.2) than anything on today's map. Worst pair is unchanged (blue and violet, CVD 4.5).
- **Old records keep working:** a feature's or flag's `theme` field now holds a topic id; the field name stays so old
  share links and saved projects read. `topicOf` reads the six old themes and PS codes as topics (land → land use,
  community → community and health, PS4–PS8). Old IFC "community" pipelines therefore read as community and health.
- **Moved topic:** vessel traffic and fishing now sit under material assets (other users of the sea), not community or
  land and livelihoods. Rivers sit under water.
- **Skill:** ntr-screening 3.10-draft tags flags and fetches with a topic id; its evidence sections stay by PS theme
  until the skill split (item 5). Tool enums list the topic ids.
- **Lost for now:** the "(PS4)" codes on flags and in the report. IFC comes back as a framework choice in 3c.
- **Tests:** topic names match the catalogue; old themes and PS codes read as topics with the right colours; at most
  six colours; flags read a topic. All browser checks pass (the run-card check now expects the old record's pipeline
  as community and health).

## 24 Nov 2026 (night): a place found from words is shown before it's screened
- **Rob:** "screen a warehouse location in Livingston" found Livingston and went straight into the screen. It should
  stop and ask whether the place is right first.
- **In code** (`screen_site` in `js/placetools.js`): a place `make_place` built from words in the current turn, still
  a proposal, isn't screened. The tool returns `not_yet` and tells the analyst to show the place (anchor, size,
  confidence, search area or not), ask, keep what was asked for and screen once the person confirms. The page calls
  `tools.newTurn()` for each message, so a typed "yes", the card's "Use this area" or an asset-type pick all go ahead.
  A code guard rather than only a prompt line, because the make_place result already said "ask the person" and Haiku
  went past it when the request also asked for a screen.
- **Exempt:** typed or transformed coordinates, drawn shapes and site files: they're the person's own definition.
  (Judgement call: an authoritative match, e.g. a published red line found by name, is still asked about.)
- **Skill:** place-finding 4.15, step 5 says the same, so the method holds outside this page.
- **Tests:** `places.test.mjs` (held, then screened next turn, accepted, typed coordinates, drawn);
  `browser-choice.mjs` (the Livingston message: no run card, `not_yet` to the analyst, "Not screened yet" in the
  working-out). Both fail on the old code.

## 24 Nov 2026 (late evening): Rob's licence calls: Crown Estate, contamination, radon, lidar and bathymetry
- **Rob:** The Crown Estate's wind licence is fine; contamination on by default (the atlas checked the EA licence);
  radon OK; lidar where it exists, and bathymetry.
- **Crown Estate:** The Crown Estate's records now say "Open Data Licence (GIS) v1.1 (accepted for use, Rob)". More
  agreements from both Crown Estates: ScotWind offers and INTOG areas, Round 5 project development areas (wind
  leases); The Crown Estate's wind cable agreements and Crown Estate Scotland's cables (cables); a new check, subsea
  pipelines and pipeline agreements (Crown Estate Scotland, The Crown Estate's gas storage pipelines; NSTA pending).
- **Contamination, on by default** (catalogue version 6; the reply in `claude/contamination-tobler-reply.md`):
  landfill (EA historic and authorised, under the EA Conditional Licence as accepted: names and dates only), closed
  mining waste (EA, NRW), council records (Derby, Lambeth, Sheffield, Clackmannanshire: the check applies only inside
  those councils), Northern Ireland's past land use, permitted sites (SEPA, filtered to industrial, waste and
  radioactive), water pollution incidents (DAERA), and the US EPA layers (Superfund, other cleanup and hazardous waste
  sites, toxic release and major air sources, major water discharges). None is a must-check.
- **Natural Resources Wales held back:** NRW says it doesn't grant re-use of its full landfill and permit data, so
  Wales shows "not checked" for those, with the reason, until Rob decides. (Its closed mining waste is OGL and used.)
- **Partial sources** (`partial` on a source; the atlas's completeness "partial"): their silence never reads as a clear
  none. Only partial records answering nothing: "none found … in the records read (…); the records are partial, so
  this isn't a clear answer". Beside a complete source: "none found … (partial records: …)".
- **Caveat** (`caveat` on a check): "An early screen of open records, not a contaminated land report. If anything here
  matters, the next step is a full environmental search." Shown once in the Checks section on the card and in the
  report whenever a check carrying it ran.
- **Radon:** a classes check on the site (UKHSA 1 km grid, classes 1 to 6 by share of homes at the Action Level).
- **Elevation:** sources now carry `where` and `serves` (land or sea). Order: England's 1 m lidar DTM (EA image
  service, ODN), USGS 3DEP (NAVD 88), EMODnet bathymetry at sea (the EEA's image service, ~230 m, elevations; datum
  not stated, EMODnet's DTM is to LAT), then NOAA's mosaic. A lidar gap falls through and the record lists the finer
  sources tried. Cell size is read in metres where the service reports metres. `get_elevation` tries land sources,
  then sea sources when the place reads as all seabed. **Not yet:** Scotland's lidar (WMS and cloud GeoTIFFs only),
  Australia's 5 m DEM (a map service, not an image service), AHN (WCS); each needs another reader.
- **Tested:** `npm test` (new tests: partial sources and the caveat; source choice by place and setting, lidar gap
  fall-through, cell size in metres; the run test now finds every topic checked on an English site, permitted sites
  honestly not checked in England); browser checks all pass (run card 163, out of date 46 with the caveat shown once on
  an onshore card, search area 46, site files 44, ux 26, epsg 20, coords 18, cards 14, choice 8). **Not tested live:**
  any new layer or elevation service from the page (CORS on the EA, USGS and EEA image services is unknown; a refusal
  falls through to NOAA and is listed as tried).

## 24 Nov 2026 (night): the coverage drive, first batch (Rob: "fill the gaps… as complete as possible")
- **Audit:** `claude/coverage-audit-2026-11-24.md` in the project: the twelve topics by market, what the atlas
  already holds (searched in its crawl results), what's waiting on Rob, and what to ask the atlas for.
- **OpenStreetMap as a check source** (`js/osmchecks.js`): one Overpass query per run for every OpenStreetMap kind
  any applying check asks for (through the gazetteer's servers and fallbacks), each feature measured from the site's
  edge and handed back in the same shape as an atlas layer's answer, so counting, bands, lists and the map are
  unchanged. Roads, railways, power lines and homes come in pieces: one row per name, at its nearest piece. Never a
  must-check (completeness varies; the source title says so; a test enforces it). Licence ODbL 1.0, already used by
  the gazetteer. When Overpass doesn't answer, every OpenStreetMap check is "not checked", with the reason.
- **New checks (catalogue version 5, 47 checks):**
  - material assets, everywhere on land (OpenStreetMap): power lines, substations, pipelines, main roads, railways,
    aerodromes (also on the coast), existing wind turbines (also at sea);
  - community and health (OpenStreetMap): nearest homes, schools and nurseries, hospitals, clinics and care homes;
  - hazards: coal development high risk area (GB, OGL; Northern Ireland pending), active faults (GEM, CC BY 4.0, world);
  - water: groundwater source protection zones by zone (England, Wales; Scotland and NI pending);
  - material assets at sea: offshore installations and offshore wind farms (EMODnet, Europe), wind leases (Crown
    Estate Scotland, OGL; The Crown Estate for England, Wales and NI, licence written as "check its terms before
    commercial use" until Rob decides), subsea telecom cables (UK; UK power cables pending);
  - Indigenous territories (Native Land Digital, CC0, indicative): only in the Americas, Australia and New Zealand,
    where it has coverage, so it never answers "none" for land it doesn't map.
- **Reach values** are first cuts with their reasons in `reach_why`, to tune on the example sites (plan item 6).
- **Only air and climate** now has no check on a UK site. The plan's Dogger Bank must-checks (item 1c) are now
  checks, but not yet must: `must` is per check, not per asset type, so making them must for offshore wind needs a
  per-asset rule; Rob's call with item 3.
- **Waiting on Rob** (in the audit): contamination (landfill under the EA Conditional Licence, and the rest), radon
  (licence not settled), coal low risk area (licence not specified), The Crown Estate's licence, elevation sources.
- **Atlas requests** (`docs/atlas-requests.md`, 24 Nov evening): UK transmission lines, NSTA pipelines, UK power
  cables, BGS hazards as features, NCERM, AQMAs, peat, elevation services, and national packs for the US, the
  Netherlands and Australia.
- **Tested:** `npm test` (new `test/osmchecks.test.mjs`; the catalogue test checks OpenStreetMap sources are known
  kinds and never must; the run test checks the new checks run on an English site and that only air and climate has
  no check); browser checks all pass (run card 163, out of date 44, search area 46, site files 44, ux 26, cards 14).
  **Not tested:** any of the new layers live (the build workspace can't reach the atlas or Overpass): the field names
  for the curated records come from the atlas's own record notes, and the EMODnet layers' name fields are unknown (the
  data tool's usual name guess applies). Rob's next live screen is the first real test.

## 24 Nov 2026 (evening): sites and screens, and projects kept in the browser (plan item 8, first steps; Rob)
- **Rob:** managing runs should feel like the folders of a desktop GIS project, but discreet and intuitive.
- **Sites and screens** (`js/sitetree.js`): a closed strip under the header ("Sites and screens · 1 site · 2 screens"),
  shown once there's a place. Open, it's a short tree: each site with its size, and under it its screens, newest
  first, each with id, time and state (flags and decision; "Out of date: site edited" or "Replaced by R2" first,
  dimmed). The one on the map is marked. A site row flies to it and lights its card; a screen row puts it on the map
  and scrolls to its card. A suggestion the person hasn't taken up isn't listed unless it's been screened. A deleted
  site's screens stay listed under "<name> (removed)".
- **Projects kept in this browser** (`js/projectstore.js`, IndexedDB): places (with their ids, so runs still point
  at them) and run records, saved a moment after any change. On reload they come back: places redrawn, run cards
  rebuilt from their records, out-of-date states worked out again, the map on the newest screen, and a note
  ("Picked up where you left off: 1 site and 2 screens, kept in this browser."). The conversation text isn't kept;
  the analyst carries on from the project summary as it always does. Run numbering carries on after the restored
  runs (`createScreening().restore`), so ids never repeat. "Start a new project" keeps the current one; the strip
  lists earlier projects to open again. Nothing leaves the browser (invariant 7).
- **Not built yet (asked first, as it deletes):** deleting a saved project. **Not yet:** the consultant's
  overrides in the project (reach, checks on or off, framework), a name the person gives the project (it's named
  after its first site), and a setting to not keep projects on a shared computer.
- **Tested:** `npm test` (new `test/sitetree.test.mjs`); `browser-outofdate` 44/44 on desktop and phone, with new
  checks for the tree (run under its site, replaced marked, picking a run), a reload bringing the project back, a
  new project starting empty, and reopening the earlier one; all other browser checks pass. **Not tested:** a real
  browser over days (storage limits, a private window, where IndexedDB may be refused: the page then just doesn't
  keep the project).

## 24 Nov 2026 (afternoon): a run on a detailed red line froze the page; the feature lists (Rob's Mallard Pass screen)
- **What happened:** Rob screened the Mallard Pass solar DCO boundary (EN010127: 4 parts, 28 holes, 4,688
  vertices). The run took over 1,000 s with "page unresponsive" warnings. Cause: every fetched feature was measured
  against the site with `geometryDistanceKm`, up to 400 sampled vertices each way, each against every site edge, with
  the site's outline rebuilt for every vertex. About 90 ms a small polygon and 4.3 s a large zone (an Impact Risk
  Zone) on that site, on the main thread, for thousands of features.
- **Now:** `js/nearness.js`. The site is prepared once (projected with the existing local equal-area projection,
  `laea` in `js/siterole.js`; its edges in a bounding-box tree); each feature is tested for crossing, containment
  (even-odd, so a feature in a hole is outside) and then its nearest pair, which is measured with turf (geodesic), so
  invariant 2 holds. `geometryDistanceKm` uses it and keeps the old measure for shapes it can't take (wider than
  60° by 30°, or across the antimeridian). On the Mallard Pass boundary: polygons 2 ms (was 82), lines 1 ms (was 66),
  points 0.2 ms (was 2.2), a large zone 2 km off 27 ms (was 4,317). Agrees with an exhaustive geodesic measure to
  0.03%; never more than 0.1% above the old measure (which overstated by up to 94 m, from sampling); the same
  on-site/off-site calls on 600 random shapes.
- **Also:** country lookups for the place card use the same test (`js/reference.js`; `countrySplit` no longer runs
  the intersect twice): `describe` 690 ms → 117 ms on that site. The drop's longest main-thread freeze in a browser
  went from 0.8 s to 0.16 s.
- **Found on the way:** `edgeDistanceKm` (point to feature) failed on any polygon with holes (turf gives it as a
  MultiLineString), so such features went unmeasured. Fixed: every ring is measured.
- **Not done:** moving the measuring to a Web Worker. With the new measure a whole run's measuring should be seconds;
  revisit if a live run still stalls. `coverageIn` (share of a site a class polygon covers, turf intersect) is still
  ~30 ms a feature on that site; it runs only for class layers' on-site features.
- **Lists (Rob):** rows lead with the distance in bold; a list from one layer names it once above the rows ("From …"),
  a mixed list names the layer on each row without the publisher in brackets (the popup keeps it); a name the same
  as the layer isn't repeated; same-name features from one layer are one row ("2 parts", at the nearest part).
- **"Show these on the map" (Rob: didn't seem to work):** it did run, but the set was already on the map, the zoom
  didn't change and the highlight was a faint line under the findings' own. Now it picks out the set and fades every
  other finding until "Show all findings", the list closing, Clear, or another run; the fit leaves out wide areas the
  site lies within.
- **GeoJSON coordinates (Rob):** a GeoJSON with longitude and latitude and no `crs` is WGS 84 by its standard (RFC
  7946): no longer called assumed or told to add a .prj. Old-style GeoJSON in grid numbers is still a guess; its fix
  is to re-save as WGS 84 GeoJSON.
- **Tested:** `npm test` (new `test/nearness.test.mjs`: holes, parts, touching, containment, exhaustive comparison;
  fileimport test for the GeoJSON wording, which fails on the old code); all browser checks pass (run card 163 with
  new checks for the list layout and the fade, site files 44, search area 46, out of date 28, ux 26, epsg 20,
  coords 18, cards 14, choice 8); Rob's file dropped in a headless browser, timed before and after. The Mallard Pass
  file is not in the repo (licence not checked); the tests use a synthetic site with holes. **Not tested:** a full
  live screen on asktobler.com (services can't be reached from the build workspace); the phone with a real file.

## 24 Nov 2026: checks against the UK atlas records, first push (Rob's answers on the review)
- **The review** (24 Nov, in the project): the atlas's 69 fixed UK records (24 statutory sites of 22 Nov, 45 in the UK
  pack of 23 Nov) fit the checks with five changes: several sources per check, coverage by reach, reading one field,
  answers by class, and the SSSI Impact Risk Zones decoded. Two pushes: this one (the first two, and the statutory
  sites), then the pack.
- **Rob's answers:** the 13 must-checks as proposed (SAC, SPA, Ramsar, SSSI, marine protected areas; scheduled
  monuments, listed buildings, World Heritage Sites; National Parks, National Landscapes/NSAs; flood zones on land),
  all UK only. **Hutton's LCA is in:** Rob read the James Hutton Institute Open Data Licence and says it puts no limits on
  public use. Its licence text is quoted on the check (it classes as "stated", not OGL). Two pushes.
- **Built (checks version 2):** every source that covers what a check's reach can touch is used and the results merged.
  A site near Berwick reads both England's and Scotland's layers; Dogger Bank reads JNCC's offshore layer and the EU's.
  Duplicates are counted once, by site code or by the same name within half a kilometre (WDPA has no code). JNCC's
  offshore layer is filtered by designation (`SITE_STATU`: SACs for the SAC check, MCZ/NCMPA/HPMA/MPA for the marine one)
  and fetched once for all three checks. New checks: Ramsar (must) and ancient woodland (Northern Ireland: no layer,
  "not checked"). SSSI/ASSI now answer "nationally designated sites" in the UK; CDDA stays for the rest of Europe.
  `get_data` takes `fields` and `name_field` from the run (not in the analyst's tool schema).
- **Judgement calls (mine):**
  - **Partly checked:** found if any source found something (with a note naming the one that didn't answer); if one
    source failed and the rest found nothing, the check is **not checked** ("NatureScot didn't answer (none in the
    others)"), because none found in part of the area isn't none found.
  - **WDPA is supplementary** beside the UK's own marine layers: switched off (the default), it doesn't stop a "none
    found" in UK waters. Where it's the only source (French waters), it's "not checked: licence" as before.
  - **JNCC's offshore layer only at sea** (a source-level `setting`), so onshore UK screens don't query it.
  - **Evidence keeps each source's copy** of a site (provenance), so the map can show the same SAC from NatureScot and
    from JNCC; the check counts it once. Noted in the plan's small fixes.
  - **Ids and fields** are from the atlas's `docs/mcp-tools.md` and `vocab/seeds/uk-protected.yaml` (read 24 Nov);
    licences are OGL v3.0 as the atlas recorded them.
- **Tested:** `npm test` (checks 9, including several sources, filters, de-duplication, partly checked, supplementary,
  Berwick, Belfast, Linlithgow, Calais and Dogger Bank selection; run 35 with a faked NatureScot and JNCC SAC counted
  once); browser checks desktop and phone: run-card 147 (a SAC found from JNCC, an SPA layer down shown as partly
  checked, one check of each state), search-area 34, out-of-date 28, ux 26, choice 8, coords 18, epsg 20, cards 14,
  site files 44. Card screenshots looked at.
- **Not tested:** the live atlas answering for the 24 UK records from the page (mcp-check covers them nightly on the
  atlas side); a live screen.

## 24 Nov 2026: the UK pack as checks (second push)
- **Built (checks version 3, 28 checks):** heritage (scheduled monuments, listed buildings, World Heritage Sites,
  parks and gardens, battlefields), landscape (National Parks, National Landscapes/NSAs/NI AONBs, Wild Land Areas,
  local and regional designations), water (flood zones from rivers and sea, surface water), land use (farmland grade:
  England's post-1988 survey and provisional map, Wales's predictive map, Hutton's LCA for Scotland), ground and soil
  (Carbon and Peatland, non-commercial so off by default), and the SSSI Impact Risk Zones. Ids and fields from the
  atlas's `docs/mcp-tools.md` and `vocab/seeds/uk-pack.yaml`; class values read live from the services the workspace
  can reach (Historic England, DfC, NatureScot, Natural England), the rest from the contract.
- **A new answer, `classes`:** which classes are on the site, with the share they cover (equal-area overlay,
  `js/siterole.js` `coverageIn`), and the nearest of each within reach. A polygon covering under 0.5% of the site (it
  only touches the edge) is "at the edge", not on the site. The check measures; the analyst judges what's best and most
  versatile land or what a flood zone means for this project.
- **The IRZ:** an `inside` check whose zones are read for the development: the 13-digit code from `IRZURL`, decoded
  with Natural England's own wording (`catalogue/sssi_irz_codes.json`, copied from the atlas, OGL). The profile says
  which categories fit each asset type (`irz_categories` in `catalogue/industries/energy.json`: wind and solar for
  renewables, minerals/oil/gas for extraction, infrastructure for grid and transport, combustion and air pollution
  for thermal, rural non-residential and residential for a general screen); "all consultations" is always read.
- **Rob's point: duplicates by feature extent.** Two features from different layers are one site when their own
  geometry boxes overlap almost completely (intersection over union 0.9 or more), or, for points, lie within about
  50 m. Beside the site code and the same name within 0.5 km. Only across layers: one layer's separate parts of a site
  have different extents.
- **Judgement calls (mine):**
  - **Dense and class layers fetch only to their own reach** (listed buildings, flood, farmland, peat, the IRZ and
    MARPOL): to the wider band they'd return thousands of features, and a layer gives 100 at most, so the count
    would be wrong. The other layers still fetch to the wider band for the slider.
  - **Heritage and landscape at sea** only when the coast is within the check's own reach (seascape for offshore wind).
  - **Nation outlines as boxes** (`regions` in `checks.json`): a nation's layers cover the whole nation (none there
    means none found, not "no source"), and England-only checks and gaps (the IRZ; England's missing surface water and
    peat maps) use England's boxes, drawn round Wales and Scotland. Kintyre is south of England's northern edge but
    gets no IRZ line. A site right on a border may count as both: a few kilometres of error. Natural Earth's map units
    (public domain, same source as the countries) would do it exactly; a new reference file, so for Rob to say.
  - **Licence wording:** "non-commercial licence: off unless switched on in Settings", not the tool's WDPA example.
  - **Gaps the atlas confirmed** show as not checked with the reason: Dark Sky Parks aren't a check yet (no national
    layer); Scotland's Local Landscape Areas, England's local designations, Cadw battlefields, NI flood, farmland, peat
    and ancient woodland, England's surface water and England's and Wales's peat maps.
- **Tested:** `npm test` (checks 13: extent duplicates, classes and edge slivers, the IRZ decoding, where each check
  applies, Kintyre/Cardiff/Carlisle/London/Scilly for England-only checks, the NI listed filter; run 36: a York solar
  farm with flood, farmland, the IRZ and listed buildings, fetched to their own reach); browser checks desktop and
  phone: run-card 147, search-area 46 (new: flood and farmland by share of a Scottish search area, a National Scenic
  Area, peat off on licence, no IRZ in Scotland, none found rather than no source), out-of-date 28, ux 26, choice 8,
  coords 18, epsg 20, cards 14, site files 44. Card screenshots looked at.
- **Not tested:** the live services (SEPA, Cadw, NRW, HES and the EA's WFS can't be reached from the build
  workspace; the atlas's mcp-ask checked all 45 return features on 23 Nov); the class values I took from the contract
  rather than live (EA `FZ2`/`FZ3`, NRW `Flood Zone 2/3`, Wales `predictive`, Hutton `LCCODE`, HES `CATEGORY`).

## 24 Nov 2026: the same shape, not just a similar box; and a switch (Rob)
- **Rob: the geometry match was too lean.** Two features from different layers now count as one site only when they
  really are the same feature (`sameShape` in `js/siterole.js`): polygons that each cover at least 95% of the other
  (equal-area overlay), lines whose vertices all lie within 20 m of the other line both ways, points within 10 m.
  The near-identical box is only a quick first filter. A diamond in the same box as a square isn't the same site.
- **A switch, on by default** (Settings → Data the analyst may use: "Count the same site once across layers"). Off
  counts each layer's copy, except where the site code or name already says they're the same. The run records
  `checks_merge_shapes`, and the report says which way it was.
- **Tested:** `npm test` (checks 13, with the shape rules and the switch on and off); browser checks desktop and
  phone: run-card 151 (new: the switch on by default, switching it off is saved), search-area 46, out-of-date 28,
  ux 26, choice 8, coords 18, epsg 20, cards 14, site files 44. Settings screenshot on a phone looked at.

## 24 Nov 2026: exploring the findings, and three fixes from Rob's Linlithgow screen
- **Undercount fixed:** "15+ scheduled monuments within 5 km" round Linlithgow. Check layers fetched out to the
  run's wider band (20 km) for the slider, and a query returns at most 100 features, so the 100 that came back were
  spread over the whole box. Every check layer now fetches **only to its own reach, up to 500 features** (the atlas's
  limit). The analyst's own searches still go to the wider band.
- **World Heritage Site buffer zones** (HES's layer holds them, though the atlas note says not) are split from the
  sites by name: a new `heritage.whs-buffer` inside check ("the site is inside … Buffer Zone"); the WHS check counts
  the sites only. Passed to the atlas in `docs/atlas-requests.md`.
- **Names tidied, not reworded** (`tidyName` in `js/atlasfeatures.js`): a space after each comma, and names written
  all in capitals put in title case (short joining words lower case, Roman numerals and Mc names kept). Mixed-case
  names keep their capitals. Tracing still works: flag evidence is matched without regard to case.
- **Exploring the findings (Rob):** a check line that found something opens, on a tap, into its features by
  distance from the site (nearest ten, "Show all N", "Show these on the map"), each row with the grade, designation or
  class and the publisher. A row flies the map to the feature (with the site in view) and opens its popup; the popup
  says which checks counted it. The map key's theme names open the same list. No underlines in the text: the whole
  line is the button, with a chevron and a hover shade. On a phone a row lowers the sheet. Each check keeps its
  features (`features` on the check in the run record; the nearest ten travel in a share link). One list open at a
  time. No new queries: everything comes from the run.
- **Tested:** `npm test` (checks 14, run 36: own reach and 500, buffer zones, names, rows with grades); browser checks
  desktop and phone: run-card 159 (new: a check line opens its list and outlines it; a row flies and opens the popup
  with "Counted in"; the sheet lowers on a phone; tapping again closes; the map key opens its list), search-area 46,
  out-of-date 28, ux 26, choice 8, coords 18, epsg 20, cards 14, site files 44. Screenshots looked at.
- **Not tested:** a live Linlithgow screen after the fix (the true counts need the real services).

## 23 Nov 2026 (late): typed grid references go through the EPSG registry (Rob: "move to the registry")
- **Before:** `js/coords.js` converted British National Grid references to WGS84 with a hard-coded OSGB36 Helmert
  shift (about 5 m). That was a known breach of invariant 1.
- **Now:** `js/coords.js` does the projection only (grid to OSGB36 latitude and longitude) and returns the eastings and
  northings. `js/placetools.js` converts each grid reference once, before any tool runs: `fileGeodesy.plan` picks
  the transformation from the registry for where it is (EPSG:1314, 2 m, across Britain) and `js/transform.js`
  applies it. The candidate is named after what was typed ("NT 002 774") and records the transformation.
- **Judgement and failure:** if only grid-file transformations cover it, there's no candidate and `find_place` says a
  decision is needed (coordinate-reference skill). If the registry can't be reached, the built-in shift from
  `js/fileimport.js` (the one remaining known breach) is used, and the candidate says so. The unshifted position is
  never used.
- **The analyst's note** for a typed grid reference now gives the eastings and northings, not a provisional
  latitude and longitude.
- `transform` won't take an already-converted grid candidate as raw numbers, so it can't be shifted twice.
- Tested: `npm test` (coords test now checks the projection against the OS worked example's OSGB36 values; new
  fileimport test for registry, fallback and decision cases); `browser-coords` 18/18 with a grid reference placed
  within 5e-5° of an independent proj4 value; all other browser checks pass. `js/coords.js` is off the known-breach
  list. **Not tested:** the live registry from the real page.

## 23 Nov 2026 (night): invariants, CLAUDE.md and their tests (Rob: "how do you build applications with intent?")
- **Why:** principles written only as prose drift. The site-file table on 23 Nov was a reasonable-looking shortcut
  that bent "one way for geodesy" without asking.
- **What:** `CLAUDE.md` (loaded at the start of every build session) lists nine invariants and when to ask Rob first.
  `test/invariants.test.mjs` (in `npm test`) checks five of them: one way for geodesy, no geometry for the model
  (tool inputs and the summaries it reads), no CDN, files stay in the browser, one model setting. Each check was
  shown to fail when broken on purpose.
- **Known breaches, for Rob to decide** (listed in the test's `KNOWN`, which must shrink when they're fixed):
  `js/coords.js` (typed BNG references use a hard-coded OSGB36 shift, since 20 Nov); `js/fileimport.js` (built-in
  fallback shifts when the registry is down); `lab.html` and `tools.html` (load MapLibre from unpkg; moving to the lab).
- **Registry timing:** not measurable from the build environment. The site-file card now shows the time and number of
  registry lookups for each drop. The live registry lists 9 OSGB36 and 37 ED50 transformations to WGS 84, so a first
  ED50 drop makes about 90 lookups. Options for a local copy are in `claude/epsg-local-copy-proposal.md`.

## 23 Nov 2026 (later): site files choose transformations from the EPSG registry (Rob: "go ahead")
- **Why:** the first version used a small built-in table, so Tobler had two ways of choosing a datum transformation,
  and the file way skipped the coordinate-reference skill's rules. Now files go the same way as typed coordinates.
- **How:** the .prj gives an EPSG code (its own AUTHORITY/ID, a well-known Esri name, or an exact name match in the
  registry). proj4 does the projection only, onto the file's own datum. `transformation_options` (now also callable
  with a position) picks the transformation for where the data is, and `prepareOperation` (shared with `transform`)
  applies it with `js/transform.js`. WGS 84-based CRSs need nothing. Only the EPSG code and record paths go to the
  Worker; the file and its coordinates stay in the browser.
- **The analyst only for judgements:** when the best applicable option is worse than 25 m, only grid files cover the
  site, or the CRS can't be matched to an EPSG code, the layer waits. The page sends "I've dropped <file>" with a note
  telling the analyst to load the coordinate-reference skill and ask one question; the answer is applied with the
  new `set_file_transformation` tool (an EPSG code, or "none", which is flagged). Until then the features show on the
  map with the built-in conversion but can't be used.
- **Fallback:** if the registry can't be reached, the built-in shifts are used and the card says so.
- **Seen in tests:** BNG at Linlithgow gets EPSG:1314 (2 m; OSTN15 is better but needs a grid file). ED50 in the
  North Sea gets EPSG:1311 (1 m) instead of the general 1133 (10 m); at the test block the two differ by 1.8 m, so the
  gain is mostly in the stated accuracy and the record, not a big shift. ETRS89 gets EPSG:1149.
- Tested: `npm test` (7 new fileimport tests, fake registry extended with ED50, ETRS89 and UTM records);
  `browser-sitefile` 44/44 (adds the registry choice on the card and an unmatched datum settled in words); all other
  browser checks pass. **Not tested:** the live registry with real files; the live analyst putting the question.

## 23 Nov 2026: site boundaries from the person's own files (Rob asked to fast-track it)
- **Why:** to test Tobler against EIA sites using the red-line boundaries published with them (it also unblocks the
  "site boundaries" part of the example-site evaluation).
- **What it is (Rob):** a way to define the site, not a data layer. The person picks features from the file; they're
  copied into places (WGS84) and the file is forgotten. Nothing is uploaded or kept: it's read in the browser, and
  the vendored reader (`js/vendor/fileread.js`: shpjs, proj4, fflate; 150 KB) loads only when a file arrives.
- **How files arrive:** dropped anywhere on the page (a folder, loose files together, or a .zip), or picked with the
  new file button in the drawing tray (the way on a phone). A browser can't fetch a .shp's neighbours, so the .dbf
  and .prj must come in the same drop. .shx isn't needed. GeoJSON too, including the old `crs` member for common codes.
- **Coordinates:** from the .prj with proj4. British National Grid and Irish Grid get proj4's 7-parameter shifts
  (BNG checked against Tobler's own OSGB36 maths, under 1 m). ED50 gets EPSG's general shift (1133, about 10 m),
  applied with `js/transform.js`; North Sea work may need a regional one, and the card says so. ETRS89/GRS80 data is
  treated as WGS84. An unrecognised datum is converted with no shift and flagged in amber. No .prj: lon/lat or BNG is
  guessed from the numbers and the guess is said; anything else is refused with a reason. *My call:* this uses a small
  built-in table rather than the live EPSG registry the typed-coordinate tools use, to keep the drop instant and
  offline; revisit if non-UK files need it.
- **Picking:** one polygon is the site at once. Otherwise a card lists the features (by a name-like field) and the map
  shows them; tick or tap to pick. Several picked: "one site in parts" (a multi-part place) or "separate sites".
  Points and lines need a width (1, 30 or 100 m, or typed; 0.5 m to 50 km), buffered in metres on the ground.
  The analyst can also pick in words with `use_file_features`; it sees labels and sizes, never coordinates, and
  asks for a width rather than choosing one.
- **Roles and provenance:** polygons are a footprint (high confidence, like a drawn outline); buffered points and
  lines are an area. `origin.method: "file"` keeps the file name, feature labels, the coordinate conversion, any
  width and any simplification (outlines over 5,000 corners are simplified, with the shift said). Holes are filled,
  as for other places. The run record's "how it was found" and the report carry it.
- Tested: `npm test` (12 new tests in `test/fileimport.test.mjs`, fixtures built by `test/fixtures/import/make.py`);
  new `scripts/browser-sitefile.mjs` 38/38 (desktop and phone: zip, dropped loose files, guessed CRS, parts,
  corridor width, picking in words, an orphan .dbf, nothing uploaded); the other browser checks all pass.
  **Not tested:** dragging a real folder from a file manager (can't be simulated headless); a real phone's file
  picker; a real EIA download; the live Haiku analyst with `use_file_features`.

## 23 Nov 2026: the conceptual model, and what changes (Rob)
A review of the built product against the conceptual model (six nouns: place, data, tool, check, skill, profile,
plus frameworks). Place, data and tool already fit. Checks don't exist yet, the profile sets distances by asset type
rather than by scale, and IFC is wired in as the only framework. Landscape, water, ground and soil, and land use
have no topic at all, though landscape, peat and farmland quality decided most of the UK example cases.
- **Report headings:** UK EIA practice chapter names by default (Ecology, Ornithology, Landscape and Visual,
  Cultural Heritage, Hydrology, Geology and Soils, and so on); IFC Performance Standard titles for global or lender
  work. The person can switch. IFC's text isn't reproduced (its terms of use); the titles are named.
- **Scale bands confirmed,** including global 10–20 km (it closes the gap between 0–10 and 20–50 km). Local 0–50 m,
  50–250 m, 250–500 m, 500 m–2 km; regional 0–2, 2–5, 5–10, 10–20 km; global 0–10, 10–20, 20–50, 50–100 km. The
  asset type extends a check's reach only with a stated reason.
- **Run record `tobler-run/2`:** neutral topics in place of PS codes. Old share links stay readable (PS codes are
  mapped to topics when read).
- **Aviation, radar, telecoms links and existing infrastructure:** one neutral topic (`material-assets`, the EIA
  regulations' word), headed "Aviation and existing infrastructure" in the UK EIA framework, as consultants title it.
- **Order of work:** checks as data; ten neutral topics and frameworks; scale bands in the profile; split the
  screening skill (judgement only); a broadened UK pack; an evaluation on the example sites.
- Nothing built yet.

## 23 Nov 2026 (night): checks as data, first step (plan item 1; design note agreed by Rob)
- **Rob's answers on the design note:** the schema as drafted (`answer`: count by band, value at site or inside;
  `must`); the first-cut reach values as defaults to tune on the example sites; topics with no check shown as one
  summary line that opens into the list; build order as proposed (what exists first, then the Dogger Bank checks,
  then the UK pack).
- **Twelve topics, not eleven (Rob):** a new **topography and bathymetry** topic holds the elevation and water-depth
  value checks (and slope later). Low-lying land moved there from hazards, depth from context. The check measures;
  the analyst judges whether a value is a hazard (flooding) or a constraint (too deep for fixed foundations).
  MARPOL special areas stay under material assets. Indigenous Peoples is its own line at global scale only.
- **Built:** `catalogue/checks.json` (replaces `baseline` in `trusted.json`), `js/checks.js` (selection, bands,
  states, the decision rule's topics, what changed between runs), the run (`js/ntrrun.js`), the card's Checks
  section (open on a desktop, closed on a phone), the report's Checks table, share links, `tobler-run/2`. Old links
  (`tobler-run/1`) open without a Checks section. Skill text: `ntr-screening` 3.9-draft (step 0 only).
- **Judgement calls (mine):**
  - **Scale, until item 3:** read off the distances the run already picks (wider band up to 10 km local, up to 25 km
    regional, beyond that global; a site of 100 km² or more is global). So offshore fields and wind farms (50 km) are
    global, solar and onshore wind (20 km) regional, small general screens local.
  - **Fetch reach:** each check fetches to the larger of its own reach and the run's wider band (so the slider still
    works) but counts only within its own reach. Reaches over 50 km are cut to 50 km, the furthest the tools fetch,
    and the line says so ("within 50 km (of 100 km…)").
  - **UK sources first:** SACs and SPAs in the UK (by country on land, by box at sea) are **not checked: the UK list
    (JNCC) isn't in Tobler's data yet**, rather than "none found" from the EU layer, which hasn't held UK sites since
    2021. That's more honest but adds two lines to every UK screen until the atlas hands back the JNCC ids.
  - **Checks that don't apply aren't listed** (coral reefs outside the tropics, NMFS outside the US, sea checks
    inland, marine mammal areas at local scale). A check that applies but has no source here is listed as not
    checked (e.g. nationally designated sites outside Europe).
  - **Provenance:** the atlas contract has no record-by-id lookup, so each source keeps its record's title,
    publisher and licence as the atlas gave them (`as_of`); the run adds the time it was checked. Licence classes
    are still worked out at run time, so WDPA stays off unless non-commercial data is on.
  - **Elevation on land is always reported** now (it's a check); the long line with the reason still goes to the
    analyst only when it matters (low-lying, upland, high altitude).
  - **Decision rule:** "insufficient evidence" when every must-check for a topic came back not checked (pending and
    no-source count as not checked). Today only biodiversity has must-checks. Re-assessed v1 runs keep the old rule.
- **Tested:** `npm test` (new `test/checks.test.mjs`, 8 tests; run, report and industry tests updated); browser
  checks, desktop and phone: run-card 147 (new: the Checks section, one check of each state, the summary line,
  open/closed by device, pending checks in what still needs checking), search-area 34, out-of-date 28, ux 26,
  choice 8, coords 18, epsg 20, cards 14, site files 44. Phone and desktop screenshots of the card's checks and the
  report looked at.
- **Not tested:** the live analyst with the new lines (try-requests: Dogger Bank and two onshore example sites);
  real atlas answers for the eight layers (faked in tests, as before).

## 22 Nov 2026: out-of-date runs ("energy is done" item 2; Rob chose it as next)
- **What makes a run out of date:** its place's outline no longer matches the one it was screened on (compared to
  about a centimetre, the 7-decimal rounding edits use). Any edit counts: a drag on the map, the card's rotate or
  resize, or the analyst's `edit_place`. Moving it back clears it. Deleting the place marks its runs too, with no re-run.
- **On the card:** a strip under the setup line ("Out of date: the site was edited after this screen (moved 0.6 km
  east). The findings are for the earlier outline.") and "Re-run on the edited site". Flags and decision dimmed.
  No error red: nothing failed.
- **Re-run (my call):** a new run beside the old one (R2 replaces R1), never overwriting, so they can be compared. The
  card's button repeats the request in code with the same asset type, stage, capacity, tip height, focus, extent and
  any distances the person set; default distances are worked out again, since they follow the site's size. No model
  call decides it; it still costs a screen, with the usual progress block, and a one-line result in the conversation.
- **The analyst:** the project summary lists every run and which are out of date or replaced. When the analyst
  screens an edited place itself, the new run is linked to the out-of-date one the same way, and the headline asks it
  to say what changed. `get_run` says when a run was replaced.
- **Report and share link:** carry `out_of_date` and `replaces`; a report made after the edit says so first.
- **Run record:** `inputs`, `replaces {run, why}`, `replaced_by`, `out_of_date {noted_at, change, replaced_by}`.
- Tested: `npm test` (two new ntrrun tests); new `scripts/browser-outofdate.mjs` 28/28 (desktop and phone); other
  browser checks pass (run-card 109, search-area 30, ux 26, choice 8, coords 12, epsg 20). Haiku replay on branch
  `outofdate` (Évora solar → "make the site 2 km²" → "is the screen still right?"): the analyst saw R1 was out of date,
  re-ran (R2 replaces R1, "area 1 → 2 km²") and compared them; asked to screen again, it said R2 was current.
  **Seen:** it re-ran without asking first. **Not tested:** a drag on the real map by hand; a real phone; live.

## 22 Nov 2026: Rob's two live-test bugs (card header, drag shadow)
- **Card header overspill:** the header's `h2` was a flex item with `nowrap` and no `min-width: 0`, so a long name
  couldn't shrink and the ellipsis on `.name` never applied. It now shrinks; the swatch and badge keep their size.
- **Drag shadow:** our banded copy of each place (the `aoi` source) goes through MapLibre's worker on every `setData`
  and lands a frame or more behind Terra Draw. While the pointer is down and a place's geometry changes, that place is
  left out of `aoi`; it is redrawn where it landed when the pointer lifts. Moves from the Adjust buttons redraw at once.
  Shapes still being drawn are mirrored as before (a small fix for later).
- **Tested:** new `scripts/browser-cards.mjs` (desktop mouse, phone touch): 14/14, and 4 fails on the old code;
  `npm test` and all other browser checks pass; the live page checked in the built-in browser after the deploy.
- **Not tested:** a real drag on a real phone.

## 22 Nov 2026 (evening): Environment and Energy, and the small changes Rob agreed
- **The profile is "Environment and Energy"** (label, wording, the analyst's method line, the screen chip "Screen for
  environmental constraints", run card meta "method 3.8-draft"). The skill's method text is unchanged. The id stays
  `energy` (and the file `energy.json`) so stored Settings choices, run records and share links keep working.
- **Settings lists Rob's sectors** as coming soon: Construction, Infrastructure, Property, Mining, Data centres.
  Retail is gone. **About** is Rob's sentence exactly; the run-card browser check tests it word for word.
- **Search areas:** a finding covering 10% or more of the search area is uncapped; under 10% stays low; points and
  lines inside stay medium (they have no share to measure).
- **A site the person defines by size and position is an area**, not a search area. `make_place` takes
  `site_defined: true` from the model; the role is still decided in code, and only for square, circle or rectangle.
  Alternatives were a regex on the words (brittle) or a new `match` value (it also drives place confidence).
- **"Insufficient evidence" only when no biodiversity source was checked at all.** Settled in code after the
  analyst's decision (`settleDecision`, js/industry.js): with a biodiversity source checked it becomes major issue
  (a high-severity flag with medium or high confidence) or progress with targeted investigation; with none checked,
  progress becomes insufficient evidence, and a major issue stays. The card and report say "Set by Tobler's rules".
- **Asked whether a screen still holds,** the analyst answers from get_run and asks before re-running (prompt only:
  a code guard can't tell "yes" from a new request without guessing at words).
- **Outside the profile** (housing, a warehouse): screened at once with `planned`; the caveat travels in the run
  record (`site.outside_profile`), so the card, report and a re-run carry it.
- **Severity is the flag badge;** confidence is a word under the flag, so the risk text keeps its width on a phone.
- **Feedback:** thumbs and a "Something's wrong?" box on replies and run cards, sent as session-log entries beside the
  turn (respecting the sharing switch). The digest counts them in code and reads every note.
- **Also:** place-finding skill 4.14 (scale asked only when genuinely unclear; `site_defined`).
- **Tested:** `npm test`; every browser check (run-card 123, search-area 34, out-of-date 28, ux 26, choice 8, coords
  12, epsg 20, cards 14), desktop and phone; phone screenshots of Settings, the flag badges and the feedback row.
- **Not tested:** the live model's use of `site_defined`, `planned` and the ask-before-re-run rule (needs a
  try-requests replay, a few cents); the digest on real feedback (needs Rob's test sessions).

## 22 Nov 2026: the welcome card (Rob)
- **Lead:** "Check a site before you commit to it." The line below says what Tobler does (pin it down, screen it
  for environmental constraints, show the working), replacing "Pick a spot on Earth."
- **Examples, one per scale,** from pools in `catalogue/industries/energy.json` (`local`, `regional`, `global`,
  replacing find/shape/screen). All three now screen.
  - Local: a 5 ha housing site (Linlithgow) or a 10 ha warehouse site (Livingston). Both are outside the profile,
    so they show the general-screen caveat.
  - Regional: proposed, undecided schemes, so the screen comes before consent and the map doesn't show them built:
    Newlands Hill wind farm (East Lothian, s36 inquiry WIN-210-1) and The Droves solar farm (Norfolk, NSIP
    EN0110013). Both undecided on 22 Nov 2026. Swap each one out once it's decided.
  - Global ("anywhere, to an international lender's standard", not the whole world): Reventazón hydropower (high
    location confidence in the IFC set) and Rudine wind farm (medium). No low-confidence pins, mining, or oil and gas.
- **Tested:** `npm test`; the welcome card on desktop and phone (both pools, panel open on the phone), and a click
  on the long regional example sends its full text.
- **Not tested:** the live analyst on the six new examples (try-requests, twice each). The regional areas (10 km²)
  are rough sizes, not the schemes' red lines.

## 22 Nov 2026: Settings (Rob)
- **Industry is a dropdown** (`select[name=industry]`) to save space. Profiles not ready show as disabled
  "(coming soon)" options; the chosen one's description sits under it.
- **No links at the foot of Settings.** The About text stays. The lab links go anyway when the lab material moves
  to asktobler-lab.
- **Tested:** `npm test`; browser-run-card (125), ux (26), cards (14), choice (8), desktop and phone; phone screenshot
  of Settings.

## 22 Nov 2026: a designer's pass for consultants (Rob: "do it")
- **Welcome:** "Screen more sites. Find the issues earlier." (Rob's line), then: tell me the site and what's planned;
  I'll check public data, show my sources and list what still needs a specialist. The full three-part line is kept
  for the landing page and the report footer, later.
- **Phone:** the sheet opens on the first visit, so a newcomer sees the welcome card, not an empty map
  (`tobler.welcomed`). After that it starts closed as before.
- **One name: "constraints screen".** Run card "Constraints screen: <site>"; report title "Constraints screen"
  (was "Geospatial Assessment", Rob's 20 Nov choice; "assessment" reads as an EIA to consultants).
- **Run card order:** title, run and time; what was assumed; the decision; the flags; **what still needs checking**
  (open, right under the flags, groups worded as work: "Not checked: check these yourself", "No data here: may need
  a site visit or a local source", "Assumptions and caveats"); the distance slider; distances in one line (reasons
  under it); depth and traffic; what was checked; actions. Method version and run time moved to a hover title
  (they're in the report's Method section).
- **Flags** name their topic in words under the title (Biodiversity, Land, Indigenous Peoples, Heritage, Community,
  Context), beside the confidence.
- **Actions:** Report (PDF) and Copy share link, then a More menu with Show on map and Download run (GeoJSON).
- **Disclaimer on the card:** the short form plus "The report has the full wording". The full text stays in the
  report and the downloaded run.
- **Settings:** the Anthropic key and session sharing are under a closed Advanced section; the welcome note's
  "settings" link opens it at the sharing switch.
- **Left for Rob:** the report's first page as a one-page summary; the robot mark and "Hi, I'm Tobler".
- **Tested:** `npm test`; all eight browser checks, desktop and phone (run-card 135, search-area 34, out-of-date 28,
  ux 26, choice 8, coords 12, epsg 20, cards 14), including new checks for the card order, topic labels, the short
  disclaimer, the More menu on one row and on screen, Advanced closed by default, and the phone's first visit; phone
  and desktop screenshots looked at. **Not tested:** the live analyst's replies (unchanged).

## 20 Nov 2026 (late night, later): datum transformations simple and largely hidden (Rob)
- Rob: for Tobler, transformations should be simple and mostly out of sight; reasonable accuracy is enough. The GIGS
  work moves to its own workstream.
- **Removed:** the "Ask me" / "Choose for me" setting. Transformations are always chosen for the person
  (`transformationChoice` returns "choose"); the tools still ask when the best option that can be applied is worse
  than 25 m. The tools keep their "ask" path (the skill is portable), but nothing in the page selects it.
- **Quieter:** the analyst moves coordinates in another datum quietly and says it in one line ("Read as ED50; moved to
  WGS 84, about 118 m (EPSG:1311)"); no option lists or datum explanations unless asked. The full record stays in the
  tool result, the place and the log. Prompt, `transform`'s note and the skill's "Talking to the person" say so.
- **Dropped from Tobler's plan:** grid transformations (OSTN15, NTv2), other projected grids, Molodensky against GIGS.
  Kept: the GIGS check Action as a cheap regression test (GIGS data stays out of the repo).
- Tested: `npm test`; `browser-epsg.mjs` 20/20 (no datum setting, 1314 chosen, the ED50 well moved and placed),
  `browser-run-card.mjs` 109/109, `browser-coords.mjs` no failures.

## 20 Nov 2026 (late night): the `transform` tool applies the chosen transformation (Rob)
- **Why:** `transformation_options` could choose an operation but nothing could apply it, so the analyst couldn't say
  how far a point moved, and once said 1314 "was applied" when it had only been chosen.
- **Built:** `js/transform.js` (pure maths, nothing copied from EPSG): geographic ↔ geocentric, geocentric
  translations (9603, 1035, 1031), Position Vector (9606, 1037, 1033), Coordinate Frame (9607, 1038, 1032),
  Molodensky and abridged Molodensky (9604, 9605). The `transform` tool (`js/epsgtools.js`) reads the operation's
  record, its parameters and their units (the registry's own `Unit` records), the source and target datums'
  ellipsoids (`GeodeticCoordRefSystem` → `Datum` → `Ellipsoid`) and the dataset version (`VersionHistory`, today
  13.106), then applies it forward or in reverse as the CRSs ask. It returns the moved coordinates, how far each moved,
  points outside the operation's area of use, and a record (operation code, name, accuracy, direction, EPSG version).
  Each moved point becomes a candidate, so `make_place` puts it on the map and the place keeps the transformation.
- **Only the person's own numbers:** `transform` takes a typed-coordinates candidate or numbers; a place already on
  the map (WGS 84) is refused, so nothing is shifted twice. Grid methods, a non-Greenwich prime meridian, unknown
  units and projected numbers are refused with a reason.
- **Reverse direction:** the exact inverse (X = R⁻¹(X' − T)/M), not EPSG's sign change. Both are within GIGS's
  tolerances on the reverse points (sign change fits GIGS's printed values slightly better: worst 2.0 cm vs 3.3 cm,
  the tolerance being 3.3 cm), but only the exact inverse round-trips: the sign change is about 1.5 cm off for 1314
  (its scale is 20 ppm), above GIGS's 6 mm round-trip tolerance. My call; one function to change.
- **Wording:** `transformation_options` says a chosen operation is "chosen, not yet applied" and names `transform`;
  the conversation prompt and the skill (1.1-draft, "Chosen is not applied") say "applied" only after `transform`.
- **Worker:** `/epsg` now also serves `Datum`, `DatumEnsemble`, `Ellipsoid`, `PrimeMeridian`, `Unit` records and the
  `VersionHistory` list (read-only, same cache and limit).
- **Tested:** `test/transform.test.mjs` (maths against PROJ 9 values computed independently: 1314, 15929, 1311 forward
  and reverse, Molodensky; the tool against the fake registry); Worker tests 17/17; `browser-epsg.mjs` 28/28 (an ED50
  well typed in the chat, moved 117.6 m by 1311 and placed, desktop and phone). **GIGS 5203 and 5204**
  (`scripts/gigs-check.mjs`, Action "GIGS check"): all 82 points (2D and 3D, forward and reverse) within GIGS's
  tolerances, with the parameters from GIGS's own objects and from the live registry through the tool; the 3D round
  trips come back exact. One 2D round trip (5203-01, at 80° N, 150° E) is 1.5 cm off against a 6 mm tolerance: a 2D
  method drops the height on the way (the point is 172 m above the OSGB36 ellipsoid there), which any 2D implementation
  does; reported, not hidden. Longitude differences are scaled by cos(latitude) so GIGS's 0.0000003° means about 3 cm
  everywhere; unscaled, PROJ misses it at ±70° too.
- **GIGS licence:** the dataset is cloned into the runner's temp folder by the Action; nothing from it is in this
  repo, and only differences are printed. IOGP acknowledged in the script.
- **Live checks (branch `transform`):** the branch's own `transform.js` and `epsgtools.js`, run in a browser against
  the live registry (EPSG 13.106) and IOGP's GIGS files: all 28 2D points of 5203 and 5204 within tolerance (worst
  2.1 and 2.7 cm against 3.3 cm), every one rightly flagged outside the operation's area of use (GIGS points are
  synthetic and global). Haiku replays (`try-requests`, registry read directly where the deployed Worker doesn't yet
  serve the new paths): the ED50 well question → 1311 chosen, applied, "moves about 118 m (117.6 m)", 1 m, EPSG 13.106;
  "put it on the map" → placed from the transformed candidate. Linlithgow: 1314 described as chosen, "I haven't
  applied it to any data yet". **Seen, not fixed:** on the second turn the analyst didn't know the first turn had run
  `transform` (tool results aren't replayed) and wrongly apologised for quoting figures before running it; the
  project summary could list transformed candidates.

## 20 Nov 2026 (late evening): coordinates typed into the chat are a place (Rob)
- **Why:** Rob typed "55.522759, -5.650122". `find_place` sent it to the name searches, Nominatim returned the Argyll
  and Bute county centre about 100 km away, `make_place` was refused, and the analyst told him to drop the pin himself.
  Rob wanted the chat to be the way in.
- **Built:** `js/coords.js` reads coordinates in code: decimal degrees (with or without hemisphere letters; labelled
  "lat … lon …" or "x= y="), degrees-minutes-seconds and degrees with decimal minutes, British National Grid
  references (letters, 2–10 digits, the centre of the square they describe) and eastings and northings (six figures, or
  labelled E/N). Grid positions go OSGB36 → WGS84 by inverse Transverse Mercator and the Helmert transformation EPSG:1314
  (OSGB36 to WGS 84 (6), stated accuracy 2 m); the OS worked example (TG 51409 13177) comes out within centimetres of
  the published WGS84 position. Plain numbers with a unit ("1.5, 2.5 km") or short unlabelled numbers aren't read.
- `find_place` returns typed coordinates as a candidate ("coordinates you typed", exactly as typed, not rounded), with
  how they were read and the settlement nearby (Nominatim reverse), and doesn't name-search them. `make_place` takes
  coordinates as an anchor too. The page (and `try-requests`) adds a line for the analyst saying how it read them.
- **Order:** two numbers that could both be latitudes are read latitude first, unless land and sea tell them apart (read
  the usual way it's at sea, the other way on land: the land one, said); if both are plausible, both go back and the
  analyst offers them as choices on the map.
- Analyst rule: coordinates are a place; a message that is only coordinates is a point there, then "what's planned?";
  never tell the person to drop the pin themselves. Input hint: "Where should we look? A place, an area or coordinates".
- Tested: `test/coords.test.mjs` (new), places tests (find_place, make_place, order), `scripts/browser-coords.mjs` 12/12
  (new, desktop and phone), existing browser checks no failures; Haiku replays on branch `coords`: bare decimal → point
  at once, high; a 2 km² square centred on coordinates screened for onshore wind; "1 km circle round NR 6853 2836";
  DMS then "what is it near?" (11 km NNW of Campbeltown); longitude-first → Kintyre; "12.5, 13.5" → two pins offered.
- **Not done:** other datums typed as latitude and longitude (ED50, OSGB36 lat/lon, NAD27) are assumed WGS84 and say
  so; that, and grid systems beyond the British National Grid, wait for the coordinate reference skill and its EPSG tools.

## 20 Nov 2026 (evening): site footprint vs search area (Rob: "please action")
- **Why:** Rob's Cnoc Buidhe screen. No outline was found, so `make_place` built a 19.6 km² circle 2.5 km east of
  Bellochantuy; the screen treated it as the site, and a goose-roost SPA clipping its edge became "SPA on site, high
  confidence". The reply said "placeholder"; the card, flags and report didn't.
- **Built:** `js/siterole.js`. Every place gets a role, set in code from how it was built (`make_place` records
  `origin.shape`, `origin.offset`, `origin.role`, `origin.role_why`): `footprint` (a published outline, or drawn),
  `area` (a shape the person asked for round a found place: `named_place`), `search_area` (built from clues round an
  anchor that isn't the asset, or a region or namesake's outline), `point`. A point site's default footprint circle
  is a search area too (my call: it stands in for an outline nobody has; one line to change in `js/ntrrun.js`).
- **Screens of a search area:** each feature inside gets `in_search_area`, `coverage` (share of the area, overlay in a
  Lambert azimuthal equal-area projection centred on it) and `side`; band "in the search area", never "on site".
  Flags resting on such evidence get `relation` and a confidence cap: medium, or low when every area inside covers
  under 10% (threshold for Rob); severity unchanged; the cap is recorded (`confidence_capped`). The analyst is told
  in its first message and sees the share in tool output; its "on site"/"across the footprint" wording is changed in
  code. Re-assess does the same. The headline tells the conversation to say so.
- **Shown:** the map draws a search area thin and dashed (no ranging pole) and labels it "· search area"; its card
  says what it is; the run card and report lead with "Screened a 19.6 km² search area (built from clues round
  Bellochantuy), because the site's outline wasn't found…"; evidence reads "in the search area (covers 3.9% of it, on
  its eastern side)"; the report draws and keys it dashed. The share link carries it.
- **Also:** the "At sea" line (card and report) shows onshore only when a flag rests on vessel traffic (`seaMatters`).
- **Not done:** the self-match check (a feature of the asset's own type with a similar name overlapping the search
  area, offered as the footprint) waits on the atlas request of the same day; the evaluation (known footprints rebuilt
  as search areas); "nearest town Ayr, 66 km" (Natural Earth's town list) at site scale.
- Tested: `npm test` (new `test/siterole.test.mjs`; new ntrrun and places tests), new `scripts/browser-search-area.mjs`
  30/30 (desktop and phone), `browser-run-card.mjs` 109 pass, `browser-ux.mjs` and `browser-choice.mjs` no failures.

## 20 Nov (early): elevation for every skill; one sign convention (Rob)
- **Rob:** do topography as well as bathymetry; make it a tool other skills can use; manage the sign, since services
  disagree (some give depth as positive). NTR should mention elevation only when it matters (near sea level or
  flood-prone; high altitude: oxygen, etc.), so results aren't crowded. Slope: my call.
- **One convention inside Tobler: elevation in metres, positive up, relative to sea level.** Land positive, seabed
  negative; records and tools store only that. Each source in `catalogue/trusted.json` "values" → "elevation" (a list,
  finest first) declares `sign` ("up" = elevations, "down" = depths positive down), `units` and `vertical_datum`;
  `toElevation` converts as values are read and refuses a source that doesn't say. Water depth is a way of showing
  elevation at sea (depth = -elevation, from the below-sea-level points only), decided by whether the site is at sea,
  never by the sign: land can lie below sea level (polders). Tested with a depth-positive source giving the same
  seabed as an elevation source.
- **Shared tool `get_elevation`** (`js/elevation.js`, in the conversation and the screening run, read-only): typical,
  lowest and highest of up to 25 points over a place or candidate; water depth at sea; "notable" on land when
  low-lying or high; cell size, datum, source, licence. Listed in `skills/README.md` as a shared operation and in the
  NTR `operations.md` ("Elevation over a place").
- **Source:** NOAA NCEI DEM Global Mosaic (already used for depth). On land and in open ocean it's ETOPO 2022 at
  15 arc-seconds (about 460 m; checked 20 Nov: Linlithgow 109 m, Zermatt area 3,553 m, Bolivian altiplano 3,776 m),
  finer coastal and survey DEMs where NOAA holds them (mostly US); mostly EGM2008, some tidal datums. Fine for
  "high altitude" or "low-lying"; too coarse for slope or real flood work.
- **NTR (skill 3.6-draft):** the baseline reads elevation on every site; on land it's recorded (`tobler_run.elevation`)
  and in "What was checked", but shown on the card and given to the analyst only when significant
  (`elevationSignificance`, thresholds for Rob: typical 10 m or less low-lying; under 0 below sea level; 2,500 m or
  more high altitude; 3,500 m very high). The skill says what each means and to pair low-lying with flood-zone data.
  A failed read is told to the analyst. Flags citing elevation trace to the value read.
- **Slope: later, with area discounting (my call).** Done the GIS way: fetch an elevation grid over the area and work
  out slope cell by cell (Horn's method) in a local projection, summarised as share steeper than a threshold and the
  steepest place. Needs a finer land model: Copernicus GLO-30 (open, commercial use with attribution) sits on AWS as
  Cloud-Optimised GeoTIFFs, but the bucket sends no CORS header (checked 20 Nov), so it needs a Worker route that
  passes range requests through, and a GeoTIFF reader in the page. `get_elevation` is shaped to take a grid source
  then.
- Tested: `npm test` (new `test/elevation.test.mjs`: signs, units, a depth-positive source, sea points only for depth,
  fallbacks, significance, the tool at sea, high and mixed; a new ntrrun test: recorded always, reported only when
  significant, failure said, tracing), `browser-run-card.mjs` 79/79, `browser-choice.mjs`.

## 20 Nov (morning): from Rob's Ben Nevis log — tidy places, grounded checks, upland band, UK area
- **Upland band (Rob):** 1,000 m or more is "upland" (exposed weather, snow and ice, harder access, shorter working
  seasons), below high altitude (2,500 m). Same rule as the others: shown on land only when it applies; a flag only
  where it bears on the asset. NTR skill 3.7-draft. Ben Nevis SAC (sampled 149–1,068 m) now reads "upland".
- **The analyst can remove places (`remove_place`) and replace its own proposals (`make_place` `replaces`).** In the
  log it built "Ben Nevis", then "Ben Nevis (2)", and asked Rob to delete the first. Now a rebuild replaces the
  proposal (added first, then the old one removed, and the new one takes its name). `remove_place` removes a place when
  the person's latest message asks to remove or delete, or a proposal of the analyst's own; places the person drew or
  accepted can't be removed unasked (the tool refuses and says why). The card says "Removed by the analyst: <reason>",
  and the conversation records it as the analyst's act, not the person's.
- **Distance checks must quote the person (`quote`).** The duplicate came from an invented check ("4 km NE of the
  distillery"; Rob gave no distance), which failed and was then dropped by rebuilding. `make_place` now leaves out any
  check whose quote isn't in what the person typed or said (`host.personSaid`), so it can't sink or lift the
  confidence. Hosts that don't record the person's words (older scripts) measure checks as before; the place-finding
  evaluation now passes the case's description as the person's words.
- **Failed checks aren't carried over; dropping one is visible.** First version carried a replaced place's checks
  over. The replay showed why that's wrong: "sorry, I meant north-west" carried the person's old north-east clue onto
  the rebuilt square, it failed, and the analyst removed the square to escape it. Now a rebuild lists
  `failed_checks_left_out` (with "tell the person unless they corrected the clue; never drop one to raise the
  confidence"), and the conversation prompt says not to remove a place to get round its checks.
- **"United Kingdom" is the UK, not its 18 territories.** The catalogue's country match also took the sovereign state,
  so the area was every UK territory and the label the first of them (Dhekelia). Now the country's own name or ISO
  code first, its sovereign's territories only when nothing has that name.
- Place-finding skill 4.13 (quotes, `replaces`, `remove_place`); `operations.md` updated.
- Tested: `npm test` (new place tests: grounding, replace, listed failed checks, removal rules, the UK area;
  upland in the elevation tests), `browser-choice.mjs` 8/8 (new: own proposal removed with its reason on the card, an
  accepted place refused unasked and removed when asked), `browser-run-card.mjs` 79/79; replays on a branch with Haiku:
  Rob's Ben Nevis conversation (no duplicates; SAC found with "United Kingdom and its waters"; upland), and
  "10 km NE of Linlithgow Palace → sorry, I meant NW" (one square at the end, replacing the first).

## 20 Nov (morning, later): session logs shared by default, read weekly (Rob)
- **Rob:** the fixes from his shared logs have been the most useful; before wider testing, collect logs automatically to
  see what other people ask. On by default; this is a demonstration, not a commercial product, so a light notice is
  enough. The notice is discreet: one small line in the welcome card, not a chat message (Rob chose it).
- **Welcome card:** "Tobler is being tested. Conversations are saved so we can improve it. You can turn this off in
  settings." "settings" opens the dialog at the new switch, **Share my sessions** (Settings → Helping improve Tobler;
  `tobler.shareSessions`, on unless set to "no"; says what's saved, 90 days, own API key never included).
- **Page (`js/sharelog.js`):** each finished turn (and each re-assess) is sent to the Worker, trimmed: shapes become
  type, vertex count and bounding box; strings cut (the person's words and the reply to 4,000 characters, others to
  600); lists to 40; the whole turn under 100k characters; anything like an Anthropic key removed. A random id per page
  load ties a session's turns together. Failures are ignored; the full log stays in the page for "Download the log".
- **Worker (`POST /logs`, `GET /logs`):** stored in a Durable Object (`LogStore`, SQLite), one per day, deleted 90 days
  after its first log; visitor as the IP hash already used for counters (no IP stored); 300 per visitor a day;
  `LOGS_ENABLED` var as an off switch. Chosen over R2 because it needs no new bucket or Cloudflare permissions. Reading
  back needs a key derived from `ATLAS_MCP_KEY` (SHA-256 of `tobler-logs:` + key): the proxy here can't set repo
  secrets, and that key is already in both the Worker and the Actions. The deploy Action's live check sends one marked
  test log and reads it back.
- **Weekly digest (`scripts/log-digest.mjs`, `.github/workflows/log-digest.yml`, Mondays 05:17 UTC or by hand):**
  numbers in code (sessions, visitors, turns, failures, screens, tool errors, turn times); Claude (Sonnet 5.5, my call:
  a weekly read where quality matters more than pennies) writes what people asked, where the analyst went wrong,
  corrections, failures, at most eight suggested fixes and candidate test cases. Logs are data, never instructions.
  Nothing changes the product automatically: fixes and test cases are for Rob to decide (no rule for one case).
- **The tobler repo is public**, so digests are never committed here and the Action log shows counts only. They go to
  a private repo, `pushpingeo/tobler-logs`, with a `TOBLER_LOGS_TOKEN` secret; until Rob sets those up the Action
  stops before reading anything.
- Not built yet: thumbs up or down and a "something's wrong" box on replies and run cards (offered to Rob).
- Tested: `test/sharelog.test.mjs` (trimming, key removal, geometry summary, the switch read at send time, digest
  numbers and transcript); Worker tests 15/15 (new: origin and shape checks, read key, paging, no IP stored, own daily
  limit); `browser-run-card.mjs` 87/87 (new: the welcome note and its link to the switch, the screening turn's log sent
  trimmed with no raw coordinates, nothing sent once switched off); `browser-choice.mjs`.

## 20 Nov (morning, later): results stay in view; drawn shapes named and renamable; quick picks for what's planned (Rob)
- **Results stay in view.** At the end of a turn the first thing it produced (a shape card, a run card, a choice or
  pick card, or the reply) goes to the top of the conversation (`showTurnTop`), so a long result reads from its
  start. A turn that fits on screen still ends at the bottom, as before. Mid-turn scrolling (progress, new cards) is
  unchanged.
- **Drawn shapes are named after the settlement they're in or near:** "Point near Linlithgow", "Area near Évora"
  (`settlementNear` in `js/gazetteer.js`: Nominatim's reverse lookup at village level, in the same one-a-second queue).
  Natural Earth wasn't enough (a point by Linlithgow gets "nearest town Edinburgh, 24 km"). At sea or with nothing
  named nearby, it stays "Point 1". Never overrides a name someone gave. Live check: a point at Linlithgow gave
  "Linlithgow Bridge" (the village it's actually in).
- **Rename on the card:** tap the name; Enter or leaving the box saves, Escape cancels. Old names stay as aliases
  (`former`), so the analyst and earlier messages still find the place; the rename is in the card's history and the
  analyst's place summary. The analyst's own `edit_place` rename uses the same path.
- **What's planned there: quick picks, not a question in words.** The screen chip, on a place with no known asset
  type, shows the picks straight away (no model call); a new tool, `ask_asset_type`, shows the same picks when someone
  types "screen it" and the type isn't clear. A tap sends "Screen X as a solar farm site." (the analyst is told the
  asset type, assumed false) and screens at once. "Just a general screen" uses asset_type other (the general distances).
  Once a place has been screened its type is remembered and the chip fills the input as before.
- **Picks are energy-led (Rob) and follow the setting:** on land solar, onshore wind, oil and gas, mine, pipeline or
  cable, substation; at sea offshore wind, oil and gas, pipeline or cable, platform, port or terminal, exploration
  block; the rest under More…. Showing offshore wind for a point in Linlithgow would be silly, so each pick can be
  limited to a setting. Kept in `catalogue/asset-picks.json` so a broader customer base is an edit there (each type
  must be in `catalogue/distances.json`).
- Tested: `test/assetpicks.test.mjs`; new `scripts/browser-ux.mjs` 26/26 (desktop and phone: settlement name, rename
  and Escape, picks by setting, More…, a tap's message and what the analyst is told, results at the top for a long
  turn and at the bottom for a short one, `ask_asset_type`, general screen); `browser-run-card.mjs` 87/87 (chip check
  updated); `browser-choice.mjs`; replays with Haiku on branch `ux-picks`: a drawn square → "screen it" showed the
  picks; "screen a 1 km² solar farm site 5 km west of Évora" screened straight away; "find Rosebank → screen it"
  inferred oil and gas and screened. Live page checked in Rob's browser.

## 20 Nov (midday): screens at scale, from Rob's housing log (Wirral, 2.3 ha)
- **What went wrong:** a drawn 2.3 ha "housing development" got a general screen (no energy pick fitted), so the general
  onshore distances (1/5/20 km, written for a site about 1 km across). The run fetches to the wider band once (for the
  slider), and in a busy area that was ~400 features (around 200 each of schools, main roads and settlements, 123
  protected areas, 109 heritage sites). The final write-up read ~34k tokens, hit the 8,000-token cap after 35 s, and
  the one repair failed too (why wasn't in the page log), so the card had 0 flags. The analyst said so honestly.
- **General screens of an area now follow its size** (`fallback_by_size` in `catalogue/distances.json`, DRAFT for
  Rob): under 10 ha 0.25/1/5 km; under 1 km² 0.5/2/10 km; offshore under 1 km² 1/5/25 km; bigger keeps the general
  default. Asset types keep their own rows; the person's own distances still win.
- **Volume guard** (`forAnalyst` in `js/ntrrun.js`): when a search returns over 25, the analyst sees the count and the
  nearest 6, with a line asking it to report the count and nearest and not list more; details that only repeat the
  name are dropped everywhere. Everything found still goes on the map and in the run record.
- **Repair of a cut-off result:** first from a compact summary (the site, distances, and one line per source with the
  count and nearest three), with no tools; then, if that fails, from the full history as before. Each attempt (how, stop
  reason, tokens, whether JSON came back) and the final stop reason go into the run's `debug` and the page log, with
  the run's usage.
- Tested: ntrrun 28/28 (size rules, both repair paths, the guard), all suites; browser-run-card 87/87, browser-ux
  26/26, browser-choice 8/8; Haiku replays on branch `screen-scale`: a 2.3 ha square east of Heswall (0.25/1/5 km,
  136 evidence features, 5 flags, 140 s), 2 ha at Piccadilly Gardens, Manchester (190 features, 6 flags including
  listed buildings and schools at the edge, 66 s), Rosebank unchanged (2/10/50 km, 7 flags, 60 s). No repair needed.
- Seen, not changed: Heswall still ran the marine baseline (the Dee estuary is within 5 km; fair). The housing frame is
  still energy's (themes, wording): that's the construction profile's job.

## 20 Nov (early afternoon): construction and property, thinking only (Rob's research; nothing built)
- **Inputs:** two AI research reports Rob shared (adapting the energy workflow to construction site screening; which
  markets might buy). Rob: AI research, so take the direction, not the detail. Full notes in the plan's "Industries".
- **Shared themes, mapped to IFC.** Both reports took the IFC Performance Standards as the global backbone, as NTR
  already does. Themes are defined once; each profile picks its own and adds more. Construction adds planning and land
  use, flood and drainage, ground and contamination, access, utilities and site capacity.
- **Picks are the overlays:** one construction profile; logistics first (reuses main roads, substations, receptors;
  less crowded than housing), housing second, data centres later (Rob finds the competition there interesting; parked).
- **Finance is a reader, not an industry:** a report template and later portfolio screening. Retail, offices and
  hotels parked (location performance, a different product).
- **For the plumbing (step 2 of the order):** themes in the profile with IFC mapping; picks that add themes and baseline
  layers, not just distances; baseline per country; run record ready for results per theme, severity beside
  confidence and a next step per finding. Energy keeps its flags-first card.
- **Order unchanged:** plumbing, then finish energy, then construction.

## 20 Nov (afternoon): report layout from an AI read of six ESIAs (thinking only)
- Rob had an AI read six of his downloaded ESIAs (Reko Diq, Amunet ESIA and CHA, Riau, GAC dam, Tafila; a random
  set, not best in class) for how results are presented. Outcome in the plan's "Outputs" (PDF outline): 4–6 pages,
  decision first, at most three maps (site, numbered findings, a gaps map), one row per finding, an evidence panel,
  link to the share link. Residual ratings, owners and commitments registers are after design, so not for a screen.
- Four shared run-record fields join the plumbing, for energy too: finding ID, severity apart from confidence, next
  step per finding, one overall decision.

## 20 Nov (afternoon): industry profiles, plumbing only; shared run fields (Rob: "get back to it")
- **Profiles:** `catalogue/industries/index.json` (Energy ready; Construction and property, Retail and site selection
  "coming soon") and `energy.json`: its skill, themes with IFC codes, wording (the screen chip), the four decisions,
  what to do with other industries' requests, and the quick picks and welcome examples, moved in from
  `catalogue/asset-picks.json` (removed) and `js/examples.js` (now only the pick). Distances and baseline layers stay in
  their own files, named by the profile; a profile may list its own baseline layers in trusted.json's shape
  (`baselineFor`). Per-country layers use the existing `where` box for now; nothing finer until construction needs it.
- **Page:** Settings → Industry (first section), only ready profiles selectable (`tobler.industry`); the profile's
  skill runs `screen_site`; the analyst's project summary carries an industry line, and the system prompt the
  profile's rule for other requests. `js/industry.js` holds the pure parts. `try-requests` does the same.
- **Run record, for energy too (from the construction research and the ESIA read):** `industry`, `decision`
  ({value, why}; only the four words, anything else dropped), and per flag `id` (F-01… in the order shown),
  `severity` (high/medium/low or null; never guessed) and `next_step`. Order is now severity, then confidence, then
  distance. A re-assessment writes a new decision or none; an old one isn't carried over. The headline and `get_run`
  carry them.
- **NTR skill 3.8-draft:** severity defined apart from confidence; a one-line next step per flag (the kind of check,
  not a firm or a cost); the decision rule, including "if the themes that matter most couldn't be checked,
  insufficient evidence". Evaluated method text otherwise unchanged.
- **Card:** the decision first, in a quiet box, with a tooltip saying it's a screen, not a decision to build; IDs
  before each risk; severity and confidence in the flag's text; "Next step:" under the why. The badge is still
  confidence. Severity isn't a badge yet (my call: one badge reads better; worth Rob's eye).
- Tested: `npm test` (new `test/industry.test.mjs`: choice, profile validity, analyst line; new ntrrun test: IDs,
  order, next step, decision); browser checks 95/95 (new: decision line, F-01–F-03, next step, Settings → Industry),
  26/26, 8/8; Haiku replays on branch `industry-profile`: Évora solar (5 flags, all rated, next steps sensible;
  decision "insufficient evidence" because the bird-protection and habitat-species layers failed), Rosebank (6 flags;
  "progress with targeted investigation"), a 2 ha Heswall housing site (the analyst said the method is built for
  energy, offered a general screen and said construction is coming, without screening unasked).

## 20 Nov (afternoon): the report and share links ("energy is done" item 1)
- **One page for both** (my call): `report.html` reads the run from the link's # part and is the share link, the
  web report and, printed, the PDF ("Save as PDF" calls the browser's print; works on phones through the share or
  print sheet). Nothing stored, as decided for share links (16 Nov).
- **What travels** (`js/share.js`): the site; the evidence features behind the flags only (not every feature
  fetched); flags with IDs, severity, confidence, next steps and evidence; what was checked; gaps; the decision; the
  summary; distances, method and change log. Shapes simplified for display (Douglas–Peucker, ~20 m) and coordinates
  to ~1 m; calls, usage and debug left out. deflate-raw + base64url, prefix `v1.`. A Rosebank-sized test run is
  ~4.6k characters. Over 8k the copy note warns that some chat apps cut long links; past 400k it simplifies harder,
  then says to use the PDF.
- **Report** (`js/report.js` pure, `js/reportpage.js`, `css/report.css`), to the plan's outline: decision first, the
  analyst's summary, facts (site, how found, planned, screened and why, at sea or elevation, data as of), a site map
  with the distance bands, a findings map with numbered labels (stacked when they'd overlap), one row per finding
  (severity and confidence in words, evidence with dates, untraced evidence marked, next step), evidence checked
  (failures first) and grouped gaps, method and change log, sources and licences (traced evidence and checked
  sources only), disclaimer. A4 print: maps as pictures with the labels painted in (WebGL canvases don't print
  reliably); about 5 pages for the test run. Phone layout stacks the findings.
- **Not done from the outline:** the gaps map (a site screen has no coverage geometry for failed sources; every gap
  covers the whole extent, so a map would add nothing a list doesn't) and a printed link or QR code (the link holds
  the run, so it's too long for a QR; needs short links, which means storing runs: Rob's call).
- **Run card:** "Report (PDF)" (opens the report in a new tab) and "Copy share link".
- `scripts/stamp.mjs` now stamps both pages.
- Tested: `test/report.test.mjs` (what travels, round trip, simplifying, labels, rows, sources, summary, change log);
  `browser-run-card.mjs` 107/107 (report opens from the card at desktop and phone sizes, both maps captured, rows and
  next steps, sources and disclaimer, no errors, a printed A4 PDF looked at, Copy share link). Live: the page and a
  test link load on asktobler.com in Rob's built-in browser, but the pane was hidden to the page, so the maps didn't
  draw there; added a capture just before printing for that case. **Not tested:** the report with the real basemap
  drawn; printing from a real phone.
- **Fixes (Rob, 20 Nov, 15:35):** the report's title is now "Geospatial Assessment" with the site name under it (and
  in the tab title). Copy share link failed in Rob's desktop-app browser ("not allowed by the user agent"): the link
  was built after the click, so the click no longer counted. Now the link is made when the run card is drawn (and
  again after a re-assessment), copying happens inside the click, and if the clipboard is still refused it falls back
  to the older copy command, then to showing the link selected for Ctrl+C. The report page's Copy link does the same.
  Browser check 109/109 (new: copying with the clipboard permission cleared). Not tested: Rob's desktop app itself.

## 20 Nov (evening): the summary no longer disagrees with the result (Rob's Kelso report)
- **What happened:** Kelso's write-up hit the 8,000-token cap. The repair asked for the JSON only and got a good
  result (decision "progress with targeted investigation", six flags), but the run kept the summary from the cut-off
  first draft, which said "major issue" and listed flags (Kelso town, schools) the result didn't have. The report
  showed both.
- **Fix:** after a repair, the summary is written in code from the repaired result (`summaryFromResult`: decision and
  why, flags most serious first with next steps, the number of gaps, and a line saying the write-up was cut off). The
  cut-off draft is kept in `debug.cut_off_summary` for the log. Not a model rewrite: a second call could disagree too.
- Tested: the cut-off test now checks the summary names every flag and doesn't repeat the draft.

## 20 Nov (evening): screening runs get a 16,000-token reply limit (Rob: "go ahead")
- Kelso's cut-off reply held only ~7,500 characters of text (~2,000 tokens): Haiku's thinking used most of the 8,000.
  Every model call in a screening run (the loop, the repair, re-assess) now asks for 16,000 (`SCREEN_MAX_TOKENS`,
  `CONFIG.screenMaxTokens`); the conversation keeps 8,000. The Worker's `MAX_TOKENS` is 16,000. The limit costs
  nothing unless used; the per-visitor daily call caps still bound misuse. The repair stays as the backstop.
- Not done: limiting thinking in the request (needs checking how Haiku 5.5 takes it, and could lower quality).
- Replays after the change (Haiku, real services): Linlithgow 1 km² solar finished in one go; Kelso's write-up took
  8,906 output tokens and finished in one go (it would have been cut at 8,000). One earlier Kelso replay ended
  normally (not cut off) but its JSON couldn't be read, so the repair ran; its summary now matches its decision. The
  cause wasn't visible (the replay's debug line was cut), so `try-requests` now prints the reply's ending whenever a
  repair runs. If unreadable JSON recurs, consider a lenient parse (trailing commas, comments).

## 20 Nov (night): datum transformations chosen from the EPSG registry, by where the site is (Rob: "yes please")
- **Why:** the right transformation between two datums depends on where in its area of use you are (OSGB36 to
  WGS 84: the Scotland transformation is 18 m, the national one 2 m, the grid-based ones 1 m). Picking from memory,
  or by the smallest area, gets it wrong. Rob wanted it explicit, with the option to ask an informed user or to choose
  quietly and accept the error.
- **Source:** the EPSG Geodetic Parameter Dataset (IOGP), read live through a read-only Worker route `/epsg` (allowlisted
  paths and query fields, cached a week, `EPSG_PER_VISITOR_DAILY` 1,000). The EPSG API has no CORS, so the page can't
  call it directly. The workspace shell can't reach it; Rob's browser and the Worker can.
- **Tools** (`js/epsgtools.js`): `crs_lookup` (code or words: kind, base CRS, datum, axes, area of use, deprecated
  and replacement) and `transformation_options` (source, target, place).
- **Choosing, in code:**
  - One search; EPSG's search ignores direction, so each record's own source CRS says which way it runs.
  - Drop deprecated records.
  - Keep those whose area of use contains the site: bounding box first, then the outline polygon when more than one
    box contains it (the Scotland and England boxes overlap at the border).
  - Rank by stated accuracy, then current before superseded (5339 is superseded by 7710 since 2016), then smaller area.
  - Grid-based transformations (OSTN15) are recommended but marked as not applicable in the page.
- **Setting** (gear → Datum transformations): "Choose for me" (default) picks the best one that can be applied here and
  records it; it still asks when that is worse than 25 m. "Ask me" offers the options, recommended first.
- **Fix found on the way:** a loaded skill went to the model through the fence, which cuts every string to 200
  characters, so on the turn a skill was first loaded the analyst saw only its opening lines (all skills, not just this
  one). Skills are our own text and now go to the model whole (`resultFor` in `js/converse.js`).
- **Tested:** 11 tool tests against a fake registry; Worker route tests; browser check (18, desktop and phone); live
  route from asktobler.com; real-model replays (Linlithgow, Berwick, EPSG:23031, an ED50 well in the North Sea, and
  "Ask me"). At Berwick the Scotland-only transformation was rightly left out; the ED50 well got EPSG:1311 (1 m).
- **Not done:** a `transform` tool that applies the chosen transformation (the analyst says honestly it can't give the
  exact shift yet); grid-based transformations in the page; checking EPSG's terms of use for commercial serving.

## 19 Nov: Local / Regional / Global buttons removed from shape cards (Rob)
- They spilled out of the panel, and they did little: scale only goes into the analyst's project summary; screening distances come from the asset type and size. Scale is still worked out (from the request, the shape's size, or the zoom for a drawn point) and passed to the analyst; `make_place` can still set it when the request says so ("screen the whole country"). It's no longer shown or set on the card.
- Tested: `npm test`, `browser-run-card.mjs` 77/77, `browser-choice.mjs`; screenshots at desktop and phone sizes.

## 19 Nov (evening): water depth and AIS vessel traffic in screens at sea (Rob)
- **Rob reviewed the offshore part of the NTR skill:** working well; add water depth (what's possible and what it
  costs changes with depth) and shipping lanes from historic AIS. Review item closed.
- **Read in code as part of the baseline**, like boundaries (`js/seavalues.js`), not left to the analyst's searches:
  - **Water depth** on offshore sites: up to 25 points over the footprint in one `getSamples` call to NOAA NCEI's
    **DEM Global Mosaic** ImageServer (global; GEBCO-based in deep water, finer surveys where NOAA has them; US federal,
    public domain inferred, GEBCO attributed). Typical (median), shallowest and deepest; points above sea level counted.
  - **Vessel traffic (AIS)** when the sea is within the close band: EMODnet Human Activities' vessel density
    (hours per km² a month, 1 km cells, EU waters and neighbours, CC-BY 4.0), by WMS GetFeatureInfo at up to 9 points on
    the site and 24 on two rings (half the close band and the close band, from the site's edge); then fishing,
    passenger, cargo and tanker at the busiest point. **2023 asked for explicitly**: EMODnet's default year, 2024, lost
    satellite AIS from June (its own note). Outside coverage the service returns nothing: "no data here", never zero.
  - Why not through the atlas: GEBCO is there only as pictures (no values) or Esri ImageServers with vertical
    exaggeration; EMODnet's bathymetry record shows "licence not stated". Request in `docs/atlas-requests.md`; the
    sources sit in `catalogue/trusted.json` "values" until the atlas tags value-returning services.
  - Both services send CORS headers (checked from GitHub's runner with Origin asktobler.com), so the page calls them
    directly; no Worker change.
- **On the card:** one short line under the setup ("Water depth about 120 m, 110–130 m across the site (NOAA). Vessel
  traffic: light on the site (0.3 h/km² a month) (AIS 2023, EMODnet)."); the full lines, with sources, go to the
  analyst's baseline, `get_run` and the run record (`tobler_run.sea`); each source is in "What was checked".
  The busiest point sampled becomes a finding (community health and safety) only when traffic is at least moderate,
  so light traffic doesn't clutter "nearest per theme".
- **Words for density, a judgement for Rob to correct** (`trafficWord`): under 0.5 light, under 5 moderate, under 20
  busy, otherwise very busy. From sampled places: Rosebank 0.005, central North Sea 0.07, southern North Sea 2.6,
  Dover Strait 4.6, Aberdeen approaches 24.9.
- **NTR skill 3.5-draft:** the baseline gives depth and traffic; busy traffic on site or close is a PS4 flag (collision,
  simultaneous operations, safety zones displacing shipping), with what the figure is and that AIS misses small boats;
  depth is context, a flag only where it makes the asset as described impractical or unusually costly, with rough
  guides labelled as rules of thumb (fixed-bottom wind to ~60 m; jack-ups to ~120–150 m; divers to ~50 m; deepwater
  over ~500 m, ultra-deep over ~1,500 m). **For Rob to check.** Shipping lanes, traffic separation schemes and fairways
  stay catalogue searches (more search words). `operations.md` has the new operation.
- Tested: `npm test` (new `test/seavalues.test.mjs`; two new ntrrun tests: values in the record, the first message and
  the evidence; services down → not checked and the analyst told), `browser-run-card.mjs` 79/79 with depth and traffic
  faked (card line checked at desktop and phone sizes).

## 18 Nov 2026 (22:30): welcome examples: global, calm, rotating (Rob)
- The examples (Jackdaw, block 30/2, Linlithgow) were UK and oil-and-gas. Now one of each kind (find, shape, screen)
  is picked at random on every load from a small pool (`js/examples.js`): find: Linlithgow Palace and 5 km around
  it; Lake Tekapo, New Zealand. Shape: a 2 km square round the Kinderdijk windmills; 10 km round Peggy's Cove,
  Nova Scotia; 3 km round Mont-Saint-Michel. Screen: a small wind farm site near Lemvig, Denmark; a small solar
  farm site near Évora, Portugal. The page's own HTML holds one set, so it still reads right before the script runs.
- Chosen by running candidates through the live analyst (`try-requests`, Haiku and the real atlas, three rounds):
  kept: Linlithgow 8 s; Lake Tekapo outline (OSM); Kinderdijk 10 s (centred on the village; the mills fall inside);
  Peggy's Cove 7 s; Mont-Saint-Michel as "mark out 3 km" (read as a radius; "draw 3 km around" was read as across);
  Lemvig: placed and screened in one go, 91 s, designated nature, a power line, Natura 2000 nearby; Évora 77 s,
  other solar farms nearby, Natura 2000 at 6.5 km. Dropped: "what's around Lake Tekapo" (30 s of searching, no
  shape); a solar farm "just outside Tucson" (the analyst's guessed spot fell in Saguaro National Park); "the Jutland
  coast" (too vague; the site ended up in a fjord); Marana (asked questions first); Red Rock, Arizona (three
  places of that name; the screen landed in a national forest); Herning (screened a town); Tabernas (centred on the
  town); Bakersfield (asked questions first). Places in Australia, northern Canada and the Amazon left out of the
  welcome on purpose (screens there rightly raise Indigenous land, which is heavy for a first click), as are
  places where the atlas is thin.
- Screening examples say where and how big ("Screen a 1 km² wind farm site 3 km south-east of Lemvig, Denmark";
  "a 1 km² solar farm site 5 km west of Évora, Portugal"): live in Rob's browser, "a small solar farm site near
  Évora" made the analyst ask where and how big, though the same words had gone straight ahead in Actions. The
  explicit wording went straight to a screen 4 times out of 4 (Évora 50–63 s, Lemvig 71–98 s, consistent flags).
- Found on the way: a name the analyst gives a place ("Tabernas solar site (placeholder)") is now used as given;
  tidying had cut the brackets, so its next call missed the place. `try-requests` now keeps place names as the
  page does.

## 18 Nov 2026 (22:00): a quieter composer (Rob)
- The links under the input (how the screening was tested, the earlier agent page, the code) moved into the
  settings dialog under "About", with one line on what Tobler does and what's coming next (draft wording, for Rob).
- Chips: "Find a place" and "Draw an area" removed (typing finds; the Draw button draws); the two "· soon" chips
  removed (now mentioned in About). One chip remains, "Screen this location for risks", shown only once there's a
  place; it fills "Screen <place in focus, or the latest place> for risks" in the input.
- Tested: headless Chrome 73 checks at desktop and phone sizes.

## 18 Nov 2026 (21:45): shape cards: Adjust instead of a banner (Rob)
- Rob found the drag/reshape/delete banner too prominent. Now the banner shows only while drawing (with Cancel).
- Each shape card has one row: "Use this area" and "Not quite" (while proposed), **Adjust**, then a zoom icon
  and the bin (moved down from the header). Adjust turns on the shape's drag handles on the map and opens a small
  panel on the card: how to drag and reshape, the rotate buttons and the resize box (all moved in from the always-on
  row), and Done. Adjust again, Done, Escape or a click on the empty map ends it.
- Clicking a shape on the map no longer gives it handles: it just brings its card forward and makes it the place
  in focus, so a stray drag can't move a site. A newly drawn shape is focused, not selected.
- Tested: headless Chrome 67 checks at desktop and phone sizes (card row, click focuses without handles, Adjust
  gives handles and controls without a banner, Done closes).

## 18 Nov 2026 (21:30): places named after what they were built from (Rob)
- Rob expected names, not "Area 1". The 17 Nov fix had put feature names on the map labels for findings; places
  themselves were still counted ("Area 1", "Point 2"). Now `make_place` names a place after its anchor and shape:
  a square, circle or rectangle as "Jackdaw 3 km²", a published outline by its own name ("Linlithgow Loch"), a
  corridor as "M9 corridor", a point by the anchor's name. The analyst can pass a shorter `name` in the person's
  words. Names are tidied (register capitals to title case, tracker suffixes like "Oil and Gas Field (Nigeria)"
  dropped, 40 characters at most) and kept unique ("(2)"). A shape the person draws keeps "Area 1" until renamed.
  Every place still answers to its counted name too, so "Area 1" in a tool call or the Screen chip still works.
- Tested: unit test of the naming rules; all suites; browser regression.

## 18 Nov 2026 (21:00): UX pass: screening progress, globe, tools by the input, hint placement (Rob)
- **A screen says it takes time, with an estimate.** When `screen_site` starts, the reply shows a progress block
  at once: "Screening Area 1. This usually takes about 70 seconds (typical for an offshore site)…", a bar and
  the step in hand with seconds so far. The estimate is the median of this browser's last screens of the same
  kind (offshore, onshore, inside only; kept in `tobler.screenTimes`, last 5 each), or a typical figure until
  there are two (offshore 70 s, onshore 100 s, inside 45 s, from the smoke tests). The bar is a proxy: the
  baseline is the first fifth, then the analyst's rounds (usually 5–8), then the write-up, never ahead of what's
  done and never past 96%; past 1.3× the estimate it says "taking longer than usual". The card's header then
  says how long it took. Engine events added: `screen_start`, `baseline`.
- **A spinning globe** replaces the pulsing dot in the activity line (meridians sweep while busy; still when idle).
- **Drawing tools moved from the map to a tray above the input**, opened by a Draw button at the left of the
  input (or the "Draw an area" chip). "Done" closes it. The map's top-right corner now belongs to the map key,
  which used to sit on top of the tools. On a phone the sheet still folds down while drawing, and the tray stays
  in view with the input.
- **The hint moved out from behind the panel**: on desktop it sits at the foot of the map, centred on the part
  the panel doesn't cover; on a phone, at the top. It carries Cancel while drawing and "Delete shape" when a shape
  is selected (the toolbar's select and delete buttons went with the toolbar).
- No ids in progress or activity lines ("Fetching heritage data for Area 1", not "Fetching D2").
- Tested: headless Chrome `scripts/browser-run-card.mjs` 63 checks at desktop and phone sizes (tray, Cancel,
  Done, hint clear of the panel, Delete on a selected shape, progress block with estimate and step, globe, no
  ids, progress gone and the time on the card), all unit suites.

## 18 Nov 2026 (20:00): inside-the-area option for area screens; the settings gear (Rob)
- **Area screens default to the area and its surroundings** (unchanged: fetched out to the wider band). Rob asked
  for the option to keep a screen within the polygon. Two ways in, one idea:
  - **On the run card (any area screen):** a switch, "Area and surroundings | Inside the area only". Inside uses
    the evidence already fetched (distance 0 = inside or touching the edge), so it's instant and free; the map dims
    everything outside the area, the rings go, the slider hides, and "Re-assess inside the area" rewrites the flags
    for the inside only (one model call, as the slider's re-assess). Switching back returns to the last distance.
    Chosen over asking up front: the default stays fast to start, and the person can compare both views of one run.
  - **Asked for in words** ("only inside the block"): `screen_site` takes `extent: "inside"` (areas only; a point
    or line is screened with its surroundings and the run says so). The run fetches only inside (within 0 km), so
    it's quicker on big areas; the analyst is told the surroundings weren't screened and to put that in the gaps;
    the card says so and has no switch (nothing outside was fetched). The record carries `extent`.
- **Settings gear** (panel header; a dialog; saved in the browser): the Esri licence and non-commercial switches
  (the existing `tobler.esriLicence` / `tobler.nonCommercial`, read live, so they apply to the next search);
  units (kilometres, miles, nautical miles: display only via `js/units.js`; cards, slider, rings, scale bar and
  shape cards convert; the analyst is told the person's units and still measures in km, giving both); shape
  colour (four presets chosen away from the findings' theme colours, plus any colour; map, drawing tool and
  page follow; errors now have their own fixed red); your own Anthropic key (kept for the tab only, as before;
  this is its first UI in the workspace). Basemap choice and web search left for later.
- Tested: 4 new unit tests (inside-only run, inside ignored for a point, re-assess inside, units); headless
  Chrome `scripts/browser-run-card.mjs` now 41 checks at 1280×820 and 390×844 (scope switch, re-assess inside and
  back, mask and rings, an inside-only screen, settings: miles, colour, Esri switch). Live in Rob's desktop-app
  browser (Haiku, real atlas): a 4 km² box round Linlithgow Palace screened as 20 MW solar (6 flags, 287 findings
  to 20 km); "Inside the area only" left 9, dimmed the outside and re-assessed in 37 s (5 flags); miles and the
  colour applied; settings put back afterwards. Fixed from that: after re-assessing inside, the distances line
  read "near 0 · close 0 · wider 0"; it now says the flags are for inside the area only. Seen, not changed: whole-sea
  and regional layers (North West European waters, "Eastern Scotland") count as "on site" for an onshore box.

## 18 Nov 2026 (19:00): NTR skill 3.4-draft live (Rob approved)
- Changes: start from the baseline; named biodiversity sources (national protected areas, EEA/Natura 2000, WDPA
  only when switched on, IMMAs, coral, MARPOL, national critical habitat; search for IBAs and EBSAs); KBAs "not
  available under licence" once, with what was checked instead; a cross-border (transboundary) flag under context
  with confidence rules and the "indicative, no legal standing" line; weak evidence (unnamed, attribute-less or
  whole-sea scoring layers) at low confidence unless the score shows the risk; non-commercial and boundary data rules.
- Smoke tests (Haiku, real atlas): Rosebank 88 s, 6 flags incl. the UK–Faroe boundary at 10.7 km (medium, traced);
  Bonga: the carousel offered the candidates (GEM answered this time), then the screen found Bonga Southwest Aparo
  at 7.7 km and Bonga North at 24.8 km as neighbours, FIRMS hotspots at 21 km, and the ProtectedSeas layer now low;
  Linlithgow solar 89 s, 6 flags (loch on site, Bo'mains Meadow 1.1 km, Firth of Forth SPA/Ramsar 3 km, cumulative
  solar, schools). Seen: Linlithgow Loch also used as "land" evidence; the analyst said the CDDA licence wasn't
  recorded; HES heritage still failing in the atlas.
- The disclaimer wording stays as drafted (live since late morning) until Rob changes it.

## 18 Nov 2026 (evening): non-commercial data switch; place finding keeps namesakes (Rob)
- **Non-commercial data off by default, like Esri's.** New licence class rule (`licenceBlock` in `js/licence.js`):
  "No commercial use" and similar now classify as non-commercial; such layers are left out of `find_data`,
  `get_data`, `find_features_near` and `find_place` unless the browser setting `tobler.nonCommercial` is "yes"
  (the settings gear will carry it, beside the Esri switch). Each search says what it left out and why. The licence
  rule now applies to the near-feature and named searches too; before, only `find_data`/`get_data` applied it, so
  Esri-licensed layers could come through `find_features_near`. The WDPA baseline layer shows as "not checked
  (non-commercial licence)" unless switched on. `NON_COMMERCIAL=yes` for `try-requests`.
- **Place finding keeps namesakes.** Bonga: the field search accepted outlines only, so Global Energy Monitor's
  field points were skipped and only the ministry's Bonga Main came back. Now fields (and wind farms) prefer
  outlines but accept points, outlines sorted first; for kinds global trackers hold (fields, plants, mines, wind)
  the search asks a second batch when only one layer matched. Live: Bonga 4.4–6.2 s with four candidates when the
  GEM layer answers; Jackdaw 2.1 s, unchanged; Linlithgow Loch 4.8 s (stops at the first match). The carousel
  (`offer_choices`) already exists; the skill offers it when several candidates fit. Not yet seen end to end: the GEM
  layer failed in the atlas on two of three tries ("tile 0_0 unreadable"; request filed).

## 18 Nov 2026 (17:00): fixes from Rob's Bonga log
- **Multi-part outlines.** Bonga Main (Nigeria's ministry layer) is a MultiPolygon; the drawing tool takes single
  shapes only, so `make_place` failed and the analyst fell back to a pin (a 77 km² field screened as a 5 km circle).
  Now the drawing tool holds the largest part and the place keeps the rest (`extraParts`); the place, the map, the
  card, edits from chat and screening use the whole outline; the card notes "published in N parts". Map fill
  layers take MultiPolygons too. Browser-tested headless: a two-part outline draws whole and survives a chat edit.
- **A mistyped id isn't a gap.** The analyst passed a candidate (C1) to `get_data`; the run listed "C1" as a
  source not checked. Now only real datasets and feature searches count as checked or not checked.
- **No land in reach.** Offshore with the coast beyond the wider band (Bonga: 124 km), the first message says
  onshore receptors are out of reach, so the analyst doesn't search for settlements or list them as gaps.
- **The log explains the card.** Baseline checks (boundaries and baseline layers) now appear in the session log and
  in "How I worked this out", marked baseline; the run's flags, checked list and gaps go in the log too.
- Seen, not fixed: the analyst flagged "fishing-protection area overlaps site" from ProtectedSeas' global Level of
  Fishing Protection layer (one unnamed polygon, no attributes shown; the layer scores 1–5 and covers whole seas),
  probably a false flag. The global WDPA in the atlas says "No commercial use" (as does WDPA's own licence): the
  EMODnet WDPA baseline layer carries the same underlying terms. Both raised with Rob.

## 18 Nov 2026 (late morning): screening baseline in code, boundaries, disclaimer (Rob)
- Rob: KBAs aren't the only biodiversity source, and a site near an international boundary is an NTR (effects spill
  over). Split agreed: **catalogue** names the must-check layers (`catalogue/trusted.json` "baseline"), **tools** fetch
  and measure them in code before the analyst starts, **skill** says what they mean (draft 3.4 sent to Rob first).
- Baseline layers (each tested 18 Nov at Rosebank, Mars and Linlithgow): WDPA via EMODnet (European seas and coasts
  only), EEA nationally designated areas (CDDA) and Natura 2000 (EU, not UK since 2021), IUCN Important Marine Mammal
  Areas, UNEP-WCMC coral reefs (tropics), MARPOL special areas, NOAA critical habitat (US). Each applies by box and
  setting ("sea" = offshore or coast within the wider band). Licences recorded with "check before commercial use"
  where the terms aren't open. Baseline datasets get B ids so the analyst's D ids don't shift.
- Boundaries (`js/boundaries.js`): other countries within the wider band from Natural Earth (Tobler's reference;
  onshore that's the land border), maritime boundary lines from VLIZ Maritime Boundaries v12 (CC-BY 4.0 per
  marineregions.org, though the atlas record says "contact VLIZ") with the territories either side and line type.
  Every boundary feature carries the caveat: indicative, no legal standing; VLIZ data isn't for legal,
  resource-exploration or navigation use. No maritime call when there's no sea within reach.
- The first message lists what the baseline found ("Already checked by the run…"); the run record keeps
  `baseline` and `disclaimer`. A boundary named by its territories traces to the line.
- Disclaimer (`js/disclaimer.js`, draft wording for Rob): on the run card and first in every run download; later
  exports and the PDF use the same text.
- Smoke tests (real atlas, Haiku): Rosebank flags the Faroe–UK treaty line at 10.7 km and the Sponge Belt at 20 km;
  Mars flags loggerhead critical habitat on site, no boundary in reach; Linlithgow picks up 59 nationally designated
  areas from the EEA layer. Heritage at Linlithgow still weak (HES layers fail in the atlas; request open).

## 18 Nov 2026 (10:30): FIRMS key on the live Worker
- Rob's live screen reported NASA FIRMS "API key missing". Cause: the Worker's last good deploy (17 Nov 18:34) came
  before `FIRMS_MAP_KEY` was a repo secret, and the two deploys after it (20:06, 20:07) failed their live FIRMS check
  because the secret was still empty. Redeployed (push under `worker/`): the key loaded and the live FIRMS check
  answers 200. Same deploy: the Worker accepts 1–5 days, NASA's limit (was 1–10). Lesson: after adding a repo secret
  the Worker needs, push under `worker/` (or run Worker deploy) and read the log.

## 18 Nov 2026 (05:10): chip, tagline, delete on the card (Rob)
- "Screen for risks" chip live: it fills "Screen <place in focus> for risks" (or "Screen " with no place) and waits
  for Send. Tagline: "Your geospatial screening analyst." Shape cards get a small trash button (deletes the shape
  and greys the card, as the map's delete does), so shapes the analyst made can go without the map tools.
- Tested headless at desktop and phone sizes: chip text with and without a place, delete removes the shape and the
  place, no page errors.

## 18 Nov 2026 (early): step 4 core — sealed NTR runs and the run card
- **Rob's calls (asked first):** the slider re-sorts evidence instantly and flags are re-assessed on tap (one model
  call on the stored evidence, no new fetching); one "show findings up to" slider, not three band handles (bands
  change in chat); smoke tests only, no IFC rerun; core first (out-of-date marking, tray and settings next).
- **Sealed runs (`js/ntrrun.js`).** `screen_site` (conversation tool) starts a run: its own `runTurn` loop with the NTR
  skill in the system prompt, the fence rule, and only `get_place`, `find_data`, `get_data`, `find_features_near`.
  Its tools get their own host: the only place is the site footprint, nothing can be built or renamed, and findings
  go into the run instead of the map. The conversation gets a headline (counts, top flags, what failed); detail
  through `get_run`. The conversation no longer loads the NTR skill itself.
- **Fetch once, to the wider band.** The run raises `get_data.within_km` and `find_features_near.radius_km` to the
  wider band (max 50 km) whatever the model asks, so the slider works inside what was fetched.
- **Run record = GeoJSON FeatureCollection** with a `tobler_run` member (schema `tobler-run/1`): skill and version,
  model, times, site (how found, confidence, anchor source, footprint, setting, asset, stage), distances with
  reasons, method line, flags, checked, gaps, the model's own checked list, usage, past assessments. Features: the
  site (role site) and every feature the tools returned (role evidence) with fid, theme, distance, band, dataset,
  publisher, licence, checked time. Downloadable from the card; the export schema builds on this.
- **Traced evidence.** Each evidence item the model gives is matched to a fetched feature (name, then dataset and
  distance within max(0.5 km, 15%)). Matched items take the fetched distance, band, dataset, licence and date;
  unmatched ones are shown as "not traced to fetched data" (regional knowledge is honestly untraced).
- **"What was checked" comes from the tools**, not the model: each `get_data`/`find_features_near` result is
  features (n), none in dataset, or not checked with the reason.
- **Scale-aware distances (`catalogue/distances.json`, `js/distances.js`), a draft for Rob:** near/close/wider and a
  footprint radius per asset type and setting, with size rules (solar under 5 MW smaller, 100 MW+ wider; wind near =
  10 × tip height, at least 1 km; mine 20 km²+ wider; thermal 500 MW+ wider; offshore wind 1 GW+ wider) and a reason
  shown on the card. The person's own distances win; wider is capped at 50 km (the tools' reach). Points are screened
  as a footprint circle, said on the card.
- **Run card:** flags first (confidence chip, theme swatch, risk, nearest distance), opening a flag picks out its
  evidence on the map; slider with the nearest finding per theme; flags whose evidence is all beyond the slider are
  dimmed; "Re-assess at X km" when the slider differs from the distance the flags were written for; distances and
  why; what was checked; gaps; show on map; download. Showing a run replaces other findings on the map.
- **NTR 3.3-draft:** distances and footprint come from the run when it gives them; method otherwise unchanged.
- **Tested:** `test/ntrrun.test.mjs` (11, atlas and model faked); `scripts/browser-run-card.mjs` in headless Chrome
  at 1280×820 and 390×844 (scripted model and atlas, outline basemap): 20 checks pass, no page errors.
- **Smoke tests (real atlas, Haiku, `try-requests`, 18 Nov ~05:30):** Rosebank (57 s, 6 flags, 43 evidence features;
  pipelines on site, wrecks at 1.9 and 2.4 km, Faroe-Shetland Sponge Belt at 20 km, all traced), Linlithgow Palace as a
  20 MW solar farm (116 s, 6 flags; Linlithgow Loch on site, Bo'mains Meadow 1.1 km, St Michael's Hospital; heritage
  layers not checked because HES fetches fail in the atlas), Mars (44 s, 5 flags; some evidence untraced because the
  model named leases by tool id). Fixes found on the way: (1) Haiku thinks by default and the thinking counts against
  the 8,000-token cap, so big screens were cut off before the JSON: the run now asks for a compact result and short
  thinking, and if the result is cut off asks once for the JSON alone from the same evidence (dropping signed thinking
  blocks); the card says so. (2) NASA FIRMS now accepts 1–5 days (was 10): trusted.json and `get_data` default to 5.
  (3) `find_data` with a concept that finds nothing searches the words alone (wrecks are tagged seabed habitat).
- **Seen, not fixed:** slow screens on busy onshore sites (Linlithgow 7 rounds, 427 evidence features); evidence
  named by tool id stays untraced; the analyst sometimes passes a stage the person didn't give.
- **Not done yet:** out-of-date marking when the site is edited; the places-and-runs tray; settings; per-receptor
  distances in the skill. The "Screen for risks · soon" chip is unchanged (public text: Rob's call).

## 18 Nov (late evening): the workspace is the front page (Rob's call)
- `workspace.html` → `index.html` (asktobler.com). The earlier IFC agent page (was `index.html`) → `lab.html`; the lab results page (was `lab.html`) → `lab-results.html` (Rob chose this over `agent.html`).
- `workspace.html` stays as a tiny redirect to `/`, keeping `?query` and `#hash`, so old links and future share links still land.
- Links updated: About in settings → `lab-results.html` and `lab.html`; the results page's "Try the agent" → `lab.html`; the agent page now links to the results, the tools page and the workspace.
- `scripts/stamp.mjs` now stamps `index.html`; `scripts/browser-run-card.mjs` loads `/`. `noindex` header unchanged.
- Tested: `npm test`; browser checks 73/73 locally; redirect locally; live in Rob's desktop-app browser (front page is the workspace, no console errors, About links right, all four pages 200, `/workspace.html` redirects). Not tested: a real phone.

## 18 Nov (late evening): from Rob's Miri log
- **No candidate ids in front of the person.** Picking from the choices sent "Use C29: Miri (…)" as the person's message. Now the person sees "Use Miri (OpenStreetMap contributors)."; the analyst gets that plus a note with the candidate id and to build it as the person's choice (`match: named_place`), so it doesn't search again (it did in the log, and then said "Your C1 isn't in this search's results" although C1 was still there). `send(text, forModel)`; the log keeps both (`user`, `sent`).
- **No ids in place names.** The analyst named a place "Miri city (OpenStreetMap C29)". `placeName` drops candidate ids (and a bracket holding one); the place still answers to the analyst's own wording (`given`), so its next call finds it. The `make_place` name description says no ids or sources.
- **Countries only clipped at the edge.** Miri Division came out "across Indonesia, Malaysia and Brunei" (it borders both, and 1:10m borders clip its edge), and the analyst then told Rob the outline was probably wrong. `countrySplit` samples a grid over the area: countries under 2% are `touches_at_edge` ("in Malaysia, touching Brunei and Indonesia at its edge"). 20–60 ms on big areas. The screening baseline (`boundaries.js`) is unchanged and still sees every country touched.
- **Scale bar below the zoom buttons** (MapLibre stacks bottom controls upwards, so the scale goes in first).
- Tested: `npm test` (new cases in places and workspace tests), `browser-run-card.mjs` 73/73, new `scripts/browser-choice.mjs` (pick message, id to the analyst, scale bar position).

## 18 Nov (night): run card gaps grouped; wide areas "around the site"
- **Gaps in three groups** (`js/gaps.js`): "Couldn't check" (sources the tools couldn't check, first, unless the analyst already named them; then the analyst's lines about failures and things not checked), "No data" (nothing published or in the catalogue for it here), "Caveats" (everything else). Sorted by wording in code, so the analyst's output and the skill are unchanged. The summary reads "Gaps: 3 couldn't check, 1 no data, 1 caveat". The run record keeps `data_gaps` as written.
- **Wide areas the site lies within are "around the site", not "on site".** A polygon that contains or touches the site and is at least 1,000 km² and 200 times the site's area (`aroundSiteKm2` in `js/datatools.js`) gets `surrounds: true` and band "around the site" in the run record; `get_data` marks it `around_site` with its area and a note; the baseline summary says "(around the site: a wide area it lies within)"; the screening analyst is told such areas aren't findings on the site and to mention one only where being inside it matters (a large protected area, a MARPOL special area offshore). The card counts them apart ("The site also lies within a wide area: North West European waters"), leaves them out of "nearest per theme", and evidence and map pop-ups say "around the site". They stay on the map, faint, and still go to the analyst. Thresholds are a judgement: a large real designation the site sits in (a national park, a marine park) is labelled the same way, which is accurate.
- Tested: `npm test` (new `test/gaps.test.mjs`; ntrrun test now has MARPOL's NW European waters around the field), `browser-run-card.mjs` 77/77 (grouped gaps, the wide-area line, map counts).

## 17–18 Nov 2026 (overnight): cartography, step 3 closed
- **Findings by theme** (`js/findings.js`): biodiversity green, land and livelihoods ochre, Indigenous Peoples
  violet, cultural heritage pink, community health and safety blue, operating context slate; red stays for the
  person's site. Checked with the dataviz palette validator (lightness, chroma, normal-vision pass; green/ochre in
  the CVD 6–8 band, so the key and labels carry the theme too). The analyst tags each search with a theme
  (`theme` on `find_features_near` and `get_data`; NTR 3.2-draft says to); otherwise feature type or atlas concept
  decides, then "context".
- **Emphasis by distance from the site's edge:** on site or within 1 km strong, 1–5 km medium, beyond faint.
  Areas over 200 km² get an outline and the faintest fill and sit underneath; operating-context areas are quieter
  still. Labels only for features within 1 km and the nearest three per theme; tap a point or outline for its name,
  theme, distance and source. Dashed distance rings (1/5/20 km onshore, 2/10/50 km offshore) round the site searched.
- **Map key** ("On the map", top right; below the hint on phones, closed by default there): one row per theme with a
  count and a switch, and Clear. Rob's call to live with it for a day or two and revisit.
- **Corridor clipping:** `make_place` takes `clip { to, within_km }` (to within a distance of a feature, or to an
  outline). "A 1 km corridor along the M9 within 5 km of Linlithgow": 12.2 km² cut to 10.2 km², 25 s.
- **Labels:** source, project and supplier columns and short all-capital codes aren't taken as names (road numbers
  still are); descriptive fields (habitat, class, designation) are the fallback.
- **Turn speed measured** (model and tool time per round in the log and the replay): corridor 25 s (8 s model over
  4 rounds; was ~90 s), Rosebank screen 45 s (24 s model, 7 rounds), Linlithgow solar screen 28 s (16 s model,
  5 rounds). Slowest single searches 10–15 s (settlement and protected-area searches waiting on OpenStreetMap or many
  atlas layers). No further cuts needed now.
- **Step 3 closed.** Parked, with reasons: atlas name index and catalogue export (atlas chat); admin boundaries as
  places (OpenStreetMap outlines cover most asks); held-out confidence check and atlas-feature evaluation set (until a
  place-finding evaluation rerun is wanted).
- **Seen in testing, not fixed:** the analyst sometimes picks an odd theme (a place of worship as "indigenous",
  flood zones as "context"); the key opens on a desktop-sized load even if the window is later narrowed.

## 17 Nov 2026 (night): fixes from Rob's Rosebank test
- **Distances from the edge:** `find_features_near` measured from an area's centre; for areas and lines it now searches a
  circle covering the shape plus the radius and measures from the shape's edge (0 = inside), and reports `found` vs
  `listed` (nearest 15 listed) so counts don't drift.
- **Findings stay on the map:** features from `find_features_near` and `get_data` go to their own layer (orange,
  labelled by name) for the session; a later search never wipes them (before, one shared layer was replaced by each
  search, including empty ones). `show_on_map` fits the view to some or all findings, or clears them.
- **No ids for the person:** ids (C3, D2) are tool handles only; map labels are names. Place-finding 4.11.
- **Session log:** every turn's tool inputs and outputs are kept in the page (`window.toblerLog`) and can be saved
  from any "How I worked this out" ("Download the log"), so Rob can attach a log instead of pasting.
- **`get_data`** reports what the service returned for the box and hints when it returned nothing at all.
- **NTR 3.1-draft:** fetch out to the wider band (50 km offshore) then sort into bands; suspect the dataset when an
  expected layer comes back empty.
- **Atlas requests:** an NSTA "(WGS84)" pipeline record that points at *removed* pipelines (why Rosebank showed none);
  EMODnet layers held as WMS only with "licence not stated", though EMODnet offers WFS and CC-BY 4.0 (Rob's wrecks find).
- **Tested live:** Rosebank found and screened; "protected areas within 50 km … show them on the map" found 4 NatureScot
  features measured from the field edge (Faroe-Shetland Sponge Belt ~20 km) and fitted the map to them.
- **Rough edge:** layers without a name field get a poor label (e.g. "JNCC", taken from a source column).

## 17 Nov 2026 (late evening): NTR for the workspace, trusted services, licence rule, FIRMS
- **NTR split (Rob):** the evaluated IFC skill is frozen as `skills/ntr-screening-ifc` (method byte-identical; only the
  header name changed) for the lab page and the evaluation. A new `skills/ntr-screening` (3.0-draft) is the
  workspace skill: onshore and offshore, IFC themes kept as structure but not IFC's verdicts, and it says *what
  evidence to look for* (with search words) so the analyst finds the datasets itself with `find_data`/`get_data`.
  Few evaluations from here: smoke tests on hand-checked cases unless one adds real value.
- **Distances:** default bands per setting (onshore 1/5/20 km, offshore 2/10/50 km, the offshore ones a draft for Rob
  to correct); the person can change any of them in chat and the skill keeps theirs for the conversation. A settings
  editor comes with the run card in step 4.
- **Licence rule (Rob):** data under Esri's Master License Agreement isn't used unless the person holds an Esri
  licence (setting `tobler.esriLicence` = "yes" in the browser; the settings gear comes in step 4). Classes in
  `js/licence.js`: open, esri-mla, non-commercial, unknown (not stated), stated (other). `find_data` leaves Esri copies
  out and says how many; `get_data` refuses them. Open and trusted sources rank first.
- **Trusted global services (`catalogue/trusted.json`):** services Tobler calls directly (NASA FIRMS VIIRS and MODIS,
  because the atlas only has Esri's copy) and trusted publishers (NASA, ESA/Copernicus, NOAA, USGS, UNEP, FAO,
  GEBCO, EMODnet, national nature and heritage bodies…) ranked first among atlas results. Long term the atlas should
  carry a trusted tier (requested).
- **FIRMS:** `tobler-api` has `POST /firms` (sources allow-listed, box ≤ 400 square degrees, 1–10 days, CSV to GeoJSON,
  300 calls per visitor a day, NASA's error text never echoes the key). `get_data` on a FIRMS service asks all
  three VIIRS satellites at once. The key (`FIRMS_MAP_KEY`) wasn't visible in the repo secrets at the time of writing,
  so FIRMS is untested live; the deploy no longer loads empty secrets over ones set elsewhere.
- **find_place:** the catalogue also searches the name without kind words ("Mars platform" → "Mars").
- **Workspace analyst:** 14 rounds a turn (a screening asks many datasets); NTR no longer "coming soon" in the prompt.
  The "Screen for risks · soon" chip is unchanged (public text: Rob's call).
- **Blocked by the atlas (20:10 UTC):** `fetch_features` fails with "No dataset with id …" for nearly every dataset
  after the atlas's shard change (commit daf3023); requested as urgent. Replays after that are mostly "not checked":
  Linlithgow solar screen (settlements, schools and rivers found; SEPA flood, HES monuments, Hutton land capability
  not checked) and Mars (not found, because the NOAA platform layer couldn't be fetched).

## 17 Nov 2026 (evening): catalogue tools, confidence from the place, no false absence
- **`find_data`** (`js/datatools.js`): searches the atlas catalogue by words in dataset titles and publishers for an
  area (`find_datasets` with `text` and a bbox). One entry per title and publisher; fetchable datasets first; short
  ids (D1…); the Esri Master License Agreement is named and flagged for checking before commercial use. Retries once
  when the atlas says it's overloaded. When nothing matches it says what was searched and to try other words.
- **`get_data`**: fetches one dataset's features for a place's box plus a margin (`fetch_features` with `id`, `bbox`,
  limit 100), measures each from the place's edge (0 inside or touching; vertex-based, fine for screening), keeps
  those within `within_km` (default 0 for areas, 10 for points), nearest first (inside: nearest the centre), and puts
  them on the map as candidates. Returns a few key attributes (dates as ISO, ArcGIS epoch milliseconds converted),
  publisher, licence and the time checked. Picture-only datasets and failed services come back as "not checked",
  never as nothing found. Time-aware layers carry a note that they show recent detections only.
- **Confidence inherited:** a shape built on a place already on the map starts from that place's confidence (a
  drawing counts as high); offsets cap it at medium, failed checks at low; checks don't raise it. Mars: the 20 km
  circle was "low" because the anchor rules read the platform point as nothing specific.
- **No false absence:** the conversation prompt says never to claim data doesn't exist unless `find_data` searched
  for it, with the words and area; if no tool could check, say so. The "coming soon" line now offers the catalogue tools.
- **Areas for catalogue searches:** country aliases (United States, UK…); for countries spanning the date line
  (USA, Russia, Fiji, New Zealand) the largest part only, because the USA's box covered the world; common seas and
  basins by name (Gulf of Mexico/America, North Sea, Gulf of Guinea…); any other named area via OpenStreetMap;
  then the map view. This also fixes `find_place` with `kind` and `area`, which had silently searched nothing for
  "United States" and "Gulf of America".
- **Tested:** 8 unit tests (`test/data.test.mjs`, atlas faked); Rob's Mars conversation replayed through
  `try-requests` (Haiku, real atlas): VIIRS and MODIS found and checked, EFH 32 species areas inside the circle,
  failed services reported as not checked; after the area fix, Mars found in one search, 46 s and 11 s turns. Live on
  asktobler.com (desktop-app browser): "Put a 20 km circle round the Mars platform in the Gulf of America and check it
  for thermal anomalies" → high-confidence circle, NASA VIIRS checked, no detections, snapshot caveat given.
- **Known rough edges:** fetched features replace the map's candidate layer (two `get_data` calls at once show only
  the last); the analyst sometimes shows D ids to the person; NTR itself is still "coming soon", so "environmentally
  sensitive" is answered from whichever datasets the analyst picks, not from a written method.

## 17 Nov 2026 (evening): scope reset, Tobler is a screening tool
- After Rob's Mars test (the analyst wrongly said VIIRS isn't in the catalogue; the atlas holds 7 VIIRS datasets,
  including NASA's global thermal hotspots layer), Rob set the scope: Tobler is a geospatial screening tool, NTR first,
  area discounting after. Place finding supports screening. Speed and ease of use count as screening needs, so
  corridor clipping stays and the atlas name index is requested again.
- No tuning around the model; it stays one config setting. Quality comes from tools and skills.
- Modular: the atlas stands alone; tools stay in the page; skills are written to lift out (standard SKILL.md header,
  method in plain terms naming operations rather than Tobler functions, a short "Tools in Tobler" mapping, nothing about
  Tobler's screens). NTR's evaluated method stays word for word, or the evaluation is rerun.
- Next, in order: catalogue tools (find data, get data); confidence inherited from the anchor; never claim absence
  without a way to check; skills in the portable format; NTR on places; corridor clipping and turn speed; name index
  (atlas). Full list and the Mars test write-up in the plan doc's handover.

## 17 Nov 2026 (evening): Tobler's own Worker, tobler-api
- Tobler's Claude and atlas calls now go through `tobler-api` (code in `worker/`, see `worker/README.md`), not demo 1's `north-sea-geo-demo`. Switched in one line (`proxyUrl` in `js/config.js`); demo 1's Worker is untouched and still serves demo 1.
- Deployed by the **Worker deploy** Action on changes under `worker/`: tests, `wrangler deploy`, secrets loaded with `wrangler secret bulk` from the repo secrets, then a live check. Secrets used: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ANTHROPIC_API_KEY`, `ATLAS_MCP_KEY` (checked first with the harmless **Worker secrets check** workflow).
- The Worker's Anthropic key is `ANTHROPIC_API_KEY`, the same secret the evaluations use (it was the only Anthropic secret in the repo). One key, one spend limit in the Console; split later if page use and evaluation spend need tracking separately.
- Counters in a Durable Object (SQLite-backed, one per visitor per day plus one daily total) instead of KV, so the caps are exact under parallel calls. Visitors are keyed by a hash of the IP. Calls are counted before going upstream (simpler and tighter than counting after; failed calls count).
- Same limits as demo 1 (200 Claude calls per visitor a day, 5,000 in total, 2,000 atlas calls per visitor), as vars in `worker/wrangler.toml`.
- Allowed origins: asktobler.com, www.asktobler.com, pushpingeo.github.io, localhost:8000. Not asktobler.ai/.io (they don't serve the site).
- Only `system`, `messages`, `tools` and a capped `max_tokens` are forwarded to Claude, as before.
- `compatibility_date` 2026-08-01, because local workerd (Miniflare 4) doesn't support later dates yet. Miniflare 4 is pinned for the tests because the Miniflare that ships with the latest wrangler is a beta with a different options format.
- `index.html` (the earlier agent page) also reads `js/config.js`, so it moved to tobler-api too.

## 17 Nov 2026 (early hours)

- **Place-finding v4 evaluation (skill 4.2, atlas on, Overpass down throughout):** 46 of 48 described sites placed (v3: 43), median 2.46 km, 70% within 5 km. On the 42 sites both placed, accuracy is unchanged (74–76% within 5 km, 86% within 10 km). What changed is confidence: low now means worse (median 5.6 km, against 1.6 for high), and 14 failed checks pulled placements to low. Two high-confidence misses remained (Nachtigal 22 km, Kinguélé Aval 11 km). The atlas supplied 8 anchors; 15 of 84 feature searches failed.
- **Only tight checks raise confidence (skill 4.7).** A check within max(3 km, 35%) of a 250 km clue passes almost anywhere; a distance without a direction is a ring. Tight (tolerance ≤ 5 km) directional checks count 2, tight distance-only 1; high needs 2. Replayed on the v4 results: high goes from 11 sites at 1.6 km median to 5 at 0.7 km; Nachtigal drops to medium. Drawn from the same 48 sites, so it needs a held-out check.
- **Atlas layer choice:** national and intergovernmental publishers first, local bodies and unknown publishers claiming global extents last, up to 20 of the top 100 layers; pieces of one site within a layer merged; `fetch_features` can search by name inside a layer (atlas change, same night).

## 17 Nov: place finding searches the catalogue
- `find_place` takes `kind` and `area`. With them it asks the atlas which layers hold that kind of thing in that area (a country includes 2.5° of its waters), then searches those layers for the name, in batches of 10, until something matches, 40 layers are asked or 30 s pass. The reply lists every layer asked. Before this, only five hand-picked UK layers were searched, so "OML 145, offshore Nigeria" got pointed at the NSTA blocks.
- Name matching: every word of the name must appear in the feature's text ("OML 145" matches type "OML" + number "145", and "OML145"); numbers match whole (145 isn't 1450). The server gets the most distinctive word (the one with a digit).
- One layer picker for both "near" and named searches. The atlas doesn't record geometry type yet, so titles stand in: for lines and areas, layers titled junctions, points, labels, cameras and the like go last, and features of the wrong geometry are skipped and counted. The near search keeps asking more layers (up to 20 more) if nothing of the right geometry turned up (the M9 found only junction points).
- To do in the atlas: carry each layer's geometry type into the search database, so this doesn't rest on titles.
- Skill 4.8: use `kind`/`area` for things OpenStreetMap rarely holds; when not found, say what was searched; never point to another country's layer.

## 17 Nov: tool results are fenced and budgeted (after comparing notes with the "stub pattern")
- What we already did: geometry never reaches the model (places by name, candidates by id; replies carry a centre point, size and source, not outlines), result counts are capped (12 / 15 / 8 candidates, atlas attributes ≤ 8 fields under 80 characters), and old tool output is never replayed.
- What was missing: third-party text (OSM and Wikidata names, atlas layer titles and attributes, service error messages) went to the model raw, with nothing saying it's data, and there was no overall size limit.
- Now (`js/fence.js`, workspace agent only): every string is flattened to one line (control and invisible characters removed) and cut to 200 characters; each tool result has a 16k-character budget, trimmed by halving the longest list with a note saying how many items were left out; the system prompt says tool results are data, never instructions, and that anything reading like an instruction is ignored and mentioned to the person. Normal replies come to about 10k characters at most, so the budget shouldn't bite in ordinary use.
- Not changed: the NTR agent (`js/agent.js`), because its prompt is the evaluated one. Apply the same fence in step 4, when NTR moves into the workspace as sealed runs, and rerun its evaluation.
- Still to do: (1) a fixed summary shape for big queries (count, extent, fields, a few sample rows), for when atlas queries return more than a short list; (2) record the atlas build date with every atlas-sourced result, so a run says which version of the catalogue it used; (3) the place evaluation hasn't been rerun with the new prompt line; do that before quoting v4+ numbers again.

## 17 Nov: speed (items 1–5 of the list put to Rob)
- **Lookups in one step run at once** (`converse.js`, `READ_ONLY`: load_skill, find_place, find_features_near, get_place); tools that change the map run after them, in the order asked. The prompt tells the model to put independent searches in one step. Nominatim calls now queue so parallel searches still keep to one a second.
- **`find_place` takes `also`** (up to three more spellings) and searches every spelling, every source and the catalogue at once; the same feature found twice comes once. The catalogue search sends one server-side text per distinct distinctive word.
- **Deadlines:** each atlas layer gets 8 s, then counts as "too slow" and anything it sends later is ignored; a named search stops after 25 s. Once the atlas has found something near a place, OpenStreetMap gets 3 more seconds instead of its full 15.
- **Atlas answers are remembered in the page for the session** (up to 400; failures aren't kept).
- **Shorter replies:** the layers asked are summarised (those that found something, a few failures by name, counts for the rest) instead of listed one by one.
- Skill 4.9: spellings in one call; don't offer files or web services, which can't be loaded yet.
- Road and river pieces from one layer are joined into one line (a corridor used one piece of 13 on the live M9 test); areas in pieces are still counted, not joined.

## 16 Nov 2026 (night)

- **The atlas is a feature source alongside OpenStreetMap** (`js/atlasfeatures.js`). `find_features_near` asks both at once: the atlas finds layers with the right concept around the point (skipping layers flagged with an overstated extent), fetches from up to five, and the results are merged. Each source is reported as found, or "not checked" with the reason; a failed source is never reported as "none". The evaluation calls the atlas with `ATLAS_MCP_KEY`; the page calls it through the Worker's `/atlas` route, which doesn't exist yet (see `docs/worker-atlas-route.md`, for Rob), so on the live site the atlas shows as "not connected" until then.
- **Atlas features count as authoritative only when the publisher is a government or intergovernmental body.** A university's copy or a third-party summary counts like a gazetteer (medium until a check passes).
- **Holes in published outlines are filled, with the area it adds stated** (Beatrice: 2 holes, 0.06 km²). The map editor can't hold holes; before this the analyst swapped the outline for a circle of the same area and called it high confidence.
- **Checks spell out direction both ways** ("the site is 68 km NW of Lubumbashi; Lubumbashi is SE of the site"), after the analyst inverted one in a live test.

- **Place-finding skill v4: confidence is worked out in code (`js/confidence.js`), not chosen by the model.** v3 showed the model's "high" was less reliable than its "medium". The model now says how the anchor matched (`named_place`, `name_and_type`, `type_near_clues`, `name_only`, `settlement_or_region`, `none`) and passes every distance clue as a check; the tool measures each check from the place it built (pass if within max(3 km, 35%) and, beyond 2 km, within 45° of the stated direction). Rules: authoritative layer or the place the person named → high; Wikidata/OSM by name and type, or right type where clues point → medium; settlement, region, name only → low. Any failed check → low. Medium rises to high with one passing check (two for a type-only match). Offsets and points for large features cap at medium. A "name and type" match that is actually a village is treated as a settlement (the Sierra Rutile case). The thresholds are first guesses, to be judged on the v4 evaluation, not tuned to single sites.
- **Overpass from GitHub's runners:** a probe (`scripts/probe-overpass.mjs`, workflow `overpass-probe.yml`, no API cost) found all three public servers timing out on a trivial query at 14:13. The evaluation now probes before it starts and records the result and the count of failed feature searches in its summary, so a run without OpenStreetMap can't be mistaken for a method result.

- **Welcome panel copy v2 (Rob's text).** "Soon" chips answer in the conversation without calling the model, so tapping them costs nothing. "Draw an area" switches the map to polygon drawing and, on a phone, lowers the sheet so the map is free. Example quote marks are drawn by CSS, so the example is sent exactly as written. All three "soon" chips get the dimmed, dashed style for consistency. The tagline is indented to line up with the title text; on a phone it stays hidden, as before.

- **Scale is worked out, in Rob's order.** The request first (the analyst passes `scale` to `make_place` only when the words say it and the shape doesn't show it), then the shape's size (unchanged thresholds: up to ~50 km local, up to ~1,000 km regional), then the zoom level for a drawn point (a point has no size, so it takes the width of the map view when dropped). The card's tooltip says which. The project summary now gives the map view's width, so the analyst knows the scale being looked at before there's a place. Points found from words with no stated scale stay local. Place-finding skill 3.2 says this.

- **Version stamps from file content, through the import map.** `scripts/stamp.mjs` gives every module, the stylesheet and every fetched file (skills, catalogue, reference data) a `?v=` from a hash of its content, written into `workspace.html`. Only files that changed are fetched again, and each module resolves to one stamped URL so none loads twice. `npm test` fails if the stamps are stale, so run `node scripts/stamp.mjs` before pushing. The page itself is still cached for up to 10 minutes by GitHub Pages; that's the remaining window for a mix of old and new, and nothing in the files can close it. `index.html` and `tools.html` keep their hand-written `?v=m2b` stamps for now.
- **Direction change (from the plan):** step 3 is places through the atlas; NTR moves to step 4; GIS file drop and web services move to phase 7; scale is derived (request, then geometry size, then zoom), never asked.
