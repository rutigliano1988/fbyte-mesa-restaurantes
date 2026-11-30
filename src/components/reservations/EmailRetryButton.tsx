'use client';

import { useRouter } from 'next/navigation';
import { useRef, useTransition } from 'react';
import { buttonClass } from '@/components/ui/Button';
import { retryEmail } from '@/lib/actions/reservations';
import { retryMessage } from '@/lib/reservations/emails';
import { useEmailsNotice } from './EmailsSection';

/** «Reintentar» un email que no salió. Sin envíos dobles; el resultado se anuncia en la región de la sección «Emails». */
export function EmailRetryButton({ restaurantId, outboxId, label }: { restaurantId: string; outboxId: string; label: string }) {
  const router = useRouter();
  const notice = useEmailsNotice();
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

  function retry() {
    if (busy.current || pending) return;
    busy.current = true;
    notice?.clear();
    startTransition(async () => {
      let message;
      try {
        message = retryMessage(await retryEmail(restaurantId, outboxId));
      } catch {
        message = retryMessage(null);
      } finally {
        busy.current = false;
      }
      notice?.announce(message);
      if (!message.error) router.refresh();
    });
  }

  return (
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
  );
}
