// tobler-mcp (B6, 5 Dec 2026): Tobler as a remote MCP server, for Claude Desktop and other MCP hosts.
//
//   POST /mcp            MCP over Streamable HTTP (JSON replies, no event stream), key in Authorization: Bearer or x-api-key
//   POST /k/<key>/mcp    the same, key in the address, for hosts that can't send a header
//   GET  /               what this is
//
// Feedback (send_feedback, 5 Dec) and a line for every tool call (tool, inputs, outcome, time; never a file's
// contents) are written to tobler-api's LogStore through a binding to that Worker's class, so they join the session
// logs the weekly digest reads.
//
// Three Durable Objects:
//   Desk   one per key (named by the key's SHA-256): the key's places and candidates (in R2), and one
//          call at a time, so two calls can't overwrite each other's places. A key on an account keeps its places in
//          the account instead (tobler-places and D1, shared with the web app; mcp/accountdesk.mjs, 18 Dec)
//   Ledger one per day: spend and screens across every key (the circuit breaker), and each account's (or unattached
//          key's) daily counts, so keys on one account share one allowance
//   Box    the container that runs Tobler's tools in Node (mcp/server.mjs); started on demand, stopped when idle
// Runs are stored in the tobler-runs bucket under mcp/<id> (the same share code tobler-web stores under web/<id>), so
// asktobler.com/report?run=<id> opens them. Rules and replies: mcp/desk.mjs, mcp/replies.mjs.
import { DurableObject } from "cloudflare:workers";
import { rpc, keyFrom, whichKey, KeysUnreadable, allowanceOf, loggedDeskCall, SERVER, INSTRUCTIONS, MAP_INSTRUCTIONS } from "./desk.mjs";
import { checkCode, runIdOf } from "../js/storedruns.js";
import { accountDesk } from "./accountdesk.mjs";
import { fromD1 } from "../web/accounts/auth.mjs";
import { isTombstone } from "../web/accounts/erase.mjs";
import TOOLS from "./tools.json";
// The map view (MCP Apps): its page, MapLibre and the view's libraries (the MCP Apps SDK and Terra Draw), as text
// (wrangler.toml's rules), put together once.
import { uiOffered, mapAllowed, uiFromCapabilities, uiFromSession, sessionIdFor, mapHtml, mapUri, appSet } from "./apps.mjs";
import MAP_VIEW from "./app/map.html";
import MAPLIBRE_JS from "../js/vendor/maplibre-gl.js";
import MAPLIBRE_CSS from "../js/vendor/maplibre-gl.css";
import VIEW_JS from "../js/vendor/mcp-view.js";
let MAP_HTML = null, APPS = null;
const mapPage = () => (MAP_HTML ||= mapHtml(MAP_VIEW, { js: MAPLIBRE_JS, css: MAPLIBRE_CSS, viewJs: VIEW_JS }));
const apps = async () => (APPS ||= appSet(await mapUri(mapPage())));

// Keys are read from D1 (accounts step 4, 17 Dec; mcp/keys.json retired 21 Dec). ACCOUNTS is the D1 database
// tobler-web signs people in with; without it (a local check) only Tobler's own check keys work.
const d1 = (env) => env.ACCOUNTS ? {
  all: async (sql, ...p) => (await env.ACCOUNTS.prepare(sql).bind(...p).all()).results || [],
  run: async (sql, ...p) => (await env.ACCOUNTS.prepare(sql).bind(...p).run()).meta?.changes ?? 0,
} : null;
const findKey = (env, k) => whichKey(k, { checkSecret: env.ATLAS_MCP_KEY || "", db: d1(env) });
// D1 couldn't be read, so nobody can say whether the key is good: "try again", never "this key doesn't work".
const keysDown = (e) => { console.log(`keys: D1 not read: ${e.message}`); return json({ error: "Tobler can't check keys just now. Try again in a minute." }, 503, { "retry-after": "30" }); };

