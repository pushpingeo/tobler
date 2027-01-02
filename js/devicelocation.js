// Where the phone says it is, and what a site made from that carries (Rob, 2 Jan 2027, U29). Measuring and words only:
// the button, the card and the map are js/ws/locate.js.
//
// A phone gives WGS 84 and its own accuracy: the radius it's 95% sure of (the W3C Geolocation standard). The first
// answer is often a rough one from masts or wifi, with better ones seconds behind it, so this watches for a short while
// and keeps the best, rather than taking the first.
export const GOOD_M = 20;       // good enough to stop waiting
export const ASK_ABOVE_M = 100; // rougher than this is shown and asked about before a site is made (Rob, by card)

// Resolves { lon, lat, accuracy_m, at }. Rejects with reason: "denied", "unavailable" or "timeout".
export function bestFix({ geo, goodM = GOOD_M, settleMs = 8000, timeoutMs = 20000 }) {
  return new Promise((resolve, reject) => {
    let best = null, watch = null, settle = null, over = false;
    const end = (why) => {
      if (over) return;
      over = true;
      clearTimeout(settle);
      if (watch != null) geo.clearWatch(watch);
      if (best) resolve(best); else reject(Object.assign(new Error(why), { reason: why }));
    };
    watch = geo.watchPosition((p) => {
      const { longitude: lon, latitude: lat, accuracy } = p?.coords || {};
      if (over || ![lon, lat, accuracy].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || accuracy < 0) return;
      if (!best || accuracy < best.accuracy_m) best = { lon, lat, accuracy_m: Math.max(1, Math.ceil(accuracy)), at: new Date(p.timestamp || Date.now()).toISOString() };
      if (best.accuracy_m <= goodM) return end();
      // The clock starts at the first answer, so time spent reading the browser's own question doesn't count.
      settle ??= setTimeout(end, settleMs);
    }, (e) => end({ 1: "denied", 3: "timeout" }[e?.code] || "unavailable"),
    { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs });
    if (over && watch != null) geo.clearWatch(watch); // answered before the watch had its number
  });
}

/** What the site records: how it was made, and how well its position is known (read by js/relation.js siteAccuracy). */
export const deviceOrigin = (fix) => ({ method: "device", at: new Date().toISOString(), crs: { name: "WGS 84", how: "WGS 84, as the phone gave it" },
  device: { accuracy_m: fix.accuracy_m, fixed_at: fix.at } });

/** A site made from someone's own location, or built on one: session logs never say where it is. */
export const fromDevice = (origin) => !!origin?.device;

export const deviceOriginText = (origin) => `a phone's location, good to about ${origin.device.accuracy_m} m by the phone's own estimate`;
