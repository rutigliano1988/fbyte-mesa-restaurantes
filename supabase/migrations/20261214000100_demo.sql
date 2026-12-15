-- Mesa · Hito 6A · restaurante de demostración: marca is_demo (fuera de buscadores, del sitemap y de las métricas de
-- FByte) y, más abajo, el reinicio atómico de la demo (reset_demo_restaurant).

-- Marca de la demo ------------------------------------------------------------------------------------------------
-- Solo la escribe reset_demo_restaurant (no entra en ningún grant update). Como mucho una demo.
alter table public.restaurants add column is_demo boolean not null default false;
create unique index restaurants_one_demo_idx on public.restaurants (is_demo) where is_demo;

/**
 * Mini-web: datos públicos de un restaurante activo, {"redirect": "<slug>"} si es una dirección antigua,
 * o null. Nunca devuelve equipo, invitaciones, auditoría ni datos del contrato. Desde el 6A, también is_demo
 * (las páginas de la demo llevan un aviso y noindex).
 */
create or replace function public.get_public_restaurant(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_slug text := lower(trim(coalesce(p_slug, '')));
  r public.restaurants%rowtype;
  v_target text;
  v_today date;
begin
  select * into r from public.restaurants x where x.slug = v_slug and x.status = 'active';
  if not found then
    select x.slug into v_target
      from public.slug_redirects s join public.restaurants x on x.id = s.restaurant_id
     where s.old_slug = v_slug and x.status = 'active';
    if found then
      return jsonb_build_object('redirect', v_target);
    end if;
    return null;
  end if;
  v_today := (now() at time zone r.timezone)::date;
  return jsonb_build_object(
    'id', r.id,
    'slug', r.slug,
    'name', r.name,
    'is_demo', r.is_demo, -- 6A
    'timezone', r.timezone,
    'enabled_locales', to_jsonb(r.enabled_locales),
    'cuisine', r.cuisine,
    'price_range', r.price_range,
    'address_line', r.address_line,
    'postal_code', r.postal_code,
    'city', r.city,
    'phone', r.phone,
    'contact_email', r.contact_email,
    'website', r.website,
    'instagram', r.instagram,
    'facebook', r.facebook,
    'tiktok', r.tiktok,
    'accent_color', r.accent_color,
    'logo_path', r.logo_path,
    'cover_path', r.cover_path,
    'legal_name', r.legal_name,
    'tax_id', r.tax_id,
    'descriptions', coalesce((
      select jsonb_object_agg(t.locale, t.description)
        from public.restaurant_translations t
       where t.restaurant_id = r.id and t.locale = any (r.enabled_locales)
    ), '{}'::jsonb),
    'photos', coalesce((
      select jsonb_agg(p.path order by p.position, p.created_at)
        from public.restaurant_photos p where p.restaurant_id = r.id
    ), '[]'::jsonb),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', s.name, 'weekday', s.weekday, 'start_minute', s.start_minute, 'end_minute', s.end_minute
             ) order by s.weekday, s.start_minute)
        from public.services s where s.restaurant_id = r.id
    ), '[]'::jsonb),
    -- Cierres y días especiales que no han terminado, de los próximos 90 días (fechas en la zona del restaurante).
    'exceptions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date_from', e.date_from, 'date_to', e.date_to, 'kind', e.kind,
               'custom_services', e.custom_services, 'note', e.note
             ) order by e.date_from)
        from public.schedule_exceptions e
       where e.restaurant_id = r.id and e.date_to >= v_today and e.date_from <= v_today + 90
    ), '[]'::jsonb)
  );
end $$;

