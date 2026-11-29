'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { createOnlineBooking, loadSlots, modifyOnlineBooking, type SlotsResult } from '@/lib/actions/booking';
import { capitalize, formatIsoDate } from '@/lib/booking/format';
import type { OnlineSlot, PublicZone, SlotGroup } from '@/lib/booking/online';
import { bookingDetailsSchema, fieldCodes } from '@/lib/booking/schemas';
import { getBookingMessages, type BookingFieldError } from '@/lib/i18n/booking';
import type { Locale } from '@/lib/i18n/locales';
import { BookingCalendar } from './BookingCalendar';
import { PublicCheckbox, PublicInput, PublicTextArea } from './PublicFields';
import { SlotPicker } from './SlotPicker';
import { accentButton, inputClass } from './styles';
import { TurnstileWidget } from './TurnstileWidget';

type Common = {
  slug: string;
  locale: Locale;
  openDates: string[];
  minDate: string;
  maxDate: string;
  /** Zonas con mesas online (el selector sale si hay más de una). */
  zones: PublicZone[];
  maxOnlineParty: number;
};

export type CreateFlowProps = Common & {
  mode: 'create';
  /** null: producción sin claves de Turnstile (no se puede reservar online). */
  siteKey: string | null;
  privacy: { holder: string; href: string };
  restaurantName: string;
};

export type ModifyFlowProps = Common & {
  mode: 'modify';
  token: string;
  initial: { partySize: number; date: string; startMs: number; zoneId: string | null; groups: SlotGroup[] };
};

type SlotsState = { status: 'idle' | 'loading' | 'ready' | 'error'; groups: SlotGroup[]; groupRequest: boolean };
type Message = { text: string; error: boolean };

const PARTY_OPTIONS = Array.from({ length: 50 }, (_, i) => i + 1);

/**
 * Reserva online y cambio con el enlace: personas → día → hora → zona → datos → resultado, en el idioma de la web.
 * Las horas las calcula el servidor (loadSlots); la BD lo vuelve a comprobar al guardar. Nunca lanza: los fallos se
 * enseñan en el idioma del comensal en una región aria-live siempre montada, y no se envía dos veces.
 */
