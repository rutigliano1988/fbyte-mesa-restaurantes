-- Mesa · Hito 4B · enlace del comensal (ver, modificar y cancelar con el token) y nuevas versiones de las funciones
-- del panel que crean y cambian reservas (id, aviso por email y huella del enlace). Las del enlace, solo service_role.

/** La reserva de ese enlace en ese restaurante activo (para update si p_lock), o nada. */
create or replace function public.reservation_by_token(p_slug text, p_token_hash text, p_lock boolean)
returns public.reservations language plpgsql security definer set search_path = '' as $$
declare
  v public.reservations%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  if p_lock then
    select x.* into v from public.reservations x
      join public.restaurants r on r.id = x.restaurant_id
     where r.slug = lower(btrim(coalesce(p_slug, ''))) and r.status = 'active' and x.manage_token_hash = p_token_hash
       for update of x;
  else
    select x.* into v from public.reservations x
      join public.restaurants r on r.id = x.restaurant_id
     where r.slug = lower(btrim(coalesce(p_slug, ''))) and r.status = 'active' and x.manage_token_hash = p_token_hash;
  end if;
  if not found then
    return null;
  end if;
  return v;
end $$;

/** ¿Puede el comensal cambiar o cancelar? Pendiente o confirmada y antes del límite de cancelación. */
create or replace function public.customer_can_change(p_status public.reservation_status, p_starts_at timestamptz, p_cancel_limit_hours integer)
returns boolean language sql stable set search_path = '' as $$
  select p_status in ('pending', 'confirmed') and now() < p_starts_at - make_interval(hours => p_cancel_limit_hours)
$$;

/**
 * Página del enlace: nombre del cliente, día, hora, personas, zona, notas, estado e idioma, y si se puede cambiar
 * y hasta cuándo. Ni teléfono ni email. null si el token no existe o es de otro restaurante.
 */