/** Para sitemap.xml: restaurantes activos (la demo no: no se indexa). */
create or replace function public.list_public_slugs()
returns table (slug text, enabled_locales text[], updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.slug, r.enabled_locales, r.updated_at
    from public.restaurants r
   where r.status = 'active' and not r.is_demo -- 6A
   order by r.slug
$$;

/** Para sitemap.xml: restaurantes activos con alguna carta activa que tenga platos (la demo no). */
create or replace function public.list_public_menus()
returns table (slug text, enabled_locales text[], updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.slug, r.enabled_locales,
         greatest(r.updated_at,
                  (select max(m.updated_at) from public.menus m where m.restaurant_id = r.id and m.active),
                  (select max(d.updated_at) from public.dishes d where d.restaurant_id = r.id))
    from public.restaurants r
   where r.status = 'active'
     and not r.is_demo -- 6A
     and exists (
       select 1 from public.menus m join public.menu_items i on i.menu_id = m.id
        where m.restaurant_id = r.id and m.active
     )
   order by r.slug
$$;

/**
 * Para la portada de /admin (solo FByte): restaurantes por estado y reservas efectivas (confirmed, seated, completed)
 * de este mes y del mes pasado (por la fecha de la reserva en Madrid, el mes entero), el reparto por origen y los 5
 * restaurantes con más reservas de este mes. p_now: para las pruebas. Desde el 6A, sin la demo en nada.
 */
create or replace function public.platform_stats(p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_month date;
  v_result jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_now is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  v_month := date_trunc('month', p_now at time zone 'Europe/Madrid')::date;

  with eff as materialized (
    select x.restaurant_id, x.source, (x.starts_at at time zone 'Europe/Madrid')::date >= v_month as this_month
      from public.reservations x
      join public.restaurants rr on rr.id = x.restaurant_id and not rr.is_demo -- 6A
     where x.status in ('confirmed', 'seated', 'completed')
       and x.starts_at >= ((v_month - interval '1 month')::timestamp at time zone 'Europe/Madrid')
       and x.starts_at < ((v_month + interval '1 month')::timestamp at time zone 'Europe/Madrid')
  )
  select jsonb_build_object(
    'month', v_month,
    'restaurants', jsonb_build_object(
      'setup', (select count(*) from public.restaurants r where r.status = 'setup' and not r.is_demo),
      'active', (select count(*) from public.restaurants r where r.status = 'active' and not r.is_demo),
      'disabled', (select count(*) from public.restaurants r where r.status = 'disabled' and not r.is_demo)
    ),
    'this_month', (select count(*) from eff e where e.this_month),
    'last_month', (select count(*) from eff e where not e.this_month),
    'by_source', (
      select jsonb_agg(jsonb_build_object('source', s.source, 'reservations', s.n) order by s.ord)
        from (
          select x.source, x.ord, count(e.restaurant_id) as n
            from unnest(array['online', 'phone', 'walk_in']::public.reservation_source[]) with ordinality x(source, ord)
            left join eff e on e.source = x.source and e.this_month
           group by x.source, x.ord
        ) s
    ),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'reservations', t.n)
                       order by t.n desc, t.name collate "C", t.id)
        from (
          select r.id, r.name, count(*) as n
            from eff e join public.restaurants r on r.id = e.restaurant_id
           where e.this_month
           group by r.id
           order by n desc, r.name collate "C", r.id
           limit 5
        ) t
    ), '[]'::jsonb)
  )
    into v_result;
  return v_result;
end $$;

-- Reinicio de la demo ---------------------------------------------------------------------------------------------

/**
 * Borra el restaurante de demostración (en cascada: también lo que haya hecho la gente en él) y crea el nuevo con todo
 * su contenido, en una sola transacción: si algo falla, la demo anterior se queda como estaba. p_data: el JSON de
 * src/lib/demo/generate.ts (nombres de columna de la BD, ids incluidos). p_admin: la persona de FByte que la reinicia;
 * queda como Administrador y como quien acepta el contrato. Nada de lo sembrado anota emails. Devuelve el id nuevo.
 * Solo service_role (la llama el servidor desde /admin, después de comprobar que quien pulsa es de FByte).
 */
