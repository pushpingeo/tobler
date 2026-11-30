# Replay gate: gate-r-baseline (against gate-dev)

**Must facts surfaced:** 51 of 51 that Tobler has a check for (100%), 1 named differently; 93 must facts in all.
**Threshold (every must fact with a check surfaced):** met.
**Regressions against the last gate run:** 9.

| Site | Must surfaced | Recall | Found elsewhere | Missed | Beyond reach | Not checked | Check not run | No check | None-expected contradicted |
|---|---|---|---|---|---|---|---|---|---|
| R1 Lethen Wind Farm, Dava Moor | 5 of 5 | 100% | 0 | 0 | 0 | 6 | 0 | 0 | 0 |
| R2 Narachan Wind Farm, Kintyre | 3 of 3 | 100% | 0 | 0 | 0 | 3 | 0 | 4 | 0 |
| R5 Kirkton Energy Park, Strath Halladale | 6 of 6 | 100% | 0 | 0 | 0 | 4 | 0 | 10 | 0 |
| R6 Scoop Hill Community Wind Farm, near Moffat | 4 of 4 | 100% | 0 | 0 | 0 | 1 | 0 | 2 | 0 |
| R11 Whitelee Windfarm Repowering, Eaglesham Moor | 10 of 10 | 100% | 1 | 0 | 0 | 1 | 0 | 1 | 0 |
| R17 Great North Road Solar and Biodiversity Park | 13 of 13 | 100% | 0 | 0 | 0 | 0 | 0 | 2 | 1 |
| R19 Learielaw BESS, near Broxburn | 5 of 5 | 100% | 0 | 0 | 0 | 0 | 0 | 2 | 0 |
| R21 Culham BESS | 5 of 5 | 100% | 0 | 0 | 0 | 0 | 0 | 6 | 0 |

## Regressions

- R1: B9007 road was found, now not_checked
- R1: Leonach Burn was found, now not_checked
- R1: Tomlachlan Burn (headwaters) was found, now not_checked
- R1: Tom na Clach Wind Farm was found_elsewhere, now not_checked
- R2: Loch an Fhraoich was found, now not_checked
- R2: Loch Ulagadale was found, now not_checked
- R5: A836 was found_elsewhere, now not_checked
- R5: Halladale River was found, now not_checked
- R5: 27 Upper Bighouse (nearest house) was found, now not_checked

## Found, not where the document puts it

- R11: Glen Water: document on site, run 0.28 km (Glen Burn)

## Found, named differently (counted as found)

- R11: Lochgoin Reservoir (on site): run has Loch Goin, 0 km

## Document says none; the run found some

- R17: Railway (none within 0 km): run found Nottingham to Lincoln Line 0 km; East Coast Main Line 0 km; Railway 0 km

## Must facts not checked (a source didn't answer)

- R1: Drynachan, Lochindorb and Dava Moors Special Landscape Area: Scotland's Local Landscape Areas aren't in Tobler's data (on the Spatial Hub)
- R1: B9007 road: Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 15 s; last: timed out after 11.9; Tobler's copy of OpenStreetMap couldn't be read (fetch failed)
- R1: Leonach Burn: Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 15 s; last: timed out after 11.9
- R1: Tomlachlan Burn (headwaters): Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 15 s; last: timed out after 11.9
- R1: Deep peat, Class 1 and Class 2 peat: non-commercial licence: off unless switched on in Settings
- R1: Tom na Clach Wind Farm: Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 15 s; last: timed out after 11.9
- R2: Loch an Fhraoich: Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed a moment ago).
- R2: Peat: non-commercial licence: off unless switched on in Settings
- R2: Loch Ulagadale: Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed a moment ago).
- R5: Blanket bog and heathland: non-commercial licence: off unless switched on in Settings
- R5: A836: Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 15 s; last: timed out after 10.9; Tobler's copy of OpenStreetMap couldn't be read (fetch failed)
- R5: Halladale River: Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 15 s; last: timed out after 10.9
- R5: 27 Upper Bighouse (nearest house): Tobler's copy of OpenStreetMap couldn't be read (fetch failed); then OpenStreetMap's Overpass service isn't answering right now (all three public servers failed within 15 s; last: timed out after 10.9
- R6: Moffat Hills Regional Scenic Area: Scotland's Local Landscape Areas aren't in Tobler's data (on the Spatial Hub)
- R11: East Ayrshire Local Landscape Area: Scotland's Local Landscape Areas aren't in Tobler's data (on the Spatial Hub)

## Trust checks (scripts/log-checks.mjs)

- Evidence not traced: 0 of 294
- Runs naming more than one UK nation: 1 of 8
- Open publishers not classed open: 0 of 0
- Screens over the slow limit: 0 of 8
- Reply checks (long replies, untraced numbers) don't apply: the gate screens without a conversation.

**mixed_nations:**
- session 4, turn 1: England and Scotland