export function BookingFlow(props: CreateFlowProps | ModifyFlowProps) {
  const { slug, locale, zones, maxOnlineParty } = props;
  const m = getBookingMessages(locale);
  const router = useRouter();
  const initial = props.mode === 'modify' ? props.initial : null;
  const [party, setParty] = useState(initial?.partySize ?? 2);
  const [date, setDate] = useState<string | null>(initial?.date ?? null);
  const [zoneId, setZoneId] = useState<string | null>(initial?.zoneId ?? null);
  // Al modificar, la hora actual queda elegida (si sigue ofreciéndose).
  const [slot, setSlot] = useState<OnlineSlot | null>(
    () => initial?.groups.flatMap((g) => g.slots).find((s) => s.startMs === initial.startMs && s.available) ?? null,
  );
  const [slots, setSlots] = useState<SlotsState>({ status: initial ? 'ready' : 'idle', groups: initial?.groups ?? [], groupRequest: (initial?.partySize ?? 2) > maxOnlineParty });
  const [details, setDetails] = useState({ name: '', email: '', phone: '', notes: '', privacy: false, marketing: false });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, BookingFieldError>>>({});
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>({ text: '', error: false });
  const [alternatives, setAlternatives] = useState<OnlineSlot[]>([]);
  const [result, setResult] = useState<{ status: 'confirmed' | 'pending'; email: string } | null>(null);
  const seq = useRef(0);
  const busy = useRef(false);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const timeHeading = useRef<HTMLHeadingElement>(null);

  const group = party > maxOnlineParty;
  const fieldError = (key: string) => (fieldErrors[key] ? m.fields[fieldErrors[key] as BookingFieldError] : undefined);

  /** Pide las horas libres (solo vale la última respuesta) y deja la hora elegida si sigue libre. */
  async function refresh(next: { party: number; date: string | null; zoneId: string | null }) {
    const id = ++seq.current;
    setAlternatives([]);
    if (!next.date) {
      setSlots({ status: 'idle', groups: [], groupRequest: next.party > maxOnlineParty });
      return;
    }
    setSlots((s) => ({ ...s, status: 'loading' }));
    let res: SlotsResult;
    try {
      res = await loadSlots({ slug, date: next.date, partySize: next.party, zoneId: next.zoneId, token: props.mode === 'modify' ? props.token : null });
    } catch {
      res = { ok: false, error: 'generic' };
    }
    if (id !== seq.current) return;
    if (!res.ok) {
      setSlots({ status: 'error', groups: [], groupRequest: false });
      setMessage({ text: m.errors[res.error], error: true });
      return;
    }
    setSlots({ status: 'ready', groups: res.groups, groupRequest: res.groupRequest });
    setSlot((current) => (current && res.groups.some((g) => g.slots.some((s) => s.startMs === current.startMs && s.available)) ? current : null));
  }

  function change(patch: Partial<{ party: number; date: string; zoneId: string | null }>) {
    const next = { party: patch.party ?? party, date: patch.date ?? date, zoneId: patch.zoneId !== undefined ? patch.zoneId : zoneId };
    if (patch.party !== undefined) setParty(patch.party);
    if (patch.date !== undefined) setDate(patch.date);
    if (patch.zoneId !== undefined) setZoneId(patch.zoneId);
    setMessage({ text: '', error: false });
    void refresh(next);
  }

  function pickSlot(s: OnlineSlot) {
    setSlot(s);
    setAlternatives([]);
    setFieldErrors((e) => ({ ...e, startsAt: undefined }));
  }

  async function submit() {
    if (busy.current) return;
    const missing: Partial<Record<string, BookingFieldError>> = {};
    if (!date) missing.date = 'pickDate';
    if (!slot) missing.startsAt = 'pickTime';
    let checked: ReturnType<typeof bookingDetailsSchema.safeParse> | null = null;
    if (props.mode === 'create') {
      checked = bookingDetailsSchema.safeParse(details);
      if (!checked.success) Object.assign(missing, fieldCodes(checked.error));
    }
    setFieldErrors(missing);
    if (Object.keys(missing).length > 0 || !date || !slot) {
      setMessage({ text: m.fields[Object.values(missing)[0] as BookingFieldError] ?? m.errors.generic, error: true });
      return;
    }
    if (props.mode === 'create' && !token) {
      setMessage({ text: props.siteKey ? m.errors.turnstile : m.errors.turnstileMissing, error: true });
      return;
    }
    busy.current = true;
    setPending(true);
    setMessage({ text: m.sending, error: false });
    try {
      const startsAt = new Date(slot.startMs).toISOString();
      if (props.mode === 'create') {
        const res = await createOnlineBooking({
          ...details,
          slug,
          date,
          partySize: party,
          startsAt,
          zoneId,
          locale,
          turnstileToken: token ?? '',
        });
        setResetKey((k) => k + 1);
        if (res.ok) {
          setResult({ status: res.status, email: res.email });
          setMessage({ text: '', error: false });
          requestAnimationFrame(() => resultHeading.current?.focus());
        } else {
          setFieldErrors(res.fieldErrors ?? {});
          setMessage({ text: m.errors[res.error], error: true });
          if (res.error === 'slotTaken') {
            setSlot(null);
            setAlternatives(res.alternatives ?? []);
            void refreshKeepAlternatives(res.alternatives ?? []);
          }
        }
      } else {
        const res = await modifyOnlineBooking({ slug, token: props.token, date, partySize: party, startsAt, zoneId });
        if (res.ok) {
          setMessage({ text: m.modifiedNotice, error: false });
          router.refresh();
        } else {
          setMessage({ text: m.errors[res.error], error: true });
          if (res.error === 'slotTaken') {
            setSlot(null);
            void refreshKeepAlternatives(res.alternatives ?? []);
          }
        }
      }
    } catch {
      setMessage({ text: m.errors.generic, error: true });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  /** Tras «se acaba de ocupar»: vuelve a pedir el día y enseña las alternativas. */
  async function refreshKeepAlternatives(alts: OnlineSlot[]) {
    await refresh({ party, date, zoneId });
    setAlternatives(alts);
    timeHeading.current?.focus();
  }

  if (result) {
    return (
      <section aria-labelledby="booking-result" className="flex flex-col gap-3 rounded-xl border-2 border-[var(--accent)] p-5">
        <h2 id="booking-result" ref={resultHeading} tabIndex={-1} className="text-2xl font-extrabold outline-none">
          {result.status === 'confirmed' ? m.confirmedTitle : m.pendingTitle}
        </h2>
        <p className="font-semibold">
          {m.summary(capitalize(formatIsoDate(date ?? '', locale)), slot?.label ?? '', m.partyOption(party))}
        </p>
        <p>{result.status === 'confirmed' ? m.confirmedText : m.pendingText}</p>
        <p>{m.emailSent(result.email)}</p>
      </section>
    );
  }

  const busyProps = pending ? { 'aria-disabled': true as const } : {};

  return (
    <form
      noValidate
      className="flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <section className="flex flex-col gap-2">
        <label htmlFor="booking-party" className="text-lg font-bold">
          {m.partyLabel}
        </label>
        <select id="booking-party" value={party} onChange={(e) => change({ party: Number(e.target.value) })} className={`${inputClass} max-w-xs`}>
          {PARTY_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {m.partyOption(n)}
            </option>
          ))}
        </select>
        <p className="text-sm text-neutral-700 empty:hidden" aria-live="polite">
          {group ? m.groupNotice(maxOnlineParty) : ''}
        </p>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="booking-date-label" aria-describedby={fieldError('date') ? 'booking-date-err' : undefined}>
        <h2 id="booking-date-label" className="text-lg font-bold">
          {m.dateLabel}
        </h2>
        <BookingCalendar locale={locale} m={m} openDates={props.openDates} min={props.minDate} max={props.maxDate} selected={date} onSelect={(d) => change({ date: d })} />
        {fieldError('date') && (
          <p id="booking-date-err" className="text-sm font-medium text-red-700">
            {fieldError('date')}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="booking-time-label">
        <h2 id="booking-time-label" ref={timeHeading} tabIndex={-1} className="text-lg font-bold outline-none">
          {m.timeLabel}
        </h2>
        <p role="status" className="text-sm text-neutral-700 empty:hidden">
          {slots.status === 'idle'
            ? m.pickDayFirst
            : slots.status === 'loading'
              ? m.loadingTimes
              : slots.status === 'ready' && !slots.groups.some((g) => g.slots.some((s) => s.available))
                ? m.noTimes
                : ''}
        </p>
        {alternatives.length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg border-2 border-[var(--accent)] p-3">
            <p className="font-semibold">{m.alternatives}</p>
            <SlotPicker groups={[{ serviceKey: 'alt', serviceName: '', slots: alternatives }]} selected={slot?.startMs ?? null} takenLabel={m.timeTaken} onSelect={pickSlot} />
          </div>
        )}
        {slots.status === 'ready' && <SlotPicker groups={slots.groups} selected={slot?.startMs ?? null} takenLabel={m.timeTaken} onSelect={pickSlot} />}
        {fieldError('startsAt') && <p className="text-sm font-medium text-red-700">{fieldError('startsAt')}</p>}
      </section>

      {zones.length > 1 && !group && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-lg font-bold">{m.zoneLabel}</legend>
          {[{ id: null, name: m.anyZone }, ...zones].map((z) => (
            <label key={z.id ?? 'any'} className="flex items-center gap-2">
              <input type="radio" name="zone" checked={zoneId === z.id} onChange={() => change({ zoneId: z.id })} className="size-4 accent-neutral-900" />
              <span>{z.name}</span>
            </label>
          ))}
        </fieldset>
      )}

      {props.mode === 'create' && (
        <section className="flex flex-col gap-4" aria-labelledby="booking-details-label">
          <h2 id="booking-details-label" className="text-lg font-bold">
            {m.detailsTitle}
          </h2>
          <PublicInput id="booking-name" label={m.name} autoComplete="name" maxLength={120} value={details.name} error={fieldError('name')} onChange={(e) => setDetails({ ...details, name: e.target.value })} />
          <PublicInput id="booking-email" label={m.email} type="email" autoComplete="email" inputMode="email" value={details.email} hint={m.emailHint} error={fieldError('email')} onChange={(e) => setDetails({ ...details, email: e.target.value })} />
          <PublicInput id="booking-phone" label={m.phone} type="tel" autoComplete="tel" inputMode="tel" value={details.phone} hint={m.phoneHint} error={fieldError('phone')} onChange={(e) => setDetails({ ...details, phone: e.target.value })} />
          <PublicTextArea id="booking-notes" label={m.notes} rows={3} maxLength={500} value={details.notes} hint={m.notesHint} error={fieldError('notes')} onChange={(e) => setDetails({ ...details, notes: e.target.value })} />
          <div className="flex flex-col gap-2 rounded-lg bg-neutral-50 p-3 text-sm">
            <p>
              {m.privacyInfo(props.privacy.holder)}{' '}
              <a href={props.privacy.href} target="_blank" rel="noopener" className="font-semibold underline">
                {m.privacyLink}
              </a>
            </p>
            <PublicCheckbox id="booking-privacy" label={m.privacyAccept} checked={details.privacy} error={fieldError('privacy')} onChange={(v) => setDetails({ ...details, privacy: v })} />
          </div>
          <PublicCheckbox id="booking-marketing" label={m.marketing(props.restaurantName)} checked={details.marketing} onChange={(v) => setDetails({ ...details, marketing: v })} />
          {props.siteKey ? (
            <TurnstileWidget siteKey={props.siteKey} locale={locale} label={m.securityCheck} resetKey={resetKey} onToken={setToken} />
          ) : (
            <p className="font-semibold text-red-700">{m.errors.turnstileMissing}</p>
          )}
        </section>
      )}

      <div className="flex flex-col gap-3">
        <div>
          <button type="submit" className={accentButton} aria-busy={pending} {...busyProps}>
            {pending ? m.sending : props.mode === 'modify' ? m.saveChanges : group ? m.submitRequest : m.submit}
          </button>
        </div>
        {/* Siempre montadas: los avisos se anuncian al cambiar. */}
        <p aria-live="polite" className={message.text && !message.error ? 'font-semibold' : 'sr-only'}>
          {message.error ? '' : message.text}
        </p>
        <p role="alert" className={message.text && message.error ? 'font-semibold text-red-700' : 'sr-only'}>
          {message.error ? message.text : ''}
        </p>
      </div>
    </form>
  );
}
