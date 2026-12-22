"""Opens a data pack's QGIS project in QGIS itself and lists what the Layers panel would show (22 Dec 2026).

Why: a project can be well-formed, and every layer in it valid, while the panel's entries point at nothing. Until
22 Dec the site and every live service were like that (QGIS drops a layer id of ten characters or fewer).
  apt-get install -y --no-install-recommends python3-qgis qgis-providers python3-pyqt5.sip
  /usr/bin/python3.12 -I scripts/qgis-pack-check.py <the unzipped pack's .qgs> [picture.png]
Fails if a panel entry has no layer behind it, or if anything held in the pack (GeoPackage, maps) doesn't open. A live
service that doesn't open is listed, not failed: it may be down, or out of reach from here. The picture is the project
as it opens. A service's own error isn't read: asking an invalid layer for it crashes QGIS 3.34's Python.
"""
import os, sys
from urllib.parse import urlparse
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from qgis.core import QgsApplication, QgsCoordinateTransform, QgsMapRendererParallelJob, QgsMapSettings, QgsNetworkAccessManager, QgsProject
from qgis.PyQt.QtCore import QSize
from qgis.PyQt.QtGui import QColor
from qgis.PyQt.QtNetwork import QNetworkProxy, QSslCertificate, QSslConfiguration

QgsApplication.setPrefixPath("/usr", True)
app = QgsApplication([], False)
app.initQgis()
# A chat's workspace reaches the internet through a proxy with its own certificate.
if os.environ.get("HTTPS_PROXY"):
    u = urlparse(os.environ["HTTPS_PROXY"])
    QgsNetworkAccessManager.instance().setFallbackProxyAndExcludes(QNetworkProxy(QNetworkProxy.HttpProxy, u.hostname, u.port), [], [])
    ca = os.path.expanduser("~/.ccr/ca-bundle.crt")
    if os.path.exists(ca):
        c = QSslConfiguration.defaultConfiguration()
        c.setCaCertificates(QSslCertificate.fromPath(ca))
        QSslConfiguration.setDefaultConfiguration(c)

p = QgsProject.instance()
if not p.read(sys.argv[1]):
    print("FAIL the project didn't open", flush=True)
    os._exit(1)
print(f"project CRS {p.crs().authid()}", flush=True)
empty = local = down = 0
on = []
for n in p.layerTreeRoot().findLayers():
    l = n.layer()
    here = bool(l) and l.providerType() in ("ogr", "gdal")
    ok = bool(l) and l.isValid()
    empty += not l
    local += bool(l) and here and not ok
    down += bool(l) and not here and not ok
    if ok and n.isVisible(): on.append(l)
    print("OK  " if ok else "NONE" if not l else "BAD ", "on " if n.isVisible() else "off", n.parent().name(), "|", n.name()[:80], "|", l.crs().authid() if l else "no layer behind this entry", flush=True)
if len(sys.argv) > 2 and on:
    s = QgsMapSettings()
    s.setLayers(on); s.setDestinationCrs(p.crs()); s.setTransformContext(p.transformContext()); s.setOutputSize(QSize(1100, 800)); s.setBackgroundColor(QColor("white"))
    e = QgsCoordinateTransform(on[0].crs(), p.crs(), p).transformBoundingBox(on[0].extent()); e.scale(3); s.setExtent(e)
    j = QgsMapRendererParallelJob(s); j.start(); j.waitForFinished(); j.renderedImage().save(sys.argv[2])
print(f"{'FAILED' if empty or local else 'passed'}: {empty} entries with no layer, {local} of the pack's own layers not opening, {down} live services not opening", flush=True)
os._exit(1 if empty or local else 0)
