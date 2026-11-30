# Judgement score: gate-2026-11-30-office-loop

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 0 of 100 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 58 of 60 (44 by the feature itself, the rest by its check).
**Lines whose place words code wrote:** 100 of 100. **Of those, where the analyst wrote place words anyway (overruled):** 6.
**Screens at the analyst's flag limit** (12): 7 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 12 | 0 | 2 of 2 | 9 of 9 | 5 | 7 | yes |
| R2 | 18 | 0 | 4 of 4 | 5 of 5 | 10 | 8 | yes |
| R5 | 12 | 0 | 5 of 5 | 9 of 9 | 8 | 4 | yes |
| R6 | 12 | 0 | 4 of 4 | 4 of 4 | 9 | 3 | yes |
| R11 | 12 | 0 | 3 of 3 | 10 of 10 | 8 | 4 | yes |
| R17 | 12 | 0 | 4 of 4 | 12 of 13 | 12 | 0 | yes |
| R19 | 10 | 0 | 0 of 0 | 5 of 5 | 3 | 7 | no |
| R21 | 12 | 0 | 1 of 1 | 4 of 5 | 4 | 8 | yes |

## Analyst place words overruled

- R1 F-10: the concern left off the line (said "nearby").
- R2 F-05: the concern left off the line (said "neighbouring").
- R17 F-02: the concern left off the line (said "neighbouring").
- R19 F-07: the concern left off the line (said "beside").
- R21 F-03: the concern left off the line (said "near").
- R21 F-12: the concern left off the line (said "near").

## Must facts the gate found, in no flag

- R17: East Coast Main Line (railway), 0 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
- Since 29 Nov the line's place words are code's, so a fault in it is code's or a fault in the analyst's what or concern that the guard missed.
