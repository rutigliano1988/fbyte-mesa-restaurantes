# Mesa — Hito 5B (Estadísticas): plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el Administrador y el Encargado vean en el panel las estadísticas de su restaurante en el periodo que elijan (reservas, comensales, ocupación, cancelaciones, no-shows, antelación, origen, servicios y visitas a cada carta), comparadas con el periodo anterior, con gráficos accesibles y exportación a CSV; que la carta pública cuente sus visitas sin cookies; y que FByte vea en `/admin` las métricas globales.

**Architecture:** Igual que los Hitos 1–5A, la seguridad y los cálculos viven en Postgres. Una migración nueva, `20261209000100_estadisticas.sql`, en cuatro tareas: la tabla `menu_views` con su contador `record_menu_view` (solo `service_role`); las auxiliares que ponen cada reserva en su día de servicio y su servicio (`stats_open_services`, `stats_reservations`, `stats_summary`, para nadie); `restaurant_stats` (Administrador, Encargado y FByte), que devuelve solo agregados del periodo y del anterior; y `platform_stats` (solo FByte). Todo se calcula al momento: sin tablas de resumen ni datos personales fuera de la BD. La app lee con la sesión del usuario (`supabase.rpc`), valida el JSON con Zod y pinta gráficos SVG propios; el contador de la carta es un componente cliente que hace un `POST` a `/api/menu-view`, que aplica `hit_rate_limit` con la huella de la IP y responde siempre 204. Toda la lógica pura (periodo de la URL, formatos y variaciones, geometría de los gráficos, series y CSV) vive en módulos pequeños de `src/lib/stats/*` con pruebas unitarias.

**Tech Stack:** Next.js 16.4.6 (App Router, `cacheComponents` desactivado) · React 19.3 · TypeScript 5.9 · Tailwind CSS 4 · Supabase (`@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.119.2) · Zod 4.6.7 · Vitest 4.1.12 · pnpm 10 · Node 22 · PostgreSQL 16 (pruebas). **Sin dependencias nuevas** (gráficos en SVG a mano; CSV con el ayudante del Hito 5A).

**Spec:** `docs/superpowers/specs/2026-11-24-plataforma-restaurantes-design.md` (§3.1, §8.2, §9, §13) · **Decisiones del hito (mandan sobre la spec):** `docs/superpowers/specs/2026-12-09-hito-5b-decisiones.md` (las 27 y «Fuera del Hito 5B»).

## Global Constraints

- Mercado España. Textos del **panel** y de `/admin`: castellano de España, tuteo y voz FByte (frases cortas, sin jerga: «Algo ha fallado. Vuelve a intentarlo en un momento.»). En castellano, los textos de las decisiones tal cual: «Estadísticas», «Este mes», «Mes pasado», «Últimos 7 días», «Últimos 30 días», «Últimos 90 días», «Pendientes ahora», «Fuera de horario», «Nuevo», «Ver datos», «Se cuentan desde el DD/MM/AAAA». La carta pública no gana textos.
- Nombre del producto **provisional** «Mesa»: solo en `src/config/brand.ts`. Marca del panel y de `/admin`: identidad FByte (`ink #0A1330`, `navy #17317F`, `orange #FF7A1A`, `paper #F8F5EF`; nunca texto blanco sobre naranja). Las barras de los gráficos van en `navy` (11,8:1 sobre blanco); nada se distingue solo por el color.
- **Las migraciones ya aplicadas en Supabase no se editan:** `20261124000100_base.sql`, `20261124000200_invitations.sql`, `20261125000100_local.sql`, `20261125000200_horario.sql`, `20261125000300_publicar.sql`, `20261126000100_menu.sql`, `20261126000200_menu_funciones.sql`, `20261126000300_menu_fotos.sql`, `20261126000400_menu_publico.sql`, `20261127000100_reservas.sql`, `20261127000200_reservas_funciones.sql`, `20261128000100_reserva_online.sql`, `20261128000200_reserva_publica.sql`, `20261128000300_reserva_enlace_panel.sql`, `20261128000400_emails_tareas.sql`, `20261202000100_clientes.sql` y `20261202000200_clientes_anonimizar.sql`. Este hito añade **una** migración, `20261209000100_estadisticas.sql`; las Tareas 2, 3 y 4 **añaden al final** del archivo que crea la Tarea 1 (todavía no está aplicado en ningún sitio). No se sustituye ninguna función existente.
- **Anon no recibe nada nuevo** (sigue ejecutando solo `get_invitation`, `get_public_restaurant`, `list_public_slugs`, `get_public_menu` y `list_public_menus`; lo comprueba `tests/db/public.test.ts`). `record_menu_view` solo para `service_role`; `restaurant_stats` y `platform_stats` solo para `authenticated` (comprueban dentro quién llama: `has_role(…, '{admin,manager}')` o `is_platform_admin()`, y solo FByte en `platform_stats`); las auxiliares (`menu_views_since`, `stats_open_services`, `stats_reservations`, `stats_summary`) para nadie (`revoke … from public, anon, authenticated, service_role`; las ejecuta su dueño desde `restaurant_stats`). Las funciones de servicio del 4B y el 5A siguen igual.
- Funciones `SECURITY DEFINER` siempre con `set search_path = ''` y nombres totalmente cualificados; todo se busca por `restaurant_id`. La tabla nueva `menu_views` con RLS, `revoke all … from anon, authenticated, service_role` antes del `grant select` a `authenticated`, clave foránea compuesta `(menu_id, restaurant_id)` a `menus` con `on delete cascade` e índices que cubren sus claves foráneas. Sin escritura directa para nadie.
- Los permisos se aplican dos veces (interfaz y BD): «Estadísticas» (`stats.view`: Administrador y Encargado) entre «Clientes» y «Local»; Sala no la ve (ni en el menú, ni por la URL: 404, ni en la BD: `FORBIDDEN`). **FByte en modo soporte ve las estadísticas, pero no exporta** (`ctx.readOnly`). Toda página y todo route handler nuevo bajo `src/app/panel/[restaurantId]/` llama a `requirePanelAccess(restaurantId, 'stats.view')`.
- Fechas en la zona del restaurante (`Europe/Madrid` o `Atlantic/Canary`): «hoy» con `todayInTimeZone` (`src/lib/schedule.ts`); día de servicio como `serviceDateOf` de `src/lib/reservations/day.ts` (la madrugada de un servicio que pasa de medianoche —minutos hasta 1800— es de la víspera; lo que no cae en ningún servicio, «Fuera de horario» en su día natural); servicios de cada fecha con `public.day_services` (horario semanal con cierres y horarios especiales). Horas de pared, así que el cambio de hora no mueve nada (se prueba en octubre y en marzo). Fechas `dd/mm/aaaa`. La BD de pruebas es UTF-8 con locale C: los órdenes por nombre van con `collate "C"`.
- Pruebas de BD **deterministas**: las funciones reciben «ahora» (`p_now timestamptz default now()`) y las pruebas pasan una fecha fija; ninguna prueba depende del día en que se ejecuta (salvo `menu_views_since`, que se compara con «hoy o ayer»).
- Accesibilidad: gráficos con título visible, `role="img"` y nombre accesible que empieza por el título y dice el total y el máximo, más una tabla de datos en «Ver datos» (`<details>`); tablas anchas en una región con foco (`role="region"`, `aria-label`, `tabIndex={0}`) y foco visible (`focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy`); el nombre accesible empieza por el texto visible; variaciones con palabras («Sube un 12 %», «Baja un 8 %», «Igual», «Nuevo», «Sin datos para comparar») y la flecha `aria-hidden`; nunca `disabled` en un control con foco; regiones `aria-live` siempre montadas con `empty:sr-only` si hicieran falta (este hito no añade ninguna: no hay acciones con respuesta en la misma página).
- Componentes cliente que llaman a `fetch`: `try/catch`, nunca lanzan, sin cookies (`credentials: 'omit'`) y sin guardar nada en el dispositivo. Route handlers: nunca enseñan `error.message`; si algo falla, `303` de vuelta con `?aviso=error-exportar` (CSV) o `204` igualmente (contador); logs **sin datos personales** (ni IP, ni su huella, ni nombres: solo contexto y códigos).
- Next.js 16 no es el que conoces: antes de usar una API, lee su guía en `node_modules/next/dist/docs/` (cada tarea dice cuál). `params` y `searchParams` son promesas; `notFound()` lanza (en un route handler responde 404); un `route.ts` solo exporta métodos HTTP y configuración. `Date.now()` / `new Date()` no se llaman en el cuerpo de un componente (regla `react-hooks/purity`): los módulos puros reciben la fecha con valor por defecto (`todayInTimeZone(tz)`). `pnpm build` no necesita variables nuevas: `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build`.
- `src/test/mini-react.ts` es un ayudante **acotado**: no se amplía. El componente con `useEffect` del contador se prueba por su lógica pura (`src/lib/public/menu-view-counter.ts`) y por el marcado de la página que lo usa.
- Pruebas: `pnpm test:unit`, `pnpm test:db` (PostgreSQL 16 local en el puerto 54329, UTF-8/C, se resetea sola con el shim + todas las migraciones), `pnpm lint`, `pnpm typecheck`, `pnpm build`. Antes de este hito pasan **1160** pruebas (829 unitarias en 117 archivos + 331 de BD en 23 archivos); al terminar deben pasar **1254** (894 unitarias en 132 archivos + 360 de BD en 27 archivos).
- No hay claves reales de Supabase en el contenedor: **sin e2e**; al final hay una lista de comprobación manual para el usuario. Aplicar la migración y desplegar lo hace el controlador después, con confirmación del usuario (**primero la migración, después el código, el mismo día**).
- Fuera del Hito 5B (no se construye): platos más vistos; estadísticas por camarero o por mesa; ingresos o ticket medio; envíos comerciales; restaurante de demostración, revisión legal y lanzamiento (Hito 6).
- Commits pequeños, uno por paso de «Commit». Mensajes en castellano.

---

## Decisiones de este plan (no estaban en el documento de decisiones)

1. **Una sola migración** (`20261209000100_estadisticas.sql`) escrita en cuatro tareas, cada una con su archivo de pruebas de BD: visitas a la carta; día de servicio y cifras de un periodo; `restaurant_stats`; `platform_stats`.
2. **«Ahora» inyectable**: `restaurant_stats(p_restaurant_id, p_from, p_to, p_now default now())`, `platform_stats(p_now default now())` y `record_menu_view(p_slug, p_menu_id, p_now default now())`. La app no pasa `p_now`. Que un usuario autorizado mueva su «hoy» no le da nada (solo cambia hasta qué día cuenta la ocupación).
3. **`restaurant_stats` repartida en auxiliares legibles**: `stats_open_services` (servicios abiertos de cada día con `day_services`), `stats_reservations` (cada reserva con su día de servicio y su servicio, uniendo por día con una CTE materializada, sin recorrer todos los servicios por reserva) y `stats_summary` (cifras principales de un periodo; se llama para el actual y el anterior). Ninguna se concede a nadie.
4. **Periodos**: «hoy» es la fecha de calendario en la zona del restaurante. «Este mes» va del día 1 a hoy; «Mes pasado», el mes natural entero; «Últimos N días» incluyen hoy. Las fechas a mano valen si son reales, entre los años 2000 y 2100, `desde ≤ hasta` y como mucho 366 días (los dos incluidos); mandan sobre `?periodo=`. Pueden incluir días futuros: sus reservas cuentan, pero la ocupación solo llega a hoy (decisión 10). Periodo anterior = los mismos días justo antes (también para «Este mes» y «Mes pasado»).
5. **Ocupación media** = comensales efectivos de los servicios abiertos hasta hoy ÷ (servicios abiertos hasta hoy × plazas). Es la media de la ocupación de cada servicio, porque las plazas son las mismas en todos: la suma de `max_capacity` de las mesas activas **de ahora** (no hay histórico de mesas). Sin mesas activas o sin servicios abiertos, «—». Las reservas «Fuera de horario» cuentan como reservas y comensales, pero no en la ocupación.
6. **Variación**: en % relativo redondeado para todas las cifras (también tasas y ocupación, como dice la decisión 11); «Igual» si redondea a 0 % (o los dos son 0); «Nuevo» si el anterior es 0 y el actual no; «Sin datos para comparar» si falta alguno (null). Sin colores de «bueno» o «malo»: texto y flecha decorativa.
7. **Antelación**: media en minutos de `starts_at − created_at` (nunca negativa: una reserva apuntada después de empezar cuenta 0) de las efectivas que no son walk-in; se enseña «Menos de 1 h», «N h» (menos de 2 días) o «N días».
8. **«Se cuentan desde»**: `menu_views_since()` devuelve el día (en Madrid) en que se aplica la migración, fijado al aplicarla con un bloque `do` (por eso la migración se aplica el mismo día que se despliega).
9. **Por servicio** se agrupa por nombre (la «Cena» del lunes y la del martes suman juntas; un horario especial usa el nombre de sus servicios), en orden de inicio; con «Fuera de horario» aparte. **Visitas por carta**: las cartas activas (también con 0 visitas) y las desactivadas que tuvieron visitas en el periodo, por su nombre en castellano, de más a menos.
10. **`platform_stats`**: reservas efectivas por la fecha de inicio en Madrid, el mes natural entero (también lo que queda del actual), reparto por origen de este mes y los 5 restaurantes con más reservas del mes (empate por nombre, `collate "C"`). Devuelve también los restaurantes por estado (decisión 15), pero `/admin` no los repite: ya están en los recuentos de arriba. Índice nuevo `reservations_starts_at_idx` para no recorrer la tabla entera.
11. **Contador de la carta**: cuerpo JSON estricto `{"slug", "menuId"}` de como mucho 512 bytes; clave del límite `menuview:<slug>:<carta>:<huella de la IP>` (30 por hora); si la BD del límite falla, deja pasar (como la reserva online). El componente cuenta al montarse y cada vez que cambia la carta visible; cambiar de idioma con la misma carta no cuenta otra vez. En desarrollo, el modo estricto de React puede contar dos veces (en producción, no).
12. **Exportar CSV**: formulario `POST` con las fechas ya resueltas del periodo (`desde`, `hasta` ocultos); el route handler las vuelve a leer con las mismas reglas. Si falla, `303` a la misma página y periodo con `aviso=error-exportar`; FByte en soporte o restaurante desactivado, 404. No se anota en el registro de clientes (decisión 21). El CSV reutiliza `excelCsv`, que sale del CSV de clientes del 5A sin cambiar su salida.
13. **Gráficos**: barras verticales de un solo color, con la cifra encima si hay 12 barras o menos y como mucho 12 etiquetas en el eje; sin comensales en el periodo, en lugar de los gráficos se dice «No hay comensales en este periodo.». La tabla de datos va en `<details>` («Ver datos»).
14. **«Pendientes ahora»**: las reservas del periodo que siguen `pending`, con enlace a Reservas; no cuentan en ninguna cifra.

---

## Estructura de archivos del Hito 5B

```
supabase/migrations/20261209000100_estadisticas.sql   menu_views + record_menu_view + menu_views_since (T1); stats_open_services,
                                                       stats_reservations, stats_summary (T2); restaurant_stats (T3);
                                                       reservations_starts_at_idx + platform_stats (T4)
tests/db/helpers.ts                                   (modificar) menuViewRows, statsRestaurant (T1); insertException, setCreatedAt (T2)
tests/db/stats-menu-views.test.ts · stats-reservations.test.ts · stats-restaurant.test.ts · stats-platform.test.ts
src/lib/stats/period.ts (+test)                       ?periodo= / ?desde=&hasta= ↔ periodo; periodo anterior; textos
src/lib/stats/format.ts (+test)                       Números, porcentajes, antelación, variación con palabras, mes
src/lib/stats/rows.ts (+test) · fixtures.ts           JSON de restaurant_stats y platform_stats → objetos de la app (Zod)
src/lib/stats/data.ts (+test)                         Lecturas con la sesión del usuario (rpc)
src/lib/customers/csv.ts                              (modificar) excelCsv compartido; customersCsv lo usa
src/lib/stats/csv.ts (+test)                          CSV por día y nombre del archivo
src/lib/stats/chart.ts (+test)                        Geometría de las barras, marcas, etiquetas y resumen accesible
src/components/stats/BarChart.tsx (+test)             Gráfico SVG con role="img" y «Ver datos»
src/lib/public/menu-view-counter.ts (+test)           Cuerpo del contador (crear y leer) y envío desde el navegador
src/lib/booking/rate-limit.ts (+test)                 (modificar) withinMenuViewLimit (30 por carta y huella cada hora)
src/app/api/menu-view/route.ts (+test)                POST: límite, record_menu_view y 204 siempre
src/components/public/MenuViewCounter.tsx             Componente cliente que cuenta la carta visible
src/app/[slug]/menu/page.tsx (+page.test.tsx)         (modificar) monta el contador con la carta que se ve
src/lib/panel-nav.ts (+test)                          (modificar) «Estadísticas» entre «Clientes» y «Local»
src/components/stats/PeriodPicker.tsx (+test)         Atajos y dos fechas a mano
src/components/stats/StatCard.tsx                     Una cifra principal con su variación
src/app/panel/[restaurantId]/estadisticas/page.tsx (+test)   Página: cifras, pendientes, notas, gráficos, servicios, carta y exportar
src/lib/stats/series.ts (+test)                       Datos de cada gráfico (día, día de la semana, servicio, origen)
src/components/stats/ServiceTable.tsx · MenuViews.tsx
src/app/panel/[restaurantId]/estadisticas/exportar/route.ts (+test)   POST: CSV del periodo
src/components/admin/PlatformMetrics.tsx · src/app/admin/page.tsx (+page.test.tsx)   Métricas globales en /admin
docs/setup.md                                         (modificar) migración del 5B, avisos esperados y orden de publicación
```

---

### Task 1: Migración (parte A): visitas a la carta (`menu_views`, `record_menu_view` y desde cuándo se cuentan)

**Files:**
- Create: `supabase/migrations/20261209000100_estadisticas.sql`
- Modify: `tests/db/helpers.ts` (al final)
- Create (prueba): `tests/db/stats-menu-views.test.ts`

**Interfaces:**
- Consumes: Hitos 1–5A: `public.restaurants` (`slug`, `status`, `timezone`), `public.menus` (`id`, `restaurant_id`, `active`; `unique (id, restaurant_id)`), `public.has_role(uuid, member_role[])`, `public.is_platform_admin()`; helpers de prueba `tx`, `as`, `asSuperuser`, `asServiceRole`, `customersSetup`, `insertRestaurant`, `insertMenu`, `insertZone`, `insertTable`, `setPublishedFields`, `expectDbError`, `pool`.
- Produces:
  - Tabla `public.menu_views(restaurant_id uuid, menu_id uuid, day date, views integer)`, PK `(menu_id, day)`, FK compuesta `(menu_id, restaurant_id) → menus (id, restaurant_id) on delete cascade`, índice `menu_views_restaurant_day_idx (restaurant_id, day)`; RLS: `select` para `has_role(restaurant_id, '{admin,manager}')` o FByte; nadie escribe.
  - `public.record_menu_view(p_slug text, p_menu_id uuid, p_now timestamptz default now()) → void` (solo `service_role`).
  - `public.menu_views_since() → date` (para nadie): el día de Madrid en que se aplicó la migración.
  - Helpers de prueba: `menuViewRows(c, restaurantId) → { menu_id, day, views }[]` y `statsRestaurant(c, slug, { timezone? }) → id` (restaurante publicado con 6 plazas activas: mesas de 4 y 2).

Lee antes: `supabase/migrations/20261126000100_menu.sql` (tabla `menus` y estilo), `supabase/migrations/20261202000100_clientes.sql` (tabla con RLS sin escritura y privilegios), `supabase/tests/auth_shim.sql` (privilegios por defecto que hay que revocar) y `tests/db/customers-search.test.ts` (estilo de las pruebas de privilegios).

- [ ] **Step 1: Escribe las pruebas que fallan**

Añade al final de `tests/db/helpers.ts` (tras una línea en blanco):

````ts
// Hito 5B ---------------------------------------------------------------------------------------------------------

/** Visitas guardadas de un restaurante (como superusuario), por carta y día: [{ menu_id, day: 'AAAA-MM-DD', views }]. */
export async function menuViewRows(c: pg.PoolClient, restaurantId: string): Promise<{ menu_id: string; day: string; views: number }[]> {
  await asSuperuser(c);
  const { rows } = await c.query<{ menu_id: string; day: string; views: number }>(
    'select menu_id, day::text as day, views from public.menu_views where restaurant_id = $1 order by day, menu_id',
    [restaurantId],
  );
  return rows;
}

/** Restaurante publicado para las estadísticas (Madrid o Canarias), sin servicios y con una zona con mesas de 4 y 2 plazas (6 en total). */
export async function statsRestaurant(c: pg.PoolClient, slug: string, opts: { timezone?: string } = {}): Promise<string> {
  const id = await insertRestaurant(c, { name: `Rest ${slug}`, slug });
  await setPublishedFields(c, id);
  if (opts.timezone) await c.query('update public.restaurants set timezone = $2 where id = $1', [id, opts.timezone]);
  const zone = await insertZone(c, id);
  await insertTable(c, id, zone, { name: 'T1', min: 1, max: 4 });
  await insertTable(c, id, zone, { name: 'T2', min: 1, max: 2 });
  return id;
}
````

Crea `tests/db/stats-menu-views.test.ts`:

````ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asServiceRole,
  asSuperuser,
  customersSetup,
  expectDbError,
  insertMenu,
  insertRestaurant,
  menuViewRows,
  pool,
  statsRestaurant,
  tx,
} from './helpers';

afterAll(() => pool.end());

const RECORD = 'select public.record_menu_view($1, $2, $3::timestamptz)';
const AT = '2026-06-10T10:00:00Z';

async function record(c: pg.PoolClient, slug: string, menuId: string | null, at = AT): Promise<void> {
  await asServiceRole(c);
  await c.query(RECORD, [slug, menuId, at]);
  await asSuperuser(c);
}

describe('privilegios de las visitas a la carta', () => {
  it('record_menu_view solo la ejecuta service_role; menu_views_since, nadie; la tabla: solo lectura para el panel', () =>
    tx(async (c) => {
      const fns: [string, Record<string, boolean>][] = [
        ['public.record_menu_view(text, uuid, timestamptz)', { anon: false, authenticated: false, service_role: true }],
        ['public.menu_views_since()', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of fns) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
      for (const [role, privilege, ok] of [
        ['authenticated', 'select', true],
        ['authenticated', 'insert', false],
        ['authenticated', 'update', false],
        ['authenticated', 'delete', false],
        ['anon', 'select', false],
        ['service_role', 'select', false],
        ['service_role', 'insert', false],
        ['service_role', 'update', false],
      ] as const) {
        expect(
          (await c.query("select has_table_privilege($1, 'public.menu_views', $2) as ok", [role, privilege])).rows[0].ok,
          `${role} ${privilege}`,
        ).toBe(ok);
      }
    }));

  it('las visitas las leen el Administrador, el Encargado y FByte; Sala, otro restaurante y anon, no', () =>
    tx(async (c) => {
      const { a, admin, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      const menu = await insertMenu(c, a);
      await record(c, 'rest-a', menu);
      for (const [user, n] of [
        [admin, 1],
        [manager, 1],
        [fbyte, 1],
        [staff, 0],
        [otherAdmin, 0],
      ] as const) {
        await as(c, user);
        expect((await c.query('select 1 from public.menu_views')).rowCount, user.email).toBe(n);
      }
      await as(c, admin);
      await expectDbError(c, 'insert into public.menu_views (restaurant_id, menu_id, day) values ($1, $2, current_date)', [a, menu], /permission denied/);
      await expectDbError(c, 'update public.menu_views set views = 99', [], /permission denied/);
      await as(c, null);
      await expectDbError(c, 'select 1 from public.menu_views', [], /permission denied/);
    }));
});

describe('record_menu_view', () => {
  it('una carta activa de un restaurante activo suma 1 a la fila del día', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const menu = await insertMenu(c, a);
      await record(c, 'rest-a', menu);
      await record(c, '  REST-A ', menu);
      await record(c, 'rest-a', menu, '2026-06-11T10:00:00Z');
      expect(await menuViewRows(c, a)).toEqual([
        { menu_id: menu, day: '2026-06-10', views: 2 },
        { menu_id: menu, day: '2026-06-11', views: 1 },
      ]);
    }));

  it('el día es el del restaurante: a las 23:30 UTC ya es mañana en Madrid, pero no en Canarias', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-m');
      const b = await statsRestaurant(c, 'rest-c', { timezone: 'Atlantic/Canary' });
      const menuA = await insertMenu(c, a);
      const menuB = await insertMenu(c, b);
      await record(c, 'rest-m', menuA, '2026-06-30T22:30:00Z');
      await record(c, 'rest-c', menuB, '2026-06-30T22:30:00Z');
      expect((await menuViewRows(c, a)).map((r) => r.day)).toEqual(['2026-07-01']);
      expect((await menuViewRows(c, b)).map((r) => r.day)).toEqual(['2026-06-30']);
    }));

  it('no hace nada con una carta inactiva, de otro restaurante, sin carta o con el slug de un restaurante no activo', () =>
    tx(async (c) => {
      const { a, b } = await customersSetup(c);
      const inactive = await insertMenu(c, a, { active: false });
      const fromB = await insertMenu(c, b);
      const setup = await insertRestaurant(c, { name: 'Rest S', slug: 'rest-s', status: 'setup' });
      const disabled = await insertRestaurant(c, { name: 'Rest D', slug: 'rest-d', status: 'disabled' });
      const setupMenu = await insertMenu(c, setup);
      const disabledMenu = await insertMenu(c, disabled);
      await record(c, 'rest-a', inactive);
      await record(c, 'rest-a', fromB);
      await record(c, 'rest-a', null);
      await record(c, 'no-existe', fromB);
      await record(c, 'rest-s', setupMenu);
      await record(c, 'rest-d', disabledMenu);
      await record(c, 'rest-a', '00000000-0000-4000-8000-000000000000');
      for (const r of [a, b, setup, disabled]) expect(await menuViewRows(c, r)).toEqual([]);
    }));

  it('al borrar la carta se borran sus visitas', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const menu = await insertMenu(c, a);
      await record(c, 'rest-a', menu);
      await c.query('delete from public.menus where id = $1', [menu]);
      expect(await menuViewRows(c, a)).toEqual([]);
    }));

  it('menu_views_since es el día (en Madrid) en que se aplicó la migración: hoy o, como mucho, ayer', () =>
    tx(async (c) => {
      const { rows } = await c.query(
        `select public.menu_views_since() between (now() at time zone 'Europe/Madrid')::date - 1
                                              and (now() at time zone 'Europe/Madrid')::date as ok`,
      );
      expect(rows[0].ok).toBe(true);
    }));
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:db tests/db/stats-menu-views.test.ts`
Expected: FAIL (7 pruebas) con errores como `function public.record_menu_view(text, uuid, timestamp with time zone) does not exist` y `relation "public.menu_views" does not exist`.

- [ ] **Step 3: Escribe la migración**

Crea `supabase/migrations/20261209000100_estadisticas.sql`:

````sql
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
    (now() at time zone 'Europe/Madrid')::date);
end $$;

-- Privilegios: el contador, solo service_role; la fecha de inicio, para nadie (la lee restaurant_stats).
revoke execute on function public.record_menu_view(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.record_menu_view(text, uuid, timestamptz) to service_role;
revoke execute on function public.menu_views_since() from public, anon, authenticated, service_role;
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:db tests/db/stats-menu-views.test.ts`
Expected: PASS, `Tests  7 passed (7)`.

