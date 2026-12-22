import React from 'react';
import {Img, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {C, S, T} from './config';
import {At, Camera, Finger, Globe, Headline, Phone, Stage, card, count, ease, leave, mix, pop, press, useFmt, useLay} from './lib';

const cl = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const drift = (f: number, a = 5, sp = 70) => Math.sin(f / sp) * a;

/* ───────── 1 · Gancho ───────── */
export const CALLS = [-12, 22, 46, 70, 92, 110, 124];
const TIMES = ['21:04', '21:09', '21:13', '21:18', '21:22', '21:26', '21:30'];
const vib = (f: number) => {
  const c = f % 60;
  const amp = c < 38 ? 1 : 0;
  return {x: Math.sin(f * 2.3) * 9 * amp, r: Math.sin(f * 1.9) * 1.5 * amp};
};
const CallScreen: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <div style={{height: '100%', background: `linear-gradient(180deg, ${C.navy}, ${C.ink} 60%)`, color: '#fff', textAlign: 'center', paddingTop: 96}}>
      <div style={{fontSize: 32, fontWeight: 600, color: C.peach}}>Llamada entrante</div>
      <div style={{fontSize: 50, fontWeight: 850, letterSpacing: '-.03em', marginTop: 6, whiteSpace: 'nowrap'}}>Número desconocido</div>
      <div style={{position: 'relative', width: 170, height: 170, margin: '34px auto 0'}}>
        {[0, 20, 40].map((d) => {
          const k = ((f + d) % 60) / 60;
          return <div key={d} style={{position: 'absolute', inset: 0, borderRadius: 99, border: `6px solid ${C.orange}`, opacity: 1 - k, transform: `scale(${1 + k * 0.9})`}} />;
        })}
        <div style={{position: 'absolute', inset: 0, borderRadius: 99, background: C.orange, display: 'grid', placeItems: 'center'}}>
          <svg width="86" height="86" viewBox="0 0 24 24" fill="#fff"><path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.2.4 2.4.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.500c.6 0 1 .4 1 1 0 1.200.2 2.400.6 3.600.1.3 0 .7-.2 1z" /></svg>
        </div>
      </div>
    </div>
  );
};
export const Hook: React.FC<{variant: 'a' | 'b'}> = ({variant}) => {
  const f = useCurrentFrame();
  const x = leave(f, S.hook[1] - 14, 14);
  const v = vib(f);
  const n = CALLS.filter((c) => f >= c).length;
  const a = variant === 'a';
  return (
    <Camera from={0} to={180} amount={0.05}>
      <Headline out={180} still blocks={[{lines: a ? T.hookA1 : T.hookB1, at: -40, color: C.orangeDark}, {lines: a ? T.hookA2 : T.hookB2, at: a ? 34 : 44}]} />
      <Stage dy={useFmt() === 'h' ? 0 : useFmt() === 's' ? 44 : 60}>
        <div style={{transform: `translateY(${x * 900}px)`}}>
          <At w={600} x={v.x} r={v.r}><Phone h={1240}><CallScreen /></Phone></At>
          {CALLS.map((c, i) => {
            const p = pop(f, c, 13);
            if (f < c) return null;
            const below = n - 1 - i;
            // La última entra arriba y empuja a las demás hacia abajo.
            const push = CALLS.slice(i + 1).reduce((s, cc) => s + pop(f, cc, 16), 0);
            return (
              <At key={c} w={690} x={(i % 2 ? 10 : -10) + v.x * 0.4} y={430 + push * 126} s={mix(0.7, 1, p)} r={(i % 2 ? 1 : -1) * 0.9} z={20 - below} o={Math.min(1, p * 1.6)}>
                <div style={{...card, boxShadow: `7px 7px 0 ${C.ink}`, height: 108, display: 'flex', alignItems: 'center', gap: 20, padding: '0 26px'}}>
                  <div style={{width: 58, height: 58, borderRadius: 99, background: '#fde3df', color: '#c3241a', display: 'grid', placeItems: 'center', fontSize: 40, fontWeight: 900}}>✕</div>
                  <div style={{fontSize: 36, fontWeight: 800, flex: 1}}>Llamada perdida</div>
                  <div style={{fontSize: 34, fontWeight: 700, color: C.muted, fontVariantNumeric: 'tabular-nums'}}>{TIMES[i]}</div>
                </div>
              </At>
            );
          })}
          {n > 0 && (
            <At w={132} x={272} y={-36} s={1 + 0.22 * (1 - pop(f, CALLS[n - 1], 10))} z={40}>
              <div style={{width: 132, height: 132, borderRadius: 99, background: C.orange, border: `6px solid ${C.ink}`, display: 'grid', placeItems: 'center', fontSize: 72, fontWeight: 900, color: C.ink}}>{n}</div>
            </At>
          )}
        </div>
      </Stage>
    </Camera>
  );
};

