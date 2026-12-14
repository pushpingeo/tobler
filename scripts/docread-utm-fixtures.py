# Reference points for test/docread.test.mjs (F91, 14 Dec 2026): PROJ's projection only, each on its own datum.
# pip install pyproj (3.8.0, PROJ 9.8.1 when made); python3 scripts/docread-utm-fixtures.py
from pyproj import Transformer
for src, dst, pts in [(32630, 4326, [(455000, 6450000), (456200, 6451300)]), (28355, 4283, [(450000, 6400000)]), (26911, 4269, [(700000, 3700000)])]:
    t = Transformer.from_crs(src, dst, always_xy=True)
    for x, y in pts:
        print(src, x, y, "%.10f %.10f" % t.transform(x, y))
