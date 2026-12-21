# The atlas finds; Tobler keeps: how invariant 15 is built

*Moved out of `CLAUDE.md` on 21 Dec 2026 (the docs diet, H24), text unchanged unless marked. `CLAUDE.md` keeps the rule; this file keeps how it's built and run. When the build changes, change it here.*

The rule itself is invariant 15 in `CLAUDE.md`. Designs for each phase are listed in `claude/docs-index.md`. The entry as it stood on 21 Dec:

15. **The atlas finds; Tobler keeps** (Rob, 15 Dec, R30; *built and tested, 16 Dec*: `invariants.test.mjs` I16 (no
   `get_dataset` for a kept layer; with `readers.json` and `pins.json` as they stand, no kept layer routed through the
   atlas), `test/readroute.test.mjs` phase 4 (a whole run with the atlas refusing all but finding), and the gate's
   `--atlas=off` (`scripts/replay-gate.mjs`, `scripts/atlas-log.mjs`): the atlas answers `find_datasets`,
   `lookup_layer` and `get_dataset` and refuses the rest, and any refusal fails the gate; first run
   `phase4-atlas-off-2026-12-16`, no refusals, no regressions). **How it works:** runs read kept records
   (`catalogue/kept.json`, `js/kept.js`); publishers' layers through Tobler's own reader (`js/publisherread.js`,
   `catalogue/readers.json` default `publisher`, **fallback `none`**: a publisher that fails is asked again close in,
   then reads "not checked" with its reason; Rob, 16 Dec 22:27); the atlas's hosted copies and OpenStreetMap from pinned
   snapshots and releases (`catalogue/pins.json`, hash-checked; a pin on the atlas's bucket counts as Tobler's, Rob
   22:27); the voice from Tobler's own bucket. A layer being found (an offer's look, a bring-in, place-finding, the
   analyst's `find_data`) is looked up once with `get_dataset` ("Tobler can still use the atlas for lookup", Rob 22:27)
   and read by Tobler, never through `fetch_features` (`routeFor` in `js/nativefeatures.js`); the atlas's own copy with
   no pin is "not checked". `fetch_features` survives only as the shadows' atlas mode (`readerMode: "atlas"`), never in
   runs. The Worker's `/atlas` route passes on finding only (`find_datasets`, `get_dataset`) since 21 Dec, and tells a
   page old enough to ask for `fetch_features` to reload; that's on the preview's API, and reaches asktobler.com's with
   the next release (until then v3's API still passes `fetch_features` on, which no v3 page asks for). **Still open:** in a browser, publishers that send no CORS header (Derby, three EEA layers) read
   "not checked"; native coordinates for the projected hosted copies wait on an atlas ask (item 5).
   The rest of this entry is the rule as agreed: The atlas is how Tobler
   finds data, and Tobler needs it for nothing else. When a layer is chosen (bound in `catalogue/config/`, or offered
   and brought in), Tobler records what it needs to read that layer again without the atlas: the publisher's service
   address and layer, title, publisher, licence and attribution, stored coordinate system, fields, and the date all
   this was taken. Runs, re-runs, share links and data packs read the layer from the publisher using that record; the
   atlas id is kept as a pointer back to the catalogue, not as the way in. If the atlas is down, or has changed or
   dropped a record, runs still work and give the same answers; only finding new data stops. Refreshing a record from
   the atlas is a deliberate, logged step, never a side effect of a run. **Phases** (each gated so no answer changes;
   loose-ends R30): (1) keep the record, no `get_dataset` in a run (the atlas robustness plan's phase 2); (2) Tobler's
   own reader for ArcGIS REST, OGC API Features and WFS, in the page, shadowed against the atlas route before the
   switch, plus readers for the few layers only the atlas reads today (surface water, DEMs); (3) own or pin the hosted
   copies (OpenStreetMap, the hosted layers, the voice); (4) the gate with the atlas off except search, then *tested*.
   The proxy probe (15 Dec, `eval/direct-probe/`) found 197 of 207 bound layers readable straight from a browser, so
   no default proxy: "a proxy is a door" stands. New code doesn't add atlas calls to a run.
