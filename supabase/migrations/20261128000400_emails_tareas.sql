-- Mesa · Hito 4B · cola de emails (reclamar, terminar, descartar, reintentar y datos para pintar cada email) y la tarea
-- horaria (recordatorios, cierre automático, limpieza y aviso a la app con pg_net). La cola la vacía la app con la
-- clave de servicio; reintentar es del panel.

/**
 * Reclama hasta p_limit emails para enviarlos: los pendientes que tocan y los que se quedaron «enviando» más de
 * 10 minutos (la app se cayó a medias). Cada reclamación gasta un intento; los que ya gastaron los 3, fallidos.
 */
create or replace function public.claim_outbox(p_limit integer) returns setof public.email_outbox
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.email_outbox o
     set status = 'failed', last_error = coalesce(o.last_error, 'TIMEOUT')
   where o.status = 'sending' and o.next_attempt_at <= now() and o.attempts >= 3;
  return query
    update public.email_outbox o
       set status = 'sending', attempts = o.attempts + 1, next_attempt_at = now() + interval '10 minutes'
     where o.id in (
       select x.id from public.email_outbox x
        where x.status in ('pending', 'sending') and x.next_attempt_at <= now() and x.attempts < 3
        order by x.next_attempt_at, x.created_at
        limit least(greatest(coalesce(p_limit, 20), 1), 100)
        for update skip locked)
    returning o.*;
end $$;

/**
 * Resultado de un envío reclamado. Bien: «sent». Mal: vuelve a «pending» a los 15 minutos (tras el primer intento) o a
 * la hora (tras el segundo); al tercer fallo, «failed». p_error: un código corto, sin datos personales. p_attempts es
 * el intento que devolvió claim_outbox: si la fila se reclamó otra vez entretanto, este resultado ya no es suyo y no
 * hace nada.
 */
create or replace function public.finish_outbox(p_id uuid, p_ok boolean, p_provider_id text, p_error text, p_attempts smallint)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.email_outbox o
     set status = case when p_ok then 'sent' when o.attempts >= 3 then 'failed' else 'pending' end::public.email_status,
         sent_at = case when p_ok then now() end,
         provider_id = case when p_ok then left(p_provider_id, 200) end,
         last_error = case when p_ok then null else left(coalesce(nullif(btrim(p_error), ''), 'SEND_FAILED'), 200) end,
         next_attempt_at = case
           when p_ok or o.attempts >= 3 then o.next_attempt_at
           when o.attempts = 1 then now() + interval '15 minutes'
           else now() + interval '1 hour' end
   where o.id = p_id and o.status = 'sending' and o.attempts = p_attempts;
end $$;

/** Un email que ya no toca (p. ej., el recordatorio de una reserva que ya no está confirmada): «skipped». Solo su reclamo (p_attempts). */
create or replace function public.skip_outbox(p_id uuid, p_reason text, p_attempts smallint)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.email_outbox o
     set status = 'skipped', last_error = left(coalesce(nullif(btrim(p_reason), ''), 'SKIPPED'), 200)
   where o.id = p_id and o.status = 'sending' and o.attempts = p_attempts;
end $$;

