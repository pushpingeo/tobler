// Part-file reads that arrive whole (24 Dec 2026; claude/loose-ends.md F137). Chrome's cache can answer a request for part of a
// big file with less than was asked: it has the first 1,280 bytes from an earlier, shorter request, returns those alone,
// and says in the header that all 3,200 are there. Seen on Tobler's OpenStreetMap files too big for Cloudflare to hold
// (minor roads, buildings), whenever a second read of the same ground ran past the first. The reader then fails, or worse
// could stop early. So: count the bytes, and where they're short, ask again past the cache.
//
// For now only the figure's worker and its timing page use it; the checks' own reads would too, on Rob's yes.
export function wholeRanges(fetchFn) {
  return async (url, init) => {
    const r = await fetchFn(url, init), said = r.status === 206 && /^bytes (\d+)-(\d+)\//.exec(r.headers.get("content-range") || "");
    if (!said) return r;
    const want = said[2] - said[1] + 1, whole = (b, from) => new Response(b, { status: 206, headers: from.headers });
    const got = await r.arrayBuffer();
    if (got.byteLength === want) return whole(got, r);
    const again = await fetchFn(url, { ...init, cache: "no-store" }), b = await again.arrayBuffer();
    if (again.status !== 206 || b.byteLength !== want) throw new Error("a part of the file kept arriving cut short");
    return whole(b, again);
  };
}
