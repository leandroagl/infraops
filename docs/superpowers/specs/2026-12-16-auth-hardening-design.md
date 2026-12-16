# Auth hardening — paridad con ondra-monitor

Fecha: 2026-12-16 · Estado: diseño, pendiente aprobación

## Por qué

InfraOps está expuesto (infraops.ondra.com.ar:1443) con whitelist de IPs, pero eso no cubre una PC
whitelisteada comprometida ni una cuenta phisheada. Hoy el login no tiene límite de intentos, permite
enumerar usuarios por timing, no hay registro de quién entró ni desde dónde, y el JWT dura 24 h en
localStorage (365 d para DISPLAY). ondra-monitor (`E:\develop\ondra-monitor\dashboardViewer-backend`)
ya resolvió todo esto; se porta el mismo esquema a NestJS. Cubre los puntos 2–4 de la auditoría
del 2026-12-02 y adelanta el 10 (refresh token).

## Objetivos

- Rate limiting global + login + refresh.
- Bloqueo progresivo de cuenta y anti-enumeración.
- Auditoría de eventos de seguridad con vista en Admin.
- Access token corto en memoria + refresh token en cookie HttpOnly con rotación y revocación.
- helmet, trust proxy, CORS por env, validación de secretos al arrancar.

## No-objetivos

- Forzar `mustChangePassword` en backend y política de complejidad (fase 2 del plan).
- Docker hardening, rol Postgres, npm audit, VMware health-check (otros puntos del plan).
- Auditar lecturas (vistas de dashboard, GETs). Solo eventos de seguridad y cambios de config.
- 2FA.

## Anti-objetivos

- Que la tele (DISPLAY) se desloguee sola.
- Que un fallo al escribir auditoría rompa un login o un ABM.
- Que el refresh devuelva 401 a un usuario legítimo por una carrera entre pestañas.

## Enfoques considerados

- **Sesión:** (A) mantener JWT único bajando a 8–12 h vs (B) access + refresh en cookie. **Elegido B**
  (Leandro): paridad con ondra-monitor.
- **Dónde vive el access token:** (A) en memoria, renovado por refresh al recargar vs (B) localStorage
  1 h. **Elegido A** (Leandro): un XSS no se lleva una credencial que dure.
- **Rate limiting:** `@nestjs/throttler` (idiomático Nest) en vez de `express-rate-limit`. Decisión técnica.

## Diseño

### Paso 1 — Hardening base
- `main.ts`: `helmet()`, `app.set('trust proxy', 1)` si `NODE_ENV=production`, CORS desde `CORS_ORIGIN`
  (default `http://localhost:4200`), `cookie-parser`.
- `common/config/env.validation.ts` (llamado en bootstrap): `JWT_SECRET` y `JWT_REFRESH_SECRET` ≥ 32
  chars y distintos de los placeholders de `.env.example`; si falla, no arranca.
- `ThrottlerModule` global (200 / 15 min por IP); `@Throttle` en login (10 / 10 min) y refresh (60 / 15 min).
  Respuesta 429 con mensaje en español.
- `.env.example` y README con las variables nuevas.

### Paso 2 — Bloqueo + anti-enumeración
- Migración: `users.failed_attempts int default 0`, `users.locked_until timestamptz null`,
  `users.lock_count int default 0`.
- `AuthService.login`:
  - Busca por email **sin** filtrar `isActive`. Inactivo → bcrypt contra `DUMMY_HASH` y 401 genérico.
  - `locked_until > now` → **423** `{ message, lockedUntil }` sin ejecutar bcrypt.
  - Siempre bcrypt (contra `DUMMY_HASH` si no existe el usuario, hash cost 10 como el resto).
  - Fallo: incremento atómico (`UPDATE … SET failed_attempts = failed_attempts + 1 RETURNING`). Al llegar
    a 10: `locked_until = now + 5m/15m/1h` según `lock_count` (0/1/≥2), `failed_attempts = 0`,
    `lock_count + 1` → 423. Si quedan < 5: 401 con `remainingAttempts`.
  - Éxito: `failed_attempts = 0`, `locked_until = null` (`lock_count` no se resetea).
- `POST /users/:id/unlock` (ADMIN): resetea las tres columnas.
- Frontend login: muestra "Cuenta bloqueada hasta HH:mm" (423) e "Intentos restantes: N".

### Paso 3 — Auditoría (backend)
- Entidad `AuditLog` (`audit_logs`): `id`, `userId?` (FK users, `ON DELETE SET NULL`), `email?`,
  `action` (enum), `result` (`OK | UNAUTHORIZED | LOCKED | ERROR`), `ip`, `detail jsonb?`
  (ej. `{ targetUserId, field }`, nunca contraseñas ni secretos), `createdAt`. Índices en
  `created_at`, `(action, created_at)`, `ip`.
- `AuditService.log(entry)`: fire-and-forget (`void`), captura y loguea errores sin propagar.
- `AuditAction`: `LOGIN`, `LOGIN_FAILED`, `LOGIN_LOCKED`, `LOGOUT`, `TOKEN_REUSE` (refresh revocado
  presentado fuera de la gracia), `PASSWORD_CHANGED`, `USER_CREATED`, `USER_UPDATED` (rol/activo/email),
  `USER_UNLOCKED`, `SESSION_REVOKED`, `INTEGRATION_CONFIG_UPDATED`. Etiquetas en español en el front.
