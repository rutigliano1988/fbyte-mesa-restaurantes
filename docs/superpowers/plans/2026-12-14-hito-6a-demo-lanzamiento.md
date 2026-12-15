# Mesa — Hito 6A (Demo y preparación del lanzamiento): plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que Mesa se pueda enseñar y vender: un restaurante de demostración, «Casa Candela», que FByte reinicia con un botón en `/admin`, con datos creíbles, sin emails a nadie y fuera de buscadores y métricas; la portada convertida en una página de venta sencilla con contacto por WhatsApp y email; pruebas E2E de los cinco caminos principales contra un proyecto Supabase de desarrollo; y la documentación de los entornos y del paso a `mesa.fbytesolutions.com`.

**Architecture:** Como en los hitos anteriores, la seguridad vive en Postgres. Una migración nueva, `20261214000100_demo.sql`, escrita en dos tareas: la marca `restaurants.is_demo` (con las funciones públicas y `platform_stats` sustituidas para tenerla en cuenta) y `reset_demo_restaurant(p_data jsonb, p_admin uuid)`, que borra la demo anterior e inserta la nueva en una sola transacción (solo `service_role`). Los datos los genera un módulo puro de TypeScript (`src/lib/demo/`) con un generador aleatorio con semilla: la misma fecha da los mismos datos. El servidor sube las fotos (WebP guardadas en el repositorio) a `restaurant-media` antes de la transacción, llama a la función y limpia lo que sobre; un botón de `/admin` lo dispara. La portada lee sus textos de `src/lib/landing/content.ts`. Las E2E (Playwright) levantan la app con `next build` + `next start` conectada al proyecto de desarrollo y cada ejecución crea y borra su propio restaurante.

