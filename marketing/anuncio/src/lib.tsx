import React, {createContext, useContext} from 'react';
import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame} from 'remotion';
import {C, FPS} from './config';

export type Fmt = 'v' | 's' | 'h';
export const LAY = {
  v: {W: 1080, H: 1920, hx: 80, hy: 268, hw: 920, max: 112, tag: 34, cx: 540, top: 600, sc: 1},
  s: {W: 1080, H: 1080, hx: 64, hy: 68, hw: 952, max: 84, tag: 28, cx: 540, top: 306, sc: 0.78},
  h: {W: 1920, H: 1080, hx: 110, hy: 540, hw: 740, max: 104, tag: 34, cx: 1370, top: 96, sc: 0.92},
};
const Ctx = createContext<Fmt>('v');
export const FmtProvider = Ctx.Provider;
export const useFmt = () => useContext(Ctx);
export const useLay = () => LAY[useFmt()];

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
/** Entrada con un punto de rebote. */
export const pop = (f: number, at: number, damping = 14) =>
  spring({frame: f - at, fps: FPS, config: {damping, stiffness: 150, mass: 0.8}});
/** 0→1 con ease-in-out. */
export const ease = (f: number, a: number, b: number) => interpolate(f, [a, b], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
/** 0→1 de salida, ease-in. */
export const leave = (f: number, a: number, d = 18) => interpolate(f, [a, a + d], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const press = (f: number, at: number) => interpolate(f, [at - 4, at, at + 6], [1, 0.95, 1], clamp);
export const count = (f: number, a: number, from: number, to: number, d = 60) =>
  Math.round(interpolate(f, [a, a + d], [from, to], {...clamp, easing: Easing.out(Easing.cubic)}));

/** Cámara de la escena: empuje lento con ease. */
export const Camera: React.FC<{from: number; to: number; amount?: number; children: React.ReactNode}> = ({from, to, amount = 0.035, children}) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{transform: `scale(${1 + amount * ease(f, from, to)})`}}>{children}</AbsoluteFill>;
};

/** Escenario de la escena: x centrada en 0, y hacia abajo desde la parte alta. */
export const Stage: React.FC<{children: React.ReactNode; dy?: number}> = ({children, dy = 0}) => {
  const l = useLay();
  return <div style={{position: 'absolute', left: l.cx, top: l.top + dy, width: 0, height: 0, transform: `scale(${l.sc})`, transformOrigin: '0 0'}}>{children}</div>;
};

export const At: React.FC<{x?: number; y?: number; w: number; s?: number; r?: number; o?: number; z?: number; children: React.ReactNode}> = ({x = 0, y = 0, w, s = 1, r = 0, o = 1, z, children}) => (
  <div style={{position: 'absolute', left: x - w / 2, top: y, width: w, transform: `scale(${s}) rotate(${r}deg)`, opacity: o, zIndex: z}}>{children}</div>
);