const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } });
const day = () => new Date().toISOString().slice(0, 10);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // A map picture the view stored: public by its unguessable id, kept 90 days by the bucket's rule.
    const img = url.pathname.match(/^\/img\/([A-Za-z0-9_-]{22})\.png$/);
    if (img && request.method === "GET") {
      const o = await env.RUNS.get(`mcp/img/${img[1]}.png`);
      return o ? new Response(o.body, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400", "x-robots-tag": "noindex" } }) : new Response("Not found (pictures are kept 90 days)", { status: 404 });
    }
    if (url.pathname === "/" && request.method === "GET") return json({ name: SERVER.title, mcp: "/mcp", auth: "a Tobler key: Authorization: Bearer <key>, x-api-key, or /k/<key>/mcp", about: "https://asktobler.com" });
    // Which engine answers (10 Dec): for Tobler's own check keys only, since it starts a container. The deploy check
    // waits here until the Worker and the engine it starts both report the version just deployed, so it can't pass
    // against the old ones (9 Dec) or time out on a cold start (228 s) before its first tool call.
    if (request.method === "GET" && url.pathname === "/engine") {
      const bearer = (request.headers.get("authorization") || "").match(/^Bearer\s+(\S+)$/i)?.[1];
      let key;
      try { key = await findKey(env, bearer); } catch (e) { if (e instanceof KeysUnreadable) return keysDown(e); throw e; }
      if (!["deploy-check", "grounding-check"].includes(key?.id)) return json({ error: "not found" }, 404);
      const worker = env.CF_VERSION_METADATA?.id || "";
      try {
        const h = await (await boxFor(env, key.hash).fetch("http://box/health")).json();
        return json({ worker, engine: h.version ?? "", model: h.model || "", same: !!worker && h.version === worker });
      } catch (e) { return json({ worker, engine: null, starting: true, error: e.message }, 503); }
    }
    const k = keyFrom(request);
    if (!k && url.pathname !== "/mcp" && !url.pathname.startsWith("/k/")) return json({ error: "not found" }, 404);
    let key;
    try { key = await findKey(env, k?.key); } catch (e) { if (e instanceof KeysUnreadable) return keysDown(e); throw e; }
    // A key that's unknown, turned off, or whose account was deleted (accounts step 7; its key rows go with it) is
    // refused the same way.
    if (!key) return json({ error: k?.key ? "This Tobler key doesn't work: it isn't known, has been turned off, or its account was deleted. Ask Rob for a new one." : "A Tobler key is needed. Ask Rob for one." }, 401, { "www-authenticate": "Bearer" });
    if (request.method === "GET") return new Response("Server-sent events are not used by this server.", { status: 405 });
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    let body;
    try { body = await request.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
    const desk = env.DESK.getByName(key.hash);
    // Offered, never forced (6 Dec): the map's tools only for a host that said it can show them. What it said in its
    // initialize comes back in the session id it was given (mcp/apps.mjs).
    const msgs = Array.isArray(body) ? body : [body];
    const init = msgs.find((m) => m?.method === "initialize");
    const sessionUi = init ? uiFromCapabilities(init.params?.capabilities) : uiFromSession(request.headers.get("mcp-session-id"));
    const maps = uiOffered(key.id, sessionUi);
    // Listed only where offered; served (the page, its app-only tools) to any connection of a map key, since a host may
    // fetch the page or relay its calls on a connection of its own.
    const served = mapAllowed(key.id);
    const callTool = (name, args) => desk.tool(name, args, key, url.origin, maps);
    const A = served ? await apps() : null;
    const tools = maps ? [...TOOLS.tools, ...A.tools] : TOOLS.tools;
    const callable = served ? [...TOOLS.tools, ...A.tools] : TOOLS.tools;
    const one = (m) => rpc(m, { tools, callable, callTool, instructions: maps ? `${INSTRUCTIONS}\n${MAP_INSTRUCTIONS}` : INSTRUCTIONS,
      ...(served ? { resources: A.resources, readResource: (uri) => A.read(uri, mapPage()) } : {}) });
    const out = Array.isArray(body) ? (await Promise.all(body.map(one))).filter(Boolean) : await one(body);
    const session = init ? { "mcp-session-id": sessionIdFor(sessionUi) } : {};
    if (out && (!Array.isArray(out) || out.length)) return json(out, 200, session);
    return new Response(null, { status: 202, headers: session });
  },
};

