# Puesta en marcha de Mesa

## 1. Supabase
1. Crea un proyecto en la región **EU Central (Frankfurt)**.
2. Aplica las migraciones de `supabase/migrations/` **en orden** (SQL Editor, `supabase db push` o la herramienta MCP `apply_migration`). Las ya aplicadas no se vuelven a aplicar ni se editan.
   - Hito 1: `20261124000100_base.sql`, `20261124000200_invitations.sql`.
   - Hito 2: `20261125000100_local.sql`, `20261125000200_horario.sql`, `20261125000300_publicar.sql`.
   - **Aviso sobre `20261125000300_publicar.sql`:** devuelve a «En configuración» (`setup`) los restaurantes que estén «Activo» (`active`) sin un contrato de encargado del tratamiento aceptado; su Administrador tendrá que publicar de nuevo. Despliega esta migración **a la vez que el código de la aplicación de este hito**, no antes ni mucho después.
   - Hito 3: `20261126000100_menu.sql`, `20261126000200_menu_funciones.sql`, `20261126000300_menu_fotos.sql`, `20261126000400_menu_publico.sql`. No tocan datos existentes: añaden las tablas del menú, sus funciones y la columna `restaurants.menu_unavailable_mode` (por defecto `strike`). `20261126000300_menu_fotos.sql` sustituye `public.can_manage_media` para que los Encargados gestionen las fotos de platos; si falla por permisos, ejecútala desde el SQL Editor. Aplica las 4 migraciones del Hito 3 **antes** de desplegar el código (son aditivas y compatibles con el código del Hito 2).
   - Hito 4A: `20261127000100_reservas.sql` y `20261127000200_reservas_funciones.sql`. No tocan datos existentes: añaden zonas, mesas, ajustes de reserva, clientes, reservas, mesas de cada reserva y bloqueos (con su RLS), dos columnas en `services` (`last_booking_minute`, vacía, y `slot_interval_min`, 15 por defecto) y las funciones del panel de reservas. **Aplícalas antes de desplegar el código del Hito 4A**: el código nuevo lee esas columnas y tablas; el del Hito 3 sigue funcionando con ellas.
   - Hito 4B, **en este orden**: `20261128000100_reserva_online.sql` (ajustes de la reserva online, `reservations.notify_customer`, cola `email_outbox`, `rate_limits` y el trigger que anota los emails), `20261128000200_reserva_publica.sql` (horas que se ofrecen, día público, alta online, botón «Reservar» y límite de intentos), `20261128000300_reserva_enlace_panel.sql` (ver, modificar y cancelar con el enlace, y **nuevas versiones** de `create_panel_reservation` y `update_panel_reservation`: borra las del 4A y crea las nuevas con los parámetros nuevos al final y con valor por defecto, así el código del 4A sigue funcionando mientras tanto) y `20261128000400_emails_tareas.sql` (cola de emails, `run_hourly_jobs` y el job de `pg_cron`). No tocan datos existentes. **Aplícalas antes de desplegar el código del Hito 4B.**
   - Hito 5A, **en este orden**: `20261202000100_clientes.sql` (extensión `unaccent` y `search_text`, índice por última visita, registro `customer_audit_log`, lista `search_customers` y las funciones de la ficha: `update_customer`, `revoke_customer_marketing`, `log_customer_export` y `log_customer_download`) y `20261202000200_clientes_anonimizar.sql` («Borrar sus datos» con `anonymize_customer`, la anonimización automática `anonymize_inactive_customers` y una **nueva versión de `run_hourly_jobs`** que, una vez al día —en la ejecución de las 03:07 de Madrid—, anonimiza a los clientes sin actividad en 3 años y borra del registro lo que tenga más de 3 años; mismo nombre y sin argumentos, así que el job `mesa-hourly` no cambia; también trae **nuevas versiones de `upsert_customer` y `upsert_online_customer`**, con la misma firma y los mismos permisos, para que una reserva hecha justo mientras se borran los datos de ese cliente se lleve una ficha nueva en vez de la anonimizada). No tocan datos existentes. **Aplícalas antes de desplegar el código del Hito 5A**: el código nuevo llama a esas funciones; el del 4B sigue funcionando con ellas.
   - Hito 5B: `20261209000100_estadisticas.sql` (tabla `menu_views` con las visitas a cada carta por día, sin datos personales; el contador `record_menu_view`, solo para `service_role`; `menu_views_since`, la fecha desde la que se cuentan, que queda fijada **el día en que se aplica la migración**; las funciones de las estadísticas `restaurant_stats` y `platform_stats`, para `authenticated`, con sus auxiliares `stats_open_services`, `stats_reservations` y `stats_summary`, para nadie; y el índice `reservations_starts_at_idx` para las métricas globales). No toca datos existentes. **Aplícala justo antes de desplegar el código del Hito 5B** (el mismo día, para que «Se cuentan desde» coincida con la publicación): el código nuevo llama a esas funciones; el del 5A sigue funcionando con ella. Crear el índice bloquea las escrituras en `reservations` un momento: aplícala fuera de las horas de más reservas.
   - Hito 6A: `20261214000100_demo.sql` (columna `restaurants.is_demo`, con un índice único para que solo haya una demo, y las funciones del restaurante de demostración: `reset_demo_restaurant`, más nuevas versiones de `get_public_restaurant`, `list_public_slugs`, `list_public_menus` y `platform_stats`, que dejan la demo fuera de las listas públicas y de las métricas). No toca datos existentes. **Aplícala antes de desplegar el código del Hito 6A**: si se despliega antes, `/admin` pide `is_demo` y la lista de restaurantes sale vacía.
   - **`unaccent`:** `20261202000100_clientes.sql` la crea en el esquema `extensions`. Antes de aplicarla, comprueba que el proyecto no la tiene ya en otro esquema: `select extnamespace::regnamespace from pg_extension where extname = 'unaccent';` tiene que dar `extensions` o ninguna fila. Si da otro (por ejemplo, `public`), muévela antes con `alter extension unaccent set schema extensions;` (si no, la migración falla al crear `search_text` y no se aplica nada).
   - **Primera ejecución diaria:** en la primera ejecución de las 03:07 (Madrid) tras aplicar `…0200`, la tarea horaria anonimiza a los clientes sin alta ni reservas en los últimos 3 años y sin reservas por delante. Hoy no debería haber ninguno (los clientes nacen con el Hito 4A); compruébalo antes con `select restaurant_id, count(*) from public.customers c where c.anonymized_at is null and c.created_at < now() - interval '3 years' and not exists (select 1 from public.reservations r where r.customer_id = c.id and r.starts_at >= now() - interval '3 years') group by 1;`. El resumen de `run_hourly_jobs()` gana `"anonymized"` (número en la ejecución de las 03:07; `null` en las demás).
   - **Tarea horaria (`pg_cron` + `pg_net`):** `20261128000400_emails_tareas.sql` activa las extensiones `pg_net` (esquema `extensions`) y `pg_cron` y programa el job `mesa-hourly` (`7 * * * *`, `select public.run_hourly_jobs()`) **solo si el servidor las tiene** (Supabase sí; la BD local de pruebas no). Compruébalo en Integrations → Cron (o `select jobname, schedule, command from cron.job;`): tiene que salir `mesa-hourly`. Si no sale, actívalas en Database → Extensions y vuelve a ejecutar el bloque final de esa migración desde el SQL Editor.
   - **Secretos de Vault** (los crea quien publica, sin mostrarlos; nunca en una migración): `mesa_site_url` (la URL de producción, sin barra final) y `mesa_cron_secret` (el mismo valor que `CRON_SECRET` de Vercel):

     ```sql
     select vault.create_secret('https://<dominio>', 'mesa_site_url');
     select vault.create_secret('<el mismo valor que CRON_SECRET>', 'mesa_cron_secret');
     ```

     Para cambiarlos: `select vault.update_secret((select id from vault.secrets where name = 'mesa_cron_secret'), '<nuevo>');`. Sin ellos, la tarea horaria hace su trabajo en la BD (recordatorios, cierre automático, limpieza) pero no avisa a la app; los emails pendientes salen igualmente con la siguiente acción que envíe emails.
   - **Rotar `CRON_SECRET`:** genera la nueva con `openssl rand -base64 48` (igual que `MANAGE_TOKEN_SECRET`). Primero cámbiala en Vercel (Production) y **vuelve a desplegar**; después, en Vault, con el `vault.update_secret` de arriba para `mesa_cron_secret`. Entre los dos pasos la app rechaza la llamada de pg_cron (401): como mucho se pierde una pasada horaria, y sus emails salen con la siguiente acción que envíe emails o en la pasada siguiente.
   - **Primera ejecución del job:** el job corre en el minuto 7 de cada hora. Después de la primera, comprueba tres cosas (`cron.job_run_details` no guarda el JSON que devuelve `run_hourly_jobs()`, solo si la sentencia terminó bien):
     1. `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;`: tiene que salir `status = succeeded`. Si la consulta no sale o da error de permisos, ejecuta `grant usage on schema cron to postgres;` desde el SQL Editor y espera a la siguiente hora.
     2. `select status_code, content, error_msg, created from net._http_response order by created desc limit 3;` (pg_net guarda las respuestas unas horas): tiene que salir `status_code = 200` y en `content` el resumen de la cola, `{"claimed":…,"sent":…,"failed":…,"skipped":…}`. Con `401`, la clave no coincide (`CRON_SECRET` de Vercel y `mesa_cron_secret` de Vault son distintas); con `503`, falta `CRON_SECRET` en Vercel; sin filas nuevas, faltan los secretos de Vault o pg_net ha fallado (el aviso `run_hourly_jobs: no se pudo avisar a la app` queda en los logs de Postgres).
     3. En los logs de Vercel, la línea `[cron] cola de emails` con esos mismos números, una vez por hora.
   - **Limpieza de `rate_limits`:** cada ejecución borra los intentos de hace 23 h o más (ninguna huella dura más de 24 h); no hace falta tocar nada a mano.
   - **Tiempo real:** `20261127000100_reservas.sql` añade `reservations`, `reservation_tables` y `blocks` a la publicación `supabase_realtime` (si existe y no es `FOR ALL TABLES`, como en todo proyecto de Supabase). Compruébalo en Database → Publications → `supabase_realtime`: tienen que salir esas tres tablas. Si no, actívalas ahí a mano. Las altas y los cambios llegan filtrados por restaurante y por las RLS de cada usuario; los borrados, no: solo traen la clave primaria, así que el panel solo reacciona a los borrados de los bloqueos que está enseñando (y no escucha los de `reservation_tables`, porque todo cambio de mesas pasa también por `reservations`). Al reconectar o al volver a la pestaña, el panel se refresca solo.

   Después, revisa los avisos de seguridad y rendimiento con `get_advisors` (MCP de Supabase) o en Advisors del panel. Es normal que queden avisos 0028/0029 (funciones `SECURITY DEFINER` ejecutables):
   - para `anon`: `get_invitation`, `get_public_restaurant`, `list_public_slugs`, `get_public_menu` y `list_public_menus` (la mini-web y la carta pública solo leen por ellas). **Ni el Hito 4B ni el 5A ni el 5B añaden ninguna para `anon`**: las funciones públicas de la reserva online (`get_public_booking_day`, `create_public_reservation`, `get_public_reservation`, `modify_public_reservation`, `cancel_public_reservation`, `public_booking_enabled`, `hit_rate_limit`), las de la cola (`claim_outbox`, `finish_outbox`, `skip_outbox`, `outbox_email_data`), la anonimización automática (`anonymize_inactive_customers`) y, desde el Hito 5B, el contador de visitas a la carta (`record_menu_view`) solo las ejecuta `service_role`;
   - para `authenticated`: las de permisos (`is_member`, `has_role`, `my_role`, `belongs_to`, `is_platform_admin`, `my_restaurants`) y las de negocio (`create_restaurant`, `create_invitation`, `accept_invitation`, `set_restaurant_status`, `log_admin_view`, `restaurant_team`, `change_slug`, `restaurant_missing_fields`, `publish_restaurant`, `set_dish_unavailable`, `set_menu_unavailable_mode`, `get_public_menu`, `list_public_menus`, `create_panel_reservation`, `create_walk_in`, `update_panel_reservation`, `set_reservation_status`, `undo_reservation_status`, `retry_outbox` y, desde el Hito 5A, `update_customer`, `revoke_customer_marketing`, `log_customer_export`, `log_customer_download` y `anonymize_customer` y, desde el Hito 5B, `restaurant_stats` y `platform_stats`, que solo devuelven agregados y comprueban dentro quién llama). `search_customers` y `search_text` son `SECURITY INVOKER` (leen con las RLS del usuario).

   Son intencionados: **no les quites los permisos**, porque las políticas RLS y la mini-web dependen de ellos. También es intencionado el aviso «RLS enabled, no policy» (nivel INFO) de `rate_limits`: nadie la lee ni la escribe directamente, solo `hit_rate_limit` y la tarea horaria. Cualquier otro aviso de seguridad sí hay que corregirlo.
   - Del rendimiento, con las tablas del Hito 4A es normal ver avisos `unindexed_foreign_keys` (nivel INFO) en las claves foráneas compuestas `(x_id, restaurant_id)` de `tables`, `reservations`, `reservation_tables` y `blocks`: sus índices empiezan por la columna `x_id` o la acompañan con otra, y el advisor no los da por buenos. Son intencionados (las consultas y los borrados en cascada usan esos índices) y no hay que crear índices compuestos extra.
   - Con la tabla del Hito 5B (`menu_views`) puede salir otro `unindexed_foreign_keys` (nivel INFO) en su clave foránea compuesta `(menu_id, restaurant_id)` a `menus`. Es intencionado: la clave primaria de `menu_views` empieza por `menu_id`, así que cubre los borrados en cascada, y el advisor no la da por buena. No hay que crear ningún índice extra.
   - Tras aplicar las migraciones, haz una prueba real de subida como Administrador: sube un logo y una foto de galería y comprueba que aparecen en Storage → `restaurant-media`.
