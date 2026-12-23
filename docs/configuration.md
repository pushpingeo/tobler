# The check configuration: where a check's lines live

*Moved out of `CLAUDE.md` on 21 Dec 2026 (the docs diet, H24), text unchanged unless marked. `CLAUDE.md` keeps the rule; this file keeps how it's built and run. When the build changes, change it here.*

Design: `claude/configuration-design.md`.

- **Checks measure.** One report line each, always found, none found or not checked; data, not code, read by
  `js/checks.js`. A new must-check is a line in the configuration, not code in the run.
  **Since switch-over (7 Dec) `catalogue/config/` is the source; edit it by hand** (`catalogue/checks.json` is gone,
  frozen as `test/fixtures/checks-before-switch-over.json`). Three parts (design: `claude/configuration-design.md`):
  - **The check** (`catalogue/config/checks.json`): meaning, answer, where it applies, Tobler's default
    (`default: { reach_km, must, why }`), and `bound_in`, the files holding its lines in the order they're read.
  - **Practice** (`practice` in a country's file, keyed by where the site is): reach and must, with why and source;
    applied at run time second, after Tobler's default (`js/reach.js` `resolveReaches`; each step is recorded in the
    check's `reach_steps`). Only a file with a `country` has practice.
  - **Bindings and gaps** (keyed by where the data is: `uk.json`, `world.json`, `eu.json`, `us.json`, `nl.json`, `au.json`; `uk.json`, `us.json`,
    `nl.json` and `au.json` also carry practice): a layer is an
    atlas record (`atlas_id`), an OpenStreetMap kind (`osm`) or a keyed service outside the atlas (`service`, 9 Dec:
    `historic-maps`, asked by `js/datatools.js` through the Worker, its record held in the binding); it has an
    `id` (`<file>.<check>.<region>`), `role` (`primary` or `supplementary`) and `fields` (`name`, `code`, `class`,
    `keep`, `say`: the fields said beside a feature's name in the line the analyst reads, and `edition`: the field naming
    the map edition a label was read off); a gap (no layer yet) is `pending`, with `ask` where there's a body to ask. A check's lines are read file
    by file in `bound_in` order, each file's layers before its gaps; a new file in `bound_in` needs lines there.
  `js/countryconfig.js` puts them back into the old in-memory shape (`sources`, `reach_km`, `name_field`…), so code
  reading the catalogue is unchanged; `test/countryconfig.test.mjs` refuses what doesn't fit. A new country is a new
  file plus `CONFIG_PARTS`; a region is in one file only. **`nl.json` and `au.json` are generated** from
  `scripts/draft-config/map.json` by the draft script: edit the map and re-run it, never the drafts by hand. `uk.json`
  and `us.json` are edited by hand.