**Tech Stack:** Next.js 16.4.6 (App Router, server actions, `updateTag`, `cacheComponents` desactivado) · React 19.3 · TypeScript 5.9 · Tailwind CSS 4 · Supabase (`@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.119.2) · Zod 4.6.7 · Vitest 4.1.12 · Playwright 1.63.0 (`@playwright/test`, ya instalado) · sharp 0.35.5 (ya instalado) · pnpm 10 · Node 22 · PostgreSQL 16 (pruebas). **Sin dependencias nuevas.**

**Spec:** `docs/superpowers/specs/2026-11-24-plataforma-restaurantes-design.md` (§13, §14 hito 6, §15) · **Decisiones del hito (mandan sobre la spec):** `docs/superpowers/specs/2026-12-14-hito-6a-decisiones.md` (las 34 y «Fuera del Hito 6A»).

## Global Constraints

- Mercado España. Todo texto visible en castellano de España, con tuteo y la voz de FByte (frases cortas, sin jerga: «Algo ha fallado. Vuelve a intentarlo en un momento.»). Los textos de las decisiones, tal cual: «Restaurante de demostración», «Reiniciar la demo», «Se borra la demo entera, también las reservas que haya hecho la gente, y se vuelve a crear», «Restaurante de demostración: los datos son inventados», «Ver la demo», «Escríbenos», «Entrar al panel». El aviso de la demo en las páginas públicas va en el idioma de la página (6 idiomas).
- Nombre del producto **provisional** «Mesa»: solo en `src/config/brand.ts`. Marca de la portada y de `/admin`: identidad FByte (`ink #0A1330`, `navy #17317F`, `orange #FF7A1A`, `paper #F8F5EF`, `peach`; nunca texto blanco sobre naranja: el botón naranja lleva texto `ink`).
- **Las migraciones ya aplicadas en Supabase no se editan:** todas las de `supabase/migrations/` hasta `20261209000100_estadisticas.sql` incluida. Este hito añade **una** migración, `20261214000100_demo.sql`: la crea la Tarea 1 y la Tarea 4 **añade al final** (todavía no está aplicada en ningún sitio). Las funciones que se sustituyen (`get_public_restaurant`, `list_public_slugs`, `list_public_menus`, `platform_stats`) conservan su firma, así que conservan sus permisos.
- **Anon no recibe nada nuevo** (sigue ejecutando solo `get_invitation`, `get_public_restaurant`, `list_public_slugs`, `get_public_menu` y `list_public_menus`; lo comprueba `tests/db/public.test.ts`). `reset_demo_restaurant` solo para `service_role` (`revoke … from public, anon, authenticated`). La columna `is_demo` no entra en ningún `grant update`: solo la escribe `reset_demo_restaurant`.
- Funciones `SECURITY DEFINER` siempre con `set search_path = ''` y nombres totalmente cualificados.
- **Ningún email sale hacia los datos inventados** (decisión 14): las reservas sembradas van con `notify_customer = false`, sin `manage_token_hash`, con el actor `system`; la demo tiene `notify_restaurant = false`; los emails de los clientes son de `casa-candela.invalid` (RFC 2606). Lo comprueban las pruebas de BD (cola de emails vacía).
- Pruebas deterministas: el generador recibe la fecha (`today`, `AAAA-MM-DD`) y el id del restaurante; ninguna prueba depende del día en que se ejecuta. Las fechas se calculan con `src/lib/reservations/time.ts` (`addDays`, `weekdayOf`, `zonedTimeToUtc`, `localParts`), nunca con `new Date('AAAA-MM-DD')` a pelo.
- `src/lib/demo/content.ts`, `rng.ts` y `generate.ts` son **puros** (sin `server-only`, sin Supabase, sin `fs`): los importan las pruebas de BD (`tests/db/`), los scripts y el servidor. Lo que toca Supabase o el disco va en `src/lib/demo/storage.ts` (con `import 'server-only'`).
- Logs **sin datos personales** (ni emails, ni nombres, ni ids de usuario): solo contexto y códigos (`console.error('[admin.demo]', 'DEMO_SLUG_TAKEN')`).
- Accesibilidad: el formulario del reinicio tiene una región `aria-live="polite"` siempre montada; el botón de confirmar nunca se `disabled` con el foco (usa `aria-disabled` y `aria-busy`, como `SubmitButton`); el aviso de la demo es texto con contraste AA (`text-ink` sobre `bg-peach`); las capturas de la portada llevan texto alternativo; foco visible (`focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-navy`).
- Next.js 16 no es el que conoces: antes de usar una API, lee su guía en `node_modules/next/dist/docs/` (cada tarea dice cuál). `params` y `searchParams` son promesas. `Date.now()` / `new Date()` no se llaman en el cuerpo de un componente (regla `react-hooks/purity`). `pnpm build` no necesita variables nuevas: `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build`.
- Pruebas: `pnpm test:unit`, `pnpm test:db` (PostgreSQL 16 local en el puerto 54329, se resetea solo con el shim + todas las migraciones), `pnpm lint`, `pnpm typecheck`, `pnpm build`, y desde la Tarea 10 `pnpm test:e2e` (solo con `.env.e2e` y el proyecto de desarrollo). Antes de este hito pasan **1282** pruebas (unitarias + BD). Cada tarea dice cuántas añade; al terminar deben pasar **1282 + 74 = 1356** (unitarias + BD: T1 4, T2 14, T3 13, T4 10, T5 3, T6 6, T7 8, T8 7, T9 8, T12 1) y **6** E2E (las 5 de los caminos principales y la de humo).
- **Secretos:** nunca en el chat ni en el repositorio. `.env.e2e` está cubierto por `.env*` en `.gitignore`; solo se sube `.env.e2e.example` sin valores. Las claves de desarrollo las pone el usuario en `.env.e2e` (en el contenedor, el controlador le pide que lo haga él o que use el formulario seguro de credenciales) y en el entorno *Preview* de Vercel.
- **Las E2E nunca van contra producción:** `e2e/support/env.ts` se niega a arrancar si `NEXT_PUBLIC_SUPABASE_URL` contiene `mxwrxzahchirzzoexgta` (el proyecto de producción).
- Fuera del Hito 6A (no se construye): piloto y ajustes (6B); parte legal (`BRAND.legal`, revisión del abogado, `DPA_VERSION`); precios, planes y pagos; formulario de contacto; reinicio automático de la demo; cuenta de demo para que los clientes entren solos al panel; dominio propio por restaurante.
- Commits pequeños, uno por paso de «Commit». Mensajes en castellano. Rama: `hito-6a`.

---

## Decisiones de este plan (no estaban en el documento de decisiones)

1. **Una sola migración** (`20261214000100_demo.sql`) en dos tareas: la marca `is_demo` con las funciones que la usan (Tarea 1) y `reset_demo_restaurant` (Tarea 4).
2. **Índice único parcial** `restaurants_one_demo_idx on restaurants (is_demo) where is_demo`: como mucho una demo.
3. **`platform_stats` excluye la demo de todo**: de los recuentos por estado, de las reservas de los dos meses, del reparto por origen y del top 5. `/admin` tampoco la cuenta en las tarjetas por estado (la lista sí la enseña, con la etiqueta «Demo»).
4. **La demo sale del sitemap en la BD**: `list_public_slugs` y `list_public_menus` filtran `not is_demo`. `get_public_restaurant` devuelve `is_demo`, y las páginas públicas ponen `robots: { index: false, follow: false }` y el aviso. `CACHE_VERSION` pasa a `'v2'` (cambia la forma de los datos cacheados).
5. **`reset_demo_restaurant` recibe todo el contenido en un JSON** con la forma de las tablas (`snake_case`, ids incluidos) y lo inserta con `jsonb_populate_record(set)`; calcula ella los contadores de cada cliente (`visits_count`, `no_show_count`, `cancel_count`, `last_visit_at`) a partir de las reservas insertadas, porque el trigger de contadores solo salta al cambiar de estado. Comprueba que `p_admin` es de FByte (`profiles.is_platform_admin`) y que el slug del JSON es `demo`; serializa dos reinicios a la vez con `pg_advisory_xact_lock`. `DEMO_SLUG_TAKEN` también si `demo` es la dirección antigua (`slug_redirects`) de un restaurante real. Devuelve el id nuevo.
6. **Ids estables**: el id del restaurante lo pone el servidor (`randomUUID()`, nuevo en cada reinicio, para que las fotos nuevas no pisen la carpeta de la anterior); los demás ids salen de `sha256(idRestaurante:n)` con forma de UUID v4. Misma fecha y mismo id → mismos datos (y en las pruebas, mismos ids).
7. **«Ahora» de la demo** = las 09:00 del día del reinicio en Madrid. Lo anterior a «hoy» está terminado (finalizadas, no-shows, canceladas, rechazadas) y lo de hoy en adelante está por venir (confirmadas, pendientes, canceladas por el cliente). Ninguna `created_at` pasa de las 09:00 de hoy.
8. **Menú del día de martes a viernes** (la decisión 12 dice «de lunes a viernes», pero el lunes la casa cierra): 13:00–16:00, 14,50 €.
9. **Mesas**: zona «Sala» (S1–S10) y «Terraza» (T1–T4); S1–S4 y T1–T2 de 1 a 2, S5–S8 y T3 de 2 a 4, S9 de 4 a 6, S10 y T4 de 4 a 6; **S10 y T4 no se reservan online**. Las canceladas y las rechazadas no llevan mesa; el resto, sí, y nunca dos a la vez en la misma (también en el pasado, aunque la BD solo lo exija a las activas).
10. **Reservas**: de las 8 semanas anteriores (`today − 56` … `today − 1`) y las 2 siguientes (`today` … `today + 13`), en cada servicio abierto (martes a domingo), entre 13:00 y 15:00 (comida) o 20:30 y 23:00 (cena), cada 15 minutos. Más carga el viernes y el sábado por la noche y el sábado y el domingo a mediodía. Walk-ins solo en el pasado y sin cliente. Pendientes y rechazadas solo online.
11. **Clientes**: 60, con nombres de dos listas de 30 nombres y 30 apellidos (sin azar: el cliente `i` siempre es el mismo); 7 de cada 10 con email `nombre.apellido<i>@casa-candela.invalid` y 9 de cada 10 con móvil `+346…` (únicos); 4 VIP, 10 habituales y 1 «problemático»; 1 de cada 4 con consentimiento comercial. Los VIP y habituales reciben el 40 % de las reservas.
12. **Fotos**: 16 de bancos gratuitos (portada, 5 de galería y 10 de platos) más un logo hecho con sharp a partir de un SVG con el nombre. Las procesa `scripts/demo-photos.mts` (WebP, lado mayor 1600 px —el logo, 512 px—, calidad 74, menos de 400 KB) a partir de `src/lib/demo/photo-sources.ts`, que guarda también la procedencia, y genera `src/lib/demo/assets/CREDITOS.md`. Con `--placeholder`, el script hace fotos provisionales (un color liso con el nombre) para poder seguir sin red; antes de publicar se sustituyen por las buenas (lo comprueba la lista manual).
13. **Las fotos se leen del disco en el servidor** (`fs.readFile` de `src/lib/demo/assets/`), y `next.config.ts` las incluye en la función de `/admin` con `outputFileTracingIncludes: { '/admin': ['./src/lib/demo/assets/**/*'] }` (guía: `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/output.md`). La acción del botón vive en la ruta `/admin`, así que su función las lleva.
14. **Limpieza de fotos**: si falla una subida, se borra lo subido y no se toca la BD; si falla la función, se borra lo subido; si sale bien, se borra la carpeta de la demo anterior (`<id>/`, `<id>/gallery/` y `<id>/dishes/`, también lo que se haya subido desde el panel). Si ese borrado falla, solo se registra (`[admin.demo] limpieza`).
15. **Confirmación del reinicio en dos pasos** en un componente cliente: «Reiniciar la demo» enseña el aviso de la decisión 18 y los botones «Sí, reiniciar la demo» y «No, déjala como está». Éxito: «Demo reiniciada con datos nuevos de hoy.»; `DEMO_SLUG_TAKEN`: «La dirección /demo la tiene otro restaurante. Cámbiale la dirección y vuelve a intentarlo.»; lo demás: «Algo ha fallado. Vuelve a intentarlo en un momento.».
16. **Portada**: los textos en `src/lib/landing/content.ts`; los enlaces de contacto en `src/lib/landing/contact.ts` (puro). Con WhatsApp o email vacíos no sale su botón; sin ninguno, no salen ni «Escríbenos» ni la sección de contacto. Las capturas se listan en `src/lib/landing/shots.ts` (vacío hasta la Tarea 12): sin capturas, la sección no sale. La portada entra en `sitemap.xml` (prioridad 1).
17. **E2E**: un proyecto de Playwright (Chromium) con `workers: 1`, `next build` + `next start -p 3100` como `webServer`, variables de `.env.e2e` (cargadas con `process.loadEnvFile`), claves de prueba de Turnstile puestas a mano y sin `RESEND_API_KEY` (los emails se registran, no salen). Cada archivo crea su restaurante `e2e-<8 letras>` y sus usuarios (`e2e-<8 letras>-<rol>@example.com`) con la clave secreta de desarrollo y los borra en `afterAll`. El enlace de gestión de la prueba 2 se calcula como en el email (`HMAC-SHA256(MANAGE_TOKEN_SECRET, 'reservation:<id>')` en base64url).
18. **Capturas**: `pnpm screenshots` ejecuta `scripts/screenshots/landing.capture.ts` con Playwright (`playwright.screenshots.config.ts`, el mismo servidor que las E2E). Entra con `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD` (una cuenta de FByte del proyecto de desarrollo, con un email genérico), reinicia la demo desde `/admin` con `SCREENSHOTS_RESET=1` (o si no la hay), y hace cuatro capturas en WebP (reservas del día y estadísticas en escritorio 1280×800; carta y mini-web en un Pixel 7) más la imagen para redes en JPG (`og.jpg`, 1200×630: algunas apps de mensajería no enseñan WebP en la vista previa), a `public/landing/`.
19. **El administrador de la E2E de invitar también es de FByte** (`is_platform_admin`): con `next start` la app se comporta como producción y a un administrador de restaurante no se le devuelve el enlace de la invitación (`canShowInviteLink`), y sin email no habría otra forma de cogerlo.
20. **En el contenedor de Claude Code**, Node solo usa el proxy con `NODE_USE_ENV_PROXY=1` (scripts, E2E, capturas) y el navegador de Playwright sale por `HTTPS_PROXY` (`use.proxy` en la configuración, sin efecto fuera del contenedor).
21. **La redirección de `fbyte-mesa-restaurantes.vercel.app` va en un `vercel.json`** (`redirects` con `has: host`, la forma documentada por Vercel), que se sube en el paso de la dirección definitiva y no antes. Es el único cambio fuera de `docs/setup.md` que pide el paso de dirección (la decisión 25 decía «solo cambia `docs/setup.md`»): el código sigue sin depender de `vercel.app`.

---

## Prerrequisitos del controlador y del usuario (antes de la Tarea 10; las Tareas 1–9 no los necesitan)

Cada punto, con la confirmación del usuario en el chat. **Ninguna clave pasa por el chat.**

1. **El usuario** renombra el proyecto actual de Supabase de «mesa-restaurantes-dev» a «mesa-restaurantes» (Ajustes del proyecto → General). El nombre no cambia ni la dirección ni las claves.
2. **El usuario** decide: pausar «dosi-app» (plan gratuito: 2 proyectos activos) o pasar la organización a Pro y pagar el proyecto extra.
3. **El controlador** crea el proyecto «mesa-restaurantes-dev» en `eu-central-1` con el MCP de Supabase (`get_cost` → enseña el coste al usuario → `confirm_cost` → `create_project`), le aplica **todas** las migraciones en orden (`apply_migration`, una por archivo de `supabase/migrations/`, incluida la del 6A cuando esté terminada) y comprueba `get_advisors` (sin nada nuevo para `anon`). En su Vault **no** pone `mesa_site_url` (la tarea horaria no tiene dónde llamar; es lo esperado en desarrollo).
4. **El usuario** pone en `.env.e2e` (en el contenedor: el controlador le pide las claves con el formulario seguro de credenciales o que las escriba él; nunca en el chat): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` del proyecto de desarrollo y un `MANAGE_TOKEN_SECRET` cualquiera de 32+ caracteres. Las mismas tres de Supabase, más `MANAGE_TOKEN_SECRET`, en el entorno *Preview* de Vercel.
5. **El controlador** pide el cambio de red del entorno (con `get_environment` y `update_environment`, que enseñan su propia aprobación) para los hosts que las E2E y las fotos necesitan y que hoy rechaza el proxy: `<ref-de-desarrollo>.supabase.co`, `challenges.cloudflare.com` (widget y verificación de Turnstile) e `images.unsplash.com` / `images.pexels.com` (fotos de la Tarea 5). Si el usuario no lo aprueba, la Tarea 5 sigue con `--placeholder` y las E2E quedan pendientes (se dice en el informe).
6. **El usuario** crea en el proyecto de desarrollo una cuenta de FByte para las capturas con `pnpm admin:create` (con `.env.local` apuntando a desarrollo), con un email genérico (puede salir en las capturas, nunca uno personal), y pone su email y contraseña en `.env.e2e` como `E2E_ADMIN_EMAIL` y `E2E_ADMIN_PASSWORD`.

---

## Estructura de archivos del Hito 6A

```
supabase/migrations/20261214000100_demo.sql         is_demo + índice + funciones públicas y platform_stats (T1); reset_demo_restaurant (T4)
tests/db/demo-flags.test.ts                         Marca, sitemap, mini-web y métricas (T1)
tests/db/demo-reset.test.ts                         Reinicio: permisos, todo o nada, DEMO_SLUG_TAKEN, sin emails, contadores (T4)
src/lib/demo/rng.ts (+test)                         Generador aleatorio con semilla e ids estables (T2)
src/lib/demo/content.ts (+test)                     Contenido fijo de Casa Candela: ficha, horario, mesas, carta, menú del día, nombres (T2)
src/lib/demo/generate.ts (+test)                    Fecha + id → JSON para reset_demo_restaurant y lista de fotos (T3)
src/lib/demo/photo-sources.ts (+assets.test.ts)     Fotos: archivo, banco, autor, enlaces y licencia (T5)
src/lib/demo/assets/*.webp · CREDITOS.md            Fotos comprimidas y su procedencia (T5)
scripts/demo-photos.mts                             Descarga y comprime las fotos; genera CREDITOS.md; --placeholder (T5)
src/lib/demo/reset.ts (+test)                       Subir fotos → función → limpiar (con dependencias inyectadas) (T6)
src/lib/demo/storage.ts                             Dependencias reales: Supabase (clave secreta) y disco (T6)
next.config.ts                                      (modificar) outputFileTracingIncludes para /admin (T6)
src/app/admin/demo-actions.ts (+test)               Acción «Reiniciar la demo» (T7)
src/components/admin/DemoCard.tsx (+test) · DemoResetForm.tsx   Tarjeta de la demo y confirmación en dos pasos (T7)
src/app/admin/page.tsx (+page.test.tsx)             (modificar) tarjeta, etiqueta «Demo» y recuentos sin la demo (T7)
src/lib/public/restaurant-schema.ts · fixtures.ts · data.ts   (modificar) isDemo y CACHE_VERSION 'v2' (T8)
src/lib/i18n/messages.ts (+test)                    (modificar) demoBanner en 6 idiomas (T8)
src/components/public/PublicShell.tsx               (modificar) aviso de la demo (T8)
src/lib/public/seo.ts (+test)                       (modificar) demoRobots (T8)
src/app/[slug]/page.tsx · menu/page.tsx · reservar/page.tsx · demo.test.tsx   (modificar) noindex de la demo (T8)
src/app/sitemap.ts (+test)                          (modificar) la portada en el sitemap (T8)
src/config/brand.ts                                 (modificar) BRAND.contact (T9)
src/lib/landing/content.ts · contact.ts (+test) · shots.ts   Textos, enlaces de contacto y capturas de la portada (T9)
src/components/landing/ContactButtons.tsx           Botones de WhatsApp y email (T9)
src/app/page.tsx (+page.test.tsx)                   Portada nueva con metadatos (T9)
playwright.config.ts · .env.e2e.example · .gitignore   Configuración de las E2E (T10)
e2e/support/env.ts · world.ts · panel.ts            Variables (y el bloqueo de producción), datos de cada prueba y entrar al panel (T10)
e2e/smoke.spec.ts                                   La portada y el login cargan (T10)
e2e/reserva-online.spec.ts · cancelar-enlace.spec.ts · reserva-telefono.spec.ts · editar-plato.spec.ts · invitar-usuario.spec.ts   (T11)
playwright.screenshots.config.ts · scripts/screenshots/landing.capture.ts · public/landing/*   Capturas de la portada (T12)
package.json                                        (modificar) scripts demo:photos y screenshots (T5, T12)
docs/setup.md                                       (modificar) entornos, E2E, demo, dirección definitiva, limpieza de producción (T13)
vercel.json                                         Redirección 308 de vercel.app (en la publicación, paso 5; no en una tarea)
```

---
### Task 1: Migración (parte A): marca `is_demo`, fuera del sitemap y de las métricas, y `is_demo` en la mini-web

**Files:**
- Create: `supabase/migrations/20261214000100_demo.sql`
- Create (prueba): `tests/db/demo-flags.test.ts`

**Interfaces:**
- Consumes: Hitos 1–5B: `public.restaurants`, `public.get_public_restaurant(text)` (`20261125000300_publicar.sql`), `public.list_public_slugs()` (mismo archivo), `public.list_public_menus()` (`20261126000400_menu_publico.sql`), `public.platform_stats(timestamptz)` (`20261209000100_estadisticas.sql`); helpers de prueba `tx`, `as`, `asSuperuser`, `createUser`, `addMember`, `insertRestaurant`, `makePublishable`, `insertMenu`, `insertSection`, `insertDish`, `insertItem`, `insertReservation`, `expectDbError`, `pool`.
- Produces:
  - Columna `public.restaurants.is_demo boolean not null default false` e índice único parcial `restaurants_one_demo_idx`.
  - `get_public_restaurant(p_slug)` devuelve además `"is_demo": true|false` (el resto, igual).
  - `list_public_slugs()` y `list_public_menus()` sin la demo.
  - `platform_stats(p_now)` sin la demo (misma forma del JSON).

Lee antes: las tres migraciones citadas (vas a copiar los cuerpos de las cuatro funciones **sin cambiar nada más** que lo que dice esta tarea) y `tests/db/stats-platform.test.ts` (estilo de las pruebas de métricas).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `tests/db/demo-flags.test.ts`:

```ts
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import {
  addMember,
  as,
  createUser,
  expectDbError,
  insertDish,
  insertItem,
  insertMenu,
  insertReservation,
  insertRestaurant,
  insertSection,
  makePublishable,
  pool,
  tx,
} from './helpers';

afterAll(() => pool.end());

// «Ahora» de platform_stats: 20/11/2026 (este mes = noviembre en Madrid).
const NOW = '2026-11-20T12:00:00Z';

/** Restaurante publicado con una carta con un plato; con demo = true, es la demo. */
async function restaurant(c: pg.PoolClient, slug: string, demo = false): Promise<string> {
  const id = await insertRestaurant(c, { name: `Rest ${slug}`, slug });
  await makePublishable(c, id);
  const menu = await insertMenu(c, id);
  const section = await insertSection(c, id, menu);
  await insertItem(c, id, section, { dishId: await insertDish(c, id) });
  if (demo) await c.query('update public.restaurants set is_demo = true where id = $1', [id]);
  return id;
}

describe('marca is_demo', () => {
  it('por defecto es false, como mucho hay una demo y desde la app nadie la cambia', async () => {
    await tx(async (c) => {
      const a = await restaurant(c, 'rest-a');
      const { rows } = await c.query<{ is_demo: boolean }>('select is_demo from public.restaurants where id = $1', [a]);
      expect(rows[0].is_demo).toBe(false);
      await restaurant(c, 'demo', true);
      await expectDbError(c, 'update public.restaurants set is_demo = true where id = $1', [a], /restaurants_one_demo_idx/);
      const admin = await createUser(c, 'admin@example.com');
      await addMember(c, a, admin.id, 'admin');
      await as(c, admin);
      await expectDbError(c, 'update public.restaurants set is_demo = true where id = $1', [a], /permission denied/);
    });
  });

  it('la mini-web (anon) dice si es la demo', async () => {
    await tx(async (c) => {
      await restaurant(c, 'rest-a');
      await restaurant(c, 'demo', true);
      await as(c, null);
      const { rows } = await c.query("select public.get_public_restaurant('demo') as d, public.get_public_restaurant('rest-a') as r");
      expect(rows[0].d.is_demo).toBe(true);
      expect(rows[0].d.slug).toBe('demo');
      expect(rows[0].d.name).toBe('Rest demo');
      expect(rows[0].r.is_demo).toBe(false);
    });
  });

  it('el sitemap (list_public_slugs y list_public_menus) no trae la demo', async () => {
    await tx(async (c) => {
      await restaurant(c, 'rest-a');
      await restaurant(c, 'demo', true);
      await as(c, null);
      const slugs = (await c.query<{ slug: string }>('select slug from public.list_public_slugs()')).rows.map((r) => r.slug);
      const menus = (await c.query<{ slug: string }>('select slug from public.list_public_menus()')).rows.map((r) => r.slug);
      expect(slugs).toContain('rest-a');
      expect(slugs).not.toContain('demo');
      expect(menus).toContain('rest-a');
      expect(menus).not.toContain('demo');
    });
  });

  it('platform_stats no cuenta la demo: ni su estado, ni sus reservas, ni el origen, ni el top', async () => {
    await tx(async (c) => {
      const fbyte = await createUser(c, 'soporte@fbyte.es', { platformAdmin: true });
      const a = await restaurant(c, 'rest-a');
      const d = await restaurant(c, 'demo', true);
      await insertReservation(c, a, { startsAt: '2026-11-10T13:00:00Z', status: 'confirmed', source: 'online' });
      for (let i = 0; i < 3; i++) {
        await insertReservation(c, d, { startsAt: '2026-11-10T13:00:00Z', status: 'completed', source: 'phone' });
      }
      await as(c, fbyte);
      const { rows } = await c.query('select public.platform_stats($1::timestamptz) as s', [NOW]);
      const s = rows[0].s as {
        restaurants: { active: number };
        this_month: number;
        by_source: { source: string; reservations: number }[];
        top: { id: string }[];
      };
      expect(s.restaurants.active).toBe(1);
      expect(s.this_month).toBe(1);
      expect(s.by_source.find((x) => x.source === 'phone')?.reservations).toBe(0);
      expect(s.top.map((t) => t.id)).toEqual([a]);
    });
  });
});
```

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:db tests/db/demo-flags.test.ts`
Expected: FAIL (`column "is_demo" does not exist`).

- [ ] **Step 3: Escribe la migración**

Crea `supabase/migrations/20261214000100_demo.sql`. Las cuatro funciones son **copias exactas** de las actuales con los cambios marcados con `-- 6A:` (no cambies nada más; quita esos comentarios si quieres, pero deja uno que explique el filtro):

```sql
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
```

(Las cuatro conservan su firma y, con ella, sus permisos: no hace falta repetir `grant` ni `revoke`.)

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:db tests/db/demo-flags.test.ts tests/db/public.test.ts tests/db/stats-platform.test.ts tests/db/menu-public.test.ts`
Expected: PASS (4 pruebas nuevas; las de `public`, `stats-platform` y `menu-public` siguen pasando sin cambios).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261214000100_demo.sql tests/db/demo-flags.test.ts
git commit -m "BD: marca is_demo (fuera del sitemap y de las métricas de FByte) e is_demo en la mini-web"
```

---
### Task 2: Generador aleatorio con semilla y contenido fijo de Casa Candela

**Files:**
- Create: `src/lib/demo/rng.ts`, `src/lib/demo/rng.test.ts`
- Create: `src/lib/demo/content.ts`, `src/lib/demo/content.test.ts`

**Interfaces:**
- Consumes: `@/lib/menu/codes` (`ALLERGENS`, `Allergen`, `DishTag`, `tagAllergenConflict`, `MENU_LIMITS`).
- Produces:
  - `createRng(seed: number): Rng` con `next(): number` ([0, 1)), `int(min, max)` (los dos incluidos), `chance(p)`, `pick(items)` y `weighted([[valor, peso], …])`.
  - `seedFor(date: 'AAAA-MM-DD'): number` (`'2026-12-14'` → `20261214`).
  - `idFactory(base: string): () => string` — UUID v4 estables de `sha256(base:n)`.
  - `content.ts`: `DEMO_SLUG = 'demo'`, `DEMO_TIMEZONE = 'Europe/Madrid'`, `DEMO_LOCALES`, tipo `DemoText = { es; en; fr }`, `DEMO_RESTAURANT`, `DEMO_DESCRIPTIONS`, `DEMO_SERVICES`, `DEMO_OPEN_WEEKDAYS`, `DEMO_BOOKING_SETTINGS`, `DEMO_ZONES`, `DEMO_TABLES`, `DEMO_CARTA_NAMES`, `DEMO_SECTIONS`, `DEMO_DISHES` (tipo `DemoDish`), `DEMO_DAILY_MENU`, `DEMO_GALLERY`, `FIRST_NAMES`, `LAST_NAMES`, `RESERVATION_NOTES`, `CUSTOMER_NOTES`.

Este módulo es **puro** (sin `server-only`): lo importan el generador, las pruebas de BD y los scripts.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/demo/rng.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createRng, idFactory, seedFor } from './rng';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('generador con semilla', () => {
  it('la misma semilla da la misma serie; otra semilla, otra', () => {
    const a = createRng(20261214);
    const b = createRng(20261214);
    const c = createRng(20261215);
    const sa = Array.from({ length: 20 }, () => a.next());
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 20 }, () => c.next())).not.toEqual(sa);
    expect(sa.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  it('int incluye los dos extremos y no se sale', () => {
    const r = createRng(1);
    const seen = new Set(Array.from({ length: 2000 }, () => r.int(3, 6)));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it('weighted nunca elige un peso 0 y pick no acepta una lista vacía', () => {
    const r = createRng(7);
    const picks = new Set(Array.from({ length: 500 }, () => r.weighted([['a', 1], ['b', 0], ['c', 3]] as const)));
    expect(picks.has('b')).toBe(false);
    expect(picks.has('a') && picks.has('c')).toBe(true);
    expect(() => r.pick([])).toThrow('pick: lista vacía');
  });

  it('seedFor convierte la fecha en número', () => {
    expect(seedFor('2026-12-14')).toBe(20261214);
  });

  it('idFactory da UUID v4 estables y distintos', () => {
    const a = idFactory('base');
    const b = idFactory('base');
    const ids = Array.from({ length: 1000 }, () => a());
    expect(ids.every((id) => UUID_V4.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(1000);
    expect(b()).toBe(ids[0]);
    expect(idFactory('otra')()).not.toBe(ids[0]);
  });
});
```

Crea `src/lib/demo/content.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ALLERGENS, tagAllergenConflict } from '@/lib/menu/codes';
import {
  DEMO_BOOKING_SETTINGS,
  DEMO_DAILY_MENU,
  DEMO_DISHES,
  DEMO_GALLERY,
  DEMO_LOCALES,
  DEMO_OPEN_WEEKDAYS,
  DEMO_RESTAURANT,
  DEMO_SECTIONS,
  DEMO_SERVICES,
  DEMO_TABLES,
  FIRST_NAMES,
  LAST_NAMES,
  type DemoText,
} from './content';

const filled = (t: DemoText, max: number) => DEMO_LOCALES.every((l) => t[l].trim().length >= 1 && t[l].length <= max);

describe('contenido de Casa Candela', () => {
  it('la ficha pasa las restricciones de la BD y su email no se puede entregar', () => {
    expect(DEMO_RESTAURANT.taxId).toMatch(/^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$/);
    expect(DEMO_RESTAURANT.postalCode).toMatch(/^(0[1-9]|[1-4][0-9]|5[0-2])[0-9]{3}$/);
    expect(DEMO_RESTAURANT.phone).toMatch(/^\+?[0-9]{9,15}$/);
    expect(DEMO_RESTAURANT.accentColor).toMatch(/^#[0-9A-F]{6}$/);
    expect(DEMO_RESTAURANT.contactEmail.endsWith('@casa-candela.invalid')).toBe(true);
    expect(DEMO_BOOKING_SETTINGS.notify_restaurant).toBe(false);
  });

  it('horario: martes a domingo, comida 13:00–16:00 y cena 20:30–00:30', () => {
    expect(DEMO_OPEN_WEEKDAYS).toEqual([2, 3, 4, 5, 6, 7]);
    expect(DEMO_SERVICES).toEqual([
      { name: 'Comida', startMinute: 780, endMinute: 960 },
      { name: 'Cena', startMinute: 1230, endMinute: 1470 },
    ]);
  });

  it('14 mesas activas con nombres únicos; S10 y T4 no se reservan online', () => {
    expect(DEMO_TABLES).toHaveLength(14);
    expect(new Set(DEMO_TABLES.map((t) => t.name)).size).toBe(14);
    expect(DEMO_TABLES.filter((t) => !t.onlineBookable).map((t) => t.name)).toEqual(['S10', 'T4']);
    expect(DEMO_TABLES.every((t) => t.min >= 1 && t.min <= t.max && t.max <= 50)).toBe(true);
  });

  it('26 platos en 4 secciones (7, 6, 7, 6), con claves únicas que valen para la ruta de su foto', () => {
    expect(DEMO_DISHES).toHaveLength(26);
    expect(DEMO_SECTIONS.map((s) => DEMO_DISHES.filter((d) => d.section === s.key).length)).toEqual([7, 6, 7, 6]);
    expect(new Set(DEMO_DISHES.map((d) => d.key)).size).toBe(26);
    expect(DEMO_DISHES.every((d) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.key))).toBe(true);
  });

  it('salen los 14 alérgenos y ninguna etiqueta contradice los alérgenos', () => {
    const used = new Set(DEMO_DISHES.flatMap((d) => d.allergens));
    expect([...used].sort()).toEqual([...ALLERGENS].sort());
    expect(DEMO_DISHES.filter((d) => tagAllergenConflict(d.tags, d.allergens) !== null)).toEqual([]);
  });

  it('textos en castellano, inglés y francés, dentro de los límites de la BD', () => {
    expect(DEMO_SECTIONS.every((s) => filled(s.names, 60))).toBe(true);
    expect(DEMO_DISHES.every((d) => filled(d.names, 120) && filled(d.descriptions, 500))).toBe(true);
    expect(DEMO_DISHES.flatMap((d) => d.prices).every((p) => !p.labels || filled(p.labels, 40))).toBe(true);
  });

  it('precios: de 1 a 4 por plato y «según mercado» va solo; un plato agotado y 10 con foto', () => {
    for (const d of DEMO_DISHES) {
      expect(d.prices.length, d.key).toBeGreaterThanOrEqual(1);
      expect(d.prices.length, d.key).toBeLessThanOrEqual(4);
      if (d.prices.some((p) => p.kind === 'market')) expect(d.prices, d.key).toHaveLength(1);
      expect(d.prices.every((p) => (p.kind === 'market' ? p.cents === null : Number.isInteger(p.cents) && (p.cents ?? 0) > 0))).toBe(true);
    }
    expect(DEMO_DISHES.filter((d) => d.unavailable).map((d) => d.key)).toEqual(['albondigas']);
    expect(DEMO_DISHES.filter((d) => d.photo)).toHaveLength(10);
  });

  it('menú del día de martes a viernes a mediodía, 14,50 €, con primeros, segundos y postre escritos a mano', () => {
    expect(DEMO_DAILY_MENU.weekdays).toEqual([2, 3, 4, 5]);
    expect(DEMO_DAILY_MENU.priceCents).toBe(1450);
    expect([DEMO_DAILY_MENU.startMinute, DEMO_DAILY_MENU.endMinute]).toEqual([780, 960]);
    expect(filled(DEMO_DAILY_MENU.includes, 300)).toBe(true);
    expect(DEMO_DAILY_MENU.sections.map((s) => s.items.length)).toEqual([3, 3, 2]);
    const allergens = new Set<string>(ALLERGENS);
    expect(DEMO_DAILY_MENU.sections.flatMap((s) => s.items).every((i) => filled(i.names, 120) && i.allergens.every((a) => allergens.has(a)))).toBe(true);
  });

  it('galería de 5 fotos y listas de 30 nombres y 30 apellidos sin repetir', () => {
    expect(DEMO_GALLERY).toHaveLength(5);
    expect(new Set(FIRST_NAMES).size).toBe(30);
    expect(new Set(LAST_NAMES).size).toBe(30);
  });
});
```

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/demo`
Expected: FAIL (`Cannot find module './rng'` y `'./content'`).

- [ ] **Step 3: Escribe `rng.ts`**

```ts
import { createHash } from 'node:crypto';

/** Generador pseudoaleatorio con semilla: la misma semilla da siempre la misma serie. */
export type Rng = {
  /** Número en [0, 1). */
  next(): number;
  /** Entero entre min y max, los dos incluidos. */
  int(min: number, max: number): number;
  /** true con probabilidad p. */
  chance(p: number): boolean;
  /** Un elemento al azar (la lista no puede estar vacía). */
  pick<T>(items: readonly T[]): T;
  /** Un valor según su peso: [['a', 1], ['b', 3]] elige «b» tres veces más que «a». Peso 0 = nunca. */
  weighted<T>(entries: readonly (readonly [T, number])[]): T;
};

/** mulberry32: pequeño, rápido y suficiente para datos de demostración (no para nada de seguridad). */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new Error('pick: lista vacía');
      return items[Math.floor(next() * items.length)];
    },
    weighted<T>(entries: readonly (readonly [T, number])[]): T {
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      let r = next() * total;
      for (const [value, weight] of entries) {
        if (weight <= 0) continue;
        r -= weight;
        if (r < 0) return value;
      }
      return entries.filter(([, w]) => w > 0).at(-1)![0];
    },
  };
}

/** Semilla de una fecha: '2026-12-14' → 20261214. */
export function seedFor(date: string): number {
  return Number(date.replaceAll('-', ''));
}

/** Ids estables con forma de UUID v4: sha256(`${base}:${n}`) para n = 0, 1, 2… Mismo base, misma serie. */
export function idFactory(base: string): () => string {
  let n = 0;
  return () => {
    const h = createHash('sha256').update(`${base}:${n++}`).digest('hex');
    const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  };
}
```

- [ ] **Step 4: Escribe `content.ts`**

```ts
import type { Allergen, DishTag } from '@/lib/menu/codes';

/** Contenido fijo del restaurante de demostración «Casa Candela». Puro: lo usan el generador, las pruebas y los scripts. */

export const DEMO_SLUG = 'demo';
export const DEMO_TIMEZONE = 'Europe/Madrid';
export const DEMO_LOCALES = ['es', 'en', 'fr'] as const;
export type DemoText = { es: string; en: string; fr: string };

const t = (es: string, en: string, fr: string): DemoText => ({ es, en, fr });

export const DEMO_RESTAURANT = {
  name: 'Casa Candela',
  cuisine: 'Cocina española',
  priceRange: 2,
  addressLine: 'Calle de la Candela, 12',
  postalCode: '28012',
  city: 'Madrid',
  phone: '910000000',
  contactEmail: 'hola@casa-candela.invalid',
  accentColor: '#B4442B',
  legalName: 'Casa Candela (restaurante de demostración)',
  taxId: 'B00000000',
} as const;

export const DEMO_DESCRIPTIONS = t(
  'Casa de comidas de toda la vida en el centro de Madrid: tapas para compartir, raciones, guisos de cuchara y menú del día de martes a viernes. Cocina de mercado, sin prisas y con buena mesa.',
  'A classic Spanish eating house in central Madrid: tapas to share, sharing plates, slow-cooked stews and a set lunch menu from Tuesday to Friday. Market cooking, no rush, good company.',
  'Une maison de cuisine espagnole traditionnelle au cœur de Madrid : tapas à partager, assiettes, plats mijotés et menu du jour du mardi au vendredi. Cuisine du marché, sans se presser.',
);

/** Martes (2) a domingo (7); el lunes cierra. */
export const DEMO_OPEN_WEEKDAYS = [2, 3, 4, 5, 6, 7] as const;
/** Minutos desde medianoche; la cena pasa de medianoche (hasta las 00:30). */
export const DEMO_SERVICES = [
  { name: 'Comida', startMinute: 780, endMinute: 960 },
  { name: 'Cena', startMinute: 1230, endMinute: 1470 },
] as const;

export const DEMO_BOOKING_SETTINGS = {
  default_duration_min: 90,
  duration_rules: [
    { min_party: 1, max_party: 2, duration_min: 75 },
    { min_party: 5, max_party: 50, duration_min: 120 },
  ],
  min_advance_min: 60,
  max_advance_days: 60,
  max_online_party: 8,
  cancel_limit_hours: 2,
  auto_confirm: true,
  online_enabled: true,
  // Sin avisos al restaurante: su email es inventado (.invalid). Las reservas de visitantes reales sí avisan al comensal.
  notify_restaurant: false,
  notification_email: null,
} as const;

export const DEMO_ZONES = [
  { key: 'sala', name: 'Sala' },
  { key: 'terraza', name: 'Terraza' },
] as const;

export type DemoTable = { zone: 'sala' | 'terraza'; name: string; min: number; max: number; onlineBookable: boolean };
export const DEMO_TABLES: readonly DemoTable[] = [
  ...[1, 2, 3, 4].map((n) => ({ zone: 'sala' as const, name: `S${n}`, min: 1, max: 2, onlineBookable: true })),
  ...[5, 6, 7, 8].map((n) => ({ zone: 'sala' as const, name: `S${n}`, min: 2, max: 4, onlineBookable: true })),
  { zone: 'sala', name: 'S9', min: 4, max: 6, onlineBookable: true },
  { zone: 'sala', name: 'S10', min: 4, max: 6, onlineBookable: false },
  { zone: 'terraza', name: 'T1', min: 1, max: 2, onlineBookable: true },
  { zone: 'terraza', name: 'T2', min: 1, max: 2, onlineBookable: true },
  { zone: 'terraza', name: 'T3', min: 2, max: 4, onlineBookable: true },
  { zone: 'terraza', name: 'T4', min: 4, max: 6, onlineBookable: false },
];

export const DEMO_CARTA_NAMES = t('Carta', 'Menu', 'La carte');

export type DemoSectionKey = 'tapas' | 'raciones' | 'principales' | 'postres';
export const DEMO_SECTIONS: readonly { key: DemoSectionKey; names: DemoText }[] = [
  { key: 'tapas', names: t('Tapas', 'Tapas', 'Tapas') },
  { key: 'raciones', names: t('Raciones', 'Sharing plates', 'Assiettes à partager') },
  { key: 'principales', names: t('Principales', 'Mains', 'Plats') },
  { key: 'postres', names: t('Postres', 'Desserts', 'Desserts') },
];

export type DemoPrice = { kind: 'fixed' | 'market'; cents: number | null; labels?: DemoText };
export type DemoDish = {
  /** Clave estable; también el nombre de su foto (plato-<key>.webp). */
  key: string;
  section: DemoSectionKey;
  names: DemoText;
  descriptions: DemoText;
  allergens: Allergen[];
  tags: DishTag[];
  prices: DemoPrice[];
  photo?: boolean;
  unavailable?: boolean;
};

const TAPA = t('Tapa', 'Tapa', 'Tapa');
const RACION = t('Ración', 'Full plate', 'Portion');
const MEDIA = t('Media ración', 'Half plate', 'Demi-portion');
const one = (cents: number, labels?: DemoText): DemoPrice => ({ kind: 'fixed', cents, labels });

export const DEMO_DISHES: readonly DemoDish[] = [
  // Tapas (7)
  {
    key: 'croquetas', section: 'tapas', photo: true,
    names: t('Croquetas de jamón', 'Ham croquettes', 'Croquettes au jambon'),
    descriptions: t('Cremosas por dentro y crujientes por fuera, como las de casa.', 'Creamy inside, crispy outside, just like homemade.', 'Crémeuses à l’intérieur, croustillantes à l’extérieur, comme à la maison.'),
    allergens: ['gluten', 'milk', 'eggs'], tags: ['recommended'],
    prices: [one(650, t('Tapa (4 uds.)', 'Tapa (4 pcs)', 'Tapa (4 pièces)')), one(1100, t('Ración (8 uds.)', 'Plate (8 pcs)', 'Portion (8 pièces)'))],
  },
  {
    key: 'bravas', section: 'tapas', photo: true,
    names: t('Patatas bravas', 'Patatas bravas', 'Patatas bravas'),
    descriptions: t('Con nuestra salsa brava, que pica lo justo, y alioli.', 'With our house spicy sauce and aioli.', 'Avec notre sauce brava légèrement piquante et de l’aïoli.'),
    allergens: ['eggs'], tags: ['vegetarian', 'spicy'],
    prices: [one(450, TAPA), one(750, RACION)],
  },
  {
    key: 'tortilla', section: 'tapas', photo: true,
    names: t('Tortilla de patatas', 'Spanish potato omelette', 'Tortilla aux pommes de terre'),
    descriptions: t('Jugosa, con cebolla pochada.', 'Juicy, with slow-cooked onion.', 'Moelleuse, aux oignons fondants.'),
    allergens: ['eggs'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(350, t('Pincho', 'Slice', 'Part')), one(1400, t('Entera', 'Whole', 'Entière'))],
  },
  {
    key: 'padron', section: 'tapas', photo: true,
    names: t('Pimientos de Padrón', 'Padrón peppers', 'Piments de Padrón'),
    descriptions: t('Unos pican y otros no.', 'Some are hot, some are not.', 'Certains piquent, d’autres non.'),
    allergens: [], tags: ['vegan', 'gluten_free'],
    prices: [one(700)],
  },
  {
    key: 'boquerones', section: 'tapas',
    names: t('Boquerones en vinagre', 'Anchovies in vinegar', 'Anchois au vinaigre'),
    descriptions: t('Con ajo y perejil.', 'With garlic and parsley.', 'À l’ail et au persil.'),
    allergens: ['fish', 'sulphites'], tags: ['gluten_free'],
    prices: [one(400, TAPA), one(850, RACION)],
  },
  {
    key: 'berenjenas', section: 'tapas',
    names: t('Berenjenas con miel de caña', 'Fried aubergine with cane honey', 'Aubergines frites au miel de canne'),
    descriptions: t('Fritas, con miel de caña y sésamo tostado.', 'Fried, with cane honey and toasted sesame.', 'Frites, au miel de canne et au sésame grillé.'),
    allergens: ['gluten', 'sesame'], tags: ['vegetarian'],
    prices: [one(850)],
  },
  {
    key: 'altramuces', section: 'tapas',
    names: t('Altramuces aliñados', 'Marinated lupin beans', 'Lupins marinés'),
    descriptions: t('El aperitivo de siempre, con comino y pimentón.', 'The classic bar snack, with cumin and paprika.', 'L’apéritif de toujours, au cumin et au paprika.'),
    allergens: ['lupin'], tags: ['vegan', 'gluten_free'],
    prices: [one(300)],
  },
  // Raciones (6)
  {
    key: 'pulpo', section: 'raciones', photo: true,
    names: t('Pulpo a la gallega', 'Galician-style octopus', 'Poulpe à la galicienne'),
    descriptions: t('Con cachelos, aceite de oliva y pimentón de la Vera.', 'With boiled potatoes, olive oil and smoked paprika.', 'Avec pommes de terre, huile d’olive et paprika fumé.'),
    allergens: ['molluscs'], tags: ['gluten_free', 'recommended'],
    prices: [one(1050, MEDIA), one(1850, RACION)],
  },
  {
    key: 'calamares', section: 'raciones',
    names: t('Calamares a la andaluza', 'Andalusian-style fried squid', 'Calamars frits à l’andalouse'),
    descriptions: t('Enharinados y fritos al momento, con limón.', 'Dusted in flour and fried to order, with lemon.', 'Farinés et frits minute, avec du citron.'),
    allergens: ['molluscs', 'gluten'], tags: [],
    prices: [one(1250)],
  },
  {
    key: 'jamon', section: 'raciones', photo: true,
    names: t('Jamón ibérico de bellota', 'Acorn-fed Iberian ham', 'Jambon ibérique de bellota'),
    descriptions: t('Cortado a cuchillo.', 'Hand-carved.', 'Tranché au couteau.'),
    allergens: [], tags: ['gluten_free'],
    prices: [one(1200, MEDIA), one(2200, RACION)],
  },
  {
    key: 'ensaladilla', section: 'raciones',
    names: t('Ensaladilla rusa', 'Russian salad', 'Salade russe'),
    descriptions: t('Con ventresca de atún y mayonesa casera.', 'With tuna belly and homemade mayonnaise.', 'Au ventrèche de thon et à la mayonnaise maison.'),
    allergens: ['eggs', 'fish'], tags: ['gluten_free'],
    prices: [one(400, TAPA), one(900, RACION)],
  },
  {
    key: 'gambas', section: 'raciones', photo: true,
    names: t('Gambas al ajillo', 'Garlic prawns', 'Crevettes à l’ail'),
    descriptions: t('En cazuela de barro, con guindilla.', 'Sizzling in a clay pot, with chilli.', 'En cassolette, au piment.'),
    allergens: ['crustaceans'], tags: ['gluten_free', 'spicy'],
    prices: [one(1350)],
  },
  {
    key: 'tataki', section: 'raciones',
    names: t('Tataki de atún rojo', 'Bluefin tuna tataki', 'Tataki de thon rouge'),
    descriptions: t('Marcado a la plancha, con salsa de soja y sésamo.', 'Seared, with soy sauce and sesame.', 'Snacké, à la sauce soja et au sésame.'),
    allergens: ['fish', 'soy', 'sesame', 'gluten'], tags: ['new'],
    prices: [one(1650)],
  },
  // Principales (7)
  {
    key: 'rabo', section: 'principales', photo: true,
    names: t('Rabo de toro', 'Oxtail stew', 'Queue de taureau mijotée'),
    descriptions: t('Guisado a fuego lento con vino tinto.', 'Slow-braised in red wine.', 'Mijotée longuement au vin rouge.'),
    allergens: ['celery', 'sulphites'], tags: ['recommended'],
    prices: [one(1950)],
  },
  {
    key: 'merluza', section: 'principales',
    names: t('Merluza a la vasca', 'Basque-style hake', 'Merlu à la basque'),
    descriptions: t('En salsa verde con almejas.', 'In green sauce with clams.', 'En sauce verte aux palourdes.'),
    allergens: ['fish', 'molluscs', 'gluten'], tags: [],
    prices: [one(1800)],
  },
  {
    key: 'secreto', section: 'principales',
    names: t('Secreto ibérico', 'Iberian pork «secreto»', 'Secreto ibérique'),
    descriptions: t('A la brasa, con patatas y salsa de mostaza antigua.', 'Chargrilled, with potatoes and wholegrain mustard sauce.', 'Grillé, avec pommes de terre et sauce à la moutarde à l’ancienne.'),
    allergens: ['mustard', 'milk'], tags: ['gluten_free'],
    prices: [one(1750)],
  },
  {
    key: 'arroz-negro', section: 'principales',
    names: t('Arroz negro', 'Black rice', 'Riz noir'),
    descriptions: t('Con sepia y alioli. Mínimo dos personas.', 'With cuttlefish and aioli. Minimum two people.', 'À la seiche et à l’aïoli. Deux personnes minimum.'),
    allergens: ['molluscs', 'crustaceans', 'fish', 'eggs'], tags: ['gluten_free'],
    prices: [one(1600, t('Por persona', 'Per person', 'Par personne'))],
  },
  {
    key: 'lubina', section: 'principales',
    names: t('Lubina a la espalda', 'Butterflied sea bass', 'Bar ouvert grillé'),
    descriptions: t('A la plancha, con refrito de ajos.', 'Grilled, with garlic and olive oil.', 'Grillé, à l’ail et à l’huile d’olive.'),
    allergens: ['fish'], tags: ['gluten_free'],
    prices: [{ kind: 'market', cents: null }],
  },
  {
    key: 'pisto', section: 'principales',
    names: t('Pisto con huevo', 'Spanish ratatouille with egg', 'Pisto à l’œuf'),
    descriptions: t('Pisto de la huerta con huevo frito.', 'Garden vegetable pisto with a fried egg.', 'Légumes du potager mijotés et œuf au plat.'),
    allergens: ['eggs'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(1250)],
  },
  {
    key: 'albondigas', section: 'principales', unavailable: true,
    names: t('Albóndigas en salsa', 'Meatballs in sauce', 'Boulettes en sauce'),
    descriptions: t('De ternera y cerdo, con patatas fritas.', 'Beef and pork, with chips.', 'Bœuf et porc, avec des frites.'),
    allergens: ['gluten', 'eggs', 'milk', 'celery'], tags: ['new'],
    prices: [one(1300)],
  },
  // Postres (6)
  {
    key: 'torrija', section: 'postres', photo: true,
    names: t('Torrija', 'Spanish-style French toast', 'Torrija (pain perdu espagnol)'),
    descriptions: t('Caramelizada, con helado de vainilla.', 'Caramelised, with vanilla ice cream.', 'Caramélisée, avec une glace à la vanille.'),
    allergens: ['gluten', 'milk', 'eggs'], tags: ['recommended'],
    prices: [one(600)],
  },
  {
    key: 'flan', section: 'postres',
    names: t('Flan de huevo', 'Egg custard', 'Flan aux œufs'),
    descriptions: t('Con nata montada.', 'With whipped cream.', 'Avec de la crème fouettée.'),
    allergens: ['eggs', 'milk'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(500)],
  },
  {
    key: 'tarta-queso', section: 'postres', photo: true,
    names: t('Tarta de queso', 'Baked cheesecake', 'Gâteau au fromage'),
    descriptions: t('Al horno, cremosa por dentro.', 'Baked, creamy in the middle.', 'Cuit au four, crémeux à cœur.'),
    allergens: ['milk', 'eggs', 'gluten'], tags: ['vegetarian'],
    prices: [one(650)],
  },
  {
    key: 'arroz-con-leche', section: 'postres',
    names: t('Arroz con leche', 'Rice pudding', 'Riz au lait'),
    descriptions: t('Con canela y piel de limón.', 'With cinnamon and lemon zest.', 'À la cannelle et au zeste de citron.'),
    allergens: ['milk'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(500)],
  },
  {
    key: 'tarta-santiago', section: 'postres',
    names: t('Tarta de Santiago', 'Santiago almond cake', 'Gâteau de Saint-Jacques'),
    descriptions: t('De almendra, sin harina.', 'Almond cake, flourless.', 'Aux amandes, sans farine.'),
    allergens: ['nuts', 'eggs'], tags: ['vegetarian', 'gluten_free'],
    prices: [one(550)],
  },
  {
    key: 'helado-turron', section: 'postres',
    names: t('Helado de turrón', 'Turrón ice cream', 'Glace au touron'),
    descriptions: t('Con crujiente de cacahuete.', 'With peanut crunch.', 'Avec un croquant de cacahuète.'),
    allergens: ['milk', 'nuts', 'peanuts'], tags: ['vegetarian'],
    prices: [one(550)],
  },
];

export type DemoInlineItem = { names: DemoText; allergens: Allergen[] };
export const DEMO_DAILY_MENU = {
  names: t('Menú del día', 'Set lunch menu', 'Menu du jour'),
  includes: t('Primero, segundo, postre, pan y bebida (o café).', 'Starter, main, dessert, bread and a drink (or coffee).', 'Entrée, plat, dessert, pain et boisson (ou café).'),
  priceCents: 1450,
  // De martes a viernes: el lunes la casa cierra.
  weekdays: [2, 3, 4, 5],
  startMinute: 780,
  endMinute: 960,
  sections: [
    {
      names: t('Primeros', 'Starters', 'Entrées'),
      items: [
        { names: t('Salmorejo cordobés', 'Cold tomato cream (salmorejo)', 'Salmorejo (crème froide de tomate)'), allergens: ['gluten', 'eggs'] },
        { names: t('Lentejas estofadas', 'Lentil stew', 'Lentilles mijotées'), allergens: ['celery'] },
        { names: t('Ensalada mixta', 'Mixed salad', 'Salade composée'), allergens: ['eggs', 'fish'] },
      ],
    },
    {
      names: t('Segundos', 'Mains', 'Plats'),
      items: [
        { names: t('Pollo al ajillo', 'Garlic chicken', 'Poulet à l’ail'), allergens: [] },
        { names: t('Bacalao con tomate', 'Cod in tomato sauce', 'Morue à la tomate'), allergens: ['fish', 'gluten'] },
        { names: t('Carrillera al vino tinto', 'Pork cheek in red wine', 'Joue de porc au vin rouge'), allergens: ['celery', 'sulphites'] },
      ],
    },
    {
      names: t('Postre', 'Dessert', 'Dessert'),
      items: [
        { names: t('Fruta del tiempo', 'Seasonal fruit', 'Fruit de saison'), allergens: [] },
        { names: t('Flan de huevo', 'Egg custard', 'Flan aux œufs'), allergens: ['eggs', 'milk'] },
      ],
    },
  ] as { names: DemoText; items: DemoInlineItem[] }[],
} as const;

/** Galería de la mini-web: archivos de src/lib/demo/assets/ (sala-1.webp …). */
export const DEMO_GALLERY = ['sala-1', 'sala-2', 'sala-3', 'sala-4', 'sala-5'] as const;

export const FIRST_NAMES = [
  'Lucía', 'Hugo', 'Martina', 'Mateo', 'Sofía', 'Leo', 'Julia', 'Daniel', 'Paula', 'Álvaro',
  'Carmen', 'Pablo', 'Elena', 'Manuel', 'Valeria', 'Javier', 'Alba', 'Diego', 'Noa', 'Adrián',
  'Irene', 'Sergio', 'Claudia', 'Marcos', 'Laura', 'Raúl', 'Marta', 'Iván', 'Sara', 'Andrés',
] as const;

export const LAST_NAMES = [
  'García', 'Fernández', 'González', 'Rodríguez', 'López', 'Martínez', 'Sánchez', 'Pérez', 'Gómez', 'Martín',
  'Jiménez', 'Ruiz', 'Hernández', 'Díaz', 'Moreno', 'Muñoz', 'Álvarez', 'Romero', 'Alonso', 'Gutiérrez',
  'Navarro', 'Torres', 'Domínguez', 'Vázquez', 'Ramos', 'Gil', 'Ramírez', 'Serrano', 'Blanco', 'Molina',
] as const;

export const RESERVATION_NOTES = [
  'Celebramos un cumpleaños.',
  'Venimos con carrito de bebé.',
  'Una persona es celíaca.',
  'Si puede ser, mesa tranquila.',
  'Llegaremos unos minutos tarde.',
] as const;

/** Notas de la ficha de algunos clientes, por su número. */
export const CUSTOMER_NOTES: Readonly<Record<number, string>> = {
  0: 'Le gusta la mesa de la ventana.',
  5: 'Alergia al marisco.',
  12: 'Siempre pide el rabo de toro.',
  59: 'Avisar al confirmar: suele llegar tarde.',
};
```

(Si `prettier`/el linter del proyecto quiere otro formato para los objetos de los platos, deja que lo reformatee: `pnpm lint --fix`.)

- [ ] **Step 5: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/demo && pnpm typecheck`
Expected: PASS (14 pruebas nuevas: 5 de `rng` y 9 de `content`); typecheck sin errores.

- [ ] **Step 6: Commit**

```bash
git add src/lib/demo/rng.ts src/lib/demo/rng.test.ts src/lib/demo/content.ts src/lib/demo/content.test.ts
git commit -m "Demo: generador con semilla y contenido fijo de Casa Candela"
```

---
### Task 3: Generador de la demo (fecha + id → datos para la BD y lista de fotos)

**Files:**
- Create: `src/lib/demo/generate.ts`, `src/lib/demo/generate.test.ts`

**Interfaces:**
- Consumes: Tarea 2 (`createRng`, `seedFor`, `idFactory`, todo `content.ts`); `@/lib/reservations/time` (`addDays`, `weekdayOf`, `zonedTimeToUtc`, `localParts`); `@/lib/legal/dpa` (`DPA_VERSION`).
- Produces:
  - `generateDemo({ today, restaurantId }: { today: string; restaurantId: string }): DemoBundle` con `DemoBundle = { data: DemoData; photos: DemoPhoto[] }`, `DemoPhoto = { file: string; path: string }` (archivo de `src/lib/demo/assets/` → ruta en el bucket).
  - `DemoData`: el JSON que recibe `reset_demo_restaurant` (Tarea 4): `restaurant`, `translations`, `photos`, `services`, `booking_settings`, `zones`, `tables`, `menus`, `sections`, `dishes`, `dish_prices`, `menu_items`, `customers`, `reservations`, `reservation_tables`, `menu_views`, con los nombres de columna de la BD.
  - `demoAssetFiles(): string[]` — los 17 archivos que tiene que haber en `src/lib/demo/assets/` (`logo.webp`, `portada.webp`, `sala-1.webp` … `sala-5.webp`, `plato-<clave>.webp` de los 10 platos con foto).
  - Constantes `PAST_DAYS = 56`, `FUTURE_DAYS = 14`.

Lee antes: `src/lib/reservations/time.ts` (qué hace `zonedTimeToUtc` con los cambios de hora) y las decisiones 6, 7, 9, 10 y 11 de este plan.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/demo/generate.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DPA_VERSION } from '@/lib/legal/dpa';
import { addDays, localParts, weekdayOf } from '@/lib/reservations/time';
import { DEMO_TIMEZONE } from './content';
import { demoAssetFiles, generateDemo } from './generate';

// Martes 10/11/2026: las 8 semanas anteriores incluyen el cambio de hora del 25/10/2026.
const TODAY = '2026-11-10';
const ID = '3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bundle = generateDemo({ today: TODAY, restaurantId: ID });
const { data } = bundle;
const local = (iso: string) => localParts(Date.parse(iso), DEMO_TIMEZONE);
const PAST_STATUSES = ['completed', 'no_show', 'cancelled_customer', 'cancelled_restaurant', 'rejected'];
const FUTURE_STATUSES = ['confirmed', 'pending', 'cancelled_customer'];
const WITHOUT_TABLE = ['cancelled_customer', 'cancelled_restaurant', 'rejected'];

describe('generador de la demo', () => {
  it('es determinista: misma fecha e id, mismos datos; otra fecha, otras reservas', () => {
    expect(generateDemo({ today: TODAY, restaurantId: ID })).toEqual(bundle);
    expect(generateDemo({ today: '2026-11-11', restaurantId: ID }).data.reservations).not.toEqual(data.reservations);
  });

  it('ids únicos con forma de UUID; el del restaurante es el que se pasa', () => {
    const ids = [
      data.restaurant.id,
      ...[data.photos, data.services, data.zones, data.tables, data.menus, data.sections, data.dishes, data.dish_prices, data.menu_items, data.customers, data.reservations]
        .flat()
        .map((x) => x.id),
    ];
    expect(data.restaurant.id).toBe(ID);
    expect(ids.every((id) => UUID.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ficha: slug demo, Madrid, castellano, inglés y francés, contrato vigente y descripciones', () => {
    expect(data.restaurant).toMatchObject({
      slug: 'demo',
      timezone: 'Europe/Madrid',
      default_locale: 'es',
      enabled_locales: ['es', 'en', 'fr'],
      dpa_version: DPA_VERSION,
      logo_path: `${ID}/logo-casa-candela.webp`,
      cover_path: `${ID}/cover-casa-candela.webp`,
    });
    expect(data.translations.map((t) => t.locale)).toEqual(['es', 'en', 'fr']);
    expect(data.booking_settings.notify_restaurant).toBe(false);
  });

  it('fotos: todas en la carpeta del restaurante, con el formato de la BD, y sus archivos son los de la lista', () => {
    const paths = bundle.photos.map((p) => p.path);
    expect(paths).toHaveLength(17);
    expect(paths.every((p) => new RegExp(`^${ID}/((logo|cover)-[a-z0-9-]+|gallery/[a-z0-9-]+|dishes/[a-z0-9-]+)\\.webp$`).test(p))).toBe(true);
    expect(bundle.photos.map((p) => p.file).sort()).toEqual(demoAssetFiles().sort());
    expect(data.photos.map((p) => p.path)).toEqual(paths.filter((p) => p.includes('/gallery/')));
    const dishPhotos = data.dishes.flatMap((d) => (d.photo_path ? [d.photo_path] : []));
    expect(dishPhotos).toHaveLength(10);
    expect(dishPhotos.every((p) => paths.includes(p))).toBe(true);
  });

  it('horario y mesas: comida y cena de martes a domingo; 14 mesas en Sala y Terraza', () => {
    expect(data.services).toHaveLength(12);
    expect(new Set(data.services.map((s) => s.weekday))).toEqual(new Set([2, 3, 4, 5, 6, 7]));
    expect(data.zones.map((z) => z.name)).toEqual(['Sala', 'Terraza']);
    expect(data.tables).toHaveLength(14);
    expect(data.tables.every((t) => data.zones.some((z) => z.id === t.zone_id))).toBe(true);
  });

  it('carta con 26 platos y menú del día con 8 platos escritos a mano', () => {
    const [carta, daily] = data.menus;
    expect([carta.kind, daily.kind]).toEqual(['carta', 'daily']);
    expect(data.menu_items.filter((i) => i.menu_id === carta.id && i.dish_id !== null)).toHaveLength(26);
    expect(data.menu_items.filter((i) => i.menu_id === daily.id && i.inline_names !== null)).toHaveLength(8);
    expect(data.menu_items.every((i) => data.sections.some((s) => s.id === i.section_id && s.menu_id === i.menu_id))).toBe(true);
    expect(data.dish_prices.every((p) => data.dishes.some((d) => d.id === p.dish_id))).toBe(true);
  });

  it('reservas solo en servicios abiertos, cada 15 minutos, entre 8 semanas antes y 2 después', () => {
    const first = addDays(TODAY, -56);
    const last = addDays(TODAY, 13);
    for (const r of data.reservations) {
      const { date, minute } = local(r.starts_at);
      expect(weekdayOf(date), r.starts_at).not.toBe(1);
      expect((minute >= 780 && minute <= 900) || (minute >= 1230 && minute <= 1380), r.starts_at).toBe(true);
      expect(minute % 15).toBe(0);
      expect(date >= first && date <= last, r.starts_at).toBe(true);
      expect([75, 90, 120]).toContain((Date.parse(r.ends_at) - Date.parse(r.starts_at)) / 60_000);
    }
    expect(data.reservations.length).toBeGreaterThan(500);
    expect(data.reservations.length).toBeLessThan(1200);
  });

  it('nunca dos reservas a la vez en la misma mesa; las canceladas y rechazadas, sin mesa; la mesa cabe', () => {
    const byId = new Map(data.reservations.map((r) => [r.id, r]));
    const tables = new Map(data.tables.map((t) => [t.id, t]));
    const perTable = new Map<string, [number, number][]>();
    for (const rt of data.reservation_tables) {
      const r = byId.get(rt.reservation_id)!;
      const t = tables.get(rt.table_id)!;
      expect(WITHOUT_TABLE).not.toContain(r.status);
      expect(r.party_size >= t.min_capacity && r.party_size <= t.max_capacity).toBe(true);
      if (r.source === 'online') expect(t.online_bookable).toBe(true);
      perTable.set(t.id, [...(perTable.get(t.id) ?? []), [Date.parse(r.starts_at), Date.parse(r.ends_at)]]);
    }
    for (const spans of perTable.values()) {
      spans.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < spans.length; i++) expect(spans[i][0]).toBeGreaterThanOrEqual(spans[i - 1][1]);
    }
    const withTable = new Set(data.reservation_tables.map((rt) => rt.reservation_id));
    expect(data.reservations.filter((r) => !WITHOUT_TABLE.includes(r.status)).every((r) => withTable.has(r.id))).toBe(true);
  });

  it('el pasado está terminado y el futuro por venir; salen todos los estados y los tres orígenes', () => {
    for (const r of data.reservations) {
      const past = local(r.starts_at).date < TODAY;
      expect(past ? PAST_STATUSES : FUTURE_STATUSES, `${r.starts_at} ${r.status}`).toContain(r.status);
      if (r.source === 'walk_in') expect([past, r.customer_id, r.status]).toEqual([true, null, 'completed']);
      if (r.status === 'pending' || r.status === 'rejected') expect(r.source).toBe('online');
    }
    expect(new Set(data.reservations.map((r) => r.status))).toEqual(new Set([...PAST_STATUSES, 'confirmed', 'pending']));
    expect(new Set(data.reservations.map((r) => r.source))).toEqual(new Set(['online', 'phone', 'walk_in']));
  });

  it('60 clientes sin emails entregables, con teléfonos y emails únicos y alguno con consentimiento', () => {
    const { customers } = data;
    expect(customers).toHaveLength(60);
    const emails = customers.flatMap((c) => (c.email ? [c.email] : []));
    const phones = customers.flatMap((c) => (c.phone ? [c.phone] : []));
    expect(emails.every((e) => e.endsWith('@casa-candela.invalid') && e === e.toLowerCase())).toBe(true);
    expect(new Set(emails).size).toBe(emails.length);
    expect(phones.every((p) => /^\+[1-9][0-9]{6,14}$/.test(p))).toBe(true);
    expect(new Set(phones).size).toBe(phones.length);
    expect(customers.every((c) => c.email !== null || c.phone !== null)).toBe(true);
    expect(customers.filter((c) => c.tags.includes('vip'))).toHaveLength(4);
    expect(customers.some((c) => c.marketing_opt_in && c.marketing_opt_in_at === c.created_at)).toBe(true);
  });

  it('cada reserva que no es walk-in tiene un cliente de la lista, dado de alta en su primera reserva', () => {
    const customers = new Map(data.customers.map((c) => [c.id, c]));
    for (const r of data.reservations.filter((x) => x.source !== 'walk_in')) {
      const c = customers.get(r.customer_id!);
      expect(c, r.id).toBeDefined();
      expect(Date.parse(c!.created_at)).toBeLessThanOrEqual(Date.parse(r.created_at));
    }
  });

  it('nada se crea después de las 09:00 de hoy ni después de empezar; online, con la privacidad aceptada', () => {
    const now = Date.parse('2026-11-10T08:00:00Z'); // 09:00 en Madrid
    for (const r of data.reservations) {
      expect(Date.parse(r.created_at)).toBeLessThanOrEqual(Math.min(now, Date.parse(r.starts_at)));
      if (r.status_changed_at) expect(Date.parse(r.status_changed_at)).toBeGreaterThanOrEqual(Date.parse(r.created_at));
      expect(r.privacy_accepted_at).toBe(r.source === 'online' ? r.created_at : null);
    }
  });

  it('visitas a la carta: las 56 jornadas anteriores (no hoy) y el menú del día solo de martes a viernes', () => {
    const [carta, daily] = data.menus;
    const cartaDays = data.menu_views.filter((v) => v.menu_id === carta.id).map((v) => v.day);
    expect(cartaDays).toHaveLength(56);
    expect(cartaDays[0]).toBe(addDays(TODAY, -56));
    expect(cartaDays.at(-1)).toBe(addDays(TODAY, -1));
    expect(data.menu_views.filter((v) => v.menu_id === daily.id).every((v) => [2, 3, 4, 5].includes(weekdayOf(v.day)))).toBe(true);
    expect(data.menu_views.every((v) => v.views > 0)).toBe(true);
  });
});
```

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/demo/generate.test.ts`
Expected: FAIL (`Cannot find module './generate'`).

- [ ] **Step 3: Escribe `generate.ts`**

```ts
import { DPA_VERSION } from '@/lib/legal/dpa';
import { addDays, weekdayOf, zonedTimeToUtc } from '@/lib/reservations/time';
import {
  CUSTOMER_NOTES,
  DEMO_BOOKING_SETTINGS,
  DEMO_CARTA_NAMES,
  DEMO_DAILY_MENU,
  DEMO_DESCRIPTIONS,
  DEMO_DISHES,
  DEMO_GALLERY,
  DEMO_LOCALES,
  DEMO_OPEN_WEEKDAYS,
  DEMO_RESTAURANT,
  DEMO_SECTIONS,
  DEMO_SERVICES,
  DEMO_SLUG,
  DEMO_TABLES,
  DEMO_TIMEZONE,
  DEMO_ZONES,
  FIRST_NAMES,
  LAST_NAMES,
  RESERVATION_NOTES,
  type DemoText,
} from './content';
import { createRng, idFactory, seedFor, type Rng } from './rng';

/**
 * Datos del restaurante de demostración para un día: el JSON que recibe public.reset_demo_restaurant (con los
 * nombres de columna de la BD) y las fotos que hay que subir antes. Puro y determinista: misma fecha y mismo id,
 * mismos datos.
 */

export const PAST_DAYS = 56;
export const FUTURE_DAYS = 14;
const MINUTE = 60_000;

type Status = 'pending' | 'confirmed' | 'completed' | 'cancelled_customer' | 'cancelled_restaurant' | 'rejected' | 'no_show';
type Source = 'online' | 'phone' | 'walk_in';
type I18n = DemoText | Record<string, never>;

export type DemoPhoto = { file: string; path: string };

export type DemoData = {
  restaurant: {
    id: string; slug: string; name: string; timezone: string; default_locale: string; enabled_locales: string[];
    cuisine: string; price_range: number; address_line: string; postal_code: string; city: string; phone: string;
    contact_email: string; website: null; instagram: null; facebook: null; tiktok: null; accent_color: string;
    logo_path: string; cover_path: string; legal_name: string; tax_id: string; menu_unavailable_mode: 'strike';
    dpa_version: string;
  };
  translations: { locale: string; description: string }[];
  photos: { id: string; path: string; position: number }[];
  services: { id: string; name: string; weekday: number; start_minute: number; end_minute: number; last_booking_minute: null; slot_interval_min: 15 }[];
  booking_settings: typeof DEMO_BOOKING_SETTINGS;
  zones: { id: string; name: string; position: number }[];
  tables: { id: string; zone_id: string; name: string; min_capacity: number; max_capacity: number; online_bookable: boolean; active: true; position: number }[];
  menus: {
    id: string; kind: 'carta' | 'daily'; names: DemoText; position: number; active: true; price_cents: number | null;
    includes: I18n; weekdays: number[] | null; start_minute: number | null; end_minute: number | null; date_from: null; date_to: null;
  }[];
  sections: { id: string; menu_id: string; names: DemoText; position: number }[];
  dishes: { id: string; names: DemoText; descriptions: DemoText; photo_path: string | null; allergens: string[]; tags: string[]; unavailable: boolean }[];
  dish_prices: { id: string; dish_id: string; kind: 'fixed' | 'market'; price_cents: number | null; labels: I18n; position: number }[];
  menu_items: { id: string; section_id: string; menu_id: string; dish_id: string | null; inline_names: DemoText | null; inline_allergens: string[]; position: number }[];
  customers: {
    id: string; name: string; phone: string | null; email: string | null; notes: string | null; tags: string[];
    marketing_opt_in: boolean; marketing_opt_in_at: string | null; created_at: string;
  }[];
  reservations: {
    id: string; customer_id: string | null; party_size: number; starts_at: string; ends_at: string; status: Status;
    status_changed_at: string | null; source: Source; notes: string | null; locale: 'es' | 'en' | 'fr';
    privacy_accepted_at: string | null; created_at: string;
  }[];
  reservation_tables: { reservation_id: string; table_id: string }[];
  menu_views: { menu_id: string; day: string; views: number }[];
};

export type DemoBundle = { data: DemoData; photos: DemoPhoto[] };

const LOGO_FILE = 'logo.webp';
const COVER_FILE = 'portada.webp';
const galleryFile = (key: string) => `${key}.webp`;
const dishFile = (key: string) => `plato-${key}.webp`;

/** Los archivos que tiene que haber en src/lib/demo/assets/ (los usa la Tarea 5 y el reinicio). */
export function demoAssetFiles(): string[] {
  return [LOGO_FILE, COVER_FILE, ...DEMO_GALLERY.map(galleryFile), ...DEMO_DISHES.filter((d) => d.photo).map((d) => dishFile(d.key))];
}

/** Reservas por servicio según el día de la semana: [comida, cena]. El lunes (1) cierra. */
const LOAD: Readonly<Record<number, readonly [number, number]>> = {
  2: [5, 6],
  3: [5, 6],
  4: [6, 8],
  5: [7, 12],
  6: [10, 13],
  7: [11, 5],
};
/** Primera y última hora de entrada de cada servicio (cada 15 minutos). */
const ENTRY: Readonly<Record<string, readonly [number, number]>> = { Comida: [780, 900], Cena: [1230, 1380] };
const WITHOUT_TABLE: readonly Status[] = ['cancelled_customer', 'cancelled_restaurant', 'rejected'];

function durationFor(party: number): number {
  return party <= 2 ? 75 : party >= 5 ? 120 : 90;
}

function pickStatus(rng: Rng, past: boolean, source: Source): Status {
  if (source === 'walk_in') return 'completed';
  if (past) {
    const s = rng.weighted<Status>([['completed', 80], ['no_show', 5], ['cancelled_customer', 9], ['cancelled_restaurant', 3], ['rejected', 3]]);
    return s === 'rejected' && source !== 'online' ? 'completed' : s;
  }
  const s = rng.weighted<Status>([['confirmed', 85], ['pending', 7], ['cancelled_customer', 8]]);
  return s === 'pending' && source !== 'online' ? 'confirmed' : s;
}

/** Antelación con la que se apuntó la reserva, en minutos. */
function leadMinutes(rng: Rng): number {
  const bucket = rng.weighted([['hours', 20], ['days', 40], ['week', 30], ['month', 10]] as const);
  if (bucket === 'hours') return rng.int(60, 360);
  if (bucket === 'days') return rng.int(1, 3) * 1440 + rng.int(0, 600);
  if (bucket === 'week') return rng.int(4, 14) * 1440 + rng.int(0, 600);
  return rng.int(15, 30) * 1440 + rng.int(0, 600);
}

/** 'Álvaro' → 'alvaro'. */
function ascii(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function generateDemo({ today, restaurantId }: { today: string; restaurantId: string }): DemoBundle {
  const rng = createRng(seedFor(today));
  const nextId = idFactory(restaurantId);
  const iso = (ms: number) => new Date(ms).toISOString();
  // «Ahora» de la demo: las 09:00 del día del reinicio en Madrid.
  const nowMs = zonedTimeToUtc(today, 9 * 60, DEMO_TIMEZONE);
  const photos: DemoPhoto[] = [];
  const photo = (file: string, path: string) => {
    photos.push({ file, path });
    return path;
  };

  const R = DEMO_RESTAURANT;
  const restaurant: DemoData['restaurant'] = {
    id: restaurantId,
    slug: DEMO_SLUG,
    name: R.name,
    timezone: DEMO_TIMEZONE,
    default_locale: 'es',
    enabled_locales: [...DEMO_LOCALES],
    cuisine: R.cuisine,
    price_range: R.priceRange,
    address_line: R.addressLine,
    postal_code: R.postalCode,
    city: R.city,
    phone: R.phone,
    contact_email: R.contactEmail,
    website: null,
    instagram: null,
    facebook: null,
    tiktok: null,
    accent_color: R.accentColor,
    logo_path: photo(LOGO_FILE, `${restaurantId}/logo-casa-candela.webp`),
    cover_path: photo(COVER_FILE, `${restaurantId}/cover-casa-candela.webp`),
    legal_name: R.legalName,
    tax_id: R.taxId,
    menu_unavailable_mode: 'strike',
    dpa_version: DPA_VERSION,
  };
  const translations = DEMO_LOCALES.map((locale) => ({ locale, description: DEMO_DESCRIPTIONS[locale] }));
  const gallery = DEMO_GALLERY.map((key, position) => ({
    id: nextId(),
    path: photo(galleryFile(key), `${restaurantId}/gallery/${key}.webp`),
    position,
  }));
  const services = DEMO_OPEN_WEEKDAYS.flatMap((weekday) =>
    DEMO_SERVICES.map((s) => ({
      id: nextId(),
      name: s.name,
      weekday,
      start_minute: s.startMinute,
      end_minute: s.endMinute,
      last_booking_minute: null,
      slot_interval_min: 15 as const,
    })),
  );
  const zoneIds = new Map(DEMO_ZONES.map((z) => [z.key, nextId()]));
  const zones = DEMO_ZONES.map((z, position) => ({ id: zoneIds.get(z.key)!, name: z.name, position }));
  const tables = DEMO_TABLES.map((tb, position) => ({
    id: nextId(),
    zone_id: zoneIds.get(tb.zone)!,
    name: tb.name,
    min_capacity: tb.min,
    max_capacity: tb.max,
    online_bookable: tb.onlineBookable,
    active: true as const,
    position,
  }));

  // Carta y menú del día ---------------------------------------------------------------------------------------
  const cartaId = nextId();
  const dailyId = nextId();
  const menus: DemoData['menus'] = [
    { id: cartaId, kind: 'carta', names: DEMO_CARTA_NAMES, position: 0, active: true, price_cents: null, includes: {}, weekdays: null, start_minute: null, end_minute: null, date_from: null, date_to: null },
    {
      id: dailyId, kind: 'daily', names: DEMO_DAILY_MENU.names, position: 1, active: true, price_cents: DEMO_DAILY_MENU.priceCents,
      includes: DEMO_DAILY_MENU.includes, weekdays: [...DEMO_DAILY_MENU.weekdays], start_minute: DEMO_DAILY_MENU.startMinute,
      end_minute: DEMO_DAILY_MENU.endMinute, date_from: null, date_to: null,
    },
  ];
  const sections: DemoData['sections'] = [];
  const dishes: DemoData['dishes'] = [];
  const dishPrices: DemoData['dish_prices'] = [];
  const items: DemoData['menu_items'] = [];
  DEMO_SECTIONS.forEach((s, sectionPos) => {
    const sectionId = nextId();
    sections.push({ id: sectionId, menu_id: cartaId, names: s.names, position: sectionPos });
    DEMO_DISHES.filter((d) => d.section === s.key).forEach((d, itemPos) => {
      const dishId = nextId();
      dishes.push({
        id: dishId,
        names: d.names,
        descriptions: d.descriptions,
        photo_path: d.photo ? photo(dishFile(d.key), `${restaurantId}/dishes/${d.key}.webp`) : null,
        allergens: [...d.allergens],
        tags: [...d.tags],
        unavailable: d.unavailable ?? false,
      });
      d.prices.forEach((p, pricePos) =>
        dishPrices.push({ id: nextId(), dish_id: dishId, kind: p.kind, price_cents: p.cents, labels: p.labels ?? {}, position: pricePos }),
      );
      items.push({ id: nextId(), section_id: sectionId, menu_id: cartaId, dish_id: dishId, inline_names: null, inline_allergens: [], position: itemPos });
    });
  });
  DEMO_DAILY_MENU.sections.forEach((s, sectionPos) => {
    const sectionId = nextId();
    sections.push({ id: sectionId, menu_id: dailyId, names: s.names, position: sectionPos });
    s.items.forEach((it, itemPos) =>
      items.push({ id: nextId(), section_id: sectionId, menu_id: dailyId, dish_id: null, inline_names: it.names, inline_allergens: [...it.allergens], position: itemPos }),
    );
  });

  // Clientes (sin azar: el cliente i siempre es el mismo) --------------------------------------------------------
  const customers: DemoData['customers'] = Array.from({ length: 60 }, (_, i) => {
    const first = FIRST_NAMES[i % 30];
    const last = LAST_NAMES[(i * 7) % 30];
    const last2 = LAST_NAMES[(i * 11 + 3) % 30];
    return {
      id: nextId(),
      name: `${first} ${last} ${last2}`,
      // Sin móvil 1 de cada 10 (los que acaban en 5, que sí tienen email); con email 7 de cada 10.
      phone: i % 10 === 5 ? null : `+346${String(10_000_000 + i * 1237).padStart(8, '0')}`,
      email: i % 10 < 7 ? `${ascii(first)}.${ascii(last)}${i}@casa-candela.invalid` : null,
      notes: CUSTOMER_NOTES[i] ?? null,
      tags: i < 4 ? ['vip'] : i < 14 ? ['regular'] : i === 59 ? ['problem'] : [],
      marketing_opt_in: i % 4 === 0,
      marketing_opt_in_at: null,
      created_at: '',
    };
  });
  const favourites = customers.slice(0, 14);

  // Reservas ---------------------------------------------------------------------------------------------------
  const reservations: DemoData['reservations'] = [];
  const reservationTables: DemoData['reservation_tables'] = [];
  const busy = new Map<string, [number, number][]>(tables.map((t) => [t.id, []]));
  const bySize = [...tables].sort((a, b) => a.max_capacity - b.max_capacity || a.position - b.position);
  const freeTable = (party: number, online: boolean, start: number, end: number) =>
    bySize.find(
      (t) =>
        party >= t.min_capacity &&
        party <= t.max_capacity &&
        (!online || t.online_bookable) &&
        busy.get(t.id)!.every(([s, e]) => end <= s || start >= e),
    );
  const firstCreated = new Map<string, number>();

  for (let d = -PAST_DAYS; d < FUTURE_DAYS; d++) {
    const date = addDays(today, d);
    const load = LOAD[weekdayOf(date)];
    if (!load) continue;
    DEMO_SERVICES.forEach((service, si) => {
      const [firstEntry, lastEntry] = ENTRY[service.name];
      const count = Math.max(1, load[si] + rng.int(-2, 2));
      for (let n = 0; n < count; n++) {
        const past = d < 0;
        const source: Source = past
          ? rng.weighted<Source>([['online', 45], ['phone', 45], ['walk_in', 10]])
          : rng.weighted<Source>([['online', 55], ['phone', 45]]);
        const status = pickStatus(rng, past, source);
        const party = rng.weighted([[1, 3], [2, 45], [3, 10], [4, 28], [5, 7], [6, 7]] as const);
        const minute = firstEntry + 15 * rng.int(0, (lastEntry - firstEntry) / 15);
        const startMs = zonedTimeToUtc(date, minute, DEMO_TIMEZONE);
        const endMs = startMs + durationFor(party) * MINUTE;
        let tableId: string | null = null;
        if (!WITHOUT_TABLE.includes(status)) {
          const table = freeTable(party, source === 'online', startMs, endMs);
          if (!table) continue; // Lleno: esa reserva no entra.
          tableId = table.id;
          busy.get(table.id)!.push([startMs, endMs]);
        }
        const customer = source === 'walk_in' ? null : rng.chance(0.4) ? rng.pick(favourites) : rng.pick(customers);
        const createdMs = source === 'walk_in' ? startMs : Math.min(startMs - leadMinutes(rng) * MINUTE, nowMs - rng.int(1, 120) * MINUTE);
        const changedMs =
          status === 'completed'
            ? endMs
            : status === 'no_show'
              ? startMs + 30 * MINUTE
              : WITHOUT_TABLE.includes(status)
                ? createdMs + Math.floor((Math.min(startMs, nowMs) - createdMs) * rng.next())
                : null;
        const locale = source === 'online' ? rng.weighted([['es', 80], ['en', 12], ['fr', 8]] as const) : 'es';
        const id = nextId();
        reservations.push({
          id,
          customer_id: customer?.id ?? null,
          party_size: party,
          starts_at: iso(startMs),
          ends_at: iso(endMs),
          status,
          status_changed_at: changedMs === null ? null : iso(changedMs),
          source,
          notes: rng.chance(0.08) ? rng.pick(RESERVATION_NOTES) : null,
          locale,
          privacy_accepted_at: source === 'online' ? iso(createdMs) : null,
          created_at: iso(createdMs),
        });
        if (tableId) reservationTables.push({ reservation_id: id, table_id: tableId });
        if (customer) firstCreated.set(customer.id, Math.min(firstCreated.get(customer.id) ?? Infinity, createdMs));
      }
    });
  }

  // Alta del cliente = su primera reserva (o hace 90 días si no tiene ninguna).
  for (const c of customers) {
    c.created_at = iso(firstCreated.get(c.id) ?? nowMs - 90 * 1440 * MINUTE);
    c.marketing_opt_in_at = c.marketing_opt_in ? c.created_at : null;
  }

  // Visitas a la carta de las 8 semanas anteriores (más el fin de semana) --------------------------------------
  const dailyDays: readonly number[] = DEMO_DAILY_MENU.weekdays;
  const menuViews: DemoData['menu_views'] = [];
  for (let d = PAST_DAYS; d >= 1; d--) {
    const day = addDays(today, -d);
    const weekday = weekdayOf(day);
    const base = weekday >= 5 ? 40 : weekday === 1 ? 12 : 22;
    menuViews.push({ menu_id: cartaId, day, views: Math.max(1, Math.round(base * (0.75 + rng.next() * 0.5))) });
    if (dailyDays.includes(weekday)) menuViews.push({ menu_id: dailyId, day, views: rng.int(8, 16) });
  }

  return {
    data: {
      restaurant,
      translations,
      photos: gallery,
      services,
      booking_settings: DEMO_BOOKING_SETTINGS,
      zones,
      tables,
      menus,
      sections,
      dishes,
      dish_prices: dishPrices,
      menu_items: items,
      customers,
      reservations,
      reservation_tables: reservationTables,
      menu_views: menuViews,
    },
    photos,
  };
}
```

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/demo && pnpm typecheck && pnpm lint`
Expected: PASS (13 pruebas nuevas en `generate.test.ts`); typecheck y lint sin errores. Si alguna prueba de «salen todos los estados» falla por azar con la fecha de la prueba, **no** cambies la fecha de la prueba: ajusta los pesos de `pickStatus` (la demo tiene que enseñar todos los estados con cualquier fecha).

- [ ] **Step 5: Commit**

```bash
git add src/lib/demo/generate.ts src/lib/demo/generate.test.ts
git commit -m "Demo: generador determinista de la ficha, la carta, los clientes, las reservas y las visitas"
```

---
### Task 4: Migración (parte B): `reset_demo_restaurant`, el reinicio atómico

**Files:**
- Modify: `supabase/migrations/20261214000100_demo.sql` (añadir al final)
- Create (prueba): `tests/db/demo-reset.test.ts`

**Interfaces:**
- Consumes: Tarea 1 (`is_demo`, `restaurants_one_demo_idx`); Tarea 3 (`generateDemo`, `DemoData`: las pruebas de BD siembran con el generador real); triggers existentes (`fill_reservation_table`, `enqueue_reservation_emails` con `mesa.actor`, `check_menu_item`, `check_dish_prices`, límites); helpers `tx`, `as`, `asServiceRole`, `asSuperuser`, `createUser`, `insertRestaurant`, `makePublishable`, `insertReservation`, `expectDbError`, `pool`.
- Produces: `public.reset_demo_restaurant(p_data jsonb, p_admin uuid) → uuid` (solo `service_role`). Errores: `INVALID_INPUT` (22023: no es un objeto, sin `restaurant`, slug distinto de `demo`, sin id o sin `p_admin`), `FORBIDDEN` (42501: `p_admin` no es de FByte), `DEMO_SLUG_TAKEN` (P0001), y los de las restricciones de las tablas si el contenido no vale (todo se deshace). Deja una fila en `admin_audit_log` con `action = 'demo.reset'` y `details = {"previous": <id anterior o null>}`.

Lee antes: `supabase/migrations/20261127000100_reservas.sql` (triggers de mesas y contadores), `20261128000100_reserva_online.sql` (`enqueue_reservation_emails`: por qué con `notify_customer = false` y el actor `system` no se anota ningún email), `20261126000100_menu.sql` (`check_menu_item` rellena `menu_id`), y el `Step 3` de la Tarea 3 (forma del JSON).

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `tests/db/demo-reset.test.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { generateDemo } from '@/lib/demo/generate';
import { as, asServiceRole, asSuperuser, createUser, expectDbError, insertReservation, insertRestaurant, makePublishable, pool, tx } from './helpers';

afterAll(() => pool.end());

const TODAY = '2026-11-10';
const RESET = 'select public.reset_demo_restaurant($1::jsonb, $2::uuid) as id';

const demo = (id: string = randomUUID()) => generateDemo({ today: TODAY, restaurantId: id }).data;

/** Reinicia la demo como la app (clave de servicio) y vuelve a superusuario. */
async function reset(c: pg.PoolClient, data: unknown, adminId: string): Promise<string> {
  await asServiceRole(c);
  const { rows } = await c.query<{ id: string }>(RESET, [JSON.stringify(data), adminId]);
  await asSuperuser(c);
  return rows[0].id;
}

async function count(c: pg.PoolClient, table: string, restaurantId: string): Promise<number> {
  const { rows } = await c.query<{ n: number }>(`select count(*)::int as n from public.${table} where restaurant_id = $1`, [restaurantId]);
  return rows[0].n;
}

const fbyteUser = (c: pg.PoolClient) => createUser(c, 'soporte@fbyte.es', { platformAdmin: true });

describe('reset_demo_restaurant', () => {
  it('solo la ejecuta service_role', async () => {
    await tx(async (c) => {
      const { rows } = await c.query(
        `select has_function_privilege('anon', 'public.reset_demo_restaurant(jsonb, uuid)', 'execute') as anon,
                has_function_privilege('authenticated', 'public.reset_demo_restaurant(jsonb, uuid)', 'execute') as auth,
                has_function_privilege('service_role', 'public.reset_demo_restaurant(jsonb, uuid)', 'execute') as service`,
      );
      expect(rows[0]).toEqual({ anon: false, auth: false, service: true });
    });
  });

  it('crea la demo entera: publicada, marcada, con su contenido y quien la reinicia de Administrador', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const data = demo();
      const id = await reset(c, data, fbyte.id);
      expect(id).toBe(data.restaurant.id);
      const { rows } = await c.query(
        `select slug, status, is_demo, dpa_accepted_by, dpa_version, published_at is not null as published
           from public.restaurants where id = $1`,
        [id],
      );
      expect(rows[0]).toEqual({ slug: 'demo', status: 'active', is_demo: true, dpa_accepted_by: fbyte.id, dpa_version: data.restaurant.dpa_version, published: true });
      expect(await count(c, 'reservations', id)).toBe(data.reservations.length);
      expect(await count(c, 'reservation_tables', id)).toBe(data.reservation_tables.length);
      expect(await count(c, 'customers', id)).toBe(60);
      expect(await count(c, 'dishes', id)).toBe(26);
      expect(await count(c, 'dish_prices', id)).toBe(data.dish_prices.length);
      expect(await count(c, 'menu_items', id)).toBe(data.menu_items.length);
      expect(await count(c, 'menu_views', id)).toBe(data.menu_views.length);
      expect(await count(c, 'restaurant_photos', id)).toBe(5);
      expect(await count(c, 'services', id)).toBe(12);
      expect(await count(c, 'tables', id)).toBe(14);
      const member = await c.query('select role from public.restaurant_members where restaurant_id = $1 and user_id = $2', [id, fbyte.id]);
      expect(member.rows).toEqual([{ role: 'admin' }]);
      const audit = await c.query('select actor_id, action, details from public.admin_audit_log where restaurant_id = $1', [id]);
      expect(audit.rows).toEqual([{ actor_id: fbyte.id, action: 'demo.reset', details: { previous: null } }]);
    });
  });

  it('los contadores de cada cliente cuadran con sus reservas', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const data = demo();
      const id = await reset(c, data, fbyte.id);
      const wrong = await c.query(
        `select c.id
           from public.customers c
           cross join lateral (
             select count(*) filter (where r.status = 'completed') as visits,
                    count(*) filter (where r.status = 'no_show') as no_shows,
                    count(*) filter (where r.status = 'cancelled_customer') as cancels,
                    max(r.starts_at) filter (where r.status = 'completed') as last_visit
               from public.reservations r where r.customer_id = c.id
           ) s
          where c.restaurant_id = $1
            and (c.visits_count <> s.visits or c.no_show_count <> s.no_shows or c.cancel_count <> s.cancels
                 or c.last_visit_at is distinct from s.last_visit)`,
        [id],
      );
      expect(wrong.rows).toEqual([]);
      const { rows } = await c.query<{ v: number }>('select sum(visits_count)::int as v from public.customers where restaurant_id = $1', [id]);
      expect(rows[0].v).toBe(data.reservations.filter((r) => r.status === 'completed' && r.customer_id).length);
    });
  });

  it('no sale ningún email: la cola vacía, ninguna reserva con avisos y sin avisos al restaurante', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const id = await reset(c, demo(), fbyte.id);
      expect(await count(c, 'email_outbox', id)).toBe(0);
      const { rows } = await c.query<{ n: number }>(
        'select count(*)::int as n from public.reservations where restaurant_id = $1 and (notify_customer or manage_token_hash is not null)',
        [id],
      );
      expect(rows[0].n).toBe(0);
      const s = await c.query('select notify_restaurant from public.booking_settings where restaurant_id = $1', [id]);
      expect(s.rows[0].notify_restaurant).toBe(false);
    });
  });

  it('la mini-web la enseña como demo y el sitemap no la trae', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      await reset(c, demo(), fbyte.id);
      await as(c, null);
      const { rows } = await c.query(
        "select public.get_public_restaurant('demo') as r, (select count(*)::int from public.list_public_slugs() s where s.slug = 'demo') as n",
      );
      expect(rows[0].r.is_demo).toBe(true);
      expect(rows[0].r.name).toBe('Casa Candela');
      expect(rows[0].n).toBe(0);
    });
  });

  it('reiniciar sustituye la demo anterior (también lo que hizo la gente) y deja una sola', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const first = demo();
      await reset(c, first, fbyte.id);
      // Alguien reserva en la demo.
      await insertReservation(c, first.restaurant.id, { startsAt: '2026-11-20T20:00:00Z', source: 'online' });
      const second = demo();
      const id2 = await reset(c, second, fbyte.id);
      const { rows } = await c.query('select id from public.restaurants where is_demo');
      expect(rows).toEqual([{ id: id2 }]);
      expect(await count(c, 'reservations', first.restaurant.id)).toBe(0);
      expect(await count(c, 'customers', first.restaurant.id)).toBe(0);
      const audit = await c.query("select details from public.admin_audit_log where restaurant_id = $1 and action = 'demo.reset'", [id2]);
      expect(audit.rows).toEqual([{ details: { previous: first.restaurant.id } }]);
    });
  });

  it('nunca toca un restaurante real', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const real = await insertRestaurant(c, { name: 'Real', slug: 'rest-real' });
      await makePublishable(c, real);
      await insertReservation(c, real, { startsAt: '2026-11-20T20:00:00Z' });
      await reset(c, demo(), fbyte.id);
      await reset(c, demo(), fbyte.id);
      expect(await count(c, 'reservations', real)).toBe(1);
      const { rows } = await c.query('select status, is_demo from public.restaurants where id = $1', [real]);
      expect(rows[0]).toEqual({ status: 'active', is_demo: false });
    });
  });

  it('DEMO_SLUG_TAKEN si «demo» es de un restaurante real o su dirección antigua, sin tocar nada', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const real = await insertRestaurant(c, { name: 'Real', slug: 'demo' });
      await asServiceRole(c);
      await expectDbError(c, RESET, [JSON.stringify(demo()), fbyte.id], /DEMO_SLUG_TAKEN/);
      await asSuperuser(c);
      const { rows } = await c.query('select slug, is_demo from public.restaurants where id = $1', [real]);
      expect(rows[0]).toEqual({ slug: 'demo', is_demo: false });
    });
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const before = demo();
      await reset(c, before, fbyte.id);
      const real = await insertRestaurant(c, { name: 'Real', slug: 'rest-real' });
      await c.query("insert into public.slug_redirects (old_slug, restaurant_id) values ('demo', $1)", [real]);
      await asServiceRole(c);
      await expectDbError(c, RESET, [JSON.stringify(demo()), fbyte.id], /DEMO_SLUG_TAKEN/);
      await asSuperuser(c);
      const { rows } = await c.query('select id from public.restaurants where is_demo');
      expect(rows).toEqual([{ id: before.restaurant.id }]);
    });
  });

  it('todo o nada: si el contenido no vale, la demo anterior sigue como estaba', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const before = demo();
      await reset(c, before, fbyte.id);
      const bad = demo();
      // Dos reservas activas a la vez en la misma mesa: la BD lo rechaza y no se borra nada.
      const future = bad.reservations.find((r) => r.status === 'confirmed')!;
      const clone = { ...future, id: randomUUID() };
      const tableId = bad.reservation_tables.find((rt) => rt.reservation_id === future.id)!.table_id;
      bad.reservations.push(clone);
      bad.reservation_tables.push({ reservation_id: clone.id, table_id: tableId });
      await asServiceRole(c);
      await expectDbError(c, RESET, [JSON.stringify(bad), fbyte.id], /reservation_tables_no_overlap/);
      await asSuperuser(c);
      const { rows } = await c.query('select id from public.restaurants where is_demo');
      expect(rows).toEqual([{ id: before.restaurant.id }]);
      expect(await count(c, 'reservations', before.restaurant.id)).toBe(before.reservations.length);
    });
  });

  it('FORBIDDEN si quien reinicia no es de FByte; INVALID_INPUT si el JSON no es la demo', async () => {
    await tx(async (c) => {
      const fbyte = await fbyteUser(c);
      const someone = await createUser(c, 'admin@example.com');
      await asServiceRole(c);
      await expectDbError(c, RESET, [JSON.stringify(demo()), someone.id], /FORBIDDEN/);
      const wrongSlug = demo();
      wrongSlug.restaurant.slug = 'otro';
      await expectDbError(c, RESET, [JSON.stringify(wrongSlug), fbyte.id], /INVALID_INPUT/);
      await expectDbError(c, RESET, ['[]', fbyte.id], /INVALID_INPUT/);
      await expectDbError(c, RESET, [JSON.stringify(demo()), null], /INVALID_INPUT/);
    });
  });
});
```

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:db tests/db/demo-reset.test.ts`
Expected: FAIL (`function public.reset_demo_restaurant(jsonb, uuid) does not exist`).

- [ ] **Step 3: Añade la función al final de `supabase/migrations/20261214000100_demo.sql`**

```sql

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
```

Si una inserción falla por una columna `not null` con valor por defecto que el JSON no trae, **no** quites la columna de la lista: arregla el generador (Tarea 3) para que la mande, o pon `coalesce` con el mismo valor por defecto de la tabla.

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:db`
Expected: PASS (10 pruebas nuevas en `demo-reset.test.ts`; todo lo anterior sigue pasando, `public.test.ts` incluido: `anon` no gana nada).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261214000100_demo.sql tests/db/demo-reset.test.ts
git commit -m "BD: reset_demo_restaurant (reinicio atómico de la demo, solo service_role, sin emails)"
```

---

### Task 5: Fotos de la demo (procedencia, script de compresión, archivos y créditos)

> **Tarea del controlador** (no de un subagente) en su parte de red: buscar y descargar fotos reales necesita los hosts `images.unsplash.com` / `images.pexels.com` (prerrequisito 5). El código, las pruebas y las fotos provisionales sí puede hacerlos un subagente; sin red, la tarea se cierra con fotos provisionales y la lista manual del final obliga a cambiarlas antes de publicar.

**Files:**
- Create: `src/lib/demo/photo-sources.ts`, `scripts/demo-photos.mts`, `src/lib/demo/assets.test.ts`, `src/lib/demo/assets/*.webp` (17), `src/lib/demo/assets/CREDITOS.md`
- Modify: `package.json` (script `demo:photos`)

**Interfaces:**
- Consumes: Tarea 3 (`demoAssetFiles()` de `src/lib/demo/generate.ts`).
- Produces:
  - `PhotoSource` y `PHOTO_SOURCES: readonly PhotoSource[]` (una entrada por archivo de `demoAssetFiles()`).
  - Los 17 WebP en `src/lib/demo/assets/` (los lee la Tarea 6) y `CREDITOS.md`.
  - `pnpm demo:photos [--placeholder] [--only <archivo>]`.

`photo-sources.ts` no importa nada (el script lo carga con `tsx` sin alias). sharp ya está instalado; su API: `sharp(buffer).rotate().resize({ width, height, fit: 'inside', withoutEnlargement: true }).webp({ quality }).toBuffer()` y `sharp({ create: { width, height, channels: 3, background } }).composite([{ input: svgBuffer }])`.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/demo/assets.test.ts`:

```ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { demoAssetFiles } from './generate';
import { PHOTO_SOURCES } from './photo-sources';

const DIR = path.join(process.cwd(), 'src/lib/demo/assets');
const MAX_BYTES = 400 * 1024;

describe('fotos de la demo', () => {
  it('están todas las de la lista, en WebP y con menos de 400 KB (y no sobra ninguna)', () => {
    const files = demoAssetFiles();
    for (const file of files) {
      const full = path.join(DIR, file);
      const head = readFileSync(full).subarray(0, 12);
      expect(head.subarray(0, 4).toString('ascii'), file).toBe('RIFF');
      expect(head.subarray(8, 12).toString('ascii'), file).toBe('WEBP');
      expect(statSync(full).size, file).toBeLessThanOrEqual(MAX_BYTES);
    }
    const onDisk = readdirSync(DIR).filter((f) => f.endsWith('.webp'));
    expect(onDisk.sort()).toEqual([...files].sort());
  });

  it('cada foto tiene una sola entrada de procedencia', () => {
    expect(PHOTO_SOURCES.map((s) => s.file).sort()).toEqual([...demoAssetFiles()].sort());
    for (const s of PHOTO_SOURCES) {
      if (s.kind !== 'stock') continue;
      expect(s.page, s.file).toMatch(/^https:\/\/(unsplash\.com|www\.pexels\.com)\//);
      expect(s.download, s.file).toMatch(/^https:\/\/(images\.unsplash\.com|images\.pexels\.com)\//);
      expect(s.author.trim(), s.file).not.toBe('');
    }
  });

  it('CREDITOS.md nombra cada foto con su autor y su enlace', () => {
    const credits = readFileSync(path.join(DIR, 'CREDITOS.md'), 'utf8');
    for (const s of PHOTO_SOURCES) {
      expect(credits, s.file).toContain(`\`${s.file}\``);
      if (s.kind === 'stock') {
        expect(credits, s.file).toContain(s.author);
        expect(credits, s.file).toContain(s.page);
      }
    }
  });
});
```

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/demo/assets.test.ts`
Expected: FAIL (`Cannot find module './photo-sources'`).

- [ ] **Step 3: Escribe la procedencia**

Crea `src/lib/demo/photo-sources.ts`. Empieza con todas las fotos como provisionales (`kind: 'placeholder'`, con la descripción de lo que hay que buscar); el Step 6 las cambia por fotos reales:

```ts
/**
 * Procedencia de las fotos de la demo (src/lib/demo/assets/). La usa scripts/demo-photos.mts para descargarlas y
 * escribir CREDITOS.md. Sin imports: el script la carga tal cual.
 *
 * - stock: foto de Unsplash o Pexels (licencias gratuitas que permiten uso comercial sin atribución; la anotamos igual).
 * - generated: hecha por el script (el logo).
 * - placeholder: provisional, un color liso con el texto. Antes de publicar no puede quedar ninguna.
 */
export type PhotoSource =
  | {
      file: string;
      kind: 'stock';
      bank: 'Unsplash' | 'Pexels';
      author: string;
      /** Página de la foto en el banco. */
      page: string;
      /** Enlace directo a la imagen (images.unsplash.com o images.pexels.com). */
      download: string;
      license: 'Unsplash License' | 'Pexels License';
    }
  | { file: string; kind: 'generated'; note: string }
  | { file: string; kind: 'placeholder'; label: string };

export const PHOTO_SOURCES: readonly PhotoSource[] = [
  { file: 'logo.webp', kind: 'generated', note: 'Logo hecho por scripts/demo-photos.mts a partir de un SVG con el nombre.' },
  { file: 'portada.webp', kind: 'placeholder', label: 'Comedor de una casa de comidas, luz cálida' },
  { file: 'sala-1.webp', kind: 'placeholder', label: 'Barra de bar con tapas' },
  { file: 'sala-2.webp', kind: 'placeholder', label: 'Mesas de la sala preparadas' },
  { file: 'sala-3.webp', kind: 'placeholder', label: 'Terraza con mesas' },
  { file: 'sala-4.webp', kind: 'placeholder', label: 'Cocina: emplatando' },
  { file: 'sala-5.webp', kind: 'placeholder', label: 'Vino tinto y tapas en la mesa' },
  { file: 'plato-croquetas.webp', kind: 'placeholder', label: 'Croquetas' },
  { file: 'plato-bravas.webp', kind: 'placeholder', label: 'Patatas bravas' },
  { file: 'plato-tortilla.webp', kind: 'placeholder', label: 'Tortilla de patatas' },
  { file: 'plato-padron.webp', kind: 'placeholder', label: 'Pimientos de Padrón' },
  { file: 'plato-pulpo.webp', kind: 'placeholder', label: 'Pulpo a la gallega' },
  { file: 'plato-jamon.webp', kind: 'placeholder', label: 'Jamón ibérico' },
  { file: 'plato-gambas.webp', kind: 'placeholder', label: 'Gambas al ajillo' },
  { file: 'plato-rabo.webp', kind: 'placeholder', label: 'Rabo de toro' },
  { file: 'plato-torrija.webp', kind: 'placeholder', label: 'Torrija' },
  { file: 'plato-tarta-queso.webp', kind: 'placeholder', label: 'Tarta de queso' },
];
```

- [ ] **Step 4: Escribe el script**

Crea `scripts/demo-photos.mts`:

```ts
// Descarga y comprime las fotos de la demo y escribe CREDITOS.md.
// Uso: pnpm demo:photos                      (todas: las de banco se descargan; las provisionales se pintan)
//      pnpm demo:photos --placeholder        (todas provisionales, sin red)
//      pnpm demo:photos --only plato-pulpo.webp
// En el contenedor de Claude Code, Node necesita NODE_USE_ENV_PROXY=1 para que fetch use el proxy.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { PHOTO_SOURCES, type PhotoSource } from '../src/lib/demo/photo-sources.ts';

const DIR = path.join(process.cwd(), 'src/lib/demo/assets');
const MAX_BYTES = 400 * 1024;
const QUALITIES = [74, 64, 54];
const ACCENT = '#B4442B';
const PAPER = '#F8F5EF';

const args = process.argv.slice(2);
const placeholderAll = args.includes('--placeholder');
const onlyIndex = args.indexOf('--only');
const only = onlyIndex >= 0 ? args[onlyIndex + 1] : undefined;

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function compress(input: Buffer, maxSide: number, file: string): Promise<Buffer> {
  for (const quality of QUALITIES) {
    const out = await sharp(input)
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (out.length <= MAX_BYTES) return out;
  }
  throw new Error(`${file}: no baja de 400 KB ni con calidad ${QUALITIES.at(-1)}`);
}

function logo(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <rect width="512" height="512" rx="96" fill="${ACCENT}"/>
    <text x="256" y="238" font-family="serif" font-size="92" font-weight="700" fill="${PAPER}" text-anchor="middle">Casa</text>
    <text x="256" y="338" font-family="serif" font-size="92" font-weight="700" fill="${PAPER}" text-anchor="middle">Candela</text>
  </svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 90 }).toBuffer();
}

function placeholder(label: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067">
    <text x="800" y="520" font-family="sans-serif" font-size="64" fill="${PAPER}" text-anchor="middle">${escapeXml(label)}</text>
    <text x="800" y="610" font-family="sans-serif" font-size="36" fill="${PAPER}" text-anchor="middle">Foto provisional</text>
  </svg>`;
  return sharp({ create: { width: 1600, height: 1067, channels: 3, background: ACCENT } })
    .composite([{ input: Buffer.from(svg) }])
    .webp({ quality: 74 })
    .toBuffer();
}

async function download(url: string, file: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${file}: la descarga ha devuelto ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function build(s: PhotoSource): Promise<Buffer> {
  if (s.kind === 'generated') return logo();
  if (s.kind === 'placeholder') return placeholder(s.label);
  if (placeholderAll) return placeholder(s.file);
  return compress(await download(s.download, s.file), 1600, s.file);
}

function credits(): string {
  const rows = PHOTO_SOURCES.map((s) => {
    if (s.kind === 'stock') return `| \`${s.file}\` | ${s.bank} | ${s.author} | ${s.page} | ${s.license} |`;
    if (s.kind === 'generated') return `| \`${s.file}\` | — | FByte Solutions | — | ${s.note} |`;
    return `| \`${s.file}\` | — | — | — | Provisional: ${s.label}. Hay que cambiarla antes de publicar. |`;
  });
  return [
    '# Procedencia de las fotos de la demo',
    '',
    'Fotos del restaurante de demostración «Casa Candela». Las genera `pnpm demo:photos` a partir de',
    '`src/lib/demo/photo-sources.ts` (no edites este archivo a mano).',
    '',
    '| Archivo | Banco | Autor | Enlace | Licencia |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

const targets = PHOTO_SOURCES.filter((s) => !only || s.file === only);
if (only && targets.length === 0) {
  console.error(`No hay ninguna foto llamada ${only} en photo-sources.ts`);
  process.exit(1);
}
for (const s of targets) {
  const out = await build(s);
  await writeFile(path.join(DIR, s.file), out);
  console.log(`✔ ${s.file} (${Math.round(out.length / 1024)} KB)`);
}
await writeFile(path.join(DIR, 'CREDITOS.md'), credits());
console.log('✔ CREDITOS.md');
```

Añade a `package.json`, en `scripts`, después de `admin:create`:

```json
    "demo:photos": "node --import tsx scripts/demo-photos.mts"
```

- [ ] **Step 5: Genera las fotos provisionales y comprueba que las pruebas pasan**

```bash
mkdir -p src/lib/demo/assets
pnpm demo:photos --placeholder
pnpm test:unit src/lib/demo
```

Expected: 17 líneas `✔ …webp` y `✔ CREDITOS.md`; PASS (3 pruebas nuevas en `assets.test.ts`, y las de las Tareas 2 y 3 siguen pasando).

- [ ] **Step 6: (Controlador, con red) Cambia las provisionales por fotos reales**

Solo si el usuario aprobó el cambio de red del prerrequisito 5. Para cada entrada `placeholder`:

1. Busca una foto horizontal que encaje con su `label` en Unsplash o Pexels (con `firecrawl_search`, `includeDomains: ["unsplash.com", "pexels.com"]`), de licencia gratuita (Unsplash License o Pexels License; **no** «Unsplash+», que es de pago). Comida española creíble, sin personas reconocibles en primer plano, sin logos ni marcas.
2. Abre su página para sacar el autor y el enlace directo a la imagen (`images.unsplash.com/photo-…` o `images.pexels.com/photos/…/….jpeg`; con `?w=2000` en Unsplash, o `?auto=compress&w=2000` en Pexels, para no bajar el original entero).
3. Cambia la entrada por `{ file, kind: 'stock', bank, author, page, download, license }`.

Luego:

```bash
NODE_USE_ENV_PROXY=1 pnpm demo:photos
pnpm test:unit src/lib/demo
grep -c "kind: 'placeholder'" src/lib/demo/photo-sources.ts
```

Expected: PASS y `0` (ninguna provisional). Mira las 17 fotos con la herramienta Read (son imágenes) antes de hacer commit: que cada una sea lo que dice su nombre. Si no hay red, sáltate este paso y apúntalo en el informe (queda en la lista manual).

- [ ] **Step 7: Commit**

```bash
git add src/lib/demo/photo-sources.ts src/lib/demo/assets scripts/demo-photos.mts src/lib/demo/assets.test.ts package.json
git commit -m "Demo: fotos (WebP de menos de 400 KB), su procedencia y pnpm demo:photos"
```

---

### Task 6: Servicio del reinicio (fotos → función → limpieza) y sus dependencias reales

**Files:**
- Create: `src/lib/demo/reset.ts`, `src/lib/demo/reset.test.ts`, `src/lib/demo/storage.ts`
- Modify: `next.config.ts`

**Interfaces:**
- Consumes: Tarea 3 (`generateDemo`, `DemoData`); Tarea 4 (`reset_demo_restaurant(p_data jsonb, p_admin uuid) returns uuid`, errores `DEMO_SLUG_TAKEN`, `FORBIDDEN`, `INVALID_INPUT`); Tarea 5 (archivos en `src/lib/demo/assets/`); `@/lib/supabase/admin` (`createAdminClient`); `@/lib/media` (`MEDIA_BUCKET`).
- Produces:
  - `DemoResetDeps = { currentDemoId(): Promise<string | null>; readAsset(file: string): Promise<Buffer>; upload(path: string, body: Buffer): Promise<void>; remove(paths: string[]): Promise<void>; listFolder(restaurantId: string): Promise<string[]>; resetRpc(data: DemoData, adminId: string): Promise<{ ok: true; id: string } | { ok: false; code: string }> }` (las que fallan, lanzan).
  - `DemoResetResult = { ok: true; restaurantId: string } | { ok: false; code: 'DEMO_SLUG_TAKEN' | 'UPLOAD_FAILED' | 'FAILED' }`.
  - `resetDemo(input: { today: string; restaurantId: string; adminId: string }, deps: DemoResetDeps): Promise<DemoResetResult>`.
  - `DEMO_RESET_MESSAGES = { ok, slugTaken, failed, warning }` (los textos de la decisión 15 y el aviso de la 18).
  - `demoResetDeps(): DemoResetDeps` en `src/lib/demo/storage.ts` (`server-only`).

Lee antes: `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/output.md` (sección de `outputFileTracingIncludes`) y la decisión 14 de este plan.

- [ ] **Step 1: Escribe las pruebas que fallan**

Crea `src/lib/demo/reset.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoAssetFiles } from './generate';
import { type DemoResetDeps, resetDemo } from './reset';

const OLD = '0b5d7e1a-2c3f-4a6b-8d9e-0f1a2b3c4d5e';
const NEW = '3f1c2a9e-8b7d-4c6e-9a5b-1d2e3f4a5b6c';
const ADMIN = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const input = { today: '2026-11-10', restaurantId: NEW, adminId: ADMIN };

function fakeDeps(over: Partial<DemoResetDeps> = {}) {
  const uploaded: string[] = [];
  const removed: string[][] = [];
  const deps: DemoResetDeps = {
    currentDemoId: vi.fn(async () => OLD),
    readAsset: vi.fn(async (file: string) => Buffer.from(file)),
    upload: vi.fn(async (path: string) => {
      uploaded.push(path);
    }),
    remove: vi.fn(async (paths: string[]) => {
      removed.push(paths);
    }),
    listFolder: vi.fn(async (id: string) => [`${id}/logo-casa-candela.webp`, `${id}/gallery/sala-1.webp`, `${id}/dishes/x.webp`]),
    resetRpc: vi.fn(async () => ({ ok: true as const, id: NEW })),
    ...over,
  };
  return { deps, uploaded, removed };
}

afterEach(() => vi.restoreAllMocks());

describe('reinicio de la demo', () => {
  it('sube las 17 fotos bajo el id nuevo, llama a la función y borra la carpeta de la demo anterior', async () => {
    const { deps, uploaded, removed } = fakeDeps();
    expect(await resetDemo(input, deps)).toEqual({ ok: true, restaurantId: NEW });
    expect(uploaded).toHaveLength(demoAssetFiles().length);
    expect(uploaded.every((p) => p.startsWith(`${NEW}/`))).toBe(true);
    expect(deps.resetRpc).toHaveBeenCalledWith(expect.objectContaining({ restaurant: expect.objectContaining({ id: NEW, slug: 'demo' }) }), ADMIN);
    expect(deps.listFolder).toHaveBeenCalledWith(OLD);
    expect(removed).toEqual([[`${OLD}/logo-casa-candela.webp`, `${OLD}/gallery/sala-1.webp`, `${OLD}/dishes/x.webp`]]);
  });

  it('la primera vez (sin demo anterior) no borra nada', async () => {
    const { deps, removed } = fakeDeps({ currentDemoId: vi.fn(async () => null) });
    expect(await resetDemo(input, deps)).toEqual({ ok: true, restaurantId: NEW });
    expect(deps.listFolder).not.toHaveBeenCalled();
    expect(removed).toEqual([]);
  });

  it('si falla una subida, borra lo subido y no toca la BD', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let n = 0;
    const { deps, removed } = fakeDeps({
      upload: vi.fn(async () => {
        n += 1;
        if (n === 3) throw new Error('storage caído');
      }),
    });
    expect(await resetDemo(input, deps)).toEqual({ ok: false, code: 'UPLOAD_FAILED' });
    expect(deps.resetRpc).not.toHaveBeenCalled();
    expect(removed).toHaveLength(1);
    expect(removed[0]).toHaveLength(2);
    expect(log).toHaveBeenCalledWith('[admin.demo]', 'UPLOAD_FAILED');
  });

  it('si la función dice DEMO_SLUG_TAKEN, borra las fotos nuevas y lo devuelve; la carpeta anterior no se toca', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps, removed } = fakeDeps({ resetRpc: vi.fn(async () => ({ ok: false as const, code: 'DEMO_SLUG_TAKEN' })) });
    expect(await resetDemo(input, deps)).toEqual({ ok: false, code: 'DEMO_SLUG_TAKEN' });
    expect(removed).toHaveLength(1);
    expect(removed[0].every((p) => p.startsWith(`${NEW}/`))).toBe(true);
    expect(deps.listFolder).not.toHaveBeenCalled();
  });

  it('cualquier otro fallo de la función → FAILED (el log solo lleva el código)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps } = fakeDeps({ resetRpc: vi.fn(async () => ({ ok: false as const, code: '23P01' })) });
    expect(await resetDemo(input, deps)).toEqual({ ok: false, code: 'FAILED' });
    expect(log).toHaveBeenCalledWith('[admin.demo]', '23P01');
  });

  it('si falla la limpieza de la demo anterior, la demo nueva vale igual (solo se registra)', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps } = fakeDeps({
      listFolder: vi.fn(async () => {
        throw new Error('list caído');
      }),
    });
    expect(await resetDemo(input, deps)).toEqual({ ok: true, restaurantId: NEW });
    expect(log).toHaveBeenCalledWith('[admin.demo] limpieza', 'CLEANUP_FAILED');
  });
});
```

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/demo/reset.test.ts`
Expected: FAIL (`Cannot find module './reset'`).

