'use client';

import { useRouter } from 'next/navigation';
import { useReducer, useRef, useState } from 'react';
import { createOnlineBooking, loadSlots, modifyOnlineBooking, type SlotsResult } from '@/lib/actions/booking';
import { failureText, firstInvalid, flowReducer, initialFlow, isUnchanged, modifiedText, submitErrors, zoneFor, type FlowField, type FlowInitial } from '@/lib/booking/flow';
import { capitalize, formatIsoDate } from '@/lib/booking/format';
import type { OnlineSlot, PublicZone } from '@/lib/booking/online';
import { bookingDetailsSchema, fieldCodes } from '@/lib/booking/schemas';
import { getBookingMessages, type BookingError, type BookingFieldError } from '@/lib/i18n/booking';
import type { Locale } from '@/lib/i18n/locales';
import { BookingCalendar } from './BookingCalendar';
import { useManageNotice } from './ManageNotice';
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
  initial: FlowInitial;
};

type Message = { text: string; error: boolean };
type FieldErrors = Partial<Record<string, BookingFieldError>>;
/** Lo que se envía: lo que enseña el resumen y con lo que se vuelven a pedir las horas si se ocupa. */
type Sent = { party: number; date: string; slot: OnlineSlot; zoneId: string | null };

const PARTY_OPTIONS = Array.from({ length: 50 }, (_, i) => i + 1);
const FIELD_IDS: Record<Exclude<FlowField, 'date' | 'startsAt'>, string> = {
  partySize: 'booking-party',
  name: 'booking-name',
  email: 'booking-email',
  phone: 'booking-phone',
  notes: 'booking-notes',
  privacy: 'booking-privacy',
};

function detailErrors(details: unknown): FieldErrors {
  const checked = bookingDetailsSchema.safeParse(details);
  return checked.success ? {} : fieldCodes(checked.error);
}

/**
 * Reserva online y cambio con el enlace: personas → día → hora → zona → datos → resultado, en el idioma de la web.
 * Las horas las calcula el servidor (loadSlots); la BD lo vuelve a comprobar al guardar. Nunca lanza: los fallos se
 * enseñan en el idioma del comensal en una región aria-live siempre montada, y no se envía dos veces. El estado de
 * lo elegido y de las horas vive en flowReducer (src/lib/booking/flow.ts): solo vale la última petición de horas.
 */
