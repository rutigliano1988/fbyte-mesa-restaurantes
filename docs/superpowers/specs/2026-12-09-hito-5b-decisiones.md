# Mesa — Hito 5B (Estadísticas): decisiones de diseño

- **Fecha:** 09/12/2026
- **Completa:** `docs/superpowers/specs/2026-11-24-plataforma-restaurantes-design.md` (§3.1, §5 «Estadísticas», §8.2, §9, §13) y los documentos de decisiones de los Hitos 2 a 5A. Si hay contradicción, manda este documento.
- **Estado de partida:** Hito 5A en `main` (5d0e8f1), desplegado. **Todas** las migraciones de `supabase/migrations/` ya están aplicadas en Supabase: no se editan; todo cambio de BD va en migraciones nuevas (`20261209…`).

## Decisiones confirmadas por el usuario
1. **Carta: solo visitas por carta** (cuántas veces se abre cada carta, por día). No se miden platos. Se cuenta desde que se publique el 5B.
2. **Periodo:** atajos («Este mes», «Mes pasado», «Últimos 7 días», «Últimos 30 días», «Últimos 90 días») o dos fechas a mano (máximo 1 año). Cada cifra principal se compara con el periodo anterior de la misma duración.
3. **Ocupación = comensales / plazas por servicio:** por cada servicio abierto del periodo, comensales de las reservas efectivas de ese servicio dividido entre la suma de `max_capacity` de las mesas activas. Puede pasar del 100 % (una mesa usada dos veces): se muestra tal cual, con una nota.
4. **Extras:** métricas globales para FByte en `/admin` y exportar las estadísticas a CSV.
5. **Cálculo al momento en la BD** (enfoque A): funciones que devuelven solo agregados, sin tablas de resumen ni datos personales fuera de la BD.

## Decisiones técnicas

### Definiciones
6. **Reserva efectiva:** `confirmed`, `seated` o `completed`. Reservas y comensales cuentan solo las efectivas. Las `pending` no cuentan (se muestran aparte como «Pendientes ahora» si hay en el periodo).
7. **Tasa de cancelación** = (`cancelled_customer` + `cancelled_restaurant`) / (efectivas + canceladas + `no_show`). **Tasa de no-show** = `no_show` / (efectivas + `no_show`). Las `rejected` no cuentan en ninguna.
8. **Antelación media:** media de `starts_at − created_at` de las efectivas no walk-in, en horas si es menos de 2 días y en días si no.
9. **Día de una reserva = su día de servicio** (zona del restaurante; servicios que pasan de medianoche cuentan para el día en que empiezan), con los ayudantes existentes. Las reservas fuera de cualquier servicio cuentan en su día natural y en «Fuera de horario».
10. **Servicios abiertos** para la ocupación: los del horario semanal de cada día del periodo, con las excepciones aplicadas (cerrado o horario especial), hasta hoy incluido (nunca días futuros).
11. **Comparación:** periodo anterior de la misma duración, inmediatamente antes. Variación en %; si el anterior es 0, «Nuevo» en lugar del %.

### Datos (migración nueva)
12. **`menu_views`**: `restaurant_id`, `menu_id` (FK compuesta con `menus`, `on delete cascade`), `day date` (en la zona del restaurante), `views integer`; clave primaria `(menu_id, day)`; índice `(restaurant_id, day)`. RLS: `select` para quien tenga `stats.view` (Administrador, Encargado) o FByte; nadie escribe directamente. Sin caducidad (no tiene datos personales).
13. **`record_menu_view(p_slug, p_menu_id)`** (solo `service_role`): si el restaurante está activo y la carta es suya y está activa, suma 1 a la fila del día (upsert). Si no, no hace nada.

