import Link from 'next/link';
import { FBYTE_LEGAL_PAGES } from '@/lib/legal/fbyte';

/** Pie con el aviso legal, la privacidad y las cookies de FByte (inicio de sesión, invitación y panel). */
export function FbyteLegalLinks({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="Textos legales" className={`text-sm text-muted ${className}`}>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {FBYTE_LEGAL_PAGES.map((p) => (
          <li key={p.href}>
            <Link href={p.href} className="hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy">
              {p.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
