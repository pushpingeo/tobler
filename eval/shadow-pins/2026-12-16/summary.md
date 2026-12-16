# The pins shadow: today against pinned (2026-12-16T20:43Z)

## Hosted copies

14 copies; three points from each copy's own snapshot, boxes of 1, 5, 20 km, up to 500 features, read natively as a run reads them. "Same": the same features in the same order, the same properties, vertices within 1 cm, the same "may be more" and geodesy status.

| Verdict (copies) | Copies |
|---|---|
| same | 13 |
| today fails | 1 |

Boxes: 120, 119 the same; 7944 features read on the pinned side.

| Copy | Snapshot | Verdict | Boxes the same | Features (pinned side) | Slowest read, today / pinned (s) |
|---|---|---|---|---|---|
| wales-peatlands-thickness | 2026-12-09 | same | 9 of 9 | 1410 | 3.987 / 3.411 |
| nl-bro-soil-map | 2026-12-07 | same | 9 of 9 | 1850 | 4.275 / 11.354 |
| jncc-offshore-mpas | 2026-11-22 | same | 9 of 9 | 19 | 2.569 / 2.172 |
| au-npi-facilities | 2026-11-25 | same | 9 of 9 | 14 | 22.067 / 0.844 |
| scot-local-landscape-areas | 2026-12-04 | today fails | 5 of 6 | 164 | 25.374 / 0.449 |
| scot-conservation-areas | 2026-12-04 | same | 9 of 9 | 21 | 4.195 / 0.335 |
| eng-conservation-areas-gaps | 2026-12-09 | same | 6 of 6 | 411 | 6.838 / 0.414 |
| nl-provincial-landscape-policy | 2026-12-07 | same | 9 of 9 | 23 | 20.341 / 1.206 |
| ea-epr-waste-sites | 2026-12-09 | same | 9 of 9 | 933 | 2.299 / 0.609 |
| au-sa-heritage-places | 2026-12-07 | same | 9 of 9 | 880 | 11.006 / 3.549 |
| ea-pollution-incidents | 2026-12-04 | same | 9 of 9 | 177 | 1.906 / 0.513 |
| ea-epr-industrial-sites | 2026-12-09 | same | 9 of 9 | 207 | 0.838 / 0.878 |
| scot-green-belt | 2026-12-09 | same | 9 of 9 | 109 | 1.846 / 1.312 |
| nl-nnn-national | 2026-12-07 | same | 9 of 9 | 1726 | 3.385 / 4.224 |

### Boxes that aren't the same

- -4.92614,55.75629 1 km: today fails: ["atlas: Couldn't fetch features: geojson: index: HTTP 503",null]

## OpenStreetMap

Every kind (20) round each point, boxes of 1 and 5 km, from the market's current manifest and from the pinned release's own manifest (hash checked, each file's ETag and size checked).

| Verdict | Boxes |
|---|---|
| same | 15 |
| differs | 5 |
| today fails | 2 |

| Market | Point | km | Verdict | Elements | Release | Read (s) |
|---|---|---|---|---|---|---|
| uk | Edinburgh | 1 | same | 6584 / 6584 | 2026-12-09 / 2026-12-09 | 8.691 / 8.259 |
| uk | Edinburgh | 5 | today fails | Tobler's copy of OpenStreetMap couldn't be read (timed out after 120 s, after one more try) /  |  | 120.444 / 7.487 |
| uk | Manchester | 1 | same | 5874 / 5874 | 2026-12-09 / 2026-12-09 | 5.066 / 5.077 |
| uk | Manchester | 5 | differs | 46058 / 46058 | 2026-12-09 / 2026-12-09 | 10.546 / 5.097 |
| uk | Cardiff | 1 | same | 8543 / 8543 | 2026-12-09 / 2026-12-09 | 3.86 / 3.573 |
| uk | Cardiff | 5 | differs | 40996 / 40996 | 2026-12-09 / 2026-12-09 | 4.554 / 4.315 |
| nl | Utrecht | 1 | same | 16098 / 16098 | 2026-12-12 / 2026-12-12 | 2.611 / 3.794 |
| nl | Utrecht | 5 | differs | 43033 / 43033 | 2026-12-12 / 2026-12-12 | 10.549 / 5.515 |
| nl | Maastricht (Limburg, carried) | 1 | same | 7999 / 7999 | 2026-12-12 / 2026-12-12 | 2.186 / 1.96 |
| nl | Maastricht (Limburg, carried) | 5 | today fails | outside the copy / outside the copy |  | 0.215 / 0.191 |
| nl | Rotterdam (Zuid-Holland, carried) | 1 | same | 8234 / 8234 | 2026-12-12 / 2026-12-12 | 1.749 / 2.055 |
| nl | Rotterdam (Zuid-Holland, carried) | 5 | differs | 41017 / 41017 | 2026-12-12 / 2026-12-12 | 5.756 / 3.469 |
| au | Melbourne (Victoria, carried) | 1 | same | 3402 / 3402 | 2026-12-05 / 2026-12-05 | 1.82 / 1.804 |
| au | Melbourne (Victoria, carried) | 5 | same | 28086 / 28086 | 2026-12-05 / 2026-12-05 | 5.747 / 3.057 |
| au | Sydney (New South Wales, carried) | 1 | same | 2535 / 2535 | 2026-12-05 / 2026-12-05 | 1.604 / 1.855 |
| au | Sydney (New South Wales, carried) | 5 | differs | 27518 / 27518 | 2026-12-05 / 2026-12-05 | 3.602 / 2.366 |
| au | Adelaide | 1 | same | 5020 / 5020 | 2026-12-05 / 2026-12-05 | 1.96 / 1.519 |
| au | Adelaide | 5 | same | 37090 / 37090 | 2026-12-05 / 2026-12-05 | 3.084 / 2.424 |
| us | Austin | 1 | same | 2967 / 2967 | 2026-12-15 / 2026-12-15 | 2.05 / 2.036 |
| us | Austin | 5 | same | 38850 / 38850 | 2026-12-15 / 2026-12-15 | 3.15 / 2.744 |
| us | Seattle | 1 | same | 3135 / 3135 | 2026-12-15 / 2026-12-15 | 2.476 / 1.896 |
| us | Seattle | 5 | same | 39264 / 39264 | 2026-12-15 / 2026-12-15 | 3.836 / 2.771 |