Run: `pnpm test:db`
Expected: `Tests  338 passed (338)` en 24 archivos (`tests/db/public.test.ts` sigue diciendo que anon solo ejecuta las 5 funciones públicas).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261209000100_estadisticas.sql tests/db/helpers.ts tests/db/stats-menu-views.test.ts
git commit -m "Estadísticas (BD): visitas a la carta por día con record_menu_view, solo para service_role"
```

---

### Task 2: Migración (parte B): cada reserva en su día de servicio y las cifras principales de un periodo

**Files:**
- Modify: `supabase/migrations/20261209000100_estadisticas.sql` (al final)
- Modify: `tests/db/helpers.ts` (al final)
- Create (prueba): `tests/db/stats-reservations.test.ts`

**Interfaces:**
- Consumes: Tarea 1 (`statsRestaurant`, el archivo de la migración); Hitos 2–4B: `public.day_services(uuid, date) → table (name, start_minute, end_minute, last_minute, interval_min)` (servicios de una fecha con cierres y horarios especiales; `SECURITY DEFINER`, para nadie), `public.reservations` (`starts_at`, `created_at`, `status`, `source`, `party_size`), `public.restaurants.timezone`; helpers `insertService`, `insertReservation`, `asSuperuser`, `type ReservationStatus`.
- Produces (ninguna se concede a nadie; las ejecuta su dueño desde `restaurant_stats`, Tarea 3):
  - `public.stats_open_services(p_restaurant_id uuid, p_from date, p_to date) → table (day date, name text, start_minute integer, end_minute integer)` (vacía si `p_from > p_to`).
  - `public.stats_reservations(p_restaurant_id uuid, p_from date, p_to date) → table (id uuid, day date, service_name text, service_start integer, status reservation_status, source reservation_source, party_size integer, lead_minutes numeric)`: `day` = día de servicio; `service_name` null = «Fuera de horario»; `lead_minutes` null en los walk-in y nunca negativo.
  - `public.stats_summary(p_restaurant_id uuid, p_from date, p_to date, p_today date, p_capacity integer) → jsonb` `{reservations, covers, cancelled, no_shows, pending, cancellation_rate, no_show_rate, avg_lead_minutes, outside: {reservations, covers}, open_services, occupancy}` (tasas y ocupación de 0 a 1 con 4 decimales; null sin base).
  - Helpers de prueba: `insertException(c, restaurantId, { from, to?, kind?, services? })` y `setCreatedAt(c, reservationId, iso)`.

Lee antes: `src/lib/reservations/day.ts` (`serviceDateOf`, `groupByService`: la regla que copia `stats_reservations`) y `supabase/migrations/20261128000200_reserva_publica.sql` (`day_services` y cómo `get_public_booking_day` calcula el día de servicio).

Regla del día de servicio, igual que la app: con la hora de pared de la reserva en la zona del restaurante (fecha `d`, minuto `m`), si `m + 1440` cae dentro (inicio incluido, fin excluido) de un servicio de `d − 1`, es de `d − 1` y de ese servicio; si no, es de `d`, del servicio de `d` que contenga `m` o, si ninguno, «Fuera de horario». Los servicios de cada día salen de `day_services` (cerrado: ninguno; horario especial: los suyos).

- [ ] **Step 1: Escribe las pruebas que fallan**

Añade al final de `tests/db/helpers.ts` (tras una línea en blanco):

````ts
/** Cierre (closed) u horario especial (custom, con sus servicios) entre dos fechas. */
export async function insertException(
  c: pg.PoolClient,
  restaurantId: string,
  e: { from: string; to?: string; kind?: 'closed' | 'custom'; services?: { name: string; start_minute: number; end_minute: number }[] },
): Promise<void> {
  await asSuperuser(c);
  await c.query(
    'insert into public.schedule_exceptions (restaurant_id, date_from, date_to, kind, custom_services) values ($1, $2, $3, $4, $5)',
    [restaurantId, e.from, e.to ?? e.from, e.kind ?? 'closed', JSON.stringify(e.services ?? [])],
  );
}

/** Pone a mano cuándo se creó una reserva (para la antelación). */
export async function setCreatedAt(c: pg.PoolClient, reservationId: string, createdAt: string): Promise<void> {
  await asSuperuser(c);
  await c.query('update public.reservations set created_at = $2::timestamptz where id = $1', [reservationId, createdAt]);
}
````

Crea `tests/db/stats-reservations.test.ts`:

````ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  asSuperuser,
  insertException,
  insertReservation,
  insertService,
  pool,
  setCreatedAt,
  statsRestaurant,
  tx,
  type ReservationStatus,
} from './helpers';

afterAll(() => pool.end());

// Fechas fijas en el pasado: las funciones reciben el «hoy» (p_today), así que no caducan.
// 09/11/2026 es lunes; en noviembre, Madrid va a UTC+1 y Canarias a UTC+0.

/** Instante de una hora de pared en la zona del restaurante ('2026-11-09 14:00'). */
async function wall(c: pg.PoolClient, local: string, timeZone = 'Europe/Madrid'): Promise<string> {
  const { rows } = await c.query<{ at: Date }>('select ($1::timestamp at time zone $2) as at', [local, timeZone]);
  return rows[0].at.toISOString();
}

/** Comida 13:00–16:00 y cena 20:00–01:00 todos los días. */
async function lunchAndDinner(c: pg.PoolClient, restaurantId: string): Promise<void> {
  for (let weekday = 1; weekday <= 7; weekday++) {
    await insertService(c, restaurantId, { weekday, name: 'Comida', start: 780, end: 960 });
    await insertService(c, restaurantId, { weekday, name: 'Cena', start: 1200, end: 1500 });
  }
}

type Placed = { day: string; service_name: string | null; status: string; party_size: number };

async function placed(c: pg.PoolClient, restaurantId: string, from: string, to: string): Promise<Placed[]> {
  await asSuperuser(c);
  const { rows } = await c.query<Placed>(
    `select day::text as day, service_name, status::text as status, party_size
       from public.stats_reservations($1, $2::date, $3::date) order by day, service_start nulls last, party_size`,
    [restaurantId, from, to],
  );
  return rows;
}

type Summary = {
  reservations: number;
  covers: number;
  cancelled: number;
  no_shows: number;
  pending: number;
  cancellation_rate: number | null;
  no_show_rate: number | null;
  avg_lead_minutes: number | null;
  outside: { reservations: number; covers: number };
  open_services: number;
  occupancy: number | null;
};

async function summary(c: pg.PoolClient, restaurantId: string, from: string, to: string, today = to, capacity = 6): Promise<Summary> {
  await asSuperuser(c);
  const { rows } = await c.query('select public.stats_summary($1, $2::date, $3::date, $4::date, $5) as s', [
    restaurantId,
    from,
    to,
    today,
    capacity,
  ]);
  return rows[0].s as Summary;
}

async function book(
  c: pg.PoolClient,
  restaurantId: string,
  startsAt: string,
  o: { status?: ReservationStatus; partySize?: number; source?: 'online' | 'phone' | 'walk_in' } = {},
): Promise<string> {
  return insertReservation(c, restaurantId, {
    startsAt,
    status: o.status ?? 'confirmed',
    partySize: o.partySize ?? 2,
    source: o.source ?? 'phone',
    customerId: o.source === 'walk_in' ? null : undefined,
  });
}

describe('stats_reservations: día de servicio y servicio de cada reserva', () => {
  it('la madrugada de una cena que pasa de medianoche es de la víspera; lo que no cae en un servicio, «Fuera de horario» en su día', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      await book(c, a, await wall(c, '2026-11-09 00:30'), { partySize: 1 }); // cena del domingo 08/11
      await book(c, a, await wall(c, '2026-11-09 14:00'), { partySize: 2 }); // comida del lunes
      await book(c, a, await wall(c, '2026-11-09 17:00'), { partySize: 3 }); // fuera de horario
      await book(c, a, await wall(c, '2026-11-10 00:30'), { partySize: 4 }); // cena del lunes
      await book(c, a, await wall(c, '2026-11-10 02:00'), { partySize: 5 }); // fuera de horario del martes
      expect(await placed(c, a, '2026-11-09', '2026-11-09')).toEqual([
        { day: '2026-11-09', service_name: 'Comida', status: 'confirmed', party_size: 2 },
        { day: '2026-11-09', service_name: 'Cena', status: 'confirmed', party_size: 4 },
        { day: '2026-11-09', service_name: null, status: 'confirmed', party_size: 3 },
      ]);
      expect(await placed(c, a, '2026-11-08', '2026-11-10')).toEqual([
        { day: '2026-11-08', service_name: 'Cena', status: 'confirmed', party_size: 1 },
        { day: '2026-11-09', service_name: 'Comida', status: 'confirmed', party_size: 2 },
        { day: '2026-11-09', service_name: 'Cena', status: 'confirmed', party_size: 4 },
        { day: '2026-11-09', service_name: null, status: 'confirmed', party_size: 3 },
        { day: '2026-11-10', service_name: null, status: 'confirmed', party_size: 5 },
      ]);
    }));

  it('cambio de hora: la madrugada de la cena sigue siendo de la víspera en octubre (la hora repetida) y en marzo', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      for (let weekday = 1; weekday <= 7; weekday++) await insertService(c, a, { weekday, name: 'Cena', start: 1200, end: 1590 });
      // 25/10/2026: a las 03:00 (01:00 UTC) vuelven a ser las 02:00. Las 02:15 existen dos veces.
      await book(c, a, '2026-10-24T23:30:00Z', { partySize: 1 }); // 01:30 (verano) → cena del sábado 24
      await book(c, a, '2026-10-25T00:15:00Z', { partySize: 2 }); // 02:15 (verano) → cena del sábado 24
      await book(c, a, '2026-10-25T01:15:00Z', { partySize: 3 }); // 02:15 (invierno) → cena del sábado 24
      await book(c, a, '2026-10-25T22:30:00Z', { partySize: 4 }); // 23:30 del domingo 25 → cena del domingo
      // 29/03/2026: a las 02:00 (01:00 UTC) pasan a ser las 03:00.
      await book(c, a, '2026-03-29T00:30:00Z', { partySize: 5 }); // 01:30 (invierno) → cena del sábado 28
      await book(c, a, '2026-03-29T01:45:00Z', { partySize: 6 }); // 03:45 (verano) → fuera de horario del domingo 29
      expect(await placed(c, a, '2026-10-24', '2026-10-25')).toEqual([
        { day: '2026-10-24', service_name: 'Cena', status: 'confirmed', party_size: 1 },
        { day: '2026-10-24', service_name: 'Cena', status: 'confirmed', party_size: 2 },
        { day: '2026-10-24', service_name: 'Cena', status: 'confirmed', party_size: 3 },
        { day: '2026-10-25', service_name: 'Cena', status: 'confirmed', party_size: 4 },
      ]);
      expect(await placed(c, a, '2026-03-28', '2026-03-29')).toEqual([
        { day: '2026-03-28', service_name: 'Cena', status: 'confirmed', party_size: 5 },
        { day: '2026-03-29', service_name: null, status: 'confirmed', party_size: 6 },
      ]);
    }));

  it('Canarias: la misma reserva es de la cena en Canarias y de madrugada (fuera de horario) en Madrid', () =>
    tx(async (c) => {
      const madrid = await statsRestaurant(c, 'rest-m');
      const canary = await statsRestaurant(c, 'rest-c', { timezone: 'Atlantic/Canary' });
      for (const r of [madrid, canary]) {
        for (let weekday = 1; weekday <= 7; weekday++) await insertService(c, r, { weekday, name: 'Cena', start: 1200, end: 1470 });
        await book(c, r, '2026-11-09T23:45:00Z');
      }
      expect(await placed(c, canary, '2026-11-09', '2026-11-10')).toEqual([
        { day: '2026-11-09', service_name: 'Cena', status: 'confirmed', party_size: 2 },
      ]);
      expect(await placed(c, madrid, '2026-11-09', '2026-11-10')).toEqual([
        { day: '2026-11-10', service_name: null, status: 'confirmed', party_size: 2 },
      ]);
    }));

  it('excepciones: un día cerrado no tiene servicios (sus reservas, fuera de horario); un horario especial usa los suyos', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      await insertException(c, a, { from: '2026-11-09', kind: 'closed' });
      await insertException(c, a, { from: '2026-11-10', kind: 'custom', services: [{ name: 'Especial', start_minute: 1140, end_minute: 1380 }] });
      await book(c, a, await wall(c, '2026-11-09 14:00'));
      await book(c, a, await wall(c, '2026-11-10 14:00'), { partySize: 3 });
      await book(c, a, await wall(c, '2026-11-10 21:00'), { partySize: 4 });
      expect(await placed(c, a, '2026-11-09', '2026-11-10')).toEqual([
        { day: '2026-11-09', service_name: null, status: 'confirmed', party_size: 2 },
        { day: '2026-11-10', service_name: 'Especial', status: 'confirmed', party_size: 4 },
        { day: '2026-11-10', service_name: null, status: 'confirmed', party_size: 3 },
      ]);
      const s = await summary(c, a, '2026-11-09', '2026-11-10');
      expect(s.open_services).toBe(1);
      expect(s.occupancy).toBe(0.6667);
      expect(s.outside).toEqual({ reservations: 2, covers: 5 });
    }));

  it('otro restaurante no se mezcla', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      const b = await statsRestaurant(c, 'rest-b');
      await lunchAndDinner(c, a);
      await lunchAndDinner(c, b);
      await book(c, b, await wall(c, '2026-11-09 14:00'), { partySize: 7 });
      expect(await placed(c, a, '2026-11-09', '2026-11-09')).toEqual([]);
      expect((await summary(c, a, '2026-11-09', '2026-11-09')).covers).toBe(0);
    }));
});

describe('stats_summary: cifras principales de un periodo', () => {
  it('cada estado en cada cifra: efectivas (confirmada, en mesa, finalizada), canceladas, no-shows y pendientes; rechazadas en ninguna', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      const at = await wall(c, '2026-11-09 14:00');
      const sizes: [ReservationStatus, number][] = [
        ['pending', 1],
        ['confirmed', 2],
        ['seated', 3],
        ['completed', 4],
        ['cancelled_customer', 5],
        ['cancelled_restaurant', 6],
        ['rejected', 7],
        ['no_show', 8],
      ];
      for (const [status, partySize] of sizes) await book(c, a, at, { status, partySize });
      const s = await summary(c, a, '2026-11-09', '2026-11-09');
      expect(s).toMatchObject({ reservations: 3, covers: 9, cancelled: 2, no_shows: 1, pending: 1 });
      // Cancelación: 2 / (3 efectivas + 2 canceladas + 1 no-show). No-show: 1 / (3 efectivas + 1 no-show).
      expect(s.cancellation_rate).toBe(0.3333);
      expect(s.no_show_rate).toBe(0.25);
      // Ocupación: 9 comensales en 2 servicios abiertos de 6 plazas.
      expect(s.open_services).toBe(2);
      expect(s.occupancy).toBe(0.75);
    }));

  it('antelación media: solo las efectivas que no son walk-in, en minutos y nunca negativa', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      const at = await wall(c, '2026-11-09 14:00');
      const twoDays = await book(c, a, at, { source: 'online' });
      const oneDay = await book(c, a, at, { source: 'phone', status: 'completed' });
      const late = await book(c, a, at, { source: 'phone', status: 'seated' });
      const walkIn = await book(c, a, at, { source: 'walk_in', status: 'seated' });
      const cancelled = await book(c, a, at, { status: 'cancelled_customer' });
      await setCreatedAt(c, twoDays, '2026-11-07T13:00:00Z');
      await setCreatedAt(c, oneDay, '2026-11-08T13:00:00Z');
      await setCreatedAt(c, late, '2026-11-09T14:00:00Z'); // apuntada una hora después de empezar
      await setCreatedAt(c, walkIn, '2026-10-01T00:00:00Z');
      await setCreatedAt(c, cancelled, '2026-01-01T00:00:00Z');
      // (2880 + 1440 + 0) / 3
      expect((await summary(c, a, '2026-11-09', '2026-11-09')).avg_lead_minutes).toBe(1440);
    }));

  it('ocupación: puede pasar del 100 % (una mesa usada dos veces) y solo cuenta servicios hasta hoy', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      await book(c, a, await wall(c, '2026-11-09 13:00'), { partySize: 4 });
      await book(c, a, await wall(c, '2026-11-09 15:00'), { partySize: 4 });
      await book(c, a, await wall(c, '2026-11-09 21:00'), { partySize: 8 });
      await book(c, a, await wall(c, '2026-11-10 21:00'), { partySize: 6 });
      // Hasta el lunes: 16 comensales en 2 servicios de 6 plazas.
      expect((await summary(c, a, '2026-11-09', '2026-11-10', '2026-11-09')).occupancy).toBe(1.3333);
      // Las del martes (futuro) cuentan como reservas, pero no en la ocupación.
      expect(await summary(c, a, '2026-11-09', '2026-11-10', '2026-11-09')).toMatchObject({ reservations: 4, covers: 22, open_services: 2 });
      // Con el martes ya pasado: 22 comensales en 4 servicios.
      expect((await summary(c, a, '2026-11-09', '2026-11-10', '2026-11-10')).occupancy).toBe(0.9167);
      // Periodo entero en el futuro: sin servicios abiertos, sin ocupación.
      expect((await summary(c, a, '2026-11-09', '2026-11-10', '2026-11-08')).occupancy).toBeNull();
    }));

  it('sin mesas activas o sin servicios, la ocupación no se puede calcular (null)', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await book(c, a, await wall(c, '2026-11-09 14:00'));
      expect(await summary(c, a, '2026-11-09', '2026-11-09')).toMatchObject({ open_services: 0, occupancy: null });
      await lunchAndDinner(c, a);
      expect((await summary(c, a, '2026-11-09', '2026-11-09', '2026-11-09', 0)).occupancy).toBeNull();
    }));

  it('periodo sin datos: ceros y, donde no hay base, null', () =>
    tx(async (c) => {
      const a = await statsRestaurant(c, 'rest-a');
      await lunchAndDinner(c, a);
      expect(await summary(c, a, '2026-11-09', '2026-11-15')).toEqual({
        reservations: 0,
        covers: 0,
        cancelled: 0,
        no_shows: 0,
        pending: 0,
        cancellation_rate: null,
        no_show_rate: null,
        avg_lead_minutes: null,
        outside: { reservations: 0, covers: 0 },
        open_services: 14,
        occupancy: 0,
      });
    }));
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:db tests/db/stats-reservations.test.ts`
Expected: FAIL (10 pruebas) con `function public.stats_reservations(uuid, date, date) does not exist` y `function public.stats_summary(…) does not exist`.

- [ ] **Step 3: Escribe las funciones**

Añade al final de `supabase/migrations/20261209000100_estadisticas.sql` (tras una línea en blanco):

````sql
-- Reservas por día de servicio ------------------------------------------------------------------------------------
-- Auxiliares de restaurant_stats (y de nadie más): las ejecuta su dueño desde ella.

/**
 * Servicios abiertos de cada día entre p_from y p_to (vacío si p_from > p_to): los del horario de su día de la semana,
 * salvo cierre (ninguno) u horario especial (los suyos), como day_services.
 */
create or replace function public.stats_open_services(p_restaurant_id uuid, p_from date, p_to date)
returns table (day date, name text, start_minute integer, end_minute integer)
language sql stable set search_path = '' as $$
  select g.day::date, d.name, d.start_minute, d.end_minute
    from generate_series(p_from, p_to, interval '1 day') g(day)
   cross join lateral public.day_services(p_restaurant_id, g.day::date) d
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
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:db tests/db/stats-reservations.test.ts tests/db/stats-menu-views.test.ts`
Expected: PASS, `Tests  17 passed (17)`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261209000100_estadisticas.sql tests/db/helpers.ts tests/db/stats-reservations.test.ts
git commit -m "Estadísticas (BD): reservas por día de servicio y cifras principales de un periodo"
```

---

### Task 3: Migración (parte C): `restaurant_stats`

**Files:**
- Modify: `supabase/migrations/20261209000100_estadisticas.sql` (al final)
- Create (prueba): `tests/db/stats-restaurant.test.ts`

**Interfaces:**
- Consumes: Tareas 1–2 (`menu_views`, `menu_views_since`, `stats_open_services`, `stats_reservations`, `stats_summary`); `public.tables` (`max_capacity`, `active`), `public.menus` (`names`, `active`, `position`); helpers `customersSetup`, `insertService`, `insertZone`, `insertTable`, `insertMenu`, `insertReservation`, `as`, `asServiceRole`, `expectDbError`.
- Produces: `public.restaurant_stats(p_restaurant_id uuid, p_from date, p_to date, p_now timestamptz default now()) → jsonb` (solo `authenticated`; `FORBIDDEN` si no es Administrador o Encargado de un restaurante no desactivado ni FByte; `INVALID_INPUT` si falta una fecha, `p_from > p_to` o son más de 366 días):

````json
{
  "timezone": "Europe/Madrid", "today": "AAAA-MM-DD", "from": "…", "to": "…",
  "previous_from": "…", "previous_to": "…", "capacity": 6,
  "totals": { …stats_summary del periodo… }, "previous": { …stats_summary del anterior… },
  "by_day": [{ "day", "reservations", "covers", "cancelled", "no_shows", "online", "phone", "walk_in", "menu_views" }],
  "by_weekday": [{ "weekday": 1, "reservations", "covers" }, … hasta 7],
  "by_service": [{ "name", "reservations", "covers", "open_services", "occupancy" }],
  "by_source": [{ "source": "online", "reservations", "covers" }, { "source": "phone", … }, { "source": "walk_in", … }],
  "menus": [{ "id", "name", "active", "views" }],
  "menu_views_since": "AAAA-MM-DD"
}
````

Lee antes: `supabase/migrations/20261202000100_clientes.sql` (`search_customers`: `with … select … into` en PL/pgSQL y `jsonb_agg … order by`).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `tests/db/stats-restaurant.test.ts`:

````ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asServiceRole,
  asSuperuser,
  customersSetup,
  expectDbError,
  insertMenu,
  insertReservation,
  insertService,
  insertTable,
  insertZone,
  pool,
  tx,
  type ReservationStatus,
  type TestUser,
} from './helpers';

afterAll(() => pool.end());

// Fechas fijas en el pasado con «ahora» inyectado (p_now): no caducan. 09/11/2026 es lunes (Madrid, UTC+1).
const NOW = '2026-11-20T12:00:00Z';
const STATS = 'select public.restaurant_stats($1, $2::date, $3::date, $4::timestamptz) as s';

type Day = { day: string; reservations: number; covers: number; cancelled: number; no_shows: number; online: number; phone: number; walk_in: number; menu_views: number };
type Stats = {
  timezone: string;
  today: string;
  from: string;
  to: string;
  previous_from: string;
  previous_to: string;
  capacity: number;
  totals: Record<string, unknown>;
  previous: Record<string, unknown>;
  by_day: Day[];
  by_weekday: { weekday: number; reservations: number; covers: number }[];
  by_service: { name: string; reservations: number; covers: number; open_services: number; occupancy: number | null }[];
  by_source: { source: string; reservations: number; covers: number }[];
  menus: { id: string; name: string; active: boolean; views: number }[];
  menu_views_since: string;
};

async function stats(c: pg.PoolClient, user: TestUser, restaurantId: string, from: string, to: string, now = NOW): Promise<Stats> {
  await as(c, user);
  const { rows } = await c.query(STATS, [restaurantId, from, to, now]);
  await asSuperuser(c);
  return rows[0].s as Stats;
}

async function wall(c: pg.PoolClient, local: string): Promise<string> {
  const { rows } = await c.query<{ at: Date }>("select ($1::timestamp at time zone 'Europe/Madrid') as at", [local]);
  return rows[0].at.toISOString();
}

async function book(
  c: pg.PoolClient,
  restaurantId: string,
  local: string,
  o: { status?: ReservationStatus; partySize?: number; source?: 'online' | 'phone' | 'walk_in' } = {},
): Promise<void> {
  await insertReservation(c, restaurantId, {
    startsAt: await wall(c, local),
    status: o.status ?? 'confirmed',
    partySize: o.partySize ?? 2,
    source: o.source ?? 'phone',
    customerId: o.source === 'walk_in' ? null : undefined,
  });
}

/** Restaurante A de customersSetup con comida (13:00–16:00) y cena (20:00–01:00) todos los días y 6 plazas. */
async function setup(c: pg.PoolClient) {
  const s = await customersSetup(c);
  for (let weekday = 1; weekday <= 7; weekday++) {
    await insertService(c, s.a, { weekday, name: 'Comida', start: 780, end: 960 });
    await insertService(c, s.a, { weekday, name: 'Cena', start: 1200, end: 1500 });
  }
  const zone = await insertZone(c, s.a);
  await insertTable(c, s.a, zone, { name: 'T1', min: 1, max: 4 });
  await insertTable(c, s.a, zone, { name: 'T2', min: 1, max: 2 });
  await insertTable(c, s.a, zone, { name: 'T3', min: 1, max: 8, active: false });
  return s;
}

