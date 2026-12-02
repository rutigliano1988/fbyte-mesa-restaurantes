import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { CsvCustomer } from './csv';
import type { DataExportInput } from './data-document';
import type { TeamMember } from './audit';
import type { CustomerListParams } from './list-params';
import {
  AUDIT_COLUMNS,
  CSV_COLUMNS,
  CUSTOMER_COLUMNS,
  EXPORT_RESERVATION_COLUMNS,
  parseAuditRows,
  parseCsvCustomers,
  parseCustomerDetail,
  parseCustomerList,
  parseCustomerReservations,
  parseExportReservations,
  RESERVATION_COLUMNS,
  type AuditRow,
  type CustomerDetail,
  type CustomerList,
  type CustomerReservation,
} from './rows';

/** PostgREST devuelve como mucho 1000 filas por petición: lo largo se lee por páginas. */
export const READ_PAGE = 1000;
export const HISTORY_LIMIT = 100;
export const AUDIT_PER_PAGE = 50;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Código de PostgREST cuando se pide un rango más allá del total (HTTP 416). */
const RANGE_NOT_SATISFIABLE = 'PGRST103';

/** Todas las filas, pidiendo de READ_PAGE en READ_PAGE (la consulta tiene que ordenar de forma estable). `context` es la tabla, para el error. */
export async function readAll<T>(fetchPage: (from: number, to: number) => Page<T>, context: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += READ_PAGE) {
    const { data, error } = await fetchPage(from, from + READ_PAGE - 1);
    if (error) throw new Error(`${context}: ${error.message}`);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < READ_PAGE) return out;
  }
}

export type RestaurantFacts = { name: string; legalName: string | null; timeZone: string };

/** Nombre, razón social y zona horaria del restaurante (RLS: sus miembros y FByte en soporte). */
export async function getRestaurantFacts(restaurantId: string): Promise<RestaurantFacts> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('restaurants').select('name, legal_name, timezone').eq('id', restaurantId).single();
  if (error || !data) throw new Error(`restaurants: ${error?.message ?? 'sin datos'}`);
  const r = data as { name: string; legal_name: string | null; timezone: string };
  return { name: r.name, legalName: r.legal_name, timeZone: r.timezone };
}

/** Una página de la lista, buscada y filtrada en la BD (search_customers, con RLS). */
export async function searchCustomers(restaurantId: string, p: CustomerListParams): Promise<CustomerList> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('search_customers', {
    p_restaurant_id: restaurantId,
    p_query: p.q,
    p_tag: p.tag,
    p_filter: p.filter,
    p_order: p.order,
    p_page: p.page,
  });
  if (error) throw new Error(`search_customers: ${error.message}`);
  return parseCustomerList(data);
}

/** La ficha de un cliente del restaurante, o null si no es suya. */
export async function getCustomer(restaurantId: string, customerId: string): Promise<CustomerDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .select(CUSTOMER_COLUMNS)
    .eq('id', customerId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();
  if (error) throw new Error(`customers: ${error.message}`);
  return data ? parseCustomerDetail(data) : null;
}

/** Sus reservas, de la más reciente a la más antigua (como mucho HISTORY_LIMIT), y cuántas tiene en total. */
export async function getCustomerReservations(
  restaurantId: string,
  customerId: string,
): Promise<{ items: CustomerReservation[]; total: number }> {
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from('reservations')
    .select(RESERVATION_COLUMNS, { count: 'exact' })
    .eq('restaurant_id', restaurantId)
    .eq('customer_id', customerId)
    .order('starts_at', { ascending: false })
    .order('id')
    .limit(HISTORY_LIMIT);
  if (error) throw new Error(`reservations: ${error.message}`);
  return { items: parseCustomerReservations(data ?? []), total: count ?? 0 };
}

/** Las que impiden borrar sus datos, como `customer_has_upcoming`: en mesa, o pendientes/confirmadas que aún no han empezado. */
export async function getActiveReservations(restaurantId: string, customerId: string, nowMs = Date.now()): Promise<CustomerReservation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('reservations')
    .select(RESERVATION_COLUMNS)
    .eq('restaurant_id', restaurantId)
    .eq('customer_id', customerId)
    .or(`status.eq.seated,and(status.in.(pending,confirmed),starts_at.gt.${new Date(nowMs).toISOString()})`)
    .order('starts_at')
    .order('id')
    .limit(200);
  if (error) throw new Error(`reservations: ${error.message}`);
  return parseCustomerReservations(data ?? []);
}

