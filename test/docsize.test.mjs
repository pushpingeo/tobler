// The docs diet (Rob, 21 Dec 2026; loose-ends H24). CLAUDE.md is read by every chat before it starts, so it holds
// rules and where code goes, and nothing that changes daily. It was 43 KB on 17 Dec and 53 KB on 20 Dec, while the
// plan was to cut it to 20: a written limit didn't hold, so this one fails the build. When it fails, move build
// detail (dates, file lists, how a thing was made) to a docs/ file and link it; raising the limit is Rob's call.
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const LIMIT_KB = 24;

test(`CLAUDE.md stays under ${LIMIT_KB} KB`, () => {
  const kb = readFileSync(new URL("../CLAUDE.md", import.meta.url)).length / 1024;
  assert.ok(kb <= LIMIT_KB, `CLAUDE.md is ${kb.toFixed(1)} KB, over its ${LIMIT_KB} KB limit. Move build detail to a docs/ file and link it (docs/releasing.md, "At each release"); don't raise the limit without Rob's yes.`);
});

test("every docs/ file CLAUDE.md points to exists", () => {
  const text = readFileSync(new URL("../CLAUDE.md", import.meta.url), "utf8");
  const missing = [...new Set(text.match(/`docs\/[\w./-]+\.md`/g) || [])].map((s) => s.slice(1, -1)).filter((p) => { try { readFileSync(new URL(`../${p}`, import.meta.url)); return false; } catch { return true; } });
  assert.deepEqual(missing, [], "CLAUDE.md points to docs that aren't there");
});
