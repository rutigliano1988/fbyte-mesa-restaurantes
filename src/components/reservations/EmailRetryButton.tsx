'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { retryEmail } from '@/lib/actions/reservations';
import { GENERIC_ERROR } from '@/lib/menu/sortable';

/** «Reintentar» un email que no salió. Sin envíos dobles; el resultado se anuncia en una región siempre montada. */
export function EmailRetryButton({ restaurantId, outboxId, label }: { restaurantId: string; outboxId: string; label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const busy = useRef(false);

  function retry() {
    if (busy.current || pending) return;
    busy.current = true;
    startTransition(async () => {
      try {
        const res = await retryEmail(restaurantId, outboxId);
        setMessage(res.error ? { text: res.error, error: true } : { text: res.success ?? 'Hecho.', error: false });
        if (!res.error) router.refresh();
      } catch {
        setMessage({ text: GENERIC_ERROR, error: true });
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <div>
        <button
          type="button"
          onClick={retry}
          aria-label={`Reintentar: ${label}`}
          aria-disabled={pending || undefined}
          className={buttonClass('secondary', 'px-3 py-1.5 text-sm aria-disabled:cursor-wait aria-disabled:opacity-60')}
        >
          Reintentar
        </button>
      </div>
      <p aria-live="polite" className={message.text && !message.error ? 'text-sm text-muted' : 'sr-only'}>
        {message.error ? '' : message.text}
      </p>
      <p role="alert" className={message.text && message.error ? 'text-sm font-medium text-red-700' : 'sr-only'}>
        {message.error ? message.text : ''}
      </p>
    </div>
  );
}