type Line = {lines: string[]; at: number; color?: string};
/** Titular: palabra a palabra desde abajo, y sale más rápido de lo que entra. */
export const Headline: React.FC<{blocks: Line[]; out: number; tag?: string; tagAt?: number; still?: boolean}> = ({blocks, out, tag, tagAt = 0, still}) => {
  const f = useCurrentFrame();
  const l = useLay();
  const fmt = useFmt();
  const longest = Math.max(...blocks.flatMap((b) => b.lines.map((t) => t.length)));
  const size = Math.min(l.max, l.hw / (longest * 0.535));
  const x = leave(f, out - 16, 16);
  let n = 0;
  return (
    <div style={{position: 'absolute', left: l.hx, top: l.hy, width: l.hw + 60, transform: `translateY(${fmt === 'h' ? '-50%' : '0'}) translateY(${-40 * x}px)`, opacity: 1 - x}}>
      {tag && (
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 14, background: C.peachSoft, border: `4px solid ${C.ink}`, borderRadius: 99, padding: '8px 26px 8px 16px', marginBottom: 22, fontWeight: 800, fontSize: l.tag, transform: `scale(${pop(f, tagAt)})`, transformOrigin: '0 50%'}}>
          <Globe h={l.tag * 1.15} /> {tag}
        </div>
      )}
      {blocks.map((b, bi) => (
        <div key={bi} style={{color: b.color ?? C.ink, fontWeight: 850, fontSize: size, lineHeight: 1.04, letterSpacing: '-0.035em'}}>
          {b.lines.map((t, li) => {
            return (
              <div key={li} style={{whiteSpace: 'nowrap'}}>
                {t.split(' ').map((w, wi) => {
                  const at = b.at + (li * 3 + wi) * 4;
                  n++;
                  const p = still && bi === 0 ? 1 : pop(f, at, 15);
                  return (
                    <span key={wi} style={{display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', padding: '0.02em 0.05em 0.14em 0.02em', margin: '0 0.17em -0.14em -0.02em'}}>
                      <span style={{display: 'inline-block', transform: `translateY(${(1 - p) * 115}%)`}}>{w}</span>
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};

export const Globe: React.FC<{h: number; ring?: string}> = ({h, ring = C.paper}) => (
  <svg viewBox="0 -3 70 65" height={h} style={{display: 'block', flex: 'none'}}>
    <rect x="2" y="4" width="60" height="44" rx="12" fill={C.navy} /><path d="M11 47H28L11 60Z" fill={C.navy} />
    <g fill="#fff" fillRule="evenodd"><path d="M11 13H29V19H19V23H26V29H19V39H11Z" /><path d="M33 13H47Q52 13 52 18V18.5Q52 22 48.5 23Q53.5 24 53.5 30V32Q53.5 39 47 39H33ZM41 19H45Q46.5 19 46.5 20.5V21.5Q46.5 23 45 23H41ZM41 29H46Q47.5 29 47.5 30.5V31.5Q47.5 33 46 33H41Z" /></g>
    <circle cx="60" cy="6" r="6.5" fill={C.orange} stroke={ring} strokeWidth="2.4" />
  </svg>
);

export const card: React.CSSProperties = {background: '#fff', border: `5px solid ${C.ink}`, borderRadius: '10px 30px 30px 30px', boxShadow: `12px 12px 0 ${C.ink}`};

export const PW = 600;
export const Phone: React.FC<{children: React.ReactNode; bg?: string; h?: number}> = ({children, bg = '#fff', h = 1240}) => (
  <div style={{width: PW, height: h, background: C.ink, borderRadius: 84, padding: 16, boxShadow: `16px 16px 0 ${C.orange}`}}>
    <div style={{position: 'relative', width: '100%', height: '100%', borderRadius: 68, overflow: 'hidden', background: bg}}>
      {children}
      <div style={{position: 'absolute', top: 18, left: '50%', width: 150, height: 34, marginLeft: -75, borderRadius: 20, background: '#000', zIndex: 20}} />
    </div>
  </div>
);

type Pt = {x: number; y: number; at: number};
/** Dedo: viaja en arco entre toques, se asienta y marca una onda al tocar. */
export const Finger: React.FC<{pts: Pt[]; from: number; to: number}> = ({pts, from, to}) => {
  const f = useCurrentFrame();
  if (f < from || f > to) return null;
  let i = pts.findIndex((p) => f <= p.at);
  if (i === -1) i = pts.length - 1;
  const b = pts[i];
  const a = i === 0 ? {x: b.x + 190, y: b.y + 320, at: from} : pts[i - 1];
  const start = Math.max(a.at + 6, b.at - 34);
  const t = interpolate(f, [start, b.at - 5], [0, 1], {...clamp, easing: Easing.bezier(0.5, 0, 0.2, 1.08)});
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const cx = (a.x + b.x) / 2 + ((b.y - a.y) / d) * d * 0.15;
  const cy = (a.y + b.y) / 2 - ((b.x - a.x) / d) * d * 0.15;
  const x = (1 - t) ** 2 * a.x + 2 * (1 - t) * t * cx + t * t * b.x;
  const y = (1 - t) ** 2 * a.y + 2 * (1 - t) * t * cy + t * t * b.y;
  const o = Math.min(ease(f, from, from + 10), 1 - ease(f, to - 10, to));
  return (
    <>
      {pts.map((p) => {
        const k = interpolate(f, [p.at, p.at + 24], [0, 1], clamp);
        return k > 0 && k < 1 ? <div key={p.at} style={{position: 'absolute', left: p.x - 70, top: p.y - 70, width: 140, height: 140, borderRadius: 99, border: `7px solid ${C.orange}`, opacity: 1 - k, transform: `scale(${0.35 + k * 0.9})`, zIndex: 60}} /> : null;
      })}
      <div style={{position: 'absolute', left: x - 34, top: y - 34, width: 68, height: 68, borderRadius: 99, background: 'rgba(10,19,48,.42)', border: '5px solid #fff', boxShadow: '0 8px 20px rgba(10,19,48,.35)', opacity: o, transform: `scale(${pts.reduce((s, p) => s * interpolate(f, [p.at - 5, p.at, p.at + 7], [1, 0.72, 1], clamp), 1)})`, zIndex: 61}} />
    </>
  );
};
