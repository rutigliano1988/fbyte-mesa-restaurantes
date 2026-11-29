import Image from 'next/image';
import Link from 'next/link';
import type { Locale } from '@/lib/i18n/locales';
import { getMessages } from '@/lib/i18n/messages';
import { mediaUrl } from '@/lib/public/data';
import { localeHref } from '@/lib/public/format';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';

/** Cabecera de las páginas de reserva: logo y nombre, que vuelven a la mini-web. */
export function BookingHeader({ restaurant: r, locale }: { restaurant: PublicRestaurant; locale: Locale }) {
  const m = getMessages(locale);
  return (
    <header className="border-b border-neutral-200">
      <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-4">
        <Link href={localeHref(`/${r.slug}`, locale)} className="flex items-center gap-3 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-neutral-900">
          {r.logoPath && (
            <span className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-neutral-200 bg-white">
              <Image src={mediaUrl(r.logoPath)} alt={m.logoAlt(r.name)} fill unoptimized sizes="48px" className="object-contain" />
            </span>
          )}
          <span className="text-lg font-extrabold">{r.name}</span>
        </Link>
      </div>
    </header>
  );
}
