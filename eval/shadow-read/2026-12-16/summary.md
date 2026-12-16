# The shadow: the atlas's route against Tobler's own reader (2026-12-16T07:56Z)

208 kept layers; boxes of 1 and 5 km round a feature each layer holds, up to 500 features, read natively as a run reads them, through the same geodesy. "Same" means the same count, the same "may be more", the same features and properties, vertices within 1 cm, and the same transformation.

| Verdict | Layers |
|---|---|
| same | 169 |
| atlas route (not shadowed) | 17 |
| differs | 8 |
| atlas fails | 6 |
| both fail | 5 |
| shadow failed | 3 |

| Publisher lets a browser in (CORS, Origin asktobler.com) | Layers |
|---|---|
| yes | 184 |
| not asked | 20 |
| no | 4 |

## To look at

| Layer | Verdict | Detail |
|---|---|---|
| 154dfce48e32f9ee World Database on Protected Areas | shadow failed | Maximum call stack size exceeded |
| 26326b863be227ce Nationally designated areas (CDDA) -polygons small scale vie | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503; 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 |
| 2764f9d94e700980 Habitats Directive Sites (pSCI, SCI or SAC) | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503; 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 |
| 41de546bf15fc7fa Risk of Flooding from Surface Water: extent by likelihood ba | atlas fails | 5 km: atlas 503  |
| 45338ab24233a8dd EPBC Act referrals (proposed developments), Australia | shadow failed | Maximum call stack size exceeded |
| 4563cecca85eb8ee Regional flood defences, Netherlands (Floods Directive map) | shadow failed | Maximum call stack size exceeded |
| 53dde745af4ecbd8 Coastal flooding, low likelihood (1 in 1,000 years and 1 in  | atlas fails | 1 km: The operation was aborted due to timeout  |
| 56b77c065cb619e9 Former landfills closed before 1996, Noord-Holland (NAVOS, P | atlas fails | 1 km: The operation was aborted due to timeout  |
| 57c249ab7014f1eb Designated bushfire prone areas, Victoria | atlas fails | 1 km: The operation was aborted due to timeout  |
| 59dcdad44dc244ad Special Landscape Areas, Wales (local plan designations, col | atlas fails | 1 km: The operation was aborted due to timeout  |
| 5ef41092de2010de Potentially Contaminated Sites, Derby (Derby City Council) | both fail | 1 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS) Couldn't read the publisher's service: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS); 5 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested C |
| 68cb5df76ffaecad Birds Directive Sites (SPA) | both fail | 1 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503; 5 km: atlas: Couldn't fetch features: arcgis-mapserver: HTTP 503; arcgis-mapserver: HTTP 503 Couldn't read the publisher's service: arcgis-mapserver: HTTP 503 |
| 6c3e0babf56f294e Source Protection Zones, England (Environment Agency) | differs | 1 km: count 6/6, more false/false, only atlas 0, only publisher 0, gap 246.71 m, props 0, status transformed by Tobler/publisher's server, op 7710/ |
| 8d25d1f7b39def53 Contaminated Land register, Sheffield (Sheffield City Counci | differs | 1 km: count 1/1, more false/false, only atlas 0, only publisher 0, gap 1.08 m, props 0, status publisher's server/transformed by Tobler, op /7710 |
| b11dc75c1d2aaa4c Flood hazard map, maximum water depth, very low probability  | differs | 1 km: count 500/500, more true/true, only atlas 187, only publisher 187, gap 0 m, props 0, status transformed by Tobler/transformed by Tobler, op 4833/4833; 5 km: count 500/500, more true/true, only atlas 155, only publisher 155, gap 0 m, props 0, status transformed by Tobler/transformed by Tobler, op 4833/4833 |
| b52247b4ddfd1745 Overhead high-voltage lines with calculation distances (RIVM | differs | 5 km: count 37/36, more false/false, only atlas ?, only publisher ?, gap ? m, props 0, status transformed by Tobler/transformed by Tobler, op 4833/4833 |
| b998a526249919d6 Coastal flooding, medium likelihood (1 in 200 years), Scotla | atlas fails | 1 km: atlas 503  |
| c01b690926120ca5 Rijksmonumenten (national listed monuments), points, Netherl | differs | 5 km: count 104/104, more false/false, only atlas ?, only publisher ?, gap 5.87 m, props 0, status publisher's server/transformed by Tobler, op /4833 |
| c026fa004eab396c Pipelines (Crown Estate Scotland) | differs | 5 km: count 4/4, more false/false, only atlas 0, only publisher 0, gap 4021.49 m, props 0, status declared WGS 84/publisher's server, op / |
| c083949b58058a10 Carbon and Peatland 2016 map, Scotland (NatureScot) | differs | 1 km: count 47/47, more false/false, only atlas 0, only publisher 0, gap 4700.07 m, props 43, status transformed by Tobler/publisher's server, op 7710/; 5 km: count 500/500, more true/true, only atlas 0, only publisher 0, gap 8154.77 m, props 465, status transformed by Tobler/transformed by Tobler, op 7710/7710 |
| e310e4158da08197 Potentially Contaminated Land, Clackmannanshire (Clackmannan | both fail | 1 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS); wfs: the server answered in a projected CRS, not lon/lat degrees (it ig Couldn't read the publisher's service: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS); 5 km: atlas: Couldn't fetch features: wfs: the server ans |
| ec38ddbef814026b Coal Development High Risk Area, Great Britain (Mining Remed | differs | 5 km: count 162/162, more false/false, only atlas 0, only publisher 0, gap 2365.5 m, props 0, status publisher's server/declared WGS 84, op / |
