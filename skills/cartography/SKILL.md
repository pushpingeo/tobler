---
name: cartography
version: 1.2-draft
description: How to make a printed map from a site screen that a consultant can hand on: the sheet, the projection, the furniture every map must carry, what goes in the legend, how the extent and scale are chosen, and how the map says what it is and isn't. Use whenever a map leaves the screen as a page (a report page, a map series sheet, an image for a document).
---

# Cartography for screening maps

A screening map is read away from the tool that made it, often by someone who never saw the run. It has to say
where it is, what it shows, how far, from what sources and on what terms, on its own. These rules are for that.

The rules marked **always** are applied by the map template in code, not chosen per map. The rest are judgements the
template makes by the rules written here; a person can override them.

## 1. The sheet
- Map series: A3 landscape, one map per sheet, maps only. The map frame and the information panel share one outer
  border: the panel's edge is the map's edge, with no gap.
- Report maps: overview maps inside the report's A4 pages. They carry less (Rob, 28 Nov): no coordinate ticks or
  labels; a north arrow by the same corner rule as the series; a simple scale bar (a round length, labelled once,
  no ratio, since nobody measures from them) in whichever bottom corner is quieter and not taken by the arrow. The
  page's caption names the bands; the report's back pages carry sources and the coordinate statement.
- Each sheet stands alone. No "map 3 of 8" in the title; the run id and date are in the panel's small print, with
  the product's address (asktobler.com) there too, discreetly. No product logo on the sheet.
- Leave white space outside the map frame for the coordinate labels.
- The panel reads from both ends (Rob, 28 Nov): title, legend, locator and sources from the top; the scale, the
  coordinate statement, the disclaimer and the small print sit on the bottom edge, whatever is above them. Spare
  room falls between the two, never under the small print.

## 2. Projection (always)
- **One presentation CRS per run**, chosen once in code from where the site is, recorded in the run record with the
  operation that gets there, and used by every output: report maps, map series, coordinates in tables, the data
  pack's map files. No output picks its own. A run shown in UTM never shows British National Grid anywhere, and the
  reverse.
- **The country's standard grid where it has one, UTM elsewhere.** The table of national grids is data (country,
  outline, EPSG code), not code: Great Britain, British National Grid (EPSG:27700); Northern Ireland, Irish
  Transverse Mercator (EPSG:2157); the Netherlands, RD New (EPSG:28992); Australia, GDA2020 / MGA by zone. Anywhere
  else: WGS 84 / UTM for the zone holding the site's centre (EPSG 326zz north, 327zz south), Norway's and Svalbard's
  zone exceptions applied; a site across a zone line takes the zone holding most of its area. Membership is decided
  on real outlines, never a box.
- Codes come from the EPSG registry, never typed in from memory.
- **Getting there:** to UTM from WGS 84 is a conversion on one datum, with nothing to choose. To a national grid on
  another datum is a transformation, chosen by the coordinate-reference skill's pipeline for where the site is, and
  the sheet names it with its accuracy (for example "OSGB36 to WGS 84 (6), EPSG:1314, about 2 m"). No map code holds
  datum parameters.
- The basemap is drawn in Web Mercator and warped into the presentation CRS. Its labels turn by the grid convergence
  (a degree or two); vector layers are drawn directly in the presentation CRS.
- These maps are never for navigation, and grid lines over a screening map suggest more accuracy than its sources
  have (Rob, 28 Nov). So: no grid lines, no graticule, no true-north correction.

## 3. Furniture every map-series sheet carries (always)
- **Title** from the place, the asset and the topic: "Culham BESS: heritage". A subtitle with what's planned and the
  site's area. The date screened goes in the small print with the run id (Rob, 28 Nov).
- **North arrow** (grid north), on the map face. A simple arrow split down its length, one half black and one white,
  with a black outline (like the scale bar), so it reads on light and dark ground; an N above; no halo or circle;
  no convergence note. **Placement:** try the corners in order, top left, top right, bottom left, bottom right, and
  take the first quiet one: the site doesn't touch it and under 5% of it is drawn on. Top left comes first because it
  balances the panel on the right. If none is quiet, take the least busy.
- **Scale bar** in the panel, near the bottom, beside the coordinate statement; the scale as a ratio for the paper
  size printed ("1:25,000 at A3"). Always one of the standard round scales in section 5.
- **Coordinate ticks** outside the map frame, in the map CRS's eastings and northings: ticks only, no lines across
  the map. The interval is the first of 100, 200, 250, 500 m, 1, 2, 5, 10 km that puts ticks at least 30 mm apart
  (1 km at 1:25,000). Labels in full metres, grouped in threes ("622 000"), on the left and bottom edges; the corner
  labels carry the units ("mE", "mN"). Enforced in code, not only here: invariant 11 (CLAUDE.md), with labels
  written by `gridLabel` in `js/presentation.js` from the run's recorded units.
- **Coordinate statement:** the CRS by name and EPSG code, and the tick interval.
- **Locator:** a small map placing the site in its country, filling the panel's width.
- **Everything found draws; findings stand out** (Rob, 28 Nov): every feature the run found is drawn in its topic's
  colour. What no finding cites is context: smaller, fainter, never labelled. What a finding cites draws at full
  weight on top with its number. A finding that cites a check's result takes that check's shapes. A sheet opened
  from a shared link holds only the cited shapes, and says how many of those found it draws.
