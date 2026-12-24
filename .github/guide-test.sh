#!/usr/bin/env bash
# Runs the commands in START.md exactly as written, the way a normal Claude chat would: photos only, read-only upload folder.
set -euo pipefail
G="$PWD/START.md"; U=/mnt/user-data/uploads
block() { awk -v n="$1" '/^```bash/{i++; on=(i==n); next} /^```/{on=0} on' "$G" | sed "s#\"/path/one.jpg\" \"/path/two.mov\"#$U/*#"; }
sudo mkdir -p $U; sudo chmod 777 $U
i=0; for f in hero-real.jpg expo.jpg ind-fnb.jpg; do i=$((i+1)); curl -sf --retry 4 -m 30 -o "$U/image $i.jpg" https://iioday.vimigo.io/assets/img-light/$f; done
sudo chmod 555 $U; cd ~
s=$(date +%s); timeout 20 bash -c "$(block 1)"; [ $(( $(date +%s) - s )) -lt 5 ] || { echo "setup blocked the chat"; exit 1; }
timeout 200 bash -c "$(block 2)"; [ -f ~/iio-video/.ready ] || { echo "setup never finished"; exit 1; }
timeout 100 bash -c "$(block 3)" | tee look.txt; [ "$(grep -c ' photo ' look.txt)" = 3 ] || { echo "photos missing"; exit 1; }
echo '{"title":"BIG DAY","words":["REAL TALK","NEW IDEAS","BOLD MOVES","NEXT UP"],"caption":"Test","order":[1,2,3]}' > ~/iio-video/words.json
s=$(date +%s); timeout 20 bash -c "$(block 4)"; [ $(( $(date +%s) - s )) -lt 5 ] || { echo "video step blocked the chat"; exit 1; }
for i in $(seq 8); do timeout 40 bash -c "$(block 5)" | tee last.txt; grep -qE 'DONE|PROBLEM' last.txt && break; done
grep -q DONE last.txt; test "$(stat -c %s ~/iio-video/out/video.mp4)" -gt 1000000
# lost workspace: setup must come back by itself
rm -rf ~/iio-video ~/iio-setup.log; timeout 200 bash -c "$(block 2)"; [ -f ~/iio-video/.ready ]; echo "GUIDE OK"
