"""Builds test/fixtures/figure-opencv.json: what OpenCV and PROJ (with OS's own OSTN15 grid) give for a few small inputs,
which js/pixels.js and js/figureplace.js are held to (test/figurefit.test.mjs).
  pip install numpy opencv-python-headless pyproj; python3 scripts/figure-fixtures.py <folder with OSTN15's PROJ .tif>"""
import json, sys
import numpy as np, cv2, pyproj
from pyproj import Transformer
pyproj.datadir.append_data_dir(sys.argv[1])
a = np.random.default_rng(3).integers(0, 255, (9, 12)).astype(np.float32)
r = lambda v, n=4: np.round(v, n).tolist()
t = Transformer.from_crs("EPSG:27700", "EPSG:4326", always_xy=True)
lab = lambda c: cv2.cvtColor(np.uint8([[c[::-1]]]), cv2.COLOR_BGR2LAB)[0, 0].tolist()
out = {"made_by": "scripts/figure-fixtures.py", "opencv": cv2.__version__, "src": a.astype(int).tolist(), "gauss13": r(cv2.GaussianBlur(a, (0, 0), 1.3)[[0, 4, 8]]), "box5": r(cv2.blur(a, (5, 5))[[0, 8]]),
       "lab": [[c, lab(c)] for c in ((255, 0, 0), (0, 119, 190), (250, 250, 240), (10, 20, 30))],
       "osgb": [[round(v, 10) for v in t.transform(*p)] for p in ((300000, 677000), (305000, 672000))]}
json.dump(out, open("test/fixtures/figure-opencv.json", "w"))