- [ ] **Step 3: Escribe el servicio**

Crea `src/lib/demo/reset.ts`:

```ts
import { type DemoData, generateDemo } from './generate';

/** Lo que el reinicio necesita de fuera (Supabase y el disco). Las que fallan, lanzan. */
export type DemoResetDeps = {
  currentDemoId(): Promise<string | null>;
  readAsset(file: string): Promise<Buffer>;
  upload(path: string, body: Buffer): Promise<void>;
  remove(paths: string[]): Promise<void>;
  /** Todas las fotos guardadas del restaurante: <id>/, <id>/gallery/ y <id>/dishes/. */
  listFolder(restaurantId: string): Promise<string[]>;
  resetRpc(data: DemoData, adminId: string): Promise<{ ok: true; id: string } | { ok: false; code: string }>;
};

export type DemoResetResult = { ok: true; restaurantId: string } | { ok: false; code: 'DEMO_SLUG_TAKEN' | 'UPLOAD_FAILED' | 'FAILED' };

export const DEMO_RESET_MESSAGES = {
  ok: 'Demo reiniciada con datos nuevos de hoy.',
  slugTaken: 'La dirección /demo la tiene otro restaurante. Cámbiale la dirección y vuelve a intentarlo.',
  failed: 'Algo ha fallado. Vuelve a intentarlo en un momento.',
  warning: 'Se borra la demo entera, también las reservas que haya hecho la gente, y se vuelve a crear con datos de hoy.',
} as const;

async function quietRemove(deps: DemoResetDeps, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await deps.remove(paths);
  } catch {
    console.error('[admin.demo] limpieza', 'REMOVE_FAILED');
  }
}

/**
 * Reinicia la demo: sube las fotos bajo el id nuevo, llama a reset_demo_restaurant (todo o nada) y, si sale
 * bien, borra la carpeta de la demo anterior. Si algo falla antes de la BD, no queda nada subido.
 */
export async function resetDemo(
  input: { today: string; restaurantId: string; adminId: string },
  deps: DemoResetDeps,
): Promise<DemoResetResult> {
  const previous = await deps.currentDemoId();
  const { data, photos } = generateDemo({ today: input.today, restaurantId: input.restaurantId });

  const uploaded: string[] = [];
  try {
    for (const p of photos) {
      await deps.upload(p.path, await deps.readAsset(p.file));
      uploaded.push(p.path);
    }
  } catch {
    console.error('[admin.demo]', 'UPLOAD_FAILED');
    await quietRemove(deps, uploaded);
    return { ok: false, code: 'UPLOAD_FAILED' };
  }

  const result = await deps.resetRpc(data, input.adminId);
  if (!result.ok) {
    console.error('[admin.demo]', result.code);
    await quietRemove(deps, uploaded);
    return { ok: false, code: result.code === 'DEMO_SLUG_TAKEN' ? 'DEMO_SLUG_TAKEN' : 'FAILED' };
  }

  if (previous && previous !== input.restaurantId) {
    try {
      await quietRemove(deps, await deps.listFolder(previous));
    } catch {
      console.error('[admin.demo] limpieza', 'CLEANUP_FAILED');
    }
  }
  return { ok: true, restaurantId: result.id };
}
```

