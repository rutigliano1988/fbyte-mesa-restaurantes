import type { CustomerEmailKind } from '@/lib/email/outbox-rules';
import type { ReservationStatus } from '@/lib/reservations/codes';

/** Códigos de error que devuelven las acciones públicas (nunca el texto de la BD). */
export const BOOKING_ERRORS = [
  'slotTaken',
  'unavailable',
  'changeClosed',
  'tooMany',
  'tooManyChanges',
  'turnstile',
  'turnstileMissing',
  'bookingClosed',
  'notFound',
  'generic',
] as const;
export type BookingError = (typeof BOOKING_ERRORS)[number];

/** Errores de los campos del formulario público (los mismos esquemas en el navegador y en el servidor). */
export const BOOKING_FIELD_ERRORS = [
  'nameRequired',
  'nameTooLong',
  'emailInvalid',
  'phoneRequired',
  'phoneInvalid',
  'notesTooLong',
  'notesInvalid',
  'privacyRequired',
  'partyInvalid',
  'pickDate',
  'pickTime',
] as const;
export type BookingFieldError = (typeof BOOKING_FIELD_ERRORS)[number];

/** Textos de la reserva online, del enlace del comensal y de sus emails (voz neutra de las páginas públicas). */
export type BookingMessages = {
  book: string;
  bookTitle: (restaurant: string) => string;
  bookIntro: string;
  partyLabel: string;
  partyOption: (n: number) => string;
  groupNotice: (max: number) => string;
  dateLabel: string;
  prevMonth: string;
  nextMonth: string;
  dayUnavailable: string;
  timeLabel: string;
  pickDayFirst: string;
  loadingTimes: string;
  noTimes: string;
  timeTaken: string;
  zoneLabel: string;
  anyZone: string;
  detailsTitle: string;
  name: string;
  email: string;
  emailHint: string;
  phone: string;
  phoneHint: string;
  notes: string;
  notesHint: string;
  privacyInfo: (holder: string) => string;
  privacyAccept: string;
  privacyLink: string;
  /** Texto oculto tras un enlace que abre otra pestaña. */
  newTab: string;
  marketing: (restaurant: string) => string;
  securityCheck: string;
  /** Volver a cargar la comprobación de seguridad si no ha cargado. */
  retry: string;
  submit: string;
  submitRequest: string;
  sending: string;
  summary: (date: string, time: string, party: string) => string;
  confirmedTitle: string;
  confirmedText: string;
  pendingTitle: string;
  pendingText: string;
  emailSent: (email: string) => string;
  alternatives: string;
  noAlternatives: string;
  errors: Record<BookingError, string>;
  fields: Record<BookingFieldError, string>;
  phoneOnlyTitle: string;
  phoneOnlyText: string;
  phoneOnlyNoPhone: string;
  manageTitle: string;
  status: Record<ReservationStatus, string>;
  detailName: string;
  detailDate: string;
  detailTime: string;
  detailParty: string;
  detailZone: string;
  detailNotes: string;
  changeUntil: (date: string, time: string) => string;
  /** Reserva aún modificable, pero sin horas online (o con la reserva online desactivada): cancelar o llamar. */
  noChangeHours: (date: string, time: string) => string;
  modifyTitle: string;
  saveChanges: string;
  cancelBooking: string;
  cancelQuestion: string;
  cancelYes: string;
  cancelNo: string;
  cancelledNotice: string;
  modifiedNotice: string;
  /** Tras modificar, si la reserva queda pendiente de que la confirme el restaurante. */
  modifiedPendingNotice: string;
  nothingChanged: string;
  callToChange: (phone: string) => string;
  contactToChange: string;
  notFoundTitle: string;
  notFoundText: string;
  privacyTitle: string;
  emails: {
    subject: Record<CustomerEmailKind, (restaurant: string) => string>;
    heading: Record<CustomerEmailKind, string>;
    intro: Record<CustomerEmailKind, string>;
    stillPending: string;
    manage: string;
    directions: string;
    callUs: (phone: string) => string;
    calendarNote: string;
    icsTitle: (restaurant: string) => string;
  };
};
