---
name: video-briefing
version: 1.3-draft
description: Turn one screening record into a short narrated briefing that a person can watch in two to three minutes - the site, what was flagged topic by topic, what couldn't be checked, and where the full report is. Use after a screen has run, when someone asks to watch, hear or be walked through the results.
---

# Video briefing

## What this is
A spoken walk through one sealed screening record. It re-runs nothing, adds no finding the record doesn't hold and rates nothing. The report and the maps stay the deliverable; the briefing is a way into them.

The script is written by code, not by a model. Every sentence that states a fact is built round one value in the record. The card shows the record's figure; the voice says it the way a person would, rounded by a fixed rule (see Voice), which the checker works out again. So the same record always gives the same briefing, whoever opens it, and nothing can be said that the record doesn't hold. The one part a model wrote is each flag's "what" and "concern", which the screen's own guard has already checked.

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
6. **Close.** Desk screen, not a survey; where the report is; that Tobler measured the figures and AI wrote the short descriptions.

Every flag appears once. Every check that couldn't be answered is counted in the not-checked scene.

## Voice
- About 150 words a minute, three minutes at most. If a run would go over, concerns are left off flags from the end of the record's order backwards, and the briefing says nothing less true for it; the report has them all.
- Short sentences. Plain words a planning officer would use.
- The card shows the true figure; the voice rounds it to two significant figures and says "about" when that changes it: "about three point nine kilometres" beside "3.86 km", "about two hundred and thirty to about four hundred and eighty metres" beside "231 m to 482 m" (Rob, 2 Dec, evening). Never "nearly", "just under" or "over". A figure the rounding doesn't change is said as it is, with no "about". Counts (checks, flags) are never rounded.
- A distance is said as shown when rounding would move it into another band of the distance ladder. Metres that would round to a thousand or more are said as shown. Two heights that would round to the same figure are both said as shown.
- When three or more checks couldn't be answered because their source didn't respond, the not-checked scene says how many, names the source when they share one, and suggests running the screen again later: an outage is usually temporary, a gap in Tobler's data isn't.
- A name is said only when it's a real name. "Water body", "Wind turbine" and a dataset's title are not names; a road number is shown on the card, not said.
- A scheduled monument recorded as "Laverhay Cottage, enclosure 480m NNE of" is said the way a person would: "Enclosure near Laverhay Cottage".

## What it never says
- High, medium or low risk, or any other rating. The record has none.
- "None found", "nothing nearby" or any other absence for a check that wasn't answered. It says not checked.
- Where a thing is in any words but the record's own measurement: on the site, at the site's edge, in the search area, or a distance from the edge.
- A nearest town the record doesn't hold. It says one only when the record carries it as data from GeoNames (places of 1,000 people or more), in the site's own country and within 30 km, measured from the middle of the site, and it says that's where the distance is from. Older records named their town from a thin list and are never read for it.
- A coordinate, a grid reference or a map scale. The map in the briefing is a display, not a map sheet.

## Lines
The sentence patterns, as data. Code fills each slot from the record; a pattern holds no fact of its own. A line given as a list is a set of wordings with the same slots; code picks one from the run's id and how often the line has been said, so a record always gives the same script and repeated lines change wording (`close` is the one list that is said in full, in order). Each topic scene opens with a link ("Turning to heritage.") that holds nothing but the topics in its title.

```json
{
  "version": "1.3",
  "title": "{site}: a desk screen for {asset}{where}.",
  "title_general": "{site}: a general desk screen{where}.",
  "source": [
    "Everything in this briefing comes from the screening record.",
    "What follows comes straight from the screening record.",
    "Every point in this briefing comes from the screening record."
  ],
  "area": [
    "The site covers {area}.",
    "It covers {area}.",
    "All told, the site covers {area}."
  ],
  "height_range": [
    "The ground runs from {low} to {high} above sea level.",
    "Ground levels run from {low} to {high} above sea level.",
    "The land sits between {low} and {high} above sea level."
  ],
  "town": [
    "The nearest town is {town}, {dist} from the middle of the site.",
    "{town} is the nearest town, {dist} from the middle of the site."
  ],
  "height_flat": "The ground is {low} above sea level.",
  "height_below": "The elevation data runs from {low} below sea level to {high} above it.",
  "checks": [
    "Tobler ran {checks} here.",
    "Tobler worked through {checks} here.",
    "In all, Tobler ran {checks}."
  ],
  "direct_where": {"site": "on the site or at its edge", "search": "in the search area or at its edge"},
  "flags_both": [
    "It raised {flags}: {direct} {direct_where}, and {further} further out.",
    "Those turned up {flags}: {direct} {direct_where}, and {further} further out."
  ],
  "flags_direct": "It raised {flags}, all {direct_where}.",
  "flags_further": "It raised {flags}, all beyond the site's edge.",
  "flags_one_direct": "It raised one flag, {direct_where}.",
  "flags_one_further": "It raised one flag, beyond the site's edge.",
  "flags_none": "It raised no flags from the checks it could answer.",
  "unanswered": [
    "{unanswered} couldn't be answered. They come up near the end.",
    "{unanswered} couldn't be answered; more on those at the end."
  ],
  "unanswered_none": "Every check was answered.",
  "thin": "Too little could be checked to screen this site properly.",
  "link_first": [
    "Starting with {topic}.",
    "First, {topic}.",
    "Let's start with {topic}."
  ],
  "link_next": [
    "Next, {topic}.",
    "Turning to {topic}.",
    "Moving on to {topic}."
  ],
  "flag": "{what}: {place}.",
  "flag_unplaced": "{what}.",
  "nearest": [
    "The nearest is {name}.",
    "The closest is {name}."
  ],
  "away": "{what}: {dist} from the edge.",
  "away_named": "{what}: {name} is {dist} from the edge.",
  "away_many": "{what}: the nearest is {dist} from the edge.",
  "away_many_named": "{what}: the nearest, {name}, is {dist} from the edge.",
  "concern": [
    "The concern: {concern}.",
    "Why it matters: {concern}.",
    "What to watch for: {concern}."
  ],
  "concern_first": [
    "One concern: {concern}.",
    "Among the concerns: {concern}.",
    "One thing to watch: {concern}."
  ],
  "gaps_open": [
    "{unanswered} couldn't be answered.",
    "Now the gaps: {unanswered} couldn't be answered."
  ],
  "gaps_failed": "{failed} of them because a data service didn't answer.",
  "gaps_failed_named": "{failed} of them because {source} didn't answer.",
  "gaps_failed_all": "All of them because a data service didn't answer.",
  "gaps_failed_all_named": "All of them because {source} didn't answer.",
  "gaps_again": "That's usually temporary, so it's worth running the screen again later.",
  "gaps_rule": [
    "Not checked doesn't mean nothing there.",
    "Bear in mind: not checked doesn't mean nothing there."
  ],
  "gaps_list": "They include {list}.",
  "gaps_report": [
    "The report lists every one, with the reason.",
    "Every one is in the report, with its reason."
  ],
  "gaps_none": "Nothing went unanswered. The report lists the topics Tobler has no check for.",
  "close": [
    "This is a desk screen, not a survey.",
    "The full report, the maps and every source are at asktobler.com.",
    "Tobler measured every distance and count from published data.",
    "AI wrote the short descriptions of each finding."
  ]
}
```
