-- Mesa · Hito 5B · estadísticas: visitas a la carta por día, reservas por día de servicio, cifras del restaurante con
-- su periodo anterior y métricas globales para FByte. Todo se calcula al momento y solo sale en agregados.

-- Visitas a la carta ----------------------------------------------------------------------------------------------
-- Una fila por carta y día (en la zona del restaurante). Sin datos personales y sin caducidad.
create table public.menu_views (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  menu_id uuid not null,
  day date not null,
  views integer not null default 1 constraint menu_views_views_check check (views >= 0),
  primary key (menu_id, day),
  foreign key (menu_id, restaurant_id) references public.menus (id, restaurant_id) on delete cascade
);
create index menu_views_restaurant_day_idx on public.menu_views (restaurant_id, day);

-- RLS: la leen el Administrador y el Encargado (stats.view) y FByte; nadie escribe directamente (solo record_menu_view).
alter table public.menu_views enable row level security;
revoke all on public.menu_views from anon, authenticated, service_role;
grant select on public.menu_views to authenticated;
create policy menu_views_select on public.menu_views for select to authenticated
  using (public.has_role(restaurant_id, '{admin,manager}') or public.is_platform_admin());

/**
 * Suma una visita a la carta en el día de hoy del restaurante (p_now: para las pruebas). Solo si el restaurante está
 * activo y la carta es suya y está activa; si no, no hace nada (y no lo dice). La llama la app con la clave de servicio.
 */
create or replace function public.record_menu_view(p_slug text, p_menu_id uuid, p_now timestamptz default now())
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_restaurant uuid;
  v_tz text;
begin
  select r.id, r.timezone into v_restaurant, v_tz
    from public.restaurants r
   where r.slug = lower(btrim(coalesce(p_slug, ''))) and r.status = 'active';
  if not found or p_menu_id is null or p_now is null then
    return;
  end if;
  if not exists (select 1 from public.menus m where m.id = p_menu_id and m.restaurant_id = v_restaurant and m.active) then
    return;
  end if;
  insert into public.menu_views as v (restaurant_id, menu_id, day, views)
  values (v_restaurant, p_menu_id, (p_now at time zone v_tz)::date, 1)
  on conflict (menu_id, day) do update set views = v.views + 1;
end $$;

