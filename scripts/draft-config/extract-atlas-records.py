# Configuration step (b), 7 Dec 2026: read the AI Living World Atlas's curated seed records (vocab/seeds/*.yaml in
# pushpingeo/ai-living-world-atlas) and write each record's id, worked out by the atlas's own rule (atlas.datasets
# record_id: a pinned id, else a hash of its first endpoint's address), with its title, publisher, licence as stated,
# box and field names. scripts/draft-country-config.mjs reads the result (atlas-records.json, kept to the records
# map.json names). Run with the atlas cloned somewhere:
#   python3 -I scripts/draft-config/extract-atlas-records.py <atlas clone> <out.json>
import sys, json, glob, os
atlas = sys.argv[1]; out = sys.argv[2]
sys.path.insert(0, atlas)
import yaml
from atlas.record import uid, norm_url
from atlas.datasets import PINNED_IDS
recs = {}
for path in sorted(glob.glob(os.path.join(atlas, "vocab/seeds/*.yaml"))):
    doc = yaml.safe_load(open(path)); d = doc.get("defaults") or {}
    for s in doc.get("sources") or []:
        if s.get("kind") != "record": continue
        country = s.get("country", d.get("country", ""))
        eps = s.get("endpoints") or []
        if not eps: continue
        if s["id"] in PINNED_IDS: rid = PINNED_IDS[s["id"]]
        else:
            protos = {e["protocol"] for e in eps}
            if {"geojson", "landing"} <= protos:
                i = [e["protocol"] for e in eps].index("landing")
            else: i = 0
            rid = uid(norm_url(eps[i]["url"]), f"{s['id']}:{i}")
        info = (eps[0].get("info") or {})
        recs[s["id"]] = {"atlas_id": rid, "file": os.path.basename(path), "country": country, "title": s.get("title"),
            "publisher": s.get("publisher"), "licence": s.get("licence"), "bbox": s.get("bbox"),
            "nation": info.get("nation"), "info": {k: v for k, v in info.items() if k.endswith("_field") or k in ("nation", "completeness", "completeness_note", "units")}}
import subprocess
commit = subprocess.run(["git", "-C", atlas, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
json.dump({"atlas_commit": commit, "records": recs}, open(out, "w"), indent=1, ensure_ascii=False)
print(len(recs))
