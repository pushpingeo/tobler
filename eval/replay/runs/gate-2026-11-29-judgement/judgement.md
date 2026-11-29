# Judgement score: gate-2026-11-29-judgement

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 4 of 64 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 44 of 49 (34 by the feature itself, the rest by its check).
**Screens at the 8-flag limit:** 8 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 8 | 0 | 2 of 2 | 7 of 7 | 3 | 5 | yes |
| R2 | 8 | 1 | 4 of 4 | 2 of 3 | 5 | 3 | yes |
| R5 | 8 | 1 | 5 of 5 | 7 of 8 | 5 | 3 | yes |
| R6 | 8 | 0 | 4 of 4 | 4 of 4 | 5 | 3 | yes |
| R11 | 8 | 0 | 3 of 3 | 5 of 6 | 6 | 2 | yes |
| R17 | 8 | 0 | 4 of 4 | 11 of 11 | 8 | 0 | yes |
| R19 | 8 | 1 | 0 of 0 | 4 of 5 | 3 | 5 | yes |
| R21 | 8 | 1 | 1 of 1 | 4 of 5 | 3 | 5 | yes |

## Risk lines that disagree with their evidence

- R2 F-02: evidence on the site or at its edge; the line doesn't say so. Said: "Site lies in river and coastal flood zones and in surface-water flood areas". cites Flood zones (rivers and sea): on the site: River, medium likelihood (1 in 200 years) (2%), Coastal, medium likelihood (1 in 200 years), River, low likelihood (1 in 1,000 years) (2%), Coastal, low like on the site.
- R5 F-05: evidence on the site or at its edge; the line doesn't say so. Said: "Overhead power lines cross or lie next to the site, and a substation is 0.4 km away". cites Power line (132 kV) on the site.
- R19 F-02: evidence on the site or at its edge; the line doesn't say so. Said: "The site is Class 2 agricultural land.". cites Farmland grade: on the site: Class 2 (100%) on the site.
- R21 F-01: evidence on the site or at its edge; the line doesn't say so. Said: "Culham Brake SSSI 1.69 km away, inside an SSSI risk zone". cites SSSI Impact Risk Zones: inside a risk zone; no consultation needed for this kind of development on the site.

## Must facts the gate found, in no flag

- R2: Inner Hebrides and the Minches SAC (SAC), 0 km
- R5: A836 (A road), 1.66 km
- R11: Strathaven airfield (airfield), 2.11 km
- R19: Edinburgh to Bathgate and Glasgow railway (railway), 0.14 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