describe('restaurant_stats: permisos', () => {
  it('la ejecuta authenticated (la función mira el rol); anon y service_role, no', () =>
    tx(async (c) => {
      const fn = 'public.restaurant_stats(uuid, date, date, timestamptz)';
      for (const [role, ok] of [
        ['authenticated', true],
        ['anon', false],
        ['service_role', false],
      ] as const) {
        expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, role).toBe(ok);
      }
    }));

  it('Administrador, Encargado y FByte sí; Sala, otro restaurante y anon, no', () =>
    tx(async (c) => {
      const { a, admin, manager, staff, otherAdmin, fbyte } = await setup(c);
      for (const user of [admin, manager, fbyte]) expect((await stats(c, user, a, '2026-11-09', '2026-11-15')).from, user.email).toBe('2026-11-09');
      for (const user of [staff, otherAdmin]) {
        await as(c, user);
        await expectDbError(c, STATS, [a, '2026-11-09', '2026-11-15', NOW], /FORBIDDEN/);
      }
      await as(c, null);
      await expectDbError(c, STATS, [a, '2026-11-09', '2026-11-15', NOW], /permission denied/);
      await asServiceRole(c);
      await expectDbError(c, STATS, [a, '2026-11-09', '2026-11-15', NOW], /permission denied/);
    }));

  it('restaurante desactivado: su equipo ya no puede; FByte, sí', () =>
    tx(async (c) => {
      const { a, admin, fbyte } = await setup(c);
      await c.query("update public.restaurants set status = 'disabled' where id = $1", [a]);
      await as(c, admin);
      await expectDbError(c, STATS, [a, '2026-11-09', '2026-11-15', NOW], /FORBIDDEN/);
      expect((await stats(c, fbyte, a, '2026-11-09', '2026-11-15')).to).toBe('2026-11-15');
    }));

  it('fechas: desde ≤ hasta y como mucho 366 días (hasta incluido); si no, INVALID_INPUT', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      expect((await stats(c, admin, a, '2026-01-01', '2026-12-31')).by_day).toHaveLength(365);
      expect((await stats(c, admin, a, '2024-01-01', '2024-12-31')).by_day).toHaveLength(366);
      expect((await stats(c, admin, a, '2026-11-09', '2026-11-09')).by_day).toHaveLength(1);
      await as(c, admin);
      await expectDbError(c, STATS, [a, '2026-11-10', '2026-11-09', NOW], /INVALID_INPUT/);
      await expectDbError(c, STATS, [a, '2025-01-01', '2026-01-02', NOW], /INVALID_INPUT/);
      await expectDbError(c, STATS, [a, null, '2026-11-09', NOW], /INVALID_INPUT/);
    }));
});

