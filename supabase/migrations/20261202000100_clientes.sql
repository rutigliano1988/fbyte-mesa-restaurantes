-- Mesa · Hito 5A · clientes: búsqueda sin acentos, registro de acciones sobre datos de clientes, editar la ficha,
-- quitar el consentimiento comercial y anotar exportaciones y descargas. La anonimización va en …0200.

-- Búsqueda sin acentos ni mayúsculas -----------------------------------------------------------------------------
create extension if not exists unaccent with schema extensions;

/**
 * Texto para buscar y ordenar: sin acentos y en minúsculas ('José Ñúñez' → 'jose nunez'; null → ''). immutable y con
 * el diccionario cualificado, para no depender del search_path. Primero quita los acentos y después pasa a minúsculas:
 * con el locale C (BD de pruebas), lower() solo cambia letras ASCII.
 */
create or replace function public.search_text(p_text text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_text, '')))
$$;

-- Lista de clientes ordenada por la última visita.
create index customers_last_visit_idx on public.customers (restaurant_id, last_visit_at desc nulls last);

-- Registro de acciones sobre datos de clientes --------------------------------------------------------------------
create type public.customer_audit_action as enum (
  'anonymized', 'auto_anonymized', 'exported_csv', 'downloaded_data', 'marketing_revoked'
);

-- Sin datos personales: el nombre del cliente se lee de customers al enseñarlo (si está anonimizado, «Cliente
-- anonimizado»). Las entradas duran 3 años: las borra la tarea diaria (…0200).
create table public.customer_audit_log (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  -- Nulo en la exportación CSV (afecta a varios clientes).
  customer_id uuid,
  action public.customer_audit_action not null,
  -- Quién lo hizo; nulo si fue la tarea automática.
  actor_id uuid references auth.users (id) on delete set null,
  -- Cuántos clientes salieron (solo en la exportación CSV).
  rows integer constraint customer_audit_log_rows_check check (rows >= 0),
  created_at timestamptz not null default now(),
  foreign key (customer_id, restaurant_id) references public.customers (id, restaurant_id) on delete cascade,
  constraint customer_audit_log_shape_check check (
    case when action = 'exported_csv' then customer_id is null and rows is not null
         else customer_id is not null and rows is null end)
);
create index customer_audit_log_restaurant_idx on public.customer_audit_log (restaurant_id, created_at desc);
create index customer_audit_log_customer_idx on public.customer_audit_log (customer_id);
create index customer_audit_log_actor_idx on public.customer_audit_log (actor_id);
create index customer_audit_log_created_idx on public.customer_audit_log (created_at);

-- RLS: lo lee el Administrador (y FByte en soporte); nadie escribe directamente (solo las funciones).
alter table public.customer_audit_log enable row level security;
revoke all on public.customer_audit_log from anon, authenticated, service_role;
grant select on public.customer_audit_log to authenticated;
create policy customer_audit_log_select on public.customer_audit_log for select to authenticated
  using (public.has_role(restaurant_id, '{admin}') or public.is_platform_admin());

-- Lista del panel -------------------------------------------------------------------------------------------------
/**
 * Lista de clientes del panel, con la sesión del usuario (RLS). p_query: sin acentos ni mayúsculas en el nombre y el
 * email, y por sus dígitos (desde 3) en el teléfono. p_tag: 'vip', 'regular' o 'problem'. p_filter: 'marketing' (con
 * consentimiento comercial), 'no_shows', 'inactive' (sin visitas en 6 meses: ni visita ni alta desde entonces) o
 * 'anonymized' (los únicos que lo ven; sin él, se ocultan). p_order: 'last_visit', 'name' o 'visits'. 50 por página.
 * Devuelve {"total": n, "customers": [...]}.
 */
create or replace function public.search_customers(
  p_restaurant_id uuid, p_query text, p_tag text, p_filter text, p_order text, p_page integer
) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_text text := public.search_text(btrim(coalesce(p_query, '')));
  -- Los dígitos del teléfono, sin el prefijo internacional (+ o 00) del principio.
  v_digits text := regexp_replace(regexp_replace(coalesce(p_query, ''), '^\s*(\+|00)', ''), '[^0-9]', '', 'g');
  v_like text;
  v_cutoff timestamptz := now() - interval '6 months';
  v_result jsonb;
