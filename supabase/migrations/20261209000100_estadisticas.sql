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
