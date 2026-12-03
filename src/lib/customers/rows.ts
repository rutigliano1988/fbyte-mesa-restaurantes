import { z } from 'zod';
import { CUSTOMER_TAGS, RESERVATION_SOURCES, RESERVATION_STATUSES, type CustomerTag, type ReservationSource, type ReservationStatus } from '@/lib/reservations/codes';
import { AUDIT_ACTIONS, type AuditAction } from './audit';
import type { CsvCustomer } from './csv';
import type { DataExportReservation } from './data-document';

const int = z.number().int();
/** Instante de la BD → ms (null si no hay). */
const instant = z.string().transform((v, ctx) => {
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) {
    ctx.addIssue({ code: 'custom', message: 'fecha no válida' });
    return z.NEVER;
  }
  return ms;
});
const maybeInstant = instant.nullable();
/** Solo las etiquetas conocidas, en su orden. */
const tags = z.array(z.string()).transform((v): CustomerTag[] => CUSTOMER_TAGS.filter((t) => v.includes(t)));

// Lista ---------------------------------------------------------------------------------------------------------
export type CustomerListItem = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  tags: CustomerTag[];
  visitsCount: number;
  noShowCount: number;
  lastVisitMs: number | null;
  marketingOptIn: boolean;
  anonymized: boolean;
};
export type CustomerList = { total: number; customers: CustomerListItem[] };

const listSchema = z.object({
  total: int,
  customers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      phone: z.string().nullable(),
      email: z.string().nullable(),
      tags,
      visits_count: int,
      no_show_count: int,
      last_visit_at: maybeInstant,
      marketing_opt_in: z.boolean(),
      anonymized_at: maybeInstant,
    }),
  ),
});

/** JSON de search_customers → lista. Lanza si no tiene la forma esperada. */
export function parseCustomerList(json: unknown): CustomerList {
  const d = listSchema.parse(json);
  return {
    total: d.total,
    customers: d.customers.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      tags: c.tags,
      visitsCount: c.visits_count,
      noShowCount: c.no_show_count,
      lastVisitMs: c.last_visit_at,
      marketingOptIn: c.marketing_opt_in,
      anonymized: c.anonymized_at !== null,
    })),
  };
}

// Ficha ---------------------------------------------------------------------------------------------------------
export const CUSTOMER_COLUMNS =
  'id, name, phone, email, notes, tags, visits_count, no_show_count, cancel_count, last_visit_at, marketing_opt_in, marketing_opt_in_at, anonymized_at, created_at';

export type CustomerDetail = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  tags: CustomerTag[];
  visitsCount: number;
  noShowCount: number;
  cancelCount: number;
  lastVisitMs: number | null;
  marketingOptIn: boolean;
  marketingOptInMs: number | null;
  anonymizedMs: number | null;
  createdMs: number;
};

const detailSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  notes: z.string().nullable(),
  tags,
  visits_count: int,
  no_show_count: int,
  cancel_count: int,
  last_visit_at: maybeInstant,
  marketing_opt_in: z.boolean(),
  marketing_opt_in_at: maybeInstant,
  anonymized_at: maybeInstant,
  created_at: instant,
});

export function parseCustomerDetail(row: unknown): CustomerDetail {
  const c = detailSchema.parse(row);
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    notes: c.notes,
    tags: c.tags,
    visitsCount: c.visits_count,
    noShowCount: c.no_show_count,
    cancelCount: c.cancel_count,
    lastVisitMs: c.last_visit_at,
    marketingOptIn: c.marketing_opt_in,
    marketingOptInMs: c.marketing_opt_in_at,
    anonymizedMs: c.anonymized_at,
    createdMs: c.created_at,
  };
}

// Reservas del cliente ------------------------------------------------------------------------------------------
export const RESERVATION_COLUMNS = 'id, starts_at, party_size, status, source';
export type CustomerReservation = { id: string; startMs: number; partySize: number; status: ReservationStatus; source: ReservationSource };

const reservationSchema = z.object({
  id: z.string(),
  starts_at: instant,
  party_size: int,
  status: z.enum(RESERVATION_STATUSES),
  source: z.enum(RESERVATION_SOURCES),
});

export function parseCustomerReservations(rows: unknown): CustomerReservation[] {
  return z
    .array(reservationSchema)
    .parse(rows)
    .map((r) => ({ id: r.id, startMs: r.starts_at, partySize: r.party_size, status: r.status, source: r.source }));
}

/**
 * Las que impiden borrar sus datos (igual que public.customer_has_upcoming): pendientes o confirmadas que aún no han
 * empezado, o en mesa. De la más próxima a la más lejana.
 */
export function upcomingBlockers(reservations: readonly CustomerReservation[], nowMs = Date.now()): CustomerReservation[] {
  return reservations
    .filter((r) => r.status === 'seated' || ((r.status === 'pending' || r.status === 'confirmed') && r.startMs > nowMs))
    .sort((a, b) => a.startMs - b.startMs);
}

// Exportación CSV y PDF -----------------------------------------------------------------------------------------
export const CSV_COLUMNS = 'id, name, email, phone, marketing_opt_in_at, visits_count, last_visit_at';

const csvSchema = z.object({
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  marketing_opt_in_at: maybeInstant,
  visits_count: int,
  last_visit_at: maybeInstant,
});

export function parseCsvCustomers(rows: unknown): CsvCustomer[] {
  return z
    .array(csvSchema)
    .parse(rows)
    .map((c) => ({
      name: c.name,
      email: c.email,
      phone: c.phone,
      marketingOptInMs: c.marketing_opt_in_at,
      visitsCount: c.visits_count,
      lastVisitMs: c.last_visit_at,
    }));
}

export const EXPORT_RESERVATION_COLUMNS =
  'id, starts_at, party_size, status, source, notes, internal_notes, contact_email, contact_phone, privacy_accepted_at';

const exportReservationSchema = z.object({
  starts_at: instant,
  party_size: int,
  status: z.enum(RESERVATION_STATUSES),
  source: z.enum(RESERVATION_SOURCES),
  notes: z.string().nullable(),
  internal_notes: z.string().nullable(),
  contact_email: z.string().nullable(),
  contact_phone: z.string().nullable(),
  privacy_accepted_at: maybeInstant,
});

export function parseExportReservations(rows: unknown): DataExportReservation[] {
  return z
    .array(exportReservationSchema)
    .parse(rows)
    .map((r) => ({
      startsMs: r.starts_at,
      partySize: r.party_size,
      status: r.status,
      source: r.source,
      notes: r.notes,
      internalNotes: r.internal_notes,
      contactEmail: r.contact_email,
      contactPhone: r.contact_phone,
      privacyAcceptedMs: r.privacy_accepted_at,
    }));
}

// Registro ------------------------------------------------------------------------------------------------------
export const AUDIT_COLUMNS = 'id, customer_id, action, actor_id, rows, created_at';
export type AuditRow = { id: string; customerId: string | null; action: AuditAction; actorId: string | null; rows: number | null; createdMs: number };

const auditSchema = z.object({
  id: z.string(),
  customer_id: z.string().nullable(),
  action: z.enum(AUDIT_ACTIONS),
  actor_id: z.string().nullable(),
  rows: int.nullable(),
  created_at: instant,
});

export function parseAuditRows(rows: unknown): AuditRow[] {
  return z
    .array(auditSchema)
    .parse(rows)
    .map((r) => ({ id: r.id, customerId: r.customer_id, action: r.action, actorId: r.actor_id, rows: r.rows, createdMs: r.created_at }));
}
