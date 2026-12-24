// Part-file reads that arrive whole, and only the part (24 Dec 2026; claude/loose-ends.md F137, F138). Two ways a request
// for part of a big file has come back wrong:
// - Short (F137). Chrome's cache has the first 1,280 bytes from an earlier, shorter request, returns those alone, and says
//   in the header that all 3,200 are there. Seen on Tobler's OpenStreetMap files too big for Cloudflare to hold (minor
//   roads, buildings), whenever a second read of the same ground ran past the first. So: count the bytes.
// - The whole file (F138). A door in front of the files answered 200 with all 1.4 GB for the first 13 KB. So: a 200 to a
//   request that named a Range is never read; its body is cancelled.
// Either way the part is asked for once more, past the cache, and a second wrong answer is an error, never a short or a
// long read. Every read of the OpenStreetMap copy goes through this (the FlatGeobuf bundle's fetch, scripts/vendor/flatgeobuf.mjs).
const rangeOf = (init) => { const h = init?.headers; return h ? (typeof h.get === "function" ? h.get("range") : Object.entries(h).find(([k]) => k.toLowerCase() === "range")?.[1]) || null : null; };
export function wholeRanges(fetchFn) {
  return async (url, init) => {
    const asked = rangeOf(init);
    const take = async (r) => { // → a whole 206, or null where the answer isn't the part that was asked for
      if (asked && r.status === 200) { await r.body?.cancel().catch(() => {}); return null; }
      const said = r.status === 206 && /^bytes (\d+)-(\d+)\//.exec(r.headers.get("content-range") || "");
      if (!said) return r;
      const b = await r.arrayBuffer();
      return b.byteLength === said[2] - said[1] + 1 ? new Response(b, { status: 206, headers: r.headers }) : null;
    };
    const first = await fetchFn(url, init), ok = await take(first);
    if (ok) return ok;
    const again = await take(await fetchFn(url, { ...init, cache: "no-store" }));
    if (!again) throw new Error(first.status === 200 ? "the whole file kept arriving where a part was asked for" : "a part of the file kept arriving cut short");
    return again;
  };
}
