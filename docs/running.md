# How things run: tests, checks, Actions, deploys, MCP

*Moved out of `CLAUDE.md` on 21 Dec 2026 (the docs diet, H24), text unchanged unless marked. `CLAUDE.md` keeps the rule; this file keeps how it's built and run. When the build changes, change it here.*

Releases are in `docs/releasing.md`.

- **Tests:** `npm test`, `npm test` in `worker/` and in `web/`. In a fresh clone run `npm ci` first. `worker/` tests, the gate,
  try-requests and the place eval need the private repo at `worker/private` (clone `pushpingeo/tobler-skills` there,
  or set `TOBLER_SKILLS_DIR`); `npm test` doesn't. Changing a private skill or prompt: edit and test it there, bump the
  skill's `version:`, gate it (the gate checks out the private repo's main), then dispatch `worker-deploy.yml` by hand. `npm test` is
  `scripts/run-tests.mjs` (14 Dec, H15): it finds and runs every `test/*.test.mjs` and `mcp/test/*.test.mjs` (a new
  test file needs no line anywhere) plus the `--check` scripts in its `CHECKS`, each in its own process, and lists
  every failure at the end; `node scripts/run-tests.mjs <word>` runs only matching files. The MCP engine test needs the
  private skills and is skipped, and said so, without them. A skip isn't a pass.
