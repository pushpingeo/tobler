# Towns

Every populated place of 1,000 people or more from GeoNames' cities1000 file
(geonames.org, downloaded 2026-12-02), licensed CC BY 4.0: credit GeoNames wherever towns are shown. Sections of a
place (PPLX: a district of a city) and abandoned, destroyed or historical places are left out. Built by
`scripts/build-towns.mjs` (the build-towns Action), split into 5° cells (`<x>_<y>.json`, x from 180° W, y
from 90° S) so the page loads only the cells round a site; `index.json` lists the cells. Each cell holds rows of
[lon, lat, name, country, population], with its own country names spelled as Natural Earth spells them.
Read by `nearestTowns` in `js/reference.js` for "nearest town" (known fault 5).
