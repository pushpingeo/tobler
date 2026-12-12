# Oracle fixtures for test/measure.test.mjs (12 Dec 2026): distances, bearings and areas on WGS 84 worked out by
# PROJ's own C implementation of Karney's geodesics, through pyproj, so Tobler's JavaScript measurer (js/measure.js)
# is checked against an independent implementation. Same algorithm, different code and language: it catches wrapper,
# argument-order and porting faults, which are the real risk. Seeded, so the file is the same on every run.
#   pip install pyproj && python3 scripts/measure/make-fixtures.py > test/fixtures/measure-proj.json
import json, random, math
import pyproj

g = pyproj.Geod(ellps="WGS84")
rnd = random.Random(20261212)
lines = []
# Lengths that matter to Tobler (1 m to 50 km), then regional and continental, at every latitude, both hemispheres,
# across the antimeridian and near the poles.
lengths = [1, 10, 100, 1000, 5000, 20000, 50000, 250000, 1000000, 5000000]
for lat in [-89.5, -60, -34, -10, 0, 10, 34, 52.4, 57.3, 60.4, 75, 89.5]:
    for s in lengths:
        for az in [0, 37, 90, 133, 180, 271]:
            lon = rnd.uniform(-180, 180) if rnd.random() < 0.8 else rnd.choice([179.9999, -179.9999])
            lon2, lat2, _ = g.fwd(lon, lat, az, s)
            az12, az21, dist = g.inv(lon, lat, lon2, lat2)
            lines.append({"a": [lon, lat], "b": [lon2, lat2], "m": dist, "azi1": az12})
rnd.shuffle(lines)
lines = lines[:300]
polys = []
def square(lon, lat, side):
    pts = [(lon, lat)]
    for az in [90, 0, 270]:
        lon2, lat2, _ = g.fwd(pts[-1][0], pts[-1][1], az, side)
        pts.append((lon2, lat2))
    return pts
for lat in [-60, -34, 0, 34, 52.4, 57.3, 60.4]:
    for side in [100, 632.5, 1000, 3000, 10000]:
        lon = rnd.uniform(-170, 170)
        outer = square(lon, lat, side)
        hole = square(*g.fwd(lon, lat, 45, side * 0.3)[:2], side * 0.2)
        a_outer, _ = g.polygon_area_perimeter([p[0] for p in outer], [p[1] for p in outer])
        a_hole, _ = g.polygon_area_perimeter([p[0] for p in hole], [p[1] for p in hole])
        polys.append({"outer": [list(p) for p in outer] + [list(outer[0])],
                      "hole": [list(p) for p in hole] + [list(hole[0])],
                      "m2_outer": abs(a_outer), "m2_with_hole": abs(a_outer) - abs(a_hole)})
print(json.dumps({"made_with": f"pyproj {pyproj.__version__}, PROJ {pyproj.proj_version_str}, WGS84",
                  "lines": lines, "polygons": polys}, indent=0))
