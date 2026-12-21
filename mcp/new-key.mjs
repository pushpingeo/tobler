// Makes a key for tobler-mcp: prints the key once, and its SHA-256. Give the key to the tester; the repo never holds
// it, and since 21 Dec nor does any file (mcp/keys.json is retired: keys live in D1).
//   node mcp/new-key.mjs <label>
// Add the hash to D1 with accounts-setup.yml (part key-add, label <label>, key_hash, and owner_user to attach it to an
// account); it works at once, with no deploy. Turn a key off with part key-revoke.
import { randomBytes, createHash } from "node:crypto";
const [id] = process.argv.slice(2).filter((a) => a !== "--d1"); // --d1 was the switch while the file was still read
if (!id || !/^[a-z0-9-]{2,40}$/.test(id)) { console.error("Give a label: lowercase letters, digits and hyphens, e.g. rob or tester-1"); process.exit(1); }
const key = `tk_${randomBytes(24).toString("base64url")}`;
console.log(`Key for ${id} (shown once; give it to the person):\n${key}\n\nIts hash, for accounts-setup.yml part key-add (label ${id}):\n${createHash("sha256").update(key).digest("hex")}`);