// One key's desk. Calls are taken one at a time (a promise chain), so places and counts can't race.
export class Desk extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.queue = Promise.resolve(); }
  tool(name, args, key, mcpBase = "https://mcp.asktobler.com", mapOffered = false) {
    const run = this.queue.then(() => this.#call(name, args, key, mcpBase, mapOffered));
    this.queue = run.catch(() => {});
    return run;
  }
  async #call(name, args, key, mcpBase, mapOffered) {
    const env = this.env, deskKey = `mcp/desk/${key.hash}.json`;
    const ledger = env.LEDGER.getByName(day());
    // A key on an account puts the account's id on each log entry, and the day goes in D1's log_days, so deleting the
    // account can find and delete its entries (invariant 7).
    const db = d1(env);
    const toLogs = env.LOGS ? async (entry) => {
      // In the body too, as tobler-api's storeLog does: the LogStore class is the release's, and older code keeps only it.
      const e = key.account ? { ...entry, account: key.account, body: JSON.stringify({ ...JSON.parse(entry.body), account: key.account }) } : entry;
      if (key.account && db) await db.run("INSERT OR IGNORE INTO log_days (user_id, day) VALUES (?, ?)", key.account, e.at.slice(0, 10));
      return env.LOGS.get(env.LOGS.idFromName(`logs:${e.at.slice(0, 10)}`)).add(e, +env.LOG_RETENTION_DAYS || 90);
    } : null;
    // A link a key on an account makes is noted against the account (accounts step 7, 18 Dec), so deleting the account
    // removes it. A failure here never stops the link.
    // With the site it was made for (20 Dec): deleting the site deletes the link (web/accounts/erase.mjs); a link noted
    // before then gets it when it's made again.
    const noteLink = async (object, placeId = null) => {
      if (!key.account || !db) return;
      try { await db.run(`INSERT INTO share_links (object, user_id, made_at, place_id) VALUES (?, ?, ?, ?)
        ON CONFLICT (object, user_id) DO UPDATE SET place_id = COALESCE(share_links.place_id, excluded.place_id)`, object, key.account, new Date().toISOString(), placeId); }
      catch (e) { console.log(`share link not noted: ${e.message}`); }
    };
    const oldDesk = {
      get: async () => { const o = await env.RUNS.get(deskKey); return o ? o.json() : null; },
      put: (d) => env.RUNS.put(deskKey, JSON.stringify(d), { httpMetadata: { contentType: "application/json" }, customMetadata: { key: key.id } }),
    };
    // A key on an account keeps its sites in the account, shared with the web app (accounts step 5, 18 Dec;
    // mcp/accountdesk.mjs). Other keys keep the desk as before: the newest 50 sites, 90 days, in tobler-runs.
    const desks = key.account && env.ACCOUNTS && env.PLACES
      ? accountDesk(key, { db: fromD1(env.ACCOUNTS), bucket: env.PLACES, oldDesk, log: (line) => {
        // The desk's one-time copy into the account: in the Worker's log and the session logs the digest reads.
        console.log(line);
        const at = new Date().toISOString();
        if (toLogs) this.ctx.waitUntil(toLogs({ at, visitor: `mcp:${key.id}`, session: `mcp-${key.id}-${at.slice(0, 10)}`, seq: Date.parse(at) % 1e9,
          page: "mcp", body: JSON.stringify({ at, mcp: { key: key.id, note: line } }) }).catch(() => {}));
      } })
      : { loadDesk: async () => (await oldDesk.get()) || { places: [] }, saveDesk: (d) => oldDesk.put(d) };
    return loggedDeskCall(name, args, key, {
      base: env.PUBLIC_BASE || "https://asktobler.com",
      capUsd: +env.SPEND_CAP_USD || 6, capScreens: +env.SCREENS_CAP || 80,
      loadDesk: desks.loadDesk,
      saveDesk: desks.saveDesk,
      engine: (tool, a, d, { code = null, checkOnly = false } = {}) => box(env, { tool, args: a, desk: d, code, ...(checkOnly ? { checkOnly } : {}) }, key.hash),
      // Counted against the account's allowance (or the key's own, for a key with no account) in the day's Ledger, so
      // two keys on one account share one count (Rob, 17 Dec ~15:29). Counts kept on this desk before 17 Dec are left.
      count: async (what, by) => {
        const n = await ledger.bump(`${allowanceOf(key)}:${what}`, by);
        if (by > 0 && what === "screens") await ledger.addScreen(1);
        if (by < 0 && what === "screens") await ledger.addScreen(-1);
        return n;
      },
      ledger: { spent: () => ledger.spent(), screens: () => ledger.screens(), add: (usd) => ledger.add(usd) },
      runs: {
        // A deleted site's screen isn't stored (a screen that finished after the delete): the caller gets no link.
        put: async (id, code, meta) => {
          if (meta?.place && db && (await isTombstone(db, meta.place))) throw new Error("the site was deleted");
          await env.RUNS.put(`mcp/${id}`, code, { httpMetadata: { contentType: "text/plain; charset=utf-8" }, customMetadata: meta });
          await noteLink(`mcp/${id}`, meta?.place || null);
        },
        get: async (id) => { const o = (await env.RUNS.get(`mcp/${id}`)) || (await env.RUNS.get(`web/${id}`)); return o ? (await o.text()).trim() : null; },
      },
      runIdOf, checkCode, mcpBase, mapOffered,
      pictures: { put: async (id, bytes, meta) => { await env.RUNS.put(`mcp/img/${id}.png`, bytes, { httpMetadata: { contentType: "image/png" }, customMetadata: meta }); await noteLink(`mcp/img/${id}.png`); } },
      // Feedback goes into tobler-api's session logs (its LogStore, one object per day), so the digest reads it.
      feedback: toLogs,
      // Every call, written after its reply is made (waitUntil), so a slow or failed write never holds the reply.
      log: toLogs ? (entry) => this.ctx.waitUntil(toLogs(entry).catch((e) => console.log(`log write failed: ${e.message}`))) : null,
    });
  }
}

