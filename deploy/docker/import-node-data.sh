#!/usr/bin/env bash
# Import a stopped Node installation into an EMPTY Book Nest volume only.
set -euo pipefail
source_dir=$(realpath "${1:?Usage: import-node-data.sh /absolute/path/to/old/.data [target-volume]}")
volume_name=${2:-booknest_data}
if [[ ! -d "$source_dir" || ( ! -f "$source_dir/content.json" && ! -f "$source_dir/catalog.sqlite" ) ]]; then
  echo 'Source must be a stopped Book Nest Node .data directory.' >&2
  exit 1
fi
if [[ -f "$source_dir/catalog.db" && ! -f "$source_dir/catalog.sqlite" ]]; then
  echo 'LiteDB cannot be imported as SQLite. Keep the IIS backup and migrate content/images separately.' >&2
  exit 1
fi
if [[ -n "$(docker ps --filter "volume=$volume_name" --format '{{.ID}}')" ]]; then
  echo 'Stop only Book Nest containers using the target volume before importing.' >&2
  exit 1
fi
docker image inspect thebooknest:local >/dev/null
docker volume create "$volume_name" >/dev/null
docker run --rm --network none --user 0:0 --read-only \
  --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE \
  --mount "type=volume,src=$volume_name,dst=/data" \
  --mount "type=bind,src=$source_dir,dst=/source,readonly" \
  --entrypoint sh thebooknest:local -ec '
    if [ -n "$(find /data -mindepth 1 -maxdepth 1 -print -quit)" ]; then
      echo "Target volume is not empty; existing data was preserved." >&2
      exit 1
    fi
    umask 077
    cp -R --no-preserve=ownership,timestamps,mode /source/. /data/
    chown -R 1000:1000 /data
  '
printf 'Imported data into %s. Start the Book Nest Compose project.\n' "$volume_name"
