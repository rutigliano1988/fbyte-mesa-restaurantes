# Mesa — Hito 5A (Clientes y RGPD): decisiones de diseño

- **Fecha:** 02/12/2026
- **Completa:** `docs/superpowers/specs/2026-11-24-plataforma-restaurantes-design.md` (§3.1, §8.1, §11, §13) y los documentos de decisiones de los Hitos 2, 3, 4A y 4B. Si hay contradicción, manda este documento.
- **Estado de partida:** Hito 4B en `main` (6e1dd6b), desplegado y probado a mano por el usuario. **Todas** las migraciones de `supabase/migrations/` ya están aplicadas en Supabase: no se editan; todo cambio de BD va en migraciones nuevas (`20261202…`).
- **El Hito 5 se parte en dos:** 5A (este documento: clientes y RGPD) y 5B (estadísticas y registro de platos vistos).

## Decisiones confirmadas por el usuario
1. **Alcance:** pantalla de Clientes (lista con buscador y filtros, ficha con historial, notas y etiquetas), quitar el consentimiento comercial, exportar a CSV a quienes lo aceptaron, borrar los datos de un cliente, anonimización automática a los 3 años y textos legales. **Extra:** descargar los datos de un cliente (derecho de acceso). **Fuera:** unir fichas duplicadas.
2. **Borrar = anonimizar siempre.** Un solo botón, «Borrar sus datos»: la ficha queda como «Cliente anonimizado» y sus reservas se conservan sin datos personales para las estadísticas. No hay borrado físico de la ficha ni de sus reservas.
3. **Reservas futuras:** no se puede anonimizar a un cliente con reservas `pending` o `confirmed` cuyo `starts_at` sea futuro, ni `seated`. El panel las lista y pide cancelarlas antes.
4. **Editar la ficha** (nombre, email, teléfono, notas, etiquetas) y **quitar el consentimiento comercial:** los tres roles (`customers.view`). Exportar CSV y descargar datos (`customers.export`), borrar datos y ver el registro (`customers.delete`): solo el Administrador.
5. **El consentimiento comercial no se da desde el panel.** Solo nace cuando el comensal marca la casilla al reservar online (Hito 4B). Desde el panel solo se quita.
6. **Descarga de datos en PDF legible** (ficha, consentimientos con fechas y todas las reservas). Incluye las **notas internas** (forman parte del derecho de acceso); la ficha avisa de ello junto al campo de notas.
7. **Textos legales del 5A:** política de cookies del restaurante (6 idiomas) y páginas de FByte para el panel: aviso legal, privacidad y cookies (solo en castellano). Todo marcado «PENDIENTE DE REVISIÓN LEGAL».
8. **Registro de acciones sobre datos de clientes**, visible solo para el Administrador en Clientes → «Registro».
9. **Lista con búsqueda en el servidor** (enfoque A): paginada, con búsqueda y filtros en la BD bajo RLS. Sin cargar todos los clientes en el navegador ni búsqueda difusa.

## Decisiones técnicas

### Datos (migración nueva)
10. **`customer_audit_log`**: `id`, `restaurant_id`, `customer_id` (nulo en la exportación CSV), `action` (`anonymized`, `auto_anonymized`, `exported_csv`, `downloaded_data`, `marketing_revoked`), `actor_id` (nulo si lo hizo la tarea automática), `rows` (número de clientes, solo en `exported_csv`), `created_at`. **Sin datos personales**: el nombre se muestra uniendo con `customers` en el momento de leer (si está anonimizado, sale «Cliente anonimizado»). FK compuesta `(customer_id, restaurant_id)`. RLS: `select` solo para `has_role(restaurant_id, '{admin}')` o FByte en soporte; nadie escribe directamente (solo las funciones). Las entradas se conservan 3 años y la tarea diaria borra las más antiguas.
11. **`customers`** no cambia de columnas (ya tiene `anonymized_at`, `marketing_opt_in`, `marketing_opt_in_at`). Índice nuevo para ordenar por última visita (`restaurant_id, last_visit_at desc nulls last`). Búsqueda sin acentos con la extensión `unaccent` (incluida en Supabase; se crea con `create extension if not exists unaccent with schema extensions`) envuelta en una función `immutable` propia.

