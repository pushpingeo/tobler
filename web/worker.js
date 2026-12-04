// tobler-web: serves Tobler's site from Cloudflare (B2, 5 Dec 2026).
//
// Almost every request is a static file, answered by Cloudflare's asset server before this code runs (free, not
// counted as a Worker request). Only /hosted/* comes here: a same-origin path to the atlas's hosted files on
// data.asktobler.com (the OpenStreetMap copy and the voice model). Same origin means no CORS rule to keep in step, and
// it opens on networks that block the newly registered data.asktobler.com (fault 19), since the fetch happens inside
// Cloudflare. A proxy is a door (lesson 12): GET and HEAD only, two folders only, no cookies or tokens passed on.

const UPSTREAM = "https://data.asktobler.com/";
const FOLDERS = /^(osm|voice)\/[A-Za-z0-9._\-/]+$/;
const PASS_IN = ["range", "if-none-match", "if-modified-since", "if-range"];
const PASS_OUT = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified", "cache-control"];

export async function hosted(request, fetchFn = fetch) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const url = new URL(request.url);
  const path = url.pathname.slice("/hosted/".length);
  if (!FOLDERS.test(path) || path.split("/").some((p) => p === "." || p === "..")) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  for (const k of PASS_IN) { const v = request.headers.get(k); if (v) headers.set(k, v); }
  let res;
  try {
    res = await fetchFn(UPSTREAM + path + url.search, { method: request.method, headers });
  } catch {
    return new Response("The hosted copy didn't answer", { status: 502 });
  }
  const out = new Headers();
  for (const k of PASS_OUT) { const v = res.headers.get(k); if (v) out.set(k, v); }
  // The report and briefing pages are cross-origin isolated (COEP require-corp); same-origin is all they need.
  out.set("cross-origin-resource-policy", "same-origin");
  out.set("x-robots-tag", "noindex, nofollow");
  return new Response(request.method === "HEAD" ? null : res.body, { status: res.status, headers: out });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/hosted/")) return hosted(request);
    return env.ASSETS.fetch(request);
  },
};
