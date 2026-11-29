import type { OnlineSlot, SlotGroup } from '@/lib/booking/online';
import { focusRing } from './styles';

/** Horas agrupadas por servicio. Las completas salen deshabilitadas (aria-disabled) con «completa» para lectores. */
export function SlotPicker({
  groups,
  selected,
  takenLabel,
  describedBy,
  onSelect,
}: {
  groups: readonly SlotGroup[];
  selected: number | null;
  takenLabel: string;
  /** id del error de la hora, asociado a los botones de las horas. */
  describedBy?: string;
  onSelect: (slot: OnlineSlot) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <fieldset key={g.serviceKey} className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">{g.serviceName}</legend>
          <div className="flex flex-wrap gap-2">
            {g.slots.map((s) => {
              const isSelected = s.startMs === selected;
              return (
                <button
                  key={s.startMs}
                  type="button"
                  aria-pressed={isSelected}
                  aria-disabled={!s.available || undefined}
                  aria-describedby={describedBy}
                  onClick={() => s.available && onSelect(s)}
                  className={
                    `min-w-20 rounded-lg px-3 py-2 font-bold tabular-nums ${focusRing} ` +
                    (isSelected
                      ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                      : s.available
                        ? 'border-2 border-neutral-300 bg-white hover:border-neutral-600'
                        : 'cursor-not-allowed border-2 border-neutral-200 bg-neutral-100 text-neutral-400 line-through')
                  }
                >
                  {s.label}
                  {!s.available && <span className="sr-only">{`, ${takenLabel}`}</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
