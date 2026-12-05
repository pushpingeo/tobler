// Makes a key for tobler-mcp: prints the key once and adds only its SHA-256 to mcp/keys.json. Give the key to the
// tester; the repo never holds it. Turn a key off with "revoked": true on its line (then push: the Worker redeploys).
//   node mcp/new-key.mjs <id> [screens_per_day=10]
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
const [id, perDay = "10"] = process.argv.slice(2);
if (!id || !/^[a-z0-9-]{2,40}$/.test(id)) { console.error("Give an id: lowercase letters, digits and hyphens, e.g. rob or tester-1"); process.exit(1); }
const path = new URL("./keys.json", import.meta.url);
const file = JSON.parse(readFileSync(path, "utf8"));
if (file.keys.some((k) => k.id === id && !k.revoked)) { console.error(`${id} already has a key; revoke it first.`); process.exit(1); }
const key = `tk_${randomBytes(24).toString("base64url")}`;
file.keys.push({ id, sha256: createHash("sha256").update(key).digest("hex"), screens_per_day: +perDay, calls_per_day: 500, made: new Date().toISOString().slice(0, 10) });
writeFileSync(path, JSON.stringify(file, null, 1) + "\n");
console.log(`Key for ${id} (shown once; only its hash is in mcp/keys.json):\n${key}`);
