# The shadow: the atlas's route against Tobler's own reader (2026-12-16T08:41Z)

9 kept layers; boxes of 1 and 5 km round a feature each layer holds, up to 500 features, read natively as a run reads them, through the same geodesy. "Same" means the same count, the same "may be more", the same features and properties, vertices within 1 cm, and the same transformation.

| Verdict | Layers |
|---|---|
| same | 5 |
| atlas fails | 3 |
| differs | 1 |

| Publisher lets a browser in (CORS, Origin asktobler.com) | Layers |
|---|---|
| yes | 8 |
| no | 1 |

## To look at

| Layer | Verdict | Detail |
|---|---|---|
| 41de546bf15fc7fa Risk of Flooding from Surface Water: extent by likelihood ba | atlas fails | 5 km: atlas 503  |
| 5ef41092de2010de Potentially Contaminated Sites, Derby (Derby City Council) | atlas fails | 1 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS) ; 5 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS)  |
| b52247b4ddfd1745 Overhead high-voltage lines with calculation distances (RIVM | differs | 5 km: count 37/36, more false/false, only atlas 1, only publisher 0, gap 0 m, props 0, status transformed by Tobler/transformed by Tobler, op 4833/4833 |
| e310e4158da08197 Potentially Contaminated Land, Clackmannanshire (Clackmannan | atlas fails | 1 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS); wfs: the server answered in a projected CRS, not lon/lat degrees (it ignored the requested CRS); wfs: the server answered in a projected CRS, not lon/lat degrees (it ignor ; 5 km: atlas: Couldn't fetch features: wfs: the server answered in a projected CRS, not lon/ |
