# Decisions log

Judgement calls made while building, newest first. Bigger product decisions live in the plan doc (`tobler-workspace-plan.md` in the claude.ai project).

Entries from before the evening of 15 Dec 2026 are in [`docs/decisions-archive.md`](decisions-archive.md) (moved 8, 14, 16, 21 and 22 Dec 2026 to keep this file short for new chats), apart from work package R (30 Nov), which code still points to. Nothing was changed in the move. Older entries move there in batches; search both files for an old date.

## 25 Dec 2026 (~19:45): kept work, and a page left open under another account (F158; branch `state/kept-work`)

- **The fault:** the session is a cookie every tab shares, and the page never said whose sites it held. With Bea's page open and another tab signed in as Carl, a site
  drawn on Bea's page was saved in Carl's account, and his list of open sites was replaced by hers. Reproduced through tobler-web's own sign-in, desktop and phone.
- **The fix:** the page names the account it loaded with on every account request; `accountRequest` (`web/accounts/auth.mjs`) refuses when the session is another's.
  How it's built: `docs/accounts-and-privacy.md`. The account in the path was the other way: harder to forget, but it breaks pages already open and every route.
- **The architect (Fable, before the build) changed it:** 412, not 409, which three callers read as "changed elsewhere"; the refusal is thrown, so the save stops before
  it uses up an Undo or a deletion; the account is fixed at load, since `/auth/me` is asked again later; a page that loaded signed out says so, so its session log and
  its links aren't put against whoever signs in next. Not taken: tabs telling each other by BroadcastChannel (the page asks on coming back to the tab instead), and
  reloading by itself when nothing is unsaved.
- **The page keeps the work and tries again;** nothing goes into the browser's own store (invariant 7). The first version said so out of sight, up the conversation,
  with every check green; the picture showed it. It's brought into view now, and the check looks for that.
- **With it:** `flushSave` said "saved" signed in even when the account hadn't answered; it now says what happened.
- **`browser-state` drives two pages at once.** Three steps fail on listed faults (F159 to F161) and print `KNOWN`; a fault that's fixed fails the check until it's taken off.
- **Left:** a request with no name is still served, for pages open across the deploy. Requiring the name comes later. No model input, check or source changed: no gate.

## 25 Dec 2026 (~18:35): five fixes that can change an answer (F134, F153 to F156; Rob's yes by card)

Gate `easy-answers-uk-2026-12-25`: 65 of 65 with a check, no regressions. It ran before the licence fix, which only touches the map sheet's words.

- **F153: a site from a file is held to the accuracy the file states** (`statedAccuracy` in `js/fileimport.js`): the plan's and the conversion's together, the
  worst layer's where a site joins several. Before, none reached `js/relation.js`, so every file site was taken as good to 2 m. More features near the edge of such a
  site will read "along the boundary". Not counted: how far simplifying a very detailed outline moves its edge (the site's steps say it).
- **F134: the map's view is a hint in a name search** (Nominatim's `viewbox`, not `bounded`), where nobody named a place to look near or a country, and the view is
  under 75 degrees wide. Tried live on fourteen searches. Through MCP there's no view, so nothing changes.
- **F154: the corrector changes a number where it was read,** and puts right every wrong count in a sentence, not only the first. The same text as the old code on
  all 5,554 stored passages.
- **F155: the map sheet reads licences by `isOGL` and `classifyLicence`.** Five of 74 kept licences read differently; none loses its credit.
- **F156: the analyst reads each kind's nearest in the card's own figures and units.**

## 25 Dec 2026 (~17:30): two cold reviews (bugs in the newest code; duplicated and dead code), and what changed

- **Two Fable reviewers, no project history, read-only.** Every fault they claimed was run or read again before it was touched. Six bugs claimed, six real;
  one suggested fix was not taken (below).
- **The figure panel could stick for good** when a step was taken while the last one was still working: clicking the line while the bar was looked for, clearing the
  bar, turning the page during a read. The worker had one place for an answer, so a second question lost the first. Each question now has a number its answer
  carries, and stopping the worker fails whatever is waiting. While a figure is being placed its fields are locked. `browser-figure` plays an impatient person: four
  of its new checks fail on the old code.
- **Links in a record are http or https only** (`js/weblink.js`): a made-up share link could put a `javascript:` address behind a link in the contamination report.
- **Two files dropped quickly:** the later one wins, whichever is read first. **Undo while Tobler is working** says to try again, where it did nothing.
- **One home each:** "a, b and c" (`js/words.js`, thirteen copies), a text's id, base64url and the config hash (`js/hashes.js`), planar area (`js/measure.js`
  `planarAreaKm2`, three copies; it takes the run's own order of adding, so sums are the same to the last bit), the longest list (`js/arrays.js`), `KEPT_DAYS`, `PER_FLAG`.
- **Gone, used by nothing but their own tests:** `suggestQuery`, `pickLayer`, `coverageWords`, `nearestByTheme`, `sheetLink`; by nothing at all: `pageArea`, `hasFigures`,
  `inPicture`; 53 unused imports. A lint of all 223 files found no undefined name.