export function BookingFlow(props: CreateFlowProps | ModifyFlowProps) {
  const { slug, locale, zones, maxOnlineParty } = props;
  const m = getBookingMessages(locale);
  const router = useRouter();
  const announce = useManageNotice();
  const [state, dispatch] = useReducer(flowReducer, props.mode === 'modify' ? props.initial : null, initialFlow);
  const [details, setDetails] = useState({ name: '', email: '', phone: '', notes: '', privacy: false, marketing: false });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message>({ text: '', error: false });
  const [result, setResult] = useState<{ status: 'confirmed' | 'pending'; email: string; summary: string } | null>(null);
  const seq = useRef(0);
  const sayId = useRef(0);
  const busy = useRef(false);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const timeHeading = useRef<HTMLHeadingElement>(null);
  const dateBox = useRef<HTMLDivElement>(null);
  const timeBox = useRef<HTMLDivElement>(null);

  const { party, date, zoneId, slot } = state;
  const group = party > maxOnlineParty;
  const fieldError = (key: string) => (fieldErrors[key] ? m.fields[fieldErrors[key] as BookingFieldError] : undefined);

  /** Pone el aviso; antes lo vacía, para que se vuelva a anunciar aunque sea el mismo texto. */
  function say(text: string, error = false) {
    const id = ++sayId.current;
    setMessage({ text: '', error });
    if (!text) return;
    requestAnimationFrame(() => {
      if (id === sayId.current) setMessage({ text, error });
    });
  }

  /** Pide las horas de la petición `id`. Devuelve si la respuesta seguía vigente (si no, no se aplica nada). */
  async function load(id: number, next: { party: number; date: string | null; zoneId: string | null }): Promise<boolean> {
    if (!next.date) return id === seq.current;
    let res: SlotsResult;
    try {
      res = await loadSlots({
        slug,
        date: next.date,
        partySize: next.party,
        zoneId: zoneFor(next.party, next.zoneId, maxOnlineParty),
        token: props.mode === 'modify' ? props.token : null,
      });
    } catch {
      res = { ok: false, error: 'generic' };
    }
    if (id !== seq.current) return false;
    if (res.ok) {
      dispatch({ type: 'loaded', seq: id, groups: res.groups });
    } else {
      dispatch({ type: 'failed', seq: id });
      say(m.errors[res.error], true);
    }
    return true;
  }

  function change(patch: { party?: number; date?: string; zoneId?: string | null }) {
    // Mientras se envía, ni el día ni las personas ni la zona cambian (los controles están aria-disabled).
    if (busy.current) return;
    const id = ++seq.current;
    dispatch({ type: 'change', seq: id, ...patch });
    if (patch.date !== undefined) setFieldErrors((e) => ({ ...e, date: undefined }));
    say('');
    void load(id, { party: patch.party ?? party, date: patch.date ?? date, zoneId: patch.zoneId !== undefined ? patch.zoneId : zoneId });
  }

  function pickSlot(s: OnlineSlot) {
    dispatch({ type: 'pick', slot: s });
    setFieldErrors((e) => ({ ...e, startsAt: undefined }));
  }

  /** Foco al campo con error, después de pintarlo (así se lee con su error). */
  function focusField(field: FlowField) {
    requestAnimationFrame(() => {
      const target =
        field === 'date'
          ? dateBox.current?.querySelector<HTMLElement>('[data-date][tabindex="0"]')
          : field === 'startsAt'
            ? (timeBox.current?.querySelector<HTMLElement>('button[aria-pressed]:not([aria-disabled])') ?? timeHeading.current)
            : document.getElementById(FIELD_IDS[field]);
      target?.focus();
    });
  }

  /** «Se acaba de ocupar»: vuelve a pedir el día, enseña las alternativas y, si sigue vigente, lleva el foco a «Hora». */
  async function showAlternatives(alternatives: OnlineSlot[], sent: Sent) {
    const id = ++seq.current;
    dispatch({ type: 'taken', seq: id, alternatives });
    if (await load(id, sent)) timeHeading.current?.focus();
  }

  function fail(error: BookingError, serverFields: FieldErrors | undefined, alternatives: OnlineSlot[] | undefined, sent: Sent) {
    setFieldErrors(serverFields ?? {});
    say(failureText(m, error, serverFields), true);
    const first = serverFields ? firstInvalid(serverFields) : null;
    if (first) focusField(first);
    if (error === 'slotTaken') void showAlternatives(alternatives ?? [], sent);
  }

  async function submit() {
    if (busy.current) return;
    const errors = submitErrors(state, props.mode === 'create' ? detailErrors(details) : {});
    setFieldErrors(errors);
    const first = firstInvalid(errors);
    // Cualquier error bloquea el envío, también uno con una clave fuera de FIELD_ORDER (sin campo al que ir).
    if (Object.keys(errors).length > 0 || !state.date || !state.slot) {
      say(failureText(m, 'generic', errors), true);
      if (first) focusField(first);
      return;
    }
    // Instantánea de lo enviado: el resumen y las alternativas no dependen del estado vivo.
    const sent: Sent = { party, date: state.date, slot: state.slot, zoneId: zoneFor(party, zoneId, maxOnlineParty) };
    if (props.mode === 'modify' && isUnchanged(props.initial, { ...sent, startMs: sent.slot.startMs })) {
      say(m.nothingChanged);
      return;
    }
    if (props.mode === 'create' && !token) {
      say(props.siteKey ? m.errors.turnstile : m.errors.turnstileMissing, true);
      return;
    }
    busy.current = true;
    setPending(true);
    say(m.sending);
    try {
      const startsAt = new Date(sent.slot.startMs).toISOString();
      if (props.mode === 'create') {
        const res = await createOnlineBooking({
          ...details,
          slug,
          date: sent.date,
          partySize: sent.party,
          startsAt,
          zoneId: sent.zoneId,
          locale,
          turnstileToken: token ?? '',
        });
        if (res.ok) {
          setResult({ status: res.status, email: res.email, summary: m.summary(capitalize(formatIsoDate(sent.date, locale)), sent.slot.label, m.partyOption(sent.party)) });
          say('');
          requestAnimationFrame(() => resultHeading.current?.focus());
        } else {
          fail(res.error, res.fieldErrors, res.alternatives, sent);
        }
      } else {
        const res = await modifyOnlineBooking({ slug, token: props.token, date: sent.date, partySize: sent.party, startsAt, zoneId: sent.zoneId });
        if (res.ok) {
          // En la página del enlace, el aviso y el foco van a su título (router.refresh() puede desmontar este flujo).
          const text = modifiedText(m, res.status);
          if (announce) {
            say('');
            announce(text);
          } else {
            say(text);
          }
          router.refresh();
        } else {
          fail(res.error, undefined, res.alternatives, sent);
        }
      }
    } catch {
      say(m.errors.generic, true);
    } finally {
      busy.current = false;
      setPending(false);
      // Un token de Turnstile vale para un intento: se pide otro tras cada envío, también si la llamada lanza.
      if (props.mode === 'create') setResetKey((k) => k + 1);
    }
  }

  if (result) {
    return (
      <section aria-labelledby="booking-result" className="flex flex-col gap-3 rounded-xl border-2 border-[var(--accent)] p-5">
        <h2 id="booking-result" ref={resultHeading} tabIndex={-1} className="text-2xl font-extrabold outline-none">
          {result.status === 'confirmed' ? m.confirmedTitle : m.pendingTitle}
        </h2>
        <p className="font-semibold">{result.summary}</p>
        <p>{result.status === 'confirmed' ? m.confirmedText : m.pendingText}</p>
        <p>{m.emailSent(result.email)}</p>
      </section>
    );
  }

  const timeStatus =
    state.status === 'idle'
      ? m.pickDayFirst
      : state.status === 'loading'
        ? m.loadingTimes
        : state.status === 'ready' && !state.groups.some((g) => g.slots.some((s) => s.available))
          ? m.noTimes
          : '';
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
        <select
          id="booking-party"
          value={party}
          onChange={(e) => change({ party: Number(e.target.value) })}
          {...busyProps}
          className={`${inputClass} max-w-xs`}
        >
          {PARTY_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {m.partyOption(n)}
            </option>
          ))}
        </select>
        <p className={group ? 'text-sm text-neutral-700' : 'sr-only'} aria-live="polite">
          {group ? m.groupNotice(maxOnlineParty) : ''}
        </p>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="booking-date-label">
        <h2 id="booking-date-label" className="text-lg font-bold">
          {m.dateLabel}
        </h2>
        <div ref={dateBox}>
          <BookingCalendar
            locale={locale}
            m={m}
            openDates={props.openDates}
            min={props.minDate}
            max={props.maxDate}
            selected={date}
            describedBy={fieldError('date') ? 'booking-date-err' : undefined}
            busy={pending}
            onSelect={(d) => change({ date: d })}
          />
        </div>
        {fieldError('date') && (
          <p id="booking-date-err" className="text-sm font-medium text-red-700">
            {fieldError('date')}
          </p>
        )}
      </section>

      <section ref={timeBox} className="flex flex-col gap-3" aria-labelledby="booking-time-label">
        <h2 id="booking-time-label" ref={timeHeading} tabIndex={-1} className="text-lg font-bold outline-none">
          {m.timeLabel}
        </h2>
        <p role="status" className={timeStatus ? 'text-sm text-neutral-700' : 'sr-only'}>
          {timeStatus}
        </p>
        {state.alternatives.length > 0 && (
          <div className="rounded-lg border-2 border-[var(--accent)] p-3">
            <SlotPicker
              groups={[{ serviceKey: 'alt', serviceName: m.alternatives, slots: state.alternatives }]}
              selected={slot?.startMs ?? null}
              takenLabel={m.timeTaken}
              describedBy={fieldError('startsAt') ? 'booking-time-err' : undefined}
              onSelect={pickSlot}
            />
          </div>
        )}
        {state.status === 'ready' && (
          <SlotPicker
            groups={state.groups}
            selected={slot?.startMs ?? null}
            takenLabel={m.timeTaken}
            describedBy={fieldError('startsAt') ? 'booking-time-err' : undefined}
            onSelect={pickSlot}
          />
        )}
        {fieldError('startsAt') && (
          <p id="booking-time-err" className="text-sm font-medium text-red-700">
            {fieldError('startsAt')}
          </p>
        )}
      </section>

      {zones.length > 1 && !group && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-lg font-bold">{m.zoneLabel}</legend>
          {[{ id: null, name: m.anyZone }, ...zones].map((z) => (
            <label key={z.id ?? 'any'} className="flex items-center gap-2">
              <input type="radio" name="zone" checked={zoneId === z.id} onChange={() => change({ zoneId: z.id })} {...busyProps} className="size-4 accent-neutral-900" />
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
                <span className="sr-only">{` ${m.newTab}`}</span>
              </a>
            </p>
            <PublicCheckbox id="booking-privacy" label={m.privacyAccept} checked={details.privacy} error={fieldError('privacy')} onChange={(v) => setDetails({ ...details, privacy: v })} />
          </div>
          <PublicCheckbox id="booking-marketing" label={m.marketing(props.restaurantName)} checked={details.marketing} onChange={(v) => setDetails({ ...details, marketing: v })} />
          {props.siteKey ? (
            <TurnstileWidget siteKey={props.siteKey} locale={locale} label={m.securityCheck} failedText={m.errors.turnstile} retryLabel={m.retry} resetKey={resetKey} onToken={setToken} />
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
