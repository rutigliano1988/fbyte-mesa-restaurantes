# Anuncio de Mesa (30 s)

Vídeo hecho con [Remotion](https://www.remotion.dev/). Es un proyecto aparte de la web: tiene su propio `package.json` y queda fuera del `typecheck` y del `lint` de la raíz.

- `src/config.ts`: textos, colores y tiempos. Para cambiar una frase, empieza por aquí.
- `src/scenes.tsx`: las seis escenas. `src/Root.tsx`: formatos (`v` vertical, `s` cuadrado, `h` horizontal) y arranques (`a`, `b`).
- `audio.py`: música y efectos, compuestos por código (Python con numpy).
- `audio_voz.py`: coloca la locución y baja la música mientras suena.

## Generar los vídeos

Hacen falta Node, Python con numpy y ffmpeg.

```bash
npm ci
```

```bash
./montar.sh
```

Los vídeos salen en `final/`. Remotion descarga su navegador la primera vez; para usar otro, define `CHROME_PATH`.

## La voz no está aquí

La grabación suelta no se sube porque el repositorio es público. Para montar la versión con locución, descarga la toma de ElevenLabs y guárdala como `voz/t1.mp3`. Sin ese archivo, los vídeos salen solo con música. Si la toma es otra, hay que ajustar los tiempos de corte en `audio_voz.py`.

## Licencias

- Remotion es gratuito para empresas de hasta tres personas; con más, hace falta licencia.
- Las fotos son las de la demo: ver `src/lib/demo/assets/CREDITOS.md` en la raíz.
- Los datos de Casa Candela y sus clientes son inventados.