### Funciones de BD (SECURITY DEFINER, `search_path = ''`, `has_role`, revocadas a `public`/`anon`)
12. **`update_customer(p_customer_id, p_name, p_phone, p_email, p_notes, p_tags)`** (`customers.view`): valida igual que el 4A (teléfono E.164, email en minúsculas, longitudes, etiquetas permitidas); rechaza con `DUPLICATE_PHONE`/`DUPLICATE_EMAIL` si choca con otra ficha del restaurante y con `CUSTOMER_ANONYMIZED` si la ficha está anonimizada. No toca el consentimiento.
13. **`revoke_customer_marketing(p_customer_id)`** (`customers.view`): pone `marketing_opt_in = false` y `marketing_opt_in_at = null` y anota `marketing_revoked`. No existe función para darlo.
14. **`anonymize_customer(p_customer_id)`** (solo `admin`): con bloqueo de la fila; si hay reservas activas futuras (decisión 3) devuelve `HAS_UPCOMING_RESERVATIONS`. Si no:
    - **Ficha:** `name = 'Cliente anonimizado'`, `email`, `phone`, `notes` a nulo, `tags = '{}'`, `marketing_opt_in = false`, `marketing_opt_in_at = null`, `anonymized_at = now()`. Los contadores y `last_visit_at` se quedan.
    - **Sus reservas:** `contact_email`, `contact_phone`, `notes`, `internal_notes` y `manage_token_hash` a nulo y `notify_customer = false` (el enlace deja de funcionar y el trigger de emails no encola nada).
    - **Cola de emails:** las filas `pending`/`sending`/`failed` de esas reservas pasan a `skipped` con `last_error = 'ANONYMIZED'`.
    - Anota `anonymized` con el actor. Una ficha ya anonimizada devuelve `CUSTOMER_ANONYMIZED`.
15. **Anonimización automática:** `anonymize_inactive_customers()` (solo `service_role`), llamada desde `run_hourly_jobs` **una vez al día** (en la ejecución de las 03:07, hora de Madrid). Elige los clientes no anonimizados cuya última actividad, `greatest(created_at, max(starts_at) de sus reservas)`, sea anterior a `now() - interval '3 years'` y que no tengan reservas activas futuras; aplica lo mismo que la decisión 14 y anota `auto_anonymized` sin actor. Devuelve cuántos anonimizó (va al resumen de `run_hourly_jobs`). Purga el registro de más de 3 años.
16. **`log_customer_export(p_restaurant_id, p_rows)`** y **`log_customer_download(p_customer_id)`** (solo `admin`): anotan la acción. La app los llama antes de devolver el archivo; si fallan, no se entrega el archivo.

### Panel
17. **Navegación:** sección «Clientes» (`/panel/[id]/clientes`, permiso `customers.view`) entre «Reservas» y «Local». Toda página nueva llama a `requirePanelAccess(restaurantId, permiso)`.
18. **Lista:**
    - **Columnas:** nombre, teléfono, email, etiquetas, visitas, no-shows, última visita y consentimiento comercial (icono con texto).
    - **Búsqueda:** por nombre, teléfono o email (sin mayúsculas ni acentos; el teléfono, por sus dígitos).
    - **Filtros:** etiqueta, «Con consentimiento comercial», «Con no-shows», «Sin visitas en 6 meses», «Anonimizados» (por defecto se ocultan).
    - **Orden:** última visita (por defecto), nombre o visitas. 50 por página.
    - Todo vive en la URL (`?q=&tag=&filtro=&orden=&pagina=`), así que se puede compartir y volver atrás.
19. **Ficha** (`/panel/[id]/clientes/[customerId]`):
    - Datos de contacto, notas (con el aviso «El cliente puede pedir ver estas notas»), etiquetas y contadores.
    - Consentimiento comercial con su fecha y «Quitar consentimiento» (con confirmación).
    - Historial de reservas (más reciente primero, con fecha, personas, estado, origen y enlace a la reserva).
    - Solo para el Administrador: «Descargar sus datos» y «Borrar sus datos» (confirmación con «No se puede deshacer»; si hay reservas futuras, las lista con enlace).
    - Una ficha anonimizada se ve en solo lectura.