- [ ] **Step 4: Ejecuta las pruebas y comprueba que pasan**

Run: `pnpm test:unit src/lib/demo/reset.test.ts`
Expected: PASS (6 pruebas).

- [ ] **Step 5: Escribe las dependencias reales**

Crea `src/lib/demo/storage.ts`:

```ts
import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { MEDIA_BUCKET } from '@/lib/media';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DemoResetDeps } from './reset';

/** Las fotos viven en el repositorio; next.config.ts las mete en la función de /admin (outputFileTracingIncludes). */
const ASSETS_DIR = path.join(process.cwd(), 'src/lib/demo/assets');

/** Supabase con la clave secreta (se salta RLS): solo para el reinicio, que ya ha comprobado que es FByte. */
export function demoResetDeps(): DemoResetDeps {
  const admin = createAdminClient();
  const bucket = admin.storage.from(MEDIA_BUCKET);
  return {
    async currentDemoId() {
      const { data, error } = await admin.from('restaurants').select('id').eq('is_demo', true).maybeSingle();
      if (error) throw new Error(error.code || 'SELECT');
      return (data?.id as string | undefined) ?? null;
    },
    readAsset: (file) => readFile(path.join(ASSETS_DIR, file)),
    async upload(objectPath, body) {
      const { error } = await bucket.upload(objectPath, body, { contentType: 'image/webp', upsert: true, cacheControl: '31536000' });
      if (error) throw new Error('UPLOAD');
    },
    async remove(paths) {
      const { error } = await bucket.remove(paths);
      if (error) throw new Error('REMOVE');
    },
    async listFolder(restaurantId) {
      const out: string[] = [];
      for (const dir of [restaurantId, `${restaurantId}/gallery`, `${restaurantId}/dishes`]) {
        const { data, error } = await bucket.list(dir, { limit: 1000 });
        if (error) throw new Error('LIST');
        // Las carpetas salen con id null: solo se borran archivos.
        for (const o of data ?? []) if (o.id) out.push(`${dir}/${o.name}`);
      }
      return out;
    },
    async resetRpc(data, adminId) {
      const { data: id, error } = await admin.rpc('reset_demo_restaurant', { p_data: data, p_admin: adminId });
      if (error) return { ok: false, code: error.message.includes('DEMO_SLUG_TAKEN') ? 'DEMO_SLUG_TAKEN' : error.code || 'RPC' };
      return { ok: true, id: id as string };
    },
  };
}
```

