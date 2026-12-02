-- Mesa · Hito 5A · borrar los datos de un cliente (anonimizar): a mano, solo el Administrador, y automáticamente a los
-- 3 años sin actividad (una vez al día, desde la tarea horaria). La ficha y sus reservas se quedan, sin datos
-- personales, para las estadísticas.

/**
 * Borra los datos personales de un cliente y de sus reservas y descarta sus emails por enviar. Sin comprobaciones:
 * la llaman anonymize_customer y anonymize_inactive_customers con la ficha ya bloqueada. Los contadores y
 * last_visit_at se quedan. Sin huella del enlace ni avisos, el enlace del comensal deja de funcionar y el trigger de
 * emails no anota nada.
 */
create or replace function public.anonymize_customer_data(p_restaurant_id uuid, p_customer_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.customers c
     set name = 'Cliente anonimizado', email = null, phone = null, notes = null, tags = '{}',
         marketing_opt_in = false, marketing_opt_in_at = null, anonymized_at = now()
   where c.id = p_customer_id and c.restaurant_id = p_restaurant_id;
  update public.reservations x
     set contact_email = null, contact_phone = null, notes = null, internal_notes = null,
         manage_token_hash = null, notify_customer = false
   where x.customer_id = p_customer_id and x.restaurant_id = p_restaurant_id;
  update public.email_outbox o
     set status = 'skipped', last_error = 'ANONYMIZED'
   where o.restaurant_id = p_restaurant_id and o.status in ('pending', 'sending', 'failed')
     and o.reservation_id in (
       select x.id from public.reservations x where x.customer_id = p_customer_id and x.restaurant_id = p_restaurant_id);
end $$;

/** Reservas que impiden anonimizar: pendientes o confirmadas que empiezan después de p_now, o en mesa. */
create or replace function public.customer_has_upcoming(p_restaurant_id uuid, p_customer_id uuid, p_now timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.reservations x
     where x.customer_id = p_customer_id and x.restaurant_id = p_restaurant_id
       and (x.status = 'seated' or (x.status in ('pending', 'confirmed') and x.starts_at > p_now)))
$$;

/**
 * «Borrar sus datos» (solo el Administrador). Con reservas por delante, HAS_UPCOMING_RESERVATIONS (el panel las lista
 * y pide cancelarlas antes); ya anonimizada, CUSTOMER_ANONYMIZED. Lo anota con quién lo hizo.
 */
create or replace function public.anonymize_customer(p_customer_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.customers;
begin
  c := public.lock_customer_for(p_customer_id, '{admin}');
  if c.anonymized_at is not null then
    raise exception 'CUSTOMER_ANONYMIZED' using errcode = 'P0001';
  end if;
  if public.customer_has_upcoming(c.restaurant_id, c.id, now()) then
    raise exception 'HAS_UPCOMING_RESERVATIONS' using errcode = 'P0001';
  end if;
  perform public.anonymize_customer_data(c.restaurant_id, c.id);
  perform public.log_customer_action(c.restaurant_id, c.id, 'anonymized', auth.uid(), null);
end $$;

-- Privilegios: las auxiliares, para nadie; borrar, solo usuarios autenticados (y dentro, solo el Administrador).
revoke execute on function public.anonymize_customer_data(uuid, uuid),
  public.customer_has_upcoming(uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke execute on function public.anonymize_customer(uuid) from public, anon, service_role;
grant execute on function public.anonymize_customer(uuid) to authenticated;