/** Botón «Reintentar» del panel: un email fallido vuelve a la cola con sus 3 intentos. */
create or replace function public.retry_outbox(p_restaurant_id uuid, p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.has_role(p_restaurant_id, '{admin,manager,staff}') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.email_outbox o
     set status = 'pending', attempts = 0, next_attempt_at = now(), last_error = null
   where o.id = p_id and o.restaurant_id = p_restaurant_id and o.status = 'failed';
  if not found then
    raise exception 'NOT_RETRYABLE' using errcode = 'P0001';
  end if;
end $$;

/**
 * Lo que hace falta para pintar y enviar un email de la cola, con los datos actuales: reserva, cliente, restaurante,
 * zona, ajustes, destinatario ("to") y, si ya no toca enviarlo, el motivo ("skip"). null si la fila no existe.
 * Al comensal se le escribe al contacto de la reserva y, si no tiene, al email de la ficha; reservation.contact_email
 * y contact_phone ya llevan ese respaldo (los usan los avisos al restaurante y su reply-to).
 */
create or replace function public.outbox_email_data(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.email_outbox%rowtype;
  v public.reservations%rowtype;
  r public.restaurants%rowtype;
  c public.customers%rowtype;
  s public.booking_settings;
  v_customer_kind boolean;
  v_to text;
  v_skip text;
begin
  select * into o from public.email_outbox x where x.id = p_id;
  if not found then
    return null;
  end if;
  select * into v from public.reservations x where x.id = o.reservation_id and x.restaurant_id = o.restaurant_id;
  select * into r from public.restaurants x where x.id = o.restaurant_id;
  select * into c from public.customers x where x.id = v.customer_id and x.restaurant_id = v.restaurant_id;
  s := public.booking_settings_of(o.restaurant_id);
  v_customer_kind := o.kind::text like 'customer\_%';
  if v_customer_kind then
    v_to := case when v.notify_customer and c.anonymized_at is null then coalesce(v.contact_email, c.email) end;
  else
    v_to := case when s.notify_restaurant then coalesce(s.notification_email, r.contact_email) end;
  end if;
  v_skip := case
    when r.status <> 'active' then 'RESTAURANT_NOT_ACTIVE'
    when v_to is null then 'NO_RECIPIENT'
    when o.kind = 'customer_reminder' and v.status <> 'confirmed' then 'NOT_CONFIRMED'
    when o.kind in ('customer_pending', 'customer_confirmed', 'customer_modified')
         and v.status not in ('pending', 'confirmed', 'seated') then 'NOT_ACTIVE'
    -- Deshecha antes de que saliera el aviso: ya no es verdad.
    when o.kind in ('customer_cancelled', 'restaurant_cancelled')
         and v.status not in ('cancelled_customer', 'cancelled_restaurant') then 'STALE'
    when o.kind = 'customer_rejected' and v.status <> 'rejected' then 'STALE'
  end;
  return jsonb_build_object(
    'kind', o.kind,
    'to', v_to,
    'skip', v_skip,
    'reservation', jsonb_build_object(
      'id', v.id, 'status', v.status, 'starts_at', v.starts_at, 'ends_at', v.ends_at, 'party_size', v.party_size,
      'notes', v.notes, 'locale', v.locale, 'source', v.source, 'updated_at', v.updated_at,
      'manage_token_hash', v.manage_token_hash,
      'contact_email', coalesce(v.contact_email, c.email), 'contact_phone', coalesce(v.contact_phone, c.phone)),
    'customer', case when c.id is null then null else jsonb_build_object(
      'name', c.name, 'email', c.email, 'phone', c.phone, 'tags', to_jsonb(c.tags),
      'visits_count', c.visits_count, 'no_show_count', c.no_show_count, 'cancel_count', c.cancel_count) end,
    'restaurant', jsonb_build_object(
      'id', r.id, 'slug', r.slug, 'name', r.name, 'timezone', r.timezone, 'accent_color', r.accent_color,
      'logo_path', r.logo_path, 'address_line', r.address_line, 'postal_code', r.postal_code, 'city', r.city,
      'phone', r.phone, 'contact_email', r.contact_email, 'notification_email', s.notification_email),
    'zone_name', (
      select z.name
        from public.reservation_tables rt
        join public.tables t on t.id = rt.table_id and t.restaurant_id = rt.restaurant_id
        join public.zones z on z.id = t.zone_id and z.restaurant_id = t.restaurant_id
       where rt.reservation_id = v.id and rt.restaurant_id = v.restaurant_id
       order by z.position, t.position, t.name collate "C"
       limit 1),
    'cancel_limit_hours', s.cancel_limit_hours
  );
end $$;

/**
 * Tarea horaria (pg_cron, actor «system»): recordatorios de las confirmadas que empiezan dentro de 23–25 h (creadas
 * hace más de 6 h, con avisos y email de contacto de la reserva o de la ficha), cierre automático de las «en mesa» 2 h después de acabar (cuenta como visita),
 * limpieza del límite de intentos y aviso a la app para que vacíe la cola (si el aviso falla, lo demás se queda hecho). Sin pg_net o sin los secretos de Vault
 * (p. ej., en la BD de pruebas) no llama a nadie. Devuelve lo que ha hecho.
 */
create or replace function public.run_hourly_jobs() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reminders integer;
  v_completed integer;
  v_purged integer;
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

  return jsonb_build_object('reminders', v_reminders, 'completed', v_completed, 'purged', v_purged, 'called', v_called);
end $$;

-- Privilegios: la cola, solo service_role (la app); reintentar, el panel; la tarea horaria la ejecuta pg_cron como
-- dueño de la función.
revoke execute on function public.claim_outbox(integer), public.finish_outbox(uuid, boolean, text, text, smallint),
  public.skip_outbox(uuid, text, smallint), public.outbox_email_data(uuid)
  from public, anon, authenticated;
grant execute on function public.claim_outbox(integer), public.finish_outbox(uuid, boolean, text, text, smallint),
  public.skip_outbox(uuid, text, smallint), public.outbox_email_data(uuid)
  to service_role;
revoke execute on function public.retry_outbox(uuid, uuid) from public, anon, service_role;
grant execute on function public.retry_outbox(uuid, uuid) to authenticated;
revoke execute on function public.run_hourly_jobs() from public, anon, authenticated, service_role;

-- Tarea horaria: solo si el servidor tiene pg_cron y pg_net (Supabase sí; la BD de pruebas no). Los secretos de Vault
-- (mesa_site_url, mesa_cron_secret) se crean al publicar. cron.schedule con el mismo nombre sustituye el job.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron;
    perform cron.schedule('mesa-hourly', '7 * * * *', 'select public.run_hourly_jobs()');
  end if;
end $$;