- **Not taken:** "a reply with any question in it never moves the page". It would stop "Dale Lane is 72 ha. Shall I screen it?". The case it was for ("I can't tell
  whether you mean North Field") appears in none of 6,010 stored replies.
- **`browser-study` had failed since midday** (not from this work: it fails on the code before it too). It looked for the old contamination report's
  words; the new report holds the same linkage, and the check now reads it there.
- **Left for a design, because they change words people read:** about ten places write a distance their own way (0.457 km is "457 m" in some and "460 m" in others), and the
  map sheet reads licences by its own rules (it prints the UK licence statement for Canada's, and doesn't notice a non-commercial one).

## 25 Dec 2026 (afternoon): a site from a map figure, a trial on the preview (V1, v5 step 1)

- **What it is:** drop, paste or pick a PDF, PNG or JPG; type a place near it and the printed scale or the scale bar's length (click the bar's two ends if code
  can't find it); turn the page if it's on its side; click the site's line; see the outline on the map with how good it is; keep it as a site or be told why
  not. No model. `FIGURES` in `js/config.js` is "preview", so asktobler.com shows none of it even once v5's code is there.
- **The tracer is in `js/`,** the PDF's own lines and the picture both, with the Python's outcomes on every scored reading. The colours had to be OpenCV's
  whole-number Lab: the fit's own `lab()`, one out in one pixel in eight, changed how two compressed copies were refused.
- **Three faults found in the tracer itself, Python and js alike, by clicking where the scorer doesn't.** Fixed in the Python first, then here. (1) Great North
  Road, two pixels off: ground between a cable strip and a field's edge taken in. Now more than 25 line widths of the line dividing two areas both called
  site is refused. (2) A click on the ring round a cut-out handed over the cut-outs. Now one piece of the same line going a third of the way round is refused,
  unless it's the map's own frame. (3) A click half a pixel off a thin line read nothing: the page tries once more from the line's own middle, within 4
  pixels, never from another line beside it. **Cost:** parcels drawn side by side with the line between them are refused.
- **My calls, for the look of it or safety:** a screenshot with a bar and no printed scale is judged as if at 96 dots an inch (the strictest) and its accuracy
  claimed as if at 200 (the loosest); most of the outline must lie on the part of the page that was matched; a picture's colours are read as
  the file has them, not through its colour profile (Mac screenshots carry one).
- **A cut-out is filled when the site is kept,** as for any site file (F68), and said before and after. **Not in this version:** taking a piece away, filling a
  cut-out by choice, a printed grid setting the position, a line drawn along the map's edge.
- **The site is held to its accuracy:** `origin.crs.accuracy_m` is set, so "on the site" allows for it (`js/relation.js`). A GeoPDF's site still doesn't set it.
- **Vendored:** `planarMitre` added to the Turf bundle's own entry (the same JSTS already in it); the bundle rebuilt byte for byte before the change.

## 25 Dec 2026 (~12:00): the new contamination report is the report, with the old map pictures on (V7, V3)

- **Rob, by card and in the chat:** the new shape replaces the one before; the old map pictures go on asktobler.com with v5, and the National Library of
  Scotland is asked after, with a link as the example. He knows the licence isn't settled (some layers may be non-commercial) and takes the risk.
  `OLD_MAP_PICTURES` is "on"; "off" is the one step back, and the report links to the maps instead. **asktobler.com changes only at v5.**
- **The credit claims no permission.** It said "Reproduced with the permission of the National Library of Scotland", which the library hasn't given. It now
  says "Map images: National Library of Scotland, maps.nls.uk", with a test. The licence words on the old-maps check in `catalogue/config/uk.json` still
  carry the old phrase: a licence record, so left for the library's answer.
- **The report before** still opens with `?shape=before`, offered nowhere, so a fault can be compared. It goes once v5 has been out a while.
- **A study made on v4 opens in the new report.** Tried on three stored ones (their shapes put back, the findings' with stand-in positions).
- **Not tested:** a real phone, Safari, a real v4 share link.

## 25 Dec 2026: the screening skill, trimmed (4.9-draft); the conversation prompt left alone

- **Merged (Rob's yes by card):** screening skill 4.9-draft, the 24 Dec ablation's trim: rules that were dead in a sealed run, already code, or said
  two and three times are out or said once (22.0 KB to 18.2 KB). Nothing about offshore, Indigenous Peoples, restricted registers or any one market
  was touched: not being exercised by the gate isn't evidence. Gated in all four markets, one run each, no regressions; the country gates report only.
  It saves no tokens that a run can see. The reason to do it is one home for each rule.
- **Not merged:** folding the conversation prompt's "never work it out in your head" bullet into the measure bullet. Its one held-back follow-ups run
  was worse than main's prompt the same morning on every line that moved. One run, so perhaps chance; but the fold saves 139 characters and nothing
  measurable, so there was nothing to set against it. Two changes travelled on one branch and no single eval reads both: they got a verdict each.
- **Help pages:** `constraints-screen.html` and `flags.html` read against the trim; nothing it changed is described on either. `flags.html` now names
  twelve required checks: the Dutch nature network was missing from its list (it is required in the Dutch configuration, and was on the other page).
- **Not tested:** a second run of any gate; the skill offshore, through MCP or in a desk study; nl-5.
- **After the merge:** a UK gate on main as merged (65 of 65 must facts with a check, no regressions) is the new baseline, and one real screen ran on the
  preview with the preview's API serving 4.9-draft.
- **Three conversation bullets tried as cuts, none merged (Rob's choice by card, then "leave the prompt alone").** Each is already said by its tool's
  description (searches in one step; offered layers; `show_guide`). `show_guide`'s bullet out alone changes nothing; out with the other two, "what can I
  do here?" got no guide card 10 times in 10, so that cut was withdrawn. With the other two out every eval held, but the model loaded the place-finding
  skill first far more often and a run cost about 15% more: the shorter prompt was the dearer one. Leave-one-out can't see rules that cover for each
  other; run the set you mean to ship. Branches `rules/three-cuts` stay, unmerged; the rules eval's held-back set is unspent.

## 25 Dec 2026: the page follows a reply that names one site, when no tool was called (F130 step 2)

- **The rule** (`siteAfterReply`, `js/currentsite.js`): a turn that called no tool at all, whose reply names exactly one open site (by any name it
  answers to, written as the page writes it), in a sentence that isn't a question, and states no other open site's size. Then that site is current. Anything
  else leaves the page where it is. Design and the review: `claude/reply-follows-design-2026-12-25.md` in the claude.ai project.
- **It reverses "not from the model's words"** (the first design, 24 Dec), for this one case. The reason then was that code can't tell what the person
  meant; this doesn't try to. It reads which site the answer already on the screen is about. A wrong answer takes the page to the wrong site with it, so the
  two agree and the mistake shows.
- **Why not leave it to the prompt:** the follow-ups eval's d2.1 and d2.3 were right exactly when the turn before called a tool (18 of 20 on today's
  prompt, 0 of 10 on a reworded one), so any wording change could lose them. **Why not "names one site" alone:** on 4,500 stored replies that put the page
  right 174 times and wrong 16, all comparisons ("X is the biggest, at 140 ha. The Whitburn area is 64 ha"). With the size guard: 130 right, 0 wrong.
- **From the architect's review, all checked in the code first:** every name a site answers to counts (alias, given, former), so "North field" with
  "Area 2" is two sites; case as written, so a site called "Site" isn't found in "the site" (cost: 1 of 131 on the stored replies); the figures are read by
  one reader with `M2_PER`'s factors (`areasIn`, `lengthsIn` in `js/units.js`), which the eval's marker now uses too (same result on 17,645 stored
  replies); a line's length counts as its size; a tenth of a hectare of rounding is allowed; the log line says `by: "reply"` or `"tools"`.
- **Not taken:** requiring the site's own size (it would fit the eval's questions, all about size, more than the rule); widening past "no tool at all"
  to turns whose tools named no site (`load_skill`, `find_data`): not measured yet.
- **Measured before the merge:** follow-ups, development set, two runs: today's prompt 250 and 252 of 265 (251 to 256 before: no change); with the
  prompt's `work_on_site` sentence taken out, 251 and 253 (239 and 238 before). Every move the rule made in six runs, 53, was to the right site. Held-back
  set, once: the page on the right site 225 of 225 (212 before), answers on the wrong site 0 of 180 (5 before). UK gate: 65 of 65 must facts with a
  check, no regressions (it runs no conversation, so none was expected). `browser-flow` has a no-tool conversation.
- **Known limits:** a reply about the current site that names only the other one, with no figure ("same county as Dale Lane"), moves the page. A rounded
  figure ("about 60 ha" for 64) escapes the size guard. Neither seen in the stored replies.
## 25 Dec 2026: an eval for the conversation rules no eval exercised (evaluation only)

- **`scripts/rules.mjs`**, with cases in `tobler-skills` `eval/rules/`: 14 of the conversation prompt's 28 bullets were never called for by the
  follow-ups eval, so the December ablation could say nothing about them. Development and held-back sets, both written before any run; marked by code.
  What it showed is in the claude.ai project (`claude/rules-eval-2026-12-25.md`). Rob's yes to merge by card, 25 Dec. No product code, prompt or skill changed.
- **Marked by code, not a model,** so a figure can be traced to a tool call or a word in the reply. **The price:** two marker faults only reading real
  replies found (a denial inside "not that…"; `find_place`'s `also` as several searches). Both corrected in the marker, with tests; the cases weren't touched.
- **What's real and what's faked** is at the top of the script. Name searches run the real `find_place` over a canned OpenStreetMap answer, so places are
  built and shown by the product's own code; the alternative, a faked `find_place`, would have needed faked candidates for every later tool.
- **The ablation's scripts came with it** (`followups.mjs --variants`, `scripts/prompt-rules.mjs`, `replay-gate.mjs --model`), from `ablation/2026-12`.

## 24 Dec 2026 (late): a part of a file is the part, for every read of the OpenStreetMap copy (F137, F138)

- **The door never answers a part-file request with the whole file** (`hosted`, `web/worker.js`). Asked to keep a file, Cloudflare drops the Range from its first
  request; over 512 MB it can't keep it, and the first asker got all of it. The door now drops such an answer unread and asks the bucket again without keeping, and a
  path seen to be too big (by that, or by any answer's length) isn't asked to be kept again in that isolate. If the bucket itself sends the whole file: 502.
  **The alternative was a list of big files** in the door: it would go stale at each release, and the answer itself says the same thing.
- **The reader does the same from its side** (`js/wholerange.js`): a 200 to a request that named a Range is cancelled, never read, and asked for once more; twice is
  an error. So an old door, or any other one in the way, can't make a phone download a gigabyte.
- **Every read of the copy goes through it** (F137): the FlatGeobuf bundle is built with `wholeRanges` as its `fetch` (`scripts/vendor/flatgeobuf-fetch.mjs`, injected by
  `scripts/build-vendor.mjs`). It was the figure's worker only, by replacing that worker's global `fetch`; that's gone. The bundle rebuilt byte for byte before the change.
  **The alternative was a `fetch` option on the reader:** the library has none, and a hook that's set from outside is state.
- **Can change an answer:** a read that failed in Chrome now succeeds, so a check that fell back to Overpass, or read "not checked", reads the copy.
- **Seen before the fix, Chrome, six British places, four reads each of minor roads and of buildings:** 10 of 48 failed ("Offset is outside the bounds of the DataView"),
  one of them the first read at a new place. After: 0 of 48, with the same feature counts wherever main had an answer. WebKit (macOS and Linux runners): 0 of 48.
- **Seen on cold files:** main's page through the live door took 46.6 s and 703 MB for a 0.4 km box in Wisconsin; the branch's reader through the same live door
  4.0 s (Ohio; WebKit 3.4 and 4.5 s, Arizona), the whole file refused each time. The branch's door, asked range-first with Cloudflare's real answer behind it: 1.0 s (Pennsylvania).
- **`scripts/live-osm-reads.mjs`** is the check: a real browser, its cache on, no routes. In the nightly against the preview, six British places (Rob's yes by card, 24 Dec).
- **Merged on Rob's yes by card, 24 Dec.** Gate `osm-reads-uk-2026-12-24`: 65 of 65 must facts with a check, no regressions.
- **On the preview, 24 Dec ~23:35, the door on Cloudflare itself:** asked range-first for Virginia's buildings (861 MB, cold), 206 and 13,000 bytes in 0.7 s. Chrome there: cold
  Washington and Georgia 3.0 and 2.5 s; six British places, 48 of 48 reads. WebKit there (macOS and Linux runners): 52 of 52, cold Illinois (958 MB) 4.0 and 2.6 s. No whole
  file sent for a part anywhere. The timing page, each kind twice in one Chrome session: 20.6 and 31.3 s, then 20.4 and 30.1. Two real screens near Gorebridge in one session:
  every OpenStreetMap read from the copy. **Not tested:** a real phone, Safari itself, Firefox. asktobler.com keeps both faults until its next release.
- **Before the merge, what couldn't be tested:** the door on Cloudflare itself. Keeping happens only on asktobler.com's own addresses (workers.dev answers DYNAMIC), so a
  version's preview address can't show it; here the door ran in Node with the live door standing for Cloudflare.
- **Approximation:** none in a measure. The door's memory of big files is per isolate, so a new one may waste one cancelled ask.

## 24 Dec 2026 (evening): placing a figure made fast (V1, step 4)

Design and results: the project's `claude/figure-fit-js-design-2026-12-24.md`. Still not wired to the page.
- **The heavy arithmetic is our own C** (`scripts/wasm/figuresearch.c`, compiled by clang to `js/figuresearch.wasm`, 41 KB; Rob's choice, 24 Dec; no library).
  The search, the blurs and the two pictures of the map are in it; what to try, what a peak is, and the refusal rule stay in `js/`. The JavaScript
  versions are gone, so there's one of each. `test/figurefast.test.mjs` holds the C to OpenCV's blur, to the Fourier sum and to a plain correlation written out.
- **The scales, rotations and scores are the ones the rule was fixed on.** What's new is how they're computed: the ground is cut into tiles that suit the
  processor's cache, and its spread under the figure is worked out once a scale (turning the figure doesn't change it).
- **Scored against the js/ of this afternoon:** the same accept or refuse on all 16 figures (same pixels, and Chrome's own drawing) and on all 105
  must-refuse cases; every position the same to 3 mm. That one is a nearly blank page, where single precision shows.
- **Time, desktop Chrome in the workspace, nothing else running:** 14 to 39 s a figure, median 25 (it was 36 to 223, median 103, drawing and grid included).
- **Memory:** the matching holds 78 to 244 MB, known and given back. The whole tab's peak fell only a little on ordinary figures (four measured), because the map page
  and the browser's own leftovers are most of it, and from 1.7 to 1.3 GB on an A1 sheet of line work: `undrawn` no longer has pdf.js build the page's drawing list twice.
- **`figure-time.html`** times a made-up figure, drawn from OpenStreetMap near Linlithgow, on whatever device opens it. Linked from nowhere, sends nothing.
- **Approximation:** the blurs are now single precision (they were double inside, single outside). Up to 3 mm on the ground; it changed no verdict.
- **Chrome can hand back part of what was asked for** (found on the live timing page; F137): for our files over 512 MB (minor roads, buildings), a request that starts
  where a cached one did but runs longer comes back cut short, under a header that says it's whole. `js/wholerange.js` counts the bytes and asks again past the
  cache. Only the figure's worker and its timing page use it. The checks read those files the same way without it: a change to every check's reader waits for Rob.
- **It needs WebAssembly's vector instructions** (Safari 16.4, March 2023, or later). There's no slower way round for an older browser: it would stop with an error.

## 24 Dec 2026: placing a map figure, in the browser (V1, step 3; Rob's two choices by card)

Design: the project's `claude/figure-fit-js-design-2026-12-24.md`; what the fit does and why: `claude/figure-to-boundary-design-2026-12-21.md`. Not wired to the page.
- **A port, not a new method.** The Python it was worked out in stays the reference, in `tobler-skills`; the same runner scores both. Plain JavaScript,
  no new library. The random halves are numpy's own and the downhill simplex SciPy's, so the refusal rule (version 1, fixed) means here what it meant there.
- **Rob's choices:** the picture is at most 3,400 pixels along its long side on every device (an A1 sheet at 200 an inch is 31 million, too many for a
  phone); both the Python's pixels and the browser's own drawing are scored, and the browser's counts.
- **Everything heavy is in one worker,** reading OpenStreetMap included. The worker file sends its own COEP header (`web/_headers`): the workspace is isolated.
- **The plane is `js/measure.js` `plane()`,** equal-area, where the Python used a transverse Mercator: centimetres apart over a figure. A printed grid goes to
  WGS 84 through `js/nativeread.js` `toWgs84`. `definitionFromCode` now gives the projection forwards too (`project`), on the grid's own datum.
- **`osmSnapshot` has an `around` option, for this alone:** take what the copy holds where the box runs past its outline. Without it Riverside, by Lake
  Ontario, couldn't be matched, nor any site on a coast. A check never passes it: there, ground the copy lacks has to read "not checked". A kind whose
  file the copy lacks (minor roads in Victoria) is left out and named in the record. Fewer lines weaken a match; the refusal rule judges how much.
- **pdf.js's own decoders for JPEG 2000 and JBIG2 pictures are in** (`js/vendor/pdf-wasm/`, with their licences; Rob's yes by card), fetched only when a page
  holds one. A picture that still can't be drawn is refused as that, not as "nothing matches": pdf.js leaves one out without an error.
- **`js/figureground.js` is on the invariants test's list of who may read `capped`** (Rob's yes by card): a sample can't place a figure, so it's refused.
- **Scored, 24 Dec** (15 figures with something to match, one without): the js/ and the Python give the same accept or refuse on all 16 and on all 105 must-refuse
  cases. On the same pixels 13 of 15 are within half a metre of the Python; the other two (1.4 and 4.2 m) took a different frame. On the browser's own
  drawing, all 15 are within 5 m of it, and 10 of the 11 with a known position are inside the pass mark, as in Python. 36 to 223 s a figure in desktop
  Chrome, too slow to ship; how to speed it up is Rob's next choice.
- **Approximations:** tilt looks only at lines within 7° of level or upright (same tilt as the Python on 32 pictures, to 0.1°); where two edges of a frame tie,
  the first is taken (numpy's order was arbitrary, and changed the frame on two figures). Either can move a position by a few metres, inside the pass mark. On a
  nearly blank page (six lines) the method drifts by 1 to 2% in scale, in both versions; no real figure tried is like that.

## 24 Dec 2026: one current site, settled in code, and removing in words is confirmed (F130, F132; Rob's ten rules, by card)

Design, with the architect's review and what changed: the project's `claude/current-site-design-2026-12-24.md`.
- **The measure first** (`scripts/followups.mjs`; the conversations are in `tobler-skills` `eval/followups/`): follow-ups with the right site known, on
  the real model, outside data faked, marked by code. On the right site and only it: development 60% before, 96% after; held back 67%
  to 96%. The page on the right site: 53% to 98%; 47% to 94%. No site is lost without a yes. The held-back set was run once on the new version, totals only.
- **Which site is current after a turn** is `js/currentsite.js`: what the analyst says it went to (`work_on_site`), else a site made in the turn, else
  the one site its tools worked on. Two, or none: no change. Not the model's words, and not the person's read in code. The page
  moves once, as the turn ends (`followTurn`, `ws/chat.js`), unless the person chose a site by hand meanwhile (`setFocus` counts those: `by`).
- **The analyst is told three facts it lacked:** what `[in focus]` means (the prompt); which way each other site lies from the current one, by code,
  left out when their boxes meet; and that the person has just chosen a site by hand.
- **`currentSite()`** (`ws/places.js`) is the one answer to "which site?" for the header, chips, tabs and tools. The fallbacks (the newest, the first
  in the list) are gone: after a removal or a close, the most recently used site left is current.
- **Removing in words** a site that's drawn, loaded or accepted is asked by name first, held in code apart from held runs. The next message settles it. Undo sits beside
  the reply until a reload. Signed in, `restorePlace` (`web/accounts/erase.mjs`) lifts a soft delete inside its 7 days. The card's bin and the library's Delete are as they
  were: asked by name, erased at once, no Undo (Rob, 20 Dec).
- **Not tried:** the architect's thought that a wider `get_place` could do `work_on_site`'s job. The named tool reads plainly in a log, returns `get_place`'s answer, and the figures left little to gain.
- **The map goes to the site too, when it's out of sight** (the same day; half of rule 4, brought forward by Rob's card): three of the four testers who replayed the
  journeys had the header on one site and the map on the other. "Out of sight" is the site's middle off the map or behind the panel.
- **Every page is now bundled in `npm test`** (`test/pagebundles.test.mjs`): a name declared twice stopped the workspace starting while 159 of 159 tests passed.
- **Approximation:** a direction is between centres, to eight points. It can't change a measured answer; it can decide which site "the north one" is when two lie nearly side by side.

## 23 Dec 2026 (~19:20): what the old maps weren't read for, and which sheets exist (F127, V7; Rob, four choices by card)

- **What the service said and Tobler dropped** (F127): the kinds nobody looked for on each edition, and how many squares of the area were
  read, had no sheet, or weren't checked. An edition with no sheet here at all came back "complete" and the report said "no past use found
  on this map". Now carried on `maps_read` to the check's line (`mapGapsOf`, `js/statement.js`), the report's captions, the link and the AI.
- **A none stays a none** where the six-inch maps, read for every kind, show nothing: the line and the opening say what the later maps
  weren't read for, and the study's conclusion doesn't change. Rob's choice by card (the stricter reading would hit nearly every clean site in a Scottish town).
- **New kinds have plain words;** a feature drawn without a label is "Unlabelled quarry or pit", not "(no label)", and still never joins another.
- **One edition can be several sets of tiles** (the English 25-inch, one a county): all are drawn, the set with the nearest past use on top.
- **The sheets** (`js/sheetindex.js`; Rob: a sentence and a table at the back; the sentence sits above the pictures, not under them, or it spilled onto a page of its own, the site itself only, a link per sheet, looked up
  when the report opens). A sheet is matched by its own id through the library's index of each seamless layer the lab read, never by years.
  Nothing from the index is stored, and it follows the pictures' switch, so asktobler.com never asks for it.
- **Approximations:** the index's outlines are taken in WGS 84 as its server gives them, so a sheet edge along the site's edge can fall either way
  (no answer reads it). That each tile set is drawn from the sheets in the index of the same name is inferred, not confirmed by the library, and it has holes.
- **A real study at Birkenhead** (the preview) showed a sheet in the index with no picture in the layer. So where any of the area wasn't read, or holds
  no map, a sheet of that edition is "can't say", never counted as read; a blank picture says why it's blank.
- **Measured:** 20 reviews at each development site on one evening's records, old code and new: no decision moved by our code. dev-3 went from
  likely to possible on the old code too, because the lab now files a yard 40 m off as a council yard. UK gate clean; merged on Rob's yes.

## 23 Dec 2026 (~19:00): the first simulated user, and what it found (Rob)

An agent with a goal and no knowledge of our rules used the preview: Edinburgh, a site, a second site, back to the first, a solar check
on "the other one". The first try hit F128 below; the second finished. Every answer was about the site it meant.
- **Asking for another site in words doesn't move the page to it** (F130): the check ran on site 2 while the header, card and buttons
  stayed on site 1. The analyst wasn't fooled ("how big is it?" gave site 2). `siteInFocus` can't see this: every part of the page agreed,
  on the wrong site. So a played conversation is read against the person's words, not only against "agree".
- **Seven more the same evening** (~20:00). Going to another site in words never moved the page (5 of 5), and a question later gave an answer
  for the wrong site; "the other one" deleted a shape just drawn (F132). Evidence and draft rules: `claude/journeys-2026-12-23.md`,
  `claude/conversation-rules-2026-12-23.md`. The script now holds one browser open, so it can be a phone, reload and load a file.
- `scripts/journey.mjs` keeps the tester's hands and eyes for the next ones. Nothing about the flow is changed yet: the rules are Rob's.

## 23 Dec 2026 (~18:30): one huge shape froze the page for good (F128, called F126 in the commit; found by the first simulated conversation)

A made-up consultant drew a site west of Edinburgh and asked "what's near this?". The page never answered again.
- **Cause.** NatureScot's "30 x 30 Dissolved Protected Areas" is one shape of 3.1 million corners, 3,322 outlines and 1,428 holes (50 MB).
  `esriToGeoJSON` tried every hole against every outline: about 2 s a hole, so some 50 minutes on the page's one thread.
- **Fix** (`js/esrijson.js`): smallest outline first, stopping at the one that holds the hole, and a box rules an outline out before its
  corners are walked. 3 s on that shape. **Same answer:** identical on 155 real polygons from that conversation and 20,000 random
  ones, so no gate was run.
- **Tried** on the local page with the live model: the same question answered in 18 s. **Left (F129):** drawing that shape still holds
  the page for some seconds, and the map isn't moved to the site that was asked about.

## 23 Dec 2026 (~17:45): a click that finishes a shape no longer reaches what's under it (F125, Rob)

Rob: he searched for Edinburgh, drew his own site inside it, and Tobler stayed on Edinburgh.
- **Cause.** The new site took the focus, then lost it: the drawing tool goes back to "select" as the shape finishes, before
  MapLibre hears the same click, so the "not while drawing" guard let the click through to Edinburgh.
- **Fix.** A click that began while drawing belongs to the drawing (`drawingClick`, `js/ws/map.js`), and every click handler on the
  main map asks it. A site file's features and the point groups had no guard at all; they have it now.
- **The check.** `scripts/site-in-focus.mjs` asks the header, the active card, the working set and the analyst's summary which site
  they're on; `browser-flow` fails unless all four agree after each step (50; 10 fail without the fix).
- **Not decided here:** what happens to a suggested place once the person draws their own; showing on the map which site is in focus;
  telling the analyst what `[in focus]` means. Played-through conversations come first.

## 23 Dec 2026 (~17:00): which records make a contaminant linkage is settled in code (F119, F123, F124; Rob, by card)

The same records gave different answers from run to run. Rob chose, by card: code opens each linkage and rates it; the AI writes
it up and never drops one. Its doubt line is kept in the record, not shown (Rob, after measuring: mostly true of any record).
- **The rule** (`js/linkages.js`; its numbers in the profile, `linkage_rule`): a strong source opens one if it could be within 250 m,
  its position's accuracy allowed for; a medium one if it's within 250 m as measured; a weak one never alone. One kind, one linkage.
  A strong source on the site or within 50 m makes it likely, at medium confidence where the position is rough.
- **How strong:** the old-maps lab's own `concern`; landfill, mine waste and US Superfund sites strong (my call for Superfund); a landfill's
  waste permit strong; every other source check medium. In a search area nothing is likely, because the outline isn't known.
- **The AI is shown every record** by kind (it had the nearest three of each check), with kinds in plain words (`js/kindwords.js`). Those words
  also reach the screening's permitted-sites line. The source's words are code's: "depot garage tank" had become "old fuel tanks".
- **At most six are written up;** any more are named in the record. A coal mining zone and old shafts are one matter.
- What the AI raises outside the rule is set aside and kept on the record, unless it rests on a layer the person brought in.
- A study numbers its evidence in the plan's order, so the same records read the same to the AI.
- **Measured** by judging one set of records many times (`desk-gate.mjs --repeat`): figures stay in the private repo and the project.
- **Known limit (Rob: merge, source it later):** 250 m is UK practice, so a US Superfund site further off opens nothing (F126).

## 23 Dec 2026 (~14:00): the contamination report's sources, licences and attribution are one list (Rob)

Layout only; no answer changes. The new report named each publisher under Sources, then again under Attribution.
- **One entry per publisher** (`sourcesOnce`, `js/report.js`): its layers, their licence, then its own statement word for word. A plain credit
  is dropped because the entry already says it; the Open Government Licence line is said once, without repeating the publishers.
- A statement shared by several publishers, or by one not listed, goes after the list, never dropped (tested).
- **Only the contamination report's new shape.** The screening report and today's contamination report still have both lists.

## 23 Dec 2026 (~13:00): a letter for each place, a number for each linkage (Rob's second print)

Layout only. "1, 2" on both quarries named the linkages, not the places, so the map told him nothing.
- **Each place a linkage names has a letter** (`places`, `js/deskreport.js`), the same on page 1, both maps, the close-ups
  and the table. A number is only ever a linkage. A letter with no room on the map is said so in the key.
- **A linkage's title shows both ends** ("Old quarries → Dryfe Water SSSI"), so two from one source no longer read the same.
  The word stays, being the guidance's own (LCRM), with a one-line meaning above the list.
- **North arrow:** 60% on old maps, 45% on close-ups (`arrow_scale`); other maps unchanged.
- The "Not checked" table no longer leaves its heading alone at the foot of a page.

## 23 Dec 2026 (~11:00): the contamination report after Rob's first print (Scoop Hill, V7)

Layout only; no answer changes. Rob printed a 57 km² site from Safari. What he saw, and what was done:
- **Both quarries said "1" though linkages 1 and 2 rest on them.** A map label took the first finding that names a
  feature. This report's maps now show every number ("1, 2"), as the dark badges its list uses. Other maps keep the first.
- **Numbers on the old map were hidden.** Rings were drawn over them. A past use is now a ring drawn by `mapsheet.js`
  (`ringed`), with its badge above it, off the map's own words.
- **A big site's old map can't be read.** Beyond 1:10,000 the site-wide picture names each past use, and up to four
  that a linkage names are shown again at 1:5,000. Any left out are counted in words.
- **Titles at the paper's edge on later pages.** Safari doesn't repeat padding across printed pages. There, the page
  carries the margin (`safariMargins`) and the footer prints once, at the end. Checked by forcing that route in
  Chromium; real Safari is Rob's to confirm.
- **Found on the live preview:** a shared link dropped the old maps' marks and said "No past use found" beside eight. Links
  now carry a desk study's past uses on old maps (map, years, tile); a link made earlier says they weren't carried.
- **Polish:** today's masthead, rule and QR code; bigger site map; tables start with a capital; the back pages follow on
  without a forced blank.

## 23 Dec 2026 (~08:30): the contamination report in the reports' new shape, with the old maps (V7, V3)

- **What** (`js/deskreport.js` says it, `js/deskreportview.js` draws it). The answer and the linkages; the site today; the site on each old map
  edition; what was found and who to ask; the same method, sources and licences as before. On the preview it's offered beside today's
  report (`?shape=new`); today's is the default until Rob has compared them.
- **Rob's choices (cards, 23 Dec):** code writes the opening and the AI explains each linkage; every edition read gets a picture, found on or not.
- **The pictures** come straight from the National Library of Scotland's tiles, warped into the run's grid as the basemap is. One setting
  (`OLD_MAP_PICTURES` in `js/config.js`) turns them off; "preview" keeps them off asktobler.com until the library answers.
- **Nothing lists the editions or the kinds of land use:** they're read from the record (`maps_read`, new on the check). An edition with no
  record near the site has no tile address yet: asked of the lab.
- **Judgement calls.** A linkage that cites no source a check found reads "Not mapped"; today's report gives the distance of whatever it
  cites, a school's included. On the maps a number goes only on what a linkage names. Pictures reach about 125 m round the site; what's
  further out is in the table. Tobler hasn't checked how well the library's maps fit today's grid, and the page says so.
- **Can it change an answer?** No: the page only.

## 23 Dec 2026 (~08:15): the desk study's decision is settled in code (F119; Rob's choice by card)

- **What.** A linkage raised decides it; with none, a source check left unanswered makes it "insufficient evidence". The skill (0.5-draft) says
  the same, so the summary matches. As before, with no source record readable at all it's "insufficient evidence" whatever was raised.
- **Replayed over the 15 baseline runs:** dev-4 reads "possible linkages" every time (it was two and one); nothing else moves. The rule was
  seen on these sites before it was chosen.
- **What it means in Scotland and Wales:** a site with nothing found reads "insufficient evidence", because landfill can't be checked there.
- **Can it change an answer?** Yes, on purpose.

## 23 Dec 2026 (~08:10): one works on several map editions is counted once (F87; Rob's choice by card)

- **What** (`js/identity.js` rule 5, `labelGroups`). The same printed words on two editions within 200 m are one works; 100 m for plain words
  ("Old Quarry"). Two labels of one edition stay two unless they're on one spot (30 m). Every label stays in the record.
- **Where the distances come from:** the lab's Scottish data, same words, nearest match. 25-inch to six-inch: median 79 m, 91% within 200 m
  (2,711 pairs). 25-inch to post-war: median 47 m, 87% (703). Plain words match neighbours as often as themselves beyond about 100 m.
- **The plain words are a list.** A word that isn't on it makes a label a name, held to 200 m; a category's own words are always plain.
- **Tried on dev-3:** 31 rows to 25. The analyst's line now says each works' kind and years, which it never had.
- **Can it change an answer?** Yes: counts of past uses where several editions were read (Scottish towns today).

## 23 Dec 2026 (~08:00): England's permits are named by their site, with what they are (F118), and the desk study's list is put right (F117)

- **Why.** Both Environment Agency permit layers were named by the permit number. The analyst read "673978 0.02 km" and "Bm4201ie", with nothing
  to say which was a waste site; one desk study swapped them.
- **What.** The name is the publisher's own site name: `Installation_Name` (on 6,330 of 6,333 records) and `LIC_SITE` (18,841 of 19,092). The
  number stays in the record. A binding can now list the fields to `say` beside a name, and only the analyst's line reads them:
  "Whitehaven Skips & Services Transfer Station (75kte HCI Waste TS; Revoked)". Generic, not a permit rule.
- **Judgement call:** the publisher's words are shown as they are, abbreviations too. About 700 waste records are named "Mobile Plant" or a
  rule number ("S R 2010 No 4"), which is what the register holds. Some site names are a business's name; it's a public register.
- **F117.** The list said open records cover past land use only in Northern Ireland and a few councils. Now: every edition of the maps, read
  in full, is what a full study adds.
- **Can it change an answer?** Yes: names and the analyst's words, in England. No count or distance.

## 23 Dec 2026 (~07:40): OpenStreetMap copy, spec version 3: helipads, heliports, ambulance stations

- **Why.** The atlas asked for them before it rebuilds Australia (`claude/cap-data-reply-2026-12-22.md`); they're for the CAP skill.
- **What.** Three kinds in `catalogue/osm-snapshot.json` and `js/osmchecks.js`, and `emergency` in `keep_tags`.
- **Can it change an answer?** No: no check reads them yet. The pinned copies were built from version 2 and don't hold them, so if
  one were asked for today it would go to Overpass, never read as "none".

## 22 Dec 2026 (~23:25): six answer-changing fixes merged together (Tidy; Rob's yes by card)

- F3, F58, F60, F85, F99 and F106, each with its own entry below. One gate run for all of them, `tidy-batch-uk-2026-12-22`: 65 of 65 must
  facts, no regressions. Check by check against the run before, no state, count or nearest distance moved; only F85's green belt words and
  F3's licence words did.
- **One thing looked wrong and wasn't:** R6 gave 6 flags where it had given 12. Run again on the same code it gave 15. R5 and R21 each gave 6
  once earlier the same day, so it's how much the AI review varies.
- **Australia isn't in that gate.** F99 was read from the live services before and after, not in a whole screen.

## 22 Dec 2026 (~22:30): a licence that isn't stated, in any words, is "not stated" (F3, Tidy; Rob's yes, 22 Dec)

- **Why.** "Licence not stated by the publisher" and a bare web address were classed as stated licences, so the report and the data pack
  said "stated but not a recognised open one". Five UK records say the first (The Crown Estate's leases among them).
- **What** (`js/licence.js`). The common ways of saying "not stated" are unknown. A bare address is unknown too, and says "given only as a link".
- **A licence's own address counts as that licence:** creativecommons.org/licenses/by/4.0 is CC BY 4.0, and the by-nc one is non-commercial, so
  such a layer is now left out unless the person switches non-commercial data on. Before, it was used.
- **Can it change an answer?** No check's result in the UK: only the licence words. For a layer found in a session, which is offered first can
  change, and a non-commercial one given by its address is no longer offered.

## 22 Dec 2026 (~23:00): plain descriptions of what's planned are read ("an opencast coal mine") (F106, Tidy; Rob's yes, 22 Dec)

- **Why.** A describing word between "a" and the name made Tobler's own reading miss it, so the plan card asked what was planned.
- **What.** `js/assetwords.js` now knows the kinds of words people use there: how big, what voltage, what's carried, dug or burnt, whose it
  is. "Repowering", "extending" and "expanding" set up a name as "building" does. Up to seven such words in a row.
- **The risk is the other way:** "a 132 kV overhead line crosses the site" describes what's there. So with only "a" or "an" before it, a
  described name counts only when a place or a break follows it, and the sentence doesn't say it exists.
- **Tried on 76 sentences written for it,** 36 planned and 40 already there. Before: 23 of the first 26 planned ones missed. After: one of the
  36 missed ("a screen of a gold mine"), none of the 40 already there misread. The first tries misread two, which led to the "place or
  break" rule. Of the five sentences the fault was seen on (from held-back sites), four were tried once at the end and are read; they
  weren't used to write the rule and aren't in the tests.
- **Left:** "transmission line" isn't one of the table's names, so it's still asked. Which row it should have is F105, Rob's.
- **Can it change an answer?** Yes: what's planned sets how far checks look. The plan card still shows it before anything runs.

## 22 Dec 2026 (~22:50): Australia's national heritage lists count listed places only (F99, Tidy; Rob's yes, 22 Dec)

- **Why.** The Greater Blue Mountains, a *nominated* natural area, was counted under listed buildings. Read from the services tonight: 13 of
  the National Heritage List layer's 151 rows are nominated and one is waiting on the Minister; the Commonwealth list has three
  nominated and one asking for emergency listing, of 385.
- **What.** Both bindings keep `STATUS` "Listed place" and "Within listed place" (parts of a listed place, which are listed). In
  `map.json`; `au.json` is the draft script's.
- **Not touched:** Queensland's register holds one status, and Tasmania's two provisional entries have legal effect, so both stay whole.
- **Lost by it:** a nominated place no longer shows at all. It can matter to a project; it would need its own line, not this one's count.
- **Can it change an answer?** Yes, on purpose, in Australia only. The UK gate can't see it.

## 22 Dec 2026 (~22:55): "no green belt" says when it rests on a plan nobody has read through (F85, Tidy; Rob's yes, 22 Dec)

- **Why.** The Scottish layer has 20 councils' green belt. For Highland, Dumfries and Galloway and the Borders the atlas read part of each
  plan and found none; for Orkney, Shetland and the Western Isles it read none. All six said a plain "none" (atlas reply, 9 Dec).
- **What.** For a site there the line reads "no green belt found here, but this isn't a clear answer: …", with why. Two lines in
  `uk.json`, the way Wales and Northern Ireland answer. The state stays "none", so the count of checks not checked doesn't move.
- **The other way** was "not checked", as South Ayrshire's is. There the council does have green belt; here none is known or likely,
  and every Highland site would carry a gap that isn't one.
- **Their outlines** are new in `uk-areas.json`, from the same ONS source by the same script: 0.98 MB to 1.29 MB, read in packs near a site.
  England's, Scotland's and South Ayrshire's shapes were simplified again beside the new neighbours, within the same 100 m.
- **Can it change an answer?** Words, for those six councils. A site within 100 m of a border could in principle change sides.

## 22 Dec 2026 (~22:40): MCP says what's on the site that no flag raised, with its answer (F60, Tidy; Rob's yes, 22 Dec)

- **Why.** The reply's headline names such checks ("Also found on the site, not raised as flags: radon potential…") but not what they
  found, and most apps give their model the text alone. In the saved v4 gate runs all eight UK sites have some: Mather Wood SSSI at
  R17, a Ramsar site at R5, radon over 30% on 11% of R1.
- **What.** A short list under the flags, each check with page one's line for it. The headline and the list read one function
  (`onSiteNotFlagged`, `js/relevance.js`), so they can't disagree. Elevation and other site values stay out, as in the headline.
- **It says more, and changes no flag, check or figure.** A reply gets one to nine lines longer.

## 22 Dec 2026 (~22:35): a flag that joins several kinds says each one's nearest on the page (F58, Tidy; Rob's yes, 22 Dec)

- **Why.** A flag on "main roads and railways" gives one nearest, so 1.09 km reads as true of both when the railway is 1.3 km. MCP has
  listed each since 6 Dec; the page's card didn't.
- **What.** Opening such a flag shows "Nearest of each: A836, 1.09 km (main roads); Far North Line, 1.3 km (railways)", in the reader's
  units. One writer and one grouping for both (`js/nearestofeach.js`, `layerGroups` moved there from `js/run/session.js`).
- **Not in the report:** the main chat has `js/reportpage.js`. No check, flag or figure in the record changes.

## 22 Dec 2026 (~23:45): a test set, scorer and runner for the contamination desk study (V7)

- **What:** `scripts/desk-gate.mjs` runs the desk study on each site of a private test set (`tobler-skills`
  `eval/desk-study/`) and `scripts/desk-score.mjs` scores it against a consultant's published Phase 1 report. Nothing
  in the product changed.
- **The answer sheets hold only what the report says.** Whether Tobler could have found a source is worked out in code,
  by one rule: on the maps Tobler reads (1888 to 1914, a labelled kind, within reach), in an
  open record it reads, maybe, or out of sight. So when Tobler reads later maps the rule changes and the sheets don't.
- **The site's name isn't given to the study,** because a place named after its old works gives away the main past use.
- **Held-back sites** print totals only.
- **The scorer was corrected after the first development run,** before any held-back one. Read against the runs, it gave
  nothing for a find it hadn't expected and too much for citing the old-maps check in general. Now every source is
  looked for whatever its class, each record answers for one source of the right sort and date, and the maps read at
  that site set what should have been seen.
- **Judgement calls:** a match needs the right kind of use within 200 m of where the report puts it (label positions are
  good to about 150 m; a modern record within 50 m); a permit or incident Tobler didn't list isn't a miss, because a sheet
  can't say whether Tobler's layers hold it;
  a linkage counts as raised when a flag is traced to one of its sources, whatever receptor the flag names.
- **Approximation:** the runner's host is a copy of the replay gate's, not shared code. It can't change a user's answer.

## 22 Dec 2026 (~22:50): a chip's request follows the site in focus (low faults 21, 5 and 26, Tidy)

- **21, fixed.** A chip writes "Run the contamination desk study for Alpha" in the box. Moving to Beta left Alpha's name there, ready to send. It
  now names the site in focus, unless the person has changed the words (`fillFor`, `js/ws/chat.js`). `browser-focus` failed before, passes now.
- **5, already fixed.** `find_place` reads typed latitude and longitude in every form tried (13), and a grid reference. A pair that could be
  either way round ("-3.6, 55.97") is read latitude first, and the place says so.
- **26, mostly done since it was written.** Live regions and the progress bar's value are in, and phone buttons are measured by
  `browser-ux`. The thumbs are still emoji, which is a look, so Rob's.
- No answer changes.

## 22 Dec 2026 (~22:22): the data pack's services QGIS doesn't show: causes found, nothing changed (V2, Tidy)

- **SEPA's Granted authorisations.** Opened in QGIS 3.34 here: not valid, while the EA's landfill layer from the same kind of server is. The
  difference in what they publish is that SEPA's gives no extent, which QGIS seems to need. It's SEPA's to fix; not proved by adding one.
- **The four OGC API layers** (all PDOK, Netherlands). The standard says they answer in WGS 84, so putting them in as WGS 84 looked safe. It
  was built and tried, and it's wrong: QGIS asks for the stored grid (EPSG:28992), so they'd have been drawn in the wrong place. Taken out.
  They can go in once `stored_crs` is in their kept records, but a run would then read them differently, so that's an answer change.
- **The two map services** (FEMA's flood zones, Lambeth's landfill) have no recorded coordinate system either; the same applies.
- **Also here:** the share sheet's title names the kind of analysis ("Area 1 (Constraints screening · R1)"), missed from U25.

## 22 Dec 2026 (~22:20): a map of a place in Claude says it has no findings on it (C27, Tidy)

- **What was found, by reading.** `show_map` draws findings only when it's given the screen's `run_id`. Given a place, even one just
  screened, it draws the outline alone, and its reply didn't say so. A host's model naturally gives the place's name. The likely cause
  of "tends not to show a screen's results", not proved: no call from Claude Desktop was to hand.
- **What.** The tool's description and its reply for a place now say so, and name `run_id` as the way to get the findings.
- **The other way** was for the server to find the place's newest screen itself. The desk doesn't keep which runs belong to a place,
  so that's a change to what MCP stores: for the main chat if words aren't enough.
- **Not tested:** in Claude Desktop. Rob's next try there will show it. No answer changes.

## 22 Dec 2026 (~22:20): a reply that isn't data says so in plain words; Dutch wind turbines are in the copy (C25, Tidy)

- **Why wind turbines went to Overpass.** The Dutch copy now has them, with the same 20 kinds as the UK, Australian and US copies (read from
  the pinned manifests tonight). So it was either an older release without them, or a site whose search crossed the border, where the
  copy's outline ends (turbines are looked for out to 10 km). The run isn't to hand to tell which.
- **"The string did not match the expected pattern"** is Safari saying a reply wasn't JSON, most likely an error page. Each browser has its
  own words for it. `failureWords` (`js/query.js`) now says "its reply couldn't be read" for all of them.
- **Can it change an answer?** No: the check was, and stays, "not checked".

## 22 Dec 2026 (~22:17): help pages say which version they go with, and an analysis from a newer Tobler says so (H6, Tidy)

- **Help.** The foot of every help page ends "This page goes with Tobler v4." (or the preview's name). `help/nav.js`, from the build's tag.
- **Newer than the page.** A card for an analysis made by a later release or a later preview says it was made with a newer Tobler, "so some
  of it may not show here" (`newerThanPage`, `js/release.js`). A preview's analysis opened on asktobler.com says "may be newer",
  since a preview has no release number to compare. When it can't be known, nothing is said.
- **Not on the report page yet:** the main chat has `js/reportpage.js` for v5. The function is there for it. No answer changes.

## 22 Dec 2026 (~22:17): the last bare R numbers on the page say what kind of analysis they are (U25, Tidy)

- **What.** The out-of-date strip reads "Replaced by Constraints screening · R2", on the card and in the tabs, and so does its button. The
  library's "On the map" rows do too, and their button is "Show analysis", since the line above it names which.
- **The data pack** takes its kind from `analysisName` like everything else; its words are the same as before.
- **Checked:** MCP's words use the run's id, never an R number. The help pages have one, in the line that explains what R1 means.
- **Left for V3 (main chat):** the report's and map sheet's own words ("run R3"). No answer changes.

## 22 Dec 2026 (~22:17): ticking a theme in the map key brings it into view, clear of the key on a phone (U22, Tidy)

- **What.** Switching a theme on pans to its findings, as opening it already did; switching one off leaves the map still. On a phone the
  open key covers most of the map's width, so what's brought into view now lands under it, where at least 120 px of map is left.
- **Where.** `visibleMapBox` and `drawKey`, `js/ws/map.js`. Screen pixels only. No answer changes.
- **Tested.** `browser-keypan`, with both cases added, desktop, phone size and reduced motion. **Not tested:** Safari; a real phone.

## 22 Dec 2026 (~22:15): the line above the ask box goes when its site does (H34, Tidy)

- **What was wrong.** With every site closed, the line still read "Area 2: 1.01 km², in United Kingdom…". Not only on a phone: desktop too.
- **What.** The line knows which site it describes (`activityAbout`, `js/ws/chat.js`), and a repaint clears it once that site isn't open.
  A site still being measured when it's closed no longer writes the line after it has gone.
- **Tested.** `browser-tabs` has a check that failed before the change and passes after, desktop and phone. No answer changes.

## 22 Dec 2026 (~22:10): an old share link prints no "undefined" in the report; elevation is never silent (C28, C26, Tidy)

- **C28.** A link from before a record had a stage printed "stage undefined", and a flag with neither a relevance class nor a
  confidence "Confidence undefined". The report now leaves out what isn't recorded (`js/reportpage.js`). Held by `browser-sheet`.
- **C26, not reproduced.** Elevation came back with no line and no "not checked" at two NSW sites and Blythe. Today's code was run at all
  three kinds of site with the service empty, "NoData", HTTP 503, its own error and a broken reply: every one reads "not
  checked", with the reason. The service itself wasn't asked from here. Nothing changed for it.
- **Can it change an answer?** No.

## 22 Dec 2026 (~22:10): working notes are out of the words people read (C19, Tidy)

- **What a reader could see.** A large wind farm's card and report said "(Rob, 27 Nov)", their sources named files in the claude.ai
  project, and Welsh sites read "not used until Rob decides". The checks page had five more, in the Dutch and Australian views.
- **What.** Those words are gone from `assets.json`, `uk.json` and the drafts (through `map.json` and the draft script). Who decided stays
  in fields nobody is shown: `licence_ruling`, `approved`, each file's `about`, and the checks' default `why`.
- **Already gone:** the old-maps publisher no longer names Rob; it reads "asktobler.com, from GB1900 and the National Library of Scotland".
- **A test** (`test/configview.test.mjs`) fails on a new one in anything the checks page shows or a run's distances quote.
- **Can it change an answer?** No check, reach or source moved. The screen config's version did, as it does for any change to these
  files, and the goldens with it. The wind farm's reason is in what the analyst reads, so tonight's gate covers it.

## 22 Dec 2026 (~22:05): the digest counts what people did, not Tobler's bookkeeping (F115, Tidy)

- **What.** `scripts/log-digest.mjs` no longer counts a place's outline (sent beside its turn since 17 Dec) as a turn, or a plan held
  for a yes as a screen. It now gives analyses run, the studies and re-runs included, and how many were held. The trust checks
  leave held plans out too. A re-run from its card reads as that, where it read "PERSON: undefined".
- **Tobler's own sessions** are left out when their name says so (a session id with check, test, load, smoke, probe or trial as a
  word), beside the deploy check's page mark. `scripts/measure-load.mjs` switches session sharing off for its own conversation.
- **Can't be fixed backwards:** a load test already logged under a random id looks like a person, so this week's digest can
  still count some.
- **Not tested:** on the real logs (`tobler-logs` isn't attached to a Tidy chat). Monday's digest will show it. No answer changes.

## 22 Dec 2026 (~22:05): a layer found in a session is read over https on the page (what was left of F114, Tidy)

- **Why.** The atlas gives some layers an `http://` address. A browser won't read one from an https page, so an offer's look or a
  bring-in failed there, though MCP and Node could read the same layer.
- **What.** `js/publisherread.js` asks for an http address over https when the page itself is https. If the publisher doesn't
  answer that way either, the reason says so instead of "Failed to fetch". The record keeps the publisher's own address.
- **The other way** was to rewrite every address when it's found. That would stop MCP reading a publisher that has only http.
- **Can it change an answer?** Not a screen's: `kept.json` is https already. A layer someone chooses to bring in can now
  answer where it always failed. Tested with a faked network on http, https and Node; not tried on a real http-only publisher.

## 22 Dec 2026 (~22:05): with no reader list, a layer is "not checked" instead of asked of a route that's gone (F112, Tidy)

- **Why.** If `catalogue/readers.json` hadn't loaded, `routeFor` (`js/nativefeatures.js`) sent the read to the atlas's
  `fetch_features`, which `tobler-api` has refused since 21 Dec. The person got the refusal, not a reason.
- **What.** No rule now means "not checked", saying Tobler's list of who reads each layer didn't load. The atlas route stays
  only for a caller that asks for it by name (`default: "atlas"`): the browser checks' faked atlas, the shadows, the place eval.
- **Judgement call.** The item asked for the atlas branch to go altogether. About 50 browser checks fake their data through it
  (`scripts/route-local.mjs`), so removing it means rebuilding their fixtures; left.
- **Read, not seen live:** every product caller passes the whole host, and `loadCore` fails outright if the file is missing,
  so this shouldn't be reachable on the page today.
- **Can it change an answer?** No. Tested: `npm test`, with a new case for a missing, null and empty list.

## 22 Dec 2026 (~21:30): Scotland's farmland grade is read in the browser again (F114; Rob's yes, 21:12)

- **Why.** Three kept records had `http://` addresses, which a browser won't read from an https page. Every logged read of
  the farmland layer on the preview failed, 18 to 19 Dec, and said "not checked". Runs read publishers directly since 16
  Dec; before that the atlas read it on the server, where http works. Node isn't blocked, so neither the gate nor MCP
  could show it. Also NSW's State Heritage Register and the Tasmanian Heritage Register.
- **What.** The three addresses are https (`catalogue/kept.json`, logged in `kept-log.md`); a refresh keeps every address as
  https (`refreshKept`, `js/kept.js`); a test fails on any kept address that isn't.
- **Judgement call.** The rule is for the file only. A layer found in a session keeps the atlas's address, so one with an
  http address still can't be read on the page, but MCP can read it. Left open in loose-ends F114.
- **Can it change an answer?** Yes, on purpose: Scottish sites in the browser gain a farmland answer where they had "not checked".

## 22 Dec 2026 (~21:15): SEPA's permitted sites are named once, not twice with half in capitals (Rob, from a report)

- **Why.** SEPA puts the site's name and its address in one field, "Barraston Quarry, Torrance --- BARRASTON QUARRY, TORRANCE.".
  `tidyName` (`js/atlasfeatures.js`) only tidied names wholly in capitals, so these reached the report as sent.
- **What.** Each part is tidied; the address alone is shown where it already has every word of the name, else "name,
  address". The words are the publisher's own. A UK postcode keeps its capitals (any name in capitals used to give "G64 4bp").
- **Found beside it, fixed:** a number in a layer's title was split, "1 in 1, 000 years" and "1:250, 000".
- **Tested.** `npm test`. Rob's site screened here before and after, live data, no model: six names change, as meant; none of 52
  checks' states, counts or nearest distances moves, and the same 1,066 features. Scoop Hill and Learielaw: no check moves.
- **Not gated:** only names change. The next release's gate covers it.
- **Approximations.** Analyses already made keep the words they were saved with. A name in capitals that isn't in the
  first part takes title case ("Sse"), as before.

## 22 Dec 2026 (~20:45): v4 is on asktobler.com

- Rob's yes at 20:35. `release.yml` run 51163545904: tobler `cf234781`, tobler-skills `7a12d52`, both tagged v4, gate
  `v4-uk-2026-12-22`. Both deploys passed their checks before and after promoting.
- **Checked live after:** the page says v4; a real shared link (Scoop Hill) opened on asktobler.com at desktop and phone size, nine
  maps with the real basemap, no cut edge drawn, the caption where it's in view, no page errors.
- **Not tested:** a real phone; Safari itself (its engine passed); signed in on asktobler.com since v4; a real data pack's maps (T16).
- **For the atlas chat:** v4 is live, so the contract it reads (`docs/mcp-tools.md`) must hold until the next release.

## 22 Dec 2026 (~20:20): every browser check run for v4; the one failure was the check

- **All of them on `1b08a08`,** in Chrome and in Safari's engine: everything passed but `browser-budget`, 2 of 80. It expects "Main roads
  and railways, partly checked", which was right while secondary roads came only from Tobler's copy (refused in that
  check). Since H19 the public server answers for them too, so the row is whole. Found by running the check on the commits either
  side; it passes on `cfd17e8f` and fails from `b3c93c1a`. The check now asks for the whole row, and that secondary roads were asked for.
  "Partly checked" itself is held by `test/networds.test.mjs`.
- **After that run,** only `js/saidcheck.js` and the MCP map changed; `browser-mcp-map`, `browser-run-card` and `browser-budget` were rerun here.

## 22 Dec 2026 (~20:15): v4's gates, in all four markets

- **UK `v4-uk-2026-12-22`: 65 of 65, no regressions,** on the commit to be released (`0464f5e`; tobler-skills' skills as
  of `6af8154`). No check's state, count or nearest moved from the run before. Code put one line right ("inside a Wild Land Area", for
  0.2% of Kirkton). Nothing cut off.
- **US 19 of 31, AU 25 of 37, NL 18 of 22,** all as before and no regressions (`v4-us-`, `v4-au-`, `v4-nl-2026-12-22`, report
  only): the first runs there with screening skill 4.8-draft. One Dutch check (landfill) read "not checked": its service failed.
- **Rob's call (19:15): the maps in the data pack stay as they are.** They picture layers whose licence keeps their shapes out
  of the GeoPackage, as the report and Figures do; each map names its sources and the README says so. The cold read raised it.

## 22 Dec 2026 (~20:00): the cold read before v4: code no longer "corrects" what may be right

- **The checklist in `docs/releasing.md` was run** (steps 1 to 6: entries to the archive, `loose-ends.md` cleared, the index
  and the plan brought up to date, `CLAUDE.md` at 20 KB), then the architect read v3 to now cold. Each fault was
  reproduced before anything was changed.
- **The one that had to be fixed.** `js/saidcheck.js` holds the AI review's words against the record and puts wrong ones
  right. It could also turn a right sentence wrong: "the scheme is for 15 turbines" became 802 (the turbines already
  there), "the site is within 2 km of the SAC" became "a small part of the site is within 2 km". 11 of the 12 sentences tried
  were changed. It hadn't happened yet: over 90 stored runs (UK, US, AU and NL) all 32 changes it makes are right.
- **What it does now.** A count is put right only where the sentence says where it counted and isn't about some of them; a
  cover only where the things named are the whole subject, or what the site is straight away said to be in. Anything else is
  left as written, as v3 does. On the same 90 runs, 31 of the 32 changes stay; the one lost starts "It is inside…",
  and "it" could be anything. 25 right sentences are now a test.
- **The other way** was to switch the rewriting off for v4 and only record. That would have put back 31 real errors, such as a site "inside" an SAC
  that takes in under 1% of it.
- **The map in Claude and ChatGPT** outlined a shared link's cut edge too; now it doesn't (`mcp/engine.mjs`, `mcp/app/map.html`).
- **Not a fault:** the MCP keys. All nine were counted in the accounts database on 21 Dec, and MCP has read only that since.
- **Left for later, in `loose-ends.md`:** roads sharing a name (F108, already known), the reader's fallback to a route that's
  gone (F112), the review's corrected words aren't shown as corrected (F113).
- **Approximations.** A wrong sentence in a form the rules don't read is left as the AI wrote it. This moves words in a
  summary, so it needs a gate.

## 22 Dec 2026 (~19:00): a shared link's cut edge isn't drawn as a boundary (V3's last piece; for v4)

- **Why.** Since today a shared link carries what's on the site, each area only as far as its check looked. The maps
  outlined it all the way round, so farmland and flooding had a straight edge that read as a real boundary. On Scoop
  Hill's link that was three sides of the farmland map and a blue line under the site on the flood map.
- **What.** A cut area now carries the box it was cut to (`cut_box`). `cutEdges` (`js/collect.js`) splits its outline into
  the real boundary and the cut, and the sheets, the report's maps and the briefing outline only the first. The fill
  still stops there, so where a cut is in view the caption says the area carries on past it. The data pack made
  from a link says the same in its README, since there the edge is in the file.
- **How the cut is told apart.** By exact position, not a tolerance: the box is rounded as the link rounds, and points on
  its sides are never simplified away. The other way, "nearly on the box", would have hidden real boundaries that run
  near it. The link grew by 166 characters in 129,813.
- **Judgement calls.** Lines that were cut just stop, with no note. Links made on the preview earlier today keep the old
  edge (asktobler.com's never had it). The workspace map isn't touched: it never draws a shortened copy.
- **Tested.** `npm test` 149 of 149; `browser-sheet` 78 of 78 and `browser-video` 157 of 157, desktop and phone size. A
  real Scoop Hill run (its data read live, the model's reply taken from the gate's run) drawn from its link before and
  after, report and figures, desktop and phone size.
- **Not tested.** A real phone; Safari; the briefing with a cut area in it; the older live-map fallback with one.
- **Approximations.** None new, and no answer changes. It touches `js/`, so the release check wants a new UK gate.

## 22 Dec 2026 (~17:00): the AI review's words held against the record, and links that carry what's on the site (V3; on a branch until gated)

- **Why.** The report review (22 Dec) found a real summary saying "25 scheduled monuments" for 28 and flooding "mapped
  across the footprint" on 3% of it, shared-link maps with no farmland or flooding, and 86 features beside 83.
- **What the stored runs showed** (74 records, no model cost). Counts tied to a check were right every time they could
  be compared (100). But 25 times the review said a site was inside, or covered by, something that takes in under half
  of it, mostly a sliver: "the site sits inside the Caithness and Sutherland Peatlands", an SAC and SPA, for 0.79% of
  Kirkton; "river flood zones cover the site" for 0.9% of Scoop Hill. The gate can't see it: the fact surfaces. The
  shares were checked against the shapes with shapely, on live replays of three sites: the same to 0.01%.
- **In code** (`js/saidcheck.js`, called by `settleRecord` and a re-assessment): a count the record contradicts takes the
  record's; "covers the site" becomes "covers part of the site" (under half) or "a small part of" (under 5%). Nothing
  else in the sentence moves, what can't be compared for certain is left, and each change is kept in the record
  (`said_corrected`). The other way was a second model call to check the first: dearer, and able to be wrong itself.
- **In the skill** (4.8-draft): order by place, say how much of the site, no ranking ("main issue"). Code leaves order and
  ranking alone; the judgement score now counts ranked summaries (23 of the 74 had one).
- **A shared link carries everything on the site**, flagged or not, each shape only as far out as its own check looked
  (at least 1 km). Uncut, one coastal flood zone took Kintyre's link from 47,000 to 617,000 characters and would have
  coarsened every shape; cut, 73,000 (Scoop Hill 156,000 to 229,000; the limit is 400,000). `cutToBox` agrees with
  shapely on 78 shapes. The account's slim copies grow the same way.
- **86 and 83** were rows and things: a link's line now gives the one count.
- **Found, logged:** a wide area round the site (a World Heritage Site) is recorded without its share: the Flow Country
  covers 42% of Kirkton and reads only as "around the site" (F111).
- **Approximations.** A check named together with a wide area whose share isn't known isn't corrected. Shapes in a link
  end at a straight edge about 1 km or more from the site.

## 22 Dec 2026 (~15:15): the georeferenced maps go in the data pack, and its QGIS project shows everything it holds

- **Why.** Rob tried the georeferenced PDF in QGIS. The maps were in the right place (at different scales, by design),
  but the list said only "Page 3 of …", and a button of its own was clutter. His call: keep them in the data pack, no
  separate button, until one PDF is both sharp and georeferenced. He also asked for the pack's QGIS project to be
  checked: it should hold layers for the web services and for the data in the pack.
- **One PDF per map** (`js/mapfiles.js`), in the pack's `maps/`, named map first ("3-biodiversity-r2-scoop-hill….pdf").
  GDAL writes each page's description itself, so names inside one PDF can't reach QGIS's list. Made whenever the pack
  is (workspace, report, briefing, figures, Data page). The Georeferenced PDF buttons are gone.
- **Judgement calls.** Not on a phone, as before; the pack and the page say so. A map that can't be drawn never costs
  the person their data: the pack is saved without, saying why. After one basemap fails the rest are drawn plain,
  since each wait can be 30 s; the README names them. The download takes longer than it did.
- **A fault in the QGIS project, found by opening one in QGIS 3.34.** The site and every live service were in the
  project but not in the Layers panel: QGIS ignores a layer id of ten characters or fewer ("site_0", "service_12") and
  makes its own, so the panel's entries pointed at nothing. On a real pack of 19 Dec, 27 of 42 entries were empty; with
  longer ids, 41 of 42 load. Every pack made before this has it. Now every id has a prefix, a unit test holds the
  length, and `scripts/qgis-pack-check.py` opens a pack in QGIS.
- **Also in the project now:** the maps and an OpenStreetMap background, both off. The README no longer says Tobler's
  pinned copies are missing for want of a coordinate system: they aren't live services, and their features are in the
  GeoPackage.
- **Tested.** `npm test` 147 of 147. `browser-sheet` 75 of 75, desktop and phone, on the source and the built pages: the
  pack's six maps read back by GDAL on each sheet's ground. `browser-tabs` 110 of 110, its pack made with a basemap that
  never loads. In QGIS 3.34: the test pack's project opens with every entry filled, and a sheet lies under the site and
  the features found; the 19 Dec pack's 26 services were opened live, 25 of them well (SEPA's Granted authorisations
  answers but QGIS doesn't open it: not looked into).
- **Not tested.** A real run on the preview with the real basemap in the pack; how long that takes; Safari and Firefox;
  QGIS newer than 3.34; ArcGIS Pro.
- **Approximations.** None. No answer changes, so no gate.

## 22 Dec 2026 (~14:30): the analysis on the map has its card ringed, and a tab's picker opens it

- **Why.** Rob, on the preview: switching between analyses in the Report or Figures tab changed the map and the tab,
  but not the card in the conversation. Reproduced: only a site's card was ever marked as chosen; an analysis's card
  had no such state, and an older one is folded when a newer one lands.
- **What changed.** The analysis on the map has the same ring as the site in focus, however it was chosen, with
  `aria-current` for a screen reader. It's a paint of its own in the repaint (`cards`, `paintShownCard` in
  `js/ws/runcard.js`), so no caller has to remember it. A tab's picker also opens that card and brings it into sight
  (`revealRunCard`); an analysis held in the account does the same once its full record has come.
- **Judgement call.** The site's card keeps its ring too: one says which site, the other which analysis.
- **Tested.** `npm test` 147 of 147. `browser-tabs` 110 of 110, desktop and phone, with a new check that fails
  without the change (R1 not ringed, folded, out of sight). `browser-focus` 18 of 18, `browser-repaint` 16 of 16.
- **Not tested.** An analysis held in the account, picked from a tab (signed in); Safari; a real phone.
- **Approximations.** None. No answer changes, so no gate.

## 22 Dec 2026 (~13:00): a nation's own terms in the developable area (V3; on a branch)

- **Why.** The cold read (V3): a Fife report spoke of Flood Zone 3, the sequential and exception tests, England's 8 m
  permit and best and most versatile land. Rob, by card: fix the words now, the rules after NPF4 has been read.
- **What.** A deduction in `skills/developable-area/SKILL.md` can carry `words` by nation (England and Scotland so
  far), used where the whole site is in one nation; anywhere else the plain label and reason are used
  (`wordsFor`, `js/developable.js`). `not_in` leaves out England's unsplit grade 3 in Scotland, which has no such class.
- **No land moves:** the test holds checks, classes, buffers and order the same across nations, and West Springfield
  (Fife) reads 88.29 ha before and after, every row the same.
- **Judgement call:** outside England and Scotland, Wales and abroad included, the labels are now plain ("Flooding,
  higher probability") where they borrowed England's.
- Also: a developable area report no longer names an AI review it didn't have, or dashed rings it doesn't draw.
- **Not done:** any Scottish rule or policy line. NPF4 hasn't been read.

## 22 Dec 2026 (~12:15): a "not checked" reason is never cut mid-word (V3; on a branch until gated)

- **Why.** The cold read of a real report (V3) found "ask SEPA, and Scottish Water for pub". A share link cut each
  reason at 160 characters and the check at 200, wherever that fell.
- **What.** `clipWords` in `js/clipwords.js`: whole up to 400 characters, else ended at a word with "…". Used by
  `js/checks.js` and `js/share.js`. Test: `test/clipwords.test.mjs`, which also holds every reason in the config under
  the limit. The analyst's own compact lists still cut at 160 (`js/run/session.js`): not something a person reads.
- **Gate before merging:** the AI review may read these reasons, so a longer one could move its words.

## 22 Dec 2026 (~10:45): roads by their number, secondary roads everywhere, and a buildings line (H19; Rob's yes, 22 Dec)

- **Why.** The country gates' first runs on real boundaries (22 Dec) missed the same things in three countries.
  Read from the pinned OpenStreetMap copy with Tobler's own reader, every record matched the copy, so nothing was
  lost in a query (`claude/h19-repeat-misses-diagnosis-2026-12-22.md` in the project). The causes were Tobler's
  choices: a numbered road shown only by its honorary name (F95); secondary roads in no check outside the UK; and
  no line for buildings where residential land isn't mapped (none within 2 km of a site with 242 buildings inside
  100 m). Rob chose all three by card, 22 Dec ~08:55.
- **A road's number is shown with its name, number first** (`js/osmchecks.js`, `ref` on the road kinds): "I 10
  (Pearl Harbor Memorial Highway)", "B7020 (Lochmaben Road)". A number alone, or a name alone, reads as before.
  The row a road joins is still decided by its name alone, so a row reads as its nearest way does and counts
  within one source don't move. One count did move in the UK: at R17 the A616 (a trunk road) and the B6325 (a
  secondary road) are both "Great North Road" on the site, and were counted as one road across the two sources;
  shown by their numbers they are two (main roads 14 to 15). That's the truer count. Still open, for the main chat
  (identity's question): one street name shared by several numbered roads is one row within a source, and one
  numbered road under several street names is several (F108).
- **Secondary roads are the main roads check's second source everywhere** (`catalogue/config/world.json`; the
  UK's own line is gone, so the UK reads the same ways as before). The source is titled "secondary roads", where
  the UK's read "B roads", and a secondary road with no name or number reads "Secondary road".
  - **Judgement call: secondary roads can now be asked of Overpass.** They were kept to Tobler's copy alone
    (27 Nov, when the copy didn't hold them). Kept that way they'd read "not in Tobler's data" at every site
    outside the four markets, making main roads "partly checked" worldwide. The copy-only rule stays in the code
    for the next kind that needs it, with its test.
  - A side effect seen in the goldens: a UK developable area run with the copy off no longer reads "at most":
    its roads deduction now has both sources from Overpass.
- **"Buildings near the site (OpenStreetMap)"** (`community.buildings`): one line, building footprints counted on
  the site and by band out to 250 m (local) or 500 m. Reported as a network that is counted (`presenceOf` in
  `js/checks.js`, on the layer's say-so: `counted` on the OpenStreetMap kind), in one sentence that says what the
  count isn't (`js/statement.js`). "Nearest dwellings" stays "not checked", and residential land stays as it was.
  - **Judgement call: the reach.** 250 m and 500 m, not homes' 500 m and 2 km: a count of footprints says most
    close in, and 2 km of a suburb is thousands. Buildings are read 500 m out first (`firstKm`), so "look out to
    5 km" doesn't read a town.
  - **Judgement call: the evidence is the buildings on the site and the nearest one off it,** not every
    footprint (`js/ntrrun.js`). A thousand rows named "Buildings" would swamp the record, the table and a share
    link; the count's source is on the check. Rob should say if he wants the footprints drawn.
  - Not added to the contamination desk study's receptors, or to the developable area (it has its own buildings
    deduction).
- **The copy's time limit counts the time the thread was free** (`freeTimeLimit` in `js/osmsnapshot.js`). The first
  gate on this branch lost every OpenStreetMap check at R17 (four regressions): the buildings file takes more
  round trips to read, and R17's screen holds the thread for 10 s and then 30 s measuring shapes (measured on main
  too, so not new), so the read's 45 s timer fired the moment the thread came free, before the answer that had
  arrived was taken. Reproduced locally twice, then fixed: a late tick counts as one tick. A read that is really
  stuck still times out (tested both ways; the new test fails on a plain clock). What holds R17's thread for 30 s
  isn't identified: F109.
- **The gate's scorer has a rule for numbered roads** (`scripts/replay-score.mjs` `sameRoadNumber`): a road fact
  whose every number is in the found road's name, where the document puts it, counts as found and is listed as
  "named differently". Without it "Interstate 10" can never match "I 10". By kind and position, not an alias
  list; it could take "County Road 125" for "NY 125" at one spot, which is why the report lists it.
- **Approximations.** (1) OpenStreetMap's footprints vary by place: US footprints are mostly imported and tagged
  only `building=yes`; rural Australia has few. The line says "completeness varies" and never "no buildings" as
  "no homes". (2) A footprint within a metre of a band's edge can fall either side between two reaches (distances
  are rounded to a metre after the reach test), as for every OpenStreetMap check. (3) Two pieces of one numbered
  road with different names are still two rows ("CA 94 (Campo Road)", "CA 94 (State Route 94)"). All three can
  move a count by one or two; none changes a "found" to a "none".
## 22 Dec 2026 (~11:15): the R number is a reference beside the kind, never alone

- **Why.** Rob's pick by card (~10:25): keep R1, R2 as a short reference, always with the kind.
- **What changed.** `analysisRef` in `js/runname.js` writes "Constraints screening · R3" for the tab picker and its
  title, the share button's tooltip, the Data tab's print heading, the library's archive and restore words, the
  "Add data from Tobler's catalogue to …?" card, "Opening … from your account" and the re-run notes. The picker
  no longer falls back to what's planned ("solar farm") as the kind.
- **Left as they are.** The run card (its kind is the line above "R3 · 10:39"); the out-of-date strip's "Replaced
  by R2" and "Show R2" (the picker above names it); chat replies, which already say "Constraints screening of X
  (R3)"; and the report and map sheet, which still say "run R3" (result words: with V3, the reports read cold).
- **Can't change an answer.** Words on the page only; nothing the model reads moved.

## 22 Dec 2026 (~10:30): the V4 trial took Tobler's AI down: the shared key hit its spending limit

- **What happened.** The first "without Tobler" trial (two sites, both styles, once; 09:09 to 09:16) ran on
  `ANTHROPIC_API_KEY`, the key the live Workers use. One conversation finished (R19 named: $3.32, 20 searches, 19
  fetches). Both R1 conversations failed with "prompt is too long" (over 1,000,000 tokens); the fourth and the judge
  were refused: the key had reached its monthly spending limit. From then `tobler-api` and `tobler-api-beta` answer
  `spend_cap` ("AI review isn't available right now…") until 1 Jan or until Rob raises the limit. Checked with one
  five-token call to each at about 10:25. Rob told at once.
- **Why it happened.** An open-ended web-searching conversation on Opus costs several dollars, not the one dollar
  estimated; the budget counted only conversations that finished; and nothing kept an evaluation's spend apart from
  the live site's. What the two failed conversations cost isn't known here (the Console shows it). Why they grew past
  a million tokens isn't confirmed: the fetch cap doesn't apply to PDFs, and EIA chapters are large PDFs, is the guess.
- **What changed.** `scripts/without-tobler.mjs` runs only on `EVAL_ANTHROPIC_API_KEY` (a key in its own workspace
  with its own cap; no fallback to the shared key), and a conversation that fails counts as its $6 cap against the
  budget. The workflow passes only that secret. It doesn't exist yet, so the workflow can't spend until Rob makes it.
- **Not changed, for Rob:** the grounding check, the gate, the place eval and the digest still use the shared key.
  Whether evaluations should all move to the separate key is his call (it's a new secret, and a cost boundary).
- **No results.** Nothing was scored. V4 waits on the key and on a tighter runner (PDF fetches, lower caps).

## 22 Dec 2026 (~10:15): the map sheets as a georeferenced PDF (V2)

- **Why.** The plan's v4, item 3: a sheet that drops into GIS in the right place. Rob's steer (22 Dec ~08:35): the
  picture is what needs placing; the vectors are already in the data pack.
- **What's built.** "Georeferenced PDF" on the series page, and in the Figures tab's head on a desktop: every sheet
  of the series as one PDF, a sheet a page, each page the sheet as a picture (200 dpi JPEG) with its map frame tied
  to the ground (`js/sheetpdf.js`). The browser's Save as PDF stays as it was.
- **How the position is stated.** ISO 32000's geospatial viewport (`/VP`, `/Measure` of subtype `/GEO`), which GDAL
  and so QGIS read. The frame's page rectangle and ground rectangle come straight from the sheet's plan, so nothing
  is fitted. The CRS is the run's presentation CRS by EPSG code (invariant 10). The format wants corner points as
  latitude and longitude **on the grid's own datum**; they come from a new `ownGeographic` in `js/presentation.js`
  (the projection undone, no datum changed, so invariant 1 holds: no transformation is chosen). WGS 84 there would
  be about 100 m out in Great Britain (89 to 115 m at the two test sites).
- **Judgement calls.**
  - **A picture, not vectors** (Rob's steer): no new dependency; `pdf-lib` was already vendored for reading PDFs.
    The cost: text isn't selectable, and the whole page is placed, so the title panel sits on the ground beside the
    map in QGIS. GDAL reports the frame as the page's neatline; whether QGIS can clip to it wasn't tried.
  - **JPEG at 0.92**, not PNG: `pdf-lib` stores a JPEG as it is. Six sheets came to 2.4 MB in the check.
  - **The fonts go inside the picture.** An SVG drawn as a picture can't see the page's fonts, so the page's own
    `@font-face` rules are read and their files put in as data addresses; without them the words are set in another
    face and stop fitting their boxes.
  - **Not on a phone** in the tab's head: it's for a desk with a GIS on it. The series page opened alone has it.
  - **EPSG code only, no WKT** in the PDF. GDAL reads the code. A reader that wants WKT isn't served yet.
- **Tested.** `test/sheetpdf.test.mjs` (4: own-datum positions against pyproj to a millimetre in three grids; the
  frame's corners; refusals; the PDF's dictionaries read back). `scripts/geopdf-check.py`: six sheets in five grids
  (British National Grid twice, Irish Transverse Mercator, RD New, MGA zone 55, UTM 11N) and a six-page series, each
  read by GDAL 3.8.4 (CRS, the frame's corners on the page, the neatline to 1 cm) and by pyproj (corner points to
  0.009 mm). `scripts/browser-sheet.mjs`, desktop: the real series page saves the file, GDAL reads its six pages on
  each sheet's ground rectangle, the fonts are in the picture; also on the built pages (`TOBLER_DIST=1`).
  `browser-tabs` 106 of 106 (the head's buttons). `npm test`.
- **Not tested.** Opened in QGIS (Rob). The button pressed inside the Figures tab (only that it's there). Safari and
  Firefox drawing the picture with its fonts. A phone. A real run's sheets with the real basemap. A run in UTM or
  outside Great Britain through the page (those grids are proved by the script, not in a browser).
- **Approximations.** None in position. No answer, record or run changes: no gate.
## 22 Dec 2026 (~09:40): the library lists an analysis by its kind and number

- **Why.** Rob: "R3", "R2" under a site's Analyses mean nothing now the page no longer says "run".
- **What changed.** Each row reads "Constraints screening · R3" (`docs/words.md` rule 4). The kind comes from the
  record, full or slim, through `js/runname.js` (`analysisName`): a budget is "Developable area", a study its own
  label, anything else the constraints screening. The R number stays as the id.
- **Not changed.** The report, data pack and tab picker still each write `study?.label || …` themselves; moving them
  to `analysisName` is in `claude/loose-ends.md` with the wider question of where "R" should still show.

## 22 Dec 2026 (~09:30): "can the model do it without Tobler?": the runner and how it's scored (V4)

- **Why.** The release's headline comparison (the plan's v4, item 5): the eight UK gate sites through Claude with web
  and code and no Tobler, scored on the same answer sheets. Rob's go by card, 22 Dec ~08:40: both input styles, each
  case twice, Opus.
- **What's built.** `scripts/without-tobler.mjs` (here, public, no answers in it) and the "Without Tobler" Action in
  `tobler-skills` (private: it reads `expected.json`). Results go to `tobler-skills` `eval/without/runs/<label>/`.
- **Judgement calls.**
  - **Two input styles, reported apart.** Named (the project's name and the red line: what a consultant types, but the
    EIA is published, so it partly measures finding a document) and unnamed (the red line with its properties
    stripped, and what's proposed). Neither removes hindsight: today's web shows today's world.
  - **The words are the gate's.** Each site's opening is its `said` line from `sites.json` (H26), then one fixed ask
    for the full list with names, positions and sources. One turn, no follow-up.
  - **A judge reads; code scores.** The answer is prose, so a judge model (Sonnet 5.6, thinking off, JSON out) says
    per fact whether the answer names it, where it puts it and the words it rests on. It isn't shown the document's
    distance. Code refuses a verdict whose quote isn't in the answer, and decides position with the gate's `inPlace`.
    The alternative, having the judge give the outcome, would put a rule in a model that code already holds.
  - **Not the gate's measure, and said so.** The gate credits a check that surfaced a feature in the record; this
    credits prose that names it. So two figures: "named" (lenient) and "in place" (strict), beside Tobler's own
    outcome per fact from its last gate.
  - **Host: Opus 5.6** (the enhancement note said 5.5; 5.6 is the current Opus), thinking as the model ships
    (adaptive, on). Web search and fetch capped at 20 each per conversation, a fetched page at 15,000 tokens.
  - **Cost is capped in code:** `--budget` (default $40) stops new conversations; a conversation isn't carried on
    past a pause once it has cost $6.
  - **The judge's verdicts aren't checked by this chat.** The spot check names the sheets' facts, so it's Rob's or a
    separate agent's; the report lists every verdict with its quote for it. No number is quoted before that.
- **Approximations.** A fact named with no position counts as named, not in place. "Adjacent" is read as 0.3 km.
  The judge sees at most 90,000 characters of an answer. None of this touches Tobler's own answers.
- **Tested.** `test/withouttobler.test.mjs` (9, made-up facts: the unnamed case names nothing, the quote rule,
  position, totals, the spread between two runs, the report's top holds no fact). `--dry` on two sites. **Not
  tested here:** the API calls and the judge (no key in a chat): the first two-site run in the Action is their test.
## 22 Dec 2026 (~09:30): the OpenStreetMap copy can't answer for a region that lacks a group's file (F107)

- **Why.** Found while diagnosing the country gates' repeat misses (H19). The AU release has no `minor-roads` file
  for Victoria, New South Wales or the ACT: those extracts are carried from 29 Nov, before the group existed.
  `js/osmsnapshot.js` skipped a region lacking the file and still reported the kind as served and complete, so
  minor roads there read as a complete "none" (0 within 1 km of a 162 km² site in Victoria). Invariant 4's hole.
- **What changed.** A kind is served by the copy only where every region its box touches holds the group's file
  (`hasFiles`). Otherwise it goes to Overpass, as any kind the copy can't serve does, and reads "not checked" if
  that fails too. A file that is there and holds nothing is still an answer.
- **No answer moves.** No screen check reads minor roads today (the CAP draft would). The UK gate on the branch,
  `h19-f107-2026-12-22`: 65 of 65, no regressions; 428 of 429 checks the same as the baseline, the other one
  SEPA's private sewage register at R1 (4 to 3), which this code doesn't touch.
- **Approximation.** A region is known by its box, so a neighbour whose box only overlaps the site's counts as
  touched: a site near such a border asks Overpass for that kind when it needn't. The careful side.
- **Asked of the atlas:** the three missing files (`docs/atlas-requests.md`).

## 22 Dec 2026 (~08:10): closing a site with a tab open says what happened, in order (H30's leftover)

- **Why.** With the Report open, closing a site said "Report closed: choose an analysis of Alpha to see its report."
  and then "Closed Alpha. It's saved in this browser.": the first note told someone to choose an analysis of the
  site they had just closed. Found in H30's second step (the entry below), left as it was then because the brief
  said the note must not change. Rob's choice by card, 22 Dec: the corrected pair.
- **What changed.** `clearFindings` (`ws/map.js`) no longer paints the tabs by hand. `setShownRun(null)` there asks
  for the repaint, which paints them at the end of the task, after the site has left the page. The notes are now
  "Closed <site>. It's saved in this browser." then "Report closed: there's no analysis to show any more." Three
  hand `paintTabs` calls are left (`choose`, `initTabs`, `chooseRun`); `BY_HAND` in `test/workspace.test.mjs` and
  `docs/page-map.md` say so.
- **Clear on the map key says the same as before:** "Report closed: choose an analysis of <site> to see its
  report." The site is still in focus there, so the repaint reads the same state the hand call did.
- **Judgement call.** When nothing is on the map (`W.shownRun` already empty), `setShownRun(null)` asks for no
  repaint, where the hand call painted the tabs anyway. Read, not only run: the tabs take their run from
  `W.shownRun` alone (`js/tabrules.js` `runForTabs`), so with it empty there are no tabs and no view to close, and
  that paint did nothing.
- **What moves for a person.** The order and words of two notes when a site is closed with a view open. The view
  closes a microtask later than before, in the same task. No answer, record or run is touched: no gate.
- **Tested.** `scripts/browser-tabs.mjs` has the two cases, desktop and phone (the Report open, then Clear on the
  key; the Report open, then the site closed from All sites and projects, both notes read in order). Run first on
  the code as it was: Clear passed and the close case failed with the old pair, both sizes, so the check sees the
  change. What was run at the push is in the commit message.

## 21 Dec 2026 (~23:55): the page's state, second step: every change says so, and the save is the repaint's last step (H30)

- **Why.** After the first step, 40 hand calls still decided what got repainted, and the site header's paint still put
  the working set in order and asked for the save, so a save depended on someone repainting the header. Ad-hoc
  questions and sharing (a change with no click behind it) need "this changed" to be enough. Rob's brief, 21 Dec 21:35.
- **What changed.**
  - **The hand calls, recounted first** (grep on main): `paintTabs` 9, `paintTree` 14 (and one inside `paintTreeSoon`,
    two callers), `paintChips` 4, `saveSoon` 13 (two of them inside `paintTree`). As briefed.
  - **Moved onto `changed(topic)`, one file a commit:** all 14 of `paintTree` and `paintTreeSoon` itself (gone), all 4
    of `paintChips`, 5 of 9 `paintTabs`. Topics name what changed for whoever reads the code (`places`, `runs`, `set`,
    `library`, `profile`, `units`, `load`); no step is skipped for a topic.
  - **`paintRun` paints the card only.** It ended by painting the tabs; its three callers (a run shown, a
    re-assessment, a units switch) now say what changed. A units switch painted the tabs once per run on the page.
  - **The repaint has five steps:** `set` (the working set's order: `reconcile`, registered by a new
    `initWorkingSet`), `chips`, `tabs`, `tree`, `save` (`saveAfterRepaint`, registered in `initProjects`). A paint
    reads and draws.
  - **One owner for when a repaint saves:** `saveAfterRepaint` in `ws/projects.js`: `signedIn() || places.size ||
    runs.size`. That is `paintTree`'s two conditions as one: its `model.length` was the sites on the page plus one row
    per group of analyses whose site has gone, so it was non-zero exactly when there's a site or an analysis.
  - **`saveSoon` by hand: 10 of 11 gone** (the other two were `paintTree`'s). Each is now a `changed`: a run's record
    changed, a layer taken off a site, a rename, a move between projects, a restore from the archive, layers filled
    in after a restore.
- **Stayed by hand, and why** (each says so beside the call; `test/workspace.test.mjs` lists them and fails on a new one):
  - `paintTabs` in `choose` (`ws/tabs.js`): which tab is open is `T`'s, not `W`'s. And `initTabs`: the first paint.
  - `paintTabs` in `chooseRun` (`ws/map.js`): nothing in `W` changed, and the reach slider calls it on every step.
  - `paintTabs` in `clearFindings`: **tried without it, and the note changed.** With the Report tab open, closing a
    site says "Report closed: choose an analysis of Alpha to see its report." then "Closed Alpha. It's saved in this
    browser." With the paint left to the repaint it says "Closed Alpha…" first, then "Report closed: there's no
    analysis to show any more." (three cases run on main, as changed, and with the call out). The brief: the note
    says the same as now. So the call stays; the repaint that `setShownRun` asks for finds nothing left to do.
    For Rob: the note as it stands tells someone to choose an analysis of the site they have just closed.
  - `saveSoon` in `onDeleted`: signed out, deleting the last site leaves a page the repaint doesn't save.
  - The Data tab's own redraw of "Layers added to this site" on Remove and Put back. Taken out at first (the repaint
    redraws that tab, keyed on the layers); `browser-tabs` then read the list before the redraw, which waits on a
    dynamic import. Put back, so the list is drawn at once and then once more by the repaint, to the same result.
  - The flushes (`flushSave`, `flushAccount`) are untouched: they save now and wait.
- **Judgement calls.**
  - **`reconcile` became a step, not a call from somewhere else.** It has to run before the header is drawn (the kept
    list and the nudge read the order), so it is the repaint's first step. It writes `W.openIds`, which is why it
    isn't a paint.
  - **A profile loading, a units switch and a layer taken off now run the whole repaint**, where they painted one
    part. The cost is the chips, the tabs and the header drawn once; the gain is that nobody chooses.
  - **The place layer's refresh on the map asks for the repaint** (`scheduleRefresh`, where it painted the header).
    It isn't on a pointer move: measured, one drag of a corner with 30 moves repaints once as it starts and once when
    the pointer lifts, on main and as changed. The chips are now drawn with it.
  - **A new `initWorkingSet`** in `workspace.js`, after `initProjects`; the order test's list has it.
  - **`window.__ws.changed`** added for the browser check.
  - **The first step's entry is timed about an hour ahead** (written "~22:30" before this chat started at 21:35).
- **What moves for a person.** Nothing meant to. The chips, the tabs and the header are drawn at the end of the task
  that changed something, not inside it. No answer, record or run is touched: no gate.
- **Tested.** `npm test`, 144 files (3 new tests in `test/workspace.test.mjs`: a paint never saves, reorders or changes
  state, proved on the header's paint as it was and on other broken lines; the hand calls are the listed ones; the
  five steps in order, and a paint that throws doesn't cost the save). New `scripts/browser-repaint.mjs` (16, desktop
  and phone): a site is saved by the repaint that follows it; "Pick up where you left off?" stands through repaints
  of the empty page; new work still dismisses it. Proved by breaking the save's condition: 10 of its 16 fail.
  **Every browser check before and after, one at a time, nothing beside them** (48 on main, 1,946 lines passing; the
  same 48 and the new one after, 1,960 passing), all but `browser-web` and the two voice checks. One failure on the
  way, `browser-tabs` on the Data tab's list (above), fixed and rerun: 102 of 102. `tobler-skills` linked at
  `worker/private` in both copies.
- **Screenshots.** 269 compared pixel by pixel: 136 identical, 133 differ. Nine checks were run on main a second
  time: two runs of main differ from each other as much as main differs from the change (the panel caught mid-scroll,
  the map mid-move, the card's ring mid-fade, the clock on a run card, the welcome card's examples), and where the
  changed page differed from both, a look showed the same content. The phone pictures were looked at.
- **`browser-ux`'s phone plan picture** has two crops (the card's top under the header, or its foot cut off): 2 and 3
  of 5 runs on main, 4 and 1 of 5 after, and 4 and 4 of 8 on the commit before the first step. So it predates H30
  and the repaint doesn't move it: the card is taller than the phone's panel and the picture is taken while the
  panel is still scrolling. The check passes either way (42 of 42, all 18 runs).
- **Not tested.** `browser-web` (needs `wrangler dev`), the two voice checks (need the voice files), Safari, a real
  phone, signed in on the preview. Signed in, the save's step is covered only by `browser-signin` and
  `browser-switcher`'s signed-in halves, which fake the account.
- **Approximations.** None that can change an answer.
- **22 Dec ~07:15, one `setFocus` on the page.** `ws/map.js`'s own (which findings are picked out on the map) is now
  `pickOut`, on Rob's yes by card: it touched a fourth file, `scripts/browser-cluster.mjs`, which calls it through
  `window.__ws`. The pointer-move tripwire in `test/workspace.test.mjs` now matches `setFocus` too. `npm test` 144 of
  144; `browser-cluster`, `run-card`, `keypan`, `popups`, `checks-view`, `focus`, `repaint` and `outofdate` pass with
  the baseline's counts.

## 21 Dec 2026 (~22:30): the page's state, first step: one setter each and one queued repaint (H30; F104 closed)

- **Why.** The architect's review (the project's `claude/state-review-2026-12-21.md`): `W` is in good order; the cost
  is that whoever changes focus or the run on the map has to remember which parts to repaint. F104 was one such miss.
  Rob's yes to the first step (card, ~18:30).
- **What changed.** `js/ws/state.js` gained `setFocus(name)`, `setShownRun(key)`, `changed(topic)` and one `repaint()`
  queued as a microtask, which runs the chips, the tabs and the site header once, in that order. `W` is still the only
  holder; no proxy, no subscription per field, no store. A paint joins with `onRepaint` in its init function
  (`initChat`, `initTabs`, `initRunCards`; invariant 16). `focusPlace` (`ws/places.js`) and `showRunOnMap`
  (`ws/map.js`) are on them and lost their hand calls (four: chips and tabs in one, tabs and the header in the other).
  How it's built: `docs/page-map.md`.
- **Judgement calls.**
  - **The save isn't a fourth step of the repaint yet.** `paintTree` still reconciles the working set and asks for the
    save, under its own conditions (signed out, an empty page saves nothing, so "Pick up where you left off?" stays
    offered). A second, unconditional save in the repaint would have broken that, and a second copy of the conditions
    would be a second owner. So the order is chips, tabs, header, and the save follows from the header as before. It
    becomes its own step when paints stop saving (the review's "paints never save or reconcile").
  - **Every writer of the two fields goes through the setters**, because the test forbids the assignment elsewhere:
    also a rename, a new site, a site put away and `clearFindings`. Those keep their own paint calls for now (later
    steps), so they paint once by hand and once more, to the same result, at the end of the task.
  - **`chooseRun`'s plain `paintTabs()` stays** (the run already shown, focus not moved): nothing in `W` changes there,
    and it's what the reach slider calls on every step, so it must not ask for a full repaint.
  - **`focusPlace` asks for a repaint even when the site was already in focus**, as it always repainted the chips.
  - **Two functions are called `setFocus`:** the new one (the site in focus) and `ws/map.js`'s (which findings are
    picked out on the map). Left as Rob named it; `ws/map.js` doesn't import the new one. Renaming the map's is a
    later, separate change if it confuses.
- **What moves for a person.** Clicking another open site's card now moves the site header and the working set's
  order (F104), and the change is saved as any other. No answer, record or run is touched: no gate.
- **The review's counts, recounted** (grep on main before the change): 29 fields in `W`, yes. Written from one file
  18, two 9, three 2 (`interim`, `library`), counting a set's `add` and a list's `unshift` as writes: yes. `places`
  written only in `ws/places.js`, `runs` only in `ws/runcard.js`: yes. `paintTabs` 11 call sites in 4 files: yes.
  `paintTree`: 15 direct calls in 6 files plus one inside `paintTreeSoon` (3 callers), not 14. `saveSoon`: 13 calls,
  not 14 (the 14th is its definition). About 60 module-level `let`s: 60, of which 20 in `ws/map.js`, not 21. 22 of 26
  files in one import cycle: not recounted.
- **Tested.** `npm test` (4 new in `test/workspace.test.mjs`: the two fields assigned only in `state.js`, proved on
  broken lines; two changes in one tick give one repaint in the fixed order, run on the block cut from `state.js`
  because the page's modules can't be imported in Node; registration only in an init function; the init order in
  `workspace.js`). New `scripts/browser-focus.mjs` (18, desktop and phone): 8 of its 18 fail on main, which is F104.
  Every browser check before and after except `browser-web`, `browser-voice` and `browser-voice-speed`: 48 of 48
  pass after; on main `browser-cap` failed one line while the unit tests ran beside it and passed alone.
- **Not tested.** `browser-web` (needs `wrangler dev`), the two voice checks (need the voice files), Safari, a real
  phone, signed in on the preview. Screenshots were compared pixel by pixel; the ones that differ also differ between
  two runs of main (random welcome examples, map animation), except one crop of `ux-phone-plan` in one run of eight.
- **Approximations.** None that can change an answer.

## 21 Dec 2026 (~18:50): old gate runs out of the private repo's tree (H29); the state step agreed (H30)

- **H29.** `tobler-skills` `eval/replay/runs` held 140 folders, 978 MB, in every chat's clone. Rob's yes to the list
  (card, ~17:55): keep the last three UK runs and `latest.json`; archive the other 137. **Judgement call, then
  Rob's:** the plan said a release asset, but a chat is refused when it tries to make a release, so the choice went
  back to Rob (card, ~18:30) and he chose a branch: `gate-runs-archive`, one 36 MB file, sharing no history with main.
  It's never merged and, like every branch, never deleted. `runs/ARCHIVED.md` on main lists each run and says how to
  get one back.
- **Checked:** the archive against the tree file for file before the delete (1,607 files, no differences), its
  checksum after the push, the private repo's tests, and a fresh clone (60 MB, from 990 MB). No code, test or
  workflow named an archived folder. A delete from the tree, not from history.
- **H30.** Rob's yes (card, ~18:30) to the architect's first step, in its own chat, before ad-hoc questions.

## 21 Dec 2026 (~18:00): gate inputs are the person's words (H26); the page's state reviewed (H30)

- **Why (H26).** The country gates' inputs were drafted by an agent, which chose `other` for five of seven sites,
  a coal mine and a substation among them. A gate should test what a person would get. Rob's yes 21 Dec ~16:30; his
  yes to merge ~17:55 (card).
- **What changed.** Each site in the gates' `sites.json` (private repo) now carries `said`, what a person would type,
  and, where Tobler would ask what's planned, `pick`, the button they'd press. `scripts/gate-inputs.mjs` settles the
  asset from those through `js/assetwords.js` and `js/assetpicks.js`, as a session does; `scripts/replay-gate.mjs`
  screens with the result and prints which route settled it. A set without `said` runs on its drafted inputs, as
  before. Figures the person gave (capacity, tip height) stay as inputs: in a session the analyst copies them.
- **Gated on the branch** (the reports are in the private repo): the UK gate, every must fact with a check
  surfaced, no regressions; the Australian site unmoved; the US site moved, one check no longer run because the
  asset a person would pick for a long overhead line is a row built for short cables (loose-ends F105, Rob's call;
  a product gap, not a gate one).
- **Judgement calls.** The words were written once, before trying them, and not reworded when Tobler's reading
  missed five of fifteen (loose-ends F106): rewording until they pass would be tuning the test. The record keeps
  what a session keeps (a pick is the person's words too), minus a "model's reading" that never happened.
- **Approximation.** In a session the first button is the analyst's guess, a model's. The gate's pick is written
  down so a run is repeatable; what the model would have guessed isn't measured. It can change an answer only
  through which button is pressed, which is now on file per site.
- **Tested.** `npm test`, the private repo's tests, `test/gateinputs.test.mjs` (six cases), three live gate runs.
  Not tested: the five sites with no boundary yet.
- **H30.** The standing architect reviewed the page's state approach (report in the claude.ai project,
  `claude/state-review-2026-12-21.md`). Its answer: keep `W` as the only holder, add a setter each for focus and the
  shown run and one queued repaint. Its claimed fault was reproduced in headless Chrome (the site header doesn't
  follow a click on another site's card; loose-ends F104). No code changed; the call is Rob's.

## 21 Dec 2026 (~16:30): the docs diet (H24): one home per kind of fact, `CLAUDE.md` from 53 KB to 20 KB

- **Why.** The health review (17 Dec) and the whole-project review (20 Dec) both found the written record to be the
  real debt: `CLAUDE.md` grew from 43 KB to 53 KB in the three days after a plan to cut it to 20. Rob's picks (cards,
  ~15:50): move "Decisions that stand" out; add a size test; retire `claude/plan-detail-2026-12-07.md`; clear done
  text from `loose-ends.md`, stale lines from the plan and the "Deleted" lists from `docs-index.md`. Not approved, so
  kept: `claude/plan-reference-2026-12-06.md` and `claude/composer-modes-design-2026-12-13.md`.
- **`CLAUDE.md` now holds rules and where code goes**, with a table of homes at its top. Every invariant keeps its
  rule, its exceptions and its test. What left went, text unchanged (by script), to: `docs/invariants-detail.md`
  (each entry in full, with dates and file lists), `docs/accounts-and-privacy.md` (invariant 7's build),
  `docs/atlas-finds-tobler-keeps.md` (invariant 15's), `docs/configuration.md`, `docs/page-map.md`,
  `docs/running.md`, `docs/releasing.md`, `docs/standing-decisions.md` (with plan-detail's "Decided, no work").
- **The release checklist** is new, in `docs/releasing.md` ("At each release"): archive, clear, the plan, the index,
  the docs against each other, size, one cold-eyes reviewer.
- **`test/docsize.test.mjs`** (the one piece of code, Rob's yes): `CLAUDE.md` over 24 KB fails `npm test`, and so does
  a `docs/` file it points to that isn't there. **Judgement call:** the plan can't be held by a test in this repo (it
  lives in the claude.ai project), so its size is a checklist line only.
- **This file:** the 31 entries of 14 Dec moved to `docs/decisions-archive.md`, unchanged. A week's cut, as the
  checklist says; work package R stays.
- **In the claude.ai project:** the plan rewritten to one page (9 KB from 38 KB: "What changed" is one short entry a
  day for the last week, as its own rule always said; the long versions are the dated entries here);
  `loose-ends.md` cleared of struck and finished text (ids no longer listed are named at its top); `docs-index.md`
  refreshed, its five "Deleted on…" lists removed (each deletion is an entry here or in the archive);
  `plan-detail-2026-12-07.md` deleted after rehoming: "Where things are" to `docs/code-map.md`, "How we work" to
  `claude/lessons.md`, the standing calls to `docs/standing-decisions.md`, the numbers and skills to the plan.
  **Dropped, not rehomed:** its 8 Dec judgement-score figures (every gate run writes its own `judgement.md`).
- **Added to `loose-ends.md` from the 20 Dec review,** so they have a home: F103 (28 of 93 must facts have no check;
  the gate measures no improvement), the 969 MB of old gate runs, the page's state approach, prompt accretion.
- **`docs/worker-atlas-route.md` left alone.** It's a superseded stub; removing it is a delete and wasn't asked.
- **Help pages:** `geodesy.html` watches this file whole; read against the change (below). Two help pages' source
  comments now name the docs the text moved to. No page's words changed.
- **No code changed but the test; no answer can change.**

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