En `next.config.ts`, añade dentro de `nextConfig`, después de `experimental`:

```ts
  // El reinicio de la demo (acción de /admin) lee las fotos del disco: tienen que viajar con su función.
  outputFileTracingIncludes: {
    "/admin": ["./src/lib/demo/assets/**/*"],
  },
```

- [ ] **Step 6: Comprueba tipos, lint y que el build lleva las fotos**

```bash
pnpm typecheck
pnpm lint
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build
grep -c "src/lib/demo/assets/portada.webp" .next/server/app/admin/page.js.nft.json
```

Expected: sin errores; el `grep` da `1`. (`storage.ts` todavía no lo importa nadie; la Tarea 7 lo usa. Si el `grep` da `0` después de la Tarea 7, el problema es la clave de la ruta: compruébalo otra vez allí.)

- [ ] **Step 7: Commit**

```bash
git add src/lib/demo/reset.ts src/lib/demo/reset.test.ts src/lib/demo/storage.ts next.config.ts
git commit -m "Demo: servicio del reinicio (fotos, función y limpieza) y fotos en la función de /admin"
```

---

### Task 7: `/admin`: tarjeta de la demo, botón «Reiniciar la demo» y recuentos sin la demo

**Files:**
- Create: `src/app/admin/demo-actions.ts`, `src/app/admin/demo-actions.test.ts`, `src/components/admin/DemoCard.tsx`, `src/components/admin/DemoResetForm.tsx`, `src/components/admin/DemoCard.test.tsx`
- Modify: `src/app/admin/page.tsx`, `src/app/admin/page.test.tsx`

**Interfaces:**
- Consumes: Tarea 6 (`resetDemo`, `DEMO_RESET_MESSAGES`, `demoResetDeps`); Tarea 2 (`DEMO_SLUG`, `DEMO_TIMEZONE`); `@/lib/auth/guards` (`requirePlatformAdmin(): Promise<{ id: string; email: string }>`); `@/lib/schedule` (`todayInTimeZone(tz, now?)`); `@/lib/public/tags` (`PUBLIC_ALL_TAG`, `publicRestaurantTag`); `@/components/ui/*` (`Button`, `buttonClass`, `Card`, `NoticeBox`).
- Produces:
  - `DemoResetState = { status: 'idle' | 'ok' | 'error'; message: string }` y `resetDemoAction(prev: DemoResetState, fd: FormData): Promise<DemoResetState>` (server action).
  - `<DemoCard demo={{ id, createdAt } | null} />` (servidor) y `<DemoResetForm hasDemo />` (cliente).

Lee antes: `node_modules/next/dist/docs/01-app/02-guides/forms.md` (server actions con `useActionState`) y `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/updateTag.md`. Un archivo `'use server'` solo puede exportar funciones `async` (y tipos): los textos viven en `src/lib/demo/reset.ts`.

- [ ] **Step 1: Escribe las pruebas de la acción, que fallan**

Crea `src/app/admin/demo-actions.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guards', () => ({ requirePlatformAdmin: vi.fn(async () => ({ id: 'admin-1', email: 'soporte@fbyte.es' })) }));
vi.mock('@/lib/demo/storage', () => ({ demoResetDeps: vi.fn(() => ({})) }));
vi.mock('@/lib/demo/reset', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/demo/reset')>()),
  resetDemo: vi.fn(),
}));

const { revalidatePath, updateTag } = await import('next/cache');
const { requirePlatformAdmin } = await import('@/lib/auth/guards');
const { DEMO_RESET_MESSAGES, resetDemo } = await import('@/lib/demo/reset');
const { resetDemoAction } = await import('./demo-actions');

const idle = { status: 'idle' as const, message: '' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => {
  vi.useFakeTimers();
  // 23:30 UTC del 9 de noviembre = 00:30 del 10 en Madrid: la fecha es la de Madrid.
  vi.setSystemTime(new Date('2026-11-09T23:30:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('acción «Reiniciar la demo»', () => {
  it('reinicia con la fecha de Madrid, un id nuevo y quien pulsa; refresca la demo pública y /admin', async () => {
    vi.mocked(resetDemo).mockResolvedValueOnce({ ok: true, restaurantId: 'r-new' });
    expect(await resetDemoAction(idle, new FormData())).toEqual({ status: 'ok', message: DEMO_RESET_MESSAGES.ok });
    const [input] = vi.mocked(resetDemo).mock.calls[0];
    expect(input.today).toBe('2026-11-10');
    expect(input.restaurantId).toMatch(UUID);
    expect(input.adminId).toBe('admin-1');
    expect(updateTag).toHaveBeenCalledWith('public-restaurant:demo');
    expect(updateTag).toHaveBeenCalledWith('public-restaurants');
    expect(revalidatePath).toHaveBeenCalledWith('/admin');
  });

  it('DEMO_SLUG_TAKEN → lo explica y no refresca nada', async () => {
    vi.mocked(resetDemo).mockResolvedValueOnce({ ok: false, code: 'DEMO_SLUG_TAKEN' });
    expect(await resetDemoAction(idle, new FormData())).toEqual({ status: 'error', message: DEMO_RESET_MESSAGES.slugTaken });
    expect(updateTag).not.toHaveBeenCalled();
  });

  it('si algo lanza, mensaje genérico y log sin datos', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(resetDemo).mockRejectedValueOnce(new Error('select: 08006'));
    expect(await resetDemoAction(idle, new FormData())).toEqual({ status: 'error', message: DEMO_RESET_MESSAGES.failed });
    expect(log).toHaveBeenCalledWith('[admin.demo]', 'FAILED');
    log.mockRestore();
  });

  it('solo FByte: si el guardián corta, no se reinicia nada', async () => {
    vi.mocked(requirePlatformAdmin).mockRejectedValueOnce(new Error('NEXT_NOT_FOUND'));
    await expect(resetDemoAction(idle, new FormData())).rejects.toThrow('NEXT_NOT_FOUND');
    expect(resetDemo).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Ejecuta la prueba y comprueba que falla**

Run: `pnpm test:unit src/app/admin/demo-actions.test.ts`
Expected: FAIL (`Cannot find module './demo-actions'`).

- [ ] **Step 3: Escribe la acción**

Crea `src/app/admin/demo-actions.ts`:

```ts
'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath, updateTag } from 'next/cache';
import { requirePlatformAdmin } from '@/lib/auth/guards';
import { DEMO_SLUG, DEMO_TIMEZONE } from '@/lib/demo/content';
import { DEMO_RESET_MESSAGES, resetDemo } from '@/lib/demo/reset';
import { demoResetDeps } from '@/lib/demo/storage';
import { PUBLIC_ALL_TAG, publicRestaurantTag } from '@/lib/public/tags';
import { todayInTimeZone } from '@/lib/schedule';

export type DemoResetState = { status: 'idle' | 'ok' | 'error'; message: string };

/** Borra la demo y la vuelve a crear con los datos de hoy. Solo FByte. */
export async function resetDemoAction(_prev: DemoResetState, _fd: FormData): Promise<DemoResetState> {
  const user = await requirePlatformAdmin();
  let result: Awaited<ReturnType<typeof resetDemo>>;
  try {
    result = await resetDemo(
      { today: todayInTimeZone(DEMO_TIMEZONE), restaurantId: randomUUID(), adminId: user.id },
      demoResetDeps(),
    );
  } catch {
    console.error('[admin.demo]', 'FAILED');
    return { status: 'error', message: DEMO_RESET_MESSAGES.failed };
  }
  if (!result.ok) {
    return { status: 'error', message: result.code === 'DEMO_SLUG_TAKEN' ? DEMO_RESET_MESSAGES.slugTaken : DEMO_RESET_MESSAGES.failed };
  }
  // La mini-web, la carta y la reserva de /demo salen nuevas al momento.
  updateTag(publicRestaurantTag(DEMO_SLUG));
  updateTag(PUBLIC_ALL_TAG);
  revalidatePath('/admin');
  return { status: 'ok', message: DEMO_RESET_MESSAGES.ok };
}
```

Run: `pnpm test:unit src/app/admin/demo-actions.test.ts` → PASS (4 pruebas).

- [ ] **Step 4: Escribe las pruebas de la tarjeta, que fallan**

Crea `src/components/admin/DemoCard.test.tsx`:

```tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/admin/demo-actions', () => ({ resetDemoAction: vi.fn() }));
const { DemoCard } = await import('./DemoCard');

