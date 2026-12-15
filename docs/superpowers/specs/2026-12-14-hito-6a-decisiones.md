# Mesa — Hito 6A (Demo y preparación del lanzamiento): decisiones de diseño

- **Fecha:** 14/12/2026
- **Completa:** `docs/superpowers/specs/2026-11-24-plataforma-restaurantes-design.md` (§13 «Datos de demostración», §14 hito 6, §15) y los documentos de decisiones de los Hitos 2 a 5B. Si hay contradicción, manda este documento.
- **Estado de partida:** Hito 5B en `main` (441f238), desplegado y probado a mano. **Todas** las migraciones de `supabase/migrations/` ya están aplicadas en Supabase: no se editan; todo cambio de BD va en migraciones nuevas (`20261214…`).

## Alcance del Hito 6
1. **El Hito 6 se parte en tres:** **6A** (este documento: restaurante de demostración, entornos, dirección definitiva, página de venta y pruebas E2E), **6B** (piloto con un restaurante real y sus ajustes; se diseña cuando haya piloto) y **la parte legal**, en paralelo (datos de `BRAND.legal`, revisión del abogado y cambio de `DPA_VERSION`; entra en cuanto el usuario tenga los datos y la revisión).

## Decisiones confirmadas por el usuario
2. **BD de producción = el proyecto actual** (`mxwrxzahchirzzoexgta`, hoy llamado «mesa-restaurantes-dev»). El usuario le cambia el nombre a «mesa-restaurantes» y pasa la organización al plan **Pro** antes del piloto (copias diarias). Los datos de prueba se borran al publicar, con su confirmación.
3. **Proyecto Supabase nuevo de desarrollo** («mesa-restaurantes-dev», Fráncfort) para las vistas previas de Vercel y las pruebas E2E. El usuario decide antes de crearlo si pausa «dosi-app» (plan gratuito: 2 proyectos activos) o paga el proyecto extra con el plan Pro.
4. **Demo enseñada por el usuario:** la mini-web, la carta y la reserva de la demo son públicas; el panel lo enseña el usuario con su cuenta. Se reinicia con un botón.
5. **Demo: casa de comidas española** (tapas, raciones y menú del día).
6. **Fotos de bancos gratuitos** (Unsplash o Pexels), con su procedencia anotada.
7. **Dirección definitiva: `mesa.fbytesolutions.com`.**
8. **Página de venta sencilla** en la portada, con contacto por **WhatsApp y email**. Sin precios ni formulario.
9. **Pruebas E2E de los caminos principales** (5 pruebas), contra el proyecto de desarrollo.
10. **Enfoque A para la demo:** un módulo de TypeScript genera los datos y un botón de `/admin` la reinicia.

## Decisiones técnicas

### Restaurante de demostración
11. **Identidad:** «Casa Candela», slug `demo`, zona `Europe/Madrid`, idiomas `es` (por defecto), `en` y `fr`, publicado (`active`). Contrato aceptado en nombre de FByte (`dpa_version` la vigente, `dpa_accepted_by` = quien reinicia).
12. **Contenido** (en `src/lib/demo/`, separado en contenido y generador):
    - Ficha: descripción, dirección y teléfono inventados, logo, portada, galería (4–6 fotos) y redes vacías.
    - Horario: martes a domingo, comida 13:00–16:00 y cena 20:30–00:30 (pasa de medianoche); lunes cerrado.
    - Carta (`carta`) con unos 25 platos en 4 categorías (tapas, raciones, principales y postres), en los 3 idiomas; varios con dos precios (tapa y ración); alérgenos correctos y variados (los 14 aparecen al menos una vez); etiquetas; un plato agotado; unas 10 fotos de platos.
    - Menú del día (`daily`) de lunes a viernes, 14,50 €, con primeros, segundos, postre e «incluye».
    - 14 mesas activas (de 2, 4 y 6 plazas; 2 no reservables online), ajustes de reserva por defecto.
    - Unos 60 clientes con nombres inventados; email en el dominio reservado `casa-candela.invalid` (RFC 2606, nunca entregable) o sin email; algunos con consentimiento comercial.
    - Reservas de las **8 semanas anteriores** y las **2 siguientes** al día del reinicio, dentro de los servicios: estados variados (mayoría finalizadas; canceladas, no-shows, alguna rechazada y pendiente), los tres orígenes, nunca dos en la misma mesa a la vez. Los contadores de cada cliente cuadran con sus reservas.
    - Visitas a la carta (`menu_views`) de las 8 semanas anteriores, con más visitas el fin de semana.
