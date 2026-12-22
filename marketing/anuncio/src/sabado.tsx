import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Easing, Freeze, OffthreadVideo, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {C, FPS} from './config';
import {FmtProvider, ease, leave, pop} from './lib';
import {Book, End, Menu, Panel, Web} from './scenes';
import {QR} from './qr';
import {BAR, TEL} from './quads';

const cl = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const W = 1080, H = 1920;
/** Cortes del montaje, en fotogramas. */
const K = {tel: 240, cam: 420, mesa: 650, calma: 1250, fin: 1548};

/* ───────── Pantalla de llamada encajada en el móvil del plano ───────── */
const SW = 568, SH = 1180;
const homography = (q: number[][]) => {
  // Rectángulo SW×SH → cuadrilátero (arriba-izq, arriba-dcha, abajo-dcha, abajo-izq).
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return `matrix3d(${a / SW},${d / SW},0,${g / SW},${b / SH},${e / SH},0,${h / SH},0,0,1,0,${x0},${y0},0,1)`;
};
const Tel = () => <path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.2.4 2.4.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.4.6 3.6.1.3 0 .7-.2 1z" />;
const Llamada: React.FC<{q: number[][]; blur: number}> = ({q, blur}) => {
  const f = useCurrentFrame();
  return (
    <div style={{position: 'absolute', inset: 0, filter: `blur(${blur}px)`}}>
      <div style={{position: 'absolute', left: 0, top: 0, width: SW, height: SH, transformOrigin: '0 0', transform: homography(q)}}>
        <div style={{position: 'absolute', inset: -9, background: '#04060c', borderRadius: 84}} />
        <div style={{position: 'absolute', inset: 0, borderRadius: 76, overflow: 'hidden', background: `linear-gradient(180deg, #2a51c4, ${C.navy} 45%, #0d1a45)`, color: '#fff', textAlign: 'center'}}>
          <div style={{position: 'absolute', top: 16, left: '50%', width: 170, height: 40, marginLeft: -85, borderRadius: 24, background: '#04060c'}} />
          <div style={{marginTop: 120, fontSize: 48, fontWeight: 700, color: C.peach}}>Llamada entrante</div>
          <div style={{marginTop: 10, fontSize: 78, fontWeight: 850, letterSpacing: '-.03em', lineHeight: 1.02}}>Número<br />desconocido</div>
          <div style={{position: 'relative', width: 210, height: 210, margin: '90px auto 0'}}>
            {[0, 20, 40].map((d) => { const k = ((f + d) % 60) / 60; return <div key={d} style={{position: 'absolute', inset: 0, borderRadius: 999, border: `9px solid ${C.orange}`, opacity: 1 - k, transform: `scale(${1 + k * 0.9})`}} />; })}
            <div style={{position: 'absolute', inset: 0, borderRadius: 999, background: C.orange, display: 'grid', placeItems: 'center'}}><svg width="112" height="112" viewBox="0 0 24 24" fill="#fff"><Tel /></svg></div>
          </div>
          <div style={{position: 'absolute', left: 60, right: 60, bottom: 84, display: 'flex', justifyContent: 'space-between'}}>
            {['#d93a2f', '#25a55a'].map((c, i) => <div key={c} style={{width: 168, height: 168, borderRadius: 999, background: c, display: 'grid', placeItems: 'center'}}><svg width="88" height="88" viewBox="0 0 24 24" fill="#fff" style={{transform: i ? undefined : 'rotate(135deg)'}}><Tel /></svg></div>)}
          </div>
          <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(115deg, rgba(255,214,160,.20), rgba(255,214,160,0) 38%)'}} />
        </div>
      </div>
    </div>
  );
};

