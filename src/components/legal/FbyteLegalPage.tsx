import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';
import { Card } from '@/components/ui/Card';
import { LEGAL_REVIEW_PENDING } from '@/lib/legal/dpa';
import type { LegalSection } from '@/lib/legal/privacy';
import { FbyteLegalLinks } from './FbyteLegalLinks';

/** Página legal de FByte (castellano, marca FByte), marcada como plantilla pendiente de revisión legal. */
export function FbyteLegalPage({ title, sections }: { title: string; sections: LegalSection[] }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-12">
      <Link href="/" aria-label="Ir al inicio" className="self-start">
        <Logo />
      </Link>
      <Card className="flex flex-col gap-5">
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="font-bold text-red-700">{LEGAL_REVIEW_PENDING}</p>
        {sections.map((s) => (
          <section key={s.heading}>
            <h2 className="font-bold">{s.heading}</h2>
            {s.body.split('\n').map((line) => (
              <p key={line} className="mt-1 leading-relaxed">
                {line}
              </p>
            ))}
          </section>
        ))}
      </Card>
      <FbyteLegalLinks />
    </main>
  );
}
