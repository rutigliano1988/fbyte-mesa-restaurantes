# Mesa — Hito 5A (Clientes y RGPD): plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el restaurante tenga su pantalla de Clientes (lista buscada y filtrada en la BD, ficha con historial, notas y etiquetas), pueda quitar el consentimiento comercial, exportar a CSV a quienes lo aceptaron, entregar los datos de un cliente en un PDF legible y borrarlos (anonimizar), con un registro de esas acciones solo para el Administrador, anonimización automática a los 3 años y los textos legales que faltan (cookies del restaurante en 6 idiomas y aviso legal, privacidad y cookies de FByte).

**Architecture:** Igual que los Hitos 1–4B, la seguridad vive en Postgres. Dos migraciones nuevas: `20261202000100_clientes.sql` (extensión `unaccent` con `search_text()` inmutable, índice por última visita, tabla `customer_audit_log` sin datos personales, `search_customers` con la sesión del usuario —RLS— y las funciones `SECURITY DEFINER` de la ficha: editar, quitar el consentimiento y anotar exportaciones y descargas) y `20261202000200_clientes_anonimizar.sql` (anonimizar a mano y automáticamente, y una versión nueva de `run_hourly_jobs` que hace lo diario a las 03:07 de Madrid). La app lee con la sesión del usuario (RLS), escribe con server actions que pasan por `runPanelAction()` y entrega el CSV y el PDF desde route handlers `POST` que anotan en el registro antes de devolver el archivo. Toda la lógica pura (parámetros de la URL, CSV, documento y PDF, filas, textos del registro y textos legales) vive en módulos pequeños de `src/lib/customers/*` y `src/lib/legal/*` con pruebas unitarias.

**Tech Stack:** Next.js 16.4.6 (App Router, `cacheComponents` desactivado) · React 19.3 · TypeScript 5.9 · Tailwind CSS 4 · Supabase (`@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.119.2, `unaccent`, `pg_cron`) · Zod 4.6.7 · `libphonenumber-js` 1.13.16 · `pdf-lib` 1.17.1 · Vitest 4.1.12 · pnpm 10 · Node 22 · PostgreSQL 16 (pruebas). **Sin dependencias nuevas** (CSV a mano; PDF con `pdf-lib` y las fuentes estándar, como el PDF del QR).

**Spec:** `docs/superpowers/specs/2026-11-24-plataforma-restaurantes-design.md` (§3.1, §8.1, §11, §13) · **Decisiones del hito (mandan sobre la spec):** `docs/superpowers/specs/2026-12-02-hito-5a-decisiones.md` (las 32 y «Fuera del Hito 5A»).

## Global Constraints

- Mercado España. Textos del **panel** y de las páginas de FByte: castellano de España, tuteo y voz FByte (frases cortas, sin jerga: «Algo ha fallado. Vuelve a intentarlo en un momento.»). Textos **públicos** del restaurante (política de cookies, privacidad): voz neutra, en el idioma del comensal (`es`, `en`, `ca`, `fr`, `de`, `it`), con prueba de completitud. En castellano, los textos de las decisiones tal cual: «Borrar sus datos», «Cliente anonimizado», «El cliente puede pedir ver estas notas», «No se puede deshacer», «Mesa (automático)», «Quitar consentimiento», «Descargar sus datos», «Registro», «PENDIENTE DE REVISIÓN LEGAL».
- Nombre del producto **provisional** «Mesa»: solo en `src/config/brand.ts` (`BRAND.productName`). Los datos legales de FByte, en `BRAND.legal` (razón social, NIF, domicilio, email), que valen `'PENDIENTE'` hasta que el usuario los dé.
- Marca: panel y páginas de FByte con la identidad FByte (`ink #0A1330`, `navy #17317F`, `orange #FF7A1A`, `paper #F8F5EF`; nunca texto blanco sobre naranja). Páginas públicas con la marca del restaurante (`PublicShell`).
- **Las migraciones ya aplicadas en Supabase no se editan:** `20261124000100_base.sql`, `20261124000200_invitations.sql`, `20261125000100_local.sql`, `20261125000200_horario.sql`, `20261125000300_publicar.sql`, `20261126000100_menu.sql`, `20261126000200_menu_funciones.sql`, `20261126000300_menu_fotos.sql`, `20261126000400_menu_publico.sql`, `20261127000100_reservas.sql`, `20261127000200_reservas_funciones.sql`, `20261128000100_reserva_online.sql`, `20261128000200_reserva_publica.sql`, `20261128000300_reserva_enlace_panel.sql` y `20261128000400_emails_tareas.sql`. Este hito añade `20261202000100_clientes.sql` y `20261202000200_clientes_anonimizar.sql`. `run_hourly_jobs()` se sustituye en `…0200` con `create or replace`, con su cuerpo copiado **tal cual** de `20261128000400_emails_tareas.sql` y solo lo diario añadido; mismo nombre, sin argumentos y sin tocar sus privilegios ni el job `mesa-hourly`.
- **Anon no recibe nada nuevo** (sigue ejecutando solo `get_invitation`, `get_public_restaurant`, `list_public_slugs`, `get_public_menu` y `list_public_menus`). Las funciones del panel (`search_customers`, `search_text`, `update_customer`, `revoke_customer_marketing`, `log_customer_export`, `log_customer_download`, `anonymize_customer`) se conceden a `authenticated` (antes, `revoke execute … from public, anon`, y también de `service_role` salvo `search_text`); `anonymize_inactive_customers` solo a `service_role`; las auxiliares (`log_customer_action`, `lock_customer_for`, `anonymize_customer_data`, `customer_has_upcoming`, `is_daily_jobs_hour`) a nadie (`revoke … from public, anon, authenticated, service_role`); `run_hourly_jobs()` sigue sin ser de nadie (la ejecuta pg_cron como dueña). Las funciones de servicio del 4B siguen siendo solo de `service_role`.
- Funciones `SECURITY DEFINER` siempre con `set search_path = ''` y nombres totalmente cualificados; todo se busca por `restaurant_id` (el de la propia ficha, bloqueada con `for update` donde importan las carreras); claves foráneas compuestas `(customer_id, restaurant_id)`; índice en cada FK. Tablas nuevas con RLS y `revoke all … from anon, authenticated, service_role` antes de los `grant`. La tabla `customers` sigue sin escritura directa para `authenticated`.
- Los permisos se aplican dos veces (interfaz y BD): editar la ficha y quitar el consentimiento, los tres roles (`customers.view`); exportar CSV y descargar datos, `customers.export`; borrar y ver el registro, `customers.delete` (solo el Administrador). **FByte en modo soporte ve, pero no edita, exporta, descarga ni borra** (`ctx.readOnly`).
- Fechas en la zona del restaurante (`Europe/Madrid` o `Atlantic/Canary`) con los ayudantes de `src/lib/reservations/time.ts` (`localParts`, `formatTime`) y `formatDateEs`: `dd/mm/aaaa` y `HH:MM`; instantes en `timestamptz`; cambio de hora probado. La BD de pruebas es UTF-8 con locale C: `lower()` solo cambia letras ASCII (por eso `search_text` quita antes los acentos) y los órdenes con `collate "C"`.
- Caracteres de control y longitudes validados en Zod **y** en la BD: nombre (1–120, sin controles), email (≤ 254, minúsculas), teléfono E.164, notas (≤ 500; valen salto de línea y tabulador; los `\r\n` de un `<textarea>` se pasan a `\n` en Zod), etiquetas `vip`, `regular`, `problem`.
- Accesibilidad: nunca `disabled` en un control con foco (`aria-disabled` y el clic no hace nada); regiones `aria-live`/`role="alert"` siempre montadas; el nombre accesible empieza por el texto visible; foco visible (`focus-visible:outline-3 …`); confirmaciones en la propia página con el foco inicial en la opción que no cambia nada y vuelta del foco al botón al cancelar; estados y consentimiento con color **y** texto.
- Componentes cliente que llaman a acciones: `try/catch`, texto genérico (`GENERIC_ERROR`), nunca lanzan, sin envíos dobles (`ref` + estado pendiente). Acciones y rutas: nunca enseñan `error.message`; errores inesperados por `dbError(contexto, error)`; logs **sin datos personales** (ni nombres, ni emails, ni teléfonos, ni IP: solo ids, contexto y códigos).
- Toda página nueva bajo `src/app/panel/[restaurantId]/` llama a `requirePanelAccess(restaurantId, permiso)` (también los route handlers). Las acciones del panel pasan por `runPanelAction()` con `{ publicData: false }` (los clientes no salen en la web pública).
- Next.js 16 no es el que conoces: antes de usar una API, lee su guía en `node_modules/next/dist/docs/` (cada tarea dice cuál). `params` y `searchParams` son promesas; `redirect`, `notFound` y `permanentRedirect` lanzan (fuera del `try`); en un route handler, `notFound()` responde 404. `Date.now()` no se llama dentro de un componente (regla `react-hooks/purity`: los módulos puros reciben `nowMs` con valor por defecto). Un `route.ts` solo exporta métodos HTTP y configuración. `pnpm build` no necesita variables nuevas: `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build`.
- Pruebas: `pnpm test:unit`, `pnpm test:db` (PostgreSQL 16 local en el puerto 54329, UTF-8/C, se resetea sola con el shim + todas las migraciones; `unaccent` está disponible en el PostgreSQL local y en Supabase), `pnpm lint`, `pnpm typecheck`, `pnpm build`. Antes de este hito pasan **993** pruebas (705 unitarias en 92 archivos + 288 de BD en 18 archivos); al terminar deben pasar **1120** (795 unitarias en 111 archivos + 325 de BD en 22 archivos).
- No hay claves reales de Supabase en el contenedor: **sin e2e**; al final hay una lista de comprobación manual para el usuario. Aplicar las migraciones y desplegar lo hace el controlador después, con confirmación del usuario (**primero las migraciones, luego el código**).
- Fuera del Hito 5A (no se construye): estadísticas y registro de platos vistos (5B); unir fichas duplicadas; dar el consentimiento comercial desde el panel; envíos comerciales (y su enlace de baja); restaurante de demostración, revisión legal y cambio de `DPA_VERSION` (Hito 6). `DPA_VERSION` **no cambia** (`'2026-11-borrador'`).
- Commits pequeños, uno por paso de «Commit». Mensajes en castellano.

---

## Decisiones de este plan (no estaban en el documento de decisiones)

1. **Dos migraciones**, cada una en dos tareas: `…0100` (búsqueda, registro y ficha) y `…0200` (anonimizar a mano; después, lo automático y la tarea horaria). La segunda tarea de cada una **añade** al final del archivo que creó la primera (todavía no está aplicado en ningún sitio).
2. **Las funciones de la ficha reciben solo el id del cliente** (como dicen las decisiones 12–16) y sacan el restaurante de la propia ficha con `lock_customer_for(p_customer_id, roles)`: primero lee el restaurante sin bloquear, comprueba el rol con `has_role` (sin permiso o sin ficha, `FORBIDDEN`, sin bloquear nada de otro restaurante) y después bloquea la fila (`for update`).
3. **`search_customers` es `SECURITY INVOKER`** (las RLS de `customers` hacen el resto) y devuelve `{"total", "customers"}`. El teléfono se busca por sus dígitos **desde 3** (sin el `+` o `00` del principio), para que «61» no saque a medio restaurante; `%` y `_` se buscan tal cual. «Sin visitas en 6 meses» = ni visita ni alta en los últimos 6 meses (`coalesce(last_visit_at, created_at)`); un cliente nuevo que aún no ha venido no sale. Desempate del orden: `search_text(name)`, `name collate "C"`, `id`. Una sola etiqueta y un solo filtro a la vez.
4. **Valores de la URL en castellano**: `tag=vip|habitual|problematico`, `filtro=consentimiento|no-shows|sin-visitas|anonimizados`, `orden=ultima-visita|nombre|visitas`, `pagina=N` (1–10 000). Lo que no se entiende (o llega repetido) vale lo de por defecto. La búsqueda se limpia de controles y se corta a 100 caracteres.
5. **Quitar el consentimiento de quien no lo tiene no hace nada** (ni entrada en el registro: un doble clic no duplica). **Editar la ficha no se anota** en el registro (la decisión 10 no lo incluye).
6. **«Una vez al día»**: `is_daily_jobs_hour(p_at)` = hora 3 de Madrid, que existe exactamente una vez cada día (también los de cambio de hora; se prueba). `run_hourly_jobs()` conserva su firma (una versión con parámetro haría ambigua la llamada `select public.run_hourly_jobs()` del job), mete lo diario en su propio bloque `begin … exception` (si falla, los recordatorios, cierres y limpieza se quedan hechos) y su resumen gana `"anonymized"` (null si no tocaba). `anonymize_inactive_customers(p_now default now())` recibe la hora para poder probar el límite exacto. La prueba del 4B que comparaba el resumen con `toEqual` pasa a `toMatchObject`.
7. **Exportar y descargar son formularios `POST`** a sus route handlers (no enlaces `GET`): otra web no puede dispararlos (las cookies de Supabase son `SameSite=Lax`) ni un prefetch. Si algo falla (también la anotación en el registro), no hay archivo: `303` de vuelta a la lista o a la ficha con `?aviso=error-exportar` / `?aviso=error-descarga`. FByte en soporte o un restaurante desactivado: 404.
8. **Nombres de archivo**: `clientes-<slug>-<AAAA-MM-DD>.csv` (con guiones: un archivo no admite «/»; la fecha, en la zona del restaurante) y `datos-cliente-<8 primeros caracteres del id>-<AAAA-MM-DD>.pdf` (sin el nombre del cliente).
9. **CSV**: además de `=`, `+`, `-` y `@`, también se protegen los campos que empiezan por tabulador o retorno de carro (OWASP); los teléfonos salen como en el panel (`612 34 56 78`; los extranjeros, con su `+` protegido); líneas `\r\n`.
10. **PDF** con Helvetica estándar (WinAnsi), como el del QR: tildes, eñes, «», · y € se ven; lo que WinAnsi no tiene (emojis, otros alfabetos) se quita con `toWinAnsi`. Pie «Página n de m». Las reservas se leen todas, por páginas de 1000 (límite de PostgREST); la ficha enseña las 100 últimas y lo dice.
11. **Registro, «Quién»**: la tarea automática → «Mesa (automático)»; alguien que ya no está en el equipo o cuya cuenta se borró (`actor_id` pasa a null) → «Alguien que ya no está en el equipo». FByte en soporte también ve el registro (la RLS lo permite, decisión 10).
12. **`ActionForm` mejora para todos sus formularios**: el botón queda `aria-disabled` mientras guarda (no `disabled`), no se envía dos veces y el resultado va a dos regiones (`role="alert"` y `aria-live`) siempre montadas (`NoticeBox` es el aviso sin rol).
13. **Confirmaciones** con un componente propio (`ConfirmAction`) que no anuncia nada: quien lo usa (`MarketingConsent`, `EraseCustomer`) tiene las regiones `aria-live` y sigue montado cuando la página se refresca tras la acción, así el aviso no se pierde.
14. **Nombre con marcas de dirección** (U+202A–202E, U+2066–2069) rechazado en Zod; la BD rechaza los controles C0/C1. Las fichas antiguas con controles en el nombre (el 4A no los filtraba) no se pueden guardar hasta corregir el nombre: el error lo dice.
15. **Carrera resuelta** en `20261202000200_clientes_anonimizar.sql`: si una reserva encuentra la ficha justo cuando se anonimiza, `upsert_customer` y `upsert_online_customer` crean una ficha nueva en vez de unirla a «Cliente anonimizado»; la tarea diaria vuelve a comprobar cada cliente ya bloqueado antes de anonimizarlo. Deshacer la cancelación de una reserva de un cliente anonimizado sigue siendo posible y no envía nada (`notify_customer = false`).
16. **El título de la política de cookies** vive en `COOKIE_POLICY_TITLE` (`src/lib/legal/cookies.ts`), no en los mensajes de la mini-web. Las páginas de FByte son estáticas, con `noindex`, y su pie también sale en `/panel` (la lista de restaurantes).
17. **`unaccent` en Supabase** tiene que quedar en el esquema `extensions` (la migración lo crea ahí); si el proyecto ya la tuviera en otro esquema, `docs/setup.md` explica moverla antes de aplicar.

---

## Estructura de archivos del Hito 5A

```
supabase/migrations/20261202000100_clientes.sql            unaccent + search_text, índice, customer_audit_log, search_customers,
                                                           update_customer, revoke_customer_marketing, log_customer_export/download
supabase/migrations/20261202000200_clientes_anonimizar.sql anonymize_customer, anonymize_inactive_customers, is_daily_jobs_hour,
                                                           run_hourly_jobs (nueva versión con lo diario)
tests/db/helpers.ts                                        (modificar) patchCustomer, customersSetup, auditEntries
tests/db/customers-search.test.ts · customers-edit.test.ts · customers-anonymize.test.ts · customers-retention.test.ts
tests/db/booking-jobs.test.ts                              (modificar) el resumen de run_hourly_jobs gana "anonymized"
src/lib/customers/list-params.ts (+test)                   ?q=&tag=&filtro=&orden=&pagina= ↔ parámetros; opciones de los desplegables
src/lib/customers/format.ts (+test)                        Fechas dd/mm/aaaa (y hora) en la zona del restaurante; plural
src/lib/customers/csv.ts (+test)                           CSV para Excel (BOM, ;, fórmulas protegidas) y nombre del archivo
src/lib/customers/data-document.ts (+test) · fixtures.ts   Apartados del PDF del derecho de acceso (modelo puro)
src/lib/customers/data-pdf.ts (+test)                      PDF A4 con pdf-lib (varias páginas, texto partido)
src/lib/customers/audit.ts (+test)                         Acciones del registro en castellano y «quién»
src/lib/customers/rows.ts (+test)                          Filas de la BD → objetos de la app (Zod); reservas que impiden borrar
src/lib/customers/data.ts (+test)                          Lecturas con la sesión del usuario (RLS), por páginas cuando hace falta
src/lib/customers/validation.ts (+test)                    Zod del formulario de la ficha
src/lib/db-errors.ts (+test)                               (modificar) DUPLICATE_PHONE, DUPLICATE_EMAIL, CUSTOMER_ANONYMIZED, HAS_UPCOMING_RESERVATIONS
src/lib/actions/customers.ts (+test)                       updateCustomer, revokeMarketing, anonymizeCustomer
src/app/panel/[restaurantId]/clientes/exportar/route.ts (+test)            POST: CSV con consentimiento comercial
src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.ts (+test)  POST: PDF con sus datos
src/lib/panel-nav.ts (+test)                               (modificar) «Clientes» entre «Reservas» y «Local»
src/components/customers/CustomersNav.tsx · CustomerBadges.tsx
src/app/panel/[restaurantId]/clientes/page.tsx (+test)     Lista
src/components/ui/Notice.tsx · src/components/forms/ActionForm.tsx   (modificar) NoticeBox; aria-disabled y regiones montadas
src/components/customers/CustomerForm.tsx
src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx (+test)  Ficha
src/components/customers/ConfirmAction.tsx · MarketingConsent.tsx · EraseCustomer.tsx
src/app/panel/[restaurantId]/reservas/[reservationId]/page.tsx       (modificar) el nombre del cliente enlaza a su ficha
src/app/panel/[restaurantId]/clientes/registro/page.tsx (+test)      Registro
src/lib/legal/cookies.ts (+test) · src/app/[slug]/cookies/page.tsx (+test)   Política de cookies del restaurante (6 idiomas)
src/components/public/PublicShell.tsx · MapEmbed.tsx · src/app/[slug]/page.tsx   (modificar) enlace en el pie y en el aviso del mapa
src/lib/legal/privacy.ts (+test)                           (modificar) el restaurante puede entregar y borrar los datos
src/config/brand.ts · src/lib/legal/fbyte.ts (+test)       Datos legales de FByte (PENDIENTE) y sus textos
src/components/legal/FbyteLegalLinks.tsx · FbyteLegalPage.tsx · src/app/legal/{aviso-legal,privacidad,cookies}/page.tsx (+pages.test)
src/app/(auth)/layout.tsx · src/app/invitacion/[token]/page.tsx · src/app/panel/[restaurantId]/layout.tsx · src/app/panel/page.tsx   (modificar) pie legal
docs/setup.md                                              (modificar) migraciones del 5A, unaccent, avisos, datos de FByte pendientes
```

---

### Task 1: Migración 1 (parte A): búsqueda sin acentos, registro de acciones y lista de clientes en la BD

**Files:**
- Create: `supabase/migrations/20261202000100_clientes.sql`
- Modify: `tests/db/helpers.ts`
- Create (prueba): `tests/db/customers-search.test.ts`

**Interfaces:**
- Consumes: Hitos 1–4B: `public.customers` (`name`, `phone`, `email`, `tags`, `visits_count`, `no_show_count`, `last_visit_at`, `marketing_opt_in`, `anonymized_at`, `created_at`; RLS de lectura para los miembros y FByte en soporte; sin escritura para `authenticated`), `public.is_member(uuid)`, `public.has_role(uuid, member_role[])`, `public.is_platform_admin()`; esquema `extensions` (existe en Supabase y en el shim); helpers de prueba `tx`, `as`, `asSuperuser`, `createUser`, `insertRestaurant`, `addMember`, `insertCustomer`, `expectDbError`, `pool`.
- Produces:
  - Extensión `unaccent` en `extensions` y `public.search_text(p_text text) → text` (immutable, `''` para null; `authenticated`).
  - Índice `customers_last_visit_idx (restaurant_id, last_visit_at desc nulls last)`.
  - Tipo `public.customer_audit_action` (`anonymized`, `auto_anonymized`, `exported_csv`, `downloaded_data`, `marketing_revoked`) y tabla `public.customer_audit_log(id, restaurant_id, customer_id, action, actor_id, rows, created_at)` con FK compuesta `(customer_id, restaurant_id)`, CHECK `customer_audit_log_shape_check` (CSV: sin cliente y con `rows`; el resto: con cliente y sin `rows`) y `customer_audit_log_rows_check`; RLS: `select` para `has_role(restaurant_id, '{admin}')` o FByte; nadie escribe.
  - `public.search_customers(p_restaurant_id uuid, p_query text, p_tag text, p_filter text, p_order text, p_page integer) → jsonb` `{"total": n, "customers": [{id, name, phone, email, tags, visits_count, no_show_count, last_visit_at, marketing_opt_in, anonymized_at}]}` (`SECURITY INVOKER`; `FORBIDDEN` / `INVALID_INPUT`; `p_filter` ∈ `marketing`, `no_shows`, `inactive`, `anonymized`; `p_order` ∈ `last_visit`, `name`, `visits`; 50 por página).
  - Helpers de prueba: `patchCustomer(c, customerId, patch)`, `customersSetup(c) → { a, b, admin, manager, staff, otherAdmin, fbyte }`, `type AuditEntry`, `auditEntries(c, restaurantId) → AuditEntry[]`.

Lee antes: `supabase/migrations/20261127000100_reservas.sql` (tabla `customers`, RLS y estilo), `supabase/tests/auth_shim.sql` (privilegios por defecto que hay que revocar), `tests/db/helpers.ts` y `tests/db/reservations.test.ts` (estilo de las pruebas).

`search_text` quita primero los acentos y después pasa a minúsculas: con el locale C de la BD de pruebas, `lower('Ñ')` no cambia, pero `unaccent` ya la ha dejado en `N`. El diccionario va cualificado (`'extensions.unaccent'::regdictionary`) para que la función sea inmutable y no dependa del `search_path`.

- [ ] **Step 1: Escribe las pruebas que fallan**

En `tests/db/helpers.ts`, sustituye:

````ts
    "insert into public.blocks (restaurant_id, table_id, starts_at, ends_at, reason) values ($1, $2, $3::timestamptz, $3::timestamptz + interval '3 hours', $4)",
    [restaurantId, tableId, startsAt, reason],
  );
}
````

por:

````ts
    "insert into public.blocks (restaurant_id, table_id, starts_at, ends_at, reason) values ($1, $2, $3::timestamptz, $3::timestamptz + interval '3 hours', $4)",
    [restaurantId, tableId, startsAt, reason],
  );
}

// Hito 5A ---------------------------------------------------------------------------------------------------------

/** Cambia columnas de un cliente a mano (como superusuario): etiquetas, contadores, consentimiento, fechas… */
export async function patchCustomer(c: pg.PoolClient, customerId: string, patch: Record<string, unknown>): Promise<void> {
  await asSuperuser(c);
  const keys = Object.keys(patch);
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  await c.query(`update public.customers set ${sets} where id = $1`, [customerId, ...keys.map((k) => patch[k])]);
}

/** Restaurante A (administrador, encargado y sala), B (su administrador) y una persona de FByte para el soporte. */
export async function customersSetup(c: pg.PoolClient) {
  const a = await insertRestaurant(c, { name: 'Rest A', slug: 'rest-a' });
  const b = await insertRestaurant(c, { name: 'Rest B', slug: 'rest-b' });
  const admin = await createUser(c, 'admin@example.com');
  const manager = await createUser(c, 'enc@example.com');
  const staff = await createUser(c, 'sala@example.com');
  const otherAdmin = await createUser(c, 'otro@example.com');
  const fbyte = await createUser(c, 'soporte@fbyte.es', { platformAdmin: true });
  await addMember(c, a, admin.id, 'admin');
  await addMember(c, a, manager.id, 'manager');
  await addMember(c, a, staff.id, 'staff');
  await addMember(c, b, otherAdmin.id, 'admin');
  return { a, b, admin, manager, staff, otherAdmin, fbyte };
}

export type AuditEntry = { customer_id: string | null; action: string; actor_id: string | null; rows: number | null };

/** Entradas del registro de un restaurante (como superusuario), de la más antigua a la más reciente. */
export async function auditEntries(c: pg.PoolClient, restaurantId: string): Promise<AuditEntry[]> {
  await asSuperuser(c);
  const { rows } = await c.query<AuditEntry>(
    `select customer_id, action::text as action, actor_id, rows
       from public.customer_audit_log where restaurant_id = $1 order by created_at, id`,
    [restaurantId],
  );
  return rows;
}
````


Crea `tests/db/customers-search.test.ts`:

````ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { as, asSuperuser, customersSetup, expectDbError, insertCustomer, patchCustomer, pool, tx, type TestUser } from './helpers';

afterAll(() => pool.end());

type Listed = { total: number; customers: { id: string; name: string; marketing_opt_in: boolean; anonymized_at: string | null }[] };

const SEARCH = 'select public.search_customers($1, $2, $3, $4, $5, $6) as r';

async function search(
  c: pg.PoolClient,
  user: TestUser,
  restaurantId: string,
  o: { q?: string; tag?: string | null; filter?: string | null; order?: string; page?: number } = {},
): Promise<Listed> {
  await as(c, user);
  const { rows } = await c.query(SEARCH, [restaurantId, o.q ?? '', o.tag ?? null, o.filter ?? null, o.order ?? 'last_visit', o.page ?? 1]);
  await asSuperuser(c);
  return rows[0].r as Listed;
}

const names = (l: Listed) => l.customers.map((x) => x.name);

describe('privilegios', () => {
  it('search_customers y search_text, para el panel; el registro: solo lectura para el panel y nada para anon', () =>
    tx(async (c) => {
      const fns: [string, Record<string, boolean>][] = [
        ['public.search_customers(uuid, text, text, text, text, integer)', { anon: false, authenticated: true, service_role: false }],
        ['public.search_text(text)', { anon: false, authenticated: true }],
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
      ] as const) {
        expect(
          (await c.query("select has_table_privilege($1, 'public.customer_audit_log', $2) as ok", [role, privilege])).rows[0].ok,
          `${role} ${privilege}`,
        ).toBe(ok);
      }
    }));

  it('el registro lo lee el Administrador (y FByte en soporte); Encargado, Sala y otro restaurante no ven nada', () =>
    tx(async (c) => {
      const { a, admin, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      const customer = await insertCustomer(c, a);
      await c.query("insert into public.customer_audit_log (restaurant_id, customer_id, action) values ($1, $2, 'marketing_revoked')", [a, customer]);
      for (const [user, n] of [
        [admin, 1],
        [fbyte, 1],
        [manager, 0],
        [staff, 0],
        [otherAdmin, 0],
      ] as const) {
        await as(c, user);
        expect((await c.query('select 1 from public.customer_audit_log')).rowCount, user.email).toBe(n);
      }
      await as(c, admin);
      await expectDbError(
        c,
        "insert into public.customer_audit_log (restaurant_id, customer_id, action) values ($1, $2, 'anonymized')",
        [a, customer],
        /permission denied/,
      );
      await as(c, null);
      await expectDbError(c, 'select 1 from public.customer_audit_log', [], /permission denied/);
    }));

  it('el registro no admite entradas mal formadas: CSV sin cliente y con número; el resto, con cliente y sin número', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const customer = await insertCustomer(c, a);
      const ins = 'insert into public.customer_audit_log (restaurant_id, customer_id, action, rows) values ($1, $2, $3, $4)';
      await expectDbError(c, ins, [a, customer, 'exported_csv', 3], /customer_audit_log_shape_check/);
      await expectDbError(c, ins, [a, null, 'exported_csv', null], /customer_audit_log_shape_check/);
      await expectDbError(c, ins, [a, null, 'anonymized', null], /customer_audit_log_shape_check/);
      await expectDbError(c, ins, [a, customer, 'downloaded_data', 1], /customer_audit_log_shape_check/);
      await expectDbError(c, ins, [a, null, 'exported_csv', -1], /customer_audit_log_rows_check/);
    }));
});

describe('search_customers', () => {
  it('los tres roles buscan en su restaurante (y FByte en soporte); otro restaurante, no', () =>
    tx(async (c) => {
      const { a, b, admin, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      await insertCustomer(c, a, { name: 'Ana', phone: '+34600000001' });
      await insertCustomer(c, b, { name: 'Berta', phone: '+34600000002' });
      for (const user of [admin, manager, staff, fbyte]) expect(names(await search(c, user, a)), user.email).toEqual(['Ana']);
      await as(c, otherAdmin);
      await expectDbError(c, SEARCH, [a, '', null, null, 'last_visit', 1], /FORBIDDEN/);
      await as(c, null);
      await expectDbError(c, SEARCH, [a, '', null, null, 'last_visit', 1], /permission denied/);
    }));

  it('busca sin mayúsculas ni acentos en el nombre y el email, y por dígitos en el teléfono', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      await insertCustomer(c, a, { name: 'José Núñez', phone: '+34612345678', email: 'pepe@example.com' });
      await insertCustomer(c, a, { name: 'Ana Ibáñez', phone: '+447700900123', email: 'ana@correo.es' });
      await insertCustomer(c, a, { name: '100% Paco_', phone: null, email: null });
      for (const [q, expected] of [
        ['jose', ['José Núñez']],
        ['NUÑEZ', ['José Núñez']],
        ['  ibanez ', ['Ana Ibáñez']],
        ['CORREO.ES', ['Ana Ibáñez']],
        ['612 34 56', ['José Núñez']],
        ['+34 612', ['José Núñez']],
        ['0044 7700', ['Ana Ibáñez']],
        ['%', ['100% Paco_']],
        ['_', ['100% Paco_']],
        ['nadie', []],
      ] as const) {
        expect(names(await search(c, admin, a, { q })).sort(), q).toEqual([...expected].sort());
      }
      // Con menos de 3 dígitos no se busca en los teléfonos (casi todos tendrían un 6).
      expect(names(await search(c, admin, a, { q: '61' }))).toEqual([]);
    }));

  it('filtros: etiqueta, consentimiento comercial, no-shows y sin visitas en 6 meses; los anonimizados, solo con su filtro', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const vip = await insertCustomer(c, a, { name: 'Vip', phone: '+34600000001' });
      const opted = await insertCustomer(c, a, { name: 'Con permiso', phone: '+34600000002' });
      const noShow = await insertCustomer(c, a, { name: 'Faltón', phone: '+34600000003' });
      const old = await insertCustomer(c, a, { name: 'Antiguo', phone: '+34600000004' });
      const recent = await insertCustomer(c, a, { name: 'Reciente', phone: '+34600000005' });
      const gone = await insertCustomer(c, a, { name: 'Cliente anonimizado', phone: null });
      await patchCustomer(c, vip, { tags: ['vip', 'regular'] });
      await patchCustomer(c, opted, { marketing_opt_in: true, marketing_opt_in_at: new Date().toISOString() });
      await patchCustomer(c, noShow, { no_show_count: 2 });
      await patchCustomer(c, old, { created_at: '2020-01-01T10:00:00Z', last_visit_at: '2020-06-01T20:00:00Z' });
      await patchCustomer(c, recent, { created_at: '2020-01-01T10:00:00Z', last_visit_at: new Date().toISOString() });
      await patchCustomer(c, gone, { anonymized_at: new Date().toISOString(), marketing_opt_in: false });
      expect(names(await search(c, admin, a, { tag: 'vip' }))).toEqual(['Vip']);
      expect(names(await search(c, admin, a, { tag: 'problem' }))).toEqual([]);
      expect(names(await search(c, admin, a, { filter: 'marketing' }))).toEqual(['Con permiso']);
      expect(names(await search(c, admin, a, { filter: 'no_shows' }))).toEqual(['Faltón']);
      expect(names(await search(c, admin, a, { filter: 'inactive' }))).toEqual(['Antiguo']);
      expect(names(await search(c, admin, a, { filter: 'anonymized' }))).toEqual(['Cliente anonimizado']);
      const all = await search(c, admin, a, { order: 'name' });
      expect(all.total).toBe(5);
      expect(names(all)).not.toContain('Cliente anonimizado');
    }));

  it('ordena por última visita (sin visita, al final), por nombre (sin acentos) o por visitas', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const carmen = await insertCustomer(c, a, { name: 'carmen', phone: '+34600000001' });
      const alvaro = await insertCustomer(c, a, { name: 'Álvaro', phone: '+34600000002' });
      const beatriz = await insertCustomer(c, a, { name: 'Beatriz', phone: '+34600000003' });
      await patchCustomer(c, carmen, { visits_count: 1, last_visit_at: '2026-01-10T20:00:00Z' });
      await patchCustomer(c, beatriz, { visits_count: 5, last_visit_at: '2025-12-01T20:00:00Z' });
      await patchCustomer(c, alvaro, { visits_count: 0 });
      expect(names(await search(c, admin, a))).toEqual(['carmen', 'Beatriz', 'Álvaro']);
      expect(names(await search(c, admin, a, { order: 'name' }))).toEqual(['Álvaro', 'Beatriz', 'carmen']);
      expect(names(await search(c, admin, a, { order: 'visits' }))).toEqual(['Beatriz', 'carmen', 'Álvaro']);
    }));

  it('50 por página, con el total', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      for (let i = 0; i < 55; i++) {
        await insertCustomer(c, a, { name: `Cliente ${String(i).padStart(2, '0')}`, phone: `+3460000${String(i).padStart(4, '0')}` });
      }
      const first = await search(c, admin, a, { order: 'name' });
      const second = await search(c, admin, a, { order: 'name', page: 2 });
      expect(first.total).toBe(55);
      expect(first.customers).toHaveLength(50);
      expect(names(first)[0]).toBe('Cliente 00');
      expect(names(second)).toEqual(['Cliente 50', 'Cliente 51', 'Cliente 52', 'Cliente 53', 'Cliente 54']);
      expect((await search(c, admin, a, { order: 'name', page: 3 })).customers).toEqual([]);
    }));

  it('rechaza página, etiqueta, filtro u orden desconocidos y búsquedas de más de 100 caracteres', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      await as(c, admin);
      for (const args of [
        [a, '', null, null, 'last_visit', 0],
        [a, '', null, null, 'last_visit', 10001],
        [a, '', 'gold', null, 'last_visit', 1],
        [a, '', null, 'todos', 'last_visit', 1],
        [a, '', null, null, 'random', 1],
        [a, 'x'.repeat(101), null, null, 'last_visit', 1],
      ]) {
        await expectDbError(c, SEARCH, args, /INVALID_INPUT/);
      }
    }));
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project db tests/db/customers-search.test.ts`
Expected: FAIL: `function public.search_customers(…) does not exist` / `relation "public.customer_audit_log" does not exist` (9 pruebas fallan).

- [ ] **Step 3: Escribe la migración**

Crea `supabase/migrations/20261202000100_clientes.sql`:

````sql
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
                      public.search_text(m.name), m.name collate "C", m.id) as pos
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
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project db tests/db/customers-search.test.ts`
Expected: `Tests  9 passed (9)`.

Run: `pnpm test:db`
Expected: `Tests  297 passed (297)` en 19 archivos (ninguna prueba anterior cambia).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261202000100_clientes.sql tests/db/helpers.ts tests/db/customers-search.test.ts
git commit -m "Clientes: búsqueda sin acentos, registro de acciones y lista buscada en la BD"
```

---

### Task 2: Migración 1 (parte B): editar la ficha, quitar el consentimiento y anotar exportaciones y descargas

**Files:**
- Modify: `supabase/migrations/20261202000100_clientes.sql` (se añade al final)
- Create (prueba): `tests/db/customers-edit.test.ts`

**Interfaces:**
- Consumes: Task 1 (`customer_audit_log`, `customer_audit_action`, helpers `customersSetup`, `patchCustomer`, `auditEntries`); índices únicos `customers_phone_key` y `customers_email_key` del 4A.
- Produces:
  - `public.log_customer_action(p_restaurant_id uuid, p_customer_id uuid, p_action customer_audit_action, p_actor_id uuid, p_rows integer) → void` (para nadie).
  - `public.lock_customer_for(p_customer_id uuid, p_roles member_role[]) → public.customers` (ficha bloqueada; sin permiso o sin ficha, `FORBIDDEN`; para nadie).
  - `public.update_customer(p_customer_id uuid, p_name text, p_phone text, p_email text, p_notes text, p_tags text[]) → void` (los tres roles; `INVALID_INPUT`, `DUPLICATE_PHONE`, `DUPLICATE_EMAIL`, `CUSTOMER_ANONYMIZED`; no toca el consentimiento).
  - `public.revoke_customer_marketing(p_customer_id uuid) → void` (los tres roles; anota `marketing_revoked` con el actor; sin consentimiento, nada).
  - `public.log_customer_export(p_restaurant_id uuid, p_rows integer) → void` y `public.log_customer_download(p_customer_id uuid) → void` (solo el Administrador; la descarga, no de una ficha anonimizada).

La segunda parte de la migración va **al final del mismo archivo** de la Task 1 (aún no está aplicado). Las comprobaciones de la BD son las mismas que hará Zod en la Task 9: nombre de 1 a 120 sin controles (`[\x01-\x1f\x7f-\x9f]`), teléfono E.164, email en minúsculas de hasta 254, notas de hasta 500 (sin controles salvo salto de línea y tabulador) y etiquetas de la lista. «No hay forma de dar el consentimiento» se prueba buscando en el catálogo cualquier función ejecutable por `authenticated` o `anon` con un argumento que hable de marketing.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `tests/db/customers-edit.test.ts`:

````ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asSuperuser,
  auditEntries,
  customersSetup,
  expectDbError,
  insertCustomer,
  patchCustomer,
  pool,
  tx,
  type TestUser,
} from './helpers';

afterAll(() => pool.end());

const UPDATE = 'select public.update_customer($1, $2, $3, $4, $5, $6)';
const REVOKE = 'select public.revoke_customer_marketing($1)';
const EXPORT = 'select public.log_customer_export($1, $2)';
const DOWNLOAD = 'select public.log_customer_download($1)';

async function customerRow(c: pg.PoolClient, id: string) {
  await asSuperuser(c);
  return (
    await c.query(
      'select name, phone, email, notes, tags, marketing_opt_in, marketing_opt_in_at, anonymized_at from public.customers where id = $1',
      [id],
    )
  ).rows[0];
}

async function call(c: pg.PoolClient, user: TestUser, sql: string, params: unknown[]): Promise<void> {
  await as(c, user);
  await c.query(sql, params);
  await asSuperuser(c);
}

describe('privilegios', () => {
  it('las del panel, solo para usuarios autenticados; las auxiliares, para nadie', () =>
    tx(async (c) => {
      const expectations: [string, Record<string, boolean>][] = [
        ['public.update_customer(uuid, text, text, text, text, text[])', { anon: false, authenticated: true, service_role: false }],
        ['public.revoke_customer_marketing(uuid)', { anon: false, authenticated: true, service_role: false }],
        ['public.log_customer_export(uuid, integer)', { anon: false, authenticated: true, service_role: false }],
        ['public.log_customer_download(uuid)', { anon: false, authenticated: true, service_role: false }],
        [
          'public.log_customer_action(uuid, uuid, public.customer_audit_action, uuid, integer)',
          { anon: false, authenticated: false, service_role: false },
        ],
        ['public.lock_customer_for(uuid, public.member_role[])', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of expectations) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
    }));

  it('nadie del panel escribe en customers directamente', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await as(c, admin);
      await expectDbError(c, 'update public.customers set marketing_opt_in = true where id = $1', [id], /permission denied/);
      await expectDbError(c, 'update public.customers set name = $2 where id = $1', [id, 'Otro'], /permission denied/);
      await expectDbError(c, 'delete from public.customers where id = $1', [id], /permission denied/);
    }));

  it('no hay forma de dar el consentimiento comercial desde el panel ni desde fuera', () =>
    tx(async (c) => {
      const { rows } = await c.query(`
        select p.oid::regprocedure::text as fn
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and exists (select 1 from unnest(coalesce(p.proargnames, '{}')) a where a ilike '%marketing%')
           and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`);
      // La única que lo recibe es create_public_reservation, y es solo de service_role (la reserva online).
      expect(rows).toEqual([]);
    }));
});

describe('update_customer', () => {
  it('Sala edita nombre, teléfono, email, notas y etiquetas (normalizados) sin tocar el consentimiento', () =>
    tx(async (c) => {
      const { a, staff } = await customersSetup(c);
      const id = await insertCustomer(c, a, { name: 'Ana', phone: '+34600000001', email: 'ana@example.com' });
      await patchCustomer(c, id, { marketing_opt_in: true, marketing_opt_in_at: '2026-11-30T10:00:00Z' });
      await call(c, staff, UPDATE, [id, '  Ana García ', '+34611111111', ' ANA.G@Example.com ', 'Mesa junto a la ventana.\nSin gluten\tsiempre.', ['regular', 'vip', 'vip']]);
      expect(await customerRow(c, id)).toMatchObject({
        name: 'Ana García',
        phone: '+34611111111',
        email: 'ana.g@example.com',
        notes: 'Mesa junto a la ventana.\nSin gluten\tsiempre.',
        tags: ['vip', 'regular'],
        marketing_opt_in: true,
      });
      expect((await customerRow(c, id)).marketing_opt_in_at.toISOString()).toBe('2026-11-30T10:00:00.000Z');
      // Vacíos: sin teléfono, sin email, sin notas y sin etiquetas.
      await call(c, staff, UPDATE, [id, 'Ana', ' ', '', '  ', []]);
      expect(await customerRow(c, id)).toMatchObject({ name: 'Ana', phone: null, email: null, notes: null, tags: [] });
      // Editar no deja nada en el registro.
      expect(await auditEntries(c, a)).toEqual([]);
    }));

  it('otro restaurante, FByte en soporte, una ficha que no existe y anon: no', () =>
    tx(async (c) => {
      const { a, otherAdmin, fbyte } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      for (const user of [otherAdmin, fbyte]) {
        await as(c, user);
        await expectDbError(c, UPDATE, [id, 'X', null, null, null, []], /FORBIDDEN/);
      }
      await expectDbError(c, UPDATE, ['00000000-0000-4000-8000-000000000000', 'X', null, null, null, []], /FORBIDDEN/);
      await as(c, null);
      await expectDbError(c, UPDATE, [id, 'X', null, null, null, []], /permission denied/);
      expect((await customerRow(c, id)).name).toBe('Ana García');
    }));

  it('teléfono o email de otra ficha del restaurante: DUPLICATE_PHONE / DUPLICATE_EMAIL; de otro restaurante, sí', () =>
    tx(async (c) => {
      const { a, b, manager } = await customersSetup(c);
      const ana = await insertCustomer(c, a, { name: 'Ana', phone: '+34600000001', email: 'ana@example.com' });
      await insertCustomer(c, a, { name: 'Luis', phone: '+34600000002', email: 'luis@example.com' });
      await insertCustomer(c, b, { name: 'Berta', phone: '+34600000003', email: 'berta@example.com' });
      await as(c, manager);
      await expectDbError(c, UPDATE, [ana, 'Ana', '+34600000002', null, null, []], /DUPLICATE_PHONE/);
      await expectDbError(c, UPDATE, [ana, 'Ana', null, 'LUIS@example.com', null, []], /DUPLICATE_EMAIL/);
      await c.query(UPDATE, [ana, 'Ana', '+34600000001', 'ana@example.com', null, []]);
      await c.query(UPDATE, [ana, 'Ana', '+34600000003', 'berta@example.com', null, []]);
      expect(await customerRow(c, ana)).toMatchObject({ phone: '+34600000003', email: 'berta@example.com' });
    }));

  it('rechaza datos no válidos y caracteres de control (en las notas valen salto de línea y tabulador)', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await as(c, admin);
      for (const args of [
        ['', null, null, null, []],
        ['x'.repeat(121), null, null, null, []],
        ['Ana\u0007', null, null, null, []],
        ['Ana\u0085', null, null, null, []],
        ['Ana', '612345678', null, null, []],
        ['Ana', null, 'no-es-un-email', null, []],
        ['Ana', null, `${'x'.repeat(250)}@a.es`, null, []],
        ['Ana', null, null, 'x'.repeat(501), []],
        ['Ana', null, null, 'Hola\u001b', []],
        ['Ana', null, null, 'Línea\r\nOtra', []],
        ['Ana', null, null, null, ['gold']],
        ['Ana', null, null, null, ['vip', null]],
      ]) {
        await expectDbError(c, UPDATE, [id, ...args], /INVALID_INPUT/);
      }
      await c.query(UPDATE, [id, 'Ana', null, null, `${'x'.repeat(498)}\n\t`, null]);
    }));

  it('una ficha anonimizada no se edita', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a, { name: 'Cliente anonimizado', phone: null });
      await patchCustomer(c, id, { anonymized_at: new Date().toISOString() });
      await as(c, admin);
      await expectDbError(c, UPDATE, [id, 'Ana', null, null, null, []], /CUSTOMER_ANONYMIZED/);
    }));
});

describe('revoke_customer_marketing', () => {
  it('Sala lo quita (sin fecha) y queda anotado con quién; la segunda vez no hace nada', () =>
    tx(async (c) => {
      const { a, staff } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { marketing_opt_in: true, marketing_opt_in_at: new Date().toISOString() });
      await call(c, staff, REVOKE, [id]);
      expect(await customerRow(c, id)).toMatchObject({ marketing_opt_in: false, marketing_opt_in_at: null });
      await call(c, staff, REVOKE, [id]);
      expect(await customerRow(c, id)).toMatchObject({ marketing_opt_in: false });
      expect(await auditEntries(c, a)).toEqual([{ customer_id: id, action: 'marketing_revoked', actor_id: staff.id, rows: null }]);
    }));

  it('otro restaurante y FByte en soporte: no; anonimizada: CUSTOMER_ANONYMIZED', () =>
    tx(async (c) => {
      const { a, admin, otherAdmin, fbyte } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { marketing_opt_in: true, marketing_opt_in_at: new Date().toISOString() });
      for (const user of [otherAdmin, fbyte]) {
        await as(c, user);
        await expectDbError(c, REVOKE, [id], /FORBIDDEN/);
      }
      await patchCustomer(c, id, { anonymized_at: new Date().toISOString() });
      await as(c, admin);
      await expectDbError(c, REVOKE, [id], /CUSTOMER_ANONYMIZED/);
      expect((await customerRow(c, id)).marketing_opt_in).toBe(true);
    }));
});

describe('log_customer_export y log_customer_download', () => {
  it('el Administrador anota la exportación (cuántos, sin cliente) y la descarga (con cliente)', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await call(c, admin, EXPORT, [a, 12]);
      await call(c, admin, DOWNLOAD, [id]);
      const entries = await auditEntries(c, a);
      expect(entries).toHaveLength(2);
      expect(entries).toContainEqual({ customer_id: null, action: 'exported_csv', actor_id: admin.id, rows: 12 });
      expect(entries).toContainEqual({ customer_id: id, action: 'downloaded_data', actor_id: admin.id, rows: null });
    }));

  it('Encargado, Sala, otro restaurante y FByte en soporte: no; ni números negativos ni fichas anonimizadas', () =>
    tx(async (c) => {
      const { a, admin, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      for (const user of [manager, staff, otherAdmin, fbyte]) {
        await as(c, user);
        await expectDbError(c, EXPORT, [a, 1], /FORBIDDEN/);
        await expectDbError(c, DOWNLOAD, [id], /FORBIDDEN/);
      }
      await as(c, admin);
      await expectDbError(c, EXPORT, [a, -1], /INVALID_INPUT/);
      await patchCustomer(c, id, { anonymized_at: new Date().toISOString() });
      await as(c, admin);
      await expectDbError(c, DOWNLOAD, [id], /CUSTOMER_ANONYMIZED/);
      expect(await auditEntries(c, a)).toEqual([]);
    }));

  it('el registro no guarda datos personales: solo ids, la acción, el número y la fecha', () =>
    tx(async (c) => {
      const { rows } = await c.query(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'customer_audit_log' order by ordinal_position",
      );
      expect(rows.map((r) => r.column_name)).toEqual(['id', 'restaurant_id', 'customer_id', 'action', 'actor_id', 'rows', 'created_at']);
    }));
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project db tests/db/customers-edit.test.ts`
Expected: FAIL: `function public.update_customer(…) does not exist` (y las demás funciones nuevas): 10 fallan; pasan las 3 que no las llaman (escritura directa en `customers`, catálogo sin forma de dar el consentimiento y columnas del registro).

- [ ] **Step 3: Añade las funciones a la migración**

Añade al final de `supabase/migrations/20261202000100_clientes.sql`:

````sql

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
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project db tests/db/customers-edit.test.ts tests/db/customers-search.test.ts`
Expected: `Tests  22 passed (22)`.

Run: `pnpm test:db`
Expected: `Tests  310 passed (310)` en 20 archivos.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261202000100_clientes.sql tests/db/customers-edit.test.ts
git commit -m "Clientes: editar la ficha, quitar el consentimiento y anotar exportaciones y descargas"
```

---

### Task 3: Migración 2 (parte A): «Borrar sus datos» (anonimizar a mano)

**Files:**
- Create: `supabase/migrations/20261202000200_clientes_anonimizar.sql`
- Create (prueba): `tests/db/customers-anonymize.test.ts`

**Interfaces:**
- Consumes: Tasks 1–2 (`lock_customer_for`, `log_customer_action`, `customer_audit_log`); `public.reservations` (`contact_email`, `contact_phone`, `notes`, `internal_notes`, `manage_token_hash`, `notify_customer`, `privacy_accepted_at`), `public.email_outbox` (`status`, `last_error`), `public.get_public_reservation(text, text)` del 4B; helpers `fakeTokenHash`, `insertReservation`, `asServiceRole`.
- Produces:
  - `public.anonymize_customer_data(p_restaurant_id uuid, p_customer_id uuid) → void` (ficha: `name = 'Cliente anonimizado'`, email, teléfono, notas a null, `tags = '{}'`, sin consentimiento, `anonymized_at = now()`; sus reservas: sin contacto, notas, notas internas ni huella del enlace y `notify_customer = false`; su cola `pending`/`sending`/`failed` → `skipped` con `last_error = 'ANONYMIZED'`; para nadie).
  - `public.customer_has_upcoming(p_restaurant_id uuid, p_customer_id uuid, p_now timestamptz) → boolean` (pendientes o confirmadas que empiezan después de `p_now`, o en mesa; para nadie).
  - `public.anonymize_customer(p_customer_id uuid) → void` (solo el Administrador; `HAS_UPCOMING_RESERVATIONS`, `CUSTOMER_ANONYMIZED`; anota `anonymized` con el actor; `authenticated`).

Lee antes: `supabase/migrations/20261128000100_reserva_online.sql` (trigger `reservations_enqueue_emails`: al poner `notify_customer = false` sin cambiar estado, hora ni personas no anota nada) y `20261128000300_reserva_enlace_panel.sql` (`reservation_by_token`: sin `manage_token_hash`, el enlace ya no encuentra la reserva).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `tests/db/customers-anonymize.test.ts`:

````ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asServiceRole,
  asSuperuser,
  auditEntries,
  customersSetup,
  expectDbError,
  fakeTokenHash,
  insertCustomer,
  insertReservation,
  patchCustomer,
  pool,
  tx,
  type ReservationStatus,
} from './helpers';

afterAll(() => pool.end());

const ANONYMIZE = 'select public.anonymize_customer($1)';
const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();

/** Ana, con todos sus datos, consentimiento, contadores y una reserva pasada con contacto, notas, enlace y avisos. */
async function fullCustomer(c: pg.PoolClient, restaurantId: string) {
  const id = await insertCustomer(c, restaurantId, { name: 'Ana García', phone: '+34612345678', email: 'ana@example.com' });
  await patchCustomer(c, id, {
    notes: 'Le gusta la mesa del fondo.',
    tags: ['vip', 'regular'],
    marketing_opt_in: true,
    marketing_opt_in_at: '2026-01-10T10:00:00Z',
    visits_count: 3,
    no_show_count: 1,
    cancel_count: 2,
    last_visit_at: '2026-06-01T19:00:00Z',
  });
  const reservation = await insertReservation(c, restaurantId, {
    startsAt: at(-30),
    status: 'completed',
    source: 'online',
    customerId: id,
    notifyCustomer: true,
    tokenHash: fakeTokenHash(1),
    contactEmail: 'ana.reserva@example.com',
    contactPhone: '+34699999999',
  });
  await c.query(
    `update public.reservations set notes = 'Cumpleaños', internal_notes = 'Pidió tarta', privacy_accepted_at = now() - interval '31 days'
      where id = $1`,
    [reservation],
  );
  return { id, reservation };
}

async function outbox(c: pg.PoolClient, restaurantId: string, reservationId: string, status: string, kind = 'customer_confirmed'): Promise<string> {
  await asSuperuser(c);
  const { rows } = await c.query(
    'insert into public.email_outbox (restaurant_id, reservation_id, kind, status) values ($1, $2, $3, $4) returning id',
    [restaurantId, reservationId, kind, status],
  );
  return rows[0].id;
}

describe('privilegios', () => {
  it('borrar, para usuarios autenticados (dentro, solo el Administrador); las auxiliares, para nadie', () =>
    tx(async (c) => {
      const expectations: [string, Record<string, boolean>][] = [
        ['public.anonymize_customer(uuid)', { anon: false, authenticated: true, service_role: false }],
        ['public.anonymize_customer_data(uuid, uuid)', { anon: false, authenticated: false, service_role: false }],
        ['public.customer_has_upcoming(uuid, uuid, timestamp with time zone)', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of expectations) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
    }));

  it('Encargado, Sala, otro restaurante y FByte en soporte no anonimizan; anon tampoco', () =>
    tx(async (c) => {
      const { a, manager, staff, otherAdmin, fbyte } = await customersSetup(c);
      const { id } = await fullCustomer(c, a);
      for (const user of [manager, staff, otherAdmin, fbyte]) {
        await as(c, user);
        await expectDbError(c, ANONYMIZE, [id], /FORBIDDEN/);
      }
      await as(c, null);
      await expectDbError(c, ANONYMIZE, [id], /permission denied/);
      await asSuperuser(c);
      expect((await c.query('select anonymized_at from public.customers where id = $1', [id])).rows[0].anonymized_at).toBeNull();
    }));
});

describe('anonymize_customer', () => {
  it('borra los datos de la ficha y deja los contadores; lo anota con quién', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id } = await fullCustomer(c, a);
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await asSuperuser(c);
      const row = (await c.query('select * from public.customers where id = $1', [id])).rows[0];
      expect(row).toMatchObject({
        name: 'Cliente anonimizado',
        email: null,
        phone: null,
        notes: null,
        tags: [],
        marketing_opt_in: false,
        marketing_opt_in_at: null,
        visits_count: 3,
        no_show_count: 1,
        cancel_count: 2,
      });
      expect(row.anonymized_at).not.toBeNull();
      expect(row.last_visit_at.toISOString()).toBe('2026-06-01T19:00:00.000Z');
      expect(await auditEntries(c, a)).toEqual([{ customer_id: id, action: 'anonymized', actor_id: admin.id, rows: null }]);
    }));

  it('sus reservas se quedan sin contacto, notas ni enlace, y sin avisos; las de otros clientes, intactas', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id, reservation } = await fullCustomer(c, a);
      const other = await insertReservation(c, a, {
        startsAt: at(-20),
        status: 'completed',
        source: 'online',
        customerId: await insertCustomer(c, a, { name: 'Luis', phone: '+34600000002' }),
        notifyCustomer: true,
        tokenHash: fakeTokenHash(2),
        contactEmail: 'luis@example.com',
      });
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await asSuperuser(c);
      const r = (await c.query('select * from public.reservations where id = $1', [reservation])).rows[0];
      expect(r).toMatchObject({
        contact_email: null,
        contact_phone: null,
        notes: null,
        internal_notes: null,
        manage_token_hash: null,
        notify_customer: false,
        status: 'completed',
        party_size: 2,
        source: 'online',
        customer_id: id,
      });
      expect(r.privacy_accepted_at).not.toBeNull();
      expect((await c.query('select contact_email, manage_token_hash from public.reservations where id = $1', [other])).rows[0]).toEqual({
        contact_email: 'luis@example.com',
        manage_token_hash: fakeTokenHash(2),
      });
    }));

  it('el enlace del email deja de funcionar', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id } = await fullCustomer(c, a);
      await asServiceRole(c);
      expect((await c.query("select public.get_public_reservation('rest-a', $1) as r", [fakeTokenHash(1)])).rows[0].r).not.toBeNull();
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await asServiceRole(c);
      expect((await c.query("select public.get_public_reservation('rest-a', $1) as r", [fakeTokenHash(1)])).rows[0].r).toBeNull();
    }));

  it('sus emails por enviar (pendientes, enviándose o fallidos) se descartan; los enviados se quedan; no se anota ninguno nuevo', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id, reservation } = await fullCustomer(c, a);
      const pending = await outbox(c, a, reservation, 'pending');
      const sending = await outbox(c, a, reservation, 'sending', 'customer_modified');
      const failed = await outbox(c, a, reservation, 'failed', 'customer_cancelled');
      const sent = await outbox(c, a, reservation, 'sent', 'customer_pending');
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await asSuperuser(c);
      const rows = (await c.query('select id, status::text, last_error from public.email_outbox where reservation_id = $1', [reservation])).rows;
      expect(rows).toHaveLength(4);
      expect(Object.fromEntries(rows.map((r) => [r.id, [r.status, r.last_error]]))).toEqual({
        [pending]: ['skipped', 'ANONYMIZED'],
        [sending]: ['skipped', 'ANONYMIZED'],
        [failed]: ['skipped', 'ANONYMIZED'],
        [sent]: ['sent', null],
      });
    }));

  it('no se puede con reservas pendientes o confirmadas por delante, ni en mesa; sí con pasadas o canceladas', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const cases: [ReservationStatus, number, boolean][] = [
        ['pending', 2, false],
        ['confirmed', 2, false],
        ['seated', -0.01, false],
        ['pending', -2, true],
        ['confirmed', -2, true],
        ['cancelled_customer', 2, true],
        ['cancelled_restaurant', 2, true],
        ['rejected', 2, true],
        ['no_show', -2, true],
        ['completed', -2, true],
      ];
      for (const [i, [status, days, ok]] of cases.entries()) {
        const id = await insertCustomer(c, a, { name: `Cliente ${i}`, phone: `+3460000010${i}` });
        await insertReservation(c, a, { startsAt: at(days), status, customerId: id });
        await as(c, admin);
        if (ok) await c.query(ANONYMIZE, [id]);
        else await expectDbError(c, ANONYMIZE, [id], /HAS_UPCOMING_RESERVATIONS/);
        await asSuperuser(c);
        const anonymized = (await c.query('select anonymized_at from public.customers where id = $1', [id])).rows[0].anonymized_at;
        expect(anonymized !== null, `${status} ${days}`).toBe(ok);
      }
    }));

  it('una ficha ya anonimizada: CUSTOMER_ANONYMIZED (y no se anota dos veces)', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const { id } = await fullCustomer(c, a);
      await as(c, admin);
      await c.query(ANONYMIZE, [id]);
      await expectDbError(c, ANONYMIZE, [id], /CUSTOMER_ANONYMIZED/);
      expect(await auditEntries(c, a)).toHaveLength(1);
    }));
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project db tests/db/customers-anonymize.test.ts`
Expected: FAIL: `function public.anonymize_customer(uuid) does not exist` (8 pruebas fallan).

- [ ] **Step 3: Escribe la migración**

Crea `supabase/migrations/20261202000200_clientes_anonimizar.sql`:

````sql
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
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project db tests/db/customers-anonymize.test.ts`
Expected: `Tests  8 passed (8)`.

Run: `pnpm test:db`
Expected: `Tests  318 passed (318)` en 21 archivos.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261202000200_clientes_anonimizar.sql tests/db/customers-anonymize.test.ts
git commit -m "Clientes: borrar los datos de un cliente (anonimizar) sin tocar sus reservas"
```

---

### Task 4: Migración 2 (parte B): anonimización automática a los 3 años, una vez al día, desde la tarea horaria

**Files:**
- Modify: `supabase/migrations/20261202000200_clientes_anonimizar.sql` (se añade al final)
- Create (prueba): `tests/db/customers-retention.test.ts`
- Modify (prueba): `tests/db/booking-jobs.test.ts`

**Interfaces:**
- Consumes: Task 3 (`anonymize_customer_data`, `customer_has_upcoming`), Task 2 (`log_customer_action`); `public.run_hourly_jobs()` de `20261128000400_emails_tareas.sql` (su cuerpo se copia tal cual).
- Produces:
  - `public.anonymize_inactive_customers(p_now timestamptz default now()) → integer` (los no anonimizados sin alta ni reservas desde `p_now − 3 años` y sin reservas por delante; anota `auto_anonymized` sin actor; borra del registro lo anterior a `p_now − 3 años`; solo `service_role`).
  - `public.is_daily_jobs_hour(p_at timestamptz) → boolean` (hora 3 en `Europe/Madrid`; para nadie).
  - `public.run_hourly_jobs() → jsonb`: igual que en el 4B y, si `is_daily_jobs_hour(now())`, llama a `anonymize_inactive_customers(now())` en un bloque aislado; el resumen gana `"anonymized"` (número, o null si no tocaba o falló).

Lee antes `supabase/migrations/20261128000400_emails_tareas.sql` (la función `run_hourly_jobs` y sus privilegios) y `tests/db/booking-jobs.test.ts` (sus pruebas).

`run_hourly_jobs()` mantiene su nombre y su firma: el job `mesa-hourly` ejecuta `select public.run_hourly_jobs()`, y otra versión con un parámetro por defecto la haría ambigua. `create or replace` conserva sus privilegios; el `revoke` final solo lo deja escrito. El job de pg_cron **no** se toca. Lo diario corre en la ejecución de las 03:07 de Madrid: esa hora existe una vez cada día, también el último domingo de marzo (de 02:00 se salta a 03:00) y el de octubre (las 02:xx se repiten, las 03:xx no); la prueba lo recorre hora a hora. Para probar `run_hourly_jobs` sea la hora que sea, la prueba compara en la misma transacción su resumen con `is_daily_jobs_hour(now())`. El límite de los 3 años se prueba con instantes calculados en PostgreSQL (`now() - interval '3 years'` como texto: un `Date` de JS perdería los microsegundos y movería el límite).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `tests/db/customers-retention.test.ts`:

````ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  as,
  asServiceRole,
  asSuperuser,
  auditEntries,
  customersSetup,
  expectDbError,
  fakeTokenHash,
  insertCustomer,
  insertReservation,
  patchCustomer,
  pool,
  tx,
} from './helpers';

afterAll(() => pool.end());

/**
 * Instante relativo al now() de la transacción (igual en toda ella): '3 years', '3 years 1 second'… Como texto de
 * PostgreSQL, con sus microsegundos (un Date de JS los perdería y movería el límite).
 */
async function ago(c: pg.PoolClient, interval: string): Promise<string> {
  return (await c.query('select (now() - $1::interval)::text as t', [interval])).rows[0].t as string;
}

async function anonymizeInactive(c: pg.PoolClient): Promise<number> {
  await asServiceRole(c);
  const n = (await c.query('select public.anonymize_inactive_customers() as n')).rows[0].n as number;
  await asSuperuser(c);
  return n;
}

async function isAnonymized(c: pg.PoolClient, id: string): Promise<boolean> {
  await asSuperuser(c);
  return (await c.query('select anonymized_at from public.customers where id = $1', [id])).rows[0].anonymized_at !== null;
}

describe('privilegios', () => {
  it('la anonimización automática, solo service_role; la hora diaria y la tarea horaria, nadie', () =>
    tx(async (c) => {
      const expectations: [string, Record<string, boolean>][] = [
        ['public.anonymize_inactive_customers(timestamp with time zone)', { anon: false, authenticated: false, service_role: true }],
        ['public.is_daily_jobs_hour(timestamp with time zone)', { anon: false, authenticated: false, service_role: false }],
        ['public.run_hourly_jobs()', { anon: false, authenticated: false, service_role: false }],
      ];
      for (const [fn, roles] of expectations) {
        for (const [role, ok] of Object.entries(roles)) {
          expect((await c.query("select has_function_privilege($1, $2, 'execute') as ok", [role, fn])).rows[0].ok, `${role} ${fn}`).toBe(ok);
        }
      }
    }));

  it('un usuario del panel no la puede lanzar', () =>
    tx(async (c) => {
      const { admin } = await customersSetup(c);
      await as(c, admin);
      await expectDbError(c, 'select public.anonymize_inactive_customers()', [], /permission denied/);
    }));
});

describe('anonymize_inactive_customers', () => {
  it('justo a los 3 años no; un segundo más, sí (por alta o por la última reserva); con reserva por delante, no', () =>
    tx(async (c) => {
      const { a, b } = await customersSetup(c);
      const exact = await insertCustomer(c, a, { name: 'Justo 3 años', phone: '+34600000001' });
      await patchCustomer(c, exact, { created_at: await ago(c, '3 years') });
      const older = await insertCustomer(c, a, { name: 'Sin reservas', phone: '+34600000002' });
      await patchCustomer(c, older, { created_at: await ago(c, '3 years 1 second') });
      const lastBooking = await insertCustomer(c, a, { name: 'Reservó justo hace 3 años', phone: '+34600000003' });
      await patchCustomer(c, lastBooking, { created_at: await ago(c, '5 years') });
      await insertReservation(c, a, { startsAt: await ago(c, '3 years'), status: 'completed', customerId: lastBooking });
      const oldBooking = await insertCustomer(c, a, { name: 'Reservó hace más', phone: '+34600000004' });
      await patchCustomer(c, oldBooking, { created_at: await ago(c, '5 years') });
      const oldReservation = await insertReservation(c, a, {
        startsAt: await ago(c, '3 years 1 second'),
        status: 'completed',
        source: 'online',
        customerId: oldBooking,
        notifyCustomer: true,
        tokenHash: fakeTokenHash(1),
        contactEmail: 'viejo@example.com',
      });
      const upcoming = await insertCustomer(c, a, { name: 'Vuelve el mes que viene', phone: '+34600000005' });
      await patchCustomer(c, upcoming, { created_at: await ago(c, '5 years') });
      await insertReservation(c, a, { startsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), customerId: upcoming });
      const otherRestaurant = await insertCustomer(c, b, { name: 'De B', phone: '+34600000006' });
      await patchCustomer(c, otherRestaurant, { created_at: await ago(c, '4 years') });

      expect(await anonymizeInactive(c)).toBe(3);
      for (const [id, expected] of [
        [exact, false],
        [older, true],
        [lastBooking, false],
        [oldBooking, true],
        [upcoming, false],
        [otherRestaurant, true],
      ] as const) {
        expect(await isAnonymized(c, id), id).toBe(expected);
      }
      // Lo mismo que «Borrar sus datos»: ficha y reservas sin datos personales.
      expect((await c.query('select name, phone from public.customers where id = $1', [oldBooking])).rows[0]).toEqual({
        name: 'Cliente anonimizado',
        phone: null,
      });
      expect((await c.query('select contact_email, manage_token_hash from public.reservations where id = $1', [oldReservation])).rows[0]).toEqual({
        contact_email: null,
        manage_token_hash: null,
      });
      // Anotado sin actor, uno por cliente y en su restaurante.
      expect((await auditEntries(c, a)).sort((x, y) => String(x.customer_id).localeCompare(String(y.customer_id)))).toEqual(
        [older, oldBooking].sort().map((id) => ({ customer_id: id, action: 'auto_anonymized', actor_id: null, rows: null })),
      );
      expect(await auditEntries(c, b)).toEqual([{ customer_id: otherRestaurant, action: 'auto_anonymized', actor_id: null, rows: null }]);
      // La segunda vez no hay nadie más (los ya anonimizados no cuentan).
      expect(await anonymizeInactive(c)).toBe(0);
      expect(await auditEntries(c, a)).toHaveLength(2);
    }));

  it('un cliente con una reserva en mesa no se anonimiza aunque sea antigua', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { created_at: await ago(c, '5 years') });
      await insertReservation(c, a, { startsAt: await ago(c, '4 years'), status: 'seated', customerId: id });
      expect(await anonymizeInactive(c)).toBe(0);
      expect(await isAnonymized(c, id)).toBe(false);
    }));

  it('borra del registro las entradas de más de 3 años (las de justo 3 años se quedan)', () =>
    tx(async (c) => {
      const { a, admin } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      const ins = "insert into public.customer_audit_log (restaurant_id, customer_id, action, actor_id, created_at) values ($1, $2, 'downloaded_data', $3, $4)";
      await c.query(ins, [a, id, admin.id, await ago(c, '3 years 1 second')]);
      await c.query(ins, [a, id, admin.id, await ago(c, '3 years')]);
      await c.query(ins, [a, id, admin.id, await ago(c, '1 day')]);
      await anonymizeInactive(c);
      const left = await c.query(
        `select created_at = now() - interval '3 years' as three_years, created_at = now() - interval '1 day' as yesterday
           from public.customer_audit_log where restaurant_id = $1 order by created_at`,
        [a],
      );
      expect(left.rows).toEqual([
        { three_years: true, yesterday: false },
        { three_years: false, yesterday: true },
      ]);
    }));
});

describe('una vez al día, en la tarea horaria', () => {
  it('la ejecución de las 03:07 de Madrid toca una sola vez cada día, también los días de cambio de hora', () =>
    tx(async (c) => {
      const { rows } = await c.query(`
        select (t at time zone 'Europe/Madrid')::date::text as day, count(*) filter (where public.is_daily_jobs_hour(t))::int as n,
               min(t) filter (where public.is_daily_jobs_hour(t)) as at
          from generate_series($1::timestamptz, $2::timestamptz, interval '1 hour') t
         group by 1 order by 1`, ['2026-03-27T00:07:00Z', '2026-03-31T21:07:00Z']);
      expect(rows.map((r) => [r.day, r.n, (r.at as Date).toISOString()])).toEqual([
        ['2026-03-27', 1, '2026-03-27T02:07:00.000Z'],
        ['2026-03-28', 1, '2026-03-28T02:07:00.000Z'],
        ['2026-03-29', 1, '2026-03-29T01:07:00.000Z'], // se adelanta la hora: de 02:00 a 03:00
        ['2026-03-30', 1, '2026-03-30T01:07:00.000Z'],
        ['2026-03-31', 1, '2026-03-31T01:07:00.000Z'],
      ]);
      const autumn = await c.query(`
        select (t at time zone 'Europe/Madrid')::date::text as day, count(*) filter (where public.is_daily_jobs_hour(t))::int as n,
               min(t) filter (where public.is_daily_jobs_hour(t)) as at
          from generate_series($1::timestamptz, $2::timestamptz, interval '1 hour') t
         group by 1 order by 1`, ['2026-10-23T22:07:00Z', '2026-10-26T22:07:00Z']);
      expect(autumn.rows.map((r) => [r.day, r.n, (r.at as Date).toISOString()])).toEqual([
        ['2026-10-24', 1, '2026-10-24T01:07:00.000Z'],
        ['2026-10-25', 1, '2026-10-25T02:07:00.000Z'], // se atrasa la hora: las 02:xx se repiten, las 03:xx no
        ['2026-10-26', 1, '2026-10-26T02:07:00.000Z'],
      ]);
    }));

  it('run_hourly_jobs anonimiza solo en la hora diaria y lo dice en su resumen', () =>
    tx(async (c) => {
      const { a } = await customersSetup(c);
      const id = await insertCustomer(c, a);
      await patchCustomer(c, id, { created_at: await ago(c, '4 years') });
      // Sea la hora que sea al pasar la prueba: en la misma transacción, now() no cambia.
      const { r, due } = (await c.query('select public.run_hourly_jobs() as r, public.is_daily_jobs_hour(now()) as due')).rows[0];
      expect(r).toMatchObject({ reminders: 0, completed: 0, called: false, anonymized: due ? 1 : null });
      expect(await isAnonymized(c, id)).toBe(due);
    }));
});
````


La prueba del 4B que compara el resumen de la tarea horaria campo a campo deja sitio a `"anonymized"`:

En `tests/db/booking-jobs.test.ts`, sustituye:

````ts
      expect(await run(c)).toEqual({ reminders: 1, completed: 1, purged: 1, called: false });
````

por:

````ts
      expect(await run(c)).toMatchObject({ reminders: 1, completed: 1, purged: 1, called: false });
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project db tests/db/customers-retention.test.ts`
Expected: FAIL: `function public.anonymize_inactive_customers() does not exist` / `function public.is_daily_jobs_hour(timestamp with time zone) does not exist` (las 7 fallan).

- [ ] **Step 3: Añade la anonimización automática y la nueva tarea horaria**

Al final de `supabase/migrations/20261202000200_clientes_anonimizar.sql`, añade lo siguiente. El cuerpo de `run_hourly_jobs` es el de `20261128000400_emails_tareas.sql` con tres cambios: la variable `v_anonymized`, el bloque «Hito 5A» después de la limpieza de `rate_limits` y `"anonymized"` en el resumen.

Añade al final de `supabase/migrations/20261202000200_clientes_anonimizar.sql`:

````sql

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
````


Comprueba que el resto del cuerpo es idéntico al del 4B:

```bash
diff <(awk '/create or replace function public.run_hourly_jobs/,/^end \$\$;/' supabase/migrations/20261128000400_emails_tareas.sql) \
     <(awk '/create or replace function public.run_hourly_jobs/,/^end \$\$;/' supabase/migrations/20261202000200_clientes_anonimizar.sql)
```

Expected: solo tres diferencias: `v_anonymized integer;` añadida, el bloque «Hito 5A» añadido y el `return` final, que pasa a dos líneas con `'anonymized', v_anonymized`.

- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project db tests/db/customers-retention.test.ts tests/db/booking-jobs.test.ts`
Expected: `Tests  27 passed (27)`.

Run: `pnpm test:db`
Expected: `Tests  325 passed (325)` en 22 archivos.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261202000200_clientes_anonimizar.sql tests/db/customers-retention.test.ts tests/db/booking-jobs.test.ts
git commit -m "Clientes: anonimización automática a los 3 años, una vez al día desde la tarea horaria"
```

---

### Task 5: Parámetros de la lista en la URL y fechas en la zona del restaurante (módulos puros)

**Files:**
- Create: `src/lib/customers/list-params.ts`, `src/lib/customers/format.ts`
- Create (prueba): `src/lib/customers/list-params.test.ts`, `src/lib/customers/format.test.ts`

**Interfaces:**
- Consumes: `CUSTOMER_TAGS`, `CUSTOMER_TAG_LABELS_ES`, `type CustomerTag` de `src/lib/reservations/codes.ts`; `localParts(ms, timeZone)`, `formatTime(ms, timeZone)` de `src/lib/reservations/time.ts`; `formatDateEs(iso)` de `src/lib/schedule.ts`.
- Produces:
  - `list-params.ts`: `CUSTOMER_FILTERS`, `type CustomerFilter` (`'marketing' | 'no_shows' | 'inactive' | 'anonymized'`), `CUSTOMER_ORDERS`, `type CustomerOrder` (`'last_visit' | 'name' | 'visits'`), `CUSTOMERS_PER_PAGE = 50`, `MAX_QUERY_LENGTH = 100`, `FILTER_LABELS_ES`, `ORDER_LABELS_ES`, `type CustomerListParams = { q: string; tag: CustomerTag | null; filter: CustomerFilter | null; order: CustomerOrder; page: number }`, `DEFAULT_LIST_PARAMS`, `cleanQuery(value?) → string`, `parseCustomerListParams(sp) → CustomerListParams`, `customerListHref(base, params) → string`, `formValues(p) → { q, tag, filtro, orden }`, `TAG_OPTIONS`, `FILTER_OPTIONS`, `ORDER_OPTIONS` (`{ value, label }[]`), `pageCount(total) → number`, `isFiltered(p) → boolean`.
  - `format.ts`: `dateInZone(ms, tz) → 'dd/mm/aaaa'`, `dateTimeInZone(ms, tz) → 'dd/mm/aaaa HH:MM'`, `isoDateInZone(ms, tz) → 'AAAA-MM-DD'`, `plural(n, one, many) → string`.

Todo lo de la lista vive en la URL (decisión 18) con valores en castellano (decisión 4 de este plan). `searchParams` llega como `Record<string, string | string[] | undefined>`: un valor repetido no se usa.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/customers/list-params.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import {
  cleanQuery,
  customerListHref,
  DEFAULT_LIST_PARAMS,
  FILTER_OPTIONS,
  formValues,
  isFiltered,
  ORDER_OPTIONS,
  pageCount,
  parseCustomerListParams,
  TAG_OPTIONS,
} from './list-params';

const BASE = '/panel/r/clientes';

describe('parámetros de la lista de clientes en la URL', () => {
  it('sin nada: última visita, página 1, sin búsqueda ni filtros', () => {
    expect(parseCustomerListParams({})).toEqual(DEFAULT_LIST_PARAMS);
    expect(DEFAULT_LIST_PARAMS).toEqual({ q: '', tag: null, filter: null, order: 'last_visit', page: 1 });
  });

  it('lee búsqueda, etiqueta, filtro, orden y página en castellano', () => {
    expect(parseCustomerListParams({ q: ' Ana  García ', tag: 'habitual', filtro: 'sin-visitas', orden: 'nombre', pagina: '3' })).toEqual({
      q: 'Ana García',
      tag: 'regular',
      filter: 'inactive',
      order: 'name',
      page: 3,
    });
    expect(parseCustomerListParams({ tag: 'problematico', filtro: 'no-shows', orden: 'visitas' })).toMatchObject({
      tag: 'problem',
      filter: 'no_shows',
      order: 'visits',
    });
    expect(parseCustomerListParams({ tag: 'VIP', filtro: 'Consentimiento' })).toMatchObject({ tag: 'vip', filter: 'marketing' });
    expect(parseCustomerListParams({ filtro: 'anonimizados' }).filter).toBe('anonymized');
  });

  it('lo que no entiende vale lo de por defecto (también si llega repetido)', () => {
    expect(parseCustomerListParams({ tag: 'oro', filtro: 'todos', orden: 'azar', pagina: '0' })).toEqual(DEFAULT_LIST_PARAMS);
    for (const pagina of ['-1', '1.5', 'dos', '10001', '999999', '']) expect(parseCustomerListParams({ pagina }).page, pagina).toBe(1);
    expect(parseCustomerListParams({ pagina: '10000' }).page).toBe(10000);
    expect(parseCustomerListParams({ q: ['ana', 'luis'], orden: ['nombre', 'visitas'] })).toEqual(DEFAULT_LIST_PARAMS);
  });

  it('la búsqueda: sin caracteres de control y como mucho 100 caracteres (sin partir un emoji)', () => {
    expect(cleanQuery('Ana\u0000\u0007 \n García\t')).toBe('Ana García');
    expect(cleanQuery('x'.repeat(150))).toHaveLength(100);
    expect([...cleanQuery('😀'.repeat(120))]).toHaveLength(100);
    expect(cleanQuery(undefined)).toBe('');
  });

  it('construye la URL con lo que no es por defecto, en castellano', () => {
    expect(customerListHref(BASE, {})).toBe(BASE);
    expect(customerListHref(BASE, { q: 'José Núñez', tag: 'regular', filter: 'marketing', order: 'visits', page: 2 })).toBe(
      `${BASE}?q=Jos%C3%A9+N%C3%BA%C3%B1ez&tag=habitual&filtro=consentimiento&orden=visitas&pagina=2`,
    );
    expect(customerListHref(BASE, { order: 'last_visit', page: 1 })).toBe(BASE);
    // Ida y vuelta: lo que se escribe en la URL se lee igual.
    const params = { q: 'ana', tag: 'problem', filter: 'inactive', order: 'name', page: 4 } as const;
    const sp = Object.fromEntries(new URL(customerListHref(BASE, params), 'https://x.test').searchParams);
    expect(parseCustomerListParams(sp)).toEqual(params);
  });

  it('valores del formulario y opciones de los desplegables', () => {
    expect(formValues(DEFAULT_LIST_PARAMS)).toEqual({ q: '', tag: '', filtro: '', orden: 'ultima-visita' });
    expect(formValues({ q: 'a', tag: 'vip', filter: 'anonymized', order: 'name', page: 1 })).toEqual({
      q: 'a',
      tag: 'vip',
      filtro: 'anonimizados',
      orden: 'nombre',
    });
    expect(TAG_OPTIONS.map((o) => o.label)).toEqual(['Todas', 'VIP', 'Habitual', 'Problemático']);
    expect(FILTER_OPTIONS.map((o) => o.label)).toEqual([
      'Todos',
      'Con consentimiento comercial',
      'Con no-shows',
      'Sin visitas en 6 meses',
      'Anonimizados',
    ]);
    expect(ORDER_OPTIONS.map((o) => o.label)).toEqual(['Última visita', 'Nombre', 'Visitas']);
  });

  it('páginas y si hay algún filtro', () => {
    expect([0, 1, 50, 51, 100, 101].map(pageCount)).toEqual([1, 1, 1, 2, 2, 3]);
    expect(isFiltered(DEFAULT_LIST_PARAMS)).toBe(false);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, order: 'name', page: 3 })).toBe(false);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, q: 'a' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, filter: 'anonymized' })).toBe(true);
  });
});
````


Crea `src/lib/customers/format.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { dateInZone, dateTimeInZone, isoDateInZone, plural } from './format';

describe('fechas de clientes en la zona del restaurante', () => {
  it('dd/mm/aaaa y hora local en Madrid y en Canarias', () => {
    const ms = Date.parse('2026-07-01T22:30:00Z');
    expect(dateInZone(ms, 'Europe/Madrid')).toBe('02/07/2026');
    expect(dateTimeInZone(ms, 'Europe/Madrid')).toBe('02/07/2026 00:30');
    expect(dateTimeInZone(ms, 'Atlantic/Canary')).toBe('01/07/2026 23:30');
    expect(isoDateInZone(ms, 'Europe/Madrid')).toBe('2026-07-02');
    expect(isoDateInZone(ms, 'Atlantic/Canary')).toBe('2026-07-01');
  });

  it('los días de cambio de hora', () => {
    expect(dateTimeInZone(Date.parse('2026-03-29T01:30:00Z'), 'Europe/Madrid')).toBe('29/03/2026 03:30');
    expect(dateTimeInZone(Date.parse('2026-10-25T00:30:00Z'), 'Europe/Madrid')).toBe('25/10/2026 02:30');
    expect(dateTimeInZone(Date.parse('2026-10-25T01:30:00Z'), 'Europe/Madrid')).toBe('25/10/2026 02:30');
    expect(dateTimeInZone(Date.parse('2026-10-25T02:30:00Z'), 'Atlantic/Canary')).toBe('25/10/2026 02:30');
  });

  it('singular y plural', () => {
    expect(plural(1, 'visita', 'visitas')).toBe('1 visita');
    expect(plural(0, 'visita', 'visitas')).toBe('0 visitas');
    expect(plural(12, 'cliente', 'clientes')).toBe('12 clientes');
  });
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project unit src/lib/customers/list-params.test.ts src/lib/customers/format.test.ts`
Expected: FAIL: `Cannot find module ./list-params` / `./format` (no existen).

- [ ] **Step 3: Implementa**

Crea `src/lib/customers/list-params.ts`:

````ts
import { CUSTOMER_TAG_LABELS_ES, CUSTOMER_TAGS, type CustomerTag } from '@/lib/reservations/codes';

/** Filtros y órdenes de la lista (igual que public.search_customers). */
export const CUSTOMER_FILTERS = ['marketing', 'no_shows', 'inactive', 'anonymized'] as const;
export type CustomerFilter = (typeof CUSTOMER_FILTERS)[number];
export const CUSTOMER_ORDERS = ['last_visit', 'name', 'visits'] as const;
export type CustomerOrder = (typeof CUSTOMER_ORDERS)[number];

export const CUSTOMERS_PER_PAGE = 50;
export const MAX_QUERY_LENGTH = 100;
const MAX_PAGE = 10_000;

export const FILTER_LABELS_ES: Record<CustomerFilter, string> = {
  marketing: 'Con consentimiento comercial',
  no_shows: 'Con no-shows',
  inactive: 'Sin visitas en 6 meses',
  anonymized: 'Anonimizados',
};

export const ORDER_LABELS_ES: Record<CustomerOrder, string> = {
  last_visit: 'Última visita',
  name: 'Nombre',
  visits: 'Visitas',
};

/** Lo que se ve en la URL, en castellano (?filtro=sin-visitas&orden=nombre&tag=habitual). */
const FILTER_SLUGS: Record<CustomerFilter, string> = {
  marketing: 'consentimiento',
  no_shows: 'no-shows',
  inactive: 'sin-visitas',
  anonymized: 'anonimizados',
};
const ORDER_SLUGS: Record<CustomerOrder, string> = { last_visit: 'ultima-visita', name: 'nombre', visits: 'visitas' };
const TAG_SLUGS: Record<CustomerTag, string> = { vip: 'vip', regular: 'habitual', problem: 'problematico' };

export type CustomerListParams = {
  q: string;
  tag: CustomerTag | null;
  filter: CustomerFilter | null;
  order: CustomerOrder;
  page: number;
};

export const DEFAULT_LIST_PARAMS: CustomerListParams = { q: '', tag: null, filter: null, order: 'last_visit', page: 1 };

type SearchParams = Record<string, string | string[] | undefined>;

/** Un valor de la URL; si llega repetido (?q=a&q=b) o no llega, ninguno. */
function single(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function fromSlug<K extends string>(slugs: Record<K, string>, value: string | undefined): K | null {
  if (value === undefined) return null;
  const found = (Object.keys(slugs) as K[]).find((k) => slugs[k] === value.trim().toLowerCase());
  return found ?? null;
}

/** Lo escrito en el buscador: sin caracteres de control, espacios juntados y como mucho 100 caracteres. */
export function cleanQuery(value: string | undefined): string {
  if (!value) return '';
  const text = value.replace(/[\p{Cc}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...text].slice(0, MAX_QUERY_LENGTH).join('').trim();
}

/** ?q=&tag=&filtro=&orden=&pagina= → parámetros de la búsqueda (lo que no se entiende, el valor por defecto). */
export function parseCustomerListParams(sp: SearchParams): CustomerListParams {
  const page = single(sp.pagina);
  const pageNumber = page !== undefined && /^\d{1,5}$/.test(page) ? Number(page) : 1;
  return {
    q: cleanQuery(single(sp.q)),
    tag: fromSlug(TAG_SLUGS, single(sp.tag)),
    filter: fromSlug(FILTER_SLUGS, single(sp.filtro)),
    order: fromSlug(ORDER_SLUGS, single(sp.orden)) ?? DEFAULT_LIST_PARAMS.order,
    page: pageNumber >= 1 && pageNumber <= MAX_PAGE ? pageNumber : 1,
  };
}

/** URL de la lista con esos parámetros; los que valen lo de por defecto no salen. */
export function customerListHref(base: string, params: Partial<CustomerListParams>): string {
  const p = { ...DEFAULT_LIST_PARAMS, ...params };
  const query = new URLSearchParams();
  if (p.q) query.set('q', p.q);
  if (p.tag) query.set('tag', TAG_SLUGS[p.tag]);
  if (p.filter) query.set('filtro', FILTER_SLUGS[p.filter]);
  if (p.order !== DEFAULT_LIST_PARAMS.order) query.set('orden', ORDER_SLUGS[p.order]);
  if (p.page > 1) query.set('pagina', String(p.page));
  const text = query.toString();
  return text ? `${base}?${text}` : base;
}

/** Valores del formulario de búsqueda (los que lleva la URL). */
export function formValues(p: CustomerListParams): { q: string; tag: string; filtro: string; orden: string } {
  return {
    q: p.q,
    tag: p.tag ? TAG_SLUGS[p.tag] : '',
    filtro: p.filter ? FILTER_SLUGS[p.filter] : '',
    orden: ORDER_SLUGS[p.order],
  };
}

export const TAG_OPTIONS = [
  { value: '', label: 'Todas' },
  ...CUSTOMER_TAGS.map((t) => ({ value: TAG_SLUGS[t], label: CUSTOMER_TAG_LABELS_ES[t] })),
];
export const FILTER_OPTIONS = [
  { value: '', label: 'Todos' },
  ...CUSTOMER_FILTERS.map((f) => ({ value: FILTER_SLUGS[f], label: FILTER_LABELS_ES[f] })),
];
export const ORDER_OPTIONS = CUSTOMER_ORDERS.map((o) => ({ value: ORDER_SLUGS[o], label: ORDER_LABELS_ES[o] }));

/** Páginas de la lista (al menos una, aunque no haya clientes). */
export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / CUSTOMERS_PER_PAGE));
}

/** Hay búsqueda, etiqueta o filtro (para decir «No hay clientes con esa búsqueda» en vez de «Aún no tienes clientes»). */
export function isFiltered(p: CustomerListParams): boolean {
  return p.q !== '' || p.tag !== null || p.filter !== null;
}
````


Crea `src/lib/customers/format.ts`:

````ts
import { localParts, formatTime } from '@/lib/reservations/time';
import { formatDateEs } from '@/lib/schedule';

/** Instante → 'dd/mm/aaaa' en la zona del restaurante. */
export function dateInZone(ms: number, timeZone: string): string {
  return formatDateEs(localParts(ms, timeZone).date);
}

/** Instante → 'dd/mm/aaaa HH:MM' en la zona del restaurante. */
export function dateTimeInZone(ms: number, timeZone: string): string {
  return `${dateInZone(ms, timeZone)} ${formatTime(ms, timeZone)}`;
}

/** Fecha de hoy en la zona del restaurante, AAAA-MM-DD (para nombres de archivo). */
export function isoDateInZone(ms: number, timeZone: string): string {
  return localParts(ms, timeZone).date;
}

/** '1 visita', '3 visitas'. */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit src/lib/customers/list-params.test.ts src/lib/customers/format.test.ts`
Expected: `Tests  10 passed (10)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers/list-params.ts src/lib/customers/list-params.test.ts src/lib/customers/format.ts src/lib/customers/format.test.ts
git commit -m "Clientes: parámetros de la lista en la URL y fechas en la zona del restaurante"
```

---

### Task 6: CSV de clientes con consentimiento comercial (módulo puro)

**Files:**
- Create: `src/lib/customers/csv.ts`
- Create (prueba): `src/lib/customers/csv.test.ts`

**Interfaces:**
- Consumes: Task 5 (`dateInZone`); `formatPhoneDisplay(e164)` de `src/lib/reservations/phone.ts`.
- Produces: `type CsvCustomer = { name: string; email: string | null; phone: string | null; marketingOptInMs: number | null; visitsCount: number; lastVisitMs: number | null }`, `CSV_HEADER`, `csvField(value) → string`, `customersCsv(rows, timeZone) → string` (BOM + cabecera + filas, `;`, `\r\n`), `csvFileName(slug, isoDate) → string`.

Decisión 21: separador `;`, UTF-8 con BOM (Excel en castellano lo abre bien) y fechas `dd/mm/aaaa`. Un campo que empieza por `=`, `+`, `-`, `@`, tabulador o retorno de carro lleva delante un apóstrofo (si no, Excel lo ejecutaría como fórmula); si lleva `;`, comillas o saltos de línea, va entre comillas.

- [ ] **Step 1: Escribe la prueba que falla**

Crea `src/lib/customers/csv.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { CSV_HEADER, csvField, csvFileName, customersCsv, type CsvCustomer } from './csv';

const ana: CsvCustomer = {
  name: 'Ana Núñez',
  email: 'ana@example.com',
  phone: '+34612345678',
  marketingOptInMs: Date.parse('2026-03-29T22:30:00Z'),
  visitsCount: 3,
  lastVisitMs: Date.parse('2026-11-30T20:00:00Z'),
};

describe('CSV de clientes con consentimiento comercial', () => {
  it('UTF-8 con BOM, punto y coma, cabecera en castellano y fechas dd/mm/aaaa en la zona del restaurante', () => {
    const csv = customersCsv([ana], 'Europe/Madrid');
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Nombre;Email;Teléfono;Fecha del consentimiento;Visitas;Última visita',
      'Ana Núñez;ana@example.com;612 34 56 78;30/03/2026;3;30/11/2026',
      '',
    ]);
    expect(customersCsv([ana], 'Atlantic/Canary')).toContain(';29/03/2026;');
    expect(new TextEncoder().encode(csv).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
  });

  it('sin clientes, solo la cabecera; sin teléfono, email o visitas, campos vacíos', () => {
    expect(customersCsv([], 'Europe/Madrid')).toBe(`﻿${CSV_HEADER.join(';')}\r\n`);
    const row = customersCsv([{ ...ana, email: null, phone: null, marketingOptInMs: null, visitsCount: 0, lastVisitMs: null }], 'Europe/Madrid');
    expect(row.split('\r\n')[1]).toBe('Ana Núñez;;;;0;');
  });

  it('escapa las fórmulas (=, +, -, @, tabulador) y pone entre comillas lo que lleva ; " o saltos de línea', () => {
    expect(csvField('=HYPERLINK("http://malo")')).toBe(`"'=HYPERLINK(""http://malo"")"`);
    expect(csvField('+34 600')).toBe(`'+34 600`);
    expect(csvField('-2+3')).toBe(`'-2+3`);
    expect(csvField('@SUM(A1)')).toBe(`'@SUM(A1)`);
    expect(csvField('\tcmd')).toBe(`'\tcmd`);
    expect(csvField('García; hijo')).toBe('"García; hijo"');
    expect(csvField('Dice "hola"')).toBe('"Dice ""hola"""');
    expect(csvField('Uno\nDos')).toBe('"Uno\nDos"');
    expect(csvField('Ana-María')).toBe('Ana-María');
    // Un teléfono extranjero empieza por +: también se protege.
    expect(customersCsv([{ ...ana, phone: '+447700900123' }], 'Europe/Madrid').split('\r\n')[1]).toContain(`;'+44 7700 900123;`);
  });

  it('nombre del archivo', () => {
    expect(csvFileName('la-taberna', '2026-12-02')).toBe('clientes-la-taberna-2026-12-02.csv');
  });
});
````


- [ ] **Step 2: Comprueba que falla**

Run: `pnpm vitest run --project unit src/lib/customers/csv.test.ts`
Expected: FAIL: `Cannot find module ./csv`.

- [ ] **Step 3: Implementa**

Crea `src/lib/customers/csv.ts`:

````ts
import { formatPhoneDisplay } from '@/lib/reservations/phone';
import { dateInZone } from './format';

/** Un cliente con consentimiento comercial, tal como sale en el CSV. */
export type CsvCustomer = {
  name: string;
  email: string | null;
  phone: string | null;
  marketingOptInMs: number | null;
  visitsCount: number;
  lastVisitMs: number | null;
};

export const CSV_HEADER = ['Nombre', 'Email', 'Teléfono', 'Fecha del consentimiento', 'Visitas', 'Última visita'] as const;

const BOM = '﻿';
const SEPARATOR = ';';
const LINE_END = '\r\n';

/**
 * Un campo del CSV. Si empieza por =, +, - o @ (o por tabulador o retorno de carro), lleva delante un apóstrofo para
 * que Excel no lo ejecute como fórmula; si lleva separador, comillas o saltos de línea, va entre comillas.
 */
export function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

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

/** clientes-<slug>-<AAAA-MM-DD>.csv (la fecha, en la zona del restaurante y con guiones: un archivo no admite «/»). */
export function csvFileName(slug: string, isoDate: string): string {
  return `clientes-${slug}-${isoDate}.csv`;
}
````


- [ ] **Step 4: Comprueba que pasa**

Run: `pnpm vitest run --project unit src/lib/customers/csv.test.ts`
Expected: `Tests  4 passed (4)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers/csv.ts src/lib/customers/csv.test.ts
git commit -m "Clientes: CSV para Excel con fórmulas protegidas"
```

---

### Task 7: PDF de los datos de un cliente: apartados (modelo puro) y documento A4 con pdf-lib

**Files:**
- Create: `src/lib/customers/data-document.ts`, `src/lib/customers/fixtures.ts`, `src/lib/customers/data-pdf.ts`
- Create (prueba): `src/lib/customers/data-document.test.ts`, `src/lib/customers/data-pdf.test.ts`

**Interfaces:**
- Consumes: Task 5 (`dateInZone`, `dateTimeInZone`, `plural`); `CUSTOMER_TAG_LABELS_ES`, `SOURCE_LABELS_ES`, `STATUS_LABELS_ES` y sus tipos de `src/lib/reservations/codes.ts`; `formatPhoneDisplay`; `toWinAnsi(text)` de `src/lib/menu/qr-layout.ts`; `BRAND`; `pdf-lib` (`PDFDocument`, `StandardFonts`, `rgb`).
- Produces:
  - `data-document.ts`: `type DataExportReservation = { startsMs; partySize; status; source; notes; internalNotes; privacyAcceptedMs }`, `type DataExportInput = { restaurant: { name; legalName; timeZone }; customer: { name; phone; email; tags; notes; visitsCount; noShowCount; cancelCount; lastVisitMs; createdMs; marketingOptIn; marketingOptInMs }; reservations: DataExportReservation[]; generatedMs: number }`, `type DocLine = { text: string; indent?: boolean }`, `type DocSection = { heading: string; lines: DocLine[] }`, `type DataDocument = { title: string; intro: string[]; sections: DocSection[] }`, `customerDataDocument(input) → DataDocument`.
  - `fixtures.ts`: `SAMPLE_EXPORT: DataExportInput` (también lo usa la prueba de la ruta de la Task 11).
  - `data-pdf.ts`: `PAGE` (A4 y margen), `wrapText(text, measure, maxWidth) → string[]`, `buildCustomerDataPdf(document) → Promise<Uint8Array>`.

Lee antes `src/lib/menu/qr-pdf.ts` y `src/lib/menu/qr-layout.ts`: el PDF del QR ya usa las fuentes estándar de `pdf-lib` (Helvetica, codificación WinAnsi) y `toWinAnsi` para quitar lo que esas fuentes no saben escribir; las tildes, la eñe, «», · y € sí se ven.

Decisión 22: restaurante, fecha de generación, ficha, consentimientos (la privacidad aceptada en cada reserva online con su fecha; el comercial con su fecha o «no»), notas internas y todas las reservas (fecha y hora local, personas, estado, origen, notas del cliente y notas internas), en varias páginas si hace falta. La prueba lee el texto del PDF descomprimiendo sus streams (`pdf-lib` los comprime con Flate) y decodificando los `<hex> Tj` en Windows-1252.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/customers/fixtures.ts`:

````ts
import type { DataExportInput } from './data-document';

/** Cliente de ejemplo para las pruebas del PDF de sus datos. */
export const SAMPLE_EXPORT: DataExportInput = {
  restaurant: { name: 'La Taberna de Pepe', legalName: 'Taberna Pepe SL', timeZone: 'Europe/Madrid' },
  customer: {
    name: 'Ana Núñez',
    phone: '+34612345678',
    email: 'ana@example.com',
    tags: ['vip', 'regular'],
    notes: 'Prefiere la mesa del fondo.\nCelíaca: avisar a cocina.',
    visitsCount: 3,
    noShowCount: 1,
    cancelCount: 0,
    lastVisitMs: Date.parse('2026-10-24T20:00:00Z'),
    createdMs: Date.parse('2025-01-15T11:00:00Z'),
    marketingOptIn: true,
    marketingOptInMs: Date.parse('2025-01-15T11:00:00Z'),
  },
  reservations: [
    {
      startsMs: Date.parse('2025-01-20T20:00:00Z'),
      partySize: 2,
      status: 'completed',
      source: 'online',
      notes: 'Cumpleaños',
      internalNotes: 'Tarta a las 22:30',
      privacyAcceptedMs: Date.parse('2025-01-15T11:00:00Z'),
    },
    {
      startsMs: Date.parse('2026-10-24T20:00:00Z'),
      partySize: 1,
      status: 'no_show',
      source: 'phone',
      notes: null,
      internalNotes: null,
      privacyAcceptedMs: null,
    },
  ],
  generatedMs: Date.parse('2026-12-02T09:15:00Z'),
};
````


Crea `src/lib/customers/data-document.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { customerDataDocument } from './data-document';
import { SAMPLE_EXPORT } from './fixtures';

const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

describe('documento del derecho de acceso', () => {
  it('título, restaurante, fecha de generación y los cuatro apartados', () => {
    const doc = customerDataDocument(SAMPLE_EXPORT);
    expect(doc.title).toBe('Datos de Ana Núñez');
    expect(doc.intro).toEqual([
      'Restaurante: La Taberna de Pepe (Taberna Pepe SL)',
      'Generado el 02/12/2026 10:15',
      'Copia de los datos personales que el restaurante guarda de este cliente (derecho de acceso, art. 15 RGPD).',
    ]);
    expect(doc.sections.map((s) => s.heading)).toEqual(['Ficha', 'Consentimientos', 'Notas internas de la ficha', 'Reservas (2)']);
  });

  it('ficha con contacto, etiquetas y contadores', () => {
    expect(texts(customerDataDocument(SAMPLE_EXPORT).sections[0].lines)).toEqual([
      'Nombre: Ana Núñez',
      'Teléfono: 612 34 56 78',
      'Email: ana@example.com',
      'Etiquetas: VIP, Habitual',
      'Cliente desde: 15/01/2025',
      '3 visitas · 1 no-show · 0 cancelaciones',
      'Última visita: 24/10/2026',
    ]);
  });

  it('consentimientos: comercial con fecha y privacidad de cada reserva online', () => {
    expect(texts(customerDataDocument(SAMPLE_EXPORT).sections[1].lines)).toEqual([
      'Comunicaciones comerciales: sí, desde el 15/01/2025 12:00',
      'Política de privacidad aceptada el 15/01/2025 12:00 al reservar online para el 20/01/2025 21:00',
    ]);
    const none = customerDataDocument({
      ...SAMPLE_EXPORT,
      customer: { ...SAMPLE_EXPORT.customer, marketingOptIn: false, marketingOptInMs: null },
      reservations: [],
    });
    expect(texts(none.sections[1].lines)).toEqual([
      'Comunicaciones comerciales: no',
      'Política de privacidad: no consta que la aceptara en una reserva online.',
    ]);
  });

  it('notas internas (una línea por párrafo) y reservas de la más reciente a la más antigua, con sus notas', () => {
    const doc = customerDataDocument(SAMPLE_EXPORT);
    expect(texts(doc.sections[2].lines)).toEqual(['Prefiere la mesa del fondo.', 'Celíaca: avisar a cocina.']);
    expect(doc.sections[3].lines).toEqual([
      { text: '24/10/2026 22:00 · 1 persona · No vino · Teléfono' },
      { text: '20/01/2025 21:00 · 2 personas · Finalizada · Online' },
      { text: 'Notas del cliente: Cumpleaños', indent: true },
      { text: 'Notas internas: Tarta a las 22:30', indent: true },
    ]);
  });

  it('sin datos: guiones, «ninguna», «Sin notas.» y «Sin reservas.»; sin razón social, solo el nombre', () => {
    const doc = customerDataDocument({
      ...SAMPLE_EXPORT,
      restaurant: { ...SAMPLE_EXPORT.restaurant, legalName: null },
      customer: { ...SAMPLE_EXPORT.customer, phone: null, email: null, tags: [], notes: null, lastVisitMs: null },
      reservations: [],
    });
    expect(doc.intro[0]).toBe('Restaurante: La Taberna de Pepe');
    expect(texts(doc.sections[0].lines)).toContain('Teléfono: —');
    expect(texts(doc.sections[0].lines)).toContain('Email: —');
    expect(texts(doc.sections[0].lines)).toContain('Etiquetas: ninguna');
    expect(texts(doc.sections[0].lines)).toContain('Última visita: —');
    expect(texts(doc.sections[2].lines)).toEqual(['Sin notas.']);
    expect(doc.sections[3]).toEqual({ heading: 'Reservas (0)', lines: [{ text: 'Sin reservas.' }] });
  });
});
````


Crea `src/lib/customers/data-pdf.test.ts`:

````ts
import { inflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { customerDataDocument } from './data-document';
import { buildCustomerDataPdf, PAGE, wrapText } from './data-pdf';
import { SAMPLE_EXPORT } from './fixtures';

/** Texto de un PDF de pdf-lib: descomprime cada stream y lee los <hex> Tj (fuentes estándar, en WinAnsi). */
function pdfText(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString('latin1');
  const winAnsi = new TextDecoder('windows-1252');
  const out: string[] = [];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let content: string;
    try {
      content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    for (const t of content.matchAll(/<([0-9A-Fa-f]*)> Tj/g)) out.push(winAnsi.decode(Buffer.from(t[1], 'hex')));
  }
  return out.join('\n');
}

describe('wrapText', () => {
  const measure = (t: string) => t.length;

  it('parte por palabras sin pasarse del ancho', () => {
    expect(wrapText('uno dos tres cuatro', measure, 8)).toEqual(['uno dos', 'tres', 'cuatro']);
    expect(wrapText('cabe entera', measure, 20)).toEqual(['cabe entera']);
    expect(wrapText('', measure, 10)).toEqual(['']);
  });

  it('una palabra que no cabe se parte por caracteres', () => {
    expect(wrapText('email: muy.largo@example.com', measure, 10)).toEqual(['email:', 'muy.largo@', 'example.co', 'm']);
  });
});

describe('PDF con los datos de un cliente', () => {
  it('A4, con título, idioma y los apartados legibles (con tildes y eñes)', async () => {
    const bytes = await buildCustomerDataPdf(customerDataDocument(SAMPLE_EXPORT));
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getSize()).toEqual({ width: PAGE.width, height: PAGE.height });
    expect(doc.getTitle()).toBe('Datos de Ana Núñez');
    const text = pdfText(bytes);
    for (const fragment of [
      'Datos de Ana Núñez',
      'Restaurante: La Taberna de Pepe (Taberna Pepe SL)',
      'Ficha',
      'Teléfono: 612 34 56 78',
      'Consentimientos',
      'Comunicaciones comerciales: sí, desde el 15/01/2025 12:00',
      'Política de privacidad aceptada el 15/01/2025 12:00',
      'Notas internas de la ficha',
      'Celíaca: avisar a cocina.',
      'Reservas (2)',
      '24/10/2026 22:00 · 1 persona · No vino · Teléfono',
      'Notas internas: Tarta a las 22:30',
      'Página 1 de 1',
    ]) {
      expect(text, fragment).toContain(fragment);
    }
  });

  it('con muchas reservas ocupa varias páginas, todas numeradas, y no se sale de los márgenes', async () => {
    const reservations = Array.from({ length: 120 }, (_, i) => ({
      ...SAMPLE_EXPORT.reservations[0],
      startsMs: SAMPLE_EXPORT.reservations[0].startsMs + i * 86_400_000,
      notes: `Nota ${i}: ${'palabra '.repeat(30)}`,
    }));
    const bytes = await buildCustomerDataPdf(customerDataDocument({ ...SAMPLE_EXPORT, reservations }));
    const doc = await PDFDocument.load(bytes);
    const pages = doc.getPageCount();
    expect(pages).toBeGreaterThan(3);
    const text = pdfText(bytes);
    expect(text).toContain('Reservas (120)');
    expect(text).toContain(`Página ${pages} de ${pages}`);
    expect(text).toContain('Nota 0:');
    expect(text).toContain('Nota 119:');
  });

  it('caracteres que las fuentes del PDF no tienen (emojis, otros alfabetos) no lo rompen', async () => {
    const bytes = await buildCustomerDataPdf(
      customerDataDocument({ ...SAMPLE_EXPORT, customer: { ...SAMPLE_EXPORT.customer, name: 'Łukasz 🍕 Ñandú', notes: '寿司 y «tapas»' } }),
    );
    const text = pdfText(bytes);
    // Lo que WinAnsi no tiene se quita (la Ł no se descompone); las tildes, la eñe y las comillas latinas se quedan.
    expect(text).toContain('Datos de ukasz Ñandú');
    expect(text).toContain('y «tapas»');
    expect(text).not.toContain('🍕');
  });
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project unit src/lib/customers/data-document.test.ts src/lib/customers/data-pdf.test.ts`
Expected: FAIL: `Cannot find module ./data-document` / `./data-pdf`.

- [ ] **Step 3: Implementa**

Crea `src/lib/customers/data-document.ts`:

````ts
import { CUSTOMER_TAG_LABELS_ES, SOURCE_LABELS_ES, STATUS_LABELS_ES, type CustomerTag, type ReservationSource, type ReservationStatus } from '@/lib/reservations/codes';
import { formatPhoneDisplay } from '@/lib/reservations/phone';
import { dateInZone, dateTimeInZone, plural } from './format';

export type DataExportReservation = {
  startsMs: number;
  partySize: number;
  status: ReservationStatus;
  source: ReservationSource;
  notes: string | null;
  internalNotes: string | null;
  /** Cuándo aceptó la política de privacidad (solo en las reservas online). */
  privacyAcceptedMs: number | null;
};

export type DataExportInput = {
  restaurant: { name: string; legalName: string | null; timeZone: string };
  customer: {
    name: string;
    phone: string | null;
    email: string | null;
    tags: CustomerTag[];
    notes: string | null;
    visitsCount: number;
    noShowCount: number;
    cancelCount: number;
    lastVisitMs: number | null;
    createdMs: number;
    marketingOptIn: boolean;
    marketingOptInMs: number | null;
  };
  /** Todas sus reservas, en cualquier orden (el documento las ordena de la más reciente a la más antigua). */
  reservations: DataExportReservation[];
  generatedMs: number;
};

/** Un apartado del documento: título y líneas (cada una, un párrafo; `indent`, detalle de la línea anterior). */
export type DocLine = { text: string; indent?: boolean };
export type DocSection = { heading: string; lines: DocLine[] };
export type DataDocument = { title: string; intro: string[]; sections: DocSection[] };

const line = (text: string, indent = false): DocLine => (indent ? { text, indent } : { text });

/** Los apartados del PDF del derecho de acceso (art. 15 RGPD): ficha, consentimientos, notas internas y reservas. */
export function customerDataDocument(input: DataExportInput): DataDocument {
  const { restaurant, customer: c } = input;
  const tz = restaurant.timeZone;
  const reservations = [...input.reservations].sort((a, b) => b.startsMs - a.startsMs);
  const holder = restaurant.legalName && restaurant.legalName !== restaurant.name ? `${restaurant.name} (${restaurant.legalName})` : restaurant.name;
  const privacy = reservations
    .filter((r) => r.privacyAcceptedMs !== null)
    .sort((a, b) => (b.privacyAcceptedMs as number) - (a.privacyAcceptedMs as number));

  return {
    title: `Datos de ${c.name}`,
    intro: [
      `Restaurante: ${holder}`,
      `Generado el ${dateTimeInZone(input.generatedMs, tz)}`,
      'Copia de los datos personales que el restaurante guarda de este cliente (derecho de acceso, art. 15 RGPD).',
    ],
    sections: [
      {
        heading: 'Ficha',
        lines: [
          line(`Nombre: ${c.name}`),
          line(`Teléfono: ${c.phone ? formatPhoneDisplay(c.phone) : '—'}`),
          line(`Email: ${c.email ?? '—'}`),
          line(`Etiquetas: ${c.tags.length > 0 ? c.tags.map((t) => CUSTOMER_TAG_LABELS_ES[t]).join(', ') : 'ninguna'}`),
          line(`Cliente desde: ${dateInZone(c.createdMs, tz)}`),
          line(
            `${plural(c.visitsCount, 'visita', 'visitas')} · ${plural(c.noShowCount, 'no-show', 'no-shows')} · ` +
              plural(c.cancelCount, 'cancelación', 'cancelaciones'),
          ),
          line(`Última visita: ${c.lastVisitMs === null ? '—' : dateInZone(c.lastVisitMs, tz)}`),
        ],
      },
      {
        heading: 'Consentimientos',
        lines: [
          line(
            c.marketingOptIn && c.marketingOptInMs !== null
              ? `Comunicaciones comerciales: sí, desde el ${dateTimeInZone(c.marketingOptInMs, tz)}`
              : 'Comunicaciones comerciales: no',
          ),
          ...(privacy.length === 0
            ? [line('Política de privacidad: no consta que la aceptara en una reserva online.')]
            : privacy.map((r) =>
                line(
                  `Política de privacidad aceptada el ${dateTimeInZone(r.privacyAcceptedMs as number, tz)} ` +
                    `al reservar online para el ${dateTimeInZone(r.startsMs, tz)}`,
                ),
              )),
        ],
      },
      {
        heading: 'Notas internas de la ficha',
        lines: c.notes ? c.notes.split('\n').map((t) => line(t)) : [line('Sin notas.')],
      },
      {
        heading: `Reservas (${reservations.length})`,
        lines:
          reservations.length === 0
            ? [line('Sin reservas.')]
            : reservations.flatMap((r) => [
                line(
                  `${dateTimeInZone(r.startsMs, tz)} · ${plural(r.partySize, 'persona', 'personas')} · ` +
                    `${STATUS_LABELS_ES[r.status]} · ${SOURCE_LABELS_ES[r.source]}`,
                ),
                ...(r.notes ? [line(`Notas del cliente: ${r.notes}`, true)] : []),
                ...(r.internalNotes ? [line(`Notas internas: ${r.internalNotes}`, true)] : []),
              ]),
      },
    ],
  };
}
````


Crea `src/lib/customers/data-pdf.ts`:

````ts
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { BRAND } from '@/config/brand';
import { toWinAnsi } from '@/lib/menu/qr-layout';
import type { DataDocument } from './data-document';

/** A4 en puntos, márgenes y tamaños de letra del PDF de los datos de un cliente. */
export const PAGE = { width: 595.28, height: 841.89, margin: 56 };
const SIZE = { title: 18, heading: 13, body: 10, footer: 8 };
const LEADING = 1.45;
const INDENT = 16;
const INK = rgb(10 / 255, 19 / 255, 48 / 255);
const MUTED = rgb(0.35, 0.35, 0.4);

/**
 * Parte un párrafo en líneas que caben en maxWidth: por palabras y, si una palabra sola no cabe (un email largo),
 * por caracteres. Un párrafo vacío es una línea vacía.
 */
export function wrapText(text: string, measure: (text: string) => number, maxWidth: number): string[] {
  const words = text.split(' ').filter((w) => w !== '');
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    let rest = word;
    while (rest.length > 1 && measure(rest) > maxWidth) {
      let cut = rest.length - 1;
      while (cut > 1 && measure(rest.slice(0, cut)) > maxWidth) cut--;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    current = rest;
  }
  if (current) lines.push(current);
  return lines;
}

/** Escribe de arriba abajo y abre una página nueva cuando la siguiente línea no cabe. */
class Writer {
  page: PDFPage;
  y: number;

  constructor(private readonly doc: PDFDocument) {
    this.page = doc.addPage([PAGE.width, PAGE.height]);
    this.y = PAGE.height - PAGE.margin;
  }

  /** Cada párrafo (cada línea de `text`) partido a lo ancho; con sangría, más estrecho. */
  paragraph(text: string, font: PDFFont, size: number, opts: { indent?: boolean; gapBefore?: number } = {}) {
    const x = PAGE.margin + (opts.indent ? INDENT : 0);
    const width = PAGE.width - PAGE.margin - x;
    const lineHeight = size * LEADING;
    this.y -= opts.gapBefore ?? 0;
    for (const raw of text.split('\n')) {
      for (const lineText of wrapText(toWinAnsi(raw), (t) => font.widthOfTextAtSize(t, size), width)) {
        if (this.y - lineHeight < PAGE.margin + SIZE.footer * 3) {
          this.page = this.doc.addPage([PAGE.width, PAGE.height]);
          this.y = PAGE.height - PAGE.margin;
        }
        this.y -= lineHeight;
        if (lineText) this.page.drawText(lineText, { x, y: this.y, size, font, color: INK });
      }
    }
  }
}

/** PDF A4 legible con los datos de un cliente: título, presentación y apartados; varias páginas si hace falta. */
export async function buildCustomerDataPdf(document: DataDocument): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(toWinAnsi(document.title));
  doc.setLanguage('es-ES');
  doc.setCreator(`${BRAND.productName} · ${BRAND.company}`);
  doc.setProducer(BRAND.productName);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  const w = new Writer(doc);
  w.paragraph(document.title, bold, SIZE.title);
  for (const [i, text] of document.intro.entries()) w.paragraph(text, regular, SIZE.body, { gapBefore: i === 0 ? 6 : 0 });
  for (const section of document.sections) {
    w.paragraph(section.heading, bold, SIZE.heading, { gapBefore: 14 });
    for (const [i, l] of section.lines.entries()) w.paragraph(l.text, regular, SIZE.body, { indent: l.indent, gapBefore: i === 0 ? 4 : 0 });
  }

  const pages = doc.getPages();
  for (const [i, page] of pages.entries()) {
    const footer = toWinAnsi(`${document.title} · Página ${i + 1} de ${pages.length} · ${BRAND.productName}`);
    page.drawText(footer, { x: PAGE.margin, y: PAGE.margin - SIZE.footer * 2, size: SIZE.footer, font: regular, color: MUTED });
  }
  return doc.save();
}
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit src/lib/customers/data-document.test.ts src/lib/customers/data-pdf.test.ts`
Expected: `Tests  10 passed (10)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers/data-document.ts src/lib/customers/data-document.test.ts src/lib/customers/fixtures.ts src/lib/customers/data-pdf.ts src/lib/customers/data-pdf.test.ts
git commit -m "Clientes: PDF legible con los datos de un cliente (derecho de acceso)"
```

---

### Task 8: Textos del registro, filas de la BD y lecturas con la sesión del usuario

**Files:**
- Create: `src/lib/customers/audit.ts`, `src/lib/customers/rows.ts`, `src/lib/customers/data.ts`
- Create (prueba): `src/lib/customers/audit.test.ts`, `src/lib/customers/rows.test.ts`, `src/lib/customers/data.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3 (`search_customers`, `customer_audit_log`, columnas de `customers` y `reservations`), Task 5 (`plural`, `CustomerListParams`), Task 6 (`CsvCustomer`), Task 7 (`DataExportInput`, `DataExportReservation`); `createClient()` de `src/lib/supabase/server.ts`; `restaurant_team(p_restaurant_id)` (devuelve `user_id, full_name, email, role, joined_at`).
- Produces:
  - `audit.ts`: `AUDIT_ACTIONS`, `type AuditAction`, `AUDIT_ACTION_LABELS_ES`, `type TeamMember = { userId: string; name: string | null; email: string }`, `auditActor(action, actorId, team) → string`, `exportedCountText(rows) → string`.
  - `rows.ts`: `type CustomerListItem`, `type CustomerList = { total: number; customers: CustomerListItem[] }`, `parseCustomerList(json)`, `CUSTOMER_COLUMNS`, `type CustomerDetail = { id; name; phone; email; notes; tags; visitsCount; noShowCount; cancelCount; lastVisitMs; marketingOptIn; marketingOptInMs; anonymizedMs; createdMs }`, `parseCustomerDetail(row)`, `RESERVATION_COLUMNS`, `type CustomerReservation = { id; startMs; partySize; status; source }`, `parseCustomerReservations(rows)`, `upcomingBlockers(reservations, nowMs = Date.now()) → CustomerReservation[]`, `CSV_COLUMNS`, `parseCsvCustomers(rows) → CsvCustomer[]`, `EXPORT_RESERVATION_COLUMNS`, `parseExportReservations(rows) → DataExportReservation[]`, `AUDIT_COLUMNS`, `type AuditRow`, `parseAuditRows(rows)`.
  - `data.ts` (`server-only`): `READ_PAGE = 1000`, `HISTORY_LIMIT = 100`, `AUDIT_PER_PAGE = 50`, `readAll(fetchPage) → Promise<T[]>`, `type RestaurantFacts = { name; legalName; timeZone }`, `getRestaurantFacts(restaurantId)`, `searchCustomers(restaurantId, params) → Promise<CustomerList>`, `getCustomer(restaurantId, customerId) → Promise<CustomerDetail | null>`, `getCustomerReservations(restaurantId, customerId) → Promise<{ items; total }>`, `getActiveReservations(restaurantId, customerId) → Promise<CustomerReservation[]>`, `getMarketingCustomers(restaurantId) → Promise<CsvCustomer[]>`, `getCustomerDataExport(restaurantId, customerId, generatedMs) → Promise<DataExportInput | null>` (null si no es suya o está anonimizada), `type AuditEntryView`, `type AuditPage = { total; entries; team }`, `getAuditPage(restaurantId, page)`.

Lee antes `src/lib/reservations/rows.ts` y `src/lib/reservations/data.ts` (mismo estilo: Zod para lo que llega de la BD y lecturas que lanzan con el nombre de la tabla, nunca con datos del cliente). PostgREST devuelve como mucho 1000 filas por petición: el CSV y las reservas del PDF se leen por páginas con un orden estable (`order(…).order('id')`). `upcomingBlockers` es el espejo en la app de `public.customer_has_upcoming`.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/customers/audit.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { AUDIT_ACTION_LABELS_ES, AUDIT_ACTIONS, auditActor, exportedCountText, type TeamMember } from './audit';

const team: TeamMember[] = [
  { userId: 'u1', name: 'Marta Ruiz', email: 'marta@example.com' },
  { userId: 'u2', name: '  ', email: 'luis@example.com' },
];

describe('registro de acciones sobre datos de clientes', () => {
  it('cada acción tiene su texto en castellano', () => {
    for (const action of AUDIT_ACTIONS) expect(AUDIT_ACTION_LABELS_ES[action].trim(), action).not.toBe('');
    expect(AUDIT_ACTION_LABELS_ES.marketing_revoked).toBe('Quitó el consentimiento comercial');
  });

  it('quién: la tarea automática, el nombre (o el email) o alguien que ya no está', () => {
    expect(auditActor('auto_anonymized', null, team)).toBe('Mesa (automático)');
    expect(auditActor('anonymized', 'u1', team)).toBe('Marta Ruiz');
    expect(auditActor('downloaded_data', 'u2', team)).toBe('luis@example.com');
    expect(auditActor('exported_csv', 'u3', team)).toBe('Alguien que ya no está en el equipo');
    expect(auditActor('marketing_revoked', null, team)).toBe('Alguien que ya no está en el equipo');
  });

  it('cuántos clientes salieron en la exportación', () => {
    expect(exportedCountText(1)).toBe('1 cliente');
    expect(exportedCountText(25)).toBe('25 clientes');
    expect(exportedCountText(null)).toBe('0 clientes');
  });
});
````


Crea `src/lib/customers/rows.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import {
  parseAuditRows,
  parseCsvCustomers,
  parseCustomerDetail,
  parseCustomerList,
  parseCustomerReservations,
  parseExportReservations,
  upcomingBlockers,
  type CustomerReservation,
} from './rows';

const ID = '22222222-2222-4222-8222-222222222222';

describe('filas de clientes', () => {
  it('lista de search_customers: etiquetas conocidas en su orden, fechas en ms y anonimizado', () => {
    const list = parseCustomerList({
      total: 51,
      customers: [
        {
          id: ID,
          name: 'Ana',
          phone: '+34612345678',
          email: null,
          tags: ['regular', 'oro', 'vip'],
          visits_count: 2,
          no_show_count: 0,
          last_visit_at: '2026-11-30T20:00:00+00:00',
          marketing_opt_in: true,
          anonymized_at: null,
        },
      ],
    });
    expect(list).toEqual({
      total: 51,
      customers: [
        {
          id: ID,
          name: 'Ana',
          phone: '+34612345678',
          email: null,
          tags: ['vip', 'regular'],
          visitsCount: 2,
          noShowCount: 0,
          lastVisitMs: Date.parse('2026-11-30T20:00:00Z'),
          marketingOptIn: true,
          anonymized: false,
        },
      ],
    });
    expect(() => parseCustomerList({ total: 'x', customers: [] })).toThrow();
  });

  it('ficha', () => {
    expect(
      parseCustomerDetail({
        id: ID,
        name: 'Ana',
        phone: null,
        email: 'ana@example.com',
        notes: 'Nota',
        tags: ['problem'],
        visits_count: 1,
        no_show_count: 2,
        cancel_count: 3,
        last_visit_at: null,
        marketing_opt_in: false,
        marketing_opt_in_at: null,
        anonymized_at: '2026-12-01T10:00:00+00:00',
        created_at: '2025-01-01T10:00:00+00:00',
      }),
    ).toEqual({
      id: ID,
      name: 'Ana',
      phone: null,
      email: 'ana@example.com',
      notes: 'Nota',
      tags: ['problem'],
      visitsCount: 1,
      noShowCount: 2,
      cancelCount: 3,
      lastVisitMs: null,
      marketingOptIn: false,
      marketingOptInMs: null,
      anonymizedMs: Date.parse('2026-12-01T10:00:00Z'),
      createdMs: Date.parse('2025-01-01T10:00:00Z'),
    });
  });

  it('reservas, filas del CSV, reservas del PDF y registro', () => {
    expect(parseCustomerReservations([{ id: ID, starts_at: '2026-12-24T20:00:00+00:00', party_size: 4, status: 'confirmed', source: 'online' }])).toEqual([
      { id: ID, startMs: Date.parse('2026-12-24T20:00:00Z'), partySize: 4, status: 'confirmed', source: 'online' },
    ]);
    expect(() => parseCustomerReservations([{ id: ID, starts_at: 'x', party_size: 4, status: 'confirmed', source: 'online' }])).toThrow();
    expect(
      parseCsvCustomers([
        { id: ID, name: 'Ana', email: 'ana@example.com', phone: null, marketing_opt_in_at: '2026-01-01T10:00:00+00:00', visits_count: 0, last_visit_at: null },
      ]),
    ).toEqual([{ name: 'Ana', email: 'ana@example.com', phone: null, marketingOptInMs: Date.parse('2026-01-01T10:00:00Z'), visitsCount: 0, lastVisitMs: null }]);
    expect(
      parseExportReservations([
        {
          id: ID,
          starts_at: '2026-12-24T20:00:00+00:00',
          party_size: 2,
          status: 'completed',
          source: 'phone',
          notes: null,
          internal_notes: 'Interna',
          privacy_accepted_at: null,
        },
      ]),
    ).toEqual([
      { startsMs: Date.parse('2026-12-24T20:00:00Z'), partySize: 2, status: 'completed', source: 'phone', notes: null, internalNotes: 'Interna', privacyAcceptedMs: null },
    ]);
    expect(
      parseAuditRows([{ id: ID, customer_id: null, action: 'exported_csv', actor_id: ID, rows: 3, created_at: '2026-12-02T09:00:00+00:00' }]),
    ).toEqual([{ id: ID, customerId: null, action: 'exported_csv', actorId: ID, rows: 3, createdMs: Date.parse('2026-12-02T09:00:00Z') }]);
    expect(() => parseAuditRows([{ id: ID, customer_id: null, action: 'deleted', actor_id: null, rows: null, created_at: '2026-12-02T09:00:00Z' }])).toThrow();
  });
});

describe('reservas que impiden borrar los datos', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const r = (id: string, status: CustomerReservation['status'], hours: number): CustomerReservation => ({
    id,
    startMs: now + hours * 3_600_000,
    partySize: 2,
    status,
    source: 'phone',
  });

  it('pendientes o confirmadas por delante y las de en mesa, de la más próxima a la más lejana', () => {
    const rows = [
      r('lejos', 'confirmed', 48),
      r('pasada', 'confirmed', -1),
      r('mesa', 'seated', -1),
      r('pronto', 'pending', 2),
      r('cancelada', 'cancelled_customer', 5),
      r('ahora', 'pending', 0),
    ];
    expect(upcomingBlockers(rows, now).map((x) => x.id)).toEqual(['mesa', 'pronto', 'lejos']);
    expect(upcomingBlockers([], now)).toEqual([]);
  });
});
````


Crea `src/lib/customers/data.test.ts`:

````ts
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async () => ({ data: { total: 0, customers: [] }, error: null }),
);
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc })) }));

const { READ_PAGE, readAll, searchCustomers } = await import('./data');

describe('lectura de clientes', () => {
  it('readAll pide páginas de 1000 hasta que una llega incompleta', async () => {
    const asked: [number, number][] = [];
    const rows = await readAll(async (from, to) => {
      asked.push([from, to]);
      return { data: Array.from({ length: from === 0 ? READ_PAGE : 3 }, (_, i) => from + i), error: null };
    });
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(rows).toHaveLength(1003);
    expect(await readAll(async () => ({ data: null, error: null }))).toEqual([]);
  });

  it('readAll lanza si una página falla', async () => {
    await expect(readAll(async () => ({ data: null, error: { message: 'boom' } }))).rejects.toThrow('boom');
  });

  it('searchCustomers manda los parámetros a search_customers y lee la respuesta', async () => {
    const list = await searchCustomers('r1', { q: 'ana', tag: 'vip', filter: null, order: 'name', page: 2 });
    expect(rpc).toHaveBeenCalledWith('search_customers', {
      p_restaurant_id: 'r1',
      p_query: 'ana',
      p_tag: 'vip',
      p_filter: null,
      p_order: 'name',
      p_page: 2,
    });
    expect(list).toEqual({ total: 0, customers: [] });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'FORBIDDEN' } });
    await expect(searchCustomers('r1', { q: '', tag: null, filter: null, order: 'last_visit', page: 1 })).rejects.toThrow('search_customers: FORBIDDEN');
  });
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project unit src/lib/customers/audit.test.ts src/lib/customers/rows.test.ts src/lib/customers/data.test.ts`
Expected: FAIL: `Cannot find module ./audit` / `./rows` / `./data`.

- [ ] **Step 3: Implementa**

Crea `src/lib/customers/audit.ts`:

````ts
import { BRAND } from '@/config/brand';
import { plural } from './format';

/** Acciones del registro (igual que el tipo public.customer_audit_action). */
export const AUDIT_ACTIONS = ['anonymized', 'auto_anonymized', 'exported_csv', 'downloaded_data', 'marketing_revoked'] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTION_LABELS_ES: Record<AuditAction, string> = {
  anonymized: 'Borró sus datos',
  auto_anonymized: 'Borró sus datos tras 3 años sin actividad',
  exported_csv: 'Exportó a CSV los clientes con consentimiento comercial',
  downloaded_data: 'Descargó sus datos (PDF)',
  marketing_revoked: 'Quitó el consentimiento comercial',
};

export type TeamMember = { userId: string; name: string | null; email: string };

/**
 * Quién lo hizo: la tarea automática («Mesa (automático)»), la persona del equipo (su nombre o, si no tiene, su
 * email) o, si ya no está en el equipo o se borró su cuenta, un texto genérico.
 */
export function auditActor(action: AuditAction, actorId: string | null, team: readonly TeamMember[]): string {
  if (action === 'auto_anonymized') return `${BRAND.productName} (automático)`;
  const member = actorId ? team.find((m) => m.userId === actorId) : undefined;
  if (!member) return 'Alguien que ya no está en el equipo';
  return member.name?.trim() || member.email;
}

/** Texto de la columna «Cliente» cuando no es una ficha: cuántos salieron en la exportación. */
export function exportedCountText(rows: number | null): string {
  return plural(rows ?? 0, 'cliente', 'clientes');
}
````


Crea `src/lib/customers/rows.ts`:

````ts
import { z } from 'zod';
import { CUSTOMER_TAGS, RESERVATION_SOURCES, RESERVATION_STATUSES, type CustomerTag, type ReservationSource, type ReservationStatus } from '@/lib/reservations/codes';
import { AUDIT_ACTIONS, type AuditAction } from './audit';
import type { CsvCustomer } from './csv';
import type { DataExportReservation } from './data-document';

const int = z.number().int();
/** Instante de la BD → ms (null si no hay). */
const instant = z.string().transform((v, ctx) => {
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) {
    ctx.addIssue({ code: 'custom', message: 'fecha no válida' });
    return z.NEVER;
  }
  return ms;
});
const maybeInstant = instant.nullable();
/** Solo las etiquetas conocidas, en su orden. */
const tags = z.array(z.string()).transform((v): CustomerTag[] => CUSTOMER_TAGS.filter((t) => v.includes(t)));

// Lista ---------------------------------------------------------------------------------------------------------
export type CustomerListItem = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  tags: CustomerTag[];
  visitsCount: number;
  noShowCount: number;
  lastVisitMs: number | null;
  marketingOptIn: boolean;
  anonymized: boolean;
};
export type CustomerList = { total: number; customers: CustomerListItem[] };

const listSchema = z.object({
  total: int,
  customers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      phone: z.string().nullable(),
      email: z.string().nullable(),
      tags,
      visits_count: int,
      no_show_count: int,
      last_visit_at: maybeInstant,
      marketing_opt_in: z.boolean(),
      anonymized_at: maybeInstant,
    }),
  ),
});

/** JSON de search_customers → lista. Lanza si no tiene la forma esperada. */
export function parseCustomerList(json: unknown): CustomerList {
  const d = listSchema.parse(json);
  return {
    total: d.total,
    customers: d.customers.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      tags: c.tags,
      visitsCount: c.visits_count,
      noShowCount: c.no_show_count,
      lastVisitMs: c.last_visit_at,
      marketingOptIn: c.marketing_opt_in,
      anonymized: c.anonymized_at !== null,
    })),
  };
}

// Ficha ---------------------------------------------------------------------------------------------------------
export const CUSTOMER_COLUMNS =
  'id, name, phone, email, notes, tags, visits_count, no_show_count, cancel_count, last_visit_at, marketing_opt_in, marketing_opt_in_at, anonymized_at, created_at';

export type CustomerDetail = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  tags: CustomerTag[];
  visitsCount: number;
  noShowCount: number;
  cancelCount: number;
  lastVisitMs: number | null;
  marketingOptIn: boolean;
  marketingOptInMs: number | null;
  anonymizedMs: number | null;
  createdMs: number;
};

const detailSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  notes: z.string().nullable(),
  tags,
  visits_count: int,
  no_show_count: int,
  cancel_count: int,
  last_visit_at: maybeInstant,
  marketing_opt_in: z.boolean(),
  marketing_opt_in_at: maybeInstant,
  anonymized_at: maybeInstant,
  created_at: instant,
});

export function parseCustomerDetail(row: unknown): CustomerDetail {
  const c = detailSchema.parse(row);
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    notes: c.notes,
    tags: c.tags,
    visitsCount: c.visits_count,
    noShowCount: c.no_show_count,
    cancelCount: c.cancel_count,
    lastVisitMs: c.last_visit_at,
    marketingOptIn: c.marketing_opt_in,
    marketingOptInMs: c.marketing_opt_in_at,
    anonymizedMs: c.anonymized_at,
    createdMs: c.created_at,
  };
}

// Reservas del cliente ------------------------------------------------------------------------------------------
export const RESERVATION_COLUMNS = 'id, starts_at, party_size, status, source';
export type CustomerReservation = { id: string; startMs: number; partySize: number; status: ReservationStatus; source: ReservationSource };

const reservationSchema = z.object({
  id: z.string(),
  starts_at: instant,
  party_size: int,
  status: z.enum(RESERVATION_STATUSES),
  source: z.enum(RESERVATION_SOURCES),
});

export function parseCustomerReservations(rows: unknown): CustomerReservation[] {
  return z
    .array(reservationSchema)
    .parse(rows)
    .map((r) => ({ id: r.id, startMs: r.starts_at, partySize: r.party_size, status: r.status, source: r.source }));
}

/**
 * Las que impiden borrar sus datos (igual que public.customer_has_upcoming): pendientes o confirmadas que aún no han
 * empezado, o en mesa. De la más próxima a la más lejana.
 */
export function upcomingBlockers(reservations: readonly CustomerReservation[], nowMs = Date.now()): CustomerReservation[] {
  return reservations
    .filter((r) => r.status === 'seated' || ((r.status === 'pending' || r.status === 'confirmed') && r.startMs > nowMs))
    .sort((a, b) => a.startMs - b.startMs);
}

// Exportación CSV y PDF -----------------------------------------------------------------------------------------
export const CSV_COLUMNS = 'id, name, email, phone, marketing_opt_in_at, visits_count, last_visit_at';

const csvSchema = z.object({
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  marketing_opt_in_at: maybeInstant,
  visits_count: int,
  last_visit_at: maybeInstant,
});

export function parseCsvCustomers(rows: unknown): CsvCustomer[] {
  return z
    .array(csvSchema)
    .parse(rows)
    .map((c) => ({
      name: c.name,
      email: c.email,
      phone: c.phone,
      marketingOptInMs: c.marketing_opt_in_at,
      visitsCount: c.visits_count,
      lastVisitMs: c.last_visit_at,
    }));
}

export const EXPORT_RESERVATION_COLUMNS = 'id, starts_at, party_size, status, source, notes, internal_notes, privacy_accepted_at';

const exportReservationSchema = z.object({
  starts_at: instant,
  party_size: int,
  status: z.enum(RESERVATION_STATUSES),
  source: z.enum(RESERVATION_SOURCES),
  notes: z.string().nullable(),
  internal_notes: z.string().nullable(),
  privacy_accepted_at: maybeInstant,
});

export function parseExportReservations(rows: unknown): DataExportReservation[] {
  return z
    .array(exportReservationSchema)
    .parse(rows)
    .map((r) => ({
      startsMs: r.starts_at,
      partySize: r.party_size,
      status: r.status,
      source: r.source,
      notes: r.notes,
      internalNotes: r.internal_notes,
      privacyAcceptedMs: r.privacy_accepted_at,
    }));
}

// Registro ------------------------------------------------------------------------------------------------------
export const AUDIT_COLUMNS = 'id, customer_id, action, actor_id, rows, created_at';
export type AuditRow = { id: string; customerId: string | null; action: AuditAction; actorId: string | null; rows: number | null; createdMs: number };

const auditSchema = z.object({
  id: z.string(),
  customer_id: z.string().nullable(),
  action: z.enum(AUDIT_ACTIONS),
  actor_id: z.string().nullable(),
  rows: int.nullable(),
  created_at: instant,
});

export function parseAuditRows(rows: unknown): AuditRow[] {
  return z
    .array(auditSchema)
    .parse(rows)
    .map((r) => ({ id: r.id, customerId: r.customer_id, action: r.action, actorId: r.actor_id, rows: r.rows, createdMs: r.created_at }));
}
````


Crea `src/lib/customers/data.ts`:

````ts
import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { CsvCustomer } from './csv';
import type { DataExportInput } from './data-document';
import type { TeamMember } from './audit';
import type { CustomerListParams } from './list-params';
import {
  AUDIT_COLUMNS,
  CSV_COLUMNS,
  CUSTOMER_COLUMNS,
  EXPORT_RESERVATION_COLUMNS,
  parseAuditRows,
  parseCsvCustomers,
  parseCustomerDetail,
  parseCustomerList,
  parseCustomerReservations,
  parseExportReservations,
  RESERVATION_COLUMNS,
  type AuditRow,
  type CustomerDetail,
  type CustomerList,
  type CustomerReservation,
} from './rows';

/** PostgREST devuelve como mucho 1000 filas por petición: lo largo se lee por páginas. */
export const READ_PAGE = 1000;
export const HISTORY_LIMIT = 100;
export const AUDIT_PER_PAGE = 50;

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Todas las filas, pidiendo de READ_PAGE en READ_PAGE (la consulta tiene que ordenar de forma estable). */
export async function readAll<T>(fetchPage: (from: number, to: number) => Page<T>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += READ_PAGE) {
    const { data, error } = await fetchPage(from, from + READ_PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < READ_PAGE) return out;
  }
}

export type RestaurantFacts = { name: string; legalName: string | null; timeZone: string };

/** Nombre, razón social y zona horaria del restaurante (RLS: sus miembros y FByte en soporte). */
export async function getRestaurantFacts(restaurantId: string): Promise<RestaurantFacts> {
  const supabase = await createClient();
  const { data, error } = await supabase.from('restaurants').select('name, legal_name, timezone').eq('id', restaurantId).single();
  if (error || !data) throw new Error(`restaurants: ${error?.message ?? 'sin datos'}`);
  const r = data as { name: string; legal_name: string | null; timezone: string };
  return { name: r.name, legalName: r.legal_name, timeZone: r.timezone };
}

/** Una página de la lista, buscada y filtrada en la BD (search_customers, con RLS). */
export async function searchCustomers(restaurantId: string, p: CustomerListParams): Promise<CustomerList> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('search_customers', {
    p_restaurant_id: restaurantId,
    p_query: p.q,
    p_tag: p.tag,
    p_filter: p.filter,
    p_order: p.order,
    p_page: p.page,
  });
  if (error) throw new Error(`search_customers: ${error.message}`);
  return parseCustomerList(data);
}

/** La ficha de un cliente del restaurante, o null si no es suya. */
export async function getCustomer(restaurantId: string, customerId: string): Promise<CustomerDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .select(CUSTOMER_COLUMNS)
    .eq('id', customerId)
    .eq('restaurant_id', restaurantId)
    .maybeSingle();
  if (error) throw new Error(`customers: ${error.message}`);
  return data ? parseCustomerDetail(data) : null;
}

/** Sus reservas, de la más reciente a la más antigua (como mucho HISTORY_LIMIT), y cuántas tiene en total. */
export async function getCustomerReservations(
  restaurantId: string,
  customerId: string,
): Promise<{ items: CustomerReservation[]; total: number }> {
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from('reservations')
    .select(RESERVATION_COLUMNS, { count: 'exact' })
    .eq('restaurant_id', restaurantId)
    .eq('customer_id', customerId)
    .order('starts_at', { ascending: false })
    .order('id')
    .limit(HISTORY_LIMIT);
  if (error) throw new Error(`reservations: ${error.message}`);
  return { items: parseCustomerReservations(data ?? []), total: count ?? 0 };
}

/** Sus reservas pendientes, confirmadas o en mesa (de ellas salen las que impiden borrar sus datos). */
export async function getActiveReservations(restaurantId: string, customerId: string): Promise<CustomerReservation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('reservations')
    .select(RESERVATION_COLUMNS)
    .eq('restaurant_id', restaurantId)
    .eq('customer_id', customerId)
    .in('status', ['pending', 'confirmed', 'seated'])
    .order('starts_at')
    .limit(200);
  if (error) throw new Error(`reservations: ${error.message}`);
  return parseCustomerReservations(data ?? []);
}

/** Clientes con consentimiento comercial y sin anonimizar, para el CSV (todas las páginas). */
export async function getMarketingCustomers(restaurantId: string): Promise<CsvCustomer[]> {
  const supabase = await createClient();
  const rows = await readAll((from, to) =>
    supabase
      .from('customers')
      .select(CSV_COLUMNS)
      .eq('restaurant_id', restaurantId)
      .eq('marketing_opt_in', true)
      .is('anonymized_at', null)
      .order('name')
      .order('id')
      .range(from, to),
  );
  return parseCsvCustomers(rows);
}

/** Todo lo que va en el PDF de sus datos, o null si no es del restaurante o ya está anonimizada. */
export async function getCustomerDataExport(restaurantId: string, customerId: string, generatedMs: number): Promise<DataExportInput | null> {
  const customer = await getCustomer(restaurantId, customerId);
  if (!customer || customer.anonymizedMs !== null) return null;
  const supabase = await createClient();
  const [restaurant, rows] = await Promise.all([
    getRestaurantFacts(restaurantId),
    readAll((from, to) =>
      supabase
        .from('reservations')
        .select(EXPORT_RESERVATION_COLUMNS)
        .eq('restaurant_id', restaurantId)
        .eq('customer_id', customerId)
        .order('starts_at', { ascending: false })
        .order('id')
        .range(from, to),
    ),
  ]);
  return {
    restaurant,
    customer: {
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      tags: customer.tags,
      notes: customer.notes,
      visitsCount: customer.visitsCount,
      noShowCount: customer.noShowCount,
      cancelCount: customer.cancelCount,
      lastVisitMs: customer.lastVisitMs,
      createdMs: customer.createdMs,
      marketingOptIn: customer.marketingOptIn,
      marketingOptInMs: customer.marketingOptInMs,
    },
    reservations: parseExportReservations(rows),
    generatedMs,
  };
}

export type AuditEntryView = AuditRow & { customerName: string | null; customerAnonymized: boolean };
export type AuditPage = { total: number; entries: AuditEntryView[]; team: TeamMember[] };

/**
 * Una página del registro (RLS: el Administrador y FByte en soporte), de la más reciente a la más antigua, con el
 * nombre actual de cada cliente (anonimizado: «Cliente anonimizado») y el equipo para saber quién fue.
 */
export async function getAuditPage(restaurantId: string, page: number): Promise<AuditPage> {
  const supabase = await createClient();
  const from = (page - 1) * AUDIT_PER_PAGE;
  const [log, team] = await Promise.all([
    supabase
      .from('customer_audit_log')
      .select(AUDIT_COLUMNS, { count: 'exact' })
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, from + AUDIT_PER_PAGE - 1),
    supabase.rpc('restaurant_team', { p_restaurant_id: restaurantId }),
  ]);
  if (log.error) throw new Error(`customer_audit_log: ${log.error.message}`);
  if (team.error) throw new Error(`restaurant_team: ${team.error.message}`);
  const rows = parseAuditRows(log.data ?? []);
  const ids = [...new Set(rows.map((r) => r.customerId).filter((id): id is string => id !== null))];
  const names = new Map<string, { name: string; anonymized: boolean }>();
  if (ids.length > 0) {
    const { data, error } = await supabase.from('customers').select('id, name, anonymized_at').eq('restaurant_id', restaurantId).in('id', ids);
    if (error) throw new Error(`customers: ${error.message}`);
    for (const c of (data ?? []) as { id: string; name: string; anonymized_at: string | null }[]) {
      names.set(c.id, { name: c.name, anonymized: c.anonymized_at !== null });
    }
  }
  return {
    total: log.count ?? 0,
    entries: rows.map((r) => {
      const c = r.customerId ? names.get(r.customerId) : undefined;
      return { ...r, customerName: c?.name ?? null, customerAnonymized: c?.anonymized ?? false };
    }),
    team: ((team.data ?? []) as { user_id: string; full_name: string | null; email: string }[]).map((m) => ({
      userId: m.user_id,
      name: m.full_name,
      email: m.email,
    })),
  };
}
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit src/lib/customers`
Expected: `Tests  34 passed (34)` en 8 archivos.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers/audit.ts src/lib/customers/audit.test.ts src/lib/customers/rows.ts src/lib/customers/rows.test.ts src/lib/customers/data.ts src/lib/customers/data.test.ts
git commit -m "Clientes: textos del registro, filas de la BD y lecturas con RLS"
```

---

### Task 9: Validación de la ficha, errores de la BD y acciones (editar, quitar consentimiento, borrar)

**Files:**
- Create: `src/lib/customers/validation.ts`, `src/lib/actions/customers.ts`
- Modify: `src/lib/db-errors.ts`
- Create (prueba): `src/lib/customers/validation.test.ts`, `src/lib/actions/customers.test.ts`
- Modify (prueba): `src/lib/db-errors.test.ts`

**Interfaces:**
- Consumes: Task 2 (`update_customer`, `revoke_customer_marketing`), Task 3 (`anonymize_customer`); `runPanelAction(restaurantId, permission, fn, { publicData: false })` de `src/lib/actions/run.ts`; `dbError`, `mapDbError`; `fieldErrorsFrom`, `formStrings`, `type FormState` de `src/lib/forms.ts`; `normalizePhoneE164`; `uuidSchema`.
- Produces:
  - `validation.ts`: `CUSTOMER_NAME_MAX = 120`, `CUSTOMER_NOTES_MAX = 500`, `readCustomerForm(fd)`, `customerFormSchema` (salida `{ name; phone: string | null; email: string | null; notes: string | null; tags: CustomerTag[] }`), `type CustomerFormData`.
  - `db-errors.ts`: textos de `DUPLICATE_PHONE`, `DUPLICATE_EMAIL`, `CUSTOMER_ANONYMIZED` y `HAS_UPCOMING_RESERVATIONS`.
  - `src/lib/actions/customers.ts` (`'use server'`): `updateCustomer(prev: FormState, fd: FormData) → Promise<FormState>` (campos `restaurantId`, `customerId`, `name`, `phone`, `email`, `notes`, `tags[]`; los duplicados van como error del campo), `revokeMarketing(restaurantId, customerId) → Promise<FormState>`, `anonymizeCustomer(restaurantId, customerId) → Promise<FormState>`.

Lee antes `src/lib/actions/reservations.ts` y su prueba (mismo esqueleto con `runPanelAction` y la prueba que lo sustituye por un doble), `src/lib/booking/schemas.ts` (controles en nombre y notas) y la guía de server actions: `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md`. Editar y quitar el consentimiento usan `customers.view`; borrar, `customers.delete`. Los errores inesperados van por `dbError('clientes.<acción>', error)`: el log lleva el contexto y el mensaje de PostgREST, nunca los datos del formulario.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/customers/validation.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { fieldErrorsFrom } from '@/lib/forms';
import { customerFormSchema, readCustomerForm } from './validation';

const valid = { name: 'Ana García', phone: '612 34 56 78', email: ' Ana@Example.com ', notes: '', tags: [] as string[] };

function errors(input: Partial<typeof valid>) {
  const r = customerFormSchema.safeParse({ ...valid, ...input });
  return r.success ? {} : fieldErrorsFrom(r.error);
}

describe('formulario de la ficha del cliente', () => {
  it('normaliza: teléfono en E.164, email en minúsculas, vacíos a null y etiquetas en su orden sin repetir', () => {
    expect(customerFormSchema.parse({ ...valid, tags: ['problem', 'vip', 'vip'] })).toEqual({
      name: 'Ana García',
      phone: '+34612345678',
      email: 'ana@example.com',
      notes: null,
      tags: ['vip', 'problem'],
    });
    expect(customerFormSchema.parse({ ...valid, phone: ' ', email: '' })).toMatchObject({ phone: null, email: null });
    expect(customerFormSchema.parse({ ...valid, phone: '+33 6 12 34 56 78' }).phone).toBe('+33612345678');
  });

  it('notas: los saltos de línea de Windows quedan en \\n, se recortan y admiten tabulador', () => {
    expect(customerFormSchema.parse({ ...valid, notes: '  Mesa del fondo.\r\nSin gluten.\rOtra\tcosa. ' }).notes).toBe(
      'Mesa del fondo.\nSin gluten.\nOtra\tcosa.',
    );
    expect(customerFormSchema.parse({ ...valid, notes: 'x'.repeat(500) }).notes).toHaveLength(500);
  });

  it('mensajes junto a cada campo', () => {
    expect(errors({ name: '  ' })).toEqual({ name: 'Escribe su nombre.' });
    expect(errors({ name: 'x'.repeat(121) })).toEqual({ name: 'El nombre puede tener como mucho 120 caracteres.' });
    expect(errors({ name: 'Ana\u0007' })).toEqual({ name: 'El nombre lleva caracteres que no valen.' });
    expect(errors({ name: 'Ana‮odnum' })).toEqual({ name: 'El nombre lleva caracteres que no valen.' });
    expect(errors({ name: '​' })).toEqual({ name: 'El nombre lleva caracteres que no valen.' });
    expect(errors({ phone: '123' })).toEqual({ phone: 'Ese teléfono no parece correcto. Si es de fuera, empieza por + y el prefijo.' });
    expect(errors({ email: 'no-es-email' })).toEqual({ email: 'Ese email no parece correcto.' });
    expect(errors({ email: `${'x'.repeat(250)}@a.es` })).toEqual({ email: 'Ese email no parece correcto.' });
    expect(errors({ notes: 'x'.repeat(501) })).toEqual({ notes: 'Como mucho 500 caracteres.' });
    expect(errors({ notes: 'Hola\u0000' })).toEqual({ notes: 'Las notas llevan caracteres que no valen.' });
    expect(errors({ tags: ['oro'] })).toEqual({ tags: 'Elige las etiquetas de la lista.' });
  });

  it('lee el formulario (las etiquetas, todas las marcadas)', () => {
    const fd = new FormData();
    fd.append('name', 'Ana');
    fd.append('tags', 'vip');
    fd.append('tags', 'regular');
    expect(readCustomerForm(fd)).toEqual({ name: 'Ana', phone: '', email: '', notes: '', tags: ['vip', 'regular'] });
  });
});
````


Crea `src/lib/actions/customers.test.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mapDbError } from '@/lib/db-errors';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';

const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async () => ({ data: null, error: null }),
);
vi.mock('./run', () => ({
  runPanelAction: vi.fn(async (_r: string, _p: string, fn: (supabase: unknown, ctx: unknown) => unknown) => fn({ rpc }, {})),
}));

const { runPanelAction } = await import('./run');
const { anonymizeCustomer, revokeMarketing, updateCustomer } = await import('./customers');

function form(values: Record<string, string | string[]>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) for (const x of [v].flat()) fd.append(k, x);
  return fd;
}

const customerForm = { restaurantId: R, customerId: C, name: ' Ana ', phone: '612345678', email: 'ANA@example.com', notes: 'Hola\r\nadiós', tags: ['vip'] };

beforeEach(() => {
  rpc.mockClear();
  vi.mocked(runPanelAction).mockClear();
});

it('permisos: editar y quitar el consentimiento con customers.view; borrar, con customers.delete; nada en la web pública', async () => {
  await updateCustomer({}, form(customerForm));
  await revokeMarketing(R, C);
  await anonymizeCustomer(R, C);
  expect(vi.mocked(runPanelAction).mock.calls.map((c) => [c[0], c[1], c[3]])).toEqual([
    [R, 'customers.view', { publicData: false }],
    [R, 'customers.view', { publicData: false }],
    [R, 'customers.delete', { publicData: false }],
  ]);
});

describe('updateCustomer', () => {
  it('manda los datos normalizados a update_customer', async () => {
    expect(await updateCustomer({}, form(customerForm))).toEqual({ success: 'Cambios guardados.' });
    expect(rpc).toHaveBeenCalledWith('update_customer', {
      p_customer_id: C,
      p_name: 'Ana',
      p_phone: '+34612345678',
      p_email: 'ana@example.com',
      p_notes: 'Hola\nadiós',
      p_tags: ['vip'],
    });
  });

  it('con errores de campo no llama a la BD; con un id raro, tampoco', async () => {
    expect(await updateCustomer({}, form({ ...customerForm, name: '', email: 'x' }))).toEqual({
      fieldErrors: { name: 'Escribe su nombre.', email: 'Ese email no parece correcto.' },
    });
    expect(await updateCustomer({}, form({ ...customerForm, customerId: 'no' }))).toEqual({ error: mapDbError('INVALID_INPUT') });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('teléfono o email de otra ficha: el error va junto al campo', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'DUPLICATE_PHONE' } });
    expect(await updateCustomer({}, form(customerForm))).toEqual({ fieldErrors: { phone: 'Ya hay otro cliente con ese teléfono.' } });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'DUPLICATE_EMAIL' } });
    expect(await updateCustomer({}, form(customerForm))).toEqual({ fieldErrors: { email: 'Ya hay otro cliente con ese email.' } });
  });

  it('un error inesperado: texto genérico y registro sin datos del cliente', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } });
    expect(await updateCustomer({}, form(customerForm))).toEqual({ error: mapDbError(undefined) });
    expect(log).toHaveBeenCalledWith('[clientes.updateCustomer]', 'connection reset');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Ana|612345678|example\.com/);
    log.mockRestore();
  });
});

describe('revokeMarketing y anonymizeCustomer', () => {
  it('llaman a su función con el id del cliente', async () => {
    expect(await revokeMarketing(R, C)).toEqual({ success: 'Consentimiento quitado. Ya no saldrá en la exportación de clientes.' });
    expect(rpc).toHaveBeenLastCalledWith('revoke_customer_marketing', { p_customer_id: C });
    expect(await anonymizeCustomer(R, C)).toEqual({ success: 'Datos borrados. Sus reservas se quedan, sin datos personales, para tus estadísticas.' });
    expect(rpc).toHaveBeenLastCalledWith('anonymize_customer', { p_customer_id: C });
  });

  it('con reservas por delante o ya anonimizada: el texto de la BD', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'HAS_UPCOMING_RESERVATIONS' } });
    expect(await anonymizeCustomer(R, C)).toEqual({ error: 'Este cliente tiene reservas por delante. Cancélalas antes de borrar sus datos.' });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'CUSTOMER_ANONYMIZED' } });
    expect(await revokeMarketing(R, C)).toEqual({ error: 'Los datos de este cliente ya están borrados.' });
  });

  it('un id que no es un uuid no llega a la BD', async () => {
    expect(await revokeMarketing(R, 'x')).toEqual({ error: mapDbError('INVALID_INPUT') });
    expect(await anonymizeCustomer(R, '')).toEqual({ error: mapDbError('INVALID_INPUT') });
    expect(rpc).not.toHaveBeenCalled();
  });
});
````


En `src/lib/db-errors.test.ts`, sustituye:

````ts
  ['new row for relation "customers" violates check constraint "customers_email_check"', 'Ese email no parece correcto.'],
])
````

por:

````ts
  ['new row for relation "customers" violates check constraint "customers_email_check"', 'Ese email no parece correcto.'],
  ['DUPLICATE_PHONE', 'Ya hay otro cliente con ese teléfono.'],
  ['DUPLICATE_EMAIL', 'Ya hay otro cliente con ese email.'],
  ['CUSTOMER_ANONYMIZED', 'Los datos de este cliente ya están borrados.'],
  ['HAS_UPCOMING_RESERVATIONS', 'Este cliente tiene reservas por delante. Cancélalas antes de borrar sus datos.'],
])
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project unit src/lib/customers/validation.test.ts src/lib/actions/customers.test.ts src/lib/db-errors.test.ts`
Expected: FAIL: `Cannot find module ./validation` / `./customers`; en `db-errors.test.ts`, las 4 filas nuevas dan el texto genérico.

- [ ] **Step 3: Implementa**

Crea `src/lib/customers/validation.ts`:

````ts
import { z } from 'zod';
import { formStrings } from '@/lib/forms';
import { CUSTOMER_TAGS, type CustomerTag } from '@/lib/reservations/codes';
import { normalizePhoneE164 } from '@/lib/reservations/phone';

export const CUSTOMER_NAME_MAX = 120;
export const CUSTOMER_NOTES_MAX = 500;

/** Controles (Cc), mitades de par suplente sueltas (Cs) y marcas de dirección (podrían dar la vuelta al texto). */
const BAD_NAME_CHARS = /[\p{Cc}\p{Cs}‪-‮⁦-⁩]/u;
/** En las notas valen además el salto de línea y el tabulador. */
const hasBadNotesChar = (v: string) => /[\p{Cc}\p{Cs}]/u.test(v.replace(/[\n\t]/g, ''));

/** Lo que llega del formulario de la ficha (los campos que falten llegan como ''). */
export function readCustomerForm(fd: FormData) {
  return {
    ...formStrings(fd, ['name', 'phone', 'email', 'notes']),
    tags: fd.getAll('tags').filter((v): v is string => typeof v === 'string'),
  };
}

/** Ficha del cliente: lo mismo que comprueba public.update_customer, con mensajes junto a cada campo. */
export const customerFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Escribe su nombre.')
    .max(CUSTOMER_NAME_MAX, `El nombre puede tener como mucho ${CUSTOMER_NAME_MAX} caracteres.`)
    .refine((v) => !BAD_NAME_CHARS.test(v) && /[\p{L}\p{N}]/u.test(v), 'El nombre lleva caracteres que no valen.'),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === '') return null;
      const phone = normalizePhoneE164(v);
      if (!phone) {
        ctx.addIssue({ code: 'custom', message: 'Ese teléfono no parece correcto. Si es de fuera, empieza por + y el prefijo.' });
        return z.NEVER;
      }
      return phone;
    }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v, ctx) => {
      if (v === '') return null;
      if (v.length > 254 || !z.email().safeParse(v).success) {
        ctx.addIssue({ code: 'custom', message: 'Ese email no parece correcto.' });
        return z.NEVER;
      }
      return v;
    }),
  // Los navegadores mandan los saltos de línea de un textarea como \r\n: se dejan en \n.
  notes: z
    .string()
    .transform((v) => v.replace(/\r\n?/g, '\n').trim())
    .pipe(
      z
        .string()
        .max(CUSTOMER_NOTES_MAX, `Como mucho ${CUSTOMER_NOTES_MAX} caracteres.`)
        .refine((v) => !hasBadNotesChar(v), 'Las notas llevan caracteres que no valen.'),
    )
    .transform((v) => (v === '' ? null : v)),
  tags: z.array(z.string()).transform((v, ctx): CustomerTag[] => {
    if (v.some((t) => !(CUSTOMER_TAGS as readonly string[]).includes(t))) {
      ctx.addIssue({ code: 'custom', message: 'Elige las etiquetas de la lista.' });
      return z.NEVER;
    }
    return CUSTOMER_TAGS.filter((t) => v.includes(t));
  }),
});

export type CustomerFormData = z.output<typeof customerFormSchema>;
````


En `src/lib/db-errors.ts`, sustituye:

````ts
  [/booking_settings_notification_email_check/, 'Ese email no parece correcto.'],
];
````

por:

````ts
  [/booking_settings_notification_email_check/, 'Ese email no parece correcto.'],
  // Hito 5A: clientes y RGPD
  [/DUPLICATE_PHONE/, 'Ya hay otro cliente con ese teléfono.'],
  [/DUPLICATE_EMAIL/, 'Ya hay otro cliente con ese email.'],
  [/CUSTOMER_ANONYMIZED/, 'Los datos de este cliente ya están borrados.'],
  [/HAS_UPCOMING_RESERVATIONS/, 'Este cliente tiene reservas por delante. Cancélalas antes de borrar sus datos.'],
];
````


Crea `src/lib/actions/customers.ts`:

````ts
'use server';

import { customerFormSchema, readCustomerForm } from '@/lib/customers/validation';
import { dbError, mapDbError } from '@/lib/db-errors';
import { fieldErrorsFrom, type FormState } from '@/lib/forms';
import { uuidSchema } from '@/lib/validation/schemas';
import { runPanelAction } from './run';

// Los clientes no salen en la web pública: solo se refresca el panel.
const PANEL_ONLY = { publicData: false };
const isUuid = (value: unknown): value is string => typeof value === 'string' && uuidSchema.safeParse(value).success;

function field(fd: FormData, key: string): string {
  const value = fd.get(key);
  return typeof value === 'string' ? value : '';
}

/** Editar la ficha (los tres roles). Teléfono o email de otra ficha: el error va junto al campo. */
export async function updateCustomer(_prev: FormState, fd: FormData): Promise<FormState> {
  const customerId = field(fd, 'customerId');
  if (!isUuid(customerId)) return { error: mapDbError('INVALID_INPUT') };
  const parsed = customerFormSchema.safeParse(readCustomerForm(fd));
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error) };
  const d = parsed.data;
  return runPanelAction(
    field(fd, 'restaurantId'),
    'customers.view',
    async (supabase): Promise<FormState> => {
      const { error } = await supabase.rpc('update_customer', {
        p_customer_id: customerId,
        p_name: d.name,
        p_phone: d.phone,
        p_email: d.email,
        p_notes: d.notes,
        p_tags: d.tags,
      });
      if (error) {
        if (/DUPLICATE_PHONE/.test(error.message)) return { fieldErrors: { phone: mapDbError(error.message) } };
        if (/DUPLICATE_EMAIL/.test(error.message)) return { fieldErrors: { email: mapDbError(error.message) } };
        return { error: dbError('clientes.updateCustomer', error) };
      }
      return { success: 'Cambios guardados.' };
    },
    PANEL_ONLY,
  );
}

/** «Quitar consentimiento» (los tres roles): deja de salir en la exportación CSV. */
export async function revokeMarketing(restaurantId: string, customerId: string): Promise<FormState> {
  if (!isUuid(customerId)) return { error: mapDbError('INVALID_INPUT') };
  return runPanelAction(
    restaurantId,
    'customers.view',
    async (supabase) => {
      const { error } = await supabase.rpc('revoke_customer_marketing', { p_customer_id: customerId });
      if (error) return { error: dbError('clientes.revokeMarketing', error) };
      return { success: 'Consentimiento quitado. Ya no saldrá en la exportación de clientes.' };
    },
    PANEL_ONLY,
  );
}

/** «Borrar sus datos» (solo el Administrador): la ficha y sus reservas quedan sin datos personales. */
export async function anonymizeCustomer(restaurantId: string, customerId: string): Promise<FormState> {
  if (!isUuid(customerId)) return { error: mapDbError('INVALID_INPUT') };
  return runPanelAction(
    restaurantId,
    'customers.delete',
    async (supabase) => {
      const { error } = await supabase.rpc('anonymize_customer', { p_customer_id: customerId });
      if (error) return { error: dbError('clientes.anonymizeCustomer', error) };
      return { success: 'Datos borrados. Sus reservas se quedan, sin datos personales, para tus estadísticas.' };
    },
    PANEL_ONLY,
  );
}
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit src/lib/customers/validation.test.ts src/lib/actions/customers.test.ts src/lib/db-errors.test.ts`
Expected: `Tests  83 passed (83)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/customers/validation.ts src/lib/customers/validation.test.ts src/lib/db-errors.ts src/lib/db-errors.test.ts src/lib/actions/customers.ts src/lib/actions/customers.test.ts
git commit -m "Clientes: validación de la ficha y acciones para editar, quitar el consentimiento y borrar"
```

---

### Task 10: Exportar a CSV (route handler POST, solo el Administrador)

**Files:**
- Create: `src/app/panel/[restaurantId]/clientes/exportar/route.ts`
- Create (prueba): `src/app/panel/[restaurantId]/clientes/exportar/route.test.ts`

**Interfaces:**
- Consumes: Task 2 (`log_customer_export`), Task 5 (`isoDateInZone`), Task 6 (`customersCsv`, `csvFileName`), Task 8 (`getMarketingCustomers`, `getRestaurantFacts`); `requirePanelAccess(restaurantId, 'customers.export') → PanelContext` (`readOnly`, `restaurant.slug`, `restaurant.status`); `dbError`; `createClient`.
- Produces: `POST /panel/[restaurantId]/clientes/exportar` → `200 text/csv; charset=utf-8` con `Content-Disposition: attachment; filename="clientes-<slug>-<AAAA-MM-DD>.csv"` y `Cache-Control: private, no-store`; si falla la lectura o la anotación, `303` a `/panel/[restaurantId]/clientes?aviso=error-exportar`; FByte en soporte o restaurante desactivado, 404. (La Task 12 pone el botón.)

Lee antes las guías de Next 16: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md` (métodos, `params` como promesa), `01-app/01-getting-started/15-route-handlers.md`, `01-app/03-api-reference/04-functions/not-found.md` («Serving a 404 from a Route Handler») y `01-app/03-api-reference/04-functions/next-response.md` (`NextResponse.redirect(url, 303)`). Mira también `src/app/panel/[restaurantId]/menu/qr/pdf/route.ts` (descarga con `Content-Disposition`). `requirePanelAccess` y `notFound()` van **fuera** del `try`. Decisión 16: se anota antes de devolver el archivo; si no se puede anotar, no hay archivo.

- [ ] **Step 1: Escribe la prueba que falla**

Crea `src/app/panel/[restaurantId]/clientes/exportar/route.test.ts`:

````ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { CsvCustomer } from '@/lib/customers/csv';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
let ctx: PanelContext;
let rows: CsvCustomer[];
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({
  getMarketingCustomers: vi.fn(async () => rows),
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));
const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async () => ({ data: null, error: null }),
);
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc })) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { getMarketingCustomers } = await import('@/lib/customers/data');
const { POST } = await import('./route');

const context = (readOnly = false, status: PanelContext['restaurant']['status'] = 'active'): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status },
  role: 'admin',
  readOnly,
});
const post = () => POST(new Request(`https://mesa.test/panel/${R}/clientes/exportar`, { method: 'POST' }), { params: Promise.resolve({ restaurantId: R }) });

beforeEach(() => {
  ctx = context();
  rows = [
    { name: 'Ana', email: 'ana@example.com', phone: '+34612345678', marketingOptInMs: Date.parse('2026-01-01T10:00:00Z'), visitsCount: 2, lastVisitMs: null },
    { name: '=Malo', email: 'malo@example.com', phone: null, marketingOptInMs: null, visitsCount: 0, lastVisitMs: null },
  ];
  rpc.mockClear();
});

describe('POST /panel/[id]/clientes/exportar', () => {
  it('pide customers.export, anota cuántos y devuelve el CSV como descarga sin caché', async () => {
    const res = await post();
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.export');
    expect(rpc).toHaveBeenCalledWith('log_customer_export', { p_restaurant_id: R, p_rows: 2 });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename="clientes-la-taberna-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('Ana;ana@example.com;612 34 56 78;01/01/2026;2;');
    expect(text).toContain("'=Malo;");
  });

  it('si no se puede anotar, no hay archivo: vuelve a la lista con un aviso (303) y lo registra sin datos', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } });
    const res = await post();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`https://mesa.test/panel/${R}/clientes?aviso=error-exportar`);
    expect(log).toHaveBeenCalledWith('[clientes.exportar]', 'connection reset');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/ana@example|Malo/);
    log.mockRestore();
  });

  it('si falla la lectura, tampoco hay archivo', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(getMarketingCustomers).mockRejectedValueOnce(new Error('customers: boom'));
    const res = await post();
    expect(res.status).toBe(303);
    expect(rpc).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('FByte en soporte o un restaurante desactivado: 404 sin anotar nada', async () => {
    ctx = context(true);
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    ctx = context(false, 'disabled');
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(rpc).not.toHaveBeenCalled();
  });
});
````


- [ ] **Step 2: Comprueba que falla**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/exportar/route.test.ts'`
Expected: FAIL: `Cannot find module ./route`.

- [ ] **Step 3: Implementa**

Crea `src/app/panel/[restaurantId]/clientes/exportar/route.ts`:

````ts
import { notFound } from 'next/navigation';
import { NextResponse } from 'next/server';
import { requirePanelAccess } from '@/lib/auth/guards';
import { csvFileName, customersCsv } from '@/lib/customers/csv';
import { getMarketingCustomers, getRestaurantFacts } from '@/lib/customers/data';
import { isoDateInZone } from '@/lib/customers/format';
import { dbError } from '@/lib/db-errors';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * «Exportar a CSV» (solo el Administrador, con un formulario POST: un enlace de otra web no la dispara). Solo los
 * clientes con consentimiento comercial y sin anonimizar. Se anota en el registro antes de entregar el archivo; si no
 * se puede anotar (o falla la lectura), no hay archivo: vuelve a la lista con un aviso.
 */
export async function POST(request: Request, { params }: { params: Promise<{ restaurantId: string }> }) {
  const { restaurantId } = await params;
  const ctx = await requirePanelAccess(restaurantId, 'customers.export');
  // FByte en soporte (y un restaurante desactivado) no exporta.
  if (ctx.readOnly || ctx.restaurant.status === 'disabled') notFound();
  const back = NextResponse.redirect(new URL(`/panel/${restaurantId}/clientes?aviso=error-exportar`, request.url), 303);

  let body: string;
  let fileName: string;
  try {
    const [rows, facts] = await Promise.all([getMarketingCustomers(restaurantId), getRestaurantFacts(restaurantId)]);
    body = customersCsv(rows, facts.timeZone);
    fileName = csvFileName(ctx.restaurant.slug, isoDateInZone(Date.now(), facts.timeZone));
    const supabase = await createClient();
    const { error } = await supabase.rpc('log_customer_export', { p_restaurant_id: restaurantId, p_rows: rows.length });
    if (error) {
      dbError('clientes.exportar', error);
      return back;
    }
  } catch (e) {
    console.error('[clientes.exportar]', e instanceof Error ? e.message : '(sin mensaje)');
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


- [ ] **Step 4: Comprueba que pasa**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/exportar/route.test.ts'`
Expected: `Tests  4 passed (4)`.

- [ ] **Step 5: Commit**

```bash
git add 'src/app/panel/[restaurantId]/clientes/exportar/route.ts' 'src/app/panel/[restaurantId]/clientes/exportar/route.test.ts'
git commit -m "Clientes: exportar a CSV los que aceptaron comunicaciones comerciales"
```

---

### Task 11: Descargar sus datos en PDF (route handler POST, solo el Administrador)

**Files:**
- Create: `src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.ts`
- Create (prueba): `src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.test.ts`

**Interfaces:**
- Consumes: Task 2 (`log_customer_download`), Task 5 (`isoDateInZone`), Task 7 (`customerDataDocument`, `buildCustomerDataPdf`, `SAMPLE_EXPORT`), Task 8 (`getCustomerDataExport`); `requirePanelAccess(restaurantId, 'customers.export')`; `uuidSchema`; `dbError`; `createClient`.
- Produces: `POST /panel/[restaurantId]/clientes/[customerId]/datos` → `200 application/pdf` con `Content-Disposition: attachment; filename="datos-cliente-<8 primeros del id>-<AAAA-MM-DD>.pdf"` y `Cache-Control: private, no-store`; si falla la lectura, el PDF o la anotación, `303` a la ficha con `?aviso=error-descarga`; ficha inexistente o anonimizada, id que no es un uuid, FByte en soporte o restaurante desactivado: 404. (La Task 15 pone el botón; la Task 13 el aviso.)

Lee antes las mismas guías que en la Task 10. El nombre del archivo no lleva el nombre del cliente (quedaría en el historial de descargas del navegador).

- [ ] **Step 1: Escribe la prueba que falla**

Crea `src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.test.ts`:

````ts
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { DataExportInput } from '@/lib/customers/data-document';
import { SAMPLE_EXPORT } from '@/lib/customers/fixtures';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
let ctx: PanelContext;
let input: DataExportInput | null;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({ getCustomerDataExport: vi.fn(async () => input) }));
const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async () => ({ data: null, error: null }),
);
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ rpc })) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { getCustomerDataExport } = await import('@/lib/customers/data');
const { POST } = await import('./route');

const context = (readOnly = false): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role: 'admin',
  readOnly,
});
const post = (customerId = C) =>
  POST(new Request(`https://mesa.test/panel/${R}/clientes/${customerId}/datos`, { method: 'POST' }), {
    params: Promise.resolve({ restaurantId: R, customerId }),
  });

beforeEach(() => {
  ctx = context();
  input = SAMPLE_EXPORT;
  rpc.mockClear();
  vi.mocked(getCustomerDataExport).mockClear();
});

describe('POST /panel/[id]/clientes/[customerId]/datos', () => {
  it('pide customers.export, anota la descarga y devuelve un PDF sin caché ni datos del cliente en el nombre', async () => {
    const res = await post();
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.export');
    expect(getCustomerDataExport).toHaveBeenCalledWith(R, C, expect.any(Number));
    expect(rpc).toHaveBeenCalledWith('log_customer_download', { p_customer_id: C });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="datos-cliente-22222222-2026-12-02.pdf"');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const doc = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    expect(doc.getTitle()).toBe('Datos de Ana Núñez');
  });

  it('si no se puede anotar, no hay PDF: vuelve a la ficha con un aviso', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'CUSTOMER_ANONYMIZED' } });
    let res = await post();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`https://mesa.test/panel/${R}/clientes/${C}?aviso=error-descarga`);
    vi.mocked(getCustomerDataExport).mockRejectedValueOnce(new Error('reservations: boom'));
    res = await post();
    expect(res.status).toBe(303);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Ana|ana@example/);
    log.mockRestore();
  });

  it('404: ficha que no existe o anonimizada, id raro y FByte en soporte (sin anotar nada)', async () => {
    input = null;
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    input = SAMPLE_EXPORT;
    await expect(post('no-es-un-id')).rejects.toThrow('NEXT_NOT_FOUND');
    ctx = context(true);
    await expect(post()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(rpc).not.toHaveBeenCalled();
  });
});
````


- [ ] **Step 2: Comprueba que falla**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.test.ts'`
Expected: FAIL: `Cannot find module ./route`.

- [ ] **Step 3: Implementa**

Crea `src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.ts`:

````ts
import { notFound } from 'next/navigation';
import { NextResponse } from 'next/server';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getCustomerDataExport } from '@/lib/customers/data';
import { customerDataDocument } from '@/lib/customers/data-document';
import { buildCustomerDataPdf } from '@/lib/customers/data-pdf';
import { isoDateInZone } from '@/lib/customers/format';
import { dbError } from '@/lib/db-errors';
import { createClient } from '@/lib/supabase/server';
import { uuidSchema } from '@/lib/validation/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * «Descargar sus datos» (derecho de acceso; solo el Administrador, con un formulario POST): PDF A4 con la ficha, los
 * consentimientos, las notas internas y todas sus reservas. Se anota en el registro antes de entregarlo; si no se puede,
 * no hay archivo y vuelve a la ficha con un aviso. Una ficha anonimizada no se descarga (404). El nombre del archivo no
 * lleva datos del cliente.
 */
export async function POST(request: Request, { params }: { params: Promise<{ restaurantId: string; customerId: string }> }) {
  const { restaurantId, customerId } = await params;
  const ctx = await requirePanelAccess(restaurantId, 'customers.export');
  if (ctx.readOnly || ctx.restaurant.status === 'disabled' || !uuidSchema.safeParse(customerId).success) notFound();
  const back = NextResponse.redirect(new URL(`/panel/${restaurantId}/clientes/${customerId}?aviso=error-descarga`, request.url), 303);

  let input: Awaited<ReturnType<typeof getCustomerDataExport>>;
  try {
    input = await getCustomerDataExport(restaurantId, customerId, Date.now());
  } catch (e) {
    console.error('[clientes.descargar]', e instanceof Error ? e.message : '(sin mensaje)');
    return back;
  }
  if (!input) notFound();

  let pdf: Uint8Array;
  try {
    pdf = await buildCustomerDataPdf(customerDataDocument(input));
    const supabase = await createClient();
    const { error } = await supabase.rpc('log_customer_download', { p_customer_id: customerId });
    if (error) {
      dbError('clientes.descargar', error);
      return back;
    }
  } catch (e) {
    console.error('[clientes.descargar]', e instanceof Error ? e.message : '(sin mensaje)');
    return back;
  }
  const fileName = `datos-cliente-${customerId.slice(0, 8)}-${isoDateInZone(input.generatedMs, input.restaurant.timeZone)}.pdf`;
  return new Response(new Uint8Array(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
````


- [ ] **Step 4: Comprueba que pasa**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.test.ts'`
Expected: `Tests  3 passed (3)`.

- [ ] **Step 5: Commit**

```bash
git add 'src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.ts' 'src/app/panel/[restaurantId]/clientes/[customerId]/datos/route.test.ts'
git commit -m "Clientes: descargar los datos de un cliente en PDF"
```

---

### Task 12: Navegación «Clientes» y lista (búsqueda, filtros, orden, páginas y «Exportar a CSV»)

**Files:**
- Modify: `src/lib/panel-nav.ts`
- Modify (prueba): `src/lib/panel-nav.test.ts`
- Create: `src/components/customers/CustomersNav.tsx`, `src/components/customers/CustomerBadges.tsx`, `src/app/panel/[restaurantId]/clientes/page.tsx`
- Create (prueba): `src/app/panel/[restaurantId]/clientes/page.test.tsx`

**Interfaces:**
- Consumes: Task 5 (`parseCustomerListParams`, `customerListHref`, `formValues`, `isFiltered`, `pageCount`, `TAG_OPTIONS`, `FILTER_OPTIONS`, `ORDER_OPTIONS`, `MAX_QUERY_LENGTH`, `dateInZone`, `plural`), Task 8 (`searchCustomers`, `getRestaurantFacts`, `type CustomerList`), Task 10 (ruta `POST …/clientes/exportar`); `requirePanelAccess(restaurantId, 'customers.view')`, `can(role, permission)`; `SelectField`, `inputClass`, `buttonClass`, `Notice`; `formatPhoneDisplay`; `next/form`.
- Produces:
  - Menú: «Clientes» (`/panel/[id]/clientes`, `customers.view`) entre «Reservas» y «Local».
  - `CustomersNav({ restaurantId, current: 'lista' | 'registro' | null, canSeeLog })` (el «Registro», solo con `customers.delete`).
  - `CustomerTagList({ tags })` y `MarketingBadge({ optedIn })` (icono y texto «Sí»/«No»).
  - Página `/panel/[restaurantId]/clientes` (`?q=&tag=&filtro=&orden=&pagina=`, `?aviso=error-exportar`).

Lee antes las guías de Next 16: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md` (`searchParams` es una promesa) y `01-app/03-api-reference/02-components/form.md` (`<Form action="/ruta">` de `next/form`: envía por `GET`, añade los campos a la URL y navega en el cliente). Mira también `src/app/panel/[restaurantId]/reservas/page.tsx` y `src/components/reservations/ReservationsNav.tsx` (mismo estilo). El formulario lleva `key` con sus valores: al cambiar la URL («Quitar filtros», volver atrás) se vuelve a montar con los de la URL. «Exportar a CSV» es un `<form method="post">` a la ruta de la Task 10, solo con `customers.export` y fuera del modo soporte. La prueba sustituye `next/form` por un `<form>` normal (necesita el router de Next).

- [ ] **Step 1: Escribe las pruebas que fallan**

En `src/lib/panel-nav.test.ts`, sustituye:

````ts
it('el administrador ve Inicio, Reservas, Local, Menú, Horario y Equipo', () => {
  expect(panelNav(id, 'admin')).toEqual([
    { href: `/panel/${id}`, label: 'Inicio' },
    { href: `/panel/${id}/reservas`, label: 'Reservas' },
````

por:

````ts
it('el administrador ve Inicio, Reservas, Clientes, Local, Menú, Horario y Equipo', () => {
  expect(panelNav(id, 'admin')).toEqual([
    { href: `/panel/${id}`, label: 'Inicio' },
    { href: `/panel/${id}/reservas`, label: 'Reservas' },
    { href: `/panel/${id}/clientes`, label: 'Clientes' },
````


En `src/lib/panel-nav.test.ts`, sustituye:

````ts
it('el encargado ve Reservas, Menú y Horario, pero no Local ni Equipo', () => {
  expect(panelNav(id, 'manager').map((i) => i.label)).toEqual(['Inicio', 'Reservas', 'Menú', 'Horario']);
});

it('sala ve Inicio, Reservas y Menú (para marcar agotados)', () => {
  expect(panelNav(id, 'staff').map((i) => i.label)).toEqual(['Inicio', 'Reservas', 'Menú']);
});
````

por:

````ts
it('el encargado ve Reservas, Clientes, Menú y Horario, pero no Local ni Equipo', () => {
  expect(panelNav(id, 'manager').map((i) => i.label)).toEqual(['Inicio', 'Reservas', 'Clientes', 'Menú', 'Horario']);
});

it('sala ve Inicio, Reservas, Clientes y Menú (para marcar agotados)', () => {
  expect(panelNav(id, 'staff').map((i) => i.label)).toEqual(['Inicio', 'Reservas', 'Clientes', 'Menú']);
});
````


Crea `src/app/panel/[restaurantId]/clientes/page.test.tsx`:

````tsx
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { CustomerList } from '@/lib/customers/rows';

vi.mock('server-only', () => ({}));
// next/form necesita el router de Next: en la prueba, un <form> normal.
vi.mock('next/form', () => ({ default: (props: ComponentProps<'form'>) => <form {...props} /> }));

const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
let ctx: PanelContext;
let list: CustomerList;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
const searchCustomers = vi.fn(async () => list);
vi.mock('@/lib/customers/data', () => ({
  searchCustomers,
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { default: CustomersPage } = await import('./page');

const context = (role: PanelContext['role'], readOnly = false): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role,
  readOnly,
});

const ana = {
  id: C,
  name: 'Ana Núñez',
  phone: '+34612345678',
  email: 'ana@example.com',
  tags: ['vip', 'problem'] as const,
  visitsCount: 3,
  noShowCount: 1,
  lastVisitMs: Date.parse('2026-11-30T21:30:00Z'),
  marketingOptIn: true,
  anonymized: false,
};

async function render(sp: Record<string, string> = {}) {
  return renderToStaticMarkup(await CustomersPage({ params: Promise.resolve({ restaurantId: R }), searchParams: Promise.resolve(sp) }));
}

beforeEach(() => {
  ctx = context('admin');
  list = { total: 1, customers: [{ ...ana, tags: [...ana.tags] }] };
  searchCustomers.mockClear();
});

describe('lista de clientes', () => {
  it('pide permiso customers.view y busca con lo que dice la URL', async () => {
    await render({ q: 'ana', tag: 'habitual', filtro: 'no-shows', orden: 'visitas', pagina: '2' });
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.view');
    expect(searchCustomers).toHaveBeenCalledWith(R, { q: 'ana', tag: 'regular', filter: 'no_shows', order: 'visits', page: 2 });
  });

  it('columnas: nombre con enlace a la ficha, teléfono, email, etiquetas, visitas, no-shows, última visita y consentimiento con texto', async () => {
    const html = await render();
    expect(html).toContain(`href="/panel/${R}/clientes/${C}"`);
    expect(html).toContain('>Ana Núñez</a>');
    expect(html).toContain('612 34 56 78');
    expect(html).toContain('ana@example.com');
    expect(html).toContain('<span class="sr-only">Atención: </span>Problemático');
    expect(html).toContain('30/11/2026');
    expect(html).toMatch(/✓<\/span> Sí/);
    for (const header of ['Nombre', 'Teléfono', 'Email', 'Etiquetas', 'Visitas', 'No-shows', 'Última visita', 'Consentimiento comercial']) {
      expect(html).toContain(`>${header}</th>`);
    }
    expect(html).toContain('1 cliente');
  });

  it('el Administrador ve «Exportar a CSV» (formulario POST) y el registro; Encargado y Sala, no; FByte en soporte, el registro sí pero no exporta', async () => {
    let html = await render();
    expect(html).toContain(`action="/panel/${R}/clientes/exportar"`);
    expect(html).toContain('method="post"');
    expect(html).toContain(`href="/panel/${R}/clientes/registro"`);
    for (const role of ['manager', 'staff'] as const) {
      ctx = context(role);
      html = await render();
      expect(html, role).not.toContain('Exportar a CSV');
      expect(html, role).not.toContain('/clientes/registro');
    }
    ctx = context('admin', true);
    html = await render();
    expect(html).not.toContain('Exportar a CSV');
    expect(html).toContain('/clientes/registro');
  });

  it('el formulario conserva la búsqueda y «Quitar filtros» vuelve a la lista sin ellos', async () => {
    const html = await render({ q: 'ana', filtro: 'consentimiento', orden: 'nombre' });
    expect(html).toContain('value="ana"');
    expect(html).toContain('<option value="consentimiento" selected="">Con consentimiento comercial</option>');
    expect(html).toContain(`href="/panel/${R}/clientes?orden=nombre"`);
    expect(html).toContain('>Quitar filtros</a>');
  });

  it('paginación: «Siguiente» y «Anterior» conservan la búsqueda', async () => {
    list = { total: 120, customers: [{ ...ana, tags: [] }] };
    const html = await render({ q: 'ana', pagina: '2' });
    expect(html).toContain('página 2 de 3');
    expect(html).toContain(`href="/panel/${R}/clientes?q=ana"`);
    expect(html).toContain(`href="/panel/${R}/clientes?q=ana&amp;pagina=3"`);
  });

  it('vacía: sin clientes, o sin resultados para esa búsqueda; y el aviso si falló la exportación', async () => {
    list = { total: 0, customers: [] };
    expect(await render()).toContain('Aún no tienes clientes.');
    expect(await render({ q: 'zz' })).toContain('No hay clientes con esa búsqueda.');
    expect(await render({ aviso: 'error-exportar' })).toContain('No hemos podido preparar el archivo.');
  });
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project unit src/lib/panel-nav.test.ts 'src/app/panel/[restaurantId]/clientes/page.test.tsx'`
Expected: FAIL: el menú no tiene «Clientes» (3 pruebas) y `Cannot find module ./page`.

- [ ] **Step 3: Implementa**

En `src/lib/panel-nav.ts`, sustituye:

````ts
  { path: '/reservas', label: 'Reservas', permission: 'reservations.manage' },
````

por:

````ts
  { path: '/reservas', label: 'Reservas', permission: 'reservations.manage' },
  { path: '/clientes', label: 'Clientes', permission: 'customers.view' },
````


Crea `src/components/customers/CustomersNav.tsx`:

````tsx
import Link from 'next/link';

export type CustomersSection = 'lista' | 'registro';

/** Subsecciones de «Clientes». El registro, solo para el Administrador (customers.delete). */
export function CustomersNav({ restaurantId, current, canSeeLog }: { restaurantId: string; current: CustomersSection | null; canSeeLog: boolean }) {
  const base = `/panel/${restaurantId}/clientes`;
  const items: { key: CustomersSection; label: string; href: string }[] = [
    { key: 'lista', label: 'Lista', href: base },
    ...(canSeeLog ? [{ key: 'registro' as const, label: 'Registro', href: `${base}/registro` }] : []),
  ];
  return (
    <nav aria-label="Clientes" className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={item.key === current ? 'page' : undefined}
          className={
            'rounded-[6px] border-2 px-4 py-2 text-sm font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy ' +
            (item.key === current ? 'border-ink bg-ink text-white' : 'border-ink/20 bg-white text-ink hover:bg-peach-soft')
          }
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
````


Crea `src/components/customers/CustomerBadges.tsx`:

````tsx
import { CUSTOMER_TAG_LABELS_ES, type CustomerTag } from '@/lib/reservations/codes';

/** Etiquetas del cliente (Problemático, en rojo y con «Atención:» para los lectores de pantalla). */
export function CustomerTagList({ tags }: { tags: readonly CustomerTag[] }) {
  if (tags.length === 0) return <span className="text-muted">—</span>;
  return (
    <ul className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <li key={t} className={`rounded-[6px] px-2 py-0.5 text-xs font-bold ${t === 'problem' ? 'bg-red-50 text-red-800' : 'bg-peach-soft text-ink'}`}>
          {t === 'problem' && <span className="sr-only">Atención: </span>}
          {CUSTOMER_TAG_LABELS_ES[t]}
        </li>
      ))}
    </ul>
  );
}

/** Consentimiento comercial con icono y texto (nunca solo el color). */
export function MarketingBadge({ optedIn }: { optedIn: boolean }) {
  return optedIn ? (
    <span className="inline-flex items-center gap-1 rounded-full border-2 border-navy bg-on-navy-soft px-2 py-0.5 text-xs font-bold text-navy-dark">
      <span aria-hidden="true">✓</span> Sí
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink/25 px-2 py-0.5 text-xs font-bold text-muted">
      <span aria-hidden="true">–</span> No
    </span>
  );
}
````


Crea `src/app/panel/[restaurantId]/clientes/page.tsx`:

````tsx
import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { CustomerTagList, MarketingBadge } from '@/components/customers/CustomerBadges';
import { CustomersNav } from '@/components/customers/CustomersNav';
import { buttonClass } from '@/components/ui/Button';
import { inputClass } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { SelectField } from '@/components/ui/SelectField';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getRestaurantFacts, searchCustomers } from '@/lib/customers/data';
import { dateInZone, plural } from '@/lib/customers/format';
import {
  customerListHref,
  FILTER_OPTIONS,
  formValues,
  isFiltered,
  MAX_QUERY_LENGTH,
  ORDER_OPTIONS,
  pageCount,
  parseCustomerListParams,
  TAG_OPTIONS,
} from '@/lib/customers/list-params';
import { can } from '@/lib/permissions';
import { formatPhoneDisplay } from '@/lib/reservations/phone';

export const metadata: Metadata = { title: 'Clientes' };

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

export default async function CustomersPage({
  params,
  searchParams,
}: {
  params: Promise<{ restaurantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { restaurantId } = await params;
  const sp = await searchParams;
  const ctx = await requirePanelAccess(restaurantId, 'customers.view');
  const p = parseCustomerListParams(sp);
  const [list, facts] = await Promise.all([searchCustomers(restaurantId, p), getRestaurantFacts(restaurantId)]);
  const base = `/panel/${restaurantId}/clientes`;
  const pages = pageCount(list.total);
  const values = formValues(p);
  const canExport = can(ctx.role, 'customers.export') && !ctx.readOnly;

  return (
    <div className="flex flex-col gap-6">
      <CustomersNav restaurantId={restaurantId} current="lista" canSeeLog={can(ctx.role, 'customers.delete')} />
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Clientes</h1>
        <p className="text-muted">Se crean solos con cada reserva. Busca por nombre, teléfono o email.</p>
      </header>
      {sp.aviso === 'error-exportar' && <Notice tone="error">No hemos podido preparar el archivo. Vuelve a intentarlo en un momento.</Notice>}

      {/* key: al cambiar la URL (Quitar filtros, volver atrás), el formulario vuelve a leer sus valores. */}
      <Form key={JSON.stringify(values)} action={base} role="search" aria-label="Buscar clientes" className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[14rem] flex-1 flex-col gap-1.5">
          <label htmlFor="f-q" className="text-sm font-bold">
            Buscar
          </label>
          <input id="f-q" name="q" type="search" defaultValue={values.q} maxLength={MAX_QUERY_LENGTH} placeholder="Nombre, teléfono o email" className={inputClass} />
        </div>
        <SelectField label="Etiqueta" name="tag" defaultValue={values.tag} options={TAG_OPTIONS} />
        <SelectField label="Mostrar" name="filtro" defaultValue={values.filtro} options={FILTER_OPTIONS} />
        <SelectField label="Ordenar por" name="orden" defaultValue={values.orden} options={ORDER_OPTIONS} />
        <button type="submit" className={buttonClass('secondary')}>
          Buscar
        </button>
        {isFiltered(p) && (
          <Link href={customerListHref(base, { order: p.order })} className={linkClass}>
            Quitar filtros
          </Link>
        )}
      </Form>

      {canExport && (
        <form method="post" action={`${base}/exportar`} className="flex flex-wrap items-center gap-3">
          <button type="submit" className={buttonClass('secondary')}>
            Exportar a CSV
          </button>
          <p className="text-sm text-muted">Solo salen los clientes que aceptaron recibir comunicaciones comerciales.</p>
        </form>
      )}

      <section aria-labelledby="customers-count" className="flex flex-col gap-3">
        <h2 id="customers-count" className="text-lg font-extrabold">
          {plural(list.total, 'cliente', 'clientes')}
          {pages > 1 && <span className="font-normal text-muted"> · página {Math.min(p.page, pages)} de {pages}</span>}
        </h2>
        {list.customers.length === 0 ? (
          <p className="text-muted">
            {list.total > 0
              ? 'No hay más clientes en esta página.'
              : isFiltered(p)
                ? 'No hay clientes con esa búsqueda.'
                : 'Aún no tienes clientes. Aparecerán con la primera reserva.'}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-[6px] border-2 border-ink/15 bg-white">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <caption className="sr-only">Clientes, ordenados por {ORDER_OPTIONS.find((o) => o.value === values.orden)?.label.toLowerCase()}</caption>
              <thead className="border-b-2 border-ink/15 bg-paper">
                <tr>
                  <th scope="col" className="px-3 py-2">Nombre</th>
                  <th scope="col" className="px-3 py-2">Teléfono</th>
                  <th scope="col" className="px-3 py-2">Email</th>
                  <th scope="col" className="px-3 py-2">Etiquetas</th>
                  <th scope="col" className="px-3 py-2 text-right">Visitas</th>
                  <th scope="col" className="px-3 py-2 text-right">No-shows</th>
                  <th scope="col" className="px-3 py-2">Última visita</th>
                  <th scope="col" className="px-3 py-2">Consentimiento comercial</th>
                </tr>
              </thead>
              <tbody>
                {list.customers.map((c) => (
                  <tr key={c.id} className="border-b border-ink/10 last:border-0">
                    <th scope="row" className="px-3 py-2 font-bold">
                      <Link href={`${base}/${c.id}`} className={linkClass}>
                        {c.name}
                      </Link>
                    </th>
                    <td className="px-3 py-2 whitespace-nowrap">{c.phone ? formatPhoneDisplay(c.phone) : '—'}</td>
                    <td className="px-3 py-2 break-all">{c.email ?? '—'}</td>
                    <td className="px-3 py-2">
                      <CustomerTagList tags={c.tags} />
                    </td>
                    <td className="px-3 py-2 text-right">{c.visitsCount}</td>
                    <td className={`px-3 py-2 text-right ${c.noShowCount > 0 ? 'font-bold text-red-800' : ''}`}>{c.noShowCount}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{c.lastVisitMs === null ? '—' : dateInZone(c.lastVisitMs, facts.timeZone)}</td>
                    <td className="px-3 py-2">
                      <MarketingBadge optedIn={c.marketingOptIn} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <nav aria-label="Páginas de clientes" className="flex flex-wrap items-center gap-4">
            {p.page > 1 && (
              <Link href={customerListHref(base, { ...p, page: Math.min(p.page - 1, pages) })} className={linkClass}>
                <span aria-hidden="true">←</span> Anterior
              </Link>
            )}
            {p.page < pages && (
              <Link href={customerListHref(base, { ...p, page: p.page + 1 })} className={linkClass}>
                Siguiente <span aria-hidden="true">→</span>
              </Link>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit src/lib/panel-nav.test.ts 'src/app/panel/[restaurantId]/clientes/page.test.tsx'`
Expected: `Tests  9 passed (9)`.

Run: `pnpm lint && pnpm typecheck`
Expected: sin errores ni avisos.

- [ ] **Step 5: Commit**

```bash
git add src/lib/panel-nav.ts src/lib/panel-nav.test.ts src/components/customers/CustomersNav.tsx src/components/customers/CustomerBadges.tsx 'src/app/panel/[restaurantId]/clientes/page.tsx' 'src/app/panel/[restaurantId]/clientes/page.test.tsx'
git commit -m "Clientes: sección del panel con lista buscada, filtros, orden y páginas en la URL"
```

---

### Task 13: Ficha del cliente: datos de contacto (editables), notas con su aviso, resumen e historial de reservas

**Files:**
- Modify: `src/components/ui/Notice.tsx`, `src/components/forms/ActionForm.tsx`
- Create: `src/components/customers/CustomerForm.tsx`, `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`
- Create (prueba): `src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx`

**Interfaces:**
- Consumes: Task 5 (`dateInZone`, `dateTimeInZone`), Task 8 (`getCustomer`, `getCustomerReservations`, `getRestaurantFacts`, `HISTORY_LIMIT`, `type CustomerDetail`, `type CustomerReservation`), Task 9 (`updateCustomer`, `CUSTOMER_NAME_MAX`, `CUSTOMER_NOTES_MAX`), Task 12 (`CustomersNav`, `CustomerTagList`); `ActionForm`, `FormField`, `FormTextArea`, `FormCheckboxGroup`; `ReservationStatusBadge`, `SectionCard`, `Notice`; `SOURCE_LABELS_ES`, `CUSTOMER_TAGS`, `CUSTOMER_TAG_LABELS_ES`; `formatPhoneDisplay`; `uuidSchema`.
- Produces:
  - `NoticeBox({ tone, children })` (el aviso sin rol) y `ActionForm` con botón `aria-disabled` mientras guarda, sin envíos dobles y regiones `role="alert"` / `aria-live` siempre montadas.
  - `CustomerForm({ restaurantId, customerId, initial: CustomerFormInitial })`, `type CustomerFormInitial = { name; phone; email; notes; tags }`.
  - Página `/panel/[restaurantId]/clientes/[customerId]` (`?aviso=error-descarga` de la Task 11). Las Tasks 14 y 15 le añaden el consentimiento y «Sus datos personales».

Lee antes `src/app/panel/[restaurantId]/reservas/[reservationId]/page.tsx` (ficha de una reserva: mismo esquema de página) y `src/components/forms/ActionForm.tsx`. Decisión 19: la ficha enseña contacto, notas (con «El cliente puede pedir ver estas notas»), etiquetas, contadores e historial (de la más reciente a la más antigua, con enlace a cada reserva); FByte en soporte y las fichas anonimizadas, en solo lectura. El teléfono se precarga como se ve (`612 34 56 78`) y se vuelve a normalizar al guardar.

Este cambio de `ActionForm` vale para todos sus formularios (decisión 12 de este plan): el botón deja de usar `disabled` mientras guarda (un control con foco que se deshabilita pierde el foco) y los avisos van en regiones que ya estaban montadas (si no, un lector de pantalla puede no leerlos).

- [ ] **Step 1: Escribe la prueba que falla**

Crea `src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx`:

````tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelContext } from '@/lib/auth/guards';
import type { CustomerDetail, CustomerReservation } from '@/lib/customers/rows';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/actions/customers', () => ({ updateCustomer: vi.fn(), revokeMarketing: vi.fn(), anonymizeCustomer: vi.fn() }));

const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const V = '33333333-3333-4333-8333-333333333333';

let ctx: PanelContext;
let customer: CustomerDetail | null;
let history: CustomerReservation[];
let active: CustomerReservation[];
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ctx) }));
vi.mock('@/lib/customers/data', () => ({
  HISTORY_LIMIT: 100,
  getCustomer: vi.fn(async () => customer),
  getCustomerReservations: vi.fn(async () => ({ items: history, total: history.length })),
  getActiveReservations: vi.fn(async () => active),
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Europe/Madrid' })),
}));
const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});
vi.mock('next/navigation', () => ({ notFound: () => notFound() }));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { default: CustomerPage } = await import('./page');

const context = (role: PanelContext['role'], readOnly = false): PanelContext => ({
  user: { id: 'u1', email: 'yo@example.com' },
  restaurant: { id: R, name: 'La Taberna', slug: 'la-taberna', status: 'active' },
  role,
  readOnly,
});

const ANA: CustomerDetail = {
  id: C,
  name: 'Ana Núñez',
  phone: '+34612345678',
  email: 'ana@example.com',
  notes: 'Mesa del fondo',
  tags: ['vip'],
  visitsCount: 3,
  noShowCount: 1,
  cancelCount: 0,
  lastVisitMs: Date.parse('2026-10-24T20:00:00Z'),
  marketingOptIn: true,
  marketingOptInMs: Date.parse('2025-01-15T11:00:00Z'),
  anonymizedMs: null,
  createdMs: Date.parse('2025-01-15T11:00:00Z'),
};

const ANONYMIZED: CustomerDetail = {
  ...ANA,
  name: 'Cliente anonimizado',
  phone: null,
  email: null,
  notes: null,
  tags: [],
  marketingOptIn: false,
  marketingOptInMs: null,
  anonymizedMs: Date.parse('2026-12-01T10:00:00Z'),
};

async function render(sp: Record<string, string> = {}, id = C) {
  return renderToStaticMarkup(await CustomerPage({ params: Promise.resolve({ restaurantId: R, customerId: id }), searchParams: Promise.resolve(sp) }));
}

beforeEach(() => {
  ctx = context('admin');
  customer = { ...ANA };
  history = [{ id: V, startMs: Date.parse('2026-10-24T20:00:00Z'), partySize: 2, status: 'completed', source: 'online' }];
  active = [];
});

describe('ficha del cliente', () => {
  it('pide customers.view; 404 si el id no es un uuid o el cliente no es del restaurante', async () => {
    await render();
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.view');
    await expect(render({}, 'registro')).rejects.toThrow('NEXT_NOT_FOUND');
    customer = null;
    await expect(render()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('formulario con sus datos (los tres roles), el aviso junto a las notas y el resumen', async () => {
    for (const role of ['admin', 'manager', 'staff'] as const) {
      ctx = context(role);
      const html = await render();
      expect(html, role).toContain('<h1 class="text-3xl font-extrabold tracking-tight">Ana Núñez</h1>');
      expect(html, role).toContain('value="612 34 56 78"');
      expect(html, role).toContain('El cliente puede pedir ver estas notas.');
      expect(html, role).toContain('>Mesa del fondo</textarea>');
      expect(html, role).toContain('Guardar cambios');
      expect(html, role).toContain('Cliente desde el 15/01/2025');
    }
  });

  it('historial: fecha y hora local, personas, estado con texto, origen y enlace a la reserva', async () => {
    const html = await render();
    expect(html).toContain('24/10/2026 22:00');
    expect(html).toContain('Finalizada');
    expect(html).toContain('Online');
    expect(html).toContain(`href="/panel/${R}/reservas/${V}"`);
    expect(html).toContain('aria-label="Ver la reserva del 24/10/2026 22:00"');
  });

  it('FByte en soporte: ve los datos, pero sin formulario', async () => {
    ctx = context('admin', true);
    const html = await render();
    expect(html).not.toContain('Guardar cambios');
    expect(html).toContain('ana@example.com');
    expect(html).toContain('Mesa del fondo');
  });

  it('anonimizada: solo lectura, con la fecha en que se borraron los datos', async () => {
    customer = { ...ANONYMIZED };
    const html = await render();
    expect(html).toContain('Datos borrados el 01/12/2026');
    expect(html).not.toContain('Guardar cambios');
  });

  it('aviso si no se pudo preparar el PDF de sus datos', async () => {
    expect(await render({ aviso: 'error-descarga' })).toContain('No hemos podido preparar el PDF.');
  });
});
````


- [ ] **Step 2: Comprueba que falla**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx'`
Expected: FAIL: `Cannot find module ./page`.

- [ ] **Step 3: Implementa**

En `src/components/ui/Notice.tsx`, sustituye:

````tsx
export function Notice({ tone = 'info', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-[6px] border-2 px-4 py-3 text-sm font-medium ${TONES[tone]}`}>
      {children}
    </div>
  );
}
````

por:

````tsx
const boxClass = (tone: keyof typeof TONES) => `rounded-[6px] border-2 px-4 py-3 text-sm font-medium ${TONES[tone]}`;

export function Notice({ tone = 'info', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={boxClass(tone)}>
      {children}
    </div>
  );
}

/** El mismo aviso sin rol: para meterlo dentro de una región aria-live que ya está montada. */
export function NoticeBox({ tone = 'info', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return <div className={boxClass(tone)}>{children}</div>;
}
````


En `src/components/forms/ActionForm.tsx`, sustituye:

````tsx
import { Notice } from '@/components/ui/Notice';
````

por:

````tsx
import { NoticeBox } from '@/components/ui/Notice';
````

En `src/components/forms/ActionForm.tsx`, sustituye:

````tsx
 * y, si hay errores, lo escrito se conserva. Los campos Form* leen sus errores del contexto.
 */
````

por:

````tsx
 * y, si hay errores, lo escrito se conserva. Los campos Form* leen sus errores del contexto.
 * Mientras se guarda, el botón queda aria-disabled (sin perder el foco) y no se envía dos veces; el resultado se
 * anuncia en dos regiones (alert y polite) que siempre están montadas.
 */
````

En `src/components/forms/ActionForm.tsx`, sustituye:

````tsx
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.fieldErrors
````

por:

````tsx
  const formRef = useRef<HTMLFormElement>(null);
  // La guarda se suelta cuando la acción termina (pending vuelve a false), no al pulsar.
  const busy = useRef(false);
  useEffect(() => {
    if (!pending) busy.current = false;
  }, [pending]);
  useEffect(() => {
    if (state.fieldErrors
````

En `src/components/forms/ActionForm.tsx`, sustituye:

````tsx
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
````

por:

````tsx
          e.preventDefault();
          if (busy.current || submitDisabled) return;
          busy.current = true;
          const fd = new FormData(e.currentTarget);
````

En `src/components/forms/ActionForm.tsx`, sustituye:

````tsx
            <Button type="submit" variant={submitVariant} disabled={pending || submitDisabled} aria-busy={pending}>
              {pending ? pendingLabel : submitLabel}
            </Button>
          </div>
        )}
        {state.error && (
          <div className="basis-full">
            <Notice tone="error">{state.error}</Notice>
          </div>
        )}
        {state.success && !pending && (
          <div className="basis-full">
            <Notice tone="success">{state.success}</Notice>
          </div>
        )}
````

por:

````tsx
            <Button
              type="submit"
              variant={submitVariant}
              disabled={submitDisabled}
              aria-disabled={pending || undefined}
              aria-busy={pending}
              className="aria-disabled:cursor-wait aria-disabled:opacity-60"
            >
              {pending ? pendingLabel : submitLabel}
            </Button>
          </div>
        )}
        <div role="alert" className="basis-full empty:hidden">
          {state.error && !pending && <NoticeBox tone="error">{state.error}</NoticeBox>}
        </div>
        <div aria-live="polite" className="basis-full empty:hidden">
          {state.success && !pending && <NoticeBox tone="success">{state.success}</NoticeBox>}
        </div>
````


Crea `src/components/customers/CustomerForm.tsx`:

````tsx
'use client';

import { ActionForm, FormCheckboxGroup, FormField, FormTextArea } from '@/components/forms/ActionForm';
import { updateCustomer } from '@/lib/actions/customers';
import { CUSTOMER_NAME_MAX, CUSTOMER_NOTES_MAX } from '@/lib/customers/validation';
import { CUSTOMER_TAG_LABELS_ES, CUSTOMER_TAGS, type CustomerTag } from '@/lib/reservations/codes';

export type CustomerFormInitial = { name: string; phone: string; email: string; notes: string; tags: CustomerTag[] };

/** Datos de contacto, notas y etiquetas de la ficha (los tres roles). El consentimiento comercial no se toca aquí. */
export function CustomerForm({ restaurantId, customerId, initial }: { restaurantId: string; customerId: string; initial: CustomerFormInitial }) {
  return (
    <ActionForm action={updateCustomer} hidden={{ restaurantId, customerId }} submitLabel="Guardar cambios">
      <FormField label="Nombre" name="name" defaultValue={initial.name} maxLength={CUSTOMER_NAME_MAX} autoComplete="off" />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Teléfono (opcional)" name="phone" type="tel" defaultValue={initial.phone} autoComplete="off" hint="Si es de fuera, empieza por + y el prefijo." />
        <FormField label="Email (opcional)" name="email" type="email" defaultValue={initial.email} maxLength={254} autoComplete="off" />
      </div>
      <FormCheckboxGroup
        legend="Etiquetas"
        name="tags"
        options={CUSTOMER_TAGS.map((t) => ({ value: t, label: CUSTOMER_TAG_LABELS_ES[t], defaultChecked: initial.tags.includes(t) }))}
      />
      <FormTextArea
        label="Notas internas (opcional)"
        name="notes"
        rows={4}
        defaultValue={initial.notes}
        maxLength={CUSTOMER_NOTES_MAX}
        hint="El cliente puede pedir ver estas notas. Escribe solo lo que no te importaría enseñarle."
      />
    </ActionForm>
  );
}
````


Crea `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`:

````tsx
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CustomerTagList } from '@/components/customers/CustomerBadges';
import { CustomerForm } from '@/components/customers/CustomerForm';
import { CustomersNav } from '@/components/customers/CustomersNav';
import { ReservationStatusBadge } from '@/components/reservations/ReservationStatusBadge';
import { Notice } from '@/components/ui/Notice';
import { SectionCard } from '@/components/ui/SectionCard';
import { requirePanelAccess } from '@/lib/auth/guards';
import { getCustomer, getCustomerReservations, getRestaurantFacts, HISTORY_LIMIT } from '@/lib/customers/data';
import { dateInZone, dateTimeInZone } from '@/lib/customers/format';
import { can } from '@/lib/permissions';
import { SOURCE_LABELS_ES } from '@/lib/reservations/codes';
import { formatPhoneDisplay } from '@/lib/reservations/phone';
import { uuidSchema } from '@/lib/validation/schemas';

export const metadata: Metadata = { title: 'Cliente' };

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ restaurantId: string; customerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { restaurantId, customerId } = await params;
  const sp = await searchParams;
  const ctx = await requirePanelAccess(restaurantId, 'customers.view');
  if (!uuidSchema.safeParse(customerId).success) notFound();
  const customer = await getCustomer(restaurantId, customerId);
  if (!customer) notFound();
  const [history, facts] = await Promise.all([getCustomerReservations(restaurantId, customerId), getRestaurantFacts(restaurantId)]);
  const tz = facts.timeZone;
  const base = `/panel/${restaurantId}/clientes`;
  const anonymized = customer.anonymizedMs !== null;
  // FByte en soporte ve, pero no edita, exporta, descarga ni borra; una ficha anonimizada, en solo lectura.
  const editable = !ctx.readOnly && !anonymized;
  const isAdmin = can(ctx.role, 'customers.delete');

  return (
    <div className="flex flex-col gap-6">
      <CustomersNav restaurantId={restaurantId} current={null} canSeeLog={isAdmin} />
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">{customer.name}</h1>
        <p className="text-muted">
          Cliente desde el {dateInZone(customer.createdMs, tz)}
          {anonymized && ` · Datos borrados el ${dateInZone(customer.anonymizedMs as number, tz)}: la ficha queda en solo lectura`}
        </p>
        <Link href={base} className={linkClass}>
          Volver a la lista
        </Link>
      </header>
      {sp.aviso === 'error-descarga' && <Notice tone="error">No hemos podido preparar el PDF. Vuelve a intentarlo en un momento.</Notice>}

      <SectionCard title="Datos de contacto">
        {editable ? (
          <CustomerForm
            restaurantId={restaurantId}
            customerId={customer.id}
            initial={{
              name: customer.name,
              phone: customer.phone ? formatPhoneDisplay(customer.phone) : '',
              email: customer.email ?? '',
              notes: customer.notes ?? '',
              tags: customer.tags,
            }}
          />
        ) : (
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
            <dt className="font-bold">Teléfono</dt>
            <dd>{customer.phone ? formatPhoneDisplay(customer.phone) : '—'}</dd>
            <dt className="font-bold">Email</dt>
            <dd className="break-all">{customer.email ?? '—'}</dd>
            <dt className="font-bold">Etiquetas</dt>
            <dd>
              <CustomerTagList tags={customer.tags} />
            </dd>
            <dt className="font-bold">Notas internas</dt>
            <dd className="whitespace-pre-line">{customer.notes ?? '—'}</dd>
          </dl>
        )}
      </SectionCard>

      <SectionCard title="Resumen">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
          <dt className="font-bold">Visitas</dt>
          <dd>{customer.visitsCount}</dd>
          <dt className="font-bold">No-shows</dt>
          <dd className={customer.noShowCount > 0 ? 'font-bold text-red-800' : ''}>{customer.noShowCount}</dd>
          <dt className="font-bold">Cancelaciones</dt>
          <dd>{customer.cancelCount}</dd>
          <dt className="font-bold">Última visita</dt>
          <dd>{customer.lastVisitMs === null ? '—' : dateInZone(customer.lastVisitMs, tz)}</dd>
        </dl>
      </SectionCard>

      <SectionCard
        title="Reservas"
        intro={
          history.total > HISTORY_LIMIT
            ? `De la más reciente a la más antigua. Se ven las ${HISTORY_LIMIT} últimas de ${history.total}.`
            : 'De la más reciente a la más antigua.'
        }
      >
        {history.items.length === 0 ? (
          <p className="text-muted">Sin reservas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <caption className="sr-only">Reservas de {customer.name}</caption>
              <thead className="border-b-2 border-ink/15">
                <tr>
                  <th scope="col" className="py-2 pr-3">Fecha y hora</th>
                  <th scope="col" className="py-2 pr-3">Personas</th>
                  <th scope="col" className="py-2 pr-3">Estado</th>
                  <th scope="col" className="py-2 pr-3">Origen</th>
                  <th scope="col" className="py-2">
                    <span className="sr-only">Enlace</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.items.map((r) => {
                  const when = dateTimeInZone(r.startMs, tz);
                  return (
                    <tr key={r.id} className="border-b border-ink/10 last:border-0">
                      <td className="py-2 pr-3 whitespace-nowrap">{when}</td>
                      <td className="py-2 pr-3">{r.partySize}</td>
                      <td className="py-2 pr-3">
                        <ReservationStatusBadge status={r.status} />
                      </td>
                      <td className="py-2 pr-3">{SOURCE_LABELS_ES[r.source]}</td>
                      <td className="py-2">
                        <Link href={`/panel/${restaurantId}/reservas/${r.id}`} aria-label={`Ver la reserva del ${when}`} className={linkClass}>
                          Ver la reserva
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx'`
Expected: `Tests  6 passed (6)`.

Run: `pnpm test:unit && pnpm lint && pnpm typecheck`
Expected: `Tests  774 passed (774)` en 106 archivos (ningún formulario anterior cambia de comportamiento en sus pruebas); sin errores ni avisos.

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/Notice.tsx src/components/forms/ActionForm.tsx src/components/customers/CustomerForm.tsx 'src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx' 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx'
git commit -m "Clientes: ficha con datos editables, notas, resumen e historial; ActionForm sin disabled y con avisos siempre montados"
```

---

### Task 14: Consentimiento comercial en la ficha: «Quitar consentimiento» con confirmación

**Files:**
- Create: `src/components/customers/ConfirmAction.tsx`, `src/components/customers/MarketingConsent.tsx`
- Modify: `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`
- Modify (prueba): `src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx`

**Interfaces:**
- Consumes: Task 9 (`revokeMarketing(restaurantId, customerId) → Promise<FormState>`), Task 13 (página de la ficha), `GENERIC_ERROR`, `type FormState`, `buttonClass`.
- Produces:
  - `ConfirmAction({ label, question, details?, confirmLabel, cancelLabel, pendingLabel, action: () => Promise<FormState>, onResult: (r: FormState) => void, variant? })`: confirmación en la página; foco inicial en «cancelar», vuelta al botón al cancelar; `aria-disabled` y sin envíos dobles mientras se hace; nunca lanza (un error llega como `{ error: GENERIC_ERROR }`).
  - `MarketingConsent({ restaurantId, customerId, optedIn, since: string | null, canRevoke })`: «✓ Sí, desde el … Sale en la exportación a CSV.» o «No. No sale en la exportación a CSV.», con «Quitar consentimiento» si `canRevoke`; anuncia el resultado y lleva el foco al estado.

Decisiones 5, 13 y 19: el consentimiento solo nace en la reserva online; desde aquí solo se quita (los tres roles), con confirmación. Mira `src/components/booking/CancelBooking.tsx` (confirmación en la página, del 4B) y `src/components/reservations/ReservationActions.tsx` (regiones siempre montadas). Tras quitarlo, `runPanelAction` refresca la página: `ConfirmAction` desaparece, pero `MarketingConsent` sigue montado con sus regiones y el aviso no se pierde.

- [ ] **Step 1: Escribe la prueba que falla**

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx`, sustituye:

````tsx
  it('aviso si no se pudo preparar el PDF de sus datos', async () => {
    expect(await render({ aviso: 'error-descarga' })).toContain('No hemos podido preparar el PDF.');
  });
});
````

por:

````tsx
  it('aviso si no se pudo preparar el PDF de sus datos', async () => {
    expect(await render({ aviso: 'error-descarga' })).toContain('No hemos podido preparar el PDF.');
  });

  it('consentimiento comercial: «Sí, desde el …» y «Quitar consentimiento» para los tres roles; en soporte o anonimizada, sin botón', async () => {
    for (const role of ['admin', 'manager', 'staff'] as const) {
      ctx = context(role);
      const html = await render();
      expect(html, role).toContain('Sí, desde el 15/01/2025 12:00. Sale en la exportación a CSV.');
      expect(html, role).toContain('>Quitar consentimiento</button>');
    }
    ctx = context('admin', true);
    expect(await render()).not.toContain('Quitar consentimiento');
    ctx = context('admin');
    customer = { ...ANONYMIZED };
    const html = await render();
    expect(html).toContain('No. No sale en la exportación a CSV.');
    expect(html).not.toContain('Quitar consentimiento');
  });
});
````


- [ ] **Step 2: Comprueba que falla**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx'`
Expected: FAIL: la prueba nueva no encuentra «Sí, desde el 15/01/2025 12:00…» (1 falla, 6 pasan).

- [ ] **Step 3: Implementa**

Crea `src/components/customers/ConfirmAction.tsx`:

````tsx
'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { buttonClass, type ButtonVariant } from '@/components/ui/Button';
import { GENERIC_ERROR, type FormState } from '@/lib/forms';

/**
 * Botón que pide confirmación en la propia página (sin diálogos del navegador). Al abrirla, el foco va a la opción que
 * no cambia nada; al cancelar, vuelve al botón. Mientras se hace, los botones quedan aria-disabled (sin perder el foco)
 * y no se envía dos veces. Nunca lanza: el resultado (o el error genérico) llega a onResult, y quien lo usa lo anuncia
 * en sus regiones aria-live (que siguen montadas aunque este botón desaparezca al refrescar la página).
 */
export function ConfirmAction({
  label,
  question,
  details,
  confirmLabel,
  cancelLabel,
  pendingLabel,
  action,
  onResult,
  variant = 'danger',
}: {
  label: string;
  question: string;
  details?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  pendingLabel: string;
  action: () => Promise<FormState>;
  onResult: (result: FormState) => void;
  variant?: ButtonVariant;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const questionId = useId();

  async function confirm() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    let result: FormState;
    try {
      result = await action();
    } catch {
      result = { error: GENERIC_ERROR };
    }
    busy.current = false;
    setPending(false);
    if (!result.error) setAsking(false);
    onResult(result);
  }

  const busyProps = pending ? { 'aria-disabled': true as const } : {};
  const busyClass = 'aria-disabled:cursor-wait aria-disabled:opacity-60';

  if (!asking) {
    return (
      <div>
        <button
          ref={openRef}
          type="button"
          onClick={() => {
            setAsking(true);
            onResult({});
            requestAnimationFrame(() => cancelRef.current?.focus());
          }}
          className={buttonClass(variant)}
        >
          {label}
        </button>
      </div>
    );
  }
  return (
    <div role="group" aria-labelledby={questionId} className="flex flex-col gap-3 rounded-[6px] border-2 border-red-700 bg-red-50 p-4">
      <p id={questionId} className="font-bold">
        {question}
      </p>
      {details}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => void confirm()} aria-busy={pending} {...busyProps} className={buttonClass(variant, busyClass)}>
          {pending ? pendingLabel : confirmLabel}
        </button>
        <button
          ref={cancelRef}
          type="button"
          onClick={() => {
            if (busy.current) return;
            setAsking(false);
            requestAnimationFrame(() => openRef.current?.focus());
          }}
          {...busyProps}
          className={buttonClass('secondary', busyClass)}
        >
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
````


Crea `src/components/customers/MarketingConsent.tsx`:

````tsx
'use client';

import { useRef, useState } from 'react';
import { revokeMarketing } from '@/lib/actions/customers';
import type { FormState } from '@/lib/forms';
import { ConfirmAction } from './ConfirmAction';

/**
 * Consentimiento comercial de la ficha: «Sí, desde el …» con «Quitar consentimiento», o «No». Solo se quita: se da al
 * reservar online. El resultado se anuncia aquí (este componente sigue montado cuando la página se refresca) y el foco
 * va al estado.
 */
export function MarketingConsent({
  restaurantId,
  customerId,
  optedIn,
  since,
  canRevoke,
}: {
  restaurantId: string;
  customerId: string;
  optedIn: boolean;
  /** 'dd/mm/aaaa HH:MM' en la zona del restaurante. */
  since: string | null;
  canRevoke: boolean;
}) {
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const statusRef = useRef<HTMLParagraphElement>(null);

  function onResult(result: FormState) {
    if (result.error) {
      setMessage({ text: result.error, error: true });
    } else if (result.success) {
      setMessage({ text: result.success, error: false });
      requestAnimationFrame(() => statusRef.current?.focus());
    } else {
      setMessage({ text: '', error: false });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p ref={statusRef} tabIndex={-1} className="font-bold outline-offset-2 focus-visible:outline-3 focus-visible:outline-navy">
        {optedIn ? (
          <>
            <span aria-hidden="true">✓ </span>Sí{since ? `, desde el ${since}` : ''}. Sale en la exportación a CSV.
          </>
        ) : (
          'No. No sale en la exportación a CSV.'
        )}
      </p>
      <p className="text-sm text-muted">Solo lo da el cliente, marcando la casilla al reservar online. Desde aquí solo se puede quitar.</p>
      {optedIn && canRevoke && (
        <ConfirmAction
          label="Quitar consentimiento"
          question="¿Quitas el consentimiento comercial de este cliente?"
          details={<p className="text-sm">Dejará de salir en la exportación. Solo podrá volver a darlo él, al reservar online.</p>}
          confirmLabel="Sí, quitarlo"
          cancelLabel="No, dejarlo"
          pendingLabel="Quitando…"
          action={() => revokeMarketing(restaurantId, customerId)}
          onResult={onResult}
          variant="secondary"
        />
      )}
      <p aria-live="polite" className={message.text && !message.error ? 'text-sm font-medium' : 'sr-only'}>
        {message.error ? '' : message.text}
      </p>
      <p role="alert" className={message.text && message.error ? 'text-sm font-medium text-red-700' : 'sr-only'}>
        {message.error ? message.text : ''}
      </p>
    </div>
  );
}
````


En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
import { CustomersNav } from '@/components/customers/CustomersNav';
````

por:

````tsx
import { CustomersNav } from '@/components/customers/CustomersNav';
import { MarketingConsent } from '@/components/customers/MarketingConsent';
````

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
      <SectionCard
        title="Reservas"
````

por:

````tsx
      <SectionCard title="Consentimiento comercial">
        <MarketingConsent
          restaurantId={restaurantId}
          customerId={customer.id}
          optedIn={customer.marketingOptIn}
          since={customer.marketingOptInMs === null ? null : dateTimeInZone(customer.marketingOptInMs, tz)}
          canRevoke={editable}
        />
      </SectionCard>

      <SectionCard
        title="Reservas"
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx'`
Expected: `Tests  7 passed (7)`.

- [ ] **Step 5: Commit**

```bash
git add src/components/customers/ConfirmAction.tsx src/components/customers/MarketingConsent.tsx 'src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx' 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx'
git commit -m "Clientes: quitar el consentimiento comercial desde la ficha, con confirmación"
```

---

### Task 15: «Sus datos personales»: descargar y borrar (solo el Administrador), y el nombre del cliente enlaza a su ficha desde la reserva

**Files:**
- Create: `src/components/customers/EraseCustomer.tsx`
- Modify: `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, `src/app/panel/[restaurantId]/reservas/[reservationId]/page.tsx`
- Modify (prueba): `src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx`

**Interfaces:**
- Consumes: Task 8 (`getActiveReservations`, `upcomingBlockers`), Task 9 (`anonymizeCustomer`), Task 11 (ruta `POST …/[customerId]/datos`), Task 14 (`ConfirmAction`); `STATUS_LABELS_ES`, `plural`, `buttonClass`; `PanelReservation.customer.id` (ya viene en `get_booking_day`).
- Produces:
  - `type Blocker = { id: string; href: string; text: string }` y `EraseCustomer({ restaurantId, customerId, anonymizedText: string | null, blockers: Blocker[] })`: con reservas por delante, las lista con su enlace; si no, «Borrar sus datos» con confirmación («No se puede deshacer»; foco inicial en «No, mantenerlos»); al terminar, anuncia el resultado y lleva el foco a «Datos borrados el …».
  - En la ficha, solo para el Administrador y fuera del modo soporte, la sección «Sus datos personales» (formulario `POST` «Descargar sus datos (PDF)» si no está anonimizada, y `EraseCustomer`).
  - En la ficha de una reserva, el nombre del cliente enlaza a `/panel/[restaurantId]/clientes/[customerId]` (decisión 20).

Decisiones 2, 3, 6, 19 y 22. La BD vuelve a comprobar todo (`anonymize_customer`: `HAS_UPCOMING_RESERVATIONS`, `CUSTOMER_ANONYMIZED`); la lista de reservas que lo impiden sale del mismo criterio (`upcomingBlockers`, espejo de `customer_has_upcoming`). Tras borrar, `runPanelAction` refresca la página: la ficha pasa a solo lectura y `EraseCustomer` (que sigue montado) enseña «Datos borrados el …» y mueve allí el foco.

- [ ] **Step 1: Escribe las pruebas que fallan**

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx`, sustituye:

````tsx
    expect(html).toContain('No. No sale en la exportación a CSV.');
    expect(html).not.toContain('Quitar consentimiento');
  });
});
````

por:

````tsx
    expect(html).toContain('No. No sale en la exportación a CSV.');
    expect(html).not.toContain('Quitar consentimiento');
  });

  it('el Administrador descarga sus datos (formulario POST) y los borra; Encargado y Sala no ven esa sección', async () => {
    let html = await render();
    expect(html).toContain(`action="/panel/${R}/clientes/${C}/datos"`);
    expect(html).toContain('>Descargar sus datos (PDF)</button>');
    expect(html).toContain('>Borrar sus datos</button>');
    for (const role of ['manager', 'staff'] as const) {
      ctx = context(role);
      html = await render();
      expect(html, role).not.toContain('Descargar sus datos');
      expect(html, role).not.toContain('Borrar sus datos');
    }
  });

  it('con reservas por delante, las lista con su enlace en vez del botón de borrar', async () => {
    active = [{ id: V, startMs: Date.now() + 2 * 86_400_000, partySize: 4, status: 'confirmed', source: 'phone' }];
    const html = await render();
    expect(html).toContain('Antes de borrar sus datos, cancela sus reservas pendientes, confirmadas o en mesa:');
    expect(html).toContain(`href="/panel/${R}/reservas/${V}"`);
    expect(html).toContain('4 personas · Confirmada');
    expect(html).not.toContain('>Borrar sus datos</button>');
  });

  it('FByte en soporte no descarga ni borra; una ficha anonimizada no se descarga y dice cuándo se borró', async () => {
    ctx = context('admin', true);
    let html = await render();
    expect(html).not.toContain('Descargar sus datos');
    expect(html).not.toContain('Borrar sus datos');
    ctx = context('admin');
    customer = { ...ANONYMIZED };
    html = await render();
    expect(html).not.toContain('Descargar sus datos');
    expect(html).not.toContain('>Borrar sus datos</button>');
    expect(html).toContain('Datos borrados el 01/12/2026.');
  });
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx'`
Expected: FAIL: las 3 pruebas nuevas no encuentran «Descargar sus datos (PDF)», «Borrar sus datos» ni la lista de reservas (3 fallan, 7 pasan).

- [ ] **Step 3: Implementa**

Crea `src/components/customers/EraseCustomer.tsx`:

````tsx
'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { anonymizeCustomer } from '@/lib/actions/customers';
import type { FormState } from '@/lib/forms';
import { ConfirmAction } from './ConfirmAction';

export type Blocker = { id: string; href: string; text: string };

/**
 * «Borrar sus datos» (solo el Administrador). Con reservas por delante, las lista con su enlace y pide cancelarlas antes.
 * Si no, pide confirmación («No se puede deshacer»). Al terminar, la página se refresca en solo lectura; este componente
 * sigue montado, anuncia el resultado y lleva el foco a «Datos borrados el …».
 */
export function EraseCustomer({
  restaurantId,
  customerId,
  anonymizedText,
  blockers,
}: {
  restaurantId: string;
  customerId: string;
  /** 'Datos borrados el dd/mm/aaaa.' si ya está anonimizada. */
  anonymizedText: string | null;
  blockers: Blocker[];
}) {
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const statusRef = useRef<HTMLParagraphElement>(null);
  const wantFocus = useRef(false);

  // Si el refresco llega después de la respuesta, el foco va al texto en cuanto aparece.
  useEffect(() => {
    if (anonymizedText && wantFocus.current) {
      wantFocus.current = false;
      statusRef.current?.focus();
    }
  }, [anonymizedText]);

  function onResult(result: FormState) {
    if (result.error) {
      setMessage({ text: result.error, error: true });
    } else if (result.success) {
      setMessage({ text: result.success, error: false });
      wantFocus.current = true;
      requestAnimationFrame(() => {
        if (wantFocus.current && statusRef.current) {
          wantFocus.current = false;
          statusRef.current.focus();
        }
      });
    } else {
      setMessage({ text: '', error: false });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {anonymizedText ? (
        <p ref={statusRef} tabIndex={-1} className="font-bold outline-offset-2 focus-visible:outline-3 focus-visible:outline-navy">
          {anonymizedText}
        </p>
      ) : blockers.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-[6px] border-2 border-orange-dark bg-peach-soft p-4">
          <p className="font-bold">Antes de borrar sus datos, cancela sus reservas pendientes, confirmadas o en mesa:</p>
          <ul className="flex flex-col gap-1">
            {blockers.map((b) => (
              <li key={b.id}>
                <Link href={b.href} className="font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy">
                  {b.text}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ConfirmAction
          label="Borrar sus datos"
          question="¿Borras los datos de este cliente?"
          details={
            <ul className="list-disc pl-5 text-sm">
              <li>Se borran su nombre, teléfono, email, notas y etiquetas, y el contacto y las notas de sus reservas.</li>
              <li>Sus reservas se quedan, sin datos personales, para tus estadísticas.</li>
              <li>
                <strong>No se puede deshacer.</strong>
              </li>
            </ul>
          }
          confirmLabel="Sí, borrar sus datos"
          cancelLabel="No, mantenerlos"
          pendingLabel="Borrando…"
          action={() => anonymizeCustomer(restaurantId, customerId)}
          onResult={onResult}
        />
      )}
      <p aria-live="polite" className={message.text && !message.error ? 'text-sm font-medium' : 'sr-only'}>
        {message.error ? '' : message.text}
      </p>
      <p role="alert" className={message.text && message.error ? 'text-sm font-medium text-red-700' : 'sr-only'}>
        {message.error ? message.text : ''}
      </p>
    </div>
  );
}
````


En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
import { CustomersNav } from '@/components/customers/CustomersNav';
import { MarketingConsent } from '@/components/customers/MarketingConsent';
````

por:

````tsx
import { CustomersNav } from '@/components/customers/CustomersNav';
import { EraseCustomer } from '@/components/customers/EraseCustomer';
import { MarketingConsent } from '@/components/customers/MarketingConsent';
````

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
import { ReservationStatusBadge } from '@/components/reservations/ReservationStatusBadge';
import { Notice } from '@/components/ui/Notice';
import { SectionCard } from '@/components/ui/SectionCard';
````

por:

````tsx
import { ReservationStatusBadge } from '@/components/reservations/ReservationStatusBadge';
import { buttonClass } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { SectionCard } from '@/components/ui/SectionCard';
````

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
import { getCustomer, getCustomerReservations, getRestaurantFacts, HISTORY_LIMIT } from '@/lib/customers/data';
import { dateInZone, dateTimeInZone } from '@/lib/customers/format';
````

por:

````tsx
import { getActiveReservations, getCustomer, getCustomerReservations, getRestaurantFacts, HISTORY_LIMIT } from '@/lib/customers/data';
import { dateInZone, dateTimeInZone, plural } from '@/lib/customers/format';
import { upcomingBlockers } from '@/lib/customers/rows';
````

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
import { SOURCE_LABELS_ES } from '@/lib/reservations/codes';
````

por:

````tsx
import { SOURCE_LABELS_ES, STATUS_LABELS_ES } from '@/lib/reservations/codes';
````

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
  const [history, facts] = await Promise.all([getCustomerReservations(restaurantId, customerId), getRestaurantFacts(restaurantId)]);
````

por:

````tsx
  const [history, active, facts] = await Promise.all([
    getCustomerReservations(restaurantId, customerId),
    getActiveReservations(restaurantId, customerId),
    getRestaurantFacts(restaurantId),
  ]);
````

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
  const isAdmin = can(ctx.role, 'customers.delete');

````

por:

````tsx
  const isAdmin = can(ctx.role, 'customers.delete');
  const blockers = upcomingBlockers(active).map((r) => ({
    id: r.id,
    href: `/panel/${restaurantId}/reservas/${r.id}`,
    text: `${dateTimeInZone(r.startMs, tz)} · ${plural(r.partySize, 'persona', 'personas')} · ${STATUS_LABELS_ES[r.status]}`,
  }));

````

En `src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx`, sustituye:

````tsx
      </SectionCard>
    </div>
  );
}
````

por:

````tsx
      </SectionCard>

      {isAdmin && !ctx.readOnly && (
        <SectionCard
          title="Sus datos personales"
          intro="Si el cliente te pide sus datos o que los borres, hazlo desde aquí. Queda anotado en el registro."
        >
          {!anonymized && (
            <form method="post" action={`${base}/${customer.id}/datos`}>
              <button type="submit" className={buttonClass('secondary')}>
                Descargar sus datos (PDF)
              </button>
            </form>
          )}
          <EraseCustomer
            restaurantId={restaurantId}
            customerId={customer.id}
            anonymizedText={anonymized ? `Datos borrados el ${dateInZone(customer.anonymizedMs as number, tz)}.` : null}
            blockers={blockers}
          />
        </SectionCard>
      )}
    </div>
  );
}
````


En la ficha de la reserva, el nombre del cliente enlaza a su ficha (`Link` y `can` ya están importados en esa página):

En `src/app/panel/[restaurantId]/reservas/[reservationId]/page.tsx`, sustituye:

````tsx
          <p>
            <strong>{r.customer.name}</strong>
            {contact.phone && ` · ${formatPhoneDisplay(contact.phone)}`}
````

por:

````tsx
          <p>
            {can(ctx.role, 'customers.view') ? (
              <Link
                href={`/panel/${restaurantId}/clientes/${r.customer.id}`}
                className="font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy"
              >
                {r.customer.name}
              </Link>
            ) : (
              <strong>{r.customer.name}</strong>
            )}
            {contact.phone && ` · ${formatPhoneDisplay(contact.phone)}`}
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx'`
Expected: `Tests  10 passed (10)`.

Run: `pnpm lint && pnpm typecheck`
Expected: sin errores ni avisos.

- [ ] **Step 5: Commit**

```bash
git add src/components/customers/EraseCustomer.tsx 'src/app/panel/[restaurantId]/clientes/[customerId]/page.tsx' 'src/app/panel/[restaurantId]/clientes/[customerId]/page.test.tsx' 'src/app/panel/[restaurantId]/reservas/[reservationId]/page.tsx'
git commit -m "Clientes: descargar y borrar los datos de un cliente desde su ficha; enlace desde la reserva"
```

---

### Task 16: Registro de acciones sobre datos de clientes (solo el Administrador)

**Files:**
- Create: `src/app/panel/[restaurantId]/clientes/registro/page.tsx`
- Create (prueba): `src/app/panel/[restaurantId]/clientes/registro/page.test.tsx`

**Interfaces:**
- Consumes: Task 8 (`getAuditPage(restaurantId, page) → AuditPage`, `AUDIT_PER_PAGE`, `getRestaurantFacts`, `AUDIT_ACTION_LABELS_ES`, `auditActor`, `exportedCountText`), Task 5 (`dateTimeInZone`), Task 12 (`CustomersNav`); `requirePanelAccess(restaurantId, 'customers.delete')`.
- Produces: página `/panel/[restaurantId]/clientes/registro` (`?pagina=N`): fecha y hora, quién, qué y cliente (enlace a la ficha, «Cliente anonimizado» o cuántos clientes salieron en la exportación), 50 por página, lo más reciente primero.

Decisión 23. `registro` es un segmento fijo: gana a `[customerId]` (y la ficha, además, da 404 si el id no es un uuid). FByte en soporte también lo ve (la RLS de la Task 1 lo permite y `requirePanelAccess` le da el rol de Administrador en solo lectura).

- [ ] **Step 1: Escribe la prueba que falla**

Crea `src/app/panel/[restaurantId]/clientes/registro/page.test.tsx`:

````tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditPage } from '@/lib/customers/data';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const G = '33333333-3333-4333-8333-333333333333';
let log: AuditPage;
vi.mock('@/lib/auth/guards', () => ({ requirePanelAccess: vi.fn(async () => ({ role: 'admin', readOnly: false })) }));
const getAuditPage = vi.fn(async () => log);
vi.mock('@/lib/customers/data', () => ({
  AUDIT_PER_PAGE: 50,
  getAuditPage,
  getRestaurantFacts: vi.fn(async () => ({ name: 'La Taberna', legalName: null, timeZone: 'Atlantic/Canary' })),
}));

const { requirePanelAccess } = await import('@/lib/auth/guards');
const { default: CustomerAuditPage } = await import('./page');

const render = async (sp: Record<string, string> = {}) =>
  renderToStaticMarkup(await CustomerAuditPage({ params: Promise.resolve({ restaurantId: R }), searchParams: Promise.resolve(sp) }));

const at = Date.parse('2026-12-02T09:15:00Z');

beforeEach(() => {
  getAuditPage.mockClear();
  log = {
    total: 4,
    team: [{ userId: 'u1', name: 'Marta Ruiz', email: 'marta@example.com' }],
    entries: [
      { id: '1', customerId: C, action: 'downloaded_data', actorId: 'u1', rows: null, createdMs: at, customerName: 'Ana Núñez', customerAnonymized: false },
      { id: '2', customerId: null, action: 'exported_csv', actorId: 'u1', rows: 12, createdMs: at, customerName: null, customerAnonymized: false },
      { id: '3', customerId: G, action: 'auto_anonymized', actorId: null, rows: null, createdMs: at, customerName: 'Cliente anonimizado', customerAnonymized: true },
      { id: '4', customerId: G, action: 'marketing_revoked', actorId: 'u9', rows: null, createdMs: at, customerName: 'Cliente anonimizado', customerAnonymized: true },
    ],
  };
});

describe('registro de clientes', () => {
  it('solo para el Administrador (customers.delete); pide la página de la URL', async () => {
    await render({ pagina: '2' });
    expect(requirePanelAccess).toHaveBeenCalledWith(R, 'customers.delete');
    expect(getAuditPage).toHaveBeenCalledWith(R, 2);
    await render({ pagina: 'x' });
    expect(getAuditPage).toHaveBeenLastCalledWith(R, 1);
  });

  it('fecha y hora local, quién, qué en castellano y cliente (enlace, número exportado o «Cliente anonimizado»)', async () => {
    const html = await render();
    expect(html).toContain('02/12/2026 09:15');
    expect(html).toContain('Marta Ruiz');
    expect(html).toContain('Mesa (automático)');
    expect(html).toContain('Alguien que ya no está en el equipo');
    expect(html).toContain('Descargó sus datos (PDF)');
    expect(html).toContain('Exportó a CSV los clientes con consentimiento comercial');
    expect(html).toContain(`href="/panel/${R}/clientes/${C}"`);
    expect(html).toContain('12 clientes');
    expect(html).toContain('>Cliente anonimizado</td>');
    expect(html).not.toContain(`/clientes/${G}`);
  });

  it('vacío y paginación', async () => {
    log = { total: 0, team: [], entries: [] };
    expect(await render()).toContain('Todavía no hay nada en el registro.');
    log = { ...log, total: 120, entries: [] };
    const html = await render({ pagina: '2' });
    expect(html).toContain('Página 2 de 3');
    expect(html).toContain(`href="/panel/${R}/clientes/registro"`);
    expect(html).toContain(`href="/panel/${R}/clientes/registro?pagina=3"`);
  });
});
````


- [ ] **Step 2: Comprueba que falla**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/registro/page.test.tsx'`
Expected: FAIL: `Cannot find module ./page`.

- [ ] **Step 3: Implementa**

Crea `src/app/panel/[restaurantId]/clientes/registro/page.tsx`:

````tsx
import type { Metadata } from 'next';
import Link from 'next/link';
import { CustomersNav } from '@/components/customers/CustomersNav';
import { requirePanelAccess } from '@/lib/auth/guards';
import { AUDIT_ACTION_LABELS_ES, auditActor, exportedCountText } from '@/lib/customers/audit';
import { AUDIT_PER_PAGE, getAuditPage, getRestaurantFacts } from '@/lib/customers/data';
import { dateTimeInZone } from '@/lib/customers/format';

export const metadata: Metadata = { title: 'Registro de clientes' };

const linkClass = 'font-bold text-navy hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy';

/** ?pagina= de la URL (1 si no se entiende). */
function pageParam(value: string | string[] | undefined): number {
  return typeof value === 'string' && /^\d{1,5}$/.test(value) && Number(value) >= 1 ? Number(value) : 1;
}

/** Registro de acciones sobre datos de clientes (solo el Administrador; FByte en soporte también lo ve). */
export default async function CustomerAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ restaurantId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { restaurantId } = await params;
  const sp = await searchParams;
  await requirePanelAccess(restaurantId, 'customers.delete');
  const page = pageParam(sp.pagina);
  const [log, facts] = await Promise.all([getAuditPage(restaurantId, page), getRestaurantFacts(restaurantId)]);
  const base = `/panel/${restaurantId}/clientes`;
  const pages = Math.max(1, Math.ceil(log.total / AUDIT_PER_PAGE));

  return (
    <div className="flex flex-col gap-6">
      <CustomersNav restaurantId={restaurantId} current="registro" canSeeLog />
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Registro</h1>
        <p className="text-muted">
          Quién ha exportado, descargado o borrado datos de clientes, o quitado un consentimiento. Se guarda 3 años.
        </p>
      </header>
      {log.entries.length === 0 ? (
        <p className="text-muted">{log.total > 0 ? 'No hay más entradas en esta página.' : 'Todavía no hay nada en el registro.'}</p>
      ) : (
        <div className="overflow-x-auto rounded-[6px] border-2 border-ink/15 bg-white">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Registro, de lo más reciente a lo más antiguo</caption>
            <thead className="border-b-2 border-ink/15 bg-paper">
              <tr>
                <th scope="col" className="px-3 py-2">Fecha y hora</th>
                <th scope="col" className="px-3 py-2">Quién</th>
                <th scope="col" className="px-3 py-2">Qué</th>
                <th scope="col" className="px-3 py-2">Cliente</th>
              </tr>
            </thead>
            <tbody>
              {log.entries.map((e) => (
                <tr key={e.id} className="border-b border-ink/10 last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap">{dateTimeInZone(e.createdMs, facts.timeZone)}</td>
                  <td className="px-3 py-2">{auditActor(e.action, e.actorId, log.team)}</td>
                  <td className="px-3 py-2">{AUDIT_ACTION_LABELS_ES[e.action]}</td>
                  <td className="px-3 py-2">
                    {e.customerId === null ? (
                      exportedCountText(e.rows)
                    ) : e.customerAnonymized || e.customerName === null ? (
                      'Cliente anonimizado'
                    ) : (
                      <Link href={`${base}/${e.customerId}`} className={linkClass}>
                        {e.customerName}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav aria-label="Páginas del registro" className="flex flex-wrap items-center gap-4">
          <span className="text-sm text-muted">
            Página {Math.min(page, pages)} de {pages}
          </span>
          {page > 1 && (
            <Link href={page - 1 > 1 ? `${base}/registro?pagina=${Math.min(page - 1, pages)}` : `${base}/registro`} className={linkClass}>
              <span aria-hidden="true">←</span> Más recientes
            </Link>
          )}
          {page < pages && (
            <Link href={`${base}/registro?pagina=${page + 1}`} className={linkClass}>
              Más antiguas <span aria-hidden="true">→</span>
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
````


- [ ] **Step 4: Comprueba que pasa**

Run: `pnpm vitest run --project unit 'src/app/panel/[restaurantId]/clientes/registro/page.test.tsx'`
Expected: `Tests  3 passed (3)`.

- [ ] **Step 5: Commit**

```bash
git add 'src/app/panel/[restaurantId]/clientes/registro/page.tsx' 'src/app/panel/[restaurantId]/clientes/registro/page.test.tsx'
git commit -m "Clientes: registro de acciones sobre datos de clientes"
```

---

### Task 17: Política de cookies del restaurante (6 idiomas), en el pie y en el aviso del mapa

**Files:**
- Create: `src/lib/legal/cookies.ts`, `src/app/[slug]/cookies/page.tsx`
- Modify: `src/components/public/PublicShell.tsx`, `src/components/public/MapEmbed.tsx`, `src/app/[slug]/page.tsx`
- Create (prueba): `src/lib/legal/cookies.test.ts`, `src/app/[slug]/cookies/page.test.tsx`

**Interfaces:**
- Consumes: `type LegalSection` de `src/lib/legal/privacy.ts`; `LEGAL_REVIEW_PENDING`; `getMessages(locale).viewMap` y `.backToRestaurant`; `BRAND`; `type PublicRestaurant`; `getPublicRestaurant`, `requestLocale`, `langParam`, `isLocale`, `localeHref`; `PublicShell`.
- Produces:
  - `COOKIE_POLICY_TITLE: Record<Locale, string>` y `cookieSections(restaurant, locale) → LegalSection[]` (6 secciones en cada idioma).
  - Página `/[slug]/cookies` (`noindex`, `?lang=`), enlazada al pie de todas las páginas públicas junto al aviso legal y la privacidad.
  - `MapEmbed` con `policy?: { href, label }`: su aviso enlaza a la política de cookies.

Decisión 24. Mira `src/app/[slug]/privacidad/page.tsx` y su prueba: la página nueva es igual (redirección del slug antiguo, idioma, `PENDIENTE DE REVISIÓN LEGAL`, un párrafo por línea). Lo que dice la política es lo que hace la web: la mini-web, la carta y la reserva no ponen cookies propias (el `proxy` de Supabase solo corre en el panel y en la autenticación), el idioma va en `?lang=`, Google Maps solo se carga al pulsar «Ver mapa» (en su idioma) y Cloudflare Turnstile solo está en la página de reservar. Lee la guía de metadatos: `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md` (`robots`).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/legal/cookies.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/lib/i18n/locales';
import { getMessages } from '@/lib/i18n/messages';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { COOKIE_POLICY_TITLE, cookieSections } from './cookies';

describe('política de cookies de la web del restaurante', () => {
  it('en los seis idiomas, con las mismas seis secciones y sin textos vacíos', () => {
    for (const locale of LOCALES) {
      const sections = cookieSections(SAMPLE_RESTAURANT, locale);
      expect(sections, locale).toHaveLength(6);
      expect(COOKIE_POLICY_TITLE[locale].trim(), locale).not.toBe('');
      for (const s of sections) {
        expect(s.heading.trim(), locale).not.toBe('');
        for (const line of s.body.split('\n')) expect(line.trim(), `${locale}: ${s.heading}`).not.toBe('');
      }
    }
  });

  it('dice lo que hace la web: sin cookies propias, idioma en la URL, Google Maps al pulsar su botón y Turnstile al reservar', () => {
    for (const locale of LOCALES) {
      const text = cookieSections(SAMPLE_RESTAURANT, locale)
        .map((s) => `${s.heading} ${s.body}`)
        .join(' ');
      for (const fact of ['Taberna Pepe SL', 'hola@lataberna.es', '?lang=en', 'Google', 'Cloudflare Turnstile', 'FByte Solutions', getMessages(locale).viewMap]) {
        expect(text, `${locale}: ${fact}`).toContain(fact);
      }
    }
  });

  it('en castellano, los textos tal cual', () => {
    const text = cookieSections(SAMPLE_RESTAURANT, 'es').map((s) => s.body).join('\n');
    expect(text).toContain('no usan cookies propias: ni de análisis, ni de publicidad, ni para recordarte.');
    expect(text).toContain('El mapa solo se carga si pulsas «Ver mapa».');
    expect(COOKIE_POLICY_TITLE.es).toBe('Política de cookies');
  });

  it('sin razón social ni email: el nombre del restaurante y un guion', () => {
    const text = cookieSections({ ...SAMPLE_RESTAURANT, legalName: null, contactEmail: null }, 'es').map((s) => s.body).join(' ');
    expect(text).toContain('La Taberna de Pepe');
    expect(text).toContain('escribe a —.');
  });
});
````


Crea `src/app/[slug]/cookies/page.test.tsx`:

````tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MapEmbed } from '@/components/public/MapEmbed';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'accept-language': 'es' }) }));
vi.mock('@/lib/public/data', () => ({ getPublicRestaurant: vi.fn(async () => ({ kind: 'restaurant', restaurant: SAMPLE_RESTAURANT })) }));

const { cookieSections } = await import('@/lib/legal/cookies');
const { default: CookiesPage } = await import('./page');

/** Lo mismo que escapa React al pintar texto. */
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

describe('página de la política de cookies', () => {
  it('lleva el aviso de plantilla, un párrafo por línea y, en el pie, aviso legal, privacidad y cookies', async () => {
    const html = renderToStaticMarkup(await CookiesPage({ params: Promise.resolve({ slug: 'la-taberna' }), searchParams: Promise.resolve({}) }));
    expect(html).toContain('PENDIENTE DE REVISIÓN LEGAL');
    expect(html).toContain('>Política de cookies</h1>');
    for (const s of cookieSections(SAMPLE_RESTAURANT, 'es')) {
      for (const line of s.body.split('\n')) expect(html, s.heading).toContain(`>${escapeHtml(line)}</p>`);
    }
    const footer = html.slice(html.indexOf('<footer'));
    expect(footer).toContain('href="/la-taberna/aviso-legal?lang=es"');
    expect(footer).toContain('href="/la-taberna/privacidad?lang=es"');
    expect(footer).toContain('href="/la-taberna/cookies?lang=es"');
    expect(footer).toContain('>Política de cookies</a>');
  });

  it('en inglés, con ?lang=en', async () => {
    const html = renderToStaticMarkup(await CookiesPage({ params: Promise.resolve({ slug: 'la-taberna' }), searchParams: Promise.resolve({ lang: 'en' }) }));
    expect(html).toContain('>Cookie policy</h1>');
    expect(html).toContain('href="/la-taberna/cookies?lang=en"');
  });

  it('el aviso del mapa enlaza a la política de cookies', () => {
    const html = renderToStaticMarkup(
      <MapEmbed
        src="https://maps.example/embed"
        title="Mapa"
        buttonLabel="Ver mapa"
        notice="El mapa lo carga Google Maps, que puede usar cookies."
        policy={{ href: '/la-taberna/cookies?lang=es', label: 'Política de cookies' }}
      />,
    );
    expect(html).toMatch(/El mapa lo carga Google Maps, que puede usar cookies\. <a [^>]*href="\/la-taberna\/cookies\?lang=es"/);
    expect(html).toContain('>Política de cookies</a>');
    expect(html).not.toContain('<iframe');
  });
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project unit src/lib/legal/cookies.test.ts 'src/app/[slug]/cookies/page.test.tsx'`
Expected: FAIL: `Cannot find module ./cookies` / `./page`.

- [ ] **Step 3: Implementa**

Crea `src/lib/legal/cookies.ts`:

````ts
import { BRAND } from '@/config/brand';
import type { Locale } from '@/lib/i18n/locales';
import { getMessages } from '@/lib/i18n/messages';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';
import type { LegalSection } from './privacy';

type Holder = Pick<PublicRestaurant, 'name' | 'legalName' | 'contactEmail'>;
type Facts = { holder: string; email: string; company: string; product: string; viewMap: string };

/** Título de la política (pie de las páginas públicas, aviso del mapa y la propia página). */
export const COOKIE_POLICY_TITLE: Record<Locale, string> = {
  es: 'Política de cookies',
  en: 'Cookie policy',
  ca: 'Política de galetes',
  fr: 'Politique de cookies',
  de: 'Cookie-Richtlinie',
  it: 'Informativa sui cookie',
};

const lines = (...paragraphs: string[]) => paragraphs.join('\n');

/**
 * Política de cookies de la web del restaurante (plantilla PENDIENTE DE REVISIÓN LEGAL), en los seis idiomas: la web,
 * la carta y la reserva no usan cookies propias; el idioma va en la dirección; Google Maps solo si se pulsa «Ver mapa»;
 * Cloudflare Turnstile solo en la página de reservar.
 */
const TEXTS: Record<Locale, (f: Facts) => LegalSection[]> = {
  es: (f) => [
    { heading: 'Qué es una cookie', body: 'Una cookie es un pequeño archivo que una web guarda en tu navegador para recordar algo.' },
    {
      heading: 'Cookies de esta web',
      body: lines(
        `Esta web, la carta y la página de reservas de ${f.holder} no usan cookies propias: ni de análisis, ni de publicidad, ni para recordarte.`,
        'El idioma que eliges va en la dirección de la página (por ejemplo, ?lang=en), no en una cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `El mapa solo se carga si pulsas «${f.viewMap}». Entonces lo sirve Google, que puede usar sus propias cookies según su política de privacidad. Si no lo pulsas, Google no recibe nada.`,
    },
    {
      heading: 'Comprobación de que no eres un robot',
      body: 'En la página de reservas, Cloudflare Turnstile comprueba que no eres un robot antes de enviar la reserva. Solo se carga en esa página y no se usa para publicidad ni para seguirte por otras webs.',
    },
    {
      heading: 'Cómo controlarlas',
      body: 'Puedes borrar o bloquear las cookies desde la configuración de tu navegador. Si bloqueas Cloudflare, quizá no puedas reservar online: llama al restaurante.',
    },
    { heading: 'Contacto', body: `Si tienes dudas, escribe a ${f.email}. Esta web funciona con ${f.product}, de ${f.company}.` },
  ],
  en: (f) => [
    { heading: 'What a cookie is', body: 'A cookie is a small file that a website stores in your browser to remember something.' },
    {
      heading: 'Cookies on this website',
      body: lines(
        `This website, the menu and the booking page of ${f.holder} do not use their own cookies: no analytics, no advertising and nothing to remember you.`,
        'The language you choose goes in the page address (for example, ?lang=en), not in a cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `The map only loads if you press “${f.viewMap}”. It is then served by Google, which may use its own cookies under its privacy policy. If you do not press it, Google receives nothing.`,
    },
    {
      heading: 'Checking that you are not a robot',
      body: 'On the booking page, Cloudflare Turnstile checks that you are not a robot before your booking is sent. It only loads on that page and is not used for advertising or to follow you across other websites.',
    },
    {
      heading: 'How to control them',
      body: 'You can delete or block cookies in your browser settings. If you block Cloudflare, you may not be able to book online: please call the restaurant.',
    },
    { heading: 'Contact', body: `If you have any questions, write to ${f.email}. This website runs on ${f.product}, by ${f.company}.` },
  ],
  ca: (f) => [
    { heading: 'Què és una galeta', body: 'Una galeta (cookie) és un petit fitxer que un web desa al teu navegador per recordar alguna cosa.' },
    {
      heading: 'Galetes d’aquest web',
      body: lines(
        `Aquest web, la carta i la pàgina de reserves de ${f.holder} no fan servir galetes pròpies: ni d’anàlisi, ni de publicitat, ni per recordar-te.`,
        'L’idioma que tries va a l’adreça de la pàgina (per exemple, ?lang=en), no en una galeta.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `El mapa només es carrega si prems «${f.viewMap}». Aleshores el serveix Google, que pot fer servir les seves pròpies galetes segons la seva política de privadesa. Si no el prems, Google no rep res.`,
    },
    {
      heading: 'Comprovació que no ets un robot',
      body: 'A la pàgina de reserves, Cloudflare Turnstile comprova que no ets un robot abans d’enviar la reserva. Només es carrega en aquesta pàgina i no es fa servir per a publicitat ni per seguir-te per altres webs.',
    },
    {
      heading: 'Com controlar-les',
      body: 'Pots esborrar o bloquejar les galetes des de la configuració del teu navegador. Si bloqueges Cloudflare, potser no podràs reservar en línia: truca al restaurant.',
    },
    { heading: 'Contacte', body: `Si tens dubtes, escriu a ${f.email}. Aquest web funciona amb ${f.product}, de ${f.company}.` },
  ],
  fr: (f) => [
    { heading: 'Qu’est-ce qu’un cookie', body: 'Un cookie est un petit fichier qu’un site enregistre dans votre navigateur pour se souvenir de quelque chose.' },
    {
      heading: 'Les cookies de ce site',
      body: lines(
        `Ce site, la carte et la page de réservation de ${f.holder} n’utilisent pas de cookies propres : ni de mesure d’audience, ni de publicité, ni pour vous reconnaître.`,
        'La langue que vous choisissez figure dans l’adresse de la page (par exemple, ?lang=en), pas dans un cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `Le plan ne se charge que si vous appuyez sur « ${f.viewMap} ». Il est alors fourni par Google, qui peut utiliser ses propres cookies selon sa politique de confidentialité. Si vous n’appuyez pas, Google ne reçoit rien.`,
    },
    {
      heading: 'Vérification que vous n’êtes pas un robot',
      body: 'Sur la page de réservation, Cloudflare Turnstile vérifie que vous n’êtes pas un robot avant l’envoi de la réservation. Il ne se charge que sur cette page et ne sert ni à la publicité ni à vous suivre sur d’autres sites.',
    },
    {
      heading: 'Comment les contrôler',
      body: 'Vous pouvez supprimer ou bloquer les cookies dans les réglages de votre navigateur. Si vous bloquez Cloudflare, vous ne pourrez peut-être pas réserver en ligne : appelez le restaurant.',
    },
    { heading: 'Contact', body: `Pour toute question, écrivez à ${f.email}. Ce site fonctionne avec ${f.product}, de ${f.company}.` },
  ],
  de: (f) => [
    { heading: 'Was ein Cookie ist', body: 'Ein Cookie ist eine kleine Datei, die eine Website in Ihrem Browser speichert, um sich etwas zu merken.' },
    {
      heading: 'Cookies auf dieser Website',
      body: lines(
        `Diese Website, die Speisekarte und die Reservierungsseite von ${f.holder} verwenden keine eigenen Cookies: weder zur Analyse noch für Werbung noch, um Sie wiederzuerkennen.`,
        'Die gewählte Sprache steht in der Adresse der Seite (zum Beispiel ?lang=en), nicht in einem Cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `Die Karte wird nur geladen, wenn Sie auf „${f.viewMap}“ tippen. Dann stellt sie Google bereit, das nach seiner Datenschutzerklärung eigene Cookies verwenden kann. Wenn Sie nicht tippen, erhält Google nichts.`,
    },
    {
      heading: 'Prüfung, dass Sie kein Roboter sind',
      body: 'Auf der Reservierungsseite prüft Cloudflare Turnstile vor dem Absenden, dass Sie kein Roboter sind. Es wird nur auf dieser Seite geladen und weder für Werbung noch zur Verfolgung über andere Websites genutzt.',
    },
    {
      heading: 'So steuern Sie Cookies',
      body: 'Sie können Cookies in den Einstellungen Ihres Browsers löschen oder blockieren. Wenn Sie Cloudflare blockieren, können Sie vielleicht nicht online reservieren: Rufen Sie dann das Restaurant an.',
    },
    { heading: 'Kontakt', body: `Bei Fragen schreiben Sie an ${f.email}. Diese Website läuft mit ${f.product} von ${f.company}.` },
  ],
  it: (f) => [
    { heading: 'Che cos’è un cookie', body: 'Un cookie è un piccolo file che un sito salva nel tuo browser per ricordare qualcosa.' },
    {
      heading: 'Cookie di questo sito',
      body: lines(
        `Questo sito, il menù e la pagina di prenotazione di ${f.holder} non usano cookie propri: né di analisi, né pubblicitari, né per riconoscerti.`,
        'La lingua che scegli va nell’indirizzo della pagina (per esempio, ?lang=en), non in un cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `La mappa si carica solo se premi «${f.viewMap}». A quel punto la fornisce Google, che può usare i propri cookie secondo la sua informativa sulla privacy. Se non la premi, Google non riceve nulla.`,
    },
    {
      heading: 'Verifica che non sei un robot',
      body: 'Nella pagina di prenotazione, Cloudflare Turnstile verifica che non sei un robot prima di inviare la prenotazione. Si carica solo in quella pagina e non viene usato per la pubblicità né per seguirti su altri siti.',
    },
    {
      heading: 'Come controllarli',
      body: 'Puoi cancellare o bloccare i cookie dalle impostazioni del browser. Se blocchi Cloudflare, potresti non riuscire a prenotare online: chiama il ristorante.',
    },
    { heading: 'Contatti', body: `Per qualsiasi dubbio, scrivi a ${f.email}. Questo sito funziona con ${f.product}, di ${f.company}.` },
  ],
};

export function cookieSections(r: Holder, locale: Locale): LegalSection[] {
  return TEXTS[locale]({
    holder: r.legalName ?? r.name,
    email: r.contactEmail ?? '—',
    company: BRAND.company,
    product: BRAND.productName,
    viewMap: getMessages(locale).viewMap,
  });
}
````


Crea `src/app/[slug]/cookies/page.tsx`:

````tsx
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { PublicShell } from '@/components/public/PublicShell';
import { isLocale, langParam } from '@/lib/i18n/locales';
import { getMessages } from '@/lib/i18n/messages';
import { COOKIE_POLICY_TITLE, cookieSections } from '@/lib/legal/cookies';
import { LEGAL_REVIEW_PENDING } from '@/lib/legal/dpa';
import { getPublicRestaurant } from '@/lib/public/data';
import { localeHref } from '@/lib/public/format';
import { requestLocale } from '@/lib/public/locale';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const result = await getPublicRestaurant(slug);
  if (result?.kind !== 'restaurant') return {};
  const locale = await requestLocale(langParam(sp.lang), result.restaurant.enabledLocales);
  return { title: { absolute: `${COOKIE_POLICY_TITLE[locale]} · ${result.restaurant.name}` }, robots: { index: false } };
}

/** Política de cookies de la web del restaurante (plantilla pendiente de revisión legal), en su idioma. */
export default async function CookiesPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const lang = langParam(sp.lang);
  const result = await getPublicRestaurant(slug);
  if (!result) notFound();
  const target = (s: string) => (isLocale(lang) ? localeHref(`/${s}/cookies`, lang) : `/${s}/cookies`);
  if (result.kind === 'redirect') permanentRedirect(target(result.slug));
  const r = result.restaurant;
  if (slug !== r.slug) permanentRedirect(target(r.slug));
  const locale = await requestLocale(lang, r.enabledLocales);
  return (
    <PublicShell restaurant={r} locale={locale} path={`/${r.slug}/cookies`}>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-10">
        <Link href={localeHref(`/${r.slug}`, locale)} className="text-sm font-semibold text-[var(--accent-text)] hover:underline">
          ← {getMessages(locale).backToRestaurant}
        </Link>
        <h1 className="text-3xl font-extrabold tracking-tight">{COOKIE_POLICY_TITLE[locale]}</h1>
        <p lang="es" className="font-bold text-red-700">
          {LEGAL_REVIEW_PENDING}
        </p>
        <div className="flex flex-col gap-5">
          {cookieSections(r, locale).map((s) => (
            <section key={s.heading}>
              <h2 className="font-bold">{s.heading}</h2>
              {s.body.split('\n').map((line) => (
                <p key={line} className="mt-1 leading-relaxed">
                  {line}
                </p>
              ))}
            </section>
          ))}
        </div>
      </main>
    </PublicShell>
  );
}
````


En `src/components/public/PublicShell.tsx`, sustituye:

````tsx
import { getMessages } from '@/lib/i18n/messages';
import { localeHref } from '@/lib/public/format';
````

por:

````tsx
import { getMessages } from '@/lib/i18n/messages';
import { COOKIE_POLICY_TITLE } from '@/lib/legal/cookies';
import { localeHref } from '@/lib/public/format';
````


En `src/components/public/PublicShell.tsx`, sustituye:

````tsx
          <Link href={localeHref(`/${restaurant.slug}/privacidad`, locale)} className="hover:underline">
            {getBookingMessages(locale).privacyTitle}
          </Link>
````

por:

````tsx
          <Link href={localeHref(`/${restaurant.slug}/privacidad`, locale)} className="hover:underline">
            {getBookingMessages(locale).privacyTitle}
          </Link>
          <Link href={localeHref(`/${restaurant.slug}/cookies`, locale)} className="hover:underline">
            {COOKIE_POLICY_TITLE[locale]}
          </Link>
````


En `src/components/public/MapEmbed.tsx`, sustituye:

````tsx
'use client';

import { useEffect, useRef, useState } from 'react';

/** El iframe de Google Maps solo se carga si el comensal lo pide (sin cookies de terceros por defecto). */
export function MapEmbed({ src, title, buttonLabel, notice }: { src: string; title: string; buttonLabel: string; notice: string }) {
````

por:

````tsx
'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

/**
 * El iframe de Google Maps solo se carga si el comensal lo pide (sin cookies de terceros por defecto). El aviso enlaza
 * a la política de cookies del restaurante.
 */
export function MapEmbed({
  src,
  title,
  buttonLabel,
  notice,
  policy,
}: {
  src: string;
  title: string;
  buttonLabel: string;
  notice: string;
  policy?: { href: string; label: string };
}) {
````


En `src/components/public/MapEmbed.tsx`, sustituye:

````tsx
        <p className="mt-2 text-xs text-neutral-500">{notice}</p>
````

por:

````tsx
        <p className="mt-2 text-xs text-neutral-500">
          {notice}
          {policy && (
            <>
              {' '}
              <Link href={policy.href} className="underline hover:no-underline">
                {policy.label}
              </Link>
            </>
          )}
        </p>
````


En `src/app/[slug]/page.tsx`, sustituye:

````tsx
import { getMessages } from '@/lib/i18n/messages';
import { getPublicMenu, getPublicRestaurant, mediaUrl } from '@/lib/public/data';
````

por:

````tsx
import { getMessages } from '@/lib/i18n/messages';
import { COOKIE_POLICY_TITLE } from '@/lib/legal/cookies';
import { getPublicMenu, getPublicRestaurant, mediaUrl } from '@/lib/public/data';
````


En `src/app/[slug]/page.tsx`, sustituye:

````tsx
                <MapEmbed src={mapEmbedUrl(address)} title={m.mapTitle(r.name)} buttonLabel={m.viewMap} notice={m.mapNotice} />
````

por:

````tsx
                <MapEmbed
                  src={mapEmbedUrl(address)}
                  title={m.mapTitle(r.name)}
                  buttonLabel={m.viewMap}
                  notice={m.mapNotice}
                  policy={{ href: localeHref(`/${r.slug}/cookies`, locale), label: COOKIE_POLICY_TITLE[locale] }}
                />
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit src/lib/legal 'src/app/[slug]'`
Expected: `Tests  14 passed (14)` en 5 archivos (también la prueba de la página de privacidad, que mira el pie).

- [ ] **Step 5: Commit**

```bash
git add src/lib/legal/cookies.ts src/lib/legal/cookies.test.ts 'src/app/[slug]/cookies/page.tsx' 'src/app/[slug]/cookies/page.test.tsx' src/components/public/PublicShell.tsx src/components/public/MapEmbed.tsx 'src/app/[slug]/page.tsx'
git commit -m "Legal: política de cookies del restaurante en 6 idiomas, en el pie y en el aviso del mapa"
```

---

### Task 18: Política de privacidad del comensal: el restaurante puede entregar sus datos y borrarlos

**Files:**
- Modify: `src/lib/legal/privacy.ts`
- Modify (prueba): `src/lib/legal/privacy.test.ts`

**Interfaces:**
- Consumes: `privacySections(restaurant, locale)` (Hito 4B).
- Produces: en «Tus derechos» (en los 6 idiomas), una línea nueva: el restaurante puede entregar una copia de los datos y borrarlos, y las reservas se quedan sin datos personales. Siguen siendo 8 secciones; el texto ya decía que los datos se anonimizan a los 3 años, y ahora es verdad.

Decisión 27. **`DPA_VERSION` no cambia** (`src/lib/legal/dpa.ts`; lo comprueba `legal.test.ts`): este cambio es de la política del comensal, no del contrato. La política sigue «PENDIENTE DE REVISIÓN LEGAL» y sin hablar de bajas (la app no envía comunicaciones comerciales).

- [ ] **Step 1: Escribe la prueba que falla**

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
  noAutomated: string;
  article: (letter: string) => string;
};
````

por:

````ts
  noAutomated: string;
  article: (letter: string) => string;
  /** Hito 5A: el restaurante puede entregar los datos y borrarlos. */
  copyAndErase: string;
};
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
    article: (l) => `art. 6.1.${l} RGPD`,
  },
  en: {
````

por:

````ts
    article: (l) => `art. 6.1.${l} RGPD`,
    copyAndErase: 'El restaurante puede entregarte una copia de tus datos y borrarlos',
  },
  en: {
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
    article: (l) => `Art. 6(1)(${l}) GDPR`,
  },
  ca: {
````

por:

````ts
    article: (l) => `Art. 6(1)(${l}) GDPR`,
    copyAndErase: 'The restaurant can give you a copy of your data and erase it',
  },
  ca: {
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
    article: (l) => `art. 6.1.${l} RGPD`,
  },
  fr: {
````

por:

````ts
    article: (l) => `art. 6.1.${l} RGPD`,
    copyAndErase: 'El restaurant et pot lliurar una còpia de les teves dades i esborrar-les',
  },
  fr: {
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
    article: (l) => `art. 6.1.${l} du RGPD`,
  },
  de: {
````

por:

````ts
    article: (l) => `art. 6.1.${l} du RGPD`,
    copyAndErase: 'Le restaurant peut vous remettre une copie de vos données et les effacer',
  },
  de: {
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
    article: (l) => `Art. 6 Abs. 1 lit. ${l} DSGVO`,
  },
  it: {
````

por:

````ts
    article: (l) => `Art. 6 Abs. 1 lit. ${l} DSGVO`,
    copyAndErase: 'Das Restaurant kann Ihnen eine Kopie Ihrer Daten aushändigen und sie löschen',
  },
  it: {
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
    article: (l) => `art. 6, par. 1, lett. ${l}) GDPR`,
  },
};
````

por:

````ts
    article: (l) => `art. 6, par. 1, lett. ${l}) GDPR`,
    copyAndErase: 'Il ristorante può consegnarti una copia dei tuoi dati e cancellarli',
  },
};
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
      expect(text, `${locale}: decisiones automatizadas`).toContain(local.noAutomated);
````

por:

````ts
      expect(text, `${locale}: decisiones automatizadas`).toContain(local.noAutomated);
      expect(text, `${locale}: entregar y borrar`).toContain(local.copyAndErase);
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
    expect(text).not.toContain('Mientras sea necesario');
````

por:

````ts
    expect(text).not.toContain('Mientras sea necesario');
    expect(text).not.toMatch(/más adelante/);
````

En `src/lib/legal/privacy.test.ts`, sustituye:

````ts
      'También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).',
    ]) {
````

por:

````ts
      'También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).',
      'El restaurante puede entregarte una copia de tus datos y borrarlos: tus reservas se quedan, sin datos personales, para sus estadísticas.',
    ]) {
````


- [ ] **Step 2: Comprueba que falla**

Run: `pnpm vitest run --project unit src/lib/legal/privacy.test.ts`
Expected: FAIL: «es: entregar y borrar» (y la frase en castellano) no están.

- [ ] **Step 3: Implementa**

En `src/lib/legal/privacy.ts`, sustituye:

````ts
 * el art. 13 del RGPD. La huella de la IP es la del límite de intentos (rate_limits: la tarea
 * horaria borra las ventanas de 23 h o más, así que ninguna dura más de 24 h); la anonimización a los 3 años llega en
 * el Hito 5. Sin enlace de baja: la app aún no envía comunicaciones comerciales.
 */
````

por:

````ts
 * el art. 13 del RGPD. La huella de la IP es la del límite de intentos (rate_limits: la tarea
 * horaria borra las ventanas de 23 h o más, así que ninguna dura más de 24 h); la anonimización a los 3 años la hace la
 * tarea diaria (Hito 5A) y el restaurante puede descargar y borrar los datos de un cliente desde su panel. Sin enlace
 * de baja: la app aún no envía comunicaciones comerciales.
 */
````

En `src/lib/legal/privacy.ts`, sustituye:

````ts
        `Puedes pedir acceso, rectificación, supresión, limitación del tratamiento y portabilidad escribiendo a ${f.email}.`,
````

por:

````ts
        `Puedes pedir acceso, rectificación, supresión, limitación del tratamiento y portabilidad escribiendo a ${f.email}.`,
        'El restaurante puede entregarte una copia de tus datos y borrarlos: tus reservas se quedan, sin datos personales, para sus estadísticas.',
````

En `src/lib/legal/privacy.ts`, sustituye:

````ts
        `You can request access, rectification, erasure, restriction of processing and portability by writing to ${f.email}.`,
````

por:

````ts
        `You can request access, rectification, erasure, restriction of processing and portability by writing to ${f.email}.`,
        'The restaurant can give you a copy of your data and erase it: your bookings are kept, without personal data, for its statistics.',
````

En `src/lib/legal/privacy.ts`, sustituye:

````ts
        `Pots demanar accés, rectificació, supressió, limitació del tractament i portabilitat escrivint a ${f.email}.`,
````

por:

````ts
        `Pots demanar accés, rectificació, supressió, limitació del tractament i portabilitat escrivint a ${f.email}.`,
        'El restaurant et pot lliurar una còpia de les teves dades i esborrar-les: les teves reserves es conserven, sense dades personals, per a les seves estadístiques.',
````

En `src/lib/legal/privacy.ts`, sustituye:

````ts
        `Vous pouvez demander l’accès, la rectification, l’effacement, la limitation du traitement et la portabilité en écrivant à ${f.email}.`,
````

por:

````ts
        `Vous pouvez demander l’accès, la rectification, l’effacement, la limitation du traitement et la portabilité en écrivant à ${f.email}.`,
        'Le restaurant peut vous remettre une copie de vos données et les effacer : vos réservations sont conservées, sans données personnelles, pour ses statistiques.',
````

En `src/lib/legal/privacy.ts`, sustituye:

````ts
        `Sie können unter ${f.email} Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit verlangen.`,
````

por:

````ts
        `Sie können unter ${f.email} Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit verlangen.`,
        'Das Restaurant kann Ihnen eine Kopie Ihrer Daten aushändigen und sie löschen: Ihre Reservierungen bleiben ohne personenbezogene Daten für seine Statistiken erhalten.',
````

En `src/lib/legal/privacy.ts`, sustituye:

````ts
        `Puoi chiedere accesso, rettifica, cancellazione, limitazione del trattamento e portabilità scrivendo a ${f.email}.`,
````

por:

````ts
        `Puoi chiedere accesso, rettifica, cancellazione, limitazione del trattamento e portabilità scrivendo a ${f.email}.`,
        'Il ristorante può consegnarti una copia dei tuoi dati e cancellarli: le tue prenotazioni vengono conservate, senza dati personali, per le sue statistiche.',
````


- [ ] **Step 4: Comprueba que pasa**

Run: `pnpm vitest run --project unit src/lib/legal 'src/app/[slug]/privacidad'`
Expected: `Tests  11 passed (11)` en 4 archivos (la versión del contrato sigue siendo `2026-11-borrador`).

- [ ] **Step 5: Commit**

```bash
git add src/lib/legal/privacy.ts src/lib/legal/privacy.test.ts
git commit -m "Legal: la política de privacidad dice que el restaurante puede entregar y borrar tus datos"
```

---

### Task 19: Datos legales de FByte (PENDIENTE) y sus páginas: aviso legal, privacidad y cookies, enlazadas en el inicio de sesión, la invitación y el panel

**Files:**
- Modify: `src/config/brand.ts`
- Create: `src/lib/legal/fbyte.ts`, `src/components/legal/FbyteLegalLinks.tsx`, `src/components/legal/FbyteLegalPage.tsx`, `src/app/legal/aviso-legal/page.tsx`, `src/app/legal/privacidad/page.tsx`, `src/app/legal/cookies/page.tsx`
- Modify: `src/app/(auth)/layout.tsx`, `src/app/invitacion/[token]/page.tsx`, `src/app/panel/[restaurantId]/layout.tsx`, `src/app/panel/page.tsx`
- Create (prueba): `src/lib/legal/fbyte.test.ts`, `src/app/legal/pages.test.tsx`

**Interfaces:**
- Consumes: `BRAND`; `type LegalSection`; `LEGAL_REVIEW_PENDING`, `DPA_VERSION`; `Logo`, `Card`.
- Produces:
  - `BRAND.legal = { name, taxId, address, email }` (todos `'PENDIENTE'`).
  - `fbyte.ts`: `FBYTE_LEGAL_PAGES` (`/legal/aviso-legal`, `/legal/privacidad`, `/legal/cookies`), `fbyteLegalNoticeSections()`, `fbytePrivacySections()`, `fbyteCookieSections()` (castellano).
  - `FbyteLegalLinks({ className? })` (`<nav aria-label="Textos legales">`) y `FbyteLegalPage({ title, sections })`.
  - Páginas estáticas `/legal/aviso-legal`, `/legal/privacidad` y `/legal/cookies` (`noindex`), y su pie en `(auth)` (inicio de sesión, recuperar y nueva contraseña), la invitación, el panel de cada restaurante (también desactivado) y `/panel`.

Decisiones 25 y 26. `legal` ya es un slug reservado (`src/lib/slug.ts`), así que `/legal/…` nunca choca con la web de un restaurante (y un segmento fijo gana a `[slug]`). Lo que dicen: datos de FByte (LSSI); privacidad de las cuentas del equipo (nombre, email, sesión, registros técnicos; finalidad, prestar el servicio; subencargados Supabase, Vercel y Resend); cookies técnicas de la sesión de Supabase (`sb-…`), sin análisis ni publicidad. Todo «PENDIENTE DE REVISIÓN LEGAL». Lee la guía de metadatos (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md`, objeto `metadata` con `robots`).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/legal/fbyte.test.ts`:

````ts
import { describe, expect, it } from 'vitest';
import { BRAND } from '@/config/brand';
import { DPA_VERSION } from './dpa';
import { FBYTE_LEGAL_PAGES, fbyteCookieSections, fbyteLegalNoticeSections, fbytePrivacySections } from './fbyte';

const text = (sections: { heading: string; body: string }[]) => sections.map((s) => `${s.heading}\n${s.body}`).join('\n');

describe('páginas legales de FByte', () => {
  it('los datos de FByte siguen pendientes hasta que el usuario los dé', () => {
    expect(BRAND.legal).toEqual({ name: 'PENDIENTE', taxId: 'PENDIENTE', address: 'PENDIENTE', email: 'PENDIENTE' });
  });

  it('aviso legal con los datos LSSI de FByte', () => {
    const t = text(fbyteLegalNoticeSections());
    expect(t).toContain('LSSI-CE');
    expect(t).toContain(`${BRAND.productName} es un servicio de ${BRAND.company}: ${BRAND.legal.name}, con NIF ${BRAND.legal.taxId}`);
    expect(t).toContain('Se aplica la legislación española.');
  });

  it('privacidad de las cuentas del equipo: datos, finalidad, base legal, plazos, subencargados y derechos', () => {
    const t = text(fbytePrivacySections());
    for (const fact of [
      'Tu nombre y tu email',
      'Tu sesión',
      'Registros técnicos',
      'art. 6.1.b y 6.1.f RGPD',
      'Supabase (base de datos e inicio de sesión, UE), Vercel (alojamiento) y Resend (envío de emails)',
      'EE. UU.',
      'aepd.es',
      `escribiendo a ${BRAND.legal.email}`,
      'Los datos de los comensales los trata cada restaurante',
    ]) {
      expect(t, fact).toContain(fact);
    }
  });

  it('cookies: solo las técnicas de la sesión de Supabase', () => {
    const t = text(fbyteCookieSections());
    expect(t).toContain('«sb-»');
    expect(t).toContain('Ni cookies de análisis, ni de publicidad, ni de terceros.');
  });

  it('tres páginas, sin textos vacíos, y el contrato sigue en su versión (no cambia en el 5A)', () => {
    expect(FBYTE_LEGAL_PAGES.map((p) => p.href)).toEqual(['/legal/aviso-legal', '/legal/privacidad', '/legal/cookies']);
    for (const sections of [fbyteLegalNoticeSections(), fbytePrivacySections(), fbyteCookieSections()]) {
      for (const s of sections) {
        expect(s.heading.trim()).not.toBe('');
        for (const line of s.body.split('\n')) expect(line.trim(), s.heading).not.toBe('');
      }
    }
    expect(DPA_VERSION).toBe('2026-11-borrador');
  });
});
````


Crea `src/app/legal/pages.test.tsx`:

````tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FbyteLegalLinks } from '@/components/legal/FbyteLegalLinks';
import CookiesPage from './cookies/page';
import LegalNoticePage from './aviso-legal/page';
import PrivacyPage from './privacidad/page';

describe('páginas legales de FByte', () => {
  it('cada una con su título, el aviso de plantilla, los datos pendientes y el pie con las tres', () => {
    for (const [Page, title, fragment] of [
      [LegalNoticePage, 'Aviso legal', 'con NIF PENDIENTE'],
      [PrivacyPage, 'Política de privacidad', 'Tu nombre y tu email'],
      [CookiesPage, 'Política de cookies', '«sb-»'],
    ] as const) {
      const html = renderToStaticMarkup(<Page />);
      expect(html, title).toContain(`>${title}</h1>`);
      expect(html, title).toContain('PENDIENTE DE REVISIÓN LEGAL');
      expect(html, title).toContain(fragment);
      for (const href of ['/legal/aviso-legal', '/legal/privacidad', '/legal/cookies']) expect(html, title).toContain(`href="${href}"`);
    }
  });

  it('el pie es una navegación con nombre', () => {
    const html = renderToStaticMarkup(<FbyteLegalLinks />);
    expect(html).toContain('<nav aria-label="Textos legales"');
    expect(html).toContain('>Aviso legal</a>');
    expect(html).toContain('>Privacidad</a>');
    expect(html).toContain('>Cookies</a>');
  });
});
````


- [ ] **Step 2: Comprueba que fallan**

Run: `pnpm vitest run --project unit src/lib/legal/fbyte.test.ts src/app/legal`
Expected: FAIL: `Cannot find module ./fbyte` y de las páginas.

- [ ] **Step 3: Implementa**

En `src/config/brand.ts`, sustituye:

````ts
  poweredBy: 'Reservas y menú con Mesa · FByte Solutions',
} as const;
````

por:

````ts
  poweredBy: 'Reservas y menú con Mesa · FByte Solutions',
  /**
   * Datos legales de FByte (LSSI) para el aviso legal, la privacidad y las cookies del panel (/legal/…).
   * PENDIENTE: el usuario tiene que darlos antes de vender (docs/setup.md, «Revisión legal»).
   */
  legal: {
    name: 'PENDIENTE',
    taxId: 'PENDIENTE',
    address: 'PENDIENTE',
    email: 'PENDIENTE',
  },
} as const;
````


Crea `src/lib/legal/fbyte.ts`:

````ts
import { BRAND } from '@/config/brand';
import type { LegalSection } from './privacy';

/** Las páginas legales de FByte (para el equipo de los restaurantes y el personal de FByte), solo en castellano. */
export const FBYTE_LEGAL_PAGES = [
  { href: '/legal/aviso-legal', label: 'Aviso legal' },
  { href: '/legal/privacidad', label: 'Privacidad' },
  { href: '/legal/cookies', label: 'Cookies' },
] as const;

const lines = (...paragraphs: string[]) => paragraphs.join('\n');
const L = BRAND.legal;
const owner = `${L.name}, con NIF ${L.taxId}, domicilio en ${L.address} y email ${L.email}`;

/** Aviso legal (LSSI-CE) del servicio. Plantilla PENDIENTE DE REVISIÓN LEGAL. */
export function fbyteLegalNoticeSections(): LegalSection[] {
  return [
    {
      heading: 'Titular',
      body: `En cumplimiento de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico (LSSI-CE), te informamos de que ${BRAND.productName} es un servicio de ${BRAND.company}: ${owner}.`,
    },
    {
      heading: 'Para qué es',
      body: `${BRAND.productName} es la plataforma con la que los restaurantes gestionan sus reservas, su carta y su web. El panel es solo para los equipos de los restaurantes y para el personal de ${BRAND.company}.`,
    },
    {
      heading: 'Webs de los restaurantes',
      body: `Cada restaurante es responsable de su web, su carta y su política de privacidad, que encontrarás en su propia web. ${BRAND.company} solo presta el servicio técnico.`,
    },
    {
      heading: 'Contenidos y uso',
      body: `Los textos, el diseño y el código de ${BRAND.productName} son de ${BRAND.company}. No se pueden copiar sin permiso. Tienes que usar el panel de buena fe y no intentar acceder a datos de otros restaurantes.`,
    },
    { heading: 'Ley aplicable', body: 'Se aplica la legislación española.' },
  ];
}

/** Privacidad de las cuentas del equipo (y del personal de FByte). Plantilla PENDIENTE DE REVISIÓN LEGAL. */
export function fbytePrivacySections(): LegalSection[] {
  return [
    {
      heading: 'Qué cubre',
      body: `Esta política cubre las cuentas del panel de ${BRAND.productName}: las de los equipos de los restaurantes y las del personal de ${BRAND.company}. Los datos de los comensales los trata cada restaurante, con su propia política de privacidad.`,
    },
    { heading: 'Responsable', body: `${owner}.` },
    {
      heading: 'Qué datos tratamos',
      body: lines(
        'Tu nombre y tu email, para tu cuenta, tus invitaciones y la recuperación de tu contraseña.',
        'Tu sesión, para que no tengas que entrar cada vez.',
        'Registros técnicos de acceso y de errores (fecha, hora, IP y navegador) que guardan nuestros proveedores, y el registro de lo que haces con los datos de los clientes (exportar, descargar, borrar o quitar un consentimiento).',
      ),
    },
    {
      heading: 'Para qué y con qué base legal',
      body: `Para darte acceso al panel y prestar el servicio al restaurante del que formas parte: la ejecución del contrato con el restaurante y nuestro interés legítimo en que el servicio funcione y sea seguro (art. 6.1.b y 6.1.f RGPD).`,
    },
    {
      heading: 'Cuánto tiempo',
      body: 'Mientras tengas cuenta en algún restaurante. Los registros técnicos, lo que fijan nuestros proveedores (normalmente, unos días); el registro de acciones sobre datos de clientes, 3 años.',
    },
    {
      heading: 'Destinatarios y transferencias',
      body: lines(
        'No vendemos ni cedemos tus datos. Los tratan por nuestra cuenta estos subencargados: Supabase (base de datos e inicio de sesión, UE), Vercel (alojamiento) y Resend (envío de emails).',
        'Vercel y Resend son empresas de EE. UU.: los datos que tratan pueden transferirse a ese país, con la garantía del Marco de Privacidad de Datos UE-EE. UU. o de cláusulas contractuales tipo.',
      ),
    },
    {
      heading: 'Tus derechos',
      body: lines(
        `Puedes pedir acceso, rectificación, supresión, limitación del tratamiento y portabilidad, u oponerte, escribiendo a ${L.email}.`,
        'También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).',
      ),
    },
  ];
}

/** Cookies del panel y del inicio de sesión: solo las técnicas de la sesión. Plantilla PENDIENTE DE REVISIÓN LEGAL. */
export function fbyteCookieSections(): LegalSection[] {
  return [
    {
      heading: 'Qué cookies usamos',
      body: 'Solo cookies técnicas, necesarias para que funcione el inicio de sesión: las de la sesión de Supabase (su nombre empieza por «sb-»), que guardan que has entrado. Sin ellas no puedes usar el panel, así que no te pedimos permiso para usarlas.',
    },
    { heading: 'Lo que no usamos', body: 'Ni cookies de análisis, ni de publicidad, ni de terceros.' },
    { heading: 'Cuánto duran', body: 'Se renuevan mientras usas el panel y se borran cuando pulsas «Salir».' },
    { heading: 'Cómo controlarlas', body: 'Puedes borrarlas desde la configuración de tu navegador; después tendrás que volver a entrar.' },
  ];
}
````


Crea `src/components/legal/FbyteLegalLinks.tsx`:

````tsx
import Link from 'next/link';
import { FBYTE_LEGAL_PAGES } from '@/lib/legal/fbyte';

/** Pie con el aviso legal, la privacidad y las cookies de FByte (inicio de sesión, invitación y panel). */
export function FbyteLegalLinks({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="Textos legales" className={`text-sm text-muted ${className}`}>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {FBYTE_LEGAL_PAGES.map((p) => (
          <li key={p.href}>
            <Link href={p.href} className="hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy">
              {p.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
````


Crea `src/components/legal/FbyteLegalPage.tsx`:

````tsx
import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';
import { Card } from '@/components/ui/Card';
import { LEGAL_REVIEW_PENDING } from '@/lib/legal/dpa';
import type { LegalSection } from '@/lib/legal/privacy';
import { FbyteLegalLinks } from './FbyteLegalLinks';

/** Página legal de FByte (castellano, marca FByte), marcada como plantilla pendiente de revisión legal. */
export function FbyteLegalPage({ title, sections }: { title: string; sections: LegalSection[] }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-12">
      <Link href="/" aria-label="Ir al inicio" className="self-start">
        <Logo />
      </Link>
      <Card className="flex flex-col gap-5">
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="font-bold text-red-700">{LEGAL_REVIEW_PENDING}</p>
        {sections.map((s) => (
          <section key={s.heading}>
            <h2 className="font-bold">{s.heading}</h2>
            {s.body.split('\n').map((line) => (
              <p key={line} className="mt-1 leading-relaxed">
                {line}
              </p>
            ))}
          </section>
        ))}
      </Card>
      <FbyteLegalLinks />
    </main>
  );
}
````


Crea `src/app/legal/aviso-legal/page.tsx`:

````tsx
import type { Metadata } from 'next';
import { FbyteLegalPage } from '@/components/legal/FbyteLegalPage';
import { fbyteLegalNoticeSections } from '@/lib/legal/fbyte';

export const metadata: Metadata = { title: 'Aviso legal', robots: { index: false } };

export default function LegalNoticePage() {
  return <FbyteLegalPage title="Aviso legal" sections={fbyteLegalNoticeSections()} />;
}
````

Crea `src/app/legal/privacidad/page.tsx`:

````tsx
import type { Metadata } from 'next';
import { FbyteLegalPage } from '@/components/legal/FbyteLegalPage';
import { fbytePrivacySections } from '@/lib/legal/fbyte';

export const metadata: Metadata = { title: 'Política de privacidad', robots: { index: false } };

export default function PrivacyPage() {
  return <FbyteLegalPage title="Política de privacidad" sections={fbytePrivacySections()} />;
}
````

Crea `src/app/legal/cookies/page.tsx`:

````tsx
import type { Metadata } from 'next';
import { FbyteLegalPage } from '@/components/legal/FbyteLegalPage';
import { fbyteCookieSections } from '@/lib/legal/fbyte';

export const metadata: Metadata = { title: 'Política de cookies', robots: { index: false } };

export default function CookiesPage() {
  return <FbyteLegalPage title="Política de cookies" sections={fbyteCookieSections()} />;
}
````


El pie legal, en el inicio de sesión (y recuperar / nueva contraseña), la invitación y el panel:

En `src/app/(auth)/layout.tsx`, sustituye:

````tsx
import { Logo } from '@/components/brand/Logo';
import { Card } from '@/components/ui/Card';
````

por:

````tsx
import { Logo } from '@/components/brand/Logo';
import { FbyteLegalLinks } from '@/components/legal/FbyteLegalLinks';
import { Card } from '@/components/ui/Card';
````

En `src/app/(auth)/layout.tsx`, sustituye:

````tsx
      <Card>{children}</Card>
    </main>
````

por:

````tsx
      <Card>{children}</Card>
      <FbyteLegalLinks />
    </main>
````

En `src/app/invitacion/[token]/page.tsx`, sustituye:

````tsx
import { Logo } from '@/components/brand/Logo';
````

por:

````tsx
import { Logo } from '@/components/brand/Logo';
import { FbyteLegalLinks } from '@/components/legal/FbyteLegalLinks';
````

En `src/app/invitacion/[token]/page.tsx`, sustituye:

````tsx
      <Card>
        <div className="flex flex-col gap-4">{body}</div>
      </Card>
    </main>
````

por:

````tsx
      <Card>
        <div className="flex flex-col gap-4">{body}</div>
      </Card>
      <FbyteLegalLinks />
    </main>
````

En `src/app/panel/[restaurantId]/layout.tsx`, sustituye:

````tsx
import { AppHeader } from '@/components/layout/AppHeader';
````

por:

````tsx
import { AppHeader } from '@/components/layout/AppHeader';
import { FbyteLegalLinks } from '@/components/legal/FbyteLegalLinks';
````

En `src/app/panel/[restaurantId]/layout.tsx`, sustituye:

````tsx
          </Card>
        </main>
      </>
````

por:

````tsx
          </Card>
        </main>
        <FbyteLegalLinks className="px-4 pb-8" />
      </>
````

En `src/app/panel/[restaurantId]/layout.tsx`, sustituye:

````tsx
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </>
````

por:

````tsx
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <FbyteLegalLinks className="px-4 pb-8" />
    </>
````

En `src/app/panel/page.tsx`, sustituye:

````tsx
import { AppHeader } from '@/components/layout/AppHeader';
````

por:

````tsx
import { AppHeader } from '@/components/layout/AppHeader';
import { FbyteLegalLinks } from '@/components/legal/FbyteLegalLinks';
````

En `src/app/panel/page.tsx`, sustituye:

````tsx
        )}
      </main>
    </>
  );
}
````

por:

````tsx
        )}
      </main>
      <FbyteLegalLinks className="px-4 pb-8" />
    </>
  );
}
````


- [ ] **Step 4: Comprueba que pasan**

Run: `pnpm vitest run --project unit src/lib/legal/fbyte.test.ts src/app/legal`
Expected: `Tests  7 passed (7)`.

Run: `pnpm test:unit && pnpm lint && pnpm typecheck`
Expected: `Tests  795 passed (795)` en 111 archivos; sin errores ni avisos.

- [ ] **Step 5: Commit**

```bash
git add src/config/brand.ts src/lib/legal/fbyte.ts src/lib/legal/fbyte.test.ts src/components/legal src/app/legal 'src/app/(auth)/layout.tsx' 'src/app/invitacion/[token]/page.tsx' 'src/app/panel/[restaurantId]/layout.tsx' src/app/panel/page.tsx
git commit -m "Legal: aviso legal, privacidad y cookies de FByte (datos pendientes) en el inicio de sesión, la invitación y el panel"
```

---

### Task 20: Guía de puesta en marcha y verificación completa

**Files:**
- Modify: `docs/setup.md`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: `docs/setup.md` con las migraciones del 5A en orden y antes del código, la comprobación de `unaccent`, la primera ejecución diaria, los avisos de seguridad esperados (ninguna función nueva para `anon`), que no hay variables nuevas y los datos legales de FByte pendientes antes de vender.

Lee antes `docs/setup.md` entero.

- [ ] **Step 1: Actualiza la guía**

En `docs/setup.md`, sustituye:

````markdown
`20261128000400_emails_tareas.sql` (cola de emails, `run_hourly_jobs` y el job de `pg_cron`). No tocan datos existentes. **Aplícalas antes de desplegar el código del Hito 4B.**
````

por:

````markdown
`20261128000400_emails_tareas.sql` (cola de emails, `run_hourly_jobs` y el job de `pg_cron`). No tocan datos existentes. **Aplícalas antes de desplegar el código del Hito 4B.**
   - Hito 5A, **en este orden**: `20261202000100_clientes.sql` (extensión `unaccent` y `search_text`, índice por última visita, registro `customer_audit_log`, lista `search_customers` y las funciones de la ficha: `update_customer`, `revoke_customer_marketing`, `log_customer_export` y `log_customer_download`) y `20261202000200_clientes_anonimizar.sql` («Borrar sus datos» con `anonymize_customer`, la anonimización automática `anonymize_inactive_customers` y una **nueva versión de `run_hourly_jobs`** que, una vez al día —en la ejecución de las 03:07 de Madrid—, anonimiza a los clientes sin actividad en 3 años y borra del registro lo que tenga más de 3 años; mismo nombre y sin argumentos, así que el job `mesa-hourly` no cambia). No tocan datos existentes. **Aplícalas antes de desplegar el código del Hito 5A**: el código nuevo llama a esas funciones; el del 4B sigue funcionando con ellas.
   - **`unaccent`:** `20261202000100_clientes.sql` la crea en el esquema `extensions`. Antes de aplicarla, comprueba que el proyecto no la tiene ya en otro esquema: `select extnamespace::regnamespace from pg_extension where extname = 'unaccent';` tiene que dar `extensions` o ninguna fila. Si da otro (por ejemplo, `public`), muévela antes con `alter extension unaccent set schema extensions;` (si no, la migración falla al crear `search_text` y no se aplica nada).
   - **Primera ejecución diaria:** a las 03:07 (Madrid) del día siguiente a aplicar `…0200`, la tarea horaria anonimiza a los clientes sin alta ni reservas en los últimos 3 años y sin reservas por delante. Hoy no debería haber ninguno (los clientes nacen con el Hito 4A); compruébalo antes con `select restaurant_id, count(*) from public.customers c where c.anonymized_at is null and c.created_at < now() - interval '3 years' and not exists (select 1 from public.reservations r where r.customer_id = c.id and r.starts_at >= now() - interval '3 years') group by 1;`. El resumen de `run_hourly_jobs()` gana `"anonymized"` (número en la ejecución de las 03:07; `null` en las demás).
````

En `docs/setup.md`, sustituye:

````markdown
   - para `anon`: `get_invitation`, `get_public_restaurant`, `list_public_slugs`, `get_public_menu` y `list_public_menus` (la mini-web y la carta pública solo leen por ellas). **El Hito 4B no añade ninguna para `anon`**: las funciones públicas de la reserva online (`get_public_booking_day`, `create_public_reservation`, `get_public_reservation`, `modify_public_reservation`, `cancel_public_reservation`, `public_booking_enabled`, `hit_rate_limit`) y las de la cola (`claim_outbox`, `finish_outbox`, `skip_outbox`, `outbox_email_data`) solo las ejecuta `service_role`;
   - para `authenticated`: las de permisos (`is_member`, `has_role`, `my_role`, `belongs_to`, `is_platform_admin`, `my_restaurants`) y las de negocio (`create_restaurant`, `create_invitation`, `accept_invitation`, `set_restaurant_status`, `log_admin_view`, `restaurant_team`, `change_slug`, `restaurant_missing_fields`, `publish_restaurant`, `set_dish_unavailable`, `set_menu_unavailable_mode`, `get_public_menu`, `list_public_menus`, `create_panel_reservation`, `create_walk_in`, `update_panel_reservation`, `set_reservation_status`, `undo_reservation_status`, `retry_outbox`).
````

por:

````markdown
   - para `anon`: `get_invitation`, `get_public_restaurant`, `list_public_slugs`, `get_public_menu` y `list_public_menus` (la mini-web y la carta pública solo leen por ellas). **Ni el Hito 4B ni el 5A añaden ninguna para `anon`**: las funciones públicas de la reserva online (`get_public_booking_day`, `create_public_reservation`, `get_public_reservation`, `modify_public_reservation`, `cancel_public_reservation`, `public_booking_enabled`, `hit_rate_limit`), las de la cola (`claim_outbox`, `finish_outbox`, `skip_outbox`, `outbox_email_data`) y la anonimización automática (`anonymize_inactive_customers`) solo las ejecuta `service_role`;
   - para `authenticated`: las de permisos (`is_member`, `has_role`, `my_role`, `belongs_to`, `is_platform_admin`, `my_restaurants`) y las de negocio (`create_restaurant`, `create_invitation`, `accept_invitation`, `set_restaurant_status`, `log_admin_view`, `restaurant_team`, `change_slug`, `restaurant_missing_fields`, `publish_restaurant`, `set_dish_unavailable`, `set_menu_unavailable_mode`, `get_public_menu`, `list_public_menus`, `create_panel_reservation`, `create_walk_in`, `update_panel_reservation`, `set_reservation_status`, `undo_reservation_status`, `retry_outbox` y, desde el Hito 5A, `update_customer`, `revoke_customer_marketing`, `log_customer_export`, `log_customer_download` y `anonymize_customer`). `search_customers` y `search_text` son `SECURITY INVOKER` (leen con las RLS del usuario).
````

En `docs/setup.md`, sustituye:

````markdown
8. No hay variables nuevas en el Hito 4A. El tiempo real del panel de reservas usa `NEXT_PUBLIC_SUPABASE_URL` y la *publishable key* con la sesión del usuario (nunca la clave secreta). Orden de publicación: **primero las migraciones del Hito 4A en Supabase, después el despliegue**.
````

por:

````markdown
8. No hay variables nuevas en el Hito 4A. El tiempo real del panel de reservas usa `NEXT_PUBLIC_SUPABASE_URL` y la *publishable key* con la sesión del usuario (nunca la clave secreta). Orden de publicación: **primero las migraciones del Hito 4A en Supabase, después el despliegue**.
9. No hay variables nuevas en el Hito 5A. El CSV y el PDF de los clientes se generan en funciones de Node.js (`pdf-lib`, ya instalado) con la sesión del usuario. Orden de publicación: **primero las dos migraciones del Hito 5A en Supabase (en orden), después el despliegue**.
````

En `docs/setup.md`, sustituye:

````markdown
3. Desde el Hito 4B hay una **política de privacidad de las reservas** por restaurante (`/<slug>/privacidad`, `src/lib/legal/privacy.ts`, en los seis idiomas) marcada «PENDIENTE DE REVISIÓN LEGAL». Nombra a Cloudflare Turnstile como subencargado, igual que la lista de subencargados del contrato (`src/lib/legal/dpa.ts`): revisa las dos a la vez.
````

por:

````markdown
3. Desde el Hito 4B hay una **política de privacidad de las reservas** por restaurante (`/<slug>/privacidad`, `src/lib/legal/privacy.ts`, en los seis idiomas) marcada «PENDIENTE DE REVISIÓN LEGAL». Nombra a Cloudflare Turnstile como subencargado, igual que la lista de subencargados del contrato (`src/lib/legal/dpa.ts`): revisa las dos a la vez.
4. **Antes de vender, rellena los datos legales de FByte** en `src/config/brand.ts` (`BRAND.legal`: razón social, NIF, domicilio y email legal). Hasta entonces, el aviso legal, la privacidad y las cookies de FByte (`/legal/aviso-legal`, `/legal/privacidad`, `/legal/cookies`, enlazadas al pie del inicio de sesión, de la invitación y del panel) dicen «PENDIENTE».
5. Desde el Hito 5A hay también una **política de cookies** por restaurante (`/<slug>/cookies`, `src/lib/legal/cookies.ts`, en los seis idiomas) y las tres páginas de FByte (`src/lib/legal/fbyte.ts`, solo en castellano), todas marcadas «PENDIENTE DE REVISIÓN LEGAL». La política de privacidad del comensal ya dice que el restaurante puede entregar y borrar sus datos.
6. `DPA_VERSION` sigue siendo `2026-11-borrador`: cambiarla obliga a que los restaurantes publicados vuelvan a aceptar el contrato. Se hace con el abogado en el Hito 6 (con una migración nueva).
````


- [ ] **Step 2: Verificación completa**

Run: `pnpm test && pnpm lint && pnpm typecheck && NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build`
Expected: `Tests  1120 passed (1120)` (795 unitarias en 111 archivos + 325 de BD en 22 archivos); lint y typecheck sin errores ni avisos; el build termina sin variables nuevas y lista `ƒ /panel/[restaurantId]/clientes`, `ƒ /panel/[restaurantId]/clientes/[customerId]`, `ƒ /panel/[restaurantId]/clientes/[customerId]/datos`, `ƒ /panel/[restaurantId]/clientes/exportar`, `ƒ /panel/[restaurantId]/clientes/registro`, `ƒ /[slug]/cookies` y `○ /legal/aviso-legal`, `○ /legal/cookies`, `○ /legal/privacidad`.

- [ ] **Step 3: Commit**

```bash
git add docs/setup.md
git commit -m "Docs: puesta en marcha del Hito 5A (migraciones, unaccent, tarea diaria y datos legales de FByte pendientes)"
```

---

## Lista de comprobación manual (para el usuario, tras publicar)

Hazla en producción (o en una vista previa con su BD de desarrollo), con un restaurante publicado y con clientes de reservas online y por teléfono. Entra como Administrador, Encargado y Sala (y como FByte en soporte donde se indica). Marca cada punto:

1. **Menú**: «Clientes» sale entre «Reservas» y «Local» para los tres roles.
2. **Lista**: busca por un nombre con tilde escrito sin ella y en mayúsculas («NUNEZ» encuentra a «Núñez»), por parte del email y por los dígitos del teléfono con espacios o con `+34`; prueba cada filtro («Con consentimiento comercial», «Con no-shows», «Sin visitas en 6 meses», «Anonimizados»), la etiqueta y los tres órdenes; pasa de página (50 por página). Copia la URL en otra pestaña: sale lo mismo. «Quitar filtros» y el botón Atrás del navegador dejan el formulario como la URL. Los anonimizados solo salen con su filtro.
3. **Ficha como Sala**: edita nombre, teléfono, email, notas (con varias líneas) y etiquetas; guarda. Pon el teléfono o el email de otro cliente: el error sale junto al campo. Junto a las notas se lee «El cliente puede pedir ver estas notas.». No ves «Sus datos personales» ni «Registro». Con el teclado: al guardar, el botón dice «Guardando…» sin perder el foco y el aviso se lee una vez.
4. **Quitar el consentimiento** (cualquier rol) a un cliente que lo dio al reservar online: confirmación en la página con el foco en «No, dejarlo»; «No, dejarlo» devuelve el foco a «Quitar consentimiento»; «Sí, quitarlo» lo deja en «No. No sale en la exportación a CSV.», con el foco ahí y el aviso leído. No hay ningún sitio para volver a darlo.
5. **Borrar con una reserva por delante** (Administrador): con una reserva confirmada para mañana, «Sus datos personales» la lista con su enlace y no deja borrar; cancélala desde ese enlace y vuelve.
6. **Borrar sus datos**: la confirmación dice «No se puede deshacer» y empieza en «No, mantenerlos»; al confirmar, la ficha pasa a «Cliente anonimizado» en solo lectura con «Datos borrados el …» (y el foco ahí). Abre una reserva suya: sin contacto ni notas. Abre el **enlace del email** de una de sus reservas online: «No encontramos esta reserva». Si tenía un email pendiente en la cola, en la reserva sale como no enviado (descartado).
7. **CSV** (Administrador): «Exportar a CSV» descarga `clientes-<slug>-<fecha>.csv`; ábrelo con doble clic en **Excel en castellano**: columnas separadas, tildes y eñes bien, fechas `dd/mm/aaaa`, solo los clientes con consentimiento y sin anonimizar. Un cliente llamado `=1+1` sale como texto, no como fórmula.
8. **PDF** (Administrador): «Descargar sus datos (PDF)» descarga `datos-cliente-….pdf`; ábrelo: se leen las tildes, eñes y «», salen la ficha, los consentimientos (privacidad de cada reserva online y comercial con fecha), las notas internas y todas sus reservas con su contacto (prueba una hecha con un email distinto del de la ficha) y sus notas, en varias páginas si tiene muchas, con «Página n de m».
9. **Registro** (Administrador): salen la exportación (con cuántos clientes), la descarga, el consentimiento quitado y el borrado, con fecha y hora local, quién y el cliente (enlace, o «Cliente anonimizado»). Encargado y Sala no lo ven ni entrando por la URL (404).
10. **Modo soporte (FByte)**: ve la lista, las fichas y el registro, pero no puede editar, quitar el consentimiento, exportar, descargar ni borrar (no salen los botones). Si escribes en el navegador las URL de exportar o descargar, dan 405 (solo aceptan envíos de formulario, `POST`); un `POST` en modo soporte da 404.
11. **Desde una reserva**: en la ficha de una reserva, el nombre del cliente lleva a su ficha.
12. **Textos legales**: en el pie de la web, la carta y la reserva del restaurante salen «Aviso legal», «Política de privacidad» y «Política de cookies» (en el idioma elegido; prueba `?lang=en`); el aviso de «Ver mapa» enlaza a la política de cookies. En el pie del inicio de sesión, de una invitación y del panel salen «Aviso legal», «Privacidad» y «Cookies» de FByte, con «PENDIENTE» donde van sus datos y «PENDIENTE DE REVISIÓN LEGAL».
13. **Tarea diaria**: al día siguiente de publicar, tras las 03:07 (Madrid), `select status from cron.job_run_details order by start_time desc limit 5;` sigue dando `succeeded`. Para ver el resumen sin esperar, en una transacción de prueba: `begin; select public.run_hourly_jobs(); rollback;` (`"anonymized"` es `null` salvo a las 03:xx).
14. **Lector de pantalla** (VoiceOver o NVDA): en la lista, la tabla tiene título, los encabezados se leen y el consentimiento se lee «Sí»/«No» (no solo el color); en «Problemático» se lee «Atención:».

## Publicación (lo hace el controlador, cada paso que toca producción con confirmación del usuario)

1. Comprobar `unaccent` (`select extnamespace::regnamespace from pg_extension where extname = 'unaccent';`) y aplicar `20261202000100_clientes.sql` y `20261202000200_clientes_anonimizar.sql` en Supabase, en orden. Después: `md5` de las funciones nuevas igual que en la BD de pruebas, `cron.job` sigue con `mesa-hourly` y los avisos de seguridad sin nada nuevo para `anon`.
2. Desplegar el código (no hay variables nuevas) y hacer la lista de comprobación manual.
3. Recordar al usuario que `BRAND.legal` sigue «PENDIENTE» (antes de vender) y la revisión legal de los textos nuevos.

## Autorrevisión: cobertura de las decisiones

| Decisión | Dónde |
|---|---|
| 1 Alcance: lista, ficha, quitar consentimiento, CSV, borrar, anonimización a 3 años, textos legales y descargar datos; sin unir fichas | Tareas 1–19 (unir fichas: no se construye) |
| 2 Borrar = anonimizar siempre, sin borrado físico; reservas conservadas | Tareas 3, 15 |
| 3 No se anonimiza con reservas pending/confirmed futuras ni seated; el panel las lista | Tareas 3, 8 (`upcomingBlockers`), 15 |
| 4 Editar y quitar consentimiento: tres roles; exportar y descargar: `customers.export`; borrar y registro: Administrador | Tareas 2, 3, 9, 10, 11, 12, 15, 16 |
| 5 El consentimiento no se da desde el panel | Tareas 2 (prueba del catálogo), 14 |
| 6 PDF legible con ficha, consentimientos, reservas y notas internas; aviso junto a las notas | Tareas 7, 11, 13 |
| 7 Cookies del restaurante (6 idiomas) y páginas de FByte (castellano), PENDIENTE DE REVISIÓN LEGAL | Tareas 17, 19 |
| 8 Registro solo para el Administrador en Clientes → «Registro» | Tareas 1, 12, 16 |
| 9 Lista con búsqueda en el servidor, paginada, bajo RLS, sin búsqueda difusa | Tareas 1, 8, 12 |
| 10 `customer_audit_log` (columnas, sin datos personales, FK compuesta, RLS, sin escritura, 3 años) | Tareas 1, 2, 4 |
| 11 `customers` sin columnas nuevas; índice por última visita; `unaccent` en función inmutable | Tarea 1 |
| 12 `update_customer` (validación, duplicados, anonimizada, sin tocar consentimiento) | Tareas 2, 9 |
| 13 `revoke_customer_marketing` (sin función para darlo; anota `marketing_revoked`) | Tareas 2, 9, 14 |
| 14 `anonymize_customer` (bloqueo, ficha, reservas, cola, `CUSTOMER_ANONYMIZED`, actor) | Tarea 3 |
| 15 `anonymize_inactive_customers` (solo service_role) una vez al día a las 03:07 desde `run_hourly_jobs`; resumen; purga | Tarea 4 |
| 16 `log_customer_export` y `log_customer_download` antes de entregar el archivo | Tareas 2, 10, 11 |
| 17 Sección «Clientes» entre «Reservas» y «Local»; `requirePanelAccess` en toda página nueva | Tareas 12, 13, 16 |
| 18 Lista: columnas, búsqueda, filtros, orden, 50 por página, todo en la URL | Tareas 1, 5, 12 |
| 19 Ficha: contacto, notas con aviso, etiquetas, contadores, consentimiento, historial, descargar y borrar, solo lectura si anonimizada | Tareas 13, 14, 15 |
| 20 Desde una reserva, el nombre enlaza a la ficha | Tarea 15 |
| 21 CSV (route handler, columnas, `;`, BOM, `dd/mm/aaaa`, fórmulas, nombre, `no-store`) | Tareas 6, 10 |
| 22 PDF (A4, pdf-lib, apartados, varias páginas, `no-store`, anonimizada no) | Tareas 7, 8, 11 |
| 23 Registro: fecha y hora, quién («Mesa (automático)»), acción y cliente; 50 por página | Tareas 8, 16 |
| 24 `/[slug]/cookies` en 6 idiomas, en el pie y en el aviso del mapa | Tarea 17 |
| 25 `/legal/aviso-legal`, `/legal/privacidad`, `/legal/cookies` en el pie del inicio de sesión, la invitación y el panel | Tarea 19 |
| 26 Datos de FByte en `brand.ts` como «PENDIENTE» y apuntado en `docs/setup.md` | Tareas 19, 20 |
| 27 Privacidad del comensal: entregar y borrar; `DPA_VERSION` no cambia | Tarea 18 (y la prueba de `legal.test.ts`) |
| 28 Permisos dos veces; nada nuevo para `anon`; `customers` sin escritura directa; FByte en soporte solo ve | Tareas 1–4 (privilegios), 10–16 (`readOnly`) |
| 29 Logs sin datos personales | Tareas 9, 10, 11 (pruebas de los logs) |
| 30 Pruebas de BD (roles, `update_customer`, sin forma de dar consentimiento, anonimizar, automática con límites y una vez al día, registro y purga) | Tareas 1–4 |
| 31 Pruebas unitarias (CSV, PDF, URL, textos legales en 6 idiomas) | Tareas 5–8, 17–19 |
| 32 Sin e2e: lista manual | Sección «Lista de comprobación manual» |
| Fuera del 5A | No se construye (Global Constraints) |
