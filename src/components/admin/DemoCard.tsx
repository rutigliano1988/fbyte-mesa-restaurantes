import Link from 'next/link';
import { BRAND } from '@/config/brand';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DEMO_RESTAURANT, DEMO_SLUG, DEMO_TIMEZONE } from '@/lib/demo/content';
import { DemoResetForm } from './DemoResetForm';

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', {
    timeZone: DEMO_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Tarjeta «Restaurante de demostración» de /admin. La fecha del último reinicio es la de alta de la demo. */
export function DemoCard({ demo }: { demo: { id: string; createdAt: string } | null }) {
  return (
    <Card>
      <h2 className="text-xl font-extrabold">Restaurante de demostración</h2>
      <p className="mt-1 text-muted">
        {DEMO_RESTAURANT.name}, en <span className="font-mono">/{DEMO_SLUG}</span>. Sirve para enseñar {BRAND.productName}: los datos son inventados.
      </p>
      {demo ? (
        <>
          <p className="mt-3 text-sm">Último reinicio: {when(demo.createdAt)}</p>
          <p className="mt-3 flex flex-wrap gap-3">
            <Link href={`/${DEMO_SLUG}`} className={buttonClass('secondary')}>
              Ver la demo
            </Link>
            <Link href={`/panel/${demo.id}`} className={buttonClass('secondary')}>
              Abrir su panel
            </Link>
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm">Todavía no hay demo. Créala con el botón.</p>
      )}
      <div className="mt-5">
        <DemoResetForm hasDemo={demo !== null} />
      </div>
    </Card>
  );
}