20. **Desde una reserva:** el nombre del cliente enlaza a su ficha.
21. **Exportar CSV** (route handler con `requirePanelAccess(…, 'customers.export')`): solo clientes con `marketing_opt_in` y sin anonimizar; columnas nombre, email, teléfono, fecha del consentimiento, visitas, última visita; separador `;`, UTF-8 con BOM, fechas `dd/mm/aaaa`; campos que empiezan por `=`, `+`, `-` o `@` se escapan (inyección de fórmulas). Nombre del archivo `clientes-<slug>-<fecha>.csv`. Respuesta `Cache-Control: no-store`.
22. **Descargar datos** (route handler con `requirePanelAccess(…, 'customers.export')`, solo Administrador): PDF A4 con `pdf-lib` (ya en el proyecto): restaurante, fecha de generación, ficha, consentimientos (privacidad aceptada en cada reserva online con su fecha; comercial con su fecha o «No»), notas internas y reservas (fecha y hora local, personas, estado, origen, notas del cliente y notas internas). Varias páginas si hace falta. `Cache-Control: no-store`. Una ficha anonimizada no se descarga.
23. **Registro** (`/panel/[id]/clientes/registro`, solo Administrador): fecha y hora, quién («Mesa (automático)» si no hay actor), acción en castellano y cliente (enlace a la ficha, o «Cliente anonimizado»). 50 por página, más reciente primero.

### Textos legales
24. **`/[slug]/cookies`** en los 6 idiomas, enlazada al pie de las páginas públicas junto al aviso legal y la privacidad: sin cookies propias en la web, la carta ni la reserva; idioma en la URL; Google Maps solo si el comensal pulsa «Ver mapa» (el aviso de ese botón enlaza a la política); Cloudflare Turnstile en la página de reserva para comprobar que no es un robot. Marcada «PENDIENTE DE REVISIÓN LEGAL».
25. **Páginas de FByte** (`/legal/aviso-legal`, `/legal/privacidad`, `/legal/cookies`), en castellano, enlazadas al pie del inicio de sesión, de la invitación y del panel: datos de FByte (LSSI); privacidad de las cuentas del equipo (nombre, email, sesión, registros técnicos; finalidad prestar el servicio; subencargados); cookies técnicas de sesión de Supabase. `legal` ya es un slug reservado.
26. **Datos de FByte** (razón social, NIF, domicilio, email legal) en `src/config/brand.ts`. Mientras el usuario no los dé, se muestran como «PENDIENTE» y `docs/setup.md` lo apunta como tarea antes de vender.
27. **Política de privacidad del comensal:** se quita que la anonimización «llega más adelante» y se añade que el restaurante puede entregar sus datos y borrarlos. `DPA_VERSION` **no cambia** en el 5A (cambiarla obliga a avisar a los restaurantes publicados): se hace con el abogado en el Hito 6.

### Seguridad
28. Permisos dos veces (interfaz y BD). Las páginas públicas no ganan acceso a nada nuevo: ninguna función nueva para `anon`. La tabla `customers` sigue sin escritura directa para `authenticated`. FByte en modo soporte ve, pero no edita, exporta, descarga ni borra.
29. **Logs sin datos personales:** las acciones registran ids y códigos, nunca nombres, emails ni teléfonos.

### Pruebas
30. **De BD:**
    - Permisos por rol: Sala edita y quita consentimiento, pero no anonimiza ni lee el registro; otro restaurante y `anon` no ven nada.
    - `update_customer` (duplicados, anonimizada).
    - Que no haya forma de dar consentimiento.
    - `anonymize_customer`: cada campo de la ficha, de sus reservas y de la cola; el bloqueo con reservas futuras; la segunda llamada.
    - La anonimización automática: justo antes y justo después de los 3 años, cliente sin reservas, con reserva futura, ya anonimizado y que solo corra una vez al día.
    - Registro: una entrada por acción, sin datos personales, y la purga.
31. **Unitarias:** el CSV (escape, BOM, separador, fechas), el PDF (se genera y contiene los apartados), la lectura de búsqueda y filtros desde la URL y los textos legales en los 6 idiomas.
32. **Sin e2e:** lista de comprobación manual para el usuario.

## Fuera del Hito 5A
Estadísticas y registro de platos vistos (5B); unir fichas duplicadas; dar consentimiento desde el panel; envíos comerciales (con su enlace de baja); restaurante de demostración, revisión legal y cambio de `DPA_VERSION` (Hito 6).
