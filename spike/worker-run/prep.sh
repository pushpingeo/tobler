#!/bin/bash
# Copies what a screen reads into ./public, the Worker's static assets (the spike only).
set -e
cd "$(dirname "$0")"
rm -rf public && mkdir -p public/eval/replay public/data
cp -r ../../catalogue ../../skills public/
cp -r ../../data/ref public/data/
cp ../../eval/replay/sites.json public/eval/replay/
for d in ../../eval/replay/R*/; do id=$(basename "$d"); mkdir -p "public/eval/replay/$id"; cp "$d/site.geojson" "public/eval/replay/$id/"; done
du -sh public