create or replace function public.get_public_reservation(p_slug text, p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v public.reservations%rowtype;
  s public.booking_settings;
  v_zone record;
begin
  v := public.reservation_by_token(p_slug, p_token_hash, false);
  if v.id is null then
    return null;
  end if;
  s := public.booking_settings_of(v.restaurant_id);
  select z.id, z.name into v_zone
    from public.reservation_tables rt
    join public.tables t on t.id = rt.table_id and t.restaurant_id = rt.restaurant_id
    join public.zones z on z.id = t.zone_id and z.restaurant_id = t.restaurant_id
   where rt.reservation_id = v.id and rt.restaurant_id = v.restaurant_id
   order by z.position, t.position, t.name collate "C"
   limit 1;
  return jsonb_build_object(
    'status', v.status,
    'starts_at', v.starts_at,
    'ends_at', v.ends_at,
    'party_size', v.party_size,
    'customer_name', (select c.name from public.customers c where c.id = v.customer_id and c.restaurant_id = v.restaurant_id),
    'notes', v.notes,
    'locale', v.locale,
    'zone_id', v_zone.id,
    'zone_name', v_zone.name,
    'change_until', v.starts_at - make_interval(hours => s.cancel_limit_hours),
    'can_change', public.customer_can_change(v.status, v.starts_at, s.cancel_limit_hours),
    'online_enabled', s.online_enabled
  );
end $$;

/**
 * El comensal cambia día, hora, personas o zona: solo en pendiente o confirmada, antes del límite (si no,
 * CHANGE_CLOSED) y con la reserva online activada (BOOKING_CLOSED). Se vuelve a asignar mesa como en el alta (o
 * solicitud sin mesa por encima del máximo online); con confirmación manual queda pendiente,
 * salvo que no cambien ni la hora ni las personas: entonces conserva su estado (y, sin cambio de zona, o en un grupo, no se toca nada).
 * Devuelve {"status", "table_ids"}.
 */
create or replace function public.modify_public_reservation(
  p_slug text, p_token_hash text, p_party integer, p_starts_at timestamptz, p_zone_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.reservations%rowtype;
  s public.booking_settings;
  v_ends timestamptz;
  v_table uuid;
  v_status public.reservation_status;
  v_same boolean;
  v_cur_zone uuid;
  v_cur_tables jsonb;
begin
  perform set_config('mesa.actor', 'customer', true);
  v := public.reservation_by_token(p_slug, p_token_hash, true);
  if v.id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  s := public.booking_settings_of(v.restaurant_id);
  if not public.customer_can_change(v.status, v.starts_at, s.cancel_limit_hours) then
    raise exception 'CHANGE_CLOSED' using errcode = 'P0001';
  end if;
  if not s.online_enabled then
    raise exception 'BOOKING_CLOSED' using errcode = 'P0001';
  end if;
  if p_party is null or p_party not between 1 and 50 or p_starts_at is null
     or (p_zone_id is not null and not exists (select 1 from public.zones z where z.id = p_zone_id and z.restaurant_id = v.restaurant_id)) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  -- Misma hora y mismas personas: la reserva conserva su estado (no vuelve a pendiente). Sin cambio de zona, no se toca
  -- nada (ni mesa ni avisos) y se devuelve lo que ya tiene.
  v_same := p_starts_at = v.starts_at and p_party = v.party_size;
  if v_same then
    select z.id into v_cur_zone
      from public.reservation_tables rt
      join public.tables t on t.id = rt.table_id and t.restaurant_id = rt.restaurant_id
      join public.zones z on z.id = t.zone_id and z.restaurant_id = t.restaurant_id
     where rt.reservation_id = v.id and rt.restaurant_id = v.restaurant_id
     order by z.position, t.position, t.name collate "C"
     limit 1;
    if p_zone_id is null or p_zone_id = v_cur_zone or p_party > s.max_online_party then
      select coalesce(jsonb_agg(rt.table_id order by rt.table_id), '[]'::jsonb) into v_cur_tables
        from public.reservation_tables rt where rt.reservation_id = v.id and rt.restaurant_id = v.restaurant_id;
      return jsonb_build_object('status', v.status, 'table_ids', v_cur_tables);
    end if;
  end if;
  if not public.is_bookable_slot(v.restaurant_id, p_starts_at) then
    raise exception 'SLOT_UNAVAILABLE' using errcode = 'P0001';
  end if;
  v_ends := p_starts_at + make_interval(mins => public.reservation_duration(v.restaurant_id, p_party));
  perform public.lock_reservation_days(v.restaurant_id, array[tstzrange(v.starts_at, v.ends_at), tstzrange(p_starts_at, v_ends)]);
  if p_party <= s.max_online_party then
    v_table := public.pick_online_table(v.restaurant_id, p_party, p_starts_at, v_ends, p_zone_id, v.id);
    if v_table is null then
      raise exception 'SLOT_TAKEN' using errcode = 'P0001';
    end if;
    v_status := case when v_same then v.status when s.auto_confirm then 'confirmed' else 'pending' end;
  else
    v_status := case when v_same then v.status else 'pending' end;
  end if;
  begin
    -- Primero se sueltan las mesas: si no, el trigger las movería a la hora nueva y podrían chocar.
    delete from public.reservation_tables rt where rt.reservation_id = v.id and rt.restaurant_id = v.restaurant_id;
    update public.reservations
       set starts_at = p_starts_at, ends_at = v_ends, party_size = p_party, status = v_status,
           previous_status = case when v_status <> v.status then null else previous_status end,
           status_changed_at = case when v_status <> v.status then now() else status_changed_at end
     where id = v.id;
    if v_table is not null then
      insert into public.reservation_tables (reservation_id, table_id, restaurant_id) values (v.id, v_table, v.restaurant_id);
    end if;
  exception when exclusion_violation then
    raise exception 'SLOT_TAKEN' using errcode = 'P0001';
  end;
  return jsonb_build_object('status', v_status,
                            'table_ids', case when v_table is null then '[]'::jsonb else jsonb_build_array(v_table) end);
end $$;

/** El comensal cancela: solo en pendiente o confirmada y antes del límite (si no, CHANGE_CLOSED). */
create or replace function public.cancel_public_reservation(p_slug text, p_token_hash text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.reservations%rowtype;
  s public.booking_settings;
begin
  perform set_config('mesa.actor', 'customer', true);
  v := public.reservation_by_token(p_slug, p_token_hash, true);
  if v.id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  s := public.booking_settings_of(v.restaurant_id);
  if not public.customer_can_change(v.status, v.starts_at, s.cancel_limit_hours) then
    raise exception 'CHANGE_CLOSED' using errcode = 'P0001';
  end if;
  update public.reservations
     set status = 'cancelled_customer', previous_status = v.status, status_changed_at = now()
   where id = v.id;
end $$;

-- Panel: nuevas versiones (los parámetros nuevos van al final y con valor por defecto, así el código del 4A sigue
-- funcionando entre la migración y el despliegue) ---------------------------------------------------------------
drop function public.create_panel_reservation(uuid, timestamptz, integer, integer, uuid[], boolean, text, text, text, text, text);
drop function public.update_panel_reservation(uuid, uuid, timestamptz, integer, integer, uuid[], boolean, text, text);

/**
 * Reserva del panel (por teléfono): nace confirmada. Mesas: p_force → sin mesa; sin p_table_ids → la propuesta;
 * con p_table_ids → esas. p_duration_min null → la del tramo. p_id: el id que pone la app (si no, uno nuevo).
 * p_notify_customer: el cliente recibe los emails (exige email, p_id y la huella del enlace). El email y el teléfono
 * escritos se guardan como contacto de la reserva (sus emails van ahí), aunque la ficha que se une tenga otros.
 * Devuelve {"id": …, "table_ids": […]}.
 */
create or replace function public.create_panel_reservation(
  p_restaurant_id uuid, p_starts_at timestamptz, p_duration_min integer, p_party_size integer,
  p_table_ids uuid[], p_force boolean,
  p_customer_name text, p_customer_phone text, p_customer_email text,
  p_notes text, p_internal_notes text,
  p_id uuid default null, p_notify_customer boolean default false, p_token_hash text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_duration integer;
  v_ends timestamptz;
  v_tables uuid[];
  v_customer uuid;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_notify boolean := coalesce(p_notify_customer, false);
begin
  perform set_config('mesa.actor', 'staff', true);
  if not public.has_role(p_restaurant_id, '{admin,manager,staff}') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_starts_at is null or p_party_size is null or p_party_size not between 1 and 50
     or (p_duration_min is not null and (p_duration_min not between 15 and 720 or p_duration_min % 15 <> 0))
     or nullif(btrim(p_customer_name), '') is null
     or (nullif(btrim(p_customer_phone), '') is null and nullif(btrim(p_customer_email), '') is null)
     or (v_notify and (p_id is null or nullif(btrim(p_customer_email), '') is null
                       or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$')) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  v_duration := coalesce(p_duration_min, public.reservation_duration(p_restaurant_id, p_party_size));
  v_ends := p_starts_at + make_interval(mins => v_duration);
  perform public.lock_reservation_days(p_restaurant_id, array[tstzrange(p_starts_at, v_ends)]);
  v_tables := public.resolve_reservation_tables(p_restaurant_id, p_party_size, p_starts_at, v_ends, p_table_ids, p_force, null, null);
  v_customer := public.upsert_customer(p_restaurant_id, p_customer_name, p_customer_phone, p_customer_email);
  begin
    insert into public.reservations (id, restaurant_id, customer_id, party_size, starts_at, ends_at, status, source,
                                     notes, internal_notes, created_by, notify_customer, manage_token_hash,
                                     contact_email, contact_phone)
    values (v_id, p_restaurant_id, v_customer, p_party_size, p_starts_at, v_ends, 'confirmed', 'phone',
            nullif(btrim(p_notes), ''), nullif(btrim(p_internal_notes), ''), auth.uid(),
            v_notify, case when v_notify then p_token_hash end,
            lower(nullif(btrim(p_customer_email), '')), nullif(btrim(p_customer_phone), ''));
    insert into public.reservation_tables (reservation_id, table_id, restaurant_id)
    select v_id, t, p_restaurant_id from unnest(v_tables) t;
  exception
    when exclusion_violation then
      raise exception 'SLOT_TAKEN' using errcode = 'P0001';
    when unique_violation or check_violation then
      raise exception 'INVALID_INPUT' using errcode = '22023';
  end;
  return jsonb_build_object('id', v_id, 'table_ids', to_jsonb(v_tables));
end $$;

/**
 * Cambia hora, personas, duración, mesas y notas de una reserva activa (igual que en el 4A). p_notify_customer:
 * null = no se toca; true = el cliente recibe los emails (exige email de contacto de la reserva o, si no, de la ficha
 * del cliente y, si la reserva aún no tiene enlace, la huella p_token_hash); false = deja de recibirlos.
 */
create or replace function public.update_panel_reservation(
  p_restaurant_id uuid, p_reservation_id uuid, p_starts_at timestamptz, p_duration_min integer, p_party_size integer,
  p_table_ids uuid[], p_force boolean, p_notes text, p_internal_notes text,
  p_notify_customer boolean default null, p_token_hash text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.reservations%rowtype;
  v_ends timestamptz;
  v_current uuid[];
  v_tables uuid[];
  v_token text;
begin
  perform set_config('mesa.actor', 'staff', true);
  if not public.has_role(p_restaurant_id, '{admin,manager,staff}') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_starts_at is null or p_party_size is null or p_party_size not between 1 and 50 or p_duration_min is null
     or p_duration_min not between 15 and 720 or p_duration_min % 15 <> 0 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  select * into r from public.reservations x where x.id = p_reservation_id and x.restaurant_id = p_restaurant_id for update;
  if not found then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if r.status not in ('pending', 'confirmed', 'seated') then
    raise exception 'RESERVATION_CLOSED' using errcode = 'P0001';
  end if;
  v_token := r.manage_token_hash;
  if p_notify_customer then
    if r.source = 'walk_in' or coalesce(r.contact_email, (
      select c.email from public.customers c where c.id = r.customer_id and c.restaurant_id = p_restaurant_id
    )) is null then
      raise exception 'NO_CUSTOMER_EMAIL' using errcode = 'P0001';
    end if;
    v_token := coalesce(v_token, case when p_token_hash ~ '^[0-9a-f]{64}$' then p_token_hash end);
    if v_token is null then
      raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;
  end if;
  v_ends := p_starts_at + make_interval(mins => p_duration_min);
  v_current := array(select rt.table_id from public.reservation_tables rt
                      where rt.reservation_id = r.id and rt.restaurant_id = p_restaurant_id order by rt.table_id);
  perform public.lock_reservation_days(p_restaurant_id, array[tstzrange(r.starts_at, r.ends_at), tstzrange(p_starts_at, v_ends)]);
  -- Mismas mesas y misma hora (p. ej., solo cambian las notas): no se vuelve a mirar si están libres o bloqueadas.
  if not coalesce(p_force, false) and cardinality(v_current) > 0 and p_table_ids is not null
     and array(select distinct x from unnest(p_table_ids) x order by x) = v_current
     and p_starts_at = r.starts_at and v_ends = r.ends_at then
    v_tables := v_current;
    if (select coalesce(sum(t.max_capacity), 0) from public.tables t
         where t.id = any (v_current) and t.restaurant_id = p_restaurant_id) < p_party_size then
      raise exception 'TABLE_TOO_SMALL' using errcode = 'P0001';
    end if;
  elsif not coalesce(p_force, false) and p_table_ids is not null and cardinality(p_table_ids) = 0 and cardinality(v_current) = 0 then
    -- Array vacío explícito en una reserva que ya no tiene mesa (p. ej., editar una forzada sin mesa): sigue sin mesa.
    v_tables := '{}';
  else
    v_tables := public.resolve_reservation_tables(p_restaurant_id, p_party_size, p_starts_at, v_ends, p_table_ids, p_force,
                                                  r.id, v_current);
  end if;
  begin
    -- Primero se sueltan las mesas que se van: si no, el trigger las movería a la hora nueva y chocarían con otras.
    delete from public.reservation_tables rt where rt.reservation_id = r.id and not (rt.table_id = any (v_tables));
    update public.reservations
       set starts_at = p_starts_at, ends_at = v_ends, party_size = p_party_size,
           notes = nullif(btrim(p_notes), ''), internal_notes = nullif(btrim(p_internal_notes), ''),
           notify_customer = coalesce(p_notify_customer, notify_customer),
           manage_token_hash = v_token
     where id = r.id;
    insert into public.reservation_tables (reservation_id, table_id, restaurant_id)
    select r.id, t, p_restaurant_id from unnest(v_tables) t
     where not (t = any (v_current));
  exception
    when exclusion_violation then
      raise exception 'SLOT_TAKEN' using errcode = 'P0001';
    when unique_violation then
      raise exception 'INVALID_INPUT' using errcode = '22023';
  end;
  return jsonb_build_object('id', r.id, 'table_ids', to_jsonb(v_tables));
end $$;

/**
 * Día del panel (igual que en el 4A, misma firma y permisos) con el contacto de cada reserva: contact_email y
 * contact_phone (null si no lo tiene, p. ej. las de antes del 4B; la app usa entonces el de la ficha).
 */
create or replace function public.get_booking_day(p_restaurant_id uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_until timestamptz := p_to + interval '12 hours';
begin
  if not (public.is_member(p_restaurant_id) or public.is_platform_admin()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '3 days' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'reservations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'party_size', r.party_size,
               'status', r.status, 'previous_status', r.previous_status, 'source', r.source,
               'notes', r.notes, 'internal_notes', r.internal_notes, 'created_at', r.created_at,
               'contact_email', r.contact_email, 'contact_phone', r.contact_phone,
               'table_ids', coalesce((
                 select jsonb_agg(rt.table_id order by rt.table_id)
                   from public.reservation_tables rt where rt.reservation_id = r.id
               ), '[]'::jsonb),
               'customer', case when c.id is null then null else jsonb_build_object(
                 'id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email, 'tags', to_jsonb(c.tags),
                 'visits_count', c.visits_count, 'no_show_count', c.no_show_count, 'cancel_count', c.cancel_count
               ) end
             ) order by r.starts_at, r.created_at, r.id)
        from public.reservations r
        left join public.customers c on c.id = r.customer_id and c.restaurant_id = r.restaurant_id
       where r.restaurant_id = p_restaurant_id and r.starts_at >= p_from and r.starts_at < p_to
    ), '[]'::jsonb),
    'occupancy', coalesce((
      select jsonb_agg(jsonb_build_object(
               'reservation_id', rt.reservation_id, 'table_id', rt.table_id, 'starts_at', rt.starts_at, 'ends_at', rt.ends_at
             ) order by rt.starts_at, rt.table_id)
        from public.reservation_tables rt
       where rt.restaurant_id = p_restaurant_id and rt.active and rt.starts_at < v_until and rt.ends_at > p_from
    ), '[]'::jsonb),
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id, 'table_id', b.table_id, 'starts_at', b.starts_at, 'ends_at', b.ends_at, 'reason', b.reason
             ) order by b.starts_at, b.id)
        from public.blocks b
       where b.restaurant_id = p_restaurant_id and b.starts_at < v_until and b.ends_at > p_from
    ), '[]'::jsonb)
  );
