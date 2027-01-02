#!/bin/bash
# Advert 3 ("Every trip at once", SPEC-3.md): the picture in chunks, the soundtrack, mastered to about -14 LUFS → out/meet-ad3.mp4.
#   ./render3.sh        all of it          ./render3.sh 0 2   redo only chunks 0 and 2 (then the sound and the mux; ONLY_CHUNKS=1 stops before that)
set -e
cd "$(dirname "$0")"
CHUNKS=out/chunks-ad3; BUNDLE=out/bundle-ad3; mkdir -p "$CHUNKS"; rm -rf "$BUNDLE"
# (the bundle links to public/ instead of copying its gigabyte of frames)
mkdir -p out/empty; npx remotion bundle src/index.ts --out-dir="$BUNDLE" --public-dir=out/empty --log=error; rm -rf "$BUNDLE/public"; ln -s "$PWD/public" "$BUNDLE/public"
TOTAL=$(npx remotion compositions "$BUNDLE" 2>/dev/null | awk '$1 == "MeetAd3" {print $4; exit}')
# (chunk 3 is the phone's part: it needs none of the 3D frames)
STARTS=(0 300 600 845 1038); N=${#STARTS[@]}
for ((i = 0; i < N; i++)); do
  if [ $# -gt 0 ] && [[ " $* " != *" $i "* ]]; then continue; fi
  a=${STARTS[$i]}; z=$(( ${STARTS[$((i + 1))]:-$TOTAL} - 1 ))
  echo "chunk $i: frames $a-$z"
  npx remotion render "$BUNDLE" MeetAd3 "$CHUNKS/part$i.mp4" --frames=$a-$z --concurrency=${JOBS:-3} --muted --crf=19 --log=error --timeout=240000
done
[ -n "$ONLY_CHUNKS" ] && exit 0
for ((i = 0; i < N; i++)); do echo "file './part$i.mp4'"; done > "$CHUNKS/list.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$CHUNKS/list.txt" -c copy out/picture-ad3.mp4
echo "frames: $(ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames -of csv=p=0 out/picture-ad3.mp4) of $TOTAL"
npx remotion render "$BUNDLE" MeetAd3Sound out/sound-ad3.wav --codec=wav --log=error --timeout=120000
I=$(ffmpeg -hide_banner -i out/sound-ad3.wav -af ebur128=peak=true -f null - 2>&1 | awk '/^ +I:/ {v=$2} END {print v}')
GAIN=$(python3 -c "print(round(-14 - ($I), 2))"); echo "loudness $I LUFS, gain $GAIN dB"
ffmpeg -v error -y -i out/picture-ad3.mp4 -i out/sound-ad3.wav -map 0:v -map 1:a -c:v copy -af "volume=${GAIN}dB,alimiter=limit=0.85:attack=4:release=60:level=false" -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart out/meet-ad3.mp4
ls -la out/meet-ad3.mp4
