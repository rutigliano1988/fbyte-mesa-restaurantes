#!/usr/bin/env bash
# Genera final/mesa-sabado-noche.mp4. Necesita los planos y la voz (ver README).
set -euo pipefail
cd "$(dirname "$0")"
for f in public/plano-{1-bar,2-telefono,3-camarero,4-calma}.mp4 voz/sabado.mp3; do
  [ -f "$f" ] || { echo "Falta $f (ver README)"; exit 1; }
done
mkdir -p out final
python3 audio_sabado.py
ffmpeg -loglevel error -y -i voz/mix-sabado.wav -af "loudnorm=I=-14:TP=-1:LRA=9,aresample=48000" voz/final-sabado.wav
node render.mjs bundle
node render.mjs sabado-noche 0 1799 out/sabado-noche.mp4 4 "$PWD/.bundle"
ffmpeg -loglevel error -y -i out/sabado-noche.mp4 -i voz/final-sabado.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -t 30 -movflags +faststart final/mesa-sabado-noche.mp4
