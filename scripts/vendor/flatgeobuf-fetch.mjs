// The FlatGeobuf library's `fetch` (injected by scripts/build-vendor.mjs): the caller's own fetch, looked up at each call
// so a test's or a worker's stand-in still applies, with every part-file answer checked (js/wholerange.js).
import { wholeRanges } from "../../js/wholerange.js";
export const fetch = wholeRanges((url, init) => globalThis.fetch(url, init));
