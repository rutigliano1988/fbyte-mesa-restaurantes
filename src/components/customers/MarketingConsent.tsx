'use client';

import { useRef, useState } from 'react';
import { revokeMarketing } from '@/lib/actions/customers';
import type { FormState } from '@/lib/forms';
import { ConfirmAction } from './ConfirmAction';

/**
 * Consentimiento comercial de la ficha: «Sí, desde el …» con «Quitar consentimiento», o «No». Solo se quita: se da al
 * reservar online. El resultado se anuncia aquí (este componente sigue montado cuando la página se refresca) y el foco
 * va al estado.
 */
export function MarketingConsent({
  restaurantId,
  customerId,
  optedIn,
  since,
  canRevoke,
}: {
  restaurantId: string;
  customerId: string;
  optedIn: boolean;
  /** 'dd/mm/aaaa HH:MM' en la zona del restaurante. */
  since: string | null;
  canRevoke: boolean;
}) {
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const statusRef = useRef<HTMLParagraphElement>(null);

  function onResult(result: FormState) {
    if (result.error) {
      setMessage({ text: result.error, error: true });
      return;
    }
    // Cualquier cierre sin error lleva el foco al estado, también si no trae mensaje.
    setMessage({ text: result.success ?? '', error: false });
    requestAnimationFrame(() => statusRef.current?.focus());
  }

  return (
    <div className="flex flex-col gap-3">
      <p ref={statusRef} tabIndex={-1} className="font-bold outline-offset-2 focus-visible:outline-3 focus-visible:outline-navy">
        {optedIn ? (
          <>
            <span aria-hidden="true">✓ </span>Sí{since ? `, desde el ${since}` : ''}. Sale en la exportación a CSV.
          </>
        ) : (
          'No. No sale en la exportación a CSV.'
        )}
      </p>
      <p className="text-sm text-muted">Solo lo da el cliente, marcando la casilla al reservar online. Desde aquí solo se puede quitar.</p>
      {optedIn && canRevoke && (
        <ConfirmAction
          label="Quitar consentimiento"
          question="¿Quitas el consentimiento comercial de este cliente?"
          details={<p className="text-sm">Dejará de salir en la exportación. Solo podrá volver a darlo él, al reservar online.</p>}
          confirmLabel="Sí, quitarlo"
          cancelLabel="No, dejarlo"
          pendingLabel="Quitando…"
          action={() => revokeMarketing(restaurantId, customerId)}
          onResult={onResult}
          onOpen={() => setMessage({ text: '', error: false })}
          variant="secondary"
        />
      )}
      <p aria-live="polite" className={message.text && !message.error ? 'text-sm font-medium' : 'sr-only'}>
        {message.error ? '' : message.text}
      </p>
      <p role="alert" className={message.text && message.error ? 'text-sm font-medium text-red-700' : 'sr-only'}>
        {message.error ? message.text : ''}
      </p>
    </div>
  );
}