describe('tarjeta de la demo en /admin', () => {
  it('con demo: enlaces a /demo y a su panel, fecha del último reinicio y el botón (sin la confirmación todavía)', () => {
    const html = renderToStaticMarkup(<DemoCard demo={{ id: 'r-demo', createdAt: '2026-11-10T08:15:00Z' }} />);
    expect(html).toContain('Restaurante de demostración');
    expect(html).toMatch(/<a [^>]*href="\/demo"[^>]*>Ver la demo<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/panel\/r-demo"[^>]*>Abrir su panel<\/a>/);
    expect(html).toMatch(/Último reinicio: 10\/11\/2026, 0?9:15/);
    expect(html).toContain('>Reiniciar la demo</button>');
    expect(html).not.toContain('Sí, reiniciar la demo');
    expect(html).toContain('aria-live="polite"');
  });

  it('sin demo: lo dice y el botón la crea', () => {
    const html = renderToStaticMarkup(<DemoCard demo={null} />);
    expect(html).toContain('Todavía no hay demo. Créala con el botón.');
    expect(html).not.toContain('href="/demo"');
    expect(html).toContain('>Crear la demo</button>');
  });
});
```

Run: `pnpm test:unit src/components/admin/DemoCard.test.tsx` → FAIL (`Cannot find module './DemoCard'`).

- [ ] **Step 5: Escribe la tarjeta y la confirmación**

Crea `src/components/admin/DemoResetForm.tsx`:

```tsx
'use client';

import { useActionState, useState } from 'react';
import { type DemoResetState, resetDemoAction } from '@/app/admin/demo-actions';
import { Button, buttonClass } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/Notice';
import { DEMO_RESET_MESSAGES } from '@/lib/demo/reset';

const IDLE: DemoResetState = { status: 'idle', message: '' };

/** «Reiniciar la demo» en dos pasos: primero el aviso, luego el «sí». */
export function DemoResetForm({ hasDemo }: { hasDemo: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState(async (prev: DemoResetState, fd: FormData) => {
    const next = await resetDemoAction(prev, fd);
    if (next.status === 'ok') setConfirming(false);
    return next;
  }, IDLE);

  return (
    <div className="flex flex-col gap-4">
      {/* Siempre montada: los lectores de pantalla anuncian el resultado al cambiar. */}
      <div aria-live="polite">
        {state.status !== 'idle' && <NoticeBox tone={state.status === 'ok' ? 'success' : 'error'}>{state.message}</NoticeBox>}
      </div>
      {confirming ? (
        <form action={action} className="flex flex-col gap-3">
          <p className="font-medium">{DEMO_RESET_MESSAGES.warning}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              aria-disabled={pending}
              aria-busy={pending}
              onClick={(e) => {
                if (pending) e.preventDefault();
              }}
              className={buttonClass('danger')}
            >
              {pending ? 'Reiniciando…' : 'Sí, reiniciar la demo'}
            </button>
            <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
              No, déjala como está
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <Button type="button" variant="secondary" onClick={() => setConfirming(true)}>
            {hasDemo ? 'Reiniciar la demo' : 'Crear la demo'}
          </Button>
        </div>
      )}
    </div>
  );
}
```

Crea `src/components/admin/DemoCard.tsx`:

```tsx
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DEMO_RESTAURANT, DEMO_SLUG, DEMO_TIMEZONE } from '@/lib/demo/content';
import { DemoResetForm } from './DemoResetForm';

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', {
    timeZone: DEMO_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Tarjeta «Restaurante de demostración» de /admin. La fecha del último reinicio es la de alta de la demo. */
export function DemoCard({ demo }: { demo: { id: string; createdAt: string } | null }) {
  return (
    <Card>
      <h2 className="text-xl font-extrabold">Restaurante de demostración</h2>
      <p className="mt-1 text-muted">
        {DEMO_RESTAURANT.name}, en <span className="font-mono">/{DEMO_SLUG}</span>. Sirve para enseñar Mesa: los datos son inventados.
      </p>
      {demo ? (
        <>
          <p className="mt-3 text-sm">Último reinicio: {when(demo.createdAt)}</p>
          <p className="mt-3 flex flex-wrap gap-3">
            <Link href={`/${DEMO_SLUG}`} className={buttonClass('secondary')}>
              Ver la demo
            </Link>
            <Link href={`/panel/${demo.id}`} className={buttonClass('secondary')}>
              Abrir su panel
            </Link>
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm">Todavía no hay demo. Créala con el botón.</p>
      )}
      <div className="mt-5">
        <DemoResetForm hasDemo={demo !== null} />
      </div>
    </Card>
  );
}
```

Run: `pnpm test:unit src/components/admin/DemoCard.test.tsx` → PASS (2 pruebas). Si el formato de la hora no casa con la expresión regular, cambia la prueba (no el formato) a lo que pinte `toLocaleString`.

- [ ] **Step 6: Escribe las pruebas de /admin que fallan**

En `src/app/admin/page.test.tsx`:

1. Añade, justo después de `vi.mock('@/lib/auth/guards', …)`:

```ts
vi.mock('@/app/admin/demo-actions', () => ({ resetDemoAction: vi.fn() }));
```

2. Añade al final del archivo:

```ts
describe('la demo en /admin', () => {
  const demo = { id: 'r3', name: 'Casa Candela', slug: 'demo', status: 'active', created_at: '2026-11-10T08:15:00Z', is_demo: true };

  it('sale en la lista con la etiqueta «Demo», pero no cuenta en las tarjetas por estado', async () => {
    order.mockResolvedValueOnce({ data: [{ ...rows[0], is_demo: false }, { ...rows[1], is_demo: false }, demo], error: null });
    const html = await render();
    expect(html).toMatch(/>Casa Candela<\/span>[\s\S]*?>Demo<\/span>/);
    // Activos, en configuración y desactivados: 1, 1 y 0 (sin la demo, que también está activa).
    expect(html.match(/<p class="mt-3 text-4xl font-black">\d+<\/p>/g)).toEqual([
      '<p class="mt-3 text-4xl font-black">1</p>',
      '<p class="mt-3 text-4xl font-black">1</p>',
      '<p class="mt-3 text-4xl font-black">0</p>',
    ]);
  });

  it('la tarjeta de la demo enlaza a su panel; sin demo, invita a crearla', async () => {
    order.mockResolvedValueOnce({ data: [...rows, demo], error: null });
    expect(await render()).toMatch(/<a [^>]*href="\/panel\/r3"[^>]*>Abrir su panel<\/a>/);
    expect(await render()).toContain('Todavía no hay demo. Créala con el botón.');
  });
});
```

3. Para que `mockResolvedValueOnce` acepte filas con `is_demo`, cambia la declaración de `order` por:

```ts
const order = vi.fn(async (): Promise<{ data: Record<string, unknown>[]; error: null }> => ({ data: rows, error: null }));
```

Run: `pnpm test:unit src/app/admin/page.test.tsx` → FAIL (no sale «Demo»; los recuentos son 2, 1, 0).

- [ ] **Step 7: Cambia /admin**

En `src/app/admin/page.tsx`:

1. Imports: añade `import { DemoCard } from '@/components/admin/DemoCard';`.
2. `type Row = { id: string; name: string; slug: string; status: RestaurantStatus; created_at: string; is_demo: boolean };`
3. La lectura: `.select('id, name, slug, status, created_at, is_demo')`.
4. Sustituye `const count = …` por:

```ts
  const demo = rows.find((r) => r.is_demo) ?? null;
  // La demo no es un cliente: sale en la lista, pero no en los recuentos.
  const count = (s: RestaurantStatus) => rows.filter((r) => !r.is_demo && r.status === s).length;
```

5. Después de `<PlatformMetrics stats={metrics} />`:

```tsx
      <DemoCard demo={demo ? { id: demo.id, createdAt: demo.created_at } : null} />
```

6. En cada elemento de la lista, sustituye `<StatusBadge status={r.status} />` por:

```tsx
                <span className="flex items-center gap-2">
                  {r.is_demo && <span className="inline-flex rounded-full border-2 border-ink bg-peach px-3 py-0.5 text-xs font-bold text-ink">Demo</span>}
                  <StatusBadge status={r.status} />
                </span>
```

- [ ] **Step 8: Ejecuta las pruebas, tipos, lint y build**

```bash
pnpm test:unit src/app/admin src/components/admin
pnpm typecheck
pnpm lint
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build
grep -c "src/lib/demo/assets/portada.webp" .next/server/app/admin/page.js.nft.json
```

Expected: PASS (las 3 de antes y 2 nuevas en `page.test.tsx`, 4 en `demo-actions.test.ts`, 2 en `DemoCard.test.tsx`); sin errores; el `grep` da `1`.

- [ ] **Step 9: Commit**

```bash
git add src/app/admin src/components/admin
git commit -m "Admin: tarjeta de la demo con «Reiniciar la demo» en dos pasos; la demo no cuenta en los recuentos"
```

---

### Task 8: Páginas públicas de la demo: aviso en 6 idiomas, `noindex` y la portada en el sitemap

**Files:**
- Modify: `src/lib/public/restaurant-schema.ts`, `src/lib/public/restaurant-schema.test.ts`, `src/lib/public/fixtures.ts`, `src/lib/public/data.ts`, `src/lib/i18n/messages.ts`, `src/lib/i18n/messages.test.ts`, `src/components/public/PublicShell.tsx`, `src/lib/public/seo.ts`, `src/lib/public/seo.test.ts`, `src/app/[slug]/page.tsx`, `src/app/[slug]/menu/page.tsx`, `src/app/[slug]/reservar/page.tsx`, `src/app/sitemap.ts`, `src/app/sitemap.test.ts`
- Create: `src/app/[slug]/demo.test.tsx`

**Interfaces:**
- Consumes: Tarea 1 (`get_public_restaurant` devuelve `is_demo`; `list_public_slugs` y `list_public_menus` ya no la listan).
- Produces:
  - `PublicRestaurant.isDemo: boolean`.
  - `PublicMessages.demoBanner: string` (6 idiomas).
  - `demoRobots(r: Pick<PublicRestaurant, 'isDemo'>): Metadata['robots']` en `src/lib/public/seo.ts` (`{ index: false, follow: false }` o `undefined`).
  - La portada (`${site}/`) en `sitemap.xml`, la primera, con prioridad 1.

Lee antes: `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md` (campo `robots`).

Las páginas legales de la mini-web ya llevan `robots: { index: false }` y la del enlace de gestión `noindex, nofollow`: no se tocan. El aviso sale en todas porque todas usan `PublicShell`.

- [ ] **Step 1: Escribe las pruebas que fallan**

1. En `src/lib/public/restaurant-schema.test.ts`, dentro del primer `describe`, después de la prueba «convierte el JSON de la BD al formato de la app»:

```ts
  it('isDemo: true si la BD lo dice; false si no viene (datos cacheados de antes)', () => {
    const demo = parsePublicLookup({ ...raw, is_demo: true });
    expect(demo?.kind === 'restaurant' && demo.restaurant.isDemo).toBe(true);
    const plain = parsePublicLookup(raw);
    expect(plain?.kind === 'restaurant' && plain.restaurant.isDemo).toBe(false);
  });
```

2. En `src/lib/i18n/messages.test.ts`, al final del primer `describe` («mensajes de la mini-web»):

```ts
  it('el aviso de la demo, en los seis idiomas', () => {
    expect(LOCALES.map((l) => getMessages(l).demoBanner)).toEqual([
      'Restaurante de demostración: los datos son inventados.',
      'Demo restaurant: all the data is made up.',
      'Restaurant de demostració: les dades són inventades.',
      'Restaurant de démonstration : les données sont fictives.',
      'Demo-Restaurant: Alle Daten sind erfunden.',
      'Ristorante dimostrativo: i dati sono inventati.',
    ]);
  });
```

3. En `src/lib/public/seo.test.ts`, cambia el import a `import { demoRobots, languageAlternates, metaDescription, OG_LOCALE } from './seo';` y añade al final:

```ts
describe('demoRobots', () => {
  it('la demo no se indexa ni se siguen sus enlaces; un restaurante real, sin cambios', () => {
    expect(demoRobots({ isDemo: true })).toEqual({ index: false, follow: false });
    expect(demoRobots({ isDemo: false })).toBeUndefined();
  });
});
```

4. Crea `src/app/[slug]/demo.test.tsx`:

```tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'accept-language': 'es' }) }));
vi.mock('@/lib/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/env')>()),
  siteUrl: () => 'https://mesa.test',
}));
let restaurant: PublicRestaurant;
vi.mock('@/lib/public/data', () => ({
  getPublicRestaurant: vi.fn(async () => ({ kind: 'restaurant', restaurant })),
  getPublicMenu: vi.fn(async () => null),
  mediaUrl: (path: string) => `https://media.test/${path}`,
}));
vi.mock('@/lib/booking/data', () => ({ isBookingEnabled: vi.fn(async () => false), getPublicBookingDay: vi.fn(async () => null) }));
vi.mock('@/components/public/MenuViewCounter', () => ({ MenuViewCounter: () => null }));

const home = await import('./page');
const menu = await import('./menu/page');
const booking = await import('./reservar/page');

const props = (sp: Record<string, string> = {}) => ({ params: Promise.resolve({ slug: restaurant.slug }), searchParams: Promise.resolve(sp) });
const DEMO = { ...SAMPLE_RESTAURANT, slug: 'demo', name: 'Casa Candela', isDemo: true };

beforeEach(() => {
  restaurant = DEMO;
});

describe('páginas públicas de la demo', () => {
  it('mini-web, carta y reserva: noindex y nofollow', async () => {
    for (const page of [home, menu, booking]) {
      expect((await page.generateMetadata(props())).robots).toEqual({ index: false, follow: false });
    }
  });

  it('un restaurante real no cambia: sin robots', async () => {
    restaurant = SAMPLE_RESTAURANT;
    for (const page of [home, menu, booking]) {
      expect((await page.generateMetadata(props())).robots).toBeUndefined();
    }
  });

  it('la mini-web enseña el aviso en el idioma de la página; la de un restaurante real, no', async () => {
    const es = renderToStaticMarkup(await home.default(props()));
    expect(es).toContain('<p role="note" class="bg-peach px-4 py-2 text-center text-sm font-bold text-ink">Restaurante de demostración: los datos son inventados.</p>');
    expect(renderToStaticMarkup(await home.default(props({ lang: 'en' })))).toContain('Demo restaurant: all the data is made up.');
    restaurant = SAMPLE_RESTAURANT;
    expect(renderToStaticMarkup(await home.default(props()))).not.toContain('role="note"');
  });
});
```

Si la mini-web pide algún mock más para pintarse (lo dirá el error), cópialo de `src/app/[slug]/menu/page.test.tsx`; no cambies la página para la prueba.

5. En `src/app/sitemap.test.ts`, las dos pruebas que hay esperan las URLs sin la portada: pon `'https://mesa.test/'` la primera en las dos listas. Y añade:

```ts
  it('la portada va la primera, con prioridad 1, aunque no haya restaurantes', async () => {
    const { getPublicSlugs } = await import('@/lib/public/data');
    vi.mocked(getPublicSlugs).mockResolvedValueOnce([]);
    vi.mocked(getPublicMenuSlugs).mockResolvedValueOnce([]);
    expect(await sitemap()).toEqual([{ url: 'https://mesa.test/', changeFrequency: 'monthly', priority: 1 }]);
  });
```

- [ ] **Step 2: Ejecuta las pruebas y comprueba que fallan**

Run: `pnpm test:unit src/lib/public src/lib/i18n src/app/[slug]/demo.test.tsx src/app/sitemap.test.ts`
Expected: FAIL (`isDemo` no existe, `demoBanner` no existe, `demoRobots` no se exporta, sin robots, sin portada en el sitemap).

- [ ] **Step 3: `isDemo` en los datos públicos**

En `src/lib/public/restaurant-schema.ts`, dentro de `z.object({ … })`, después de `exceptions: z.array(exception),`:

```ts
    // Lo añade la migración del Hito 6A; los datos cacheados de antes no lo traen.
    is_demo: z.boolean().default(false),
```

y en el `transform`, después de `exceptions: r.exceptions,`:

```ts
    isDemo: r.is_demo,
```

En `src/lib/public/fixtures.ts`, después de `taxId: 'B12345674',`: `isDemo: false,`.

En `src/lib/public/data.ts`: `const CACHE_VERSION = 'v2';` (cambia la forma de lo cacheado).

Run: `pnpm typecheck`. Si algún otro archivo construye un `PublicRestaurant` a mano (pruebas incluidas), añádele `isDemo: false`.

- [ ] **Step 4: El aviso en los seis idiomas y en `PublicShell`**

En `src/lib/i18n/messages.ts`:

1. En el tipo `PublicMessages`, después de `closePhoto: string;`:

```ts
  /** Hito 6A: aviso en todas las páginas públicas del restaurante de demostración. */
  demoBanner: string;
```

2. En cada idioma, después de su línea `closePhoto`:

| Idioma | Después de | Añade |
| --- | --- | --- |
| `es` | `closePhoto: 'Cerrar',` | `demoBanner: 'Restaurante de demostración: los datos son inventados.',` |
| `en` | `closePhoto: 'Close',` | `demoBanner: 'Demo restaurant: all the data is made up.',` |
| `ca` | `closePhoto: 'Tanca',` | `demoBanner: 'Restaurant de demostració: les dades són inventades.',` |
| `fr` | `closePhoto: 'Fermer',` | `demoBanner: 'Restaurant de démonstration : les données sont fictives.',` |
| `de` | `closePhoto: 'Schließen',` | `demoBanner: 'Demo-Restaurant: Alle Daten sind erfunden.',` |
| `it` | `closePhoto: 'Chiudi',` | `demoBanner: 'Ristorante dimostrativo: i dati sono inventati.',` |

En `src/components/public/PublicShell.tsx`, justo antes de `{children}`:

```tsx
      {restaurant.isDemo && (
        <p role="note" className="bg-peach px-4 py-2 text-center text-sm font-bold text-ink">
          {m.demoBanner}
        </p>
      )}
```

- [ ] **Step 5: `noindex` de la demo**

En `src/lib/public/seo.ts`, añade el import `import type { Metadata } from 'next';` y al final:

```ts
/** La demo no es un restaurante de verdad: ni se indexa ni se siguen sus enlaces. */
export function demoRobots(r: Pick<PublicRestaurant, 'isDemo'>): Metadata['robots'] {
  return r.isDemo ? { index: false, follow: false } : undefined;
}
```

En `src/app/[slug]/page.tsx` y `src/app/[slug]/menu/page.tsx`, añade `demoRobots` al import de `@/lib/public/seo` y, en el objeto que devuelve `generateMetadata`, después de `description…,`:

```ts
    robots: demoRobots(r),
