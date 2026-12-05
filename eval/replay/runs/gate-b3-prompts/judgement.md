# Judgement score: gate-b3-prompts

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 0 of 101 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 58 of 60 (46 by the feature itself, the rest by its check).
**Lines whose place words code wrote:** 101 of 101. **Of those, where the analyst wrote place words anyway (overruled):** 5.
**Screens at the analyst's flag limit** (12): 7 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 12 | 0 | 2 of 2 | 9 of 9 | 4 | 8 | yes |
| R2 | 17 | 0 | 4 of 4 | 5 of 5 | 11 | 6 | yes |
| R5 | 12 | 0 | 5 of 5 | 9 of 9 | 8 | 4 | yes |
| R6 | 11 | 0 | 4 of 4 | 4 of 4 | 8 | 3 | no |
| R11 | 12 | 0 | 3 of 3 | 10 of 10 | 10 | 2 | yes |
| R17 | 13 | 0 | 4 of 4 | 12 of 13 | 11 | 2 | yes |
| R19 | 12 | 0 | 0 of 0 | 5 of 5 | 3 | 9 | yes |
| R21 | 12 | 0 | 1 of 1 | 4 of 5 | 4 | 8 | yes |

## Analyst place words overruled

- R2 F-10: the concern left off the line (said "on the site").
- R6 F-07: the concern left off the line (said "next to").
- R19 F-08: the concern left off the line (said "nearby").
- R19 F-12: the concern left off the line (said "near").
- R21 F-04: the concern left off the line (said "close").

## Must facts the gate found, in no flag

- R17: East Coast Main Line (railway), 0 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
- Since 29 Nov the line's place words are code's, so a fault in it is code's or a fault in the analyst's what or concern that the guard missed.
