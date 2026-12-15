# Direct reads against the atlas (2026-12-15T20:11Z)

207 layers bound by atlas_id. Asked directly from a GitHub runner (not Cloudflare) with Origin https://asktobler.com, and through the atlas's fetch_features for the same box.

| Verdict | Layers |
|---|---|
| browser ok | 197 |
| both fail | 4 |
| no readable endpoint | 4 |
| direct only (server) | 1 |
| direct only (browser ok) | 1 |

Feature counts where both answered (direct capped at 100 to match the atlas's limit):

- n/a: 24
- same: 181
- atlas empty: 1
- direct empty: 1

## By publisher server

| Host | Layers | Browser ok | Server only | Direct fails |
|---|---|---|---|---|
| services.arcgis.com | 38 | 38 | 0 | 0 |
| services-eu1.arcgis.com | 17 | 17 | 0 | 0 |
| pushpingeo.github.io | 14 | 14 | 0 | 0 |
| services2.arcgis.com | 12 | 12 | 0 | 0 |
| services1.arcgis.com | 10 | 10 | 0 | 0 |
| gis.environment.gov.au | 10 | 10 | 0 | 0 |
| datamap.gov.wales | 9 | 9 | 0 | 0 |
| geodata.zuid-holland.nl | 6 | 6 | 0 | 0 |
| ldo-geoserver.lizard.net | 6 | 6 | 0 | 0 |
| gis.daera-ni.gov.uk | 6 | 6 | 0 | 0 |
| inspire.hes.scot | 5 | 5 | 0 | 0 |
| services3.arcgis.com | 5 | 5 | 0 | 0 |
| data.rivm.nl | 5 | 5 | 0 | 0 |
| map.sepa.org.uk | 5 | 5 | 0 | 0 |
| ows.emodnet-humanactivities.eu | 4 | 4 | 0 | 0 |
| api.pdok.nl | 4 | 4 | 0 | 0 |
| bio.discomap.eea.europa.eu | 3 | 0 | 0 | 3 |
| data-gis.unep-wcmc.org | 3 | 3 | 0 | 0 |
| maps.gov.scot | 3 | 3 | 0 | 0 |
| services.rce.geovoorziening.nl | 3 | 3 | 0 | 0 |
| public-services.slip.wa.gov.au | 3 | 3 | 0 | 0 |
| spatial-gis.information.qld.gov.au | 2 | 2 | 0 | 0 |
| gis.lambeth.gov.uk | 2 | 2 | 0 | 0 |
| services.thelist.tas.gov.au | 2 | 2 | 0 | 0 |
| services.ga.gov.au | 2 | 2 | 0 | 0 |
| plan-gis.mapshare.vic.gov.au | 2 | 2 | 0 | 0 |
| environment.data.gov.uk | 2 | 2 | 0 | 0 |
| opendata.maps.vic.gov.au | 2 | 2 | 0 | 0 |
| hazards.fema.gov | 1 | 0 | 0 | 1 |
| connect.aerius.nl | 1 | 1 | 0 | 0 |
| services6.arcgis.com | 1 | 1 | 0 | 0 |
| druid.hutton.ac.uk | 1 | 1 | 0 | 0 |
| maps.communities.gov.uk | 1 | 1 | 0 | 0 |
| services-ap1.arcgis.com | 1 | 1 | 0 | 0 |
| mapprod3.environment.nsw.gov.au | 1 | 1 | 0 | 0 |
| geoservices.noord-holland.nl | 1 | 1 | 0 | 0 |
| core-gis.mapshare.vic.gov.au | 1 | 1 | 0 | 0 |
| maps.derby.gov.uk | 1 | 0 | 1 | 0 |
| mapprod2.environment.nsw.gov.au | 1 | 1 | 0 | 0 |
| mapprod1.environment.nsw.gov.au | 1 | 1 | 0 | 0 |
| utility.arcgis.com | 1 | 1 | 0 | 0 |
| corp-gis.mapshare.vic.gov.au | 1 | 1 | 0 | 0 |
| opengeodata.zeeland.nl | 1 | 1 | 0 | 0 |
| mapprod.environment.nsw.gov.au | 1 | 1 | 0 | 0 |
| clacks.cloud.cadcorp.com | 1 | 1 | 0 | 0 |
| portal.data.nsw.gov.au | 1 | 1 | 0 | 0 |

## To look at

| Layer | Files | Verdict | Direct | Atlas |
|---|---|---|---|---|
| 043582eb571bb87f Flood hazard zones, National Flood Hazard Layer (F | us.json | both fail | arcgis-mapserver ECONNRESET | atlas: Couldn't fetch features: arcgis-mapserver: timed out after 25 s (the publisher's server is slow for this request; a smaller area may answer) |
| 231d99a8a7586e28 Soil Protection Act decisions on serious contamina | nl.json | browser ok (atlas empty) | ogc-api-features count 100 | returned 0 |
| 26326b863be227ce Nationally designated areas (CDDA) -polygons small | eu.json | both fail | arcgis-mapserver HTTP 503 | atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 |
| 2764f9d94e700980 Habitats Directive Sites (pSCI, SCI or SAC) | eu.json | both fail | arcgis-mapserver HTTP 503 | atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 |
| 41de546bf15fc7fa Risk of Flooding from Surface Water: extent by lik | uk.json | no readable endpoint |  |  |
| 490f2f8b171bcb28 Netherlands: AHN 50 cm terrain model (DTM) heights | nl.json | no readable endpoint |  |  |
| 68cb5df76ffaecad Birds Directive Sites (SPA) | eu.json | both fail | arcgis-mapserver HTTP 503 | atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 |
| b22a06982f5260d2 Species of National Environmental Significance: mo | au.json | browser ok (direct empty) | arcgis-mapserver count 0 | returned 100 |
| ba5a7a94ce2dd648 Australia: Geoscience Australia 1 second (30 m) na | au.json | no readable endpoint |  |  |
| cc91e7a6f623140a Australia: Geoscience Australia 5 m lidar DEM (bar | au.json | no readable endpoint |  |  |
