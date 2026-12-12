# Datum survey, 2026-12-12

Does each ArcGIS layer the checks read give the same WGS 84 as Tobler's own transformation of its native coordinates?

- Layers: 148. Tested: 39. Agree: 37. **Skipped the datum shift: 2.** Disagree otherwise: 0. Not tested: 99. Errors: 10.

| Result | File | Layer | Native CRS | Median m | Checks |
|---|---|---|---|---|---|
| agree | uk | Special Areas of Conservation (SAC), England (Natural England) | 27700 | 1.63 | bio.sac |
| agree | uk | Special Areas of Conservation (SAC), Scotland (NatureScot) | 27700 | 2.03 | bio.sac |
| agree | uk | Special Protection Areas (SPA), England (Natural England) | 27700 | 2.29 | bio.spa |
| agree | uk | Special Protection Areas (SPA), Scotland (NatureScot) | 27700 | 4.04 | bio.spa |
| agree | uk | Ramsar sites (wetlands of international importance), England (Natural  | 27700 | 2.21 | bio.ramsar |
| agree | uk | Ramsar sites (wetlands of international importance), Scotland (NatureS | 27700 | 3.14 | bio.ramsar |
| agree | uk | Sites of Special Scientific Interest (SSSI), England (Natural England) | 27700 | 1.77 | bio.national-sites |
| agree | uk | Sites of Special Scientific Interest (SSSI), Scotland (NatureScot) | 27700 | 1.41 | bio.national-sites |
| agree | uk | Ancient Woodland, England (Natural England) | 27700 | 1.93 | bio.ancient-woodland |
| agree | uk | Ancient Woodland Inventory, Scotland (NatureScot) | 27700 | 1.4 | bio.ancient-woodland |
| agree | uk | Environment Agency: Water Abstraction Licences | 27700 | 1.98 | water.abstractions |
| agree | uk | Scheduled Monuments, England (Historic England) | 27700 | 1.89 | heritage.scheduled-monuments |
| agree | uk | Listed Buildings, England (Historic England) | 27700 | 0.6 | heritage.listed-buildings |
| agree | uk | World Heritage Sites, England (Historic England) | 27700 | 1.72 | heritage.world-heritage, heritage.whs-buffer |
| agree | uk | Registered Parks and Gardens, England (Historic England) | 27700 | 1.6 | heritage.parks-gardens |
| agree | uk | Registered Battlefields, England (Historic England) | 27700 | 1.74 | heritage.battlefields |
| agree | uk | National Parks, England (Natural England) | 27700 | 1.49 | landscape.national-parks |
| agree | uk | Cairngorms National Park, Scotland (Scottish Government) | 27700 | 1.57 | landscape.national-parks |
| agree | uk | Loch Lomond and The Trossachs National Park, Scotland (Scottish Govern | 27700 | 1.31 | landscape.national-parks |
| agree | uk | National Landscapes (Areas of Outstanding Natural Beauty), England (Na | 27700 | 1.65 | landscape.national-landscapes |
| agree | uk | National Scenic Areas, Scotland (Scottish Government) | 27700 | 2.32 | landscape.national-landscapes |
| agree | uk | Wild Land Areas 2014, Scotland (NatureScot) | 27700 | 2.36 | landscape.wild-land |
| agree | uk | River flooding, medium likelihood (1 in 200 years), Scotland (SEPA) | 27700 | 1.51 | water.flood-zones |
| agree | uk | River flooding, low likelihood (1 in 1,000 years and 1 in 200 plus cli | 27700 | 1.49 | water.flood-zones |
| agree | uk | Surface water and small watercourses flooding, medium likelihood (1 in | 27700 | 1.43 | water.surface-water |
| agree | uk | Source Protection Zones, England (Environment Agency) | 27700 | 1.85 | water.source-protection |
| agree | uk | Agricultural Land Classification, post-1988 surveys, England (Natural  | 27700 | 2.55 | land.farmland-grade |
| agree | uk | Provisional Agricultural Land Classification, England (Natural England | 27700 | 2.51 | land.farmland-grade |
| agree | uk | Peaty soil extent, England (Natural England, England Peat Map) | 27700 | 1.63 | ground.peat |
| agree | uk | Carbon and Peatland 2016 map, Scotland (NatureScot) | 27700 | 1.99 | ground.peat |
| agree | uk | Historic Landfill Sites, England (Environment Agency) | 27700 | 1.79 | ground.landfill |
| agree | uk | Authorised Landfill Site Boundaries, England (Environment Agency) | 27700 | 1.72 | ground.landfill |
| agree | uk | Contaminated Land (Possible), Lambeth (London Borough of Lambeth) | 27700 | 1.76 | ground.council-records |
| agree | uk | Historic Landfill Sites, Lambeth (London Borough of Lambeth) | 27700 | 1.78 | ground.council-records |
| agree | uk | Contaminated Land register, Sheffield (Sheffield City Council) | 27700 | 2 | ground.council-records |
| agree | uk | Conservation Areas, England (Historic England, from local planning aut | 27700 | 1.74 | heritage.conservation-areas |
| agree | nl | Former landfills closed before 1996, Noord-Holland (NAVOS, Provincie N | 28992 | 0.1 | ground.landfill |
| error | uk | Granted authorisations, Scotland (SEPA) |  |  | air.permitted-sites, water.abstractions, water.private-sewage, water.other-authorisations |
| error | uk | Scheduled Monuments, Scotland (Historic Environment Scotland) |  |  | heritage.scheduled-monuments |
| error | uk | Listed Buildings, Scotland (Historic Environment Scotland) |  |  | heritage.listed-buildings |
| error | uk | World Heritage Sites, Scotland (Historic Environment Scotland) |  |  | heritage.world-heritage, heritage.whs-buffer |
| error | uk | Inventory of Gardens and Designed Landscapes, Scotland (Historic Envir |  |  | heritage.parks-gardens |
| error | uk | Inventory of Historic Battlefields, Scotland (Historic Environment Sco |  |  | heritage.battlefields |
| error | uk | National Parks, Wales (Natural Resources Wales) |  |  | landscape.national-parks |
| error | uk | Coastal flooding, medium likelihood (1 in 200 years), Scotland (SEPA) |  |  | water.flood-zones |
| error | uk | Coastal flooding, low likelihood (1 in 1,000 years and 1 in 200 plus c |  |  | water.flood-zones |
| error | uk | Land Capability for Agriculture, national scale (1:250,000), Scotland  |  |  | land.farmland-grade |
| not tested | uk | Special Areas of Conservation (SAC), Wales (Natural Resources Wales) | 3857 |  | bio.sac |
| not tested | uk | Special Areas of Conservation (SAC), Northern Ireland (DAERA) | 29902 |  | bio.sac |
| not tested | uk | UK offshore Marine Protected Areas (JNCC) |  |  | bio.sac, bio.spa, bio.marine-protected |
| not tested | uk | Special Protection Areas (SPA), Wales (Natural Resources Wales) | 3395 |  | bio.spa |
| not tested | uk | Special Protection Areas (SPA), Northern Ireland (DAERA) | 29902 |  | bio.spa |
| not tested | uk | Ramsar sites (wetlands of international importance), Wales (Natural Re | 3395 |  | bio.ramsar |
| not tested | uk | Ramsar sites (wetlands of international importance), Northern Ireland  | 29902 |  | bio.ramsar |
| not tested | uk | Sites of Special Scientific Interest (SSSI), Wales (Natural Resources  | 3857 |  | bio.national-sites |
| not tested | uk | Areas of Special Scientific Interest (ASSI), Northern Ireland (DAERA) | 29902 |  | bio.national-sites |
| not tested | uk | Marine Conservation Zones (MCZ), Wales (Natural Resources Wales) | 3395 |  | bio.marine-protected |
| not tested | uk | Marine Protected Areas (SAC, SPA, MCZ, ASSI with marine parts), Northe | 4326 |  | bio.marine-protected |
| not tested | uk | Ancient Woodland Inventory 2021, Wales (Natural Resources Wales) | 3857 |  | bio.ancient-woodland |
| not tested | uk | SSSI Impact Risk Zones, England (Natural England) | 27700 |  | bio.sssi-irz |
| not tested | uk | Maximum radon potential, 1 km grid, UK and Isle of Man (UK Health Secu | 3857 |  | community.radon |
| not tested | uk | Environmental permits for industrial installations, England (Environme |  |  | air.permitted-sites |
| not tested | uk | Environmental permits for waste sites, England (Environment Agency) |  |  | air.permitted-sites |
| not tested | uk | Coal Development High Risk Area, Great Britain (Mining Remediation Aut | 3857 |  | hazards.coal-mining |
| not tested | uk | Offshore Wind (Crown Estate Scotland) | 4326 |  | material.wind-leases |
| not tested | uk | Wind Site Agreements (England, Wales & NI), The Crown Estate | 4326 |  | material.wind-leases |
| not tested | uk | ScotWind Offers (Crown Estate Scotland) | 4326 |  | material.wind-leases |
| not tested | uk | INTOG Application Areas (Crown Estate Scotland) | 27700 |  | material.wind-leases |
| not tested | uk | Offshore Wind Leasing Round 5 - Project Development Areas | 27700 |  | material.wind-leases |
| not tested | uk | Telecommunication Cables - UK OGA |  |  | material.cables |
| not tested | uk | Wind Cable Agreements (England, Wales & NI), The Crown Estate | 4326 |  | material.cables |
| not tested | uk | Cables (Crown Estate Scotland) | 4326 |  | material.cables |
| not tested | uk | Pipelines (Crown Estate Scotland) | 4326 |  | material.subsea-pipelines |
| not tested | uk | Natural Gas Storage Pipeline Agreements (England, Wales & NI), The Cro | 4326 |  | material.subsea-pipelines |
| not tested | uk | Scheduled Monuments, Wales (Cadw) |  |  | heritage.scheduled-monuments |
| not tested | uk | Scheduled Monument Zones, Northern Ireland (DfC Historic Environment D | 29902 |  | heritage.scheduled-monuments |
| not tested | uk | Listed Buildings, Wales (Cadw) |  |  | heritage.listed-buildings |
| not tested | uk | Historic Buildings Record incl. Listed Buildings, Northern Ireland (Df | 29902 |  | heritage.listed-buildings |
| not tested | uk | World Heritage Sites, Wales (Cadw) |  |  | heritage.world-heritage, heritage.whs-buffer |
| not tested | uk | World Heritage Site (Giant's Causeway), Northern Ireland (DAERA) | 29902 |  | heritage.world-heritage, heritage.whs-buffer |
| not tested | uk | Registered Historic Parks and Gardens, Wales (Cadw) |  |  | heritage.parks-gardens |
| not tested | uk | Historic Parks, Gardens and Demesnes, Northern Ireland (DfC Historic E | 29902 |  | heritage.parks-gardens |
| not tested | uk | Battlesites, Northern Ireland (DfC Historic Environment Division) | 29902 |  | heritage.battlefields |
| not tested | uk | National Landscapes (Areas of Outstanding Natural Beauty), Wales (Natu | 3857 |  | landscape.national-landscapes |
| not tested | uk | Areas of Outstanding Natural Beauty, Northern Ireland (DAERA) | 29902 |  | landscape.national-landscapes |
| not tested | uk | Local Landscape Areas, Scotland (councils' local landscape designation |  |  | landscape.local-designations |
| not tested | uk | Special Landscape Areas, Wales (local plan designations, collated by N | 3857 |  | landscape.local-designations |
| not tested | uk | Registered Historic Landscapes, Wales (Cadw) |  |  | landscape.local-designations |
| not tested | uk | Flood Map for Planning: Flood Zones 2 and 3, rivers and sea, England ( |  |  | water.flood-zones |
| not tested | uk | Flood Map for Planning: rivers, Wales (Natural Resources Wales) |  |  | water.flood-zones |
| not tested | uk | Flood Map for Planning: sea, Wales (Natural Resources Wales) |  |  | water.flood-zones |
| not tested | uk | Risk of Flooding from Surface Water: extent by likelihood band, Englan |  |  | water.surface-water |
| not tested | uk | Flood Map for Planning: surface water and small watercourses, Wales (N |  |  | water.surface-water |
| not tested | uk | Source Protection Zones, Wales (Natural Resources Wales) | 3857 |  | water.source-protection |
| not tested | uk | Serious environmental pollution incidents (Category 1 and 2), England, |  |  | water.pollution-incidents |
| not tested | uk | Confirmed water pollution incidents per 1 km square, 2011-2024, Northe | 29902 |  | water.pollution-incidents |
| not tested | uk | Predictive Agricultural Land Classification Map 2, Wales (Welsh Govern |  |  | land.farmland-grade |
| not tested | uk | Peatlands of Wales, peat thickness (Welsh Government and Natural Resou |  |  | ground.peat |
| not tested | uk | Inventory of Closed Mining Waste Facilities, England (Environment Agen |  |  | ground.mining-waste |
| not tested | uk | Inventory of Closed Mining Waste Facilities, Wales (Natural Resources  | 3857 |  | ground.mining-waste |
| not tested | uk | Potentially Contaminated Sites, Derby (Derby City Council) |  |  | ground.council-records |
| not tested | uk | Potentially Contaminated Land, Clackmannanshire (Clackmannanshire Coun |  |  | ground.council-records |
| not tested | uk | Historical Land Use Database, Northern Ireland (NIEA) | 29902 |  | ground.ni-land-use |
| not tested | uk | Green Belt, England (MHCLG, from local planning authorities, year to 3 |  |  | land.green-belt |
| not tested | uk | Green Belt, Scotland (councils' green belts, via the Spatial Hub) |  |  | land.green-belt |
| not tested | uk | Conservation Areas, England: councils missing from Historic England's  |  |  | heritage.conservation-areas |
| not tested | uk | Conservation Areas, Scotland (councils' conservation areas, via the Sp |  |  | heritage.conservation-areas |
| not tested | nl | Natura 2000 sites, Netherlands (RVO) |  |  | bio.sac, bio.spa |
| not tested | nl | Natuurnetwerk Nederland (NNN), national, from the provinces (Interprov |  |  | bio.national-sites |
| not tested | nl | Industrial pollutant releases to air and water, Netherlands (RIVM, E-P |  |  | air.permitted-sites |
| not tested | nl | Areas of high or very high known archaeological value, Zuid-Holland (P |  |  | heritage.scheduled-monuments |
| not tested | nl | Rijksmonumenten (national listed monuments), points, Netherlands (RCE) |  |  | heritage.listed-buildings |
| not tested | nl | UNESCO World Heritage properties and buffer zones, Netherlands (RCE) |  |  | heritage.world-heritage, heritage.whs-buffer |
| not tested | nl | Provinciaal Landschapsbeleid (formerly Nationale Landschappen), Nether |  |  | landscape.national-landscapes |
| not tested | nl | Quiet areas (stiltegebieden), Zuid-Holland (Provincie Zuid-Holland) |  |  | landscape.local-designations |
| not tested | nl | Groundwater protection areas around drinking water abstractions, Nethe |  |  | water.source-protection |
| not tested | nl | Drinking water abstraction areas (waterwingebieden), Netherlands (RIVM |  |  | water.source-protection |
| not tested | nl | Bore-free zones for drinking water, Netherlands (RIVM) |  |  | water.source-protection |
| not tested | nl | Peat meadow areas (veenweiden), Zuid-Holland (Provincie Zuid-Holland) |  |  | ground.peat |
| not tested | nl | Soil map of the Netherlands 1:50,000 (BRO Bodemkaart), national (Wagen |  |  | ground.peat |
| not tested | nl | Former landfills, Zeeland (Provincie Zeeland) |  |  | ground.landfill |
| not tested | nl | Soil Protection Act decisions on serious contamination, Netherlands (K |  |  | ground.council-records |
| not tested | au | Ramsar wetlands, Australia | 3857 |  | bio.ramsar |
| not tested | au | Protected areas (CAPAD, terrestrial), Australia | 4283 |  | bio.national-sites, landscape.national-parks |
| not tested | au | Marine protected areas (CAPAD, marine), Australia | 4283 |  | bio.marine-protected |
| not tested | au | Australian Marine Parks (Commonwealth waters), with zones | 4283 |  | bio.marine-protected |
| not tested | au | Great Barrier Reef Marine Park zoning (GDA2020) | 7844 |  | bio.marine-protected |
| not tested | au | National Pollutant Inventory reporting facilities, Australia (DCCEEW) |  |  | air.permitted-sites |
| not tested | au | Environment protection licences, New South Wales (NSW EPA) | 4283 |  | air.permitted-sites |
| not tested | au | Environmental authority locations, Queensland (Department of Environme | 3857 |  | air.permitted-sites |
| not tested | au | Victorian Heritage Inventory (historical archaeological sites), Victor | 4283 |  | heritage.scheduled-monuments |
| not tested | au | National Heritage List places, Australia | 3857 |  | heritage.listed-buildings |
| not tested | au | Commonwealth Heritage List places, Australia | 3857 |  | heritage.listed-buildings |
| not tested | au | State Heritage Register curtilages, New South Wales | 4283 |  | heritage.listed-buildings |
| not tested | au | Victorian Heritage Register places, Victoria | 4283 |  | heritage.listed-buildings |
| not tested | au | Queensland heritage register boundaries, Queensland | 3857 |  | heritage.listed-buildings |
| not tested | au | State Register of Heritage Places, Western Australia | 7844 |  | heritage.listed-buildings |
| not tested | au | Tasmanian Heritage Register places, Tasmania | 3857 |  | heritage.listed-buildings |
| not tested | au | Heritage places, South Australia (State, Local and Contributory) |  |  | heritage.listed-buildings |
| not tested | au | World Heritage areas and buffer zones, Australia | 3857 |  | heritage.world-heritage, heritage.whs-buffer |
| not tested | au | Waste management facilities, Australia (Geoscience Australia) | 7844 |  | ground.landfill |
| not tested | au | Mine waste (tailings, waste rock), Australia (Geoscience Australia) |  |  | ground.mining-waste |
| not tested | au | Contaminated land notified to the EPA, New South Wales (NSW EPA) | 4283 |  | ground.council-records |
| not tested | au | Contaminated land record of notices, New South Wales (NSW EPA) | 4283 |  | ground.council-records |
| not tested | au | Priority Sites Register, Victoria (EPA Victoria) |  |  | ground.council-records |
| not tested | au | Priority Sites Register areas, Victoria (EPA Victoria) |  |  | ground.council-records |
| service skipped the datum shift | uk | Marine Conservation Zones (MCZ), England (Natural England) | 27700 | 2.57 | bio.marine-protected |
| service skipped the datum shift | uk | Nature Conservation Marine Protected Areas (NCMPA), inshore, Scotland  | 27700 | 2.72 | bio.marine-protected |

Not tested and errors, with the reason:

- uk b32daeca2c368112 Granted authorisations, Scotland (SEPA): The layer doesn't say its spatial reference.
- uk a6136b469d7f05be Scheduled Monuments, Scotland (Historic Environment Scotland: Pagination is not supported.
- uk 11286ed717adf1b6 Listed Buildings, Scotland (Historic Environment Scotland): Pagination is not supported.
- uk 0d622d81aa3431a4 World Heritage Sites, Scotland (Historic Environment Scotlan: Pagination is not supported.
- uk 34e3e976f1938536 Inventory of Gardens and Designed Landscapes, Scotland (Hist: Pagination is not supported.
- uk f4cbbfd5efdb9163 Inventory of Historic Battlefields, Scotland (Historic Envir: Pagination is not supported.
- uk b92f5c5c3588e51d National Parks, Wales (Natural Resources Wales): The layer doesn't say its spatial reference.
- uk b998a526249919d6 Coastal flooding, medium likelihood (1 in 200 years), Scotla: Error performing query operation
- uk 53dde745af4ecbd8 Coastal flooding, low likelihood (1 in 1,000 years and 1 in : Error performing query operation
- uk 339b7b656d0df917 Land Capability for Agriculture, national scale (1:250,000),: Pagination is not supported.
- uk f1f2acb0cb971df9 Special Areas of Conservation (SAC), Wales (Natural Resource: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk da17adda6e50b6da Special Areas of Conservation (SAC), Northern Ireland (DAERA: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 1d6371b702df0abc UK offshore Marine Protected Areas (JNCC): not an ArcGIS layer (geojson, landing)
- uk 0f71127c51a2172c Special Protection Areas (SPA), Wales (Natural Resources Wal: EPSG:3395 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 7571a1f57be683da Special Protection Areas (SPA), Northern Ireland (DAERA): EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk a6fa6c34e1ffe4c1 Ramsar sites (wetlands of international importance), Wales (: EPSG:3395 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk a13d205bd42efeb8 Ramsar sites (wetlands of international importance), Norther: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 0761e0de1e55f269 Sites of Special Scientific Interest (SSSI), Wales (Natural : EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk e4d3902ce86a9334 Areas of Special Scientific Interest (ASSI), Northern Irelan: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 10f54cd67c434aa8 Marine Conservation Zones (MCZ), Wales (Natural Resources Wa: EPSG:3395 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 6f8ffc3a4d831d53 Marine Protected Areas (SAC, SPA, MCZ, ASSI with marine part: stored in geographic EPSG:4326; no projection to undo (a datum difference of at most a couple of metres)
- uk dae5eef189e09f22 Ancient Woodland Inventory 2021, Wales (Natural Resources Wa: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 05ca97cc51458e33 SSSI Impact Risk Zones, England (Natural England): No transformation could be applied here: No transformation in the registry covers this place.
- uk 3f1f871836efd2da Maximum radon potential, 1 km grid, UK and Isle of Man (UK H: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk e96296234c630eca Environmental permits for industrial installations, England : not an ArcGIS layer (geojson, landing)
- uk 81ad43b046380b3d Environmental permits for waste sites, England (Environment : not an ArcGIS layer (geojson, landing)
- uk ec38ddbef814026b Coal Development High Risk Area, Great Britain (Mining Remed: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 4e485998501cde5f Offshore Wind (Crown Estate Scotland): stored in geographic EPSG:4326; no projection to undo (a datum difference of at most a couple of metres)
- uk 4d4f3f1290943689 Wind Site Agreements (England, Wales & NI), The Crown Estate: stored in geographic EPSG:4326; no projection to undo (a datum difference of at most a couple of metres)
- uk d769096b70ee72bb ScotWind Offers (Crown Estate Scotland): stored in geographic EPSG:4326; no projection to undo (a datum difference of at most a couple of metres)
- uk 2b0ba4d2646c0a50 INTOG Application Areas (Crown Estate Scotland): No transformation could be applied here: The best option (OSGB36 to WGS 84 (9)) needs a grid file this page can't apply; the others are less accurate.
- uk b19662f3493ef9a3 Offshore Wind Leasing Round 5 - Project Development Areas: No transformation could be applied here: The best option (OSGB36 to WGS 84 (9)) needs a grid file this page can't apply; the others are less accurate.
- uk 6f36ead7970b8386 Telecommunication Cables - UK OGA: not an ArcGIS layer (wfs, wms)
- uk 0db236263e88622b Wind Cable Agreements (England, Wales & NI), The Crown Estat: stored in geographic EPSG:4326; no projection to undo (a datum difference of at most a couple of metres)
- uk 16a401bb82d4d010 Cables (Crown Estate Scotland): stored in geographic EPSG:4326; no projection to undo (a datum difference of at most a couple of metres)
- uk c026fa004eab396c Pipelines (Crown Estate Scotland): stored in geographic EPSG:4326; no projection to undo (a datum difference of at most a couple of metres)
- uk d562171a3698a42b Natural Gas Storage Pipeline Agreements (England, Wales & NI: stored in geographic EPSG:4326; no projection to undo (a datum difference of at most a couple of metres)
- uk 2a620f0931d8f136 Scheduled Monuments, Wales (Cadw): not an ArcGIS layer (wfs, landing)
- uk bd19212dd9c5657b Scheduled Monument Zones, Northern Ireland (DfC Historic Env: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 80195c0f4b64266b Listed Buildings, Wales (Cadw): not an ArcGIS layer (wfs, landing)
- uk f88428f3ab779e89 Historic Buildings Record incl. Listed Buildings, Northern I: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 4af8b44459c04866 World Heritage Sites, Wales (Cadw): not an ArcGIS layer (wfs, landing)
- uk 916bd027a2130550 World Heritage Site (Giant's Causeway), Northern Ireland (DA: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 72b425ef6d5c8d27 Registered Historic Parks and Gardens, Wales (Cadw): not an ArcGIS layer (wfs, landing)
- uk 950ab4ea78ffb5d6 Historic Parks, Gardens and Demesnes, Northern Ireland (DfC : EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 94d72c520a2f4a38 Battlesites, Northern Ireland (DfC Historic Environment Divi: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk c36dc458130de6ad National Landscapes (Areas of Outstanding Natural Beauty), W: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk e592ebe2d66ea421 Areas of Outstanding Natural Beauty, Northern Ireland (DAERA: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 23e9f9f5e575b7f3 Local Landscape Areas, Scotland (councils' local landscape d: not an ArcGIS layer (geojson, landing)
- uk 59dcdad44dc244ad Special Landscape Areas, Wales (local plan designations, col: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk f4a9ac905085b8bb Registered Historic Landscapes, Wales (Cadw): not an ArcGIS layer (wfs, landing)
- uk 5ffe9c81924b8082 Flood Map for Planning: Flood Zones 2 and 3, rivers and sea,: not an ArcGIS layer (wfs, landing)
- uk 9474dd68603a995c Flood Map for Planning: rivers, Wales (Natural Resources Wal: not an ArcGIS layer (wfs, landing)
- uk 56805a5239c6052a Flood Map for Planning: sea, Wales (Natural Resources Wales): not an ArcGIS layer (wfs, landing)
- uk 41de546bf15fc7fa Risk of Flooding from Surface Water: extent by likelihood ba: not an ArcGIS layer (api, landing)
- uk 75b9c6058f651588 Flood Map for Planning: surface water and small watercourses: not an ArcGIS layer (wfs, landing)
- uk 5d4037034edc4d37 Source Protection Zones, Wales (Natural Resources Wales): EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk d4e38afd394a1bf4 Serious environmental pollution incidents (Category 1 and 2): not an ArcGIS layer (geojson, landing)
- uk ca262452381e06c6 Confirmed water pollution incidents per 1 km square, 2011-20: EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk ad19381cfa5083b1 Predictive Agricultural Land Classification Map 2, Wales (We: not an ArcGIS layer (wfs, landing)
- uk 02cc6d750c3c890b Peatlands of Wales, peat thickness (Welsh Government and Nat: not an ArcGIS layer (geojson, landing)
- uk 7719defbb5b780ef Inventory of Closed Mining Waste Facilities, England (Enviro: not an ArcGIS layer (wfs, landing)
- uk 4f4d8e01d0678a76 Inventory of Closed Mining Waste Facilities, Wales (Natural : EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 5ef41092de2010de Potentially Contaminated Sites, Derby (Derby City Council): not an ArcGIS layer (wfs, landing)
- uk e310e4158da08197 Potentially Contaminated Land, Clackmannanshire (Clackmannan: not an ArcGIS layer (wfs, landing)
- uk ecea8189ad7c042f Historical Land Use Database, Northern Ireland (NIEA): EPSG:29902 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- uk 3564abcf6e20b945 Green Belt, England (MHCLG, from local planning authorities,: not an ArcGIS layer (wfs, landing)
- uk f7e8eea9a381b07e Green Belt, Scotland (councils' green belts, via the Spatial: not an ArcGIS layer (geojson, landing)
- uk 3eaf87babe29452a Conservation Areas, England: councils missing from Historic : not an ArcGIS layer (geojson, landing)
- uk 28bb28f4c35862b3 Conservation Areas, Scotland (councils' conservation areas, : not an ArcGIS layer (geojson, landing)
- nl 9727d665d1fefb83 Natura 2000 sites, Netherlands (RVO): not an ArcGIS layer (ogc-api-features, landing)
- nl fc9f45c1e7d37e4e Natuurnetwerk Nederland (NNN), national, from the provinces : not an ArcGIS layer (geojson, landing)
- nl 73963d5137969e18 Industrial pollutant releases to air and water, Netherlands : not an ArcGIS layer (wfs, landing)
- nl 7f87520e311460a7 Areas of high or very high known archaeological value, Zuid-: not an ArcGIS layer (wfs, landing)
- nl c01b690926120ca5 Rijksmonumenten (national listed monuments), points, Netherl: not an ArcGIS layer (wfs, landing)
- nl 8c37bb367155f3c3 UNESCO World Heritage properties and buffer zones, Netherlan: not an ArcGIS layer (wfs, landing)
- nl 69aaa1a9a875ff64 Provinciaal Landschapsbeleid (formerly Nationale Landschappe: not an ArcGIS layer (geojson, landing)
- nl b2675ae9e3899f3a Quiet areas (stiltegebieden), Zuid-Holland (Provincie Zuid-H: not an ArcGIS layer (wfs, landing)
- nl 3405c2be84260997 Groundwater protection areas around drinking water abstracti: not an ArcGIS layer (wfs, landing)
- nl b668c500d2cd403f Drinking water abstraction areas (waterwingebieden), Netherl: not an ArcGIS layer (wfs, landing)
- nl 5f87eb3c3010bb00 Bore-free zones for drinking water, Netherlands (RIVM): not an ArcGIS layer (wfs, landing)
- nl 1ca59aff62d63b99 Peat meadow areas (veenweiden), Zuid-Holland (Provincie Zuid: not an ArcGIS layer (wfs, landing)
- nl 1974a617115df3b0 Soil map of the Netherlands 1:50,000 (BRO Bodemkaart), natio: not an ArcGIS layer (geojson, landing)
- nl b822efc24a0a7512 Former landfills, Zeeland (Provincie Zeeland): not an ArcGIS layer (wfs, landing)
- nl 231d99a8a7586e28 Soil Protection Act decisions on serious contamination, Neth: not an ArcGIS layer (ogc-api-features, landing)
- au 19cf6887948dea7f Ramsar wetlands, Australia: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- au 2eebaf74780b369a Protected areas (CAPAD, terrestrial), Australia: stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au 630e5b048e552af7 Marine protected areas (CAPAD, marine), Australia: stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au f37a921726605439 Australian Marine Parks (Commonwealth waters), with zones: stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au 541ead1d03884da2 Great Barrier Reef Marine Park zoning (GDA2020): stored in geographic EPSG:7844; no projection to undo (a datum difference of at most a couple of metres)
- au 22b2d6f7fc349934 National Pollutant Inventory reporting facilities, Australia: not an ArcGIS layer (geojson, landing)
- au dda78b96ce8f48f7 Environment protection licences, New South Wales (NSW EPA): stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au 0ae1001313dcb65a Environmental authority locations, Queensland (Department of: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- au 5e29dc2787eb459d Victorian Heritage Inventory (historical archaeological site: stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au 392cae6cd0f61949 National Heritage List places, Australia: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- au aed8fd81aeede592 Commonwealth Heritage List places, Australia: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- au 55e692cc1e2515d7 State Heritage Register curtilages, New South Wales: stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au b4f5f4ab73f3734f Victorian Heritage Register places, Victoria: stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au b19cd3b661b2c825 Queensland heritage register boundaries, Queensland: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- au 3b3efd78f912f886 State Register of Heritage Places, Western Australia: stored in geographic EPSG:7844; no projection to undo (a datum difference of at most a couple of metres)
- au 6683cee900a98c5d Tasmanian Heritage Register places, Tasmania: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- au d2a9190e12581225 Heritage places, South Australia (State, Local and Contribut: not an ArcGIS layer (geojson, landing)
- au 61907761b95f5793 World Heritage areas and buffer zones, Australia: EPSG:3857 isn't a grid in catalogue/grids.json or a WGS 84 / UTM zone, so it can't be cross-checked here.
- au 3e2cf0ee7b684466 Waste management facilities, Australia (Geoscience Australia: stored in geographic EPSG:7844; no projection to undo (a datum difference of at most a couple of metres)
- au 7d565ad35e8e82b5 Mine waste (tailings, waste rock), Australia (Geoscience Aus: not an ArcGIS layer (wfs, landing)
- au 72bdef1614fc2fda Contaminated land notified to the EPA, New South Wales (NSW : stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au 7c8ed69c4821d0ef Contaminated land record of notices, New South Wales (NSW EP: stored in geographic EPSG:4283; no projection to undo (a datum difference of at most a couple of metres)
- au ecfa7155cd9c6baf Priority Sites Register, Victoria (EPA Victoria): not an ArcGIS layer (wfs, landing)
- au ef7d25de438c6e16 Priority Sites Register areas, Victoria (EPA Victoria): not an ArcGIS layer (wfs, landing)
