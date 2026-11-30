# Judgement score: gate-dev

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 0 of 96 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 58 of 60 (43 by the feature itself, the rest by its check).
**Lines whose place words code wrote:** 96 of 96. **Of those, where the analyst wrote place words anyway (overruled):** 9.
**Screens at the analyst's flag limit** (12): 6 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 12 | 0 | 2 of 2 | 9 of 9 | 4 | 8 | yes |
| R2 | 12 | 0 | 4 of 4 | 5 of 5 | 8 | 4 | yes |
| R5 | 12 | 0 | 5 of 5 | 8 of 9 | 8 | 4 | yes |
| R6 | 11 | 0 | 4 of 4 | 4 of 4 | 7 | 4 | no |
| R11 | 12 | 0 | 3 of 3 | 10 of 10 | 8 | 4 | yes |
| R17 | 12 | 0 | 4 of 4 | 13 of 13 | 12 | 0 | yes |
| R19 | 11 | 0 | 0 of 0 | 5 of 5 | 3 | 8 | no |
| R21 | 14 | 0 | 1 of 1 | 4 of 5 | 5 | 9 | yes |

## Analyst place words overruled

- R5 F-08: the concern left off the line (said "crossing the site").
- R6 F-06: the concern left off the line (said "near").
- R6 F-08: the concern left off the line (said "near").
- R11 F-05: the concern left off the line (said "on the site").
- R11 F-07: the concern left off the line (said "near").
- R19 F-01: the concern left off the line (said "neighbouring").
- R19 F-03: the concern left off the line (said "near").
- R19 F-06: the thing's name replaced by the check's (said "Nearby").
- R19 F-11: the concern left off the line (said "near").

## Must facts the gate found, in no flag

- R5: A836 (A road), 1.66 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
- Since 29 Nov the line's place words are code's, so a fault in it is code's or a fault in the analyst's what or concern that the guard missed.