/* ───────── Planos ───────── */
const Plano: React.FC<{src: string; dur: number; z?: [number, number]; o?: string; rate?: number; children?: React.ReactNode}> = ({src, dur, z = [1, 1.04], o = '50% 50%', rate = 1, children}) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{transform: `scale(${interpolate(f, [0, dur], z, {...cl, easing: Easing.inOut(Easing.sin)})})`, transformOrigin: o}}>
      <OffthreadVideo src={staticFile(src)} muted playbackRate={rate} style={{width: W, height: H}} />
      {children}
    </AbsoluteFill>
  );
};
/** Vibra 0,62 s de cada segundo, igual que el zumbido del audio. */
const vib = (f: number) => ((f % 60) < 37 ? {x: Math.sin(f * 2.3) * 3.4, y: Math.cos(f * 2.9) * 1.8} : {x: 0, y: 0});
const PlanoBar = () => {
  const f = useCurrentFrame();
  const i = Math.min(BAR.length - 1, Math.floor((f / FPS) * 24 + 1e-6));
  return <Plano src="plano-1-bar.mp4" dur={240} z={[1, 1.045]}><Llamada q={BAR[i]} blur={2.6} /></Plano>;
};
const CUERPO = 'polygon(322px 1180px, 340px 1172px, 575px 1150px, 602px 1160px, 818px 1362px, 824px 1392px, 812px 1436px, 470px 1482px, 446px 1468px, 326px 1262px)';
const PlanoTel = () => {
  const f = useCurrentFrame();
  const v = vib(f);
  return (
    <Plano src="plano-2-telefono.mp4" dur={180} z={[1.05, 1.14]} o="50% 66%">
      <AbsoluteFill style={{transform: `translate(${v.x}px, ${v.y}px)`}}>
        <AbsoluteFill style={{clipPath: CUERPO}}><OffthreadVideo src={staticFile('plano-2-telefono.mp4')} muted style={{width: W, height: H}} /></AbsoluteFill>
        <Llamada q={TEL} blur={0.5} />
      </AbsoluteFill>
    </Plano>
  );
};

/* ───────── Rótulos sobre imagen ───────── */
type P = [string, number]; // palabra y segundo en que se dice
const Rotulo: React.FC<{lines: P[][]; from: number; to: number; y: number; size?: number}> = ({lines, from, to, y, size = 118}) => {
  const f = useCurrentFrame();
  if (f < from || f >= to) return null;
  const x = leave(f, to - 10, 10);
  return (
    <div style={{position: 'absolute', left: 80, top: y, opacity: 1 - x, transform: `translateY(${-24 * x}px)`, color: '#fff', fontWeight: 860, fontSize: size, lineHeight: 1.03, letterSpacing: '-.035em', textShadow: '0 3px 10px rgba(0,0,0,.55), 0 8px 46px rgba(0,0,0,.6)'}}>
      {lines.map((l, i) => (
        <div key={i} style={{whiteSpace: 'nowrap'}}>
          {l.map(([w, t], j) => { const p = pop(f, t * FPS - 4, 15); return <span key={j} style={{display: 'inline-block', marginRight: '.21em', opacity: Math.min(1, p * 1.8), transform: `translateY(${(1 - p) * 46}px)`}}>{w}</span>; })}
        </div>
      ))}
    </div>
  );
};
const Sombra: React.FC<{abajo?: boolean}> = ({abajo}) => <AbsoluteFill style={{background: abajo ? 'linear-gradient(0deg, rgba(6,8,18,.72) 8%, rgba(6,8,18,.5) 30%, rgba(6,8,18,0) 52%)' : 'linear-gradient(180deg, rgba(6,8,18,.6), rgba(6,8,18,.36) 24%, rgba(6,8,18,0) 40%)'}} />;

/* ───────── Mesa: las escenas del anuncio animado, a otro ritmo ───────── */
const Ritmo: React.FC<{a: number; b: number; k: [number, number][]; children: React.ReactNode}> = ({a, b, k, children}) => {
  const f = useCurrentFrame();
  if (f < a || f >= b) return null;
  const g = interpolate(f, k.map((p) => p[0]), k.map((p) => p[1]), {extrapolateLeft: 'extend', extrapolateRight: 'extend'});
  const x = leave(f, b - 15, 15);
  return <AbsoluteFill style={{transform: `translateY(${-H * 1.02 * x}px)`}}><Freeze frame={g}>{children}</Freeze></AbsoluteFill>;
};
const Fondo = () => {
  const f = useCurrentFrame();
  const st: [number, number, number, number][] = [[K.mesa, 0.2, 0.78, 8], [964, 0.75, 0.7, -8], [1058, 0.3, 0.6, 6], [1152, 0.7, 0.75, -6], [K.fin, 0.45, 0.85, 4]];
  let [, x, y, r] = st[0];
  for (const s of st.slice(1)) { const k = ease(f, s[0] - 10, s[0] + 26); x += (s[1] - x) * k; y += (s[2] - y) * k; r += (s[3] - r) * k; }
  const d = H * 0.72;
  return <AbsoluteFill style={{background: C.paper}}><div style={{position: 'absolute', left: x * W - d / 2, top: y * H - d / 2 + Math.sin(f / 80) * 10, width: d, height: d, background: C.peachSoft, borderRadius: `${d * 0.06}px ${d * 0.3}px ${d * 0.3}px ${d * 0.3}px`, transform: `rotate(${r}deg)`}} /></AbsoluteFill>;
};
/** Se abre en círculo, con un aro naranja por delante. */
const Abre: React.FC<{at: number; x: number; y: number; children: React.ReactNode; aro?: boolean}> = ({at, x, y, children, aro = true}) => {
  const f = useCurrentFrame();
  if (f < at) return null;
  const e = Easing.bezier(0.6, 0, 0.25, 1);
  const r = (d: number) => interpolate(f, [at + d, at + d + 30], [0, 2250], {...cl, easing: e});
  return (
    <>
      {aro && f < at + 32 && <AbsoluteFill style={{background: C.orange, clipPath: `circle(${r(0)}px at ${x}px ${y}px)`}} />}
      <AbsoluteFill style={f < at + 36 ? {clipPath: `circle(${r(aro ? 5 : 0)}px at ${x}px ${y}px)`} : undefined}>{children}</AbsoluteFill>
    </>
  );
};

