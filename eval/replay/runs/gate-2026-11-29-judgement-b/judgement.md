# Judgement score: gate-2026-11-29-judgement-b

*What the analyst's one call did with the checks, worked out in code from the run records. The gate's report scores the checks; this scores the flags. It reports and doesn't fail the gate.*

**Risk lines that disagree with their own evidence:** 8 of 65 flags.
**Must checks with something on the site or at its edge, cited by a flag:** 23 of 23.
**Must facts the gate found, cited by a flag:** 46 of 49 (35 by the feature itself, the rest by its check).
**Screens at the 8-flag limit:** 8 of 8.

| Site | Flags | Lines at fault | Must on site, flagged | Must facts flagged | Direct | In range only | At limit |
|---|---|---|---|---|---|---|---|
| R1 | 8 | 1 | 2 of 2 | 7 of 7 | 3 | 5 | yes |
| R2 | 8 | 1 | 4 of 4 | 2 of 3 | 5 | 3 | yes |
| R5 | 8 | 0 | 5 of 5 | 7 of 8 | 5 | 3 | yes |
| R6 | 9 | 2 | 4 of 4 | 4 of 4 | 7 | 2 | yes |
| R11 | 8 | 1 | 3 of 3 | 6 of 6 | 7 | 1 | yes |
| R17 | 8 | 0 | 4 of 4 | 11 of 11 | 8 | 0 | yes |
| R19 | 8 | 1 | 0 of 0 | 5 of 5 | 3 | 5 | yes |
| R21 | 8 | 2 | 1 of 1 | 4 of 5 | 3 | 5 | yes |

## Risk lines that disagree with their evidence

- R1 F-04: says at the edge; the evidence isn't. Said: "at the site's edge". nearest cited evidence 0.69 km.
- R2 F-04: evidence on the site or at its edge; the line doesn't say so. Said: "Homes at the site edge and within 400 m; a primary school at 1.08 km". cites Homes (residential land) on the site.
- R6 F-03: evidence on the site or at its edge; the line doesn't say so. Said: "Scheduled monument at or next to the site edge, with many more within 10 km". cites Laverhay Cottage, enclosure 480m NNE of on the site.
- R6 F-08: says at the edge; the evidence isn't. Said: "next to". nearest cited evidence 0.09 km.
- R11 F-03: evidence on the site or at its edge; the line doesn't say so. Said: "Cumulative landscape and visual effects of repowering near existing turbines". cites Existing wind turbines: 340 within 45 km (206 on site, 1 at 500 m–1 km, 1 at 1–2 km, 4 at 2–5 km, 10 at 5–10 km, 20 at 10–20 km, 35 at 20–30 km, 63 at 30–45 km); nearest 22 (on site) on the site.
- R19 F-02: evidence on the site or at its edge; the line doesn't say so. Said: "Prime agricultural land (Class 2) covers the whole site". cites Farmland grade: on the site: Class 2 (100%) on the site.
- R21 F-04: says at the edge; the evidence isn't. Said: "at the site edge". nearest cited evidence 0.08 km.
- R21 F-08: says at the edge; the evidence isn't. Said: "adjacent to". nearest cited evidence 0.21 km.

## Must facts the gate found, in no flag

- R2: Inner Hebrides and the Minches SAC (SAC), 0 km
- R5: A836 (A road), 1.66 km
- R21: Best and most versatile farmland (agricultural land grade), 0 km

## What this doesn't measure

- Whether a flag matters, or its next step is right: that's the consultant's judgement.
- A line naming two things ("a monument and a listed building on the site") passes if either is on the site.
- The summary and the "why" text: only the risk line, which is what the card, the map key and the report print.
