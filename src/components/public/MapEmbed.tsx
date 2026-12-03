'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

/**
 * El iframe de Google Maps solo se carga si el comensal lo pide (sin cookies de terceros por defecto). El aviso enlaza
 * a la política de cookies del restaurante.
 */
export function MapEmbed({
  src,
  title,
  buttonLabel,
  notice,
  policy,
}: {
  src: string;
  title: string;
  buttonLabel: string;
  notice: string;
  policy?: { href: string; label: string };
}) {
  const [open, setOpen] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    if (open) frame.current?.focus();
  }, [open]);
  if (!open) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg border-2 border-neutral-300 px-4 py-2 font-semibold hover:border-neutral-500"
        >
          {buttonLabel}
        </button>
        <p className="mt-2 text-xs text-neutral-500">
          {notice}
          {policy && (
            <>
              {' '}
              <Link href={policy.href} className="underline hover:no-underline">
                {policy.label}
              </Link>
            </>
          )}
        </p>
      </div>
    );
  }
  return (
    <iframe
      ref={frame}
      src={src}
      title={title}
      className="h-72 w-full rounded-lg border-0"
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
      allowFullScreen
    />
  );
}