end $$;

-- Privilegios -----------------------------------------------------------------------------------------------------
revoke execute on function public.reservation_by_token(text, text, boolean),
  public.customer_can_change(public.reservation_status, timestamptz, integer)
  from public, anon, authenticated, service_role;
revoke execute on function public.get_public_reservation(text, text),
  public.modify_public_reservation(text, text, integer, timestamptz, uuid),
  public.cancel_public_reservation(text, text)
  from public, anon, authenticated;
grant execute on function public.get_public_reservation(text, text),
  public.modify_public_reservation(text, text, integer, timestamptz, uuid),
  public.cancel_public_reservation(text, text)
  to service_role;
revoke execute on function
  public.create_panel_reservation(uuid, timestamptz, integer, integer, uuid[], boolean, text, text, text, text, text, uuid, boolean, text),
  public.update_panel_reservation(uuid, uuid, timestamptz, integer, integer, uuid[], boolean, text, text, boolean, text)
  from public, anon;
grant execute on function
  public.create_panel_reservation(uuid, timestamptz, integer, integer, uuid[], boolean, text, text, text, text, text, uuid, boolean, text),
  public.update_panel_reservation(uuid, uuid, timestamptz, integer, integer, uuid[], boolean, text, text, boolean, text)
  to authenticated;
