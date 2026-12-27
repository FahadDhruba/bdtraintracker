#!/usr/bin/env bash
# Download Bangladesh railway lines, stations and borders from OpenStreetMap.
# Public Overpass servers are often busy, so each query is tried several times.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache/bd
cd .cache/bd
BOX=20.5,88.0,26.7,92.75
SERVERS=(overpass.private.coffee overpass.kumi.systems overpass-api.de maps.mail.ru/osm/tools/overpass)

complete() {
  python3 - "$1" <<'PY'
import json, sys
try:
    data = json.load(open(sys.argv[1], encoding='utf-8'))
except ValueError:
    sys.exit(1)
sys.exit(0 if data.get('elements') and 'remark' not in data else 1)
PY
}

fetch() {
  for _ in 1 2 3 4 5; do
    for server in "${SERVERS[@]}"; do
      if curl -fsS -m 180 -A 'rail-map-build' --data-urlencode "data=[out:json][timeout:150];$2" \
        -o "$1.part" "https://$server/api/interpreter" && complete "$1.part"; then
        mv "$1.part" "$1.json"
        echo "$1 from $server"
        return
      fi
    done
    sleep 10
  done
  echo "Could not download $1" >&2
  exit 1
}

# Some metre-gauge track is tagged narrow_gauge.
fetch ways "way[railway~'^(rail|narrow_gauge)\$']($BOX);out body geom;"
fetch stations "nwr[railway~'^(station|halt)\$']($BOX);out center tags;"
fetch country "relation(184640);out geom;"
fetch divisions "relation[boundary=administrative][admin_level=4]($BOX);out geom;"
fetch coast "way[natural=coastline](20.3,88.7,23.6,92.6);out geom;"

# Public-domain land and border lines for the countries around Bangladesh.
for name in land admin_0_boundary_lines_land admin_0_countries; do
  file="ne_10m_$name.geojson"
  curl -fsSL --retry 4 -A 'rail-map-build' -o "$file" \
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/$file"
done
