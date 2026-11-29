# Judgement score: gate-2026-11-28-wirral

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 3 of 62 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 44 of 48 (31 by the feature itself, the rest by its check).
**Screens at the 8-flag limit:** 7 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 6 | 0 | 2 of 2 | 6 of 6 | 2 | 4 | no |
| R2 | 8 | 0 | 4 of 4 | 2 of 3 | 5 | 3 | yes |
| R5 | 8 | 0 | 5 of 5 | 8 of 8 | 5 | 3 | yes |
| R6 | 8 | 0 | 4 of 4 | 4 of 4 | 5 | 3 | yes |
| R11 | 8 | 1 | 3 of 3 | 5 of 6 | 6 | 2 | yes |
| R17 | 8 | 1 | 4 of 4 | 11 of 11 | 8 | 0 | yes |
| R19 | 8 | 0 | 0 of 0 | 4 of 5 | 3 | 5 | yes |
| R21 | 8 | 1 | 1 of 1 | 4 of 5 | 4 | 4 | yes |

## Risk lines that disagree with their evidence

- R11 F-03: evidence on the site or at its edge; the line doesn't say so. Said: "Cumulative landscape and visual effects with existing turbines; Wild Land Area and National Park within 45 km". cites Existing wind turbines: 340 within 45 km (206 on site, 1 at 500 m–1 km, 1 at 1–2 km, 4 at 2–5 km, 10 at 5–10 km, 20 at 10–20 km, 35 at 20–30 km, 63 at 30–45 km); nearest 22 (on site) on the site.
- R17 F-06: evidence on the site or at its edge; the line doesn't say so. Said: "Homes and a school near the site". cites Homes (residential land) on the site.
- R21 F-05: says at the edge; the evidence isn't. Said: "at the site edge". nearest cited evidence 0.08 km.

## Must facts the gate found, in no flag

- R2: Inner Hebrides and the Minches SAC (SAC), 0 km
- R11: Strathaven airfield (airfield), 2.11 km
- R19: Edinburgh to Bathgate and Glasgow railway (railway), 0.14 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## The same site, screened more than once

Runs: gate-2026-11-28-wirral, gate-2026-11-28-presentation-crs, gate-2026-11-28-search-reaches. Overlap is the share of cited checks two runs have in common (1 is identical). Runs with different labels may differ in code as well as in the model's call; a true repeat is the same commit screened again.

| Site | Overlap | Lowest pair | Cited every time | Cited in some runs only |
|---|---|---|---|---|
| R1 | 0.84 | 0.77 | 10 | land.farmland-grade, landscape.national-landscapes, material.aerodromes |
| R2 | 0.76 | 0.71 | 12 | community.schools, heritage.parks-gardens, land.farmland-grade, material.aerodromes, material.main-roads, material.substations |
| R5 | 0.83 | 0.75 | 12 | heritage.listed-buildings, heritage.scheduled-monuments, landscape.national-landscapes, material.main-roads |
| R6 | 0.82 | 0.74 | 14 | bio.ramsar, bio.spa, community.schools, heritage.parks-gardens, material.substations |
| R11 | 0.84 | 0.76 | 13 | heritage.battlefields, heritage.parks-gardens, landscape.national-landscapes, material.aerodromes |
| R17 | 0.72 | 0.64 | 9 | community.schools, heritage.listed-buildings, material.main-roads, material.pipelines, material.power-lines, material.railways |
| R19 | 0.86 | 0.8 | 8 | bio.ancient-woodland, material.railways |
| R21 | 0.74 | 0.62 | 8 | bio.national-sites, bio.sssi-irz, landscape.national-landscapes, material.main-roads, material.substations |

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
