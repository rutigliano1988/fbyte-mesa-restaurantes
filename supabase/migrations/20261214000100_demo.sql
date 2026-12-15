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