### Funciones de estadísticas (SECURITY DEFINER, `search_path = ''`)
14. **`restaurant_stats(p_restaurant_id, p_from date, p_to date)`** (`authenticated`; dentro, `has_role(..., '{admin,manager}')` o `is_platform_admin()`; si no, `FORBIDDEN`): devuelve un JSON con totales del periodo, totales del periodo anterior, series por día, por día de la semana, por servicio y por origen, ocupación por servicio y visitas por carta. Valida `p_from <= p_to`, máximo 366 días.
15. **`platform_stats()`** (`authenticated`; dentro, solo `is_platform_admin()`): restaurantes por estado, reservas efectivas de este mes y del mes pasado (zona `Europe/Madrid`), reparto por origen y los 5 restaurantes con más reservas del mes (id, nombre, recuento).

### App
16. **Contador de la carta:** un componente cliente en `/[slug]/menu` envía, al cargar la página en el navegador, un `POST` sin cuerpo personal a un route handler (`/api/menu-view`) con el slug y la carta visible. Sin cookies ni almacenamiento en el dispositivo. El handler aplica `hit_rate_limit` con la huella de la IP (como la reserva online; máximo 30 visitas por carta y huella cada hora) y llama a `record_menu_view` con `createAdminClient()`. Responde siempre 204 (no da información). Al cambiar de pestaña de carta se cuenta esa carta.
17. **Panel:** sección «Estadísticas» (`/panel/[id]/estadisticas`, permiso `stats.view`) entre «Clientes» y «Local». `requirePanelAccess(restaurantId, 'stats.view')`. Periodo en la URL (`?periodo=este-mes|mes-pasado|7|30|90` o `?desde=AAAA-MM-DD&hasta=AAAA-MM-DD`); lo que no se entiende vale «Últimos 30 días».
18. **Cifras principales:** reservas, comensales, ocupación media, tasa de cancelación, tasa de no-show y antelación media, cada una con su variación (▲/▼ con texto, no solo color).
19. **Gráficos** en SVG propio (sin librerías): comensales por día, por día de la semana, por servicio y por origen; cada gráfico con título, `role="img"` y nombre accesible, y una tabla de datos (visible al pulsar «Ver datos» o solo para lectores de pantalla). Colores de la marca FByte con contraste comprobado.
20. **Carta:** lista de visitas por carta en el periodo, de más a menos, con la nota «Se cuentan desde el DD/MM/AAAA».
21. **Exportar CSV** (route handler `POST` con `stats.view`; no en modo soporte): una fila por día del periodo con fecha, reservas, comensales, canceladas, no-shows, online, teléfono, walk-in y visitas a la carta. Mismo formato que el CSV de clientes (separador `;`, UTF-8 con BOM, `dd/mm/aaaa`). Nombre `estadisticas-<slug>-<desde>-<hasta>.csv`. No lleva datos personales, así que no se anota en el registro de clientes.
22. **Superadmin:** la portada de `/admin` añade las métricas globales (decisión 15) bajo los recuentos que ya existen.

### Seguridad
23. Permisos dos veces (interfaz y BD). Sala no ve «Estadísticas» ni puede llamar a `restaurant_stats`. Anon no recibe nada nuevo: `record_menu_view` es solo de `service_role`. Las funciones devuelven solo agregados. FByte en soporte ve las estadísticas pero no exporta.
24. Logs sin datos personales (el contador de la carta no registra IP ni huella).

### Pruebas
25. **De BD:**
    - `restaurant_stats`: cada estado de reserva en cada cifra; otro restaurante no se mezcla; servicio que pasa de medianoche; cambio de hora; Canarias; comparación con el periodo anterior; ocupación por encima del 100 %; periodo sin datos; excepciones de horario; límites de fechas.
    - Permisos: Administrador y Encargado sí; Sala, otro restaurante y anon no; FByte sí.
    - `platform_stats`: solo FByte.
    - `record_menu_view`: carta activa suma, inactiva o de otro restaurante no; solo `service_role`.
26. **Unitarias:** lectura del periodo desde la URL, formato de variaciones y porcentajes, CSV, gráficos (marcado accesible), route handler del contador (límite y 204).
27. **Sin e2e:** lista de comprobación manual para el usuario.

## Fuera del Hito 5B
Platos más vistos; estadísticas por camarero o por mesa; ingresos o ticket medio (Mesa no sabe lo que se cobra); envíos comerciales; restaurante de demostración, revisión legal y lanzamiento (Hito 6).