/* ───────── 2 · Reserva ───────── */
export const TAP = {party: 246, day: 294, slot: 356, submit: 412};
const FLY = 486;
const Label: React.FC<{children: React.ReactNode}> = ({children}) => <div style={{fontSize: 28, fontWeight: 700, marginBottom: 8}}>{children}</div>;
const btn: React.CSSProperties = {background: C.accent, color: '#fff', borderRadius: 14, fontWeight: 800, fontSize: 36, textAlign: 'center', padding: '22px 0'};
const RestHeader: React.FC = () => (
  <div style={{display: 'flex', alignItems: 'center', gap: 18, padding: '70px 32px 18px', borderBottom: `3px solid #e5e5e5`}}>
    <Img src={staticFile('logo.jpg')} style={{width: 72, height: 72, borderRadius: 18}} />
    <div style={{fontSize: 36, fontWeight: 850, letterSpacing: '-.02em'}}>Casa Candela</div>
  </div>
);
const BookingScreen: React.FC = () => {
  const f = useCurrentFrame();
  const scroll = -mix(0, 636, ease(f, 306, 338));
  const ok = pop(f, TAP.submit + 8, 17);
  const four = f >= TAP.party + 4;
  const day = f >= TAP.day;
  const slot = f >= TAP.slot;
  return (
    <div style={{height: '100%', color: '#171717'}}>
      <div style={{transform: `translateY(${scroll}px)`}}>
        <RestHeader />
        <div style={{padding: '22px 32px'}}>
          <Label>Personas</Label>
          <div style={{border: `4px solid ${four ? C.ink : C.line}`, borderRadius: 14, padding: '16px 22px', fontSize: 34, fontWeight: 700, display: 'flex', justifyContent: 'space-between', transform: `scale(${press(f, TAP.party)})`}}>
            <span>{four ? '4 personas' : '2 personas'}</span><span>▾</span>
          </div>
          <div style={{textAlign: 'center', fontSize: 32, fontWeight: 800, margin: '24px 0 10px'}}>Enero</div>
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 7, textAlign: 'center'}}>
            {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <div key={d} style={{fontSize: 24, fontWeight: 700, color: '#525252'}}>{d}</div>)}
            {[0, 0, 0, 0, ...Array.from({length: 31}, (_, i) => i + 1)].map((d, i) => {
              if (!d) return <div key={`e${i}`} />;
              const closed = d < 11 || i % 7 === 0;
              const sel = d === 16 && day;
              return <div key={d} style={{height: 66, lineHeight: '60px', borderRadius: 13, fontSize: 30, fontWeight: 750, border: sel ? `3px solid ${C.accent}` : closed ? '3px solid transparent' : `3px solid ${C.line}`, background: sel ? C.accent : '#fff', color: sel ? '#fff' : closed ? '#a3a3a3' : '#171717', textDecoration: closed ? 'line-through' : 'none', transform: d === 16 ? `scale(${press(f, TAP.day)})` : undefined}}>{d}</div>;
            })}
          </div>
          <div style={{marginTop: 40}}><Label>Hora · Cena</Label></div>
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12}}>
            {['20:30', '21:00', '21:30', '22:00', '22:30', '23:00'].map((h) => {
              const taken = h === '21:00' || h === '22:00';
              const sel = h === '21:30' && slot;
              return <div key={h} style={{padding: '16px 0', textAlign: 'center', borderRadius: 14, fontSize: 34, fontWeight: 800, border: `4px solid ${sel ? C.accent : taken ? '#e5e5e5' : C.line}`, background: sel ? C.accent : taken ? '#f5f5f5' : '#fff', color: sel ? '#fff' : taken ? '#a3a3a3' : '#171717', textDecoration: taken ? 'line-through' : 'none', transform: h === '21:30' ? `scale(${press(f, TAP.slot)})` : undefined}}>{h}</div>;
            })}
          </div>
          <div style={{marginTop: 30}}><Label>Nombre</Label></div>
          <div style={{border: `4px solid ${C.line}`, borderRadius: 14, padding: '16px 22px', fontSize: 34, fontWeight: 650, height: 78}}>{'Laura Gómez'.slice(0, Math.max(0, Math.floor((f - 362) / 2.4)))}</div>
          <div style={{marginTop: 26}}><Label>Email</Label></div>
          <div style={{border: `4px solid ${C.line}`, borderRadius: 14, padding: '16px 22px', fontSize: 34, fontWeight: 650, height: 78}}>{'laura@ejemplo.com'.slice(0, Math.max(0, Math.floor((f - 382) / 1.1)))}</div>
          <div style={{display: 'flex', gap: 14, alignItems: 'center', marginTop: 24, fontSize: 25, fontWeight: 600, whiteSpace: 'nowrap'}}><span style={{width: 40, height: 40, borderRadius: 9, background: f > 398 ? C.accent : '#fff', border: `4px solid ${f > 398 ? C.accent : C.line}`, color: '#fff', textAlign: 'center', lineHeight: '32px', fontWeight: 900}}>✓</span>Acepto la política de privacidad</div>
          <div style={{...btn, marginTop: 26, transform: `scale(${press(f, TAP.submit)})`}}>Reservar</div>
          <div style={{height: 700}} />
        </div>
      </div>
      <div style={{position: 'absolute', inset: 0, background: '#fff', transform: `translateY(${(1 - ok) * 100}%)`, textAlign: 'center', padding: '128px 32px 0'}}>
        <svg width="170" height="170" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill={C.green} /><path d="M28 52 L44 67 L73 36" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="70" strokeDashoffset={70 * (1 - ease(f, TAP.submit + 18, TAP.submit + 38))} /></svg>
        <div style={{fontSize: 50, fontWeight: 880, letterSpacing: '-.035em', marginTop: 22, whiteSpace: 'nowrap'}}>Reserva confirmada</div>
        <div style={{fontSize: 34, color: '#525252', fontWeight: 600, marginTop: 8}}>¡Te esperamos!</div>
        <div style={{marginTop: 34, borderRadius: 18, background: '#f5f5f5', padding: '26px 10px', fontSize: 33, fontWeight: 750, lineHeight: 1.45}}>Sábado, 16 de enero<br />21:30 · 4 personas</div>
        <div style={{marginTop: 28, fontSize: 29, lineHeight: 1.35, color: '#525252', fontWeight: 600}}>Te hemos enviado un email a<br /><b style={{color: '#171717'}}>laura@ejemplo.com</b></div>
      </div>
    </div>
  );
};

