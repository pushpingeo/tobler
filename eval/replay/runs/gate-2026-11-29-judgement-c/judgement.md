# Judgement score: gate-2026-11-29-judgement-c

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 8 of 64 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 46 of 49 (35 by the feature itself, the rest by its check).
**Screens at the 8-flag limit:** 8 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 8 | 0 | 2 of 2 | 7 of 7 | 3 | 5 | yes |
| R2 | 8 | 0 | 4 of 4 | 2 of 3 | 5 | 3 | yes |
| R5 | 8 | 1 | 5 of 5 | 7 of 8 | 5 | 3 | yes |
| R6 | 8 | 2 | 4 of 4 | 4 of 4 | 6 | 2 | yes |
| R11 | 8 | 0 | 3 of 3 | 6 of 6 | 6 | 2 | yes |
| R17 | 8 | 0 | 4 of 4 | 11 of 11 | 8 | 0 | yes |
| R19 | 8 | 3 | 0 of 0 | 5 of 5 | 3 | 5 | yes |
| R21 | 8 | 2 | 1 of 1 | 4 of 5 | 3 | 5 | yes |

## Risk lines that disagree with their evidence

- R5 F-03: evidence on the site or at its edge; the line doesn't say so. Said: "World Heritage Site wider area containing the site". cites Flow Country on the site.
- R6 F-06: evidence on the site or at its edge; the line doesn't say so. Said: "Overhead power lines, a main road and a railway on or at the edge of the site; turbine blade swept areas and construction access may conflict with them.". cites SP Transmission Gretna-Moffat on the site.
- R6 F-07: says at the edge; the evidence isn't. Said: "at the site edge". nearest cited evidence 0.09 km.
- R19 F-01: evidence on the site or at its edge; the line doesn't say so. Said: "Surface water flooding of part of the site (1 in 200 years)". cites Surface water flooding: on the site: Surface water, medium likelihood (1 in 200 years) (1%) on the site.
- R19 F-02: evidence on the site or at its edge; the line doesn't say so. Said: "Prime agricultural land (Class 2) covers the whole site". cites Farmland grade: on the site: Class 2 (100%) on the site.
- R19 F-03: evidence on the site or at its edge; the line doesn't say so. Said: "Main road (M8) recorded on the footprint". cites M8 on the site.
- R21 F-01: evidence on the site or at its edge; the line doesn't say so. Said: "Culham Brake SSSI 1.69 km away, inside an SSSI Impact Risk Zone". cites SSSI Impact Risk Zones: inside a risk zone; no consultation needed for this kind of development on the site.
- R21 F-07: evidence on the site or at its edge; the line doesn't say so. Said: "Site lies close to Flood Zones 2 and 3 (rivers and sea)". cites Flood zones (rivers and sea): none on the site; nearby: Flood Zone 3 at 30 m, Flood Zone 2 at 20 m at the site's edge.

## Must facts the gate found, in no flag

- R2: Inner Hebrides and the Minches SAC (SAC), 0 km
- R5: A836 (A road), 1.66 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