-- Desde qué día se cuentan las visitas: el día (en Madrid) en que se aplica esta migración, fijado al aplicarla.
do $$
begin
  execute format(
    'create or replace function public.menu_views_since() returns date language sql immutable set search_path = '''' '
    'as $f$ select %L::date $f$',
    to_char((now() at time zone 'Europe/Madrid')::date, 'YYYY-MM-DD'));
end $$;

-- Privilegios: el contador, solo service_role; la fecha de inicio, para nadie (la lee restaurant_stats).
revoke execute on function public.record_menu_view(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.record_menu_view(text, uuid, timestamptz) to service_role;
revoke execute on function public.menu_views_since() from public, anon, authenticated, service_role;

-- Reservas por día de servicio ------------------------------------------------------------------------------------
-- Auxiliares de restaurant_stats (y de nadie más): las ejecuta su dueño desde ella.

/**
 * Servicios abiertos de cada día entre p_from y p_to (vacío si p_from > p_to): los del horario de su día de la semana,
 * salvo cierre (ninguno) u horario especial (los suyos), como day_services.
 */
create or replace function public.stats_open_services(p_restaurant_id uuid, p_from date, p_to date)
returns table (day date, name text, start_minute integer, end_minute integer)
language sql stable set search_path = '' as $$
  select p_from + g.i, d.name, d.start_minute, d.end_minute
    from generate_series(0, p_to - p_from) g(i)
   cross join lateral public.day_services(p_restaurant_id, p_from + g.i) d
$$;

/**
 * Las reservas de los días de servicio de p_from a p_to, con su día de servicio (como serviceDateOf de
 * src/lib/reservations/day.ts: las de madrugada que caen en un servicio de la víspera que pasa de medianoche son de la
 * víspera) y su servicio (null: «Fuera de horario», en su día natural). Horas de pared en la zona del restaurante, así
 * que el cambio de hora no mueve nada. lead_minutes: antelación (nunca negativa); null en los walk-in.
 */
create or replace function public.stats_reservations(p_restaurant_id uuid, p_from date, p_to date)
returns table (
  id uuid, day date, service_name text, service_start integer, status public.reservation_status,
  source public.reservation_source, party_size integer, lead_minutes numeric
) language sql stable set search_path = '' as $$
  with tz as (
    select r.timezone as name from public.restaurants r where r.id = p_restaurant_id
  ),
  -- Materializada: se calcula una vez (incluida la víspera de p_from) y se une por día.
  ds as materialized (
    select * from public.stats_open_services(p_restaurant_id, p_from - 1, p_to)
  ),
  res as (
    select x.id, x.status, x.source, x.party_size::integer as party_size, x.starts_at, x.created_at,
           (x.starts_at at time zone tz.name)::date as d,
           (extract(hour from x.starts_at at time zone tz.name) * 60
            + extract(minute from x.starts_at at time zone tz.name))::integer as m
      from public.reservations x, tz
     where x.restaurant_id = p_restaurant_id
       -- Del inicio de p_from a las 06:00 del día siguiente a p_to (lo más tarde que acaba un servicio).
       and x.starts_at >= (p_from::timestamp at time zone tz.name)
       and x.starts_at < (((p_to + 1)::timestamp + interval '6 hours') at time zone tz.name)
  ),
  placed as (
    select distinct on (r.id)
           r.id, r.status, r.source, r.party_size, r.starts_at, r.created_at,
           case when y.day is not null then y.day else r.d end as day,
           coalesce(y.name, t.name) as service_name,
           coalesce(y.start_minute, t.start_minute) as service_start
      from res r
      left join ds y on y.day = r.d - 1 and r.m + 1440 >= y.start_minute and r.m + 1440 < y.end_minute
      left join ds t on t.day = r.d and r.m >= t.start_minute and r.m < t.end_minute
     order by r.id, y.start_minute, t.start_minute
  )
  select p.id, p.day, p.service_name, p.service_start, p.status, p.source, p.party_size,
         case when p.source <> 'walk_in' then greatest(extract(epoch from p.starts_at - p.created_at) / 60, 0) end
    from placed p
   where p.day between p_from and p_to
$$;

/**
 * Cifras principales de un periodo: reservas y comensales efectivos (confirmed, seated, completed), canceladas,
 * no-shows, pendientes, tasas, antelación media (minutos, sin walk-in), fuera de horario y ocupación media: comensales
 * efectivos de los servicios abiertos hasta p_today / (servicios abiertos hasta p_today × p_capacity plazas). Las
 * tasas y la ocupación, de 0 a 1 con 4 decimales (la ocupación puede pasar de 1); null si no hay base.
 */
create or replace function public.stats_summary(p_restaurant_id uuid, p_from date, p_to date, p_today date, p_capacity integer)
returns jsonb language sql stable set search_path = '' as $$
  with r as (
    select s.*, s.status in ('confirmed', 'seated', 'completed') as effective
      from public.stats_reservations(p_restaurant_id, p_from, p_to) s
  ),
  agg as (
    select count(*) filter (where r.effective) as reservations,
           coalesce(sum(r.party_size) filter (where r.effective), 0) as covers,
           count(*) filter (where r.status in ('cancelled_customer', 'cancelled_restaurant')) as cancelled,
           count(*) filter (where r.status = 'no_show') as no_shows,
           count(*) filter (where r.status = 'pending') as pending,
           avg(r.lead_minutes) filter (where r.effective and r.source <> 'walk_in') as lead,
           count(*) filter (where r.effective and r.service_name is null) as outside_reservations,
           coalesce(sum(r.party_size) filter (where r.effective and r.service_name is null), 0) as outside_covers,
           coalesce(sum(r.party_size) filter (where r.effective and r.service_name is not null and r.day <= p_today), 0)
             as service_covers
      from r
  ),
  opened as (
    select count(*) as n from public.stats_open_services(p_restaurant_id, p_from, least(p_to, p_today))
  )
  select jsonb_build_object(
    'reservations', a.reservations,
    'covers', a.covers,
    'cancelled', a.cancelled,
    'no_shows', a.no_shows,
    'pending', a.pending,
    'cancellation_rate', case when a.reservations + a.cancelled + a.no_shows > 0
      then round(a.cancelled::numeric / (a.reservations + a.cancelled + a.no_shows), 4) end,
    'no_show_rate', case when a.reservations + a.no_shows > 0
      then round(a.no_shows::numeric / (a.reservations + a.no_shows), 4) end,
    'avg_lead_minutes', round(a.lead),
    'outside', jsonb_build_object('reservations', a.outside_reservations, 'covers', a.outside_covers),
    'open_services', o.n,
    'occupancy', case when o.n > 0 and p_capacity > 0
      then round(a.service_covers::numeric / (o.n * p_capacity), 4) end
  )
    from agg a, opened o
$$;

revoke execute on function public.stats_open_services(uuid, date, date), public.stats_reservations(uuid, date, date),
  public.stats_summary(uuid, date, date, date, integer)
  from public, anon, authenticated, service_role;

-- Estadísticas del restaurante ------------------------------------------------------------------------------------
/**
 * Estadísticas del panel (Administrador y Encargado; FByte en soporte) para los días de servicio de p_from a p_to
 * (como mucho 366): cifras principales del periodo y del anterior de la misma duración, comensales por día, por día de
 * la semana, por servicio (con su ocupación) y por origen, y visitas por carta. Solo agregados: nada personal.
 * «Hoy» es el día de p_now en la zona del restaurante (para las pruebas); la ocupación no cuenta días posteriores.
 */
create or replace function public.restaurant_stats(p_restaurant_id uuid, p_from date, p_to date, p_now timestamptz default now())
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
  v_today date;
  v_prev_from date;
  v_prev_to date;
  v_capacity integer;
  v_result jsonb;
begin
  if not (public.has_role(p_restaurant_id, '{admin,manager}') or public.is_platform_admin()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select r.timezone into v_tz from public.restaurants r where r.id = p_restaurant_id;
  if not found then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_now is null or p_from > p_to or p_to - p_from > 365 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  v_today := (p_now at time zone v_tz)::date;
  v_prev_to := p_from - 1;
  v_prev_from := p_from - (p_to - p_from + 1);
  select coalesce(sum(t.max_capacity), 0)::integer into v_capacity
    from public.tables t where t.restaurant_id = p_restaurant_id and t.active;

  with cur as materialized (
    select s.*, s.status in ('confirmed', 'seated', 'completed') as effective
      from public.stats_reservations(p_restaurant_id, p_from, p_to) s
  ),
  views as materialized (
    select v.menu_id, v.day, v.views
      from public.menu_views v
     where v.restaurant_id = p_restaurant_id and v.day between p_from and p_to
  ),
  opened as materialized (
    select o.name, count(*) as n, min(o.start_minute) as start_minute
      from public.stats_open_services(p_restaurant_id, p_from, least(p_to, v_today)) o
     group by o.name
  ),
  days as (
    select p_from + d.i as day,
           count(c.id) filter (where c.effective) as reservations,
           coalesce(sum(c.party_size) filter (where c.effective), 0) as covers,
           count(c.id) filter (where c.status in ('cancelled_customer', 'cancelled_restaurant')) as cancelled,
           count(c.id) filter (where c.status = 'no_show') as no_shows,
           count(c.id) filter (where c.effective and c.source = 'online') as online,
           count(c.id) filter (where c.effective and c.source = 'phone') as phone,
           count(c.id) filter (where c.effective and c.source = 'walk_in') as walk_in
      from generate_series(0, p_to - p_from) d(i)
      left join cur c on c.day = p_from + d.i
     group by d.i
  ),
  weekdays as (
    select w.n as weekday, count(c.id) filter (where c.effective) as reservations,
           coalesce(sum(c.party_size) filter (where c.effective), 0) as covers
      from generate_series(1, 7) w(n)
      left join cur c on extract(isodow from c.day) = w.n
     group by w.n
  ),
  served as (
    select c.service_name as name, min(c.service_start) as start_minute,
           count(*) filter (where c.effective) as reservations,
           coalesce(sum(c.party_size) filter (where c.effective), 0) as covers,
           coalesce(sum(c.party_size) filter (where c.effective and c.day <= v_today), 0) as past_covers
      from cur c
     where c.service_name is not null
     group by c.service_name
  ),
  services as (
    select coalesce(s.name, o.name) as name, least(s.start_minute, o.start_minute) as start_minute,
           coalesce(s.reservations, 0) as reservations, coalesce(s.covers, 0) as covers,
           coalesce(o.n, 0) as open_services,
           case when coalesce(o.n, 0) > 0 and v_capacity > 0
             then round(coalesce(s.past_covers, 0)::numeric / (o.n * v_capacity), 4) end as occupancy
      from served s
      full join opened o on o.name = s.name
  ),
  sources as (
    select x.source, x.ord, count(c.id) as reservations, coalesce(sum(c.party_size), 0) as covers
      from unnest(array['online', 'phone', 'walk_in']::public.reservation_source[]) with ordinality x(source, ord)
      left join cur c on c.source = x.source and c.effective
     group by x.source, x.ord
  )
  select jsonb_build_object(
    'timezone', v_tz,
    'today', v_today,
    'from', p_from,
    'to', p_to,
    'previous_from', v_prev_from,
    'previous_to', v_prev_to,
    'capacity', v_capacity,
    'totals', public.stats_summary(p_restaurant_id, p_from, p_to, v_today, v_capacity),
    'previous', public.stats_summary(p_restaurant_id, v_prev_from, v_prev_to, v_today, v_capacity),
    'by_day', (
      select jsonb_agg(jsonb_build_object(
               'day', d.day, 'reservations', d.reservations, 'covers', d.covers, 'cancelled', d.cancelled,
               'no_shows', d.no_shows, 'online', d.online, 'phone', d.phone, 'walk_in', d.walk_in,
               'menu_views', coalesce((select sum(v.views) from views v where v.day = d.day), 0)
             ) order by d.day)
        from days d
    ),
    'by_weekday', (
      select jsonb_agg(jsonb_build_object('weekday', w.weekday, 'reservations', w.reservations, 'covers', w.covers)
                       order by w.weekday)
        from weekdays w
    ),
    'by_service', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', s.name, 'reservations', s.reservations, 'covers', s.covers,
               'open_services', s.open_services, 'occupancy', s.occupancy
             ) order by s.start_minute, s.name collate "C")
        from services s
    ), '[]'::jsonb),
    'by_source', (
      select jsonb_agg(jsonb_build_object('source', x.source, 'reservations', x.reservations, 'covers', x.covers)
                       order by x.ord)
        from sources x
    ),
    'menus', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.names ->> 'es', 'active', m.active, 'views', m.views)
                       order by m.views desc, m.position, m.id)
        from (
          select mm.id, mm.names, mm.active, mm.position, coalesce(sum(v.views), 0) as views
            from public.menus mm
            left join views v on v.menu_id = mm.id
           where mm.restaurant_id = p_restaurant_id
           group by mm.id
        ) m
       where m.active or m.views > 0
    ), '[]'::jsonb),
    'menu_views_since', public.menu_views_since()
  )
    into v_result;
  return v_result;
end $$;

-- Privilegios: para el panel (la función comprueba el rol); anon y service_role, nada.
revoke execute on function public.restaurant_stats(uuid, date, date, timestamptz) from public, anon, service_role;
grant execute on function public.restaurant_stats(uuid, date, date, timestamptz) to authenticated;

-- Métricas globales (FByte) ---------------------------------------------------------------------------------------
-- Las reservas de todos los restaurantes de dos meses, sin recorrer la tabla entera.
create index reservations_starts_at_idx on public.reservations (starts_at);

/**
 * Para la portada de /admin (solo FByte): restaurantes por estado y reservas efectivas (confirmed, seated, completed)
 * de este mes y del mes pasado (por la fecha de la reserva en Madrid, el mes entero), el reparto por origen y los 5
 * restaurantes con más reservas de este mes. p_now: para las pruebas.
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
     where x.status in ('confirmed', 'seated', 'completed')
       and x.starts_at >= ((v_month - interval '1 month')::timestamp at time zone 'Europe/Madrid')
       and x.starts_at < ((v_month + interval '1 month')::timestamp at time zone 'Europe/Madrid')
  )
  select jsonb_build_object(
    'month', v_month,
    'restaurants', jsonb_build_object(
      'setup', (select count(*) from public.restaurants r where r.status = 'setup'),
      'active', (select count(*) from public.restaurants r where r.status = 'active'),
      'disabled', (select count(*) from public.restaurants r where r.status = 'disabled')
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

revoke execute on function public.platform_stats(timestamptz) from public, anon, service_role;
grant execute on function public.platform_stats(timestamptz) to authenticated;
