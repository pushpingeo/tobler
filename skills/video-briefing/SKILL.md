---
name: video-briefing
version: 1.0-draft
description: Turn one screening record into a short narrated briefing that a person can watch in two to three minutes - the site, what was flagged topic by topic, what couldn't be checked, and where the full report is. Use after a screen has run, when someone asks to watch, hear or be walked through the results.
---

# Video briefing

## What this is
A spoken walk through one sealed screening record. It re-runs nothing, adds no finding the record doesn't hold and rates nothing. The report and the maps stay the deliverable; the briefing is a way into them.

The script is written by code, not by a model. Every sentence that states a fact is built round one value in the record, and the figure a voice says is the figure the card shows, in words. So the same record always gives the same briefing, whoever opens it, and nothing can be said that the record doesn't hold. The one part a model wrote is each flag's "what" and "concern", which the screen's own guard has already checked.

## What it needs
- **A screening record** with flags ordered by where they are (a constraints screen). An area budget has no briefing.
- **The person's units.** The record is metric. Distances, areas and heights are converted in code at the moment the briefing is made, and said in the units the person reads.

## Shape
Scenes, in this order:
1. **Title.** The site's name, what's proposed and the country.
2. **The site.** Its size and the height of the ground.
3. **At a glance.** How many checks ran, how many flags, how many of those are on the site or at its edge, and how many checks couldn't be answered.
4. **Findings.** A topic with two or more flags gets a scene of its own. Topics with one flag share a scene, three flags at most. Topics and flags keep the record's order. Each flag says what it is, where its closest evidence is, the name of the nearest thing where it has a real name, and the concern. A concern is said whole or not at all: its first clause when the analyst gave several ("One concern"), and nothing when that clause carries a figure, places a thing or runs past sixteen words.
5. **Not checked.** Always its own scene, never last. How many checks couldn't be answered, the first few by name with must-checks first, and that the report gives the reason for each.
6. **Close.** Desk screen, not a survey; where the report is; that AI worded the findings.

Every flag appears once. Every check that couldn't be answered is counted in the not-checked scene.

## Voice
- About 150 words a minute, three minutes at most. If a run would go over, concerns are left off flags from the end of the record's order backwards, and the briefing says nothing less true for it; the report has them all.
- Short sentences. Plain words a planning officer would use.
- Numbers are said as the card shows them: "one point five nine kilometres" beside "1.59 km". No "about", "nearly" or "just under": the figure is the figure.
- A name is said only when it's a real name. "Water body", "Wind turbine" and a dataset's title are not names; a road number is shown on the card, not said.
- A scheduled monument recorded as "Laverhay Cottage, enclosure 480m NNE of" is said the way a person would: "Enclosure near Laverhay Cottage".

## What it never says
- High, medium or low risk, or any other rating. The record has none.
- "None found", "nothing nearby" or any other absence for a check that wasn't answered. It says not checked.
- Where a thing is in any words but the record's own measurement: on the site, at the site's edge, in the search area, or a distance from the edge.
- The nearest town. Tobler's town list is too thin to trust for this (known fault; to return when it's fixed).
- A coordinate, a grid reference or a map scale. The map in the briefing is a display, not a map sheet.

## Lines
The sentence patterns, as data. Code fills each slot from the record; a pattern holds no fact of its own.

```json
{
  "version": "1.0",
  "title": "{site}: a desk screen for {asset}{where}.",
  "title_general": "{site}: a general desk screen{where}.",
  "source": "Everything in this briefing comes from the screening record.",
  "area": "The site covers {area}.",
  "height_range": "The ground runs from {low} to {high} above sea level.",
  "height_flat": "The ground is about {low} above sea level.",
  "height_below": "The elevation data runs from {low} below sea level to {high} above it.",
  "checks": "Tobler ran {checks} here.",
  "direct_where": { "site": "on the site or at its edge", "search": "in the search area or at its edge" },
  "flags_both": "It raised {flags}: {direct} {direct_where}, and {further} further out.",
  "flags_direct": "It raised {flags}, all {direct_where}.",
  "flags_further": "It raised {flags}, all beyond the site's edge.",
  "flags_one_direct": "It raised one flag, {direct_where}.",
  "flags_one_further": "It raised one flag, beyond the site's edge.",
  "flags_none": "It raised no flags from the checks it could answer.",
  "unanswered": "{unanswered} couldn't be answered. They come up near the end.",
  "unanswered_none": "Every check was answered.",
  "thin": "Too little could be checked to screen this site properly.",
  "topic": "{topic}.",
  "flag": "{what}: {place}.",
  "flag_unplaced": "{what}.",
  "nearest": "The nearest is {name}.",
  "away": "{what}: {dist} from the edge.",
  "away_named": "{what}: {name} is {dist} from the edge.",
  "away_many": "{what}: the nearest is {dist} from the edge.",
  "away_many_named": "{what}: the nearest, {name}, is {dist} from the edge.",
  "concern": "The concern: {concern}.",
  "concern_first": "One concern: {concern}.",
  "gaps_open": "{unanswered} couldn't be answered.",
  "gaps_rule": "Not checked doesn't mean nothing there.",
  "gaps_list": "They include {list}.",
  "gaps_report": "The report lists every one, with the reason.",
  "gaps_none": "Every check was answered. The report lists the topics Tobler has no check for.",
  "close": [
    "This is a desk screen, not a survey.",
    "The full report, the maps and every source are at asktobler.com.",
    "The findings were worded by AI. Every figure comes from the checks."
  ]
}
```
