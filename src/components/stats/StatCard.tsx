import { variationText, type Variation } from '@/lib/stats/format';

/**
 * Una cifra principal dentro de un <dl>: nombre, valor y su variación respecto al periodo anterior, siempre con
 * palabras («Sube un 12 %», «Nuevo»…); la flecha es decorativa. Sin colores de bueno o malo: solo texto.
 */
export function StatCard({ label, value, change, before, detail }: { label: string; value: string; change: Variation; before: string; detail?: string }) {
  const { arrow, text } = variationText(change);
  return (
    <div className="flex flex-col gap-1 rounded-[6px] border-2 border-ink bg-white p-4 shadow-hard">
      <dt className="text-sm font-bold text-muted">{label}</dt>
      <dd className="text-3xl font-black">{value}</dd>
      {detail && <dd className="text-sm text-muted">{detail}</dd>}
      <dd className="text-sm">
        {arrow && <span aria-hidden="true">{arrow} </span>}
        <span className="font-bold">{text}</span>
        <span className="text-muted"> · antes, {before}</span>
      </dd>
    </div>
  );
}
