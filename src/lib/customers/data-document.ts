import { CUSTOMER_TAG_LABELS_ES, SOURCE_LABELS_ES, STATUS_LABELS_ES, type CustomerTag, type ReservationSource, type ReservationStatus } from '@/lib/reservations/codes';
import { formatPhoneDisplay } from '@/lib/reservations/phone';
import { dateInZone, dateTimeInZone, plural } from './format';

export type DataExportReservation = {
  startsMs: number;
  partySize: number;
  status: ReservationStatus;
  source: ReservationSource;
  notes: string | null;
  internalNotes: string | null;
  /** Contacto de la reserva: lo que se escribió al reservar (puede no ser el de la ficha). */
  contactEmail: string | null;
  contactPhone: string | null;
  /** Cuándo aceptó la política de privacidad (solo en las reservas online). */
  privacyAcceptedMs: number | null;
};

export type DataExportInput = {
  restaurant: { name: string; legalName: string | null; timeZone: string };
  customer: {
    name: string;
    phone: string | null;
    email: string | null;
    tags: CustomerTag[];
    notes: string | null;
    visitsCount: number;
    noShowCount: number;
    cancelCount: number;
    lastVisitMs: number | null;
    createdMs: number;
    marketingOptIn: boolean;
    marketingOptInMs: number | null;
  };
  /** Todas sus reservas, en cualquier orden (el documento las ordena de la más reciente a la más antigua). */
  reservations: DataExportReservation[];
  generatedMs: number;
};

/** Un apartado del documento: título y líneas (cada una, un párrafo; `indent`, detalle de la línea anterior). */
export type DocLine = { text: string; indent?: boolean };
export type DocSection = { heading: string; lines: DocLine[] };
export type DataDocument = { title: string; intro: string[]; sections: DocSection[] };

const line = (text: string, indent = false): DocLine => (indent ? { text, indent } : { text });

/** «email · teléfono», o solo el que haya. */
const reservationContact = (r: DataExportReservation): string =>
  [r.contactEmail, r.contactPhone && formatPhoneDisplay(r.contactPhone)].filter(Boolean).join(' · ');

/** Los apartados del PDF del derecho de acceso (art. 15 RGPD): ficha, consentimientos, notas internas y reservas. */
export function customerDataDocument(input: DataExportInput): DataDocument {
  const { restaurant, customer: c } = input;
  const tz = restaurant.timeZone;
  const reservations = [...input.reservations].sort((a, b) => b.startsMs - a.startsMs);
  const holder = restaurant.legalName && restaurant.legalName !== restaurant.name ? `${restaurant.name} (${restaurant.legalName})` : restaurant.name;
  const privacy = reservations
    .filter((r) => r.privacyAcceptedMs !== null)
    .sort((a, b) => (b.privacyAcceptedMs as number) - (a.privacyAcceptedMs as number));

  return {
    title: `Datos de ${c.name}`,
    intro: [
      `Restaurante: ${holder}`,
      `Generado el ${dateTimeInZone(input.generatedMs, tz)}`,
      'Copia de los datos personales que el restaurante guarda de este cliente (derecho de acceso, art. 15 RGPD).',
    ],
    sections: [
      {
        heading: 'Ficha',
        lines: [
          line(`Nombre: ${c.name}`),
          line(`Teléfono: ${c.phone ? formatPhoneDisplay(c.phone) : '—'}`),
          line(`Email: ${c.email ?? '—'}`),
          line(`Etiquetas: ${c.tags.length > 0 ? c.tags.map((t) => CUSTOMER_TAG_LABELS_ES[t]).join(', ') : 'ninguna'}`),
          line(`Cliente desde: ${dateInZone(c.createdMs, tz)}`),
          line(
            `${plural(c.visitsCount, 'visita', 'visitas')} · ${plural(c.noShowCount, 'no-show', 'no-shows')} · ` +
              plural(c.cancelCount, 'cancelación', 'cancelaciones'),
          ),
          line(`Última visita: ${c.lastVisitMs === null ? '—' : dateInZone(c.lastVisitMs, tz)}`),
        ],
      },
      {
        heading: 'Consentimientos',
        lines: [
          line(
            !c.marketingOptIn
              ? 'Comunicaciones comerciales: no'
              : c.marketingOptInMs === null
                ? 'Comunicaciones comerciales: sí (fecha no registrada)'
                : `Comunicaciones comerciales: sí, desde el ${dateTimeInZone(c.marketingOptInMs, tz)}`,
          ),
          ...(privacy.length === 0
            ? [line('Política de privacidad: no consta que la aceptara en una reserva online.')]
            : privacy.map((r) =>
                line(
                  `Política de privacidad aceptada el ${dateTimeInZone(r.privacyAcceptedMs as number, tz)} ` +
                    `al reservar online para el ${dateTimeInZone(r.startsMs, tz)}`,
                ),
              )),
        ],
      },
      {
        heading: 'Notas internas de la ficha',
        lines: c.notes ? c.notes.split('\n').map((t) => line(t)) : [line('Sin notas.')],
      },
      {
        heading: `Reservas (${reservations.length})`,
        lines:
          reservations.length === 0
            ? [line('Sin reservas.')]
            : reservations.flatMap((r) => [
                line(
                  `${dateTimeInZone(r.startsMs, tz)} · ${plural(r.partySize, 'persona', 'personas')} · ` +
                    `${STATUS_LABELS_ES[r.status]} · ${SOURCE_LABELS_ES[r.source]}`,
                ),
                ...(r.contactEmail || r.contactPhone ? [line(`Contacto de la reserva: ${reservationContact(r)}`, true)] : []),
                ...(r.notes ? [line(`Notas del cliente: ${r.notes}`, true)] : []),
                ...(r.internalNotes ? [line(`Notas internas: ${r.internalNotes}`, true)] : []),
              ]),
      },
    ],
  };
}
