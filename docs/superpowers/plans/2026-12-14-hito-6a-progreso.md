# Hito 6A: progreso de la ejecución (registro del controlador)

## HITO 6A (plan docs/superpowers/plans/2026-12-14-hito-6a-demo-lanzamiento.md, rama hito-6a, base d5fc1a3)
Task 1: complete (commits d5fc1a3..87566f5, review clean)
  Minor T1: demo-flags.test.ts:57-69 junta 3 comportamientos en una prueba (forma del brief); platform_stats no prueba demo en estado setup/disabled.
Task 2: complete (commits 87566f5..d3cfb39, review clean)
  Minor T2: weighted() con todos los pesos 0 lanza TypeError opaco (forma del brief); int() sin guarda max<min; FR 'Gâteau de Saint-Jacques' ambiguo (vieira) y 'Portion' vs 'Portion (8 pièces)'; test «14 mesas activas» no comprueba «activas»; sin valor fijo conocido de la serie del rng. Commit d3cfb39 lleva trailer Haiku 5.5 (lo hizo el subagente haiku).
Task 3: complete (commits d3cfb39..7eb72eb, review clean)
  Minor T3: «salen todos los estados» probado con una sola fecha (pending/rejected raros); ENTRY[service.name] acoplado a 'Comida'/'Cena'; booking_settings/names/includes devueltos por referencia a constantes de content.ts; sin aserción status_changed_at <= now; sin cota de reservas saltadas por falta de mesa.
Task 4: complete (commits 7eb72eb..d22e518, review clean)
  Minor T4: set_config('mesa.actor','system',true) dura hasta fin de transacción (no se restaura); (v_r->>'id')::uuid da 22P02 en vez de INVALID_INPUT; arrays del JSON sin validar; sin test de mesa.actor tras el reinicio.
Task 5: complete (commits d22e518..a0f437d, review clean) — Step 6 PENDIENTE (fotos reales: necesita red a images.unsplash.com/images.pexels.com); 16 provisionales + logo generado.
  Minor T5: import sin extensión en scripts/demo-photos.mts (el .ts del plan rompía typecheck TS5097); --only sin valor regenera todo; fetch sin timeout ni content-type; label provisional = nombre de archivo en rama stock; test no verifica 1600/512 px; nada en la suite impide publicar con provisionales (lista manual).
Task 6: complete (commits a0f437d..40b9671, review clean)
  Minor T6 (ojo final review): reset.ts:52 resetRpc no va en try → si lanza, fotos huérfanas y la excepción escapa; rollback tras rpc perdido por timeout; push a uploaded tras await; list limit 1000 sin paginar; mismo prefijo de log para REMOVE_FAILED y CLEANUP_FAILED; tests no cubren remove que lanza ni rollback en FAILED; carrera de dos reinicios simultáneos.
Task 7: complete (commits 40b9671..b9b200c, review clean tras 1 ronda de arreglos: lint y foco)
  Minor T7: sin prueba interactiva del formulario (no hay Testing Library, entorno node); setConfirming(false) tras await fuera de transición; SubmitButton existente usa disabled={pending} (contradice la regla de a11y del plan, preexistente); mock de demoResetDeps no se comprueba.
Task 8: complete (commits b9b200c..45e59af, review clean)
  Minor T8: prueba del aviso en su propio describe; páginas legales de la demo quedan {index:false} con follow por defecto (plan); sin prueba del aviso en páginas legales.
Task 9: complete (commits 45e59af..781dbe9, review clean; revisión visual 390/1280 hecha por el controlador: sin desbordes, foco visible)
  Minor T9: «Mesa» a pelo en content.ts:401 y :415 (debería ser BRAND.productName); whatsappHref no quita prefijo 00 (0034…) ni valida 6/7/8/9; new URL(site) sin guarda; grupos de botones dentro de <p>; «RGPD resuelto» promete más de lo que cubre la parte legal pendiente (para el usuario); sin prueba de twitter.card ni de la rama con capturas.