3. Storage (lo crea la migración `20261125000100_local.sql`): en Storage → Buckets comprueba que existe `restaurant-media`, **público**, con límite de 2 MB y tipos `image/webp` e `image/jpeg`, y que en Storage → Policies aparecen `restaurant_media_select`, `restaurant_media_insert`, `restaurant_media_update` y `restaurant_media_delete` sobre `storage.objects`. Si la migración no pudiera crear esas políticas por permisos, créalas a mano en esa pantalla con la expresión `public.can_manage_media(bucket_id, name)` (en `insert` como *with check*; en `update`, en las dos), para el rol `authenticated`.
   - Si al crear las políticas sobre `storage.objects` falla con «must be owner of table objects», ejecuta la parte de Storage de `20261125000100_local.sql` desde el SQL Editor de Supabase.
   - La extensión `btree_gist` se instala en el esquema `extensions` (la necesitan las restricciones que impiden solapar servicios y cierres).
   - El plan gratuito no transforma imágenes: el navegador las reduce y las pasa a WebP antes de subirlas. No hace falta activar *Image Transformations*.
   - Desde el Hito 3, la carpeta `{restaurante}/dishes/` (fotos de platos) la pueden gestionar el Administrador y el Encargado; el resto del bucket, solo el Administrador. Haz una prueba real como Encargado: sube la foto de un plato y comprueba que aparece en `restaurant-media/<id>/dishes/`.
