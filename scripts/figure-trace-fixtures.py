"""Builds test/fixtures/figure-strokes.json: what OpenCV gives for small random yes/no pictures, which js/strokes.js is held to
pixel for pixel (test/figuretrace.test.mjs).   pip install numpy opencv-python-headless; python3 scripts/figure-trace-fixtures.py"""
import json, cv2, numpy as np
rng = np.random.default_rng(5); H, W = 40, 56; pack = lambda m: ["".join(map(str, r)) for r in m]
blob = (cv2.GaussianBlur(rng.random((H, W)).astype(np.float32), (0, 0), 1.6) > .5).astype(np.uint8); rings = np.zeros((H, W), np.uint8)
cv2.polylines(rings, [np.array([(5, 5), (40, 3), (50, 30), (12, 34)], np.int32)], True, 1, 3); cv2.circle(rings, (26, 18), 6, 1, 1); cv2.line(rings, (0, 20), (9, 20), 1, 1)
el = lambda k: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)); out = {"made_by": "scripts/figure-trace-fixtures.py", "opencv": cv2.__version__, "w": W, "h": H, "pictures": []}
for m in (blob, rings):
    cs, hy = cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE); n, _, st, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    out["pictures"].append({"m": pack(m), "spread": {k: pack(cv2.dilate(m, el(k))) for k in (2, 3, 4, 7)}, "wear": {k: pack(cv2.erode(m, el(k))) for k in (2, 3, 4)}, "open4": pack(cv2.morphologyEx(m, cv2.MORPH_OPEN, el(4))), "close3": pack(cv2.morphologyEx(m, cv2.MORPH_CLOSE, el(3))),
        "distance": np.round(cv2.distanceTransform(m, cv2.DIST_L2, 5), 3).tolist(), "parts": sorted(st[1:].tolist()), "outlines": sorted([[bool(h[3] >= 0), c[:, 0].tolist()] for c, h in zip(cs, hy[0])])})
cols = rng.integers(0, 256, (400, 3)); out["lab"] = [[c.tolist(), cv2.cvtColor(np.uint8([[c[::-1]]]), cv2.COLOR_BGR2LAB)[0, 0].tolist()] for c in cols]
json.dump(out, open("test/fixtures/figure-strokes.json", "w"), separators=(",", ":"))
