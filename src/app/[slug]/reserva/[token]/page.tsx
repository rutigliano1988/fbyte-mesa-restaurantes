import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound, permanentRedirect } from 'next/navigation';
import { BookingFlow } from '@/components/booking/BookingFlow';
import { BookingHeader } from '@/components/booking/BookingHeader';
import { CancelBooking } from '@/components/booking/CancelBooking';
import { ManageNoticeProvider, ManageTitle } from '@/components/booking/ManageNotice';
import { accentButton } from '@/components/booking/styles';
import { PublicShell } from '@/components/public/PublicShell';
import { getPublicBookingDay, getPublicReservation } from '@/lib/booking/data';
import { capitalize, formatLongDate } from '@/lib/booking/format';
import { onlineSlots, openDates } from '@/lib/booking/online';
import { manageView } from '@/lib/booking/manage-view';
import { clientIpFrom, withinRateLimit } from '@/lib/booking/rate-limit';
import { PUBLIC_STATUS_STYLES } from '@/lib/booking/status-style';
import { isTokenShape, tokenHash } from '@/lib/booking/token';
import { getBookingMessages } from '@/lib/i18n/booking';
import { isLocale, langParam } from '@/lib/i18n/locales';
import { getPublicRestaurant } from '@/lib/public/data';
import { directionsUrl, fullAddress, localeHref } from '@/lib/public/format';
import { requestLocale } from '@/lib/public/locale';
import { serviceDateOf } from '@/lib/reservations/day';
import { addDays, formatTime } from '@/lib/reservations/time';
import { todayInTimeZone } from '@/lib/schedule';
import { formatPhone } from '@/lib/spain';
import { createAdminClient } from '@/lib/supabase/admin';

