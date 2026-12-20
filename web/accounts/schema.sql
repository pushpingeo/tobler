-- Tobler accounts: the D1 schema (step 2 of accounts and places; design: the claude.ai project's
-- claude/place-model-design-2026-12-17.md, section 10). D1 is SQLite; test/accounts.test.mjs applies this file to an
-- in-memory SQLite and tests can() against it. Nothing here is deployed until Rob's yes to D1.
--
-- One rule for ownership: who may do what to a place lives only in `tuples` (object#relation@subject, the
-- Zanzibar shape). A place row has no owner column, so there is no second answer to "who owns this?".
-- Times are ISO 8601 text in UTC. Ids are random, never sequential.

CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,               -- 'u_' + 22 base64url characters
  email       TEXT NOT NULL UNIQUE,           -- lower-cased before it's stored
  -- The account's daily allowance (Rob, 17 Dec ~15:29: limits are per account). Keys, the MCP endpoint and the web
  -- app all count against these, so a person's allowance is one number however many keys they hold.
  screens_per_day INTEGER NOT NULL DEFAULT 10,
  calls_per_day   INTEGER NOT NULL DEFAULT 500,
  created_at  TEXT NOT NULL,
  deleted_at  TEXT                            -- set at deletion; the row goes when the deletion job has run
);

-- A sign-in link's token, stored hashed (SHA-256), single use, short-lived.
CREATE TABLE IF NOT EXISTS login_tokens (
  hash        TEXT PRIMARY KEY,
  email       TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,                  -- 15 minutes after created_at
  used_at     TEXT,
  code_hash   TEXT,                           -- the 6-digit code in the same email (20 Dec), hashed with the address
  tries       INTEGER NOT NULL DEFAULT 0      -- wrong codes so far; 5 spends it
);
CREATE INDEX IF NOT EXISTS login_tokens_email ON login_tokens (email, created_at);

-- A browser session: the cookie holds the token, the table its hash.
CREATE TABLE IF NOT EXISTS sessions (
  hash        TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users (id),
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  last_seen   TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);

-- MCP keys, stored as their SHA-256 (as mcp/keys.json does today). A key acts as the user it belongs to, and counts
-- against that user's limits: a key holds only whose it is and whether it's revoked (Rob, 17 Dec: limits per account).
CREATE TABLE IF NOT EXISTS keys (
  hash            TEXT PRIMARY KEY,
  user_id         TEXT REFERENCES users (id),   -- null: not attached to an account yet (owns nothing)
  label           TEXT,
  created_at      TEXT NOT NULL,
  revoked_at      TEXT
);
CREATE INDEX IF NOT EXISTS keys_user ON keys (user_id);

