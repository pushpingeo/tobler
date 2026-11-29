# Judgement score: gate-2026-11-29-judgement

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 0 of 64 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 44 of 49 (34 by the feature itself, the rest by its check).
**Screens at the 8-flag limit:** 8 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 8 | 0 | 2 of 2 | 7 of 7 | 3 | 5 | yes |
| R2 | 8 | 0 | 4 of 4 | 2 of 3 | 5 | 3 | yes |
| R5 | 8 | 0 | 5 of 5 | 7 of 8 | 5 | 3 | yes |
| R6 | 8 | 0 | 4 of 4 | 4 of 4 | 5 | 3 | yes |
| R11 | 8 | 0 | 3 of 3 | 5 of 6 | 6 | 2 | yes |
| R17 | 8 | 0 | 4 of 4 | 11 of 11 | 8 | 0 | yes |
| R19 | 8 | 0 | 0 of 0 | 4 of 5 | 3 | 5 | yes |
| R21 | 8 | 0 | 1 of 1 | 4 of 5 | 3 | 5 | yes |

## Must facts the gate found, in no flag

- R2: Inner Hebrides and the Minches SAC (SAC), 0 km
- R5: A836 (A road), 1.66 km
- R11: Strathaven airfield (airfield), 2.11 km
- R19: Edinburgh to Bathgate and Glasgow railway (railway), 0.14 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## The same site, screened more than once

Runs: gate-2026-11-29-judgement, gate-2026-11-29-judgement-b, gate-2026-11-29-judgement-c. Overlap is the share of cited checks two runs have in common (1 is identical). Runs with different labels may differ in code as well as in the model's call; a true repeat is the same commit screened again.

| Site | Overlap | Lowest pair | Cited every time | Cited in some runs only |
|---|---|---|---|---|
| R1 | 0.9 | 0.85 | 11 | bio.national-sites, bio.spa |
| R2 | 0.96 | 0.93 | 14 | community.schools |
| R5 | 1 | 1 | 14 | none |
| R6 | 0.84 | 0.76 | 13 | bio.ramsar, bio.spa, community.schools, water.surface-water |
| R11 | 0.71 | 0.7 | 12 | heritage.battlefields, heritage.parks-gardens, landscape.national-landscapes, landscape.national-parks, material.aerodromes, material.pipelines, material.power-lines, material.substations |
| R17 | 0.86 | 0.8 | 12 | bio.sac, community.schools, water.source-protection |
| R19 | 0.93 | 0.9 | 9 | material.railways |
| R21 | 0.79 | 0.69 | 9 | bio.national-sites, bio.sssi-irz, landscape.national-landscapes, material.main-roads |

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