/** Clientes con consentimiento comercial y sin anonimizar, para el CSV (todas las páginas). */
export async function getMarketingCustomers(restaurantId: string): Promise<CsvCustomer[]> {
  const supabase = await createClient();
  const rows = await readAll((from, to) =>
    supabase
      .from('customers')
      .select(CSV_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .eq('marketing_opt_in', true)
      .is('anonymized_at', null)
      .order('name')
      .order('id')
      .range(from, to),
    'customers',
  );
  return parseCsvCustomers(rows);
}

/** Todo lo que va en el PDF de sus datos, o null si no es del restaurante o ya está anonimizada. */
export async function getCustomerDataExport(restaurantId: string, customerId: string, generatedMs: number): Promise<DataExportInput | null> {
  const customer = await getCustomer(restaurantId, customerId);
  if (!customer || customer.anonymizedMs !== null) return null;
  const supabase = await createClient();
  const [restaurant, rows] = await Promise.all([
    getRestaurantFacts(restaurantId),
    readAll((from, to) =>
      supabase
        .from('reservations')
        .select(EXPORT_RESERVATION_COLUMNS)
        .eq('restaurant_id', restaurantId)
        .eq('customer_id', customerId)
        .order('starts_at', { ascending: false })
        .order('id')
        .range(from, to),
    'reservations',
    ),
  ]);
  return {
    restaurant,
    customer: {
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      tags: customer.tags,
      notes: customer.notes,
      visitsCount: customer.visitsCount,
      noShowCount: customer.noShowCount,
      cancelCount: customer.cancelCount,
      lastVisitMs: customer.lastVisitMs,
      createdMs: customer.createdMs,
      marketingOptIn: customer.marketingOptIn,
      marketingOptInMs: customer.marketingOptInMs,
    },
    reservations: parseExportReservations(rows),
    generatedMs,
  };
}

export type AuditEntryView = AuditRow & { customerName: string | null; customerAnonymized: boolean };
export type AuditPage = { total: number; entries: AuditEntryView[]; team: TeamMember[] };

/**
 * Una página del registro (RLS: el Administrador y FByte en soporte), de la más reciente a la más antigua, con el
 * nombre actual de cada cliente (anonimizado: «Cliente anonimizado») y el equipo para saber quién fue.
 */
export async function getAuditPage(restaurantId: string, page: number): Promise<AuditPage> {
  const supabase = await createClient();
  const from = (page - 1) * AUDIT_PER_PAGE;
  const [log, team] = await Promise.all([
    supabase
      .from('customer_audit_log')
      .select(AUDIT_COLUMNS, { count: 'exact' })
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, from + AUDIT_PER_PAGE - 1),
    supabase.rpc('restaurant_team', { p_restaurant_id: restaurantId }),
  ]);
  let total = log.count ?? 0;
  if (log.error) {
    if (log.error.code !== RANGE_NOT_SATISFIABLE) throw new Error(`customer_audit_log: ${log.error.message}`);
    // Página más allá del final (URL a mano, o tras la purga diaria): sin entradas, pero con el total real.
    const counted = await supabase.from('customer_audit_log').select('id', { count: 'exact', head: true }).eq('restaurant_id', restaurantId);
    if (counted.error) throw new Error(`customer_audit_log: ${counted.error.message}`);
    total = counted.count ?? 0;
  }
  if (team.error) throw new Error(`restaurant_team: ${team.error.message}`);
  const rows = parseAuditRows(log.data ?? []);
  const ids = [...new Set(rows.map((r) => r.customerId).filter((id): id is string => id !== null))];
  const names = new Map<string, { name: string; anonymized: boolean }>();
  if (ids.length > 0) {
    const { data, error } = await supabase.from('customers').select('id, name, anonymized_at').eq('restaurant_id', restaurantId).in('id', ids);
    if (error) throw new Error(`customers: ${error.message}`);
    for (const c of (data ?? []) as { id: string; name: string; anonymized_at: string | null }[]) {
      names.set(c.id, { name: c.name, anonymized: c.anonymized_at !== null });
    }
  }
  return {
    total,
    entries: rows.map((r) => {
      const c = r.customerId ? names.get(r.customerId) : undefined;
      return { ...r, customerName: c?.name ?? null, customerAnonymized: c?.anonymized ?? false };
    }),
    team: ((team.data ?? []) as { user_id: string; full_name: string | null; email: string }[]).map((m) => ({
      userId: m.user_id,
      name: m.full_name,
      email: m.email,
    })),
  };
}
