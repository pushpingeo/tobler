// The historic maps API (the lab's historical-maps-pollution, 9 Dec) from scripts, Actions and the MCP container (the
// page goes through the Worker's /historic-maps route instead). Needs HISTORICAL_MAPS_API_KEY in the environment. Same
// reply shape as the Worker: the API's answer (js/historicmaps.js).
const BASE = process.env.HISTORIC_MAPS_URL || "https://historical-maps-pollution.robdunfey.workers.dev";
export async function historicMapsCall({ bbox }) {
  const key = process.env.HISTORICAL_MAPS_API_KEY;
  if (!key) throw new Error("HISTORICAL_MAPS_API_KEY isn't set");
  const area = bbox.map((v) => Math.round(v * 1e5) / 1e5).join(",");
  const r = await fetch(`${BASE.replace(/\/$/, "")}/observations?bbox=${area}`, { headers: { "x-api-key": key, accept: "application/json" }, signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text); } catch { /* said below */ }
  if (!r.ok || !j || !Array.isArray(j.observations)) throw new Error(`The historic maps service answered ${r.status}${j?.message || j?.error ? `: ${String(j.message || j.error).replaceAll(key, "…").slice(0, 120)}` : ""}`);
  return j;
}
