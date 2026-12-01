---
name: cap-check
version: 0.1-draft
description: Communication, access and proximity for a site. What the phone signal is likely to be, how people and equipment would get there, and what the site sits near. A set of measures with their sources, not a judgement on whether the site is good. Use when someone asks for a CAP check or CAP map, what the signal or access is like, how far the nearest port, airport, hospital or town is, or how remote a site is.
---

# CAP check (communication, access, proximity)

> Draft for the Tobler chat to build from (lab chat with Rob, 1 Dec 2026). Not wired in: nothing reads this file.
> `build-notes.md` beside it says what exists, what's been asked of the atlas and what needs code.

## What this is
The practical questions someone asks before sending people or equipment to a site:

- **Communication.** Will a phone work there? For calls only, or for data too?
- **Access.** Does a road reach it? How far is a main road, a railway, an airport with scheduled flights, a port that could land heavy equipment?
- **Proximity.** What's nearby that the work depends on or affects: homes and the nearest town, schools, a hospital, police and fire cover, a grid connection.

It's a measure with stated rules, like the developable area. There's no decision line and no rating. "Remote" isn't a class Tobler assigns: the report gives the distances and times and the reader decides. Every number is worked out in code.

## What it needs
- **A place.** A footprint, an area or a point. Distances are measured from the edge of a shape, or from the point.
- A **search area** (a shape standing in for a site nobody has outlined) can be checked, but every line then says "from the search area" and the lead line says the site's outline wasn't found. A distance from a guessed boundary is a rough guide, not a fact about the site.
- **Nothing about the asset** is needed. If the person says what's being built, pass it on: it changes the wording of one or two lines (a wind farm cares about the port; a survey crew cares about the signal), never the numbers.

## How to read the conversation into the run
- Map the person's words to the line ids below. "Just the signal" or "access only" runs one section. "Leave out the railway" goes in `leave_out`.
- "Look out to X" changes the reach of the near lines only (see Distances). It doesn't shorten the far lines, which have no limit.
- Only use what they said. Never add a line of your own, and never estimate a distance or a travel time.

## Distances
Three kinds of number appear, and each is labelled so they're never confused:

- **Straight line**, geodesic, from the site's edge to the feature. This is the default for everything Tobler measures itself. It's always labelled "straight line", because a port 40 km away across a firth is not 40 km by road.
- **Modelled travel time**, read from a published global grid, in minutes. Labelled with its year and "modelled". It's someone else's analysis of roads, terrain and land cover, at about 1 km, and it's old. It says roughly how long, not which way.
- **A value at the site**, read from a grid: coverage probability, elevation. Over a shape it's the range across the site, not one number.

Near lines look out to their own reach (50 km at most). Far lines (airport, port) have no limit: the answer is the nearest one, however far, from a world list. A far line always names what it found, so the reader can see when the nearest port is in another country or across water.

## The lines and why

### Communication
- **4G coverage** and **2G coverage**: the probability that the site is covered, from a 1 km modelled grid, as a range across the site. 4G stands for data; 2G stands for calls and texts where 4G doesn't reach.
- **3G coverage**, outside the countries that have switched it off.
- **Switched-off networks.** The grid is built so coverage never goes down, so it doesn't know a network has been retired. A technology switched off in the site's country is reported as "switched off in this country (source, date)" from a table, and its grid value isn't shown. Where the table has no row for the country the line says the grid can't show switch-offs.
- **Nearest telecoms mast**, straight line. Evidence that there's infrastructure nearby, not a signal prediction. Masts are thinly mapped in many countries, so the empty answer is "none mapped within X km", never "none".
- What the coverage lines can't say: which operator, 5G, signal indoors, or a not-spot smaller than a kilometre (a valley, the lee of a hill). The report says so once, under the section.

### Access
- **Nearest road of any class**, and whether it reaches the site (within 50 m of the edge). No road within reach is a finding: the site may need a track built.
- **Nearest main road** and **nearest railway**, straight line.
- **Nearest airport with scheduled flights**, however far, and the nearest aerodrome of any kind within reach. An airstrip isn't an airport: the two are separate lines.
- **Nearest port**, however far, with its size class where the list gives one, and the **nearest ferry terminal** within reach.
- **Travel time to the nearest port** and **to the nearest city**, modelled, in minutes, with the year.
- **Elevation** across the site.
- **Not checked: slope.** Tobler can't read slope across an area yet.
- **Not checked: route constraints.** Bridge weight and height limits, abnormal load routes, seasonal closures, whether the site is on an island without a fixed link. These decide whether heavy equipment can arrive and no line here measures them.

### Proximity
- **Nearest homes** and the **nearest settlement** (a named town or village, with its kind).
- **Schools and nurseries**, **hospitals and clinics**, **police stations**, **fire stations**: the nearest of each, straight line.
- **Substations** and **overhead power lines**: the likely source of a grid supply or a connection.
- These are the same features the constraints screen counts as receptors. Here they're read the other way round: what the site can draw on, and how far help is. The numbers are the same; the wording differs.

## Honest about gaps
- A line whose data wasn't checked (a service failed, no source for this country, a kind not in Tobler's data yet) is **not checked**, with the reason. It's never a zero and never "none".
- OpenStreetMap's completeness varies by place and by kind. Roads are well mapped almost everywhere; masts, police and fire stations much less so outside Europe and North America. Each line from it says "mapped".
- The coverage grid's recent years are modelled, not measured. The line gives the year and says "modelled".
- The travel-time grids are for 2015. A road built since isn't in them.
- A nearest airport or port in another country is named with its country.

## After the run
The card shows the three sections, each line with its value, how it was measured and its source; the map shows the site and the nearest of each. In the conversation, reply in two or three sentences: the signal in a phrase, the access headline (the road, and the nearest port or airport if far), and the biggest gap. Don't repeat the table and don't call the site remote or well connected.

