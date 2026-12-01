# Judgement score: gate-r-baseline-2

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 0 of 91 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 56 of 60 (42 by the feature itself, the rest by its check).
**Lines whose place words code wrote:** 91 of 91. **Of those, where the analyst wrote place words anyway (overruled):** 7.
**Screens at the analyst's flag limit** (12): 6 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 12 | 0 | 2 of 2 | 9 of 9 | 6 | 6 | yes |
| R2 | 13 | 0 | 4 of 4 | 5 of 5 | 9 | 4 | yes |
| R5 | 12 | 0 | 5 of 5 | 8 of 9 | 9 | 3 | yes |
| R6 | 12 | 0 | 4 of 4 | 4 of 4 | 9 | 3 | yes |
| R11 | 6 | 0 | 3 of 3 | 8 of 10 | 5 | 1 | no |
| R17 | 12 | 0 | 4 of 4 | 13 of 13 | 11 | 1 | yes |
| R19 | 11 | 0 | 0 of 0 | 5 of 5 | 3 | 8 | no |
| R21 | 13 | 0 | 1 of 1 | 4 of 5 | 4 | 9 | yes |

## Analyst place words overruled

- R2 F-04: the concern left off the line (said "nearby").
- R5 F-11: the concern left off the line (said "near").
- R11 F-02: the concern left off the line (said "nearby").
- R17 F-04: the concern left off the line (said "nearby").
- R17 F-09: the concern left off the line (said "on site").
- R19 F-07: the concern left off the line (said "near").
- R21 F-06: the thing's name replaced by the check's (said "Nearby").

## Must facts the gate found, in no flag

- R5: A836 (A road), 1.66 km
- R11: Lochgoin Reservoir (reservoir), 0 km
- R11: Strathaven airfield (airfield), 2.11 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
- Since 29 Nov the line's place words are code's, so a fault in it is code's or a fault in the analyst's what or concern that the guard missed.