4. Settings → API Keys: copia la *publishable key* y la *secret key* en `.env.local` (ver `.env.example`).
5. Authentication → URL Configuration:
   - **Site URL**: la URL pública (en local `http://localhost:3000`).
   - **Redirect URLs**: `http://localhost:3000/auth/confirm` y `https://<dominio>/auth/confirm`.
     En el proyecto de **desarrollo** (el que usan las vistas previas) añade también el comodín de Vercel: `https://*-<equipo>.vercel.app/auth/confirm`.
6. Authentication → Providers → Email: deja activado el acceso con email y contraseña. Desactiva **"Allow new users to sign up"**: las cuentas solo se crean mediante invitación.
7. Authentication → SMTP: configura el SMTP de **Resend** (host `smtp.resend.com`, puerto 465, usuario `resend`, contraseña = API key de Resend) con el mismo remitente que `EMAIL_FROM`. Lo usan los emails de recuperación de contraseña.
8. Authentication → Emails: sustituye las plantillas en inglés por textos en castellano. La importante es **Reset password**: su enlace tiene que pasar por `/auth/confirm` con `token_hash`, para que la recuperación funcione aunque se abra el email en otro navegador o en el móvil.

   - **Asunto**: `Cambia tu contraseña`
   - **Cuerpo** (HTML):

   ```html
   <h2>Cambia tu contraseña</h2>
   <p>Hola:</p>
   <p>Nos has pedido cambiar la contraseña de tu acceso. Pulsa el botón y elige una nueva. Es rápido.</p>
   <p>
     <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/nueva-contrasena"
        style="display:inline-block;background:#FF7A1A;color:#0A1330;font-weight:700;padding:12px 20px;border-radius:6px;text-decoration:none">
       Elegir contraseña nueva
     </a>
   </p>
   <p>El enlace caduca pronto y solo sirve una vez.</p>
   <p>Si no has sido tú, ignora este email: tu contraseña sigue igual.</p>
   <p>Un saludo,<br />El equipo de FByte Solutions</p>
   ```

   En el resto de plantillas (Confirm signup, Invite user, Magic Link, Change email address) usa el mismo tono y el mismo esquema de enlace, cambiando `type` por `signup`, `invite`, `magiclink` o `email_change`. La app no las usa hoy (las cuentas se crean por invitación propia), pero así ningún email llega en inglés.