begin
  if not (public.is_member(p_restaurant_id) or public.is_platform_admin()) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if length(coalesce(p_query, '')) > 100 or p_page is null or p_page not between 1 and 10000
     or (p_tag is not null and p_tag not in ('vip', 'regular', 'problem'))
     or (p_filter is not null and p_filter not in ('marketing', 'no_shows', 'inactive', 'anonymized'))
     or coalesce(p_order, '') not in ('last_visit', 'name', 'visits') then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  -- % y _ escritos por el usuario se buscan tal cual.
  v_like := '%' || replace(replace(replace(v_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  with matches as (
    select c.*
      from public.customers c
     where c.restaurant_id = p_restaurant_id
       and case when p_filter = 'anonymized' then c.anonymized_at is not null else c.anonymized_at is null end
       and (v_text = ''
            or public.search_text(c.name) like v_like
            or public.search_text(c.email) like v_like
            or (length(v_digits) >= 3 and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'))
       and (p_tag is null or p_tag = any (c.tags))
       and (p_filter is distinct from 'marketing' or c.marketing_opt_in)
       and (p_filter is distinct from 'no_shows' or c.no_show_count > 0)
       and (p_filter is distinct from 'inactive' or coalesce(c.last_visit_at, c.created_at) < v_cutoff)
  ), ranked as (
    select m.*, row_number() over (
             order by case when p_order = 'visits' then m.visits_count end desc nulls last,
                      case when p_order in ('last_visit', 'visits') then m.last_visit_at end desc nulls last,
                      public.search_text(m.name) collate "C", m.name collate "C", m.id) as pos
      from matches m
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'customers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'name', r.name, 'phone', r.phone, 'email', r.email, 'tags', to_jsonb(r.tags),
               'visits_count', r.visits_count, 'no_show_count', r.no_show_count, 'last_visit_at', r.last_visit_at,
               'marketing_opt_in', r.marketing_opt_in, 'anonymized_at', r.anonymized_at
             ) order by r.pos)
        from ranked r
       where r.pos > (p_page - 1) * 50 and r.pos <= p_page * 50
    ), '[]'::jsonb))
    into v_result;
  return v_result;
end $$;

-- Privilegios: la búsqueda, para el panel (con RLS).
revoke execute on function public.search_text(text) from public, anon;
grant execute on function public.search_text(text) to authenticated;
revoke execute on function public.search_customers(uuid, text, text, text, text, integer) from public, anon, service_role;
grant execute on function public.search_customers(uuid, text, text, text, text, integer) to authenticated;

-- Ficha del cliente: editar, quitar el consentimiento comercial, anotar exportaciones y descargas --------------------
/** Anota una acción en el registro (sin datos personales). Solo la llaman las funciones del Hito 5A. */
create or replace function public.log_customer_action(
  p_restaurant_id uuid, p_customer_id uuid, p_action public.customer_audit_action, p_actor_id uuid, p_rows integer
) returns void language sql volatile security definer set search_path = '' as $$
  insert into public.customer_audit_log (restaurant_id, customer_id, action, actor_id, rows)
  values (p_restaurant_id, p_customer_id, p_action, p_actor_id, p_rows)
$$;

/**
 * Ficha de un cliente bloqueada para cambiarla, si quien llama tiene uno de esos roles en su restaurante. Sin permiso
 * (o si no existe), FORBIDDEN, sin bloquear nada de otro restaurante.
 */
create or replace function public.lock_customer_for(p_customer_id uuid, p_roles public.member_role[])
returns public.customers language plpgsql volatile security definer set search_path = '' as $$
declare
  v_restaurant uuid;
  c public.customers;
begin
  select x.restaurant_id into v_restaurant from public.customers x where x.id = p_customer_id;
  if not found or not public.has_role(v_restaurant, p_roles) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into c from public.customers x where x.id = p_customer_id and x.restaurant_id = v_restaurant for update;
  return c;
end $$;

/**
 * Editar la ficha (los tres roles): nombre (obligatorio), teléfono (E.164), email (en minúsculas), notas y etiquetas.
 * Teléfono, email y notas vacíos quedan sin dato. Sin caracteres de control (en las notas valen el salto de línea y el
 * tabulador). Si el teléfono o el email ya son de otra ficha del restaurante, DUPLICATE_PHONE o DUPLICATE_EMAIL. Una
 * ficha anonimizada no se edita (CUSTOMER_ANONYMIZED). No toca el consentimiento comercial.
 */
create or replace function public.update_customer(
  p_customer_id uuid, p_name text, p_phone text, p_email text, p_notes text, p_tags text[]
) returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.customers;
  v_name text := nullif(btrim(p_name), '');
  v_phone text := nullif(btrim(p_phone), '');
  v_email text := lower(nullif(btrim(p_email), ''));
  v_notes text := nullif(btrim(p_notes), '');
  v_tags text[];
  v_constraint text;
begin
  c := public.lock_customer_for(p_customer_id, '{admin,manager,staff}');
  if c.anonymized_at is not null then
    raise exception 'CUSTOMER_ANONYMIZED' using errcode = 'P0001';
  end if;
  -- Un array con algún nulo no está contenido en la lista (los nulos nunca son iguales): INVALID_INPUT.
  if v_name is null or length(v_name) > 120 or v_name ~ '[\x01-\x1f\x7f-\x9f]'
     or (v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$')
     or (v_email is not null and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                                  or v_email ~ '[\x01-\x1f\x7f-\x9f]'))
     or length(v_notes) > 500 or v_notes ~ '[\x01-\x08\x0b-\x1f\x7f-\x9f]'
     or not (coalesce(p_tags, '{}') <@ array['vip', 'regular', 'problem']) then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  -- Sin repetidas y siempre en el mismo orden.
  v_tags := array(select u.t from unnest(array['vip', 'regular', 'problem']) with ordinality u(t, i)
                   where u.t = any (coalesce(p_tags, '{}')) order by u.i);
  if v_phone is not null and exists (
    select 1 from public.customers o where o.restaurant_id = c.restaurant_id and o.phone = v_phone and o.id <> c.id
  ) then
    raise exception 'DUPLICATE_PHONE' using errcode = 'P0001';
  end if;
  if v_email is not null and exists (
    select 1 from public.customers o where o.restaurant_id = c.restaurant_id and o.email = v_email and o.id <> c.id
  ) then
    raise exception 'DUPLICATE_EMAIL' using errcode = 'P0001';
  end if;
  begin
    update public.customers x
       set name = v_name, phone = v_phone, email = v_email, notes = v_notes, tags = v_tags
     where x.id = c.id and x.restaurant_id = c.restaurant_id;
  exception when unique_violation then
    -- Otra ficha se ha quedado ese dato a la vez (p. ej., una reserva online).
    get stacked diagnostics v_constraint = constraint_name;
    raise exception '%', case when v_constraint = 'customers_email_key' then 'DUPLICATE_EMAIL' else 'DUPLICATE_PHONE' end
      using errcode = 'P0001';
  end;
end $$;

/**
 * Quitar el consentimiento comercial (los tres roles) y anotarlo. Sin consentimiento, no hace nada. No hay función
 * para darlo: solo nace al reservar online marcando la casilla.
 */
create or replace function public.revoke_customer_marketing(p_customer_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.customers;
begin
  c := public.lock_customer_for(p_customer_id, '{admin,manager,staff}');
  if c.anonymized_at is not null then
    raise exception 'CUSTOMER_ANONYMIZED' using errcode = 'P0001';
  end if;
  if not c.marketing_opt_in then
    return;
  end if;
  update public.customers x set marketing_opt_in = false, marketing_opt_in_at = null
   where x.id = c.id and x.restaurant_id = c.restaurant_id;
  perform public.log_customer_action(c.restaurant_id, c.id, 'marketing_revoked', auth.uid(), null);
end $$;

/** Anota la exportación CSV de p_rows clientes (solo el Administrador). La app la llama antes de entregar el archivo. */
create or replace function public.log_customer_export(p_restaurant_id uuid, p_rows integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.has_role(p_restaurant_id, '{admin}') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_rows is null or p_rows < 0 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  perform public.log_customer_action(p_restaurant_id, null, 'exported_csv', auth.uid(), p_rows);
end $$;

/** Anota la descarga de los datos de un cliente (solo el Administrador; no de una ficha anonimizada). */
create or replace function public.log_customer_download(p_customer_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.customers;
begin
  c := public.lock_customer_for(p_customer_id, '{admin}');
  if c.anonymized_at is not null then
    raise exception 'CUSTOMER_ANONYMIZED' using errcode = 'P0001';
  end if;
  perform public.log_customer_action(c.restaurant_id, c.id, 'downloaded_data', auth.uid(), null);
end $$;

-- Privilegios: las auxiliares, para nadie; las del panel, solo usuarios autenticados.
revoke execute on function
  public.log_customer_action(uuid, uuid, public.customer_audit_action, uuid, integer),
  public.lock_customer_for(uuid, public.member_role[])
  from public, anon, authenticated, service_role;
revoke execute on function
  public.update_customer(uuid, text, text, text, text, text[]),
  public.revoke_customer_marketing(uuid),
  public.log_customer_export(uuid, integer),
  public.log_customer_download(uuid)
  from public, anon, service_role;
grant execute on function
  public.update_customer(uuid, text, text, text, text, text[]),
  public.revoke_customer_marketing(uuid),
  public.log_customer_export(uuid, integer),
  public.log_customer_download(uuid)
  to authenticated;
