'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';

type Ctx = { notice: string; announce: (text: string) => void; titleRef: RefObject<HTMLHeadingElement | null> };

const ManageNoticeContext = createContext<Ctx | null>(null);

/**
 * Aviso de la página del enlace tras cancelar o modificar. Vive por encima de lo que cambia con router.refresh() (la
 * reserva cancelada ya no enseña el selector ni «Cancelar reserva»): el título y la región de estado no se desmontan,
 * así que el aviso se anuncia y el foco no se pierde.
 */
export function ManageNoticeProvider({ children }: { children: ReactNode }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState('');
  const seq = useRef(0);
  const announce = useCallback((text: string) => {
    // Se vacía antes para que se vuelva a anunciar aunque sea el mismo texto.
    const id = ++seq.current;
    setNotice('');
    requestAnimationFrame(() => {
      if (id !== seq.current) return;
      setNotice(text);
      titleRef.current?.focus();
    });
  }, []);
  const value = useMemo(() => ({ notice, announce, titleRef }), [notice, announce]);
  return <ManageNoticeContext value={value}>{children}</ManageNoticeContext>;
}

/** Título de la página del enlace (destino del foco) con la región de estado del aviso debajo, siempre montada. */
export function ManageTitle({ children }: { children: ReactNode }) {
  const ctx = useContext(ManageNoticeContext);
  return (
    <>
      <h1 ref={ctx?.titleRef} tabIndex={-1} className="text-3xl font-extrabold tracking-tight outline-none">
        {children}
      </h1>
      <p role="status" className={ctx?.notice ? 'rounded-lg border-2 border-[var(--accent)] p-3 font-semibold' : 'sr-only'}>
        {ctx?.notice ?? ''}
      </p>
    </>
  );
}

/** Para CancelBooking y BookingFlow (al modificar): anunciar en la página. null fuera de ManageNoticeProvider. */
export function useManageNotice(): ((text: string) => void) | null {
  return useContext(ManageNoticeContext)?.announce ?? null;
}