13. **Determinista:** el generador recibe la fecha del reinicio y usa un generador aleatorio con semilla fija; con la misma fecha produce los mismos datos.
14. **Ningún email sale hacia los datos inventados:** las reservas sembradas no generan avisos ni recordatorios (no pasan por el outbox ni quedan pendientes de recordatorio) y sus emails son `.invalid`. Las reservas que hagan visitantes reales en la demo funcionan como en cualquier restaurante (emails incluidos).
15. **Marca `is_demo`:** columna nueva `restaurants.is_demo boolean not null default false`, con índice único parcial (como mucho una demo). Efectos:
    - `platform_stats()` excluye la demo (se reemplaza en la migración nueva);
    - `/admin` la lista con la etiqueta «Demo»;
    - en la mini-web, la carta, la reserva y las páginas legales sale el aviso «Restaurante de demostración: los datos son inventados» (en el idioma de la página);
    - `noindex` en todas sus páginas públicas y fuera de `sitemap.xml`.
16. **Reinicio atómico:** función `reset_demo_restaurant(p_data jsonb, p_admin uuid)` (SECURITY DEFINER, `search_path = ''`, solo `service_role`). En una transacción: borra el restaurante con `is_demo` (en cascada), inserta el nuevo con todo su contenido y hace a `p_admin` Administrador. Si el slug `demo` lo tiene un restaurante que no es la demo, falla con `DEMO_SLUG_TAKEN` y no toca nada. Registra la acción en el registro de auditoría.
17. **Fotos en el reinicio:** las fotos viven en el repositorio (comprimidas a WebP). El servidor las sube al bucket `restaurant-media` bajo el id nuevo **antes** de la transacción; si la transacción falla, borra lo subido; si sale bien, borra la carpeta de la demo anterior (si falla ese borrado, solo queda basura, no se rompe nada).
18. **Botón en `/admin`:** tarjeta «Restaurante de demostración» con enlace a `/demo`, enlace a su panel, fecha del último reinicio y el botón «Reiniciar la demo» (con confirmación: «Se borra la demo entera, también las reservas que haya hecho la gente, y se vuelve a crear»). Solo FByte (`is_platform_admin`). Mensajes de éxito y de error en la voz de FByte.
19. **Procedencia de las fotos:** `src/lib/demo/assets/CREDITOS.md` (o junto al contenido) con autor, banco, enlace y licencia de cada foto.

### Entornos
20. **Producción (proyecto actual):** se renombra (lo hace el usuario; el nombre no cambia dirección ni claves). Al publicar se borran el «Restaurante de Prueba» y los usuarios de prueba, **mostrando antes la lista exacta y con confirmación del usuario**; la cuenta de FByte se queda.
21. **Desarrollo (proyecto nuevo):** primero el usuario renombra el actual (para liberar el nombre) y elige pausar «dosi-app» o pagar el proyecto extra. Se crea en `eu-central-1` (con confirmación del coste), se le aplican todas las migraciones y se configura como producción, sin datos reales. El usuario pone sus claves en el entorno *Preview* de Vercel (nunca por el chat).
22. **`docs/setup.md`:** tabla de entornos (local, desarrollo, producción: qué BD usa cada uno) y cómo lanzar las E2E.