/** Anuncio «Sábado noche»: planos realistas + pantallas de Mesa. Solo vertical. */
export const Sabado: React.FC = () => {
  const f = useCurrentFrame();
  const [h] = useState(() => delayRender('Fuente Archivo'));
  useEffect(() => {
    const font = new FontFace('Archivo', `url('${staticFile('archivo.woff2')}') format('woff2')`, {weight: '100 900'});
    font.load().then(() => { document.fonts.add(font); continueRender(h); });
  }, [h]);
  return (
    <FmtProvider value="v">
      <AbsoluteFill style={{fontFamily: 'Archivo', color: C.ink, background: '#000', overflow: 'hidden'}}>
        <Sequence durationInFrames={K.tel}><PlanoBar /></Sequence>
        <Sequence from={K.tel} durationInFrames={K.cam - K.tel}><PlanoTel /></Sequence>
        <Sequence from={K.cam} durationInFrames={K.mesa + 36 - K.cam}><Plano src="plano-3-camarero.mp4" dur={266} z={[1.02, 1.07]} o="50% 25%" /></Sequence>
        {f < K.cam && <Sombra />}
        {f >= K.cam && f < K.mesa + 36 && <Sombra abajo />}
        <Rotulo from={0} to={104} y={236} lines={[[['Sábado', 0.15]], [['por', 0.71], ['la', 0.8], ['noche.', 0.95]]]} />
        <Rotulo from={104} to={K.tel} y={236} lines={[[['El', 1.84], ['bar,', 2.1]], [['hasta', 2.87], ['arriba.', 3.27]]]} />
        <Rotulo from={K.tel} to={K.cam} y={236} lines={[[['Y', 4.35], ['el', 4.43], ['teléfono,', 4.6]], [['sonando.', 5.7]]]} />
        <Rotulo from={K.cam} to={K.mesa + 20} y={1180} size={104} lines={[[['¿Lo', 7.6], ['coges…', 7.82]], [['o', 8.9], ['sirves', 9.2]], [['la', 9.5], ['mesa?', 9.62]]]} />

        {f < K.calma + 40 && (
          <Abre at={K.mesa} x={540} y={1000}>
            <Fondo />
            <Ritmo a={K.mesa} b={976} k={[[650, 188], [806, 424], [864, 486], [910, 534], [976, 640]]}><Book second={['Te llega al panel.']} /></Ritmo>
            <Ritmo a={966} b={1068} k={[[966, 712], [1068, 838]]}><Menu qr={QR} title={['Carta con QR.']} /></Ritmo>
            <Ritmo a={1058} b={1160} k={[[1058, 1074], [1160, 1204]]}><Web /></Ritmo>
            <Ritmo a={1150} b={1400} k={[[1150, 1312], [1290, 1482]]}><Panel title={['Sin comisiones', 'por reserva.']} /></Ritmo>
          </Abre>
        )}

        {f < K.fin + 40 && (
          <Abre at={K.calma} x={540} y={1100}>
            <Sequence from={K.calma} durationInFrames={K.fin + 36 - K.calma}><Plano src="plano-4-calma.mp4" dur={330} z={[1.0, 1.06]} o="50% 40%" rate={0.88} /></Sequence>
            <Sombra />
            <Rotulo from={K.calma} to={K.fin + 20} y={210} size={132} lines={[[['Tú,', 22.1], ['a', 22.7], ['lo', 22.8], ['tuyo.', 22.95]]]} />
          </Abre>
        )}

        <Abre at={K.fin} x={150} y={330}><Fondo /><End /></Abre>
      </AbsoluteFill>
    </FmtProvider>
  );
};
