#!/bin/bash
# Advert 2 ("Tug of war", SPEC-2.md): the picture in chunks (a failure costs one chunk), the soundtrack,
# mastered to about -14 LUFS and muxed → out/meet-ad2.mp4.
#   ./render2.sh          all of it
#   ./render2.sh 0 2      redo only chunks 0 and 2 (then the soundtrack and the mux)
#   NOBGM=1 ./render2.sh  also the version without the music (out/meet-ad2-nobgm.mp4)
#   CITY=sydney ./render2.sh   the Sydney cut (src/ad2/city.ts) → out/meet-ad2-sydney.mp4
set -e
cd "$(dirname "$0")"
SUF=; [ -n "$CITY" ] && SUF=-$CITY
PROPS="{\"city\":\"${CITY:-nyc}\"}"; PROPS_NOBGM="{\"city\":\"${CITY:-nyc}\",\"bgm\":false}"
CHUNKS=out/chunks-ad2$SUF
BUNDLE=out/bundle-ad2$SUF
mkdir -p "$CHUNKS"
rm -rf "$BUNDLE"
npx remotion bundle src/index.ts --out-dir="$BUNDLE" --log=error
TOTAL=$(npx remotion compositions "$BUNDLE" --props="$PROPS" 2>/dev/null | awk '$1 == "MeetAd2" {print $4; exit}')
SIZE=300
N=$(( (TOTAL + SIZE - 1) / SIZE ))
for ((i = 0; i < N; i++)); do
  if [ $# -gt 0 ] && [[ " $* " != *" $i "* ]]; then continue; fi
  a=$((i * SIZE)); b=$((a + SIZE - 1)); [ $b -ge $TOTAL ] && b=$((TOTAL - 1))
  echo "chunk $i: frames $a-$b"
  npx remotion render "$BUNDLE" MeetAd2 "$CHUNKS/part$i.mp4" --frames=$a-$b --props="$PROPS" --concurrency=3 --muted --log=error --timeout=240000
done
ls "$CHUNKS"/part*.mp4 | sort -V | sed "s/^/file /; s#$CHUNKS/#./#" > "$CHUNKS/list.txt"
ffmpeg -v error -y -f concat -safe 0 -i "$CHUNKS/list.txt" -c copy out/picture-ad2$SUF.mp4
echo "frames: $(ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames -of csv=p=0 out/picture-ad2$SUF.mp4) of $TOTAL"
echo "soundtrack"
npx remotion render "$BUNDLE" MeetAd2Sound out/sound-ad2$SUF-bgm.wav --codec=wav --props="$PROPS" --log=error --timeout=120000
VERSIONS=bgm
if [ "$NOBGM" = 1 ]; then VERSIONS="bgm nobgm"; npx remotion render "$BUNDLE" MeetAd2Sound out/sound-ad2$SUF-nobgm.wav --codec=wav --props="$PROPS_NOBGM" --log=error --timeout=120000; fi
I=$(ffmpeg -hide_banner -i out/sound-ad2$SUF-bgm.wav -af ebur128=peak=true -f null - 2>&1 | awk '/^ +I:/ {v=$2} END {print v}')
GAIN=$(python3 -c "print(round(-14 - ($I), 2))")
echo "loudness $I LUFS, gain $GAIN dB"
for v in $VERSIONS; do
  name=meet-ad2$SUF; [ $v = nobgm ] && name=meet-ad2$SUF-nobgm
  ffmpeg -v error -y -i out/picture-ad2$SUF.mp4 -i "out/sound-ad2$SUF-$v.wav" -map 0:v -map 1:a -c:v copy \
    -af "volume=${GAIN}dB,alimiter=limit=0.85:attack=4:release=60:level=false" -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "out/$name.mp4"
done
ls -la out/meet-ad2$SUF.mp4
