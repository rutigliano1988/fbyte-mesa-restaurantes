import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Audio, Composition, continueRender, delayRender, interpolate, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {C, FPS, S, TOTAL} from './config';
import {FmtProvider, LAY, ease, type Fmt} from './lib';
import {Book, End, Hook, Menu, Panel, Web} from './scenes';
import {QR} from './qr';
import {Sabado} from './sabado';

const Bg: React.FC<{fmt: Fmt}> = ({fmt}) => {
  const f = useCurrentFrame();
  const l = LAY[fmt];
  // Una sola mancha de marca que viaja de escena en escena (paralaje suave).
  const stops: [number, number, number, number][] = [[0, 0.8, 0.62, 0], [180, 0.2, 0.78, 8], [720, 0.75, 0.7, -8], [1080, 0.3, 0.6, 6], [1320, 0.7, 0.75, -6], [1560, 0.45, 0.85, 4]];
  let x = stops[0][1], y = stops[0][2], r = stops[0][3];
  for (let i = 1; i < stops.length; i++) { const k = ease(f, stops[i][0] - 14, stops[i][0] + 34); x += (stops[i][1] - x) * k; y += (stops[i][2] - y) * k; r += (stops[i][3] - r) * k; }
  const d = Math.max(l.W, l.H) * 0.72;
  return (
    <AbsoluteFill style={{background: C.paper}}>
      <div style={{position: 'absolute', left: x * l.W - d / 2, top: y * l.H - d / 2 + Math.sin(f / 80) * 10, width: d, height: d, background: C.peachSoft, borderRadius: `${d * 0.06}px ${d * 0.3}px ${d * 0.3}px ${d * 0.3}px`, transform: `rotate(${r}deg)`}} />
    </AbsoluteFill>
  );
};

const Ad: React.FC<{fmt: Fmt; hook: 'a' | 'b'}> = ({fmt, hook}) => {
  const f = useCurrentFrame();
  const [h] = useState(() => delayRender('Fuente Archivo'));
  useEffect(() => {
    const font = new FontFace('Archivo', `url('${staticFile('archivo.woff2')}') format('woff2')`, {weight: '100 900'});
    font.load().then(() => { document.fonts.add(font); continueRender(h); });
  }, [h]);
  const on = (s: readonly [number, number] | readonly number[]) => f >= s[0] - 6 && f < s[1];
  return (
    <FmtProvider value={fmt}>
      <AbsoluteFill style={{fontFamily: 'Archivo', color: C.ink, overflow: 'hidden'}}>
        <Bg fmt={fmt} />
        {on(S.hook) && <Hook variant={hook} />}
        {on(S.book) && <Book />}
        {on(S.menu) && <Menu qr={QR} />}
        {on(S.web) && <Web />}
        {on(S.panel) && <Panel />}
        {f >= S.end[0] - 6 && <End />}
      </AbsoluteFill>
      <Audio src={staticFile('audio.wav')} />
    </FmtProvider>
  );
};

const Root: React.FC = () => (
  <>
    {(['v', 's', 'h'] as Fmt[]).flatMap((fmt) => (['a', 'b'] as const).map((hook) => (
      <Composition key={fmt + hook} id={`mesa-${fmt}-${hook}`} component={Ad} durationInFrames={TOTAL} fps={FPS} width={LAY[fmt].W} height={LAY[fmt].H} defaultProps={{fmt, hook}} />
    )))}
    <Composition id="sabado-noche" component={Sabado} durationInFrames={TOTAL} fps={FPS} width={LAY.v.W} height={LAY.v.H} />
  </>
);
registerRoot(Root);
