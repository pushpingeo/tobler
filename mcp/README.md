# tobler-mcp

Tobler as a remote MCP server (B6, 5 Dec 2026): Claude Desktop, claude.ai or another MCP host can find a place, build a
site, plan and run Tobler's constraints screen, and read back the run and its briefing. Live at
`https://mcp.asktobler.com/mcp` (since 5 Dec; Rob's go) and `https://tobler-mcp.robdunfey.workers.dev/mcp`.

## How it fits together

```
MCP host ──POST /mcp──▶ tobler-mcp (Worker: keys, JSON-RPC)
                          ├─ Desk (Durable Object, one per key): one call at a time, daily counts,
                          │        places and candidates in R2 (tobler-runs, mcp/desk/<key hash>.json)
                          ├─ Ledger (Durable Object, one per day): spend and screens across all keys
                          └─ Box (container, standard-1): Node runs the page's own tools and sealed screen
                                   (mcp/engine.mjs, mcp/server.mjs), stopped after 10 idle minutes
Runs: tobler-runs mcp/<id>, opened by asktobler.com/report?run=<id> and /video?run=<id> (tobler-web reads web/ then mcp/)
```

- **Nothing new in method.** Place tools are `js/placetools.js`; the screen is `js/core.js` and `js/ntrrun.js`, as the
  replay gate runs it. Tool schemas are taken from the page's (`node mcp/build-tools.mjs` writes `tools.json`; root
  `npm test` fails if it's stale).
- **The host's model never sees geometry** (invariant 3): names, sizes, distances and at most a centre.
- **Runs are sealed.** One `screen_place` call is one whole run; `plan_screen` is the plan card, and its description
  tells the host to show it and ask first.
- **The model** is set in `js/config.js` (invariant 8); the container calls Anthropic with the repo's existing key.

## Tools

`find_place`, `make_place`, `site_from_file`, `list_places`, `find_features_near`, `measure`, `plan_screen`, `screen_place`, `get_run`,
`get_briefing`, `send_feedback`. Descriptions for the host's model are in `build-tools.mjs`; replies are written by
`replies.mjs`.

`site_from_file` (5 Dec, fault 53) takes the person's own boundary file as given (text for GeoJSON, KML and .prj;
base64 for a zip, KMZ or shapefile parts; 2 MB at most) and reads it with the page's reader (`js/fileimport.js`,
datum transformation from the EPSG registry). One polygon makes the site at once; several features, a transformation to
choose, or a point or line without a width keep the read file on the desk (`desk.file`) and ask, so the next call
answers without sending the file again. The file is dropped once a site is made from it. Invariant 7's MCP wording
(Rob, 5 Dec) is in `CLAUDE.md`.

`send_feedback` (5 Dec) takes what the person expected and what happened (in their words), optionally what they asked,
a run id and a kind. It never starts the container: `deskCall` writes one entry to tobler-api's `LogStore` (the
session logs, through the `LOGS` binding with `script_name = "tobler-api"`), so the weekly digest shows it beside the
page's thumbs and notes. 20 a day per key; kept 90 days; the deploy check's is marked `deploy-check` and skipped.

## The map view (MCP Apps; real build 6 Dec; `rob`'s key only until Rob's go)

`show_map` and `draw_site` name the page `ui://tobler/map-<hash>.html` (`mcp/app/map.html`, put together by
`mcp/apps.mjs` with MapLibre and `js/vendor/mcp-view.js` inlined: the official MCP Apps SDK and Terra Draw, one
classic script, built by `node scripts/build-vendor.mjs mcp-view`). The host shows it in a sandboxed frame. The page:

- shows a run's site and findings as Tobler's page draws them (ranging-pole site, topic colours, distance rings) or the
  desk's places;
- marks a site with Terra Draw (an area: freehand by one drag where touch comes first, corners with Finish area with a mouse; a rectangle; a point and buffer), adjustable before **Use as site**; an unnamed drawing is named after where the map opened;
- takes a boundary file dropped on it (or chosen) and sends it to `site_from_file`, answering its questions (which
  features, which transformation, what width) in the page;
- copies, downloads (where the host offers it) or opens a picture of the view.

It calls the app-only tools `map_layers`, `save_drawn_site`, `store_picture` and `view_report` (once per map: what
the host allowed, into the session logs), which the host hides from the model, and `site_from_file`. The model is told
a new site's name, size and where it is (`ui/update-model-context`), never its corners.

