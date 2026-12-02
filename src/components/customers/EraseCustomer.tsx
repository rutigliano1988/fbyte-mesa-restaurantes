'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { anonymizeCustomer } from '@/lib/actions/customers';
import type { FormState } from '@/lib/forms';
import { ConfirmAction } from './ConfirmAction';

export type Blocker = { id: string; href: string; text: string };

/**
 * «Borrar sus datos» (solo el Administrador). Con reservas por delante, las lista con su enlace y pide cancelarlas antes.
 * Si no, pide confirmación («No se puede deshacer»). Al terminar, la página se refresca en solo lectura; este componente
 * sigue montado, anuncia el resultado y lleva el foco a «Datos borrados el …».
 */
export function EraseCustomer({
  restaurantId,
  customerId,
  anonymizedText,
  blockers,
}: {
  restaurantId: string;
  customerId: string;
  /** 'Datos borrados el dd/mm/aaaa.' si ya está anonimizada. */
  anonymizedText: string | null;
  blockers: Blocker[];
}) {
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const statusRef = useRef<HTMLParagraphElement>(null);
  const wantFocus = useRef(false);

  // Si el refresco llega después de la respuesta, el foco va al texto en cuanto aparece.
  useEffect(() => {
    if (anonymizedText && wantFocus.current) {
      wantFocus.current = false;
      statusRef.current?.focus();
    }
  }, [anonymizedText]);

  function onResult(result: FormState) {
    if (result.error) {
      setMessage({ text: result.error, error: true });
    } else if (result.success) {
      setMessage({ text: result.success, error: false });
      wantFocus.current = true;
      requestAnimationFrame(() => {
        if (wantFocus.current && statusRef.current) {
          wantFocus.current = false;
          statusRef.current.focus();
        }
      });
    } else {
      setMessage({ text: '', error: false });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {anonymizedText ? (
        <p ref={statusRef} tabIndex={-1} className="font-bold outline-offset-2 focus-visible:outline-3 focus-visible:outline-navy">
          {anonymizedText}
        </p>
      ) : blockers.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-[6px] border-2 border-orange-dark bg-peach-soft p-4">
          <p className="font-bold">Antes de borrar sus datos, cancela sus reservas pendientes, confirmadas o en mesa:</p>
          <ul className="flex flex-col gap-1">
            {blockers.map((b) => (
              <li key={b.id}>
                <Link href={b.href} className="font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy">
                  {b.text}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ConfirmAction
          label="Borrar sus datos"
          question="¿Borras los datos de este cliente?"
          details={
            <ul className="list-disc pl-5 text-sm">
              <li>Se borran su nombre, teléfono, email, notas y etiquetas, y el contacto y las notas de sus reservas.</li>
              <li>Sus reservas se quedan, sin datos personales, para tus estadísticas.</li>
              <li>
                <strong>No se puede deshacer.</strong>
              </li>
            </ul>
          }
          confirmLabel="Sí, borrar sus datos"
          cancelLabel="No, mantenerlos"
          pendingLabel="Borrando…"
          action={() => anonymizeCustomer(restaurantId, customerId)}
          onResult={onResult}
          onOpen={() => setMessage({ text: '', error: false })}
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