## 2. Resend
- `EMAIL_FROM` tiene que usar un **dominio verificado** en la cuenta de FByte.
- Los emails de reservas salen de `RESERVATIONS_FROM_ADDRESS` (`reservas@fbytesolutions.com`) con el nombre visible «<Restaurante> vía Mesa» y `reply-to` al email del restaurante (o al de avisos). Comprueba en Resend → Domains que `fbytesolutions.com` sigue verificado antes de activar la reserva online. Las invitaciones siguen saliendo de `EMAIL_FROM` (`no-responder@`).
- Cada email de reservas se anota en `email_outbox` con la reserva y se envía justo después de responder. Si falla, puede reintentarse pasados 15 min (segundo intento) y pasada 1 h (tercero); el reintento sale con la siguiente acción que envíe emails (del panel o de la web de reservas) o con la siguiente pasada de la tarea horaria, no a los 15 min exactos. Al tercer fallo queda «No se pudo enviar» con «Reintentar» en la ficha de la reserva.
- En local y en las pruebas (sin `VERCEL_ENV`), sin `RESEND_API_KEY` la app no envía nada (ni registra destinatario ni asunto) y muestra el enlace de invitación en pantalla.
- **En Vercel (Production y también Preview), sin `RESEND_API_KEY` no se envía ningún email ni se finge el envío**: la app registra un error, la cola de reservas no se toca y avisa de que no pudo enviar la invitación. Los administradores de restaurante nunca ven el enlace de invitación en producción; solo el superadmin de FByte.

