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
# Licences, attribution lines and terms the atlas records by hand (vocab/licence_overrides.yaml), applied by the atlas
# at publish (atlas/licences.py overrides), so the record says what fetch_features answers with. Missed on 7 Dec (step
# b): four AU records kept their seed licence. A rule matches by an endpoint's host and, if given, its layer pattern
# (on "<record id>:<layer>") and url pattern; first match wins; only_if_not_open keeps a licence that's already open.
import re
from urllib.parse import urlsplit
OPEN = re.compile(r"\b(CC[ -]?BY|CC0|Creative Commons|Open Government|Public Domain|Publiek domein)", re.I)
rules = (yaml.safe_load(open(os.path.join(atlas, "vocab/licence_overrides.yaml"))) or {}).get("rules") or []
for path in sorted(glob.glob(os.path.join(atlas, "vocab/seeds/*.yaml"))):
    doc = yaml.safe_load(open(path))
    for s in doc.get("sources") or []:
        if s.get("id") not in recs: continue
        eps = s.get("endpoints") or []
        for r in rules:
            hit = any(urlsplit(e.get("url") or "").netloc.lower() == r["host"]
                      and (not r.get("layers") or re.search(r["layers"], f"{s['id']}:{e.get('layer') or e.get('layer_name') or ''}"))
                      and (not r.get("url") or re.search(r["url"], e.get("url") or "")) for e in eps)
            if not hit: continue
            rec = recs[s["id"]]
            if r.get("licence") and not (r.get("only_if_not_open") and OPEN.search(rec["licence"] or "")):
                rec["licence_seed"], rec["licence"] = rec["licence"], r["licence"]
                # The atlas's curation note (12 Dec split): who read the licence, where, caveats. Kept apart from the
                # licence so it never reads as licence text, and never printed where a person reads the licence.
                if r.get("licence_note"): rec["licence_note"] = " ".join(str(r["licence_note"]).split())
            for k in ("attribution", "terms"):
                if r.get(k): rec[k] = " ".join(str(r[k]).split())
            break
import subprocess
commit = subprocess.run(["git", "-C", atlas, "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
# Kept to the records map.json names (it sits beside this script), sorted, so a refresh shows only what changed.
named = set(json.dumps(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "map.json")))).split('"'))
recs = {k: recs[k] for k in sorted(recs) if k in named}
about = ("The atlas's curated records named in map.json, as extract-atlas-records.py read them from the atlas repo's vocab/seeds "
         "(id by the atlas's own record_id rule), with the licences, attribution and terms the atlas records by hand "
         "(vocab/licence_overrides.yaml; the seed's own licence kept as licence_seed where one replaced it, and the atlas's curation note as licence_note). Snapshot; regenerate rather than edit.")
json.dump({"about": about, "atlas_commit": commit, "records": recs}, open(out, "w"), indent=1, ensure_ascii=False)
print(len(recs))