- IP: helper `getClientIp(req)` = `req.ip` (depende de trust proxy).
- `GET /audit-logs` (ADMIN): filtros `userId, action, result, from, to`, paginado; devuelve
  `{ items, total, summary: { total, loginsOk, loginsFailed, activeUsers } }` (resumen con el mismo WHERE).
- `GET /audit-logs/suspicious-ips`: ≥3 `LOGIN_FAILED` por IP en 10 min.
- `GET /audit-logs/export.csv`: mismos filtros, tope 10 000, celdas que empiezan con `= + - @` prefijadas con `'`.
- `DELETE /audit-logs?before=YYYY-MM-DD` (ADMIN): purga, y registra la purga misma como evento.

### Paso 4 — Vista Auditoría (frontend)
- Admin → **Acceso → Auditoría** (`/admin/auditoria`), formato `dr-*` + `_admin-list.scss`:
  banda resumen (4 KPIs), card "IPs sospechosas" (solo si hay), filtros (usuario, acción, resultado,
  rango de fechas), lista paginada, botones Exportar CSV y Purgar (popup `dialog-shell` intent `crit`).
- Admin → Usuarios: chip "Bloqueado hasta HH:mm" + acción "Desbloquear"; para DISPLAY, acción
  "Revocar sesión". Toasts por `ToastService`.

### Paso 5 — Refresh (backend)
- Entidad `RefreshToken` (`refresh_tokens`): `id`, `userId` (FK, cascade), `tokenHash` (sha256, único),
  `expiresAt` (null = DISPLAY), `revokedAt?`, `createdAt`. Índice en `user_id`.
- Secretos separados: access con `JWT_SECRET`, refresh con `JWT_REFRESH_SECRET`.
- Duraciones: access **15 min** (`JWT_ACCESS_EXPIRES_IN`), refresh **7 d** (`JWT_REFRESH_EXPIRES_IN`),
  DISPLAY sin vencimiento. Se elimina `DISPLAY_TOKEN_TTL`.
- Login: setea cookie `refresh_token` HttpOnly, `Secure` si `COOKIE_SECURE=true`, `SameSite=Strict`
  en prod / `Lax` en dev, `Path=/api/auth` en prod (`/auth` en dev, por `COOKIE_PATH`). Body igual que
  hoy (`accessToken`, `user`, `mustChangePassword`).
- `POST /auth/refresh` (sin JwtAuthGuard, `@DisplayAllowed` no aplica): verifica firma + registro no
  revocado/no vencido + usuario activo. Rota si quedan < 24 h. Devuelve `{ accessToken, user, mustChangePassword }`.
  **Gracia de 30 s:** un token revocado por rotación hace < 30 s se acepta (devuelve access sin volver a
  rotar) para cubrir dos pestañas refrescando a la vez. Fuera de la gracia → 401 + `TOKEN_REUSE`.
- Revocación de todos los refresh del usuario: logout (solo el de la cookie), cambio de contraseña
  (todos + `lastLogoutAt`), desactivar usuario, "Revocar sesión", cambio de rol.
- `JwtStrategy` sigue chequeando `isActive` y `lastLogoutAt`.

### Paso 6 — Refresh (frontend)
- `AuthService`: access token en memoria (campo privado); `user` sigue en localStorage (dato no sensible,
  para pintar el shell). Se borran `token` y `mustChangePassword` viejos de localStorage al arrancar.
- `APP_INITIALIZER`: si hay `user` guardado, llama `POST /auth/refresh` (`withCredentials`); si falla,
  limpia y va al login. Los guards esperan a que termine.
- `JwtInterceptor`: ante 401 (no en `/auth/login|refresh`), un único refresh en vuelo compartido
  (`shareReplay`), reintenta la request original una vez; si el refresh falla → logout.
  DISPLAY: si el refresh falla, conserva el comportamiento actual ("Sesión expirada" sobre los últimos datos).
- Todas las llamadas a `/auth/*` con `withCredentials: true`.
- Logout: `POST /auth/logout` (revoca + limpia cookie) y después limpia estado local.

## Restricciones

- TDD obligatorio, un archivo a la vez, branch por paso desde `develop`.
- Migraciones TypeORM (no `synchronize`).
- Sin cachear InfraDoc (no aplica), sin `MatSnackBar` directo, UI con Angular Material y `dialog-shell`.

## Decisiones mías (revisar)

- Umbrales copiados de ondra-monitor (10 fallos; 5/15/60 min; rate limits).
- Access 15 min (ondra-monitor usa 5 h; con token en memoria y refresh transparente, corto no molesta).
- Gracia de 30 s en rotación (ondra-monitor no la tiene).
- Purga solo manual, sin retención automática.
- Cambio de rol también revoca sesiones.

## Para el implementador

- Nombres exactos de archivos/DTOs, módulo `audit/` vs dentro de `auth/`.
- Formato del CSV (columnas en español).
- Docs a actualizar al cerrar: CLAUDE.md (sección DISPLAY y auth), README, `.env.example`,
  `frontend/src/assets/docs/` (manual Admin → Auditoría y Usuarios).
