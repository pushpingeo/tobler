// catalogue/pins.json (invariant 15, phase 3): what Tobler pins where only the atlas serves the data today. The ages
// here are against today's date on purpose: a pin that's getting old fails, so a deliberate refresh comes before the
// atlas's bucket deletes an OpenStreetMap release (200 days) or a licence's term runs out (the EA's: a year).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { VOICE } from "../js/voicefiles.js";
import { CONFIG } from "../js/config.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const pins = read("../catalogue/pins.json");
const kept = read("../catalogue/kept.json").layers;
const DAY = 86400000;
const age = (d) => (Date.now() - Date.parse(`${d}T00:00:00Z`)) / DAY;
const t = (name, fn) => { fn(); console.log(`ok ${name}`); };

t("every market Tobler reads from the copy has a pinned release, younger than the limit", () => {
  assert.deepEqual(Object.keys(pins.osm).sort(), [...CONFIG.osmSnapshotMarkets].sort());
  assert.ok(pins.osm_max_age_days < 200, "under the atlas bucket's 200-day delete");
  for (const [m, p] of Object.entries(pins.osm)) {
    assert.match(p.release, /^\d{4}-\d{2}-\d{2}$/, m);
    // The bucket deletes a release folder 200 days after upload; a carried extract's files are in an older folder.
    const from = p.oldest_folder || p.release;
    assert.match(from, /^\d{4}-\d{2}-\d{2}$/, m);
    assert.ok(from <= p.release, `${m}: oldest_folder after the release`);
    assert.ok(age(from) <= pins.osm_max_age_days, `${m}: its oldest files (${from}) are ${Math.floor(age(from))} days old; refresh the pin (pin-refresh) before the atlas's bucket deletes them at 200`);
    assert.match(p.manifest_sha256 || "", /^[0-9a-f]{64}$/, `${m}: pinned by its release manifest's hash`);
  }
});

t("every hosted copy Tobler keeps is in the pins, and nothing else", () => {
  const copies = Object.entries(kept).filter(([, r]) => r.service?.atlas_copy).map(([id]) => id).sort();
  assert.deepEqual(Object.keys(pins.hosted).sort(), copies);
  for (const [id, p] of Object.entries(pins.hosted)) {
    assert.equal(p.title, kept[id].title, id);
    assert.match(p.snapshot || "", /^\d{4}-\d{2}-\d{2}$/, `${id}: pinned to a dated snapshot`);
    assert.match(p.index_sha256 || "", /^[0-9a-f]{64}$/, `${id}: a snapshot is pinned by its index's hash`);
    assert.match(p.atlas_folder || "", /^[a-z0-9-]+$/, id);
  }
});

t("a copy whose licence has a term is refreshed before it runs out", () => {
  const ea = Object.entries(kept).filter(([, r]) => r.service?.atlas_copy && /Environment Agency Conditional/.test(r.licence || "")).map(([id]) => id);
  assert.equal(ea.length, 3, "the EA's three: waste, industrial, pollution incidents");
  for (const id of ea) assert.equal(pins.hosted[id].licence_term_months, 12, id);
  for (const [id, p] of Object.entries(pins.hosted)) {
    if (!p.licence_term_months) continue;
    const from = p.snapshot || p.converted_now;
    assert.ok(age(from) <= (p.licence_term_months - 1) * 30.4, `${id}: copied ${from}; its licence lasts ${p.licence_term_months} months from download. Refresh the pin.`);
  }
});

t("read is a known mode; switching it on is Rob's call (the shadow and gate first)", () => {
  assert.ok(["atlas", "pinned"].includes(pins.read), pins.read);
});

t("the voice is pinned in Tobler's own list, and the page reads that folder", () => {
  assert.equal(pins.voice.folder, VOICE.folder);
  assert.ok(CONFIG.voiceBase.endsWith(`voice/${VOICE.folder}/`));
  assert.ok(VOICE.files.length && VOICE.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256) && f.bytes > 0));
  assert.match(VOICE.source.revision, /^[0-9a-f]{40}$/, "a fixed revision, not a branch");
});
