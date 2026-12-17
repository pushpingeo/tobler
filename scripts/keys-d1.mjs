// MCP keys into D1 (accounts step 4, 17 Dec). Writes SQL for `wrangler d1 execute --file`, one statement per line
// (lesson: a D1 load file must have one statement per line). Run by .github/workflows/accounts-setup.yml; prints
// nothing about anyone, since Actions logs on a public repo are public. Keys are only ever SHA-256 hashes here.
//
//   node scripts/keys-d1.mjs import [--owner-label rob] [--owner-user only|u_…]
//        every key in mcp/keys.json into the keys table (kept if already there: D1 wins), revoked ones as revoked;
//        then the key labelled --owner-label is attached to --owner-user. "only" means the one account in D1, and does
//        nothing unless there is exactly one.
//   node scripts/keys-d1.mjs add --label x --hash <sha256> [--owner-user only|u_…]
//        a new key (made with `node mcp/new-key.mjs --hash-only`), attached if an owner is given
//   node scripts/keys-d1.mjs revoke --label x       turns a key off at once, no deploy
//   node scripts/keys-d1.mjs attach --label x --owner-user only|u_…
import { readFileSync } from "node:fs";

const q = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const LABEL = /^[a-z0-9-]{2,40}$/, HASH = /^[0-9a-f]{64}$/, USER = /^u_[A-Za-z0-9_-]{22}$/;

export function ownerExpr(owner) {
  if (owner === "only") return "(SELECT id FROM users WHERE deleted_at IS NULL AND (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) = 1)";
  if (USER.test(String(owner))) return `(SELECT id FROM users WHERE id = ${q(owner)} AND deleted_at IS NULL)`;
  throw new Error(`owner must be "only" or a user id (u_ and 22 characters), not ${owner}`);
}

export function attachSql(label, owner) {
  if (!LABEL.test(label)) throw new Error(`bad label ${label}`);
  // Only a key not yet attached; COALESCE leaves it unattached when the owner isn't found.
  return `UPDATE keys SET user_id = COALESCE(${ownerExpr(owner)}, user_id) WHERE label = ${q(label)} AND user_id IS NULL AND revoked_at IS NULL;`;
}

export function importSql(file, { ownerLabel = null, owner = null, now = new Date().toISOString() } = {}) {
  const lines = [];
  for (const k of file.keys || []) {
    if (!LABEL.test(k.id) || !HASH.test(k.sha256)) throw new Error(`bad key line ${k.id}`);
    const made = /^\d{4}-\d{2}-\d{2}$/.test(k.made || "") ? `${k.made}T00:00:00.000Z` : now;
    lines.push(`INSERT OR IGNORE INTO keys (hash, user_id, label, created_at, revoked_at) VALUES (${q(k.sha256)}, NULL, ${q(k.id)}, ${q(made)}, ${k.revoked ? q(now) : "NULL"});`);
  }
  if (ownerLabel && owner) lines.push(attachSql(ownerLabel, owner));
  return lines.join("\n") + "\n";
}

export function addSql({ label, hash, owner = null, now = new Date().toISOString() }) {
  if (!LABEL.test(label) || !HASH.test(hash)) throw new Error("add needs --label (a-z, 0-9, -) and --hash (64 hex)");
  return `INSERT INTO keys (hash, user_id, label, created_at) VALUES (${q(hash)}, ${owner ? ownerExpr(owner) : "NULL"}, ${q(label)}, ${q(now)});\n`;
}

export function revokeSql(label, now = new Date().toISOString()) {
  if (!LABEL.test(label)) throw new Error(`bad label ${label}`);
  return `UPDATE keys SET revoked_at = ${q(now)} WHERE label = ${q(label)} AND revoked_at IS NULL;\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [op, ...rest] = process.argv.slice(2);
  const arg = (n) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : null; };
  const owner = arg("owner-user") || null;
  let sql;
  if (op === "import") sql = importSql(JSON.parse(readFileSync(new URL("../mcp/keys.json", import.meta.url), "utf8")), { ownerLabel: arg("owner-label") || "rob", owner });
  else if (op === "add") sql = addSql({ label: arg("label"), hash: arg("hash"), owner });
  else if (op === "revoke") sql = revokeSql(arg("label"));
  else if (op === "attach") sql = attachSql(arg("label"), owner);
  else { console.error("import, add, revoke or attach"); process.exit(1); }
  process.stdout.write(sql);
}