type R = {t: string; n: string; p: number; m: string; src: string; seated?: boolean};
export const RowCard: React.FC<{r: R; hot?: number}> = ({r, hot = 0}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 22, height: 118, padding: '0 24px', borderRadius: 14, border: `4px solid ${hot > 0.02 ? C.orange : '#e2e2e6'}`, background: hot > 0.02 ? C.peachSoft : '#fff'}}>
    <div style={{fontSize: 42, fontWeight: 880, width: 122, fontVariantNumeric: 'tabular-nums', letterSpacing: '-.02em'}}>{r.t}</div>
    <div style={{flex: 1, minWidth: 0}}>
      <div style={{fontSize: 34, fontWeight: 800, color: C.navy, whiteSpace: 'nowrap'}}>{r.n}</div>
      <div style={{fontSize: 27, color: C.muted, fontWeight: 600, whiteSpace: 'nowrap'}}>{r.p} personas · {r.m} · {r.src}</div>
    </div>
    <div style={{fontSize: 25, fontWeight: 800, borderRadius: 99, padding: '7px 20px', border: `4px solid ${r.seated ? C.ink : C.navy}`, background: r.seated ? C.ink : '#dce4fa', color: r.seated ? '#fff' : '#0f2260'}}>{r.seated ? 'En mesa' : 'Confirmada'}</div>
  </div>
);
const PanelBar: React.FC = () => (
  <div style={{background: C.ink, color: '#fff', display: 'flex', alignItems: 'center', gap: 18, padding: '18px 28px', borderRadius: '4px 24px 0 0'}}>
    <Globe h={50} ring={C.ink} /><div style={{fontSize: 36, fontWeight: 880}}>Mesa</div>
    <div style={{marginLeft: 'auto', fontSize: 27, fontWeight: 650, color: '#d9deea'}}>Casa Candela</div>
  </div>
);
const RH = 132;
const LAURA: R = {t: '21:30', n: 'Laura Gómez', p: 4, m: 'S6', src: 'Online'};
export const ARR = [FLY + 44, 588, 634];
export const Book: React.FC<{second?: string[]}> = ({second}) => {
  const f = useCurrentFrame();
  const [a, b] = S.book;
  const inn = pop(f, a - 4, 16);
  const out = leave(f, FLY - 4, 22);
  const pin = pop(f, FLY - 2, 17);
  const px = leave(f, b - 16, 16);
  const fly = ease(f, FLY, ARR[0]);
  const land = pop(f, ARR[0], 12);
  const g = (at: number) => pop(f, at, 17);
  const n = 2 + ARR.filter((x) => f >= x).length;
  const ppl = 5 + (f >= ARR[0] ? 4 : 0) + (f >= ARR[1] ? 6 : 0) + (f >= ARR[2] ? 2 : 0);
  const rowsTop = 214;
  const rowY = rowsTop + 2 * RH;
  return (
    <Camera from={a} to={b}>
      <Headline out={second ? FLY + 14 : b} tag={T.tagBook} tagAt={a + 2} blocks={[{lines: T.book, at: a + 6}]} />
      {second && f > FLY + 14 && <Headline out={b} tag="Tu panel" tagAt={FLY + 16} blocks={[{lines: second, at: FLY + 18}]} />}
      <Stage dy={useFmt() === 'v' ? -60 : useFmt() === 's' ? -20 : 0}>
        {f < FLY + 24 && (
          <div style={{transform: `translate(${-out * 260}px, ${(1 - inn) * 1100 + out * 1350 + drift(f)}px) rotate(${-out * 7}deg)`}}>
            <At w={600}><Phone><BookingScreen /></Phone></At>
            <Finger from={214} to={440} pts={[{x: 60, y: 282, at: TAP.party}, {x: 156, y: 608, at: TAP.day}, {x: 190, y: 262, at: TAP.slot}, {x: 40, y: 832, at: TAP.submit}]} />
          </div>
        )}
        {f >= FLY - 4 && (
          <div style={{transform: `translateY(${(1 - pin) * 900 + px * 1100 + drift(f, 4, 60)}px)`}}>
            <At w={960} y={30}>
              <div style={{...card, height: 930, position: 'relative'}}>
                <PanelBar />
                <div style={{padding: '20px 30px 0', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between'}}>
                  <div style={{fontSize: 42, fontWeight: 880, letterSpacing: '-.03em'}}>Cena · 20:30–00:30</div>
                  <div style={{fontSize: 29, fontWeight: 700, color: C.muted, fontVariantNumeric: 'tabular-nums'}}>{n} reservas · {ppl} personas</div>
                </div>
                {([[{t: '20:30', n: 'Julia Hernández', p: 2, m: 'S3', src: 'Online'}, 0, 0], [{t: '21:00', n: 'Raúl Gil', p: 3, m: 'S5', src: 'Teléfono'}, 1, 0], [{t: '22:00', n: 'Marta Ruiz', p: 6, m: 'T2', src: 'Online'}, 3, ARR[1]], [{t: '22:30', n: 'Dani Soler', p: 2, m: 'S1', src: 'Online'}, 4, ARR[2]]] as [R, number, number][]).map(([r, i, at]) => {
                  const p = at ? g(at) : 1;
                  return <div key={r.t} style={{position: 'absolute', left: 26, right: 26, top: rowsTop - 40 + i * RH + 6, opacity: at && f < at ? 0 : 1, transform: `translateX(${(1 - p) * 420}px)`}}><RowCard r={r} hot={at ? 1 - ease(f, at + 30, at + 60) : 0} /></div>;
                })}
              </div>
            </At>
          </div>
        )}
        {f >= FLY && (
          <At w={898} x={mix(0, 0, fly)} y={mix(470, rowY + 1, fly) - Math.sin(fly * Math.PI) * 130 + px * 1100 + drift(f, 4, 60) * fly} s={mix(0.6, 1, fly) * (1 + 0.05 * Math.sin(Math.min(1, land) * Math.PI))} r={Math.sin(fly * Math.PI) * -4} z={50}>
            <div style={{borderRadius: 14, boxShadow: `0 ${mix(26, 0, ease(f, ARR[0], ARR[0] + 14))}px 50px rgba(10,19,48,${mix(0.3, 0, ease(f, ARR[0], ARR[0] + 14))})`}}><RowCard r={LAURA} hot={1 - ease(f, 575, 605)} /></div>
          </At>
        )}
      </Stage>
    </Camera>
  );
};

/* ───────── 3 · Carta ───────── */
export const M = {scan: 764, phone: 792, edit: 872, type: 904, save: 948, flip: 960};
const Dish: React.FC<{img: string; n: string; tag: string; d: string; l: string; p: React.ReactNode; hot?: number}> = ({img, n, tag, d, l, p, hot = 0}) => (
  <div style={{display: 'flex', gap: 18, padding: '22px 14px', margin: '0 -14px', borderBottom: '3px solid #ececec', background: `rgba(255,196,138,${hot * 0.65})`, borderRadius: hot > 0 ? 16 : 0}}>
    <div style={{flex: 1}}>
      <div style={{fontSize: 34, fontWeight: 800, letterSpacing: '-.02em'}}>{n}</div>
      <div style={{display: 'inline-block', background: '#f3f3f3', borderRadius: 99, padding: '3px 16px', fontSize: 23, fontWeight: 700, margin: '4px 0'}}>{tag}</div>
      <div style={{fontSize: 25, color: '#525252', lineHeight: 1.25}}>{d}</div>
      <div style={{fontSize: 32, marginTop: 8, display: 'flex', gap: 10, alignItems: 'baseline'}}><span style={{color: '#525252'}}>{l}</span>{p}</div>
    </div>
    <Img src={staticFile(img)} style={{width: 150, height: 150, objectFit: 'cover', borderRadius: 18}} />
  </div>
);
const Roll: React.FC<{at: number; a: string; b: string; size: number}> = ({at, a, b, size}) => {
  const f = useCurrentFrame();
  const p = pop(f, at, 14);
  return (
    <span style={{display: 'inline-block', height: size * 1.2, overflow: 'hidden', fontWeight: 880, fontSize: size, lineHeight: 1.2, verticalAlign: 'bottom', fontVariantNumeric: 'tabular-nums'}}>
      <span style={{display: 'block', transform: `translateY(${-p * 50}%)`}}><span style={{display: 'block'}}>{a}</span><span style={{display: 'block', color: C.accent}}>{b}</span></span>
    </span>
  );
};
export const Menu: React.FC<{qr: string; title?: string[]}> = ({qr, title}) => {
  const f = useCurrentFrame();
  const [a, b] = S.menu;
  const fmt = useFmt();
  const q = pop(f, a - 4, 15);
  const mv = ease(f, M.phone - 8, M.phone + 26);
  const ph = pop(f, M.phone, 16);
  const ed = pop(f, M.edit, 14);
  const x = leave(f, b - 16, 16);
  const hot = ease(f, M.flip, M.flip + 8) * (1 - 0.55 * ease(f, M.flip + 40, M.flip + 80));
  const scan = interpolate(f, [M.scan - 14, M.scan + 18], [0, 1], cl);
  const flash = interpolate(f, [M.scan + 16, M.scan + 20, M.scan + 34], [0, 1, 0], cl);
  return (
    <Camera from={a} to={b}>
      <Headline out={b} tag={T.tagMenu} tagAt={a + 2} blocks={title ? [{lines: title, at: a + 6}] : [{lines: T.menu1, at: a + 6}, {lines: fmt === 'h' ? ['El QR sigue', 'valiendo.'] : T.menu2, at: M.flip + 12, color: C.navy}]} />
      <Stage dy={useFmt() === 'v' ? 20 : 0}>
        <div style={{transform: `translateY(${x * 1200}px)`}}>
          <At w={520} x={mix(0, -312, mv)} y={mix(20, 0, mv) + drift(f)} s={q * mix(1, 0.62, mv)} r={mix(0, -5, mv)}>
            <div style={{...card, textAlign: 'center', padding: '30px 40px 34px'}}>
              <div style={{fontSize: 44, fontWeight: 880, letterSpacing: '-.03em'}}>Casa Candela</div>
              <div style={{fontSize: 30, fontWeight: 650, color: C.muted, marginBottom: 20}}>Escanea nuestra carta</div>
              <div style={{position: 'relative'}}>
                <div style={{width: 420, margin: '0 auto'}} dangerouslySetInnerHTML={{__html: qr}} />
                {scan > 0 && scan < 1 && <div style={{position: 'absolute', left: -14, right: -14, top: `${scan * 100}%`, height: 10, borderRadius: 9, background: C.orange, boxShadow: `0 0 34px 8px ${C.orange}`}} />}
                <div style={{position: 'absolute', inset: -12, borderRadius: 18, border: `10px solid ${C.orange}`, opacity: flash}} />
              </div>
            </div>
          </At>
          <div style={{transform: `translateY(${(1 - ph) * (title ? 1400 : 1250) + drift(f, 4, 55)}px)`}}>
            <At w={600} x={210} s={0.94} z={5}>
              <Phone>
                <div style={{color: '#171717'}}>
                  <RestHeader />
                  <div style={{padding: '18px 32px'}}>
                    <div style={{fontSize: 38, fontWeight: 850, color: C.accent}}>Tapas</div>
                    <Dish img="plato-bravas.jpg" n="Patatas bravas" tag="Vegetariano" d="Con nuestra salsa brava, que pica lo justo, y alioli." l="Tapa:" hot={hot} p={<Roll at={M.flip} a="4,50 €" b="4,90 €" size={38} />} />
                    <Dish img="plato-croquetas.jpg" n="Croquetas de jamón" tag="Recomendado" d="Cremosas por dentro y crujientes por fuera." l="Tapa:" p={<b style={{fontSize: 36}}>6,50 €</b>} />
                    <Dish img="plato-tortilla.jpg" n="Tortilla de patatas" tag="Vegetariano" d="Jugosa, con cebolla pochada." l="Pincho:" p={<b style={{fontSize: 36}}>3,50 €</b>} />
                    <Dish img="plato-padron.jpg" n="Pimientos de Padrón" tag="Vegano" d="Unos pican y otros no." l="" p={<b style={{fontSize: 36}}>7,00 €</b>} />
                  </div>
                </div>
              </Phone>
            </At>
          </div>
          {f >= M.edit && (
            <At w={410} x={-292} y={440 + drift(f, 5, 48)} s={ed} z={30}>
              <div style={{...card, padding: '24px 28px 30px'}}>
                <div style={{display: 'flex', alignItems: 'center', gap: 12, fontSize: 26, fontWeight: 750, color: C.muted}}><Globe h={36} ring="#fff" /> Tu panel</div>
                <div style={{fontSize: 34, fontWeight: 850, margin: '10px 0 12px', letterSpacing: '-.02em'}}>Patatas bravas</div>
                <div style={{border: `5px solid ${C.navy}`, borderRadius: 12, padding: '10px 20px', fontSize: 46, fontWeight: 880, fontVariantNumeric: 'tabular-nums'}}>
                  {f < M.type ? '4,50' : f < M.type + 7 ? '4,5' : f < M.type + 14 ? '4,' : f < M.type + 22 ? '4,9' : '4,90'}
                  <span style={{opacity: f % 30 < 16 ? 1 : 0, color: C.orange, fontWeight: 400}}>|</span><span style={{float: 'right', color: C.muted}}>€</span>
                </div>
                <div style={{marginTop: 18, background: C.orange, borderRadius: 12, padding: '16px 0', textAlign: 'center', fontSize: 34, fontWeight: 850, transform: `scale(${press(f, M.save)})`}}>{f > M.save + 4 ? 'Guardado ✓' : 'Guardar'}</div>
              </div>
            </At>
          )}
          <Finger from={914} to={982} pts={[{x: -270, y: 706, at: M.save}]} />
        </div>
      </Stage>
    </Camera>
  );
};

/* ───────── 4 · Web ───────── */
export const WPOP = [1118, 1138, 1158];
export const Web: React.FC = () => {
  const f = useCurrentFrame();
  const [a, b] = S.web;
  const inn = pop(f, a - 4, 16);
  const x = leave(f, b - 16, 16);
  const scroll = -mix(0, 420, ease(f, 1172, 1262));
  const side = useFmt() === 's' ? 420 : 366;
  return (
    <Camera from={a} to={b}>
      <Headline out={b} tag={T.tagWeb} tagAt={a + 2} blocks={[{lines: T.web, at: a + 6}]} />
      <Stage dy={useFmt() === 'v' ? -50 : -10}>
        <div style={{transform: `translateY(${(1 - inn) * 1200 + x * 1250 + drift(f)}px)`}}>
          <At w={600}>
            <Phone>
              <div style={{transform: `translateY(${scroll}px)`, color: '#171717'}}>
                <Img src={staticFile('portada.jpg')} style={{width: '100%', height: 360, objectFit: 'cover', display: 'block', transform: `scale(${1.08 + 0.06 * ease(f, a, b)})`, transformOrigin: '50% 100%'}} />
                <div style={{position: 'relative', background: '#fff', padding: '0 32px'}}>
                  <div style={{display: 'flex', gap: 20, alignItems: 'flex-end'}}>
                    <Img src={staticFile('logo.jpg')} style={{width: 138, height: 138, borderRadius: 30, border: '7px solid #fff', marginTop: -44, boxShadow: '0 4px 14px rgba(0,0,0,.16)'}} />
                    <div style={{paddingBottom: 6}}><div style={{fontSize: 46, fontWeight: 880, letterSpacing: '-.035em', whiteSpace: 'nowrap'}}>Casa Candela</div><div style={{fontSize: 27, color: '#525252', fontWeight: 600}}>Cocina española · €€</div></div>
                  </div>
                  <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, margin: '28px 0 34px'}}>
                    {['Reservar', 'Ver carta', 'Cómo llegar', 'Llamar'].map((t, i) => {
                      const p = pop(f, a + 26 + i * 4, 12);
                      return <div key={t} style={{...btn, padding: '19px 0', fontSize: 32, transform: `scale(${p})`, ...(i === 3 ? {background: '#fff', color: '#171717', boxShadow: `inset 0 0 0 4px ${C.line}`} : {})}}>{t}</div>;
                    })}
                  </div>
                  <div style={{fontSize: 36, fontWeight: 850, color: C.accent}}>Sobre nosotros</div>
                  <div style={{fontSize: 28, lineHeight: 1.42, margin: '8px 0 28px', fontWeight: 500}}>Casa de comidas de toda la vida en el centro de Madrid: tapas para compartir, raciones y guisos de cuchara.</div>
                  <div style={{fontSize: 36, fontWeight: 850, color: C.accent, marginBottom: 12}}>Fotos</div>
                  <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14}}>
                    {['sala-1.jpg', 'sala-2.jpg', 'plato-croquetas.jpg', 'plato-tortilla.jpg'].map((i) => <Img key={i} src={staticFile(i)} style={{width: '100%', height: 220, objectFit: 'cover', borderRadius: 18}} />)}
                  </div>
                  <div style={{fontSize: 36, fontWeight: 850, color: C.accent, margin: '28px 0 10px'}}>Horario</div>
                  <div style={{fontSize: 28, lineHeight: 1.5, fontWeight: 600}}>Martes a domingo<br />13:00–16:00 · 20:30–00:30</div>
                  <div style={{height: 300}} />
                </div>
              </div>
            </Phone>
          </At>
          {([['Fotos', -1, 250], ['Horario', 1, 430], ['Mapa', -1, 610]] as [string, number, number][]).map(([t, d, y], i) => (
            <At key={t} w={230} x={d * side} y={y + drift(f + i * 60, 8, 40)} s={pop(f, WPOP[i], 11)} r={d * 4} z={30}>
              <div style={{background: i === 1 ? C.orange : i === 0 ? C.peach : '#fff', border: `5px solid ${C.ink}`, borderRadius: '8px 26px 26px 26px', boxShadow: `7px 7px 0 ${C.ink}`, textAlign: 'center', fontSize: 38, fontWeight: 850, padding: '16px 0'}}>{t}</div>
            </At>
          ))}
        </div>
      </Stage>
    </Camera>
  );
};

