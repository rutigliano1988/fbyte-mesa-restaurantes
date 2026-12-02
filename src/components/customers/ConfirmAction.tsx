'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { buttonClass, type ButtonVariant } from '@/components/ui/Button';
import { GENERIC_ERROR, type FormState } from '@/lib/forms';

/**
 * Botón que pide confirmación en la propia página (sin diálogos del navegador). Al abrirla, el foco va a la opción que
 * no cambia nada; al cancelar, vuelve al botón. Mientras se hace, los botones quedan aria-disabled (sin perder el foco)
 * y no se envía dos veces. Nunca lanza: el resultado (o el error genérico) llega a onResult, y quien lo usa lo anuncia
 * en sus regiones aria-live (que siguen montadas aunque este botón desaparezca al refrescar la página).
 */
export function ConfirmAction({
  label,
  question,
  details,
  confirmLabel,
  cancelLabel,
  pendingLabel,
  action,
  onResult,
  onOpen,
  variant = 'danger',
}: {
  label: string;
  question: string;
  details?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  pendingLabel: string;
  action: () => Promise<FormState>;
  onResult: (result: FormState) => void;
  /** Se llama al abrir la confirmación (para limpiar avisos anteriores). */
  onOpen?: () => void;
  variant?: ButtonVariant;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const questionId = useId();

  async function confirm() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    let result: FormState;
    try {
      result = await action();
    } catch {
      result = { error: GENERIC_ERROR };
    }
    busy.current = false;
    setPending(false);
    if (!result.error) {
      setAsking(false);
      // Si sigue montado (p. ej. el resultado no trae mensaje), el foco vuelve al botón de abrir; quien use onResult
      // puede llevarlo después a otro sitio (su requestAnimationFrame se registra más tarde y gana).
      requestAnimationFrame(() => openRef.current?.focus());
    }
    onResult(result);
  }

  const busyProps = pending ? { 'aria-disabled': true as const } : {};
  const busyClass = 'aria-disabled:cursor-wait aria-disabled:opacity-60';

  if (!asking) {
    return (
      <div>
        <button
          ref={openRef}
          type="button"
          onClick={() => {
            setAsking(true);
            onOpen?.();
            requestAnimationFrame(() => cancelRef.current?.focus());
          }}
          className={buttonClass(variant)}
        >
          {label}
        </button>
      </div>
    );
  }
  return (
    <div role="group" aria-labelledby={questionId} className="flex flex-col gap-3 rounded-[6px] border-2 border-red-700 bg-red-50 p-4">
      <p id={questionId} className="font-bold">
        {question}
      </p>
      {details}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => void confirm()} aria-busy={pending} {...busyProps} className={buttonClass(variant, busyClass)}>
          {pending ? pendingLabel : confirmLabel}
        </button>
        <button
          ref={cancelRef}
          type="button"
          onClick={() => {
            if (busy.current) return;
            setAsking(false);
            requestAnimationFrame(() => openRef.current?.focus());
          }}
          {...busyProps}
          className={buttonClass('secondary', busyClass)}
        >
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
