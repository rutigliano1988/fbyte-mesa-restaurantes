'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { cancelOnlineBooking } from '@/lib/actions/booking';
import { getBookingMessages } from '@/lib/i18n/booking';
import type { Locale } from '@/lib/i18n/locales';
import { useManageNotice } from './ManageNotice';
import { outlineButton } from './styles';

/**
 * «Cancelar reserva» con confirmación en la propia página (sin diálogos del navegador). Al cancelar, el aviso y el
 * foco van al título de la página (ManageNotice): router.refresh() desmonta este componente.
 */
export function CancelBooking({ slug, token, locale }: { slug: string; token: string; locale: Locale }) {
  const m = getBookingMessages(locale);
  const router = useRouter();
  const announce = useManageNotice();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  // Cancelada: hasta que llega el refresco (que desmonta esto), no vuelve a salir «Cancelar reserva».
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const busy = useRef(false);
  const noRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);

  async function cancel() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const res = await cancelOnlineBooking({ slug, token });
      if (res.ok) {
        setDone(true);
        setAsking(false);
        if (announce) announce(m.cancelledNotice);
        else setMessage({ text: m.cancelledNotice, error: false });
        router.refresh();
      } else {
        setMessage({ text: m.errors[res.error], error: true });
      }
    } catch {
      setMessage({ text: m.errors.generic, error: true });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const busyProps = pending ? { 'aria-disabled': true as const } : {};
  return (
    <div className="flex flex-col gap-3">
      {done ? null : asking ? (
        <div role="group" aria-labelledby="cancel-question" className="flex flex-col gap-3 rounded-lg border-2 border-red-700 p-4">
          <p id="cancel-question" className="font-bold">
            {m.cancelQuestion}
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void cancel()} aria-busy={pending} {...busyProps} className={`${outlineButton} border-red-700 text-red-800`}>
              {m.cancelYes}
            </button>
            <button
              ref={noRef}
              type="button"
              onClick={() => {
                if (busy.current) return;
                setAsking(false);
                requestAnimationFrame(() => openRef.current?.focus());
              }}
              {...busyProps}
              className={outlineButton}
            >
              {m.cancelNo}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <button
            ref={openRef}
            type="button"
            onClick={() => {
              setAsking(true);
              setMessage({ text: '', error: false });
              // El foco, en la opción que no destruye nada.
              requestAnimationFrame(() => noRef.current?.focus());
            }}
            className={`${outlineButton} border-red-700 text-red-800`}
          >
            {m.cancelBooking}
          </button>
        </div>
      )}
      <p aria-live="polite" className={message.text && !message.error ? 'font-semibold' : 'sr-only'}>
        {message.error ? '' : message.text}
      </p>
      <p role="alert" className={message.text && message.error ? 'font-semibold text-red-700' : 'sr-only'}>
        {message.error ? message.text : ''}
      </p>
    </div>
  );
}
