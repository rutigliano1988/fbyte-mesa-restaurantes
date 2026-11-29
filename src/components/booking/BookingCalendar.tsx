'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { addMonths, calendarKey, monthGrid, monthOf, moveDate } from '@/lib/booking/calendar';
import { formatIsoDate, formatMonth, weekdayNames } from '@/lib/booking/format';
import type { BookingMessages } from '@/lib/i18n/booking';
import type { Locale } from '@/lib/i18n/locales';
import { focusRing } from './styles';

type Props = {
  locale: Locale;
  m: Pick<BookingMessages, 'dateLabel' | 'prevMonth' | 'nextMonth' | 'dayUnavailable'>;
  /** Días que se pueden elegir (abiertos y dentro de la antelación). */
  openDates: readonly string[];
  min: string;
  max: string;
  selected: string | null;
  /** id del error del día, asociado a los botones de los días. */
  describedBy?: string;
  /** Mientras se envía: ningún día se puede elegir (aria-disabled; siguen recibiendo el foco). */
  busy?: boolean;
  onSelect: (date: string) => void;
};

/**
 * Calendario de un mes: los días cerrados o fuera de la antelación salen deshabilitados (aria-disabled, siguen
 * recibiendo el foco). Teclado: un único punto de tabulación; flechas, Inicio/Fin y Re Pág/Av Pág.
 */
export function BookingCalendar({ locale, m, openDates, min, max, selected, describedBy, busy = false, onSelect }: Props) {
  const open = useMemo(() => new Set(openDates), [openDates]);
  const [focus, setFocus] = useState(selected ?? openDates[0] ?? min);
  const month = monthOf(focus);
  const grid = useRef<HTMLTableElement>(null);
  const moveFocus = useRef(false);
  const headingId = useId();
  const short = useMemo(() => weekdayNames(locale, 'short'), [locale]);
  const long = useMemo(() => weekdayNames(locale, 'long'), [locale]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${focus}"]`)?.focus();
  }, [focus]);

  function onKeyDown(e: KeyboardEvent<HTMLTableElement>) {
    const key = calendarKey(e);
    if (!key) return;
    e.preventDefault();
    const next = moveDate(focus, key, { min, max });
    // En el borde (min, max) la tecla no mueve nada: el efecto no tiene que volver a enfocar.
    if (next === focus) return;
    moveFocus.current = true;
    setFocus(next);
  }

  function goMonth(n: number) {
    const target = `${addMonths(month, n)}-01`;
    setFocus(target < min ? min : target > max ? max : target);
  }

  const canPrev = addMonths(month, -1) >= monthOf(min);
  const canNext = addMonths(month, 1) <= monthOf(max);
  const navButton = `rounded-lg border-2 border-neutral-300 px-3 py-1.5 font-bold aria-disabled:opacity-40 ${focusRing}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={navButton} aria-disabled={!canPrev || undefined} onClick={() => canPrev && goMonth(-1)}>
          <span aria-hidden="true">‹</span> <span className="sr-only">{m.prevMonth}</span>
        </button>
        <p id={headingId} aria-live="polite" className="font-bold first-letter:uppercase">
          {formatMonth(month, locale)}
        </p>
        <button type="button" className={navButton} aria-disabled={!canNext || undefined} onClick={() => canNext && goMonth(1)}>
          <span className="sr-only">{m.nextMonth}</span> <span aria-hidden="true">›</span>
        </button>
      </div>
      <table ref={grid} aria-labelledby={headingId} onKeyDown={onKeyDown} className="w-full table-fixed border-separate border-spacing-1 text-center">
        <thead>
          <tr>
            {short.map((d, i) => (
              <th key={d} scope="col" className="text-xs font-semibold text-neutral-600">
                <abbr title={long[i]} className="no-underline">
                  {d}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(month).map((week) => (
            <tr key={week.find(Boolean)}>
              {week.map((date, i) => {
                if (!date) return <td key={`empty-${i}`} />;
                const enabled = open.has(date);
                const isSelected = date === selected;
                return (
                  <td key={date}>
                    <button
                      type="button"
                      data-date={date}
                      tabIndex={date === focus ? 0 : -1}
                      aria-pressed={isSelected}
                      aria-disabled={!enabled || busy || undefined}
                      aria-describedby={describedBy}
                      onClick={() => {
                        setFocus(date);
                        if (enabled && !busy) onSelect(date);
                      }}
                      className={
                        `h-11 w-full rounded-lg font-bold tabular-nums ${focusRing} ` +
                        (isSelected
                          ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                          : enabled
                            ? 'border-2 border-neutral-300 bg-white hover:border-neutral-600'
                            : 'cursor-not-allowed text-neutral-400 line-through')
                      }
                    >
                      {Number(date.slice(8))}
                      <span className="sr-only">
                        {`, ${formatIsoDate(date, locale)}`}
                        {!enabled && `, ${m.dayUnavailable}`}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
