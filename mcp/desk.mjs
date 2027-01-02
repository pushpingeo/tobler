// tobler-mcp's rules, apart from Cloudflare's classes so Node can test them (B6, 5 Dec 2026): who may call (keys), the
// MCP JSON-RPC exchange, and one tool call on a key's desk with its limits, its stored run and its reply.
// mcp/worker.js wires these to Durable Objects, R2 and the container; mcp/test/desk.test.mjs runs them with fakes.
import { placeEntry, geometryPrint, LEFT_OUT } from "../js/sharelog.js";
import { fromDevice } from "../js/devicelocation.js";
import { screenText, planText, briefingText, toolResult, toolError, KEPT_DAYS } from "./replies.mjs";
import { appCall } from "./apps.mjs";
import { STILL_WORKS } from "../js/modellimit.js";

export const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const SERVER = { name: "tobler", title: "Tobler", version: "1.0.0" };
export const INSTRUCTIONS = [
  "Tobler screens a site for environmental constraints from published data and says where each finding came from.",
  "Usual flow: find_place (a name, or coordinates) → make_place (the site, from a candidate), or site_from_file when the person has given a boundary file → plan_screen (show the person what will be checked, and ask) → screen_place → get_run or get_briefing for follow-up.",
  "Tobler does all geometry and measuring with its own tools. Never work out distances, areas or positions yourself; quote Tobler's figures as given.",
  "\"Not checked\" means a source didn't answer or has no data for the place: it is never \"none\". Always tell the person what wasn't checked.",
  "Every finding names its source and licence; keep those with any figure you pass on.",
  `Screenings are limited per key per day. Analyses and their links are saved for ${KEPT_DAYS} days; anyone with a link can open it.`,
  "If something didn't do what the person expected, you may offer to pass it on with send_feedback. Send it only with their yes, in their words.",
].join("\n");
// Added where the map view is offered (mcp/apps.mjs, uiOffered).
export const MAP_INSTRUCTIONS = "This app can show Tobler's map in the conversation: show_map for a screening's site and findings, draw_site for the person to mark a site (draw it, or drop its file on the map). Offer them; don't open a map the person hasn't asked for. Figures come only from the tools' written results, never from the map.";

