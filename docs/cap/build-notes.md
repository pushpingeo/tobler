# CAP check: build notes (lab chat with Rob, 1 Dec 2026)

For the Tobler chat. `SKILL-draft.md` beside this is the method. Nothing here is built and nothing is in the plan
yet: it's a scoped proposal. Rob's calls so far are marked.

## Why this, and why now
A user's first request was "find me a location for a wind farm in this area". Site finding needs three things
Tobler doesn't have (a resource layer, slope across an area, fetching at region scale). CAP is the cheap step
towards it: most of its lines already exist as checks, it runs on one site like the other skills, and each line it
produces is a criterion a site-finding skill can use later.

CAP stands for communication, access and proximity (Rob, 1 Dec). An earlier note had the C as "constraints"; that
was wrong.

## What exists already
Nine of the 22 lines have a check today: main roads, railways, aerodromes, homes, schools, health care,
substations, power lines and elevation. The skill is a rules block run in code, the same shape as the developable
area (`js/developable.js` reads its block; CAP would have its own reader). No model call is needed for any number.
The model writes the two or three sentences at the end.

## What's been asked of the atlas
`docs/atlas-requests.md`, 1 Dec (night):

1. Mobile coverage as a value at a site: a thin hosted slice of the Koebe and others 1 km grid (Zenodo
   `10.5281/zenodo.21594337`, CC BY 4.0).
2. Travel time to the nearest port and city as values: Nelson and others, 2015 (figshare
   `10.6084/m9.figshare.7638134`). Licence not confirmed.
3. World lists of airports and ports for the far lines.
4. New OpenStreetMap kinds: `telecoms mast`, `port`, `ferry terminal`, `police`, `fire station`, `minor road`, and
   `iata` in `keep_tags`. `settlement` was already asked for on 29 Nov.

## What needs code in Tobler
1. **A `nearest` answer.** Checks count features in bands; CAP wants the nearest one and its distance. Within
   50 km the existing checks already carry `nearest`, so those lines can read it from a normal check result. The
   new part is the far lines.
2. **Far lines past the 50 km cap (Rob's call, 1 Dec: yes, for airports and ports).** "Nothing fetched beyond
   50 km" is a decision that stands. This doesn't fetch further: it reads a small world list that ships with
   Tobler or is read whole, and measures to the nearest entry. Write that distinction into "Decisions that stand"
   when it's built, so the cap keeps its meaning for everything else.
3. **Two more value sources**, read the way elevation is: coverage and travel time. Both come back as a range
   across the site.
4. **A table of switched-off networks by country**, with a source and date per row, reviewed by Rob before it goes
   in (the "defaults by country" pattern). Without it the 3G line is wrong in the UK today and the 2G line is wrong
   in countries that retired 2G. The grid is monotone by construction, so it will never show a switch-off itself.
   Until the table exists, show 4G only and list 2G and 3G as not checked.
5. **The card, the plan card and the record.** Three sections; each line with value, method and source. The record
   keeps each line as `{id, value, unit, method, source, year}` so two sites can be compared (lesson 9: values in
   the record, display lines at display time).
6. **Scope.** "Three skills stay visible" is a decision that stands. Adding a fourth is Rob's call.

## Approximations, and whether they can change an answer
- **Straight line for road access.** Can mislead badly across water or mountains. Labelled on every line; the
  modelled travel times sit beside the two lines where it matters most (port, city).
- **Coverage is modelled and 1 km.** Can be wrong for a given site, in both directions. Shown as a probability
  range with "modelled", never as "covered" or "not covered".
- **Travel times are for 2015.** Can be wrong where roads have changed. Year shown.
- **"Scheduled flights" from an IATA code.** A code doesn't prove a current service. Good enough to separate an
  airport from an airstrip; the label could say "airport with an IATA code" if that's safer.
- **Mast, police and fire data from OpenStreetMap.** Thin outside Europe and North America. "None mapped".

## Not looked at
- The coverage grid's README and files (naming, value range, nodata). Asked of the atlas.
- Whether minor roads make the OpenStreetMap copy too big for a phone. Asked of the atlas.
- Routing. Rob's call (1 Dec): straight line for v1. A routing service would be a new external service through the
  Worker; openrouteservice's free plan would cover a trial.
- Mobile coverage from the UK regulator's API: per address, sign-up and terms, UK only. Set aside in favour of the
  global grid.

## Towards site finding
1. CAP on one site (this).
2. Compare several sites the person supplies: CAP and the existing skills, one table ("sites against topics" in
   the conceptual model). Close to free once the record holds values per line.
3. Site finding: Tobler proposes the candidates. The coverage and travel-time grids are already region-scale
   criteria; the missing parts are a resource layer, slope and region-scale fetching.
