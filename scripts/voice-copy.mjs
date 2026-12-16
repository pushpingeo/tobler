// Fetches the voice's files from Hugging Face at the revision in js/voicefiles.js, checks each against its size and
// SHA-256 there, and writes them (and manifest.json) to a folder for assets-setup.yml to upload to tobler-assets.
// A file that doesn't match stops the run before anything is uploaded.
//   node scripts/voice-copy.mjs <folder>            download and check
//   node scripts/voice-copy.mjs --check <folder>    check a folder already there (the uploaded files read back)
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { VOICE, voiceManifest } from "../js/voicefiles.js";

const args = process.argv.slice(2);
const checkOnly = args[0] === "--check";
const dir = checkOnly ? args[1] : args[0];
if (!dir) { console.error("usage: node scripts/voice-copy.mjs [--check] <folder>"); process.exit(2); }
const sha = (b) => createHash("sha256").update(b).digest("hex");
let bad = 0;
for (const f of VOICE.files) {
  const out = join(dir, f.path);
  let buf;
  if (checkOnly) {
    if (!existsSync(out)) { console.error(`missing: ${f.path}`); bad++; continue; }
    buf = readFileSync(out);
  } else {
    const url = `${VOICE.source.repo}/resolve/${VOICE.source.revision}/${f.path}`;
    const res = await fetch(url);
    if (!res.ok) { console.error(`${f.path}: ${res.status} from ${url}`); bad++; continue; }
    buf = Buffer.from(await res.arrayBuffer());
  }
  const sum = sha(buf);
  if (buf.length !== f.bytes || sum !== f.sha256) { console.error(`${f.path}: ${buf.length} bytes, ${sum}; js/voicefiles.js says ${f.bytes}, ${f.sha256}`); bad++; continue; }
  if (!checkOnly) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, buf); }
  console.log(`ok ${f.path} ${f.bytes} ${sum}`);
}
if (bad) { console.error(`${bad} file(s) didn't match; nothing should be uploaded`); process.exit(1); }
if (!checkOnly) writeFileSync(join(dir, "manifest.json"), JSON.stringify(voiceManifest(new Date().toISOString()), null, 1) + "\n");
console.log(checkOnly ? "every file matches js/voicefiles.js" : `all ${VOICE.files.length} files match; manifest.json written`);