## 3. Primer superadmin

```bash
ADMIN_PASSWORD='una-clave-larga-y-segura' pnpm admin:create persona@fbytesolutions.com
```

## 4. Desarrollo local

```bash
pnpm install
cp .env.example .env.local   # y rellénalo
pnpm dev
```

Pruebas: `pnpm test` (unitarias y de BD; la BD de pruebas se levanta sola en el puerto 54329) y `pnpm test:e2e` (requiere `.env.e2e`, con las claves del proyecto de desarrollo; mira el apartado 9.2).

## 5. Vercel
1. Importa el repositorio de GitHub.
2. Variables de entorno: todas las de `.env.example`, con `NEXT_PUBLIC_SITE_URL` = URL de producción.
   En las vistas previas, define `NEXT_PUBLIC_SITE_URL` en el entorno *Preview* (por ejemplo, la URL fija de la rama), o acepta que los enlaces de invitación y recuperación apunten al sitio de desarrollo.
   - **Nunca des la clave secreta de producción (`SUPABASE_SECRET_KEY`) a las vistas previas (Preview).** En el entorno Preview de Vercel usa las claves de un proyecto de Supabase de **desarrollo**, aparte del de producción.
3. Cada push a `main` despliega a producción; cada PR crea una vista previa.
   - Settings → Functions: comprueba que la región de las funciones es **`fra1` (Fráncfort)**, por RGPD y por latencia con Supabase (`eu-central-1`).
