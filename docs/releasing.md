# Releasing: the preview, a release, a hotfix, staged deploys

*Moved out of `CLAUDE.md` on 21 Dec 2026 (the docs diet, H24), text unchanged unless marked. `CLAUDE.md` keeps the rule; this file keeps how it's built and run. When the build changes, change it here.*

- **Release and preview (H6, 14 Dec):** asktobler.com is `tobler-web` and `tobler-api`; beta.asktobler.com is
  `tobler-web-beta` and `tobler-api-beta` (`[env.beta]` in `web/wrangler.toml` and `worker/wrangler.toml`; the
  preview shares the release's counters, session logs and stored runs; `js/config.js` `apiFor` picks the API by host).
  **A push to main reaches the preview only** (web-deploy, worker-deploy; MCP tracks the preview and links to its
  pages). **asktobler.com changes only through `release.yml`** (by hand, Rob's yes): it checks the version (vN from
  main, vN.M from `release/vN`), runs every test, refuses a commit without a covering replay gate run
  (`scripts/release-gate.mjs`: a full gate on these commits, or earlier ones with no change since in `js/`,
  `catalogue/`, `data/`, `skills/` or tobler-skills' `skills/`, `src/`; regressions only with Rob's words), tags both
  repos, deploys tobler-api then tobler-web from the tags, and pushes the tags. `dry_run=yes` (the default) does
  everything but deploy and tag. **A hotfix:** fix on main first; `git checkout -b release/v1 v1`, cherry-pick the fix,
  push the branch; gate it (`replay-gate.yml` with `tobler_ref=release/v1` and the same `skills_ref`); dispatch `release.yml` on
  `release/v1` with `version=v1.1`, `skills_ref=` that release's tobler-skills tag (`TOBLER_SKILLS_TOKEN` reads and
  writes since 15 Dec, R28, so both repos carry the tag from v2 on; v1's tobler-skills commit is named in tobler's v1
  tag message). Every run record says which version made it (`release`,
  `js/release.js`). **Nightly** (`release-watch.yml`): the atlas contract (`scripts/atlas-contract.mjs`) for the
  release asktobler.com serves and for main, plus browser-web and the API check on asktobler.com; a failure opens an
  issue. **Deploys are staged** (step 3; `scripts/staged-deploy.sh`): a version is uploaded with no traffic and its
  secrets, checked, then promoted; a failed check leaves the old version serving, a failed live check after promoting
  rolls back. tobler-web and tobler-web-beta are checked by `browser-web` at the version's preview address
  (`isWebHost` in `js/config.js` knows those). Both APIs have no preview address (Durable Objects; tobler-api-beta by its
  bindings to tobler-api's) and are checked at 0% beside the old version, by a version override, with
  `worker/live-check.mjs`; every API reply names its version (`x-tobler-version`). A new Durable Object class can't go
  up as a version: that deploy fails and needs a plain `wrangler deploy` by hand. MCP deploys then checks, and a failed
  check redeploys the commit that served before (`mcp-deploy.yml`). Each deploy workflow takes `fail_check=yes` by
  hand to show the failure path.

## The front page

`FRONT_PAGE = "landing"` (`web/wrangler.toml`) makes `/` the landing page for new people; anyone signed in (the session
cookie) or on a link for the map (`?open=`, `?place=`…) is sent on to `/app` by `front` in `web/worker.js`, and anyone with sites
kept in the browser by the page itself. It's set for the preview only, so a release carries the page (at `/about`) and the
app at `/app`, but `/` on asktobler.com stays the app. **To switch asktobler.com over: Rob's yes, then a `[vars]` table with
the same line above `[env.beta]`, and a release.** A script that wants the app's own page opens `/?app=1`, which works before and
after the switch.

## At each release: the docs checklist (Rob, 21 Dec; the docs diet)

*Written here, not moved from `CLAUDE.md`.* A release is the weekly beat. Before Rob's yes, the chat cutting it does
these, in order, and says in `docs/decisions.md` that it did:

1. **Archive.** Move `docs/decisions.md` entries more than a week old to the top of `docs/decisions-archive.md`,
   unchanged, and correct both files' opening lines. Keep an entry code points to (work package R).
2. **Clear.** In `claude/loose-ends.md`, remove struck items and the finished parts of open ones, keeping each open
   item's "Left" lines. Their history is in `docs/decisions.md`.
3. **The plan.** "Where we are" says only what's true today; "What changed" keeps about a week; "Next" lists only
   what isn't built.
4. **The index.** Refresh `claude/docs-index.md`: every project doc listed once, with whether it's built, open or
   history.
5. **Against each other.** Read the plan, `CLAUDE.md`, `loose-ends.md` and the index side by side for anything said
   twice or said differently. One home per kind of fact (the table at the top of `CLAUDE.md`); the other becomes a
   pointer.
6. **Size.** `npm test` holds `CLAUDE.md` under 24 KB (`test/docsize.test.mjs`). If it's near, move build detail to
   a `docs/` file; don't raise the limit without Rob's yes.
7. **Cold eyes.** Run one standing reviewer (`claude/reviewers.md`) on what the release holds, and reproduce any
   fault it claims before acting.
