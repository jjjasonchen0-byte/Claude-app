#!/bin/bash
# Advert 2's final renders (SPEC-2.md), in chunks: the picture once, then the two soundtracks (with and
# without the music), mastered and muxed into the two deliverables.
#   ./render2.sh          → out/meet-ad2.mp4, out/meet-ad2-nobgm.mp4
#   ./render2.sh 0 2      redo only chunks 0 and 2 (then the soundtracks and the mux)
# The project is bundled once at the start, so editing the source while it renders changes nothing.
set -e
cd "$(dirname "$0")"
CHUNKS=out/chunks-ad2
BUNDLE=out/bundle-ad2
mkdir -p "$CHUNKS"
rm -rf "$BUNDLE"
npx remotion bundle src/index.ts --out-dir="$BUNDLE" --log=error
TOTAL=$(npx remotion compositions "$BUNDLE" 2>/dev/null | awk '$1 == "MeetAd2" {print $4; exit}')
SIZE=300
N=$(( (TOTAL + SIZE - 1) / SIZE ))
for ((i = 0; i < N; i++)); do
  if [ $# -gt 0 ] && [[ " $* " != *" $i "* ]]; then continue; fi
  a=$((i * SIZE)); b=$((a + SIZE - 1)); [ $b -ge $TOTAL ] && b=$((TOTAL - 1))
  echo "chunk $i: frames $a-$b"
  npx remotion render "$BUNDLE" MeetAd2 "$CHUNKS/part$i.mp4" --frames=$a-$b --concurrency=2 --muted --log=error --timeout=240000
done
ls "$CHUNKS"/part*.mp4 | sort -V | sed "s/^/file /; s#$CHUNKS/#./#" > "$CHUNKS/list.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$CHUNKS/list.txt" -c copy out/picture-ad2.mp4
echo "frames: $(ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames -of csv=p=0 out/picture-ad2.mp4) of $TOTAL"
echo "soundtracks"
npx remotion render "$BUNDLE" MeetAd2Sound out/sound-ad2-bgm.wav --codec=wav --log=error --timeout=120000
npx remotion render "$BUNDLE" MeetAd2Sound out/sound-ad2-nobgm.wav --codec=wav --props='{"bgm":false}' --log=error --timeout=120000
# Mastered for social feeds: the music version raised to about -14 LUFS (a limiter holding peaks under
# -1 dBTP); the version without music gets the same gain, so the effects sit at the same level in both.
I=$(ffmpeg -hide_banner -i out/sound-ad2-bgm.wav -af ebur128=peak=true -f null - 2>&1 | awk '/^ +I:/ {v=$2} END {print v}')
GAIN=$(python3 -c "print(round(-14 - ($I), 2))")
echo "loudness $I LUFS, gain $GAIN dB"
for v in bgm nobgm; do
  name=meet-ad2; [ $v = nobgm ] && name=meet-ad2-nobgm
  ffmpeg -v error -y -i out/picture-ad2.mp4 -i "out/sound-ad2-$v.wav" -map 0:v -map 1:a -c:v copy \
    -af "volume=${GAIN}dB,alimiter=limit=0.85:attack=4:release=60:level=false" -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "out/$name.mp4"
done
ls -la out/meet-ad2.mp4 out/meet-ad2-nobgm.mp4
