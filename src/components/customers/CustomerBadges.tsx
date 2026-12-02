import { CUSTOMER_TAG_LABELS_ES, type CustomerTag } from '@/lib/reservations/codes';

/** Etiquetas del cliente (Problemático, en rojo y con «Atención:» para los lectores de pantalla). */
export function CustomerTagList({ tags }: { tags: readonly CustomerTag[] }) {
  if (tags.length === 0) return <span className="text-muted">—</span>;
  return (
    <ul className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <li key={t} className={`rounded-[6px] px-2 py-0.5 text-xs font-bold ${t === 'problem' ? 'bg-red-50 text-red-800' : 'bg-peach-soft text-ink'}`}>
          {t === 'problem' && <span className="sr-only">Atención: </span>}
          {CUSTOMER_TAG_LABELS_ES[t]}
        </li>
      ))}
    </ul>
  );
}

/** Consentimiento comercial con icono y texto (nunca solo el color). */
export function MarketingBadge({ optedIn }: { optedIn: boolean }) {
  return optedIn ? (
    <span className="inline-flex items-center gap-1 rounded-full border-2 border-navy bg-on-navy-soft px-2 py-0.5 text-xs font-bold text-navy-dark">
      <span aria-hidden="true">✓</span> Sí
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink/25 px-2 py-0.5 text-xs font-bold text-muted">
      <span aria-hidden="true">–</span> No
    </span>
  );
}