create or replace function public.reset_demo_restaurant(p_data jsonb, p_admin uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_r jsonb := p_data -> 'restaurant';
  v_id uuid;
  v_old uuid;
begin
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(v_r) is distinct from 'object'
     or v_r ->> 'slug' is distinct from 'demo' or v_r ->> 'id' is null or p_admin is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.user_id = p_admin and p.is_platform_admin) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_id := (v_r ->> 'id')::uuid;

  -- Dos reinicios a la vez van uno detrás de otro.
  perform pg_advisory_xact_lock(hashtext('mesa.reset_demo_restaurant'));
  if exists (select 1 from public.restaurants r where r.slug = 'demo' and not r.is_demo)
     or exists (
       select 1 from public.slug_redirects s join public.restaurants r on r.id = s.restaurant_id
        where s.old_slug = 'demo' and not r.is_demo
     ) then
    raise exception 'DEMO_SLUG_TAKEN' using errcode = 'P0001';
  end if;

  select r.id into v_old from public.restaurants r where r.is_demo;
  delete from public.restaurants r where r.is_demo;
  -- Lo sembrado lo hace «el sistema» y va sin notify_customer: enqueue_reservation_emails no anota nada.
  perform set_config('mesa.actor', 'system', true);

  insert into public.restaurants (
    id, slug, name, status, is_demo, timezone, default_locale, enabled_locales, cuisine, price_range, address_line,
    postal_code, city, phone, contact_email, website, instagram, facebook, tiktok, accent_color, logo_path, cover_path,
    legal_name, tax_id, menu_unavailable_mode, published_at, dpa_accepted_at, dpa_accepted_by, dpa_version)
  select v_id, 'demo', x.name, 'active', true, x.timezone, x.default_locale, x.enabled_locales, x.cuisine, x.price_range,
         x.address_line, x.postal_code, x.city, x.phone, x.contact_email, x.website, x.instagram, x.facebook, x.tiktok,
         x.accent_color, x.logo_path, x.cover_path, x.legal_name, x.tax_id, x.menu_unavailable_mode, now(), now(),
         p_admin, x.dpa_version
    from jsonb_populate_record(null::public.restaurants, v_r) x;

  insert into public.restaurant_translations (restaurant_id, locale, description)
  select v_id, x.locale, x.description
    from jsonb_populate_recordset(null::public.restaurant_translations, coalesce(p_data -> 'translations', '[]')) x;

  insert into public.restaurant_photos (id, restaurant_id, path, position)
  select x.id, v_id, x.path, x.position
    from jsonb_populate_recordset(null::public.restaurant_photos, coalesce(p_data -> 'photos', '[]')) x;

  insert into public.services (id, restaurant_id, name, weekday, start_minute, end_minute, last_booking_minute, slot_interval_min)
  select x.id, v_id, x.name, x.weekday, x.start_minute, x.end_minute, x.last_booking_minute, coalesce(x.slot_interval_min, 15)
    from jsonb_populate_recordset(null::public.services, coalesce(p_data -> 'services', '[]')) x;

  insert into public.booking_settings (
    restaurant_id, default_duration_min, duration_rules, min_advance_min, max_advance_days, max_online_party,
    cancel_limit_hours, auto_confirm, online_enabled, notify_restaurant, notification_email)
  select v_id, x.default_duration_min, x.duration_rules, x.min_advance_min, x.max_advance_days, x.max_online_party,
         x.cancel_limit_hours, x.auto_confirm, x.online_enabled, x.notify_restaurant, x.notification_email
    from jsonb_populate_record(null::public.booking_settings, p_data -> 'booking_settings') x;

  insert into public.zones (id, restaurant_id, name, position)
  select x.id, v_id, x.name, x.position
    from jsonb_populate_recordset(null::public.zones, coalesce(p_data -> 'zones', '[]')) x;

  insert into public.tables (id, restaurant_id, zone_id, name, min_capacity, max_capacity, online_bookable, active, position)
  select x.id, v_id, x.zone_id, x.name, x.min_capacity, x.max_capacity, x.online_bookable, coalesce(x.active, true), x.position
    from jsonb_populate_recordset(null::public.tables, coalesce(p_data -> 'tables', '[]')) x;

  insert into public.menus (
    id, restaurant_id, kind, names, position, active, price_cents, includes, weekdays, start_minute, end_minute,
    date_from, date_to)
  select x.id, v_id, x.kind, x.names, x.position, x.active, x.price_cents, coalesce(x.includes, '{}'), x.weekdays,
         x.start_minute, x.end_minute, x.date_from, x.date_to
    from jsonb_populate_recordset(null::public.menus, coalesce(p_data -> 'menus', '[]')) x;

  insert into public.menu_sections (id, restaurant_id, menu_id, names, position)
  select x.id, v_id, x.menu_id, x.names, x.position
    from jsonb_populate_recordset(null::public.menu_sections, coalesce(p_data -> 'sections', '[]')) x;

  insert into public.dishes (id, restaurant_id, names, descriptions, photo_path, allergens, tags, unavailable)
  select x.id, v_id, x.names, coalesce(x.descriptions, '{}'), x.photo_path, coalesce(x.allergens, '{}'),
         coalesce(x.tags, '{}'), coalesce(x.unavailable, false)
    from jsonb_populate_recordset(null::public.dishes, coalesce(p_data -> 'dishes', '[]')) x;

  insert into public.dish_prices (id, restaurant_id, dish_id, kind, price_cents, labels, position)
  select x.id, v_id, x.dish_id, x.kind, x.price_cents, coalesce(x.labels, '{}'), x.position
    from jsonb_populate_recordset(null::public.dish_prices, coalesce(p_data -> 'dish_prices', '[]')) x;

  -- menu_id lo rellena check_menu_item a partir de la sección.
  insert into public.menu_items (id, restaurant_id, section_id, dish_id, inline_names, inline_allergens, position)
  select x.id, v_id, x.section_id, x.dish_id, x.inline_names, coalesce(x.inline_allergens, '{}'), x.position
    from jsonb_populate_recordset(null::public.menu_items, coalesce(p_data -> 'menu_items', '[]')) x;

  insert into public.customers (
    id, restaurant_id, name, phone, email, notes, tags, marketing_opt_in, marketing_opt_in_at, created_at, updated_at)
  select x.id, v_id, x.name, x.phone, x.email, x.notes, coalesce(x.tags, '{}'), coalesce(x.marketing_opt_in, false),
         x.marketing_opt_in_at, x.created_at, x.created_at
    from jsonb_populate_recordset(null::public.customers, coalesce(p_data -> 'customers', '[]')) x;

  insert into public.reservations (
    id, restaurant_id, customer_id, party_size, starts_at, ends_at, status, status_changed_at, source, notes, locale,
    privacy_accepted_at, created_at, updated_at, notify_customer, manage_token_hash)
  select x.id, v_id, x.customer_id, x.party_size, x.starts_at, x.ends_at, x.status, x.status_changed_at, x.source,
         x.notes, coalesce(x.locale, 'es'), x.privacy_accepted_at, x.created_at,
         coalesce(x.status_changed_at, x.created_at), false, null
    from jsonb_populate_recordset(null::public.reservations, coalesce(p_data -> 'reservations', '[]')) x;

  -- Horas y «activa» las copia fill_reservation_table; la exclusión impide dos activas a la vez en una mesa.
  insert into public.reservation_tables (reservation_id, table_id, restaurant_id)
  select x.reservation_id, x.table_id, v_id
    from jsonb_populate_recordset(null::public.reservation_tables, coalesce(p_data -> 'reservation_tables', '[]')) x;

  insert into public.menu_views (restaurant_id, menu_id, day, views)
  select v_id, x.menu_id, x.day, x.views
    from jsonb_populate_recordset(null::public.menu_views, coalesce(p_data -> 'menu_views', '[]')) x;

  -- Contadores de cada cliente: el trigger solo los mueve al cambiar de estado, así que se calculan aquí.
  update public.customers c
     set visits_count = s.visits, no_show_count = s.no_shows, cancel_count = s.cancels, last_visit_at = s.last_visit
    from (
      select r.customer_id,
             count(*) filter (where r.status = 'completed') as visits,
             count(*) filter (where r.status = 'no_show') as no_shows,
             count(*) filter (where r.status = 'cancelled_customer') as cancels,
             max(r.starts_at) filter (where r.status = 'completed') as last_visit
        from public.reservations r
       where r.restaurant_id = v_id and r.customer_id is not null
       group by r.customer_id
    ) s
   where c.id = s.customer_id and c.restaurant_id = v_id;

  insert into public.restaurant_members (restaurant_id, user_id, role) values (v_id, p_admin, 'admin');
  insert into public.admin_audit_log (actor_id, action, restaurant_id, details)
  values (p_admin, 'demo.reset', v_id, jsonb_build_object('previous', v_old));
  return v_id;
end $$;

revoke execute on function public.reset_demo_restaurant(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.reset_demo_restaurant(jsonb, uuid) to service_role;