```

En `src/app/[slug]/reservar/page.tsx`, el import pasa a `import { demoRobots, languageAlternates, publicUrl } from '@/lib/public/seo';` y, en el objeto de `generateMetadata`, después de `title: …,`: `robots: demoRobots(r),`.

- [ ] **Step 6: La portada en el sitemap**

En `src/app/sitemap.ts`, el `return [` empieza con:

```ts
    // La portada (página de venta) sí se indexa.
    { url: `${site}/`, changeFrequency: 'monthly' as const, priority: 1 },
```

- [ ] **Step 7: Ejecuta las pruebas**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
```

Expected: PASS (7 pruebas nuevas: 1 en `restaurant-schema.test.ts`, 1 en `messages.test.ts`, 1 en `seo.test.ts`, 3 en `demo.test.tsx`, 1 en `sitemap.test.ts`); el resto sigue pasando.

- [ ] **Step 8: Commit**

```bash
git add src/lib/public src/lib/i18n src/components/public/PublicShell.tsx src/app/[slug] src/app/sitemap.ts src/app/sitemap.test.ts
git commit -m "Mini-web: aviso de la demo en 6 idiomas, noindex de la demo y la portada en el sitemap"
```

---

### Task 9: Portada: página de venta con contacto por WhatsApp y email

**Files:**
- Modify: `src/config/brand.ts`, `src/app/page.tsx`
- Create: `src/lib/landing/content.ts`, `src/lib/landing/contact.ts`, `src/lib/landing/contact.test.ts`, `src/lib/landing/shots.ts`, `src/components/landing/ContactButtons.tsx`, `src/app/page.test.tsx`

**Interfaces:**
- Consumes: `BRAND` (`src/config/brand.ts`); `@/components/brand/Logo` (`<Logo />`); `@/components/ui/Button` (`buttonClass`).
- Produces:
  - `BRAND.contact: { whatsapp: string; email: string }` (vacíos; los rellena el usuario).
  - `LANDING` (todos los textos) en `content.ts`.
  - `whatsappHref(phone, text): string | null`, `mailtoHref(email, subject): string | null`, `ContactLink = { kind: 'whatsapp' | 'email'; label: string; href: string }`, `contactLinks(contact): ContactLink[]` en `contact.ts`.
  - `LandingShot = { src: string; alt: string; width: number; height: number; device: 'desktop' | 'mobile' }`, `LANDING_SHOTS: readonly LandingShot[]` (vacío), `LANDING_OG: { src: string; width: number; height: number } | null` (null) en `shots.ts` (los rellena la Tarea 12).
  - `<ContactButtons links />`.

Lee antes: `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md` (`metadataBase`, `openGraph`, `alternates`). La portada es estática: **no** llames a `siteUrl()` (exige las variables del servidor y rompería `pnpm build`); lee `process.env.NEXT_PUBLIC_SITE_URL`, que Next mete en el build.

- [ ] **Step 1: Escribe las pruebas de los enlaces, que fallan**

Crea `src/lib/landing/contact.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { contactLinks, mailtoHref, whatsappHref } from './contact';

describe('enlaces de contacto de la portada', () => {
  it('WhatsApp: solo cifras; un móvil español sin prefijo lleva el 34; el mensaje va codificado', () => {
    expect(whatsappHref('+34 600 00 00 00', 'Hola, ¿qué tal?')).toBe('https://wa.me/34600000000?text=Hola%2C%20%C2%BFqu%C3%A9%20tal%3F');
    expect(whatsappHref('600000000', 'Hola')).toBe('https://wa.me/34600000000?text=Hola');
    expect(whatsappHref('', 'Hola')).toBeNull();
    expect(whatsappHref('12345', 'Hola')).toBeNull();
  });

  it('email: mailto con el asunto codificado; si no es un email, nada', () => {
    expect(mailtoHref(' hola@fbytesolutions.com ', 'Quiero saber más')).toBe('mailto:hola@fbytesolutions.com?subject=Quiero%20saber%20m%C3%A1s');
    expect(mailtoHref('', 'x')).toBeNull();
    expect(mailtoHref('hola@', 'x')).toBeNull();
  });

  it('con los dos datos, primero WhatsApp y luego el email, con sus textos', () => {
    expect(contactLinks({ whatsapp: '600000000', email: 'hola@fbytesolutions.com' })).toEqual([
      { kind: 'whatsapp', label: 'Escríbenos por WhatsApp', href: 'https://wa.me/34600000000?text=Hola%2C%20me%20interesa%20Mesa%20para%20mi%20restaurante.' },
      { kind: 'email', label: 'Escríbenos un email', href: 'mailto:hola@fbytesolutions.com?subject=Quiero%20saber%20m%C3%A1s%20de%20Mesa' },
    ]);
  });

  it('un dato vacío no da enlace; los dos vacíos, ninguno', () => {
    expect(contactLinks({ whatsapp: '', email: 'hola@fbytesolutions.com' }).map((l) => l.kind)).toEqual(['email']);
    expect(contactLinks({ whatsapp: '600000000', email: '' }).map((l) => l.kind)).toEqual(['whatsapp']);
    expect(contactLinks({ whatsapp: '', email: '' })).toEqual([]);
  });
});
```

Run: `pnpm test:unit src/lib/landing` → FAIL (`Cannot find module './contact'`).

- [ ] **Step 2: Escribe los textos, los enlaces y las capturas (vacías)**

En `src/config/brand.ts`, después de `poweredBy: …,`:

```ts
  /**
   * Contacto comercial de la portada (no son secretos). Vacío = su botón no sale; los dos vacíos = sin sección de
   * contacto. WhatsApp: el móvil, con o sin +34 (p. ej. '600 000 000').
   */
  contact: {
    whatsapp: '',
    email: '',
  },
```

Crea `src/lib/landing/content.ts`:

```ts
import { BRAND } from '@/config/brand';

/** Todos los textos de la portada (página de venta). Sin precios, sin cifras inventadas, sin promesas que Mesa no cumpla. */
export const LANDING = {
  title: `${BRAND.productName} · Reservas, carta digital y la web de tu restaurante`,
  description:
    'Reservas online y por teléfono, carta digital con QR y alérgenos y la web de tu restaurante, en un solo panel. De FByte Solutions.',
  hero: {
    title: 'Tu restaurante, en un solo panel.',
    text: 'Reservas online y por teléfono, carta digital con QR y una web para tu local. Todo junto, en un panel pensado para el día a día de un restaurante.',
    demo: 'Ver la demo',
    contact: 'Escríbenos',
    login: 'Entrar al panel',
  },
  features: {
    title: 'Lo que hace Mesa',
    items: [
      { title: 'Tu mini-web', text: 'Una página para tu restaurante con fotos, horario, mapa y contacto. En varios idiomas y preparada para Google.' },
      { title: 'Carta digital con QR', text: 'Tus platos con precios, fotos y los 14 alérgenos, en varios idiomas. La cambias desde el móvil y el QR de las mesas sigue valiendo.' },
      { title: 'Reservas online y por teléfono', text: 'Tus clientes reservan desde tu web y tú apuntas las llamadas en el mismo panel. Una sola agenda, con las mesas asignadas.' },
      { title: 'Tus clientes, ordenados', text: 'Cada cliente con su historial de visitas y sus notas. Sabes quién es de la casa y quién suele fallar.' },
      { title: 'Estadísticas claras', text: 'Cuántas reservas entran, de dónde vienen y cuánta gente mira tu carta.' },
      { title: 'RGPD resuelto', text: 'La información de privacidad y el permiso para enviar novedades, ya preparados para tus clientes.' },
    ],
  },
  shots: { title: 'Así se ve' },
  steps: {
    title: 'Cómo empezar',
    items: [
      { title: 'Hablamos', text: 'Nos cuentas cómo funciona tu restaurante y te enseñamos Mesa con la demo.' },
      { title: 'Lo dejamos listo', text: 'Cargamos contigo tu carta, tu horario y tus mesas.' },
      { title: 'Empiezas a recibir reservas', text: 'Pones el QR en las mesas y el enlace en Google y en tus redes. Y a funcionar.' },
    ],
  },
  contact: {
    title: '¿Hablamos?',
    text: 'Cuéntanos qué necesita tu restaurante y te respondemos lo antes posible.',
    whatsappLabel: 'Escríbenos por WhatsApp',
    emailLabel: 'Escríbenos un email',
    whatsappMessage: `Hola, me interesa ${BRAND.productName} para mi restaurante.`,
    emailSubject: `Quiero saber más de ${BRAND.productName}`,
  },
  footer: { legal: 'Aviso legal', privacy: 'Privacidad', cookies: 'Cookies' },
} as const;
```

Crea `src/lib/landing/contact.ts`:

```ts
import { LANDING } from './content';

export type ContactLink = { kind: 'whatsapp' | 'email'; label: string; href: string };

/** wa.me con el mensaje ya escrito. Un móvil español de 9 cifras sin prefijo lleva el 34. */
export function whatsappHref(phone: string, text: string): string | null {
  const digits = phone.replace(/\D/g, '');
  const full = digits.length === 9 ? `34${digits}` : digits;
  if (full.length < 10) return null;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function mailtoHref(email: string, subject: string): string | null {
  const clean = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
  return `mailto:${clean}?subject=${encodeURIComponent(subject)}`;
}

/** Los botones de contacto que salen: sin dato, sin botón. */
export function contactLinks(contact: { whatsapp: string; email: string }): ContactLink[] {
  const c = LANDING.contact;
  const out: ContactLink[] = [];
  const wa = whatsappHref(contact.whatsapp, c.whatsappMessage);
  if (wa) out.push({ kind: 'whatsapp', label: c.whatsappLabel, href: wa });
  const mail = mailtoHref(contact.email, c.emailSubject);
  if (mail) out.push({ kind: 'email', label: c.emailLabel, href: mail });
  return out;
}
```

Crea `src/lib/landing/shots.ts`:

```ts
/** Capturas de la portada (en public/landing/). Las rellena `pnpm screenshots` (Tarea 12); vacío = sin sección. */
export type LandingShot = { src: string; alt: string; width: number; height: number; device: 'desktop' | 'mobile' };

export const LANDING_SHOTS: readonly LandingShot[] = [];

/** Imagen para redes (1200×630). null = sin imagen. */
export const LANDING_OG: { src: string; width: number; height: number } | null = null;
```

Run: `pnpm test:unit src/lib/landing` → PASS (4 pruebas).

- [ ] **Step 3: Escribe las pruebas de la portada, que fallan**

Crea `src/app/page.test.tsx`:

```tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/config/brand', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/config/brand')>();
  return { BRAND: { ...real.BRAND, contact: { whatsapp: '', email: '' } } };
});

const { BRAND } = await import('@/config/brand');
const { default: Home, generateMetadata } = await import('./page');
const contact = BRAND.contact as { whatsapp: string; email: string };
const render = () => renderToStaticMarkup(<Home />);

afterEach(() => {
  contact.whatsapp = '';
  contact.email = '';
  vi.unstubAllEnvs();
});

describe('portada', () => {
  it('con WhatsApp y email: titular con «Ver la demo» y «Escríbenos», seis funciones, tres pasos y los dos botones', () => {
    contact.whatsapp = '600000000';
    contact.email = 'hola@fbytesolutions.com';
    const html = render();
    expect(html).toContain('<h1');
    expect(html).toContain('Tu restaurante, en un solo panel.');
    expect(html).toMatch(/<a [^>]*href="\/demo"[^>]*>Ver la demo<\/a>/);
    expect(html).toMatch(/<a [^>]*href="#contacto"[^>]*>Escríbenos<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/login"[^>]*>Entrar al panel<\/a>/);
    expect(html.match(/<h3/g)).toHaveLength(9);
    expect(html).toContain('id="contacto"');
    expect(html).toContain('href="https://wa.me/34600000000?text=Hola%2C%20me%20interesa%20Mesa%20para%20mi%20restaurante."');
    expect(html).toContain('href="mailto:hola@fbytesolutions.com?subject=Quiero%20saber%20m%C3%A1s%20de%20Mesa"');
    expect(html).toMatch(/<a [^>]*href="\/legal\/aviso-legal"[^>]*>Aviso legal<\/a>/);
  });

  it('sin datos de contacto: ni «Escríbenos» ni sección de contacto', () => {
    const html = render();
    expect(html).not.toContain('Escríbenos');
    expect(html).not.toContain('id="contacto"');
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('mailto:');
    expect(html).toContain('Ver la demo');
  });

  it('solo con email: su botón y «Escríbenos», sin WhatsApp; sin capturas, sin la sección «Así se ve»', () => {
    contact.email = 'hola@fbytesolutions.com';
    const html = render();
    expect(html).toContain('mailto:hola@fbytesolutions.com');
    expect(html).not.toContain('wa.me');
    expect(html).toContain('>Escríbenos</a>');
    expect(html).not.toContain('Así se ve');
  });

  it('metadatos: título, descripción, canónica y base con NEXT_PUBLIC_SITE_URL; sin imagen hasta tener capturas', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://mesa.fbytesolutions.com');
    const m = await generateMetadata();
    expect(m.title).toEqual({ absolute: 'Mesa · Reservas, carta digital y la web de tu restaurante' });
    expect(m.description).toMatch(/^Reservas online y por teléfono/);
    expect(m.metadataBase?.toString()).toBe('https://mesa.fbytesolutions.com/');
    expect(m.alternates?.canonical).toBe('/');
    expect(m.robots).toBeUndefined();
    expect(m.openGraph).toMatchObject({ type: 'website', locale: 'es_ES', url: '/' });
    expect((m.openGraph as { images?: unknown }).images).toBeUndefined();
  });
});
```

(Los 9 `<h3>`: seis funciones y tres pasos.)

Run: `pnpm test:unit src/app/page.test.tsx` → FAIL (la portada de ahora no tiene esas secciones ni `generateMetadata`).

- [ ] **Step 4: Escribe los botones y la portada**

Crea `src/components/landing/ContactButtons.tsx`:

```tsx
import { buttonClass } from '@/components/ui/Button';
import type { ContactLink } from '@/lib/landing/contact';

/** WhatsApp (naranja, texto ink) y email (secundario). */
export function ContactButtons({ links }: { links: ContactLink[] }) {
  return (
    <p className="flex flex-wrap gap-3">
      {links.map((l) =>
        l.kind === 'whatsapp' ? (
          <a key={l.kind} href={l.href} target="_blank" rel="noopener noreferrer" className={buttonClass('primary')}>
            {l.label}
          </a>
        ) : (
          <a key={l.kind} href={l.href} className={buttonClass('secondary')}>
            {l.label}
          </a>
        ),
      )}
    </p>
  );
}
```

Sustituye entero `src/app/page.tsx`:

```tsx
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';
import { ContactButtons } from '@/components/landing/ContactButtons';
import { buttonClass } from '@/components/ui/Button';
import { BRAND } from '@/config/brand';
import { contactLinks } from '@/lib/landing/contact';
import { LANDING } from '@/lib/landing/content';
import { LANDING_OG, LANDING_SHOTS } from '@/lib/landing/shots';

export async function generateMetadata(): Promise<Metadata> {
  // NEXT_PUBLIC_SITE_URL entra en el build; sin ella (pruebas, build local), las URLs quedan relativas.
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  return {
    title: { absolute: LANDING.title },
    description: LANDING.description,
    metadataBase: site ? new URL(site) : undefined,
    alternates: { canonical: '/' },
    openGraph: {
      type: 'website',
      locale: 'es_ES',
      url: '/',
      siteName: BRAND.productName,
      title: LANDING.title,
      description: LANDING.description,
      images: LANDING_OG ? [{ url: LANDING_OG.src, width: LANDING_OG.width, height: LANDING_OG.height, alt: LANDING.hero.title }] : undefined,
    },
    twitter: { card: LANDING_OG ? 'summary_large_image' : 'summary' },
  };
}

const section = 'mx-auto w-full max-w-5xl px-4';

export default function Home() {
  const links = contactLinks(BRAND.contact);
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className={`${section} flex items-center justify-between gap-4 py-6`}>
        <Logo />
        <Link href="/login" className={buttonClass('secondary')}>
          {LANDING.hero.login}
        </Link>
      </header>

      <main className="flex flex-col gap-20 pb-20">
        <section className={`${section} flex flex-col gap-6 pt-10`}>
          <h1 className="max-w-3xl text-4xl font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-6xl" style={{ fontStretch: '108%' }}>
            {LANDING.hero.title}
          </h1>
          <p className="max-w-2xl text-lg text-muted">{LANDING.hero.text}</p>
          <p className="flex flex-wrap gap-3">
            <Link href="/demo" className={buttonClass('primary')}>
              {LANDING.hero.demo}
            </Link>
            {links.length > 0 && (
              <a href="#contacto" className={buttonClass('secondary')}>
                {LANDING.hero.contact}
              </a>
            )}
          </p>
        </section>

        <section className={section} aria-labelledby="funciones">
          <h2 id="funciones" className="text-3xl font-extrabold tracking-tight">
            {LANDING.features.title}
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LANDING.features.items.map((f) => (
              <li key={f.title} className="rounded-[6px_18px_18px_18px] border-[3px] border-ink bg-white p-6">
                <h3 className="text-lg font-extrabold">{f.title}</h3>
                <p className="mt-2 text-muted">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {LANDING_SHOTS.length > 0 && (
          <section className={section} aria-labelledby="capturas">
            <h2 id="capturas" className="text-3xl font-extrabold tracking-tight">
              {LANDING.shots.title}
            </h2>
            <div className="mt-8 flex flex-wrap items-end gap-6">
              {LANDING_SHOTS.map((s) => (
                <figure key={s.src} className={s.device === 'mobile' ? 'w-[220px]' : 'w-full md:w-[calc(50%-12px)]'}>
                  <Image src={s.src} alt={s.alt} width={s.width} height={s.height} className="h-auto w-full rounded-[6px] border-[3px] border-ink" />
                </figure>
              ))}
            </div>
          </section>
        )}

        <section className={section} aria-labelledby="pasos">
          <h2 id="pasos" className="text-3xl font-extrabold tracking-tight">
            {LANDING.steps.title}
          </h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {LANDING.steps.items.map((s, i) => (
              <li key={s.title} className="flex flex-col gap-2">
                <span aria-hidden="true" className="text-4xl font-black text-navy">
                  {i + 1}
                </span>
                <h3 className="text-lg font-extrabold">{s.title}</h3>
                <p className="text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {links.length > 0 && (
          <section id="contacto" className={section} aria-labelledby="contacto-titulo">
            <div className="rounded-[6px_18px_18px_18px] border-[3px] border-ink bg-peach p-8">
              <h2 id="contacto-titulo" className="text-3xl font-extrabold tracking-tight">
                {LANDING.contact.title}
              </h2>
              <p className="mt-2 mb-6 text-lg">{LANDING.contact.text}</p>
              <ContactButtons links={links} />
            </div>
          </section>
        )}
      </main>

      <footer className={`${section} flex flex-wrap items-center justify-between gap-4 border-t-2 border-ink/15 py-8 text-sm text-muted`}>
        <a href={BRAND.companyUrl} className="hover:underline">
          {BRAND.company}
        </a>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/legal/aviso-legal" className="hover:underline">
            {LANDING.footer.legal}
          </Link>
          <Link href="/legal/privacidad" className="hover:underline">
            {LANDING.footer.privacy}
          </Link>
          <Link href="/legal/cookies" className="hover:underline">
            {LANDING.footer.cookies}
          </Link>
        </p>
      </footer>
    </div>
  );
}
```

- [ ] **Step 5: Ejecuta las pruebas, tipos, lint y build**

```bash
pnpm test:unit src/lib/landing src/app/page.test.tsx
pnpm typecheck
pnpm lint
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build
```

Expected: PASS (4 + 4 pruebas nuevas); el build termina y `/` sale como estática (`○ /`).

Mira la portada con Playwright a 390 px y a 1280 px (`pnpm dev`, con `BRAND.contact` relleno solo en tu copia de trabajo, sin hacer commit de eso): sin desbordes horizontales, foco visible en los botones, el naranja con texto oscuro.

- [ ] **Step 6: Commit**

```bash
git add src/config/brand.ts src/lib/landing src/components/landing src/app/page.tsx src/app/page.test.tsx
git commit -m "Portada: página de venta con la demo, seis funciones, tres pasos y contacto por WhatsApp y email"
```

---

### Task 10: Montaje de las E2E (configuración, variables, datos de cada prueba y prueba de humo)

> Necesita los prerrequisitos 3, 4 y 5 (proyecto de desarrollo con las migraciones, `.env.e2e` y red). Sin ellos, el subagente escribe los archivos, comprueba `pnpm typecheck` y `pnpm lint`, y deja la ejecución para el controlador.

**Files:**
- Create: `playwright.config.ts`, `.env.e2e.example`, `e2e/support/env.ts`, `e2e/support/world.ts`, `e2e/support/panel.ts`, `e2e/smoke.spec.ts`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: `@supabase/supabase-js` (`createClient`, `auth.admin.createUser/deleteUser/listUsers`, `from().insert/update/delete/select`, `rpc`); `@/lib/legal/dpa` (`DPA_VERSION`); `@/lib/reservations/time` (`zonedTimeToUtc(date, minute, tz): number`); las claves de prueba de Turnstile de `src/lib/env.ts` (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`).
- Produces:
  - `e2eEnv(): E2EEnv` — carga `.env.e2e`, comprueba que están las variables, **se niega a seguir con el proyecto de producción**, prepara `process.env` para el servidor.
  - `createWorld(opts?: { adminIsPlatformAdmin?: boolean }): Promise<World>` con `World = { prefix: string; slug: string; restaurantId: string; dishId: string; admin: { id: string; email: string; password: string }; db: SupabaseClient; createOnlineReservation(input: { date: string; minute: number; party: number }): Promise<{ id: string; token: string }>; reservations(): Promise<Record<string, unknown>[]>; cleanup(): Promise<void> }`.
  - `madridDate(daysAhead: number): string` (`AAAA-MM-DD` en Madrid).
  - `login(page: Page, email: string, password: string): Promise<void>` en `panel.ts`.

Lee antes: la guía de Playwright de `webServer` y `projects` (Context7, `/microsoft/playwright`, versión 1.63.0) y la decisión 17 de este plan. Dos cosas del entorno:
- `next start` corre con `NODE_ENV=production`, así que la app se comporta como un despliegue: hacen falta `MANAGE_TOKEN_SECRET` (32+ caracteres) y las claves de Turnstile puestas a mano (las de prueba), y sin `RESEND_API_KEY` los emails no salen (se registra `[email] falta RESEND_API_KEY`, y está bien). `RESEND_API_KEY` se pone vacía a propósito: así Next no coge la de `.env.local` si la hubiera.
- Un administrador de restaurante, en producción, no ve el enlace de la invitación (`canShowInviteLink`); FByte sí. Por eso la prueba de invitar usa un administrador que también es de FByte (`adminIsPlatformAdmin: true`).

- [ ] **Step 1: Variables**

Crea `.env.e2e.example`:

```bash
# Copia este archivo a .env.e2e (no se sube: lo cubre .env* en .gitignore) y rellénalo con el proyecto
# Supabase de DESARROLLO (mesa-restaurantes-dev). Nunca con el de producción: las E2E se niegan a arrancar.
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
# 32 caracteres o más, inventados (solo sirve para los enlaces de las reservas de prueba).
MANAGE_TOKEN_SECRET=
# Cuenta de FByte del proyecto de desarrollo (pnpm admin:create). Solo para pnpm screenshots.
E2E_ADMIN_EMAIL=
E2E_ADMIN_PASSWORD=
```

En `.gitignore`, justo después de `!.env.example`, añade `!.env.e2e.example`. Comprueba que `git check-ignore .env.e2e` imprime `.env.e2e` y que `git check-ignore .env.e2e.example` no imprime nada.

Crea `e2e/support/env.ts`:

```ts
import { existsSync } from 'node:fs';

/** El proyecto de producción. Las E2E crean y borran datos: nunca contra él. */
const PRODUCTION_REF = 'mxwrxzahchirzzoexgta';
const TURNSTILE_TEST_SITE_KEY = '1x00000000000000000000AA';
const TURNSTILE_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';
export const E2E_PORT = 3100;
export const E2E_SITE_URL = `http://localhost:${E2E_PORT}`;

export type E2EEnv = { supabaseUrl: string; secretKey: string; manageTokenSecret: string };

/** Carga .env.e2e, comprueba las variables y deja process.env listo para `next build` + `next start`. */
export function e2eEnv(): E2EEnv {
  if (existsSync('.env.e2e')) process.loadEnvFile('.env.e2e');
  const required = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'MANAGE_TOKEN_SECRET'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) throw new Error(`Faltan en .env.e2e: ${missing.join(', ')}. Copia .env.e2e.example.`);
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
  if (supabaseUrl.includes(PRODUCTION_REF)) {
    throw new Error('Las E2E nunca van contra producción: NEXT_PUBLIC_SUPABASE_URL es el proyecto de producción.');
  }
  const manageTokenSecret = process.env.MANAGE_TOKEN_SECRET as string;
  if (manageTokenSecret.length < 32) throw new Error('MANAGE_TOKEN_SECRET tiene que tener 32 caracteres o más.');
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: E2E_SITE_URL,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: TURNSTILE_TEST_SITE_KEY,
    TURNSTILE_SECRET_KEY: TURNSTILE_TEST_SECRET_KEY,
    // Vacía a propósito: sin clave de Resend no sale ningún email (y Next no coge la de .env.local).
    RESEND_API_KEY: '',
  });
  return { supabaseUrl, secretKey: process.env.SUPABASE_SECRET_KEY as string, manageTokenSecret };
}
```

- [ ] **Step 2: Configuración de Playwright**

Crea `playwright.config.ts`:

```ts
import { defineConfig, devices } from '@playwright/test';
import { E2E_PORT, E2E_SITE_URL, e2eEnv } from './e2e/support/env';

e2eEnv();

// En el contenedor de Claude Code el navegador sale por el proxy (y Node, con NODE_USE_ENV_PROXY=1).
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const serverEnv = Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined));

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: { baseURL: E2E_SITE_URL, locale: 'es-ES', timezoneId: 'Europe/Madrid', trace: 'off', proxy },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm build && pnpm start -p ${E2E_PORT}`,
    url: `${E2E_SITE_URL}/login`,
    timeout: 300_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    env: serverEnv,
  },
});
```

- [ ] **Step 3: Datos de cada prueba y entrar al panel**

Crea `e2e/support/world.ts`:

```ts
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DPA_VERSION } from '@/lib/legal/dpa';
import { zonedTimeToUtc } from '@/lib/reservations/time';
import { e2eEnv } from './env';

const TZ = 'Europe/Madrid';

export type World = {
  prefix: string;
  slug: string;
  restaurantId: string;
  dishId: string;
  admin: { id: string; email: string; password: string };
  db: SupabaseClient;
  /** Reserva online hecha con la misma función que usa la web; devuelve su id y el token del enlace (como el email). */
  createOnlineReservation(input: { date: string; minute: number; party: number }): Promise<{ id: string; token: string }>;
  reservations(): Promise<Record<string, unknown>[]>;
  cleanup(): Promise<void>;
};

/** 'e2e-' + 8 letras: el slug del restaurante y el principio de los emails de sus usuarios. */
function randomPrefix(): string {
  return `e2e-${[...randomBytes(8)].map((b) => 'abcdefghijklmnopqrstuvwxyz'[b % 26]).join('')}`;
}

/** Fecha de Madrid dentro de `daysAhead` días (AAAA-MM-DD). */
export function madridDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function must<T>(label: string, res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`${label}: ${res.error.message}`);
  return res.data;
}

/**
 * Restaurante publicado `e2e-<8 letras>` con horario todos los días (comida 13:00–16:00 y cena 20:00–23:30), una
 * zona con 6 mesas, una carta con «Croquetas E2E» a 8,50 € y su administrador con contraseña.
 */
export async function createWorld(opts: { adminIsPlatformAdmin?: boolean } = {}): Promise<World> {
  const env = e2eEnv();
  const db = createClient(env.supabaseUrl, env.secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const prefix = randomPrefix();
  const admin = { id: '', email: `${prefix}-admin@example.com`, password: `${prefix}-Clave-larga-1` };
  const created = await db.auth.admin.createUser({
    email: admin.email,
    password: admin.password,
    email_confirm: true,
    user_metadata: { full_name: 'Administración E2E' },
  });
  if (created.error || !created.data.user) throw new Error(`createUser: ${created.error?.message}`);
  admin.id = created.data.user.id;
  if (opts.adminIsPlatformAdmin) must('profiles', await db.from('profiles').update({ is_platform_admin: true }).eq('user_id', admin.id));

  const restaurantId = randomUUID();
  const now = new Date().toISOString();
  must(
    'restaurants',
    await db.from('restaurants').insert({
      id: restaurantId,
      slug: prefix,
      name: `Restaurante ${prefix}`,
      status: 'active',
      timezone: TZ,
      default_locale: 'es',
      enabled_locales: ['es'],
      address_line: 'Calle Mayor 1',
      postal_code: '28013',
      city: 'Madrid',
      phone: '910000000',
      contact_email: `${prefix}-local@example.com`,
      legal_name: 'Restaurante E2E SL',
      tax_id: 'B12345674',
      published_at: now,
      dpa_accepted_at: now,
      dpa_accepted_by: admin.id,
      dpa_version: DPA_VERSION,
    }),
  );
  must('restaurant_members', await db.from('restaurant_members').insert({ restaurant_id: restaurantId, user_id: admin.id, role: 'admin' }));
  must(
    'services',
    await db.from('services').insert(
      [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => [
        { restaurant_id: restaurantId, name: 'Comida', weekday, start_minute: 780, end_minute: 960 },
        { restaurant_id: restaurantId, name: 'Cena', weekday, start_minute: 1200, end_minute: 1410 },
      ]),
    ),
  );
  const zoneId = randomUUID();
  must('zones', await db.from('zones').insert({ id: zoneId, restaurant_id: restaurantId, name: 'Sala', position: 0 }));
  must(
    'tables',
    await db.from('tables').insert(
      [1, 2, 3, 4, 5, 6].map((n) => ({
        restaurant_id: restaurantId,
        zone_id: zoneId,
        name: `M${n}`,
        min_capacity: 1,
        max_capacity: 4,
        online_bookable: true,
        active: true,
        position: n,
      })),
    ),
  );
  const menuId = randomUUID();
  const sectionId = randomUUID();
  const dishId = randomUUID();
  must('menus', await db.from('menus').insert({ id: menuId, restaurant_id: restaurantId, kind: 'carta', names: { es: 'Carta' }, position: 0, active: true }));
  must('menu_sections', await db.from('menu_sections').insert({ id: sectionId, restaurant_id: restaurantId, menu_id: menuId, names: { es: 'Tapas' }, position: 0 }));
  must('dishes', await db.from('dishes').insert({ id: dishId, restaurant_id: restaurantId, names: { es: 'Croquetas E2E' }, allergens: ['gluten', 'milk'] }));
  must('dish_prices', await db.from('dish_prices').insert({ restaurant_id: restaurantId, dish_id: dishId, kind: 'fixed', price_cents: 850, position: 0 }));
  must('menu_items', await db.from('menu_items').insert({ restaurant_id: restaurantId, section_id: sectionId, dish_id: dishId, position: 0 }));

  return {
    prefix,
    slug: prefix,
    restaurantId,
    dishId,
    admin,
    db,
    async createOnlineReservation({ date, minute, party }) {
      const id = randomUUID();
      const token = createHmac('sha256', env.manageTokenSecret).update(`reservation:${id}`).digest('base64url');
      must(
        'create_public_reservation',
        await db.rpc('create_public_reservation', {
          p_slug: prefix,
          p_id: id,
          p_token_hash: createHash('sha256').update(token).digest('hex'),
          p_party: party,
          p_starts_at: new Date(zonedTimeToUtc(date, minute, TZ)).toISOString(),
          p_zone_id: null,
          p_name: 'Marta E2E',
          p_email: `${prefix}-cliente@example.com`,
          p_phone: '+34600111222',
          p_notes: null,
          p_locale: 'es',
          p_marketing_opt_in: false,
        }),
      );
      return { id, token };
    },
    async reservations() {
      return must('reservations', await db.from('reservations').select('*').eq('restaurant_id', restaurantId).order('created_at'));
    },
    async cleanup() {
      // Primero el restaurante (en cascada: miembros, reservas, carta…), luego los usuarios de este prefijo.
      await db.from('restaurants').delete().eq('id', restaurantId);
      for (let page = 1; ; page++) {
        const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw new Error(`listUsers: ${error.message}`);
        for (const u of data.users) if (u.email?.startsWith(`${prefix}-`)) await db.auth.admin.deleteUser(u.id);
        if (data.users.length < 200) break;
      }
    },
  };
}
```

Si una inserción falla por una columna `not null` que no está (el mensaje la nombra), añádela con el mismo valor que pone `tests/db/helpers.ts` o la Tarea 4; no quites restricciones de la BD.

Crea `e2e/support/panel.ts`:

```ts
import { expect, type Page } from '@playwright/test';

/** Entra al panel con email y contraseña (la pantalla de /login). */
export async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
```

- [ ] **Step 4: Prueba de humo**

Crea `e2e/smoke.spec.ts`:

```ts
import { expect, test } from '@playwright/test';

test('la portada y el login cargan', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tu restaurante, en un solo panel.');
  await expect(page.getByRole('link', { name: 'Ver la demo' })).toHaveAttribute('href', '/demo');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
});
```

- [ ] **Step 5: Tipos y lint; luego la ejecución (controlador)**

```bash
pnpm typecheck
pnpm lint
```

Expected: sin errores. Con los prerrequisitos hechos:

```bash
NODE_USE_ENV_PROXY=1 pnpm test:e2e e2e/smoke.spec.ts
```

Expected: `1 passed` (el primer arranque tarda: hace `next build`). Fuera del contenedor, sin `NODE_USE_ENV_PROXY`. Para comprobar el bloqueo de producción, ejecuta una vez `NEXT_PUBLIC_SUPABASE_URL=https://mxwrxzahchirzzoexgta.supabase.co pnpm test:e2e e2e/smoke.spec.ts`: tiene que fallar al cargar la configuración con «Las E2E nunca van contra producción» (si `.env.e2e` ya define la variable, `loadEnvFile` no la pisa: la del comando manda). Después, `pnpm build` normal, para no dejar `.next` apuntando al proyecto de desarrollo.

- [ ] **Step 6: Commit**

```bash
git add playwright.config.ts .env.e2e.example e2e .gitignore
git commit -m "E2E: Playwright con next build + start contra el proyecto de desarrollo (nunca producción) y prueba de humo"
```

---

### Task 11: Las cinco E2E de los caminos principales

> Como la Tarea 10: el controlador ejecuta (`NODE_USE_ENV_PROXY=1 pnpm test:e2e`). Los textos de los selectores son los de los componentes de hoy (`BookingFlow`, `ReservationForm`, `DishForm`, `InviteMemberForm`, `AcceptForms`). Si uno no casa, cambia el **selector** al nombre accesible que pinte el componente (míralo en el componente o con `page.pause()`/la herramienta de captura), nunca el componente para la prueba.

**Files:**
- Create: `e2e/reserva-online.spec.ts`, `e2e/cancelar-enlace.spec.ts`, `e2e/reserva-telefono.spec.ts`, `e2e/editar-plato.spec.ts`, `e2e/invitar-usuario.spec.ts`

**Interfaces:**
- Consumes: Tarea 10 (`createWorld`, `World`, `madridDate`, `login`).
- Produces: 5 pruebas E2E (con la de humo, 6).

- [ ] **Step 1: Reserva online completa en el móvil**

Crea `e2e/reserva-online.spec.ts`:

```ts
import { devices, expect, test } from '@playwright/test';
import { createWorld, madridDate, type World } from './support/world';

test.use({ ...devices['Pixel 7'] });

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('un cliente reserva desde el móvil y la reserva queda confirmada', async ({ page }) => {
  const day = madridDate(1);
  await page.goto(`/${w.slug}/reservar`);
  await page.getByLabel('Personas').selectOption('2');
  await page.locator(`[data-date="${day}"]`).click();
  await expect(page.locator(`[data-date="${day}"]`)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('group', { name: 'Cena' }).getByRole('button').first().click();
  await page.getByLabel('Nombre').fill('Lucía E2E');
  await page.getByLabel('Email').fill(`${w.prefix}-lucia@example.com`);
  await page.getByLabel('Teléfono').fill('600123456');
  await page.getByLabel('He leído la información de privacidad y la acepto.').check();
  await page.getByRole('button', { name: 'Reservar' }).click();
  await expect(page.getByText('Reserva confirmada')).toBeVisible();

  const rows = await w.reservations();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ status: 'confirmed', source: 'online', party_size: 2 });
});
```

- [ ] **Step 2: Cancelar desde el enlace de gestión**

Crea `e2e/cancelar-enlace.spec.ts`:

```ts
import { expect, test } from '@playwright/test';
import { createWorld, madridDate, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('el cliente cancela con el enlace del email', async ({ page }) => {
  // Pasado mañana a las 21:00: lejos del límite de cancelación (2 horas por defecto).
  const { id, token } = await w.createOnlineReservation({ date: madridDate(2), minute: 21 * 60, party: 2 });
  await page.goto(`/${w.slug}/reserva/${token}`);
  await page.getByRole('button', { name: 'Cancelar reserva' }).click();
  await page.getByRole('button', { name: 'Sí, cancelarla' }).click();
  await expect(page.getByText('Reserva cancelada.')).toBeVisible();

  const row = (await w.reservations()).find((r) => r.id === id);
  expect(row?.status).toBe('cancelled_customer');
});
```