## For comparing sites
Each line is kept as a value with its unit, its method and its source, under the same id for every site. Two sites checked the same way can be put side by side line by line, and a site-finding skill can use any line as a criterion. Nothing in this skill ranks or scores.

## Rules
The run reads this block. `answer`: `nearest` (the nearest feature within `reach_km`, or however far when `reach_km` is null), `value` (read from a grid across the site), `reaches` (nearest, plus whether it's within 50 m of the edge). `method` is what the card says beside the number. `status` is where the data stands today: `built` (a check exists), `asked` (asked of the atlas, 1 Dec 2026), `code` (needs code in Tobler).

```json
{
  "sections": [
    {"id": "communication", "label": "Communication"},
    {"id": "access", "label": "Access"},
    {"id": "proximity", "label": "Proximity"}
  ],
  "lines": [
    {"id": "comms.coverage-4g", "section": "communication", "label": "4G coverage (data)", "answer": "value", "source": "coverage-grid", "technology": "4G", "method": "modelled, 1 km", "status": "asked"},
    {"id": "comms.coverage-2g", "section": "communication", "label": "2G coverage (calls and texts)", "answer": "value", "source": "coverage-grid", "technology": "2G", "method": "modelled, 1 km", "status": "asked"},
    {"id": "comms.coverage-3g", "section": "communication", "label": "3G coverage", "answer": "value", "source": "coverage-grid", "technology": "3G", "method": "modelled, 1 km", "status": "asked"},
    {"id": "comms.mast", "section": "communication", "label": "Nearest telecoms mast", "answer": "nearest", "osm": "telecoms mast", "reach_km": 50, "method": "straight line", "empty": "none mapped", "status": "asked"},

    {"id": "access.any-road", "section": "access", "label": "Nearest road", "answer": "reaches", "osm": ["main road", "b road", "minor road"], "reach_km": 20, "method": "straight line", "status": "asked"},
    {"id": "access.main-road", "section": "access", "label": "Nearest main road", "answer": "nearest", "checks": ["material.main-roads"], "reach_km": 50, "method": "straight line", "status": "built"},
    {"id": "access.railway", "section": "access", "label": "Nearest railway", "answer": "nearest", "checks": ["material.railways"], "reach_km": 50, "method": "straight line", "status": "built"},
    {"id": "access.airport", "section": "access", "label": "Nearest airport with scheduled flights", "answer": "nearest", "list": "airports", "reach_km": null, "method": "straight line", "status": "asked"},
    {"id": "access.aerodrome", "section": "access", "label": "Nearest aerodrome", "answer": "nearest", "checks": ["material.aerodromes"], "reach_km": 50, "method": "straight line", "status": "built"},
    {"id": "access.port", "section": "access", "label": "Nearest port", "answer": "nearest", "list": "ports", "reach_km": null, "method": "straight line", "status": "asked"},
    {"id": "access.ferry", "section": "access", "label": "Nearest ferry terminal", "answer": "nearest", "osm": "ferry terminal", "reach_km": 50, "method": "straight line", "status": "asked"},
    {"id": "access.time-to-port", "section": "access", "label": "Travel time to the nearest port", "answer": "value", "source": "travel-time-ports", "method": "modelled, 2015", "status": "asked"},
    {"id": "access.time-to-city", "section": "access", "label": "Travel time to the nearest city", "answer": "value", "source": "travel-time-cities", "method": "modelled, 2015", "status": "asked"},
    {"id": "access.elevation", "section": "access", "label": "Elevation", "answer": "value", "checks": ["topo.elevation"], "method": "read across the site", "status": "built"},

    {"id": "near.homes", "section": "proximity", "label": "Nearest homes", "answer": "nearest", "checks": ["community.homes"], "reach_km": 50, "method": "straight line", "status": "built"},
    {"id": "near.settlement", "section": "proximity", "label": "Nearest settlement", "answer": "nearest", "osm": "settlement", "reach_km": 50, "method": "straight line", "status": "asked"},
    {"id": "near.schools", "section": "proximity", "label": "Nearest school or nursery", "answer": "nearest", "checks": ["community.schools"], "reach_km": 50, "method": "straight line", "status": "built"},
    {"id": "near.health-care", "section": "proximity", "label": "Nearest hospital or clinic", "answer": "nearest", "checks": ["community.health-care"], "reach_km": 50, "method": "straight line", "status": "built"},
    {"id": "near.police", "section": "proximity", "label": "Nearest police station", "answer": "nearest", "osm": "police", "reach_km": 50, "method": "straight line", "empty": "none mapped", "status": "asked"},
    {"id": "near.fire", "section": "proximity", "label": "Nearest fire station", "answer": "nearest", "osm": "fire station", "reach_km": 50, "method": "straight line", "empty": "none mapped", "status": "asked"},
    {"id": "near.substation", "section": "proximity", "label": "Nearest substation", "answer": "nearest", "checks": ["material.substations"], "reach_km": 50, "method": "straight line", "status": "built"},
    {"id": "near.power-line", "section": "proximity", "label": "Nearest overhead power line", "answer": "nearest", "checks": ["material.power-lines"], "reach_km": 50, "method": "straight line", "status": "built"}
  ],
  "not_checked": [
    {"id": "access.slope", "section": "access", "label": "Steep ground", "why": "Tobler can't read slope across an area yet"},
    {"id": "access.route-limits", "section": "access", "label": "Limits on the route (bridges, abnormal loads, ferries, seasonal closures)", "why": "no line measures the route itself"},
    {"id": "comms.operator", "section": "communication", "label": "Coverage by operator, 5G and indoor signal", "why": "the coverage grid doesn't hold them"}
  ]
}
```