-- A place's index row. Its body (geometry, origin, proposal, layers, run and answer ids) is an R2 object.
CREATE TABLE IF NOT EXISTS places (
  id          TEXT PRIMARY KEY,               -- 'pl_' + 22 base64url characters; a place keeps the id it was made with
                                              -- (the page's UUIDs, the MCP desk's 'm<n>-…')
  name        TEXT NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,     -- compare-and-set: a write names the version it read
  body_key    TEXT,                           -- the R2 object (tobler-places) holding this version's body (step 5)
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,
  -- The working set (19 Dec; claude.ai project claude/working-set-design-2026-12-19.md): copied from the body by
  -- putPlace, as name is, so the library lists every place from one query without reading a body.
  archived_at TEXT,                           -- put away from the lists; kept, restorable
  tags        TEXT,                           -- JSON array of project ids ('t_…'), one for now
  brief       TEXT,                           -- JSON: { kind, scale, screens }
  -- Deleting (20 Dec; web/accounts/erase.mjs): deleted_at makes the row a tombstone at once; erase_after says when
  -- its data goes (now for a confirmed Delete, 7 days for the analyst's); erased_at once it has (links, objects, name).
  erase_after TEXT,
  erased_at   TEXT
);

-- Relationship tuples: <object>#<relation>@<subject>.
--   object:   'place:<id>'
--   relation: 'owner' | 'editor' | 'viewer'
--   subject:  'user:<id>' | 'link' (anyone holding the place's link)
CREATE TABLE IF NOT EXISTS tuples (
  object      TEXT NOT NULL,
  relation    TEXT NOT NULL CHECK (relation IN ('owner', 'editor', 'viewer')),
  subject     TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  PRIMARY KEY (object, relation, subject)
);
CREATE INDEX IF NOT EXISTS tuples_subject ON tuples (subject, relation);

-- Which days an account wrote session logs on (invariant 7, 17 Dec ~22:28: deleting an account deletes its session
-- logs). The logs live in tobler-api's LogStore, one Durable Object per day; this lets the deletion visit only those
-- days (web/accounts/logs.mjs forgetAccountLogs). Written by tobler-web (the page's logs) and tobler-mcp (a key's).
CREATE TABLE IF NOT EXISTS log_days (
  user_id     TEXT NOT NULL,
  day         TEXT NOT NULL,                  -- YYYY-MM-DD, UTC
  PRIMARY KEY (user_id, day)
);

-- MCP desks copied into their account's places, once per key (accounts step 5, 18 Dec; web/accounts/places.mjs
-- copyDeskOnce). The row is written before the copy, so a second call never copies twice.
CREATE TABLE IF NOT EXISTS desk_copies (
  key_hash    TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  copied_at   TEXT NOT NULL,
  places      INTEGER,                        -- how many came across
  skipped     INTEGER                         -- how many couldn't (secured, or not a place)
);

-- Share links an account made (accounts step 7, 18 Dec: deleting an account removes the share links it made; Rob,
-- 17 Dec ~15:29). A stored run (R2 tobler-runs, 90 days) is ownerless and named by its own hash, so this is the only
-- record of who made it. `object` is its key in tobler-runs: web/<id> (tobler-web's /runs, signed in), mcp/<id> or
-- mcp/img/<id>.png (tobler-mcp, a key on an account). Links made before this table, or signed out, have no row.
CREATE TABLE IF NOT EXISTS share_links (
  object      TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  made_at     TEXT NOT NULL,
  place_id    TEXT,                           -- the site the run was made for (20 Dec): deleting it deletes the link
  PRIMARY KEY (object, user_id)
);
CREATE INDEX IF NOT EXISTS share_links_user ON share_links (user_id);
-- share_links_place (place_id) is made by accounts-setup.yml after its ALTER: an index here would fail on a table made
-- before 20 Dec, before the column is added.

-- An account being deleted (step 7; web/accounts/deleteaccount.mjs). Written first, before anything goes, so a deletion
-- that stops part-way is finished by the next try (tobler-web's daily run). No email: only the random id and what's
-- left. The row goes when nothing is left; until the release's log store can forget, `logs` stays 'waiting'.
CREATE TABLE IF NOT EXISTS account_deletions (
  user_id     TEXT PRIMARY KEY,
  started_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  key_labels  TEXT,                           -- JSON: the account's keys' labels, kept to find their older MCP links
  logs        TEXT NOT NULL DEFAULT 'to do',  -- 'to do' | 'waiting' (the log store can't forget yet) | 'done'
  last_error  TEXT
);

-- Projects (19 Dec, the working set): a name to group places by. A place says which it's in (its body's `tags`, copied
-- to places.tags); a rename is one row. Archiving a project archives its live places with the same time, and
-- restoring brings back exactly those (web/accounts/projects.mjs).
CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,               -- 't_' + random
  user_id     TEXT NOT NULL,
  name        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  archived_at TEXT
);
CREATE INDEX IF NOT EXISTS projects_user ON projects (user_id);

-- The sites open in the workspace, last saved (19 Dec): a sign-in elsewhere opens the same ones. Ids only.
CREATE TABLE IF NOT EXISTS working_sets (
  user_id     TEXT PRIMARY KEY,
  places      TEXT NOT NULL,                  -- JSON array of place ids, most recently used first
  updated_at  TEXT NOT NULL
);
