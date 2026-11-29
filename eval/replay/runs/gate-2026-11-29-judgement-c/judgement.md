# Judgement score: gate-2026-11-29-judgement-c

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 1 of 64 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 46 of 49 (35 by the feature itself, the rest by its check).
**Screens at the 8-flag limit:** 8 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 8 | 0 | 2 of 2 | 7 of 7 | 3 | 5 | yes |
| R2 | 8 | 0 | 4 of 4 | 2 of 3 | 5 | 3 | yes |
| R5 | 8 | 0 | 5 of 5 | 7 of 8 | 5 | 3 | yes |
| R6 | 8 | 1 | 4 of 4 | 4 of 4 | 6 | 2 | yes |
| R11 | 8 | 0 | 3 of 3 | 6 of 6 | 6 | 2 | yes |
| R17 | 8 | 0 | 4 of 4 | 11 of 11 | 8 | 0 | yes |
| R19 | 8 | 0 | 0 of 0 | 5 of 5 | 3 | 5 | yes |
| R21 | 8 | 0 | 1 of 1 | 4 of 5 | 3 | 5 | yes |

## Risk lines that disagree with their evidence

- R6 F-07: says at the edge; the evidence isn't. Said: "at the site edge". nearest cited evidence 0.09 km.

## Must facts the gate found, in no flag

- R2: Inner Hebrides and the Minches SAC (SAC), 0 km
- R5: A836 (A road), 1.66 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
