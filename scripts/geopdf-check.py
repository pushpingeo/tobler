"""Reads Tobler's georeferenced PDFs back with GDAL and checks them against pyproj (V2, 22 Dec 2026).

An independent check, as for the geodesy readers (claude/lessons.md): Tobler writes each sheet's corner points with
its own code (proj4, js/presentation.js ownGeographic); here GDAL reads the page and pyproj works the same corners out
separately. Needs gdal-bin (with the PDF driver), pyproj, Pillow and node.
  python3 scripts/geopdf-check.py [out dir]
Checks, per sheet and per page of the series:
  1. GDAL finds a CRS and it is the sheet's EPSG code.
  2. pyproj takes the PDF's corner points (latitude, longitude on the grid's own datum) to the grid: they must be the
     frame's ground corners (1 mm).
  3. GDAL's georeferencing puts the frame's four corners on the page at those ground corners (half a pixel's ground
     size: GDAL rounds the page to whole pixels).
  4. GDAL's neatline is the frame's ground rectangle (1 cm).
  5. The trap: the same corner points read as WGS 84 would land somewhere else where the datums differ (reported).
"""
import json, os, re, subprocess, sys
from PIL import Image, ImageDraw
from pyproj import CRS, Transformer

out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/geopdf"
here = os.path.dirname(os.path.abspath(__file__))
os.makedirs(out, exist_ok=True)
im = Image.new("RGB", (3307, 2339), "white")
ImageDraw.Draw(im).rectangle([40, 40, 3266, 2298], outline=(21, 48, 60), width=6)
im.save(os.path.join(out, "page.jpg"), quality=85)
subprocess.run(["node", os.path.join(here, "geopdf-make.mjs"), f"--jpeg={os.path.join(out, 'page.jpg')}", f"--out={out}"], check=True)
cases = json.load(open(os.path.join(out, "cases.json")))

fails = []
def check(ok, what):
    print(("PASS " if ok else "FAIL ") + what)
    if not ok: fails.append(what)

def info(path):
    return json.loads(subprocess.run(["gdalinfo", "-json", path], check=True, capture_output=True, text=True).stdout)

def one(c, j, label):
    geo, g = c["geo"], c["ground"]
    corners = [(g["e0"], g["n0"]), (g["e0"], g["n1"]), (g["e1"], g["n1"]), (g["e1"], g["n0"])]
    wkt = (j.get("coordinateSystem") or {}).get("wkt", "")
    code = CRS.from_wkt(wkt).to_epsg() if wkt else None
    check(code == c["code"], f"{label}: GDAL reads the CRS as EPSG:{code} (the sheet's is EPSG:{c['code']})")
    # 2. pyproj, separately: the stated corner points to the grid.
    own = CRS.from_epsg(c["code"]).geodetic_crs
    t = Transformer.from_crs(own, CRS.from_epsg(c["code"]), always_xy=True)
    worst = 0.0
    for k, (e, n) in enumerate(corners):
        lat, lon = geo["gpts"][2 * k], geo["gpts"][2 * k + 1]
        x, y = t.transform(lon, lat)
        worst = max(worst, abs(x - e), abs(y - n))
    check(worst < 0.001, f"{label}: pyproj takes the PDF's corner points (on {own.name}) to the frame's ground corners, worst {worst * 1000:.3f} mm")
    # 3. GDAL's own georeferencing of the page.
    gt, (w, h) = j["geoTransform"], j["size"]
    pw, ph = geo["page_pt"]
    x0, y0, x1, y1 = geo["bbox"]
    px = [(x0 / pw * w, (1 - y0 / ph) * h), (x0 / pw * w, (1 - y1 / ph) * h), (x1 / pw * w, (1 - y1 / ph) * h), (x1 / pw * w, (1 - y0 / ph) * h)]
    tol = max(abs(gt[1]), abs(gt[5])) / 2
    worst = 0.0
    for (col, row), (e, n) in zip(px, corners):
        worst = max(worst, abs(gt[0] + col * gt[1] + row * gt[2] - e), abs(gt[3] + col * gt[4] + row * gt[5] - n))
    check(worst < tol, f"{label}: GDAL puts the frame's corners on the page at their ground positions, worst {worst:.3f} m (a pixel is {abs(gt[1]):.2f} m; the page is rounded to {w} x {h} pixels)")
    # 4. The neatline.
    neat = (j.get("metadata") or {}).get("", {}).get("NEATLINE", "")
    nums = [float(v) for v in re.findall(r"-?\d+\.?\d*(?:[eE][-+]?\d+)?", neat)]
    xs, ys = nums[0::2], nums[1::2]
    ok = bool(nums) and abs(min(xs) - g["e0"]) < 0.01 and abs(max(xs) - g["e1"]) < 0.01 and abs(min(ys) - g["n0"]) < 0.01 and abs(max(ys) - g["n1"]) < 0.01
    check(ok, f"{label}: GDAL's neatline is the map frame's ground rectangle (1 cm)")
    # 5. What the trap would cost here: the same numbers taken as WGS 84.
    wgs = Transformer.from_crs(CRS.from_epsg(4326), CRS.from_epsg(c["code"]), always_xy=True)
    x, y = wgs.transform(geo["gpts"][1], geo["gpts"][0])
    print(f"     ({label}: the same corner points read as WGS 84 would be {((x - corners[0][0]) ** 2 + (y - corners[0][1]) ** 2) ** 0.5:.1f} m out, by pyproj's default operation)")

for c in cases:
    one(c, info(os.path.join(out, c["file"])), f"{c['file']} ({c['where']}, 1:{c['scale']})")
series = info(os.path.join(out, "series.pdf"))
subs = [v for k, v in sorted((series.get("metadata") or {}).get("SUBDATASETS", {}).items()) if k.endswith("_NAME")]
check(len(subs) == len(cases), f"series.pdf: GDAL lists {len(subs)} pages for {len(cases)} sheets")
for c, s in zip(cases, subs):
    one(c, info(s), f"series page {s.split(':')[1]} ({c['where']})")
print(f"\n{'FAILED: ' + str(len(fails)) if fails else 'all passed'}")
sys.exit(1 if fails else 0)
