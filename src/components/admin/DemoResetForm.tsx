'use client';

import { useActionState, useState } from 'react';
import { type DemoResetState, resetDemoAction } from '@/app/admin/demo-actions';
import { Button, buttonClass } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/Notice';
import { DEMO_RESET_MESSAGES } from '@/lib/demo/reset';

const IDLE: DemoResetState = { status: 'idle', message: '' };

/** «Reiniciar la demo» en dos pasos: primero el aviso, luego el «sí». */
export function DemoResetForm({ hasDemo }: { hasDemo: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState(async (prev: DemoResetState, fd: FormData) => {
    const next = await resetDemoAction(prev, fd);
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
          <p className="font-medium">{DEMO_RESET_MESSAGES.warning}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              aria-disabled={pending}
              aria-busy={pending}
              onClick={(e) => {
                if (pending) e.preventDefault();
              }}
              className={buttonClass('danger')}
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
          <Button type="button" variant="secondary" onClick={() => setConfirming(true)}>
            {hasDemo ? 'Reiniciar la demo' : 'Crear la demo'}
          </Button>
        </div>
      )}
    </div>
  );
}