PARADA antes de Task 10: prerrequisitos del usuario (plan líneas 60-69).
Prerrequisitos T10 (2026-12-15):
  - dosi-app PAUSADA (con OK del usuario; sin actividad humana desde 2/12).
  - Proyecto de desarrollo CREADO: «mesa-restaurantes-desarrollo» ref cayudssnngxywbaihocy, eu-central-1, org gratuita. 19 migraciones aplicadas (nombres sin timestamp), advisors: anon solo las 5 públicas. Sin mesa_site_url en Vault.
  - Entorno de Claude «fbyte-mesa-restaurantes» (env_01YMoPnGzpxPXYVqe7wvVYiZ) creado con hosts dev supabase, challenges.cloudflare.com, images.unsplash.com, images.pexels.com; la sesión ya lo usa.
  - .env.e2e escrito (URL, publishable, MANAGE_TOKEN_SECRET aleatorio). FALTA: SUPABASE_SECRET_KEY como variable del entorno (la pone el usuario). NO usar network secret: sustituiría apikey también en peticiones anónimas → service_role.
  - Cuenta FByte E2E: la creo yo con pnpm admin:create cuando haya clave secreta (email genérico, contraseña aleatoria a .env.e2e sin mostrarla).
  - Pendiente usuario: renombrar producción (mxwrxzahchirzzoexgta) a «mesa-restaurantes»; variables Preview en Vercel.
  Huella sha256 (8) de SUPABASE_SECRET_KEY rechazada (401) en esta sesión: 60b8531a — si al reanudar la huella es la misma, la variable no se ha recargado.
Reanudación (2026-12-15, sesión 2): SUPABASE_SECRET_KEY sigue con la huella 60b8531a y sigue dando 401 contra desarrollo (la variable no se ha cambiado; una sesión nueva coge el valor nuevo). .env.e2e rehecho (URL, publishable, MANAGE_TOKEN_SECRET nuevo).
Task 10: complete (commits b55c4a3..f115403, review clean) — humo 1 passed y bloqueo de producción comprobados; world.ts/panel.ts solo con typecheck+lint (falta clave válida).
  Minor T10: cleanup() ignora el error del delete de restaurants; createWorld sin rollback si falla tras createUser (usuario huérfano); update de profiles.is_platform_admin sin comprobar filas; `?? []` en reservations().
Task 11: complete (commits 41bca66..0f56f68, review clean tras 1 arreglo: el día de mañana en otro mes) — las 5 E2E SIN EJECUTAR (falta clave válida); Step 6 (6 passed + 0 restos e2e-% en desarrollo) pendiente.
  Minor T11: telefono: rellenar «Fecha» hace router.replace (posible carrera con «Hora»); reserva-online depende de que cargue Turnstile por el proxy (fallo confuso); getByText('Andrés E2E') podría casar dos nodos; members.error ignorado en invitar; isVisible() no espera al calendario. Commits 999959e y a6ae954(→f115403 corregido) : 999959e lleva trailer Sonnet 5.5 (ya subido).
Task 12 Step 1: complete (commits 0f56f68..5993dbf, review: 1 falso positivo — browser.newContext SÍ hereda baseURL/locale/timezone/proxy de `use`, playwright lib/index.js runBeforeCreateBrowserContext). Steps 2-6 PENDIENTES (clave válida + cuenta FByte E2E).
  PREGUNTA AL USUARIO (plan-mandated): E2E_ADMIN_EMAIL es de FByte, no miembro de la demo → las capturas de reservas/estadísticas/og.jpg saldrían con el email en la cabecera, el título «Modo soporte» y el aviso «Estás viendo este panel como FByte, en modo solo lectura.» (panel/[restaurantId]/layout.tsx:48-53). Opciones: ocultarlos con CSS antes de la captura, o hacer al admin miembro de la demo tras el reinicio.
  Minor T12: sin SCREENSHOTS_RESET reutiliza una demo vieja sin avisar; count() justo tras goto; contextos sin try/finally; log_admin_view escribe auditoría en cada captura.
Task 13: complete (commits 2722f50..HEAD, review clean; arreglo del controlador «6 caminos» → «5 caminos principales y la prueba de humo»)
  Minor T13: la tabla de entornos enseña mesa.fbytesolutions.com como producción aunque 9.4 (el paso) está pendiente (texto del plan); pasos de Vault/Turnstile/URL de Supabase sin comprobar en vivo.
