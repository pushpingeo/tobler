// The Turf functions the workspace uses, bundled into js/vendor/turf.js by scripts/build-vendor.mjs.
export { area, length, centroid, bbox, distance, booleanPointInPolygon, booleanIntersects, pointToLineDistance,
  transformRotate, transformScale, transformTranslate, point, polygon, lineString, featureCollection,
  bboxPolygon, circle, destination, rhumbBearing, rhumbDistance, nearestPointOnLine, convex, buffer,
  feature, flattenEach, polygonToLine, bearing, pointOnFeature, union, intersect, difference,
  along, coordAll, simplify, booleanValid } from "@turf/turf";
// A buffer in a plane, with no projection of its own (12 Dec 2026): js/measure.js projects to its ellipsoidal
// equidistant plane, buffers here in kilometres, and takes the result back to WGS 84. Same engine as Turf's buffer.
import jsts from "@turf/jsts";
export function planarBuffer(geometry, distance, steps = 8) {
  const { BufferOp, GeoJSONReader, GeoJSONWriter } = jsts;
  return new GeoJSONWriter().write(BufferOp.bufferOp(new GeoJSONReader().read(geometry), distance, steps));
}
