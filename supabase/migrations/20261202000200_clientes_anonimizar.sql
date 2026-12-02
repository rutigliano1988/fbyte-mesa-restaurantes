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