4. No hay variables nuevas en el Hito 2. Las server actions aceptan cuerpos de hasta 4 MB (`next.config.ts`), por debajo del límite de 4,5 MB de las funciones de Vercel; las fotos llegan ya comprimidas (máx. 2 MB).
5. La mini-web vive en `/<slug>` y se cachea por restaurante; los cambios del panel se ven al momento. `sitemap.xml` y `robots.txt` usan `NEXT_PUBLIC_SITE_URL`: ponla con la URL de producción.
6. No hay variables nuevas en el Hito 3. El PNG y el PDF del QR se generan en funciones de Node.js (`sharp` ya viene con Next.js). Los QR apuntan a `NEXT_PUBLIC_SITE_URL/<slug>/menu`: **antes de imprimir QR de verdad, comprueba que esa variable tiene la dirección definitiva** (la dirección antigua redirige a la nueva con la misma ruta —apartado 9.4—, así que los QR impresos siguen funcionando mientras se mantenga esa redirección; si solo cambia el slug, también).
7. Variables nuevas del Hito 4B (todas se leen al usarlas: el build no las necesita, salvo `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, que se fija al compilar):
   - **Secretos en Production y Preview:** las vistas previas de Vercel se tratan como producción (`VERCEL_ENV`). El secreto fijo de desarrollo de `MANAGE_TOKEN_SECRET` y las claves de prueba de Turnstile solo valen en local y en las pruebas, así que una vista previa **sin secretos reales no genera enlaces de gestión ni muestra Turnstile**. Define `MANAGE_TOKEN_SECRET`, `CRON_SECRET`, las dos claves de Turnstile y `RESERVATIONS_FROM_ADDRESS` en *Production* y en *Preview* (en Preview, con valores propios y, como siempre, la base de datos de desarrollo).
   - `MANAGE_TOKEN_SECRET`: al menos 32 caracteres aleatorios (`openssl rand -base64 48`). Firma los enlaces de los comensales. **Si la cambias, dejan de funcionar todos los enlaces ya enviados** (los emails nuevos salen bien; los antiguos llevan a «No encontramos esta reserva»). No la rotes salvo que se haya filtrado.
   - `CRON_SECRET`: al menos 32 caracteres aleatorios (`openssl rand -base64 48`); el mismo valor en el secreto de Vault `mesa_cron_secret`. Sin ella, `/api/cron/hourly` responde 503. Para rotarla, mira «Rotar `CRON_SECRET`» en el apartado 1.
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY`: el widget de Cloudflare Turnstile (modo *Managed*) del dominio de producción. En local y en las pruebas (sin `VERCEL_ENV`), si faltan, se usan las claves de prueba de Cloudflare (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`, siempre aprueban). **En Vercel (Production y Preview), sin claves, la web no acepta reservas online** y lo dice. `NEXT_PUBLIC_TURNSTILE_SITE_KEY` se incrusta en el build: **tiene que estar en Vercel antes de desplegar**, y si la cambias hay que volver a desplegar.
   - `RESERVATIONS_FROM_ADDRESS`: `reservas@fbytesolutions.com` (dominio verificado en Resend).
   Orden de publicación: **migraciones del Hito 4B → widget de Turnstile → secretos en Vercel y en Vault → comprobar el dominio en Resend y el job de `pg_cron` → revisar el apartado «8. Antes de desplegar (Hito 4B)» de este documento → desplegar y probar** (ver la lista de comprobación del plan del Hito 4B).
8. No hay variables nuevas en el Hito 4A. El tiempo real del panel de reservas usa `NEXT_PUBLIC_SUPABASE_URL` y la *publishable key* con la sesión del usuario (nunca la clave secreta). Orden de publicación: **primero las migraciones del Hito 4A en Supabase, después el despliegue**.
9. No hay variables nuevas en el Hito 5A. El CSV y el PDF de los clientes se generan en funciones de Node.js (`pdf-lib`, ya instalado) con la sesión del usuario. Orden de publicación: **primero las dos migraciones del Hito 5A en Supabase (en orden), después el despliegue**.
10. No hay variables nuevas en el Hito 5B. El contador de la carta (`POST /api/menu-view`) usa `SUPABASE_SECRET_KEY` y `MANAGE_TOKEN_SECRET` (la huella de la IP para el límite de 30 visitas por carta y hora, como la reserva online); sin ellas, la carta se ve igual pero no cuenta visitas. Las estadísticas y su CSV se calculan en la BD con la sesión del usuario. Orden de publicación: **primero la migración del Hito 5B en Supabase, después el despliegue, el mismo día**.
11. No hay variables nuevas en el Hito 6A. Orden de publicación: **primero la migración del Hito 6A en Supabase, después fusionar y desplegar** (si se despliega antes, `/admin` pide `is_demo` y la lista sale vacía).

## 6. Cloudflare Turnstile (reserva online)
1. En Cloudflare → Turnstile, crea un widget para el dominio de producción (y `localhost` si lo quieres probar en local con claves reales), en modo **Managed**.
2. Guarda la *site key* en `NEXT_PUBLIC_TURNSTILE_SITE_KEY` y la *secret key* en `TURNSTILE_SECRET_KEY` (Vercel, entornos *Production* y *Preview*; en Preview, si quieres probar con el widget real, añade también el dominio de la vista previa al widget), sin copiarlas en ningún otro sitio. La *site key* se incrusta al compilar: ponla **antes** de desplegar.
3. El widget solo sale en el último paso del alta online; ver, modificar y cancelar con el enlace no lo llevan (tienen su límite de intentos). El servidor comprueba el token con `siteverify` antes de tocar la BD.

## 7. Revisión legal (antes de abrir a clientes)
1. El contrato de encargado del tratamiento (`src/lib/legal/dpa.ts`, versión `2026-11-borrador`) y el aviso legal de la mini-web son plantillas marcadas «PENDIENTE DE REVISIÓN LEGAL»: tiene que revisarlas un abogado antes de publicar restaurantes reales.
2. Vercel, Resend y Cloudflare son proveedores de EE. UU.: incluye las **transferencias internacionales de datos** (y sus garantías) en el contrato y en la lista de subencargados.
3. Desde el Hito 4B hay una **política de privacidad de las reservas** por restaurante (`/<slug>/privacidad`, `src/lib/legal/privacy.ts`, en los seis idiomas) marcada «PENDIENTE DE REVISIÓN LEGAL». Nombra a Cloudflare Turnstile como subencargado, igual que la lista de subencargados del contrato (`src/lib/legal/dpa.ts`): revisa las dos a la vez.
4. **Datos legales de FByte** en `src/config/brand.ts` (`BRAND.legal`): FByte Solutions LLC, una LLC de EE. UU. (Nuevo México), con su EIN, su domicilio en Albuquerque, teléfono y email. Salen en el aviso legal, la privacidad y las cookies de FByte (`/legal/aviso-legal`, `/legal/privacidad`, `/legal/cookies`, enlazadas al pie de la portada, del inicio de sesión, de la invitación y del panel; `src/lib/legal/fbyte.ts`, solo en castellano) y firman las páginas legales de la demo (`src/lib/legal/holder.ts`: en `/demo` el titular y responsable es FByte, no el restaurante inventado, y desaparecen «Encargado del tratamiento» y «Plataforma»). Que el abogado revise, por ser una empresa de fuera de la UE que ofrece el servicio en España:
   - si hace falta un **representante en la UE** (art. 27 RGPD) y nombrarlo en las páginas de privacidad;
   - la **transferencia internacional** a la propia FByte (EE. UU.) en el contrato de encargado y en las privacidades;
   - qué dice la LSSI para un prestador no establecido en la UE, y si «Se aplica la legislación española» sigue valiendo en los avisos legales.
5. Desde el Hito 5A hay también una **política de cookies** por restaurante (`/<slug>/cookies`, `src/lib/legal/cookies.ts`, en los seis idiomas), marcada «PENDIENTE DE REVISIÓN LEGAL»: el abogado la revisa junto con la política de privacidad del restaurante (`src/lib/legal/privacy.ts`), que ahora dice que el restaurante puede entregar y borrar los datos del comensal.
6. Desde el Hito 5B, al abrir la carta se calcula una huella de la IP (sin cookies) para contar las visitas y evitar abusos; se borra en un máximo de 24 horas. La política de privacidad del restaurante (`src/lib/legal/privacy.ts`) lo dice en una frase nueva en los seis idiomas (interés legítimo, como la huella de la reserva online): que el abogado revise también esa frase.
7. `DPA_VERSION` sigue siendo `2026-11-borrador`: cambiarla obliga a que los restaurantes publicados vuelvan a aceptar el contrato. Se hace con el abogado en el Hito 6 (con una migración nueva).

## 8. Antes de desplegar (Hito 4B)
1. **La reserva online nace activada.** `online_enabled` (ajustes de reserva), `online_bookable` (cada mesa) y `auto_confirm` (ajustes) valen `true` por defecto: en cuanto se despliegue el código, **todo restaurante publicado con mesas enseña «Reservar» en su mini-web y acepta reservas online confirmadas al momento**, sin que nadie las revise. Revisa restaurante por restaurante, en Reservas → Ajustes:
   - «Aceptar reservas desde tu web (botón «Reservar»)», en «Reserva online»;
   - qué mesas tienen «Se puede reservar online»;
   - «Confirmar las reservas online sin revisarlas» (confirmación automática);
   - «Máximo de personas online» (8 por defecto; por encima, la web envía una solicitud);
   - «Cambiar o cancelar hasta (horas antes)» (2 por defecto).

   Si no da tiempo a revisarlos antes, desactiva la reserva online de todos **antes de desplegar** (con las migraciones ya aplicadas) desde el SQL Editor, y que cada restaurante la active en Reservas → Ajustes cuando lo haya revisado:

   ```sql
   insert into public.booking_settings (restaurant_id, online_enabled)
   select r.id, false from public.restaurants r
   on conflict (restaurant_id) do update set online_enabled = false;
   ```
2. **Cierre automático de las «En mesa» antiguas.** En la primera ejecución del job (minuto 7 de la hora siguiente a aplicar `20261128000400_emails_tareas.sql`, aunque el código aún no esté desplegado), las reservas «En mesa» (`seated`) del Hito 4A que acabaron hace más de 2 h pasan a «Finalizada» (`completed`) y suman una visita a su cliente. Para ver cuántas son antes: `select restaurant_id, count(*) from public.reservations where status = 'seated' and ends_at < now() - interval '2 hours' group by 1;`.

## 9. Hito 6A: entornos, pruebas E2E, demo y dirección definitiva

### 9.1 Entornos

| Entorno | Dónde corre | Base de datos | Para qué |
| --- | --- | --- | --- |
| Local | `pnpm dev` en tu ordenador | La de `.env.local` (normalmente, la de **desarrollo**) | Programar |
| Pruebas de BD | `pnpm test:db` | PostgreSQL 16 local en el puerto 54329 (`pnpm db:test:start`) | Pruebas de la BD; se borra en cada ejecución |
| E2E | `pnpm test:e2e` (`next build` + `next start` en el puerto 3100) | Supabase **mesa-restaurantes-desarrollo** (`.env.e2e`) | Los 5 caminos principales y la prueba de humo, en un navegador |
| Vistas previas | Vercel, entorno *Preview* | Supabase **mesa-restaurantes-desarrollo** | Probar una rama antes de publicarla |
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