### Dirección definitiva
23. **`mesa.fbytesolutions.com`** (el DNS de fbytesolutions.com lo gestiona Vercel): se añade al proyecto como dirección principal y `fbyte-mesa-restaurantes.vercel.app` redirige (308) a la nueva con la misma ruta, para que sigan funcionando los enlaces de emails ya enviados y los QR impresos.
24. **Al cambiar de dirección:**
    - secreto de Vault `mesa_site_url` → la dirección nueva (la llamada horaria de `pg_net` no sigue redirecciones);
    - widget de Turnstile: añadir la dirección nueva;
    - el usuario pone `NEXT_PUBLIC_SITE_URL` en Vercel y vuelve a desplegar, y en Supabase (Autenticación → URL) pone la dirección nueva como principal y en las permitidas.
25. **Código:** nada depende de `vercel.app`; solo cambia `docs/setup.md`.

### Página de venta (portada `/`)
26. **Secciones:** cabecera (logo y «Entrar al panel»); titular con «Ver la demo» (`/demo`) y «Escríbenos»; seis funciones (mini-web, carta digital con QR/alérgenos/idiomas, reservas online y por teléfono en un panel, clientes e historial, estadísticas, RGPD resuelto); capturas; tres pasos para empezar; contacto; pie con los enlaces legales de FByte.
27. **Textos** en castellano de España, con tuteo y la voz de FByte, todos en un solo archivo (`src/lib/landing/content.ts`). Sin precios, sin cifras inventadas y sin promesas que Mesa no cumpla.
28. **Contacto:** `BRAND.contact = { whatsapp, email }`, vacíos hasta que el usuario los dé (no son secretos). WhatsApp abre `wa.me` con un mensaje ya escrito; email, `mailto:` con el asunto puesto. Si un dato está vacío, su botón no sale; si están los dos vacíos, «Escríbenos» desaparece del titular.
29. **Capturas** del panel y de la carta en el móvil, sacadas de la demo con Playwright mediante un script (`pnpm screenshots`), guardadas en `public/landing/` en WebP, con texto alternativo.
30. **Metadatos:** título, descripción e imagen para redes; la portada sí se indexa.

### Pruebas
31. **Unitarias:** el generador de la demo (determinismo, alérgenos válidos, sin solapes en una mesa, todos los estados y orígenes, contadores de clientes coherentes, reservas dentro de los servicios, nada de emails entregables) y la portada (con y sin datos de contacto).
32. **BD:** `reset_demo_restaurant` es todo o nada, solo `service_role`, nunca toca un restaurante real, falla con `DEMO_SLUG_TAKEN`, deja una sola demo; `platform_stats` excluye la demo; las reservas sembradas no generan trabajo de emails.
33. **E2E (Playwright, carpeta `e2e/`)** contra la app en local (`next build` + `next start`) conectada al proyecto de desarrollo, con las claves de prueba de Turnstile y sin enviar emails reales. Cada ejecución crea su propio restaurante (`e2e-<aleatorio>`) con la clave secreta de desarrollo y lo borra al acabar. Caminos:
    1. reserva online completa en un móvil emulado;
    2. cancelar desde el enlace de gestión (la prueba lo genera como el email);
    3. alta de una reserva telefónica desde el panel;
    4. editar un plato y verlo en la carta pública en el móvil;
    5. invitar a un usuario y que se dé de alta.

### Publicación (cada paso que toca producción, con confirmación del usuario)
34. Orden: crear el proyecto de desarrollo y pasar las E2E → migración del 6A en producción y desplegar → borrar los datos de prueba (con la lista delante) → reiniciar la demo desde `/admin` → activar `mesa.fbytesolutions.com`, la redirección, `mesa_site_url` y Turnstile → prueba manual del usuario.

## Fuera del Hito 6A (no se construye)
Piloto y ajustes (6B); parte legal (`BRAND.legal`, revisión del abogado, `DPA_VERSION`); precios, planes y pagos; formulario de contacto; reinicio automático de la demo; cuenta de demo para que los clientes entren solos al panel; dominio propio por restaurante.
