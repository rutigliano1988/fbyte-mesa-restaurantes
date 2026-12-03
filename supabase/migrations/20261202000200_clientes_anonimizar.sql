-- Mesa · Hito 5A · borrar los datos de un cliente (anonimizar): a mano, solo el Administrador, y automáticamente a los
-- 3 años sin actividad (una vez al día, desde la tarea horaria). La ficha y sus reservas se quedan, sin datos
-- personales, para las estadísticas. Al final, nuevas versiones de upsert_customer y upsert_online_customer para que
-- una reserva nunca se quede colgada de una ficha que se anonimiza a la vez.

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

-- Anonimización automática --------------------------------------------------------------------------------------
/**
 * Anonimiza los clientes sin actividad en los 3 años anteriores a p_now: ni alta ni reservas desde entonces
 * (greatest(created_at, max(starts_at)) < p_now − 3 años) y sin reservas por delante. Igual que «Borrar sus datos»,
 * pero anotado como auto_anonymized y sin actor. Después borra del registro las entradas de más de 3 años. Devuelve
 * cuántos ha anonimizado. p_now, para las pruebas; la tarea horaria pasa now().
 */
create or replace function public.anonymize_inactive_customers(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cutoff timestamptz := p_now - interval '3 years';
  v_customer record;
  v_count integer := 0;
begin
  for v_customer in
    select x.id, x.restaurant_id
      from public.customers x
     where x.anonymized_at is null and x.created_at < v_cutoff
       and not exists (
         select 1 from public.reservations r
          where r.customer_id = x.id and r.restaurant_id = x.restaurant_id and r.starts_at >= v_cutoff)
       and not public.customer_has_upcoming(x.restaurant_id, x.id, p_now)
     order by x.restaurant_id, x.id
       for update of x skip locked
  loop
    -- El cursor eligió con la instantánea de su comienzo: si el cliente ha reservado después (y antes de que se
    -- bloqueara su ficha), no lo vería. Ya bloqueada, se vuelve a comprobar con una sentencia nueva.
    if exists (
         select 1 from public.reservations r
          where r.customer_id = v_customer.id and r.restaurant_id = v_customer.restaurant_id and r.starts_at >= v_cutoff)
       or public.customer_has_upcoming(v_customer.restaurant_id, v_customer.id, p_now) then
      continue;
    end if;
    perform public.anonymize_customer_data(v_customer.restaurant_id, v_customer.id);
    perform public.log_customer_action(v_customer.restaurant_id, v_customer.id, 'auto_anonymized', null, null);
    v_count := v_count + 1;
  end loop;
  delete from public.customer_audit_log l where l.created_at < v_cutoff;
  return v_count;
end $$;

/**
 * ¿Toca lo diario? Sí en la ejecución de las 03:xx de Madrid, que existe exactamente una vez cada día (también los de
 * cambio de hora: el 2 de la madrugada se salta o se repite, el 3 no).
 */
create or replace function public.is_daily_jobs_hour(p_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select extract(hour from p_at at time zone 'Europe/Madrid') = 3
$$;

-- Tarea horaria: el mismo cuerpo que en 20261128000400_emails_tareas.sql, más lo diario del Hito 5A. Mismo nombre y sin
-- argumentos, así que el job «mesa-hourly» de pg_cron no cambia y create or replace conserva sus privilegios.
/**
 * Tarea horaria (pg_cron, actor «system»): recordatorios de las confirmadas que empiezan dentro de 23–25 h (creadas
 * hace más de 6 h, con avisos y email de contacto de la reserva o de la ficha), cierre automático de las «en mesa» 2 h después de acabar (cuenta como visita),
 * limpieza del límite de intentos, una vez al día (03:07 de Madrid) la anonimización a los 3 años y la purga del registro,
 * y aviso a la app para que vacíe la cola (si el aviso falla, lo demás se queda hecho). Sin pg_net o sin los secretos de Vault
 * (p. ej., en la BD de pruebas) no llama a nadie. Devuelve lo que ha hecho ("anonymized": null si no tocaba).
 */
create or replace function public.run_hourly_jobs() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reminders integer;
  v_completed integer;
  v_purged integer;
  v_anonymized integer;
  v_called boolean := false;
  v_site text;
  v_secret text;
begin
  perform set_config('mesa.actor', 'system', true);
  insert into public.email_outbox (restaurant_id, reservation_id, kind)
  select x.restaurant_id, x.id, 'customer_reminder'
    from public.reservations x
    join public.restaurants r on r.id = x.restaurant_id and r.status = 'active'
    left join public.customers c on c.id = x.customer_id and c.restaurant_id = x.restaurant_id
   where x.status = 'confirmed' and x.notify_customer and coalesce(x.contact_email, c.email) is not null
     and c.anonymized_at is null
     and x.starts_at between now() + interval '23 hours' and now() + interval '25 hours'
     and x.created_at < now() - interval '6 hours'
  on conflict do nothing;
  get diagnostics v_reminders = row_count;

  update public.reservations x
     set status = 'completed', previous_status = 'seated', status_changed_at = now()
   where x.status = 'seated' and x.ends_at < now() - interval '2 hours';
  get diagnostics v_completed = row_count;

  delete from public.rate_limits l where l.window_start <= now() - interval '23 hours';
  get diagnostics v_purged = row_count;

  -- Hito 5A: una vez al día (la ejecución de las 03:07 de Madrid), anonimización a los 3 años y purga del registro.
  -- Aislada: si falla, lo demás se queda hecho.
  if public.is_daily_jobs_hour(now()) then
    begin
      v_anonymized := public.anonymize_inactive_customers(now());
    exception when others then
      v_anonymized := null;
      raise warning 'run_hourly_jobs: no se pudo hacer la anonimización diaria (SQLSTATE %)', sqlstate;
    end;
  end if;

  if to_regnamespace('net') is not null and to_regclass('vault.decrypted_secrets') is not null then
    -- Aislado: si falla (permisos, secreto ausente, pg_net), los recordatorios, cierres y limpieza ya hechos se quedan.
    begin
      select d.decrypted_secret into v_site from vault.decrypted_secrets d where d.name = 'mesa_site_url';
      select d.decrypted_secret into v_secret from vault.decrypted_secrets d where d.name = 'mesa_cron_secret';
      if v_site is not null and v_secret is not null then
        perform net.http_post(
          url := rtrim(v_site, '/') || '/api/cron/hourly',
          body := '{}'::jsonb,
          headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
          timeout_milliseconds := 30000);
        v_called := true;
      end if;
    exception when others then
      v_called := false;
      raise warning 'run_hourly_jobs: no se pudo avisar a la app (SQLSTATE %)', sqlstate;
    end;
  end if;

  return jsonb_build_object('reminders', v_reminders, 'completed', v_completed, 'purged', v_purged, 'called', v_called,
                            'anonymized', v_anonymized);
end $$;


-- Privilegios: la anonimización automática, solo service_role (y la tarea horaria, que la ejecuta como dueña); la hora
-- diaria, para nadie; run_hourly_jobs sigue sin ser de nadie (la ejecuta pg_cron).
revoke execute on function public.anonymize_inactive_customers(timestamptz) from public, anon, authenticated;
grant execute on function public.anonymize_inactive_customers(timestamptz) to service_role;
revoke execute on function public.is_daily_jobs_hour(timestamptz) from public, anon, authenticated, service_role;
revoke execute on function public.run_hourly_jobs() from public, anon, authenticated, service_role;

-- Reservas y fichas anonimizadas ---------------------------------------------------------------------------------
-- upsert_customer (20261127000200_reservas_funciones.sql) y upsert_online_customer (20261128000200_reserva_publica.sql),
-- con su cuerpo tal cual y un solo cambio: si «Borrar sus datos» (o la tarea diaria) anonimiza la ficha entre la
-- búsqueda y el update, el update no toca ninguna fila; antes se devolvía igualmente su id y la reserva quedaba
-- colgada de «Cliente anonimizado» con datos personales. Ahora se vuelve a buscar y, si no hay otra, se crea una ficha
-- nueva. Misma firma: create or replace conserva sus privilegios (y se repiten los revoke, que no cambian nada).

/**
 * Busca el cliente por teléfono (E.164) y, si no, por email; si existe, actualiza el nombre y completa los datos
 * de contacto que le falten; si no, lo crea. Sin ningún dato (walk-in anónimo), null.
 */
create or replace function public.upsert_customer(p_restaurant_id uuid, p_name text, p_phone text, p_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_name text := nullif(btrim(p_name), '');
  v_phone text := nullif(btrim(p_phone), '');
  v_email text := lower(nullif(btrim(p_email), ''));
  v_id uuid;
begin
  for attempt in 1..2 loop
    v_id := null;
    if v_phone is not null then
      select c.id into v_id from public.customers c where c.restaurant_id = p_restaurant_id and c.phone = v_phone;
    end if;
    if v_id is null and v_email is not null then
      select c.id into v_id from public.customers c where c.restaurant_id = p_restaurant_id and c.email = v_email;
    end if;
    if v_id is not null then
      update public.customers c
         set name = coalesce(v_name, c.name),
             phone = coalesce(c.phone, case when not exists (
               select 1 from public.customers o where o.restaurant_id = p_restaurant_id and o.phone = v_phone) then v_phone end),
             email = coalesce(c.email, case when not exists (
               select 1 from public.customers o where o.restaurant_id = p_restaurant_id and o.email = v_email) then v_email end)
       where c.id = v_id and c.restaurant_id = p_restaurant_id and c.anonymized_at is null;
      if found then
        return v_id;
      end if;
      -- Se anonimizó entre medias (ya sin teléfono ni email): se vuelve a buscar y, si no hay otra, se crea.
      continue;
    end if;
    if v_name is null then
      return null;
    end if;
    -- Si otra reserva crea el mismo cliente a la vez, no se inserta y se vuelve a buscar.
    insert into public.customers (restaurant_id, name, phone, email)
    values (p_restaurant_id, v_name, v_phone, v_email)
    on conflict do nothing
    returning id into v_id;
    if v_id is not null then
      return v_id;
    end if;
  end loop;
  raise exception 'INVALID_INPUT' using errcode = '22023';
end $$;

/**
 * Cliente de una reserva online: se busca por email y, si no, por teléfono. No se sobrescriben nombre ni notas; solo
 * se rellenan el email o el teléfono que falten si no son de otro cliente; marketing_opt_in solo pasa a true. Una ficha
 * anonimizada no se toca (como en upsert_customer). La ficha sirve para contadores y avisos: los emails van al
 * contacto que guarda la reserva (lo tecleado), aunque la ficha tenga otro email.
 */
create or replace function public.upsert_online_customer(
  p_restaurant_id uuid, p_name text, p_phone text, p_email text, p_marketing boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  for attempt in 1..2 loop
    select c.id into v_id from public.customers c where c.restaurant_id = p_restaurant_id and c.email = p_email;
    if v_id is null then
      select c.id into v_id from public.customers c where c.restaurant_id = p_restaurant_id and c.phone = p_phone;
    end if;
    if v_id is not null then
      update public.customers c
         set phone = coalesce(c.phone, case when not exists (
               select 1 from public.customers o where o.restaurant_id = p_restaurant_id and o.phone = p_phone) then p_phone end),
             email = coalesce(c.email, case when not exists (
               select 1 from public.customers o where o.restaurant_id = p_restaurant_id and o.email = p_email) then p_email end),
             marketing_opt_in = c.marketing_opt_in or coalesce(p_marketing, false),
             marketing_opt_in_at = case when not c.marketing_opt_in and coalesce(p_marketing, false) then now()
                                        else c.marketing_opt_in_at end
       where c.id = v_id and c.restaurant_id = p_restaurant_id and c.anonymized_at is null;
      if found then
        return v_id;
      end if;
      -- Se anonimizó entre medias (ya sin teléfono ni email): se vuelve a buscar y, si no hay otra, se crea.
      continue;
    end if;
    insert into public.customers (restaurant_id, name, phone, email, marketing_opt_in, marketing_opt_in_at)
    values (p_restaurant_id, p_name, p_phone, p_email, coalesce(p_marketing, false),
            case when coalesce(p_marketing, false) then now() end)
    on conflict do nothing
    returning id into v_id;
    if v_id is not null then
      return v_id;
    end if;
  end loop;
  raise exception 'INVALID_INPUT' using errcode = '22023';
end $$;

-- Privilegios, como estaban: upsert_customer, para nadie salvo service_role (4A); upsert_online_customer, para nadie (4B).
revoke execute on function public.upsert_customer(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.upsert_online_customer(uuid, text, text, text, boolean)
  from public, anon, authenticated, service_role;
