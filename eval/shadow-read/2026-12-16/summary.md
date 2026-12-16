# The shadow: the atlas's route against Tobler's own reader (2026-12-16T08:16Z)

22 kept layers; boxes of 1 and 5 km round a feature each layer holds, up to 500 features, read natively as a run reads them, through the same geodesy. "Same" means the same count, the same "may be more", the same features and properties, vertices within 1 cm, and the same transformation.

| Verdict | Layers |
|---|---|
| same | 9 |
| both fail | 6 |
| atlas fails | 5 |
| one side timed out natively | 1 |
| differs | 1 |

| Publisher lets a browser in (CORS, Origin asktobler.com) | Layers |
|---|---|
| yes | 18 |
| no | 4 |

## To look at

| Layer | Verdict | Detail |
|---|---|---|
| 26326b863be227ce Nationally designated areas (CDDA) -polygons small scale vie | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503; 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 |
| 2764f9d94e700980 Habitats Directive Sites (pSCI, SCI or SAC) | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 (natively: arcgis-mapserver: its description answered HTTP 503); 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 (natively: arcgis |
| 41de546bf15fc7fa Risk of Flooding from Surface Water: extent by likelihood ba | both fail | 5 km: atlas 503 Couldn't read the publisher's service: wms-feature-info: timed out after 25 s (the publisher's server is slow for this request; a smaller area may answer) |
| 45338ab24233a8dd EPBC Act referrals (proposed developments), Australia | atlas fails | 1 km: atlas 503 ; 5 km: The operation was aborted due to timeout  |
| 4563cecca85eb8ee Regional flood defences, Netherlands (Floods Directive map) | atlas fails | 1 km: atlas 503 ; 5 km: The operation was aborted due to timeout  |
| 53dde745af4ecbd8 Coastal flooding, low likelihood (1 in 1,000 years and 1 in  | atlas fails | 1 km: atlas 503  |
| 5ef41092de2010de Potentially Contaminated Sites, Derby (Derby City Council) | both fail | 1 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS) Couldn't read the publisher's service: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS) (natively: wfs: the server answered in XML (an exception report)); 5 km: atlas: Couldn't fetch features: wfs: the server answered i |
| 68cb5df76ffaecad Birds Directive Sites (SPA) | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 (natively: arcgis-mapserver: its description answered HTTP 503); 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 (natively: arcgis |
| 6c3e0babf56f294e Source Protection Zones, England (Environment Agency) | one side timed out natively | 1 km:   |
| b11dc75c1d2aaa4c Flood hazard map, maximum water depth, very low probability  | atlas fails | 1 km:  ; 5 km: The operation was aborted due to timeout  |
| b998a526249919d6 Coastal flooding, medium likelihood (1 in 200 years), Scotla | atlas fails | 1 km: atlas 503  |
| c083949b58058a10 Carbon and Peatland 2016 map, Scotland (NatureScot) | differs | 1 km: count 47/47, more false/false, only atlas 0, only publisher 0, gap 4700.05 m, props 43, status transformed by Tobler/transformed by Tobler, op 7710/7710; 5 km:   |
| e310e4158da08197 Potentially Contaminated Land, Clackmannanshire (Clackmannan | both fail | 1 km: atlas: Couldn't fetch features: wfs: timed out after 15 s (the publisher's server is slow for this request; a smaller area may answer); wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS); wfs: the server answered in a projected CRS, not lon/lat degrees (i Couldn't read the publisher's service: wfs: the server answered in a projected CRS, not lon/l |