// Feedback through MCP (5 Dec): what the person was trying to do, what they expected and what happened, kept as one
// entry in tobler-api's session logs (the LogStore Durable Object, 90 days), so the weekly digest reads it beside the
// page's thumbs and notes. Pure, so the tests can walk it. Returns { entry } or { error }.
export const FEEDBACK_KINDS = ["wrong", "missing", "confusing", "slow", "idea", "praise"];
const FEEDBACK_PER_DAY = 20;
export function feedbackEntry(args = {}, key = {}, at = new Date().toISOString()) {
  const clean = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const expected = clean(args.expected, 1500), happened = clean(args.happened, 1500);
  if (!expected || !happened) return { error: "send_feedback needs what the person expected and what happened, in their words." };
  const run = clean(args.run_id, 22);
  const kind = FEEDBACK_KINDS.includes(args.kind) ? args.kind : null;
  const asked = clean(args.asked, 600);
  const ref = `fb-${at.slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    ref,
    entry: {
      at, visitor: `mcp:${key.id}`, session: `mcp-${key.id}-${at.slice(0, 10)}`, seq: Date.parse(at) % 1e9,
      page: CHECK_KEYS.includes(key.id) ? "deploy-check" : "mcp",
      body: JSON.stringify({ at, feedback: { on: "mcp", key: key.id, ref, expected, happened, ...(asked ? { asked } : {}), ...(kind ? { kind } : {}), ...(/^[A-Za-z0-9_-]{22}$/.test(run) ? { run } : {}) } }),
    },
  };
}

// Keys worked out from a secret, for Tobler's own checks: their feedback is marked so the digest skips it.
export const CHECK_KEYS = ["deploy-check", "grounding-check"];

// Each tool call, as one session-log entry (B6, 5 Dec): which tool, what it was asked, how it ended and how long it
// took, so the weekly digest can read MCP use beside the web app's. The host's own words never reach Tobler, so they
// aren't here. A file sent through site_from_file is logged by name and size only, never its contents (invariant 7);
// feedback's words are its own entry. One session per key per day, the same as its feedback.
const LOG_STR = 200, LOG_ITEMS = 10;
function logArgs(name, args = {}) {
  if (name === "send_feedback") return { kind: args.kind ?? null, run_id: args.run_id ?? null }; // the words are in the feedback entry
  // The map view's own calls: what was drawn by its size, a picture by its size, never the shapes or bytes.
  if (name === "save_drawn_site") return { corners: Array.isArray(args.polygon) ? args.polygon.length - 1 : null, radius_m: args.radius_m ?? null, name: args.name ?? null };
  if (name === "store_picture") return { bytes: Math.floor(String(args.png_base64 || "").length * 3 / 4) };
  if (name === "view_report") return { lines: Array.isArray(args.lines) ? args.lines.length : 0 };
  const short = (v, depth = 0) => {
    if (typeof v === "string") return v.length > LOG_STR ? `${v.slice(0, LOG_STR - 1)}…` : v;
    if (Array.isArray(v)) return [...v.slice(0, LOG_ITEMS).map((x) => short(x, depth + 1)), ...(v.length > LOG_ITEMS ? [`(${v.length - LOG_ITEMS} more)`] : [])];
    if (v && typeof v === "object") return depth > 3 ? "{…}" : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, short(x, depth + 1)]));
    return v;
  };
  const out = { ...args };
  if (Array.isArray(args.files)) {
    out.files = args.files.slice(0, LOG_ITEMS).map((f) => ({
      name: String(f?.name ?? "").slice(0, 120),
      bytes: typeof f?.text === "string" ? f.text.length : typeof f?.base64 === "string" ? Math.floor(f.base64.replace(/=+$/, "").length * 3 / 4) : 0,
    }));
  }
  return short(out);
}
function logOutcome(result, error) {
  if (error) return { error: String(error?.message || error).slice(0, LOG_STR) };
  const s = result?.structuredContent || {};
  const o = result?.isError ? { error: String(result.content?.[0]?.text || "").slice(0, LOG_STR) } : { ok: true };
  for (const k of ["run_id", "plan_id", "held", "ref"]) if (s[k] != null) o[k] = s[k];
  for (const [k, v] of Object.entries(s)) if (Array.isArray(v)) (o.counts ||= {})[k] = v.length;
  return o;
}
export function callEntry(name, args, key = {}, { result = null, error = null, ms = 0, at = new Date().toISOString(), personal = false } = {}) {
  return {
    at, visitor: `mcp:${key.id}`, session: `mcp-${key.id}-${at.slice(0, 10)}`, seq: Date.parse(at) % 1e9,
    page: CHECK_KEYS.includes(key.id) ? "deploy-check" : "mcp",
    body: JSON.stringify({ at, mcp: { key: key.id, tool: name, ms: Math.round(ms),
      ...(personal ? { ...(error || result?.isError ? { failed: true } : { ok: true }), left_out: LEFT_OUT } : { args: logArgs(name, args), ...logOutcome(result, error) }) } }),
  };
}

// A place the call made or changed, as its own log entry: its outline as made (invariant 7, Rob, 17 Dec ~22:28), the
// same shape the web page sends (js/sharelog.js placeEntry).
export function placeLogEntry(p, key = {}, at = new Date().toISOString()) {
  return {
    at, visitor: `mcp:${key.id}`, session: `mcp-${key.id}-${at.slice(0, 10)}`, seq: Date.parse(at) % 1e9,
    page: CHECK_KEYS.includes(key.id) ? "deploy-check" : "mcp",
    body: JSON.stringify({ at, place: placeEntry(p) }),
  };
}

// deskCall, with the call logged afterwards, and each place it made or changed (its outline told apart by
// fingerprint from what the desk held before). deps.log(entry) may be missing or fail: logging never changes a reply.
export async function loggedDeskCall(name, args, key, deps) {
  const now = deps.now || Date.now, t0 = now(), at = new Date(t0).toISOString();
  const send = (entry) => { if (!deps.log) return; try { Promise.resolve(deps.log(entry)).catch(() => {}); } catch { /* never mind */ } };
  let before = null, saved = null, own = []; // own: the desk's sites made from someone's own location (never logged, U29)
  const mine = (d) => { own = own.concat((d?.places || []).filter((p) => fromDevice(p.origin)).flatMap((p) => [p.name, p.alias]).filter(Boolean).map((n) => String(n).toLowerCase())); };
  const personal = (o) => { const said = JSON.stringify([args, o.error?.message, o.result?.isError ? o.result.content : null]).toLowerCase(); return own.some((n) => said.includes(JSON.stringify(n).slice(1, -1))); };
  const log = (o) => send(callEntry(name, args, key, { ...o, ms: now() - t0, at, personal: personal(o) }));
  const watched = !deps.log ? deps : {
    ...deps,
    loadDesk: async () => { const d = await deps.loadDesk(); mine(d); before ??= new Map((d?.places || []).map((p) => [p.id, geometryPrint(p?.feature?.geometry)])); return d; },
    saveDesk: async (d) => { saved = d; mine(d); return deps.saveDesk(d); },
  };
  const outlines = () => {
    if (!saved || !before) return;
    for (const p of saved.places || []) if (before.get(p.id) !== geometryPrint(p?.feature?.geometry)) send(placeLogEntry(p, key, at));
  };
  try { const result = await deskCall(name, args, key, watched); log({ result }); outlines(); return result; }
  catch (error) { log({ error }); throw error; }
}

export async function sha256hex(s) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// The key from a request: Authorization: Bearer, x-api-key, or the address /k/<key>/mcp (for hosts that can't send a
// header; Claude's request headers are in beta). Returns { key, path } or null.
export function keyFrom(request) {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/k\/([A-Za-z0-9_-]{20,100})\/mcp$/);
  if (m) return { key: m[1], path: "/mcp" };
  const auth = request.headers.get("authorization") || "";
  const b = auth.match(/^Bearer\s+(\S+)$/i);
  if (url.pathname !== "/mcp") return null;
  if (b) return { key: b[1], path: "/mcp" };
  const x = request.headers.get("x-api-key");
  return x ? { key: x.trim(), path: "/mcp" } : null;
}

// Which key this is. Keys live in D1's `keys` table (web/accounts/schema.sql), read through `db` ({ all(sql, ...p) →
// rows }), stored only as their SHA-256 (mcp/keys.json, the fallback for one release, was retired 21 Dec, Rob's yes).
// A key acts as the account it's attached to, and its limits are the account's (users.screens_per_day, calls_per_day;
// Rob, 17 Dec ~15:29: limits per account). A key that's revoked, or whose account is deleted, is refused: revoking is
// a D1 update, with no deploy. A key with no account keeps the default limits, counted for that key alone.
// The deploy and grounding checks' keys are worked out from a secret the Worker already has, as tobler-api's
// log-reading key is, so no new secret is needed. Returns { id, hash, account, from, screens_per_day, calls_per_day }
// or null. `account` is the user id (u_…) or null; `from` is "d1" or "secret".
// If D1 can't be read, a key that isn't one of Tobler's own check keys can't be told from an unknown one, so this
// throws KeysUnreadable and the Worker answers 503 ("try again"), never 401: a host that's told a key doesn't work
// may drop the connection for good.
export const DEFAULT_LIMITS = { screens_per_day: 10, calls_per_day: 500 };
export class KeysUnreadable extends Error {}
export async function whichKey(key, { checkSecret = "", db = null } = {}) {
  if (!key) return null;
  const h = await sha256hex(key);
  let unread = null;
  if (db) {
    let row = null;
    try {
      [row] = await db.all(`SELECT k.label, k.user_id, k.revoked_at, u.screens_per_day, u.calls_per_day, u.deleted_at
        FROM keys k LEFT JOIN users u ON u.id = k.user_id WHERE k.hash = ?`, h);
    } catch (e) { unread = e; }
    if (row) {
      if (row.revoked_at || row.deleted_at) return null;
      if (row.user_id && row.screens_per_day == null) return null; // attached to an account that isn't there
      const limits = row.user_id ? { screens_per_day: row.screens_per_day, calls_per_day: row.calls_per_day } : DEFAULT_LIMITS;
      return { id: row.label || `key-${h.slice(0, 8)}`, hash: h, account: row.user_id || null, from: "d1", ...limits };
    }
  }
  if (checkSecret && key === await sha256hex(`tobler-mcp-check:${checkSecret}`)) return { id: "deploy-check", hash: h, account: null, from: "secret", screens_per_day: 3, calls_per_day: 400 }; // 5 Dec: ten deploys in a day used 100
  // The grounding check (scripts/grounding-check.mjs, 5 Dec): 8 sites x 2 variants = 16 screens a run.
  if (checkSecret && key === await sha256hex(`tobler-mcp-grounding:${checkSecret}`)) return { id: "grounding-check", hash: h, account: null, from: "secret", screens_per_day: 20, calls_per_day: 600 };
  if (unread) throw new KeysUnreadable(unread.message);
  return null;
}

// Whose allowance a call counts against: the account's when the key has one, so two keys on one account share one
// daily count (Rob, 17 Dec ~15:29); otherwise the key's own.
export const allowanceOf = (key) => (key?.account ? `user:${key.account}` : `key:${key?.hash || key?.id || "unknown"}`);
// "This account" or "This key", for the words at a limit.
const whose = (key) => (key?.account ? "This account" : "This key");

// What a screen cost, in US dollars, from its token use (Haiku 5.5: $0.10 a million in, $0.50 out; cache reads at
// $0.01). A call over 100,000 tokens is billed at five times every rate; the run's usage is a total over its calls,
// so a total over 100,000 is priced at the higher rate to be safe (it overstates, never understates).
export function screenCost(usage = {}) {
  const inT = +usage.input_tokens || 0, outT = +usage.output_tokens || 0, cached = +usage.cache_read_input_tokens || 0;
  const k = inT + cached > 100000 ? 5 : 1;
  return k * (inT * 0.10 + outT * 0.50 + cached * 0.01) / 1e6;
}

// One MCP JSON-RPC message. callTool(name, args) → an MCP tool result. Returns the reply, or null for a notification.
// resources and readResource(uri) are given only where MCP Apps are offered (the map view).
// tools: what tools/list shows; callable: what tools/call accepts (defaults to tools). The map's tools are listed only to
// a host that declared MCP Apps, but its resource and app-only tools are served to the key whatever the session says:
// a host may read the page or relay the page's calls on a connection of its own (6 Dec: Claude refused the page when
// they were gated too).
export async function rpc(msg, { tools, callable = tools, callTool, resources = null, readResource = null, instructions = INSTRUCTIONS }) {
  const { id, method, params = {} } = msg || {};
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return fail(-32600, "Invalid request");
  switch (method) {
    case "initialize": {
      const v = PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
      return ok({ protocolVersion: v, capabilities: { tools: {}, ...(resources ? { resources: {} } : {}) }, serverInfo: SERVER, instructions });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools });
    case "resources/list": return resources ? ok({ resources }) : fail(-32601, `Method not found: ${method}`);
    case "resources/templates/list": return resources ? ok({ resourceTemplates: [] }) : fail(-32601, `Method not found: ${method}`);
    case "resources/read": {
      const r = readResource ? await readResource(params.uri) : null;
      return r ? ok(r) : fail(-32002, `Resource not found: ${params.uri}`);
    }
    case "tools/call": {
      if (!callable.some((t) => t.name === params.name)) return fail(-32602, `Unknown tool ${params.name}`);
      try { return ok(await callTool(params.name, params.arguments || {})); }
      catch (e) { return ok(toolError(String(e?.message || e).slice(0, 400))); }
    }
    default:
      if (method.startsWith("notifications/")) return null;
      return fail(-32601, `Method not found: ${method}`);
  }
}

// A screen held for its plan: nothing ran; the plan to show comes back with why.
function heldReply(out) {
  const why = out.held === "changed"
    ? "Nothing was run: what you asked to screen differs from the plan the person saw (the site, what's planned or the distances changed). Here is the new plan."
    : "Nothing was run: a screening needs the plan_id of a plan the person has seen. Here is the plan.";
  return toolResult(`${why}\n\n${planText(out.result)}`, { held: out.held, ...out.result });
}

const day = (now) => new Date(now()).toISOString().slice(0, 10);

// One tool call on a key's desk. deps (all async unless said):
//   loadDesk() → desk object; saveDesk(desk)
//   engine(tool, args, desk, { code }) → { result, desk, code?, usage?, when? }  (the container)
//   count(name, by) → the new count for today against the key's allowance (allowanceOf: the account's, or the key's
//                     own): "screens", "calls", "feedback"
//   ledger: { spent() → USD today, add(usd), screens() → screens today, all keys }
//   runs: { put(id, code, meta), get(id) → code or null }
//   runIdOf(code) → id; checkCode(code) → throws if it isn't a storable run
//   base: the site's address for links; capUsd, capScreens: today's ceilings across all keys
export async function deskCall(name, args, key, deps) {
  const { loadDesk, saveDesk, engine, count, ledger, runs, runIdOf, checkCode, base, capUsd = 6, capScreens = 60, now = Date.now } = deps;
  if (await count("calls", 1) > key.calls_per_day) return toolError(`${whose(key)} has used its ${key.calls_per_day} calls for today. They reset at midnight UTC.`);

  if (name === "send_feedback") {
    if (!deps.feedback) return toolError("Feedback can't be stored right now. Please pass it on to Rob directly.");
    const f = feedbackEntry(args, key, new Date(now()).toISOString());
    if (f.error) return toolError(f.error);
    if (await count("feedback", 1) > FEEDBACK_PER_DAY) return toolError(`${whose(key)} has sent ${FEEDBACK_PER_DAY} pieces of feedback today; more can go tomorrow.`);
    await deps.feedback(f.entry);
    return toolResult(`Sent to Tobler, thank you. A person reads it in the weekly review; it doesn't change anything automatically, and it's saved for ${KEPT_DAYS} days. Reference: ${f.ref}.`, { sent: true, ref: f.ref });
  }

  if (name === "get_run" || name === "get_briefing") {
    const id = String(args.run_id || "").trim();
    const code = /^[A-Za-z0-9_-]{22}$/.test(id) ? await runs.get(id) : null;
    if (!code) return toolError(`No analysis "${id}": it may have expired (analyses are saved for ${KEPT_DAYS} days) or the id was cut short.`);
    const out = await engine(name, args, { places: [] }, { code });
    if (name === "get_briefing") return toolResult(briefingText(out.result, { id, base }), { run_id: id, ...out.result });
    return toolResult(JSON.stringify(out.result), { run_id: id, ...out.result });
  }

  const app = await appCall(name, args, key, deps);
  if (app) return app;

  const desk = await loadDesk();
  if (name === "screen_place") {
    // The circuit breaker first: one ceiling on spend and one on screens across every key, then the key's own count.
    // A plan that doesn't match comes back whatever the limits (fault 55): it costs no screen.
    const held = async () => {
      const chk = await engine(name, args, desk, { checkOnly: true });
      if (!chk.held) return null;
      await saveDesk(chk.desk || desk);
      return heldReply(chk);
    };
    // Which ceiling, in words (robustness pass, 9 Dec): spend or screens, shared by every tester, reset at midnight UTC.
    const spentOut = (await ledger.spent()) >= capUsd, screensOut = (await ledger.screens()) >= capScreens;
    if (spentOut || screensOut) return (await held()) || toolError(`Tobler has reached its ${spentOut ? "spending limit" : `limit of ${capScreens} screenings`} for today, shared by everyone testing it, so this screening didn't run and wasn't counted. It resets at midnight UTC. ${STILL_WORKS.mcp}`);
    const used = await count("screens", 1);
    if (used > key.screens_per_day) { await count("screens", -1); return (await held()) || toolError(`${whose(key)} has used its ${key.screens_per_day} screenings for today, so this screening didn't run and wasn't counted. They reset at midnight UTC. ${STILL_WORKS.mcp}`); }
    let out;
    try { out = await engine(name, args, desk, {}); }
    catch (e) { await count("screens", -1); throw e; }
    // No plan, or a different one from the plan shown (fault 55): nothing ran, the screen isn't counted, and the plan
    // to show comes back instead.
    if (out.held) {
      await count("screens", -1);
      await saveDesk(out.desk || desk);
      return heldReply(out);
    }
    await ledger.add(screenCost(out.usage || {}));
    let id = null;
    if (out.code) {
      // The site it was made for goes with it (20 Dec), so deleting the site deletes the link.
      try { const rec = await checkCode(out.code); id = await runIdOf(out.code); const place = rec?.tobler_run?.place_id; await runs.put(id, out.code, { key: key.id, stored: new Date(now()).toISOString(), day: day(now), ...(place ? { place: String(place) } : {}) }); }
      catch { id = null; }
    }
    await saveDesk(out.desk || desk);
    return toolResult(screenText(out.result, { id, base, when: out.when, place: out.place || null, mapOffer: !!deps.mapOffered }), { ...(id ? { run_id: id, report: `${base}/report?run=${id}`, briefing: `${base}/video?run=${id}` } : {}), ...out.result });
  }

  const out = await engine(name, args, desk, {});
  await saveDesk(out.desk || desk);
  if (name === "plan_screen") return toolResult(planText(out.result), out.result);
  return toolResult(JSON.stringify(out.result), out.result);
}
