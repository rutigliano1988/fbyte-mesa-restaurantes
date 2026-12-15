'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { type DemoResetState, resetDemoAction } from '@/app/admin/demo-actions';
import { Button, buttonClass } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/Notice';
import { DEMO_RESET_MESSAGES } from '@/lib/demo/reset';

const IDLE: DemoResetState = { status: 'idle', message: '' };

/** «Reiniciar la demo» en dos pasos: primero el aviso, luego el «sí». */
export function DemoResetForm({ hasDemo }: { hasDemo: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const warningRef = useRef<HTMLParagraphElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  // El botón pulsado se desmonta al cambiar de paso: llevamos el foco al aviso o de vuelta al botón.
  useEffect(() => {
    if (confirming) warningRef.current?.focus();
    else if (wasConfirming.current) openRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  const [state, action, pending] = useActionState(async () => {
    const next = await resetDemoAction();
    if (next.status === 'ok') setConfirming(false);
    return next;
  }, IDLE);

  return (
    <div className="flex flex-col gap-4">
      {/* Siempre montada: los lectores de pantalla anuncian el resultado al cambiar. */}
      <div aria-live="polite">
        {state.status !== 'idle' && <NoticeBox tone={state.status === 'ok' ? 'success' : 'error'}>{state.message}</NoticeBox>}
      </div>
      {confirming ? (
        <form action={action} className="flex flex-col gap-3">
          <p ref={warningRef} tabIndex={-1} className="font-medium focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy">
            {DEMO_RESET_MESSAGES.warning}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              aria-disabled={pending}
              aria-busy={pending}
              onClick={(e) => {
                if (pending) e.preventDefault();
              }}
              className={buttonClass('danger', 'aria-disabled:cursor-not-allowed aria-disabled:opacity-50')}
            >
              {pending ? 'Reiniciando…' : 'Sí, reiniciar la demo'}
            </button>
            <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
              No, déjala como está
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <button ref={openRef} type="button" className={buttonClass('secondary')} onClick={() => setConfirming(true)}>
            {hasDemo ? 'Reiniciar la demo' : 'Crear la demo'}
          </button>
        </div>
      )}
    </div>
  );
}
