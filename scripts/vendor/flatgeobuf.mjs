// FlatGeobuf reader (GeoJSON features, spatial index over HTTP range requests) for js/osmsnapshot.js.
// Its part-file requests go through js/wholerange.js (F137, F138; scripts/vendor/flatgeobuf-fetch.mjs is injected as the
// library's `fetch` by scripts/build-vendor.mjs), so no check reads a part that arrived short or a whole file sent for a part.
export { deserialize } from "flatgeobuf/lib/mjs/geojson.js";