PENDIENTE para cerrar el Hito 6A (sesión nueva con la clave buena):
  1. Clave secreta válida de desarrollo (variable SUPABASE_SECRET_KEY del entorno; sesión nueva). Comprobar huella ≠ 60b8531a y 200 en /auth/v1/admin/users.
  2. NODE_USE_ENV_PROXY=1 pnpm test:e2e → 6 passed; 0 restos e2e-% (restaurants y auth.users) en desarrollo.
  3. Cuenta FByte E2E (pnpm admin:create contra desarrollo, email genérico) → E2E_ADMIN_EMAIL/PASSWORD en .env.e2e.
  4. Task 12 Steps 2-6 (el usuario eligió ocultar el modo soporte con CSS: commit 58cf36b, hideSupportMode en landing.capture.ts, sin ejecutar; revisado por el controlador). Al sacar las capturas, comprobar que no sale ni el email ni «Modo soporte» ni el aviso.
  5. (hecho) Task 5 Step 6: fotos reales; falta que el usuario las mire.
  6. Revisión final de toda la rama (con la lista de Minor de este registro).
Task 5 Step 6: complete (commit 627fe80) — 15 Unsplash (licencia free, sin Unsplash+) + 2 Pexels + logo; 36 pruebas de src/lib/demo pasan; todas < 400 KB. Revisadas con Read (subagente y controlador: portada, sala-1, sala-3).
  Para la lista manual (que las mire el usuario): portada lleva un cartelito de mesa «ELITE RESTAURANT» con QR; sala-1 (barra de pintxos) con rótulos parciales de bar y manos; sala-3 terraza de aire americano (logo tenue en la mesa-barrica, expositor «LIVING»); bravas con un móvil al fondo; rabo/gambas/torrija genéricas. grep «kind: 'placeholder'» da 1: es la definición del tipo, no una entrada.
Reanudación (2026-12-15, sesión 3): SUPABASE_SECRET_KEY ha cambiado (huella sha256 (8) 1bbcf8a0, 41 caracteres, empieza por sb_secret, sin espacios ni comillas) pero desarrollo la sigue rechazando: 401 «Invalid API key» en /auth/v1/admin/users, /auth/v1/settings y /rest/v1, con y sin Authorization: Bearer. La publishable de desarrollo sí la acepta (/auth/v1/settings 200) y el proyecto está ACTIVE_HEALTHY: la clave no es de este proyecto (¿la de producción?) o se revocó. PARADA otra vez; .env.e2e rehecho (URL, publishable, MANAGE_TOKEN_SECRET nuevo). Si al reanudar la huella es 1bbcf8a0, no ha cambiado.
Reanudación (2026-12-15, sesión 4): SUPABASE_SECRET_KEY nueva (huella sha256 (8) a66106a0) → 200 en /auth/v1/admin/users de desarrollo. .env.e2e rehecho (URL, publishable, MANAGE_TOKEN_SECRET nuevo; la clave secreta sale de la variable del entorno, process.loadEnvFile no la pisa).
Task 11 Step 6: complete. 1.ª pasada 5 passed + 1 failed (reserva-online): carrera, se pulsaba «Reservar» antes del token de Turnstile (input cf-turnstile-response vacío ~1 s). Arreglo fe47f73 (espera not.toHaveValue('')). 2.ª pasada: 6 passed (51.7s). Restos e2e-% en desarrollo: 0 restaurants, 0 auth.users.
Cuenta FByte de capturas creada en desarrollo con pnpm admin:create (email genérico de fbytesolutions.com, contraseña aleatoria; ambos en .env.e2e).
Task 12 Steps 2-6: complete (commits 8b19b9d..29de9f4, review clean; el usuario vio y aprobó las 5 capturas). Arreglo del controlador antes de enseñarlas: navegador de capturas con --lang=es-ES + LANG/LANGUAGE (fechas 15/12/2026, no 12/15/2026) y espera a «En directo» en reservas/og. Alto móvil 1677. Alt de la carta ajustado (no hay fotos de platos en la captura).
  Minor T12b: og.jpg corta la primera reserva por la mitad a 630 px; carta-movil corta «Lentejas estofadas» abajo; ...base.use?.launchOptions redundante y args sustituye en vez de ampliar; LANG/LANGUAGE solo vale en Linux; cabecera de shots.ts desfasada y width/height a mano; la prueba solo mira 2 de 4 alts (brief); espera acoplada al texto de RealtimeRefresh.
  PREGUNTA AL USUARIO (abierta): los móviles de los clientes de la demo (+346… en generate.ts:252) caen en rango real; salen en panel-reservas.webp («610 00 74 22»). ¿Pasarlos a un rango ficticio?
