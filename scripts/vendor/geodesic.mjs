// GeographicLib's geodesics (Charles Karney, MIT), bundled into js/vendor/geodesic.js by scripts/build-vendor.mjs.
// The one measurer's engine (js/measure.js, 12 Dec 2026): distances, bearings and areas on the WGS 84 ellipsoid.
import geodesic from "geographiclib-geodesic";
export const { Geodesic, PolygonArea, Constants } = geodesic;
