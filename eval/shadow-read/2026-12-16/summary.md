# The shadow: the atlas's route against Tobler's own reader (2026-12-16T08:38Z)

208 kept layers; boxes of 1 and 5 km round a feature each layer holds, up to 500 features, read natively as a run reads them, through the same geodesy. "Same" means the same count, the same "may be more", the same features and properties, vertices within 1 cm, and the same transformation.

| Verdict | Layers |
|---|---|
| same | 171 |
| atlas route (not shadowed) | 17 |
| both fail | 6 |
| atlas fails | 6 |
| both capped samples | 3 |
| differs | 3 |
| one side timed out natively | 2 |

| Publisher lets a browser in (CORS, Origin asktobler.com) | Layers |
|---|---|
| yes | 187 |
| not asked | 17 |
| no | 4 |

## To look at

| Layer | Verdict | Detail |
|---|---|---|
| 23f830af03a8b07d Flood hazard map, maximum water depth, low probability (1 in | both capped samples | 5 km:   |
| 26326b863be227ce Nationally designated areas (CDDA) -polygons small scale vie | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503; 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 |
| 2764f9d94e700980 Habitats Directive Sites (pSCI, SCI or SAC) | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 (natively: arcgis-mapserver: its description answered HTTP 503); 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 (natively: arcgis |
| 41de546bf15fc7fa Risk of Flooding from Surface Water: extent by likelihood ba | both fail | 5 km: atlas 503 Couldn't read the publisher's service: wms-feature-info: terminated |
| 53dde745af4ecbd8 Coastal flooding, low likelihood (1 in 1,000 years and 1 in  | atlas fails | 1 km: atlas 503  |
| 5ef41092de2010de Potentially Contaminated Sites, Derby (Derby City Council) | atlas fails | 1 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS) ; 5 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS)  |
| 6683cee900a98c5d Tasmanian Heritage Register places, Tasmania | one side timed out natively | 5 km:   |
| 68cb5df76ffaecad Birds Directive Sites (SPA) | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 (natively: arcgis-mapserver: its description answered HTTP 503); 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: timed out after 25 s (the  |
| 6f36ead7970b8386 Telecommunication Cables - UK OGA | atlas fails | 1 km: The operation was aborted due to timeout  |
| 6f8ffc3a4d831d53 Marine Protected Areas (SAC, SPA, MCZ, ASSI with marine part | differs | 1 km: count 5/5, more false/false, only atlas 0, only publisher 0, gap 1636.26 m, props 0, status declared WGS 84/publisher's server, op / |
| 7c8ed69c4821d0ef Contaminated land record of notices, New South Wales (NSW EP | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: Failed to execute query. Couldn't read the publisher's service: arcgis-mapserver: Failed to execute query.; 5 km: atlas: Couldn't fetch features: arcgis-mapserver: Failed to execute query. Couldn't read the publisher's service: arcgis-mapserver: Failed to execute query. |
| 8427fb0a7235a865 RCRA corrective action site boundaries (EPA) | differs | 1 km: count 3/3, more false/false, only atlas 0, only publisher 0, gap 147.12 m, props 0, status declared WGS 84/publisher's server, op / |
| 8c6257abf59b7e80 Indigenous Land Use Agreements, Australia | atlas fails | 1 km: atlas 503  |
| b11dc75c1d2aaa4c Flood hazard map, maximum water depth, very low probability  | both capped samples | 1 km:   |
| b22a06982f5260d2 Species of National Environmental Significance: modelled dis | both fail | 1 km: The operation was aborted due to timeout Couldn't read the publisher's service: arcgis-mapserver: timed out after 25 s (the publisher's server is slow for this request; a smaller area may answer); 5 km: The operation was aborted due to timeout Couldn't read the publisher's service: arcgis-mapserver: timed out after 25 s (the publisher's server is slow for this request; a smaller area may ans |
| b52247b4ddfd1745 Overhead high-voltage lines with calculation distances (RIVM | differs | 5 km: count 37/36, more false/false, only atlas 1, only publisher 0, gap 0 m, props 0, status transformed by Tobler/transformed by Tobler, op 4833/4833 |
| b998a526249919d6 Coastal flooding, medium likelihood (1 in 200 years), Scotla | atlas fails | 1 km: atlas 503  |
| c9be2e5c9091c9cc Flood hazard map, maximum water depth, high probability (1 i | both capped samples | 5 km:   |
| dff89fa939732600 Bush fire prone areas (OBRM-026), Western Australia | one side timed out natively | 5 km:   |
| e310e4158da08197 Potentially Contaminated Land, Clackmannanshire (Clackmannan | atlas fails | 1 km: The operation was aborted due to timeout ; 5 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS); wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS); wfs: the server answered in a projected CRS, not lon/lat degrees (it ignor  |