type Props = {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// El enlace es secreto: ni buscadores ni Referer hacia otras webs.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const result = await getPublicRestaurant(slug);
  const locale = result?.kind === 'restaurant' ? await requestLocale(langParam(sp.lang), result.restaurant.enabledLocales) : 'es';
  return { title: { absolute: getBookingMessages(locale).manageTitle }, robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/** Página del enlace del comensal: estado, datos, «Cómo llegar», «Modificar» y «Cancelar reserva». */
export default async function ManageBookingPage({ params, searchParams }: Props) {
  const [{ slug, token }, sp] = await Promise.all([params, searchParams]);
  const lang = langParam(sp.lang);
  const result = await getPublicRestaurant(slug);
  if (!result) notFound();
  // Solo se redirige un token con su forma: con otro, sería reflejar texto de la URL (y no hay reserva que enseñar).
  const shapeOk = isTokenShape(token);
  const target = (s: string) => {
    const p = `/${s}/reserva/${encodeURIComponent(token)}`;
    return isLocale(lang) ? localeHref(p, lang) : p;
  };
  if (result.kind === 'redirect') {
    if (!shapeOk) notFound();
    permanentRedirect(target(result.slug));
  }
  const r = result.restaurant;
  if (slug !== r.slug && shapeOk) permanentRedirect(target(r.slug));
  const locale = await requestLocale(lang, r.enabledLocales);
  const m = getBookingMessages(locale);
  const path = `/${r.slug}/reserva/${encodeURIComponent(token)}`;
  const phoneLink = r.phone ? (
    <p>
      <a href={`tel:${r.phone}`} className="font-bold underline">
        {formatPhone(r.phone)}
      </a>
    </p>
  ) : null;

  const allowed = await withinRateLimit(createAdminClient(), 'token', r.slug, clientIpFrom(await headers()));
  const hash = isTokenShape(token) ? tokenHash(token) : null;
  const reservation = allowed && hash ? await getPublicReservation(r.slug, hash) : null;

  if (!reservation) {
    return (
      <PublicShell restaurant={r} locale={locale} path={path}>
        <BookingHeader restaurant={r} locale={locale} />
        <main className="mx-auto flex max-w-2xl flex-col gap-3 px-4 pt-10">
          <h1 className="text-3xl font-extrabold tracking-tight">{allowed ? m.notFoundTitle : m.errors.tooMany}</h1>
          {allowed && <p className="text-neutral-700">{m.notFoundText}</p>}
          {phoneLink}
        </main>
      </PublicShell>
    );
  }

  const tz = r.timezone;
  const address = fullAddress(r);
  const date = capitalize(formatLongDate(reservation.startMs, locale, tz));
  const time = formatTime(reservation.startMs, tz);
  // Para el selector de «Modificar»: el día de servicio de la reserva, sin contar la propia reserva.
  const today = todayInTimeZone(tz);
  const day = reservation.canChange && reservation.onlineEnabled ? await getPublicBookingDay(r.slug, today, hash) : null;
  const serviceDate = day ? serviceDateOf(reservation.startMs, tz, day.services, day.exceptions) : null;
  const ownDay = day && serviceDate ? await getPublicBookingDay(r.slug, serviceDate, hash) : null;
  const dates = day ? openDates(day) : [];
  const view = manageView({
    canChange: reservation.canChange,
    open: reservation.status === 'pending' || reservation.status === 'confirmed',
    onlineEnabled: reservation.onlineEnabled,
    hasDays: !!(day && ownDay && serviceDate),
    openDatesCount: dates.length,
  });
  // Sin número en el texto: el teléfono sale una sola vez, como enlace tel:.
  const callText = m.contactToChange;
  const untilDate = formatLongDate(reservation.changeUntilMs, locale, tz, false);
  const untilTime = formatTime(reservation.changeUntilMs, tz);
  const rows: [string, string][] = [
    ...(reservation.customerName ? [[m.detailName, reservation.customerName] as [string, string]] : []),
    [m.detailDate, date],
    [m.detailTime, time],
    [m.detailParty, m.partyOption(reservation.partySize)],
    ...(reservation.zoneName ? [[m.detailZone, reservation.zoneName] as [string, string]] : []),
    ...(reservation.notes ? [[m.detailNotes, reservation.notes] as [string, string]] : []),
  ];

  return (
    <PublicShell restaurant={r} locale={locale} path={path}>
      <BookingHeader restaurant={r} locale={locale} />
      <main className="mx-auto flex max-w-2xl flex-col gap-8 px-4 pt-6">
        {/* Aviso y foco tras cancelar o modificar: fuera de lo que desmonta router.refresh(). */}
        <ManageNoticeProvider>
          <section className="flex flex-col gap-4">
            <ManageTitle>{m.manageTitle}</ManageTitle>
            <p>
              <span className={`inline-flex rounded-full border-2 px-3 py-1 text-sm font-bold ${PUBLIC_STATUS_STYLES[reservation.status]}`}>
                {m.status[reservation.status]}
              </span>
            </p>
            <dl className="grid gap-3 sm:grid-cols-2">
              {rows.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm text-neutral-600">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-3">
              {address && (
                <a href={directionsUrl(address)} target="_blank" rel="noopener noreferrer" className={accentButton}>
                  {m.emails.directions}
                </a>
              )}
            </div>
            {view.note === 'changeUntil' && <p className="text-neutral-700">{m.changeUntil(untilDate, untilTime)}</p>}
            {view.note === 'noChangeHours' && <p className="text-neutral-700">{m.noChangeHours(untilDate, untilTime)}</p>}
            {view.note === 'call' && <p className="font-semibold">{callText}</p>}
            {phoneLink}
          </section>

          {view.modify !== 'none' && (
            <section className="flex flex-col gap-4" aria-labelledby="modify-title">
              <h2 id="modify-title" className="text-2xl font-extrabold">
                {m.modifyTitle}
              </h2>
              {view.modify === 'form' && day && ownDay && serviceDate ? (
                <BookingFlow
                  mode="modify"
                  slug={r.slug}
                  locale={locale}
                  token={token}
                  openDates={dates}
                  minDate={addDays(today, -1)}
                  maxDate={addDays(today, day.rules.maxAdvanceDays)}
                  zones={day.zones}
                  maxOnlineParty={day.rules.maxOnlineParty}
                  initial={{
                    partySize: reservation.partySize,
                    date: serviceDate,
                    startMs: reservation.startMs,
                    zoneId: reservation.zoneId,
                    groups: onlineSlots(ownDay, serviceDate, reservation.partySize, reservation.zoneId),
                  }}
                />
              ) : (
                <p className="font-semibold">{callText}</p>
              )}
            </section>
          )}

          {reservation.canChange && (
            <section className="flex flex-col gap-3">
              <CancelBooking slug={r.slug} token={token} locale={locale} />
            </section>
          )}
        </ManageNoticeProvider>
      </main>
    </PublicShell>
  );
}
