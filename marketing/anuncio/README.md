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

## «Sábado noche» (versión realista)

Vertical, 30 s: cuatro planos de vídeo generados con IA y, en medio, las pantallas del anuncio animado a otro ritmo.

- `src/sabado.tsx`: montaje, rótulos y la llamada encajada en la pantalla del móvil. Los cortes están en `K`.
- `src/quads.ts`: dónde está la pantalla del móvil en cada plano. Lo genera `seguimiento.py`; solo hay que repetirlo si cambian los planos.
- `audio_sabado.py`: ambiente de bar, música, efectos y locución.

Faltan cuatro planos y la voz, que no se suben. Descárgalos de ElevenLabs y guárdalos así: `public/plano-1-bar.mp4`, `public/plano-2-telefono.mp4`, `public/plano-3-camarero.mp4`, `public/plano-4-calma.mp4` y `voz/sabado.mp3`. Después:

```bash
./montar-sabado.sh
```

Las personas de los planos no existen. Al publicarlo en redes, márcalo como contenido hecho con IA.

## La voz no está aquí

La grabación suelta no se sube porque el repositorio es público. Para montar la versión con locución, descarga la toma de ElevenLabs y guárdala como `voz/t1.mp3`. Sin ese archivo, los vídeos salen solo con música. Si la toma es otra, hay que ajustar los tiempos de corte en `audio_voz.py`.

## Licencias

- Remotion es gratuito para empresas de hasta tres personas; con más, hace falta licencia.
- Las fotos son las de la demo: ver `src/lib/demo/assets/CREDITOS.md` en la raíz.
- Los datos de Casa Candela y sus clientes son inventados.
