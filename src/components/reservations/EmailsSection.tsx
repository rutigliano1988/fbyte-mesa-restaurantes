'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Card } from '@/components/ui/Card';

type Message = { text: string; error: boolean };
type Ctx = { announce: (message: Message) => void; clear: () => void };

const EmailsContext = createContext<Ctx | null>(null);

/**
 * Sección «Emails» de la ficha. Tras reintentar, router.refresh() desmonta el bloque del email fallido (y su botón):
 * el título y las regiones de aviso viven aquí, por encima, y no se desmontan. Así el aviso se anuncia y el foco
 * pasa al título en vez de perderse.
 */
export function EmailsSection({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [message, setMessage] = useState<Message>({ text: '', error: false });
  const seq = useRef(0);

  const clear = useCallback(() => {
    seq.current++;
    setMessage({ text: '', error: false });
  }, []);
  const announce = useCallback((next: Message) => {
    // Se vacía antes para que se anuncie aunque sea el mismo texto.
    const id = ++seq.current;
    setMessage({ text: '', error: false });
    requestAnimationFrame(() => {
      if (id !== seq.current) return;
      setMessage(next);
      if (!next.error) titleRef.current?.focus();
    });
  }, []);
  const value = useMemo(() => ({ announce, clear }), [announce, clear]);

  return (
    <section className="scroll-mt-6">
      <Card className="flex flex-col gap-4">
        <div>
          <h2 ref={titleRef} tabIndex={-1} className="text-xl font-extrabold outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy">
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted">{intro}</p>
        </div>
        <p aria-live="polite" className={message.text && !message.error ? 'text-sm font-semibold text-navy-dark' : 'sr-only'}>
          {message.error ? '' : message.text}
        </p>
        <p role="alert" className={message.text && message.error ? 'text-sm font-medium text-red-700' : 'sr-only'}>
          {message.error ? message.text : ''}
        </p>
        <EmailsContext value={value}>{children}</EmailsContext>
      </Card>
    </section>
  );
}

/** Para EmailRetryButton: anunciar en la sección. null fuera de EmailsSection. */
export function useEmailsNotice(): Ctx | null {
  return useContext(EmailsContext);
}