- [ ] **Step 3: Alta de una reserva telefónica desde el panel**

Crea `e2e/reserva-telefono.spec.ts`:

```ts
import { expect, test } from '@playwright/test';
import { login } from './support/panel';
import { createWorld, madridDate, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('el restaurante apunta una reserva que llega por teléfono', async ({ page }) => {
  const day = madridDate(3);
  await login(page, w.admin.email, w.admin.password);
  await page.goto(`/panel/${w.restaurantId}/reservas/nueva`);
  await page.getByLabel('Personas').fill('4');
  await page.getByLabel('Fecha').fill(day);
  await page.getByLabel('Hora').fill('21:00');
  await page.getByLabel('Teléfono').fill('600765432');
  await page.getByLabel('Nombre').fill('Andrés E2E');
  await page.getByRole('button', { name: 'Guardar reserva' }).click();
  await expect(page).toHaveURL(new RegExp(`/panel/${w.restaurantId}/reservas\\?fecha=${day}&aviso=creada`));
  await expect(page.getByText('Andrés E2E')).toBeVisible();

  const rows = await w.reservations();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ source: 'phone', party_size: 4, status: 'confirmed' });
});
```

- [ ] **Step 4: Editar un plato y verlo en la carta pública en el móvil**

Crea `e2e/editar-plato.spec.ts`:

```ts
import { devices, expect, test } from '@playwright/test';
import { login } from './support/panel';
import { createWorld, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('cambia el precio de un plato y la carta pública del móvil lo enseña', async ({ page, browser }) => {
  await login(page, w.admin.email, w.admin.password);
  await page.goto(`/panel/${w.restaurantId}/menu/platos/${w.dishId}`);
  await page.getByLabel('Precio 1: importe (€)').fill('9,75');
  await page.getByRole('button', { name: 'Guardar plato' }).click();
  await expect(page.getByRole('status')).toBeVisible();

  const mobile = await browser.newContext({ ...devices['Pixel 7'], locale: 'es-ES' });
  const carta = await mobile.newPage();
  await carta.goto(`/${w.slug}/menu`);
  const dish = carta.getByRole('listitem').filter({ hasText: 'Croquetas E2E' });
  await expect(dish).toContainText(/9,75\s€/);
  await mobile.close();
});
```

`baseURL` viene de la configuración también en el contexto nuevo (`browser.newContext` hereda `use`). Si la carta no pinta los platos como `listitem`, filtra por el contenedor que use `PublicMenu` (`article`, por ejemplo).

- [ ] **Step 5: Invitar a un usuario y que se dé de alta**

Crea `e2e/invitar-usuario.spec.ts`:

```ts
import { expect, test } from '@playwright/test';
import { login } from './support/panel';
import { createWorld, type World } from './support/world';

let w: World;
test.beforeAll(async () => {
  // En producción solo FByte ve el enlace de la invitación (sin email configurado no hay otra forma de cogerlo).
  w = await createWorld({ adminIsPlatformAdmin: true });
});
test.afterAll(async () => {
  await w?.cleanup();
});

test('el administrador invita a alguien de sala y esa persona crea su acceso', async ({ page, browser }) => {
  const email = `${w.prefix}-sala@example.com`;
  await login(page, w.admin.email, w.admin.password);
  await page.goto(`/panel/${w.restaurantId}/usuarios`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Rol').selectOption({ label: 'Sala/Recepción' });
  await page.getByRole('button', { name: 'Enviar invitación' }).click();
  const link = await page.getByLabel('Enlace de invitación').inputValue();
  expect(link).toMatch(/\/invitacion\/[^/]+$/);

  const guest = await browser.newContext();
  const invited = await guest.newPage();
  await invited.goto(link);
  await invited.getByLabel('Tu nombre').fill('Sala E2E');
  await invited.getByLabel('Contraseña').fill(`${w.prefix}-Otra-clave-1`);
  await invited.getByRole('button', { name: 'Crear mi acceso' }).click();
  await expect(invited).toHaveURL(new RegExp(`/panel/${w.restaurantId}$`));
  await guest.close();

  const members = await w.db.from('restaurant_members').select('role').eq('restaurant_id', w.restaurantId);
  expect((members.data ?? []).map((m) => m.role).sort()).toEqual(['admin', 'staff']);
});
```

- [ ] **Step 6: Tipos, lint y ejecución (controlador)**

```bash
pnpm typecheck
pnpm lint
NODE_USE_ENV_PROXY=1 pnpm test:e2e
```

Expected: `6 passed`. Comprueba después en el proyecto de desarrollo (SQL con el MCP de Supabase) que no queda nada de las pruebas: `select count(*) from public.restaurants where slug like 'e2e-%'` → 0 y `select count(*) from auth.users where email like 'e2e-%'` → 0. Luego `pnpm build` normal.

- [ ] **Step 7: Commit**

```bash
git add e2e
git commit -m "E2E: reserva online en el móvil, cancelar con el enlace, reserva por teléfono, editar un plato e invitar"
```

---

### Task 12: Capturas de la portada (`pnpm screenshots`)

> Del controlador: necesita la demo en el proyecto de desarrollo (se crea desde `/admin` con la cuenta del prerrequisito 6) y la misma red que las E2E.

**Files:**
- Create: `playwright.screenshots.config.ts`, `scripts/screenshots/landing.capture.ts`, `public/landing/panel-reservas.webp`, `public/landing/panel-estadisticas.webp`, `public/landing/carta-movil.webp`, `public/landing/miniweb-movil.webp`, `public/landing/og.jpg`
- Modify: `package.json` (script `screenshots`), `src/lib/landing/shots.ts`, `src/app/page.test.tsx`

**Interfaces:**
- Consumes: Tarea 10 (`playwright.config.ts`, `login`); Tarea 7 (botones «Reiniciar la demo»/«Crear la demo», «Sí, reiniciar la demo», enlace «Abrir su panel», mensaje de éxito); Tarea 9 (`LandingShot`, `LANDING_SHOTS`, `LANDING_OG`).
- Produces: las 4 capturas en WebP y `og.jpg` (1200×630; JPG porque algunas apps de mensajería no enseñan WebP en la vista previa del enlace); `shots.ts` relleno.

La cuenta de `E2E_ADMIN_EMAIL` sale en la cabecera del panel si el panel la enseña: créala con un email genérico (`demo@fbytesolutions.com` o parecido), nunca con uno personal, y **mira cada captura** antes del commit: ningún dato que no sea de Casa Candela.

- [ ] **Step 1: El script**

Crea `playwright.screenshots.config.ts`:

```ts
import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Mismo servidor que las E2E (next build + start contra el proyecto de desarrollo), otra carpeta.
export default defineConfig({ ...base, testDir: './scripts/screenshots', testMatch: '*.capture.ts', timeout: 180_000 });
```

Crea `scripts/screenshots/landing.capture.ts`:

```ts
import { mkdir } from 'node:fs/promises';
import { devices, expect, type Page, test } from '@playwright/test';
import sharp from 'sharp';
import { login } from '../../e2e/support/panel';

// Capturas de la portada, sacadas de la demo. SCREENSHOTS_RESET=1 la reinicia antes (si no hay demo, la crea).
const OUT = 'public/landing';

async function webp(page: Page, name: string, width: number): Promise<void> {
  const png = await page.screenshot();
  await sharp(png).resize({ width }).webp({ quality: 80 }).toFile(`${OUT}/${name}.webp`);
}

test('capturas de la portada', async ({ browser }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Faltan E2E_ADMIN_EMAIL y E2E_ADMIN_PASSWORD en .env.e2e');
  await mkdir(OUT, { recursive: true });

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await desktop.newPage();
  await login(page, email, password);
  await page.goto('/admin');
  const panelLink = page.getByRole('link', { name: 'Abrir su panel' });
  if (process.env.SCREENSHOTS_RESET === '1' || (await panelLink.count()) === 0) {
    await page.getByRole('button', { name: /^(Reiniciar|Crear) la demo$/ }).click();
    await page.getByRole('button', { name: 'Sí, reiniciar la demo' }).click();
    await expect(page.getByText('Demo reiniciada con datos nuevos de hoy.')).toBeVisible({ timeout: 120_000 });
    await page.reload();
  }
  const panel = await panelLink.getAttribute('href');
  if (!panel) throw new Error('No encuentro el enlace al panel de la demo');

  await page.goto(`${panel}/reservas`);
  await page.waitForLoadState('networkidle');
  await webp(page, 'panel-reservas', 1280);
  await page.goto(`${panel}/estadisticas`);
  await page.waitForLoadState('networkidle');
  await webp(page, 'panel-estadisticas', 1280);

  // Imagen para redes: el panel de reservas a 1200×630.
  const og = await browser.newContext({ viewport: { width: 1200, height: 630 } });
  const ogPage = await og.newPage();
  await login(ogPage, email, password);
  await ogPage.goto(`${panel}/reservas`);
  await ogPage.waitForLoadState('networkidle');
  await sharp(await ogPage.screenshot()).jpeg({ quality: 82 }).toFile(`${OUT}/og.jpg`);

  const mobile = await browser.newContext({ ...devices['Pixel 7'] });
  const phone = await mobile.newPage();
  await phone.goto('/demo/menu');
  await phone.waitForLoadState('networkidle');
  await webp(phone, 'carta-movil', 824);
  await phone.goto('/demo');
  await phone.waitForLoadState('networkidle');
  await webp(phone, 'miniweb-movil', 824);

  await Promise.all([desktop.close(), og.close(), mobile.close()]);
});
```

En `package.json`, en `scripts`, después de `test:e2e`:

```json
    "screenshots": "playwright test --config playwright.screenshots.config.ts --trace off",
```

- [ ] **Step 2: Saca las capturas y míralas**

```bash
NODE_USE_ENV_PROXY=1 SCREENSHOTS_RESET=1 pnpm screenshots
ls -l public/landing
```

Expected: `1 passed` y los cinco archivos. Ábrelos con la herramienta Read: que cada uno enseñe lo que dice su nombre, que no haya datos personales ni avisos de error, y que la carta y la mini-web salgan con el aviso de la demo. Apunta el alto real de las de móvil (`sharp(...).metadata()` o el `ls` de una herramienta de imágenes) para el paso siguiente. Después, `pnpm build` normal.

- [ ] **Step 3: Escribe la prueba que falla**

En `src/app/page.test.tsx`:

1. En la prueba «solo con email…», quita la línea `expect(html).not.toContain('Así se ve');` y deja el nombre en «solo con email: su botón y «Escríbenos», sin WhatsApp».
2. En la prueba de metadatos, cambia `expect((m.openGraph as { images?: unknown }).images).toBeUndefined();` por `expect((m.openGraph as { images?: { url: string }[] }).images?.[0]?.url).toBe('/landing/og.jpg');` y su nombre por «metadatos: título, descripción, canónica, base con NEXT_PUBLIC_SITE_URL e imagen para redes».
3. Añade al final del `describe`:

```ts
  it('capturas: la sección «Así se ve» con cada captura y su texto alternativo', () => {
    const html = render();
    expect(html).toContain('Así se ve');
    for (const alt of ['Panel de Mesa: las reservas del día', 'Carta digital de un restaurante en el móvil']) {
      expect(html).toMatch(new RegExp(`<img [^>]*alt="${alt}`));
    }
    expect(html.match(/<figure/g)).toHaveLength(4);
  });
```

Run: `pnpm test:unit src/app/page.test.tsx` → FAIL (no hay capturas en `shots.ts`).

- [ ] **Step 4: Rellena las capturas**

Sustituye las dos constantes de `src/lib/landing/shots.ts` (ajusta `height` de las de móvil a lo que diste en el Step 2 y cada `alt` a lo que se ve de verdad en su captura, empezando igual que en la prueba):

```ts
export const LANDING_SHOTS: readonly LandingShot[] = [
  {
    src: '/landing/panel-reservas.webp',
    alt: 'Panel de Mesa: las reservas del día, con la hora, las personas y la mesa de cada una.',
    width: 1280,
    height: 800,
    device: 'desktop',
  },
  {
    src: '/landing/panel-estadisticas.webp',
    alt: 'Panel de Mesa: estadísticas de reservas, cuántas entran y de dónde vienen.',
    width: 1280,
    height: 800,
    device: 'desktop',
  },
  {
    src: '/landing/carta-movil.webp',
    alt: 'Carta digital de un restaurante en el móvil, con fotos, precios y alérgenos.',
    width: 824,
    height: 1678,
    device: 'mobile',
  },
  {
    src: '/landing/miniweb-movil.webp',
    alt: 'Mini-web de un restaurante en el móvil, con su foto, el horario y el botón de reservar.',
    width: 824,
    height: 1678,
    device: 'mobile',
  },
];

/** Imagen para redes (1200×630). null = sin imagen. */
export const LANDING_OG: { src: string; width: number; height: number } | null = { src: '/landing/og.jpg', width: 1200, height: 630 };
```

- [ ] **Step 5: Pruebas, lint, build y vistazo**

```bash
pnpm test:unit src/app/page.test.tsx
pnpm lint
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy pnpm build
```

Expected: PASS (1 prueba nueva; las 4 de la portada siguen pasando); build sin errores. Mira la portada con Playwright a 390 px y a 1280 px: las capturas no desbordan y las de móvil quedan una al lado de otra en escritorio.

- [ ] **Step 6: Commit**

```bash
git add playwright.screenshots.config.ts scripts/screenshots package.json public/landing src/lib/landing/shots.ts src/app/page.test.tsx
git commit -m "Portada: capturas de la demo (pnpm screenshots) e imagen para redes"
```

---

### Task 13: `docs/setup.md`: entornos, E2E, demo, dirección definitiva y limpieza de producción

**Files:**
- Modify: `docs/setup.md`

**Interfaces:**
- Consumes: todo lo anterior (nombres de scripts, variables y archivos).
- Produces: el apartado «9. Hito 6A» de `docs/setup.md` y la línea de los QR del apartado 5 corregida.

- [ ] **Step 1: Corrige lo que deja de ser verdad**

En `docs/setup.md`, apartado «5. Vercel», punto 6, sustituye `(si después cambias de dominio, los QR impresos dejarán de funcionar; si solo cambia el slug, siguen funcionando)` por `(la dirección antigua redirige a la nueva con la misma ruta —apartado 9.4—, así que los QR impresos siguen funcionando mientras se mantenga esa redirección; si solo cambia el slug, también)`.

- [ ] **Step 2: Añade el apartado 9**

Añade al final de `docs/setup.md`:

````markdown
## 9. Hito 6A: entornos, pruebas E2E, demo y dirección definitiva

### 9.1 Entornos

| Entorno | Dónde corre | Base de datos | Para qué |
| --- | --- | --- | --- |
| Local | `pnpm dev` en tu ordenador | La de `.env.local` (normalmente, la de **desarrollo**) | Programar |
| Pruebas de BD | `pnpm test:db` | PostgreSQL 16 local en el puerto 54329 (`pnpm db:test:start`) | Pruebas de la BD; se borra en cada ejecución |
| E2E | `pnpm test:e2e` (`next build` + `next start` en el puerto 3100) | Supabase **mesa-restaurantes-dev** (`.env.e2e`) | Los 5 caminos principales en un navegador |
| Vistas previas | Vercel, entorno *Preview* | Supabase **mesa-restaurantes-dev** | Probar una rama antes de publicarla |
| Producción | Vercel, entorno *Production* (`mesa.fbytesolutions.com`) | Supabase **mesa-restaurantes** (`mxwrxzahchirzzoexgta`) | Los restaurantes de verdad |

- El proyecto de desarrollo lleva **todas** las migraciones, igual que producción, y nunca datos reales. En su Vault no hay `mesa_site_url`: la tarea horaria no llama a nadie (es lo esperado).
- Cada migración nueva se aplica **primero en desarrollo** (y se pasan las E2E) y después en producción.
- Las claves de cada proyecto van solo en su sitio: las de desarrollo en `.env.e2e` / `.env.local` y en Vercel *Preview*; las de producción solo en Vercel *Production*. Nunca en el chat ni en el repositorio.

### 9.2 Pruebas E2E

1. Copia `.env.e2e.example` a `.env.e2e` y rellénalo con las claves del proyecto **de desarrollo** y un `MANAGE_TOKEN_SECRET` inventado de 32+ caracteres. Si pones la dirección de producción, las pruebas se niegan a arrancar.
2. `pnpm test:e2e` (la primera vez tarda: hace `next build`). Se ejecutan de una en una en Chromium; cada archivo crea su restaurante `e2e-<8 letras>` y sus usuarios `e2e-<8 letras>-…@example.com`, y los borra al acabar. No sale ningún email (sin `RESEND_API_KEY`) y Turnstile usa las claves de prueba de Cloudflare.
3. Si una prueba se corta a medias y deja datos, bórralos en el proyecto de desarrollo: `delete from public.restaurants where slug like 'e2e-%';` y los usuarios `e2e-%` desde Autenticación → Usuarios.
4. Después de las E2E, `pnpm build` otra vez si vas a usar `.next` para otra cosa: el build de las E2E apunta al proyecto de desarrollo.
5. En el contenedor de Claude Code: `NODE_USE_ENV_PROXY=1 pnpm test:e2e` (Node solo usa el proxy con esa variable), con los hosts del proyecto de desarrollo y `challenges.cloudflare.com` permitidos en la red del entorno.

### 9.3 Restaurante de demostración

1. Es «Casa Candela», en `/demo`: datos inventados, aviso en todas sus páginas públicas, fuera de buscadores y del `sitemap.xml`, y fuera de las métricas de `/admin`.
2. Se crea y se reinicia en `/admin` → «Restaurante de demostración» → «Reiniciar la demo» (o «Crear la demo» la primera vez) → «Sí, reiniciar la demo». Borra la demo entera, **también las reservas que haya hecho la gente**, y la vuelve a crear con reservas de las 8 semanas anteriores y las 2 siguientes a hoy. Quien la reinicia queda como su Administrador (para enseñar el panel con tu cuenta).
3. Reiníciala antes de cada presentación (las fechas se quedan viejas). Las reservas sembradas no envían emails; las que haga un visitante en la demo sí, como en cualquier restaurante.
4. Si dice «La dirección /demo la tiene otro restaurante», cámbiale la dirección a ese restaurante (o su dirección antigua, si `demo` la usó antes) y vuelve a intentarlo.
5. Las fotos están en `src/lib/demo/assets/` (procedencia en `CREDITOS.md`). Para cambiar una: edita `src/lib/demo/photo-sources.ts` y ejecuta `pnpm demo:photos --only <archivo>`.
6. Capturas de la portada: `SCREENSHOTS_RESET=1 pnpm screenshots` (usa `.env.e2e` y `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`, una cuenta de FByte del proyecto de desarrollo con un email genérico). Mira las capturas antes de subirlas.

### 9.4 Dirección definitiva: `mesa.fbytesolutions.com`

En este orden, el mismo día:

1. **Vercel → Settings → Domains:** añade `mesa.fbytesolutions.com` al proyecto (el DNS de `fbytesolutions.com` ya está en Vercel, así que se configura solo) y espera a que salga «Valid Configuration». Ábrela en el navegador.
2. **Vercel → Environment Variables (Production):** `NEXT_PUBLIC_SITE_URL=https://mesa.fbytesolutions.com` y vuelve a desplegar (va en el build: sin desplegar no cambia).
3. **Redirección de la dirección antigua:** sube un `vercel.json` en la raíz con:
   ```json
   {
     "$schema": "https://openapi.vercel.sh/vercel.json",
     "redirects": [
       {
         "source": "/:path*",
         "has": [{ "type": "host", "value": "fbyte-mesa-restaurantes\\.vercel\\.app" }],
         "destination": "https://mesa.fbytesolutions.com/:path*",
         "permanent": true
       }
     ]
   }
   ```
   (`permanent: true` = 308, con la misma ruta y los parámetros; las vistas previas tienen otras direcciones y no se redirigen.) Despliega y comprueba que `https://fbyte-mesa-restaurantes.vercel.app/demo/menu?lang=en` acaba en `https://mesa.fbytesolutions.com/demo/menu?lang=en`.
4. **Supabase (producción) → Vault:** `mesa_site_url` con la dirección nueva, porque la llamada horaria de `pg_net` no sigue redirecciones:
   ```sql
   select vault.update_secret((select id from vault.secrets where name = 'mesa_site_url'), 'https://mesa.fbytesolutions.com');
   ```
   Comprueba a la hora siguiente que `/api/cron/hourly` responde 200 (en los logs de Vercel).
5. **Cloudflare → Turnstile:** añade `mesa.fbytesolutions.com` a los dominios del widget (deja la antigua hasta que la redirección lleve un tiempo funcionando).
6. **Supabase (producción) → Autenticación → URL Configuration:** *Site URL* = `https://mesa.fbytesolutions.com` y en *Redirect URLs* añade `https://mesa.fbytesolutions.com/auth/confirm` (deja la antigua un tiempo).
7. Prueba: entrar al panel, recuperar la contraseña (el enlace del email lleva la dirección nueva), una reserva online con Turnstile y el enlace de un email antiguo (redirige).

### 9.5 Limpieza de producción antes del piloto

Antes de abrir a restaurantes reales se borran los datos de prueba de producción: el «Restaurante de Prueba» y los usuarios de prueba. La cuenta de FByte se queda.

1. Saca la lista exacta y revísala:
   ```sql
   select id, name, slug, status, created_at from public.restaurants order by created_at;
   select u.id, u.email, p.is_platform_admin, u.created_at
     from auth.users u join public.profiles p on p.user_id = u.id order by u.created_at;
   ```
2. Borra solo los que estén en la lista aprobada (los restaurantes, en cascada con todo lo suyo; después los usuarios, desde Autenticación → Usuarios o con `auth.admin.deleteUser`). Las fotos de esos restaurantes quedan en el bucket `restaurant-media` bajo `<id>/`: bórralas desde Storage.
3. Comprueba `/admin`: sin restaurantes de prueba y con las métricas a cero (la demo no cuenta).
````

- [ ] **Step 3: Repasa y haz commit**

Lee el apartado entero de corrido: que cada comando y cada nombre (`pnpm demo:photos`, `pnpm screenshots`, `SCREENSHOTS_RESET`, `.env.e2e`) coincida con lo que hay en el repositorio.

```bash
git add docs/setup.md
git commit -m "Docs: entornos, E2E, demo, paso a mesa.fbytesolutions.com y limpieza de producción"
```

---

## Lista de comprobación manual (antes de publicar)

La hace el controlador con el usuario; cada punto, con su resultado en el informe.

- [ ] `pnpm test:unit`, `pnpm test:db`, `pnpm lint`, `pnpm typecheck` y `pnpm build` en verde; las 6 E2E pasan contra el proyecto de desarrollo y no dejan datos (`e2e-%`).
- [ ] **Fotos reales:** `grep -c "kind: 'placeholder'" src/lib/demo/photo-sources.ts` da `0`, y `CREDITOS.md` tiene autor, enlace y licencia de las 16 fotos de banco.
- [ ] En desarrollo: «Crear la demo» y después «Reiniciar la demo» desde `/admin` (las dos funcionan; la segunda deja una sola demo y borra las fotos de la anterior en Storage).
- [ ] `/demo`, `/demo/menu` y `/demo/reservar` en el móvil: aviso de la demo en castellano y, con `?lang=en` y `?lang=fr`, en su idioma; carta con fotos y los 14 alérgenos; un plato agotado; menú del día de martes a viernes.
- [ ] `view-source` de `/demo`: `<meta name="robots" content="noindex, nofollow">`; `/sitemap.xml` sin `/demo` y con la portada.
- [ ] El panel de la demo: reservas de hoy, cuadrícula sin solapes, clientes con historial que cuadra, estadísticas con 8 semanas de datos.
- [ ] Una reserva hecha en la demo por un visitante (con un email tuyo) sí manda el email; ninguna de las sembradas manda nada (cola de emails sin filas de la demo, salvo la tuya).
- [ ] `/admin`: la tarjeta de la demo, la etiqueta «Demo» en la lista, y los recuentos por estado y las métricas sin la demo.
- [ ] La portada con y sin `BRAND.contact` relleno (en una copia de trabajo): botones correctos, `wa.me` abre WhatsApp con el mensaje, `mailto:` con el asunto; a 390 px y 1280 px sin desbordes; Lighthouse de accesibilidad sin errores graves.
- [ ] El usuario da su WhatsApp y su email comerciales para `BRAND.contact` (no son secretos; los pone el controlador en `src/config/brand.ts` con un commit aparte). Si aún no los tiene, la portada sale sin contacto, y se dice.

## Publicación (decisión 34; cada paso que toca producción, con la confirmación del usuario en el chat)

1. **Desarrollo listo:** prerrequisitos hechos, la migración del 6A aplicada en desarrollo y las E2E en verde.
2. **Producción:** aplicar `20261214000100_demo.sql` en el proyecto de producción (`apply_migration`) y `get_advisors` sin nada nuevo; después, desplegar la rama (merge a `main` cuando el usuario lo diga).
3. **Datos de prueba:** sacar la lista del apartado 9.5 de `docs/setup.md`, enseñársela al usuario y borrar solo lo que apruebe.
4. **Demo en producción:** el usuario (o el controlador con su visto bueno) pulsa «Crear la demo» en `/admin`; comprobar `/demo`.
5. **Dirección definitiva:** los pasos del apartado 9.4 en orden. El `vercel.json` de la redirección se sube en este paso (no antes: si sube antes de que la dirección nueva funcione, la antigua redirigiría a una dirección rota).
6. **Prueba manual del usuario** en `mesa.fbytesolutions.com` (portada, demo, panel, una reserva real con su email).

## Autorrevisión: cobertura de las decisiones

| Decisión | Dónde |
| --- | --- |
| 1 (6A/6B/legal) | «Fuera del Hito 6A» en Global Constraints |
| 2, 20 (producción = proyecto actual, renombrar, limpieza) | Prerrequisito 1; Tarea 13 (9.5); Publicación 3 |
| 3, 21 (proyecto de desarrollo) | Prerrequisitos 2–4; Tarea 13 (9.1) |
| 4 (demo enseñada por el usuario) | Tarea 4 (`p_admin` Administrador); Tarea 7 («Abrir su panel») |
| 5, 11, 12 (Casa Candela y su contenido) | Tareas 2 y 3 |
| 6, 19 (fotos de banco y su procedencia) | Tarea 5 |
| 7, 23–25 (`mesa.fbytesolutions.com`) | Tarea 13 (9.4); Publicación 5 |
| 8, 26–28 (página de venta y contacto) | Tarea 9 |
| 9, 33 (E2E) | Tareas 10 y 11 |
| 10, 18 (botón en `/admin`) | Tareas 6 y 7 |
| 13 (determinista) | Tareas 2 y 3 (pruebas de determinismo) |
| 14 (ningún email) | Tareas 3 y 4 (`notify_customer = false`, `.invalid`, cola vacía) |
| 15 (`is_demo` y sus efectos) | Tareas 1, 7 y 8 |
| 16 (reinicio atómico) | Tarea 4 |
| 17 (fotos en el reinicio) | Tareas 5 y 6 |
| 22 (`docs/setup.md`) | Tarea 13 |
| 29 (capturas) | Tarea 12 |
| 30 (metadatos de la portada) | Tareas 9 y 12 |
| 31 (unitarias) | Tareas 2, 3, 5–9, 12 |
| 32 (BD) | Tareas 1 y 4 |
| 34 (orden de publicación) | «Publicación» |
