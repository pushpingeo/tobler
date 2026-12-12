# Independent answers for test/ntv2.test.mjs: OS's 40 OSTN15 NTv2 test points (OSGB36 E, N) through PROJ's own NTv2
# code (hgridshift) and PROJ's conversion of the same OS file (uk_os_OSTN15_NTv2_OSGBtoETRS.tif, cdn.proj.org).
# Run once, offline from the repo:  pip install pyproj;  python3 scripts/ostn15-proj-fixtures.py <folder holding the .tif>
import sys
from pyproj import datadir, Transformer, __version__, proj_version_str
datadir.append_data_dir(sys.argv[1])
t = Transformer.from_pipeline("+proj=pipeline +step +inv +proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 "
  "+y_0=-100000 +ellps=airy +step +proj=hgridshift +grids=uk_os_OSTN15_NTv2_OSGBtoETRS.tif "
  "+step +proj=unitconvert +xy_in=rad +xy_out=deg +step +proj=axisswap +order=2,1")
rows = [l.split(",") for l in open("test/fixtures/ostn15/OSTN15_TestInput_OSGBtoETRS.txt").read().strip().splitlines()[1:]]
with open("test/fixtures/ostn15/proj-hgridshift.csv", "w") as f:
  f.write(f"PointID,ETRSLat,ETRSLong  # pyproj {__version__}, PROJ {proj_version_str}, hgridshift with uk_os_OSTN15_NTv2_OSGBtoETRS.tif\n")
  for i, e, n in rows:
    lat, lon = t.transform(float(e), float(n))
    f.write(f"{i},{lat:.11f},{lon:.11f}\n")
