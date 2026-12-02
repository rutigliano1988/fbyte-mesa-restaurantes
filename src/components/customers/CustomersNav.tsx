import Link from 'next/link';

export type CustomersSection = 'lista' | 'registro';

/** Subsecciones de «Clientes». El registro, solo para el Administrador (customers.delete). */
export function CustomersNav({ restaurantId, current, canSeeLog }: { restaurantId: string; current: CustomersSection | null; canSeeLog: boolean }) {
  const base = `/panel/${restaurantId}/clientes`;
  const items: { key: CustomersSection; label: string; href: string }[] = [
    { key: 'lista', label: 'Lista', href: base },
    ...(canSeeLog ? [{ key: 'registro' as const, label: 'Registro', href: `${base}/registro` }] : []),
  ];
  return (
    <nav aria-label="Clientes" className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.key === current ? 'page' : undefined}
          className={
            'rounded-[6px] border-2 px-4 py-2 text-sm font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy ' +
            (item.key === current ? 'border-ink bg-ink text-white' : 'border-ink/20 bg-white text-ink hover:bg-peach-soft')
          }
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
