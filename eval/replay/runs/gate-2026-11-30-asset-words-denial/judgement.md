# Judgement score: gate-2026-11-30-asset-words-denial

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 0 of 91 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 57 of 60 (43 by the feature itself, the rest by its check).
**Lines whose place words code wrote:** 91 of 91. **Of those, where the analyst wrote place words anyway (overruled):** 5.
**Screens at the analyst's flag limit** (12): 6 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 6 | 0 | 2 of 2 | 8 of 9 | 3 | 3 | no |
| R2 | 13 | 0 | 4 of 4 | 5 of 5 | 8 | 5 | yes |
| R5 | 12 | 0 | 5 of 5 | 9 of 9 | 8 | 4 | yes |
| R6 | 12 | 0 | 4 of 4 | 4 of 4 | 8 | 4 | yes |
| R11 | 12 | 0 | 3 of 3 | 9 of 10 | 8 | 4 | yes |
| R17 | 12 | 0 | 4 of 4 | 13 of 13 | 11 | 1 | yes |
| R19 | 11 | 0 | 0 of 0 | 5 of 5 | 3 | 8 | no |
| R21 | 13 | 0 | 1 of 1 | 4 of 5 | 4 | 9 | yes |

## Analyst place words overruled

- R5 F-05: the concern left off the line (said "within the site").
- R6 F-06: the concern left off the line (said "near").
- R17 F-07: the concern left off the line (said "on the site").
- R17 F-10: the concern left off the line (said "near").
- R21 F-04: the concern left off the line (said "near").

## Must facts the gate found, in no flag

- R1: B9007 road (road), 0 km
- R11: Strathaven airfield (airfield), 2.11 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
- Since 29 Nov the line's place words are code's, so a fault in it is code's or a fault in the analyst's what or concern that the guard missed.