// One day's spend and screens across every key.
export class Ledger extends DurableObject {
  async spent() { return (await this.ctx.storage.get("usd")) || 0; }
  async screens() { return (await this.ctx.storage.get("screens")) || 0; }
  async add(usd) { const v = (await this.spent()) + (+usd || 0); await this.ctx.storage.put("usd", v); return v; }
  async addScreen(by) { const v = Math.max(0, (await this.screens()) + by); await this.ctx.storage.put("screens", v); return v; }
  // One allowance's count for the day (`user:<id>:calls`, `key:<hash>:screens`…). A get and a put with nothing awaited
  // between them but storage, so two desks bumping one account's count at once can't both read the old value.
  async bump(name, by) { const k = `n:${name}`; const v = Math.max(0, ((await this.ctx.storage.get(k)) || 0) + by); await this.ctx.storage.put(k, v); return v; }
}

// A tool call in the container. Each key keeps to one instance (by its hash), so a person's calls find it warm; keys
// are spread over the instances (BOXES, no more than max_instances in wrangler.toml).
const boxFor = (env, keyHash = "0") => env.BOX.getByName(`box-${parseInt(keyHash.slice(0, 8), 16) % (+env.BOXES || 2)}`);
async function box(env, msg, keyHash = "0") {
  const stub = boxFor(env, keyHash);
  const r = await stub.fetch("http://box/call", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(msg) });
  const out = await r.json().catch(() => ({ error: `Tobler's engine answered ${r.status}` }));
  if (out.error) throw new Error(out.error);
  return out;
}

const IDLE_MS = 10 * 60 * 1000;
// The container: started on the first call, given the keys it needs, and stopped after 10 minutes with no call.
export class Box extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.busy = 0; this.ready = null; }
  async #start() {
    const c = this.ctx.container;
    // A container still running from before a deploy runs the old image (5 Dec: the deploy check met "Unknown tool
    // site_from_file"). Each start is given this Worker's version; one that answers with another is stopped first.
    const version = this.env.CF_VERSION_METADATA?.id || "";
    if (c.running && version) {
      let theirs = null;
      try { theirs = (await (await c.getTcpPort(8080).fetch("http://box/health")).json()).version ?? ""; } catch { /* not answering */ }
      if (theirs !== null && theirs !== version) { await c.destroy().catch(() => {}); for (let i = 0; i < 40 && c.running; i++) await new Promise((ok) => setTimeout(ok, 250)); }
    }
    if (!c.running) {
      c.start({
        enableInternet: true, // the engine reads publishers' services, the atlas, the EPSG registry and the model
        env: { ...Object.fromEntries(["ANTHROPIC_API_KEY", "ATLAS_MCP_KEY", "FIRMS_MAP_KEY", "HISTORICAL_MAPS_API_KEY"].filter((k) => this.env[k]).map((k) => [k, this.env[k]])), TOBLER_VERSION: version },
      });
      this.ctx.waitUntil(c.monitor().catch((e) => console.log(`box stopped: ${e.message}`)).finally(() => { this.ready = null; }));
    }
    const port = c.getTcpPort(8080);
    // A first start after a deploy can take a couple of minutes while the image reaches the machine; later starts take
    // seconds.
    for (let i = 0; i < 120; i++) {
      try { if ((await port.fetch("http://box/health")).ok) return port; } catch { /* not listening yet */ }
      await new Promise((ok) => setTimeout(ok, i < 10 ? 500 : 2000));
    }
    throw new Error("Tobler's engine is still starting; try again in a minute.");
  }
  async fetch(request) {
    this.busy++;
    try {
      if (!this.ready) this.ready = this.#start().catch((e) => { this.ready = null; throw e; });
      const port = await this.ready;
      return await port.fetch(new Request(`http://box${new URL(request.url).pathname}`, request));
    } finally {
      this.busy--;
      await this.ctx.storage.put("last", Date.now());
      await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    }
  }
  async alarm() {
    const last = (await this.ctx.storage.get("last")) || 0;
    if (this.busy || Date.now() - last < IDLE_MS) return this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    if (this.ctx.container?.running) { this.ready = null; await this.ctx.container.destroy(); }
  }
}
