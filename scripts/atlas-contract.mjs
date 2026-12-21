// The atlas against a Tobler checkout (H6 step 4, 14 Dec): does the live atlas still give what this version of Tobler
// reads? Run nightly by release-watch.yml against the release asktobler.com serves and against main, so an atlas
// change that would break the release is seen the next morning, not by a tester. Read-only; about 200 calls.
//   node scripts/atlas-contract.mjs [--root <a Tobler checkout>]    (needs ATLAS_MCP_KEY)
// Checks: the tools Tobler calls are listed; every layer the checkout's configuration binds (catalogue/, by atlas_id)
// still resolves with the fields Tobler reads from a record (title, publisher, licence, endpoints). A layer gone or
// reshaped there reads "not checked" in a screen, which is honest but a step back; this says which and where.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { atlasCall } from "./atlas-client.mjs";

// The tools a page may call (tobler-api's ATLAS_TOOLS; test/atlas-contract.test.mjs keeps the two the same). Finding
// only since 21 Dec (invariant 15). The shadow scripts still read with fetch_features, straight from the atlas, and
// say so themselves if it goes.
export const TOOLS = ["find_datasets", "get_dataset"];
export const RECORD_FIELDS = ["title", "publisher", "licence", "endpoints"];

// Every atlas_id in the checkout's catalogue, with the files that bind it.
export function boundIds(root) {
  const ids = new Map();
  const walk = (o, file) => {
    if (Array.isArray(o)) for (const v of o) walk(v, file);
    else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) {
      if (k === "atlas_id" && typeof v === "string") ids.set(v, [...new Set([...(ids.get(v) || []), file])]);
      else walk(v, file);
    }
  };
  for (const dir of ["catalogue/config", "catalogue"]) {
    const d = join(root, dir);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter((n) => n.endsWith(".json"))) walk(JSON.parse(readFileSync(join(d, f), "utf8")), `${dir}/${f}`);
  }
  return ids;
}

// What's wrong with one record, if anything.
export function recordFaults(rec) {
  if (!rec || typeof rec !== "object") return ["no record"];
  const out = RECORD_FIELDS.filter((f) => !(f in rec)).map((f) => `no ${f}`);
  if (Array.isArray(rec.endpoints) && !rec.endpoints.length) out.push("no endpoints");
  return out;
}

async function listTools() {
  const r = await fetch(process.env.ATLAS_MCP_URL || "https://atlas-mcp.robdunfey.workers.dev/mcp", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.ATLAS_MCP_KEY}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }), signal: AbortSignal.timeout(30000),
  });
  return ((await r.json()).result?.tools || []).map((t) => t.name);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--root");
  const root = i > 0 ? process.argv[i + 1] : new URL("..", import.meta.url).pathname;
  const faults = [];
  const tools = await listTools().catch((e) => { faults.push(`tools/list failed: ${e.message}`); return []; });
  if (!tools.length && !faults.length) faults.push("tools/list returned no tools");
  for (const t of TOOLS) if (tools.length && !tools.includes(t)) faults.push(`the atlas no longer lists ${t}`);
  const ids = [...boundIds(root)];
  let ok = 0;
  const queue = [...ids];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const [id, files] = queue.shift();
      let rec = null, err = null;
      for (let a = 0; a < 2 && !rec; a++) { try { rec = await atlasCall("get_dataset", { id }); } catch (e) { err = e.message; } }
      const f = rec ? recordFaults(rec) : [`get_dataset failed: ${err}`];
      if (f.length) faults.push(`${id} (${files.join(", ")}): ${f.join("; ")}`); else ok++;
    }
  }));
  console.log(`Atlas contract for ${root}: ${tools.length} tools listed; ${ok} of ${ids.length} bound layers resolve with ${RECORD_FIELDS.join(", ")}.`);
  for (const f of faults) console.log(`FAIL ${f}`);
  process.exit(faults.length ? 1 : 0);
}
