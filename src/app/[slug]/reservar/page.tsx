import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { BookingFlow } from '@/components/booking/BookingFlow';
import { BookingHeader } from '@/components/booking/BookingHeader';
import { PublicShell } from '@/components/public/PublicShell';
import { getPublicBookingDay, isBookingEnabled } from '@/lib/booking/data';
import { openDates } from '@/lib/booking/online';
import { siteUrl, turnstileKeys } from '@/lib/env';
import { getBookingMessages } from '@/lib/i18n/booking';
import { isLocale, langParam } from '@/lib/i18n/locales';
import { legalHolder } from '@/lib/legal/holder';
import { getPublicRestaurant } from '@/lib/public/data';
import { localeHref } from '@/lib/public/format';
import { requestLocale } from '@/lib/public/locale';
import { demoRobots, languageAlternates, publicUrl } from '@/lib/public/seo';
import { addDays } from '@/lib/reservations/time';
import { todayInTimeZone } from '@/lib/schedule';
import { formatPhone } from '@/lib/spain';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const path = (slug: string) => `/${slug}/reservar`;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const result = await getPublicRestaurant(slug);
  if (result?.kind !== 'restaurant') return {};
  const r = result.restaurant;
  const locale = await requestLocale(langParam(sp.lang), r.enabledLocales);
  const site = siteUrl();
  return {
    title: { absolute: getBookingMessages(locale).bookTitle(r.name) },
    robots: demoRobots(r),
    alternates: { canonical: publicUrl(site, path(r.slug), locale), languages: languageAlternates(site, path(r.slug), r.enabledLocales) },
  };
}

/** Reserva online (o, si el restaurante no la tiene, cómo reservar por teléfono). */
export default async function BookingPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const lang = langParam(sp.lang);
  const result = await getPublicRestaurant(slug);
  if (!result) notFound();
  const target = (s: string) => (isLocale(lang) ? localeHref(path(s), lang) : path(s));
  if (result.kind === 'redirect') permanentRedirect(target(result.slug));
  const r = result.restaurant;
  if (slug !== r.slug) permanentRedirect(target(r.slug));
  const locale = await requestLocale(lang, r.enabledLocales);
  const m = getBookingMessages(locale);

  const today = todayInTimeZone(r.timezone);
  const day = (await isBookingEnabled(r.slug)) ? await getPublicBookingDay(r.slug, today) : null;

  return (
    <PublicShell restaurant={r} locale={locale} path={path(r.slug)}>
      <BookingHeader restaurant={r} locale={locale} />
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 pt-6">
        {day ? (
          <>
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight">{m.bookTitle(r.name)}</h1>
              <p className="mt-1 text-neutral-600">{m.bookIntro}</p>
            </div>
            <BookingFlow
              mode="create"
              slug={r.slug}
              locale={locale}
              openDates={openDates(day)}
              minDate={addDays(today, -1)}
              maxDate={addDays(today, day.rules.maxAdvanceDays)}
              zones={day.zones}
              maxOnlineParty={day.rules.maxOnlineParty}
              siteKey={turnstileKeys()?.siteKey ?? null}
              privacy={{ holder: legalHolder(r).name, href: localeHref(`/${r.slug}/privacidad`, locale) }}
              restaurantName={r.name}
            />
          </>
        ) : (
          <section className="flex flex-col gap-3">
            <h1 className="text-3xl font-extrabold tracking-tight">{m.phoneOnlyTitle}</h1>
            {r.phone ? (
              <p className="text-lg">
                {m.phoneOnlyText}{' '}
                <a href={`tel:${r.phone}`} className="font-bold underline">
                  {formatPhone(r.phone)}
                </a>
              </p>
            ) : (
              <p className="text-lg">{m.phoneOnlyNoPhone}</p>
            )}
          </section>
        )}
      </main>
    </PublicShell>
  );
}