- **Findings key** (Rob, 28 Nov): the run's findings, in the card's order, each number with what it is ("F-01 Site
  lies within a World Heritage Site"), like a key to the numbers on the map. Every finding is listed, so the numbers
  never skip: one with nothing drawn on this sheet is listed and marked "not drawn on this map". A topic sheet lists its own topic's findings. If they don't all fit, the key says how many
  more are in the report.
- **Sources, in short, at the bottom of the panel** (Rob, 28 Nov): the publishers of what's drawn, the attributions
  their licences ask for (the Open Government Licence statement, © OpenStreetMap contributors), the basemap's
  attribution, a word if any licence isn't a standard open one or isn't stated, and a pointer to the report's Sources
  and licences appendix, which lists each layer with its licence and the date it was queried.
- **Small print:** the run id, the date screened, the skill and its version, the date printed, the paper size, asktobler.com.
- **Disclaimer in the panel's small print**, beside the run details, exactly: "Made with Tobler from public web services,
  each named under Sources. A screening map: boundaries may have been generalised. Not a survey, title plan or legal
  boundary." It says what the map is for without talking it down.

## 4. The legend (always)
- Only what draws inside the frame. A layer with no feature in the map's extent gets no patch, even if it was
  checked. Whether something draws is tested on real shapes against the frame, not on boxes.
- The site first, then the distance bands, then the topic's layers, then context layers, each named in plain
  words: the check's own name for the layer where a check read it ("Flood zones (rivers and sea)"), otherwise the
  source's title without its publisher, caveats or dates. The source's full title is under Sources.
- One entry per topic (Rob, 28 Nov): the topic's colour, a mark for each kind of shape drawn (area, line, point),
  and the topic's name in bold followed by the layers drawn ("Heritage: Listed buildings, Scheduled monuments").
- Colour never carries meaning alone: each patch has its name, and similar colours differ in pattern or outline.
- What was checked and found nothing is said in the report, not the legend.

## 5. Extent and scale
- The series (Rob, 28 Nov): on the site, around the site, then one sheet per topic with a finding, in the card's
  order. One page, one PDF, a sheet to a page. Each sheet stands alone.
- Map 1 (on the site): the site fills most of the frame.
- Map 2 (around the site): the site grown by the distance of the furthest thing found, up to the run's furthest reach
  (from a shared link, the furthest finding: the link holds nothing else).
- Topic maps: the site grown by that topic's furthest finding, so every finding on the topic's list is on its map.
- Then the next standard scale up: 1:2,500, 1:5,000, 1:10,000, 1:25,000, 1:50,000, 1:100,000, 1:250,000. The frame
  is filled at that scale, so the map usually shows more than the minimum.

## 6. Drawing
- Red is the site's alone: a red line with a white casing, no fill, so what's on the site reads (Rob, 28 Nov).
- Distance bands are true buffers of the site's outline (geodesic), drawn faint and dashed, labelled by distance.
- Topic colours come from the shared topic palette (ten, every pair kept apart by a test); context layers are drawn quieter than the
  topic's own.
- Labels are the finding's number only ("F-01"), on each feature a flag cites (up to four per flag, nearest first),
  bold, dark with a white halo; the findings key in the panel says what each is (Rob, 28 Nov). Features no flag
  cites aren't labelled. Points beside the dot, lines along the line (kept upright), areas inside when it fits,
  beside them when it doesn't. Placed in the card's order, so F-01 wins a crowded spot; a label is left off rather
  than overlap another label or the north arrow.
- Drawing order: features no flag cites at the bottom, then the flags from the last up to F-01, so F-01 is on top
  where they overlap (Rob, 28 Nov); within each, areas, then lines, then points.

## 7. What a map never does
- Show a feature the run didn't fetch without saying where it came from.
- Hide that a check wasn't run: a topic map whose main check failed says so on the sheet.
- Use a scale bar or coordinate ticks that weren't computed in the map's CRS.

## 8. Labels on the interactive map (always)
The printed sheet is read on its own, so its labels are finding numbers and a key says what each is (section 6). The
map in the workspace is read beside the panel: a finding is read there and clicked, and the map answers by showing
where it is. So the map's labels have a different job: to help someone find their place. They are names, never
finding numbers, and there are few of them. Enforced in code (`js/maplabels.js`), for the page and the map in Claude
or ChatGPT alike.

- **Only a thing with a name of its own is named.** A designated site, a monument, a river, a road. A class or a
  zone isn't: farmland grade, radon, flood zones, impact risk zones, a network such as residential land. Nor is
  anything whose "name" is only what kind of thing it is ("Stream", "Power line (400 kV)") or the title of its
  dataset. The key, a tap and the checks list say what those are. (Rob, 9 Dec: a solar site's map was covered in
  "Provisional Agricultural Land Classification, England (Natural England)".)
- **Once each.** A real thing in several pieces is named once; a name appears once.
- **What a flag cites comes first,** up to four per flag in the flags' order, as on the sheet. Then the nearest named
  things, three per topic at most. Twenty names on the map in all. Before the judgement there are no flags, so it is
  the nearest alone.
- **A wide area the site lies within isn't named** (a sea, a region, a very large designation): its name would sit
  somewhere arbitrary.
- **Placement:** a point's name beside its dot, on whichever side is free (under it first), so names survive where
  points crowd; an area's inside it; a line's on it where it passes the site, not at its middle. One label point per
  thing, so a big area isn't named again in every map tile it crosses. A name that would overlap another is left
  off. Callouts with leader lines are for the printed sheet, where the view is fixed.
- **Build-up:** a screen's findings arrive ring by ring outwards from the site, each distance ring appearing with
  what lies inside it, then the names, a beat apart; all at once for someone who has asked their system for less
  motion. Near first is the order a reader looks. It never stands for work still going on: the checks have all been
  read by then, and the card beside it says so, step by step.

