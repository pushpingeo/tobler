# Accounts and privacy: how invariant 7 is built

*Moved out of `CLAUDE.md` on 21 Dec 2026 (the docs diet, H24), text unchanged unless marked. `CLAUDE.md` keeps the rule; this file keeps how it's built and run. When the build changes, change it here.*

The rule itself is invariant 7 in `CLAUDE.md`. The entry as it stood on 21 Dec:

7. **Signed out, nothing leaves the browser; signed in, the account keeps what it holds** (Rob, 17 Dec ~22:28;
   replaces "the person's files are read as little as the job needs, and kept no longer", 13 Dec). *Tested in part:*
   I7 (the file readers make no network calls), `test/auth.test.mjs`, `test/accountlogs.test.mjs` and
   `scripts/browser-signin.mjs` (signed out with "Share my sessions" off, no request to Tobler's servers carries a
   place; with it on, only the session log does, with no account id; signed in, the log carries the account's id).
   - **Signed out (the public tier):** Tobler works in full, as today. Places, runs and files stay in the browser;
     nothing is stored on Tobler's servers except what the person chooses to share with Copy link. No sign-in is
     needed to try it.
   - **Signed in:** the account's places, their full run records and pinned answers are kept on Tobler's servers for
     that account, as made (WGS 84, never simplified), under the account's retention policy, until deleted. Moving
     work from the browser into the account is offered once, with a yes; never both live. *Built 18 Dec (step 5, the
     preview only):* the place store (`web/accounts/places.mjs`: D1's `places` index and `tuples`, R2 `tobler-places`
     for bodies and full run records (made by `r2-places-setup.yml`), compare-and-set on the version; tobler-web's `/places`), the page signed in
     (`js/ws/accountsync.js`, `js/accountplaces.js`; signed in, the browser project isn't saved) and MCP keys on an
     account (`mcp/accountdesk.mjs`: the desk is the account's newest 50 places; the old desk copied in once, logged).
     *Built 18 Dec (step 6):* on sign-in the browser's projects are offered in once, in one card (`js/browsermove.js`,
     `offerMove` in `js/ws/accountsync.js`); moved ones are marked in the browser and never opened again; a "no"
     is remembered per account, and Settings → Account asks again. *Step 7 (18 Dec):* a marked copy is deleted from the
     browser only after a signed-in load has read the account back and found the place and every one of its screens
     (`cleanMoved` in `js/browsermove.js`, the same SHA-256 the server names a record by); anything not moved or not
     confirmed stays, and `account-local` is never touched.
   - **Which account a page is for** (F158, 25 Dec): the session is a cookie every tab shares, so the page names the account
     it loaded with on each request (`js/accountfetch.js`, header `x-tobler-account`, "none" signed out) and tobler-web
     refuses when the session is another's (`accountRequest` in `web/accounts/auth.mjs`, the one way a route asks who's
     asking: 412 `other-account`, 401 `signed-out`). The name only refuses; the session alone grants. A page that loaded
     signed out logs and shares as nobody, whoever has signed in since. A request with no name is served as before, for
     pages open across the deploy; requiring it is a later step. Tests: `test/otheraccount.test.mjs`,
     `scripts/browser-state.mjs` S4.
   - **A site changed on two devices** (F161, 26 Dec): a save that meets a newer version is joined to it by the page
     (`js/sitejoin.js`, called by the tracker in `js/accountplaces.js`) and sent again against that version; the server still
     only compares and sets. Analyses, archived analyses, layers, projects and status are joined without asking. The site itself
     (outline, name, note, how it was made) goes whole to the side that changed it; changed on both, the account's stands and
     the page asks (`js/ws/keptwork.js`). Deleted elsewhere (410), nothing is sent as new. Tests:
     `test/changedelsewhere.test.mjs`, `scripts/browser-state.mjs` S3.
   - **A page being left** (F160, 25 Dec): signed out, what isn't saved yet stays in this browser as a short-lived note
     (`js/handover.js`: outlines, names and the person's notes, no analyses), put into its browser project and removed by the next load.
     Signed in, no note: it goes to the account at once (`leaveAccount` in `js/ws/accountsync.js`), by the same rules as
     an ordinary save.
   - **Files, either way:** read as little as the job needs; a file's bytes are never stored, only the place made from
     it (its geometry, how it was made, the file's name). GIS files (shapefiles, GeoJSON, KML, a GeoPDF's map) are read
     in the page; only EPSG codes and registry lookups go to the Worker. **Through MCP** (Rob, 5 Dec) the host passes
     the file as given (`site_from_file`); Tobler's own reader places and measures it on Tobler's server, and only the
     site made from it is kept (a file not yet used waits on the key's desk without its bytes). The host never
     converts or measures it. A **document** (a PDF report) may have its text sent once, with the person's yes, to the
     model through the Worker's reading route (`js/docread.js`, `POST /v1/read`) to extract the site, what's proposed
     and what it says, each with its page; what's used is kept with the site, the document and its text nowhere.
     A **map figure** (V1) is placed in the page and its bytes go nowhere. If the person asks for it to be read, one picture of that one page
     (a JPEG made by `js/figurecopy.js`) goes once, through `POST /v1/figure`, to the model, which copies what's printed on it; the names it
     copies are looked up in OpenStreetMap's place search, as the ask says. Tobler keeps the picture nowhere, and neither the page nor the
     Worker logs it. What was copied, whether it was checked and what the person changed are kept with the site (`origin.figure.copied`); they
     don't go to the analyst, the session logs or a share link. The preview only, until ten new figures have been run.
     Geometry from a document is built by code from coordinates checked against the page, never by the model
     (invariant 3).
   - **Secured-service data is never stored, signed in or out, with one exception** (Rob, 18 Dec 06:44): signed in, a
     place made from a secured service is kept in the account (its outline, how it was made, the service's name, never
     its address or token) once the person says yes. Runs that read a secured layer stay in the browser, and session
     logs keep such a place without its shape. (`keptSecured` and `refuseBody` in `web/accounts/places.mjs`; the yes
     is asked by `js/ws/accountsync.js` and recorded as `origin.service.kept_yes_at`.)
   - **Session logs** (while "Share my sessions" is on, the default, said where it's switched): kept 90 days to
     improve Tobler. They hold what was typed, what the analyst did, and the outlines of the places used, as made;
     never a file's bytes, a document's text, a figure's picture or the values copied from it, or an API key. Signed in, they carry the account's id, and deleting the
     account deletes them. *Built 17 Dec:* each place a turn used goes as its own entry, outline as made (`js/sharelog.js`
     `placesUsed`, `placeEntry`; MCP: `loggedDeskCall`); where accounts are open the page logs through tobler-web's
     `/logs`, which adds the account's id from the session and hands the entry to tobler-api's `Accounts` entrypoint
     (`web/accounts/logs.mjs`); D1's `log_days` says which days an account wrote on, and `forgetAccountLogs` deletes them
     (called by account deletion). A secured service's place goes without its shape. **Someone's own location** (Rob, 2 Jan
     2027, U29): a site made with "Use my location", or built on one (`origin.device`), is never logged. Once one has been
     on the page, that page load's turns go as `privateTurn` (what ran, its time and cost; no words, names or results) and
     no site's outline goes; an MCP call that names one logs the tool and whether it worked. It's saved as any site is.
   - **Deleting a site or project** (Rob, 20 Dec; `web/accounts/erase.mjs`, the one owner): the
     library's Delete (asked in `js/ws/confirm.js`; `W.erase`) erases it from the account at once: the D1 row becomes a
     nameless tombstone (so no stale tab or MCP write brings it back; 410 to its owner, and a browser's moved copy is
     then dropped), every R2 object under `p/<id>/`, and the share links noted with it (`share_links.place_id`; a
     `gone/` marker makes the link say it was deleted). The card's bin and the map toolbar's (Rob, 1 Jan, U28; they erased at once before), the analyst's removals, a rebuilt place's replacement and any
     caller that doesn't say are soft: hidden at once, erased by tobler-web's daily run after 7 days. The bin and a removal asked for in words have an
     Undo on the page, and the share links go when the site is erased; `restorePlace` (`POST /places/<id>/restore`) is the one way back: the owner's, inside the 7 days. Signed out, the
     site and its screens leave the browser record. Long links, links made signed out and session logs can't be called
     back; the confirm says so.
   - **Deleting an account** deletes its places, records, keys, pinned answers, the share links it made and its
     session logs. *Built 18 Dec (step 7, the preview only; Rob's yes ~11:02):* Settings → Account → Delete my
     account…, confirmed by typing the email, immediate (`js/ws/accountdelete.js`; tobler-web's `/account/*`,
     `web/accounts/deleteaccount.mjs`). A job that picks up where it stopped (D1 `account_deletions`, no email; the
     preview's daily cron finishes it): every R2 object under each owned place (deleted places' tombstones too), tuples and rows;
     links in D1 `share_links` (noted by `/runs` signed in and by MCP for keys on an account; older MCP links found by
     the key's name in R2's metadata; older web links can't be traced and expire in 90 days); key rows are deleted
     (21 Dec; they were revoked markers while `mcp/keys.json` could still revive one); sessions, sign-in tokens, the `users` row.
     **Session logs wait for the next release** (the release's log store has no `forget()`): until then only the
     account's `log_days` rows and its deletion row (the random id) remain. The browser keeps what was never confirmed
     moved, unmarked, and `account-local` as an ordinary project unless the person ticks it away.