- **Browser checks** (`scripts/browser-*.mjs`, 63; all run nightly on main by `browser-nightly.yml`, 02:17 UTC, a
  failure opens an issue, since 16 Dec, H15): `node --import ./scripts/route-local.mjs scripts/browser-x.mjs`
  needs no server (a backgrounded `http.server` can be refused by the session's safety check). The model, network
  and ArcGIS are faked, so they prove the page, not the answer. A route that blocks outside services must match only
  `https://` addresses, or it blocks Tobler's own files. A scripted check must queue exactly the model calls the page
  will make. A first run stops at its plan card: `goPlan(page)` from `scripts/plan-go.mjs` reads it and presses its
  button.
- **Tobler's names on the real map** (`scripts/live-labels.mjs`, F192): a deployed page, both basemaps, nothing faked; is the site's name drawn, and does every label font arrive? The browser checks refuse the basemaps, so only this can say.
  Nightly in `release-watch.yml`, for asktobler.com and the preview; an issue if it fails. Run it by hand after a basemap change.
- **Reading the OpenStreetMap copy in a real browser, cache on** (`scripts/live-osm-reads.mjs`, F137 and F138): no routes, since Playwright switches the cache off
  when it serves a page itself. It serves the repo on 127.0.0.1 with the real door (`web/worker.js`), or takes `--base=https://beta.asktobler.com`; WebKit
  through `browser-webkit.yml` with `checks=osm-reads`. Run it after any change to `js/osmsnapshot.js`, `js/wholerange.js`, the FlatGeobuf bundle or the
  door, and on the preview after the deploy: Cloudflare's keeping only happens on asktobler.com's own addresses, never on workers.dev. A big file is cold once
  per Cloudflare location, so name places not read lately. The nightly runs it against the preview on six British places (`osm-reads-live`; Rob's yes, 24 Dec).
- **Placing a map figure's C** (`scripts/wasm/figuresearch.c`): after a change, `sh scripts/wasm/build.sh` (clang and wasm-ld, LLVM 18; both are in a chat's
  workspace) and commit the source, `js/figuresearch.wasm` and `built.sha256` together; `test/figurefast.test.mjs` fails if they don't match. Then score it
  on the real figures (`tobler-skills` `eval/figures/README.md`). `browser-figure-time` places a made-up figure at a phone's size, with real OpenStreetMap
  lines, so it needs the network; `/figure-time.html` is the same thing to open on a real phone.
- **An opened finding, and a new site beside an old analysis** (`scripts/browser-finding.mjs`): a stored real run, desktop and phone. Run it after a change to the run card's findings, `featureList`, the phone's strip, what leaves the map when a site is made or chosen, or the drawing tools.
- **What comes next is on the screen** (`scripts/browser-inview.mjs`, U28): a plan's button and a running analysis's progress card, at two laptop sizes and a phone. Run it after a change to a card's layout, `showCard`, or what a turn leaves at its end.
- **What's cut out of a site** (`scripts/browser-cutouts.mjs`, F68): a file with cut-outs, edited, reloaded and filled by choice. `FILE=<a GeoJSON>` runs it on a real site. Run it after a change to how a site is made, drawn or edited.
- **Kept work, two pages at once** (`scripts/browser-state.mjs`): two tabs, two devices, a page left mid-save, another account signing in under an open page, a site's note and link, a phone's analyses with their shapes away. A step that a
  listed fault breaks today prints `KNOWN` and doesn't fail the check; when the fault is fixed the step fails until it's taken off `KNOWN` in the script. Run it after a change to
  what's saved or who's signed in. It serves the page from a server of its own (HTTPS, a certificate made for the run with `openssl`), so it runs with or without
  `route-local`: a request made as a page unloads never reaches a Playwright route, and looks lost when it wasn't.
- **Speed and memory on real-size analyses** (`scripts/browser-realsize.mjs`): three made-up analyses of about 10 MB (`test/fixtures/realsize-record.mjs`), signed in, at a
  phone's size, held to limits on the longest freeze and on script memory; why each limit is what it is stands beside it. The other checks' fixtures are 0.04 to 1.8 MB. Run it, **alone**, after a change
  to what's drawn, saved or held; `--runs=3 --measure` for figures before and after. A limit over for a listed fault prints `KNOWN`. Headless Chrome with software graphics: not a phone's timings.
- **A site from a figure, through the panel** (`scripts/browser-figure.mjs`): a made-up figure from real OpenStreetMap lines, as a PDF, a screenshot on its side
  and one whose scale bar has to be clicked, desktop and phone, with the refusals; needs the network. `--base=https://beta.asktobler.com/` runs it on the preview.
  After any change to `js/figuretrace.js`, `js/figurevectors.js` or what they use, score the real figures too, `wobble.py` above all (`tobler-skills`
  `eval/figures/README.md`). OpenCV's side of the unit test: `scripts/figure-trace-fixtures.py`.
- **A PDF's way in, by its number of pages** (`scripts/browser-figure-pages.mjs`): 1, 2, 3, 12 and 200 pages dropped and what's offered for each, its pages to choose from, the country taken from the place, and one placed from page 9.
  Run it after any change to how files come in, or to the figure panel; needs the network.
- **The card where the AI copies what's printed on a figure** (`scripts/browser-figure-copy.mjs`, V1): a yes, a no, a failure, a disagreement, typed values kept, and replies that arrive too late, on desktop and a short phone screen,
  with the model and the place search faked. Run it after a change to `js/figurecopy.js` or the figure panel. It proves the page; whether the copy is right is the trial's job (`tobler-skills` `eval/figures/README.md`), and
  `copy_reader.py` there runs the page's own reader over every stored reply.
- **Played-through conversations** (23 Dec): `scripts/journey.mjs` lets a separate agent use the live preview as a person
  would, seeing only screenshots, while what the page believes goes to a hidden log. Real model and data, about a cent
  or two each on Haiku. Not a check. The brief and how to read the result: `claude/reviewers.md`, "The simulated user".
- **Actions** start through the REST API (`gh workflow run` needs GraphQL, which isn't available):
  `gh api -X POST repos/pushpingeo/tobler/actions/workflows/<file>/dispatches -f ref=main …`. The digest:
  `log-digest.yml` with `-f 'inputs[days]=7'`, about 4 minutes.
- **The georeferenced PDF's own check:** `python3 scripts/geopdf-check.py` makes a sheet in each kind of grid and
  reads it back with GDAL and pyproj. Needs `gdal-bin`, `pyproj` and Pillow (`apt-get update && apt-get install -y
  gdal-bin`, `pip install pyproj` work in a chat's workspace). Not in `npm test` or the nightly: run it when
  `js/sheetpdf.js` or `ownGeographic` changes.
- **The data pack's QGIS project, in QGIS:** `scripts/qgis-pack-check.py <project.qgs> [picture.png]` (how to install
  QGIS is at its top). It lists what the Layers panel would show and fails on an entry with nothing behind it. Run it
  when `qgisProject` in `js/datapack.js` changes; `browser-sheet` leaves a whole pack in `/tmp/tobler-sheet/`.
- **`browser-desk-report`** draws the contamination report in both shapes from one record (`--record=<file>`, or a made-up site), desktop, phone
  and PDF, into `/tmp/tobler-desk/`; `--live` lets the real map tiles through.
- **The model without Tobler** (V4, 22 Dec): `scripts/without-tobler.mjs`, run only by the "Without Tobler" Action in
  `tobler-skills` (it reads the answer sheets): `gh api -X POST repos/pushpingeo/tobler-skills/actions/workflows/without-tobler.yml/dispatches -f ref=main -f 'inputs[args]=--label=<label> --sites=R1,R19 --repeats=1'`.
  `--budget` caps the spend in USD; the same label carries on from saved transcripts. **It runs only on
  `EVAL_ANTHROPIC_API_KEY`, a key in its own workspace** (22 Dec: its first trial, on the shared key, took Tobler's AI
  down on the live site; decisions.md 22 Dec ~10:30). Not set yet: Rob creates it. Results and how to read them:
  `tobler-skills` `eval/without/README.md`. A build chat reads a report's totals only.
- **The desk study's test set** (V7): `scripts/desk-gate.mjs`, run by the "Desk study test" Action in `tobler-skills`
  (args `--label=<label>`; development sites only, unless `--set=held-back`). The sheets, the class rule and what a build
  chat may read: `tobler-skills` `eval/desk-study/README.md`.
  To tell chance from cause: `--repeat=20` (with `--effort=default,high` to compare efforts) reads each development site once and
  reviews it 20 times; five sites take 5 to 7 minutes and about $0.25. Three ordinary runs can't show steadiness.
- **Follow-ups:** does an answer go to the right site when several are open? `followups.yml` in `tobler-skills` (`-f 'inputs[args]=--label=<x> --set=dev --repeats=5'`,
  `inputs[tobler_ref]`, `inputs[skills_ref]`), about 14 cents and 4 minutes. After any change to the conversation's prompt, tools or focus. `--set=held` only to confirm.
- **Rules:** does the model do what each conversation rule says, for the bullets follow-ups never calls for (typed coordinates, datums, a dropped
  file, a failed service, a tool result carrying an instruction)? `scripts/rules.mjs`; cases and their format in `tobler-skills` `eval/rules/`; marked by
  code. `rules.yml` there (`-f 'inputs[args]=--label=rules-<x> --set=dev --repeats=5'`; `--variants=base,b6` takes one rule out of the prompt, numbered by
  `scripts/prompt-rules.mjs`, which follow-ups takes too). `--script=<file>` plays it with no model, to prove a case and the marker; `--rescore=<label>`
  marks saved replies again. About 13 cents a run. Read replies by hand before quoting a figure from a new case.
- **Live replays:** `try-requests.yml` with `-f 'inputs[requests]=<one conversation per line; " >> " between turns>'`.
  Every first run is held for its plan (1 Dec), so add `" >> Yes, go ahead"` or nothing runs. Read the log with
  `gh api repos/pushpingeo/tobler/actions/runs/<id>/logs` (a zip; unzip into a new empty folder).
- **The workspace** reaches GitHub, package registries, `*.arcgis.com`, the EPSG registry (`apps.epsg.org/api/v1`),
  `*.workers.dev`, asktobler.com and beta.asktobler.com (14 Dec; `curl` a page's release tag or `/health`), not data.asktobler.com. Check a
  deploy on asktobler.com with the cloud browser. It may open an ArcGIS authorize address to check a redirect URI;
  never sign in there.
- **New files are served only once git knows them:** `web/build.mjs` serves what `git ls-files` lists, so `git add` a
  new page file before `node build.mjs` and `wrangler dev`, or the page 404s on it (5 Dec).
- **Stored runs (B5, 5 Dec):** tobler-web's `/runs` (R2 bucket `tobler-runs`, 90 days, made by
  `r2-runs-setup.yml`) holds a run's share code under its hash; pages read `?run=<id>` (`js/storedruns.js`,
  `pageCode` in `js/runsource.js`); Copy link stores and copies the short link (`js/copylink.js`). A run with a
  secured service's data is never stored. `browser-web` checks it against `wrangler dev` and the live address.
  `browser-about` (the landing page and the way into the app) needs a real server too: `npx wrangler dev --env beta --port 8787` in `web/`, or the preview.
- **Pushing:** fetch and rebase first (several chats push to main); `git -c push.negotiate=true push origin
  HEAD:main`. A push lands on beta.asktobler.com, not asktobler.com (above); say "on the preview" when reporting it. On a conflict in `index.html` or `report.html` take main's and re-run `node scripts/stamp.mjs`. (Test files
  aren't listed in `package.json` any more, so its test line no longer conflicts.) Bring a clone up to date with `git merge --ff-only
  origin/main`. If the session's safety check refuses a push to main, don't work round it: push a branch and tell
  Rob. Rerun tests and browser checks after every rebase.
- **MCP (B6, 5 Dec):** `tobler-mcp` (`mcp/`, its README): a Worker, Durable Objects per key and per day, and a
  container running `mcp/engine.mjs` (the page's tools and the sealed screen in Node). `mcp-deploy.yml` redeploys it on
  any change to `js/`, `catalogue/`, `data/ref/`, `skills/` or `mcp/` (its image holds the core), then runs
  `mcp/client-check.mjs` live; dispatch it by hand after a change to `tobler-skills`, and with `screen=yes` for a real
  screen. A change to a page tool's schema needs `node mcp/build-tools.mjs` (root `npm test` checks `mcp/tools.json`).
- **ArcGIS app:** "Ask Tobler", client ID `4GhkbypqSzSYKEb2`, in Rob's own org (`linlithgow.maps.arcgis.com`), never
  an employer's. Redirects: asktobler.com, pushpingeo.github.io/tobler and localhost:8080, each `/oauth.html`.

## Before pushing to main, in full

- `node scripts/stamp.mjs`, then `npm test` (which includes the invariants).
- **The replay gate**, for any push that can change an answer (checks, the catalogue, skills, reach, the run, data
  tools). **Private since 5 Dec** (Rob): the replay set and the gate's workflow live in `pushpingeo/tobler-skills`
  (`eval/replay/`, `.github/workflows/replay-gate.yml`), so its answer sheets and logs aren't public. Push a change to
  that repo's `.github/replay-gate-request` (tests tobler's main), or dispatch its workflow with `tobler_ref=<branch>`
  to gate a branch; results commit there. Put only the top of its `report.md` in a public push note. A regression is
  fixed or explained to Rob before the next push. Never open or tune to `eval/replay/*/expected.json`: it's the answer
  sheet (`eval/replay/README.md` in tobler-skills).
- Run the browser checks the change touches (`scripts/browser-*.mjs`; no server needed, see "How things run") and
  look at the phone screenshots.
- Search for the commercial site-report product's name before any push touching checks, distances or skills. It
  must never appear in the repo.
- **The docs** (`help/`, Rob, 8 Dec): each page lists what it was written from in `help/watch.json`, and `npm test`
  fails (`test/helpwatch.test.mjs`) when one of those has changed since the page was last read against it. Read the
  page it names against your change, correct it where it's now wrong, then `node scripts/docs-watch.mjs reviewed
  <page>`; never record a page you haven't read. A change to words people read, a limit, a default or a step of a run
  that the watch didn't raise still gets a look at the page that describes it, and a narrower or new source in
  `help/watch.json`. Prefer a page that reads its figures from the files a run reads (`checks.html`, the developable
  area's tables) to one that types them; a figure that must be typed is pinned in `test/help.test.mjs`. A change to a
  skill in `tobler-skills` is checked with that repo present (`TOBLER_SKILLS_DIR`), where its version is watched. A
  new skill gets a page from `docs/help-skill-template.html`, a line in `help/nav.js` and an entry in the watch.
- **This file is watched the same way** (16 Dec, Rob): `repo` in `help/watch.json` lists what it claims about where
  things are (the run's and the page's folders, the config files, the browser checks, the workflows, the readers and
  pins switches, the invariants test). When `npm test` raises `CLAUDE.md`, read the sections that describe the change,
  correct them, then `node scripts/docs-watch.mjs reviewed CLAUDE.md`. Add a source when you add a claim worth
  keeping true.
- Tell Rob what was and wasn't tested, and log judgement calls in `docs/decisions.md`.
