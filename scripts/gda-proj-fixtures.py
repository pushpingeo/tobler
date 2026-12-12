# Independent answers for test/gda.test.mjs (Australia's two datums, practice rows gda2020-as-wgs84 and
# gda94-via-gda2020, 12 Dec 2026). For points across Australia given in GDA2020 (taken as WGS 84): the same points in
# GDA94 by PROJ's own EPSG:8048 (GDA94 to GDA2020, 7-parameter, inverted), and in GDA2020 / MGA (projection only).
# Run once, offline from the repo:  pip install pyproj;  python3 scripts/gda-proj-fixtures.py
from pyproj import Transformer, __version__, proj_version_str
from pyproj.enums import TransformDirection
op8048 = Transformer.from_pipeline("urn:ogc:def:coordinateOperation:EPSG::8048")
pts = [("Adelaide", 138.6, -34.93), ("Sydney", 151.21, -33.87), ("Perth", 115.86, -31.95), ("Darwin", 130.84, -12.46),
       ("Hobart", 147.33, -42.88), ("Alice Springs", 133.88, -23.70), ("Cairns", 145.77, -16.92), ("Broome", 122.24, -17.96)]
with open("test/fixtures/gda/proj-8048.csv", "w") as f:
  f.write(f"name,lon2020,lat2020,lon94,lat94,zone,mga_e,mga_n  # pyproj {__version__}, PROJ {proj_version_str}; GDA94 by EPSG:8048 inverted; MGA2020 projection only\n")
  for name, lon, lat in pts:
    lat94, lon94 = op8048.transform(lat, lon, direction=TransformDirection.INVERSE)
    zone = int((lon + 180) // 6) + 1
    e, n = Transformer.from_crs("EPSG:7844", f"EPSG:{7800 + zone}", always_xy=True).transform(lon, lat)
    f.write(f"{name},{lon:.11f},{lat:.11f},{lon94:.11f},{lat94:.11f},{zone},{e:.4f},{n:.4f}\n")