/* ───────── 5 · Panel ───────── */
const FULL: R[] = [
  {t: '20:30', n: 'Julia Hernández', p: 2, m: 'S3', src: 'Online', seated: true}, {t: '21:00', n: 'Raúl Gil', p: 3, m: 'S5', src: 'Teléfono', seated: true},
  {...LAURA, seated: true}, {t: '22:00', n: 'Marta Ruiz', p: 6, m: 'T2', src: 'Online'}, {t: '22:30', n: 'Dani Soler', p: 2, m: 'S1', src: 'Online'},
];
export const ROWS5 = [1352, 1360, 1368, 1376, 1384];
export const Panel: React.FC<{title?: string[]}> = ({title}) => {
  const f = useCurrentFrame();
  const [a, b] = S.panel;
  const inn = pop(f, a - 4, 17);
  const x = leave(f, b - 16, 16);
  const fmt = useFmt();
  const zoom = mix(1.1, 1, ease(f, a, a + 70));
  return (
    <Camera from={a} to={b}>
      <Headline out={b} tag={T.tagPanel} tagAt={a + 2} blocks={title ? [{lines: title, at: a + 6}] : [{lines: T.panel1, at: a + 6}, {lines: fmt === 's' ? T.panel2 : ['Sin comisiones', 'por reserva.'], at: 1424, color: C.navy}]} />
      <Stage dy={useFmt() === 'v' ? 116 : 0}>
        <div style={{transform: `translateY(${(1 - inn) * 1000 + x * 1100 + drift(f, 4, 60)}px) scale(${zoom})`}}>
          <At w={960}>
            <div style={{...card, height: 990}}>
              <PanelBar />
              <div style={{display: 'flex', gap: 12, padding: '20px 26px 6px'}}>
                {['Reservas', 'Clientes', 'Menú', 'Horario', 'Estadísticas'].map((t, i) => <div key={t} style={{fontSize: 27, fontWeight: 800, padding: '11px 20px', borderRadius: 10, background: i ? '#fff' : C.ink, color: i ? C.ink : '#fff', boxShadow: `inset 0 0 0 4px ${i ? '#c9ccd6' : C.ink}`, transform: `scale(${pop(f, a + 16 + i * 4, 12)})`}}>{t}</div>)}
              </div>
              <div style={{padding: '12px 30px 14px', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between'}}>
                <div style={{fontSize: 42, fontWeight: 880, letterSpacing: '-.03em'}}>Cena · 20:30–00:30</div>
                <div style={{fontSize: 30, fontWeight: 800, color: C.navy, fontVariantNumeric: 'tabular-nums'}}>{count(f, 1350, 5, 24)} reservas · {count(f, 1350, 17, 78)} personas</div>
              </div>
              <div style={{padding: '0 26px', display: 'grid', gap: 14}}>
                {FULL.map((r, i) => { const p = pop(f, ROWS5[i], 15); return <div key={r.t} style={{transform: `translateY(${(1 - p) * 90}px) scale(${mix(0.92, 1, p)})`, opacity: Math.min(1, p * 1.5)}}><RowCard r={r} /></div>; })}
              </div>
            </div>
          </At>
        </div>
      </Stage>
    </Camera>
  );
};

/* ───────── 6 · Cierre ───────── */
export const E = {logo: 1580, line: 1562, url: 1630, tap: 1716};
export const End: React.FC = () => {
  const f = useCurrentFrame();
  const l = useLay();
  const fmt = useFmt();
  const [a] = S.end;
  const inn = pop(f, a - 2, 17);
  const lp = pop(f, E.logo, 11);
  const up = pop(f, E.url, 13);
  const k = fmt === 's' ? 0.74 : 1;
  const block = {v: {top: 270, left: 80, w: 920}, s: {top: 60, left: 64, w: 952}, h: {top: 170, left: 110, w: 900}}[fmt];
  const phone = {v: {x: 540, y: 1120, s: 1}, s: {x: 820, y: 654, s: 0.62}, h: {x: 1430, y: 130, s: 0.94}}[fmt];
  const size = {v: 118, s: 88, h: 108}[fmt];
  return (
    <Camera from={a} to={1800} amount={0.03}>
      <div style={{position: 'absolute', left: phone.x, top: phone.y, transform: `scale(${phone.s}) translateY(${(1 - inn) * 1200 + drift(f, 6, 60)}px) rotate(${fmt === 'v' ? 0 : 3}deg)`, transformOrigin: '0 0'}}>
        <At w={600}>
          <Phone>
            <div style={{height: '100%', background: `linear-gradient(180deg, ${C.navy}, ${C.ink} 60%)`, color: '#fff', textAlign: 'center', paddingTop: 92}}>
              <div style={{fontSize: 34, fontWeight: 650, color: '#dce4fa'}}>sábado, 16 de enero</div>
              <div style={{fontSize: 168, fontWeight: 800, letterSpacing: '-.05em', lineHeight: 1}}>21:30</div>
              <div style={{marginTop: 30, fontSize: 32, fontWeight: 650, color: C.peach, opacity: ease(f, 1640, 1670)}}>Sin notificaciones</div>
            </div>
          </Phone>
        </At>
      </div>
      <div style={{position: 'absolute', top: block.top, left: block.left, width: block.w}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 22 * k, transform: `scale(${lp}) rotate(${(1 - lp) * -14}deg)`, transformOrigin: '0 50%', marginBottom: 26 * k}}>
          <Globe h={112 * k} />
          <div><div style={{fontSize: 80 * k, fontWeight: 900, letterSpacing: '-.04em', lineHeight: 0.95}}>Mesa</div><div style={{fontSize: 28 * k, fontWeight: 650, color: C.muted}}>de FByte Solutions</div></div>
        </div>
        <div style={{fontSize: size, fontWeight: 870, letterSpacing: '-.04em', lineHeight: 1.0}}>
          {T.end.map((t, li) => (
            <div key={t} style={{overflow: 'hidden', paddingBottom: '0.12em', marginBottom: '-0.1em', whiteSpace: 'nowrap'}}><span style={{display: 'inline-block', transform: `translateY(${(1 - pop(f, E.line + li * 7, 15)) * 115}%)`, color: li === 2 ? C.orangeDark : C.ink}}>{t}</span></div>
          ))}
        </div>
        <div style={{marginTop: 34 * k, display: 'inline-block', transform: `scale(${up * press(f, E.tap)}) translateY(${drift(f, 3, 30)}px)`, transformOrigin: '0 50%'}}>
          <div style={{background: C.orange, border: `${5}px solid ${C.ink}`, borderRadius: '10px 28px 28px 28px', boxShadow: `9px 9px 0 ${C.ink}`, padding: `${18 * k}px ${34 * k}px ${20 * k}px`}}>
            <div style={{fontSize: 32 * k, fontWeight: 750}}>{T.cta}</div>
            <div style={{fontSize: 48 * (fmt === 's' ? 0.86 : 1), fontWeight: 880, letterSpacing: '-.03em', whiteSpace: 'nowrap', lineHeight: 1.1}}>{T.url}</div>
          </div>
        </div>
      </div>
    </Camera>
  );
};