**Offered, never forced:** the map's tools, resource and instructions go only to a host whose `initialize` declared
the `io.modelcontextprotocol/ui` extension. The server is stateless, so that answer rides in the session id it gives
(`ui1-…` / `ui0-…`), which clients send back; a client that keeps no session is offered the map (its replies never
claim the map is showing). `screen_place`'s reply then offers a map rather than pushing one. `MAP_KEYS` / `MAP_FOR_ALL`
in `mcp/apps.mjs` say who gets it at all: every key since Rob's go (6 Dec), except Tobler's own check keys
(`MAP_OFF_KEYS`), so the deploy check and the grounding check read what they read before.

**ChatGPT:** the resource carries only the standard's `ui` fields (no `ui.domain`, whose format is each host's own, and no `openai/*` fields, with which ChatGPT stopped showing the page; 6 Dec); any older version of the page's address is answered with today's page, for hosts that keep a snapshot of the tool list; ChatGPT reads
the MCP Apps standard, so there's no second page.

Pictures are served at `/img/<id>.png` from `tobler-runs` (`mcp/img/`). Stand-in host check: `node
scripts/browser-mcp-map.mjs` (needs `worker/private`): the SDK's own `AppBridge` as the host, Tobler's real engine
behind it. Decisions entries: 5 Dec ~21:45 (spike), 6 Dec (real build).

## Keys and limits

- A key goes in `Authorization: Bearer <key>` or `x-api-key`, or in the address: `/k/<key>/mcp` for hosts that can't
  send a header (claude.ai's request headers are in beta).
- Keys are stored only as SHA-256. **Since 17 Dec (accounts step 4) D1's `keys` table is read first**, then
  `keys.json` (for one release; `whichKey` in `desk.mjs`). A key in D1 acts as its account and counts against the
  account's daily allowance (`users.screens_per_day`, `calls_per_day`), so two keys on one account share one count
  (the day's `Ledger`, `bump`). Make one: `node mcp/new-key.mjs <id> --d1` prints the key once and its hash; add the hash
  with `accounts-setup.yml` part `key-add` (label, key_hash, owner_user). Turn one off with part `key-revoke`: at once,
  no deploy. The file's keys were copied in by part `keys-import`; the old way (`node mcp/new-key.mjs <id>`, push,
  `"revoked": true`) still works for a key not in D1 until the file is retired. If D1 can't be read, the file answers.
- Per key per day: `screens_per_day` (10) and `calls_per_day` (500). Across all keys per day: `SPEND_CAP_USD` (6, about
  £5) and `SCREENS_CAP` (80; 60 until 6 Dec), in `wrangler.toml`. A refused or failed screen isn't counted.
- The deploy check's key is `sha256("tobler-mcp-check:" + ATLAS_MCP_KEY)`, so it needs no secret of its own; 3 screens a day.

## Connecting Claude (claude.ai, Desktop, the mobile apps)

The page for testers is `help/mcp.html` (asktobler.com/help/mcp). In short, as support.claude.com had it on 5 Dec 2026:
Customize → Connectors → + Add → Add custom connector; URL `https://mcp.asktobler.com/mcp`; Sign-in method "API key",
Send as "Authorization: Bearer"; Add, then Connect; switch it on per chat under + → Connectors. On Team and Enterprise
plans only an owner can add it, and a key added there is shared by the whole organisation, so testers use a personal
account. `https://mcp.asktobler.com/k/<your key>/mcp` works for hosts that can't send a header, but puts the key in
Cloudflare's request logs. No OAuth yet (B7).

## Tests

- `cd mcp && npm test`: the tool list is current, the desk rules with fakes, and the engine offline (needs the private
  skills at `worker/private`).
- `node mcp/client-check.mjs`: a scripted MCP client against a server (`MCP_URL`, `MCP_KEY`, `SCREEN=yes` for a real
  screen). Locally: put a real copy of `tobler-skills` at `worker/private` (Docker can't follow the symlink), write
  `ATLAS_MCP_KEY=local-test-only` in `mcp/.dev.vars`, `cd mcp && npx wrangler dev --port 8788` (needs Docker), and use
  the deploy check's key worked out from it. This workspace can't reach Anthropic, so a local screen fails at the model.
  First it waits (up to `ENGINE_WAIT_S`, 480 s) on `GET /engine` until the Worker and the engine report the same
  version, and `EXPECT_VERSION` when set (the workflow takes it from `wrangler deploy`). `/engine` answers only
  Tobler's check keys, since it starts a container.
- `mcp-deploy.yml` deploys on any change to the core or `mcp/`, then runs the client against the live Worker; by hand
  with `screen=yes` it runs one real screen.
