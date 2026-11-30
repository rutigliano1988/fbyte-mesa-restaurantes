import { EMAIL_KIND_LABELS_ES, EMAIL_STATUS_LABELS_ES, failedEmailText } from '@/lib/email/outbox-rules';
import type { ReservationEmail } from '@/lib/reservations/data';
import { formatDayEs, formatTime, localParts } from '@/lib/reservations/time';
import { EmailRetryButton } from './EmailRetryButton';

const STATUS_STYLES: Record<ReservationEmail['status'], string> = {
  pending: 'border-ink/30 text-muted',
  sending: 'border-ink/30 text-muted',
  sent: 'border-navy text-navy-dark',
  failed: 'border-red-700 text-red-800',
  skipped: 'border-ink/20 text-muted',
};

/** Historial de emails de una reserva: tipo, estado y fecha; si alguno falló, el aviso y «Reintentar». */
export function ReservationEmails({
  restaurantId,
  emails,
  timeZone,
  readOnly,
}: {
  restaurantId: string;
  emails: ReservationEmail[];
  timeZone: string;
  readOnly: boolean;
}) {
  if (emails.length === 0) return <p className="text-sm text-muted">Esta reserva no ha enviado ningún email.</p>;
  const when = (ms: number) => `${formatDayEs(localParts(ms, timeZone).date)}, ${formatTime(ms, timeZone)}`;
  return (
    <ul className="flex flex-col gap-3">
      {emails.map((e) => (
        <li key={e.id} className="flex flex-col gap-1.5 border-b border-ink/10 pb-3 last:border-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-bold">{EMAIL_KIND_LABELS_ES[e.kind]}</span>
            <span className={`inline-flex rounded-full border-2 px-2 py-0.5 text-xs font-bold ${STATUS_STYLES[e.status]}`}>{EMAIL_STATUS_LABELS_ES[e.status]}</span>
          </p>
          <p className="text-sm text-muted">{e.sentMs ? `Enviado el ${when(e.sentMs)}` : `Anotado el ${when(e.createdMs)}`}</p>
          {e.status === 'failed' && (
            <>
              <p className="text-sm font-medium text-red-800">{failedEmailText(e.kind)}</p>
              {!readOnly && <EmailRetryButton restaurantId={restaurantId} outboxId={e.id} label={EMAIL_KIND_LABELS_ES[e.kind]} />}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
