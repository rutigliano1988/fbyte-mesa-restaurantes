#!/usr/bin/env bash
# Genera los cuatro anuncios en final/. Con voz/t1.mp3 (no está en el repositorio) añade la locución.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out final
python3 audio.py
node render.mjs bundle
B="$PWD/.bundle"
node render.mjs mesa-v-a 0 1799 out/vertical-a.mp4 4 "$B"
node render.mjs mesa-v-b 0 1799 out/vertical-b.mp4 4 "$B"
node render.mjs mesa-s-a 0 1799 out/cuadrado.mp4 4 "$B"
node render.mjs mesa-h-a 0 1799 out/horizontal.mp4 4 "$B"
if [ -f voz/t1.mp3 ]; then
  python3 audio_voz.py
  for h in a b; do ffmpeg -loglevel error -y -i "voz/mix-$h.wav" -af "loudnorm=I=-14:TP=-1:LRA=9,aresample=48000" "voz/final-$h.wav"; done
fi
for n in vertical-a vertical-b cuadrado horizontal; do
  h=a; [ "$n" = vertical-b ] && h=b
  pista=public/audio.wav; [ -f "voz/final-$h.wav" ] && pista="voz/final-$h.wav"
  ffmpeg -loglevel error -y -i "out/$n.mp4" -i "$pista" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -t 30 -movflags +faststart "final/mesa-anuncio-$n.mp4"
done
