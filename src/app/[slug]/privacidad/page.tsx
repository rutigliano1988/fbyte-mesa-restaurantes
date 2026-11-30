import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { PublicShell } from '@/components/public/PublicShell';
import { getBookingMessages } from '@/lib/i18n/booking';
import { isLocale, langParam } from '@/lib/i18n/locales';
import { getMessages } from '@/lib/i18n/messages';
import { LEGAL_REVIEW_PENDING } from '@/lib/legal/dpa';
import { privacySections } from '@/lib/legal/privacy';
import { getPublicRestaurant } from '@/lib/public/data';
import { localeHref } from '@/lib/public/format';
import { requestLocale } from '@/lib/public/locale';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const result = await getPublicRestaurant(slug);
  if (result?.kind !== 'restaurant') return {};
  const locale = await requestLocale(langParam(sp.lang), result.restaurant.enabledLocales);
  return { title: { absolute: `${getBookingMessages(locale).privacyTitle} · ${result.restaurant.name}` }, robots: { index: false } };
}

/** Política de privacidad de las reservas del restaurante (plantilla pendiente de revisión legal), en su idioma. */
export default async function PrivacyPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const lang = langParam(sp.lang);
  const result = await getPublicRestaurant(slug);
  if (!result) notFound();
  const target = (s: string) => (isLocale(lang) ? localeHref(`/${s}/privacidad`, lang) : `/${s}/privacidad`);
  if (result.kind === 'redirect') permanentRedirect(target(result.slug));
  const r = result.restaurant;
  if (slug !== r.slug) permanentRedirect(target(r.slug));
  const locale = await requestLocale(lang, r.enabledLocales);
  return (
    <PublicShell restaurant={r} locale={locale} path={`/${r.slug}/privacidad`}>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-10">
        <Link href={localeHref(`/${r.slug}`, locale)} className="text-sm font-semibold text-[var(--accent-text)] hover:underline">
          ← {getMessages(locale).backToRestaurant}
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight">{getBookingMessages(locale).privacyTitle}</h1>
        <p lang="es" className="font-bold text-red-700">
          {LEGAL_REVIEW_PENDING}
        </p>
        <div className="flex flex-col gap-5">
          {privacySections(r, locale).map((s) => (
            <section key={s.heading}>
              <h2 className="font-bold">{s.heading}</h2>
              {s.body.split('\n').map((line) => (
                <p key={line} className="mt-1 leading-relaxed">
                  {line}
                </p>
              ))}
            </section>
          ))}
        </div>
      </main>
    </PublicShell>
  );
}
