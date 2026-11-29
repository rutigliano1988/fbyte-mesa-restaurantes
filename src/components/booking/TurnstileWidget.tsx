'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { outlineButton } from './styles';

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * Widget de Cloudflare Turnstile con render explícito (sin dependencias). Avisa del token con onToken (null cuando
 * caduca o falla). Cada vez que cambia resetKey se reinicia: un token solo vale para un intento. Si el script no
 * carga, lo dice (failedText) y deja reintentar.
 */
export function TurnstileWidget({
  siteKey,
  locale,
  label,
  failedText,
  retryLabel,
  resetKey,
  onToken,
}: {
  siteKey: string;
  locale: string;
  label: string;
  failedText: string;
  retryLabel: string;
  resetKey: number;
  onToken: (token: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const callback = useRef(onToken);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  useEffect(() => {
    const api = window.turnstile;
    if (!ready || !api || !box.current || widget.current) return;
    widget.current = api.render(box.current, {
      sitekey: siteKey,
      language: locale,
      callback: (token: string) => callback.current(token),
      'expired-callback': () => callback.current(null),
      'error-callback': () => callback.current(null),
    });
    return () => {
      if (widget.current) api.remove(widget.current);
      widget.current = null;
    };
  }, [ready, siteKey, locale]);

  useEffect(() => {
    if (resetKey === 0 || !widget.current) return;
    window.turnstile?.reset(widget.current);
    callback.current(null);
  }, [resetKey]);

  // next/script recuerda cada src (también el que falló): al reintentar se carga con otro.
  const src = attempt === 0 ? SCRIPT_SRC : `${SCRIPT_SRC}&retry=${attempt}`;

  return (
    <div ref={group} role="group" aria-label={label} tabIndex={-1} className="flex flex-col gap-2 outline-none">
      <Script
        key={src}
        src={src}
        strategy="afterInteractive"
        onReady={() => setReady(true)}
        onError={() => {
          callback.current(null);
          setFailed(true);
        }}
      />
      <div ref={box} />
      <p role="alert" className={failed ? 'font-semibold text-red-700' : 'sr-only'}>
        {failed ? failedText : ''}
      </p>
      {failed && (
        <div>
          <button
            type="button"
            className={outlineButton}
            onClick={() => {
              setFailed(false);
              setAttempt((a) => a + 1);
              // El botón desaparece: el foco se queda en la comprobación.
              group.current?.focus();
            }}
          >
            {retryLabel}
          </button>
        </div>
      )}
    </div>
  );
}