describe('restaurant_stats: datos', () => {
  it('periodo anterior de la misma duración, inmediatamente antes; la cena de la víspera que pasa de medianoche, en su día', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      await book(c, a, '2026-11-02 14:00', { partySize: 4 }); // anterior
      await book(c, a, '2026-11-09 00:30', { partySize: 3 }); // cena del 08/11: anterior
      await book(c, a, '2026-11-09 14:00', { partySize: 2 }); // actual
      await book(c, a, '2026-11-16 00:30', { partySize: 5 }); // cena del 15/11: actual
      await book(c, a, '2026-11-16 14:00', { partySize: 6 }); // fuera de los dos periodos
      const s = await stats(c, admin, a, '2026-11-09', '2026-11-15');
      expect(s).toMatchObject({
        timezone: 'Europe/Madrid',
        today: '2026-11-20',
        from: '2026-11-09',
        to: '2026-11-15',
        previous_from: '2026-11-02',
        previous_to: '2026-11-08',
        capacity: 6,
      });
      expect(s.totals).toMatchObject({ reservations: 2, covers: 7, open_services: 14 });
      expect(s.previous).toMatchObject({ reservations: 2, covers: 7, open_services: 14 });
      expect(s.totals.occupancy).toBe(0.0833);
    }));

  it('comensales por día (con canceladas, no-shows, origen y visitas a la carta), por día de la semana, por origen y periodo sin datos', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      const carta = await insertMenu(c, a, { name: 'Carta' });
      await book(c, a, '2026-11-09 14:00', { partySize: 2, source: 'online' });
      await book(c, a, '2026-11-09 21:00', { partySize: 3, source: 'walk_in', status: 'seated' });
      await book(c, a, '2026-11-09 21:00', { partySize: 9, status: 'cancelled_restaurant' });
      await book(c, a, '2026-11-10 21:00', { partySize: 4, status: 'no_show' });
      await book(c, a, '2026-11-10 21:00', { partySize: 5, status: 'completed' });
      await c.query("insert into public.menu_views (restaurant_id, menu_id, day, views) values ($1, $2, '2026-11-10', 7)", [a, carta]);
      const s = await stats(c, admin, a, '2026-11-09', '2026-11-11');
      expect(s.by_day).toEqual([
        { day: '2026-11-09', reservations: 2, covers: 5, cancelled: 1, no_shows: 0, online: 1, phone: 0, walk_in: 1, menu_views: 0 },
        { day: '2026-11-10', reservations: 1, covers: 5, cancelled: 0, no_shows: 1, online: 0, phone: 1, walk_in: 0, menu_views: 7 },
        { day: '2026-11-11', reservations: 0, covers: 0, cancelled: 0, no_shows: 0, online: 0, phone: 0, walk_in: 0, menu_views: 0 },
      ]);
      expect(s.by_weekday).toEqual([
        { weekday: 1, reservations: 2, covers: 5 },
        { weekday: 2, reservations: 1, covers: 5 },
        { weekday: 3, reservations: 0, covers: 0 },
        { weekday: 4, reservations: 0, covers: 0 },
        { weekday: 5, reservations: 0, covers: 0 },
        { weekday: 6, reservations: 0, covers: 0 },
        { weekday: 7, reservations: 0, covers: 0 },
      ]);
      expect(s.by_source).toEqual([
        { source: 'online', reservations: 1, covers: 2 },
        { source: 'phone', reservations: 1, covers: 5 },
        { source: 'walk_in', reservations: 1, covers: 3 },
      ]);
      const empty = await stats(c, admin, a, '2026-10-01', '2026-10-02');
      expect(empty.by_day.map((d) => d.covers)).toEqual([0, 0]);
      expect(empty.by_service.map((x) => [x.name, x.covers, x.open_services, x.occupancy])).toEqual([
        ['Comida', 0, 2, 0],
        ['Cena', 0, 2, 0],
      ]);
      expect(empty.totals).toMatchObject({ reservations: 0, covers: 0, cancellation_rate: null, no_show_rate: null, avg_lead_minutes: null });
    }));

  it('por servicio: reservas, comensales, servicios abiertos hasta hoy y ocupación (también por encima del 100 %)', () =>
    tx(async (c) => {
      const { a, admin } = await setup(c);
      await book(c, a, '2026-11-19 13:00', { partySize: 4 });
      await book(c, a, '2026-11-19 15:00', { partySize: 4 });
      await book(c, a, '2026-11-21 21:00', { partySize: 6 }); // mañana: cuenta como reserva, no en la ocupación
      await book(c, a, '2026-11-19 18:00', { partySize: 2 }); // fuera de horario
      const s = await stats(c, admin, a, '2026-11-19', '2026-11-21');
      expect(s.by_service).toEqual([
        { name: 'Comida', reservations: 2, covers: 8, open_services: 2, occupancy: 0.6667 },
        { name: 'Cena', reservations: 1, covers: 6, open_services: 2, occupancy: 0 },
      ]);
      expect(s.totals).toMatchObject({ reservations: 4, covers: 16, outside: { reservations: 1, covers: 2 } });
      const one = await stats(c, admin, a, '2026-11-19', '2026-11-19');
      expect(one.by_service[0]).toEqual({ name: 'Comida', reservations: 2, covers: 8, open_services: 1, occupancy: 1.3333 });
    }));

  it('visitas por carta en el periodo, de más a menos; las inactivas solo si tienen visitas; y desde cuándo se cuentan', () =>
    tx(async (c) => {
      const { a, b, admin } = await setup(c);
      const carta = await insertMenu(c, a, { name: 'Carta', position: 0 });
      const vinos = await insertMenu(c, a, { name: 'Vinos', position: 1 });
      const postres = await insertMenu(c, a, { name: 'Postres', position: 2 });
      const vieja = await insertMenu(c, a, { name: 'Vieja', active: false });
      await insertMenu(c, a, { name: 'Oculta', active: false });
      const ajena = await insertMenu(c, b, { name: 'Ajena' });
      const views = 'insert into public.menu_views (restaurant_id, menu_id, day, views) values ($1, $2, $3, $4)';
      await c.query(views, [a, carta, '2026-11-09', 3]);
      await c.query(views, [a, carta, '2026-11-10', 2]);
      await c.query(views, [a, vinos, '2026-11-10', 9]);
      await c.query(views, [a, vinos, '2026-11-01', 50]); // fuera del periodo
      await c.query(views, [a, vieja, '2026-11-09', 1]);
      await c.query(views, [b, ajena, '2026-11-09', 99]);
      const s = await stats(c, admin, a, '2026-11-09', '2026-11-15');
      expect(s.menus).toEqual([
        { id: vinos, name: 'Vinos', active: true, views: 9 },
        { id: carta, name: 'Carta', active: true, views: 5 },
        { id: vieja, name: 'Vieja', active: false, views: 1 },
        { id: postres, name: 'Postres', active: true, views: 0 },
      ]);
      expect(s.by_day.reduce((n, d) => n + d.menu_views, 0)).toBe(15);
      expect(s.menu_views_since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }));
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:db tests/db/stats-restaurant.test.ts`
Expected: FAIL (8 pruebas) con `function public.restaurant_stats(uuid, date, date, timestamp with time zone) does not exist`.

- [ ] **Step 3: Escribe la función**

Añade al final de `supabase/migrations/20261209000100_estadisticas.sql` (tras una línea en blanco):

````sql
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
    select d.day::date as day,
           count(c.id) filter (where c.effective) as reservations,
           coalesce(sum(c.party_size) filter (where c.effective), 0) as covers,
           count(c.id) filter (where c.status in ('cancelled_customer', 'cancelled_restaurant')) as cancelled,
           count(c.id) filter (where c.status = 'no_show') as no_shows,
           count(c.id) filter (where c.effective and c.source = 'online') as online,
           count(c.id) filter (where c.effective and c.source = 'phone') as phone,
           count(c.id) filter (where c.effective and c.source = 'walk_in') as walk_in
      from generate_series(p_from, p_to, interval '1 day') d(day)
      left join cur c on c.day = d.day::date
     group by d.day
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
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:db tests/db/stats-restaurant.test.ts`
Expected: PASS, `Tests  8 passed (8)`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261209000100_estadisticas.sql tests/db/stats-restaurant.test.ts
git commit -m "Estadísticas (BD): restaurant_stats con el periodo anterior, series y visitas por carta"
```

---

### Task 4: Migración (parte D): métricas globales para FByte (`platform_stats`)

**Files:**
- Modify: `supabase/migrations/20261209000100_estadisticas.sql` (al final)
- Create (prueba): `tests/db/stats-platform.test.ts`

**Interfaces:**
- Consumes: `public.reservations`, `public.restaurants`, `public.is_platform_admin()`; helpers `customersSetup`, `insertRestaurant`, `insertReservation`.
- Produces:
  - Índice `reservations_starts_at_idx on public.reservations (starts_at)`.
  - `public.platform_stats(p_now timestamptz default now()) → jsonb` (solo `authenticated`; `FORBIDDEN` si no es FByte): `{"month": "AAAA-MM-01", "restaurants": {"setup", "active", "disabled"}, "this_month", "last_month", "by_source": [{"source", "reservations"}] (online, phone, walk_in), "top": [{"id", "name", "reservations"}] (como mucho 5)}`.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `tests/db/stats-platform.test.ts`:

````ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { as, asSuperuser, customersSetup, expectDbError, insertReservation, insertRestaurant, pool, tx, type ReservationStatus, type TestUser } from './helpers';

afterAll(() => pool.end());

// «Ahora» inyectado (p_now): 20/11/2026. Este mes = noviembre de 2026 en Madrid; el pasado, octubre.
const NOW = '2026-11-20T12:00:00Z';
const PLATFORM = 'select public.platform_stats($1::timestamptz) as s';

type Platform = {
  month: string;
  restaurants: { setup: number; active: number; disabled: number };
  this_month: number;
  last_month: number;
  by_source: { source: string; reservations: number }[];
  top: { id: string; name: string; reservations: number }[];
};

async function platform(c: pg.PoolClient, user: TestUser, now = NOW): Promise<Platform> {
  await as(c, user);
  const { rows } = await c.query(PLATFORM, [now]);
  await asSuperuser(c);
  return rows[0].s as Platform;
}

async function book(
  c: pg.PoolClient,
  restaurantId: string,
  startsAt: string,
  o: { status?: ReservationStatus; source?: 'online' | 'phone' | 'walk_in'; times?: number } = {},
): Promise<void> {
  for (let i = 0; i < (o.times ?? 1); i++) {
    await insertReservation(c, restaurantId, {
      startsAt,
      status: o.status ?? 'confirmed',
      source: o.source ?? 'phone',
      customerId: o.source === 'walk_in' ? null : undefined,
    });
  }
}

describe('platform_stats', () => {
  it('la ejecuta authenticated (la función mira que sea FByte); anon y service_role, no', () =>
    tx(async (c) => {
      for (const [role, ok] of [
        ['authenticated', true],
        ['anon', false],
        ['service_role', false],
      ] as const) {
        expect((await c.query("select has_function_privilege($1, 'public.platform_stats(timestamptz)', 'execute') as ok", [role])).rows[0].ok, role).toBe(ok);
      }
    }));

  it('solo FByte: el equipo de un restaurante recibe FORBIDDEN y anon, permission denied', () =>
    tx(async (c) => {
      const { admin, manager, fbyte } = await customersSetup(c);
      expect((await platform(c, fbyte)).month).toBe('2026-11-01');
      for (const user of [admin, manager]) {
        await as(c, user);
        await expectDbError(c, PLATFORM, [NOW], /FORBIDDEN/);
      }
      await as(c, null);
      await expectDbError(c, PLATFORM, [NOW], /permission denied/);
    }));

  it('restaurantes por estado y reservas efectivas de este mes y del pasado, por la fecha en Madrid', () =>
    tx(async (c) => {
      const { a, b, fbyte } = await customersSetup(c);
      await insertRestaurant(c, { name: 'Rest S', slug: 'rest-s', status: 'setup' });
      await insertRestaurant(c, { name: 'Rest D', slug: 'rest-d', status: 'disabled' });
      await book(c, a, '2026-10-31T23:30:00Z'); // 01/11 00:30 en Madrid: este mes
      await book(c, a, '2026-10-31T22:30:00Z'); // 31/10 23:30 en Madrid: el pasado
      await book(c, a, '2026-11-30T22:30:00Z', { source: 'online' }); // 30/11 23:30: este mes (aunque sea futura)
      await book(c, b, '2026-11-30T23:30:00Z'); // 01/12: fuera
      await book(c, b, '2026-09-30T21:30:00Z'); // 30/09 23:30: fuera
      await book(c, b, '2026-11-10T12:00:00Z', { source: 'walk_in', status: 'completed' });
      await book(c, b, '2026-11-10T12:00:00Z', { status: 'cancelled_customer' });
      await book(c, b, '2026-11-10T12:00:00Z', { status: 'pending' });
      await book(c, b, '2026-11-10T12:00:00Z', { status: 'no_show' });
      const s = await platform(c, fbyte);
      expect(s.restaurants).toEqual({ setup: 1, active: 2, disabled: 1 });
      expect(s.this_month).toBe(3);
      expect(s.last_month).toBe(1);
      expect(s.by_source).toEqual([
        { source: 'online', reservations: 1 },
        { source: 'phone', reservations: 1 },
        { source: 'walk_in', reservations: 1 },
      ]);
    }));

  it('los 5 restaurantes con más reservas del mes (empate: por nombre); sin reservas, la lista vacía', () =>
    tx(async (c) => {
      const { fbyte } = await customersSetup(c);
      expect((await platform(c, fbyte)).top).toEqual([]);
      const ids: Record<string, string> = {};
      for (const [name, times] of [
        ['Zeta', 3],
        ['Alfa', 3],
        ['Beta', 5],
        ['Gamma', 1],
        ['Delta', 2],
        ['Épsilon', 1],
        ['Eta', 1],
      ] as const) {
        ids[name] = await insertRestaurant(c, { name, slug: `r-${name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}` });
        await book(c, ids[name], '2026-11-10T12:00:00Z', { times });
      }
      expect((await platform(c, fbyte)).top).toEqual([
        { id: ids.Beta, name: 'Beta', reservations: 5 },
        { id: ids.Alfa, name: 'Alfa', reservations: 3 },
        { id: ids.Zeta, name: 'Zeta', reservations: 3 },
        { id: ids.Delta, name: 'Delta', reservations: 2 },
        { id: ids.Eta, name: 'Eta', reservations: 1 },
      ]);
    }));
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:db tests/db/stats-platform.test.ts`
Expected: FAIL (4 pruebas) con `function public.platform_stats(timestamp with time zone) does not exist`.

- [ ] **Step 3: Escribe la función**

Añade al final de `supabase/migrations/20261209000100_estadisticas.sql` (tras una línea en blanco):

````sql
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
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:db`
Expected: PASS, `Tests  360 passed (360)` en 27 archivos.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261209000100_estadisticas.sql tests/db/stats-platform.test.ts
git commit -m "Estadísticas (BD): platform_stats para FByte e índice por fecha de las reservas"
```

---

### Task 5: Periodo de las estadísticas en la URL (módulo puro)

**Files:**
- Create: `src/lib/stats/period.ts`
- Test: `src/lib/stats/period.test.ts`

**Interfaces:**
- Consumes: `addDays(date, days)`, `dateParam(value, fallback)` de `src/lib/reservations/time.ts`; `daysBetween(a, b)`, `formatDateEs(iso)` de `src/lib/schedule.ts`.
- Produces:
  - `PERIOD_PRESETS = ['este-mes', 'mes-pasado', '7', '30', '90'] as const`, `type PeriodPreset`, `PERIOD_LABELS_ES: Record<PeriodPreset, string>`, `DEFAULT_PRESET = '30'`, `MAX_PERIOD_DAYS = 366`.
  - `type Period = { preset: PeriodPreset | null; from: string; to: string }` (fechas `AAAA-MM-DD`, las dos incluidas).
  - `presetRange(preset, today) → { from, to }`, `parsePeriod(sp: Record<string, string | string[] | undefined>, today: string) → Period`, `previousPeriod({ from, to }) → { from, to }`, `periodDays({ from, to }) → number`, `periodQuery(p) → Record<string, string>`, `presetHref(base, preset) → string`, `periodHref(base, p) → string`, `rangeText({ from, to }) → string` ('del 01/12/2026 al 09/12/2026' / 'el 09/12/2026'), `periodTitle(p) → string`.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/stats/period.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { parsePeriod, periodDays, periodHref, periodTitle, presetHref, presetRange, previousPeriod, rangeText } from './period';

const TODAY = '2026-12-09';

describe('periodo de las estadísticas', () => {
  it('atajos: este mes (del 1 a hoy), mes pasado (entero) y los últimos 7, 30 y 90 días (hoy incluido)', () => {
    expect(presetRange('este-mes', TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-09' });
    expect(presetRange('mes-pasado', TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('mes-pasado', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(presetRange('mes-pasado', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(presetRange('7', TODAY)).toEqual({ from: '2026-12-03', to: TODAY });
    expect(presetRange('30', TODAY)).toEqual({ from: '2026-11-10', to: TODAY });
    expect(presetRange('90', TODAY)).toEqual({ from: '2026-09-11', to: TODAY });
    expect(presetRange('este-mes', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
  });

  it('lee ?periodo= y, si son válidas, ?desde=&hasta= (que mandan sobre el atajo)', () => {
    expect(parsePeriod({ periodo: '7' }, TODAY)).toEqual({ preset: '7', from: '2026-12-03', to: TODAY });
    expect(parsePeriod({ periodo: 'mes-pasado' }, TODAY)).toEqual({ preset: 'mes-pasado', from: '2026-11-01', to: '2026-11-30' });
    expect(parsePeriod({ desde: '2026-01-01', hasta: '2026-03-31', periodo: '7' }, TODAY)).toEqual({
      preset: null,
      from: '2026-01-01',
      to: '2026-03-31',
    });
    expect(parsePeriod({ desde: '2026-12-09', hasta: '2026-12-09' }, TODAY)).toEqual({ preset: null, from: TODAY, to: TODAY });
  });

  it('un año como mucho: 366 días valen (2024 es bisiesto) y 367 no', () => {
    expect(parsePeriod({ desde: '2024-01-01', hasta: '2024-12-31' }, TODAY).preset).toBeNull();
    expect(parsePeriod({ desde: '2025-01-01', hasta: '2026-01-01' }, TODAY).preset).toBeNull();
    expect(parsePeriod({ desde: '2025-01-01', hasta: '2026-01-02' }, TODAY).preset).toBe('30');
  });

  it('lo que no se entiende vale «Últimos 30 días» (o el atajo, si lo hay)', () => {
    const fallback = { preset: '30', from: '2026-11-10', to: TODAY };
    for (const sp of [
      {},
      { periodo: '14' },
      { periodo: ['7', '30'] },
      { periodo: 'ESTE-MES' },
      { desde: '2026-02-30', hasta: '2026-03-01' },
      { desde: '2026-03-10', hasta: '2026-03-01' },
      { desde: '2026-03-01' },
      { desde: ['2026-03-01', '2026-03-02'], hasta: '2026-03-05' },
      { desde: '1999-12-31', hasta: '2000-01-01' },
      { desde: '2100-12-31', hasta: '2101-01-01' },
      { desde: '26-03-01', hasta: '26-03-05' },
    ]) {
      expect(parsePeriod(sp, TODAY), JSON.stringify(sp)).toEqual(fallback);
    }
    expect(parsePeriod({ desde: 'x', hasta: '2026-03-05', periodo: '90' }, TODAY).preset).toBe('90');
  });

  it('periodo anterior: misma duración, justo antes', () => {
    expect(previousPeriod({ from: '2026-12-03', to: '2026-12-09' })).toEqual({ from: '2026-11-26', to: '2026-12-02' });
    expect(previousPeriod({ from: '2026-12-01', to: '2026-12-09' })).toEqual({ from: '2026-11-22', to: '2026-11-30' });
    expect(previousPeriod({ from: '2026-11-01', to: '2026-11-30' })).toEqual({ from: '2026-10-02', to: '2026-10-31' });
    expect(previousPeriod({ from: TODAY, to: TODAY })).toEqual({ from: '2026-12-08', to: '2026-12-08' });
    expect(periodDays({ from: '2026-03-28', to: '2026-03-30' })).toBe(3);
  });

  it('URL y textos del periodo', () => {
    const base = '/panel/r1/estadisticas';
    expect(periodHref(base, { preset: '30', from: '2026-11-10', to: TODAY })).toBe(base);
    expect(periodHref(base, { preset: 'este-mes', from: '2026-12-01', to: TODAY })).toBe(`${base}?periodo=este-mes`);
    expect(periodHref(base, { preset: null, from: '2026-01-01', to: '2026-01-31' })).toBe(`${base}?desde=2026-01-01&hasta=2026-01-31`);
    expect(presetHref(base, '90')).toBe(`${base}?periodo=90`);
    expect(presetHref(base, '30')).toBe(base);
    expect(rangeText({ from: '2026-12-01', to: TODAY })).toBe('del 01/12/2026 al 09/12/2026');
    expect(rangeText({ from: TODAY, to: TODAY })).toBe('el 09/12/2026');
    expect(periodTitle({ preset: '7', from: '2026-12-03', to: TODAY })).toBe('Últimos 7 días');
    expect(periodTitle({ preset: null, from: '2026-01-01', to: '2026-01-31' })).toBe('Del 01/01/2026 al 31/01/2026');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/stats/period.test.ts`
Expected: FAIL con `Failed to resolve import "./period"`.

- [ ] **Step 3: Escribe el módulo**

Crea `src/lib/stats/period.ts`:

````ts
import { addDays, dateParam } from '@/lib/reservations/time';
import { daysBetween, formatDateEs } from '@/lib/schedule';

/** Atajos del periodo, como salen en la URL (?periodo=…). */
export const PERIOD_PRESETS = ['este-mes', 'mes-pasado', '7', '30', '90'] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export const PERIOD_LABELS_ES: Record<PeriodPreset, string> = {
  'este-mes': 'Este mes',
  'mes-pasado': 'Mes pasado',
  '7': 'Últimos 7 días',
  '30': 'Últimos 30 días',
  '90': 'Últimos 90 días',
};

export const DEFAULT_PRESET: PeriodPreset = '30';
/** Dos fechas a mano: como mucho un año (366 días, los dos incluidos), igual que restaurant_stats. */
export const MAX_PERIOD_DAYS = 366;
/** Años que se aceptan en las fechas a mano (lo demás no se entiende y vale el periodo por defecto). */
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/** Un periodo resuelto: atajo (o null si son fechas a mano) y fechas AAAA-MM-DD, las dos incluidas. */
export type Period = { preset: PeriodPreset | null; from: string; to: string };

type SearchParams = Record<string, string | string[] | undefined>;

function isPreset(value: unknown): value is PeriodPreset {
  return typeof value === 'string' && (PERIOD_PRESETS as readonly string[]).includes(value);
}

/** Una fecha a mano: real, AAAA-MM-DD y entre 2000 y 2100; si no, null. */
function manualDate(value: string | string[] | undefined): string | null {
  const date = dateParam(value, '');
  if (!date) return null;
  const year = Number(date.slice(0, 4));
  return year >= MIN_YEAR && year <= MAX_YEAR ? date : null;
}

/** Fechas de un atajo con «hoy» (AAAA-MM-DD, en la zona del restaurante). «Este mes» va del día 1 a hoy. */
export function presetRange(preset: PeriodPreset, today: string): { from: string; to: string } {
  const firstOfMonth = `${today.slice(0, 8)}01`;
  switch (preset) {
    case 'este-mes':
      return { from: firstOfMonth, to: today };
    case 'mes-pasado': {
      const to = addDays(firstOfMonth, -1);
      return { from: `${to.slice(0, 8)}01`, to };
    }
    default:
      return { from: addDays(today, -(Number(preset) - 1)), to: today };
  }
}

/**
 * ?periodo=este-mes|mes-pasado|7|30|90 o ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD → periodo. Las dos fechas mandan si son
 * válidas (reales, desde ≤ hasta y como mucho un año); si no, el atajo; lo que no se entiende (o llega repetido), «Últimos
 * 30 días».
 */
export function parsePeriod(sp: SearchParams, today: string): Period {
  const from = manualDate(sp.desde);
  const to = manualDate(sp.hasta);
  if (from && to && from <= to && daysBetween(from, to) + 1 <= MAX_PERIOD_DAYS) return { preset: null, from, to };
  const preset = isPreset(sp.periodo) ? sp.periodo : DEFAULT_PRESET;
  return { preset, ...presetRange(preset, today) };
}

/** El periodo anterior de la misma duración, justo antes (igual que restaurant_stats). */
export function previousPeriod(p: { from: string; to: string }): { from: string; to: string } {
  const days = daysBetween(p.from, p.to) + 1;
  return { from: addDays(p.from, -days), to: addDays(p.from, -1) };
}

/** Días del periodo, los dos extremos incluidos. */
export function periodDays(p: { from: string; to: string }): number {
  return daysBetween(p.from, p.to) + 1;
}

/** Parámetros de la URL de un periodo: el atajo o, si es a mano, las dos fechas. */
export function periodQuery(p: Period): Record<string, string> {
  return p.preset ? { periodo: p.preset } : { desde: p.from, hasta: p.to };
}

/** URL de un atajo (el de por defecto, sin parámetros). */
export function presetHref(base: string, preset: PeriodPreset): string {
  return preset === DEFAULT_PRESET ? base : `${base}?periodo=${preset}`;
}

/** URL de la página con ese periodo (el de por defecto, sin parámetros). */
export function periodHref(base: string, p: Period): string {
  if (p.preset) return presetHref(base, p.preset);
  return `${base}?${new URLSearchParams(periodQuery(p)).toString()}`;
}

/** 'del 01/12/2026 al 09/12/2026' (o 'el 09/12/2026' si es un solo día). */
export function rangeText(p: { from: string; to: string }): string {
  return p.from === p.to ? `el ${formatDateEs(p.from)}` : `del ${formatDateEs(p.from)} al ${formatDateEs(p.to)}`;
}

/** Título del periodo: el nombre del atajo o «Del 01/11/2026 al 15/11/2026». */
export function periodTitle(p: Period): string {
  if (p.preset) return PERIOD_LABELS_ES[p.preset];
  const text = rangeText(p);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/stats/period.test.ts`
Expected: PASS, `Tests  6 passed (6)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/stats/period.ts src/lib/stats/period.test.ts
git commit -m "Estadísticas: periodo en la URL (atajos y fechas a mano) y periodo anterior"
```

---

### Task 6: Formatos y variaciones (módulo puro)

**Files:**
- Create: `src/lib/stats/format.ts`
- Test: `src/lib/stats/format.test.ts`

**Interfaces:**
- Consumes: nada (solo `Intl`).
- Produces: `formatInt(n) → string` ('12.345'), `formatRatio(ratio | null) → string` ('81 %', '133 %', '—'; espacio duro U+00A0 antes de «%», como Intl), `formatLead(minutes | null) → string`, `type VariationKind = 'up' | 'down' | 'same' | 'new' | 'none'`, `type Variation = { kind; percent: number | null }`, `variation(current | null, previous | null) → Variation`, `variationText(v) → { arrow: string | null; text: string }`, `countText(n, one, many) → string`, `monthTitle(isoDate) → string` ('diciembre de 2026').

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/stats/format.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { countText, formatInt, formatLead, formatRatio, monthTitle, variation, variationText } from './format';

const NBSP = '\u00a0';

describe('formatos de las estadísticas', () => {
  it('números y porcentajes en castellano de España (la ocupación puede pasar del 100 %)', () => {
    expect(formatInt(12345)).toBe('12.345');
    expect(formatInt(0)).toBe('0');
    expect(formatRatio(0.8125)).toBe(`81${NBSP}%`);
    expect(formatRatio(1.3333)).toBe(`133${NBSP}%`);
    expect(formatRatio(0)).toBe(`0${NBSP}%`);
    expect(formatRatio(null)).toBe('—');
    expect(countText(1, 'reserva', 'reservas')).toBe('1 reserva');
    expect(countText(1500, 'reserva', 'reservas')).toBe('1500 reservas');
    expect(countText(15000, 'reserva', 'reservas')).toBe('15.000 reservas');
  });

  it('antelación: en horas por debajo de 2 días y en días desde ahí', () => {
    expect(formatLead(null)).toBe('—');
    expect(formatLead(0)).toBe('Menos de 1 h');
    expect(formatLead(59)).toBe('Menos de 1 h');
    expect(formatLead(60)).toBe('1 h');
    expect(formatLead(330)).toBe('6 h');
    expect(formatLead(2879)).toBe('48 h');
    expect(formatLead(2880)).toBe('2 días');
    expect(formatLead(10_000)).toBe('7 días');
  });

  it('variación: sube, baja, igual, nuevo (si antes era 0) y sin comparar (si falta un dato)', () => {
    expect(variation(46, 40)).toEqual({ kind: 'up', percent: 15 });
    expect(variation(30, 40)).toEqual({ kind: 'down', percent: 25 });
    expect(variation(1001, 1000)).toEqual({ kind: 'same', percent: 0 });
    expect(variation(5, 0)).toEqual({ kind: 'new', percent: null });
    expect(variation(0, 0)).toEqual({ kind: 'same', percent: 0 });
    expect(variation(0, 12)).toEqual({ kind: 'down', percent: 100 });
    expect(variation(null, 3)).toEqual({ kind: 'none', percent: null });
    expect(variation(0.5, null)).toEqual({ kind: 'none', percent: null });
    expect(variation(1.3333, 0.6667)).toEqual({ kind: 'up', percent: 100 });
  });

  it('texto de la variación: siempre con palabras (la flecha es solo un apoyo)', () => {
    expect(variationText({ kind: 'up', percent: 15 })).toEqual({ arrow: '▲', text: `Sube un 15${NBSP}%` });
    expect(variationText({ kind: 'down', percent: 25 })).toEqual({ arrow: '▼', text: `Baja un 25${NBSP}%` });
    expect(variationText({ kind: 'same', percent: 0 })).toEqual({ arrow: '=', text: 'Igual' });
    expect(variationText({ kind: 'new', percent: null })).toEqual({ arrow: '▲', text: 'Nuevo' });
    expect(variationText({ kind: 'none', percent: null })).toEqual({ arrow: null, text: 'Sin datos para comparar' });
    expect(variationText({ kind: 'up', percent: 1250 }).text).toBe(`Sube un 1250${NBSP}%`);
  });

  it('mes en castellano', () => {
    expect(monthTitle('2026-12-01')).toBe('diciembre de 2026');
    expect(monthTitle('2026-01-31')).toBe('enero de 2026');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/stats/format.test.ts`
Expected: FAIL con `Failed to resolve import "./format"`.

- [ ] **Step 3: Escribe el módulo**

Crea `src/lib/stats/format.ts`:

````ts
/** Formatos de las estadísticas en castellano de España (los espacios antes de «%» son duros, como los pone Intl). */

const integer = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const month = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const percent = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 });

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
/** Por debajo de 2 días, la antelación va en horas; desde ahí, en días. */
const LEAD_DAYS_FROM = 2 * MINUTES_PER_DAY;

/** 12345 → '12.345'. */
export function formatInt(n: number): string {
  return integer.format(n);
}

/** Proporción (0,8125) → '81 %'; puede pasar de 100 % (1,3333 → '133 %'). null → '—'. */
export function formatRatio(ratio: number | null): string {
  return ratio === null ? '—' : percent.format(ratio);
}

/** Antelación media en minutos → 'Menos de 1 h', '5 h' (menos de 2 días) o '3 días'. null → '—'. */
export function formatLead(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes < MINUTES_PER_HOUR) return 'Menos de 1 h';
  if (minutes < LEAD_DAYS_FROM) return `${formatInt(Math.round(minutes / MINUTES_PER_HOUR))} h`;
  return `${formatInt(Math.round(minutes / MINUTES_PER_DAY))} días`;
}

export type VariationKind = 'up' | 'down' | 'same' | 'new' | 'none';
export type Variation = { kind: VariationKind; percent: number | null };

/**
 * Variación respecto al periodo anterior, en % redondeado. Si el anterior es 0: «Nuevo» (o «Igual» si los dos son 0).
 * Si falta alguno de los dos (null: no hay base para calcularlo), no se compara.
 */
export function variation(current: number | null, previous: number | null): Variation {
  if (current === null || previous === null) return { kind: 'none', percent: null };
  if (previous === 0) return current === 0 ? { kind: 'same', percent: 0 } : { kind: 'new', percent: null };
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { kind: 'same', percent: 0 };
  return { kind: pct > 0 ? 'up' : 'down', percent: Math.abs(pct) };
}

/** Flecha (decorativa: el texto ya lo dice) y texto de una variación. */
export function variationText(v: Variation): { arrow: string | null; text: string } {
  switch (v.kind) {
    case 'up':
      return { arrow: '▲', text: `Sube un ${percent.format((v.percent ?? 0) / 100)}` };
    case 'down':
      return { arrow: '▼', text: `Baja un ${percent.format((v.percent ?? 0) / 100)}` };
    case 'same':
      return { arrow: '=', text: 'Igual' };
    case 'new':
      return { arrow: '▲', text: 'Nuevo' };
    default:
      return { arrow: null, text: 'Sin datos para comparar' };
  }
}

/** '1 reserva', '3 reservas' (con separador de miles). */
export function countText(n: number, one: string, many: string): string {
  return `${formatInt(n)} ${n === 1 ? one : many}`;
}

/** Mes de una fecha AAAA-MM-DD: '2026-12-01' → 'diciembre de 2026'. */
export function monthTitle(isoDate: string): string {
  return month.format(new Date(`${isoDate}T00:00:00Z`));
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/stats/format.test.ts`
Expected: PASS, `Tests  5 passed (5)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/stats/format.ts src/lib/stats/format.test.ts
git commit -m "Estadísticas: formatos en castellano y variación con palabras"
```

---

### Task 7: Filas de la BD y lecturas con la sesión del usuario

**Files:**
- Create: `src/lib/stats/rows.ts`, `src/lib/stats/fixtures.ts`, `src/lib/stats/data.ts`
- Test: `src/lib/stats/rows.test.ts`, `src/lib/stats/data.test.ts`

**Interfaces:**
- Consumes: Tareas 3–4 (forma del JSON de `restaurant_stats` y `platform_stats`); `RESERVATION_SOURCES`, `type ReservationSource` de `src/lib/reservations/codes.ts`; `createClient()` de `src/lib/supabase/server.ts`.
- Produces:
  - `type StatsSummary = { reservations; covers; cancelled; noShows; pending; cancellationRate: number | null; noShowRate: number | null; avgLeadMinutes: number | null; outside: { reservations; covers }; openServices; occupancy: number | null }`.
  - `type StatsDay = { day; reservations; covers; cancelled; noShows; online; phone; walkIn; menuViews }`, `type StatsService = { name; reservations; covers; openServices; occupancy: number | null }`, `type StatsMenu = { id; name; active; views }`.
  - `type RestaurantStats = { timeZone; today; from; to; previousFrom; previousTo; capacity; totals: StatsSummary; previous: StatsSummary; byDay: StatsDay[]; byWeekday: { weekday; reservations; covers }[]; byService: StatsService[]; bySource: { source: ReservationSource; reservations; covers }[]; menus: StatsMenu[]; menuViewsSince: string }` y `parseRestaurantStats(json) → RestaurantStats` (lanza si no encaja).
  - `type PlatformStats = { month; restaurants: { setup; active; disabled }; thisMonth; lastMonth; bySource: { source; reservations }[]; top: { id; name; reservations }[] }` y `parsePlatformStats(json) → PlatformStats`.
  - Fixtures (solo pruebas): `restaurantStatsJson()`, `sampleStats()` (del 07/12/2026 al 09/12/2026, ocupación 1,0556, 1 pendiente, 6 plazas), `platformStatsJson()`, `samplePlatformStats()`.
  - `getRestaurantStats(restaurantId, { from, to }) → Promise<RestaurantStats>` (rpc `restaurant_stats` con `p_restaurant_id`, `p_from`, `p_to`; lanza `restaurant_stats: <mensaje>`) y `getPlatformStats() → Promise<PlatformStats>` (rpc `platform_stats` sin parámetros).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/stats/fixtures.ts`:

````ts
import { parsePlatformStats, parseRestaurantStats, type PlatformStats, type RestaurantStats } from './rows';

/** JSON de restaurant_stats de ejemplo (del 07/12/2026, lunes, al 09/12/2026), como lo devuelve la BD. Solo pruebas. */
export function restaurantStatsJson() {
  return {
    timezone: 'Europe/Madrid',
    today: '2026-12-09',
    from: '2026-12-07',
    to: '2026-12-09',
    previous_from: '2026-12-04',
    previous_to: '2026-12-06',
    capacity: 6,
    totals: {
      reservations: 12,
      covers: 40,
      cancelled: 2,
      no_shows: 1,
      pending: 1,
      cancellation_rate: 0.1333,
      no_show_rate: 0.0769,
      avg_lead_minutes: 1500,
      outside: { reservations: 1, covers: 2 },
      open_services: 6,
      occupancy: 1.0556,
    },
    previous: {
      reservations: 10,
      covers: 40,
      cancelled: 0,
      no_shows: 0,
      pending: 0,
      cancellation_rate: 0,
      no_show_rate: 0,
      avg_lead_minutes: null,
      outside: { reservations: 0, covers: 0 },
      open_services: 6,
      occupancy: 0.5,
    },
    by_day: [
      { day: '2026-12-07', reservations: 4, covers: 12, cancelled: 1, no_shows: 0, online: 2, phone: 1, walk_in: 1, menu_views: 10 },
      { day: '2026-12-08', reservations: 3, covers: 10, cancelled: 0, no_shows: 1, online: 1, phone: 2, walk_in: 0, menu_views: 0 },
      { day: '2026-12-09', reservations: 5, covers: 18, cancelled: 1, no_shows: 0, online: 3, phone: 1, walk_in: 1, menu_views: 5 },
    ],
    by_weekday: [
      { weekday: 1, reservations: 4, covers: 12 },
      { weekday: 2, reservations: 3, covers: 10 },
      { weekday: 3, reservations: 5, covers: 18 },
      { weekday: 4, reservations: 0, covers: 0 },
      { weekday: 5, reservations: 0, covers: 0 },
      { weekday: 6, reservations: 0, covers: 0 },
      { weekday: 7, reservations: 0, covers: 0 },
    ],
    by_service: [
      { name: 'Comida', reservations: 5, covers: 16, open_services: 3, occupancy: 0.8889 },
      { name: 'Cena', reservations: 6, covers: 22, open_services: 3, occupancy: 1.2222 },
    ],
    by_source: [
      { source: 'online', reservations: 6, covers: 20 },
      { source: 'phone', reservations: 4, covers: 12 },
      { source: 'walk_in', reservations: 2, covers: 8 },
    ],
    menus: [
      { id: 'm1', name: 'Carta', active: true, views: 12 },
      { id: 'm2', name: 'Vinos', active: true, views: 3 },
      { id: 'm3', name: 'Postres', active: true, views: 0 },
    ],
    menu_views_since: '2026-12-01',
  };
}

/** Las mismas estadísticas ya leídas. */
export function sampleStats(): RestaurantStats {
  return parseRestaurantStats(restaurantStatsJson());
}

/** JSON de platform_stats de ejemplo (diciembre de 2026). Solo pruebas. */
export function platformStatsJson() {
  return {
    month: '2026-12-01',
    restaurants: { setup: 2, active: 5, disabled: 1 },
    this_month: 120,
    last_month: 100,
    by_source: [
      { source: 'online', reservations: 70 },
      { source: 'phone', reservations: 40 },
      { source: 'walk_in', reservations: 10 },
    ],
    top: [
      { id: 'r1', name: 'La Taberna', reservations: 50 },
      { id: 'r2', name: 'Casa Pepe', reservations: 30 },
    ],
  };
}

export function samplePlatformStats(): PlatformStats {
  return parsePlatformStats(platformStatsJson());
}
````

Crea `src/lib/stats/rows.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { platformStatsJson, restaurantStatsJson } from './fixtures';
import { parsePlatformStats, parseRestaurantStats } from './rows';

describe('filas de las estadísticas', () => {
  it('restaurant_stats → estadísticas con nombres de la app', () => {
    const s = parseRestaurantStats(restaurantStatsJson());
    expect(s).toMatchObject({ timeZone: 'Europe/Madrid', today: '2026-12-09', from: '2026-12-07', previousFrom: '2026-12-04', capacity: 6 });
    expect(s.totals).toEqual({
      reservations: 12,
      covers: 40,
      cancelled: 2,
      noShows: 1,
      pending: 1,
      cancellationRate: 0.1333,
      noShowRate: 0.0769,
      avgLeadMinutes: 1500,
      outside: { reservations: 1, covers: 2 },
      openServices: 6,
      occupancy: 1.0556,
    });
    expect(s.previous.avgLeadMinutes).toBeNull();
    expect(s.byDay[0]).toEqual({ day: '2026-12-07', reservations: 4, covers: 12, cancelled: 1, noShows: 0, online: 2, phone: 1, walkIn: 1, menuViews: 10 });
    expect(s.byService[1]).toEqual({ name: 'Cena', reservations: 6, covers: 22, openServices: 3, occupancy: 1.2222 });
    expect(s.bySource.map((x) => x.source)).toEqual(['online', 'phone', 'walk_in']);
    expect(s.menus[0]).toEqual({ id: 'm1', name: 'Carta', active: true, views: 12 });
    expect(s.menuViewsSince).toBe('2026-12-01');
  });

  it('lanza si falta algo o un dato no tiene la forma esperada', () => {
    const missing: Record<string, unknown> = restaurantStatsJson();
    delete missing.by_day;
    expect(() => parseRestaurantStats(missing)).toThrow();
    expect(() => parseRestaurantStats({ ...restaurantStatsJson(), today: '09/12/2026' })).toThrow();
    expect(() => parseRestaurantStats({ ...restaurantStatsJson(), by_source: [{ source: 'fax', reservations: 1, covers: 1 }] })).toThrow();
    expect(() => parseRestaurantStats(null)).toThrow();
  });

  it('platform_stats → métricas globales', () => {
    expect(parsePlatformStats(platformStatsJson())).toEqual({
      month: '2026-12-01',
      restaurants: { setup: 2, active: 5, disabled: 1 },
      thisMonth: 120,
      lastMonth: 100,
      bySource: [
        { source: 'online', reservations: 70 },
        { source: 'phone', reservations: 40 },
        { source: 'walk_in', reservations: 10 },
      ],
      top: [
        { id: 'r1', name: 'La Taberna', reservations: 50 },
        { id: 'r2', name: 'Casa Pepe', reservations: 30 },
      ],
    });
    expect(() => parsePlatformStats({ ...platformStatsJson(), this_month: -1 })).toThrow();
  });
});
````

Crea `src/lib/stats/data.test.ts`:

````ts
import { describe, expect, it, vi } from 'vitest';
import { platformStatsJson, restaurantStatsJson } from './fixtures';

vi.mock('server-only', () => ({}));
const rpc = vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async (fn) => ({ data: fn === 'platform_stats' ? platformStatsJson() : restaurantStatsJson(), error: null }),
);
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc })) }));

const { getPlatformStats, getRestaurantStats } = await import('./data');

describe('lectura de las estadísticas', () => {
  it('getRestaurantStats manda el restaurante y las fechas a restaurant_stats y lee la respuesta', async () => {
    const s = await getRestaurantStats('r1', { from: '2026-12-07', to: '2026-12-09' });
    expect(rpc).toHaveBeenCalledWith('restaurant_stats', { p_restaurant_id: 'r1', p_from: '2026-12-07', p_to: '2026-12-09' });
    expect(s.totals.reservations).toBe(12);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FORBIDDEN' } });
    await expect(getRestaurantStats('r1', { from: '2026-12-07', to: '2026-12-09' })).rejects.toThrow('restaurant_stats: FORBIDDEN');
  });

  it('getPlatformStats llama a platform_stats sin parámetros', async () => {
    const p = await getPlatformStats();
    expect(rpc).toHaveBeenLastCalledWith('platform_stats');
    expect(p.thisMonth).toBe(120);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FORBIDDEN' } });
    await expect(getPlatformStats()).rejects.toThrow('platform_stats: FORBIDDEN');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/stats/rows.test.ts src/lib/stats/data.test.ts`
Expected: FAIL con `Failed to resolve import "./rows"` (y `"./data"`).

- [ ] **Step 3: Escribe los módulos**

Crea `src/lib/stats/rows.ts`:

````ts
import { z } from 'zod';
import { RESERVATION_SOURCES, type ReservationSource } from '@/lib/reservations/codes';

const count = z.number().int().nonnegative();
const ratio = z.number().nonnegative().nullable();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const source = z.enum(RESERVATION_SOURCES);

// Estadísticas del restaurante (restaurant_stats) ------------------------------------------------------------------
export type StatsSummary = {
  reservations: number;
  covers: number;
  cancelled: number;
  noShows: number;
  pending: number;
  cancellationRate: number | null;
  noShowRate: number | null;
  avgLeadMinutes: number | null;
  outside: { reservations: number; covers: number };
  openServices: number;
  occupancy: number | null;
};

export type StatsDay = {
  day: string;
  reservations: number;
  covers: number;
  cancelled: number;
  noShows: number;
  online: number;
  phone: number;
  walkIn: number;
  menuViews: number;
};

export type StatsService = { name: string; reservations: number; covers: number; openServices: number; occupancy: number | null };
export type StatsMenu = { id: string; name: string; active: boolean; views: number };

export type RestaurantStats = {
  timeZone: string;
  today: string;
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  /** Plazas por servicio: la suma de las mesas activas. */
  capacity: number;
  totals: StatsSummary;
  previous: StatsSummary;
  byDay: StatsDay[];
  byWeekday: { weekday: number; reservations: number; covers: number }[];
  byService: StatsService[];
  bySource: { source: ReservationSource; reservations: number; covers: number }[];
  menus: StatsMenu[];
  menuViewsSince: string;
};

const summarySchema = z
  .object({
    reservations: count,
    covers: count,
    cancelled: count,
    no_shows: count,
    pending: count,
    cancellation_rate: ratio,
    no_show_rate: ratio,
    avg_lead_minutes: z.number().nonnegative().nullable(),
    outside: z.object({ reservations: count, covers: count }),
    open_services: count,
    occupancy: ratio,
  })
  .transform(
    (s): StatsSummary => ({
      reservations: s.reservations,
      covers: s.covers,
      cancelled: s.cancelled,
      noShows: s.no_shows,
      pending: s.pending,
      cancellationRate: s.cancellation_rate,
      noShowRate: s.no_show_rate,
      avgLeadMinutes: s.avg_lead_minutes,
      outside: s.outside,
      openServices: s.open_services,
      occupancy: s.occupancy,
    }),
  );

const statsSchema = z.object({
  timezone: z.string(),
  today: isoDate,
  from: isoDate,
  to: isoDate,
  previous_from: isoDate,
  previous_to: isoDate,
  capacity: count,
  totals: summarySchema,
  previous: summarySchema,
  by_day: z.array(
    z.object({
      day: isoDate,
      reservations: count,
      covers: count,
      cancelled: count,
      no_shows: count,
      online: count,
      phone: count,
      walk_in: count,
      menu_views: count,
    }),
  ),
  by_weekday: z.array(z.object({ weekday: z.number().int().min(1).max(7), reservations: count, covers: count })),
  by_service: z.array(z.object({ name: z.string(), reservations: count, covers: count, open_services: count, occupancy: ratio })),
  by_source: z.array(z.object({ source, reservations: count, covers: count })),
  menus: z.array(z.object({ id: z.string(), name: z.string(), active: z.boolean(), views: count })),
  menu_views_since: isoDate,
});

/** JSON de restaurant_stats → estadísticas. Lanza si no tiene la forma esperada. */
export function parseRestaurantStats(json: unknown): RestaurantStats {
  const d = statsSchema.parse(json);
  return {
    timeZone: d.timezone,
    today: d.today,
    from: d.from,
    to: d.to,
    previousFrom: d.previous_from,
    previousTo: d.previous_to,
    capacity: d.capacity,
    totals: d.totals,
    previous: d.previous,
    byDay: d.by_day.map((x) => ({
      day: x.day,
      reservations: x.reservations,
      covers: x.covers,
      cancelled: x.cancelled,
      noShows: x.no_shows,
      online: x.online,
      phone: x.phone,
      walkIn: x.walk_in,
      menuViews: x.menu_views,
    })),
    byWeekday: d.by_weekday,
    byService: d.by_service.map((x) => ({
      name: x.name,
      reservations: x.reservations,
      covers: x.covers,
      openServices: x.open_services,
      occupancy: x.occupancy,
    })),
    bySource: d.by_source,
    menus: d.menus,
    menuViewsSince: d.menu_views_since,
  };
}

// Métricas globales (platform_stats) -------------------------------------------------------------------------------
export type PlatformStats = {
  /** Primer día de este mes (Madrid). */
  month: string;
  restaurants: { setup: number; active: number; disabled: number };
  thisMonth: number;
  lastMonth: number;
  bySource: { source: ReservationSource; reservations: number }[];
  top: { id: string; name: string; reservations: number }[];
};

const platformSchema = z.object({
  month: isoDate,
  restaurants: z.object({ setup: count, active: count, disabled: count }),
  this_month: count,
  last_month: count,
  by_source: z.array(z.object({ source, reservations: count })),
  top: z.array(z.object({ id: z.string(), name: z.string(), reservations: count })),
});

/** JSON de platform_stats → métricas globales. Lanza si no tiene la forma esperada. */
export function parsePlatformStats(json: unknown): PlatformStats {
  const d = platformSchema.parse(json);
  return {
    month: d.month,
    restaurants: d.restaurants,
    thisMonth: d.this_month,
    lastMonth: d.last_month,
    bySource: d.by_source,
    top: d.top,
  };
}
````

Crea `src/lib/stats/data.ts`:

````ts
import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { parsePlatformStats, parseRestaurantStats, type PlatformStats, type RestaurantStats } from './rows';

/** Estadísticas del restaurante en ese periodo (restaurant_stats, con la sesión del usuario: la BD mira el rol). */
export async function getRestaurantStats(restaurantId: string, period: { from: string; to: string }): Promise<RestaurantStats> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('restaurant_stats', {
    p_restaurant_id: restaurantId,
    p_from: period.from,
    p_to: period.to,
  });
  if (error) throw new Error(`restaurant_stats: ${error.message}`);
  return parseRestaurantStats(data);
}

/** Métricas globales para la portada de /admin (platform_stats: solo FByte). */
export async function getPlatformStats(): Promise<PlatformStats> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('platform_stats');
  if (error) throw new Error(`platform_stats: ${error.message}`);
  return parsePlatformStats(data);
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/stats/rows.test.ts src/lib/stats/data.test.ts`
Expected: PASS, `Tests  5 passed (5)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/stats/rows.ts src/lib/stats/fixtures.ts src/lib/stats/data.ts src/lib/stats/rows.test.ts src/lib/stats/data.test.ts
git commit -m "Estadísticas: lectura de restaurant_stats y platform_stats validada con Zod"
```

---

### Task 8: CSV de estadísticas con el formato del CSV de clientes

**Files:**
- Modify: `src/lib/customers/csv.ts` (sale `excelCsv`; `customersCsv` lo usa y su salida no cambia)
- Create: `src/lib/stats/csv.ts`
- Test: `src/lib/stats/csv.test.ts` (y siguen pasando las de `src/lib/customers/csv.test.ts`)

**Interfaces:**
- Consumes: `csvField` y las constantes de `src/lib/customers/csv.ts` (BOM, `;`, `\r\n`); `formatDateEs` de `src/lib/schedule.ts`; `StatsDay` y `sampleStats()` de la Tarea 7.
- Produces: `excelCsv(header: readonly string[], rows: readonly (readonly string[])[]) → string` (en `src/lib/customers/csv.ts`); `STATS_CSV_HEADER`, `statsCsv(days: readonly StatsDay[]) → string`, `statsCsvFileName(slug, from, to) → 'estadisticas-<slug>-<desde>-<hasta>.csv'`.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/stats/csv.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { excelCsv } from '@/lib/customers/csv';
import { sampleStats } from './fixtures';
import { STATS_CSV_HEADER, statsCsv, statsCsvFileName } from './csv';

describe('CSV de estadísticas', () => {
  it('una fila por día con fecha dd/mm/aaaa, reservas, comensales, canceladas, no-shows, origen y visitas a la carta', () => {
    const csv = statsCsv(sampleStats().byDay);
    expect(new TextEncoder().encode(csv).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Fecha;Reservas;Comensales;Canceladas;No-shows;Online;Teléfono;Walk-in;Visitas a la carta',
      '07/12/2026;4;12;1;0;2;1;1;10',
      '08/12/2026;3;10;0;1;1;2;0;0',
      '09/12/2026;5;18;1;0;3;1;1;5',
      '',
    ]);
  });

  it('sin días, solo la cabecera (la de «No-shows» no se toma por fórmula: no empieza por «-»)', () => {
    expect(statsCsv([])).toBe(`﻿${STATS_CSV_HEADER.join(';')}\r\n`);
  });

  it('excelCsv (el del CSV de clientes) protege cada campo, también la cabecera', () => {
    expect(excelCsv(['=Total', 'Notas'], [['-3', 'Uno; dos']])).toBe(`\uFEFF'=Total;Notas\r\n'-3;"Uno; dos"\r\n`);
  });

  it('nombre del archivo con el slug y las dos fechas', () => {
    expect(statsCsvFileName('la-taberna', '2026-12-01', '2026-12-09')).toBe('estadisticas-la-taberna-2026-12-01-2026-12-09.csv');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/stats/csv.test.ts`
Expected: FAIL con `Failed to resolve import "./csv"` (y `excelCsv` no existe en `@/lib/customers/csv`).

- [ ] **Step 3: Escribe el código**

En `src/lib/customers/csv.ts`, sustituye:

````ts
/**
 * CSV para Excel en castellano: UTF-8 con BOM, separado por punto y coma, fechas dd/mm/aaaa en la zona del
 * restaurante y teléfonos como se ven en el panel (los extranjeros, con su prefijo, también protegidos).
 */
export function customersCsv(rows: readonly CsvCustomer[], timeZone: string): string {
  const lines = [CSV_HEADER.join(SEPARATOR)];
  for (const r of rows) {
    lines.push(
      [
        r.name,
        r.email ?? '',
        r.phone ? formatPhoneDisplay(r.phone) : '',
        r.marketingOptInMs === null ? '' : dateInZone(r.marketingOptInMs, timeZone),
        String(r.visitsCount),
        r.lastVisitMs === null ? '' : dateInZone(r.lastVisitMs, timeZone),
      ]
        .map(csvField)
        .join(SEPARATOR),
    );
  }
  return BOM + lines.join(LINE_END) + LINE_END;
}
````

por:

````ts
/**
 * CSV para Excel en castellano: UTF-8 con BOM, separado por punto y coma, líneas \r\n y cada campo protegido con
 * csvField (también la cabecera). Lo usan el CSV de clientes y el de estadísticas.
 */
export function excelCsv(header: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines = [header, ...rows].map((fields) => fields.map(csvField).join(SEPARATOR));
  return BOM + lines.join(LINE_END) + LINE_END;
}

/**
 * CSV de clientes para Excel en castellano: fechas dd/mm/aaaa en la zona del restaurante y teléfonos como se ven en
 * el panel (los extranjeros, con su prefijo, también protegidos).
 */
export function customersCsv(rows: readonly CsvCustomer[], timeZone: string): string {
  return excelCsv(
    CSV_HEADER,
    rows.map((r) => [
      r.name,
      r.email ?? '',
      r.phone ? formatPhoneDisplay(r.phone) : '',
      r.marketingOptInMs === null ? '' : dateInZone(r.marketingOptInMs, timeZone),
      String(r.visitsCount),
      r.lastVisitMs === null ? '' : dateInZone(r.lastVisitMs, timeZone),
    ]),
  );
}
````

Crea `src/lib/stats/csv.ts`:

````ts
import { excelCsv } from '@/lib/customers/csv';
import { formatDateEs } from '@/lib/schedule';
import type { StatsDay } from './rows';

export const STATS_CSV_HEADER = [
  'Fecha',
  'Reservas',
  'Comensales',
  'Canceladas',
  'No-shows',
  'Online',
  'Teléfono',
  'Walk-in',
  'Visitas a la carta',
] as const;

/**
 * Una fila por día del periodo, en el mismo formato que el CSV de clientes (UTF-8 con BOM, «;», fechas dd/mm/aaaa).
 * Reservas, comensales y el reparto por origen cuentan las reservas efectivas. Sin datos personales.
 */
export function statsCsv(days: readonly StatsDay[]): string {
  return excelCsv(
    STATS_CSV_HEADER,
    days.map((d) => [
      formatDateEs(d.day),
      String(d.reservations),
      String(d.covers),
      String(d.cancelled),
      String(d.noShows),
      String(d.online),
      String(d.phone),
      String(d.walkIn),
      String(d.menuViews),
    ]),
  );
}

/** estadisticas-<slug>-<desde>-<hasta>.csv (fechas AAAA-MM-DD: un nombre de archivo no admite «/»). */
export function statsCsvFileName(slug: string, from: string, to: string): string {
  return `estadisticas-${slug}-${from}-${to}.csv`;
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/stats/csv.test.ts src/lib/customers/csv.test.ts "src/app/panel/[restaurantId]/clientes/exportar/route.test.ts"`
Expected: PASS, `Tests  12 passed (12)` (4 nuevas; las 8 del CSV de clientes, igual que antes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers/csv.ts src/lib/stats/csv.ts src/lib/stats/csv.test.ts
git commit -m "Estadísticas: CSV por día con el mismo formato que el de clientes (excelCsv compartido)"
```

---

### Task 9: Gráfico de barras accesible en SVG

**Files:**
- Create: `src/lib/stats/chart.ts`, `src/components/stats/BarChart.tsx`
- Test: `src/lib/stats/chart.test.ts`, `src/components/stats/BarChart.test.tsx`

**Interfaces:**
- Consumes: `countText`, `formatInt` de la Tarea 6.
- Produces:
  - `type ChartDatum = { label: string; shortLabel: string; value: number }`, `type Bar = { x; y; width; height }`, `niceMax(max) → number`, `ticks(max) → number[]`, `barLayout(values, { width, height, gap? }, max?) → Bar[]`, `labelStep(count, maxLabels = 12) → number`, `chartSummary(title, data, { one, many }) → string`.
  - `<BarChart id title data unit labelHeader valueHeader />` (componente de servidor): `<section aria-labelledby>` con `<h3>`, `<svg role="img" aria-label="<título>: …">` y `<details>` «Ver datos» con la tabla en una región con foco.

Lee antes: `src/app/panel/[restaurantId]/clientes/page.tsx` (tabla en región con foco y `caption`).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/stats/chart.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { barLayout, chartSummary, labelStep, niceMax, ticks } from './chart';

describe('geometría de los gráficos', () => {
  it('tope del eje: 1, 2 o 5 × 10ⁿ, al menos 1', () => {
    expect([0, -3, 0.5, 1, 2, 3, 7, 10, 12, 18, 40, 101, 999].map(niceMax)).toEqual([1, 1, 1, 1, 2, 5, 10, 10, 20, 20, 50, 200, 1000]);
  });

  it('marcas: 0, la mitad si es entera y el tope', () => {
    expect(ticks(20)).toEqual([0, 10, 20]);
    expect(ticks(1)).toEqual([0, 1]);
    expect(ticks(5)).toEqual([0, 5]);
  });

  it('barras proporcionales al tope, cada una en su hueco con margen', () => {
    expect(barLayout([0, 5, 10], { width: 300, height: 100 })).toEqual([
      { x: 2, y: 100, width: 96, height: 0 },
      { x: 102, y: 50, width: 96, height: 50 },
      { x: 202, y: 0, width: 96, height: 100 },
    ]);
    expect(barLayout([3], { width: 100, height: 50 }, 6)).toEqual([{ x: 2, y: 25, width: 96, height: 25 }]);
    expect(barLayout([], { width: 100, height: 50 })).toEqual([]);
  });

  it('con muchas barras (un año) no hay margen y nada se sale del dibujo', () => {
    const bars = barLayout(Array.from({ length: 366 }, (_, i) => i % 7), { width: 600, height: 200 });
    expect(bars).toHaveLength(366);
    expect(bars[1].x - bars[0].x).toBeCloseTo(600 / 366, 1);
    expect(bars.every((b) => b.width > 0 && b.x + b.width <= 600.01 && b.y >= 0 && b.y + b.height <= 200.01)).toBe(true);
  });

  it('etiquetas del eje: como mucho 12', () => {
    expect(labelStep(7)).toBe(1);
    expect(labelStep(12)).toBe(1);
    expect(labelStep(30)).toBe(3);
    expect(labelStep(366)).toBe(31);
  });

  it('resumen para el nombre accesible: total y máximo, o «sin datos»', () => {
    const unit = { one: 'comensal', many: 'comensales' };
    expect(
      chartSummary('Comensales por día', [
        { label: '07/12/2026', value: 12 },
        { label: '08/12/2026', value: 18 },
        { label: '09/12/2026', value: 18 },
      ], unit),
    ).toBe('Comensales por día: 48 comensales en total; el máximo, 18 comensales (08/12/2026).');
    expect(chartSummary('Comensales por origen', [{ label: 'Online', value: 1 }], unit)).toBe(
      'Comensales por origen: 1 comensal en total; el máximo, 1 comensal (Online).',
    );
    expect(chartSummary('Comensales por día', [{ label: 'x', value: 0 }], unit)).toBe('Comensales por día: sin datos en este periodo.');
    expect(chartSummary('Comensales por día', [], unit)).toBe('Comensales por día: sin datos en este periodo.');
  });
});
````

Crea `src/components/stats/BarChart.test.tsx`:

````tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ChartDatum } from '@/lib/stats/chart';
import { BarChart } from './BarChart';

const unit = { one: 'comensal', many: 'comensales' };
const days: ChartDatum[] = [
  { label: 'Lunes 07/12/2026', shortLabel: '07/12', value: 12 },
  { label: 'Martes 08/12/2026', shortLabel: '08/12', value: 10 },
  { label: 'Miércoles 09/12/2026', shortLabel: '09/12', value: 18 },
];

const render = (data: ChartDatum[] = days) =>
  renderToStaticMarkup(<BarChart id="c-dia" title="Comensales por día" data={data} unit={unit} labelHeader="Día" valueHeader="Comensales" />);

describe('BarChart', () => {
  it('título visible y SVG con role="img" cuyo nombre empieza por el título y dice el total y el máximo', () => {
    const html = render();
    expect(html).toContain('<section aria-labelledby="c-dia-title"');
    expect(html).toContain('<h3 id="c-dia-title" class="font-extrabold">Comensales por día</h3>');
    expect(html).toContain(
      '<svg role="img" aria-label="Comensales por día: 40 comensales en total; el máximo, 18 comensales (Miércoles 09/12/2026)."',
    );
  });

  it('una barra navy por dato, la cifra encima y la etiqueta corta debajo', () => {
    const html = render();
    expect(html.match(/<rect [^>]*class="fill-navy"/g)).toHaveLength(3);
    expect(html).toContain('>07/12</text>');
    expect(html).toContain('>18</text>');
  });

  it('«Ver datos»: tabla con encabezados, en una región con foco y nombre; el resumen empieza por el texto visible', () => {
    const html = render();
    expect(html).toContain('Ver datos<span class="sr-only"> de comensales por día</span></summary>');
    expect(html).toMatch(/<div role="region" aria-label="Datos de comensales por día" tabindex="0" class="[^"]*focus-visible:outline-3/);
    expect(html).toContain('<caption class="sr-only">Comensales por día</caption>');
    expect(html).toContain('<th scope="col" class="px-3 py-2">Día</th>');
    expect(html).toContain('<th scope="row" class="px-3 py-1.5 font-normal">Martes 08/12/2026</th><td class="px-3 py-1.5 text-right">10</td>');
  });

  it('con muchas barras (un año) no escribe las cifras y deja como mucho 12 etiquetas', () => {
    const year = Array.from({ length: 366 }, (_, i) => ({ label: `Día ${i}`, shortLabel: `d${i}`, value: i % 5 }));
    const html = render(year);
    expect(html.match(/<rect /g)).toHaveLength(366);
    expect(html.match(/>d\d+<\/text>/g)!.length).toBeLessThanOrEqual(12);
    expect(html).not.toContain('font-bold">4</text>');
  });

  it('sin datos: barras a cero y el nombre lo dice', () => {
    const html = render(days.map((d) => ({ ...d, value: 0 })));
    expect(html).toContain('aria-label="Comensales por día: sin datos en este periodo."');
    expect(html).toContain('height="0"');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/stats/chart.test.ts src/components/stats/BarChart.test.tsx`
Expected: FAIL con `Failed to resolve import "./chart"` y `"./BarChart"`.

- [ ] **Step 3: Escribe el código**

Crea `src/lib/stats/chart.ts`:

````ts
import { countText } from './format';

/** Un dato de un gráfico: etiqueta entera (tabla y nombre accesible), etiqueta corta (eje) y valor. */
export type ChartDatum = { label: string; shortLabel: string; value: number };

/** Una barra en coordenadas del dibujo (origen arriba a la izquierda). */
export type Bar = { x: number; y: number; width: number; height: number };

/** El tope del eje: el primer 1, 2 o 5 × 10ⁿ que no es menor que el máximo (al menos 1). */
export function niceMax(max: number): number {
  if (!(max > 1)) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 5, 10]) if (step * power >= max) return step * power;
  return 10 * power;
}

/** Marcas del eje: 0, la mitad (si es un número entero) y el tope. */
export function ticks(max: number): number[] {
  return max % 2 === 0 ? [0, max / 2, max] : [0, max];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Barras verticales repartidas en el ancho: cada una en su hueco, con un margen (como mucho `gap`, y nada si el hueco
 * es estrecho) y una altura proporcional al tope. Coordenadas con 2 decimales como mucho.
 */
export function barLayout(values: readonly number[], box: { width: number; height: number; gap?: number }, max = niceMax(Math.max(0, ...values))): Bar[] {
  if (values.length === 0) return [];
  const slot = box.width / values.length;
  const gap = slot > 8 ? Math.min(box.gap ?? 4, slot * 0.3) : 0;
  return values.map((v, i) => {
    const height = (Math.max(0, v) / max) * box.height;
    return { x: round2(i * slot + gap / 2), y: round2(box.height - height), width: round2(slot - gap), height: round2(height) };
  });
}

/** Cada cuántas barras se escribe la etiqueta del eje para que no se pisen (como mucho `maxLabels`). */
export function labelStep(count: number, maxLabels = 12): number {
  return Math.max(1, Math.ceil(count / maxLabels));
}

/**
 * Lo que dice el gráfico, para su nombre accesible: «Comensales por día: 40 comensales en total; el máximo, 18
 * (09/12/2026).» Sin datos: «Comensales por día: sin datos en este periodo.»
 */
export function chartSummary(title: string, data: readonly { label: string; value: number }[], unit: { one: string; many: string }): string {
  const total = data.reduce((n, d) => n + d.value, 0);
  if (total === 0) return `${title}: sin datos en este periodo.`;
  const top = data.reduce((best, d) => (d.value > best.value ? d : best), data[0]);
  return `${title}: ${countText(total, unit.one, unit.many)} en total; el máximo, ${countText(top.value, unit.one, unit.many)} (${top.label}).`;
}
````

Crea `src/components/stats/BarChart.tsx`:

````tsx
import { barLayout, chartSummary, labelStep, niceMax, ticks, type ChartDatum } from '@/lib/stats/chart';
import { formatInt } from '@/lib/stats/format';

// Dibujo en unidades del viewBox (se escala al ancho de la tarjeta).
const WIDTH = 640;
const HEIGHT = 240;
const LEFT = 44;
const TOP = 16;
const BOTTOM = 28;
const PLOT_W = WIDTH - LEFT - 8;
const PLOT_H = HEIGHT - TOP - BOTTOM;
/** Con pocas barras, la cifra va encima de cada una. */
const MAX_VALUE_LABELS = 12;

const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

/**
 * Gráfico de barras en SVG propio: título visible, role="img" con un nombre accesible que empieza por el título y dice
 * el total y el máximo, y debajo «Ver datos» con la tabla (en una región desplazable con el teclado). Barras en navy de
 * FByte (11,8:1 sobre blanco); los textos, en ink y muted.
 */
export function BarChart({
  id,
  title,
  data,
  unit,
  labelHeader,
  valueHeader,
}: {
  id: string;
  title: string;
  data: readonly ChartDatum[];
  unit: { one: string; many: string };
  labelHeader: string;
  valueHeader: string;
}) {
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const bars = barLayout(
    data.map((d) => d.value),
    { width: PLOT_W, height: PLOT_H, gap: 12 },
    max,
  );
  const step = labelStep(data.length);
  const summary = chartSummary(title, data, unit);
  return (
    <section aria-labelledby={`${id}-title`} className="flex min-w-0 flex-col gap-3 rounded-[6px] border-2 border-ink/15 bg-white p-4">
      <h3 id={`${id}-title`} className="font-extrabold">
        {title}
      </h3>
      <svg role="img" aria-label={summary} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full">
        {ticks(max).map((t) => {
          const y = TOP + PLOT_H - (t / max) * PLOT_H;
          return (
            <g key={t}>
              <line x1={LEFT} x2={WIDTH - 8} y1={y} y2={y} className="stroke-ink/15" strokeWidth={1} />
              <text x={LEFT - 6} y={y + 4} textAnchor="end" fontSize={12} className="fill-muted">
                {formatInt(t)}
              </text>
            </g>
          );
        })}
        {bars.map((b, i) => (
          <rect key={data[i].label} x={LEFT + b.x} y={TOP + b.y} width={b.width} height={b.height} className="fill-navy" />
        ))}
        {data.length <= MAX_VALUE_LABELS &&
          bars.map((b, i) => (
            <text key={data[i].label} x={LEFT + b.x + b.width / 2} y={TOP + b.y - 4} textAnchor="middle" fontSize={12} className="fill-ink font-bold">
              {formatInt(data[i].value)}
            </text>
          ))}
        {bars.map((b, i) =>
          i % step === 0 ? (
            <text key={data[i].label} x={LEFT + b.x + b.width / 2} y={HEIGHT - 8} textAnchor="middle" fontSize={12} className="fill-ink">
              {data[i].shortLabel}
            </text>
          ) : null,
        )}
      </svg>
      <details className="text-sm">
        <summary className={`cursor-pointer rounded-[4px] font-bold text-navy ${focusRing}`}>
          Ver datos<span className="sr-only"> de {title.toLowerCase()}</span>
        </summary>
        <div role="region" aria-label={`Datos de ${title.toLowerCase()}`} tabIndex={0} className={`mt-2 max-h-80 overflow-auto rounded-[6px] border-2 border-ink/15 ${focusRing}`}>
          <table className="w-full text-left">
            <caption className="sr-only">{title}</caption>
            <thead className="border-b-2 border-ink/15 bg-paper">
              <tr>
                <th scope="col" className="px-3 py-2">
                  {labelHeader}
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  {valueHeader}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.label} className="border-b border-ink/10 last:border-0">
                  <th scope="row" className="px-3 py-1.5 font-normal">
                    {d.label}
                  </th>
                  <td className="px-3 py-1.5 text-right">{formatInt(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/stats/chart.test.ts src/components/stats/BarChart.test.tsx`
Expected: PASS, `Tests  11 passed (11)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/stats/chart.ts src/lib/stats/chart.test.ts src/components/stats/BarChart.tsx src/components/stats/BarChart.test.tsx
git commit -m "Estadísticas: gráfico de barras en SVG con role=img, nombre accesible y «Ver datos»"
```

---

### Task 10: Contador de visitas a la carta: cuerpo, límite por huella y `POST /api/menu-view`

**Files:**
- Create: `src/lib/public/menu-view-counter.ts`
- Modify: `src/lib/booking/rate-limit.ts`
- Create: `src/app/api/menu-view/route.ts`
- Test: `src/lib/public/menu-view-counter.test.ts`, `src/lib/booking/rate-limit.test.ts` (añadir), `src/app/api/menu-view/route.test.ts`

**Interfaces:**
- Consumes: Tarea 1 (`record_menu_view(p_slug, p_menu_id)`, solo `service_role`); `SLUG_PATTERN` de `src/lib/slug.ts`; de `src/lib/booking/rate-limit.ts`: `clientIpFrom(headers)`, `rateLimitSubject(ip)`, `hitAll` (privada) e `ipFingerprint` (de `./token`); `createAdminClient()` de `src/lib/supabase/admin.ts`; `hit_rate_limit(p_key, p_max_hits, p_window_seconds)` (4B).
- Produces:
  - `MENU_VIEW_ENDPOINT = '/api/menu-view'`, `MENU_VIEW_MAX_BYTES = 512`, `type MenuViewHit = { slug: string; menuId: string }`, `menuViewBody(slug, menuId) → string`, `parseMenuView(body: string) → MenuViewHit | null`, `sendMenuView(slug, menuId, fetchImpl = fetch) → Promise<void>` (nunca lanza).
  - `MENU_VIEW_LIMIT = { max: 30, windowSeconds: 3_600 }` y `withinMenuViewLimit(admin, slug, menuId, ip) → Promise<boolean>` en `rate-limit.ts`.
  - `POST /api/menu-view` → siempre `204` con `Cache-Control: no-store`.

Lee antes: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` y `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`; `src/lib/booking/rate-limit.ts` entero y `src/lib/actions/booking.ts` (cómo la reserva online saca la IP y llama al límite con `createAdminClient()`).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/public/menu-view-counter.test.ts`:

````ts
import { describe, expect, it, vi } from 'vitest';
import { MENU_VIEW_ENDPOINT, menuViewBody, parseMenuView, sendMenuView } from './menu-view-counter';

const MENU = '11111111-1111-4111-8111-111111111111';

describe('contador de visitas a la carta (navegador)', () => {
  it('el cuerpo solo lleva el restaurante y la carta, y se lee de vuelta', () => {
    expect(menuViewBody('la-taberna', MENU)).toBe(`{"slug":"la-taberna","menuId":"${MENU}"}`);
    expect(parseMenuView(menuViewBody('la-taberna', MENU))).toEqual({ slug: 'la-taberna', menuId: MENU });
  });

  it('cualquier otra cosa no vale: no JSON, campos de más o de menos, slug o id raros', () => {
    for (const body of [
      '',
      'hola',
      'null',
      '[]',
      JSON.stringify({ slug: 'la-taberna' }),
      JSON.stringify({ slug: 'la-taberna', menuId: MENU, email: 'ana@example.com' }),
      JSON.stringify({ slug: 'La Taberna', menuId: MENU }),
      JSON.stringify({ slug: 'la', menuId: MENU }),
      JSON.stringify({ slug: 'la-taberna', menuId: 'no-es-un-id' }),
      JSON.stringify({ slug: 'a'.repeat(61), menuId: MENU }),
    ]) {
      expect(parseMenuView(body), body).toBeNull();
    }
  });

  it('sendMenuView hace un POST sin cookies y con keepalive', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    await sendMenuView('la-taberna', MENU, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(MENU_VIEW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: menuViewBody('la-taberna', MENU),
      credentials: 'omit',
      keepalive: true,
      cache: 'no-store',
    });
  });

  it('sendMenuView no lanza nunca (sin red, la visita no se cuenta y ya está)', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(sendMenuView('la-taberna', MENU, fetchImpl)).resolves.toBeUndefined();
  });
});
````

En `src/lib/booking/rate-limit.test.ts`, sustituye:

````ts
const { clientIpFrom, rateLimitKeys, rateLimitSubject, withinRateLimit } = await import('./rate-limit');
````

por:

````ts
const { clientIpFrom, rateLimitKeys, rateLimitSubject, withinMenuViewLimit, withinRateLimit } = await import('./rate-limit');
````

Añade al final de `src/lib/booking/rate-limit.test.ts` (tras una línea en blanco):

````ts
describe('límite de visitas a la carta', () => {
  it('una clave por restaurante, carta y huella, 30 cada hora; la IP no llega a la BD', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const menu = '11111111-1111-4111-8111-111111111111';
    expect(await withinMenuViewLimit({ rpc } as unknown as SupabaseClient, 'la-taberna', menu, '203.0.113.7')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('hit_rate_limit', {
      p_key: expect.stringMatching(new RegExp(`^menuview:la-taberna:${menu}:[0-9a-f]{32}$`)),
      p_max_hits: 30,
      p_window_seconds: 3600,
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('203.0.113.7');
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await withinMenuViewLimit({ rpc } as unknown as SupabaseClient, 'la-taberna', menu, '203.0.113.7')).toBe(false);
  });
});
````

Crea `src/app/api/menu-view/route.test.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const MENU = '11111111-1111-4111-8111-111111111111';
const IP = '203.0.113.7';

const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>>(
  async () => ({ data: null, error: null }),
);
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => ({ rpc })) }));
const withinMenuViewLimit = vi.fn(async () => true);
vi.mock('@/lib/booking/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/booking/rate-limit')>()),
  withinMenuViewLimit,
}));

const { POST } = await import('./route');

const post = (body: string, headers: Record<string, string> = {}) =>
  POST(new Request('https://mesa.test/api/menu-view', { method: 'POST', body, headers: { 'x-forwarded-for': IP, ...headers } }));

beforeEach(() => {
  rpc.mockClear();
  withinMenuViewLimit.mockClear();
});

describe('POST /api/menu-view', () => {
  it('dentro del límite, cuenta la visita con record_menu_view y responde 204 sin caché', async () => {
    const res = await post(JSON.stringify({ slug: 'la-taberna', menuId: MENU }));
    expect(res.status).toBe(204);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toBe('');
    expect(withinMenuViewLimit).toHaveBeenCalledWith(expect.anything(), 'la-taberna', MENU, IP);
    expect(rpc).toHaveBeenCalledWith('record_menu_view', { p_slug: 'la-taberna', p_menu_id: MENU });
  });

  it('pasado el límite (30 por carta y huella cada hora), no cuenta, pero responde igual: 204', async () => {
    withinMenuViewLimit.mockResolvedValueOnce(false);
    const res = await post(JSON.stringify({ slug: 'la-taberna', menuId: MENU }));
    expect(res.status).toBe(204);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('un cuerpo que no vale (o demasiado grande) no toca la BD y responde 204', async () => {
    for (const body of ['', 'hola', JSON.stringify({ slug: 'la-taberna', menuId: 'x' }), JSON.stringify({ slug: 'la-taberna', menuId: MENU, pad: 'x'.repeat(600) })]) {
      expect((await post(body)).status, body.slice(0, 40)).toBe(204);
    }
    expect((await post('{}', { 'content-length': '100000' })).status).toBe(204);
    expect(withinMenuViewLimit).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('si la BD falla, 204 y un log sin la IP ni su huella', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { code: '57P01', message: `caída con ${IP}` } });
    expect((await post(JSON.stringify({ slug: 'la-taberna', menuId: MENU }))).status).toBe(204);
    withinMenuViewLimit.mockRejectedValueOnce(new Error('MANAGE_TOKEN_SECRET no está definida'));
    expect((await post(JSON.stringify({ slug: 'la-taberna', menuId: MENU }))).status).toBe(204);
    expect(log).toHaveBeenCalledWith('[carta.visitas] no se pudo contar', '57P01');
    expect(JSON.stringify(log.mock.calls)).not.toContain(IP);
    log.mockRestore();
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/public/menu-view-counter.test.ts src/lib/booking/rate-limit.test.ts src/app/api/menu-view/route.test.ts`
Expected: FAIL: `Failed to resolve import "./menu-view-counter"` y `"./route"`, y en `rate-limit.test.ts` `withinMenuViewLimit is not a function`.

- [ ] **Step 3: Escribe el código**

Crea `src/lib/public/menu-view-counter.ts`:

````ts
import { z } from 'zod';
import { SLUG_PATTERN } from '@/lib/slug';

/** Adónde manda el navegador cada visita a una carta. */
export const MENU_VIEW_ENDPOINT = '/api/menu-view';
/** Lo más largo que puede ser el cuerpo: {"slug": 60 caracteres, "menuId": un uuid} y algo de margen. */
export const MENU_VIEW_MAX_BYTES = 512;

const schema = z.strictObject({
  slug: z.string().min(3).max(60).regex(SLUG_PATTERN),
  menuId: z.uuid(),
});
export type MenuViewHit = z.infer<typeof schema>;

/** Cuerpo de la petición: solo el restaurante y la carta (nada del comensal). */
export function menuViewBody(slug: string, menuId: string): string {
  return JSON.stringify({ slug, menuId });
}

/** Cuerpo recibido → visita, o null si no es JSON o no tiene exactamente un slug y un id de carta válidos. */
export function parseMenuView(body: string): MenuViewHit | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * Cuenta una visita a la carta desde el navegador: POST sin cookies (credentials: 'omit'), que sigue aunque se cierre la
 * página (keepalive). Nunca lanza: si falla, esa visita no se cuenta y la carta sigue igual.
 */
export async function sendMenuView(slug: string, menuId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    await fetchImpl(MENU_VIEW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: menuViewBody(slug, menuId),
      credentials: 'omit',
      keepalive: true,
      cache: 'no-store',
    });
  } catch {
    // Sin red o bloqueado por el navegador: no pasa nada.
  }
}
````

En `src/lib/booking/rate-limit.ts`, sustituye:

````ts
/** Cambios de una misma reserva desde su enlace: 5 al día (cancelar no cuenta). */
export const CHANGE_LIMIT = { max: 5, windowSeconds: 86_400 } as const;
````

por:

````ts
/** Cambios de una misma reserva desde su enlace: 5 al día (cancelar no cuenta). */
export const CHANGE_LIMIT = { max: 5, windowSeconds: 86_400 } as const;

/** Visitas a la carta (Hito 5B): 30 por carta y huella de la IP cada hora. */
export const MENU_VIEW_LIMIT = { max: 30, windowSeconds: 3_600 } as const;
````

En `src/lib/booking/rate-limit.ts`, sustituye:

````ts
async function hitAll(
````

por:

````ts
/**
 * Suma una visita a esa carta desde esa IP (`menuview:<restaurante>:<carta>:<huella de la IP>`) y dice si sigue dentro
 * de las 30 por hora. Mismo criterio que `withinRateLimit` si la BD falla. La IP nunca llega a la BD.
 */
export async function withinMenuViewLimit(admin: SupabaseClient, slug: string, menuId: string, ip: string): Promise<boolean> {
  return hitAll(admin, 'menuview', [{ key: `menuview:${slug}:${menuId}:${ipFingerprint(rateLimitSubject(ip))}`, ...MENU_VIEW_LIMIT }]);
}

async function hitAll(
````

Crea `src/app/api/menu-view/route.ts`:

````ts
import { clientIpFrom, withinMenuViewLimit } from '@/lib/booking/rate-limit';
import { MENU_VIEW_MAX_BYTES, parseMenuView } from '@/lib/public/menu-view-counter';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Visita a una carta (la manda la página /[slug]/menu desde el navegador): {"slug", "menuId"} y nada más. Con el
 * límite de 30 por carta y huella de la IP cada hora, la suma con record_menu_view (clave de servicio). Responde
 * siempre 204, sin decir si contó: ni cookies, ni datos del comensal, ni la IP o su huella en los logs.
 */
export async function POST(request: Request) {
  try {
    const length = Number(request.headers.get('content-length') ?? '0');
    const body = length > MENU_VIEW_MAX_BYTES ? '' : await request.text();
    const view = body.length <= MENU_VIEW_MAX_BYTES ? parseMenuView(body) : null;
    if (view) {
      const admin = createAdminClient();
      if (await withinMenuViewLimit(admin, view.slug, view.menuId, clientIpFrom(request.headers))) {
        const { error } = await admin.rpc('record_menu_view', { p_slug: view.slug, p_menu_id: view.menuId });
        if (error) console.error('[carta.visitas] no se pudo contar', error.code ?? 'unknown');
      }
    }
  } catch (e) {
    console.error('[carta.visitas] no se pudo contar', e instanceof Error ? e.message : '(sin mensaje)');
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/public/menu-view-counter.test.ts src/lib/booking/rate-limit.test.ts src/app/api/menu-view/route.test.ts`
Expected: PASS, `Tests  14 passed (14)` (4 + 6 + 4).

- [ ] **Step 5: Commit**

```bash
git add src/lib/public/menu-view-counter.ts src/lib/public/menu-view-counter.test.ts src/lib/booking/rate-limit.ts src/lib/booking/rate-limit.test.ts src/app/api/menu-view/route.ts src/app/api/menu-view/route.test.ts
git commit -m "Carta: POST /api/menu-view cuenta visitas con límite por huella y responde siempre 204"
```

---

### Task 11: La carta pública cuenta la carta que se ve

**Files:**
- Create: `src/components/public/MenuViewCounter.tsx`
- Modify: `src/app/[slug]/menu/page.tsx`
- Test: `src/app/[slug]/menu/page.test.tsx`

**Interfaces:**
- Consumes: Tarea 10 (`sendMenuView`); en la página, `r.slug` (el actual, tras las redirecciones) y `selected` (la carta visible: la de `?carta=` o la primera).
- Produces: `<MenuViewCounter slug menuId />` (componente cliente, no pinta nada): `useEffect(() => { void sendMenuView(slug, menuId) }, [slug, menuId])`.

Lee antes: `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`; `src/app/[slug]/menu/page.tsx` entero (las pestañas son enlaces a `?carta=<id>`: al cambiar de pestaña cambia `selected.id` y el efecto vuelve a contar) y `src/lib/public/menu-view.ts` (`menusToShow` quita las cartas sin platos).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/app/[slug]/menu/page.test.tsx`:

````tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { SAMPLE_MENU_JSON } from '@/lib/public/menu-fixtures';
import { parsePublicMenu, type PublicMenuData } from '@/lib/public/menu-schema';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'accept-language': 'es' }) }));
let menu: PublicMenuData | null;
vi.mock('@/lib/public/data', () => ({
  getPublicRestaurant: vi.fn(async () => ({ kind: 'restaurant', restaurant: SAMPLE_RESTAURANT })),
  getPublicMenu: vi.fn(async () => menu),
  mediaUrl: (path: string) => `https://media.test/${path}`,
}));
vi.mock('@/lib/booking/data', () => ({ isBookingEnabled: vi.fn(async () => false) }));
// El contador real no pinta nada (y en el servidor no se ejecuta): en la prueba, una marca con lo que contaría.
vi.mock('@/components/public/MenuViewCounter', () => ({
  MenuViewCounter: ({ slug, menuId }: { slug: string; menuId: string }) => <i data-counter={`${slug}/${menuId}`} />,
}));

const { default: PublicMenuPage } = await import('./page');

const render = async (sp: Record<string, string> = {}) =>
  renderToStaticMarkup(await PublicMenuPage({ params: Promise.resolve({ slug: 'la-taberna' }), searchParams: Promise.resolve(sp) }));

// Dos cartas fijas (sin horario): la de ejemplo y una copia, «Vinos».
const carta = SAMPLE_MENU_JSON.menus[0];
const TWO_MENUS = { ...SAMPLE_MENU_JSON, menus: [carta, { ...carta, id: 'vinos-1', names: { es: 'Vinos' } }] };

beforeEach(() => {
  menu = parsePublicMenu(TWO_MENUS);
});

describe('carta pública: contador de visitas', () => {
  it('cuenta la carta que se ve: la primera sin ?carta y la de la pestaña elegida con ?carta=', async () => {
    expect(await render()).toContain('data-counter="la-taberna/carta-1"');
    const html = await render({ carta: 'vinos-1' });
    expect(html).toContain('data-counter="la-taberna/vinos-1"');
    expect(html.match(/data-counter=/g)).toHaveLength(1);
  });

  it('sin cartas que enseñar, no cuenta nada', async () => {
    menu = null;
    expect(await render()).not.toContain('data-counter');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit "src/app/[slug]/menu/page.test.tsx"`
Expected: FAIL: la primera prueba no encuentra `data-counter="la-taberna/carta-1"` (la página todavía no monta el contador).

- [ ] **Step 3: Escribe el código**

Crea `src/components/public/MenuViewCounter.tsx`:

````tsx
'use client';

import { useEffect } from 'react';
import { sendMenuView } from '@/lib/public/menu-view-counter';

/**
 * Cuenta una visita a la carta que se ve: al cargar la página en el navegador y cada vez que se cambia de carta (otra
 * pestaña). Cambiar de idioma con la misma carta no cuenta otra vez. No pinta nada, no usa cookies ni guarda nada en el
 * dispositivo.
 */
export function MenuViewCounter({ slug, menuId }: { slug: string; menuId: string }) {
  useEffect(() => {
    void sendMenuView(slug, menuId);
  }, [slug, menuId]);
  return null;
}
````

En `src/app/[slug]/menu/page.tsx`, sustituye:

````tsx
import { LanguageSwitcher } from '@/components/public/LanguageSwitcher';
````

por:

````tsx
import { LanguageSwitcher } from '@/components/public/LanguageSwitcher';
import { MenuViewCounter } from '@/components/public/MenuViewCounter';
````

En `src/app/[slug]/menu/page.tsx`, sustituye:

````tsx
        <h1 className="text-3xl font-extrabold tracking-tight">{m.menuTitle(r.name)}</h1>
````

por:

````tsx
        <h1 className="text-3xl font-extrabold tracking-tight">{m.menuTitle(r.name)}</h1>
        {/* Estadísticas: una visita a la carta que se ve (sin cookies; solo cuenta). */}
        {selected && <MenuViewCounter slug={r.slug} menuId={selected.id} />}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit "src/app/[slug]/menu/page.test.tsx"`
Expected: PASS, `Tests  2 passed (2)`.

- [ ] **Step 5: Commit**

```bash
git add src/components/public/MenuViewCounter.tsx "src/app/[slug]/menu/page.tsx" "src/app/[slug]/menu/page.test.tsx"
git commit -m "Carta: cuenta una visita a la carta visible al cargar y al cambiar de pestaña, sin cookies"
```

---

### Task 12: «Estadísticas» en el menú del panel y selector de periodo

**Files:**
- Modify: `src/lib/panel-nav.ts`, `src/lib/panel-nav.test.ts`
- Create: `src/components/stats/PeriodPicker.tsx`
- Test: `src/components/stats/PeriodPicker.test.tsx`

**Interfaces:**
- Consumes: `'stats.view'` de `src/lib/permissions.ts` (Administrador y Encargado); Tarea 5 (`PERIOD_PRESETS`, `PERIOD_LABELS_ES`, `presetHref`, `type Period`); `buttonClass` (`src/components/ui/Button.tsx`) e `inputClass` (`src/components/ui/Field.tsx`).
- Produces: entrada `{ path: '/estadisticas', label: 'Estadísticas', permission: 'stats.view' }` entre «Clientes» y «Local»; `<PeriodPicker base period />` (componente de servidor: atajos con `aria-current` y formulario GET `next/form` con «Desde» y «Hasta»).

Lee antes: `node_modules/next/dist/docs/01-app/03-api-reference/02-components/form.md` y `src/app/panel/[restaurantId]/clientes/page.tsx` (formulario de búsqueda con `key` y prueba con `next/form` simulado).

- [ ] **Step 1: Escribe las pruebas que fallan**

En `src/lib/panel-nav.test.ts`, sustituye:

````ts
it('el administrador ve Inicio, Reservas, Clientes, Local, Menú, Horario y Equipo', () => {
  expect(panelNav(id, 'admin')).toEqual([
    { href: `/panel/${id}`, label: 'Inicio' },
    { href: `/panel/${id}/reservas`, label: 'Reservas' },
    { href: `/panel/${id}/clientes`, label: 'Clientes' },
````

por:

````ts
it('el administrador ve Inicio, Reservas, Clientes, Estadísticas, Local, Menú, Horario y Equipo', () => {
  expect(panelNav(id, 'admin')).toEqual([
    { href: `/panel/${id}`, label: 'Inicio' },
    { href: `/panel/${id}/reservas`, label: 'Reservas' },
    { href: `/panel/${id}/clientes`, label: 'Clientes' },
    { href: `/panel/${id}/estadisticas`, label: 'Estadísticas' },
````

En `src/lib/panel-nav.test.ts`, sustituye:

````ts
it('el encargado ve Reservas, Clientes, Menú y Horario, pero no Local ni Equipo', () => {
  expect(panelNav(id, 'manager').map((i) => i.label)).toEqual(['Inicio', 'Reservas', 'Clientes', 'Menú', 'Horario']);
});

it('sala ve Inicio, Reservas, Clientes y Menú (para marcar agotados)', () => {
````

por:

````ts
it('el encargado ve Reservas, Clientes, Estadísticas, Menú y Horario, pero no Local ni Equipo', () => {
  expect(panelNav(id, 'manager').map((i) => i.label)).toEqual(['Inicio', 'Reservas', 'Clientes', 'Estadísticas', 'Menú', 'Horario']);
});

it('sala ve Inicio, Reservas, Clientes y Menú (para marcar agotados); no ve Estadísticas', () => {
````

Crea `src/components/stats/PeriodPicker.test.tsx`:

````tsx
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// next/form necesita el router de Next: en la prueba, un <form> normal.
vi.mock('next/form', () => ({ default: (props: ComponentProps<'form'>) => <form {...props} /> }));

const { PeriodPicker } = await import('./PeriodPicker');

const base = '/panel/r1/estadisticas';
/** El <a …>texto</a> de un enlace (sus atributos, en el orden que sea). */
const anchor = (html: string, label: string) => html.match(new RegExp(`<a [^>]*>${label}</a>`))?.[0] ?? '';

describe('PeriodPicker', () => {
  it('atajos como enlaces; el elegido, con aria-current', () => {
    const html = renderToStaticMarkup(<PeriodPicker base={base} period={{ preset: '7', from: '2026-12-03', to: '2026-12-09' }} />);
    expect(html).toContain('<nav aria-label="Periodo">');
    for (const [href, label] of [
      [`${base}?periodo=este-mes`, 'Este mes'],
      [`${base}?periodo=mes-pasado`, 'Mes pasado'],
      [`${base}?periodo=7`, 'Últimos 7 días'],
      [base, 'Últimos 30 días'],
      [`${base}?periodo=90`, 'Últimos 90 días'],
    ]) {
      expect(anchor(html, label), label).toContain(`href="${href}"`);
    }
    expect(anchor(html, 'Últimos 7 días')).toContain('aria-current="page"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it('dos fechas a mano en un formulario GET con etiquetas y las fechas del periodo que se ve', () => {
    const html = renderToStaticMarkup(<PeriodPicker base={base} period={{ preset: null, from: '2026-01-01', to: '2026-01-31' }} />);
    expect(html).toMatch(new RegExp(`<form aria-label="Elegir fechas"[^>]*action="${base}"`));
    expect(html).toContain('<label for="f-desde" class="text-sm font-bold">Desde</label>');
    expect(html).toMatch(/<input id="f-desde" type="date" required="" min="2000-01-01" max="2100-12-31"[^>]*name="desde" value="2026-01-01"\/>/);
    expect(html).toMatch(/<input id="f-hasta" type="date"[^>]*name="hasta" value="2026-01-31"\/>/);
    expect(html).toContain('>Ver estas fechas</button>');
    expect(html).not.toContain('aria-current');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/panel-nav.test.ts src/components/stats/PeriodPicker.test.tsx`
Expected: FAIL: las dos primeras de `panel-nav.test.ts` (falta «Estadísticas») y `Failed to resolve import "./PeriodPicker"`.

- [ ] **Step 3: Escribe el código**

En `src/lib/panel-nav.ts`, sustituye:

````ts
  { path: '/clientes', label: 'Clientes', permission: 'customers.view' },
````

por:

````ts
  { path: '/clientes', label: 'Clientes', permission: 'customers.view' },
  { path: '/estadisticas', label: 'Estadísticas', permission: 'stats.view' },
````

Crea `src/components/stats/PeriodPicker.tsx`:

````tsx
import Form from 'next/form';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { inputClass } from '@/components/ui/Field';
import { PERIOD_LABELS_ES, PERIOD_PRESETS, presetHref, type Period } from '@/lib/stats/period';

const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

/**
 * Periodo de las estadísticas: atajos (enlaces, el elegido con aria-current) y dos fechas a mano (formulario GET: la
 * URL lleva ?desde=&hasta=). Las fechas del formulario son siempre las del periodo que se ve.
 */
export function PeriodPicker({ base, period }: { base: string; period: Period }) {
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Periodo">
        <ul className="flex flex-wrap gap-2">
          {PERIOD_PRESETS.map((preset) => {
            const current = period.preset === preset;
            return (
              <li key={preset}>
                <Link
                  href={presetHref(base, preset)}
                  aria-current={current ? 'page' : undefined}
                  className={
                    `inline-block rounded-[6px] border-2 px-4 py-2 text-sm font-bold ${focusRing} ` +
                    (current ? 'border-ink bg-ink text-white' : 'border-ink/20 bg-white text-ink hover:bg-peach-soft')
                  }
                >
                  {PERIOD_LABELS_ES[preset]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {/* key: al cambiar de periodo (atajo o Atrás), el formulario vuelve a leer sus fechas. */}
      <Form key={`${period.from}/${period.to}`} action={base} aria-label="Elegir fechas" className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-desde" className="text-sm font-bold">
            Desde
          </label>
          <input id="f-desde" name="desde" type="date" required min="2000-01-01" max="2100-12-31" defaultValue={period.from} className={inputClass} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-hasta" className="text-sm font-bold">
            Hasta
          </label>
          <input id="f-hasta" name="hasta" type="date" required min="2000-01-01" max="2100-12-31" defaultValue={period.to} className={inputClass} />
        </div>
        <button type="submit" className={buttonClass('secondary')}>
          Ver estas fechas
        </button>
        <p className="basis-full text-sm text-muted">Como mucho, un año. Si las fechas no valen, ves los últimos 30 días.</p>
      </Form>
    </div>
  );
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/panel-nav.test.ts src/components/stats/PeriodPicker.test.tsx`
Expected: PASS, `Tests  5 passed (5)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/panel-nav.ts src/lib/panel-nav.test.ts src/components/stats/PeriodPicker.tsx src/components/stats/PeriodPicker.test.tsx
git commit -m "Panel: «Estadísticas» entre Clientes y Local, y selector de periodo"
```

---

### Task 13: Página «Estadísticas»: periodo, cifras principales con su variación, pendientes, notas y exportar

**Files:**
- Create: `src/components/stats/StatCard.tsx`
- Create: `src/app/panel/[restaurantId]/estadisticas/page.tsx`
- Test: `src/app/panel/[restaurantId]/estadisticas/page.test.tsx`

**Interfaces:**
- Consumes: `requirePanelAccess(restaurantId, 'stats.view') → PanelContext` (`readOnly`, `restaurant.status`); `getRestaurantFacts(restaurantId) → { timeZone }` (`src/lib/customers/data.ts`); `todayInTimeZone(tz)`; Tareas 5–7 y 12 (`parsePeriod`, `periodDays`, `periodTitle`, `rangeText`, `formatInt`, `formatRatio`, `formatLead`, `countText`, `variation`, `variationText`, `getRestaurantStats`, `sampleStats`, `PeriodPicker`); `Notice`, `buttonClass`.
- Produces:
  - `<StatCard label value change before detail? />`: un grupo `dt`/`dd` dentro de un `<dl>`; la variación con palabras y la flecha `aria-hidden`.
  - `/panel/[restaurantId]/estadisticas` (página de servidor) con: «Estadísticas», `?aviso=error-exportar`, `PeriodPicker`, título del periodo y con qué se compara, seis cifras (Reservas, Comensales, Ocupación media, Tasa de cancelación, Tasa de no-show, Antelación media), «Pendientes ahora», nota de la ocupación (plazas, solo hasta hoy, sin mesas, por encima del 100 %) y el formulario `POST` «Exportar a CSV» (con `desde` y `hasta` ocultos) si no es FByte en soporte ni un restaurante desactivado.

Lee antes: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md` (`params` y `searchParams` son promesas), `AGENTS.md`, `src/lib/auth/guards.ts` y `src/app/panel/[restaurantId]/clientes/page.tsx` con su prueba (simulaciones de `requirePanelAccess`, de los datos y de `next/form`).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/app/panel/[restaurantId]/estadisticas/page.test.tsx`:

````tsx
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import { sampleStats } from '@/lib/stats/fixtures';
import type { RestaurantStats } from '@/lib/stats/rows';

vi.mock('server-only', () => ({}));
vi.mock('next/form', () => ({ default: (props: ComponentProps<'form'>) => <form {...props} /> }));

const R = '11111111-1111-4111-8111-111111111111';
const NBSP = '\u00a0';
let ctx: PanelContext;
let stats: RestaurantStats;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));
const getRestaurantStats = vi.fn(async () => stats);
vi.mock('@/lib/stats/data', () => ({ getRestaurantStats }));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { default: StatsPage } = await import('./page');

const context = (role: PanelContext['role'], readOnly = false): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role,
  readOnly,
});

async function render(sp: Record<string, string> = {}) {
  return renderToStaticMarkup(await StatsPage({ params: Promise.resolve({ restaurantId: R }), searchParams: Promise.resolve(sp) }));
}

/** La tarjeta (<div>…</div>) de una cifra principal. */
const card = (html: string, label: string) => html.match(new RegExp(`<dt[^>]*>${label}</dt>.*?</div>`))?.[0] ?? '';

beforeEach(() => {
  ctx = context('admin');
  stats = sampleStats();
  getRestaurantStats.mockClear();
});

describe('estadísticas: cifras principales', () => {
  it('pide stats.view y lee el periodo de la URL (fechas a mano o, si no, «Últimos 30 días»)', async () => {
    await render({ desde: '2026-12-07', hasta: '2026-12-09' });
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'stats.view');
    expect(getRestaurantStats).toHaveBeenCalledWith(R, { preset: null, from: '2026-12-07', to: '2026-12-09' });
    await render({ periodo: 'nada' });
    expect(getRestaurantStats).toHaveBeenLastCalledWith(R, expect.objectContaining({ preset: '30' }));
  });

  it('título del periodo y con qué se compara', async () => {
    const html = await render({ desde: '2026-12-07', hasta: '2026-12-09' });
    expect(html).toContain('>Del 07/12/2026 al 09/12/2026</h2>');
    expect(html).toContain('Se compara con los 3 días anteriores, del 04/12/2026 al 06/12/2026.');
  });

  it('seis cifras con su valor y su variación en palabras (la flecha, oculta para el lector de pantalla)', async () => {
    const html = await render();
    expect(card(html, 'Reservas')).toContain('>12</dd>');
    expect(card(html, 'Reservas')).toContain(`<span aria-hidden="true">▲ </span><span class="font-bold">Sube un 20${NBSP}%</span><span class="text-muted"> · antes, 10</span>`);
    expect(card(html, 'Comensales')).toContain('>Igual</span>');
    expect(card(html, 'Ocupación media')).toContain(`>106${NBSP}%</dd>`);
    expect(card(html, 'Ocupación media')).toContain(`Sube un 111${NBSP}%`);
    expect(card(html, 'Tasa de cancelación')).toContain(`>13${NBSP}%</dd>`);
    expect(card(html, 'Tasa de cancelación')).toContain('>Nuevo</span>');
    expect(card(html, 'Tasa de cancelación')).toContain('>2 canceladas</dd>');
    expect(card(html, 'Tasa de no-show')).toContain(`>8${NBSP}%</dd>`);
    expect(card(html, 'Tasa de no-show')).toContain('>1 no-show</dd>');
    expect(card(html, 'Antelación media')).toContain('>25 h</dd>');
    expect(card(html, 'Antelación media')).toContain('>Sin datos para comparar</span><span class="text-muted"> · antes, —</span>');
    expect(html).toMatch(/<dl class="grid[^"]*">/);
  });

  it('pendientes ahora, aparte; y la nota de la ocupación (plazas, hasta hoy y por encima del 100 %)', async () => {
    const html = await render();
    expect(html).toContain('<span class="font-bold">Pendientes ahora:</span> 1 reserva de este periodo espera confirmación y no cuenta en las cifras.');
    expect(html).toContain(`href="/panel/${R}/reservas"`);
    expect(html).toContain('entre las plazas de tus mesas activas (6 plazas). Solo cuenta los servicios hasta hoy.');
    expect(html).toContain(`Pasa del 100${NBSP}%: alguna mesa se ha usado más de una vez en el mismo servicio.`);
    stats = { ...sampleStats(), capacity: 0, totals: { ...sampleStats().totals, pending: 0, occupancy: null }, byService: [] };
    const empty = await render();
    expect(empty).not.toContain('Pendientes ahora');
    expect(empty).toContain('Sin mesas activas no podemos calcular la ocupación.');
    expect(empty).not.toContain('Pasa del 100');
  });

  it('«Exportar a CSV» (POST con las fechas del periodo) para Administrador y Encargado; FByte en soporte, no', async () => {
    for (const role of ['admin', 'manager'] as const) {
      ctx = context(role);
      const html = await render({ desde: '2026-12-07', hasta: '2026-12-09' });
      expect(html, role).toContain(`action="/panel/${R}/estadisticas/exportar" method="post"`);
      expect(html, role).toContain('<input type="hidden" name="desde" value="2026-12-07"/><input type="hidden" name="hasta" value="2026-12-09"/>');
    }
    ctx = context('admin', true);
    const html = await render();
    expect(html).not.toContain('Exportar a CSV');
    expect(html).toContain('>Reservas</dt>');
  });

  it('el aviso si falló la exportación', async () => {
    expect(await render({ aviso: 'error-exportar' })).toContain('No hemos podido preparar el archivo.');
    expect(await render()).not.toContain('No hemos podido preparar el archivo.');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit "src/app/panel/[restaurantId]/estadisticas/page.test.tsx"`
Expected: FAIL con `Failed to resolve import "./page"`.

- [ ] **Step 3: Escribe el código**

Crea `src/components/stats/StatCard.tsx`:

````tsx
import { variationText, type Variation } from '@/lib/stats/format';

/**
 * Una cifra principal dentro de un <dl>: nombre, valor y su variación respecto al periodo anterior, siempre con
 * palabras («Sube un 12 %», «Nuevo»…); la flecha es decorativa. Sin colores de bueno o malo: solo texto.
 */
export function StatCard({ label, value, change, before, detail }: { label: string; value: string; change: Variation; before: string; detail?: string }) {
  const { arrow, text } = variationText(change);
  return (
    <div className="flex flex-col gap-1 rounded-[6px] border-2 border-ink bg-white p-4 shadow-hard">
      <dt className="text-sm font-bold text-muted">{label}</dt>
      <dd className="text-3xl font-black">{value}</dd>
      {detail && <dd className="text-sm text-muted">{detail}</dd>}
      <dd className="text-sm">
        {arrow && <span aria-hidden="true">{arrow} </span>}
        <span className="font-bold">{text}</span>
        <span className="text-muted"> · antes, {before}</span>
      </dd>
    </div>
  );
}
````

Crea `src/app/panel/[restaurantId]/estadisticas/page.tsx`:

````tsx
import type { Metadata } from 'next';
import Link from 'next/link';
import { PeriodPicker } from '@/components/stats/PeriodPicker';
import { StatCard } from '@/components/stats/StatCard';
import { buttonClass } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getRestaurantFacts } from '@/lib/customers/data';
import { todayInTimeZone } from '@/lib/schedule';
import { getRestaurantStats } from '@/lib/stats/data';
import { countText, formatInt, formatLead, formatRatio, variation } from '@/lib/stats/format';
import { parsePeriod, periodDays, periodTitle, rangeText } from '@/lib/stats/period';

export const metadata: Metadata = { title: 'Estadísticas' };

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ restaurantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { restaurantId } = await params;
  const sp = await searchParams;
  const ctx = await requirePanelAccess(restaurantId, 'stats.view');
  const facts = await getRestaurantFacts(restaurantId);
  const period = parsePeriod(sp, todayInTimeZone(facts.timeZone));
  const stats = await getRestaurantStats(restaurantId, period);
  const base = `/panel/${restaurantId}/estadisticas`;
  // FByte en soporte (y un restaurante desactivado) ve, pero no exporta.
  const canExport = !ctx.readOnly && ctx.restaurant.status !== 'disabled';
  const t = stats.totals;
  const prev = stats.previous;
  const overFull = (t.occupancy ?? 0) > 1 || stats.byService.some((s) => (s.occupancy ?? 0) > 1);

  const cards = [
    {
      label: 'Reservas',
      value: formatInt(t.reservations),
      change: variation(t.reservations, prev.reservations),
      before: formatInt(prev.reservations),
      detail: 'Confirmadas, en mesa y finalizadas',
    },
    { label: 'Comensales', value: formatInt(t.covers), change: variation(t.covers, prev.covers), before: formatInt(prev.covers) },
    {
      label: 'Ocupación media',
      value: formatRatio(t.occupancy),
      change: variation(t.occupancy, prev.occupancy),
      before: formatRatio(prev.occupancy),
    },
    {
      label: 'Tasa de cancelación',
      value: formatRatio(t.cancellationRate),
      change: variation(t.cancellationRate, prev.cancellationRate),
      before: formatRatio(prev.cancellationRate),
      detail: countText(t.cancelled, 'cancelada', 'canceladas'),
    },
    {
      label: 'Tasa de no-show',
      value: formatRatio(t.noShowRate),
      change: variation(t.noShowRate, prev.noShowRate),
      before: formatRatio(prev.noShowRate),
      detail: countText(t.noShows, 'no-show', 'no-shows'),
    },
    {
      label: 'Antelación media',
      value: formatLead(t.avgLeadMinutes),
      change: variation(t.avgLeadMinutes, prev.avgLeadMinutes),
      before: formatLead(prev.avgLeadMinutes),
      detail: 'Sin contar los walk-ins',
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Estadísticas</h1>
        <p className="text-muted">Cómo va tu restaurante: reservas, comensales, ocupación y visitas a la carta.</p>
      </header>
      {sp.aviso === 'error-exportar' && <Notice tone="error">No hemos podido preparar el archivo. Vuelve a intentarlo en un momento.</Notice>}

      <PeriodPicker base={base} period={period} />

      <section aria-labelledby="stats-summary" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="stats-summary" className="text-xl font-extrabold">
            {periodTitle(period)}
          </h2>
          <p className="text-sm text-muted">
            Días de servicio {rangeText(stats)}. Se compara con los {periodDays(stats)} días anteriores,{' '}
            {rangeText({ from: stats.previousFrom, to: stats.previousTo })}.
          </p>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <StatCard key={c.label} {...c} />
          ))}
        </dl>
        {t.pending > 0 && (
          <p className="text-sm">
            <span className="font-bold">Pendientes ahora:</span> {countText(t.pending, 'reserva', 'reservas')} de este periodo{' '}
            {t.pending === 1 ? 'espera' : 'esperan'} confirmación y no {t.pending === 1 ? 'cuenta' : 'cuentan'} en las cifras.{' '}
            <Link href={`/panel/${restaurantId}/reservas`} className={linkClass}>
              Ir a Reservas
            </Link>
          </p>
        )}
        <div className="flex flex-col gap-1 text-sm text-muted">
          {stats.capacity > 0 ? (
            <p>
              Ocupación: comensales de cada servicio entre las plazas de tus mesas activas ({countText(stats.capacity, 'plaza', 'plazas')}). Solo
              cuenta los servicios hasta hoy.
            </p>
          ) : (
            <p>Sin mesas activas no podemos calcular la ocupación.</p>
          )}
          {overFull && <p className="font-bold text-ink">Pasa del 100{'\u00a0'}%: alguna mesa se ha usado más de una vez en el mismo servicio.</p>}
        </div>
      </section>

      {canExport && (
        <form method="post" action={`${base}/exportar`} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="desde" value={stats.from} />
          <input type="hidden" name="hasta" value={stats.to} />
          <button type="submit" className={buttonClass('secondary')}>
            Exportar a CSV
          </button>
          <p className="text-sm text-muted">Una fila por día: reservas, comensales, cancelaciones, no-shows, origen y visitas a la carta.</p>
        </form>
      )}
    </div>
  );
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit "src/app/panel/[restaurantId]/estadisticas/page.test.tsx"`
Expected: PASS, `Tests  6 passed (6)`.

Run: `pnpm lint && pnpm typecheck`
Expected: sin errores ni avisos.

- [ ] **Step 5: Commit**

```bash
git add src/components/stats/StatCard.tsx "src/app/panel/[restaurantId]/estadisticas/page.tsx" "src/app/panel/[restaurantId]/estadisticas/page.test.tsx"
git commit -m "Estadísticas: página con periodo, cifras principales, variación, pendientes y exportar"
```

---

### Task 14: Página «Estadísticas»: gráficos de comensales, ocupación por servicio y visitas a la carta

**Files:**
- Create: `src/lib/stats/series.ts`, `src/components/stats/ServiceTable.tsx`, `src/components/stats/MenuViews.tsx`
- Modify: `src/app/panel/[restaurantId]/estadisticas/page.tsx`
- Test: `src/lib/stats/series.test.ts`, `src/app/panel/[restaurantId]/estadisticas/page.test.tsx` (añadir)

**Interfaces:**
- Consumes: Tareas 6, 7, 9 y 13 (`BarChart`, `type ChartDatum`, `RestaurantStats`, `StatsService`, `StatsSummary`, `StatsMenu`, `formatInt`, `formatRatio`, `countText`); `SOURCE_LABELS_ES` (`src/lib/reservations/codes.ts`); `formatDayEs` (`src/lib/reservations/time.ts`); `WEEKDAY_LABELS_ES`, `isWeekday`, `formatDateEs` (`src/lib/schedule.ts`).
- Produces:
  - `coversByDay(byDay) → ChartDatum[]` («Lunes 07/12/2026» / «07/12»), `coversByWeekday(byWeekday)` («Lunes» / «Lun»), `coversByService(byService, outside)` (con «Fuera de horario» al final si hubo comensales fuera), `coversBySource(bySource)` («Online», «Teléfono», «Walk-in»).
  - `<ServiceTable services outside />`: tabla «Ocupación por servicio» en una región con foco (o «No hay servicios en este periodo. Revisa tu horario.»).
  - `<MenuViews menus since />`: sección «Visitas a la carta» con «Se cuentan desde el DD/MM/AAAA.» y la lista de más a menos (o «Todavía no tienes cartas.»).
  - En la página: sección «Comensales» con los cuatro gráficos (o «No hay comensales en este periodo.»), «Ocupación por servicio» y «Visitas a la carta», antes de «Exportar a CSV».

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/stats/series.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { sampleStats } from './fixtures';
import { coversByDay, coversByService, coversBySource, coversByWeekday } from './series';

describe('series de los gráficos', () => {
  it('por día: el día de la semana y la fecha, con dd/mm en el eje', () => {
    expect(coversByDay(sampleStats().byDay)).toEqual([
      { label: 'Lunes 07/12/2026', shortLabel: '07/12', value: 12 },
      { label: 'Martes 08/12/2026', shortLabel: '08/12', value: 10 },
      { label: 'Miércoles 09/12/2026', shortLabel: '09/12', value: 18 },
    ]);
  });

  it('por día de la semana: de lunes a domingo', () => {
    const rows = coversByWeekday(sampleStats().byWeekday);
    expect(rows.map((r) => r.shortLabel)).toEqual(['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']);
    expect(rows[2]).toEqual({ label: 'Miércoles', shortLabel: 'Mié', value: 18 });
  });

  it('por servicio: «Fuera de horario» al final solo si hubo comensales fuera; los nombres largos, cortados en el eje', () => {
    const s = sampleStats();
    expect(coversByService(s.byService, s.totals.outside)).toEqual([
      { label: 'Comida', shortLabel: 'Comida', value: 16 },
      { label: 'Cena', shortLabel: 'Cena', value: 22 },
      { label: 'Fuera de horario', shortLabel: 'Fuera de hor.', value: 2 },
    ]);
    expect(coversByService([{ name: 'Cena de Nochebuena', reservations: 1, covers: 4, openServices: 1, occupancy: 0.5 }], { reservations: 0, covers: 0 })).toEqual([
      { label: 'Cena de Nochebuena', shortLabel: 'Cena de Noc…', value: 4 },
    ]);
  });

  it('por origen: Online, Teléfono y Walk-in', () => {
    expect(coversBySource(sampleStats().bySource)).toEqual([
      { label: 'Online', shortLabel: 'Online', value: 20 },
      { label: 'Teléfono', shortLabel: 'Teléfono', value: 12 },
      { label: 'Walk-in', shortLabel: 'Walk-in', value: 8 },
    ]);
  });
});
````

Añade al final de `src/app/panel/[restaurantId]/estadisticas/page.test.tsx` (tras una línea en blanco):

````tsx
describe('estadísticas: gráficos, servicios y carta', () => {
  it('cuatro gráficos de comensales (por día, día de la semana, servicio y origen), cada uno con role="img" y «Ver datos»', async () => {
    const html = await render();
    for (const title of ['Comensales por día', 'Comensales por día de la semana', 'Comensales por servicio', 'Comensales por origen']) {
      expect(html, title).toContain(`>${title}</h3>`);
      expect(html, title).toContain(`<svg role="img" aria-label="${title}: `);
    }
    expect(html.match(/>Ver datos<span class="sr-only">/g)).toHaveLength(4);
    expect(html).toContain('aria-label="Comensales por servicio: 40 comensales en total; el máximo, 22 comensales (Cena)."');
    expect(html).toContain('>Fuera de horario</th>');
  });

  it('sin comensales, en lugar de los gráficos lo dice', async () => {
    const s = sampleStats();
    stats = { ...s, totals: { ...s.totals, covers: 0 } };
    const html = await render();
    expect(html).toContain('No hay comensales en este periodo.');
    expect(html).not.toContain('<svg');
  });

  it('ocupación por servicio en una tabla con encabezados, en una región con foco', async () => {
    const html = await render();
    expect(html).toMatch(/<div role="region" aria-label="Ocupación por servicio" tabindex="0" class="[^"]*focus-visible:outline-3/);
    for (const header of ['Servicio', 'Reservas', 'Comensales', 'Servicios abiertos', 'Ocupación']) expect(html).toContain(`>${header}</th>`);
    expect(html).toMatch(new RegExp(`>Cena</th><td class="px-3 py-2 text-right">6</td><td class="px-3 py-2 text-right">22</td><td class="px-3 py-2 text-right">3</td><td class="px-3 py-2 text-right font-bold">122${NBSP}%</td>`));
    expect(html).toContain('>Fuera de horario</th><td class="px-3 py-2 text-right">1</td><td class="px-3 py-2 text-right">2</td><td class="px-3 py-2 text-right">—</td>');
  });

  it('visitas por carta, de más a menos, con desde cuándo se cuentan', async () => {
    const html = await render();
    expect(html).toContain('>Visitas a la carta</h2>');
    expect(html).toContain('Se cuentan desde el 01/12/2026.');
    const list = html.slice(html.indexOf('<ol'), html.indexOf('</ol>'));
    expect(list.indexOf('Carta')).toBeLessThan(list.indexOf('Vinos'));
    expect(list).toContain('>12 visitas</span>');
    expect(list).toContain('>0 visitas</span>');
    stats = { ...sampleStats(), menus: [{ id: 'm9', name: 'Vieja', active: false, views: 1 }] };
    expect(await render()).toContain('Vieja<span class="font-normal text-muted"> (desactivada)</span></span><span>1 visita</span>');
    stats = { ...sampleStats(), menus: [] };
    expect(await render()).toContain('Todavía no tienes cartas.');
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/stats/series.test.ts "src/app/panel/[restaurantId]/estadisticas/page.test.tsx"`
Expected: FAIL: `Failed to resolve import "./series"` y las 4 pruebas nuevas de la página (no hay gráficos, tabla ni visitas).

- [ ] **Step 3: Escribe el código**

Crea `src/lib/stats/series.ts`:

````ts
import { SOURCE_LABELS_ES } from '@/lib/reservations/codes';
import { formatDayEs } from '@/lib/reservations/time';
import { isWeekday, WEEKDAY_LABELS_ES } from '@/lib/schedule';
import type { ChartDatum } from './chart';
import type { RestaurantStats, StatsSummary } from './rows';

/** Como mucho, estos caracteres en la etiqueta corta del eje (la entera sale en la tabla). */
const SHORT_LABEL_MAX = 12;

function shorten(text: string): string {
  const chars = [...text];
  return chars.length <= SHORT_LABEL_MAX ? text : `${chars.slice(0, SHORT_LABEL_MAX - 1).join('')}…`;
}

/** Comensales por día: «Lunes 07/12/2026» (eje: «07/12»). */
export function coversByDay(days: RestaurantStats['byDay']): ChartDatum[] {
  return days.map((d) => ({ label: formatDayEs(d.day), shortLabel: `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}`, value: d.covers }));
}

/** Comensales por día de la semana, de lunes a domingo (eje: «Lun», «Mar»…). */
export function coversByWeekday(rows: RestaurantStats['byWeekday']): ChartDatum[] {
  return rows.map((w) => {
    const label = isWeekday(w.weekday) ? WEEKDAY_LABELS_ES[w.weekday] : String(w.weekday);
    return { label, shortLabel: label.slice(0, 3), value: w.covers };
  });
}

/** Comensales por servicio, en orden de inicio, y «Fuera de horario» al final si hubo alguno. */
export function coversByService(services: RestaurantStats['byService'], outside: StatsSummary['outside']): ChartDatum[] {
  const rows = services.map((s) => ({ label: s.name, shortLabel: shorten(s.name), value: s.covers }));
  return outside.covers > 0 ? [...rows, { label: 'Fuera de horario', shortLabel: 'Fuera de hor.', value: outside.covers }] : rows;
}

/** Comensales por origen: Online, Teléfono y Walk-in. */
export function coversBySource(rows: RestaurantStats['bySource']): ChartDatum[] {
  return rows.map((r) => ({ label: SOURCE_LABELS_ES[r.source], shortLabel: SOURCE_LABELS_ES[r.source], value: r.covers }));
}
````

Crea `src/components/stats/ServiceTable.tsx`:

````tsx
import { formatInt, formatRatio } from '@/lib/stats/format';
import type { StatsService, StatsSummary } from '@/lib/stats/rows';

const cell = 'px-3 py-2 text-right';

/**
 * Reservas, comensales y ocupación de cada servicio (y «Fuera de horario», sin ocupación). Tabla en una región con foco
 * para desplazarla con el teclado en pantallas estrechas.
 */
export function ServiceTable({ services, outside }: { services: readonly StatsService[]; outside: StatsSummary['outside'] }) {
  if (services.length === 0 && outside.reservations === 0) {
    return <p className="text-muted">No hay servicios en este periodo. Revisa tu horario.</p>;
  }
  return (
    <div
      role="region"
      aria-label="Ocupación por servicio"
      tabIndex={0}
      className="overflow-x-auto rounded-[6px] border-2 border-ink/15 bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy"
    >
      <table className="w-full min-w-[36rem] text-left text-sm">
        <caption className="sr-only">Reservas, comensales y ocupación por servicio</caption>
        <thead className="border-b-2 border-ink/15 bg-paper">
          <tr>
            <th scope="col" className="px-3 py-2">
              Servicio
            </th>
            <th scope="col" className={cell}>
              Reservas
            </th>
            <th scope="col" className={cell}>
              Comensales
            </th>
            <th scope="col" className={cell}>
              Servicios abiertos
            </th>
            <th scope="col" className={cell}>
              Ocupación
            </th>
          </tr>
        </thead>
        <tbody>
          {services.map((s) => (
            <tr key={s.name} className="border-b border-ink/10 last:border-0">
              <th scope="row" className="px-3 py-2 font-bold">
                {s.name}
              </th>
              <td className={cell}>{formatInt(s.reservations)}</td>
              <td className={cell}>{formatInt(s.covers)}</td>
              <td className={cell}>{formatInt(s.openServices)}</td>
              <td className={`${cell} ${(s.occupancy ?? 0) > 1 ? 'font-bold' : ''}`}>{formatRatio(s.occupancy)}</td>
            </tr>
          ))}
          {outside.reservations > 0 && (
            <tr className="border-b border-ink/10 last:border-0">
              <th scope="row" className="px-3 py-2 font-bold">
                Fuera de horario
              </th>
              <td className={cell}>{formatInt(outside.reservations)}</td>
              <td className={cell}>{formatInt(outside.covers)}</td>
              <td className={cell}>—</td>
              <td className={cell}>—</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
````

Crea `src/components/stats/MenuViews.tsx`:

````tsx
import { formatDateEs } from '@/lib/schedule';
import { countText } from '@/lib/stats/format';
import type { StatsMenu } from '@/lib/stats/rows';

/** Visitas a cada carta en el periodo, de más a menos, con desde cuándo se cuentan. */
export function MenuViews({ menus, since }: { menus: readonly StatsMenu[]; since: string }) {
  return (
    <section aria-labelledby="stats-menus" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="stats-menus" className="text-xl font-extrabold">
          Visitas a la carta
        </h2>
        <p className="text-sm text-muted">
          Cuántas veces se ha abierto cada carta en tu web en este periodo. Se cuentan desde el {formatDateEs(since)}.
        </p>
      </div>
      {menus.length === 0 ? (
        <p className="text-muted">Todavía no tienes cartas.</p>
      ) : (
        <ol className="flex flex-col rounded-[6px] border-2 border-ink/15 bg-white">
          {menus.map((m) => (
            <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-ink/10 px-4 py-2 last:border-0">
              <span className="font-bold">
                {m.name}
                {!m.active && <span className="font-normal text-muted"> (desactivada)</span>}
              </span>
              <span>{countText(m.views, 'visita', 'visitas')}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
````

En `src/app/panel/[restaurantId]/estadisticas/page.tsx`, sustituye:

````tsx
import { PeriodPicker } from '@/components/stats/PeriodPicker';
import { StatCard } from '@/components/stats/StatCard';
````

por:

````tsx
import { BarChart } from '@/components/stats/BarChart';
import { MenuViews } from '@/components/stats/MenuViews';
import { PeriodPicker } from '@/components/stats/PeriodPicker';
import { ServiceTable } from '@/components/stats/ServiceTable';
import { StatCard } from '@/components/stats/StatCard';
````

En `src/app/panel/[restaurantId]/estadisticas/page.tsx`, sustituye:

````tsx
import { parsePeriod, periodDays, periodTitle, rangeText } from '@/lib/stats/period';
````

por:

````tsx
import { parsePeriod, periodDays, periodTitle, rangeText } from '@/lib/stats/period';
import { coversByDay, coversByService, coversBySource, coversByWeekday } from '@/lib/stats/series';
````

En `src/app/panel/[restaurantId]/estadisticas/page.tsx`, sustituye:

````tsx
const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';
````

por:

````tsx
const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';
const COVERS = { one: 'comensal', many: 'comensales' };
````

En `src/app/panel/[restaurantId]/estadisticas/page.tsx`, sustituye:

````tsx
      {canExport && (
        <form method="post" action={`${base}/exportar`} className="flex flex-wrap items-center gap-3">
````

por:

````tsx
      <section aria-labelledby="stats-covers" className="flex flex-col gap-4">
        <h2 id="stats-covers" className="text-xl font-extrabold">
          Comensales
        </h2>
        {t.covers === 0 ? (
          <p className="text-muted">No hay comensales en este periodo.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <BarChart id="c-dia" title="Comensales por día" data={coversByDay(stats.byDay)} unit={COVERS} labelHeader="Día" valueHeader="Comensales" />
            </div>
            <BarChart
              id="c-semana"
              title="Comensales por día de la semana"
              data={coversByWeekday(stats.byWeekday)}
              unit={COVERS}
              labelHeader="Día de la semana"
              valueHeader="Comensales"
            />
            <BarChart
              id="c-servicio"
              title="Comensales por servicio"
              data={coversByService(stats.byService, t.outside)}
              unit={COVERS}
              labelHeader="Servicio"
              valueHeader="Comensales"
            />
            <BarChart id="c-origen" title="Comensales por origen" data={coversBySource(stats.bySource)} unit={COVERS} labelHeader="Origen" valueHeader="Comensales" />
          </div>
        )}
      </section>

      <section aria-labelledby="stats-services" className="flex flex-col gap-3">
        <h2 id="stats-services" className="text-xl font-extrabold">
          Ocupación por servicio
        </h2>
        <ServiceTable services={stats.byService} outside={t.outside} />
      </section>

      <MenuViews menus={stats.menus} since={stats.menuViewsSince} />

      {canExport && (
        <form method="post" action={`${base}/exportar`} className="flex flex-wrap items-center gap-3">
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/stats/series.test.ts "src/app/panel/[restaurantId]/estadisticas/page.test.tsx"`
Expected: PASS, `Tests  14 passed (14)` (4 + 10).

- [ ] **Step 5: Commit**

```bash
git add src/lib/stats/series.ts src/lib/stats/series.test.ts src/components/stats/ServiceTable.tsx src/components/stats/MenuViews.tsx "src/app/panel/[restaurantId]/estadisticas/page.tsx" "src/app/panel/[restaurantId]/estadisticas/page.test.tsx"
git commit -m "Estadísticas: gráficos de comensales, ocupación por servicio y visitas a la carta"
```

---

### Task 15: Exportar las estadísticas a CSV (route handler `POST`)

**Files:**
- Create: `src/app/panel/[restaurantId]/estadisticas/exportar/route.ts`
- Test: `src/app/panel/[restaurantId]/estadisticas/exportar/route.test.ts`

**Interfaces:**
- Consumes: `requirePanelAccess(restaurantId, 'stats.view')`; `getRestaurantFacts`; `todayInTimeZone`; Tareas 5, 7 y 8 (`parsePeriod`, `periodHref`, `getRestaurantStats`, `statsCsv`, `statsCsvFileName`, `sampleStats`).
- Produces: `POST /panel/[restaurantId]/estadisticas/exportar` (campos `desde` y `hasta`): `200` con `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="estadisticas-<slug>-<desde>-<hasta>.csv"` y `Cache-Control: private, no-store`; si falla, `303` a `periodHref(base, periodo)` con `aviso=error-exportar`; FByte en soporte o restaurante desactivado, 404.

Lee antes: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`, `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/next-response.md` y `src/app/panel/[restaurantId]/clientes/exportar/route.ts` con su prueba (mismo patrón).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/app/panel/[restaurantId]/estadisticas/exportar/route.test.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import { sampleStats } from '@/lib/stats/fixtures';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
let ctx: PanelContext;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));
const getRestaurantStats = vi.fn(async () => sampleStats());
vi.mock('@/lib/stats/data', () => ({ getRestaurantStats }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { POST } = await import('./route');

const context = (readOnly = false, status: PanelContext['restaurant']['status'] = 'active', role: PanelContext['role'] = 'admin'): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status },
  role,
  readOnly,
});

function post(fields: Record<string, string> = { desde: '2026-12-07', hasta: '2026-12-09' }) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return POST(new Request(`https://mesa.test/panel/${R}/estadisticas/exportar`, { method: 'POST', body }), {
    params: Promise.resolve({ restaurantId: R }),
  });
}

beforeEach(() => {
  ctx = context();
  getRestaurantStats.mockClear();
});

describe('POST /panel/[id]/estadisticas/exportar', () => {
  it('pide stats.view y devuelve el CSV del periodo del formulario como descarga sin caché', async () => {
    const res = await post();
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'stats.view');
    expect(getRestaurantStats).toHaveBeenCalledWith(R, { preset: null, from: '2026-12-07', to: '2026-12-09' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="estadisticas-la-taberna-2026-12-07-2026-12-09.csv"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('Fecha;Reservas;Comensales;Canceladas;No-shows;Online;Teléfono;Walk-in;Visitas a la carta\r\n');
    expect(text).toContain('07/12/2026;4;12;1;0;2;1;1;10\r\n');
  });

  it('el Encargado también exporta; sin fechas válidas, los últimos 30 días', async () => {
    ctx = context(false, 'active', 'manager');
    expect((await post({ desde: 'ayer', hasta: '' })).status).toBe(200);
    expect(getRestaurantStats).toHaveBeenCalledWith(R, expect.objectContaining({ preset: '30' }));
  });

  it('si falla la lectura, no hay archivo: vuelve a las estadísticas de ese periodo con un aviso (303), con un log sin datos', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    getRestaurantStats.mockRejectedValueOnce(new Error('restaurant_stats: connection reset'));
    const res = await post();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`https://mesa.test/panel/${R}/estadisticas?desde=2026-12-07&hasta=2026-12-09&aviso=error-exportar`);
    expect(log).toHaveBeenCalledWith('[estadisticas.exportar]', 'restaurant_stats: connection reset');
    log.mockRestore();
  });

  it('FByte en soporte o un restaurante desactivado: 404 sin leer nada', async () => {
    ctx = context(true);
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    ctx = context(false, 'disabled');
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(getRestaurantStats).not.toHaveBeenCalled();
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit "src/app/panel/[restaurantId]/estadisticas/exportar/route.test.ts"`
Expected: FAIL con `Failed to resolve import "./route"`.

- [ ] **Step 3: Escribe el route handler**

Crea `src/app/panel/[restaurantId]/estadisticas/exportar/route.ts`:

````ts
import { notFound } from 'next/navigation';
import { NextResponse } from 'next/server';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getRestaurantFacts } from '@/lib/customers/data';
import { todayInTimeZone } from '@/lib/schedule';
import { statsCsv, statsCsvFileName } from '@/lib/stats/csv';
import { getRestaurantStats } from '@/lib/stats/data';
import { parsePeriod, periodHref } from '@/lib/stats/period';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Un campo del formulario como texto (o nada si no llega o es un archivo). */
function field(fd: FormData | null, name: string): string | undefined {
  const value = fd?.get(name);
  return typeof value === 'string' ? value : undefined;
}

/**
 * «Exportar a CSV» de las estadísticas (Administrador y Encargado, con un formulario POST: un enlace de otra web no la
 * dispara). Una fila por día del periodo del formulario (desde/hasta; si no valen, los últimos 30 días). Solo agregados,
 * así que no se anota en el registro de clientes. Si falla la lectura, no hay archivo: vuelve con un aviso.
 */
export async function POST(request: Request, { params }: { params: Promise<{ restaurantId: string }> }) {
  const { restaurantId } = await params;
  const ctx = await requirePanelAccess(restaurantId, 'stats.view');
  // FByte en soporte (y un restaurante desactivado) no exporta.
  if (ctx.readOnly || ctx.restaurant.status === 'disabled') notFound();
  const base = `/panel/${restaurantId}/estadisticas`;

  let body: string;
  let fileName: string;
  let back = NextResponse.redirect(new URL(`${base}?aviso=error-exportar`, request.url), 303);
  try {
    const fd = await request.formData().catch(() => null);
    const facts = await getRestaurantFacts(restaurantId);
    const period = parsePeriod({ desde: field(fd, 'desde'), hasta: field(fd, 'hasta') }, todayInTimeZone(facts.timeZone));
    const href = periodHref(base, period);
    back = NextResponse.redirect(new URL(`${href}${href.includes('?') ? '&' : '?'}aviso=error-exportar`, request.url), 303);
    const stats = await getRestaurantStats(restaurantId, period);
    body = statsCsv(stats.byDay);
    fileName = statsCsvFileName(ctx.restaurant.slug, stats.from, stats.to);
  } catch (e) {
    console.error('[estadisticas.exportar]', e instanceof Error ? e.message : '(sin mensaje)');
    return back;
  }
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit "src/app/panel/[restaurantId]/estadisticas"`
Expected: PASS, `Tests  14 passed (14)` (10 de la página + 4 del CSV).

- [ ] **Step 5: Commit**

```bash
git add "src/app/panel/[restaurantId]/estadisticas/exportar/route.ts" "src/app/panel/[restaurantId]/estadisticas/exportar/route.test.ts"
git commit -m "Estadísticas: exportar a CSV (POST, Administrador y Encargado; no en modo soporte)"
```

---

### Task 16: Métricas globales en la portada de `/admin`

**Files:**
- Create: `src/components/admin/PlatformMetrics.tsx`
- Modify: `src/app/admin/page.tsx`
- Test: `src/app/admin/page.test.tsx`

**Interfaces:**
- Consumes: `requirePlatformAdmin()`; Tareas 6–7 (`getPlatformStats`, `type PlatformStats`, `samplePlatformStats`, `formatInt`, `countText`, `monthTitle`); `addDays`; `SOURCE_LABELS_ES`; `Card`, `Notice`.
- Produces: `<PlatformMetrics stats />` (con `null`, el aviso «No hemos podido cargar las métricas de reservas. Recarga la página en un momento.»): «Reservas en todos los restaurantes», este mes y el pasado (con el nombre del mes), por origen y los que más reservan (con enlace a `/admin/restaurantes/<id>`). La portada lo pinta bajo los recuentos por estado; si `getPlatformStats` falla, lo registra (`[admin.metricas]`) y la lista de restaurantes se sigue viendo.

Lee antes: `src/app/admin/page.tsx` y `src/app/admin/layout.tsx`.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/app/admin/page.test.tsx`:

````tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePlatformStats } from '@/lib/stats/fixtures';
import type { PlatformStats } from '@/lib/stats/rows';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/guards', () => ({ requirePlatformAdmin: vi.fn(async () => ({ id: 'u1', email: 'soporte@fbyte.es' })) }));
const rows = [
  { id: 'r1', name: 'La Taberna', slug: 'la-taberna', status: 'active', created_at: '2026-11-01T10:00:00Z' },
  { id: 'r2', name: 'Casa Pepe', slug: 'casa-pepe', status: 'setup', created_at: '2026-11-02T10:00:00Z' },
];
const order = vi.fn(async () => ({ data: rows, error: null }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ from: () => ({ select: () => ({ order }) }) })) }));
let metrics: PlatformStats | Error;
vi.mock('@/lib/stats/data', () => ({
  getPlatformStats: vi.fn(async () => {
    if (metrics instanceof Error) throw metrics;
    return metrics;
  }),
}));

const { requirePlatformAdmin } = await import('@/lib/auth/guards');
const { default: AdminHome } = await import('./page');

const render = async () => renderToStaticMarkup(await AdminHome());

beforeEach(() => {
  metrics = samplePlatformStats();
});

describe('portada de /admin', () => {
  it('solo FByte; bajo los recuentos por estado, las reservas de este mes y del pasado', async () => {
    const html = await render();
    expect(requirePlatformAdmin).toHaveBeenCalled();
    expect(html.indexOf('>En configuración</span>')).toBeLessThan(html.indexOf('Reservas en todos los restaurantes'));
    expect(html).toContain('<dt class="text-sm font-bold text-muted">Este mes (diciembre de 2026)</dt><dd class="mt-2 text-4xl font-black">120</dd>');
    expect(html).toContain('<dt class="text-sm font-bold text-muted">Mes pasado (noviembre de 2026)</dt><dd class="mt-2 text-4xl font-black">100</dd>');
  });

  it('por origen y los que más reservan (con enlace a su ficha)', async () => {
    const html = await render();
    expect(html).toContain('<span>Online</span><span class="font-bold">70</span>');
    expect(html).toContain('<span>Walk-in</span><span class="font-bold">10</span>');
    expect(html).toMatch(/<a [^>]*href="\/admin\/restaurantes\/r1"[^>]*>La Taberna<\/a> · 50 reservas/);
    metrics = { ...samplePlatformStats(), top: [] };
    expect(await render()).toContain('Todavía no hay reservas este mes.');
  });

  it('si fallan las métricas, lo dice y la lista de restaurantes se sigue viendo (log sin datos)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    metrics = new Error('platform_stats: FORBIDDEN');
    const html = await render();
    expect(html).toContain('No hemos podido cargar las métricas de reservas.');
    expect(html).toContain('>La Taberna</span>');
    expect(log).toHaveBeenCalledWith('[admin.metricas]', 'platform_stats: FORBIDDEN');
    log.mockRestore();
  });
});
````

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/app/admin/page.test.tsx`
Expected: FAIL: las tres pruebas no encuentran «Reservas en todos los restaurantes» ni el aviso (la portada todavía no pinta las métricas).

- [ ] **Step 3: Escribe el código**

Crea `src/components/admin/PlatformMetrics.tsx`:

````tsx
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { SOURCE_LABELS_ES } from '@/lib/reservations/codes';
import { addDays } from '@/lib/reservations/time';
import { countText, formatInt, monthTitle } from '@/lib/stats/format';
import type { PlatformStats } from '@/lib/stats/rows';

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

/** Métricas globales de la portada de /admin (solo FByte): reservas de este mes y del pasado, por origen y los 5 primeros. */
export function PlatformMetrics({ stats }: { stats: PlatformStats | null }) {
  if (!stats) return <Notice tone="error">No hemos podido cargar las métricas de reservas. Recarga la página en un momento.</Notice>;
  const thisMonth = monthTitle(stats.month);
  const lastMonth = monthTitle(addDays(stats.month, -1));
  return (
    <section aria-labelledby="admin-metrics" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="admin-metrics" className="text-xl font-extrabold">
          Reservas en todos los restaurantes
        </h2>
        <p className="text-sm text-muted">Confirmadas, en mesa y finalizadas, por la fecha de la reserva (hora de Madrid). El mes entero, también lo que queda.</p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Card>
          <dt className="text-sm font-bold text-muted">Este mes ({thisMonth})</dt>
          <dd className="mt-2 text-4xl font-black">{formatInt(stats.thisMonth)}</dd>
        </Card>
        <Card>
          <dt className="text-sm font-bold text-muted">Mes pasado ({lastMonth})</dt>
          <dd className="mt-2 text-4xl font-black">{formatInt(stats.lastMonth)}</dd>
        </Card>
      </dl>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <h3 className="font-extrabold">Por origen, este mes</h3>
          <ul className="mt-3 flex flex-col gap-1">
            {stats.bySource.map((s) => (
              <li key={s.source} className="flex justify-between gap-4">
                <span>{SOURCE_LABELS_ES[s.source]}</span>
                <span className="font-bold">{formatInt(s.reservations)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h3 className="font-extrabold">Los que más reservan, este mes</h3>
          {stats.top.length === 0 ? (
            <p className="mt-3 text-muted">Todavía no hay reservas este mes.</p>
          ) : (
            <ol className="mt-3 flex list-decimal flex-col gap-1 pl-5">
              {stats.top.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/restaurantes/${r.id}`} className={linkClass}>
                    {r.name}
                  </Link>{' '}
                  · {countText(r.reservations, 'reserva', 'reservas')}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </section>
  );
}
````

En `src/app/admin/page.tsx`, sustituye:

````tsx
import { buttonClass } from '@/components/ui/Button';
````

por:

````tsx
import { PlatformMetrics } from '@/components/admin/PlatformMetrics';
import { buttonClass } from '@/components/ui/Button';
````

En `src/app/admin/page.tsx`, sustituye:

````tsx
import { requirePlatformAdmin } from '@/lib/auth/guards';
import { createClient } from '@/lib/supabase/server';
````

por:

````tsx
import { requirePlatformAdmin } from '@/lib/auth/guards';
import { getPlatformStats } from '@/lib/stats/data';
import { createClient } from '@/lib/supabase/server';
````

En `src/app/admin/page.tsx`, sustituye:

````tsx
  const count = (s: RestaurantStatus) => rows.filter((r) => r.status === s).length;
````

por:

````tsx
  const count = (s: RestaurantStatus) => rows.filter((r) => r.status === s).length;
  // Si fallan las métricas, la lista de restaurantes se sigue viendo.
  const metrics = await getPlatformStats().catch((e: unknown) => {
    console.error('[admin.metricas]', e instanceof Error ? e.message : '(sin mensaje)');
    return null;
  });
````

En `src/app/admin/page.tsx`, sustituye:

````tsx
        ))}
      </div>

      {rows.length === 0 ? (
````

por:

````tsx
        ))}
      </div>

      <PlatformMetrics stats={metrics} />

      {rows.length === 0 ? (
````

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/app/admin/page.test.tsx`
Expected: PASS, `Tests  3 passed (3)`.

- [ ] **Step 5: Commit**

```bash
git add src/components/admin/PlatformMetrics.tsx src/app/admin/page.tsx src/app/admin/page.test.tsx
git commit -m "Superadmin: métricas globales de reservas en la portada de /admin"
```

---

### Task 17: Guía de puesta en marcha y verificación completa

**Files:**
- Modify: `docs/setup.md`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: `docs/setup.md` con la migración del 5B (qué trae, que fija «Se cuentan desde» al aplicarse y que se aplica justo antes del código), los avisos de seguridad esperados (nada nuevo para `anon`; `record_menu_view` solo `service_role`; `restaurant_stats` y `platform_stats` para `authenticated`) y que no hay variables nuevas.

Lee antes `docs/setup.md` entero.

- [ ] **Step 1: Actualiza la guía**

En `docs/setup.md`, sustituye:

````markdown
el código nuevo llama a esas funciones; el del 4B sigue funcionando con ellas.
````

por:

````markdown
el código nuevo llama a esas funciones; el del 4B sigue funcionando con ellas.
   - Hito 5B: `20261209000100_estadisticas.sql` (tabla `menu_views` con las visitas a cada carta por día, sin datos personales; el contador `record_menu_view`, solo para `service_role`; `menu_views_since`, la fecha desde la que se cuentan, que queda fijada **el día en que se aplica la migración**; las funciones de las estadísticas `restaurant_stats` y `platform_stats`, para `authenticated`, con sus auxiliares `stats_open_services`, `stats_reservations` y `stats_summary`, para nadie; y el índice `reservations_starts_at_idx` para las métricas globales). No toca datos existentes. **Aplícala justo antes de desplegar el código del Hito 5B** (el mismo día, para que «Se cuentan desde» coincida con la publicación): el código nuevo llama a esas funciones; el del 5A sigue funcionando con ella. Crear el índice bloquea las escrituras en `reservations` un momento: aplícala fuera de las horas de más reservas.
````

En `docs/setup.md`, sustituye:

````markdown
y la anonimización automática (`anonymize_inactive_customers`) solo las ejecuta `service_role`;
````

por:

````markdown
la anonimización automática (`anonymize_inactive_customers`) y, desde el Hito 5B, el contador de visitas a la carta (`record_menu_view`) solo las ejecuta `service_role`;
````

En `docs/setup.md`, sustituye:

````markdown
**Ni el Hito 4B ni el 5A añaden ninguna para `anon`**
````

por:

````markdown
**Ni el Hito 4B ni el 5A ni el 5B añaden ninguna para `anon`**
````

En `docs/setup.md`, sustituye:

````markdown
`log_customer_download` y `anonymize_customer`). `search_customers`
````

por:

````markdown
`log_customer_download` y `anonymize_customer` y, desde el Hito 5B, `restaurant_stats` y `platform_stats`, que solo devuelven agregados y comprueban dentro quién llama). `search_customers`
````

En `docs/setup.md`, sustituye:

````markdown
Orden de publicación: **primero las dos migraciones del Hito 5A en Supabase (en orden), después el despliegue**.
````

por:

````markdown
Orden de publicación: **primero las dos migraciones del Hito 5A en Supabase (en orden), después el despliegue**.
10. No hay variables nuevas en el Hito 5B. El contador de la carta (`POST /api/menu-view`) usa `SUPABASE_SECRET_KEY` y `MANAGE_TOKEN_SECRET` (la huella de la IP para el límite de 30 visitas por carta y hora, como la reserva online); sin ellas, la carta se ve igual pero no cuenta visitas. Las estadísticas y su CSV se calculan en la BD con la sesión del usuario. Orden de publicación: **primero la migración del Hito 5B en Supabase, después el despliegue, el mismo día**.
````

- [ ] **Step 2: Verificación completa**

Run: `pnpm test && pnpm lint && pnpm typecheck && NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build`
Expected: `Test Files  159 passed (159)` y `Tests  1254 passed (1254)` (894 unitarias en 132 archivos + 360 de BD en 27 archivos); lint y typecheck sin errores ni avisos; el build termina sin variables nuevas y lista `ƒ /api/menu-view`, `ƒ /panel/[restaurantId]/estadisticas` y `ƒ /panel/[restaurantId]/estadisticas/exportar`.

- [ ] **Step 3: Commit**

```bash
git add docs/setup.md
git commit -m "Docs: puesta en marcha del Hito 5B (migración de estadísticas, avisos y orden de publicación)"
```

---

## Lista de comprobación manual (para el usuario, tras publicar)

Hazla en producción (o en una vista previa con su BD de desarrollo), con un restaurante publicado que tenga horario (con una cena que pase de medianoche), mesas, reservas de varios estados y orígenes y al menos dos cartas. Entra como Administrador, Encargado y Sala (y como FByte en soporte donde se indica). Marca cada punto:

1. **Menú del panel**: «Estadísticas» sale entre «Clientes» y «Local» para el Administrador y el Encargado. Como **Sala** no sale, y si escribes `/panel/<id>/estadisticas` en el navegador, «No encontrado» (404).
2. **Periodo**: por defecto, «Últimos 30 días». Prueba «Este mes» (del día 1 a hoy), «Mes pasado», «Últimos 7 días» y «Últimos 90 días»: el atajo elegido se ve marcado y la URL cambia (`?periodo=…`). Escribe dos fechas a mano y pulsa «Ver estas fechas» (`?desde=…&hasta=…`); copia la URL en otra pestaña: sale lo mismo. Pon una URL con `?desde=2026-02-30&hasta=2026-03-01` o un periodo de más de un año: ves los últimos 30 días.
3. **Comparación**: bajo el título se lee con qué periodo se compara (los mismos días justo antes). Cada cifra dice «Sube un N %», «Baja un N %», «Igual», «Nuevo» (si antes era 0) o «Sin datos para comparar», con «antes, …»; la flecha acompaña al texto y no hay colores de «bueno» o «malo».
4. **Cifras**: comprueba a mano con unas pocas reservas de un día: Reservas y Comensales cuentan solo confirmadas, en mesa y finalizadas; las pendientes salen aparte en «Pendientes ahora» (con enlace a Reservas); cancelación = canceladas / (efectivas + canceladas + no-shows); no-show = no-shows / (efectivas + no-shows); las rechazadas no cuentan en nada. La antelación sale en horas o en días y no cuenta los walk-ins.
5. **Servicio que pasa de medianoche**: una reserva a las 00:30 de la cena de ayer cuenta en el día de ayer y en «Cena» (también en el gráfico por día y en el CSV). Una reserva a una hora sin servicio sale en «Fuera de horario».
6. **Ocupación**: la nota dice cuántas plazas tienen tus mesas activas y que solo cuenta hasta hoy. Llena un servicio con más comensales que plazas (una mesa usada dos veces): la ocupación pasa del 100 %, se ve tal cual y aparece «Pasa del 100 %: alguna mesa se ha usado más de una vez en el mismo servicio.». Con un día cerrado o un horario especial, la tabla «Ocupación por servicio» cuenta los servicios que de verdad abrieron.
7. **Gráficos**: los cuatro (por día, día de la semana, servicio y origen) se leen en el móvil y en el ordenador; con «Ver datos» se abre la tabla con las cifras exactas y se puede desplazar con el teclado. En un periodo sin reservas se lee «No hay comensales en este periodo.».
8. **Lector de pantalla** (VoiceOver o NVDA): cada gráfico se lee como una imagen con su título, el total y el máximo; «Ver datos de …» abre su tabla con encabezados; las variaciones se leen con palabras; la tabla de servicios tiene título y se puede recorrer.
9. **Visitas a la carta**: abre la carta pública en otro navegador (sin sesión), cambia de pestaña a otra carta y vuelve; al rato, en «Visitas a la carta» suben las dos (de más a menos), con «Se cuentan desde el …» (el día en que se aplicó la migración). Cambiar de idioma con la misma carta no suma otra. En las herramientas del navegador (Red), la petición a `/api/menu-view` responde 204 y no lleva cookies; en Almacenamiento no aparece nada nuevo.
10. **Límite por dispositivo**: recarga la misma carta más de 30 veces en una hora desde el mismo dispositivo: solo suman 30 (la petición sigue respondiendo 204).
11. **CSV**: «Exportar a CSV» descarga `estadisticas-<slug>-<desde>-<hasta>.csv`; ábrelo con doble clic en **Excel en castellano**: columnas separadas, tildes bien, una fila por día con fecha `dd/mm/aaaa`, reservas, comensales, canceladas, no-shows, online, teléfono, walk-in y visitas a la carta; los números cuadran con la pantalla.
12. **Modo soporte (FByte)**: ve las estadísticas de un restaurante, pero no sale «Exportar a CSV»; un `POST` a la URL de exportar en modo soporte da 404.
13. **`/admin`** (FByte): bajo los recuentos por estado salen «Reservas en todos los restaurantes» de este mes y del pasado (con el nombre del mes), por origen y los 5 que más reservan (con enlace a su ficha). Las cifras cuadran con una consulta a mano en Supabase.

## Publicación (lo hace el controlador, cada paso que toca producción con confirmación del usuario)

1. Aplicar `20261209000100_estadisticas.sql` en Supabase **el mismo día del despliegue**, fuera de las horas de más reservas (crea un índice en `reservations`). Después: `md5` de las funciones nuevas igual que en la BD de pruebas; `select public.menu_views_since()` (como dueño) da el día de hoy; los avisos de seguridad sin nada nuevo para `anon` (`record_menu_view` solo `service_role`; `restaurant_stats` y `platform_stats`, `authenticated`).
2. Desplegar el código (no hay variables nuevas) y hacer la lista de comprobación manual.

## Autorrevisión: cobertura de las decisiones

| Decisión | Dónde |
|---|---|
| 1 Carta: solo visitas por carta y día, desde que se publica el 5B | Tareas 1 (`menu_views`, `menu_views_since`), 10, 11, 14 (`MenuViews`) |
| 2 Periodo: atajos o dos fechas (máx. 1 año); comparación con el anterior de la misma duración | Tareas 3 (validación y `previous`), 5, 12, 13 |
| 3 Ocupación = comensales / plazas por servicio; puede pasar del 100 % con nota | Tareas 2 (`stats_summary`), 3 (`by_service`), 13 (nota), 14 (tabla) |
| 4 Extras: métricas globales en `/admin` y CSV | Tareas 4, 8, 15, 16 |
| 5 Cálculo al momento en la BD, solo agregados, sin tablas de resumen | Tareas 2–4 |
| 6 Reserva efectiva (confirmed, seated, completed); pendientes aparte | Tareas 2, 3, 4, 13 («Pendientes ahora») |
| 7 Tasas de cancelación y de no-show; rejected en ninguna | Tarea 2 (prueba de cada estado), 13 |
| 8 Antelación media de las efectivas no walk-in, en horas o días | Tareas 2, 6 (`formatLead`), 13 |
| 9 Día de servicio (zona, madrugada de la víspera); «Fuera de horario» en su día natural | Tarea 2 (medianoche, cambio de hora, Canarias), 3, 14 |
| 10 Servicios abiertos con excepciones, hasta hoy (nunca futuros) | Tareas 2 (`stats_open_services`, pruebas de excepciones y de hoy), 3 |
| 11 Comparación con el periodo anterior; variación en %; «Nuevo» si el anterior es 0 | Tareas 3, 5 (`previousPeriod`), 6 (`variation`), 13 |
| 12 `menu_views` (columnas, FK compuesta en cascada, PK, índice, RLS, sin escritura, sin caducidad) | Tarea 1 |
| 13 `record_menu_view` solo `service_role`; activo, suya y activa; upsert del día | Tarea 1 |
| 14 `restaurant_stats` (`authenticated`, rol dentro, JSON con totales, anterior, series, servicio, origen, ocupación, cartas; 366 días) | Tareas 2, 3, 7 |
| 15 `platform_stats` (solo FByte; estados, este mes y el pasado en Madrid, origen, top 5) | Tareas 4, 7, 16 |
| 16 Contador: componente cliente, `POST` sin datos personales, sin cookies, `hit_rate_limit` 30/h por carta y huella, `createAdminClient`, 204 siempre, cambia de pestaña | Tareas 10, 11 |
| 17 Sección «Estadísticas» entre «Clientes» y «Local», `requirePanelAccess(…, 'stats.view')`, periodo en la URL, lo que no se entiende = 30 días | Tareas 5, 12, 13, 15 |
| 18 Seis cifras principales con variación ▲/▼ y texto | Tareas 6, 13 |
| 19 Gráficos SVG propios (día, día de la semana, servicio, origen) con título, `role="img"`, nombre accesible y tabla «Ver datos»; colores FByte con contraste | Tareas 9, 14 |
| 20 Visitas por carta de más a menos con «Se cuentan desde el DD/MM/AAAA» | Tareas 1, 3, 14 |
| 21 CSV (POST, `stats.view`, no en soporte; columnas; `;`, BOM, `dd/mm/aaaa`; nombre; sin registro de clientes) | Tareas 8, 15 |
| 22 `/admin` con las métricas globales bajo los recuentos | Tarea 16 |
| 23 Permisos dos veces; Sala no; anon nada nuevo; solo agregados; soporte ve pero no exporta | Tareas 1, 3, 4 (privilegios y roles), 12, 13, 15 |
| 24 Logs sin datos personales (el contador no registra IP ni huella) | Tareas 10 (prueba del log), 15, 16 |
| 25 Pruebas de BD (estados, otro restaurante, medianoche, cambio de hora, Canarias, comparación, >100 %, sin datos, excepciones, límites; permisos; `platform_stats`; `record_menu_view`) | Tareas 1–4 |
| 26 Pruebas unitarias (periodo, formatos, CSV, gráficos accesibles, contador con límite y 204) | Tareas 5–16 |
| 27 Sin e2e: lista manual | «Lista de comprobación manual» |
| Fuera del 5B | No se construye (Global Constraints) |
